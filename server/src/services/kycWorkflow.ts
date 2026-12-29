import { User, type IKycDetails, type KycDocumentType } from "../models/User.model";

export const KYC_DOCUMENT_TYPES: readonly KycDocumentType[] = [
  "aadhaar",
  "pan",
  "voter_id",
  "passport",
  "driving_license",
];

export const KYC_UPLOAD_POLICY = {
  maxFileSizeBytes: 10 * 1024 * 1024,
  maxFileSizeMb: 10,
  maxFiles: 3,
  acceptedFormatsLabel: "JPG, JPEG, PNG, WebP or PDF",
  acceptedMimeTypes: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
} as const;

export const KYC_CHECKLIST_KEYS = [
  "detailsMatch",
  "documentLegible",
  "photoVisible",
  "addressConsistent",
] as const;

export type KycChecklistKey = (typeof KYC_CHECKLIST_KEYS)[number];

const STRUCTURED_FIELDS = [
  "requireDetails",
  "fullName",
  "documentType",
  "documentNumber",
  "dateOfBirth",
  "fatherOrSpouseName",
  "address",
  "district",
  "pincode",
  "declarationAccepted",
] as const;

function maskId(value: string, documentType: KycDocumentType): { masked: string; last4: string } {
  const clean = value.replace(/[\s-]+/g, "").toUpperCase();
  const last4 = clean.slice(-4);
  if (documentType === "aadhaar") {
    return { masked: `XXXX XXXX ${last4}`, last4 };
  }
  if (documentType === "pan") {
    return { masked: `${clean.slice(0, 2)}****${clean.slice(6)}`, last4 };
  }
  const prefix = clean.length > 6 ? clean.slice(0, 2) : "";
  const hiddenLen = Math.max(2, clean.length - prefix.length - last4.length);
  return { masked: `${prefix}${"*".repeat(hiddenLen)}${last4}`, last4 };
}

function validateDob(dob: string): string {
  const trimmed = dob.trim();
  let day: number;
  let month: number;
  let year: number;
  let ddStr: string;
  let mmStr: string;
  let yyyyStr: string;

  if (/^\d{2}-\d{2}-\d{4}$/.test(trimmed)) {
    [ddStr, mmStr, yyyyStr] = trimmed.split("-");
    day = Number(ddStr);
    month = Number(mmStr);
    year = Number(yyyyStr);
  } else if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    [yyyyStr, mmStr, ddStr] = trimmed.split("-");
    day = Number(ddStr);
    month = Number(mmStr);
    year = Number(yyyyStr);
  } else {
    throw new Error("Enter Date of Birth in DD-MM-YYYY format");
  }

  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    throw new Error("Enter a valid calendar Date of Birth");
  }
  const now = new Date();
  let age = now.getUTCFullYear() - year;
  const monthDiff = now.getUTCMonth() + 1 - month;
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < day)) {
    age--;
  }
  if (age < 18 || age > 110) {
    throw new Error("Applicant must be at least 18 years old");
  }
  return `${ddStr}-${mmStr}-${yyyyStr}`;
}

/**
 * Converts any legacy YYYY-MM-DD kycDetails.dateOfBirth entries in MongoDB to DD-MM-YYYY.
 */
export async function migrateLegacyKycDobFormat(): Promise<{ updated: number }> {
  const legacyUsers = await User.find({ "kycDetails.dateOfBirth": /^\d{4}-\d{2}-\d{2}$/ })
    .select("_id kycDetails.dateOfBirth")
    .lean();
  let updated = 0;
  for (const row of legacyUsers) {
    const raw = row.kycDetails?.dateOfBirth;
    if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) continue;
    const [yyyy, mm, dd] = raw.split("-");
    const formatted = `${dd}-${mm}-${yyyy}`;
    const res = await User.updateOne(
      { _id: row._id, "kycDetails.dateOfBirth": raw },
      { $set: { "kycDetails.dateOfBirth": formatted } }
    );
    if (res.modifiedCount > 0) updated++;
  }
  return { updated };
}

