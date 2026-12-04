import AsyncStorage from "@react-native-async-storage/async-storage";
import api from "./authService";
import { useAuthStore } from "../store/authStore";
import type { Property } from "../types/property.types";
import type { UserProfile } from "../types/auth.types";
import { normalizePropertyMedia } from "../utils/propertyMedia";

const termsCacheKey = (userId: string) => `malikse_terms_accepted_${userId}`;

export async function readLocalTermsAcceptance(userId: string): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(termsCacheKey(userId));
  } catch {
    return null;
  }
}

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
  },

  async acceptTerms(): Promise<{ termsAcceptedAt: string; user: UserProfile | null }> {
    const current = useAuthStore.getState().user;
    try {
      const res = await api.post("/users/accept-terms");
      if (res.data?.user) {
        useAuthStore.getState().setUser(res.data.user);
      }
      if (current?.id && res.data?.termsAcceptedAt) {
        await AsyncStorage.setItem(termsCacheKey(current.id), String(res.data.termsAcceptedAt)).catch(() => {});
      }
      return res.data;
    } catch (error: any) {
      if (error?.response?.status === 404 && current?.id) {
        const acceptedAt = new Date().toISOString();
        const nextUser: UserProfile = { ...current, termsAcceptedAt: acceptedAt };
        useAuthStore.getState().setUser(nextUser);
        await AsyncStorage.setItem(termsCacheKey(current.id), acceptedAt).catch(() => {});
        return { termsAcceptedAt: acceptedAt, user: nextUser };
      }
      throw error;
    }
  },

  async getBlockedUsers(): Promise<{ blockedUserIds: string[]; blockedUsers: { _id: string; name: string; role: string }[] }> {
    const res = await api.get("/users/blocks");
    const current = useAuthStore.getState().user;
    if (current && Array.isArray(res.data?.blockedUserIds)) {
      useAuthStore.getState().setUser({ ...current, blockedUserIds: res.data.blockedUserIds });
    }
    return res.data;
  },

  async blockUser(targetUserId: string): Promise<{ blocked: boolean; blockedUserIds: string[] }> {
    const res = await api.post(`/users/blocks/${encodeURIComponent(targetUserId)}`);
    const current = useAuthStore.getState().user;
    if (current && Array.isArray(res.data?.blockedUserIds)) {
      useAuthStore.getState().setUser({ ...current, blockedUserIds: res.data.blockedUserIds });
    }
    return res.data;
  },

  async unblockUser(targetUserId: string): Promise<{ blocked: boolean; blockedUserIds: string[] }> {
    const res = await api.delete(`/users/blocks/${encodeURIComponent(targetUserId)}`);
    const current = useAuthStore.getState().user;
    if (current && Array.isArray(res.data?.blockedUserIds)) {
      useAuthStore.getState().setUser({ ...current, blockedUserIds: res.data.blockedUserIds });
    }
    return res.data;
  }
};
