import { OAuth2Client } from "google-auth-library";
import { cookieSession, trustedCookieOrigin, sessionPayload, refreshFromRequest, clearCookieSession } from "../services/browserSession";
import { randomUUID, randomInt, randomBytes, createHash, createHmac, timingSafeEqual } from "crypto";
import { rateLimit } from "express-rate-limit";
import { Registration } from "../models/Registration.model";
import { LoginOtp } from "../models/LoginOtp.model";
import { PasswordReset } from "../models/PasswordReset.model";
import { sendSMS, sendTwilioVerification, checkTwilioVerification, hasDedicatedTwilioPhone } from "../services/twilioSms";
import bcrypt from "../services/passwords";
import { Router } from "express";
import jwt from "jsonwebtoken";
import { authGuard } from "../middleware/auth.middleware";
import { User } from "../models/User.model";

import { REFRESH_SECRET, accountEnabled, generateTokens, kycDemoMode, publicUser, tokenDigest, refreshExpiry } from "../services/security";
import { sendEmailOtp, sendPasswordChangeConfirmationEmail } from "../services/mailer";
import { generateUniqueAdvisorCode } from "../services/advisorCodeService";
import { validateNewPassword } from "../services/passwordPolicy";

const router = Router();
router.use((req, res, next) => {
  if (cookieSession(req) && !trustedCookieOrigin(req)) return res.status(403).json({ message: "Browser session origin denied" });
  next();
});
const resetResponse = (challengeId = randomUUID(), stubCode?: string) => ({ challengeId, expiresInSeconds: 120, resendAfterSeconds: 60, destination: "your verified contact", message: "If this account has an eligible verified contact, a code will arrive. Otherwise contact support.", ...(process.env.NODE_ENV === "test" && stubCode ? { stubCode } : {}) });


// Requests and resends share delivery rules; verification uses the saved provider.
async function deliverResetOtp(user: { mobile?: string; email?: string; mobileVerifiedAt?: Date; emailVerifiedAt?: Date }, channel: "email" | "mobile", code: string) {
  if (!(channel === "email" ? user.emailVerifiedAt : user.mobileVerifiedAt)) throw Object.assign(new Error("Contact support to recover an account without a verified contact."), { status: 503 });
  const destination = channel === "email" ? user.email : user.mobile;
  if (!destination) throw Object.assign(new Error("No registered destination for this reset method"), { status: 503 });
  if (process.env.NODE_ENV === "test" && process.env.OTP_STUB_CODE) {
    return { provider: "local", channel, destination: channel === "email" ? maskEmail(destination) : maskMobile(destination) };
  }
  let provider = "local";
  if (channel === "email") {
    await sendEmailOtp(destination, code, "forgot");
  } else if (hasDedicatedTwilioPhone()) {
    await sendSMS(destination, `Your MalikSe password reset OTP is ${code}. It expires in 2 minutes. Do not share this code.`);
  } else {
    await sendTwilioVerification(destination);
    provider = "twilio-verify";
  }
  return { provider, channel, destination: channel === "email" ? maskEmail(destination) : maskMobile(destination) };
}

