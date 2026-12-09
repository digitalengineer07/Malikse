import { describe, expect, it } from "vitest";
import { formatExploreArea, type ExploreAreaUnit } from "./exploreArea";

describe("formatExploreArea", () => {
  it.each<[ExploreAreaUnit, string]>([
    ["Kattha", "20.0 Kattha"],
    ["Sq.Ft.", "27,225 sq ft"],
    ["Decimal", "62.5 Decimal"],
    ["Bigha", "1.00 Bigha"],
  ])("converts the same area to %s", (unit, label) => {
    expect(formatExploreArea(27225, unit)).toBe(label);
  });

  it.each([undefined, 0, -1, Number.NaN, Infinity])("reports an unavailable area for %s", (area) => {
    expect(formatExploreArea(area, "Kattha")).toBe("Area unavailable");
  });
});
