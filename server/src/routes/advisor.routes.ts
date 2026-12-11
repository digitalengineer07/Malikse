import { notifyAfterCommit, sendNotifications } from "../services/transientNotifications";
import { enabledOwnerStages } from "../services/marketplace";
import { readAggregatePage, listFields } from "../services/pagination";
import { Router } from "express";
import mongoose, { isValidObjectId, Types } from "mongoose";
import { Property } from "../models/Property.model";
import { User } from "../models/User.model";
import { authGuard, roleGuard } from "../middleware/auth.middleware";
import { availableStaff, historyEvent, maskPropertyLocationsForAdvisor, transition } from "../services/propertyWorkflow";

const router = Router();
router.use(authGuard, roleGuard("advisor", "verifier"));
router.param("propertyId", (_req, res, next, id) => isValidObjectId(id) ? next() : res.status(400).json({ message: "Invalid property ID" }));

router.get("/my-tasks", async (req: any, res) => {
  try {
    const advisor = req.user.role === "advisor";
    const field = advisor ? "assignedAdvisorId" : "assignedVerifierId";
    const pending = "pending";

    const status = advisor ? req.query.status : undefined;
    if (status !== undefined && !["pending", "correction_required", "verified", "rejected", "sold"].includes(status)) {
      return res.status(400).json({ message: "Invalid review status" });
    }
    const statusFilter = status === "pending" ? { status: { $in: ["pending", "advisor_verified"] } } :
      status ? { status } : {};
    const fields = advisor ? `${listFields} sellerName streetAddress` : listFields;

    // Join only owners of matching queue items; never materialize all suspended IDs.
    const rows = await readAggregatePage(Property, [
      { $match: { ...statusFilter, $or: [{ [field]: new Types.ObjectId(req.user.id) }, { assignedAdvisorId: null, assignedVerifierId: null, status: pending, ...(advisor ? { requestedAdvisorId: req.user.id } : { requestedAdvisorId: { $in: [null, ""] } }) }] } },
      ...enabledOwnerStages(advisor ? "name" : false),
      { $project: Object.fromEntries(fields.split(" ").map(field => [field, 1])) },
    ], req, res);
    for (const row of rows) if (!row[field]) {
      for (const key of Object.keys(row)) if (!["_id", "title", "type", "location", "status", "totalArea", "price", "createdAt"].includes(key)) delete row[key];
    }
    const result = advisor ? await maskPropertyLocationsForAdvisor(rows, req.user) : rows;
    res.json(result);
  } catch (error: any) { res.status(500).json({ message: "An unexpected server error occurred" }); }
});

router.post("/:propertyId/claim", async (req: any, res) => {
  try {
    const advisor = req.user.role === "advisor";
    const field = advisor ? "assignedAdvisorId" : "assignedVerifierId";
    const status = "pending";
    const property = await Property.findOneAndUpdate({ _id: req.params.propertyId, status, assignedAdvisorId: null, assignedVerifierId: null, ...(advisor ? { requestedAdvisorId: req.user.id } : { requestedAdvisorId: { $in: [null, ""] } }) }, { $set: { [field]: req.user.id }, $inc: { __v: 1 }, $push: { verificationHistory: historyEvent(req.user, status, status, "claimed") } }, { returnDocument: "after" });
    if (!property) return res.status(409).json({ message: "This property was assigned or has moved to another stage. Refresh the queue" });

    // Notify seller that their property has been assigned/claimed by staff
    try {
      const propertyTitle = Array.from(property.title || "Your Property").slice(0, 100).join("");
      const advisorUser = await User.findById(req.user.id).select("name advisorCode").lean();
      const staffLabel = advisorUser?.advisorCode
        ? `Advisor ${advisorUser.name || ""} (${advisorUser.advisorCode})`.trim()
        : (advisor ? "an Advisor" : "a Verifier");
      void sendNotifications([
        {
          recipient: property.ownerId,
          title: "Advisor Assigned to Your Property",
          body: `Your listing "${propertyTitle}" is being verified by ${staffLabel}.`,
          data: { kind: "listings", id: property._id.toString() },
        },
      ]).catch(() => {});
    } catch {}

    res.json(property);
  } catch (error: any) { res.status(400).json({ message: error.message }); }
});

