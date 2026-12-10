import { Queue } from "bullmq";
import Redis from "ioredis";
import { Types, type ClientSession } from "mongoose";

export type NotificationInput = {
  recipient: string | Types.ObjectId;
  title: string;
  body: string;
  data: { kind: string; id: string; actorId?: string; eventType?: string; listingAnnouncement?: boolean };
  messageId?: Types.ObjectId;
  messageCreatedAt?: Date;
  listingBroadcast?: boolean;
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

export async function sendNotifications(items: NotificationInput[]) {
  if (!items.length) return;
  const url = process.env.QUEUE_REDIS_URL;
  if (!url) {
    if (process.env.NODE_ENV === "production" && !warnedMissingQueueUrl) {
      warnedMissingQueueUrl = true;
      console.warn("[Notifications] QUEUE_REDIS_URL not configured; transient push delivery skipped");
    }
    return;
  }
  try {
    if (!queue) {
      producer = new Redis(url, { maxRetriesPerRequest: 1, connectTimeout: 3000, commandTimeout: 3000 });
      producer.on("error", () => {});
      queue = new Queue(transientQueueName, { connection: producer, prefix: notificationQueuePrefix,
        defaultJobOptions: { attempts: 8, backoff: { type: "exponential", delay: 2000 },
          removeOnComplete: true, removeOnFail: true } });
      queue.on("error", () => {});
    }
    await queue.addBulk(items.map(({ recipient, messageId, messageCreatedAt, ...item }) => {
      const id = String(new Types.ObjectId());
      return { name: "deliver", data: { ...item, recipient: String(recipient), id,
        messageId: messageId?.toString(), createdAt: messageCreatedAt?.getTime() ?? Date.now() }, opts: { jobId: id } };
    }));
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
