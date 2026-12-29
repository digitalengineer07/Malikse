import fs from "fs/promises";
import path from "path";
import { SupportTicket } from "../models/SupportTicket.model";
import { Notification } from "../models/Notification.model";
import { sendNotifications } from "../services/transientNotifications";
import { enabledOwnerStages, listingSourceMatch } from "../services/marketplace";
import { readPage, readAggregatePage, readNamedPage, listFields } from "../services/pagination";
import bcrypt from "../services/passwords";
import { Router, type Response } from "express";
import { isValidObjectId, startSession, Types } from "mongoose";
import { authGuard, roleGuard } from "../middleware/auth.middleware";
import { Deal } from "../models/Deal.model";
import { PropertyDocument } from "../models/Document.model";
import { DocumentDownload } from "../models/DocumentDownload.model";
import { Engagement } from "../models/Engagement.model";
import { FileCleanup } from "../models/FileCleanup.model";
import { Inquiry } from "../models/Inquiry.model";
import { Property } from "../models/Property.model";
import SiteVisit from "../models/SiteVisit.model";
import { User } from "../models/User.model";
import { activeStaffFilter, historyEvent, transition } from "../services/propertyWorkflow";
import { discardPropertyPhoto } from "../services/propertyPhotos";
import { performanceMetrics } from "../services/performanceMetrics";
import { AccountDeletion } from "../models/AccountDeletion.model";
import { generateUniqueAdvisorCode } from "../services/advisorCodeService";
import { validateNewPassword } from "../services/passwordPolicy";
import { invalidatePublicResponses } from "../services/publicCacheGeneration";
import { markRegionCountsDirty } from "../services/regionCountStore";
import { identityApproved } from "../services/security";
import { buildNewListingAlert } from "../services/listingBroadcast";

const router = Router();
router.get("/notification-failures", authGuard, roleGuard("admin"), async (req, res) => {
  try { res.json(await readPage(Notification.find({ $or: [{ failedAt: { $exists: true } }, { realtimeFailedAt: { $exists: true } }] }).select("recipient title attempts failedAt realtimeFailedAt lastError"), req, res)); }
  catch { res.status(503).json({ message: "Failure queue unavailable" }); }
});
router.get("/account-deletions", authGuard, roleGuard("admin"), async (_req, res) => {
  try {
    res.json(await AccountDeletion.find({ status: { $ne: "completed" } }).select("_id userId status requestedAt attempts").sort({ requestedAt: 1 }).limit(100).lean());
  } catch { res.status(503).json({ message: "Deletion requests unavailable" }); }
});
router.get("/performance", authGuard, roleGuard("admin"), (_req, res) => {
  res.json({ counters: { ...performanceMetrics }, memory: process.memoryUsage(), uptimeSeconds: process.uptime() });
});
for (const name of ["id", "userId", "staffId", "propertyId"]) {
  router.param(name, (_req, res, next, id) => isValidObjectId(id) ? next() : res.status(400).json({ message: "Invalid record ID" }));
}

router.post("/properties/:id/assign", authGuard, roleGuard("admin"), async (req: any, res) => {
  try {
    const property = await Property.findById(req.params.id);
    if (!property) return res.status(404).json({ message: "Property not found" });
    if (property.listingSource === "agent" || property.listingSource === "malikse") {
      return res.status(409).json({ message: "Direct listings do not use verification reviewer assignments" });
    }
    const assignable = ["pending", "advisor_verified", "verified", "correction_required"].includes(property.status);
    if (!assignable) return res.status(409).json({ message: "Only pending review stages can be assigned" });
    const staff = await User.findOne({ _id: req.body.staffId, role: { $in: ["advisor", "verifier"] }, ...activeStaffFilter });
    if (!staff) return res.status(400).json({ message: "Choose an active advisor or verifier account" });
    const field = staff.role === "advisor" ? "assignedAdvisorId" : "assignedVerifierId";
    let nextStatus = property.status;
    const assignChanges: Record<string, unknown> = { [field]: staff._id };
    if (staff.role === "advisor") {
      assignChanges.assignedVerifierId = null;
      if (property.status === "advisor_verified") nextStatus = "pending";
    } else if (staff.role === "verifier") {
      if (property.status === "pending") {
        assignChanges.assignedAdvisorId = null;
      } else if (property.status === "verified" && property.verifierReview?.decision !== "approve") {
        // Re-route listings that skipped final verifier approval back into Stage 2 review.
        nextStatus = "advisor_verified";
        assignChanges["badges.fullyVerified"] = false;
      }
      // When status is "advisor_verified", preserve assignedAdvisorId and status so Stage 1 audit stays intact.
    }
    if (nextStatus !== property.status) assignChanges.status = nextStatus;
    const updated = await transition(property, assignChanges, historyEvent(req.user, property.status, nextStatus, "assigned", { staffId: staff._id, assignedRole: staff.role }));
    if (!updated) return res.status(409).json({ message: "Property changed. Refresh and try again" });

    // Notify both the seller and the assigned staff member
    try {
      const propertyTitle = Array.from(property.title || "Your Property").slice(0, 100).join("");
      const staffLabel = staff.role === "advisor"
        ? `Advisor ${staff.name || ""} (${staff.advisorCode || ""})`.trim()
        : `Verifier ${staff.name || ""}`.trim();
      void sendNotifications([
        {
          recipient: property.ownerId,
          title: "Property Assigned for Verification",
          body: `Your listing "${propertyTitle}" has been assigned to ${staffLabel}.`,
          data: { kind: "listings", id: property._id.toString() },
        },
        {
          recipient: staff._id,
          title: "New Property Assigned",
          body: `Listing "${propertyTitle}" (${property.location?.district || "Area"}) has been assigned to you.`,
          data: { kind: "property", id: property._id.toString() },
        },
      ]).catch(() => {});
    } catch {}

    res.json(updated);
  } catch (error: any) { res.status(400).json({ message: error.message }); }
});

const staffAccountFilter = { role: { $in: ["advisor", "verifier"] as ("advisor" | "verifier")[] }, passwordHash: { $exists: true, $ne: "" } };
const staffAccountFields = "name mobile email role advisorCode assignedDistricts isActive createdAt";
function staffAccountDto(person: any) {
  return {
    id: person._id.toString(), name: person.name, mobile: person.mobile,
    email: person.email, role: person.role, advisorCode: person.advisorCode,
    assignedDistricts: person.assignedDistricts || [], isActive: person.isActive, createdAt: person.createdAt,
  };
}

