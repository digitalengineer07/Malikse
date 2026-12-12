import "../config/loadEnv";
import mongoose from "mongoose";
import { mongoPoolOptions } from "../services/mongoPool";
import { startNotificationJobs } from "../services/notificationJobs";

async function main() {
  if (!process.env.MONGO_URI || !process.env.REALTIME_REDIS_URL || !process.env.QUEUE_REDIS_URL)
    throw Error("MONGO_URI, REALTIME_REDIS_URL and QUEUE_REDIS_URL are required");
  mongoose.set("bufferCommands", false);
  await mongoose.connect(process.env.MONGO_URI, { ...mongoPoolOptions(), autoIndex: false });
  const stop = await startNotificationJobs();
  console.log("[Notifications] Queue worker ready");
  let closing = false;
  const close = async () => {
    if (closing) return;
    closing = true;
    const deadline = setTimeout(() => process.exit(1), 30000); deadline.unref();
    await stop(); await mongoose.disconnect(); clearTimeout(deadline);
  };
  process.once("SIGTERM", () => void close());
  process.once("SIGINT", () => void close());
}
main().catch(() => { console.error("[Notifications] Worker startup failed; verify configuration"); process.exit(1); });
