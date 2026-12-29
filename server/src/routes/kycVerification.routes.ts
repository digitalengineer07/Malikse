import { sendNotifications } from "../services/transientNotifications";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import mongoose, { isValidObjectId } from "mongoose";
import { authGuard, roleGuard } from "../middleware/auth.middleware";
import { DocumentDownload } from "../models/DocumentDownload.model";
import { User } from "../models/User.model";
import {
  KYC_CHECKLIST_KEYS,
  sanitizeKycRecordForReviewer,
} from "../services/kycWorkflow";
import { readPage, pageInput, cursorFor } from "../services/pagination";

const router = Router();
router.use(authGuard, roleGuard("verifier", "admin"), (_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
});

const readLimit = rateLimit({
  windowMs: 60_000,
  limit: 120,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (req: any) => String(req.user!.id),
  message: { message: "Too many verification queue requests. Please pause briefly." },
});

const actionLimit = rateLimit({
  windowMs: 60_000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (req: any) => String(req.user!.id),
  message: { message: "Too many KYC verification actions in one minute." },
});

async function invalidateKycDownloadTickets(docIds?: string[]) {
  const objectIds = (docIds || [])
    .filter((id) => isValidObjectId(id))
    .map((id) => new mongoose.Types.ObjectId(id));
  if (objectIds.length) {
    await DocumentDownload.deleteMany({ documentId: { $in: objectIds } }).catch(() => {});
  }
}

const ALLOWED_QUEUE_STATUSES = [
  "pending",
  "assigned",
  "approved",
  "correction_required",
  "rejected",
  "all",
] as const;

const KYC_SELECT_FIELDS =
  "role name mobile email createdAt kycStatus kycSubmittedAt kycDetails kycDocuments kycDocumentMeta kycAssignedVerifierId kycAssignedAt kycRevision kycDecision isVerifiedIdentity identityReview kycHistory";

async function loadActorNames(rows: any[]): Promise<Map<string, string>> {
  const ids = new Set<string>();
  for (const row of rows) {
    if (row.kycAssignedVerifierId) ids.add(String(row.kycAssignedVerifierId));
    if (row.identityReview?.reviewerId) ids.add(String(row.identityReview.reviewerId));
    if (Array.isArray(row.kycHistory)) {
      for (const ev of row.kycHistory) {
        if (ev?.actorId && isValidObjectId(ev.actorId)) ids.add(String(ev.actorId));
      }
    }
  }
  const map = new Map<string, string>();
  if (!ids.size) return map;
  const staff = await User.find({ _id: { $in: Array.from(ids) } })
    .select("name")
    .lean();
  for (const person of staff) {
    map.set(String(person._id), person.name);
  }
  return map;
}

