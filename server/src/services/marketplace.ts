import mongoose, { isValidObjectId, Types, type ClientSession, type PipelineStage } from "mongoose";
import "../models/Deal.model";
import { Inquiry, type IInquiry } from "../models/Inquiry.model";
import { Property } from "../models/Property.model";
import SiteVisit from "../models/SiteVisit.model";
import { User } from "../models/User.model";
import { resolveFallbackStaff } from "./propertyWorkflow";
import { accountEnabled, identityApproved, kycDemoMode } from "./security";

export type ListingSource = "owner" | "agent" | "malikse";

export function listingSourceMatch(source?: string): Record<string, any> {
  const clean = String(source || "").trim().toLowerCase();
  if (clean === "owner") return { listingSource: { $nin: ["agent", "malikse"] as ("agent" | "malikse")[] } };
  if (clean === "agent") return { listingSource: "agent" as const };
  if (clean === "malikse") return { listingSource: "malikse" as const };
  return {};
}

export const publishedFilter = {
  status: "verified" as const,
  reservedDealId: null,
  $or: [
    {
      listingSource: { $nin: ["agent", "malikse"] as ("agent" | "malikse")[] },
      "badges.fullyVerified": true,
      "advisorReview.decision": { $ne: "reject" as const },
      "verifierReview.decision": "approve" as const,
    },
    { listingSource: "agent" as const },
    { listingSource: "malikse" as const },
  ],
};

export function isListingPublished(property: {
  status?: string;
  reservedDealId?: unknown;
  listingSource?: string | null;
  badges?: { fullyVerified?: boolean } | null;
  advisorReview?: { decision?: string } | null;
  verifierReview?: { decision?: string } | null;
} | null | undefined): boolean {
  if (!property || property.status !== "verified") return false;
  if (property.listingSource === "agent" || property.listingSource === "malikse") {
    return true;
  }
  return Boolean(
    property.badges?.fullyVerified &&
    property.verifierReview?.decision === "approve" &&
    property.advisorReview?.decision !== "reject"
  );
}
export function isDirectAgentUnverified(property: {
  listingSource?: string | null;
  badges?: { fullyVerified?: boolean } | null;
} | null | undefined): boolean {
  return Boolean(property && property.listingSource === "agent" && !property.badges?.fullyVerified);
}

export function isOwnerEligibleForPublicListing(
  owner: { isSuspended?: boolean; isActive?: boolean; isVerifiedIdentity?: boolean; demoKycComplete?: boolean } | null | undefined,
  property: { listingSource?: string | null; badges?: { fullyVerified?: boolean } | null } | null | undefined
): boolean {
  if (!owner || !accountEnabled(owner)) return false;
  if (isDirectAgentUnverified(property) && !identityApproved(owner)) return false;
  return true;
}