function timingSafeMatch(a: string, b: string): boolean {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a, "hex");
  const bufB = Buffer.from(b, "hex");
  if (bufA.length === 0 || bufB.length === 0 || bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

// Challenge-bound keyed digests prevent offline OTP guessing from a database-only leak.
const otpDigest = (id: string, code: string) =>
  createHmac("sha256", REFRESH_SECRET).update("registration-otp:" + id + ":" + String(code).replace(/\D/g, "").slice(0, 6)).digest("hex");

const resetOtpDigest = (id: string, code: string) =>
  createHmac("sha256", REFRESH_SECRET).update("password-reset-otp:" + id + ":" + String(code).replace(/\D/g, "").slice(0, 6)).digest("hex");

const loginOtpDigest = (id: string, code: string) =>
  createHmac("sha256", REFRESH_SECRET).update("login-otp:" + id + ":" + String(code).replace(/\D/g, "").slice(0, 6)).digest("hex");

async function deliverLoginOtp(user: { mobile?: string; email?: string; mobileVerifiedAt?: Date; emailVerifiedAt?: Date }, channel: "email" | "mobile", code: string) {
  if (!(channel === "email" ? user.emailVerifiedAt : user.mobileVerifiedAt)) {
    throw Object.assign(new Error(`This ${channel === "email" ? "email address" : "mobile number"} is not verified for OTP sign-in. Sign in with your password instead.`), { status: 400 });
  }
  const destination = channel === "email" ? user.email : user.mobile;
  if (!destination) {
    throw Object.assign(new Error(`No registered ${channel === "email" ? "email address" : "mobile number"} found for this account.`), { status: 400 });
  }
  if (process.env.NODE_ENV === "test" && process.env.OTP_STUB_CODE) {
    return { provider: "local" as const, channel, masked: channel === "email" ? maskEmail(destination) : maskMobile(destination), destination };
  }
  let provider: "local" | "twilio-verify" = "local";
  if (channel === "email") {
    await sendEmailOtp(destination, code, "login");
  } else if (hasDedicatedTwilioPhone()) {
    await sendSMS(destination, `Your MalikSe sign-in OTP is ${code}. It expires in 2 minutes. Do not share this code.`);
  } else {
    await sendTwilioVerification(destination);
    provider = "twilio-verify";
  }
  return { provider, channel, masked: channel === "email" ? maskEmail(destination) : maskMobile(destination), destination };
}

function verifyRegistrationOtp(challengeId: string, inputCode: string, storedHash: string): boolean {
  const clean = String(inputCode || "").replace(/\D/g, "").slice(0, 6);
  if (!clean || !storedHash) return false;

  // Legacy in-flight challenges expire after two minutes.
  const sha = createHash("sha256").update("registration-otp:" + challengeId + ":" + clean).digest("hex");
  if (timingSafeMatch(sha, storedHash)) return true;

  // 2. Legacy HMAC with REFRESH_SECRET (for any in-flight registrations)
  try {
    const hmac = createHmac("sha256", REFRESH_SECRET).update("registration-otp:" + challengeId + ":" + clean).digest("hex");
    if (timingSafeMatch(hmac, storedHash)) return true;
  } catch {}


  return false;
}

function verifyPasswordResetOtp(challengeId: string, inputCode: string, storedHash: string): boolean {
  return /^\d{6}$/.test(inputCode) && timingSafeMatch(resetOtpDigest(challengeId, inputCode), storedHash);
}


const mobilePattern = /^[0-9]{10}$/;

function maskMobile(mobile: string): string {
  if (mobile.length >= 10) {
    return "+91 ******" + mobile.slice(-4);
  }
  return mobile;
}

function maskEmail(email: string): string {
  const parts = email.split("@");
  if (parts.length !== 2) return email;
  const name = parts[0];
  const domain = parts[1];
  if (name.length <= 2) return name[0] + "***@" + domain;
  return name.slice(0, 2) + "***@" + domain;
}

const BLOCKED_SUBSTRINGS = ["password", "qwerty", "admin", "welcome", "malikse", "bihar", "patna"];

function isWeakPassword(password: string, context?: { name?: string; mobile?: string; email?: string }): string | null {
  const clean = password.trim().toLowerCase();
  
  // Check for repeated characters (e.g. 000000, 111111)
  if (/^(.)\1+$/.test(clean)) {
    return "Password is too simple. Please avoid repeated characters.";
  }

  // Check for sequential numbers (e.g. 123456, 654321)
  if ("01234567890123456789".includes(clean) || "98765432109876543210".includes(clean)) {
    return "Password is too simple. Please avoid sequential numbers.";
  }

  // Check for common blocked terms
  if (BLOCKED_SUBSTRINGS.some((term) => clean.includes(term))) {
    return "Password is too common. Please avoid common words like 'password' or 'admin'.";
  }

  const cleanMobile = context?.mobile?.replace(/\D/g, "");
  if (cleanMobile && (clean.includes(cleanMobile) || (cleanMobile.includes(clean) && clean.length >= 6))) {
    return "Password cannot match or contain your mobile number.";
  }

  if (context?.name) {
    const parts = context.name.trim().toLowerCase().split(/\s+/);
    for (const part of parts) {
      if (part.length >= 3 && clean.includes(part)) {
        return "Password cannot contain your personal name.";
      }
    }
  }

  if (context?.email) {
    const emailPrefix = context.email.split("@")[0]?.trim().toLowerCase();
    if (emailPrefix && emailPrefix.length >= 3 && clean.includes(emailPrefix)) {
      return "Password cannot contain your email username.";
    }
  }

  return null;
}

const SELF_REGISTER_ROLES = new Set(["user", "agent"]);
const STAFF_PORTAL_ROLES = new Set(["agent", "advisor", "verifier", "admin", "malikse"]);

function parseSignupRole(raw: unknown): "user" | "agent" | null {
  if (raw === undefined || raw === null || raw === "") return "user";
  if (typeof raw !== "string") return null;
  const clean = raw.trim().toLowerCase();
  if (clean === "client" || clean === "owner" || clean === "user") return "user";
  if (clean === "agent") return "agent";
  return SELF_REGISTER_ROLES.has(clean) ? (clean as "user" | "agent") : null;
}

function parseLoginPortal(raw: unknown): "client" | "staff" | undefined | null {
  if (raw === undefined || raw === null || raw === "") return undefined;
  if (typeof raw !== "string") return null;
  const clean = raw.trim().toLowerCase();
  if (clean === "client" || clean === "staff") return clean;
  return null;
}

function checkPortalRoleAccess(portal: "client" | "staff" | undefined, role: string): string | null {
  if (!portal) return null;
  if (portal === "client" && role !== "user") {
    return "This account belongs to the Staff portal. Please switch to the Staff tab to sign in.";
  }
  if (portal === "staff" && !STAFF_PORTAL_ROLES.has(role)) {
    return "This account belongs to the Client portal. Please switch to the Client tab to sign in.";
  }
  return null;
}

// POST /auth/register
router.post("/register", rateLimit({ windowMs: 60000, limit: 15, standardHeaders: "draft-8", legacyHeaders: false, validate: { xForwardedForHeader: false, default: true } }), async (req, res) => {
  try {
    const { name, fullName, mobile, email, password, method, termsAccepted } = req.body;
    const signupRole = parseSignupRole(req.body.role ?? req.body.accountType);
    if (!signupRole) {
      return res.status(400).json({ message: "Choose a valid account type: Client or Agent." });
    }
    if (termsAccepted === false) {
      return res.status(400).json({ message: "Accept the Terms & Conditions and Privacy Policy before registering." });
    }
    const rawName = name || fullName;
    const cleanName = typeof rawName === "string" ? rawName.trim() : "";
    const cleanMobile = typeof mobile === "string" ? mobile.replace(/\D/g, "").slice(0, 10) : "";
    const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    const channel = method === "email" || (!cleanMobile && cleanEmail) ? "email" : "mobile";

    if (cleanName.length < 2 || cleanName.length > 200) {
      return res.status(400).json({ message: "Enter your full name (at least 2 characters)" });
    }

    if (channel === "mobile") {
      if (!mobilePattern.test(cleanMobile)) {
        return res.status(400).json({ message: "Enter a valid 10-digit mobile number" });
      }
      if (cleanEmail && (cleanEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail))) {
        return res.status(400).json({ message: "Enter a valid email address or leave blank" });
      }
    } else {
      if (!cleanEmail || cleanEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return res.status(400).json({ message: "Enter a valid email address" });
      }
      if (cleanMobile && !mobilePattern.test(cleanMobile)) {
        return res.status(400).json({ message: "Enter a valid 10-digit mobile number or leave blank" });
      }
    }

    if (typeof password !== "string" || password.length < 6 || Buffer.byteLength(password, "utf8") > 72) {
      return res.status(400).json({ message: "Password must contain at least 6 characters and at most 72 UTF-8 bytes" });
    }

    const weakReason = isWeakPassword(password, { name: cleanName, mobile: cleanMobile, email: cleanEmail });
    if (weakReason) {
      return res.status(400).json({ message: weakReason });
    }

    if (cleanMobile) {
      const existingUser = await User.findOne({ mobile: cleanMobile });
      if (existingUser) {
        return res.status(409).json({ message: "Mobile number already registered" });
      }
    }

    if (cleanEmail) {
      const existingUser = await User.findOne({ email: cleanEmail });
      if (existingUser) {
        return res.status(409).json({ message: "Email address already registered" });
      }
    }

    const challengeKey = channel === "email" ? cleanEmail : cleanMobile;
    const now = new Date();
    // Insert separately so a concurrent first request cannot bypass the cooldown.
    await Registration.updateOne({ _id: challengeKey }, { $setOnInsert: { deleteAt: new Date(Date.now() + 86400000) } }, { upsert: true });
    const challengeId = randomUUID();
    const pending = await Registration.findOneAndUpdate({
      _id: challengeKey,
      $and: [{ $or: [{ resendAt: { $lte: now } }, { resendAt: { $exists: false } }] },
        { $or: [{ lockUntil: { $lte: now } }, { lockUntil: { $exists: false } }] }],
    }, { $set: { challengeId, lockUntil: new Date(Date.now() + 30000), resendAt: new Date(Date.now() + 60000), expiresAt: now, attempts: 0 } }, { returnDocument: "after" });
    if (!pending) {
      const existing = await Registration.findById(challengeKey).lean();
      const retryAfterSeconds = Math.max(1, Math.ceil(
        (Math.max(existing?.resendAt?.getTime() ?? 0, existing?.lockUntil?.getTime() ?? 0) - Date.now()) / 1000,
      ));
      // A reload can lose the response after delivery. Resume only the same registration.
      if (existing?.challengeId && existing.otpHash && existing.passwordHash
        && existing.channel === channel && existing.name === cleanName
        && ((existing as any).role || "user") === signupRole
        && (existing.mobile || "") === cleanMobile && (existing.email || "") === cleanEmail
        && (existing.attempts ?? 0) < 5 && (existing.lockUntil?.getTime() ?? 0) <= Date.now()
        && existing.expiresAt && existing.expiresAt.getTime() > Date.now()
        && await bcrypt.compare(password, existing.passwordHash)) {
        const expiresInSeconds = Math.ceil((existing.expiresAt.getTime() - Date.now()) / 1000);
        if (expiresInSeconds > 0) {
          return res.status(202).json({
            challengeId: existing.challengeId,
            channel,
            expiresInSeconds,
            resendAfterSeconds: Math.max(0, Math.ceil(((existing.resendAt?.getTime() ?? 0) - Date.now()) / 1000)),
            resumed: true,
          });
        }
      }
      return res.status(429).json({ message: "Please wait before requesting another OTP", retryAfterSeconds });
    }

    try {
      if (channel === "mobile" && process.env.TWILIO_SMS_TEST_MODE === "true" && process.env.NODE_ENV === "test") {
        await sendSMS(cleanMobile, "sms_2fa");
        await Registration.updateOne({ _id: challengeKey, challengeId }, {
          $set: { expiresAt: new Date(0), lockUntil: new Date(0), resendAt: new Date(Date.now() + 60000) },
          $unset: { otpHash: 1, passwordHash: 1, name: 1, email: 1, mobile: 1 },
        });
        return res.status(202).json({ testOnly: true, resendAfterSeconds: 60,
          message: "Trial test SMS requested. This sample code cannot verify registration. No account was created." });
      }

      const passwordHash = await bcrypt.hash(password, 10);
      const stubCode = process.env.NODE_ENV === "test" ? process.env.OTP_STUB_CODE?.trim() : undefined;
      const code = stubCode || randomInt(0, 1000000).toString().padStart(6, "0");
      let delivered = false;

      if (channel === "mobile") {
        try {
          if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN) {
            if (hasDedicatedTwilioPhone()) {
              await sendSMS(cleanMobile, `Your MalikSe verification code is ${code}. It expires in 2 minutes. Do not share this code.`);
            } else {
              // Uses Twilio Verify Service (no Twilio phone number required)
              await sendTwilioVerification(cleanMobile);
            }
            delivered = true;
          } else {
            console.warn("[AUTH] OTP delivery unavailable; code withheld from logs");
          }
        } catch (smsErr: any) {
          console.warn("[AUTH] OTP delivery unavailable; code withheld from logs");
          const allowDevOtp = process.env.NODE_ENV !== "production" && process.env.ALLOW_DEV_OTP === "true";
          if (stubCode || allowDevOtp) {
            // Explicit non-production test mode only.
          } else {
            throw Object.assign(
              new Error(`${smsErr.message || "Failed to send SMS OTP"}. Alternatively, you can register instantly using Email Address.`),
              { status: 503 }
            );
          }
        }
      } else {
        // Email channel via Hostinger SMTP
        try {
          await sendEmailOtp(cleanEmail, code, "register");
          delivered = true;
        } catch (mailErr: any) {
          console.warn("[AUTH] OTP delivery unavailable; code withheld from logs");
          const allowDevOtp = process.env.NODE_ENV !== "production" && process.env.ALLOW_DEV_OTP === "true";
          if (!allowDevOtp) {
            throw mailErr;
          }
        }
      }

      if (!delivered && !stubCode && !(process.env.NODE_ENV !== "production" && process.env.ALLOW_DEV_OTP === "true")) throw Object.assign(new Error("OTP delivery is unavailable"), { status: 503 });
      const expiresAt = new Date(Date.now() + 120000);
      const resendAt = new Date(Date.now() + 60000);
      await Registration.updateOne({ _id: challengeKey, challengeId }, { $set: {
        channel,
        role: signupRole,
        name: cleanName,
        mobile: cleanMobile,
        email: cleanEmail,
        passwordHash,
        otpHash: otpDigest(challengeId, code),
        ...(termsAccepted === true ? { termsAcceptedAt: new Date() } : {}),
        expiresAt,
        resendAt,
        lockUntil: new Date(0),
        deleteAt: new Date(Date.now() + 86400000),
      }, ...(termsAccepted === true ? {} : { $unset: { termsAcceptedAt: 1 } }) });

      const showStubCode = process.env.NODE_ENV === "test" && Boolean(stubCode);
      return res.status(202).json({
        challengeId,
        channel,
        expiresInSeconds: 120,
        resendAfterSeconds: 60,
        stubCode: showStubCode ? code : undefined,
      });
    } catch (error) {
      await Registration.updateOne({ _id: challengeKey, challengeId }, { $set: { lockUntil: new Date(0), expiresAt: new Date(0) } });
      throw error;
    }
  } catch (error: any) {
    if (error.code === 11000) {
      if (error.keyPattern?.mobile) {
        return res.status(409).json({ message: "Mobile number already registered" });
      }
      if (error.keyPattern?.email) {
        return res.status(409).json({ message: "Email address already registered" });
      }
      return res.status(409).json({ message: "Mobile number or email already registered" });
    }
    res.status(error?.status === 503 ? 503 : 500).json({ message: error?.status === 503 ? error.message : "An unexpected server error occurred" });
  }
});

