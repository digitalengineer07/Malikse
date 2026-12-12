import * as DocumentPicker from "@/web/files";
import { MaterialIcons } from "@/web/icons";
import { useRouter } from "@/web/navigation";
import { useCallback, useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import AppHeader from "../components/AppHeader";
import GovernmentDisclaimerCard from "../components/GovernmentDisclaimerCard";
import WebFooter from "../components/WebFooter";
import { FONT_BODY, FONT_DISPLAY, premiumStyles } from "../constants/typography";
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

const C = {
  bg: "#F7F4EC",
  bgSoft: "#FCF9F1",
  navy: "#14263E",
  gold: "#FCC61C",
  goldBg: "#FFF4CC",
  goldBorder: "rgba(232, 174, 0, 0.35)",
  white: "#FFFFFF",
  border: "rgba(20, 38, 62, 0.09)",
  muted: "rgba(20, 38, 62, 0.65)",
  green: "#0B8A3E",
  greenBg: "#EBF9F1",
  amber: "#B45309",
  amberBg: "#FEF3C7",
  danger: "#B91C1C",
  dangerBg: "#FEF2F2",
};

export default function KycRoute() {
  const role = useAuthStore(state => state.user?.role);
  return role === "verifier" ? <Navigate to="/verifier/dashboard#account-settings" replace /> : <KycScreen />;
}

function KycScreen() {
  const router = useRouter();
  const { user, authState } = useAuthStore();
  const { width } = useWindowDimensions();
  const isMobile = width < 640;
  const isTablet = width >= 640 && width < 1024;
  const isWide = width >= 992;

  const [kycData, setKycData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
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
  const fetchStatus = useCallback(async () => {
    if (!userId) return;
    try {
      setLoading(true);
      setError("");
      const data = await kycService.getMyKyc();
      setKycData(data);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || "Failed to load verification status");
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    resetFormFields();
    setKycData(null);
    setSuccessMsg("");
    if (authState === "AUTHENTICATED" && userId) {
      void fetchStatus();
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

  const handleDrop = async (e: any) => {
    if (Platform.OS !== "web") return;
    e.preventDefault?.();
    e.stopPropagation?.();
    setIsDragging(false);
    setError("");
    setSuccessMsg("");

    try {
      const droppedFiles: File[] = Array.from(e?.dataTransfer?.files || []);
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
        if (Platform.OS === "web") {
          form.append("files", prepared.file, prepared.name);
        } else {
          form.append("files", prepared.file as any);
        }
      }

      await kycService.submitMyKyc(form);
      resetFormFields();
      setSuccessMsg("KYC details and documents submitted. A verifier will review your record shortly.");
      await fetchStatus();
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

  if (authState !== "AUTHENTICATED" || !user) {
    return (
      <View style={styles.screen}>
        <AppHeader showBack={false} />
        <View style={styles.accessWrap}>
          <View style={styles.accessPanel}>
            <View style={styles.goldIconTile}>
              <MaterialIcons name="lock" size={24} color={C.navy} />
            </View>
            <Text style={styles.accessTitle}>Sign in to submit KYC</Text>
            <Text style={styles.accessSubtitle}>
              Please sign in to submit your identity details and documents for verifier review.
            </Text>
            <TouchableOpacity
              style={styles.navyBtn}
              onPress={() => router.replace("/login")}
              activeOpacity={0.85}
            >
              <Text style={styles.navyBtnText}>Go to sign in</Text>
              <MaterialIcons name="arrow-forward" size={16} color={C.white} />
            </TouchableOpacity>
          </View>
        </View>
        <WebFooter />
      </View>
    );
  }

  const submittedDetails = kycData?.kycDetails;

  return (
    <View style={styles.screen}>
      <AppHeader showBack={false} showNavLinks={true} showPostPropertyBtn={true} />

      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        {/* Deep Navy Hero Header matching MalikSe Theme */}
        <View
          style={[
            styles.heroBand,
            {
              paddingTop: isMobile ? 20 : 28,
              paddingBottom: isMobile ? 28 : 38,
            },
          ]}
        >
          <View
            style={[
              styles.container,
              { paddingHorizontal: isMobile ? 16 : isTablet ? 20 : 28 },
            ]}
          >
            <TouchableOpacity
              style={styles.backPill}
              onPress={() => router.push("/dashboard")}
              activeOpacity={0.75}
            >
              <MaterialIcons name="arrow-back" size={15} color={C.white} />
              <Text style={styles.backPillText}>Dashboard</Text>
            </TouchableOpacity>

            <Text accessibilityRole="header" style={[styles.heroTitle, isMobile && { fontSize: 26, lineHeight: 32 }]}>
              Identity & KYC Verification
            </Text>
            <Text style={styles.heroSubtitle}>
              Submit your government ID details and supporting document for review by a MalikSe verifier before posting listings or making property offers.
            </Text>
          </View>
        </View>

        <View
          style={[
            styles.container,
            {
              paddingHorizontal: isMobile ? 16 : isTablet ? 20 : 28,
              paddingVertical: isMobile ? 20 : 28,
            },
          ]}
        >
          {(loading || isVerified || isPending) && error ? (
            <View accessibilityRole="alert" style={styles.errorAlert}>
              <MaterialIcons name="error-outline" size={18} color={C.danger} />
              <Text style={styles.errorAlertText}>{error}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Dismiss alert"
                onPress={() => setError("")}
                style={{ padding: 2 }}
              >
                <MaterialIcons name="close" size={16} color={C.danger} />
              </Pressable>
            </View>
          ) : null}

          {successMsg ? (
            <View style={styles.successAlert}>
              <MaterialIcons name="check-circle" size={18} color={C.green} />
              <Text style={styles.successAlertText}>{successMsg}</Text>
            </View>
          ) : null}

          <View style={[styles.contentGrid, isWide && styles.contentGridRow]}>
            {/* Left Column: Status / Submission Form */}
            <View style={[styles.columnWrapper, isWide && styles.columnWrapperWide]}>
              {loading ? (
                <View style={[styles.card, styles.loadingCard]}>
                  <ActivityIndicator size="large" color={C.navy} />
                  <Text style={styles.loadingText}>Loading KYC status…</Text>
                </View>
              ) : isVerified ? (
                /* STATE 1: VERIFIED */
                <View style={styles.card}>
                  <View>
                    <View style={styles.statusHero}>
                      <View style={[styles.statusBadgeCircle, { backgroundColor: C.greenBg, borderColor: "rgba(11,138,62,0.25)" }]}>
                        <MaterialIcons name="verified" size={38} color={C.green} />
                      </View>
                      <Text style={styles.statusMainTitle}>KYC Verified</Text>
                      <Text style={styles.statusMainSubtitle}>
                        Your identity record has been reviewed and verified. You can post property listings and submit offers.
                      </Text>
                    </View>

                    <View style={styles.summaryBox}>
                      {[
                        { label: "Legal Name", value: submittedDetails?.fullName || user.name || "Member" },
                        ...(submittedDetails?.documentType
                          ? [
                            {
                              label: "Document Checked",
                              value: `${kycDocumentLabel(submittedDetails.documentType)}${submittedDetails.documentNumberMasked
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
                        <View key={row.label} style={styles.summaryRow}>
                          <Text style={styles.summaryLabel}>{row.label}</Text>
                          <Text style={styles.summaryValue}>{row.value}</Text>
                        </View>
                      ))}
                    </View>

                    <View style={[styles.ctaRow, isMobile && { flexDirection: "column" }]}>
                      <TouchableOpacity
                        style={[styles.goldBtn, !isMobile && { flex: 1 }]}
                        onPress={() => router.push("/post")}
                        activeOpacity={0.85}
                      >
                        <MaterialIcons name="add" size={18} color={C.navy} />
                        <Text style={styles.goldBtnText}>Post a Property</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.outlineBtn, !isMobile && { flex: 1 }]}
                        onPress={() => router.push("/dashboard")}
                        activeOpacity={0.85}
                      >
                        <Text style={styles.outlineBtnText}>Go to Dashboard</Text>
                      </TouchableOpacity>
                    </View>
                  </View>

                  <View style={styles.securityFootnote}>
                    <MaterialIcons name="verified-user" size={14} color={C.green} />
                    <Text style={styles.securityFootnoteText}>
                      Verified after staff review of submitted KYC details and documents.
                    </Text>
                  </View>
                </View>
              ) : isPending ? (
                /* STATE 2: PENDING VERIFIER REVIEW */
                <View style={styles.card}>
                  <View>
                    <View style={styles.statusHero}>
                      <View style={[styles.statusBadgeCircle, { backgroundColor: C.amberBg, borderColor: "rgba(180,83,9,0.28)" }]}>
                        <MaterialIcons name="schedule" size={36} color={C.amber} />
                      </View>
                      <Text style={styles.statusMainTitle}>
                        {kycData?.isClaimedByVerifier ? "Verifier Checking Your Record" : "Waiting for Verifier Review"}
                      </Text>
                      <Text style={styles.statusMainSubtitle}>
                        Your KYC details and documents have been routed to our verification team. You will be unlocked automatically once the verifier records their decision.
                      </Text>
                    </View>

                    {submittedDetails ? (
                      <View style={styles.summaryBox}>
                        {[
                          { label: "Full Name", value: submittedDetails.fullName },
                          {
                            label: "Document Type",
                            value: `${kycDocumentLabel(submittedDetails.documentType)}${submittedDetails.documentNumberMasked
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
                          ...(Array.isArray(kycData?.kycDocuments) && kycData.kycDocuments.length > 0
                            ? [{ label: "Attached Documents", value: `${kycData.kycDocuments.length} file(s)` }]
                            : []),
                          { label: "Submitted", value: formatDate(kycData?.kycSubmittedAt) },
                        ].map((row) => (
                          <View key={row.label} style={styles.summaryRow}>
                            <Text style={styles.summaryLabel}>{row.label}</Text>
                            <Text style={styles.summaryValue}>{row.value}</Text>
                          </View>
                        ))}
                      </View>
                    ) : null}

                    <View style={[styles.ctaRow, isMobile && { flexDirection: "column" }]}>
                      <TouchableOpacity
                        style={[styles.navyBtn, !isMobile && { flex: 1 }]}
                        onPress={fetchStatus}
                        activeOpacity={0.85}
                      >
                        <MaterialIcons name="refresh" size={16} color={C.white} />
                        <Text style={styles.navyBtnText}>Refresh Status</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.outlineBtn, !isMobile && { flex: 1 }]}
                        onPress={() => router.push("/dashboard")}
                        activeOpacity={0.85}
                      >
                        <Text style={styles.outlineBtnText}>Dashboard</Text>
                      </TouchableOpacity>
                    </View>
                  </View>

                  <View style={styles.securityFootnote}>
                    <MaterialIcons name="hourglass-top" size={14} color={C.amber} />
                    <Text style={styles.securityFootnoteText}>
                      Submissions cannot be auto-approved; verifier review is required.
                    </Text>
                  </View>
                </View>
              ) : (
                /* STATE 3: STRUCTURED FORM + UPLOAD */
                <View style={styles.card}>
                  <View>
                    {isCorrection && kycData?.identityReview?.notes ? (
                      <View style={styles.notesBox}>
                        <MaterialIcons name="error-outline" size={18} color={C.amber} />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.notesTitle}>
                            {kycData?.kycStatus === "rejected"
                              ? "Submission declined by verifier"
                              : "Correction requested by verifier"}
                          </Text>
                          <Text style={styles.notesText}>
                            <Text style={{ fontWeight: "700" }}>
                              {kycData?.kycStatus === "rejected" ? "Rejection Note: " : "Correction Note: "}
                            </Text>
                            {kycData.identityReview.notes}
                          </Text>
                          {kycData?.kycStatus === "correction_required" && kycData?.kycDetails ? (
                            <Pressable
                              onPress={() => {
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
                              style={{ marginTop: 6, alignSelf: "flex-start" }}
                            >
                              <Text style={{ fontSize: 12, fontWeight: "700", color: C.navy, textDecorationLine: "underline" }}>
                                Fill from previous submission
                              </Text>
                            </Pressable>
                          ) : null}
                        </View>
                      </View>
                    ) : null}

                    <View style={styles.cardHeaderRow}>
                      <View style={styles.headerLeft}>
                        <View style={styles.goldIconTile}>
                          <MaterialIcons name="badge" size={22} color={C.navy} />
                        </View>
                        <View>
                          <Text style={styles.cardHeaderTitle}>Applicant KYC Details</Text>
                          <Text style={styles.cardHeaderSub}>Fill details matching your ID document</Text>
                        </View>
                      </View>
                      {kycData?.kycStatus && kycData.kycStatus !== "not_submitted" ? (
                        <View
                          style={[
                            styles.statusCornerTag,
                            kycData.kycStatus === "rejected" && styles.statusCornerTagDanger,
                          ]}
                        >
                          <Text
                            style={[
                              styles.statusCornerTagText,
                              kycData.kycStatus === "rejected" && { color: C.danger },
                            ]}
                          >
                            {kycData.kycStatus === "rejected" ? "Rejected" : "Correction Required"}
                          </Text>
                        </View>
                      ) : null}
                    </View>

                    {/* Structured Form Fields */}
                    <View style={styles.formGroup}>
                      <Text style={styles.fieldLabel}>Full Legal Name (as on ID) *</Text>
                      <TextInput
                        style={styles.textInput}
                        value={fullName}
                        onChangeText={(value) => {
                          clearFormError();
                          setFullName(value);
                        }}
                        placeholder="Enter full name exactly as on ID"
                        placeholderTextColor="rgba(20,38,62,0.4)"
                      />
                    </View>

                    <View style={styles.formGroup}>
                      <Text style={styles.fieldLabel}>Government ID Type *</Text>
                      <View style={styles.docTypeChips}>
                        {KYC_DOCUMENT_OPTIONS.map((opt) => {
                          const active = documentType === opt.id;
                          return (
                            <Pressable
                              key={opt.id}
                              onPress={() => {
                                clearFormError();
                                setDocumentType(opt.id);
                                setDocumentNumber("");
                              }}
                              style={[styles.docTypeChip, active && styles.docTypeChipActive]}
                            >
                              <Text
                                style={[
                                  styles.docTypeChipText,
                                  active && styles.docTypeChipTextActive,
                                ]}
                              >
                                {opt.label}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>

                    <View style={[styles.twoColRow, isMobile && { flexDirection: "column" }]}>
                      <View style={[styles.formGroup, !isMobile && { flex: 1.25 }]}>
                        <Text style={styles.fieldLabel}>{activeDocOption.label} Number *</Text>
                        <TextInput
                          style={styles.textInput}
                          value={documentNumber}
                          onChangeText={(text) => {
                            clearFormError();
                            setDocumentNumber(formatKycDocumentNumber(documentType, text));
                          }}
                          placeholder={activeDocOption.placeholder}
                          placeholderTextColor="rgba(20,38,62,0.4)"
                          autoCapitalize={activeDocOption.numericOnly ? "none" : "characters"}
                          maxLength={activeDocOption.maxInputLength}
                        />
                        <Text style={styles.fieldHint}>{activeDocOption.hint}</Text>
                      </View>

                      <View style={[styles.formGroup, !isMobile && { flex: 0.75 }]}>
                        <Text style={styles.fieldLabel}>Date of Birth (DD-MM-YYYY) *</Text>
                        <TextInput
                          style={styles.textInput}
                          value={dateOfBirth}
                          onChangeText={(text) => {
                            clearFormError();
                            setDateOfBirth(formatKycDobInput(text, dateOfBirth));
                          }}
                          placeholder="DD-MM-YYYY"
                          placeholderTextColor="rgba(20,38,62,0.4)"
                          maxLength={10}
                        />
                        <Text style={styles.fieldHint}>Format: DD-MM-YYYY (auto-formatted)</Text>
                      </View>
                    </View>

                    <View style={styles.formGroup}>
                      <Text style={styles.fieldLabel}>Father / Spouse Name</Text>
                      <TextInput
                        style={styles.textInput}
                        value={fatherOrSpouseName}
                        onChangeText={(value) => {
                          clearFormError();
                          setFatherOrSpouseName(value);
                        }}
                        placeholder="Optional if printed on ID"
                        placeholderTextColor="rgba(20,38,62,0.4)"
                      />
                    </View>

                    <View style={[styles.twoColRow, isMobile && { flexDirection: "column" }]}>
                      <View style={[styles.formGroup, !isMobile && { flex: 1 }]}>
                        <Text style={styles.fieldLabel}>District *</Text>
                        <TextInput
                          style={styles.textInput}
                          value={district}
                          onChangeText={(value) => {
                            clearFormError();
                            setDistrict(value);
                          }}
                          placeholder="e.g. Patna"
                          placeholderTextColor="rgba(20,38,62,0.4)"
                        />
                      </View>

                      <View style={[styles.formGroup, !isMobile && { flex: 0.8 }]}>
                        <Text style={styles.fieldLabel}>Pincode *</Text>
                        <TextInput
                          style={styles.textInput}
                          value={pincode}
                          onChangeText={(value) => {
                            clearFormError();
                            setPincode(value.replace(/\D/g, "").slice(0, 6));
                          }}
                          placeholder="6-digit pincode"
                          placeholderTextColor="rgba(20,38,62,0.4)"
                          keyboardType="number-pad"
                          maxLength={6}
                        />
                      </View>
                    </View>

                    <View style={styles.formGroup}>
                      <Text style={styles.fieldLabel}>Residential Address *</Text>
                      <TextInput
                        style={[styles.textInput, { minHeight: 72, textAlignVertical: "top" }]}
                        value={address}
                        onChangeText={(value) => {
                          clearFormError();
                          setAddress(value);
                        }}
                        placeholder="House no., street/locality, village/town"
                        placeholderTextColor="rgba(20,38,62,0.4)"
                        multiline
                      />
                    </View>

                    {/* Document Drop Zone */}
                    <Text style={[styles.fieldLabel, { marginBottom: 8 }]}>
                      Upload {activeDocOption.label} Image or PDF *
                    </Text>
                    <View style={styles.docSpecRow}>
                      <MaterialIcons name="info-outline" size={16} color={C.navy} style={{ marginTop: 1 }} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={styles.docSpecText}>
                          Accepted files: JPG, PNG, WebP, or PDF
                        </Text>
                        <Text style={styles.docSpecSubText}>
                          Max size: {maxFileSizeMb} MB per file · Up to {maxFiles} files
                        </Text>
                      </View>
                    </View>
                    <TouchableOpacity
                      style={[styles.dropZone, isDragging && styles.dropZoneActive]}
                      onPress={handlePickFiles}
                      activeOpacity={0.88}
                      // @ts-ignore Web drag and drop events
                      onDragOver={(e: any) => {
                        if (Platform.OS === "web") {
                          e.preventDefault();
                          setIsDragging(true);
                        }
                      }}
                      onDragLeave={() => setIsDragging(false)}
                      onDrop={handleDrop}
                    >
                      <View style={styles.goldIconTile}>
                        <MaterialIcons name="cloud-upload" size={22} color={C.navy} />
                      </View>
                      <Text style={styles.dropZoneTitle}>
                        {files.length > 0
                          ? files.length < maxFiles
                            ? `Add another document page (${files.length}/${maxFiles})`
                            : `Maximum ${maxFiles} files attached`
                          : "Select or drag & drop ID document"}
                      </Text>
                      <Text style={styles.dropZoneSub}>
                        Make sure all details and corners are clearly visible
                      </Text>
                    </TouchableOpacity>

                    {files.length > 0 ? (
                      <View style={styles.filesList}>
                        {files.map((file, idx) => {
                          const kind = kycFileKindLabel(file);
                          const isPdf = kind === "PDF";
                          const sizeLabel = formatKycFileSize(file.size);
                          return (
                            <View key={file.uri + idx} style={styles.fileRow}>
                              {isPdf ? (
                                <View style={styles.filePdfIconBox}>
                                  <MaterialIcons name="picture-as-pdf" size={18} color={C.danger} />
                                </View>
                              ) : (
                                <Image source={{ uri: file.uri }} style={styles.fileThumb} resizeMode="cover" />
                              )}
                              <View style={{ flex: 1, minWidth: 0 }}>
                                <Text style={styles.fileNameText} numberOfLines={1}>
                                  {file.name}
                                </Text>
                                <Text style={styles.fileSizeText}>
                                  {sizeLabel ? `${kind} · ${sizeLabel}` : kind}
                                </Text>
                              </View>
                              <TouchableOpacity onPress={() => removeFile(idx)} style={{ padding: 4 }}>
                                <MaterialIcons name="delete-outline" size={18} color={C.danger} />
                              </TouchableOpacity>
                            </View>
                          );
                        })}
                      </View>
                    ) : null}

                    {/* Declaration */}
                    <Pressable
                      style={styles.declarationRow}
                      onPress={() => {
                        clearFormError();
                        setDeclarationAccepted((prev) => !prev);
                      }}
                    >
                      <MaterialIcons
                        name={declarationAccepted ? "check-box" : "check-box-outline-blank"}
                        size={22}
                        color={declarationAccepted ? C.navy : C.muted}
                      />
                      <Text style={styles.declarationText}>
                        I confirm that the personal details and attached document belong to me and consent to verification review by a MalikSe verifier.
                      </Text>
                    </Pressable>

                    {error ? (
                      <View accessibilityRole="alert" style={styles.errorInline}>
                        <MaterialIcons name="error-outline" size={16} color={C.danger} style={{ marginTop: 1 }} />
                        <Text style={styles.errorInlineText}>{error}</Text>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Dismiss alert"
                          onPress={() => setError("")}
                          style={{ padding: 2 }}
                        >
                          <MaterialIcons name="close" size={15} color={C.danger} />
                        </Pressable>
                      </View>
                    ) : null}

                    {/* Submit */}
                    <TouchableOpacity
                      style={[
                        styles.goldBtn,
                        styles.fullBtn,
                        submitting && styles.disabledBtn,
                      ]}
                      disabled={submitting}
                      onPress={handleSubmitKyc}
                      activeOpacity={0.85}
                    >
                      {submitting ? (
                        <>
                          <ActivityIndicator size="small" color={C.navy} />
                          <Text style={styles.goldBtnText}>Submitting for Verifier Review…</Text>
                        </>
                      ) : (
                        <>
                          <MaterialIcons name="verified-user" size={18} color={C.navy} />
                          <Text style={styles.goldBtnText}>Submit KYC to Verifier</Text>
                        </>
                      )}
                    </TouchableOpacity>
                  </View>

                  <View style={styles.securityFootnote}>
                    <MaterialIcons name="lock" size={13} color={C.green} />
                    <Text style={styles.securityFootnoteText}>
                      Sent over HTTPS/TLS directly to authorized MalikSe verifiers. Never auto-approved.
                    </Text>
                  </View>
                </View>
              )}
            </View>

            {/* Right Column: Review Process & Privacy */}
            <View style={[styles.columnWrapper, isWide && styles.columnWrapperWide]}>
              <View style={styles.card}>
                <View>
                  <View style={styles.cardHeaderRow}>
                    <View style={styles.headerLeft}>
                      <View style={[styles.goldIconTile, { backgroundColor: C.greenBg, borderColor: "rgba(11,138,62,0.22)" }]}>
                        <MaterialIcons name="security" size={22} color={C.green} />
                      </View>
                      <View>
                        <Text style={styles.cardHeaderTitle}>How Verification Works</Text>
                        <Text style={styles.cardHeaderSub}>Human verifier inspection & data protection</Text>
                      </View>
                    </View>
                  </View>

                  <View style={styles.privacyFeatureBox}>
                    {[
                      {
                        title: "1. Submit Details & ID",
                        body: "Enter your legal name, ID reference, address, and upload a legible JPG, PNG, or PDF scan.",
                      },
                      {
                        title: "2. Verifier Cross-Check",
                        body: "A MalikSe verifier claims your record and checks your entered details against your uploaded ID.",
                      },
                      {
                        title: "3. Approval or Feedback",
                        body: "Once approved, seller posting and direct offers unlock. If blurry or mismatched, you receive exact notes to resubmit.",
                      },
                      {
                        title: "Strict Data Privacy",
                        body: "Documents are never shared with brokers or ad networks, and are removed upon account deletion (/delete-account).",
                      },
                    ].map((step) => (
                      <View key={step.title} style={styles.privacyFeatureItem}>
                        <MaterialIcons name="check-circle" size={16} color={C.green} style={{ marginTop: 2 }} />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.featureItemBold}>{step.title}</Text>
                          <Text style={styles.featureItemText}>{step.body}</Text>
                        </View>
                      </View>
                    ))}
                  </View>

                  <View style={styles.guidelinesBox}>
                    <Text style={styles.guidelineHeaderTitle}>Submission Checklist</Text>
                    <Text style={styles.guidelineText}>• Ensure all 4 corners of the document are visible with clear text.</Text>
                    <Text style={styles.guidelineText}>• Legal name, DOB, and ID reference must match the attached ID.</Text>
                    <Text style={styles.guidelineText}>• Upload front & back sides if using Aadhaar Card or Voter ID.</Text>
                  </View>
                </View>

                <View style={styles.securityFootnote}>
                  <MaterialIcons name="verified" size={13} color={C.green} />
                  <Text style={styles.securityFootnoteText}>
                    Private platform screening. Verify official land records at land.bihar.gov.in/landbihar/Default.aspx.
                  </Text>
                </View>
              </View>
            </View>
          </View>
          <View style={{ marginTop: 22 }}>
            <GovernmentDisclaimerCard compact />
          </View>
        </View>

        <WebFooter />
      </ScrollView>
    </View>
  );
}

const styles = premiumStyles({
  screen: {
    flex: 1,
    backgroundColor: C.bg,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "space-between",
  },
  heroBand: {
    backgroundColor: C.navy,
  },
  container: {
    width: "100%",
    maxWidth: 1180,
    alignSelf: "center",
  },
  backPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.12)",
    marginBottom: 12,
  },
  backPillText: {
    fontFamily: FONT_BODY,
    color: C.white,
    fontSize: 12.5,
    fontWeight: "700",
  },
  heroTitle: {
    fontFamily: FONT_DISPLAY,
    color: C.white,
    fontSize: 34,
    lineHeight: 40,
    fontWeight: "600",
    letterSpacing: -0.7,
  },
  heroSubtitle: {
    fontFamily: FONT_BODY,
    color: "rgba(255, 255, 255, 0.78)",
    fontSize: 14.5,
    lineHeight: 22,
    marginTop: 6,
    maxWidth: 720,
  },
  errorAlert: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: C.dangerBg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#FECACA",
    padding: 12,
    marginBottom: 16,
  },
  errorAlertText: {
    flex: 1,
    color: C.danger,
    fontSize: 13,
    fontWeight: "600",
  },
  errorInline: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 6,
    marginBottom: 10,
    paddingHorizontal: 2,
  },
  errorInlineText: {
    flex: 1,
    color: C.danger,
    fontSize: 12.5,
    lineHeight: 18,
    fontWeight: "600",
  },
  successAlert: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: C.greenBg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    padding: 12,
    marginBottom: 16,
  },
  successAlertText: {
    flex: 1,
    color: C.green,
    fontSize: 13,
    fontWeight: "600",
  },
  contentGrid: {
    width: "100%",
    gap: 20,
  },
  contentGridRow: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: 22,
  },
  columnWrapper: {
    width: "100%",
  },
  columnWrapperWide: {
    flex: 1,
  },
  card: {
    flex: 1,
    backgroundColor: C.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.border,
    padding: 22,
    justifyContent: "space-between",
    gap: 18,
  },
  loadingCard: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: 360,
    gap: 12,
  },
  loadingText: {
    color: C.muted,
    fontSize: 13.5,
  },
  statusHero: {
    alignItems: "center",
    paddingVertical: 10,
    marginBottom: 16,
  },
  statusBadgeCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  statusMainTitle: {
    fontFamily: FONT_DISPLAY,
    fontSize: 22,
    fontWeight: "600",
    color: C.navy,
    textAlign: "center",
  },
  statusMainSubtitle: {
    fontFamily: FONT_BODY,
    fontSize: 13.5,
    color: C.muted,
    textAlign: "center",
    marginTop: 6,
    maxWidth: 460,
    lineHeight: 20,
  },
  summaryBox: {
    backgroundColor: C.bgSoft,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.border,
    padding: 14,
    gap: 10,
    marginBottom: 18,
  },
  summaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
    flexWrap: "wrap",
  },
  summaryLabel: {
    fontFamily: FONT_BODY,
    fontSize: 12.5,
    fontWeight: "600",
    color: C.muted,
  },
  summaryValue: {
    fontFamily: FONT_BODY,
    fontSize: 13,
    fontWeight: "700",
    color: C.navy,
  },
  ctaRow: {
    flexDirection: "row",
    gap: 10,
  },
  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 16,
  },
  statusCornerTag: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: C.amberBg,
    borderWidth: 1,
    borderColor: "rgba(180, 83, 9, 0.25)",
  },
  statusCornerTagDanger: {
    backgroundColor: C.dangerBg,
    borderColor: "#FECACA",
  },
  statusCornerTagText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: C.amber,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  goldIconTile: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: C.goldBg,
    borderWidth: 1,
    borderColor: C.goldBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  cardHeaderTitle: {
    fontFamily: FONT_DISPLAY,
    fontSize: 19,
    fontWeight: "600",
    color: C.navy,
  },
  cardHeaderSub: {
    fontFamily: FONT_BODY,
    fontSize: 12.5,
    color: C.muted,
    marginTop: 2,
  },
  notesBox: {
    flexDirection: "row",
    gap: 10,
    backgroundColor: C.amberBg,
    borderWidth: 1,
    borderColor: "rgba(180,83,9,0.28)",
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
  },
  notesTitle: {
    fontSize: 12.5,
    fontWeight: "800",
    color: C.navy,
  },
  notesText: {
    fontSize: 13,
    color: C.navy,
    marginTop: 2,
    lineHeight: 19,
  },
  formGroup: {
    marginBottom: 12,
  },
  twoColRow: {
    flexDirection: "row",
    gap: 12,
  },
  fieldLabel: {
    fontFamily: FONT_BODY,
    fontSize: 12.5,
    fontWeight: "700",
    color: C.navy,
    marginBottom: 6,
  },
  fieldHint: {
    fontSize: 11.5,
    color: C.muted,
    marginTop: 4,
  },
  textInput: {
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.bgSoft,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: C.navy,
    fontFamily: FONT_BODY,
  },
  docTypeChips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
  },
  docTypeChip: {
    paddingVertical: 6,
    paddingHorizontal: 11,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.bgSoft,
    cursor: "pointer",
  },
  docTypeChipActive: {
    backgroundColor: C.navy,
    borderColor: C.navy,
  },
  docTypeChipText: {
    fontSize: 12,
    fontWeight: "600",
    color: C.navy,
  },
  docTypeChipTextActive: {
    color: C.gold,
    fontWeight: "700",
  },
  docSpecRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    backgroundColor: C.bgSoft,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 10,
  },
  docSpecText: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "700",
    color: C.navy,
  },
  docSpecSubText: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "600",
    color: C.muted,
  },
  dropZone: {
    borderWidth: 1.5,
    borderColor: "rgba(20, 38, 62, 0.22)",
    borderStyle: "dashed",
    backgroundColor: C.bgSoft,
    borderRadius: 14,
    paddingVertical: 18,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginBottom: 12,
    cursor: "pointer",
  },
  dropZoneActive: {
    borderColor: C.gold,
    backgroundColor: C.goldBg,
  },
  dropZoneTitle: {
    fontSize: 13.5,
    fontWeight: "700",
    color: C.navy,
  },
  dropZoneSub: {
    fontSize: 12,
    color: C.muted,
    textAlign: "center",
  },
  filesList: {
    gap: 8,
    marginBottom: 14,
  },
  fileRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: C.bgSoft,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 10,
    padding: 10,
  },
  fileThumb: {
    width: 38,
    height: 38,
    borderRadius: 8,
    backgroundColor: "#E5E7EB",
  },
  filePdfIconBox: {
    width: 38,
    height: 38,
    borderRadius: 8,
    backgroundColor: "#FFF1F2",
    borderWidth: 1,
    borderColor: "#FECDD3",
    alignItems: "center",
    justifyContent: "center",
  },
  fileNameText: {
    fontSize: 13,
    fontWeight: "700",
    color: C.navy,
  },
  fileSizeText: {
    fontSize: 11.5,
    color: C.muted,
  },
  declarationRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    marginBottom: 16,
    cursor: "pointer",
  },
  declarationText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
    color: C.muted,
    fontWeight: "500",
  },
  goldBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    backgroundColor: C.gold,
    borderRadius: 12,
    paddingVertical: 13,
    paddingHorizontal: 18,
    cursor: "pointer",
  },
  goldBtnText: {
    fontFamily: FONT_BODY,
    color: C.navy,
    fontSize: 14,
    fontWeight: "800",
  },
  navyBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    backgroundColor: C.navy,
    borderRadius: 12,
    paddingVertical: 13,
    paddingHorizontal: 18,
    cursor: "pointer",
  },
  navyBtnText: {
    fontFamily: FONT_BODY,
    color: C.white,
    fontSize: 14,
    fontWeight: "700",
  },
  outlineBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: C.bgSoft,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    cursor: "pointer",
  },
  outlineBtnText: {
    fontFamily: FONT_BODY,
    color: C.navy,
    fontSize: 13.5,
    fontWeight: "700",
  },
  fullBtn: {
    width: "100%",
  },
  disabledBtn: {
    opacity: 0.55,
  },
  securityFootnote: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: C.border,
  },
  securityFootnoteText: {
    flex: 1,
    fontSize: 12,
    color: C.muted,
  },
  privacyFeatureBox: {
    gap: 14,
    marginBottom: 18,
  },
  privacyFeatureItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  featureItemBold: {
    fontSize: 13.5,
    fontWeight: "700",
    color: C.navy,
  },
  featureItemText: {
    fontSize: 12.5,
    lineHeight: 18,
    color: C.muted,
    marginTop: 2,
  },
  guidelinesBox: {
    backgroundColor: C.bgSoft,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 14,
    padding: 14,
    gap: 6,
  },
  guidelineHeaderTitle: {
    fontSize: 13.5,
    fontWeight: "800",
    color: C.navy,
    marginBottom: 2,
  },
  guidelineText: {
    fontSize: 12.5,
    lineHeight: 18,
    color: C.muted,
  },
  accessWrap: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  accessPanel: {
    maxWidth: 460,
    width: "100%",
    alignSelf: "center",
    backgroundColor: C.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.border,
    padding: 26,
    gap: 12,
    alignItems: "flex-start",
  },
  accessTitle: {
    fontFamily: FONT_DISPLAY,
    fontSize: 22,
    color: C.navy,
  },
  accessSubtitle: {
    fontSize: 13.5,
    lineHeight: 20,
    color: C.muted,
  },
});
