import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useFocusEffect, useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { MaterialIcons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AccountHeaderBackdrop, accountHeaderStyle } from "../components/AccountHeaderBackdrop";
import AccountArtworkFooter from "../components/AccountArtworkFooter";
import { BrandLockup } from "../components/BrandLockup";
import { FeedbackBanner } from "../components/FeedbackBanner";
import { WorkflowScreen } from "../components/WorkflowUI";
import { useAuthStore } from "../src/store/authStore";
import { useLanguageStore } from "../src/store/languageStore";
import {
  userService,
  type StaffUserDetailResponse,
  type StaffUserSummary,
} from "../src/services/userService";
import {
  formatAppDate,
  localizeDealStatus,
  localizePropertyStatus,
  localizePropertyType,
  localizeRole,
  useL,
  type Language,
} from "../src/i18n/localize";
import { dashboardRoutes } from "../src/utils/accountRoutes";

const navy = "#14263E";
const muted = "#536174";
const sun = "#FCC61C";
const sunSoft = "#FFF1C0";
const creamSurface = "#F5F2E9";
const border = "#DEDCD5";

function initialsFor(name?: string): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "U";
  return parts.slice(0, 2).map((part) => part[0].toUpperCase()).join("");
}

function identityBadgeFor(usr: StaffUserSummary, language: Language) {
  const hi = language === "hi";
  if (usr.isVerifiedIdentity) return { label: hi ? "सत्यापित" : "Verified", bg: "#E1F2E7", text: "#245A3B" };
  if (usr.kycStatus === "correction_required") return { label: hi ? "सुधार ज़रूरी" : "Corrections", bg: "#FCEBD9", text: "#8C4518" };
  if (usr.kycStatus === "rejected") return { label: hi ? "अस्वीकृत" : "Rejected", bg: "#FBE7EA", text: "#882A40" };
  if (usr.kycStatus === "pending") return { label: hi ? "KYC लंबित" : "Pending KYC", bg: sunSoft, text: "#705213" };
  return { label: hi ? "असत्यापित" : "Unverified", bg: creamSurface, text: muted };
}