// Only a matching, unexpired, single-use code can create an account.
router.post("/register/resend", rateLimit({ windowMs: 60000, limit: 5, standardHeaders: "draft-8", legacyHeaders: false, validate: { xForwardedForHeader: false, default: true } }), async (req, res) => {
  const challengeId = req.body?.challengeId;
  if (typeof challengeId !== "string" || challengeId.length > 100) return res.status(400).json({ message: "Challenge ID is required" });
  const now = new Date();
  let locked: any;
  try {
    locked = await Registration.findOneAndUpdate({ challengeId, deleteAt: { $gt: now }, passwordHash: { $exists: true },
      resendAt: { $lte: now }, lockUntil: { $lte: now },
    }, { $set: { lockUntil: new Date(Date.now() + 30000), resendAt: new Date(Date.now() + 60000), expiresAt: now } }, { returnDocument: "after" });
    if (!locked) return res.status(429).json({ message: "Registration expired or resend is not available yet. Please wait or start again.", retryAfterSeconds: 60 });
    const nextChallenge = randomUUID();
    const stub = process.env.NODE_ENV === "test" ? process.env.OTP_STUB_CODE?.trim() : undefined;
    const code = stub || randomInt(0, 1000000).toString().padStart(6, "0");
    if (!stub) {
      if (locked.channel === "email") await sendEmailOtp(locked.email, code, "register");
      else if (hasDedicatedTwilioPhone()) await sendSMS(locked.mobile, `Your MalikSe verification code is ${code}. It expires in 2 minutes. Do not share this code.`);
      else await sendTwilioVerification(locked.mobile);
    }
    const updated = await Registration.updateOne({ _id: locked._id, challengeId }, { $set: {
      challengeId: nextChallenge, otpHash: otpDigest(nextChallenge, code), attempts: 0,
      expiresAt: new Date(Date.now() + 120000), resendAt: new Date(Date.now() + 60000), lockUntil: new Date(0),
    } });
    if (!updated.modifiedCount) return res.status(409).json({ message: "Registration changed. Please start again." });
    return res.status(202).json({ challengeId: nextChallenge, channel: locked.channel, expiresInSeconds: 120, resendAfterSeconds: 60, ...(stub ? { stubCode: stub } : {}) });
  } catch {
    if (locked) await Registration.updateOne({ _id: locked._id, challengeId }, { $set: { lockUntil: new Date(0), expiresAt: new Date(0) } }).catch(() => {});
    return res.status(503).json({ message: "Could not resend verification code. Please try again." });
  }
});

router.post("/register/verify", rateLimit({ windowMs: 60000, limit: 20, standardHeaders: "draft-8", legacyHeaders: false, validate: { xForwardedForHeader: false, default: true } }), async (req, res) => {
  const rawIdentifier = String(req.body.identifier || req.body.mobile || req.body.email || "").trim();
  const rawChallengeId = String(req.body.challengeId || "").trim();
  const cleanCode = String(req.body.code ?? "").replace(/\D/g, "").slice(0, 6);

  if (!rawIdentifier) {
    return res.status(400).json({ message: "Mobile number or email identifier is missing. Please restart registration." });
  }

  if (!rawChallengeId) {
    return res.status(400).json({ message: "Verification session has expired or is invalid. Please request a new OTP." });
  }

  if (cleanCode.length !== 6) {
    return res.status(400).json({ message: "Enter the six-digit verification code (OTP)" });
  }

  const cleanMobile = rawIdentifier.replace(/\D/g, "").slice(0, 10);
  const cleanEmail = rawIdentifier.toLowerCase();
  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail);
  const isMobile = !rawIdentifier.includes("@") && mobilePattern.test(cleanMobile);

  if (!isMobile && !isEmail) {
    return res.status(400).json({ message: "Enter a valid 10-digit mobile number or email address" });
  }

  const registrationKey = isMobile ? cleanMobile : cleanEmail;
  let locked = false;
  try {
    const pending = await Registration.findOneAndUpdate({
      _id: registrationKey,
      challengeId: rawChallengeId,
      expiresAt: { $gt: new Date() },
      lockUntil: { $lte: new Date() },
      attempts: { $lt: 5 },
    }, {
      $inc: { attempts: 1 },
      $set: { lockUntil: new Date(Date.now() + 5000) }
    }, { returnDocument: "after" });

    if (!pending || !pending.otpHash) {
      return res.status(400).json({ message: "OTP expired, busy, or attempts exhausted. Please resend when available." });
    }
    locked = true;
    let codeValid = false;

    // Check against Twilio Verify API if configured and channel was mobile
    if (pending.channel === "mobile" && process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && !hasDedicatedTwilioPhone()) {
      try {
        console.log("[Twilio Verify] Checking OTP");
        codeValid = await checkTwilioVerification(registrationKey, cleanCode);
        console.log("[Twilio Verify] Check completed");
      } catch (err: any) {
        console.error("[Twilio Verify] Check error:", err?.message);
      }
    }

    // Fallback to local cryptographic digest verification
    if (!codeValid) {
      codeValid = verifyRegistrationOtp(rawChallengeId, cleanCode, pending.otpHash);
    }

    if (!codeValid) {
      await Registration.updateOne({ _id: registrationKey, challengeId: rawChallengeId }, { $set: { lockUntil: new Date(0) } });
      locked = false;
      return res.status(400).json({ message: "Incorrect OTP. Please enter the latest 6-digit code received or click Resend." });
    }

    // Recheck expiry and consume atomically before creating the account.
    const consumed = await Registration.findOneAndUpdate(
      { _id: registrationKey, challengeId: rawChallengeId, expiresAt: { $gt: new Date() } },
      { $set: { expiresAt: new Date(0) } }
    );
    if (!consumed) return res.status(400).json({ message: "OTP expired. Please resend OTP." });
    const userCleanMobile = (pending.mobile || (isMobile ? registrationKey : "")).trim();
    const userCleanEmail = (pending.email || (isEmail ? registrationKey : "")).trim().toLowerCase();

    const userPayload: any = {
      role: (pending as any).role === "agent" ? "agent" : "user",
      name: pending.name,
      passwordHash: pending.passwordHash,
      ...(pending.termsAcceptedAt ? { termsAcceptedAt: pending.termsAcceptedAt } : {}),
    };
    if (userCleanMobile) {
      userPayload.mobile = userCleanMobile;
      userPayload.mobileVerifiedAt = (pending.channel === "mobile" || isMobile) ? new Date() : undefined;
    }
    if (userCleanEmail) {
      userPayload.email = userCleanEmail;
      userPayload.emailVerifiedAt = (pending.channel === "email" || isEmail) ? new Date() : undefined;
    }

    const user = new User(userPayload);
    const { accessToken, refreshToken } = generateTokens(user);
    user.refreshTokenHash = tokenDigest(refreshToken);
    user.refreshTokenExpiresAt = refreshExpiry(refreshToken);
    await user.save();
    await Registration.deleteOne({ _id: registrationKey, challengeId: rawChallengeId });
    return res.status(201).json(sessionPayload(req, res, { accessToken, refreshToken }, user));
  } catch (error: any) {
    if (error.code === 11000) {
      if (error.keyPattern?.mobile) {
        return res.status(409).json({ message: "Mobile number already registered. Please sign in." });
      }
      if (error.keyPattern?.email) {
        return res.status(409).json({ message: "Email address already registered. Please sign in." });
      }
      return res.status(409).json({ message: "Mobile number or email already registered. Please sign in." });
    }
    return res.status(error.status || 503).json({ message: error.status ? error.message : "Verification unavailable. Please try again later." });
  } finally {
    if (locked) await Registration.updateOne({ _id: registrationKey, challengeId: rawChallengeId }, { $set: { lockUntil: new Date(0) } }).catch(() => {});
  }
});

