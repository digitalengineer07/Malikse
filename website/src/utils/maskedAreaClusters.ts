import { BIHAR_DISTRICTS_DATA } from "../data/biharDistrictsData";
import { hasValidCoords } from "../services/addressSearch";
import type { Property } from "../types/property.types";

export type ApproxAreaSummary = {
  key: string;
  label: string;
  district: string;
  state: string;
  lat: number;
  lng: number;
  count: number;
};

// Public city/district centers for approximate area summaries when exact GPS is masked (e.g. Advisor view before check-in).
const CITY_CENTERS: Record<string, { lat: number; lng: number }> = {
  bengaluru: { lat: 12.9716, lng: 77.5946 },
  bangalore: { lat: 12.9716, lng: 77.5946 },
  mysuru: { lat: 12.2958, lng: 76.6394 },
  mysore: { lat: 12.2958, lng: 76.6394 },
  chennai: { lat: 13.0827, lng: 80.2707 },
  coimbatore: { lat: 11.0168, lng: 76.9558 },
  hyderabad: { lat: 17.385, lng: 78.4867 },
  kolkata: { lat: 22.5726, lng: 88.3639 },
  mumbai: { lat: 19.076, lng: 72.8777 },
  pune: { lat: 18.5204, lng: 73.8567 },
  nagpur: { lat: 21.1458, lng: 79.0882 },
  lucknow: { lat: 26.8467, lng: 80.9462 },
  varanasi: { lat: 25.3176, lng: 82.9739 },
  prayagraj: { lat: 25.4358, lng: 81.8463 },
  noida: { lat: 28.5355, lng: 77.391 },
  gurugram: { lat: 28.4595, lng: 77.0266 },
  gurgaon: { lat: 28.4595, lng: 77.0266 },
  delhi: { lat: 28.6139, lng: 77.209 },
  "new delhi": { lat: 28.6139, lng: 77.209 },
  ranchi: { lat: 23.3441, lng: 85.3096 },
  jamshedpur: { lat: 22.8046, lng: 86.2029 },
  dhanbad: { lat: 23.7957, lng: 86.4304 },
  bhubaneswar: { lat: 20.2961, lng: 85.8245 },
  guwahati: { lat: 26.1445, lng: 91.7362 },
  jaipur: { lat: 26.9124, lng: 75.7873 },
  ahmedabad: { lat: 23.0225, lng: 72.5714 },
  surat: { lat: 21.1702, lng: 72.8311 },
  indore: { lat: 22.7196, lng: 75.8577 },
  bhopal: { lat: 23.2599, lng: 77.4126 },
  kochi: { lat: 9.9312, lng: 76.2673 },
};

const STATE_CENTERS: Record<string, { lat: number; lng: number }> = {
  bihar: { lat: 25.5941, lng: 85.1376 },
  jharkhand: { lat: 23.3441, lng: 85.3096 },
  karnataka: { lat: 12.9716, lng: 77.5946 },
  maharashtra: { lat: 19.076, lng: 72.8777 },
  "tamil nadu": { lat: 13.0827, lng: 80.2707 },
  telangana: { lat: 17.385, lng: 78.4867 },
  "uttar pradesh": { lat: 26.8467, lng: 80.9462 },
  "west bengal": { lat: 22.5726, lng: 88.3639 },
  delhi: { lat: 28.6139, lng: 77.209 },
  gujarat: { lat: 23.0225, lng: 72.5714 },
  rajasthan: { lat: 26.9124, lng: 75.7873 },
  "madhya pradesh": { lat: 23.2599, lng: 77.4126 },
  odisha: { lat: 20.2961, lng: 85.8245 },
  assam: { lat: 26.1445, lng: 91.7362 },
  kerala: { lat: 9.9312, lng: 76.2673 },
  punjab: { lat: 30.7333, lng: 76.7794 },
  haryana: { lat: 29.0588, lng: 76.0856 },
  uttarakhand: { lat: 30.3165, lng: 78.0322 },
  goa: { lat: 15.2993, lng: 74.124 },
};

function norm(value?: string): string {
  return String(value || "").replace(/\s+/g, " ").trim().toLowerCase();
}

export function resolveApproxAreaCenter(
  district?: string,
  state?: string
): { lat: number; lng: number; label: string } | null {
  const distClean = String(district || "").trim();
  const stateClean = String(state || "").trim();
  const distKey = norm(distClean);
  const stateKey = norm(stateClean);

  if (distKey) {
    const biharMatch = BIHAR_DISTRICTS_DATA.find(
      (d) => norm(d.name) === distKey || norm(d.headquarters) === distKey
    );
    if (biharMatch) {
      return { lat: biharMatch.lat, lng: biharMatch.lng, label: biharMatch.name };
    }
    const cityMatch = CITY_CENTERS[distKey];
    if (cityMatch) {
      return { ...cityMatch, label: distClean };
    }
  }

  if (stateKey && STATE_CENTERS[stateKey]) {
    return { ...STATE_CENTERS[stateKey], label: distClean || stateClean };
  }

  return null;
}

/**
 * Group listings whose exact GPS coordinates are hidden (for example, Advisor accounts
 * before check-in code verification) into approximate district/state summary bubbles.
 */
export function buildApproxAreaSummaries(properties: Property[]): ApproxAreaSummary[] {
  const groups = new Map<string, ApproxAreaSummary>();

  for (const property of properties) {
    if (hasValidCoords(property?.location)) continue;
    const district = String(property?.location?.district || "").trim();
    const state = String(property?.location?.state || "").trim();
    if (!district && !state) continue;

    const center = resolveApproxAreaCenter(district, state);
    if (!center) continue;

    const key = `${norm(district)}::${norm(state)}`;
    const existing = groups.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      groups.set(key, {
        key,
        label: center.label,
        district,
        state,
        lat: center.lat,
        lng: center.lng,
        count: 1,
      });
    }
  }

  return Array.from(groups.values()).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}
