import { isAxiosError } from "axios";
import { randomUUID } from "@/web/crypto";
import { BIHAR_DISTRICTS_DATA } from "../data/biharDistrictsData";
import type { PropertyType } from "../types/property.types";
import {
  fetchGooglePlaceSuggestions,
  geocodeAddress,
  geocodePlaceId,
} from "../utils/googleMaps";
import { validMapPoint, type MapFocus, type MapPoint } from "../utils/nativeMapHtml";
import api from "./authService";
import { cachedRegionCounts, fetchRegionCounts, type LocationSuggestion } from "./regionService";

export type AddressCandidate = {
  id: string;
  kind: "state" | "district" | "pincode" | "address" | "property";
  source: "malikse" | "gazetteer" | "google" | "osm";
  mainText: string;
  secondaryText: string;
  fullLabel: string;
  state: string;
  district?: string;
  pincode?: string;
  lat: number;
  lng: number;
  placeId?: string;
  zoom: number;
  availableCount: number;
  availabilityScope: "direct" | "nearby" | "district" | "map";
};

export type SearchResolution =
  | { kind: "keyword"; query: string }
  | { kind: "region"; query: string; focus: MapFocus; candidate: AddressCandidate }
  | { kind: "nearby"; query: string; focus: MapFocus; candidate: AddressCandidate }
  | { kind: "unmatched"; query: string };

export const NEARBY_RADIUS_KM = 25;
const BIHAR_CENTER = { lat: 25.61, lng: 85.13 };
const RADIANS = Math.PI / 180;
const EARTH_RADIUS_KM = 6371;
const QUERY_CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 100;

const KEYWORD_ALIASES = new Set([
  "plot",
  "land",
  "zameen",
  "apartment",
  "flat",
  "house",
  "home",
  "villa",
  "shop",
  "commercial",
  "office",
  "bhk",
  "1bhk",
  "2bhk",
  "3bhk",
  "4bhk",
]);

const suggestionCache = new Map<string, { at: number; items: AddressCandidate[] }>();
let googlePlacesSessionToken: string | undefined;

function getGoogleMapsKey(): string {
  return String(
    import.meta.env.VITE_GOOGLE_MAPS_API_KEY ||
      import.meta.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ||
      ""
  ).trim();
}

export function normalizePlaceText(value?: string): string {
  return String(value || "")
    .replace(/\s*,\s*/g, ", ")
    .replace(/\s+/g, " ")
    .replace(/^,\s*|\s*,$/g, "")
    .trim();
}

function normalizeLookupKey(value?: string): string {
  return normalizePlaceText(value).toLowerCase();
}

export function tokenizeSearchQuery(value: string): string[] {
  return normalizeLookupKey(value)
    .split(/[\s,·/|]+/)
    .map((token) => token.replace(/[^a-z0-9\u0900-\u097f-]/gi, ""))
    .filter(Boolean);
}

