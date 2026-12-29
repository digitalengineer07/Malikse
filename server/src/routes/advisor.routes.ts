import { notifyAfterCommit, sendNotifications } from "../services/transientNotifications";
import { buildNewListingAlert } from "../services/listingBroadcast";
import { enabledOwnerStages } from "../services/marketplace";
import { readAggregatePage, listFields } from "../services/pagination";
import { Router } from "express";
import mongoose, { isValidObjectId, Types } from "mongoose";
import { Property } from "../models/Property.model";
import { User } from "../models/User.model";
import { authGuard, roleGuard } from "../middleware/auth.middleware";
import { availableStaff, hasActiveReviewClaim, historyEvent, maskPropertyLocationsForAdvisor, transition } from "../services/propertyWorkflow";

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
    const unassignedFilter = advisor
      ? { assignedAdvisorId: null, assignedVerifierId: null, status: pending, requestedAdvisorId: req.user.id }
      : {
          $or: [
            { status: "advisor_verified", assignedVerifierId: null },
            { assignedAdvisorId: null, assignedVerifierId: null, status: pending, requestedAdvisorId: { $in: [null, ""] } },
          ],
        };
    const rows = await readAggregatePage(Property, [
      { $match: { ...statusFilter, listingSource: { $nin: ["agent", "malikse"] }, $or: [{ [field]: new Types.ObjectId(req.user.id) }, unassignedFilter] } },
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
    const claimFilter: Record<string, unknown> = advisor
      ? {
          _id: req.params.propertyId,
          listingSource: { $nin: ["agent", "malikse"] },
          status: "pending",
          $or: [
            { assignedAdvisorId: null, assignedVerifierId: null, requestedAdvisorId: req.user.id },
            { assignedAdvisorId: req.user.id },
          ],
        }
      : {
          _id: req.params.propertyId,
          listingSource: { $nin: ["agent", "malikse"] },
          $or: [
            { status: "advisor_verified", assignedVerifierId: null },
            { status: "advisor_verified", assignedVerifierId: req.user.id },
            { status: "pending", assignedAdvisorId: null, assignedVerifierId: null, requestedAdvisorId: { $in: [null, ""] } },
            { status: "pending", assignedAdvisorId: null, assignedVerifierId: req.user.id },
          ],
        };
    const existing = await Property.findOne(claimFilter).select("status __v verificationHistory assignedAdvisorId assignedVerifierId");
    if (!existing) return res.status(409).json({ message: "This property was assigned or has moved to another stage. Refresh the queue" });
    const wasAlreadyAssignedToMe = String((existing as any)[field] || "") === req.user.id;
    if (
      wasAlreadyAssignedToMe &&
      hasActiveReviewClaim(existing as any, {
        role: advisor ? "advisor" : "verifier",
        status: existing.status,
      })
    ) {
      return res.status(409).json({ message: "This property has already been claimed for review" });
    }
    const status = existing.status || (advisor ? "pending" : "advisor_verified");
    const property = await Property.findOneAndUpdate(
      { ...claimFilter, __v: existing.__v },
      { $set: { [field]: req.user.id }, $inc: { __v: 1 }, $push: { verificationHistory: historyEvent(req.user, status, status, "claimed") } },
      { returnDocument: "after" }
    );
    if (!property) return res.status(409).json({ message: "This property was assigned or has moved to another stage. Refresh the queue" });

    // Notify seller only when first assigned/claimed (avoid duplicate ping if already auto-assigned)
    if (!wasAlreadyAssignedToMe) {
      try {
        const propertyTitle = Array.from(property.title || "Your Property").slice(0, 100).join("");
        const staffUser = await User.findById(req.user.id).select("name advisorCode").lean();
        const staffLabel = advisor && staffUser?.advisorCode
          ? `Advisor ${staffUser.name || ""} (${staffUser.advisorCode})`.trim()
          : (advisor ? "an Advisor" : (staffUser?.name ? `Verifier ${staffUser.name}`.trim() : "a Verifier"));
        void sendNotifications([
          {
            recipient: property.ownerId,
            title: advisor ? "Advisor Assigned to Your Property" : "Verifier Assigned to Your Property",
            body: advisor
              ? `Your listing "${propertyTitle}" is being verified by ${staffLabel}.`
              : `Your listing "${propertyTitle}" is under final document verification by ${staffLabel}.`,
            data: { kind: "listings", id: property._id.toString() },
          },
        ]).catch(() => {});
      } catch {}
    }

    res.json(property);
  } catch (error: any) { res.status(400).json({ message: error.message }); }
});

