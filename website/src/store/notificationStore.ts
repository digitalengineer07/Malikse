import { create } from "zustand";
import {
  notificationService,
  resolveNotificationRoute,
  type NotificationItem,
} from "../services/notificationService";
import {
  isNotificationCategoryAllowed,
  useNotificationPrefsStore,
} from "../utils/notificationPrefs";
import { useAuthStore } from "./authStore";

interface NotificationStoreState {
  userId?: string;
  unread: number;
  lastFetchedAt: number;
  toasts: NotificationItem[];
  lastReadEvent: { id: string; readAt: string } | null;
}

export const useNotificationStore = create<NotificationStoreState>(() => ({
  userId: undefined,
  unread: 0,
  lastFetchedAt: 0,
  toasts: [],
  lastReadEvent: null,
}));

const MAX_SEEN_IDS = 200;
const MAX_ACTIVE_TOASTS = 3;

let latestRequest = 0;
let retryCount = 0;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let inFlightPromise: Promise<void> | null = null;
let inFlightUserId: string | undefined;

let baselineReadyForUser: string | undefined;
let lastKnownUnread = 0;
const seenNotificationIds = new Set<string>();

function rememberSeenId(id: string) {
  if (seenNotificationIds.has(id)) return;
  seenNotificationIds.add(id);
  if (seenNotificationIds.size > MAX_SEEN_IDS) {
    const oldest = seenNotificationIds.values().next().value;
    if (oldest) seenNotificationIds.delete(oldest);
  }
}

export function dismissNotificationToast(id: string) {
  useNotificationStore.setState((state) => ({
    toasts: state.toasts.filter((item) => item.id !== id),
  }));
}

export function markNotificationReadLocally(id: string, expectedUserId?: string) {
  const readAt = new Date().toISOString();
  rememberSeenId(id);
  useNotificationStore.setState((state) => {
    if (expectedUserId && state.userId !== expectedUserId) return state;
    return {
      unread: Math.max(0, state.unread - 1),
      toasts: state.toasts.filter((item) => item.id !== id),
      lastReadEvent: { id, readAt },
    };
  });
}

export function decrementNotificationUnread(expectedUserId?: string) {
  useNotificationStore.setState((state) => {
    if (expectedUserId && state.userId !== expectedUserId) return state;
    return { unread: Math.max(0, state.unread - 1) };
  });
}

export function recordKnownNotifications(items: NotificationItem[]) {
  for (const item of items) {
    rememberSeenId(item.id);
  }
}

async function checkForNewUnreadToasts(targetUserId: string, isInitialBaseline: boolean) {
  try {
    const page = await notificationService.list({ unread: true });
    if (useAuthStore.getState().user?.id !== targetUserId) return;

    if (isInitialBaseline) {
      for (const item of page.items) rememberSeenId(item.id);
      baselineReadyForUser = targetUserId;
      return;
    }

    const freshItems: NotificationItem[] = [];
    for (const item of page.items) {
      if (!seenNotificationIds.has(item.id)) {
        rememberSeenId(item.id);
        freshItems.push(item);
      }
    }

    if (freshItems.length > 0) {
      const prefs = useNotificationPrefsStore.getState().prefs;
      if (!prefs.push) return;
      const allowedItems = freshItems.filter((item) =>
        isNotificationCategoryAllowed(item, prefs)
      );
      if (allowedItems.length === 0) return;

      // Also surface a native browser notification when the tab is in the background.
      if (
        typeof window !== "undefined" &&
        typeof document !== "undefined" &&
        document.visibilityState === "hidden" &&
        "Notification" in window &&
        window.Notification.permission === "granted"
      ) {
        const userRole = useAuthStore.getState().user?.role;
        for (const item of allowedItems.slice(0, 2)) {
          try {
            const browserNotif = new window.Notification(item.title, {
              body: item.body,
              tag: `malikse-${item.id}`,
            });
            browserNotif.onclick = () => {
              window.focus();
              const target = resolveNotificationRoute(item.target, userRole);
              if (target) window.location.assign(target);
              browserNotif.close();
            };
          } catch {
            // Browser denied or blocked notification popup.
          }
        }
      }

      useNotificationStore.setState((state) => {
        if (state.userId !== targetUserId) return state;
        const existing = new Set(state.toasts.map((t) => t.id));
        const additions = allowedItems.filter((t) => !existing.has(t.id));
        if (additions.length === 0) return state;
        return {
          toasts: [...additions, ...state.toasts].slice(0, MAX_ACTIVE_TOASTS),
        };
      });
    }
  } catch {
    // Keep silent; unread count already succeeded and next poll will retry.
  }
}

