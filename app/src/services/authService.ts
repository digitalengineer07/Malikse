import axios, { isAxiosError, create as createAxios } from "axios";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { useAuthStore } from "../store/authStore";
import type { UserProfile } from "../types/auth.types";
import { invalidatePropertySearch } from "./searchCache";

const configuredApiUrl = process.env.EXPO_PUBLIC_API_BASE_URL || process.env.EXPO_PUBLIC_API_URL || "http://localhost:5000";
function resolveApiUrl() {
  if (!__DEV__ && Platform.OS !== "web") return "https://server.malikse.com";
  if (Platform.OS === "web" || !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(configuredApiUrl)) {
    return configuredApiUrl;
  }
  const hostUri = Constants.expoConfig?.hostUri || Constants.expoGoConfig?.debuggerHost;
  const expoHost = hostUri?.split(":")[0];
  const host = expoHost && expoHost !== "localhost" ? expoHost : Platform.OS === "android" ? "10.0.2.2" : "localhost";
  return configuredApiUrl.replace(/localhost|127\.0\.0\.1/, host);
}
const API_URL = resolveApiUrl();

const api = createAxios({ baseURL: API_URL, timeout: 15000, ...(Platform.OS === "web" ? { withCredentials: true, headers: { "X-Session-Mode": "cookie" } } : {}) });

let isRefreshing = false;
let failedQueue: any[] = [];

