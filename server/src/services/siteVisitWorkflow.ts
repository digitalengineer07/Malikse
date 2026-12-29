import { randomInt } from "crypto";
import mongoose, { Types } from "mongoose";
import { AssignmentCursor } from "../models/AssignmentCursor.model";
import { Inquiry } from "../models/Inquiry.model";
import { Notification } from "../models/Notification.model";
import { Property } from "../models/Property.model";
import SiteVisit, {
  ISiteVisit,
  SITE_VISIT_OUTCOMES,
  SiteVisitVerificationOutcome,
} from "../models/SiteVisit.model";
import { User } from "../models/User.model";
import { wakeChat } from "./chatActivity";
import {
  OfferError,
  hasBlockedPair,
  isListingPublished,
} from "./marketplace";
import { publicFields } from "./propertyWorkflow";
import { publishLive } from "./realtime";
import { accountEnabled, identityApproved } from "./security";
import { notifyAfterCommit, type NotificationInput } from "./transientNotifications";

export const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
export const MAX_VISIT_ADVANCE_DAYS = 30;
export const ON_SITE_RADIUS_METERS = 300;
export const MAX_FAILED_CODE_ATTEMPTS = 5;
export const ACTIVE_VISIT_STATUSES = [
  "pending",
  "requested",
  "confirmed",
  "rescheduled",
  "checked_in",
] as const;

const visitCoordinatorFilter = {
  role: { $in: ["admin", "verifier"] as const },
  isActive: { $ne: false },
  isSuspended: { $ne: true },
  deletionRequestedAt: { $exists: false },
};

async function dispatchVisitNotifications(
  session: mongoose.ClientSession,
  notify: (items: NotificationInput[]) => void,
  items: NotificationInput[]
) {
  const recipients = new Map<string, NotificationInput>();
  for (const item of items) {
    const recipient = String(item.recipient);
    if (recipient !== item.data.actorId && !recipients.has(recipient)) recipients.set(recipient, item);
  }
  const alerts = [...recipients.values()];
  if (!alerts.length) return;
  const created = await Notification.create(
    alerts.map((item) => ({
      recipient: item.recipient,
      title: item.title,
      body: item.body,
      data: item.data,
      realtimeAt: new Date(),
      deliveredAt: new Date(),
    })),
    { session, ordered: true }
  );
  notify(
    alerts.map((item, idx) => ({
      ...item,
      persistedId: created[idx]?._id ? String(created[idx]._id) : undefined,
    }))
  );
}

export interface VisitSlotDef {
  start: string;
  end: string;
  label: string;
}

/**
 * Default daily site visit windows strictly between 06:00 AM and 06:00 PM IST.
 */
export const VISIT_SLOTS: VisitSlotDef[] = [
  { start: "06:00", end: "08:00", label: "06:00 AM - 08:00 AM IST" },
  { start: "08:00", end: "10:00", label: "08:00 AM - 10:00 AM IST" },
  { start: "10:00", end: "12:00", label: "10:00 AM - 12:00 PM IST" },
  { start: "12:00", end: "14:00", label: "12:00 PM - 02:00 PM IST" },
  { start: "14:00", end: "16:00", label: "02:00 PM - 04:00 PM IST" },
  { start: "16:00", end: "18:00", label: "04:00 PM - 06:00 PM IST" },
];

export class SiteVisitError extends OfferError {
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(status, message);
    this.code = code;
  }
}