/** Great-circle distance in kilometers between two valid map coordinates. */
export function distanceKm(a: MapPoint, b: MapPoint): number {
  const dLat = (b.lat - a.lat) * RADIANS;
  const dLng = (b.lng - a.lng) * RADIANS;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(a.lat * RADIANS) * Math.cos(b.lat * RADIANS) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function hasValidCoords(point?: { lat?: number; lng?: number }): boolean {
  return Boolean(
    point &&
      typeof point.lat === "number" &&
      typeof point.lng === "number" &&
      validMapPoint({ lat: point.lat, lng: point.lng }) &&
      (Math.abs(point.lat) > 0.01 || Math.abs(point.lng) > 0.01)
  );
}

function isInsideBiharBounds(point: MapPoint): boolean {
  return point.lat >= 24.0 && point.lat <= 27.6 && point.lng >= 83.1 && point.lng <= 88.5;
}

/** Split primary text into matched and unmatched segments for clean highlighting. */
export function splitMatchHighlight(
  text: string,
  query: string
): { text: string; matched: boolean }[] {
  const source = text || "";
  const term = query.trim();
  if (!source || term.length < 2) return [{ text: source, matched: false }];

  const lower = source.toLowerCase();
  const idx = lower.indexOf(term.toLowerCase());
  if (idx >= 0) {
    const parts: { text: string; matched: boolean }[] = [];
    if (idx > 0) parts.push({ text: source.slice(0, idx), matched: false });
    parts.push({ text: source.slice(idx, idx + term.length), matched: true });
    if (idx + term.length < source.length) {
      parts.push({ text: source.slice(idx + term.length), matched: false });
    }
    return parts;
  }

  const tokens = tokenizeSearchQuery(term).filter((t) => t.length >= 2);
  for (const token of tokens) {
    const tokenIdx = lower.indexOf(token);
    if (tokenIdx >= 0) {
      const parts: { text: string; matched: boolean }[] = [];
      if (tokenIdx > 0) parts.push({ text: source.slice(0, tokenIdx), matched: false });
      parts.push({ text: source.slice(tokenIdx, tokenIdx + token.length), matched: true });
      if (tokenIdx + token.length < source.length) {
        parts.push({ text: source.slice(tokenIdx + token.length), matched: false });
      }
      return parts;
    }
  }

  return [{ text: source, matched: false }];
}

function isKeywordOnlyQuery(query: string): boolean {
  const tokens = tokenizeSearchQuery(query);
  if (!tokens.length) return false;
  return tokens.every((token) => KEYWORD_ALIASES.has(token));
}

function buildDistrictCountsMap(type?: PropertyType): Map<string, number> {
  const counts = new Map<string, number>();
  const cached = cachedRegionCounts({ state: "Bihar", ...(type ? { type } : {}) });
  for (const group of cached?.groups || []) {
    const key = normalizeLookupKey(group.name || group.key);
    if (key) counts.set(key, (counts.get(key) || 0) + (group.count || 0));
  }
  return counts;
}

export const INDIAN_PINCODE_RE = /^[1-9]\d{5}$/;
export const BIHAR_PINCODE_RE = /^8[0-5]\d{4}$/;
const EXPLICIT_INDIA_SCOPE_RE =
  /\b(india|bihar|jharkhand|uttar pradesh|up|delhi|new delhi|mumbai|kolkata|bengaluru|bangalore|chennai|hyderabad|pune|west bengal|assam|odisha|mp|madhya pradesh|maharashtra|gujarat|rajasthan|punjab|haryana|kerala|tamil nadu|karnataka|telangana|uttarakhand|himachal|goa|lucknow|ranchi|varanasi|jaipur|noida|gurgaon|gurugram)\b/i;

export function isIndianPincode(value?: string): boolean {
  return INDIAN_PINCODE_RE.test(String(value || "").trim());
}

export function isBiharPincode(value?: string): boolean {
  return BIHAR_PINCODE_RE.test(String(value || "").trim());
}

function clampBackendSuggestQuery(value: string): string {
  const clean = normalizePlaceText(value);
  if (clean.length <= 80) return clean;
  const firstSegment = normalizePlaceText(clean.split(",")[0]);
  if (firstSegment.length >= 2 && firstSegment.length <= 80) return firstSegment;
  return clean.slice(0, 80).trim();
}

async function fetchBackendSuggestions(
  q: string,
  type?: PropertyType,
  signal?: AbortSignal
): Promise<LocationSuggestion[]> {
  const clamped = clampBackendSuggestQuery(q);
  if (clamped.length < 2) return [];
  try {
    const res = await api.get("/properties/regions/suggest", {
      params: { q: clamped, ...(type ? { type } : {}) },
      signal,
      timeout: 2500,
    });
    return Array.isArray(res.data) ? (res.data as LocationSuggestion[]) : [];
  } catch {
    return [];
  }
}

async function fetchPhotonSuggestions(
  q: string,
  signal?: AbortSignal
): Promise<AddressCandidate[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1800);
  const onParentAbort = () => controller.abort();
  signal?.addEventListener("abort", onParentAbort, { once: true });

  try {
    const params = new URLSearchParams({
      q: q.trim(),
      limit: "10",
      lat: String(BIHAR_CENTER.lat),
      lon: String(BIHAR_CENTER.lng),
      zoom: "10",
      location_bias_scale: "0.7",
    });
    const res = await fetch(`https://photon.komoot.io/api/?${params.toString()}`, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return [];
    const payload = (await res.json()) as {
      features?: {
        geometry?: { coordinates?: [number, number] };
        properties?: {
          osm_id?: number | string;
          osm_type?: string;
          name?: string;
          street?: string;
          district?: string;
          locality?: string;
          city?: string;
          county?: string;
          state?: string;
          postcode?: string;
          countrycode?: string;
          osm_value?: string;
          type?: string;
        };
      }[];
    };

    return (payload.features || []).flatMap((feature, index) => {
      const props = feature.properties || {};
      if (props.countrycode && props.countrycode.toUpperCase() !== "IN") return [];
      const coords = feature.geometry?.coordinates;
      const lng = Array.isArray(coords) ? Number(coords[0]) : NaN;
      const lat = Array.isArray(coords) ? Number(coords[1]) : NaN;
      if (!hasValidCoords({ lat, lng })) return [];

      const city = normalizePlaceText(props.city || props.county || props.district);
      const locality = normalizePlaceText(
        props.district && props.district !== city ? props.district : props.locality
      );
      const state = normalizePlaceText(props.state) || "India";
      const pincode = normalizePlaceText(props.postcode);
      const primary =
        normalizePlaceText(props.name || props.street || city || locality) ||
        normalizePlaceText(q);
      const secondaryParts = [locality, city, state, pincode]
        .filter(Boolean)
        .filter((part) => part.toLowerCase() !== primary.toLowerCase());
      const secondaryText = [...new Set(secondaryParts)].join(", ");
      const fullLabel = secondaryText ? `${primary}, ${secondaryText}` : primary;
      const isDistrictLevel =
        props.osm_value === "city" ||
        props.osm_value === "town" ||
        props.type === "city" ||
        props.type === "district";

      return [
        {
          id: `photon:${props.osm_type || "n"}-${props.osm_id || index}:${lat.toFixed(4)},${lng.toFixed(4)}`,
          kind: isDistrictLevel ? "district" : pincode && primary === pincode ? "pincode" : "address",
          source: "osm" as const,
          mainText: primary,
          secondaryText: secondaryText || state,
          fullLabel,
          state,
          district: city || undefined,
          pincode: pincode || undefined,
          lat,
          lng,
          zoom: isDistrictLevel ? 11.5 : 14.5,
          availableCount: 0,
          availabilityScope: "map" as const,
        },
      ];
    });
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", onParentAbort);
  }
}

async function fetchNominatimSuggestions(
  q: string,
  signal?: AbortSignal
): Promise<AddressCandidate[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2500);
  const onParentAbort = () => controller.abort();
  signal?.addEventListener("abort", onParentAbort, { once: true });

  try {
    const cleanQ = q.trim().replace(/^pin\s+/i, "").replace(/,\s*india$/i, "").trim();
    const isPin = isIndianPincode(cleanQ);
    const params = new URLSearchParams(
      isPin
        ? {
            postalcode: cleanQ,
            format: "jsonv2",
            countrycodes: "in",
            addressdetails: "1",
            limit: "5",
          }
        : {
            q: cleanQ,
            format: "jsonv2",
            countrycodes: "in",
            addressdetails: "1",
            limit: "5",
            viewbox: "83.1,27.6,88.5,24.0",
          }
    );
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return [];
    const rows = (await res.json()) as {
      place_id?: number | string;
      lat?: string;
      lon?: string;
      name?: string;
      display_name?: string;
      addresstype?: string;
      address?: {
        suburb?: string;
        neighbourhood?: string;
        city_district?: string;
        city?: string;
        town?: string;
        village?: string;
        county?: string;
        state_district?: string;
        state?: string;
        postcode?: string;
      };
    }[];

    return (rows || []).flatMap((row, index) => {
      const lat = Number(row.lat);
      const lng = Number(row.lon);
      if (!hasValidCoords({ lat, lng })) return [];
      const addr = row.address || {};
      const district = normalizePlaceText(
        addr.state_district || addr.city || addr.town || addr.county || addr.village
      );
      const state = normalizePlaceText(addr.state) || "India";
      const pincode = normalizePlaceText(addr.postcode);
      const primary =
        normalizePlaceText(row.name) ||
        normalizePlaceText((row.display_name || "").split(",")[0]) ||
        normalizePlaceText(q);
      const area = normalizePlaceText(addr.suburb || addr.neighbourhood || addr.city_district);
      const secondaryParts = [area, district, state, pincode]
        .filter(Boolean)
        .filter((part) => part.toLowerCase() !== primary.toLowerCase());
      const secondaryText = [...new Set(secondaryParts)].join(", ");
      const isDistrictLevel = row.addresstype === "city" || row.addresstype === "state_district";

      return [
        {
          id: `nom:${row.place_id || index}:${lat.toFixed(4)},${lng.toFixed(4)}`,
          kind: isDistrictLevel ? "district" : pincode && primary === pincode ? "pincode" : "address",
          source: "osm" as const,
          mainText: primary,
          secondaryText: secondaryText || normalizePlaceText(row.display_name) || state,
          fullLabel: secondaryText ? `${primary}, ${secondaryText}` : primary,
          state,
          district: district || undefined,
          pincode: pincode || undefined,
          lat,
          lng,
          zoom: isDistrictLevel ? 11.5 : 14.5,
          availableCount: 0,
          availabilityScope: "map" as const,
        },
      ];
    });
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", onParentAbort);
  }
}

