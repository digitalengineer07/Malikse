import mongoose, { Document, Schema, Types } from "mongoose";

export const SITE_VISIT_STATUSES = [
  "pending",
  "requested",
  "confirmed",
  "rescheduled",
  "checked_in",
  "completed",
  "cancelled",
  "no_show",
] as const;

export type SiteVisitStatus = (typeof SITE_VISIT_STATUSES)[number];

export const SITE_VISIT_OUTCOMES = [
  "location_matched",
  "boundary_clarified",
  "discrepancy_noted",
] as const;

export type SiteVisitVerificationOutcome = (typeof SITE_VISIT_OUTCOMES)[number];

export interface ISiteVisitCheckIn {
  checkedInAt?: Date;
  lat?: number;
  lng?: number;
  accuracyMeters?: number;
  distanceMeters?: number;
  withinRange?: boolean;
  codeVerified?: boolean;
  failedCodeAttempts?: number;
  lockedAt?: Date;
}

export interface ISiteVisitVerificationReport {
  outcome?: SiteVisitVerificationOutcome;
  notes?: string;
  verifiedLat?: number;
  verifiedLng?: number;
  distanceMeters?: number;
  codeVerified?: boolean;
  completedAt?: Date;
  completedBy?: Types.ObjectId;
}

export interface ISiteVisitHistoryEntry {
  action: string;
  by: Types.ObjectId;
  at: Date;
  note?: string;
  scheduledDate?: string;
  slotStart?: string;
  slotEnd?: string;
}

export interface ISiteVisit extends Document {
  propertyId: Types.ObjectId;
  buyerId: Types.ObjectId;
  ownerId: Types.ObjectId;
  assignedVerifierId?: Types.ObjectId;
  staffId?: Types.ObjectId;
  inquiryId?: Types.ObjectId;
  scheduledDate: string;
  slotStart: string;
  slotEnd: string;
  slotLabel: string;
  slotStartUtc: Date;
  slotEndUtc: Date;
  status: SiteVisitStatus;
  visitorsCount: number;
  buyerNote: string;
  staffNote: string;
  rescheduleReason: string;
  cancelReason: string;
  cancelledBy?: Types.ObjectId;
  checkInCode: string;
  buyerCheckIn?: ISiteVisitCheckIn;
  staffCheckIn?: ISiteVisitCheckIn;
  verificationReport?: ISiteVisitVerificationReport;
  requestKey?: string;
  history: ISiteVisitHistoryEntry[];
  createdAt: Date;
  updatedAt: Date;
}

const checkInSchema = new Schema<ISiteVisitCheckIn>(
  {
    checkedInAt: Date,
    lat: Number,
    lng: Number,
    accuracyMeters: Number,
    distanceMeters: Number,
    withinRange: Boolean,
    codeVerified: Boolean,
    failedCodeAttempts: { type: Number, default: 0 },
    lockedAt: Date,
  },
  { _id: false }
);

const verificationReportSchema = new Schema<ISiteVisitVerificationReport>(
  {
    outcome: { type: String, enum: SITE_VISIT_OUTCOMES },
    notes: String,
    verifiedLat: Number,
    verifiedLng: Number,
    distanceMeters: Number,
    codeVerified: Boolean,
    completedAt: Date,
    completedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { _id: false }
);

const historyEntrySchema = new Schema<ISiteVisitHistoryEntry>(
  {
    action: { type: String, required: true },
    by: { type: Schema.Types.ObjectId, ref: "User", required: true },
    at: { type: Date, default: Date.now },
    note: String,
    scheduledDate: String,
    slotStart: String,
    slotEnd: String,
  },
  { _id: false }
);

const siteVisitSchema = new Schema<ISiteVisit>(
  {
    propertyId: { type: Schema.Types.ObjectId, ref: "Property", required: true },
    buyerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    assignedVerifierId: { type: Schema.Types.ObjectId, ref: "User", required: false },
    staffId: { type: Schema.Types.ObjectId, ref: "User", required: false },
    inquiryId: { type: Schema.Types.ObjectId, ref: "Inquiry" },
    scheduledDate: { type: String, required: true },
    slotStart: { type: String, required: true },
    slotEnd: { type: String, required: true },
    slotLabel: { type: String, required: true },
    slotStartUtc: { type: Date, required: true },
    slotEndUtc: { type: Date, required: true },
    status: {
      type: String,
      enum: SITE_VISIT_STATUSES,
      default: "pending",
      required: true,
    },
    visitorsCount: { type: Number, default: 1, min: 1, max: 5 },
    buyerNote: { type: String, default: "" },
    staffNote: { type: String, default: "" },
    rescheduleReason: { type: String, default: "" },
    cancelReason: { type: String, default: "" },
    cancelledBy: { type: Schema.Types.ObjectId, ref: "User" },
    checkInCode: { type: String, required: true },
    buyerCheckIn: checkInSchema,
    staffCheckIn: checkInSchema,
    verificationReport: verificationReportSchema,
    requestKey: String,
    history: { type: [historyEntrySchema], default: [] },
  },
  { timestamps: true }
);

siteVisitSchema.index(
  { buyerId: 1, requestKey: 1 },
  {
    unique: true,
    partialFilterExpression: {
      requestKey: { $exists: true, $type: "string" },
    },
  }
);
siteVisitSchema.index({ propertyId: 1, scheduledDate: 1, slotStart: 1, status: 1 });
siteVisitSchema.index({ staffId: 1, scheduledDate: 1, slotStart: 1, status: 1 });
siteVisitSchema.index({ buyerId: 1, createdAt: -1, _id: -1 });
siteVisitSchema.index({ assignedVerifierId: 1, createdAt: -1, _id: -1 });
siteVisitSchema.index({ staffId: 1, createdAt: -1, _id: -1 });
siteVisitSchema.index({ propertyId: 1, createdAt: -1, _id: -1 });
siteVisitSchema.index({ status: 1, slotStartUtc: 1 });
siteVisitSchema.index({ createdAt: -1, _id: -1 });

export default mongoose.model<ISiteVisit>("SiteVisit", siteVisitSchema);