router.get("/staff", authGuard, roleGuard("admin"), async (req, res) => {
  try {
    const search = req.query.search;
    if (search !== undefined && (typeof search !== "string" || search.length > 100)) {
      return res.status(400).json({ message: "Enter a search of up to 100 characters." });
    }
    const term = typeof search === "string" ? search.trim() : "";
    const filter: Record<string, unknown> = { ...staffAccountFilter };
    if (term) {
      const escaped = term.replace(/[.*+?^$\{\}()|[\]\\]/g, "\\$&");
      const prefix = new RegExp("^" + escaped, "i");
      const digits = term.replace(/[\s()+-]/g, "").replace(/^91(?=\d{10}$)/, "");
      filter.$or = [
        { name: new RegExp("(?:^|\\s)" + escaped, "i") },
        { email: prefix },
        { advisorCode: prefix },
        ...(/^\d+$/.test(digits) ? [{ mobile: new RegExp("^" + digits) }] : []),
        ...(/^[a-f\d]{24}$/i.test(term) ? [{ _id: term }] : []),
      ];
    }
    const staff = await readPage(User.find(filter).select(staffAccountFields), req, res);
    const directory = req.baseUrl === "/api/admin";
    if (!directory && req.query.workload !== "1") return res.json(staff.map(staffAccountDto));
    const ids = staff.map(person => person._id);
    const [assignments, reviews] = await Promise.all([
      Property.aggregate([
        { $match: { status: { $in: ["pending", "advisor_verified"] }, $or: [
          { assignedAdvisorId: { $in: ids } }, { assignedVerifierId: { $in: ids } },
        ] } },
        { $project: {
          activeStaff: {
            $cond: [
              { $eq: ["$status", "advisor_verified"] },
              ["$assignedVerifierId"],
              { $cond: [{ $ne: ["$assignedAdvisorId", null] }, ["$assignedAdvisorId"], ["$assignedVerifierId"]] },
            ],
          },
        } },
        { $project: { staff: { $setIntersection: ["$activeStaff", ids] } } },
        { $unwind: "$staff" },
        { $group: { _id: "$staff", count: { $sum: 1 } } },
      ]).option({ maxTimeMS: 5000 }),
      Property.aggregate([
        { $match: { "verificationHistory.actorId": { $in: ids.map(String) } } },
        { $unwind: "$verificationHistory" },
        { $match: { "verificationHistory.actorId": { $in: ids.map(String) }, "verificationHistory.action": { $in: ["approve", "reject", "correction"] } } },
        { $group: { _id: "$verificationHistory.actorId", count: { $sum: 1 } } },
      ]).option({ maxTimeMS: 5000 }),
    ]);
    const byId = (rows: { _id: unknown; count: number }[]) => new Map(rows.map(row => [String(row._id), row.count]));
    const assignedCounts = byId(assignments);
    const reviewCounts = byId(reviews);
    return res.json(staff.map(person => {
      const account = staffAccountDto(person);
      const assignments = assignedCounts.get(account.id) ?? 0;
      const reviewsDone = reviewCounts.get(account.id) ?? 0;
      if (directory) {
        return { id: account.id, name: account.name, role: account.role.toUpperCase(),
          phone: account.mobile, email: account.email, active: account.isActive !== false,
          activeAssignments: assignments, reviewsCompleted: reviewsDone };
      }
      return { ...account, assignments, reviewsDone };
    }));
  } catch (error: any) {
    return res.status(error?.status === 503 ? 503 : 500).json({ message: error?.status === 503 ? error.message : "Could not load staff accounts." });
  }
});

router.get("/staff/overview", authGuard, roleGuard("admin"), async (_req, res) => {
  try {
    const [roles, openAssignments] = await Promise.all([
      User.aggregate([
        { $match: staffAccountFilter },
        { $group: { _id: "$role", count: { $sum: 1 }, active: { $sum: { $cond: [{ $eq: ["$isActive", false] }, 0, 1] } } } },
      ]).option({ maxTimeMS: 5000 }),
      Property.countDocuments({
        status: { $in: ["pending", "advisor_verified"] },
        $or: [{ assignedAdvisorId: { $ne: null } }, { assignedVerifierId: { $ne: null } }],
      }).maxTimeMS(5000),
    ]);
    res.json({ advisors: roles.find(row => row._id === "advisor")?.count ?? 0,
      verifiers: roles.find(row => row._id === "verifier")?.count ?? 0,
      active: roles.reduce((sum, row) => sum + row.active, 0), openAssignments });
  } catch {
    res.status(503).json({ message: "Staff overview is temporarily unavailable." });
  }
});

router.get("/staff/:staffId", authGuard, roleGuard("admin"), async (req, res, next) => {
  try {
    const id = req.params.staffId;
    if (typeof id !== "string" || !/^[a-f\d]{24}$/i.test(id)) return res.status(404).json({ message: "Staff member not found." });
    const person = await User.findOne({ _id: id, ...staffAccountFilter }).select(staffAccountFields).lean();
    return person ? res.json(staffAccountDto(person)) : res.status(404).json({ message: "Staff member not found." });
  } catch (error) { next(error); }
});

// Staff accounts are created only by a signed-in Admin.
router.post("/staff", authGuard, roleGuard("admin"), async (req, res) => {
  try {
    const { name, email, password, assignedDistricts } = req.body;
    const role = typeof req.body.role === "string" ? req.body.role.toLowerCase() : "";
    const mobile = req.body.phone ?? req.body.mobile;
    const cleanName = typeof name === "string" ? name.trim() : "";
    const cleanMobile = typeof mobile === "string" ? mobile.trim() : "";
    const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    if (role !== "advisor" && role !== "verifier") {
      return res.status(400).json({ message: "Choose Advisor or Verifier" });
    }
    if (cleanName.length < 2 || cleanName.length > 200 || !/^[0-9]{10}$/.test(cleanMobile)) {
      return res.status(400).json({ message: "Enter a name and 10-digit mobile number" });
    }
    if (cleanEmail.length > 254 || (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail))) {
      return res.status(400).json({ message: "Enter a valid email address" });
    }
    const passwordError = validateNewPassword(password, role);
    if (passwordError) {
      return res.status(400).json({ message: passwordError });
    }
    if (await User.exists({ mobile: cleanMobile })) {
      return res.status(409).json({ message: "Mobile number already registered" });
    }

    const districts = Array.isArray(assignedDistricts)
      ? assignedDistricts.map(d => typeof d === "string" ? d.trim() : "").filter(Boolean)
      : [];

    let advisorCode: string | undefined;
    if (role === "advisor") {
      advisorCode = await generateUniqueAdvisorCode();
    }

    const person = await User.create({
      role, name: cleanName, mobile: cleanMobile, email: cleanEmail || undefined,
      advisorCode, assignedDistricts: districts,
      passwordHash: await bcrypt.hash(password, 10),
    });
    if (req.baseUrl === "/api/admin") {
      return res.status(201).json({ id: person.id, name: person.name, role: role.toUpperCase(),
        phone: person.mobile, email: person.email, active: true, activeAssignments: 0, reviewsCompleted: 0 });
    }
    res.status(201).json({
      id: person._id.toString(), name: person.name, mobile: person.mobile,
      email: person.email, role: person.role, advisorCode: person.advisorCode,
      assignedDistricts: person.assignedDistricts || [],
      isActive: person.isActive, createdAt: person.createdAt,
    });
  } catch (error: any) {
    if (error.code === 11000) return res.status(409).json({ message: "Mobile number already registered" });
    res.status(error?.status === 503 ? 503 : 500).json({ message: error?.status === 503 ? error.message : "An unexpected server error occurred" });
  }
});