export function istDateString(date: Date = new Date()): string {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const d = String(ist.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseSlotBoundsUtc(
  scheduledDate: string,
  slotStart: string,
  now: Date = new Date(),
  enforceFutureWindow = true
) {
  if (typeof scheduledDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(scheduledDate)) {
    throw new SiteVisitError(400, "Enter a valid visit date (YYYY-MM-DD)");
  }
  const [yStr, mStr, dStr] = scheduledDate.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  const check = new Date(Date.UTC(y, m - 1, d));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() + 1 !== m ||
    check.getUTCDate() !== d
  ) {
    throw new SiteVisitError(400, "Invalid calendar date");
  }

  const slot = VISIT_SLOTS.find((s) => s.start === slotStart);
  if (!slot) {
    throw new SiteVisitError(
      400,
      "Select a valid IST time slot between 06:00 AM and 06:00 PM IST"
    );
  }

  const slotStartUtc = new Date(`${scheduledDate}T${slot.start}:00+05:30`);
  const slotEndUtc = new Date(`${scheduledDate}T${slot.end}:00+05:30`);
  if (!Number.isFinite(slotStartUtc.getTime()) || !Number.isFinite(slotEndUtc.getTime())) {
    throw new SiteVisitError(400, "Invalid slot timestamp");
  }

  const todayIst = istDateString(now);
  const maxDate = istDateString(
    new Date(now.getTime() + MAX_VISIT_ADVANCE_DAYS * 86400000)
  );

  if (scheduledDate < todayIst) {
    throw new SiteVisitError(400, "Cannot schedule a site visit on a past date");
  }
  if (scheduledDate > maxDate) {
    throw new SiteVisitError(
      400,
      `Site visits can be scheduled up to ${MAX_VISIT_ADVANCE_DAYS} days in advance`
    );
  }
  if (enforceFutureWindow && slotEndUtc.getTime() <= now.getTime() + 15 * 60 * 1000) {
    throw new SiteVisitError(
      400,
      "This time slot has already passed or is closing soon. Choose a later slot between 06:00 AM and 06:00 PM IST"
    );
  }

  return { slot, slotStartUtc, slotEndUtc };
}

export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function distanceToPropertyMeters(
  property: {
    location?: { lat?: number; lng?: number };
    parcelPoints?: Array<{ lat: number; lng: number }>;
  },
  lat: number,
  lng: number
): number | null {
  const points: Array<{ lat: number; lng: number }> = [];
  if (
    typeof property.location?.lat === "number" &&
    typeof property.location?.lng === "number" &&
    Number.isFinite(property.location.lat) &&
    Number.isFinite(property.location.lng)
  ) {
    points.push({ lat: property.location.lat, lng: property.location.lng });
  }
  if (Array.isArray(property.parcelPoints)) {
    for (const pt of property.parcelPoints) {
      if (
        pt &&
        typeof pt.lat === "number" &&
        typeof pt.lng === "number" &&
        Number.isFinite(pt.lat) &&
        Number.isFinite(pt.lng)
      ) {
        points.push({ lat: pt.lat, lng: pt.lng });
      }
    }
  }
  if (!points.length) return null;
  let minMeters = Infinity;
  for (const pt of points) {
    const d = haversineDistanceMeters(lat, lng, pt.lat, pt.lng);
    if (d < minMeters) minMeters = d;
  }
  return Number.isFinite(minMeters) ? minMeters : null;
}

export async function getVisitAvailability(
  propertyId: string,
  requestedDate?: string,
  viewerId?: string
) {
  if (!mongoose.isValidObjectId(propertyId)) {
    throw new SiteVisitError(400, "Invalid property ID");
  }
  const property = await Property.findById(propertyId)
    .select("status listingSource badges advisorReview.decision verifierReview.decision ownerId jointOwnerIds title location")
    .lean();
  if (!property || !isListingPublished(property)) {
    throw new SiteVisitError(404, "Published property not found");
  }

  const activeAdvisors = await User.find({
    role: "advisor",
    isActive: { $ne: false },
    isSuspended: { $ne: true },
    deletionRequestedAt: { $exists: false },
  })
    .select("_id")
    .lean();
  if (!activeAdvisors.length) {
    throw new SiteVisitError(
      409,
      "No advisors are currently available. Please try again later."
    );
  }
  const activeAdvisorIds = activeAdvisors.map((a) => a._id);

  const now = new Date();
  let date = requestedDate?.trim() || istDateString(now);
  if (!requestedDate) {
    // If all slots today have less than 15 minutes left, default to tomorrow IST
    const lastSlot = VISIT_SLOTS[VISIT_SLOTS.length - 1];
    const lastEnd = new Date(`${date}T${lastSlot.end}:00+05:30`);
    if (lastEnd.getTime() <= now.getTime() + 15 * 60 * 1000) {
      date = istDateString(new Date(now.getTime() + 86400000));
    }
  }

  // Validate calendar & bounds without requiring future slot check per date
  parseSlotBoundsUtc(date, VISIT_SLOTS[VISIT_SLOTS.length - 1].start, now, false);

  const activeVisits = await SiteVisit.find({
    scheduledDate: date,
    status: { $in: ACTIVE_VISIT_STATUSES },
    $or: [{ propertyId: property._id }, { staffId: { $in: activeAdvisorIds } }],
  })
    .select("propertyId buyerId staffId slotStart")
    .lean();

  const slots = VISIT_SLOTS.map((slot) => {
    const slotEndUtc = new Date(`${date}T${slot.end}:00+05:30`);
    const isPast = slotEndUtc.getTime() <= now.getTime() + 15 * 60 * 1000;
    const conflicting = activeVisits.filter((v) => v.slotStart === slot.start);
    const youBooked =
      Boolean(viewerId) &&
      conflicting.some(
        (v) =>
          String(v.propertyId) === String(property._id) &&
          String(v.buyerId) === String(viewerId)
      );
    const propertyBooked = conflicting.some(
      (v) => String(v.propertyId) === String(property._id)
    );
    const busyAdvisorIds = new Set(
      conflicting
        .map((v) => (v.staffId ? String(v.staffId) : ""))
        .filter(Boolean)
    );
    const staffBusy = busyAdvisorIds.size >= activeAdvisorIds.length;
    const available = !isPast && !propertyBooked && !staffBusy;
    const reason = isPast
      ? "past"
      : youBooked
      ? "you_booked"
      : propertyBooked
      ? "property_booked"
      : staffBusy
      ? "staff_busy"
      : undefined;

    return {
      slotStart: slot.start,
      slotEnd: slot.end,
      label: slot.label,
      available,
      reason,
    };
  });

  const isOwnProperty = Boolean(
    viewerId &&
      (String(property.ownerId) === viewerId ||
        (Array.isArray(property.jointOwnerIds) &&
          property.jointOwnerIds.map(String).includes(viewerId)))
  );

  let existingVisit:
    | {
        _id: string;
        scheduledDate: string;
        slotStart: string;
        slotLabel: string;
        status: string;
      }
    | undefined;
  if (viewerId && mongoose.isValidObjectId(viewerId)) {
    const activeForBuyer = await SiteVisit.findOne({
      propertyId: property._id,
      buyerId: viewerId,
      status: { $in: ACTIVE_VISIT_STATUSES },
    })
      .select("_id scheduledDate slotStart slotLabel status")
      .lean();
    if (activeForBuyer) {
      existingVisit = {
        _id: String(activeForBuyer._id),
        scheduledDate: activeForBuyer.scheduledDate,
        slotStart: activeForBuyer.slotStart,
        slotLabel: activeForBuyer.slotLabel,
        status: activeForBuyer.status,
      };
    }
  }

  return {
    propertyId: String(property._id),
    date,
    timezone: "Asia/Kolkata",
    windowHours: "06:00 AM - 06:00 PM IST",
    slots,
    canBook: !isOwnProperty && !existingVisit,
    ...(isOwnProperty
      ? { blockReason: "own_property" as const }
      : existingVisit
      ? { blockReason: "already_booked" as const }
      : {}),
    ...(existingVisit ? { existingVisit } : {}),
  };
}

export async function createSiteVisit(
  buyerId: string,
  input: {
    propertyId: string;
    scheduledDate: string;
    slotStart: string;
    visitorsCount?: number;
    buyerNote?: string;
    requestKey?: string;
  }
) {
  if (!mongoose.isValidObjectId(input?.propertyId)) {
    throw new SiteVisitError(400, "Invalid property ID");
  }
  const { slot, slotStartUtc, slotEndUtc } = parseSlotBoundsUtc(
    input.scheduledDate,
    input.slotStart
  );
  const visitorsCount =
    input.visitorsCount === undefined ? 1 : Number(input.visitorsCount);
  if (!Number.isInteger(visitorsCount) || visitorsCount < 1 || visitorsCount > 5) {
    throw new SiteVisitError(400, "Visitors count must be between 1 and 5");
  }
  const buyerNote =
    typeof input.buyerNote === "string" ? input.buyerNote.trim() : "";
  if (buyerNote.length > 500) {
    throw new SiteVisitError(400, "Visit note must be 500 characters or less");
  }
  const requestKey =
    typeof input.requestKey === "string" &&
    input.requestKey.trim().length >= 8 &&
    input.requestKey.trim().length <= 128
      ? input.requestKey.trim()
      : undefined;

  const session = await mongoose.startSession();
  let visit!: ISiteVisit;
  let inquiryIdToWake: string | undefined;
  let wakeBuyerId = buyerId;
  let wakeStaffId = "";

  try {
    await notifyAfterCommit(
      (action) => session.withTransaction(action),
      async (_session, notify) => {
        if (requestKey) {
          const existing = await SiteVisit.findOne({
            buyerId,
            requestKey,
          }).session(session);
          if (existing) {
            visit = existing;
            return;
          }
        }

        const buyer = await User.findById(buyerId).session(session);
        if (!buyer || !accountEnabled(buyer)) {
          throw new SiteVisitError(403, "Buyer account is inactive or suspended");
        }
        if (!["user", "agent"].includes(buyer.role)) {
          throw new SiteVisitError(
            403,
            "Only client and agent buyer accounts can book site visits"
          );
        }
        if (!identityApproved(buyer)) {
          throw new SiteVisitError(
            403,
            "Only KYC-verified users can book a property site visit. Complete KYC verification first.",
            "KYC_REQUIRED"
          );
        }

        const property = await Property.findById(input.propertyId).session(session);
        if (!property || !isListingPublished(property)) {
          throw new SiteVisitError(404, "Published property not found");
        }
        const jointOwners = Array.isArray(property.jointOwnerIds)
          ? property.jointOwnerIds.map(String)
          : [];
        if (
          String(property.ownerId) === buyerId ||
          jointOwners.includes(buyerId)
        ) {
          throw new SiteVisitError(
            403,
            "Property owners cannot book a buyer site visit on their own listing"
          );
        }

        const owner = await User.findById(property.ownerId)
          .select("isActive isSuspended")
          .session(session);
        if (!owner || !accountEnabled(owner)) {
          throw new SiteVisitError(403, "Property owner account is inactive");
        }

        if (await hasBlockedPair(buyerId, String(property.ownerId), session)) {
          throw new SiteVisitError(
            403,
            "You cannot schedule a site visit on this property"
          );
        }

        const existingBuyerVisit = await SiteVisit.findOne({
          propertyId: property._id,
          buyerId,
          status: { $in: ACTIVE_VISIT_STATUSES },
        }).session(session);
        if (existingBuyerVisit) {
          throw new SiteVisitError(
            409,
            "You already have an active site visit scheduled for this property"
          );
        }

        const slotConflict = await SiteVisit.findOne({
          propertyId: property._id,
          scheduledDate: input.scheduledDate,
          slotStart: slot.start,
          status: { $in: ACTIVE_VISIT_STATUSES },
        }).session(session);
        if (slotConflict) {
          throw new SiteVisitError(
            409,
            "Selected time slot is no longer available. Please pick another slot."
          );
        }

        const activeAdvisors = await User.find({
          role: "advisor",
          isActive: { $ne: false },
          isSuspended: { $ne: true },
          deletionRequestedAt: { $exists: false },
        })
          .select("_id")
          .session(session)
          .lean();
        if (!activeAdvisors.length) {
          throw new SiteVisitError(
            409,
            "No advisors are currently available. Please try again later."
          );
        }
        const activeAdvisorIds = activeAdvisors.map((a) => a._id);
        const busyAdvisorsInSlot = await SiteVisit.find({
          scheduledDate: input.scheduledDate,
          slotStart: slot.start,
          staffId: { $in: activeAdvisorIds },
          status: { $in: ACTIVE_VISIT_STATUSES },
        })
          .distinct("staffId")
          .session(session);
        if (busyAdvisorsInSlot.length >= activeAdvisorIds.length) {
          throw new SiteVisitError(
            409,
            "All advisors are booked for this IST time slot. Please choose another slot."
          );
        }

        const activeVerifiers = await User.find({
          role: "verifier",
          _id: { $ne: new Types.ObjectId(buyerId) },
          isActive: { $ne: false },
          isSuspended: { $ne: true },
          deletionRequestedAt: { $exists: false },
        })
          .select("_id name")
          .sort({ _id: 1 })
          .session(session)
          .lean();

        let assignedVerifier: { _id: Types.ObjectId; name?: string } | null = null;
        if (activeVerifiers.length === 1) {
          assignedVerifier = activeVerifiers[0];
        } else if (activeVerifiers.length > 1) {
          const cursor = await AssignmentCursor.findOneAndUpdate(
            { _id: "visit-verifier" },
            { $inc: { sequence: 1 } },
            { upsert: true, returnDocument: "after", session }
          );
          const idx = Math.max(0, ((cursor?.sequence ?? 1) - 1) % activeVerifiers.length);
          assignedVerifier = activeVerifiers[idx];
        }

        const now = new Date();
        const checkInCode = String(randomInt(1000, 10000));
        const historyEntries = [
          {
            action: "requested",
            by: new Types.ObjectId(buyerId),
            at: now,
            note: buyerNote || undefined,
            scheduledDate: input.scheduledDate,
            slotStart: slot.start,
            slotEnd: slot.end,
          },
          ...(assignedVerifier
            ? [
                {
                  action: "verifier_assigned",
                  by: new Types.ObjectId(buyerId),
                  at: now,
                  note: `Assigned to Verifier ${assignedVerifier.name || "Verifier"} to assign an available advisor`,
                  scheduledDate: input.scheduledDate,
                  slotStart: slot.start,
                  slotEnd: slot.end,
                },
              ]
            : []),
        ];

        const [createdVisit] = await SiteVisit.create(
          [
            {
              propertyId: property._id,
              buyerId,
              ownerId: property.ownerId,
              ...(assignedVerifier ? { assignedVerifierId: assignedVerifier._id } : {}),
              scheduledDate: input.scheduledDate,
              slotStart: slot.start,
              slotEnd: slot.end,
              slotLabel: slot.label,
              slotStartUtc,
              slotEndUtc,
              status: "pending",
              visitorsCount,
              buyerNote,
              checkInCode,
              requestKey,
              history: historyEntries,
            },
          ],
          { session }
        );
        visit = createdVisit;

        const alerts: NotificationInput[] = [];
        if (assignedVerifier) {
          alerts.push({
            recipient: assignedVerifier._id,
            title: "New site visit assigned to you",
            body: `${buyer.name} requested a site visit on ${input.scheduledDate} (${slot.label}) for ${property.title}. Assign an available advisor for this slot.`,
            data: { kind: "site_visit", id: String(createdVisit._id), actorId: buyerId },
          });
          const admins = await User.find({
            role: "admin",
            isActive: { $ne: false },
            isSuspended: { $ne: true },
            deletionRequestedAt: { $exists: false },
          })
            .select("_id")
            .session(session)
            .lean();
          for (const admin of admins) {
            alerts.push({
              recipient: admin._id,
              title: "New site visit pending advisor assignment",
              body: `${buyer.name} requested a site visit on ${input.scheduledDate} (${slot.label}) for ${property.title}. Routed to Verifier ${assignedVerifier.name || "Verifier"}.`,
              data: { kind: "site_visit", id: String(createdVisit._id), actorId: buyerId },
            });
          }
        } else {
          const coordinators = await User.find(visitCoordinatorFilter)
            .select("_id")
            .session(session)
            .lean();
          for (const coord of coordinators) {
            alerts.push({
              recipient: coord._id,
              title: "New site visit pending assignment",
              body: `${buyer.name} requested a site visit on ${input.scheduledDate} (${slot.label}) for ${property.title}. Assign an available advisor.`,
              data: { kind: "site_visit", id: String(createdVisit._id), actorId: buyerId },
            });
          }
        }

        await dispatchVisitNotifications(session, notify, alerts);
      }
    );
  } catch (err: any) {
    if (err?.code === 11000 && requestKey) {
      const existing = await SiteVisit.findOne({ buyerId, requestKey });
      if (existing) return existing;
    }
    if (err?.code === 11000) {
      throw new SiteVisitError(409, "Visit booking queue was busy. Please try again.");
    }
    throw err;
  } finally {
    await session.endSession();
  }

  if (inquiryIdToWake && wakeStaffId) {
    wakeChat(inquiryIdToWake, wakeBuyerId);
    wakeChat(inquiryIdToWake, wakeStaffId);
  }
  return visit;
}

const propertyDetailFields = Object.fromEntries(
  [...publicFields.split(" "), "assignedAdvisorId", "assignedVerifierId", "ownerId"].map(
    (f) => [f, 1]
  )
);

export async function readSiteVisit(
  id: string,
  actor: { id: string; role: string }
) {
  if (!mongoose.isValidObjectId(id)) {
    throw new SiteVisitError(400, "Invalid site visit ID");
  }
  const [row] = await SiteVisit.aggregate([
    { $match: { _id: new Types.ObjectId(id) } },
    {
      $lookup: {
        from: Property.collection.name,
        localField: "propertyId",
        foreignField: "_id",
        pipeline: [{ $project: propertyDetailFields }],
        as: "properties",
      },
    },
    {
      $lookup: {
        from: User.collection.name,
        localField: "buyerId",
        foreignField: "_id",
        pipeline: [{ $project: { name: 1, kycStatus: 1, isVerifiedIdentity: 1 } }],
        as: "buyers",
      },
    },
    {
      $lookup: {
        from: User.collection.name,
        localField: "assignedVerifierId",
        foreignField: "_id",
        pipeline: [{ $project: { name: 1, role: 1 } }],
        as: "verifierList",
      },
    },
    {
      $lookup: {
        from: User.collection.name,
        localField: "staffId",
        foreignField: "_id",
        pipeline: [{ $project: { name: 1, role: 1, advisorCode: 1 } }],
        as: "staffList",
      },
    },
  ]);

  if (!row) throw new SiteVisitError(404, "Site visit not found");
  const { properties, buyers, verifierList, staffList, ...visit } = row;
  const property = properties[0];
  if (!property) throw new SiteVisitError(404, "Property not found");

  const isBuyer = String(visit.buyerId) === actor.id;
  const isStaff = Boolean(visit.staffId && String(visit.staffId) === actor.id);
  const isOwner = String(property.ownerId) === actor.id;
  const isCoordinator = actor.role === "admin" || actor.role === "verifier";

  if (!isBuyer && !isStaff && !isOwner && !isCoordinator) {
    throw new SiteVisitError(403, "Unauthorized");
  }

  const codeVerified = Boolean(
    visit.staffCheckIn?.codeVerified || visit.verificationReport?.codeVerified
  );
  const maskExactLocation = actor.role === "advisor" && !isBuyer && !codeVerified;

  const {
    assignedAdvisorId: _a,
    assignedVerifierId: _v,
    ownerId: _o,
    ...rawProperty
  } = property;
  const publicProperty = maskExactLocation
    ? {
        ...rawProperty,
        streetAddress: undefined,
        parcelPoints: [],
        location: {
          state: rawProperty.location?.state,
          district: rawProperty.location?.district,
          block: rawProperty.location?.block,
        },
      }
    : rawProperty;

  const dto: any = {
    ...visit,
    propertyId: publicProperty,
    locationUnlocked: !maskExactLocation,
    buyerId: isOwner && !isCoordinator ? { _id: visit.buyerId, name: "Verified Buyer" } : buyers?.[0] ?? null,
    assignedVerifierId: verifierList?.[0] ?? null,
    staffId: staffList?.[0] ?? null,
  };

  if (!isCoordinator && !isOwner) {
    delete dto.ownerId;
  }
  // Share the 4-digit check-in code strictly with the booking buyer (never admin, verifier, or advisor)
  if (!isBuyer) {
    delete dto.checkInCode;
  }
  return dto;
}

async function persistFailedCodeAttempt(visit: ISiteVisit, actorId: string) {
  const nextAttempts = (visit.staffCheckIn?.failedCodeAttempts ?? 0) + 1;
  const lockedNow = nextAttempts >= MAX_FAILED_CODE_ATTEMPTS;
  const now = new Date();
  const lockedAt = lockedNow ? now : visit.staffCheckIn?.lockedAt;

  visit.staffCheckIn = {
    ...(visit.staffCheckIn || {}),
    failedCodeAttempts: nextAttempts,
    ...(lockedAt ? { lockedAt } : {}),
  };
  if (lockedNow) {
    visit.history.push({
      action: "code_locked",
      by: new Types.ObjectId(actorId),
      at: now,
      note: `Verification locked after ${MAX_FAILED_CODE_ATTEMPTS} consecutive incorrect 4-digit code attempts`,
    });
  }

  if (visit instanceof mongoose.Model) {
    await SiteVisit.updateOne(
      { _id: visit._id, staffId: visit.staffId, checkInCode: visit.checkInCode },
      {
        $set: {
          "staffCheckIn.failedCodeAttempts": nextAttempts,
          ...(lockedAt ? { "staffCheckIn.lockedAt": lockedAt } : {}),
        },
        ...(lockedNow
          ? {
              $push: {
                history: {
                  action: "code_locked",
                  by: new Types.ObjectId(actorId),
                  at: now,
                  note: `Verification locked after ${MAX_FAILED_CODE_ATTEMPTS} consecutive incorrect 4-digit code attempts`,
                },
              },
            }
          : {}),
      }
    );
  } else if (typeof (visit as any).save === "function") {
    await (visit as any).save();
  }

  if (lockedNow) {
    throw new SiteVisitError(
      429,
      "Too many wrong 4-digit codes. Code verification is locked until an Admin or Verifier resets the code.",
      "CODE_LOCKED"
    );
  }
  const remaining = Math.max(0, MAX_FAILED_CODE_ATTEMPTS - nextAttempts);
  throw new SiteVisitError(
    400,
    `Check-in verification code does not match buyer code (${remaining} attempt${remaining === 1 ? "" : "s"} remaining)`,
    "INVALID_CODE"
  );
}

async function assertMatchingBuyerCodeWithLockout(
  visit: ISiteVisit,
  rawCode: unknown,
  actorId: string
): Promise<boolean> {
  if (rawCode === undefined || rawCode === null) return false;
  const trimmed = String(rawCode).trim();
  if (!trimmed) return false;
  if (!/^\d{4}$/.test(trimmed)) {
    throw new SiteVisitError(400, "Enter the buyer's 4-digit check-in code");
  }
  if (
    visit.staffCheckIn?.lockedAt ||
    (visit.staffCheckIn?.failedCodeAttempts ?? 0) >= MAX_FAILED_CODE_ATTEMPTS
  ) {
    throw new SiteVisitError(
      429,
      "Too many wrong 4-digit codes. Code verification is locked until an Admin or Verifier resets the code.",
      "CODE_LOCKED"
    );
  }
  if (trimmed !== visit.checkInCode) {
    await persistFailedCodeAttempt(visit, actorId);
  }
  return true;
}

export async function verifySiteVisitCode(
  id: string,
  actor: { id: string; role: string },
  input: { code?: unknown; lat?: unknown; lng?: unknown; accuracyMeters?: unknown }
) {
  if (!mongoose.isValidObjectId(id)) {
    throw new SiteVisitError(400, "Invalid site visit ID");
  }
  const trimmed = typeof input?.code === "string" || typeof input?.code === "number"
    ? String(input.code).trim()
    : "";
  if (!/^\d{4}$/.test(trimmed)) {
    throw new SiteVisitError(400, "Enter the buyer's 4-digit check-in code");
  }

  const rawLat = input?.lat !== undefined ? Number(input.lat) : undefined;
  const rawLng = input?.lng !== undefined ? Number(input.lng) : undefined;
  const hasCoords =
    typeof rawLat === "number" &&
    typeof rawLng === "number" &&
    Number.isFinite(rawLat) &&
    Number.isFinite(rawLng) &&
    rawLat >= -90 &&
    rawLat <= 90 &&
    rawLng >= -180 &&
    rawLng <= 180;
  const accuracyMeters =
    typeof input?.accuracyMeters === "number" && Number.isFinite(input.accuracyMeters)
      ? Math.round(input.accuracyMeters)
      : undefined;

  const preCheckVisit = await SiteVisit.findById(id);
  if (!preCheckVisit) throw new SiteVisitError(404, "Site visit not found");
  if (!["confirmed", "rescheduled", "checked_in"].includes(preCheckVisit.status)) {
    throw new SiteVisitError(
      409,
      "Site visit must have an assigned advisor before entering the 4-digit code"
    );
  }
  const isPreStaff = Boolean(preCheckVisit.staffId && actor.id === String(preCheckVisit.staffId));
  if (!isPreStaff && actor.role !== "admin") {
    throw new SiteVisitError(
      403,
      "Only the assigned advisor or admin can verify the buyer's 4-digit code"
    );
  }
  await assertMatchingBuyerCodeWithLockout(preCheckVisit, trimmed, actor.id);

  const session = await mongoose.startSession();
  let updated!: ISiteVisit;
  try {
    await notifyAfterCommit(
      (action) => session.withTransaction(action),
      async (_session, notify) => {
        const visit = await SiteVisit.findById(id).session(session);
        if (!visit) throw new SiteVisitError(404, "Site visit not found");
        if (!["confirmed", "rescheduled", "checked_in"].includes(visit.status)) {
          throw new SiteVisitError(
            409,
            "Site visit must have an assigned advisor before entering the 4-digit code"
          );
        }

        const property = await Property.findById(visit.propertyId).session(session);
        if (!property) throw new SiteVisitError(404, "Property not found");

        const isStaff = Boolean(visit.staffId && actor.id === String(visit.staffId));
        const isAdmin = actor.role === "admin";
        if (!isStaff && !isAdmin) {
          throw new SiteVisitError(
            403,
            "Only the assigned advisor or admin can verify the buyer's 4-digit code"
          );
        }
        if (
          visit.staffCheckIn?.lockedAt ||
          (visit.staffCheckIn?.failedCodeAttempts ?? 0) >= MAX_FAILED_CODE_ATTEMPTS
        ) {
          throw new SiteVisitError(
            429,
            "Too many wrong 4-digit codes. Code verification is locked until an Admin or Verifier resets the code.",
            "CODE_LOCKED"
          );
        }
        if (trimmed !== visit.checkInCode) {
          throw new SiteVisitError(
            400,
            "Check-in verification code does not match buyer code",
            "INVALID_CODE"
          );
        }

        const distanceMeters = hasCoords
          ? distanceToPropertyMeters(property, rawLat!, rawLng!) ?? undefined
          : visit.staffCheckIn?.distanceMeters;
        const withinRange =
          typeof distanceMeters === "number"
            ? distanceMeters <= ON_SITE_RADIUS_METERS
            : visit.staffCheckIn?.withinRange;

        const alreadyVerified = Boolean(visit.staffCheckIn?.codeVerified);
        visit.staffCheckIn = {
          checkedInAt: visit.staffCheckIn?.checkedInAt ?? new Date(),
          lat: hasCoords ? rawLat : visit.staffCheckIn?.lat,
          lng: hasCoords ? rawLng : visit.staffCheckIn?.lng,
          accuracyMeters: accuracyMeters ?? visit.staffCheckIn?.accuracyMeters,
          distanceMeters,
          withinRange,
          codeVerified: true,
          failedCodeAttempts: 0,
          lockedAt: undefined,
        };
        if (["confirmed", "rescheduled"].includes(visit.status)) {
          visit.status = "checked_in";
        }
        if (!alreadyVerified) {
          visit.history.push({
            action: "buyer_code_verified",
            by: new Types.ObjectId(actor.id),
            at: new Date(),
            note: `Buyer 4-digit code verified — property location unlocked${typeof distanceMeters === "number" ? ` (${distanceMeters}m from pin)` : ""}`,
          });
        }
        await visit.save({ session });
        updated = visit;

        if (!alreadyVerified) {
          await dispatchVisitNotifications(session, notify, [
            {
              recipient: visit.buyerId,
              title: "Visit code verified",
              body: `Your advisor verified the 4-digit visit code for ${property.title} and is proceeding to the property.`,
              data: { kind: "site_visit", id: String(visit._id), actorId: actor.id },
            },
          ]);
        }
      }
    );
  } finally {
    await session.endSession();
  }
  return updated;
}

export async function resetSiteVisitCode(
  id: string,
  actor: { id: string; role: string }
) {
  if (actor.role !== "admin" && actor.role !== "verifier") {
    throw new SiteVisitError(
      403,
      "Only admins or verifiers can reset or regenerate a visit check-in code"
    );
  }
  if (!mongoose.isValidObjectId(id)) {
    throw new SiteVisitError(400, "Invalid site visit ID");
  }

  const session = await mongoose.startSession();
  let updated!: ISiteVisit;
  try {
    await notifyAfterCommit(
      (action) => session.withTransaction(action),
      async (_session, notify) => {
        const visit = await SiteVisit.findById(id).session(session);
        if (!visit) throw new SiteVisitError(404, "Site visit not found");
        if (["completed", "cancelled", "no_show"].includes(visit.status)) {
          throw new SiteVisitError(
            409,
            `Cannot reset code when site visit is "${visit.status}"`
          );
        }
        const property = await Property.findById(visit.propertyId).session(session);
        if (!property) throw new SiteVisitError(404, "Property not found");

        const freshCode = String(randomInt(1000, 10000));
        visit.checkInCode = freshCode;
        visit.staffCheckIn = {
          ...(visit.staffCheckIn || {}),
          codeVerified: false,
          failedCodeAttempts: 0,
          lockedAt: undefined,
        };
        visit.history.push({
          action: "code_reset",
          by: new Types.ObjectId(actor.id),
          at: new Date(),
          note: "Check-in code regenerated and verification lock cleared by coordinator",
        });
        await visit.save({ session });
        updated = visit;

        await dispatchVisitNotifications(session, notify, [
          {
            recipient: visit.buyerId,
            title: "Site visit check-in code updated",
            body: `A new 4-digit code is available in your visit pass for ${property.title} on ${visit.scheduledDate}.`,
            data: { kind: "site_visit", id: String(visit._id), actorId: actor.id },
          },
        ]);
      }
    );
  } finally {
    await session.endSession();
  }
  return updated;
}

export async function confirmSiteVisit(
  id: string,
  actor: { id: string; role: string },
  staffNote?: string
) {
  const session = await mongoose.startSession();
  let updated!: ISiteVisit;
  try {
    await notifyAfterCommit(
      (action) => session.withTransaction(action),
      async (_session, notify) => {
        const visit = await SiteVisit.findById(id).session(session);
        if (!visit) throw new SiteVisitError(404, "Site visit not found");
        const property = await Property.findById(visit.propertyId).session(session);
        if (!property) throw new SiteVisitError(404, "Property not found");

        if (!visit.staffId) {
          throw new SiteVisitError(
            409,
            "Assign an available advisor to this pending visit before confirming"
          );
        }

        const staff = await User.findById(visit.staffId).session(session);
        if (!staff) {
          throw new SiteVisitError(
            409,
            "Assigned advisor is unavailable. Reassign an available advisor first."
          );
        }
        const isStaff = Boolean(visit.staffId && actor.id === String(visit.staffId));
        const isBuyer = actor.id === String(visit.buyerId);
        const isAdmin = actor.role === "admin";

        if (visit.status === "pending" || visit.status === "requested") {
          if (!isStaff && !isAdmin) {
            throw new SiteVisitError(403, "Only assigned MalikSe staff or admin can confirm a requested visit");
          }
        } else if (visit.status === "rescheduled") {
          // Wait for the other party (buyer accepts staff reschedule, or staff accepts buyer reschedule)
          const lastResched = [...visit.history]
            .reverse()
            .find((h) => h.action === "rescheduled");
          const proposedByActor = lastResched && String(lastResched.by) === actor.id;
          if (!isAdmin && proposedByActor) {
            throw new SiteVisitError(403, "Waiting for the other party to confirm the rescheduled time");
          }
          if (!isBuyer && !isStaff && !isAdmin) {
            throw new SiteVisitError(403, "Unauthorized");
          }
        } else if (visit.status === "confirmed") {
          updated = visit;
          return;
        } else {
          throw new SiteVisitError(409, `Cannot confirm a visit in status "${visit.status}"`);
        }

        const note = typeof staffNote === "string" ? staffNote.trim().slice(0, 500) : "";
        visit.status = "confirmed";
        visit.staffId = staff._id;
        if (note && (isStaff || isAdmin)) visit.staffNote = note;
        visit.history.push({
          action: "confirmed",
          by: new Types.ObjectId(actor.id),
          at: new Date(),
          note: note || undefined,
          scheduledDate: visit.scheduledDate,
          slotStart: visit.slotStart,
          slotEnd: visit.slotEnd,
        });
        await visit.save({ session });
        updated = visit;

        const notifyTargets = [];
        if (String(visit.buyerId) !== actor.id) {
          notifyTargets.push({
            recipient: visit.buyerId,
            title: "Site visit confirmed",
            body: `Your site visit for ${property.title} on ${visit.scheduledDate} (${visit.slotLabel}) is confirmed. Open your visit pass for the check-in code.`,
            data: { kind: "site_visit", id: String(visit._id), actorId: actor.id },
          });
        }
        if (String(visit.staffId) !== actor.id) {
          notifyTargets.push({
            recipient: visit.staffId,
            title: "Rescheduled visit confirmed",
            body: `Buyer confirmed the site visit for ${property.title} on ${visit.scheduledDate} (${visit.slotLabel}).`,
            data: { kind: "site_visit", id: String(visit._id), actorId: actor.id },
          });
        }
        if (notifyTargets.length) notify(notifyTargets);
      }
    );
  } finally {
    await session.endSession();
  }
  return updated;
}

// Make competing transactions for different visits write the same document
// before reading availability. A snapshot read alone permits double booking.
async function lockAdvisorSchedule(staffId: Types.ObjectId, session: mongoose.ClientSession) {
  try {
    await AssignmentCursor.updateOne(
      { _id: "visit-schedule:" + String(staffId) },
      { $inc: { sequence: 1 } },
      { upsert: true, session }
    );
  } catch (cause: any) {
    if (cause?.code === 11000) throw new SiteVisitError(409, "Advisor schedule changed. Refresh and try again.");
    throw cause;
  }
}

export async function rescheduleSiteVisit(
  id: string,
  actor: { id: string; role: string },
  input: { scheduledDate: string; slotStart: string; reason?: string }
) {
  const { slot, slotStartUtc, slotEndUtc } = parseSlotBoundsUtc(
    input?.scheduledDate,
    input?.slotStart
  );
  const reason =
    typeof input?.reason === "string" ? input.reason.trim().slice(0, 500) : "";

  const session = await mongoose.startSession();
  let updated!: ISiteVisit;
  try {
    await notifyAfterCommit(
      (action) => session.withTransaction(action),
      async (_session, notify) => {
        const visit = await SiteVisit.findById(id).session(session);
        if (!visit) throw new SiteVisitError(404, "Site visit not found");
        if (!["pending", "requested", "confirmed", "rescheduled"].includes(visit.status)) {
          throw new SiteVisitError(409, `Cannot reschedule a visit in status "${visit.status}"`);
        }

        const property = await Property.findById(visit.propertyId).session(session);
        if (!property) throw new SiteVisitError(404, "Property not found");
        const isBuyer = actor.id === String(visit.buyerId);
        const isStaff = Boolean(visit.staffId && actor.id === String(visit.staffId));
        const isCoordinator = actor.role === "admin" || actor.role === "verifier";
        if (!isBuyer && !isStaff && !isCoordinator) {
          throw new SiteVisitError(403, "Only buyer, assigned staff, verifier, or admin can reschedule");
        }

        if (visit.staffId) await lockAdvisorSchedule(visit.staffId, session);
        const conflictScope = visit.staffId
          ? { $or: [{ propertyId: property._id }, { staffId: visit.staffId }] }
          : { propertyId: property._id };
        const conflict = await SiteVisit.findOne({
          _id: { $ne: visit._id },
          scheduledDate: input.scheduledDate,
          slotStart: slot.start,
          status: { $in: ACTIVE_VISIT_STATUSES },
          ...conflictScope,
        }).session(session);
        if (conflict) {
          throw new SiteVisitError(409, "Target time slot is already booked");
        }

        visit.scheduledDate = input.scheduledDate;
        visit.slotStart = slot.start;
        visit.slotEnd = slot.end;
        visit.slotLabel = slot.label;
        visit.slotStartUtc = slotStartUtc;
        visit.slotEndUtc = slotEndUtc;
        if (visit.staffId) {
          visit.status = "rescheduled";
        }
        visit.rescheduleReason = reason;
        visit.history.push({
          action: "rescheduled",
          by: new Types.ObjectId(actor.id),
          at: new Date(),
          note: reason || undefined,
          scheduledDate: input.scheduledDate,
          slotStart: slot.start,
          slotEnd: slot.end,
        });
        await visit.save({ session });
        updated = visit;

        if (visit.staffId) {
          const recipient = isBuyer ? visit.staffId : visit.buyerId;
          notify([
            {
              recipient,
              title: "Site visit rescheduled",
              body: `Visit for ${property.title} moved to ${input.scheduledDate} (${slot.label}). Please review and confirm.`,
              data: { kind: "site_visit", id: String(visit._id), actorId: actor.id },
            },
          ]);
        } else if (isBuyer) {
          if (visit.assignedVerifierId) {
            const admins = await User.find({
              role: "admin",
              isActive: { $ne: false },
              isSuspended: { $ne: true },
              deletionRequestedAt: { $exists: false },
            })
              .select("_id")
              .session(session)
              .lean();
            const pendingTargets: NotificationInput[] = [
              {
                recipient: visit.assignedVerifierId,
                title: "Pending site visit rescheduled",
                body: `Buyer moved pending visit for ${property.title} to ${input.scheduledDate} (${slot.label}).`,
                data: { kind: "site_visit", id: String(visit._id), actorId: actor.id },
              },
              ...admins.map((admin) => ({
                recipient: admin._id,
                title: "Pending site visit rescheduled",
                body: `Buyer moved pending visit for ${property.title} to ${input.scheduledDate} (${slot.label}).`,
                data: { kind: "site_visit", id: String(visit._id), actorId: actor.id },
              })),
            ];
            await dispatchVisitNotifications(session, notify, pendingTargets);
          } else {
            const coordinators = await User.find(visitCoordinatorFilter)
              .select("_id")
              .session(session)
              .lean();
            if (coordinators.length) {
              await dispatchVisitNotifications(
                session,
                notify,
                coordinators.map((coord) => ({
                  recipient: coord._id,
                  title: "Pending site visit rescheduled",
                  body: `Buyer moved pending visit for ${property.title} to ${input.scheduledDate} (${slot.label}).`,
                  data: { kind: "site_visit", id: String(visit._id), actorId: actor.id },
                }))
              );
            }
          }
        }
      }
    );
  } finally {
    await session.endSession();
  }
  return updated;
}

export async function checkInSiteVisit(
  id: string,
  actor: { id: string; role: string },
  input: { lat: number; lng: number; accuracyMeters?: number; checkInCode?: string }
) {
  const lat = Number(input?.lat);
  const lng = Number(input?.lng);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    throw new SiteVisitError(400, "Valid GPS coordinates (lat, lng) are required for check-in");
  }
  const accuracyMeters =
    typeof input?.accuracyMeters === "number" && Number.isFinite(input.accuracyMeters)
      ? Math.round(input.accuracyMeters)
      : undefined;

  const preCheckVisit = await SiteVisit.findById(id);
  if (!preCheckVisit) throw new SiteVisitError(404, "Site visit not found");
  if (!["confirmed", "checked_in"].includes(preCheckVisit.status)) {
    throw new SiteVisitError(
      409,
      "Site visit must be confirmed before GPS check-in"
    );
  }
  const preIsBuyer = actor.id === String(preCheckVisit.buyerId);
  const preIsStaff =
    Boolean(preCheckVisit.staffId && actor.id === String(preCheckVisit.staffId)) ||
    actor.role === "admin";
  if (!preIsBuyer && !preIsStaff) {
    throw new SiteVisitError(403, "Unauthorized to check in for this visit");
  }
  if (preIsStaff && !preIsBuyer && input.checkInCode !== undefined) {
    await assertMatchingBuyerCodeWithLockout(preCheckVisit, input.checkInCode, actor.id);
  }

  const session = await mongoose.startSession();
  let updated!: ISiteVisit;
  try {
    await notifyAfterCommit(
      (action) => session.withTransaction(action),
      async (_session, notify) => {
        const visit = await SiteVisit.findById(id).session(session);
        if (!visit) throw new SiteVisitError(404, "Site visit not found");
        if (!["confirmed", "checked_in"].includes(visit.status)) {
          throw new SiteVisitError(
            409,
            "Site visit must be confirmed before GPS check-in"
          );
        }

        const property = await Property.findById(visit.propertyId).session(session);
        if (!property) throw new SiteVisitError(404, "Property not found");
        const isBuyer = actor.id === String(visit.buyerId);
        const isStaff =
          Boolean(visit.staffId && actor.id === String(visit.staffId)) ||
          actor.role === "admin";
        if (!isBuyer && !isStaff) {
          throw new SiteVisitError(403, "Unauthorized to check in for this visit");
        }

        // Staff checking in may verify the buyer's 4-digit checkInCode on site
        const verifiedNow =
          isStaff && !isBuyer && input.checkInCode
            ? String(input.checkInCode).trim() === visit.checkInCode
            : false;

        const distanceMeters = distanceToPropertyMeters(property, lat, lng);
        const withinRange =
          distanceMeters !== null ? distanceMeters <= ON_SITE_RADIUS_METERS : undefined;
        const checkInPayload = {
          checkedInAt: new Date(),
          lat,
          lng,
          accuracyMeters,
          distanceMeters: distanceMeters ?? undefined,
          withinRange,
          ...(isStaff
            ? {
                codeVerified: Boolean(verifiedNow || visit.staffCheckIn?.codeVerified),
                failedCodeAttempts: verifiedNow ? 0 : (visit.staffCheckIn?.failedCodeAttempts ?? 0),
                lockedAt: verifiedNow ? undefined : visit.staffCheckIn?.lockedAt,
              }
            : {}),
        };

        if (isBuyer) visit.buyerCheckIn = checkInPayload;
        if (isStaff) visit.staffCheckIn = checkInPayload;
        visit.status = "checked_in";
        visit.history.push({
          action: isBuyer ? "buyer_checked_in" : "staff_checked_in",
          by: new Types.ObjectId(actor.id),
          at: new Date(),
          note:
            (distanceMeters !== null
              ? `GPS check-in recorded (${distanceMeters}m from property location)`
              : "GPS check-in recorded") +
            (verifiedNow ? " · Buyer 4-digit code verified" : ""),
        });
        await visit.save({ session });
        updated = visit;

        const notifyTarget = isBuyer ? visit.staffId : visit.buyerId;
        if (notifyTarget) {
          notify([
            {
              recipient: notifyTarget,
              title: isBuyer ? "Buyer arrived on site" : "MalikSe Advisor arrived on site",
              body: `${isBuyer ? "Buyer" : "Advisor"} checked in at ${property.title}${distanceMeters !== null ? ` (${distanceMeters}m from pin)` : ""}.`,
              data: { kind: "site_visit", id: String(visit._id), actorId: actor.id },
            },
          ]);
        }
      }
    );
  } finally {
    await session.endSession();
  }
  return updated;
}

