import mongoose from "mongoose";
import { notifyAfterCommit } from "./transientNotifications";
import { Notification } from "../models/Notification.model";
import { Property } from "../models/Property.model";
import { User } from "../models/User.model";
import { publishedFilter } from "./marketplace";

export async function expandListingBroadcast(job: InstanceType<typeof Notification>) {
  const session = await mongoose.startSession();
  try {
    await notifyAfterCommit(action => session.withTransaction(action), async (_session, notify) => {
      const lease = { _id: job._id, leaseUntil: job.leaseUntil };
      const published = await Property.exists({
        ...publishedFilter, _id: job.data.id, status: "verified", "badges.fullyVerified": true,
      }).session(session);
      const batchSize = 100;
      const recipients = published ? await User.find({
        role: "user", createdAt: { $lte: job.createdAt },
        _id: { $ne: job.recipient, ...(job.broadcastCursor ? { $gt: job.broadcastCursor } : {}) },
        isActive: { $ne: false }, isSuspended: { $ne: true }, deletionRequestedAt: { $exists: false },
        passwordHash: { $exists: true },
      }).sort({ _id: 1 }).limit(batchSize).select("_id").session(session).lean() : [];
      const progress = await Notification.updateOne(lease, {
        $set: recipients.length === batchSize
          ? { broadcastCursor: recipients[batchSize - 1]._id, nextAttemptAt: new Date(), attempts: 0 }
          : { deliveredAt: new Date() },
        $unset: { leaseUntil: 1 },
      }, { session });
      if (!progress.modifiedCount || !recipients.length) return;
      notify(recipients.map(({ _id }) => ({
        recipient: _id, title: job.title ?? "", body: job.body ?? "", data: { ...job.data, listingAnnouncement: true },
      })));
    });
  } finally {
    await session.endSession();
  }
}