// Update staff districts
router.put("/staff/:staffId/districts", authGuard, roleGuard("admin"), async (req: any, res) => {
  try {
    const districts = Array.isArray(req.body.assignedDistricts)
      ? req.body.assignedDistricts.map((d: any) => typeof d === "string" ? d.trim() : "").filter(Boolean)
      : [];
    const staff = await User.findById(req.params.staffId);
    if (!staff || !["advisor", "verifier"].includes(staff.role)) {
      return res.status(404).json({ message: "Staff member not found" });
    }
    staff.assignedDistricts = districts;
    await staff.save();
    res.json({ id: staff._id, name: staff.name, advisorCode: staff.advisorCode, assignedDistricts: staff.assignedDistricts });
  } catch (error: any) {
    res.status(error?.status === 503 ? 503 : 500).json({ message: error?.status === 503 ? error.message : "An unexpected server error occurred" });
  }
});

let summaryCache: { expires: number; value: any } | undefined;
let summaryWork: Promise<any> | undefined;
// GET /admin/dashboard/summary
router.get("/dashboard/summary", authGuard, roleGuard("admin"), async (req, res) => {
  try {
    if (summaryCache && summaryCache.expires > Date.now()) return res.json(summaryCache.value);
    if (!summaryWork) summaryWork = (async () => {
    // Fetch bounded dashboard counts in parallel.
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const [pendingKyc, recentVerified, userCounts, propertyCounts, dealCounts] = await Promise.all([
      User.countDocuments({ kycStatus: "pending" }).maxTimeMS(5000),
      Property.countDocuments({ verificationHistory: { $elemMatch: { action: "approve", toStatus: "verified", at: { $gte: since } } } }).maxTimeMS(5000),
      User.aggregate<{ _id: string; count: number }>([{ $group: { _id: "$role", count: { $sum: 1 } } }]).option({ maxTimeMS: 5000 }),
      Property.aggregate<{ _id: string; count: number }>([{ $group: { _id: "$status", count: { $sum: 1 } } }]).option({ maxTimeMS: 5000 }),
      Deal.aggregate<{ _id: string; count: number; commission: number }>([{ $group: { _id: "$status", count: { $sum: 1 }, commission: { $sum: "$commissionAmount" } } }]).option({ maxTimeMS: 5000 }),
    ]);
    const users = Object.fromEntries(userCounts.map(row => [row._id, row.count]));
    const properties = Object.fromEntries(propertyCounts.map(row => [row._id, row.count]));
    const activeDeals = dealCounts.filter(row => !["completed", "cancelled", "rejected"].includes(row._id)).reduce((sum, row) => sum + row.count, 0);
    const commissionEarned = dealCounts.find(row => row._id === "completed")?.commission || 0;

    return {
      users: {
        total: users.user || 0,
        agents: users.agent || 0,
        advisors: users.advisor || 0,
        verifiers: users.verifier || 0,
        malikse: users.malikse || 0,
      },
      properties: { total: propertyCounts.reduce((sum, row) => sum + row.count, 0), draft: properties.draft || 0, pending: properties.pending || 0, advisorPending: properties.pending || 0, verifierPending: properties.advisor_verified || 0, corrections: properties.correction_required || 0, verified: properties.verified || 0, rejected: properties.rejected || 0 },
      deals: { active: activeDeals },
      financials: { commissionEarned },
      verification: { pendingKyc, recentVerified }
    };
    })().then(value => { summaryCache = { value, expires: Date.now() + 5000 }; return value; }).finally(() => { summaryWork = undefined; });
    res.json(await summaryWork);
  } catch (error: any) {
    res.status(error?.status === 503 ? 503 : 500).json({ message: error?.status === 503 ? error.message : "An unexpected server error occurred" });
  }
});

function recentApprovalFilter() {
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  return { verificationHistory: { $elemMatch: { action: "approve", toStatus: "verified", at: { $gte: since } } } };
}

const reviewStatuses = ["pending", "advisor_verified"];
const ownerSourceOnly = { listingSource: { $nin: ["agent", "malikse"] } };
const publishedOwnerOnly = {
  ...ownerSourceOnly,
  status: "verified",
  reservedDealId: null,
  "badges.fullyVerified": true,
  "advisorReview.decision": { $ne: "reject" },
  "verifierReview.decision": "approve",
};
const publishedAnySource = {
  status: "verified",
  reservedDealId: null,
  $or: [
    publishedOwnerOnly,
    { listingSource: { $in: ["agent", "malikse"] } },
  ],
};
const verifierQueue = { ...ownerSourceOnly, $or: [{ status: "advisor_verified" }, { status: "pending", assignedVerifierId: { $ne: null } }] };
const advisorQueue = { ...ownerSourceOnly, status: "pending", assignedVerifierId: null };
const pendingIdentityFilter: any = { role: { $in: ["user", "agent"] }, kycStatus: { $in: ["pending", "submitted"] } };

router.get("/dashboard/website-summary", authGuard, roleGuard("admin"), async (_req, res) => {
  try {
    const [properties, pendingKyc, roleCounts, tickets] = await Promise.all([
      Property.aggregate([
        ...enabledOwnerStages(),
        { $facet: {
          advisor: [{ $match: advisorQueue }, { $count: "count" }],
          verifier: [{ $match: verifierQueue }, { $count: "count" }],
          verified: [{ $match: publishedAnySource }, { $count: "count" }],
          ownerLive: [{ $match: publishedOwnerOnly }, { $count: "count" }],
          agentLive: [{ $match: { status: "verified", reservedDealId: null, listingSource: "agent" } }, { $count: "count" }],
          malikseLive: [{ $match: { status: "verified", reservedDealId: null, listingSource: "malikse" } }, { $count: "count" }],
          recent: [{ $match: recentApprovalFilter() }, { $count: "count" }],
        } },
      ]).option({ maxTimeMS: 5000 }),
      User.countDocuments(pendingIdentityFilter).maxTimeMS(5000),
      User.aggregate<{ _id: string; count: number }>([
        { $group: { _id: "$role", count: { $sum: 1 } } },
      ]).option({ maxTimeMS: 5000 }),
      SupportTicket.aggregate([
        { $match: { status: "open", channel: { $ne: "verifier_chat" } } },
        { $group: { _id: null, open: { $sum: 1 }, reports: { $sum: { $cond: [
          { $in: ["$referenceKind", ["property", "conversation", "user"]] }, 1, 0,
        ] } } } },
      ]).option({ maxTimeMS: 5000 }),
    ]);
    const [counts] = properties;
    const byRole = Object.fromEntries(roleCounts.map((row) => [row._id, row.count]));
    res.set("Cache-Control", "private, no-store").json({
      users: {
        clients: byRole.user ?? 0,
        agents: byRole.agent ?? 0,
        advisors: byRole.advisor ?? 0,
        verifiers: byRole.verifier ?? 0,
        malikse: byRole.malikse ?? 0,
      },
      properties: {
        advisorPending: counts.advisor[0]?.count ?? 0,
        verifierPending: counts.verifier[0]?.count ?? 0,
        verified: counts.verified[0]?.count ?? 0,
        bySource: {
          owner: counts.ownerLive[0]?.count ?? 0,
          agent: counts.agentLive[0]?.count ?? 0,
          malikse: counts.malikseLive[0]?.count ?? 0,
        },
      },
      verification: { pendingKyc, recentVerified: properties[0].recent[0]?.count ?? 0 },
      support: { open: tickets[0]?.open ?? 0, reports: tickets[0]?.reports ?? 0 },
    });
  } catch {
    res.status(503).json({ message: "Dashboard counts are temporarily unavailable." });
  }
});

