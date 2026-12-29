import type { SiteVisit, SiteVisitStatus } from "../../src/types/siteVisit.types";
import {
  formatINR,
  formatTypeLabel,
  titleCase,
  type StatusMeta,
} from "../advisor/advisorQueueUtils";
import { visitState } from "../visitState";

export const VISITS_PAGE_SIZE = 10;
export const VISITS_LAYOUT_STORAGE_KEY = "malikse_visits_layout_v1";

export type VisitsLayout = "cards" | "list" | "table";
export type VisitsSortKey = "newest" | "soonest" | "oldest" | "price_desc";
export type VisitStatusBucket =
  | "all"
  | "pending"
  | "upcoming"
  | "checked_in"
  | "completed"
  | "closed";

export type TxFn = (en: string, hi: string) => string;
const defaultTx: TxFn = (en) => en;

export const VISIT_TILE_ORDER: VisitStatusBucket[] = [
  "all",
  "pending",
  "upcoming",
  "checked_in",
  "completed",
  "closed",
];

export const VISIT_SORT_OPTIONS: { value: VisitsSortKey; labelEn: string; labelHi: string }[] = [
  { value: "newest", labelEn: "Newest first", labelHi: "नए पहले" },
  { value: "soonest", labelEn: "Upcoming slot first", labelHi: "निकटतम स्लॉट पहले" },
  { value: "oldest", labelEn: "Oldest first", labelHi: "पुराने पहले" },
  { value: "price_desc", labelEn: "Price high to low", labelHi: "कीमत: अधिक से कम" },
];

export const VISIT_STATUS_META: Record<SiteVisitStatus, StatusMeta> = {
  pending: { label: "Pending", color: "#8a5d00", bg: "#fff3cc", accent: "#ffc21a" },
  requested: { label: "Requested", color: "#8a5d00", bg: "#fff3cc", accent: "#ffc21a" },
  rescheduled: { label: "Rescheduled", color: "#d9730d", bg: "#ffeedd", accent: "#d9730d" },
  confirmed: { label: "Confirmed", color: "#1f5fbf", bg: "#e6f0fd", accent: "#1f5fbf" },
  checked_in: { label: "On-Site Check-In", color: "#6b3fa0", bg: "#f1e9fb", accent: "#6b3fa0" },
  completed: { label: "Verified & Completed", color: "#1c7c4d", bg: "#e4f5ec", accent: "#1c7c4d" },
  cancelled: { label: "Cancelled", color: "#c0392b", bg: "#fde7e4", accent: "#c0392b" },
  no_show: { label: "No-show", color: "#c0392b", bg: "#fde7e4", accent: "#c0392b" },
};

export function getVisitBucketLabel(bucket: VisitStatusBucket, tx: TxFn = defaultTx): string {
  switch (bucket) {
    case "all":
      return tx("All visits", "सभी विज़िट");
    case "pending":
      return tx("Pending", "लंबित");
    case "upcoming":
      return tx("Upcoming", "आगामी");
    case "checked_in":
      return tx("On-Site", "साइट पर");
    case "completed":
      return tx("Verified", "सत्यापित");
    case "closed":
      return tx("Cancelled", "रद्द");
  }
}

export function getVisitStatusMeta(status: SiteVisitStatus, tx: TxFn = defaultTx): StatusMeta {
  const base = VISIT_STATUS_META[status] ?? {
    label: titleCase(String(status || "unknown").replaceAll("_", " ")),
    color: "#475569",
    bg: "#f1f5f9",
    accent: "#64748b",
  };
  switch (status) {
    case "pending":
      return { ...base, label: tx("Pending", "लंबित") };
    case "requested":
      return { ...base, label: tx("Requested", "अनुरोधित") };
    case "confirmed":
      return { ...base, label: tx("Confirmed", "पुष्ट") };
    case "rescheduled":
      return { ...base, label: tx("Rescheduled", "पुनर्निर्धारित") };
    case "checked_in":
      return { ...base, label: tx("On-Site Check-In", "साइट पर चेक-इन") };
    case "completed":
      return { ...base, label: tx("Verified & Completed", "सत्यापित व पूर्ण") };
    case "cancelled":
      return { ...base, label: tx("Cancelled", "रद्द") };
    case "no_show":
      return { ...base, label: tx("No-show", "अनुपस्थित") };
    default:
      return base;
  }
}

export function getVisitBucket(status: SiteVisitStatus): Exclude<VisitStatusBucket, "all"> {
  if (status === "pending" || status === "requested") return "pending";
  if (status === "confirmed" || status === "rescheduled") return "upcoming";
  if (status === "checked_in") return "checked_in";
  if (status === "completed") return "completed";
  return "closed";
}

