import { MaterialIcons } from "@expo/vector-icons";
import * as Location from "expo-location";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  ActivityIndicator,
  Linking,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import Svg, { Line } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AccountHeaderBackdrop } from "../../components/AccountHeaderBackdrop";
import AssignVisitAdvisorModal from "../../components/AssignVisitAdvisorModal";
import { BrandLockup } from "../../components/BrandLockup";
import VerifiedPropertyMap from "../../components/VerifiedPropertyMap";
import { tx as translate, useL } from "../../src/i18n/localize";
import {
  extractSiteVisitError,
  siteVisitService,
} from "../../src/services/siteVisitService";
import { useAuthStore } from "../../src/store/authStore";
import type {
  SiteVisit,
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

function istDateKey(daysFromNow = 0) {
  const d = new Date(Date.now() + IST_OFFSET_MS + daysFromNow * 86400000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(
    2,
    "0"
  )}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

function formatVisitDate(dateStr: string) {
  const parsed = new Date(`${dateStr}T12:00:00+05:30`);
  if (!Number.isFinite(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function statusColors(status: SiteVisit["status"]) {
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

function formatTimelineAction(action: string, tx: (en: string, hi: string) => string) {
  switch (action) {
    case "requested":
      return tx("Visit requested", "विज़िट का अनुरोध किया गया");
    case "verifier_assigned":
      return tx("Assigned to verifier", "वेरिफायर को असाइन किया गया");
    case "advisor_assigned":
      return tx("Advisor assigned", "एडवाइज़र असाइन किया गया");
    case "advisor_reassigned":
      return tx("Advisor reassigned", "एडवाइज़र बदला गया");
    case "confirmed":
      return tx("Visit confirmed", "विज़िट कन्फ़र्म हुई");
    case "rescheduled":
      return tx("Visit rescheduled", "समय बदला गया");
    case "buyer_checked_in":
      return tx("Buyer checked in", "खरीदार चेक-इन");
    case "buyer_code_verified":
      return tx("4-digit code verified", "4-अंकीय कोड सत्यापित");
    case "code_locked":
      return tx("Code locked (5 failed tries)", "कोड लॉक (5 गलत प्रयास)");
    case "code_reset":
      return tx("4-digit code regenerated", "नया 4-अंकीय कोड जारी");
    case "staff_checked_in":
      return tx("Advisor checked in", "एडवाइज़र चेक-इन");
    case "completed":
      return tx("Verification completed", "सत्यापन पूरा हुआ");
    case "cancelled":
      return tx("Visit cancelled", "विज़िट रद्द");
    case "no_show":
      return tx("Marked no-show", "अनुपस्थित दर्ज");
    default:
      return action.replace(/_/g, " ");
  }
}

function VisitTimeline({ history, visible, tx }: {
  history: NonNullable<SiteVisit["history"]>;
  visible: boolean;
  tx: (en: string, hi: string) => string;
}) {
  const [progress] = useState(() => new Animated.Value(1));
  const played = useRef(false);

  useEffect(() => {
    if (!visible || played.current || history.length === 0) return;
    let active = true;
    const animation = Animated.timing(progress, { toValue: 1, duration: 650, useNativeDriver: true });
    void AccessibilityInfo.isReduceMotionEnabled().then(reduced => {
      if (!active || reduced) return;
      played.current = true;
      progress.setValue(0);
      animation.start();
    }).catch(() => {});
    return () => { active = false; animation.stop(); progress.setValue(1); };
  }, [visible, history.length, progress]);

  return <View style={styles.timelineList}>
    {history.length === 0 && <Text style={styles.mutedText}>{tx("No visit activity recorded yet.", "अभी कोई विज़िट गतिविधि दर्ज नहीं हुई है।")}</Text>}
    {history.map((entry, index) => {
      const latest = index === history.length - 1;
      const start = Math.min(index, 5) * 0.09;
      const range = [0, start + 0.001, start + 0.5, 1];
      const date = new Date(entry.at);
      return <Animated.View key={entry.action + "-" + entry.at + "-" + index}
        style={[styles.timelineRow, {
          opacity: progress.interpolate({ inputRange: range, outputRange: [0.45, 0.45, 1, 1] }),
          transform: [{ translateY: progress.interpolate({ inputRange: range, outputRange: [8, 8, 0, 0] }) }],
        }]}>
        <View style={styles.timelineRail} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {!latest && <View style={styles.timelineConnector}><Svg width="4" height="100%">
            <Line x1="2" x2="2" y1="0" y2="100%" stroke="#9AAABC" strokeWidth="2"
              strokeDasharray="1 5" strokeLinecap="round" />
          </Svg></View>}
          <View style={[styles.timelineDot, latest && styles.timelineDotLatest]} />
        </View>
        <View style={[styles.timelineEntry, latest && styles.timelineLatest]}>
          <Text style={styles.timelineAction}>{formatTimelineAction(entry.action, tx)}</Text>
          {Number.isFinite(date.getTime()) && <Text style={styles.smallLabel}>
            {date.toLocaleDateString(tx("en-IN", "hi-IN"), { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" })}
            {" · "}{date.toLocaleTimeString(tx("en-IN", "hi-IN"), { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" })} IST
          </Text>}
          {!!entry.note && <Text style={styles.timelineNote}>{entry.note}</Text>}
        </View>
      </Animated.View>;
    })}
  </View>;
}

export default function SiteVisitDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { language } = useL();
  const tx = useCallback((en: string, hi: string) => translate(language, en, hi), [language]);
  const user = useAuthStore((s) => s.user);
  const authState = useAuthStore((s) => s.authState);
  const authenticated = authState === "AUTHENTICATED" && Boolean(user);

  const [visit, setVisit] = useState<SiteVisit | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  // Check-in & verification report states
  const timelineTop = useRef(Infinity);
  const viewport = useRef({ top: 0, height: 0 });
  const [timelineVisible, setTimelineVisible] = useState(false);
  const checkTimeline = () => {
    if (viewport.current.height > 0 && viewport.current.top + viewport.current.height > timelineTop.current + 36) {
      setTimelineVisible(true);
    }
  };
  const [codeInput, setCodeInput] = useState("");
  const [outcome, setOutcome] =
    useState<SiteVisitVerificationOutcome>("location_matched");
  const [reportNotes, setReportNotes] = useState("");

  // Reschedule modal state
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [newDate, setNewDate] = useState(() => istDateKey(0));
  const [slots, setSlots] = useState<VisitAvailabilitySlot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [slotError, setSlotError] = useState("");
  const [newSlot, setNewSlot] = useState("");
  const [rescheduleReason, setRescheduleReason] = useState("");
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [cancelModalMode, setCancelModalMode] = useState<"cancel" | "no_show" | null>(
    null
  );
  const [cancelReasonInput, setCancelReasonInput] = useState("");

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
    const raceTimeout = <T,>(promise: Promise<T>, ms: number) =>
      new Promise<T>((resolve, reject) => {
        const id = setTimeout(() => reject(new Error("GPS_TIMEOUT")), ms);
        promise.then(
          (val) => {
            clearTimeout(id);
            resolve(val);
          },
          (err) => {
            clearTimeout(id);
            reject(err);
          }
        );
      });
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== "granted") {
        throw new Error(
          tx(
            "Location permission is required to verify you are at the property site.",
            "प्रॉपर्टी स्थल पर उपस्थिति सत्यापित करने के लिए लोकेशन की अनुमति ज़रूरी है।"
          )
        );
      }
      let pos: Location.LocationObject | null = null;
      try {
        pos = await raceTimeout(
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
          8000
        );
      } catch {
        try {
          pos = await raceTimeout(
            Location.getCurrentPositionAsync({
              accuracy: Location.Accuracy.Balanced,
            }),
            7000
          );
        } catch {
          pos = await Location.getLastKnownPositionAsync({
            maxAge: 120000,
            requiredAccuracy: 500,
          });
        }
      }
      if (!pos) {
        throw new Error(
          tx(
            "GPS fix timed out. Move to an open area and try again.",
            "GPS लोकेशन मिलने में समय लगा। खुले स्थान पर जाकर फिर प्रयास करें।"
          )
        );
      }
      const updated = await siteVisitService.checkInVisit(visit._id, {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracyMeters: pos.coords.accuracy ?? undefined,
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
        const perm = await Location.getForegroundPermissionsAsync();
        if (perm.status === "granted") {
          const quick =
            (await Promise.race([
              Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
              new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000)),
            ])) || (await Location.getLastKnownPositionAsync({ maxAge: 180000 }));
          if (quick) {
            coords = {
              lat: quick.coords.latitude,
              lng: quick.coords.longitude,
              accuracyMeters: quick.coords.accuracy ?? undefined,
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
          "4-digit code verified. Property location & Open in Map are now unlocked.",
          "4-अंकीय कोड सत्यापित हो गया। प्रॉपर्टी लोकेशन और Open in Map अनलॉक हो गया है।"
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
  const isCodeLocked = Boolean(
    visit?.staffCheckIn?.lockedAt ||
      (visit?.staffCheckIn?.failedCodeAttempts ?? 0) >= 5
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
  const lat = prop?.location?.lat;
  const lng = prop?.location?.lng;

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <View style={[styles.header, { paddingTop: insets.top + 14 }]}>
        <AccountHeaderBackdrop top={insets.top + 4} />
        <View style={styles.headerInner}>
          <View style={styles.topRow}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={tx("Go back", "वापस जाएँ")}
              style={styles.iconBtn}
              onPress={() =>
                router.canGoBack() ? router.back() : router.replace("/visits" as any)
              }
            >
              <MaterialIcons name="arrow-back" size={22} color="#FFF" />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <BrandLockup />
            </View>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={tx("Refresh visit", "विज़िट रीफ़्रेश करें")}
              style={styles.iconBtn}
              onPress={() => void loadVisit(true)}
            >
              <MaterialIcons name="refresh" size={20} color="#FFF" />
            </TouchableOpacity>
          </View>
          <View style={styles.titleGroup}>
            <Text
              accessibilityRole="header"
              style={styles.headerTitle}
            >
              {tx("Site visit pass", "साइट विज़िट पास")}
            </Text>
          </View>
        </View>
      </View>

      {!authenticated ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>
            {tx("Sign in required", "साइन इन ज़रूरी है")}
          </Text>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => router.replace("/login")}
          >
            <Text style={styles.primaryBtnText}>
              {tx("Go to sign in", "साइन इन करें")}
            </Text>
          </TouchableOpacity>
        </View>
      ) : loading ? (
        <View style={styles.loaderBox}>
          <ActivityIndicator color={NAVY} size="large" />
        </View>
      ) : !visit ? (
        <View style={styles.card}>
          <Text style={styles.errorText}>
            {error || tx("Site visit not found.", "साइट विज़िट नहीं मिली।")}
          </Text>
        </View>
      ) : (
        <ScrollView
          onLayout={event => { viewport.current.height = event.nativeEvent.layout.height; checkTimeline(); }}
          onScroll={event => { viewport.current.top = event.nativeEvent.contentOffset.y; checkTimeline(); }}
          scrollEventThrottle={32}
          contentContainerStyle={[
            styles.body,
            { paddingBottom: Math.max(insets.bottom, 24) + 32 },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void loadVisit(true)}
              tintColor={NAVY}
            />
          }
        >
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

          {/* Status & Schedule Card */}
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <View
                style={[
                  styles.statusPill,
                  { backgroundColor: statusColors(visit.status).bg },
                ]}
              >
                <View
                  style={[
                    styles.statusDot,
                    { backgroundColor: statusColors(visit.status).fg },
                  ]}
                />
                <Text
                  style={[
                    styles.statusText,
                    { color: statusColors(visit.status).fg },
                  ]}
                >
                  {visit.status.replace(/_/g, " ").toUpperCase()}
                </Text>
              </View>
              {Boolean(visit.checkInCode) &&
              isBuyer &&
              !["confirmed", "rescheduled", "checked_in"].includes(visit.status) ? (
                <View style={styles.codeBox}>
                  <Text style={styles.codeLabel}>
                    {tx("CODE", "कोड")}
                  </Text>
                  <Text style={styles.codeDigits}>{visit.checkInCode}</Text>
                </View>
              ) : (
                <Text style={styles.passRefText}>
                  #{String(visit._id).slice(-6).toUpperCase()}
                </Text>
              )}
            </View>

            <View style={{ gap: 4 }}>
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

            {Boolean(visit.checkInCode) &&
              isBuyer &&
              ["confirmed", "rescheduled", "checked_in"].includes(visit.status) && (
                <View style={styles.buyerCodeBanner}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <View style={styles.inlineMeta}>
                      <MaterialIcons name="verified-user" size={14} color={NAVY} />
                      <Text style={styles.buyerCodeTitle}>
                        {tx("MEETUP PASSCODE", "मीटअप पासकोड")}
                      </Text>
                    </View>
                    <Text style={styles.buyerCodeHint}>
                      {tx(
                        "Share this 4-digit code only in person with your Advisor at the site.",
                        "यह 4-अंकीय कोड केवल साइट पर मिलने पर अपने एडवाइज़र को बताएं।"
                      )}
                    </Text>
                  </View>
                  <View style={styles.buyerCodeDigitBox}>
                    <Text style={styles.buyerCodeBig}>{visit.checkInCode}</Text>
                  </View>
                </View>
              )}

            <View style={styles.schedulePanel}>
              <View style={styles.scheduleIcon} accessibilityElementsHidden importantForAccessibility="no">
                <MaterialIcons name="event" size={21} color={NAVY} />
              </View>
              <View style={styles.scheduleCopy}>
                <Text style={styles.metaTileLabel}>{tx("VISIT SCHEDULE", "विज़िट का समय")}</Text>
                <Text style={styles.scheduleDate}>{formatVisitDate(visit.scheduledDate)}</Text>
                <Text style={styles.scheduleTime}>{visit.slotLabel}</Text>
              </View>
            </View>

            <View style={styles.metaGrid}>
              <View style={styles.metaTile}>
                <View style={styles.metaLabelRow}>
                  <MaterialIcons name="support-agent" size={14} color={MUTED} />
                  <Text style={styles.metaTileLabel}>
                    {tx("ADVISOR", "एडवाइज़र")}
                  </Text>
                </View>
                <Text style={styles.metaTileValue}>
                  {visit.staffId?.name
                    ? `${visit.staffId.name}${visit.staffId.advisorCode ? `\n(${visit.staffId.advisorCode})` : ""}`
                    : visit.assignedVerifierId?.name
                      ? `${tx("Pending assignment", "असाइनमेंट लंबित")}\n(${tx("Verifier", "वेरिफायर")}: ${visit.assignedVerifierId.name})`
                      : tx("Pending assignment", "असाइनमेंट लंबित")}
                </Text>
              </View>

              <View style={styles.metaTile}>
                <View style={styles.metaLabelRow}>
                  <MaterialIcons name="group" size={14} color={MUTED} />
                  <Text style={styles.metaTileLabel}>
                    {tx("VISITORS", "आगंतुक")}
                  </Text>
                </View>
                <Text style={styles.metaTileValue}>
                  {visit.visitorsCount}{" "}
                  {visit.visitorsCount === 1
                    ? tx("Visitor", "आगंतुक")
                    : tx("Visitors", "आगंतुक")}
                </Text>
              </View>
            </View>

            {(isStaff || canAssignAdvisor) && (
              <View style={styles.buyerInfoRow}>
                <MaterialIcons name="person" size={16} color={NAVY} />
                <Text style={styles.smallLabel}>{tx("Buyer", "खरीदार")}:</Text>
                <Text style={styles.detailValue}>
                  {visit.buyerId?.name || tx("Verified Buyer", "सत्यापित खरीदार")}
                </Text>
              </View>
            )}

            {visit.status === "pending" && !visit.staffId?.name && (
              <Text style={styles.mutedText}>
                {tx(
                  "Your request is pending advisor assignment. You will get a notification once an advisor is assigned.",
                  "आपका अनुरोध एडवाइज़र असाइन होने तक लंबित है। एडवाइज़र असाइन होते ही आपको सूचना मिलेगी।"
                )}
              </Text>
            )}

            {Boolean(visit.buyerNote) && (
              <View style={styles.noteBox}>
                <Text style={styles.smallLabel}>{tx("Buyer note", "खरीदार नोट")}</Text>
                <Text style={styles.noteLine}>{visit.buyerNote}</Text>
              </View>
            )}
            {Boolean(visit.staffNote) && (
              <View style={styles.noteBox}>
                <Text style={styles.smallLabel}>{tx("Advisor note", "एडवाइज़र नोट")}</Text>
                <Text style={styles.noteLine}>{visit.staffNote}</Text>
              </View>
            )}

            <View style={styles.linkRow}>
              {Boolean(prop?._id) && (
                <TouchableOpacity
                  accessibilityRole="button"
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
                  accessibilityRole="button"
                  style={[styles.secondaryBtn, styles.chatActionBtn]}
                  onPress={() =>
                    router.push({
                      pathname: "/(tabs)/messages",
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
                <MaterialIcons name="lock-outline" size={22} color={NAVY} />
              </View>
              <Text style={styles.boldValue}>
                {tx(
                  "Property location locked until meetup code is verified",
                  "4-अंकीय कोड सत्यापित होने तक प्रॉपर्टी लोकेशन लॉक है"
                )}
              </Text>
              <Text style={styles.mutedText}>
                {tx(
                  "Meet the buyer and enter their 4-digit code below to reveal the exact property pin and Open in Map navigation.",
                  "खरीदार से मिलकर नीचे उनका 4-अंकीय कोड दर्ज करें, जिसके बाद सही प्रॉपर्टी पिन और Open in Map खुल जाएगा।"
                )}
              </Text>
            </View>
          ) : (
            typeof lat === "number" &&
            typeof lng === "number" &&
            Number.isFinite(lat) &&
            Number.isFinite(lng) &&
            prop && (
              <View style={styles.mapCard}>
                <View style={styles.mapCardHeader}>
                  <View style={styles.inlineMeta}>
                    <MaterialIcons name="location-pin" size={16} color={NAVY} />
                    <Text style={styles.sectionTitle}>
                      {tx("Property Location", "प्रॉपर्टी लोकेशन")}
                    </Text>
                  </View>
                  <View style={styles.mapUnlockedTag}>
                    <Text style={styles.mapUnlockedTagText}>
                      {tx("Verified Pin", "सत्यापित पिन")}
                    </Text>
                  </View>
                </View>
                <View style={styles.mapWrap}>
                  <VerifiedPropertyMap properties={[prop as any]} onSelect={() => {}} />
                </View>
                <TouchableOpacity
                  accessibilityRole="button"
                  style={styles.mapFooterBtn}
                  onPress={() =>
                    void Linking.openURL(
                      `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
                    )
                  }
                >
                  <MaterialIcons name="directions" size={18} color={NAVY} />
                  <Text style={styles.directionsLink}>
                    {tx("Get directions", "दिशा-निर्देश देखें")}
                  </Text>
                  <MaterialIcons name="open-in-new" size={15} color={NAVY} />
                </TouchableOpacity>
              </View>
            )
          )}

          {/* Action Controls */}
          {isActive && (isBuyer || isStaff || canAssignAdvisor) && (
            <View style={styles.card}>

              {canAssignAdvisor &&
                ["pending", "requested", "confirmed", "rescheduled"].includes(
                  visit.status
                ) && (
                  <TouchableOpacity
                    disabled={busy}
                    style={[styles.primaryBtn, { backgroundColor: SUN_SOFT, borderWidth: 1, borderColor: SUN }]}
                    onPress={() => setAssignModalOpen(true)}
                  >
                    <MaterialIcons name="person-add-alt-1" size={19} color={NAVY} />
                    <Text style={styles.primaryBtnText}>
                      {visit.staffId?.name
                        ? tx("Assign / Change Available Advisor", "उपलब्ध एडवाइज़र असाइन / बदलें")
                        : tx("Assign Available Advisor", "उपलब्ध एडवाइज़र असाइन करें")}
                    </Text>
                  </TouchableOpacity>
                )}

              {((visit.status === "requested" && isStaff) ||
                canConfirmReschedule) && (
                <TouchableOpacity
                  disabled={busy}
                  style={styles.primaryBtn}
                  onPress={() =>
                    void runAction(
                      () => siteVisitService.confirmVisit(visit._id),
                      tx("Site visit confirmed.", "साइट विज़िट कन्फ़र्म हो गई।")
                    )
                  }
                >
                  <MaterialIcons name="check-circle" size={19} color={NAVY} />
                  <Text style={styles.primaryBtnText}>
                    {tx("Confirm Site Visit", "साइट विज़िट कन्फ़र्म करें")}
                  </Text>
                </TouchableOpacity>
              )}

              {/* Buyer Meetup Code & GPS Check-In */}
              {["confirmed", "rescheduled", "checked_in"].includes(visit.status) && (
                <View style={styles.gpsSection}>
                  {isStaff && !isBuyer && !isCodeVerified ? (
                    isCodeLocked ? (
                      <View style={styles.lockedCodeBox}>
                        <MaterialIcons name="gpp-bad" size={20} color="#B42318" />
                        <View style={{ flex: 1, gap: 4 }}>
                          <Text style={styles.boldValue}>
                            {tx(
                              "4-Digit Code Verification Locked",
                              "4-अंकीय कोड सत्यापन लॉक है"
                            )}
                          </Text>
                          <Text style={styles.mutedText}>
                            {tx(
                              "Locked after 5 failed attempts. Ask an Admin or Verifier to regenerate a new visit code.",
                              "5 गलत प्रयासों के बाद लॉक हो गया है। नया कोड जारी करने के लिए एडमिन या वेरिफायर से संपर्क करें।"
                            )}
                          </Text>
                        </View>
                      </View>
                    ) : (
                    <>
                      <Text style={styles.boldValue}>
                        {tx(
                          "Verify Buyer 4-Digit Code",
                          "खरीदार का 4-अंकीय कोड सत्यापित करें"
                        )}
                      </Text>
                      <Text style={styles.mutedText}>
                        {tx(
                          "Enter the 4-digit code shared by the buyer to unlock the property map pin and Open in Map navigation.",
                          "प्रॉपर्टी लोकेशन और Open in Map खोलने के लिए खरीदार द्वारा दिया गया 4-अंकीय कोड दर्ज करें।"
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
                    )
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
                              "Records your live GPS coordinates against the property pin & parcel boundary.",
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

              {/* Recorded Check-In Distances */}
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

              {/* Staff Location Verification Completion Form */}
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
                          const updated = await siteVisitService.completeVisit(visit._id, {
                            outcome,
                            notes: reportNotes.trim() || undefined,
                            ...(trimmedCode ? { checkInCode: trimmedCode } : {}),
                          });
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

                  {canAssignAdvisor && isCodeLocked && (
                    <TouchableOpacity
                      disabled={busy}
                      style={[
                        styles.secondaryBtn,
                        { backgroundColor: SUN_SOFT, borderColor: SUN },
                      ]}
                      onPress={() =>
                        void runAction(
                          () => siteVisitService.resetCode(visit._id),
                          tx(
                            "New 4-digit visit code issued to the buyer.",
                            "खरीदार को नया 4-अंकीय कोड जारी किया गया।"
                          )
                        )
                      }
                    >
                      <MaterialIcons name="lock-reset" size={18} color={NAVY} />
                      <Text style={styles.secondaryBtnText}>
                        {tx("Regenerate 4-Digit Code", "नया 4-अंकीय कोड जारी करें")}
                      </Text>
                    </TouchableOpacity>
                  )}

              {/* Reschedule / Cancel / No-Show Row */}
              {(isBuyer || isStaff || canAssignAdvisor) && (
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
                  {(isStaff || canAssignAdvisor) &&
                    ["confirmed", "rescheduled", "checked_in"].includes(
                      visit.status
                    ) && (
                      <TouchableOpacity
                        disabled={busy}
                        style={[styles.secondaryBtn, { borderColor: "#F59E0B" }]}
                        onPress={() => {
                          setCancelReasonInput("");
                          setCancelModalMode("no_show");
                        }}
                      >
                        <MaterialIcons name="person-off" size={17} color="#B45309" />
                        <Text style={[styles.secondaryBtnText, { color: "#B45309" }]}>
                          {tx("Mark No-Show", "अनुपस्थित दर्ज करें")}
                        </Text>
                      </TouchableOpacity>
                    )}
                  <TouchableOpacity
                    disabled={busy}
                    style={[styles.secondaryBtn, { borderColor: "#FCA5A5" }]}
                    onPress={() => {
                      setCancelReasonInput("");
                      setCancelModalMode("cancel");
                    }}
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

          {/* Completed Report */}
          {visit.status === "completed" && visit.verificationReport && (
            <View style={[styles.card, styles.reportCard]}>
              <View style={styles.rowBetween}>
                <View style={styles.reportIcon}><MaterialIcons name="verified" size={21} color={OK} /></View>
                <Text style={styles.reportHeading}>{tx("Verification report", "सत्यापन रिपोर्ट")}</Text>
              </View>
              <Text style={styles.boldValue}>
                {visit.verificationReport.outcome?.replace(/_/g, " ").replace(/^./, char => char.toUpperCase())}
              </Text>
              {visit.verificationReport.distanceMeters != null && (
                <Text style={styles.mutedText}>
                  {tx("Verified GPS distance", "सत्यापित GPS दूरी")}:{" "}
                  {visit.verificationReport.distanceMeters.toLocaleString("en-IN")} m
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

          <View style={[styles.card, styles.timelineCard]}
            onLayout={event => { timelineTop.current = event.nativeEvent.layout.y; checkTimeline(); }}>
            <View style={styles.timelineHeading}>
              <View style={styles.timelineIcon}><MaterialIcons name="history" size={21} color={NAVY} /></View>
              <Text accessibilityRole="header" style={styles.timelineTitle}>
                {tx("Visit activity timeline", "विज़िट गतिविधि समयरेखा")}
              </Text>
            </View>
            <VisitTimeline history={visit.history || []} tx={tx} visible={timelineVisible} />
          </View>
        </ScrollView>
      )}

      {/* Reschedule Modal */}
      <Modal
        visible={rescheduleOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setRescheduleOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setRescheduleOpen(false)}
          />
          <View
            style={[
              styles.modalSheet,
              { paddingBottom: Math.max(insets.bottom, 20) },
            ]}
          >
            <Text style={styles.sectionTitle}>
              {tx("Reschedule Site Visit (IST)", "विज़िट का समय बदलें (IST)")}
            </Text>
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
      <Modal
        visible={Boolean(cancelModalMode)}
        transparent
        animationType="slide"
        onRequestClose={() => setCancelModalMode(null)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setCancelModalMode(null)}
          />
          <View
            style={[
              styles.modalSheet,
              { paddingBottom: Math.max(insets.bottom, 20) },
            ]}
          >
            <Text style={styles.sectionTitle}>
              {cancelModalMode === "no_show"
                ? tx("Mark Buyer No-Show", "खरीदार अनुपस्थित दर्ज करें")
                : tx("Cancel Site Visit", "साइट विज़िट रद्द करें")}
            </Text>
            <Text style={styles.mutedText}>
              {cancelModalMode === "no_show"
                ? tx(
                    "Closes this confirmed visit as no-show without requiring the 4-digit meetup code.",
                    "4-अंकीय कोड के बिना इस विज़िट को अनुपस्थित (no-show) के रूप में बंद करता है।"
                  )
                : tx(
                    "Add a short reason for cancelling this site visit (optional).",
                    "साइट विज़िट रद्द करने का कारण लिखें (वैकल्पिक)।"
                  )}
            </Text>
            <TextInput
              value={cancelReasonInput}
              onChangeText={setCancelReasonInput}
              multiline
              maxLength={500}
              placeholder={
                cancelModalMode === "no_show"
                  ? tx(
                      "e.g. Waited 30 mins on site, buyer unreachable",
                      "जैसे: साइट पर 30 मिनट इंतजार किया, खरीदार से संपर्क नहीं हुआ"
                    )
                  : tx(
                      "e.g. Schedule changed, booking another slot",
                      "जैसे: समय बदल गया, नया स्लॉट बुक करेंगे"
                    )
              }
              placeholderTextColor="#8B96A5"
              style={[styles.input, { minHeight: 74, textAlignVertical: "top" }]}
            />
            <TouchableOpacity
              disabled={busy}
              style={[
                styles.primaryBtn,
                {
                  backgroundColor:
                    cancelModalMode === "no_show" ? "#B45309" : "#B42318",
                },
              ]}
              onPress={() => {
                if (!visit || !cancelModalMode) return;
                const mode = cancelModalMode;
                const trimmedReason = cancelReasonInput.trim();
                setCancelModalMode(null);
                void runAction(
                  () =>
                    siteVisitService.cancelVisit(visit._id, {
                      reason:
                        trimmedReason ||
                        (mode === "no_show"
                          ? tx("Buyer did not arrive on site", "खरीदार मौके पर नहीं पहुंचा")
                          : tx("Cancelled from Site Visit screen", "साइट विज़िट स्क्रीन से रद्द")),
                      noShow: mode === "no_show",
                    }),
                  mode === "no_show"
                    ? tx("Site visit marked as no-show.", "साइट विज़िट अनुपस्थित दर्ज की गई।")
                    : tx("Site visit cancelled.", "साइट विज़िट रद्द कर दी गई।")
                );
              }}
            >
              <Text style={[styles.primaryBtnText, { color: "#FFF" }]}>
                {cancelModalMode === "no_show"
                  ? tx("Confirm No-Show", "अनुपस्थित कन्फ़र्म करें")
                  : tx("Confirm Cancellation", "रद्द करना कन्फ़र्म करें")}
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
              "Advisor assigned to site visit successfully.",
              "साइट विज़िट के लिए एडवाइज़र सफलतापूर्वक असाइन हो गया।"
            )
          );
          setAssignModalOpen(false);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: CREAM },
  header: {
    backgroundColor: NAVY,
    overflow: "hidden",
    paddingHorizontal: 18,
    paddingBottom: 20,
    borderBottomLeftRadius: 26,
    borderBottomRightRadius: 26,
  },
  headerInner: {
    width: "100%",
    maxWidth: 760,
    alignSelf: "center",
    gap: 12,
  },
  topRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  titleGroup: { gap: 5, paddingTop: 6 },
  headerTitle: {
    fontSize: 28,
    lineHeight: 34,
    fontFamily: "FrauncesBold",
    color: "#FFF",
  },
  body: {
    padding: 16,
    gap: 14,
    maxWidth: 760,
    width: "100%",
    alignSelf: "center",
  },
  loaderBox: { padding: 40, alignItems: "center" },
  card: {
    backgroundColor: "#FFF",
    borderRadius: 22,
    padding: 18,
    gap: 14,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.08)",
    shadowColor: "#0B1B3F",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.04,
    shadowRadius: 10,
    elevation: 1,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 8,
  },
  statusPill: {
    backgroundColor: SUN_SOFT,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  statusText: {
    fontFamily: "ManropeExtraBold",
    fontSize: 11,
    letterSpacing: 0.4,
    color: NAVY,
  },
  passRefText: {
    fontFamily: "ManropeBold",
    fontSize: 11.5,
    color: MUTED,
    letterSpacing: 0.6,
  },
  codeBox: {
    backgroundColor: NAVY,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  codeLabel: {
    fontFamily: "ManropeBold",
    fontSize: 10,
    color: "rgba(255,255,255,0.75)",
  },
  codeDigits: {
    fontFamily: "ManropeExtraBold",
    fontSize: 14,
    color: SUN,
    letterSpacing: 1.2,
  },
  propTitle: { fontFamily: "FrauncesBold", fontSize: 20, lineHeight: 26, color: NAVY },
  inlineMeta: { flexDirection: "row", alignItems: "center", gap: 5 },
  sectionTitle: { fontFamily: "ManropeExtraBold", fontSize: 15, color: NAVY },
  mutedText: { fontFamily: "Manrope", fontSize: 13, color: MUTED },
  smallLabel: { fontFamily: "ManropeBold", fontSize: 11.5, color: MUTED },
  boldValue: { fontFamily: "ManropeExtraBold", fontSize: 13.5, color: NAVY },
  schedulePanel: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    backgroundColor: CREAM,
    padding: 12,
    borderRadius: 14,
  },
  scheduleIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: SUN_SOFT,
  },
  scheduleCopy: { flex: 1, gap: 3 },
  scheduleDate: { fontFamily: "ManropeExtraBold", fontSize: 15, color: NAVY },
  scheduleTime: { fontFamily: "ManropeBold", fontSize: 13, color: MUTED },
  metaGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  metaTile: {
    flexGrow: 1,
    flexBasis: "43%",
    backgroundColor: "#FBFAF7",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.06)",
  },
  metaLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  metaTileLabel: {
    fontFamily: "ManropeExtraBold",
    fontSize: 10,
    letterSpacing: 0.6,
    color: MUTED,
  },
  metaTileValue: {
    fontFamily: "ManropeExtraBold",
    fontSize: 13,
    lineHeight: 18,
    color: NAVY,
  },
  buyerInfoRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: CREAM,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  detailList: {
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.08)",
    paddingVertical: 10,
    gap: 8,
  },
  detailRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
  },
  detailValue: {
    fontFamily: "ManropeBold",
    fontSize: 13,
    color: NAVY,
  },
  detailDot: {
    fontFamily: "ManropeBold",
    fontSize: 13,
    color: MUTED,
  },
  noteBox: {
    backgroundColor: "#F8FAFC",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 3,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.07)",
  },
  noteLine: {
    fontFamily: "Manrope",
    fontSize: 13,
    lineHeight: 19,
    color: NAVY,
  },
  noteBody: { fontFamily: "Manrope", fontSize: 13, color: NAVY },
  linkRow: { flexDirection: "row", flexWrap: "wrap", gap: 10, paddingTop: 2 },
  secondaryBtn: {
    flex: 1,
    minWidth: 130,
    minHeight: 44,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.14)",
    backgroundColor: CREAM,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    paddingHorizontal: 14,
  },
  chatActionBtn: {
    backgroundColor: SUN,
    borderColor: SUN,
  },
  secondaryBtnText: {
    fontFamily: "ManropeExtraBold",
    fontSize: 13,
    color: NAVY,
  },
  directionsLink: {
    fontFamily: "ManropeExtraBold",
    fontSize: 13.5,
    color: NAVY,
  },
  mapCard: {
    backgroundColor: "#FFF",
    borderRadius: 22,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.08)",
    shadowColor: "#0B1B3F",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.04,
    shadowRadius: 10,
    elevation: 2,
  },
  mapCardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(20, 38, 62, 0.07)",
  },
  mapUnlockedTag: {
    backgroundColor: "#ECFDF3",
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  mapUnlockedTagText: {
    fontFamily: "ManropeExtraBold",
    fontSize: 11,
    color: OK,
  },
  lockedMapCard: {
    backgroundColor: "#FFF",
    borderRadius: 20,
    padding: 18,
    gap: 8,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.09)",
    alignItems: "flex-start",
  },
  lockedMapIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: SUN_SOFT,
    alignItems: "center",
    justifyContent: "center",
  },
  mapWrap: { height: 200 },
  mapFooterBtn: {
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 11,
    borderTopWidth: 1,
    borderTopColor: "rgba(20, 38, 62, 0.08)",
  },
  gpsSection: {
    backgroundColor: CREAM,
    borderRadius: 14,
    padding: 12,
    gap: 8,
  },
  completeBox: {
    backgroundColor: CREAM,
    borderRadius: 14,
    padding: 12,
    gap: 10,
  },
  checkInSummary: {
    backgroundColor: "#ECFDF3",
    borderRadius: 12,
    padding: 10,
    gap: 4,
  },
  checkInRow: { fontFamily: "ManropeBold", fontSize: 12.5, color: "#065F46" },
  codeVerifiedPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: "#ECFDF3",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  codeVerifiedText: {
    fontFamily: "ManropeExtraBold",
    fontSize: 12.5,
    color: "#065F46",
  },
  outcomeRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  outcomeChip: {
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: "#FFF",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.14)",
  },
  outcomeChipActive: { backgroundColor: NAVY, borderColor: NAVY },
  outcomeText: { fontFamily: "ManropeBold", fontSize: 12, color: NAVY },
  input: {
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: "#FFF",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.15)",
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontFamily: "Manrope",
    fontSize: 13.5,
    color: NAVY,
  },
  primaryBtn: {
    minHeight: 48,
    borderRadius: 999,
    backgroundColor: SUN,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 18,
  },
  primaryBtnText: {
    fontFamily: "ManropeExtraBold",
    fontSize: 14,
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
  errorText: { fontFamily: "ManropeBold", fontSize: 12.5, color: "#B42318", flex: 1 },
  successBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#ECFDF3",
    borderRadius: 12,
    padding: 12,
  },
  successText: { fontFamily: "ManropeBold", fontSize: 12.5, color: OK, flex: 1 },
  reportCard: { backgroundColor: "#F5FCF7", borderColor: "#CAE7D3" },
  reportIcon: { width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#E1F4E8" },
  reportHeading: { flex: 1, color: NAVY, fontFamily: "ManropeExtraBold", fontSize: 16 },
  timelineCard: { gap: 16 },
  timelineHeading: { flexDirection: "row", alignItems: "center", gap: 10 },
  timelineIcon: { width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: SUN_SOFT },
  timelineTitle: { flex: 1, fontFamily: "ManropeExtraBold", color: NAVY, fontSize: 16 },
  timelineList: { marginLeft: 2 },
  timelineRow: { flexDirection: "row", gap: 10 },
  timelineRail: { width: 16, alignItems: "center" },
  timelineConnector: { position: "absolute", top: 18, bottom: -10, left: 6, width: 4 },
  timelineDot: { width: 11, height: 11, borderRadius: 6, marginTop: 9, backgroundColor: "#FFF", borderWidth: 2, borderColor: NAVY },
  timelineDotLatest: { backgroundColor: SUN, borderColor: NAVY },
  timelineEntry: { flex: 1, padding: 9, marginBottom: 5, borderRadius: 13, gap: 4 },
  timelineLatest: { backgroundColor: CREAM, marginBottom: 0 },
  timelineAction: { fontFamily: "ManropeExtraBold", fontSize: 13.5, color: NAVY },
  timelineNote: { fontFamily: "Manrope", fontSize: 12.5, lineHeight: 19, color: NAVY },
  modalBackdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(16, 35, 52, 0.5)",
  },
  modalSheet: {
    backgroundColor: "#FFF",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 18,
    gap: 12,
    maxWidth: 640,
    width: "100%",
    alignSelf: "center",
  },
  dateChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: CREAM,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.12)",
  },
  dateChipTxt: { fontFamily: "ManropeBold", fontSize: 12.5, color: NAVY },
  buyerCodeBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: SUN_SOFT,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1.5,
    borderColor: SUN,
  },
  buyerCodeTitle: {
    fontFamily: "ManropeExtraBold",
    fontSize: 10.5,
    letterSpacing: 0.7,
    color: NAVY,
  },
  buyerCodeDigitBox: {
    backgroundColor: NAVY,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
  },
  buyerCodeBig: {
    fontFamily: "ManropeExtraBold",
    fontSize: 20,
    letterSpacing: 3,
    color: SUN,
  },
  buyerCodeHint: {
    fontFamily: "Manrope",
    fontSize: 12,
    lineHeight: 17,
    color: NAVY,
  },
  lockedCodeBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    backgroundColor: "#FEF3F2",
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: "#FCA5A5",
  },
});
