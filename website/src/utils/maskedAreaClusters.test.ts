import { describe, expect, it } from "vitest";
import type { Property } from "../types/property.types";
import { buildApproxAreaSummaries, resolveApproxAreaCenter } from "./maskedAreaClusters";

const makeProperty = (
  id: string,
  location: Partial<Property["location"]>
): Property =>
  ({
    _id: id,
    title: `Listing ${id}`,
    type: "land",
    price: 2500000,
    status: "verified",
    location: { state: "Bihar", district: "Patna", ...location },
  }) as Property;

describe("maskedAreaClusters", () => {
  it("resolves Bihar districts and major non-Bihar cities", () => {
    const patna = resolveApproxAreaCenter("Patna", "Bihar");
    expect(patna?.lat).toBeCloseTo(25.59, 1);
    const bengaluru = resolveApproxAreaCenter("Bengaluru", "Karnataka");
    expect(bengaluru?.lat).toBeCloseTo(12.97, 1);
    const stateFallback = resolveApproxAreaCenter("Unknown Town", "Maharashtra");
    expect(stateFallback?.lat).toBeCloseTo(19.07, 1);
    expect(resolveApproxAreaCenter("Unknown", "Nowhere")).toBeNull();
  });

  it("groups only listings without valid exact coordinates", () => {
    const summaries = buildApproxAreaSummaries([
      makeProperty("1", { district: "Patna", state: "Bihar" }),
      makeProperty("2", { district: "Patna", state: "Bihar" }),
      makeProperty("3", { district: "Patna", state: "Bihar", lat: 25.61, lng: 85.13 }),
      makeProperty("4", { district: "Pune", state: "Maharashtra" }),
    ]);

    expect(summaries).toHaveLength(2);
    expect(summaries[0]).toMatchObject({ label: "Patna", district: "Patna", state: "Bihar", count: 2 });
    expect(summaries[1]).toMatchObject({ label: "Pune", district: "Pune", state: "Maharashtra", count: 1 });
  });
});
