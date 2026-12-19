import mongoose, { Schema } from "mongoose";
const schema = new Schema(
  {
    eventVersion: { type: Number, default: 1 },
    realtimeAt: Date,
    readRealtimeAt: Date,
    realtimeFailedAt: Date,
    messageCreatedAt: Date,
    recipient: { type: Schema.Types.ObjectId, ref: "User", required: true },
    title: String,
    body: String,
    data: Schema.Types.Mixed,
    messageId: Schema.Types.ObjectId,
    listingBroadcast: Boolean,
    broadcastCursor: Schema.Types.ObjectId,
    readAt: Date,
    deliveredAt: Date,
    failedAt: Date,
    lastError: String,
    acceptedTokens: { type: [String], default: [] },
    permanentTokens: { type: [String], default: [] },
    attempts: { type: Number, default: 0 },
    nextAttemptAt: { type: Date, default: Date.now },
    leaseUntil: Date,
  },
  { timestamps: true },
);
schema.index({ deliveredAt: 1, nextAttemptAt: 1, leaseUntil: 1 });
schema.index({ eventVersion: 1, realtimeAt: 1, _id: 1 });
schema.index({ eventVersion: 1, readRealtimeAt: 1, readAt: 1, _id: 1 });
schema.index({ recipient: 1, readAt: 1, _id: -1 });
schema.index({ recipient: 1, _id: -1 });
schema.index({ recipient: 1, readAt: 1 });
// Auto-delete stored notifications after 7 days (604,800 seconds) to keep MongoDB bounded.
export const NOTIFICATION_TTL_SECONDS = 7 * 24 * 60 * 60;
schema.index(
  { createdAt: 1 },
  { name: "notification_created_at_ttl", expireAfterSeconds: NOTIFICATION_TTL_SECONDS },
);
export const Notification = mongoose.model("Notification", schema);
