process.env.JWT_ACCESS_SECRET = "site-visit-test-access-secret-long-2026";
process.env.JWT_REFRESH_SECRET = "site-visit-test-refresh-secret-long-2026";
process.env.NODE_ENV = "test";
process.env.REQUEST_LOGS = "false";

const assert = require("node:assert/strict");
const { describe, test } = require("node:test");

const {
  IST_OFFSET_MS,
  MAX_VISIT_ADVANCE_DAYS,
  ON_SITE_RADIUS_METERS,
  VISIT_SLOTS,
  distanceToPropertyMeters,
  haversineDistanceMeters,
  istDateString,
  parseSlotBoundsUtc,
} = require("../dist/services/siteVisitWorkflow");
const SiteVisit = require("../dist/models/SiteVisit.model").default;
const { indexedModels } = require("../dist/services/requiredIndexes");
const { identityApproved } = require("../dist/services/security");

describe("Property Site Visit Workflow", () => {
  test("default daily time slots strictly span 06:00 AM to 06:00 PM IST", () => {
    assert.equal(VISIT_SLOTS.length, 6);
    assert.equal(VISIT_SLOTS[0].start, "06:00");
    assert.equal(VISIT_SLOTS[0].label, "06:00 AM - 08:00 AM IST");
    assert.equal(VISIT_SLOTS[VISIT_SLOTS.length - 1].end, "18:00");
    assert.equal(
      VISIT_SLOTS[VISIT_SLOTS.length - 1].label,
      "04:00 PM - 06:00 PM IST"
    );

    // Every slot is contiguous from 06:00 to 18:00
    for (let i = 1; i < VISIT_SLOTS.length; i++) {
      assert.equal(VISIT_SLOTS[i].start, VISIT_SLOTS[i - 1].end);
    }
  });

  test("parseSlotBoundsUtc enforces IST date window and 06:00 AM - 06:00 PM IST bounds", () => {
    // Fixed reference time: 2026-12-10 09:00 AM IST = 03:30 UTC
    const now = new Date("2026-12-10T03:30:00.000Z");
    assert.equal(istDateString(now), "2026-12-10");

    // Valid future slot today (10:00 AM - 12:00 PM IST)
    const parsed = parseSlotBoundsUtc("2026-12-10", "10:00", now, true);
    assert.equal(parsed.slot.end, "12:00");
    assert.equal(
      parsed.slotStartUtc.toISOString(),
      new Date("2026-12-10T10:00:00+05:30").toISOString()
    );
    assert.equal(
      parsed.slotEndUtc.toISOString(),
      new Date("2026-12-10T12:00:00+05:30").toISOString()
    );

    // Past slot today (06:00-08:00 AM IST already ended before 09:00 AM IST)
    assert.throws(
      () => parseSlotBoundsUtc("2026-12-10", "06:00", now, true),
      /already passed/i
    );

    // Past date rejected
    assert.throws(
      () => parseSlotBoundsUtc("2026-12-09", "10:00", now, true),
      /past date/i
    );

    // Slots outside 06:00 AM - 06:00 PM IST rejected
    for (const bad of ["04:00", "18:00", "20:00", "22:00", "09:30"]) {
      assert.throws(
        () => parseSlotBoundsUtc("2026-12-11", bad, now, true),
        /06:00 AM and 06:00 PM IST/
      );
    }

    // More than MAX_VISIT_ADVANCE_DAYS ahead rejected
    const tooFar = istDateString(
      new Date(now.getTime() + (MAX_VISIT_ADVANCE_DAYS + 1) * 86400000)
    );
    assert.throws(
      () => parseSlotBoundsUtc(tooFar, "10:00", now, true),
      /in advance/i
    );
  });

  test("KYC check allows only identity-verified users", () => {
    assert.equal(identityApproved({ isVerifiedIdentity: true }), true);
    assert.equal(identityApproved({ isVerifiedIdentity: false }), false);
    assert.equal(identityApproved({}), false);
  });

  test("GPS distance verification uses property pin and parcelPoints boundaries", () => {
    const property = {
      location: { lat: 25.5941, lng: 85.1376 },
      parcelPoints: [
        { lat: 25.5941, lng: 85.1376 },
        { lat: 25.595, lng: 85.1385 },
      ],
    };
    const exactMeters = haversineDistanceMeters(25.5941, 85.1376, 25.5941, 85.1376);
    assert.equal(exactMeters, 0);

    // Point near second parcel vertex should measure shortest distance (~14m)
    const nearBoundary = distanceToPropertyMeters(property, 25.5951, 85.1385);
    assert.ok(nearBoundary !== null && nearBoundary < ON_SITE_RADIUS_METERS);

    // Point ~1.5km away exceeds on-site radius
    const farAway = distanceToPropertyMeters(property, 25.608, 85.1376);
    assert.ok(farAway !== null && farAway > ON_SITE_RADIUS_METERS);
  });

  test("SiteVisit model is registered in requiredIndexes", () => {
    assert.ok(indexedModels.includes(SiteVisit));
    assert.equal(IST_OFFSET_MS, 5.5 * 60 * 60 * 1000);
  });
});
