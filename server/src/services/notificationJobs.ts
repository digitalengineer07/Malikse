import { Queue, Worker } from "bullmq";
import Redis from "ioredis";
import mongoose from "mongoose";
import { Notification } from "../models/Notification.model";
import { User } from "../models/User.model";
import { publishLive, closeLiveRedis } from "./realtime";
import { deliverDeviceAlert } from "./deviceAlerts";
import { expandListingBroadcast } from "./notificationQueue";
import { closeNotificationProducer } from "./transientNotifications";
import { startTransientNotificationWorker } from "./transientNotificationWorker";

// Notifications are the durable outbox. Redis jobs contain IDs only and can be rebuilt.
export async function startNotificationJobs() {
  const url = process.env.QUEUE_REDIS_URL;
  if (!url) throw Error("QUEUE_REDIS_URL is required for notification workers");
  const connection = new Redis(url, { maxRetriesPerRequest: null });
  connection.on("error", () => {});
  const prefix = "{malikse-notifications}";
  const options = { connection, prefix };
  const transient = startTransientNotificationWorker(connection);
  const defaults = { attempts: 8, backoff: { type: "exponential", delay: 2000, jitter: 0.5 },
    removeOnComplete: true, removeOnFail: { age: 7 * 86400, count: 10000 } };
  const dispatch = new Queue("dispatch", { ...options, defaultJobOptions: defaults });
  const push = new Queue("push", { ...options, defaultJobOptions: defaults });
  const broadcasts = new Queue("broadcast", { ...options, defaultJobOptions: defaults });
  for (const queue of [dispatch, push, broadcasts]) queue.on("error", () => console.error("[Notifications] Queue connection unavailable"));
  let stopping = false;
  // Revalidate sessions after worker downtime, including account changes missed while stopped.
  void publishLive({ type: "transport.reset", userId: "*" }).catch(() => {});
  const enqueue = async (id: string, broadcast = false) => {
    const queue = broadcast ? broadcasts : dispatch;
    const previous = await queue.getJob(id);
    if (previous && await previous.getState() === "failed") {
      const held = await Notification.exists({ _id: id, [broadcast ? "failedAt" : "realtimeFailedAt"]: { $ne: null } });
      if (!held) await previous.retry("failed");
      return;
    }
    await queue.add("notification", { id }, { jobId: id });
  };
  const dispatcher = new Worker("dispatch", async task => {
    const item = await Notification.findById(task.data.id);
    if (!item || item.listingBroadcast || item.realtimeFailedAt) return;
    if (item.readAt && !item.readRealtimeAt) {
      await publishLive({ type: "inbox.changed", userId: String(item.recipient), eventId: `${item._id}-read` });
      await Notification.updateOne({ _id: item._id }, { $set: { readRealtimeAt: new Date() } });
    }
    if (!item.realtimeAt && item.eventVersion === 1) {
      const target = item.data?.kind && item.data?.id ? { kind: item.data.kind, id: item.data.id } : undefined;
      // Only generic chat content is sent over the socket. Transcript reads recheck assignment.
      await publishLive({ type: "notification", userId: String(item.recipient), eventId: String(item._id), target,
        item: { id: String(item._id), title: item.messageId ? "New message" : item.title, body: item.body,
          target, createdAt: item.createdAt, readAt: item.readAt } });
      if (item.data?.actorId) await publishLive({ type: "conversation.changed", userId: item.data.actorId, target });
      await Notification.updateOne({ _id: item._id }, { $set: { realtimeAt: new Date() } });
    }
    if (!item.deliveredAt && !item.failedAt && process.env.DEVICE_ALERTS_ENABLED === "true") {
      const old = await push.getJob(String(item._id));
      if (old && await old.getState() === "failed") await old.retry("failed");
      else await push.add("send", { id: String(item._id) }, { jobId: String(item._id), delay: item.messageId ? 2000 : 0 });
    }
  }, { ...options, concurrency: 4 });
  const sender = new Worker("push", async task => {
    const item = await Notification.findById(task.data.id);
    if (!item || item.deliveredAt || item.failedAt || process.env.DEVICE_ALERTS_ENABLED !== "true") return;
    await deliverDeviceAlert(item);
    await Notification.updateOne({ _id: item._id }, { $set: { deliveredAt: new Date(), attempts: task.attemptsMade + 1 },
      $unset: { leaseUntil: 1, lastError: 1 } });
  }, { ...options, concurrency: 4, limiter: { max: 20, duration: 1000 } });
  const fanout = new Worker("broadcast", async task => {
    // Each transaction expands only 100 recipients. Progress is durable across retries.
    for (let batch = 0; batch < 10; batch++) {
      const item = await Notification.findOneAndUpdate({ _id: task.data.id, deliveredAt: null,
        $or: [{ leaseUntil: null }, { leaseUntil: { $lte: new Date() } }] },
        { $set: { leaseUntil: new Date(Date.now() + 60000) } }, { returnDocument: "after" });
      if (!item) return;
      await expandListingBroadcast(item);
      if (stopping) return;
    }
    // Recovery scan schedules remaining batches after this bounded job completes.
  }, { ...options, concurrency: 1 });
  for (const worker of [dispatcher, sender, fanout]) {
    worker.on("error", () => console.error("[Notifications] Worker connection error"));
    worker.on("failed", (job) => {
      if (job && job.attemptsMade >= (job.opts.attempts || 8)) {
        console.error("[Notifications] Job exhausted; inspect failed queue", { queue: worker.name, id: job.id });
        void Notification.updateOne({ _id: job.data.id },
          { $set: { [worker === dispatcher ? "realtimeFailedAt" : "failedAt"]: new Date(), lastError: `${worker.name} retries exhausted`, attempts: job.attemptsMade } }).catch(() => {});
      }
    });
  }
  // One bounded recovery scan across workers; this is independent of connected user count.
  let scanning: Promise<void> | undefined;
  const recover = () => {
    if (scanning || stopping) return;
    scanning = (async () => {
      if (!await connection.set(`${prefix}:recovery`, "1", "EX", 55, "NX")) return;
      for (const filter of [
        { eventVersion: 1, realtimeAt: null, realtimeFailedAt: null, listingBroadcast: { $ne: true } },
        { eventVersion: 1, readAt: { $ne: null }, readRealtimeAt: null, realtimeFailedAt: null, listingBroadcast: { $ne: true } },
        { deliveredAt: null, failedAt: null, ...(process.env.DEVICE_ALERTS_ENABLED === "true" ? {} : { listingBroadcast: true }) },
      ]) {
        let after: mongoose.Types.ObjectId | undefined;
        // Bound each pass and rotate via persisted cursor to prevent older jobs starving newer ones.
        const cursorKey = `${prefix}:scan:${"readRealtimeAt" in filter ? "read" : "eventVersion" in filter ? "live" : "push"}`;
        const saved = await connection.get(cursorKey);
        if (saved && mongoose.isValidObjectId(saved)) after = new mongoose.Types.ObjectId(saved);
        const items = await Notification.find({ ...filter, ...(after ? { _id: { $gt: after } } : {}) })
          .sort({ _id: 1 }).limit(500).select("_id listingBroadcast").lean();
        for (const item of items) await enqueue(String(item._id), Boolean(item.listingBroadcast));
        if (items.length === 500) await connection.set(cursorKey, String(items[items.length - 1]._id));
        else await connection.del(cursorKey);
      }
    })().catch(() => console.error("[Notifications] Recovery deferred")).finally(() => { scanning = undefined; });
  };
  const timer = setInterval(recover, 60000);
  timer.unref();
  recover();
  // next() provides backpressure and works with Mongoose change streams, which are not async iterables.
  let stream: ReturnType<typeof Notification.watch> | undefined;
  let userStream: ReturnType<typeof User.watch> | undefined;
  let restart: NodeJS.Timeout | undefined;
  const watch = async () => {
    if (stopping) return;
    stream = Notification.watch([{ $match: { $or: [
      { operationType: "insert" },
      { operationType: "update", "updateDescription.updatedFields.readAt": { $exists: true } },
    ] } }]);
    try {
      while (!stopping) {
        const change = await stream.next();
        if (!change) break;
        if (stopping) break;
        if (change.operationType === "insert") await enqueue(String(change.fullDocument._id), Boolean(change.fullDocument.listingBroadcast));
        else if (change.operationType === "update") await enqueue(String(change.documentKey._id));
      }
    } catch (error) { if (!stopping) console.error("[Notifications] Change stream reconnecting; outbox retained", error); }
    finally { await stream.close().catch(() => {}); if (!stopping) restart = setTimeout(() => void watch(), 5000); }
  };
  void watch();
  // Account revocation carries no account data. Reconnect streams after history loss.
  let userRestart: NodeJS.Timeout | undefined;
  const watchUsers = async () => {
    if (stopping) return;
    userStream = User.watch([{ $match: { operationType: { $in: ["update", "replace", "delete"] } } }]);
    try {
      while (!stopping) {
        const change = await userStream.next();
        if (!change) break;
        if (stopping) break;
        if (change.operationType === "update") {
          const keys = Object.keys(change.updateDescription.updatedFields || {});
          if (!keys.some(key => ["sessionVersion", "isActive", "isSuspended", "deletionRequestedAt"].includes(key))) continue;
        }
        if ("documentKey" in change) await publishLive({ type: "session.revoked", userId: String(change.documentKey._id) });
      }
    } catch (error) {
      if (!stopping) {
        console.error("[Notifications] Account stream reconnecting", error);
        await publishLive({ type: "transport.reset", userId: "*" }).catch(() => {});
      }
    } finally {
      await userStream.close().catch(() => {});
      if (!stopping) userRestart = setTimeout(() => void watchUsers(), 5000);
    }
  };
  void watchUsers();
  return async () => {
    stopping = true; clearInterval(timer); clearTimeout(restart); clearTimeout(userRestart);
    await Promise.all([stream?.close(), userStream?.close(), scanning]);
    await Promise.all([dispatcher.close(), sender.close(), fanout.close(), transient.close()]);
    await Promise.all([dispatch.close(), push.close(), broadcasts.close()]);
    await closeNotificationProducer();
    connection.disconnect(); closeLiveRedis();
  };
}
