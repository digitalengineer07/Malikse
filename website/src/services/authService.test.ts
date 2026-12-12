import axios, { AxiosError } from "axios";
import { afterEach, describe, expect, it, vi } from "vitest";
import api, { authService } from "./authService";
import { apiBaseUrl } from "./apiEnvironment";
import { useAuthStore } from "../store/authStore";

const originalAdapter = api.defaults.adapter;

afterEach(() => {
  api.defaults.adapter = originalAdapter;
  useAuthStore.getState().clearSession();
  vi.restoreAllMocks();
});

describe("website API and session", () => {
  it("keeps failed requests on the configured API and preserves the session", async () => {
    useAuthStore.getState().setTokens({ accessToken: "fixture-access", refreshToken: "cookie" });
    const adapter = vi.fn(async config => {
      expect(config.baseURL).toBe(apiBaseUrl);
      throw new AxiosError("Network Error", "ERR_NETWORK", config);
    });
    api.defaults.adapter = adapter;

    await expect(api.get("/visits")).rejects.toMatchObject({ code: "ERR_NETWORK" });
    expect(adapter).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState().accessToken).toBe("fixture-access");
  });

  it("refreshes cookie sessions against the configured API", async () => {
    useAuthStore.getState().setTokens({ accessToken: "expired", refreshToken: "cookie" });
    const refresh = vi.spyOn(axios, "post").mockResolvedValue({
      data: { accessToken: "renewed", refreshToken: "cookie" },
    });
    api.defaults.adapter = async config => {
      if (config.headers.Authorization === "Bearer expired") {
        throw new AxiosError("Unauthorized", undefined, config, undefined, {
          config, data: {}, status: 401, statusText: "Unauthorized", headers: {},
        });
      }
      expect(config.headers.Authorization).toBe("Bearer renewed");
      return { config, data: [], status: 200, statusText: "OK", headers: {} };
    };

    await api.get("/visits");
    expect(refresh).toHaveBeenCalledWith(`${apiBaseUrl}/auth/refresh`, {}, expect.objectContaining({ withCredentials: true }));
    expect(useAuthStore.getState().accessToken).toBe("renewed");
  });

  it("signs in and out through the same API", async () => {
    const user = { id: "fixture-user", role: "verifier" };
    const calls: string[] = [];
    api.defaults.adapter = async config => {
      expect(config.baseURL).toBe(apiBaseUrl);
      expect(config.withCredentials).toBe(true);
      calls.push(config.url || "");
      const data = config.url === "/auth/login" ? { user, accessToken: "new-access", refreshToken: "cookie" } : {};
      return { config, data, status: 200, statusText: "OK", headers: {} };
    };

    await expect(authService.login("fixture@example.test", "test-password")).resolves.toEqual(user);
    expect(useAuthStore.getState().authState).toBe("AUTHENTICATED");
    await authService.logout();
    expect(useAuthStore.getState().authState).toBe("NOT_AUTHENTICATED");
    expect(calls).toEqual(["/auth/login", "/auth/logout"]);
  });

  it("clears the local session when signing out during an outage", async () => {
    useAuthStore.getState().setTokens({ accessToken: "fixture-access", refreshToken: "cookie" });
    const adapter = vi.fn(async config => {
      expect(config.baseURL).toBe(apiBaseUrl);
      expect(config.url).toBe("/auth/logout");
      throw new AxiosError("Network Error", "ERR_NETWORK", config);
    });
    api.defaults.adapter = adapter;

    await authService.logout();
    expect(adapter).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState().authState).toBe("NOT_AUTHENTICATED");
    expect(useAuthStore.getState().accessToken).toBeNull();
  });
});
