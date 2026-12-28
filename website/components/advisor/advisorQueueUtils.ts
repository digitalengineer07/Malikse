import type { Listing } from "../../src/services/workflowService";

export const ADVISOR_PAGE_SIZE = 10;
export const LAYOUT_STORAGE_KEY = "malikse_advisor_queue_layout_v1";

/** Single config object for queue heuristics (waiting time & sanity-check badges). */
export const CHECK_VALUES_CONFIG = {
  minAreaSqFt: 50,
  minRatePerSqFt: 50,
  maxRatePerSqFt: 50_000,
  waitingAmberDays: 7,
} as const;

export type AdvisorLayout = "cards" | "list" | "table";
export type AdvisorSortKey =
  | "newest"
  | "waiting_longest"
  | "price_desc"
  | "price_asc"
  | "area_desc";

export type AdvisorStatusKey =
  | "all"
  | "pending"
  | "advisor_verified"
  | "correction_required"
  | "verified"
  | "rejected"
  | "sold";

export interface StatusMeta {
  label: string;
  color: string;
  bg: string;
  accent: string;
}

export const ADVISOR_STATUS_META: Record<string, StatusMeta> = {
  all: { label: "All properties", color: "#14213d", bg: "#f7f4ee", accent: "#14213d" },
  draft: { label: "Draft", color: "#475569", bg: "#f1f5f9", accent: "#64748b" },
  queued: { label: "Queued", color: "#8a5d00", bg: "#fff3cc", accent: "#ffc21a" },
  pending: { label: "Pending Advisor", color: "#8a5d00", bg: "#fff3cc", accent: "#ffc21a" },
  advisor_verified: { label: "With Verifier", color: "#1f5fbf", bg: "#e6f0fd", accent: "#1f5fbf" },
  correction_required: { label: "Correction Needed", color: "#d9730d", bg: "#ffeedd", accent: "#d9730d" },
  verified: { label: "Verified", color: "#1c7c4d", bg: "#e4f5ec", accent: "#1c7c4d" },
  rejected: { label: "Rejected", color: "#c0392b", bg: "#fde7e4", accent: "#c0392b" },
  sold: { label: "Sold", color: "#6b3fa0", bg: "#f1e9fb", accent: "#6b3fa0" },
};

export const TILE_STATUS_ORDER: AdvisorStatusKey[] = [
  "all",
  "pending",
  "advisor_verified",
  "correction_required",
  "verified",
  "rejected",
  "sold",
];

export const BASE_TYPE_CHIPS = [
  { key: "all", label: "All" },
  { key: "land", label: "Land" },
  { key: "flat", label: "Flat" },
  { key: "house", label: "House" },
  { key: "shop", label: "Shop" },
] as const;

export const SORT_OPTIONS: { value: AdvisorSortKey; label: string }[] = [
  { value: "newest", label: "Newest first" },
  { value: "waiting_longest", label: "Waiting longest" },
  { value: "price_desc", label: "Price high to low" },
  { value: "price_asc", label: "Price low to high" },
  { value: "area_desc", label: "Area large to small" },
];

export function getStatusMeta(status?: string): StatusMeta {
  if (status && Object.hasOwn(ADVISOR_STATUS_META, status)) {
    return ADVISOR_STATUS_META[status];
  }
  return { label: status ? titleCase(status.replaceAll("_", " ")) : "Unknown", color: "#475569", bg: "#f1f5f9", accent: "#64748b" };
}

