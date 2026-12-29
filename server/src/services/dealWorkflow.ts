import { notifyAfterCommit } from "./transientNotifications";
import { markRegionCountsDirty } from "./regionCountStore";
import { invalidatePublicResponses } from "./publicCacheGeneration";
import mongoose, { type ClientSession, type Types } from "mongoose";
import { Deal } from "../models/Deal.model";
import { Property } from "../models/Property.model";
import { User } from "../models/User.model";
import { Inquiry } from "../models/Inquiry.model";
import { assignedStaff, findReusableConversation, isListingPublished, offerProperty, OfferError } from "./marketplace";
import { identityApproved } from "./security";
import { wakeChat } from "./chatActivity";

async function assertDealAccountsReady(
  buyerId: Types.ObjectId | string,
  ownerId: Types.ObjectId | string,
  session: ClientSession,
) {
  for (const id of [buyerId, ownerId]) {
    const account = await User.updateOne(
      { _id: id, isActive: { $ne: false }, isSuspended: { $ne: true }, deletionRequestedAt: { $exists: false } },
      { $inc: { __v: 1 } },
      { session },
    );
    if (!account.matchedCount) throw new OfferError(409, "An account is unavailable or being deleted");
  }
  const buyer = await User.findById(buyerId).session(session);
  if (!buyer || !identityApproved(buyer) || buyer.isSuspended || !buyer.isActive) {
    throw new OfferError(403, "Buyer must have approved KYC and an active account");
  }
}

export async function createOffer(
  buyerId: string,
  propertyId: string,
  amount: unknown,
  message?: string,
  requestKey?: string,
  options?: { termsAccepted?: unknown },
) {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0)
    throw new OfferError(400, "Enter a positive offer amount");
  if (requestKey) {
    if (!/^[a-zA-Z0-9_-]{16,100}$/.test(requestKey))
      throw new OfferError(400, "Invalid request key");
    const previous = await Deal.findOne({ buyerId, requestKey });
    if (previous) {
      if (
        String(previous.propertyId) !== propertyId ||
        previous.offerAmount !== amount
      )
        throw new OfferError(
          409,
          "Request key already used for a different offer",
        );
      return previous;
    }
  }
  const property = await offerProperty(buyerId, propertyId, amount, options);
  const staff = await assignedStaff(property);
  const session = await mongoose.startSession();
  let deal: any;
  try {
    await notifyAfterCommit(action => session.withTransaction(action), async (_session, notify) => {
      // Writes serialize offer creation with a concurrent deletion request.
      for (const id of [buyerId, property.ownerId]) {
        const account = await User.updateOne({ _id: id, isActive: { $ne: false }, isSuspended: { $ne: true }, deletionRequestedAt: { $exists: false } }, { $inc: { __v: 1 } }, { session });
        if (!account.matchedCount) throw new OfferError(409, "An account is unavailable or being deleted");
      }
      const available = await Property.updateOne(
        {
          _id: property._id,
          status: "verified",
          reservedDealId: null,
          __v: property.__v,
        },
        { $inc: { __v: 1 } },
        { session },
      );
      if (!available.modifiedCount)
        throw new OfferError(
          409,
          "Property changed; refresh before making an offer",
        );
      [deal] = await Deal.create(
        [
          {
            propertyId,
            requestKey,
            buyerId,
            ownerId: property.ownerId,
            staffId: staff._id,
            offerAmount: amount,
            commissionAmount: amount * 0.0118,
            status: "offered",
            history: [
              { actorId: buyerId, status: "offered", amount, at: new Date() },
            ],
          },
        ],
        { session },
      );
      if (message) {
        const reusable = await findReusableConversation(buyerId, staff._id, session);
        if (reusable && !reusable.dealId) {
          const now = new Date();
          reusable.propertyId = property._id;
          reusable.dealId = deal._id;
          reusable.offerAmount = amount;
          reusable.status = "pending";
          reusable.buyerReadAt = now;
          reusable.messages.push({
            senderId: buyerId,
            text: message,
            createdAt: now,
          });
          await reusable.save({ session });
        } else {
          await Inquiry.create(
            [
              {
                propertyId,
                buyerId,
                staffId: staff._id,
                dealId: deal._id,
                message,
                offerAmount: amount,
                buyerReadAt: new Date(),
              },
            ],
            { session, ordered: true },
          );
        }
      }
      const listingName = Array.from(property.title || "the listing").slice(0, 140).join("");
      const offerBody = `A buyer made an offer on ${listingName}.`;
      notify([
        {
          recipient: staff._id,
          title: "New offer",
          body: offerBody,
          data: { kind: "deal", id: String(deal._id) },
        },
        {
          recipient: property.ownerId,
          title: "New offer on your property",
          body: offerBody,
          data: { kind: "listings", id: String(property._id) },
        },
      ]);
    });
  } finally {
    await session.endSession();
    invalidatePublicResponses();
    await markRegionCountsDirty();
  }
  return deal;
}

