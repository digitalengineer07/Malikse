import api from "./authService";
import type { Deal } from "../types/deal.types";

export interface InquiryParticipant {
  _id: string;
  name?: string;
  role?: string;
  mobile?: string;
  email?: string;
  isVerifiedIdentity?: boolean;
  kycStatus?: string;
  createdAt?: string;
}

export interface InquiryData {
  unread?: boolean;
  _id: string;
  propertyId: any;
  buyerId: InquiryParticipant | string | any;
  staffId: InquiryParticipant | string | any;
  dealId?: string | { _id: string; status?: string; offerAmount?: number; counterAmount?: number };
  message: string;
  offerAmount?: number;
  status: "pending" | "accepted" | "rejected" | "countered";
  buyerReadAt?: string;
  staffReadAt?: string;
  messages?: {
    _id: string;
    senderId: string;
    text: string;
    createdAt: string;
  }[];
  createdAt: string;
  updatedAt?: string;
}

export const inquiryService = {
  async getConversations(cursor?: string): Promise<InquiryData[]> {
    const res = await api.get("/inquiries", { params: { cursor } });
    return Object.assign(res.data as InquiryData[], { nextCursor: res.headers["x-next-cursor"] || undefined });
  },
  async getMessages(id: string, before?: number): Promise<{
    messages: NonNullable<InquiryData["messages"]>;
    nextBefore: number | null;
    propertyStatus?: string;
    inquiryStatus?: string;
  }> {
    return (await api.get(`/inquiries/${id}/messages`, { params: { before } })).data;
  },
  async markRead(inquiryId: string, through: string): Promise<void> {
    await api.post(`/inquiries/${inquiryId}/read`, { through });
  },
  async submitInquiry(data: { propertyId: string; message: string; offerAmount?: number }): Promise<InquiryData> {
    const res = await api.post("/inquiries", data);
    return res.data;
  },

  async getSentInquiries(cursor?: string): Promise<InquiryData[]> {
    const res = await api.get("/inquiries/sent", { params: { cursor } });
    return res.data;
  },

  async getReceivedInquiries(cursor?: string): Promise<InquiryData[]> {
    const res = await api.get("/inquiries/received", { params: { cursor } });
    return res.data;
  },

  async updateInquiryStatus(inquiryId: string, status: "pending" | "accepted" | "rejected" | "countered"): Promise<InquiryData> {
    const res = await api.put(`/inquiries/${inquiryId}/status`, { status });
    return res.data;
  },

  async sendMessage(inquiryId: string, text: string): Promise<InquiryData> {
    const res = await api.post(`/inquiries/${inquiryId}/message`, { text });
    return res.data;
  },

  async closeDeal(inquiryId: string, amount?: number): Promise<{ deal: Deal; inquiry: InquiryData | null }> {
    const res = await api.post(
      `/inquiries/${inquiryId}/close-deal`,
      amount !== undefined ? { amount } : {},
      { timeout: 12000 },
    );
    return res.data;
  },
};
