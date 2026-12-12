import { describe, expect, it } from "vitest";
import { biharAreaFactors, PATNA_KATTHA_SQFT, readPositiveNumber } from "./biharArea";

describe("Bihar area conversion", () => {
  it("converts two Patna Kattha without rounding square feet to an integer", () => {
    const factors = biharAreaFactors(PATNA_KATTHA_SQFT);
    expect(2 * factors.kattha).toBe(2722.5);
    expect((2 * factors.kattha) / factors.decimal).toBeCloseTo(6.25);
  });

  it("uses the local Kattha factor for traditional units only", () => {
    expect(biharAreaFactors(1600)).toMatchObject({ kattha: 1600, dhur: 80, bigha: 32000, decimal: 435.6, acre: 43560 });
  });

  it.each(["", "0", "-2", "2x", "1e3"])("rejects invalid input %s", (input) => {
    expect(readPositiveNumber(input)).toBeUndefined();
  });

  it("accepts fractional measurements", () => {
    expect(readPositiveNumber(".25")).toBe(0.25);
  });
});