const processQueue = (error: any, token: string | null = null) => {
  failedQueue.forEach(prom => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken;
  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => {
    if (Array.isArray(response.data)) (response.data as any).nextCursor = response.headers["x-next-cursor"] || undefined;
    if (["post", "patch", "put", "delete"].includes(response.config.method || "") && /^\/(properties|verification|admin)\b/.test(response.config.url || "")) invalidatePropertySearch();
    return response;
  },
  async (error) => {
    const originalRequest = error.config;
    // This readiness response is sent before handlers run, so replay is safe.
    if (originalRequest && error.response?.status === 503 &&
        error.response?.data?.message === "Service is initializing. Please try again shortly." &&
        (originalRequest._startupRetries || 0) < 4) {
      originalRequest._startupRetries = (originalRequest._startupRetries || 0) + 1;
      await new Promise(resolve => setTimeout(resolve, originalRequest._startupRetries * 1000));
      if (originalRequest.signal?.aborted) return Promise.reject(error);
      return api(originalRequest);
    }
    
    if (error.response?.status === 401 && originalRequest && !originalRequest._retry && !["/auth/login", "/auth/register", "/auth/register/verify", "/auth/refresh"].includes(originalRequest.url)) {
      
      originalRequest._retry = true;
      if (isRefreshing) {
        if (failedQueue.length >= 100) return Promise.reject(error);
        return new Promise(function(resolve, reject) {
          failedQueue.push({ resolve, reject });
        }).then(token => {
          originalRequest.headers.Authorization = 'Bearer ' + token;
          return api(originalRequest);
        }).catch(err => {
          return Promise.reject(err);
        });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      const refreshToken = useAuthStore.getState().refreshToken;
      const previousAccess = useAuthStore.getState().accessToken;
      if (!refreshToken) {
        useAuthStore.getState().clearSession();
        isRefreshing = false;
        processQueue(error);
        return Promise.reject(error);
      }

      try {
        const { data } = await axios.post(`${API_URL}/auth/refresh`, Platform.OS === "web" ? {} : { refreshToken }, { timeout: 10000, ...(Platform.OS === "web" ? { withCredentials: true, headers: { "X-Session-Mode": "cookie" } } : {}) });
        if (useAuthStore.getState().refreshToken !== refreshToken || useAuthStore.getState().accessToken !== previousAccess) throw new Error("Session changed during refresh");
        if (typeof data?.accessToken !== "string" || !data.accessToken ||
            (Platform.OS !== "web" && (typeof data.refreshToken !== "string" || !data.refreshToken))) {
          throw new axios.AxiosError("Invalid session renewal response", "ERR_BAD_RESPONSE");
        }
        
        useAuthStore.getState().setTokens({ 
          accessToken: data.accessToken, 
          refreshToken: data.refreshToken 
        });
        if (data.user) useAuthStore.getState().setUser(data.user);

        originalRequest.headers.Authorization = 'Bearer ' + data.accessToken;
        
        processQueue(null, data.accessToken);
        return api(originalRequest);
      } catch (err) {
        processQueue(err, null);
        if (isAxiosError(err) && [401, 403].includes(err.response?.status || 0) && useAuthStore.getState().refreshToken === refreshToken) useAuthStore.getState().clearSession();
        return Promise.reject(err);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);

export interface RegisterPayload {
  name: string;
  password: string;
  method: "mobile" | "email";
  role?: "user" | "agent";
  mobile?: string;
  email?: string;
  termsAccepted?: boolean;
}

export interface RegisterResponse {
  testOnly?: boolean;
  resumed?: boolean;
  message?: string;
  challengeId?: string;
  channel?: "mobile" | "email";
  expiresInSeconds?: number;
  resendAfterSeconds: number;
}

export const authService = {
  async register(payload: RegisterPayload): Promise<RegisterResponse> {
    const res = await api.post("/auth/register", payload);
    return res.data;
  },

  async resendRegistration(challengeId: string): Promise<RegisterResponse> {
    return (await api.post("/auth/register/resend", { challengeId })).data;
  },

  async verifyRegistration(identifier: string, challengeId: string, code: string): Promise<UserProfile> {
    const res = await api.post("/auth/register/verify", { identifier, challengeId, code });
    const { accessToken, refreshToken, user } = res.data;
    useAuthStore.getState().setTokens({ accessToken, refreshToken });
    useAuthStore.getState().setUser(user);
    useAuthStore.getState().setAuthState("AUTHENTICATED");
    return user;
  },

  async login(identifier: string, password: string, portal?: "client" | "staff"): Promise<UserProfile> {
    const res = await api.post("/auth/login", { identifier, password, ...(portal ? { portal } : {}) });
    const { accessToken, refreshToken, user } = res.data;
    
    useAuthStore.getState().setTokens({ accessToken, refreshToken });
    useAuthStore.getState().setUser(user);
    useAuthStore.getState().setAuthState("AUTHENTICATED");
    
    return user;
  },

  async completeDemoKyc() {
    const { accessToken, user } = useAuthStore.getState();
    if (!user || !["user", "agent"].includes(user.role) || !accessToken) throw new Error("Sign in as a Client or Agent first");
    await api.post("/auth/kyc/demo");
    useAuthStore.getState().setUser({ ...user, demoKycComplete: true });
  },

  async getMe() {
    const actor = useAuthStore.getState().user?.id;
    const res = await api.get("/auth/me");
    if (typeof res.data?.id !== "string" || (actor && res.data.id !== actor) || useAuthStore.getState().user?.id !== actor) {
      throw new Error("Invalid account response or session changed");
    }
    let nextUser = res.data;
    if (nextUser.termsAcceptedAt === undefined) {
      const { readLocalTermsAcceptance } = await import("./userService");
      const localAccepted = await readLocalTermsAcceptance(nextUser.id);
      if (localAccepted) nextUser = { ...nextUser, termsAcceptedAt: localAccepted };
    }
    useAuthStore.getState().setUser(nextUser);
    useAuthStore.getState().setAuthState("AUTHENTICATED");
    return nextUser;
  },

  async logout() {
    const actor = useAuthStore.getState().user?.id;
    try {
      if (actor) await import("./pushNotifications").then(({ unregisterPushDevice }) => unregisterPushDevice(actor))
        .catch(() => console.warn("[Device alerts] Device removal deferred"));
      // Best effort backend logout to invalidate refresh token
      await api.post("/auth/logout", undefined, { timeout: 10000 });
    } catch {
      console.warn("Backend logout failed, clearing local session anyway.");
    } finally {
      if (actor) {
        await import("../features/chat/chatDelivery").then(({ discardChatOutbox }) => discardChatOutbox(actor))
          .catch(() => console.warn("Could not clear queued messages on logout."));
      }
      useAuthStore.getState().clearSession();
    }
  }
};

export default api;
