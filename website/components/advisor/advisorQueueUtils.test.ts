import { describe, expect, it } from "vitest";
import type { Listing } from "../../src/services/workflowService";
import {
  buildDrawerChecklist,
  buildPaginationRange,
  CHECK_VALUES_CONFIG,
  computeStatusCounts,
  filterAndSortListings,
  formatArea,
  formatDateIN,
  formatINR,
  getAvailableTypeChips,
  getVisibleStatusTiles,
  getWaitingInfo,
  shouldCheckValues,
} from "./advisorQueueUtils";

function makeListing(overrides: Partial<Listing> = {}): Listing {
  return {
    _id: "507f1f77bcf86cd799439011",
    title: "Corner Residential Plot",
    type: "land",
    status: "pending",
    price: 4_800_000,
    totalArea: 3200,
    sellableArea: 3200,
    location: {
      state: "Bihar",
      district: "Patna",
      block: "Danapur",
      pincode: "801503",
      lat: 25.6,
      lng: 85.1,
    },
    createdAt: "2026-12-20T06:00:00.000Z",
    updatedAt: "2026-12-20T06:00:00.000Z",
    ...overrides,
  };
}

describe("advisorQueueUtils", () => {
  it("formats Indian currency, area, and dates", () => {
    expect(formatINR(120_000_000)).toBe("₹12,00,00,000");
    expect(formatINR(0)).toBe("Price on request");
    expect(formatArea(108_880)).toBe("1,08,880 sq ft");
    expect(formatArea(0)).toBe("Area N/A");
    expect(formatDateIN("2026-12-27T08:00:00.000Z")).toBe("27 Dec 2026");
  });

  it("computes waiting days only for pending items and marks amber at threshold", () => {
    const now = Date.parse("2026-12-28T10:00:00.000Z");
    const today = makeListing({ createdAt: "2026-12-28T04:00:00.000Z", updatedAt: "2026-12-28T04:00:00.000Z" });
    expect(getWaitingInfo(today, now)).toEqual({ days: 0, label: "Waiting since today", amber: false });

    const threeDays = makeListing({ createdAt: "2026-12-25T09:00:00.000Z", updatedAt: "2026-12-25T09:00:00.000Z" });
    expect(getWaitingInfo(threeDays, now)).toEqual({ days: 3, label: "Waiting 3 days", amber: false });

    const sevenDays = makeListing({
      createdAt: new Date(now - CHECK_VALUES_CONFIG.waitingAmberDays * 86_400_000).toISOString(),
      updatedAt: new Date(now - CHECK_VALUES_CONFIG.waitingAmberDays * 86_400_000).toISOString(),
    });
    expect(getWaitingInfo(sevenDays, now)?.amber).toBe(true);

    const verified = makeListing({ status: "verified" });
    expect(getWaitingInfo(verified, now)).toBeNull();
  });

  it("flags suspicious area and rate values via CHECK_VALUES_CONFIG", () => {
    expect(shouldCheckValues(makeListing({ price: 4_800_000, sellableArea: 3200, totalArea: 3200 }))).toBe(false);
    expect(shouldCheckValues(makeListing({ sellableArea: 49, totalArea: 49, price: 200_000 }))).toBe(true);
    expect(shouldCheckValues(makeListing({ sellableArea: 1000, totalArea: 1000, price: 40_000 }))).toBe(true); // ₹40/sq ft
    expect(shouldCheckValues(makeListing({ sellableArea: 100, totalArea: 100, price: 6_000_000 }))).toBe(true); // ₹60,000/sq ft
  });

  it("computes status counts across the entire queue", () => {
    const items = [
      makeListing({ _id: "1", status: "pending" }),
      makeListing({ _id: "2", status: "pending" }),
      makeListing({ _id: "3", status: "advisor_verified" }),
      makeListing({ _id: "4", status: "correction_required" }),
      makeListing({ _id: "5", status: "verified" }),
      makeListing({ _id: "6", status: "rejected" }),
      makeListing({ _id: "7", status: "sold" }),
    ];
    expect(computeStatusCounts(items)).toEqual({
      all: 7,
      pending: 2,
      advisor_verified: 1,
      correction_required: 1,
      verified: 1,
      rejected: 1,
      sold: 1,
    });

    const sparseCounts = computeStatusCounts([
      makeListing({ _id: "1", status: "pending" }),
      makeListing({ _id: "2", status: "verified" }),
      makeListing({ _id: "3", status: "sold" }),
    ]);
    expect(getVisibleStatusTiles(sparseCounts, "all")).toEqual(["all", "pending", "verified", "sold"]);
    expect(getVisibleStatusTiles(sparseCounts, "rejected")).toEqual(["all", "pending", "verified", "rejected", "sold"]);

    expect(getAvailableTypeChips([
      makeListing({ _id: "1", type: "land" }),
      makeListing({ _id: "2", type: "land" }),
      makeListing({ _id: "3", type: "office" }),
    ])).toEqual([
      { key: "all", label: "All", count: 3 },
      { key: "land", label: "Land", count: 2 },
      { key: "office", label: "Office", count: 1 },
    ]);
  });

  it("filters and sorts across status, type, search, and all 5 sort keys", () => {
    const a = makeListing({
      _id: "a",
      title: "Alpha Land",
      type: "land",
      status: "pending",
      price: 5_000_000,
      sellableArea: 3000,
      createdAt: "2026-12-20T00:00:00.000Z",
      updatedAt: "2026-12-20T00:00:00.000Z",
    });
    const b = makeListing({
      _id: "b",
      title: "Beta Flat",
      type: "flat",
      status: "verified",
      price: 2_000_000,
      sellableArea: 1200,
      location: { state: "Bihar", district: "Gaya", pincode: "824231", lat: 24.7, lng: 84.9 },
      createdAt: "2026-12-25T00:00:00.000Z",
      updatedAt: "2026-12-25T00:00:00.000Z",
    });
    const c = makeListing({
      _id: "c",
      title: "Gamma House",
      type: "house",
      status: "pending",
      price: 9_000_000,
      sellableArea: 5000,
      createdAt: "2026-12-10T00:00:00.000Z",
      updatedAt: "2026-12-10T00:00:00.000Z",
    });
    const all = [a, b, c];

    expect(filterAndSortListings(all, { status: "pending", type: "all", search: "", sort: "newest" }).map((x) => x._id)).toEqual(["a", "c"]);
    expect(filterAndSortListings(all, { status: "all", type: "flat", search: "824231", sort: "newest" }).map((x) => x._id)).toEqual(["b"]);
    expect(filterAndSortListings(all, { status: "all", type: "all", search: "", sort: "waiting_longest" }).map((x) => x._id)).toEqual(["c", "a", "b"]);
    expect(filterAndSortListings(all, { status: "all", type: "all", search: "", sort: "price_desc" }).map((x) => x._id)).toEqual(["c", "a", "b"]);
    expect(filterAndSortListings(all, { status: "all", type: "all", search: "", sort: "price_asc" }).map((x) => x._id)).toEqual(["b", "a", "c"]);
    expect(filterAndSortListings(all, { status: "all", type: "all", search: "", sort: "area_desc" }).map((x) => x._id)).toEqual(["c", "a", "b"]);
  });

  it("builds compact pagination ranges with ellipsis", () => {
    expect(buildPaginationRange(1, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(buildPaginationRange(1, 20)).toEqual([1, 2, "ellipsis", 20]);
    expect(buildPaginationRange(10, 20)).toEqual([1, "ellipsis", 9, 10, 11, "ellipsis", 20]);
    expect(buildPaginationRange(20, 20)).toEqual([1, "ellipsis", 19, 20]);
  });

  it("derives truthful 4-item checklist states for ReviewDrawer", () => {
    const pendingNoPhoto = makeListing({ status: "pending", disclosures: { hasLoan: true, hasDispute: false, possessionStatus: "With Owner" } });
    const list1 = buildDrawerChecklist(pendingNoPhoto);
    expect(list1).toHaveLength(4);
    expect(list1[0]).toEqual({ label: "Owner documents screened", state: "pending" });
    expect(list1[2]).toEqual({ label: "Photos match the property", state: "warn" });
    expect(list1[3]).toEqual({ label: "Loan and dispute disclosures noted", state: "warn" });

    const verified = makeListing({
      status: "verified",
      media: { photos: ["https://cdn.example/a.jpg"], videos: [] },
      badges: { identityVerified: true, documentsChecked: true, siteVisited: true, lawyerReviewed: true, fullyVerified: true },
    });
    expect(buildDrawerChecklist(verified).every((item) => item.state === "done")).toBe(true);
  });
});