export async function completeSiteVisit(
  id: string,
  actor: { id: string; role: string },
  input: {
    outcome?: SiteVisitVerificationOutcome;
    notes?: string;
    verifiedLat?: number;
    verifiedLng?: number;
    checkInCode?: string;
  }
) {
  const outcome: SiteVisitVerificationOutcome =
    input?.outcome && (SITE_VISIT_OUTCOMES as readonly string[]).includes(input.outcome)
      ? input.outcome
      : "location_matched";
  const notes = typeof input?.notes === "string" ? input.notes.trim().slice(0, 1000) : "";

  const preCheckVisit = await SiteVisit.findById(id);
  if (!preCheckVisit) throw new SiteVisitError(404, "Site visit not found");
  if (!["confirmed", "checked_in"].includes(preCheckVisit.status)) {
    throw new SiteVisitError(
      409,
      "Only confirmed or checked-in visits can be marked completed"
    );
  }
  const preIsStaff = Boolean(preCheckVisit.staffId && actor.id === String(preCheckVisit.staffId));
  if (!preIsStaff && actor.role !== "admin") {
    throw new SiteVisitError(
      403,
      "Only the assigned MalikSe advisor or admin can complete verification"
    );
  }
  if (actor.id !== String(preCheckVisit.buyerId) && input?.checkInCode !== undefined) {
    await assertMatchingBuyerCodeWithLockout(preCheckVisit, input.checkInCode, actor.id);
  }

  const session = await mongoose.startSession();
  let updated!: ISiteVisit;
  try {
    await notifyAfterCommit(
      (action) => session.withTransaction(action),
      async (_session, notify) => {
        const visit = await SiteVisit.findById(id).session(session);
        if (!visit) throw new SiteVisitError(404, "Site visit not found");
        if (!["confirmed", "checked_in"].includes(visit.status)) {
          throw new SiteVisitError(
            409,
            "Only confirmed or checked-in visits can be marked completed"
          );
        }

        const property = await Property.findById(visit.propertyId).session(session);
        if (!property) throw new SiteVisitError(404, "Property not found");
        const isStaff = Boolean(visit.staffId && actor.id === String(visit.staffId));
        const isAdmin = actor.role === "admin";
        if (!isStaff && !isAdmin) {
          throw new SiteVisitError(
            403,
            "Only the assigned MalikSe advisor or admin can complete verification"
          );
        }

        const isBuyer = actor.id === String(visit.buyerId);
        const codeVerifiedNow =
          !isBuyer && input?.checkInCode
            ? String(input.checkInCode).trim() === visit.checkInCode
            : false;
        const codeVerified = Boolean(codeVerifiedNow || visit.staffCheckIn?.codeVerified);
        if (actor.role === "advisor" && !codeVerified) {
          throw new SiteVisitError(
            409,
            "Enter and verify the buyer's 4-digit check-in code before closing this site visit"
          );
        }
        if (codeVerifiedNow) {
          visit.staffCheckIn = {
            checkedInAt: visit.staffCheckIn?.checkedInAt ?? new Date(),
            lat: visit.staffCheckIn?.lat,
            lng: visit.staffCheckIn?.lng,
            accuracyMeters: visit.staffCheckIn?.accuracyMeters,
            distanceMeters: visit.staffCheckIn?.distanceMeters,
            withinRange: visit.staffCheckIn?.withinRange,
            codeVerified: true,
            failedCodeAttempts: 0,
            lockedAt: undefined,
          };
        }

        const verifiedLat =
          typeof input?.verifiedLat === "number" && Number.isFinite(input.verifiedLat)
            ? input.verifiedLat
            : visit.staffCheckIn?.lat ?? visit.buyerCheckIn?.lat;
        const verifiedLng =
          typeof input?.verifiedLng === "number" && Number.isFinite(input.verifiedLng)
            ? input.verifiedLng
            : visit.staffCheckIn?.lng ?? visit.buyerCheckIn?.lng;
        const distanceMeters =
          typeof verifiedLat === "number" && typeof verifiedLng === "number"
            ? distanceToPropertyMeters(property, verifiedLat, verifiedLng) ?? undefined
            : undefined;

        visit.status = "completed";
        visit.verificationReport = {
          outcome,
          notes,
          verifiedLat,
          verifiedLng,
          distanceMeters,
          codeVerified,
          completedAt: new Date(),
          completedBy: new Types.ObjectId(actor.id),
        };
        visit.history.push({
          action: "completed",
          by: new Types.ObjectId(actor.id),
          at: new Date(),
          note: `${outcome}${codeVerified ? " · Buyer 4-digit code verified" : ""}${notes ? `: ${notes}` : ""}`,
        });
        await visit.save({ session });
        updated = visit;

        await dispatchVisitNotifications(session, notify, [
          {
            recipient: visit.buyerId,
            title: "Site visit completed",
            body: `Your site visit for ${property.title} was completed (${outcome.replace(/_/g, " ")}).`,
            data: { kind: "site_visit", id: String(visit._id), actorId: actor.id },
          },
        ]);
      }
    );
  } finally {
    await session.endSession();
  }
  return updated;
}

