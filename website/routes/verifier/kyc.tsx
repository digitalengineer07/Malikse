import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import { MaterialIcons } from "@/web/icons";
import { useFocusEffect, useRouter } from "@/web/navigation";
import AppHeader from "../../components/AppHeader";
import WebFooter from "../../components/WebFooter";
import { FONT_BODY, FONT_DISPLAY, FONT_NUMERIC, premiumStyles } from "../../constants/typography";
import {
  kycDocumentLabel,
  kycService,
  type KycChecklist,
  type KycDecision,
  type KycQueueStatus,
  type KycQueueSummary,
  type KycReviewRecord,
} from "../../src/services/kycService";
import { useAuthStore } from "../../src/store/authStore";

const C = {
  bg: "#F7F4EC",
  bgSoft: "#FCF9F1",
  navy: "#14263E",
  navySoft: "#1C3556",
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

const EMPTY_CHECKLIST: KycChecklist = {
  detailsMatch: false,
  documentLegible: false,
  photoVisible: false,
  addressConsistent: false,
};

const CHECKLIST_ITEMS: { key: keyof KycChecklist; label: string }[] = [
  { key: "detailsMatch", label: "Full legal name and Date of Birth match the attached ID" },
  { key: "documentLegible", label: "Document type & ID reference digits match the uploaded file" },
  { key: "photoVisible", label: "ID scan is sharp, full-frame, uncropped, and clearly readable" },
  { key: "addressConsistent", label: "Residential address, district, and pincode are consistent" },
];

const QUEUE_TABS: { id: KycQueueStatus; label: string }[] = [
  { id: "pending", label: "Pending Queue" },
  { id: "assigned", label: "Assigned to Me" },
  { id: "approved", label: "Approved" },
  { id: "correction_required", label: "Corrections" },
  { id: "rejected", label: "Declined" },
  { id: "all", label: "All Records" },
];

function statusStyle(status?: string) {
  switch (status) {
    case "approved":
      return { label: "Verified", bg: C.greenBg, text: C.green };
    case "pending":
      return { label: "Pending Review", bg: C.amberBg, text: C.amber };
    case "correction_required":
      return { label: "Correction Needed", bg: "#FFEDD5", text: "#C2410C" };
    case "rejected":
      return { label: "Declined", bg: C.dangerBg, text: C.danger };
    default:
      return { label: status || "Not Submitted", bg: C.bgSoft, text: C.muted };
  }
}

function formatDate(value?: string) {
  if (!value) return "—";
  try {
    const d = new Date(value);
    return Number.isNaN(d.getTime())
      ? value
      : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  } catch {
    return value;
  }
}

export default function VerifierKycQueuePage() {
  const router = useRouter();
  const { user, authState } = useAuthStore();
  const { width } = useWindowDimensions();

  const isMobile = width < 640;
  const isTablet = width >= 640 && width < 1024;
  const isDesktop = width >= 1024;

  const canAccess =
    authState === "AUTHENTICATED" &&
    Boolean(user?.id) &&
    (user?.role === "verifier" || user?.role === "admin");

  const [statusFilter, setStatusFilter] = useState<KycQueueStatus>("pending");
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");

  const [summary, setSummary] = useState<KycQueueSummary>({
    unassignedPending: 0,
    assignedToMe: 0,
    approved: 0,
    correctionRequired: 0,
    rejected: 0,
  });
  const [records, setRecords] = useState<KycReviewRecord[]>([]);
  const [nextCursor, setNextCursor] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedRecord, setSelectedRecord] = useState<KycReviewRecord | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [checklist, setChecklist] = useState<KycChecklist>({ ...EMPTY_CHECKLIST });
  const [notes, setNotes] = useState("");
  const [signature, setSignature] = useState(user?.name || "");
  const [busyAction, setBusyAction] = useState(false);

  const [previewDoc, setPreviewDoc] = useState<{
    fileId: string;
    blobUrl: string;
    mimeType: string;
    revoke: () => void;
    index: number;
  } | null>(null);
  const previewRevokeRef = useRef<(() => void) | null>(null);
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null);

  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const clearPreview = useCallback(() => {
    if (previewRevokeRef.current) {
      previewRevokeRef.current();
      previewRevokeRef.current = null;
    }
    setPreviewDoc(null);
  }, []);

  useEffect(() => {
    if (!canAccess) {
      clearPreview();
      setSelectedId(null);
      setSelectedRecord(null);
      setRecords([]);
      setNotes("");
    }
  }, [canAccess, clearPreview]);

  useEffect(() => {
    return () => {
      if (previewRevokeRef.current) {
        previewRevokeRef.current();
        previewRevokeRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (user?.name && !signature) setSignature(user.name);
  }, [user?.name, signature]);

  const loadSummary = useCallback(async () => {
    if (!canAccess) return;
    try {
      const data = await kycService.getQueueSummary();
      setSummary(data);
    } catch {}
  }, [canAccess]);

  const loadQueue = useCallback(
    async (opts?: { preserveSelection?: boolean }) => {
      if (!canAccess) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setError("");
      try {
        const res = await kycService.listQueue({
          status: statusFilter,
          search: appliedSearch || undefined,
          limit: 30,
        });
        setRecords(res.items);
        setNextCursor(res.nextCursor);
        if (!opts?.preserveSelection) {
          if (isDesktop && res.items.length > 0) {
            setSelectedId(res.items[0]._id);
          } else {
            setSelectedId(null);
            setSelectedRecord(null);
          }
        }
      } catch (err: any) {
        setError(err?.response?.data?.message || "Could not load KYC queue");
      } finally {
        setLoading(false);
      }
    },
    [canAccess, statusFilter, appliedSearch, isDesktop]
  );

  useFocusEffect(
    useCallback(() => {
      void loadSummary();
      void loadQueue();
      return () => {
        clearPreview();
      };
    }, [loadSummary, loadQueue, clearPreview])
  );

  const loadRecordDetail = useCallback(
    async (id: string) => {
      setLoadingDetail(true);
      clearPreview();
      try {
        const rec = await kycService.getRecord(id);
        setSelectedRecord(rec);
        setChecklist({ ...EMPTY_CHECKLIST });
        setNotes("");
      } catch (err: any) {
        setError(err?.response?.data?.message || "Could not load KYC details");
      } finally {
        setLoadingDetail(false);
      }
    },
    [clearPreview]
  );

  useEffect(() => {
    if (selectedId && canAccess) {
      void loadRecordDetail(selectedId);
    }
  }, [selectedId, canAccess, loadRecordDetail]);

  const handleLoadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await kycService.listQueue({
        status: statusFilter,
        search: appliedSearch || undefined,
        cursor: nextCursor,
        limit: 30,
      });
      setRecords((prev) => [...prev, ...res.items]);
      setNextCursor(res.nextCursor);
    } catch (err: any) {
      setError(err?.response?.data?.message || "Could not load more records");
    } finally {
      setLoadingMore(false);
    }
  };

  const handleClaim = async (record: KycReviewRecord) => {
    setBusyAction(true);
    setError("");
    setSuccessMsg("");
    try {
      const updated = await kycService.claimRecord(record._id);
      setSelectedRecord(updated);
      setChecklist({ ...EMPTY_CHECKLIST });
      setNotes("");
      setSuccessMsg(`Claimed ${updated.kycDetails?.fullName || updated.name} for verification.`);
      await Promise.all([loadSummary(), loadQueue({ preserveSelection: true })]);
    } catch (err: any) {
      setError(err?.response?.data?.message || "Could not claim KYC request");
    } finally {
      setBusyAction(false);
    }
  };

  const handleRelease = async (record: KycReviewRecord) => {
    setBusyAction(true);
    setError("");
    setSuccessMsg("");
    try {
      const updated = await kycService.releaseRecord(record._id);
      setSelectedRecord(updated);
      clearPreview();
      setSuccessMsg("Released KYC record back to the unassigned queue.");
      await Promise.all([loadSummary(), loadQueue({ preserveSelection: true })]);
    } catch (err: any) {
      setError(err?.response?.data?.message || "Could not release KYC claim");
    } finally {
      setBusyAction(false);
    }
  };

  const handleDecision = async (record: KycReviewRecord, decision: KycDecision) => {
    setError("");
    setSuccessMsg("");
    if (notes.trim().length < 10) {
      setError("Enter verification notes or reason (at least 10 characters).");
      return;
    }
    if (signature.trim().length < 2) {
      setError("Enter your name as reviewer signature.");
      return;
    }
    if (decision === "approve" && CHECKLIST_ITEMS.some((item) => !checklist[item.key])) {
      setError("Verify and tick all 4 checklist items before approving user KYC.");
      return;
    }

    setBusyAction(true);
    try {
      const updated = await kycService.submitDecision(record._id, {
        decision,
        notes: notes.trim(),
        signature: signature.trim(),
        checklist,
      });
      setSelectedRecord(updated);
      clearPreview();
      setNotes("");
      setChecklist({ ...EMPTY_CHECKLIST });
      setSuccessMsg(
        decision === "approve"
          ? `Approved KYC for ${updated.kycDetails?.fullName || updated.name}. User is now verified.`
          : decision === "correction"
            ? `Returned KYC for corrections to ${updated.kycDetails?.fullName || updated.name}.`
            : `Declined KYC for ${updated.kycDetails?.fullName || updated.name}.`
      );
      await Promise.all([loadSummary(), loadQueue({ preserveSelection: true })]);
    } catch (err: any) {
      setError(err?.response?.data?.message || "Failed to save KYC decision");
    } finally {
      setBusyAction(false);
    }
  };

  const openDocument = async (fileId: string, idx: number, mode: "preview" | "tab") => {
    setLoadingPreviewId(fileId);
    setError("");
    try {
      const docBlob = await kycService.fetchDocumentBlob(fileId);
      if (mode === "tab") {
        if (typeof window !== "undefined") {
          const opened = window.open(docBlob.blobUrl, "_blank", "noopener,noreferrer");
          if (!opened) {
            docBlob.revoke();
            setError("Pop-up blocked by browser. Use inline Preview or allow pop-ups for this site.");
            return;
          }
          setTimeout(() => docBlob.revoke(), 60_000);
        }
        return;
      }
      clearPreview();
      previewRevokeRef.current = docBlob.revoke;
      setPreviewDoc({
        fileId,
        blobUrl: docBlob.blobUrl,
        mimeType: docBlob.mimeType,
        revoke: docBlob.revoke,
        index: idx,
      });
    } catch (err: any) {
      setError(err?.response?.data?.message || "Could not open KYC document securely");
    } finally {
      setLoadingPreviewId(null);
    }
  };

  if (!canAccess) {
    return (
      <View style={styles.screen}>
        <AppHeader showBack={true} fallbackRoute="/verifier/dashboard" />
        <View style={styles.accessWrap}>
          <View style={styles.accessPanel}>
            <View style={styles.goldIconTile}>
              <MaterialIcons name="lock-outline" size={24} color={C.navy} />
            </View>
            <Text style={styles.accessTitle}>Verifier sign in required</Text>
            <Text style={styles.accessSubtitle}>
              Only authorized Verifier and Admin accounts can inspect and approve user KYC submissions.
            </Text>
            <TouchableOpacity style={styles.navyBtn} onPress={() => router.replace("/login")}>
              <Text style={styles.navyBtnLabel}>Go to sign in</Text>
            </TouchableOpacity>
          </View>
        </View>
        <WebFooter />
      </View>
    );
  }

  const containerStyle = {
    width: "100%" as const,
    maxWidth: 1180,
    alignSelf: "center" as const,
    paddingHorizontal: isMobile ? 16 : isTablet ? 20 : 28,
  };

  const showDetailOnlyOnSmall = !isDesktop && Boolean(selectedId);
  const claimedByMe =
    Boolean(selectedRecord?.kycAssignedVerifierId) &&
    selectedRecord?.kycAssignedVerifierId === user?.id;
  const canDecide =
    selectedRecord?.kycStatus === "pending" &&
    (claimedByMe || user?.role === "admin");

  const summaryTiles: {
    key: string;
    filter: KycQueueStatus;
    label: string;
    value: number;
    icon: React.ComponentProps<typeof MaterialIcons>["name"];
  }[] = [
    {
      key: "pending",
      filter: "pending",
      label: "Pending Queue",
      value: summary.unassignedPending,
      icon: "pending-actions",
    },
    {
      key: "assigned",
      filter: "assigned",
      label: "Assigned to Me",
      value: summary.assignedToMe,
      icon: "assignment-ind",
    },
    {
      key: "approved",
      filter: "approved",
      label: "Approved KYC",
      value: summary.approved,
      icon: "verified-user",
    },
    {
      key: "correction_required",
      filter: "correction_required",
      label: "Needs Update",
      value: summary.correctionRequired + summary.rejected,
      icon: "rule",
    },
  ];

  return (
    <View style={styles.screen}>
      <AppHeader showBack={false} showNavLinks={true} showPostPropertyBtn={false} />

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1, justifyContent: "space-between" }}
        keyboardShouldPersistTaps="handled"
      >
        <View>
          {/* Deep Navy Header Band */}
          <View
            style={[
              styles.heroBand,
              {
                paddingTop: isMobile ? 20 : 28,
                paddingBottom: isMobile ? 48 : 58,
              },
            ]}
          >
            <View style={containerStyle}>
              <View style={styles.heroTopRow}>
                <TouchableOpacity
                  style={styles.backPill}
                  onPress={() =>
                    router.push(user?.role === "admin" ? "/admin/dashboard" : "/verifier/dashboard")
                  }
                >
                  <MaterialIcons name="arrow-back" size={16} color={C.white} />
                  <Text style={styles.backPillText}>Verifier dashboard</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.refreshGoldPill}
                  onPress={() => {
                    void loadSummary();
                    void loadQueue({ preserveSelection: true });
                    if (selectedId) void loadRecordDetail(selectedId);
                  }}
                >
                  <MaterialIcons name="refresh" size={16} color={C.navy} />
                  <Text style={styles.refreshGoldText}>Refresh</Text>
                </TouchableOpacity>
              </View>

              <Text style={[styles.heroTitle, isMobile && { fontSize: 26, lineHeight: 32 }]}>
                KYC Verification Desk
              </Text>
              <Text style={styles.heroSubtitle}>
                Claim submitted identity records, compare applicant details against attached ID documents, and approve or return for correction.
              </Text>
            </View>
          </View>

          {/* Floating 4-Column Summary Strip */}
          <View style={[containerStyle, { marginTop: isMobile ? -28 : -36, zIndex: 20 }]}>
            <View style={styles.kpiStrip}>
              {summaryTiles.map((tile, idx) => {
                const active = statusFilter === tile.filter;
                return (
                  <Pressable
                    key={tile.key}
                    onPress={() => setStatusFilter(tile.filter)}
                    style={({ hovered }: any) => ({
                      width: isDesktop ? "25%" : "50%",
                      flexDirection: isMobile ? "column" : "row",
                      alignItems: "center",
                      justifyContent: isMobile ? "center" : "flex-start",
                      gap: isMobile ? 6 : 12,
                      paddingHorizontal: isMobile ? 10 : 16,
                      paddingVertical: isDesktop ? 12 : 14,
                      borderRightWidth: isDesktop ? (idx < 3 ? 1 : 0) : idx % 2 === 0 ? 1 : 0,
                      borderRightColor: C.border,
                      borderBottomWidth: !isDesktop && idx < 2 ? 1 : 0,
                      borderBottomColor: C.border,
                      backgroundColor: active
                        ? "#FCF7E8"
                        : Platform.OS === "web" && hovered
                          ? C.bgSoft
                          : "transparent",
                      cursor: "pointer",
                    })}
                  >
                    <View style={styles.goldIconTile}>
                      <MaterialIcons name={tile.icon} size={20} color={C.navy} />
                    </View>
                    <View style={{ alignItems: isMobile ? "center" : "flex-start", minWidth: 0 }}>
                      <Text style={styles.kpiValue}>{tile.value}</Text>
                      <Text style={styles.kpiLabel} numberOfLines={1}>
                        {tile.label}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Main Workspace */}
          <View style={[containerStyle, { paddingVertical: isMobile ? 18 : 26, gap: 16 }]}>
            {error ? (
              <View style={styles.alertError}>
                <MaterialIcons name="error-outline" size={18} color={C.danger} />
                <Text style={styles.alertErrorText}>{error}</Text>
                <TouchableOpacity onPress={() => setError("")}>
                  <MaterialIcons name="close" size={16} color={C.danger} />
                </TouchableOpacity>
              </View>
            ) : null}

            {successMsg ? (
              <View style={styles.alertSuccess}>
                <MaterialIcons name="check-circle" size={18} color={C.green} />
                <Text style={styles.alertSuccessText}>{successMsg}</Text>
                <TouchableOpacity onPress={() => setSuccessMsg("")}>
                  <MaterialIcons name="close" size={16} color={C.green} />
                </TouchableOpacity>
              </View>
            ) : null}

            {/* Search & Filter Toolbar */}
            {!showDetailOnlyOnSmall && (
              <View style={styles.toolbarCard}>
                <View style={styles.searchRow}>
                  <MaterialIcons name="search" size={18} color={C.muted} />
                  <TextInput
                    style={styles.searchInput}
                    value={search}
                    onChangeText={setSearch}
                    onSubmitEditing={() => setAppliedSearch(search.trim())}
                    placeholder="Search applicant name, district, mobile, or last 4 digits…"
                    placeholderTextColor="rgba(20,38,62,0.45)"
                  />
                  {search ? (
                    <TouchableOpacity
                      onPress={() => {
                        setSearch("");
                        setAppliedSearch("");
                      }}
                    >
                      <MaterialIcons name="close" size={16} color={C.muted} />
                    </TouchableOpacity>
                  ) : null}
                  <TouchableOpacity
                    style={styles.searchGoBtn}
                    onPress={() => setAppliedSearch(search.trim())}
                  >
                    <Text style={styles.searchGoText}>Filter</Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.tabsRow}>
                  {QUEUE_TABS.map((tab) => {
                    const active = statusFilter === tab.id;
                    return (
                      <Pressable
                        key={tab.id}
                        onPress={() => setStatusFilter(tab.id)}
                        style={[styles.tabChip, active && styles.tabChipActive]}
                      >
                        <Text style={[styles.tabChipText, active && styles.tabChipTextActive]}>
                          {tab.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            )}

            {/* Responsive Master-Detail Split Grid */}
            <View style={[styles.workspaceRow, isDesktop && styles.workspaceRowDesktop]}>
              {/* Left Pane: Queue List */}
              {!showDetailOnlyOnSmall && (
                <View style={[styles.queueCol, isDesktop && styles.queueColDesktop]}>
                  {loading ? (
                    <View style={styles.centerBox}>
                      <ActivityIndicator size="large" color={C.navy} />
                      <Text style={styles.mutedText}>Loading KYC submissions…</Text>
                    </View>
                  ) : records.length === 0 ? (
                    <View style={styles.emptyCard}>
                      <View style={styles.goldIconTile}>
                        <MaterialIcons name="inbox" size={22} color={C.navy} />
                      </View>
                      <Text style={styles.emptyTitle}>No KYC records here</Text>
                      <Text style={styles.mutedText}>
                        Try switching queue tabs or clearing your search filter.
                      </Text>
                    </View>
                  ) : (
                    <>
                      {records.map((rec) => {
                        const isSelected = selectedId === rec._id;
                        const st = statusStyle(rec.kycStatus);
                        const displayName = rec.kycDetails?.fullName || rec.name || "Applicant";
                        return (
                          <Pressable
                            key={rec._id}
                            onPress={() => setSelectedId(rec._id)}
                            style={[styles.queueCard, isSelected && styles.queueCardSelected]}
                          >
                            <View style={styles.queueCardTop}>
                              <View style={styles.avatar}>
                                <Text style={styles.avatarText}>
                                  {displayName.charAt(0).toUpperCase()}
                                </Text>
                              </View>
                              <View style={{ flex: 1, minWidth: 0 }}>
                                <Text style={styles.queueName} numberOfLines={1}>
                                  {displayName}
                                </Text>
                                <Text style={styles.queueMeta} numberOfLines={1}>
                                  {rec.kycDetails?.documentType
                                    ? kycDocumentLabel(rec.kycDetails.documentType)
                                    : "Documents uploaded"}
                                  {rec.kycDetails?.documentLast4
                                    ? ` · ••••${rec.kycDetails.documentLast4}`
                                    : ""}
                                </Text>
                              </View>
                              <View style={[styles.statusBadge, { backgroundColor: st.bg }]}>
                                <Text style={[styles.statusBadgeText, { color: st.text }]}>
                                  {st.label}
                                </Text>
                              </View>
                            </View>

                            <View style={styles.queueCardFoot}>
                              <Text style={styles.queueFootText}>
                                {rec.kycDetails?.district || "India"} · {rec.kycDocumentsCount} file
                                {rec.kycDocumentsCount === 1 ? "" : "s"}
                              </Text>
                              <Text style={styles.queueFootText}>
                                {formatDate(rec.kycSubmittedAt || rec.createdAt)}
                              </Text>
                            </View>
                          </Pressable>
                        );
                      })}

                      {nextCursor ? (
                        <TouchableOpacity
                          style={styles.loadMoreBtn}
                          disabled={loadingMore}
                          onPress={handleLoadMore}
                        >
                          <Text style={styles.loadMoreText}>
                            {loadingMore ? "Loading…" : "Load more records"}
                          </Text>
                        </TouchableOpacity>
                      ) : null}
                    </>
                  )}
                </View>
              )}

              {/* Right Pane / Focused Detail View: Verifier Review Inspector */}
              {(isDesktop || showDetailOnlyOnSmall) && (
                <View style={styles.inspectorCol}>
                  {showDetailOnlyOnSmall ? (
                    <TouchableOpacity
                      style={styles.mobileBackBtn}
                      onPress={() => {
                        setSelectedId(null);
                        setSelectedRecord(null);
                        clearPreview();
                      }}
                    >
                      <MaterialIcons name="arrow-back" size={16} color={C.navy} />
                      <Text style={styles.mobileBackText}>Back to KYC queue</Text>
                    </TouchableOpacity>
                  ) : null}

                  {loadingDetail ? (
                    <View style={styles.inspectorCard}>
                      <View style={styles.centerBox}>
                        <ActivityIndicator size="large" color={C.navy} />
                        <Text style={styles.mutedText}>Loading applicant KYC record…</Text>
                      </View>
                    </View>
                  ) : !selectedRecord ? (
                    <View style={styles.inspectorCard}>
                      <View style={styles.centerBox}>
                        <View style={styles.goldIconTile}>
                          <MaterialIcons name="fact-check" size={24} color={C.navy} />
                        </View>
                        <Text style={styles.emptyTitle}>Select an applicant</Text>
                        <Text style={styles.mutedText}>
                          Choose a submission from the queue to inspect user details and ID documents.
                        </Text>
                      </View>
                    </View>
                  ) : (
                    <View style={styles.inspectorCard}>
                      {/* Applicant Header */}
                      <View style={styles.inspectorHeader}>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={styles.inspectorName}>
                            {selectedRecord.kycDetails?.fullName || selectedRecord.name}
                          </Text>
                          <Text style={styles.mutedText}>
                            Account: {selectedRecord.name} · Submitted{" "}
                            {formatDate(selectedRecord.kycSubmittedAt || selectedRecord.createdAt)} ·{" "}
                            <Text style={{ color: C.green, fontWeight: "700" }}>
                              Encrypted TLS · Audited Access
                            </Text>
                          </Text>
                        </View>
                        <View
                          style={[
                            styles.statusBadge,
                            { backgroundColor: statusStyle(selectedRecord.kycStatus).bg },
                          ]}
                        >
                          <Text
                            style={[
                              styles.statusBadgeText,
                              { color: statusStyle(selectedRecord.kycStatus).text },
                            ]}
                          >
                            {statusStyle(selectedRecord.kycStatus).label}
                          </Text>
                        </View>
                      </View>

                      {/* Claim / Lock Action Bar */}
                      {selectedRecord.kycStatus === "pending" && (
                        <View style={styles.claimBar}>
                          {!selectedRecord.kycAssignedVerifierId ? (
                            <>
                              <View style={{ flex: 1 }}>
                                <Text style={styles.claimBarTitle}>Unassigned pending request</Text>
                                <Text style={styles.claimBarSub}>
                                  Claim this submission to unlock full details, download ID files, and record your decision.
                                </Text>
                              </View>
                              <TouchableOpacity
                                style={styles.goldBtn}
                                disabled={busyAction}
                                onPress={() => handleClaim(selectedRecord)}
                              >
                                <Text style={styles.goldBtnText}>
                                  {busyAction ? "Claiming…" : "Claim for Review"}
                                </Text>
                              </TouchableOpacity>
                            </>
                          ) : claimedByMe || user?.role === "admin" ? (
                            <>
                              <View style={{ flex: 1 }}>
                                <Text style={styles.claimBarTitle}>
                                  Assigned to {claimedByMe ? "you" : selectedRecord.kycAssignedVerifierName || "verifier"}
                                </Text>
                                <Text style={styles.claimBarSub}>
                                  Verify entered details against uploaded document scans below before making your decision.
                                </Text>
                              </View>
                              <TouchableOpacity
                                style={styles.outlineBtn}
                                disabled={busyAction}
                                onPress={() => handleRelease(selectedRecord)}
                              >
                                <Text style={styles.outlineBtnText}>Release</Text>
                              </TouchableOpacity>
                            </>
                          ) : (
                            <Text style={styles.claimBarSub}>
                              Currently locked for review by{" "}
                              {selectedRecord.kycAssignedVerifierName || "another verifier"}.
                            </Text>
                          )}
                        </View>
                      )}

                      {/* Submitted KYC Details Grid */}
                      {selectedRecord.canInspectFullRecord ? (
                        <>
                          <View style={styles.subSection}>
                            <Text style={styles.subSectionTitle}>Submitted Applicant Details</Text>
                            <View style={styles.detailsGrid}>
                              {[
                                ["Full Legal Name", selectedRecord.kycDetails?.fullName || selectedRecord.name],
                                [
                                  "ID Type",
                                  selectedRecord.kycDetails?.documentType
                                    ? kycDocumentLabel(selectedRecord.kycDetails.documentType)
                                    : "Not provided",
                                ],
                                [
                                  "ID Reference",
                                  selectedRecord.kycDetails?.documentNumberMasked || "—",
                                ],
                                ["Date of Birth", selectedRecord.kycDetails?.dateOfBirth || "—"],
                                [
                                  "Father / Spouse Name",
                                  selectedRecord.kycDetails?.fatherOrSpouseName || "—",
                                ],
                                ["Mobile", selectedRecord.mobile || "—"],
                                ["Email", selectedRecord.email || "—"],
                                [
                                  "District & Pincode",
                                  selectedRecord.kycDetails
                                    ? `${selectedRecord.kycDetails.district} — ${selectedRecord.kycDetails.pincode}`
                                    : "—",
                                ],
                              ].map(([k, v]) => (
                                <View
                                  key={k}
                                  style={[styles.detailCell, isMobile && { width: "100%" }]}
                                >
                                  <Text style={styles.detailKey}>{k}</Text>
                                  <Text style={styles.detailVal} selectable>
                                    {v}
                                  </Text>
                                </View>
                              ))}
                              <View style={[styles.detailCell, { width: "100%" }]}>
                                <Text style={styles.detailKey}>Residential Address</Text>
                                <Text style={styles.detailVal}>
                                  {selectedRecord.kycDetails?.address || "—"}
                                </Text>
                              </View>
                            </View>
                          </View>

                          {/* Attached KYC Documents */}
                          <View style={styles.subSection}>
                            <Text style={styles.subSectionTitle}>
                              Uploaded Identity Documents ({selectedRecord.kycDocuments?.length || 0})
                            </Text>
                            {(selectedRecord.kycDocuments || []).length === 0 ? (
                              <Text style={styles.mutedText}>No document files attached.</Text>
                            ) : (
                              <View style={{ gap: 8 }}>
                                {(selectedRecord.kycDocuments || []).map((fileId, idx) => (
                                  <View key={fileId} style={styles.docRow}>
                                    <View style={styles.docLeft}>
                                      <MaterialIcons name="description" size={18} color={C.navy} />
                                      <Text style={styles.docTitle}>Identity Document #{idx + 1}</Text>
                                    </View>
                                    <View style={styles.docActions}>
                                      <TouchableOpacity
                                        style={styles.docBtn}
                                        disabled={loadingPreviewId === fileId}
                                        onPress={() => openDocument(fileId, idx, "preview")}
                                      >
                                        <Text style={styles.docBtnText}>
                                          {loadingPreviewId === fileId ? "Loading…" : "Preview"}
                                        </Text>
                                      </TouchableOpacity>
                                      <TouchableOpacity
                                        style={styles.docBtn}
                                        disabled={loadingPreviewId === fileId}
                                        onPress={() => openDocument(fileId, idx, "tab")}
                                      >
                                        <Text style={styles.docBtnText}>Open Tab</Text>
                                      </TouchableOpacity>
                                    </View>
                                  </View>
                                ))}
                              </View>
                            )}

                            {previewDoc ? (
                              <View style={styles.previewBox}>
                                <View style={styles.previewHeader}>
                                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                                    <MaterialIcons name="verified-user" size={16} color={C.green} />
                                    <Text style={styles.detailVal}>
                                      Encrypted Memory Preview · Document #{previewDoc.index + 1}
                                    </Text>
                                  </View>
                                  <TouchableOpacity onPress={clearPreview}>
                                    <Text style={[styles.docBtnText, { color: C.danger }]}>Close</Text>
                                  </TouchableOpacity>
                                </View>
                                {previewDoc.mimeType.startsWith("image/") ? (
                                  <img
                                    src={previewDoc.blobUrl}
                                    alt={`KYC Document ${previewDoc.index + 1}`}
                                    style={{
                                      width: "100%",
                                      maxHeight: 380,
                                      objectFit: "contain",
                                      borderRadius: 8,
                                      backgroundColor: "#FFFFFF",
                                      border: "1px solid rgba(20, 38, 62, 0.08)",
                                    }}
                                  />
                                ) : (
                                  <View style={{ gap: 10 }}>
                                    <iframe
                                      src={previewDoc.blobUrl}
                                      title={`KYC PDF ${previewDoc.index + 1}`}
                                      sandbox=""
                                      style={{
                                        width: "100%",
                                        height: 360,
                                        borderRadius: 8,
                                        border: "1px solid rgba(20, 38, 62, 0.12)",
                                        backgroundColor: "#FFFFFF",
                                      }}
                                    />
                                    <Text style={styles.claimBarSub}>
                                      PDF rendered inside sandboxed memory frame. Use "Open Tab" if your browser restricts sandboxed PDF display.
                                    </Text>
                                  </View>
                                )}
                              </View>
                            ) : null}
                          </View>
                        </>
                      ) : (
                        <View style={styles.lockedHintBox}>
                          <MaterialIcons name="lock" size={20} color={C.navy} />
                          <Text style={styles.mutedText}>
                            Full applicant details, contact numbers, and ID scans stay protected until you claim this record.
                          </Text>
                        </View>
                      )}

                      {/* Decision Panel (Active Claimed Pending Record) */}
                      {canDecide && (
                        <View style={styles.decisionPanel}>
                          <Text style={styles.subSectionTitle}>Verifier Inspection & Decision</Text>

                          <View style={{ gap: 8 }}>
                            {CHECKLIST_ITEMS.map((item) => {
                              const checked = checklist[item.key];
                              return (
                                <Pressable
                                  key={item.key}
                                  style={styles.checkRow}
                                  onPress={() =>
                                    setChecklist((prev) => ({ ...prev, [item.key]: !prev[item.key] }))
                                  }
                                >
                                  <MaterialIcons
                                    name={checked ? "check-box" : "check-box-outline-blank"}
                                    size={20}
                                    color={checked ? C.green : C.muted}
                                  />
                                  <Text style={styles.checkText}>{item.label}</Text>
                                </Pressable>
                              );
                            })}
                          </View>

                          <View style={{ gap: 6 }}>
                            <Text style={styles.detailKey}>Verifier Notes / Decision Reason *</Text>
                            <TextInput
                              style={styles.notesInput}
                              value={notes}
                              onChangeText={setNotes}
                              placeholder="Summarize ID comparison or state exact correction/rejection reason (min. 10 chars)…"
                              placeholderTextColor="rgba(20,38,62,0.45)"
                              multiline
                            />
                            <View style={styles.quickNotesRow}>
                              {[
                                "Verified applicant legal name, DOB, address, and ID document match clearly.",
                                "Document scan is blurry or cropped. Upload clear front and back copies.",
                                "Name or ID number entered does not match the attached document.",
                              ].map((preset) => (
                                <Pressable
                                  key={preset}
                                  style={styles.presetChip}
                                  onPress={() => setNotes(preset)}
                                >
                                  <Text style={styles.presetChipText} numberOfLines={1}>
                                    {preset}
                                  </Text>
                                </Pressable>
                              ))}
                            </View>
                          </View>

                          <View style={{ gap: 6 }}>
                            <Text style={styles.detailKey}>Reviewer Signature *</Text>
                            <TextInput
                              style={styles.sigInput}
                              value={signature}
                              onChangeText={setSignature}
                              placeholder="Your full name"
                              placeholderTextColor="rgba(20,38,62,0.45)"
                            />
                          </View>

                          <View style={[styles.decisionActions, isMobile && { flexDirection: "column" }]}>
                            <TouchableOpacity
                              style={[styles.approveBtn, !isMobile && { flex: 1.2 }]}
                              disabled={busyAction}
                              onPress={() => handleDecision(selectedRecord, "approve")}
                            >
                              <MaterialIcons name="verified" size={17} color={C.white} />
                              <Text style={styles.approveBtnText}>Approve KYC</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={[styles.correctionBtn, !isMobile && { flex: 1 }]}
                              disabled={busyAction}
                              onPress={() => handleDecision(selectedRecord, "correction")}
                            >
                              <Text style={styles.correctionBtnText}>Request Correction</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={[styles.rejectBtn, !isMobile && { flex: 0.9 }]}
                              disabled={busyAction}
                              onPress={() => handleDecision(selectedRecord, "reject")}
                            >
                              <Text style={styles.rejectBtnText}>Decline</Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      )}

                      {/* Completed Review Summary */}
                      {selectedRecord.identityReview?.reviewedAt ? (
                        <View style={styles.subSection}>
                          <Text style={styles.subSectionTitle}>Latest Review Decision</Text>
                          <View style={styles.reviewSummaryBox}>
                            <Text style={styles.detailVal}>
                              Reviewed by{" "}
                              {selectedRecord.identityReview.reviewerName || "Verifier"}{" "}
                              on {formatDate(selectedRecord.identityReview.reviewedAt)}
                            </Text>
                            <Text style={styles.mutedText}>
                              "{selectedRecord.identityReview.notes}"
                            </Text>
                          </View>
                        </View>
                      ) : null}

                      {/* KYC Audit History */}
                      {selectedRecord.kycHistory && selectedRecord.kycHistory.length > 0 ? (
                        <View style={styles.subSection}>
                          <Text style={styles.subSectionTitle}>Verification Audit Trail</Text>
                          <View style={{ gap: 8 }}>
                            {selectedRecord.kycHistory
                              .slice()
                              .reverse()
                              .map((ev, idx) => (
                                <View key={`${ev.at}-${idx}`} style={styles.historyRow}>
                                  <Text style={styles.historyTitle}>
                                    {ev.action.replaceAll("_", " ").toUpperCase()} ·{" "}
                                    {ev.actorName || ev.actorRole || "System"}
                                  </Text>
                                  {ev.notes ? <Text style={styles.mutedText}>{ev.notes}</Text> : null}
                                  <Text style={styles.detailKey}>{formatDate(ev.at)}</Text>
                                </View>
                              ))}
                          </View>
                        </View>
                      ) : null}
                    </View>
                  )}
                </View>
              )}
            </View>
          </View>
        </View>

        <WebFooter />
      </ScrollView>
    </View>
  );
}

const styles = premiumStyles({
  screen: { flex: 1, backgroundColor: C.bg },
  heroBand: { backgroundColor: C.navy },
  heroTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  backPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  backPillText: { fontFamily: FONT_BODY, color: C.white, fontSize: 12.5, fontWeight: "700" },
  refreshGoldPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: C.gold,
  },
  refreshGoldText: { fontFamily: FONT_BODY, color: C.navy, fontSize: 12.5, fontWeight: "800" },
  heroTitle: {
    fontFamily: FONT_DISPLAY,
    fontSize: 34,
    lineHeight: 40,
    fontWeight: "600",
    color: C.white,
    letterSpacing: -0.7,
  },
  heroSubtitle: {
    fontFamily: FONT_BODY,
    color: "rgba(255,255,255,0.78)",
    fontSize: 14.5,
    lineHeight: 21,
    marginTop: 6,
    maxWidth: 720,
  },
  kpiStrip: {
    backgroundColor: C.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: C.border,
    flexDirection: "row",
    flexWrap: "wrap",
    overflow: "hidden",
    ...Platform.select({
      web: { boxShadow: "0 16px 34px -16px rgba(12, 26, 44, 0.22)" } as any,
    }),
  },
  goldIconTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: C.goldBg,
    borderWidth: 1,
    borderColor: C.goldBorder,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  kpiValue: {
    fontFamily: FONT_NUMERIC,
    fontSize: 20,
    fontWeight: "800",
    color: C.navy,
  },
  kpiLabel: {
    fontFamily: FONT_BODY,
    fontSize: 12,
    fontWeight: "600",
    color: C.muted,
  },
  alertError: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: C.dangerBg,
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: 12,
    padding: 12,
  },
  alertErrorText: { flex: 1, color: C.danger, fontSize: 13, fontWeight: "600" },
  alertSuccess: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: C.greenBg,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    borderRadius: 12,
    padding: 12,
  },
  alertSuccessText: { flex: 1, color: C.green, fontSize: 13, fontWeight: "600" },
  toolbarCard: {
    backgroundColor: C.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.border,
    padding: 14,
    gap: 12,
  },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: C.bgSoft,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    color: C.navy,
    padding: 0,
    fontFamily: FONT_BODY,
  },
  searchGoBtn: {
    backgroundColor: C.navy,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  searchGoText: { color: C.white, fontSize: 12, fontWeight: "700" },
  tabsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
  },
  tabChip: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.bgSoft,
    cursor: "pointer",
  },
  tabChipActive: { backgroundColor: C.navy, borderColor: C.navy },
  tabChipText: { fontSize: 12, fontWeight: "600", color: C.navy },
  tabChipTextActive: { color: C.gold, fontWeight: "700" },
  workspaceRow: { flexDirection: "column", gap: 18 },
  workspaceRowDesktop: { flexDirection: "row", alignItems: "flex-start", gap: 22 },
  queueCol: { width: "100%", gap: 10 },
  queueColDesktop: { width: "41%", flexShrink: 0 },
  inspectorCol: { flex: 1, minWidth: 0, gap: 12 },
  queueCard: {
    backgroundColor: C.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.border,
    padding: 14,
    gap: 10,
    cursor: "pointer",
  },
  queueCardSelected: {
    borderColor: C.navy,
    borderWidth: 1.5,
    backgroundColor: "#FFFDF6",
  },
  queueCardTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: C.navy,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  avatarText: { color: C.gold, fontWeight: "800", fontSize: 15 },
  queueName: { fontSize: 14.5, fontWeight: "800", color: C.navy },
  queueMeta: { fontSize: 12, color: C.muted, marginTop: 1 },
  statusBadge: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999 },
  statusBadgeText: { fontSize: 11, fontWeight: "700" },
  queueCardFoot: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: C.border,
  },
  queueFootText: { fontSize: 11.5, color: C.muted, fontWeight: "600" },
  loadMoreBtn: {
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: "center",
  },
  loadMoreText: { fontSize: 13, fontWeight: "700", color: C.navy },
  mobileBackBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
  },
  mobileBackText: { fontSize: 13, fontWeight: "700", color: C.navy },
  inspectorCard: {
    backgroundColor: C.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: C.border,
    padding: 20,
    gap: 18,
  },
  centerBox: { paddingVertical: 40, alignItems: "center", gap: 10 },
  emptyCard: {
    backgroundColor: C.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: C.border,
    padding: 28,
    alignItems: "center",
    gap: 8,
  },
  emptyTitle: { fontFamily: FONT_DISPLAY, fontSize: 19, color: C.navy },
  mutedText: { fontSize: 13, color: C.muted, lineHeight: 19 },
  inspectorHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  inspectorName: { fontFamily: FONT_DISPLAY, fontSize: 22, color: C.navy, fontWeight: "600" },
  claimBar: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 12,
    backgroundColor: C.bgSoft,
    borderWidth: 1,
    borderColor: C.goldBorder,
    borderRadius: 14,
    padding: 14,
  },
  claimBarTitle: { fontSize: 13.5, fontWeight: "800", color: C.navy },
  claimBarSub: { fontSize: 12.5, color: C.muted, marginTop: 2, lineHeight: 18 },
  subSection: { gap: 10 },
  subSectionTitle: { fontSize: 14.5, fontWeight: "800", color: C.navy },
  detailsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  detailCell: {
    width: "48.5%" as any,
    backgroundColor: C.bgSoft,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 10,
    padding: 10,
    gap: 2,
  },
  detailKey: { fontSize: 11, fontWeight: "700", color: C.muted, textTransform: "uppercase" },
  detailVal: { fontSize: 13.5, fontWeight: "700", color: C.navy },
  docRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: C.bgSoft,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 12,
    padding: 12,
    gap: 10,
  },
  docLeft: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1 },
  docTitle: { fontSize: 13.5, fontWeight: "700", color: C.navy },
  docActions: { flexDirection: "row", gap: 8 },
  docBtn: {
    backgroundColor: C.goldBg,
    borderWidth: 1,
    borderColor: C.goldBorder,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  docBtnText: { fontSize: 12, fontWeight: "700", color: C.navy },
  previewBox: {
    marginTop: 8,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 12,
    padding: 12,
    backgroundColor: C.bgSoft,
    gap: 8,
  },
  previewHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  previewImg: { width: "100%", height: 280, borderRadius: 8, backgroundColor: C.white },
  lockedHintBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: C.bgSoft,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 12,
    padding: 14,
  },
  decisionPanel: {
    backgroundColor: C.bgSoft,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 14,
    padding: 16,
    gap: 14,
  },
  checkRow: { flexDirection: "row", alignItems: "flex-start", gap: 8, cursor: "pointer" },
  checkText: { flex: 1, fontSize: 13, color: C.navy, fontWeight: "600", lineHeight: 19 },
  notesInput: {
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 10,
    padding: 10,
    minHeight: 74,
    fontSize: 13.5,
    color: C.navy,
    textAlignVertical: "top",
  },
  quickNotesRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  presetChip: {
    maxWidth: "100%",
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  presetChipText: { fontSize: 11.5, color: C.muted, fontWeight: "600" },
  sigInput: {
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13.5,
    color: C.navy,
  },
  decisionActions: { flexDirection: "row", gap: 10 },
  approveBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: C.green,
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    cursor: "pointer",
  },
  approveBtnText: { color: C.white, fontSize: 13.5, fontWeight: "800" },
  correctionBtn: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: C.amberBg,
    borderWidth: 1,
    borderColor: "rgba(180,83,9,0.3)",
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    cursor: "pointer",
  },
  correctionBtnText: { color: C.amber, fontSize: 13, fontWeight: "800" },
  rejectBtn: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: C.dangerBg,
    borderWidth: 1,
    borderColor: "rgba(185,28,28,0.28)",
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    cursor: "pointer",
  },
  rejectBtnText: { color: C.danger, fontSize: 13, fontWeight: "800" },
  goldBtn: {
    backgroundColor: C.gold,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 16,
    cursor: "pointer",
  },
  goldBtnText: { color: C.navy, fontSize: 13, fontWeight: "800" },
  outlineBtn: {
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 10,
    paddingVertical: 9,
    paddingHorizontal: 14,
    cursor: "pointer",
  },
  outlineBtnText: { color: C.navy, fontSize: 13, fontWeight: "700" },
  reviewSummaryBox: {
    backgroundColor: C.bgSoft,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  historyRow: {
    backgroundColor: C.bgSoft,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 10,
    padding: 10,
    gap: 3,
  },
  historyTitle: { fontSize: 12, fontWeight: "800", color: C.navy },
  accessWrap: { flex: 1, justifyContent: "center", paddingHorizontal: 16 },
  accessPanel: {
    maxWidth: 460,
    width: "100%",
    alignSelf: "center",
    backgroundColor: C.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: C.border,
    padding: 24,
    gap: 12,
    alignItems: "flex-start",
  },
  accessTitle: { fontFamily: FONT_DISPLAY, fontSize: 22, color: C.navy },
  accessSubtitle: { fontSize: 13.5, color: C.muted, lineHeight: 20 },
  navyBtn: {
    backgroundColor: C.navy,
    borderRadius: 10,
    paddingVertical: 11,
    paddingHorizontal: 18,
  },
  navyBtnLabel: { color: C.white, fontWeight: "700", fontSize: 13.5 },
});
