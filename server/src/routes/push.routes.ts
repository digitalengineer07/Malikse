import { rateLimit } from "express-rate-limit";
import { realtimeTicket } from "../services/realtimeSocket";
import { unreadCount, publishLive, invalidateUnreadCache } from "../services/realtime";
import { Router } from "express";
import { isObjectIdOrHexString, Types } from "mongoose";
import { authGuard, AuthRequest } from "../middleware/auth.middleware";
import { Notification } from "../models/Notification.model";
import { PushDevice } from "../models/PushDevice.model";
import { User, type INotificationPreferences } from "../models/User.model";
import { genericChatTitle } from "../services/notificationMessage";

export const DEFAULT_NOTIFICATION_PREFERENCES: INotificationPreferences = {
  visits: true,
  messages: true,
  deals: true,
  kyc: true,
  push: true,
};

const PREFERENCE_KEYS = Object.keys(
  DEFAULT_NOTIFICATION_PREFERENCES
) as Array<keyof INotificationPreferences>;

export function normalizeNotificationPreferences(
  raw?: Partial<INotificationPreferences> | null
): INotificationPreferences {
  return {
    visits: typeof raw?.visits === "boolean" ? raw.visits : true,
    messages: typeof raw?.messages === "boolean" ? raw.messages : true,
    deals: typeof raw?.deals === "boolean" ? raw.deals : true,
    kyc: typeof raw?.kyc === "boolean" ? raw.kyc : true,
    push: typeof raw?.push === "boolean" ? raw.push : true,
  };
}



const router = Router();
router.use(authGuard);
router.use(rateLimit({ windowMs: 60000, limit: 120, keyGenerator: (req: AuthRequest) => req.user!.id,
  standardHeaders: "draft-8", legacyHeaders: false }));
router.post("/realtime-ticket", (req: AuthRequest, res) => {
  if (process.env.REALTIME_ENABLED !== "true") return res.status(503).json({ message: "Live updates unavailable" });
  res.set("Cache-Control", "no-store").json({ ticket: realtimeTicket(req.user!.id) });
});

router.get("/notifications", async (req: AuthRequest, res, next) => {
  const recipient = req.user!.id;
  const before = req.query.before;
  if (before !== undefined && (typeof before !== "string" || !isObjectIdOrHexString(before))) {
    return res.status(400).json({ message: "Invalid notification cursor" });
  }
  res.set("Cache-Control", "private, no-store");
  const limit = 20;
  try {
    // Read state is maintained on Notification itself. No inquiry joins or per-row queries.
    const notifications = await Notification.find({ recipient, listingBroadcast: { $ne: true },
      ...(req.query.unread === "true" ? { readAt: null } : {}),
      ...(before ? { _id: { $lt: new Types.ObjectId(String(before)) } } : {}),
    }).sort({ _id: -1 }).limit(limit + 1).select("title body data messageId readAt createdAt").lean();
    const items = notifications.slice(0, limit).map(item => {
      const { kind, id, listingAnnouncement } = item.data || {};
      const target = ["inquiry", "deal", "property", "listings", "site_visit", "kyc", "verifier_kyc"].includes(kind) && typeof id === "string" && isObjectIdOrHexString(id)
        ? { kind, id, ...(listingAnnouncement ? { listingAnnouncement: true } : {}) } : null;
      return { id: String(item._id), title: item.messageId ? genericChatTitle : item.title,
        body: item.body, target, readAt: item.readAt, createdAt: item.createdAt };
    });
    res.json({ items, nextCursor: notifications.length > limit ? items[limit - 1].id : null });
  } catch (error) {
    next(error);
  }
});

router.get("/notifications/unread", async (req: AuthRequest, res, next) => {
  res.set("Cache-Control", "private, no-store");
  try {
    const unread = await unreadCount(req.user!.id);
    res.json({ unread });
  } catch (error) {
    next(error);
  }
});

router.patch("/notifications/read-all", async (req: AuthRequest, res, next) => {
  res.set("Cache-Control", "private, no-store");
  const rawIds = req.body?.ids;
  if (rawIds !== undefined) {
    if (!Array.isArray(rawIds) || rawIds.length > 200 || rawIds.some((id) => typeof id !== "string" || !isObjectIdOrHexString(id))) {
      return res.status(400).json({ message: "Invalid notification IDs" });
    }
    if (rawIds.length === 0) {
      return res.json({ modifiedCount: 0 });
    }
  }
  try {
    const filter: Record<string, unknown> = {
      recipient: req.user!.id,
      readAt: null,
      listingBroadcast: { $ne: true },
      ...(Array.isArray(rawIds) && rawIds.length > 0
        ? { _id: { $in: rawIds.map((id) => new Types.ObjectId(id)) } }
        : {}),
    };
    const result = await Notification.updateMany(filter, { $set: { readAt: new Date() } });
    await invalidateUnreadCache(req.user!.id);
    await publishLive({ type: "inbox.changed", userId: req.user!.id }).catch(() => {});
    return res.json({ modifiedCount: result.modifiedCount ?? 0 });
  } catch (error) {
    return next(error);
  }
});