// POST /auth/login
router.post("/login", async (req, res) => {
  try {
    const rawInput = req.body.mobile || req.body.identifier || req.body.email;
    const { password } = req.body;
    const portal = parseLoginPortal(req.body.portal);
    if (portal === null) {
      return res.status(400).json({ message: "Invalid sign-in portal. Choose Client or Staff." });
    }
    if (typeof rawInput !== "string" || !rawInput.trim() || typeof password !== "string" || password.length > 1024) {
      return res.status(400).json({ message: "Enter your mobile number or email and password" });
    }
    const input = rawInput.trim();
    const cleanMobile = input.replace(/\D/g, "");
    const isMobile = !input.includes("@") && /^[0-9]{10}$/.test(cleanMobile);
    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.toLowerCase());

    if (!isMobile && !isEmail) {
      return res.status(400).json({ message: "Enter a valid 10-digit mobile number or email address" });
    }

    const query = isMobile
      ? { $or: [{ mobile: cleanMobile }, { email: input.toLowerCase() }] }
      : { email: input.toLowerCase() };

    const user = await User.findOne(query);

    if (!user || typeof user.passwordHash !== "string" || !/^\$2[aby]\$/.test(user.passwordHash)) {
      return res.status(401).json({ message: "Invalid mobile number/email or password" });
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ message: "Invalid mobile number/email or password" });
    }

    if (!accountEnabled(user)) return res.status(403).json({ message: "This account is suspended or inactive" });

    // Existing buyer/owner accounts now share the User role.
    if (["buyer", "owner"].includes(user.role as string)) user.role = "user";
    const portalError = checkPortalRoleAccess(portal, user.role);
    if (portalError) {
      return res.status(403).json({ code: "PORTAL_ROLE_MISMATCH", message: portalError });
    }
    if (user.role === "advisor" && !user.advisorCode) {
      user.advisorCode = await generateUniqueAdvisorCode();
    }

    const { accessToken, refreshToken } = generateTokens(user);

    user.refreshTokenHash = tokenDigest(refreshToken);
    user.refreshTokenExpiresAt = refreshExpiry(refreshToken);
    await user.save();

    res.json(sessionPayload(req, res, { accessToken, refreshToken }, user));
  } catch (error: any) {
    res.status(error?.status === 503 ? 503 : 500).json({ message: error?.status === 503 ? error.message : "An unexpected server error occurred" });
  }
});

const googleVerifier = new OAuth2Client();

function googleClientAudiences(): string[] {
  const raw = [
    process.env.GOOGLE_SIGN_IN_CLIENT_ID,
    process.env.GOOGLE_CLIENT_ID,
    process.env.VITE_GOOGLE_CLIENT_ID,
  ]
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .join(",");
  return Array.from(
    new Set(
      raw
        .split(",")
        .map((item) => item.trim())
        .filter((item) => item.length > 5 && !item.includes("your-client-id"))
    )
  );
}

export function googleSignInConfig() {
  const audiences = googleClientAudiences();
  return { enabled: audiences.length > 0, clientId: audiences[0] || null };
}

router.get("/google/config", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json(googleSignInConfig());
});

router.post("/google", async (req, res) => {
  const token = req.body?.credential ?? req.body?.idToken;
  if (typeof token !== "string" || !token || token.length > 8192) {
    return res.status(400).json({ message: "A Google ID token is required." });
  }
  const rawMode = req.body?.mode;
  const mode: "login" | "register" = rawMode === "register" ? "register" : "login";
  if (rawMode !== undefined && rawMode !== "login" && rawMode !== "register") {
    return res.status(400).json({ message: "Invalid Google authentication mode." });
  }
  const signupRole = mode === "register" ? parseSignupRole(req.body?.role ?? req.body?.accountType) : "user";
  if (!signupRole) {
    return res.status(400).json({ message: "Choose a valid account type: Client or Agent." });
  }
  if (mode === "register" && req.body?.termsAccepted === false) {
    return res.status(400).json({ message: "Accept the Terms & Conditions and Privacy Policy before registering." });
  }
  const audiences = googleClientAudiences();
  if (!audiences.length) return res.status(503).json({ message: "Google sign-in is not configured." });

  let profile;
  try {
    profile = (await googleVerifier.verifyIdToken({ idToken: token, audience: audiences })).getPayload();
  } catch {
    return res.status(401).json({ message: "Google sign-in could not be verified." });
  }
  const email = profile?.email?.trim().toLowerCase();
  if (!email || !profile?.sub || profile.email_verified !== true || (!email.endsWith("@gmail.com") && !profile.hd)) {
    return res.status(401).json({ message: "Google could not verify ownership of this email address." });
  }

  try {
    let user = await User.findOne({ googleId: profile.sub });
    if (user && (!["user", "agent"].includes(user.role) || !accountEnabled(user) || user.deletionRequestedAt)) {
      return res.status(403).json({ message: "This account cannot sign in with Google." });
    }
    if (user && mode === "register" && user.role !== signupRole) {
      const existingLabel = user.role === "agent" ? "Agent" : "Client";
      return res.status(409).json({
        code: "GOOGLE_ROLE_MISMATCH",
        message: `This Google account is already registered as a ${existingLabel}. Please sign in instead.`,
      });
    }
    const acceptTerms = req.body?.termsAccepted === true;
    const now = new Date();
    if (!user) {
      const existing = await User.findOne({ email });
      if (existing) {
        if (!["user", "agent"].includes(existing.role) || !accountEnabled(existing) || existing.deletionRequestedAt) {
          return res.status(403).json({ message: "This account cannot sign in with Google." });
        }
        if (mode === "register" && existing.role !== signupRole) {
          const existingLabel = existing.role === "agent" ? "Agent" : "Client";
          return res.status(409).json({
            code: "GOOGLE_ROLE_MISMATCH",
            message: `This Google account is already registered as a ${existingLabel}. Please sign in instead.`,
          });
        }
        if (existing.googleId && existing.googleId !== profile.sub) {
          return res.status(409).json({ message: "This email is already linked to another Google account." });
        }
        const hadVerifiedEmail = Boolean(existing.emailVerifiedAt);
        const updateDoc: Record<string, any> = {
          $set: {
            googleId: profile.sub,
            ...(!hadVerifiedEmail ? { emailVerifiedAt: now } : {}),
            ...(acceptTerms && !existing.termsAcceptedAt ? { termsAcceptedAt: now } : {}),
          },
        };
        if (!hadVerifiedEmail) {
          // Pre-account takeover defense: revoke any unverified password and active sessions
          // before trusting this Google-verified identity on an existing unverified email record.
          updateDoc.$unset = { passwordHash: 1, refreshTokenHash: 1, refreshTokenExpiresAt: 1 };
          updateDoc.$inc = { sessionVersion: 1 };
        }
        const linked = await User.findOneAndUpdate(
          {
            _id: existing._id,
            role: { $in: ["user", "agent"] },
            isSuspended: { $ne: true },
            isActive: { $ne: false },
            deletionRequestedAt: { $exists: false },
            $or: [{ googleId: { $exists: false } }, { googleId: null }],
          },
          updateDoc,
          { returnDocument: "after", runValidators: true }
        );
        if (!linked) {
          return res.status(409).json({ message: "Please try signing in with Google again." });
        }
        if (!hadVerifiedEmail) {
          await Promise.all([
            PasswordReset.deleteMany({ $or: [{ userId: linked._id }, { email }] }).catch(() => {}),
            LoginOtp.deleteMany({ $or: [{ userId: linked._id }, { destination: email }] }).catch(() => {}),
          ]);
        }
        user = linked;
      } else {
        if (mode === "login") {
          return res.status(404).json({
            code: "GOOGLE_ACCOUNT_NOT_FOUND",
            message: "No MalikSe account was found for this Google account. Please create an account first.",
          });
        }
        user = new User({
          name: (profile.name?.trim() || email.split("@")[0]).slice(0, 120),
          email,
          googleId: profile.sub,
          role: signupRole,
          emailVerifiedAt: now,
          ...(acceptTerms ? { termsAcceptedAt: now } : {}),
        });
      }
    } else if (acceptTerms && !user.termsAcceptedAt) {
      user.termsAcceptedAt = now;
    }

    const { accessToken, refreshToken } = generateTokens(user);
    user.refreshTokenHash = tokenDigest(refreshToken);
    user.refreshTokenExpiresAt = refreshExpiry(refreshToken);
    await user.save();
    res.json(sessionPayload(req, res, { accessToken, refreshToken }, user));
  } catch (error: any) {
    if (error?.code === 11000) return res.status(409).json({ message: "This account already exists. Please sign in again." });
    res.status(500).json({ message: "Google sign-in is temporarily unavailable." });
  }
});