// Route registered before param middleware so /summary resolves cleanly
router.get("/summary", readLimit, async (req: any, res) => {
  try {
    const isAdmin = req.user.role === "admin";
    const roleParam = typeof req.query.role === "string" ? req.query.role.trim().toLowerCase() : "";
    if (roleParam && roleParam !== "all" && roleParam !== "user" && roleParam !== "agent") {
      return res.status(400).json({ message: "Invalid KYC applicant role filter" });
    }
    const selectedRoleFilter =
      roleParam === "user" || roleParam === "agent"
        ? roleParam
        : { $in: ["user", "agent"] as const };
    const scopeFilter = isAdmin ? {} : { "identityReview.reviewerId": req.user.id };
    const activeFlags = {
      isActive: { $ne: false },
      isSuspended: { $ne: true },
      deletionRequestedAt: { $exists: false },
    };
    const activeRoleGuard = { role: selectedRoleFilter, ...activeFlags };
    const unassignedCond = {
      kycStatus: "pending" as const,
      isVerifiedIdentity: false,
      $or: [{ kycAssignedVerifierId: null }, { kycAssignedVerifierId: { $exists: false } }],
    };
    const assignedToMeCond = {
      kycStatus: "pending" as const,
      kycAssignedVerifierId: req.user.id,
    };
    const visibleStatuses = ["pending", "approved", "correction_required", "rejected"] as const;
    const visibleScopeForRole = (role: "user" | "agent"): Record<string, any> =>
      isAdmin
        ? { role, kycStatus: { $in: visibleStatuses } }
        : {
            role,
            $or: [
              { ...activeFlags, ...unassignedCond },
              { ...activeFlags, ...assignedToMeCond },
              { kycStatus: { $in: ["approved", "correction_required", "rejected"] as const }, ...scopeFilter },
            ],
          };

    const [
      unassignedPending,
      assignedToMe,
      approved,
      correctionRequired,
      rejected,
      adminTotal,
      pendingUser,
      pendingAgent,
      totalUser,
      totalAgent,
    ] = await Promise.all([
      User.countDocuments({ ...activeRoleGuard, ...unassignedCond }),
      User.countDocuments({ ...activeRoleGuard, ...assignedToMeCond }),
      User.countDocuments({ role: selectedRoleFilter, kycStatus: "approved", ...scopeFilter }),
      User.countDocuments({ role: selectedRoleFilter, kycStatus: "correction_required", ...scopeFilter }),
      User.countDocuments({ role: selectedRoleFilter, kycStatus: "rejected", ...scopeFilter }),
      isAdmin
        ? User.countDocuments({ role: selectedRoleFilter, kycStatus: { $in: visibleStatuses } })
        : undefined,
      User.countDocuments({ role: "user", ...activeFlags, ...unassignedCond }),
      User.countDocuments({ role: "agent", ...activeFlags, ...unassignedCond }),
      User.countDocuments(visibleScopeForRole("user")),
      User.countDocuments(visibleScopeForRole("agent")),
    ]);

    res.setHeader("Cache-Control", "private, no-store");
    res.json({
      unassignedPending,
      assignedToMe,
      approved,
      correctionRequired,
      rejected,
      total: adminTotal ?? unassignedPending + assignedToMe + approved + correctionRequired + rejected,
      byRole: {
        all: totalUser + totalAgent,
        user: totalUser,
        agent: totalAgent,
      },
      pendingByRole: {
        all: pendingUser + pendingAgent,
        user: pendingUser,
        agent: pendingAgent,
      },
    });
  } catch {
    res.status(503).json({ message: "KYC queue summary unavailable" });
  }
});

router.param("userId", (_req, res, next, id) =>
  isValidObjectId(id) ? next() : res.status(400).json({ message: "Invalid user ID" })
);

