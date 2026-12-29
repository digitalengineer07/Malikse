import mongoose from "mongoose";
import { Notification } from "../models/Notification.model";
import { Property } from "../models/Property.model";
import { User } from "../models/User.model";
import { publishedFilter } from "./marketplace";

export function buildNewListingAlert(property: {
  type?: string;
  title?: string;
  location?: { district?: string; state?: string };
  price?: number;
}): { title: string; body: string } {
  const title = property.type === "land" ? "New plot listed" : "New property listed";
  const rawName = (property.title || "A new property is now available").replace(/\s+/g, " ").trim();
  const name = Array.from(rawName).slice(0, 90).join("");
  const place = [property.location?.district, property.location?.state]
    .map((part) => (typeof part === "string" ? part.trim() : ""))
    .filter(Boolean)
    .join(", ");
  const price =
    typeof property.price === "number" && Number.isFinite(property.price) && property.price > 0
      ? `₹${property.price.toLocaleString("en-IN")}`
      : "";
  // Keep alert copy strictly platform-neutral (never mention website or mobile app).
  const body = [name, place, price].filter(Boolean).join(" · ");
  return { title, body };
}

/**
 * Matches every active, registered member (Clients, Agents, Staff, Google-only, and password accounts)
 * registered on or before publish time, excluding only the publisher and disabled/deleting accounts.
 */
export function eligibleBroadcastRecipientsQuery(
  publishedAt: Date,
  publisherId: mongoose.Types.ObjectId | string,
  cursor?: mongoose.Types.ObjectId | string | null
) {
  return {
    createdAt: { $lte: publishedAt },
    _id: {
      $ne: publisherId,
      ...(cursor ? { $gt: cursor } : {}),
    },
    isActive: { $ne: false },
    isSuspended: { $ne: true },
    deletionRequestedAt: { $exists: false },
  };
}

export async function runListingBroadcastBatch(job: InstanceType<typeof Notification>) {
  const { notifyAfterCommit } = await import("./transientNotifications");
  const session = await mongoose.startSession();
  let hasMore = false;
  try {
    await notifyAfterCommit(
      (action) => session.withTransaction(action),
      async (_session, notify) => {
        const lease = { _id: job._id, leaseUntil: job.leaseUntil };
        const published = await Property.exists({
          ...publishedFilter,
          _id: job.data?.id,
          status: "verified",
        }).session(session);
        const batchSize = 100;
        const recipients = published
          ? await User.find(
              eligibleBroadcastRecipientsQuery(job.createdAt, job.recipient, job.broadcastCursor)
            )
              .sort({ _id: 1 })
              .limit(batchSize)
              .select("_id")
              .session(session)
              .lean()
          : [];
        hasMore = recipients.length === batchSize;
        const progress = await Notification.updateOne(
          lease,
          {
            $set: hasMore
              ? { broadcastCursor: recipients[batchSize - 1]._id, nextAttemptAt: new Date(), attempts: 0 }
              : { deliveredAt: new Date() },
            $unset: { leaseUntil: 1 },
          },
          { session }
        );
        if (!progress.modifiedCount || !recipients.length) {
          hasMore = false;
          return;
        }
        notify(
          recipients.map(({ _id }) => ({
            recipient: _id,
            title: job.title ?? "",
            body: job.body ?? "",
            data: { ...job.data, listingAnnouncement: true },
          }))
        );
      }
    );
  } finally {
    await session.endSession();
  }
  return hasMore;
}

/**
 * Fallback fan-out used when QUEUE_REDIS_URL is not configured so every registered member
 * still receives the new-listing alert in MongoDB (website & mobile inbox).
 */
export async function drainListingBroadcastWithoutQueue(jobId: string | mongoose.Types.ObjectId) {
  let remaining = false;
  for (let batch = 0; batch < 100; batch++) {
    const item = await Notification.findOneAndUpdate(
      {
        _id: jobId,
        listingBroadcast: true,
        deliveredAt: null,
        $or: [{ leaseUntil: null }, { leaseUntil: { $lte: new Date() } }],
      },
      { $set: { leaseUntil: new Date(Date.now() + 60_000) } },
      { returnDocument: "after" }
    );
    if (!item) return;
    const hasMore = await runListingBroadcastBatch(item);
    if (!hasMore) return;
    remaining = true;
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
  if (remaining) {
    const timer = setTimeout(() => {
      void drainListingBroadcastWithoutQueue(jobId).catch(() => {});
    }, 5_000);
    timer.unref?.();
  }
}