// POST /auth/kyc/demo — disabled unless KYC_DEMO_MODE=true is explicitly configured.
router.post("/kyc/demo", authGuard, async (req: any, res) => {
  if (!kycDemoMode()) return res.status(403).json({ message: "Identity verification requires Verifier review" });
  try {
  if (!["user", "agent"].includes(req.user.role)) return res.status(403).json({ message: "User or Agent role required" });
  const user = await User.findById(req.user.id);
  if (!user) return res.status(404).json({ message: "User not found" });
  user.demoKycComplete = true;
  await user.save();
  res.json({ demoKycComplete: true, demoOnly: true });
  } catch { res.status(503).json({ message: "Account service is temporarily unavailable" }); }
});

// POST /auth/refresh
router.post("/refresh", async (req, res) => {
  try {
    const refreshToken = refreshFromRequest(req);
    if (typeof refreshToken !== "string" || !refreshToken) {
      return res.status(401).json({ message: "Refresh token is required" });
    }

    // Verify token signature
    const decoded = jwt.verify(refreshToken, REFRESH_SECRET, { algorithms: ["HS256"] }) as {
      id: string;
      role: string;
      sessionVersion?: number;
    };
    const user = await User.findById(decoded.id);

    if (
      !user ||
      !accountEnabled(user) ||
      user.deletionRequestedAt ||
      decoded.role !== user.role ||
      decoded.sessionVersion !== (user.sessionVersion ?? 0)
    ) {
      return res.status(401).json({ message: "Invalid refresh token" });
    }
    const tokens = generateTokens(user);
    const expectedVersion = user.sessionVersion ?? 0;
    // Compare and replace in one write: only one concurrent refresh may win.
    const rotated = await User.updateOne(
      {
        _id: user._id,
        role: user.role,
        refreshTokenHash: tokenDigest(refreshToken),
        ...(expectedVersion === 0
          ? { $or: [{ sessionVersion: 0 }, { sessionVersion: { $exists: false } }] }
          : { sessionVersion: expectedVersion }),
        $and: [
          { $or: [{ refreshTokenExpiresAt: { $gt: new Date() } }, { refreshTokenExpiresAt: { $exists: false } }] },
        ],
        isSuspended: { $ne: true },
        isActive: { $ne: false },
        deletionRequestedAt: { $exists: false },
      },
      { $set: { refreshTokenHash: tokenDigest(tokens.refreshToken), refreshTokenExpiresAt: refreshExpiry(tokens.refreshToken) } }
    );
    if (!rotated.modifiedCount) return res.status(401).json({ message: "Refresh token mismatch or expired. Please sign in again" });
    res.json(sessionPayload(req, res, tokens, user));
  } catch (error: any) {
    return res.status(401).json({ message: "Invalid or expired refresh token" });
  }
});

// POST /auth/logout
router.post("/logout", authGuard, async (req: any, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (user) {
      await User.updateOne({ _id: user._id }, { $inc: { sessionVersion: 1 }, $unset: { refreshTokenHash: 1, refreshTokenExpiresAt: 1 } });
    }
    clearCookieSession(res);
    res.json({ message: "Logged out successfully" });
  } catch (error: any) {
    res.status(error?.status === 503 ? 503 : 500).json({ message: error?.status === 503 ? error.message : "An unexpected server error occurred" });
  }
});

// GET /auth/me
router.get("/me", authGuard, async (req: any, res) => {
  try {
    res.json(req.account);
  } catch (error: any) {
    res.status(error?.status === 503 ? 503 : 500).json({ message: error?.status === 503 ? error.message : "An unexpected server error occurred" });
  }
});

// POST /auth/change-password
router.post(
  "/change-password",
  authGuard,
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 15,
    keyGenerator: (req: any) => (req.user?.id ? `pwchange:${req.user.id}` : "pwchange:anonymous"),
    standardHeaders: "draft-8",
    legacyHeaders: false,
    validate: { xForwardedForHeader: false, default: true },
  }),
  async (req: any, res) => {
    try {
      const { oldPassword, newPassword, confirmPassword } = req.body;

      if (!req.user?.id) {
        return res.status(401).json({ message: "Authentication required" });
      }

      const user = await User.findById(req.user.id);
      if (!user) {
        return res.status(404).json({ message: "User account not found" });
      }

      if (user.isSuspended) {
        return res.status(403).json({ message: "Your account has been suspended by the administrator." });
      }
      if (user.isActive === false) {
        return res.status(403).json({ message: "Your staff account has been deactivated." });
      }

      // If user has a real current password, oldPassword is required and verified
      const hasRealPassword = Boolean(
        user.passwordHash &&
        typeof user.passwordHash === "string" &&
        !user.passwordHash.startsWith("google_oauth") &&
        /^\$2[aby]\$/.test(user.passwordHash)
      );

      if (hasRealPassword) {
        if (!oldPassword || typeof oldPassword !== "string") {
          return res.status(400).json({ message: "Please enter your current password." });
        }
        const isMatch = await bcrypt.compare(oldPassword, user.passwordHash!);
        if (!isMatch) {
          return res.status(400).json({ message: "The current password you entered is incorrect." });
        }
      }

      // Validate new password format and role-based minimum length (8 for staff, 6 for users)
      const passwordPolicyError = validateNewPassword(newPassword, user.role);
      if (passwordPolicyError) {
        return res.status(400).json({ message: passwordPolicyError });
      }

      // Check confirm password if provided
      if (confirmPassword !== undefined && confirmPassword !== newPassword) {
        return res.status(400).json({ message: "New password and confirm password do not match." });
      }

      // If user had an existing password, ensure new password is not identical to current password
      if (hasRealPassword) {
        const isSame = await bcrypt.compare(newPassword, user.passwordHash!);
        if (isSame) {
          return res.status(400).json({ message: "New password must be different from your current password." });
        }
      }

      // Weak password checks (common strings, sequential digits, personal info)
      const weakReason = isWeakPassword(newPassword, {
        name: user.name,
        mobile: user.mobile,
        email: user.email,
      });
      if (weakReason) {
        return res.status(400).json({ message: weakReason });
      }

      // Hash new password and update atomically on sessionVersion to avoid concurrent races
      const currentVersion = user.sessionVersion ?? 0;
      const nextVersion = currentVersion + 1;
      const passwordHash = await bcrypt.hash(newPassword, 10);
      const { accessToken, refreshToken } = generateTokens({
        _id: user._id,
        role: user.role,
        sessionVersion: nextVersion,
      });
      const updatedUser = await User.findOneAndUpdate(
        {
          _id: user._id,
          ...(currentVersion === 0
            ? { $or: [{ sessionVersion: 0 }, { sessionVersion: { $exists: false } }] }
            : { sessionVersion: currentVersion }),
        },
        {
          $set: {
            passwordHash,
            sessionVersion: nextVersion,
            refreshTokenHash: tokenDigest(refreshToken),
            refreshTokenExpiresAt: refreshExpiry(refreshToken),
          },
        },
        { returnDocument: "after" }
      );
      if (!updatedUser) {
        return res.status(409).json({ message: "Your session or password changed in another request. Please try again." });
      }

      // Dispatch confirmation email if user has a registered email address
      let emailSent = false;
      const targetEmail = updatedUser.email?.trim().toLowerCase();
      if (targetEmail) {
        try {
          const mailResult = await sendPasswordChangeConfirmationEmail(
            targetEmail,
            updatedUser.name,
            { ip: req.ip, reason: "changed" }
          );
          emailSent = Boolean(mailResult.success);
        } catch (mailError: any) {
          console.error("[Auth] Confirmation email delivery failed:", mailError?.message || mailError);
        }
      }

      return res.status(200).json({
        message: "Password changed successfully.",
        emailSent,
        email: targetEmail || null,
        ...sessionPayload(req, res, { accessToken, refreshToken }, updatedUser),
      });
    } catch (error: any) {
      console.error("[Auth] Change password failed:", error?.message || error);
      res.status(error?.status === 503 ? 503 : 500).json({
        message: error?.status === 503 ? error.message : "Password change service temporarily unavailable. Please try again.",
      });
    }
  }
);

