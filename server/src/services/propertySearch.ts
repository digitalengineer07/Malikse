import { Property } from "../models/Property.model";
import { User } from "../models/User.model";
import { publishedFilter, listingSourceMatch, isOwnerEligibleForPublicListing } from "./marketplace";
import { publicFields } from "./propertyWorkflow";
import { pageInput, cursorFor } from "./pagination";
import { publicResponse, PublicResponse } from "./publicResponseCache";
import { publicBusy } from "./publicCacheGeneration";
import { replicaReadPreference } from "./readReplica";

const nearbyRadiusKm = 25;
const earthRadiusKm = 6371;
const radians = Math.PI / 180;

function isNearby(location: { lat?: number; lng?: number } | undefined, center: { lat: number; lng: number }) {
  const { lat, lng } = location || {};
  if (typeof lat !== "number" || typeof lng !== "number" || !Number.isFinite(lat) || !Number.isFinite(lng) ||
      Math.abs(lat) > 90 || Math.abs(lng) > 180) return false;
  const arc = Math.sin((lat - center.lat) * radians / 2) ** 2 +
    Math.cos(center.lat * radians) * Math.cos(lat * radians) * Math.sin((lng - center.lng) * radians / 2) ** 2;
  return arc <= Math.sin(nearbyRadiusKm / (2 * earthRadiusKm)) ** 2;
}

