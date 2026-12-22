process.env.JWT_ACCESS_SECRET = "notif-prefs-test-access-secret-long-2026";
process.env.JWT_REFRESH_SECRET = "notif-prefs-test-refresh-secret-long-2026";
process.env.NODE_ENV = "test";
process.env.REQUEST_LOGS = "false";

const assert = require("node:assert/strict");
const { describe, test } = require("node:test");
const express = require("express");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");

const pushRoutes = require("../dist/routes/push.routes").default;
const { User } = require("../dist/models/User.model");
const { Notification } = require("../dist/models/Notification.model");
const { PushDevice } = require("../dist/models/PushDevice.model");
const { deliverDeviceAlert } = require("../dist/services/deviceAlerts");

const makeId = () => new mongoose.Types.ObjectId();

function mockQuery(doc) {
  const query = {
    select: () => query,
    maxTimeMS: () => query,
    read: () => query,
    lean: () => query,
    exec: async () => doc,
    then: (res, rej) => Promise.resolve(doc).then(res, rej),
  };
  return query;
}

function makeToken(user) {
  return jwt.sign({ id: user._id.toString(), role: user.role, sessionVersion: 0 }, process.env.JWT_ACCESS_SECRET, {
    expiresIn: "15m",
  });
}

async function withServer(fn) {
  const app = express();
  app.use(express.json());
  app.use("/push", pushRoutes);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const { port } = server.address();
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
}

