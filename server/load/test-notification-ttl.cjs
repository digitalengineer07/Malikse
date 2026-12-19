const assert = require("node:assert/strict");
const { test } = require("node:test");
const { Notification, NOTIFICATION_TTL_SECONDS } = require("../dist/models/Notification.model");
const { indexedModels } = require("../dist/services/requiredIndexes");

test("Notification model registers a 7-day TTL index on createdAt and is verified by requiredIndexes", () => {
  assert.equal(NOTIFICATION_TTL_SECONDS, 7 * 24 * 60 * 60);
  assert.equal(NOTIFICATION_TTL_SECONDS, 604800);

  // timestamps: true must stay enabled so every document carries createdAt for TTL expiry.
  assert.equal(Notification.schema.options.timestamps, true);

  const ttlEntry = Notification.schema
    .indexes()
    .find(([keys]) => keys && keys.createdAt === 1 && Object.keys(keys).length === 1);

  assert.ok(ttlEntry, "Expected { createdAt: 1 } TTL index on Notification schema");
  const [, options] = ttlEntry;
  assert.equal(options.name, "notification_created_at_ttl");
  assert.equal(options.expireAfterSeconds, 604800);

  // Confirm db:indexes:prod (requiredIndexes.ts) manages the Notification collection.
  assert.ok(
    indexedModels.includes(Notification),
    "Notification must be registered in indexedModels"
  );
});
