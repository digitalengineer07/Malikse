import { isValidObjectId, type ClientSession, type PipelineStage } from "mongoose";
import { Property } from "../models/Property.model";
import { User } from "../models/User.model";
import { accountEnabled, identityApproved } from "./security";

export const publishedFilter = {
  status: "verified" as const,
  reservedDealId: null,
  "badges.fullyVerified": true,
  "advisorReview.decision": { $ne: "reject" as const },
  "verifierReview.decision": { $ne: "reject" as const },
  $and: [
    {
      $or: [
        { "advisorReview.decision": "approve" as const },
        { "verifierReview.decision": "approve" as const },
      ],
    },
  ],
};
export function enabledOwnerStages(populateOwner: boolean | "name" = false): PipelineStage[] {
  return [
    { $lookup: { from: User.collection.name, localField: "ownerId", foreignField: "_id", pipeline: [
      { $match: { isSuspended: { $ne: true }, isActive: { $ne: false } } },
      { $project: populateOwner === "name" ? { name: 1 } : populateOwner ? { _id: 1, name: 1, mobile: 1 } : { _id: 1 } },
    ], as: "availableOwner" } },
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
  if (!buyer || buyer.role !== "user" || !accountEnabled(buyer) || !identityApproved(buyer)) throw new OfferError(403, "Complete identity verification before contacting assigned staff or making an offer");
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
  if (property.status !== "verified" || !property.badges.fullyVerified || (property.advisorReview?.decision !== "approve" && property.verifierReview?.decision !== "approve") || !seller || !accountEnabled(seller)) throw new OfferError(409, "Offers are available only for fully approved published properties");
  if (property.ownerId.toString() === actorId) throw new OfferError(400, "You cannot make an offer on your own property");
  if (amount !== undefined && (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0)) throw new OfferError(400, "Enter a positive offer amount");
  if (property.reservedDealId) throw new OfferError(409, "This property is reserved");
  const staff = await assignedStaff(property);
  if (await hasBlockedPair(actorId, staff._id) || await hasBlockedPair(actorId, property.ownerId)) {
    throw new OfferError(403, "Messaging is unavailable because a user has blocked interaction", "USER_BLOCKED");
  }
  return property;
}

export async function assignedStaff(property: any, session?: ClientSession) {
  const id = property.assignedVerifierId || property.assignedAdvisorId;
  const role = property.assignedVerifierId ? "verifier" : "advisor";
  const staff = id && await User.findOne({ _id: id, role, isActive: { $ne: false }, isSuspended: { $ne: true } }).session(session ?? null);
  if (!staff) throw new OfferError(409, "Assigned staff is unavailable. Please try again after reassignment");
  return staff;
}
