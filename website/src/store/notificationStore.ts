import { create } from "zustand";
import { notificationService } from "../services/notificationService";
import { useAuthStore } from "./authStore";

interface NotificationStoreState {
  userId?: string;
  unread: number;
  lastFetchedAt: number;
}

export const useNotificationStore = create<NotificationStoreState>(() => ({
  userId: undefined,
  unread: 0,
  lastFetchedAt: 0,
}));

let latestRequest = 0;
let retryCount = 0;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let inFlightPromise: Promise<void> | null = null;
let inFlightUserId: string | undefined;

export function decrementNotificationUnread(expectedUserId?: string) {
  useNotificationStore.setState((state) => {
    if (expectedUserId && state.userId !== expectedUserId) return state;
    return { unread: Math.max(0, state.unread - 1) };
  });
}

export async function refreshNotificationCount(options?: { force?: boolean }): Promise<void> {
  const { user, accessToken, authState } = useAuthStore.getState();
  if (authState !== "AUTHENTICATED" || !user?.id || !accessToken) {
    latestRequest += 1;
    clearTimeout(retryTimer);
    retryTimer = undefined;
    useNotificationStore.setState({ userId: undefined, unread: 0, lastFetchedAt: 0 });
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
    .then((unread) => {
      retryCount = 0;
      clearTimeout(retryTimer);
      retryTimer = undefined;
      if (request === latestRequest && useAuthStore.getState().user?.id === targetUserId) {
        useNotificationStore.setState({
          userId: targetUserId,
          unread,
          lastFetchedAt: Date.now(),
        });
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
          void refreshNotificationCount({ force: true });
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
  useNotificationStore.setState({
    userId: state.authState === "AUTHENTICATED" ? state.user?.id : undefined,
    unread: 0,
    lastFetchedAt: 0,
  });
});