export function computeVisitBucketCounts(items: SiteVisit[]): Record<VisitStatusBucket, number> {
  const counts: Record<VisitStatusBucket, number> = {
    all: items.length,
    pending: 0,
    upcoming: 0,
    checked_in: 0,
    completed: 0,
    closed: 0,
  };
  for (const item of items) {
    counts[getVisitBucket(item.status)] += 1;
  }
  return counts;
}

export function getVisibleVisitTiles(
  counts: Record<VisitStatusBucket, number>,
  selectedBucket: VisitStatusBucket,
): VisitStatusBucket[] {
  return VISIT_TILE_ORDER.filter(
    (key) => key === "all" || (counts[key] ?? 0) > 0 || key === selectedBucket,
  );
}

export function getVisitTypeChips(
  items: SiteVisit[],
  selectedType: string,
  tx: TxFn = defaultTx,
): { key: string; label: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    const raw = String(item.propertyId?.type || "").trim().toLowerCase();
    if (!raw) continue;
    counts.set(raw, (counts.get(raw) || 0) + 1);
  }
  const chips: { key: string; label: string; count: number }[] = [
    { key: "all", label: tx("All", "सभी"), count: items.length },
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

export function getVisitPropertyTitle(visit: SiteVisit, tx: TxFn = defaultTx): string {
  const raw = String(visit.propertyId?.title || "").trim();
  if (raw) return raw;
  const typeLabel = visit.propertyId?.type ? formatTypeLabel(visit.propertyId.type) : "";
  const district = visit.propertyId?.location?.district?.trim();
  if (typeLabel && district) return `${typeLabel} in ${district}`;
  return tx("Verified Property", "सत्यापित प्रॉपर्टी");
}

export function getVisitLocation(visit: SiteVisit, tx: TxFn = defaultTx): string {
  const loc = visit.propertyId?.location;
  if (!loc) return tx("Location unavailable", "लोकेशन उपलब्ध नहीं");
  const parts = [loc.block, loc.district, loc.state, loc.pincode]
    .map((part) => String(part || "").trim())
    .filter(Boolean);
  return parts.length ? parts.join(", ") : tx("Location unavailable", "लोकेशन उपलब्ध नहीं");
}

export function getVisitFirstPhoto(visit: SiteVisit): string | null {
  const photos = visit.propertyId?.media?.photos;
  if (!Array.isArray(photos)) return null;
  const first = photos.find((url) => typeof url === "string" && url.trim().length > 0);
  return first ? first.trim() : null;
}

export function formatVisitDateLong(dateStr?: string): string {
  if (!dateStr) return "—";
  const parsed = new Date(`${dateStr}T12:00:00+05:30`);
  if (!Number.isFinite(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

export function formatVisitDateChip(dateStr?: string): string {
  if (!dateStr) return "—";
  const parsed = new Date(`${dateStr}T12:00:00+05:30`);
  if (!Number.isFinite(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

export function formatVisitSlot(visit: SiteVisit): string {
  if (visit.slotLabel && visit.slotLabel.trim()) return visit.slotLabel.trim();
  if (visit.slotStart && visit.slotEnd) return `${visit.slotStart} – ${visit.slotEnd} IST`;
  return "—";
}

export function formatVisitAdvisorSummary(visit: SiteVisit, tx: TxFn = defaultTx): string {
  if (!visit.staffId?.name) return tx("Pending assignment", "असाइनमेंट लंबित");
  const code = visit.staffId.advisorCode ? ` (${visit.staffId.advisorCode})` : "";
  return `${visit.staffId.name}${code}`;
}

export function formatVisitVerifierSummary(visit: SiteVisit): string | null {
  const name = visit.assignedVerifierId?.name?.trim();
  return name || null;
}

export function getVisitPriceLabel(visit: SiteVisit): string | null {
  const price = Number(visit.propertyId?.price || 0);
  if (!Number.isFinite(price) || price <= 0) return null;
  return formatINR(price);
}

export interface VisitHint {
  tone: "amber" | "warn" | "info";
  icon: "lock" | "schedule" | "assignment-late";
  label: string;
}

export function getVisitHints(
  visit: SiteVisit,
  nowMs = Date.now(),
  tx: TxFn = defaultTx,
): VisitHint[] {
  const derived = visitState(visit, nowMs);
  const hints: VisitHint[] = [];
  if (derived.locked) {
    hints.push({
      tone: "warn",
      icon: "lock",
      label: tx("Code locked", "कोड लॉक"),
    });
  }
  if (!derived.closed && derived.verified && !visit.verificationReport?.outcome) {
    hints.push({
      tone: "amber",
      icon: "assignment-late",
      label: tx("Awaiting report", "रिपोर्ट लंबित"),
    });
  } else if (derived.allowed.absent) {
    hints.push({
      tone: "amber",
      icon: "schedule",
      label: tx("Slot ended", "स्लॉट समाप्त"),
    });
  }
  return hints;
}

function parseMs(raw?: string): number {
  if (!raw) return 0;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : 0;
}

function getSlotStartMs(visit: SiteVisit): number {
  const utc = parseMs(visit.slotStartUtc);
  if (utc) return utc;
  if (visit.scheduledDate) {
    return parseMs(`${visit.scheduledDate}T${visit.slotStart || "00:00"}:00+05:30`);
  }
  return 0;
}

export function filterAndSortVisits(
  items: SiteVisit[],
  opts: {
    bucket: VisitStatusBucket;
    type: string;
    search: string;
    sort: VisitsSortKey;
    nowMs?: number;
  },
): SiteVisit[] {
  const query = opts.search.trim().toLowerCase();
  const nowMs = opts.nowMs ?? Date.now();

  const filtered = items.filter((visit) => {
    if (opts.bucket !== "all" && getVisitBucket(visit.status) !== opts.bucket) return false;
    if (
      opts.type !== "all" &&
      String(visit.propertyId?.type || "").toLowerCase() !== opts.type.toLowerCase()
    ) {
      return false;
    }
    if (query) {
      const statusLabel = VISIT_STATUS_META[visit.status]?.label || visit.status;
      const haystack = [
        visit.propertyId?.title,
        visit.propertyId?.type,
        visit.propertyId?.location?.block,
        visit.propertyId?.location?.district,
        visit.propertyId?.location?.state,
        visit.propertyId?.location?.pincode,
        visit.staffId?.name,
        visit.staffId?.advisorCode,
        visit.buyerId?.name,
        visit.scheduledDate,
        formatVisitDateLong(visit.scheduledDate),
        visit.slotLabel,
        statusLabel,
        visit.status,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    if (opts.sort === "soonest") {
      // Upcoming open visits first (earliest slot first), followed by past/closed visits newest first.
      const aClosed = a.status === "completed" || a.status === "cancelled" || a.status === "no_show";
      const bClosed = b.status === "completed" || b.status === "cancelled" || b.status === "no_show";
      if (aClosed !== bClosed) return aClosed ? 1 : -1;
      const aSlot = getSlotStartMs(a);
      const bSlot = getSlotStartMs(b);
      if (!aClosed) {
        const aFuture = aSlot >= nowMs - 7_200_000 ? 0 : 1;
        const bFuture = bSlot >= nowMs - 7_200_000 ? 0 : 1;
        if (aFuture !== bFuture) return aFuture - bFuture;
        if (aSlot !== bSlot) return aFuture === 0 ? aSlot - bSlot : bSlot - aSlot;
      } else if (aSlot !== bSlot) {
        return bSlot - aSlot;
      }
    } else if (opts.sort === "oldest") {
      const diff = getSlotStartMs(a) - getSlotStartMs(b);
      if (diff !== 0) return diff;
    } else if (opts.sort === "price_desc") {
      const diff = Number(b.propertyId?.price || 0) - Number(a.propertyId?.price || 0);
      if (diff !== 0) return diff;
    } else {
      // "newest": latest slot/created date at the very top
      const aKey = Math.max(getSlotStartMs(a), parseMs(a.createdAt));
      const bKey = Math.max(getSlotStartMs(b), parseMs(b.createdAt));
      if (bKey !== aKey) return bKey - aKey;
    }
    const createdDiff = parseMs(b.createdAt) - parseMs(a.createdAt);
    if (createdDiff !== 0) return createdDiff;
    return String(b._id || "").localeCompare(String(a._id || ""));
  });
}

export function loadVisitsLayoutPreference(): VisitsLayout {
  try {
    if (typeof window === "undefined" || !window.localStorage) return "cards";
    const raw = window.localStorage.getItem(VISITS_LAYOUT_STORAGE_KEY);
    if (raw === "cards" || raw === "list" || raw === "table") return raw;
  } catch {
    // ignore storage errors
  }
  return "cards";
}

export function saveVisitsLayoutPreference(layout: VisitsLayout): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(VISITS_LAYOUT_STORAGE_KEY, layout);
    }
  } catch {
    // ignore storage errors
  }
}

export { formatTypeLabel };
