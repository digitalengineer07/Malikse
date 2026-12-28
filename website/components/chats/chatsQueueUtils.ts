export const CHATS_PAGE_SIZE = 10;
export const CHATS_LAYOUT_STORAGE_KEY = "malikse_chats_layout_v1";

export type ChatsLayout = "cards" | "list" | "table";
export type ChatsSortKey = "activity" | "newest" | "unread" | "price_desc";
export type ChatsTabId = "open" | "all" | "unread" | "closed";
export type ChatsChipKey = "all" | "offers" | "unread" | "blocked";

export interface ChatStatusMeta {
  label: string;
  color: string;
  bg: string;
  accent: string;
  panelBg: string;
  avatarBg: string;
  avatarFg: string;
}

export function extractId(value: any): string {
  if (!value) return "";
  if (typeof value === "string") return value;
  return String(value._id || value.id || "");
}

export function getDealStatus(row: any): string | undefined {
  return typeof row?.dealId === "object" && row.dealId ? row.dealId.status : undefined;
}

export function isClosedThread(row: any): boolean {
  const ds = getDealStatus(row);
  return Boolean(
    row?.propertyId?.status === "sold" ||
      row?.status === "rejected" ||
      (ds !== undefined && ["completed", "cancelled", "rejected"].includes(ds)),
  );
}

export function isSoldToBuyer(row: any): boolean {
  return Boolean(
    getDealStatus(row) === "completed" ||
      (row?.propertyId?.status === "sold" && row?.status === "accepted"),
  );
}

export function getUnreadCount(row: any): number {
  const numeric = Number(row?.unreadCount || 0);
  if (Number.isFinite(numeric) && numeric > 0) return Math.floor(numeric);
  return row?.unread ? 1 : 0;
}

export function getChatOfferOrPrice(row: any): { label: string; amount: number } | null {
  const deal = typeof row?.dealId === "object" && row.dealId ? row.dealId : null;
  const counter = Number(deal?.counterAmount || 0);
  if (Number.isFinite(counter) && counter > 0) {
    return { label: "Counter offer", amount: counter };
  }
  const dealOffer = Number(deal?.offerAmount || 0);
  if (Number.isFinite(dealOffer) && dealOffer > 0) {
    return { label: "Offer", amount: dealOffer };
  }
  const inquiryOffer = Number(row?.offerAmount || 0);
  if (Number.isFinite(inquiryOffer) && inquiryOffer > 0) {
    return { label: "Offer", amount: inquiryOffer };
  }
  const propPrice = Number(row?.propertyId?.price || 0);
  if (Number.isFinite(propPrice) && propPrice > 0) {
    return { label: "Listing price", amount: propPrice };
  }
  return null;
}

export function hasOffer(row: any): boolean {
  const info = getChatOfferOrPrice(row);
  return Boolean(info && info.label !== "Listing price");
}

export function getParticipantInfo(row: any, currentUserId?: string): {
  isBuyerSide: boolean;
  name: string;
  roleLabel: string;
  initial: string;
} {
  const isBuyerSide = Boolean(currentUserId && extractId(row?.buyerId) === currentUserId);
  const participant = isBuyerSide ? row?.staffId : row?.buyerId;
  const rawName = typeof participant === "object" && participant?.name ? String(participant.name).trim() : "";
  const fallback = isBuyerSide ? "Property team" : "Buyer";
  const name = rawName || fallback;
  return {
    isBuyerSide,
    name,
    roleLabel: isBuyerSide ? "Assigned staff" : "Buyer",
    initial: name.charAt(0).toUpperCase() || "A",
  };
}

export function getPropertyLine(row: any): { title: string; location: string } {
  const title = String(row?.propertyId?.title || "").trim() || "Property conversation";
  const loc = row?.propertyId?.location;
  const parts = loc
    ? [loc.block, loc.district, loc.state]
        .map((part) => String(part || "").trim())
        .filter(Boolean)
    : [];
  return { title, location: parts.join(", ") };
}

export function getLastMessagePreview(row: any): string {
  if (row?.blockedByMe) return "User blocked · messages hidden";
  const last = Array.isArray(row?.messages) ? row.messages[row.messages.length - 1] : null;
  const raw = String(last?.text || row?.message || "").trim();
  return raw || "No messages yet";
}

export function getLastActivityMs(row: any): number {
  const last = Array.isArray(row?.messages) ? row.messages[row.messages.length - 1] : null;
  const candidates = [last?.createdAt, row?.updatedAt, row?.createdAt];
  for (const raw of candidates) {
    if (!raw) continue;
    const ms = Date.parse(raw);
    if (Number.isFinite(ms) && ms > 0) return ms;
  }
  return 0;
}

