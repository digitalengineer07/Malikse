import { describe, expect, it, vi } from "vitest";
import { resolveScrollArrowDirection, scrollTargetTo } from "./WebFooter";

describe("resolveScrollArrowDirection", () => {
  it("stays downward from top through mid-page until reaching the bottom, then flips upward until reaching top", () => {
    const max = 2000;

    // Starts at top pointing down
    expect(resolveScrollArrowDirection(0, max, null)).toBe("down");

    // Scrolling halfway down keeps pointing down
    expect(resolveScrollArrowDirection(1000, max, "down")).toBe("down");

    // Reaches bottom -> shifts to upward
    expect(resolveScrollArrowDirection(1990, max, "down")).toBe("up");
    expect(resolveScrollArrowDirection(2000, max, "down")).toBe("up");

    // Scrolling halfway up from bottom keeps pointing up
    expect(resolveScrollArrowDirection(1000, max, "up")).toBe("up");

    // Reaches top -> shifts back to downward
    expect(resolveScrollArrowDirection(10, max, "up")).toBe("down");
    expect(resolveScrollArrowDirection(0, max, "up")).toBe("down");
  });

  it("hides button when the page has no meaningful scroll range", () => {
    expect(resolveScrollArrowDirection(0, 10, null)).toBeNull();
  });
});

describe("scrollTargetTo", () => {
  it("bypasses react-native-web ScrollView .scrollTo overrides and uses native Element.prototype.scrollTo", () => {
    const nativeCalls: Array<{ target: unknown; opts: any }> = [];
    const origElement = (globalThis as any).Element;
    function FakeElement() {}
    FakeElement.prototype.scrollTo = function (opts: any) {
      nativeCalls.push({ target: this, opts });
    };
    (globalThis as any).Element = FakeElement;

    try {
      const rnwOverride = vi.fn();
      const fakeContainer = Object.assign(Object.create(FakeElement.prototype), {
        scrollTo: rnwOverride,
        scroll: vi.fn(),
        scrollTop: 0,
      }) as unknown as HTMLElement;

      scrollTargetTo(fakeContainer, 2400, "smooth");

      expect(rnwOverride).not.toHaveBeenCalled();
      expect(nativeCalls).toEqual([{ target: fakeContainer, opts: { top: 2400, behavior: "smooth" } }]);
    } finally {
      (globalThis as any).Element = origElement;
    }
  });
});