// POST /auth/forgot-password
router.post(
  "/forgot-password",
  rateLimit({ windowMs: 60000, limit: 15, standardHeaders: "draft-8", legacyHeaders: false, validate: { xForwardedForHeader: false, default: true } }),
  async (req, res) => {
    try {
      const rawInput = req.body.identifier || req.body.mobile || req.body.email;
      if (typeof rawInput !== "string" || !rawInput.trim()) {
        return res.status(400).json({ message: "Enter your registered mobile number or email" });
      }

      const input = rawInput.trim();
      const cleanMobile = input.replace(/\D/g, "");
      const isMobile = mobilePattern.test(cleanMobile);
      const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.toLowerCase());

      if (!isMobile && !isEmail) {
        return res.status(400).json({ message: "Enter a valid 10-digit mobile number or email address" });
      }

      const user = await User.findOne(isEmail ? { email: input.toLowerCase() } : { mobile: cleanMobile });
      if (!user || !accountEnabled(user) || !(isEmail ? user.emailVerifiedAt : user.mobileVerifiedAt)) {
        return res.json(resetResponse());
      }

      const now = new Date();
      const resetKey = String(user._id);

      await PasswordReset.updateOne(
        { _id: resetKey },
        { $setOnInsert: { deleteAt: new Date(Date.now() + 86400000) } },
        { upsert: true }
      );

      const challengeId = randomUUID();
      const pending = await PasswordReset.findOneAndUpdate(
        {
          _id: resetKey,
          $and: [
            { $or: [{ resendAt: { $lte: now } }, { resendAt: { $exists: false } }] },
            { $or: [{ lockUntil: { $lte: now } }, { lockUntil: { $exists: false } }] },
          ],
        },
        {
          $set: {
            challengeId,
            userId: user._id,
            identifier: input,
            mobile: user.mobile,
            email: user.email || undefined,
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
        return res.json(resetResponse());
      }

      const stubCode = process.env.NODE_ENV === "test" ? process.env.OTP_STUB_CODE?.trim() : undefined;
      const code = stubCode || randomInt(0, 1000000).toString().padStart(6, "0");
      const delivery = await deliverResetOtp(user, isEmail ? "email" : "mobile", code);

      const expiresAt = new Date(Date.now() + 120000);
      const resendAt = new Date(Date.now() + 60000);

      await PasswordReset.updateOne(
        { _id: resetKey, challengeId },
        {
          $set: {
            otpHash: resetOtpDigest(challengeId, code),
            provider: delivery.provider,
            expiresAt,
            resendAt,
            lockUntil: new Date(0),
            deleteAt: new Date(Date.now() + 86400000),
          },
        }
      );

      return res.json(resetResponse(challengeId, stubCode ? code : undefined));
    } catch {
      // Provider failure does not reveal account existence to an unauthenticated caller.
      console.warn("[Recovery] Delivery unavailable");
      res.json(resetResponse());
    }
  }
);

// POST /auth/forgot-password/resend
router.post(
  "/forgot-password/resend",
  rateLimit({ windowMs: 60000, limit: 10, standardHeaders: "draft-8", legacyHeaders: false, validate: { xForwardedForHeader: false, default: true } }),
  async (req, res) => {
    try {
      const { challengeId } = req.body;
      if (typeof challengeId !== "string" || !challengeId.trim()) {
        return res.status(400).json({ message: "Challenge ID is required to resend OTP" });
      }

      const now = new Date();
      const existing = await PasswordReset.findOne({ challengeId: challengeId.trim() });
      if (!existing) {
        return res.json(resetResponse());
      }

      if (existing.resendAt && existing.resendAt > now) {
        return res.json(resetResponse());
      }

      const user = await User.findById(existing.userId);
      if (!user || !accountEnabled(user)) {
        return res.json(resetResponse());
      }

      const newChallengeId = randomUUID();
      const stubCode = process.env.NODE_ENV === "test" ? process.env.OTP_STUB_CODE?.trim() : undefined;
      const code = stubCode || randomInt(0, 1000000).toString().padStart(6, "0");
      const claimed = await PasswordReset.findOneAndUpdate(
        { _id: existing._id, challengeId: existing.challengeId, resendAt: { $lte: now }, lockUntil: { $lte: now } },
        { $set: { challengeId: newChallengeId, expiresAt: now, lockUntil: new Date(Date.now() + 30000), resendAt: new Date(Date.now() + 60000) }, $unset: { resetGrantHash: "" } },
        { returnDocument: "after" }
      );
      if (!claimed) return res.json(resetResponse());
      const delivery = await deliverResetOtp(user, existing.identifier.includes("@") ? "email" : "mobile", code);

      const expiresAt = new Date(Date.now() + 120000);
      const resendAt = new Date(Date.now() + 60000);

      await PasswordReset.updateOne(
        { _id: existing._id, challengeId: newChallengeId },
        {
          $set: {
            challengeId: newChallengeId,
            otpHash: resetOtpDigest(newChallengeId, code),
            provider: delivery.provider,
            expiresAt,
            resendAt,
            lockUntil: new Date(0),
            attempts: 0,
          },
        }
      );

      return res.json(resetResponse(newChallengeId, stubCode ? code : undefined));
    } catch (error: any) {
      res.json(resetResponse());
    }
  }
);

const resetGrantDigest = (grant: string) => createHash("sha256").update(grant).digest("hex");

router.post(
  "/forgot-password/verify",
  rateLimit({ windowMs: 60000, limit: 15, standardHeaders: "draft-8", legacyHeaders: false, validate: { xForwardedForHeader: false, default: true } }),
  async (req, res) => {
    const challengeId = typeof req.body?.challengeId === "string" ? req.body.challengeId.trim() : "";
    const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
    if (!challengeId || !/^\d{6}$/.test(code)) {
      return res.status(400).json({ message: "Enter the 6-digit verification code." });
    }
    const now = new Date();
    const lockUntil = new Date(now.getTime() + 30000);
    let locked = false;
    try {
      const pending = await PasswordReset.findOneAndUpdate(
        { challengeId, expiresAt: { $gt: now }, lockUntil: { $lte: now }, attempts: { $lt: 5 }, resetGrantHash: { $exists: false } },
        { $inc: { attempts: 1 }, $set: { lockUntil } },
        { returnDocument: "after" },
      );
      if (!pending) return res.status(400).json({ message: "Code expired or maximum attempts reached. Request a new code." });
      locked = true;
      const valid = pending.provider === "twilio-verify" && pending.mobile
        ? await checkTwilioVerification(pending.mobile, code)
        : pending.provider === "local" && verifyPasswordResetOtp(challengeId, code, pending.otpHash);
      if (!valid) return res.status(400).json({ code: "INCORRECT_RESET_CODE", message: "Incorrect code. Please try again." });

      const resetToken = randomBytes(32).toString("base64url");
      const expiresInSeconds = 300;
      const update = await PasswordReset.updateOne(
        { challengeId, lockUntil, expiresAt: { $gt: new Date() } },
        { $set: { resetGrantHash: resetGrantDigest(resetToken), expiresAt: new Date(Date.now() + expiresInSeconds * 1000), lockUntil: new Date(0) } },
      );
      if (!update.matchedCount) return res.status(400).json({ message: "Code expired. Request a new code." });
      res.setHeader("Cache-Control", "no-store");
      return res.json({ resetToken, expiresInSeconds });
    } catch {
      return res.status(500).json({ message: "Could not verify the code. Please try again." });
    } finally {
      if (locked) await PasswordReset.updateOne({ challengeId, lockUntil }, { $set: { lockUntil: new Date(0) } }).catch(() => {});
    }
  },
);

// POST /auth/reset-password
router.post(
  "/reset-password",
  rateLimit({ windowMs: 60000, limit: 15, standardHeaders: "draft-8", legacyHeaders: false, validate: { xForwardedForHeader: false, default: true } }),
  async (req, res) => {
    const rawChallengeId = String(req.body.challengeId || "").trim();
    const cleanCode = String(req.body.code ?? "").trim();
    const { newPassword, resetToken } = req.body;
    const usingGrant = typeof resetToken === "string" && /^[A-Za-z0-9_-]{43}$/.test(resetToken);

    if (!rawChallengeId || (resetToken !== undefined ? !usingGrant : !/^\d{6}$/.test(cleanCode))) {
      return res.status(400).json({ message: "Enter the 6-digit verification code sent to your registered mobile/email" });
    }

    if (typeof newPassword !== "string" || newPassword.length < 6 || Buffer.byteLength(newPassword, "utf8") > 72) {
      return res
        .status(400)
        .json({ message: "New password must be at least 6 characters and at most 72 UTF-8 bytes" });
    }

    const commonWeak = isWeakPassword(newPassword);
    if (commonWeak) {
      return res.status(400).json({ message: commonWeak });
    }

    let locked = false;
    const lockUntil = new Date(Date.now() + 30000);
    const credential = usingGrant ? { resetGrantHash: resetGrantDigest(resetToken) } : { resetGrantHash: { $exists: false } };

    try {
      const pending = await PasswordReset.findOneAndUpdate(
        {
          challengeId: rawChallengeId,
          expiresAt: { $gt: new Date() },
          lockUntil: { $lte: new Date() },
          ...credential,
          ...(!usingGrant && { attempts: { $lt: 5 } }),
        },
        {
          ...(!usingGrant && { $inc: { attempts: 1 } }),
          $set: { lockUntil },
        },
        { returnDocument: "after" }
      );

      if (!pending || (!usingGrant && pending.provider !== "twilio-verify" && !pending.otpHash)) {
        return res
          .status(400)
          .json({ message: "OTP expired, invalid session, or maximum attempts exceeded. Please request a new OTP." });
      }
      locked = true;

      let codeValid = usingGrant;

      if (!usingGrant && pending.provider === "twilio-verify" && pending.mobile) {
        codeValid = await checkTwilioVerification(pending.mobile, cleanCode);
      } else if (!usingGrant && pending.provider === "local") {
        codeValid = verifyPasswordResetOtp(rawChallengeId, cleanCode, pending.otpHash!);
      }

      if (!codeValid) {
        return res.status(400).json({ message: "Incorrect verification code. Please try again." });
      }

      // Find user BEFORE consuming the challenge so role-based policy or weak-password errors
      // never burn a verified reset OTP or resetToken.
      const user = await User.findById(pending.userId);
      if (!user) {
        return res.status(404).json({ message: "User account not found." });
      }
      if (!accountEnabled(user)) {
        return res.status(403).json({ message: "This account is suspended or inactive." });
      }

      if ((pending.identifier.includes("@") ? user.email !== pending.email || !user.emailVerifiedAt : user.mobile !== pending.mobile || !user.mobileVerifiedAt)) {
        return res.status(400).json({ message: "Recovery contact changed. Start again or contact support." });
      }

      const rolePasswordError = validateNewPassword(newPassword, user.role);
      if (rolePasswordError) {
        return res.status(400).json({ message: rolePasswordError });
      }

      const contextWeak = isWeakPassword(newPassword, {
        name: user.name,
        mobile: user.mobile || pending.mobile || undefined,
        email: user.email || pending.email || undefined,
      });
      if (contextWeak) {
        return res.status(400).json({ message: contextWeak });
      }

      // Consume challenge atomically
      const consumed = await PasswordReset.findOneAndUpdate(
        { challengeId: rawChallengeId, lockUntil, expiresAt: { $gt: new Date() }, ...credential },
        { $set: { expiresAt: new Date(0) } }
      );
      if (!consumed) {
        return res.status(400).json({ message: "OTP expired. Please request a new code." });
      }

      // Hash new password and save
      const passwordHash = await bcrypt.hash(newPassword, 10);
      user.passwordHash = passwordHash;
      user.sessionVersion = (user.sessionVersion ?? 0) + 1;

      // Invalidate old refresh tokens and issue fresh login tokens
      const { accessToken, refreshToken } = generateTokens(user);
      user.refreshTokenHash = tokenDigest(refreshToken);
      user.refreshTokenExpiresAt = refreshExpiry(refreshToken);
      await user.save();

      // Delete password reset record
      await PasswordReset.deleteOne({ _id: pending._id });

      // Send security alert email if user has a registered email address (never fail the reset response)
      let emailSent = false;
      const targetEmail = user.email?.trim().toLowerCase();
      if (targetEmail) {
        try {
          const mailResult = await sendPasswordChangeConfirmationEmail(
            targetEmail,
            user.name,
            { ip: req.ip, reason: "reset" }
          );
          emailSent = Boolean(mailResult.success);
        } catch (mailError: any) {
          console.error("[Auth] Reset confirmation email delivery failed:", mailError?.message || mailError);
        }
      }

      return res.status(200).json({
        message: "Password reset successfully.",
        emailSent,
        email: targetEmail || null,
        ...sessionPayload(req, res, { accessToken, refreshToken }, user),
      });
    } catch (error: any) {
      return res.status(500).json({ message: "Password reset service temporarily unavailable. Please try again." });
    } finally {
      if (locked) {
        await PasswordReset.updateOne({ challengeId: rawChallengeId, lockUntil }, { $set: { lockUntil: new Date(0) } }).catch(() => {});
      }
    }
  }
);

// POST /auth/login-otp/request (strictly existing verified accounts; no auto-signup)
router.post(
  "/login-otp/request",
  rateLimit({ windowMs: 60000, limit: 15, standardHeaders: "draft-8", legacyHeaders: false, validate: { xForwardedForHeader: false, default: true } }),
  async (req, res) => {
    try {
      const rawInput = req.body.identifier || req.body.mobile || req.body.email;
      const portal = parseLoginPortal(req.body.portal);
      if (portal === null) {
        return res.status(400).json({ message: "Invalid sign-in portal. Choose Client or Staff." });
      }
      if (typeof rawInput !== "string" || !rawInput.trim()) {
        return res.status(400).json({ message: "Enter your registered mobile number or email address." });
      }
      const input = rawInput.trim();
      const cleanMobile = input.replace(/\D/g, "");
      const isEmail = input.includes("@") && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.toLowerCase());
      const isMobile = !input.includes("@") && mobilePattern.test(cleanMobile);
      if (!isMobile && !isEmail) {
        return res.status(400).json({ message: "Enter a valid 10-digit mobile number or email address." });
      }

      const channel: "email" | "mobile" = isEmail ? "email" : "mobile";
      const user = await User.findOne(isEmail ? { email: input.toLowerCase() } : { mobile: cleanMobile });
      const contactLabel = isEmail ? "email address" : "mobile number";
      if (!user) {
        return res.status(404).json({
          code: "LOGIN_CONTACT_NOT_REGISTERED",
          message: `No account is registered with this ${contactLabel}. Please create an account first.`,
        });
      }
      if (!accountEnabled(user)) {
        return res.status(403).json({ message: "This account is suspended or inactive." });
      }
      const otpPortalError = checkPortalRoleAccess(portal, user.role);
      if (otpPortalError) {
        return res.status(403).json({ code: "PORTAL_ROLE_MISMATCH", message: otpPortalError });
      }
      if (!(isEmail ? user.emailVerifiedAt : user.mobileVerifiedAt)) {
        return res.status(400).json({
          code: "LOGIN_CONTACT_UNVERIFIED",
          message: `This ${contactLabel} is not verified for OTP sign-in. Sign in with your password instead.`,
        });
      }

      const now = new Date();
      const key = String(user._id);
      await LoginOtp.updateOne({ _id: key }, { $setOnInsert: { deleteAt: new Date(Date.now() + 86400000) } }, { upsert: true });

      const challengeId = randomUUID();
      const pending = await LoginOtp.findOneAndUpdate(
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
            channel,
            destination: isEmail ? user.email : user.mobile,
            lockUntil: new Date(Date.now() + 30000),
            resendAt: new Date(Date.now() + 60000),
            expiresAt: now,
            attempts: 0,
          },
        },
        { returnDocument: "after" }
      );
      if (!pending) {
        const existing = await LoginOtp.findById(key).lean();
        const retryAfterSeconds = Math.max(
          1,
          Math.ceil((Math.max(existing?.resendAt?.getTime() ?? 0, existing?.lockUntil?.getTime() ?? 0) - Date.now()) / 1000)
        );
        return res.status(429).json({ message: "Please wait before requesting another sign-in OTP.", retryAfterSeconds });
      }

      const stubCode = process.env.NODE_ENV === "test" ? process.env.OTP_STUB_CODE?.trim() : undefined;
      const code = stubCode || randomInt(0, 1000000).toString().padStart(6, "0");
      try {
        const delivery = await deliverLoginOtp(user, channel, code);
        await LoginOtp.updateOne(
          { _id: key, challengeId },
          {
            $set: {
              otpHash: loginOtpDigest(challengeId, code),
              provider: delivery.provider,
              expiresAt: new Date(Date.now() + 120000),
              resendAt: new Date(Date.now() + 60000),
              lockUntil: new Date(0),
              deleteAt: new Date(Date.now() + 86400000),
            },
          }
        );
        return res.status(202).json({
          challengeId,
          channel,
          destination: delivery.masked,
          expiresInSeconds: 120,
          resendAfterSeconds: 60,
          message: `Sign-in OTP sent to ${delivery.masked}.`,
          ...(process.env.NODE_ENV === "test" && stubCode ? { stubCode: code } : {}),
        });
      } catch (err: any) {
        await LoginOtp.updateOne({ _id: key, challengeId }, { $set: { lockUntil: new Date(0), resendAt: new Date(0), expiresAt: new Date(0) } }).catch(() => {});
        return res.status(err?.status || 503).json({ message: err?.message || "Could not deliver sign-in OTP right now. Please try again or use your password." });
      }
    } catch {
      return res.status(503).json({ message: "OTP sign-in is temporarily unavailable. Please try again or use your password." });
    }
  }
);