export async function changeDeal(
  id: string,
  actor: { id: string; role: string },
  input: any,
) {
  const session = await mongoose.startSession();
  let result: any;
  let chatsToWake: Array<{ id: string; buyerId: string; staffId: string }> = [];
  try {
    await notifyAfterCommit(action => session.withTransaction(action), async (_session, notify) => {
      const deal = await Deal.findById(id).session(session);
      if (!deal) throw new OfferError(404, "Deal not found");
      const property = await Property.findById(deal.propertyId).session(
        session,
      );
      if (!property) throw new OfferError(404, "Property not found");
      const staff = await assignedStaff(property);
      const isStaff = actor.id === String(staff._id);
      const isBuyer = actor.id === String(deal.buyerId);
      const admin = actor.role === "admin";
      if (!isStaff && !isBuyer && !admin)
        throw new OfferError(
          403,
          "Only the buyer and assigned staff can act on this deal",
        );
      const status = input.status;
      if (
        deal.status === "completed" &&
        status === "completed" &&
        (isStaff || admin)
      ) {
        result = deal;
        return;
      }
      const allowed: Record<string, string[]> = {
        offered: ["accepted", "rejected", "countered", "cancelled"],
        countered: ["accepted", "countered", "rejected", "cancelled"],
        accepted: ["completed", "token_paid", "cancelled"],
        token_paid: ["completed", "cancelled"],
      };
      if (!allowed[deal.status]?.includes(status))
        throw new OfferError(409, "Invalid deal transition");
      if (
        !admin &&
        !isStaff &&
        !(
          isBuyer &&
          (status === "cancelled" ||
            (deal.status === "countered" &&
              ["accepted", "rejected", "countered"].includes(status)))
        )
      )
        throw new OfferError(
          403,
          "Only assigned staff can perform this action",
        );
      const proposal = [...deal.history]
        .reverse()
        .find((h) => ["offered", "countered"].includes(h.status));
      if (
        !admin &&
        status === "accepted" &&
        String(proposal?.actorId) === actor.id
      )
        throw new OfferError(
          403,
          "Wait for the other party to accept your proposal",
        );
      if (status === "token_paid" && !admin)
        throw new OfferError(
          403,
          "Payment confirmation requires the existing Admin process",
        );
      if (status === "accepted") {
        if (!isListingPublished(property)) {
          throw new OfferError(409, "Deals can only be accepted for verified published properties");
        }
        await assertDealAccountsReady(deal.buyerId, property.ownerId, session);
      }
      const changes: any = { status, staffId: staff._id };
      if (status === "countered") {
        if (
          typeof input.counterAmount !== "number" ||
          !Number.isFinite(input.counterAmount) ||
          input.counterAmount <= 0
        )
          throw new OfferError(400, "Enter a positive counter amount");
        changes.counterAmount = input.counterAmount;
      }
      const filter: any = {
        _id: property._id,
        status: "verified",
        __v: property.__v,
      };
      const propertyChanges: any = {};
      if (status === "accepted") {
        filter.reservedDealId = null;
        propertyChanges.reservedDealId = deal._id;
        changes.commissionAmount =
          (deal.counterAmount || deal.offerAmount) * 0.0118;
      }
      if (status === "completed") {
        filter.reservedDealId = deal._id;
        Object.assign(propertyChanges, {
          status: "sold",
          soldAt: new Date(),
          soldBy: actor.id,
        });
      }
      if (
        status === "cancelled" &&
        String(property.reservedDealId) === String(deal._id)
      )
        propertyChanges.reservedDealId = null;
      const changed = await Property.updateOne(
        filter,
        {
          $inc: { __v: 1 },
          ...(Object.keys(propertyChanges).length
            ? { $set: propertyChanges }
            : {}),
        },
        { session },
      );
      if (!changed.modifiedCount)
        throw new OfferError(
          409,
          "Property is no longer available or changed. Refresh and retry",
        );
      result = await Deal.findOneAndUpdate(
        { _id: deal._id, status: deal.status, __v: deal.__v },
        {
          $set: changes,
          $inc: { __v: 1 },
          $push: {
            history: {
              actorId: actor.id,
              status,
              amount: input.counterAmount,
              terms:
                typeof input.terms === "string"
                  ? input.terms.slice(0, 2000)
                  : undefined,
              at: new Date(),
            },
          },
        },
        { returnDocument: "after", session },
      );
      if (!result) throw new OfferError(409, "Deal changed; refresh and retry");
      if (["accepted", "countered", "rejected"].includes(status))
        await Inquiry.updateMany(
          { dealId: deal._id },
          { $set: { status } },
          { session },
        );
      notify([
        {
          recipient: deal.buyerId,
          title: status === "completed" ? "Property sold" : "Deal update",
          body: status === "completed" ? "Your purchase is complete. The property has been marked sold." : `Your deal is now ${status}.`,
          data: { kind: "deal", id, eventType: status === "completed" ? "deal.closed" : "deal.updated" },
        },
        {
          recipient: staff._id,
          title: status === "completed" ? "Property sold" : "Deal update",
          body: status === "completed" ? "The property has been sold and the deal is complete." : `The deal is now ${status}.`,
          data: { kind: "deal", id, eventType: status === "completed" ? "deal.closed" : "deal.updated" },
        },
      ]);
      if (status === "completed") {
        const closedAt = new Date();
        const others = await Deal.find({
          propertyId: property._id,
          _id: { $ne: deal._id },
          status: { $in: ["offered", "countered", "accepted", "token_paid"] },
        })
          .session(session)
          .select("buyerId");
        const propertyInquiries = await Inquiry.find({ propertyId: property._id })
          .session(session)
          .select("_id buyerId staffId dealId")
          .lean();
        // Buyer and assigned staff already receive the completion alert above.
        const notified = new Set([String(deal.buyerId), String(staff._id)]);
        const allNotifications: Array<{
          recipient: string; title: string; body: string;
          data: { kind: string; id: string; eventType: string };
        }> = [];
        const addSoldAlert = (recipient: unknown, body: string, kind: string, targetId: unknown) => {
          if (!recipient || notified.has(String(recipient))) return;
          notified.add(String(recipient));
          allNotifications.push({
            recipient: String(recipient), title: "Property sold", body,
            data: { kind, id: String(targetId), eventType: "property.sold" },
          });
        };
        addSoldAlert(property.ownerId, "Your property has been sold.", "property", property._id);
        for (const other of others) {
          addSoldAlert(other.buyerId, "The property has been sold and your offer is closed.", "deal", other._id);
        }
        for (const inquiry of propertyInquiries) {
          for (const recipient of [inquiry.buyerId, inquiry.staffId]) {
            addSoldAlert(recipient, "This property has been sold and this conversation is now closed.", "inquiry", inquiry._id);
          }
        }
        if (allNotifications.length) {
          notify(allNotifications);
        }
        await Deal.updateMany(
          {
            propertyId: property._id,
            _id: { $ne: deal._id },
            status: { $in: ["offered", "countered", "accepted", "token_paid"] },
          },
          {
            $set: { status: "cancelled" },
            $push: {
              history: {
                actorId: actor.id,
                status: "cancelled",
                reason: "Property sold",
                at: closedAt,
              },
            },
          },
          { session },
        );
        if (propertyInquiries.length) {
          await Inquiry.bulkWrite(
            propertyInquiries.map((inq) => {
              const isWinning = String(inq.dealId || "") === String(deal._id);
              return {
                updateOne: {
                  filter: { _id: inq._id },
                  update: {
                    $set: {
                      ...(isWinning ? {} : { status: "rejected" }),
                      updatedAt: closedAt,
                    },
                    $push: {
                      messages: {
                        _id: new mongoose.Types.ObjectId(),
                        senderId: actor.id,
                        text: isWinning
                          ? "Deal closed — this property has been marked sold and this conversation is now closed."
                          : "This property has been sold and this conversation is now closed.",
                        createdAt: closedAt,
                      },
                    },
                  },
                },
              };
            }),
            { session },
          );
          chatsToWake = propertyInquiries.map((inq) => ({
            id: String(inq._id),
            buyerId: String(inq.buyerId),
            staffId: String(inq.staffId),
          }));
        }
      }
    });
    for (const chat of chatsToWake) {
      wakeChat(chat.id, chat.buyerId);
      wakeChat(chat.id, chat.staffId);
    }
  } finally {
    await session.endSession();
    invalidatePublicResponses();
    await markRegionCountsDirty();
  }
  return result;
}

