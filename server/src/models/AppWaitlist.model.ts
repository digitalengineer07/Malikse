import mongoose, { Schema } from "mongoose";

export interface IAppWaitlist {
  email: string;
  source: string;
  createdAt?: Date;
  updatedAt?: Date;
}

const appWaitlistSchema = new Schema<IAppWaitlist>(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    source: {
      type: String,
      default: "website",
      trim: true,
      maxlength: 64,
    },
  },
  { timestamps: true }
);

export const AppWaitlist = mongoose.model<IAppWaitlist>("AppWaitlist", appWaitlistSchema);
