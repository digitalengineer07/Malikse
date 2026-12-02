import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Linking,
  Pressable,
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
import { AccountHeaderBackdrop, accountHeaderStyle } from "../../components/AccountHeaderBackdrop";
import AccountArtworkFooter from "../../components/AccountArtworkFooter";
import { BrandLockup } from "../../components/BrandLockup";
import { FeedbackBanner } from "../../components/FeedbackBanner";
import { useAuthStore } from "../../src/store/authStore";
import { formatAppDate, useL } from "../../src/i18n/localize";
import {
  kycDocumentLabel,
  kycService,
  type KycChecklist,
  type KycDecision,
  type KycQueueStatus,
  type KycQueueSummary,
  type KycReviewRecord,
} from "../../src/services/kycService";

const navy = "#14263E";
const sun = "#FCC61C";
const sunSoft = "#FFF1C0";
const cream = "#F5F2E9";
const muted = "#536174";
const border = "#DEDCD5";
const green = "#0B8A3E";
const amber = "#B45309";
const danger = "#B91C1C";

const EMPTY_CHECKLIST: KycChecklist = {
  detailsMatch: false,
  documentLegible: false,
  photoVisible: false,
  addressConsistent: false,
};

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
  const [nextCursor, setNextCursor] = useState<string>();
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
    dataUri?: string;
    mimeType: string;
    index: number;
  } | null>(null);
  const [error, setError] = useState("");
  const [banner, setBanner] = useState("");

  useEffect(() => {
    if (!canAccess) {
      setPreviewDoc(null);
      setSelectedId(null);
      setSelectedRecord(null);
      setRecords([]);
      setNotes("");
    }
  }, [canAccess]);

  useEffect(() => {
    if (user?.name && !signature) setSignature(user.name);
  }, [user?.name, signature]);

  const loadSummary = useCallback(async () => {
    if (!canAccess) return;
    try {
      setSummary(await kycService.getQueueSummary());
    } catch {}
  }, [canAccess]);

  const loadQueue = useCallback(async () => {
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
        limit: 25,
      });
      setRecords(res.items);
      setNextCursor(res.nextCursor);
    } catch (err: any) {
      setError(err?.response?.data?.message || tx("Could not load KYC queue", "KYC कतार लोड नहीं हो सकी"));
    } finally {
      setLoading(false);
    }
  }, [canAccess, statusFilter, appliedSearch, tx]);

  useFocusEffect(
    useCallback(() => {
      void loadSummary();
      void loadQueue();
      return () => {
        setPreviewDoc(null);
      };
    }, [loadSummary, loadQueue])
  );

  const openRecord = async (id: string) => {
    setSelectedId(id);
    setLoadingDetail(true);
    setPreviewDoc(null);
    setError("");
    try {
      const rec = await kycService.getRecord(id);
      setSelectedRecord(rec);
      setChecklist({ ...EMPTY_CHECKLIST });
      setNotes("");
    } catch (err: any) {
      setError(err?.response?.data?.message || tx("Could not load KYC details", "KYC विवरण लोड नहीं हो सके"));
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleClaim = async (rec: KycReviewRecord) => {
    setBusyAction(true);
    setError("");
    setBanner("");
    try {
      const updated = await kycService.claimRecord(rec._id);
      setSelectedRecord(updated);
      setBanner(tx("KYC request claimed for review.", "KYC जांच के लिए दावा किया गया।"));
      await Promise.all([loadSummary(), loadQueue()]);
    } catch (err: any) {
      setError(err?.response?.data?.message || tx("Could not claim KYC request", "KYC दावा विफल"));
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
      setBanner(tx("Released back to queue.", "कतार में वापस छोड़ा गया।"));
      await Promise.all([loadSummary(), loadQueue()]);
    } catch (err: any) {
      setError(err?.response?.data?.message || tx("Could not release claim", "रिलीज़ नहीं हो सका"));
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
    if (signature.trim().length < 2) {
      setError(tx("Enter your name as reviewer signature.", "समीक्षक के रूप में अपना नाम लिखें।"));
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
        signature: signature.trim(),
        checklist,
      });
      setSelectedRecord(updated);
      setPreviewDoc(null);
      setNotes("");
      setChecklist({ ...EMPTY_CHECKLIST });
      setBanner(
        decision === "approve"
          ? tx("User KYC approved successfully.", "यूज़र KYC सफलतापूर्वक मंज़ूर हुआ।")
          : decision === "correction"
            ? tx("Returned to user for corrections.", "सुधार के लिए यूज़र को वापस भेजा गया।")
            : tx("User KYC declined.", "यूज़र KYC अस्वीकृत किया गया।")
      );
      await Promise.all([loadSummary(), loadQueue()]);
    } catch (err: any) {
      setError(err?.response?.data?.message || tx("Could not submit decision", "निर्णय सहेजा नहीं जा सका"));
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
      setError(err?.response?.data?.message || tx("Could not open KYC document securely", "दस्तावेज़ सुरक्षित रूप से खुल नहीं सका"));
    }
  };

  const claimedByMe =
    Boolean(selectedRecord?.kycAssignedVerifierId) &&
    selectedRecord?.kycAssignedVerifierId === user?.id;
  const canDecide =
    selectedRecord?.kycStatus === "pending" &&
    (claimedByMe || user?.role === "admin");

  const checklistRows: { key: keyof KycChecklist; label: string }[] = [
    { key: "detailsMatch", label: tx("Legal name & DOB match ID", "नाम और जन्मतिथि पहचान पत्र से मेल खाते हैं") },
    { key: "documentLegible", label: tx("Document reference number matches", "दस्तावेज़ संख्या सही है") },
    { key: "photoVisible", label: tx("Document scan is clear & complete", "दस्तावेज़ साफ़ और पूरा दिखता है") },
    { key: "addressConsistent", label: tx("Address, district & pincode match", "पता, ज़िला और पिनकोड मेल खाते हैं") },
  ];

  const tabs: { id: KycQueueStatus; label: string }[] = [
    { id: "pending", label: `${tx("Pending", "लंबित")} (${summary.unassignedPending})` },
    { id: "assigned", label: `${tx("Mine", "मेरे")} (${summary.assignedToMe})` },
    { id: "approved", label: `${tx("Approved", "मंज़ूर")} (${summary.approved})` },
    { id: "correction_required", label: tx("Corrections", "सुधार") },
    { id: "rejected", label: tx("Declined", "अस्वीकृत") },
  ];

  return (
    <View style={styles.screen}>
      {focused && <StatusBar style="light" />}
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
        <View style={[styles.header, { paddingTop: insets.top + 14 }]}>
          <AccountHeaderBackdrop top={insets.top - 52} />
          <View style={styles.headerInner}>
            <View style={styles.topline}>
              <TouchableOpacity
                style={styles.backBtn}
                onPress={() => {
                  if (selectedId) {
                    setSelectedId(null);
                    setSelectedRecord(null);
                    setPreviewDoc(null);
                  } else if (router.canGoBack()) {
                    router.back();
                  } else {
                    router.replace("/verifier/dashboard");
                  }
                }}
              >
                <MaterialIcons name="arrow-back" size={21} color="#fff" />
              </TouchableOpacity>
              <BrandLockup />
              <TouchableOpacity
                style={styles.refreshBtn}
                onPress={() => {
                  void loadSummary();
                  void loadQueue();
                  if (selectedId) void openRecord(selectedId);
                }}
              >
                <MaterialIcons name="refresh" size={18} color={navy} />
              </TouchableOpacity>
            </View>
            <View style={accountHeaderStyle.titleGroup}>
              <Text style={styles.title}>{tx("KYC verification desk", "KYC सत्यापन कतार")}</Text>
              <Text style={styles.subtitle}>
                {tx("Inspect applicant details and verify submitted ID documents.", "यूज़र द्वारा भरा विवरण और पहचान पत्र जांचें व निर्णय दें।")}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.content}>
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
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{tx("Verifier access required", "वेरिफायर अनुमति आवश्यक")}</Text>
              <TouchableOpacity style={styles.primaryBtn} onPress={() => router.replace("/login")}>
                <Text style={styles.primaryBtnText}>{tx("Go to sign in", "साइन इन पर जाएं")}</Text>
              </TouchableOpacity>
            </View>
          ) : selectedId ? (
            loadingDetail || !selectedRecord ? (
              <View style={styles.center}>
                <ActivityIndicator color={navy} />
              </View>
            ) : (
              <View style={{ gap: 14 }}>
                <TouchableOpacity
                  style={styles.backToListBtn}
                  onPress={() => {
                    setSelectedId(null);
                    setSelectedRecord(null);
                    setPreviewDoc(null);
                  }}
                >
                  <MaterialIcons name="arrow-back" size={16} color={navy} />
                  <Text style={styles.backToListText}>{tx("Back to KYC list", "KYC सूची पर लौटें")}</Text>
                </TouchableOpacity>

                <View style={styles.card}>
                  <Text style={styles.cardTitle}>
                    {selectedRecord.kycDetails?.fullName || selectedRecord.name}
                  </Text>
                  <Text style={styles.metaText}>
                    {tx("Status", "स्थिति")}: {selectedRecord.kycStatus} ·{" "}
                    {formatAppDate(selectedRecord.kycSubmittedAt || selectedRecord.createdAt, language)}
                  </Text>

                  {selectedRecord.kycStatus === "pending" && !selectedRecord.kycAssignedVerifierId ? (
                    <TouchableOpacity
                      style={[styles.primaryBtn, { marginTop: 10 }]}
                      disabled={busyAction}
                      onPress={() => handleClaim(selectedRecord)}
                    >
                      <Text style={styles.primaryBtnText}>
                        {busyAction ? tx("Claiming…", "दावा हो रहा है…") : tx("Claim KYC for Review", "जांच के लिए KYC लें")}
                      </Text>
                    </TouchableOpacity>
                  ) : selectedRecord.kycStatus === "pending" && claimedByMe ? (
                    <TouchableOpacity
                      style={[styles.secondaryBtn, { marginTop: 10 }]}
                      disabled={busyAction}
                      onPress={() => handleRelease(selectedRecord)}
                    >
                      <Text style={styles.secondaryBtnText}>{tx("Release to Queue", "कतार में छोड़ें")}</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>

                {selectedRecord.canInspectFullRecord && (
                  <View style={styles.card}>
                    <Text style={styles.sectionHeading}>{tx("Submitted KYC Details", "जमा किए गए KYC विवरण")}</Text>
                    {[
                      [tx("Legal Name", "पूरा नाम"), selectedRecord.kycDetails?.fullName || selectedRecord.name],
                      [tx("ID Type", "पहचान प्रकार"), kycDocumentLabel(selectedRecord.kycDetails?.documentType, hi)],
                      [tx("ID Number", "पहचान संख्या"), selectedRecord.kycDetails?.documentNumberMasked || "—"],
                      [tx("Date of Birth", "जन्म तिथि"), selectedRecord.kycDetails?.dateOfBirth || "—"],
                      [tx("Father / Spouse", "पिता / पति का नाम"), selectedRecord.kycDetails?.fatherOrSpouseName || "—"],
                      [tx("Mobile", "मोबाइल"), selectedRecord.mobile || "—"],
                      [tx("Email", "ईमेल"), selectedRecord.email || "—"],
                      [
                        tx("District / Pincode", "ज़िला / पिनकोड"),
                        selectedRecord.kycDetails
                          ? `${selectedRecord.kycDetails.district} — ${selectedRecord.kycDetails.pincode}`
                          : "—",
                      ],
                      [tx("Address", "पता"), selectedRecord.kycDetails?.address || "—"],
                    ].map(([k, v]) => (
                      <View key={k} style={styles.kvRow}>
                        <Text style={styles.kvKey}>{k}</Text>
                        <Text style={styles.kvVal}>{v}</Text>
                      </View>
                    ))}
                  </View>
                )}

                {selectedRecord.canInspectFullRecord && (
                  <View style={styles.card}>
                    <Text style={styles.sectionHeading}>
                      {tx("Uploaded Documents", "अपलोड किए गए दस्तावेज़")} ({selectedRecord.kycDocuments?.length || 0})
                    </Text>
                    {(selectedRecord.kycDocuments || []).map((fileId, idx) => (
                      <View key={fileId} style={styles.docRow}>
                        <Text style={styles.kvVal}>
                          {tx(`Document #${idx + 1}`, `दस्तावेज़ #${idx + 1}`)}
                        </Text>
                        <View style={{ flexDirection: "row", gap: 8 }}>
                          <TouchableOpacity style={styles.smallBtn} onPress={() => openDoc(fileId, idx, false)}>
                            <Text style={styles.smallBtnText}>{tx("Preview", "देखें")}</Text>
                          </TouchableOpacity>
                          <TouchableOpacity style={styles.smallBtn} onPress={() => openDoc(fileId, idx, true)}>
                            <Text style={styles.smallBtnText}>{tx("Open", "खोलें")}</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    ))}
                    {previewDoc ? (
                      <View style={{ gap: 8, marginTop: 6, padding: 10, borderRadius: 12, backgroundColor: cream, borderWidth: 1, borderColor: border }}>
                        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                          <Text style={[styles.kvKey, { color: green }]}>
                            {tx(`Encrypted Memory Preview #${previewDoc.index + 1}`, `एन्क्रिप्टेड प्रीव्यू #${previewDoc.index + 1}`)}
                          </Text>
                          <TouchableOpacity onPress={() => setPreviewDoc(null)}>
                            <Text style={{ fontSize: 12, fontWeight: "700", color: danger }}>{tx("Close", "बंद करें")}</Text>
                          </TouchableOpacity>
                        </View>
                        {previewDoc.dataUri ? (
                          <Image
                            source={{ uri: previewDoc.dataUri }}
                            style={{ width: "100%", height: 220, borderRadius: 10, backgroundColor: "#fff" }}
                            resizeMode="contain"
                          />
                        ) : (
                          <View style={{ gap: 8, paddingVertical: 6 }}>
                            <Text style={{ fontSize: 12.5, color: muted, lineHeight: 18 }}>
                              {tx(
                                "This KYC file is a PDF. Use Open below to launch a single-use 60-second encrypted ticket.",
                                "यह KYC फ़ाइल PDF है। एक बार उपयोग होने वाले 60-सेकंड सुरक्षित टिकट से देखने के लिए 'खोलें' दबाएं।"
                              )}
                            </Text>
                            <TouchableOpacity
                              style={[styles.smallBtn, { alignSelf: "flex-start" }]}
                              onPress={() => openDoc(previewDoc.fileId, previewDoc.index, true)}
                            >
                              <Text style={styles.smallBtnText}>{tx("Open Secure PDF", "सुरक्षित PDF खोलें")}</Text>
                            </TouchableOpacity>
                          </View>
                        )}
                      </View>
                    ) : null}
                  </View>
                )}

                {canDecide && (
                  <View style={styles.card}>
                    <Text style={styles.sectionHeading}>{tx("Verification Checklist & Decision", "जांच सूची और निर्णय")}</Text>
                    {checklistRows.map((item) => {
                      const checked = checklist[item.key];
                      return (
                        <Pressable
                          key={item.key}
                          style={styles.checkRow}
                          onPress={() => setChecklist((prev) => ({ ...prev, [item.key]: !prev[item.key] }))}
                        >
                          <MaterialIcons
                            name={checked ? "check-box" : "check-box-outline-blank"}
                            size={20}
                            color={checked ? green : muted}
                          />
                          <Text style={styles.checkLabel}>{item.label}</Text>
                        </Pressable>
                      );
                    })}

                    <TextInput
                      style={styles.input}
                      value={notes}
                      onChangeText={setNotes}
                      placeholder={tx("Review notes (min 10 chars)…", "समीक्षा टिप्पणी लिखें (कम से कम 10 अक्षर)…")}
                      placeholderTextColor={muted}
                      multiline
                    />
                    <TextInput
                      style={styles.input}
                      value={signature}
                      onChangeText={setSignature}
                      placeholder={tx("Your full name signature", "समीक्षक हस्ताक्षर (पूरा नाम)")}
                      placeholderTextColor={muted}
                    />

                    <TouchableOpacity
                      style={[styles.primaryBtn, { backgroundColor: green }]}
                      disabled={busyAction}
                      onPress={() => handleDecision(selectedRecord, "approve")}
                    >
                      <Text style={[styles.primaryBtnText, { color: "#fff" }]}>
                        {tx("Approve KYC", "KYC मंज़ूर करें")}
                      </Text>
                    </TouchableOpacity>

                    <View style={{ flexDirection: "row", gap: 10 }}>
                      <TouchableOpacity
                        style={[styles.secondaryBtn, { flex: 1, backgroundColor: "#FEF3C7" }]}
                        disabled={busyAction}
                        onPress={() => handleDecision(selectedRecord, "correction")}
                      >
                        <Text style={[styles.secondaryBtnText, { color: amber }]}>
                          {tx("Correction", "सुधार")}
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.secondaryBtn, { flex: 1, backgroundColor: "#FEE2E2" }]}
                        disabled={busyAction}
                        onPress={() => handleDecision(selectedRecord, "reject")}
                      >
                        <Text style={[styles.secondaryBtnText, { color: danger }]}>
                          {tx("Decline", "अस्वीकृत")}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}
              </View>
            )
          ) : (
            <View style={{ gap: 12 }}>
              <View style={styles.searchCard}>
                <TextInput
                  style={styles.searchInput}
                  value={search}
                  onChangeText={setSearch}
                  onSubmitEditing={() => setAppliedSearch(search.trim())}
                  placeholder={tx("Search name, district, or mobile…", "नाम, ज़िला या मोबाइल खोजें…")}
                  placeholderTextColor={muted}
                />
                <TouchableOpacity
                  style={styles.searchBtn}
                  onPress={() => setAppliedSearch(search.trim())}
                >
                  <Text style={{ color: "#fff", fontWeight: "700" }}>{tx("Go", "खोजें")}</Text>
                </TouchableOpacity>
              </View>

              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {tabs.map((tab) => {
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
                    </Pressable>
                  );
                })}
              </ScrollView>

              {loading ? (
                <ActivityIndicator color={navy} style={{ marginTop: 24 }} />
              ) : records.length === 0 ? (
                <View style={styles.card}>
                  <Text style={styles.metaText}>{tx("No KYC submissions in this queue.", "इस कतार में कोई KYC अनुरोध नहीं है।")}</Text>
                </View>
              ) : (
                records.map((rec) => (
                  <Pressable key={rec._id} style={styles.card} onPress={() => openRecord(rec._id)}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.cardTitle}>{rec.kycDetails?.fullName || rec.name}</Text>
                        <Text style={styles.metaText}>
                          {kycDocumentLabel(rec.kycDetails?.documentType, hi)}
                          {rec.kycDetails?.documentLast4 ? ` · ••••${rec.kycDetails.documentLast4}` : ""} ·{" "}
                          {rec.kycDetails?.district || "India"}
                        </Text>
                      </View>
                      <MaterialIcons name="chevron-right" size={22} color={muted} />
                    </View>
                  </Pressable>
                ))
              )}

              {nextCursor ? (
                <TouchableOpacity
                  style={styles.secondaryBtn}
                  disabled={loadingMore}
                  onPress={async () => {
                    if (!nextCursor || loadingMore) return;
                    setLoadingMore(true);
                    try {
                      const res = await kycService.listQueue({
                        status: statusFilter,
                        search: appliedSearch || undefined,
                        cursor: nextCursor,
                        limit: 25,
                      });
                      setRecords((prev) => [...prev, ...res.items]);
                      setNextCursor(res.nextCursor);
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
  screen: { flex: 1, backgroundColor: cream },
  header: { backgroundColor: navy, paddingHorizontal: 18, paddingBottom: 22, overflow: "hidden" },
  headerInner: { width: "100%", maxWidth: 820, alignSelf: "center", gap: 12 },
  topline: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  refreshBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: sun,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 26, fontWeight: "800", color: "#fff" },
  subtitle: { fontSize: 13.5, color: "rgba(255,255,255,0.78)", lineHeight: 19 },
  content: { width: "100%", maxWidth: 820, alignSelf: "center", padding: 16, gap: 12 },
  center: { paddingVertical: 36, alignItems: "center" },
  card: {
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: border,
    padding: 16,
    gap: 8,
  },
  cardTitle: { fontSize: 16.5, fontWeight: "800", color: navy },
  sectionHeading: { fontSize: 15, fontWeight: "800", color: navy, marginBottom: 4 },
  metaText: { fontSize: 13, color: muted },
  backToListBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    backgroundColor: "#fff",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: border,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  backToListText: { fontWeight: "700", color: navy, fontSize: 13 },
  kvRow: {
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: "#F1EFE8",
    gap: 2,
  },
  kvKey: { fontSize: 11.5, fontWeight: "700", color: muted },
  kvVal: { fontSize: 13.5, fontWeight: "700", color: navy },
  docRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: cream,
    borderRadius: 10,
    padding: 10,
  },
  smallBtn: {
    backgroundColor: sunSoft,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  smallBtnText: { fontSize: 12, fontWeight: "700", color: navy },
  checkRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 },
  checkLabel: { flex: 1, fontSize: 13.5, color: navy, fontWeight: "600" },
  input: {
    backgroundColor: cream,
    borderWidth: 1,
    borderColor: border,
    borderRadius: 10,
    padding: 12,
    fontSize: 14,
    color: navy,
  },
  primaryBtn: {
    backgroundColor: sun,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: "center",
  },
  primaryBtnText: { color: navy, fontWeight: "800", fontSize: 14.5 },
  secondaryBtn: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: border,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
  secondaryBtnText: { color: navy, fontWeight: "700", fontSize: 14 },
  searchCard: {
    flexDirection: "row",
    gap: 8,
    backgroundColor: "#fff",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: border,
    padding: 8,
    alignItems: "center",
  },
  searchInput: { flex: 1, paddingHorizontal: 8, fontSize: 14, color: navy },
  searchBtn: { backgroundColor: navy, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 9 },
  tabPill: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: border,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  tabPillActive: { backgroundColor: navy, borderColor: navy },
  tabPillText: { fontSize: 12.5, fontWeight: "700", color: navy },
  tabPillTextActive: { color: sun },
});
