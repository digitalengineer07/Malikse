import { rateLimit } from "express-rate-limit";
import { realtimeTicket } from "../services/realtimeSocket";
import { unreadCount, publishLive } from "../services/realtime";
import { Router } from "express";
import { isObjectIdOrHexString, Types } from "mongoose";
import { authGuard, AuthRequest } from "../middleware/auth.middleware";
import { Notification } from "../models/Notification.model";
import { PushDevice } from "../models/PushDevice.model";
import { genericChatTitle } from "../services/notificationMessage";



const router = Router();
router.use(authGuard);
router.use(rateLimit({ windowMs: 60000, limit: 120, keyGenerator: (req: AuthRequest) => req.user!.id,
  standardHeaders: "draft-8", legacyHeaders: false }));
router.post("/realtime-ticket", (req: AuthRequest, res) => {
  if (process.env.REALTIME_ENABLED !== "true") return res.status(503).json({ message: "Live updates unavailable" });
  res.set("Cache-Control", "no-store").json({ ticket: realtimeTicket(req.user!.id) });
});

router.get("/notifications", async (req: AuthRequest, res, next) => {
  const recipient = req.user!.id;
  const before = req.query.before;
  if (before !== undefined && (typeof before !== "string" || !isObjectIdOrHexString(before))) {
    return res.status(400).json({ message: "Invalid notification cursor" });
  }
  res.set("Cache-Control", "private, no-store");
  const limit = 20;
  try {
    // Read state is maintained on Notification itself. No inquiry joins or per-row queries.
    const notifications = await Notification.find({ recipient, listingBroadcast: { $ne: true },
      ...(req.query.unread === "true" ? { readAt: null } : {}),
      ...(before ? { _id: { $lt: new Types.ObjectId(String(before)) } } : {}),
    }).sort({ _id: -1 }).limit(limit + 1).select("title body data messageId readAt createdAt").lean();
    const items = notifications.slice(0, limit).map(item => {
      const { kind, id } = item.data || {};
      const target = ["inquiry", "deal", "property", "listings", "site_visit"].includes(kind) && typeof id === "string" && isObjectIdOrHexString(id)
        ? { kind, id } : null;
      return { id: String(item._id), title: item.messageId ? genericChatTitle : item.title,
        body: item.body, target, readAt: item.readAt, createdAt: item.createdAt };
    });
    res.json({ items, nextCursor: notifications.length > limit ? items[limit - 1].id : null });
  } catch (error) {
    next(error);
  }
});

router.get("/notifications/unread", async (req: AuthRequest, res, next) => {
  res.set("Cache-Control", "private, no-store");
  try {
    const unread = await unreadCount(req.user!.id);
    res.json({ unread });
  } catch (error) {
    next(error);
  }
});

router.patch("/notifications/:id/read", async (req: AuthRequest, res, next) => {
  if (!isObjectIdOrHexString(req.params.id)) return res.sendStatus(404);
  try {
    await Notification.updateOne(
      { _id: new Types.ObjectId(req.params.id), recipient: req.user!.id, readAt: null, listingBroadcast: { $ne: true } },
      { $set: { readAt: new Date() } },
    );
    await publishLive({ type: "inbox.changed", userId: req.user!.id }).catch(() => {});
    res.sendStatus(204);
  } catch (error) {
    next(error);
  }
});
const validDeviceToken = (value: unknown): value is string =>
  typeof value === "string" && (/^Expo(?:nent)?PushToken\[[A-Za-z0-9_-]{10,200}\]$/.test(value)
    || /^[A-Za-z0-9_:\-]{32,4096}$/.test(value));

router.post("/devices", async (req: AuthRequest, res, next) => {
  const { token, platform, provider = "expo", replacesToken } = req.body || {};
  if (!validDeviceToken(token) || !["expo", "fcm"].includes(provider)
    || (provider === "fcm" && (platform !== "android" || token.startsWith("Expo")))
    || (provider === "expo" && !token.startsWith("Expo"))
    || (platform !== "android" && platform !== "ios")) {
    return res.status(400).json({ message: "Invalid push device" });
  }
  try {
    await PushDevice.updateOne({ token }, {
      $set: { userId: req.user!.id, platform, provider, sessionVersion: req.sessionVersion },
    }, { upsert: true });
    if (validDeviceToken(replacesToken) && replacesToken !== token)
      await PushDevice.deleteOne({ token: replacesToken, userId: req.user!.id });
    res.sendStatus(204);
  } catch (error) { next(error); }
});

router.delete("/devices", async (req: AuthRequest, res, next) => {
  const token = req.body?.token;
  if (!validDeviceToken(token)) return res.status(400).json({ message: "Invalid push device" });
  try {
    await PushDevice.deleteOne({ token, userId: req.user!.id, sessionVersion: req.sessionVersion });
    res.sendStatus(204);
  } catch (error) { next(error); }
});

export default router;
