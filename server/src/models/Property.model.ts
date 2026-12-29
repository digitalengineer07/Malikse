import mongoose, { Schema, Document } from "mongoose";
import { publicCacheHooks } from "../services/publicCacheHooks";
import { regionCountHooks } from "../services/regionCountHooks";

export interface IProperty extends Document {
  __v: number;
  referenceCode?: string;
  title?: string;
  description?: string;
  bedrooms?: number;
  bathrooms?: number;
  furnishing?: "unfurnished" | "semi-furnished" | "fully furnished";
  streetAddress?: string;
  ownerId: mongoose.Types.ObjectId;
  jointOwnerIds: mongoose.Types.ObjectId[];
  listingSource?: "owner" | "agent" | "malikse";
  directPublishedAt?: Date;
  type: "land" | "flat" | "house" | "shop" | "office";
  location: {
    state: string;
    district: string;
    pincode?: string;
    block: string;
    mauza: string;
    policeStation: string;
    lat: number;
    lng: number;
  };
  parcelPoints?: { lat: number; lng: number }[];
  khata?: string;
  khesra?: string;
  holdingNumber?: string;
  totalArea: number;
  sellableArea: number;
  boundary?: string;
  roadWidth?: number;
  price: number;
  negotiable: boolean;
  media: { photos: string[]; videos: string[] };
  documents: mongoose.Types.ObjectId[];
  uploadReceipts?: Map<string, string>;
  documentUploadLease?: string;
  documentUploadUntil?: Date;
  disclosures: { hasLoan: boolean; hasDispute: boolean; possessionStatus: string };
  status: "draft" | "queued" | "pending" | "advisor_verified" | "correction_required" | "rejected" | "verified" | "sold";
  submission?: { id: string; digest: string; attempts: number; nextAttemptAt: Date; leaseUntil?: Date; leaseToken?: string; error?: string; completedAt?: Date };
  requestedAdvisorId?: string;
  requestedAdvisorCode?: string;
  firstPublishedAt?: Date;
  reservedDealId?: mongoose.Types.ObjectId;
  soldAt?: Date;
  soldBy?: mongoose.Types.ObjectId;
  assignedVerifierId?: mongoose.Types.ObjectId;
  advisorReview?: any;
  verifierReview?: any;
  verificationHistory: any[];
  badges: {
    identityVerified: boolean;
    documentsChecked: boolean;
    siteVisited: boolean;
    lawyerReviewed: boolean;
    fullyVerified: boolean;
  };
  assignedAdvisorId?: mongoose.Types.ObjectId;
  rejectionReason?: string;
  createdAt: Date;
}

const PropertySchema = new Schema<IProperty>(
  {
    referenceCode: { type: String, trim: true, uppercase: true, maxlength: 24 },
    title: { type: String, trim: true, maxlength: 500 },
    description: { type: String, maxlength: 10000 },
    assignedVerifierId: { type: Schema.Types.ObjectId, ref: "User" },
    requestedAdvisorId: { type: String, trim: true, maxlength: 32 },
    requestedAdvisorCode: { type: String, trim: true, uppercase: true, maxlength: 16 },
    firstPublishedAt: Date,
    reservedDealId: { type: Schema.Types.ObjectId, ref: "Deal" },
    soldAt: Date,
    soldBy: { type: Schema.Types.ObjectId, ref: "User" },
    advisorReview: Schema.Types.Mixed,
    verifierReview: Schema.Types.Mixed,
    verificationHistory: { type: [Schema.Types.Mixed], default: [] } as any,
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    jointOwnerIds: { type: [Schema.Types.ObjectId], ref: "User", default: [] },
    listingSource: {
      type: String,
      enum: ["owner", "agent", "malikse"],
      default: "owner",
    },
    directPublishedAt: Date,
    type: {
      type: String,
      enum: ["land", "flat", "house", "shop", "office"],
      required: true,
    },
    location: {
      state: { type: String, required: true },
      district: { type: String, required: true },
      pincode: { type: String, trim: true, default: "", validate: { validator: (value: string) => !value || /^[1-9]\d{5}$/.test(value), message: "Enter a valid six-digit pincode" } },
      block: { type: String, default: "" },
      mauza: { type: String, default: "" },
      policeStation: { type: String, default: "" },
      lat: { type: Number, required: true },
      lng: { type: Number, required: true },
    },
    parcelPoints: {
      type: [
        {
          lat: { type: Number, required: true },
          lng: { type: Number, required: true },
        },
      ],
      default: [],
    },
    khata: String,
    bedrooms: { type: Number, min: 0, max: 99, validate: Number.isInteger },
    bathrooms: { type: Number, min: 0, max: 99, validate: Number.isInteger },
    furnishing: { type: String, enum: ["unfurnished", "semi-furnished", "fully furnished"] },
    streetAddress: { type: String, trim: true, maxlength: 500 },
    khesra: String,
    holdingNumber: String,
    totalArea: { type: Number, required: true },
    sellableArea: { type: Number, required: true },
    boundary: String,
    roadWidth: Number,
    price: { type: Number, required: true },
    negotiable: { type: Boolean, default: true },
    media: {
      photos: { type: [String], default: [] },
      videos: { type: [String], default: [] },
    },
    uploadReceipts: { type: Map, of: String, select: false },
    documentUploadLease: String,
    documentUploadUntil: Date,
    documents: { type: [Schema.Types.ObjectId], ref: "Document", default: [] },
    disclosures: {
      hasLoan: { type: Boolean, default: false },
      hasDispute: { type: Boolean, default: false },
      possessionStatus: { type: String, default: "With Owner" },
    },
    status: {
      type: String,
      enum: ["draft", "queued", "pending", "advisor_verified", "correction_required", "rejected", "verified", "sold"],
      default: "draft",
    },
    badges: {
      identityVerified: { type: Boolean, default: false },
      documentsChecked: { type: Boolean, default: false },
      siteVisited: { type: Boolean, default: false },
      lawyerReviewed: { type: Boolean, default: false },
      fullyVerified: { type: Boolean, default: false },
    },
    assignedAdvisorId: { type: Schema.Types.ObjectId, ref: "User" },
    rejectionReason: String,
    submission: {
      type: new Schema({
        id: String, digest: String, attempts: { type: Number, default: 0 },
        nextAttemptAt: Date, leaseUntil: Date, leaseToken: String,
        error: String, completedAt: Date,
      }, { _id: false }),
      default: undefined,
    },
  },
  { timestamps: true }
);

