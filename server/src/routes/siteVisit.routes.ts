import { Response, Router } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { Types } from "mongoose";
import { authGuard } from "../middleware/auth.middleware";
import { Property } from "../models/Property.model";
import SiteVisit from "../models/SiteVisit.model";
import { readPage } from "../services/pagination";
import {
  SiteVisitError,
  assignSiteVisitAdvisor,
  cancelSiteVisit,
  checkInSiteVisit,
  completeSiteVisit,
  confirmSiteVisit,
  createSiteVisit,
  getVisitAvailability,
  listAvailableAdvisorsForVisit,
  readSiteVisit,
  reassignSiteVisitAdvisor,
  rescheduleSiteVisit,
  resetSiteVisitCode,
  verifySiteVisitCode,
} from "../services/siteVisitWorkflow";
import { OfferError } from "../services/marketplace";

const router = Router();
router.use(authGuard);

const verifyCodeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 15,
  keyGenerator: (req: any) => `${req.user?.id || ipKeyGenerator(req.ip || "unknown")}:${req.params?.id || ""}`,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    message: "Too many code verification attempts. Please try again later.",
    code: "RATE_LIMITED",
  },
  validate: { xForwardedForHeader: false, default: true },
});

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

    if (role === "admin" || role === "verifier") {
      scopeFilter = {};
    } else if (role === "advisor") {
      const actorObj = new Types.ObjectId(id);
      scopeFilter = { staffId: actorObj };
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
      role === "admin" || role === "verifier"
        ? "-__v"
        : "-__v -ownerId";

    const visits = await readPage(
      SiteVisit.find(filter)
        .select(selectFields)
        .populate("propertyId", "title type location parcelPoints media badges status price")
        .populate("buyerId", "name kycStatus isVerifiedIdentity")
        .populate("assignedVerifierId", "name role")
        .populate("staffId", "name role advisorCode"),
      req,
      res
    );

    const sanitized = visits.map((v: any) => {
      const isBuyer = String(v.buyerId?._id ?? v.buyerId) === id;
      const isStaff = String(v.staffId?._id ?? v.staffId) === id;
      if (!isBuyer && !isStaff && role !== "admin" && role !== "verifier") {
        // Owner view masks buyer identity & buyer check-in code
        return {
          ...v,
          checkInCode: undefined,
          buyerId: { _id: v.buyerId?._id ?? v.buyerId, name: "Verified Buyer" },
        };
      }
      const codeVerified = Boolean(
        v.staffCheckIn?.codeVerified || v.verificationReport?.codeVerified
      );
      const maskedProperty =
        role === "advisor" && !isBuyer && !codeVerified && v.propertyId
          ? {
              ...v.propertyId,
              parcelPoints: [],
              location: {
                state: v.propertyId.location?.state,
                district: v.propertyId.location?.district,
                block: v.propertyId.location?.block,
              },
            }
          : v.propertyId;

      if (!isBuyer) {
        // Only the booking buyer sees their 4-digit check-in code (never admin, verifier, or advisor)
        return {
          ...v,
          propertyId: maskedProperty,
          locationUnlocked: !(role === "advisor" && !codeVerified),
          checkInCode: undefined,
        };
      }
      return { ...v, locationUnlocked: true };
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

// List active advisors & slot availability for assigning to a site visit (verifier or admin)
router.get("/:id/available-advisors", async (req: any, res) => {
  try {
    const result = await listAvailableAdvisorsForVisit(req.params.id, req.user);
    return res.json(result);
  } catch (e) {
    return failure(res, e);
  }
});

// Assign or change the advisor for a site visit (verifier or admin)
router.patch("/:id/assign-advisor", async (req: any, res) => {
  try {
    await assignSiteVisitAdvisor(req.params.id, req.user, req.body?.advisorId, {
      reassign: req.body?.reassign === true,
      expectedAdvisorId:
        typeof req.body?.expectedAdvisorId === "string"
          ? req.body.expectedAdvisorId
          : undefined,
    });
    const dto = await readSiteVisit(req.params.id, req.user);
    return res.json(dto);
  } catch (e) {
    return failure(res, e);
  }
});

// Explicitly reassign an already-assigned site visit to another advisor (verifier or admin)
router.patch("/:id/reassign-advisor", async (req: any, res) => {
  try {
    await reassignSiteVisitAdvisor(
      req.params.id,
      req.user,
      req.body?.advisorId,
      typeof req.body?.expectedAdvisorId === "string"
        ? req.body.expectedAdvisorId
        : undefined
    );
    const dto = await readSiteVisit(req.params.id, req.user);
    return res.json(dto);
  } catch (e) {
    return failure(res, e);
  }
});

// Reset / regenerate buyer 4-digit check-in code after lockout (verifier or admin)
router.patch("/:id/reset-code", async (req: any, res) => {
  try {
    await resetSiteVisitCode(req.params.id, req.user);
    const dto = await readSiteVisit(req.params.id, req.user);
    return res.json(dto);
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

// Verify buyer's 4-digit meetup code to unlock exact property location & map directions
router.patch("/:id/verify-code", verifyCodeLimiter, async (req: any, res) => {
  try {
    await verifySiteVisitCode(req.params.id, req.user, req.body || {});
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
