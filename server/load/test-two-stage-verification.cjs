process.env.JWT_ACCESS_SECRET = "two-stage-test-access-secret-long-2026";
process.env.JWT_REFRESH_SECRET = "two-stage-test-refresh-secret-long-2026";
process.env.NODE_ENV = "test";
process.env.REQUEST_LOGS = "false";

const assert = require("node:assert/strict");
const { describe, test } = require("node:test");
const express = require("express");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");

const advisorRoutes = require("../dist/routes/advisor.routes").default;
const adminRoutes = require("../dist/routes/admin.routes").default;
const { publishedFilter, offerProperty } = require("../dist/services/marketplace");
const { Property } = require("../dist/models/Property.model");
const { User } = require("../dist/models/User.model");
const { AssignmentCursor } = require("../dist/models/AssignmentCursor.model");
const transientNotifications = require("../dist/services/transientNotifications");

const makeId = () => new mongoose.Types.ObjectId();

const fullChecklist = {
  ownership: true,
  location: true,
  boundaries: true,
  area: true,
  disclosures: true,
  documentsReviewed: true,
};

function makeToken(user) {
  return jwt.sign({ id: user._id.toString(), role: user.role, sessionVersion: 0 }, process.env.JWT_ACCESS_SECRET, {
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

async function withServer(fn) {
  const app = express();
  app.use(express.json());
  app.use("/verification", advisorRoutes);
  app.use("/admin", adminRoutes);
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

describe("Two-Stage Property Verification Workflow", () => {
  test("publishedFilter requires verifier approval for owner listings and allows agent/malikse direct listings", () => {
    assert.equal(publishedFilter.status, "verified");
    assert.equal(publishedFilter.reservedDealId, null);
    assert.ok(Array.isArray(publishedFilter.$or));
    const ownerBranch = publishedFilter.$or.find((branch) => branch["badges.fullyVerified"] === true);
    assert.ok(ownerBranch);
    assert.deepEqual(ownerBranch.listingSource, { $nin: ["agent", "malikse"] });
    assert.equal(ownerBranch["verifierReview.decision"], "approve");
    assert.deepEqual(ownerBranch["advisorReview.decision"], { $ne: "reject" });
    assert.ok(publishedFilter.$or.some((branch) => branch.listingSource === "agent"));
    assert.ok(publishedFilter.$or.some((branch) => branch.listingSource === "malikse"));
  });

  test("offerProperty rejects a listing that bypassed verifier approval", async () => {
    const buyerId = makeId();
    const ownerId = makeId();
    const propertyId = makeId();
    const restore = patchMany([
      [
        User,
        "findById",
        async (id) => {
          if (String(id) === String(buyerId)) {
            return {
              _id: buyerId,
              role: "user",
              isActive: true,
              isSuspended: false,
              isVerifiedIdentity: true,
              kycStatus: "approved",
              termsAcceptedAt: new Date(),
            };
          }
          if (String(id) === String(ownerId)) {
            return { _id: ownerId, role: "user", isActive: true, isSuspended: false };
          }
          return null;
        },
      ],
      [
        Property,
        "findById",
        async () => ({
          _id: propertyId,
          ownerId,
          status: "verified",
          badges: { fullyVerified: true },
          advisorReview: { decision: "approve" },
          verifierReview: null,
        }),
      ],
    ]);
    try {
      await assert.rejects(
        () => offerProperty(String(buyerId), String(propertyId), 500000),
        (err) => err.status === 409
      );
    } finally {
      restore();
    }
  });

  test("advisor approve forwards to advisor_verified with assigned verifier and does NOT publish; verifier approve publishes", async () => {
    const ownerId = makeId();
    const advisorUser = { _id: makeId(), role: "advisor", name: "Adv One", advisorCode: "ADV-111111", sessionVersion: 0, isActive: true, isSuspended: false, passwordHash: "hash" };
    const verifierUser = { _id: makeId(), role: "verifier", name: "Ver One", sessionVersion: 0, isActive: true, isSuspended: false, passwordHash: "hash" };
    const adminUser = { _id: makeId(), role: "admin", name: "Admin One", sessionVersion: 0, isActive: true, isSuspended: false, passwordHash: "hash" };

    const property = {
      _id: makeId(),
      __v: 0,
      ownerId,
      title: "Two-Stage Plot",
      type: "land",
      location: { state: "Bihar", district: "Patna", lat: 25.6, lng: 85.1 },
      status: "pending",
      assignedAdvisorId: advisorUser._id,
      assignedVerifierId: null,
      documents: [makeId()],
      badges: {
        identityVerified: false,
        documentsChecked: false,
        siteVisited: false,
        lawyerReviewed: false,
        fullyVerified: false,
      },
      advisorReview: null,
      verifierReview: null,
      verificationHistory: [],
      firstPublishedAt: undefined,
    };

    const userMap = new Map([
      [String(advisorUser._id), advisorUser],
      [String(verifierUser._id), verifierUser],
      [String(adminUser._id), adminUser],
    ]);
    const sentNotifications = [];
    const fakeSession = {
      async withTransaction(fn) {
        return fn(fakeSession);
      },
      async endSession() {},
    };

    const restore = patchMany([
      [User, "findById", (id) => mockQuery(userMap.get(String(id)) || null)],
      [User, "exists", async () => false],
      [User, "find", (q) => ({ select: () => ({ sort: async () => (q.role === "verifier" ? [{ _id: verifierUser._id }] : []) }) })],
      [User, "findOne", async (q) => (String(q._id) === String(verifierUser._id) ? verifierUser : null)],
      [AssignmentCursor, "updateOne", async () => ({})],
      [AssignmentCursor, "findOneAndUpdate", async () => ({ sequence: 1 })],
      [mongoose, "startSession", async () => fakeSession],
      [transientNotifications, "notifyAfterCommit", async (_tx, work) => {
        const queued = [];
        const result = await work(fakeSession, (items) => queued.push(...items));
        sentNotifications.push(...queued);
        return result;
      }],
      [Property, "findById", async (id) => (String(id) === String(property._id) ? { ...property, badges: { ...property.badges } } : null)],
      [Property, "findOne", (filter) => {
        const matchesOr = Array.isArray(filter.$or)
          ? filter.$or.some((branch) => {
              if (branch.status && branch.status !== property.status) return false;
              if (branch.assignedVerifierId !== undefined && String(branch.assignedVerifierId || "") !== String(property.assignedVerifierId || "")) return false;
              return true;
            })
          : true;
        const ok = String(filter._id) === String(property._id) && matchesOr;
        return mockQuery(ok ? { ...property, badges: { ...property.badges }, verificationHistory: [...property.verificationHistory] } : null);
      }],
      [Property, "findOneAndUpdate", async (filter, update) => {
        const statusOk = filter.status
          ? property.status === filter.status
          : Array.isArray(filter.$or)
            ? filter.$or.some((branch) => {
                if (branch.status && branch.status !== property.status) return false;
                if (branch.assignedVerifierId !== undefined && String(branch.assignedVerifierId || "") !== String(property.assignedVerifierId || "")) return false;
                return true;
              })
            : true;
        if (String(filter._id) !== String(property._id) || property.__v !== filter.__v || !statusOk) {
          return null;
        }
        for (const [k, v] of Object.entries(update.$set || {})) {
          if (k.startsWith("badges.")) {
            property.badges[k.slice(7)] = v;
          } else {
            property[k] = v;
          }
        }
        property.__v += update.$inc?.__v || 0;
        if (update.$push?.verificationHistory) property.verificationHistory.push(update.$push.verificationHistory);
        return { ...property, badges: { ...property.badges } };
      }],
    ]);

    try {
      await withServer(async (base) => {
        const advToken = makeToken(advisorUser);
        const verToken = makeToken(verifierUser);

        // 1. Advisor approves Stage 1 -> must become advisor_verified, NOT verified.
        const advRes = await fetch(`${base}/verification/${property._id}/report`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${advToken}` },
          body: JSON.stringify({
            decision: "approve",
            notes: "Site and details look good",
            signature: "Adv One",
            checklist: fullChecklist,
            gpsCheckIn: { lat: 25.6, lng: 85.1 },
          }),
        });
        assert.equal(advRes.status, 200);
        const stage1 = await advRes.json();
        assert.equal(stage1.status, "advisor_verified");
        assert.equal(stage1.badges.fullyVerified, false);
        assert.equal(stage1.badges.siteVisited, true);
        assert.equal(stage1.badges.documentsChecked, false);
        assert.equal(stage1.firstPublishedAt, undefined);
        assert.equal(String(stage1.assignedVerifierId), String(verifierUser._id));
        assert.equal(String(stage1.assignedAdvisorId), String(advisorUser._id));
        assert.ok(sentNotifications.every((n) => !n.listingBroadcast), "Advisor approval must NOT broadcast listing as published");
        assert.ok(sentNotifications.some((n) => String(n.recipient) === String(verifierUser._id)), "Verifier must be notified");

        // 2. Advisor cannot re-approve once forwarded.
        const advAgain = await fetch(`${base}/verification/${property._id}/report`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${advToken}` },
          body: JSON.stringify({ decision: "approve", notes: "Duplicate attempt", signature: "Adv One", checklist: fullChecklist }),
        });
        assert.equal(advAgain.status, 409);

        // 2b. Auto-assigned verifier MUST be allowed to claim Stage 2 (prior advisor approve must not block),
        //     and a duplicate second claim by the same verifier MUST return 409.
        const verClaim1 = await fetch(`${base}/verification/${property._id}/claim`, {
          method: "POST",
          headers: { Authorization: `Bearer ${verToken}` },
        });
        assert.equal(verClaim1.status, 200);
        const verClaim2 = await fetch(`${base}/verification/${property._id}/claim`, {
          method: "POST",
          headers: { Authorization: `Bearer ${verToken}` },
        });
        assert.equal(verClaim2.status, 409);

        // 3. Verifier approves Stage 2 -> now published ("verified").
        sentNotifications.length = 0;
        const verRes = await fetch(`${base}/verification/${property._id}/report`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${verToken}` },
          body: JSON.stringify({
            decision: "approve",
            notes: "Documents verified",
            signature: "Ver One",
            checklist: fullChecklist,
          }),
        });
        assert.equal(verRes.status, 200);
        const stage2 = await verRes.json();
        assert.equal(stage2.status, "verified");
        assert.equal(stage2.badges.fullyVerified, true);
        assert.equal(stage2.badges.documentsChecked, true);
        assert.equal(stage2.badges.siteVisited, true);
        assert.ok(stage2.firstPublishedAt);
        assert.ok(sentNotifications.some((n) => n.listingBroadcast === true), "Verifier approval must broadcast listing");
      });
    } finally {
      restore();
    }
  });

  test("verifier cannot approve pending property still owned by an advisor", async () => {
    const advisorId = makeId();
    const verifierUser = { _id: makeId(), role: "verifier", name: "Ver One", sessionVersion: 0, isActive: true, isSuspended: false, passwordHash: "hash" };
    const property = {
      _id: makeId(),
      __v: 0,
      ownerId: makeId(),
      title: "Pending Advisor Plot",
      status: "pending",
      assignedAdvisorId: advisorId,
      assignedVerifierId: verifierUser._id,
      badges: {},
      documents: [],
    };
    const restore = patchMany([
      [User, "findById", () => mockQuery(verifierUser)],
      [Property, "findById", async () => property],
    ]);
    try {
      await withServer(async (base) => {
        const res = await fetch(`${base}/verification/${property._id}/report`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${makeToken(verifierUser)}` },
          body: JSON.stringify({ decision: "approve", notes: "Trying early approve", signature: "Ver One", checklist: fullChecklist }),
        });
        assert.equal(res.status, 409);
      });
    } finally {
      restore();
    }
  });

  test("admin assigning verifier preserves advisor_verified stage & advisorId and pulls bypassed listings back into Stage 2", async () => {
    const adminUser = { _id: makeId(), role: "admin", name: "Admin", sessionVersion: 0, isActive: true, isSuspended: false, passwordHash: "hash" };
    const advisorId = makeId();
    const verifierUser = { _id: makeId(), role: "verifier", name: "Ver Two", sessionVersion: 0, isActive: true, isSuspended: false, passwordHash: "hash" };
    let property = {
      _id: makeId(),
      __v: 0,
      ownerId: makeId(),
      title: "Bypassed Listing",
      location: { district: "Patna" },
      status: "verified",
      assignedAdvisorId: advisorId,
      assignedVerifierId: null,
      verifierReview: null,
      badges: { fullyVerified: true },
      verificationHistory: [],
    };

    const restore = patchMany([
      [User, "findById", () => mockQuery(adminUser)],
      [User, "findOne", async () => verifierUser],
      [Property, "findById", async () => ({ ...property, badges: { ...property.badges } })],
      [Property, "findOneAndUpdate", async (filter, update) => {
        for (const [k, v] of Object.entries(update.$set || {})) {
          if (k.startsWith("badges.")) property.badges[k.slice(7)] = v;
          else property[k] = v;
        }
        property.__v += 1;
        return { ...property, badges: { ...property.badges } };
      }],
      [transientNotifications, "sendNotifications", async () => {}],
    ]);

    try {
      await withServer(async (base) => {
        const res1 = await fetch(`${base}/admin/properties/${property._id}/assign`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${makeToken(adminUser)}` },
          body: JSON.stringify({ staffId: String(verifierUser._id) }),
        });
        assert.equal(res1.status, 200);
        const body1 = await res1.json();
        assert.equal(body1.status, "advisor_verified");
        assert.equal(body1.badges.fullyVerified, false);
        assert.equal(String(body1.assignedAdvisorId), String(advisorId));
        assert.equal(String(body1.assignedVerifierId), String(verifierUser._id));

        const res2 = await fetch(`${base}/admin/properties/${property._id}/assign`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${makeToken(adminUser)}` },
          body: JSON.stringify({ staffId: String(verifierUser._id) }),
        });
        assert.equal(res2.status, 200);
        const body2 = await res2.json();
        assert.equal(body2.status, "advisor_verified");
        assert.equal(String(body2.assignedAdvisorId), String(advisorId));
      });
    } finally {
      restore();
    }
  });
});