export function extractDistrictFromAddressText(text: string): string | undefined {
  const lower = normalizeLookupKey(text);
  if (!lower) return undefined;
  for (const d of BIHAR_DISTRICTS_DATA) {
    if (
      lower.includes(d.name.toLowerCase()) ||
      lower.includes(d.headquarters.toLowerCase()) ||
      (d.name === "Patna" &&
        /\b(danapur|dinapur|bihta|phulwari|khagaul|kankarbagh|boring road|bailey road|rps more|saguna more|rupaspur)\b/i.test(
          lower
        ))
    ) {
      return d.name;
    }
  }
  return undefined;
}

async function fetchGooglePlacesV1Autocomplete(
  q: string,
  signal?: AbortSignal
): Promise<AddressCandidate[]> {
  const key = getGoogleMapsKey();
  if (!key || q.trim().length < 2) return [];

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2400);
  const onParentAbort = () => controller.abort();
  signal?.addEventListener("abort", onParentAbort, { once: true });

  try {
    googlePlacesSessionToken ??= randomUUID();
    const res = await fetch("https://places.googleapis.com/v1/places:autocomplete", {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask":
          "suggestions.placePrediction.placeId,suggestions.placePrediction.text.text,suggestions.placePrediction.structuredFormat",
      },
      body: JSON.stringify({
        input: q.trim(),
        sessionToken: googlePlacesSessionToken,
        includedRegionCodes: ["in"],
        locationBias: {
          circle: {
            center: { latitude: BIHAR_CENTER.lat, longitude: BIHAR_CENTER.lng },
            radius: 50000.0,
          },
        },
      }),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      suggestions?: {
        placePrediction?: {
          placeId?: string;
          text?: { text?: string };
          structuredFormat?: {
            mainText?: { text?: string };
            secondaryText?: { text?: string };
          };
        };
      }[];
    };

    return (data.suggestions || [])
      .flatMap((entry) => {
        const pred = entry.placePrediction;
        const placeId = pred?.placeId;
        const full = normalizePlaceText(pred?.text?.text);
        if (!placeId || !full) return [];
        const mainText =
          normalizePlaceText(pred?.structuredFormat?.mainText?.text) || full.split(",")[0] || full;
        const secondaryText =
          normalizePlaceText(pred?.structuredFormat?.secondaryText?.text) ||
          full.slice(mainText.length).replace(/^,\s*/, "");
        const district = extractDistrictFromAddressText(full);
        const isBihar = /\bbihar\b/i.test(full) || Boolean(district);
        const isDistrictMatch = Boolean(
          district && normalizeLookupKey(mainText) === normalizeLookupKey(district)
        );

        return [
          {
            id: `google:${placeId}`,
            kind: isDistrictMatch ? ("district" as const) : ("address" as const),
            source: "google" as const,
            mainText,
            secondaryText: secondaryText || (isBihar ? "Bihar, India" : "India"),
            fullLabel: full,
            state: isBihar ? "Bihar" : "India",
            district,
            placeId,
            lat: 0,
            lng: 0,
            zoom: isDistrictMatch ? 11.5 : 14.5,
            availableCount: 0,
            availabilityScope: "map" as const,
          },
        ];
      })
      .slice(0, 6);
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", onParentAbort);
  }
}

