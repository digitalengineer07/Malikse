import { describe, expect, it } from "vitest";
import { getEnvGoogleClientId, normalizeGoogleClientId } from "./googleIdentity";

describe("googleIdentity helpers", () => {
  it("normalizes quoted client IDs and rejects placeholders", () => {
    expect(
      normalizeGoogleClientId(
        '  "83810277051-8q91obv7p3cmoamrpu9k81asnafblspk.apps.googleusercontent.com"  '
      )
    ).toBe("83810277051-8q91obv7p3cmoamrpu9k81asnafblspk.apps.googleusercontent.com");

    expect(normalizeGoogleClientId("")).toBeNull();
    expect(normalizeGoogleClientId("   ")).toBeNull();
    expect(normalizeGoogleClientId("your-client-id")).toBeNull();
    expect(normalizeGoogleClientId("YOUR_GOOGLE_CLIENT_ID")).toBeNull();
    expect(normalizeGoogleClientId("short")).toBeNull();
  });

  it("reads client ID from environment cleanly without throwing", () => {
    const val = getEnvGoogleClientId();
    expect(val === null || typeof val === "string").toBe(true);
  });
});
