process.env.JWT_ACCESS_SECRET = "site-visit-test-access-secret-long-2026";
process.env.JWT_REFRESH_SECRET = "site-visit-test-refresh-secret-long-2026";
process.env.NODE_ENV = "test";
process.env.REQUEST_LOGS = "false";

const assert = require("node:assert/strict");
const { describe, test } = require("node:test");

const {
  IST_OFFSET_MS,
  MAX_FAILED_CODE_ATTEMPTS,
  MAX_VISIT_ADVANCE_DAYS,
  ON_SITE_RADIUS_METERS,
  SiteVisitError,
  VISIT_SLOTS,
  assignSiteVisitAdvisor,
  cancelSiteVisit,
  checkInSiteVisit,
  completeSiteVisit,
  distanceToPropertyMeters,
  haversineDistanceMeters,
  istDateString,
  listAvailableAdvisorsForVisit,
  parseSlotBoundsUtc,
  readSiteVisit,
  reassignSiteVisitAdvisor,
  resetSiteVisitCode,
  verifySiteVisitCode,
} = require("../dist/services/siteVisitWorkflow");
const { maskPropertyLocationsForAdvisor } = require("../dist/services/propertyWorkflow");
const { inquiryAssignment } = require("../dist/routes/inquiry.routes");
const SiteVisit = require("../dist/models/SiteVisit.model").default;
const { Inquiry } = require("../dist/models/Inquiry.model");
const { Notification } = require("../dist/models/Notification.model");
const { Property } = require("../dist/models/Property.model");
const { User } = require("../dist/models/User.model");
const { AssignmentCursor } = require("../dist/models/AssignmentCursor.model");
const mongoose = require("mongoose");
const transientNotifications = require("../dist/services/transientNotifications");
const {
  assignedStaff,
  findReusableConversation,
  resolveConversationStaff,
  OfferError,
} = require("../dist/services/marketplace");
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

  test("assignedStaff auto-assigns active advisor when property has no staff or inactive staff", async () => {
    const origUserFindOne = User.findOne;
    const origUserFind = User.find;
    const origUserExists = User.exists;
    const origPropUpdateOne = Property.updateOne;
    const origCursorUpdateOne = AssignmentCursor.updateOne;
    const origCursorFindOneAndUpdate = AssignmentCursor.findOneAndUpdate;

    const wrapChain = (val) => {
      const chain = {
        session: () => chain,
        select: () => chain,
        sort: () => chain,
        lean: () => Promise.resolve(val),
        then: (resolve, reject) => Promise.resolve(val).then(resolve, reject),
      };
      return chain;
    };

    try {
      const activeAdvisor = {
        _id: "6aef034adf070e4254c21674",
        role: "advisor",
        name: "Field Advisor",
        isActive: true,
        isSuspended: false,
      };
      const updates = [];
      let allowAdvisor = true;

      User.exists = () => wrapChain(null);
      User.find = (query) => {
        if (!allowAdvisor) return wrapChain([]);
        if (query?.role === "advisor") return wrapChain([activeAdvisor]);
        return wrapChain([]);
      };
      User.findOne = (query) => {
        if (!allowAdvisor) return wrapChain(null);
        if (query?._id === activeAdvisor._id && query?.role === "advisor") {
          return wrapChain(activeAdvisor);
        }
        return wrapChain(null);
      };
      AssignmentCursor.updateOne = async () => ({ acknowledged: true });
      AssignmentCursor.findOneAndUpdate = async () => ({ sequence: 1 });
      Property.updateOne = async (filter, update) => {
        updates.push({ filter, update });
        return { matchedCount: 1, modifiedCount: 1 };
      };

      // Case 1: unassigned verified property (both IDs null)
      const unassigned = {
        _id: "6ae76f660c78b135df7db180",
        location: { state: "Bihar", district: "Patna" },
        assignedAdvisorId: null,
        assignedVerifierId: null,
      };
      const assigned1 = await assignedStaff(unassigned);
      assert.equal(assigned1._id, activeAdvisor._id);
      assert.equal(unassigned.assignedAdvisorId, activeAdvisor._id);
      assert.equal(unassigned.assignedVerifierId, null);
      assert.equal(updates.length, 1);

      // Case 2: suspended verifier present alongside active advisor -> picks active advisor without reassigning DB
      const withInactiveVerifier = {
        _id: "6ae76f660c78b135df7db181",
        location: { state: "Bihar", district: "Patna" },
        assignedVerifierId: "dead-verifier-id",
        assignedAdvisorId: activeAdvisor._id,
      };
      const assigned2 = await assignedStaff(withInactiveVerifier);
      assert.equal(assigned2._id, activeAdvisor._id);
      assert.equal(updates.length, 1);

      // Case 3: no active advisors or verifiers -> fails closed with 409 OfferError
      allowAdvisor = false;
      await assert.rejects(
        () =>
          assignedStaff({
            _id: "6ae76f660c78b135df7db182",
            location: { state: "Bihar", district: "Patna" },
            assignedAdvisorId: null,
            assignedVerifierId: null,
          }),
        (err) => err instanceof OfferError && err.status === 409
      );
    } finally {
      User.findOne = origUserFindOne;
      User.find = origUserFind;
      User.exists = origUserExists;
      Property.updateOne = origPropUpdateOne;
      AssignmentCursor.updateOne = origCursorUpdateOne;
      AssignmentCursor.findOneAndUpdate = origCursorFindOneAndUpdate;
    }
  });

  test("listAvailableAdvisorsForVisit and assignSiteVisitAdvisor restrict access to verifier/admin and check slot availability", async () => {
    const origVisitFindById = SiteVisit.findById;
    const origVisitFind = SiteVisit.find;
    const origPropFindById = Property.findById;
    const origUserFind = User.find;

    const wrapChain = (val) => {
      const chain = {
        session: () => chain,
        select: () => chain,
        sort: () => chain,
        lean: () => Promise.resolve(val),
        then: (resolve, reject) => Promise.resolve(val).then(resolve, reject),
      };
      return chain;
    };

    try {
      const visitId = "6ae76f660c78b135df7db201";
      const propId = "6ae76f660c78b135df7db180";
      const advBusy = {
        _id: "6b096eabb366ddd856fb822c",
        name: "Test Advisor II",
        advisorCode: "ADV-450697",
        assignedDistricts: [],
      };
      const advFreePatna = {
        _id: "6aef034adf070e4254c21674",
        name: "Field Advisor",
        advisorCode: "ADV-689149",
        assignedDistricts: ["Patna"],
      };

      SiteVisit.findById = () =>
        wrapChain({
          _id: visitId,
          propertyId: propId,
          staffId: advBusy._id,
          scheduledDate: "2026-12-12",
          slotStart: "10:00",
          slotEnd: "12:00",
          slotLabel: "10:00 AM - 12:00 PM IST",
          status: "requested",
        });
      Property.findById = () =>
        wrapChain({
          _id: propId,
          title: "Patna Plot",
          location: { district: "Patna" },
        });
      User.find = () => wrapChain([advBusy, advFreePatna]);
      SiteVisit.find = () =>
        wrapChain([
          { staffId: advBusy._id, slotStart: "10:00" },
          { staffId: advBusy._id, slotStart: "14:00" },
        ]);

      // Buyer and advisor roles must be rejected with 403
      for (const unauthorizedRole of ["user", "advisor"]) {
        await assert.rejects(
          () => listAvailableAdvisorsForVisit(visitId, { id: "u1", role: unauthorizedRole }),
          (err) => err instanceof SiteVisitError && err.status === 403
        );
        await assert.rejects(
          () => assignSiteVisitAdvisor(visitId, { id: "u1", role: unauthorizedRole }, advFreePatna._id),
          (err) => err instanceof SiteVisitError && err.status === 403
        );
      }

      // Verifier and Admin both share access to the advisor availability list
      for (const role of ["verifier", "admin"]) {
        const res = await listAvailableAdvisorsForVisit(visitId, { id: "coord1", role });
        assert.equal(res.visitId, visitId);
        assert.equal(res.advisors.length, 2);
        const byId = Object.fromEntries(res.advisors.map((a) => [a._id, a]));
        assert.equal(byId[advBusy._id].available, false);
        assert.equal(byId[advBusy._id].isCurrentlyAssigned, true);
        assert.equal(byId[advBusy._id].busyVisitCountOnDate, 2);
        assert.equal(byId[advFreePatna._id].available, true);
        assert.equal(byId[advFreePatna._id].matchesDistrict, true);
        assert.equal(byId[advFreePatna._id].busyVisitCountOnDate, 0);
      }
    } finally {
      SiteVisit.findById = origVisitFindById;
      SiteVisit.find = origVisitFind;
      Property.findById = origPropFindById;
      User.find = origUserFind;
    }
  });

  test("SiteVisit defaults to pending without auto-assigned advisor and changes to confirmed with buyer notification when advisor is assigned", async (t) => {
    t.mock.method(AssignmentCursor, "updateOne", async (_filter, _update, options) => {
      assert.ok(options.session);
      return { acknowledged: true };
    });
    const propertyId = new mongoose.Types.ObjectId();
    const buyerId = new mongoose.Types.ObjectId();
    const ownerId = new mongoose.Types.ObjectId();
    const coordinatorId = new mongoose.Types.ObjectId();
    const advisorId = new mongoose.Types.ObjectId();
    const visitId = new mongoose.Types.ObjectId();
    const inquiryId = new mongoose.Types.ObjectId();

    const doc = new SiteVisit({
      propertyId,
      buyerId,
      ownerId,
      scheduledDate: "2026-12-12",
      slotStart: "10:00",
      slotEnd: "12:00",
      slotLabel: "10:00 AM - 12:00 PM IST",
      slotStartUtc: new Date("2026-12-12T04:30:00.000Z"),
      slotEndUtc: new Date("2026-12-12T06:30:00.000Z"),
      checkInCode: "4821",
    });
    assert.equal(doc.status, "pending");
    assert.equal(doc.staffId, undefined);
    await doc.validate();

    const origStartSession = mongoose.startSession;
    const origVisitFindById = SiteVisit.findById;
    const origVisitFindOneAndUpdate = SiteVisit.findOneAndUpdate;
    const origVisitFindOne = SiteVisit.findOne;
    const origPropFindById = Property.findById;
    const origUserFindOne = User.findOne;
    const origInqFindById = Inquiry.findById;
    const origInqFindOne = Inquiry.findOne;
    const origInqCreate = Inquiry.create;
    const origNotifCreate = Notification.create;
    const origNotifyAfterCommit = transientNotifications.notifyAfterCommit;

    const wrapChain = (val) => ({
      session: () => wrapChain(val),
      select: () => wrapChain(val),
      then: (resolve, reject) => Promise.resolve(val).then(resolve, reject),
    });

    const persistedAlerts = [];
    const sentAlerts = [];
    let savedVisit = false;
    const pendingVisit = {
      _id: visitId,
      propertyId,
      buyerId,
      ownerId,
      staffId: undefined,
      inquiryId: undefined,
      scheduledDate: "2026-12-12",
      slotStart: "10:00",
      slotEnd: "12:00",
      slotLabel: "10:00 AM - 12:00 PM IST",
      visitorsCount: 2,
      buyerNote: "Check road width",
      checkInCode: "4821",
      status: "pending",
      history: [],
      async save() {
        savedVisit = true;
        return this;
      },
    };

    try {
      mongoose.startSession = async () => ({
        async withTransaction(fn) {
          await fn(this);
        },
        async endSession() {},
      });
      SiteVisit.findById = () => wrapChain(pendingVisit);
      SiteVisit.findOneAndUpdate = (filter, update) => {
        if (!["pending", "requested"].includes(pendingVisit.status) || pendingVisit.staffId) {
          return wrapChain(null);
        }
        if (update?.$set) Object.assign(pendingVisit, update.$set);
        if (update?.$push?.history) pendingVisit.history.push(update.$push.history);
        savedVisit = true;
        return wrapChain(pendingVisit);
      };
      SiteVisit.findOne = () => wrapChain(null);
      Property.findById = () => wrapChain({ _id: propertyId, title: "Patna Villa" });
      User.findOne = () =>
        wrapChain({
          _id: advisorId,
          role: "advisor",
          name: "Field Advisor",
          advisorCode: "ADV-689149",
          isActive: true,
          isSuspended: false,
        });
      Inquiry.findById = () => wrapChain(null);
      Inquiry.findOne = () => wrapChain(null);
      Inquiry.create = async () => [{ _id: inquiryId }];
      Notification.create = async (docs) => {
        persistedAlerts.push(...docs);
        return docs;
      };
      transientNotifications.notifyAfterCommit = async (transact, action) => {
        let pending = [];
        const res = await transact((s) => {
          pending = [];
          return action(s, (items) => {
            pending.push(...items);
          });
        });
        sentAlerts.push(...pending);
        return res;
      };

      const updated = await assignSiteVisitAdvisor(
        String(visitId),
        { id: String(coordinatorId), role: "admin" },
        String(advisorId)
      );

      assert.equal(savedVisit, true);
      assert.equal(String(updated.staffId), String(advisorId));
      assert.equal(updated.status, "confirmed");
      assert.equal(String(updated.inquiryId), String(inquiryId));
      assert.equal(updated.history[0].action, "advisor_assigned");

      assert.equal(persistedAlerts.length, 2);
      const buyerAlert = sentAlerts.find((n) => String(n.recipient) === String(buyerId));
      const buyerSaved = persistedAlerts.find((n) => String(n.recipient) === String(buyerId));
      const advisorAlert = sentAlerts.find((n) => String(n.recipient) === String(advisorId));
      assert.ok(buyerAlert && buyerSaved, "Buyer notification should be persisted and sent on advisor assignment");
      assert.match(buyerAlert.title, /confirmed/i);
      assert.match(buyerAlert.body, /Field Advisor \(ADV-689149\)/);
      assert.match(buyerAlert.body, /open your visit pass/i);
      assert.ok(sentAlerts.every(alert => !alert.body.includes("4821")));
      assert.ok(advisorAlert, "Assigned advisor notification should be sent");

      // Concurrent coordinator assign on already-confirmed visit returns 409 Conflict without overwriting
      await assert.rejects(
        () =>
          assignSiteVisitAdvisor(
            String(visitId),
            { id: String(coordinatorId), role: "verifier" },
            String(new mongoose.Types.ObjectId())
          ),
        (err) => err instanceof SiteVisitError && err.status === 409
      );
    } finally {
      mongoose.startSession = origStartSession;
      SiteVisit.findById = origVisitFindById;
      SiteVisit.findOneAndUpdate = origVisitFindOneAndUpdate;
      SiteVisit.findOne = origVisitFindOne;
      Property.findById = origPropFindById;
      User.findOne = origUserFindOne;
      Inquiry.findById = origInqFindById;
      Inquiry.findOne = origInqFindOne;
      Inquiry.create = origInqCreate;
      Notification.create = origNotifCreate;
      transientNotifications.notifyAfterCommit = origNotifyAfterCommit;
    }
  });

  test("readSiteVisit hides checkInCode from advisors and checkIn/complete verify the 4-digit buyer code", async () => {
    const propertyId = new mongoose.Types.ObjectId();
    const buyerId = new mongoose.Types.ObjectId();
    const ownerId = new mongoose.Types.ObjectId();
    const advisorId = new mongoose.Types.ObjectId();
    const adminId = new mongoose.Types.ObjectId();
    const visitId = new mongoose.Types.ObjectId();

    const origAggregate = SiteVisit.aggregate;
    const origStartSession = mongoose.startSession;
    const origVisitFindById = SiteVisit.findById;
    const origPropFindById = Property.findById;
    const origNotifCreate = Notification.create;
    const origNotifyAfterCommit = transientNotifications.notifyAfterCommit;

    const visitState = {
      _id: visitId,
      propertyId,
      buyerId,
      ownerId,
      staffId: advisorId,
      scheduledDate: "2026-12-12",
      slotStart: "10:00",
      slotEnd: "12:00",
      slotLabel: "10:00 AM - 12:00 PM IST",
      status: "confirmed",
      checkInCode: "3638",
      staffCheckIn: undefined,
      verificationReport: undefined,
      history: [],
      async save() {
        return this;
      },
    };

    try {
      SiteVisit.aggregate = async () => [
        {
          _id: visitId,
          propertyId,
          buyerId,
          ownerId,
          staffId: advisorId,
          status: "confirmed",
          checkInCode: "3638",
          properties: [{ _id: propertyId, title: "Patna Flat", ownerId }],
          buyers: [{ _id: buyerId, name: "Buyer One" }],
          verifierList: [],
          staffList: [{ _id: advisorId, name: "Field Advisor", role: "advisor" }],
        },
      ];

      // Advisor and Admin should NOT receive buyer's secret 4-digit checkInCode
      const advisorDto = await readSiteVisit(String(visitId), {
        id: String(advisorId),
        role: "advisor",
      });
      const adminDto = await readSiteVisit(String(visitId), {
        id: String(adminId),
        role: "admin",
      });
      assert.equal(advisorDto.checkInCode, undefined);
      assert.equal(adminDto.checkInCode, undefined);

      // Only the booking Buyer sees checkInCode
      const buyerDto = await readSiteVisit(String(visitId), {
        id: String(buyerId),
        role: "user",
      });
      assert.equal(buyerDto.checkInCode, "3638");

      const wrapChain = (val) => ({
        session: () => wrapChain(val),
        then: (resolve, reject) => Promise.resolve(val).then(resolve, reject),
      });

      mongoose.startSession = async () => ({
        async withTransaction(fn) {
          await fn(this);
        },
        async endSession() {},
      });
      SiteVisit.findById = () => wrapChain(visitState);
      Property.findById = () =>
        wrapChain({
          _id: propertyId,
          title: "Patna Flat",
          location: { lat: 25.6, lng: 85.1 },
          parcelPoints: [],
        });
      transientNotifications.notifyAfterCommit = async (transact, action) =>
        transact((s) => action(s, () => {}));
      Notification.create = async (docs) => docs;

      // Mismatched or partial 4-digit code must be rejected with 400
      for (const badCode of ["12", "9999"]) {
        await assert.rejects(
          () =>
            checkInSiteVisit(
              String(visitId),
              { id: String(advisorId), role: "advisor" },
              { lat: 25.6, lng: 85.1, checkInCode: badCode }
            ),
          (err) => err instanceof SiteVisitError && err.status === 400
        );
      }

      // Valid 4-digit code sets staffCheckIn.codeVerified = true
      const checkedIn = await checkInSiteVisit(
        String(visitId),
        { id: String(advisorId), role: "advisor" },
        { lat: 25.6, lng: 85.1, checkInCode: "3638" }
      );
      assert.equal(checkedIn.status, "checked_in");
      assert.equal(checkedIn.staffCheckIn.codeVerified, true);

      // Completing visit preserves/records verificationReport.codeVerified = true
      const completed = await completeSiteVisit(
        String(visitId),
        { id: String(advisorId), role: "advisor" },
        { outcome: "location_matched", notes: "Verified on site" }
      );
      assert.equal(completed.status, "completed");
      assert.equal(completed.verificationReport.codeVerified, true);
    } finally {
      SiteVisit.aggregate = origAggregate;
      mongoose.startSession = origStartSession;
      SiteVisit.findById = origVisitFindById;
      Property.findById = origPropFindById;
      Notification.create = origNotifCreate;
      transientNotifications.notifyAfterCommit = origNotifyAfterCommit;
    }
  });

  test("verifySiteVisitCode unlocks exact property location for advisor, enforces code before closing, and resolveConversationStaff keeps chat on assigned visit advisor", async () => {
    const propertyId = new mongoose.Types.ObjectId();
    const buyerId = new mongoose.Types.ObjectId();
    const ownerId = new mongoose.Types.ObjectId();
    const propertyAdvisorId = new mongoose.Types.ObjectId();
    const visitAdvisorId = new mongoose.Types.ObjectId();
    const visitId = new mongoose.Types.ObjectId();
    const inquiryId = new mongoose.Types.ObjectId();

    const origAggregate = SiteVisit.aggregate;
    const origStartSession = mongoose.startSession;
    const origVisitFindById = SiteVisit.findById;
    const origVisitFindOne = SiteVisit.findOne;
    const origPropFindById = Property.findById;
    const origUserFindOne = User.findOne;
    const origNotifCreate = Notification.create;
    const origNotifyAfterCommit = transientNotifications.notifyAfterCommit;

    let unlockedOnDoc = false;
    const visitState = {
      _id: visitId,
      propertyId,
      buyerId,
      ownerId,
      staffId: visitAdvisorId,
      scheduledDate: "2026-12-12",
      slotStart: "10:00",
      slotEnd: "12:00",
      slotLabel: "10:00 AM - 12:00 PM IST",
      status: "confirmed",
      checkInCode: "7419",
      staffCheckIn: undefined,
      verificationReport: undefined,
      history: [],
      async save() {
        unlockedOnDoc = Boolean(this.staffCheckIn?.codeVerified);
        return this;
      },
    };

    try {
      SiteVisit.aggregate = async () => [
        {
          _id: visitId,
          propertyId,
          buyerId,
          ownerId,
          staffId: visitAdvisorId,
          status: visitState.status,
          checkInCode: "7419",
          staffCheckIn: visitState.staffCheckIn,
          properties: [
            {
              _id: propertyId,
              title: "Boring Road Plot",
              ownerId,
              streetAddress: "Plot 12, Boring Road",
              location: {
                state: "Bihar",
                district: "Patna",
                block: "Sadar",
                lat: 25.612,
                lng: 85.115,
              },
              parcelPoints: [{ lat: 25.612, lng: 85.115 }],
            },
          ],
          buyers: [{ _id: buyerId, name: "Buyer Two" }],
          verifierList: [],
          staffList: [{ _id: visitAdvisorId, name: "Visit Advisor", role: "advisor" }],
        },
      ];

      // Before verifying 4-digit code: advisor sees district/state only, NOT exact lat/lng/parcelPoints
      const lockedView = await readSiteVisit(String(visitId), {
        id: String(visitAdvisorId),
        role: "advisor",
      });
      assert.equal(lockedView.locationUnlocked, false);
      assert.equal(lockedView.propertyId.location.lat, undefined);
      assert.equal(lockedView.propertyId.location.lng, undefined);
      assert.equal(lockedView.propertyId.location.district, "Patna");
      assert.deepEqual(lockedView.propertyId.parcelPoints, []);

      const wrapChain = (val) => ({
        session: () => wrapChain(val),
        sort: () => wrapChain(val),
        select: () => wrapChain(val),
        lean: () => Promise.resolve(val),
        then: (resolve, reject) => Promise.resolve(val).then(resolve, reject),
      });

      mongoose.startSession = async () => ({
        async withTransaction(fn) {
          await fn(this);
        },
        async endSession() {},
      });
      SiteVisit.findById = () => wrapChain(visitState);
      SiteVisit.findOne = (q) =>
        wrapChain(q?.inquiryId && String(q.inquiryId) === String(inquiryId) ? { staffId: visitAdvisorId } : null);
      Property.findById = () =>
        wrapChain({
          _id: propertyId,
          title: "Boring Road Plot",
          location: { lat: 25.612, lng: 85.115 },
          parcelPoints: [{ lat: 25.612, lng: 85.115 }],
        });
      Notification.create = async (docs) => docs;
      transientNotifications.notifyAfterCommit = async (transact, action) =>
        transact((s) => action(s, () => {}));
      Notification.create = async (docs) => docs;

      // Advisor cannot complete/close visit before entering buyer's 4-digit code
      await assert.rejects(
        () =>
          completeSiteVisit(
            String(visitId),
            { id: String(visitAdvisorId), role: "advisor" },
            { outcome: "location_matched" }
          ),
        (err) => err instanceof SiteVisitError && err.status === 409
      );

      // Verify 4-digit code unlocks exact coordinates and transitions status to checked_in
      const verified = await verifySiteVisitCode(
        String(visitId),
        { id: String(visitAdvisorId), role: "advisor" },
        { code: "7419" }
      );
      assert.equal(unlockedOnDoc, true);
      assert.equal(verified.status, "checked_in");
      assert.equal(verified.staffCheckIn.codeVerified, true);
      assert.equal(verified.history.some((h) => h.action === "buyer_code_verified"), true);

      // After verifying code: readSiteVisit returns full lat/lng/parcelPoints for map & Open in Map
      const unlockedView = await readSiteVisit(String(visitId), {
        id: String(visitAdvisorId),
        role: "advisor",
      });
      assert.equal(unlockedView.locationUnlocked, true);
      assert.equal(unlockedView.propertyId.location.lat, 25.612);
      assert.equal(unlockedView.propertyId.location.lng, 85.115);
      assert.equal(unlockedView.propertyId.parcelPoints.length, 1);

      // Advisor can now close the visit
      const closed = await completeSiteVisit(
        String(visitId),
        { id: String(visitAdvisorId), role: "advisor" },
        { outcome: "location_matched", notes: "Guided buyer on plot" }
      );
      assert.equal(closed.status, "completed");

      // Inquiry chat assigned to the site visit advisor stays with visitAdvisorId (not propertyAdvisorId)
      User.findOne = (q) =>
        wrapChain(
          String(q?._id) === String(visitAdvisorId)
            ? { _id: visitAdvisorId, role: "advisor", name: "Visit Advisor" }
            : { _id: propertyAdvisorId, role: "advisor", name: "Property Advisor" }
        );
      const chatStaff = await resolveConversationStaff(
        { _id: propertyId, assignedAdvisorId: propertyAdvisorId },
        inquiryId
      );
      assert.equal(String(chatStaff._id), String(visitAdvisorId));
    } finally {
      SiteVisit.aggregate = origAggregate;
      mongoose.startSession = origStartSession;
      SiteVisit.findById = origVisitFindById;
      SiteVisit.findOne = origVisitFindOne;
      Property.findById = origPropFindById;
      User.findOne = origUserFindOne;
      Notification.create = origNotifCreate;
      transientNotifications.notifyAfterCommit = origNotifyAfterCommit;
    }
  });

  test("maskPropertyLocationsForAdvisor hides lat, lng, parcelPoints, and streetAddress until advisor verifies Site Visit 4-digit code", async () => {
    const unlockedPropId = new mongoose.Types.ObjectId();
    const lockedPropId = new mongoose.Types.ObjectId();
    const advisorId = new mongoose.Types.ObjectId();
    const buyerId = new mongoose.Types.ObjectId();

    const origVisitFind = SiteVisit.find;
    try {
      SiteVisit.find = () => ({
        distinct: async () => [unlockedPropId],
      });

      const sampleProps = [
        {
          _id: unlockedPropId,
          title: "Unlocked Patna House",
          streetAddress: "14 Boring Road",
          location: { state: "Bihar", district: "Patna", block: "Sadar", lat: 25.61, lng: 85.12 },
          parcelPoints: [{ lat: 25.61, lng: 85.12 }],
        },
        {
          _id: lockedPropId,
          title: "Locked Danapur Plot",
          streetAddress: "99 Canal Road",
          location: { state: "Bihar", district: "Patna", block: "Danapur", lat: 25.63, lng: 85.04 },
          parcelPoints: [{ lat: 25.63, lng: 85.04 }],
        },
      ];

      // Advisor only sees coordinates & parcelPoints for the unlocked property
      const advisorView = await maskPropertyLocationsForAdvisor(sampleProps, {
        id: String(advisorId),
        role: "advisor",
      });
      assert.equal(advisorView[0].locationUnlocked, true);
      assert.equal(advisorView[0].location.lat, 25.61);
      assert.equal(advisorView[0].location.lng, 85.12);
      assert.equal(advisorView[0].parcelPoints.length, 1);

      assert.equal(advisorView[1].locationUnlocked, false);
      assert.equal(advisorView[1].location.lat, undefined);
      assert.equal(advisorView[1].location.lng, undefined);
      assert.equal(advisorView[1].location.district, "Patna");
      assert.deepEqual(advisorView[1].parcelPoints, []);
      assert.equal(advisorView[1].streetAddress, undefined);

      // Buyers and non-advisor roles retain full location details
      const buyerView = await maskPropertyLocationsForAdvisor(sampleProps, {
        id: String(buyerId),
        role: "user",
      });
      assert.equal(buyerView[1].location.lat, 25.63);
      assert.equal(buyerView[1].parcelPoints.length, 1);
    } finally {
      SiteVisit.find = origVisitFind;
    }
  });

  test("verifySiteVisitCode locks out after 5 consecutive wrong attempts and resetSiteVisitCode clears lockout for Admin/Verifier", async () => {
    const propertyId = new mongoose.Types.ObjectId();
    const buyerId = new mongoose.Types.ObjectId();
    const advisorId = new mongoose.Types.ObjectId();
    const adminId = new mongoose.Types.ObjectId();
    const visitId = new mongoose.Types.ObjectId();

    const origStartSession = mongoose.startSession;
    const origVisitFindById = SiteVisit.findById;
    const origPropFindById = Property.findById;
    const origNotifCreate = Notification.create;
    const origNotifyAfterCommit = transientNotifications.notifyAfterCommit;

    const visitState = {
      _id: visitId,
      propertyId,
      buyerId,
      staffId: advisorId,
      scheduledDate: "2026-12-12",
      slotLabel: "10:00 AM - 12:00 PM IST",
      status: "confirmed",
      checkInCode: "6294",
      staffCheckIn: undefined,
      history: [],
      async save() {
        return this;
      },
    };

    const wrapChain = (val) => ({
      session: () => wrapChain(val),
      then: (resolve, reject) => Promise.resolve(val).then(resolve, reject),
    });

    try {
      mongoose.startSession = async () => ({
        async withTransaction(fn) {
          await fn(this);
        },
        async endSession() {},
      });
      SiteVisit.findById = () => wrapChain(visitState);
      Property.findById = () => wrapChain({ _id: propertyId, title: "Patna Plot", location: { lat: 25.6, lng: 85.1 } });
      Notification.create = async (docs) => docs;
      transientNotifications.notifyAfterCommit = async (transact, action) =>
        transact((s) => action(s, () => {}));

      assert.equal(MAX_FAILED_CODE_ATTEMPTS, 5);

      // Attempts 1-4 fail with 400; 5th failed attempt triggers 429 lockout
      for (let i = 1; i <= 4; i++) {
        await assert.rejects(
          () => verifySiteVisitCode(String(visitId), { id: String(advisorId), role: "advisor" }, { code: "0000" }),
          (err) => err instanceof SiteVisitError && err.status === 400
        );
        assert.equal(visitState.staffCheckIn.failedCodeAttempts, i);
        assert.equal(visitState.staffCheckIn.lockedAt, undefined);
      }

      await assert.rejects(
        () => verifySiteVisitCode(String(visitId), { id: String(advisorId), role: "advisor" }, { code: "0000" }),
        (err) => err instanceof SiteVisitError && err.status === 429 && err.code === "CODE_LOCKED"
      );
      assert.equal(visitState.staffCheckIn.failedCodeAttempts, 5);
      assert.ok(visitState.staffCheckIn.lockedAt);

      // Even the correct 4-digit code must be blocked with 429 while locked
      await assert.rejects(
        () => verifySiteVisitCode(String(visitId), { id: String(advisorId), role: "advisor" }, { code: "6294" }),
        (err) => err instanceof SiteVisitError && err.status === 429 && err.code === "CODE_LOCKED"
      );

      // Advisor cannot reset lockout; only Verifier/Admin can reset & issue a fresh code
      await assert.rejects(
        () => resetSiteVisitCode(String(visitId), { id: String(advisorId), role: "advisor" }),
        (err) => err instanceof SiteVisitError && err.status === 403
      );

      const reset = await resetSiteVisitCode(String(visitId), { id: String(adminId), role: "admin" });
      assert.equal(reset.staffCheckIn.failedCodeAttempts, 0);
      assert.equal(reset.staffCheckIn.lockedAt, undefined);
      assert.match(reset.checkInCode, /^\d{4}$/);

      // Advisor can now verify with the newly issued code
      const verified = await verifySiteVisitCode(
        String(visitId),
        { id: String(advisorId), role: "advisor" },
        { code: reset.checkInCode }
      );
      assert.equal(verified.staffCheckIn.codeVerified, true);
    } finally {
      mongoose.startSession = origStartSession;
      SiteVisit.findById = origVisitFindById;
      Property.findById = origPropFindById;
      Notification.create = origNotifCreate;
      transientNotifications.notifyAfterCommit = origNotifyAfterCommit;
    }
  });

  test("unassigned advisor gets 403 on readSiteVisit (even if assignedAdvisorId on property), verifySiteVisitCode, and completeSiteVisit", async () => {
    const propertyId = new mongoose.Types.ObjectId();
    const buyerId = new mongoose.Types.ObjectId();
    const ownerId = new mongoose.Types.ObjectId();
    const assignedAdvisorId = new mongoose.Types.ObjectId();
    const otherAdvisorId = new mongoose.Types.ObjectId();
    const visitId = new mongoose.Types.ObjectId();

    const origAggregate = SiteVisit.aggregate;
    const origVisitFindById = SiteVisit.findById;
    const origPropFindById = Property.findById;

    const wrapChain = (val) => ({
      session: () => wrapChain(val),
      then: (resolve, reject) => Promise.resolve(val).then(resolve, reject),
    });

    try {
      SiteVisit.aggregate = async () => [
        {
          _id: visitId,
          propertyId,
          buyerId,
          ownerId,
          staffId: assignedAdvisorId,
          status: "confirmed",
          checkInCode: "1122",
          properties: [
            {
              _id: propertyId,
              title: "Danapur Villa",
              ownerId,
              assignedAdvisorId: otherAdvisorId, // Property-level advisor is NOT visit-assigned advisor
            },
          ],
          buyers: [{ _id: buyerId, name: "Buyer" }],
          verifierList: [],
          staffList: [{ _id: assignedAdvisorId, name: "Visit Advisor", role: "advisor" }],
        },
      ];
      SiteVisit.findById = () =>
        wrapChain({
          _id: visitId,
          propertyId,
          buyerId,
          ownerId,
          staffId: assignedAdvisorId,
          status: "confirmed",
          checkInCode: "1122",
          staffCheckIn: { codeVerified: true },
        });
      Property.findById = () => wrapChain({ _id: propertyId, title: "Danapur Villa" });

      const otherAdvisor = { id: String(otherAdvisorId), role: "advisor" };
      await assert.rejects(
        () => readSiteVisit(String(visitId), otherAdvisor),
        (err) => err instanceof SiteVisitError && err.status === 403
      );
      await assert.rejects(
        () => verifySiteVisitCode(String(visitId), otherAdvisor, { code: "1122" }),
        (err) => err instanceof SiteVisitError && err.status === 403
      );
      await assert.rejects(
        () => completeSiteVisit(String(visitId), otherAdvisor, { outcome: "location_matched" }),
        (err) => err instanceof SiteVisitError && err.status === 403
      );
    } finally {
      SiteVisit.aggregate = origAggregate;
      SiteVisit.findById = origVisitFindById;
      Property.findById = origPropFindById;
    }
  });

  test("reassigning confirmed visit transfers chat access to new advisor and blocks previous advisor; cancel and no_show work without 4-digit code", async (t) => {
    t.mock.method(AssignmentCursor, "updateOne", async (_filter, _update, options) => {
      assert.ok(options.session);
      return { acknowledged: true };
    });
    const propertyId = new mongoose.Types.ObjectId();
    const buyerId = new mongoose.Types.ObjectId();
    const ownerId = new mongoose.Types.ObjectId();
    const advisorA = new mongoose.Types.ObjectId();
    const advisorB = new mongoose.Types.ObjectId();
    const verifierId = new mongoose.Types.ObjectId();
    const visitId = new mongoose.Types.ObjectId();
    const inquiryId = new mongoose.Types.ObjectId();

    const origStartSession = mongoose.startSession;
    const origAggregate = SiteVisit.aggregate;
    const origInqAggregate = Inquiry.aggregate;
    const origVisitFindById = SiteVisit.findById;
    const origVisitFindOne = SiteVisit.findOne;
    const origVisitFindOneAndUpdate = SiteVisit.findOneAndUpdate;
    const origPropFindById = Property.findById;
    const origUserFindOne = User.findOne;
    const origInqFindById = Inquiry.findById;
    const origInqUpdateOne = Inquiry.updateOne;
    const origNotifCreate = Notification.create;
    const origNotifyAfterCommit = transientNotifications.notifyAfterCommit;

    const visitState = {
      _id: visitId,
      propertyId,
      buyerId,
      ownerId,
      staffId: advisorA,
      inquiryId,
      scheduledDate: "2026-12-15",
      slotStart: "12:00",
      slotEnd: "14:00",
      slotLabel: "12:00 PM - 02:00 PM IST",
      visitorsCount: 1,
      checkInCode: "8844",
      status: "checked_in",
      staffCheckIn: { codeVerified: true, lat: 25.6, lng: 85.1 },
      history: [],
      async save() {
        return this;
      },
    };
    const inquiryState = {
      _id: inquiryId,
      propertyId,
      buyerId,
      staffId: advisorA,
      status: "pending",
    };

    const wrapChain = (val) => ({
      session: () => wrapChain(val),
      sort: () => wrapChain(val),
      select: () => wrapChain(val),
      lean: () => Promise.resolve(val),
      then: (resolve, reject) => Promise.resolve(val).then(resolve, reject),
    });

    try {
      mongoose.startSession = async () => ({
        async withTransaction(fn) {
          await fn(this);
        },
        async endSession() {},
      });
      SiteVisit.findById = () => wrapChain(visitState);
      SiteVisit.findOne = (q) =>
        wrapChain(
          q?.inquiryId && !q?._id
            ? { staffId: visitState.staffId, status: visitState.status }
            : null
        );
      SiteVisit.findOneAndUpdate = (filter, update) => {
        if (filter.staffId && String(filter.staffId) !== String(visitState.staffId)) {
          return wrapChain(null);
        }
        if (update?.$set) {
          for (const [k, v] of Object.entries(update.$set)) {
            if (k.startsWith("staffCheckIn.")) {
              const subKey = k.slice("staffCheckIn.".length);
              visitState.staffCheckIn = { ...(visitState.staffCheckIn || {}), [subKey]: v };
            } else {
              visitState[k] = v;
            }
          }
        }
        if (update?.$push?.history) visitState.history.push(update.$push.history);
        return wrapChain(visitState);
      };
      Property.findById = () =>
        wrapChain({ _id: propertyId, title: "Kankarbagh Flat", assignedAdvisorId: advisorA });
      User.findOne = (q) =>
        wrapChain(
          String(q?._id) === String(advisorB)
            ? { _id: advisorB, role: "advisor", name: "Advisor B", advisorCode: "ADV-B" }
            : { _id: advisorA, role: "advisor", name: "Advisor A", advisorCode: "ADV-A" }
        );
      Inquiry.findById = () => wrapChain(inquiryState);
      Inquiry.updateOne = async (_f, u) => {
        if (u?.$set?.staffId) inquiryState.staffId = u.$set.staffId;
        return { matchedCount: 1, modifiedCount: 1 };
      };
      Inquiry.aggregate = async () => [
        {
          _id: inquiryId,
          buyerId,
          staffId: inquiryState.staffId,
          propertyId,
          status: inquiryState.status,
          properties: [{ status: "verified", assignedAdvisorId: advisorA }],
        },
      ];
      SiteVisit.aggregate = async () => [
        {
          ...visitState,
          properties: [{ _id: propertyId, title: "Kankarbagh Flat", ownerId, assignedAdvisorId: advisorA }],
          buyers: [{ _id: buyerId, name: "Buyer" }],
          verifierList: [],
          staffList: [{ _id: visitState.staffId, name: "Advisor B", role: "advisor" }],
        },
      ];
      Notification.create = async (docs) => docs;
      const queuedAlerts = [];
      transientNotifications.notifyAfterCommit = async (transact, action) =>
        transact((s) => action(s, (alerts) => queuedAlerts.push(...alerts)));

      const coordinator = { id: String(verifierId), role: "verifier" };
      await assert.rejects(
        () => reassignSiteVisitAdvisor(String(visitId), coordinator, String(advisorB), String(advisorB)),
        error => error.status === 409
      );
      assert.equal(queuedAlerts.length, 0);
      assert.equal(String(inquiryState.staffId), String(advisorA));
      const findVisit = SiteVisit.findOne;
      SiteVisit.findOne = () => wrapChain({ _id: new mongoose.Types.ObjectId() });
      await assert.rejects(
        () => reassignSiteVisitAdvisor(String(visitId), coordinator, String(advisorB), String(advisorA)),
        error => error.status === 409 && /already booked/.test(error.message)
      );
      SiteVisit.findOne = findVisit;
      assert.equal(visitState.checkInCode, "8844");
      assert.equal(visitState.history.length, 0);
      assert.equal(queuedAlerts.length, 0);
      visitState.staffNote = "old note";
      visitState.staffCheckIn.accuracyMeters = 5;
      // Reassign confirmed/checked_in visit from Advisor A to Advisor B
      const reassigned = await reassignSiteVisitAdvisor(
        String(visitId),
        { id: String(verifierId), role: "verifier" },
        String(advisorB),
        String(advisorA)
      );
      assert.equal(String(reassigned.staffId), String(advisorB));
      assert.equal(reassigned.status, "confirmed");
      assert.deepEqual(queuedAlerts.map(alert => String(alert.recipient)).sort(), [String(advisorB), String(buyerId)].sort());
      assert.ok(queuedAlerts.every(alert => !alert.body.includes(visitState.checkInCode)));
      assert.deepEqual(reassigned.staffCheckIn, {codeVerified:false, failedCodeAttempts:0});
      assert.equal(reassigned.staffNote, "");
      assert.notEqual(reassigned.checkInCode, "8844");
      assert.match(reassigned.checkInCode, /^[0-9]{4}$/);
      assert.equal(reassigned.history.at(-1).action, "advisor_reassigned");
      await reassignSiteVisitAdvisor(String(visitId), coordinator, String(advisorB), String(advisorB));
      assert.equal(queuedAlerts.length, 2);
      assert.equal(reassigned.history.length, 1);
      assert.equal(String(inquiryState.staffId), String(advisorB));

      // Chat resolution & inquiry guard: Advisor B allowed, Advisor A immediately blocked (403)
      const resolvedStaff = await resolveConversationStaff({ _id: propertyId, assignedAdvisorId: advisorA }, inquiryId);
      assert.equal(String(resolvedStaff._id), String(advisorB));

      await inquiryAssignment(String(inquiryId), String(advisorB));
      await assert.rejects(
        () => inquiryAssignment(String(inquiryId), String(advisorA)),
        (err) => err instanceof OfferError && err.status === 403
      );
      await assert.rejects(
        () => readSiteVisit(String(visitId), { id: String(advisorA), role: "advisor" }),
        (err) => err instanceof SiteVisitError && err.status === 403
      );

      // Buyer cannot mark no_show (403); Advisor B can mark no_show without entering 4-digit code
      await assert.rejects(
        () => cancelSiteVisit(String(visitId), { id: String(buyerId), role: "user" }, { noShow: true, reason: "Test" }),
        (err) => err instanceof SiteVisitError && err.status === 403
      );

      const expectBlocked = () => assert.rejects(
        () => cancelSiteVisit(String(visitId), coordinator, { noShow: true, reason: "Absent" }),
        (err) => err instanceof SiteVisitError && err.status === 409
      );
      visitState.slotEndUtc = new Date(Date.now()+60000);
      await expectBlocked();
      visitState.slotEndUtc = new Date(Date.now()-60000);
      visitState.buyerCheckIn = { checkedInAt: new Date() };
      await expectBlocked();
      visitState.buyerCheckIn = undefined;
      visitState.staffCheckIn = { codeVerified: true };
      await expectBlocked();
      visitState.staffCheckIn = { codeVerified: false };
      const noShowVisit = await cancelSiteVisit(
        String(visitId),
        { id: String(advisorB), role: "advisor" },
        { noShow: true, reason: "Buyer did not show up at gate" }
      );
      assert.equal(noShowVisit.status, "no_show");
      assert.equal(noShowVisit.cancelReason, "Buyer did not show up at gate");
    } finally {
      mongoose.startSession = origStartSession;
      SiteVisit.aggregate = origAggregate;
      Inquiry.aggregate = origInqAggregate;
      SiteVisit.findById = origVisitFindById;
      SiteVisit.findOne = origVisitFindOne;
      SiteVisit.findOneAndUpdate = origVisitFindOneAndUpdate;
      Property.findById = origPropFindById;
      User.findOne = origUserFindOne;
      Inquiry.findById = origInqFindById;
      Inquiry.updateOne = origInqUpdateOne;
      Notification.create = origNotifCreate;
      transientNotifications.notifyAfterCommit = origNotifyAfterCommit;
    }
  });

  test("findReusableConversation reuses open buyer-advisor chat across properties while skipping sold/closed deals", async () => {
    const buyerId = new mongoose.Types.ObjectId();
    const advisorId = new mongoose.Types.ObjectId();
    const closedInqId = new mongoose.Types.ObjectId();
    const openInqId = new mongoose.Types.ObjectId();

    const origInqFind = Inquiry.find;
    const wrapChain = (val) => {
      const chain = {
        sort: () => chain,
        populate: () => chain,
        session: () => Promise.resolve(val),
        then: (resolve, reject) => Promise.resolve(val).then(resolve, reject),
      };
      return chain;
    };

    try {
      Inquiry.find = () =>
        wrapChain([
          {
            _id: closedInqId,
            buyerId,
            staffId: advisorId,
            propertyId: { status: "sold" },
            dealId: { status: "completed" },
          },
          {
            _id: openInqId,
            buyerId,
            staffId: advisorId,
            propertyId: { status: "verified" },
            dealId: undefined,
          },
        ]);

      const reused = await findReusableConversation(buyerId, advisorId);
      assert.ok(reused);
      assert.equal(String(reused._id), String(openInqId));

      Inquiry.find = () =>
        wrapChain([
          {
            _id: closedInqId,
            buyerId,
            staffId: advisorId,
            propertyId: { status: "sold" },
            dealId: { status: "completed" },
          },
        ]);
      const noneOpen = await findReusableConversation(buyerId, advisorId);
      assert.equal(noneOpen, null);
    } finally {
      Inquiry.find = origInqFind;
    }
  });
});
