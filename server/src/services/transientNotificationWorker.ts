import { Worker } from "bullmq";
import Redis from "ioredis";
import { Types } from "mongoose";
import { Property } from "../models/Property.model";
import { User } from "../models/User.model";
import SiteVisit from "../models/SiteVisit.model";
import { deliverDeviceAlert } from "./deviceAlerts";
import { publishedFilter } from "./marketplace";
import { publishLive } from "./realtime";
import { DeliveryJob, notificationQueuePrefix, transientQueueName } from "./transientNotifications";

type DeliveryState = DeliveryJob & { liveSent?: boolean; broadcastCursor?: string };

export function startTransientNotificationWorker(connection: Redis) {
  const worker = new Worker<DeliveryState>(transientQueueName, async task => {
    const item = task.data;
    if (Date.now() - item.createdAt >= 3600_000) return;
    const target = { kind: item.data.kind, id: item.data.id };
    const inboxTarget = ["inquiry", "deal", "listings", "property", "site_visit", "kyc", "verifier_kyc"].includes(target.kind) ? target : null;
    const isTransientOnly = Boolean(item.listingBroadcast);
    const publish = (recipient: string) => publishLive({
      type: "notification", userId: recipient, eventId: item.id, target, transient: isTransientOnly,
      item: { id: item.id, title: item.messageId ? "New message" : item.title,
        body: item.body, target: inboxTarget, createdAt: new Date(item.createdAt), transient: isTransientOnly, eventType: item.data.eventType },
    });

    if (target.kind === "site_visit") {
      if (item.listingBroadcast || !Types.ObjectId.isValid(target.id) || !Types.ObjectId.isValid(item.recipient)) return;
      const [visit, account] = await Promise.all([
        SiteVisit.findById(target.id).select("buyerId staffId").lean(),
        User.findOne({
          _id: item.recipient,
          isActive: { $ne: false },
          isSuspended: { $ne: true },
          deletionRequestedAt: { $exists: false },
        }).select("role").lean(),
      ]);
      if (!visit || !account) return;
      const isBuyer = String(visit.buyerId) === item.recipient;
      const isAdvisor = account.role === "advisor" && String(visit.staffId) === item.recipient;
      const isCoordinator = account.role === "admin" || account.role === "verifier";
      if (!isBuyer && !isAdvisor && !isCoordinator) return;
    }

    if (item.listingBroadcast) {
      const published = await Property.exists({
        ...publishedFilter, _id: target.id, status: "verified", "badges.fullyVerified": true,
      });
      if (!published) return;
      while (true) {
        const recipients = await User.find({
          role: "user", createdAt: { $lte: new Date(item.createdAt) },
          _id: { $ne: item.recipient, ...(item.broadcastCursor ? { $gt: item.broadcastCursor } : {}) },
          isActive: { $ne: false }, isSuspended: { $ne: true }, deletionRequestedAt: { $exists: false },
          passwordHash: { $exists: true },
        }).sort({ _id: 1 }).limit(100).select("_id").lean();
        if (!recipients.length) return;
        await Promise.all(recipients.map(({ _id }) => publish(String(_id))));
        item.broadcastCursor = String(recipients[recipients.length - 1]._id);
        await task.updateData(item);
        if (recipients.length < 100 || Date.now() - item.createdAt >= 3600_000) return;
      }
    }

    if (!item.liveSent) {
      await publish(item.recipient);
      if (item.data.actorId) await publishLive({ type: "conversation.changed", userId: item.data.actorId, target });
      item.liveSent = true;
      await task.updateData(item);
    }
    if (!item.data.listingAnnouncement && process.env.DEVICE_ALERTS_ENABLED === "true") {
      await deliverDeviceAlert({
        ...item, _id: new Types.ObjectId(item.id), recipient: new Types.ObjectId(item.recipient),
        messageId: item.messageId ? new Types.ObjectId(item.messageId) : undefined,
        createdAt: new Date(item.createdAt),
        acceptedTokens: item.acceptedTokens ?? [], permanentTokens: item.permanentTokens ?? [],
      }, async (accepted, permanent) => {
        item.acceptedTokens = [...new Set([...(item.acceptedTokens ?? []), ...accepted])];
        item.permanentTokens = [...new Set([...(item.permanentTokens ?? []), ...permanent])];
        await task.updateData(item);
      });
    }
  }, { connection, prefix: notificationQueuePrefix, concurrency: 4, limiter: { max: 20, duration: 1000 } });
  worker.on("error", () => console.error("[Notifications] Delivery worker connection error"));
  worker.on("failed", job => {
    if (job && job.attemptsMade >= (job.opts.attempts ?? 1))
      console.error("[Notifications] Delivery retries exhausted", { id: job.id });
  });
  return worker;
}
