import api from "./authService";

export type KycDocumentType =
  | "aadhaar"
  | "pan"
  | "voter_id"
  | "passport"
  | "driving_license";

export type KycStatus =
  | "not_submitted"
  | "pending"
  | "approved"
  | "correction_required"
  | "rejected";

export type KycQueueStatus =
  | "pending"
  | "assigned"
  | "approved"
  | "correction_required"
  | "rejected"
  | "all";

export type KycDecision = "approve" | "correction" | "reject";

export interface KycDetails {
  fullName: string;
  documentType: KycDocumentType;
  documentNumberMasked?: string;
  documentLast4?: string;
  dateOfBirth: string;
  fatherOrSpouseName?: string;
  address: string;
  district: string;
  pincode: string;
  declarationAccepted: boolean;
}

export interface KycDetailsInput {
  fullName: string;
  documentType: KycDocumentType;
  documentNumber: string;
  dateOfBirth: string;
  fatherOrSpouseName: string;
  address: string;
  district: string;
  pincode: string;
  declarationAccepted: boolean;
}

export interface KycHistoryEvent {
  actorId?: string;
  actorName?: string;
  actorRole?: string;
  action: string;
  notes?: string;
  documentType?: string;
  at: string;
}

export interface KycChecklist {
  detailsMatch: boolean;
  documentLegible: boolean;
  photoVisible: boolean;
  addressConsistent: boolean;
}

export interface KycReviewRecord {
  _id: string;
  name: string;
  mobile?: string;
  email?: string;
  createdAt: string;
  kycStatus: KycStatus;
  kycSubmittedAt?: string;
  kycAssignedVerifierId?: string | null;
  kycAssignedVerifierName?: string;
  kycAssignedAt?: string;
  kycRevision: number;
  kycDecision?: string;
  isVerifiedIdentity: boolean;
  kycDetails?: KycDetails;
  kycDocumentsCount: number;
  kycDocuments?: string[];
  identityReview?: {
    reviewerId?: string | null;
    reviewerName?: string;
    reviewedAt?: string;
    notes?: string;
    signature?: string;
    checklist?: Partial<KycChecklist>;
  };
  kycHistory?: KycHistoryEvent[];
  canInspectFullRecord?: boolean;
}

export interface KycQueueSummary {
  unassignedPending: number;
  assignedToMe: number;
  approved: number;
  correctionRequired: number;
  rejected: number;
}

export const KYC_DOCUMENT_OPTIONS: {
  id: KycDocumentType;
  labelEn: string;
  labelHi: string;
  placeholder: string;
}[] = [
  { id: "aadhaar", labelEn: "Aadhaar", labelHi: "आधार कार्ड", placeholder: "12-digit Aadhaar (e.g. 2345 6789 0123)" },
  { id: "pan", labelEn: "PAN", labelHi: "पैन कार्ड", placeholder: "10-char PAN (e.g. ABCDE1234F)" },
  { id: "voter_id", labelEn: "Voter ID", labelHi: "वोटर ID", placeholder: "EPIC number (e.g. ABC1234567)" },
  { id: "passport", labelEn: "Passport", labelHi: "पासपोर्ट", placeholder: "Passport number" },
  { id: "driving_license", labelEn: "Driving License", labelHi: "ड्राइविंग लाइसेंस", placeholder: "DL number" },
];

export function kycDocumentLabel(type?: string, hi = false): string {
  const found = KYC_DOCUMENT_OPTIONS.find((item) => item.id === type);
  if (!found) return hi ? "पहचान पत्र" : "Identity Document";
  return hi ? found.labelHi : found.labelEn;
}

export function validateKycDetailsInput(input: KycDetailsInput, hi = false): string | null {
  const fullName = input.fullName.trim();
  if (fullName.length < 2 || fullName.length > 120) {
    return hi
      ? "पहचान पत्र के अनुसार पूरा नाम दर्ज करें (2–120 अक्षर)।"
      : "Enter your full legal name as on your ID (2–120 characters).";
  }
  const cleanDoc = input.documentNumber.replace(/[\s-]+/g, "").toUpperCase();
  if (!cleanDoc) {
    return hi ? "पहचान पत्र संख्या दर्ज करें।" : "Enter your document reference number.";
  }
  if (input.documentType === "aadhaar") {
    if (!/^[2-9][0-9]{11}$/.test(cleanDoc) || /^(\d)\1{11}$/.test(cleanDoc)) {
      return hi ? "सही 12 अंकों का आधार नंबर दर्ज करें।" : "Enter a valid 12-digit Aadhaar number.";
    }
  } else if (input.documentType === "pan") {
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(cleanDoc)) {
      return hi ? "सही 10 अक्षरों का PAN नंबर दर्ज करें।" : "Enter a valid 10-character PAN number (e.g. ABCDE1234F).";
    }
  } else if (input.documentType === "voter_id") {
    if (!/^[A-Z0-9]{6,20}$/.test(cleanDoc) || !/[0-9]/.test(cleanDoc)) {
      return hi ? "सही वोटर ID नंबर दर्ज करें।" : "Enter a valid Voter ID number.";
    }
  } else if (input.documentType === "passport") {
    if (!/^[A-Z0-9]{6,15}$/.test(cleanDoc) || !/[0-9]/.test(cleanDoc)) {
      return hi ? "सही पासपोर्ट नंबर दर्ज करें।" : "Enter a valid Passport number.";
    }
  } else if (input.documentType === "driving_license") {
    if (!/^[A-Z0-9]{8,20}$/.test(cleanDoc) || !/[0-9]/.test(cleanDoc)) {
      return hi ? "सही ड्राइविंग लाइसेंस नंबर दर्ज करें।" : "Enter a valid Driving License number.";
    }
  }

  const dob = input.dateOfBirth.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) {
    return hi ? "जन्म तिथि YYYY-MM-DD प्रारूप में दर्ज करें (जैसे 1995-08-15)।" : "Enter Date of Birth in YYYY-MM-DD format.";
  }
  const [yStr, mStr, dStr] = dob.split("-");
  const y = Number(yStr), m = Number(mStr), d = Number(dStr);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  if (parsed.getUTCFullYear() !== y || parsed.getUTCMonth() !== m - 1 || parsed.getUTCDate() !== d) {
    return hi ? "सही जन्म तिथि दर्ज करें।" : "Enter a valid Date of Birth.";
  }
  const now = new Date();
  let age = now.getUTCFullYear() - y;
  const md = now.getUTCMonth() + 1 - m;
  if (md < 0 || (md === 0 && now.getUTCDate() < d)) age--;
  if (age < 18 || age > 110) {
    return hi ? "आवेदक की आयु कम से कम 18 वर्ष होनी चाहिए।" : "Applicant must be at least 18 years old.";
  }

  if (input.district.trim().length < 2) {
    return hi ? "ज़िले का नाम दर्ज करें।" : "Enter your district name.";
  }
  if (!/^[1-9][0-9]{5}$/.test(input.pincode.trim())) {
    return hi ? "सही 6 अंकों का पिनकोड दर्ज करें।" : "Enter a valid 6-digit Indian pincode.";
  }
  if (input.address.trim().length < 5) {
    return hi ? "पूरा पता दर्ज करें (कम से कम 5 अक्षर)।" : "Enter residential address matching your ID.";
  }
  if (!input.declarationAccepted) {
    return hi ? "कृपया घोषणा चेकबॉक्स की पुष्टि करें।" : "Please confirm the declaration checkbox before submitting.";
  }
  return null;
}