export default function StaffUsersScreen() {
  const { language, tx } = useL();
  const router = useRouter();
  const params = useLocalSearchParams<{ userId?: string }>();
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { user, authState } = useAuthStore();
  const isAdmin =
    authState === "AUTHENTICATED" &&
    Boolean(user?.id) &&
    user?.role === "admin";

  const [roleScope, setRoleScope] = useState<"user" | "all">("user");
  const [search, setSearch] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [users, setUsers] = useState<StaffUserSummary[]>([]);
  const [nextCursor, setNextCursor] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [moreBusy, setMoreBusy] = useState(false);
  const [error, setError] = useState("");

  const [selectedUserId, setSelectedUserId] = useState<string | null>(
    typeof params.userId === "string" ? params.userId : null
  );
  const [detailsById, setDetailsById] = useState<Record<string, StaffUserDetailResponse>>({});
  const [detailErrors, setDetailErrors] = useState<Record<string, string>>({});

  const fetchUserDetails = useCallback((id: string, signal?: AbortSignal) => {
    return userService
      .getStaffUserDetails(id, signal)
      .then((data) => {
        if (signal?.aborted) return;
        setDetailsById((prev) => ({ ...prev, [id]: data }));
        setDetailErrors((prev) => {
          if (!prev[id]) return prev;
          const next = { ...prev };
          delete next[id];
          return next;
        });
      })
      .catch((err: any) => {
        if (signal?.aborted) return;
        const hi = useLanguageStore.getState().language === "hi";
        const msg =
          err?.response?.data?.message ||
          (hi ? "यूज़र विवरण लोड नहीं हो सके।" : "Could not load user details.");
        setDetailErrors((prev) => ({ ...prev, [id]: msg }));
      });
  }, []);

  useEffect(() => {
    const paramId = typeof params.userId === "string" ? params.userId : "";
    if (!isAdmin || !paramId) return;
    const controller = new AbortController();
    void fetchUserDetails(paramId, controller.signal).then(() => {
      if (!controller.signal.aborted) {
        setSelectedUserId(paramId);
      }
    });
    return () => controller.abort();
  }, [isAdmin, params.userId, fetchUserDetails]);

  const reloadDirectory = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      setError("");
      return userService
        .listStaffUsersDirectory(search.trim() || undefined, undefined, roleScope, signal)
        .then((rows) => {
          if (signal?.aborted) return;
          setUsers(rows);
          setNextCursor(rows.nextCursor);
        })
        .catch((cause: any) => {
          if (!signal?.aborted) {
            const hi = useLanguageStore.getState().language === "hi";
            setError(
              cause?.response?.data?.message ||
                (hi ? "यूज़र सूची लोड नहीं हो सकी।" : "Could not load user directory.")
            );
          }
        })
        .finally(() => {
          if (!signal?.aborted) setLoading(false);
        });
    },
    [search, roleScope]
  );

  useFocusEffect(
    useCallback(() => {
      if (!isAdmin) return;
      const controller = new AbortController();
      const timer = setTimeout(() => {
        void reloadDirectory(controller.signal);
      }, search.trim() ? 250 : 0);
      return () => {
        clearTimeout(timer);
        controller.abort();
      };
    }, [isAdmin, search, reloadDirectory])
  );

  const loadMore = async () => {
    if (!nextCursor || moreBusy) return;
    setMoreBusy(true);
    try {
      const rows = await userService.listStaffUsersDirectory(search.trim() || undefined, nextCursor, roleScope);
      setUsers((old) => {
        const seen = new Set(old.map((u) => u._id));
        return [...old, ...rows.filter((u) => !seen.has(u._id))];
      });
      setNextCursor(rows.nextCursor);
    } catch {
      const hi = useLanguageStore.getState().language === "hi";
      setError(hi ? "और यूज़र लोड नहीं हो सके।" : "Could not load more users.");
    } finally {
      setMoreBusy(false);
    }
  };

  const toggleExpand = (usr: StaffUserSummary) => {
    if (selectedUserId === usr._id) {
      setSelectedUserId(null);
      return;
    }
    setSelectedUserId(usr._id);
    if (!detailsById[usr._id]) {
      setDetailErrors((prev) => {
        if (!prev[usr._id]) return prev;
        const next = { ...prev };
        delete next[usr._id];
        return next;
      });
      void fetchUserDetails(usr._id);
    }
  };

  if (!isAdmin) {
    return (
      <WorkflowScreen title={tx("User profiles & contacts", "यूज़र प्रोफ़ाइल और संपर्क")} backgroundColor={creamSurface}>
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{tx("Admin access required", "एडमिन अनुमति आवश्यक है")}</Text>
          <Text style={styles.helperText}>
            {tx(
              "Only administrators can view user profiles and contact details.",
              "केवल एडमिन ही यूज़र प्रोफ़ाइल और संपर्क विवरण देख सकते हैं।"
            )}
          </Text>
          <Pressable accessibilityRole="button" style={styles.primaryButton} onPress={() => router.replace((user?.role ? dashboardRoutes[user.role] : "/login") as any)}>
            <Text style={styles.primaryButtonText}>{user ? tx("Back to dashboard", "डैशबोर्ड पर लौटें") : tx("Go to sign in", "साइन इन पर जाएं")}</Text>
          </Pressable>
        </View>
      </WorkflowScreen>
    );
  }

  const header = (
    <View style={[styles.header, { paddingTop: insets.top + 14 }]}>
      {focused && <StatusBar style="light" />}
      <AccountHeaderBackdrop top={insets.top + 4} />
      <View style={styles.headerInner}>
        <View style={styles.toolbar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tx("Back to dashboard", "डैशबोर्ड पर लौटें")}
            style={styles.headerButton}
            onPress={() =>
              router.canGoBack()
                ? router.back()
                : router.replace((user?.role ? dashboardRoutes[user.role] : "/home") as any)
            }
          >
            <MaterialIcons name="arrow-back" size={22} color="#fff" />
          </Pressable>
          <BrandLockup style={styles.brand} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tx("Refresh users", "यूज़र सूची रीफ्रेश करें")}
            disabled={loading}
            style={styles.headerButton}
            onPress={() => {
              void reloadDirectory();
            }}
          >
            {loading ? <ActivityIndicator color={sun} /> : <MaterialIcons name="refresh" size={22} color="#fff" />}
          </Pressable>
        </View>
        <View style={accountHeaderStyle.titleGroup}>
          <Text accessibilityRole="header" style={[styles.headerTitle, accountHeaderStyle.heading]}>
            {tx("User profiles & contacts", "यूज़र प्रोफ़ाइल और संपर्क")}
          </Text>
          <Text style={styles.headerHint}>
            {tx(
              "Look up any user, check contact numbers/emails, and review KYC or deal activity.",
              "किसी भी यूज़र को खोजें, मोबाइल/ईमेल संपर्क देखें और KYC या डील जानकारी जांचें।"
            )}
          </Text>
        </View>
      </View>
    </View>
  );

  return (
    <View style={styles.screen}>
      <WorkflowScreen
        title={tx("User profiles & contacts", "यूज़र प्रोफ़ाइल और संपर्क")}
        header={header}
        contentStyle={styles.content}
        backgroundColor={creamSurface}
      >
        {!!error && (
          <FeedbackBanner variant="error" title={tx("Notice", "ध्यान दें")} message={error} onDismiss={() => setError("")} />
        )}

        <View style={[styles.searchBox, searchFocused && styles.searchBoxFocused]}>
          <MaterialIcons name="search" size={20} color={searchFocused ? navy : muted} />
          <TextInput
            accessibilityLabel={tx("Search by name, mobile, or email", "नाम, मोबाइल या ईमेल से खोजें")}
            placeholder={tx("Search by name, mobile, or email", "नाम, मोबाइल या ईमेल से खोजें")}
            placeholderTextColor={muted}
            style={styles.searchInput}
            value={search}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
            onChangeText={setSearch}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {!!search && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tx("Clear search", "खोज साफ़ करें")}
              onPress={() => setSearch("")}
              style={styles.clearSearch}
            >
              <MaterialIcons name="close" size={18} color={navy} />
            </Pressable>
          )}
        </View>

        <View style={styles.scopeRow}>
          {([
            { id: "user", label: tx("Buyers & sellers", "खरीदार और विक्रेता") },
            { id: "all", label: tx("All accounts", "सभी खाते") },
          ] as const).map((tab) => {
            const active = roleScope === tab.id;
            return (
              <Pressable
                key={tab.id}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setRoleScope(tab.id)}
                style={[styles.scopeTab, active && styles.scopeTabActive]}
              >
                <Text style={[styles.scopeTabText, active && styles.scopeTabTextActive]}>{tab.label}</Text>
              </Pressable>
            );
          })}
          <View style={styles.countPill}>
            <Text style={styles.countPillText}>
              {loading && !users.length ? "…" : `${users.length}${nextCursor ? "+" : ""}`}
            </Text>
          </View>
        </View>

        {loading && !users.length ? (
          <View style={styles.loadingCard}>
            <ActivityIndicator color={navy} />
            <Text style={styles.helperText}>{tx("Loading users…", "यूज़र लोड हो रहे हैं…")}</Text>
          </View>
        ) : users.length === 0 ? (
          <View style={styles.emptyCard}>
            <MaterialIcons name="people-outline" size={32} color={navy} />
            <Text style={styles.emptyTitle}>
              {search.trim()
                ? tx("No matching users", "कोई मिलता यूज़र नहीं मिला")
                : tx("No users found", "कोई यूज़र नहीं मिला")}
            </Text>
          </View>
        ) : (
          users.map((usr) => {
            const expanded = selectedUserId === usr._id;
            const kycBadge = identityBadgeFor(usr, language);
            const details = detailsById[usr._id];
            const mobile = usr.mobile?.trim() || "";
            const email = usr.email?.trim() || "";

            return (
              <View key={usr._id} style={[styles.userCard, expanded && styles.userCardExpanded]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded }}
                  style={({ pressed }) => [styles.userHeader, pressed && styles.pressed]}
                  onPress={() => toggleExpand(usr)}
                >
                  <View style={styles.userHeaderTop}>
                    <View style={styles.userIdentity}>
                      <View style={styles.avatar}>
                        <Text style={styles.avatarText}>{initialsFor(usr.name)}</Text>
                      </View>
                      <View style={styles.userNameWrap}>
                        <Text style={styles.userName}>{usr.name}</Text>
                        <Text style={styles.userJoined}>
                          {localizeRole(usr.role, language)}
                          {usr.createdAt ? ` · ${tx("Joined", "जुड़े")} ${formatAppDate(usr.createdAt, language)}` : ""}
                        </Text>
                      </View>
                    </View>
                    <View style={[styles.kycPill, { backgroundColor: kycBadge.bg }]}>
                      <Text style={[styles.kycPillText, { color: kycBadge.text }]}>{kycBadge.label}</Text>
                    </View>
                  </View>

                  <View style={styles.contactStrip}>
                    {!!mobile && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={tx(`Call ${usr.name}`, `${usr.name} को कॉल करें`)}
                        style={styles.contactChip}
                        onPress={() => void Linking.openURL(`tel:${mobile}`).catch(() => {})}
                      >
                        <MaterialIcons name="call" size={14} color={navy} />
                        <Text selectable style={styles.contactChipText}>
                          {/^\d{10}$/.test(mobile) ? `+91 ${mobile}` : mobile}
                        </Text>
                      </Pressable>
                    )}
                    {!!email && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={tx(`Email ${usr.name}`, `${usr.name} को ईमेल करें`)}
                        style={styles.contactChip}
                        onPress={() => void Linking.openURL(`mailto:${email}`).catch(() => {})}
                      >
                        <MaterialIcons name="mail-outline" size={14} color={navy} />
                        <Text selectable style={styles.contactChipText}>{email}</Text>
                      </Pressable>
                    )}
                    <View style={styles.expandCircle}>
                      <MaterialIcons name={expanded ? "expand-less" : "expand-more"} size={20} color={navy} />
                    </View>
                  </View>
                </Pressable>

                {expanded && (
                  <View style={styles.expandedPanel}>
                    {!details && !detailErrors[usr._id] ? (
                      <ActivityIndicator color={navy} />
                    ) : detailErrors[usr._id] ? (
                      <Text style={styles.helperText}>{detailErrors[usr._id]}</Text>
                    ) : details ? (
                      <>
                        {!!details.user.advisorCode && (
                          <Text selectable style={styles.helperText}>
                            {tx("Advisor ID:", "एडवाइज़र ID:")} {details.user.advisorCode}
                          </Text>
                        )}
                        <Text style={styles.subTitle}>
                          {tx("Properties", "प्रॉपर्टी")} ({details.properties.length})
                        </Text>
                        {details.properties.length === 0 ? (
                          <Text style={styles.helperText}>{tx("No visible listings.", "कोई लिस्टिंग नहीं है।")}</Text>
                        ) : (
                          details.properties.map((p) => (
                            <Pressable
                              key={p._id}
                              accessibilityRole="button"
                              style={styles.itemRow}
                              onPress={() => router.push({ pathname: "/verification/[id]", params: { id: p._id } })}
                            >
                              <View style={{ flex: 1 }}>
                                <Text style={styles.itemTitle} numberOfLines={1}>
                                  {p.title || localizePropertyType(p.type, language)}
                                </Text>
                                <Text style={styles.itemSub}>
                                  {localizePropertyStatus(p.status, language)} · ₹{Number(p.price || 0).toLocaleString("en-IN")}
                                </Text>
                              </View>
                              <MaterialIcons name="chevron-right" size={18} color={navy} />
                            </Pressable>
                          ))
                        )}

                        <Text style={styles.subTitle}>
                          {tx("Deals", "डील")} ({details.deals.length})
                        </Text>
                        {details.deals.length === 0 ? (
                          <Text style={styles.helperText}>{tx("No deals on record.", "कोई डील दर्ज नहीं है।")}</Text>
                        ) : (
                          details.deals.map((d) => {
                            const propTitle = typeof d.propertyId === "object" ? d.propertyId?.title : undefined;
                            return (
                              <Pressable
                                key={d._id}
                                accessibilityRole="button"
                                style={styles.itemRow}
                                onPress={() => router.push(`/deal/${d._id}` as any)}
                              >
                                <View style={{ flex: 1 }}>
                                  <Text style={styles.itemTitle} numberOfLines={1}>
                                    {propTitle || tx("Property deal", "प्रॉपर्टी डील")}
                                  </Text>
                                  <Text style={styles.itemSub}>
                                    {localizeDealStatus(d.status, language)} · ₹
                                    {Number(d.counterAmount || d.offerAmount || 0).toLocaleString("en-IN")}
                                  </Text>
                                </View>
                                <MaterialIcons name="chevron-right" size={18} color={navy} />
                              </Pressable>
                            );
                          })
                        )}
                      </>
                    ) : null}
                  </View>
                )}
              </View>
            );
          })
        )}

        {!!nextCursor && (
          <Pressable
            accessibilityRole="button"
            disabled={moreBusy}
            style={({ pressed }) => [styles.loadMoreBtn, pressed && styles.pressed]}
            onPress={() => void loadMore()}
          >
            {moreBusy ? (
              <ActivityIndicator color={navy} />
            ) : (
              <Text style={styles.loadMoreText}>{tx("Load more users", "और यूज़र देखें")}</Text>
            )}
          </Pressable>
        )}
      </WorkflowScreen>
      <View pointerEvents="none">
        <AccountArtworkFooter wavesOnly />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: creamSurface },
  header: { backgroundColor: navy, borderBottomLeftRadius: 30, borderBottomRightRadius: 30, overflow: "hidden" },
  headerInner: { width: "100%", maxWidth: 850, alignSelf: "center", paddingHorizontal: 20, paddingBottom: 16, gap: 12 },
  toolbar: { flexDirection: "row", alignItems: "center", gap: 10 },
  headerButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#244268", alignItems: "center", justifyContent: "center" },
  brand: { flex: 1 },
  headerTitle: { color: "#fff", fontFamily: "Fraunces" },
  headerHint: { color: "#E7EDF5", fontFamily: "Manrope", fontSize: 13, lineHeight: 19 },
  content: { maxWidth: 850, gap: 12 },
  card: { backgroundColor: "#fff", borderRadius: 18, padding: 18, borderWidth: 1, borderColor: border, gap: 10 },
  sectionTitle: { color: navy, fontFamily: "Fraunces", fontSize: 20 },
  helperText: { color: muted, fontFamily: "Manrope", fontSize: 13, lineHeight: 19 },
  primaryButton: { alignSelf: "flex-start", backgroundColor: sun, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20 },
  primaryButtonText: { color: navy, fontFamily: "ManropeExtraBold", fontSize: 13 },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#fff",
    borderRadius: 16,
    paddingHorizontal: 14,
    minHeight: 46,
    borderWidth: 1,
    borderColor: border,
  },
  searchBoxFocused: { borderColor: navy },
  searchInput: { flex: 1, fontFamily: "Manrope", fontSize: 14, color: navy, paddingVertical: 10 },
  clearSearch: { padding: 4 },
  scopeRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  scopeTab: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 18,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: border,
  },
  scopeTabActive: { backgroundColor: navy, borderColor: navy },
  scopeTabText: { fontFamily: "ManropeBold", fontSize: 12, color: navy },
  scopeTabTextActive: { color: "#fff" },
  countPill: { marginStart: "auto", backgroundColor: sunSoft, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  countPillText: { fontFamily: "ManropeExtraBold", fontSize: 12, color: navy },
  loadingCard: { alignItems: "center", padding: 24, gap: 8, backgroundColor: "#fff", borderRadius: 18, borderWidth: 1, borderColor: border },
  emptyCard: { alignItems: "center", padding: 28, gap: 8, backgroundColor: "#fff", borderRadius: 18, borderWidth: 1, borderColor: border },
  emptyTitle: { fontFamily: "ManropeExtraBold", fontSize: 16, color: navy },
  userCard: { backgroundColor: "#fff", borderRadius: 18, borderWidth: 1, borderColor: border, overflow: "hidden" },
  userCardExpanded: { borderColor: navy },
  userHeader: { padding: 14, gap: 10 },
  userHeaderTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  userIdentity: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 10 },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: sunSoft, alignItems: "center", justifyContent: "center" },
  avatarText: { fontFamily: "ManropeExtraBold", fontSize: 15, color: navy },
  userNameWrap: { flex: 1, minWidth: 0 },
  userName: { fontFamily: "ManropeExtraBold", fontSize: 15, color: navy },
  userJoined: { fontFamily: "Manrope", fontSize: 12, color: muted },
  kycPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  kycPillText: { fontFamily: "ManropeBold", fontSize: 11 },
  contactStrip: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  contactChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: "#FAF8F2",
    borderWidth: 1,
    borderColor: border,
  },
  contactChipText: { fontFamily: "ManropeBold", fontSize: 12, color: navy },
  expandCircle: { marginStart: "auto", width: 32, height: 32, borderRadius: 16, backgroundColor: creamSurface, alignItems: "center", justifyContent: "center" },
  expandedPanel: { padding: 14, paddingTop: 10, gap: 8, borderTopWidth: 1, borderTopColor: border, backgroundColor: "#FAF8F2" },
  subTitle: { fontFamily: "ManropeExtraBold", fontSize: 12, color: navy, textTransform: "uppercase", letterSpacing: 0.5, marginTop: 4 },
  itemRow: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, borderRadius: 12, backgroundColor: "#fff", borderWidth: 1, borderColor: border },
  itemTitle: { fontFamily: "ManropeBold", fontSize: 13, color: navy },
  itemSub: { fontFamily: "Manrope", fontSize: 12, color: muted },
  loadMoreBtn: { alignSelf: "center", backgroundColor: sunSoft, borderColor: sun, borderWidth: 1, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 20 },
  loadMoreText: { fontFamily: "ManropeBold", fontSize: 13, color: navy },
  pressed: { opacity: 0.8 },
});

