import { sharePending } from "../services/sharePending";
import { notifyAfterCommit } from "../services/transientNotifications";
import { User } from "../models/User.model";
import { createHash } from "node:crypto";
import { MemoryStore, rateLimit } from "express-rate-limit";
import { messaging } from "./messaging.routes";
import { waitForChat } from "../services/chatActivity";
import express from "express";
import { Inquiry } from "../models/Inquiry.model";
import { authGuard, AuthRequest } from "../middleware/auth.middleware";
import {
  OfferError,
  hasBlockedPair,
  offerProperty,
  assignedStaff,
  isListingPublished,
  findReusableConversation,
  resolveConversationStaff,
} from "../services/marketplace";
import mongoose, { isValidObjectId, Types, PipelineStage } from "mongoose";
import { pageInput, cursorFor } from "../services/pagination";
import { replicaReadPreference } from "../services/readReplica";
import { createNotification } from "../services/notificationMessage";

import { Property } from "../models/Property.model";
import SiteVisit from "../models/SiteVisit.model";
import { createOffer, changeDeal, closeInquiryDeal } from "../services/dealWorkflow";
const router = express.Router();
router.use(authGuard);
export const inquiryReadStore = new MemoryStore();
const chatReadLimit = rateLimit({
  store: inquiryReadStore, windowMs: 60_000, limit: 180,
  keyGenerator: (req: AuthRequest) => req.user!.id,
  skip: req => req.method !== "GET" && !(req.method === "POST" && req.path.endsWith("/read")),
  standardHeaders: "draft-8", legacyHeaders: false,
  handler(req: AuthRequest, res) {
    console.warn(JSON.stringify({event:"chat_rate_limit",requestId:res.locals.requestId,
      key:createHash("sha256").update(req.user!.id).digest("hex").slice(0,16)}));
    res.status(429).json({message:"Chat refresh limit reached"});
  },
});
router.use(chatReadLimit);
router.get("/:id/messages", async (req: AuthRequest, res, next) => {
  const { live, watch, before } = req.query;
  if (live !== "1" || typeof watch !== "string" || before !== undefined) return next();
  try {
    const result = await waitForChat(req.params.id.toLowerCase(), req.user!.id, watch, res);
    if (res.destroyed) return;
    res.locals.chatWaitBusy = result === "busy";
    // Account and assignment may change while the request is waiting.
    if (result === "waited") return authGuard(req, res, next);
    next();
  } catch (error) { next(error); }
});
export async function inquiryAssignment(id: string, actorId: string) {
  // Load the current assignment with the conversation before checking access.
  const [inquiry] = await Inquiry.aggregate([
    { $match: { _id: new Types.ObjectId(id), staffId: { $exists: true } } },
    { $project: { buyerId: 1, staffId: 1, propertyId: 1, status: 1 } },
    { $lookup: {
        from: Property.collection.name, localField: "propertyId", foreignField: "_id",
        pipeline: [{ $project: { status: 1, assignedAdvisorId: 1, assignedVerifierId: 1 } }],
        as: "properties",
      } },
  ]);
  if (!inquiry) throw new OfferError(404, "Conversation not found");
  const property = inquiry.properties[0];
  if (!property) throw new OfferError(404, "Property not found");
  const staff = await resolveConversationStaff(property, inquiry._id);
  if (![String(inquiry.buyerId), String(staff._id)].includes(actorId))
    throw new OfferError(403, "Not a conversation participant");
  return { inquiry, property, staff };
}

export async function syncInquiryStaff(inquiry: any, staff: { _id: unknown }) {
  if (String(inquiry.staffId) !== String(staff._id))
    await Inquiry.updateOne(
      { _id: inquiry._id },
      { $set: { staffId: staff._id }, $unset: { staffReadAt: 1 } },
    );
}

