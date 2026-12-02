import React, { useCallback, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useFocusEffect, useIsFocused, useRouter } from "expo-router";
import { MaterialIcons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AccountHeaderBackdrop, accountHeaderStyle } from "../../components/AccountHeaderBackdrop";
import AccountArtworkFooter from "../../components/AccountArtworkFooter";
import { BrandLockup } from "../../components/BrandLockup";
import { FeedbackBanner, useAutoDismissMessage } from "../../components/FeedbackBanner";
import { WorkflowScreen } from "../../components/WorkflowUI";
import api from "../../src/services/authService";
import { adminService } from "../../src/services/adminService";
import { useAuthStore } from "../../src/store/authStore";
import {
  formatAppDate,
  localizeDealStatus,
  localizeKycStatus,
  localizePropertyStatus,
  localizePropertyType,
  useL,
  type Language,
} from "../../src/i18n/localize";
import { useLanguageStore } from "../../src/store/languageStore";

const navy = "#14263E";
const muted = "#536174";
const sun = "#FCC61C";
const sunSoft = "#FFF1C0";
const creamSurface = "#F5F2E9";
const border = "#DEDCD5";

/** Build compact initials for a user directory avatar. */
function initialsFor(name?: string): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "U";
  return parts.slice(0, 2).map(part => part[0].toUpperCase()).join("");
}

function identityBadgeFor(usr: any, language: Language): { label: string; bg: string; text: string } {
  const hi = language === "hi";
  if (usr.isVerifiedIdentity) return { label: hi ? "सत्यापित" : "Verified", bg: "#E1F2E7", text: "#245A3B" };
  if (usr.kycStatus === "correction_required") return { label: hi ? "सुधार ज़रूरी" : "Corrections", bg: "#FCEBD9", text: "#8C4518" };
  if (usr.kycStatus === "rejected") return { label: hi ? "अस्वीकृत" : "Rejected", bg: "#FBE7EA", text: "#882A40" };
  if (Array.isArray(usr.kycDocuments) && usr.kycDocuments.length > 0) {
    return { label: hi ? "KYC लंबित" : "Pending KYC", bg: sunSoft, text: "#705213" };
  }
  return { label: hi ? "असत्यापित" : "Unverified", bg: creamSurface, text: muted };
}

