import api from "./authService";
import { fetchGooglePlaceSuggestions } from "../utils/googleMaps";
import { BIHAR_DISTRICTS_DATA } from "../geo-data/biharDistrictsData";
import type { PropertyType } from "../types/property.types";
import { searchGeneration, searchKey } from "./searchCache";
export type RegionGroup = { key: string; name: string; count: number; lat: number; lng: number };
export type RegionCounts = { level: "state" | "district" | "pincode"; groups: RegionGroup[] };
export type LocationSuggestion = { kind: "state" | "district" | "pincode" | "address"; label: string; state: string; district?: string; pincode?: string; lat: number; lng: number; placeId?: string };
type RegionFilters = { state?: string; district?: string; type?: PropertyType };
const regionResults = new Map<string, { data: RegionCounts; fetchedAt: number; generation: number }>();
const suggestCache = new Map<string, { data: LocationSuggestion[]; fetchedAt: number }>();
let suggestSessionToken = "";
function nextSuggestToken() {
  if (!suggestSessionToken) {
    suggestSessionToken = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
  }
  return suggestSessionToken;
}
export function cachedRegionCounts(filters: RegionFilters): RegionCounts | undefined {
  const cached = regionResults.get(searchKey(filters));
  return cached && cached.generation === searchGeneration && Date.now() - cached.fetchedAt < 300000
    ? cached.data : undefined;
}
export async function fetchRegionCounts(filters: RegionFilters, signal?: AbortSignal): Promise<RegionCounts> {
  const key = searchKey(filters);
  const cached = regionResults.get(key);
  if (cached && cached.generation === searchGeneration && Date.now() - cached.fetchedAt < 15000) return cached.data;
  const generation = searchGeneration;
  const data: RegionCounts = (await api.get("/properties/regions", { params: filters, signal })).data;
  if (generation === searchGeneration && !signal?.aborted) {
    regionResults.delete(key);
    regionResults.set(key, { data, fetchedAt: Date.now(), generation });
    if (regionResults.size > 20) regionResults.delete(regionResults.keys().next().value!);
  }
  return data;
}
export async function fetchLocationSuggestions(
  q: string,
  type?: PropertyType,
  signal?: AbortSignal,
  includeGooglePlaces = true,
): Promise<LocationSuggestion[]> {
  const clean = q.trim();
  const term = clean.toLowerCase();
  if (!term || term.length < 2) return [];

  const cacheKey = `${term}::${type || "all"}::${includeGooglePlaces ? "g" : "n"}`;
  const cachedSuggest = suggestCache.get(cacheKey);
  if (cachedSuggest && Date.now() - cachedSuggest.fetchedAt < 300000) {
    return cachedSuggest.data;
  }

  // 1. Instant local matching for Bihar districts & prominent economic corridors
  const districtMatches: LocationSuggestion[] = [];
  for (const d of BIHAR_DISTRICTS_DATA) {
    const matchesName = d.name.toLowerCase().includes(term);
    const matchesHQ = d.headquarters.toLowerCase().includes(term);
    const matchesHub = d.prominentHubs.toLowerCase().includes(term);
    if (matchesName || matchesHQ || matchesHub) {
      districtMatches.push({
        kind: "district",
        label: `${d.name}, Bihar`,
        state: "Bihar",
        district: d.name,
        lat: d.lat,
        lng: d.lng,
      });
    }
  }

  // 2. Query MongoDB backend for verified property titles, blocks, mauzas and pincodes
  const backendPromise = api
    .get("/properties/regions/suggest", { params: { q: clean, type }, signal })
    .then((res) => (Array.isArray(res.data) ? (res.data as LocationSuggestion[]) : []))
    .catch(() => [] as LocationSuggestion[]);

  // 3. Query Google Places API (server proxy first for Android/Web, then JS SDK fallback)
  const serverGooglePromise = includeGooglePlaces
    ? api
        .post<{ placeId: string; label: string }[]>(
          "/parcel-places/autocomplete",
          { input: clean, sessionToken: nextSuggestToken() },
          { signal }
        )
        .then((res): LocationSuggestion[] =>
          (Array.isArray(res.data) ? res.data : []).slice(0, 6).map((p) => ({
            kind: "address" as const,
            label: p.label,
            state: /\bbihar\b/i.test(p.label) ? "Bihar" : "India",
            placeId: p.placeId,
            lat: 0,
            lng: 0,
          }))
        )
        .catch(() => [] as LocationSuggestion[])
    : Promise.resolve([] as LocationSuggestion[]);

  const jsGooglePromise = includeGooglePlaces
    ? fetchGooglePlaceSuggestions(clean)
        .then((places): LocationSuggestion[] =>
          places.slice(0, 5).map((p) => ({
            kind: "address" as const,
            label: p.description,
            state: "Bihar",
            placeId: p.placeId,
            lat: 0,
            lng: 0,
          }))
        )
        .catch(() => [] as LocationSuggestion[])
    : Promise.resolve([] as LocationSuggestion[]);

  const [backendList, serverGoogleList, jsGoogleList] = await Promise.all([
    backendPromise,
    serverGooglePromise,
    jsGooglePromise,
  ]);
  const googleList = serverGoogleList.length > 0 ? serverGoogleList : jsGoogleList;

  const seen = new Set<string>();
  const results: LocationSuggestion[] = [];
  const norm = (v?: string) => String(v || "").replace(/\s*,\s*/g, ", ").replace(/\s+/g, " ").trim();

  for (const item of [...districtMatches, ...backendList, ...googleList]) {
    const cleanLabel = norm(item.label);
    const key = `${item.kind}:${cleanLabel.toLowerCase()}`;
    if (!seen.has(key)) {
      seen.add(key);
      results.push({
        ...item,
        label: cleanLabel,
        state: norm(item.state),
        district: item.district ? norm(item.district) : undefined,
        pincode: item.pincode ? norm(item.pincode) : undefined,
      });
    }
    if (results.length >= 8) break;
  }

  if (!signal?.aborted && results.length > 0) {
    suggestCache.delete(cacheKey);
    suggestCache.set(cacheKey, { data: results, fetchedAt: Date.now() });
    if (suggestCache.size > 40) suggestCache.delete(suggestCache.keys().next().value!);
  }

  return results;
}
