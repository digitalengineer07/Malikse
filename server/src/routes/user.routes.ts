import { sharePending } from "../services/sharePending";
import { readPage, listFields, pageInput, cursorFor } from "../services/pagination";
import express from "express";
import { User } from "../models/User.model";
import { Property } from "../models/Property.model";
import { authGuard, wishlistAuthGuard, AuthRequest, roleGuard } from "../middleware/auth.middleware";
import { isValidObjectId, Types } from "mongoose";
import { Deal } from "../models/Deal.model";
import { publicUser } from "../services/security";
import { publicFields } from "../services/propertyWorkflow";
import { publishedFilter, enabledOwnerStages } from "../services/marketplace";
import { replicaReadPreference } from "../services/readReplica";

const router = express.Router();
const elapsedMs = (started: number) => Math.round((performance.now() - started) * 10) / 10;
function logSlowUserRead(route: string, res: express.Response, stages: Record<string, number>) {
  const totalMs = (res.locals.authMs || 0) + Object.values(stages).reduce((sum, value) => sum + value, 0);
  if (totalMs < 200) return;
  console.warn(JSON.stringify({ event: "slow_user_read", route, requestId: res.locals.requestId,
    authMs: res.locals.authMs, ...stages }));
}

// Staff directory of registered users (Advisor, Verifier, Admin)
router.get("/directory", authGuard, roleGuard("advisor", "verifier", "admin"), async (req: AuthRequest, res) => {
  try {
    const search = req.query.search;
    if (search !== undefined && (typeof search !== "string" || search.length > 100)) {
      return res.status(400).json({ message: "Enter a search of up to 100 characters." });
    }
    const roleFilter = req.query.role === "all"
      ? { role: { $in: ["user", "advisor", "verifier"] } }
      : { role: "user" };
    const term = typeof search === "string" ? search.trim() : "";
    const filter: Record<string, unknown> = { ...roleFilter };
    if (term) {
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const prefix = new RegExp("^" + escaped, "i");
      const digits = term.replace(/[\s()+-]/g, "").replace(/^91(?=\d{10}$)/, "");
      filter.$or = [
        { name: new RegExp("(?:^|\\s)" + escaped, "i") },
        { email: prefix },
        ...(/^\d+$/.test(digits) ? [{ mobile: new RegExp("^" + digits) }] : []),
        ...(/^[a-f\d]{24}$/i.test(term) ? [{ _id: term }] : []),
      ];
    }
    const rows = await readPage(
      User.find(filter)
        .select("name mobile email role advisorCode assignedDistricts createdAt isVerifiedIdentity demoKycComplete isSuspended isActive kycStatus")
        .sort({ createdAt: -1 }),
      req,
      res,
    );
    return res.json(rows);
  } catch (err: any) {
    return res.status(err?.status === 503 ? 503 : 500).json({ message: "Could not load user directory." });
  }
});

// Staff view of any user's profile and contact details
router.get("/:userId/details", authGuard, roleGuard("advisor", "verifier", "admin"), async (req: AuthRequest, res) => {
  try {
    if (!isValidObjectId(req.params.userId)) {
      return res.status(400).json({ message: "Invalid user ID" });
    }
    const target = await User.findById(req.params.userId)
      .select("name mobile email role advisorCode assignedDistricts createdAt isVerifiedIdentity demoKycComplete isSuspended isActive kycStatus deletionRequestedAt")
      .lean();
    if (!target) {
      return res.status(404).json({ message: "User not found" });
    }
    if (target.role === "admin" && req.user!.role !== "admin") {
      return res.status(403).json({ message: "Forbidden" });
    }

    const isAdmin = req.user!.role === "admin";
    const propertyQuery: Record<string, unknown> = isAdmin
      ? { ownerId: target._id }
      : {
        ownerId: target._id,
        $or: [
          { status: { $in: ["verified", "sold"] } },
          { assignedAdvisorId: req.user!.id },
          { assignedVerifierId: req.user!.id },
        ],
      };
    const dealQuery: Record<string, unknown> = isAdmin
      ? { $or: [{ buyerId: target._id }, { ownerId: target._id }] }
      : { buyerId: target._id, staffId: req.user!.id };

    const [properties, deals] = await Promise.all([
      Property.find(propertyQuery)
        .select("title type status price location createdAt")
        .sort({ createdAt: -1 })
        .limit(20)
        .lean(),
      Deal.find(dealQuery)
        .select("propertyId offerAmount counterAmount status createdAt")
        .populate("propertyId", "title status price location")
        .sort({ createdAt: -1 })
        .limit(10)
        .lean(),
    ]);

    return res.json({ user: target, properties, deals });
  } catch {
    return res.status(500).json({ message: "Could not load user profile." });
  }
});

