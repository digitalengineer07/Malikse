import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import api from "../services/authService";

export type NotificationCategory = "visits" | "messages" | "deals" | "kyc";

export interface AlertPrefs {
  visits: boolean;
  messages: boolean;
  deals: boolean;
  kyc: boolean;
  push: boolean;
}

export interface ClassifiableNotification {
  title?: string;
  target?: { kind?: string; id?: string; listingAnnouncement?: boolean } | null;
}

export const NOTIFICATION_HISTORY_DAYS = 5;
export const NOTIFICATION_HISTORY_MS = NOTIFICATION_HISTORY_DAYS * 24 * 60 * 60 * 1000;
const PREFS_STORAGE_KEY = "malikse_notif_prefs";
const PREF_KEYS: Array<keyof AlertPrefs> = ["visits", "messages", "deals", "kyc", "push"];

export const DEFAULT_ALERT_PREFS: AlertPrefs = {
  visits: true,
  messages: true,
  deals: true,
  kyc: true,
  push: true,
};

export function normalizeAlertPrefs(raw?: Partial<AlertPrefs> | null): AlertPrefs {
  return {
    visits: typeof raw?.visits === "boolean" ? raw.visits : true,
    messages: typeof raw?.messages === "boolean" ? raw.messages : true,
    deals: typeof raw?.deals === "boolean" ? raw.deals : true,
    kyc: typeof raw?.kyc === "boolean" ? raw.kyc : true,
    push: typeof raw?.push === "boolean" ? raw.push : true,
  };
}

async function readCachedPrefs(): Promise<AlertPrefs | null> {
  try {
    const raw = await AsyncStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return null;
    return normalizeAlertPrefs(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeCachedPrefs(prefs: AlertPrefs) {
  void AsyncStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs)).catch(() => {});
}

function clearCachedPrefs() {
  void AsyncStorage.removeItem(PREFS_STORAGE_KEY).catch(() => {});
}

let inFlightHydration: { userId: string; promise: Promise<void> } | null = null;
let inFlightSaves = 0;
let activeUserId: string | undefined;
const keyVersions: Record<keyof AlertPrefs, number> = {
  visits: 0,
  messages: 0,
  deals: 0,
  kyc: 0,
  push: 0,
};

interface NotificationPrefsState {
  prefs: AlertPrefs;
  hydratedForUser?: string;
  loading: boolean;
  syncing: boolean;
  syncError: string | null;
  syncRevision: number;
  setPref: (key: keyof AlertPrefs, value: boolean) => void;
  togglePref: (key: keyof AlertPrefs) => boolean;
  hydrateFromServer: (userId: string, options?: { force?: boolean }) => Promise<void>;
  resetForLogout: () => void;
}

export const useNotificationPrefsStore = create<NotificationPrefsState>((set, get) => ({
  prefs: { ...DEFAULT_ALERT_PREFS },
  hydratedForUser: undefined,
  loading: false,
  syncing: false,
  syncError: null,
  syncRevision: 0,

  setPref: (key, value) => {
    const prevValue = get().prefs[key];
    const targetUserId = activeUserId;
    const version = ++keyVersions[key];
    const next = { ...get().prefs, [key]: value };
    writeCachedPrefs(next);
    set({ prefs: next, syncError: null });

    if (!targetUserId) return;

    inFlightSaves += 1;
    set({ syncing: true });

    void api
      .patch<Partial<AlertPrefs>>("/push/preferences", { [key]: value })
      .then(({ data }) => {
        if (activeUserId !== targetUserId) return;
        const serverPrefs = normalizeAlertPrefs(data);
        const current = get().prefs;
        const merged: AlertPrefs = { ...current };
        for (const k of PREF_KEYS) {
          if (k === key ? keyVersions[k] === version : keyVersions[k] === 0 || inFlightSaves <= 1) {
            merged[k] = serverPrefs[k];
          }
        }
        writeCachedPrefs(merged);
        set((state) => ({ prefs: merged, hydratedForUser: targetUserId, syncRevision: state.syncRevision + 1 }));
      })
      .catch(() => {
        if (activeUserId !== targetUserId || keyVersions[key] !== version) return;
        const rolledBack = { ...get().prefs, [key]: prevValue };
        writeCachedPrefs(rolledBack);
        set({
          prefs: rolledBack,
          syncError: "Could not save alert preference. Please try again.",
        });
      })
      .finally(() => {
        inFlightSaves = Math.max(0, inFlightSaves - 1);
        if (activeUserId === targetUserId) {
          set({ syncing: inFlightSaves > 0 });
        }
      });
  },

  togglePref: (key) => {
    const nextValue = !get().prefs[key];
    get().setPref(key, nextValue);
    return nextValue;
  },

  hydrateFromServer: async (userId, options) => {
    if (!userId) return;
    if (activeUserId !== userId) {
      activeUserId = userId;
      for (const k of PREF_KEYS) keyVersions[k] = 0;
      const cached = await readCachedPrefs();
      if (cached && activeUserId === userId) {
        set({ prefs: cached });
      }
    }
    if (!options?.force && get().hydratedForUser === userId) return;
    if (inFlightHydration?.userId === userId) {
      return inFlightHydration.promise;
    }

    const startVersions = { ...keyVersions };
    set({ loading: true, syncError: null });
    const promise = api
      .get<Partial<AlertPrefs>>("/push/preferences")
      .then(({ data }) => {
        if (activeUserId !== userId) return;
        const serverPrefs = normalizeAlertPrefs(data);
        const current = get().prefs;
        const merged: AlertPrefs = { ...serverPrefs };
        for (const k of PREF_KEYS) {
          if (keyVersions[k] !== startVersions[k]) {
            merged[k] = current[k];
          }
        }
        writeCachedPrefs(merged);
        set({ prefs: merged, hydratedForUser: userId, loading: false, syncError: null });
      })
      .catch(() => {
        if (activeUserId !== userId) return;
        set({ loading: false });
      })
      .finally(() => {
        if (inFlightHydration?.promise === promise) {
          inFlightHydration = null;
        }
      });

    inFlightHydration = { userId, promise };
    return promise;
  },

  resetForLogout: () => {
    activeUserId = undefined;
    inFlightHydration = null;
    inFlightSaves = 0;
    for (const k of PREF_KEYS) keyVersions[k] = 0;
    clearCachedPrefs();
    set({
      prefs: { ...DEFAULT_ALERT_PREFS },
      hydratedForUser: undefined,
      loading: false,
      syncing: false,
      syncError: null,
      syncRevision: 0,
    });
  },
}));

export function classifyNotificationCategory(item: ClassifiableNotification): NotificationCategory {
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
  item: ClassifiableNotification,
  prefs: AlertPrefs = useNotificationPrefsStore.getState().prefs
): boolean {
  if (item.target?.listingAnnouncement) return true;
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
