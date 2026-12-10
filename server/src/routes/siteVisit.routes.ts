import { Response, Router } from "express";
import { Types } from "mongoose";
import { authGuard } from "../middleware/auth.middleware";
import { Property } from "../models/Property.model";
import SiteVisit from "../models/SiteVisit.model";
import { readPage } from "../services/pagination";
import {
  SiteVisitError,
  cancelSiteVisit,
  checkInSiteVisit,
  completeSiteVisit,
  confirmSiteVisit,
  createSiteVisit,
  getVisitAvailability,
  readSiteVisit,
  rescheduleSiteVisit,
} from "../services/siteVisitWorkflow";
import { OfferError } from "../services/marketplace";

const router = Router();
router.use(authGuard);

function failure(res: Response, error: unknown) {
  if (error instanceof SiteVisitError) {
    return res
      .status(error.status)
      .json({ message: error.message, ...(error.code ? { code: error.code } : {}) });
  }
  if (error instanceof OfferError) {
    return res.status(error.status).json({ message: error.message });
  }
  const message =
    error instanceof Error ? error.message : "Failed to process site visit request";
  return res.status(500).json({ message });
}

// Get availability slots (06:00 AM - 06:00 PM IST) for a verified property
router.get("/availability/:propertyId", async (req: any, res) => {
  try {
    const date = typeof req.query.date === "string" ? req.query.date : undefined;
    const availability = await getVisitAvailability(
      req.params.propertyId,
      date,
      req.user.id
    );
    return res.json(availability);
  } catch (e) {
    return failure(res, e);
  }
});

// List site visits visible to the authenticated user (buyer, assigned staff, owner, or admin)
router.get("/", async (req: any, res) => {
  try {
    const { id, role } = req.user;
    let scopeFilter: Record<string, any>;

    if (role === "admin") {
      scopeFilter = {};
    } else if (role === "advisor" || role === "verifier") {
      const roleKey =
        role === "verifier" ? "assignedVerifierId" : "assignedAdvisorId";
      const assignedIds = await Property.find({ [roleKey]: id }).distinct("_id");
      const actorObj = new Types.ObjectId(id);
      scopeFilter = {
        $or: [{ staffId: actorObj }, { propertyId: { $in: assignedIds } }],
      };
    } else {
      const actorObj = new Types.ObjectId(id);
      const ownedIds = await Property.find({
        $or: [{ ownerId: actorObj }, { jointOwnerIds: actorObj }],
      }).distinct("_id");
      scopeFilter = ownedIds.length
        ? { $or: [{ buyerId: actorObj }, { propertyId: { $in: ownedIds } }] }
        : { buyerId: actorObj };
    }

    const filter: any = { ...scopeFilter };
    if (typeof req.query.status === "string" && req.query.status.trim()) {
      filter.status = req.query.status.trim();
    }
    if (
      typeof req.query.propertyId === "string" &&
      Types.ObjectId.isValid(req.query.propertyId)
    ) {
      filter.propertyId = new Types.ObjectId(req.query.propertyId);
    }

    const selectFields =
      role === "admin"
        ? "-__v"
        : "-__v -ownerId";

    const visits = await readPage(
      SiteVisit.find(filter)
        .select(selectFields)
        .populate("propertyId", "title type location parcelPoints media badges status price")
        .populate("buyerId", "name kycStatus isVerifiedIdentity")
        .populate("staffId", "name role advisorCode"),
      req,
      res
    );

    const sanitized = visits.map((v: any) => {
      const isBuyer = String(v.buyerId?._id ?? v.buyerId) === id;
      const isStaff = String(v.staffId?._id ?? v.staffId) === id;
      if (!isBuyer && !isStaff && role !== "admin") {
        // Owner view masks buyer identity & buyer check-in code
        return {
          ...v,
          checkInCode: undefined,
          buyerId: { _id: v.buyerId?._id ?? v.buyerId, name: "Verified Buyer" },
        };
      }
      return v;
    });

    return res.json(sanitized);
  } catch (e) {
    return failure(res, e);
  }
});

// Book a new site visit (strictly KYC-verified buyers only)
router.post("/", async (req: any, res) => {
  try {
    const visit = await createSiteVisit(req.user.id, req.body);
    const dto = await readSiteVisit(String(visit._id), req.user);
    return res.status(201).json(dto);
  } catch (e) {
    return failure(res, e);
  }
});

// Read single site visit detail
router.get("/:id", async (req: any, res) => {
  try {
    const dto = await readSiteVisit(req.params.id, req.user);
    return res.json(dto);
  } catch (e) {
    return failure(res, e);
  }
});

// Confirm visit (by assigned staff/admin, or counterpart after reschedule)
router.patch("/:id/confirm", async (req: any, res) => {
  try {
    await confirmSiteVisit(req.params.id, req.user, req.body?.staffNote);
    const dto = await readSiteVisit(req.params.id, req.user);
    return res.json(dto);
  } catch (e) {
    return failure(res, e);
  }
});

// Reschedule visit date/slot (IST 06:00 AM - 06:00 PM)
router.patch("/:id/reschedule", async (req: any, res) => {
  try {
    await rescheduleSiteVisit(req.params.id, req.user, req.body);
    const dto = await readSiteVisit(req.params.id, req.user);
    return res.json(dto);
  } catch (e) {
    return failure(res, e);
  }
});

// GPS check-in on site
router.patch("/:id/check-in", async (req: any, res) => {
  try {
    await checkInSiteVisit(req.params.id, req.user, req.body);
    const dto = await readSiteVisit(req.params.id, req.user);
    return res.json(dto);
  } catch (e) {
    return failure(res, e);
  }
});

// Complete site visit with on-site location verification outcome & notes
router.patch("/:id/complete", async (req: any, res) => {
  try {
    await completeSiteVisit(req.params.id, req.user, req.body);
    const dto = await readSiteVisit(req.params.id, req.user);
    return res.json(dto);
  } catch (e) {
    return failure(res, e);
  }
});

// Cancel or mark no-show
router.patch("/:id/cancel", async (req: any, res) => {
  try {
    await cancelSiteVisit(req.params.id, req.user, req.body || {});
    const dto = await readSiteVisit(req.params.id, req.user);
    return res.json(dto);
  } catch (e) {
    return failure(res, e);
  }
});

export default router;
