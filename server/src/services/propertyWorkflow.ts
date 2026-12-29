import { isValidObjectId, Types } from "mongoose";
import { AssignmentCursor } from "../models/AssignmentCursor.model";
import { IProperty, Property } from "../models/Property.model";
import SiteVisit from "../models/SiteVisit.model";
import { User } from "../models/User.model";
import { normalizeAdvisorCode } from "./advisorCodeService";

export const editableFields = ["requestedAdvisorId", "requestedAdvisorCode", "title", "description", "bedrooms", "bathrooms", "furnishing", "streetAddress", "type", "location", "parcelPoints", "khata", "khesra", "holdingNumber", "totalArea", "sellableArea", "boundary", "roadWidth", "price", "negotiable", "media", "disclosures"];
export const listingFields = (body: Record<string, unknown>) => Object.fromEntries(Object.entries(body).filter(([key]) => editableFields.includes(key) && key !== "media"));
export const canReadProperty = (property: IProperty, actor: { id: string; role: string }) =>
  actor.role === "admin" || property.ownerId.toString() === actor.id ||
  (actor.role === "advisor" && property.assignedAdvisorId?.toString() === actor.id) ||
  (actor.role === "verifier" && property.assignedVerifierId?.toString() === actor.id);

export async function maskPropertyLocationsForAdvisor<T extends Record<string, any>>(
  items: T[],
  actor?: { id: string; role: string } | null
): Promise<T[]> {
  if (!actor || actor.role !== "advisor" || !Array.isArray(items) || items.length === 0) {
    return items;
  }
  const propIds = Array.from(
    new Set(
      items
        .map((item) => String(item?._id ?? item?.id ?? ""))
        .filter((id) => isValidObjectId(id))
    )
  ).map((id) => new Types.ObjectId(id));

  let unlockedSet = new Set<string>();
  if (propIds.length && isValidObjectId(actor.id)) {
    const unlockedIds = await SiteVisit.find({
      staffId: new Types.ObjectId(actor.id),
      propertyId: { $in: propIds },
      $or: [
        { "staffCheckIn.codeVerified": true },
        { "verificationReport.codeVerified": true },
      ],
    }).distinct("propertyId");
    unlockedSet = new Set(unlockedIds.map((pid) => String(pid)));
  }

  return items.map((item) => {
    const id = String(item?._id ?? item?.id ?? "");
    if (unlockedSet.has(id)) {
      return { ...item, locationUnlocked: true };
    }
    const loc =
      item?.location && typeof item.location === "object"
        ? { ...item.location }
        : undefined;
    if (loc) {
      delete loc.lat;
      delete loc.lng;
    }
    const masked: Record<string, any> = {
      ...item,
      parcelPoints: [],
      locationUnlocked: false,
    };
    if (loc) {
      masked.location = loc;
    }
    delete masked.streetAddress;
    return masked as T;
  });
}

export function mediaInputError(input: unknown, current?: { photos?: string[]; videos?: string[] }) {
  if (input === undefined) return null;
  if (!input || typeof input !== "object" || Array.isArray(input)) return "Invalid media object";
  for (const [key, urls] of Object.entries(input)) {
    if (!["photos", "videos"].includes(key) || !Array.isArray(urls) || urls.length > (key === "photos" ? 10 : 0) || urls.some(url => typeof url !== "string")) return "Invalid media list";
    const existing = current?.[key as "photos" | "videos"] || [];
    if (JSON.stringify(urls) !== JSON.stringify(existing)) return "Use the property photo upload endpoint";
  }
  return null;
}