// Old owner conversations remain archived; never reinterpret their participants.
router.use("/:id", async (req: any, res, next) => {
  try {
    if (["sent", "received"].includes(req.params.id)) return next();
    if (!isValidObjectId(req.params.id))
      return res.status(400).json({ error: "Invalid inquiry ID" });
    // Message sends authorize against the same snapshot that they update.
    if (req.method === "POST" && /^\/message\/?$/i.test(req.path)) return next();
    const { inquiry, property, staff } = await inquiryAssignment(req.params.id, req.user.id);
    if (
      req.method !== "GET" &&
      req.path !== "/read" &&
      property.status === "sold"
    )
      return res
        .status(409)
        .json({
          error: "This property has been sold. Conversation is read-only",
        });
    await syncInquiryStaff(inquiry, staff);
    res.locals.inquiryBuyer = String(inquiry.buyerId) === req.user.id;
    res.locals.chatPeer = String(res.locals.inquiryBuyer ? staff._id : inquiry.buyerId);
    res.locals.propertyStatus = property.status;
    res.locals.inquiryStatus = inquiry.status;
    next();
  } catch (e: any) {
    res
      .status(e instanceof OfferError ? e.status : 500)
      .json({ error: e.message });
  }
});
router.param("id", (_req, res, next, id) =>
  ["sent", "received"].includes(id) || isValidObjectId(id)
    ? next()
    : res.status(400).json({ error: "Invalid inquiry ID" }),
);

// Submit an offer or contact the assigned staff member
router.post("/", async (req: AuthRequest, res) => {
  try {
    const { propertyId, message, offerAmount, termsAccepted } = req.body;

    const property = await offerProperty(req.user!.id, propertyId, offerAmount, { termsAccepted });
    if (typeof message !== "string" || !message.trim() || message.length > 5000)
      return res
        .status(400)
        .json({ error: "Enter a message between 1 and 5000 characters" });

    const staff = await assignedStaff(property);
    if (offerAmount !== undefined) {
      const deal = await createOffer(
        req.user!.id,
        propertyId,
        offerAmount,
        message.trim(),
        req.body.requestKey,
      );
      const inquiry = await Inquiry.findOne({ dealId: deal._id });
      if (!inquiry)
        return res
          .status(409)
          .json({ error: "This request key belongs to a standalone offer" });
      return res.status(201).json(inquiry);
    }
    const inquiry = await notifyAfterCommit(action => mongoose.connection.transaction(action), async (session: mongoose.ClientSession, notify) => {
      const current = await Property.findById(property._id).session(session);
      if (!current || !isListingPublished(current) || String((await assignedStaff(current, session))._id) !== String(staff._id))
        throw new OfferError(409, "Property changed; refresh and retry");
      const trimmedText = message.trim();
      const now = new Date();
      const existing = await findReusableConversation(req.user!.id, staff._id, session);
      let target: any;
      if (existing) {
        target = await Inquiry.findOneAndUpdate(
          { _id: existing._id },
          {
            $set: { propertyId: current._id, buyerReadAt: now },
            $push: {
              messages: {
                _id: new Types.ObjectId(),
                senderId: new Types.ObjectId(req.user!.id),
                text: trimmedText,
                createdAt: now,
              },
            },
          },
          { session, returnDocument: "after" }
        );
      } else {
        const [created] = await Inquiry.create([{
          propertyId, buyerId: req.user!.id, staffId: staff._id,
          message: trimmedText, buyerReadAt: now,
        }], { session });
        target = created;
      }
      notify([{
        recipient: staff._id, messageCreatedAt: now, title: "New property inquiry", body: "Someone sent an inquiry about your property.",
        data: { kind: "inquiry", id: String(target._id), actorId: req.user!.id, eventType: "chat.inquiry.created" },
      }]);
      return target;
    });
    res.status(201).json(inquiry);
  } catch (err) {
    res
      .status(err instanceof OfferError ? err.status : 500)
      .json({
        error: err instanceof OfferError ? err.message : "Server error",
        ...(err instanceof OfferError && err.code ? { code: err.code } : {}),
      });
  }
});

const inboxPage = sharePending<{ items: any[]; nextCursor: string }>();