export function formatActivityDate(row: any, nowMs = Date.now()): string {
  const ms = getLastActivityMs(row);
  if (!ms) return "Recent";
  const date = new Date(ms);
  const today = new Date(nowMs);
  const sameDay =
    date.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) ===
    today.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  if (sameDay) {
    return date.toLocaleTimeString("en-IN", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
      timeZone: "Asia/Kolkata",
    });
  }
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

export function getChatStatusMeta(row: any, currentUserId?: string): ChatStatusMeta {
  if (row?.isBlocked) {
    return {
      label: "Blocked",
      color: "#c0392b",
      bg: "#fde7e4",
      accent: "#c0392b",
      panelBg: "linear-gradient(135deg, #fde7e4 0%, #fff4f2 100%)",
      avatarBg: "#ffffff",
      avatarFg: "#c0392b",
    };
  }
  if (isSoldToBuyer(row)) {
    return {
      label: "Sold",
      color: "#1c7c4d",
      bg: "#e4f5ec",
      accent: "#1c7c4d",
      panelBg: "linear-gradient(135deg, #e4f5ec 0%, #f3fbf6 100%)",
      avatarBg: "#ffffff",
      avatarFg: "#1c7c4d",
    };
  }
  if (isClosedThread(row)) {
    return {
      label: "Chat closed",
      color: "#475569",
      bg: "#eef2f6",
      accent: "#64748b",
      panelBg: "linear-gradient(135deg, #eef2f6 0%, #f8fafc 100%)",
      avatarBg: "#ffffff",
      avatarFg: "#475569",
    };
  }
  if (getUnreadCount(row) > 0) {
    return {
      label: "Open chat",
      color: "#8a5d00",
      bg: "#fff3cc",
      accent: "#ffc21a",
      panelBg: "linear-gradient(135deg, #fff1c0 0%, #fff9e6 100%)",
      avatarBg: "#ffffff",
      avatarFg: "#8a5d00",
    };
  }
  const { isBuyerSide } = getParticipantInfo(row, currentUserId);
  return {
    label: "Open chat",
    color: "#1f5fbf",
    bg: "#e6f0fd",
    accent: "#1f5fbf",
    panelBg: isBuyerSide
      ? "linear-gradient(135deg, #e6f0fd 0%, #f4f8ff 100%)"
      : "linear-gradient(135deg, #fff3cc 0%, #faf6ee 100%)",
    avatarBg: "#ffffff",
    avatarFg: isBuyerSide ? "#1f5fbf" : "#14213d",
  };
}

export function consolidateConversations(raw: any[], activeTab: ChatsTabId, currentUserId?: string): any[] {
  const list = Array.isArray(raw) ? raw : [];
  if (activeTab === "closed") return list;
  const byPeer = new Map<string, any>();
  for (const row of list) {
    const buyerFlag = Boolean(currentUserId && extractId(row.buyerId) === currentUserId);
    const participant = buyerFlag ? row.staffId : row.buyerId;
    const peerKey = extractId(participant) || row.peerId || row._id;
    const existing = byPeer.get(peerKey);
    if (!existing) {
      byPeer.set(peerKey, row);
      continue;
    }
    const existingClosed = isClosedThread(existing);
    const candidateClosed = isClosedThread(row);
    const preferred =
      existingClosed && !candidateClosed
        ? row
        : !existingClosed && candidateClosed
          ? existing
          : getLastActivityMs(row) >= getLastActivityMs(existing)
            ? row
            : existing;
    const otherRow = preferred === row ? existing : row;
    const mergedUnreadCount =
      (!isClosedThread(preferred) ? getUnreadCount(preferred) : 0) +
      (!isClosedThread(otherRow) ? getUnreadCount(otherRow) : 0);
    byPeer.set(peerKey, {
      ...preferred,
      unread: Boolean(preferred.unread || (!isClosedThread(otherRow) && otherRow.unread)),
      unreadCount: mergedUnreadCount,
    });
  }
  return Array.from(byPeer.values());
}

export function computeChatTabCounts(raw: any[], currentUserId?: string): Record<ChatsTabId, number> {
  const openConsolidated = consolidateConversations(raw, "open", currentUserId);
  const allClosed = (Array.isArray(raw) ? raw : []).filter((row) => isClosedThread(row));
  return {
    open: openConsolidated.filter((row) => !isClosedThread(row)).length,
    all: openConsolidated.length,
    unread: openConsolidated.filter((row) => getUnreadCount(row) > 0).length,
    closed: allClosed.length,
  };
}

