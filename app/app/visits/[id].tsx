import { MaterialIcons } from "@expo/vector-icons";
import * as Location from "expo-location";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import React, { useCallback, useState } from "react";
import {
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
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BrandLockup } from "../../components/BrandLockup";
import VerifiedPropertyMap from "../../components/VerifiedPropertyMap";
import { useL } from "../../src/i18n/localize";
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

export default function SiteVisitDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { tx } = useL();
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
  const [codeInput, setCodeInput] = useState("");
  const [outcome, setOutcome] =
    useState<SiteVisitVerificationOutcome>("location_matched");
  const [reportNotes, setReportNotes] = useState("");

  // Reschedule modal state
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [newDate, setNewDate] = useState(() => istDateKey(0));
  const [slots, setSlots] = useState<VisitAvailabilitySlot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [newSlot, setNewSlot] = useState("");
  const [rescheduleReason, setRescheduleReason] = useState("");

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
    setBusy(true);
    setError("");
    setFeedback("");
    let timeout: ReturnType<typeof setTimeout> | undefined;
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
      const pos = await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
        new Promise<never>((_, reject) => {
          timeout = setTimeout(
            () =>
              reject(
                new Error(
                  tx(
                    "GPS fix timed out. Move to an open area and try again.",
                    "GPS लोकेशन मिलने में समय लगा। खुले स्थान पर जाकर फिर प्रयास करें।"
                  )
                )
              ),
            15000
          );
        }),
      ]);
      const updated = await siteVisitService.checkInVisit(visit._id, {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracyMeters: pos.coords.accuracy ?? undefined,
        ...(codeInput.trim() ? { checkInCode: codeInput.trim() } : {}),
      });
      setVisit(updated);
      setFeedback(
        tx(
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
      if (timeout) clearTimeout(timeout);
      setBusy(false);
    }
  };

  const openReschedule = async () => {
    if (!visit) return;
    setRescheduleOpen(true);
    setNewDate(visit.scheduledDate);
    setLoadingSlots(true);
    try {
      const res = await siteVisitService.getAvailability(
        visit.propertyId._id,
        visit.scheduledDate
      );
      setSlots(res.slots || []);
      const open = (res.slots || []).find((s) => s.available);
      setNewSlot(open ? open.slotStart : "");
    } catch {
      setSlots([]);
    } finally {
      setLoadingSlots(false);
    }
  };

  const refreshSlotsForDate = async (d: string) => {
    if (!visit) return;
    setNewDate(d);
    setLoadingSlots(true);
    try {
      const res = await siteVisitService.getAvailability(visit.propertyId._id, d);
      setSlots(res.slots || []);
      const open = (res.slots || []).find((s) => s.available);
      setNewSlot(open ? open.slotStart : "");
    } catch {
      setSlots([]);
    } finally {
      setLoadingSlots(false);
    }
  };

  const isBuyer = Boolean(
    visit && user && visit.buyerId?._id && String(visit.buyerId._id) === user.id
  );
  const isStaff = Boolean(
    visit &&
      user &&
      (String(visit.staffId?._id) === user.id || user.role === "admin")
  );
  const isActive = Boolean(
    visit &&
      ["requested", "confirmed", "rescheduled", "checked_in"].includes(
        visit.status
      )
  );
  const lastResched = visit?.history
    ? [...visit.history].reverse().find((h) => h.action === "rescheduled")
    : undefined;
  const canConfirmReschedule =
    visit?.status === "rescheduled" &&
    (user?.role === "admin" ||
      (Boolean(lastResched) && String(lastResched?.by) !== user?.id));

  const prop = visit?.propertyId;
  const lat = prop?.location?.lat;
  const lng = prop?.location?.lng;

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <View style={styles.topRow}>
          <TouchableOpacity
            accessibilityRole="button"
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
            style={styles.iconBtn}
            onPress={() => void loadVisit(true)}
          >
            <MaterialIcons name="refresh" size={20} color="#FFF" />
          </TouchableOpacity>
        </View>
        <Text style={styles.headerTitle}>
          {tx("Site Visit Pass", "साइट विज़िट पास")}
        </Text>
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
          contentContainerStyle={[
            styles.body,
            { paddingBottom: Math.max(insets.bottom, 20) + 24 },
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
              <View style={styles.statusPill}>
                <Text style={styles.statusText}>
                  {visit.status.replace(/_/g, " ").toUpperCase()}
                </Text>
              </View>
              {Boolean(visit.checkInCode) && (isBuyer || isStaff) && (
                <View style={styles.codeBox}>
                  <Text style={styles.codeLabel}>
                    {tx("CHECK-IN CODE", "चेक-इन कोड")}
                  </Text>
                  <Text style={styles.codeDigits}>{visit.checkInCode}</Text>
                </View>
              )}
            </View>

            <Text style={styles.propTitle}>
              {prop?.title || tx("Verified Property", "सत्यापित प्रॉपर्टी")}
            </Text>
            {Boolean(prop?.location?.district) && (
              <Text style={styles.mutedText}>
                {prop?.location?.district}, {prop?.location?.state}
              </Text>
            )}

            <View style={styles.scheduleGrid}>
              <View style={styles.scheduleItem}>
                <Text style={styles.smallLabel}>{tx("Date", "तारीख")}</Text>
                <Text style={styles.boldValue}>{visit.scheduledDate}</Text>
              </View>
              <View style={styles.scheduleItem}>
                <Text style={styles.smallLabel}>
                  {tx("Time Window", "समय स्लॉट")}
                </Text>
                <Text style={styles.boldValue}>{visit.slotLabel}</Text>
              </View>
              <View style={styles.scheduleItem}>
                <Text style={styles.smallLabel}>
                  {tx("Visitors", "आगंतुक")}
                </Text>
                <Text style={styles.boldValue}>{visit.visitorsCount}</Text>
              </View>
              <View style={styles.scheduleItem}>
                <Text style={styles.smallLabel}>
                  {isStaff
                    ? tx("Verified Buyer", "सत्यापित खरीदार")
                    : tx("Assigned Team", "नियुक्त एडवाइज़र")}
                </Text>
                <Text style={styles.boldValue}>
                  {isStaff
                    ? visit.buyerId?.name || tx("Buyer", "खरीदार")
                    : visit.staffId?.name || tx("MalikSe Advisor", "MalikSe टीम")}
                </Text>
              </View>
            </View>

            {Boolean(visit.buyerNote) && (
              <View style={styles.noteBox}>
                <Text style={styles.smallLabel}>
                  {tx("Buyer note", "खरीदार का नोट")}
                </Text>
                <Text style={styles.noteBody}>{visit.buyerNote}</Text>
              </View>
            )}
            {Boolean(visit.staffNote) && (
              <View style={styles.noteBox}>
                <Text style={styles.smallLabel}>
                  {tx("Advisor note", "एडवाइज़र का नोट")}
                </Text>
                <Text style={styles.noteBody}>{visit.staffNote}</Text>
              </View>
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
              {Boolean(visit.inquiryId) && (isBuyer || isStaff) && (
                <TouchableOpacity
                  style={styles.secondaryBtn}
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
          {typeof lat === "number" && typeof lng === "number" && prop && (
            <View style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.sectionTitle}>
                  {tx("Property Location Pin", "प्रॉपर्टी लोकेशन पिन")}
                </Text>
                <TouchableOpacity
                  onPress={() =>
                    void Linking.openURL(
                      `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`
                    )
                  }
                >
                  <Text style={styles.directionsLink}>
                    {tx("Open Google Maps", "Google Maps खोलें")} ↗
                  </Text>
                </TouchableOpacity>
              </View>
              <View style={styles.mapWrap}>
                <VerifiedPropertyMap properties={[prop as any]} onSelect={() => {}} />
              </View>
            </View>
          )}

          {/* Action Controls */}
          {isActive && (isBuyer || isStaff) && (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>
                {tx("Visit Actions", "विज़िट कार्रवाई")}
              </Text>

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

              {/* GPS Check-In */}
              {["confirmed", "checked_in"].includes(visit.status) && (
                <View style={styles.gpsSection}>
                  <Text style={styles.boldValue}>
                    {tx(
                      "On-Site GPS Location Check-In",
                      "मौके पर GPS लोकेशन चेक-इन"
                    )}
                  </Text>
                  <Text style={styles.mutedText}>
                    {tx(
                      "Checks your current GPS distance from the property pin & parcel boundary.",
                      "आपकी मौजूदा GPS दूरी और प्रॉपर्टी पिन का मिलान करता है।"
                    )}
                  </Text>

                  {isStaff && !isBuyer && (
                    <TextInput
                      value={codeInput}
                      onChangeText={setCodeInput}
                      keyboardType="number-pad"
                      maxLength={4}
                      placeholder={tx(
                        "Optional: Buyer 4-digit check-in code",
                        "वैकल्पिक: खरीदार का 4-अंकीय कोड"
                      )}
                      placeholderTextColor="#8B96A5"
                      style={styles.input}
                    />
                  )}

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
                            "Verify Location & Check In via GPS",
                            "GPS से लोकेशन सत्यापित व चेक-इन करें"
                          )}
                        </Text>
                      </>
                    )}
                  </TouchableOpacity>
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
                    </Text>
                  )}
                </View>
              )}

              {/* Staff Location Verification Completion Form */}
              {isStaff && ["confirmed", "checked_in"].includes(visit.status) && (
                <View style={styles.completeBox}>
                  <Text style={styles.boldValue}>
                    {tx(
                      "Complete Physical Location Verification",
                      "भौतिक लोकेशन सत्यापन पूरा करें"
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
                    onPress={() =>
                      void runAction(
                        () =>
                          siteVisitService.completeVisit(visit._id, {
                            outcome,
                            notes: reportNotes.trim() || undefined,
                          }),
                        tx(
                          "Site visit verification completed.",
                          "साइट विज़िट सत्यापन पूरा हुआ।"
                        )
                      )
                    }
                  >
                    <MaterialIcons name="verified" size={19} color="#FFF" />
                    <Text style={[styles.primaryBtnText, { color: "#FFF" }]}>
                      {tx("Mark Location Verified", "लोकेशन सत्यापित करें")}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}

              {/* Reschedule / Cancel Row */}
              <View style={styles.linkRow}>
                {["requested", "confirmed", "rescheduled"].includes(visit.status) && (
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
            </View>
          )}

          {/* Completed Report */}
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
              {Boolean(visit.verificationReport.notes) && (
                <Text style={styles.noteBody}>{visit.verificationReport.notes}</Text>
              )}
            </View>
          )}

          {/* Timeline */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>
              {tx("Visit Timeline", "विज़िट इतिहास")}
            </Text>
            {(visit.history || []).map((entry, idx) => (
              <View key={`${entry.action}-${idx}`} style={styles.timelineRow}>
                <View style={styles.timelineDot} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.timelineAction}>
                    {entry.action.replace(/_/g, " ").toUpperCase()}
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
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: CREAM },
  header: {
    backgroundColor: NAVY,
    paddingHorizontal: 18,
    paddingBottom: 16,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    gap: 8,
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
  headerTitle: {
    fontFamily: "FrauncesBold",
    fontSize: 22,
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
    borderRadius: 20,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.09)",
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  statusPill: {
    backgroundColor: SUN_SOFT,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  statusText: {
    fontFamily: "ManropeExtraBold",
    fontSize: 11,
    color: NAVY,
  },
  codeBox: {
    backgroundColor: NAVY,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 5,
    alignItems: "center",
  },
  codeLabel: {
    fontFamily: "ManropeBold",
    fontSize: 9,
    color: "rgba(255,255,255,0.7)",
  },
  codeDigits: {
    fontFamily: "ManropeExtraBold",
    fontSize: 15,
    color: SUN,
    letterSpacing: 1.5,
  },
  propTitle: { fontFamily: "FrauncesBold", fontSize: 19, color: NAVY },
  sectionTitle: { fontFamily: "ManropeExtraBold", fontSize: 16, color: NAVY },
  mutedText: { fontFamily: "Manrope", fontSize: 13, color: MUTED },
  smallLabel: { fontFamily: "Manrope", fontSize: 11.5, color: MUTED },
  boldValue: { fontFamily: "ManropeExtraBold", fontSize: 13.5, color: NAVY },
  scheduleGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  scheduleItem: {
    width: "48%",
    backgroundColor: CREAM,
    borderRadius: 12,
    padding: 10,
    gap: 2,
  },
  noteBox: {
    backgroundColor: CREAM,
    borderRadius: 12,
    padding: 10,
    gap: 3,
  },
  noteBody: { fontFamily: "Manrope", fontSize: 13, color: NAVY },
  linkRow: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  secondaryBtn: {
    flex: 1,
    minWidth: 130,
    minHeight: 42,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.16)",
    backgroundColor: CREAM,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 12,
  },
  secondaryBtnText: {
    fontFamily: "ManropeExtraBold",
    fontSize: 13,
    color: NAVY,
  },
  directionsLink: {
    fontFamily: "ManropeExtraBold",
    fontSize: 12.5,
    color: "#0A45B5",
  },
  mapWrap: { height: 210, borderRadius: 16, overflow: "hidden" },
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
  timelineRow: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  timelineDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: SUN,
    borderWidth: 2,
    borderColor: NAVY,
    marginTop: 4,
  },
  timelineAction: { fontFamily: "ManropeExtraBold", fontSize: 12, color: NAVY },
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
});