async function resolveGooglePlaceDetailsV1(
  placeId: string,
  signal?: AbortSignal
): Promise<{ lat: number; lng: number; formattedAddress?: string } | null> {
  const key = getGoogleMapsKey();
  if (!key || !placeId) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  const onParentAbort = () => controller.abort();
  signal?.addEventListener("abort", onParentAbort, { once: true });

  try {
    const tokenParam = googlePlacesSessionToken
      ? `?sessionToken=${encodeURIComponent(googlePlacesSessionToken)}`
      : "";
    googlePlacesSessionToken = undefined;
    const res = await fetch(
      `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}${tokenParam}`,
      {
        signal: controller.signal,
        headers: {
          "X-Goog-Api-Key": key,
          "X-Goog-FieldMask": "location,formattedAddress",
        },
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      location?: { latitude?: number; longitude?: number };
      formattedAddress?: string;
    };
    const lat = Number(data.location?.latitude);
    const lng = Number(data.location?.longitude);
    return hasValidCoords({ lat, lng })
      ? { lat, lng, formattedAddress: data.formattedAddress }
      : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", onParentAbort);
  }
}

async function geocodeGoogleAddressRest(
  address: string,
  signal?: AbortSignal
): Promise<{ lat: number; lng: number; formattedAddress?: string } | null> {
  const key = getGoogleMapsKey();
  if (!key || !address.trim()) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  const onParentAbort = () => controller.abort();
  signal?.addEventListener("abort", onParentAbort, { once: true });

  try {
    const trimmed = address.trim().replace(/^pin\s+/i, "").trim();
    const isPin = isIndianPincode(trimmed);
    const hasExplicitScope =
      isPin || trimmed.includes(",") || EXPLICIT_INDIA_SCOPE_RE.test(trimmed);
    const params = new URLSearchParams(
      isPin
        ? { components: `postal_code:${trimmed}|country:IN`, key }
        : {
            address: hasExplicitScope ? trimmed : `${trimmed}, Bihar, India`,
            components: "country:IN",
            key,
          }
    );
    const res = await fetch(
      `https://maps.googleapis.com/maps/api/geocode/json?${params.toString()}`,
      { signal: controller.signal }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      results?: {
        formatted_address?: string;
        geometry?: { location?: { lat?: number; lng?: number } };
      }[];
    };
    const top = data.results?.[0];
    const lat = Number(top?.geometry?.location?.lat);
    const lng = Number(top?.geometry?.location?.lng);
    return hasValidCoords({ lat, lng })
      ? { lat, lng, formattedAddress: top?.formatted_address }
      : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", onParentAbort);
  }
}

async function fetchGoogleAutocompleteSafe(
  q: string,
  includeGooglePlaces: boolean,
  signal?: AbortSignal
): Promise<AddressCandidate[]> {
  if (!includeGooglePlaces || q.trim().length < 2) return [];

  const restRows = await fetchGooglePlacesV1Autocomplete(q, signal);
  if (restRows.length > 0) return restRows;

  // Fallback to Web Maps JS SDK whenever Places SDK is available on the browser page.
  try {
    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("timeout")), 1600)
    );
    const list = await Promise.race([fetchGooglePlaceSuggestions(q), timeout]);
    return (list || []).slice(0, 5).map((item) => ({
      id: `google:${item.placeId}`,
      kind: "address" as const,
      source: "google" as const,
      mainText: normalizePlaceText(item.mainText || item.description),
      secondaryText: normalizePlaceText(item.secondaryText),
      fullLabel: normalizePlaceText(item.description),
      state: extractDistrictFromAddressText(item.description) ? "Bihar" : "India",
      district: extractDistrictFromAddressText(item.description),
      placeId: item.placeId,
      lat: 0,
      lng: 0,
      zoom: 14.5,
      availableCount: 0,
      availabilityScope: "map" as const,
    }));
  } catch (err) {
    if (isAxiosError(err)) return [];
  }
  return [];
}

type LandmarkEntry = {
  id: string;
  mainText: string;
  secondaryText: string;
  district: string;
  pincode?: string;
  lat: number;
  lng: number;
  aliases: string[];
};

const BIHAR_LANDMARKS_GAZETTEER: LandmarkEntry[] = [
  {
    id: "landmark:rps-more",
    mainText: "RPS More, Bailey Road",
    secondaryText: "Danapur, Patna, Bihar · 801506",
    district: "Patna",
    pincode: "801506",
    lat: 25.6070377,
    lng: 85.0687717,
    aliases: ["rps more", "rps mode", "r.p.s more", "rupaspur", "priyadarshi nagar", "bailey road"],
  },
  {
    id: "landmark:saguna-more",
    mainText: "Saguna More",
    secondaryText: "Danapur, Patna, Bihar · 801503",
    district: "Patna",
    pincode: "801503",
    lat: 25.6233883,
    lng: 85.0416756,
    aliases: ["saguna more", "saguna mode", "saguna", "khagaul road"],
  },
  {
    id: "landmark:bailey-road",
    mainText: "Bailey Road",
    secondaryText: "Patna, Bihar · 800014",
    district: "Patna",
    pincode: "800014",
    lat: 25.606399,
    lng: 85.0712318,
    aliases: ["bailey road", "nehru path", "jawaharlal nehru marg", "jagdeo path", "ashiana"],
  },
  {
    id: "landmark:gola-road",
    mainText: "Gola Road",
    secondaryText: "Danapur, Patna, Bihar · 801503",
    district: "Patna",
    pincode: "801503",
    lat: 25.6208416,
    lng: 85.0554069,
    aliases: ["gola road", "danapur gola road"],
  },
  {
    id: "landmark:danapur",
    mainText: "Danapur",
    secondaryText: "Patna, Bihar · 801503",
    district: "Patna",
    pincode: "801503",
    lat: 25.6358901,
    lng: 85.0474045,
    aliases: ["danapur", "dinapur", "takiyapar", "danapur station"],
  },
  {
    id: "landmark:boring-road",
    mainText: "Boring Road",
    secondaryText: "Patna, Bihar · 800028",
    district: "Patna",
    pincode: "800028",
    lat: 25.611005,
    lng: 85.1208328,
    aliases: ["boring road", "boring canal road", "boring road crossing"],
  },
  {
    id: "landmark:kankarbagh",
    mainText: "Kankarbagh",
    secondaryText: "Patna, Bihar · 800020",
    district: "Patna",
    pincode: "800020",
    lat: 25.6018853,
    lng: 85.1666591,
    aliases: ["kankarbagh", "kankarbagh main road", "rajendra nagar", "hanuman nagar"],
  },
  {
    id: "landmark:patliputra",
    mainText: "Patliputra Colony",
    secondaryText: "Patna, Bihar · 801105",
    district: "Patna",
    pincode: "801105",
    lat: 25.6216198,
    lng: 85.0688695,
    aliases: ["patliputra", "patliputra colony", "patliputra station"],
  },
  {
    id: "landmark:phulwari-sharif",
    mainText: "Phulwari Sharif",
    secondaryText: "Patna, Bihar · 801505",
    district: "Patna",
    pincode: "801505",
    lat: 25.5866072,
    lng: 85.0802796,
    aliases: ["phulwari", "phulwari sharif", "anisabad"],
  },
  {
    id: "landmark:zero-mile",
    mainText: "Zero Mile",
    secondaryText: "NH-22, Patna, Bihar · 800026",
    district: "Patna",
    pincode: "800026",
    lat: 25.5856705,
    lng: 85.1867521,
    aliases: ["zero mile", "pahari", "bairiya", "isbt patna"],
  },
  {
    id: "landmark:bihta",
    mainText: "Bihta",
    secondaryText: "Patna, Bihar · 801103",
    district: "Patna",
    pincode: "801103",
    lat: 25.561037,
    lng: 84.8723411,
    aliases: ["bihta", "bihta airport", "kanhauli", "iit patna"],
  },
  {
    id: "landmark:barauni",
    mainText: "Barauni",
    secondaryText: "Begusarai, Bihar · 851112",
    district: "Begusarai",
    pincode: "851112",
    lat: 25.4314544,
    lng: 86.0283753,
    aliases: ["barauni", "barauni refinery", "zero mile begusarai"],
  },
];