// Get User Profile
router.get("/profile", authGuard, async (req: AuthRequest, res) => {
  try {
    res.json(req.account);
  } catch (err) {
    res.status(500).json({ error: "Server error" });
  }
});

// Update User Profile
router.put("/profile", authGuard, async (req: AuthRequest, res) => {
  try {
    const { name, email } = req.body;
    const changes: { name?: string; email?: string } = {};
    if (name !== undefined) {
      if (typeof name !== "string" || name.trim().length < 2 || name.trim().length > 200) return res.status(400).json({ message: "Enter a name between 2 and 200 characters" });
      changes.name = name.trim();
    }
    if (email !== undefined) {
      if (typeof email !== "string" || (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))) return res.status(400).json({ message: "Enter a valid email address or leave it empty" });
      const current = await User.findById(req.user!.id).select("email");
      if (email.trim().toLowerCase() !== (current?.email || "")) return res.status(409).json({ message: "Verify your contact change with OTP, or contact support. Email cannot be changed or removed through profile editing." });
    }
    if (!Object.keys(changes).length) return res.status(400).json({ message: "Provide a name or email to update" });
    const user = await User.findByIdAndUpdate(
      req.user?.id,
      { $set: changes },
      { returnDocument: "after", runValidators: true }
    ).select("-passwordHash -refreshTokenHash");
    if (!user) return res.status(404).json({ message: "User not found" });
    res.json(publicUser(user));
  } catch (err) {
    res.status(500).json({ error: "Server error" });
  }
});

const ownedPage = sharePending<{ rows: unknown[]; nextCursor: string }>();
const wishlistPage = sharePending<any[]>();

// Get User's Listed Properties
router.get("/my-properties", authGuard, async (req: AuthRequest, res) => {
  try {
    const started = performance.now();
    const { limit, filter } = pageInput(req.query);
    const ownerId = req.user!.id;
    const key = JSON.stringify([ownerId, limit, req.query.cursor]);
    const page = await ownedPage(key, async () => {
      const rows = await Property.find({ ownerId }).and([filter])
        .select(listFields).sort({ createdAt: -1, _id: -1 })
        .limit(limit + 1).read(replicaReadPreference()).maxTimeMS(5000).lean();
      return {
        rows: rows.slice(0, limit),
        nextCursor: rows.length > limit ? cursorFor(rows[limit - 1]) : "",
      };
    });
    res.setHeader("X-Next-Cursor", page.nextCursor);
    logSlowUserRead("/users/my-properties", res, { propertyQueryMs: elapsedMs(started) });
    res.json(page.rows);
  } catch (err) {
    res.status(500).json({ error: "Server error" });
  }
});

// Get Wishlist
router.get("/wishlist", wishlistAuthGuard, async (req: AuthRequest, res) => {
  try {
    const { limit } = pageInput(req.query);
    const order = req.wishlistIds!.slice().reverse();
    const anchor = req.query.cursor ? JSON.parse(Buffer.from(String(req.query.cursor), "base64url").toString())[1] : undefined;
    const index = anchor ? order.indexOf(anchor) : -1;
    if (anchor && index < 0) return res.status(400).json({ error: "Saved list changed. Refresh to continue." });
    const ids = order.slice(index + 1, index + 1 + limit);
    const propertyStarted = performance.now();
    const key = JSON.stringify([req.user!.id, ids]);
    const found = await wishlistPage(key, async () => {
      if (!ids.length) return [];
      return Property.aggregate([
        { $match: { ...publishedFilter, _id: { $in: ids.map(id => new Types.ObjectId(id)) } } },
        ...enabledOwnerStages(),
        { $project: Object.fromEntries(publicFields.split(" ").map(field => [field, 1])) },
      ]).read(replicaReadPreference()).option({ maxTimeMS: 5000 }).exec();
    });
    logSlowUserRead("/users/wishlist", res, { propertyQueryMs: elapsedMs(propertyStarted) });
    const byId = new Map(found.map(row => [String(row._id), row]));
    const properties = ids.map(id => byId.get(id)).filter(Boolean);
    res.setHeader("X-Next-Cursor", index + 1 + limit < order.length ? cursorFor({ _id: ids.at(-1), createdAt: new Date(0) }) : "");
    res.json(properties);
  } catch (err) {
    res.status(500).json({ error: "Server error" });
  }
});

// Accept Terms & Conditions before posting or messaging
router.post("/accept-terms", authGuard, async (req: AuthRequest, res) => {
  try {
    const existing = await User.findById(req.user!.id).select("-passwordHash -refreshTokenHash");
    if (!existing) return res.status(404).json({ message: "User not found" });
    if (!existing.termsAcceptedAt) {
      existing.termsAcceptedAt = new Date();
      await existing.save();
    }
    return res.json({ termsAcceptedAt: existing.termsAcceptedAt, user: publicUser(existing) });
  } catch {
    return res.status(500).json({ message: "Could not save terms acceptance" });
  }
});

