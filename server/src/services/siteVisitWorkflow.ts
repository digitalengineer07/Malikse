import { randomInt } from "crypto";
import mongoose, { Types } from "mongoose";
import { Inquiry } from "../models/Inquiry.model";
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
  assignedStaff,
  hasBlockedPair,
} from "./marketplace";
import { publicFields } from "./propertyWorkflow";
import { accountEnabled, identityApproved } from "./security";
import { notifyAfterCommit } from "./transientNotifications";

export const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
export const MAX_VISIT_ADVANCE_DAYS = 30;
export const ON_SITE_RADIUS_METERS = 300;
export const ACTIVE_VISIT_STATUSES = [
  "requested",
  "confirmed",
  "rescheduled",
  "checked_in",
] as const;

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
    .select("status ownerId jointOwnerIds assignedAdvisorId assignedVerifierId title location")
    .lean();
  if (!property || property.status !== "verified") {
    throw new SiteVisitError(404, "Published property not found");
  }
  const staff = await assignedStaff(property);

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
    $or: [{ propertyId: property._id }, { staffId: staff._id }],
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
    const staffBusy = conflicting.some(
      (v) => String(v.staffId) === String(staff._id)
    );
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

  return {
    propertyId: String(property._id),
    date,
    timezone: "Asia/Kolkata",
    windowHours: "06:00 AM - 06:00 PM IST",
    slots,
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
        if (buyer.role !== "user") {
          throw new SiteVisitError(
            403,
            "Only standard buyer accounts can book site visits"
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
        if (!property || property.status !== "verified") {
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

        const staff = await assignedStaff(property, session);
        wakeStaffId = String(staff._id);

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
          scheduledDate: input.scheduledDate,
          slotStart: slot.start,
          status: { $in: ACTIVE_VISIT_STATUSES },
          $or: [{ propertyId: property._id }, { staffId: staff._id }],
        }).session(session);
        if (slotConflict) {
          throw new SiteVisitError(
            409,
            "Selected time slot is no longer available. Please pick another slot."
          );
        }

        const visitText = `Site visit requested for ${input.scheduledDate} (${slot.label}) for ${visitorsCount} visitor${visitorsCount > 1 ? "s" : ""}${buyerNote ? ` — "${buyerNote}"` : ""}.`;
        let inquiry = await Inquiry.findOne({
          propertyId: property._id,
          buyerId,
        }).session(session);
        if (inquiry) {
          inquiry.staffId = staff._id;
          inquiry.messages.push({
            senderId: new Types.ObjectId(buyerId),
            text: visitText,
            createdAt: new Date(),
          });
          inquiry.buyerReadAt = new Date();
          await inquiry.save({ session });
        } else {
          const [createdInquiry] = await Inquiry.create(
            [
              {
                propertyId: property._id,
                buyerId,
                staffId: staff._id,
                message: visitText,
                buyerReadAt: new Date(),
              },
            ],
            { session }
          );
          inquiry = createdInquiry;
        }
        inquiryIdToWake = String(inquiry._id);

        const checkInCode = String(randomInt(1000, 10000));
        const [createdVisit] = await SiteVisit.create(
          [
            {
              propertyId: property._id,
              buyerId,
              ownerId: property.ownerId,
              staffId: staff._id,
              inquiryId: inquiry._id,
              scheduledDate: input.scheduledDate,
              slotStart: slot.start,
              slotEnd: slot.end,
              slotLabel: slot.label,
              slotStartUtc,
              slotEndUtc,
              status: "requested",
              visitorsCount,
              buyerNote,
              checkInCode,
              requestKey,
              history: [
                {
                  action: "requested",
                  by: new Types.ObjectId(buyerId),
                  at: new Date(),
                  note: buyerNote || undefined,
                  scheduledDate: input.scheduledDate,
                  slotStart: slot.start,
                  slotEnd: slot.end,
                },
              ],
            },
          ],
          { session }
        );
        visit = createdVisit;

        notify([
          {
            recipient: staff._id,
            title: "New site visit request",
            body: `${buyer.name} requested a site visit on ${input.scheduledDate} (${slot.label}) for ${property.title}.`,
            data: { kind: "site_visit", id: String(createdVisit._id), actorId: buyerId },
          },
          {
            recipient: property.ownerId,
            title: "Site visit requested",
            body: `A KYC-verified buyer requested a site visit for ${property.title} on ${input.scheduledDate} (${slot.label}).`,
            data: { kind: "listings", id: String(property._id), actorId: buyerId },
          },
        ]);
      }
    );
  } catch (err: any) {
    if (err?.code === 11000 && requestKey) {
      const existing = await SiteVisit.findOne({ buyerId, requestKey });
      if (existing) return existing;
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
        localField: "staffId",
        foreignField: "_id",
        pipeline: [{ $project: { name: 1, role: 1, advisorCode: 1 } }],
        as: "staffList",
      },
    },
  ]);

  if (!row) throw new SiteVisitError(404, "Site visit not found");
  const { properties, buyers, staffList, ...visit } = row;
  const property = properties[0];
  if (!property) throw new SiteVisitError(404, "Property not found");

  const isBuyer = String(visit.buyerId) === actor.id;
  const isStaff =
    String(visit.staffId) === actor.id ||
    String(property.assignedVerifierId) === actor.id ||
    String(property.assignedAdvisorId) === actor.id;
  const isOwner = String(property.ownerId) === actor.id;
  const isAdmin = actor.role === "admin";

  if (!isBuyer && !isStaff && !isOwner && !isAdmin) {
    throw new SiteVisitError(403, "Unauthorized");
  }

  const {
    assignedAdvisorId: _a,
    assignedVerifierId: _v,
    ownerId: _o,
    ...publicProperty
  } = property;
  const dto: any = {
    ...visit,
    propertyId: publicProperty,
    buyerId: isOwner ? { _id: visit.buyerId, name: "Verified Buyer" } : buyers[0] ?? null,
    staffId: staffList[0] ?? null,
  };

  if (!isAdmin && !isOwner) {
    delete dto.ownerId;
  }
  // Only share the 4-digit check-in code with the buyer, assigned staff, and admin
  if (isOwner && !isAdmin && !isStaff && !isBuyer) {
    delete dto.checkInCode;
  }
  return dto;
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
        const staff = await assignedStaff(property, session);
        const isStaff = actor.id === String(staff._id) || actor.id === String(visit.staffId);
        const isBuyer = actor.id === String(visit.buyerId);
        const isAdmin = actor.role === "admin";

        if (visit.status === "requested") {
          if (!isStaff && !isAdmin) {
            throw new SiteVisitError(403, "Only assigned MalikSe staff can confirm a requested visit");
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
            body: `Your site visit for ${property.title} on ${visit.scheduledDate} (${visit.slotLabel}) is confirmed. Check-in code: ${visit.checkInCode}.`,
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
        if (!["requested", "confirmed", "rescheduled"].includes(visit.status)) {
          throw new SiteVisitError(409, `Cannot reschedule a visit in status "${visit.status}"`);
        }

        const property = await Property.findById(visit.propertyId).session(session);
        if (!property) throw new SiteVisitError(404, "Property not found");
        const staff = await assignedStaff(property, session);
        const isBuyer = actor.id === String(visit.buyerId);
        const isStaff = actor.id === String(staff._id) || actor.id === String(visit.staffId);
        const isAdmin = actor.role === "admin";
        if (!isBuyer && !isStaff && !isAdmin) {
          throw new SiteVisitError(403, "Only buyer, assigned staff, or admin can reschedule");
        }

        const conflict = await SiteVisit.findOne({
          _id: { $ne: visit._id },
          scheduledDate: input.scheduledDate,
          slotStart: slot.start,
          status: { $in: ACTIVE_VISIT_STATUSES },
          $or: [{ propertyId: property._id }, { staffId: staff._id }],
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
        visit.staffId = staff._id;
        visit.status = "rescheduled";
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

        const recipient = isBuyer ? visit.staffId : visit.buyerId;
        notify([
          {
            recipient,
            title: "Site visit rescheduled",
            body: `Visit for ${property.title} moved to ${input.scheduledDate} (${slot.label}). Please review and confirm.`,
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
        const isStaff = actor.id === String(visit.staffId) || actor.role === "admin";
        if (!isBuyer && !isStaff) {
          throw new SiteVisitError(403, "Unauthorized to check in for this visit");
        }

        // Staff checking in may optionally provide the buyer's 4-digit checkInCode if verified together
        if (isStaff && !isBuyer && input.checkInCode) {
          if (String(input.checkInCode).trim() !== visit.checkInCode) {
            throw new SiteVisitError(400, "Check-in verification code does not match buyer code");
          }
        }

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
        };

        if (isBuyer) visit.buyerCheckIn = checkInPayload;
        if (isStaff) visit.staffCheckIn = checkInPayload;
        visit.status = "checked_in";
        visit.history.push({
          action: isBuyer ? "buyer_checked_in" : "staff_checked_in",
          by: new Types.ObjectId(actor.id),
          at: new Date(),
          note:
            distanceMeters !== null
              ? `GPS check-in recorded (${distanceMeters}m from property location)`
              : "GPS check-in recorded",
        });
        await visit.save({ session });
        updated = visit;

        const notifyTarget = isBuyer ? visit.staffId : visit.buyerId;
        notify([
          {
            recipient: notifyTarget,
            title: isBuyer ? "Buyer arrived on site" : "MalikSe Advisor arrived on site",
            body: `${isBuyer ? "Buyer" : "Advisor"} checked in at ${property.title}${distanceMeters !== null ? ` (${distanceMeters}m from pin)` : ""}.`,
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

export async function completeSiteVisit(
  id: string,
  actor: { id: string; role: string },
  input: {
    outcome?: SiteVisitVerificationOutcome;
    notes?: string;
    verifiedLat?: number;
    verifiedLng?: number;
  }
) {
  const outcome: SiteVisitVerificationOutcome =
    input?.outcome && (SITE_VISIT_OUTCOMES as readonly string[]).includes(input.outcome)
      ? input.outcome
      : "location_matched";
  const notes = typeof input?.notes === "string" ? input.notes.trim().slice(0, 1000) : "";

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
        const staff = await assignedStaff(property, session);
        const isStaff = actor.id === String(staff._id) || actor.id === String(visit.staffId);
        const isAdmin = actor.role === "admin";
        if (!isStaff && !isAdmin) {
          throw new SiteVisitError(
            403,
            "Only the assigned MalikSe advisor/verifier or admin can complete verification"
          );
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
          completedAt: new Date(),
          completedBy: new Types.ObjectId(actor.id),
        };
        visit.history.push({
          action: "completed",
          by: new Types.ObjectId(actor.id),
          at: new Date(),
          note: `${outcome}${notes ? `: ${notes}` : ""}`,
        });
        await visit.save({ session });
        updated = visit;

        notify([
          {
            recipient: visit.buyerId,
            title: "Site visit verification completed",
            body: `Location verification for ${property.title} was marked "${outcome.replace(/_/g, " ")}".`,
            data: { kind: "site_visit", id: String(visit._id), actorId: actor.id },
          },
          {
            recipient: visit.ownerId,
            title: "Site visit completed",
            body: `Scheduled site visit for ${property.title} (${visit.scheduledDate}) was completed.`,
            data: { kind: "listings", id: String(property._id), actorId: actor.id },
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
        const isStaff = actor.id === String(visit.staffId);
        const isAdmin = actor.role === "admin";
        if (!isBuyer && !isStaff && !isAdmin) {
          throw new SiteVisitError(403, "Unauthorized to cancel this site visit");
        }

        const markNoShow = Boolean(input?.noShow) && (isStaff || isAdmin);
        const nextStatus = markNoShow ? "no_show" : "cancelled";
        visit.status = nextStatus;
        visit.cancelReason = reason;
        visit.cancelledBy = new Types.ObjectId(actor.id);
        visit.history.push({
          action: nextStatus,
          by: new Types.ObjectId(actor.id),
          at: new Date(),
          note: reason || undefined,
        });
        await visit.save({ session });
        updated = visit;

        const recipients = [
          String(visit.buyerId) !== actor.id ? visit.buyerId : visit.staffId,
        ];
        notify(
          recipients.map((recipient) => ({
            recipient,
            title: markNoShow ? "Site visit marked as no-show" : "Site visit cancelled",
            body: `Site visit for ${property.title} on ${visit.scheduledDate} (${visit.slotLabel}) was ${markNoShow ? "marked no-show" : "cancelled"}.`,
            data: { kind: "site_visit", id: String(visit._id), actorId: actor.id },
          }))
        );
      }
    );
  } finally {
    await session.endSession();
  }
  return updated;
}