router.get("/", readLimit, async (req: any, res) => {
  try {
    const isAdmin = req.user.role === "admin";
    const statusParam = typeof req.query.status === "string" ? req.query.status : "pending";
    if (!ALLOWED_QUEUE_STATUSES.includes(statusParam as any)) {
      return res.status(400).json({ message: "Invalid KYC queue status filter" });
    }

    const encoded = req.get("X-KYC-Search");
    const search = encoded ? decodeURIComponent(encoded) : req.query.search;
    if (search !== undefined && (typeof search !== "string" || search.length > 100)) {
      return res.status(400).json({ message: "Enter a search query up to 100 characters" });
    }

    const activeUserGuard = {
      isActive: { $ne: false },
      isSuspended: { $ne: true },
      deletionRequestedAt: { $exists: false },
    };
    const roleFilterParam = typeof req.query.role === "string" ? req.query.role.trim().toLowerCase() : "";
    if (roleFilterParam && roleFilterParam !== "all" && roleFilterParam !== "user" && roleFilterParam !== "agent") {
      return res.status(400).json({ message: "Invalid KYC applicant role filter" });
    }
    const filter: Record<string, any> = {
      role: roleFilterParam === "user" || roleFilterParam === "agent"
        ? roleFilterParam
        : { $in: ["user", "agent"] },
    };
    if (statusParam === "pending") {
      Object.assign(filter, {
        ...activeUserGuard,
        kycStatus: "pending",
        isVerifiedIdentity: false,
        $or: [{ kycAssignedVerifierId: null }, { kycAssignedVerifierId: { $exists: false } }],
      });
    } else if (statusParam === "assigned") {
      Object.assign(filter, {
        ...activeUserGuard,
        kycStatus: "pending",
        kycAssignedVerifierId: req.user.id,
      });
    } else if (statusParam === "all") {
      if (isAdmin) {
        filter.kycStatus = { $in: ["pending", "approved", "correction_required", "rejected"] };
      } else {
        filter.$or = [
          {
            ...activeUserGuard,
            kycStatus: "pending",
            isVerifiedIdentity: false,
            $or: [{ kycAssignedVerifierId: null }, { kycAssignedVerifierId: { $exists: false } }],
          },
          { ...activeUserGuard, kycStatus: "pending", kycAssignedVerifierId: req.user.id },
          {
            kycStatus: { $in: ["approved", "correction_required", "rejected"] },
            "identityReview.reviewerId": req.user.id,
          },
        ];
      }
    } else {
      filter.kycStatus = statusParam;
      if (!isAdmin) {
        filter["identityReview.reviewerId"] = req.user.id;
      }
    }

    if (req.query.documentType) {
      const type = req.query.documentType;
      if (typeof type!=="string" || !["aadhaar","pan","voter_id","passport","driving_license"].includes(type))
        return res.status(400).json({message:"Invalid ID type"});
      filter["kycDetails.documentType"]=type;
    }
    const term = typeof search === "string" ? search.trim() : "";
    if (term) {
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const rx = new RegExp(escaped, "i");
      const allowContactSearch = statusParam === "assigned" || statusParam === "all";
      const searchConds: any[] = [
        { name: rx },
        { "kycDetails.fullName": rx },
        { "kycDetails.district": rx },
        { "kycDetails.documentLast4": rx },
      ];
      if (allowContactSearch) {

        const digits = term.replace(/[\s()+-]/g, "").replace(/^91(?=\d{10}$)/, "");
        if (/^\d+$/.test(digits)) {
          searchConds.push({ kycStatus:"pending",kycAssignedVerifierId:req.user.id,mobile: new RegExp(digits) });
        }
      }
      if (filter.$or) {
        filter.$and = [{ $or: filter.$or }, { $or: searchConds }];
        delete filter.$or;
      } else {
        filter.$or = searchConds;
      }
    }

    if (req.query.order==="oldest" || req.query.order==="newest") {
      // Preserve the existing cursor contract for clients without an order parameter.
      const {limit}=pageInput(req.query);
      const direction=req.query.order==="oldest"?1:-1;
      const op=direction===1?"$gt":"$lt";
      const query=User.find(filter);
      if(req.query.cursor){
        const [stamp,id]=JSON.parse(Buffer.from(req.query.cursor,"base64url").toString());
        const date=new Date(stamp);
        const after:any[]=[{kycSubmittedAt:date,_id:{[op]:id}},{kycSubmittedAt:{[op]:date}}];
        if(date.getTime()===0){
          after[0]={kycSubmittedAt:null,_id:{[op]:id}};
          if(direction===-1)after.pop();
        }else if(direction===-1) after.push({kycSubmittedAt:null});
        query.and([{$or:after}]);
      }
      const page=await query.select("role name createdAt kycStatus kycSubmittedAt kycDetails.documentType kycDetails.fullName kycDetails.district kycDetails.documentLast4 kycAssignedVerifierId kycRevision kycDocuments")
        .sort({kycSubmittedAt:direction,_id:direction}).limit(limit+1).maxTimeMS(5000).lean();
      const last=page[limit-1];
      res.setHeader("X-Next-Cursor",page.length>limit?cursorFor({_id:last._id,createdAt:last.kycSubmittedAt||new Date(0)}):"");
      res.setHeader("Cache-Control","private, no-store");
      return res.json(page.slice(0,limit).map(row=>{
        const item=sanitizeKycRecordForReviewer(row,req.user);
        return {...item,kycDocuments:undefined,kycHistory:undefined,canInspectFullRecord:false};
      }));
    }
    const rows = await readPage(User.find(filter).select(KYC_SELECT_FIELDS), req, res);
    const actorNames = await loadActorNames(rows);
    res.setHeader("Cache-Control", "private, no-store");
    return res.json(rows.map((row) => sanitizeKycRecordForReviewer(row, req.user, actorNames)));
  } catch (error: any) {
    return res
      .status(error?.status === 503 ? 503 : 500)
      .json({ message: error?.status === 503 ? error.message : "Could not load KYC review queue" });
  }
});

