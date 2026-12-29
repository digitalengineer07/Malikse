import mongoose, { Schema, Document } from "mongoose";
import { publicCacheHooks } from "../services/publicCacheHooks";
import { regionCountHooks } from "../services/regionCountHooks";

export type KycDocumentType = "aadhaar" | "pan" | "voter_id" | "passport" | "driving_license";

export interface IKycDetails {
  fullName: string;
  documentType: KycDocumentType;
  documentNumberMasked: string;
  documentLast4: string;
  dateOfBirth: string;
  fatherOrSpouseName?: string;
  address: string;
  district: string;
  pincode: string;
  declarationAccepted: boolean;
}

export interface IKycDocumentMeta {
  fileId: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  uploadedAt: Date;
}

export interface IAgentProfile {
  agencyName?: string;
  reraNumber?: string;
  operatingDistricts?: string[];
}

export interface IKycHistoryEvent {
  actorId: string;
  actorRole: "user" | "agent" | "verifier" | "admin";
  action: "submitted" | "claimed" | "released" | "approved" | "correction_required" | "rejected";
  notes?: string;
  documentType?: string;
  at: Date;
}

export interface INotificationPreferences {
  visits: boolean;
  messages: boolean;
  deals: boolean;
  kyc: boolean;
  push: boolean;
}

export interface IUser extends Document {
  role: "user" | "agent" | "advisor" | "verifier" | "admin" | "malikse";
  name: string;
  mobile?: string;
  email?: string;
  advisorCode?: string;
  assignedDistricts?: string[];
  agentProfile?: IAgentProfile;
  passwordHash?: string;
  googleId?: string;
  sessionVersion: number;
  administrativeHistory: { actorId: string; action: string; reason: string; at: Date; value?: boolean | string }[];
  mobileVerifiedAt?: Date;
  emailVerifiedAt?: Date;
  kycDocuments: string[];
  kycDocumentMeta?: IKycDocumentMeta[];
  kycStatus?: "not_submitted" | "pending" | "approved" | "correction_required" | "rejected";
  kycSubmittedAt?: Date;
  kycDetails?: IKycDetails;
  kycAssignedVerifierId?: mongoose.Types.ObjectId | null;
  kycAssignedAt?: Date | null;
  kycRevision: number;
  kycDecision?: "approved" | "correction_required" | "rejected";
  kycHistory: IKycHistoryEvent[];
  isVerifiedIdentity: boolean;
  identityReview?: {
    reviewerId: mongoose.Types.ObjectId;
    reviewedAt: Date;
    notes: string;
    signature?: string;
    checklist?: {
      detailsMatch?: boolean;
      documentLegible?: boolean;
      photoVisible?: boolean;
      addressConsistent?: boolean;
    };
  };
  demoKycComplete: boolean;
  refreshTokenHash?: string;
  refreshTokenExpiresAt?: Date;
  wishlist: mongoose.Types.ObjectId[];
  blockedUsers: mongoose.Types.ObjectId[];
  notificationPreferences?: INotificationPreferences;
  termsAcceptedAt?: Date;
  isSuspended: boolean;
  isActive: boolean;
  createdAt: Date;
  deletionRequestedAt?: Date;
}

