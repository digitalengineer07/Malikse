import ManageVisit from "../../components/ManageVisit";
import "../../components/ManageVisit.css";
import "../../components/advisor/AdvisorQueue.css";
import "./VisitDetail.css";
import { MaterialIcons } from "@/web/icons";
import * as Location from "@/web/location";
import { useFocusEffect, useLocalSearchParams, useRouter } from "@/web/navigation";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import AppHeader from "../../components/AppHeader";
import AssignVisitAdvisorModal from "../../components/AssignVisitAdvisorModal";
import PropertyImage from "../../components/PropertyImage";
import VerifiedPropertyMap from "../../components/VerifiedPropertyMap";
import WebFooter from "../../components/WebFooter";
import { formatTypeLabel } from "../../components/advisor/advisorQueueUtils";
import {
  clampVisitDate,
  isBookableVisitDate,
  ist,
  maxVisitDate,
  slot,
  steps,
  visitState,
} from "../../components/visitState";
import { getVisitStatusMeta } from "../../components/visits/siteVisitsQueueUtils";
import {
  extractSiteVisitError,
  siteVisitService,
} from "../../src/services/siteVisitService";
import { useAuthStore } from "../../src/store/authStore";
import { useLanguageStore } from "../../src/store/languageStore";
import type {
  SiteVisit,
  SiteVisitVerificationOutcome,
  VisitAvailabilitySlot,
} from "../../src/types/siteVisit.types";

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function istDateKey(daysFromNow = 0): string {
  const d = new Date(Date.now() + IST_OFFSET_MS + daysFromNow * 86400000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatTimelineAction(
  action: string,
  tx: (en: string, hi: string) => string
) {
  switch (action) {
    case "requested":
      return tx("Visit requested", "विज़िट अनुरोध भेजा गया");
    case "verifier_assigned":
      return tx("Assigned to verifier", "वेरिफायर को असाइन हुआ");
    case "advisor_reassigned":
      return tx("Advisor changed", "एडवाइज़र बदला गया");
    case "advisor_assigned":
      return tx("Advisor assigned", "एडवाइज़र असाइन हुआ");
    case "confirmed":
      return tx("Visit confirmed", "विज़िट पुष्ट हुई");
    case "rescheduled":
      return tx("Visit rescheduled", "समय बदला गया");
    case "code_verified":
    case "buyer_code_verified":
      return tx("4-digit code verified", "4-अंकीय कोड सत्यापित");
    case "code_reset":
      return tx("Verification code reset", "सत्यापन कोड रीसेट");
    case "code_locked":
      return tx("Verification code locked", "सत्यापन कोड लॉक");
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
  const user = useAuthStore((s) => s.user);
  const authenticated = useAuthStore((s) => s.authState === "AUTHENTICATED");
  if (authenticated && (user?.role === "verifier" || user?.role === "admin")) {
    return (
      <div>
        <AppHeader showBack={false} />
        <ManageVisit key={String(id) + user.id} id={String(id)} />
        <WebFooter />
      </div>
    );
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
  const { user, authState, hydrated } = useAuthStore();
  const authenticated = authState === "AUTHENTICATED" && Boolean(user);

  const [visit, setVisit] = useState<SiteVisit | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [copiedCode, setCopiedCode] = useState(false);
  const [toast, setToast] = useState("");
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(""), 2400);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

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
        if (isRefresh) showToast(tx("Visit refreshed", "विज़िट रीफ्रेश हो गई"));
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
    [authenticated, id, tx, showToast]
  );

  useFocusEffect(
    useCallback(() => {
      if (!hydrated) return;
      void loadVisit(false);
    }, [hydrated, loadVisit])
  );

  useEffect(() => {
    if (!copiedCode) return;
    const t = window.setTimeout(() => setCopiedCode(false), 2000);
    return () => window.clearTimeout(t);
  }, [copiedCode]);

  useEffect(() => {
    if (!rescheduleOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setRescheduleOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [rescheduleOpen]);

  const runAction = async (fn: () => Promise<SiteVisit>, successMsg: string) => {
    if (busy) return;
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const updated = await fn();
      setVisit(updated);
      setFeedback(successMsg);
      showToast(successMsg);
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
      const msg = updated.staffCheckIn?.codeVerified
        ? tx(
            "On-site GPS check-in & buyer 4-digit code verified.",
            "साइट पर GPS चेक-इन और खरीदार का 4-अंकीय कोड सत्यापित हो गया।"
          )
        : tx(
            "On-site GPS check-in recorded successfully.",
            "साइट पर GPS चेक-इन सफलतापूर्वक दर्ज हो गया।"
          );
      setFeedback(msg);
      showToast(msg);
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
      const msg = tx(
        "4-digit code verified. Property location & Open in Google Maps are now unlocked.",
        "4-अंकीय कोड सत्यापित हो गया। प्रॉपर्टी लोकेशन और Open in Google Maps अनलॉक हो गया है।"
      );
      setFeedback(msg);
      showToast(tx("Code verified · Map unlocked", "कोड सत्यापित · मैप अनलॉक"));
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
    const requestedDate = isBookableVisitDate(visit.scheduledDate)
      ? visit.scheduledDate
      : undefined;
    const fallbackDate = clampVisitDate(visit.scheduledDate);
    setRescheduleOpen(true);
    setNewDate(requestedDate || fallbackDate);
    setLoadingSlots(true);
    setSlotError("");
    try {
      const res = await siteVisitService.getAvailability(
        visit.propertyId._id,
        requestedDate
      );
      if (res.date) setNewDate(res.date);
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
    if (!isBookableVisitDate(d)) {
      setNewDate(clampVisitDate(d));
      setSlots([]);
      setNewSlot("");
      setSlotError(
        tx(
          `Choose a date between today and ${maxVisitDate()}.`,
          `आज से ${maxVisitDate()} के बीच की तारीख चुनें।`
        )
      );
      return;
    }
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

  const copyMeetupCode = (code: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard
        .writeText(code)
        .then(() => {
          setCopiedCode(true);
          showToast(tx("Code copied", "कोड कॉपी हो गया"));
        })
        .catch(() => {});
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
  const loc = prop?.location;
  const lat = Number(loc?.lat);
  const lng = Number(loc?.lng);
  const hasMapCoords =
    locationUnlocked &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    (Math.abs(lat) > 0.001 || Math.abs(lng) > 0.001);

  const history = [...(visit?.history || [])]
    .reverse()
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));

  const state = visit ? visitState(visit, Date.now()) : null;
  const statusMeta = visit ? getVisitStatusMeta(visit.status, tx) : null;
  const hasReport = Boolean(
    visit?.verificationReport?.outcome || visit?.verificationReport?.completedAt
  );
  const closedAt =
    state?.closed &&
    (visit?.verificationReport?.completedAt ||
      [...(visit?.history || [])].reverse().find((h) => h.action === visit?.status)?.at);

  const guideHeading = !visit || !state
    ? ""
    : state.stopped
      ? visit.status === "no_show"
        ? tx("No-show recorded", "अनुपस्थित दर्ज")
        : tx("Visit cancelled", "विज़िट रद्द")
      : state.closed
        ? tx("Visit completed", "विज़िट पूर्ण हुई")
        : !visit.staffId?._id
          ? tx("Awaiting advisor assignment", "एडवाइज़र असाइनमेंट लंबित है")
          : state.locked
            ? tx("Verification code locked", "सत्यापन कोड लॉक हो गया है")
            : isCodeVerified
              ? isStaff && !isBuyer
                ? tx("Code verified — complete your report", "कोड सत्यापित — अपनी रिपोर्ट पूरी करें")
                : tx("Meetup code verified", "मीटअप कोड सत्यापित हो गया")
              : isBuyer
                ? tx("Your site visit is confirmed", "आपकी साइट विज़िट पुष्ट हो गई है")
                : tx("Meet the buyer to unlock location", "लोकेशन खोलने के लिए खरीदार से मिलें");

  const guideSub = !visit || !state
    ? ""
    : state.closed
      ? closedAt
        ? ist(closedAt)
        : tx("This visit is closed.", "यह विज़िट बंद हो चुकी है।")
      : !visit.staffId?._id
        ? visit.assignedVerifierId?.name
          ? tx(
              `Assigned to Verifier ${visit.assignedVerifierId.name}. You will be notified once an available advisor is assigned.`,
              `वेरिफायर ${visit.assignedVerifierId.name} को असाइन किया गया। उपलब्ध एडवाइज़र असाइन होते ही आपको सूचना मिलेगी।`
            )
          : tx(
              "A Verifier will review your request and assign an available advisor for your slot.",
              "वेरिफायर आपके अनुरोध की समीक्षा कर उपलब्ध एडवाइज़र असाइन करेंगे।"
            )
        : state.locked
          ? tx(
              "Please ask an admin or verifier to reset the verification code.",
              "कृपया एडमिन या वेरिफायर से कोड रीसेट करवाएं।"
            )
          : isCodeVerified
            ? isStaff && !isBuyer
              ? tx(
                  "Location & Google Maps are unlocked. Submit your verification report when done.",
                  "लोकेशन और Google Maps अनलॉक हैं। विज़िट के बाद रिपोर्ट सबमिट करें।"
                )
              : tx(
                  "Your advisor verified the 4-digit code and is guiding the property visit.",
                  "आपके एडवाइज़र ने 4-अंकीय कोड सत्यापित कर लिया है।"
                )
            : isBuyer
              ? tx(
                  "Share your 4-digit meetup code only when you meet your advisor in person.",
                  "अपना 4-अंकीय कोड केवल एडवाइज़र से आमने-सामने मिलने पर साझा करें।"
                )
              : tx(
                  "Chat with the buyer to meet, then enter their 4-digit code below to unlock Google Maps.",
                  "खरीदार से मिलकर नीचे 4-अंकीय कोड दर्ज करें और Google Maps खोलें।"
                );

  const showOpenListing = Boolean(prop?._id);
  const showOpenChat = Boolean(visit?.inquiryId) && (isBuyer || isAssignedAdvisor);
  const showAssignBtn = isActive && canAssignAdvisor;
  const showConfirmBtn = Boolean(
    isActive && ((visit?.status === "requested" && isStaff) || canConfirmReschedule)
  );
  const showRescheduleBtn = Boolean(
    isActive &&
      (isBuyer || isStaff) &&
      visit &&
      ["pending", "requested", "confirmed", "rescheduled"].includes(visit.status)
  );
  const showCancelBtn = Boolean(isActive && (isBuyer || isStaff));
  const nonCancelCount = [showOpenListing, showOpenChat, showAssignBtn, showConfirmBtn, showRescheduleBtn].filter(Boolean).length;
  const cancelShouldSpan = nonCancelCount % 2 === 0;

  return (
    <div className="aq-page">
      <AppHeader showBack={false} showNavLinks showPostPropertyBtn />

      <main className="aq-page-body">
        {/* Single edge-to-edge dark navy hero banner matching Advisor Queue, Site Visits & Chats */}
        <section className="aq-hero vdp-hero">
          <div className="aq-hero-ring" aria-hidden="true" />
          <div className="aq-hero-in">
            <div className="aq-hero-left">
              <button
                type="button"
                className="aq-icon-btn"
                aria-label={tx("Back to site visits", "सभी साइट विज़िट पर लौटें")}
                onClick={() => router.replace("/visits")}
              >
                <MaterialIcons name="arrow-back" size={20} color="#ffffff" />
              </button>
              <div style={{ minWidth: 0 }}>
                <span className="aq-eyebrow">
                  {isAssignedAdvisor && !isBuyer
                    ? tx("ADVISOR WORKSPACE", "एडवाइज़र कार्यक्षेत्र")
                    : tx("SITE VISIT PASS", "साइट विज़िट पास")}
                </span>
                <h1>{prop?.title || tx("Site Visit", "साइट विज़िट")}</h1>
              </div>
            </div>

            {authenticated && visit && state && (
              <div className="vdp-hero-right">
                <span className={"vdp-status-chip " + state.tone}>{state.label}</span>
                <button
                  type="button"
                  className="aq-icon-btn is-refresh"
                  aria-label={tx("Refresh visit", "विज़िट रीफ्रेश करें")}
                  title={tx("Refresh visit", "विज़िट रीफ्रेश करें")}
                  disabled={refreshing || busy}
                  onClick={() => void loadVisit(true)}
                >
                  <span className={refreshing ? "aq-spin" : ""} style={{ display: "flex" }}>
                    <MaterialIcons name="refresh" size={21} color="#14213d" />
                  </span>
                </button>
              </div>
            )}
          </div>

          {authenticated && visit && state && (
            <ol className="vdp-steps">
              {steps.map((s, i) => (
                <li
                  key={s}
                  aria-label={s}
                  aria-current={i === state.step ? "step" : undefined}
                  className={
                    "vdp-step " +
                    (i < state.step
                      ? "done"
                      : i === state.step
                        ? state.stopped
                          ? "now bad"
                          : "now"
                        : "")
                  }
                >
                  <i>{i + 1}</i>
                  <span>{s}</span>
                </li>
              ))}
            </ol>
          )}
        </section>

        <div className="aq-wrap">
          {!hydrated ? (
            <div style={{ marginTop: 24 }}>
              <div className="aq-skel aq-card-skel" />
            </div>
          ) : !authenticated ? (
            <div style={{ marginTop: 24 }}>
              <div className="aq-state-card">
                <div className="aq-state-icon">
                  <MaterialIcons name="lock-outline" size={30} color="#14213d" />
                </div>
                <h2>
                  {tx("Sign in to view this site visit pass", "साइट विज़िट पास देखने के लिए साइन इन करें")}
                </h2>
                <p>
                  {tx(
                    "Sign in with your MalikSe account to view your schedule, 4-digit meetup code, or advisor tools.",
                    "अपनी विज़िट और 4-अंकीय कोड देखने के लिए साइन इन करें।"
                  )}
                </p>
                <div className="aq-state-actions">
                  <button
                    type="button"
                    className="aq-open-btn"
                    onClick={() =>
                      router.push({
                        pathname: "/login",
                        params: { returnTo: `/visits/${String(id || "")}` },
                      } as any)
                    }
                  >
                    {tx("Go to sign in", "साइन इन करें")}
                  </button>
                </div>
              </div>
            </div>
          ) : loading ? (
            <div aria-busy="true" aria-label="Loading site visit">
              <div className="vdp-summary-tiles">
                {[0, 1, 2, 3].map((idx) => (
                  <div key={idx} className="aq-skel aq-tile-skel" />
                ))}
              </div>
              <div className="aq-skel aq-card-skel" />
            </div>
          ) : !visit || !state ? (
            <div style={{ marginTop: 24 }}>
              <div className="aq-state-card" role="alert">
                <div className="aq-state-icon is-err">
                  <MaterialIcons name="error-outline" size={30} color="#c0392b" />
                </div>
                <h2>{error || tx("Site visit not found.", "साइट विज़िट नहीं मिली।")}</h2>
                <div className="aq-state-actions">
                  <Link className="aq-open-btn" to="/visits" style={{ textDecoration: "none" }}>
                    ← {tx("All site visits", "सभी साइट विज़िट")}
                  </Link>
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Overlapping clean white 4-tile summary bar (no colored bottom bars) */}
              <div className="vdp-summary-tiles">
                <div className="vdp-sum-tile">
                  <small>{tx("Visit date", "विज़िट तिथि")}</small>
                  <b>{ist(visit.scheduledDate, true)}</b>
                </div>
                <div className="vdp-sum-tile">
                  <small>{tx("Time slot (IST)", "समय स्लॉट (IST)")}</small>
                  <b className="vdp-slot-single">
                    {slot(visit).replace(/\s*IST$/i, "")}
                  </b>
                </div>
                <div className="vdp-sum-tile">
                  <small>{tx("Visitors", "आगंतुक")}</small>
                  <b>
                    {visit.visitorsCount}{" "}
                    {visit.visitorsCount === 1
                      ? tx("person", "व्यक्ति")
                      : tx("people", "लोग")}
                  </b>
                </div>
                <div className="vdp-sum-tile">
                  <small>{tx("Assigned advisor", "असाइन एडवाइज़र")}</small>
                  <b>{visit.staffId?.name || tx("Pending", "लंबित")}</b>
                  {Boolean(visit.staffId?.advisorCode) && (
                    <span className="vdp-advisor-code">{visit.staffId!.advisorCode}</span>
                  )}
                  {!visit.staffId?.name && Boolean(visit.assignedVerifierId?.name) && (
                    <span className="vdp-advisor-code">
                      {tx("Verifier", "वेरिफायर")}: {visit.assignedVerifierId!.name}
                    </span>
                  )}
                </div>
              </div>

              {/* Pale yellow guidance strip */}
              <div
                className={`vdp-guide${state.stopped ? " is-bad" : state.closed ? " is-ok" : ""}`}
                role="status"
              >
                <span className="vdp-guide-icon" aria-hidden="true">
                  <MaterialIcons
                    name={state.stopped ? "close" : state.closed || isCodeVerified ? "check" : "info-outline"}
                    size={21}
                    color="currentColor"
                  />
                </span>
                <div className="vdp-guide-copy">
                  <strong>{guideHeading}</strong>
                  <small>{guideSub}</small>
                </div>
                {state.closed && hasReport && (
                  <a className="vdp-guide-link" href="#visit-report">
                    {tx("View report", "रिपोर्ट देखें")} <span aria-hidden="true">↓</span>
                  </a>
                )}
              </div>

              {Boolean(error) && (
                <div className="vdp-banner is-bad" role="alert">
                  <MaterialIcons name="error-outline" size={18} color="currentColor" />
                  <span>{error}</span>
                </div>
              )}
              {Boolean(feedback) && (
                <div className="vdp-banner is-ok" role="status">
                  <MaterialIcons name="check-circle" size={18} color="currentColor" />
                  <span>{feedback}</span>
                </div>
              )}

              {/* 2-Column Workspace Grid */}
              <div className="vdp-grid">
                <div className="vdp-main-col">
                  {/* Horizontal Property Overview Card with status left accent */}
                  <section
                    className="vdp-card vdp-prop-card"
                    style={{ "--aq-accent": statusMeta?.accent || "#14213d" } as React.CSSProperties}
                  >
                    <div className="vdp-prop-inner">
                      <div className="vdp-prop-photo">
                        {prop?.media?.photos?.[0] ? (
                          <PropertyImage
                            source={{ uri: prop.media.photos[0] }}
                            thumbnailWidth={560}
                            resizeMode="cover"
                            style={{ width: "100%", height: "100%" }}
                          />
                        ) : (
                          <div className="vdp-prop-fallback" aria-hidden="true">
                            <MaterialIcons name="home-work" size={30} color="#7a8599" />
                            <span>No photo</span>
                          </div>
                        )}
                        {Boolean(prop?.type) && (
                          <span className="aq-thumb-chip is-top">
                            {formatTypeLabel(prop!.type)}
                          </span>
                        )}
                      </div>

                      <div className="vdp-prop-body">
                        <div>
                          <span className="vdp-prop-kicker">
                            <MaterialIcons name="verified" size={13} color="#1c7c4d" />
                            {tx("Verified listing", "सत्यापित प्रॉपर्टी")}
                          </span>
                          <h2 className="vdp-prop-title">
                            {prop?.title || tx("Verified Property", "सत्यापित प्रॉपर्टी")}
                          </h2>
                          <div className="aq-loc">
                            <span className="aq-loc-icon" aria-hidden="true">
                              <MaterialIcons name="location-on" size={15} color="#1f5fbf" />
                            </span>
                            <span>
                              {[loc?.block, loc?.district, loc?.state, loc?.pincode]
                                .filter(Boolean)
                                .join(", ") ||
                                tx("Location available after confirmation", "पुष्टि के बाद लोकेशन उपलब्ध")}
                            </span>
                          </div>
                        </div>

                        <div className="vdp-prop-foot">
                          {statusMeta && (
                            <span
                              className="aq-status-pill"
                              style={{ background: statusMeta.bg, color: statusMeta.color }}
                            >
                              {statusMeta.label}
                            </span>
                          )}
                          {Boolean(prop?._id) && (
                            <Link
                              className="aq-open-btn"
                              to={`/property/${prop!._id}`}
                              style={{ textDecoration: "none" }}
                            >
                              <span>{tx("View property", "प्रॉपर्टी देखें")}</span>
                              <MaterialIcons name="arrow-forward" size={16} color="#ffc21a" />
                            </Link>
                          )}
                        </div>
                      </div>
                    </div>

                    {(visit.buyerNote || visit.staffNote || visit.rescheduleReason || visit.cancelReason) && (
                      <div className="vdp-notes">
                        {Boolean(visit.buyerNote) && (
                          <div className="vdp-note">
                            <small>{tx("Buyer note", "खरीदार नोट")}</small>
                            {visit.buyerNote}
                          </div>
                        )}
                        {Boolean(visit.staffNote) && (
                          <div className="vdp-note">
                            <small>{tx("Advisor note", "एडवाइज़र नोट")}</small>
                            {visit.staffNote}
                          </div>
                        )}
                        {Boolean(visit.rescheduleReason) && (
                          <div className="vdp-note">
                            <small>{tx("Reschedule reason", "समय बदलने का कारण")}</small>
                            {visit.rescheduleReason}
                          </div>
                        )}
                        {Boolean(visit.cancelReason) && (
                          <div className="vdp-note">
                            <small>{tx("Closure reason", "बंद करने का कारण")}</small>
                            {visit.cancelReason}
                          </div>
                        )}
                      </div>
                    )}
                  </section>

                  {/* Check-in & Verification Tools */}
                  {isActive && ["confirmed", "rescheduled", "checked_in"].includes(visit.status) && (
                    <section className="vdp-card">
                      <h2>{tx("Visit progress & check-in", "विज़िट प्रगति एवं चेक-इन")}</h2>

                      <div className="vdp-mon-grid">
                        <div className="vdp-mon-card">
                          <div className="vdp-mon-head">
                            <h3>{tx("Buyer check-in", "खरीदार चेक-इन")}</h3>
                            <span
                              className={
                                "aq-status-pill"
                              }
                              style={
                                visit.buyerCheckIn?.checkedInAt
                                  ? { background: "#e4f5ec", color: "#1c7c4d", padding: "3px 9px", fontSize: 11 }
                                  : { background: "#f7f4ee", color: "#667085", padding: "3px 9px", fontSize: 11 }
                              }
                            >
                              {visit.buyerCheckIn?.checkedInAt
                                ? tx("Recorded", "दर्ज")
                                : tx("Pending", "लंबित")}
                            </span>
                          </div>
                          <p className={`vdp-mon-note${visit.buyerCheckIn?.checkedInAt ? " is-strong" : ""}`}>
                            {visit.buyerCheckIn?.checkedInAt
                              ? visit.buyerCheckIn.distanceMeters != null
                                ? `${visit.buyerCheckIn.distanceMeters} m ${tx("from property", "दूरी पर")}`
                                : tx("Checked in at site", "साइट पर दर्ज")
                              : tx("Not recorded yet", "अभी दर्ज नहीं")}
                          </p>
                        </div>

                        <div className="vdp-mon-card">
                          <div className="vdp-mon-head">
                            <h3>{tx("Advisor check-in", "एडवाइज़र चेक-इन")}</h3>
                            <span
                              className="aq-status-pill"
                              style={
                                visit.staffCheckIn?.checkedInAt
                                  ? { background: "#e4f5ec", color: "#1c7c4d", padding: "3px 9px", fontSize: 11 }
                                  : { background: "#f7f4ee", color: "#667085", padding: "3px 9px", fontSize: 11 }
                              }
                            >
                              {visit.staffCheckIn?.checkedInAt
                                ? tx("Recorded", "दर्ज")
                                : tx("Pending", "लंबित")}
                            </span>
                          </div>
                          <p className={`vdp-mon-note${visit.staffCheckIn?.checkedInAt ? " is-strong" : ""}`}>
                            {visit.staffCheckIn?.checkedInAt
                              ? visit.staffCheckIn.distanceMeters != null
                                ? `${visit.staffCheckIn.distanceMeters} m ${tx("from property", "दूरी पर")}`
                                : tx("Checked in at site", "साइट पर दर्ज")
                              : tx("Not recorded yet", "अभी दर्ज नहीं")}
                          </p>
                        </div>

                        <div className="vdp-mon-card">
                          <div className="vdp-mon-head">
                            <h3>{tx("Meetup code", "मीटअप कोड")}</h3>
                            <span
                              className="aq-status-pill"
                              style={
                                isCodeVerified
                                  ? { background: "#e4f5ec", color: "#1c7c4d", padding: "3px 9px", fontSize: 11 }
                                  : state.locked
                                    ? { background: "#fde7e4", color: "#c0392b", padding: "3px 9px", fontSize: 11 }
                                    : { background: "#f7f4ee", color: "#667085", padding: "3px 9px", fontSize: 11 }
                              }
                            >
                              {isCodeVerified
                                ? tx("Verified", "सत्यापित")
                                : state.locked
                                  ? tx("Locked", "लॉक")
                                  : tx("Ready", "तैयार")}
                            </span>
                          </div>
                          <p className="vdp-mon-note is-strong">
                            {isCodeVerified
                              ? tx("Confirmed at site", "साइट पर सत्यापित")
                              : isBuyer
                                ? tx("Shown in pass card", "पास कार्ड में देखें")
                                : tx("Ask buyer at meetup", "खरीदार से कोड लें")}
                          </p>
                        </div>
                      </div>

                      {isStaff && !isBuyer && !isCodeVerified ? (
                        <div className="vdp-panel-box">
                          <h3>{tx("Verify Buyer 4-Digit Code", "खरीदार का 4-अंकीय कोड सत्यापित करें")}</h3>
                          <p>
                            {tx(
                              "Enter the 4-digit code shared by the buyer to unlock the exact property pin and Google Maps navigation.",
                              "प्रॉपर्टी लोकेशन और Google Maps खोलने के लिए खरीदार का 4-अंकीय कोड दर्ज करें।"
                            )}
                          </p>
                          <div className="vdp-code-input-row">
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={4}
                              value={codeInput}
                              onChange={(e) => {
                                setError("");
                                setCodeInput(e.target.value.replace(/\D/g, "").slice(0, 4));
                              }}
                              placeholder="0000"
                              aria-label={tx("Buyer 4-digit meetup code", "खरीदार का 4-अंकीय कोड")}
                              className="vdp-code-input"
                            />
                            <button
                              type="button"
                              disabled={busy}
                              className="aq-open-btn"
                              onClick={() => void verifyBuyerCodeAndUnlock()}
                            >
                              <MaterialIcons name="lock-open" size={18} color="#ffc21a" />
                              <span>
                                {busy
                                  ? tx("Verifying…", "सत्यापन…")
                                  : tx("Verify & Unlock", "सत्यापित करें व खोलें")}
                              </span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        ["confirmed", "checked_in"].includes(visit.status) && (
                          <div className="vdp-panel-box vdp-gps-bar">
                            <div className="vdp-gps-copy">
                              <h3>{tx("On-Site GPS Check-In", "मौके पर GPS चेक-इन")}</h3>
                              <p>
                                {tx(
                                  "Records your live location against the property pin & parcel boundary.",
                                  "प्रॉपर्टी पिन के पास आपकी मौजूदा GPS लोकेशन दर्ज करता है।"
                                )}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={busy}
                              className="aq-open-btn"
                              onClick={() => void captureGpsAndCheckIn()}
                            >
                              <MaterialIcons name="my-location" size={18} color="#ffc21a" />
                              <span>
                                {busy
                                  ? tx("Capturing GPS…", "GPS लिया जा रहा है…")
                                  : tx("Record On-Site GPS Check-In", "साइट पर GPS चेक-इन दर्ज करें")}
                              </span>
                            </button>
                          </div>
                        )
                      )}

                      {isStaff &&
                        ["confirmed", "checked_in"].includes(visit.status) &&
                        (isCodeVerified || user?.role === "admin") && (
                          <div className="vdp-panel-box is-ok">
                            <h3>{tx("Close & Complete Site Visit", "साइट विज़िट पूरी कर बंद करें")}</h3>
                            <p>
                              {tx(
                                "Select the outcome and record your observations from the physical visit.",
                                "विज़िट का परिणाम चुनें और अपनी टिप्पणी दर्ज करें।"
                              )}
                            </p>
                            <div className="vdp-outcome-group">
                              {(
                                [
                                  ["location_matched", tx("Location Matched", "लोकेशन मेल खाई")],
                                  ["boundary_clarified", tx("Boundary Clarified", "सीमा स्पष्ट की")],
                                  ["discrepancy_noted", tx("Discrepancy Noted", "अंतर दर्ज")],
                                ] as const
                              ).map(([key, label]) => (
                                <button
                                  key={key}
                                  type="button"
                                  className={`vdp-outcome-chip${outcome === key ? " is-on" : ""}`}
                                  onClick={() => setOutcome(key)}
                                >
                                  {label}
                                </button>
                              ))}
                            </div>
                            <textarea
                              className="vdp-textarea"
                              value={reportNotes}
                              onChange={(e) => setReportNotes(e.target.value)}
                              placeholder={tx(
                                "Verification observations (landmarks, road access, boundary status...)",
                                "सत्यापन विवरण (सड़क पहुंच, सीमा स्थिति आदि...)"
                              )}
                            />
                            <button
                              type="button"
                              disabled={busy}
                              className="vdp-action-btn is-emerald"
                              style={{ width: "auto", padding: "0 20px" }}
                              onClick={() => {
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
                                  tx("Site visit verification completed.", "साइट विज़िट सत्यापन पूरा हुआ।")
                                );
                              }}
                            >
                              <MaterialIcons name="verified" size={18} color="#ffffff" />
                              <span>{tx("Complete & Close Visit", "विज़िट पूरी व बंद करें")}</span>
                            </button>
                          </div>
                        )}
                    </section>
                  )}

                  {/* Completed Verification Report */}
                  {visit.status === "completed" && visit.verificationReport && (
                    <section className="vdp-card" id="visit-report" tabIndex={-1}>
                      <h2>{tx("Final verification report", "अंतिम सत्यापन रिपोर्ट")}</h2>
                      <div className="vdp-note">
                        <span
                          className="aq-status-pill"
                          style={
                            visit.verificationReport.outcome === "discrepancy_noted"
                              ? { background: "#fde7e4", color: "#c0392b" }
                              : { background: "#e4f5ec", color: "#1c7c4d" }
                          }
                        >
                          {visit.verificationReport.outcome?.replace(/_/g, " ")}
                        </span>
                        {Boolean(visit.verificationReport.notes) && (
                          <p style={{ margin: "10px 0 6px" }}>{visit.verificationReport.notes}</p>
                        )}
                        {visit.verificationReport.distanceMeters != null && (
                          <small style={{ textTransform: "none", letterSpacing: 0, fontWeight: 600 }}>
                            {tx("Verified GPS distance", "सत्यापित GPS दूरी")} ·{" "}
                            {visit.verificationReport.distanceMeters} m
                          </small>
                        )}
                        {Boolean(visit.verificationReport.codeVerified) && (
                          <small
                            style={{
                              color: "#1c7c4d",
                              fontWeight: 800,
                              marginTop: 4,
                              textTransform: "none",
                              letterSpacing: 0,
                            }}
                          >
                            ✓ {tx("Buyer 4-digit code verified", "खरीदार का 4-अंकीय कोड सत्यापित")}
                          </small>
                        )}
                      </div>
                    </section>
                  )}

                  {/* Property Location & Map */}
                  <section className="vdp-card">
                    <h2>{tx("Property location", "प्रॉपर्टी लोकेशन")}</h2>
                    {prop && !locationUnlocked ? (
                      <div className="vdp-locked-map">
                        <span className="vdp-locked-map-ic" aria-hidden="true">
                          <MaterialIcons name="lock-outline" size={24} color="#14213d" />
                        </span>
                        <b>
                          {tx(
                            "Property location locked until meetup code is verified",
                            "4-अंकीय कोड सत्यापित होने तक प्रॉपर्टी लोकेशन लॉक है"
                          )}
                        </b>
                        <p>
                          {tx(
                            "Chat with the buyer to meet, enter their 4-digit code above to unlock the exact property pin and Open in Google Maps directions.",
                            "खरीदार से मिलकर ऊपर 4-अंकीय कोड दर्ज करें और Google Maps नेविगेशन अनलॉक करें।"
                          )}
                        </p>
                      </div>
                    ) : hasMapCoords && prop ? (
                      <>
                        <div className="vdp-map-frame">
                          <VerifiedPropertyMap
                            properties={[prop as any]}
                            onSelect={() => {}}
                            mapLayer="satellite"
                            showControls
                          />
                        </div>
                        <div className="vdp-map-bar">
                          <span className="vdp-sub">
                            {lat.toFixed(5)}, {lng.toFixed(5)}
                          </span>
                          <a
                            className="vdp-action-btn is-yellow"
                            style={{ width: "auto", padding: "0 18px" }}
                            target="_blank"
                            rel="noopener noreferrer"
                            href={`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`}
                          >
                            <MaterialIcons name="directions" size={17} color="#14213d" />
                            <span>{tx("Open in Google Maps ↗", "Google Maps में खोलें ↗")}</span>
                          </a>
                        </div>
                      </>
                    ) : (
                      <div className="vdp-note">
                        {tx("Property coordinates unavailable.", "प्रॉपर्टी निर्देशांक उपलब्ध नहीं हैं।")}
                      </div>
                    )}
                  </section>
                </div>

                {/* Sticky Right Sidebar */}
                <aside className="vdp-side">
                  {/* Buyer-only 4-digit meetup code pass */}
                  {Boolean(visit.checkInCode) && isBuyer && (
                    <section className="vdp-code-card" aria-label={tx("Meetup code", "मीटअप कोड")}>
                      <div className="vdp-code-head">
                        <span className="vdp-code-kicker">
                          {tx("Meetup check-in code", "मीटअप चेक-इन कोड")}
                        </span>
                        <button
                          type="button"
                          className="vdp-copy-btn"
                          onClick={() => copyMeetupCode(visit.checkInCode!)}
                        >
                          <MaterialIcons
                            name={copiedCode ? "check" : "content-copy"}
                            size={13}
                            color="#fff3cc"
                          />
                          <span>{copiedCode ? tx("Copied", "कॉपी हो गया") : tx("Copy", "कॉपी")}</span>
                        </button>
                      </div>
                      <div className="vdp-code-digits">{visit.checkInCode}</div>
                      <p className="vdp-code-note">
                        {tx(
                          "Share this 4-digit code with your assigned advisor only when you meet in person at the site.",
                          "यह 4-अंकीय कोड केवल मौके पर अपने एडवाइज़र से मिलने पर ही साझा करें।"
                        )}
                      </p>
                    </section>
                  )}

                  {/* Quick Actions Card */}
                  <section className="vdp-card">
                    <h3>{tx("Quick actions", "त्वरित विकल्प")}</h3>
                    <div className="vdp-actions-grid">
                      {showOpenListing && (
                        <Link className="vdp-action-btn" to={`/property/${prop!._id}`}>
                          <MaterialIcons name="home-work" size={16} color="#14213d" />
                          <span>{tx("Open listing", "प्रॉपर्टी खोलें")}</span>
                        </Link>
                      )}

                      {showOpenChat && (
                        <button
                          type="button"
                          className="vdp-action-btn is-navy"
                          onClick={() =>
                            router.push({
                              pathname: "/messages",
                              params: { inquiryId: visit.inquiryId },
                            } as any)
                          }
                        >
                          <MaterialIcons name="chat-bubble-outline" size={16} color="#ffc21a" />
                          <span>{tx("Open chat", "चैट खोलें")}</span>
                        </button>
                      )}

                      {showAssignBtn && (
                        <button
                          type="button"
                          disabled={busy}
                          className="vdp-action-btn is-yellow"
                          onClick={() => setAssignModalOpen(true)}
                        >
                          <MaterialIcons name="person-add-alt-1" size={16} color="#14213d" />
                          <span>
                            {visit.staffId?.name
                              ? tx("Change advisor", "एडवाइज़र बदलें")
                              : tx("Assign advisor", "असाइन करें")}
                          </span>
                        </button>
                      )}

                      {showConfirmBtn && (
                        <button
                          type="button"
                          disabled={busy}
                          className="vdp-action-btn is-yellow"
                          onClick={() =>
                            void runAction(
                              () => siteVisitService.confirmVisit(visit._id),
                              tx(
                                "Site visit confirmed. Both parties notified.",
                                "साइट विज़िट पुष्ट हो गई।"
                              )
                            )
                          }
                        >
                          <MaterialIcons name="event-available" size={16} color="#14213d" />
                          <span>
                            {visit.status === "rescheduled"
                              ? tx("Confirm slot", "समय पुष्ट करें")
                              : tx("Confirm visit", "पुष्ट करें")}
                          </span>
                        </button>
                      )}

                      {showRescheduleBtn && (
                        <button
                          type="button"
                          disabled={busy}
                          className="vdp-action-btn"
                          onClick={() => void openReschedule()}
                        >
                          <MaterialIcons name="edit-calendar" size={16} color="#14213d" />
                          <span>{tx("Reschedule", "समय बदलें")}</span>
                        </button>
                      )}

                      {showCancelBtn && (
                        <button
                          type="button"
                          disabled={busy}
                          className={`vdp-action-btn is-danger${cancelShouldSpan ? " is-span2" : ""}`}
                          onClick={() =>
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
                          <MaterialIcons name="cancel" size={16} color="currentColor" />
                          <span>{tx("Cancel visit", "रद्द करें")}</span>
                        </button>
                      )}
                    </div>
                  </section>

                  {/* Visit Activity Timeline */}
                  <section className="vdp-card">
                    <h3>{tx("Visit activity", "विज़िट गतिविधि")}</h3>
                    <div className="vdp-sub">
                      {tx("Latest first", "नवीनतम पहले")} · {history.length}{" "}
                      {history.length === 1 ? tx("event", "इवेंट") : tx("events", "इवेंट")}
                    </div>
                    <ul className="vdp-tl">
                      {history.map((entry, idx) => {
                        const dotClass = ["cancelled", "no_show", "code_locked"].includes(
                          entry.action
                        )
                          ? "r"
                          : ["confirmed", "completed", "code_verified", "buyer_code_verified"].includes(
                                entry.action
                              )
                            ? "g"
                            : "b";
                        return (
                          <li key={`${entry.action}-${idx}`} className={dotClass}>
                            <div className="vdp-act-head">
                              <b>{formatTimelineAction(entry.action, tx)}</b>
                              <time dateTime={entry.at}>{ist(entry.at)}</time>
                            </div>
                            {Boolean(entry.note) && <div style={{ marginTop: 3 }}>{entry.note}</div>}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                </aside>
              </div>
            </>
          )}
        </div>
      </main>

      <WebFooter />

      <div className={`aq-toast${toast ? " is-show" : ""}`} role="status" aria-live="polite">
        {toast}
      </div>

      {/* Reschedule Modal */}
      {rescheduleOpen && (
        <div
          className="vdp-modal-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setRescheduleOpen(false);
          }}
        >
          <div className="vdp-modal-sheet" role="dialog" aria-modal="true">
            <div className="vdp-modal-head">
              <h2>{tx("Reschedule Site Visit (IST)", "विज़िट का समय बदलें (IST)")}</h2>
              <button
                type="button"
                className="vdp-close-btn"
                aria-label={tx("Close", "बंद करें")}
                onClick={() => setRescheduleOpen(false)}
              >
                <MaterialIcons name="close" size={18} color="#14213d" />
              </button>
            </div>

            <div className="vdp-date-strip">
              {Array.from(
                new Set([
                  ...Array.from({ length: 10 }, (_, i) => istDateKey(i)),
                  ...(newDate && isBookableVisitDate(newDate) ? [newDate] : []),
                ])
              )
                .sort()
                .map((d) => (
                  <button
                    key={d}
                    type="button"
                    className={`vdp-date-chip${newDate === d ? " is-on" : ""}`}
                    onClick={() => void refreshSlotsForDate(d)}
                  >
                    {d.slice(5)}
                  </button>
                ))}
            </div>

            {loadingSlots ? (
              <div className="vdp-sub" style={{ textAlign: "center", padding: 14 }}>
                {tx("Loading available slots…", "उपलब्ध स्लॉट लोड हो रहे हैं…")}
              </div>
            ) : slotError ? (
              <div className="vdp-banner is-bad" style={{ marginBottom: 0 }}>
                <MaterialIcons name="error-outline" size={18} color="currentColor" />
                <span>{slotError}</span>
              </div>
            ) : (
              <div className="vdp-outcome-group" style={{ margin: 0 }}>
                {slots.map((s) => (
                  <button
                    key={s.slotStart}
                    type="button"
                    disabled={!s.available}
                    style={!s.available ? { opacity: 0.4, cursor: "not-allowed" } : undefined}
                    className={`vdp-outcome-chip${newSlot === s.slotStart && s.available ? " is-on" : ""}`}
                    onClick={() => setNewSlot(s.slotStart)}
                  >
                    {s.label.replace(" IST", "")}
                  </button>
                ))}
              </div>
            )}

            <input
              type="text"
              className="vdp-modal-input"
              value={rescheduleReason}
              onChange={(e) => setRescheduleReason(e.target.value)}
              placeholder={tx(
                "Reason for rescheduling (optional)",
                "समय बदलने का कारण (वैकल्पिक)"
              )}
            />

            <button
              type="button"
              disabled={busy || !newSlot}
              className="vdp-action-btn is-yellow"
              onClick={() => {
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
              {tx("Save New Time Slot", "नया समय सहेजें")}
            </button>
          </div>
        </div>
      )}

      <AssignVisitAdvisorModal
        visit={visit}
        visible={assignModalOpen}
        onClose={() => setAssignModalOpen(false)}
        onAssigned={(updated) => {
          setVisit(updated);
          const msg = tx(
            "Advisor assigned and visit confirmed. Both buyer and advisor notified.",
            "एडवाइज़र असाइन कर दिया गया और दोनों को सूचना भेजी गई।"
          );
          setFeedback(msg);
          showToast(tx("Advisor assigned", "एडवाइज़र असाइन हुआ"));
        }}
      />
    </div>
  );
}
