import * as DocumentPicker from "@/web/files";
import { MaterialIcons } from "@/web/icons";
import { useRouter } from "@/web/navigation";
import { useCallback, useEffect, useState, type DragEvent } from "react";
import { Navigate } from "react-router-dom";
import AppHeader from "../components/AppHeader";
import GovernmentDisclaimerCard from "../components/GovernmentDisclaimerCard";
import WebFooter from "../components/WebFooter";
import { authService } from "../src/services/authService";
import {
  appendKycDetailsToFormData,
  formatKycDobInput,
  formatKycDocumentNumber,
  formatKycFileSize,
  KYC_DOCUMENT_OPTIONS,
  KYC_UPLOAD_POLICY,
  kycDocumentLabel,
  kycFileKindLabel,
  kycService,
  toDdMmYyyy,
  validateKycDetailsInput,
  validateKycFileAsset,
  type KycDocumentType,
} from "../src/services/kycService";
import { prepareUpload } from "../src/services/prepareUpload";
import { useAuthStore } from "../src/store/authStore";
import "../components/advisor/AdvisorQueue.css";
import "./KycPage.css";

export default function KycRoute() {
  const role = useAuthStore((state) => state.user?.role);
  return role === "verifier" ? <Navigate to="/verifier/dashboard#account-settings" replace /> : <KycScreen />;
}