const escapeSearchText = (value: string) => value.replace(/[.*+?^$\{\}()|[\]\\]/g, "\\$&");

// GET /admin/properties (for queues)
router.get("/properties", authGuard, roleGuard("admin"), async (req, res) => {
  try {
    const { status } = req.query;
    if (status !== undefined && (typeof status !== "string" || !["draft", "queued", "pending", "advisor_verified", "correction_required", "rejected", "verified", "sold"].includes(status))) return res.status(400).json({ message: "Invalid property status" });
    const view = req.query.view;
    if (view !== undefined && (status !== undefined || !["awaiting", "advisor_queue", "verifier_queue", "recent", "history"].includes(String(view)) || typeof view !== "string")) {
      return res.status(400).json({ message: "Invalid property view" });
    }
    const rawSource = typeof req.query.listingSource === "string" ? req.query.listingSource.trim().toLowerCase() : "";
    if (rawSource && !["all", "owner", "agent", "malikse"].includes(rawSource)) {
      return res.status(400).json({ message: "Invalid listing source filter" });
    }
    const sourceFilter = listingSourceMatch(rawSource);
    const baseQuery: Record<string, unknown> = view === "recent" ? recentApprovalFilter()
      : view === "awaiting" ? { status: { $in: reviewStatuses }, ...ownerSourceOnly }
      : view === "advisor_queue" ? advisorQueue
      : view === "verifier_queue" ? verifierQueue
      : view === "history" ? { "verificationHistory.action": { $in: ["approve", "reject", "correction", "moderated", "direct_published_agent", "direct_published_malikse"] } }
      : status ? { status } : {};
    const query = Object.keys(sourceFilter).length ? { $and: [baseQuery, sourceFilter] } : baseQuery;

    const search = req.query.search ?? "";
    if (typeof search !== "string" || search.length > 120) {
      return res.status(400).json({ message: "Search must be at most 120 characters." });
    }
    const term = search.trim();
    let match: Record<string, unknown> = query;
    if (term) {
      const pattern = new RegExp(escapeSearchText(term), "i");
      const fields = ["title", "type", "location.block", "location.district", "location.state", "location.pincode"];
      const searches: Record<string, unknown>[] = fields.map(field => ({ [field]: pattern }));
      if (/^[a-f\d]{24}$/i.test(term)) searches.push({ _id: new Types.ObjectId(term) });
      match = { $and: [query, { $or: searches }] };
    }
    if (req.query.page !== undefined) {
      const page = Number(req.query.page);
      const limit = Number(req.query.limit ?? 20);
      const offset = (page - 1) * limit;
      if (typeof req.query.page !== "string" || !Number.isSafeInteger(page) || page < 1 ||
          !Number.isSafeInteger(offset) || req.query.cursor !== undefined) {
        return res.status(400).json({ message: "Invalid property page." });
      }
      const [result] = await Property.aggregate([
        { $match: match },
        { $sort: { createdAt: -1, _id: -1 } },
        ...enabledOwnerStages(true),
        { $facet: {
          items: [{ $skip: offset }, { $limit: limit },
            { $project: Object.fromEntries(listFields.split(" ").map(field => [field, 1])) }],
          count: [{ $count: "total" }],
        } },
      ]).option({ maxTimeMS: 5000 });
      return res.json({ items: result.items, total: result.count[0]?.total ?? 0 });
    }
    const properties = await readAggregatePage(Property, [
      { $match: match }, ...enabledOwnerStages(true),
      { $project: Object.fromEntries(listFields.split(" ").map(field => [field, 1])) },
    ], req, res);
    res.json(properties);
  } catch (error: any) {
    res.status(error?.status === 503 ? 503 : 500).json({ message: error?.status === 503 ? error.message : "An unexpected server error occurred" });
  }
});

// GET /admin/users
const userDirectoryFields = "name mobile email role createdAt isVerifiedIdentity demoKycComplete isSuspended kycStatus kycSubmittedAt kycDetails kycDocuments kycAssignedVerifierId kycDecision identityReview deletionRequestedAt";

