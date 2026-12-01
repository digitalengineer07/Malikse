import { MaterialIcons } from "@/web/icons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "@/web/navigation";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import AppHeader from "../components/AppHeader";
import WebFooter from "../components/WebFooter";
import { FONT_BODY, FONT_DISPLAY, FONT_NUMERIC } from "../constants/typography";
import {
  userService,
  type StaffUserDetailResponse,
  type StaffUserSummary,
} from "../src/services/userService";
import { useAuthStore } from "../src/store/authStore";
import { dashboardRoutes } from "../src/utils/accountRoutes";

const navy = "#14263E";
const muted = "#536174";
const sun = "#FCC61C";
const sunSoft = "#FFF1C0";
const creamSurface = "#F7F4EC";
const border = "#DEDCD5";

function initialsFor(name?: string): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "U";
  return parts.slice(0, 2).map((part) => part[0].toUpperCase()).join("");
}

function formatDate(dateString?: string): string {
  if (!dateString) return "";
  try {
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  } catch {
    return "";
  }
}

function roleLabel(role?: string): string {
  switch (role) {
    case "advisor":
      return "Advisor";
    case "verifier":
      return "Verifier";
    case "admin":
      return "Admin";
    default:
      return "User";
  }
}

function identityBadgeFor(usr: StaffUserSummary) {
  if (usr.isVerifiedIdentity) return { label: "Verified", bg: "#E1F2E7", text: "#245A3B" };
  if (usr.kycStatus === "correction_required") return { label: "Corrections", bg: "#FCEBD9", text: "#8C4518" };
  if (usr.kycStatus === "rejected") return { label: "Rejected", bg: "#FBE7EA", text: "#882A40" };
  if (usr.kycStatus === "pending" || usr.kycStatus === "submitted") {
    return { label: "Pending KYC", bg: sunSoft, text: "#705213" };
  }
  return { label: "Unverified", bg: "#F1EFE8", text: muted };
}