export function isKnownBiharPlace(query?: string): boolean {
  const term = normalizeLookupKey(query);
  if (term.length < 2) return false;
  for (const d of BIHAR_DISTRICTS_DATA) {
    if (d.name.toLowerCase() === term || d.headquarters.toLowerCase() === term) return true;
  }
  for (const lm of BIHAR_LANDMARKS_GAZETTEER) {
    if (
      lm.mainText.toLowerCase() === term ||
      lm.aliases.some((alias) => alias.toLowerCase() === term)
    ) {
      return true;
    }
  }
  return false;
}

function localLandmarkCandidates(
  q: string,
  districtCounts: Map<string, number>
): AddressCandidate[] {
  const term = normalizeLookupKey(q);
  if (term.length < 2) return [];
  const tokens = tokenizeSearchQuery(term);
  const results: AddressCandidate[] = [];

  for (const lm of BIHAR_LANDMARKS_GAZETTEER) {
    const searchable = [lm.mainText, lm.secondaryText, lm.district, lm.pincode || "", ...lm.aliases]
      .join(" ")
      .toLowerCase();
    const directMatch =
      lm.mainText.toLowerCase().includes(term) ||
      lm.aliases.some((alias) => alias.includes(term) || term.includes(alias)) ||
      (lm.pincode && lm.pincode === term);
    const tokenMatch = tokens.length > 0 && tokens.every((token) => searchable.includes(token));
    if (!directMatch && !tokenMatch) continue;

    const count = districtCounts.get(lm.district.toLowerCase()) || 0;
    results.push({
      id: lm.id,
      kind: "address",
      source: "gazetteer",
      mainText: lm.mainText,
      secondaryText: lm.secondaryText,
      fullLabel: `${lm.mainText}, ${lm.secondaryText.replace(/\s*·\s*/g, ", ")}`,
      state: "Bihar",
      district: lm.district,
      pincode: lm.pincode,
      lat: lm.lat,
      lng: lm.lng,
      zoom: 14.5,
      availableCount: count,
      availabilityScope: count > 0 ? "nearby" : "map",
    });
  }

  return results;
}

function localDistrictCandidates(
  q: string,
  districtCounts: Map<string, number>
): AddressCandidate[] {
  const term = normalizeLookupKey(q);
  if (term.length < 2) return [];
  const tokens = tokenizeSearchQuery(term);
  const results: AddressCandidate[] = [];

  for (const d of BIHAR_DISTRICTS_DATA) {
    const nameLower = d.name.toLowerCase();
    const hqLower = d.headquarters.toLowerCase();
    const hubsLower = d.prominentHubs.toLowerCase();
    const combined = `${nameLower} ${hqLower} ${hubsLower}`;

    const directMatch = nameLower.includes(term) || hqLower.includes(term) || hubsLower.includes(term);
    const tokenMatch = tokens.length > 0 && tokens.every((token) => combined.includes(token));
    if (!directMatch && !tokenMatch) continue;

    const count = districtCounts.get(nameLower) || 0;
    const isHubOnly = !nameLower.includes(term) && !hqLower.includes(term) && hubsLower.includes(term);

    results.push({
      id: `gazetteer:${d.id}`,
      kind: "district",
      source: "gazetteer",
      mainText: isHubOnly ? `${d.name} (${d.headquarters})` : d.name,
      secondaryText: isHubOnly ? `Bihar · ${d.prominentHubs}` : `Bihar · ${d.tag.toLowerCase()}`,
      fullLabel: `${d.name}, Bihar`,
      state: "Bihar",
      district: d.name,
      lat: d.lat,
      lng: d.lng,
      zoom: d.zoom || 11.5,
      availableCount: count,
      availabilityScope: count > 0 ? "district" : "map",
    });
  }

  return results;
}

const SEARCH_STOP_WORDS = new Set(["in", "at", "near", "for", "of", "on", "the", "and", "to", "by", "with"]);

/** Check whether a property title matches a user query via phrase or multi-token match. */
export function matchesTitleTokens(title?: string, query?: string): boolean {
  const cleanTitle = normalizeLookupKey(title);
  const cleanQuery = normalizeLookupKey(query);
  if (!cleanTitle || !cleanQuery) return false;
  if (cleanTitle.includes(cleanQuery)) return true;
  const tokens = tokenizeSearchQuery(cleanQuery).filter(
    (token) => token.length >= 2 && !SEARCH_STOP_WORDS.has(token)
  );
  return tokens.length >= 2 && tokens.every((token) => cleanTitle.includes(token));
}

