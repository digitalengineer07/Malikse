import { AppState } from "react-native";
import api from "./authService";
import { useAuthStore } from "../store/authStore";

export type LiveEvent = { type: "sync" | "notification" | "inbox.changed" | "conversation.changed" | "preferences.changed";
  eventId?: string; target?: { kind: string; id: string }; item?: {
    id: string; title: string; body: string; createdAt: string; readAt?: string; transient?: boolean; eventType?: string;
    target: { kind: "inquiry" | "deal" | "property" | "listings" | "site_visit" | "kyc" | "verifier_kyc"; id: string } | null;
  } };
const listeners = new Set<(event: LiveEvent) => void>();
export function onLiveEvent(listener: (event: LiveEvent) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function emit(event: LiveEvent) { for (const listener of listeners) listener(event); }

let realtimeUnavailableUntil = 0;
let realtimeUnavailableOrigin = "";

// Owned by RootLayout, shared by every screen. No network work on idle connections.
export function startLiveSession(userId: string) {
  let stopped = false;
  let socket: WebSocket | undefined;
  let connecting = false;
  let generation = 0;
  let failures = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  const seen = new Set<string>();
  const origin = String(api.defaults.baseURL || "").replace(/\/$/, "");
  if (realtimeUnavailableOrigin !== origin) {
    realtimeUnavailableOrigin = origin;
    realtimeUnavailableUntil = 0;
  }
  const active = () => !stopped && Date.now() >= realtimeUnavailableUntil
    && useAuthStore.getState().user?.id === userId
    && Boolean(useAuthStore.getState().accessToken) && (AppState.currentState == null || AppState.currentState === "active");
  const schedule = () => {
    clearTimeout(retry);
    if (active()) retry = setTimeout(() => void connect(), Math.min(60000, 1000 * 2 ** Math.min(failures++, 6)) * (0.5 + Math.random()));
  };
  const disconnect = () => {
    generation++; connecting = false;
    clearTimeout(retry); clearTimeout(deadline);
    const old = socket; socket = undefined; old?.close();
  };
  async function connect() {
    if (!active() || connecting || socket) return;
    connecting = true;
    const attempt = ++generation;
    try {
      const { data } = await api.post<{ ticket: string }>("/push/realtime-ticket", {}, { timeout: 8000 });
      if (attempt !== generation || !active()) return;
      const base = process.env.EXPO_PUBLIC_REALTIME_URL || `${String(api.defaults.baseURL).replace(/\/$/, "")}/live`;
      const current = new WebSocket(base.replace(/^http/, "ws"));
      socket = current;
      deadline = setTimeout(() => current.close(), 12000);
      current.onopen = () => { if (attempt === generation) current.send(JSON.stringify({ ticket: data.ticket })); };
      current.onmessage = message => {
        if (attempt !== generation || !active()) return;
        try {
          const event = JSON.parse(String(message.data)) as LiveEvent;
          if (!["sync", "notification", "inbox.changed", "conversation.changed", "preferences.changed"].includes(event.type)) return;
          if (event.type === "sync") { failures = 0; clearTimeout(deadline); }
          if (event.eventId) {
            if (seen.has(event.eventId)) return;
            seen.add(event.eventId);
            if (seen.size > 512) seen.delete(seen.values().next().value!);
          }
          emit(event);
        } catch { /* Invalid frames do not change local data. */ }
      };
      current.onerror = () => current.close();
      current.onclose = () => {
        if (socket !== current) return;
        socket = undefined; clearTimeout(deadline); schedule();
      };
    } catch (error: any) {
      const status = error?.response?.status;
      if (status === 503 || status === 404 || status === 403) {
        // Live updates are intentionally disabled or unavailable on this server; avoid retry storm.
        realtimeUnavailableUntil = Date.now() + 5 * 60_000;
        clearTimeout(retry);
        return;
      }
      if (attempt === generation) schedule();
    }
    finally { if (attempt === generation) connecting = false; }
  }
  const state = AppState.addEventListener("change", value => {
    if (value === "active") void connect(); else disconnect();
  });
  void connect();
  return () => { stopped = true; disconnect(); state.remove(); seen.clear(); };
}