type ReadActor = Pick<AuthRequest, "user" | "account">;
export async function readInbox(req: ReadActor & { query: Record<string, unknown> }, route: string, party: string) {
  const sortField = req.query.sort === "activity" ? "updatedAt" : "createdAt";
  const sort = { [sortField]: -1, _id: -1 } as const;
  const { limit, filter } = pageInput(req.query, sortField);
  // Role and block state affect the fields and flags returned to this caller.
  const key = JSON.stringify([req.user!.id, req.user!.role, route, sortField,
    limit, req.query.cursor, req.account?.blockedUserIds]);
  return inboxPage(key, async () => {
    const actor = new Types.ObjectId(req.user!.id);
    const assigned = ["user", "agent", "malikse"].includes(req.user!.role) ? [] : await Property.find({
      $or: [{ assignedAdvisorId: actor }, { assignedVerifierId: actor }],
    }).distinct("_id");
    const boundToOtherVisitIds =
      assigned.length > 0 && req.user!.role !== "admin"
        ? await SiteVisit.find({
            inquiryId: { $ne: null },
            staffId: { $ne: null, $nin: [actor] },
          }).distinct("inquiryId")
        : [];
    const propertyMatch = assigned.length
      ? {
          propertyId: { $in: assigned },
          ...(boundToOtherVisitIds.length ? { _id: { $nin: boundToOtherVisitIds } } : {}),
        }
      : null;
    const staffMembership = propertyMatch
      ? { $or: [{ staffId: actor }, propertyMatch] }
      : { staffId: actor };
    const membership = {
      staffId: { $exists: true },
      ...(["user", "agent", "malikse"].includes(req.user!.role)
        ? party === "staffId" ? { staffId: actor } : { buyerId: actor }
        : party === "both"
          ? { $or: [{ buyerId: actor }, staffMembership] }
          : party === "staffId"
            ? staffMembership
            : { buyerId: actor }),
    };
    // The first six conversations are always read from the primary. The
    // boundary comes from the primary too, so a secondary never serves them.
    const splitReads = replicaReadPreference() === "secondary";
    const newest = splitReads ? await Inquiry.find(membership)
      .select(`_id ${sortField}`)
      .sort(sort)
      .limit(6)
      .lean() : [];
    const primaryIds = newest.map((row) => row._id);
    const pipeline = (match: object, count: number): PipelineStage[] => [
      { $match: match },
      { $sort: sort },
      { $limit: count },
      {
        $addFields: {
          unreadCount: {
            $let: {
              vars: {
                readAt: {
                  $ifNull: [
                    { $cond: [{ $eq: ["$buyerId", actor] }, "$buyerReadAt", "$staffReadAt"] },
                    new Date(0),
                  ]
                }
              },
              in: {
                $add: [
                  { $cond: [{ $and: [{ $eq: ["$staffId", actor] }, { $gt: ["$createdAt", "$$readAt"] }] }, 1, 0] },
                  {
                    $size: {
                      $filter: {
                        input: { $ifNull: ["$messages", []] },
                        as: "message",
                        cond: {
                          $and: [
                            { $ne: ["$$message.senderId", actor] },
                            { $gt: ["$$message.createdAt", "$$readAt"] },
                          ]
                        },
                      }
                    }
                  },
                ]
              },
            },
          },
        },
      },
      { $set: { unread: { $gt: ["$unreadCount", 0] }, messages: { $slice: [{ $ifNull: ["$messages", []] }, -1] } } },
    ];
    const primaryRows = await Inquiry.aggregate(
      pipeline(
        { $and: [membership, filter, ...(splitReads ? [{ _id: { $in: primaryIds } }] : [])] },
        limit + 1,
      ),
    ).option({ maxTimeMS: 5000 });
    let rows = primaryRows;
    if (newest.length === 6 && rows.length <= limit) {
      const boundary = newest[5];
      const older = {
        $or: [
          { [sortField]: { $lt: boundary[sortField] } },
          { [sortField]: boundary[sortField], _id: { $lt: boundary._id } },
        ],
      };
      const replicaRows = await Inquiry.aggregate(
        pipeline(
          { $and: [membership, filter, older] },
          limit + 1 - rows.length,
        ),
      )
        .read(replicaReadPreference())
        .option({ maxTimeMS: 5000 });
      rows = [...rows, ...replicaRows];
    }
    const nextCursor = rows.length > limit ? cursorFor(rows[limit - 1], sortField) : "";
    const items = rows.slice(0, limit);
    const isStaffCaller = ["advisor", "verifier", "admin"].includes(req.user!.role);
    const buyerFields = isStaffCaller
      ? "name mobile email isVerifiedIdentity kycStatus createdAt"
      : "name";
    const populate = (
      subset: any[],
      readPreference: "primary" | "secondary",
    ) =>
      Inquiry.populate(subset, [
        {
          path: "propertyId",
          select: "title price status location",
          options: { readPreference, lean: true },
        },
        { path: "buyerId", select: buyerFields, options: { readPreference, lean: true } },
        { path: "staffId", select: "name role", options: { readPreference, lean: true } },
        { path: "dealId", select: "status offerAmount counterAmount", options: { readPreference, lean: true } },
      ]);
    // Peer IDs are already present on the raw rows. Check block status
    // while loading the display fields for both parts of the page.
    const myBlocked = new Set((req.account?.blockedUserIds || []).map(String));
    const peerIds = Array.from(new Set(
      items
        .map((row: any) => {
          const bId = String(row.buyerId?._id || row.buyerId || "");
          const sId = String(row.staffId?._id || row.staffId || "");
          return bId === req.user!.id ? sId : bId;
        })
        .filter((id: string) => isValidObjectId(id)),
    ));
    const [blocked] = await Promise.all([
      peerIds.length
        ? User.find({ _id: { $in: peerIds }, blockedUsers: actor }).select("_id").lean().exec()
        : [],
      populate(items.slice(0, primaryRows.length), "primary"),
      populate(items.slice(primaryRows.length), replicaReadPreference()),
    ]);
    const blockingPeers = new Set(blocked.map(doc => String(doc._id)));
    const enriched = items.map((row: any) => {
      const bId = String(row.buyerId?._id || row.buyerId || "");
      const sId = String(row.staffId?._id || row.staffId || "");
      const peerId = bId === req.user!.id ? sId : bId;
      const blockedByMe = Boolean(peerId && myBlocked.has(peerId));
      const blockedByPeer = Boolean(peerId && blockingPeers.has(peerId));
      return { ...row, peerId: peerId || null, blockedByMe, blockedByPeer, isBlocked: blockedByMe || blockedByPeer };
    });
    return { items: enriched, nextCursor };
  });
}

