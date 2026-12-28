import { afterEach, describe, expect, it, vi } from "vitest";
import api from "./authService";
import {
  distanceKm,
  ensureCandidateCoordinates,
  extractDistrictFromAddressText,
  fetchAddressAvailability,
  hasValidCoords,
  isBiharPincode,
  isIndianPincode,
  isKnownBiharPlace,
  matchesTitleTokens,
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

  it("validates Indian vs Bihar pincodes and recognizes known Bihar places", () => {
    expect(isIndianPincode("801503")).toBe(true);
    expect(isIndianPincode("110001")).toBe(true);
    expect(isIndianPincode("012345")).toBe(false);
    expect(isIndianPincode("80150")).toBe(false);
    expect(isBiharPincode("801503")).toBe(true);
    expect(isBiharPincode("110001")).toBe(false);
    expect(isKnownBiharPlace("Patna")).toBe(true);
    expect(isKnownBiharPlace("Danapur")).toBe(true);
    expect(isKnownBiharPlace("RPS More")).toBe(true);
    expect(isKnownBiharPlace("Golden Villa Plot #99")).toBe(false);
  });

  it("clamps queries longer than 80 chars before calling /properties/regions/suggest", async () => {
    const seenParams: string[] = [];
    vi.spyOn(api, "get").mockImplementation(async (url: string, config?: any) => {
      if (url === "/properties/regions/suggest") {
        seenParams.push(String(config?.params?.q || ""));
      }
      return { data: [] } as any;
    });
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({ features: [] }),
    } as Response);

    const longQuery = `${"A".repeat(45)} Complex Near Main Road, Boring Road, Patna, Bihar 800001, India`;
    expect(longQuery.length).toBeGreaterThan(80);

    await fetchAddressAvailability(longQuery, { includeGooglePlaces: false });
    expect(seenParams.length).toBe(1);
    expect(seenParams[0].length).toBeLessThanOrEqual(80);
    expect(seenParams[0].length).toBeGreaterThanOrEqual(2);
  });

  it("uses postalcode= on Nominatim and strips 'PIN ' prefix for pincode candidates", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: [] } as any);
    const seenUrls: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      seenUrls.push(url);
      if (url.includes("nominatim.openstreetmap.org") && url.includes("postalcode=110001")) {
        return {
          ok: true,
          json: async () => [
            {
              place_id: 111,
              lat: "28.6304",
              lon: "77.2177",
              name: "110001",
              display_name: "Connaught Place, New Delhi, Delhi, 110001, India",
              address: { city: "New Delhi", state: "Delhi", postcode: "110001" },
            },
          ],
        } as Response;
      }
      return { ok: true, json: async () => ({ features: [] }) } as Response;
    });

    const resolved = await ensureCandidateCoordinates({
      id: "pincode:110001",
      kind: "pincode",
      source: "google",
      mainText: "110001",
      secondaryText: "India PIN Code",
      fullLabel: "PIN 110001, India",
      state: "India",
      pincode: "110001",
      lat: 0,
      lng: 0,
      zoom: 15,
      availableCount: 0,
      availabilityScope: "map",
    });

    expect(seenUrls.some((u) => u.includes("postalcode=110001"))).toBe(true);
    expect(seenUrls.some((u) => u.includes("PIN%20110001") || u.includes("PIN+110001"))).toBe(false);
    expect(resolved.lat).toBeCloseTo(28.6304, 3);
    expect(resolved.lng).toBeCloseTo(77.2177, 3);
  });

  it("does not append ', Bihar, India' when geocoding an explicit non-Bihar address", async () => {
    vi.stubEnv("VITE_GOOGLE_MAPS_API_KEY", "test-key");
    const seenUrls: string[] = [];
    vi.spyOn(api, "get").mockResolvedValue({ data: [] } as any);
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      seenUrls.push(url);
      if (url.includes("maps.googleapis.com/maps/api/geocode/json")) {
        return {
          ok: true,
          json: async () => ({
            results: [
              {
                formatted_address: "Connaught Place, New Delhi, Delhi 110001, India",
                geometry: { location: { lat: 28.6315, lng: 77.2167 } },
              },
            ],
          }),
        } as Response;
      }
      return { ok: true, json: async () => ({ features: [] }) } as Response;
    });

    try {
      const res = await resolveSearchAddress("Connaught Place, Delhi");
      const geocodeCall = seenUrls.find((u) => u.includes("geocode/json"));
      expect(geocodeCall).toBeTruthy();
      expect(decodeURIComponent(geocodeCall!)).not.toContain("Bihar");
      expect(res.kind).toBe("nearby");
      if (res.kind === "nearby") {
        expect(res.candidate.state).toBe("India");
      }
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("matches property titles across non-adjacent tokens and keeps property suggestions without coords", async () => {
    expect(matchesTitleTokens("DN City phase1", "dn phase")).toBe(true);
    expect(matchesTitleTokens("Royal Enclave Plot in Patna", "royal patna")).toBe(true);
    expect(matchesTitleTokens("Ansh Green City", "nalanda")).toBe(false);

    vi.spyOn(api, "get").mockImplementation(async (url: string) => {
      if (url === "/properties/regions/suggest") {
        return {
          data: [
            {
              kind: "property",
              label: "Upcoming Heritage Enclave",
              state: "Bihar",
              district: "Patna",
              pincode: "801109",
              lat: Number.NaN,
              lng: Number.NaN,
            },
          ],
        } as any;
      }
      return { data: [] } as any;
    });
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({ features: [] }),
    } as Response);

    const candidates = await fetchAddressAvailability("heritage enclave", {
      includeGooglePlaces: false,
    });
    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates[0].kind).toBe("property");
    expect(candidates[0].mainText).toBe("Upcoming Heritage Enclave");
    expect(candidates[0].secondaryText).toContain("Patna");
  });

  it("streams local/backend matches via onPartial and skips slow Photon when Google Places returns hits", async () => {
    vi.stubEnv("VITE_GOOGLE_MAPS_API_KEY", "test-key");
    const partialSnapshots: string[][] = [];
    const seenUrls: string[] = [];

    vi.spyOn(api, "get").mockImplementation(async (url: string) => {
      if (url === "/properties/regions/suggest") {
        return {
          data: [
            {
              kind: "property",
              label: "Fast Garden City",
              state: "Bihar",
              district: "Patna",
              lat: 25.6,
              lng: 85.1,
            },
          ],
        } as any;
      }
      return { data: [] } as any;
    });

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      seenUrls.push(url);
      if (url.includes("places.googleapis.com")) {
        return {
          ok: true,
          json: async () => ({
            suggestions: [
              {
                placePrediction: {
                  placeId: "place_fast_1",
                  text: { text: "Fast Garden Road, Patna, Bihar" },
                  structuredFormat: {
                    mainText: { text: "Fast Garden Road" },
                    secondaryText: { text: "Patna, Bihar" },
                  },
                },
              },
            ],
          }),
        } as Response;
      }
      return { ok: true, json: async () => ({ features: [] }) } as Response;
    });

    try {
      const results = await fetchAddressAvailability("fast garden", {
        includeGooglePlaces: true,
        onPartial: (items) => partialSnapshots.push(items.map((item) => item.mainText)),
      });
      expect(partialSnapshots.length).toBeGreaterThanOrEqual(1);
      expect(partialSnapshots[0]).toContain("Fast Garden City");
      expect(results.some((r) => r.source === "google" && r.mainText === "Fast Garden Road")).toBe(true);
      expect(seenUrls.some((u) => u.includes("photon.komoot.io"))).toBe(false);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
