import { afterEach, describe, expect, it, vi } from "vitest";
import api from "./authService";
import {
  distanceKm,
  extractDistrictFromAddressText,
  fetchAddressAvailability,
  hasValidCoords,
  resolveSearchAddress,
  splitMatchHighlight,
} from "./addressSearch";

describe("website addressSearch service", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("highlights matching prefix/substring cleanly for dropdown rows", () => {
    expect(splitMatchHighlight("RPS More, Danapur", "rps more")).toEqual([
      { text: "RPS More", matched: true },
      { text: ", Danapur", matched: false },
    ]);
  });

  it("computes valid coordinates and great-circle distances in km", () => {
    expect(hasValidCoords({ lat: 25.61, lng: 85.05 })).toBe(true);
    expect(hasValidCoords({ lat: 0, lng: 0 })).toBe(false);
    const km = distanceKm({ lat: 25.611, lng: 85.049 }, { lat: 25.5941, lng: 85.1376 });
    expect(km).toBeGreaterThan(7);
    expect(km).toBeLessThan(12);
  });

  it("identifies Patna landmarks such as RPS More and Saguna More", () => {
    expect(extractDistrictFromAddressText("RPS More, Bailey Road, Danapur")).toBe("Patna");
    expect(extractDistrictFromAddressText("Saguna More, Bihar")).toBe("Patna");
  });

  it("treats property-type terms as keyword searches without external geocoding", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const res = await resolveSearchAddress("2bhk plot");
    expect(res).toEqual({ kind: "keyword", query: "2bhk plot" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("resolves Bihar districts locally via gazetteer with live listing counts", async () => {
    vi.spyOn(api, "get").mockImplementation(async (url: string) => {
      if (url === "/properties/regions") {
        return {
          data: {
            level: "district",
            groups: [{ key: "Patna", name: "Patna", count: 14, lat: 25.5941, lng: 85.1376 }],
          },
        } as any;
      }
      return { data: [] } as any;
    });
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({ features: [] }),
    } as Response);

    const res = await resolveSearchAddress("Patna");
    expect(res.kind).toBe("region");
    if (res.kind === "region") {
      expect(res.query).toBe("Patna");
      expect(res.focus.lat).toBeCloseTo(25.5941, 3);
      expect(res.focus.lng).toBeCloseTo(85.1376, 3);
    }
  });

  it("resolves landmark queries like 'rps more' reliably even when external geocoders return empty", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: [] } as any);
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({ features: [] }),
    } as Response);

    const candidates = await fetchAddressAvailability("rps more", {
      includeGooglePlaces: false,
      propertyPoints: [
        { lat: 25.612, lng: 85.052 },
        { lat: 25.595, lng: 85.12 },
      ],
    });

    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates[0].mainText).toBe("RPS More, Bailey Road");
    expect(candidates[0].availableCount).toBe(2);
    expect(candidates[0].availabilityScope).toBe("nearby");

    const resolution = await resolveSearchAddress("rps more", {
      currentSuggestions: candidates,
      suggestionsQuery: "rps more",
    });
    expect(resolution.kind).toBe("nearby");
    if (resolution.kind === "nearby") {
      expect(resolution.focus.lat).toBeCloseTo(25.607, 3);
      expect(resolution.focus.lng).toBeCloseTo(85.0688, 3);
      expect(resolution.focus.label).toBe("RPS More, Bailey Road");
    }
  });

  it("falls back to Nominatim with Bihar context when Photon returns no Indian matches", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: [] } as any);
    const seenUrls: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      seenUrls.push(url);
      if (url.includes("photon.komoot.io")) {
        return {
          ok: true,
          json: async () => ({
            features: [
              {
                geometry: { coordinates: [-85.65, 42.97] },
                properties: { name: "US Place", countrycode: "US" },
              },
            ],
          }),
        } as Response;
      }
      if (url.includes("nominatim.openstreetmap.org") && url.includes("Bihar")) {
        return {
          ok: true,
          json: async () => [
            {
              place_id: 999,
              lat: "25.6412",
              lon: "85.0844",
              name: "Digha Ghat",
              display_name: "Digha Ghat, Patna, Bihar, 800011, India",
              address: { city: "Patna", state: "Bihar", postcode: "800011" },
            },
          ],
        } as Response;
      }
      return { ok: true, json: async () => [] } as Response;
    });

    const candidates = await fetchAddressAvailability("digha ghat", {
      includeGooglePlaces: false,
      propertyPoints: [{ lat: 25.64, lng: 85.085 }],
    });

    expect(seenUrls.some((u) => u.includes("nominatim") && u.includes("Bihar"))).toBe(true);
    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates[0].mainText).toBe("Digha Ghat");
    expect(candidates[0].availableCount).toBe(1);
    expect(candidates[0].availabilityScope).toBe("nearby");
  });
});
