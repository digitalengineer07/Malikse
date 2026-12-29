import { Router } from "express";
import { createHmac, randomInt, randomUUID, timingSafeEqual } from "crypto";
import { rateLimit } from "express-rate-limit";
import { OAuth2Client } from "google-auth-library";
import { User } from "../models/User.model";
import { AccountDeletion } from "../models/AccountDeletion.model";
import { PasswordReset } from "../models/PasswordReset.model";
import { authGuard, type AuthRequest } from "../middleware/auth.middleware";
import passwords from "../services/passwords";
import { accountEnabled, REFRESH_SECRET } from "../services/security";
import { sendEmailOtp } from "../services/mailer";
import { checkTwilioVerification, hasDedicatedTwilioPhone, sendSMS } from "../services/twilioSms";
import { deletionReceipt, deletionReferencePattern, deletionSummary, hashDeletionReceipt, privateReceiptPattern, requestAccountDeletion } from "../services/accountDeletion";

const router = Router();
const googleVerifier = new OAuth2Client();
const requestLimit = rateLimit({ windowMs: 60_000, limit: 5, standardHeaders: "draft-8", legacyHeaders: false, message: { message: "Too many attempts. Please wait a minute and retry." }, validate: { xForwardedForHeader: false, default: true } });
const challengeLimit = rateLimit({ windowMs: 60_000, limit: 5, standardHeaders: "draft-8", legacyHeaders: false, message: { message: "Please wait before requesting another verification code." }, validate: { xForwardedForHeader: false, default: true } });
const statusLimit = rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: "draft-8", legacyHeaders: false, message: { message: "Please wait before checking again." }, validate: { xForwardedForHeader: false, default: true } });

const deletionOtpDigest = (userId: string, challengeId: string, code: string) =>
  createHmac("sha256", REFRESH_SECRET)
    .update("account-deletion-otp:" + userId + ":" + challengeId + ":" + String(code).replace(/\D/g, "").slice(0, 6))
    .digest("hex");

function googleClientAudiences(): string[] {
  const raw = [
    process.env.GOOGLE_SIGN_IN_CLIENT_ID,
    process.env.GOOGLE_CLIENT_ID,
    process.env.VITE_GOOGLE_CLIENT_ID,
  ]
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .join(",");
  return Array.from(
    new Set(raw.split(",").map((item) => item.trim()).filter((item) => item.length > 5 && !item.includes("your-client-id")))
  );
}