router.get("/users", authGuard, roleGuard("admin"), async (req, res) => {
  try {
    const roleParam = typeof req.query.role === "string" ? req.query.role.trim().toLowerCase() : "";
    if (roleParam && !["all", "user", "agent", "malikse"].includes(roleParam)) {
      return res.status(400).json({ message: "Invalid account role filter." });
    }
    const roleMatch: Record<string, any> =
      roleParam === "user" || roleParam === "agent" || roleParam === "malikse"
        ? { role: roleParam }
        : { role: { $in: ["user", "agent", "malikse"] } };

    if (req.query.page === undefined) {
      const users = await readPage(User.find(req.query.view === "pending_kyc" ? pendingIdentityFilter : roleMatch)
        .select(userDirectoryFields), req, res);
      return res.json(users);
    }

    const page = Number(req.query.page);
    const { filter = "all", sort = "new", search = "" } = req.query;
    if (typeof req.query.page !== "string" || !Number.isSafeInteger(page) || page < 1 ||
        typeof search !== "string" || search.length > 120 || typeof filter !== "string" ||
        !["all", "verified", "no_kyc", "pending_kyc", "suspended"].includes(filter) ||
        typeof sort !== "string" || !["new","old","az"].includes(sort)) {
      return res.status(400).json({ message: "Invalid account directory filters." });
    }

    const verified = { $or: [{ kycStatus: "approved" }, { isVerifiedIdentity: true }] };
    const pending = { kycStatus: { $in: ["pending", "submitted"] } };
    const noKyc = { kycStatus: { $in: ["not_submitted", null] }, isVerifiedIdentity: { $ne: true }, "kycDocuments.0": { $exists: false } };
    const suspended = { isSuspended: true };
    const filters = { all: {}, verified, pending_kyc: pending, no_kyc: noKyc, suspended };
    const term = search.trim();
    const regex = new RegExp(escapeSearchText(term), "i");
    const digits = term.replace(/[\s()+-]/g, "").replace(/^91(?=\d{10}$)/, "");
    const matching: any = {
      ...roleMatch,
      $and: [filters[filter as keyof typeof filters], ...(term ? [{ $or: [
        { name: regex }, { email: regex }, { mobile: /^\d+$/.test(digits) ? new RegExp(digits) : regex },
      ] }] : [])],
    };
    const sortFields: Record<string, 1 | -1> = sort === "az" ? { name: 1, _id: 1 } as const :
      sort === "old" ? { createdAt: 1, _id: 1 } as const : { createdAt: -1, _id: -1 } as const;
    const [total, counts] = await Promise.all([
      User.countDocuments(matching).maxTimeMS(5000),
      User.aggregate([{ $match: roleMatch }, { $facet: {
        all: [{ $count: "count" }], verified: [{ $match: verified }, { $count: "count" }],
        pending: [{ $match: pending }, { $count: "count" }], noKyc: [{ $match: noKyc }, { $count: "count" }],
        suspended: [{ $match: suspended }, { $count: "count" }],
      } }]).option({ maxTimeMS: 5000 }),
    ]);
    const limit = 15;
    const current = Math.min(page, Math.max(1, Math.ceil(total / limit)));
    const query = User.find(matching).select(userDirectoryFields).sort(sortFields).skip((current - 1) * limit).limit(limit).maxTimeMS(5000);
    if (sort === "az") query.collation({ locale: "en", strength: 2 });
    const items = await query.lean();
    return res.json({ items, total, page: current, counts: Object.fromEntries(
      Object.entries(counts[0]).map(([key, value]) => [key, (value as { count: number }[])[0]?.count ?? 0])
    ) });
  } catch {
    return res.status(503).json({ message: "Could not load user accounts." });
  }
});

// GET /admin/users/:userId/properties
router.get("/users/:userId/properties", authGuard, roleGuard("admin"), async (req, res) => {
  try {
    const properties = await readPage(Property.find({ ownerId: req.params.userId }).select(listFields), req, res);
    res.json(properties);
  } catch (error: any) {
    res.status(error?.status === 503 ? 503 : 500).json({ message: error?.status === 503 ? error.message : "An unexpected server error occurred" });
  }
});

// Admin identity decision (direct override or verification review)
router.put("/users/:userId/identity", authGuard, roleGuard("admin"), async (req: any, res) => {
  const { approved, notes } = req.body;
  if (typeof approved !== "boolean" || typeof notes !== "string" || notes.trim().length < 10 || notes.length > 2000) {
    return res.status(400).json({ message: "Provide an approval decision and review notes (10–2000 characters)" });
  }
  try {
    const nextStatus = approved ? "approved" : req.body.correctionRequired === true ? "correction_required" : "rejected";
    const now = new Date();
    const user = await User.findOneAndUpdate(
      {
        _id: req.params.userId,
        role: { $in: ["user", "agent"] },
        "kycDocuments.0": { $exists: true },
        ...(approved ? { isSuspended: { $ne: true }, isActive: { $ne: false }, deletionRequestedAt: { $exists: false } } : {}),
      },
      {
        $push: {
          administrativeHistory: { actorId: req.user.id, action: "identity_review", reason: notes.trim(), at: now, value: approved },
          kycHistory: { actorId: String(req.user.id), actorRole: "admin", action: nextStatus, notes: notes.trim(), at: now },
        },
        $set: {
          isVerifiedIdentity: approved,
          demoKycComplete: false,
          kycStatus: nextStatus,
          kycDecision: nextStatus,
          ...(approved ? {} : { kycAssignedVerifierId: null, kycAssignedAt: null }),
          identityReview: { reviewerId: req.user.id, reviewedAt: now, notes: notes.trim() },
        },
        $inc: { kycRevision: 1 },
      },
      { returnDocument: "after", runValidators: true }
    );
    if (!user) return res.status(404).json({ message: "Active user not found" });
    const kycObjectIds = (user.kycDocuments || [])
      .filter((id: string) => isValidObjectId(id))
      .map((id: string) => new Types.ObjectId(id));
    if (kycObjectIds.length) {
      await DocumentDownload.deleteMany({ documentId: { $in: kycObjectIds } }).catch(() => {});
    }
    const notifTitle =
      nextStatus === "approved"
        ? "KYC Verified"
        : nextStatus === "correction_required"
          ? "KYC Updates Required"
          : "KYC Verification Declined";
    const notifBody =
      nextStatus === "approved"
        ? "An administrator approved your identity verification."
        : nextStatus === "correction_required"
          ? `Please review and resubmit your KYC documents: ${notes.trim()}`
          : `Your KYC verification was declined: ${notes.trim()}`;
    void sendNotifications([
      {
        recipient: user._id,
        title: notifTitle,
        body: notifBody,
        data: { kind: "kyc", id: String(user._id), actorId: String(req.user.id), eventType: `kyc.${nextStatus}` },
      },
    ]).catch(() => {});
    return res.json({ id: user._id, isVerifiedIdentity: user.isVerifiedIdentity });
  } catch { return res.status(503).json({ message: "Could not save identity review" }); }
});

// Toggle user suspension
router.put("/users/:userId/suspend", authGuard, roleGuard("admin"), async (req, res) => {
  try {
    const user = await User.findById(req.params.userId);
    if (!user || !["user", "agent"].includes(user.role)) return res.status(404).json({ message: "User not found" });
    if (req.body?.isSuspended !== undefined && typeof req.body.isSuspended !== "boolean") return res.status(400).json({ message: "isSuspended must be a boolean" });
    // Legacy callers may omit the field; current clients send the desired state.
    const isSuspended = req.body?.isSuspended ?? !user.isSuspended;
    if (user.deletionRequestedAt) {
      return res.status(409).json({ message: "Cannot change suspension for an account with a pending deletion request." });
    }
    if (req.body?.reason !== undefined && typeof req.body.reason !== "string") {
      return res.status(400).json({ message: "Suspension reason must be a string." });
    }
    const cleanReason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
    if (cleanReason.length < 5 || cleanReason.length > 2000) {
      return res.status(400).json({ message: "Provide a suspension reason between 5 and 2000 characters." });
    }
    const result = await User.updateOne(
      { _id: user._id, role: { $in: ["user", "agent"] }, deletionRequestedAt: { $exists: false } },
      {
        $set: { isSuspended },
        $push: { administrativeHistory: {
          actorId: (req as any).user.id, action: "suspension", value: isSuspended,
          reason: cleanReason,
          at: new Date(),
        } },
        ...(isSuspended ? { $inc: { sessionVersion: 1 }, $unset: { refreshTokenHash: 1, refreshTokenExpiresAt: 1 } } : {}),
      }
    );
    if (!result.matchedCount) return res.status(409).json({ message: "Account changed or has a pending deletion request. Reload and try again." });
    res.json({ id: user._id, isSuspended });
  } catch (error: any) {
    res.status(error?.status === 503 ? 503 : 500).json({ message: error?.status === 503 ? error.message : "An unexpected server error occurred" });
  }
});