export async function cancelSiteVisit(
  id: string,
  actor: { id: string; role: string },
  input: { reason?: string; noShow?: boolean }
) {
  const reason =
    typeof input?.reason === "string" ? input.reason.trim().slice(0, 500) : "";

  const session = await mongoose.startSession();
  let updated!: ISiteVisit;
  try {
    await notifyAfterCommit(
      (action) => session.withTransaction(action),
      async (_session, notify) => {
        const visit = await SiteVisit.findById(id).session(session);
        if (!visit) throw new SiteVisitError(404, "Site visit not found");
        if (["completed", "cancelled", "no_show"].includes(visit.status)) {
          throw new SiteVisitError(409, `Site visit is already ${visit.status}`);
        }
        const property = await Property.findById(visit.propertyId).session(session);
        if (!property) throw new SiteVisitError(404, "Property not found");

        const isBuyer = actor.id === String(visit.buyerId);
        const isStaff = Boolean(visit.staffId && actor.id === String(visit.staffId));
        const isAdmin = actor.role === "admin" || actor.role === "verifier";
        if (!isBuyer && !isStaff && !isAdmin) {
          throw new SiteVisitError(403, "Unauthorized to cancel this site visit");
        }
        if (input?.noShow && !isStaff && !isAdmin) {
          throw new SiteVisitError(
            403,
            "Only assigned advisor, verifier, or admin can mark a site visit as no-show"
          );
        }

        const markNoShow = Boolean(input?.noShow);
        if (markNoShow && (!(new Date(visit.slotEndUtc).getTime() <= Date.now()) ||
            visit.buyerCheckIn?.checkedInAt || visit.staffCheckIn?.codeVerified ||
            visit.verificationReport?.codeVerified)) {
          throw new SiteVisitError(409, "No-show requires an ended slot without buyer check-in or code verification.");
        }
        if (actor.role === "verifier" && !reason) {
          throw new SiteVisitError(400, "A reason is required to close this visit.");
        }
        const nextStatus = markNoShow ? "no_show" : "cancelled";
        const recordedReason =
          reason ||
          (markNoShow ? "Buyer did not arrive at scheduled slot" : "");
        visit.status = nextStatus;
        visit.cancelReason = recordedReason;
        visit.cancelledBy = new Types.ObjectId(actor.id);
        visit.history.push({
          action: nextStatus,
          by: new Types.ObjectId(actor.id),
          at: new Date(),
          note: recordedReason || undefined,
        });
        await visit.save({ session });
        updated = visit;

        const recipients = [visit.buyerId, visit.staffId].filter(
          (r): r is Types.ObjectId => Boolean(r) && String(r) !== actor.id
        );
        if (recipients.length) {
          await dispatchVisitNotifications(
            session,
            notify,
            recipients.map((recipient) => ({
              recipient,
              title: markNoShow ? "Site visit marked as no-show" : "Site visit cancelled",
              body: `Site visit for ${property.title} on ${visit.scheduledDate} (${visit.slotLabel}) was ${markNoShow ? "marked no-show" : "cancelled"}${recordedReason ? `: ${recordedReason}` : "."}`,
              data: { kind: "site_visit", id: String(visit._id), actorId: actor.id },
            }))
          );
        }
      }
    );
  } finally {
    await session.endSession();
  }
  return updated;
}