// POST /auth/login-otp/resend
router.post(
  "/login-otp/resend",
  rateLimit({ windowMs: 60000, limit: 10, standardHeaders: "draft-8", legacyHeaders: false, validate: { xForwardedForHeader: false, default: true } }),
  async (req, res) => {
    try {
      const { challengeId } = req.body;
      if (typeof challengeId !== "string" || !challengeId.trim()) {
        return res.status(400).json({ message: "Challenge ID is required to resend OTP." });
      }
      const existing = await LoginOtp.findOne({ challengeId: challengeId.trim() });
      if (!existing) {
        return res.status(404).json({ message: "OTP session expired. Request a new sign-in OTP." });
      }
      const now = new Date();
      const locked = await LoginOtp.findOneAndUpdate(
        {
          _id: existing._id,
          challengeId: existing.challengeId,
          $and: [
            { $or: [{ resendAt: { $lte: now } }, { resendAt: { $exists: false } }] },
            { $or: [{ lockUntil: { $lte: now } }, { lockUntil: { $exists: false } }] },
          ],
        },
        { $set: { lockUntil: new Date(Date.now() + 30000), resendAt: new Date(Date.now() + 60000), attempts: 0 } },
        { returnDocument: "after" }
      );
      if (!locked) {
        const retryAfterSeconds = Math.max(1, Math.ceil(((existing.resendAt?.getTime() ?? 0) - Date.now()) / 1000));
        return res.status(429).json({ message: "Please wait before resending the OTP.", retryAfterSeconds });
      }
      const user = await User.findById(existing.userId);
      if (!user || !accountEnabled(user)) {
        return res.status(403).json({ message: "This account is suspended or inactive." });
      }
      const stubCode = process.env.NODE_ENV === "test" ? process.env.OTP_STUB_CODE?.trim() : undefined;
      const code = stubCode || randomInt(0, 1000000).toString().padStart(6, "0");
      try {
        const delivery = await deliverLoginOtp(user, existing.channel as "email" | "mobile", code);
        await LoginOtp.updateOne(
          { _id: existing._id, challengeId: existing.challengeId },
          {
            $set: {
              otpHash: loginOtpDigest(existing.challengeId, code),
              provider: delivery.provider,
              expiresAt: new Date(Date.now() + 120000),
              resendAt: new Date(Date.now() + 60000),
              lockUntil: new Date(0),
              deleteAt: new Date(Date.now() + 86400000),
            },
          }
        );
        return res.status(202).json({
          challengeId: existing.challengeId,
          channel: existing.channel,
          destination: delivery.masked,
          expiresInSeconds: 120,
          resendAfterSeconds: 60,
          message: `A new sign-in OTP has been sent to ${delivery.masked}.`,
          ...(process.env.NODE_ENV === "test" && stubCode ? { stubCode: code } : {}),
        });
      } catch (err: any) {
        await LoginOtp.updateOne({ _id: existing._id, challengeId: existing.challengeId }, { $set: { lockUntil: new Date(0), resendAt: new Date(0) } }).catch(() => {});
        return res.status(err?.status || 503).json({ message: err?.message || "Could not resend sign-in OTP." });
      }
    } catch {
      return res.status(503).json({ message: "OTP resend is temporarily unavailable." });
    }
  }
);