/**
 * Accepts an existing inquiry deal or creates and accepts a deal for an enquiry-only chat
 * so assigned staff can confirm closing the deal before marking the property sold.
 */
export async function closeInquiryDeal(
  inquiryId: string,
  actor: { id: string; role: string },
  amount?: unknown,
) {
  if (amount !== undefined && (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0)) {
    throw new OfferError(400, "Enter a positive deal amount");
  }
  const session = await mongoose.startSession();
  let result: any;
  let chatsToWake: Array<{ id: string; buyerId: string; staffId: string }> = [];
  try {
    await notifyAfterCommit(action => session.withTransaction(action), async (_session, notify) => {
      const inquiry = await Inquiry.findById(inquiryId).session(session);
      if (!inquiry) throw new OfferError(404, "Conversation not found");
      const property = await Property.findById(inquiry.propertyId).session(session);
      if (!property) throw new OfferError(404, "Property not found");
      const staff = await assignedStaff(property, session);
      const isStaff = actor.id === String(staff._id);
      const isAdmin = actor.role === "admin";
      if (!isStaff && !isAdmin) {
        throw new OfferError(403, "Only assigned staff can close this deal");
      }
      if (property.status === "sold") {
        throw new OfferError(409, "This property has already been sold");
      }
      if (!isListingPublished(property)) {
        throw new OfferError(409, "Deals can only be closed for verified published properties");
      }

      let deal = inquiry.dealId ? await Deal.findById(inquiry.dealId).session(session) : null;
      if (!deal && !inquiry.dealId) {
        deal = await Deal.findOne({
          propertyId: property._id,
          buyerId: inquiry.buyerId,
          status: { $nin: ["rejected", "cancelled"] },
        })
          .sort({ createdAt: -1 })
          .session(session);
      }

      if (deal) {
        if (["accepted", "token_paid"].includes(deal.status)) {
          if (!inquiry.dealId || String(inquiry.dealId) !== String(deal._id)) {
            await Inquiry.updateOne(
              { _id: inquiry._id },
              { $set: { dealId: deal._id, status: "accepted", staffId: staff._id } },
              { session },
            );
          }
          result = deal;
          return;
        }
        if (deal.status === "completed") {
          throw new OfferError(409, "This deal is already completed");
        }
        if (["rejected", "cancelled"].includes(deal.status)) {
          throw new OfferError(409, "This offer was rejected or cancelled");
        }
        const proposal = [...deal.history]
          .reverse()
          .find((h) => ["offered", "countered"].includes(h.status));
        if (!isAdmin && String(proposal?.actorId) === actor.id) {
          throw new OfferError(403, "Wait for the other party to accept your proposal");
        }
        await assertDealAccountsReady(deal.buyerId, property.ownerId, session);
        const reserved = await Property.updateOne(
          { _id: property._id, status: "verified", reservedDealId: null, __v: property.__v },
          { $set: { reservedDealId: deal._id }, $inc: { __v: 1 } },
          { session },
        );
        if (!reserved.modifiedCount) {
          throw new OfferError(409, "Property is no longer available or changed. Refresh and retry");
        }
        const updatedDeal = await Deal.findOneAndUpdate(
          { _id: deal._id, status: deal.status, __v: deal.__v },
          {
            $set: {
              status: "accepted",
              staffId: staff._id,
              commissionAmount: (deal.counterAmount || deal.offerAmount) * 0.0118,
            },
            $inc: { __v: 1 },
            $push: { history: { actorId: actor.id, status: "accepted", at: new Date() } },
          },
          { returnDocument: "after", session },
        );
        if (!updatedDeal) throw new OfferError(409, "Deal changed; refresh and retry");
        await Inquiry.updateMany(
          { $or: [{ dealId: deal._id }, { _id: inquiry._id }] },
          { $set: { dealId: deal._id, status: "accepted", staffId: staff._id } },
          { session },
        );
        notify([
          {
            recipient: deal.buyerId,
            title: "Deal update",
            body: "Your deal is now accepted.",
            data: { kind: "deal", id: String(deal._id) },
          },
          {
            recipient: staff._id,
            title: "Deal update",
            body: "The deal is now accepted.",
            data: { kind: "deal", id: String(deal._id) },
          },
        ]);
        result = updatedDeal;
        return;
      }

      await assertDealAccountsReady(inquiry.buyerId, property.ownerId, session);
      const dealAmount =
        typeof amount === "number"
          ? amount
          : typeof inquiry.offerAmount === "number" && inquiry.offerAmount > 0
            ? inquiry.offerAmount
            : property.price;
      const newDealId = new mongoose.Types.ObjectId();
      const reserved = await Property.updateOne(
        { _id: property._id, status: "verified", reservedDealId: null, __v: property.__v },
        { $set: { reservedDealId: newDealId }, $inc: { __v: 1 } },
        { session },
      );
      if (!reserved.modifiedCount) {
        throw new OfferError(409, "Property is no longer available or already reserved. Refresh and retry");
      }
      const [created] = await Deal.create(
        [
          {
            _id: newDealId,
            propertyId: property._id,
            buyerId: inquiry.buyerId,
            ownerId: property.ownerId,
            staffId: staff._id,
            offerAmount: dealAmount,
            commissionAmount: dealAmount * 0.0118,
            status: "accepted",
            history: [{ actorId: actor.id, status: "accepted", amount: dealAmount, at: new Date() }],
          },
        ],
        { session },
      );
      await Inquiry.updateOne(
        { _id: inquiry._id },
        { $set: { dealId: newDealId, status: "accepted", staffId: staff._id } },
        { session },
      );
      notify([
        {
          recipient: inquiry.buyerId,
          title: "Deal update",
          body: "Your deal is now accepted.",
          data: { kind: "deal", id: String(newDealId) },
        },
        {
          recipient: staff._id,
          title: "Deal update",
          body: "The deal is now accepted.",
          data: { kind: "deal", id: String(newDealId) },
        },
      ]);
      result = created;
    });
  } finally {
    await session.endSession();
    invalidatePublicResponses();
    await markRegionCountsDirty();
  }
  return result;
}
