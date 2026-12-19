process.env.JWT_ACCESS_SECRET = "photo-replace-test-access-secret-long-2026";
process.env.JWT_REFRESH_SECRET = "photo-replace-test-refresh-secret-long-2026";
process.env.NODE_ENV = "test";
process.env.REQUEST_LOGS = "false";

const assert = require("node:assert/strict");
const { describe, test } = require("node:test");
const express = require("express");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");

const { photoEditState } = require("../dist/services/propertyWorkflow");
const propertyPhotos = require("../dist/services/propertyPhotos");
const { Property } = require("../dist/models/Property.model");
const { User } = require("../dist/models/User.model");

// Stub photo storage before loading property routes so tests don't touch GridFS/disk.
let storedCount = 0;
const discarded = [];
propertyPhotos.storePropertyPhoto = async () => {
  storedCount += 1;
  return `11111111-2222-3333-4444-55555555550${storedCount}.jpg`;
};
propertyPhotos.discardPropertyPhoto = async (name) => {
  discarded.push(name);
};

const propertyRoutes = require("../dist/routes/property.routes").default;
const advisorRoutes = require("../dist/routes/advisor.routes").default;

const makeId = () => new mongoose.Types.ObjectId();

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
    then: (resolve, reject) => Promise.resolve(doc).then(resolve, reject),
  };
  return query;
}

function createTestApp() {
  const app = express();
  app.use(express.json());
  app.use("/properties", propertyRoutes);
  app.use("/verification", advisorRoutes);
  return app;
}

function makeJpegBlob() {
  return new Blob([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46])], {
    type: "image/jpeg",
  });
}

