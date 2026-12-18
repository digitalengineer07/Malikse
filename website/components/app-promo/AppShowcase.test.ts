import { describe, expect, it } from "vitest";
import { isHomePathname, shouldOpenHomeShowcasePopup } from "./AppShowcase";

describe("AppShowcase refresh popup trigger logic", () => {
  it("recognizes / and /home (with optional trailing slash) as home paths", () => {
    expect(isHomePathname("/")).toBe(true);
    expect(isHomePathname("/home")).toBe(true);
    expect(isHomePathname("/home/")).toBe(true);
    expect(isHomePathname("/search")).toBe(false);
    expect(isHomePathname("/messages")).toBe(false);
    expect(isHomePathname("/support")).toBe(false);
  });

  it("opens only when refreshed directly from the home page and not after switching routes", () => {
    expect(
      shouldOpenHomeShowcasePopup({
        currentPathname: "/home",
        initialPathname: "/home",
        navigationType: "reload",
        hasConsumed: false,
      })
    ).toBe(true);

    expect(
      shouldOpenHomeShowcasePopup({
        currentPathname: "/",
        initialPathname: "/",
        navigationType: "reload",
        hasConsumed: false,
      })
    ).toBe(true);

    // Not a browser refresh
    expect(
      shouldOpenHomeShowcasePopup({
        currentPathname: "/home",
        initialPathname: "/home",
        navigationType: "navigate",
        hasConsumed: false,
      })
    ).toBe(false);

    // Refreshed on Chats (/messages) or Explore (/search), then navigated to /home
    expect(
      shouldOpenHomeShowcasePopup({
        currentPathname: "/home",
        initialPathname: "/messages",
        navigationType: "reload",
        hasConsumed: false,
      })
    ).toBe(false);

    expect(
      shouldOpenHomeShowcasePopup({
        currentPathname: "/home",
        initialPathname: "/search",
        navigationType: "reload",
        hasConsumed: false,
      })
    ).toBe(false);

    // Switching back to /home after visiting another tab/page
    expect(
      shouldOpenHomeShowcasePopup({
        currentPathname: "/home",
        initialPathname: "/home",
        navigationType: "reload",
        hasConsumed: true,
      })
    ).toBe(false);

    // Disabled on mobile viewports (< 768px)
    expect(
      shouldOpenHomeShowcasePopup({
        currentPathname: "/home",
        initialPathname: "/home",
        navigationType: "reload",
        hasConsumed: false,
        viewportWidth: 390,
      })
    ).toBe(false);

    // Still enabled on tablet/desktop viewports (>= 768px)
    expect(
      shouldOpenHomeShowcasePopup({
        currentPathname: "/home",
        initialPathname: "/home",
        navigationType: "reload",
        hasConsumed: false,
        viewportWidth: 1024,
      })
    ).toBe(true);
  });
});
