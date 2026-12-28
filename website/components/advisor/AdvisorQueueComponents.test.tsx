import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Listing } from "../../src/services/workflowService";
import { computeStatusCounts, filterAndSortListings } from "./advisorQueueUtils";
import PropertyCard from "./PropertyCard";
import PropertyRow from "./PropertyRow";
import PropertyTable from "./PropertyTable";
import QueueToolbar from "./QueueToolbar";
import ReviewDrawer from "./ReviewDrawer";
import StatusTiles from "./StatusTiles";

vi.mock("@/web/icons", () => ({
  MaterialIcons: ({ name }: { name: string }) => React.createElement("span", { "data-icon": name }),
}));

vi.mock("../PropertyImage", () => ({
  default: ({ source }: { source: { uri: string } }) =>
    React.createElement("img", { src: source.uri, alt: "" }),
}));

const sample: Listing = {
  _id: "prop-1",
  title: "Bodh Gaya Corner Plot",
  type: "land",
  status: "pending",
  price: 4_800_000,
  totalArea: 3200,
  sellableArea: 3200,
  location: {
    state: "Bihar",
    district: "Gaya",
    block: "Bodh Gaya",
    pincode: "824231",
    lat: 24.7,
    lng: 84.9,
  },
  createdAt: "2026-12-18T06:00:00.000Z",
  updatedAt: "2026-12-18T06:00:00.000Z",
};

const nowMs = Date.parse("2026-12-28T06:00:00.000Z");

describe("Advisor Queue components", () => {
  it("renders only useful non-zero StatusTiles plus All properties and selected status", () => {
    const counts = computeStatusCounts([sample, { ...sample, _id: "prop-2", status: "verified" }]);
    const html = renderToStaticMarkup(
      React.createElement(StatusTiles, {
        counts,
        selectedStatus: "pending",
        onSelectStatus: () => {},
      }),
    );
    expect(html).toContain('role="tablist"');
    expect(html).toContain('aria-selected="true"');
    expect(html).toContain("Pending Advisor");
    expect(html).toContain("Verified");
    expect(html).toContain("All properties");
    expect(html).not.toContain("Correction Needed");
    expect(html).not.toContain("Rejected");
    expect(html).not.toContain("aq-tile-bar");
    expect(html).toContain(">2<");
  });

  it("renders QueueToolbar with search input, type chips, sort select, and 3-way layout switch", () => {
    const html = renderToStaticMarkup(
      React.createElement(QueueToolbar, {
        search: "Gaya",
        onSearchChange: () => {},
        typeChips: [
          { key: "all", label: "All" },
          { key: "land", label: "Land" },
          { key: "flat", label: "Flat" },
          { key: "house", label: "House" },
          { key: "shop", label: "Shop" },
        ],
        selectedType: "land",
        onSelectType: () => {},
        sort: "waiting_longest",
        onSortChange: () => {},
        layout: "table",
        onLayoutChange: () => {},
      }),
    );
    expect(html).toContain('placeholder="Search title, area, status or PIN…"');
    expect(html).toContain('aria-label="Cards layout"');
    expect(html).toContain('aria-label="List layout"');
    expect(html).toContain('aria-label="Table layout"');
    expect(html).toContain("Waiting longest");
  });

  it("renders matching data and flags across Card, List, and Table layouts", () => {
    const anomaly: Listing = { ...sample, _id: "prop-bad", sellableArea: 40, totalArea: 40, price: 200_000 };
    const filtered = filterAndSortListings([anomaly], { status: "pending", type: "land", search: "Bodh", sort: "newest" });
    expect(filtered).toHaveLength(1);

    const cardHtml = renderToStaticMarkup(
      React.createElement(PropertyCard, { item: anomaly, nowMs, onOpen: () => {} }),
    );
    const rowHtml = renderToStaticMarkup(
      React.createElement(PropertyRow, { item: anomaly, nowMs, onOpen: () => {} }),
    );
    const tableHtml = renderToStaticMarkup(
      React.createElement(PropertyTable, { items: filtered, nowMs, onOpen: () => {} }),
    );

    for (const html of [cardHtml, rowHtml, tableHtml]) {
      expect(html).toContain("Bodh Gaya Corner Plot");
      expect(html).toContain("₹2,00,000");
      expect(html).toContain("40 sq ft");
      expect(html).toContain("Pending Advisor");
      expect(html).toContain("Waiting 10 days");
      expect(html).toContain("Check values");
      expect(html).toContain("No photo");
      expect(html).toContain("Open Review");
    }
  });

  it("renders ReviewDrawer with details, 4-item checklist, privacy note, and Start review button", () => {
    const html = renderToStaticMarkup(
      React.createElement(ReviewDrawer, {
        item: sample,
        nowMs,
        onClose: () => {},
        onStartReview: () => {},
      }),
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain("₹48,00,000");
    expect(html).toContain("₹1,500/sq ft");
    expect(html).toContain("Owner documents screened");
    expect(html).toContain("Location and GPS pin checked");
    expect(html).toContain("Photos match the property");
    expect(html).toContain("Loan and dispute disclosures noted");
    expect(html).toContain("Start review");
    expect(html).toContain("Close");
  });
});