export function appendKycDetailsToFormData(form: FormData, input: KycDetailsInput) {
  form.append("requireDetails", "true");
  form.append("fullName", input.fullName.trim());
  form.append("documentType", input.documentType);
  form.append("documentNumber", input.documentNumber.trim());
  form.append("dateOfBirth", input.dateOfBirth.trim());
  if (input.fatherOrSpouseName.trim()) {
    form.append("fatherOrSpouseName", input.fatherOrSpouseName.trim());
  }
  form.append("district", input.district.trim());
  form.append("pincode", input.pincode.trim());
  form.append("address", input.address.trim());
  form.append("declarationAccepted", input.declarationAccepted ? "true" : "false");
}

function uint8ToBase64(bytes: Uint8Array): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = hasB1 ? bytes[i + 1] : 0;
    const b2 = hasB2 ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    out += alphabet[(triplet >> 18) & 63];
    out += alphabet[(triplet >> 12) & 63];
    out += hasB1 ? alphabet[(triplet >> 6) & 63] : "=";
    out += hasB2 ? alphabet[triplet & 63] : "=";
  }
  return out;
}

export const kycService = {
  async getQueueSummary(): Promise<KycQueueSummary> {
    const res = await api.get("/verification/kyc/summary");
    return res.data;
  },
  async listQueue(params: {
    status?: KycQueueStatus;
    search?: string;
    cursor?: string;
    limit?: number;
  }): Promise<{ items: KycReviewRecord[]; nextCursor?: string }> {
    const res = await api.get("/verification/kyc", { params });
    const nextCursor =
      typeof res.headers?.["x-next-cursor"] === "string" && res.headers["x-next-cursor"]
        ? res.headers["x-next-cursor"]
        : undefined;
    return {
      items: Array.isArray(res.data) ? res.data : [],
      nextCursor,
    };
  },
  async getRecord(userId: string): Promise<KycReviewRecord> {
    const res = await api.get(`/verification/kyc/${userId}`);
    return res.data;
  },
  async claimRecord(userId: string): Promise<KycReviewRecord> {
    const res = await api.post(`/verification/kyc/${userId}/claim`);
    return res.data;
  },
  async releaseRecord(userId: string): Promise<KycReviewRecord> {
    const res = await api.post(`/verification/kyc/${userId}/release`);
    return res.data;
  },
  async submitDecision(
    userId: string,
    payload: {
      decision: KycDecision;
      notes: string;
      signature: string;
      checklist: KycChecklist;
    }
  ): Promise<KycReviewRecord> {
    const res = await api.post(`/verification/kyc/${userId}/decision`, payload);
    return res.data;
  },
  async getDocumentDownloadUrl(fileId: string): Promise<string> {
    const res = await api.post(`/users/kyc/${fileId}/download`);
    return res.data?.url;
  },
  async fetchDocumentPreview(fileId: string): Promise<{
    dataUri?: string;
    mimeType: string;
  }> {
    const res = await api.get(`/users/kyc/${fileId}`, {
      responseType: "arraybuffer",
      headers: { "Cache-Control": "no-store" },
    });
    const rawHeader = String(res.headers?.["content-type"] || "").toLowerCase();
    const mimeType = rawHeader.includes("application/pdf")
      ? "application/pdf"
      : rawHeader.includes("image/png")
        ? "image/png"
        : rawHeader.includes("image/jpeg") || rawHeader.includes("image/jpg")
          ? "image/jpeg"
          : "";
    if (!mimeType) {
      throw new Error("Unsupported KYC document format");
    }
    if (mimeType === "application/pdf") {
      return { mimeType };
    }
    const bytes = new Uint8Array(res.data as ArrayBuffer);
    return {
      mimeType,
      dataUri: `data:${mimeType};base64,${uint8ToBase64(bytes)}`,
    };
  },
};