// POST /auth/login-otp/verify
router.post(
  "/login-otp/verify",
  rateLimit({ windowMs: 60000, limit: 20, standardHeaders: "draft-8", legacyHeaders: false, validate: { xForwardedForHeader: false, default: true } }),
  async (req, res) => {
    const rawChallengeId = typeof req.body.challengeId === "string" ? req.body.challengeId.trim() : "";
    const cleanCode = String(req.body.code || "").replace(/\D/g, "").slice(0, 6);
    if (!rawChallengeId || cleanCode.length !== 6) {
      return res.status(400).json({ message: "Enter the 6-digit sign-in OTP." });
    }
    const now = new Date();
    const lockUntil = new Date(Date.now() + 30000);
    let locked = false;
    try {
      const pending = await LoginOtp.findOneAndUpdate(
        {
          challengeId: rawChallengeId,
          expiresAt: { $gt: now },
          attempts: { $lt: 5 },
          $or: [{ lockUntil: { $lte: now } }, { lockUntil: { $exists: false } }],
        },
        { $set: { lockUntil }, $inc: { attempts: 1 } },
        { returnDocument: "after" }
      );
      if (!pending) {
        return res.status(400).json({ message: "OTP expired or too many attempts. Request a new sign-in OTP." });
      }
      locked = true;

      let codeValid = false;
      if (pending.provider === "twilio-verify" && pending.channel === "mobile") {
        try {
          codeValid = await checkTwilioVerification(pending.destination, cleanCode);
        } catch {
          codeValid = false;
        }
      } else {
        codeValid = timingSafeMatch(loginOtpDigest(rawChallengeId, cleanCode), pending.otpHash);
      }

      if (!codeValid) {
        await LoginOtp.updateOne({ _id: pending._id, challengeId: rawChallengeId }, { $set: { lockUntil: new Date(0) } });
        locked = false;
        return res.status(400).json({ message: "Incorrect OTP. Please enter the latest 6-digit code received or click Resend." });
      }

      const consumed = await LoginOtp.findOneAndUpdate(
        { _id: pending._id, challengeId: rawChallengeId, expiresAt: { $gt: new Date() } },
        { $set: { expiresAt: new Date(0) } }
      );
      if (!consumed) {
        return res.status(400).json({ message: "OTP expired. Please request a new sign-in OTP." });
      }

      const user = await User.findById(pending.userId);
      if (!user) return res.status(404).json({ message: "User account not found." });
      if (!accountEnabled(user)) return res.status(403).json({ message: "This account is suspended or inactive." });
      if (pending.channel === "email" ? (user.email !== pending.destination || !user.emailVerifiedAt) : (user.mobile !== pending.destination || !user.mobileVerifiedAt)) {
        return res.status(400).json({ message: "Sign-in contact changed. Start again or use your password." });
      }

      if (["buyer", "owner"].includes(user.role as string)) user.role = "user";
      const verifyPortal = parseLoginPortal(req.body?.portal);
      if (verifyPortal === null) {
        return res.status(400).json({ message: "Invalid sign-in portal. Choose Client or Staff." });
      }
      const verifyPortalError = checkPortalRoleAccess(verifyPortal, user.role);
      if (verifyPortalError) {
        return res.status(403).json({ code: "PORTAL_ROLE_MISMATCH", message: verifyPortalError });
      }
      if (user.role === "advisor" && !user.advisorCode) {
        user.advisorCode = await generateUniqueAdvisorCode();
      }

      const { accessToken, refreshToken } = generateTokens(user);
      user.refreshTokenHash = tokenDigest(refreshToken);
      user.refreshTokenExpiresAt = refreshExpiry(refreshToken);
      await user.save();
      await LoginOtp.deleteOne({ _id: pending._id, challengeId: rawChallengeId });
      return res.status(200).json(sessionPayload(req, res, { accessToken, refreshToken }, user));
    } catch {
      return res.status(503).json({ message: "OTP verification unavailable. Please try again later." });
    } finally {
      if (locked) {
        await LoginOtp.updateOne({ challengeId: rawChallengeId, lockUntil }, { $set: { lockUntil: new Date(0) } }).catch(() => {});
      }
    }
  }
);

export default router;
