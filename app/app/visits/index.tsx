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
import { BrandLockup } from "../../components/BrandLockup";
import NotificationBell from "../../components/NotificationBell";
import { useL } from "../../src/i18n/localize";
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

type FilterKey = "all" | "active" | "completed" | "closed";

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

export default function SiteVisitsListScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { tx } = useL();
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
      if (filter === "active") {
        return ["requested", "confirmed", "rescheduled", "checked_in"].includes(
          v.status
        );
      }
      if (filter === "completed") return v.status === "completed";
      if (filter === "closed") return ["cancelled", "no_show"].includes(v.status);
      return true;
    });
  }, [items, filter]);

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <View style={styles.topRow}>
          <TouchableOpacity
            accessibilityRole="button"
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
        <Text style={styles.headerTitle}>
          {tx("Property Site Visits", "प्रॉपर्टी साइट विज़िट")}
        </Text>
        <Text style={styles.headerSub}>
          {tx(
            `Schedule & verify physical property locations (${IST_DEFAULT_HOURS})`,
            `भौतिक प्रॉपर्टी लोकेशन सत्यापन (${IST_DEFAULT_HOURS})`
          )}
        </Text>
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
                    "Only KYC-verified users are allowed to schedule property visits.",
                    "केवल KYC-सत्यापित यूज़र ही प्रॉपर्टी विज़िट शेड्यूल कर सकते हैं।"
                  )}
                </Text>
              </View>
              <MaterialIcons name="chevron-right" size={22} color={NAVY} />
            </TouchableOpacity>
          )}

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}
          >
            {(
              [
                ["all", tx("All", "सभी")],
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
          </ScrollView>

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
                {user?.role === "user"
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
              return (
                <TouchableOpacity
                  key={visit._id}
                  style={styles.visitCard}
                  onPress={() => router.push(`/visits/${visit._id}` as any)}
                >
                  <View style={styles.cardTop}>
                    <View style={[styles.badge, { backgroundColor: pill.bg }]}>
                      <Text style={[styles.badgeText, { color: pill.fg }]}>
                        {localizeVisitStatus(visit.status, tx)}
                      </Text>
                    </View>
                    {Boolean(visit.checkInCode) &&
                      ["confirmed", "checked_in"].includes(visit.status) && (
                        <View style={styles.codePill}>
                          <Text style={styles.codeText}>
                            {tx("Code", "कोड")}: {visit.checkInCode}
                          </Text>
                        </View>
                      )}
                  </View>

                  <Text style={styles.propTitle} numberOfLines={2}>
                    {prop?.title || tx("Property Site Visit", "प्रॉपर्टी साइट विज़िट")}
                  </Text>
                  <Text style={styles.propLoc} numberOfLines={1}>
                    {prop?.location?.district
                      ? `${prop.location.district}, ${prop.location.state || ""}`
                      : tx("Verified Listing", "सत्यापित प्रॉपर्टी")}
                  </Text>

                  <View style={styles.metaRow}>
                    <MaterialIcons name="calendar-today" size={15} color={NAVY} />
                    <Text style={styles.metaText}>{visit.scheduledDate}</Text>
                    <MaterialIcons name="schedule" size={15} color={NAVY} />
                    <Text style={styles.metaText}>{visit.slotLabel}</Text>
                  </View>

                  <View style={styles.cardFooter}>
                    <Text style={styles.partyText}>
                      {user?.role === "advisor" ||
                      user?.role === "verifier" ||
                      user?.role === "admin"
                        ? `${tx("Buyer", "खरीदार")}: ${visit.buyerId?.name || tx("Verified Buyer", "सत्यापित खरीदार")}`
                        : `${tx("Advisor", "एडवाइज़र")}: ${visit.staffId?.name || tx("Assigned Team", "नियुक्त टीम")}`}
                    </Text>
                    <View style={styles.viewLink}>
                      <Text style={styles.viewLinkText}>
                        {tx("Manage", "विवरण देखें")}
                      </Text>
                      <MaterialIcons name="chevron-right" size={18} color={NAVY} />
                    </View>
                  </View>
                </TouchableOpacity>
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
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: CREAM },
  header: {
    backgroundColor: NAVY,
    paddingHorizontal: 18,
    paddingBottom: 18,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    gap: 8,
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
  headerTitle: {
    fontFamily: "FrauncesBold",
    fontSize: 23,
    color: "#FFFFFF",
    marginTop: 4,
  },
  headerSub: {
    fontFamily: "Manrope",
    fontSize: 12.5,
    color: "rgba(255,255,255,0.8)",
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
  filterRow: { gap: 8, paddingVertical: 2 },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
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
    color: "#FFFFFF",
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
    gap: 8,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.08)",
  },
  cardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgeText: {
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
    fontSize: 16,
    color: NAVY,
  },
  propLoc: {
    fontFamily: "Manrope",
    fontSize: 12.5,
    color: MUTED,
  },
  metaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
    backgroundColor: CREAM,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  metaText: {
    fontFamily: "ManropeBold",
    fontSize: 12.5,
    color: NAVY,
    marginRight: 6,
  },
  cardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 4,
  },
  partyText: {
    fontFamily: "Manrope",
    fontSize: 12.5,
    color: MUTED,
  },
  viewLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  viewLinkText: {
    fontFamily: "ManropeExtraBold",
    fontSize: 13,
    color: NAVY,
  },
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