export default function StaffUsersPage() {
  const router = useRouter();
  const params = useLocalSearchParams<{ userId?: string }>();
  const { user, authState } = useAuthStore();
  const isStaff =
    authState === "AUTHENTICATED" &&
    Boolean(user?.id) &&
    ["advisor", "verifier", "admin"].includes(user?.role || "");

  const [roleScope, setRoleScope] = useState<"user" | "all">("user");
  const [search, setSearch] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [users, setUsers] = useState<StaffUserSummary[]>([]);
  const [nextCursor, setNextCursor] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [moreBusy, setMoreBusy] = useState(false);
  const [error, setError] = useState("");

  const [selectedUserId, setSelectedUserId] = useState<string | null>(
    typeof params.userId === "string" && params.userId ? params.userId : null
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
        setDetailErrors((prev) => ({
          ...prev,
          [id]: err?.response?.data?.message || "Could not load user details.",
        }));
      });
  }, []);

  useEffect(() => {
    const paramId = typeof params.userId === "string" ? params.userId : "";
    if (!isStaff || !paramId) return;
    const controller = new AbortController();
    void fetchUserDetails(paramId, controller.signal).then(() => {
      if (!controller.signal.aborted) {
        setSelectedUserId(paramId);
      }
    });
    return () => controller.abort();
  }, [isStaff, params.userId, fetchUserDetails]);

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
            setError(cause?.response?.data?.message || "Could not load user directory.");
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
      if (!isStaff) return;
      const controller = new AbortController();
      const timer = setTimeout(() => {
        void reloadDirectory(controller.signal);
      }, search.trim() ? 250 : 0);
      return () => {
        clearTimeout(timer);
        controller.abort();
      };
    }, [isStaff, search, reloadDirectory])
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
      setError("Could not load more users.");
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

  if (!isStaff) {
    return (
      <View style={styles.screen}>
        <AppHeader showBack={false} showNavLinks={true} showPostPropertyBtn={false} />
        <ScrollView style={styles.scrollView} contentContainerStyle={styles.scrollContent}>
          <View style={styles.authCard}>
            <MaterialIcons name="lock-outline" size={30} color={navy} />
            <Text style={styles.authTitle}>Staff sign-in required</Text>
            <Text style={styles.helperText}>
              Sign in with an Advisor, Verifier, or Admin account to view user profiles and contact details.
            </Text>
            <TouchableOpacity style={styles.primaryBtn} onPress={() => router.replace("/login")}>
              <Text style={styles.primaryBtnText}>Go to sign in</Text>
            </TouchableOpacity>
          </View>
          <WebFooter />
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <AppHeader showBack={false} showNavLinks={true} showPostPropertyBtn={true} />
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.container}>
          <View style={styles.topNav}>
            <TouchableOpacity
              accessibilityRole="button"
              style={styles.navBtn}
              onPress={() =>
                router.canGoBack()
                  ? router.back()
                  : router.replace((user?.role ? dashboardRoutes[user.role] : "/home") as any)
              }
            >
              <MaterialIcons name="arrow-back" size={18} color="#0A45B5" />
              <Text style={styles.navBtnText}>Back to dashboard</Text>
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              style={styles.navBtn}
              disabled={loading}
              onPress={() => void reloadDirectory()}
            >
              {loading ? <ActivityIndicator size="small" color="#0A45B5" /> : <MaterialIcons name="refresh" size={18} color="#0A45B5" />}
              <Text style={styles.navBtnText}>Refresh</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.heroCard}>
            <View style={styles.heroTopRow}>
              <Text accessibilityRole="header" style={styles.heroTitle}>
                User profiles &amp; contacts
              </Text>
              <View style={styles.countPill}>
                <Text style={styles.countPillText}>
                  {loading && !users.length ? "…" : `${users.length}${nextCursor ? "+" : ""} listed`}
                </Text>
              </View>
            </View>
            <Text style={styles.heroSubtitle}>
              Look up any buyer or seller, call or email directly, and inspect KYC status, properties, and deals.
            </Text>
          </View>

          {Boolean(error) && (
            <View style={styles.alertError}>
              <MaterialIcons name="error-outline" size={18} color="#991B1B" />
              <Text accessibilityRole="alert" style={styles.alertErrorText}>
                {error}
              </Text>
              <Pressable accessibilityRole="button" onPress={() => setError("")}>
                <MaterialIcons name="close" size={18} color="#991B1B" />
              </Pressable>
            </View>
          )}

          <View style={[styles.searchBox, searchFocused && styles.searchBoxFocused]}>
            <MaterialIcons name="search" size={20} color={searchFocused ? navy : muted} />
            <TextInput
              accessibilityLabel="Search by name, mobile, or email"
              placeholder="Search by name, mobile number, email, or ID..."
              placeholderTextColor={muted}
              style={styles.searchInput}
              value={search}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setSearchFocused(false)}
              onChangeText={setSearch}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {Boolean(search) && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear search"
                onPress={() => setSearch("")}
                style={styles.clearSearch}
              >
                <MaterialIcons name="close" size={18} color={navy} />
              </Pressable>
            )}
          </View>

          <View style={styles.scopeRow}>
            {([
              { id: "user", label: "Buyers & sellers" },
              { id: "all", label: "All accounts" },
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
          </View>

          {loading && !users.length ? (
            <View style={styles.loadingCard}>
              <ActivityIndicator color={navy} />
              <Text style={styles.helperText}>Loading users…</Text>
            </View>
          ) : users.length === 0 ? (
            <View style={styles.emptyCard}>
              <MaterialIcons name="people-outline" size={34} color={navy} />
              <Text style={styles.emptyTitle}>
                {search.trim() ? "No matching users found" : "No users found"}
              </Text>
              <Text style={styles.helperText}>
                {search.trim() ? "Try another name, phone digit prefix, or email." : "Registered accounts will appear here."}
              </Text>
            </View>
          ) : (
            users.map((usr) => {
              const expanded = selectedUserId === usr._id;
              const kycBadge = identityBadgeFor(usr);
              const details = detailsById[usr._id];
              const mobile = usr.mobile?.trim() || "";
              const email = usr.email?.trim() || "";
              const joined = formatDate(usr.createdAt);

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
                            {roleLabel(usr.role)}
                            {joined ? ` · Joined ${joined}` : ""}
                          </Text>
                        </View>
                      </View>
                      <View style={[styles.kycPill, { backgroundColor: kycBadge.bg }]}>
                        <Text style={[styles.kycPillText, { color: kycBadge.text }]}>{kycBadge.label}</Text>
                      </View>
                    </View>

                    <View style={styles.contactStrip}>
                      {Boolean(mobile) && (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Call ${usr.name}`}
                          style={styles.contactChip}
                          onPress={(e: any) => {
                            e?.stopPropagation?.();
                            void Linking.openURL(`tel:${mobile}`).catch(() => {});
                          }}
                        >
                          <MaterialIcons name="call" size={14} color={navy} />
                          <Text selectable style={styles.contactChipText}>
                            {/^\d{10}$/.test(mobile) ? `+91 ${mobile}` : mobile}
                          </Text>
                        </Pressable>
                      )}
                      {Boolean(email) && (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Email ${usr.name}`}
                          style={styles.contactChip}
                          onPress={(e: any) => {
                            e?.stopPropagation?.();
                            void Linking.openURL(`mailto:${email}`).catch(() => {});
                          }}
                        >
                          <MaterialIcons name="mail-outline" size={14} color={navy} />
                          <Text selectable style={styles.contactChipText}>
                            {email}
                          </Text>
                        </Pressable>
                      )}
                      {!mobile && !email && (
                        <Text style={styles.helperText}>No contact number or email on file</Text>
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
                          {Boolean(details.user.advisorCode) && (
                            <Text selectable style={styles.helperText}>
                              Advisor ID: {details.user.advisorCode}
                            </Text>
                          )}

                          <Text style={styles.subTitle}>Properties ({details.properties.length})</Text>
                          {details.properties.length === 0 ? (
                            <Text style={styles.helperText}>No visible listings.</Text>
                          ) : (
                            details.properties.map((p) => (
                              <Pressable
                                key={p._id}
                                accessibilityRole="button"
                                style={styles.itemRow}
                                onPress={() => router.push(`/verification/${encodeURIComponent(p._id)}` as any)}
                              >
                                <View style={{ flex: 1 }}>
                                  <Text style={styles.itemTitle} numberOfLines={1}>
                                    {p.title || p.type || "Property"}
                                  </Text>
                                  <Text style={styles.itemSub}>
                                    {p.status} · ₹{Number(p.price || 0).toLocaleString("en-IN")}
                                  </Text>
                                </View>
                                <MaterialIcons name="chevron-right" size={18} color={navy} />
                              </Pressable>
                            ))
                          )}

                          <Text style={styles.subTitle}>Deals ({details.deals.length})</Text>
                          {details.deals.length === 0 ? (
                            <Text style={styles.helperText}>No deals on record.</Text>
                          ) : (
                            details.deals.map((d) => {
                              const propTitle = typeof d.propertyId === "object" ? d.propertyId?.title : undefined;
                              return (
                                <Pressable
                                  key={d._id}
                                  accessibilityRole="button"
                                  style={styles.itemRow}
                                  onPress={() => router.push(`/deal/${encodeURIComponent(d._id)}` as any)}
                                >
                                  <View style={{ flex: 1 }}>
                                    <Text style={styles.itemTitle} numberOfLines={1}>
                                      {propTitle || "Property deal"}
                                    </Text>
                                    <Text style={styles.itemSub}>
                                      {d.status.replaceAll("_", " ")} · ₹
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

          {Boolean(nextCursor) && (
            <Pressable
              accessibilityRole="button"
              disabled={moreBusy}
              style={({ pressed }) => [styles.loadMoreBtn, pressed && styles.pressed]}
              onPress={() => void loadMore()}
            >
              {moreBusy ? (
                <ActivityIndicator color={navy} />
              ) : (
                <Text style={styles.loadMoreText}>Load more users</Text>
              )}
            </Pressable>
          )}
        </View>
        <WebFooter />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: creamSurface },
  scrollView: { flex: 1 },
  scrollContent: { flexGrow: 1, justifyContent: "space-between", paddingBottom: 24 },
  container: { width: "100%", maxWidth: 960, alignSelf: "center", padding: 20, gap: 14 },
  authCard: {
    width: "100%",
    maxWidth: 460,
    alignSelf: "center",
    margin: 24,
    padding: 28,
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: border,
    alignItems: "center",
    gap: 12,
  },
  authTitle: { fontFamily: FONT_DISPLAY, fontSize: 22, fontWeight: "600", color: navy },
  primaryBtn: {
    backgroundColor: navy,
    borderRadius: 12,
    paddingHorizontal: 20,
    paddingVertical: 12,
    alignItems: "center",
  },
  primaryBtnText: { color: sun, fontFamily: FONT_BODY, fontWeight: "800", fontSize: 14 },
  topNav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  navBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: border,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  navBtnText: { fontFamily: FONT_BODY, fontWeight: "700", fontSize: 13, color: "#0A45B5" },
  heroCard: {
    backgroundColor: navy,
    borderRadius: 20,
    padding: 22,
    gap: 8,
  },
  heroTopRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 },
  heroTitle: { fontFamily: FONT_DISPLAY, fontSize: 28, fontWeight: "600", color: "#FFFFFF" },
  heroSubtitle: { fontFamily: FONT_BODY, fontSize: 14, color: "#DCE6F2", lineHeight: 20 },
  countPill: {
    backgroundColor: sunSoft,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  countPillText: { fontFamily: FONT_BODY, fontWeight: "800", fontSize: 12, color: navy },
  alertError: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FEE2E2",
    borderColor: "#FECACA",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  alertErrorText: { flex: 1, fontFamily: FONT_BODY, fontSize: 13, color: "#991B1B" },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: border,
    borderRadius: 14,
    paddingHorizontal: 14,
    minHeight: 48,
  },
  searchBoxFocused: { borderColor: navy },
  searchInput: {
    flex: 1,
    fontFamily: FONT_BODY,
    fontSize: 14.5,
    color: navy,
    paddingVertical: 10,
  },
  clearSearch: { padding: 4 },
  scopeRow: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  scopeTab: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: border,
  },
  scopeTabActive: { backgroundColor: navy, borderColor: navy },
  scopeTabText: { fontFamily: FONT_BODY, fontWeight: "700", fontSize: 13, color: navy },
  scopeTabTextActive: { color: sun },
  loadingCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: border,
    padding: 28,
    alignItems: "center",
    gap: 10,
  },
  emptyCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: border,
    padding: 32,
    alignItems: "center",
    gap: 8,
  },
  emptyTitle: { fontFamily: FONT_DISPLAY, fontSize: 18, fontWeight: "600", color: navy },
  helperText: { fontFamily: FONT_BODY, fontSize: 13, color: muted },
  userCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: border,
    overflow: "hidden",
  },
  userCardExpanded: { borderColor: navy },
  userHeader: { padding: 16, gap: 12 },
  pressed: { opacity: 0.85 },
  userHeaderTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  userIdentity: { flexDirection: "row", alignItems: "center", gap: 12, flex: 1, minWidth: 0 },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: sun,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { fontFamily: FONT_BODY, fontWeight: "800", fontSize: 15, color: navy },
  userNameWrap: { flex: 1, minWidth: 0 },
  userName: { fontFamily: FONT_BODY, fontWeight: "800", fontSize: 15.5, color: navy },
  userJoined: { fontFamily: FONT_BODY, fontSize: 12.5, color: muted },
  kycPill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  kycPillText: { fontFamily: FONT_BODY, fontWeight: "700", fontSize: 11.5 },
  contactStrip: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 },
  contactChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#F5F2E9",
    borderWidth: 1,
    borderColor: border,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  contactChipText: { fontFamily: FONT_NUMERIC, fontWeight: "700", fontSize: 13, color: navy },
  expandCircle: {
    marginLeft: "auto",
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "#F5F2E9",
    alignItems: "center",
    justifyContent: "center",
  },
  expandedPanel: {
    borderTopWidth: 1,
    borderTopColor: border,
    backgroundColor: "#FAF8F3",
    padding: 16,
    gap: 10,
  },
  subTitle: {
    fontFamily: FONT_BODY,
    fontWeight: "700",
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 0.7,
    color: muted,
  },
  itemRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: border,
    padding: 12,
  },
  itemTitle: { fontFamily: FONT_BODY, fontWeight: "700", fontSize: 14, color: navy },
  itemSub: { fontFamily: FONT_BODY, fontSize: 12, color: muted },
  loadMoreBtn: {
    alignSelf: "center",
    backgroundColor: sun,
    borderRadius: 999,
    paddingHorizontal: 22,
    paddingVertical: 11,
  },
  loadMoreText: { fontFamily: FONT_BODY, fontWeight: "800", fontSize: 13.5, color: navy },
});

