import { randomUUID } from "@/web/crypto";
import { MaterialIcons } from "@/web/icons";
import { useRouter } from "@/web/navigation";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { FONT_BODY, FONT_DISPLAY } from "../constants/typography";
import {
  IST_DEFAULT_HOURS,
  extractSiteVisitError,
  siteVisitService,
} from "../src/services/siteVisitService";
import { useAuthStore } from "../src/store/authStore";
import { useLanguageStore } from "../src/store/languageStore";
import type {
  SiteVisit,
  VisitAvailabilityResponse,
  VisitAvailabilitySlot,
} from "../src/types/siteVisit.types";

const NAVY = "#14263E";
const SUN = "#FCC61C";
const SUN_SOFT = "#FFF1C0";
const CREAM = "#F7F4EC";
const OK = "#0B8A3E";
const MUTED = "#536174";
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function istDateKey(daysFromNow = 0): string {
  const d = new Date(Date.now() + IST_OFFSET_MS + daysFromNow * 86400000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatDateChip(dateStr: string, language: "en" | "hi") {
  const dt = new Date(`${dateStr}T12:00:00+05:30`);
  const today = istDateKey(0);
  const tomorrow = istDateKey(1);
  if (dateStr === today) return language === "hi" ? "आज" : "Today";
  if (dateStr === tomorrow) return language === "hi" ? "कल" : "Tomorrow";
  return dt.toLocaleDateString(language === "hi" ? "hi-IN" : "en-IN", {
    day: "numeric",
    month: "short",
    weekday: "short",
  });
}

export interface SiteVisitBookingModalProps {
  visible: boolean;
  propertyId: string;
  propertyTitle?: string;
  propertyLocation?: string;
  onClose: () => void;
  onBooked?: (visit: SiteVisit) => void;
}

export default function SiteVisitBookingModal({
  visible,
  propertyId,
  propertyTitle,
  propertyLocation,
  onClose,
  onBooked,
}: SiteVisitBookingModalProps) {
  const router = useRouter();
  const language = useLanguageStore((s) => s.language);
  const tx = useCallback(
    (en: string, hi: string) => (language === "hi" ? hi : en),
    [language]
  );
  const user = useAuthStore((s) => s.user);
  const authState = useAuthStore((s) => s.authState);

  const isAuthenticated = authState === "AUTHENTICATED" && Boolean(user);
  const isBuyerRole = user?.role === "user" || user?.role === "agent";
  const isKycVerified = Boolean(user?.isVerifiedIdentity);

  const upcomingDates = useMemo(
    () => Array.from({ length: 14 }, (_, i) => istDateKey(i)),
    []
  );
  const [selectedDate, setSelectedDate] = useState<string>(() => istDateKey(0));
  const [slots, setSlots] = useState<VisitAvailabilitySlot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<string>("");
  const [visitorsCount, setVisitorsCount] = useState(1);
  const [buyerNote, setBuyerNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string>("");
  const [availabilityMeta, setAvailabilityMeta] = useState<Pick<
    VisitAvailabilityResponse,
    "blockReason" | "existingVisit" | "assignedStaff"
  > | null>(null);
  const activeFetchIdRef = useRef(0);
  const requestKeyRef = useRef<{ sig: string; key: string } | null>(null);

  const loadAvailability = useCallback(
    async (targetDate?: string, resetState = false) => {
      if (!visible || !propertyId || !isAuthenticated || !isBuyerRole || !isKycVerified) {
        return;
      }
      const fetchId = ++activeFetchIdRef.current;
      if (resetState) {
        setSelectedDate(istDateKey(0));
        setSlots([]);
        setSelectedSlot("");
        setAvailabilityMeta(null);
        setVisitorsCount(1);
        setBuyerNote("");
        requestKeyRef.current = null;
      }
      setLoadingSlots(true);
      setError("");
      try {
        const res = await siteVisitService.getAvailability(propertyId, targetDate);
        if (fetchId !== activeFetchIdRef.current) return;
        if (res.date) {
          setSelectedDate(res.date);
        }
        setAvailabilityMeta({
          blockReason: res.blockReason,
          existingVisit: res.existingVisit,
          assignedStaff: res.assignedStaff,
        });
        const nextSlots = res.slots || [];
        setSlots(nextSlots);
        const firstOpen = nextSlots.find((s) => s.available);
        setSelectedSlot((prev) => {
          if (prev && nextSlots.some((s) => s.slotStart === prev && s.available)) {
            return prev;
          }
          return firstOpen ? firstOpen.slotStart : "";
        });
      } catch (e: any) {
        if (fetchId !== activeFetchIdRef.current) return;
        setSlots([]);
        setSelectedSlot("");
        setAvailabilityMeta(null);
        setError(
          extractSiteVisitError(
            e,
            tx(
              "Could not load visit slots right now.",
              "अभी विज़िट स्लॉट लोड नहीं हो सके।"
            )
          ).message
        );
      } finally {
        if (fetchId === activeFetchIdRef.current) {
          setLoadingSlots(false);
        }
      }
    },
    [visible, propertyId, isAuthenticated, isBuyerRole, isKycVerified, tx]
  );

  useEffect(() => {
    if (!visible) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (active) {
        void loadAvailability(undefined, true);
      }
    });
    return () => {
      active = false;
    };
  }, [visible, propertyId, loadAvailability]);

  const handleSelectDate = (nextDate: string) => {
    setSelectedDate(nextDate);
    void loadAvailability(nextDate);
  };

  const handleBook = async () => {
    if (!selectedSlot) {
      setError(
        tx(
          "Select an available IST time slot between 06:00 AM and 06:00 PM.",
          "कृपया सुबह 06:00 से शाम 06:00 IST के बीच एक उपलब्ध स्लॉट चुनें।"
        )
      );
      return;
    }
    const sig = `${propertyId}:${selectedDate}:${selectedSlot}`;
    if (requestKeyRef.current?.sig !== sig) {
      requestKeyRef.current = { sig, key: randomUUID() };
    }
    setSubmitting(true);
    setError("");
    try {
      const visit = await siteVisitService.bookVisit({
        propertyId,
        scheduledDate: selectedDate,
        slotStart: selectedSlot,
        visitorsCount,
        buyerNote: buyerNote.trim() || undefined,
        requestKey: requestKeyRef.current.key,
      });
      requestKeyRef.current = null;
      onClose();
      if (onBooked) {
        onBooked(visit);
      } else {
        router.push(`/visits/${visit._id}` as any);
      }
    } catch (e: any) {
      const parsed = extractSiteVisitError(
        e,
        tx("Could not book site visit.", "साइट विज़िट बुक नहीं हो सकी।")
      );
      setError(parsed.message);
      if (parsed.code === "KYC_REQUIRED") {
        onClose();
        router.push("/kyc");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const reasonLabel = (reason?: VisitAvailabilitySlot["reason"]) => {
    switch (reason) {
      case "past":
        return tx("Closed", "समय बीत गया");
      case "you_booked":
        return tx("Booked by you", "आपकी बुकिंग");
      case "property_booked":
      case "staff_busy":
        return tx("Reserved", "आरक्षित");
      default:
        return tx("Available", "उपलब्ध");
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.headerRow}>
            <View style={{ flex: 1, gap: 4 }}>
              <View style={styles.tagRow}>
                <MaterialIcons name="pin-drop" size={14} color={NAVY} />
                <Text style={styles.tagText}>
                  {tx("ON-SITE LOCATION VERIFICATION", "साइट पर लोकेशन सत्यापन")}
                </Text>
              </View>
              <Text style={styles.title}>
                {tx("Book Property Site Visit", "प्रॉपर्टी साइट विज़िट बुक करें")}
              </Text>
              {Boolean(propertyTitle) && (
                <Text style={styles.subtitle} numberOfLines={2}>
                  {propertyTitle}
                  {propertyLocation ? ` · ${propertyLocation}` : ""}
                </Text>
              )}
            </View>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={tx("Close", "बंद करें")}
              onPress={onClose}
              style={styles.closeBtn}
            >
              <MaterialIcons name="close" size={20} color={NAVY} />
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollBody}
          >
            {!isAuthenticated ? (
              <View style={styles.gateCard}>
                <View style={styles.gateIcon}>
                  <MaterialIcons name="lock-outline" size={24} color={NAVY} />
                </View>
                <Text style={styles.gateTitle}>
                  {tx("Sign in to schedule a visit", "विज़िट बुक करने के लिए साइन इन करें")}
                </Text>
                <Text style={styles.gateText}>
                  {tx(
                    "Only signed-in and KYC-verified MalikSe buyers can book a property site visit with our assigned advisor.",
                    "केवल साइन-इन और KYC-सत्यापित MalikSe खरीदार ही हमारी टीम के साथ साइट विज़िट बुक कर सकते हैं।"
                  )}
                </Text>
                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={() => {
                    onClose();
                    router.push({
                      pathname: "/login",
                      params: { returnTo: `/property/${propertyId}` },
                    } as any);
                  }}
                >
                  <Text style={styles.primaryBtnText}>
                    {tx("Sign In", "साइन इन करें")}
                  </Text>
                  <MaterialIcons name="arrow-forward" size={18} color={NAVY} />
                </TouchableOpacity>
              </View>
            ) : !isBuyerRole ? (
              <View style={styles.gateCard}>
                <View style={styles.gateIcon}>
                  <MaterialIcons name="badge" size={24} color={NAVY} />
                </View>
                <Text style={styles.gateTitle}>
                  {tx("Buyer account required", "खरीदार खाता आवश्यक है")}
                </Text>
                <Text style={styles.gateText}>
                  {tx(
                    "Site visit bookings are available for buyer accounts. Open Site Visits to manage requested inspections.",
                    "साइट विज़िट बुकिंग खरीदार खातों के लिए है। विज़िट प्रबंधन के लिए साइट विज़िट पेज खोलें।"
                  )}
                </Text>
                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={() => {
                    onClose();
                    router.push("/visits" as any);
                  }}
                >
                  <Text style={styles.primaryBtnText}>
                    {tx("Open Site Visits", "साइट विज़िट खोलें")}
                  </Text>
                  <MaterialIcons name="arrow-forward" size={18} color={NAVY} />
                </TouchableOpacity>
              </View>
            ) : !isKycVerified ? (
              <View style={styles.gateCard}>
                <View style={[styles.gateIcon, { backgroundColor: SUN_SOFT }]}>
                  <MaterialIcons name="verified-user" size={24} color={NAVY} />
                </View>
                <Text style={styles.gateTitle}>
                  {tx("KYC verification required", "KYC सत्यापन ज़रूरी है")}
                </Text>
                <Text style={styles.gateText}>
                  {tx(
                    "To protect property owners and ensure genuine visits, only KYC-verified buyers are allowed to book a site visit.",
                    "प्रॉपर्टी मालिकों की सुरक्षा और सही विज़िट सुनिश्चित करने के लिए केवल KYC-सत्यापित खरीदार ही साइट विज़िट बुक कर सकते हैं।"
                  )}
                </Text>
                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={() => {
                    onClose();
                    router.push("/kyc");
                  }}
                >
                  <Text style={styles.primaryBtnText}>
                    {tx("Complete KYC Verification", "KYC सत्यापन पूरा करें")}
                  </Text>
                  <MaterialIcons name="arrow-forward" size={18} color={NAVY} />
                </TouchableOpacity>
              </View>
            ) : availabilityMeta?.blockReason === "own_property" ? (
              <View style={styles.gateCard}>
                <View style={styles.gateIcon}>
                  <MaterialIcons name="home-work" size={24} color={NAVY} />
                </View>
                <Text style={styles.gateTitle}>
                  {tx("This is your own listing", "यह आपकी अपनी प्रॉपर्टी है")}
                </Text>
                <Text style={styles.gateText}>
                  {tx(
                    "Property owners cannot book a buyer site visit on their own listing. View your visits from the Site Visits page.",
                    "प्रॉपर्टी मालिक अपनी ही प्रॉपर्टी पर खरीदार विज़िट बुक नहीं कर सकते।"
                  )}
                </Text>
                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={() => {
                    onClose();
                    router.push("/visits" as any);
                  }}
                >
                  <Text style={styles.primaryBtnText}>
                    {tx("Open Site Visits", "साइट विज़िट खोलें")}
                  </Text>
                  <MaterialIcons name="arrow-forward" size={18} color={NAVY} />
                </TouchableOpacity>
              </View>
            ) : availabilityMeta?.blockReason === "already_booked" &&
              availabilityMeta.existingVisit ? (
              <View style={styles.gateCard}>
                <View style={[styles.gateIcon, { backgroundColor: "#ECFDF3" }]}>
                  <MaterialIcons name="event-available" size={24} color={OK} />
                </View>
                <Text style={styles.gateTitle}>
                  {tx("Site visit already scheduled", "साइट विज़िट पहले से बुक है")}
                </Text>
                <Text style={styles.gateText}>
                  {tx(
                    `You already have an active visit (${availabilityMeta.existingVisit.status.replace(/_/g, " ")}) on ${availabilityMeta.existingVisit.scheduledDate} (${availabilityMeta.existingVisit.slotLabel}). Open your Visit Pass to reschedule or view your 4-digit code.`,
                    `आपकी एक सक्रिय विज़िट ${availabilityMeta.existingVisit.scheduledDate} (${availabilityMeta.existingVisit.slotLabel}) के लिए पहले से दर्ज है।`
                  )}
                </Text>
                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={() => {
                    const existingId = availabilityMeta.existingVisit!._id;
                    onClose();
                    router.push(`/visits/${existingId}` as any);
                  }}
                >
                  <Text style={styles.primaryBtnText}>
                    {tx("Open Site Visit Pass", "साइट विज़िट पास खोलें")}
                  </Text>
                  <MaterialIcons name="arrow-forward" size={18} color={NAVY} />
                </TouchableOpacity>
              </View>
            ) : (
              <>
                <View style={styles.istBanner}>
                  <MaterialIcons name="schedule" size={18} color={NAVY} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.istText}>
                      {tx(
                        `Default visiting hours: ${IST_DEFAULT_HOURS}`,
                        "विज़िट का समय: सुबह 06:00 से शाम 06:00 IST"
                      )}
                    </Text>
                    <Text style={styles.istSubText}>
                      {tx(
                        "Assigned to a Verifier first, who will assign an available advisor for your chosen slot.",
                        "आपका अनुरोध पहले वेरिफायर को असाइन होगा, जो उपलब्ध एडवाइज़र नियुक्त करेंगे।"
                      )}
                    </Text>
                  </View>
                </View>

                <Text style={styles.sectionLabel}>
                  {tx("1. Select Visit Date", "1. विज़िट की तारीख चुनें")}
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.dateRow}
                >
                  {upcomingDates.map((d) => {
                    const active = d === selectedDate;
                    return (
                      <TouchableOpacity
                        key={d}
                        style={[styles.dateChip, active && styles.dateChipActive]}
                        onPress={() => handleSelectDate(d)}
                      >
                        <Text
                          style={[
                            styles.dateChipTitle,
                            active && styles.dateChipTitleActive,
                          ]}
                        >
                          {formatDateChip(d, language)}
                        </Text>
                        <Text
                          style={[
                            styles.dateChipSub,
                            active && styles.dateChipSubActive,
                          ]}
                        >
                          {d.slice(5)}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                <View style={styles.sectionHeaderRow}>
                  <Text style={styles.sectionLabel}>
                    {tx("2. Select IST Time Slot", "2. IST समय स्लॉट चुनें")}
                  </Text>
                  <Text style={styles.timezoneTag}>IST (UTC+5:30)</Text>
                </View>

                {loadingSlots ? (
                  <View style={styles.loaderBox}>
                    <ActivityIndicator color={NAVY} />
                    <Text style={styles.loaderText}>
                      {tx(
                        "Checking property & advisor availability...",
                        "स्लॉट की उपलब्धता जांची जा रही है..."
                      )}
                    </Text>
                  </View>
                ) : slots.length === 0 ? (
                  <View style={styles.emptySlotsBox}>
                    <MaterialIcons name="event-busy" size={22} color={MUTED} />
                    <Text style={styles.emptySlotsText}>
                      {tx(
                        "Unable to fetch time slots for this date.",
                        "इस तारीख के लिए समय स्लॉट लोड नहीं हो सके।"
                      )}
                    </Text>
                    <TouchableOpacity
                      style={styles.retryBtn}
                      onPress={() => void loadAvailability(selectedDate)}
                    >
                      <MaterialIcons name="refresh" size={16} color={NAVY} />
                      <Text style={styles.retryBtnText}>
                        {tx("Retry", "पुनः प्रयास करें")}
                      </Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <View style={{ gap: 10 }}>
                    <View style={styles.slotGrid}>
                      {slots.map((slot) => {
                        const active = selectedSlot === slot.slotStart && slot.available;
                        return (
                          <TouchableOpacity
                            key={slot.slotStart}
                            disabled={!slot.available}
                            onPress={() => {
                              setError("");
                              setSelectedSlot(slot.slotStart);
                            }}
                            style={[
                              styles.slotCard,
                              active && styles.slotCardActive,
                              !slot.available && styles.slotCardDisabled,
                            ]}
                          >
                            <Text
                              style={[
                                styles.slotTime,
                                active && styles.slotTimeActive,
                                !slot.available && styles.slotTimeDisabled,
                              ]}
                            >
                              {slot.label.replace(" IST", "")}
                            </Text>
                            <Text
                              style={[
                                styles.slotState,
                                slot.available
                                  ? { color: active ? NAVY : OK }
                                  : { color: MUTED },
                              ]}
                            >
                              {reasonLabel(slot.reason)}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                    {slots.every((s) => !s.available) && (
                      <View style={styles.emptySlotsBox}>
                        <Text style={styles.emptySlotsText}>
                          {selectedDate === istDateKey(0)
                            ? tx(
                                "No open visiting slots left for today. Select Tomorrow to continue.",
                                "आज कोई खुला स्लॉट शेष नहीं है। आगे बढ़ने के लिए कल की तारीख चुनें।"
                              )
                            : tx(
                                "All slots on this date are booked. Try selecting another date above.",
                                "इस तारीख के सभी स्लॉट बुक हैं।"
                              )}
                        </Text>
                        {selectedDate === istDateKey(0) && (
                          <TouchableOpacity
                            style={styles.retryBtn}
                            onPress={() => handleSelectDate(istDateKey(1))}
                          >
                            <MaterialIcons name="arrow-forward" size={16} color={NAVY} />
                            <Text style={styles.retryBtnText}>
                              {tx("Switch to Tomorrow", "कल के स्लॉट देखें")}
                            </Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    )}
                  </View>
                )}

                <View style={styles.visitorRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sectionLabel}>
                      {tx("3. Visitors attending", "3. कितने लोग आ रहे हैं")}
                    </Text>
                    <Text style={styles.smallMuted}>
                      {tx("Up to 5 visitors per visit", "अधिकतम 5 व्यक्ति")}
                    </Text>
                  </View>
                  <View style={styles.stepper}>
                    <TouchableOpacity
                      style={styles.stepBtn}
                      onPress={() => setVisitorsCount((v) => Math.max(1, v - 1))}
                    >
                      <MaterialIcons name="remove" size={18} color={NAVY} />
                    </TouchableOpacity>
                    <Text style={styles.stepValue}>{visitorsCount}</Text>
                    <TouchableOpacity
                      style={styles.stepBtn}
                      onPress={() => setVisitorsCount((v) => Math.min(5, v + 1))}
                    >
                      <MaterialIcons name="add" size={18} color={NAVY} />
                    </TouchableOpacity>
                  </View>
                </View>

                <Text style={styles.sectionLabel}>
                  {tx("4. Note for Advisor (optional)", "4. एडवाइज़र के लिए नोट (वैकल्पिक)")}
                </Text>
                <TextInput
                  value={buyerNote}
                  onChangeText={setBuyerNote}
                  placeholder={tx(
                    "e.g. Want to verify boundary pillar & approach road width",
                    "जैसे: सीमा पिलर और सड़क की चौड़ाई सत्यापित करनी है"
                  )}
                  placeholderTextColor="#8B96A5"
                  multiline
                  maxLength={500}
                  style={styles.noteInput}
                />

                {Boolean(error) && (
                  <View style={styles.errorBox}>
                    <MaterialIcons name="error-outline" size={18} color="#B42318" />
                    <Text style={styles.errorText}>{error}</Text>
                  </View>
                )}

                <View style={styles.assuranceBox}>
                  <MaterialIcons name="my-location" size={18} color={OK} />
                  <Text style={styles.assuranceText}>
                    {tx(
                      "During the visit, your 4-digit meetup code and GPS location verify the physical property site.",
                      "विज़िट के दौरान आपके 4-अंकीय कोड और GPS लोकेशन से प्रॉपर्टी की पुष्टि की जाती है।"
                    )}
                  </Text>
                </View>

                <TouchableOpacity
                  disabled={submitting || !selectedSlot || loadingSlots}
                  onPress={handleBook}
                  style={[
                    styles.primaryBtn,
                    (submitting || !selectedSlot || loadingSlots) && { opacity: 0.55 },
                  ]}
                >
                  {submitting ? (
                    <ActivityIndicator color={NAVY} />
                  ) : (
                    <>
                      <MaterialIcons name="event-available" size={20} color={NAVY} />
                      <Text style={styles.primaryBtnText}>
                        {tx("Confirm Site Visit Booking", "साइट विज़िट बुक करें")}
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
              </>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
    backgroundColor: "rgba(16, 35, 52, 0.54)",
  },
  sheet: {
    maxHeight: "90%",
    width: "100%",
    maxWidth: 640,
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    paddingHorizontal: 22,
    paddingTop: 18,
    paddingBottom: 20,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.18,
    shadowRadius: 32,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(20, 38, 62, 0.08)",
  },
  tagRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    alignSelf: "flex-start",
    backgroundColor: SUN_SOFT,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  tagText: {
    fontFamily: FONT_BODY,
    fontWeight: "800",
    fontSize: 10,
    letterSpacing: 0.7,
    color: NAVY,
  },
  title: {
    fontFamily: FONT_DISPLAY,
    fontWeight: "700",
    fontSize: 22,
    lineHeight: 28,
    color: NAVY,
  },
  subtitle: {
    fontFamily: FONT_BODY,
    fontSize: 13,
    color: MUTED,
  },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: CREAM,
    alignItems: "center",
    justifyContent: "center",
  },
  scrollBody: {
    paddingTop: 14,
    paddingBottom: 8,
    gap: 12,
  },
  istBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    backgroundColor: SUN_SOFT,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
  },
  istText: {
    fontFamily: FONT_BODY,
    fontWeight: "700",
    fontSize: 12.5,
    color: NAVY,
  },
  istSubText: {
    fontFamily: FONT_BODY,
    fontSize: 11.5,
    color: MUTED,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 2,
  },
  sectionLabel: {
    fontFamily: FONT_BODY,
    fontWeight: "800",
    fontSize: 13.5,
    color: NAVY,
  },
  timezoneTag: {
    fontFamily: FONT_BODY,
    fontWeight: "700",
    fontSize: 11,
    color: MUTED,
    backgroundColor: CREAM,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  dateRow: {
    gap: 8,
    paddingVertical: 4,
  },
  dateChip: {
    minWidth: 84,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: CREAM,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.10)",
    alignItems: "center",
  },
  dateChipActive: {
    backgroundColor: NAVY,
    borderColor: NAVY,
  },
  dateChipTitle: {
    fontFamily: FONT_BODY,
    fontWeight: "700",
    fontSize: 13,
    color: NAVY,
  },
  dateChipTitleActive: {
    color: "#FFFFFF",
  },
  dateChipSub: {
    fontFamily: FONT_BODY,
    fontSize: 11,
    color: MUTED,
    marginTop: 2,
  },
  dateChipSubActive: {
    color: SUN,
  },
  loaderBox: {
    paddingVertical: 20,
    alignItems: "center",
    gap: 8,
  },
  loaderText: {
    fontFamily: FONT_BODY,
    fontSize: 12.5,
    color: MUTED,
  },
  emptySlotsBox: {
    backgroundColor: CREAM,
    borderRadius: 14,
    padding: 16,
    alignItems: "center",
    gap: 8,
  },
  emptySlotsText: {
    fontFamily: FONT_BODY,
    fontWeight: "600",
    fontSize: 13,
    color: MUTED,
    textAlign: "center",
  },
  retryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: SUN_SOFT,
    borderWidth: 1,
    borderColor: SUN,
    marginTop: 2,
  },
  retryBtnText: {
    fontFamily: FONT_BODY,
    fontWeight: "800",
    fontSize: 12.5,
    color: NAVY,
  },
  slotGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  slotCard: {
    width: "48.8%",
    minWidth: 180,
    backgroundColor: CREAM,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderWidth: 1.5,
    borderColor: "rgba(20, 38, 62, 0.10)",
    gap: 3,
  },
  slotCardActive: {
    backgroundColor: SUN_SOFT,
    borderColor: SUN,
  },
  slotCardDisabled: {
    opacity: 0.48,
    backgroundColor: "#F1F5F9",
  },
  slotTime: {
    fontFamily: FONT_BODY,
    fontWeight: "700",
    fontSize: 12.5,
    color: NAVY,
  },
  slotTimeActive: {
    fontWeight: "800",
  },
  slotTimeDisabled: {
    color: MUTED,
  },
  slotState: {
    fontFamily: FONT_BODY,
    fontWeight: "700",
    fontSize: 11,
  },
  visitorRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: CREAM,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginTop: 2,
  },
  smallMuted: {
    fontFamily: FONT_BODY,
    fontSize: 11.5,
    color: MUTED,
  },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  stepBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  stepValue: {
    fontFamily: FONT_BODY,
    fontWeight: "800",
    fontSize: 16,
    color: NAVY,
    minWidth: 20,
    textAlign: "center",
  },
  noteInput: {
    backgroundColor: CREAM,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.12)",
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 72,
    fontFamily: FONT_BODY,
    fontSize: 13.5,
    color: NAVY,
    textAlignVertical: "top",
  },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FEF3F2",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  errorText: {
    flex: 1,
    fontFamily: FONT_BODY,
    fontWeight: "700",
    fontSize: 12.5,
    color: "#B42318",
  },
  assuranceBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    backgroundColor: "#ECFDF3",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  assuranceText: {
    flex: 1,
    fontFamily: FONT_BODY,
    fontSize: 12,
    lineHeight: 17,
    color: "#065F46",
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
    marginTop: 4,
  },
  primaryBtnText: {
    fontFamily: FONT_BODY,
    fontWeight: "800",
    fontSize: 14.5,
    color: NAVY,
  },
  gateCard: {
    backgroundColor: CREAM,
    borderRadius: 18,
    padding: 20,
    alignItems: "center",
    gap: 10,
  },
  gateIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  gateTitle: {
    fontFamily: FONT_DISPLAY,
    fontWeight: "700",
    fontSize: 18,
    color: NAVY,
    textAlign: "center",
  },
  gateText: {
    fontFamily: FONT_BODY,
    fontSize: 13.5,
    lineHeight: 20,
    color: MUTED,
    textAlign: "center",
  },
});
