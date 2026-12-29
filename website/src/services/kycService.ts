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
  name: string;
  role?: "user" | "agent";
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

export const KYC_DOCUMENT_OPTIONS: {
  id: KycDocumentType;
  label: string;
  placeholder: string;
  hint: string;
  minLength: number;
  maxLength: number;
  maxInputLength: number;
  numericOnly?: boolean;
}[] = [
  {
    id: "aadhaar",
    label: "Aadhaar Card",
    placeholder: "2345 6789 0123",
    hint: "12 digits only (masked after saving).",
    minLength: 12,
    maxLength: 12,
    maxInputLength: 14,
    numericOnly: true,
  },
  {
    id: "pan",
    label: "PAN Card",
    placeholder: "ABCDE1234F",
    hint: "10 characters · 5 letters, 4 digits, 1 letter.",
    minLength: 10,
    maxLength: 10,
    maxInputLength: 10,
  },
  {
    id: "voter_id",
    label: "Voter ID",
    placeholder: "ABC1234567",
    hint: "10 characters · e.g. ABC1234567.",
    minLength: 10,
    maxLength: 10,
    maxInputLength: 10,
  },
  {
    id: "driving_license",
    label: "Driving License",
    placeholder: "BR0120200012345",
    hint: "15–16 alphanumeric characters.",
    minLength: 15,
    maxLength: 16,
    maxInputLength: 16,
  },
  {
    id: "passport",
    label: "Passport",
    placeholder: "A1234567",
    hint: "8 characters · 1 letter + 7 digits.",
    minLength: 8,
    maxLength: 8,
    maxInputLength: 8,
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
  maxBytes = KYC_UPLOAD_POLICY.maxFileSizeBytes
): string | null {
  const mime = (asset.mimeType || "").toLowerCase();
  const name = asset.name || "file";
  const isPdf = mime === "application/pdf" || /\.pdf$/i.test(name);
  const isSupportedImage =
    /^image\/(jpeg|jpg|png|webp)$/i.test(mime) || /\.(jpe?g|png|webp)$/i.test(name);
  if (!isPdf && !isSupportedImage) {
    return `"${name}" is not supported. Upload JPG, PNG, WebP, or PDF only.`;
  }
  const maxMb = Math.round(maxBytes / (1024 * 1024)) || KYC_UPLOAD_POLICY.maxFileSizeMb;
  if (typeof asset.size === "number" && asset.size > maxBytes) {
    return `"${name}" exceeds the ${maxMb} MB limit. Choose a file up to ${maxMb} MB.`;
  }
  return null;
}

export function kycDocumentLabel(type?: string): string {
  return KYC_DOCUMENT_OPTIONS.find((item) => item.id === type)?.label || "Identity Document";
}

export function validateKycDetailsInput(input: KycDetailsInput): string | null {
  const fullName = input.fullName.trim();
  if (fullName.length < 2 || fullName.length > 120) {
    return "Enter your full legal name as shown on the government ID (2–120 characters).";
  }

  const cleanDoc = input.documentNumber.replace(/[\s-]+/g, "").toUpperCase();
  if (!cleanDoc) {
    return "Enter your document reference number.";
  }

  if (input.documentType === "aadhaar") {
    if (!/^[2-9][0-9]{11}$/.test(cleanDoc) || /^(\d)\1{11}$/.test(cleanDoc)) {
      return "Enter a valid 12-digit Aadhaar number.";
    }
  } else if (input.documentType === "pan") {
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(cleanDoc)) {
      return "Enter a valid 10-character PAN number (e.g., ABCDE1234F).";
    }
  } else if (input.documentType === "voter_id") {
    if (!/^[A-Z0-9]{10}$/.test(cleanDoc) || !/[0-9]/.test(cleanDoc)) {
      return "Enter a valid 10-character Voter ID number (e.g., ABC1234567).";
    }
  } else if (input.documentType === "passport") {
    if (!/^[A-Z][0-9]{7}$/.test(cleanDoc)) {
      return "Enter a valid 8-character Passport number (e.g., A1234567).";
    }
  } else if (input.documentType === "driving_license") {
    if (!/^[A-Z0-9]{15,16}$/.test(cleanDoc) || !/[0-9]/.test(cleanDoc)) {
      return "Enter a valid 15–16 character Driving License number.";
    }
  }

  const dob = toDdMmYyyy(input.dateOfBirth);
  if (!/^\d{2}-\d{2}-\d{4}$/.test(dob)) {
    return "Enter Date of Birth in DD-MM-YYYY format (e.g. 15-08-1995).";
  }
  const [dStr, mStr, yStr] = dob.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  if (
    parsed.getUTCFullYear() !== y ||
    parsed.getUTCMonth() !== m - 1 ||
    parsed.getUTCDate() !== d
  ) {
    return "Enter a valid calendar Date of Birth.";
  }
  const now = new Date();
  let age = now.getUTCFullYear() - y;
  const monthDiff = now.getUTCMonth() + 1 - m;
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < d)) {
    age--;
  }
  if (age < 18 || age > 110) {
    return "Applicant must be at least 18 years old.";
  }

  const district = input.district.trim();
  if (district.length < 2 || district.length > 80) {
    return "Enter your district name (2–80 characters).";
  }

  const pincode = input.pincode.trim();
  if (!/^[1-9][0-9]{5}$/.test(pincode)) {
    return "Enter a valid 6-digit Indian pincode.";
  }

  const address = input.address.trim();
  if (address.length < 5 || address.length > 300) {
    return "Enter your residential address matching the document (5–300 characters).";
  }

  if (!input.declarationAccepted) {
    return "Please confirm the identity declaration checkbox before submitting.";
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

export const kycService = {
  async getMyKyc() {
    const res = await api.get("/users/kyc");
    return res.data;
  },
  async submitMyKyc(form: FormData) {
    const res = await api.post("/users/kyc", form, {
      headers: { "Content-Type": "multipart/form-data" },
      timeout: 120000,
    });
    return res.data;
  },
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
    order?: "newest" | "oldest";
    documentType?: KycDocumentType;
    cursor?: string;
    limit?: number;
  }): Promise<{ items: KycReviewRecord[]; nextCursor?: string }> {
    const {search,...query}=params;
    const res = await api.get("/verification/kyc", {
      params:query, headers:search?{"X-KYC-Search":encodeURIComponent(search)}:{}
    });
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
  async fetchDocumentBlob(fileId: string): Promise<{
    blobUrl: string;
    mimeType: string;
    revoke: () => void;
  }> {
    const res = await api.get(`/users/kyc/${fileId}`, {
      responseType: "blob",
      headers: { "Cache-Control": "no-store" },
    });
    const rawHeader = String(res.headers?.["content-type"] || res.data?.type || "").toLowerCase();
    const mimeType = rawHeader.includes("application/pdf")
      ? "application/pdf"
      : rawHeader.includes("image/png")
        ? "image/png"
        : rawHeader.includes("image/jpeg") || rawHeader.includes("image/jpg")
          ? "image/jpeg"
          : "";
    if (!mimeType) {
      throw new Error("Unsupported or unverified KYC document format received.");
    }
    const safeBlob = new Blob([res.data], { type: mimeType });
    const blobUrl = URL.createObjectURL(safeBlob);
    return {
      blobUrl,
      mimeType,
      revoke: () => {
        try {
          URL.revokeObjectURL(blobUrl);
        } catch {}
      },
    };
  },
};
