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
  label: string;
  placeholder: string;
  hint: string;
}[] = [
  {
    id: "aadhaar",
    label: "Aadhaar Card",
    placeholder: "12-digit Aadhaar (e.g. 2345 6789 0123)",
    hint: "Masked securely after validation (XXXX XXXX 1234).",
  },
  {
    id: "pan",
    label: "PAN Card",
    placeholder: "10-char PAN (e.g. ABCDE1234F)",
    hint: "5 letters, 4 digits, 1 letter.",
  },
  {
    id: "voter_id",
    label: "Voter ID",
    placeholder: "EPIC number (e.g. ABC1234567)",
    hint: "6–20 alphanumeric characters.",
  },
  {
    id: "passport",
    label: "Passport",
    placeholder: "Passport number (e.g. A1234567)",
    hint: "6–15 alphanumeric characters.",
  },
  {
    id: "driving_license",
    label: "Driving License",
    placeholder: "DL number (e.g. BR0120200012345)",
    hint: "8–20 alphanumeric characters.",
  },
];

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
    if (!/^[A-Z0-9]{6,20}$/.test(cleanDoc) || !/[0-9]/.test(cleanDoc)) {
      return "Enter a valid Voter ID number (6–20 letters/digits).";
    }
  } else if (input.documentType === "passport") {
    if (!/^[A-Z0-9]{6,15}$/.test(cleanDoc) || !/[0-9]/.test(cleanDoc)) {
      return "Enter a valid Passport number (6–15 letters/digits).";
    }
  } else if (input.documentType === "driving_license") {
    if (!/^[A-Z0-9]{8,20}$/.test(cleanDoc) || !/[0-9]/.test(cleanDoc)) {
      return "Enter a valid Driving License number (8–20 letters/digits).";
    }
  }

  const dob = input.dateOfBirth.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) {
    return "Enter Date of Birth in YYYY-MM-DD format (e.g. 1995-08-15).";
  }
  const [yStr, mStr, dStr] = dob.split("-");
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