describe("Photo replacement while pending & reviewer claim lock", () => {
  test("photoEditState respects review cycle boundaries and lock states", () => {
    assert.equal(photoEditState({ status: "draft", verificationHistory: [] }).canReplacePhotos, true);
    assert.equal(photoEditState({ status: "correction_required", verificationHistory: [{ action: "claimed" }] }).canReplacePhotos, true);
    assert.equal(photoEditState({ status: "pending", verificationHistory: [{ action: "submitted" }] }).canReplacePhotos, true);
    assert.equal(photoEditState({ status: "pending", verificationHistory: [{ action: "submitted" }] }).claimed, false);

    const claimed = photoEditState({
      status: "pending",
      verificationHistory: [{ action: "submitted" }, { action: "claimed" }],
    });
    assert.equal(claimed.canReplacePhotos, false);
    assert.equal(claimed.claimed, true);

    // Resubmission after correction starts a fresh cycle — unlocked until claimed again.
    const resubmitted = photoEditState({
      status: "pending",
      verificationHistory: [
        { action: "submitted" },
        { action: "claimed" },
        { action: "correction" },
        { action: "resubmitted" },
      ],
    });
    assert.equal(resubmitted.canReplacePhotos, true);
    assert.equal(resubmitted.claimed, false);

    assert.equal(photoEditState({ status: "queued", verificationHistory: [] }).canReplacePhotos, false);
    assert.equal(photoEditState({ status: "advisor_verified", verificationHistory: [] }).canReplacePhotos, false);
    assert.equal(photoEditState({ status: "verified", verificationHistory: [] }).canReplacePhotos, false);
    assert.equal(photoEditState({ status: "rejected", verificationHistory: [] }).canReplacePhotos, false);
    assert.equal(photoEditState({ status: "sold", verificationHistory: [] }).canReplacePhotos, false);
  });

  test("owner replaces photo on unclaimed pending listing, then gets 409 after advisor claims", async () => {
    const owner = { _id: makeId(), role: "user", name: "Owner", passwordHash: "x", sessionVersion: 0, isActive: true, isSuspended: false };
    const otherUser = { _id: makeId(), role: "user", name: "Other", passwordHash: "x", sessionVersion: 0, isActive: true, isSuspended: false };
    const advisor = { _id: makeId(), role: "advisor", name: "Advisor", advisorCode: "ADV-123456", passwordHash: "x", sessionVersion: 0, isActive: true, isSuspended: false };

    const property = {
      _id: makeId(),
      __v: 1,
      ownerId: owner._id,
      assignedAdvisorId: advisor._id,
      assignedVerifierId: null,
      status: "pending",
      title: "Test Plot",
      media: {
        photos: ["https://server.malikse.com/property-photos/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.jpg"],
        videos: [],
      },
      verificationHistory: [{ action: "submitted", fromStatus: "queued", toStatus: "pending", at: new Date() }],
    };

    const origUserFindById = User.findById;
    const origPropFindOne = Property.findOne;
    const origPropFindOneAndUpdate = Property.findOneAndUpdate;
    const origPropExists = Property.exists;

    const users = new Map([
      [owner._id.toString(), owner],
      [otherUser._id.toString(), otherUser],
      [advisor._id.toString(), advisor],
    ]);

    User.findById = (id) => mockQuery(users.get(String(id)) || null);
    Property.findOne = (filter) => {
      if (filter._id && String(filter._id) !== property._id.toString()) return mockQuery(null);
      if (filter.ownerId && String(filter.ownerId) !== property.ownerId.toString()) return mockQuery(null);
      if (filter.status && filter.status !== property.status) return mockQuery(null);
      return mockQuery(property);
    };
    Property.findOneAndUpdate = async (filter, update) => {
      if (String(filter._id) !== property._id.toString()) return null;
      if (filter.ownerId && String(filter.ownerId) !== property.ownerId.toString()) return null;
      if (filter.__v !== undefined && filter.__v !== property.__v) return null;
      if (filter.status && filter.status !== property.status) return null;
      for (const [k, v] of Object.entries(update.$set || {})) {
        if (k.startsWith("media.photos.")) {
          const idx = Number(k.split(".")[2]);
          property.media.photos[idx] = v;
        } else {
          property[k] = v;
        }
      }
      property.__v += update.$inc?.__v || 0;
      if (update.$push?.verificationHistory) {
        property.verificationHistory.push(update.$push.verificationHistory);
      }
      return property;
    };
    Property.exists = async () => false;

    const server = createTestApp().listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    const base = `http://127.0.0.1:${server.address().port}`;

    try {
      // 1. Invalid index -> 400
      const badForm = new FormData();
      badForm.append("file", makeJpegBlob(), "new.jpg");
      const badRes = await fetch(`${base}/properties/${property._id}/photos/10`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${makeToken(owner)}` },
        body: badForm,
      });
      assert.equal(badRes.status, 400);

      // 2. Non-owner -> 404
      const otherForm = new FormData();
      otherForm.append("file", makeJpegBlob(), "new.jpg");
      const otherRes = await fetch(`${base}/properties/${property._id}/photos/0`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${makeToken(otherUser)}` },
        body: otherForm,
      });
      assert.equal(otherRes.status, 404);

      // 3. Mismatched expectedUrl -> 409
      const mismatchForm = new FormData();
      mismatchForm.append("file", makeJpegBlob(), "new.jpg");
      mismatchForm.append("expectedUrl", "https://server.malikse.com/property-photos/other.jpg");
      const mismatchRes = await fetch(`${base}/properties/${property._id}/photos/0`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${makeToken(owner)}` },
        body: mismatchForm,
      });
      assert.equal(mismatchRes.status, 409);

      // 4. Owner replaces photo while pending & unclaimed -> 200
      const okForm = new FormData();
      okForm.append("file", makeJpegBlob(), "replacement.jpg");
      okForm.append("expectedUrl", property.media.photos[0]);
      const okRes = await fetch(`${base}/properties/${property._id}/photos/0`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${makeToken(owner)}` },
        body: okForm,
      });
      assert.equal(okRes.status, 200);
      const okBody = await okRes.json();
      assert.equal(okBody.index, 0);
      assert.equal(okBody.photoEditState.canReplacePhotos, true);
      assert.equal(property.verificationHistory.some((e) => e.action === "photo_replaced"), true);
      assert.match(property.media.photos[0], /55555555550/);

      // 5. Auto-assigned Advisor claims review -> 200 and locks photo replacement
      const claimRes = await fetch(`${base}/verification/${property._id}/claim`, {
        method: "POST",
        headers: { Authorization: `Bearer ${makeToken(advisor)}` },
      });
      assert.equal(claimRes.status, 200);
      assert.equal(property.verificationHistory.some((e) => e.action === "claimed"), true);

      // 6. Second claim by same advisor -> 409
      const secondClaimRes = await fetch(`${base}/verification/${property._id}/claim`, {
        method: "POST",
        headers: { Authorization: `Bearer ${makeToken(advisor)}` },
      });
      assert.equal(secondClaimRes.status, 409);

      // 7. Owner tries to replace photo after claim -> 409 PHOTO_REPLACE_LOCKED
      const lockedForm = new FormData();
      lockedForm.append("file", makeJpegBlob(), "blocked.jpg");
      const lockedRes = await fetch(`${base}/properties/${property._id}/photos/0`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${makeToken(owner)}` },
        body: lockedForm,
      });
      assert.equal(lockedRes.status, 409);
      const lockedBody = await lockedRes.json();
      assert.equal(lockedBody.code, "PHOTO_REPLACE_LOCKED");
      assert.equal(lockedBody.claimed, true);
    } finally {
      server.close();
      User.findById = origUserFindById;
      Property.findOne = origPropFindOne;
      Property.findOneAndUpdate = origPropFindOneAndUpdate;
      Property.exists = origPropExists;
    }
  });
});