export function getVisibleChatTiles(
  counts: Record<ChatsTabId, number>,
  selectedTab: ChatsTabId,
  isAdvisorInbox: boolean,
): { id: ChatsTabId; label: string; count: number }[] {
  const order: { id: ChatsTabId; label: string; always?: boolean }[] = isAdvisorInbox
    ? [
        { id: "open", label: "Open chat", always: true },
        { id: "all", label: "All chats", always: true },
        { id: "unread", label: "Unread" },
        { id: "closed", label: "Deal closed" },
      ]
    : [
        { id: "all", label: "All chats", always: true },
        { id: "open", label: "Open chat" },
        { id: "unread", label: "Unread" },
        { id: "closed", label: "Closed" },
      ];

  return order
    .filter((tab) => tab.always || counts[tab.id] > 0 || tab.id === selectedTab)
    .map((tab) => ({ id: tab.id, label: tab.label, count: counts[tab.id] }));
}

export function getChatFilterChips(
  rows: any[],
  selectedChip: ChatsChipKey,
): { key: ChatsChipKey; label: string; count: number }[] {
  const counts = {
    all: rows.length,
    offers: rows.filter((r) => hasOffer(r)).length,
    unread: rows.filter((r) => getUnreadCount(r) > 0).length,
    blocked: rows.filter((r) => Boolean(r?.isBlocked)).length,
  };
  const defs: { key: ChatsChipKey; label: string; always?: boolean }[] = [
    { key: "all", label: "All", always: true },
    { key: "offers", label: "Offers" },
    { key: "unread", label: "Unread" },
    { key: "blocked", label: "Blocked" },
  ];
  return defs
    .filter((def) => def.always || counts[def.key] > 0 || def.key === selectedChip)
    .map((def) => ({ key: def.key, label: def.label, count: counts[def.key] }));
}

export function filterAndSortChats(
  rows: any[],
  opts: {
    tab: ChatsTabId;
    chip: ChatsChipKey;
    search: string;
    sort: ChatsSortKey;
    currentUserId?: string;
  },
): any[] {
  const q = opts.search.trim().toLowerCase();
  const filtered = rows.filter((row) => {
    if (opts.tab === "open" && isClosedThread(row)) return false;
    if (opts.tab === "unread" && getUnreadCount(row) <= 0) return false;
    if (opts.tab === "closed" && !isClosedThread(row)) return false;

    if (opts.chip === "offers" && !hasOffer(row)) return false;
    if (opts.chip === "unread" && getUnreadCount(row) <= 0) return false;
    if (opts.chip === "blocked" && !row?.isBlocked) return false;

    if (q) {
      const { name, roleLabel } = getParticipantInfo(row, opts.currentUserId);
      const { title, location } = getPropertyLine(row);
      const preview = row?.blockedByMe ? "" : getLastMessagePreview(row);
      const haystack = [name, roleLabel, title, location, preview].filter(Boolean).join(" ").toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    if (opts.sort === "unread") {
      const unreadDiff = getUnreadCount(b) - getUnreadCount(a);
      if (unreadDiff !== 0) return unreadDiff;
    } else if (opts.sort === "price_desc") {
      const aAmt = getChatOfferOrPrice(a)?.amount || 0;
      const bAmt = getChatOfferOrPrice(b)?.amount || 0;
      if (bAmt !== aAmt) return bAmt - aAmt;
    } else if (opts.sort === "newest") {
      const aCreated = Date.parse(a?.createdAt || "") || 0;
      const bCreated = Date.parse(b?.createdAt || "") || 0;
      if (bCreated !== aCreated) return bCreated - aCreated;
    }
    const activityDiff = getLastActivityMs(b) - getLastActivityMs(a);
    if (activityDiff !== 0) return activityDiff;
    return String(b?._id || "").localeCompare(String(a?._id || ""));
  });
}

export function loadChatsLayoutPreference(): ChatsLayout {
  try {
    if (typeof window === "undefined" || !window.localStorage) return "cards";
    const raw = window.localStorage.getItem(CHATS_LAYOUT_STORAGE_KEY);
    if (raw === "cards" || raw === "list" || raw === "table") return raw;
  } catch {
    // ignore storage errors
  }
  return "cards";
}

export function saveChatsLayoutPreference(layout: ChatsLayout): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(CHATS_LAYOUT_STORAGE_KEY, layout);
    }
  } catch {
    // ignore storage errors
  }
}

export function formatDealLabel(status?: string): string | null {
  if (!status || ["completed", "cancelled", "rejected"].includes(status)) return null;
  return `Deal: ${status.replaceAll("_", " ")}`;
}