// Lists include one preview message; full history is fetched only for an open chat.
for (const [route, party, other] of [
  ["/", "both", "both"],
  ["/sent", "buyerId", "staffId"],
  ["/received", "staffId", "buyerId"],
]) {
  router.get(route, async (req: AuthRequest, res) => {
    try {
      const page = await readInbox(req, route, party);
      res.setHeader("X-Next-Cursor", page.nextCursor);
      res.json(page.items);
    } catch {
      res.status(500).json({ error: "Could not load conversations" });
    }
  });
}

const inquiryDetail = sharePending<any>();

export async function readInquiry(req: ReadActor, id: string, expectedPeer: string) {
  const isStaffCaller = ["advisor", "verifier", "admin"].includes(req.user!.role);
  const buyerFields = isStaffCaller
    ? "name mobile email isVerifiedIdentity kycStatus createdAt"
    : "name";
  const detailKey = JSON.stringify([id, req.user!.id, req.user!.role]);
  // The assignment guard has already resolved the current peer.
  const [inquiry, peerBlock] = await Promise.all([
    inquiryDetail(detailKey, () =>
      Inquiry.findOne({
        _id: id,
        $or: [{ buyerId: req.user!.id }, { staffId: req.user!.id }],
      })
        .select({ messages: { $slice: -1 } })
        .populate([
          { path: "propertyId", select: "title price status location" },
          { path: "buyerId", select: buyerFields },
          { path: "staffId", select: "name" },
          { path: "dealId", select: "status offerAmount counterAmount" },
        ])
        .lean().exec()
    ),
    User.exists({ _id: expectedPeer, blockedUsers: req.user!.id }),
  ]);
  if (!inquiry) return null;
  const bId = String((inquiry.buyerId as any)?._id || inquiry.buyerId || "");
  const sId = String((inquiry.staffId as any)?._id || inquiry.staffId || "");
  const peerId = bId === req.user!.id ? sId : bId;
  const blockedByMe = Boolean(peerId && (req.account?.blockedUserIds || []).includes(peerId));
  const blockedByPeer = peerId === expectedPeer ? Boolean(peerBlock) : peerId && isValidObjectId(peerId)
    ? Boolean(await User.exists({ _id: peerId, blockedUsers: req.user!.id }))
    : false;
  return { ...inquiry, peerId: peerId || null, blockedByMe, blockedByPeer, isBlocked: blockedByMe || blockedByPeer };
}

