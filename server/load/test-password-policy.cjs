process.env.JWT_ACCESS_SECRET = "password-policy-test-access-secret-long-2026";
process.env.JWT_REFRESH_SECRET = "password-policy-test-refresh-secret-long-2026";
process.env.NODE_ENV = "test";
process.env.REQUEST_LOGS = "false";

const assert = require("node:assert/strict");
const { describe, test } = require("node:test");
const { createHash } = require("node:crypto");
const express = require("express");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");

const { validateNewPassword } = require("../dist/services/passwordPolicy");
const passwords = require("../dist/services/passwords").default;
const mailer = require("../dist/services/mailer");

const sentMails = [];
mailer.sendPasswordChangeConfirmationEmail = async (to, userName, metadata) => {
  sentMails.push({ to, userName, metadata });
  return { success: true, messageId: `mock-${sentMails.length}` };
};

const authRoutes = require("../dist/routes/auth.routes").default;
const { User } = require("../dist/models/User.model");
const { PasswordReset } = require("../dist/models/PasswordReset.model");

const makeId = () => new mongoose.Types.ObjectId();
const digest = (v) => createHash("sha256").update(v).digest("hex");

function makeToken(user) {
  return jwt.sign({ id: user._id.toString(), role: user.role, sessionVersion: user.sessionVersion ?? 0 }, process.env.JWT_ACCESS_SECRET, {
    expiresIn: "15m",
  });
}

function mockQuery(doc) {
  const query = {
    select: () => query,
    maxTimeMS: () => query,
    read: () => query,
    session: () => query,
    lean: () => query,
    exec: async () => doc,
    then: (res, rej) => Promise.resolve(doc).then(res, rej),
  };
  return query;
}

function makeFindOneAndUpdateMock(users) {
  let forceConflict = false;
  const mock = async (filter, update, _options) => {
    if (forceConflict) return null;
    const user = users.get(String(filter._id));
    if (!user) return null;
    const currentVersion = user.sessionVersion ?? 0;
    if (filter.sessionVersion !== undefined && filter.sessionVersion !== currentVersion) return null;
    if (filter.$or) {
      const matchesZeroOrMissing = filter.$or.some((cond) =>
        (cond.sessionVersion === 0 && currentVersion === 0) ||
        (cond.sessionVersion?.$exists === false && user.sessionVersion === undefined)
      );
      if (!matchesZeroOrMissing) return null;
    }
    if (update?.$set) Object.assign(user, update.$set);
    return user;
  };
  return {
    mock,
    setForceConflict: (value) => { forceConflict = value; },
  };
}

