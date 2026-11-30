import { readPage, listFields, pageInput, cursorFor } from "../services/pagination";
import express from "express";
import { User } from "../models/User.model";
import { Property } from "../models/Property.model";
import { authGuard, AuthRequest, roleGuard } from "../middleware/auth.middleware";
import { isValidObjectId, Types } from "mongoose";
import { Deal } from "../models/Deal.model";
import { publicUser } from "../services/security";
import { publicFields } from "../services/propertyWorkflow";
import { publishedFilter, enabledOwnerStages } from "../services/marketplace";
import { replicaReadPreference } from "../services/readReplica";

const router = express.Router();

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
      { new: true, runValidators: true }
    ).select("-passwordHash -refreshTokenHash");
    if (!user) return res.status(404).json({ message: "User not found" });
    res.json(publicUser(user));
  } catch (err) {
    res.status(500).json({ error: "Server error" });
  }
});

// Get User's Listed Properties
router.get("/my-properties", authGuard, async (req: AuthRequest, res) => {
  try {
    const properties = await readPage(Property.find({ ownerId: req.user?.id }).select(listFields).read(replicaReadPreference()), req, res);
    res.json(properties);
  } catch (err) {
    res.status(500).json({ error: "Server error" });
  }
});

// Get Wishlist
router.get("/wishlist", authGuard, async (req: AuthRequest, res) => {
  try {
    const user = await User.findById(req.user?.id).select("wishlist");
    if (!user) return res.status(404).json({ error: "User not found" });
    const { limit } = pageInput(req.query);
    const order = user.wishlist.map(String).reverse();
    const anchor = req.query.cursor ? JSON.parse(Buffer.from(String(req.query.cursor), "base64url").toString())[1] : undefined;
    const index = anchor ? order.indexOf(anchor) : -1;
    if (anchor && index < 0) return res.status(400).json({ error: "Saved list changed. Refresh to continue." });
    const ids = order.slice(index + 1, index + 1 + limit);
    const found = await Property.aggregate([
      { $match: { ...publishedFilter, _id: { $in: ids.map(id => new Types.ObjectId(id)) } } },
      ...enabledOwnerStages(),
      { $project: Object.fromEntries(publicFields.split(" ").map(field => [field, 1])) },
    ]).read(replicaReadPreference()).option({ maxTimeMS: 5000 });
    const byId = new Map(found.map(row => [String(row._id), row]));
    const properties = ids.map(id => byId.get(id)).filter(Boolean);
    res.setHeader("X-Next-Cursor", index + 1 + limit < order.length ? cursorFor({ _id: ids.at(-1), createdAt: new Date(0) }) : "");
    res.json(properties);
  } catch (err) {
    res.status(500).json({ error: "Server error" });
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
    ], { new: true }).select("wishlist").lean();
    if (!updated) return res.status(409).json({ error: "Your saved list is full. Remove a property before adding another." });
    res.json({ success: true, isWishlisted: updated.wishlist.some(id => String(id) === String(objectId)) });
  } catch (err) {
    res.status(500).json({ error: "Server error" });
  }
});

export default router;
