import Redis from "ioredis";
import { randomUUID } from "crypto";
import { Notification } from "../models/Notification.model";
import { User } from "../models/User.model";
import { isAlertCategoryEnabled } from "./notificationCategory";

export type LiveEvent = { type: "notification" | "inbox.changed" | "conversation.changed" | "preferences.changed" | "session.revoked" | "transport.reset";
  userId: string; transient?: boolean; eventId?: string; target?: { kind: string; id: string }; item?: unknown };
const channel = "malikse:live:v1";
let publisher: Redis | undefined;
export function liveRedis() {
  if (!publisher) {
    const url = process.env.REALTIME_REDIS_URL;
    if (!url) throw new Error("REALTIME_REDIS_URL is required");
    publisher = new Redis(url, { maxRetriesPerRequest: 1, enableOfflineQueue: false, connectTimeout: 3000,
      commandTimeout: 3000, lazyConnect: true });
    publisher.on("error", () => {});
    void publisher.connect().catch(() => {});
  }
  return publisher;
}
export async function invalidateUnreadCache(userId: string) {
  if (!process.env.REALTIME_REDIS_URL) return;
  try {
    await liveRedis().set(`inbox:version:${userId}`, randomUUID(), "EX", 86400);
  } catch { /* Non-fatal: cache expires naturally after 30s. */ }
}

export async function publishLive(event: LiveEvent) {
  const redis = liveRedis();
  // A generation key prevents an in-flight count from repopulating stale cache data.
  if (!event.transient && (event.type === "notification" || event.type === "inbox.changed"))
    await redis.set(`inbox:version:${event.userId}`, randomUUID(), "EX", 86400);
  await redis.publish(channel, JSON.stringify({ ...event, eventId: event.eventId || randomUUID() }));
}
export async function subscribeLive(receive: (event: LiveEvent) => void, disconnected: () => void, connected: () => void = () => {}) {
  const sub = liveRedis().duplicate({ lazyConnect: true });
  sub.on("error", () => {});
  sub.on("close", disconnected);
  sub.on("ready", () => { void sub.subscribe(channel).then(() => connected()).catch(disconnected); });
  sub.on("message", (_channel, raw) => {
    try { receive(JSON.parse(raw)); } catch { /* Ignore malformed transport events. */ }
  });
  // Redis reconnects independently; an outage must not prevent the HTTP API from starting.
  void sub.connect().catch(disconnected);
  return () => sub.disconnect();
}
const counts = new Map<string, Promise<number>>();
export async function unreadCount(userId: string): Promise<number> {
  let key = `inbox:uncached:${userId}`;
  let cacheAvailable = false;
  try {
    const redis = liveRedis();
    const version = await redis.get(`inbox:version:${userId}`) || "0";
    key = `inbox:count:${userId}:${version}`;
    cacheAvailable = true;
    const cached = await redis.get(key);
    if (cached !== null) return Number(cached);
  } catch { /* Database fallback remains bounded by the pool and request limiter. */ }
  const existing = counts.get(key);
  if (existing) return existing;
  const work = (async () => {
    const baseFilter = { recipient: userId, readAt: null, listingBroadcast: { $ne: true } };
    const userDoc = await User.findById(userId).select("notificationPreferences").read("primary").maxTimeMS(3000).lean();
    const prefs = userDoc?.notificationPreferences;
    const hasMutedCategory = Boolean(
      prefs &&
      (prefs.visits === false ||
        prefs.messages === false ||
        prefs.deals === false ||
        prefs.kyc === false)
    );
    let count: number;
    if (!hasMutedCategory) {
      count = await Notification.countDocuments(baseFilter).read("primary").maxTimeMS(3000);
    } else {
      const items = await Notification.find(baseFilter)
        .select("title data.kind data.listingAnnouncement messageId")
        .read("primary")
        .maxTimeMS(3000)
        .lean();
      count = items.filter((item) => {
        const data = item.data as { kind?: string; listingAnnouncement?: boolean } | undefined;
        return isAlertCategoryEnabled(
          prefs,
          data?.kind,
          item.messageId ? "New message" : item.title,
          { listingAnnouncement: Boolean(data?.listingAnnouncement) }
        );
      }).length;
    }
    if (cacheAvailable) await liveRedis().set(key, String(count), "EX", 30).catch(() => {});
    return count;
  })().finally(() => counts.delete(key));
  counts.set(key, work);
  return work;
}
export function closeLiveRedis() { publisher?.disconnect(); publisher = undefined; }
