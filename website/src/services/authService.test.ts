import { describe, expect, it } from "vitest";
import { isLocalDevFallbackEligible } from "./authService";

describe("authService local backend fallback", () => {
  it("enables fallback in dev when localhost backend is unreachable", () => {
    expect(
      isLocalDevFallbackEligible(
        { config: { baseURL: "http://localhost:5000", url: "/recommendations?mode=new" }, code: "ERR_NETWORK" },
        true
      )
    ).toBe(true);

    expect(
      isLocalDevFallbackEligible(
        { config: { baseURL: "http://127.0.0.1:5000", url: "/recommendations?mode=trending" }, code: "ERR_NETWORK" },
        true
      )
    ).toBe(true);
  });

  it("skips fallback when disabled, already retried, cancelled, HTTP response received, or remote baseURL", () => {
    expect(
      isLocalDevFallbackEligible(
        { config: { baseURL: "http://localhost:5000" }, code: "ERR_NETWORK" },
        false
      )
    ).toBe(false);

    expect(
      isLocalDevFallbackEligible(
        { config: { baseURL: "http://localhost:5000", _fallbackRetried: true }, code: "ERR_NETWORK" },
        true
      )
    ).toBe(false);

    expect(
      isLocalDevFallbackEligible(
        { config: { baseURL: "http://localhost:5000" }, code: "ERR_CANCELED" },
        true
      )
    ).toBe(false);

    expect(
      isLocalDevFallbackEligible(
        { config: { baseURL: "http://localhost:5000" }, response: { status: 500 } },
        true
      )
    ).toBe(false);

    expect(
      isLocalDevFallbackEligible(
        { config: { baseURL: "https://server.malikse.com" }, code: "ERR_NETWORK" },
        true
      )
    ).toBe(false);
  });
});