// Switch user account strictly between Client ("user") and Agent ("agent")
router.put("/users/:userId/role", authGuard, roleGuard("admin"), async (req: any, res) => {
  const nextRole = req.body?.role;
  if (nextRole !== "user" && nextRole !== "agent") {
    return res.status(400).json({ message: "Role must be either user (Client) or agent (Agent)." });
  }
  const cleanReason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
  if (cleanReason.length < 5 || cleanReason.length > 2000) {
    return res.status(400).json({ message: "Provide a reason between 5 and 2000 characters." });
  }
  try {
    const existing = await User.findById(req.params.userId)
      .select("role name isSuspended deletionRequestedAt")
      .lean();
    if (!existing) return res.status(404).json({ message: "User not found" });
    if (!["user", "agent"].includes(existing.role)) {
      return res.status(403).json({ message: "Only Client and Agent accounts can be switched between each other." });
    }
    if (existing.deletionRequestedAt) {
      return res.status(409).json({ message: "Cannot change the role of an account with a pending deletion request." });
    }
    if (existing.isSuspended) {
      return res.status(409).json({ message: "Restore this suspended account before changing its role." });
    }
    if (existing.role === nextRole) {
      return res.json({
        id: existing._id,
        role: existing.role,
        changed: false,
        liveMovedToAgent: 0,
        inProcessDiscarded: 0,
        unpublishedDraftsReset: 0,
      });
    }

    const previousRole = existing.role as "user" | "agent";
    let updated: any = null;
    let liveMovedToAgent = 0;
    let inProcessDiscarded = 0;
    let unpublishedDraftsReset = 0;
    const discardedPhotoNames = new Set<string>();
    const discardedLocalDocNames = new Set<string>();
    const staffDiscardNotices: Array<{ recipient: Types.ObjectId; title: string; body: string; id: string }> = [];
    const session = await startSession();
    try {
      await session.withTransaction(async () => {
        liveMovedToAgent = 0;
        inProcessDiscarded = 0;
        unpublishedDraftsReset = 0;
        discardedPhotoNames.clear();
        discardedLocalDocNames.clear();
        staffDiscardNotices.length = 0;

        updated = await User.findOneAndUpdate(
          {
            _id: existing._id,
            role: previousRole,
            isSuspended: { $ne: true },
            deletionRequestedAt: { $exists: false },
          },
          {
            $set: { role: nextRole },
            $inc: { sessionVersion: 1 },
            $unset: { refreshTokenHash: 1, refreshTokenExpiresAt: 1 },
            $push: {
              administrativeHistory: {
                actorId: req.user.id,
                action: "role_change",
                value: nextRole,
                reason: cleanReason,
                at: new Date(),
              },
            },
          },
          { returnDocument: "after", runValidators: true, session }
        );
        if (!updated) {
          throw Object.assign(new Error("Account changed while saving. Reload and try again."), { status: 409 });
        }

        if (previousRole === "user" && nextRole === "agent") {
          // 1. Move already-live verified Owner listings into the Agent section and clear
          // MalikSe property verification badges because Agent listings are never marked
          // verified by MalikSe (while keeping account identity verification intact).
          const moveRes = await Property.updateMany(
            {
              ownerId: updated._id,
              status: "verified",
              listingSource: { $nin: ["agent", "malikse"] },
              "badges.fullyVerified": true,
              "verifierReview.decision": "approve",
              "advisorReview.decision": { $ne: "reject" },
            },
            {
              $set: {
                listingSource: "agent",
                "badges.fullyVerified": false,
                "badges.documentsChecked": false,
                "badges.siteVisited": false,
                "badges.lawyerReviewed": false,
              },
              $inc: { __v: 1 },
              $push: {
                verificationHistory: historyEvent(req.user, "verified", "verified", "source_switched_to_agent", {
                  previousSource: "owner",
                  nextSource: "agent",
                  preservedVerification: false,
                  reason: cleanReason,
                }),
              },
            },
            { session }
          );
          liveMovedToAgent = moveRes.modifiedCount ?? 0;

          // 2. Automatically discard in-process Owner review listings ("queued", "pending", "advisor_verified")
          // because the account role switched to Agent. Remove linked docs/records atomically inside
          // the transaction and defer file binary deletion until after commit.
          const inProcess = await Property.find({
            ownerId: updated._id,
            status: { $in: ["queued", "pending", "advisor_verified"] },
          })
            .select("_id title referenceCode status assignedAdvisorId assignedVerifierId media.photos")
            .session(session)
            .lean();

          if (inProcess.length > 0) {
            const discardIds = inProcess.map(item => item._id);
            for (const item of inProcess) {
              const titleText = Array.from(item.title || item.referenceCode || "Property listing").slice(0, 80).join("");
              for (const url of item.media?.photos || []) {
                try {
                  const base = path.basename(new URL(String(url)).pathname);
                  if (/^[a-f0-9-]{36}\.(jpg|png|webp)$/i.test(base)) discardedPhotoNames.add(base);
                } catch {}
              }
              for (const staffId of [item.assignedAdvisorId, item.assignedVerifierId]) {
                if (staffId) {
                  staffDiscardNotices.push({
                    recipient: staffId as Types.ObjectId,
                    title: "Listing removed from review queue",
                    body: `"${titleText}" was discarded because the owner account was switched to Agent.`,
                    id: String(item._id),
                  });
                }
              }
            }

            const docs = await PropertyDocument.find({ propertyId: { $in: discardIds } })
              .select("_id fileUrl")
              .session(session)
              .lean();
            if (docs.length > 0) {
              const docIds = docs.map(d => d._id);
              const cleanupAt = new Date(Date.now() + 30_000);
              for (const doc of docs) {
                if (typeof doc.fileUrl === "string" && doc.fileUrl.startsWith("gridfs:")) {
                  const fileIdStr = doc.fileUrl.slice(7);
                  if (isValidObjectId(fileIdStr)) {
                    await FileCleanup.updateOne(
                      { _id: `documents:${fileIdStr}` },
                      {
                        $setOnInsert: {
                          bucket: "documents",
                          fileId: new Types.ObjectId(fileIdStr),
                          nextAttemptAt: cleanupAt,
                          attempts: 0,
                        },
                      },
                      { upsert: true, session }
                    );
                  }
                } else if (typeof doc.fileUrl === "string" && doc.fileUrl.trim()) {
                  const name = path.basename(doc.fileUrl);
                  if (name && name !== "." && name !== "..") discardedLocalDocNames.add(name);
                }
              }
              await DocumentDownload.deleteMany({ documentId: { $in: docIds } }, { session });
              await PropertyDocument.deleteMany({ _id: { $in: docIds } }, { session });
            }

            await Inquiry.deleteMany({ propertyId: { $in: discardIds } }, { session });
            await Engagement.deleteMany({ propertyId: { $in: discardIds } }, { session });
            await SiteVisit.deleteMany({ propertyId: { $in: discardIds } }, { session });
            await User.updateMany(
              { wishlist: { $in: discardIds } },
              { $pull: { wishlist: { $in: discardIds } } },
              { session }
            );
            const delRes = await Property.deleteMany(
              {
                _id: { $in: discardIds },
                ownerId: updated._id,
                status: { $in: ["queued", "pending", "advisor_verified"] },
              },
              { session }
            );
            inProcessDiscarded = delRes.deletedCount ?? 0;
          }
        } else if (previousRole === "agent" && nextRole === "user") {
          // On Agent -> Client downgrade, convert unpublished Agent drafts/corrections back to
          // Owner source so they do not stay hidden or bypass review when later submitted.
          // Live verified listings remain marked "agent" for an honest audit trail.
          for (const st of ["draft", "correction_required"] as const) {
            const resetResult = await Property.updateMany(
              { ownerId: updated._id, listingSource: "agent", status: st },
              {
                $set: { listingSource: "owner" },
                $inc: { __v: 1 },
                $push: {
                  verificationHistory: historyEvent(req.user, st, st, "source_reset_on_downgrade", {
                    previousSource: "agent",
                    nextSource: "owner",
                    reason: cleanReason,
                  }),
                },
              },
              { session }
            );
            unpublishedDraftsReset += resetResult.modifiedCount ?? 0;
          }
        }
      });
    } finally {
      await session.endSession();
    }

    if (liveMovedToAgent > 0 || inProcessDiscarded > 0) {
      invalidatePublicResponses();
      await markRegionCountsDirty().catch(() => {});
    }

    // Best-effort post-commit cleanup for discarded photos & legacy local documents.
    if (discardedPhotoNames.size > 0) {
      void (async () => {
        for (const name of discardedPhotoNames) {
          try {
            const stillReferenced = await Property.exists({
              "media.photos": { $regex: `/property-photos/${name.replace(/\./g, "\\.")}(?:\\?|$)` },
            });
            if (!stillReferenced) await discardPropertyPhoto(name);
          } catch {}
        }
      })();
    }
    if (discardedLocalDocNames.size > 0) {
      const legacyUploadDir = path.resolve(__dirname, "../../uploads");
      void (async () => {
        for (const name of discardedLocalDocNames) {
          try {
            await fs.unlink(path.join(legacyUploadDir, name)).catch(() => {});
          } catch {}
        }
      })();
    }

    const roleLabel = nextRole === "agent" ? "Agent" : "Client";
    const portalLabel = nextRole === "agent" ? "Staff" : "Client";
    const detailParts: string[] = [];
    if (liveMovedToAgent > 0) {
      detailParts.push(
        `${liveMovedToAgent} live ${liveMovedToAgent === 1 ? "listing moved" : "listings moved"} to the Agent section with existing verification intact.`
      );
    }
    if (inProcessDiscarded > 0) {
      detailParts.push(
        `${inProcessDiscarded} in-process ${inProcessDiscarded === 1 ? "submission was" : "submissions were"} discarded because your account role changed.`
      );
    }
    if (unpublishedDraftsReset > 0) {
      detailParts.push(
        `${unpublishedDraftsReset} unpublished ${unpublishedDraftsReset === 1 ? "draft was" : "drafts were"} switched to standard Owner review.`
      );
    }

    void sendNotifications([
      {
        recipient: updated._id,
        title: `Account role updated to ${roleLabel}`,
        body: `An administrator changed your account to ${roleLabel}. Please sign in again through the ${portalLabel} portal.${
          detailParts.length ? " " + detailParts.join(" ") : ""
        }`,
        data: { kind: "account", id: String(updated._id), actorId: String(req.user.id), eventType: "role_change" },
      },
      ...staffDiscardNotices.map(notice => ({
        recipient: notice.recipient,
        title: notice.title,
        body: notice.body,
        data: { kind: "account", id: String(updated._id), actorId: String(req.user.id), eventType: "review_discarded" },
      })),
    ]).catch(() => {});

    return res.json({
      id: updated._id,
      role: updated.role,
      previousRole,
      changed: true,
      liveMovedToAgent,
      inProcessDiscarded,
      unpublishedDraftsReset,
    });
  } catch (error: any) {
    if (error?.status === 409) return res.status(409).json({ message: error.message });
    return res.status(error?.status === 503 ? 503 : 500).json({
      message: error?.status === 503 ? error.message : "Could not update account role.",
    });
  }
});

