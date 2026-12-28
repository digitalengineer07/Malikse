import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import ChatCard from "./ChatCard";
import ChatRow from "./ChatRow";
import ChatStatusTiles from "./ChatStatusTiles";
import ChatsToolbar from "./ChatsToolbar";
import ChatTable from "./ChatTable";

vi.mock("@/web/icons", () => ({
  MaterialIcons: ({ name }: { name: string }) => React.createElement("span", { "data-icon": name }),
}));

const sampleRow = {
  _id: "inq-1",
  buyerId: { _id: "buyer-1", name: "Ankush" },
  staffId: { _id: "adv-1", name: "Test Advisor" },
  propertyId: {
    _id: "prop-1",
    title: "House in Patna #043",
    price: 7_500_000,
    status: "verified",
    location: { district: "Patna", state: "Bihar" },
  },
  dealId: { _id: "deal-1", status: "offered", offerAmount: 7_200_000 },
  status: "pending",
  message: "hello",
  messages: [{ text: "hello", createdAt: "2026-12-28T05:00:00.000Z" }],
  unread: true,
  unreadCount: 2,
  createdAt: "2026-12-27T05:00:00.000Z",
  updatedAt: "2026-12-28T05:00:00.000Z",
};

const nowMs = Date.parse("2026-12-28T06:00:00.000Z");

describe("Chats Inbox components", () => {
  it("renders clean ChatStatusTiles without colored bottom bars", () => {
    const html = renderToStaticMarkup(
      React.createElement(ChatStatusTiles, {
        tiles: [
          { id: "open", label: "Open chat", count: 1 },
          { id: "all", label: "All chats", count: 2 },
        ],
        selectedTab: "open",
        onSelectTab: () => {},
      }),
    );
    expect(html).toContain('role="tablist"');
    expect(html).toContain('aria-selected="true"');
    expect(html).toContain("Open chat");
    expect(html).not.toContain("aq-tile-bar");
  });

  it("renders ChatsToolbar with compact search, chips, sort, and layout switch", () => {
    const html = renderToStaticMarkup(
      React.createElement(ChatsToolbar, {
        search: "",
        onSearchChange: () => {},
        chips: [
          { key: "all", label: "All", count: 2 },
          { key: "offers", label: "Offers", count: 1 },
        ],
        selectedChip: "all",
        onSelectChip: () => {},
        sort: "activity",
        onSortChange: () => {},
        layout: "cards",
        onLayoutChange: () => {},
      }),
    );
    expect(html).toContain('placeholder="Search name, property or text…"');
    expect(html).toContain('aria-label="Cards layout"');
    expect(html).toContain('aria-label="List layout"');
    expect(html).toContain('aria-label="Table layout"');
    expect(html).toContain("Latest activity");
  });

  it("renders conversation details consistently across Card, List, and Table layouts", () => {
    const cardHtml = renderToStaticMarkup(
      React.createElement(ChatCard, { row: sampleRow, currentUserId: "adv-1", nowMs, onOpen: () => {} }),
    );
    const rowHtml = renderToStaticMarkup(
      React.createElement(ChatRow, { row: sampleRow, currentUserId: "adv-1", nowMs, onOpen: () => {} }),
    );
    const tableHtml = renderToStaticMarkup(
      React.createElement(ChatTable, { items: [sampleRow], currentUserId: "adv-1", nowMs, onOpen: () => {} }),
    );

    for (const html of [cardHtml, rowHtml, tableHtml]) {
      expect(html).toContain("Ankush");
      expect(html).toContain("Buyer");
      expect(html).toContain("House in Patna #043");
      expect(html).toContain("hello");
      expect(html).toContain("₹72,00,000");
      expect(html).toContain("2 new");
      expect(html).toContain("Open Chat");
    }
    expect(cardHtml).toContain("ch-vcard");
    expect(cardHtml).toContain("ch-status-dot-pill");
  });
});
