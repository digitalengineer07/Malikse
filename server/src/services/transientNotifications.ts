import { Queue } from "bullmq";
import Redis from "ioredis";
import mongoose, { Types, type ClientSession } from "mongoose";
import { Notification } from "../models/Notification.model";
import { drainListingBroadcastWithoutQueue } from "./listingBroadcast";
import { invalidateUnreadCache } from "./realtime";

export type NotificationInput = {
  recipient: string | Types.ObjectId;
  title: string;
  body: string;
  data: { kind: string; id: string; actorId?: string; eventType?: string; listingAnnouncement?: boolean };
  messageId?: Types.ObjectId;
  messageCreatedAt?: Date;
  listingBroadcast?: boolean;
  /** When the caller already persisted this document in MongoDB (e.g. inside a transaction), pass its _id. */
  persistedId?: string | Types.ObjectId;
};

export type DeliveryJob = {
  recipient: string;
  id: string;
  title: string;
  body: string;
  data: NotificationInput["data"];
  messageId?: string;
  listingBroadcast?: boolean;
  createdAt: number;
  acceptedTokens?: string[];
  permanentTokens?: string[];
};

export const notificationQueuePrefix = "{malikse-notifications}";
export const transientQueueName = "transient";

let queue: Queue<DeliveryJob> | undefined;
let producer: Redis | undefined;
let warnedMissingQueueUrl = false;

/**
 * Persists non-broadcast notifications to MongoDB (bounded by the 7-day TTL index)
 * so BOTH polling clients (Website) and realtime/push clients (Mobile App) stay
 * strictly in sync with identical notification IDs and read state, even if a client
 * is offline or Redis/BullMQ is unavailable.
 */
async function persistInboxNotifications(items: NotificationInput[]): Promise<{ assignedIds: Map<number, string>; recipientsToInvalidate: Set<string>; broadcastIds: string[] }> {
  const assignedIds = new Map<number, string>();
  const recipientsToInvalidate = new Set<string>();
  const broadcastIds: string[] = [];
  const toInsert: Array<{ index: number; doc: Record<string, unknown>; recipientStr: string; isBroadcast: boolean }> = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const recipientStr = String(item.recipient || "");
    if (!Types.ObjectId.isValid(recipientStr)) {
      continue;
    }
    if (!item.listingBroadcast && item.data?.actorId && recipientStr === String(item.data.actorId)) {
      continue;
    }
    if (item.persistedId && Types.ObjectId.isValid(String(item.persistedId))) {
      assignedIds.set(i, String(item.persistedId));
      recipientsToInvalidate.add(recipientStr);
      continue;
    }
    const id = new Types.ObjectId();
    assignedIds.set(i, String(id));
    if (item.listingBroadcast) {
      // Store as a durable broadcast parent job in MongoDB so every registered member
      // (website + mobile, online + offline, Google + password) receives the alert.
      broadcastIds.push(String(id));
      toInsert.push({
        index: i,
        recipientStr,
        isBroadcast: true,
        doc: {
          _id: id,
          eventVersion: 1,
          recipient: new Types.ObjectId(recipientStr),
          title: item.title,
          body: item.body,
          data: item.data,
          listingBroadcast: true,
          realtimeAt: new Date(),
        },
      });
      continue;
    }
    toInsert.push({
      index: i,
      recipientStr,
      isBroadcast: false,
      doc: {
        _id: id,
        eventVersion: 1,
        recipient: new Types.ObjectId(recipientStr),
        title: item.title,
        body: item.body,
        data: item.data,
        ...(item.messageId ? { messageId: item.messageId } : {}),
        ...(item.messageCreatedAt ? { messageCreatedAt: item.messageCreatedAt } : {}),
        // Mark outbox fields complete so the legacy notificationJobs recovery scanner
        // does not re-emit the same alert a second time.
        realtimeAt: new Date(),
        deliveredAt: new Date(),
      },
    });
  }

  if (toInsert.length > 0 && mongoose.connection.readyState === 1) {
    try {
      await Notification.insertMany(
        toInsert.map((entry) => entry.doc),
        { ordered: false }
      );
      for (const entry of toInsert) {
        if (!entry.isBroadcast) recipientsToInvalidate.add(entry.recipientStr);
      }
    } catch (error) {
      console.error(
        "[Notifications] Could not persist inbox notifications",
        error instanceof Error ? error.message : ""
      );
    }
  }

  return { assignedIds, recipientsToInvalidate, broadcastIds };
}