// Toggle staff active status
async function updateStaffStatus(req: any, res: Response) {
  try {
    if (req.method === "PATCH" && typeof req.body?.active !== "boolean") {
      return res.status(400).json({ message: "Choose an active status." });
    }
    const staff = await User.findById(req.params.staffId);
    if (!staff || !["advisor", "verifier"].includes(staff.role)) return res.status(404).json({ message: "Staff not found" });
    if (req.body?.isActive !== undefined && typeof req.body.isActive !== "boolean") return res.status(400).json({ message: "isActive must be a boolean" });
    staff.isActive = req.method === "PATCH" ? req.body.active : req.body?.isActive ?? !staff.isActive;
    staff.administrativeHistory.push({ actorId: req.user.id, action: "staff_status", value: staff.isActive, reason: typeof req.body.reason === "string" ? req.body.reason.slice(0, 2000) : "Administrator changed staff status", at: new Date() });
    await staff.save();
    // Retry assignment cleanup even if a previous request saved the state but
    // failed before releasing assignments. The assignment filter makes it safe.
    if (!staff.isActive) {
      const field = staff.role === "advisor" ? "assignedAdvisorId" : "assignedVerifierId";
      const status = "pending";
      await Property.updateMany({ [field]: staff._id, status }, {
        $unset: { [field]: 1 }, $inc: { __v: 1 },
        $push: { verificationHistory: historyEvent(req.user, status, status, "reviewer_deactivated", { staffId: staff._id }) },
      });
      if (staff.role === "verifier") {
        await SiteVisit.updateMany(
          { assignedVerifierId: staff._id, status: { $in: ["pending", "requested"] }, staffId: null },
          { $unset: { assignedVerifierId: 1 } }
        );
      }
    }
    res.json({ id: staff._id, name: staff.name, role: staff.role, isActive: staff.isActive });
  } catch (error: any) {
    res.status(error?.status === 503 ? 503 : 500).json({ message: error?.status === 503 ? error.message : "An unexpected server error occurred" });
  }
}

