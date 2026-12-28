import { describe, expect, it } from "vitest";
import {
  computeChatTabCounts,
  consolidateConversations,
  filterAndSortChats,
  getChatFilterChips,
  getChatOfferOrPrice,
  getChatStatusMeta,
  getVisibleChatTiles,
} from "./chatsQueueUtils";

const openChat = {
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
  status: "pending",
  message: "hello",
  messages: [{ text: "hello", createdAt: "2026-12-28T05:00:00.000Z" }],
  unread: true,
  unreadCount: 2,
  createdAt: "2026-12-27T05:00:00.000Z",
  updatedAt: "2026-12-28T05:00:00.000Z",
};

const soldChat = {
  _id: "inq-2",
  buyerId: { _id: "buyer-2", name: "Priya" },
  staffId: { _id: "adv-1", name: "Test Advisor" },
  propertyId: { _id: "prop-2", title: "Plot in Gaya", price: 3_200_000, status: "sold" },
  dealId: { _id: "deal-2", status: "completed", offerAmount: 3_000_000 },
  status: "accepted",
  message: "Deal confirmed",
  messages: [{ text: "Thanks!", createdAt: "2026-12-26T05:00:00.000Z" }],
  unread: false,
  unreadCount: 0,
  createdAt: "2026-12-20T05:00:00.000Z",
  updatedAt: "2026-12-26T05:00:00.000Z",
};

const blockedChat = {
  ...openChat,
  _id: "inq-3",
  buyerId: { _id: "buyer-3", name: "Hidden Peer" },
  messages: [{ text: "Secret text", createdAt: "2026-12-28T06:00:00.000Z" }],
  blockedByMe: true,
  isBlocked: true,
  unread: false,
  unreadCount: 0,
};

describe("chatsQueueUtils", () => {
  it("computes tab counts and hides zero-count non-default tiles", () => {
    const counts = computeChatTabCounts([openChat, soldChat], "adv-1");
    expect(counts).toEqual({ open: 1, all: 2, unread: 1, closed: 1 });
    expect(getVisibleChatTiles(counts, "open", true).map((t) => t.id)).toEqual([
      "open",
      "all",
      "unread",
      "closed",
    ]);

    const onlyOpenCounts = computeChatTabCounts([openChat], "adv-1");
    expect(getVisibleChatTiles(onlyOpenCounts, "open", true).map((t) => t.id)).toEqual([
      "open",
      "all",
      "unread",
    ]);
  });

  it("consolidates multiple threads per peer and merges unread counts on open tabs", () => {
    const olderSamePeer = {
      ...openChat,
      _id: "inq-1b",
      unread: true,
      unreadCount: 1,
      updatedAt: "2026-12-27T05:00:00.000Z",
      messages: [{ text: "first msg", createdAt: "2026-12-27T05:00:00.000Z" }],
    };
    const merged = consolidateConversations([openChat, olderSamePeer], "open", "adv-1");
    expect(merged).toHaveLength(1);
    expect(merged[0].unreadCount).toBe(3);

    const closedView = consolidateConversations([openChat, olderSamePeer], "closed", "adv-1");
    expect(closedView).toHaveLength(2);
  });

  it("excludes blocked message previews from search and surfaces offer amounts accurately", () => {
    const matches = filterAndSortChats([openChat, blockedChat], {
      tab: "open",
      chip: "all",
      search: "Secret",
      sort: "activity",
      currentUserId: "adv-1",
    });
    expect(matches).toHaveLength(0);

    expect(getChatOfferOrPrice(soldChat)).toEqual({ label: "Offer", amount: 3_000_000 });
    expect(getChatOfferOrPrice(openChat)).toEqual({ label: "Listing price", amount: 7_500_000 });

    const chips = getChatFilterChips([openChat, soldChat, blockedChat], "all");
    expect(chips.map((c) => c.key)).toEqual(["all", "offers", "unread", "blocked"]);
  });

  it("assigns expected status metadata accents", () => {
    expect(getChatStatusMeta(openChat, "adv-1").accent).toBe("#ffc21a");
    expect(getChatStatusMeta(soldChat, "adv-1").accent).toBe("#1c7c4d");
    expect(getChatStatusMeta(blockedChat, "adv-1").accent).toBe("#c0392b");
  });
});