router.post("/challenge", challengeLimit, authGuard, async (req: AuthRequest, res) => {
  try {
    const user = await User.findById(req.user!.id);
    if (!user || !accountEnabled(user)) return res.status(401).json({ message: "Please sign in again." });
    if (user.role !== "user") {
      return res.status(403).json({ message: "Staff accounts are managed by your administrator." });
    }
    const preferred = req.body?.channel === "mobile" ? "mobile" : req.body?.channel === "email" ? "email" : undefined;
    const hasEmail = Boolean(user.email && (user.emailVerifiedAt || user.googleId));
    const hasMobile = Boolean(user.mobile && user.mobileVerifiedAt);
    const channel: "email" | "mobile" | null =
      preferred === "mobile"
        ? hasMobile ? "mobile" : hasEmail ? "email" : null
        : preferred === "email"
          ? hasEmail ? "email" : hasMobile ? "mobile" : null
          : hasEmail ? "email" : hasMobile ? "mobile" : null;
    if (!channel) {
      return res.status(400).json({ message: "No verified email or mobile contact is linked for passwordless deletion verification. Please contact support@malikse.com." });
    }
    const destination = channel === "email" ? user.email! : user.mobile!;
    const key = "del:" + String(user._id);
    const now = new Date();
    await PasswordReset.updateOne({ _id: key }, { $setOnInsert: { deleteAt: new Date(Date.now() + 86400000) } }, { upsert: true });
    const challengeId = randomUUID();
    const pending = await PasswordReset.findOneAndUpdate(
      {
        _id: key,
        $and: [
          { $or: [{ resendAt: { $lte: now } }, { resendAt: { $exists: false } }] },
          { $or: [{ lockUntil: { $lte: now } }, { lockUntil: { $exists: false } }] },
        ],
      },
      {
        $set: {
          challengeId,
          userId: user._id,
          identifier: destination,
          mobile: channel === "mobile" ? destination : undefined,
          email: channel === "email" ? destination : undefined,
          lockUntil: new Date(Date.now() + 30000),
          resendAt: new Date(Date.now() + 60000),
          expiresAt: now,
          attempts: 0,
        },
        $unset: { resetGrantHash: "" },
      },
      { returnDocument: "after" }
    );
    if (!pending) {
      return res.status(429).json({
        message: "Please wait a minute before requesting another verification code.",
        retryAfterSeconds: 60,
      });
    }
    const stubCode = process.env.NODE_ENV === "test" ? process.env.OTP_STUB_CODE?.trim() : undefined;
    const code = stubCode || randomInt(0, 1_000_000).toString().padStart(6, "0");
    let provider: "local" | "twilio-verify" = "local";
    try {
      if (channel === "email") {
        await sendEmailOtp(destination, code, "delete");
      } else if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && hasDedicatedTwilioPhone()) {
        await sendSMS(destination, `Your MalikSe account deletion verification code is ${code}. It expires in 2 minutes. Do not share this code.`);
      } else if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN) {
        const twilioRes = await import("../services/twilioSms").then(m => m.sendTwilioVerification(destination));
        if (!twilioRes.success) {
          throw Object.assign(new Error("SMS verification unavailable"), { status: 503 });
        }
        provider = "twilio-verify";
      } else if (!(stubCode || (process.env.NODE_ENV !== "production" && process.env.ALLOW_DEV_OTP === "true"))) {
        throw Object.assign(new Error("SMS delivery unavailable"), { status: 503 });
      }
    } catch (deliveryErr: any) {
      await PasswordReset.updateOne({ _id: key, challengeId }, { $set: { lockUntil: new Date(0), resendAt: new Date(0), expiresAt: new Date(0) } }).catch(() => {});
      return res.status(deliveryErr?.status || 503).json({ message: deliveryErr?.message || "Could not send verification code." });
    }
    await PasswordReset.updateOne(
      { _id: key, challengeId },
      {
        $set: {
          otpHash: deletionOtpDigest(String(user._id), challengeId, code),
          provider,
          expiresAt: new Date(Date.now() + 120000),
          resendAt: new Date(Date.now() + 60000),
          lockUntil: new Date(0),
          deleteAt: new Date(Date.now() + 86400000),
        },
      }
    );
    res.setHeader("Cache-Control", "no-store");
    return res.json({
      challengeId,
      channel,
      destination,
      expiresInSeconds: 120,
      resendAfterSeconds: 60,
      ...(stubCode ? { stubCode: code } : {}),
    });
  } catch {
    return res.status(503).json({ message: "Could not send verification code right now." });
  }
});