export function validateListing(data: any) {
  const object = (v: any) => v && typeof v === "object" && !Array.isArray(v);
  if (!object(data) || !object(data.location)) return "Provide valid listing and location objects";
  for (const key of ["state", "district", "block", "mauza", "address", "pincode"]) {
    const value = data.location[key];
    if (value !== undefined && (typeof value !== "string" || value.length > 500)) return "Invalid location text";
  }
  for (const key of ["title", "description", "khata", "khesra", "holdingNumber"]) {
    if (data[key] !== undefined && (typeof data[key] !== "string" || data[key].length > (key === "description" ? 10000 : 500))) return "Invalid listing text";
  }
  if (!["land", "flat", "house", "shop", "office"].includes(data.type)) return "Invalid property type";
  for (const key of ["bedrooms", "bathrooms"]) {
    const value = data[key];
    if (value !== undefined && (!Number.isInteger(value) || value < 0 || value > 99)) return `Invalid ${key}`;
  }
  if (data.furnishing !== undefined && !["unfurnished", "semi-furnished", "fully furnished"].includes(data.furnishing)) return "Invalid furnishing";
  if (data.streetAddress !== undefined && (typeof data.streetAddress !== "string" || data.streetAddress.length > 500)) return "Invalid street address";
  if (data.negotiable !== undefined && typeof data.negotiable !== "boolean") return "Invalid negotiable flag";
  if (data.boundary !== undefined && (typeof data.boundary !== "string" || data.boundary.length > 2000)) return "Invalid boundary";
  if (data.disclosures !== undefined) {
    if (!object(data.disclosures)) return "Invalid disclosures";
    for (const key of ["hasLoan", "hasDispute"]) if (data.disclosures[key] !== undefined && typeof data.disclosures[key] !== "boolean") return "Invalid disclosures";
    if (data.disclosures.possessionStatus !== undefined && (typeof data.disclosures.possessionStatus !== "string" || data.disclosures.possessionStatus.length > 200)) return "Invalid possession status";
  }
  if (data.media !== undefined && !object(data.media)) return "Invalid media";
  if (data.parcelPoints !== undefined && (!Array.isArray(data.parcelPoints) || data.parcelPoints.length > 500 || data.parcelPoints.some((p: any) => !object(p)))) return "Invalid boundary points";
  if (data.location?.pincode !== undefined && (typeof data.location.pincode !== "string" || (data.location.pincode !== "" && !/^[1-9]\d{5}$/.test(data.location.pincode)))) return "Enter a valid six-digit pincode";
  if (!data.location?.state?.trim() || !data.location?.district?.trim()) return "State and district are required";
  if (!Number.isFinite(data.location.lat) || Math.abs(data.location.lat) > 90 || !Number.isFinite(data.location.lng) || Math.abs(data.location.lng) > 180) return "Provide valid GPS coordinates";
  if (![data.price, data.totalArea, data.sellableArea].every(n => Number.isFinite(n) && n > 0)) return "Price and areas must be positive numbers";
  if (data.sellableArea > data.totalArea) return "Sellable area cannot exceed total area";
  if (data.roadWidth !== undefined && (!Number.isFinite(data.roadWidth) || data.roadWidth < 0)) return "Invalid road width";
  for (const kind of ["photos", "videos"]) {
    const urls = data.media?.[kind];
    if (urls !== undefined && (!Array.isArray(urls) || urls.length > (kind === "photos" ? 10 : 0) || urls.some((url: unknown) => typeof url !== "string" || !/^https?:\/\/\S+$/i.test(url)))) return "Media must contain http or https URLs";
  }
  if (data.parcelPoints?.some((p: any) => !Number.isFinite(p.lat) || Math.abs(p.lat) > 90 || !Number.isFinite(p.lng) || Math.abs(p.lng) > 180)) return "Invalid boundary coordinates";
  return null;
}

export function validateMalikSeListingBounds(data: any) {
  const object = (v: any) => v && typeof v === "object" && !Array.isArray(v);
  if (!object(data) || !object(data.location)) return "Provide valid listing and location objects";
  if (!["land", "flat", "house", "shop", "office"].includes(data.type)) return "Invalid property type";
  if (typeof data.location.state !== "string" || !data.location.state.trim() || data.location.state.length > 500) {
    return "State is required";
  }
  if (typeof data.location.district !== "string" || !data.location.district.trim() || data.location.district.length > 500) {
    return "District is required";
  }
  const { lat, lng } = data.location;
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) {
    return "Provide valid non-zero GPS coordinates";
  }
  if (![data.price, data.totalArea, data.sellableArea].every((n) => Number.isFinite(n) && n > 0)) {
    return "Price and areas must be positive numbers";
  }
  if (data.sellableArea > data.totalArea) return "Sellable area cannot exceed total area";
  if (data.title !== undefined && (typeof data.title !== "string" || data.title.length > 500)) return "Invalid title";
  if (data.description !== undefined && (typeof data.description !== "string" || data.description.length > 10000)) return "Invalid description";
  if (data.roadWidth !== undefined && (!Number.isFinite(data.roadWidth) || data.roadWidth < 0)) return "Invalid road width";
  if (
    data.parcelPoints !== undefined &&
    (!Array.isArray(data.parcelPoints) ||
      data.parcelPoints.length > 500 ||
      data.parcelPoints.some(
        (p: any) =>
          !object(p) ||
          !Number.isFinite(p.lat) ||
          Math.abs(p.lat) > 90 ||
          !Number.isFinite(p.lng) ||
          Math.abs(p.lng) > 180 ||
          (p.lat === 0 && p.lng === 0)
      ))
  ) {
    return "Invalid boundary coordinates";
  }
  return null;
}

export const activeStaffFilter = { isActive: { $ne: false }, isSuspended: { $ne: true }, passwordHash: { $exists: true, $nin: [null, ""] } };
export const operationalStaffFilter = { isActive: { $ne: false }, isSuspended: { $ne: true } };

