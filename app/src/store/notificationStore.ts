import { create } from "zustand";
import api from "../services/authService";
import type { LiveEvent } from "../services/realtime";
import { useAuthStore } from "./authStore";

type LiveNotification = NonNullable<LiveEvent["item"]>;

export const useNotificationStore = create<{
  userId?: string;
  unread: number;
  storedUnread: number;
  liveItems: LiveNotification[];
}>(() => ({ unread: 0, storedUnread: 0, liveItems: [] }));

function updateLiveItems(update: (items: LiveNotification[]) => LiveNotification[]) {
  useNotificationStore.setState(state => {
    const liveItems = update(state.liveItems);
    return { liveItems, unread: state.storedUnread + liveItems.filter(item => !item.readAt).length };
  });
}

export function receiveLiveNotification(userId: string, item: LiveNotification) {
  if (useAuthStore.getState().user?.id !== userId) return;
  updateLiveItems(items => items.some(row => row.id === item.id) ? items : [item, ...items].slice(0, 100));
}

export function readLiveNotification(id: string) {
  const readAt = new Date().toISOString();
  updateLiveItems(items => items.map(item => item.id === id ? { ...item, readAt } : item));
}


export function readLiveChatNotifications(inquiryId: string, through: string) {
  const watermark = Date.parse(through);
  updateLiveItems(items => items.map(item => !item.readAt && item.target?.kind === "inquiry"
    && item.target.id === inquiryId && item.eventType !== "property.sold" && item.eventType !== "deal.closed"
    && Date.parse(item.createdAt) <= watermark ? { ...item, readAt: through } : item));
}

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
    useNotificationStore.setState({ userId: undefined, unread: 0, storedUnread: 0, liveItems: [] });
    return;
  }
  try {
    const { data } = await api.get<{ unread: number }>("/push/notifications/unread");
    failures = 0;
    if (request === latestRequest && useAuthStore.getState().user?.id === user.id) {
      useNotificationStore.setState(state => ({ userId: user.id, storedUnread: data.unread,
        unread: data.unread + state.liveItems.filter(item => !item.readAt).length }));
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
  useNotificationStore.setState({ userId: state.user?.id, unread: 0, storedUnread: 0, liveItems: [] });
});