export async function sendNotifications(items: NotificationInput[]) {
  if (!items.length) return;
  const { assignedIds, recipientsToInvalidate, broadcastIds } = await persistInboxNotifications(items);
  if (recipientsToInvalidate.size > 0) {
    await Promise.all([...recipientsToInvalidate].map((uid) => invalidateUnreadCache(uid)));
  }

  const url = process.env.QUEUE_REDIS_URL;
  if (!url) {
    if (process.env.NODE_ENV === "production" && !warnedMissingQueueUrl) {
      warnedMissingQueueUrl = true;
      console.warn("[Notifications] QUEUE_REDIS_URL not configured; live/push delivery skipped (inbox saved to MongoDB)");
    }
    if (broadcastIds.length && mongoose.connection.readyState === 1) {
      for (const jobId of broadcastIds) {
        void drainListingBroadcastWithoutQueue(jobId).catch((error) => {
          console.error("[Notifications] Inline broadcast failed", error instanceof Error ? error.message : "");
        });
      }
    }
    return;
  }
  try {
    if (!queue) {
      producer = new Redis(url, { maxRetriesPerRequest: 1, connectTimeout: 3000, commandTimeout: 3000 });
      producer.on("error", () => {});
      queue = new Queue(transientQueueName, {
        connection: producer,
        prefix: notificationQueuePrefix,
        defaultJobOptions: {
          attempts: 8,
          backoff: { type: "exponential", delay: 2000 },
          removeOnComplete: true,
          removeOnFail: true,
        },
      });
      queue.on("error", () => {});
    }
    const jobs = items.flatMap((item, index) => {
      // Broadcast parent rows are expanded durably by the notificationJobs broadcast worker.
      if (item.listingBroadcast) return [];
      const recipientStr = String(item.recipient || "");
      if (!Types.ObjectId.isValid(recipientStr)) {
        return [];
      }
      if (item.data?.actorId && recipientStr === String(item.data.actorId)) {
        return [];
      }
      const { recipient: _recipient, messageId, messageCreatedAt, persistedId: _persistedId, ...rest } = item;
      const id = assignedIds.get(index) || String(new Types.ObjectId());
      return [
        {
          name: "deliver",
          data: {
            ...rest,
            recipient: recipientStr,
            id,
            messageId: messageId?.toString(),
            createdAt: messageCreatedAt?.getTime() ?? Date.now(),
          },
          opts: { jobId: id },
        },
      ];
    });
    if (jobs.length) await queue.addBulk(jobs);
  } catch (error) {
    console.error("[Notifications] Could not enqueue delivery", error instanceof Error ? error.message : "");
  }
}

export async function closeNotificationProducer() {
  try {
    await queue?.close();
  } finally {
    producer?.disconnect();
    queue = undefined;
    producer = undefined;
  }
}

// Each transaction retry gets a fresh list. Send only after the commit succeeds.
export async function notifyAfterCommit<T>(
  transact: (action: (session: ClientSession) => Promise<T>) => Promise<T>,
  action: (session: ClientSession, notify: (items: NotificationInput[]) => void) => Promise<T>,
) {
  let pending: NotificationInput[] = [];
  const result = await transact(session => {
    pending = [];
    return action(session, items => { for (const item of items) pending.push(item); });
  });
  await sendNotifications(pending);
  return result;
}
