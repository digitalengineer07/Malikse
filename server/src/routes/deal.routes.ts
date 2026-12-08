import { User } from "../models/User.model";
import { readPage } from "../services/pagination";
import { Router } from "express";
import { isValidObjectId, Types } from "mongoose";
import { Deal } from "../models/Deal.model";
import { Property } from "../models/Property.model";
import { publicFields } from "../services/propertyWorkflow";
import { OfferError } from "../services/marketplace";
import { createOffer, changeDeal } from "../services/dealWorkflow";
import { authGuard, roleGuard } from "../middleware/auth.middleware";
const router = Router();
router.use(authGuard);
router.param("id", (_req, res, next, id) =>
  isValidObjectId(id)
    ? next()
    : res.status(400).json({ message: "Invalid deal ID" }),
);
const failure = (res: any, error: any) =>
  res
    .status(error instanceof OfferError ? error.status : 500)
    .json({
      message:
        error instanceof OfferError
          ? error.message
          : "Could not update the deal. Please retry",
      ...(error instanceof OfferError && error.code ? { code: error.code } : {}),
    });
router.get("/", async (req: any, res) => {
  try {
    const assigned = ["admin", "user"].includes(req.user.role) ? [] : await Property.find({
      $or: [
        { assignedAdvisorId: req.user.id },
        { assignedVerifierId: req.user.id },
      ],
    }).distinct("_id");
    const filter =
      req.user.role === "admin"
        ? {}
        : req.user.role === "user"
          ? { buyerId: req.user.id }
          : { $or: [{ buyerId: req.user.id }, { propertyId: { $in: assigned } }] };
    res.json(
      await readPage(Deal.find(filter)
        .select("-ownerId")
        .sort({ createdAt: -1 })
        .populate({ path: "propertyId", select: publicFields }), req, res),
    );
  } catch (e) {
    failure(res, e);
  }
});
router.post("/:propertyId/offer", roleGuard("user"), async (req: any, res) => {
  try {
    const deal = await createOffer(
      req.user.id,
      req.params.propertyId,
      req.body.amount,
      undefined, req.body.requestKey, { termsAccepted: req.body?.termsAccepted },
    );
    const dto = deal.toObject();
    delete dto.ownerId;
    res.status(201).json(dto);
  } catch (e) {
    failure(res, e);
  }
});
const propertyDetailFields = Object.fromEntries(
  [...publicFields.split(" "), "assignedAdvisorId", "assignedVerifierId"].map(field => [field, 1]),
);

export async function readDeal(id: string, actor: { id: string; role: string }) {
  // Join by indexed IDs in a single round trip. Keep the original buyer ID
  // for the participant check even when the buyer profile is unavailable.
  const [row] = await Deal.aggregate([
    { $match: { _id: new Types.ObjectId(id) } },
    { $lookup: {
        from: Property.collection.name, localField: "propertyId", foreignField: "_id",
        pipeline: [{ $project: propertyDetailFields }], as: "properties",
      } },
    { $lookup: {
        from: User.collection.name, localField: "buyerId", foreignField: "_id",
        pipeline: [{ $project: { name: 1 } }], as: "buyers",
      } },
    // Resolve the active assignee in the same database command as the deal.
    { $lookup: {
      from: User.collection.name,
      let: {
        verifier: { $arrayElemAt: ["$properties.assignedVerifierId", 0] },
        advisor: { $arrayElemAt: ["$properties.assignedAdvisorId", 0] },
      },
      pipeline: [
        { $match: {
          isActive: { $ne: false },
          isSuspended: { $ne: true },
          $expr: { $and: [
            { $eq: ["$_id", { $ifNull: ["$$verifier", "$$advisor"] }] },
            { $eq: ["$role", { $cond: ["$$verifier", "verifier", "advisor"] }] },
          ] },
        } },
        { $project: { name: 1, role: 1 } },
      ],
      as: "assignees",
    } },
  ]);
  if (!row) throw new OfferError(404, "Deal not found");
  const { properties, buyers, assignees, ...deal } = row;
  const property = properties[0];
  const buyer = buyers[0] ?? null;
  if (!property)
    throw new OfferError(404, "Property not found");
  const staff = assignees[0];
  if (!staff) throw new OfferError(409, "Assigned staff is unavailable. Please try again after reassignment");
  if (
    ![String(deal.buyerId), String(staff._id)].includes(actor.id) &&
    actor.role !== "admin"
  )
    throw new OfferError(403, "Unauthorized");
  const dto: any = { ...deal, buyerId: buyer };
  // Assignment IDs are used above for authorization and stay private.
  const { assignedAdvisorId, assignedVerifierId, ...publicProperty } = property;
  dto.propertyId = publicProperty;
  if (actor.role !== "admin") delete dto.ownerId;
  dto.staffId = { _id: staff._id, name: staff.name, role: staff.role };
  return dto;
}

router.get("/:id", async (req: any, res) => {
  try {
    res.json(await readDeal(req.params.id, req.user));
  } catch (e) {
    failure(res, e);
  }
});
router.patch("/:id/status", async (req: any, res) => {
  try {
    const deal = await changeDeal(req.params.id, req.user, req.body);
    const dto = deal.toObject();
    if (req.user.role !== "admin") delete dto.ownerId;
    res.json(dto);
  } catch (e) {
    failure(res, e);
  }
});
export default router;
