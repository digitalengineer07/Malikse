import { notifyAfterCommit } from "../services/transientNotifications";
import { User } from "../models/User.model";
import { createHash } from "node:crypto";
import { rateLimit } from "express-rate-limit";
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
} from "../services/marketplace";
import mongoose, { isValidObjectId, Types, PipelineStage } from "mongoose";
import { pageInput, cursorFor } from "../services/pagination";
import { replicaReadPreference } from "../services/readReplica";
import { createNotification } from "../services/notificationMessage";

import { Property } from "../models/Property.model";
import { createOffer, changeDeal, closeInquiryDeal } from "../services/dealWorkflow";
const router = express.Router();
router.use(authGuard);
const chatReadLimit = rateLimit({
  windowMs: 60_000, limit: 180,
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
// Old owner conversations remain archived; never reinterpret their participants.
router.use("/:id", async (req: any, res, next) => {
  try {
    if (["sent", "received"].includes(req.params.id)) return next();
    if (!isValidObjectId(req.params.id))
      return res.status(400).json({ error: "Invalid inquiry ID" });
    // Message sends authorize against the same snapshot that they update.
    if (req.method === "POST" && /^\/message\/?$/i.test(req.path)) return next();
    const inquiry = await Inquiry.findOne({
      _id: req.params.id,
      staffId: { $exists: true },
    }).select("buyerId staffId propertyId status").lean();
    if (!inquiry)
      return res.status(404).json({ error: "Conversation not found" });
    const property = await Property.findById(inquiry.propertyId)
      .select("status assignedAdvisorId assignedVerifierId").lean();
    if (!property) return res.status(404).json({ error: "Property not found" });
    const staff = await assignedStaff(property);
    if (![String(inquiry.buyerId), String(staff._id)].includes(req.user.id))
      return res.status(403).json({ error: "Not a conversation participant" });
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
    if (String(inquiry.staffId) !== String(staff._id))
      await Inquiry.updateOne(
        { _id: inquiry._id },
        { $set: { staffId: staff._id }, $unset: { staffReadAt: 1 } },
      );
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
      if (!current || current.status !== "verified" || String((await assignedStaff(current, session))._id) !== String(staff._id))
        throw new OfferError(409, "Property changed; refresh and retry");
      const [created] = await Inquiry.create([{
        propertyId, buyerId: req.user!.id, staffId: staff._id,
        message: message.trim(), buyerReadAt: new Date(),
      }], { session });
      notify([{
        recipient: staff._id, messageCreatedAt: created.createdAt, title: "New property inquiry", body: "Someone sent an inquiry about your property.",
        data: { kind: "inquiry", id: String(created._id), actorId: req.user!.id, eventType: "chat.inquiry.created" },
      }]);
      return created;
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

// Lists include one preview message; full history is fetched only for an open chat.
for (const [route, party, other] of [
  ["/", "both", "both"],
  ["/sent", "buyerId", "staffId"],
  ["/received", "staffId", "buyerId"],
]) {
  router.get(route, async (req: AuthRequest, res) => {
    try {
      const sortField = req.query.sort === "activity" ? "updatedAt" : "createdAt";
      const sort = { [sortField]: -1, _id: -1 } as const;
      const { limit, filter } = pageInput(req.query, sortField);
      const actor = new Types.ObjectId(req.user!.id);
      const assigned = req.user!.role === "user" ? [] : await Property.find({
        $or: [{ assignedAdvisorId: actor }, { assignedVerifierId: actor }],
      }).distinct("_id");
      const staffMembership = { propertyId: { $in: assigned } };
      const membership = {
        staffId: { $exists: true },
        ...(req.user!.role === "user"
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
      res.setHeader(
        "X-Next-Cursor",
        rows.length > limit ? cursorFor(rows[limit - 1], sortField) : "",
      );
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
            options: { readPreference },
          },
          { path: "buyerId", select: buyerFields, options: { readPreference } },
          { path: "staffId", select: "name role", options: { readPreference } },
          { path: "dealId", select: "status offerAmount counterAmount", options: { readPreference } },
        ]);
      await populate(
        items.slice(0, Math.min(primaryRows.length, limit)),
        "primary",
      );
      await populate(items.slice(primaryRows.length), replicaReadPreference());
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
      const blockingPeers = peerIds.length
        ? new Set(
            (await User.find({ _id: { $in: peerIds }, blockedUsers: actor }).select("_id").lean())
              .map((doc: any) => String(doc._id)),
          )
        : new Set<string>();
      const enriched = items.map((row: any) => {
        const bId = String(row.buyerId?._id || row.buyerId || "");
        const sId = String(row.staffId?._id || row.staffId || "");
        const peerId = bId === req.user!.id ? sId : bId;
        const blockedByMe = Boolean(peerId && myBlocked.has(peerId));
        const blockedByPeer = Boolean(peerId && blockingPeers.has(peerId));
        return { ...row, peerId: peerId || null, blockedByMe, blockedByPeer, isBlocked: blockedByMe || blockedByPeer };
      });
      res.json(enriched);
    } catch {
      res.status(500).json({ error: "Could not load conversations" });
    }
  });
}

router.get("/:id", async (req: AuthRequest, res) => {
  try {
    console.log(`[SERVER INQUIRY] GET /inquiries/${req.params.id} | User: ${req.user!.id}`);
    const isStaffCaller = ["advisor", "verifier", "admin"].includes(req.user!.role);
    const buyerFields = isStaffCaller
      ? "name mobile email isVerifiedIdentity kycStatus createdAt"
      : "name";
    const inquiry = await Inquiry.findOne({
      _id: req.params.id,
      $or: [{ buyerId: req.user!.id }, { staffId: req.user!.id }],
    })
      .select({ messages: { $slice: -1 } })
      .populate([
        { path: "propertyId", select: "title price status location" },
        { path: "buyerId", select: buyerFields },
        { path: "staffId", select: "name" },
        { path: "dealId", select: "status offerAmount counterAmount" },
      ])
      .lean();
    if (!inquiry) return res.status(404).json({ error: "Inquiry not found" });
    const bId = String((inquiry.buyerId as any)?._id || inquiry.buyerId || "");
    const sId = String((inquiry.staffId as any)?._id || inquiry.staffId || "");
    const peerId = bId === req.user!.id ? sId : bId;
    const blockedByMe = Boolean(peerId && (req.account?.blockedUserIds || []).includes(peerId));
    const blockedByPeer = peerId && isValidObjectId(peerId)
      ? Boolean(await User.exists({ _id: peerId, blockedUsers: req.user!.id }))
      : false;
    res.json({ ...inquiry, peerId: peerId || null, blockedByMe, blockedByPeer, isBlocked: blockedByMe || blockedByPeer });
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
      { new: true },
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
