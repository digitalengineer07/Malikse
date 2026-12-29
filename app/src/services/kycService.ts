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

export type KycApplicantRole = "all" | "user" | "agent";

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

export interface KycDocumentMeta {
  fileId: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  uploadedAt?: string;
}

export interface KycUploadPolicy {
  maxFileSizeBytes: number;
  maxFileSizeMb: number;
  maxFiles: number;
  acceptedFormatsLabel: string;
  acceptedMimeTypes: string[];
}

export const KYC_UPLOAD_POLICY: KycUploadPolicy = {
  maxFileSizeBytes: 10 * 1024 * 1024,
  maxFileSizeMb: 10,
  maxFiles: 3,
  acceptedFormatsLabel: "JPG, PNG, WebP or PDF",
  acceptedMimeTypes: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
};

export interface KycReviewRecord {
  _id: string;
  role?: "user" | "agent";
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
  kycDocumentMeta?: KycDocumentMeta[];
  uploadPolicy?: KycUploadPolicy;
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
  total?: number;
  unassignedPending: number;
  assignedToMe: number;
  approved: number;
  correctionRequired: number;
  rejected: number;
  byRole?: {
    all: number;
    user: number;
    agent: number;
  };
  pendingByRole?: {
    all: number;
    user: number;
    agent: number;
  };
}

export interface KycDocOption {
  id: KycDocumentType;
  labelEn: string;
  labelHi: string;
  placeholder: string;
  minLength: number;
  maxLength: number;
  maxInputLength: number;
  numericOnly?: boolean;
  hintEn: string;
  hintHi: string;
}

export const KYC_DOCUMENT_OPTIONS: KycDocOption[] = [
  {
    id: "aadhaar",
    labelEn: "Aadhaar",
    labelHi: "आधार कार्ड",
    placeholder: "2345 6789 0123",
    minLength: 12,
    maxLength: 12,
    maxInputLength: 14,
    numericOnly: true,
    hintEn: "12 digits only",
    hintHi: "केवल 12 अंक",
  },
  {
    id: "pan",
    labelEn: "PAN",
    labelHi: "पैन कार्ड",
    placeholder: "ABCDE1234F",
    minLength: 10,
    maxLength: 10,
    maxInputLength: 10,
    hintEn: "10 characters · e.g. ABCDE1234F",
    hintHi: "10 अक्षर/अंक · जैसे ABCDE1234F",
  },
  {
    id: "voter_id",
    labelEn: "Voter ID",
    labelHi: "वोटर ID",
    placeholder: "ABC1234567",
    minLength: 10,
    maxLength: 10,
    maxInputLength: 10,
    hintEn: "10 characters · e.g. ABC1234567",
    hintHi: "10 अक्षर/अंक · जैसे ABC1234567",
  },
  {
    id: "driving_license",
    labelEn: "Driving License",
    labelHi: "ड्राइविंग लाइसेंस",
    placeholder: "BR0120200012345",
    minLength: 15,
    maxLength: 16,
    maxInputLength: 16,
    hintEn: "15–16 characters · e.g. BR0120200012345",
    hintHi: "15–16 अक्षर/अंक · जैसे BR0120200012345",
  },
  {
    id: "passport",
    labelEn: "Passport",
    labelHi: "पासपोर्ट",
    placeholder: "A1234567",
    minLength: 8,
    maxLength: 8,
    maxInputLength: 8,
    hintEn: "8 characters · 1 letter + 7 digits",
    hintHi: "8 अक्षर/अंक · 1 अक्षर + 7 अंक",
  },
];

export function formatKycDocumentNumber(type: KycDocumentType, raw: string): string {
  const opt = KYC_DOCUMENT_OPTIONS.find((item) => item.id === type) || KYC_DOCUMENT_OPTIONS[0];
  if (opt.numericOnly) {
    const digits = raw.replace(/\D/g, "").slice(0, opt.maxLength);
    return digits.replace(/(\d{4})(?=\d)/g, "$1 ").trim();
  }
  return raw.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, opt.maxLength);
}

export function kycDocumentCharCount(value: string): number {
  return value.replace(/[\s-]+/g, "").length;
}