router.post("/:propertyId/report", async (req: any, res) => {
  try {
    const advisor = req.user.role === "advisor";
    const field = advisor ? "assignedAdvisorId" : "assignedVerifierId";
    const property = await Property.findById(req.params.propertyId);
    if (!property) return res.status(404).json({ message: "Property not found" });
    if (property.listingSource === "agent" || property.listingSource === "malikse") {
      return res.status(409).json({ message: "Direct listings do not require verification reports" });
    }
    if (property[field]?.toString() !== req.user.id) return res.status(403).json({ message: "Not assigned to this property" });
    // Two-stage review: Advisors review "pending" and forward approved listings to
    // "advisor_verified"; Verifiers complete final document review on "advisor_verified"
    // (or on "pending" only when no Advisor was assigned during submission fallback).
    const stageReady = advisor
      ? property.status === "pending"
      : property.status === "advisor_verified" || (property.status === "pending" && !property.assignedAdvisorId);
    if (!stageReady) return res.status(409).json({ message: "This review stage has already finished or is not ready" });
    const { decision, notes, signature, checklist, gpsCheckIn } = req.body;
    if (!["approve", "correction", "reject"].includes(decision)) return res.status(400).json({ message: "Choose approve, correction or reject" });
    if (typeof notes !== "string" || notes.trim().length < 5 || notes.length > 5000 || typeof signature !== "string" || signature.trim().length < 2 || signature.length > 200) return res.status(400).json({ message: "Add report notes/reason and your name as a signature" });
    const keys = ["ownership", "location", "boundaries", "area", "disclosures", "documentsReviewed"];
    if (decision === "approve" && keys.some(key => checklist?.[key] !== true)) return res.status(400).json({ message: "Complete all review checks before approval (documents are optional, review any that are available)" });
    if (gpsCheckIn && (!Number.isFinite(gpsCheckIn.lat) || Math.abs(gpsCheckIn.lat) > 90 || !Number.isFinite(gpsCheckIn.lng) || Math.abs(gpsCheckIn.lng) > 180)) return res.status(400).json({ message: "Invalid site check-in coordinates" });
    const report = { actorId: req.user.id, role: req.user.role, decision, notes: notes.trim(), signature: signature.trim(), checklist: Object.fromEntries(keys.map(key => [key, checklist?.[key] === true])), gpsCheckIn: gpsCheckIn ? { lat: gpsCheckIn.lat, lng: gpsCheckIn.lng, timestamp: new Date() } : undefined, submittedAt: new Date() };
    const status = decision === "approve"
      ? (advisor ? "advisor_verified" : "verified")
      : decision === "correction" ? "correction_required" : "rejected";
    const nextVerifierId = advisor && decision === "approve"
      ? await availableStaff("verifier", property.assignedVerifierId)
      : undefined;
    const changes: any = {
      status,
      [advisor ? "advisorReview" : "verifierReview"]: report,
      rejectionReason: decision === "approve" ? "" : notes.trim(),
      "badges.fullyVerified": status === "verified",
    };
    if (advisor && decision === "approve") {
      changes.assignedVerifierId = nextVerifierId || null;
      changes["badges.siteVisited"] = Boolean(property.badges?.siteVisited || gpsCheckIn);
      changes["badges.documentsChecked"] = false;
    } else if (!advisor && decision === "approve") {
      changes.firstPublishedAt = property.firstPublishedAt || new Date();
      changes["badges.documentsChecked"] = property.documents.length > 0 && checklist.documentsReviewed === true;
      changes["badges.siteVisited"] = Boolean(property.badges?.siteVisited || property.advisorReview?.gpsCheckIn || gpsCheckIn);
    }
    const id = String(property._id);
    const session = await mongoose.startSession();
    let updated;
    try {
      updated = await notifyAfterCommit(action => session.withTransaction(action), async (_session, notify) => {
        const result = await transition(
          property,
          changes,
          historyEvent(
            req.user,
            property.status,
            status,
            decision,
            { report, ...(nextVerifierId ? { assignedVerifierId: nextVerifierId } : {}) }
          ),
          session
        );
        if (!result) return null;
        const name = Array.from(property.title || "Your property").slice(0, 140).join("");
        if (status === "advisor_verified") {
          notify([
            {
              recipient: property.ownerId,
              title: "Advisor verification complete",
              body: nextVerifierId
                ? `${name} passed advisor review and has been forwarded to a Verifier for final document verification.`
                : `${name} passed advisor review and is awaiting a Verifier for final document verification.`,
              data: { kind: "listings", id },
            },
            ...(nextVerifierId ? [{
              recipient: nextVerifierId as Types.ObjectId,
              title: "Property ready for document verification",
              body: `${name} passed advisor review and is assigned to you for final document verification.`,
              data: { kind: "property", id },
            }] : []),
          ]);
        } else {
          const title = status === "verified" ? "Property verified" : status === "rejected" ? "Property review declined" : "Updates needed on your property";
          notify([{
            recipient: property.ownerId, title,
            body: status === "verified" ? `${name} is verified and published.` : `Review the latest feedback for ${name} in My Properties.`,
            data: { kind: status === "verified" ? "property" : "listings", id },
          }, ...(status === "verified" && !property.firstPublishedAt ? [{
            recipient: property.ownerId,
            ...buildNewListingAlert(result || property),
            data: { kind: "property", id },
            listingBroadcast: true,
          }] : [])]);
        }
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
