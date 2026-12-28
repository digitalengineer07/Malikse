import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { SiteVisit } from "../../src/types/siteVisit.types";
import { computeVisitBucketCounts } from "./siteVisitsQueueUtils";
import VisitCard from "./VisitCard";
import VisitRow from "./VisitRow";
import VisitStatusTiles from "./VisitStatusTiles";
import VisitsToolbar from "./VisitsToolbar";
import VisitTable from "./VisitTable";

vi.mock("@/web/icons", () => ({
  MaterialIcons: ({ name }: { name: string }) => React.createElement("span", { "data-icon": name }),
}));

vi.mock("../PropertyImage", () => ({
  default: ({ source }: { source: { uri: string } }) =>
    React.createElement("img", { src: source.uri, alt: "" }),
}));

const tx = (en: string) => en;

const sampleVisit: SiteVisit = {
  _id: "visit-1",
  propertyId: {
    _id: "prop-1",
    title: "House In Patna #043",
    type: "house",
    price: 7_500_000,
    location: { district: "Patna", state: "Bihar" },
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
  visitorsCount: 1,
  checkInCode: "4829",
  history: [],
  createdAt: "2026-12-10T06:00:00.000Z",
  updatedAt: "2026-12-10T06:00:00.000Z",
};

describe("Site Visits Queue components", () => {
  it("renders clean VisitStatusTiles without bottom color bars and hides zero-count buckets", () => {
    const counts = computeVisitBucketCounts([sampleVisit, { ...sampleVisit, _id: "v2", status: "completed" }]);
    const html = renderToStaticMarkup(
      React.createElement(VisitStatusTiles, {
        counts,
        selectedBucket: "pending",
        onSelectBucket: () => {},
        tx,
      }),
    );
    expect(html).toContain('role="tablist"');
    expect(html).toContain('aria-selected="true"');
    expect(html).toContain("All visits");
    expect(html).toContain("Pending");
    expect(html).toContain("Verified");
    expect(html).not.toContain("Upcoming");
    expect(html).not.toContain("aq-tile-bar");
  });

  it("renders VisitsToolbar with search, sort, type chips, and 3-way layout switcher", () => {
    const html = renderToStaticMarkup(
      React.createElement(VisitsToolbar, {
        search: "",
        onSearchChange: () => {},
        typeChips: [
          { key: "all", label: "All", count: 2 },
          { key: "house", label: "House", count: 1 },
        ],
        selectedType: "house",
        onSelectType: () => {},
        sort: "newest",
        onSortChange: () => {},
        layout: "cards",
        onLayoutChange: () => {},
        hasActiveFilters: true,
        onClearFilters: () => {},
        tx,
      }),
    );
    expect(html).toContain('placeholder="Search property, area, advisor or date…"');
    expect(html).toContain('aria-label="Cards layout"');
    expect(html).toContain('aria-label="List layout"');
    expect(html).toContain('aria-label="Table layout"');
    expect(html).toContain("Reset");
  });

  it("gates buyer meetup CODE strictly to the booking buyer across Card, List, and Table", () => {
    const buyerCard = renderToStaticMarkup(
      React.createElement(VisitCard, {
        visit: sampleVisit,
        currentUserId: "buyer-1",
        showBuyerName: false,
        onOpen: () => {},
        tx,
      }),
    );
    const advisorCard = renderToStaticMarkup(
      React.createElement(VisitCard, {
        visit: sampleVisit,
        currentUserId: "adv-1",
        showBuyerName: false,
        onOpen: () => {},
        tx,
      }),
    );
    const staffRow = renderToStaticMarkup(
      React.createElement(VisitRow, {
        visit: sampleVisit,
        currentUserId: "admin-1",
        showBuyerName: true,
        onOpen: () => {},
        tx,
      }),
    );
    const staffTable = renderToStaticMarkup(
      React.createElement(VisitTable, {
        items: [sampleVisit],
        currentUserId: "admin-1",
        showBuyerName: true,
        onOpen: () => {},
        tx,
      }),
    );

    expect(buyerCard).toContain("4829");
    expect(buyerCard).not.toContain("Rohan Sharma");
    expect(advisorCard).not.toContain("4829");
    expect(advisorCard).not.toContain("Rohan Sharma");
    expect(staffRow).toContain("Rohan Sharma");
    expect(staffRow).not.toContain("4829");
    expect(staffTable).toContain("Rohan Sharma");
    expect(staffTable).not.toContain("4829");
    expect(staffTable).toContain("House In Patna #043");
    expect(staffTable).toContain("ADV-450697");
    expect(staffTable).toContain("Manage Visit");
  });
});
