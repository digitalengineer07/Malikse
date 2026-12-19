import { create } from "zustand";
import type { NotificationItem } from "../services/notificationService";

export type NotificationCategory = "visits" | "messages" | "deals" | "kyc";

export interface AlertPrefs {
  visits: boolean;
  messages: boolean;
  deals: boolean;
  kyc: boolean;
  push: boolean;
}

export const NOTIFICATION_HISTORY_DAYS = 5;
export const NOTIFICATION_HISTORY_MS = NOTIFICATION_HISTORY_DAYS * 24 * 60 * 60 * 1000;
const PREFS_STORAGE_KEY = "malikse_notif_prefs";

export const DEFAULT_ALERT_PREFS: AlertPrefs = {
  visits: true,
  messages: true,
  deals: true,
  kyc: true,
  push: true,
};

function readStoredPrefs(): AlertPrefs {
  if (typeof window === "undefined") return DEFAULT_ALERT_PREFS;
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_ALERT_PREFS;
    const parsed = JSON.parse(raw);
    return {
      visits: typeof parsed.visits === "boolean" ? parsed.visits : true,
      messages: typeof parsed.messages === "boolean" ? parsed.messages : true,
      deals: typeof parsed.deals === "boolean" ? parsed.deals : true,
      kyc: typeof parsed.kyc === "boolean" ? parsed.kyc : true,
      push: typeof parsed.push === "boolean" ? parsed.push : true,
    };
  } catch {
    return DEFAULT_ALERT_PREFS;
  }
}

function writeStoredPrefs(prefs: AlertPrefs) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    /* Private browsing may block localStorage. */
  }
}

interface NotificationPrefsState {
  prefs: AlertPrefs;
  setPref: (key: keyof AlertPrefs, value: boolean) => void;
  togglePref: (key: keyof AlertPrefs) => boolean;
}

export const useNotificationPrefsStore = create<NotificationPrefsState>((set, get) => ({
  prefs: readStoredPrefs(),
  setPref: (key, value) => {
    const next = { ...get().prefs, [key]: value };
    writeStoredPrefs(next);
    set({ prefs: next });
  },
  togglePref: (key) => {
    const nextValue = !get().prefs[key];
    const next = { ...get().prefs, [key]: nextValue };
    writeStoredPrefs(next);
    set({ prefs: next });
    return nextValue;
  },
}));

export function classifyNotificationCategory(item: NotificationItem): NotificationCategory {
  const title = (item.title || "").toLowerCase();
  if (
    item.target?.kind === "site_visit" ||
    title.includes("visit") ||
    title.includes("advisor assigned")
  ) {
    return "visits";
  }
  if (
    item.target?.kind === "inquiry" ||
    title.includes("message") ||
    title.includes("chat")
  ) {
    return "messages";
  }
  if (
    item.target?.kind === "deal" ||
    title.includes("offer") ||
    title.includes("deal") ||
    title.includes("sold")
  ) {
    return "deals";
  }
  return "kyc";
}

export function isNotificationCategoryAllowed(
  item: NotificationItem,
  prefs: AlertPrefs = useNotificationPrefsStore.getState().prefs
): boolean {
  const category = classifyNotificationCategory(item);
  return prefs[category];
}

export function isWithinNotificationWindow(
  createdAt: string,
  nowMs: number = Date.now(),
  days: number = NOTIFICATION_HISTORY_DAYS
): boolean {
  const timestamp = Date.parse(createdAt);
  if (Number.isNaN(timestamp)) return false;
  return nowMs - timestamp <= days * 24 * 60 * 60 * 1000;
}
