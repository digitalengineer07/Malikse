process.env.JWT_ACCESS_SECRET = "login-otp-test-access-secret-long-2026";
process.env.JWT_REFRESH_SECRET = "login-otp-test-refresh-secret-long-2026";
process.env.NODE_ENV = "test";
process.env.OTP_STUB_CODE = "123456";
process.env.REQUEST_LOGS = "false";

const assert = require("node:assert/strict");
const { describe, test } = require("node:test");
const express = require("express");
const mongoose = require("mongoose");

const authRoutes = require("../dist/routes/auth.routes").default;
const { User } = require("../dist/models/User.model");
const { LoginOtp } = require("../dist/models/LoginOtp.model");

const makeId = () => new mongoose.Types.ObjectId();

async function withServer(fn) {
  const app = express();
  app.use(express.json());
  app.use("/auth", authRoutes);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  try {
    await fn(base);
  } finally {
    await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
}

function patchMany(pairs) {
  const saved = pairs.map(([obj, key]) => [obj, key, obj[key]]);
  for (const [obj, key, val] of pairs) obj[key] = val;
  return () => {
    for (const [obj, key, old] of saved) obj[key] = old;
  };
}

describe("Passwordless Sign-In with OTP (registered accounts only)", () => {
  test("rejects unregistered number with 404 (no auto-signup)", async () => {
    const restore = patchMany([[User, "findOne", async () => null]]);
    try {
      await withServer(async (base) => {
        const res = await fetch(`${base}/auth/login-otp/request`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mobile: "9876543210" }),
        });
        assert.equal(res.status, 404);
        const body = await res.json();
        assert.equal(body.code, "LOGIN_CONTACT_NOT_REGISTERED");
      });
    } finally {
      restore();
    }
  });

  test("rejects unverified contact with 400 and suspended account with 403", async () => {
    const unverified = { _id: makeId(), mobile: "9876543211", role: "user", isActive: true, isSuspended: false, mobileVerifiedAt: undefined };
    const suspended = { _id: makeId(), mobile: "9876543212", role: "user", isActive: true, isSuspended: true, mobileVerifiedAt: new Date() };
    const restore = patchMany([
      [User, "findOne", async (q) => (q.mobile === "9876543211" ? unverified : suspended)],
    ]);
    try {
      await withServer(async (base) => {
        const r1 = await fetch(`${base}/auth/login-otp/request`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mobile: "9876543211" }),
        });
        assert.equal(r1.status, 400);
        const r2 = await fetch(`${base}/auth/login-otp/request`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mobile: "9876543212" }),
        });
        assert.equal(r2.status, 403);
      });
    } finally {
      restore();
    }
  });

  test("sends OTP, rejects wrong code, verifies valid code once, and issues session tokens", async () => {
    let savedDoc = null;
    const user = {
      _id: makeId(),
      name: "Genuine User",
      mobile: "9876543210",
      role: "user",
      sessionVersion: 0,
      isActive: true,
      isSuspended: false,
      mobileVerifiedAt: new Date(),
      async save() { return this; },
    };

    const restore = patchMany([
      [User, "findOne", async (q) => (q.mobile === "9876543210" ? user : null)],
      [User, "findById", async (id) => (String(id) === String(user._id) ? user : null)],
      [LoginOtp, "updateOne", async (filter, update, opts) => {
        if (opts?.upsert && !savedDoc) savedDoc = { _id: filter._id, ...(update.$setOnInsert || {}) };
        if (savedDoc && (!filter.challengeId || savedDoc.challengeId === filter.challengeId)) {
          Object.assign(savedDoc, update.$set || {});
        }
        return {};
      }],
      [LoginOtp, "findOneAndUpdate", async (filter, update) => {
        if (!savedDoc) return null;
        if (filter.challengeId && savedDoc.challengeId !== filter.challengeId) return null;
        if (filter.expiresAt?.$gt && !(savedDoc.expiresAt > filter.expiresAt.$gt)) return null;
        if (filter.attempts?.$lt !== undefined && !((savedDoc.attempts || 0) < filter.attempts.$lt)) return null;
        if (filter.$and) {
          const now = filter.$and[0].$or[0].resendAt.$lte;
          if (savedDoc.resendAt && savedDoc.resendAt > now) return null;
          if (savedDoc.lockUntil && savedDoc.lockUntil > now) return null;
        }
        Object.assign(savedDoc, update.$set || {});
        if (update.$inc?.attempts) savedDoc.attempts = (savedDoc.attempts || 0) + update.$inc.attempts;
        return { ...savedDoc };
      }],
      [LoginOtp, "findOne", async (q) => (savedDoc && savedDoc.challengeId === q.challengeId ? { ...savedDoc } : null)],
      [LoginOtp, "findById", () => ({ lean: async () => savedDoc })],
      [LoginOtp, "deleteOne", async () => { savedDoc = null; return {}; }],
    ]);

    try {
      await withServer(async (base) => {
        const reqRes = await fetch(`${base}/auth/login-otp/request`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mobile: "9876543210" }),
        });
        assert.equal(reqRes.status, 202);
        const challenge = await reqRes.json();
        assert.ok(challenge.challengeId);
        assert.equal(challenge.stubCode, "123456");

        // Cooldown enforced
        const earlyResend = await fetch(`${base}/auth/login-otp/resend`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ challengeId: challenge.challengeId }),
        });
        assert.equal(earlyResend.status, 429);

        // Wrong OTP rejected
        const badRes = await fetch(`${base}/auth/login-otp/verify`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ challengeId: challenge.challengeId, code: "000000" }),
        });
        assert.equal(badRes.status, 400);

        // Valid OTP succeeds & issues tokens
        const okRes = await fetch(`${base}/auth/login-otp/verify`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ challengeId: challenge.challengeId, code: "123456" }),
        });
        assert.equal(okRes.status, 200);
        const session = await okRes.json();
        assert.ok(session.accessToken);
        assert.ok(session.refreshToken);
        assert.equal(session.user.mobile, "9876543210");

        // Replay rejected (single-use)
        const replayRes = await fetch(`${base}/auth/login-otp/verify`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ challengeId: challenge.challengeId, code: "123456" }),
        });
        assert.equal(replayRes.status, 400);
      });
    } finally {
      restore();
    }
  });
});