function validateDocumentNumber(documentType: KycDocumentType, rawNumber: string): { masked: string; last4: string } {
  const clean = rawNumber.replace(/[\s-]+/g, "").toUpperCase();
  if (!clean) {
    throw new Error("Enter the document reference number");
  }
  switch (documentType) {
    case "aadhaar": {
      if (!/^[2-9][0-9]{11}$/.test(clean) || /^(\d)\1{11}$/.test(clean)) {
        throw new Error("Enter a valid 12-digit Aadhaar number");
      }
      return maskId(clean, documentType);
    }
    case "pan": {
      if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(clean)) {
        throw new Error("Enter a valid 10-character PAN number (e.g., ABCDE1234F)");
      }
      return maskId(clean, documentType);
    }
    case "voter_id": {
      if (!/^[A-Z0-9]{6,20}$/.test(clean) || !/[0-9]/.test(clean)) {
        throw new Error("Enter a valid Voter ID number (6–20 letters/digits)");
      }
      return maskId(clean, documentType);
    }
    case "passport": {
      if (!/^[A-Z0-9]{6,15}$/.test(clean) || !/[0-9]/.test(clean)) {
        throw new Error("Enter a valid Passport number (6–15 letters/digits)");
      }
      return maskId(clean, documentType);
    }
    case "driving_license": {
      if (!/^[A-Z0-9]{8,20}$/.test(clean) || !/[0-9]/.test(clean)) {
        throw new Error("Enter a valid Driving License number (8–20 letters/digits)");
      }
      return maskId(clean, documentType);
    }
  }
}

export function hasStructuredKycInput(body: Record<string, any> | undefined): boolean {
  if (!body || typeof body !== "object") return false;
  return STRUCTURED_FIELDS.some((key) => {
    const val = body[key];
    return val !== undefined && String(val).trim() !== "";
  });
}

export function parseAndValidateKycDetails(body: Record<string, any> | undefined): IKycDetails | undefined {
  if (!hasStructuredKycInput(body)) {
    return undefined;
  }

  const fullName = typeof body?.fullName === "string" ? body.fullName.trim() : "";
  if (fullName.length < 2 || fullName.length > 120) {
    throw new Error("Enter full legal name as printed on your ID (2–120 characters)");
  }

  const docTypeRaw = typeof body?.documentType === "string" ? body.documentType.trim().toLowerCase() : "";
  if (!KYC_DOCUMENT_TYPES.includes(docTypeRaw as KycDocumentType)) {
    throw new Error("Select a valid identity document type");
  }
  const documentType = docTypeRaw as KycDocumentType;

  const rawDocNumber = typeof body?.documentNumber === "string" ? body.documentNumber : "";
  const { masked, last4 } = validateDocumentNumber(documentType, rawDocNumber);

  const dobRaw = typeof body?.dateOfBirth === "string" ? body.dateOfBirth : "";
  const dateOfBirth = validateDob(dobRaw);

  const fatherOrSpouseName =
    typeof body?.fatherOrSpouseName === "string" ? body.fatherOrSpouseName.trim().slice(0, 120) : "";

  const address = typeof body?.address === "string" ? body.address.trim() : "";
  if (address.length < 5 || address.length > 300) {
    throw new Error("Enter complete residential address (5–300 characters)");
  }

  const district = typeof body?.district === "string" ? body.district.trim() : "";
  if (district.length < 2 || district.length > 80) {
    throw new Error("Enter your district name (2–80 characters)");
  }

  const pincode = typeof body?.pincode === "string" ? body.pincode.trim() : "";
  if (!/^[1-9][0-9]{5}$/.test(pincode)) {
    throw new Error("Enter a valid 6-digit Indian pincode");
  }

  const declarationAccepted =
    body?.declarationAccepted === true || body?.declarationAccepted === "true";
  if (!declarationAccepted) {
    throw new Error("Confirm your declaration before submitting KYC for verification");
  }

  return {
    fullName,
    documentType,
    documentNumberMasked: masked,
    documentLast4: last4,
    dateOfBirth,
    ...(fatherOrSpouseName ? { fatherOrSpouseName } : {}),
    address,
    district,
    pincode,
    declarationAccepted: true,
  };
}