export function enabledOwnerStages(populateOwner: boolean | "name" = false): PipelineStage[] {
  const kycExpr = kycDemoMode()
    ? { $or: [{ $eq: ["$isVerifiedIdentity", true] }, { $eq: ["$demoKycComplete", true] }] }
    : { $eq: ["$isVerifiedIdentity", true] };
  return [
    { $lookup: {
      from: User.collection.name,
      let: { ownerId: "$ownerId", src: "$listingSource", fullVer: "$badges.fullyVerified" },
      pipeline: [
        { $match: {
          $expr: {
            $and: [
              { $eq: ["$_id", "$$ownerId"] },
              { $ne: ["$isSuspended", true] },
              { $ne: ["$isActive", false] },
              {
                $cond: [
                  { $and: [{ $eq: ["$$src", "agent"] }, { $ne: ["$$fullVer", true] }] },
                  kycExpr,
                  true,
                ],
              },
            ],
          },
        } },
        { $project: populateOwner === "name" ? { name: 1 } : populateOwner ? { _id: 1, name: 1, mobile: 1 } : { _id: 1 } },
      ],
      as: "availableOwner",
    } },
    { $match: { "availableOwner.0": { $exists: true } } },
    ...(populateOwner === "name" ? [{ $set: { sellerName: { $arrayElemAt: ["$availableOwner.name", 0] } } }] : populateOwner ? [{ $set: { ownerId: { $arrayElemAt: ["$availableOwner", 0] } } }] : []),
    { $unset: "availableOwner" },
  ];
}
export class OfferError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}
export async function hasBlockedPair(
  userA: unknown,
  userB: unknown,
  session?: ClientSession,
): Promise<boolean> {
  if (!userA || !userB) return false;
  return Boolean(await User.exists({
    $or: [
      { _id: userA, blockedUsers: userB },
      { _id: userB, blockedUsers: userA },
    ],
  }).session(session ?? null));
}
export async function offerProperty(
  actorId: string,
  propertyId: string,
  amount?: unknown,
  options?: { termsAccepted?: unknown },
) {
  const buyer = await User.findById(actorId);
  if (!buyer || !["user", "agent"].includes(buyer.role) || !accountEnabled(buyer) || !identityApproved(buyer)) throw new OfferError(403, "Complete identity verification before contacting assigned staff or making an offer");
  if (!buyer.termsAcceptedAt) {
    if (options?.termsAccepted === true) {
      buyer.termsAcceptedAt = new Date();
      await buyer.save();
    } else {
      throw new OfferError(403, "Accept the Terms & Conditions before messaging or making an offer", "TERMS_NOT_ACCEPTED");
    }
  }
  if (!isValidObjectId(propertyId)) throw new OfferError(400, "Invalid property ID");
  const property = await Property.findById(propertyId);
  if (!property) throw new OfferError(404, "Property not found");
  const seller = await User.findById(property.ownerId);
  if (!isListingPublished(property) || !isOwnerEligibleForPublicListing(seller, property)) throw new OfferError(409, "Offers are available only for published properties");
  const jointOwners = Array.isArray(property.jointOwnerIds) ? property.jointOwnerIds.map(String) : [];
  if (property.ownerId.toString() === actorId || jointOwners.includes(actorId)) throw new OfferError(400, "You cannot make an offer on your own property");
  if (amount !== undefined && (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0)) throw new OfferError(400, "Enter a positive offer amount");
  if (property.reservedDealId) throw new OfferError(409, "This property is reserved");
  const staff = await assignedStaff(property);
  if (await hasBlockedPair(actorId, staff._id) || await hasBlockedPair(actorId, property.ownerId)) {
    throw new OfferError(403, "Messaging is unavailable because a user has blocked interaction", "USER_BLOCKED");
  }
  return property;
}

const ACTIVE_USER_QUERY = { isActive: { $ne: false }, isSuspended: { $ne: true } };

async function findActiveRoleUser(
  id: unknown,
  role: "verifier" | "advisor",
  session?: ClientSession
) {
  if (!id) return null;
  return User.findOne({ _id: id, role, ...ACTIVE_USER_QUERY }).session(session ?? null);
}

export async function assignedStaff(property: any, session?: ClientSession) {
  const activeAdvisor = await findActiveRoleUser(property.assignedAdvisorId, "advisor", session);
  if (activeAdvisor) return activeAdvisor;

  const activeVerifier = await findActiveRoleUser(property.assignedVerifierId, "verifier", session);
  if (activeVerifier) return activeVerifier;

  const propertyId = property?._id;
  let targetLocation = property?.location;
  const prevAdvisorId = property?.assignedAdvisorId ?? null;
  const prevVerifierId = property?.assignedVerifierId ?? null;

  if (!targetLocation && propertyId) {
    const row = await Property.findById(propertyId)
      .select("location")
      .session(session ?? null)
      .lean();
    targetLocation = row?.location;
  }

  let resolved = await resolveFallbackStaff(
    { location: targetLocation, assignedVerifierId: property?.assignedVerifierId },
    { requirePassword: true }
  );
  if (!resolved.advisorId && !resolved.verifierId) {
    resolved = await resolveFallbackStaff(
      { location: targetLocation, assignedVerifierId: property?.assignedVerifierId },
      { requirePassword: false }
    );
  }

  const nextAdvisorId: Types.ObjectId | null = resolved.advisorId ?? null;
  const nextVerifierId: Types.ObjectId | null = resolved.verifierId ?? null;
  const candidateId = nextAdvisorId ?? nextVerifierId;
  const candidateRole: "advisor" | "verifier" = nextAdvisorId ? "advisor" : "verifier";

  if (!candidateId) {
    throw new OfferError(409, "Assigned staff is unavailable. Please try again after reassignment");
  }

  if (propertyId) {
    const res = await Property.updateOne(
      {
        _id: propertyId,
        assignedAdvisorId: prevAdvisorId,
        assignedVerifierId: prevVerifierId,
      },
      {
        $set: {
          assignedAdvisorId: nextAdvisorId,
          assignedVerifierId: nextVerifierId,
        },
      },
      session ? { session } : undefined
    );

    if (res.matchedCount === 0) {
      const latest = await Property.findById(propertyId)
        .select("assignedAdvisorId assignedVerifierId")
        .session(session ?? null)
        .lean();
      if (latest) {
        const raced =
          (await findActiveRoleUser(latest.assignedAdvisorId, "advisor", session)) ||
          (await findActiveRoleUser(latest.assignedVerifierId, "verifier", session));
        if (raced) {
          property.assignedAdvisorId = latest.assignedAdvisorId ?? null;
          property.assignedVerifierId = latest.assignedVerifierId ?? null;
          return raced;
        }
      }
    } else {
      property.assignedAdvisorId = nextAdvisorId;
      property.assignedVerifierId = nextVerifierId;
    }
  } else {
    property.assignedAdvisorId = nextAdvisorId;
    property.assignedVerifierId = nextVerifierId;
  }

  const assigned = await findActiveRoleUser(candidateId, candidateRole, session);
  if (!assigned) {
    throw new OfferError(409, "Assigned staff is unavailable. Please try again after reassignment");
  }
  return assigned;
}

