import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import ChatThreadView from "./ChatThreadView";

vi.mock("@/web/icons", () => ({
  MaterialIcons: ({ name }: { name: string }) => React.createElement("span", { "data-icon": name }),
}));

vi.mock("../PropertyImage", () => ({
  default: ({ source }: { source: { uri: string } }) =>
    React.createElement("img", { src: source.uri, alt: "" }),
}));

vi.mock("../../src/services/authService", () => ({
  default: { get: vi.fn().mockResolvedValue({ data: {} }) },
}));

vi.mock("../../src/services/siteVisitService", () => ({
  siteVisitService: { listVisits: vi.fn().mockResolvedValue({ items: [], nextCursor: "" }) },
}));

describe("ChatThreadView", () => {
  const baseProps = {
    selectedId: "inq-1",
    user: { id: "adv-1", role: "advisor" },
    conversation: {
      _id: "inq-1",
      buyerId: { _id: "buyer-1", name: "Ankush" },
      staffId: { _id: "adv-1", name: "Test Advisor" },
      propertyId: {
        _id: "prop-1",
        title: "House in Patna #043",
        price: 9_175_000,
        status: "verified",
        location: { district: "Patna", state: "Bihar" },
      },
      status: "pending",
      message: "hello",
      offerAmount: 8_800_000,
      createdAt: "2026-12-11T16:33:00.000Z",
    },
    messagesData: {
      messages: [
        { _id: "m1", senderId: "adv-1", text: "Hi Ankush!", createdAt: "2026-12-11T16:40:00.000Z" },
      ],
      nextBefore: null,
    },
    combinedError: "",
    loading: false,
    isBuyer: false,
    isStaffViewer: false,
    isAssignedStaff: true,
    otherId: "buyer-1",
    otherObj: { _id: "buyer-1", name: "Ankush" },
    isBlockedByMe: false,
    conversationBlocked: false,
    needsTermsAcceptance: false,
    blockConfirm: false,
    setBlockConfirm: () => {},
    blockBusy: false,
    showBlockedHistory: false,
    setShowBlockedHistory: () => {},
    termsBusy: false,
    dealId: "",
    deal: null,
    isSold: false,
    isClosedConversation: false,
    ownProposal: false,
    confirmMarkSold: false,
    dealBusy: false,
    actionBusy: false,
    draftText: "",
    setDraftText: () => {},
    onSendMessage: async () => {},
    onLoadEarlier: () => {},
    onToggleBlock: async () => {},
    onAcceptTerms: async () => {},
    onCloseDeal: async () => {},
    onMarkPropertySold: async () => {},
    onCancelMarkSold: () => {},
    onOpenProfile: () => {},
    onOpenReport: () => {},
    onOpenTerms: () => {},
    onOpenDeal: () => {},
    onOpenProperty: () => {},
    onOpenVisit: () => {},
    onManageVisits: () => {},
  };

  it("renders bubbles, offer pill, date separator, quick replies, composer, and sidebar", () => {
    const html = renderToStaticMarkup(React.createElement(ChatThreadView, baseProps));
    expect(html).toContain("Ankush");
    expect(html).toContain("House in Patna #043");
    expect(html).toContain("11 Dec 2026");
    expect(html).toContain("hello");
    expect(html).toContain("Offer: ₹88,00,000");
    expect(html).toContain("Hi Ankush!");
    expect(html).toContain("Thanks for your interest!");
    expect(html).toContain("Write a message…");
    expect(html).toContain("Visit requests");
    expect(html).toContain("Manage visits");
    expect(html).toContain("Stay safe.");
    expect(html).toContain("cht-msgs site-scrollbar");
    expect(html).toContain("Close deal");
    expect(html).not.toContain("cht-deal-strip");
    expect(html).not.toContain("Attach a file");
  });

  it("replaces composer with blocked curtain when user blocked peer", () => {
    const html = renderToStaticMarkup(
      React.createElement(ChatThreadView, {
        ...baseProps,
        isBlockedByMe: true,
        conversationBlocked: true,
      }),
    );
    expect(html).toContain("Messages from Ankush are hidden");
    expect(html).toContain("View hidden messages");
    expect(html).not.toContain("Write a message…");
  });
});