const UserSchema = new Schema<IUser>(
  {
    role: {
      type: String,
      enum: ["user", "agent", "advisor", "verifier", "admin", "malikse"],
      required: true,
    },
    name: { type: String, required: true, trim: true },
    mobile: { type: String, required: false, unique: true, sparse: true, trim: true },
    email: { type: String, trim: true, lowercase: true, unique: true, sparse: true },
    advisorCode: { type: String, trim: true, uppercase: true, unique: true, sparse: true },
    assignedDistricts: { type: [String], default: [] },
    agentProfile: {
      type: {
        agencyName: { type: String, trim: true, maxlength: 160 },
        reraNumber: { type: String, trim: true, uppercase: true, maxlength: 60 },
        operatingDistricts: { type: [String], default: [] },
      },
      _id: false,
      default: undefined,
    },
    passwordHash: { type: String },
    googleId: { type: String, sparse: true, unique: true },
    sessionVersion: { type: Number, default: 0 },
    administrativeHistory: [{ actorId: String, action: String, reason: String, at: Date, value: Schema.Types.Mixed }],
    mobileVerifiedAt: { type: Date },
    emailVerifiedAt: { type: Date },
    kycStatus: { type: String, enum: ["not_submitted", "pending", "approved", "correction_required", "rejected"], default: "not_submitted" },
    kycSubmittedAt: Date,
    kycDocuments: { type: [String], default: [] },
    kycDocumentMeta: [
      {
        _id: false,
        fileId: { type: String, required: true },
        fileName: { type: String, trim: true, required: true },
        mimeType: { type: String, trim: true, required: true },
        fileSize: { type: Number, required: true },
        uploadedAt: { type: Date, required: true },
      },
    ],
    kycDetails: {
      fullName: { type: String, trim: true },
      documentType: { type: String, enum: ["aadhaar", "pan", "voter_id", "passport", "driving_license"] },
      documentNumberMasked: { type: String, trim: true },
      documentLast4: { type: String, trim: true },
      dateOfBirth: { type: String, trim: true },
      fatherOrSpouseName: { type: String, trim: true },
      address: { type: String, trim: true },
      district: { type: String, trim: true },
      pincode: { type: String, trim: true },
      declarationAccepted: { type: Boolean, default: false },
    },
    kycAssignedVerifierId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    kycAssignedAt: { type: Date, default: null },
    kycRevision: { type: Number, default: 0 },
    kycDecision: { type: String, enum: ["approved", "correction_required", "rejected"] },
    kycHistory: [
      {
        actorId: String,
        actorRole: { type: String, enum: ["user", "agent", "verifier", "admin"] },
        action: { type: String, enum: ["submitted", "claimed", "released", "approved", "correction_required", "rejected"] },
        notes: String,
        documentType: String,
        at: Date,
      },
    ],
    isVerifiedIdentity: { type: Boolean, default: false },
    identityReview: {
      reviewerId: { type: Schema.Types.ObjectId, ref: "User" },
      reviewedAt: Date,
      notes: String,
      signature: String,
      checklist: {
        detailsMatch: Boolean,
        documentLegible: Boolean,
        photoVisible: Boolean,
        addressConsistent: Boolean,
      },
    },
    demoKycComplete: { type: Boolean, default: false },
    refreshTokenHash: { type: String },
    // Do not use a TTL index here: MongoDB TTL deletes the entire User document.
    refreshTokenExpiresAt: { type: Date },
    wishlist: { type: [Schema.Types.ObjectId], ref: "Property", default: [] },
    blockedUsers: { type: [Schema.Types.ObjectId], ref: "User", default: [] },
    notificationPreferences: {
      type: {
        visits: { type: Boolean, default: true },
        messages: { type: Boolean, default: true },
        deals: { type: Boolean, default: true },
        kyc: { type: Boolean, default: true },
        push: { type: Boolean, default: true },
      },
      _id: false,
      default: () => ({
        visits: true,
        messages: true,
        deals: true,
        kyc: true,
        push: true,
      }),
    },
    termsAcceptedAt: { type: Date },
    isSuspended: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    deletionRequestedAt: Date,
  },
  { timestamps: true }
);

UserSchema.index({ role: 1, createdAt: -1 }, { name: "user_role_newest" });
UserSchema.index({ role: 1, assignedDistricts: 1 }, { name: "user_role_districts" });
UserSchema.index({ isSuspended: 1 }, { name: "user_suspension" });
UserSchema.index({ isActive: 1 }, { name: "user_active" });
UserSchema.index({ role: 1, createdAt: -1, _id: -1 }, { name: "user_role_cursor" });
// Database-enforced singleton invariant: at most one official MalikSe account can exist.
UserSchema.index(
  { role: 1 },
  { name: "user_single_malikse", unique: true, partialFilterExpression: { role: "malikse" } }
);

UserSchema.pre("save", function (this: any) {
  if (this.mobile === "" || this.mobile === null) {
    this.mobile = undefined;
  }
  if (this.email === "" || this.email === null) {
    this.email = undefined;
  }
  if (this.advisorCode === "" || this.advisorCode === null) {
    this.advisorCode = undefined;
  }
});

UserSchema.plugin(publicCacheHooks, { account: true });
UserSchema.plugin(regionCountHooks, { account: true });
export const User = mongoose.model<IUser>("User", UserSchema);