export async function availableStaff(
  role: "advisor" | "verifier",
  preferred?: unknown,
  requirePassword = true
) {
  const filter = requirePassword ? activeStaffFilter : operationalStaffFilter;
  if (preferred && await User.exists({ _id: preferred, role, ...filter })) return preferred;
  const people = await User.find({ role, ...filter }).select("_id").sort({ _id: 1 });
  if (!people.length) return undefined;
  // Initialize separately: concurrent first-use upserts can collide on _id.
  try { await AssignmentCursor.updateOne({ _id: role }, { $setOnInsert: { sequence: 0 } }, { upsert: true }); }
  catch (error: any) { if (error.code !== 11000) throw error; }
  const cursor = await AssignmentCursor.findOneAndUpdate({ _id: role }, { $inc: { sequence: 1 } }, { returnDocument: "after" });
  return people[(cursor!.sequence! - 1) % people.length]._id;
}

export async function resolveFallbackStaff(
  property: Pick<IProperty, "location" | "assignedVerifierId">,
  options?: { requirePassword?: boolean }
): Promise<{ advisorId?: Types.ObjectId; verifierId?: Types.ObjectId }> {
  const requirePassword = options?.requirePassword ?? true;
  const filter = requirePassword ? activeStaffFilter : operationalStaffFilter;

  // Auto-Assignment Tier 1 — District Match
  const district = property.location?.district?.trim();
  if (district) {
    const escapedDistrict = district.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const districtRegex = new RegExp(`^${escapedDistrict}$`, "i");
    const districtAdvisors = await User.find({
      role: "advisor",
      ...filter,
      $or: [
        { assignedDistricts: districtRegex },
        { assignedDistricts: "*" },
      ],
    }).select("_id").sort({ _id: 1 });

    if (districtAdvisors.length > 0) {
      const cursorKey = `advisor_district_${district.toLowerCase().replace(/[^a-z0-9]/g, "_")}`;
      try {
        await AssignmentCursor.updateOne({ _id: cursorKey }, { $setOnInsert: { sequence: 0 } }, { upsert: true });
      } catch (error: any) {
        if (error.code !== 11000) throw error;
      }
      const cursor = await AssignmentCursor.findOneAndUpdate({ _id: cursorKey }, { $inc: { sequence: 1 } }, { returnDocument: "after" });
      const selected = districtAdvisors[(cursor!.sequence! - 1) % districtAdvisors.length]._id;
      return { advisorId: selected as Types.ObjectId };
    }
  }

  // Auto-Assignment Tier 2 — Global Round-Robin across all active advisors
  const globalAdvisorId = await availableStaff("advisor", undefined, requirePassword);
  if (globalAdvisorId) {
    return { advisorId: globalAdvisorId as Types.ObjectId };
  }

  // Auto-Assignment Tier 3 — Fallback to active Verifier
  const fallbackVerifierId = await availableStaff("verifier", property.assignedVerifierId, requirePassword);
  if (fallbackVerifierId) {
    return { verifierId: fallbackVerifierId as Types.ObjectId };
  }

  return {};
}

export async function resolvePropertyStaff(
  property: IProperty
): Promise<{ advisorId?: Types.ObjectId; verifierId?: Types.ObjectId }> {
  // Step 1: Check Manual Request (either ADV-XXXXXX code or ObjectId)
  const requested = property.requestedAdvisorCode || property.requestedAdvisorId || property.assignedAdvisorId;
  if (requested) {
    const raw = typeof requested === "string" ? requested : String(requested);
    const normalized = normalizeAdvisorCode(raw);
    const isObjectId = isValidObjectId(raw);

    const advisor = await User.findOne({
      $or: [
        ...(normalized ? [{ advisorCode: normalized }] : []),
        ...(isObjectId ? [{ _id: raw }] : []),
      ],
      role: "advisor",
      ...activeStaffFilter,
    });

    if (advisor) {
      return { advisorId: advisor._id as Types.ObjectId };
    }
    // If a specific advisor was explicitly requested by user but is unavailable, fail fast
    if (property.requestedAdvisorCode || property.requestedAdvisorId) {
      throw new Error("Requested Advisor is unavailable");
    }
  }

  return resolveFallbackStaff(property, { requirePassword: true });
}

export function historyEvent(actor: { id: string; role: string }, from: string, to: string, action: string, extra: object = {}) {
  return { actorId: actor.id, role: actor.role, fromStatus: from, toStatus: to, action, at: new Date(), ...extra };
}

export type PhotoEditState = {
  canReplacePhotos: boolean;
  claimed: boolean;
  lockReason: string;
};

const CYCLE_BOUNDARY_ACTIONS = new Set([
  "draft_created",
  "submission_queued",
  "submitted",
  "resubmitted",
]);

const CLAIM_OR_DECISION_ACTIONS = new Set([
  "claimed",
  "approve",
  "reject",
  "correction",
]);

