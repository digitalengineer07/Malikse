import { isAxiosError } from "axios";
import Constants from "expo-constants";
import { randomUUID } from "expo-crypto";
import { Platform } from "react-native";
import { BIHAR_DISTRICTS_DATA } from "../geo-data/biharDistrictsData";
import type { PropertyType } from "../types/property.types";
import { fetchGooglePlaceSuggestions, geocodeAddress, geocodePlaceId } from "../utils/googleMaps";
import { validMapPoint, type MapFocus, type MapPoint } from "../utils/nativeMapHtml";
import api from "./authService";
import { cachedRegionCounts, fetchRegionCounts, type LocationSuggestion } from "./regionService";

export type AddressCandidate = {
  id: string;
  kind: "state" | "district" | "pincode" | "address";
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

const BIHAR_CENTER = { lat: 25.61, lng: 85.13 };
const NEARBY_RADIUS_KM = 25;
const RADIANS = Math.PI / 180;
const EARTH_RADIUS_KM = 6371;
const QUERY_CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 40;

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
const serverPlacesCache = new Map<string, { at: number; items: AddressCandidate[] }>();
let googlePlacesSessionToken: string | undefined;
let serverPlacesSessionToken: string | undefined;

function getServerSessionToken(): string {
  serverPlacesSessionToken ??= randomUUID();
  return serverPlacesSessionToken;
}

export async function fetchServerGoogleAutocomplete(
  q: string,
  signal?: AbortSignal
): Promise<AddressCandidate[]> {
  const clean = normalizePlaceText(q);
  if (clean.length < 2) return [];

  const cacheKey = clean.toLowerCase();
  const cached = serverPlacesCache.get(cacheKey);
  if (cached && Date.now() - cached.at < QUERY_CACHE_TTL_MS) {
    return cached.items;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2400);
  const onParentAbort = () => controller.abort();
  signal?.addEventListener("abort", onParentAbort, { once: true });

  try {
    const { data } = await api.post<
      { placeId: string; label: string; mainText?: string; secondaryText?: string }[]
    >(
      "/parcel-places/autocomplete",
      { input: clean, sessionToken: getServerSessionToken() },
      { signal: controller.signal }
    );
    const list = Array.isArray(data) ? data : [];
    const mapped: AddressCandidate[] = list.flatMap((row) => {
      if (!row?.placeId || !row?.label) return [];
      const full = normalizePlaceText(row.label);
      const mainText = normalizePlaceText(row.mainText || full.split(",")[0] || full);
      const secondaryText = normalizePlaceText(
        row.secondaryText || full.slice(mainText.length).replace(/^,\s*/, "")
      );
      const district = extractDistrictFromAddressText(full);
      const isBihar = /\bbihar\b/i.test(full) || Boolean(district);
      const isDistrictMatch = Boolean(
        district && normalizeLookupKey(mainText) === normalizeLookupKey(district)
      );
      return [
        {
          id: `google:${row.placeId}`,
          kind: isDistrictMatch ? ("district" as const) : ("address" as const),
          source: "google" as const,
          mainText,
          secondaryText: secondaryText || (isBihar ? "Bihar, India" : "India"),
          fullLabel: full,
          state: isBihar ? "Bihar" : "India",
          district,
          placeId: row.placeId,
          lat: 0,
          lng: 0,
          zoom: isDistrictMatch ? 12.5 : 15.5,
          availableCount: 0,
          availabilityScope: "map" as const,
        },
      ];
    });
    if (mapped.length > 0 && !signal?.aborted) {
      serverPlacesCache.delete(cacheKey);
      serverPlacesCache.set(cacheKey, { at: Date.now(), items: mapped });
      if (serverPlacesCache.size > MAX_CACHE_ENTRIES) {
        const oldest = serverPlacesCache.keys().next().value;
        if (oldest) serverPlacesCache.delete(oldest);
      }
    }
    return mapped.slice(0, 8);
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", onParentAbort);
  }
}

export async function resolveServerGooglePlace(
  placeId: string,
  signal?: AbortSignal
): Promise<{ lat: number; lng: number; formattedAddress?: string } | null> {
  if (!placeId) return null;
  const token = serverPlacesSessionToken;
  serverPlacesSessionToken = undefined;
  try {
    const { data } = await api.post<{ lat: number; lng: number; formattedAddress?: string }>(
      "/parcel-places/resolve",
      { placeId, ...(token ? { sessionToken: token } : {}) },
      { signal }
    );
    return hasValidCoords(data)
      ? { lat: data.lat, lng: data.lng, formattedAddress: data.formattedAddress }
      : null;
  } catch {
    return null;
  }
}

function getGoogleMapsKey(): string {
  return (
    process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY?.trim() ||
    String(
      (Constants.expoConfig?.extra as { googleMapsApiKey?: string } | undefined)?.googleMapsApiKey || ""
    ).trim()
  );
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
    .map(token => token.replace(/[^a-z0-9\u0900-\u097f-]/gi, ""))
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

function hasValidCoords(point?: { lat?: number; lng?: number }): boolean {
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

  const tokens = tokenizeSearchQuery(term).filter(t => t.length >= 2);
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
  return tokens.every(token => KEYWORD_ALIASES.has(token));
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

async function fetchBackendSuggestions(
  q: string,
  type?: PropertyType,
  signal?: AbortSignal
): Promise<LocationSuggestion[]> {
  try {
    const res = await api.get("/properties/regions/suggest", {
      params: { q, ...(type ? { type } : {}) },
      signal,
      timeout: 4000,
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
  const timeout = setTimeout(() => controller.abort(), 3500);
  const onParentAbort = () => controller.abort();
  signal?.addEventListener("abort", onParentAbort, { once: true });

  try {
    const params = new URLSearchParams({
      q: q.trim(),
      limit: "6",
      lat: String(BIHAR_CENTER.lat),
      lon: String(BIHAR_CENTER.lng),
      zoom: "10",
    });
    const res = await fetch(`https://photon.komoot.io/api/?${params.toString()}`, {
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        ...(Platform.OS !== "web" ? { "User-Agent": "MalikSeApp/3.1" } : {}),
      },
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
        .filter(part => part.toLowerCase() !== primary.toLowerCase());
      const uniqueSecondary = [...new Set(secondaryParts)];
      const secondaryText = uniqueSecondary.join(", ");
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
  const timeout = setTimeout(() => controller.abort(), 4000);
  const onParentAbort = () => controller.abort();
  signal?.addEventListener("abort", onParentAbort, { once: true });

  try {
    const params = new URLSearchParams({
      q: q.trim(),
      format: "jsonv2",
      countrycodes: "in",
      addressdetails: "1",
      limit: "5",
      viewbox: "83.1,27.6,88.5,24.0",
    });
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        ...(Platform.OS !== "web" ? { "User-Agent": "MalikSeApp/3.1 (support@malikse.com)" } : {}),
      },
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
        .filter(part => part.toLowerCase() !== primary.toLowerCase());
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

function extractDistrictFromAddressText(text: string): string | undefined {
  const lower = normalizeLookupKey(text);
  if (!lower) return undefined;
  for (const d of BIHAR_DISTRICTS_DATA) {
    if (
      lower.includes(d.name.toLowerCase()) ||
      lower.includes(d.headquarters.toLowerCase()) ||
      (d.name === "Patna" && /\b(danapur|dinapur|bihta|phulwari|khagaul|kankarbagh|boring road|bailey road)\b/i.test(lower))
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
  const timeout = setTimeout(() => controller.abort(), 3500);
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

    return (data.suggestions || []).flatMap(entry => {
      const pred = entry.placePrediction;
      const placeId = pred?.placeId;
      const full = normalizePlaceText(pred?.text?.text);
      if (!placeId || !full) return [];
      const mainText = normalizePlaceText(pred?.structuredFormat?.mainText?.text) || full.split(",")[0] || full;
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
    }).slice(0, 8);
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
    const res = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}${tokenParam}`, {
      signal: controller.signal,
      headers: {
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask": "location,formattedAddress",
      },
    });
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
  signal?: AbortSignal,
  forceBihar = true
): Promise<{ lat: number; lng: number; formattedAddress?: string } | null> {
  const key = getGoogleMapsKey();
  if (!key || !address.trim()) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  const onParentAbort = () => controller.abort();
  signal?.addEventListener("abort", onParentAbort, { once: true });

  try {
    const clean = address.trim();
    const formattedQuery = forceBihar && !/bihar/i.test(clean) ? `${clean}, Bihar, India` : clean;
    const params = new URLSearchParams({
      address: formattedQuery,
      components: "country:IN",
      key,
    });
    const res = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?${params.toString()}`, {
      signal: controller.signal,
    });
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

  if (getGoogleMapsKey()) {
    const restRows = await fetchGooglePlacesV1Autocomplete(q, signal);
    if (restRows.length > 0) return restRows;
  }

  // Server-backed Google Places search (uses GOOGLE_PLACES_SERVER_API_KEY across Android & Web).
  const serverRows = await fetchServerGoogleAutocomplete(q, signal);
  if (serverRows.length > 0) return serverRows;

  // Fallback to Web Maps JS SDK when key allows browser JS SDK directly.
  if (Platform.OS === "web" && getGoogleMapsKey()) {
    try {
      const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 2500));
      const list = await Promise.race([fetchGooglePlaceSuggestions(q), timeout]);
      return (list || []).slice(0, 5).map(item => ({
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
  }
  return [];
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
    const tokenMatch = tokens.length > 0 && tokens.every(token => combined.includes(token));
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

function normalizeBackendCandidate(
  row: LocationSuggestion,
  districtCounts: Map<string, number>
): AddressCandidate | null {
  if (!hasValidCoords(row)) return null;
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
  } else if (row.kind === "address") {
    const parts = rawLabel.split(",").map(p => normalizePlaceText(p)).filter(Boolean);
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
      row.kind === "pincode" && cleanPincode
        ? `${cleanPincode}${cleanDistrict ? ` · ${cleanDistrict}` : ""}${cleanState ? `, ${cleanState}` : ""}`
        : secondaryText && !mainText.toLowerCase().includes(secondaryText.toLowerCase())
          ? `${mainText}, ${secondaryText}`
          : mainText,
    state: cleanState,
    district: cleanDistrict || undefined,
    pincode: cleanPincode || undefined,
    lat: row.lat,
    lng: row.lng,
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
    const matchedTokens = tokens.filter(t => full.includes(t)).length;
    score += Math.round((matchedTokens / tokens.length) * 55);
  }

  if (item.source === "malikse" && item.availableCount > 0) score += 32;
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
        : `${item.kind}:${normalizedMain}:${normalizedDist}`;

    const existing = deduped.get(key);
    if (!existing) {
      deduped.set(key, item);
      continue;
    }

    // Merge richer coordinate/availability data when collapsing duplicates.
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
    .map(item => ({ item, score: scoreCandidate(query, item) }))
    .sort((a, b) => b.score - a.score || b.item.availableCount - a.item.availableCount)
    .map(entry => entry.item)
    .slice(0, 8);
}

/**
 * Multi-source address search & availability lookup optimized for Google-Maps behavior.
 */
export async function fetchAddressAvailability(
  query: string,
  options: {
    type?: PropertyType;
    signal?: AbortSignal;
    propertyPoints?: MapPoint[];
    includeGooglePlaces?: boolean;
  } = {}
): Promise<AddressCandidate[]> {
  const cleanQuery = normalizePlaceText(query);
  if (cleanQuery.length < 2) return [];

  const { type, signal, propertyPoints = [], includeGooglePlaces = true } = options;

  // Ensure Bihar district counts are warm in cache when possible.
  if (!cachedRegionCounts({ state: "Bihar", ...(type ? { type } : {}) })) {
    void fetchRegionCounts({ state: "Bihar", ...(type ? { type } : {}) }, signal).catch(() => { });
  }

  const districtCounts = buildDistrictCountsMap(type);
  const cacheKey = `${cleanQuery.toLowerCase()}::${type || "all"}`;
  const cached = suggestionCache.get(cacheKey);
  if (cached && Date.now() - cached.at < QUERY_CACHE_TTL_MS) {
    return cached.items.map(item => enrichAvailability(item, propertyPoints, districtCounts));
  }

  const gazetteer = localDistrictCandidates(cleanQuery, districtCounts);

  const [backendRows, googleRows] = await Promise.all([
    fetchBackendSuggestions(cleanQuery, type, signal),
    fetchGoogleAutocompleteSafe(cleanQuery, includeGooglePlaces, signal),
  ]);

  if (signal?.aborted) return [];

  const backendCandidates = backendRows
    .map(row => normalizeBackendCandidate(row, districtCounts))
    .filter((item): item is AddressCandidate => Boolean(item));

  let combined = [...gazetteer, ...backendCandidates, ...googleRows];

  // Only hit slower OSM Photon/Nominatim fallback if Google + MalikSe found nothing.
  if (googleRows.length === 0 && backendCandidates.length === 0 && !signal?.aborted) {
    const photonRows = await fetchPhotonSuggestions(cleanQuery, signal);
    if (signal?.aborted) return [];
    combined = [...combined, ...photonRows];

    if (photonRows.length === 0 && cleanQuery.length >= 3) {
      const nominatimRows = await fetchNominatimSuggestions(cleanQuery, signal);
      if (signal?.aborted) return [];
      combined = [...combined, ...nominatimRows];
    }
  }

  const enriched = combined.map(item => enrichAvailability(item, propertyPoints, districtCounts));
  const ranked = deduplicateAndRank(cleanQuery, enriched);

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
    const serverGeo = await resolveServerGooglePlace(candidate.placeId, signal);
    if (serverGeo && hasValidCoords(serverGeo)) {
      return { ...candidate, lat: serverGeo.lat, lng: serverGeo.lng };
    }
    const v1Geo = await resolveGooglePlaceDetailsV1(candidate.placeId, signal);
    if (v1Geo && hasValidCoords(v1Geo)) {
      return { ...candidate, lat: v1Geo.lat, lng: v1Geo.lng };
    }
    if (Platform.OS === "web") {
      const sdkGeo = await geocodePlaceId(candidate.placeId).catch(() => null);
      if (sdkGeo && hasValidCoords(sdkGeo)) {
        return { ...candidate, lat: sdkGeo.lat, lng: sdkGeo.lng };
      }
    }
  }

  const queryLabel = candidate.fullLabel || candidate.mainText;
  const restGeo = await geocodeGoogleAddressRest(queryLabel, signal);
  if (restGeo && hasValidCoords(restGeo)) {
    return { ...candidate, lat: restGeo.lat, lng: restGeo.lng };
  }

  const [osm] = await fetchPhotonSuggestions(queryLabel, signal);
  if (osm && hasValidCoords(osm)) {
    return { ...candidate, lat: osm.lat, lng: osm.lng };
  }

  const [nom] = await fetchNominatimSuggestions(queryLabel, signal);
  if (nom && hasValidCoords(nom)) {
    return { ...candidate, lat: nom.lat, lng: nom.lng };
  }

  if (Platform.OS === "web") {
    const geo = await geocodeAddress(queryLabel).catch(() => null);
    if (geo && hasValidCoords(geo)) {
      return { ...candidate, lat: geo.lat, lng: geo.lng };
    }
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
    const restDirect = await geocodeGoogleAddressRest(cleanQuery, options.signal);
    if (restDirect && hasValidCoords(restDirect)) {
      const candidate: AddressCandidate = {
        id: `google-direct:${restDirect.lat.toFixed(4)},${restDirect.lng.toFixed(4)}`,
        kind: "address",
        source: "google",
        mainText: cleanQuery,
        secondaryText: normalizePlaceText(restDirect.formattedAddress) || "Bihar, India",
        fullLabel: normalizePlaceText(restDirect.formattedAddress) || cleanQuery,
        state: "Bihar",
        district: extractDistrictFromAddressText(restDirect.formattedAddress || cleanQuery),
        lat: restDirect.lat,
        lng: restDirect.lng,
        zoom: 14.5,
        availableCount: 0,
        availabilityScope: "map",
      };
      return {
        kind: "nearby",
        query: cleanQuery,
        focus: { lat: restDirect.lat, lng: restDirect.lng, zoom: 14.5, label: cleanQuery },
        candidate,
      };
    }
    const nominatim = await fetchNominatimSuggestions(cleanQuery, options.signal);
    const directNom = nominatim[0];
    if (directNom && hasValidCoords(directNom)) {
      return {
        kind: directNom.kind === "district" ? "region" : "nearby",
        query: cleanQuery,
        focus: { lat: directNom.lat, lng: directNom.lng, zoom: directNom.zoom, label: directNom.mainText },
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
      focus: { lat: resolved.lat, lng: resolved.lng, zoom: resolved.zoom || 11.5, label: resolved.mainText },
      candidate: resolved,
    };
  }

  return {
    kind: "nearby",
    query: cleanQuery,
    focus: { lat: resolved.lat, lng: resolved.lng, zoom: resolved.kind === "pincode" ? 13.5 : 14.5, label: resolved.mainText },
    candidate: resolved,
  };
}

/**
 * Queries all available Google Maps / Places addresses across India for the
 * property plot picker, falling back to Photon/Nominatim if Places REST or
 * browser SDK is unavailable on the current build/key.
 */
export async function searchAllGoogleAddresses(
  query: string,
  signal?: AbortSignal,
  includeOsmFallback = true
): Promise<AddressCandidate[]> {
  const clean = query.trim();
  if (clean.length < 2) return [];

  const googleRows = await fetchGoogleAutocompleteSafe(clean, true, signal);
  if (googleRows.length > 0 || !includeOsmFallback) return googleRows.slice(0, 8);

  const [photonRows, nomRows] = await Promise.all([
    fetchPhotonSuggestions(clean, signal).catch(() => [] as AddressCandidate[]),
    fetchNominatimSuggestions(clean, signal).catch(() => [] as AddressCandidate[]),
  ]);

  const seen = new Set<string>();
  const combined: AddressCandidate[] = [];
  for (const row of [...photonRows, ...nomRows]) {
    const key = normalizeLookupKey(`${row.mainText}|${row.secondaryText}`);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    combined.push(row);
    if (combined.length >= 8) break;
  }
  return combined;
}

/**
 * Resolves a selected Google Place ID or free-text address into exact lat/lng
 * coordinates using server Places, Places API v1, Web Maps JS SDK, Geocoding REST, or OSM.
 */
export async function resolveGoogleAddressPoint(
  placeId: string | undefined,
  label: string,
  signal?: AbortSignal
): Promise<{ lat: number; lng: number; formattedAddress?: string } | null> {
  if (placeId) {
    const serverDetails = await resolveServerGooglePlace(placeId, signal);
    if (serverDetails) return serverDetails;
    const details = await resolveGooglePlaceDetailsV1(placeId, signal);
    if (details) return details;
    if (Platform.OS === "web" && getGoogleMapsKey()) {
      try {
        const jsPoint = await geocodePlaceId(placeId);
        if (jsPoint && hasValidCoords(jsPoint)) {
          return { lat: jsPoint.lat, lng: jsPoint.lng, formattedAddress: label };
        }
      } catch {
        // Fallback below.
      }
    }
  }

  const clean = label.trim();
  if (!clean) return null;

  const restPoint = await geocodeGoogleAddressRest(clean, signal, false);
  if (restPoint) return restPoint;

  if (Platform.OS === "web" && getGoogleMapsKey()) {
    try {
      const jsAddr = await geocodeAddress(clean);
      if (jsAddr && hasValidCoords(jsAddr)) {
        return { lat: jsAddr.lat, lng: jsAddr.lng, formattedAddress: clean };
      }
    } catch {
      // Fallback below.
    }
  }

  const nomRows = await fetchNominatimSuggestions(clean, signal).catch(() => [] as AddressCandidate[]);
  const first = nomRows[0];
  return first && hasValidCoords(first)
    ? { lat: first.lat, lng: first.lng, formattedAddress: first.fullLabel }
    : null;
}
