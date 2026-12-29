import api from "./authService";

export type Listing = {
  _id: string;
  referenceCode?: string;
  listingSource?: "owner" | "agent" | "malikse";
  directPublishedAt?: string;
  title?: string;
  description?: string;
  streetAddress?: string;
  bedrooms?: number;
  bathrooms?: number;
  furnishing?: string;
  createdAt?: string;
  firstPublishedAt?: string;
  updatedAt?: string;
  soldAt?: string;
  badges?: import("../types/property.types").PropertyBadges;
  type: string;
  status: string;
  price: number;
  totalArea: number;
  sellableArea: number;
  location: { state: string; district: string; pincode?: string; block?: string; mauza?: string; policeStation?: string; lat: number; lng: number };
  parcelPoints?: { lat: number; lng: number }[];
  ownerId?: string | { _id: string; name: string; mobile: string };
  assignedAdvisorId?: string | { _id: string; name: string };
  assignedVerifierId?: string | { _id: string; name: string };
  advisorReview?: Review;
  verifierReview?: Review;
  verificationHistory?: { action: string; actorId: string; role: string; fromStatus: string; toStatus: string; at: string; report?: Review; staffId?: string }[];
  rejectionReason?: string;
  documents?: string[];
  media?: { photos: string[]; videos: string[] };
  photoEditState?: { canReplacePhotos: boolean; claimed: boolean; lockReason: string };
  khata?: string;
  khesra?: string;
  holdingNumber?: string;
  boundary?: string;
  roadWidth?: number;
  negotiable?: boolean;
  disclosures?: { hasLoan: boolean; hasDispute: boolean; possessionStatus: string };
};
export type Review = { actorId: string; role: string; decision: string; notes: string; signature: string; submittedAt: string; checklist: Record<string, boolean>; gpsCheckIn?: { lat: number; lng: number; timestamp: string } };
export const statusLabels: Record<string, string> = { draft: "Draft", queued: "Submission queued for processing", pending: "Pending advisor verification", advisor_verified: "Advisor verified · Awaiting verifier", correction_required: "Corrections required", rejected: "Rejected", verified: "Fully verified · Published", sold: "Sold" };
export const actorId = (actor: Listing["assignedAdvisorId"]) => typeof actor === "string" ? actor : actor?._id;
type QueuePage = { items: Listing[]; total: number; legacyItems?: Listing[] };

function queueFilter(filter: string) {
  if (filter === "all") return {};
  return ["awaiting", "advisor_queue", "verifier_queue", "recent", "history"].includes(filter)
    ? { view: filter } : { status: filter };
}

export const workflowService = {
  async adminQueuePage(filter: string, search: string, page: number, limit: number, signal: AbortSignal, listingSource?: string): Promise<QueuePage> {
    const params = {
      ...queueFilter(filter),
      search,
      limit,
      ...(listingSource && listingSource !== "all" ? { listingSource } : {}),
    };
    const response = await api.get<QueuePage | Listing[]>("/admin/properties", { params: { ...params, page }, signal });
    if (!Array.isArray(response.data)) return response.data;

    // Cursor-only servers do not report a total. Build the page index once for this search.
    const records = new Map(response.data.map(item => [item._id, item]));
    let cursor = response.headers["x-next-cursor"];
    const seen = new Set<string>();
    while (cursor) {
      if (seen.has(cursor)) throw new Error("Could not read the next property page.");
      seen.add(cursor);
      const next = await api.get<Listing[]>("/admin/properties", { params: { ...params, limit: 100, cursor }, signal });
      next.data.forEach(item => records.set(item._id, item));
      cursor = next.headers["x-next-cursor"];
    }
    const term = search.toLowerCase();
    const legacyItems = [...records.values()].filter(item => !term || [
      item.title, item.type, item._id, item.location?.block, item.location?.district, item.location?.state, item.location?.pincode,
    ].some(value => String(value ?? "").toLowerCase().includes(term)));
    return { items: legacyItems.slice((page - 1) * limit, page * limit), total: legacyItems.length, legacyItems };
  },
  async queue(role: string, cursor?: string, filter = "all"): Promise<Listing[]> {
    const path = role === "admin" ? "/admin/properties" : ["user", "agent", "malikse"].includes(role) ? "/properties/mine" : "/verification/my-tasks";
    const params = { cursor, ...(role === "admin" ? queueFilter(filter) : {}) };
    return (await api.get(path, { params })).data;
  },
  async detail(id: string, publicView = false, signal?: AbortSignal): Promise<Listing> { return (await api.get(`/properties/${id}${publicView ? "" : "/workspace"}`, { signal })).data; },
  async claim(id: string) { return (await api.post(`/verification/${id}/claim`)).data; },
  async replacePhoto(id: string, index: number, file: File, expectedUrl?: string) {
    const body = new FormData();
    body.append("file", file, file.name || `photo-${index + 1}.jpg`);
    if (expectedUrl) body.append("expectedUrl", expectedUrl);
    return (await api.put(`/properties/${id}/photos/${index}`, body, {
      headers: { "Content-Type": "multipart/form-data" },
      timeout: 120000,
    })).data as { url: string; index: number; photos: string[]; photoEditState?: { canReplacePhotos: boolean; claimed: boolean; lockReason: string } };
  },
  async review(id: string, body: object) { return (await api.post(`/verification/${id}/report`, body)).data; },
  async submit(id: string) { return (await api.post(`/properties/${id}/submit`, { consent: true })).data; },
  async assign(id: string, staffId: string) { return (await api.post(`/admin/properties/${id}/assign`, { staffId })).data; },
};