function normalizeBackendCandidate(
  row: LocationSuggestion,
  districtCounts: Map<string, number>
): AddressCandidate | null {
  if (row.kind !== "property" && !hasValidCoords(row)) return null;
  const cleanState = normalizePlaceText(row.state) || "Bihar";
  const cleanDistrict = normalizePlaceText(row.district);
  const cleanPincode = normalizePlaceText(row.pincode);
  const rawLabel = normalizePlaceText(row.label);

  let mainText = rawLabel;
  let secondaryText = cleanState;

  if (row.kind === "district") {
    mainText = cleanDistrict || rawLabel.split(",")[0]?.trim() || rawLabel;
    secondaryText = cleanState;
  } else if (row.kind === "pincode") {
    mainText = cleanPincode || rawLabel.split("·")[0]?.trim() || rawLabel;
    secondaryText = [cleanDistrict, cleanState].filter(Boolean).join(", ");
  } else if (row.kind === "property") {
    mainText = rawLabel;
    secondaryText = [cleanDistrict, cleanState, cleanPincode].filter(Boolean).join(", ");
  } else if (row.kind === "address") {
    const parts = rawLabel.split(",").map((p) => normalizePlaceText(p)).filter(Boolean);
    mainText = parts[0] || rawLabel;
    const rest = parts.slice(1).join(", ");
    secondaryText = rest || [cleanDistrict, cleanState, cleanPincode].filter(Boolean).join(", ");
  }

  const distKey = normalizeLookupKey(cleanDistrict);
  const districtCount = distKey ? districtCounts.get(distKey) || 0 : 0;

  return {
    id: `malikse:${row.kind}:${normalizeLookupKey(mainText)}:${cleanDistrict.toLowerCase()}:${cleanPincode}`,
    kind: row.kind,
    source: "malikse",
    mainText,
    secondaryText,
    fullLabel:
      row.kind === "property"
        ? mainText
        : row.kind === "pincode" && cleanPincode
          ? `${cleanPincode}${cleanDistrict ? ` · ${cleanDistrict}` : ""}${cleanState ? `, ${cleanState}` : ""}`
          : secondaryText && !mainText.toLowerCase().includes(secondaryText.toLowerCase())
            ? `${mainText}, ${secondaryText}`
            : mainText,
    state: cleanState,
    district: cleanDistrict || undefined,
    pincode: cleanPincode || undefined,
    lat: Number.isFinite(row.lat) ? row.lat : 0,
    lng: Number.isFinite(row.lng) ? row.lng : 0,
    zoom: row.kind === "state" ? 7.5 : row.kind === "district" ? 11.5 : row.kind === "pincode" ? 13.5 : 14.5,
    availableCount: row.kind === "district" && districtCount > 0 ? districtCount : 1,
    availabilityScope: row.kind === "district" ? "district" : "direct",
  };
}

function enrichAvailability(
  candidate: AddressCandidate,
  propertyPoints: MapPoint[],
  districtCounts: Map<string, number>
): AddressCandidate {
  if (candidate.source === "malikse") {
    return candidate;
  }

  let nearbyCount = 0;
  if (hasValidCoords(candidate) && propertyPoints.length > 0) {
    for (const point of propertyPoints) {
      if (distanceKm(candidate, point) <= NEARBY_RADIUS_KM) {
        nearbyCount += 1;
      }
    }
  }

  if (nearbyCount > 0) {
    return {
      ...candidate,
      availableCount: nearbyCount,
      availabilityScope: candidate.kind === "district" ? "district" : "nearby",
    };
  }

  const distKey = normalizeLookupKey(candidate.district || candidate.mainText);
  const districtCount = distKey ? districtCounts.get(distKey) || 0 : 0;
  if (districtCount > 0) {
    return {
      ...candidate,
      availableCount: districtCount,
      availabilityScope: candidate.kind === "district" ? "district" : "nearby",
    };
  }

  return candidate;
}

