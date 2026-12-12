import { create } from "zustand";
import type { AuthTokens, UserProfile, UserRole } from "../types/auth.types";
import { apiBaseUrl, canRestoreUnscopedSession } from "../services/apiEnvironment";
import { useUserListingsStore } from "./userListingsStore";

const sessionKey = "malikse_session";
type AuthState = "NOT_AUTHENTICATED" | "AUTHENTICATED" | "LOADING";

interface AuthStore {
  user: UserProfile | null;
  accessToken: string | null;
  refreshToken: string | null;
  authState: AuthState;
  hydrated: boolean;
  role: UserRole | null;
  hydrateSession: () => Promise<void>;
  setUser: (user: UserProfile | null) => void;
  setTokens: (tokens: AuthTokens) => void;
  setAuthState: (state: AuthState) => void;
  clearSession: () => void;
}

function readWebSession(): Partial<AuthStore> | null {
  // Retire persistent bearer credentials; browser sessions now end with the tab.
  try { for (const key of [sessionKey, "malikse_access", "malikse_refresh", "malikse_user"]) localStorage.removeItem(key); } catch {}
  if (typeof sessionStorage === "undefined") return null;
  try {
    const saved = sessionStorage.getItem(sessionKey);
    if (saved) {
      const session = JSON.parse(saved);
      if (
        session?.accessToken?.startsWith("dummy_") ||
        session?.user?.id === "demo_id" ||
        (session?.apiBaseUrl !== apiBaseUrl && !(session?.apiBaseUrl == null && canRestoreUnscopedSession))
      ) {
        sessionStorage.removeItem(sessionKey);
        sessionStorage.removeItem("malikse_access");
        sessionStorage.removeItem("malikse_refresh");
        sessionStorage.removeItem("malikse_user");
        return null;
      }
      return session;
    }
    if (!canRestoreUnscopedSession) return null;
    const accessToken = JSON.parse(sessionStorage.getItem("malikse_access") || "null");
    const refreshToken = JSON.parse(sessionStorage.getItem("malikse_refresh") || "null");
    const user = JSON.parse(sessionStorage.getItem("malikse_user") || "null");
    return accessToken && !accessToken.startsWith("dummy_") && user && user.id !== "demo_id" ? { accessToken, refreshToken, user } : null;
  } catch { return null; }
}

const savedWebSession = readWebSession();
function saveSession(state: AuthStore) {
  try {
    if (state.user && state.accessToken) sessionStorage.setItem(sessionKey, JSON.stringify({ apiBaseUrl, user: state.user, accessToken: state.accessToken, refreshToken: state.refreshToken }));
    else sessionStorage.removeItem(sessionKey);
    ["malikse_access", "malikse_refresh", "malikse_user"].forEach(key => sessionStorage.removeItem(key));
  } catch { /* Private browsing may disable storage. */ }
}

export const useAuthStore = create<AuthStore>((set, get) => ({
  user: savedWebSession?.user ?? null,
  accessToken: savedWebSession?.accessToken ?? null,
  refreshToken: savedWebSession?.refreshToken ?? null,
  authState: savedWebSession?.user && savedWebSession?.accessToken ? "AUTHENTICATED" : "NOT_AUTHENTICATED",
  hydrated: true,
  role: savedWebSession?.user?.role ?? null,
  hydrateSession: async () => {},
  setUser: (user) => {
    set({ user, role: user?.role ?? null });
    saveSession(get());
  },
  setTokens: ({ accessToken, refreshToken }) => {
    set({ accessToken, refreshToken });
    saveSession(get());
  },
  setAuthState: (authState) => set({ authState }),
  clearSession: () => {
    set({ user: null, accessToken: null, refreshToken: null, authState: "NOT_AUTHENTICATED", role: null, hydrated: true });
    saveSession(get());
    try {
      useUserListingsStore.getState().reset();
    } catch {}
  },
}));