describe("Notification Preferences Sync (MongoDB)", () => {
  test("GET returns defaults for legacy user; PATCH validates strictly and updates atomically", async () => {
    const user = {
      _id: makeId(),
      role: "user",
      name: "Prefs User",
      passwordHash: "hash",
      sessionVersion: 0,
      isActive: true,
      isSuspended: false,
      notificationPreferences: undefined,
    };

    const origFindById = User.findById;
    const origFindByIdAndUpdate = User.findByIdAndUpdate;

    User.findById = (id) => mockQuery(String(id) === String(user._id) ? { ...user } : null);
    User.findByIdAndUpdate = (id, update) => {
      if (String(id) !== String(user._id)) return mockQuery(null);
      const next = {
        visits: true,
        messages: true,
        deals: true,
        kyc: true,
        push: true,
        ...(user.notificationPreferences || {}),
      };
      for (const [k, v] of Object.entries(update.$set || {})) {
        if (k.startsWith("notificationPreferences.")) {
          next[k.slice("notificationPreferences.".length)] = v;
        }
      }
      user.notificationPreferences = next;
      return mockQuery({ ...user });
    };

    try {
      await withServer(async (base) => {
        const headers = { Authorization: `Bearer ${makeToken(user)}`, "Content-Type": "application/json" };

        const get1 = await fetch(`${base}/push/preferences`, { headers });
        assert.equal(get1.status, 200);
        assert.deepEqual(await get1.json(), { visits: true, messages: true, deals: true, kyc: true, push: true });

        const badEmpty = await fetch(`${base}/push/preferences`, { method: "PATCH", headers, body: JSON.stringify({}) });
        assert.equal(badEmpty.status, 400);

        const badKey = await fetch(`${base}/push/preferences`, { method: "PATCH", headers, body: JSON.stringify({ promo: false }) });
        assert.equal(badKey.status, 400);

        const badType = await fetch(`${base}/push/preferences`, { method: "PATCH", headers, body: JSON.stringify({ messages: "off" }) });
        assert.equal(badType.status, 400);

        const patch1 = await fetch(`${base}/push/preferences`, {
          method: "PATCH",
          headers,
          body: JSON.stringify({ messages: false, deals: false }),
        });
        assert.equal(patch1.status, 200);
        assert.deepEqual(await patch1.json(), { visits: true, messages: false, deals: false, kyc: true, push: true });

        const patch2 = await fetch(`${base}/push/preferences`, {
          method: "PATCH",
          headers,
          body: JSON.stringify({ push: false }),
        });
        assert.equal(patch2.status, 200);
        assert.deepEqual(await patch2.json(), { visits: true, messages: false, deals: false, kyc: true, push: false });

        const get2 = await fetch(`${base}/push/preferences`, { headers });
        assert.equal(get2.status, 200);
        assert.deepEqual(await get2.json(), { visits: true, messages: false, deals: false, kyc: true, push: false });
      });
    } finally {
      User.findById = origFindById;
      User.findByIdAndUpdate = origFindByIdAndUpdate;
    }
  });

  test("deliverDeviceAlert skips push when user muted push or that notification category", async () => {
    const recipient = makeId();
    const origFindOne = User.findOne;
    const origPushFind = PushDevice.find;
    let deviceQueryCount = 0;

    PushDevice.find = () => {
      deviceQueryCount += 1;
      return {
        sort: () => ({ limit: () => ({ lean: async () => [] }) }),
      };
    };

    const baseJob = {
      _id: makeId(),
      recipient,
      data: { kind: "inquiry", id: String(makeId()) },
      title: "New message",
      body: "Hello",
      readAt: null,
      createdAt: new Date(),
      acceptedTokens: [],
      permanentTokens: [],
      leaseUntil: null,
    };

    try {
      // Muted messages category -> skips device lookup
      User.findOne = () => mockQuery({ sessionVersion: 0, notificationPreferences: { push: true, messages: false } });
      await deliverDeviceAlert(baseJob);
      assert.equal(deviceQueryCount, 0);

      // Master push off -> skips device lookup
      User.findOne = () => mockQuery({ sessionVersion: 0, notificationPreferences: { push: false, messages: true } });
      await deliverDeviceAlert(baseJob);
      assert.equal(deviceQueryCount, 0);

      // Allowed -> proceeds to device lookup
      User.findOne = () => mockQuery({ sessionVersion: 0, notificationPreferences: { push: true, messages: true } });
      await deliverDeviceAlert(baseJob);
      assert.equal(deviceQueryCount, 1);

      // Site visit alerts now flow through deviceAlerts and honor visits preference
      const visitJob = {
        ...baseJob,
        _id: makeId(),
        data: { kind: "site_visit", id: String(makeId()) },
        title: "Site visit confirmed",
      };
      User.findOne = () => mockQuery({ sessionVersion: 0, notificationPreferences: { push: true, visits: false } });
      await deliverDeviceAlert(visitJob);
      assert.equal(deviceQueryCount, 1);

      User.findOne = () => mockQuery({ sessionVersion: 0, notificationPreferences: { push: true, visits: true } });
      await deliverDeviceAlert(visitJob);
      assert.equal(deviceQueryCount, 2);
    } finally {
      User.findOne = origFindOne;
      PushDevice.find = origPushFind;
    }
  });

  test("unread count excludes muted categories while keeping push-only mute counted", async () => {
    const user = {
      _id: makeId(),
      role: "user",
      name: "Count User",
      passwordHash: "hash",
      sessionVersion: 0,
      isActive: true,
      isSuspended: false,
      notificationPreferences: { visits: true, messages: false, deals: true, kyc: true, push: true },
    };
    const unreadRows = [
      { _id: makeId(), recipient: user._id, title: "New message", data: { kind: "inquiry", id: String(makeId()) }, readAt: null },
      // Chat sender whose display name contains "visit": must classify as messages via messageId masking.
      { _id: makeId(), recipient: user._id, messageId: makeId(), title: "Visit Homes", data: { kind: "inquiry", id: String(makeId()) }, readAt: null },
      { _id: makeId(), recipient: user._id, title: "Site visit confirmed", data: { kind: "site_visit", id: String(makeId()) }, readAt: null },
      { _id: makeId(), recipient: user._id, title: "Counter offer received", data: { kind: "deal", id: String(makeId()) }, readAt: null },
    ];

    const origFindById = User.findById;
    const origNotifFind = Notification.find;
    const origCount = Notification.countDocuments;
    const origRedis = process.env.REALTIME_REDIS_URL;
    delete process.env.REALTIME_REDIS_URL;

    User.findById = (id) => mockQuery(String(id) === String(user._id) ? { ...user } : null);
    Notification.find = () => mockQuery(unreadRows);
    Notification.countDocuments = () => mockQuery(unreadRows.length);

    try {
      await withServer(async (base) => {
        const headers = { Authorization: `Bearer ${makeToken(user)}` };

        // messages muted -> only visit + deal counted (2)
        const r1 = await (await fetch(`${base}/push/notifications/unread`, { headers })).json();
        assert.equal(r1.unread, 2);

        // Only push master toggle off (all categories enabled) -> all 4 still counted in inbox badge
        user.notificationPreferences = { visits: true, messages: true, deals: true, kyc: true, push: false };
        const r2 = await (await fetch(`${base}/push/notifications/unread`, { headers })).json();
        assert.equal(r2.unread, 4);

        // Visits muted -> chat sender named "Visit Homes" must STILL be counted because messageId masks it to "New message"
        user.notificationPreferences = { visits: false, messages: true, deals: true, kyc: true, push: true };
        const r3 = await (await fetch(`${base}/push/notifications/unread`, { headers })).json();
        assert.equal(r3.unread, 3);
      });
    } finally {
      User.findById = origFindById;
      Notification.find = origNotifFind;
      Notification.countDocuments = origCount;
      if (origRedis !== undefined) process.env.REALTIME_REDIS_URL = origRedis;
    }
  });
});