function scoreCandidate(query: string, item: AddressCandidate): number {
  const q = normalizeLookupKey(query);
  const tokens = tokenizeSearchQuery(query);
  const main = normalizeLookupKey(item.mainText);
  const secondary = normalizeLookupKey(item.secondaryText);
  const full = `${main} ${secondary}`.trim();

  let score = 0;
  if (main === q) score += 130;
  else if (main.startsWith(q)) score += 95;
  else if (new RegExp(`\\b${q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i").test(main)) score += 72;
  else if (main.includes(q)) score += 50;
  else if (full.includes(q)) score += 30;

  if (tokens.length > 0) {
    const matchedTokens = tokens.filter((t) => full.includes(t)).length;
    score += Math.round((matchedTokens / tokens.length) * 55);
  }

  if (item.source === "malikse" && item.kind === "property") score += 45;
  else if (item.source === "malikse" && item.availableCount > 0) score += 32;
  else if (item.availableCount > 0) score += 22;

  if (item.source === "gazetteer" && item.kind === "district" && main === q) score += 20;

  if (hasValidCoords(item)) {
    if (isInsideBiharBounds(item)) {
      score += 24;
      const dist = distanceKm(BIHAR_CENTER, item);
      score += Math.max(0, 12 - Math.floor(dist / 25));
    }
  } else if (item.state.toLowerCase() === "bihar") {
    score += 18;
  }

  return score;
}

function deduplicateAndRank(query: string, items: AddressCandidate[]): AddressCandidate[] {
  const deduped = new Map<string, AddressCandidate>();

  for (const item of items) {
    const normalizedMain = normalizeLookupKey(item.mainText);
    const normalizedDist = normalizeLookupKey(item.district);
    const key =
      item.kind === "district"
        ? `district:${normalizedDist || normalizedMain}`
        : item.kind === "property"
          ? `property:${normalizedMain}:${normalizedDist}`
          : `${item.kind}:${normalizedMain}:${normalizedDist}`;

    const existing = deduped.get(key);
    if (!existing) {
      deduped.set(key, item);
      continue;
    }

    const preferNew =
      (item.availableCount > existing.availableCount && hasValidCoords(item)) ||
      (existing.source !== "malikse" && item.source === "malikse" && item.availableCount >= existing.availableCount);
    const mergedCount = Math.max(existing.availableCount, item.availableCount);
    const mergedScope =
      existing.availabilityScope === "direct" || item.availabilityScope === "direct"
        ? "direct"
        : mergedCount > 0
          ? existing.kind === "district"
            ? "district"
            : "nearby"
          : "map";

    const chosen = preferNew ? item : existing;
    deduped.set(key, {
      ...chosen,
      placeId: chosen.placeId || existing.placeId || item.placeId,
      lat: hasValidCoords(chosen) ? chosen.lat : existing.lat || item.lat,
      lng: hasValidCoords(chosen) ? chosen.lng : existing.lng || item.lng,
      availableCount: mergedCount,
      availabilityScope: mergedScope,
    });
  }

  return [...deduped.values()]
    .map((item) => ({ item, score: scoreCandidate(query, item) }))
    .sort((a, b) => b.score - a.score || b.item.availableCount - a.item.availableCount)
    .map((entry) => entry.item)
    .slice(0, 8);
}

/** Multi-source address search & availability lookup optimized for fast, progressive Google-Maps behavior. */
export async function fetchAddressAvailability(
  query: string,
  options: {
    type?: PropertyType;
    signal?: AbortSignal;
    propertyPoints?: MapPoint[];
    includeGooglePlaces?: boolean;
    onPartial?: (items: AddressCandidate[]) => void;
  } = {}
): Promise<AddressCandidate[]> {
  const cleanQuery = normalizePlaceText(query);
  if (cleanQuery.length < 2) return [];

  const { type, signal, propertyPoints = [], includeGooglePlaces = true, onPartial } = options;

  if (!cachedRegionCounts({ state: "Bihar", ...(type ? { type } : {}) })) {
    void fetchRegionCounts({ state: "Bihar", ...(type ? { type } : {}) }, signal).catch(() => {});
  }

  const districtCounts = buildDistrictCountsMap(type);
  const cacheKey = `${cleanQuery.toLowerCase()}::${type || "all"}`;
  const cached = suggestionCache.get(cacheKey);
  if (cached && Date.now() - cached.at < QUERY_CACHE_TTL_MS) {
    const hits = cached.items.map((item) => enrichAvailability(item, propertyPoints, districtCounts));
    if (!signal?.aborted && hits.length > 0) onPartial?.(hits);
    return hits;
  }

  const gazetteer = localDistrictCandidates(cleanQuery, districtCounts);
  const landmarks = localLandmarkCandidates(cleanQuery, districtCounts);
  const rankNow = (items: AddressCandidate[]) =>
    deduplicateAndRank(
      cleanQuery,
      items.map((item) => enrichAvailability(item, propertyPoints, districtCounts))
    );

  // 0ms: Immediately surface local Bihar districts & landmarks.
  const localHits = [...gazetteer, ...landmarks];
  if (!signal?.aborted && localHits.length > 0 && onPartial) {
    onPartial(rankNow(localHits));
  }

  // Launch backend MalikSe lookup and Google Places V1 in parallel.
  // Avoid letting slow Photon (12s+ stalls) block the dropdown when Google Places is active and returns hits.
  let backendCandidates: AddressCandidate[] = [];
  let googleRows: AddressCandidate[] = [];
  let photonRows: AddressCandidate[] = [];

  const backendPromise = fetchBackendSuggestions(cleanQuery, type, signal).then((rows) => {
    backendCandidates = rows
      .map((row) => normalizeBackendCandidate(row, districtCounts))
      .filter((item): item is AddressCandidate => Boolean(item));
    if (!signal?.aborted && onPartial && (localHits.length > 0 || backendCandidates.length > 0)) {
      onPartial(rankNow([...localHits, ...backendCandidates, ...googleRows]));
    }
  });

  const googlePromise = fetchGoogleAutocompleteSafe(cleanQuery, includeGooglePlaces, signal).then(
    (rows) => {
      googleRows = rows;
      if (!signal?.aborted && onPartial && googleRows.length > 0) {
        onPartial(rankNow([...localHits, ...backendCandidates, ...googleRows]));
      }
    }
  );

  // When Google Places is disabled or no API key is configured, query Photon in parallel right away.
  const shouldRunPhotonEagerly = !includeGooglePlaces || !getGoogleMapsKey();
  const eagerPhotonPromise = shouldRunPhotonEagerly
    ? fetchPhotonSuggestions(cleanQuery, signal).then((rows) => {
        photonRows = rows;
      })
    : Promise.resolve();

  await Promise.all([backendPromise, googlePromise, eagerPhotonPromise]);
  if (signal?.aborted) return [];

  let combined = [...localHits, ...backendCandidates, ...googleRows, ...photonRows];

  // Fallback to Photon (capped at 1.8s) only when Google Places returned nothing and local/backend didn't yield real-world hits.
  if (!shouldRunPhotonEagerly && googleRows.length === 0 && backendCandidates.length === 0 && landmarks.length === 0) {
    photonRows = await fetchPhotonSuggestions(cleanQuery, signal);
    if (signal?.aborted) return [];
    combined = [...combined, ...photonRows];
  }

  const realWorldHits = combined.filter(
    (item) => item.source === "osm" || item.source === "google" || item.id.startsWith("landmark:")
  );
  if (realWorldHits.length === 0 && backendCandidates.length === 0 && cleanQuery.length >= 2) {
    let nominatimRows = await fetchNominatimSuggestions(cleanQuery, signal);
    if (signal?.aborted) return [];
    if (
      nominatimRows.length === 0 &&
      !isIndianPincode(cleanQuery) &&
      !EXPLICIT_INDIA_SCOPE_RE.test(cleanQuery)
    ) {
      nominatimRows = await fetchNominatimSuggestions(`${cleanQuery}, Bihar, India`, signal);
      if (signal?.aborted) return [];
    }
    combined = [...combined, ...nominatimRows];
  }

  const ranked = rankNow(combined);

  if (!signal?.aborted && ranked.length > 0) {
    suggestionCache.delete(cacheKey);
    suggestionCache.set(cacheKey, { at: Date.now(), items: ranked });
    if (suggestionCache.size > MAX_CACHE_ENTRIES) {
      const oldest = suggestionCache.keys().next().value;
      if (oldest) suggestionCache.delete(oldest);
    }
  }

  return ranked;
}

/** Resolve missing coordinates (for example a Google Place prediction) on selection. */
export async function ensureCandidateCoordinates(
  candidate: AddressCandidate,
  signal?: AbortSignal
): Promise<AddressCandidate> {
  if (hasValidCoords(candidate)) return candidate;

  if (candidate.placeId) {
    const v1Geo = await resolveGooglePlaceDetailsV1(candidate.placeId, signal);
    if (v1Geo && hasValidCoords(v1Geo)) {
      return { ...candidate, lat: v1Geo.lat, lng: v1Geo.lng };
    }
    const sdkGeo = await geocodePlaceId(candidate.placeId).catch(() => null);
    if (sdkGeo && hasValidCoords(sdkGeo)) {
      return { ...candidate, lat: sdkGeo.lat, lng: sdkGeo.lng };
    }
  }

  const rawPin =
    (candidate.pincode && isIndianPincode(candidate.pincode) ? candidate.pincode.trim() : "") ||
    (isIndianPincode(candidate.mainText) ? candidate.mainText.trim() : "");
  const queryLabel =
    rawPin && (candidate.kind === "pincode" || candidate.id.startsWith("pincode:"))
      ? rawPin
      : (candidate.fullLabel || candidate.mainText).replace(/^pin\s+/i, "").trim();
  const restGeo = await geocodeGoogleAddressRest(queryLabel, signal);
  if (restGeo && hasValidCoords(restGeo)) {
    return { ...candidate, lat: restGeo.lat, lng: restGeo.lng };
  }

  if (!rawPin || candidate.kind !== "pincode") {
    const [osm] = await fetchPhotonSuggestions(queryLabel, signal);
    if (osm && hasValidCoords(osm)) {
      return { ...candidate, lat: osm.lat, lng: osm.lng };
    }
  }

  const [nom] = await fetchNominatimSuggestions(queryLabel, signal);
  if (nom && hasValidCoords(nom)) {
    return { ...candidate, lat: nom.lat, lng: nom.lng };
  }

  const geo = await geocodeAddress(queryLabel).catch(() => null);
  if (geo && hasValidCoords(geo)) {
    return { ...candidate, lat: geo.lat, lng: geo.lng };
  }

  return candidate;
}

/** Resolve a submitted search query to a deterministic map focus and property query strategy. */
export async function resolveSearchAddress(
  query: string,
  options: {
    type?: PropertyType;
    signal?: AbortSignal;
    propertyPoints?: MapPoint[];
    currentSuggestions?: AddressCandidate[];
    suggestionsQuery?: string;
  } = {}
): Promise<SearchResolution> {
  const cleanQuery = normalizePlaceText(query);
  if (!cleanQuery) return { kind: "keyword", query: "" };

  if (isKeywordOnlyQuery(cleanQuery)) {
    return { kind: "keyword", query: cleanQuery };
  }

  const suggestionsFresh =
    Boolean(options.currentSuggestions?.length) &&
    normalizeLookupKey(options.suggestionsQuery) === normalizeLookupKey(cleanQuery);

  const candidates = suggestionsFresh
    ? options.currentSuggestions!
    : await fetchAddressAvailability(cleanQuery, options);

  if (options.signal?.aborted) return { kind: "unmatched", query: cleanQuery };

  const primary = candidates[0];
  if (!primary) {
    const cleanPin = isIndianPincode(cleanQuery) ? cleanQuery : undefined;
    const restDirect = await geocodeGoogleAddressRest(cleanQuery, options.signal);
    if (restDirect && hasValidCoords(restDirect)) {
      const formatted = normalizePlaceText(restDirect.formattedAddress) || cleanQuery;
      const inferredDistrict = extractDistrictFromAddressText(formatted);
      const isBihar = /\bbihar\b/i.test(formatted) || Boolean(inferredDistrict) || (cleanPin ? isBiharPincode(cleanPin) : false);
      const candidate: AddressCandidate = {
        id: `google-direct:${restDirect.lat.toFixed(4)},${restDirect.lng.toFixed(4)}`,
        kind: cleanPin ? "pincode" : "address",
        source: "google",
        mainText: cleanQuery,
        secondaryText: formatted || (isBihar ? "Bihar, India" : "India"),
        fullLabel: formatted,
        state: isBihar ? "Bihar" : "India",
        district: inferredDistrict,
        pincode: cleanPin,
        lat: restDirect.lat,
        lng: restDirect.lng,
        zoom: cleanPin ? 13.5 : 14.5,
        availableCount: 0,
        availabilityScope: "map",
      };
      return {
        kind: "nearby",
        query: cleanQuery,
        focus: { lat: restDirect.lat, lng: restDirect.lng, zoom: candidate.zoom, label: cleanQuery },
        candidate,
      };
    }
    const nominatim = await fetchNominatimSuggestions(cleanQuery, options.signal);
    const directNom = nominatim[0];
    if (directNom && hasValidCoords(directNom)) {
      return {
        kind: directNom.kind === "district" ? "region" : "nearby",
        query: cleanQuery,
        focus: {
          lat: directNom.lat,
          lng: directNom.lng,
          zoom: directNom.zoom,
          label: directNom.mainText,
        },
        candidate: directNom,
      };
    }
    return { kind: "unmatched", query: cleanQuery };
  }

  const resolved = await ensureCandidateCoordinates(primary, options.signal);
  if (!hasValidCoords(resolved)) {
    return { kind: "unmatched", query: cleanQuery };
  }

  if (resolved.kind === "district" || resolved.kind === "state") {
    return {
      kind: "region",
      query: resolved.district || resolved.mainText,
      focus: {
        lat: resolved.lat,
        lng: resolved.lng,
        zoom: resolved.zoom || 11.5,
        label: resolved.mainText,
      },
      candidate: resolved,
    };
  }

  return {
    kind: "nearby",
    query: cleanQuery,
    focus: {
      lat: resolved.lat,
      lng: resolved.lng,
      zoom: resolved.kind === "pincode" ? 13.5 : 14.5,
      label: resolved.mainText,
    },
    candidate: resolved,
  };
}
