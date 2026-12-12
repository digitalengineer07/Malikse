/**
 * MalikSe — Deal Service
 */
import api from "./authService";
import type { Deal, DealStatus } from "../types/deal.types";

function entityId(value: string | { _id?: string } | undefined): string {
  if (!value) return "";
  return typeof value === "object" ? String(value._id || "") : String(value);
}

export const dealService = {
  async sendOffer(propertyId: string, amount: number): Promise<Deal> {
    const res = await api.post(`/deals/${propertyId}/offer`, { amount });
    return res.data;
  },

  async getDeal(dealId: string): Promise<Deal> {
    const res = await api.get(`/deals/${dealId}`);
    return res.data;
  },

  async findDealForInquiry(propertyId: string, buyerId: string): Promise<Deal | null> {
    const res = await api.get<Deal[]>("/deals");
    const rows = Array.isArray(res.data) ? res.data : [];
    const matching = rows.filter(
      (row) => entityId(row.propertyId) === propertyId && entityId(row.buyerId) === buyerId
    );
    return (
      matching.find((row) => !["rejected", "cancelled"].includes(row.status)) ??
      matching[0] ??
      null
    );
  },

  async updateDealStatus(dealId: string, status: DealStatus): Promise<Deal> {
    const res = await api.patch(`/deals/${dealId}/status`, { status });
    return res.data;
  }
};
