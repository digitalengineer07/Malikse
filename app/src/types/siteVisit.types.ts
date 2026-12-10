export type SiteVisitStatus =
  | "requested"
  | "confirmed"
  | "rescheduled"
  | "checked_in"
  | "completed"
  | "cancelled"
  | "no_show";

export type SiteVisitVerificationOutcome =
  | "location_matched"
  | "boundary_clarified"
  | "discrepancy_noted";

export interface VisitAvailabilitySlot {
  slotStart: string;
  slotEnd: string;
  label: string;
  available: boolean;
  reason?: "past" | "property_booked" | "staff_busy" | "you_booked";
}

export interface VisitAvailabilityResponse {
  propertyId: string;
  date: string;
  timezone: string;
  windowHours: string;
  slots: VisitAvailabilitySlot[];
}

export interface SiteVisitCheckIn {
  checkedInAt?: string;
  lat?: number;
  lng?: number;
  accuracyMeters?: number;
  distanceMeters?: number;
  withinRange?: boolean;
}

export interface SiteVisitVerificationReport {
  outcome?: SiteVisitVerificationOutcome;
  notes?: string;
  verifiedLat?: number;
  verifiedLng?: number;
  distanceMeters?: number;
  completedAt?: string;
  completedBy?: string;
}

export interface SiteVisitHistoryEntry {
  action: string;
  by: string;
  at: string;
  note?: string;
  scheduledDate?: string;
  slotStart?: string;
  slotEnd?: string;
}

export interface SiteVisitPropertySummary {
  _id: string;
  title?: string;
  type?: string;
  price?: number;
  status?: string;
  location?: {
    state?: string;
    district?: string;
    block?: string;
    pincode?: string;
    lat?: number;
    lng?: number;
  };
  parcelPoints?: { lat: number; lng: number }[];
  media?: {
    photos?: string[];
  };
  badges?: Record<string, boolean>;
}

export interface SiteVisit {
  _id: string;
  propertyId: SiteVisitPropertySummary;
  buyerId?: {
    _id: string;
    name?: string;
    kycStatus?: string;
    isVerifiedIdentity?: boolean;
  } | null;
  staffId?: {
    _id: string;
    name?: string;
    role?: string;
    advisorCode?: string;
  } | null;
  inquiryId?: string;
  scheduledDate: string;
  slotStart: string;
  slotEnd: string;
  slotLabel: string;
  slotStartUtc: string;
  slotEndUtc: string;
  status: SiteVisitStatus;
  visitorsCount: number;
  buyerNote?: string;
  staffNote?: string;
  rescheduleReason?: string;
  cancelReason?: string;
  checkInCode?: string;
  buyerCheckIn?: SiteVisitCheckIn;
  staffCheckIn?: SiteVisitCheckIn;
  verificationReport?: SiteVisitVerificationReport;
  history: SiteVisitHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}