router.post("/", requestLimit, authGuard, async (req: AuthRequest, res) => {
  const { identifier, password, challengeId, code, googleIdToken, confirmation } = req.body || {};
  if (typeof identifier !== "string" || identifier.length > 254 || confirmation !== "DELETE") {
    return res.status(400).json({ message: "Enter your email or mobile number and type DELETE to confirm." });
  }
  const hasPw = typeof password === "string" && password.length > 0 && password.length <= 1024;
  const hasOtp = typeof challengeId === "string" && challengeId.length > 0 && typeof code === "string" && /^\d{6}$/.test(code.trim());
  const hasGoogle = typeof googleIdToken === "string" && googleIdToken.length > 0 && googleIdToken.length <= 8192;
  if (!hasPw && !hasOtp && !hasGoogle) {
    return res.status(400).json({ message: "Verify ownership with your password, 6-digit verification code, or Google sign-in." });
  }
  const input = identifier.trim().toLowerCase();
  const mobile = input.replace(/\D/g, "");
  const filter = input.includes("@") ? { email: input } : /^\d{10}$/.test(mobile) ? { mobile } : null;
  if (!filter) return res.status(400).json({ message: "Enter your registered email or 10-digit mobile number." });
  try {
    const user = await User.findById(req.user!.id);
    if (!user) return res.status(401).json({ message: "Please sign in again." });
    if ("email" in filter ? user.email?.toLowerCase() !== filter.email : user.mobile !== filter.mobile) {
      return res.status(403).json({ message: "You can only delete the account you are signed in to." });
    }
    if (user.role !== "user") {
      return res.status(403).json({ message: "Staff accounts are managed by your administrator. Request reassignment and account removal through your administrator." });
    }

    let verified = false;
    if (hasPw) {
      if (user.passwordHash && !user.passwordHash.startsWith("google_oauth")) {
        verified = await passwords.compare(password, user.passwordHash);
      }
      if (!verified) return res.status(401).json({ message: "Account details or password are incorrect." });
    } else if (hasOtp) {
      const key = "del:" + String(user._id);
      const pending = await PasswordReset.findOneAndUpdate(
        {
          _id: key,
          challengeId,
          expiresAt: { $gt: new Date() },
          lockUntil: { $lte: new Date() },
          attempts: { $lt: 5 },
        },
        { $inc: { attempts: 1 }, $set: { lockUntil: new Date(Date.now() + 5000) } },
        { returnDocument: "after" }
      );
      if (!pending || !pending.otpHash) {
        return res.status(401).json({ message: "Verification code expired or attempts exhausted. Request a new code." });
      }
      const cleanCode = code.trim();
      let codeValid = false;
      try {
        if (pending.provider === "twilio-verify" && pending.mobile) {
          codeValid = await checkTwilioVerification(pending.mobile, cleanCode);
        } else {
          const expected = Buffer.from(pending.otpHash, "hex");
          const actual = Buffer.from(deletionOtpDigest(String(user._id), challengeId, cleanCode), "hex");
          codeValid = expected.length === actual.length && timingSafeEqual(actual, expected);
        }
      } catch {
        codeValid = false;
      }
      if (!codeValid) {
        await PasswordReset.updateOne({ _id: key, challengeId }, { $set: { lockUntil: new Date(0) } });
        return res.status(401).json({ message: "Verification code is incorrect." });
      }
      const consumed = await PasswordReset.findOneAndUpdate(
        { _id: key, challengeId, expiresAt: { $gt: new Date() } },
        { $set: { expiresAt: new Date(0) } }
      );
      if (!consumed) return res.status(401).json({ message: "Verification code expired. Request a new code." });
      await PasswordReset.deleteOne({ _id: key, challengeId });
      verified = true;
    } else if (hasGoogle) {
      const audiences = googleClientAudiences();
      if (!audiences.length) return res.status(503).json({ message: "Google verification is unavailable." });
      try {
        const profile = (await googleVerifier.verifyIdToken({ idToken: googleIdToken, audience: audiences })).getPayload();
        verified = Boolean(
          profile?.sub &&
          user.googleId &&
          profile.sub === user.googleId &&
          profile.email_verified === true &&
          profile.email?.trim().toLowerCase() === user.email?.trim().toLowerCase()
        );
      } catch {
        verified = false;
      }
      if (!verified) return res.status(401).json({ message: "Google sign-in verification did not match this account." });
    }

    const summary = await requestAccountDeletion(user);
    res.setHeader("Cache-Control", "no-store");
    return res.status(202).json(summary);
  } catch { return res.status(503).json({ message: "Could not confirm the request. Retry with the same account details; duplicate requests are safe." }); }
});
router.post("/status", statusLimit, async (req, res) => {
  const input = req.body || {};
  const reference = typeof input.reference === "string" ? input.reference.trim().toUpperCase() : "";
  const receipt = typeof input.receipt === "string" ? input.receipt.trim().toUpperCase() : "";
  const legacy = /^[A-F0-9]{8}(?:-[A-F0-9]{4}){3}-[A-F0-9]{12}$/.test(reference);
  const notFound = () => res.status(404).json({ message: "Deletion receipt not found or expired." });
  if (legacy ? !/^[A-F0-9]{64}$/.test(receipt) : !deletionReferencePattern.test(reference) || !privateReceiptPattern.test(receipt)) return notFound();
  try {
    const job = await AccountDeletion.findById(legacy ? reference.toLowerCase() : reference).lean();
    const canonicalReceipt = legacy ? receipt.toLowerCase() : receipt;
    const expectedHash = legacy ? hashDeletionReceipt(deletionReceipt(reference.toLowerCase())) : job?.receiptHash;
    if (!job || (job.expiresAt && job.expiresAt <= new Date()) || !expectedHash
      || !timingSafeEqual(Buffer.from(hashDeletionReceipt(canonicalReceipt), "hex"), Buffer.from(expectedHash, "hex"))) return notFound();
    res.setHeader("Cache-Control", "no-store");
    return res.json(deletionSummary(job, canonicalReceipt));
  } catch { return res.status(503).json({ message: "Status unavailable. Please retry." }); }
});
export default router;