router.get("/:id", async (req: AuthRequest, res) => {
  try {
    const value = await readInquiry(req, req.params.id, res.locals.chatPeer);
    if (!value) return res.status(404).json({ error: "Inquiry not found" });
    res.json(value);
  } catch {
    res.status(500).json({ error: "Could not load inquiry" });
  }
});

// Reply/update inquiry status (Seller view)
router.put("/:id/status", async (req: AuthRequest, res) => {
  try {
    const { status } = req.body;
    if (!["pending", "accepted", "rejected", "countered"].includes(status)) {
      return res.status(400).json({ error: "Invalid status" });
    }

    const existing = await Inquiry.findOne({
      _id: req.params.id,
      staffId: req.user?.id,
    });
    if (!existing)
      return res.status(403).json({ error: "Only assigned staff can respond" });
    if (existing.dealId)
      await changeDeal(String(existing.dealId), req.user!, {
        status,
        counterAmount: req.body.counterAmount,
      });
    else if (status !== "pending")
      return res
        .status(400)
        .json({
          error: "Submit a structured offer before changing negotiation status",
        });
    const inquiry = await Inquiry.findOneAndUpdate(
      { _id: req.params.id, staffId: req.user?.id },
      { $set: { status } },
      { returnDocument: "after" },
    )
      .select({ messages: { $slice: -1 } })
      .lean();

    if (!inquiry)
      return res
        .status(404)
        .json({ error: "Inquiry not found or unauthorized" });
    res.json(inquiry);
    createNotification(
      inquiry.buyerId.toString(),
      "Inquiry update",
      `Your inquiry was ${status}.`,
      { kind: "inquiry", id: inquiry._id.toString() },
    );
  } catch (err) {
    res
      .status(err instanceof OfferError ? err.status : 500)
      .json({
        error: err instanceof OfferError ? err.message : "Server error",
        ...(err instanceof OfferError && err.code ? { code: err.code } : {}),
      });
  }
});

router.post("/:id/close-deal", async (req: AuthRequest, res) => {
  try {
    const deal = await closeInquiryDeal(req.params.id, req.user!, req.body?.amount);
    const isStaffCaller = ["advisor", "verifier", "admin"].includes(req.user!.role);
    const buyerFields = isStaffCaller
      ? "name mobile email isVerifiedIdentity kycStatus createdAt"
      : "name";
    const inquiry = await Inquiry.findById(req.params.id)
      .select({ messages: { $slice: -1 } })
      .populate([
        { path: "propertyId", select: "title price status location" },
        { path: "buyerId", select: buyerFields },
        { path: "staffId", select: "name" },
        { path: "dealId", select: "status offerAmount counterAmount" },
      ])
      .lean();
    const dto: any = deal.toObject();
    if (req.user!.role !== "admin") delete dto.ownerId;
    res.json({ deal: dto, inquiry });
  } catch (err) {
    const message = err instanceof OfferError ? err.message : "Could not close the deal. Please retry";
    res.status(err instanceof OfferError ? err.status : 500).json({ message, error: message });
  }
});

router.use(messaging);

export default router;