router.get("/:userId", readLimit, async (req: any, res) => {
  try {
    const row = await User.findOne({ _id: req.params.userId, role: { $in: ["user", "agent"] } })
      .select(KYC_SELECT_FIELDS)
      .lean();
    if (!row) return res.status(404).json({ message: "User record not found" });
    if (req.user.role !== "admin") {
      const assignedToMe = row.kycAssignedVerifierId && String(row.kycAssignedVerifierId) === req.user.id;
      const reviewedByMe = row.identityReview?.reviewerId && String(row.identityReview.reviewerId) === req.user.id;
      if (row.kycStatus !== "pending" && !assignedToMe && !reviewedByMe) {
        return res.status(403).json({ message: "You are not authorized to inspect another verifier's completed record" });
      }
    }
    const actorNames = await loadActorNames([row]);
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Referrer-Policy", "no-referrer");
    return res.json(sanitizeKycRecordForReviewer(row, req.user, actorNames));
  } catch {
    return res.status(503).json({ message: "Could not load KYC details" });
  }
});

router.post("/:userId/claim", actionLimit, async (req: any, res) => {
  if (String(req.params.userId) === String(req.user.id)) {
    return res.status(403).json({ message: "You cannot review or claim your own KYC submission" });
  }
  try {
    const now = new Date();
    const updated = await User.findOneAndUpdate(
      {
        _id: req.params.userId,
        role: { $in: ["user", "agent"] },
        kycStatus: "pending",
        isVerifiedIdentity: false,
        isActive: { $ne: false },
        isSuspended: { $ne: true },
        deletionRequestedAt: { $exists: false },
        $or: [{ kycAssignedVerifierId: null }, { kycAssignedVerifierId: { $exists: false } }],
      },
      {
        $set: { kycAssignedVerifierId: req.user.id, kycAssignedAt: now },
        $inc: { kycRevision: 1 },
        $push: {
          kycHistory: {
            actorId: String(req.user.id),
            actorRole: req.user.role,
            action: "claimed",
            notes: "Claimed for verifier KYC review",
            at: now,
          },
        },
      },
      { returnDocument: "after" }
    )
      .select(KYC_SELECT_FIELDS)
      .lean();

    if (!updated) {
      return res.status(409).json({
        message: "This KYC submission was already claimed or has moved out of pending queue. Refresh to continue.",
      });
    }

    try {
      void sendNotifications([
        {
          recipient: updated._id,
          title: "KYC Under Active Review",
          body: "A MalikSe verifier has claimed your identity submission for review.",
          data: { kind: "kyc", id: String(updated._id) },
        },
      ]).catch(() => {});
    } catch {}

    const actorNames = await loadActorNames([updated]);
    return res.json(sanitizeKycRecordForReviewer(updated, req.user, actorNames));
  } catch {
    return res.status(503).json({ message: "Could not claim KYC review" });
  }
});

router.post("/:userId/release", actionLimit, async (req: any, res) => {
  try {
    const isAdmin = req.user.role === "admin";
    const now = new Date();
    const updated = await User.findOneAndUpdate(
      {
        _id: req.params.userId,
        role: { $in: ["user", "agent"] },
        kycStatus: "pending",
        ...(isAdmin
          ? { kycAssignedVerifierId: { $ne: null } }
          : { kycAssignedVerifierId: req.user.id }),
      },
      {
        $set: { kycAssignedVerifierId: null, kycAssignedAt: null },
        $inc: { kycRevision: 1 },
        $push: {
          kycHistory: {
            actorId: String(req.user.id),
            actorRole: req.user.role,
            action: "released",
            notes: "Released back to verifier queue",
            at: now,
          },
        },
      },
      { returnDocument: "after" }
    )
      .select(KYC_SELECT_FIELDS)
      .lean();

    if (!updated) {
      return res.status(409).json({
        message: "This KYC request cannot be released. Verify assignment and pending status.",
      });
    }
    await invalidateKycDownloadTickets(updated.kycDocuments);
    const actorNames = await loadActorNames([updated]);
    return res.json(sanitizeKycRecordForReviewer(updated, req.user, actorNames));
  } catch {
    return res.status(503).json({ message: "Could not release KYC claim" });
  }
});

