import mongoose, { Schema } from "mongoose";

export interface IPushDevice {
  userId: mongoose.Types.ObjectId;
  token: string;
  provider?: "expo" | "fcm";
  platform: "android" | "ios";
  updatedAt: Date;
  sessionVersion?: number;
}

const PushDeviceSchema = new Schema<IPushDevice>({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  token: { type: String, required: true, unique: true },
  provider: { type: String, enum: ["expo", "fcm"], default: "expo" },
  platform: { type: String, enum: ["android", "ios"], required: true },
  sessionVersion: Number,
}, { timestamps: true });

export const PushDevice = mongoose.model<IPushDevice>("PushDevice", PushDeviceSchema);
