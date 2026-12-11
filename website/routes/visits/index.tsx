import { MaterialIcons } from "@/web/icons";
import { useFocusEffect, useRouter } from "@/web/navigation";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import AppHeader from "../../components/AppHeader";
import AssignVisitAdvisorModal from "../../components/AssignVisitAdvisorModal";
import WebFooter from "../../components/WebFooter";
import { FONT_BODY, FONT_DISPLAY } from "../../constants/typography";
import {
  IST_DEFAULT_HOURS,
  extractSiteVisitError,
  siteVisitService,
} from "../../src/services/siteVisitService";
import { useAuthStore } from "../../src/store/authStore";
import { useLanguageStore } from "../../src/store/languageStore";
import type { SiteVisit, SiteVisitStatus } from "../../src/types/siteVisit.types";

const NAVY = "#14263E";
const SUN = "#FCC61C";
const SUN_SOFT = "#FFF1C0";
const CREAM = "#F7F4EC";
const MUTED = "#536174";
const OK = "#0B8A3E";

type FilterKey = "all" | "requested" | "active" | "completed" | "closed";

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
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default function SiteVisitsListScreen() {
  const router = useRouter();
  const language = useLanguageStore((s) => s.language);
  const tx = useCallback(
    (en: string, hi: string) => (language === "hi" ? hi : en),
    [language]
  );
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

  const filtered = useMemo(() => {
    return items.filter((v) => {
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
      <AppHeader
        showBack
        fallbackRoute={
          user?.role === "admin"
            ? "/admin/dashboard"
            : user?.role === "verifier"
              ? "/verifier/dashboard"
              : user?.role === "advisor"
                ? "/advisor/dashboard"
                : "/profile"
        }
      />
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.container}>
          <View style={styles.heroCard}>
            <View style={{ flex: 1, gap: 6 }}>
              <View style={styles.eyebrowPill}>
                <MaterialIcons name="event-available" size={14} color={NAVY} />
                <Text style={styles.eyebrowText}>
                  {canAssignAdvisor
                    ? tx("VISITS QUEUE & ASSIGNMENT", "विज़िट कतार व असाइनमेंट")
                    : user?.role === "advisor"
                      ? tx("FIELD ADVISOR VISITS", "फील्ड एडवाइज़र विज़िट")
                      : tx("ON-SITE VERIFICATION", "ऑन-साइट सत्यापन")}
                </Text>
              </View>
              <Text accessibilityRole="header" style={styles.heroTitle}>
                {tx("Property site visits", "प्रॉपर्टी साइट विज़िट")}
              </Text>
              <Text style={styles.heroSub}>
                {canAssignAdvisor
                  ? tx(
                      "Review pending site visits and assign an available field advisor.",
                      "लंबित साइट विज़िट देखें और उपलब्ध एडवाइज़र असाइन करें।"
                    )
                  : user?.role === "advisor"
                    ? tx(
                        "Chat with buyers, verify their 4-digit meetup code, unlock property maps & complete inspections.",
                        "खरीदारों से चैट करें, 4-अंकीय कोड सत्यापित करें, प्रॉपर्टी मैप खोलें और विज़िट पूरी करें।"
                      )
                    : tx(
                        `Track your requested site visits, 4-digit meetup passcodes, and advisor updates (${IST_DEFAULT_HOURS}).`,
                        `अपनी बुक की गई साइट विज़िट, 4-अंकीय कोड और एडवाइज़र अपडेट देखें (${IST_DEFAULT_HOURS})।`
                      )}
              </Text>
            </View>
            {authenticated && (
              <TouchableOpacity
                style={styles.refreshBtn}
                disabled={refreshing || loading}
                onPress={() => void loadVisits("refresh")}
              >
                <MaterialIcons name="refresh" size={18} color={NAVY} />
                <Text style={styles.refreshBtnText}>
                  {refreshing ? tx("Refreshing...", "रीफ्रेश...") : tx("Refresh", "रीफ्रेश")}
                </Text>
              </TouchableOpacity>
            )}
          </View>

          {!authenticated ? (
            <View style={styles.centerCard}>
              <MaterialIcons name="lock-outline" size={32} color={NAVY} />
              <Text style={styles.emptyTitle}>
                {tx("Sign in to view your site visits", "साइट विज़िट देखने के लिए साइन इन करें")}
              </Text>
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={() =>
                  router.push({ pathname: "/login", params: { returnTo: "/visits" } } as any)
                }
              >
                <Text style={styles.primaryBtnText}>{tx("Go to sign in", "साइन इन करें")}</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              {user?.role === "user" && !user?.isVerifiedIdentity && (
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
                        "Only KYC-verified users are allowed to schedule physical property visits.",
                        "केवल KYC-सत्यापित यूज़र ही प्रॉपर्टी विज़िट शेड्यूल कर सकते हैं।"
                      )}
                    </Text>
                  </View>
                  <MaterialIcons name="chevron-right" size={22} color={NAVY} />
                </TouchableOpacity>
              )}

              <View style={styles.filterRow}>
                {(
                  [
                    ["all", tx("All", "सभी")],
                    [
                      "requested",
                      requestedCount > 0
                        ? `${tx("Pending", "लंबित")} (${requestedCount})`
                        : tx("Pending", "लंबित"),
                    ],
                    ["active", tx("Upcoming / Active", "आगामी / सक्रिय")],
                    ["completed", tx("Verified", "सत्यापित")],
                    ["closed", tx("Cancelled", "रद्द")],
                  ] as const
                ).map(([key, label]) => {
                  const active = filter === key;
                  return (
                    <TouchableOpacity
                      key={key}
                      style={[styles.filterChip, active && styles.filterChipActive]}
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
                  <MaterialIcons name="event-available" size={32} color={MUTED} />
                  <Text style={styles.emptyTitle}>
                    {tx("No site visits found", "कोई साइट विज़िट नहीं मिली")}
                  </Text>
                  <Text style={styles.emptySub}>
                    {user?.role === "user"
                      ? tx(
                          "Open any verified listing and click Book Property Site Visit to schedule an on-site visit.",
                          "किसी भी सत्यापित प्रॉपर्टी पर जाएं और 'प्रॉपर्टी साइट विज़िट बुक करें' पर क्लिक करें।"
                        )
                      : tx(
                          "Requested and assigned property site visits will appear here.",
                          "अनुरोधित और असाइन की गई साइट विज़िट यहाँ दिखेंगी।"
                        )}
                  </Text>
                  <TouchableOpacity
                    style={styles.primaryBtn}
                    onPress={() => router.push("/search")}
                  >
                    <Text style={styles.primaryBtnText}>
                      {tx("Explore Properties", "प्रॉपर्टी देखें")}
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={styles.cardsGrid}>
                  {filtered.map((visit) => {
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

                    return (
                      <View key={visit._id} style={styles.visitCard}>
                        <View style={styles.rowBetween}>
                          <View style={[styles.statusPill, { backgroundColor: pill.bg }]}>
                            <Text style={[styles.statusText, { color: pill.fg }]}>
                              {localizeVisitStatus(visit.status, tx)}
                            </Text>
                          </View>
                          {Boolean(visit.checkInCode) &&
                            user?.id &&
                            visit.buyerId?._id === user.id && (
                              <View style={styles.codePill}>
                                <Text style={styles.codeLabel}>{tx("CODE", "कोड")}</Text>
                                <Text style={styles.codeDigits}>{visit.checkInCode}</Text>
                              </View>
                            )}
                        </View>

                        <TouchableOpacity
                          style={{ gap: 6 }}
                          onPress={() => router.push(`/visits/${visit._id}` as any)}
                        >
                          <Text style={styles.visitTitle} numberOfLines={2}>
                            {prop?.title || tx("Verified Property", "सत्यापित प्रॉपर्टी")}
                          </Text>
                          {Boolean(prop?.location?.district) && (
                            <Text style={styles.locText}>
                              {prop?.location?.district}
                              {prop?.location?.state ? `, ${prop.location.state}` : ""}
                            </Text>
                          )}
                          <View style={styles.scheduleRow}>
                            <MaterialIcons name="event" size={16} color={NAVY} />
                            <Text style={styles.scheduleText}>
                              {formatVisitDate(visit.scheduledDate)}
                            </Text>
                            <Text style={styles.dot}>·</Text>
                            <Text style={styles.scheduleText}>{visit.slotLabel}</Text>
                          </View>
                        </TouchableOpacity>

                        <View style={styles.footerRow}>
                          <View style={{ flex: 1, gap: 2 }}>
                            <Text style={styles.metaText} numberOfLines={1}>
                              {tx("Advisor", "एडवाइज़र")}: {advisorSummary}
                            </Text>
                            {canAssignAdvisor && Boolean(visit.buyerId?.name) && (
                              <Text style={styles.metaText} numberOfLines={1}>
                                {tx("Buyer", "खरीदार")}: {visit.buyerId?.name}
                              </Text>
                            )}
                          </View>
                          <View style={styles.cardActions}>
                            {assignable && (
                              <TouchableOpacity
                                style={styles.assignBtn}
                                onPress={() => setAssignTarget(visit)}
                              >
                                <MaterialIcons name="person-add-alt-1" size={16} color={NAVY} />
                                <Text style={styles.assignBtnText}>
                                  {visit.staffId?.name
                                    ? tx("Change Advisor", "एडवाइज़र बदलें")
                                    : tx("Assign Advisor", "एडवाइज़र असाइन करें")}
                                </Text>
                              </TouchableOpacity>
                            )}
                            <TouchableOpacity
                              style={styles.manageBtn}
                              onPress={() => router.push(`/visits/${visit._id}` as any)}
                            >
                              <Text style={styles.manageBtnText}>
                                {tx("Open Pass", "पास खोलें")}
                              </Text>
                              <MaterialIcons name="chevron-right" size={18} color={NAVY} />
                            </TouchableOpacity>
                          </View>
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}

              {Boolean(nextCursor) && (
                <TouchableOpacity
                  style={styles.loadMoreBtn}
                  disabled={loadingMore}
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
            </>
          )}
        </View>
        <WebFooter />
      </ScrollView>

      <AssignVisitAdvisorModal
        visit={assignTarget}
        visible={Boolean(assignTarget)}
        onClose={() => setAssignTarget(null)}
        onAssigned={(updated) => {
          setItems((prev) =>
            prev.map((row) => (row._id === updated._id ? updated : row))
          );
          setAssignTarget(null);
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
    maxWidth: 1080,
    alignSelf: "center",
    paddingHorizontal: 18,
    paddingVertical: 22,
    gap: 16,
  },
  heroCard: {
    backgroundColor: NAVY,
    borderRadius: 22,
    padding: 22,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 16,
  },
  eyebrowPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    backgroundColor: SUN,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  eyebrowText: {
    fontFamily: FONT_BODY,
    fontWeight: "800",
    fontSize: 10.5,
    letterSpacing: 0.7,
    color: NAVY,
  },
  heroTitle: {
    fontFamily: FONT_DISPLAY,
    fontWeight: "700",
    fontSize: 28,
    lineHeight: 34,
    color: "#FFFFFF",
  },
  heroSub: {
    fontFamily: FONT_BODY,
    fontSize: 14,
    lineHeight: 20,
    color: "#E2E8F0",
    maxWidth: 680,
  },
  refreshBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: SUN,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
  },
  refreshBtnText: {
    fontFamily: FONT_BODY,
    fontWeight: "800",
    fontSize: 13,
    color: NAVY,
  },
  kycCallout: {
    backgroundColor: SUN_SOFT,
    borderRadius: 16,
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderColor: SUN,
  },
  kycTitle: {
    fontFamily: FONT_BODY,
    fontWeight: "800",
    fontSize: 14,
    color: NAVY,
  },
  kycSub: {
    fontFamily: FONT_BODY,
    fontSize: 12.5,
    color: MUTED,
  },
  filterRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  filterChip: {
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.12)",
  },
  filterChipActive: {
    backgroundColor: NAVY,
    borderColor: NAVY,
  },
  filterText: {
    fontFamily: FONT_BODY,
    fontWeight: "700",
    fontSize: 13,
    color: NAVY,
  },
  filterTextActive: {
    color: "#FFFFFF",
  },
  cardsGrid: {
    gap: 12,
  },
  visitCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 18,
    gap: 10,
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
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  statusText: {
    fontFamily: FONT_BODY,
    fontWeight: "800",
    fontSize: 11.5,
  },
  codePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: NAVY,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  codeLabel: {
    fontFamily: FONT_BODY,
    fontWeight: "700",
    fontSize: 10,
    color: "#CBD5E1",
  },
  codeDigits: {
    fontFamily: FONT_BODY,
    fontWeight: "800",
    fontSize: 13,
    color: SUN,
    letterSpacing: 1.5,
  },
  visitTitle: {
    fontFamily: FONT_DISPLAY,
    fontWeight: "700",
    fontSize: 18,
    lineHeight: 24,
    color: NAVY,
  },
  locText: {
    fontFamily: FONT_BODY,
    fontSize: 13,
    color: MUTED,
  },
  scheduleRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
    backgroundColor: CREAM,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    alignSelf: "flex-start",
  },
  scheduleText: {
    fontFamily: FONT_BODY,
    fontWeight: "700",
    fontSize: 13,
    color: NAVY,
  },
  dot: {
    color: MUTED,
    fontWeight: "800",
  },
  footerRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "rgba(20, 38, 62, 0.08)",
  },
  metaText: {
    fontFamily: FONT_BODY,
    fontWeight: "600",
    fontSize: 13,
    color: MUTED,
  },
  cardActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
  },
  assignBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: SUN_SOFT,
    borderColor: SUN,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  assignBtnText: {
    fontFamily: FONT_BODY,
    fontWeight: "800",
    fontSize: 12.5,
    color: NAVY,
  },
  manageBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: CREAM,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.12)",
  },
  manageBtnText: {
    fontFamily: FONT_BODY,
    fontWeight: "800",
    fontSize: 12.5,
    color: NAVY,
  },
  loaderBox: {
    paddingVertical: 48,
    alignItems: "center",
  },
  centerCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 28,
    alignItems: "center",
    gap: 12,
  },
  emptyCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 28,
    alignItems: "center",
    gap: 10,
  },
  emptyTitle: {
    fontFamily: FONT_DISPLAY,
    fontWeight: "700",
    fontSize: 18,
    color: NAVY,
    textAlign: "center",
  },
  emptySub: {
    fontFamily: FONT_BODY,
    fontSize: 13.5,
    lineHeight: 20,
    color: MUTED,
    textAlign: "center",
    maxWidth: 460,
  },
  primaryBtn: {
    backgroundColor: SUN,
    borderRadius: 999,
    paddingHorizontal: 20,
    paddingVertical: 11,
    marginTop: 4,
  },
  primaryBtnText: {
    fontFamily: FONT_BODY,
    fontWeight: "800",
    fontSize: 14,
    color: NAVY,
  },
  errorBanner: {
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
  loadMoreBtn: {
    backgroundColor: "#FFFFFF",
    borderRadius: 999,
    paddingVertical: 12,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.12)",
  },
  loadMoreText: {
    fontFamily: FONT_BODY,
    fontWeight: "800",
    fontSize: 13.5,
    color: NAVY,
  },
});
