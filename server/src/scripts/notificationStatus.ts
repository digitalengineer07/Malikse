import "../config/loadEnv";
import { Queue } from "bullmq";
import Redis from "ioredis";
import mongoose from "mongoose";
import { Notification } from "../models/Notification.model";

async function main() {
  if (!process.env.QUEUE_REDIS_URL || !process.env.MONGO_URI) throw Error("Configure queue Redis and MongoDB");
  const redis = new Redis(process.env.QUEUE_REDIS_URL, { maxRetriesPerRequest: 1 });
  redis.on("error", () => {});
  const queues = ["dispatch", "push", "broadcast"].map(name => new Queue(name, { connection: redis, prefix: "{malikse-notifications}" }));
  for (const queue of queues) queue.on("error", () => {});
  try {
    await mongoose.connect(process.env.MONGO_URI, { maxPoolSize: 2, autoIndex: false });
    const retry = process.argv[2];
    if (retry) {
      if (!mongoose.isValidObjectId(retry)) throw Error("Pass a notification ID to retry, or no argument for status");
      await Notification.updateOne({ _id: retry }, { $unset: { failedAt: 1, realtimeFailedAt: 1, lastError: 1 }, $set: { attempts: 0 } });
      for (const queue of queues) {
        const job = await queue.getJob(retry);
        if (job && await job.getState() === "failed") await job.retry("failed");
      }
      console.log("Notification released for retry; durable outbox recovery also runs once per minute.");
    }
    for (const queue of queues) console.log(queue.name, await queue.getJobCounts("waiting", "active", "delayed", "failed"));
    const oldest = await Notification.findOne({ eventVersion: 1, realtimeAt: null, realtimeFailedAt: null })
      .sort({ _id: 1 }).select("createdAt").lean();
    console.log("oldestPendingLiveAgeSeconds", oldest ? Math.round((Date.now() - oldest.createdAt.getTime()) / 1000) : 0);
  } finally {
    await Promise.all(queues.map(queue => queue.close())); redis.disconnect(); await mongoose.disconnect();
  }
}
main().catch(() => { console.error("Notification status failed; verify configuration and services"); process.exitCode = 1; });