export async function listAvailableAdvisorsForVisit(
  id: string,
  actor: { id: string; role: string }
) {
  if (actor.role !== "admin" && actor.role !== "verifier") {
    throw new SiteVisitError(
      403,
      "Only verifiers or admins can view advisor availability for site visits"
    );
  }
  if (!mongoose.isValidObjectId(id)) {
    throw new SiteVisitError(400, "Invalid site visit ID");
  }

  const visit = await SiteVisit.findById(id)
    .select("propertyId staffId scheduledDate slotStart slotEnd slotLabel status")
    .lean();
  if (!visit) throw new SiteVisitError(404, "Site visit not found");

  const property = await Property.findById(visit.propertyId)
    .select("title location.district")
    .lean();
  const propertyDistrict = property?.location?.district?.trim().toLowerCase();

  const advisors = await User.find({
    role: "advisor",
    isActive: { $ne: false },
    isSuspended: { $ne: true }, deletionRequestedAt: { $exists: false },
  })
    .select("_id name advisorCode assignedDistricts")
    .sort({ name: 1 })
    .lean();

  const advisorIds = advisors.map((a) => a._id);
  const activeVisitsOnDate = advisorIds.length
    ? await SiteVisit.find({
        _id: { $ne: visit._id },
        scheduledDate: visit.scheduledDate,
        staffId: { $in: advisorIds },
        status: { $in: ACTIVE_VISIT_STATUSES },
      })
        .select("staffId slotStart")
        .lean()
    : [];

  const busySlotSet = new Set<string>();
  const countByAdvisor = new Map<string, number>();
  for (const row of activeVisitsOnDate) {
    const key = String(row.staffId);
    countByAdvisor.set(key, (countByAdvisor.get(key) ?? 0) + 1);
    if (row.slotStart === visit.slotStart) {
      busySlotSet.add(key);
    }
  }

  const enriched = advisors.map((advisor) => {
    const advisorId = String(advisor._id);
    const available = !busySlotSet.has(advisorId);
    const isCurrentlyAssigned = Boolean(visit.staffId && String(visit.staffId) === advisorId);
    const districts = Array.isArray(advisor.assignedDistricts) ? advisor.assignedDistricts : [];
    const matchesDistrict = Boolean(
      propertyDistrict &&
        districts.some((d) => {
          const norm = String(d).trim().toLowerCase();
          return norm === "*" || norm === propertyDistrict;
        })
    );
    return {
      _id: advisorId,
      name: advisor.name || "Advisor",
      ...(advisor.advisorCode ? { advisorCode: advisor.advisorCode } : {}),
      assignedDistricts: districts,
      available,
      isCurrentlyAssigned,
      matchesDistrict,
      busyVisitCountOnDate: countByAdvisor.get(advisorId) ?? 0,
    };
  });

  enriched.sort((a, b) => {
    if (a.isCurrentlyAssigned !== b.isCurrentlyAssigned) return a.isCurrentlyAssigned ? -1 : 1;
    if (a.available !== b.available) return a.available ? -1 : 1;
    if (a.matchesDistrict !== b.matchesDistrict) return a.matchesDistrict ? -1 : 1;
    if (a.busyVisitCountOnDate !== b.busyVisitCountOnDate) {
      return a.busyVisitCountOnDate - b.busyVisitCountOnDate;
    }
    return a.name.localeCompare(b.name);
  });

  return {
    visitId: String(visit._id),
    scheduledDate: visit.scheduledDate,
    slotStart: visit.slotStart,
    slotLabel: visit.slotLabel,
    status: visit.status,
    currentAdvisorId: visit.staffId ? String(visit.staffId) : null,
    advisors: enriched,
  };
}