function scalar(value: unknown, name: string): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string" && typeof value !== "number") throw new Error(`Invalid ${name}`);
  const s = String(value).trim();
  if (s.length > 200) throw new Error(`Invalid ${name}`);
  return s || undefined;
}
export const addressPattern = (value: string) => new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
export function addressFields(pattern: RegExp) {
  return [
    "location.state",
    "location.district",
    "location.pincode",
    "location.block",
    "location.mauza",
    "location.policeStation",
    "title",
    "description"
  ].map(field => ({ [field]: pattern }));
}
export function normalizeSearch(input: Record<string, unknown>) {
  const rawQuery = scalar(input.q ?? input.query ?? input.keyword ?? input.address ?? input.location, "search query");
  const rawType = scalar(input.type, "property type");
  let type = rawType;
  if (type === "all" || type === "") type = undefined;
  if (type && !["land", "flat", "house", "shop", "office"].includes(type)) {
    if (type === "plot") type = "land";
    else if (type === "apartment") type = "flat";
    else if (type === "villa") type = "house";
    else if (type === "commercial") type = "shop";
    else throw new Error("Invalid property type");
  }
  const min = scalar(input.minPrice ?? input.budgetMin, "minimum price");
  const max = scalar(input.maxPrice ?? input.budgetMax, "maximum price");
  if ([min, max].some(v => v !== undefined && (!v || !Number.isFinite(Number(v)) || Number(v) < 0))) throw new Error("Invalid price filter");
  if (min !== undefined && max !== undefined && Number(min) > Number(max)) throw new Error("Minimum price exceeds maximum price");
  const page = Number(scalar(input.page, "page") ?? 1);
  const limit = Number(scalar(input.limit, "limit") ?? 100);
  const view = scalar(input.view, "view") ?? "cards";
  if (!["cards", "full"].includes(view)) throw new Error("Invalid property view");
  if (!Number.isInteger(page) || page < 1 || page > 100 || !Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error("Page must be 1–100 and limit 1–100");

  const rawSource = scalar(input.listingSource ?? input.source, "listing source");
  const listingSource = rawSource && rawSource !== "all" ? rawSource.toLowerCase() : "";
  if (listingSource && !["owner", "agent", "malikse"].includes(listingSource)) {
    throw new Error("Invalid listing source");
  }
  const sourceFilter = listingSourceMatch(listingSource);

  const filters: any = {
    ...(type ? { type } : {}),
    ...sourceFilter,
    ...(min !== undefined || max !== undefined ? { price: { ...(min !== undefined ? { $gte: Number(min) } : {}), ...(max !== undefined ? { $lte: Number(max) } : {}) } } : {}),
  };
  const nearLat = scalar(input.nearLat, "nearby latitude");
  const nearLng = scalar(input.nearLng, "nearby longitude");
  let nearby: { lat: number; lng: number } | undefined;
  if (input.nearLat !== undefined || input.nearLng !== undefined) {
    const lat = Number(nearLat), lng = Number(nearLng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      throw new Error("Invalid nearby coordinates");
    }
    nearby = { lat, lng };
    const latitudeRadius = nearbyRadiusKm / (earthRadiusKm * radians);
    filters["location.lat"] = { $gte: lat - latitudeRadius, $lte: lat + latitudeRadius };
    const longitudeRadius = latitudeRadius / Math.max(0.2, Math.cos(lat * radians));
    if (lng - longitudeRadius >= -180 && lng + longitudeRadius <= 180) {
      filters["location.lng"] = { $gte: lng - longitudeRadius, $lte: lng + longitudeRadius };
    }
  }

  const district = scalar(input.district, "district");
  const districtKey =
    district && district.toLowerCase() !== "all bihar" && district.toLowerCase() !== "all"
      ? district.toLowerCase()
      : "";
  if (districtKey) {
    filters["location.district"] = addressPattern(district!);
  }

  const state = scalar(input.state, "state");
  const stateKey = state && state.toLowerCase() !== "all" ? state.toLowerCase() : "";
  if (stateKey) {
    filters["location.state"] = addressPattern(state!);
  }

  const pincode = scalar(input.pincode, "pincode");
  if (pincode) {
    if (pincode !== "__missing__" && !/^[1-9]\d{5}$/.test(pincode)) throw new Error("Invalid pincode");
    filters["location.pincode"] = pincode === "__missing__" ? { $in: [null, ""] } : pincode;
  }

  if (rawQuery) {
    const pattern = addressPattern(rawQuery);
    const orList: any[] = addressFields(pattern);

    // If query looks like an ObjectId, search by _id
    if (/^[0-9a-fA-F]{24}$/.test(rawQuery)) {
      try {
        const { Types } = require("mongoose");
        orList.push({ _id: new Types.ObjectId(rawQuery) });
      } catch {}
    }

    // Property type synonyms and multi-word query matching (e.g. "patna bihar", "house patna", "2bhk flat")
    const typeKeywordMap: Record<string, string> = {
      plot: "land",
      plots: "land",
      land: "land",
      zameen: "land",
      apartment: "flat",
      apartments: "flat",
      flat: "flat",
      flats: "flat",
      house: "house",
      houses: "house",
      home: "house",
      villa: "house",
      shop: "shop",
      shops: "shop",
      commercial: "shop",
      office: "office",
      offices: "office",
    };
    const stopWords = new Set(["in", "at", "near", "for", "of", "on", "the", "and", "to", "by", "with"]);
    const mapped = typeKeywordMap[rawQuery.toLowerCase()];
    if (mapped) {
      orList.push({ type: mapped });
    }
    const bhkMatch = rawQuery.trim().match(/^([1-9])\s*bhk$/i);
    if (bhkMatch) {
      orList.push(...addressFields(new RegExp(`${bhkMatch[1]}\\s*bhk`, "i")));
    }

    const tokens = rawQuery
      .toLowerCase()
      .split(/[\s,·/|]+/)
      .map(token => token.trim())
      .filter(token => token.length >= 2 && !stopWords.has(token))
      .slice(0, 6);
    if (tokens.length >= 2) {
      const tokenAndClauses = tokens.map(token => {
        const tokenPattern = token.match(/^([1-9])bhk$/i)
          ? new RegExp(`${token[0]}\\s*bhk`, "i")
          : addressPattern(token);
        const tokenOr: any[] = addressFields(tokenPattern);
        const tokenType = typeKeywordMap[token];
        if (tokenType) tokenOr.push({ type: tokenType });
        return { $or: tokenOr };
      });
      orList.push({ $and: tokenAndClauses });
    }

    if (filters.$or) {
      filters.$and = (filters.$and || []).concat([{ $or: filters.$or }, { $or: orList }]);
      delete filters.$or;
    } else {
      filters.$or = orList;
    }
  }

  const cursor = pageInput(input).filter;
  if (input.cursor && page !== 1) throw new Error("Use a cursor or a page, not both");
  return {
    filters,
    cursor,
    page,
    limit,
    view,
    nearby,
    address: rawQuery?.toLowerCase() || "",
    // Explicit JSON-safe keys: RegExp instances in `filters` serialize to `{}` in JSON.stringify.
    cacheKey: {
      type: type || "",
      listingSource,
      min: min || "",
      max: max || "",
      district: districtKey,
      state: stateKey,
      pincode: pincode || "",
      nearby: nearby ? `${nearby.lat.toFixed(4)},${nearby.lng.toFixed(4)}` : "",
      q: rawQuery?.toLowerCase() || "",
      page,
      limit,
      view,
      cursor: typeof input.cursor === "string" ? input.cursor : "",
    },
  };
}
export function getPublicSearchResponse(input: Record<string, unknown>): Promise<PublicResponse> {
  const parsed = normalizeSearch(input);
  return publicResponse({ db: Property.db.name, kind: "search", ...parsed.cacheKey }, async () => {
    const { filters, page, limit, view, nearby } = parsed;
    // Project the thumbnail in MongoDB so lists never fetch full photo/video arrays.
    const fields = view === "cards" ? "referenceCode listingSource directPublishedAt title type location totalArea sellableArea price negotiable status badges firstPublishedAt createdAt updatedAt" : publicFields;
    const projection = Object.fromEntries((fields + " ownerId").split(" ").map(field => [field, 1]));
    if (view === "cards") Object.assign(projection, { "media.photos": { $slice: 1 } });
    const skip = (page - 1) * limit;
    const visible: any[] = [];
    let cursor = parsed.cursor, scanned = 0, eligible = 0;
    const deadline = Date.now() + 3000;
    // Include the next-page sentinel without shrinking later batches: many
    // consecutive suspended owners must still be skipped in bounded reads.
    const batchSize = Math.max(100, limit + 1);
    while (visible.length <= limit) {
      if (scanned >= 15000 || Date.now() >= deadline) throw publicBusy();
      // Bound both the property page and owner set; never enumerate all disabled owners.
      const batch: any[] = await Property.find({ $and: [publishedFilter, filters, cursor] })
        .select(projection).sort({ createdAt: -1, _id: -1 }).limit(batchSize).read(replicaReadPreference()).maxTimeMS(1500).lean();
      if (!batch.length) break;
      scanned += batch.length;
      const ownerIds = [...new Set(batch.map(row => String(row.ownerId)))];
      const owners = await User.find({ _id: { $in: ownerIds }, isSuspended: { $ne: true }, isActive: { $ne: false } }).select("_id isSuspended isActive isVerifiedIdentity demoKycComplete").read(replicaReadPreference()).maxTimeMS(1000).lean();
      const ownerById = new Map(owners.map(owner => [String(owner._id), owner]));
      for (const row of batch) {
        if (!isOwnerEligibleForPublicListing(ownerById.get(String(row.ownerId)), row)) continue;
        if (nearby && !isNearby(row.location, nearby)) continue;
        if (eligible++ < skip) continue;
        const { ownerId: _owner, ...dto } = row;
        if (view === "cards") dto.media = { photos: (dto.media?.photos || []).slice(0, 1) };
        visible.push(dto);
        if (visible.length > limit) break;
      }
      if (batch.length < batchSize) break;
      cursor = pageInput({ cursor: cursorFor(batch[batch.length - 1]) }).filter;
    }
    return { data: visible.slice(0, limit), nextCursor: visible.length > limit ? cursorFor(visible[limit - 1]) : "" };
  });
}
// HTTP routes send cached buffers; callers retain the existing service contract.
export async function searchProperties(input: Record<string, unknown>) {
  const value = await getPublicSearchResponse(input);
  return { results: JSON.parse(value.entry.body.toString()) as any[], nextCursor: value.entry.nextCursor, cacheHit: value.cacheHit };
}