export function titleCase(value: string): string {
  return value.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function formatTypeLabel(type?: string): string {
  const clean = String(type || "").trim().toLowerCase();
  if (!clean) return "Property";
  return titleCase(clean.replaceAll("_", " "));
}

export function formatINR(amount?: number): string {
  const value = Number(amount || 0);
  if (!Number.isFinite(value) || value <= 0) return "Price on request";
  return `₹${Math.round(value).toLocaleString("en-IN")}`;
}

export function getDisplayArea(item: Pick<Listing, "sellableArea" | "totalArea">): number {
  const sellable = Number(item.sellableArea || 0);
  const total = Number(item.totalArea || 0);
  if (Number.isFinite(sellable) && sellable > 0) return sellable;
  if (Number.isFinite(total) && total > 0) return total;
  return 0;
}

export function formatArea(areaSqFt?: number): string {
  const value = Number(areaSqFt || 0);
  if (!Number.isFinite(value) || value <= 0) return "Area N/A";
  return `${Math.round(value).toLocaleString("en-IN")} sq ft`;
}

export function getRatePerSqFt(price?: number, areaSqFt?: number): number | null {
  const p = Number(price || 0);
  const a = Number(areaSqFt || 0);
  if (!Number.isFinite(p) || !Number.isFinite(a) || p <= 0 || a <= 0) return null;
  return Math.round(p / a);
}

export function parseMs(raw?: string): number {
  if (!raw) return 0;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : 0;
}

export function formatDateIN(raw?: string): string {
  const ms = parseMs(raw);
  if (!ms) return "—";
  return new Date(ms).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

export function getDateChipInfo(item: Pick<Listing, "createdAt" | "updatedAt">): {
  kind: "Added" | "Updated";
  dateStr: string;
  formatted: string;
  iso: string;
} {
  const createdMs = parseMs(item.createdAt);
  const updatedMs = parseMs(item.updatedAt);
  const isUpdated = updatedMs > createdMs + 60_000;
  const chosenMs = isUpdated ? updatedMs : createdMs;
  const chosenIso = chosenMs ? new Date(chosenMs).toISOString() : "";
  return {
    kind: isUpdated ? "Updated" : "Added",
    dateStr: chosenIso,
    formatted: chosenMs ? `${isUpdated ? "Updated" : "Added"} ${formatDateIN(chosenIso)}` : "Date unavailable",
    iso: chosenIso,
  };
}

export function getQueueEntryMs(item: Pick<Listing, "createdAt" | "updatedAt">): number {
  // Backend listFields omits a dedicated submittedAt column; use the latest
  // of updatedAt/createdAt for resubmitted items and createdAt for unassigned rows.
  const createdMs = parseMs(item.createdAt);
  const updatedMs = parseMs(item.updatedAt);
  if (updatedMs > createdMs + 60_000) return updatedMs;
  return createdMs || updatedMs;
}

export interface WaitingInfo {
  days: number;
  label: string;
  amber: boolean;
}

export function getWaitingInfo(
  item: Pick<Listing, "status" | "createdAt" | "updatedAt">,
  nowMs = Date.now(),
): WaitingInfo | null {
  if (item.status !== "pending") return null;
  const entryMs = getQueueEntryMs(item);
  if (!entryMs) return null;
  const diffDays = Math.max(0, Math.floor((nowMs - entryMs) / 86_400_000));
  if (diffDays === 0) {
    return { days: 0, label: "Waiting since today", amber: false };
  }
  return {
    days: diffDays,
    label: `Waiting ${diffDays} ${diffDays === 1 ? "day" : "days"}`,
    amber: diffDays >= CHECK_VALUES_CONFIG.waitingAmberDays,
  };
}

export function shouldCheckValues(item: Pick<Listing, "price" | "sellableArea" | "totalArea">): boolean {
  const area = getDisplayArea(item);
  const price = Number(item.price || 0);
  if (area > 0 && area < CHECK_VALUES_CONFIG.minAreaSqFt) return true;
  if (area > 0 && price > 0) {
    const rate = price / area;
    if (rate < CHECK_VALUES_CONFIG.minRatePerSqFt || rate > CHECK_VALUES_CONFIG.maxRatePerSqFt) {
      return true;
    }
  }
  return false;
}

export function getDisplayTitle(item: Pick<Listing, "title" | "type" | "location">): string {
  const raw = String(item.title || "").trim();
  if (raw) return raw;
  const typeLabel = formatTypeLabel(item.type);
  const district = item.location?.district?.trim();
  return district ? `${typeLabel} in ${district}` : `${typeLabel} listing`;
}

export function getFullLocation(item: Pick<Listing, "location">): string {
  const loc = item.location;
  if (!loc) return "Location unavailable";
  const parts = [loc.mauza, loc.block, loc.district, loc.state, loc.pincode]
    .map((part) => String(part || "").trim())
    .filter(Boolean);
  return parts.length ? parts.join(", ") : "Location unavailable";
}

export function getFirstPhoto(item: Pick<Listing, "media">): string | null {
  if (!Array.isArray(item.media?.photos)) return null;
  const first = item.media.photos.find((url) => typeof url === "string" && url.trim().length > 0);
  return first ? first.trim() : null;
}

export function computeStatusCounts(items: Listing[]): Record<AdvisorStatusKey, number> {
  const counts: Record<AdvisorStatusKey, number> = {
    all: items.length,
    pending: 0,
    advisor_verified: 0,
    correction_required: 0,
    verified: 0,
    rejected: 0,
    sold: 0,
  };
  for (const item of items) {
    if (item.status in counts && item.status !== "all") {
      counts[item.status as Exclude<AdvisorStatusKey, "all">] += 1;
    }
  }
  return counts;
}

export function getAvailableTypeChips(
  items: Listing[],
  selectedType = "all",
): { key: string; label: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    const raw = String(item.type || "").trim().toLowerCase();
    if (!raw) continue;
    counts.set(raw, (counts.get(raw) || 0) + 1);
  }
  const chips: { key: string; label: string; count: number }[] = [
    { key: "all", label: "All", count: items.length },
  ];
  const knownOrder = ["land", "flat", "house", "shop", "office"];
  const selectedKey = selectedType.toLowerCase();
  const orderedKeys = [
    ...knownOrder.filter((k) => (counts.get(k) || 0) > 0 || k === selectedKey),
    ...Array.from(counts.keys()).filter(
      (k) => !knownOrder.includes(k) && ((counts.get(k) || 0) > 0 || k === selectedKey),
    ),
  ];
  if (selectedKey !== "all" && !orderedKeys.includes(selectedKey)) {
    orderedKeys.push(selectedKey);
  }
  for (const key of orderedKeys) {
    chips.push({ key, label: formatTypeLabel(key), count: counts.get(key) || 0 });
  }
  return chips;
}

export function getVisibleStatusTiles(
  counts: Record<AdvisorStatusKey, number>,
  selectedStatus: AdvisorStatusKey,
): AdvisorStatusKey[] {
  return TILE_STATUS_ORDER.filter(
    (key) => key === "all" || (counts[key] ?? 0) > 0 || key === selectedStatus,
  );
}

export function filterAndSortListings(
  items: Listing[],
  opts: {
    status: AdvisorStatusKey;
    type: string;
    search: string;
    sort: AdvisorSortKey;
  },
): Listing[] {
  const query = opts.search.trim().toLowerCase();
  const filtered = items.filter((item) => {
    if (opts.status !== "all" && item.status !== opts.status) return false;
    if (opts.type !== "all" && String(item.type || "").toLowerCase() !== opts.type.toLowerCase()) {
      return false;
    }
    if (query) {
      const statusLabel = getStatusMeta(item.status).label;
      const area = getDisplayArea(item);
      const haystack = [
        item.title,
        item.type,
        statusLabel,
        item.status,
        item.referenceCode,
        item.location?.mauza,
        item.location?.block,
        item.location?.district,
        item.location?.state,
        item.location?.pincode,
        item.price > 0 ? String(item.price) : "",
        area > 0 ? String(area) : "",
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    if (opts.sort === "waiting_longest") {
      // Put pending items at the front ordered oldest-first so oldest waiting properties surface immediately.
      const aPending = a.status === "pending" ? 0 : 1;
      const bPending = b.status === "pending" ? 0 : 1;
      if (aPending !== bPending) return aPending - bPending;
      const diff = getQueueEntryMs(a) - getQueueEntryMs(b);
      if (diff !== 0) return diff;
    } else if (opts.sort === "price_desc") {
      const diff = Number(b.price || 0) - Number(a.price || 0);
      if (diff !== 0) return diff;
    } else if (opts.sort === "price_asc") {
      const diff = Number(a.price || 0) - Number(b.price || 0);
      if (diff !== 0) return diff;
    } else if (opts.sort === "area_desc") {
      const diff = getDisplayArea(b) - getDisplayArea(a);
      if (diff !== 0) return diff;
    } else {
      // "newest": latest created/updated first
      const diff =
        Math.max(parseMs(b.updatedAt), parseMs(b.createdAt)) -
        Math.max(parseMs(a.updatedAt), parseMs(a.createdAt));
      if (diff !== 0) return diff;
    }
    const createdDiff = parseMs(b.createdAt) - parseMs(a.createdAt);
    if (createdDiff !== 0) return createdDiff;
    return String(b._id || "").localeCompare(String(a._id || ""));
  });
}

export type PageToken = number | "ellipsis";

export function buildPaginationRange(currentPage: number, totalPages: number): PageToken[] {
  const safeTotal = Math.max(1, Math.floor(totalPages));
  const safeCurrent = Math.min(safeTotal, Math.max(1, Math.floor(currentPage)));
  if (safeTotal <= 7) {
    return Array.from({ length: safeTotal }, (_, i) => i + 1);
  }
  const tokens: PageToken[] = [1];
  const start = Math.max(2, safeCurrent - 1);
  const end = Math.min(safeTotal - 1, safeCurrent + 1);
  if (start > 2) tokens.push("ellipsis");
  for (let p = start; p <= end; p++) tokens.push(p);
  if (end < safeTotal - 1) tokens.push("ellipsis");
  tokens.push(safeTotal);
  return tokens;
}

export interface DrawerChecklistItem {
  label: string;
  state: "done" | "pending" | "warn";
}

export function buildDrawerChecklist(item: Listing): DrawerChecklistItem[] {
  const badges = item.badges;
  const passedAdvisor = ["advisor_verified", "verified"].includes(item.status);
  const docsDone = Boolean(badges?.documentsChecked || badges?.fullyVerified || item.status === "verified");
  const gpsDone = Boolean(badges?.siteVisited || badges?.fullyVerified || passedAdvisor);
  const hasPhoto = Boolean(getFirstPhoto(item));
  const hasIssue = Boolean(item.disclosures?.hasLoan || item.disclosures?.hasDispute);

  return [
    { label: "Owner documents screened", state: docsDone ? "done" : "pending" },
    { label: "Location and GPS pin checked", state: gpsDone ? "done" : "pending" },
    {
      label: "Photos match the property",
      state: passedAdvisor ? "done" : hasPhoto ? "pending" : "warn",
    },
    {
      label: "Loan and dispute disclosures noted",
      state: hasIssue ? "warn" : passedAdvisor ? "done" : "pending",
    },
  ];
}

export function loadLayoutPreference(): AdvisorLayout {
  try {
    if (typeof window === "undefined" || !window.localStorage) return "cards";
    const raw = window.localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (raw === "cards" || raw === "list" || raw === "table") return raw;
  } catch {
    // ignore storage errors
  }
  return "cards";
}

export function saveLayoutPreference(layout: AdvisorLayout): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(LAYOUT_STORAGE_KEY, layout);
    }
  } catch {
    // ignore storage errors
  }
}