export async function assignSiteVisitAdvisor(
  id: string,
  actor: { id: string; role: string },
  advisorId: string,
  options?: { reassign?: boolean; expectedAdvisorId?: string }
) {
  if (actor.role !== "admin" && actor.role !== "verifier") {
    throw new SiteVisitError(
      403,
      "Only verifiers or admins can assign an advisor to a site visit"
    );
  }
  if (!mongoose.isValidObjectId(id)) {
    throw new SiteVisitError(400, "Invalid site visit ID");
  }
  if (!mongoose.isValidObjectId(advisorId)) {
    throw new SiteVisitError(400, "Choose a valid advisor account");
  }

  const isReassign = Boolean(options?.reassign);
  if (isReassign && (!options?.expectedAdvisorId || !mongoose.isValidObjectId(options.expectedAdvisorId))) {
    throw new SiteVisitError(400, "Select the current assignment before changing advisors.");
  }
  const session = await mongoose.startSession();
  let updated!: ISiteVisit;
  let inquiryIdToWake: string | undefined;
  let wakeBuyerId = "";
  let wakeAdvisorId = "";
  let previousAdvisorId = "";
  try {
    await notifyAfterCommit(
      (action) => session.withTransaction(action),
      async (_session, notify) => {
        const visit = await SiteVisit.findById(id).session(session);
        if (!visit) throw new SiteVisitError(404, "Site visit not found");

        if (isReassign && (!visit.staffId || String(visit.staffId) !== options?.expectedAdvisorId)) {
          throw new SiteVisitError(409, "Advisor changed. Refresh this visit before assigning again.", "ALREADY_ASSIGNED");
        }
        if (!isReassign) {
          if (!["pending", "requested"].includes(visit.status) || visit.staffId) {
            throw new SiteVisitError(
              409,
              "Site visit has already been assigned to an advisor",
              "ALREADY_ASSIGNED"
            );
          }
        } else if (!["pending", "requested", "confirmed", "rescheduled", "checked_in"].includes(visit.status)) {
          throw new SiteVisitError(
            409,
            `Cannot assign an advisor when site visit is "${visit.status}"`
          );
        }

        const property = await Property.findById(visit.propertyId).session(session);
        if (!property) throw new SiteVisitError(404, "Property not found");

        const advisor = await User.findOne({
          _id: advisorId,
          role: "advisor",
          isActive: { $ne: false },
          isSuspended: { $ne: true }, deletionRequestedAt: { $exists: false },
        }).session(session);
        if (!advisor) {
          throw new SiteVisitError(400, "Choose an active, available advisor account");
        }

        if (String(advisor._id) === String(visit.buyerId)) {
          throw new SiteVisitError(400, "The buyer cannot be their own visit advisor.");
        }
        const isPendingOrRequested = ["pending", "requested"].includes(visit.status);
        if (visit.staffId && String(visit.staffId) === String(advisor._id) && !isPendingOrRequested) {
          updated = visit;
          return;
        }
        await lockAdvisorSchedule(advisor._id, session);
        const conflict = await SiteVisit.findOne({
          _id: { $ne: visit._id },
          scheduledDate: visit.scheduledDate,
          slotStart: visit.slotStart,
          staffId: advisor._id,
          status: { $in: ACTIVE_VISIT_STATUSES },
        }).session(session);
        if (conflict) {
          throw new SiteVisitError(
            409,
            "Selected advisor is already booked in this IST time slot. Please pick another available advisor."
          );
        }

        previousAdvisorId = visit.staffId ? String(visit.staffId) : "";
        const isSwitchingAdvisor = Boolean(
          previousAdvisorId && previousAdvisorId !== String(advisor._id)
        );

        const advisorLabel = advisor.advisorCode
          ? `${advisor.name} (${advisor.advisorCode})`
          : advisor.name || "MalikSe Advisor";
        const visitText = `${isSwitchingAdvisor ? "Site visit advisor reassigned" : "Site visit confirmed"} for ${visit.scheduledDate} (${visit.slotLabel}) for ${visit.visitorsCount} visitor${visit.visitorsCount > 1 ? "s" : ""} with ${advisorLabel}${visit.buyerNote ? ` — "${visit.buyerNote}"` : ""}.`;

        // Never take over a deal, another property's thread, or a shared visit chat.
        let inquiry = visit.inquiryId ? await Inquiry.findById(visit.inquiryId).session(session) : null;
        if (inquiry && (
          String(inquiry.buyerId) !== String(visit.buyerId) ||
          String(inquiry.propertyId) !== String(property._id) ||
          String(inquiry.staffId) !== previousAdvisorId ||
          inquiry.dealId || inquiry.offerAmount != null || inquiry.status !== "pending" ||
          await SiteVisit.findOne({ _id: { $ne: visit._id }, inquiryId: inquiry._id }).select("_id").session(session)
        )) inquiry = null;
        if (!inquiry) {
          inquiry = await Inquiry.findOne({
            propertyId: property._id, buyerId: visit.buyerId, staffId: advisor._id,
            status: "pending", dealId: null, offerAmount: null,
          }).session(session);
        }
        if (inquiry) {
          const switchingInquiryStaff = String(inquiry.staffId) !== String(advisor._id);
          await Inquiry.updateOne(
            { _id: inquiry._id },
            {
              $set: { staffId: advisor._id, propertyId: property._id },
              ...(switchingInquiryStaff ? { $unset: { staffReadAt: 1 } } : {}),
              $push: {
                messages: {
                  senderId: new Types.ObjectId(actor.id),
                  text: visitText,
                  createdAt: new Date(),
                },
              },
            },
            { session }
          );
        } else {
          const [createdInquiry] = await Inquiry.create(
            [
              {
                propertyId: property._id,
                buyerId: visit.buyerId,
                staffId: advisor._id,
                message: visitText,
                buyerReadAt: new Date(),
              },
            ],
            { session }
          );
          inquiry = createdInquiry;
        }

        const historyEntry = {
          action: isSwitchingAdvisor ? "advisor_reassigned" : "advisor_assigned",
          by: new Types.ObjectId(actor.id),
          at: new Date(),
          note: `${isSwitchingAdvisor ? "Reassigned" : "Assigned"} to ${advisor.name || "Advisor"}${advisor.advisorCode ? ` (${advisor.advisorCode})` : ""}`,
          scheduledDate: visit.scheduledDate,
          slotStart: visit.slotStart,
          slotEnd: visit.slotEnd,
        };

        const atomicFilter: Record<string, any> = !isReassign
          ? {
              _id: visit._id,
              status: { $in: ["pending", "requested"] },
              $or: [{ staffId: null }, { staffId: { $exists: false } }],
            }
          : {
              _id: visit._id,
              status: visit.status,
              staffId: visit.staffId,
            };

        const atomicSet: Record<string, any> = {
          staffId: advisor._id,
          inquiryId: inquiry._id,
          ...(!visit.assignedVerifierId && actor.role === "verifier"
            ? { assignedVerifierId: new Types.ObjectId(actor.id) }
            : {}),
        };
        if (isPendingOrRequested || (isSwitchingAdvisor && visit.status === "checked_in")) {
          atomicSet.status = "confirmed";
        }
        if (isSwitchingAdvisor) {
          let code: string;
          do { code = String(randomInt(1000, 10000)); } while (code === visit.checkInCode);
          atomicSet.checkInCode = code;
          atomicSet.staffCheckIn = { codeVerified: false, failedCodeAttempts: 0 };
          atomicSet.staffNote = "";
        }

        const atomicUpdate = {
          $set: atomicSet,
          $push: { history: historyEntry },
          ...(isSwitchingAdvisor ? { $unset: { verificationReport: 1 } } : {}),
        };

        const claimed = await SiteVisit.findOneAndUpdate(
          atomicFilter,
          atomicUpdate,
          { session, returnDocument: "after" }
        );
        if (!claimed) {
          throw new SiteVisitError(
            409,
            "Site visit was already updated or assigned by another coordinator. Refresh and try again.",
            "ALREADY_ASSIGNED"
          );
        }

        inquiryIdToWake = String(inquiry._id);
        wakeBuyerId = String(visit.buyerId);
        wakeAdvisorId = String(advisor._id);
        updated = claimed;

        const alerts: NotificationInput[] = [
          {
            recipient: advisor._id,
            title: "Site visit assigned to you",
            body: `You have been assigned to a site visit for ${property.title} on ${visit.scheduledDate} (${visit.slotLabel}).`,
            data: { kind: "site_visit", id: String(visit._id), actorId: actor.id },
          },
          {
            recipient: visit.buyerId,
            title: isSwitchingAdvisor ? "Advisor changed. Open your pass for a new code" : isPendingOrRequested
              ? "Site visit confirmed — Advisor assigned"
              : "Site visit advisor updated",
            body: `${advisorLabel} has been assigned to your site visit for ${property.title} on ${visit.scheduledDate} (${visit.slotLabel}). Open your visit pass for the check-in code.`,
            data: { kind: "site_visit", id: String(visit._id), actorId: actor.id },
          },
        ];
        await dispatchVisitNotifications(session, notify, alerts);
      }
    );
  } finally {
    await session.endSession();
  }
  if (inquiryIdToWake && wakeBuyerId && wakeAdvisorId) {
    wakeChat(inquiryIdToWake, wakeBuyerId);
    wakeChat(inquiryIdToWake, wakeAdvisorId);
    void publishLive({ type: "inbox.changed", userId: wakeAdvisorId }).catch(() => {});
  }
  if (previousAdvisorId && previousAdvisorId !== wakeAdvisorId) {
    void publishLive({ type: "inbox.changed", userId: previousAdvisorId }).catch(() => {});
  }
  return updated;
}

export async function reassignSiteVisitAdvisor(
  id: string,
  actor: { id: string; role: string },
  advisorId: string,
  expectedAdvisorId?: string
) {
  return assignSiteVisitAdvisor(id, actor, advisorId, {
    reassign: true,
    expectedAdvisorId,
  });
}
