process.env.JWT_ACCESS_SECRET = "sync-test-access-secret-long-2026";
process.env.JWT_REFRESH_SECRET = "sync-test-refresh-secret-long-2026";
process.env.NODE_ENV = "test";
process.env.REQUEST_LOGS = "false";
delete process.env.QUEUE_REDIS_URL;

const assert = require("node:assert/strict");
const { describe, test } = require("node:test");
const express = require("express");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");

const pushRoutes = require("../dist/routes/push.routes").default;
const { Notification } = require("../dist/models/Notification.model");
const { User } = require("../dist/models/User.model");
const { sendNotifications } = require("../dist/services/transientNotifications");

const makeId = () => new mongoose.Types.ObjectId();

function mockQuery(doc) {
  const query = {
    select: () => query,
    sort: () => query,
    limit: () => query,
    maxTimeMS: () => query,
    read: () => query,
    lean: () => query,
    exec: async () => doc,
    then: (res, rej) => Promise.resolve(doc).then(res, rej),
  };
  return query;
}

function makeToken(user) {
  return jwt.sign({ id: String(user._id), role: user.role, sessionVersion: 0 }, process.env.JWT_ACCESS_SECRET, {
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

describe("Advisor (Website) <-> Client (Mobile App) Notification Sync", () => {
  test("sendNotifications persists non-broadcast alerts and durable broadcast jobs, skips self-alerts, and hides broadcast parents from inbox", async () => {
    const advisorId = makeId();
    const clientId = makeId();
    const inquiryId = String(makeId());
    const savedDocs = [];

    const origReadyState = Object.getOwnPropertyDescriptor(mongoose.connection, "readyState");
    const origInsertMany = Notification.insertMany;
    const origFind = Notification.find;
    const origFindOneAndUpdate = Notification.findOneAndUpdate;
    const origUpdateOne = Notification.updateOne;
    const origUpdateMany = Notification.updateMany;
    const origUserFindById = User.findById;

    Object.defineProperty(mongoose.connection, "readyState", { configurable: true, get: () => 1 });
    Notification.insertMany = async (docs) => {
      for (const d of docs) savedDocs.push({ ...d, createdAt: new Date(), readAt: null });
      return savedDocs;
    };
    Notification.findOneAndUpdate = async () => null;
    Notification.find = (filter) => {
      const rows = savedDocs
        .filter(
          (d) =>
            String(d.recipient) === String(filter.recipient) &&
            (filter.listingBroadcast?.$ne !== true || d.listingBroadcast !== true) &&
            (!filter.readAt || d.readAt === null)
        )
        .sort((a, b) => String(b._id).localeCompare(String(a._id)));
      return mockQuery(rows);
    };
    Notification.updateOne = async (filter, update) => {
      const match = savedDocs.find(
        (d) =>
          String(d._id) === String(filter._id) &&
          String(d.recipient) === String(filter.recipient) &&
          d.readAt === null
      );
      if (match) match.readAt = update.$set.readAt;
      return { modifiedCount: match ? 1 : 0 };
    };
    Notification.updateMany = async (filter, update) => {
      let modifiedCount = 0;
      const allowedIds = filter._id?.$in ? new Set(filter._id.$in.map(String)) : null;
      for (const d of savedDocs) {
        if (
          String(d.recipient) === String(filter.recipient) &&
          d.readAt === null &&
          (!allowedIds || allowedIds.has(String(d._id)))
        ) {
          d.readAt = update.$set.readAt;
          modifiedCount += 1;
        }
      }
      return { modifiedCount };
    };

    const users = new Map([
      [String(advisorId), { _id: advisorId, role: "advisor", advisorCode: "ADV-100001", name: "Adv Web", passwordHash: "h", sessionVersion: 0, isActive: true, isSuspended: false }],
      [String(clientId), { _id: clientId, role: "user", name: "Client App", passwordHash: "h", sessionVersion: 0, isActive: true, isSuspended: false }],
    ]);
    User.findById = (id) => mockQuery(users.get(String(id)) || null);

    try {
      // 1. Client (App) sends chat message -> Advisor (Web) must get a persisted notification
      await sendNotifications([
        {
          recipient: advisorId,
          title: "Client App",
          body: "You have a new property message.",
          messageId: makeId(),
          messageCreatedAt: new Date(),
          data: { kind: "inquiry", id: inquiryId, actorId: String(clientId), eventType: "chat.message.created" },
        },
        // Self-alert must be skipped
        {
          recipient: clientId,
          title: "Self",
          body: "Skip me",
          data: { kind: "inquiry", id: inquiryId, actorId: String(clientId) },
        },
        // Invalid recipient ID must be safely skipped without throwing
        {
          recipient: "not-an-object-id",
          title: "Bad",
          body: "Skip me too",
          data: { kind: "inquiry", id: inquiryId },
        },
        // Listing broadcast is persisted as a durable parent job (hidden from inbox queries)
        {
          recipient: advisorId,
          title: "New listing",
          body: "Broadcast",
          listingBroadcast: true,
          data: { kind: "property", id: String(makeId()) },
        },
      ]);

      assert.equal(savedDocs.length, 2);
      const advisorInquiry = savedDocs.find((d) => d.listingBroadcast !== true);
      const broadcastParent = savedDocs.find((d) => d.listingBroadcast === true);
      assert.ok(advisorInquiry);
      assert.ok(broadcastParent);
      assert.equal(String(advisorInquiry.recipient), String(advisorId));
      assert.equal(advisorInquiry.data.kind, "inquiry");
      assert.ok(advisorInquiry.realtimeAt);
      assert.ok(advisorInquiry.deliveredAt);
      assert.equal(broadcastParent.deliveredAt, undefined);

      // 2. Advisor (Web) replies -> Client (App) must get a persisted notification
      await sendNotifications([
        {
          recipient: clientId,
          title: "Adv Web",
          body: "You have a new property message.",
          messageId: makeId(),
          messageCreatedAt: new Date(),
          data: { kind: "inquiry", id: inquiryId, actorId: String(advisorId), eventType: "chat.message.created" },
        },
      ]);

      assert.equal(savedDocs.length, 3);
      const clientInquiry = savedDocs.find((d) => String(d.recipient) === String(clientId));
      assert.ok(clientInquiry);

      // 3. Both accounts read their synced inbox via /push/notifications, and marking read persists cleanly
      await withServer(async (base) => {
        const advHeaders = { Authorization: `Bearer ${makeToken(users.get(String(advisorId)))}` };
        const cliHeaders = { Authorization: `Bearer ${makeToken(users.get(String(clientId)))}` };

        const advInbox = await (await fetch(`${base}/push/notifications?unread=true`, { headers: advHeaders })).json();
        assert.equal(advInbox.items.length, 1);
        assert.equal(advInbox.items[0].target.kind, "inquiry");
        assert.equal(advInbox.items[0].target.id, inquiryId);

        const cliInbox = await (await fetch(`${base}/push/notifications?unread=true`, { headers: cliHeaders })).json();
        assert.equal(cliInbox.items.length, 1);
        assert.equal(cliInbox.items[0].target.kind, "inquiry");

        // Advisor marks message read -> no longer in unread list
        const markRes = await fetch(`${base}/push/notifications/${advInbox.items[0].id}/read`, {
          method: "PATCH",
          headers: advHeaders,
        });
        assert.equal(markRes.status, 204);
        assert.ok(savedDocs[0].readAt);

        // Batch read-all handles empty array without clearing unread docs, then clears targeted IDs
        const emptyBatch = await (await fetch(`${base}/push/notifications/read-all`, {
          method: "PATCH",
          headers: { ...cliHeaders, "Content-Type": "application/json" },
          body: JSON.stringify({ ids: [] }),
        })).json();
        assert.equal(emptyBatch.modifiedCount, 0);
        assert.equal(clientInquiry.readAt, null);

        const badBatch = await fetch(`${base}/push/notifications/read-all`, {
          method: "PATCH",
          headers: { ...cliHeaders, "Content-Type": "application/json" },
          body: JSON.stringify({ ids: ["bad-id"] }),
        });
        assert.equal(badBatch.status, 400);

        const readAllRes = await (await fetch(`${base}/push/notifications/read-all`, {
          method: "PATCH",
          headers: { ...cliHeaders, "Content-Type": "application/json" },
          body: JSON.stringify({ ids: [cliInbox.items[0].id] }),
        })).json();
        assert.equal(readAllRes.modifiedCount, 1);
        assert.ok(clientInquiry.readAt);

        // KYC target kind is preserved (not nulled) on /push/notifications
        await sendNotifications([
          {
            recipient: clientId,
            title: "KYC Approved",
            body: "Your KYC is approved.",
            data: { kind: "kyc", id: String(clientId) },
          },
        ]);
        const kycInbox = await (await fetch(`${base}/push/notifications?unread=true`, { headers: cliHeaders })).json();
        assert.equal(kycInbox.items[0].target.kind, "kyc");
      });
    } finally {
      if (origReadyState) Object.defineProperty(mongoose.connection, "readyState", origReadyState);
      Notification.insertMany = origInsertMany;
      Notification.find = origFind;
      Notification.findOneAndUpdate = origFindOneAndUpdate;
      Notification.updateOne = origUpdateOne;
      Notification.updateMany = origUpdateMany;
      User.findById = origUserFindById;
    }
  });
});