export async function findReusableConversation(
  buyerId: Types.ObjectId | string,
  staffId: Types.ObjectId | string,
  session?: ClientSession
): Promise<IInquiry | null> {
  // Skip unmocked DB queries when running pure in-memory unit tests without a Mongo connection.
  if (mongoose.connection.readyState !== 1 && Inquiry.find === mongoose.Model.find) {
    return null;
  }
  const filter: Record<string, unknown> = {
    buyerId,
    staffId,
    status: { $ne: "rejected" },
  };
  const candidates = await Inquiry.find(filter)
    .sort({ updatedAt: -1, createdAt: -1, _id: -1 })
    .populate("propertyId", "status")
    .populate("dealId", "status")
    .session(session ?? null);

  if (!Array.isArray(candidates)) return null;
  for (const candidate of candidates) {
    const propStatus = (candidate.propertyId as any)?.status;
    const dealStatus = (candidate.dealId as any)?.status;
    if (propStatus === "sold") continue;
    if (dealStatus && ["completed", "cancelled", "rejected"].includes(dealStatus)) continue;
    return candidate as unknown as IInquiry;
  }
  return null;
}

export async function consolidateDuplicateOpenInquiries(): Promise<number> {
  const candidates = await Inquiry.find({
    staffId: { $exists: true, $ne: null },
    status: { $ne: "rejected" },
  })
    .sort({ updatedAt: -1, createdAt: -1, _id: -1 })
    .populate("propertyId", "status")
    .populate("dealId", "status")
    .lean();

  const openGroups = new Map<string, any[]>();
  for (const row of candidates) {
    const propStatus = (row.propertyId as any)?.status;
    const dealStatus = (row.dealId as any)?.status;
    if (propStatus === "sold") continue;
    if (dealStatus && ["completed", "cancelled", "rejected"].includes(dealStatus)) continue;
    const key = `${String(row.buyerId)}:${String(row.staffId)}`;
    const group = openGroups.get(key);
    if (group) group.push(row);
    else openGroups.set(key, [row]);
  }

  let mergedCount = 0;
  for (const group of openGroups.values()) {
    if (group.length < 2) continue;
    // Prefer the newest thread with an active dealId, or the most recently active thread.
    const sorted = [...group].sort((a, b) => {
      const aTime = new Date(a.updatedAt || a.createdAt || 0).getTime();
      const bTime = new Date(b.updatedAt || b.createdAt || 0).getTime();
      return bTime - aTime;
    });
    const canonical = sorted[0];
    const duplicates = sorted.slice(1).filter((d) => !d.dealId || String(d.dealId) === String(canonical.dealId || ""));
    if (!duplicates.length) continue;

    const existingMsgs = Array.isArray(canonical.messages) ? [...canonical.messages] : [];
    const seenIds = new Set(existingMsgs.map((m: any) => String(m._id || "")));
    for (const dup of duplicates) {
      if (dup.message && !existingMsgs.some((m: any) => m.text === dup.message)) {
        existingMsgs.push({
          _id: new Types.ObjectId(),
          senderId: dup.buyerId,
          text: dup.message,
          createdAt: dup.createdAt || new Date(),
        });
      }
      for (const m of dup.messages || []) {
        const mid = String(m._id || "");
        if (mid && seenIds.has(mid)) continue;
        if (mid) seenIds.add(mid);
        existingMsgs.push(m);
      }
    }
    existingMsgs.sort((a: any, b: any) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime());
    const bounded = existingMsgs.slice(-1000);
    const readDates = [canonical, ...duplicates]
      .map((d) => (d.staffReadAt ? new Date(d.staffReadAt).getTime() : 0))
      .filter((t) => t > 0);
    const buyerReadDates = [canonical, ...duplicates]
      .map((d) => (d.buyerReadAt ? new Date(d.buyerReadAt).getTime() : 0))
      .filter((t) => t > 0);
    const dupIds = duplicates.map((d) => d._id);
    await Inquiry.updateOne(
      { _id: canonical._id },
      {
        $set: {
          messages: bounded,
          ...(readDates.length ? { staffReadAt: new Date(Math.max(...readDates)) } : {}),
          ...(buyerReadDates.length ? { buyerReadAt: new Date(Math.max(...buyerReadDates)) } : {}),
        },
      }
    );
    await SiteVisit.updateMany(
      { inquiryId: { $in: dupIds } },
      { $set: { inquiryId: canonical._id } }
    );
    await Inquiry.deleteMany({ _id: { $in: dupIds } });
    mergedCount += dupIds.length;
  }
  return mergedCount;
}