export async function refreshNotificationCount(options?: {
  force?: boolean;
  detectToasts?: boolean;
}): Promise<void> {
  const { user, accessToken, authState } = useAuthStore.getState();
  if (authState !== "AUTHENTICATED" || !user?.id || !accessToken) {
    latestRequest += 1;
    clearTimeout(retryTimer);
    retryTimer = undefined;
    baselineReadyForUser = undefined;
    lastKnownUnread = 0;
    seenNotificationIds.clear();
    useNotificationStore.setState({
      userId: undefined,
      unread: 0,
      lastFetchedAt: 0,
      toasts: [],
      lastReadEvent: null,
    });
    return;
  }

  const current = useNotificationStore.getState();
  if (
    !options?.force &&
    current.userId === user.id &&
    Date.now() - current.lastFetchedAt < 4_000
  ) {
    return;
  }

  if (inFlightPromise && inFlightUserId === user.id) {
    return inFlightPromise;
  }

  const request = ++latestRequest;
  const targetUserId = user.id;
  inFlightUserId = targetUserId;

  const task = notificationService
    .unreadCount()
    .then(async (unread) => {
      retryCount = 0;
      clearTimeout(retryTimer);
      retryTimer = undefined;
      if (request !== latestRequest || useAuthStore.getState().user?.id !== targetUserId) {
        return;
      }

      const prevUnread = lastKnownUnread;
      const isInitial = baselineReadyForUser !== targetUserId;
      lastKnownUnread = unread;

      useNotificationStore.setState({
        userId: targetUserId,
        unread,
        lastFetchedAt: Date.now(),
      });

      if (options?.detectToasts !== false) {
        if (isInitial) {
          if (unread > 0) {
            await checkForNewUnreadToasts(targetUserId, true);
          } else {
            baselineReadyForUser = targetUserId;
          }
        } else if (unread > prevUnread) {
          await checkForNewUnreadToasts(targetUserId, false);
        }
      }
    })
    .catch(() => {
      if (
        request === latestRequest &&
        useAuthStore.getState().user?.id === targetUserId &&
        retryCount < 3
      ) {
        retryCount += 1;
        clearTimeout(retryTimer);
        retryTimer = setTimeout(() => {
          retryTimer = undefined;
          void refreshNotificationCount({ force: true, detectToasts: options?.detectToasts });
        }, 2_000 * 2 ** retryCount);
      }
    })
    .finally(() => {
      if (inFlightUserId === targetUserId) {
        inFlightPromise = null;
        inFlightUserId = undefined;
      }
    });

  inFlightPromise = task;
  return task;
}

useAuthStore.subscribe((state, previous) => {
  if (state.user?.id === previous.user?.id && state.authState === previous.authState) return;
  latestRequest += 1;
  retryCount = 0;
  clearTimeout(retryTimer);
  retryTimer = undefined;
  inFlightPromise = null;
  inFlightUserId = undefined;
  baselineReadyForUser = undefined;
  lastKnownUnread = 0;
  seenNotificationIds.clear();
  useNotificationStore.setState({
    userId: state.authState === "AUTHENTICATED" ? state.user?.id : undefined,
    unread: 0,
    lastFetchedAt: 0,
    toasts: [],
    lastReadEvent: null,
  });
});
