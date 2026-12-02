import api from "./authService";
import type { Property } from "../types/property.types";
import type { UserProfile } from "../types/auth.types";
import { normalizePropertyMedia } from "../utils/propertyMedia";

function normalizePhotos(properties: Property[]): Property[] {
  // Preserve pagination metadata attached by the API response interceptor.
  for (const property of properties) {
    normalizePropertyMedia(property);
  }
  return properties;
}

export interface StaffUserSummary {
  _id: string;
  name: string;
  mobile?: string;
  email?: string;
  role: "user" | "advisor" | "verifier" | "admin";
  advisorCode?: string;
  assignedDistricts?: string[];
  createdAt?: string;
  isVerifiedIdentity?: boolean;
  demoKycComplete?: boolean;
  isSuspended?: boolean;
  isActive?: boolean;
  kycStatus?: string;
  deletionRequestedAt?: string;
}

export interface StaffUserPropertySummary {
  _id: string;
  title?: string;
  type: string;
  status: string;
  price: number;
  location?: { district?: string; state?: string };
  createdAt?: string;
}

export interface StaffUserDealSummary {
  _id: string;
  propertyId?: string | { _id: string; title?: string; status?: string; price?: number };
  offerAmount: number;
  counterAmount?: number;
  status: string;
  createdAt?: string;
}

export interface StaffUserDetailResponse {
  user: StaffUserSummary;
  properties: StaffUserPropertySummary[];
  deals: StaffUserDealSummary[];
}

export const userService = {
  async isWishlisted(id: string): Promise<boolean> { return (await api.get(`/users/wishlist/${id}`)).data.isWishlisted; },
  async getProfile(): Promise<UserProfile> {
    const res = await api.get("/users/profile");
    return res.data;
  },

  async listStaffUsersDirectory(
    search?: string,
    cursor?: string,
    role: "user" | "all" = "user",
    signal?: AbortSignal,
  ): Promise<StaffUserSummary[] & { nextCursor?: string }> {
    const res = await api.get("/users/directory", {
      params: { search: search || undefined, cursor: cursor || undefined, role },
      signal,
    });
    return res.data;
  },

  async getStaffUserDetails(userId: string, signal?: AbortSignal): Promise<StaffUserDetailResponse> {
    const res = await api.get(`/users/${encodeURIComponent(userId)}/details`, { signal });
    return res.data;
  },

  async updateProfile(data: { name?: string; email?: string }): Promise<UserProfile> {
    const res = await api.put("/users/profile", data);
    return res.data;
  },

  async getMyProperties(): Promise<Property[]> {
    const res = await api.get("/users/my-properties");
    return normalizePhotos(res.data);
  },

  async getWishlist(cursor?: string): Promise<Property[]> {
    const res = await api.get("/users/wishlist", { params: { cursor } });
    return normalizePhotos(res.data);
  },

  async toggleWishlist(propertyId: string): Promise<{ success: boolean; isWishlisted: boolean }> {
    const res = await api.post(`/users/wishlist/${propertyId}`);
    return res.data;
  }
};
