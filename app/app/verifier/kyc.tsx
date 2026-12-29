import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useFocusEffect, useIsFocused, useRouter } from "expo-router";
import { MaterialIcons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AccountHeaderBackdrop } from "../../components/AccountHeaderBackdrop";
import AccountArtworkFooter from "../../components/AccountArtworkFooter";
import { BrandLockup } from "../../components/BrandLockup";
import { FeedbackBanner } from "../../components/FeedbackBanner";
import { useAuthStore } from "../../src/store/authStore";
import { useLanguageStore } from "../../src/store/languageStore";
import { tx as localizeTx, useL, type Language } from "../../src/i18n/localize";
import {
  kycDocumentLabel,
  kycService,
  toDdMmYyyy,
  type KycApplicantRole,
  type KycChecklist,
  type KycDecision,
  type KycQueueStatus,
  type KycQueueSummary,
  type KycReviewRecord,
} from "../../src/services/kycService";

const NAVY = "#14213D";
const YELLOW = "#FFC21A";
const YELLOW_SOFT = "#FFF3CC";
const YELLOW_BAR = "#FFF8E4";
const CREAM = "#FAF6EE";
const TILE = "#F7F4EE";
const LINE = "#ECE6D9";
const MUTED = "#667085";
const BLUE = "#1F5FBF";
const BLUE_SOFT = "#E4EEFC";
const GREEN = "#1C7C4D";
const GREEN_SOFT = "#E4F5EC";
const AMBER = "#D9730D";
const AMBER_SOFT = "#FFEEDD";
const AMBER_INK = "#8A5D00";
const RED = "#C0392B";
const RED_SOFT = "#FDE7E4";

const EMPTY_CHECKLIST: KycChecklist = {
  detailsMatch: false,
  documentLegible: false,
  photoVisible: false,
  addressConsistent: false,
};

const EMPTY_SUMMARY: KycQueueSummary = {
  total: 0,
  unassignedPending: 0,
  assignedToMe: 0,
  approved: 0,
  correctionRequired: 0,
  rejected: 0,
};

const STATUS_META: Record<
  string,
  { en: string; hi: string; color: string; bg: string; ink: string }
> = {
  pending: { en: "Pending", hi: "लंबित", color: YELLOW, bg: YELLOW_SOFT, ink: AMBER_INK },
  assigned: { en: "Assigned", hi: "मेरे पास", color: BLUE, bg: BLUE_SOFT, ink: BLUE },
  approved: { en: "Approved", hi: "मंज़ूर", color: GREEN, bg: GREEN_SOFT, ink: GREEN },
  correction_required: { en: "Correction", hi: "सुधार", color: AMBER, bg: AMBER_SOFT, ink: AMBER },
  rejected: { en: "Declined", hi: "अस्वीकृत", color: RED, bg: RED_SOFT, ink: RED },
  not_submitted: { en: "Not sent", hi: "जमा नहीं", color: "#98A2B3", bg: TILE, ink: MUTED },
};

const EVENT_LABELS: Record<string, [string, string]> = {
  submitted: ["Submitted", "जमा हुआ"],
  claimed: ["Claimed for review", "जांच के लिए लिया गया"],
  released: ["Released to queue", "कतार में छोड़ा गया"],
  approved: ["Approved", "मंज़ूर किया गया"],
  correction_required: ["Correction requested", "सुधार मांगा गया"],
  rejected: ["Declined", "अस्वीकृत किया गया"],
};

function getApplicantRole(rec: KycReviewRecord): "agent" | "user" {
  if (rec.role === "agent") return "agent";
  if (rec.role === "user") return "user";
  const submitted = rec.kycHistory?.find((ev) => ev.action === "submitted");
  return submitted?.actorRole === "agent" ? "agent" : "user";
}

