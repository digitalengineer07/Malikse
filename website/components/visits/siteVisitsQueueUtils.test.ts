import { describe, expect, it } from "vitest";
import type { SiteVisit } from "../../src/types/siteVisit.types";
import {
  computeVisitBucketCounts,
  filterAndSortVisits,
  getVisitHints,
  getVisitLocation,
  getVisitTypeChips,
  getVisibleVisitTiles,
} from "./siteVisitsQueueUtils";

const baseVisit: SiteVisit = {
  _id: "visit-1",
  propertyId: {
    _id: "prop-1",
    title: "House In Patna #043",
    type: "house",
    price: 7_500_000,
    location: { district: "Patna", state: "Bihar", pincode: "801503" },
  },
  buyerId: { _id: "buyer-1", name: "Rohan Sharma" },
  staffId: { _id: "adv-1", name: "Test Advisor II", advisorCode: "ADV-450697" },
  scheduledDate: "2026-12-12",
  slotStart: "12:00",
  slotEnd: "14:00",
  slotLabel: "12:00 PM - 02:00 PM IST",
  slotStartUtc: "2026-12-12T06:30:00.000Z",
  slotEndUtc: "2026-12-12T08:30:00.000Z",
  status: "requested",
  visitorsCount: 2,
  checkInCode: "4829",
  history: [],
  createdAt: "2026-12-10T06:00:00.000Z",
  updatedAt: "2026-12-10T06:00:00.000Z",
};

const completedVisit: SiteVisit = {
  ...baseVisit,
  _id: "visit-2",
  propertyId: {
    _id: "prop-2",
    title: "DN CITY",
    type: "land",
    price: 4_200_000,
    location: { district: "Gaya", state: "Bihar" },
  },
  scheduledDate: "2026-12-11",
  slotStartUtc: "2026-12-11T06:30:00.000Z",
  slotEndUtc: "2026-12-11T08:30:00.000Z",
  status: "completed",
  checkInCode: undefined,
  createdAt: "2026-12-09T06:00:00.000Z",
  updatedAt: "2026-12-11T09:00:00.000Z",
};

describe("siteVisitsQueueUtils", () => {
  it("computes bucket counts and hides zero-count tiles except All visits and selected", () => {
    const counts = computeVisitBucketCounts([baseVisit, completedVisit]);
    expect(counts).toEqual({
      all: 2,
      pending: 1,
      upcoming: 0,
      checked_in: 0,
      completed: 1,
      closed: 0,
    });
    expect(getVisibleVisitTiles(counts, "all")).toEqual(["all", "pending", "completed"]);
    expect(getVisibleVisitTiles(counts, "closed")).toEqual(["all", "pending", "completed", "closed"]);
  });

  it("computes real-time property type chips with counts", () => {
    const chips = getVisitTypeChips([baseVisit, completedVisit], "all");
    expect(chips).toEqual([
      { key: "all", label: "All", count: 2 },
      { key: "land", label: "Land", count: 1 },
      { key: "house", label: "House", count: 1 },
    ]);
  });

  it("filters by bucket, type, and search without exposing checkInCode to search", () => {
    const byAdvisor = filterAndSortVisits([baseVisit, completedVisit], {
      bucket: "all",
      type: "all",
      search: "ADV-450697",
      sort: "newest",
    });
    expect(byAdvisor).toHaveLength(2);

    const byCode = filterAndSortVisits([baseVisit, completedVisit], {
      bucket: "all",
      type: "all",
      search: "4829",
      sort: "newest",
    });
    expect(byCode).toHaveLength(0);

    const byLandCompleted = filterAndSortVisits([baseVisit, completedVisit], {
      bucket: "completed",
      type: "land",
      search: "gaya",
      sort: "newest",
    });
    expect(byLandCompleted.map((v) => v._id)).toEqual(["visit-2"]);
  });

  it("sorts newest first, oldest first, price desc, and soonest upcoming first", () => {
    const futureVisit: SiteVisit = {
      ...baseVisit,
      _id: "visit-3",
      status: "confirmed",
      scheduledDate: "2026-12-30",
      slotStartUtc: "2026-12-30T06:30:00.000Z",
      slotEndUtc: "2026-12-30T08:30:00.000Z",
      createdAt: "2026-12-12T06:00:00.000Z",
    };
    const nowMs = Date.parse("2026-12-28T06:00:00.000Z");

    expect(
      filterAndSortVisits([completedVisit, baseVisit, futureVisit], {
        bucket: "all",
        type: "all",
        search: "",
        sort: "newest",
        nowMs,
      }).map((v) => v._id),
    ).toEqual(["visit-3", "visit-1", "visit-2"]);

    expect(
      filterAndSortVisits([futureVisit, completedVisit, baseVisit], {
        bucket: "all",
        type: "all",
        search: "",
        sort: "soonest",
        nowMs,
      }).map((v) => v._id),
    ).toEqual(["visit-3", "visit-1", "visit-2"]);

    expect(
      filterAndSortVisits([baseVisit, completedVisit], {
        bucket: "all",
        type: "all",
        search: "",
        sort: "oldest",
        nowMs,
      }).map((v) => v._id),
    ).toEqual(["visit-2", "visit-1"]);

    expect(
      filterAndSortVisits([completedVisit, baseVisit], {
        bucket: "all",
        type: "all",
        search: "",
        sort: "price_desc",
        nowMs,
      }).map((v) => v._id),
    ).toEqual(["visit-1", "visit-2"]);
  });

  it("handles masked advisor locations and contextual hint badges cleanly", () => {
    const masked: SiteVisit = {
      ...baseVisit,
      propertyId: {
        _id: "prop-m",
        title: "Plot",
        location: { district: "Patna", state: "Bihar" },
      },
      staffCheckIn: { lockedAt: "2026-12-12T07:00:00.000Z", codeVerified: false },
    };
    expect(getVisitLocation(masked)).toBe("Patna, Bihar");

    const hints = getVisitHints(masked, Date.parse("2026-12-28T06:00:00.000Z"));
    expect(hints.map((h) => h.label)).toEqual(["Code locked", "Slot ended"]);
  });
});
