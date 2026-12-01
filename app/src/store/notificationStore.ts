import { create } from "zustand";
import api from "../services/authService";
import { useAuthStore } from "./authStore";

export const useNotificationStore = create<{ userId?: string; unread: number }>(() => ({ unread: 0 }));

let latestRequest = 0;
let nextCountCheck = 0;
let failures = 0;
let countTimer: ReturnType<typeof setTimeout> | undefined;

// Chat reads can invalidate the same bell count.
export function scheduleNotificationCount() {
  if (countTimer) return;
  const actor = useAuthStore.getState().user?.id;
  if (!actor) return;
  countTimer = setTimeout(() => {
    countTimer = undefined;
    if (useAuthStore.getState().user?.id === actor) {
      nextCountCheck = Date.now() + 2000;
      void refreshNotificationCount();
    }
  }, Math.max(1200, nextCountCheck - Date.now()));
}

export async function refreshNotificationCount() {
  const { user, accessToken } = useAuthStore.getState();
  const request = ++latestRequest;
  if (!user || !accessToken) {
    useNotificationStore.setState({ userId: undefined, unread: 0 });
    return;
  }
  try {
    const { data } = await api.get<{ unread: number }>("/push/notifications/unread");
    failures = 0;
    if (request === latestRequest && useAuthStore.getState().user?.id === user.id) {
      useNotificationStore.setState({ userId: user.id, unread: data.unread });
    }
  } catch {
    // Retry failures only; a healthy idle session makes no repeated count requests.
    if (request === latestRequest && useAuthStore.getState().user?.id === user.id && failures++ < 3) {
      nextCountCheck = Date.now() + 2000 * 2 ** failures;
      scheduleNotificationCount();
    }
  }
}

useAuthStore.subscribe((state, previous) => {
  if (state.user?.id === previous.user?.id) return;
  latestRequest++; failures = 0; nextCountCheck = 0;
  clearTimeout(countTimer); countTimer = undefined;
  useNotificationStore.setState({ userId: state.user?.id, unread: 0 });
});
