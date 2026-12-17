import { expect, it, vi } from "vitest";
import api from "./authService";
import { getWebsiteInsights, initialInsights } from "./websiteInsights";

it("replaces outdated valuation guidance and unsourced infrastructure assertions while retaining independent edits", async () => {
  const [first, second, third] = initialInsights.corridors;
  const tip = { en: "Visit after rain", hi: "बारिश के बाद जाएँ" };
  const response = {
    ...initialInsights,
    revision: 3,
    corridors: [
      { ...first, officialCheckNote: { ...tip, en: "Check the MVR valuation" } },
      { ...second, catalyst: { en: "Patna Metro Corridor alignment & transit access", hi: "पटना मेट्रो कॉरिडोर" }, officialCheckNote: { ...tip, hi: "सर्किल रेट देखें" } },
      { ...third, officialCheckNote: tip },
    ],
  };
  const request = vi.spyOn(api, "get").mockResolvedValueOnce({ data: response });
  try {
    const result = await getWebsiteInsights();
    expect(result.revision).toBe(3);
    expect(result.corridors[1].catalyst).toEqual(second.catalyst);
    expect(result.corridors.map((item) => item.officialCheckNote)).toEqual([
      first.officialCheckNote,
      second.officialCheckNote,
      tip,
    ]);
  } finally {
    request.mockRestore();
  }
});