// Geospatial + search indexes
PropertySchema.index({ referenceCode: 1 }, { name: "property_reference_code", unique: true, sparse: true });
PropertySchema.index({ "location.lat": 1, "location.lng": 1 });
PropertySchema.index({ status: 1, price: 1 });
PropertySchema.index({ type: 1, status: 1 });
// Additive secondary indexes; existing indexes are retained until measured.
PropertySchema.index({ title: "text", "location.state": "text", "location.district": "text", "location.block": "text", "location.mauza": "text" }, { name: "property_location_text", default_language: "none" });
PropertySchema.index({ status: 1, type: 1, createdAt: -1, _id: -1 }, { name: "property_type_newest" });
PropertySchema.index({ status: 1, price: 1, createdAt: -1, _id: -1 }, { name: "property_price_newest" });
PropertySchema.index({ status: 1, "submission.nextAttemptAt": 1, "submission.leaseUntil": 1 }, { name: "property_submission_queue" });
PropertySchema.index({ ownerId: 1, createdAt: -1 }, { name: "property_owner_newest" });
PropertySchema.index({ assignedAdvisorId: 1, updatedAt: -1 }, { name: "property_advisor_updated" });
PropertySchema.index({ assignedVerifierId: 1, updatedAt: -1 }, { name: "property_verifier_updated" });
PropertySchema.index({ status: 1, createdAt: -1, _id: -1 }, { name: "property_status_newest" });

PropertySchema.index({ createdAt: -1, _id: -1 }, { name: "property_cursor" });
PropertySchema.index({ ownerId: 1, createdAt: -1, _id: -1 }, { name: "property_owner_cursor" });
PropertySchema.index({ status: 1, "location.district": 1, createdAt: -1, _id: -1 }, { name: "property_district_cursor" });
PropertySchema.index({ "verificationHistory.actorId": 1, createdAt: -1, _id: -1 }, { name: "property_history_actor_cursor" });
PropertySchema.plugin(publicCacheHooks);
PropertySchema.plugin(regionCountHooks);
const publicIndex = { status: "verified", "badges.fullyVerified": true };
PropertySchema.index({ createdAt: -1, _id: -1 }, { name: "single_review_public_newest", partialFilterExpression: publicIndex });
PropertySchema.index({ type: 1, createdAt: -1, _id: -1 }, { name: "single_review_public_type_newest", partialFilterExpression: publicIndex });
PropertySchema.index({ "location.state": 1, "location.district": 1, createdAt: -1, _id: -1 }, { name: "single_review_public_location_newest", partialFilterExpression: publicIndex });
PropertySchema.index({ "location.state": 1, "location.district": 1, "location.pincode": 1, createdAt: -1, _id: -1 }, { name: "single_review_public_pincode_newest", partialFilterExpression: publicIndex });
const activePublishedIndex = { status: "verified", reservedDealId: null };
PropertySchema.index({ listingSource: 1, createdAt: -1, _id: -1 }, { name: "property_source_public_newest", partialFilterExpression: activePublishedIndex });
PropertySchema.index({ listingSource: 1, type: 1, createdAt: -1, _id: -1 }, { name: "property_source_public_type_newest", partialFilterExpression: activePublishedIndex });
export const Property = mongoose.model<IProperty>("Property", PropertySchema);