describe("Role-based password policy & reset confirmation email", () => {
  test("validateNewPassword enforces 6 chars for users and 8 chars for staff (<=72 UTF-8 bytes)", () => {
    assert.equal(validateNewPassword("aB#9x!", "user"), null);
    assert.match(validateNewPassword("aB#9!", "user"), /6 characters/);
    assert.match(validateNewPassword("aB#9x!z", "advisor"), /8 characters/);
    assert.match(validateNewPassword("aB#9x!z", "verifier"), /8 characters/);
    assert.match(validateNewPassword("aB#9x!z", "admin"), /8 characters/);
    assert.equal(validateNewPassword("aB#9x!zQ", "advisor"), null);
    assert.match(validateNewPassword("x".repeat(73), "user"), /72 UTF-8 bytes/);
    assert.match(validateNewPassword("x".repeat(73), "admin"), /72 UTF-8 bytes/);
  });

  test("POST /auth/change-password blocks 6-char staff password, updates atomically, and sends confirmation mail", async () => {
    sentMails.length = 0;
    const oldHash = await passwords.hash("OldStrong#99", 4);
    const advisor = {
      _id: makeId(),
      role: "advisor",
      name: "Ravi Verma",
      email: "ravi@example.com",
      mobile: "9876543210",
      advisorCode: "ADV-111222",
      passwordHash: oldHash,
      sessionVersion: 0,
      isActive: true,
      isSuspended: false,
    };
    const regularUser = {
      _id: makeId(),
      role: "user",
      name: "Anita Devi",
      email: "anita@example.com",
      mobile: "9123456789",
      passwordHash: oldHash,
      sessionVersion: 0,
      isActive: true,
      isSuspended: false,
    };

    const origFindById = User.findById;
    const origFindOneAndUpdate = User.findOneAndUpdate;
    const users = new Map([
      [advisor._id.toString(), advisor],
      [regularUser._id.toString(), regularUser],
    ]);
    const atomic = makeFindOneAndUpdateMock(users);
    User.findById = (id) => mockQuery(users.get(String(id)) || null);
    User.findOneAndUpdate = atomic.mock;

    const app = express();
    app.use(express.json());
    app.use("/auth", authRoutes);
    const server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    const base = `http://127.0.0.1:${server.address().port}`;

    try {
      // Advisor tries 6-char password -> 400
      const shortRes = await fetch(`${base}/auth/change-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${makeToken(advisor)}` },
        body: JSON.stringify({ oldPassword: "OldStrong#99", newPassword: "Xy#9k!", confirmPassword: "Xy#9k!" }),
      });
      assert.equal(shortRes.status, 400);
      assert.match((await shortRes.json()).message, /8 characters/);

      // Advisor uses 8-char password -> 200 + atomic sessionVersion bump + confirmation email (reason: "changed")
      const okAdvisor = await fetch(`${base}/auth/change-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${makeToken(advisor)}` },
        body: JSON.stringify({ oldPassword: "OldStrong#99", newPassword: "NewStrong#2026", confirmPassword: "NewStrong#2026" }),
      });
      assert.equal(okAdvisor.status, 200);
      const bodyAdvisor = await okAdvisor.json();
      assert.equal(advisor.sessionVersion, 1);
      assert.equal(bodyAdvisor.emailSent, true);
      assert.equal(sentMails.length, 1);
      assert.equal(sentMails[0].to, "ravi@example.com");
      assert.equal(sentMails[0].metadata.reason, "changed");

      // Regular user can still use 6-char password -> 200
      const okUser = await fetch(`${base}/auth/change-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${makeToken(regularUser)}` },
        body: JSON.stringify({ oldPassword: "OldStrong#99", newPassword: "Xy#9k!", confirmPassword: "Xy#9k!" }),
      });
      assert.equal(okUser.status, 200);
      assert.equal(regularUser.sessionVersion, 1);
      assert.equal(sentMails.length, 2);
      assert.equal(sentMails[1].metadata.reason, "changed");

      // Concurrent sessionVersion mismatch -> 409 Conflict
      atomic.setForceConflict(true);
      const conflictRes = await fetch(`${base}/auth/change-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${makeToken(regularUser)}` },
        body: JSON.stringify({ oldPassword: "Xy#9k!", newPassword: "Zt#8m!", confirmPassword: "Zt#8m!" }),
      });
      assert.equal(conflictRes.status, 409);
      assert.equal(sentMails.length, 2);
    } finally {
      server.close();
      User.findById = origFindById;
      User.findOneAndUpdate = origFindOneAndUpdate;
    }
  });

  test("POST /auth/change-password rate-limits per user rather than blocking another user on the same IP", async () => {
    sentMails.length = 0;
    const oldHash = await passwords.hash("OldStrong#99", 4);
    const userA = {
      _id: makeId(),
      role: "user",
      name: "Suresh Kumar",
      email: "suresh@example.com",
      mobile: "9000011111",
      passwordHash: oldHash,
      sessionVersion: 0,
      isActive: true,
      isSuspended: false,
    };
    const userB = {
      _id: makeId(),
      role: "user",
      name: "Kavita Singh",
      email: "kavita@example.com",
      mobile: "9000022222",
      passwordHash: oldHash,
      sessionVersion: 0,
      isActive: true,
      isSuspended: false,
    };

    const origFindById = User.findById;
    const origFindOneAndUpdate = User.findOneAndUpdate;
    const users = new Map([
      [userA._id.toString(), userA],
      [userB._id.toString(), userB],
    ]);
    const atomic = makeFindOneAndUpdateMock(users);
    User.findById = (id) => mockQuery(users.get(String(id)) || null);
    User.findOneAndUpdate = atomic.mock;

    const app = express();
    app.use(express.json());
    app.use("/auth", authRoutes);
    const server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    const base = `http://127.0.0.1:${server.address().port}`;

    try {
      const tokenA = makeToken(userA);
      // Exhaust userA's 15-request window with invalid current password (400)
      for (let i = 0; i < 15; i++) {
        const res = await fetch(`${base}/auth/change-password`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenA}` },
          body: JSON.stringify({ oldPassword: "WrongPassword#1", newPassword: "Xy#9k!", confirmPassword: "Xy#9k!" }),
        });
        assert.equal(res.status, 400);
      }

      // 16th request for userA -> 429 Too Many Requests
      const limitedRes = await fetch(`${base}/auth/change-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({ oldPassword: "WrongPassword#1", newPassword: "Xy#9k!", confirmPassword: "Xy#9k!" }),
      });
      assert.equal(limitedRes.status, 429);

      // userB on the exact same IP is unaffected -> 200
      const userBRes = await fetch(`${base}/auth/change-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${makeToken(userB)}` },
        body: JSON.stringify({ oldPassword: "OldStrong#99", newPassword: "SafeUser#2026", confirmPassword: "SafeUser#2026" }),
      });
      assert.equal(userBRes.status, 200);
    } finally {
      server.close();
      User.findById = origFindById;
      User.findOneAndUpdate = origFindOneAndUpdate;
    }
  });

  test("POST /auth/reset-password checks role policy & personal info before consuming grant, allows missing otpHash with grant, and sends reset alert email", async () => {
    sentMails.length = 0;
    const oldHash = await passwords.hash("OldStrong#99", 4);
    const verifier = {
      _id: makeId(),
      role: "verifier",
      name: "Meera Jha",
      email: "deskops99@example.com",
      emailVerifiedAt: new Date(),
      mobile: "9988776655",
      passwordHash: oldHash,
      sessionVersion: 2,
      isActive: true,
      isSuspended: false,
      save: async function () { return this; },
    };

    const resetToken = "A".repeat(43);
    let consumed = false;
    const pending = {
      _id: verifier._id.toString(),
      challengeId: "challenge-1",
      userId: verifier._id,
      identifier: "deskops99@example.com",
      email: "deskops99@example.com",
      mobile: "9988776655",
      provider: "twilio-verify",
      otpHash: undefined,
      resetGrantHash: digest(resetToken),
      expiresAt: new Date(Date.now() + 60_000),
      lockUntil: new Date(0),
      attempts: 0,
    };

    const origUserFindById = User.findById;
    const origResetFindOneAndUpdate = PasswordReset.findOneAndUpdate;
    const origResetUpdateOne = PasswordReset.updateOne;
    const origResetDeleteOne = PasswordReset.deleteOne;

    User.findById = (id) => mockQuery(String(id) === verifier._id.toString() ? verifier : null);
    PasswordReset.findOneAndUpdate = async (filter, update) => {
      if (consumed || filter.challengeId !== pending.challengeId) return null;
      if (update.$set?.expiresAt && update.$set.expiresAt.getTime() === 0) {
        consumed = true;
        return pending;
      }
      pending.lockUntil = update.$set.lockUntil;
      return pending;
    };
    PasswordReset.updateOne = async () => ({ matchedCount: 1 });
    PasswordReset.deleteOne = async () => ({ deletedCount: 1 });

    const app = express();
    app.use(express.json());
    app.use("/auth", authRoutes);
    const server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    const base = `http://127.0.0.1:${server.address().port}`;

    try {
      // 1. Short 6-char password for verifier -> 400 and token NOT consumed
      const shortReset = await fetch(`${base}/auth/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challengeId: "challenge-1", resetToken, newPassword: "Xy#9k!" }),
      });
      assert.equal(shortReset.status, 400);
      assert.match((await shortReset.json()).message, /8 characters/);
      assert.equal(consumed, false);

      // 2. Password containing user's personal name -> 400 and token NOT consumed
      const nameWeakReset = await fetch(`${base}/auth/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challengeId: "challenge-1", resetToken, newPassword: "Meera#2026" }),
      });
      assert.equal(nameWeakReset.status, 400);
      assert.match((await nameWeakReset.json()).message, /personal name/i);
      assert.equal(consumed, false);

      // 3. Password containing email username -> 400 and token NOT consumed
      const emailWeakReset = await fetch(`${base}/auth/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challengeId: "challenge-1", resetToken, newPassword: "xDeskops99#2026" }),
      });
      assert.equal(emailWeakReset.status, 400);
      assert.match((await emailWeakReset.json()).message, /email username/i);
      assert.equal(consumed, false);

      // 4. Password containing mobile number -> 400 and token NOT consumed
      const mobileWeakReset = await fetch(`${base}/auth/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challengeId: "challenge-1", resetToken, newPassword: "z9988776655#" }),
      });
      assert.equal(mobileWeakReset.status, 400);
      assert.match((await mobileWeakReset.json()).message, /mobile number/i);
      assert.equal(consumed, false);

      // 5. Retry with valid 8+ char password using resetToken (with pending.otpHash === undefined) -> 200
      const okReset = await fetch(`${base}/auth/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challengeId: "challenge-1", resetToken, newPassword: "ResetStrong#2026" }),
      });
      assert.equal(okReset.status, 200);
      const okBody = await okReset.json();
      assert.equal(consumed, true);
      assert.equal(verifier.sessionVersion, 3);
      assert.equal(okBody.emailSent, true);
      assert.equal(okBody.email, "deskops99@example.com");
      assert.equal(sentMails.length, 1);
      assert.equal(sentMails[0].to, "deskops99@example.com");
      assert.equal(sentMails[0].metadata.reason, "reset");
    } finally {
      server.close();
      User.findById = origUserFindById;
      PasswordReset.findOneAndUpdate = origResetFindOneAndUpdate;
      PasswordReset.updateOne = origResetUpdateOne;
      PasswordReset.deleteOne = origResetDeleteOne;
    }
  });

  test("POST /auth/forgot-password returns identical generic 200 response for unregistered, unverified, and suspended accounts", async () => {
    const unverified = {
      _id: makeId(),
      role: "user",
      name: "Unverified User",
      email: "unverified@example.com",
      isActive: true,
      isSuspended: false,
    };
    const suspended = {
      _id: makeId(),
      role: "user",
      name: "Suspended User",
      email: "suspended@example.com",
      emailVerifiedAt: new Date(),
      isActive: true,
      isSuspended: true,
    };

    const origFindOne = User.findOne;
    const origResetUpdateOne = PasswordReset.updateOne;
    let resetWrites = 0;

    User.findOne = (filter) => {
      if (filter.email === unverified.email) return mockQuery(unverified);
      if (filter.email === suspended.email) return mockQuery(suspended);
      return mockQuery(null);
    };
    PasswordReset.updateOne = async () => {
      resetWrites += 1;
      return { upsertedCount: 1 };
    };

    const app = express();
    app.use(express.json());
    app.use("/auth", authRoutes);
    const server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    const base = `http://127.0.0.1:${server.address().port}`;

    try {
      const results = [];
      for (const identifier of ["nobody@example.com", "9876500000", unverified.email, suspended.email]) {
        const res = await fetch(`${base}/auth/forgot-password`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifier }),
        });
        assert.equal(res.status, 200);
        results.push(await res.json());
      }

      const [missingEmail, missingMobile, unverifiedRes, suspendedRes] = results;
      for (const body of results) {
        assert.equal(body.code, undefined);
        assert.equal(body.destination, "your verified contact");
        assert.equal(body.expiresInSeconds, 120);
        assert.equal(body.resendAfterSeconds, 60);
        assert.ok(typeof body.challengeId === "string" && body.challengeId.length > 0);
      }
      assert.equal(missingEmail.message, missingMobile.message);
      assert.equal(missingEmail.message, unverifiedRes.message);
      assert.equal(missingEmail.message, suspendedRes.message);
      assert.equal(resetWrites, 0);
    } finally {
      server.close();
      User.findOne = origFindOne;
      PasswordReset.updateOne = origResetUpdateOne;
    }
  });

  test("POST /auth/login rejects Google-only placeholder hash with 401 without calling bcrypt.compare", async () => {
    const googleUser = {
      _id: makeId(),
      role: "user",
      name: "Google User",
      email: "googleuser@example.com",
      emailVerifiedAt: new Date(),
      passwordHash: "google_oauth_placeholder_123",
      isActive: true,
      isSuspended: false,
    };

    const origFindOne = User.findOne;
    const origCompare = passwords.compare;
    let compareCalls = 0;

    User.findOne = () => mockQuery(googleUser);
    passwords.compare = async (...args) => {
      compareCalls += 1;
      return origCompare.apply(passwords, args);
    };

    const app = express();
    app.use(express.json());
    app.use("/auth", authRoutes);
    const server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    const base = `http://127.0.0.1:${server.address().port}`;

    try {
      const res = await fetch(`${base}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: googleUser.email, password: "AnyPassword#1" }),
      });
      assert.equal(res.status, 401);
      assert.equal((await res.json()).message, "Invalid mobile number/email or password");
      assert.equal(compareCalls, 0);
    } finally {
      server.close();
      User.findOne = origFindOne;
      passwords.compare = origCompare;
    }
  });
});