function KycScreen() {
  const router = useRouter();
  const { user, authState } = useAuthStore();

  const [kycData, setKycData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [files, setFiles] = useState<DocumentPicker.DocumentPickerAsset[]>([]);
  const [isDragging, setIsDragging] = useState(false);

  // Structured KYC form state
  const [fullName, setFullName] = useState("");
  const [documentType, setDocumentType] = useState<KycDocumentType>("aadhaar");
  const [documentNumber, setDocumentNumber] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [fatherOrSpouseName, setFatherOrSpouseName] = useState("");
  const [district, setDistrict] = useState("");
  const [pincode, setPincode] = useState("");
  const [address, setAddress] = useState("");
  const [declarationAccepted, setDeclarationAccepted] = useState(false);

  const resetFormFields = useCallback(() => {
    setFiles([]);
    setFullName("");
    setDocumentType("aadhaar");
    setDocumentNumber("");
    setDateOfBirth("");
    setFatherOrSpouseName("");
    setDistrict("");
    setPincode("");
    setAddress("");
    setDeclarationAccepted(false);
    setError("");
  }, []);

  const userId = user?.id;
  const fetchStatus = useCallback(
    async (isManualRefresh = false) => {
      if (!userId) return;
      try {
        if (isManualRefresh) {
          setRefreshing(true);
        } else {
          setLoading(true);
        }
        setError("");
        const data = await kycService.getMyKyc();
        setKycData(data);
      } catch (err: any) {
        setError(err?.response?.data?.message || err?.message || "Failed to load verification status");
      } finally {
        if (isManualRefresh) {
          setRefreshing(false);
        } else {
          setLoading(false);
        }
      }
    },
    [userId]
  );

  useEffect(() => {
    resetFormFields();
    setKycData(null);
    setSuccessMsg("");
    if (authState === "AUTHENTICATED" && userId) {
      void fetchStatus(false);
    } else {
      setLoading(false);
    }
  }, [authState, userId, fetchStatus, resetFormFields]);

  const isVerified = Boolean(
    user?.isVerifiedIdentity ||
      kycData?.isVerifiedIdentity ||
      kycData?.kycStatus === "approved"
  );
  const isPending = !isVerified && kycData?.kycStatus === "pending";
  const isCorrection =
    !isVerified &&
    (kycData?.kycStatus === "correction_required" || kycData?.kycStatus === "rejected");

  const activeDocOption =
    KYC_DOCUMENT_OPTIONS.find((opt) => opt.id === documentType) || KYC_DOCUMENT_OPTIONS[0];
  const uploadPolicy = kycData?.uploadPolicy || KYC_UPLOAD_POLICY;
  const maxFileSizeBytes = uploadPolicy.maxFileSizeBytes || KYC_UPLOAD_POLICY.maxFileSizeBytes;
  const maxFileSizeMb = uploadPolicy.maxFileSizeMb || KYC_UPLOAD_POLICY.maxFileSizeMb;
  const maxFiles = uploadPolicy.maxFiles || KYC_UPLOAD_POLICY.maxFiles;

  const clearFormError = () => {
    if (error) setError("");
  };

  const formatDate = (value?: string) => {
    if (!value) return "—";
    try {
      const d = new Date(value);
      return Number.isNaN(d.getTime())
        ? value
        : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
    } catch {
      return value;
    }
  };

  const handlePickFiles = async () => {
    setError("");
    setSuccessMsg("");
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: uploadPolicy.acceptedMimeTypes || KYC_UPLOAD_POLICY.acceptedMimeTypes,
        multiple: true,
        copyToCacheDirectory: true,
      });

      if (!result.canceled && result.assets) {
        for (const asset of result.assets) {
          const fileErr = validateKycFileAsset(asset, maxFileSizeBytes);
          if (fileErr) {
            setError(fileErr);
            return;
          }
        }
        setFiles((prev) => {
          const existingKeys = new Set(prev.map((item) => `${item.name}:${item.size || 0}`));
          const fresh = result.assets!.filter(
            (item) => !existingKeys.has(`${item.name}:${item.size || 0}`)
          );
          const combined = [...prev, ...fresh];
          if (combined.length > maxFiles) {
            setError(`Maximum ${maxFiles} files allowed.`);
            return combined.slice(0, maxFiles);
          }
          return combined;
        });
      }
    } catch (e: any) {
      setError("Could not open file picker: " + (e?.message || "unknown error"));
    }
  };

  const handleDrop = async (e: DragEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    setError("");
    setSuccessMsg("");

    try {
      const droppedFiles: File[] = Array.from(e.dataTransfer?.files || []);
      if (!droppedFiles.length) return;

      for (const file of droppedFiles) {
        const fileErr = validateKycFileAsset(
          { name: file.name, mimeType: file.type, size: file.size },
          maxFileSizeBytes
        );
        if (fileErr) {
          setError(fileErr);
          return;
        }
      }

      const assets: DocumentPicker.DocumentPickerAsset[] = await Promise.all(
        droppedFiles.map(async (file) => ({
          name: file.name,
          uri: await new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => resolve("");
            reader.readAsDataURL(file);
          }),
          mimeType: file.type,
          size: file.size,
          file,
          lastModified: file.lastModified,
        }))
      );

      setFiles((prev) => {
        const existingKeys = new Set(prev.map((item) => `${item.name}:${item.size || 0}`));
        const fresh = assets.filter((item) => !existingKeys.has(`${item.name}:${item.size || 0}`));
        const combined = [...prev, ...fresh];
        if (combined.length > maxFiles) {
          setError(`Maximum ${maxFiles} files allowed.`);
          return combined.slice(0, maxFiles);
        }
        return combined;
      });
    } catch (err: any) {
      setError("Could not process dropped files: " + (err?.message || "unknown error"));
    }
  };

  const removeFile = (index: number) => {
    clearFormError();
    setFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmitKyc = async () => {
    const detailsInput = {
      fullName,
      documentType,
      documentNumber,
      dateOfBirth,
      fatherOrSpouseName,
      district,
      pincode,
      address,
      declarationAccepted,
    };
    const validationErr = validateKycDetailsInput(detailsInput);
    if (validationErr) {
      setError(validationErr);
      return;
    }
    if (!files.length) {
      setError("Upload at least 1 clear identity document image or PDF.");
      return;
    }

    setSubmitting(true);
    setError("");
    setSuccessMsg("");

    try {
      const form = new FormData();
      appendKycDetailsToFormData(form, detailsInput);
      for (const asset of files) {
        const prepared = await prepareUpload(asset, true);
        form.append("files", prepared.file, prepared.name);
      }

      await kycService.submitMyKyc(form);
      resetFormFields();
      setSuccessMsg("KYC details and documents submitted. A verifier will review your record shortly.");
      await fetchStatus(false);
      await authService.getMe();
    } catch (err: any) {
      setError(
        err?.response?.status === 413
          ? `Uploaded file exceeds the server size limit. Please upload smaller images or a PDF under ${maxFileSizeMb} MB.`
          : err?.response?.data?.message ||
              err?.message ||
              `Submission failed. Check your details and upload files under ${maxFileSizeMb} MB.`
      );
    } finally {
      setSubmitting(false);
    }
  };

  // Signed-out gate keeping the same light cream + navy hero aesthetic
  if (authState !== "AUTHENTICATED" || !user) {
    return (
      <div className="aq-page kyc-page">
        <AppHeader showBack={false} />
        <main className="aq-page-body">
          <section className="aq-hero">
            <div className="aq-hero-ring" aria-hidden="true" />
            <div className="aq-hero-in">
              <div className="aq-hero-left">
                <button
                  type="button"
                  className="aq-icon-btn"
                  aria-label="Back to home"
                  onClick={() => router.replace("/")}
                >
                  <MaterialIcons name="arrow-back" size={20} color="#ffffff" />
                </button>
                <div style={{ minWidth: 0 }}>
                  <span className="aq-eyebrow">IDENTITY &amp; KYC</span>
                  <h1>Identity &amp; KYC Verification</h1>
                  <p className="aq-hero-sub">
                    Sign in to submit your government ID details and documents for verifier review.
                  </p>
                </div>
              </div>
            </div>
          </section>

          <div className="aq-wrap kyc-access-wrap">
            <div className="aq-state-card">
              <div className="aq-state-icon">
                <MaterialIcons name="lock-outline" size={30} color="#14213d" />
              </div>
              <h2>Sign in to submit KYC</h2>
              <p>
                Please sign in to submit your identity details and documents for review by a MalikSe verifier.
              </p>
              <div className="aq-state-actions">
                <button
                  type="button"
                  className="aq-open-btn"
                  onClick={() => router.replace("/login")}
                >
                  <span>Go to sign in</span>
                  <MaterialIcons name="arrow-forward" size={16} color="#ffffff" />
                </button>
              </div>
            </div>
          </div>
        </main>
        <WebFooter />
      </div>
    );
  }

  if (user.role === "malikse") {
    return (
      <div className="aq-page kyc-page">
        <AppHeader showBack={false} showNavLinks showPostPropertyBtn />
        <main className="aq-page-body">
          <section className="aq-hero">
            <div className="aq-hero-ring" aria-hidden="true" />
            <div className="aq-hero-in">
              <div className="aq-hero-left">
                <button
                  type="button"
                  className="aq-icon-btn"
                  aria-label="Back to dashboard"
                  onClick={() => router.replace("/dashboard")}
                >
                  <MaterialIcons name="arrow-back" size={20} color="#ffffff" />
                </button>
                <div style={{ minWidth: 0 }}>
                  <span className="aq-eyebrow">MALIKSE TEAM</span>
                  <h1>Identity &amp; KYC Verification</h1>
                  <p className="aq-hero-sub">
                    The official MalikSe team account is exempt from personal KYC verification.
                  </p>
                </div>
              </div>
            </div>
          </section>
          <div className="aq-wrap kyc-access-wrap">
            <div className="aq-state-card">
              <div className="aq-state-icon">
                <MaterialIcons name="verified-user" size={30} color="#0b8a3e" />
              </div>
              <h2>Personal KYC not required</h2>
              <p>
                Your official MalikSe team account can publish and manage listings directly without submitting personal KYC documents.
              </p>
              <div className="aq-state-actions">
                <button type="button" className="aq-open-btn" onClick={() => router.replace("/dashboard")}>
                  <span>Go to dashboard</span>
                  <MaterialIcons name="arrow-forward" size={16} color="#ffffff" />
                </button>
              </div>
            </div>
          </div>
        </main>
        <WebFooter />
      </div>
    );
  }

  const submittedDetails = kycData?.kycDetails;
  const submittedDocCount = Array.isArray(kycData?.kycDocuments) ? kycData.kycDocuments.length : 0;

  // Overlapping summary tile values (all real data from state/API)
  const statusTileValue = loading
    ? "—"
    : isVerified
      ? "Verified"
      : isPending
        ? kycData?.isClaimedByVerifier
          ? "In review"
          : "Pending"
        : kycData?.kycStatus === "rejected"
          ? "Declined"
          : kycData?.kycStatus === "correction_required"
            ? "Needs fix"
            : "Not started";

  const statusTileSub = loading
    ? "Checking status"
    : isVerified
      ? "Listings & offers unlocked"
      : isPending
        ? kycData?.isClaimedByVerifier
          ? "Verifier reviewing record"
          : "Queued for verifier"
        : isCorrection
          ? "Review verifier note below"
          : "Submit details & ID";

  const idTileValue =
    (isVerified || isPending) && submittedDetails?.documentType
      ? kycDocumentLabel(submittedDetails.documentType)
      : activeDocOption.label;

  const idTileSub =
    (isVerified || isPending) && submittedDetails?.documentNumberMasked
      ? submittedDetails.documentNumberMasked
      : isVerified || isPending
        ? "Submitted ID document"
        : "Selected ID type";

  const filesTileValue =
    isVerified || isPending
      ? `${submittedDocCount}`
      : `${files.length} / ${maxFiles}`;

  const filesTileSub =
    isVerified || isPending
      ? submittedDocCount === 1
        ? "Document on file"
        : "Documents on file"
      : `Max ${maxFileSizeMb} MB per file`;

  const dateTileLabel = isVerified
    ? "Verified On"
    : isPending
      ? "Submitted On"
      : "Review Mode";
  const dateTileValue =
    isVerified && kycData?.identityReview?.reviewedAt
      ? formatDate(kycData.identityReview.reviewedAt)
      : isPending && kycData?.kycSubmittedAt
        ? formatDate(kycData.kycSubmittedAt)
        : "Human review";
  const dateTileSub = isVerified
    ? "Approved by verifier"
    : isPending
      ? "Awaiting verifier decision"
      : "No auto-approval";

  return (
    <div className="aq-page kyc-page">
      <AppHeader showBack={false} showNavLinks showPostPropertyBtn />

      <main className="aq-page-body">
        {/* Single dark navy hero banner matching Advisor Queue */}
        <section className="aq-hero">
          <div className="aq-hero-ring" aria-hidden="true" />
          <div className="aq-hero-in">
            <div className="aq-hero-left">
              <button
                type="button"
                className="aq-icon-btn"
                aria-label="Back to dashboard"
                onClick={() => router.push("/dashboard")}
              >
                <MaterialIcons name="arrow-back" size={20} color="#ffffff" />
              </button>
              <div style={{ minWidth: 0 }}>
                <span className="aq-eyebrow">
                  {user.role === "agent" ? "AGENT IDENTITY & KYC" : "IDENTITY & KYC"}
                </span>
                <h1>Identity &amp; KYC Verification</h1>
                <p className="aq-hero-sub">
                  {user.role === "agent"
                    ? "Submit your government ID details for review by a MalikSe verifier (never shared with Advisors). Once approved, your listings publish directly."
                    : "Submit your government ID details and supporting document for review by a MalikSe verifier before posting listings or making property offers."}
                </p>
              </div>
            </div>

            <button
              type="button"
              className="aq-icon-btn is-refresh"
              aria-label="Refresh KYC status"
              title="Refresh KYC status"
              disabled={loading || refreshing || submitting}
              onClick={() => void fetchStatus(true)}
            >
              <span className={refreshing ? "aq-spin" : ""} style={{ display: "flex" }}>
                <MaterialIcons name="refresh" size={21} color="#14213d" />
              </span>
            </button>
          </div>
        </section>

        <div className="aq-wrap">
          {/* 4 clean white overlapping summary tiles (no colored bottom bars) */}
          <div className="kyc-tiles-wrap" aria-label="KYC summary">
            <div className="kyc-tiles">
              <div className="kyc-tile">
                <div className="kyc-tile-top">
                  <span className="kyc-tile-label">Status</span>
                  <span className="kyc-tile-icon" aria-hidden="true">
                    <MaterialIcons
                      name={
                        isVerified
                          ? "verified"
                          : isPending
                            ? "schedule"
                            : isCorrection
                              ? "error-outline"
                              : "assignment"
                      }
                      size={16}
                      color="#14213d"
                    />
                  </span>
                </div>
                <div className="kyc-tile-value">{statusTileValue}</div>
                <div className="kyc-tile-sub">{statusTileSub}</div>
              </div>

              <div className="kyc-tile">
                <div className="kyc-tile-top">
                  <span className="kyc-tile-label">ID Document</span>
                  <span className="kyc-tile-icon" aria-hidden="true">
                    <MaterialIcons name="badge" size={16} color="#14213d" />
                  </span>
                </div>
                <div className="kyc-tile-value">{idTileValue}</div>
                <div className="kyc-tile-sub">{idTileSub}</div>
              </div>

              <div className="kyc-tile">
                <div className="kyc-tile-top">
                  <span className="kyc-tile-label">Attachments</span>
                  <span className="kyc-tile-icon" aria-hidden="true">
                    <MaterialIcons name="attach-file" size={16} color="#14213d" />
                  </span>
                </div>
                <div className="kyc-tile-value">{filesTileValue}</div>
                <div className="kyc-tile-sub">{filesTileSub}</div>
              </div>

              <div className="kyc-tile">
                <div className="kyc-tile-top">
                  <span className="kyc-tile-label">{dateTileLabel}</span>
                  <span className="kyc-tile-icon" aria-hidden="true">
                    <MaterialIcons name="verified-user" size={16} color="#14213d" />
                  </span>
                </div>
                <div className="kyc-tile-value">{dateTileValue}</div>
                <div className="kyc-tile-sub">{dateTileSub}</div>
              </div>
            </div>
          </div>

          {/* Top-level error / success banners */}
          {(loading || isVerified || isPending) && error ? (
            <div role="alert" className="kyc-alert is-error">
              <MaterialIcons name="error-outline" size={18} color="#c0392b" style={{ flexShrink: 0, marginTop: 1 }} />
              <span className="kyc-alert-text">{error}</span>
              <button
                type="button"
                className="kyc-alert-dismiss"
                aria-label="Dismiss alert"
                onClick={() => setError("")}
              >
                <MaterialIcons name="close" size={16} color="#9e2a20" />
              </button>
            </div>
          ) : null}

          {successMsg ? (
            <div role="status" className="kyc-alert is-success">
              <MaterialIcons name="check-circle" size={18} color="#1c7c4d" style={{ flexShrink: 0, marginTop: 1 }} />
              <span className="kyc-alert-text">{successMsg}</span>
              <button
                type="button"
                className="kyc-alert-dismiss"
                aria-label="Dismiss message"
                onClick={() => setSuccessMsg("")}
              >
                <MaterialIcons name="close" size={16} color="#16653e" />
              </button>
            </div>
          ) : null}

          {/* Main 2-column content */}
          <div className="kyc-grid">
            {/* Left Column: Status / Submission Form */}
            <section aria-label="KYC submission" style={{ minWidth: 0 }}>
              {loading ? (
                <div className="kyc-card" aria-busy="true" aria-label="Loading KYC status">
                  <div className="kyc-skel-stack">
                    <div className="aq-skel kyc-skel-bar is-short" />
                    <div className="aq-skel kyc-skel-bar" />
                    <div className="aq-skel kyc-skel-bar" />
                    <div className="aq-skel kyc-skel-bar is-tall" />
                    <div className="aq-skel kyc-skel-bar" />
                  </div>
                </div>
              ) : isVerified ? (
                /* STATE 1: VERIFIED */
                <div className="kyc-card">
                  <div className="kyc-status-hero">
                    <div className="kyc-status-circle is-verified">
                      <MaterialIcons name="verified" size={38} color="#1c7c4d" />
                    </div>
                    <span className="kyc-status-pill is-verified" style={{ marginBottom: 10 }}>
                      Verified Identity
                    </span>
                    <h2 className="kyc-status-title">KYC Verified</h2>
                    <p className="kyc-status-sub">
                      Your identity record has been reviewed and verified. You can post property listings and submit offers.
                    </p>
                  </div>

                  <div className="kyc-summary-box">
                    {[
                      { label: "Legal Name", value: submittedDetails?.fullName || user.name || "Member" },
                      ...(submittedDetails?.documentType
                        ? [
                            {
                              label: "Document Checked",
                              value: `${kycDocumentLabel(submittedDetails.documentType)}${
                                submittedDetails.documentNumberMasked
                                  ? ` (${submittedDetails.documentNumberMasked})`
                                  : ""
                              }`,
                            },
                          ]
                        : []),
                      ...(submittedDetails?.dateOfBirth
                        ? [{ label: "Date of Birth", value: toDdMmYyyy(submittedDetails.dateOfBirth) }]
                        : []),
                      ...(submittedDetails?.district
                        ? [
                            {
                              label: "District / Pincode",
                              value: `${submittedDetails.district} — ${submittedDetails.pincode}`,
                            },
                          ]
                        : []),
                      ...(kycData?.identityReview?.reviewedAt
                        ? [{ label: "Verified On", value: formatDate(kycData.identityReview.reviewedAt) }]
                        : []),
                    ].map((row) => (
                      <div key={row.label} className="kyc-summary-row">
                        <span className="kyc-summary-label">{row.label}</span>
                        <span className="kyc-summary-value">{row.value}</span>
                      </div>
                    ))}
                  </div>

                  <div className="kyc-cta-row">
                    <button
                      type="button"
                      className="kyc-gold-btn"
                      onClick={() => router.push("/post")}
                    >
                      <MaterialIcons name="add" size={18} color="#14213d" />
                      <span>Post a Property</span>
                    </button>
                    <button
                      type="button"
                      className="aq-btn-outline"
                      style={{ minHeight: 48 }}
                      onClick={() => router.push("/dashboard")}
                    >
                      Go to Dashboard
                    </button>
                  </div>

                  <div className="kyc-footnote">
                    <MaterialIcons name="verified-user" size={15} color="#1c7c4d" style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>Verified after staff review of submitted KYC details and documents.</span>
                  </div>
                </div>
              ) : isPending ? (
                /* STATE 2: PENDING VERIFIER REVIEW */
                <div className="kyc-card">
                  <div className="kyc-status-hero">
                    <div className="kyc-status-circle is-pending">
                      <MaterialIcons name="schedule" size={36} color="#8a5d00" />
                    </div>
                    <span className="kyc-status-pill is-pending" style={{ marginBottom: 10 }}>
                      {kycData?.isClaimedByVerifier ? "In Verifier Review" : "Pending Review"}
                    </span>
                    <h2 className="kyc-status-title">
                      {kycData?.isClaimedByVerifier
                        ? "Verifier Checking Your Record"
                        : "Waiting for Verifier Review"}
                    </h2>
                    <p className="kyc-status-sub">
                      Your KYC details and documents have been routed to our verification team. You will be unlocked automatically once the verifier records their decision.
                    </p>
                  </div>

                  {submittedDetails ? (
                    <div className="kyc-summary-box">
                      {[
                        { label: "Full Name", value: submittedDetails.fullName },
                        {
                          label: "Document Type",
                          value: `${kycDocumentLabel(submittedDetails.documentType)}${
                            submittedDetails.documentNumberMasked
                              ? ` · ${submittedDetails.documentNumberMasked}`
                              : ""
                          }`,
                        },
                        { label: "Date of Birth", value: toDdMmYyyy(submittedDetails.dateOfBirth) },
                        ...(submittedDetails.fatherOrSpouseName
                          ? [{ label: "Father / Spouse", value: submittedDetails.fatherOrSpouseName }]
                          : []),
                        {
                          label: "District / Pincode",
                          value: `${submittedDetails.district} — ${submittedDetails.pincode}`,
                        },
                        ...(submittedDetails.address
                          ? [{ label: "Residential Address", value: submittedDetails.address }]
                          : []),
                        ...(submittedDocCount > 0
                          ? [{ label: "Attached Documents", value: `${submittedDocCount} file(s)` }]
                          : []),
                        { label: "Submitted", value: formatDate(kycData?.kycSubmittedAt) },
                      ].map((row) => (
                        <div key={row.label} className="kyc-summary-row">
                          <span className="kyc-summary-label">{row.label}</span>
                          <span className="kyc-summary-value">{row.value}</span>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  <div className="kyc-cta-row">
                    <button
                      type="button"
                      className="aq-open-btn"
                      style={{ minHeight: 48 }}
                      disabled={refreshing}
                      onClick={() => void fetchStatus(true)}
                    >
                      <span className={refreshing ? "aq-spin" : ""} style={{ display: "flex" }}>
                        <MaterialIcons name="refresh" size={18} color="#ffffff" />
                      </span>
                      <span>Refresh Status</span>
                    </button>
                    <button
                      type="button"
                      className="aq-btn-outline"
                      style={{ minHeight: 48 }}
                      onClick={() => router.push("/dashboard")}
                    >
                      Dashboard
                    </button>
                  </div>

                  <div className="kyc-footnote">
                    <MaterialIcons name="hourglass-top" size={15} color="#8a5d00" style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>Submissions cannot be auto-approved; verifier review is required.</span>
                  </div>
                </div>
              ) : (
                /* STATE 3: STRUCTURED FORM + UPLOAD */
                <div className="kyc-card">
                  {isCorrection && kycData?.identityReview?.notes ? (
                    <div
                      className={`kyc-notes-box${
                        kycData?.kycStatus === "rejected" ? " is-rejected" : ""
                      }`}
                    >
                      <MaterialIcons
                        name="error-outline"
                        size={20}
                        color={kycData?.kycStatus === "rejected" ? "#c0392b" : "#b45309"}
                        style={{ flexShrink: 0, marginTop: 1 }}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p className="kyc-notes-title">
                          {kycData?.kycStatus === "rejected"
                            ? "Submission declined by verifier"
                            : "Correction requested by verifier"}
                        </p>
                        <p className="kyc-notes-text">
                          <strong>
                            {kycData?.kycStatus === "rejected" ? "Rejection Note: " : "Correction Note: "}
                          </strong>
                          {kycData.identityReview.notes}
                        </p>
                        {kycData?.kycStatus === "correction_required" && kycData?.kycDetails ? (
                          <button
                            type="button"
                            className="kyc-prefill-btn"
                            onClick={() => {
                              const prev = kycData.kycDetails;
                              clearFormError();
                              setFullName(prev.fullName || "");
                              if (prev.documentType) setDocumentType(prev.documentType);
                              setDocumentNumber("");
                              setDateOfBirth(toDdMmYyyy(prev.dateOfBirth) || "");
                              setFatherOrSpouseName(prev.fatherOrSpouseName || "");
                              setDistrict(prev.district || "");
                              setPincode(prev.pincode || "");
                              setAddress(prev.address || "");
                            }}
                          >
                            Fill from previous submission
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ) : null}

                  <div className="kyc-card-head">
                    <div className="kyc-card-head-left">
                      <div className="kyc-icon-tile" aria-hidden="true">
                        <MaterialIcons name="badge" size={22} color="#14213d" />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <h2 className="kyc-card-title">Applicant KYC Details</h2>
                        <p className="kyc-card-sub">Fill details matching your ID document</p>
                      </div>
                    </div>

                    {kycData?.kycStatus && kycData.kycStatus !== "not_submitted" ? (
                      <span
                        className={`kyc-status-pill ${
                          kycData.kycStatus === "rejected" ? "is-rejected" : "is-correction"
                        }`}
                      >
                        {kycData.kycStatus === "rejected" ? "Rejected" : "Correction Required"}
                      </span>
                    ) : null}
                  </div>

                  <div className="kyc-form">
                    <div className="kyc-field">
                      <label htmlFor="kyc-full-name" className="kyc-label">
                        Full Legal Name (as on ID)<span className="kyc-req">*</span>
                      </label>
                      <input
                        id="kyc-full-name"
                        type="text"
                        className="kyc-input"
                        autoComplete="name"
                        value={fullName}
                        onChange={(e) => {
                          clearFormError();
                          setFullName(e.target.value);
                        }}
                        placeholder="Enter full name exactly as on ID"
                      />
                    </div>

                    <div className="kyc-field">
                      <span id="kyc-doc-type-label" className="kyc-label">
                        Government ID Type<span className="kyc-req">*</span>
                      </span>
                      <div
                        className="kyc-doc-chips"
                        role="radiogroup"
                        aria-labelledby="kyc-doc-type-label"
                      >
                        {KYC_DOCUMENT_OPTIONS.map((opt) => {
                          const active = documentType === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              className={`kyc-doc-chip${active ? " is-active" : ""}`}
                              onClick={() => {
                                clearFormError();
                                setDocumentType(opt.id);
                                setDocumentNumber("");
                              }}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="kyc-field-row">
                      <div className="kyc-field">
                        <label htmlFor="kyc-doc-number" className="kyc-label">
                          {activeDocOption.label} Number<span className="kyc-req">*</span>
                        </label>
                        <input
                          id="kyc-doc-number"
                          type="text"
                          className="kyc-input"
                          inputMode={activeDocOption.numericOnly ? "numeric" : "text"}
                          autoCapitalize={activeDocOption.numericOnly ? "none" : "characters"}
                          value={documentNumber}
                          onChange={(e) => {
                            clearFormError();
                            setDocumentNumber(formatKycDocumentNumber(documentType, e.target.value));
                          }}
                          placeholder={activeDocOption.placeholder}
                          maxLength={activeDocOption.maxInputLength}
                        />
                        <span className="kyc-hint">{activeDocOption.hint}</span>
                      </div>

                      <div className="kyc-field">
                        <label htmlFor="kyc-dob" className="kyc-label">
                          Date of Birth (DD-MM-YYYY)<span className="kyc-req">*</span>
                        </label>
                        <input
                          id="kyc-dob"
                          type="text"
                          className="kyc-input"
                          inputMode="numeric"
                          value={dateOfBirth}
                          onChange={(e) => {
                            clearFormError();
                            setDateOfBirth(formatKycDobInput(e.target.value, dateOfBirth));
                          }}
                          placeholder="DD-MM-YYYY"
                          maxLength={10}
                        />
                        <span className="kyc-hint">Format: DD-MM-YYYY (auto-formatted)</span>
                      </div>
                    </div>

                    <div className="kyc-field">
                      <label htmlFor="kyc-father-spouse" className="kyc-label">
                        Father / Spouse Name
                      </label>
                      <input
                        id="kyc-father-spouse"
                        type="text"
                        className="kyc-input"
                        value={fatherOrSpouseName}
                        onChange={(e) => {
                          clearFormError();
                          setFatherOrSpouseName(e.target.value);
                        }}
                        placeholder="Optional if printed on ID"
                      />
                    </div>

                    <div className="kyc-field-row is-equal">
                      <div className="kyc-field">
                        <label htmlFor="kyc-district" className="kyc-label">
                          District<span className="kyc-req">*</span>
                        </label>
                        <input
                          id="kyc-district"
                          type="text"
                          className="kyc-input"
                          value={district}
                          onChange={(e) => {
                            clearFormError();
                            setDistrict(e.target.value);
                          }}
                          placeholder="e.g. Patna"
                        />
                      </div>

                      <div className="kyc-field">
                        <label htmlFor="kyc-pincode" className="kyc-label">
                          Pincode<span className="kyc-req">*</span>
                        </label>
                        <input
                          id="kyc-pincode"
                          type="text"
                          className="kyc-input"
                          inputMode="numeric"
                          value={pincode}
                          onChange={(e) => {
                            clearFormError();
                            setPincode(e.target.value.replace(/\D/g, "").slice(0, 6));
                          }}
                          placeholder="6-digit pincode"
                          maxLength={6}
                        />
                      </div>
                    </div>

                    <div className="kyc-field">
                      <label htmlFor="kyc-address" className="kyc-label">
                        Residential Address<span className="kyc-req">*</span>
                      </label>
                      <textarea
                        id="kyc-address"
                        className="kyc-textarea"
                        rows={3}
                        value={address}
                        onChange={(e) => {
                          clearFormError();
                          setAddress(e.target.value);
                        }}
                        placeholder="House no., street/locality, village/town"
                      />
                    </div>

                    {/* Upload Zone */}
                    <div className="kyc-field">
                      <span className="kyc-label">
                        Upload {activeDocOption.label} Image or PDF<span className="kyc-req">*</span>
                      </span>

                      <div className="kyc-spec-bar">
                        <MaterialIcons name="info-outline" size={17} color="#8a5d00" style={{ flexShrink: 0, marginTop: 1 }} />
                        <div>
                          <strong>Accepted files: JPG, PNG, WebP, or PDF</strong>
                          <span>
                            Max size: {maxFileSizeMb} MB per file · Up to {maxFiles} files
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        className={`kyc-dropzone${isDragging ? " is-dragging" : ""}`}
                        onClick={handlePickFiles}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setIsDragging(true);
                        }}
                        onDragLeave={() => setIsDragging(false)}
                        onDrop={handleDrop}
                      >
                        <span className="kyc-icon-tile" aria-hidden="true">
                          <MaterialIcons name="cloud-upload" size={22} color="#14213d" />
                        </span>
                        <span className="kyc-dropzone-title">
                          {files.length > 0
                            ? files.length < maxFiles
                              ? `Add another document page (${files.length}/${maxFiles})`
                              : `Maximum ${maxFiles} files attached`
                            : "Select or drag & drop ID document"}
                        </span>
                        <span className="kyc-dropzone-sub">
                          Make sure all details and corners are clearly visible
                        </span>
                      </button>

                      {files.length > 0 ? (
                        <div className="kyc-files-list">
                          {files.map((file, idx) => {
                            const kind = kycFileKindLabel(file);
                            const isPdf = kind === "PDF";
                            const sizeLabel = formatKycFileSize(file.size);
                            return (
                              <div key={file.uri + idx} className="kyc-file-row">
                                {isPdf ? (
                                  <div className="kyc-file-pdf" aria-hidden="true">
                                    <MaterialIcons name="picture-as-pdf" size={20} color="#c0392b" />
                                  </div>
                                ) : (
                                  <img
                                    src={file.uri}
                                    alt={file.name}
                                    className="kyc-file-thumb"
                                  />
                                )}
                                <div className="kyc-file-info">
                                  <div className="kyc-file-name">{file.name}</div>
                                  <div className="kyc-file-meta">
                                    {sizeLabel ? `${kind} · ${sizeLabel}` : kind}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  className="kyc-file-remove"
                                  aria-label={`Remove ${file.name}`}
                                  onClick={() => removeFile(idx)}
                                >
                                  <MaterialIcons name="delete-outline" size={20} color="#c0392b" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      ) : null}
                    </div>

                    {/* Declaration */}
                    <label className="kyc-declaration">
                      <input
                        type="checkbox"
                        checked={declarationAccepted}
                        onChange={(e) => {
                          clearFormError();
                          setDeclarationAccepted(e.target.checked);
                        }}
                      />
                      <span>
                        I confirm that the personal details and attached document belong to me and consent to verification review by a MalikSe verifier.
                      </span>
                    </label>

                    {error ? (
                      <div role="alert" className="kyc-inline-alert">
                        <MaterialIcons name="error-outline" size={17} color="#c0392b" style={{ flexShrink: 0, marginTop: 1 }} />
                        <span className="kyc-alert-text">{error}</span>
                        <button
                          type="button"
                          className="kyc-alert-dismiss"
                          aria-label="Dismiss alert"
                          onClick={() => setError("")}
                        >
                          <MaterialIcons name="close" size={15} color="#9e2a20" />
                        </button>
                      </div>
                    ) : null}

                    {/* Submit */}
                    <button
                      type="button"
                      className="kyc-gold-btn is-full"
                      disabled={submitting}
                      onClick={handleSubmitKyc}
                    >
                      {submitting ? (
                        <>
                          <span className="kyc-spinner" aria-hidden="true" />
                          <span>Submitting for Verifier Review…</span>
                        </>
                      ) : (
                        <>
                          <MaterialIcons name="verified-user" size={19} color="#14213d" />
                          <span>Submit KYC to Verifier</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="kyc-footnote">
                    <MaterialIcons name="lock" size={15} color="#1c7c4d" style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>
                      Sent over HTTPS/TLS directly to authorized MalikSe verifiers. Never auto-approved.
                    </span>
                  </div>
                </div>
              )}
            </section>

            {/* Right Column: Review Process & Checklist */}
            <aside aria-label="How verification works" className="kyc-card kyc-side-card">
              <div className="kyc-card-head">
                <div className="kyc-card-head-left">
                  <div className="kyc-icon-tile is-green" aria-hidden="true">
                    <MaterialIcons name="security" size={22} color="#1c7c4d" />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <h2 className="kyc-card-title">How Verification Works</h2>
                    <p className="kyc-card-sub">Human verifier inspection &amp; data protection</p>
                  </div>
                </div>
              </div>

              <div className="kyc-steps">
                {[
                  {
                    badge: "1",
                    title: "Submit Details & ID",
                    body: "Enter your legal name, ID reference, address, and upload a legible JPG, PNG, or PDF scan.",
                  },
                  {
                    badge: "2",
                    title: "Verifier Cross-Check",
                    body: "A MalikSe verifier claims your record and checks your entered details against your uploaded ID.",
                  },
                  {
                    badge: "3",
                    title: "Approval or Feedback",
                    body: "Once approved, seller posting and direct offers unlock. If blurry or mismatched, you receive exact notes to resubmit.",
                  },
                  {
                    badge: "shield",
                    title: "Strict Data Privacy",
                    body: "Documents are never shared with brokers or ad networks, and are removed upon account deletion (/delete-account).",
                  },
                ].map((step) => (
                  <div key={step.title} className="kyc-step-row">
                    <span className="kyc-step-dot" aria-hidden="true">
                      {step.badge === "shield" ? (
                        <MaterialIcons name="check-circle" size={16} color="#1c7c4d" />
                      ) : (
                        step.badge
                      )}
                    </span>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="kyc-step-title">{step.title}</div>
                      <div className="kyc-step-body">{step.body}</div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="kyc-checklist-box">
                <h3 className="kyc-checklist-title">Submission Checklist</h3>
                <ul className="kyc-checklist-list">
                  {[
                    "Ensure all 4 corners of the document are visible with clear text.",
                    "Legal name, DOB, and ID reference must match the attached ID.",
                    "Upload front & back sides if using Aadhaar Card or Voter ID.",
                  ].map((line) => (
                    <li key={line} className="kyc-checklist-item">
                      <MaterialIcons name="check" size={16} color="#8a5d00" style={{ flexShrink: 0, marginTop: 2 }} />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="kyc-footnote">
                <MaterialIcons name="verified" size={15} color="#1c7c4d" style={{ flexShrink: 0, marginTop: 2 }} />
                <span>
                  Private platform screening. Verify official land records at{" "}
                  <a
                    href="https://land.bihar.gov.in/landbihar/Default.aspx"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    land.bihar.gov.in/landbihar/Default.aspx
                  </a>
                  .
                </span>
              </div>
            </aside>
          </div>

          <div className="kyc-disclaimer-wrap">
            <GovernmentDisclaimerCard compact />
          </div>
        </div>
      </main>

      <WebFooter />
    </div>
  );
}
