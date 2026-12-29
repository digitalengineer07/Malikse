import React, { useCallback, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, Text, View, TouchableOpacity, StyleSheet, Platform } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { Redirect, useFocusEffect, useIsFocused, useRouter } from "expo-router";
import { useAuthStore } from "../src/store/authStore";
import type { UserRole } from "../src/types/auth.types";
import { actorId, Listing, statusLabels, workflowService } from "../src/services/workflowService";
import { AppTheme } from "../constants/theme";
import { Action, ui, WorkflowScreen } from "./WorkflowUI";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BrandLockup } from "./BrandLockup";
import AccountArtworkFooter from "./AccountArtworkFooter";
import { AccountHeaderBackdrop, accountHeaderStyle } from "./AccountHeaderBackdrop";
import { dashboardRoutes } from "../src/utils/accountRoutes";
import { localizePropertyStatus, localizePropertyType, tx as localizeTx, useL, type Language } from "../src/i18n/localize";
import { useLanguageStore } from "../src/store/languageStore";

const reviewPageSize = 10;

const advisorFilters = [
  { id: "all", en: "All", hi: "सभी" },
  { id: "pending", en: "To review", hi: "जांच बाकी" },
  { id: "correction_required", en: "Corrections", hi: "सुधार ज़रूरी" },
  { id: "verified", en: "Published", hi: "प्रकाशित" },
  { id: "rejected", en: "Rejected", hi: "अस्वीकृत" },
  { id: "sold", en: "Sold", hi: "बिक चुकी" },
] as const;

const adminFilters = [
  ...advisorFilters,
  { id: "draft", en: "Draft", hi: "ड्राफ्ट" },
  { id: "queued", en: "Queued", hi: "प्रोसेस में" },
  { id: "advisor_verified", en: "Awaiting verifier", hi: "अंतिम जांच बाकी" },
] as const;

const neutralReview = { surface: "#FFFFFF", border: "#DEDCD5", badge: "#F0EEE8", ink: "#536174" };
const inReviewAppearance = { surface: "#FFFCF2", border: "#E9D6A1", badge: "#FFF1C0", ink: "#705213" };
const reviewAppearance: Record<string, typeof neutralReview | undefined> = {
  verified: { surface: "#F7FCF8", border: "#C5DDCC", badge: "#E1F2E7", ink: "#245A3B" },
  rejected: { surface: "#FFF8F8", border: "#E9C8CE", badge: "#FBE7EA", ink: "#882A40" },
  pending: inReviewAppearance,
  advisor_verified: inReviewAppearance,
  queued: inReviewAppearance,
  correction_required: { surface: "#FFF9F3", border: "#EFD0B2", badge: "#FCEBD9", ink: "#8C4518" },
  sold: { surface: "#F7F9FD", border: "#CFD9EB", badge: "#E7EDF8", ink: "#304F7D" },
};

function queueStatusLabel(status: string, isAdmin: boolean, language: Language) {
  if (isAdmin && status === "verified") return localizeTx(language, "Verified", "सत्यापित");
  if (isAdmin && status === "pending") return localizeTx(language, "In review", "जांच जारी");
  if (!isAdmin && status === "advisor_verified") return localizeTx(language, "In review", "जांच जारी");
  return localizePropertyStatus(status, language) || statusLabels[status] || status;
}

function matchesQueueFilter(status: string, filter: string, role: UserRole) {
  return filter === "all" || status === filter ||
    (role === "advisor" && filter === "pending" && status === "advisor_verified");
}