router.post("/:propertyId/report", async (req: any, res) => {
  try {
    const advisor = req.user.role === "advisor";
    const field = advisor ? "assignedAdvisorId" : "assignedVerifierId";
    const expected = "pending";
    const property = await Property.findById(req.params.propertyId);
    if (!property) return res.status(404).json({ message: "Property not found" });
    if (property[field]?.toString() !== req.user.id) return res.status(403).json({ message: "Not assigned to this property" });
    if (property.status !== expected) return res.status(409).json({ message: "This review stage has already finished or is not ready" });
    const { decision, notes, signature, checklist, gpsCheckIn } = req.body;
    if (!["approve", "correction", "reject"].includes(decision)) return res.status(400).json({ message: "Choose approve, correction or reject" });
    if (typeof notes !== "string" || notes.trim().length < 5 || notes.length > 5000 || typeof signature !== "string" || signature.trim().length < 2 || signature.length > 200) return res.status(400).json({ message: "Add report notes/reason and your name as a signature" });
    const keys = ["ownership", "location", "boundaries", "area", "disclosures", "documentsReviewed"];
    if (decision === "approve" && keys.some(key => checklist?.[key] !== true)) return res.status(400).json({ message: "Complete all review checks before approval (documents are optional, review any that are available)" });
    if (gpsCheckIn && (!Number.isFinite(gpsCheckIn.lat) || Math.abs(gpsCheckIn.lat) > 90 || !Number.isFinite(gpsCheckIn.lng) || Math.abs(gpsCheckIn.lng) > 180)) return res.status(400).json({ message: "Invalid site check-in coordinates" });
    const report = { actorId: req.user.id, role: req.user.role, decision, notes: notes.trim(), signature: signature.trim(), checklist: Object.fromEntries(keys.map(key => [key, checklist?.[key] === true])), gpsCheckIn: gpsCheckIn ? { lat: gpsCheckIn.lat, lng: gpsCheckIn.lng, timestamp: new Date() } : undefined, submittedAt: new Date() };
    const status = decision === "approve" ? "verified" : decision === "correction" ? "correction_required" : "rejected";
    const changes: any = { status, [advisor ? "advisorReview" : "verifierReview"]: report, rejectionReason: decision === "approve" ? "" : notes.trim(), "badges.fullyVerified": status === "verified" };
    if (decision === "approve") {
      changes.firstPublishedAt = property.firstPublishedAt || new Date();
      changes["badges.documentsChecked"] = property.documents.length > 0 && checklist.documentsReviewed === true;
      changes["badges.siteVisited"] = !!gpsCheckIn;
    }
    const id = String(property._id);
    const session = await mongoose.startSession();
    let updated;
    try {
      updated = await notifyAfterCommit(action => session.withTransaction(action), async (_session, notify) => {
        const result = await transition(property, changes, historyEvent(req.user, property.status, status, decision, { report }), session);
        if (!result) return null;
        const name = Array.from(property.title || "Your property").slice(0, 140).join("");
        const title = status === "verified" ? "Property verified" : status === "rejected" ? "Property review declined" : "Updates needed on your property";
        notify([{
          recipient: property.ownerId, title,
          body: status === "verified" ? `${name} is verified and published.` : `Review the latest feedback for ${name} in My Properties.`,
          data: { kind: status === "verified" ? "property" : "listings", id },
        }, ...(status === "verified" && !property.firstPublishedAt ? [{
          recipient: property.ownerId, title: property.type === "land" ? "New plot listed" : "New property listed",
          body: name, data: { kind: "property", id }, listingBroadcast: true,
        }] : [])]);
        return result;
      });
    } finally {
      await session.endSession();
    }
    if (!updated) return res.status(409).json({ message: "Another update was saved. Reload this property" });
    res.json(updated);
  } catch (error: any) { res.status(400).json({ message: error.message }); }
});
export default router;
