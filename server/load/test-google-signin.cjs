process.env.JWT_ACCESS_SECRET = "google-signin-test-access-secret-long-2026";
process.env.JWT_REFRESH_SECRET = "google-signin-test-refresh-secret-long-2026";
process.env.GOOGLE_CLIENT_ID = "test-google-client.apps.googleusercontent.com";
process.env.NODE_ENV = "test";
process.env.REQUEST_LOGS = "false";

const assert = require("node:assert/strict");
const { describe, test } = require("node:test");
const express = require("express");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const { OAuth2Client } = require("google-auth-library");

const authRoutes = require("../dist/routes/auth.routes").default;
const { User } = require("../dist/models/User.model");
const { LoginOtp } = require("../dist/models/LoginOtp.model");
const { PasswordReset } = require("../dist/models/PasswordReset.model");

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

function fakeTicket(payload) {
  return { getPayload: () => payload };
}

function makeFakeUserDoc(initial) {
  const doc = {
    _id: makeId(),
    role: "user",
    name: "Test User",
    isActive: true,
    isSuspended: false,
    sessionVersion: 0,
    saved: false,
    async save() {
      this.saved = true;
      return this;
    },
    ...initial,
  };
  return doc;
}

describe("Google Sign-In with secure verified-email account linking", () => {
  test("creates a new Google-linked user when no account exists", async () => {
    let createdDoc = null;
    const restore = patchMany([
      [OAuth2Client.prototype, "verifyIdToken", async () => fakeTicket({
        sub: "google-sub-new",
        email: "newuser@gmail.com",
        email_verified: true,
        name: "New User",
      })],
      [User, "findOne", async () => null],
      [User.prototype, "save", async function saveMock() {
        createdDoc = this;
        return this;
      }],
    ]);
    try {
      await withServer(async (base) => {
        const res = await fetch(`${base}/auth/google`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ credential: "fake-id-token", termsAccepted: true }),
        });
        assert.equal(res.status, 200);
        const body = await res.json();
        assert.ok(body.accessToken);
        assert.equal(createdDoc.email, "newuser@gmail.com");
        assert.equal(createdDoc.googleId, "google-sub-new");
        assert.ok(createdDoc.emailVerifiedAt);
        assert.ok(createdDoc.termsAcceptedAt);
      });
    } finally {
      restore();
    }
  });

  test("links Google ID to existing verified regular user while preserving password and sessionVersion", async () => {
    const existing = makeFakeUserDoc({
      email: "owner@gmail.com",
      passwordHash: "$2b$10$existingVerifiedHashValue",
      emailVerifiedAt: new Date("2026-10-01T00:00:00Z"),
      sessionVersion: 3,
      termsAcceptedAt: new Date("2026-10-01T00:00:00Z"),
    });
    let capturedFilter = null;
    let capturedUpdate = null;
    const restore = patchMany([
      [OAuth2Client.prototype, "verifyIdToken", async () => fakeTicket({
        sub: "google-sub-owner",
        email: "owner@gmail.com",
        email_verified: true,
        name: "Owner",
      })],
      [User, "findOne", async (q) => (q.email === "owner@gmail.com" ? existing : null)],
      [User, "findOneAndUpdate", async (filter, update) => {
        capturedFilter = filter;
        capturedUpdate = update;
        return makeFakeUserDoc({ ...existing, ...update.$set });
      }],
    ]);
    try {
      await withServer(async (base) => {
        const res = await fetch(`${base}/auth/google`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ credential: "fake-id-token" }),
        });
        assert.equal(res.status, 200);
        const body = await res.json();
        const decoded = jwt.verify(body.accessToken, process.env.JWT_ACCESS_SECRET);
        assert.equal(decoded.sessionVersion, 3);
        assert.equal(capturedFilter.role, "user");
        assert.equal(capturedUpdate.$set.googleId, "google-sub-owner");
        assert.equal(capturedUpdate.$unset, undefined);
        assert.equal(capturedUpdate.$inc, undefined);
      });
    } finally {
      restore();
    }
  });

  test("claims unverified existing email account safely by revoking password, sessions, and OTP challenges", async () => {
    const existing = makeFakeUserDoc({
      email: "squatted@gmail.com",
      passwordHash: "$2b$10$untrustedAttackerHashValue",
      emailVerifiedAt: undefined,
      sessionVersion: 2,
    });
    let capturedUpdate = null;
    let resetDeleted = false;
    let otpDeleted = false;
    const restore = patchMany([
      [OAuth2Client.prototype, "verifyIdToken", async () => fakeTicket({
        sub: "google-sub-victim",
        email: "squatted@gmail.com",
        email_verified: true,
        name: "Real Owner",
      })],
      [User, "findOne", async (q) => (q.email === "squatted@gmail.com" ? existing : null)],
      [User, "findOneAndUpdate", async (_filter, update) => {
        capturedUpdate = update;
        return makeFakeUserDoc({
          ...existing,
          googleId: update.$set.googleId,
          emailVerifiedAt: update.$set.emailVerifiedAt,
          passwordHash: undefined,
          sessionVersion: existing.sessionVersion + update.$inc.sessionVersion,
        });
      }],
      [PasswordReset, "deleteMany", async (q) => {
        assert.ok(q.$or.some((c) => c.email === "squatted@gmail.com"));
        resetDeleted = true;
      }],
      [LoginOtp, "deleteMany", async (q) => {
        assert.ok(q.$or.some((c) => c.destination === "squatted@gmail.com"));
        otpDeleted = true;
      }],
    ]);
    try {
      await withServer(async (base) => {
        const res = await fetch(`${base}/auth/google`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ credential: "fake-id-token" }),
        });
        assert.equal(res.status, 200);
        const body = await res.json();
        const decoded = jwt.verify(body.accessToken, process.env.JWT_ACCESS_SECRET);
        assert.equal(decoded.sessionVersion, 3);
        assert.equal(capturedUpdate.$unset.passwordHash, 1);
        assert.equal(capturedUpdate.$unset.refreshTokenHash, 1);
        assert.equal(capturedUpdate.$inc.sessionVersion, 1);
        assert.ok(capturedUpdate.$set.emailVerifiedAt instanceof Date);
        assert.equal(resetDeleted, true);
        assert.equal(otpDeleted, true);
      });
    } finally {
      restore();
    }
  });

  test("refuses staff, suspended, deletion-pending, and conflicting Google accounts", async () => {
    const cases = [
      { name: "advisor", status: 403, doc: makeFakeUserDoc({ email: "adv@gmail.com", role: "advisor", emailVerifiedAt: new Date() }) },
      { name: "suspended", status: 403, doc: makeFakeUserDoc({ email: "sus@gmail.com", isSuspended: true, emailVerifiedAt: new Date() }) },
      { name: "deletion", status: 403, doc: makeFakeUserDoc({ email: "del@gmail.com", deletionRequestedAt: new Date(), emailVerifiedAt: new Date() }) },
      { name: "conflict", status: 409, doc: makeFakeUserDoc({ email: "oth@gmail.com", googleId: "other-sub", emailVerifiedAt: new Date() }) },
    ];
    for (const item of cases) {
      let updated = false;
      const restore = patchMany([
        [OAuth2Client.prototype, "verifyIdToken", async () => fakeTicket({
          sub: "google-sub-attacker",
          email: item.doc.email,
          email_verified: true,
        })],
        [User, "findOne", async (q) => (q.email === item.doc.email ? item.doc : null)],
        [User, "findOneAndUpdate", async () => { updated = true; return null; }],
      ]);
      try {
        await withServer(async (base) => {
          const res = await fetch(`${base}/auth/google`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ credential: "fake-id-token" }),
          });
          assert.equal(res.status, item.status, item.name);
          assert.equal(updated, false, item.name);
        });
      } finally {
        restore();
      }
    }
  });

  test("rejects unverified Google email claims and non-Gmail consumer domains", async () => {
    for (const payload of [
      { sub: "s1", email: "user@gmail.com", email_verified: false },
      { sub: "s2", email: "user@example.com", email_verified: true },
    ]) {
      const restore = patchMany([
        [OAuth2Client.prototype, "verifyIdToken", async () => fakeTicket(payload)],
      ]);
      try {
        await withServer(async (base) => {
          const res = await fetch(`${base}/auth/google`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ credential: "fake-id-token" }),
          });
          assert.equal(res.status, 401);
        });
      } finally {
        restore();
      }
    }
  });
});
