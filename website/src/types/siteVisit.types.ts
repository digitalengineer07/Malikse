export type SiteVisitStatus =
  | "pending"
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
  canBook?: boolean;
  blockReason?: "own_property" | "already_booked";
  existingVisit?: {
    _id: string;
    scheduledDate: string;
    slotStart: string;
    slotLabel: string;
    status: string;
  };
  assignedStaff?: {
    _id: string;
    name?: string;
    role?: string;
    advisorCode?: string;
  };
}

export interface SiteVisitCheckIn {
  checkedInAt?: string;
  lat?: number;
  lng?: number;
  accuracyMeters?: number;
  distanceMeters?: number;
  withinRange?: boolean;
  codeVerified?: boolean;
  failedCodeAttempts?: number;
  lockedAt?: string;
}

export interface SiteVisitVerificationReport {
  outcome?: SiteVisitVerificationOutcome;
  notes?: string;
  verifiedLat?: number;
  verifiedLng?: number;
  distanceMeters?: number;
  codeVerified?: boolean;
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
  assignedVerifierId?: {
    _id: string;
    name?: string;
    role?: string;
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
  locationUnlocked?: boolean;
  history: SiteVisitHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface VisitAdvisorOption {
  _id: string;
  name: string;
  advisorCode?: string;
  assignedDistricts?: string[];
  available: boolean;
  isCurrentlyAssigned: boolean;
  matchesDistrict: boolean;
  busyVisitCountOnDate: number;
}

export interface VisitAvailableAdvisorsResponse {
  visitId: string;
  scheduledDate: string;
  slotStart: string;
  slotLabel: string;
  status: SiteVisitStatus;
  currentAdvisorId: string | null;
  advisors: VisitAdvisorOption[];
}