function getApplicantName(rec: KycReviewRecord, language: Language): string {
  const fullName = rec.kycDetails?.fullName?.trim();
  if (fullName) return fullName;
  const name = rec.name?.trim();
  if (name) return name;
  return localizeTx(language, "Applicant", "आवेदक");
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function isLockedForViewer(rec: KycReviewRecord, viewerId?: string): boolean {
  if (rec.kycStatus !== "pending") return false;
  return !(Boolean(rec.kycAssignedVerifierId) && rec.kycAssignedVerifierId === viewerId);
}

function formatIstStamp(value: string | undefined, language: Language): string {
  if (!value) return localizeTx(language, "Date unavailable", "तिथि उपलब्ध नहीं");
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return localizeTx(language, "Date unavailable", "तिथि उपलब्ध नहीं");
  try {
    return `${new Date(parsed).toLocaleString(language === "hi" ? "hi-IN" : "en-IN", {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    })} IST`;
  } catch {
    return new Date(parsed).toLocaleDateString("en-IN");
  }
}

function getProgressStep(rec: KycReviewRecord, checkedCount: number): number {
  if (rec.kycStatus === "not_submitted") return 0;
  if (rec.kycStatus !== "pending") return 4;
  if (!rec.kycAssignedVerifierId) return 1;
  return checkedCount === 4 ? 3 : 2;
}

function readableError(err: any, fallbackEn: string, fallbackHi: string): string {
  const lang = useLanguageStore.getState().language;
  const serverMessage = err?.response?.data?.message;
  if (typeof serverMessage === "string" && serverMessage.trim()) return serverMessage;
  const status = err?.response?.status;
  if (status === 401) return localizeTx(lang, "Session expired. Please sign in again.", "सत्र समाप्त हुआ। फिर से साइन इन करें।");
  if (status === 403) return localizeTx(lang, "Access denied. Check your role or claim.", "अनुमति नहीं है। अपनी भूमिका या दावा जांचें।");
  if (status === 409) return localizeTx(lang, "This request changed. Queue refreshed.", "यह अनुरोध बदल गया है। कतार ताज़ा करें।");
  if (status === 429) return localizeTx(lang, "Too many requests. Please pause briefly.", "बहुत अधिक अनुरोध। थोड़ी देर रुकें।");
  return localizeTx(lang, fallbackEn, fallbackHi);
}

export default function VerifierKycScreen() {
  const router = useRouter();
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { language, tx } = useL();
  const hi = language === "hi";
  const { user, authState } = useAuthStore();

  const canAccess =
    authState === "AUTHENTICATED" &&
    Boolean(user?.id) &&
    (user?.role === "verifier" || user?.role === "admin");

  const [roleFilter, setRoleFilter] = useState<KycApplicantRole>("all");
  const [statusFilter, setStatusFilter] = useState<KycQueueStatus>("pending");
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [summary, setSummary] = useState<KycQueueSummary>(EMPTY_SUMMARY);
  const [records, setRecords] = useState<KycReviewRecord[]>([]);
  const [nextCursor, setNextCursor] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedRecord, setSelectedRecord] = useState<KycReviewRecord | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [checklist, setChecklist] = useState<KycChecklist>({ ...EMPTY_CHECKLIST });
  const [notes, setNotes] = useState("");
  const [signature, setSignature] = useState<string | null>(null);
  const effectiveSignature = signature ?? (user?.name || "");
  const [busyAction, setBusyAction] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<{
    fileId: string;
    dataUri?: string;
    mimeType: string;
    index: number;
  } | null>(null);
  const [error, setError] = useState("");
  const [banner, setBanner] = useState("");

  const queueSeqRef = useRef(0);
  const detailSeqRef = useRef(0);

  const loadData = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!canAccess) {
        setPreviewDoc(null);
        setSelectedId(null);
        setSelectedRecord(null);
        setRecords([]);
        setNextCursor(undefined);
        setNotes("");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const seq = ++queueSeqRef.current;
      const roleParam = roleFilter === "all" ? undefined : roleFilter;
      if (opts?.silent) setRefreshing(true);
      else setLoading(true);
      setError("");

      try {
        const [summaryRes, queueRes] = await Promise.all([
          kycService.getQueueSummary(roleParam),
          kycService.listQueue({
            status: statusFilter,
            role: roleParam,
            search: appliedSearch || undefined,
            limit: 25,
          }),
        ]);
        if (seq !== queueSeqRef.current) return;
        setSummary(summaryRes);
        setRecords(queueRes.items);
        setNextCursor(queueRes.nextCursor);
      } catch (err: any) {
        if (seq !== queueSeqRef.current) return;
        setError(readableError(err, "Could not load KYC queue.", "KYC कतार लोड नहीं हो सकी।"));
      } finally {
        if (seq === queueSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [canAccess, roleFilter, statusFilter, appliedSearch]
  );

  // loadData has stable dependencies (does NOT depend on the non-memoized tx helper).
  useFocusEffect(
    useCallback(() => {
      void loadData();
      return () => {
        setPreviewDoc(null);
      };
    }, [loadData])
  );

  const openRecord = useCallback(async (id: string) => {
    const seq = ++detailSeqRef.current;
    setSelectedId(id);
    setSelectedRecord(null);
    setLoadingDetail(true);
    setPreviewDoc(null);
    setError("");
    try {
      const rec = await kycService.getRecord(id);
      if (seq !== detailSeqRef.current) return;
      setSelectedRecord(rec);
      setChecklist({ ...EMPTY_CHECKLIST });
      setNotes("");
    } catch (err: any) {
      if (seq !== detailSeqRef.current) return;
      setError(readableError(err, "Could not load KYC details.", "KYC विवरण लोड नहीं हो सके।"));
    } finally {
      if (seq === detailSeqRef.current) setLoadingDetail(false);
    }
  }, []);

  const handleBack = () => {
    if (selectedId) {
      detailSeqRef.current++;
      setSelectedId(null);
      setSelectedRecord(null);
      setPreviewDoc(null);
      setError("");
      return;
    }
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace(user?.role === "admin" ? "/admin/dashboard" : "/verifier/dashboard");
    }
  };

  const handleClaim = async (rec: KycReviewRecord) => {
    setBusyAction(true);
    setError("");
    setBanner("");
    try {
      const updated = await kycService.claimRecord(rec._id);
      setSelectedRecord(updated);
      setBanner(tx("KYC request claimed for review.", "जांच के लिए KYC ले लिया गया।"));
      void loadData({ silent: true });
    } catch (err: any) {
      setError(readableError(err, "Could not claim KYC request.", "KYC दावा विफल रहा।"));
      void loadData({ silent: true });
    } finally {
      setBusyAction(false);
    }
  };

  const handleRelease = async (rec: KycReviewRecord) => {
    setBusyAction(true);
    setError("");
    setBanner("");
    try {
      const updated = await kycService.releaseRecord(rec._id);
      setSelectedRecord(updated);
      setPreviewDoc(null);
      setBanner(tx("Released back to pending queue.", "कतार में वापस छोड़ दिया गया।"));
      void loadData({ silent: true });
    } catch (err: any) {
      setError(readableError(err, "Could not release claim.", "रिलीज़ नहीं हो सका।"));
    } finally {
      setBusyAction(false);
    }
  };

  const handleDecision = async (rec: KycReviewRecord, decision: KycDecision) => {
    setError("");
    setBanner("");
    if (notes.trim().length < 10) {
      setError(tx("Enter verification notes (minimum 10 characters).", "कम से कम 10 अक्षरों की समीक्षा टिप्पणी लिखें।"));
      return;
    }
    if (effectiveSignature.trim().length < 2) {
      setError(tx("Enter your full name as reviewer signature.", "समीक्षक के रूप में अपना पूरा नाम लिखें।"));
      return;
    }
    if (
      decision === "approve" &&
      (!checklist.detailsMatch ||
        !checklist.documentLegible ||
        !checklist.photoVisible ||
        !checklist.addressConsistent)
    ) {
      setError(tx("Complete all 4 verification checks before approving KYC.", "मंज़ूरी से पहले चारों जांच बिंदुओं की पुष्टि करें।"));
      return;
    }
    setBusyAction(true);
    try {
      const updated = await kycService.submitDecision(rec._id, {
        decision,
        notes: notes.trim(),
        signature: effectiveSignature.trim(),
        checklist,
      });
      setSelectedRecord(updated);
      setPreviewDoc(null);
      setNotes("");
      setChecklist({ ...EMPTY_CHECKLIST });
      setBanner(
        decision === "approve"
          ? tx("KYC approved successfully.", "KYC सफलतापूर्वक मंज़ूर हुआ।")
          : decision === "correction"
            ? tx("Returned to applicant for corrections.", "सुधार के लिए वापस भेजा गया।")
            : tx("KYC submission declined.", "KYC अस्वीकृत किया गया।")
      );
      void loadData({ silent: true });
    } catch (err: any) {
      setError(readableError(err, "Could not submit decision.", "निर्णय सहेजा नहीं जा सका।"));
    } finally {
      setBusyAction(false);
    }
  };

  const openDoc = async (fileId: string, idx: number, openExternal: boolean) => {
    setError("");
    try {
      if (openExternal) {
        const url = await kycService.getDocumentDownloadUrl(fileId);
        if (url) await Linking.openURL(url);
        return;
      }
      const res = await kycService.fetchDocumentPreview(fileId);
      setPreviewDoc({ fileId, dataUri: res.dataUri, mimeType: res.mimeType, index: idx });
    } catch (err: any) {
      setError(readableError(err, "Could not open KYC document securely.", "दस्तावेज़ सुरक्षित रूप से खुल नहीं सका।"));
    }
  };

  const totalAll =
    summary.total ??
    summary.unassignedPending +
      summary.assignedToMe +
      summary.approved +
      summary.correctionRequired +
      summary.rejected;

  const statTiles: {
    id: KycQueueStatus;
    label: string;
    value: number;
    accent: string;
    icon: keyof typeof MaterialIcons.glyphMap;
  }[] = [
    { id: "pending", label: tx("Pending", "लंबित"), value: summary.unassignedPending, accent: YELLOW, icon: "pending-actions" },
    { id: "assigned", label: tx("Mine", "मेरे पास"), value: summary.assignedToMe, accent: BLUE, icon: "assignment-ind" },
    { id: "approved", label: tx("Approved", "मंज़ूर"), value: summary.approved, accent: GREEN, icon: "verified" },
    { id: "correction_required", label: tx("Updates", "सुधार"), value: summary.correctionRequired, accent: AMBER, icon: "fact-check" },
  ];

  const roleTabs: { id: KycApplicantRole; label: string }[] = [
    { id: "all", label: tx("All KYC", "सभी KYC") },
    { id: "user", label: tx("Client KYC", "क्लाइंट KYC") },
    { id: "agent", label: tx("Agent KYC", "एजेंट KYC") },
  ];

  const statusTabs: { id: KycQueueStatus; label: string; count: number }[] = [
    { id: "pending", label: tx("Pending", "लंबित"), count: summary.unassignedPending },
    { id: "assigned", label: tx("Assigned to Me", "मेरे पास"), count: summary.assignedToMe },
    { id: "approved", label: tx("Approved", "मंज़ूर"), count: summary.approved },
    { id: "correction_required", label: tx("Corrections", "सुधार"), count: summary.correctionRequired },
    { id: "rejected", label: tx("Declined", "अस्वीकृत"), count: summary.rejected },
    { id: "all", label: tx("All Records", "सभी रिकॉर्ड"), count: totalAll },
  ];

  const clearFilters = () => {
    setRoleFilter("all");
    setStatusFilter("pending");
    setSearch("");
    setAppliedSearch("");
  };

  const countLabel = useMemo(() => {
    const scopeText =
      roleFilter === "agent"
        ? tx("Agent", "एजेंट")
        : roleFilter === "user"
          ? tx("Client", "क्लाइंट")
          : "";
    const n = records.length;
    if (hi) {
      return `${scopeText ? `${scopeText} ` : ""}${n} KYC रिकॉर्ड दिख रहे हैं`;
    }
    return `Showing ${n} ${scopeText ? `${scopeText} ` : ""}KYC ${n === 1 ? "submission" : "submissions"}`;
  }, [records.length, roleFilter, hi]);

  const checklistRows: { key: keyof KycChecklist; label: string }[] = [
    { key: "detailsMatch", label: tx("Legal name & DOB match ID", "नाम और जन्मतिथि पहचान पत्र से मेल खाते हैं") },
    { key: "documentLegible", label: tx("Document reference number matches", "दस्तावेज़ संख्या सही है") },
    { key: "photoVisible", label: tx("Document scan is clear & complete", "दस्तावेज़ साफ़ और पूरा दिखता है") },
    { key: "addressConsistent", label: tx("Address, district & pincode match", "पता, ज़िला और पिनकोड मेल खाते हैं") },
  ];

  const checkedCount = Object.values(checklist).filter(Boolean).length;

  const renderDetailView = () => {
    if (loadingDetail || !selectedRecord) {
      return (
        <View style={styles.detailCard}>
          <ActivityIndicator color={NAVY} size="large" />
          <Text style={styles.metaText}>{tx("Loading applicant record…", "आवेदक का रिकॉर्ड लोड हो रहा है…")}</Text>
        </View>
      );
    }

    const rec = selectedRecord;
    const role = getApplicantRole(rec);
    const name = getApplicantName(rec, language);
    const claimedByMe = Boolean(rec.kycAssignedVerifierId) && rec.kycAssignedVerifierId === user?.id;
    const locked = isLockedForViewer(rec, user?.id);
    const canDecide = rec.kycStatus === "pending" && claimedByMe;
    const statusKey = rec.kycStatus === "pending" && claimedByMe ? "assigned" : rec.kycStatus;
    const meta = STATUS_META[statusKey] || STATUS_META.pending;
    const step = getProgressStep(rec, checkedCount);
    const history = [...(rec.kycHistory || [])].sort(
      (a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0)
    );
    const allChecksDone = checkedCount === 4;

    return (
      <View style={{ gap: 12 }}>
        <TouchableOpacity style={styles.backToListBtn} onPress={handleBack} activeOpacity={0.85}>
          <MaterialIcons name="arrow-back" size={17} color={NAVY} />
          <Text style={styles.backToListText}>{tx("Back to KYC queue", "KYC कतार पर लौटें")}</Text>
        </TouchableOpacity>

        <View style={[styles.detailCard, { borderLeftWidth: 5, borderLeftColor: meta.color }]}>
          <View style={styles.detailHeaderRow}>
            <View style={[styles.avatar, role === "agent" ? styles.avatarAgent : styles.avatarUser]}>
              <Text style={[styles.avatarText, role === "agent" ? { color: BLUE } : { color: AMBER_INK }]}>
                {getInitials(name)}
              </Text>
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <Text style={styles.detailTitle}>{name}</Text>
              <Text style={styles.metaText}>
                {tx("Submitted", "जमा")}: {formatIstStamp(rec.kycSubmittedAt || rec.createdAt, language)}
              </Text>
            </View>
          </View>

          <View style={styles.badgeRow}>
            <View style={[styles.roleBadge, role === "agent" ? styles.roleBadgeAgent : styles.roleBadgeUser]}>
              <MaterialIcons
                name={role === "agent" ? "badge" : "person-outline"}
                size={13}
                color={role === "agent" ? BLUE : "#536174"}
              />
              <Text style={[styles.roleBadgeText, role === "agent" ? { color: BLUE } : { color: "#536174" }]}>
                {role === "agent" ? tx("Agent", "एजेंट") : tx("Client", "क्लाइंट")}
              </Text>
            </View>
            <View style={[styles.statusBadge, { backgroundColor: meta.bg }]}>
              <Text style={[styles.statusBadgeText, { color: meta.ink }]}>
                {hi ? meta.hi : meta.en}
              </Text>
            </View>
            <View style={styles.fileChip}>
              <MaterialIcons name="insert-drive-file" size={13} color="#536174" />
              <Text style={styles.fileChipText}>
                {rec.kycDocumentsCount} {rec.kycDocumentsCount === 1 ? tx("file", "फ़ाइल") : tx("files", "फ़ाइलें")}
              </Text>
            </View>
          </View>

          <View style={styles.trail}>
            {[
              tx("Submitted", "जमा"),
              tx("Claimed", "दावा"),
              tx("Reviewed", "जांच"),
              tx("Decision", "निर्णय"),
            ].map((label, idx) => {
              const done = idx < step;
              return (
                <View key={label} style={styles.trailStep}>
                  <View style={[styles.trailDot, done && styles.trailDotDone]}>
                    <Text style={[styles.trailDotText, done && { color: NAVY }]}>
                      {done ? "✓" : idx + 1}
                    </Text>
                  </View>
                  <Text style={[styles.trailLabel, done && { color: NAVY, fontWeight: "700" }]}>
                    {label}
                  </Text>
                </View>
              );
            })}
          </View>

          {rec.kycStatus === "pending" && !rec.kycAssignedVerifierId ? (
            <View style={styles.claimBox}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.claimTitle}>
                  {tx("Unassigned pending request", "बिना दावा लंबित अनुरोध")}
                </Text>
                <Text style={styles.claimSub}>
                  {tx("Claim this record to unlock ID details and scans.", "पहचान विवरण व स्कैन देखने के लिए दावा करें।")}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.primaryBtn}
                disabled={busyAction}
                onPress={() => handleClaim(rec)}
                activeOpacity={0.85}
              >
                <Text style={styles.primaryBtnText}>
                  {busyAction ? tx("Claiming…", "दावा हो रहा है…") : tx("Claim for review", "जांच के लिए लें")}
                </Text>
              </TouchableOpacity>
            </View>
          ) : rec.kycStatus === "pending" && claimedByMe ? (
            <TouchableOpacity
              style={styles.secondaryBtn}
              disabled={busyAction}
              onPress={() => handleRelease(rec)}
              activeOpacity={0.85}
            >
              <MaterialIcons name="undo" size={16} color={NAVY} />
              <Text style={styles.secondaryBtnText}>{tx("Release to Queue", "कतार में छोड़ें")}</Text>
            </TouchableOpacity>
          ) : locked && rec.kycAssignedVerifierId ? (
            <View style={styles.lockBanner}>
              <MaterialIcons name="lock-outline" size={20} color={AMBER_INK} />
              <Text style={styles.lockBannerText}>
                {tx("Claimed by another reviewer.", "यह रिकॉर्ड किसी अन्य समीक्षक के पास है।")}
              </Text>
            </View>
          ) : null}
        </View>

        {locked ? (
          <View style={styles.lockedPanel}>
            <View style={styles.lockIconWrap}>
              <MaterialIcons name="lock-outline" size={26} color={NAVY} />
            </View>
            <Text style={styles.lockHeading}>
              {tx("Protected until claimed", "दावा करने तक सुरक्षित")}
            </Text>
            <Text style={styles.lockBody}>
              {tx(
                "Contact numbers, email, ID numbers, address, and uploaded scans stay hidden until you claim this submission.",
                "मोबाइल नंबर, ईमेल, पहचान पत्र संख्या, पता और अपलोड स्कैन दावा करने के बाद ही दिखेंगे।"
              )}
            </Text>
          </View>
        ) : (
          <>
            <View style={styles.detailCard}>
              <Text style={styles.sectionHeading}>
                {tx("Submitted KYC Details", "जमा किए गए KYC विवरण")}
              </Text>
              <View style={styles.kvGrid}>
                {[
                  [tx("Legal Name", "पूरा नाम"), rec.kycDetails?.fullName || rec.name],
                  [tx("ID Type", "पहचान प्रकार"), kycDocumentLabel(rec.kycDetails?.documentType, hi)],
                  [
                    tx("ID Number", "पहचान संख्या"),
                    rec.kycDetails?.documentNumberMasked ||
                      (rec.kycDetails?.documentLast4 ? `••••${rec.kycDetails.documentLast4}` : "—"),
                  ],
                  [tx("Date of Birth", "जन्म तिथि"), toDdMmYyyy(rec.kycDetails?.dateOfBirth) || "—"],
                  [tx("Father / Spouse", "पिता / पति"), rec.kycDetails?.fatherOrSpouseName || "—"],
                  [tx("Mobile", "मोबाइल"), rec.mobile || "—"],
                  [tx("Email", "ईमेल"), rec.email || "—"],
                  [
                    tx("District / PIN", "ज़िला / पिनकोड"),
                    rec.kycDetails
                      ? [rec.kycDetails.district, rec.kycDetails.pincode].filter(Boolean).join(" · ")
                      : "—",
                  ],
                ].map(([label, value]) => (
                  <View key={label} style={styles.kvTile}>
                    <Text style={styles.kvKey}>{label}</Text>
                    <Text style={styles.kvVal}>{value || "—"}</Text>
                  </View>
                ))}
              </View>
              {rec.kycDetails?.address ? (
                <View style={styles.kvTileFull}>
                  <Text style={styles.kvKey}>{tx("Address", "पता")}</Text>
                  <Text style={styles.kvVal}>{rec.kycDetails.address}</Text>
                </View>
              ) : null}
            </View>

            {rec.canInspectFullRecord && (
              <View style={styles.detailCard}>
                <Text style={styles.sectionHeading}>
                  {tx("Uploaded Documents", "अपलोड किए गए दस्तावेज़")} ({rec.kycDocuments?.length || 0})
                </Text>
                {(rec.kycDocuments || []).length === 0 ? (
                  <Text style={styles.metaText}>
                    {tx("No documents attached. Approval is disabled.", "कोई दस्तावेज़ संलग्न नहीं है। मंज़ूरी बंद है।")}
                  </Text>
                ) : (
                  (rec.kycDocuments || []).map((fileId, idx) => (
                    <View key={fileId} style={styles.docRow}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
                        <View style={styles.docIconWrap}>
                          <MaterialIcons name="description" size={18} color={NAVY} />
                        </View>
                        <Text style={styles.docName}>
                          {tx(`Document #${idx + 1}`, `दस्तावेज़ #${idx + 1}`)}
                        </Text>
                      </View>
                      <View style={{ flexDirection: "row", gap: 8 }}>
                        <TouchableOpacity
                          style={styles.docBtnSoft}
                          onPress={() => openDoc(fileId, idx, false)}
                        >
                          <Text style={styles.docBtnSoftText}>{tx("Preview", "देखें")}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.docBtnNavy}
                          onPress={() => openDoc(fileId, idx, true)}
                        >
                          <Text style={styles.docBtnNavyText}>{tx("Open", "खोलें")}</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))
                )}

                {previewDoc ? (
                  <View style={styles.previewBox}>
                    <View style={styles.previewHeader}>
                      <Text style={styles.previewTitle}>
                        {tx(`Encrypted Preview #${previewDoc.index + 1}`, `एन्क्रिप्टेड प्रीव्यू #${previewDoc.index + 1}`)}
                      </Text>
                      <TouchableOpacity onPress={() => setPreviewDoc(null)} style={styles.previewCloseBtn}>
                        <MaterialIcons name="close" size={16} color={RED} />
                        <Text style={{ fontSize: 12, fontWeight: "700", color: RED }}>
                          {tx("Close", "बंद करें")}
                        </Text>
                      </TouchableOpacity>
                    </View>
                    {previewDoc.dataUri ? (
                      <Image
                        source={{ uri: previewDoc.dataUri }}
                        style={styles.previewImage}
                        resizeMode="contain"
                      />
                    ) : (
                      <View style={{ gap: 8, paddingVertical: 6 }}>
                        <Text style={styles.metaText}>
                          {tx(
                            "This file is a PDF. Tap Open to launch a single-use 60-second encrypted ticket.",
                            "यह PDF फ़ाइल है। एक बार उपयोग होने वाले 60-सेकंड सुरक्षित टिकट से देखने के लिए 'खोलें' दबाएं।"
                          )}
                        </Text>
                        <TouchableOpacity
                          style={[styles.docBtnNavy, { alignSelf: "flex-start" }]}
                          onPress={() => openDoc(previewDoc.fileId, previewDoc.index, true)}
                        >
                          <Text style={styles.docBtnNavyText}>{tx("Open Secure PDF", "सुरक्षित PDF खोलें")}</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                ) : null}
              </View>
            )}

            {canDecide && (
              <View style={styles.detailCard}>
                <View style={styles.sectionHeaderRow}>
                  <Text style={styles.sectionHeading}>
                    {tx("Verification Checklist & Decision", "जांच सूची और निर्णय")}
                  </Text>
                  <Text style={styles.progressCount}>{checkedCount}/4</Text>
                </View>

                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${checkedCount * 25}%` }]} />
                </View>

                {checklistRows.map((item) => {
                  const checked = checklist[item.key];
                  return (
                    <Pressable
                      key={item.key}
                      style={[styles.checkRow, checked && styles.checkRowDone]}
                      onPress={() => setChecklist((prev) => ({ ...prev, [item.key]: !prev[item.key] }))}
                    >
                      <MaterialIcons
                        name={checked ? "check-box" : "check-box-outline-blank"}
                        size={22}
                        color={checked ? GREEN : MUTED}
                      />
                      <Text style={styles.checkLabel}>{item.label}</Text>
                    </Pressable>
                  );
                })}

                <View style={{ gap: 4, marginTop: 4 }}>
                  <Text style={styles.inputLabel}>
                    {tx("Review notes", "समीक्षा टिप्पणी")} ({notes.trim().length}/2000)
                  </Text>
                  <TextInput
                    style={[styles.input, { minHeight: 84, textAlignVertical: "top" }]}
                    value={notes}
                    onChangeText={setNotes}
                    placeholder={tx("Enter review notes (min 10 chars)…", "समीक्षा टिप्पणी लिखें (कम से कम 10 अक्षर)…")}
                    placeholderTextColor={MUTED}
                    multiline
                    maxLength={2000}
                  />
                </View>

                <View style={{ gap: 4 }}>
                  <Text style={styles.inputLabel}>
                    {tx("Reviewer signature (full name)", "समीक्षक हस्ताक्षर (पूरा नाम)")}
                  </Text>
                  <TextInput
                    style={styles.input}
                    value={effectiveSignature}
                    onChangeText={setSignature}
                    placeholder={tx("Enter your full name", "अपना पूरा नाम लिखें")}
                    placeholderTextColor={MUTED}
                    maxLength={200}
                  />
                </View>

                <TouchableOpacity
                  style={[
                    styles.decisionApproveBtn,
                    (!allChecksDone || busyAction) && styles.btnDisabled,
                  ]}
                  disabled={busyAction || !allChecksDone}
                  onPress={() => handleDecision(rec, "approve")}
                >
                  <MaterialIcons name="verified" size={18} color="#fff" />
                  <Text style={[styles.primaryBtnText, { color: "#fff" }]}>
                    {tx("Approve KYC", "KYC मंज़ूर करें")}
                  </Text>
                </TouchableOpacity>

                <View style={{ flexDirection: "row", gap: 10 }}>
                  <TouchableOpacity
                    style={[styles.decisionAltBtn, { backgroundColor: AMBER_SOFT }]}
                    disabled={busyAction}
                    onPress={() => handleDecision(rec, "correction")}
                  >
                    <Text style={[styles.secondaryBtnText, { color: AMBER }]}>
                      {tx("Correction", "सुधार")}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.decisionAltBtn, { backgroundColor: RED_SOFT }]}
                    disabled={busyAction}
                    onPress={() => handleDecision(rec, "reject")}
                  >
                    <Text style={[styles.secondaryBtnText, { color: RED }]}>
                      {tx("Decline", "अस्वीकृत")}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </>
        )}

        <View style={styles.detailCard}>
          <Text style={styles.sectionHeading}>{tx("Audit trail", "ऑडिट रिकॉर्ड")}</Text>
          {history.length === 0 ? (
            <Text style={styles.metaText}>{tx("No events recorded yet.", "अभी कोई रिकॉर्ड उपलब्ध नहीं है।")}</Text>
          ) : (
            <View style={{ gap: 8 }}>
              {history.slice(0, 6).map((ev, idx) => {
                const pair = EVENT_LABELS[ev.action];
                const label = pair ? (hi ? pair[1] : pair[0]) : ev.action.replace(/_/g, " ");
                const dotColor =
                  ev.action === "approved"
                    ? GREEN
                    : ev.action === "rejected"
                      ? RED
                      : ev.action === "claimed" || ev.action === "correction_required"
                        ? BLUE
                        : YELLOW;
                return (
                  <View key={`${ev.action}-${ev.at}-${idx}`} style={[styles.auditItem, idx === 0 && styles.auditItemLatest]}>
                    <View style={[styles.auditDot, { backgroundColor: dotColor }]} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <View style={styles.auditTopRow}>
                        <Text style={styles.auditTitle}>{label}</Text>
                        <Text style={styles.auditTime}>{formatIstStamp(ev.at, language)}</Text>
                      </View>
                      <Text style={styles.auditActor}>
                        {(!locked && ev.actorName) || (ev.actorRole === "agent" ? tx("Agent", "एजेंट") : ev.actorRole || tx("Staff", "स्टाफ"))}
                      </Text>
                      {!locked && ev.notes ? <Text style={styles.auditNotes}>{ev.notes}</Text> : null}
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      </View>
    );
  };

  return (
    <View style={styles.screen}>
      {focused && <StatusBar style="light" />}
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 28 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          canAccess ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                void loadData({ silent: true });
                if (selectedId) void openRecord(selectedId);
              }}
              tintColor={YELLOW}
              colors={[NAVY]}
            />
          ) : undefined
        }
      >
        <View style={[styles.hero, { paddingTop: insets.top + 14 }]}>
          <AccountHeaderBackdrop top={insets.top - 52} />
          <View style={styles.heroInner}>
            <View style={styles.topline}>
              <TouchableOpacity
                style={styles.backBtn}
                onPress={handleBack}
                accessibilityLabel={tx("Go back", "वापस जाएं")}
              >
                <MaterialIcons name="arrow-back" size={21} color="#fff" />
              </TouchableOpacity>
              <BrandLockup />
              <TouchableOpacity
                style={styles.refreshBtn}
                onPress={() => {
                  void loadData({ silent: true });
                  if (selectedId) void openRecord(selectedId);
                }}
                accessibilityLabel={tx("Refresh KYC queue", "KYC कतार रीफ्रेश करें")}
              >
                {refreshing ? (
                  <ActivityIndicator size="small" color={NAVY} />
                ) : (
                  <MaterialIcons name="refresh" size={20} color={NAVY} />
                )}
              </TouchableOpacity>
            </View>
            <View style={styles.heroTextGroup}>
              <Text style={styles.eyebrow}>{tx("IDENTITY REVIEW", "पहचान सत्यापन")}</Text>
              <Text style={styles.title}>{tx("KYC Verification Desk", "KYC सत्यापन डेस्क")}</Text>
              <Text style={styles.subtitle}>
                {tx(
                  "Review Client and Agent submissions, claim requests, and verify uploaded ID documents.",
                  "क्लाइंट और एजेंट के KYC अनुरोध देखें, दावा करें और पहचान पत्र सत्यापित करें।"
                )}
              </Text>
            </View>
          </View>
        </View>

        {canAccess && !selectedId && (
          <View style={styles.statsWrap}>
            {statTiles.map((tile) => {
              const active = statusFilter === tile.id;
              return (
                <Pressable
                  key={tile.id}
                  style={[styles.statTile, active && styles.statTileActive]}
                  onPress={() => setStatusFilter(tile.id)}
                >
                  <View style={styles.statTopRow}>
                    <Text style={styles.statValue}>{tile.value}</Text>
                    <MaterialIcons name={tile.icon} size={18} color={tile.accent === YELLOW ? AMBER_INK : tile.accent} />
                  </View>
                  <Text style={styles.statLabel} numberOfLines={1}>
                    {tile.label}
                  </Text>
                  <View style={[styles.statBar, { backgroundColor: tile.accent }]} />
                </Pressable>
              );
            })}
          </View>
        )}

        <View style={[styles.content, (!canAccess || selectedId) && { paddingTop: 18 }]}>
          {!!error && (
            <FeedbackBanner
              variant="error"
              title={tx("Action required", "त्रुटि")}
              message={error}
              onDismiss={() => setError("")}
            />
          )}
          {!!banner && (
            <FeedbackBanner
              variant="success"
              title={tx("Updated", "अपडेट सफल")}
              message={banner}
              onDismiss={() => setBanner("")}
            />
          )}

          {!canAccess ? (
            <View style={styles.emptyCard}>
              <View style={styles.emptyIconCircle}>
                <MaterialIcons name="lock-outline" size={28} color={NAVY} />
              </View>
              <Text style={styles.cardTitle}>
                {tx("Verifier access required", "वेरिफायर अनुमति आवश्यक")}
              </Text>
              <Text style={[styles.metaText, { textAlign: "center" }]}>
                {tx(
                  "Sign in with an authorized verifier or admin account to review KYC requests.",
                  "KYC अनुरोधों की जांच के लिए वेरिफायर या एडमिन खाते से साइन इन करें।"
                )}
              </Text>
              <TouchableOpacity style={[styles.primaryBtn, { alignSelf: "stretch" }]} onPress={() => router.replace("/login")}>
                <Text style={styles.primaryBtnText}>{tx("Go to sign in", "साइन इन पर जाएं")}</Text>
              </TouchableOpacity>
            </View>
          ) : selectedId ? (
            renderDetailView()
          ) : (
            <View style={{ gap: 12 }}>
              <View style={styles.toolbar}>
                <View style={styles.searchRow}>
                  <View style={styles.searchBox}>
                    <MaterialIcons name="search" size={19} color={MUTED} />
                    <TextInput
                      style={styles.searchInput}
                      value={search}
                      onChangeText={setSearch}
                      onSubmitEditing={() => setAppliedSearch(search.trim())}
                      placeholder={tx("Search name, district or mobile…", "नाम, ज़िला या मोबाइल खोजें…")}
                      placeholderTextColor={MUTED}
                      returnKeyType="search"
                    />
                    {search.length > 0 && (
                      <TouchableOpacity
                        onPress={() => {
                          setSearch("");
                          setAppliedSearch("");
                        }}
                        accessibilityLabel={tx("Clear search", "खोज साफ़ करें")}
                      >
                        <MaterialIcons name="close" size={18} color={MUTED} />
                      </TouchableOpacity>
                    )}
                  </View>
                  <TouchableOpacity
                    style={styles.searchBtn}
                    onPress={() => setAppliedSearch(search.trim())}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.searchBtnText}>{tx("Go", "खोजें")}</Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.roleRow}>
                  {roleTabs.map((rt) => {
                    const active = roleFilter === rt.id;
                    const totalCount = summary.byRole?.[rt.id];
                    const pendingCount = summary.pendingByRole?.[rt.id] ?? 0;
                    return (
                      <Pressable
                        key={rt.id}
                        style={[styles.rolePill, active && styles.rolePillActive]}
                        onPress={() => setRoleFilter(rt.id)}
                      >
                        <Text
                          style={[styles.rolePillText, active && styles.rolePillTextActive]}
                          numberOfLines={1}
                        >
                          {rt.label}
                        </Text>
                        {typeof totalCount === "number" && (
                          <Text style={[styles.rolePillCount, active && styles.rolePillCountActive]}>
                            {totalCount}
                          </Text>
                        )}
                        {pendingCount > 0 && (
                          <View style={[styles.pendingDotPill, active && styles.pendingDotPillActive]}>
                            <Text style={[styles.pendingDotText, active && { color: NAVY }]}>
                              {pendingCount}
                            </Text>
                          </View>
                        )}
                      </Pressable>
                    );
                  })}
                </View>

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 8, paddingTop: 2 }}
                >
                  {statusTabs.map((tab) => {
                    const active = statusFilter === tab.id;
                    return (
                      <Pressable
                        key={tab.id}
                        onPress={() => setStatusFilter(tab.id)}
                        style={[styles.tabPill, active && styles.tabPillActive]}
                      >
                        <Text style={[styles.tabPillText, active && styles.tabPillTextActive]}>
                          {tab.label}
                        </Text>
                        <Text style={[styles.tabPillCount, active && { color: NAVY }]}>
                          {tab.count}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>

              <Text style={styles.countLine}>{countLabel}</Text>

              {loading ? (
                <View style={{ gap: 10 }}>
                  {[0, 1, 2].map((i) => (
                    <View key={i} style={styles.skeletonCard}>
                      <View style={styles.skeletonAvatar} />
                      <View style={{ flex: 1, gap: 8 }}>
                        <View style={[styles.skeletonLine, { width: "58%" }]} />
                        <View style={[styles.skeletonLine, { width: "80%", height: 11 }]} />
                      </View>
                    </View>
                  ))}
                </View>
              ) : error && records.length === 0 ? (
                <View style={styles.emptyCard}>
                  <MaterialIcons name="cloud-off" size={28} color={RED} />
                  <Text style={styles.cardTitle}>{tx("Unable to load queue", "कतार लोड नहीं हुई")}</Text>
                  <Text style={[styles.metaText, { textAlign: "center" }]}>{error}</Text>
                  <TouchableOpacity style={styles.primaryBtn} onPress={() => void loadData()}>
                    <Text style={styles.primaryBtnText}>{tx("Retry", "फिर कोशिश करें")}</Text>
                  </TouchableOpacity>
                </View>
              ) : records.length === 0 ? (
                <View style={styles.emptyCard}>
                  <View style={styles.emptyIconCircle}>
                    <MaterialIcons name="inbox" size={26} color={MUTED} />
                  </View>
                  <Text style={styles.cardTitle}>
                    {tx("No KYC submissions here", "इस टैब में कोई KYC नहीं है")}
                  </Text>
                  <Text style={[styles.metaText, { textAlign: "center" }]}>
                    {roleFilter === "agent"
                      ? tx("No Agent KYC requests match the current filter.", "इस फ़िल्टर में कोई एजेंट KYC नहीं मिला।")
                      : roleFilter === "user"
                        ? tx("No Client KYC requests match the current filter.", "इस फ़िल्टर में कोई क्लाइंट KYC नहीं मिला।")
                        : tx("Try switching status tab or clearing your search.", "दूसरा टैब चुनें या खोज साफ़ करें।")}
                  </Text>
                  {(roleFilter !== "all" || statusFilter !== "pending" || appliedSearch) && (
                    <TouchableOpacity style={styles.secondaryBtn} onPress={clearFilters}>
                      <Text style={styles.secondaryBtnText}>{tx("Clear filters", "फ़िल्टर साफ़ करें")}</Text>
                    </TouchableOpacity>
                  )}
                </View>
              ) : (
                records.map((rec) => {
                  const name = getApplicantName(rec, language);
                  const role = getApplicantRole(rec);
                  const locked = isLockedForViewer(rec, user?.id);
                  const mine = Boolean(rec.kycAssignedVerifierId) && rec.kycAssignedVerifierId === user?.id;
                  const statusKey = rec.kycStatus === "pending" && mine ? "assigned" : rec.kycStatus;
                  const meta = STATUS_META[statusKey] || STATUS_META.pending;
                  const details = locked ? undefined : rec.kycDetails;

                  return (
                    <Pressable
                      key={rec._id}
                      style={({ pressed }) => [
                        styles.queueCard,
                        { borderLeftColor: meta.color },
                        pressed && { opacity: 0.92, transform: [{ scale: 0.99 }] },
                      ]}
                      onPress={() => openRecord(rec._id)}
                    >
                      <View style={styles.queueCardTop}>
                        <View style={[styles.avatar, role === "agent" ? styles.avatarAgent : styles.avatarUser]}>
                          <Text style={[styles.avatarText, role === "agent" ? { color: BLUE } : { color: AMBER_INK }]}>
                            {getInitials(name)}
                          </Text>
                        </View>
                        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                          <Text style={styles.cardTitle} numberOfLines={2}>
                            {name}
                          </Text>
                          <View style={styles.subtitleRow}>
                            {locked && <MaterialIcons name="lock-outline" size={13} color={MUTED} />}
                            <Text style={styles.metaText} numberOfLines={1}>
                              {details
                                ? `${kycDocumentLabel(details.documentType, hi)}${details.documentLast4 ? ` · ••••${details.documentLast4}` : ""}`
                                : tx("Claim to inspect ID & contact", "ID व संपर्क देखने के लिए दावा करें")}
                            </Text>
                          </View>
                        </View>
                        <MaterialIcons name="chevron-right" size={22} color={MUTED} />
                      </View>

                      <View style={styles.badgeRow}>
                        <View style={[styles.roleBadge, role === "agent" ? styles.roleBadgeAgent : styles.roleBadgeUser]}>
                          <Text style={[styles.roleBadgeText, role === "agent" ? { color: BLUE } : { color: "#536174" }]}>
                            {role === "agent" ? tx("Agent", "एजेंट") : tx("Client", "क्लाइंट")}
                          </Text>
                        </View>
                        <View style={[styles.statusBadge, { backgroundColor: meta.bg }]}>
                          <Text style={[styles.statusBadgeText, { color: meta.ink }]}>
                            {hi ? meta.hi : meta.en}
                          </Text>
                        </View>
                        {details?.district ? (
                          <View style={styles.fileChip}>
                            <MaterialIcons name="location-on" size={12} color={MUTED} />
                            <Text style={styles.fileChipText}>{details.district}</Text>
                          </View>
                        ) : null}
                      </View>

                      <View style={styles.queueCardFooter}>
                        <Text style={styles.footerMeta}>
                          {rec.kycDocumentsCount} {rec.kycDocumentsCount === 1 ? tx("file", "फ़ाइल") : tx("files", "फ़ाइलें")}
                        </Text>
                        <Text style={styles.footerMeta}>
                          {formatIstStamp(rec.kycSubmittedAt || rec.createdAt, language)}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })
              )}

              {nextCursor ? (
                <TouchableOpacity
                  style={styles.secondaryBtn}
                  disabled={loadingMore}
                  onPress={async () => {
                    if (!nextCursor || loadingMore) return;
                    const seq = queueSeqRef.current;
                    setLoadingMore(true);
                    try {
                      const res = await kycService.listQueue({
                        status: statusFilter,
                        role: roleFilter === "all" ? undefined : roleFilter,
                        search: appliedSearch || undefined,
                        cursor: nextCursor,
                        limit: 25,
                      });
                      if (seq !== queueSeqRef.current) return;
                      setRecords((prev) => [
                        ...prev,
                        ...res.items.filter((item) => !prev.some((existing) => existing._id === item._id)),
                      ]);
                      setNextCursor(res.nextCursor);
                    } catch (err: any) {
                      if (seq === queueSeqRef.current) {
                        setError(readableError(err, "Could not load more records.", "और रिकॉर्ड लोड नहीं हो सके।"));
                      }
                    } finally {
                      setLoadingMore(false);
                    }
                  }}
                >
                  <Text style={styles.secondaryBtnText}>
                    {loadingMore ? tx("Loading…", "लोड हो रहा है…") : tx("Load more", "और दिखाएं")}
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          )}
        </View>
      </ScrollView>
      <AccountArtworkFooter />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: CREAM },
  hero: {
    backgroundColor: NAVY,
    paddingHorizontal: 18,
    paddingBottom: 56,
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
    overflow: "hidden",
  },
  heroInner: { width: "100%", maxWidth: 820, alignSelf: "center", gap: 14 },
  topline: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  refreshBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: YELLOW,
    alignItems: "center",
    justifyContent: "center",
  },
  heroTextGroup: { paddingTop: 10, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.14)", gap: 5 },
  eyebrow: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1.4,
    color: YELLOW,
  },
  title: { fontFamily: "Fraunces", fontSize: 28, lineHeight: 34, color: "#fff" },
  subtitle: { fontSize: 13.5, color: "#C5D0E4", lineHeight: 19 },
  statsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    paddingHorizontal: 14,
    marginTop: -36,
    maxWidth: 820,
    width: "100%",
    alignSelf: "center",
  },
  statTile: {
    flexGrow: 1,
    flexBasis: "46%",
    backgroundColor: "#fff",
    borderRadius: 20,
    padding: 14,
    borderWidth: 2,
    borderColor: "transparent",
    shadowColor: NAVY,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 3,
    gap: 4,
  },
  statTileActive: { borderColor: NAVY },
  statTopRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  statValue: { fontFamily: "Fraunces", fontSize: 26, lineHeight: 30, color: NAVY },
  statLabel: { fontSize: 12.5, fontWeight: "600", color: MUTED },
  statBar: { height: 4, borderRadius: 99, marginTop: 4 },
  content: { width: "100%", maxWidth: 820, alignSelf: "center", paddingHorizontal: 14, paddingTop: 14, gap: 12 },
  toolbar: {
    backgroundColor: YELLOW_BAR,
    borderRadius: 24,
    padding: 12,
    borderWidth: 1,
    borderColor: LINE,
    gap: 10,
  },
  searchRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  searchBox: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#fff",
    borderWidth: 1.5,
    borderColor: LINE,
    borderRadius: 999,
    paddingHorizontal: 14,
    minHeight: 46,
  },
  searchInput: { flex: 1, fontSize: 14, color: NAVY, paddingVertical: 8 },
  searchBtn: {
    backgroundColor: NAVY,
    borderRadius: 999,
    paddingHorizontal: 18,
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
  },
  searchBtnText: { color: "#fff", fontWeight: "700", fontSize: 14 },
  roleRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: LINE,
  },
  rolePill: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    backgroundColor: "#fff",
    borderWidth: 1.5,
    borderColor: LINE,
    borderRadius: 999,
    paddingHorizontal: 13,
    minHeight: 40,
  },
  rolePillActive: { backgroundColor: NAVY, borderColor: NAVY },
  rolePillText: { fontSize: 12.5, fontWeight: "700", color: NAVY },
  rolePillTextActive: { color: "#fff" },
  rolePillCount: { fontSize: 12, fontWeight: "700", color: MUTED },
  rolePillCountActive: { color: "rgba(255,255,255,0.8)" },
  pendingDotPill: {
    backgroundColor: YELLOW_SOFT,
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  pendingDotPillActive: { backgroundColor: YELLOW },
  pendingDotText: { fontSize: 11, fontWeight: "800", color: AMBER_INK },
  tabPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#fff",
    borderWidth: 1.5,
    borderColor: LINE,
    borderRadius: 999,
    paddingHorizontal: 13,
    minHeight: 40,
  },
  tabPillActive: { backgroundColor: YELLOW, borderColor: YELLOW },
  tabPillText: { fontSize: 12.5, fontWeight: "700", color: NAVY },
  tabPillTextActive: { color: NAVY },
  tabPillCount: { fontSize: 12, fontWeight: "700", color: MUTED },
  countLine: { fontSize: 13, fontWeight: "600", color: MUTED, paddingHorizontal: 4 },
  queueCard: {
    backgroundColor: "#fff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: LINE,
    borderLeftWidth: 5,
    padding: 14,
    gap: 10,
    shadowColor: NAVY,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
  },
  queueCardTop: { flexDirection: "row", alignItems: "center", gap: 11 },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarAgent: { backgroundColor: BLUE_SOFT },
  avatarUser: { backgroundColor: YELLOW_SOFT },
  avatarText: { fontSize: 15, fontWeight: "800" },
  cardTitle: { fontSize: 16, fontWeight: "800", color: NAVY },
  subtitleRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  metaText: { fontSize: 12.5, color: MUTED, lineHeight: 18 },
  badgeRow: { flexDirection: "row", flexWrap: "wrap", gap: 7, alignItems: "center" },
  roleBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  roleBadgeAgent: { backgroundColor: BLUE_SOFT },
  roleBadgeUser: { backgroundColor: TILE, borderWidth: 1, borderColor: LINE },
  roleBadgeText: { fontSize: 11.5, fontWeight: "700" },
  statusBadge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  statusBadgeText: { fontSize: 11.5, fontWeight: "700" },
  fileChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: TILE,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  fileChipText: { fontSize: 11.5, fontWeight: "600", color: "#536174" },
  queueCardFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 9,
    borderTopWidth: 1,
    borderTopColor: LINE,
  },
  footerMeta: { fontSize: 12, color: MUTED, fontWeight: "500" },
  skeletonCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#fff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: LINE,
    padding: 16,
  },
  skeletonAvatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: TILE },
  skeletonLine: { height: 14, borderRadius: 7, backgroundColor: TILE },
  emptyCard: {
    backgroundColor: "#fff",
    borderRadius: 24,
    borderWidth: 1,
    borderColor: LINE,
    padding: 24,
    alignItems: "center",
    gap: 10,
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: YELLOW_SOFT,
    alignItems: "center",
    justifyContent: "center",
  },
  backToListBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    backgroundColor: "#fff",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: LINE,
    paddingHorizontal: 14,
    minHeight: 42,
  },
  backToListText: { fontWeight: "700", color: NAVY, fontSize: 13.5 },
  detailCard: {
    backgroundColor: "#fff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: LINE,
    padding: 16,
    gap: 12,
  },
  detailHeaderRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  detailTitle: { fontFamily: "Fraunces", fontSize: 23, lineHeight: 28, color: NAVY },
  trail: {
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: TILE,
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 8,
  },
  trailStep: { flex: 1, alignItems: "center", gap: 5 },
  trailDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: LINE,
    alignItems: "center",
    justifyContent: "center",
  },
  trailDotDone: { backgroundColor: YELLOW },
  trailDotText: { fontSize: 12, fontWeight: "800", color: MUTED },
  trailLabel: { fontSize: 11, color: MUTED, fontWeight: "600" },
  claimBox: {
    backgroundColor: YELLOW_SOFT,
    borderWidth: 1.5,
    borderColor: YELLOW,
    borderRadius: 18,
    padding: 14,
    gap: 10,
  },
  claimTitle: { fontFamily: "Fraunces", fontSize: 17, color: NAVY },
  claimSub: { fontSize: 12.5, color: AMBER_INK, lineHeight: 18 },
  lockBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: YELLOW_SOFT,
    borderRadius: 14,
    padding: 12,
  },
  lockBannerText: { flex: 1, fontSize: 13, fontWeight: "700", color: AMBER_INK },
  lockedPanel: {
    backgroundColor: "#fff",
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: LINE,
    borderStyle: "dashed",
    padding: 24,
    alignItems: "center",
    gap: 8,
  },
  lockIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: TILE,
    alignItems: "center",
    justifyContent: "center",
  },
  lockHeading: { fontFamily: "Fraunces", fontSize: 18, color: NAVY, textAlign: "center" },
  lockBody: { fontSize: 13, color: MUTED, textAlign: "center", lineHeight: 19 },
  sectionHeading: { fontFamily: "Fraunces", fontSize: 18, color: NAVY },
  sectionHeaderRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  progressCount: { fontSize: 13, fontWeight: "800", color: NAVY },
  progressTrack: { height: 8, borderRadius: 99, backgroundColor: TILE, overflow: "hidden" },
  progressFill: { height: "100%", backgroundColor: YELLOW, borderRadius: 99 },
  kvGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  kvTile: {
    flexGrow: 1,
    flexBasis: "46%",
    backgroundColor: TILE,
    borderRadius: 14,
    padding: 11,
    gap: 2,
  },
  kvTileFull: { backgroundColor: TILE, borderRadius: 14, padding: 11, gap: 2 },
  kvKey: { fontSize: 11.5, fontWeight: "700", color: MUTED },
  kvVal: { fontSize: 13.5, fontWeight: "700", color: NAVY },
  docRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: TILE,
    borderRadius: 14,
    padding: 10,
    gap: 8,
  },
  docIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  docName: { fontSize: 13.5, fontWeight: "700", color: NAVY },
  docBtnSoft: {
    backgroundColor: YELLOW_SOFT,
    borderRadius: 999,
    paddingHorizontal: 13,
    minHeight: 38,
    justifyContent: "center",
  },
  docBtnSoftText: { fontSize: 12.5, fontWeight: "700", color: NAVY },
  docBtnNavy: {
    backgroundColor: NAVY,
    borderRadius: 999,
    paddingHorizontal: 13,
    minHeight: 38,
    justifyContent: "center",
  },
  docBtnNavyText: { fontSize: 12.5, fontWeight: "700", color: "#fff" },
  previewBox: {
    gap: 8,
    padding: 12,
    borderRadius: 16,
    backgroundColor: TILE,
    borderWidth: 1,
    borderColor: LINE,
  },
  previewHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  previewTitle: { fontSize: 12.5, fontWeight: "700", color: GREEN },
  previewCloseBtn: { flexDirection: "row", alignItems: "center", gap: 3, padding: 4 },
  previewImage: { width: "100%", height: 240, borderRadius: 12, backgroundColor: "#fff" },
  checkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: TILE,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    minHeight: 44,
  },
  checkRowDone: { backgroundColor: GREEN_SOFT },
  checkLabel: { flex: 1, fontSize: 13.5, color: NAVY, fontWeight: "600" },
  inputLabel: { fontSize: 12, fontWeight: "700", color: MUTED },
  input: {
    backgroundColor: TILE,
    borderWidth: 1.5,
    borderColor: LINE,
    borderRadius: 14,
    padding: 12,
    fontSize: 14,
    color: NAVY,
  },
  primaryBtn: {
    backgroundColor: YELLOW,
    borderRadius: 999,
    minHeight: 46,
    paddingHorizontal: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtnText: { color: NAVY, fontWeight: "800", fontSize: 14.5 },
  secondaryBtn: {
    flexDirection: "row",
    gap: 6,
    backgroundColor: "#fff",
    borderWidth: 1.5,
    borderColor: LINE,
    borderRadius: 999,
    minHeight: 46,
    paddingHorizontal: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryBtnText: { color: NAVY, fontWeight: "700", fontSize: 14 },
  decisionApproveBtn: {
    flexDirection: "row",
    gap: 8,
    backgroundColor: GREEN,
    borderRadius: 999,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  decisionAltBtn: {
    flex: 1,
    borderRadius: 999,
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
  },
  btnDisabled: { opacity: 0.45 },
  auditItem: {
    flexDirection: "row",
    gap: 10,
    backgroundColor: TILE,
    borderRadius: 14,
    padding: 12,
  },
  auditItemLatest: { backgroundColor: YELLOW_SOFT },
  auditDot: { width: 10, height: 10, borderRadius: 5, marginTop: 5 },
  auditTopRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" },
  auditTitle: { fontSize: 13.5, fontWeight: "800", color: NAVY },
  auditTime: { fontSize: 11.5, color: MUTED, fontWeight: "500" },
  auditActor: { fontSize: 12, color: "#536174", fontWeight: "600" },
  auditNotes: { fontSize: 12.5, color: NAVY, marginTop: 2, lineHeight: 18 },
});
