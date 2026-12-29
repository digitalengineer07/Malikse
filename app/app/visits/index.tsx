import { MaterialIcons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AccountHeaderBackdrop } from "../../components/AccountHeaderBackdrop";
import AssignVisitAdvisorModal from "../../components/AssignVisitAdvisorModal";
import { BrandLockup } from "../../components/BrandLockup";
import NotificationBell from "../../components/NotificationBell";
import { tx as translate, useL } from "../../src/i18n/localize";
import {
  IST_DEFAULT_HOURS,
  extractSiteVisitError,
  siteVisitService,
} from "../../src/services/siteVisitService";
import { useAuthStore } from "../../src/store/authStore";
import type { SiteVisit, SiteVisitStatus } from "../../src/types/siteVisit.types";

const NAVY = "#14263E";
const SUN = "#FCC61C";
const SUN_SOFT = "#FFF1C0";
const CREAM = "#F7F4EC";
const MUTED = "#536174";
const OK = "#0B8A3E";

type FilterKey = "unassigned" | "all" | "requested" | "active" | "completed" | "closed";

function statusStyle(status: SiteVisitStatus) {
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

function localizeVisitStatus(
  status: SiteVisitStatus,
  tx: (en: string, hi: string) => string
) {
  switch (status) {
    case "pending":
      return tx("Pending", "लंबित");
    case "requested":
      return tx("Requested", "अनुरोधित");
    case "confirmed":
      return tx("Confirmed", "पुष्ट");
    case "rescheduled":
      return tx("Rescheduled", "पुनर्निर्धारित");
    case "checked_in":
      return tx("On-Site Check-In", "साइट पर चेक-इन");
    case "completed":
      return tx("Verified & Completed", "सत्यापित व पूर्ण");
    case "cancelled":
      return tx("Cancelled", "रद्द");
    case "no_show":
      return tx("No-show", "अनुपस्थित");
    default:
      return status;
  }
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

export default function SiteVisitsListScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { language } = useL();
  const tx = useCallback((en: string, hi: string) => translate(language, en, hi), [language]);
  const user = useAuthStore((s) => s.user);
  const authState = useAuthStore((s) => s.authState);
  const authenticated = authState === "AUTHENTICATED" && Boolean(user);

  const [items, setItems] = useState<SiteVisit[]>([]);
  const [nextCursor, setNextCursor] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<FilterKey>("all");
  const [assignTarget, setAssignTarget] = useState<SiteVisit | null>(null);
  const canAssignAdvisor = user?.role === "verifier" || user?.role === "admin";

  const loadVisits = useCallback(
    async (mode: "initial" | "refresh" | "more" = "initial", cursor?: string) => {
      if (!authenticated) {
        setLoading(false);
        return;
      }
      if (mode === "refresh") setRefreshing(true);
      else if (mode === "more") setLoadingMore(true);
      else setLoading(true);
      setError("");
      try {
        const res = await siteVisitService.listVisits(
          mode === "more" && cursor ? { cursor } : undefined
        );
        setItems((prev) =>
          mode === "more" ? [...prev, ...res.items] : res.items
        );
        setNextCursor(res.nextCursor);
      } catch (e: any) {
        setError(
          extractSiteVisitError(
            e,
            tx("Unable to load site visits.", "साइट विज़िट लोड नहीं हो सकीं।")
          ).message
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    },
    [authenticated, tx]
  );

  useFocusEffect(
    useCallback(() => {
      void loadVisits("initial");
    }, [loadVisits])
  );

  const needsAdvisor = (visit: SiteVisit) => !visit.staffId && ["pending", "requested", "confirmed", "rescheduled"].includes(visit.status);

  const filtered = useMemo(() => {
    return items.filter((v) => {
      if (filter === "unassigned") return needsAdvisor(v);
      if (filter === "requested") {
        return v.status === "pending" || v.status === "requested";
      }
      if (filter === "active") {
        return [
          "pending",
          "requested",
          "confirmed",
          "rescheduled",
          "checked_in",
        ].includes(v.status);
      }
      if (filter === "completed") return v.status === "completed";
      if (filter === "closed") return ["cancelled", "no_show"].includes(v.status);
      return true;
    });
  }, [items, filter]);

  const requestedCount = useMemo(
    () =>
      items.filter((v) => v.status === "pending" || v.status === "requested")
        .length,
    [items]
  );

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <View style={[styles.header, canAssignAdvisor && styles.adminHeader, { paddingTop: insets.top + 14 }]}>
        <AccountHeaderBackdrop top={insets.top + 4} />
        <View style={styles.headerInner}>
          <View style={styles.topRow}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={tx("Go back", "वापस जाएँ")}
              style={styles.iconBtn}
              onPress={() =>
                router.canGoBack() ? router.back() : router.replace("/home")
              }
            >
              <MaterialIcons name="arrow-back" size={22} color="#FFF" />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <BrandLockup />
            </View>
            {authenticated && <NotificationBell />}
          </View>
          {!canAssignAdvisor && <View style={styles.titleGroup}>
            <Text
              accessibilityRole="header"
              style={styles.headerTitle}
            >
              {tx("Property site visits", "प्रॉपर्टी साइट विज़िट")}
            </Text>
            <Text style={styles.headerSub}>
              {user?.role === "advisor"
                ? tx(
                    "Open assigned visits, enter buyer 4-digit code & complete GPS checks.",
                    "असाइन की गई विज़िट खोलें, खरीदार का 4-अंकीय कोड दर्ज करें और GPS जांच पूरी करें।"
                  )
                : tx(
                    "Track your scheduled property visits.",
                    "अपनी तय प्रॉपर्टी विज़िट देखें।"
                  )}
            </Text>
            {user?.role !== "advisor" && <View style={styles.hours}>
              <MaterialIcons name="schedule" size={14} color={SUN} />
              <Text style={styles.hoursText}>{IST_DEFAULT_HOURS}</Text>
            </View>}
          </View>}
        </View>
      </View>

      {!authenticated ? (
        <View style={styles.centerCard}>
          <MaterialIcons name="lock-outline" size={30} color={NAVY} />
          <Text style={styles.emptyTitle}>
            {tx("Sign in to view your site visits", "साइट विज़िट देखने के लिए साइन इन करें")}
          </Text>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => router.replace("/login")}
          >
            <Text style={styles.primaryBtnText}>{tx("Go to sign in", "साइन इन करें")}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.body,
            { paddingBottom: Math.max(insets.bottom, 20) + 20 },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void loadVisits("refresh")}
              tintColor={NAVY}
            />
          }
        >
          {(user?.role === "user" || user?.role === "agent") && !user?.isVerifiedIdentity && (
            <TouchableOpacity
              style={styles.kycCallout}
              onPress={() => router.push("/kyc")}
            >
              <MaterialIcons name="verified-user" size={22} color={NAVY} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.kycTitle}>
                  {tx("Complete KYC to book new site visits", "नई साइट विज़िट बुक करने के लिए KYC पूरा करें")}
                </Text>
                <Text style={styles.kycSub}>
                  {tx(
                    "Only KYC-verified users are allowed to schedule property visits.",
                    "केवल KYC-सत्यापित यूज़र ही प्रॉपर्टी विज़िट शेड्यूल कर सकते हैं।"
                  )}
                </Text>
              </View>
              <MaterialIcons name="chevron-right" size={22} color={NAVY} />
            </TouchableOpacity>
          )}

          {canAssignAdvisor && <View style={styles.adminIntro}>
            <Text accessibilityRole="header" style={styles.adminTitle}>{tx("Property site visits", "प्रॉपर्टी साइट विज़िट")}</Text>
            <Text style={styles.adminSubtitle}>{tx("Review visits and assign advisors.", "विज़िट देखें और एडवाइज़र असाइन करें।")}</Text>
          </View>}

          <View style={[styles.filterRow, canAssignAdvisor && styles.adminFilters]}>
            {(
              [
                ["all", tx("All", "सभी")],
                [
                  "requested",
                  requestedCount > 0
                    ? `${tx("Pending", "लंबित")} (${requestedCount})`
                    : tx("Pending", "लंबित"),
                ],
                ...(canAssignAdvisor ? [["unassigned", tx("Needs advisor", "एडवाइज़र चाहिए")]] as const : []),
                ["active", tx("Active", "सक्रिय")],
                ["completed", tx("Verified", "सत्यापित")],
                ["closed", tx("Cancelled", "रद्द")],
              ] as const
            ).map(([key, label]) => {
              const active = filter === key;
              return (
                <TouchableOpacity
                  key={key}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={[styles.filterChip, canAssignAdvisor && styles.adminFilterChip, active && styles.filterChipActive]}
                  onPress={() => setFilter(key)}
                >
                  <Text
                    style={[
                      styles.filterText,
                      active && styles.filterTextActive,
                    ]}
                  >
                    {label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {canAssignAdvisor && !loading && filtered.length > 0 && (
            <Text style={styles.resultsLabel}>{tx("Visit queue", "विज़िट सूची")} · {filtered.length}</Text>
          )}

          {Boolean(error) && (
            <View style={styles.errorBanner}>
              <MaterialIcons name="error-outline" size={18} color="#B42318" />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          {loading ? (
            <View style={styles.loaderBox}>
              <ActivityIndicator color={NAVY} size="large" />
            </View>
          ) : filtered.length === 0 ? (
            <View style={styles.emptyCard}>
              <MaterialIcons name="event-note" size={32} color={MUTED} />
              <Text style={styles.emptyTitle}>
                {tx("No site visits found", "कोई साइट विज़िट नहीं मिली")}
              </Text>
              <Text style={styles.emptySub}>
                {user?.role === "user" || user?.role === "agent"
                  ? tx(
                      "Open any verified listing and tap Book Site Visit to schedule a physical inspection.",
                      "किसी भी सत्यापित प्रॉपर्टी पर जाएं और 'साइट विज़िट बुक करें' पर टैप करें।"
                    )
                  : tx(
                      "Scheduled property site visits assigned to you will appear here.",
                      "आपकी असाइन की गई साइट विज़िट यहाँ दिखेंगी।"
                    )}
              </Text>
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={() => router.push("/(tabs)/search")}
              >
                <Text style={styles.primaryBtnText}>
                  {tx("Explore Properties", "प्रॉपर्टी देखें")}
                </Text>
              </TouchableOpacity>
            </View>
          ) : (
            filtered.map((visit) => {
              const pill = statusStyle(visit.status);
              const prop = visit.propertyId;
              const assignable =
                canAssignAdvisor &&
                ["pending", "requested", "confirmed", "rescheduled"].includes(
                  visit.status
                );
              const advisorSummary = visit.staffId?.name
                ? `${visit.staffId.name}${visit.staffId.advisorCode ? ` (${visit.staffId.advisorCode})` : ""}`
                : tx("Pending assignment", "असाइनमेंट लंबित");

              const showCode = Boolean(visit.checkInCode) &&
                ["confirmed", "checked_in"].includes(visit.status) &&
                String(visit.buyerId?._id ?? "") === (user?.id || (user as any)?._id || "");
              const statusBadge = (
                <View style={[styles.badge, { backgroundColor: pill.bg }]}>
                  <View style={[styles.statusDot, { backgroundColor: pill.fg }]} />
                  <Text style={[styles.badgeText, { color: pill.fg }]}>{localizeVisitStatus(visit.status, tx)}</Text>
                </View>
              );
              const date = new Date(visit.scheduledDate + "T12:00:00+05:30");
              const validDate = Number.isFinite(date.getTime());
              const locale = tx("en-IN", "hi-IN");
              const month = validDate ? date.toLocaleDateString(locale, { month: "short", timeZone: "Asia/Kolkata" }) : "";
              const day = validDate ? date.toLocaleDateString(locale, { day: "numeric", timeZone: "Asia/Kolkata" }) : "";

              return (
                <View key={visit._id} style={[styles.visitCard, canAssignAdvisor && styles.adminCard]}>
                  <View style={styles.cardTop}>
                    <View style={styles.cardIdentity}>
                      {canAssignAdvisor && validDate ? (
                        <View style={styles.dateTile} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                          <Text style={styles.dateMonth}>{month}</Text>
                          <Text style={styles.dateDay}>{day}</Text>
                        </View>
                      ) : <View style={styles.propIcon}>
                        <MaterialIcons name="home-work" size={19} color={NAVY} />
                      </View>}
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={styles.propTitle} numberOfLines={2}>
                          {prop?.title || tx("Property Site Visit", "प्रॉपर्टी साइट विज़िट")}
                        </Text>
                        <View style={styles.locRow}>
                          <MaterialIcons name="place" size={14} color={MUTED} />
                          <Text style={styles.propLoc} numberOfLines={1}>
                            {prop?.location?.district
                              ? `${prop.location.district}${prop.location.state ? `, ${prop.location.state}` : ""}`
                              : tx("Verified Listing", "सत्यापित प्रॉपर्टी")}
                          </Text>
                        </View>
                      </View>
                    </View>
                  </View>

                  {(!canAssignAdvisor || showCode) && (
                    <View style={styles.badgesRow}>
                      {!canAssignAdvisor && statusBadge}
                      {showCode && <View style={styles.codePill}>
                        <Text style={styles.codeText}>{tx("Code", "कोड")}: {visit.checkInCode}</Text>
                      </View>}
                    </View>
                  )}

                  <View style={[styles.metaRow, canAssignAdvisor && styles.adminSchedule]}>
                    <MaterialIcons name={canAssignAdvisor ? "schedule" : "event"} size={canAssignAdvisor ? 16 : 20} color={canAssignAdvisor ? MUTED : NAVY} />
                    <View style={styles.schedule}>
                      <Text style={styles.metaText}>{formatVisitDate(visit.scheduledDate)}</Text>
                      <Text style={styles.slotText}>{visit.slotLabel}</Text>
                    </View>
                  </View>

                  <View style={[styles.cardFooter, canAssignAdvisor && styles.adminFooter]}>
                    {canAssignAdvisor ? (
                      <View style={styles.adminPeople}>
                        <View style={styles.adminPerson}>
                          <Text style={styles.personLabel}>{tx("Buyer", "खरीदार")}</Text>
                          <Text style={styles.personName}>
                            {visit.buyerId?.name || tx("Verified Buyer", "सत्यापित खरीदार")}
                          </Text>
                        </View>
                        <View style={styles.adminPerson}>
                          <Text style={styles.personLabel}>{tx("Advisor", "एडवाइज़र")}</Text>
                          <Text style={styles.personName}>
                            {visit.staffId?.name || tx("Pending assignment", "असाइनमेंट लंबित")}
                          </Text>
                          {!!visit.staffId?.advisorCode && (
                            <Text style={styles.personCode}>{visit.staffId.advisorCode}</Text>
                          )}
                          {!visit.staffId?.name && !!visit.assignedVerifierId?.name && (
                            <Text style={styles.personCode}>
                              {tx("Verifier", "वेरिफायर")}: {visit.assignedVerifierId.name}
                            </Text>
                          )}
                        </View>
                      </View>
                    ) : <View style={styles.parties}>
                      {user?.role === "advisor" && (
                        <Text style={styles.partyText}>
                          {tx("Buyer", "खरीदार")}:{" "}
                          {visit.buyerId?.name || tx("Verified Buyer", "सत्यापित खरीदार")}
                        </Text>
                      )}
                      {user?.role !== "advisor" && (
                        <Text style={styles.partyText}>
                          {tx("Advisor", "एडवाइज़र")}: {advisorSummary}
                        </Text>
                      )}
                    </View>}
                    <View style={[styles.footerActions, canAssignAdvisor && styles.adminActions]}>
                      {canAssignAdvisor && statusBadge}
                      <View style={[styles.actionPair, assignable && styles.equalActions]}>
                        {assignable && (
                          <TouchableOpacity
                            style={[styles.footerButton, styles.assignBtn, styles.equalButton]}
                            accessibilityRole="button"
                            onPress={() => setAssignTarget(visit)}
                          >
                            <Text style={styles.footerButtonText}>
                              {visit.staffId?.name
                                ? tx("Reassign", "एडवाइज़र बदलें")
                                : tx("Assign advisor", "एडवाइज़र चुनें")}
                            </Text>
                          </TouchableOpacity>
                        )}
                        <TouchableOpacity accessibilityRole="button" style={[styles.footerButton, styles.viewLink, assignable && styles.equalButton]}
                          onPress={() => router.push(`/visits/${visit._id}` as any)}>
                          <Text style={styles.footerButtonText}>
                            {tx("Manage", "विवरण देखें")}
                          </Text>
                          <MaterialIcons name="chevron-right" size={14} color={NAVY} />
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>
                </View>
              );
            })
          )}

          {Boolean(nextCursor) && (
            <TouchableOpacity
              disabled={loadingMore}
              style={styles.loadMoreBtn}
              onPress={() => void loadVisits("more", nextCursor)}
            >
              {loadingMore ? (
                <ActivityIndicator color={NAVY} />
              ) : (
                <Text style={styles.loadMoreText}>
                  {tx("Load older visits", "पुरानी विज़िट लोड करें")}
                </Text>
              )}
            </TouchableOpacity>
          )}
        </ScrollView>
      )}
      <AssignVisitAdvisorModal
        visit={assignTarget}
        visible={Boolean(assignTarget)}
        onClose={() => setAssignTarget(null)}
        onAssigned={(updated) => {
          setItems((prev) =>
            prev.map((item) => (item._id === updated._id ? updated : item))
          );
          setAssignTarget(null);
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
  adminHeader: { paddingBottom: 14, borderBottomLeftRadius: 20, borderBottomRightRadius: 20 },
  adminIntro: { gap: 4, paddingTop: 4 },
  adminTitle: { fontFamily: "FrauncesBold", color: NAVY, fontSize: 27, lineHeight: 34 },
  adminSubtitle: { fontFamily: "Manrope", color: MUTED, fontSize: 13, lineHeight: 19 },
  adminFilters: { gap: 6, paddingVertical: 0 },
  adminFilterChip: { flexBasis: "30%", flexGrow: 1, alignItems: "center", minHeight: 44 },
  dateTile: { minWidth: 48, paddingHorizontal: 6, minHeight: 52, borderRadius: 12, backgroundColor: NAVY, alignItems: "center", justifyContent: "center" },
  dateMonth: { fontFamily: "ManropeBold", fontSize: 10, color: SUN, textTransform: "uppercase" },
  dateDay: { fontFamily: "ManropeExtraBold", fontSize: 20, color: "#FFF" },
  resultsLabel: { fontFamily: "ManropeBold", fontSize: 12, color: MUTED, marginLeft: 2 },
  adminCard: { borderColor: "#14263E1A", gap: 10 },
  adminSchedule: { backgroundColor: "transparent", padding: 0, gap: 7 },
  statusDot: { flexShrink: 0, width: 6, height: 6, borderRadius: 3 },
  headerInner: {
    width: "100%",
    maxWidth: 760,
    alignSelf: "center",
    gap: 12,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  titleGroup: { gap: 5, paddingTop: 6 },
  hours: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, marginTop: 5 },
  hoursText: { color: "#E2EAF4", fontFamily: "ManropeBold", fontSize: 12 },
  headerTitle: {
    fontSize: 28,
    lineHeight: 34,
    fontFamily: "FrauncesBold",
    color: "#FFFFFF",
  },
  headerSub: {
    fontFamily: "Manrope",
    fontSize: 13.5,
    lineHeight: 20,
    color: "#C8D3E0",
  },
  body: {
    padding: 16,
    gap: 12,
    maxWidth: 760,
    width: "100%",
    alignSelf: "center",
  },
  kycCallout: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: SUN_SOFT,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: SUN,
  },
  kycTitle: {
    fontFamily: "ManropeExtraBold",
    fontSize: 14,
    color: NAVY,
  },
  kycSub: {
    fontFamily: "Manrope",
    fontSize: 12,
    color: MUTED,
  },
  filterRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, paddingVertical: 2 },
  filterChip: {
    paddingHorizontal: 10,
    minHeight: 44,
    justifyContent: "center",
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.12)",
  },
  filterChipActive: {
    backgroundColor: NAVY,
    borderColor: NAVY,
  },
  filterText: {
    fontFamily: "ManropeBold",
    fontSize: 12.5,
    color: NAVY,
  },
  filterTextActive: {
    color: SUN,
  },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FEF3F2",
    borderRadius: 14,
    padding: 12,
  },
  errorText: {
    flex: 1,
    fontFamily: "ManropeBold",
    fontSize: 12.5,
    color: "#B42318",
  },
  loaderBox: { padding: 36, alignItems: "center" },
  centerCard: {
    margin: 18,
    padding: 24,
    borderRadius: 22,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    gap: 12,
  },
  emptyCard: {
    padding: 24,
    borderRadius: 22,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.08)",
  },
  emptyTitle: {
    fontFamily: "ManropeExtraBold",
    fontSize: 16,
    color: NAVY,
    textAlign: "center",
  },
  emptySub: {
    fontFamily: "Manrope",
    fontSize: 13,
    lineHeight: 19,
    color: MUTED,
    textAlign: "center",
  },
  primaryBtn: {
    marginTop: 4,
    minHeight: 46,
    paddingHorizontal: 20,
    borderRadius: 999,
    backgroundColor: SUN,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtnText: {
    fontFamily: "ManropeExtraBold",
    fontSize: 14,
    color: NAVY,
  },
  visitCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: "#DEDCD5",
  },
  cardTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },
  cardIdentity: {
    flex: 1,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  propIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: SUN_SOFT,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  locRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  badgesRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  badge: {
    flexShrink: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgeText: {
    flexShrink: 1,
    fontFamily: "ManropeExtraBold",
    fontSize: 11.5,
  },
  codePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: NAVY,
  },
  codeText: {
    fontFamily: "ManropeExtraBold",
    fontSize: 11.5,
    color: SUN,
  },
  propTitle: {
    fontFamily: "ManropeExtraBold",
    fontSize: 17,
    lineHeight: 23,
    color: NAVY,
  },
  propLoc: {
    fontFamily: "Manrope",
    fontSize: 12.5,
    color: MUTED,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 11,
    borderRadius: 13,
    backgroundColor: CREAM,
  },
  schedule: { flex: 1, gap: 2 },
  metaText: { fontFamily: "ManropeExtraBold", fontSize: 13, color: NAVY },
  slotText: { fontFamily: "ManropeBold", fontSize: 12, color: MUTED },
  cardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 8,
  },
  adminFooter: { flexDirection: "column", alignItems: "stretch", gap: 5 },
  adminPeople: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    paddingTop: 9,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#D6DDE3",
  },
  adminPerson: { flex: 1, minWidth: 110, gap: 3 },
  personLabel: { color: MUTED, fontFamily: "ManropeBold", fontSize: 11.5 },
  personName: { color: NAVY, fontFamily: "ManropeExtraBold", fontSize: 13.5 },
  personCode: { color: MUTED, fontFamily: "Manrope", fontSize: 11.5 },
  adminActions: {
    justifyContent: "space-between",
    flexWrap: "nowrap",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#D6DDE3",
    paddingTop: 7,
  },
  actionPair: { flexDirection: "row", alignItems: "stretch", gap: 6 },
  equalActions: { flexGrow: 1, flexShrink: 0, flexBasis: "60%" },
  equalButton: { flex: 1, minWidth: 0 },
  parties: { flexGrow: 1, flexShrink: 1, flexBasis: 144, gap: 2 },
  partyText: {
    fontFamily: "Manrope",
    fontSize: 12.5,
    color: MUTED,
  },
  footerActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
  },
  footerButton: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 7,
    paddingVertical: 5,
    gap: 2,
    borderRadius: 999,
    borderWidth: 1,
  },
  assignBtn: { backgroundColor: SUN_SOFT, borderColor: SUN },
  viewLink: { backgroundColor: CREAM, borderColor: "#14263E14" },
  footerButtonText: { flexShrink: 1, textAlign: "center", fontFamily: "ManropeExtraBold", fontSize: 12, color: NAVY },
  loadMoreBtn: {
    minHeight: 44,
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  loadMoreText: {
    fontFamily: "ManropeExtraBold",
    fontSize: 13,
    color: NAVY,
  },
});
