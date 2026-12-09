import { afterEach, describe, expect, it } from "vitest";
import {
  fetchRecommendationWithCache,
  invalidateRecommendationsCache,
  normalizeRecommendationPath,
  readCachedRecommendation,
  writeCachedRecommendation,
} from "./recommendationsCache";

describe("recommendationsCache", () => {
  afterEach(() => {
    invalidateRecommendationsCache();
  });

  it("strips volatile refresh timestamps so identical feeds share cache keys", () => {
    expect(
      normalizeRecommendationPath("/recommendations?mode=personalized&district=Patna&refresh=1796800000")
    ).toBe("/recommendations?district=Patna&mode=personalized");

    expect(
      normalizeRecommendationPath("/recommendations?mode=new")
    ).toBe("/recommendations?mode=new");
  });

  it("caches recommendation feeds per user and coalesces concurrent requests", async () => {
    const sample = [{ _id: "prop-1", title: "Verified Plot" }];
    writeCachedRecommendation("/recommendations?mode=new", undefined, sample, "cursor-1");
    expect(readCachedRecommendation("/recommendations?mode=new", undefined)?.data).toEqual(sample);

    let calls = 0;
    const fetcher = async () => {
      calls++;
      return { data: [{ _id: "prop-2" }], nextCursor: "" };
    };

    const [a, b] = await Promise.all([
      fetchRecommendationWithCache("/recommendations?mode=trending", "u1", fetcher),
      fetchRecommendationWithCache("/recommendations?mode=trending", "u1", fetcher),
    ]);

    expect(calls).toBe(1);
    expect(a.data).toEqual(b.data);
    expect(readCachedRecommendation("/recommendations?mode=trending", "u1")?.data).toEqual([{ _id: "prop-2" }]);
  });
});