export default function PropertyQueueScreen({ role }: { role: UserRole }) {
  const { language, tx } = useL();
  const router = useRouter();
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const [queueOwner, setQueueOwner] = useState<string>();
  const { user, authState, hydrated } = useAuthStore();
  const [properties, setProperties] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [nextCursor, setNextCursor] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const [revision, setRevision] = useState(0);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [pageCursors, setPageCursors] = useState<(string | undefined)[]>([undefined]);
  const listRef = useRef<FlatList<Listing>>(null);
  const isAdmin = role === "admin";
  const isReviewQueue = role === "advisor" || isAdmin;
  const reviewFilters = isAdmin ? adminFilters : advisorFilters;
  const pageCursor = isReviewQueue ? pageCursors[pageCursors.length - 1] : undefined;
  const pageStatus = isReviewQueue && filter !== "all" ? filter : undefined;
  const pageKey = JSON.stringify([user?.id, pageStatus, pageCursor]);
  const [loadedPageKey, setLoadedPageKey] = useState<string>();
  const currentPage = pageKey === loadedPageKey;

  
  useFocusEffect(useCallback(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (user?.role !== role || authState !== "AUTHENTICATED") return;
    setLoading(true); setError("");
    const refresh = () => workflowService.queue(role, pageCursor,
      isReviewQueue ? { limit: reviewPageSize, status: pageStatus } : undefined).then(data => {
      if (!active) return;
      setQueueOwner(user.id); setProperties(data); setNextCursor(data.nextCursor);
      if (isReviewQueue) setLoadedPageKey(pageKey);
      if (!isReviewQueue && data.some(property => property.status === "queued")) timer = setTimeout(refresh, 3000);
    }).catch((cause) => { if (active) { if (!isReviewQueue) setProperties([]); setError(cause.response?.data?.message || localizeTx(useLanguageStore.getState().language, "Could not load properties", "प्रॉपर्टी लोड नहीं हो सकीं")); } }).finally(() => { if (active) setLoading(false); });
    void refresh();
    return () => { active = false; clearTimeout(timer); };
  // Refresh on account changes and explicit reloads, even when the role is unchanged.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.role, authState, role, revision, isReviewQueue, pageCursor, pageStatus, pageKey]));
  const filtered = useMemo(() => queueOwner === user?.id
    ? properties.filter(property => matchesQueueFilter(property.status, filter, role))
    : [], [filter, properties, queueOwner, role, user?.id]);
  if (!hydrated) return <ActivityIndicator />;
  if (!user || authState !== "AUTHENTICATED") return <Redirect href="/login" />;
  if (user.role !== role) return <Redirect href={dashboardRoutes[user.role]} />;
  const claim = async (id: string) => {
    setBusy(true); setError("");
    try { await workflowService.claim(id); router.push({ pathname: "/verification/[id]", params: { id } }); }
    catch (cause: any) { setError(cause.response?.data?.message || tx("Could not claim property", "प्रॉपर्टी जांच के लिए नहीं ली जा सकी")); setRevision(value => value + 1); }
    finally { setBusy(false); }
  };
  const loadMore = async () => {
    if (busy || !nextCursor) return;
    setBusy(true);
    try { const rows = await workflowService.queue(role, nextCursor); setProperties(old => [...old, ...rows]); setNextCursor(rows.nextCursor); }
    catch { setError(tx("Could not load the next page. Please try again.", "अगला पेज लोड नहीं हो सका। फिर कोशिश करें।")); } finally { setBusy(false); }
  };
  const isOwnerSide = role === "user" || role === "agent" || role === "malikse";
  const filterOptions = ["all", "draft", "queued", "pending", "advisor_verified", "correction_required", "rejected", "verified"].filter(status => isOwnerSide || !["draft", "queued"].includes(status));
  
  if (isReviewQueue) {
    const changePage = (cursors: (string | undefined)[]) => {
      setLoading(true);
      setError("");
      setPageCursors(cursors);
      listRef.current?.scrollToOffset({ offset: 0, animated: false });
    };
    const backToDashboard = () => router.dismissTo(isAdmin ? dashboardRoutes.admin : dashboardRoutes.advisor);
    const activeFilter = reviewFilters.find(option => option.id === filter);
    return (
      <View style={localStyles.reviewScreen}>
        {focused && <StatusBar style="light" />}
        <View style={[localStyles.reviewHeader, { paddingTop: insets.top + 14 }]}>
          <AccountHeaderBackdrop top={insets.top + 4} />
          <View style={localStyles.reviewHeaderInner}>
            <View style={localStyles.reviewToolbar}>
              <Pressable accessibilityRole="button" accessibilityLabel={tx("Back to dashboard", "डैशबोर्ड पर लौटें")} onPress={backToDashboard} style={localStyles.headerIcon}>
                <MaterialIcons name="arrow-back" size={22} color="#fff" />
              </Pressable>
              <BrandLockup style={localStyles.queueBrand} />
              <Pressable accessibilityRole="button" accessibilityLabel={tx("Refresh reviews", "सूची रीफ्रेश करें")} disabled={loading}
                onPress={() => setRevision(value => value + 1)} style={localStyles.headerIcon}>
                {loading ? <ActivityIndicator size="small" color="#FCC61C" /> : <MaterialIcons name="refresh" size={22} color="#fff" />}
              </Pressable>
            </View>
            <View style={accountHeaderStyle.titleGroup}>
              <Text accessibilityRole="header" style={[localStyles.queueTitle, accountHeaderStyle.heading]}>{isAdmin ? tx("Property verification", "प्रॉपर्टी सत्यापन") : tx("Advisor review queue", "एडवाइज़र जांच सूची")}</Text>
              <Text style={localStyles.queueHint}>{isAdmin ? tx("Track reviews and assign staff.", "जांच स्थिति देखें और स्टाफ नियुक्त करें।") : tx("Review assigned properties and find past decisions.", "सौंपी गई प्रॉपर्टी जांचें और पिछले निर्णय देखें।")}</Text>
            </View>
          </View>
        </View>
        <FlatList
          ref={listRef}
          data={currentPage ? filtered.slice(0, reviewPageSize) : []}
          keyExtractor={property => property._id}
          initialNumToRender={6}
          maxToRenderPerBatch={8}
          contentContainerStyle={localStyles.queueContent}
          ListHeaderComponent={
            <View style={localStyles.queueFilters}>
              <View style={localStyles.filterToolbar}>
                <Text accessibilityRole="header" style={localStyles.filterHeading}>{isAdmin ? tx("Filter by status", "स्थिति के अनुसार फ़िल्टर") : tx("Review status", "जांच की स्थिति")}</Text>
                {!filtersExpanded && activeFilter && <Text style={localStyles.reviewMeta}>
                  {tx(activeFilter.en, activeFilter.hi)}
                </Text>}
                <Pressable accessibilityRole="button"
                  accessibilityLabel={filtersExpanded ? tx("Hide review status filters", "फ़िल्टर छिपाएं") : tx("Show review status filters", "फ़िल्टर दिखाएं")}
                  accessibilityState={{ expanded: filtersExpanded }}
                  onPress={() => setFiltersExpanded(expanded => !expanded)}
                  style={localStyles.filterChevron}>
                  <MaterialIcons name={filtersExpanded ? "expand-less" : "expand-more"} size={21} color="#14263E" />
                </Pressable>
              </View>
              {filtersExpanded && <View style={localStyles.filterOptions}>
                {reviewFilters.map(({ id, en, hi }) => (
                  <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: id === filter }}
                    style={[localStyles.filterOption, id === filter && localStyles.selectedOption]}
                    onPress={() => {
                      if (id === filter) return;
                      setFilter(id);
                      changePage([undefined]);
                    }}>
                    {id === filter && <MaterialIcons name="check" size={15} color="#14263E" />}
                    <Text style={localStyles.queueLabel}>{tx(en, hi)}</Text>
                  </Pressable>
                ))}
              </View>}
              {!!error && <Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
            </View>
          }
          ListEmptyComponent={loading ? <ActivityIndicator color="#14263E" /> : !error
            ? <Text style={localStyles.emptyQueue}>{tx("No properties match this status.", "इस स्थिति में कोई प्रॉपर्टी नहीं है।")}</Text>
            : undefined}
          renderItem={({ item: property }) => {
            const unassigned = !isAdmin && !actorId(property.assignedAdvisorId);
            const actionLabel = isAdmin ? tx("View property details and history", "प्रॉपर्टी विवरण और इतिहास देखें") : unassigned ? tx("Claim review", "जांच अपने नाम लें") : tx("Open review", "जांच खोलें");
            const sellerName = property.sellerName?.trim() ||
              (typeof property.ownerId === "object" ? property.ownerId?.name?.trim() : undefined);
            const colors = reviewAppearance[property.status] ?? neutralReview;
            const status = queueStatusLabel(property.status, isAdmin, language);
            const fallbackTitle = language === "hi"
              ? `${localizePropertyType(property.type, language)} · ${property.location.district}`
              : `${property.type} in ${property.location.district}`;
            return (
              <Pressable accessibilityRole="button" accessibilityLabel={`${actionLabel}, ${property.title || property.type}`}
                disabled={unassigned && busy} style={[localStyles.reviewCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
                onPress={() => unassigned ? void claim(property._id) : router.push({ pathname: "/verification/[id]", params: { id: property._id } })}>
                <View style={localStyles.reviewTop}>
                  <View style={localStyles.reviewIdentity}>
                    <View style={localStyles.reviewIcon}><MaterialIcons name="home-work" size={19} color="#14263E" /></View>
                    <Text style={localStyles.reviewTitle}>{property.title || fallbackTitle}</Text>
                  </View>
                  <View style={[localStyles.reviewStatusBadge, { backgroundColor: colors.badge }]}>
                    <Text style={[localStyles.reviewStatus, { color: colors.ink }]}>{status}</Text>
                  </View>
                </View>
                <View style={localStyles.reviewDetails}>
                  {(!isAdmin || sellerName) && <View style={localStyles.reviewMetaRow}>
                    <MaterialIcons name="person-outline" size={17} color="#536174" />
                    <Text style={localStyles.reviewMeta}>{tx("Seller:", "विक्रेता:")} {sellerName || (unassigned ? tx("Available after claiming", "जांच लेने के बाद दिखेगा") : tx("Name unavailable", "नाम उपलब्ध नहीं"))}</Text>
                  </View>}
                  <View style={localStyles.reviewMetaRow}>
                    <MaterialIcons name="place" size={17} color="#536174" />
                    <Text style={localStyles.reviewMeta}>
                      {[property.streetAddress, property.location.district, property.location.state, property.location.pincode]
                        .filter(Boolean).join(", ") || tx("Property address unavailable", "पता उपलब्ध नहीं")}
                    </Text>
                  </View>
                  {!!property.rejectionReason && <Text style={ui.error}>{property.rejectionReason}</Text>}
                </View>
                <View style={localStyles.reviewFooter}>
                  <Text style={localStyles.reviewPrice}>₹{property.price.toLocaleString("en-IN")}</Text>
                  <View style={localStyles.reviewFooterAction}>
                    {unassigned && <Text style={localStyles.queueLabel}>{tx("Claim review", "जांच लें")}</Text>}
                    <MaterialIcons name="chevron-right" size={21} color="#14263E" />
                  </View>
                </View>
              </Pressable>
            );
          }}
          ListFooterComponent={pageCursors.length > 1 || (currentPage && nextCursor) ? (
            <View style={localStyles.pagination}>
              <Pressable accessibilityRole="button" style={localStyles.queueFilter} disabled={loading || busy || pageCursors.length === 1}
                accessibilityState={{ disabled: loading || busy || pageCursors.length === 1 }}
                onPress={() => changePage(pageCursors.slice(0, -1))}>
                <Text style={localStyles.queueLabel}>{tx("Previous", "पिछला")}</Text>
              </Pressable>
              <Text style={localStyles.reviewMeta}>{tx(`Page ${pageCursors.length}`, `पेज ${pageCursors.length}`)}</Text>
              <Pressable accessibilityRole="button" style={localStyles.queueFilter} disabled={loading || busy || !currentPage || !nextCursor}
                accessibilityState={{ disabled: loading || busy || !currentPage || !nextCursor }}
                onPress={() => { if (nextCursor) changePage([...pageCursors, nextCursor]); }}>
                <Text style={localStyles.queueLabel}>{tx("Next", "अगला")}</Text>
              </Pressable>
            </View>
          ) : undefined}
        />
        <View pointerEvents="none">
          <AccountArtworkFooter wavesOnly hideWhileTyping={false} />
        </View>
      </View>
    );
  }

  return <WorkflowScreen title={isOwnerSide ? tx("My listings", "मेरी लिस्टिंग") : tx("Verifier review queue", "वेरिफायर जांच सूची")}>
    <View style={[ui.row, { justifyContent: "space-between", zIndex: 10 }]}>
      <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
        <Action title={tx("My dashboard", "मेरा डैशबोर्ड")} secondary onPress={() => router.push(dashboardRoutes[role])} />
        <Action title={tx("Refresh", "रीफ्रेश")} secondary onPress={() => setRevision(value => value + 1)} />
        {isOwnerSide && <Action title={tx("List a property", "प्रॉपर्टी जोड़ें")} onPress={() => router.push(role === "malikse" || user.isVerifiedIdentity ? "/listing/create" : "/kyc")} />}
      </View>
      
      <View style={{ position: "relative", zIndex: 20 }}>
        <TouchableOpacity accessibilityRole="button" onPress={() => setDropdownOpen(!dropdownOpen)} style={localStyles.dropdownToggle}>
          <Text style={localStyles.dropdownToggleText}>{tx("Status:", "स्थिति:")} {filter === "all" ? tx("All", "सभी") : localizePropertyStatus(filter, language)}</Text>
          <MaterialIcons name={dropdownOpen ? "arrow-drop-up" : "arrow-drop-down"} size={22} color="#111827" />
        </TouchableOpacity>
        {dropdownOpen && (
          <View style={[localStyles.dropdownMenu, Platform.OS === "web" && { backdropFilter: "none" } as any]}>
            {filterOptions.map(status => (
              <TouchableOpacity key={status} onPress={() => { setFilter(status); setDropdownOpen(false); }} style={[localStyles.dropdownItem, filter === status && localStyles.dropdownItemActive]}>
                <Text style={[localStyles.dropdownItemText, filter === status && localStyles.dropdownItemTextActive]}>{status === "all" ? tx("All", "सभी") : localizePropertyStatus(status, language)}</Text>
                {filter === status && <MaterialIcons name="check" size={16} color="#111827" />}
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>
    </View>
    <Text style={ui.muted}>{tx("Draft → Assigned staff review → Published. Corrections return to the seller and restart review after resubmission.", "ड्राफ्ट → स्टाफ जांच → प्रकाशन। सुधार मांगे जाने पर विक्रेता द्वारा अपडेट के बाद फिर जांच होती है।")}</Text>
    {!!error && <Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
    {loading ? <ActivityIndicator color={AppTheme.colors.primary} /> : !error && filtered.length === 0 ? <Text style={ui.text}>{tx("No properties in this queue.", "इस सूची में कोई प्रॉपर्टी नहीं है।")}</Text> : null}
    {loading ? null : filtered.map(property => {
      const assigned = actorId(property.assignedVerifierId);
      const unassigned = ["advisor", "verifier"].includes(role) && !assigned;
      const fallbackTitle = language === "hi"
        ? `${localizePropertyType(property.type, language)} · ${property.location.district}`
        : `${property.type} in ${property.location.district}`;
      return <View key={property._id} style={ui.card}>
        <Text style={ui.heading}>{property.title || fallbackTitle}</Text>
        <Text style={ui.text}>{localizePropertyStatus(property.status, language)}</Text>
        <Text style={ui.muted}>{property.location.district}, {property.location.state} · ₹{property.price.toLocaleString("en-IN")}</Text>
        {property.rejectionReason ? <Text style={ui.error}>{property.rejectionReason}</Text> : null}
        {unassigned ? <Action title={tx("Claim review", "जांच लें")} disabled={busy} onPress={() => claim(property._id)} /> : <Action title={isOwnerSide ? tx("Details and history", "विवरण और इतिहास") : tx("Open review", "जांच खोलें")} onPress={() => router.push({ pathname: "/verification/[id]", params: { id: property._id } })} />}
        {isOwnerSide &&
        (["draft", "correction_required"].includes(property.status) ||
          (property.status === "verified" &&
            !property.badges?.fullyVerified &&
            ["agent", "malikse"].includes(role) &&
            ["agent", "malikse"].includes(property.listingSource || ""))) ? (
          <Action
            title={
              property.status === "verified"
                ? tx("Edit live listing", "लाइव लिस्टिंग संपादित करें")
                : property.status === "draft"
                  ? tx("Continue listing", "लिस्टिंग पूरी करें")
                  : role === "user"
                    ? tx("Correct and resubmit", "सुधारें और फिर भेजें")
                    : tx("Edit and publish", "सुधारें और प्रकाशित करें")
            }
            secondary
            onPress={() => router.push({ pathname: "/listing/create", params: { id: property._id } })}
          />
        ) : null}
      </View>;
    })}
    {!!nextCursor && <Action title={busy ? tx("Loading…", "लोड हो रहा है…") : tx("Load more", "और देखें")} disabled={busy} onPress={loadMore} />}
  </WorkflowScreen>;
}

const localStyles = StyleSheet.create({
  reviewScreen: { flex: 1, backgroundColor: "#F5F2E9" },
  reviewHeader: { backgroundColor: "#14263E", borderBottomLeftRadius: 30, borderBottomRightRadius: 30, overflow: "hidden" },
  reviewHeaderInner: { width: "100%", maxWidth: 900, alignSelf: "center", paddingHorizontal: 20, paddingBottom: 20, gap: 14 },
  reviewToolbar: { flexDirection: "row", alignItems: "center", gap: 10 },
  queueBrand: { flex: 1 },
  headerIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#244268", alignItems: "center", justifyContent: "center" },
  queueTitle: { color: "#fff", fontFamily: "Fraunces" },
  queueHint: { color: "#E7EDF5", fontFamily: "Manrope", fontSize: 13, lineHeight: 19 },
  queueContent: { width: "100%", maxWidth: 900, alignSelf: "center", padding: 16, gap: 10 },
  pagination: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8 },
  queueFilters: { gap: 8, paddingBottom: 3 },
  queueFilter: { minHeight: 44, alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 22, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: "#FFF1C0" },
  filterToolbar: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  filterChevron: {
    marginStart: "auto", width: 44, height: 44, borderRadius: 22,
    alignItems: "center", justifyContent: "center", backgroundColor: "#FFF1C0",
  },
  filterHeading: { color: "#14263E", fontFamily: "ManropeExtraBold", fontSize: 14 },
  filterOptions: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  filterOption: {
    flexGrow: 1, flexBasis: 92, minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 4, paddingHorizontal: 8, paddingVertical: 6, borderRadius: 12,
    backgroundColor: "#fff", borderWidth: 1, borderColor: "#DEDCD5",
  },
  selectedOption: { backgroundColor: "#FFF1C0", borderColor: "#DFC052" },
  queueLabel: { color: "#14263E", fontFamily: "ManropeBold", fontSize: 13, flexShrink: 1 },
  emptyQueue: { color: "#536174", padding: 16, fontFamily: "Manrope" },
  reviewCard: { gap: 12, padding: 14, backgroundColor: "#fff", borderRadius: 18, borderWidth: 1, borderColor: "#DEDCD5" },
  reviewIcon: { width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: "#FFF1C0" },
  reviewTitle: { flexShrink: 1, color: "#14263E", fontFamily: "ManropeExtraBold", fontSize: 17 },
  reviewTop: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  reviewIdentity: { flexGrow: 1, flexShrink: 1, flexBasis: 110, flexDirection: "row", alignItems: "center", gap: 8 },
  reviewDetails: { gap: 6 },
  reviewMetaRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  reviewFooter: {
    flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center",
    gap: 8, paddingTop: 9, borderTopWidth: 1, borderTopColor: "#ECE9E0",
  },
  reviewFooterAction: { marginStart: "auto", flexDirection: "row", alignItems: "center", gap: 6 },
  reviewPrice: { color: "#14263E", fontFamily: "ManropeExtraBold", fontSize: 15 },
  reviewStatusBadge: { marginStart: "auto", maxWidth: "100%", paddingHorizontal: 9, paddingVertical: 4, borderRadius: 12, backgroundColor: "#F5F2E9" },
  reviewStatus: { color: "#254C3A", fontFamily: "ManropeBold", fontSize: 12 },
  reviewMeta: { flexShrink: 1, color: "#536174", fontFamily: "Manrope", fontSize: 13 },
  dropdownToggle: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#F2F6F9", paddingHorizontal: 18, paddingVertical: 12, borderRadius: 24, borderWidth: 1, borderColor: "#E2E8F0" },
  dropdownToggleText: { color: "#111827", fontSize: 14, fontWeight: "600" },
  dropdownMenu: { position: "absolute", top: "100%", right: 0, marginTop: 8, backgroundColor: "rgba(255,255,255,0.9)", width: 260, borderRadius: 16, padding: 8, borderWidth: 1, borderColor: "#E2E8F0", shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.1, shadowRadius: 12, elevation: 5 },
  dropdownItem: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 12, borderRadius: 12 },
  dropdownItemActive: { backgroundColor: "#F2F6F9" },
  dropdownItemText: { color: "#4B5563", fontSize: 14, fontWeight: "500" },
  dropdownItemTextActive: { color: "#111827", fontWeight: "600" }
});