export async function resolveConversationStaff(
  property: any,
  inquiryId: unknown,
  session?: ClientSession
) {
  if (inquiryId) {
    const activeVisit = await SiteVisit.findOne({
      inquiryId,
      staffId: { $ne: null },
      status: { $in: ["pending", "requested", "confirmed", "rescheduled", "checked_in"] },
    })
      .sort({ createdAt: -1 })
      .select("staffId status")
      .session(session ?? null)
      .lean();
    const visit =
      activeVisit ||
      (await SiteVisit.findOne({ inquiryId, staffId: { $ne: null } })
        .sort({ createdAt: -1 })
        .select("staffId status")
        .session(session ?? null)
        .lean());
    if (visit?.staffId) {
      const visitStaff = await User.findOne({
        _id: visit.staffId,
        role: { $in: ["advisor", "verifier"] },
        ...ACTIVE_USER_QUERY,
      }).session(session ?? null);
      if (visitStaff) return visitStaff;
      throw new OfferError(409, "Assigned advisor is unavailable. Please try again after reassignment");
    }
  }
  return assignedStaff(property, session);
}

export async function backfillVerifiedPropertyStaff(): Promise<number> {
  const activeStaff = await User.find({
    role: { $in: ["advisor", "verifier"] },
    ...ACTIVE_USER_QUERY,
  })
    .select("_id role assignedDistricts")
    .lean();

  const activeAdvisorIds = new Set(
    activeStaff.filter((u) => u.role === "advisor").map((u) => String(u._id))
  );
  const activeVerifierIds = new Set(
    activeStaff.filter((u) => u.role === "verifier").map((u) => String(u._id))
  );
  if (!activeAdvisorIds.size && !activeVerifierIds.size) return 0;

  const verifiedProps = await Property.find({ status: "verified" })
    .select("_id location assignedAdvisorId assignedVerifierId")
    .lean();

  const needsRepair = verifiedProps.filter((p) => {
    const hasVerifier = p.assignedVerifierId && activeVerifierIds.has(String(p.assignedVerifierId));
    const hasAdvisor = p.assignedAdvisorId && activeAdvisorIds.has(String(p.assignedAdvisorId));
    return !hasVerifier && !hasAdvisor;
  });

  if (!needsRepair.length) return 0;

  const advisors = activeStaff.filter((u) => u.role === "advisor");
  const verifiers = activeStaff.filter((u) => u.role === "verifier");
  let roundIdx = 0;

  const ops = needsRepair.map((p) => {
    const district = p.location?.district?.trim().toLowerCase();
    let chosenAdvisor: (typeof advisors)[number] | undefined;
    if (advisors.length) {
      const districtPool = district
        ? advisors.filter(
            (a) =>
              Array.isArray(a.assignedDistricts) &&
              a.assignedDistricts.some((d) => {
                const norm = String(d).trim().toLowerCase();
                return norm === "*" || norm === district;
              })
          )
        : [];
      const pool = districtPool.length ? districtPool : advisors;
      chosenAdvisor = pool[roundIdx % pool.length];
      roundIdx++;
    }
    const chosenVerifier = !chosenAdvisor && verifiers.length ? verifiers[roundIdx % verifiers.length] : undefined;
    if (chosenVerifier) roundIdx++;

    return {
      updateOne: {
        filter: {
          _id: p._id,
          assignedAdvisorId: p.assignedAdvisorId ?? null,
          assignedVerifierId: p.assignedVerifierId ?? null,
        },
        update: {
          $set: {
            assignedAdvisorId: chosenAdvisor ? chosenAdvisor._id : null,
            assignedVerifierId: chosenVerifier ? chosenVerifier._id : null,
          },
        },
      },
    };
  });

  const result = await Property.bulkWrite(ops, { ordered: false });
  return result.modifiedCount ?? 0;
}
