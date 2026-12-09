import api from "./authService";

const REC_CACHE_TTL_MS = 180_000;
const REC_STORAGE_PREFIX = "malikse_rec_v1:";

export interface CachedRecommendationEntry {
  data: any[];
  nextCursor: string;
  cachedAt: number;
}

const memoryCache = new Map<string, CachedRecommendationEntry>();
const pendingFetches = new Map<string, Promise<{ data: any[]; nextCursor: string }>>();
let cacheGeneration = 0;

/** Strip volatile refresh timestamps so identical feeds share cache across mounts/reloads. */
export function normalizeRecommendationPath(path: string): string {
  const [base, rawQuery] = path.split("?");
  if (!rawQuery) return base;
  const params = new URLSearchParams(rawQuery);
  params.delete("refresh");
  const sorted = Array.from(params.entries()).sort(([a], [b]) => a.localeCompare(b));
  const query = new URLSearchParams(sorted).toString();
  return query ? `${base}?${query}` : base;
}

function buildCacheKey(path: string, userId?: string): string {
  return `${userId || "guest"}:${normalizeRecommendationPath(path)}`;
}

export function readCachedRecommendation(
  path: string,
  userId?: string
): CachedRecommendationEntry | null {
  if (!path.startsWith("/recommendations")) return null;
  const key = buildCacheKey(path, userId);
  const now = Date.now();
  const inMemory = memoryCache.get(key);
  if (inMemory && now - inMemory.cachedAt < REC_CACHE_TTL_MS) {
    return inMemory;
  }
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(`${REC_STORAGE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedRecommendationEntry;
    if (!parsed || !Array.isArray(parsed.data) || now - Number(parsed.cachedAt || 0) >= REC_CACHE_TTL_MS) {
      window.sessionStorage.removeItem(`${REC_STORAGE_PREFIX}${key}`);
      return null;
    }
    memoryCache.set(key, parsed);
    return parsed;
  } catch {
    return null;
  }
}

export function writeCachedRecommendation(
  path: string,
  userId: string | undefined,
  data: any[],
  nextCursor = ""
): void {
  if (!path.startsWith("/recommendations") || !Array.isArray(data)) return;
  const key = buildCacheKey(path, userId);
  const entry: CachedRecommendationEntry = {
    data,
    nextCursor,
    cachedAt: Date.now(),
  };
  memoryCache.delete(key);
  memoryCache.set(key, entry);
  if (memoryCache.size > 24) {
    const oldest = memoryCache.keys().next().value;
    if (oldest) memoryCache.delete(oldest);
  }
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(`${REC_STORAGE_PREFIX}${key}`, JSON.stringify(entry));
  } catch {
    // Ignore storage quota errors
  }
}

export function invalidateRecommendationsCache(): void {
  cacheGeneration++;
  memoryCache.clear();
  pendingFetches.clear();
  if (typeof window === "undefined") return;
  try {
    const toDelete: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const k = window.sessionStorage.key(i);
      if (k && k.startsWith(REC_STORAGE_PREFIX)) toDelete.push(k);
    }
    for (const k of toDelete) window.sessionStorage.removeItem(k);
  } catch {
    // Ignore storage access errors
  }
}

export async function fetchRecommendationWithCache(
  path: string,
  userId: string | undefined,
  fetcher: () => Promise<{ data: any[]; nextCursor: string }>,
  options: { force?: boolean } = {}
): Promise<{ data: any[]; nextCursor: string }> {
  const key = buildCacheKey(path, userId);
  if (!options.force) {
    const existing = pendingFetches.get(key);
    if (existing) return existing;
  }

  const generationAtStart = cacheGeneration;
  const run = fetcher()
    .then((result) => {
      if (generationAtStart === cacheGeneration) {
        writeCachedRecommendation(path, userId, result.data, result.nextCursor);
      }
      return result;
    })
    .finally(() => {
      if (pendingFetches.get(key) === run) {
        pendingFetches.delete(key);
      }
    });

  if (!options.force) {
    pendingFetches.set(key, run);
  }
  return run;
}

const HOME_BOOT_PREFETCH_PATHS = [
  "/recommendations?mode=new",
  "/recommendations?mode=trending",
  "/recommendations?mode=personalized&district=&type=&maxPrice=&recentDistricts=&recentTypes=",
];

/** Start fetching public homepage property feeds in parallel with route JS bundles. */
export function prefetchHomeRecommendations(userId?: string): void {
  for (const path of HOME_BOOT_PREFETCH_PATHS) {
    const cached = readCachedRecommendation(path, userId);
    if (cached && Date.now() - cached.cachedAt < 30_000) continue;
    void fetchRecommendationWithCache(path, userId, async () => {
      const response = await api.get(path);
      return {
        data: Array.isArray(response.data) ? response.data : [],
        nextCursor: String(response.headers?.["x-next-cursor"] || ""),
      };
    }).catch(() => {
      // Errors are surfaced on active mount retry if still failing
    });
  }
}
