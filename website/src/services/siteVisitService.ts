import api from "./authService";
import type {
  SiteVisit,
  SiteVisitVerificationOutcome,
  VisitAvailabilityResponse,
  VisitAvailableAdvisorsResponse,
} from "../types/siteVisit.types";

export const IST_DEFAULT_HOURS = "06:00 AM - 06:00 PM IST";

export const siteVisitService = {
  async getAvailability(
    propertyId: string,
    date?: string
  ): Promise<VisitAvailabilityResponse> {
    const res = await api.get<VisitAvailabilityResponse>(
      `/visits/availability/${propertyId}`,
      { params: date ? { date } : undefined }
    );
    return res.data;
  },

  async listVisits(params?: {
    status?: string;
    propertyId?: string;
    cursor?: string;
    limit?: number;
  }): Promise<{ items: SiteVisit[]; nextCursor: string }> {
    const res = await api.get<SiteVisit[]>("/visits", { params });
    const nextCursor = String(
      res.headers?.["x-next-cursor"] ?? res.headers?.["X-Next-Cursor"] ?? ""
    );
    if (!Array.isArray(res.data)) throw new Error("Unexpected response from the site visits service.");
    return { items: res.data, nextCursor };
  },

  async getVisit(id: string): Promise<SiteVisit> {
    const res = await api.get<SiteVisit>(`/visits/${id}`);
    return res.data;
  },

  async bookVisit(payload: {
    propertyId: string;
    scheduledDate: string;
    slotStart: string;
    visitorsCount?: number;
    buyerNote?: string;
    requestKey?: string;
  }): Promise<SiteVisit> {
    const res = await api.post<SiteVisit>("/visits", payload);
    return res.data;
  },

  async confirmVisit(id: string, staffNote?: string): Promise<SiteVisit> {
    const res = await api.patch<SiteVisit>(`/visits/${id}/confirm`, {
      ...(staffNote ? { staffNote } : {}),
    });
    return res.data;
  },

  async rescheduleVisit(
    id: string,
    payload: { scheduledDate: string; slotStart: string; reason?: string }
  ): Promise<SiteVisit> {
    const res = await api.patch<SiteVisit>(`/visits/${id}/reschedule`, payload);
    return res.data;
  },

  async verifyCode(
    id: string,
    payload: {
      code: string;
      lat?: number;
      lng?: number;
      accuracyMeters?: number;
    }
  ): Promise<SiteVisit> {
    const res = await api.patch<SiteVisit>(`/visits/${id}/verify-code`, payload);
    return res.data;
  },

  async checkInVisit(
    id: string,
    payload: {
      lat: number;
      lng: number;
      accuracyMeters?: number;
      checkInCode?: string;
    }
  ): Promise<SiteVisit> {
    const res = await api.patch<SiteVisit>(`/visits/${id}/check-in`, payload);
    return res.data;
  },

  async completeVisit(
    id: string,
    payload: {
      outcome: SiteVisitVerificationOutcome;
      notes?: string;
      verifiedLat?: number;
      verifiedLng?: number;
      checkInCode?: string;
    }
  ): Promise<SiteVisit> {
    const res = await api.patch<SiteVisit>(`/visits/${id}/complete`, payload);
    return res.data;
  },

  async cancelVisit(
    id: string,
    payload?: { reason?: string; noShow?: boolean }
  ): Promise<SiteVisit> {
    const res = await api.patch<SiteVisit>(
      `/visits/${id}/cancel`,
      payload || {}
    );
    return res.data;
  },

  async getAvailableAdvisors(
    visitId: string
  ): Promise<VisitAvailableAdvisorsResponse> {
    const res = await api.get<VisitAvailableAdvisorsResponse>(
      `/visits/${visitId}/available-advisors`
    );
    return res.data;
  },

  async assignAdvisor(
    visitId: string,
    advisorId: string,
    options?: { reassign?: boolean; expectedAdvisorId?: string }
  ): Promise<SiteVisit> {
    const res = await api.patch<SiteVisit>(
      `/visits/${visitId}/assign-advisor`,
      {
        advisorId,
        ...(options?.reassign ? { reassign: true } : {}),
        ...(options?.expectedAdvisorId
          ? { expectedAdvisorId: options.expectedAdvisorId }
          : {}),
      }
    );
    return res.data;
  },

  async resetCode(visitId: string): Promise<SiteVisit> {
    const res = await api.patch<SiteVisit>(`/visits/${visitId}/reset-code`, {});
    return res.data;
  },
};

export function extractSiteVisitError(
  error: any,
  fallback = "Could not process site visit request."
): { message: string; code?: string; status?: number } {
  const status = error?.response?.status;
  const data = error?.response?.data;
  const message =
    data?.message || data?.error || error?.message || fallback;
  return { message, code: data?.code, status };
}