export function sanitizeKycRecordForReviewer(
  row: any,
  viewer: { id: string; role: string },
  reviewerNames?: Map<string, string>
) {
  const assignedId = row.kycAssignedVerifierId ? String(row.kycAssignedVerifierId) : null;
  const reviewerId = row.identityReview?.reviewerId ? String(row.identityReview.reviewerId) : null;
  const isAdmin = viewer.role === "admin";
  const claimedByViewer = Boolean(row.kycStatus === "pending" && assignedId && assignedId === viewer.id);
  const reviewedByViewer = Boolean(row.kycStatus !== "pending" && reviewerId && reviewerId === viewer.id);
  // Verifier only sees full applicant PII & ID files while actively holding the pending claim.
  const canInspectFullRecord = claimedByViewer;
  const locked = row.kycStatus === "pending" && !claimedByViewer;
  if (locked) {
    // Show applicant display name and account role so verifiers can identify the request
    // while keeping contact details, ID fields, scans, and prior notes strictly locked until claimed.
    const applicantName = String(row.kycDetails?.fullName || row.name || "").trim();
    return {
      _id: String(row._id),
      name: applicantName,
      role: row.role === "agent" ? "agent" : "user",
      createdAt: row.createdAt,
      kycStatus: row.kycStatus,
      kycSubmittedAt: row.kycSubmittedAt,
      kycRevision: row.kycRevision ?? 0,
      isVerifiedIdentity: false,
      kycAssignedVerifierId: assignedId,
      canInspectFullRecord: false,
      kycDocumentsCount: Array.isArray(row.kycDocuments) ? row.kycDocuments.length : 0,
      kycHistory: (row.kycHistory || []).map((event: any) => ({
        action: event.action,
        actorRole: event.actorRole,
        at: event.at,
      })),
    };
  }
  const canSeeDecisionTrail = isAdmin || claimedByViewer || reviewedByViewer;

  const details = row.kycDetails
    ? canInspectFullRecord
      ? row.kycDetails
      : {
          fullName: row.kycDetails.fullName,
          documentType: row.kycDetails.documentType,
          documentLast4: row.kycDetails.documentLast4,
          district: row.kycDetails.district,
          pincode: row.kycDetails.pincode,
        }
    : undefined;

  return {
    _id: String(row._id),
    name: row.name,
    role: row.role === "agent" ? "agent" : "user",
    ...(canInspectFullRecord ? { mobile: row.mobile, email: row.email } : {}),
    createdAt: row.createdAt,
    kycStatus: row.kycStatus || "not_submitted",
    kycSubmittedAt: row.kycSubmittedAt,
    kycAssignedVerifierId: assignedId,
    kycAssignedVerifierName: assignedId ? reviewerNames?.get(assignedId) : undefined,
    kycAssignedAt: row.kycAssignedAt,
    kycRevision: row.kycRevision ?? 0,
    kycDecision: row.kycDecision,
    isVerifiedIdentity: Boolean(row.isVerifiedIdentity),
    kycDetails: details,
    kycDocumentsCount: Array.isArray(row.kycDocuments) ? row.kycDocuments.length : 0,
    ...(canInspectFullRecord
      ? {
          kycDocuments: row.kycDocuments || [],
          ...(Array.isArray(row.kycDocumentMeta) ? { kycDocumentMeta: row.kycDocumentMeta } : {}),
        }
      : {}),
    identityReview: canSeeDecisionTrail && row.identityReview
      ? {
          reviewerId,
          reviewerName: reviewerId ? reviewerNames?.get(reviewerId) : undefined,
          reviewedAt: row.identityReview.reviewedAt,
          notes: row.identityReview.notes,
          signature: row.identityReview.signature,
          checklist: row.identityReview.checklist,
        }
      : undefined,
    ...(canSeeDecisionTrail && Array.isArray(row.kycHistory)
      ? {
          kycHistory: row.kycHistory.map((ev: any) => ({
            actorId: ev.actorId,
            actorName: ev.actorId ? reviewerNames?.get(String(ev.actorId)) : undefined,
            actorRole: ev.actorRole,
            action: ev.action,
            notes: ev.notes,
            documentType: ev.documentType,
            at: ev.at,
          })),
        }
      : {}),
    canInspectFullRecord,
  };
}