router.put("/staff/:staffId/status", authGuard, roleGuard("admin"), updateStaffStatus);
router.patch("/staff/:staffId", authGuard, roleGuard("admin"), updateStaffStatus);

router.post("/staff/:staffId/reset-password", authGuard, roleGuard("admin"), async (req, res, next) => {
  try {
    const password = req.body?.password;
    const passwordError = validateNewPassword(password, "advisor");
    if (passwordError) {
      return res.status(400).json({ message: passwordError });
    }
    const result = await User.updateOne({ _id: req.params.staffId, ...staffAccountFilter }, {
      $set: { passwordHash: await bcrypt.hash(password, 10) },
      $inc: { sessionVersion: 1 },
      $unset: { refreshTokenHash: 1, refreshTokenExpiresAt: 1 },
    });
    if (!result.matchedCount) return res.status(404).json({ message: "Staff member not found." });
    return res.sendStatus(204);
  } catch (error) { next(error); }
});

// Get user transactions
router.get("/users/:userId/transactions", authGuard, roleGuard("admin"), async (req, res) => {
  try {
    const [inquiries, deals] = await Promise.all([
      readNamedPage(Inquiry.find({ $or: [{ buyerId: req.params.userId }, { sellerId: req.params.userId }] }).select("propertyId status offerAmount createdAt").populate("propertyId", "title price type location"), req, "inquiries"),
      readNamedPage(Deal.find({ $or: [{ buyerId: req.params.userId }, { ownerId: req.params.userId }] }).populate("propertyId", "title price type location"), req, "deals"),
    ]);
    res.json({ inquiries: inquiries.items, deals: deals.items, nextInquiries: inquiries.nextCursor, nextDeals: deals.nextCursor });
  } catch (error: any) {
    res.status(error?.status === 503 ? 503 : 500).json({ message: error?.status === 503 ? error.message : "An unexpected server error occurred" });
  }
});

// Get staff workload
router.get("/staff/:staffId/workload", authGuard, roleGuard("admin"), async (req, res) => {
  try {
    const staffId = req.params.staffId;
    const [assigned, history] = await Promise.all([
      readNamedPage(Property.find({ $or: [{ assignedAdvisorId: staffId }, { assignedVerifierId: staffId }] }).select("title status createdAt location"), req, "assigned"),
      readNamedPage(Property.find({ verificationHistory: { $elemMatch: { actorId: staffId, action: { $in: ["approve", "correction", "reject"] } } } }).select("title status createdAt location"), req, "history"),
    ]);
    res.json({ assigned: assigned.items, history: history.items, nextAssigned: assigned.nextCursor, nextHistory: history.nextCursor });
  } catch (error: any) {
    res.status(error?.status === 503 ? 503 : 500).json({ message: error?.status === 503 ? error.message : "An unexpected server error occurred" });
  }
});

// Moderate or unpublish a reported property
router.put("/properties/:propertyId/moderate", authGuard, roleGuard("admin"), async (req: any, res) => {
  try {
    const { action, reason } = req.body ?? {};
    if (action !== "unpublish" && action !== "reject" && action !== "restore") {
      return res.status(400).json({ message: "Choose unpublish, reject, or restore action." });
    }
    if (typeof reason !== "string" || reason.trim().length < 5 || reason.trim().length > 2000) {
      return res.status(400).json({ message: "Provide a moderation reason (5-2000 characters)." });
    }
    const property = await Property.findById(req.params.propertyId);
    if (!property) return res.status(404).json({ message: "Property not found" });
    if (action === "restore") {
      if (!["agent", "malikse"].includes(property.listingSource || "")) {
        return res.status(409).json({ message: "Owner listings must complete Advisor and Verifier review to publish." });
      }
      if (property.status !== "correction_required") {
        return res.status(409).json({ message: "Only unpublished listings awaiting correction can be restored." });
      }
      const owner = await User.findById(property.ownerId)
        .select("role isSuspended isActive deletionRequestedAt isVerifiedIdentity demoKycComplete")
        .lean();
      if (!owner || owner.isSuspended || owner.isActive === false || owner.deletionRequestedAt) {
        return res.status(409).json({ message: "Cannot restore a listing whose owner account is suspended, inactive, or pending deletion." });
      }
      if (owner.role !== property.listingSource) {
        return res.status(409).json({ message: "Listing source no longer matches the owner account role." });
      }
      if (property.listingSource === "agent" && !identityApproved(owner)) {
        return res.status(409).json({ message: "Cannot restore an Agent listing while the owner's KYC is not approved." });
      }
      const isFirstPublish = !property.firstPublishedAt;
      const now = new Date();
      const updated = await transition(
        property,
        {
          status: "verified",
          firstPublishedAt: property.firstPublishedAt || now,
          directPublishedAt: now,
          rejectionReason: "",
        },
        historyEvent(req.user, property.status, "verified", "moderation_restored", { reason: reason.trim() }),
      );
      if (!updated) return res.status(409).json({ message: "Property changed. Refresh and try again." });
      invalidatePublicResponses();
      await markRegionCountsDirty().catch(() => {});
      if (isFirstPublish) {
        void sendNotifications([
          {
            recipient: updated.ownerId,
            ...buildNewListingAlert(updated),
            data: { kind: "property", id: String(updated._id) },
            listingBroadcast: true,
          },
        ]).catch(() => {});
      }
      return res.json({ _id: updated._id, status: updated.status });
    }
    if (property.reservedDealId) {
      return res.status(409).json({ message: "Cannot unpublish or reject a property reserved by an active deal. Cancel or resolve the deal first." });
    }
    const nextStatus = action === "reject" ? "rejected" : "correction_required";
    const updated = await Property.findOneAndUpdate(
      { _id: property._id, __v: property.__v, status: property.status, reservedDealId: null },
      {
        $set: { status: nextStatus, "badges.fullyVerified": false },
        $inc: { __v: 1 },
        $push: { verificationHistory: historyEvent(req.user, property.status, nextStatus, "moderated", { reason: reason.trim() }) },
      },
      { returnDocument: "after", runValidators: true }
    );
    if (!updated) return res.status(409).json({ message: "Property changed or became reserved. Refresh and try again." });
    invalidatePublicResponses();
    await markRegionCountsDirty().catch(() => {});
    return res.json({ _id: updated._id, status: updated.status });
  } catch (error: any) {
    return res.status(error?.status === 503 ? 503 : 500).json({ message: error?.status === 503 ? error.message : "Could not moderate property." });
  }
});

// Get property audit
router.get("/properties/:propertyId/audit", authGuard, roleGuard("admin"), async (req, res) => {
  try {
    const prop = await Property.findById(req.params.propertyId).select("verificationHistory documents");
    if (!prop) return res.status(404).json({ message: "Property not found" });
    res.json(prop);
  } catch (error: any) {
    res.status(error?.status === 503 ? 503 : 500).json({ message: error?.status === 503 ? error.message : "An unexpected server error occurred" });
  }
});

export default router;