// List blocked users for 1-to-1 interaction safety
router.get("/blocks", authGuard, async (req: AuthRequest, res) => {
  try {
    const ids = req.account!.blockedUserIds as string[];
    const people = ids.length
      ? await User.find({ _id: { $in: ids } }).select("name role").lean()
      : [];
    const byId = new Map(people.map(person => [String(person._id), person]));
    const blockedUsers = ids.flatMap(id => {
      const person = byId.get(id);
      return person ? [{ _id: id, name: person.name || "User", role: person.role || "user" }] : [];
    });
    return res.json({
      blockedUserIds: blockedUsers.map(entry => entry._id),
      blockedUsers,
    });
  } catch {
    return res.status(500).json({ message: "Could not load blocked users" });
  }
});

// Block a user from 1-to-1 messaging and offers
router.post("/blocks/:targetUserId", authGuard, async (req: AuthRequest, res) => {
  try {
    const targetId = req.params.targetUserId;
    if (typeof targetId !== "string" || !isValidObjectId(targetId)) {
      return res.status(400).json({ message: "Invalid user ID" });
    }
    if (targetId === req.user!.id) {
      return res.status(400).json({ message: "You cannot block your own account" });
    }
    const target = await User.findById(targetId).select("_id role").lean();
    if (!target) return res.status(404).json({ message: "User not found" });
    const updated = await User.findByIdAndUpdate(
      req.user!.id,
      { $addToSet: { blockedUsers: new Types.ObjectId(targetId) } },
      { returnDocument: "after" }
    ).select("blockedUsers").lean();
    if (!updated) return res.status(404).json({ message: "User not found" });
    return res.json({
      blocked: true,
      blockedUserIds: (updated.blockedUsers || []).map((id: any) => String(id)),
    });
  } catch {
    return res.status(500).json({ message: "Could not block user" });
  }
});

// Unblock a previously blocked user
router.delete("/blocks/:targetUserId", authGuard, async (req: AuthRequest, res) => {
  try {
    const targetId = req.params.targetUserId;
    if (typeof targetId !== "string" || !isValidObjectId(targetId)) {
      return res.status(400).json({ message: "Invalid user ID" });
    }
    const updated = await User.findByIdAndUpdate(
      req.user!.id,
      { $pull: { blockedUsers: new Types.ObjectId(targetId) } },
      { returnDocument: "after" }
    ).select("blockedUsers").lean();
    if (!updated) return res.status(404).json({ message: "User not found" });
    return res.json({
      blocked: false,
      blockedUserIds: (updated.blockedUsers || []).map((id: any) => String(id)),
    });
  } catch {
    return res.status(500).json({ message: "Could not unblock user" });
  }
});

// Toggle Wishlist Item
router.get("/wishlist/:propertyId", authGuard, async (req: AuthRequest, res) => {
  if (!isValidObjectId(req.params.propertyId)) return res.status(400).json({ error: "Invalid property ID" });
  try { res.json({ isWishlisted: !!await User.exists({ _id: req.user!.id, wishlist: req.params.propertyId }) }); }
  catch { res.status(503).json({ error: "Could not check saved property" }); }
});
router.post("/wishlist/:propertyId", authGuard, async (req: AuthRequest, res) => {
  try {
    const user = await User.findById(req.user?.id);
    if (!user) return res.status(404).json({ error: "User not found" });

    const propId = req.params.propertyId;
    if (!isValidObjectId(propId)) return res.status(400).json({ error: "Invalid property ID" });
    const isWishlisted = user.wishlist.some(id => id.toString() === propId.toString());

    if (!isWishlisted) {
      const visible = await Property.aggregate([{ $match: { ...publishedFilter, _id: new Types.ObjectId(propId) } }, ...enabledOwnerStages(), { $limit: 1 }, { $project: { _id: 1 } }]).option({ maxTimeMS: 5000 });
      if (!visible.length) return res.status(404).json({ error: "Published property not found" });
    }
    const objectId = new Types.ObjectId(propId);
    const updated = await User.findOneAndUpdate({ _id: user._id, $or: [{ wishlist: objectId }, { $expr: { $lt: [{ $size: "$wishlist" }, 1000] } }] }, [
      { $set: { wishlist: { $cond: [{ $in: [objectId, "$wishlist"] }, { $filter: { input: "$wishlist", as: "id", cond: { $ne: ["$$id", objectId] } } }, { $concatArrays: ["$wishlist", [objectId]] }] } } },
    ], { returnDocument: "after", updatePipeline: true }).select("wishlist").lean();
    if (!updated) return res.status(409).json({ error: "Your saved list is full. Remove a property before adding another." });
    res.json({ success: true, isWishlisted: updated.wishlist.some(id => String(id) === String(objectId)) });
  } catch (err) {
    res.status(500).json({ error: "Server error" });
  }
});

export default router;