router.post("/:userId/decision", actionLimit, async (req: any, res) => {
  if (String(req.params.userId) === String(req.user.id)) {
    return res.status(403).json({ message: "You cannot review your own KYC submission" });
  }
  const { decision, notes, signature, checklist } = req.body || {};
  if (!["approve", "correction", "reject"].includes(decision)) {
    return res.status(400).json({ message: "Choose approve, correction or reject" });
  }
  if (typeof notes !== "string" || notes.trim().length < 10 || notes.length > 2000) {
    return res.status(400).json({ message: "Provide review notes between 10 and 2000 characters" });
  }
  if (typeof signature !== "string" || signature.trim().length < 2 || signature.length > 200) {
    return res.status(400).json({ message: "Enter your full name as reviewer signature" });
  }
  if (
    decision === "approve" &&
    KYC_CHECKLIST_KEYS.some((key) => checklist?.[key] !== true)
  ) {
    return res.status(400).json({
      message: "Complete all 4 verification checklist items before approving KYC",
    });
  }

  try {
    const existing = await User.findOne({ _id: req.params.userId, role: { $in: ["user", "agent"] } }).select(
      "kycStatus kycAssignedVerifierId kycRevision kycDetails isActive isSuspended deletionRequestedAt"
    );
    if (!existing) return res.status(404).json({ message: "User record not found" });
    if (existing.kycStatus !== "pending") {
      return res.status(409).json({ message: "This KYC submission is not currently pending review" });
    }
    if (
      existing.kycAssignedVerifierId?.toString() !== String(req.user.id)
    ) {
      return res.status(403).json({
        message: "Claim this KYC record before submitting a verification decision",
      });
    }
    if (
      decision === "approve" &&
      (existing.isActive === false || existing.isSuspended || existing.deletionRequestedAt)
    ) {
      return res.status(409).json({
        message: "Cannot approve KYC for a suspended, inactive, or deleting account",
      });
    }

    const now = new Date();
    const nextStatus =
      decision === "approve"
        ? "approved"
        : decision === "correction"
          ? "correction_required"
          : "rejected";
    const approved = decision === "approve";
    const cleanChecklist = Object.fromEntries(
      KYC_CHECKLIST_KEYS.map((key) => [key, checklist?.[key] === true])
    );

    const updated = await User.findOneAndUpdate(
      {
        _id: existing._id,
        role: { $in: ["user", "agent"] },
        kycStatus: "pending",
        kycRevision: existing.kycRevision ?? 0,
        kycAssignedVerifierId: req.user.id,
        ...(approved
          ? {
              isActive: { $ne: false },
              isSuspended: { $ne: true },
              deletionRequestedAt: { $exists: false },
            }
          : {}),
      },
      {
        $set: {
          isVerifiedIdentity: approved,
          demoKycComplete: false,
          kycStatus: nextStatus,
          kycDecision: nextStatus,
          ...(approved ? {} : { kycAssignedVerifierId: null, kycAssignedAt: null }),
          identityReview: {
            reviewerId: req.user.id,
            reviewedAt: now,
            notes: notes.trim(),
            signature: signature.trim(),
            checklist: cleanChecklist,
          },
        },
        $inc: { kycRevision: 1 },
        $push: {
          kycHistory: {
            actorId: String(req.user.id),
            actorRole: req.user.role,
            action: nextStatus,
            documentType: existing.kycDetails?.documentType,
            notes: notes.trim(),
            at: now,
          },
          administrativeHistory: {
            actorId: String(req.user.id),
            action: "identity_review",
            reason: notes.trim(),
            at: now,
            value: approved,
          },
        },
      },
      { returnDocument: "after", runValidators: true }
    )
      .select(KYC_SELECT_FIELDS)
      .lean();

    if (!updated) {
      return res.status(409).json({ message: "Another update was already saved. Reload and check." });
    }
    await invalidateKycDownloadTickets(updated.kycDocuments);

    const notifTitle =
      nextStatus === "approved"
        ? "KYC Verified"
        : nextStatus === "correction_required"
          ? "KYC Updates Required"
          : "KYC Verification Declined";
    const notifBody =
      nextStatus === "approved"
        ? "Your KYC details and documents were verified. You can now post listings and submit offers."
        : nextStatus === "correction_required"
          ? "Your KYC requires updates before approval. Check verifier notes and resubmit."
          : "Your KYC verification request was declined. Check reviewer feedback for details.";

    try {
      void sendNotifications([
        {
          recipient: updated._id,
          title: notifTitle,
          body: notifBody,
          data: { kind: "kyc", id: String(updated._id) },
        },
      ]).catch(() => {});
    } catch {}

    const actorNames = await loadActorNames([updated]);
    return res.json(sanitizeKycRecordForReviewer(updated, req.user, actorNames));
  } catch (err: any) {
    return res.status(503).json({ message: err?.message || "Could not save KYC verification decision" });
  }
});

export default router;
