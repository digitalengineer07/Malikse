import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { AppWaitlist } from "../models/AppWaitlist.model";

const router = Router();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

let indexEnsurePromise: Promise<void> | null = null;
function ensureWaitlistIndex(): Promise<void> {
  if (!indexEnsurePromise) {
    indexEnsurePromise = AppWaitlist.createCollection()
      .then(() => AppWaitlist.collection.createIndex({ email: 1 }, { unique: true }))
      .then(() => undefined)
      .catch((err) => {
        indexEnsurePromise = null;
        console.warn("[AppWaitlist] Index ensure warning:", err?.message || err);
      });
  }
  return indexEnsurePromise;
}

router.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 8,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skip: (req) => req.method !== "POST",
    validate: { xForwardedForHeader: false, trustProxy: false, default: true },
    message: { message: "Too many waitlist attempts. Please try again later." },
  })
);

router.post("/", async (req, res, next) => {
  try {
    const rawEmail = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const rawSource = typeof req.body?.source === "string" ? req.body.source.trim().slice(0, 64) : "website";

    if (!rawEmail || rawEmail.length > 254 || !EMAIL_RE.test(rawEmail)) {
      return res.status(400).json({ message: "Please enter a valid email address." });
    }

    await ensureWaitlistIndex();

    const existing = await AppWaitlist.findOne({ email: rawEmail }).select("_id").lean();
    if (existing) {
      return res.status(200).json({
        ok: true,
        id: String(existing._id),
        alreadyRegistered: true,
        message: "You're already on the list! We'll email you when the iOS app launches.",
      });
    }

    try {
      const created = await AppWaitlist.create({
        email: rawEmail,
        source: rawSource || "website",
      });
      return res.status(201).json({
        ok: true,
        id: String(created._id),
        alreadyRegistered: false,
        message: "You're on the list! We'll email you when the iOS app launches.",
      });
    } catch (err: any) {
      if (err?.code === 11000) {
        return res.status(200).json({
          ok: true,
          alreadyRegistered: true,
          message: "You're already on the list! We'll email you when the iOS app launches.",
        });
      }
      throw err;
    }
  } catch (err) {
    return next(err);
  }
});

export default router;