export default function ManageUsersScreen() {
  const { language, tx } = useL();
  const router = useRouter();
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { user, authState } = useAuthStore();
  const isAdmin = authState === "AUTHENTICATED" && user?.role === "admin" && Boolean(user.id);
  const [users, setUsers] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [loading, setLoading] = useState(false);
  const [nextCursor, setNextCursor] = useState<string>();
  const [moreBusy, setMoreBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice, clearNotice] = useAutoDismissMessage(5000);
  const [revision, setRevision] = useState(0);

  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [identityNotes, setIdentityNotes] = useState("");
  const [reviewingIdentity, setReviewingIdentity] = useState(false);
  const [suspendingId, setSuspendingId] = useState<string | null>(null);
  const [propertyCursor, setPropertyCursor] = useState<string>();
  const [properties, setProperties] = useState<any[]>([]);
  const [transactions, setTransactions] = useState<any>({ inquiries: [], deals: [] });
  const [loadingProps, setLoadingProps] = useState(false);

  useFocusEffect(useCallback(() => () => {
    clearNotice();
  }, [clearNotice]));

  useFocusEffect(useCallback(() => {
    if (!isAdmin) return;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    void adminService.listUsers().then(rows => {
      if (controller.signal.aborted) return;
      setUsers(rows);
      setNextCursor((rows as any).nextCursor);
    }).catch((cause: any) => {
      if (!controller.signal.aborted) {
        const hi = useLanguageStore.getState().language === "hi";
        setError(cause.response?.data?.message || (hi ? "उपयोगकर्ता खाते लोड नहीं हो सके।" : "Could not load user accounts."));
      }
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => { controller.abort(); };
  }, [isAdmin, revision]));

  const loadMore = async () => {
    if (!nextCursor || moreBusy) return;
    setMoreBusy(true);
    try {
      const rows = await adminService.listUsers(nextCursor);
      setUsers(old => {
        const seen = new Set(old.map(u => u._id));
        return [...old, ...rows.filter((u: any) => !seen.has(u._id))];
      });
      setNextCursor((rows as any).nextCursor);
    } catch {
      const hi = useLanguageStore.getState().language === "hi";
      setError(hi ? "अगला पेज लोड नहीं हो सका।" : "Could not load the next page.");
    } finally {
      setMoreBusy(false);
    }
  };

  const viewProperties = async (usr: any) => {
    if (selectedUserId === usr._id) {
      setSelectedUserId(null);
      return;
    }
    setSelectedUserId(usr._id);
    setIdentityNotes("");
    setLoadingProps(true);
    try {
      const [props, txs] = await Promise.all([
        adminService.getUserProperties(usr._id),
        adminService.getUserTransactions(usr._id),
      ]);
      setProperties(props);
      setPropertyCursor((props as any).nextCursor);
      setTransactions(txs);
    } catch {
      setProperties([]);
      setTransactions({ inquiries: [], deals: [] });
    } finally {
      setLoadingProps(false);
    }
  };

  const moreProperties = async () => {
    if (!selectedUserId || !propertyCursor || loadingProps) return;
    setLoadingProps(true);
    try {
      const rows = await adminService.getUserProperties(selectedUserId, propertyCursor);
      setProperties(old => [...old, ...rows]);
      setPropertyCursor((rows as any).nextCursor);
    } catch {
      const hi = useLanguageStore.getState().language === "hi";
      setError(hi ? "और संपत्तियां लोड नहीं हो सकीं।" : "Could not load more properties.");
    } finally {
      setLoadingProps(false);
    }
  };

  const moreTransactions = async (kind: "inquiries" | "deals") => {
    if (!selectedUserId || loadingProps) return;
    setLoadingProps(true);
    const cursorKey = kind === "inquiries" ? "nextInquiries" : "nextDeals";
    try {
      const data = await adminService.getUserTransactions(selectedUserId, {
        [kind + "Cursor"]: transactions[cursorKey],
      });
      setTransactions((old: any) => ({
        ...old,
        [kind]: [...old[kind], ...data[kind]],
        [cursorKey]: data[cursorKey],
      }));
    } catch {
      const hi = useLanguageStore.getState().language === "hi";
      setError(hi ? "और लेन-देन लोड नहीं हो सके।" : "Could not load more transactions.");
    } finally {
      setLoadingProps(false);
    }
  };

  const toggleSuspension = async (usr: any) => {
    if (suspendingId) return;
    setSuspendingId(usr._id);
    setError("");
    clearNotice();
    const hi = useLanguageStore.getState().language === "hi";
    try {
      await adminService.suspendUser(usr._id, !usr.isSuspended);
      setUsers(old => old.map(u => (u._id === usr._id ? { ...u, isSuspended: !u.isSuspended } : u)));
      setNotice(
        usr.isSuspended
          ? (hi ? `${usr.name} का खाता फिर से चालू कर दिया गया।` : `${usr.name}'s account was unsuspended.`)
          : (hi ? `${usr.name} का खाता सस्पेंड कर दिया गया।` : `${usr.name}'s account was suspended.`)
      );
    } catch (e: any) {
      setError(e.response?.data?.message || (hi ? "खाता स्थिति अपडेट नहीं हो सकी।" : "Failed to update account suspension."));
    } finally {
      setSuspendingId(null);
    }
  };

  if (authState !== "AUTHENTICATED" || user?.role !== "admin") {
    return (
      <WorkflowScreen title={tx("User accounts", "उपयोगकर्ता खाते")} backgroundColor={creamSurface}>
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{tx("Admin sign-in required", "एडमिन साइन-इन ज़रूरी है")}</Text>
          <Text style={styles.helperText}>
            {tx("Sign in with an administrator account to inspect registered users.", "रजिस्टर्ड उपयोगकर्ताओं की जांच करने के लिए एडमिन खाते से साइन इन करें।")}
          </Text>
          <Pressable accessibilityRole="button" style={styles.primaryButton} onPress={() => router.replace("/login")}>
            <Text style={styles.primaryButtonText}>{tx("Go to sign in", "साइन-इन पर जाएं")}</Text>
          </Pressable>
        </View>
      </WorkflowScreen>
    );
  }

  const query = search.trim().toLowerCase();
  const filteredUsers = query
    ? users.filter(usr =>
        String(usr.name || "").toLowerCase().includes(query) ||
        String(usr.mobile || "").toLowerCase().includes(query) ||
        String(usr.email || "").toLowerCase().includes(query)
      )
    : users;

  const header = (
    <View style={[styles.header, { paddingTop: insets.top + 14 }]}>
      {focused && <StatusBar style="light" />}
      <AccountHeaderBackdrop top={insets.top + 4} />
      <View style={styles.headerInner}>
        <View style={styles.toolbar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tx("Back to Admin dashboard", "एडमिन डैशबोर्ड पर वापस जाएं")}
            style={styles.headerButton}
            onPress={() => router.canGoBack() ? router.back() : router.replace("/admin/dashboard")}
          >
            <MaterialIcons name="arrow-back" size={22} color="#fff" />
          </Pressable>
          <BrandLockup style={styles.brand} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tx("Refresh user accounts", "उपयोगकर्ता खाते रीफ्रेश करें")}
            disabled={loading}
            style={styles.headerButton}
            onPress={() => {
              setError("");
              clearNotice();
              setRevision(v => v + 1);
            }}
          >
            {loading ? <ActivityIndicator color={sun} /> : <MaterialIcons name="refresh" size={22} color="#fff" />}
          </Pressable>
        </View>
        <View style={accountHeaderStyle.titleGroup}>
          <Text accessibilityRole="header" style={[styles.headerTitle, accountHeaderStyle.heading]}>{tx("User accounts", "उपयोगकर्ता खाते")}</Text>
          <Text style={styles.headerHint}>
            {tx("Review registered accounts, KYC verification, and listings.", "रजिस्टर्ड खाते, KYC वेरिफिकेशन और प्रॉपर्टी लिस्टिंग देखें।")}
          </Text>
        </View>
      </View>
    </View>
  );

  return (
    <View style={styles.screen}>
      <WorkflowScreen title={tx("User accounts", "उपयोगकर्ता खाते")} header={header} contentStyle={styles.content} backgroundColor={creamSurface}>
        {!!error && <FeedbackBanner variant="error" title={tx("Action required", "ध्यान दें")} message={error} onDismiss={() => setError("")} />}
        {!!notice && <FeedbackBanner variant="success" title={tx("Account updated", "खाता अपडेट हुआ")} message={notice} onDismiss={clearNotice} />}

        <View style={[styles.searchBox, searchFocused && styles.searchBoxFocused]}>
          <MaterialIcons name="search" size={20} color={searchFocused ? navy : muted} />
          <TextInput
            accessibilityLabel={tx("Filter loaded users by name, mobile, or email", "नाम, मोबाइल या ईमेल से उपयोगकर्ता खोजें")}
            placeholder={tx("Filter by name, mobile, or email", "नाम, मोबाइल या ईमेल से खोजें")}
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
              style={styles.clearSearch}
              onPress={() => setSearch("")}
            >
              <MaterialIcons name="close" size={18} color={navy} />
            </Pressable>
          )}
        </View>

        <View style={styles.directoryBar}>
          <Text style={styles.directoryTitle}>
            {query ? tx("Matching users", "मिलते-जुलते उपयोगकर्ता") : tx("Registered users", "रजिस्टर्ड उपयोगकर्ता")}
          </Text>
          <View style={styles.countPill}>
            <Text style={styles.countPillText}>
              {loading && !users.length
                ? tx("Loading…", "लोड हो रहा है…")
                : `${filteredUsers.length}${!query && nextCursor ? "+" : ""} ${tx(filteredUsers.length === 1 && !nextCursor ? "user" : "users", "खाते")}`}
            </Text>
          </View>
        </View>

        {loading && !users.length ? (
          <View style={styles.loadingCard}>
            <ActivityIndicator color={navy} />
            <Text style={styles.helperText}>{tx("Loading registered users…", "रजिस्टर्ड उपयोगकर्ता लोड हो रहे हैं…")}</Text>
          </View>
        ) : filteredUsers.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIcon}>
              <MaterialIcons name={query ? "search-off" : "people-outline"} size={26} color={navy} />
            </View>
            <Text style={styles.emptyTitle}>
              {query ? tx("No matching users", "कोई मिलता उपयोगकर्ता नहीं मिला") : tx("No users registered yet", "अभी कोई उपयोगकर्ता रजिस्टर्ड नहीं है")}
            </Text>
            <Text style={styles.emptyHint}>
              {query
                ? tx(`No loaded user matched "${search.trim()}".`, `"${search.trim()}" से कोई उपयोगकर्ता नहीं मिला।`)
                : tx("New customer accounts will appear here once registered.", "नए ग्राहक खाते रजिस्टर होने पर यहां दिखेंगे।")}
            </Text>
            {!!query && (
              <Pressable accessibilityRole="button" style={styles.emptyAction} onPress={() => setSearch("")}>
                <Text style={styles.emptyActionText}>{tx("Clear filter", "फ़िल्टर साफ़ करें")}</Text>
              </Pressable>
            )}
          </View>
        ) : (
          filteredUsers.map(usr => {
            const expanded = selectedUserId === usr._id;
            const kycBadge = identityBadgeFor(usr, language);
            const hasNotes = identityNotes.trim().length >= 10;
            const totalDeals = transactions.deals.length;
            const totalInquiries = transactions.inquiries.length;

            return (
              <View key={usr._id} style={[styles.userCard, expanded && styles.userCardExpanded]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded }}
                  style={({ pressed }) => [styles.userHeader, pressed && styles.pressed]}
                  onPress={() => void viewProperties(usr)}
                >
                  <View style={styles.userHeaderTop}>
                    <View style={styles.userIdentity}>
                      <View style={[styles.avatar, usr.isSuspended && styles.avatarSuspended]}>
                        <Text style={[styles.avatarText, usr.isSuspended && styles.avatarTextSuspended]}>
                          {initialsFor(usr.name)}
                        </Text>
                      </View>
                      <View style={styles.userNameWrap}>
                        <Text style={[styles.userName, usr.isSuspended && styles.suspendedName]}>{usr.name}</Text>
                        <Text style={styles.userJoined}>{tx("Joined", "जुड़े")} {formatAppDate(usr.createdAt, language)}</Text>
                      </View>
                    </View>

                    <View style={styles.topRightBadges}>
                      {usr.isSuspended ? (
                        <View style={styles.suspendedPill}>
                          <Text style={styles.suspendedPillText}>{tx("Suspended", "सस्पेंड")}</Text>
                        </View>
                      ) : usr.deletionRequestedAt ? (
                        <View style={styles.deletingPill}>
                          <Text style={styles.deletingPillText}>{tx("Deleting", "हटाया जा रहा")}</Text>
                        </View>
                      ) : null}
                      <View style={[styles.kycPill, { backgroundColor: kycBadge.bg }]}>
                        <Text style={[styles.kycPillText, { color: kycBadge.text }]}>{kycBadge.label}</Text>
                      </View>
                    </View>
                  </View>

                  {!!usr.deletionRequestedAt && (
                    <Text style={styles.deletionNotice}>
                      {tx("Deletion requested — access disabled pending deal resolution.", "खाता हटाने का अनुरोध लंबित है — डील पूरी होने तक एक्सेस बंद है।")}
                    </Text>
                  )}

                  <View style={styles.userFooter}>
                    <View style={styles.contactStrip}>
                      {!!usr.mobile && (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={tx(`Call ${usr.name}`, `${usr.name} को कॉल करें`)}
                          style={styles.metaItem}
                          onPress={() => void Linking.openURL(`tel:${usr.mobile}`).catch(() => {})}
                        >
                          <MaterialIcons name="call" size={14} color={muted} />
                          <Text selectable style={styles.metaText}>{usr.mobile}</Text>
                        </Pressable>
                      )}
                      {!!usr.email && (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={tx(`Email ${usr.name}`, `${usr.name} को ईमेल करें`)}
                          style={styles.metaItem}
                          onPress={() => void Linking.openURL(`mailto:${usr.email}`).catch(() => {})}
                        >
                          <MaterialIcons name="mail-outline" size={14} color={muted} />
                          <Text selectable style={styles.metaText}>{usr.email}</Text>
                        </Pressable>
                      )}
                    </View>
                    <View style={styles.expandCircle}>
                      <MaterialIcons name={expanded ? "expand-less" : "expand-more"} size={20} color={navy} />
                    </View>
                  </View>
                </Pressable>

                {expanded && (
                  <View style={styles.expandedPanel}>
                    <View style={styles.subSection}>
                      <View style={styles.subHeader}>
                        <Text style={styles.subTitle}>{tx("Identity & KYC", "पहचान और KYC")}</Text>
                        <Text style={styles.subMeta}>
                          {localizeKycStatus(usr.kycStatus || "not_submitted", language)}
                        </Text>
                      </View>

                      {(usr.kycDocuments || []).length > 0 ? (
                        <View style={styles.rowStack}>
                          {(usr.kycDocuments || []).map((docId: string, index: number) => (
                            <Pressable
                              key={docId}
                              accessibilityRole="button"
                              style={({ pressed }) => [styles.itemRow, pressed && styles.pressed]}
                              onPress={async () => {
                                try {
                                  const result = await api.post(`/users/kyc/${docId}/download`);
                                  await Linking.openURL(result.data.url);
                                } catch {
                                  const hi = useLanguageStore.getState().language === "hi";
                                  setError(hi ? "पहचान दस्तावेज़ खुल नहीं सका।" : "Could not open identity document.");
                                }
                              }}
                            >
                              <View style={styles.itemIcon}><MaterialIcons name="insert-drive-file" size={17} color={navy} /></View>
                              <Text style={styles.itemTitle}>{tx("Identity document", "पहचान दस्तावेज़")} {index + 1}</Text>
                              <MaterialIcons name="open-in-new" size={17} color={navy} />
                            </Pressable>
                          ))}
                        </View>
                      ) : (
                        <Text style={styles.helperText}>{tx("No identity documents uploaded.", "कोई पहचान दस्तावेज़ अपलोड नहीं किया गया है।")}</Text>
                      )}

                      <TextInput
                        accessibilityLabel={tx("Identity review notes", "पहचान जांच नोट्स")}
                        placeholder={tx("Add review notes (min 10 characters)", "जांच नोट्स लिखें (कम से कम 10 अक्षर)")}
                        placeholderTextColor={muted}
                        value={identityNotes}
                        onChangeText={setIdentityNotes}
                        multiline
                        style={styles.notesInput}
                      />

                      <View style={styles.kycActions}>
                        <Pressable
                          accessibilityRole="button"
                          disabled={reviewingIdentity || !hasNotes}
                          style={({ pressed }) => [
                            styles.kycActionBtn,
                            usr.isVerifiedIdentity ? styles.dangerOutlineBtn : styles.goldBtn,
                            (reviewingIdentity || !hasNotes) && styles.disabled,
                            pressed && styles.pressed,
                          ]}
                          onPress={async () => {
                            setReviewingIdentity(true); setError(""); clearNotice();
                            const hi = useLanguageStore.getState().language === "hi";
                            try {
                              const result = await adminService.reviewIdentity(usr._id, !usr.isVerifiedIdentity, identityNotes);
                              setUsers(old => old.map(item => (
                                item._id === usr._id
                                  ? { ...item, isVerifiedIdentity: result.isVerifiedIdentity, kycStatus: result.isVerifiedIdentity ? "approved" : "rejected" }
                                  : item
                              )));
                              setIdentityNotes("");
                              setNotice(
                                result.isVerifiedIdentity
                                  ? (hi ? "पहचान सत्यापित हो गई।" : "Identity verified.")
                                  : (hi ? "पहचान मंज़ूरी वापस ली गई।" : "Identity approval revoked.")
                              );
                            } catch {
                              setError(hi ? "पहचान जांच सेव नहीं हो सकी।" : "Could not save identity review.");
                            } finally {
                              setReviewingIdentity(false);
                            }
                          }}
                        >
                          <Text style={usr.isVerifiedIdentity ? styles.dangerBtnText : styles.goldBtnText}>
                            {reviewingIdentity
                              ? tx("Saving…", "सेव हो रहा है…")
                              : usr.isVerifiedIdentity
                                ? tx("Revoke approval", "मंज़ूरी वापस लें")
                                : tx("Approve identity", "पहचान मंज़ूर करें")}
                          </Text>
                        </Pressable>

                        {!usr.isVerifiedIdentity && (
                          <View style={styles.secondaryActionRow}>
                            {([
                              { key: "correction" as const, label: tx("Request correction", "सुधार के लिए कहें") },
                              { key: "reject" as const, label: tx("Reject KYC", "KYC अस्वीकार करें") },
                            ]).map(action => (
                              <Pressable
                                key={action.key}
                                accessibilityRole="button"
                                disabled={reviewingIdentity || !hasNotes}
                                style={({ pressed }) => [
                                  styles.halfActionBtn,
                                  action.key === "reject" ? styles.dangerOutlineBtn : styles.creamBtn,
                                  (reviewingIdentity || !hasNotes) && styles.disabled,
                                  pressed && styles.pressed,
                                ]}
                                onPress={async () => {
                                  setReviewingIdentity(true); setError(""); clearNotice();
                                  const hi = useLanguageStore.getState().language === "hi";
                                  try {
                                    await api.put(`/admin/users/${usr._id}/identity`, {
                                      approved: false,
                                      correctionRequired: action.key === "correction",
                                      notes: identityNotes,
                                    });
                                    const nextStatus = action.key === "correction" ? "correction_required" : "rejected";
                                    setUsers(old => old.map(item => (item._id === usr._id ? { ...item, kycStatus: nextStatus } : item)));
                                    setIdentityNotes("");
                                    setNotice(
                                      action.key === "correction"
                                        ? (hi ? "सुधार के लिए अनुरोध भेजा गया।" : "Correction requested.")
                                        : (hi ? "KYC अस्वीकार किया गया।" : "KYC rejected.")
                                    );
                                  } catch {
                                    setError(hi ? "पहचान जांच सेव नहीं हो सकी।" : "Could not save identity review.");
                                  } finally {
                                    setReviewingIdentity(false);
                                  }
                                }}
                              >
                                <Text style={action.key === "reject" ? styles.dangerBtnText : styles.creamBtnText}>
                                  {action.label}
                                </Text>
                              </Pressable>
                            ))}
                          </View>
                        )}
                      </View>
                    </View>

                    <View style={styles.subSection}>
                      <View style={styles.subHeader}>
                        <Text style={styles.subTitle}>{tx("Properties listed", "लिस्ट की गई संपत्तियां")}</Text>
                        {!loadingProps && <Text style={styles.subMeta}>{properties.length}</Text>}
                      </View>
                      {loadingProps && !properties.length ? (
                        <ActivityIndicator color={navy} />
                      ) : properties.length === 0 ? (
                        <Text style={styles.helperText}>{tx("No properties listed by this user.", "इस उपयोगकर्ता ने कोई संपत्ति लिस्ट नहीं की है।")}</Text>
                      ) : (
                        <View style={styles.rowStack}>
                          {properties.map(prop => {
                            const typeLabel = localizePropertyType(prop.type, language);
                            const fallbackTitle = prop.location?.district
                              ? tx(`${typeLabel} in ${prop.location.district}`, `${prop.location.district} में ${typeLabel}`)
                              : typeLabel;
                            return (
                              <Pressable
                                key={prop._id}
                                accessibilityRole="button"
                                style={({ pressed }) => [styles.itemRow, pressed && styles.pressed]}
                                onPress={() => router.push({ pathname: "/verification/[id]", params: { id: prop._id } })}
                              >
                                <View style={styles.itemIcon}><MaterialIcons name="home-work" size={17} color={navy} /></View>
                                <View style={styles.itemCopy}>
                                  <Text style={styles.itemTitle}>{prop.title || fallbackTitle}</Text>
                                  <Text style={styles.itemSub}>
                                    ₹{prop.price?.toLocaleString("en-IN")} · {localizePropertyStatus(prop.status, language)}
                                  </Text>
                                </View>
                                <MaterialIcons name="chevron-right" size={19} color={navy} />
                              </Pressable>
                            );
                          })}
                          {propertyCursor && (
                            <Pressable disabled={loadingProps} style={styles.morePillBtn} onPress={moreProperties}>
                              <Text style={styles.morePillText}>{tx("Load more properties", "और संपत्तियां देखें")}</Text>
                            </Pressable>
                          )}
                        </View>
                      )}
                    </View>

                    <View style={styles.subSection}>
                      <View style={styles.subHeader}>
                        <Text style={styles.subTitle}>{tx("Deals & inquiries", "डील और पूछताछ")}</Text>
                        {!loadingProps && <Text style={styles.subMeta}>{totalDeals + totalInquiries}</Text>}
                      </View>
                      {loadingProps && !totalDeals && !totalInquiries ? (
                        <ActivityIndicator color={navy} />
                      ) : totalDeals === 0 && totalInquiries === 0 ? (
                        <Text style={styles.helperText}>{tx("No active deals or inquiries.", "अभी कोई सक्रिय डील या पूछताछ नहीं है।")}</Text>
                      ) : (
                        <View style={styles.rowStack}>
                          {transactions.deals.map((deal: any) => (
                            <View key={`d_${deal._id}`} style={styles.itemRow}>
                              <View style={styles.itemIcon}><MaterialIcons name="handshake" size={17} color={navy} /></View>
                              <View style={styles.itemCopy}>
                                <Text style={styles.itemTitle}>{tx("Deal", "डील")} · {deal.propertyId?.title || tx("Property", "संपत्ति")}</Text>
                                <Text style={styles.itemSub}>
                                  {localizeDealStatus(deal.status, language)} · ₹{(deal.counterAmount ?? deal.offerAmount)?.toLocaleString("en-IN")}
                                </Text>
                              </View>
                            </View>
                          ))}
                          {transactions.inquiries.map((inq: any) => (
                            <View key={`i_${inq._id}`} style={styles.itemRow}>
                              <View style={styles.itemIcon}><MaterialIcons name="forum" size={17} color={navy} /></View>
                              <View style={styles.itemCopy}>
                                <Text style={styles.itemTitle}>{tx("Inquiry", "पूछताछ")} · {inq.propertyId?.title || tx("Property", "संपत्ति")}</Text>
                                <Text style={styles.itemSub}>
                                  {inq.status === "open" ? tx("Open", "चालू") : inq.status === "closed" ? tx("Closed", "बंद") : String(inq.status || "")}
                                </Text>
                              </View>
                            </View>
                          ))}
                          {transactions.nextDeals && (
                            <Pressable disabled={loadingProps} style={styles.morePillBtn} onPress={() => moreTransactions("deals")}>
                              <Text style={styles.morePillText}>{tx("More deals", "और डील देखें")}</Text>
                            </Pressable>
                          )}
                          {transactions.nextInquiries && (
                            <Pressable disabled={loadingProps} style={styles.morePillBtn} onPress={() => moreTransactions("inquiries")}>
                              <Text style={styles.morePillText}>{tx("More inquiries", "और पूछताछ देखें")}</Text>
                            </Pressable>
                          )}
                        </View>
                      )}
                    </View>

                    <Pressable
                      accessibilityRole="button"
                      disabled={suspendingId === usr._id}
                      style={({ pressed }) => [
                        styles.suspendButton,
                        usr.isSuspended ? styles.unsuspendBtn : styles.dangerOutlineBtn,
                        suspendingId === usr._id && styles.disabled,
                        pressed && styles.pressed,
                      ]}
                      onPress={() => void toggleSuspension(usr)}
                    >
                      <MaterialIcons
                        name={usr.isSuspended ? "check-circle-outline" : "block"}
                        size={17}
                        color={usr.isSuspended ? "#245A3B" : "#882A40"}
                      />
                      <Text style={usr.isSuspended ? styles.unsuspendBtnText : styles.dangerBtnText}>
                        {suspendingId === usr._id
                          ? tx("Updating…", "अपडेट हो रहा है…")
                          : usr.isSuspended
                            ? tx("Unsuspend user", "सस्पेंड हटाएं")
                            : tx("Suspend user account", "खाता सस्पेंड करें")}
                      </Text>
                    </Pressable>
                  </View>
                )}
              </View>
            );
          })
        )}

        {!!nextCursor && (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: moreBusy }}
            disabled={moreBusy}
            style={({ pressed }) => [styles.loadMoreButton, moreBusy && styles.disabled, pressed && styles.pressed]}
            onPress={loadMore}
          >
            {moreBusy ? <ActivityIndicator color={navy} /> : <MaterialIcons name="expand-more" size={18} color={navy} />}
            <Text style={styles.loadMoreText}>{moreBusy ? tx("Loading…", "लोड हो रहा है…") : tx("Load more users", "और उपयोगकर्ता देखें")}</Text>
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
  content: { maxWidth: 850, gap: 14 },
  header: { backgroundColor: navy, borderBottomLeftRadius: 30, borderBottomRightRadius: 30, overflow: "hidden" },
  headerInner: { width: "100%", maxWidth: 850, alignSelf: "center", paddingHorizontal: 20, paddingBottom: 18, gap: 12 },
  toolbar: { flexDirection: "row", alignItems: "center", gap: 10 },
  brand: { flex: 1 },
  headerButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#244268", alignItems: "center", justifyContent: "center" },
  headerTitle: { color: "#fff", fontFamily: "Fraunces" },
  headerHint: { color: "#E7EDF5", fontFamily: "Manrope", fontSize: 13, lineHeight: 19 },
  card: {
    padding: 16,
    gap: 12,
    backgroundColor: "#fff",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: border,
  },
  sectionTitle: { color: navy, fontFamily: "Fraunces", fontSize: 20 },
  helperText: { color: muted, fontFamily: "Manrope", fontSize: 13, lineHeight: 19 },
  primaryButton: {
    minHeight: 48,
    borderRadius: 24,
    backgroundColor: sun,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 18,
  },
  primaryButtonText: { color: navy, fontFamily: "ManropeExtraBold", fontSize: 14 },
  searchBox: {
    minHeight: 50,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: border,
  },
  searchBoxFocused: { borderColor: navy, borderWidth: 1.5 },
  searchInput: { flex: 1, minWidth: 0, minHeight: 46, fontFamily: "Manrope", fontSize: 15, color: navy },
  clearSearch: { width: 36, height: 36, borderRadius: 18, backgroundColor: creamSurface, alignItems: "center", justifyContent: "center" },
  directoryBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingHorizontal: 2 },
  directoryTitle: { color: navy, fontFamily: "Fraunces", fontSize: 19 },
  countPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, backgroundColor: "#fff", borderWidth: 1, borderColor: border },
  countPillText: { color: navy, fontFamily: "ManropeBold", fontSize: 12 },
  loadingCard: {
    padding: 24,
    gap: 10,
    alignItems: "center",
    backgroundColor: "#fff",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: border,
  },
  emptyCard: {
    padding: 24,
    gap: 8,
    alignItems: "center",
    backgroundColor: "#fff",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: border,
  },
  emptyIcon: { width: 50, height: 50, borderRadius: 15, backgroundColor: sunSoft, alignItems: "center", justifyContent: "center", marginBottom: 4 },
  emptyTitle: { color: navy, fontFamily: "Fraunces", fontSize: 19 },
  emptyHint: { color: muted, fontFamily: "Manrope", fontSize: 13, lineHeight: 19, textAlign: "center", maxWidth: 320 },
  emptyAction: { marginTop: 6, minHeight: 44, paddingHorizontal: 18, borderRadius: 22, backgroundColor: sunSoft, justifyContent: "center" },
  emptyActionText: { color: navy, fontFamily: "ManropeBold", fontSize: 13 },
  userCard: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: border,
    borderRadius: 20,
    overflow: "hidden",
    shadowColor: navy,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  userCardExpanded: { borderColor: "#DFC052" },
  userHeader: { padding: 15, gap: 11 },
  userHeaderTop: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 10 },
  userIdentity: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 11 },
  avatar: { width: 42, height: 42, borderRadius: 13, backgroundColor: navy, alignItems: "center", justifyContent: "center" },
  avatarSuspended: { backgroundColor: "#FBE7EA" },
  avatarText: { color: sun, fontFamily: "ManropeExtraBold", fontSize: 14 },
  avatarTextSuspended: { color: "#882A40" },
  userNameWrap: { flex: 1, minWidth: 0, gap: 2 },
  userName: { color: navy, fontFamily: "ManropeExtraBold", fontSize: 16, lineHeight: 21, textTransform: "capitalize" },
  suspendedName: { color: "#882A40", textDecorationLine: "line-through" },
  userJoined: { color: muted, fontFamily: "Manrope", fontSize: 11 },
  topRightBadges: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 6, flexShrink: 0 },
  kycPill: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10 },
  kycPillText: { fontFamily: "ManropeBold", fontSize: 11 },
  suspendedPill: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10, backgroundColor: "#FBE7EA" },
  suspendedPillText: { color: "#882A40", fontFamily: "ManropeBold", fontSize: 11 },
  deletingPill: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10, backgroundColor: "#FCEBD9" },
  deletingPillText: { color: "#8C4518", fontFamily: "ManropeBold", fontSize: 11 },
  deletionNotice: { color: "#8C4518", fontFamily: "ManropeBold", fontSize: 12 },
  userFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#ECE9E0",
  },
  contactStrip: { flex: 1, minWidth: 0, flexDirection: "row", flexWrap: "wrap", gap: 10 },
  metaItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  metaText: { color: muted, fontFamily: "Manrope", fontSize: 13 },
  expandCircle: { width: 32, height: 32, borderRadius: 16, backgroundColor: creamSurface, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  expandedPanel: {
    padding: 15,
    gap: 16,
    backgroundColor: "#FAF8F2",
    borderTopWidth: 1,
    borderTopColor: "#ECE9E0",
  },
  subSection: { gap: 9 },
  subHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  subTitle: { color: navy, fontFamily: "ManropeExtraBold", fontSize: 14 },
  subMeta: { color: muted, fontFamily: "ManropeBold", fontSize: 12, textTransform: "capitalize" },
  rowStack: { gap: 8 },
  itemRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 11,
    backgroundColor: "#fff",
    borderRadius: 13,
    borderWidth: 1,
    borderColor: border,
  },
  itemIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: sunSoft, alignItems: "center", justifyContent: "center" },
  itemCopy: { flex: 1, minWidth: 0, gap: 2 },
  itemTitle: { flex: 1, color: navy, fontFamily: "ManropeBold", fontSize: 13 },
  itemSub: { color: muted, fontFamily: "Manrope", fontSize: 12, textTransform: "capitalize" },
  notesInput: {
    minHeight: 74,
    padding: 12,
    borderWidth: 1,
    borderColor: border,
    borderRadius: 13,
    backgroundColor: "#fff",
    color: navy,
    fontFamily: "Manrope",
    fontSize: 13,
    textAlignVertical: "top",
  },
  kycActions: { gap: 8 },
  kycActionBtn: {
    minHeight: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  secondaryActionRow: { flexDirection: "row", gap: 8 },
  halfActionBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  goldBtn: { backgroundColor: sun },
  goldBtnText: { color: navy, fontFamily: "ManropeExtraBold", fontSize: 13 },
  creamBtn: { backgroundColor: sunSoft, borderWidth: 1, borderColor: "#E5CE7A" },
  creamBtnText: { color: navy, fontFamily: "ManropeBold", fontSize: 12 },
  dangerOutlineBtn: { backgroundColor: "#FFF8F8", borderWidth: 1, borderColor: "#E9C8CE" },
  dangerBtnText: { color: "#882A40", fontFamily: "ManropeBold", fontSize: 13 },
  morePillBtn: {
    minHeight: 40,
    borderRadius: 20,
    backgroundColor: sunSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  morePillText: { color: navy, fontFamily: "ManropeBold", fontSize: 12 },
  suspendButton: {
    minHeight: 44,
    borderRadius: 22,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    paddingHorizontal: 14,
  },
  unsuspendBtn: { backgroundColor: "#F7FCF8", borderWidth: 1, borderColor: "#C5DDCC" },
  unsuspendBtnText: { color: "#245A3B", fontFamily: "ManropeBold", fontSize: 13 },
  loadMoreButton: {
    minHeight: 46,
    borderRadius: 23,
    backgroundColor: sunSoft,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 16,
  },
  loadMoreText: { color: navy, fontFamily: "ManropeBold", fontSize: 13 },
  pressed: { opacity: 0.78 },
  disabled: { opacity: 0.5 },
});
