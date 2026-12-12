import ManageVisit from "../../components/ManageVisit";
import { MaterialIcons } from "@/web/icons";
import * as Location from "@/web/location";
import { useFocusEffect, useLocalSearchParams, useRouter } from "@/web/navigation";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import AppHeader from "../../components/AppHeader";
import AssignVisitAdvisorModal from "../../components/AssignVisitAdvisorModal";
import VerifiedPropertyMap from "../../components/VerifiedPropertyMap";
import WebFooter from "../../components/WebFooter";
import { FONT_BODY, FONT_DISPLAY } from "../../constants/typography";
import {
  extractSiteVisitError,
  siteVisitService,
} from "../../src/services/siteVisitService";
import { useAuthStore } from "../../src/store/authStore";
import { useLanguageStore } from "../../src/store/languageStore";
import type {
  SiteVisit,
  SiteVisitStatus,
  SiteVisitVerificationOutcome,
  VisitAvailabilitySlot,
} from "../../src/types/siteVisit.types";

const NAVY = "#14263E";
const SUN = "#FCC61C";
const SUN_SOFT = "#FFF1C0";
const CREAM = "#F7F4EC";
const MUTED = "#536174";
const OK = "#0B8A3E";
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function istDateKey(daysFromNow = 0): string {
  const d = new Date(Date.now() + IST_OFFSET_MS + daysFromNow * 86400000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function statusColors(status: SiteVisitStatus) {
  switch (status) {
    case "confirmed":
      return { bg: "#ECFDF3", fg: OK };
    case "checked_in":
      return { bg: "#E7EDF8", fg: "#0A45B5" };
    case "completed":
      return { bg: "#DCFCE7", fg: "#065F46" };
    case "rescheduled":
      return { bg: "#FEF3C7", fg: "#B45309" };
    case "cancelled":
    case "no_show":
      return { bg: "#FEE2E2", fg: "#B42318" };
    default:
      return { bg: SUN_SOFT, fg: NAVY };
  }
}

function formatVisitDate(dateStr: string) {
  const parsed = new Date(`${dateStr}T12:00:00+05:30`);
  if (!Number.isFinite(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatTimelineAction(
  action: string,
  tx: (en: string, hi: string) => string
) {
  switch (action) {
    case "requested":
      return tx("Visit requested", "विज़िट अनुरोध भेजा गया");
    case "advisor_reassigned":
      return tx("Advisor changed", "एडवाइज़र बदला गया");
    case "advisor_assigned":
      return tx("Advisor assigned", "एडवाइज़र असाइन हुआ");
    case "confirmed":
      return tx("Visit confirmed", "विज़िट पुष्ट हुई");
    case "rescheduled":
      return tx("Rescheduled", "समय बदला गया");
    case "code_verified":
      return tx("4-digit code verified", "4-अंकीय कोड सत्यापित");
    case "buyer_checked_in":
      return tx("Buyer GPS check-in", "खरीदार GPS चेक-इन");
    case "staff_checked_in":
      return tx("Advisor GPS check-in", "एडवाइज़र GPS चेक-इन");
    case "completed":
      return tx("Site visit verified & closed", "साइट विज़िट सत्यापित व बंद");
    case "cancelled":
      return tx("Visit cancelled", "विज़िट रद्द");
    case "no_show":
      return tx("Marked no-show", "अनुपस्थित दर्ज");
    default:
      return action.replace(/_/g, " ");
  }
}

export default function SiteVisitDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const user = useAuthStore(s => s.user);
  const authenticated = useAuthStore(s => s.authState === "AUTHENTICATED");
  if (authenticated && (user?.role === "verifier" || user?.role === "admin")) {
    return <div>
      <AppHeader showBack={false} />
      <ManageVisit key={String(id) + user.id} id={String(id)} />
      <WebFooter />
    </div>;
  }
  return <ParticipantVisit />;
}

function ParticipantVisit() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const language = useLanguageStore((s) => s.language);
  const tx = useCallback(
    (en: string, hi: string) => (language === "hi" ? hi : en),
    [language]
  );
  const user = useAuthStore((s) => s.user);
  const authState = useAuthStore((s) => s.authState);
  const authenticated = authState === "AUTHENTICATED" && Boolean(user);

  const [visit, setVisit] = useState<SiteVisit | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  const [codeInput, setCodeInput] = useState("");
  const [outcome, setOutcome] =
    useState<SiteVisitVerificationOutcome>("location_matched");
  const [reportNotes, setReportNotes] = useState("");

  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [newDate, setNewDate] = useState(() => istDateKey(0));
  const [slots, setSlots] = useState<VisitAvailabilitySlot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [slotError, setSlotError] = useState("");
  const [newSlot, setNewSlot] = useState("");
  const [rescheduleReason, setRescheduleReason] = useState("");
  const [assignModalOpen, setAssignModalOpen] = useState(false);

  const loadVisit = useCallback(
    async (isRefresh = false) => {
      if (!authenticated || !id) {
        setLoading(false);
        return;
      }
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError("");
      try {
        const data = await siteVisitService.getVisit(String(id));
        setVisit(data);
      } catch (e: any) {
        setError(
          extractSiteVisitError(
            e,
            tx("Unable to load site visit.", "साइट विज़िट लोड नहीं हो सकी।")
          ).message
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [authenticated, id, tx]
  );

  useFocusEffect(
    useCallback(() => {
      void loadVisit(false);
    }, [loadVisit])
  );

  const runAction = async (fn: () => Promise<SiteVisit>, successMsg: string) => {
    if (busy) return;
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const updated = await fn();
      setVisit(updated);
      setFeedback(successMsg);
    } catch (e: any) {
      setError(
        extractSiteVisitError(
          e,
          tx("Could not update site visit.", "साइट विज़िट अपडेट नहीं हो सकी।")
        ).message
      );
    } finally {
      setBusy(false);
    }
  };

  const captureGpsAndCheckIn = async () => {
    if (!visit || busy) return;
    const trimmedCode = codeInput.trim();
    if (trimmedCode && !/^\d{4}$/.test(trimmedCode)) {
      setError(
        tx(
          "Enter the full 4-digit buyer check-in code.",
          "खरीदार का पूरा 4-अंकीय चेक-इन कोड दर्ज करें।"
        )
      );
      return;
    }
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        throw new Error(
          tx(
            "Location permission is required to record your on-site GPS check-in.",
            "साइट पर GPS चेक-इन दर्ज करने के लिए लोकेशन अनुमति ज़रूरी है।"
          )
        );
      }
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      const updated = await siteVisitService.checkInVisit(visit._id, {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracyMeters:
          typeof pos.coords.accuracy === "number" ? pos.coords.accuracy : undefined,
        ...(trimmedCode ? { checkInCode: trimmedCode } : {}),
      });
      setVisit(updated);
      if (trimmedCode) setCodeInput("");
      setFeedback(
        updated.staffCheckIn?.codeVerified
          ? tx(
              "On-site GPS check-in & buyer 4-digit code verified.",
              "साइट पर GPS चेक-इन और खरीदार का 4-अंकीय कोड सत्यापित हो गया।"
            )
          : tx(
              "On-site GPS check-in recorded successfully.",
              "साइट पर GPS चेक-इन सफलतापूर्वक दर्ज हो गया।"
            )
      );
    } catch (e: any) {
      setError(
        extractSiteVisitError(
          e,
          tx("GPS check-in failed.", "GPS चेक-इन विफल रहा।")
        ).message
      );
    } finally {
      setBusy(false);
    }
  };

  const verifyBuyerCodeAndUnlock = async () => {
    if (!visit || busy) return;
    const trimmedCode = codeInput.trim();
    if (!/^\d{4}$/.test(trimmedCode)) {
      setError(
        tx(
          "Enter the full 4-digit buyer check-in code.",
          "खरीदार का पूरा 4-अंकीय चेक-इन कोड दर्ज करें।"
        )
      );
      return;
    }
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      let coords: { lat: number; lng: number; accuracyMeters?: number } | undefined;
      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.granted) {
          const quick = await Promise.race([
            Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000)),
          ]);
          if (quick) {
            coords = {
              lat: quick.coords.latitude,
              lng: quick.coords.longitude,
              accuracyMeters:
                typeof quick.coords.accuracy === "number"
                  ? quick.coords.accuracy
                  : undefined,
            };
          }
        }
      } catch {
        // Optional GPS capture never blocks 4-digit code verification
      }
      const updated = await siteVisitService.verifyCode(visit._id, {
        code: trimmedCode,
        ...(coords || {}),
      });
      setVisit(updated);
      setCodeInput("");
      setFeedback(
        tx(
          "4-digit code verified. Property location & Open in Google Maps are now unlocked.",
          "4-अंकीय कोड सत्यापित हो गया। प्रॉपर्टी लोकेशन और Open in Google Maps अनलॉक हो गया है।"
        )
      );
    } catch (e: any) {
      setError(
        extractSiteVisitError(
          e,
          tx("Could not verify 4-digit code.", "4-अंकीय कोड सत्यापित नहीं हो सका।")
        ).message
      );
    } finally {
      setBusy(false);
    }
  };

  const openReschedule = async () => {
    if (!visit) return;
    setRescheduleOpen(true);
    setNewDate(visit.scheduledDate);
    setLoadingSlots(true);
    setSlotError("");
    try {
      const res = await siteVisitService.getAvailability(
        visit.propertyId._id,
        visit.scheduledDate
      );
      setSlots(res.slots || []);
      const open = (res.slots || []).find((s) => s.available);
      setNewSlot(open ? open.slotStart : "");
    } catch (e: any) {
      setSlots([]);
      setNewSlot("");
      setSlotError(
        extractSiteVisitError(
          e,
          tx("Could not load available time slots.", "उपलब्ध समय स्लॉट लोड नहीं हो सके।")
        ).message
      );
    } finally {
      setLoadingSlots(false);
    }
  };

  const refreshSlotsForDate = async (d: string) => {
    if (!visit) return;
    setNewDate(d);
    setLoadingSlots(true);
    setSlotError("");
    try {
      const res = await siteVisitService.getAvailability(visit.propertyId._id, d);
      setSlots(res.slots || []);
      const open = (res.slots || []).find((s) => s.available);
      setNewSlot(open ? open.slotStart : "");
    } catch (e: any) {
      setSlots([]);
      setNewSlot("");
      setSlotError(
        extractSiteVisitError(
          e,
          tx("Could not load available time slots.", "उपलब्ध समय स्लॉट लोड नहीं हो सके।")
        ).message
      );
    } finally {
      setLoadingSlots(false);
    }
  };

  const actorId = user?.id || (user as any)?._id || "";
  const isBuyer = Boolean(
    visit && actorId && visit.buyerId?._id && String(visit.buyerId._id) === actorId
  );
  const canAssignAdvisor = Boolean(
    visit && user && (user.role === "verifier" || user.role === "admin")
  );
  const isAssignedAdvisor = Boolean(
    visit && actorId && visit.staffId?._id && String(visit.staffId._id) === actorId
  );
  const isStaff = Boolean(
    visit && user && (isAssignedAdvisor || user.role === "admin")
  );
  const isCodeVerified = Boolean(
    visit?.staffCheckIn?.codeVerified || visit?.verificationReport?.codeVerified
  );
  const locationUnlocked =
    visit?.locationUnlocked ?? !(user?.role === "advisor" && !isBuyer && !isCodeVerified);
  const isActive = Boolean(
    visit &&
      ["pending", "requested", "confirmed", "rescheduled", "checked_in"].includes(
        visit.status
      )
  );
  const lastResched = visit?.history
    ? [...visit.history].reverse().find((h) => h.action === "rescheduled")
    : undefined;
  const canConfirmReschedule =
    visit?.status === "rescheduled" &&
    (user?.role === "admin" ||
      (Boolean(lastResched) && String(lastResched?.by) !== actorId));

  const prop = visit?.propertyId;
  const lat = Number(prop?.location?.lat);
  const lng = Number(prop?.location?.lng);
  const hasMapCoords =
    locationUnlocked &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    (Math.abs(lat) > 0.001 || Math.abs(lng) > 0.001);

  return (
    <View style={styles.screen}>
      <AppHeader showBack fallbackRoute="/visits" />
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.container}>
          <View style={styles.topActionsBar}>
            <TouchableOpacity
              style={styles.backToListBtn}
              onPress={() => router.push("/visits" as any)}
            >
              <MaterialIcons name="list" size={18} color={NAVY} />
              <Text style={styles.backToListText}>
                {tx("All Site Visits", "सभी साइट विज़िट")}
              </Text>
            </TouchableOpacity>
            {authenticated && (
              <TouchableOpacity
                style={styles.refreshBtn}
                disabled={refreshing || loading}
                onPress={() => void loadVisit(true)}
              >
                <MaterialIcons name="refresh" size={18} color={NAVY} />
                <Text style={styles.refreshBtnText}>
                  {refreshing ? tx("Refreshing...", "रीफ्रेश...") : tx("Refresh", "रीफ्रेश")}
                </Text>
              </TouchableOpacity>
            )}
          </View>

          {!authenticated ? (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>
                {tx("Sign in to view this site visit pass", "साइट विज़िट पास देखने के लिए साइन इन करें")}
              </Text>
              <Text style={styles.mutedText}>
                {tx(
                  "Sign in with your MalikSe account to view your schedule, 4-digit code, or advisor tools.",
                  "अपनी विज़िट और 4-अंकीय कोड देखने के लिए साइन इन करें।"
                )}
              </Text>
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={() =>
                  router.push({
                    pathname: "/login",
                    params: { returnTo: `/visits/${String(id || "")}` },
                  } as any)
                }
              >
                <Text style={styles.primaryBtnText}>{tx("Go to sign in", "साइन इन करें")}</Text>
              </TouchableOpacity>
            </View>
          ) : loading ? (
            <View style={styles.loaderBox}>
              <ActivityIndicator size="large" color={NAVY} />
            </View>
          ) : !visit ? (
            <View style={styles.card}>
              <Text style={styles.errorText}>
                {error || tx("Site visit not found.", "साइट विज़िट नहीं मिली।")}
              </Text>
            </View>
          ) : (
            <View style={{ gap: 14 }}>
              {Boolean(error) && (
                <View style={styles.errorBox}>
                  <MaterialIcons name="error-outline" size={18} color="#B42318" />
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              )}
              {Boolean(feedback) && (
                <View style={styles.successBox}>
                  <MaterialIcons name="check-circle" size={18} color={OK} />
                  <Text style={styles.successText}>{feedback}</Text>
                </View>
              )}

              {/* Status & Pass Card */}
              <View style={styles.card}>
                <View style={styles.rowBetween}>
                  <View
                    style={[
                      styles.statusPill,
                      { backgroundColor: statusColors(visit.status).bg },
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusText,
                        { color: statusColors(visit.status).fg },
                      ]}
                    >
                      {visit.status.replace(/_/g, " ").toUpperCase()}
                    </Text>
                  </View>
                  {Boolean(visit.checkInCode) && isBuyer && (
                    <View style={styles.codeBox}>
                      <Text style={styles.codeLabel}>{tx("CODE", "कोड")}</Text>
                      <Text style={styles.codeDigits}>{visit.checkInCode}</Text>
                    </View>
                  )}
                </View>

                <View style={{ gap: 3 }}>
                  <Text style={styles.propTitle}>
                    {prop?.title || tx("Verified Property", "सत्यापित प्रॉपर्टी")}
                  </Text>
                  {Boolean(prop?.location?.district) && (
                    <View style={styles.inlineMeta}>
                      <MaterialIcons name="location-on" size={15} color={MUTED} />
                      <Text style={styles.mutedText}>
                        {prop?.location?.district}
                        {prop?.location?.state ? `, ${prop.location.state}` : ""}
                      </Text>
                    </View>
                  )}
                </View>

                <View style={styles.detailList}>
                  <View style={styles.detailRow}>
                    <MaterialIcons name="event" size={17} color={NAVY} />
                    <Text style={styles.detailValue}>
                      {formatVisitDate(visit.scheduledDate)}
                    </Text>
                    <Text style={styles.detailDot}>·</Text>
                    <Text style={styles.detailValue}>{visit.slotLabel}</Text>
                  </View>

                  <View style={styles.detailRow}>
                    <MaterialIcons name="group" size={17} color={NAVY} />
                    <Text style={styles.detailValue}>
                      {visit.visitorsCount}{" "}
                      {visit.visitorsCount === 1
                        ? tx("visitor", "आगंतुक")
                        : tx("visitors", "आगंतुक")}
                    </Text>
                    <Text style={styles.detailDot}>·</Text>
                    <MaterialIcons name="support-agent" size={17} color={NAVY} />
                    <Text style={styles.detailValue}>
                      {visit.staffId?.name
                        ? `${visit.staffId.name}${visit.staffId.advisorCode ? ` (${visit.staffId.advisorCode})` : ""}`
                        : tx("Pending assignment", "एडवाइज़र असाइनमेंट लंबित")}
                    </Text>
                  </View>

                  {visit.status === "pending" && !visit.staffId?.name && (
                    <Text style={styles.mutedText}>
                      {tx(
                        "Your request is pending advisor assignment. You will receive a notification once an advisor is assigned.",
                        "आपका अनुरोध एडवाइज़र असाइन होने तक लंबित है। एडवाइज़र असाइन होते ही आपको सूचना मिलेगी।"
                      )}
                    </Text>
                  )}

                  {(isStaff || canAssignAdvisor) && (
                    <View style={styles.detailRow}>
                      <MaterialIcons name="person" size={17} color={NAVY} />
                      <Text style={styles.smallLabel}>{tx("Buyer", "खरीदार")}:</Text>
                      <Text style={styles.detailValue}>
                        {visit.buyerId?.name || tx("Verified Buyer", "सत्यापित खरीदार")}
                      </Text>
                    </View>
                  )}
                </View>

                {Boolean(visit.buyerNote) && (
                  <Text style={styles.noteLine}>
                    <Text style={styles.smallLabel}>{tx("Note", "नोट")}: </Text>
                    {visit.buyerNote}
                  </Text>
                )}
                {Boolean(visit.staffNote) && (
                  <Text style={styles.noteLine}>
                    <Text style={styles.smallLabel}>
                      {tx("Advisor note", "एडवाइज़र नोट")}:{" "}
                    </Text>
                    {visit.staffNote}
                  </Text>
                )}

                <View style={styles.linkRow}>
                  {Boolean(prop?._id) && (
                    <TouchableOpacity
                      style={styles.secondaryBtn}
                      onPress={() => router.push(`/property/${prop!._id}` as any)}
                    >
                      <MaterialIcons name="home-work" size={17} color={NAVY} />
                      <Text style={styles.secondaryBtnText}>
                        {tx("Open Listing", "प्रॉपर्टी खोलें")}
                      </Text>
                    </TouchableOpacity>
                  )}
                  {Boolean(visit.inquiryId) && (isBuyer || isAssignedAdvisor) && (
                    <TouchableOpacity
                      style={styles.secondaryBtn}
                      onPress={() =>
                        router.push({
                          pathname: "/messages",
                          params: { inquiryId: visit.inquiryId },
                        } as any)
                      }
                    >
                      <MaterialIcons name="chat-bubble-outline" size={17} color={NAVY} />
                      <Text style={styles.secondaryBtnText}>
                        {tx("Open Chat", "चैट खोलें")}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>

              {/* Map & Directions */}
              {prop && !locationUnlocked ? (
                <View style={styles.lockedMapCard}>
                  <View style={styles.lockedMapIcon}>
                    <MaterialIcons name="lock-outline" size={24} color={NAVY} />
                  </View>
                  <Text style={styles.boldValue}>
                    {tx(
                      "Property location locked until meetup code is verified",
                      "4-अंकीय कोड सत्यापित होने तक प्रॉपर्टी लोकेशन लॉक है"
                    )}
                  </Text>
                  <Text style={[styles.mutedText, { textAlign: "center", maxWidth: 460 }]}>
                    {tx(
                      "Chat with the buyer to meet, enter their 4-digit code below to unlock the exact property pin and Open in Google Maps button.",
                      "खरीदार से मिलने के लिए चैट करें और नीचे 4-अंकीय कोड दर्ज कर प्रॉपर्टी लोकेशन व Google Maps खोलें।"
                    )}
                  </Text>
                </View>
              ) : hasMapCoords && prop ? (
                <View style={styles.mapCard}>
                  <View style={styles.mapWrap}>
                    <VerifiedPropertyMap
                      properties={[prop as any]}
                      onSelect={() => {}}
                      mapLayer="satellite"
                      showControls
                    />
                  </View>
                  <TouchableOpacity
                    style={styles.mapFooterBtn}
                    onPress={() => {
                      const url = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
                      window.open(url, "_blank", "noopener,noreferrer");
                    }}
                  >
                    <MaterialIcons name="directions" size={18} color="#0A45B5" />
                    <Text style={styles.mapFooterText}>
                      {tx("Open in Google Maps", "Google Maps में खोलें")}
                    </Text>
                    <MaterialIcons name="open-in-new" size={16} color="#0A45B5" />
                  </TouchableOpacity>
                </View>
              ) : null}

              {/* Actions */}
              {isActive && (isBuyer || isStaff || canAssignAdvisor) && (
                <View style={styles.card}>
                  {canAssignAdvisor &&
                    ["pending", "requested", "confirmed", "rescheduled"].includes(
                      visit.status
                    ) && (
                      <TouchableOpacity
                        disabled={busy}
                        style={styles.primaryBtn}
                        onPress={() => setAssignModalOpen(true)}
                      >
                        <MaterialIcons name="person-add-alt-1" size={19} color={NAVY} />
                        <Text style={styles.primaryBtnText}>
                          {visit.staffId?.name
                            ? tx("Change Assigned Advisor", "असाइन एडवाइज़र बदलें")
                            : tx("Assign Available Advisor", "उपलब्ध एडवाइज़र असाइन करें")}
                        </Text>
                      </TouchableOpacity>
                    )}

                  {((visit.status === "requested" && isStaff) || canConfirmReschedule) && (
                    <TouchableOpacity
                      disabled={busy}
                      style={[styles.primaryBtn, { backgroundColor: SUN }]}
                      onPress={() =>
                        void runAction(
                          () => siteVisitService.confirmVisit(visit._id),
                          tx(
                            "Site visit confirmed. Both parties notified.",
                            "साइट विज़िट पुष्ट हो गई।"
                          )
                        )
                      }
                    >
                      <MaterialIcons name="event-available" size={19} color={NAVY} />
                      <Text style={styles.primaryBtnText}>
                        {visit.status === "rescheduled"
                          ? tx("Confirm Rescheduled Slot", "बदला हुआ समय पुष्ट करें")
                          : tx("Confirm Site Visit", "साइट विज़िट पुष्ट करें")}
                      </Text>
                    </TouchableOpacity>
                  )}

                  {/* Buyer Meetup Code & GPS Check-In */}
                  {["confirmed", "rescheduled", "checked_in"].includes(visit.status) && (
                    <View style={styles.gpsSection}>
                      {isStaff && !isBuyer && !isCodeVerified ? (
                        <>
                          <Text style={styles.boldValue}>
                            {tx(
                              "Verify Buyer 4-Digit Code",
                              "खरीदार का 4-अंकीय कोड सत्यापित करें"
                            )}
                          </Text>
                          <Text style={styles.mutedText}>
                            {tx(
                              "Enter the 4-digit code shared by the buyer to unlock the property map pin and Open in Google Maps navigation.",
                              "प्रॉपर्टी लोकेशन और Google Maps नेविगेशन खोलने के लिए खरीदार का 4-अंकीय कोड दर्ज करें।"
                            )}
                          </Text>
                          <TextInput
                            value={codeInput}
                            onChangeText={(t) => {
                              setError("");
                              setCodeInput(t.replace(/\D/g, "").slice(0, 4));
                            }}
                            keyboardType="number-pad"
                            maxLength={4}
                            placeholder={tx(
                              "Enter buyer 4-digit code",
                              "खरीदार का 4-अंकीय कोड दर्ज करें"
                            )}
                            placeholderTextColor="#8B96A5"
                            style={styles.input}
                          />
                          <TouchableOpacity
                            disabled={busy}
                            style={[styles.primaryBtn, { backgroundColor: NAVY }]}
                            onPress={() => void verifyBuyerCodeAndUnlock()}
                          >
                            {busy ? (
                              <ActivityIndicator color={SUN} />
                            ) : (
                              <>
                                <MaterialIcons name="lock-open" size={19} color={SUN} />
                                <Text style={[styles.primaryBtnText, { color: "#FFF" }]}>
                                  {tx(
                                    "Verify Code & Unlock Location",
                                    "कोड सत्यापित करें व लोकेशन खोलें"
                                  )}
                                </Text>
                              </>
                            )}
                          </TouchableOpacity>
                        </>
                      ) : (
                        <>
                          {isStaff && !isBuyer && isCodeVerified && (
                            <View style={styles.codeVerifiedPill}>
                              <MaterialIcons name="verified" size={17} color={OK} />
                              <Text style={styles.codeVerifiedText}>
                                {tx(
                                  "Buyer 4-digit code verified · Location unlocked",
                                  "4-अंकीय कोड सत्यापित · लोकेशन अनलॉक है"
                                )}
                              </Text>
                            </View>
                          )}
                          {["confirmed", "checked_in"].includes(visit.status) && (
                            <>
                              <Text style={styles.boldValue}>
                                {tx(
                                  "On-Site GPS Location Check-In",
                                  "मौके पर GPS लोकेशन चेक-इन"
                                )}
                              </Text>
                              <Text style={styles.mutedText}>
                                {tx(
                                  "Records your live browser/device GPS coordinates against the property pin & parcel boundary.",
                                  "प्रॉपर्टी पिन के पास आपकी मौजूदा GPS लोकेशन दर्ज करता है।"
                                )}
                              </Text>
                              <TouchableOpacity
                                disabled={busy}
                                style={[styles.primaryBtn, { backgroundColor: NAVY }]}
                                onPress={() => void captureGpsAndCheckIn()}
                              >
                                {busy ? (
                                  <ActivityIndicator color={SUN} />
                                ) : (
                                  <>
                                    <MaterialIcons name="my-location" size={19} color={SUN} />
                                    <Text style={[styles.primaryBtnText, { color: "#FFF" }]}>
                                      {tx(
                                        "Record On-Site GPS Check-In",
                                        "साइट पर GPS चेक-इन दर्ज करें"
                                      )}
                                    </Text>
                                  </>
                                )}
                              </TouchableOpacity>
                            </>
                          )}
                        </>
                      )}
                    </View>
                  )}

                  {(visit.buyerCheckIn?.checkedInAt || visit.staffCheckIn?.checkedInAt) && (
                    <View style={styles.checkInSummary}>
                      {visit.buyerCheckIn?.checkedInAt && (
                        <Text style={styles.checkInRow}>
                          • {tx("Buyer checked in", "खरीदार चेक-इन")}:{" "}
                          {visit.buyerCheckIn.distanceMeters != null
                            ? `${visit.buyerCheckIn.distanceMeters}m ${
                                visit.buyerCheckIn.withinRange
                                  ? tx("(On site)", "(स्थल पर)")
                                  : tx("(Away from pin)", "(पिन से दूर)")
                              }`
                            : tx("Recorded", "दर्ज")}
                        </Text>
                      )}
                      {visit.staffCheckIn?.checkedInAt && (
                        <Text style={styles.checkInRow}>
                          • {tx("Advisor checked in", "एडवाइज़र चेक-इन")}:{" "}
                          {visit.staffCheckIn.distanceMeters != null
                            ? `${visit.staffCheckIn.distanceMeters}m ${
                                visit.staffCheckIn.withinRange
                                  ? tx("(On site)", "(स्थल पर)")
                                  : tx("(Away from pin)", "(पिन से दूर)")
                              }`
                            : tx("Recorded", "दर्ज")}
                          {visit.staffCheckIn.codeVerified
                            ? ` · ✓ ${tx("4-digit code verified", "4-अंकीय कोड सत्यापित")}`
                            : ""}
                        </Text>
                      )}
                    </View>
                  )}

                  {/* Advisor / Admin Complete & Close */}
                  {isStaff &&
                    ["confirmed", "checked_in"].includes(visit.status) &&
                    (isCodeVerified || user?.role === "admin") && (
                      <View style={styles.completeBox}>
                        <Text style={styles.boldValue}>
                          {tx(
                            "Close & Complete Site Visit",
                            "साइट विज़िट पूरी कर बंद करें"
                          )}
                        </Text>
                        <View style={styles.outcomeRow}>
                          {(
                            [
                              ["location_matched", tx("Location Matched", "लोकेशन मेल खाई")],
                              ["boundary_clarified", tx("Boundary Clarified", "सीमा स्पष्ट की")],
                              ["discrepancy_noted", tx("Discrepancy Noted", "अंतर दर्ज")],
                            ] as const
                          ).map(([key, label]) => {
                            const active = outcome === key;
                            return (
                              <TouchableOpacity
                                key={key}
                                style={[
                                  styles.outcomeChip,
                                  active && styles.outcomeChipActive,
                                ]}
                                onPress={() => setOutcome(key)}
                              >
                                <Text
                                  style={[
                                    styles.outcomeText,
                                    active && { color: "#FFF" },
                                  ]}
                                >
                                  {label}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                        <TextInput
                          value={reportNotes}
                          onChangeText={setReportNotes}
                          multiline
                          placeholder={tx(
                            "Verification observations (landmarks, road access, boundary status...)",
                            "सत्यापन विवरण (सड़क पहुंच, सीमा स्थिति आदि...)"
                          )}
                          placeholderTextColor="#8B96A5"
                          style={[styles.input, { minHeight: 74, textAlignVertical: "top" }]}
                        />
                        <TouchableOpacity
                          disabled={busy}
                          style={[styles.primaryBtn, { backgroundColor: OK }]}
                          onPress={() => {
                            const trimmedCode = codeInput.trim();
                            if (trimmedCode && !/^\d{4}$/.test(trimmedCode)) {
                              setError(
                                tx(
                                  "Enter the full 4-digit buyer check-in code.",
                                  "खरीदार का पूरा 4-अंकीय चेक-इन कोड दर्ज करें।"
                                )
                              );
                              return;
                            }
                            void runAction(
                              async () => {
                                const updated = await siteVisitService.completeVisit(
                                  visit._id,
                                  {
                                    outcome,
                                    notes: reportNotes.trim() || undefined,
                                    ...(trimmedCode ? { checkInCode: trimmedCode } : {}),
                                  }
                                );
                                if (trimmedCode) setCodeInput("");
                                return updated;
                              },
                              tx(
                                "Site visit verification completed.",
                                "साइट विज़िट सत्यापन पूरा हुआ।"
                              )
                            );
                          }}
                        >
                          <MaterialIcons name="verified" size={19} color="#FFF" />
                          <Text style={[styles.primaryBtnText, { color: "#FFF" }]}>
                            {tx("Complete & Close Visit", "विज़िट पूरी व बंद करें")}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    )}

                  {/* Reschedule / Cancel */}
                  {(isBuyer || isStaff) && (
                    <View style={styles.linkRow}>
                      {["pending", "requested", "confirmed", "rescheduled"].includes(
                        visit.status
                      ) && (
                        <TouchableOpacity
                          disabled={busy}
                          style={styles.secondaryBtn}
                          onPress={() => void openReschedule()}
                        >
                          <MaterialIcons name="edit-calendar" size={17} color={NAVY} />
                          <Text style={styles.secondaryBtnText}>
                            {tx("Reschedule", "समय बदलें")}
                          </Text>
                        </TouchableOpacity>
                      )}
                      <TouchableOpacity
                        disabled={busy}
                        style={[styles.secondaryBtn, { borderColor: "#FCA5A5" }]}
                        onPress={() =>
                          void runAction(
                            () =>
                              siteVisitService.cancelVisit(visit._id, {
                                reason: tx(
                                  "Cancelled from Site Visit screen",
                                  "साइट विज़िट स्क्रीन से रद्द"
                                ),
                              }),
                            tx("Site visit cancelled.", "साइट विज़िट रद्द कर दी गई।")
                          )
                        }
                      >
                        <MaterialIcons name="cancel" size={17} color="#B42318" />
                        <Text style={[styles.secondaryBtnText, { color: "#B42318" }]}>
                          {tx("Cancel Visit", "विज़िट रद्द करें")}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              )}

              {/* Completed Verification Report */}
              {visit.status === "completed" && visit.verificationReport && (
                <View style={[styles.card, { borderColor: OK }]}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.sectionTitle, { color: OK }]}>
                      {tx("Verification Report", "सत्यापन रिपोर्ट")}
                    </Text>
                    <MaterialIcons name="verified" size={22} color={OK} />
                  </View>
                  <Text style={styles.boldValue}>
                    {visit.verificationReport.outcome?.replace(/_/g, " ").toUpperCase()}
                  </Text>
                  {visit.verificationReport.distanceMeters != null && (
                    <Text style={styles.mutedText}>
                      {tx("Verified GPS distance", "सत्यापित GPS दूरी")}:{" "}
                      {visit.verificationReport.distanceMeters}m
                    </Text>
                  )}
                  {Boolean(visit.verificationReport.codeVerified) && (
                    <Text style={[styles.checkInRow, { color: OK }]}>
                      ✓ {tx("Buyer 4-digit code verified", "खरीदार का 4-अंकीय कोड सत्यापित")}
                    </Text>
                  )}
                  {Boolean(visit.verificationReport.notes) && (
                    <Text style={styles.noteBody}>{visit.verificationReport.notes}</Text>
                  )}
                </View>
              )}

              {/* Activity Timeline */}
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>
                  {tx("Visit Timeline", "विज़िट टाइमलाइन")}
                </Text>
                {(visit.history || []).map((entry, idx) => (
                  <View key={`${entry.action}-${idx}`} style={styles.timelineRow}>
                    <View style={styles.timelineDot} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.timelineAction}>
                        {formatTimelineAction(entry.action, tx)}
                      </Text>
                      <Text style={styles.smallLabel}>
                        {new Date(entry.at).toLocaleString()}
                      </Text>
                      {Boolean(entry.note) && (
                        <Text style={styles.noteBody}>{entry.note}</Text>
                      )}
                    </View>
                  </View>
                ))}
              </View>
            </View>
          )}
        </View>
        <WebFooter />
      </ScrollView>

      {/* Reschedule Modal */}
      <Modal
        visible={rescheduleOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setRescheduleOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setRescheduleOpen(false)}
          />
          <View style={styles.modalSheet}>
            <View style={styles.rowBetween}>
              <Text style={styles.sectionTitle}>
                {tx("Reschedule Site Visit (IST)", "विज़िट का समय बदलें (IST)")}
              </Text>
              <TouchableOpacity
                onPress={() => setRescheduleOpen(false)}
                style={styles.closeIconBtn}
              >
                <MaterialIcons name="close" size={20} color={NAVY} />
              </TouchableOpacity>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8, paddingVertical: 8 }}
            >
              {Array.from({ length: 10 }, (_, i) => istDateKey(i)).map((d) => (
                <TouchableOpacity
                  key={d}
                  style={[
                    styles.dateChip,
                    newDate === d && { backgroundColor: NAVY, borderColor: NAVY },
                  ]}
                  onPress={() => void refreshSlotsForDate(d)}
                >
                  <Text
                    style={[
                      styles.dateChipTxt,
                      newDate === d && { color: "#FFF" },
                    ]}
                  >
                    {d.slice(5)}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            {loadingSlots ? (
              <ActivityIndicator color={NAVY} style={{ marginVertical: 14 }} />
            ) : slotError ? (
              <View style={styles.errorBox}>
                <MaterialIcons name="error-outline" size={18} color="#B42318" />
                <Text style={styles.errorText}>{slotError}</Text>
              </View>
            ) : (
              <View style={styles.outcomeRow}>
                {slots.map((s) => (
                  <TouchableOpacity
                    key={s.slotStart}
                    disabled={!s.available}
                    style={[
                      styles.outcomeChip,
                      newSlot === s.slotStart &&
                        s.available &&
                        styles.outcomeChipActive,
                      !s.available && { opacity: 0.4 },
                    ]}
                    onPress={() => setNewSlot(s.slotStart)}
                  >
                    <Text
                      style={[
                        styles.outcomeText,
                        newSlot === s.slotStart &&
                          s.available && { color: "#FFF" },
                      ]}
                    >
                      {s.label.replace(" IST", "")}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
            <TextInput
              value={rescheduleReason}
              onChangeText={setRescheduleReason}
              placeholder={tx(
                "Reason for rescheduling (optional)",
                "समय बदलने का कारण (वैकल्पिक)"
              )}
              placeholderTextColor="#8B96A5"
              style={styles.input}
            />
            <TouchableOpacity
              disabled={busy || !newSlot}
              style={[styles.primaryBtn, (busy || !newSlot) && { opacity: 0.55 }]}
              onPress={() => {
                if (!visit) return;
                setRescheduleOpen(false);
                void runAction(
                  () =>
                    siteVisitService.rescheduleVisit(visit._id, {
                      scheduledDate: newDate,
                      slotStart: newSlot,
                      reason: rescheduleReason.trim() || undefined,
                    }),
                  tx("Site visit rescheduled.", "साइट विज़िट का समय बदल दिया गया।")
                );
              }}
            >
              <Text style={styles.primaryBtnText}>
                {tx("Save New Time Slot", "नया समय सहेजें")}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <AssignVisitAdvisorModal
        visit={visit}
        visible={assignModalOpen}
        onClose={() => setAssignModalOpen(false)}
        onAssigned={(updated) => {
          setVisit(updated);
          setFeedback(
            tx(
              "Advisor assigned and visit confirmed. Both buyer and advisor notified.",
              "एडवाइज़र असाइन कर दिया गया और दोनों को सूचना भेजी गई।"
            )
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    minHeight: "100%" as any,
    backgroundColor: CREAM,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "space-between",
  },
  container: {
    width: "100%",
    maxWidth: 960,
    alignSelf: "center",
    paddingHorizontal: 18,
    paddingVertical: 20,
    gap: 14,
  },
  topActionsBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  backToListBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.12)",
  },
  backToListText: {
    fontFamily: FONT_BODY,
    fontWeight: "800",
    fontSize: 13,
    color: NAVY,
  },
  refreshBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: SUN_SOFT,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: SUN,
  },
  refreshBtnText: {
    fontFamily: FONT_BODY,
    fontWeight: "800",
    fontSize: 13,
    color: NAVY,
  },
  loaderBox: {
    paddingVertical: 60,
    alignItems: "center",
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 20,
    gap: 12,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.08)",
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  statusPill: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
  },
  statusText: {
    fontFamily: FONT_BODY,
    fontWeight: "800",
    fontSize: 11.5,
  },
  codeBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: NAVY,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  codeLabel: {
    fontFamily: FONT_BODY,
    fontWeight: "700",
    fontSize: 10.5,
    color: "#CBD5E1",
  },
  codeDigits: {
    fontFamily: FONT_BODY,
    fontWeight: "800",
    fontSize: 14,
    letterSpacing: 1.5,
    color: SUN,
  },
  propTitle: {
    fontFamily: FONT_DISPLAY,
    fontWeight: "700",
    fontSize: 22,
    lineHeight: 28,
    color: NAVY,
  },
  inlineMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  mutedText: {
    fontFamily: FONT_BODY,
    fontSize: 13,
    lineHeight: 19,
    color: MUTED,
  },
  detailList: {
    gap: 8,
    backgroundColor: CREAM,
    borderRadius: 14,
    padding: 14,
  },
  detailRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  detailValue: {
    fontFamily: FONT_BODY,
    fontWeight: "700",
    fontSize: 13.5,
    color: NAVY,
  },
  detailDot: {
    color: MUTED,
    fontWeight: "800",
  },
  smallLabel: {
    fontFamily: FONT_BODY,
    fontWeight: "700",
    fontSize: 12.5,
    color: MUTED,
  },
  noteLine: {
    fontFamily: FONT_BODY,
    fontSize: 13,
    color: NAVY,
  },
  noteBody: {
    fontFamily: FONT_BODY,
    fontSize: 13,
    lineHeight: 18,
    color: NAVY,
  },
  linkRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    paddingTop: 4,
  },
  secondaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: CREAM,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.14)",
  },
  secondaryBtnText: {
    fontFamily: FONT_BODY,
    fontWeight: "800",
    fontSize: 13,
    color: NAVY,
  },
  lockedMapCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 26,
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.10)",
  },
  lockedMapIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: CREAM,
    alignItems: "center",
    justifyContent: "center",
  },
  mapCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.08)",
  },
  mapWrap: {
    height: 300,
    width: "100%",
  },
  mapFooterBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 13,
    borderTopWidth: 1,
    borderTopColor: "rgba(20, 38, 62, 0.08)",
    backgroundColor: "#FFFFFF",
  },
  mapFooterText: {
    fontFamily: FONT_BODY,
    fontWeight: "800",
    fontSize: 13.5,
    color: "#0A45B5",
  },
  gpsSection: {
    gap: 10,
    backgroundColor: CREAM,
    borderRadius: 14,
    padding: 14,
  },
  boldValue: {
    fontFamily: FONT_BODY,
    fontWeight: "800",
    fontSize: 15,
    color: NAVY,
  },
  input: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.14)",
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontFamily: FONT_BODY,
    fontSize: 14,
    color: NAVY,
  },
  primaryBtn: {
    minHeight: 46,
    borderRadius: 999,
    backgroundColor: SUN,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 18,
  },
  primaryBtnText: {
    fontFamily: FONT_BODY,
    fontWeight: "800",
    fontSize: 14,
    color: NAVY,
  },
  codeVerifiedPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: "#ECFDF3",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  codeVerifiedText: {
    fontFamily: FONT_BODY,
    fontWeight: "800",
    fontSize: 13,
    color: OK,
  },
  checkInSummary: {
    gap: 4,
    backgroundColor: "#F8FAFC",
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.08)",
  },
  checkInRow: {
    fontFamily: FONT_BODY,
    fontWeight: "600",
    fontSize: 13,
    color: NAVY,
  },
  completeBox: {
    gap: 10,
    backgroundColor: "#ECFDF3",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  outcomeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  outcomeChip: {
    backgroundColor: "#FFFFFF",
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.14)",
  },
  outcomeChipActive: {
    backgroundColor: NAVY,
    borderColor: NAVY,
  },
  outcomeText: {
    fontFamily: FONT_BODY,
    fontWeight: "700",
    fontSize: 12.5,
    color: NAVY,
  },
  sectionTitle: {
    fontFamily: FONT_DISPLAY,
    fontWeight: "700",
    fontSize: 17,
    color: NAVY,
  },
  timelineRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    paddingVertical: 4,
  },
  timelineDot: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: SUN,
    borderWidth: 2,
    borderColor: NAVY,
    marginTop: 5,
  },
  timelineAction: {
    fontFamily: FONT_BODY,
    fontWeight: "700",
    fontSize: 13.5,
    color: NAVY,
  },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FEF3F2",
    borderRadius: 12,
    padding: 12,
  },
  errorText: {
    flex: 1,
    fontFamily: FONT_BODY,
    fontWeight: "700",
    fontSize: 13,
    color: "#B42318",
  },
  successBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#ECFDF3",
    borderRadius: 12,
    padding: 12,
  },
  successText: {
    flex: 1,
    fontFamily: FONT_BODY,
    fontWeight: "700",
    fontSize: 13,
    color: OK,
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
    backgroundColor: "rgba(16, 35, 52, 0.54)",
  },
  modalSheet: {
    width: "100%",
    maxWidth: 560,
    backgroundColor: "#FFFFFF",
    borderRadius: 22,
    padding: 20,
    gap: 12,
  },
  closeIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: CREAM,
    alignItems: "center",
    justifyContent: "center",
  },
  dateChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: CREAM,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.12)",
  },
  dateChipTxt: {
    fontFamily: FONT_BODY,
    fontWeight: "700",
    fontSize: 13,
    color: NAVY,
  },
});