router.patch("/notifications/:id/read", async (req: AuthRequest, res, next) => {
  if (!isObjectIdOrHexString(req.params.id)) return res.sendStatus(404);
  try {
    await Notification.updateOne(
      { _id: new Types.ObjectId(req.params.id), recipient: req.user!.id, readAt: null, listingBroadcast: { $ne: true } },
      { $set: { readAt: new Date() } },
    );
    await publishLive({ type: "inbox.changed", userId: req.user!.id }).catch(() => {});
    res.sendStatus(204);
  } catch (error) {
    next(error);
  }
});

router.get("/preferences", async (req: AuthRequest, res, next) => {
  res.set("Cache-Control", "private, no-store");
  try {
    const user = await User.findById(req.user!.id)
      .select("notificationPreferences")
      .lean();
    if (!user) return res.status(404).json({ message: "User not found" });
    return res.json(normalizeNotificationPreferences(user.notificationPreferences));
  } catch (error) {
    return next(error);
  }
});

router.patch("/preferences", async (req: AuthRequest, res, next) => {
  res.set("Cache-Control", "private, no-store");
  const body = req.body;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return res.status(400).json({ message: "Invalid notification preferences payload" });
  }
  const entries = Object.entries(body);
  if (entries.length === 0) {
    return res.status(400).json({ message: "Provide at least one preference to update" });
  }
  const update: Record<string, boolean> = {};
  for (const [key, value] of entries) {
    if (!PREFERENCE_KEYS.includes(key as keyof INotificationPreferences)) {
      return res.status(400).json({ message: `Unknown notification preference: ${key}` });
    }
    if (typeof value !== "boolean") {
      return res.status(400).json({ message: `Preference "${key}" must be a boolean` });
    }
    update[`notificationPreferences.${key}`] = value;
  }
  try {
    const updated = await User.findByIdAndUpdate(
      req.user!.id,
      { $set: update },
      { returnDocument: "after" }
    )
      .select("notificationPreferences")
      .lean();
    if (!updated) return res.status(404).json({ message: "User not found" });
    await invalidateUnreadCache(req.user!.id);
    await publishLive({ type: "preferences.changed", userId: req.user!.id }).catch(() => {});
    return res.json(normalizeNotificationPreferences(updated.notificationPreferences));
  } catch (error) {
    return next(error);
  }
});
const validDeviceToken = (value: unknown): value is string =>
  typeof value === "string" && (/^Expo(?:nent)?PushToken\[[A-Za-z0-9_-]{10,200}\]$/.test(value)
    || /^[A-Za-z0-9_:\-]{32,4096}$/.test(value));

router.post("/devices", async (req: AuthRequest, res, next) => {
  const { token, platform, provider = "expo", replacesToken } = req.body || {};
  if (!validDeviceToken(token) || !["expo", "fcm"].includes(provider)
    || (provider === "fcm" && (platform !== "android" || token.startsWith("Expo")))
    || (provider === "expo" && !token.startsWith("Expo"))
    || (platform !== "android" && platform !== "ios")) {
    return res.status(400).json({ message: "Invalid push device" });
  }
  try {
    await PushDevice.updateOne({ token }, {
      $set: { userId: req.user!.id, platform, provider, sessionVersion: req.sessionVersion },
    }, { upsert: true });
    if (validDeviceToken(replacesToken) && replacesToken !== token)
      await PushDevice.deleteOne({ token: replacesToken, userId: req.user!.id });
    res.sendStatus(204);
  } catch (error) { next(error); }
});

router.delete("/devices", async (req: AuthRequest, res, next) => {
  const token = req.body?.token;
  if (!validDeviceToken(token)) return res.status(400).json({ message: "Invalid push device" });
  try {
    await PushDevice.deleteOne({ token, userId: req.user!.id, sessionVersion: req.sessionVersion });
    res.sendStatus(204);
  } catch (error) { next(error); }
});

export default router;