export function formatKycDobInput(raw: string, previous = ""): string {
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  if (!digits.length) return "";
  const isDeleting = raw.length < previous.length;
  if (digits.length < 2) return digits;
  if (digits.length === 2) {
    return isDeleting && previous.endsWith("-") ? digits : `${digits}-`;
  }
  if (digits.length < 4) {
    return `${digits.slice(0, 2)}-${digits.slice(2)}`;
  }
  if (digits.length === 4) {
    return isDeleting && previous.endsWith("-")
      ? `${digits.slice(0, 2)}-${digits.slice(2)}`
      : `${digits.slice(0, 2)}-${digits.slice(2)}-`;
  }
  return `${digits.slice(0, 2)}-${digits.slice(2, 4)}-${digits.slice(4, 8)}`;
}

export function toDdMmYyyy(value?: string): string {
  const trimmed = String(value || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [yyyy, mm, dd] = trimmed.split("-");
    return `${dd}-${mm}-${yyyy}`;
  }
  return trimmed;
}

export function formatKycFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function kycFileKindLabel(asset: { name?: string; mimeType?: string }): string {
  const mime = (asset.mimeType || "").toLowerCase();
  const name = (asset.name || "").toLowerCase();
  if (mime === "application/pdf" || name.endsWith(".pdf")) return "PDF";
  if (mime === "image/png" || name.endsWith(".png")) return "PNG";
  if (mime === "image/webp" || name.endsWith(".webp")) return "WEBP";
  return "JPG";
}

export function validateKycFileAsset(
  asset: { name?: string; mimeType?: string; size?: number },
  maxBytes = KYC_UPLOAD_POLICY.maxFileSizeBytes,
  hi = false
): string | null {
  const mime = (asset.mimeType || "").toLowerCase();
  const name = asset.name || "file";
  const isPdf = mime === "application/pdf" || /\.pdf$/i.test(name);
  const isSupportedImage =
    /^image\/(jpeg|jpg|png|webp)$/i.test(mime) || /\.(jpe?g|png|webp)$/i.test(name);
  if (!isPdf && !isSupportedImage) {
    return hi
      ? `"${name}" मान्य फ़ाइल नहीं है। केवल JPG, PNG, WebP या PDF अपलोड करें।`
      : `"${name}" is not supported. Upload JPG, PNG, WebP, or PDF only.`;
  }
  const maxMb = Math.round(maxBytes / (1024 * 1024)) || KYC_UPLOAD_POLICY.maxFileSizeMb;
  if (typeof asset.size === "number" && asset.size > maxBytes) {
    return hi
      ? `"${name}" ${maxMb} MB की सीमा से बड़ा है। कृपया ${maxMb} MB तक की फ़ाइल चुनें।`
      : `"${name}" exceeds the ${maxMb} MB limit. Choose a file up to ${maxMb} MB.`;
  }
  return null;
}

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
      return hi ? "सही 10 अक्षरों का PAN नंबर दर्ज करें (जैसे ABCDE1234F)।" : "Enter a valid 10-character PAN number (e.g. ABCDE1234F).";
    }
  } else if (input.documentType === "voter_id") {
    if (!/^[A-Z0-9]{10}$/.test(cleanDoc) || !/[0-9]/.test(cleanDoc)) {
      return hi ? "सही 10 अक्षरों का वोटर ID नंबर दर्ज करें।" : "Enter a valid 10-character Voter ID number (e.g. ABC1234567).";
    }
  } else if (input.documentType === "passport") {
    if (!/^[A-Z][0-9]{7}$/.test(cleanDoc)) {
      return hi ? "सही 8 अक्षरों का पासपोर्ट नंबर दर्ज करें (जैसे A1234567)।" : "Enter a valid 8-character Passport number (e.g. A1234567).";
    }
  } else if (input.documentType === "driving_license") {
    if (!/^[A-Z0-9]{15,16}$/.test(cleanDoc) || !/[0-9]/.test(cleanDoc)) {
      return hi ? "सही 15–16 अक्षरों का ड्राइविंग लाइसेंस नंबर दर्ज करें।" : "Enter a valid 15–16 character Driving License number.";
    }
  }

  const dob = toDdMmYyyy(input.dateOfBirth);
  if (!/^\d{2}-\d{2}-\d{4}$/.test(dob)) {
    return hi ? "जन्म तिथि DD-MM-YYYY प्रारूप में दर्ज करें (जैसे 15-08-1995)।" : "Enter Date of Birth in DD-MM-YYYY format.";
  }
  const [dStr, mStr, yStr] = dob.split("-");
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
  async getQueueSummary(role?: "user" | "agent"): Promise<KycQueueSummary> {
    const res = await api.get("/verification/kyc/summary", {
      params: role ? { role } : undefined,
    });
    return res.data;
  },
  async listQueue(params: {
    status?: KycQueueStatus;
    role?: "user" | "agent";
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
