/**
 * MalikSe — Deal & Advisor Types
 */

export type DealStatus =
  | "offered"
  | "countered"
  | "accepted"
  | "rejected"
  | "token_paid"
  | "completed"
  | "cancelled";

export interface DealHistoryEntry {
  actorId?: string;
  status: DealStatus | string;
  amount?: number;
  reason?: string;
  terms?: string;
  at?: string;
}

export interface Deal {
  _id?: string;
  id?: string;
  propertyId: string | { _id: string; title?: string; status?: string };
  buyerId: string | { _id: string; name?: string };
  ownerId?: string;
  staffId?: string | { _id: string; name?: string; role?: string };
  offerAmount: number;
  counterAmount?: number;
  status: DealStatus;
  commissionAmount: number;     // Seller commission, 1.18% of the sale price
  history?: DealHistoryEntry[];
  tokenPaymentRef?: string;
  registryDateEstimate?: string;
  createdAt: string;
}

export interface AdvisorChecklistItem {
  key: string;
  label: string;
  checked: boolean;
}

export interface AdvisorReport {
  id?: string;
  propertyId: string;
  advisorId: string;
  gpsCheckIn: {
    lat: number;
    lng: number;
    timestamp: string;
  };
  checklist: Record<string, boolean>;
  photos: string[];        // uploaded photo URLs
  notes: string;
  signature?: string;      // digital signature reference
  submittedAt?: string;
}

export interface AdvisorTask {
  propertyId: string;
  propertyTitle: string;
  ownerName: string;
  ownerMobile: string;
  location: {
    lat: number;
    lng: number;
    district: string;
    state: string;
  };
  status: "assigned" | "in_progress" | "completed";
  assignedAt: string;
}