export function hasActiveReviewClaim(
  property: Partial<IProperty> & { verificationHistory?: any[] },
  options?: { role?: "advisor" | "verifier"; status?: string }
): boolean {
  const history = Array.isArray(property.verificationHistory) ? property.verificationHistory : [];
  const stageTwoVerifierCheck = Boolean(
    options?.status === "advisor_verified" && options?.role === "verifier"
  );

  for (let i = history.length - 1; i >= 0; i--) {
    const entry = history[i];
    const action = entry?.action;
    if (CYCLE_BOUNDARY_ACTIONS.has(action)) break;
    if (stageTwoVerifierCheck) {
      // Stop at the Stage 1 -> Stage 2 transition so an advisor's prior approval
      // does not block the auto-assigned verifier from claiming Stage 2.
      if (entry?.toStatus === "advisor_verified" && entry?.fromStatus !== "advisor_verified") {
        break;
      }
      if (entry?.role === "advisor" && action === "approve") {
        break;
      }
      if (CLAIM_OR_DECISION_ACTIONS.has(action) && entry?.role === "verifier") {
        return true;
      }
      continue;
    }
    if (CLAIM_OR_DECISION_ACTIONS.has(action)) return true;
  }
  return false;
}

export function photoEditState(
  property: Partial<IProperty> & { verificationHistory?: any[] },
  actorRole?: string
): PhotoEditState {
  const status = property.status || "draft";
  if (status === "draft" || status === "correction_required") {
    return { canReplacePhotos: true, claimed: false, lockReason: "" };
  }
  if (status === "pending") {
    const advisorSubmitted = Boolean(property.advisorReview && typeof property.advisorReview === "object" && (property.advisorReview as any).submittedAt);
    const verifierSubmitted = Boolean(property.verifierReview && typeof property.verifierReview === "object" && (property.verifierReview as any).submittedAt);
    if (advisorSubmitted || verifierSubmitted || hasActiveReviewClaim(property)) {
      return {
        canReplacePhotos: false,
        claimed: true,
        lockReason: "A reviewer has claimed this listing. Photo replacement is locked.",
      };
    }
    return { canReplacePhotos: true, claimed: false, lockReason: "" };
  }
  if (status === "queued") {
    return {
      canReplacePhotos: false,
      claimed: false,
      lockReason: "Your submission is being processed. Please wait a moment.",
    };
  }
  if (status === "advisor_verified") {
    return {
      canReplacePhotos: false,
      claimed: true,
      lockReason: "Advisor verification is complete. Photos are locked for final document check.",
    };
  }
  if (status === "verified") {
    if (isDirectListingSource(property.listingSource)) {
      if (property.listingSource !== "malikse" && property.badges?.fullyVerified) {
        return {
          canReplacePhotos: false,
          claimed: true,
          lockReason: "This listing was verified by MalikSe staff. Photos are locked to preserve its Verified badge.",
        };
      }
      if (actorRole !== undefined && !["agent", "malikse"].includes(actorRole)) {
        return {
          canReplacePhotos: false,
          claimed: true,
          lockReason: "Only active Agent or MalikSe accounts can edit photos on a live direct listing.",
        };
      }
      return { canReplacePhotos: true, claimed: false, lockReason: "" };
    }
    return {
      canReplacePhotos: false,
      claimed: true,
      lockReason: "This listing is verified and live. Photos are locked.",
    };
  }
  return {
    canReplacePhotos: false,
    claimed: true,
    lockReason: "Photos cannot be changed in the current listing status.",
  };
}

// Version checks prevent simultaneous reviewers or edits from overwriting decisions.
export async function transition(property: IProperty, changes: object, event: object, session?: import("mongoose").ClientSession) {
  const updated = await Property.findOneAndUpdate({ _id: property._id, __v: property.__v, status: property.status }, {
    $set: changes, $inc: { __v: 1 }, $push: { verificationHistory: event },
  }, { returnDocument: "after", runValidators: true, session });
  return updated;
}

export function isDirectListingSource(source?: string | null): boolean {
  return source === "agent" || source === "malikse";
}

export function canEditListingInStatus(
  property: { listingSource?: string | null; status?: string; badges?: { fullyVerified?: boolean } | null },
  actorRole?: string
): boolean {
  if (property.status === "draft" || property.status === "correction_required") return true;
  if (property.listingSource !== "malikse" && property.badges?.fullyVerified) return false;
  if (actorRole !== undefined && !["agent", "malikse"].includes(actorRole)) return false;
  return isDirectListingSource(property.listingSource) && property.status === "verified";
}

export const publicFields = "referenceCode listingSource directPublishedAt title description bedrooms bathrooms furnishing type location parcelPoints totalArea sellableArea boundary roadWidth price negotiable media disclosures status badges firstPublishedAt createdAt updatedAt";
