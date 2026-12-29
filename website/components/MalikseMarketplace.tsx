import AdminProfile from "./AdminProfile";
import SiteVisitBookingModal from "./SiteVisitBookingModal";
import "./ProfileWorkspace.css";
import { Link, Navigate } from "react-router-dom";
import "./SavedProperties.css";
import "./PostProperty.css";
import { formatExploreArea, type ExploreAreaUnit } from "../src/utils/exploreArea";
import "./ExplorePropertyCards.css";
import "./ExploreFilters.css";
import ExploreBudgetDropdown from "./ExploreBudgetDropdown";
import { randomUUID } from "@/web/crypto";
import * as DocumentPicker from "@/web/files";
import { MaterialIcons } from "@/web/icons";
import * as Location from "@/web/location";
import {
  useFocusEffect,
  useLocalSearchParams,
  usePathname,
  useRouter,
} from "@/web/navigation";
import { useSafeAreaInsets } from "@/web/safeArea";
import AsyncStorage from "@/web/storage";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import { BIHAR_DISTRICTS_DATA } from "../src/data/biharDistrictsData";
import {
  NEARBY_RADIUS_KM,
  distanceKm,
  ensureCandidateCoordinates,
  fetchAddressAvailability,
  hasValidCoords,
  isBiharPincode,
  isIndianPincode,
  isKnownBiharPlace,
  matchesTitleTokens,
  resolveSearchAddress,
  type AddressCandidate,
} from "../src/services/addressSearch";
import { geocodeAddress } from "../src/utils/googleMaps";
import api, { authService } from "../src/services/authService";
import { dealService } from "../src/services/dealService";
import { inquiryService } from "../src/services/inquiryService";
import { prepareUpload } from "../src/services/prepareUpload";
import {
  fetchRecommendationWithCache,
  readCachedRecommendation,
} from "../src/services/recommendationsCache";
import { fetchRegionCounts } from "../src/services/regionService";
import { userService } from "../src/services/userService";
import { useAuthStore } from "../src/store/authStore";
import { useUserListingsStore } from "../src/store/userListingsStore";
import type { Deal } from "../src/types/deal.types";
import { dashboardRoutes } from "../src/utils/accountRoutes";
import { validMapPoint, type MapFocus, type MapPoint } from "../src/utils/nativeMapHtml";
import { buildApproxAreaSummaries, type ApproxAreaSummary } from "../src/utils/maskedAreaClusters";
import AppHeader from "./AppHeader";
import AppShowcase from "./app-promo/AppShowcase";
import SellerCommissionNotice from "./SellerCommissionNotice";
import GovernmentDisclaimerCard from "./GovernmentDisclaimerCard";
import MapParcelPicker, { LatLngPoint } from "./MapParcelPicker";
import PropertyImage from "./PropertyImage";
import PropertyDetailView from "./PropertyDetailView";
import MyListingsView from "./MyListingsView";
import "./advisor/AdvisorQueue.css";
import "./chats/ChatsPage.css";
import { buildPaginationRange } from "./advisor/advisorQueueUtils";
import ChatCard from "./chats/ChatCard";
import ChatRow from "./chats/ChatRow";
import ChatStatusTiles from "./chats/ChatStatusTiles";
import ChatsToolbar from "./chats/ChatsToolbar";
import ChatTable from "./chats/ChatTable";
import ChatThreadView from "./chats/ChatThreadView";
import {
  CHATS_PAGE_SIZE,
  computeChatTabCounts,
  consolidateConversations,
  filterAndSortChats,
  getChatFilterChips,
  getVisibleChatTiles,
  isClosedThread,
  isSoldToBuyer,
  loadChatsLayoutPreference,
  saveChatsLayoutPreference,
  type ChatsChipKey,
  type ChatsLayout,
  type ChatsSortKey,
  type ChatsTabId,
} from "./chats/chatsQueueUtils";
import SearchAddressDropdown from "./SearchAddressDropdown";
import { UserProfileModal } from "./UserProfileModal";
import VerifiedPropertyMap from "./VerifiedPropertyMap";
import WebFooter from "./WebFooter";
import { FONT_BODY, FONT_DISPLAY, FONT_MONO, FONT_NUMERIC } from "../constants/typography";
import {
  PROPERTY_IMAGES,
  getFallbackPropertyPhotoUrl,
  resolvePropertyPhotoUrl,
} from "../src/utils/propertyImages";
const C = {
  bg: "#F7F4EC",
  ink: "#14263E",
  muted: "rgba(20, 38, 62, 0.62)",
  blue: "#14263E",
  sun: "#FCC61C",
  sunSoft: "#FFF1C0",
  sunDeep: "#E8AE00",
  line: "rgba(20, 38, 62, 0.08)",
  green: "#0B8A3E",
};
const font = FONT_BODY;
const fontDisplay = FONT_DISPLAY;
const fontNumeric = FONT_NUMERIC;
const fontMono = FONT_MONO;

const stripIndianDigits = (value: unknown) =>
  String(value ?? "").replace(/\D/g, "").replace(/^0+(?=\d)/, "");
const formatIndianCurrencyInput = (value: unknown): string => {
  const digits = stripIndianDigits(value);
  if (!digits) return "";
  if (digits.length <= 3) return digits;
  const last3 = digits.slice(-3);
  const rest = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${rest},${last3}`;
};
const money = (n: number) =>
  `₹${n >= 10000000 ? (n / 10000000).toFixed(2) + " Cr" : n >= 100000 ? (n / 100000).toFixed(1) + " Lakh" : Number(n || 0).toLocaleString("en-IN")}`;
const label = (p: any) =>
  p.title || `${p.type} in ${p.location?.district || ""}`;
const errorText = (e: any) => {
  if (e?.response?.status === 413) {
    return "Uploaded file exceeds the server size limit. Please upload a smaller image or PDF under 10 MB.";
  }
  return (
    e?.response?.data?.message ||
    e?.response?.data?.error ||
    e?.message ||
    "Please retry."
  );
};
const identity = (v: any) => (typeof v === "string" ? v : v?._id);
const approved = (u: any) => Boolean(u?.isVerifiedIdentity);
const types = [
  ["", "All", "domain"],
  ["flat", "Apartment", "apartment"],
  ["house", "House", "home"],
  ["land", "Plot", "landscape"],
  ["shop", "Commercial", "storefront"],
  ["office", "Office", "business"],
];
const popularDistricts = [
  "All Bihar",
  "Patna",
  "Gaya",
  "Begusarai",
  "Muzaffarpur",
  "Bhagalpur",
  "Darbhanga",
  "Vaishali",
  "Purnia",
];
function Icon({ name, color = C.blue, size = 22 }: any) {
  return <MaterialIcons name={name} size={size} color={color} />;
}
function Button({
  title,
  onPress,
  secondary = false,
  disabled = false,
  icon,
}: any) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      disabled={disabled}
      onPress={onPress}
      style={[s.button, secondary && s.secondary, disabled && { opacity: 0.5 }]}
    >
      {!!icon && <Icon name={icon} color={secondary ? C.blue : "white"} />}
      <Text style={[s.buttonText, secondary && { color: C.blue }]}>
        {title}
      </Text>
    </Pressable>
  );
}
function Tag({ children, green = false }: any) {
  return (
    <View style={[s.tag, green && { backgroundColor: "#e0f5e9" }]}>
      <Text style={[s.tagText, green && { color: C.green }]}>{children}</Text>
    </View>
  );
}
function Empty({
  title = "Nothing here yet",
  text = "New activity will appear here.",
  action,
}: any) {
  return (
    <View style={[s.panel, { alignItems: "center", padding: 32 }]}>
      <Icon name="real-estate-agent" size={40} />
      <Text style={s.h2}>{title}</Text>
      <Text style={s.muted}>{text}</Text>
      {action}
    </View>
  );
}
function Field({
  title,
  value,
  onChangeText,
  numeric = false,
  multiline = false,
  placeholder,
}: any) {
  return (
    <View style={{ flex: 1, minWidth: 140, gap: 7 }}>
      <Text style={s.fieldLabel}>{title}</Text>
      <TextInput
        accessibilityLabel={title}
        style={[
          s.input,
          multiline && { minHeight: 100, textAlignVertical: "top" },
        ]}
        value={value}
        onChangeText={onChangeText}
        keyboardType={numeric ? "decimal-pad" : "default"}
        multiline={multiline}
        placeholder={placeholder || title}
        placeholderTextColor="#8291ac"
      />
    </View>
  );
}
function useData(path: string | null, deps: any[] = [], readAllPages = false) {
  const userId = useAuthStore((s) => s.user?.id);
  const initialCached =
    path && path.startsWith("/recommendations") && !readAllPages
      ? readCachedRecommendation(path, userId)
      : null;
  const [data, setData] = useState<any>(() => (initialCached ? initialCached.data : null)),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false),
    [nextCursor, setNextCursor] = useState(() => initialCached?.nextCursor || "");
  const activePath = useRef(path);
  activePath.current = path;
  const requestVersion = useRef(0);
  const refreshController = useRef<AbortController | null>(null);
  const retryTimeoutRef = useRef<any>(null);

  const refresh = useCallback(async (isRetry: unknown = false) => {
    if (!path || activePath.current !== path) return;
    const silent = isRetry === true;
    const isRecFeed = path.startsWith("/recommendations") && !readAllPages;
    const cached = isRecFeed ? readCachedRecommendation(path, userId) : null;
    if (cached && !silent) {
      setData(cached.data);
      setNextCursor(cached.nextCursor);
    }
    refreshController.current?.abort();
    const controller = new AbortController();
    refreshController.current = controller;
    const version = ++requestVersion.current;
    const isCurrent = () => activePath.current === path && version === requestVersion.current;
    if (retryTimeoutRef.current) clearTimeout(retryTimeoutRef.current);
    if (!silent && !cached) setLoading(true);
    setError("");
    try {
      if (isRecFeed) {
        const result = await fetchRecommendationWithCache(
          path,
          userId,
          async () => {
            const response = await api.get(path, { signal: controller.signal });
            return {
              data: Array.isArray(response.data) ? response.data : [],
              nextCursor: String(response.headers?.["x-next-cursor"] || ""),
            };
          },
          { force: silent }
        );
        if (!isCurrent()) return;
        setData(result.data);
        setNextCursor(result.nextCursor);
        return;
      }

      const response = await api.get(path, { signal: controller.signal });
      if (!isCurrent()) return;
      let cursor = response.headers["x-next-cursor"] || "";
      if (!readAllPages) {
        setData(response.data);
        setNextCursor(cursor);
        return;
      }

      const rows = new Map(response.data.map((property: any) => [property._id, property]));
      const seenCursors = new Set<string>();
      const separator = path.includes("?") ? "&" : "?";
      while (cursor) {
        if (seenCursors.has(cursor)) throw new Error("Search returned a repeated page. Please retry.");
        seenCursors.add(cursor);
        const page = await api.get(`${path}${separator}cursor=${encodeURIComponent(cursor)}`, {
          signal: controller.signal,
        });
        if (!isCurrent()) return;
        for (const property of page.data) rows.set(property._id, property);
        cursor = page.headers["x-next-cursor"] || "";
      }
      setData(Array.from(rows.values()));
      setNextCursor("");
    } catch (e: any) {
      if (!isCurrent()) return;
      const msg = errorText(e);
      // Auto-retry once after 1.5s if temporary startup or network glitch
      if (!silent && (msg === "Network Error" || e?.response?.status === 503)) {
        if (retryTimeoutRef.current) clearTimeout(retryTimeoutRef.current);
        retryTimeoutRef.current = setTimeout(() => {
          void refresh(true);
        }, 1500);
      } else if (!cached) {
        setError(msg);
      }
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [path, readAllPages, userId, ...deps]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
      return () => {
        requestVersion.current++;
        refreshController.current?.abort();
        if (retryTimeoutRef.current) clearTimeout(retryTimeoutRef.current);
      };
    }, [refresh]),
  );
  useEffect(() => {
    setData(null);
    return () => {
      if (retryTimeoutRef.current) clearTimeout(retryTimeoutRef.current);
    };
  }, [path, ...deps]);
  const loadMore = async () => {
    if (!path || !nextCursor || loading) return;
    const version = ++requestVersion.current;
    const isCurrent = () => activePath.current === path && version === requestVersion.current;
    setLoading(true);
    try {
      const response = await api.get(
        path +
        (path.includes("?") ? "&" : "?") +
        "cursor=" +
        encodeURIComponent(nextCursor),
      );
      if (!isCurrent()) return;
      setData((old: any[]) => [
        ...old,
        ...response.data.filter(
          (p: any) => !old.some((item) => item._id === p._id),
        ),
      ]);
      setNextCursor(response.headers["x-next-cursor"] || "");
    } catch (e) {
      if (isCurrent()) setError(errorText(e));
    } finally {
      if (isCurrent()) setLoading(false);
    }
  };
  return { data, error, loading, refresh, setData, nextCursor, loadMore };
}
function useAction() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return {
    busy,
    error,
    clearError: () => setError(""),
    run: async (fn: () => Promise<any>) => {
      setBusy(true);
      setError("");
      try {
        await fn();
      } catch (e) {
        setError(errorText(e));
      } finally {
        setBusy(false);
      }
    },
  };
}
function ErrorBox({ text, onRetry }: any) {
  if (!text) return null;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: "#fee2e2", borderRadius: 12, paddingHorizontal: 16, paddingVertical: 10, borderWidth: 1, borderColor: "#fecaca", gap: 10 }}>
      <Text accessibilityRole="alert" style={[s.error, { flex: 1, backgroundColor: "transparent", borderWidth: 0, padding: 0 }]}>
        {text}
      </Text>
      {!!onRetry && (
        <TouchableOpacity
          onPress={onRetry}
          style={{
            paddingVertical: 5,
            paddingHorizontal: 14,
            backgroundColor: "#b91c1c",
            borderRadius: 8,
          }}
          activeOpacity={0.8}
        >
          <Text style={{ fontSize: 12, fontWeight: "700", color: "#ffffff", fontFamily: font }}>
            Retry
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
}
function useGate() {
  const user = useAuthStore((x) => x.user),
    router = useRouter(),
    path = usePathname();
  return (kyc = false) => {
    if (!user) {
      router.push({
        pathname: "/(auth)/login",
        params: { returnTo: path },
      } as any);
      return false;
    }
    if (kyc && !approved(user)) {
      router.push({ pathname: "/kyc", params: { returnTo: path } } as any);
      return false;
    }
    return true;
  };
}
export function MarketplaceShell({
  title,
  subtitle,
  children,
  back = false,
  fullBleed = false,
}: any) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;

  return (
    <KeyboardAvoidingView
      style={s.root}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <AppHeader showBack={false} />

      <ScrollView
        testID="marketplace-page-scroll"
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1, justifyContent: "space-between" }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={fullBleed ? { flex: 1 } : undefined}>
          {fullBleed ? (
            <View style={{ flex: 1 }}>
              {children}
            </View>
          ) : (
            <View
              style={[
                s.scroll,
                !isDesktop && {
                  paddingHorizontal: Math.max(14, insets.left || 0),
                  paddingTop: 14,
                  paddingBottom: 24,
                },
              ]}
            >
              <View style={s.content}>
                {!!title && (
                  <View style={{ gap: 6 }}>
                    <Text style={[s.h1, !isDesktop && { fontSize: 22, lineHeight: 28 }]}>{title}</Text>
                    {!!subtitle && <Text style={s.muted}>{subtitle}</Text>}
                  </View>
                )}
                {children}
              </View>
            </View>
          )}
        </View>
        <WebFooter />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
function Protected({ children, kyc = false }: any) {
  const user = useAuthStore((x) => x.user),
    gate = useGate();
  if (!user || (kyc && !approved(user)))
    return (
      <Empty
        title={
          !user
            ? "Your next step starts here"
            : "Complete identity verification"
        }
        text={
          !user
            ? "Browse freely. Sign in to save properties and manage your account."
            : "Approved KYC is required to sell, make an offer or contact assigned staff."
        }
        action={
          <Button
            title={!user ? "Sign in / Register" : "Continue to KYC"}
            onPress={() => gate(kyc)}
          />
        }
      />
    );
  return children;
}
function PropertyCard({
  property: p,
  compact = false,
  horizontal = false,
  freshTag,
  onSaved,
  initiallySaved = false,
  distanceLabel,
  areaLabel,
  style,
}: any) {
  const isAgent = p?.listingSource === "agent";
  const isMalikSe = p?.listingSource === "malikse";
  const topBadge = isMalikSe
    ? { text: "Posted by MalikSe", icon: "verified-user", bg: "#14263E", color: "#FCC61C" }
    : isAgent
      ? { text: "Posted by Agent", icon: "badge", bg: "#E6F0FD", color: "#1F5FBF" }
      : { text: "MalikSe Reviewed", icon: "verified-user", bg: "rgba(255, 255, 255, 0.96)", color: "#0B8A3E" };
  const router = useRouter(),
    user = useAuthStore((x) => x.user),
    gate = useGate(),
    action = useAction(),
    [saved, setSaved] = useState(initiallySaved),
    [cardHovered, setCardHovered] = useState(false);

  const openProperty = () => {
    if (p?._id) {
      void api.post(`/recommendations/${p._id}/activity`, { kind: "view" }).catch(() => { });
      const storageKey = `marketplace_preferences_${user?.id || "guest"}`;
      AsyncStorage.getItem(storageKey).then((raw) => {
        let parsed: any = {};
        try { if (raw) parsed = JSON.parse(raw); } catch { }
        const dist = p.location?.district;
        const pType = p.type;
        const recentDistricts = Array.from(
          new Set([dist, ...(parsed.recentDistricts || [])])
        ).filter(Boolean).slice(0, 6);
        const recentTypes = Array.from(
          new Set([pType, ...(parsed.recentTypes || [])])
        ).filter(Boolean).slice(0, 6);
        const updated = {
          ...parsed,
          district: dist || parsed.district,
          type: pType || parsed.type,
          recentDistricts,
          recentTypes,
          lastViewedAt: Date.now(),
        };
        AsyncStorage.setItem(storageKey, JSON.stringify(updated)).catch(() => { });
      }).catch(() => { });
    }
    router.push(`/property/${p._id}` as any);
  };

  const toggleSave = (e?: any) => {
    e?.stopPropagation?.();
    if (gate()) {
      void action.run(async () => {
        const result = await userService.toggleWishlist(p._id);
        setSaved(result.isWishlisted);
        if (result.isWishlisted)
          void api
            .post(`/recommendations/${p._id}/activity`, {
              kind: "save",
            })
            .catch(() => { });
        onSaved?.();
      });
    }
  };

  const areaSqFt = Number(p.sellableArea || p.totalArea || 0);
  const perSqFt = areaSqFt > 0 && p.price > 0 ? Math.round(p.price / areaSqFt) : 0;
  const typeLabel =
    p.type === "flat"
      ? "Apartment"
      : p.type === "land"
        ? "Plot / Land"
        : p.type === "house"
          ? "House"
          : p.type === "shop"
            ? "Commercial"
            : p.type === "office"
              ? "Office"
              : p.type || "Property";

  if (horizontal) {
    return (
      <Pressable
        onPress={openProperty}
        style={({ hovered }: any) => [
          s.card,
          {
            flexDirection: "row",
            padding: 13,
            gap: 12,
            alignItems: "stretch",
            borderRadius: 18,
          },
          Platform.OS === "web" && ({
            transition: "transform 0.22s cubic-bezier(.2,.7,.2,1), box-shadow 0.22s, border-color 0.22s",
            ...(hovered ? { transform: [{ translateY: -3 }], borderColor: "rgba(252,198,28,0.65)", boxShadow: "0 1px 0 rgba(20,38,62,.05), 0 22px 38px -18px rgba(20,38,62,.32)" } : {}),
          } as any),
          style,
        ]}
      >
        <View
          testID="fresh-listing-photo"
          style={{
            minHeight: 124,
            borderRadius: 14,
            overflow: "hidden",
            backgroundColor: "#E9E4D5",
            flexShrink: 0,
            position: "relative",
          }}
        >
          <PropertyImage
            source={{ uri: resolvePropertyPhotoUrl(p) }}
            fallbackUri={getFallbackPropertyPhotoUrl(p)}
            thumbnailWidth={400}
            isPublic
            style={StyleSheet.absoluteFill}
            resizeMode="cover"
          />
          <View
            style={{
              position: "absolute",
              top: 8,
              left: 8,
              backgroundColor: "#FCC61C",
              paddingHorizontal: 9,
              paddingVertical: 3,
              borderRadius: 999,
            }}
          >
            <Text style={{ fontFamily: font, fontSize: 10.5, fontWeight: "800", color: "#14263E" }}>
              {freshTag || "New"}
            </Text>
          </View>
        </View>

        <View style={{ flex: 1, minWidth: 0, justifyContent: "space-between", paddingVertical: 1, gap: 8 }}>
          <View style={{ gap: 4 }}>
            <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
              <Text style={{ fontFamily: font, fontSize: 15, fontWeight: "800", color: "#14263E", flex: 1, lineHeight: 20 }} numberOfLines={2}>
                {label(p)}
              </Text>
              <Pressable
                accessibilityLabel={saved ? "Remove from wishlist" : "Save property"}
                disabled={action.busy}
                onPress={toggleSave}
                style={{
                  width: 32,
                  height: 32,
                  flexShrink: 0,
                  borderRadius: 16,
                  backgroundColor: saved ? "#FCC61C" : "#F7F4EC",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name={saved ? "favorite" : "favorite-border"} size={16} color="#14263E" />
              </Pressable>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Icon name="location-on" size={13} color="rgba(20, 38, 62, 0.55)" />
              <Text style={{ fontFamily: font, fontSize: 12.5, fontWeight: "600", color: "#536174", flex: 1, minWidth: 0 }} numberOfLines={1}>
                {[p.location?.district, p.location?.state].filter(Boolean).join(", ") || "Location unavailable"}
              </Text>
            </View>
          </View>

          <View style={{ gap: 4, paddingTop: 7, borderTopWidth: 1, borderTopColor: "#EEECE6" }}>
            <Text style={{ fontFamily: font, fontSize: 19, fontWeight: "800", color: "#14263E", letterSpacing: -0.4 }}>
              {money(p.price)}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 5 }}>
              <Text style={{ fontFamily: font, fontSize: 12, fontWeight: "700", color: "#536174" }}>
                {typeLabel}{areaSqFt > 0 ? ` · ${areaSqFt.toLocaleString("en-IN")} sq.ft` : ""}
              </Text>
              {p.negotiable && (
                <Text style={{ fontFamily: font, fontSize: 11, fontWeight: "700", color: "#755500", backgroundColor: "#FFF1C0", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 }}>
                  Negotiable
                </Text>
              )}
              {(isAgent || isMalikSe) && (
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 4,
                    backgroundColor: isMalikSe ? "#14263E" : "#E6F0FD",
                    borderWidth: 1,
                    borderColor: isMalikSe ? "#14263E" : "#BFD5F8",
                    paddingHorizontal: 7,
                    paddingVertical: 2,
                    borderRadius: 999,
                  }}
                >
                  <Icon
                    name={topBadge.icon}
                    size={11}
                    color={topBadge.color}
                  />
                  <Text style={{ fontFamily: font, fontSize: 11, fontWeight: "700", color: topBadge.color }}>
                    {topBadge.text}
                  </Text>
                </View>
              )}
            </View>
          </View>
        </View>
      </Pressable>
    );
  }

  return (
    <View
      {...(Platform.OS === "web"
        ? ({ onMouseEnter: () => setCardHovered(true), onMouseLeave: () => setCardHovered(false) } as any)
        : {})}
      style={[
        s.card,
        compact && { flexDirection: "row" },
        Platform.OS === "web" && ({
          transition: "transform 0.22s cubic-bezier(.2,.7,.2,1), box-shadow 0.22s, border-color 0.22s",
          ...(cardHovered ? { transform: [{ translateY: -4 }], borderColor: "rgba(252,198,28,0.65)", boxShadow: "0 1px 0 rgba(20,38,62,.05), 0 24px 42px -18px rgba(20,38,62,.34)" } : {}),
        } as any),
        style,
      ]}
    >
      <Pressable
        style={compact ? { width: 120, minHeight: 136 } : s.photo}
        onPress={openProperty}
      >
        <PropertyImage
          source={{ uri: resolvePropertyPhotoUrl(p) }}
          fallbackUri={getFallbackPropertyPhotoUrl(p)}
          thumbnailWidth={compact ? 400 : 600}
          isPublic
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
        />
        {!compact && (
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              top: 0,
              right: 0,
              bottom: 0,
              left: 0,
              ...(Platform.OS === "web"
                ? { backgroundImage: "linear-gradient(to top, rgba(20,38,62,0.58) 0%, rgba(20,38,62,0.06) 52%, rgba(20,38,62,0.14) 100%)" }
                : { backgroundColor: "rgba(20,38,62,0.1)" }),
            } as any}
          />
        )}
        <View style={s.imageTags}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              backgroundColor: topBadge.bg,
              paddingHorizontal: 9,
              paddingVertical: 4,
              borderRadius: 999,
              borderWidth: isAgent ? 1 : 0,
              borderColor: "#BFD5F8",
              ...Platform.select({ web: { boxShadow: "0 2px 8px rgba(20,38,62,0.14)" } }),
            }}
          >
            <Icon name={topBadge.icon} size={13} color={topBadge.color} />
            <Text style={{ fontFamily: font, fontSize: 12, fontWeight: "800", color: topBadge.color }}>
              {topBadge.text}
            </Text>
          </View>
        </View>

        {!compact && (
          <>
            <Pressable
              accessibilityLabel={saved ? "Remove from wishlist" : "Save property"}
              disabled={action.busy}
              onPress={toggleSave}
              style={{
                position: "absolute",
                top: 14,
                right: 14,
                width: 40,
                height: 40,
                borderRadius: 20,
                backgroundColor: saved ? "#FCC61C" : "rgba(255, 255, 255, 0.94)",
                alignItems: "center",
                justifyContent: "center",
                ...Platform.select({ web: { boxShadow: "0 4px 12px rgba(20,38,62,0.2)" } }),
              }}
            >
              <Icon name={saved ? "favorite" : "favorite-border"} size={18} color="#14263E" />
            </Pressable>

            <View
              style={{
                position: "absolute",
                bottom: 14,
                left: 14,
                backgroundColor:
                  p.listingSource === "malikse"
                    ? "#14263E"
                    : p.listingSource === "agent"
                      ? "#E6F0FD"
                      : "#FCC61C",
                paddingHorizontal: 12,
                paddingVertical: 5,
                borderRadius: 999,
                borderWidth: p.listingSource === "agent" ? 1 : 0,
                borderColor: "#BFD5F8",
              }}
            >
              <Text
                style={{
                  fontFamily: fontMono,
                  fontSize: 12,
                  fontWeight: "800",
                  letterSpacing: 0.1,
                  color:
                    p.listingSource === "malikse"
                      ? "#FCC61C"
                      : p.listingSource === "agent"
                        ? "#1F5FBF"
                        : "#14263E",
                }}
              >
                {p.listingSource === "malikse"
                  ? "Posted by MalikSe"
                  : p.listingSource === "agent"
                    ? "Independent Agent"
                    : "Owner listing"}
              </Text>
            </View>
          </>
        )}
      </Pressable>

      <View style={[s.cardBody, compact && { flex: 1 }]}>
        <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
          <Text style={s.price}>{money(p.price)}</Text>
          {perSqFt > 0 ? (
            <Text style={{ fontFamily: fontNumeric, fontSize: 12.5, fontWeight: "600", color: "rgba(20, 38, 62, 0.55)" }}>
              ₹{perSqFt.toLocaleString("en-IN")}/sq.ft
            </Text>
          ) : compact ? (
            <Pressable
              accessibilityLabel={saved ? "Remove from wishlist" : "Save property"}
              disabled={action.busy}
              onPress={toggleSave}
            >
              <Icon name={saved ? "favorite" : "favorite-border"} color="#14263E" />
            </Pressable>
          ) : null}
        </View>

        <Pressable onPress={openProperty}>
          <Text style={s.cardTitle} numberOfLines={1}>{label(p)}</Text>
        </Pressable>

        {compact && (isAgent || isMalikSe) && (
          <View
            style={{
              alignSelf: "flex-start",
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              backgroundColor: topBadge.bg,
              borderWidth: isAgent ? 1 : 0,
              borderColor: "#BFD5F8",
              paddingHorizontal: 7,
              paddingVertical: 2,
              borderRadius: 999,
            }}
          >
            <Icon name={topBadge.icon} size={11} color={topBadge.color} />
            <Text style={{ fontFamily: font, fontSize: 11, fontWeight: "700", color: topBadge.color }}>
              {topBadge.text}
            </Text>
          </View>
        )}

        <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
          <Icon name="location-on" size={14} color="rgba(20, 38, 62, 0.55)" />
          <Text style={s.muted} numberOfLines={1}>
            {p.location?.district}, {p.location?.state || "Bihar"}
            {distanceLabel ? ` · ${distanceLabel}` : ""}
          </Text>
        </View>

        <View
          style={{
            marginTop: 4,
            paddingTop: 10,
            borderTopWidth: 1,
            borderTopColor: "rgba(20, 38, 62, 0.08)",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Icon name="category" size={13} color="rgba(20, 38, 62, 0.55)" />
            <Text style={{ fontFamily: font, fontSize: 12.5, fontWeight: "700", color: "#14263E" }}>
              {typeLabel}
            </Text>
          </View>
          {Number(p.bedrooms) > 0 && (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Icon name="bed" size={13} color="rgba(20, 38, 62, 0.55)" />
              <Text style={{ fontFamily: font, fontSize: 12.5, fontWeight: "700", color: "#14263E" }}>
                {p.bedrooms} Beds
              </Text>
            </View>
          )}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Icon name="square-foot" size={13} color="rgba(20, 38, 62, 0.55)" />
            <Text style={{ fontFamily: font, fontSize: 12.5, fontWeight: "700", color: "#14263E" }}>
              {areaLabel ?? (areaSqFt > 0 ? `${areaSqFt.toLocaleString("en-IN")} sq.ft` : "Area unavailable")}
            </Text>
          </View>
        </View>
        <ErrorBox text={action.error} />
      </View>
    </View>
  );
}

const sSlide = StyleSheet.create({
  carouselContainer: {
    position: "relative",
    width: "100%",
    overflow: "visible",
  },
  scrollContent: {
    flexDirection: "row",
    gap: 22,
    paddingVertical: 8,
    paddingHorizontal: 2,
    alignItems: "stretch",
  },
  floatingArrowBtn: {
    position: "absolute",
    top: "44%",
    marginTop: -22,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#FFFFFF",
    borderWidth: 1.5,
    borderColor: "rgba(20, 38, 62, 0.1)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 40,
    boxShadow: "0 10px 24px rgba(20, 38, 62, 0.16)",
    elevation: 8,
    cursor: "pointer" as any,
  },
  floatingArrowBtnHover: {
    backgroundColor: "#FCC61C",
    borderColor: "#FCC61C",
    transform: [{ scale: 1.06 }],
  },
  headerRefreshBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingVertical: 7,
    paddingHorizontal: 13,
    borderRadius: 999,
    backgroundColor: "#FFF1C0",
    borderWidth: 1,
    borderColor: "rgba(232, 174, 0, 0.35)",
    cursor: "pointer" as any,
  },
  headerRefreshText: {
    fontFamily: font,
    fontSize: 12.5,
    fontWeight: "800",
    color: "#14263E",
  },
});

function deduplicateProperties(rawList: any[], typeFilter?: string) {
  const seenKeys = new Set<string>();
  const deduplicatedList: any[] = [];
  for (const p of rawList || []) {
    if (!p?._id) continue;
    const key = `${(p.title || "").trim().toLowerCase()}|${(p.location?.district || "").trim().toLowerCase()}|${p.price || 0}`;
    if (!seenKeys.has(p._id) && !seenKeys.has(key)) {
      seenKeys.add(p._id);
      seenKeys.add(key);
      deduplicatedList.push(p);
    }
  }
  return deduplicatedList.filter((p: any) => !typeFilter || p.type === typeFilter);
}

function SectionHeading({
  eyebrow,
  title,
  sub,
  right,
}: {
  eyebrow?: string;
  title: string;
  sub?: string;
  right?: React.ReactNode;
}) {
  const { width } = useWindowDimensions();
  const isCompact = width < 640;
  return (
    <View
      style={{
        flexDirection: isCompact ? "column" : "row",
        alignItems: isCompact ? "stretch" : "flex-end",
        justifyContent: "space-between",
        gap: isCompact ? 10 : 14,
        flexWrap: isCompact ? "nowrap" : "wrap",
      }}
    >
      <View style={isCompact ? { width: "100%", gap: 4 } : { flex: 1, minWidth: 220, gap: 4 }}>
        {!!eyebrow && (
          <Text
            style={{
              fontFamily: fontMono,
              fontSize: isCompact ? 11 : 11.5,
              fontWeight: "800",
              letterSpacing: 1.6,
              color: "rgba(20, 38, 62, 0.5)",
              textTransform: "uppercase",
            }}
          >
            {eyebrow}
          </Text>
        )}
        <Text
          numberOfLines={isCompact ? 1 : undefined}
          adjustsFontSizeToFit={isCompact}
          style={{
            fontFamily: fontDisplay,
            fontSize: isCompact ? 23 : 32,
            lineHeight: isCompact ? 29 : 37,
            fontWeight: "600",
            color: "#14263E",
            letterSpacing: -0.5,
          }}
        >
          {title}
        </Text>
        {!!sub && (
          <Text
            style={{
              fontFamily: font,
              fontSize: isCompact ? 13.5 : 14.5,
              lineHeight: isCompact ? 20 : 22,
              fontWeight: "500",
              color: "rgba(20, 38, 62, 0.65)",
              maxWidth: isCompact ? "100%" : 560,
            }}
          >
            {sub}
          </Text>
        )}
      </View>
      {!!right && (isCompact ? <View style={{ width: "100%" }}>{right}</View> : right)}
    </View>
  );
}

function ViewAllPill({ onPress, labelText = "View all" }: { onPress: () => void; labelText?: string }) {
  return (
    <Pressable
      onPress={onPress}
      style={{ flexDirection: "row", alignItems: "center", gap: 7 }}
    >
      <Text style={{ fontFamily: font, fontSize: 13.5, fontWeight: "800", color: "#14263E" }}>
        {labelText}
      </Text>
      <View
        style={{
          width: 28,
          height: 28,
          borderRadius: 14,
          backgroundColor: "#FCC61C",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon name="chevron-right" size={17} color="#14263E" />
      </View>
    </Pressable>
  );
}

function PropertySlideRow({
  eyebrow,
  title,
  sub,
  badge,
  feed,
  typeFilter,
  headerRight,
  onRefresh,
  fitCards = false,
  emptyTitle = "Properties are on their way",
  emptyText = "Verified listings will appear here as they become available.",
}: {
  eyebrow?: string;
  title: string;
  sub: string;
  badge?: string;
  feed: any;
  typeFilter?: string;
  headerRight?: React.ReactNode;
  onRefresh?: () => void;
  fitCards?: boolean;
  emptyTitle?: string;
  emptyText?: string;
}) {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const scrollRef = useRef<ScrollView>(null);
  const scrollOffset = useRef(0);
  const [containerWidth, setContainerWidth] = useState(0);
  const [contentWidth, setContentWidth] = useState(0);

  const gap = fitCards ? 16 : 22;
  const visibleCards = width >= 1020 ? 3 : width >= 700 ? 2 : 1;
  const trackWidth = Math.max(0, containerWidth - 4);
  const fittedWidth = visibleCards === 1
    ? Math.min(trackWidth * 0.9, 360)
    : (trackWidth - gap * (visibleCards - 1)) / visibleCards;
  const cardWidth = fitCards && trackWidth > 0
    ? Math.floor(fittedWidth)
    : width > 1100 ? 372 : width > 768 ? 330 : 292;
  const slideStep = cardWidth + gap;

  const properties = deduplicateProperties(feed?.data || [], typeFilter).slice(0, 24);

  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(properties.length >= 4);

  useEffect(() => {
    scrollOffset.current = 0;
    if (scrollRef.current) {
      if (typeof (scrollRef.current as any).scrollTo === "function") {
        (scrollRef.current as any).scrollTo({ x: 0, animated: false });
      }
    }
    setCanScrollLeft(false);
  }, [typeFilter]);

  useEffect(() => {
    if (contentWidth > 0 && containerWidth > 0) {
      setCanScrollRight(
        contentWidth > containerWidth + 10 &&
        scrollOffset.current + containerWidth < contentWidth - 10
      );
      setCanScrollLeft(scrollOffset.current > 10);
    } else if (properties.length > 0) {
      const estimatedWidth = properties.length * slideStep;
      if (containerWidth > 0) {
        setCanScrollRight(estimatedWidth > containerWidth + 10);
      }
    }
  }, [properties.length, containerWidth, contentWidth, slideStep]);

  const slide = (direction: "left" | "right") => {
    const maxScroll = Math.max(0, contentWidth - containerWidth);
    const delta = direction === "left" ? -slideStep : slideStep;
    const current = scrollOffset.current;
    let target = direction === "left" ? Math.max(0, current + delta) : current + delta;
    if (maxScroll > 0) {
      target = Math.min(maxScroll, Math.max(0, target));
    } else {
      target = Math.max(0, target);
    }
    scrollOffset.current = target;
    const animated = typeof window === "undefined" || !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (scrollRef.current) {
      if (typeof (scrollRef.current as any).scrollTo === "function") {
        (scrollRef.current as any).scrollTo({ x: target, animated });
      } else {
        const node = (scrollRef.current as any)?.getScrollableNode?.() || scrollRef.current;
        if (node && typeof node.scrollTo === "function") {
          node.scrollTo({ left: target, behavior: animated ? "smooth" : "auto" });
        }
      }
    }

    setCanScrollLeft(target > 10);
    if (maxScroll > 0) {
      setCanScrollRight(target < maxScroll - 10);
    }
  };

  const onScroll = (e: any) => {
    const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
    const x = contentOffset.x;
    scrollOffset.current = x;
    setCanScrollLeft(x > 10);
    setCanScrollRight(x + layoutMeasurement.width < contentSize.width - 15);
  };

  const buttonSideOffset = width > 1240 ? -14 : 6;
  const showMobileArrows = fitCards && width < 640 && properties.length > 1;

  return (
    <View style={{ gap: 22, position: "relative" }}>
      <SectionHeading
        eyebrow={eyebrow}
        title={title}
        sub={sub}
        right={
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: width < 640 && !!onRefresh ? "space-between" : "flex-end",
              width: width < 640 ? "100%" : undefined,
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            {!!badge && (
              <View
                style={{
                  backgroundColor: "#FFF1C0",
                  paddingHorizontal: 12,
                  paddingVertical: 5,
                  borderRadius: 999,
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: "800", color: "#14263E", fontFamily: font }}>
                  {badge}
                </Text>
              </View>
            )}
            {!!onRefresh && (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Refresh recommendations"
                onPress={onRefresh}
                style={sSlide.headerRefreshBtn}
                activeOpacity={0.75}
              >
                <MaterialIcons name="refresh" size={16} color="#14263E" />
                <Text style={sSlide.headerRefreshText}>Refresh</Text>
              </TouchableOpacity>
            )}
            {fitCards && !showMobileArrows && properties.length > 1 && (
              <div className="home-trending-controls" role="group" aria-label="Popular properties carousel">
                <button type="button" aria-label="Previous popular property" disabled={!canScrollLeft} onClick={() => slide("left")}>
                  <MaterialIcons name="chevron-left" size={21} color="#14263E" />
                </button>
                <button type="button" aria-label="Next popular property" disabled={!canScrollRight} onClick={() => slide("right")}>
                  <MaterialIcons name="chevron-right" size={21} color="#14263E" />
                </button>
              </div>
            )}
            {headerRight || (width >= 640 && (
              <ViewAllPill onPress={() => router.push("/search")} />
            ))}
          </View>
        }
      />

      {feed?.loading ? (
        <ActivityIndicator color="#14263E" style={{ padding: 28 }} />
      ) : feed?.error ? (
        <ErrorBox text={feed.error} onRetry={feed.refresh} />
      ) : !properties.length ? (
        <Empty title={emptyTitle} text={emptyText} />
      ) : (
        <View style={sSlide.carouselContainer}>
          {showMobileArrows && (
            <div className="home-trending-controls home-trending-mobile-controls" role="group" aria-label="Popular properties carousel">
              <button type="button" aria-label="Previous popular property" disabled={!canScrollLeft} onClick={() => slide("left")}>
                <MaterialIcons name="chevron-left" size={21} color="#14263E" />
              </button>
              <button type="button" aria-label="Next popular property" disabled={!canScrollRight} onClick={() => slide("right")}>
                <MaterialIcons name="chevron-right" size={21} color="#14263E" />
              </button>
            </div>
          )}
          {/* Floating Left Slide Button */}
          {!fitCards && canScrollLeft && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Slide ${title} left`}
              onPress={() => slide("left")}
              style={({ hovered }: any) => [
                sSlide.floatingArrowBtn,
                { left: buttonSideOffset },
                hovered && sSlide.floatingArrowBtnHover,
              ]}
            >
              <MaterialIcons name="chevron-left" size={28} color="#14263E" />
            </Pressable>
          )}

          {/* Floating Right Slide Button */}
          {!fitCards && canScrollRight && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Slide ${title} right`}
              onPress={() => slide("right")}
              style={({ hovered }: any) => [
                sSlide.floatingArrowBtn,
                { right: buttonSideOffset },
                hovered && sSlide.floatingArrowBtnHover,
              ]}
            >
              <MaterialIcons name="chevron-right" size={28} color="#14263E" />
            </Pressable>
          )}

          {/* Single-Row Horizontal Scroll Track */}
          <ScrollView
            ref={scrollRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            onScroll={onScroll}
            scrollEventThrottle={16}
            onLayout={(e) => {
              const w = e.nativeEvent.layout.width;
              setContainerWidth(w);
              if (contentWidth > 0) {
                setCanScrollRight(
                  contentWidth > w + 10 && scrollOffset.current + w < contentWidth - 10
                );
              }
            }}
            onContentSizeChange={(w) => {
              setContentWidth(w);
              if (containerWidth > 0) {
                setCanScrollRight(
                  w > containerWidth + 10 && scrollOffset.current + containerWidth < w - 10
                );
              }
            }}
            contentContainerStyle={[
              sSlide.scrollContent,
              fitCards && { gap },
              Platform.OS === "web" &&
              ({
                willChange: "transform",
                transform: "translateZ(0)",
              } as any),
            ]}
          >
            {properties.map((p: any) => (
              <View
                key={p._id}
                style={{
                  width: cardWidth,
                  flexShrink: 0,
                }}
              >
                <PropertyCard property={p} style={{ flex: 1 }} />
              </View>
            ))}
          </ScrollView>
        </View>
      )}
    </View>
  );
}

const SEARCH_KEYWORD_PREF_RE = /^(plot|plots|land|zameen|flat|flats|apartment|house|houses|home|villa|shop|shops|commercial|office|bhk|\d+bhk)(\s+.*)?$/i;
function isCleanDistrictPref(value?: string): boolean {
  const clean = String(value || "").trim();
  if (clean.length < 2 || clean.length > 40) return false;
  if (clean.toLowerCase() === "all bihar" || clean.toLowerCase() === "rps") return false;
  if (/[,#0-9]|https?:/i.test(clean)) return false;
  if (SEARCH_KEYWORD_PREF_RE.test(clean)) return false;
  return true;
}

export function HomeScreen() {
  const user = useAuthStore((x) => x.user),
    router = useRouter(),
    [query, setQuery] = useState(""),
    [locationInput, setLocationInput] = useState(""),
    [type, setType] = useState(""),
    [focusedField, setFocusedField] = useState<"location" | "query" | null>(null),
    [prefs, setPrefs] = useState<any>({}),
    [refreshSeed, setRefreshSeed] = useState(() => Date.now());
  const [homeDropdownOpen, setHomeDropdownOpen] = useState(false);
  const [homeSuggestions, setHomeSuggestions] = useState<AddressCandidate[]>([]);
  const [homeSuggesting, setHomeSuggesting] = useState(false);
  const [homeSuggestionsQuery, setHomeSuggestionsQuery] = useState("");
  const [homeNearby, setHomeNearby] = useState<MapFocus>();
  const [resolvingHomeSearch, setResolvingHomeSearch] = useState(false);
  const [homeSearchSubmitted, setHomeSearchSubmitted] = useState(false);
  const [debouncedHomeQuery, setDebouncedHomeQuery] = useState("");
  const [debouncedHomeLocation, setDebouncedHomeLocation] = useState("");
  const homeScrollRef = useRef<number | null>(null);
  const scrollToHomeResults = useCallback(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    if (homeScrollRef.current !== null) cancelAnimationFrame(homeScrollRef.current);
    homeScrollRef.current = requestAnimationFrame(() => {
      homeScrollRef.current = requestAnimationFrame(() => {
        homeScrollRef.current = null;
        const target = document.getElementById("home-search-results");
        if (!target) return;
        const reduceMotion =
          typeof window !== "undefined" &&
          window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
        target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
      });
    });
  }, []);
  useEffect(() => {
    return () => {
      if (homeScrollRef.current !== null) cancelAnimationFrame(homeScrollRef.current);
    };
  }, []);
  const popularFrame = useRef<number | null>(null);
  const popularSpeed = useRef(0);
  const stopPopularScroll = useCallback(() => {
    if (popularFrame.current !== null) cancelAnimationFrame(popularFrame.current);
    popularFrame.current = null;
  }, []);
  useEffect(() => stopPopularScroll, [stopPopularScroll]);

  const handlePopularHover = (event: React.PointerEvent<HTMLDivElement>) => {
    const viewport = event.currentTarget;
    if (event.pointerType !== "mouse" || event.buttons ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      stopPopularScroll();
      return;
    }
    const { left, width } = viewport.getBoundingClientRect();
    const edge = Math.min(85, width / 4);
    const offset = event.clientX - left;
    const strength = offset < edge ? -(edge - offset) / edge
      : offset > width - edge ? (offset - width + edge) / edge : 0;
    if (!strength || viewport.scrollWidth <= viewport.clientWidth) {
      stopPopularScroll();
      return;
    }
    popularSpeed.current = Math.sign(strength) * (60 + 240 * Math.min(1, Math.abs(strength)));
    if (popularFrame.current !== null) return;

    let lastTime = performance.now();
    let remainder = 0;
    const slide = (time: number) => {
      remainder += popularSpeed.current * Math.min(32, Math.max(0, time - lastTime)) / 1000;
      lastTime = time;
      const delta = Math.trunc(remainder);
      remainder -= delta;
      const before = viewport.scrollLeft;
      viewport.scrollLeft += delta;
      if (delta && viewport.scrollLeft === before) {
        popularFrame.current = null;
        return;
      }
      popularFrame.current = requestAnimationFrame(slide);
    };
    popularFrame.current = requestAnimationFrame(slide);
  };
  const homeKnownPointsRef = useRef<MapPoint[]>([]);
  const homeKnownKeysRef = useRef<Set<string>>(new Set());
  const homePickedRef = useRef<{ query: string; candidate: AddressCandidate } | null>(null);
  const homeResolveControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    void fetchRegionCounts({ state: "Bihar" }).catch(() => { });
    return () => {
      homeResolveControllerRef.current?.abort();
    };
  }, []);

  const loadPreferences = useCallback(() => {
    AsyncStorage.getItem(`marketplace_preferences_${user?.id || "guest"}`)
      .then((v) => {
        if (v) {
          const parsed = JSON.parse(v);
          setPrefs(parsed);
          if (isCleanDistrictPref(parsed.district) && !locationInput) {
            setLocationInput(parsed.district);
          }
        }
      })
      .catch(() => { });
  }, [user?.id]);

  useEffect(() => {
    loadPreferences();
  }, [loadPreferences]);

  const didInitialFocusRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!didInitialFocusRef.current) {
        didInitialFocusRef.current = true;
        return;
      }
      loadPreferences();
      setRefreshSeed(Date.now());
    }, [loadPreferences])
  );

  const saveInterest = (newDistrict?: string, newType?: string) => {
    const dist = isCleanDistrictPref(newDistrict) ? String(newDistrict).trim() : "";
    const pType = newType || "";
    const recentDistricts = Array.from(
      new Set([dist, ...(prefs.recentDistricts || []).filter((d: string) => isCleanDistrictPref(d))])
    ).filter(Boolean).slice(0, 5);
    const recentTypes = Array.from(
      new Set([pType, ...(prefs.recentTypes || [])])
    ).filter(Boolean).slice(0, 5);
    const updated = {
      ...prefs,
      ...(dist ? { district: dist } : {}),
      ...(pType ? { type: pType } : {}),
      recentDistricts,
      recentTypes,
      lastInterestAt: Date.now(),
    };
    setPrefs(updated);
    AsyncStorage.setItem(
      `marketplace_preferences_${user?.id || "guest"}`,
      JSON.stringify(updated)
    ).catch(() => { });
    if (user && (dist || pType)) {
      api.post("/recommendations/preferences", { district: dist, type: pType }).catch(() => { });
    }
  };

  const handleOpenInMap = () => {
    setHomeDropdownOpen(false);
    const cleanQ = query.trim();
    const cleanLoc = locationInput.trim();
    const hasLocFilter =
      Boolean(cleanLoc) &&
      cleanLoc.toLowerCase() !== "all bihar" &&
      cleanLoc.toLowerCase() !== "explore all bihar";
    const params: Record<string, string> = {};
    if (cleanQ) params.q = cleanQ;
    if (hasLocFilter) params.district = cleanLoc;
    if (type) params.type = type;
    if (homeNearby) {
      params.nearLat = String(homeNearby.lat);
      params.nearLng = String(homeNearby.lng);
      params.zoom = String(homeNearby.zoom);
      if (homeNearby.label) params.nearLabel = homeNearby.label;
      delete params.district;
    }
    router.push({
      pathname: "/search",
      params,
    } as any);
  };

  const handleSearch = async () => {
    setHomeDropdownOpen(false);
    setFocusedField(null);
    const cleanQ = query.trim();
    const cleanLoc = locationInput.trim();
    const hasLocFilter =
      Boolean(cleanLoc) &&
      cleanLoc.toLowerCase() !== "all bihar" &&
      cleanLoc.toLowerCase() !== "explore all bihar";

    // Always display search results directly on the Home page (never redirect to Explore).
    homeResolveControllerRef.current?.abort();
    setHomeSearchSubmitted(true);

    if (hasLocFilter) {
      saveInterest(cleanLoc, type);
    } else if (type) {
      saveInterest(cleanQ, type);
    }

    // Keep an already-selected address suggestion without re-geocoding.
    if (
      homeNearby &&
      homePickedRef.current &&
      homePickedRef.current.query.trim().toLowerCase() === cleanQ.toLowerCase()
    ) {
      setDebouncedHomeQuery(cleanQ);
      setDebouncedHomeLocation("");
      void liveSearchResults.refresh(true);
      scrollToHomeResults();
      return;
    }

    // Direct 6-digit Indian pincode search stays inline on Home via pincode= param.
    if (isIndianPincode(cleanQ)) {
      setHomeNearby(undefined);
      homePickedRef.current = null;
      setLocationInput("");
      setDebouncedHomeLocation("");
      setDebouncedHomeQuery(cleanQ);
      scrollToHomeResults();
      return;
    }

    if (cleanQ.length >= 2) {
      const resolveInput =
        hasLocFilter && !cleanQ.toLowerCase().includes(cleanLoc.toLowerCase())
          ? `${cleanQ}, ${cleanLoc}`
          : cleanQ;
      const controller = new AbortController();
      homeResolveControllerRef.current = controller;
      setResolvingHomeSearch(true);
      try {
        const resolution = await resolveSearchAddress(resolveInput, {
          type: (type || undefined) as any,
          signal: controller.signal,
          propertyPoints: homeKnownPointsRef.current,
          currentSuggestions: homeSuggestions,
          suggestionsQuery: homeSuggestionsQuery,
        });
        if (controller.signal.aborted) return;
        if (resolution.kind === "region") {
          const distName = resolution.candidate.kind === "state" ? "" : resolution.query;
          setHomeNearby(undefined);
          homePickedRef.current = null;
          setLocationInput(distName);
          setDebouncedHomeLocation(distName);
          setQuery("");
          setDebouncedHomeQuery("");
          if (distName) saveInterest(distName, type);
        } else if (resolution.kind === "nearby") {
          setHomeNearby(resolution.focus);
          homePickedRef.current = { query: cleanQ, candidate: resolution.candidate };
          setLocationInput("");
          setDebouncedHomeLocation("");
          setDebouncedHomeQuery(cleanQ);
          if (resolution.candidate.district) saveInterest(resolution.candidate.district, type);
        } else {
          setHomeNearby(undefined);
          homePickedRef.current = null;
          setDebouncedHomeQuery(cleanQ);
          setDebouncedHomeLocation(hasLocFilter ? cleanLoc : "");
        }
      } catch {
        if (!controller.signal.aborted) {
          setHomeNearby(undefined);
          homePickedRef.current = null;
          setDebouncedHomeQuery(cleanQ);
          setDebouncedHomeLocation(hasLocFilter ? cleanLoc : "");
        }
      } finally {
        if (!controller.signal.aborted) {
          setResolvingHomeSearch(false);
          scrollToHomeResults();
        }
      }
      return;
    }

    setHomeNearby(undefined);
    homePickedRef.current = null;
    setDebouncedHomeQuery(cleanQ);
    setDebouncedHomeLocation(hasLocFilter ? cleanLoc : "");
    if (hasActiveSearch) {
      void liveSearchResults.refresh(true);
    }
    scrollToHomeResults();
  };

  const onSelectHomeSuggestion = async (candidate: AddressCandidate) => {
    setHomeDropdownOpen(false);
    setFocusedField(null);
    setResolvingHomeSearch(true);
    homeResolveControllerRef.current?.abort();
    const controller = new AbortController();
    homeResolveControllerRef.current = controller;
    try {
      if (candidate.kind === "property") {
        setHomeSearchSubmitted(true);
        setHomeNearby(undefined);
        setLocationInput("");
        setDebouncedHomeLocation("");
        setQuery(candidate.mainText);
        setDebouncedHomeQuery(candidate.mainText);
        homePickedRef.current = { query: candidate.mainText, candidate };
        if (candidate.district) saveInterest(candidate.district, type);
        scrollToHomeResults();
        return;
      }
      const resolved = await ensureCandidateCoordinates(candidate, controller.signal);
      if (controller.signal.aborted) return;
      setHomeSearchSubmitted(true);
      if (resolved.kind === "property") {
        setHomeNearby(undefined);
        setLocationInput("");
        setDebouncedHomeLocation("");
        setQuery(resolved.mainText);
        setDebouncedHomeQuery(resolved.mainText);
        homePickedRef.current = { query: resolved.mainText, candidate: resolved };
        if (resolved.district) saveInterest(resolved.district, type);
      } else if (resolved.kind === "district" || resolved.kind === "state") {
        const distName = resolved.kind === "state" ? "" : resolved.district || resolved.mainText;
        setHomeNearby(undefined);
        setQuery("");
        setDebouncedHomeQuery("");
        setLocationInput(distName);
        setDebouncedHomeLocation(distName);
        homePickedRef.current = null;
        if (distName) saveInterest(distName, type);
      } else {
        setQuery(resolved.fullLabel);
        setDebouncedHomeQuery(resolved.fullLabel);
        if (hasValidCoords(resolved)) {
          const nextFocus: MapFocus = {
            lat: resolved.lat,
            lng: resolved.lng,
            zoom: resolved.kind === "pincode" ? 13.5 : 14.5,
            label: resolved.mainText,
          };
          setHomeNearby(nextFocus);
          setLocationInput("");
          setDebouncedHomeLocation("");
          homePickedRef.current = { query: resolved.fullLabel, candidate: resolved };
        } else {
          setHomeNearby(undefined);
          if (resolved.district) {
            setLocationInput(resolved.district);
            setDebouncedHomeLocation(resolved.district);
          }
        }
        saveInterest(resolved.district || "", type);
      }
      scrollToHomeResults();
    } finally {
      if (!controller.signal.aborted) setResolvingHomeSearch(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedHomeQuery(query.trim());
      setDebouncedHomeLocation(locationInput.trim());
    }, 180);
    return () => clearTimeout(timer);
  }, [query, locationInput]);

  const activeDistrictParam =
    locationInput.trim() && locationInput.trim().toLowerCase() !== "all bihar"
      ? locationInput.trim()
      : "";
  const debouncedDistrictParam =
    debouncedHomeLocation && debouncedHomeLocation.toLowerCase() !== "all bihar"
      ? debouncedHomeLocation
      : "";
  const hasActiveSearch = Boolean(
    homeSearchSubmitted ||
    homeNearby ||
    debouncedHomeQuery ||
    debouncedDistrictParam ||
    type
  );
  const homeLiveQParam = homeNearby
    ? ""
    : isIndianPincode(debouncedHomeQuery)
      ? `&pincode=${encodeURIComponent(debouncedHomeQuery)}`
      : `&q=${encodeURIComponent(debouncedHomeQuery)}`;

  const liveSearchResults = useData(
    hasActiveSearch && !resolvingHomeSearch
      ? `/properties/search?limit=12${homeLiveQParam}${!homeNearby && debouncedDistrictParam ? "&district=" + encodeURIComponent(debouncedDistrictParam) : ""
      }${type ? "&type=" + type : ""}${homeNearby ? `&nearLat=${homeNearby.lat.toFixed(4)}&nearLng=${homeNearby.lng.toFixed(4)}` : ""
      }`
      : null,
    [debouncedHomeQuery, debouncedDistrictParam, type, homeNearby?.lat, homeNearby?.lng, homeSearchSubmitted, resolvingHomeSearch]
  );

  const recentDistrictsParam = (prefs.recentDistricts || []).slice(0, 5).join(",");
  const recentTypesParam = (prefs.recentTypes || []).slice(0, 5).join(",");

  const personal = useData(
    `/recommendations?mode=personalized&district=${encodeURIComponent(
      activeDistrictParam || prefs.district || ""
    )}&type=${type || prefs.type || ""}&maxPrice=${prefs.maxPrice || ""}&recentDistricts=${encodeURIComponent(
      recentDistrictsParam
    )}&recentTypes=${encodeURIComponent(
      recentTypesParam
    )}&refresh=${refreshSeed}`,
    [user?.id, activeDistrictParam, type, prefs.district, prefs.type, refreshSeed],
  ),
    recent = useData("/recommendations?mode=new"),
    trending = useData("/recommendations?mode=trending"),
    ownerFeed = useData("/recommendations?mode=new&listingSource=owner"),
    agentFeed = useData("/recommendations?mode=new&listingSource=agent"),
    malikseFeed = useData("/recommendations?mode=new&listingSource=malikse"),
    { width } = useWindowDimensions();

  useEffect(() => {
    for (const item of [
      ...(personal.data || []),
      ...(recent.data || []),
      ...(trending.data || []),
      ...(liveSearchResults.data || []),
    ]) {
      if (hasValidCoords(item?.location)) {
        const key = `${item.location.lat.toFixed(4)},${item.location.lng.toFixed(4)}`;
        if (!homeKnownKeysRef.current.has(key)) {
          homeKnownKeysRef.current.add(key);
          homeKnownPointsRef.current.push({ lat: item.location.lat, lng: item.location.lng });
        }
      }
    }
  }, [personal.data, recent.data, trending.data, liveSearchResults.data]);

  useEffect(() => {
    const clean = query.trim();
    if (!homeDropdownOpen || clean.length < 2) return;
    if (homePickedRef.current?.query === clean) return;
    const lookupQuery = clean;
    const controller = new AbortController();
    let active = true;
    const timer = setTimeout(() => {
      setHomeSuggesting(true);
      void fetchAddressAvailability(lookupQuery, {
        type: (type || undefined) as any,
        signal: controller.signal,
        propertyPoints: homeKnownPointsRef.current,
        onPartial: (partial) => {
          if (!active || partial.length === 0) return;
          setHomeSuggestions(partial);
          setHomeSuggestionsQuery(lookupQuery);
        },
      })
        .then((items) => {
          if (!active) return;
          setHomeSuggestions(items);
          setHomeSuggestionsQuery(lookupQuery);
        })
        .catch(() => {
          if (active) setHomeSuggestions([]);
        })
        .finally(() => {
          if (active) setHomeSuggesting(false);
        });
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, activeDistrictParam, type, homeDropdownOpen]);

  const isMobile = width < 640;
  const isTablet = width >= 640 && width < 960;
  const isDesktop = width >= 960;
  const showHeroShowcase = width >= 1100;

  const recommendedList = deduplicateProperties(personal.data || [], type).slice(0, 6);
  const newPropertiesList = deduplicateProperties(recent.data || [], type).slice(0, 4);

  const heroPool = deduplicateProperties(
    [...(personal.data || []), ...(trending.data || []), ...(recent.data || [])]
  );
  const showcasePrimary = heroPool[0];
  const showcaseSecondary = heroPool[1];

  const browseCategories = [
    { id: "", title: "All Spaces", count: "Verified only", icon: "domain" },
    { id: "flat", title: "Apartments", count: "Flats & 2/3 BHK", icon: "apartment" },
    { id: "house", title: "Houses", count: "Homes & Villas", icon: "home" },
    { id: "land", title: "Plots & Land", count: "Residential & agri", icon: "landscape" },
    { id: "shop", title: "Commercial", count: "Retail & shops", icon: "storefront" },
    { id: "office", title: "Offices", count: "Workspaces", icon: "business" },
  ];

  const wrapContainer = {
    width: "100%" as const,
    maxWidth: 1180,
    alignSelf: "center" as const,
    paddingHorizontal: isMobile ? 16 : 24,
  };

  const popularDistrictPills = popularDistricts.map((d) => {
    const isSelected =
      (d === "All Bihar" && (!locationInput || locationInput.toLowerCase() === "all bihar")) ||
      locationInput.toLowerCase() === d.toLowerCase();
    return (
      <Pressable
        key={d}
        accessibilityRole="button"
        accessibilityState={{ selected: isSelected }}
        onPress={() => {
          const nextVal = d === "All Bihar" ? "" : d;
          setHomeNearby(undefined);
          homePickedRef.current = null;
          setHomeDropdownOpen(false);
          setLocationInput(nextVal);
          setDebouncedHomeLocation(nextVal);
          if (nextVal) saveInterest(nextVal, type);
          setRefreshSeed(Date.now());
        }}
        style={({ hovered }: any) => ({
          paddingVertical: 5,
          paddingHorizontal: 12,
          borderRadius: 999,
          flexShrink: 0,
          backgroundColor: isSelected
            ? "#FCC61C"
            : hovered
              ? "rgba(255, 255, 255, 0.18)"
              : "rgba(255, 255, 255, 0.10)",
          borderWidth: 1,
          borderColor: isSelected
            ? "#FCC61C"
            : hovered
              ? "rgba(255, 255, 255, 0.34)"
              : "rgba(255, 255, 255, 0.18)",
          ...Platform.select({
            web: {
              cursor: "pointer",
              whiteSpace: "nowrap",
              transition: "background-color 0.16s, border-color 0.16s",
            } as any,
          }),
        })}
      >
        <Text
          style={{
            fontSize: 12,
            fontWeight: isSelected ? "800" : "600",
            color: isSelected ? "#14263E" : "rgba(255, 255, 255, 0.88)",
            fontFamily: font,
          }}
        >
          {d}
        </Text>
      </Pressable>
    );
  });

  return (
    <MarketplaceShell fullBleed>
      {/* ═══════════════════════════════════════════════════════════════
          1. HERO SECTION (Deep Navy #14263E with Sun Orb & Search Console)
      ═══════════════════════════════════════════════════════════════ */}
      <View
        style={{
          backgroundColor: "#14263E",
          position: "relative",
          zIndex: homeDropdownOpen ? 60 : 5,
          paddingTop: isMobile ? 22 : 42,
          paddingBottom: isMobile ? 62 : 94,
        }}
      >
        {/* Signature Geometric Accents clipped inside inner overlay so autocomplete dropdowns float freely */}
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            overflow: "hidden",
          }}
        >
          <View
            style={{
              position: "absolute",
              right: isMobile ? -85 : -90,
              top: isMobile ? -105 : -170,
              width: isMobile ? 210 : 440,
              height: isMobile ? 210 : 440,
              borderRadius: 220,
              backgroundColor: isMobile ? "rgba(252, 198, 28, 0.16)" : "#FCC61C",
            }}
          />
          <View
            style={{
              position: "absolute",
              right: isMobile ? 80 : 270,
              top: isMobile ? 50 : 60,
              width: isMobile ? 96 : 160,
              height: isMobile ? 300 : 540,
              borderRadius: 90,
              backgroundColor: "#1C3556",
              transform: [{ rotate: "-30deg" }],
            }}
          />
        </View>

        <View style={[wrapContainer, { position: "relative", zIndex: 2 }]}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 32 }}>
            {/* Left Editorial + Interactive Search Console */}
            <View style={{ flex: 1, minWidth: 0, maxWidth: showHeroShowcase ? 700 : "100%", gap: isMobile ? 14 : 18 }}>
              {/* Trust Badge Pill */}
              <View
                style={{
                  alignSelf: "flex-start",
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 7,
                  backgroundColor: "rgba(255, 255, 255, 0.10)",
                  borderWidth: 1,
                  borderColor: "rgba(255, 255, 255, 0.16)",
                  maxWidth: "100%",
                  paddingHorizontal: isMobile ? 10 : 13,
                  paddingVertical: 6,
                  borderRadius: 999,
                }}
              >
                <Icon name="verified-user" size={14} color="#FCC61C" />
                <Text style={{ fontFamily: font, fontSize: isMobile ? 11.5 : 12.5, fontWeight: "700", color: "#FCC61C", flexShrink: 1 }}>
                  {user
                    ? `Hello, ${user.name.split(" ")[0]} · Private property marketplace`
                    : "Private property marketplace"}
                </Text>
              </View>

              {/* Editorial Fraunces Hero Headline */}
              <View style={{ gap: 10 }}>
                <Text
                  style={{
                    fontFamily: fontDisplay,
                    fontSize: isMobile ? Math.min(34, Math.max(25, width * 0.082)) : 48,
                    lineHeight: isMobile ? Math.min(38, Math.max(30, width * 0.094)) : 52,
                    fontWeight: "600",
                    color: "#FFFFFF",
                    letterSpacing: -1.1,
                  }}
                >
                  {"Find a home,\n"}
                  <Text style={{ color: "#FCC61C" }}>direct from the owner.</Text>
                </Text>
                <Text
                  style={{
                    fontFamily: font,
                    fontSize: isMobile ? 14.5 : 16,
                    lineHeight: isMobile ? 22 : 25,
                    fontWeight: "500",
                    color: "rgba(255, 255, 255, 0.78)",
                    maxWidth: 510,
                  }}
                >
                  Browse owner listings reviewed by MalikSe staff and request a site visit.
                </Text>
              </View>

              {/* Interactive Search Console Card */}
              <View
                style={{
                  position: "relative",
                  zIndex: 40,
                  backgroundColor: "#FFFFFF",
                  borderRadius: 18,
                  padding: 10,
                  gap: 8,
                  marginTop: 2,
                  maxWidth: 700,
                  ...Platform.select({
                    web: {
                      boxShadow: "0 1px 0 rgba(20,38,62,.05), 0 22px 44px -18px rgba(12,26,44,.52)",
                    },
                  }),
                }}
              >
                {/* Segmented Category Quick-Tabs (.seg) */}
                <ScrollView
                  horizontal={!isMobile}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{
                    flexDirection: "row",
                    ...(isMobile && { flexWrap: "wrap" }),
                    gap: 3,
                    backgroundColor: "#F7F4EC",
                    padding: 3,
                    borderRadius: 12,
                  }}
                >
                  {[
                    ["", "All"],
                    ["flat", "Apartments"],
                    ["house", "Houses"],
                    ["land", "Plots"],
                    ["shop", "Commercial"],
                  ].map(([id, labelTxt]) => {
                    const active = type === id;
                    return (
                      <Pressable
                        key={id || "all"}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        onPress={() => {
                          const next = active && id !== "" ? "" : id;
                          setType(next);
                          if (next) saveInterest(locationInput, next);
                          setRefreshSeed(Date.now());
                        }}
                        style={{
                          paddingHorizontal: isMobile ? 10 : 14,
                          paddingVertical: isMobile ? 10 : 7,
                          borderRadius: 9,
                          backgroundColor: active ? "#14263E" : "transparent",
                          ...Platform.select({
                            web: active ? { boxShadow: "0 6px 14px -6px rgba(20,38,62,.55)" } : {},
                          }),
                        }}
                      >
                        <Text
                          style={{
                            fontFamily: font,
                            fontSize: 12.5,
                            fontWeight: "800",
                            color: active ? "#FCC61C" : "rgba(20, 38, 62, 0.62)",
                          }}
                        >
                          {labelTxt}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>

                {/* Inputs + Sun Gold Search CTA */}
                <View
                  style={{
                    flexDirection: isMobile ? "column" : "row",
                    alignItems: isMobile ? "stretch" : "center",
                    gap: 6,
                  }}
                >
                  <View
                    style={[
                      s.searchSegmentLocation,
                      isMobile
                        ? { width: "100%", minWidth: 0, paddingVertical: 8, paddingHorizontal: 12 }
                        : { flex: 1, minWidth: 150, paddingVertical: 6, paddingHorizontal: 12 },
                      focusedField === "location" && { backgroundColor: "#F7F4EC" },
                    ]}
                  >
                    <Icon name="location-on" size={19} color="rgba(20, 38, 62, 0.55)" />
                    <View style={{ flex: 1, gap: 1 }}>
                      <Text style={{ fontFamily: font, fontSize: 10, fontWeight: "800", letterSpacing: 1.2, color: "rgba(20, 38, 62, 0.45)" }}>
                        LOCATION
                      </Text>
                      <TextInput
                        accessibilityLabel="Location or District"
                        placeholder="District (Patna, Gaya...)"
                        placeholderTextColor="rgba(20, 38, 62, 0.42)"
                        value={locationInput}
                        onChangeText={(next) => {
                          setLocationInput(next);
                          setHomeNearby(undefined);
                          homePickedRef.current = null;
                        }}
                        onFocus={() => setFocusedField("location")}
                        onBlur={() => setFocusedField(null)}
                        style={[s.searchTextInput, { fontSize: isMobile ? 16 : 13.5, height: isMobile ? 25 : 22 }]}
                        onSubmitEditing={handleSearch}
                      />
                    </View>
                    {!!locationInput && (
                      <TouchableOpacity
                        onPress={() => setLocationInput("")}
                        style={s.searchClearBtn}
                        accessibilityLabel="Clear location"
                      >
                        <Icon name="close" size={13} color="#14263E" />
                      </TouchableOpacity>
                    )}
                  </View>

                  {!isMobile ? (
                    <View style={{ width: 1, height: 32, backgroundColor: "rgba(20, 38, 62, 0.12)" }} />
                  ) : (
                    <View style={{ height: 1, backgroundColor: "rgba(20, 38, 62, 0.1)" }} />
                  )}

                  <View
                    style={[
                      s.searchSegmentInput,
                      isMobile
                        ? { width: "100%", minWidth: 0, paddingVertical: 8, paddingHorizontal: 12 }
                        : { flex: 1.3, paddingVertical: 6, paddingHorizontal: 12 },
                      focusedField === "query" && { backgroundColor: "#F7F4EC" },
                    ]}
                  >
                    <Icon name="search" size={19} color="rgba(20, 38, 62, 0.55)" />
                    <View style={{ flex: 1, gap: 1 }}>
                      <Text style={{ fontFamily: font, fontSize: 10, fontWeight: "800", letterSpacing: 1.2, color: "rgba(20, 38, 62, 0.45)" }}>
                        PROPERTY OR AREA
                      </Text>
                      <TextInput
                        accessibilityLabel="Search property"
                        placeholder="Address, landmark, area or pincode..."
                        placeholderTextColor="rgba(20, 38, 62, 0.42)"
                        autoCorrect={false}
                        autoCapitalize="none"
                        {...(Platform.OS === "web" ? ({ autoComplete: "off", spellCheck: false } as any) : {})}
                        value={query}
                        onChangeText={(next) => {
                          setQuery(next);
                          setHomeNearby(undefined);
                          homePickedRef.current = null;
                          if (next.trim().length >= 2) {
                            setHomeDropdownOpen(true);
                            setHomeSuggesting(true);
                          } else {
                            setHomeDropdownOpen(false);
                            setHomeSuggesting(false);
                            setHomeSuggestions([]);
                            setHomeSuggestionsQuery("");
                          }
                        }}
                        onFocus={() => {
                          setFocusedField("query");
                          if (query.trim().length >= 2) setHomeDropdownOpen(true);
                        }}
                        onBlur={() => {
                          setFocusedField(null);
                          setHomeDropdownOpen(false);
                        }}
                        style={[s.searchTextInput, { fontSize: isMobile ? 16 : 13.5, height: isMobile ? 25 : 22 }]}
                        onSubmitEditing={() => void handleSearch()}
                      />
                    </View>
                    {!!query && (
                      <TouchableOpacity
                        onPress={() => {
                          setQuery("");
                          setHomeNearby(undefined);
                          homePickedRef.current = null;
                          setHomeDropdownOpen(false);
                          setHomeSuggestions([]);
                          setHomeSuggestionsQuery("");
                        }}
                        style={s.searchClearBtn}
                        accessibilityLabel="Clear query"
                      >
                        <Icon name="close" size={13} color="#14263E" />
                      </TouchableOpacity>
                    )}
                  </View>

                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel="Search"
                    disabled={resolvingHomeSearch}
                    onPress={() => void handleSearch()}
                    activeOpacity={0.88}
                    style={{
                      height: 48,
                      paddingHorizontal: 22,
                      borderRadius: 13,
                      backgroundColor: "#FCC61C",
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 7,
                      ...Platform.select({
                        web: {
                          boxShadow: "0 12px 20px -10px rgba(232,174,0,.85), inset 0 1px 0 rgba(255,255,255,.5)",
                        },
                      }),
                    }}
                  >
                    {resolvingHomeSearch ? (
                      <ActivityIndicator size="small" color="#14263E" />
                    ) : (
                      <Icon name="search" size={17} color="#14263E" />
                    )}
                    <Text style={{ fontFamily: font, fontSize: 14.5, fontWeight: "800", color: "#14263E" }}>
                      Search
                    </Text>
                  </TouchableOpacity>
                </View>

                <SearchAddressDropdown
                  visible={homeDropdownOpen}
                  query={query}
                  loading={homeSuggesting}
                  suggestions={homeSuggestions}
                  onSelect={(candidate) => void onSelectHomeSuggestion(candidate)}
                  style={{
                    position: "absolute",
                    top: "100%",
                    left: 0,
                    right: 0,
                    marginTop: 8,
                    zIndex: 999,
                  }}
                />
              </View>

              {/* Quick search by popular district */}
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  paddingVertical: 2,
                  width: "100%",
                  minWidth: 0,
                }}
              >
                <Text
                  style={{
                    fontSize: 11.5,
                    fontWeight: "800",
                    color: "rgba(255, 255, 255, 0.72)",
                    fontFamily: font,
                    flexShrink: 0,
                  }}
                >
                  Popular:
                </Text>
                <div
                  className="home-popular-viewport"
                  role="group"
                  aria-label="Popular locations"
                  tabIndex={0}
                  onPointerMove={handlePopularHover}
                  onPointerLeave={stopPopularScroll}
                  onPointerDown={stopPopularScroll}
                  onPointerCancel={stopPopularScroll}
                  onBlur={stopPopularScroll}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 7, width: "max-content" }}>{popularDistrictPills}</div>
                </div>
              </View>
            </View>

            {/* Right Desktop Floating Verified Property Cards Cluster */}
            {showHeroShowcase && (
              <View style={{ width: 375, height: 368, position: "relative", flexShrink: 0 }}>
                {[
                  {
                    key: "primary",
                    item: showcasePrimary,
                    fallbackImg: PROPERTY_IMAGES.duplexHouse,
                    fallbackPrice: "₹65 Lakh",
                    fallbackSub: "Verified 3 BHK · Patna",
                    thumbWidth: 500,
                    posStyle: { right: 2, top: 0, width: 238, zIndex: 1 },
                    baseRotate: "3deg",
                    imgHeight: 126,
                    badgeOffset: 10,
                    badgePadH: 8,
                    badgeFontSize: 11,
                    badgeIconSize: 12,
                    priceSize: 19,
                    subSize: 12.5,
                    subMarginTop: 2,
                  },
                  {
                    key: "secondary",
                    item: showcaseSecondary,
                    fallbackImg: PROPERTY_IMAGES.plotDanapurField,
                    fallbackPrice: "₹42 Lakh",
                    fallbackSub: "Verified Plot · Danapur",
                    thumbWidth: 450,
                    posStyle: { left: 0, top: 202, width: 214, zIndex: 2 },
                    baseRotate: "-4deg",
                    imgHeight: 102,
                    badgeOffset: 8,
                    badgePadH: 7,
                    badgeFontSize: 10.5,
                    badgeIconSize: 11,
                    priceSize: 17,
                    subSize: 12,
                    subMarginTop: 1,
                  },
                ].map((card) => (
                  <Pressable
                    key={card.key}
                    onPress={() =>
                      card.item?._id
                        ? router.push(`/property/${card.item._id}` as any)
                        : router.push("/search")
                    }
                    style={({ hovered }: any) => ({
                      position: "absolute",
                      ...card.posStyle,
                      backgroundColor: "#FFFFFF",
                      borderRadius: 18,
                      borderWidth: 1,
                      borderColor: "rgba(255, 255, 255, 0.9)",
                      overflow: "hidden",
                      transform: [
                        { rotate: hovered ? "0deg" : card.baseRotate },
                        ...(hovered ? [{ translateY: -3 }] : []),
                      ],
                      ...Platform.select({
                        web: {
                          cursor: "pointer",
                          transition: "transform 0.22s ease, box-shadow 0.22s ease",
                          boxShadow: hovered
                            ? "0 24px 48px -12px rgba(12, 26, 44, 0.58)"
                            : "0 20px 42px -14px rgba(12, 26, 44, 0.48)",
                        } as any,
                      }),
                    })}
                  >
                    <View style={{ height: card.imgHeight, backgroundColor: "#E9E4D5", position: "relative" }}>
                      <PropertyImage
                        source={{
                          uri: card.item?.media?.photos?.[0] || card.fallbackImg,
                        }}
                        fallbackUri={card.fallbackImg}
                        thumbnailWidth={card.thumbWidth}
                        isPublic
                        style={StyleSheet.absoluteFill}
                        resizeMode="cover"
                      />
                      <View
                        style={{
                          position: "absolute",
                          top: card.badgeOffset,
                          left: card.badgeOffset,
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 4,
                          backgroundColor:
                            card.item?.listingSource === "malikse"
                              ? "#14263E"
                              : card.item?.listingSource === "agent"
                                ? "#E6F0FD"
                                : "rgba(255,255,255,0.96)",
                          paddingHorizontal: card.badgePadH,
                          paddingVertical: 3,
                          borderRadius: 999,
                        }}
                      >
                        <Icon
                          name={card.item?.listingSource === "agent" ? "badge" : "verified-user"}
                          size={card.badgeIconSize}
                          color={
                            card.item?.listingSource === "malikse"
                              ? "#FCC61C"
                              : card.item?.listingSource === "agent"
                                ? "#1F5FBF"
                                : "#0B8A3E"
                          }
                        />
                        <Text
                          style={{
                            fontFamily: font,
                            fontSize: card.badgeFontSize,
                            fontWeight: "800",
                            color:
                              card.item?.listingSource === "malikse"
                                ? "#FCC61C"
                                : card.item?.listingSource === "agent"
                                  ? "#1F5FBF"
                                  : "#0B8A3E",
                          }}
                        >
                          {card.item?.listingSource === "malikse"
                            ? "Posted by MalikSe"
                            : card.item?.listingSource === "agent"
                              ? "Posted by Agent"
                              : "MalikSe Reviewed"}
                        </Text>
                      </View>
                    </View>
                    <View style={{ padding: 11 }}>
                      <Text
                        style={{
                          fontFamily: fontNumeric,
                          fontSize: card.priceSize,
                          fontWeight: "800",
                          letterSpacing: -0.4,
                          color: "#14263E",
                        }}
                      >
                        {card.item ? money(card.item.price) : card.fallbackPrice}
                      </Text>
                      <Text
                        style={{
                          fontFamily: font,
                          fontSize: card.subSize,
                          fontWeight: "700",
                          color: "rgba(20,38,62,0.7)",
                          marginTop: card.subMarginTop,
                        }}
                        numberOfLines={1}
                      >
                        {card.item
                          ? `${label(card.item)} · ${card.item.location?.district || "Bihar"}`
                          : card.fallbackSub}
                      </Text>
                    </View>
                  </Pressable>
                ))}

                {/* Bottom-Right Floating Legal Seal Pill */}
                <View
                  style={{
                    position: "absolute",
                    right: 0,
                    top: 256,
                    zIndex: 3,
                    backgroundColor: "#FFFFFF",
                    borderRadius: 16,
                    borderWidth: 1,
                    borderColor: "rgba(252, 198, 28, 0.45)",
                    paddingHorizontal: 14,
                    paddingVertical: 11,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                    ...Platform.select({
                      web: { boxShadow: "0 18px 36px -12px rgba(12, 26, 44, 0.45)" },
                    }),
                  }}
                >
                  <View
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: 19,
                      backgroundColor: "#FCC61C",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Icon name="verified-user" size={19} color="#14263E" />
                  </View>
                  <View>
                    <Text style={{ fontFamily: font, fontSize: 13.5, fontWeight: "800", color: "#14263E" }}>
                      Listing reviewed
                    </Text>
                    <Text style={{ fontFamily: font, fontSize: 11.5, fontWeight: "600", color: "rgba(20,38,62,0.58)" }}>
                      by MalikSe review team
                    </Text>
                  </View>
                </View>
              </View>
            )}
          </View>
        </View>
      </View>

      {/* ═══════════════════════════════════════════════════════════════
          2. FLOATING 4-COLUMN STATS RIBBON (overlaps hero above dark band)
      ═══════════════════════════════════════════════════════════════ */}
      <View
        style={[
          wrapContainer,
          {
            marginTop: isMobile ? -30 : -46,
            position: "relative",
            zIndex: 25,
          },
        ]}
      >
        <View
          style={{
            backgroundColor: "#FFFFFF",
            borderRadius: isMobile ? 18 : 22,
            borderWidth: 1,
            borderColor: "rgba(20, 38, 62, 0.08)",
            paddingVertical: isMobile ? 6 : 16,
            paddingHorizontal: isMobile ? 6 : 12,
            flexDirection: "row",
            flexWrap: "wrap",
            overflow: "hidden",
            ...Platform.select({
              web: {
                boxShadow:
                  "0 20px 44px -16px rgba(12, 26, 44, 0.24), 0 4px 12px -4px rgba(12, 26, 44, 0.08)",
              },
            }),
          }}
        >
          {[
            { icon: "verified-user", stat: "KYC Checked", desc: "Identity review" },
            { icon: "event", stat: "Site visits", desc: "Request a time" },
            { icon: "gavel", stat: "48 hrs", desc: "Initial review" },
            { icon: "location-city", stat: "38 Districts", desc: "Serving all Bihar" },
          ].map((item, idx) => (
            <View
              key={item.stat}
              style={{
                width: isDesktop ? "25%" : "50%",
                flexDirection: isMobile ? "column" : "row",
                alignItems: "center",
                justifyContent: isDesktop ? "center" : isMobile ? "center" : "flex-start",
                gap: isMobile ? 6 : 12,
                paddingHorizontal: isMobile ? 10 : isDesktop ? 14 : 18,
                paddingVertical: isDesktop ? 6 : isMobile ? 11 : 14,
                borderRightWidth: isDesktop ? (idx < 3 ? 1 : 0) : idx % 2 === 0 ? 1 : 0,
                borderRightColor: "rgba(20, 38, 62, 0.08)",
                borderBottomWidth: !isDesktop && idx < 2 ? 1 : 0,
                borderBottomColor: "rgba(20, 38, 62, 0.08)",
              }}
            >
              <View
                style={{
                  width: isMobile ? 38 : 42,
                  height: isMobile ? 38 : 42,
                  borderRadius: 13,
                  backgroundColor: "#FFF4CC",
                  borderWidth: 1,
                  borderColor: "rgba(232, 174, 0, 0.35)",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <Icon name={item.icon} size={20} color="#14263E" />
              </View>
              <View style={{ alignItems: isMobile ? "center" : "flex-start", minWidth: 0 }}>
                <Text
                  style={{
                    fontFamily: fontNumeric,
                    fontSize: isMobile ? 18 : 23,
                    lineHeight: isMobile ? 22 : 28,
                    fontWeight: "800",
                    color: "#14263E",
                    letterSpacing: -0.5,
                    textAlign: isMobile ? "center" : "left",
                  }}
                >
                  {item.stat}
                </Text>
                <Text
                  style={{
                    fontFamily: font,
                    fontSize: 12.5,
                    fontWeight: "600",
                    color: "rgba(20, 38, 62, 0.65)",
                    textAlign: isMobile ? "center" : "left",
                  }}
                >
                  {item.desc}
                </Text>
              </View>
            </View>
          ))}
        </View>
      </View>

      {/* ═══════════════════════════════════════════════════════════════
          3. LIVE SEARCH RESULTS (Shown dynamically when filtering)
      ═══════════════════════════════════════════════════════════════ */}
      {hasActiveSearch && (
        <View
          id="home-search-results"
          style={[wrapContainer, { marginTop: 36 }, Platform.OS === "web" && ({ scrollMarginTop: 96 } as any)]}
        >
          <PropertySlideRow
            title="Search Results"
            badge={resolvingHomeSearch || liveSearchResults.loading ? "Searching..." : `${liveSearchResults.data?.length ?? 0} Found`}
            sub={
              `${homeNearby?.label ? `Within 25 km of ${homeNearby.label}` : query.trim() ? `Matching "${query.trim()}"` : "All listings"}${!homeNearby && activeDistrictParam ? ` in ${activeDistrictParam}` : ""
              }${type ? ` · ${types.find((t) => t[0] === type)?.[1] || type}` : ""}`
            }
            feed={liveSearchResults}
            emptyTitle="No properties found"
            emptyText={
              homeNearby?.label
                ? `No verified properties found within 25 km of ${homeNearby.label}. Open in Map to explore nearby corridors.`
                : `No matching verified spaces for "${query || activeDistrictParam}". Try searching by another address or keyword.`
            }
            headerRight={
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <TouchableOpacity
                  onPress={() => {
                    homeResolveControllerRef.current?.abort();
                    setResolvingHomeSearch(false);
                    setHomeSearchSubmitted(false);
                    setQuery("");
                    setDebouncedHomeQuery("");
                    setLocationInput("");
                    setDebouncedHomeLocation("");
                    setType("");
                    setHomeNearby(undefined);
                    homePickedRef.current = null;
                    setHomeDropdownOpen(false);
                    setHomeSuggestions([]);
                    setHomeSuggestionsQuery("");
                  }}
                  style={{
                    paddingVertical: 6,
                    paddingHorizontal: 12,
                    backgroundColor: "#FFF1C0",
                    borderRadius: 999,
                  }}
                >
                  <Text style={{ fontSize: 12, fontWeight: "800", color: "#14263E", fontFamily: font }}>
                    Reset Filters
                  </Text>
                </TouchableOpacity>
                <ViewAllPill onPress={handleOpenInMap} labelText="Open in Map" />
              </View>
            }
          />
        </View>
      )}

      {/* ═══════════════════════════════════════════════════════════════
          4. BROWSE BY TYPE (6 Interactive Property Cards)
      ═══════════════════════════════════════════════════════════════ */}
      <View style={[wrapContainer, { marginTop: isMobile ? 30 : 52, gap: 20 }]}>
        <SectionHeading
          title="What are you looking for?"
          right={!isMobile && <ViewAllPill onPress={() => router.push("/search")} />}
        />

        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            gap: 14,
          }}
        >
          {browseCategories.map((cat) => {
            const isSelected = type === cat.id && cat.id !== "";
            const cardBasis = width >= 1020 ? "15.2%" : isTablet ? "31.2%" : "45%";
            return (
              <Pressable
                key={cat.title}
                testID="browse-type-card"
                accessibilityRole="button"
                accessibilityState={{ selected: type === cat.id }}
                onPress={() => {
                  const nextType = cat.id === "" ? "" : isSelected ? "" : cat.id;
                  setType(nextType);
                  if (nextType) saveInterest(locationInput, nextType);
                  setRefreshSeed(Date.now());
                }}
                style={{
                  flexGrow: 1,
                  flexBasis: cardBasis,
                  minWidth: isMobile ? 0 : 136,
                  backgroundColor: isSelected ? "#14263E" : "#FFFFFF",
                  borderRadius: 18,
                  paddingVertical: isMobile ? 15 : 18,
                  paddingHorizontal: isMobile ? 9 : 12,
                  alignItems: "center",
                  gap: 8,
                  borderWidth: 1,
                  borderColor: isSelected ? "#14263E" : "rgba(20, 38, 62, 0.06)",
                }}
              >
                <View
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: 15,
                    backgroundColor: "#FCC61C",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Icon name={cat.icon} size={24} color="#14263E" />
                </View>
                <Text
                  style={{
                    fontFamily: font,
                    fontSize: 14.5,
                    fontWeight: "800",
                    color: isSelected ? "#FFFFFF" : "#14263E",
                    textAlign: "center",
                  }}
                >
                  {cat.title}
                </Text>
                <Text
                  style={{
                    fontFamily: font,
                    fontSize: 12,
                    fontWeight: "600",
                    color: isSelected ? "#FCC61C" : "#66758A",
                    textAlign: "center",
                  }}
                >
                  {cat.count}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* ═══════════════════════════════════════════════════════════════
          5. RECOMMENDED FOR YOU ("Homes picked for you" 3-Column Grid)
      ═══════════════════════════════════════════════════════════════ */}
      <View style={[wrapContainer, { marginTop: isMobile ? 34 : 54, gap: 16 }]}>
        <SectionHeading
          title="Homes picked for you"
          sub={
            activeDistrictParam || prefs.district
              ? `Based on what you explored in ${activeDistrictParam || prefs.district} and nearby.`
              : "Explore verified listings selected for you."
          }
          right={
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: isMobile ? "space-between" : "flex-end",
                flexWrap: "wrap",
                gap: 10,
              }}
            >
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Refresh recommendations"
                accessibilityState={{ disabled: personal.loading, busy: personal.loading }}
                disabled={personal.loading}
                onPress={() => setRefreshSeed(Date.now())}
                style={[
                  sSlide.headerRefreshBtn,
                  { minHeight: 38, opacity: personal.loading ? 0.7 : 1 },
                  isMobile && {
                    flex: 1, minHeight: 44, justifyContent: "center", borderRadius: 12,
                    backgroundColor: "#FFFDF8", borderColor: "#D9D3C5",
                  },
                ]}
                activeOpacity={0.75}
              >
                {personal.loading
                  ? <ActivityIndicator color="#14263E" size={15} />
                  : <MaterialIcons name="refresh" size={15} color="#14263E" />}
                <Text style={sSlide.headerRefreshText}>Refresh</Text>
              </TouchableOpacity>
              {isMobile ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="View all properties"
                  onPress={() => router.push("/search")}
                  activeOpacity={0.8}
                  style={{
                    flex: 1, minHeight: 44, flexDirection: "row", alignItems: "center",
                    justifyContent: "center", gap: 6, borderRadius: 12, backgroundColor: "#FCC61C",
                  }}
                >
                  <Text style={sSlide.headerRefreshText}>View all</Text>
                  <MaterialIcons name="arrow-forward" size={17} color="#14263E" />
                </TouchableOpacity>
              ) : <ViewAllPill onPress={() => router.push("/search")} />}
            </View>
          }
        />

        {personal.loading && !recommendedList.length ? (
          <ActivityIndicator color="#14263E" style={{ padding: 28 }} />
        ) : personal.error ? (
          <ErrorBox text={personal.error} onRetry={personal.refresh} />
        ) : !recommendedList.length ? (
          <Empty
            title="Properties are on their way"
            text="Verified recommendations will appear here as listings match your criteria."
          />
        ) : isDesktop ? (
          <div className="home-recommended-grid">
            {recommendedList.map((p: any) => (
              <View key={p._id} style={{ minWidth: 0 }}>
                <PropertyCard property={p} style={{ flex: 1 }} />
              </View>
            ))}
          </div>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingTop: 5, paddingBottom: 10 }}>
            {recommendedList.map((p: any) => (
              <View key={p._id} style={{ width: isMobile ? Math.min(310, width - 54) : 284 }}>
                <PropertyCard property={p} style={{ flex: 1 }} />
              </View>
            ))}
          </ScrollView>
        )}
      </View>

      {/* ═══════════════════════════════════════════════════════════════
          5b. SEPARATED SOURCE SECTIONS (Owner · Agents · MalikSe)
      ═══════════════════════════════════════════════════════════════ */}
      {[
        {
          key: "owner",
          eyebrow: "",
          title: "Posted by Owner",
          sub: "Property owner listings reviewed by MalikSe advisors and verifiers.",
          feed: ownerFeed,
          emptyText: "Verified owner listings will appear here.",
        },
        {
          key: "agent",
          eyebrow: "",
          title: "Posted by Agents",
          sub: "Direct listings posted by independent property agents. Not verified by MalikSe — please verify independently.",
          feed: agentFeed,
          emptyText: "Direct listings from independent agents will appear here.",
        },
        {
          key: "malikse",
          eyebrow: "OFFICIAL TEAM",
          title: "Posted by MalikSe",
          sub: "Properties listed directly by the official MalikSe team.",
          feed: malikseFeed,
          emptyText: "Official MalikSe team listings will appear here.",
        },
      ].map((section) => {
        const items = deduplicateProperties(section.feed.data || [], type).slice(0, 6);
        return (
          <View key={section.key} style={[wrapContainer, { marginTop: isMobile ? 32 : 48, gap: 16 }]}>
            <SectionHeading
              eyebrow={section.eyebrow}
              title={section.title}
              sub={section.sub}
              right={
                <ViewAllPill
                  onPress={() =>
                    router.push(
                      section.key === "agent"
                        ? "/agents"
                        : section.key === "malikse"
                          ? "/malikse"
                          : "/owners"
                    )
                  }
                />
              }
            />
            {section.feed.loading && !items.length ? (
              <ActivityIndicator color="#14263E" style={{ padding: 24 }} />
            ) : section.feed.error ? (
              <ErrorBox text={section.feed.error} onRetry={section.feed.refresh} />
            ) : !items.length ? (
              <Empty title={`No ${section.key === "malikse" ? "MalikSe" : section.key} listings yet`} text={section.emptyText} />
            ) : isDesktop ? (
              <div className="home-recommended-grid">
                {items.map((p: any) => (
                  <View key={p._id} style={{ minWidth: 0 }}>
                    <PropertyCard property={p} style={{ flex: 1 }} />
                  </View>
                ))}
              </div>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingTop: 5, paddingBottom: 10 }}>
                {items.map((p: any) => (
                  <View key={p._id} style={{ width: isMobile ? Math.min(310, width - 54) : 284 }}>
                    <PropertyCard property={p} style={{ flex: 1 }} />
                  </View>
                ))}
              </ScrollView>
            )}
          </View>
        );
      })}

      {/* ═══════════════════════════════════════════════════════════════
          6. HOW IT WORKS ("Buy direct in three steps")
      ═══════════════════════════════════════════════════════════════ */}
      <View style={[wrapContainer, { marginTop: isMobile ? 34 : 62, gap: 22 }]}>
        <SectionHeading
          eyebrow="HOW IT WORKS"
          title="Buy direct in three steps"
        />

        <ol className="home-buy-steps" aria-label="Steps to buy directly" role="list">
          {[
            {
              step: "1",
              icon: "search",
              title: "Search verified homes",
              desc: "Browse owner listings reviewed by the MalikSe team before publication.",
            },
            {
              step: "2",
              icon: "chat-bubble-outline",
              title: "Talk to your advisor",
              desc: "Ask your assigned team about the listing, submitted documents, or arranging a visit.",
            },
            {
              step: "3",
              icon: "verified-user",
              title: "Review the deal terms",
              desc: "The seller pays 1.18% commission at closing. Check the original documents independently before purchase.",
            },
          ].map((item) => (
            <li className="home-buy-step" key={item.step}>
              <div className="home-buy-step-marker" aria-hidden="true">
                <span className="home-buy-step-icon"><Icon name={item.icon} size={23} color="#14263E" /></span>
                <span className="home-buy-step-number">{item.step}</span>
              </div>
              <div className="home-buy-step-copy">
                <h3>{item.title}</h3>
                <p>{item.desc}</p>
              </div>
            </li>
          ))}
        </ol>
      </View>

      {/* ═══════════════════════════════════════════════════════════════
          7. WHY MALIKSE (Full-Bleed Dark Navy Showcase Section)
      ═══════════════════════════════════════════════════════════════ */}
      <View
        testID="home-why-band"
        style={{
          marginTop: isMobile ? 32 : 64,
          backgroundColor: "#14263E",
          position: "relative",
          overflow: "hidden",
          paddingVertical: isMobile ? 32 : 56,
        }}
      >
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: -80,
            top: isMobile ? -85 : -80,
            width: isMobile ? 210 : 300,
            height: isMobile ? 210 : 300,
            borderRadius: 150,
            backgroundColor: "#1C3556",
          }}
        />

        <View
          style={[
            wrapContainer,
            {
              flexDirection: isDesktop ? "row" : "column",
              alignItems: isDesktop ? "center" : "stretch",
              gap: isDesktop ? 36 : 20,
              position: "relative",
              zIndex: 2,
            },
          ]}
        >
          {/* Left Editorial Column (avoid flex:1 in column mode so height hugs content cleanly on mobile) */}
          <View style={isDesktop ? { flex: 1, gap: 12 } : { width: "100%", gap: 10 }}>
            <Text style={{ fontFamily: fontMono, fontSize: 11.5, fontWeight: "800", letterSpacing: 1.8, color: "#FCC61C" }}>
              WHY MALIKSE
            </Text>
            <Text
              accessibilityRole="header"
              style={{
                fontFamily: fontDisplay,
                fontSize: isMobile ? 27 : 38,
                lineHeight: isMobile ? 32 : 43,
                fontWeight: "600",
                color: "#FFFFFF",
                letterSpacing: -0.6,
              }}
            >
              Trust is built into every listing.
            </Text>
            <Text
              style={{
                fontFamily: font,
                fontSize: isMobile ? 14 : 15,
                lineHeight: isMobile ? 21 : 23,
                fontWeight: "500",
                color: "rgba(255, 255, 255, 0.72)",
                maxWidth: 460,
              }}
            >
              MalikSe reviews seller identity and submitted documents before publishing listings. Ask your assigned team about the property and next steps.
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => router.push("/search")}
              activeOpacity={0.88}
              style={{
                marginTop: isMobile ? 6 : 10,
                alignSelf: "flex-start",
                height: isMobile ? 44 : 46,
                paddingHorizontal: 22,
                borderRadius: 999,
                backgroundColor: "#FCC61C",
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                ...Platform.select({
                  web: { boxShadow: "0 12px 22px -10px rgba(232,174,0,.85), inset 0 1px 0 rgba(255,255,255,.5)" },
                }),
              }}
            >
              <Text style={{ fontFamily: font, fontSize: 14, fontWeight: "800", color: "#14263E" }}>
                Start exploring
              </Text>
              <Icon name="chevron-right" size={18} color="#14263E" />
            </TouchableOpacity>
          </View>

          <div className="home-why-card-grid">
            {[
              { icon: "badge", title: "Owner KYC", desc: "Sellers complete identity verification before listing." },
              { icon: "description", title: "Document review", desc: "Staff may review supporting documents when the seller provides them." },
              { icon: "support-agent", title: "Advisor on call", desc: "Ask the Advisor or Verifier assigned to the property." },
              { icon: "event", title: "Site visits", desc: "Request a time to see the property with your advisor." },
            ].map((feat) => (
              <View
                key={feat.title}
                testID="home-why-feature"
                style={{
                  minWidth: 0,
                  borderWidth: 1,
                  borderColor: "rgba(255, 255, 255, 0.14)",
                  borderRadius: isMobile ? 16 : 20,
                  padding: isMobile ? 13 : 18,
                  gap: isMobile ? 7 : 9,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <View
                  style={{
                    flexShrink: 0,
                    width: isMobile ? 34 : 40,
                    height: isMobile ? 34 : 40,
                    borderRadius: isMobile ? 10 : 12,
                    backgroundColor: "#FCC61C",
                    alignItems: "center",
                    justifyContent: "center",
                    marginBottom: isMobile ? 0 : 2,
                  }}
                >
                  <Icon name={feat.icon} size={isMobile ? 17 : 20} color="#14263E" />
                </View>
                <Text style={{ fontFamily: font, fontSize: isMobile ? 14 : 15.5, flex: 1, fontWeight: "800", color: "#FFFFFF" }}>
                  {feat.title}
                </Text>
                </View>
                <Text style={{ fontFamily: font, fontSize: isMobile ? 12 : 13, lineHeight: isMobile ? 17 : 19, fontWeight: "500", color: "rgba(255, 255, 255, 0.78)" }}>
                  {feat.desc}
                </Text>
              </View>
            ))}
          </div>
        </View>
      </View>

      {/* ═══════════════════════════════════════════════════════════════
          8. FOR OWNERS CTA BANNER ("List your property free.")
      ═══════════════════════════════════════════════════════════════ */}
      <View style={[wrapContainer, { marginTop: isMobile ? 34 : 56 }]}>
        <View
          style={{
            backgroundColor: "#FCC61C",
            borderRadius: 26,
            paddingHorizontal: isMobile ? 18 : 42,
            paddingVertical: isMobile ? 23 : 38,
            position: "relative",
            overflow: "hidden",
            ...Platform.select({
              web: { boxShadow: "0 28px 46px -28px rgba(232, 174, 0, 0.9)" },
            }),
          }}
        >
          {/* Decorative Navy Circle & Capsule */}
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              right: isMobile ? -110 : -50,
              bottom: isMobile ? -130 : -90,
              width: isMobile ? 240 : 300,
              height: isMobile ? 240 : 300,
              borderRadius: 150,
              backgroundColor: "#14263E",
            }}
          />
          {!isMobile && (
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                right: 220,
                top: -54,
                width: 96,
                height: 290,
                borderRadius: 50,
                backgroundColor: "rgba(20, 38, 62, 0.92)",
                transform: [{ rotate: "30deg" }],
              }}
            />
          )}

          <View style={{ maxWidth: 520, position: "relative", zIndex: 2, gap: 9 }}>
            <Text style={{ fontFamily: fontMono, fontSize: 11.5, fontWeight: "800", letterSpacing: 1.8, color: "rgba(20, 38, 62, 0.72)" }}>
              FOR OWNERS
            </Text>
            <Text
              style={{
                fontFamily: fontDisplay,
                fontSize: isMobile ? 27 : 38,
                lineHeight: isMobile ? 32 : 42,
                fontWeight: "600",
                color: "#14263E",
                letterSpacing: -0.6,
              }}
            >
              List your property free.
            </Text>
            <Text
              style={{
                fontFamily: font,
                fontSize: isMobile ? 14.5 : 15.5,
                lineHeight: 23,
                fontWeight: "600",
                color: "rgba(20, 38, 62, 0.78)",
              }}
            >
              Reach buyers across Bihar and manage enquiries with your assigned advisor.
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() =>
                router.push(
                  user
                    ? "/post"
                    : ({ pathname: "/login", params: { returnTo: "/post" } } as any)
                )
              }
              activeOpacity={0.88}
              style={{
                marginTop: 10,
                alignSelf: "flex-start",
                height: 46,
                paddingHorizontal: 24,
                borderRadius: 999,
                backgroundColor: "#14263E",
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                ...Platform.select({
                  web: { boxShadow: "0 12px 22px -10px rgba(20, 38, 62, 0.78)" },
                }),
              }}
            >
              <Text style={{ fontFamily: font, fontSize: 14.5, fontWeight: "800", color: "#FCC61C" }}>
                Post your property
              </Text>
              <Icon name="chevron-right" size={18} color="#FCC61C" />
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* ═══════════════════════════════════════════════════════════════
          9. FRESH ON THE MARKET (2-Column Horizontal Cards Grid)
      ═══════════════════════════════════════════════════════════════ */}
      <View style={[wrapContainer, { marginTop: isMobile ? 34 : 56, gap: 20 }]}>
        <SectionHeading
          eyebrow={activeDistrictParam ? `NEW IN ${activeDistrictParam.toUpperCase()}` : "NEW LISTINGS"}
          title="Fresh on the market"
          sub="Recently verified and published."
          right={!isMobile && <ViewAllPill onPress={() => router.push("/search")} />}
        />

        {recent.loading ? (
          <ActivityIndicator color="#14263E" style={{ padding: 24 }} />
        ) : recent.error ? (
          <ErrorBox text={recent.error} onRetry={recent.refresh} />
        ) : !newPropertiesList.length ? (
          <Empty
            title="New listings coming soon"
            text="Freshly verified properties will appear here as soon as they are published."
          />
        ) : (
          <div className="home-fresh-grid">
            {newPropertiesList.map((p: any) => (
              <View key={p._id} style={{ minWidth: 0 }}>
                <PropertyCard property={p} horizontal freshTag="New" style={{ flex: 1 }} />
              </View>
            ))}
          </div>
        )}
      </View>

      {/* ═══════════════════════════════════════════════════════════════
          10. TRENDING PROPERTIES (Horizontal Carousel)
      ═══════════════════════════════════════════════════════════════ */}
      <View style={[wrapContainer, { marginTop: isMobile ? 34 : 56 }]}>
        <PropertySlideRow
          eyebrow="TRENDING THIS WEEK"
          title="Popular properties"
          fitCards
          sub="Most viewed and wishlisted listings right now."
          feed={trending}
          typeFilter={type}
        />
      </View>

      <AppShowcase />
    </MarketplaceShell>
  );
}

const BIHAR_DISTRICT_COORDS: Record<string, { lat: number; lng: number }> = {
  Patna: { lat: 25.5941, lng: 85.1376 },
  Begusarai: { lat: 25.4182, lng: 86.1272 },
  Bhagalpur: { lat: 25.2425, lng: 86.9842 },
  Muzaffarpur: { lat: 26.1209, lng: 85.3647 },
  Gaya: { lat: 24.7914, lng: 85.0002 },
  Darbhanga: { lat: 26.1542, lng: 85.8918 },
  Purnia: { lat: 25.7771, lng: 87.4753 },
  Vaishali: { lat: 25.6833, lng: 85.2167 },
  Samastipur: { lat: 25.8628, lng: 85.7811 },
  Nalanda: { lat: 25.1982, lng: 85.5149 },
  Munger: { lat: 25.3757, lng: 86.4735 },
  Katihar: { lat: 25.5415, lng: 87.5734 },
  Saran: { lat: 25.7836, lng: 84.746 },
  Bhojpur: { lat: 25.556, lng: 84.6603 },
  Rohtas: { lat: 24.9585, lng: 84.0157 },
};

function haversineDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371; // km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
    Math.cos((lat2 * Math.PI) / 180) *
    Math.sin(dLon / 2) *
    Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

const DISTRICT_DEMAND_SCORES: Record<string, number> = {
  patna: 100, // Capital, highest liquidity and volume
  begusarai: 92, // Industrial corridor, NH-31, Barauni refinery expansion
  bhagalpur: 88, // Silk City, commercial center of East Bihar
  muzaffarpur: 82, // North Bihar commercial hub
  gaya: 76, // Tourism, international airport, GT Road corridor
  darbhanga: 74, // Airport boom, medical hub
  vaishali: 70, // Twin-city expansion, industrial growth
  purnia: 68, // Seemanchal trade hub
  samastipur: 64,
  nalanda: 64,
};

const PROPERTY_TYPE_DEMAND_SCORES: Record<string, number> = {
  land: 95, // Plots & land have highest investor & self-build demand in Bihar
  shop: 86, // Commercial shops & showroom frontage on corridors
  house: 82, // Independent houses and duplex villas
  flat: 72, // Apartments in Patna & urban hubs
  office: 64, // Commercial office suites
};

const explorePincode = /^[1-9]\d{5}$/;

async function resolveExploreSearch(
  query: string,
  options: NonNullable<Parameters<typeof resolveSearchAddress>[1]>,
  district: string,
  includeAllStates = false,
) {
  if (explorePincode.test(query)) {
    return { kind: "keyword", query, clearDistrict: false, outsideBihar: !isBiharPincode(query) } as const;
  }

  // Fast path: reuse fresh autocomplete property matches with zero extra network round-trips.
  const freshMatches =
    options.suggestionsQuery?.trim().toLowerCase() === query.trim().toLowerCase()
      ? (options.currentSuggestions || []).filter(
          (item) => item.kind === "property" && matchesTitleTokens(item.mainText, query)
        )
      : [];
  if (freshMatches.length > 0 && !isKnownBiharPlace(query)) {
    const matchesCurrentDistrict =
      !district ||
      freshMatches.some((item) => item.district?.toLowerCase() === district.toLowerCase());
    const outsideBihar = freshMatches.some(
      (item) => item.state && item.state.toLowerCase() !== "bihar"
    );
    return {
      kind: "keyword",
      query,
      clearDistrict: Boolean(district && !matchesCurrentDistrict),
      outsideBihar,
    } as const;
  }

  const address = district && !query.toLowerCase().includes(district.toLowerCase())
    ? `${query}, ${district}`
    : query;

  // Run listing-title probe and address resolution in parallel to eliminate sequential waterfall delay.
  if (!isKnownBiharPlace(query)) {
    const probeGlobal = async () => {
      const params = new URLSearchParams({ q: query, limit: "25", view: "cards" });
      const { data } = await api.get(`/properties/search?${params}`, { signal: options.signal });
      if (!Array.isArray(data)) return [] as any[];
      return data.filter((property) => matchesTitleTokens(property.title, query));
    };

    const [titleMatches, geoResult] = await Promise.all([
      probeGlobal().catch(() => [] as any[]),
      resolveSearchAddress(address, options).catch(() => ({ kind: "unmatched", query } as const)),
    ]);
    if (options.signal?.aborted) return { kind: "unmatched", query } as const;

    if (titleMatches.length > 0) {
      const matchesCurrentDistrict =
        !district ||
        titleMatches.some(
          (p) => String(p?.location?.district || "").toLowerCase() === district.toLowerCase()
        );
      const outsideBihar = titleMatches.some(
        (p) => p?.location?.state && String(p.location.state).toLowerCase() !== "bihar"
      );
      return {
        kind: "keyword",
        query,
        clearDistrict: Boolean(district && !matchesCurrentDistrict),
        outsideBihar,
      } as const;
    }

    if (includeAllStates && geoResult.kind === "keyword") {
      return { kind: "keyword", query, clearDistrict: false, outsideBihar: false } as const;
    }
    return geoResult.kind === "keyword"
      ? { kind: "keyword", query, clearDistrict: false, outsideBihar: false } as const
      : geoResult;
  }

  const result = await resolveSearchAddress(address, options);
  return result.kind === "keyword"
    ? { kind: "keyword", query, clearDistrict: false, outsideBihar: false } as const
    : result;
}

function getCardFeature(property: any): string | undefined {
  if (property.featureChip) return property.featureChip;
  if (property.cornerPlot) return "Corner plot";
  if (property.roadWidth > 0) return `${property.roadWidth} ft road`;
  if (property.bedrooms > 0) return `${property.bedrooms} BHK`;
  return undefined;
}

function calculatePropertyScore(property: any, targetDistrict: string | null): number {
  let score = 0;
  const propDistrict = (property.location?.district || "").toLowerCase().trim();
  const propType = (property.type || "land").toLowerCase().trim();
  const propTitle = (property.title || "").toLowerCase();

  if (targetDistrict) {
    const target = targetDistrict.toLowerCase().trim();
    if (propDistrict === target || propDistrict.includes(target) || target.includes(propDistrict)) {
      score += 250; // Exact match to user's location
    } else if (["patna", "begusarai", "bhagalpur"].includes(propDistrict)) {
      score += 90; // Top demand neighboring hub
    } else {
      score += (DISTRICT_DEMAND_SCORES[propDistrict] || 40);
    }
  } else {
    // User accessed from elsewhere -> rank strictly by higher-selling area demand in Bihar:
    // Patna (100) > Begusarai (92) > Bhagalpur (88) > Muzaffarpur (82) > Gaya (76) > Darbhanga (74)
    score += (DISTRICT_DEMAND_SCORES[propDistrict] || 45);
  }

  // Higher-selling property type demand weight:
  // Land (95) > Commercial Shop (86) > House/Villa (82) > Flat (72) > Office (64)
  score += (PROPERTY_TYPE_DEMAND_SCORES[propType] || 60);

  // Trust, legal and quality multipliers:
  if (property.badges?.fullyVerified || property.status === "verified") score += 45;
  if (property.badges?.siteVisited || property.badges?.documentsChecked) score += 20;
  if (property.highlightTag?.label === "Direct Malik" || property.isDirectOwner) score += 25;
  if (property.roadWidth && property.roadWidth >= 25) score += 20;
  if (property.cornerPlot || propTitle.includes("corner")) score += 20;
  if (property.khata) score += 15;
  if (property.media?.photos?.length > 0) score += 15;

  return score;
}

export function SearchScreen() {
  const params = useLocalSearchParams(),
    router = useRouter(),
    user = useAuthStore((x) => x.user),
    gate = useGate(),
    { width: windowWidth } = useWindowDimensions(),
    [query, setQuery] = useState(String(params.q || params.location || "")),
    [district, setDistrict] = useState(String(params.district || "")),
    [type, setType] = useState(String(params.type || "")),
    [sourceFilter, setSourceFilter] = useState<string>(() => {
      const s = String(params.listingSource || "").toLowerCase();
      return ["owner", "agent", "malikse"].includes(s) ? s : "";
    }),
    [max, setMax] = useState(""),
    [budgetDraft, setBudgetDraft] = useState(""),
    [filter, setFilter] = useState(false),
    [map, setMap] = useState(true),
    [selected, setSelected] = useState<any>(null),
    [selectedCluster, setSelectedCluster] = useState<any[]>([]),
    [clusterZoom, setClusterZoom] = useState<{ lat: number; lng: number; zoom?: number; nonce: number } | null>(null),
    [fitAllRequest, setFitAllRequest] = useState<{ nonce: number } | null>(null),
    [showAllLocations, setShowAllLocations] = useState(false),
    [submitted, setSubmitted] = useState(String(params.q || params.location || "")),
    [areaUnit, setAreaUnit] = useState<ExploreAreaUnit>("Kattha"),
    [mapLayer, setMapLayer] = useState<"standard" | "satellite" | "mouza">("standard"),
    [directOnly, setDirectOnly] = useState(false),
    [cornerPlot, setCornerPlot] = useState(false),
    [detectedDistrict, setDetectedDistrict] = useState<string | null>(null),
    [sortBy, setSortBy] = useState<"recommended" | "price_asc" | "price_desc" | "area_desc" | "newest">("recommended"),
    [showSortDropdown, setShowSortDropdown] = useState(false),
    [visibleLimit, setVisibleLimit] = useState(8),
    [savedMap, setSavedMap] = useState<Record<string, boolean>>({}),
    [showCompareModal, setShowCompareModal] = useState(false);

  const filterAnchor = useRef<HTMLDivElement>(null);
  const filterTrigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!filter) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !filterAnchor.current?.contains(event.target)) setFilter(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [filter]);

  const [nearby, setNearby] = useState<MapFocus>();
  const [regionFocus, setRegionFocus] = useState<MapFocus>();
  const [outsideBiharFocus, setOutsideBiharFocus] = useState(false);
  const [debouncedDistrict, setDebouncedDistrict] = useState(String(params.district || ""));
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<AddressCandidate[]>([]);
  const [suggesting, setSuggesting] = useState(false);
  const [suggestionsQuery, setSuggestionsQuery] = useState("");
  const [resolvingSearch, setResolvingSearch] = useState(false);
  const [searchNotice, setSearchNotice] = useState("");
  const knownPointsRef = useRef<MapPoint[]>([]);
  const knownKeysRef = useRef<Set<string>>(new Set());
  const resolveControllerRef = useRef<AbortController | null>(null);
  const lastPickedRef = useRef<{ query: string; candidate: AddressCandidate } | null>(null);
  const findDistrictCenter = useCallback((name?: string): MapFocus | undefined => {
    const clean = String(name || "").trim().toLowerCase();
    if (!clean) return undefined;
    const match = BIHAR_DISTRICTS_DATA.find(
      (d) => d.name.toLowerCase() === clean || d.headquarters.toLowerCase() === clean
    );
    if (match) {
      return { lat: match.lat, lng: match.lng, zoom: match.zoom || 11.5, label: match.name };
    }
    const legacy = Object.entries(BIHAR_DISTRICT_COORDS).find(([key]) => key.toLowerCase() === clean);
    return legacy ? { lat: legacy[1].lat, lng: legacy[1].lng, zoom: 11.5, label: legacy[0] } : undefined;
  }, []);

  useEffect(() => {
    void fetchRegionCounts({ state: "Bihar" }).catch(() => { });
    return () => {
      resolveControllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined" && typeof navigator !== "undefined" && navigator?.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const { latitude, longitude } = pos.coords;
          let closest = null;
          let minDist = Infinity;
          for (const [name, coords] of Object.entries(BIHAR_DISTRICT_COORDS)) {
            const dist = haversineDistance(latitude, longitude, coords.lat, coords.lng);
            if (dist < minDist) {
              minDist = dist;
              closest = name;
            }
          }
          if (minDist <= 120 && closest) {
            setDetectedDistrict(closest);
          } else {
            setDetectedDistrict(null);
          }
        },
        () => {
          setDetectedDistrict(null);
        },
        { timeout: 5000, maximumAge: 600000 }
      );
    }
  }, []);

  const toggleWishlist = async (propId: string) => {
    if (gate()) {
      try {
        const res = await userService.toggleWishlist(propId);
        setSavedMap((prev) => ({ ...prev, [propId]: res.isWishlisted }));
      } catch (e) {
        // ignore
      }
    }
  };

  useEffect(() => {
    const qVal = String(params.q || params.location || "").trim();
    const dVal = String(params.district || "").trim();
    const sVal = String(params.listingSource || "").trim().toLowerCase();
    const nearLat = Number(params.nearLat);
    const nearLng = Number(params.nearLng);
    const nearZoom = Number(params.zoom);
    const nearLabel = String(params.nearLabel || qVal || "").trim();
    const nearKind = String(params.nearKind || "").trim();

    setQuery(qVal);
    resolveControllerRef.current?.abort();
    setResolvingSearch(false);
    setDistrict(dVal);
    setDebouncedDistrict(dVal);
    setOutsideBiharFocus(isIndianPincode(qVal) && !isBiharPincode(qVal));
    if (params.type !== undefined) setType(String(params.type || ""));
    if (params.listingSource !== undefined) {
      setSourceFilter(["owner", "agent", "malikse"].includes(sVal) ? sVal : "");
    }
    setSearchNotice("");

    if (
      !explorePincode.test(qVal) &&
      params.nearLat !== undefined &&
      params.nearLng !== undefined &&
      Number.isFinite(nearLat) &&
      Number.isFinite(nearLng) &&
      validMapPoint({ lat: nearLat, lng: nearLng })
    ) {
      const focus: MapFocus = {
        lat: nearLat,
        lng: nearLng,
        zoom: Number.isFinite(nearZoom) ? nearZoom : nearKind === "region" ? 11.5 : 14.5,
        label: nearLabel || undefined,
      };
      if (nearKind === "region") {
        setNearby(undefined);
        setRegionFocus(focus);
      } else {
        setRegionFocus(undefined);
        setNearby(focus);
      }
      setSubmitted("");
      return;
    }

    if (qVal) {
      const controller = new AbortController();
      resolveControllerRef.current = controller;
      setResolvingSearch(true);
      void resolveExploreSearch(qVal, {
        signal: controller.signal,
        propertyPoints: knownPointsRef.current,
      }, dVal, showAllLocations)
        .then((resolution) => {
          if (controller.signal.aborted) return;
          if (resolution.kind === "region") {
            setNearby(undefined);
            setRegionFocus(resolution.focus);
            setOutsideBiharFocus(Boolean(resolution.candidate.state && resolution.candidate.state.toLowerCase() !== "bihar"));
            setDistrict(resolution.query);
            setDebouncedDistrict(resolution.query);
            setSubmitted("");
            lastPickedRef.current = { query: qVal, candidate: resolution.candidate };
          } else if (resolution.kind === "nearby") {
            setRegionFocus(undefined);
            setNearby(resolution.focus);
            setOutsideBiharFocus(Boolean(resolution.candidate.state && resolution.candidate.state.toLowerCase() !== "bihar"));
            setSubmitted("");
            lastPickedRef.current = { query: qVal, candidate: resolution.candidate };
          } else if (resolution.kind === "keyword") {
            setNearby(undefined);
            setRegionFocus(undefined);
            if (resolution.clearDistrict) {
              setDistrict("");
              setDebouncedDistrict("");
            }
            setOutsideBiharFocus(
              Boolean(resolution.outsideBihar) ||
                (isIndianPincode(resolution.query) && !isBiharPincode(resolution.query))
            );
            setSubmitted(resolution.query);
          } else {
            setNearby(undefined);
            setRegionFocus(undefined);
            setOutsideBiharFocus(false);
            setSearchNotice(
              `Could not pinpoint "${qVal}" on the map — searching matching listing text instead.`
            );
            setSubmitted(qVal);
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) setSubmitted(qVal);
        })
        .finally(() => {
          if (!controller.signal.aborted) setResolvingSearch(false);
        });
      return () => controller.abort();
    }

    setSubmitted("");
    setNearby(undefined);
    setRegionFocus(dVal ? findDistrictCenter(dVal) : undefined);
  }, [
    params.q,
    params.location,
    params.district,
    params.type,
    params.listingSource,
    params.nearLat,
    params.nearLng,
    params.zoom,
    params.nearLabel,
    params.nearKind,
    findDistrictCenter,
  ]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedDistrict(district.trim());
    }, 180);
    return () => clearTimeout(timer);
  }, [district]);

  const effectiveDistrictParam = debouncedDistrict.trim();
  const isNonBiharPinSubmitted = Boolean(submitted && isIndianPincode(submitted) && !isBiharPincode(submitted));
  const searchParams = new URLSearchParams({ limit: "100" });
  if (!showAllLocations && !outsideBiharFocus && !isNonBiharPinSubmitted && !effectiveDistrictParam) {
    searchParams.set("state", "Bihar");
  }
  if (submitted && !nearby) searchParams.set(explorePincode.test(submitted) ? "pincode" : "q", submitted);
  if (effectiveDistrictParam) searchParams.set("district", effectiveDistrictParam);
  if (type) searchParams.set("type", type);
  if (sourceFilter) searchParams.set("listingSource", sourceFilter);
  if (max) searchParams.set("maxPrice", max);
  if (nearby) {
    searchParams.set("nearLat", String(nearby.lat));
    searchParams.set("nearLng", String(nearby.lng));
  }
  const feed = useData(resolvingSearch ? null : `/properties/search?${searchParams}`, [], true);
  const select = useCallback((p: any, cluster?: any[]) => {
    setSelected(p);
    setSelectedCluster(Array.isArray(cluster) && cluster.length > 1 ? cluster : []);
  }, []);

  useEffect(() => {
    for (const item of feed.data || []) {
      if (hasValidCoords(item?.location)) {
        const key = `${item.location.lat.toFixed(4)},${item.location.lng.toFixed(4)}`;
        if (!knownKeysRef.current.has(key)) {
          knownKeysRef.current.add(key);
          knownPointsRef.current.push({ lat: item.location.lat, lng: item.location.lng });
        }
      }
    }
  }, [feed.data]);

  useEffect(() => {
    const clean = query.trim();
    if (!dropdownOpen || clean.length < 2) return;
    if (lastPickedRef.current?.query === clean) return;
    // Always send clean user text so listed property names are found across all districts/states.
    const lookupQuery = clean;
    const controller = new AbortController();
    let active = true;
    const timer = setTimeout(() => {
      setSuggesting(true);
      void fetchAddressAvailability(lookupQuery, {
        type: (type || undefined) as any,
        signal: controller.signal,
        propertyPoints: knownPointsRef.current,
        onPartial: (partial) => {
          if (!active || partial.length === 0) return;
          setSuggestions(partial);
          setSuggestionsQuery(lookupQuery);
        },
      })
        .then((items) => {
          if (!active) return;
          setSuggestions(items);
          setSuggestionsQuery(lookupQuery);
        })
        .catch(() => {
          if (active) setSuggestions([]);
        })
        .finally(() => {
          if (active) setSuggesting(false);
        });
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, district, type, dropdownOpen]);

  useEffect(() => {
    if ((submitted || nearby) && feed.data)
      for (const property of feed.data.slice(0, 5))
        void api
          .post(`/recommendations/${property._id}/activity`, { kind: "search" })
          .catch(() => { });
  }, [feed.data, submitted, nearby]);

  const saveSearchPreference = (locationText: string) => {
    const cleanDist = isCleanDistrictPref(locationText) ? locationText.trim() : "";
    if (user && (cleanDist || type || max)) {
      void api
        .post("/recommendations/preferences", {
          ...(cleanDist ? { district: cleanDist } : {}),
          type,
          ...(max ? { maxPrice: Number(max) } : {}),
        })
        .catch(() => { });
    }
    if (cleanDist) {
      void AsyncStorage.setItem(
        `marketplace_preferences_${user?.id || "guest"}`,
        JSON.stringify({ district: cleanDist, type, maxPrice: max }),
      );
    }
  };

  const applyResolvedCandidate = (candidate: AddressCandidate) => {
    setSelected(null);
    setMap(true);
    setVisibleLimit(8);
    const isOutside = Boolean(candidate.state && candidate.state.toLowerCase() !== "bihar");
    setOutsideBiharFocus(isOutside);
    if (candidate.kind === "property") {
      setNearby(undefined);
      setRegionFocus(undefined);
      setDistrict("");
      setDebouncedDistrict("");
      setOutsideBiharFocus(isOutside);
      setQuery(candidate.mainText);
      setSubmitted(candidate.mainText);
      saveSearchPreference(candidate.district || "");
      return;
    }
    if (candidate.kind === "district" || candidate.kind === "state") {
      const distName = candidate.kind === "state" ? "" : candidate.district || candidate.mainText;
      setNearby(undefined);
      setRegionFocus({
        lat: candidate.lat,
        lng: candidate.lng,
        zoom: candidate.zoom || 11.5,
        label: candidate.mainText,
      });
      setDistrict(distName);
      setDebouncedDistrict(distName);
      setSubmitted("");
      saveSearchPreference(distName || candidate.mainText);
    } else {
      setRegionFocus(undefined);
      const pin = candidate.fullLabel.match(/\b[1-9]\d{5}\b/)?.[0];
      if (candidate.kind === "pincode" && pin) {
        setNearby(undefined);
        setOutsideBiharFocus(!isBiharPincode(pin));
        setSubmitted(pin);
        saveSearchPreference(candidate.district || "");
        return;
      }
      setNearby({
        lat: candidate.lat,
        lng: candidate.lng,
        zoom: candidate.kind === "pincode" ? 13.5 : 14.5,
        label: candidate.mainText,
      });
      setSubmitted("");
      saveSearchPreference(candidate.district || "");
    }
  };

  const onSelectSuggestion = async (candidate: AddressCandidate) => {
    setDropdownOpen(false);
    setSearchNotice("");
    setQuery(candidate.fullLabel);
    setResolvingSearch(true);
    resolveControllerRef.current?.abort();
    const controller = new AbortController();
    resolveControllerRef.current = controller;
    try {
      if (candidate.kind === "property") {
        lastPickedRef.current = { query: candidate.mainText, candidate };
        applyResolvedCandidate(candidate);
        return;
      }
      const resolved = await ensureCandidateCoordinates(candidate, controller.signal);
      if (controller.signal.aborted) return;
      if (hasValidCoords(resolved) || (resolved.kind === "pincode" && /\b[1-9]\d{5}\b/.test(resolved.fullLabel))) {
        lastPickedRef.current = { query: resolved.fullLabel, candidate: resolved };
        applyResolvedCandidate(resolved);
      } else {
        setNearby(undefined);
        setRegionFocus(undefined);
        setSubmitted(candidate.district || candidate.mainText);
        saveSearchPreference(candidate.fullLabel);
      }
    } finally {
      if (!controller.signal.aborted) setResolvingSearch(false);
    }
  };

  const clearLocalitySearch = () => {
    resolveControllerRef.current?.abort();
    lastPickedRef.current = null;
    setQuery("");
    setSuggestions([]);
    setSuggestionsQuery("");
    setDropdownOpen(false);
    setSuggesting(false);
    setResolvingSearch(false);
    setSearchNotice("");
    setNearby(undefined);
    setOutsideBiharFocus(false);
    setRegionFocus(district ? findDistrictCenter(district) : undefined);
    setSelected(null);
    setSubmitted("");
    setVisibleLimit(8);
  };

  const clearAllFilters = () => {
    resolveControllerRef.current?.abort();
    lastPickedRef.current = null;
    setQuery("");
    setSubmitted("");
    setDistrict("");
    setDebouncedDistrict("");
    setOutsideBiharFocus(false);
    setType("");
    setSourceFilter("");
    setMax("");
    setBudgetDraft("");
    setDirectOnly(false);
    setCornerPlot(false);
    setNearby(undefined);
    setRegionFocus(undefined);
    setSelected(null);
    setSelectedCluster([]);
    setSearchNotice("");
    setDropdownOpen(false);
    setSuggestions([]);
    setSuggestionsQuery("");
    setResolvingSearch(false);
    setVisibleLimit(8);
  };

  const search = async () => {
    setDropdownOpen(false);
    setSearchNotice("");
    setMap(true);
    const clean = query.trim();
    const cleanDistrict = district.trim();

    if (!clean) {
      resolveControllerRef.current?.abort();
      setResolvingSearch(false);
      setNearby(undefined);
      setSubmitted("");
      setSelected(null);
      setVisibleLimit(8);
      if (cleanDistrict) {
        const center = findDistrictCenter(cleanDistrict);
        if (center) {
          setRegionFocus(center);
        } else {
          resolveControllerRef.current?.abort();
          const controller = new AbortController();
          resolveControllerRef.current = controller;
          setResolvingSearch(true);
          try {
            const resolution = await resolveSearchAddress(cleanDistrict, { signal: controller.signal });
            if (!controller.signal.aborted && (resolution.kind === "region" || resolution.kind === "nearby")) {
              setRegionFocus(resolution.focus);
            }
          } finally {
            if (!controller.signal.aborted) setResolvingSearch(false);
          }
        }
        saveSearchPreference(cleanDistrict);
      } else {
        const alreadyReset = !nearby && !regionFocus && submitted === "";
        setRegionFocus(undefined);
        if (alreadyReset) void feed.refresh();
      }
      return;
    }

    if (lastPickedRef.current && lastPickedRef.current.query.trim().toLowerCase() === clean.toLowerCase()) {
      const picked = lastPickedRef.current.candidate;
      if (picked.kind === "property") {
        if (submitted === picked.mainText && !district.trim()) {
          void feed.refresh();
          return;
        }
        applyResolvedCandidate(picked);
        return;
      }
      const isRegion = picked.kind === "district" || picked.kind === "state";
      if (
        (isRegion && regionFocus?.lat === picked.lat && regionFocus?.lng === picked.lng) ||
        (!isRegion && nearby?.lat === picked.lat && nearby?.lng === picked.lng)
      ) {
        void feed.refresh();
        return;
      }
      applyResolvedCandidate(picked);
      return;
    }

    resolveControllerRef.current?.abort();
    const controller = new AbortController();
    resolveControllerRef.current = controller;
    setResolvingSearch(true);
    try {
      const resolution = await resolveExploreSearch(clean, {
        type: (type || undefined) as any,
        signal: controller.signal,
        propertyPoints: knownPointsRef.current,
        currentSuggestions: suggestions,
        suggestionsQuery,
      }, cleanDistrict, showAllLocations);
      if (controller.signal.aborted) return;

      if (resolution.kind === "keyword") {
        setNearby(undefined);
        setRegionFocus(undefined);
        if (resolution.clearDistrict) {
          setDistrict("");
          setDebouncedDistrict("");
        }
        setOutsideBiharFocus(
          Boolean(resolution.outsideBihar) ||
            (isIndianPincode(resolution.query) && !isBiharPincode(resolution.query))
        );
        setSelected(null);
        setVisibleLimit(8);
        if (submitted === resolution.query && (!resolution.clearDistrict || !district.trim())) {
          void feed.refresh();
        } else {
          setSubmitted(resolution.query);
        }
        saveSearchPreference(resolution.query);
      } else if (resolution.kind === "region") {
        const sameFocus =
          regionFocus &&
          Math.abs(regionFocus.lat - resolution.focus.lat) < 0.0005 &&
          Math.abs(regionFocus.lng - resolution.focus.lng) < 0.0005 &&
          district.toLowerCase() === resolution.query.toLowerCase();
        setSelected(null);
        setNearby(undefined);
        setOutsideBiharFocus(Boolean(resolution.candidate.state && resolution.candidate.state.toLowerCase() !== "bihar"));
        setRegionFocus(resolution.focus);
        setDistrict(resolution.query);
        setDebouncedDistrict(resolution.query);
        setMap(true);
        setSubmitted("");
        setVisibleLimit(8);
        lastPickedRef.current = { query: clean, candidate: resolution.candidate };
        saveSearchPreference(resolution.query);
        if (sameFocus) void feed.refresh();
      } else if (resolution.kind === "nearby") {
        const sameNearby =
          nearby &&
          Math.abs(nearby.lat - resolution.focus.lat) < 0.0005 &&
          Math.abs(nearby.lng - resolution.focus.lng) < 0.0005 &&
          submitted === "";
        setSelected(null);
        setRegionFocus(undefined);
        setOutsideBiharFocus(Boolean(resolution.candidate.state && resolution.candidate.state.toLowerCase() !== "bihar"));
        setNearby(resolution.focus);
        setMap(true);
        setSubmitted("");
        setVisibleLimit(8);
        lastPickedRef.current = { query: clean, candidate: resolution.candidate };
        saveSearchPreference(resolution.candidate.district || "");
        if (sameNearby) void feed.refresh();
      } else {
        setNearby(undefined);
        setRegionFocus(undefined);
        setOutsideBiharFocus(false);
        setSelected(null);
        setVisibleLimit(8);
        setSearchNotice(
          `Could not pinpoint "${clean}" on the map — searching matching listing text instead.`
        );
        if (submitted === clean) void feed.refresh();
        else setSubmitted(clean);
        saveSearchPreference(clean);
      }
    } finally {
      if (!controller.signal.aborted) setResolvingSearch(false);
    }
  };

  // 1-4. Memoize available properties, filtering, and ranking so typing never triggers map re-renders.
  const effectiveLocation =
    district.trim() ||
    nearby?.label ||
    (submitted.trim() ? submitted.trim() : null) ||
    detectedDistrict;

  const combined = useMemo<any[]>(() => {
    const rawApiProperties = (feed.data || []).filter(
      (p: any) =>
        p.status !== "sold" &&
        p.status !== "reserved" &&
        p.status !== "rejected" &&
        !p.reservedDealId
    );
    return rawApiProperties;
  }, [feed.data]);

  const finalProperties = useMemo(() => {
    const filteredAvailable = combined.filter((p: any) => {
      if (p.status === "sold" || p.status === "reserved" || p.reservedDealId) return false;

      if (type) {
        const pType = (p.type || "").toLowerCase();
        if (type === "shop" && pType !== "shop" && pType !== "commercial") return false;
        if (type !== "shop" && pType !== type.toLowerCase()) return false;
      }

      if (max && Number(max) > 0 && p.price > Number(max)) return false;

      if (directOnly) {
        const isDirect =
          p.isDirectOwner ||
          p.highlightTag?.label === "Direct Malik" ||
          (p.title || "").toLowerCase().includes("direct");
        if (!isDirect) return false;
      }

      if (cornerPlot) {
        const isCorner =
          p.cornerPlot ||
          (p.roadWidth && p.roadWidth >= 30) ||
          (p.title || "").toLowerCase().includes("corner") ||
          p.featureChip === "Corner";
        if (!isCorner) return false;
      }

      return true;
    });

    const scoredProperties = filteredAvailable.map((p: any) => ({
      property: p,
      score: calculatePropertyScore(p, effectiveLocation),
      distKm: nearby && hasValidCoords(p.location) ? distanceKm(nearby, p.location) : Number.POSITIVE_INFINITY,
    }));

    scoredProperties.sort((a, b) => {
      if (sortBy === "recommended") {
        if (nearby && a.distKm !== b.distKm) return a.distKm - b.distKm;
        return b.score - a.score;
      }
      if (sortBy === "price_asc") {
        return (a.property.price || 0) - (b.property.price || 0);
      }
      if (sortBy === "price_desc") {
        return (b.property.price || 0) - (a.property.price || 0);
      }
      if (sortBy === "area_desc") {
        const areaA = a.property.sellableArea || a.property.totalArea || 0;
        const areaB = b.property.sellableArea || b.property.totalArea || 0;
        return areaB - areaA;
      }
      if (sortBy === "newest") {
        const aDate = Date.parse(a.property.publishedAt || a.property.createdAt || "") || 0;
        const bDate = Date.parse(b.property.publishedAt || b.property.createdAt || "") || 0;
        return bDate - aDate || String(b.property._id).localeCompare(String(a.property._id));
      }
      return b.score - a.score;
    });

    return scoredProperties.map((s) => s.property);
  }, [
    combined,
    type,
    max,
    directOnly,
    cornerPlot,
    nearby,
    sortBy,
    effectiveLocation,
  ]);
  const visibleProperties = finalProperties.slice(0, visibleLimit);
  const approxAreas = useMemo(() => buildApproxAreaSummaries(finalProperties), [finalProperties]);
  const maskedListingsCount = useMemo(
    () => finalProperties.filter((p: any) => !hasValidCoords(p?.location)).length,
    [finalProperties]
  );
  const hasExactMapPins = useMemo(
    () => finalProperties.some((p: any) => hasValidCoords(p?.location)),
    [finalProperties]
  );
  const handleSelectApproxArea = useCallback((area: ApproxAreaSummary) => {
    setSelected(null);
    setSelectedCluster([]);
    setNearby(undefined);
    setSubmitted("");
    setOutsideBiharFocus(Boolean(area.state && area.state.toLowerCase() !== "bihar"));
    if (area.district) {
      setDistrict(area.district);
      setDebouncedDistrict(area.district);
      setRegionFocus({ lat: area.lat, lng: area.lng, zoom: 11 });
    }
    setVisibleLimit(8);
  }, []);
  const activeFocus = useMemo(() => nearby ?? regionFocus, [nearby, regionFocus]);
  const formatDistance = (p: any): string | undefined => {
    if (!nearby || !hasValidCoords(p?.location)) return undefined;
    const km = distanceKm(nearby, p.location);
    if (!Number.isFinite(km)) return undefined;
    return km < 1 ? `${Math.round(km * 1000)} m away` : `${km.toFixed(1)} km away`;
  };

  const sectionHeading = nearby?.label
    ? `Properties near ${nearby.label}`
    : submitted
      ? `Results for “${submitted}”`
      : district.trim()
        ? `Properties in ${district.trim()}`
        : showAllLocations
          ? "All Available Properties"
          : "Properties in Bihar";

  // 4-Column responsive widths:
  const isDesktop = windowWidth >= 1150;
  const isLaptop = windowWidth >= 880 && windowWidth < 1150;
  const isTablet = windowWidth >= 580 && windowWidth < 880;

  const cardWidth = isDesktop
    ? "calc(25% - 12px)"
    : isLaptop
      ? "calc(33.333% - 11px)"
      : isTablet
        ? "calc(50% - 8px)"
        : "100%";

  const compareProps = selected && finalProperties.some((p) => p._id === selected._id)
    ? [selected, ...finalProperties.filter((p) => p._id !== selected._id)].slice(0, 2)
    : finalProperties.slice(0, 2);
  const preferenceCount =
    Number(Boolean(type)) +
    Number(Boolean(max)) +
    Number(Boolean(sourceFilter)) +
    Number(Boolean(directOnly)) +
    Number(Boolean(cornerPlot));
  const selectQuickFilter = (
    key:
      | "direct"
      | "source:owner"
      | "source:agent"
      | "source:malikse"
      | "type:house"
      | "type:land"
      | "corner"
      | "type:shop"
  ) => {
    const isAlreadyActive =
      (key === "direct" && directOnly && !sourceFilter && !type && !cornerPlot) ||
      (key === "source:owner" && sourceFilter === "owner" && !directOnly && !type && !cornerPlot) ||
      (key === "source:agent" && sourceFilter === "agent" && !directOnly && !type && !cornerPlot) ||
      (key === "source:malikse" && sourceFilter === "malikse" && !directOnly && !type && !cornerPlot) ||
      (key === "type:house" && type === "house" && !directOnly && !sourceFilter && !cornerPlot) ||
      (key === "type:land" && type === "land" && !directOnly && !sourceFilter && !cornerPlot) ||
      (key === "corner" && cornerPlot && !directOnly && !sourceFilter && !type) ||
      (key === "type:shop" && (type === "shop" || type === "commercial") && !directOnly && !sourceFilter && !cornerPlot);

    // Enforce single-select across Explore quick filter chips so conflicting filters cannot stack.
    setShowAllLocations(false);
    setDirectOnly(false);
    setSourceFilter("");
    setType("");
    setCornerPlot(false);

    if (isAlreadyActive) return;

    if (key === "direct") setDirectOnly(true);
    else if (key === "source:owner") setSourceFilter("owner");
    else if (key === "source:agent") setSourceFilter("agent");
    else if (key === "source:malikse") setSourceFilter("malikse");
    else if (key === "type:house") setType("house");
    else if (key === "type:land") setType("land");
    else if (key === "corner") setCornerPlot(true);
    else if (key === "type:shop") setType("shop");
  };
  const isMobile = windowWidth < 680;
  const activeFilterTags = [
    ...(nearby ? [{ key: "nearby", label: `Near ${nearby.label || query} · ${NEARBY_RADIUS_KM} km`, clear: clearLocalitySearch }] : []),
    ...(submitted ? [{ key: "query", label: submitted, clear: clearLocalitySearch }] : []),
    ...(district.trim() ? [{
      key: "district", label: district.trim(), clear: () => {
        setDistrict("");
        if (!nearby) setRegionFocus(undefined);
      },
    }] : []),
    ...(type ? [{ key: "type", label: types.find(([id]) => id === type)?.[1] || type, clear: () => setType("") }] : []),
    ...(sourceFilter ? [{ key: "source", label: sourceFilter === "malikse" ? "Posted by MalikSe" : sourceFilter === "agent" ? "Posted by Agents" : "Posted by Owner", clear: () => setSourceFilter("") }] : []),
    ...(max ? [{ key: "budget", label: `Up to ${money(Number(max))}`, clear: () => { setMax(""); setBudgetDraft(""); } }] : []),
    ...(directOnly ? [{ key: "owner", label: isMobile ? "Direct from owner" : "Direct from Malik", clear: () => setDirectOnly(false) }] : []),
    ...(cornerPlot ? [{ key: "corner", label: "Corner plot / 30 ft+ road", clear: () => setCornerPlot(false) }] : []),
  ];
  const activeFiltersCount = activeFilterTags.length;
  const wrapExplore = {
    width: "100%" as const,
    maxWidth: 1220,
    alignSelf: "center" as const,
    paddingHorizontal: isMobile ? 16 : 24,
  };

  return (
    <MarketplaceShell fullBleed>
      {/* ═══════════════════════════════════════════════════════════════
          1. NAVY EXPLORE HERO HEADER (Home-matched Navy + Sun Gold + Capsule)
      ═══════════════════════════════════════════════════════════════ */}
      <View style={[exploreStyles.heroSection, isMobile && exploreStyles.heroSectionMobile]}>
        <View style={[exploreStyles.heroSunOrb, isMobile && exploreStyles.heroSunOrbMobile]} pointerEvents="none" />
        <View style={[exploreStyles.heroCapsule, isMobile && exploreStyles.heroCapsuleMobile]} pointerEvents="none" />

        <View style={[wrapExplore, exploreStyles.heroInner]}>
          <View style={[exploreStyles.headerRow, isMobile && exploreStyles.headerRowMobile]}>
            <View style={[exploreStyles.headerLeft, isMobile ? exploreStyles.headerLeftMobile : exploreStyles.headerLeftDesktop]}>
              <View style={[exploreStyles.eyebrowRow, isMobile && exploreStyles.eyebrowRowMobile]}>
                <View style={[exploreStyles.eyebrowPill, isMobile && exploreStyles.eyebrowPillMobile]}>
                  <MaterialIcons name="explore" size={isMobile ? 11 : 13} color="#FCC61C" />
                  <Text
                    numberOfLines={1}
                    style={[exploreStyles.eyebrowPillText, isMobile && exploreStyles.eyebrowPillTextMobile]}
                  >
                    PROPERTY MAP
                  </Text>
                </View>
                <View style={[exploreStyles.registryPill, isMobile && exploreStyles.registryPillMobile]}>
                  <MaterialIcons name="check-circle" size={isMobile ? 11 : 13} color="#0B8A3E" />
                  <Text
                    numberOfLines={1}
                    style={[exploreStyles.registryPillText, isMobile && exploreStyles.registryPillTextMobile]}
                  >
                    Document-Reviewed Listings
                  </Text>
                </View>
              </View>

              <Text style={[exploreStyles.mainTitle, isMobile && { fontSize: 27, lineHeight: 33 }]}>
                {"Explore verified properties "}
                <Text style={{ color: "#FCC61C" }}>in Bihar.</Text>
              </Text>
              <Text style={[exploreStyles.subtitleText, isMobile && { fontSize: 13.5, lineHeight: 20 }]}>
                Browse listings on the map. MalikSe staff review each listing before it goes live.
              </Text>
            </View>

            {/* Top Right / Mobile Full-Row Area Unit Switcher */}
            <View style={[exploreStyles.areaUnitContainer, isMobile && exploreStyles.areaUnitContainerMobile]}>
              <Text style={exploreStyles.areaUnitLabel}>Area unit</Text>
              <View style={[exploreStyles.areaUnitPills, isMobile && { flex: 1, justifyContent: "space-between" }]}>
                {(["Kattha", "Sq.Ft.", "Decimal", "Bigha"] as const).map((unit) => (
                  <TouchableOpacity
                    key={unit}
                    style={[
                      exploreStyles.unitBtn,
                      isMobile && exploreStyles.unitBtnMobile,
                      areaUnit === unit && exploreStyles.unitBtnActive,
                    ]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: areaUnit === unit }}
                    onPress={() => setAreaUnit(unit)}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        exploreStyles.unitBtnText,
                        isMobile && { fontSize: 11.5 },
                        areaUnit === unit && exploreStyles.unitBtnTextActive,
                      ]}
                    >
                      {unit}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          </View>
        </View>
      </View>

      {/* ═══════════════════════════════════════════════════════════════
          2. FLOATING SEARCH & FILTER CONSOLE + MAP + VERIFIED INVENTORY
      ═══════════════════════════════════════════════════════════════ */}
      <View style={[wrapExplore, exploreStyles.mainContentWrap, isMobile && { marginTop: -32, gap: 12 }]}>
        {/* Floating Unified Search & Filter Card */}
        <View style={[exploreStyles.searchBoxCard, isMobile && { padding: 12, gap: 12, borderRadius: 18 }]}>
          {/* Top Controls Row (Desktop multi-column vs Mobile stacked uniform fields) */}
          <View style={[exploreStyles.controlsRow, { position: "relative", zIndex: 50 }, isMobile && { flexDirection: "column", alignItems: "stretch", gap: 9 }]}>
            {/* Input 1: Address & Locality Search with Google-Maps Autocomplete */}
            <View
              style={
                isMobile
                  ? { width: "100%", position: "relative", zIndex: 60 }
                  : { flex: 2, minWidth: 200, position: "relative", zIndex: 60 }
              }
            >
              <View style={[exploreStyles.inputFieldWrap, isMobile && exploreStyles.fieldFullMobile]}>
                <MaterialIcons name="search" size={19} color="#14263E" />
                <View style={exploreStyles.searchFieldContent}>
                  <Text style={exploreStyles.searchFieldLabel}>Property search</Text>
                  <TextInput
                    accessibilityLabel="Search properties"
                    autoCorrect={false}
                    autoCapitalize="none"
                    {...(Platform.OS === "web" ? ({ autoComplete: "off", spellCheck: false } as any) : {})}
                    value={query}
                    onChangeText={(next) => {
                      resolveControllerRef.current?.abort();
                      setResolvingSearch(false);
                      setQuery(next);
                      setSearchNotice("");
                      lastPickedRef.current = null;
                      if (next.trim().length >= 2) {
                        setDropdownOpen(true);
                        setSuggesting(true);
                      } else {
                        setDropdownOpen(false);
                        setSuggesting(false);
                        setSuggestions([]);
                        setSuggestionsQuery("");
                      }
                    }}
                    onFocus={() => {
                      if (query.trim().length >= 2) setDropdownOpen(true);
                    }}
                    onBlur={() => setDropdownOpen(false)}
                    placeholder="Name, area or pincode"
                    placeholderTextColor="#59687A"
                    onSubmitEditing={() => void search()}
                    style={[exploreStyles.textInput, isMobile && exploreStyles.searchInputMobile]}
                  />
                </View>
                {!!query ? (
                  <TouchableOpacity onPress={clearLocalitySearch} accessibilityLabel="Clear search text" hitSlop={8}>
                    <MaterialIcons name="close" size={16} color="rgba(20, 38, 62, 0.48)" />
                  </TouchableOpacity>
                ) : null}
              </View>

              <SearchAddressDropdown
                visible={dropdownOpen}
                query={query}
                loading={suggesting}
                suggestions={suggestions}
                onSelect={(candidate) => void onSelectSuggestion(candidate)}
                style={{
                  position: "absolute",
                  top: "100%",
                  left: 0,
                  right: 0,
                  marginTop: 6,
                  zIndex: 999,
                  ...(!isMobile ? { minWidth: 360 } : {}),
                }}
              />
            </View>

            {/* Input 2: District Selector */}
            <View style={[exploreStyles.districtFieldWrap, isMobile ? exploreStyles.fieldFullMobile : exploreStyles.districtFieldDesktop]}>
              <MaterialIcons name="place" size={18} color="#14263E" />
              <View style={exploreStyles.searchFieldContent}>
                <Text style={exploreStyles.searchFieldLabel}>District</Text>
                <TextInput
                  accessibilityLabel="Filter by district"
                  value={district}
                  onChangeText={(next) => {
                    setDistrict(next);
                    if (nearby) setNearby(undefined);
                    setOutsideBiharFocus(false);
                  }}
                  placeholder="All districts"
                  placeholderTextColor="#59687A"
                  onSubmitEditing={() => void search()}
                  style={[exploreStyles.textInput, isMobile && exploreStyles.searchInputMobile]}
                />
              </View>
              {!!district ? (
                <TouchableOpacity
                  accessibilityLabel="Clear district"
                  hitSlop={8}
                  onPress={() => {
                    setDistrict("");
                    if (!nearby) setRegionFocus(undefined);
                  }}
                >
                  <MaterialIcons name="close" size={16} color="rgba(20, 38, 62, 0.48)" />
                </TouchableOpacity>
              ) : null}
            </View>

            <ExploreBudgetDropdown value={max} onChange={(value) => { setMax(value); setBudgetDraft(value); }} fullWidth={isMobile} />

            <div className="explore-search-actions" data-mobile={isMobile}>
              {/* Action 1: Sun Gold Search Button */}
              <TouchableOpacity
                style={[exploreStyles.searchBtn, isMobile && { paddingHorizontal: 8, height: 46 }]}
                disabled={resolvingSearch}
                onPress={() => void search()}
                activeOpacity={0.85}
              >
                {resolvingSearch ? (
                  <ActivityIndicator size="small" color="#14263E" />
                ) : (
                  <MaterialIcons name="search" size={17} color="#14263E" />
                )}
                <Text style={exploreStyles.searchBtnText}>Search</Text>
              </TouchableOpacity>

              <div
                className="explore-filter-anchor"
                ref={filterAnchor}
                onBlur={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget)) setFilter(false);
                }}
                onKeyDown={(event) => {
                  if (event.key !== "Escape" || !filter) return;
                  event.stopPropagation();
                  setFilter(false);
                  filterTrigger.current?.focus();
                }}
              >
                <button
                  className="explore-filter-trigger"
                  ref={filterTrigger}
                  type="button"
                  aria-expanded={filter}
                  aria-controls={filter ? "explore-filter-panel" : undefined}
                  onClick={() => {
                    if (!filter) setBudgetDraft(max);
                    setFilter(!filter);
                  }}
                >
                  <MaterialIcons name="tune" size={16} color={filter ? "#FCC61C" : "#14263E"} />
                  Filters{preferenceCount ? ` (${preferenceCount})` : ""}
                </button>
                {filter && (
                  <section id="explore-filter-panel" className="explore-filters" aria-label="Explore filters">
                    <header className="explore-filters-header">
                      <h2 style={{ fontFamily: fontDisplay }}>Filters</h2>
                      <button
                        className="explore-filters-reset"
                        type="button"
                        disabled={!preferenceCount && !budgetDraft}
                        onClick={() => {
                          setType("");
                          setSourceFilter("");
                          setDirectOnly(false);
                          setCornerPlot(false);
                          setMax("");
                          setBudgetDraft("");
                        }}
                      >
                        Reset
                      </button>
                    </header>

                    <div className="explore-filters-grid">
                      <fieldset className="explore-filter-group">
                        <legend>Property type</legend>
                        <div className="explore-filter-types">
                          {types.map(([id, text]) => (
                            <button
                              key={id}
                              type="button"
                              aria-pressed={type === id}
                              onClick={() => {
                                setShowAllLocations(false);
                                setType(id);
                                if (id) {
                                  setDirectOnly(false);
                                  setSourceFilter("");
                                  setCornerPlot(false);
                                }
                              }}
                            >
                              {id ? text : "All types"}
                            </button>
                          ))}
                        </div>
                      </fieldset>

                      <form className="explore-filter-group explore-filter-budget" onSubmit={(event) => {
                        event.preventDefault();
                        const value = budgetDraft.replace(/^0+/, "");
                        setMax(value);
                        setBudgetDraft(value);
                      }}>
                        <label htmlFor="explore-max-budget">Maximum price</label>
                        <div className="explore-filter-price">
                          <span aria-hidden="true">₹</span>
                          <input
                            id="explore-max-budget"
                            inputMode="numeric"
                            value={budgetDraft}
                            onChange={(event) => setBudgetDraft(event.target.value.replace(/[^0-9]/g, "").slice(0, 12))}
                            placeholder="Any budget"
                          />
                        </div>
                        <button type="submit" disabled={budgetDraft === max} data-applied={Boolean(max) && budgetDraft === max} aria-label="Apply maximum price">Apply</button>
                      </form>
                    </div>
                  </section>
                )}
              </div>

              {/* Action 3: List / Map Toggle Button */}
              <TouchableOpacity
                style={[exploreStyles.viewToggleBtn, isMobile && { paddingHorizontal: 8, height: 46 }]}
                onPress={() => setMap(!map)}
                activeOpacity={0.8}
              >
                <MaterialIcons name={map ? "view-list" : "map"} size={17} color="#14263E" />
                <Text style={exploreStyles.viewToggleText}>
                  {map ? "List view" : "Map view"}
                </Text>
              </TouchableOpacity>
            </div>
          </View>

          {/* Quick Filter Chips Row + All Locations on Map Button */}
          <View style={[exploreStyles.quickChipsRow, isMobile && exploreStyles.quickChipsRowMobile]}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={isMobile ? undefined : { flex: 1, minWidth: 0 }}
              contentContainerStyle={[exploreStyles.quickChipsScroll, isMobile && { flexWrap: "nowrap", gap: 7, paddingRight: 8 }]}
            >
              {/* Chip 1: Verified properties only (Always Active) */}
              <TouchableOpacity
                style={exploreStyles.chipVerified}
                activeOpacity={0.8}
              >
                <MaterialIcons name="check-circle" size={14} color="#0B8A3E" />
                <Text style={exploreStyles.chipVerifiedText}>{isMobile ? "Verified only" : "Verified properties only"}</Text>
              </TouchableOpacity>

              {/* Chip 2: Direct from Malik */}
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ selected: directOnly }}
                style={[
                  exploreStyles.chipDefault,
                  directOnly && exploreStyles.chipDefaultActive,
                ]}
                onPress={() => selectQuickFilter("direct")}
                activeOpacity={0.8}
                {...(Platform.OS === "web" ? ({ "aria-pressed": directOnly } as any) : {})}
              >
                <Text
                  style={[
                    exploreStyles.chipDefaultText,
                    directOnly && exploreStyles.chipDefaultTextActive,
                  ]}
                >
                  {isMobile ? "Direct from owner" : "Direct from Malik"}
                </Text>
              </TouchableOpacity>

              {([
                ["owner", "Posted by Owner"],
                ["agent", "Posted by Agents"],
                ["malikse", "Posted by MalikSe"],
              ] as const).map(([key, chipLabel]) => (
                <TouchableOpacity
                  key={key}
                  accessibilityRole="button"
                  accessibilityState={{ selected: sourceFilter === key }}
                  style={[
                    exploreStyles.chipDefault,
                    sourceFilter === key && exploreStyles.chipDefaultActive,
                  ]}
                  onPress={() => selectQuickFilter(`source:${key}`)}
                  activeOpacity={0.8}
                  {...(Platform.OS === "web" ? ({ "aria-pressed": sourceFilter === key } as any) : {})}
                >
                  <Text
                    style={[
                      exploreStyles.chipDefaultText,
                      sourceFilter === key && exploreStyles.chipDefaultTextActive,
                    ]}
                  >
                    {chipLabel}
                  </Text>
                </TouchableOpacity>
              ))}

              {/* Chip 3: Independent House */}
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ selected: type === "house" }}
                style={[
                  exploreStyles.chipDefault,
                  type === "house" && exploreStyles.chipBlueActive,
                ]}
                onPress={() => selectQuickFilter("type:house")}
                activeOpacity={0.8}
                {...(Platform.OS === "web" ? ({ "aria-pressed": type === "house" } as any) : {})}
              >
                <Text
                  style={[
                    exploreStyles.chipDefaultText,
                    type === "house" && exploreStyles.chipBlueTextActive,
                  ]}
                >
                  Independent House
                </Text>
              </TouchableOpacity>

              {/* Chip 4: Residential Land / Plot */}
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ selected: type === "land" }}
                style={[
                  exploreStyles.chipDefault,
                  type === "land" && exploreStyles.chipBlueActive,
                ]}
                onPress={() => selectQuickFilter("type:land")}
                activeOpacity={0.8}
                {...(Platform.OS === "web" ? ({ "aria-pressed": type === "land" } as any) : {})}
              >
                <Text
                  style={[
                    exploreStyles.chipDefaultText,
                    type === "land" && exploreStyles.chipBlueTextActive,
                  ]}
                >
                  {isMobile ? "Land / Plot" : "Residential Land / Plot"}
                </Text>
              </TouchableOpacity>

              {/* Chip 5: Corner Plot (30ft+ Road) */}
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ selected: cornerPlot }}
                style={[
                  exploreStyles.chipDefault,
                  cornerPlot && exploreStyles.chipDefaultActive,
                ]}
                onPress={() => selectQuickFilter("corner")}
                activeOpacity={0.8}
                {...(Platform.OS === "web" ? ({ "aria-pressed": cornerPlot } as any) : {})}
              >
                <Text
                  style={[
                    exploreStyles.chipDefaultText,
                    cornerPlot && exploreStyles.chipDefaultTextActive,
                  ]}
                >
                  Corner Plot (30ft+ Road)
                </Text>
              </TouchableOpacity>

              {/* Chip 6: Commercial / Showroom */}
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ selected: type === "shop" || type === "commercial" }}
                style={[
                  exploreStyles.chipDefault,
                  (type === "shop" || type === "commercial") && exploreStyles.chipBlueActive,
                ]}
                onPress={() => selectQuickFilter("type:shop")}
                activeOpacity={0.8}
                {...(Platform.OS === "web"
                  ? ({ "aria-pressed": type === "shop" || type === "commercial" } as any)
                  : {})}
              >
                <Text
                  style={[
                    exploreStyles.chipDefaultText,
                    (type === "shop" || type === "commercial") && exploreStyles.chipBlueTextActive,
                  ]}
                >
                  {isMobile ? "Commercial" : "Commercial / Showroom"}
                </Text>
              </TouchableOpacity>
            </ScrollView>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Show all available property locations on map"
              accessibilityState={{ selected: showAllLocations }}
              style={[
                exploreStyles.allOnMapBtn,
                showAllLocations && exploreStyles.allOnMapBtnActive,
                isMobile && exploreStyles.allOnMapBtnMobile,
              ]}
              onPress={() => {
                setShowAllLocations(true);
                clearAllFilters();
                setMap(true);
                setFitAllRequest({ nonce: Date.now() });
                if (typeof document !== "undefined") {
                  requestAnimationFrame(() => {
                    document
                      .querySelector(".leaflet-container")
                      ?.scrollIntoView({ behavior: "smooth", block: "center" });
                  });
                }
              }}
              activeOpacity={0.85}
              {...(Platform.OS === "web"
                ? ({
                    "aria-pressed": showAllLocations,
                    title: "Show all available property locations across India on the map",
                  } as any)
                : {})}
            >
              <MaterialIcons name="public" size={15} color="#FCC61C" />
              <Text style={exploreStyles.allOnMapBtnText}>All on map</Text>
            </TouchableOpacity>
          </View>
        </View>

        {!!searchNotice && (
          <View style={exploreStyles.searchNoticeBox}>
            <MaterialIcons name="info-outline" size={16} color="#8C4518" />
            <Text style={exploreStyles.searchNoticeText}>{searchNotice}</Text>
          </View>
        )}

        <ErrorBox text={feed.error} onRetry={() => void feed.refresh()} />
        {feed.loading && <ActivityIndicator color="#14263E" />}

        <div className="explore-map-summary">
          {activeFiltersCount === 0 && (
            <Text style={exploreStyles.statusText}>
              {showAllLocations ? (
                <>
                  Showing all verified plots &amp; houses across <Text style={exploreStyles.statusBold}>all states</Text>
                </>
              ) : (
                <>
                  Showing verified plots &amp; houses across <Text style={exploreStyles.statusBold}>38 districts</Text>
                </>
              )}
            </Text>
          )}
          {(!isMobile || !map) && (
            <View style={exploreStyles.statusCountPill}>
              <View style={exploreStyles.pulseGreenDot} />
              <Text style={exploreStyles.statusCountText}>
                {feed.loading && !feed.data
                  ? "Loading matching listings…"
                  : `${finalProperties.length} matching ${finalProperties.length === 1 ? "listing" : "listings"}`}
                {map && hasExactMapPins
                  ? " · Tap a map pin to preview"
                  : map && approxAreas.length > 0
                    ? " · Approximate area counts"
                    : ""}
              </Text>
            </View>
          )}
          {activeFiltersCount > 0 && (
            <div className="explore-active-filters" role="group" aria-label="Active filters">
              <span>Active filters</span>
              {activeFilterTags.map(({ key, label, clear }) => (
                <button key={key} type="button" aria-label={`Remove filter: ${label}`} onClick={clear}>
                  <span>{label}</span>
                  <MaterialIcons name="close" size={14} color="#FCC61C" />
                </button>
              ))}
              <button type="button" className="explore-clear-filters" onClick={clearAllFilters}>
                <MaterialIcons name="close" size={15} color="#14263E" />
                Clear all
              </button>
            </div>
          )}
        </div>

        {/* Advisor privacy notice when exact coordinates are masked until check-in verification */}
        {map && maskedListingsCount > 0 && (
          <View style={exploreStyles.searchNoticeBox}>
            <MaterialIcons name="lock-outline" size={16} color="#8C4518" />
            <Text style={exploreStyles.searchNoticeText}>
              {hasExactMapPins
                ? `${maskedListingsCount} ${maskedListingsCount === 1 ? "listing has its" : "listings have their"} exact pin hidden until check-in verification — shown as approximate area counts.`
                : `Exact pins are hidden for Advisor accounts until a buyer's 4-digit check-in code is verified. Showing approximate area counts for ${maskedListingsCount} ${maskedListingsCount === 1 ? "listing" : "listings"} — tap a bubble to filter that area.`}
            </Text>
          </View>
        )}

        {/* Interactive Map with Home-matched Overlay HUD */}
        {map && (
          <View style={[exploreStyles.mapWrapper, isMobile && { height: 370, borderRadius: 18 }]}>
            {/* Top-Left Cadastral Grid Badge */}
            <View
              style={[
                exploreStyles.mapCadastralBadge,
                isMobile && { top: 10, left: 10, maxWidth: "88%" as any, paddingHorizontal: 10, paddingVertical: 5 },
              ]}
            >
              <View style={exploreStyles.pulseGreenDot} />
              <Text style={[exploreStyles.mapCadastralTitle, { flexShrink: 1 }]} numberOfLines={1}>
                {showAllLocations
                  ? (isMobile ? "All India Property Grid" : "All Available Property Locations")
                  : (isMobile ? "Bihar Property GPS Grid" : "Bihar Property & Boundary Map Grid")}
              </Text>
              <View style={exploreStyles.epsgTag}>
                <Text style={exploreStyles.epsgTagText}>EPSG:7760</Text>
              </View>
            </View>

            {/* Map Layer Switcher (Top-Right on Desktop, Bottom-Left on Mobile) */}
            <View
              style={[
                exploreStyles.mapLayerSwitchPills,
                isMobile ? exploreStyles.mapLayerSwitchMobile : exploreStyles.mapLayerSwitchDesktop,
              ]}
            >
              <TouchableOpacity
                style={[
                  exploreStyles.layerBtn,
                  isMobile && exploreStyles.layerBtnMobile,
                  mapLayer === "standard" && exploreStyles.layerBtnActive,
                ]}
                onPress={() => setMapLayer("standard")}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    exploreStyles.layerBtnText,
                    mapLayer === "standard" && exploreStyles.layerBtnTextActive,
                  ]}
                >
                  Standard
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  exploreStyles.layerBtn,
                  isMobile && exploreStyles.layerBtnMobile,
                  mapLayer === "satellite" && exploreStyles.layerBtnActive,
                ]}
                onPress={() => setMapLayer("satellite")}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    exploreStyles.layerBtnText,
                    mapLayer === "satellite" && exploreStyles.layerBtnTextActive,
                  ]}
                >
                  Satellite
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  exploreStyles.layerBtn,
                  isMobile && exploreStyles.layerBtnMobile,
                  mapLayer === "mouza" && exploreStyles.layerBtnActive,
                ]}
                onPress={() => setMapLayer("mouza")}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    exploreStyles.layerBtnText,
                    mapLayer === "mouza" && exploreStyles.layerBtnTextActive,
                  ]}
                >
                  Boundaries
                </Text>
              </TouchableOpacity>
            </View>

            <VerifiedPropertyMap
              properties={finalProperties}
              approxAreas={approxAreas}
              onSelectArea={handleSelectApproxArea}
              onSelect={select}
              selectedId={selected ? String(selected._id ?? selected.id ?? "") : null}
              focus={activeFocus}
              zoomRequest={clusterZoom}
              fitAllRequest={fitAllRequest}
              mapLayer={mapLayer}
              showControls
            />
            {!isMobile && (() => {
              const selectedKey = selected ? String(selected._id ?? selected.id ?? "") : "";
              if (!selectedKey) return null;
              const visibleKeys = new Set(
                finalProperties.map((p) => String(p._id ?? p.id ?? ""))
              );
              if (!visibleKeys.has(selectedKey)) return null;
              const group = selectedCluster.filter((p) =>
                visibleKeys.has(String(p._id ?? p.id ?? ""))
              );
              const hasCluster = group.length > 1;
              const clusterIdx = hasCluster
                ? Math.max(
                    0,
                    group.findIndex((p) => String(p._id ?? p.id ?? "") === selectedKey)
                  )
                : 0;
              const lats = group.map((p) => Number(p?.location?.lat)).filter(Number.isFinite);
              const lngs = group.map((p) => Number(p?.location?.lng)).filter(Number.isFinite);
              const canZoomSplit =
                hasCluster &&
                lats.length > 1 &&
                lngs.length > 1 &&
                Math.max(
                  Math.max(...lats) - Math.min(...lats),
                  Math.max(...lngs) - Math.min(...lngs)
                ) > 0.0005;
              const openSelected = () => router.push(`/property/${selectedKey}` as any);
              const stepCluster = (delta: number) => {
                if (!hasCluster) return;
                const next = (clusterIdx + delta + group.length) % group.length;
                setSelected(group[next]);
              };
              const areaText = formatExploreArea(
                selected.sellableArea || selected.totalArea,
                areaUnit
              );
              const distText = formatDistance(selected);
              return (
                <View
                  style={exploreStyles.mapFloatingPreview}
                  {...(Platform.OS === "web"
                    ? ({
                        role: "dialog",
                        "aria-label": selected.title || "Selected property preview",
                        onMouseDown: (e: any) => e.stopPropagation(),
                        onClick: (e: any) => e.stopPropagation(),
                      } as any)
                    : {})}
                >
                  {hasCluster && (
                    <View style={exploreStyles.mapClusterBar}>
                      <Text style={exploreStyles.mapClusterLabel} numberOfLines={1}>
                        {`${clusterIdx + 1} of ${group.length} here`}
                      </Text>
                      <View style={exploreStyles.mapClusterActions}>
                        {canZoomSplit && (
                          <TouchableOpacity
                            accessibilityLabel="Zoom in to separate listings"
                            style={exploreStyles.mapClusterZoomBtn}
                            onPress={() =>
                              setClusterZoom({
                                lat: Number(selected.location.lat),
                                lng: Number(selected.location.lng),
                                nonce: Date.now(),
                              })
                            }
                            activeOpacity={0.8}
                          >
                            <MaterialIcons name="zoom-in" size={14} color="#14263E" />
                            <Text style={exploreStyles.mapClusterZoomText}>Zoom in</Text>
                          </TouchableOpacity>
                        )}
                        <TouchableOpacity
                          accessibilityLabel="Previous listing at this location"
                          style={exploreStyles.mapClusterNavBtn}
                          onPress={() => stepCluster(-1)}
                          activeOpacity={0.75}
                        >
                          <MaterialIcons name="chevron-left" size={16} color="#14263E" />
                        </TouchableOpacity>
                        <TouchableOpacity
                          accessibilityLabel="Next listing at this location"
                          style={exploreStyles.mapClusterNavBtn}
                          onPress={() => stepCluster(1)}
                          activeOpacity={0.75}
                        >
                          <MaterialIcons name="chevron-right" size={16} color="#14263E" />
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}
                  <View style={exploreStyles.mapFloatingRow}>
                    <TouchableOpacity
                      activeOpacity={0.92}
                      onPress={openSelected}
                      style={exploreStyles.mapFloatingThumbWrap}
                    >
                      <PropertyImage
                        source={{ uri: resolvePropertyPhotoUrl(selected) }}
                        fallbackUri={getFallbackPropertyPhotoUrl(selected)}
                        thumbnailWidth={320}
                        isPublic
                        style={StyleSheet.absoluteFill}
                        resizeMode="cover"
                      />
                    </TouchableOpacity>
                    <View style={exploreStyles.mapFloatingBody}>
                      <View style={exploreStyles.mapFloatingTopRow}>
                        <View style={exploreStyles.mapFloatingTypePill}>
                          <Text style={exploreStyles.mapFloatingTypeText} numberOfLines={1}>
                            {String(selected.type || "Property").toUpperCase()}
                          </Text>
                        </View>
                        <Text style={exploreStyles.mapFloatingLoc} numberOfLines={1}>
                          {[selected.location?.area, selected.location?.district]
                            .filter(Boolean)
                            .join(", ") || "Bihar"}
                        </Text>
                        <TouchableOpacity
                          accessibilityLabel="Close property preview"
                          onPress={() => {
                            setSelected(null);
                            setSelectedCluster([]);
                          }}
                          style={exploreStyles.mapFloatingCloseBtn}
                          activeOpacity={0.75}
                        >
                          <MaterialIcons name="close" size={16} color="#14263E" />
                        </TouchableOpacity>
                      </View>
                      <TouchableOpacity activeOpacity={0.8} onPress={openSelected}>
                        <Text style={exploreStyles.mapFloatingTitle} numberOfLines={1}>
                          {selected.title || "Verified property"}
                        </Text>
                        <View style={exploreStyles.mapFloatingMetaRow}>
                          <Text style={exploreStyles.mapFloatingPrice}>
                            {money(selected.price)}
                          </Text>
                          {Boolean(areaText) && (
                            <Text style={exploreStyles.mapFloatingMeta} numberOfLines={1}>
                              {areaText}
                            </Text>
                          )}
                          {Boolean(distText) && (
                            <Text style={exploreStyles.mapFloatingMeta} numberOfLines={1}>
                              {`· ${distText}`}
                            </Text>
                          )}
                        </View>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={exploreStyles.mapFloatingCta}
                        onPress={openSelected}
                        activeOpacity={0.85}
                      >
                        <Text style={exploreStyles.mapFloatingCtaText}>View Property</Text>
                        <MaterialIcons name="arrow-forward" size={15} color="#14263E" />
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              );
            })()}
            {(resolvingSearch || feed.loading) && (
              <View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  bottom: 14,
                  right: 14,
                  zIndex: 550,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  backgroundColor: "rgba(255, 255, 255, 0.96)",
                  borderWidth: 1,
                  borderColor: "rgba(20, 38, 62, 0.1)",
                  borderRadius: 999,
                  paddingHorizontal: 12,
                  paddingVertical: 7,
                }}
              >
                <ActivityIndicator size="small" color="#14263E" />
                <Text style={{ fontFamily: font, fontSize: 12, fontWeight: "700", color: "#14263E" }}>
                  {resolvingSearch ? "Locating address on map…" : "Loading properties…"}
                </Text>
              </View>
            )}
          </View>
        )}

        {/* On mobile, dock the selected property preview directly beneath the map so pins and layer pills stay clear. */}
        {map && isMobile && (() => {
          const selectedKey = selected ? String(selected._id ?? selected.id ?? "") : "";
          if (!selectedKey) return null;
          const visibleKeys = new Set(
            finalProperties.map((p) => String(p._id ?? p.id ?? ""))
          );
          if (!visibleKeys.has(selectedKey)) return null;
          const group = selectedCluster.filter((p) =>
            visibleKeys.has(String(p._id ?? p.id ?? ""))
          );
          const hasCluster = group.length > 1;
          const clusterIdx = hasCluster
            ? Math.max(
                0,
                group.findIndex((p) => String(p._id ?? p.id ?? "") === selectedKey)
              )
            : 0;
          const lats = group.map((p) => Number(p?.location?.lat)).filter(Number.isFinite);
          const lngs = group.map((p) => Number(p?.location?.lng)).filter(Number.isFinite);
          const canZoomSplit =
            hasCluster &&
            lats.length > 1 &&
            lngs.length > 1 &&
            Math.max(
              Math.max(...lats) - Math.min(...lats),
              Math.max(...lngs) - Math.min(...lngs)
            ) > 0.0005;
          const openSelected = () => router.push(`/property/${selectedKey}` as any);
          const stepCluster = (delta: number) => {
            if (!hasCluster) return;
            const next = (clusterIdx + delta + group.length) % group.length;
            setSelected(group[next]);
          };
          const areaText = formatExploreArea(
            selected.sellableArea || selected.totalArea,
            areaUnit
          );
          const distText = formatDistance(selected);
          return (
            <View
              style={exploreStyles.mapDockedPreviewMobile}
              {...(Platform.OS === "web"
                ? ({
                    role: "dialog",
                    "aria-label": selected.title || "Selected property preview",
                  } as any)
                : {})}
            >
              {hasCluster && (
                <View style={exploreStyles.mapClusterBar}>
                  <Text style={exploreStyles.mapClusterLabel} numberOfLines={1}>
                    {`${clusterIdx + 1} of ${group.length} here`}
                  </Text>
                  <View style={exploreStyles.mapClusterActions}>
                    {canZoomSplit && (
                      <TouchableOpacity
                        accessibilityLabel="Zoom in to separate listings"
                        style={exploreStyles.mapClusterZoomBtn}
                        onPress={() =>
                          setClusterZoom({
                            lat: Number(selected.location.lat),
                            lng: Number(selected.location.lng),
                            nonce: Date.now(),
                          })
                        }
                        activeOpacity={0.8}
                      >
                        <MaterialIcons name="zoom-in" size={14} color="#14263E" />
                        <Text style={exploreStyles.mapClusterZoomText}>Zoom in</Text>
                      </TouchableOpacity>
                    )}
                    <TouchableOpacity
                      accessibilityLabel="Previous listing at this location"
                      style={exploreStyles.mapClusterNavBtn}
                      onPress={() => stepCluster(-1)}
                      activeOpacity={0.75}
                    >
                      <MaterialIcons name="chevron-left" size={16} color="#14263E" />
                    </TouchableOpacity>
                    <TouchableOpacity
                      accessibilityLabel="Next listing at this location"
                      style={exploreStyles.mapClusterNavBtn}
                      onPress={() => stepCluster(1)}
                      activeOpacity={0.75}
                    >
                      <MaterialIcons name="chevron-right" size={16} color="#14263E" />
                    </TouchableOpacity>
                  </View>
                </View>
              )}
              <View style={exploreStyles.mapFloatingRow}>
                <TouchableOpacity
                  activeOpacity={0.92}
                  onPress={openSelected}
                  style={exploreStyles.mapFloatingThumbWrap}
                >
                  <PropertyImage
                    source={{ uri: resolvePropertyPhotoUrl(selected) }}
                    fallbackUri={getFallbackPropertyPhotoUrl(selected)}
                    thumbnailWidth={320}
                    isPublic
                    style={StyleSheet.absoluteFill}
                    resizeMode="cover"
                  />
                </TouchableOpacity>
                <View style={exploreStyles.mapFloatingBody}>
                  <View style={exploreStyles.mapFloatingTopRow}>
                    <View style={exploreStyles.mapFloatingTypePill}>
                      <Text style={exploreStyles.mapFloatingTypeText} numberOfLines={1}>
                        {String(selected.type || "Property").toUpperCase()}
                      </Text>
                    </View>
                    <Text style={exploreStyles.mapFloatingLoc} numberOfLines={1}>
                      {[selected.location?.area, selected.location?.district]
                        .filter(Boolean)
                        .join(", ") || "Bihar"}
                    </Text>
                    <TouchableOpacity
                      accessibilityLabel="Close property preview"
                      onPress={() => {
                        setSelected(null);
                        setSelectedCluster([]);
                      }}
                      style={exploreStyles.mapFloatingCloseBtn}
                      activeOpacity={0.75}
                    >
                      <MaterialIcons name="close" size={16} color="#14263E" />
                    </TouchableOpacity>
                  </View>
                  <TouchableOpacity activeOpacity={0.8} onPress={openSelected}>
                    <Text style={exploreStyles.mapFloatingTitle} numberOfLines={1}>
                      {selected.title || "Verified property"}
                    </Text>
                    <View style={exploreStyles.mapFloatingMetaRow}>
                      <Text style={exploreStyles.mapFloatingPrice}>
                        {money(selected.price)}
                      </Text>
                      {Boolean(areaText) && (
                        <Text style={exploreStyles.mapFloatingMeta} numberOfLines={1}>
                          {areaText}
                        </Text>
                      )}
                      {Boolean(distText) && (
                        <Text style={exploreStyles.mapFloatingMeta} numberOfLines={1}>
                          {`· ${distText}`}
                        </Text>
                      )}
                    </View>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={exploreStyles.mapFloatingCta}
                    onPress={openSelected}
                    activeOpacity={0.85}
                  >
                    <Text style={exploreStyles.mapFloatingCtaText}>View Property</Text>
                    <MaterialIcons name="arrow-forward" size={15} color="#14263E" />
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          );
        })()}

        {/* Recommended Properties Grid Section */}
        <View style={exploreStyles.bottomSection}>
          {/* Section Header */}
          <View style={[exploreStyles.sectionHeaderRow, showSortDropdown && { zIndex: 2 }, isMobile && { flexDirection: "column", alignItems: "stretch", gap: 12 }]}>
            <View style={[exploreStyles.sectionHeaderLeft, isMobile && { flex: undefined, width: "100%", minWidth: 0 }]}>
              <Text style={exploreStyles.sectionEyebrow}>VERIFIED INVENTORY</Text>
              <Text style={[exploreStyles.sectionTitle, isMobile && { fontSize: 22, lineHeight: 28 }]}>{sectionHeading}</Text>
              <Text style={exploreStyles.sectionSubtitle}>
                {activeFiltersCount > 0
                  ? `Showing ${finalProperties.length} matching reviewed ${finalProperties.length === 1 ? "property" : "properties"}${nearby?.label ? ` within ${NEARBY_RADIUS_KM} km of ${nearby.label}` : ""}`
                  : `Showing ${finalProperties.length.toLocaleString()} platform-reviewed ${finalProperties.length === 1 ? "property" : "properties"}`}
              </Text>
            </View>

            <View style={[exploreStyles.sectionHeaderRight, isMobile && { width: "100%", flexDirection: "column", alignItems: "stretch", gap: 8 }]}>
              {/* Action Bar: Request Field Verification & Compare */}
              <View style={[exploreStyles.actionBar, isMobile && { flexWrap: "nowrap", alignItems: "stretch" }]}>
                <TouchableOpacity
                  style={[exploreStyles.btnVerify, isMobile && { flex: 1.25, minWidth: 0, justifyContent: "center", minHeight: 44, paddingHorizontal: 8 }]}
                  accessibilityLabel="Ask about field verification"
                  onPress={() => {
                    const property = compareProps[0];
                    router.push(property?._id
                      ? `/support?referenceKind=property&referenceId=${encodeURIComponent(property._id)}`
                      : "/support");
                  }}
                  activeOpacity={0.85}
                >
                  <MaterialIcons name="verified-user" size={14} color="#FCC61C" />
                  <Text style={exploreStyles.btnVerifyText}>{isMobile ? "Field verification" : "Ask about field verification"}</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[exploreStyles.btnCompare, isMobile && { flex: 1, minWidth: 0, justifyContent: "center", minHeight: 44, paddingHorizontal: 8, gap: 5 }, compareProps.length < 2 && { opacity: 0.55 }]}
                  accessibilityRole="button"
                  accessibilityLabel="Compare properties"
                  disabled={compareProps.length < 2}
                  accessibilityState={{ disabled: compareProps.length < 2 }}
                  onPress={() => setShowCompareModal(true)}
                  activeOpacity={0.85}
                >
                  <MaterialIcons name="compare-arrows" size={17} color="#14263E" />
                  <Text style={exploreStyles.btnCompareText}>Compare</Text>
                  <View style={exploreStyles.compareBadge}>
                    <Text style={exploreStyles.compareBadgeText}>{compareProps.length}</Text>
                  </View>
                </TouchableOpacity>
              </View>

              {/* Sort Dropdown */}
              <View style={[exploreStyles.sortRow, isMobile && { width: "100%" }]}>
                <Text style={exploreStyles.sortLabel}>Sort by</Text>
                <TouchableOpacity
                  style={[exploreStyles.sortDropdownBtn, isMobile && { flex: 1, minHeight: 44, justifyContent: "space-between" }]}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: showSortDropdown }}
                  onPress={() => setShowSortDropdown(!showSortDropdown)}
                  activeOpacity={0.8}
                >
                  <Text style={exploreStyles.sortDropdownText}>
                    {sortBy === "recommended"
                      ? "Recommended"
                      : sortBy === "price_asc"
                        ? "Price: Low to High"
                        : sortBy === "price_desc"
                          ? "Price: High to Low"
                          : sortBy === "area_desc"
                            ? "Area: Largest First"
                            : "Recently Added"}
                  </Text>
                  <MaterialIcons name="keyboard-arrow-down" size={16} color="rgba(20, 38, 62, 0.58)" />
                </TouchableOpacity>

                {showSortDropdown && (
                  <View style={[exploreStyles.sortPopover, isMobile && { top: 49, minWidth: 0, width: "100%" }]}>
                    {[
                      { id: "recommended", label: "Recommended" },
                      { id: "price_asc", label: "Price: Low to High" },
                      { id: "price_desc", label: "Price: High to Low" },
                      { id: "area_desc", label: "Area: Largest First" },
                      { id: "newest", label: "Recently Added" },
                    ].map((opt) => (
                      <TouchableOpacity
                        key={opt.id}
                        accessibilityRole="button"
                        accessibilityState={{ selected: sortBy === opt.id }}
                        style={[
                          exploreStyles.sortOption,
                          sortBy === opt.id && exploreStyles.sortOptionActive,
                        ]}
                        onPress={() => {
                          setSortBy(opt.id as typeof sortBy);
                          setVisibleLimit(8);
                          setShowSortDropdown(false);
                        }}
                        activeOpacity={0.7}
                      >
                        <Text
                          style={[
                            exploreStyles.sortOptionText,
                            sortBy === opt.id && exploreStyles.sortOptionTextActive,
                          ]}
                        >
                          {opt.label}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}
              </View>
            </View>
          </View>

          <View style={exploreStyles.exploreGrid}>
            {visibleProperties.map((p: any, idx: number) => {
              const isSaved = !!savedMap[p._id];
              const title = p.title || label(p);
              const location = [p.location?.district, p.location?.state].filter(Boolean).join(", ");
              const distance = formatDistance(p);
              const locality = p.corridor || p.location?.mauza || p.location?.block;
              const propertyType = types.find(([id]) => id === p.type)?.[1] || p.type;
              const area = p.sellableArea || p.totalArea;
              const feature = getCardFeature(p);

              return (
                <div
                  key={p._id}
                  className="explore-property-card"
                  style={{ width: cardWidth }}
                >
                  <Pressable
                    accessibilityRole="link"
                    accessibilityLabel={`View ${title}`}
                    onPress={() => router.push(`/property/${p._id}` as any)}
                    style={exploreStyles.cardLink}
                  >
                    <View style={exploreStyles.cardMedia}>
                      <PropertyImage
                        source={{ uri: resolvePropertyPhotoUrl(p, idx) }}
                        fallbackUri={getFallbackPropertyPhotoUrl(p, idx)}
                        thumbnailWidth={500}
                        isPublic
                        style={{ width: "100%", height: "100%" }}
                        resizeMode="cover"
                      />
                      <View
                        style={[
                          exploreStyles.cardVerifiedBadge,
                          p.listingSource === "malikse"
                            ? { backgroundColor: "#14263E" }
                            : p.listingSource === "agent"
                              ? { backgroundColor: "#E6F0FD", borderWidth: 1, borderColor: "#BFD5F8" }
                              : null,
                        ]}
                      >
                        <MaterialIcons
                          name={p.listingSource === "agent" ? "badge" : "verified-user"}
                          size={12}
                          color={
                            p.listingSource === "malikse"
                              ? "#FCC61C"
                              : p.listingSource === "agent"
                                ? "#1F5FBF"
                                : "#0B8A3E"
                          }
                        />
                        <Text
                          style={[
                            exploreStyles.cardVerifiedText,
                            p.listingSource === "malikse"
                              ? { color: "#FCC61C" }
                              : p.listingSource === "agent"
                                ? { color: "#1F5FBF" }
                                : null,
                          ]}
                        >
                          {p.listingSource === "malikse"
                            ? "Posted by MalikSe"
                            : p.listingSource === "agent"
                              ? "Posted by Agent"
                              : "Verified"}
                        </Text>
                      </View>
                      {locality && (
                        <View style={exploreStyles.cardCorridorPill}>
                          <Text style={exploreStyles.cardCorridorText} numberOfLines={1}>{locality}</Text>
                        </View>
                      )}
                    </View>

                    <View style={exploreStyles.cardBody}>
                      <View style={exploreStyles.cardPriceRow}>
                        <Text style={exploreStyles.cardPriceText}>{money(p.price)}</Text>
                        {p.negotiable === true && <Text style={exploreStyles.cardNegotiable}>Negotiable</Text>}
                      </View>
                      <Text style={exploreStyles.cardTitleText} numberOfLines={2}>{title}</Text>
                      {(location || distance) && (
                        <View style={exploreStyles.cardLocationRow}>
                          <MaterialIcons name="location-on" size={14} color="#627187" />
                          <Text style={exploreStyles.cardLocationText} numberOfLines={1}>
                            {[location, distance].filter(Boolean).join(" · ")}
                          </Text>
                        </View>
                      )}
                      {(propertyType || area > 0 || feature) && (
                        <View style={exploreStyles.cardSpecsRow}>
                          {propertyType && (
                            <View style={exploreStyles.cardTypePill}>
                              <Text style={exploreStyles.cardTypeText}>{propertyType}</Text>
                            </View>
                          )}
                          {area > 0 && (
                            <View style={exploreStyles.cardArea}>
                              <MaterialIcons name="straighten" size={14} color="#627187" />
                              <Text style={exploreStyles.cardSpecText}>{formatExploreArea(area, areaUnit)}</Text>
                            </View>
                          )}
                          {feature && <Text style={exploreStyles.cardSpecText}>{feature}</Text>}
                        </View>
                      )}
                    </View>
                  </Pressable>

                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={isSaved ? `Remove ${title} from saved properties` : `Save ${title}`}
                    accessibilityState={{ selected: isSaved }}
                    style={exploreStyles.cardHeartBtn}
                    onPress={() => void toggleWishlist(p._id)}
                    activeOpacity={0.8}
                  >
                    <MaterialIcons
                      name={isSaved ? "favorite" : "favorite-border"}
                      size={24}
                      color={isSaved ? "#FCC61C" : "#FFFFFF"}
                      style={{ textShadowColor: "#14263E", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 }}
                    />
                  </TouchableOpacity>
                </div>
              );
            })}
          </View>

          {finalProperties.length === 0 && !feed.loading && !resolvingSearch && (
            <Empty
              title="No matches yet"
              text={
                nearby?.label
                  ? `No verified properties within ${NEARBY_RADIUS_KM} km of ${nearby.label} match your current filters.`
                  : "Try a different address, district, or budget."
              }
              action={
                activeFiltersCount > 0 ? (
                  <Button title="Show all properties" secondary onPress={clearAllFilters} />
                ) : undefined
              }
            />
          )}

          {/* Load More Button */}
          {visibleLimit < finalProperties.length && (
            <TouchableOpacity
              style={exploreStyles.loadMoreBtn}
              onPress={() => setVisibleLimit((prev) => prev + 8)}
              activeOpacity={0.85}
            >
              <Text style={exploreStyles.loadMoreBtnText}>
                Load more properties ▾
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Compare Modal */}
      <Modal
        visible={showCompareModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowCompareModal(false)}
      >
        <View style={exploreStyles.modalOverlay}>
          <View style={exploreStyles.modalContent}>
            <View style={exploreStyles.modalHeader}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <MaterialIcons name="compare-arrows" size={20} color="#14263E" />
                <Text style={exploreStyles.modalTitle}>Compare properties</Text>
              </View>
              <TouchableOpacity accessibilityLabel="Close comparison" hitSlop={8} onPress={() => setShowCompareModal(false)}>
                <MaterialIcons name="close" size={20} color="rgba(20, 38, 62, 0.55)" />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: "68vh" as any }} contentContainerStyle={exploreStyles.compareTable}>
              {compareProps.map((cp: any, cIdx: number) => (
                <View key={cp._id || cIdx} style={exploreStyles.compareCol}>
                  <Text style={{ fontFamily: font, fontSize: 14, fontWeight: "800", color: "#14263E", marginBottom: 4 }} numberOfLines={2}>
                    {cp.title}
                  </Text>
                  <Text style={{ fontFamily: font, fontSize: 19, fontWeight: "800", color: "#14263E", marginBottom: 12 }}>
                    {money(cp.price)}
                  </Text>
                  <View style={exploreStyles.compareRow}>
                    <Text style={exploreStyles.compareLabel}>Type:</Text>
                    <Text style={exploreStyles.compareVal}>{types.find(([id]) => id === cp.type)?.[1] || cp.type || "Unavailable"}</Text>
                  </View>
                  <View style={exploreStyles.compareRow}>
                    <Text style={exploreStyles.compareLabel}>Location:</Text>
                    <Text style={exploreStyles.compareVal}>{[cp.location?.district, cp.location?.state].filter(Boolean).join(", ") || "Unavailable"}</Text>
                  </View>
                  <View style={exploreStyles.compareRow}>
                    <Text style={exploreStyles.compareLabel}>Area:</Text>
                    <Text style={exploreStyles.compareVal}>{formatExploreArea(cp.sellableArea || cp.totalArea, areaUnit)}</Text>
                  </View>
                  <View style={exploreStyles.compareRow}>
                    <Text style={exploreStyles.compareLabel}>Road Width:</Text>
                    <Text style={exploreStyles.compareVal}>{cp.roadWidth ? `${cp.roadWidth} ft` : "Unavailable"}</Text>
                  </View>
                  <View style={exploreStyles.compareRow}>
                    <Text style={exploreStyles.compareLabel}>Listing Check:</Text>
                    <Text style={[exploreStyles.compareVal, { color: "#0B8A3E" }]}>✓ Platform Reviewed</Text>
                  </View>

                  <TouchableOpacity
                    style={exploreStyles.compareActionBtn}
                    onPress={() => {
                      setShowCompareModal(false);
                      router.push(`/property/${cp._id}` as any);
                    }}
                  >
                    <Text style={exploreStyles.compareActionBtnText}>View Property Details</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

    </MarketplaceShell>
  );
}

const exploreStyles = StyleSheet.create({
  heroSection: {
    backgroundColor: "#14263E",
    position: "relative",
    overflow: "hidden",
    paddingTop: 22,
    paddingBottom: 68,
  },
  heroSectionMobile: {
    paddingTop: 18,
    paddingBottom: 52,
  },
  heroSunOrb: {
    position: "absolute",
    right: -110,
    top: -150,
    width: 360,
    height: 360,
    borderRadius: 180,
    backgroundColor: "#FCC61C",
  },
  heroSunOrbMobile: {
    right: -85,
    top: -105,
    width: 210,
    height: 210,
    borderRadius: 105,
    backgroundColor: "rgba(252, 198, 28, 0.16)",
  },
  heroCapsule: {
    position: "absolute",
    right: 210,
    top: -30,
    width: 120,
    height: 340,
    borderRadius: 60,
    backgroundColor: "#1C3556",
    transform: [{ rotate: "-30deg" }],
  },
  heroCapsuleMobile: {
    right: 24,
    top: -50,
    width: 78,
    height: 210,
  },
  heroInner: {
    position: "relative",
    zIndex: 2,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 16,
  },
  headerRowMobile: {
    flexDirection: "column",
    alignItems: "stretch",
    gap: 14,
  },
  headerLeft: {
    gap: 8,
  },
  headerLeftDesktop: {
    flex: 1,
    minWidth: 280,
  },
  headerLeftMobile: {
    width: "100%",
    minWidth: 0,
  },
  eyebrowRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 2,
  },
  eyebrowRowMobile: {
    flexWrap: "nowrap",
    gap: 6,
    width: "100%",
  },
  eyebrowPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255, 255, 255, 0.10)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.16)",
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
  },
  eyebrowPillMobile: {
    paddingHorizontal: 7,
    paddingVertical: 4,
    gap: 4,
    flexShrink: 1,
  },
  eyebrowPillText: {
    fontFamily: font,
    fontSize: 10.5,
    fontWeight: "800",
    letterSpacing: 1.0,
    color: "#FCC61C",
  },
  eyebrowPillTextMobile: {
    fontSize: 8.5,
    letterSpacing: 0.3,
    flexShrink: 1,
  },
  mainTitle: {
    fontSize: 33,
    fontWeight: "600",
    lineHeight: 39,
    color: "#FFFFFF",
    fontFamily: fontDisplay,
    letterSpacing: -0.7,
  },
  subtitleText: {
    fontSize: 14.5,
    color: "rgba(255, 255, 255, 0.74)",
    fontFamily: font,
    fontWeight: "500",
    maxWidth: 600,
    lineHeight: 21,
  },
  registryPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#ECFDF5",
    borderWidth: 1,
    borderColor: "#A7F3D0",
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    borderRadius: 999,
  },
  registryPillMobile: {
    paddingHorizontal: 7,
    paddingVertical: 4,
    gap: 4,
    flexShrink: 1,
  },
  registryPillText: {
    fontSize: 11,
    fontWeight: "800",
    color: "#0B8A3E",
    fontFamily: font,
  },
  registryPillTextMobile: {
    fontSize: 9,
    flexShrink: 1,
  },
  areaUnitContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 4,
    paddingLeft: 12,
    backgroundColor: "#14263E",
    borderWidth: 1,
    borderColor: "#60748D",
    borderRadius: 24,
  },
  areaUnitContainerMobile: {
    width: "100%",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 8,
  },
  areaUnitLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: "#FFFFFF",
    fontFamily: font,
  },
  areaUnitPills: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#243B55",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.16)",
    borderRadius: 999,
    padding: 3.5,
    gap: 2,
  },
  unitBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  unitBtnMobile: {
    paddingHorizontal: 5,
    paddingVertical: 7,
    flex: 1,
    alignItems: "center",
  },
  unitBtnActive: {
    backgroundColor: "#FCC61C",
    ...Platform.select({
      web: {
        boxShadow: "0 6px 14px -4px rgba(232, 174, 0, 0.6)",
      },
    }),
  },
  unitBtnText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#F6F8FC",
    fontFamily: font,
  },
  unitBtnTextActive: {
    color: "#14263E",
    fontWeight: "800",
  },
  mainContentWrap: {
    marginTop: -44,
    position: "relative",
    zIndex: 10,
    gap: 14,
  },
  searchBoxCard: {
    position: "relative",
    zIndex: 40,
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.08)",
    padding: 16,
    gap: 14,
    ...Platform.select({
      web: {
        boxShadow: "0 1px 0 rgba(20, 38, 62, 0.05), 0 22px 44px -18px rgba(12, 26, 44, 0.34)",
      },
    }),
  },
  searchNoticeBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FCEBD9",
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 12,
  },
  searchNoticeText: {
    flex: 1,
    fontFamily: font,
    fontSize: 12.5,
    fontWeight: "600",
    color: "#8C4518",
  },
  controlsRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 10,
  },
  inputFieldWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FAF8F2",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.12)",
    borderRadius: 14,
    paddingHorizontal: 13,
    height: 46,
    gap: 8,
  },
  inputFieldDesktop: {
    flex: 2,
    minWidth: 200,
  },
  districtFieldWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FAF8F2",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.12)",
    borderRadius: 14,
    paddingHorizontal: 13,
    height: 46,
    gap: 8,
  },
  districtFieldDesktop: {
    flex: 1.5,
    minWidth: 170,
  },
  fieldFullMobile: {
    width: "100%",
    minWidth: 0,
    height: 50,
    paddingHorizontal: 11,
    borderRadius: 12,
    backgroundColor: "#F8F7F2",
  },
  searchInputMobile: {
    fontSize: 16,
    fontWeight: "500",
    height: 24,
  },
  searchFieldContent: {
    flex: 1,
    minWidth: 0,
    justifyContent: "center",
  },
  searchFieldLabel: {
    fontFamily: font,
    fontSize: 10,
    fontWeight: "800",
    lineHeight: 13,
    color: "#14263E",
  },
  textInput: {
    minWidth: 0,
    fontSize: 13.5,
    fontWeight: "600",
    color: "#14263E",
    fontFamily: font,
    height: 22,
    padding: 0,
  },
  searchBtn: {
    flexDirection: "row",
    backgroundColor: "#FCC61C",
    borderRadius: 999,
    paddingHorizontal: 22,
    height: 46,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    ...Platform.select({
      web: {
        cursor: "pointer",
        boxShadow: "0 12px 22px -10px rgba(232, 174, 0, 0.85), inset 0 1px 0 rgba(255, 255, 255, 0.5)",
      },
    }),
  },
  searchBtnText: {
    fontSize: 14,
    fontWeight: "800",
    color: "#14263E",
    fontFamily: font,
  },
  viewToggleBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FAF8F2",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.14)",
    borderRadius: 999,
    paddingHorizontal: 15,
    height: 46,
    gap: 6,
    ...Platform.select({
      web: { cursor: "pointer" },
    }),
  },
  viewToggleText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#14263E",
    fontFamily: font,
  },
  quickChipsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingTop: 2,
  },
  quickChipsRowMobile: {
    flexDirection: "column",
    alignItems: "stretch",
    gap: 8,
  },
  quickChipsScroll: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  allOnMapBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minWidth: 112,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: "#14263E",
    borderWidth: 1,
    borderColor: "#14263E",
    flexShrink: 0,
    ...Platform.select({
      web: {
        cursor: "pointer",
        boxShadow: "0 4px 12px -4px rgba(20, 38, 62, 0.35)",
      },
    }),
  },
  allOnMapBtnActive: {
    borderColor: "#FCC61C",
    borderWidth: 1.5,
  },
  allOnMapBtnMobile: {
    alignSelf: "flex-end",
    minWidth: 120,
    height: 38,
  },
  allOnMapBtnText: {
    fontSize: 12.5,
    fontWeight: "800",
    color: "#FFFFFF",
    fontFamily: font,
  },
  chipVerified: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#ECFDF5",
    borderWidth: 1,
    borderColor: "#A7F3D0",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6.5,
  },
  chipVerifiedText: {
    fontSize: 12,
    fontWeight: "800",
    color: "#0B8A3E",
    fontFamily: font,
  },
  chipDefault: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.12)",
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 6.5,
    ...Platform.select({
      web: { cursor: "pointer" },
    }),
  },
  chipDefaultActive: {
    backgroundColor: "#14263E",
    borderColor: "#14263E",
  },
  chipDefaultText: {
    fontSize: 12,
    fontWeight: "700",
    color: "rgba(20, 38, 62, 0.72)",
    fontFamily: font,
  },
  chipDefaultTextActive: {
    color: "#FCC61C",
    fontWeight: "800",
  },
  chipBlueActive: {
    backgroundColor: "#14263E",
    borderColor: "#14263E",
  },
  chipBlueTextActive: {
    color: "#FCC61C",
    fontWeight: "800",
  },
  statusText: {
    fontSize: 13,
    color: "rgba(20, 38, 62, 0.62)",
    fontFamily: font,
    fontWeight: "500",
  },
  statusBold: {
    color: "#14263E",
    fontWeight: "800",
  },
  statusCountPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.08)",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  statusCountText: {
    fontFamily: font,
    fontSize: 12,
    fontWeight: "700",
    color: "#14263E",
  },
  mapWrapper: {
    position: "relative",
    zIndex: 1,
    height: 490,
    borderRadius: 24,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.12)",
    backgroundColor: "#E9E4D5",
    ...Platform.select({
      web: {
        isolation: "isolate",
        boxShadow: "0 1px 0 rgba(20, 38, 62, 0.04), 0 20px 42px -20px rgba(20, 38, 62, 0.28)",
      },
    }),
  },
  mapCadastralBadge: {
    position: "absolute",
    top: 14,
    left: 14,
    zIndex: 500,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: "rgba(255, 255, 255, 0.96)",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.1)",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6.5,
    ...Platform.select({
      web: {
        boxShadow: "0 8px 20px -6px rgba(12, 26, 44, 0.22)",
        backdropFilter: "blur(8px)",
      },
    }),
  },
  pulseGreenDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#0B8A3E",
  },
  mapCadastralTitle: {
    fontSize: 11.5,
    fontWeight: "800",
    color: "#14263E",
    fontFamily: font,
  },
  epsgTag: {
    backgroundColor: "#FFF1C0",
    borderWidth: 1,
    borderColor: "rgba(232, 174, 0, 0.35)",
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 1.5,
  },
  epsgTagText: {
    fontSize: 9.5,
    fontWeight: "800",
    color: "#14263E",
    fontFamily: font,
  },
  mapLayerSwitchPills: {
    position: "absolute",
    zIndex: 500,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255, 255, 255, 0.96)",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.1)",
    borderRadius: 999,
    padding: 3.5,
    gap: 2,
    ...Platform.select({
      web: {
        boxShadow: "0 8px 20px -6px rgba(12, 26, 44, 0.22)",
        backdropFilter: "blur(8px)",
      },
    }),
  },
  mapLayerSwitchDesktop: {
    top: 14,
    right: 14,
  },
  mapLayerSwitchMobile: {
    bottom: 12,
    left: 10,
    padding: 3,
  },
  layerBtn: {
    paddingHorizontal: 12,
    paddingVertical: 5.5,
    borderRadius: 999,
  },
  layerBtnMobile: {
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  layerBtnActive: {
    backgroundColor: "#14263E",
  },
  layerBtnText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: "rgba(20, 38, 62, 0.68)",
    fontFamily: font,
  },
  layerBtnTextActive: {
    color: "#FCC61C",
    fontWeight: "800",
  },
  selectedPreviewCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.1)",
    padding: 16,
    gap: 14,
    ...Platform.select({
      web: { boxShadow: "0 1px 0 rgba(20,38,62,.04), 0 18px 34px -18px rgba(20,38,62,.28)" },
    }),
  },
  selectedActionBtn: {
    height: 46,
    borderRadius: 999,
    backgroundColor: "#FCC61C",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 22,
    ...Platform.select({
      web: {
        cursor: "pointer",
        boxShadow: "0 12px 22px -10px rgba(232, 174, 0, 0.8)",
      },
    }),
  },
  selectedActionBtnText: {
    fontFamily: font,
    fontSize: 14,
    fontWeight: "800",
    color: "#14263E",
  },
  mapFloatingPreview: {
    position: "absolute",
    bottom: 24,
    right: 14,
    width: 400,
    maxWidth: "calc(100% - 28px)" as any,
    zIndex: 620,
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: "rgba(20, 38, 62, 0.14)",
    padding: 10,
    gap: 8,
    ...Platform.select({
      web: {
        boxShadow: "0 16px 38px -10px rgba(12, 26, 44, 0.36)",
      },
    }),
  },
  mapDockedPreviewMobile: {
    marginTop: 10,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: "rgba(20, 38, 62, 0.14)",
    padding: 10,
    gap: 8,
    ...Platform.select({
      web: {
        boxShadow: "0 10px 24px -10px rgba(12, 26, 44, 0.22)",
      },
    }),
  },
  mapFloatingRow: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: 12,
  },
  mapClusterBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: "#E8ECF2",
    gap: 8,
  },
  mapClusterLabel: {
    fontFamily: font,
    fontSize: 11.5,
    fontWeight: "800",
    color: "#14263E",
    flex: 1,
  },
  mapClusterActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  mapClusterZoomBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    height: 26,
    paddingHorizontal: 8,
    borderRadius: 999,
    backgroundColor: "#FFF6D6",
    borderWidth: 1,
    borderColor: "#F2D57E",
    ...Platform.select({ web: { cursor: "pointer" } }),
  },
  mapClusterZoomText: {
    fontFamily: font,
    fontSize: 11,
    fontWeight: "800",
    color: "#14263E",
  },
  mapClusterNavBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
    ...Platform.select({ web: { cursor: "pointer" } }),
  },
  mapFloatingThumbWrap: {
    width: 108,
    minHeight: 108,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: "#E9E4D5",
    ...Platform.select({ web: { cursor: "pointer" } }),
  },
  mapFloatingBody: {
    flex: 1,
    minWidth: 0,
    justifyContent: "space-between",
    gap: 5,
  },
  mapFloatingTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  mapFloatingTypePill: {
    backgroundColor: "#FFF1C0",
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  mapFloatingTypeText: {
    fontFamily: font,
    fontSize: 10,
    fontWeight: "800",
    color: "#14263E",
  },
  mapFloatingLoc: {
    flex: 1,
    minWidth: 0,
    fontFamily: font,
    fontSize: 11.5,
    fontWeight: "600",
    color: "#64748B",
  },
  mapFloatingCloseBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
    ...Platform.select({ web: { cursor: "pointer" } }),
  },
  mapFloatingTitle: {
    fontFamily: font,
    fontSize: 14,
    fontWeight: "800",
    color: "#14263E",
  },
  mapFloatingMetaRow: {
    flexDirection: "row",
    alignItems: "baseline",
    flexWrap: "wrap",
    gap: 5,
  },
  mapFloatingPrice: {
    fontFamily: font,
    fontSize: 15,
    fontWeight: "800",
    color: "#0B8A3E",
  },
  mapFloatingMeta: {
    fontFamily: font,
    fontSize: 11.5,
    fontWeight: "600",
    color: "#475569",
  },
  mapFloatingCta: {
    height: 34,
    borderRadius: 999,
    backgroundColor: "#FCC61C",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 14,
    marginTop: 2,
    ...Platform.select({ web: { cursor: "pointer" } }),
  },
  mapFloatingCtaText: {
    fontFamily: font,
    fontSize: 12.5,
    fontWeight: "800",
    color: "#14263E",
  },
  bottomSection: {
    marginTop: 18,
    marginBottom: 42,
  },
  sectionHeaderRow: {
    position: "relative",
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 16,
    marginBottom: 18,
  },
  sectionHeaderLeft: {
    flex: 1,
    minWidth: 280,
    gap: 4,
  },
  sectionEyebrow: {
    fontFamily: font,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.6,
    color: "rgba(20, 38, 62, 0.52)",
  },
  sectionTitle: {
    fontSize: 27,
    fontWeight: "600",
    color: "#14263E",
    fontFamily: fontDisplay,
    letterSpacing: -0.5,
  },
  sectionSubtitle: {
    fontSize: 13.5,
    color: "rgba(20, 38, 62, 0.62)",
    fontFamily: font,
    fontWeight: "500",
  },
  sectionHeaderRight: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 12,
    justifyContent: "flex-end",
    position: "relative",
  },
  sortRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    position: "relative",
  },
  sortLabel: {
    fontSize: 12.5,
    color: "rgba(20, 38, 62, 0.58)",
    fontFamily: font,
    fontWeight: "700",
  },
  sortDropdownBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.14)",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    ...Platform.select({
      web: { cursor: "pointer" },
    }),
  },
  sortDropdownText: {
    fontSize: 12.5,
    fontWeight: "700",
    color: "#14263E",
    fontFamily: font,
  },
  sortPopover: {
    position: "absolute",
    top: 42,
    right: 0,
    zIndex: 600,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.1)",
    borderRadius: 14,
    padding: 6,
    minWidth: 230,
    gap: 2,
    ...Platform.select({
      web: {
        boxShadow: "0 16px 34px -10px rgba(12, 26, 44, 0.25)",
      },
    }),
  },
  sortOption: {
    paddingHorizontal: 12,
    paddingVertical: 8.5,
    borderRadius: 10,
    ...Platform.select({
      web: { cursor: "pointer" },
    }),
  },
  sortOptionActive: {
    backgroundColor: "#FFF1C0",
  },
  sortOptionText: {
    fontSize: 12.5,
    color: "#14263E",
    fontFamily: font,
    fontWeight: "600",
  },
  sortOptionTextActive: {
    color: "#14263E",
    fontWeight: "800",
  },
  actionBar: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
  },
  btnVerify: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#14263E",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    ...Platform.select({
      web: {
        cursor: "pointer",
        boxShadow: "0 8px 18px -6px rgba(20, 38, 62, 0.35)",
      },
    }),
  },
  btnVerifyText: {
    color: "#FCC61C",
    fontSize: 12,
    fontWeight: "800",
    fontFamily: font,
  },
  btnCompare: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: "#FFF2C4",
    borderWidth: 1,
    borderColor: "#E5BF54",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    ...Platform.select({
      web: {
        cursor: "pointer",
      },
    }),
  },
  btnCompareText: {
    fontSize: 12,
    fontWeight: "800",
    color: "#14263E",
    fontFamily: font,
  },
  compareBadge: {
    backgroundColor: "#FCC61C",
    borderRadius: 999,
    minWidth: 20,
    height: 20,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 5,
  },
  compareBadgeText: {
    fontSize: 10.5,
    fontWeight: "800",
    color: "#14263E",
    fontFamily: font,
  },
  exploreGrid: {
    position: "relative",
    zIndex: 0,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 16,
    marginTop: 6,
    marginBottom: 22,
  },
  cardLink: {
    flex: 1,
    ...Platform.select({ web: { cursor: "pointer" } }),
  },
  cardMedia: {
    aspectRatio: 1.72,
    position: "relative",
    backgroundColor: "#E9E4D5",
    overflow: "hidden",
    zIndex: 0,
  },
  placeholderIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: "#FFF1C0",
    alignItems: "center",
    justifyContent: "center",
  },
  cardVerifiedBadge: {
    position: "absolute",
    top: 11,
    left: 11,
    zIndex: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(255, 255, 255, 0.96)",
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
    ...Platform.select({
      web: { boxShadow: "0 4px 10px rgba(12, 26, 44, 0.14)" },
    }),
  },
  cardVerifiedText: {
    color: "#0B8A3E",
    fontSize: 11,
    fontWeight: "800",
    fontFamily: font,
  },
  cardHeartBtn: {
    position: "absolute",
    top: 11,
    right: 11,
    zIndex: 10,
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    ...Platform.select({
      web: {
        cursor: "pointer",
      },
    }),
  },
  cardCorridorPill: {
    position: "absolute",
    bottom: 10,
    left: 10,
    maxWidth: "86%",
    zIndex: 10,
    backgroundColor: "rgba(20, 38, 62, 0.88)",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3.5,
  },
  cardCorridorText: {
    color: "#FCC61C",
    fontSize: 10.5,
    fontWeight: "800",
    fontFamily: font,
  },
  cardPlaceholderText: {
    fontSize: 12.5,
    fontWeight: "700",
    color: "#14263E",
    fontFamily: font,
    marginTop: 8,
    textAlign: "center",
  },
  cardBody: {
    flex: 1,
    padding: 15,
    gap: 7,
    ...Platform.select({
      web: { cursor: "pointer" },
    }),
  },
  cardPriceRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 6,
  },
  cardPriceText: {
    fontSize: 20,
    fontWeight: "800",
    color: "#14263E",
    fontFamily: font,
    letterSpacing: -0.4,
  },
  cardNegotiable: {
    fontFamily: font,
    fontSize: 11,
    fontWeight: "700",
    color: "#14263E",
    backgroundColor: "#FFF2C4",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  cardTitleText: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "800",
    color: "#14263E",
    fontFamily: font,
  },
  cardLocationRow: { flexDirection: "row", alignItems: "center", gap: 4, flexGrow: 1 },
  cardLocationText: {
    fontSize: 12.5,
    color: "#526174",
    fontFamily: font,
    fontWeight: "500",
    flex: 1,
  },
  cardSpecsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginTop: 4,
    paddingTop: 9,
    borderTopWidth: 1,
    borderTopColor: "rgba(20, 38, 62, 0.08)",
    flexWrap: "wrap",
  },
  cardTypePill: {
    backgroundColor: "#F7F4EC",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
  },
  cardTypeText: {
    fontSize: 11,
    fontWeight: "800",
    color: "#14263E",
    fontFamily: font,
  },
  cardSpecText: {
    fontSize: 12,
    color: "#14263E",
    fontFamily: font,
    fontWeight: "700",
    flexShrink: 1,
  },
  cardArea: { flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 1 },
  loadMoreBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.14)",
    borderRadius: 999,
    paddingVertical: 12,
    width: "100%",
    maxWidth: 420,
    alignSelf: "center",
    marginTop: 8,
    ...Platform.select({
      web: {
        cursor: "pointer",
        boxShadow: "0 4px 12px rgba(20, 38, 62, 0.06)",
      },
    }),
  },
  loadMoreBtnText: {
    color: "#14263E",
    fontSize: 13.5,
    fontWeight: "800",
    fontFamily: font,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(12, 26, 44, 0.62)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  modalContent: {
    backgroundColor: "#FFFFFF",
    borderRadius: 22,
    padding: 22,
    width: "100%",
    maxWidth: 640,
    gap: 14,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.08)",
    ...Platform.select({
      web: {
        boxShadow: "0 24px 48px -18px rgba(12, 26, 44, 0.36)",
      },
    }),
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(20, 38, 62, 0.08)",
    paddingBottom: 12,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "600",
    color: "#14263E",
    fontFamily: fontDisplay,
  },
  compareTable: {
    flexDirection: "row",
    gap: 14,
    flexWrap: "wrap",
  },
  compareCol: {
    flex: 1,
    minWidth: 210,
    backgroundColor: "#FAF8F2",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.08)",
    padding: 15,
    gap: 8,
  },
  compareRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(20, 38, 62, 0.08)",
    paddingVertical: 5,
  },
  compareLabel: {
    fontSize: 12,
    color: "rgba(20, 38, 62, 0.6)",
    fontFamily: font,
  },
  compareVal: {
    flexShrink: 1,
    textAlign: "right",
    fontSize: 12,
    fontWeight: "800",
    color: "#14263E",
    fontFamily: font,
  },
  compareActionBtn: {
    backgroundColor: "#FCC61C",
    borderRadius: 999,
    paddingVertical: 11,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
    ...Platform.select({
      web: {
        cursor: "pointer",
        boxShadow: "0 10px 20px -10px rgba(232, 174, 0, 0.8)",
      },
    }),
  },
  compareActionBtnText: {
    color: "#14263E",
    fontSize: 13,
    fontWeight: "800",
    fontFamily: font,
  },
});

function SavedPropertyCard({
  property: p,
  onRemoved,
}: {
  property: any;
  onRemoved?: () => void;
}) {
  const router = useRouter();
  const action = useAction();
  const [removed, setRemoved] = useState(false);
  const { width } = useWindowDimensions();
  const isMobile = width < 720;

  const handleToggleWishlist = async () => {
    action.run(async () => {
      const result = await userService.toggleWishlist(p._id);
      if (!result.isWishlisted) {
        setRemoved(true);
        if (onRemoved) onRemoved();
      }
    });
  };

  if (removed) return null;

  const photoUrl = p.media?.photos?.[0];
  const formattedPrice = money(p.price);
  const district = p.location?.district || "Bihar";
  const state = p.location?.state || "Bihar";
  const area = p.totalArea || p.sellableArea;
  const propType =
    types.find((t) => t[0] === p.type)?.[1] ||
    (p.type ? String(p.type).toUpperCase() : "PROPERTY");

  return (
    <View style={[savedCardStyles.cardContainer, isMobile && { flexDirection: "column" }]}>
      {/* Left: Thumbnail & Badges */}
      <Pressable
        style={[savedCardStyles.thumbnailWrap, isMobile && { width: "100%", height: 180 }]}
        onPress={() => router.push(`/property/${p._id}` as any)}
        accessibilityRole="button"
        accessibilityLabel={`View ${label(p)}`}
      >
        {photoUrl ? (
          <PropertyImage
            source={{ uri: photoUrl }}
            fallbackUri={getFallbackPropertyPhotoUrl(p)}
            thumbnailWidth={400}
            isPublic={p.status === "verified"}
            style={StyleSheet.absoluteFill}
            resizeMode="cover"
          />
        ) : (
          <View style={[StyleSheet.absoluteFill, savedCardStyles.placeholderWrap]}>
            <MaterialIcons name="roofing" size={38} color="#94A3B8" />
            <Text style={savedCardStyles.placeholderText}>Verified Space</Text>
          </View>
        )}
        <View style={savedCardStyles.badgeOverlay}>
          <View
            style={[
              savedCardStyles.verifiedBadge,
              p.listingSource === "malikse"
                ? { backgroundColor: "#14263E" }
                : p.listingSource === "agent"
                  ? { backgroundColor: "#E6F0FD", borderWidth: 1, borderColor: "#BFD5F8" }
                  : null,
            ]}
          >
            <MaterialIcons
              name={p.listingSource === "agent" ? "badge" : "verified"}
              size={13}
              color={
                p.listingSource === "malikse"
                  ? "#FCC61C"
                  : p.listingSource === "agent"
                    ? "#1F5FBF"
                    : "#059669"
              }
            />
            <Text
              style={[
                savedCardStyles.verifiedBadgeText,
                p.listingSource === "malikse"
                  ? { color: "#FCC61C" }
                  : p.listingSource === "agent"
                    ? { color: "#1F5FBF" }
                    : null,
              ]}
            >
              {p.listingSource === "malikse"
                ? "Posted by MalikSe"
                : p.listingSource === "agent"
                  ? "Posted by Agent"
                  : "Verified"}
            </Text>
          </View>
          <View style={savedCardStyles.typeBadge}>
            <Text style={savedCardStyles.typeBadgeText}>{propType}</Text>
          </View>
        </View>
      </Pressable>

      {/* Middle & Right: Rich Content & Actions */}
      <View style={savedCardStyles.contentWrap}>
        <View style={{ gap: 5 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <Text style={savedCardStyles.priceText}>{formattedPrice}</Text>
            {/* Heart bookmark button */}
            <TouchableOpacity
              onPress={handleToggleWishlist}
              disabled={action.busy}
              style={savedCardStyles.savedHeartBtn}
              accessibilityLabel={`Remove ${label(p)} from saved properties`}
              activeOpacity={0.8}
            >
              <MaterialIcons name="favorite" size={20} color="#E11D48" />
            </TouchableOpacity>
          </View>

          <Text
            style={savedCardStyles.titleText}
            numberOfLines={isMobile ? 2 : 1}
            onPress={() => router.push(`/property/${p._id}` as any)}
          >
            {label(p)}
          </Text>

          <View style={savedCardStyles.locationRow}>
            <MaterialIcons name="location-on" size={15} color="#64748B" />
            <Text style={savedCardStyles.locationText}>
              {p.location?.mauza ? `${p.location.mauza}, ` : ""}
              {district}, {state}
              {p.location?.pincode ? ` · ${p.location.pincode}` : ""}
            </Text>
          </View>
        </View>

        {/* Feature Specs Chips */}
        <View style={savedCardStyles.specsRow}>
          {!!area && (
            <View style={savedCardStyles.specChip}>
              <MaterialIcons name="square-foot" size={14} color="#0A45B5" />
              <Text style={savedCardStyles.specChipText}>{Number(area).toLocaleString("en-IN")} sq ft</Text>
            </View>
          )}
          {p.negotiable && (
            <View style={[savedCardStyles.specChip, { backgroundColor: "#ECFDF5", borderColor: "#A7F3D0" }]}>
              <MaterialIcons name="handshake" size={14} color="#059669" />
              <Text style={[savedCardStyles.specChipText, { color: "#059669" }]}>Price Negotiable</Text>
            </View>
          )}
          {p.badges?.siteVisited && (
            <View style={[savedCardStyles.specChip, { backgroundColor: "#F0FDF4", borderColor: "#BBF7D0" }]}>
              <MaterialIcons name="check" size={14} color="#16A34A" />
              <Text style={[savedCardStyles.specChipText, { color: "#16A34A" }]}>Map Location Checked</Text>
            </View>
          )}
        </View>

        <ErrorBox text={action.error} />

        {/* Action Row */}
        <View style={savedCardStyles.actionsRow}>
          <TouchableOpacity
            style={savedCardStyles.viewDetailsBtn}
            onPress={() => router.push(`/property/${p._id}` as any)}
            activeOpacity={0.85}
          >
            <Text style={savedCardStyles.viewDetailsText}>View Full Details</Text>
            <MaterialIcons name="arrow-forward" size={15} color="#FFFFFF" />
          </TouchableOpacity>


        </View>
      </View>
    </View>
  );
}

function SavedComparison({ rows }: { rows: any[] }) {
  const [firstId, setFirstId] = useState("");
  const [secondId, setSecondId] = useState("");
  const first = rows.find((item) => item._id === firstId) ?? rows.find((item) => item._id !== secondId) ?? rows[0];
  const second = rows.find((item) => item._id === secondId && item._id !== first._id)
    ?? rows.find((item) => item._id !== first._id);

  return (
    <details className="saved-compare">
      <summary>Compare saved properties</summary>
      <div className="saved-compare-grid">
        {[first, second].map((item, index) => {
          const other = index === 0 ? second : first;
          const area = Number(item.sellableArea || item.totalArea || 0);
          return (
            <div className="saved-compare-card" key={index}>
              <label>Property {index + 1}
                <select value={item._id} onChange={(event) => (index === 0 ? setFirstId : setSecondId)(event.target.value)}>
                  {rows.map((option) => (
                    <option key={option._id} value={option._id} disabled={option._id === other._id}>{label(option)}</option>
                  ))}
                </select>
              </label>
              <dl>
                <div><dt>Price</dt><dd>{item.price > 0 ? money(item.price) : "Unavailable"}</dd></div>
                <div><dt>Location</dt><dd>{[item.location?.district, item.location?.state].filter(Boolean).join(", ") || "Unavailable"}</dd></div>
                <div><dt>Area</dt><dd>{area > 0 ? `${area.toLocaleString("en-IN")} sq ft` : "Unavailable"}</dd></div>
              </dl>
              <Link to={`/property/${item._id}`}>View property →</Link>
            </div>
          );
        })}
      </div>
    </details>
  );
}

export function WishlistScreen() {
  const user = useAuthStore((state) => state.user);
  const feed = useData(user ? "/users/wishlist" : null, [user?.id]);
  const [sort, setSort] = useState<"saved" | "price">("saved");
  const rows = [...(feed.data || [])];
  if (sort === "price") rows.sort((a, b) => a.price - b.price);
  const showIntro = !user || (!feed.loading && !feed.error && rows.length === 0);

  return (
    <MarketplaceShell>
      <section className="saved-page" aria-labelledby="saved-page-title">
        <header className="saved-page-header">
          <h1 id="saved-page-title" style={{ fontFamily: fontDisplay }}>Saved properties</h1>
          <p>Keep the places you like together while you decide.</p>
        </header>

        {showIntro && (
          <div className="saved-page-intro">
            <div className="saved-page-intro-copy">
              <span className="saved-page-illustration" aria-hidden="true">
                <span className="saved-page-illustration-sheet"><MaterialIcons name="home" size={28} color="#14263E" /></span>
                <span className="saved-page-illustration-heart"><MaterialIcons name="favorite" size={15} color="#14263E" /></span>
              </span>
              <h2 style={{ fontFamily: fontDisplay }}>{user ? "Start your shortlist" : "Sign in to view saved properties"}</h2>
              <p>{user ? "Tap the heart on any listing to save it here." : "Save listings you like and come back to them anytime."}</p>
              <div className="saved-page-actions">
                {!user && <Link to="/login?returnTo=%2Fsaved">Sign in</Link>}
                <Link to="/search" className={user ? undefined : "saved-page-secondary"}>Explore properties <span aria-hidden="true">→</span></Link>
              </div>
            </div>
          </div>
        )}

        {user && (
          <>
            {rows.length > 0 && (
              <div className="saved-page-toolbar">
                <strong>{rows.length}{feed.nextCursor ? "+" : ""} saved {rows.length === 1 && !feed.nextCursor ? "property" : "properties"}</strong>
                <label>Sort by
                  <select value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}>
                    <option value="saved">Recently saved</option>
                    <option value="price">Lowest price</option>
                  </select>
                </label>
              </div>
            )}
            {rows.length >= 2 && <SavedComparison rows={rows} />}
            <ErrorBox text={feed.error} onRetry={() => void feed.refresh()} />
            {feed.loading && <ActivityIndicator color={C.blue} style={{ padding: 24 }} />}
            {rows.length > 0 && (
              <View style={{ gap: 12 }}>
                {rows.map((property) => (
                  <SavedPropertyCard key={property._id} property={property} onRemoved={() => {
                    feed.setData((items: any[] | null) => items?.filter((item) => item._id !== property._id) ?? []);
                  }} />
                ))}
              </View>
            )}
            {!!feed.nextCursor && (
              <Button title="Load more properties" secondary disabled={feed.loading} onPress={feed.loadMore} />
            )}
          </>
        )}
      </section>
    </MarketplaceShell>
  );
}
export function ProfileScreen() {
  const role = useAuthStore(state => state.user?.role);
  return role === "verifier" ? <Navigate to="/verifier/dashboard#account-settings" replace /> : <AccountProfile />;
}

export function VerifierAccountSettings() {
  return <AccountProfile embedded />;
}

function AccountProfile({ embedded = false }: { embedded?: boolean }) {
  const user = useAuthStore((x) => x.user),
    router = useRouter(),
    action = useAction(),
    [expandedSection, setExpandedSection] = useState<string | null>(embedded ? "personal_info" : null),
    [name, setName] = useState(user?.name || ""),
    [email, setEmail] = useState(user?.email || ""),
    [saveSuccess, setSaveSuccess] = useState(false),
    [oldPassword, setOldPassword] = useState(""),
    [newPassword, setNewPassword] = useState(""),
    [confirmPassword, setConfirmPassword] = useState(""),
    [showOldPassword, setShowOldPassword] = useState(false),
    [showNewPassword, setShowNewPassword] = useState(false),
    [showConfirmPassword, setShowConfirmPassword] = useState(false),
    [passwordBusy, setPasswordBusy] = useState(false),
    [passwordError, setPasswordError] = useState(""),
    [passwordSuccessModal, setPasswordSuccessModal] = useState<{
      visible: boolean;
      message: string;
      emailSent: boolean;
      email: string | null;
    } | null>(null),
    myListings = useData(user && user.role !== "verifier" ? "/properties/mine" : null, [user?.id]),
    mySaved = useData(user && !embedded ? "/users/wishlist" : null, [user?.id]),
    myVisits = useData(user && user.role !== "verifier" ? "/visits" : null, [user?.id]);

  useEffect(() => {
    if (!embedded) void authService.getMe().catch(() => { });
  }, [embedded]);

  useEffect(() => {
    if (user) {
      setName(user.name || "");
      setEmail(user.email || "");
    }
  }, [user?.name, user?.email]);

  const toggleSection = (section: string) => {
    setSaveSuccess(false);
    setPasswordError("");
    setExpandedSection((prev) => (prev === section ? null : section));
  };

  const isVerifierRole = user?.role === "verifier";
  const activeProfileModal =
    !isVerifierRole && (expandedSection === "personal_info" || expandedSection === "security")
      ? expandedSection
      : null;

  useEffect(() => {
    if (!activeProfileModal || typeof window === "undefined") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !action.busy && !passwordBusy) {
        setExpandedSection(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeProfileModal, action.busy, passwordBusy]);

  const handleSaveProfile = () => {
    action.run(async () => {
      await userService.updateProfile({ name, email });
      await authService.getMe();
      setSaveSuccess(true);
      setTimeout(() => {
        setSaveSuccess(false);
        setExpandedSection(null);
      }, 1800);
    });
  };

  const isGoogleAccount = Boolean(user?.isGoogleUser || (user as any)?.googleId);
  const hasExistingPassword = isGoogleAccount ? Boolean(user?.hasPassword) : user?.hasPassword !== false;

  const minPasswordLength = ["admin", "advisor", "verifier"].includes(user?.role || "") ? 8 : 6;

  const handleChangePassword = async () => {
    setPasswordError("");
    if (hasExistingPassword && !oldPassword.trim()) {
      setPasswordError("Please enter your current password.");
      return;
    }
    if (!newPassword) {
      setPasswordError("Please enter your new password.");
      return;
    }
    if (newPassword.length < minPasswordLength) {
      setPasswordError(
        minPasswordLength === 8
          ? "Staff passwords must be at least 8 characters long."
          : "New password must be at least 6 characters long."
      );
      return;
    }
    if (new TextEncoder().encode(newPassword).length > 72) {
      setPasswordError("New password must be at most 72 UTF-8 bytes.");
      return;
    }
    if (hasExistingPassword && newPassword === oldPassword) {
      setPasswordError("New password must be different from your current password.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("New password and confirm password do not match.");
      return;
    }

    setPasswordBusy(true);
    try {
      const res = await authService.changePassword({
        ...(hasExistingPassword ? { oldPassword } : {}),
        newPassword,
        confirmPassword,
      });

      setOldPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordError("");

      setPasswordSuccessModal({
        visible: true,
        message: res.message || (hasExistingPassword ? "Your password was changed successfully." : "Your account password has been created successfully."),
        emailSent: Boolean(res.emailSent),
        email: res.email || user?.email || null,
      });
    } catch (err: any) {
      setPasswordError(errorText(err));
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleClosePasswordModal = () => {
    setPasswordSuccessModal(null);
    setExpandedSection(null);
  };

  const isVerifier = user?.role === "verifier";
  const optionCardStyle = [profileStyles.optionCard, isVerifier && profileStyles.verifierOptionCard];
  const isApproved = approved(user);
  const conversations = useData(user?.role === "admin" ? "/inquiries" : null, [user?.id, user?.role]);
  if (user?.role === "admin") {
    return (
      <Protected>
        <AdminProfile
          key={user.id}
          user={user}
          listings={myListings.data}
          listingError={myListings.error}
          retry={myListings.refresh}
          saved={mySaved.data?.length}
          chats={conversations.data?.length}
        />
      </Protected>
    );
  }

  if (!user) {
    return (
      <MarketplaceShell>
        <section className="saved-page" aria-labelledby="account-page-title">
          <header className="saved-page-header">
            <h1 id="account-page-title" style={{ fontFamily: fontDisplay }}>Your account</h1>
          </header>
          <div className="saved-page-intro">
            <div className="saved-page-intro-copy">
              <span className="saved-page-illustration" aria-hidden="true">
                <span className="saved-page-illustration-sheet"><MaterialIcons name="person-outline" size={28} color="#14263E" /></span>
                <span className="saved-page-illustration-heart"><MaterialIcons name="lock-outline" size={15} color="#14263E" /></span>
              </span>
              <h2 style={{ fontFamily: fontDisplay }}>Sign in to manage your account</h2>
              <p>Manage your listings, revisit saved properties, and keep up with your conversations.</p>
              <div className="saved-page-actions">
                <Link to="/login?returnTo=%2Fprofile">Sign in / Register</Link>
                <Link to="/search" className="saved-page-secondary">Explore properties <span aria-hidden="true">→</span></Link>
              </div>
            </div>
          </div>
        </section>
      </MarketplaceShell>
    );
  }

  const settings = (
<div className={isVerifier ? "profile-settings-layout verifier-profile-settings" : "profile-settings-layout"}>
              <section className="profile-settings-group" id="profile-account-panel" aria-labelledby="profile-settings-title">
                <div className={isVerifier ? "verifier-security-heading" : undefined}>
                  <h2 id="profile-settings-title" tabIndex={isVerifier ? -1 : undefined}>Account &amp; security</h2>
                  {isVerifier && <p>Manage your contact details and password.</p>}
                </div>
                <div className={isVerifier ? "verifier-security-layout" : undefined} style={isVerifier ? undefined : { display: "contents" }}>
                  {isVerifier && <nav className="verifier-security-nav" aria-label="Account settings">
                    {([
                      ["personal_info", "person-outline", "Personal information"],
                      ["security", "lock-outline", "Security & password"],
                    ] as const).map(([id, icon, title]) => (
                      <button type="button" key={id} aria-pressed={expandedSection === id}
                        aria-controls={expandedSection === id ? "verifier-setting-" + id : undefined}
                        onClick={() => {
                          if (expandedSection !== id) toggleSection(id);
                        }}>
                        <span className="verifier-security-icon" aria-hidden="true"><MaterialIcons name={icon} size={21} color="currentColor" /></span>
                        <span>{title}</span>
                      </button>
                    ))}
                  </nav>}
                  {isVerifier && !expandedSection && <div className="verifier-security-empty">
                    <h3>Choose an account setting</h3>
                    <p>Select an option to view or update your account details.</p>
                  </div>}
                {/* 1. Personal Information Option */}
                <View style={{ gap: 10, display: isVerifier && expandedSection !== "personal_info" ? "none" : undefined }}>
                  {!isVerifier && <TouchableOpacity
                    style={optionCardStyle}
                    accessibilityRole="button"
                    onPress={() => toggleSection("personal_info")}
                    activeOpacity={0.8}
                  >
                    <View style={[profileStyles.optionIconBox, { backgroundColor: "#fff2c4" }]}>
                      <MaterialIcons name="manage-accounts" size={22} color="#14263e" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={profileStyles.optionTitle}>Personal information</Text>
                      <Text style={profileStyles.optionSubtitle}>Update your name, email, and contact details</Text>
                    </View>
                    <MaterialIcons name="chevron-right" size={22} color="#94A3B8" />
                  </TouchableOpacity>}

                  {isVerifier && expandedSection === "personal_info" && (
                    <View style={profileStyles.expandableBox} nativeID="verifier-setting-personal_info">
                      <View style={profileStyles.expandableHeader}>
                        <Text style={profileStyles.expandableTitle}>Update Personal Information</Text>
                        <TouchableOpacity onPress={() => setExpandedSection(null)}>
                          <MaterialIcons name="close" size={20} color="#64748B" />
                        </TouchableOpacity>
                      </View>

                      {saveSuccess && (
                        <View style={profileStyles.successBanner}>
                          <MaterialIcons name="check-circle" size={18} color="#059669" />
                          <Text style={profileStyles.successBannerText}>Profile updated successfully!</Text>
                        </View>
                      )}

                      {action.error ? <ErrorBox text={action.error} /> : null}

                      <View style={profileStyles.formInputWrap}>
                        <Text style={profileStyles.formInputLabel}>Full Name *</Text>
                        <TextInput
                          style={profileStyles.formTextInput}
                          value={name}
                          onChangeText={setName}
                          placeholder="Enter your full name"
                          placeholderTextColor="#94A3B8"
                        />
                      </View>

                      <View style={profileStyles.formInputWrap}>
                        <Text style={profileStyles.formInputLabel}>Email Address</Text>
                        <TextInput
                          style={profileStyles.formTextInput}
                          value={email}
                          onChangeText={setEmail}
                          placeholder="e.g. name@example.com"
                          placeholderTextColor="#94A3B8"
                          keyboardType="email-address"
                          autoCapitalize="none"
                        />
                      </View>

                      <View style={profileStyles.formInputWrap}>
                        <Text style={profileStyles.formInputLabel}>Registered Mobile Number</Text>
                        <View style={{ position: "relative", justifyContent: "center" }}>
                          <TextInput
                            style={[profileStyles.formTextInput, { backgroundColor: "#F8FAFC", color: "#64748B", paddingRight: 110 }]}
                            value={user.mobile ? `+91 ${user.mobile}` : ""}
                            editable={false}
                          />
                          <View style={{ position: "absolute", right: 10, flexDirection: "row", alignItems: "center", gap: 4 }}>
                            <MaterialIcons name="verified" size={14} color="#059669" />
                            <Text style={{ fontSize: 11, fontWeight: "700", color: "#059669" }}>OTP Verified</Text>
                          </View>
                        </View>
                      </View>

                      <View style={profileStyles.formActionsRow}>
                        <TouchableOpacity
                          style={[profileStyles.saveBtn, isVerifier && { backgroundColor: "#14263e", borderRadius: 999 }]}
                          onPress={handleSaveProfile}
                          disabled={action.busy}
                          activeOpacity={0.8}
                        >
                          {action.busy ? (
                            <ActivityIndicator size="small" color="#FCC61C" />
                          ) : (
                            <MaterialIcons name="check" size={18} color="#FCC61C" />
                          )}
                          <Text style={[profileStyles.saveBtnText, isVerifier && { color: "#fcc61c" }]}>
                            {action.busy ? "Saving Changes..." : "Save Changes"}
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={profileStyles.cancelBtn}
                          onPress={() => setExpandedSection(null)}
                          disabled={action.busy}
                          activeOpacity={0.8}
                        >
                          <Text style={profileStyles.cancelBtnText}>Cancel</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}
                </View>

                {/* 2. Security & Password Option */}
                <View style={{ gap: 10, display: isVerifier && expandedSection !== "security" ? "none" : undefined }}>
                  {!isVerifier && <TouchableOpacity
                    style={optionCardStyle}
                    accessibilityRole="button"
                    onPress={() => toggleSection("security")}
                    activeOpacity={0.8}
                  >
                    <View style={[profileStyles.optionIconBox, { backgroundColor: "#fff2c4" }]}>
                      <MaterialIcons name="lock-outline" size={22} color="#14263e" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={profileStyles.optionTitle}>
                        {hasExistingPassword ? "Security & password" : "Set account password"}
                      </Text>
                      <Text style={profileStyles.optionSubtitle}>
                        {hasExistingPassword
                          ? "Change password and secure your account credentials"
                          : "Create a password for direct email sign-in"}
                      </Text>
                    </View>
                    <MaterialIcons name="chevron-right" size={22} color="#94A3B8" />
                  </TouchableOpacity>}

                  {isVerifier && expandedSection === "security" && (
                    <View style={profileStyles.expandableBox} nativeID="verifier-setting-security">
                      <View style={profileStyles.expandableHeader}>
                        <View style={{ gap: 2 }}>
                          <Text style={profileStyles.expandableTitle}>
                            {hasExistingPassword ? "Change Account Password" : "Create Account Password"}
                          </Text>
                          <Text style={{ fontSize: 13, color: "#64748B" }}>
                            {hasExistingPassword
                              ? "Protect your account with a strong, distinct password"
                              : "You authenticated via Google. Set a password to also log in directly with your email"}
                          </Text>
                        </View>
                        <TouchableOpacity onPress={() => setExpandedSection(null)}>
                          <MaterialIcons name="close" size={20} color="#64748B" />
                        </TouchableOpacity>
                      </View>

                      <View style={[profileStyles.successBanner, { backgroundColor: "#F0FDF4", borderColor: "#BBF7D0" }]}>
                        <MaterialIcons name="shield" size={18} color="#16A34A" />
                        <Text style={[profileStyles.successBannerText, { color: "#15803D" }]}>
                          Encrypted credentials. An automated confirmation email is dispatched to your registered address upon change.
                        </Text>
                      </View>

                      {passwordError ? (
                        <ErrorBox text={passwordError} onRetry={handleChangePassword} />
                      ) : null}

                      {/* Current Password Input OR Google Account Notice */}
                      {hasExistingPassword ? (
                        <View style={profileStyles.formInputWrap}>
                          <Text style={profileStyles.formInputLabel}>Current Password *</Text>
                          <View style={{ position: "relative", justifyContent: "center" }}>
                            <TextInput
                              style={[profileStyles.formTextInput, { paddingRight: 45 }]}
                              value={oldPassword}
                              onChangeText={setOldPassword}
                              placeholder="Enter your current password"
                              placeholderTextColor="#94A3B8"
                              secureTextEntry={!showOldPassword}
                              autoCapitalize="none"
                            />
                            <TouchableOpacity
                              onPress={() => setShowOldPassword((prev) => !prev)}
                              style={profileStyles.eyeBtn}
                              accessibilityRole="button"
                              accessibilityLabel={showOldPassword ? "Hide password" : "Show password"}
                            >
                              <MaterialIcons
                                name={showOldPassword ? "visibility-off" : "visibility"}
                                size={20}
                                color="#64748B"
                              />
                            </TouchableOpacity>
                          </View>
                        </View>
                      ) : (
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#EFF6FF", borderWidth: 1, borderColor: "#BFDBFE", borderRadius: 12, padding: 14 }}>
                          <MaterialIcons name="account-circle" size={24} color="#0A45B5" />
                          <View style={{ flex: 1 }}>
                            <Text style={{ fontSize: 13, fontWeight: "700", color: "#1E3A8A" }}>
                              Google Sign-In Account ({user.email || "Active"})
                            </Text>
                            <Text style={{ fontSize: 12, color: "#2563EB", marginTop: 2 }}>
                              You authenticated via Google and do not have an existing password. You can set your new password below without entering an old password.
                            </Text>
                          </View>
                        </View>
                      )}

                      {/* New Password Input */}
                      <View style={profileStyles.formInputWrap}>
                        <Text style={profileStyles.formInputLabel}>New Password *</Text>
                        <View style={{ position: "relative", justifyContent: "center" }}>
                          <TextInput
                            style={[profileStyles.formTextInput, { paddingRight: 45 }]}
                            value={newPassword}
                            onChangeText={setNewPassword}
                            placeholder={`At least ${minPasswordLength} characters`}
                            placeholderTextColor="#94A3B8"
                            secureTextEntry={!showNewPassword}
                            autoCapitalize="none"
                          />
                          <TouchableOpacity
                            onPress={() => setShowNewPassword((prev) => !prev)}
                            style={profileStyles.eyeBtn}
                            accessibilityRole="button"
                            accessibilityLabel={showNewPassword ? "Hide password" : "Show password"}
                          >
                            <MaterialIcons
                              name={showNewPassword ? "visibility-off" : "visibility"}
                              size={20}
                              color="#64748B"
                            />
                          </TouchableOpacity>
                        </View>
                        <Text style={{ fontSize: 11, color: "#64748B" }}>
                          Must be at least {minPasswordLength} characters. Avoid common words or sequential numbers.
                        </Text>
                      </View>

                      {/* Confirm New Password Input */}
                      <View style={profileStyles.formInputWrap}>
                        <Text style={profileStyles.formInputLabel}>Confirm New Password *</Text>
                        <View style={{ position: "relative", justifyContent: "center" }}>
                          <TextInput
                            style={[profileStyles.formTextInput, { paddingRight: 45 }]}
                            value={confirmPassword}
                            onChangeText={setConfirmPassword}
                            placeholder="Re-enter your new password"
                            placeholderTextColor="#94A3B8"
                            secureTextEntry={!showConfirmPassword}
                            autoCapitalize="none"
                          />
                          <TouchableOpacity
                            onPress={() => setShowConfirmPassword((prev) => !prev)}
                            style={profileStyles.eyeBtn}
                            accessibilityRole="button"
                            accessibilityLabel={showConfirmPassword ? "Hide password" : "Show password"}
                          >
                            <MaterialIcons
                              name={showConfirmPassword ? "visibility-off" : "visibility"}
                              size={20}
                              color="#64748B"
                            />
                          </TouchableOpacity>
                        </View>
                        {confirmPassword.length > 0 && (
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 }}>
                            <MaterialIcons
                              name={newPassword === confirmPassword ? "check-circle" : "cancel"}
                              size={14}
                              color={newPassword === confirmPassword ? "#059669" : "#DC2626"}
                            />
                            <Text
                              style={{
                                fontSize: 12,
                                fontWeight: "600",
                                color: newPassword === confirmPassword ? "#059669" : "#DC2626",
                              }}
                            >
                              {newPassword === confirmPassword
                                ? "Passwords match"
                                : "Passwords do not match"}
                            </Text>
                          </View>
                        )}
                      </View>

                      {/* Registered email advisory */}
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#F8FAFC", padding: 12, borderRadius: 10, borderWidth: 1, borderColor: "#E2E8F0" }}>
                        <MaterialIcons name="mail-outline" size={18} color="#64748B" />
                        <Text style={{ fontSize: 12, color: "#475569", flex: 1 }}>
                          {user.email ? (
                            <>Confirmation alert will be sent to <Text style={{ fontWeight: "700", color: "#14263E" }}>{user.email}</Text></>
                          ) : (
                            "No email on file. You can add your email under Personal Information to receive security receipts."
                          )}
                        </Text>
                      </View>

                      {/* Action Buttons */}
                      <View style={profileStyles.formActionsRow}>
                        <TouchableOpacity
                          style={[
                            profileStyles.saveBtn,
                            isVerifier && { backgroundColor: "#14263e", borderRadius: 999 },
                            (((hasExistingPassword && !oldPassword) || !newPassword || !confirmPassword || passwordBusy)) && { opacity: 0.7 },
                          ]}
                          onPress={handleChangePassword}
                          disabled={passwordBusy || (hasExistingPassword && !oldPassword) || !newPassword || !confirmPassword}
                          activeOpacity={0.8}
                        >
                          {passwordBusy ? (
                            <ActivityIndicator size="small" color="#FCC61C" />
                          ) : (
                            <MaterialIcons name={hasExistingPassword ? "lock-reset" : "add-moderator"} size={18} color="#FCC61C" />
                          )}
                          <Text style={[profileStyles.saveBtnText, isVerifier && { color: "#fcc61c" }]}>
                            {passwordBusy
                              ? (hasExistingPassword ? "Updating Password..." : "Setting Password...")
                              : (hasExistingPassword ? "Update Password" : "Set Password")}
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={profileStyles.cancelBtn}
                          onPress={() => {
                            setPasswordError("");
                            setOldPassword("");
                            setNewPassword("");
                            setConfirmPassword("");
                            setExpandedSection(null);
                          }}
                          disabled={passwordBusy}
                          activeOpacity={0.8}
                        >
                          <Text style={profileStyles.cancelBtnText}>Cancel</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}
                </View>

                {/* 4. Identity Verification (KYC) Option */}
                {!isVerifier && <View style={{ gap: 10 }}>
                  <TouchableOpacity
                    style={[
                      optionCardStyle,

                      expandedSection === "kyc" && profileStyles.optionCardActive,

                    ]}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: expandedSection === "kyc" }}
                    onPress={() => toggleSection("kyc")}
                    activeOpacity={0.8}
                  >
                    <View style={[profileStyles.optionIconBox, { backgroundColor: "#fff2c4" }]}>
                      <MaterialIcons name="verified-user" size={22} color="#14263e" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={profileStyles.optionTitle}>Identity verification</Text>
                      <Text style={profileStyles.optionSubtitle}>Submit and track platform KYC review</Text>
                    </View>
                    <View style={isApproved ? profileStyles.approvedBadge : profileStyles.pendingBadge}>
                      <Text style={isApproved ? profileStyles.approvedBadgeText : profileStyles.pendingBadgeText}>
                        {isApproved ? "✓ Approved" : "Pending"}
                      </Text>
                    </View>
                    <MaterialIcons
                      name={expandedSection === "kyc" ? "keyboard-arrow-up" : "keyboard-arrow-down"}
                      size={24}
                      color={expandedSection === "kyc" ? "#14263E" : "#94A3B8"}
                    />
                  </TouchableOpacity>

                  {expandedSection === "kyc" && (
                    <View style={profileStyles.expandableBox}>
                      <View style={profileStyles.expandableHeader}>
                        <Text style={profileStyles.expandableTitle}>Platform Identity &amp; Listing Verification</Text>
                        <TouchableOpacity onPress={() => setExpandedSection(null)}>
                          <MaterialIcons name="close" size={20} color="#64748B" />
                        </TouchableOpacity>
                      </View>
                      <View style={[profileStyles.successBanner, { backgroundColor: isApproved ? "#ECFDF5" : "#FFFBEB", borderColor: isApproved ? "#A7F3D0" : "#FDE68A" }]}>
                        <MaterialIcons
                          name={isApproved ? "verified" : "info"}
                          size={20}
                          color={isApproved ? "#059669" : "#D97706"}
                        />
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontSize: 13, fontWeight: "700", color: isApproved ? "#059669" : "#D97706" }}>
                            {isApproved ? "Platform Identity Verification Approved" : "Verification in Progress"}
                          </Text>
                          <Text style={{ fontSize: 12, color: isApproved ? "#047857" : "#B45309", marginTop: 2 }}>
                            {isApproved
                              ? "Your submitted KYC documents have been approved by MalikSe reviewers. MalikSe is a private platform and does not represent a government entity."
                              : "Please submit your verification documents for MalikSe staff review before posting listings or submitting offers."}
                          </Text>
                        </View>
                      </View>
                      <TouchableOpacity
                        style={profileStyles.editProfileBtn}
                        onPress={() => router.push("/kyc")}
                      >
                        <MaterialIcons name="open-in-new" size={16} color="#14263E" />
                        <Text style={profileStyles.editProfileBtnText}>Open KYC Document Center</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>}

                {/* 5. Help & Support (balances 4-4 grid with Marketplace activity) */}
                {!isVerifier && (
                  <TouchableOpacity
                    style={optionCardStyle}
                    onPress={() => router.push("/support" as any)}
                    activeOpacity={0.8}
                  >
                    <View style={[profileStyles.optionIconBox, { backgroundColor: "#fff2c4" }]}>
                      <MaterialIcons name="support-agent" size={22} color="#14263e" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={profileStyles.optionTitle}>Help &amp; support</Text>
                      <Text style={profileStyles.optionSubtitle}>Get assistance with listings, KYC, or site visits</Text>
                    </View>
                    <MaterialIcons name="chevron-right" size={22} color="#94A3B8" />
                  </TouchableOpacity>
                )}
                </div>
              </section>
              {!isVerifier && <section className="profile-settings-group" id="profile-activity-panel" aria-labelledby="profile-activity-title">
                <h2 id="profile-activity-title">{"Marketplace activity"}</h2>
                {/* 3. My Posted Properties — Direct Redirect to My Listings */}
                <div style={{ display: "contents" }}>
                  <TouchableOpacity
                    style={optionCardStyle}
                    accessibilityRole="button"
                    onPress={() => router.push("/my-properties")}
                    activeOpacity={0.8}
                  >
                    <View style={[profileStyles.optionIconBox, { backgroundColor: "#fff2c4" }]}>
                      <MaterialIcons name="real-estate-agent" size={22} color="#14263e" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={profileStyles.optionTitle}>My posted properties</Text>
                      <Text style={profileStyles.optionSubtitle}>Manage listings, review status, and track verifications</Text>
                    </View>
                    <View style={profileStyles.countPill}>
                      <Text style={profileStyles.countPillText}>{myListings.data?.length ?? 0} Listed</Text>
                    </View>
                    <MaterialIcons name="chevron-right" size={22} color="#94A3B8" />
                  </TouchableOpacity>
                </div>

                <div style={{ display: "contents" }}>
                {/* 3. Wishlist Option */}
                <TouchableOpacity
                  style={optionCardStyle}
                  onPress={() => router.push("/saved")}
                  activeOpacity={0.8}
                >
                  <View style={[profileStyles.optionIconBox, { backgroundColor: "#fff2c4" }]}>
                    <MaterialIcons name="favorite-border" size={22} color="#14263e" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={profileStyles.optionTitle}>Wishlist</Text>
                    <Text style={profileStyles.optionSubtitle}>Your saved properties and inspection shortlist</Text>
                  </View>
                  <View style={[profileStyles.countPill, { backgroundColor: "#F7F4EC", borderColor: "#E5DFD0" }]}>
                    <Text style={[profileStyles.countPillText, { color: "#14263E" }]}>
                      {mySaved.data?.length ?? 0} Saved
                    </Text>
                  </View>
                  <MaterialIcons name="chevron-right" size={22} color="#94A3B8" />
                </TouchableOpacity>

                <TouchableOpacity
                  style={optionCardStyle}
                  onPress={() => router.push("/visits" as any)}
                  activeOpacity={0.8}
                >
                  <View style={[profileStyles.optionIconBox, { backgroundColor: "#fff2c4" }]}>
                    <MaterialIcons name="event-available" size={22} color="#14263e" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={profileStyles.optionTitle}>Site visits</Text>
                    <Text style={profileStyles.optionSubtitle}>{user.role === "verifier" ? "Review requests and assign advisors" : "View all site visit requests & 4-digit codes"}</Text>
                  </View>
                  <View style={[profileStyles.countPill, { backgroundColor: "#FFF6D6", borderColor: "#F2D26E" }]}>
                    <Text style={[profileStyles.countPillText, { color: "#14263E" }]}>
                      {Array.isArray(myVisits.data) ? myVisits.data.length : 0} Visits
                    </Text>
                  </View>
                  <MaterialIcons name="chevron-right" size={22} color="#94A3B8" />
                </TouchableOpacity>

                <TouchableOpacity
                  style={optionCardStyle}
                  onPress={() => router.push("/messages")}
                  activeOpacity={0.8}
                >
                  <View style={[profileStyles.optionIconBox, { backgroundColor: "#fff2c4" }]}>
                    <MaterialIcons name="chat-bubble-outline" size={22} color="#14263e" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={profileStyles.optionTitle}>Conversations</Text>
                    <Text style={profileStyles.optionSubtitle}>{user.role === "verifier" ? "Open your messages" : "Direct chat with assigned advisor and verifier"}</Text>
                  </View>
                  <MaterialIcons name="chevron-right" size={22} color="#94A3B8" />
                </TouchableOpacity>
                </div>
              </section>}
            </div>
  );

  const passwordConfirmation = (
<Modal
              visible={!!passwordSuccessModal?.visible}
              transparent
              animationType="fade"
              onRequestClose={handleClosePasswordModal}
            >
              <View style={profileStyles.modalBackdrop}>
                <View style={profileStyles.modalContent}>
                  {/* Green Success Icon Badge */}
                  <View style={profileStyles.modalIconCircle}>
                    <MaterialIcons name="check" size={36} color="#059669" />
                  </View>

                  {/* Title */}
                  <Text style={profileStyles.modalTitle}>Password Changed Successfully!</Text>

                  {/* Description */}
                  <Text style={profileStyles.modalDescription}>
                    Your MalikSe account password has been safely updated. All active sessions have been refreshed for your security.
                  </Text>

                  {/* Mail Confirmation Box */}
                  {passwordSuccessModal?.emailSent ? (
                    <View style={profileStyles.modalMailBox}>
                      <MaterialIcons name="mark-email-read" size={24} color="#14263E" />
                      <View style={{ flex: 1 }}>
                        <Text style={profileStyles.modalMailTitle}>Confirmation Email Sent</Text>
                        <Text style={profileStyles.modalMailSubtitle}>
                          A security confirmation has been dispatched to{"\n"}
                          <Text style={{ fontWeight: "700", color: "#14263E" }}>{passwordSuccessModal.email}</Text>
                        </Text>
                      </View>
                    </View>
                  ) : passwordSuccessModal?.email ? (
                    <View style={[profileStyles.modalMailBox, { backgroundColor: "#FFFBEB", borderColor: "#FDE68A" }]}>
                      <MaterialIcons name="mail-outline" size={24} color="#D97706" />
                      <View style={{ flex: 1 }}>
                        <Text style={[profileStyles.modalMailTitle, { color: "#92400E" }]}>Password Updated</Text>
                        <Text style={[profileStyles.modalMailSubtitle, { color: "#B45309" }]}>
                          Your new password is now active. (Email delivery to {passwordSuccessModal.email} will sync once mail services finish queued tasks).
                        </Text>
                      </View>
                    </View>
                  ) : (
                    <View style={profileStyles.modalMailBox}>
                      <MaterialIcons name="security" size={24} color="#14263E" />
                      <View style={{ flex: 1 }}>
                        <Text style={profileStyles.modalMailTitle}>Account Protected</Text>
                        <Text style={profileStyles.modalMailSubtitle}>
                          Tip: Add an email address in Personal Information to receive instant security alerts for future updates.
                        </Text>
                      </View>
                    </View>
                  )}

                  {/* Okay Button */}
                  <TouchableOpacity
                    style={profileStyles.modalOkayBtn}
                    onPress={handleClosePasswordModal}
                    activeOpacity={0.85}
                  >
                    <Text style={profileStyles.modalOkayBtnText}>Okay, Got It</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </Modal>
  );

  if (embedded) {
    return user.role === "verifier" ? (
      <div id="account-settings" className="verifier-dashboard-settings">
        {settings}
        {passwordConfirmation}
      </div>
    ) : null;
  }

  const accountEditModal = (
    <Modal
      visible={Boolean(activeProfileModal)}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!action.busy && !passwordBusy) setExpandedSection(null);
      }}
    >
      <Pressable
        style={profileStyles.modalBackdrop}
        onPress={() => {
          if (!action.busy && !passwordBusy) setExpandedSection(null);
        }}
      >
        <Pressable
          style={profileStyles.profilePopupCard}
          onPress={(e: any) => e?.stopPropagation?.()}
        >
          {/* Deep Navy Modal Header */}
          <View style={profileStyles.profilePopupHeader}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12, flex: 1, minWidth: 0 }}>
              <View style={profileStyles.profilePopupIcon}>
                <MaterialIcons
                  name={activeProfileModal === "personal_info" ? "manage-accounts" : "lock-outline"}
                  size={20}
                  color="#14263E"
                />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={profileStyles.profilePopupTitle}>
                  {activeProfileModal === "personal_info"
                    ? "Personal information"
                    : hasExistingPassword
                      ? "Security & password"
                      : "Set account password"}
                </Text>
                <Text style={profileStyles.profilePopupSubtitle}>
                  {activeProfileModal === "personal_info"
                    ? "Update your name, email, and contact details"
                    : hasExistingPassword
                      ? "Keep your account protected with a strong password"
                      : "Add a password for direct email sign-in"}
                </Text>
              </View>
            </View>
            <TouchableOpacity
              style={profileStyles.profilePopupClose}
              onPress={() => {
                if (!action.busy && !passwordBusy) setExpandedSection(null);
              }}
              accessibilityRole="button"
              accessibilityLabel="Close dialog"
            >
              <MaterialIcons name="close" size={19} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

          <ScrollView style={{ maxHeight: "70vh" as any }} contentContainerStyle={profileStyles.profilePopupBody}>
            {activeProfileModal === "personal_info" && (
              <>
                {saveSuccess && (
                  <View style={profileStyles.successBanner}>
                    <MaterialIcons name="check-circle" size={18} color="#0B8A3E" />
                    <Text style={profileStyles.successBannerText}>Profile updated successfully!</Text>
                  </View>
                )}

                {action.error ? <ErrorBox text={action.error} /> : null}

                <View style={profileStyles.formInputWrap}>
                  <Text style={profileStyles.formInputLabel}>Full Name *</Text>
                  <TextInput
                    style={profileStyles.formTextInput}
                    value={name}
                    onChangeText={setName}
                    placeholder="Enter your full name"
                    placeholderTextColor="#94A3B8"
                  />
                </View>

                <View style={profileStyles.formInputWrap}>
                  <Text style={profileStyles.formInputLabel}>Email Address</Text>
                  <TextInput
                    style={profileStyles.formTextInput}
                    value={email}
                    onChangeText={setEmail}
                    placeholder="e.g. name@example.com"
                    placeholderTextColor="#94A3B8"
                    keyboardType="email-address"
                    autoCapitalize="none"
                  />
                </View>

                <View style={profileStyles.formInputWrap}>
                  <Text style={profileStyles.formInputLabel}>Registered Mobile Number</Text>
                  <View style={{ position: "relative", justifyContent: "center" }}>
                    <TextInput
                      style={[profileStyles.formTextInput, { backgroundColor: "#F7F4EC", color: "#526174", paddingRight: user.mobile ? 110 : 14 }]}
                      value={user.mobile ? `+91 ${user.mobile}` : "Not added yet"}
                      editable={false}
                    />
                    {user.mobile ? (
                      <View style={{ position: "absolute", right: 12, flexDirection: "row", alignItems: "center", gap: 4 }}>
                        <MaterialIcons name="verified" size={14} color="#0B8A3E" />
                        <Text style={{ fontSize: 11, fontWeight: "700", color: "#0B8A3E" }}>Verified</Text>
                      </View>
                    ) : null}
                  </View>
                </View>

                <View style={profileStyles.formActionsRow}>
                  <TouchableOpacity
                    style={profileStyles.saveBtn}
                    onPress={handleSaveProfile}
                    disabled={action.busy}
                    activeOpacity={0.85}
                  >
                    {action.busy ? (
                      <ActivityIndicator size="small" color="#FCC61C" />
                    ) : (
                      <MaterialIcons name="check" size={18} color="#FCC61C" />
                    )}
                    <Text style={profileStyles.saveBtnText}>
                      {action.busy ? "Saving..." : "Save Changes"}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={profileStyles.cancelBtn}
                    onPress={() => setExpandedSection(null)}
                    disabled={action.busy}
                    activeOpacity={0.8}
                  >
                    <Text style={profileStyles.cancelBtnText}>Cancel</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}

            {activeProfileModal === "security" && (
              <>
                <View style={[profileStyles.successBanner, { backgroundColor: "#F7F4EC", borderColor: "#E5DFD0" }]}>
                  <MaterialIcons name="shield" size={18} color="#14263E" />
                  <Text style={[profileStyles.successBannerText, { color: "#14263E", fontWeight: "600", flex: 1 }]}>
                    {user.email
                      ? `Confirmation alert will be sent to ${user.email} after updating your password.`
                      : "Encrypted credentials. Add an email address in Personal information to receive security alerts."}
                  </Text>
                </View>

                {passwordError ? <ErrorBox text={passwordError} onRetry={handleChangePassword} /> : null}

                {hasExistingPassword ? (
                  <View style={profileStyles.formInputWrap}>
                    <Text style={profileStyles.formInputLabel}>Current Password *</Text>
                    <View style={{ position: "relative", justifyContent: "center" }}>
                      <TextInput
                        style={[profileStyles.formTextInput, { paddingRight: 45 }]}
                        value={oldPassword}
                        onChangeText={setOldPassword}
                        placeholder="Enter your current password"
                        placeholderTextColor="#94A3B8"
                        secureTextEntry={!showOldPassword}
                        autoCapitalize="none"
                      />
                      <TouchableOpacity
                        onPress={() => setShowOldPassword((prev) => !prev)}
                        style={profileStyles.eyeBtn}
                        accessibilityRole="button"
                      >
                        <MaterialIcons name={showOldPassword ? "visibility-off" : "visibility"} size={20} color="#64748B" />
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#FFF6D6", padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "#F2D26E" }}>
                    <MaterialIcons name="info-outline" size={18} color="#805400" />
                    <Text style={{ fontSize: 12.5, color: "#14263E", flex: 1, fontWeight: "600" }}>
                      Signed in with Google. Setting a password lets you sign in with your email directly too.
                    </Text>
                  </View>
                )}

                <View style={profileStyles.formInputWrap}>
                  <Text style={profileStyles.formInputLabel}>New Password *</Text>
                  <View style={{ position: "relative", justifyContent: "center" }}>
                    <TextInput
                      style={[profileStyles.formTextInput, { paddingRight: 45 }]}
                      value={newPassword}
                      onChangeText={setNewPassword}
                      placeholder={`At least ${minPasswordLength} characters`}
                      placeholderTextColor="#94A3B8"
                      secureTextEntry={!showNewPassword}
                      autoCapitalize="none"
                    />
                    <TouchableOpacity
                      onPress={() => setShowNewPassword((prev) => !prev)}
                      style={profileStyles.eyeBtn}
                      accessibilityRole="button"
                    >
                      <MaterialIcons name={showNewPassword ? "visibility-off" : "visibility"} size={20} color="#64748B" />
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={profileStyles.formInputWrap}>
                  <Text style={profileStyles.formInputLabel}>Confirm New Password *</Text>
                  <View style={{ position: "relative", justifyContent: "center" }}>
                    <TextInput
                      style={[profileStyles.formTextInput, { paddingRight: 45 }]}
                      value={confirmPassword}
                      onChangeText={setConfirmPassword}
                      placeholder="Re-enter your new password"
                      placeholderTextColor="#94A3B8"
                      secureTextEntry={!showConfirmPassword}
                      autoCapitalize="none"
                    />
                    <TouchableOpacity
                      onPress={() => setShowConfirmPassword((prev) => !prev)}
                      style={profileStyles.eyeBtn}
                      accessibilityRole="button"
                    >
                      <MaterialIcons name={showConfirmPassword ? "visibility-off" : "visibility"} size={20} color="#64748B" />
                    </TouchableOpacity>
                  </View>
                  {confirmPassword.length > 0 && (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 }}>
                      <MaterialIcons
                        name={newPassword === confirmPassword ? "check-circle" : "cancel"}
                        size={14}
                        color={newPassword === confirmPassword ? "#0B8A3E" : "#DC2626"}
                      />
                      <Text style={{ fontSize: 12, fontWeight: "600", color: newPassword === confirmPassword ? "#0B8A3E" : "#DC2626" }}>
                        {newPassword === confirmPassword ? "Passwords match" : "Passwords do not match"}
                      </Text>
                    </View>
                  )}
                </View>

                <View style={profileStyles.formActionsRow}>
                  <TouchableOpacity
                    style={[
                      profileStyles.saveBtn,
                      ((hasExistingPassword && !oldPassword) || !newPassword || !confirmPassword || passwordBusy) && { opacity: 0.65 },
                    ]}
                    onPress={handleChangePassword}
                    disabled={passwordBusy || (hasExistingPassword && !oldPassword) || !newPassword || !confirmPassword}
                    activeOpacity={0.85}
                  >
                    {passwordBusy ? (
                      <ActivityIndicator size="small" color="#FCC61C" />
                    ) : (
                      <MaterialIcons name={hasExistingPassword ? "lock-reset" : "add-moderator"} size={18} color="#FCC61C" />
                    )}
                    <Text style={profileStyles.saveBtnText}>
                      {passwordBusy
                        ? hasExistingPassword ? "Updating..." : "Setting..."
                        : hasExistingPassword ? "Update Password" : "Set Password"}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={profileStyles.cancelBtn}
                    onPress={() => {
                      setPasswordError("");
                      setOldPassword("");
                      setNewPassword("");
                      setConfirmPassword("");
                      setExpandedSection(null);
                    }}
                    disabled={passwordBusy}
                    activeOpacity={0.8}
                  >
                    <Text style={profileStyles.cancelBtnText}>Cancel</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );

  return (
    <MarketplaceShell>
      <Protected>
        {user && (
          <View style={{ gap: 18 }}>
            {/* Clear Editorial Page Heading */}
            <header className="ml-header">
              <div className="ml-header-copy">
                <h1 className="ml-title" style={{ fontFamily: fontDisplay }}>
                  My Profile
                </h1>
                <p className="ml-subtitle">
                  Manage your personal details, security, and marketplace activity.
                </p>
              </div>
            </header>

            {/* Top Profile Hero Section — Deep Navy Member Summary Card */}
            <View style={profileStyles.profileHeaderCard}>
              <View style={profileStyles.profileHeaderRow}>
                <View style={profileStyles.profileUserGroup}>
                  <View style={profileStyles.avatarCircle}>
                    <Text style={profileStyles.avatarInitial}>
                      {(user.name?.[0] || "M").toUpperCase()}
                    </Text>
                  </View>
                  <View style={profileStyles.profileInfo}>
                    <Text style={profileStyles.userName}>{user.name}</Text>
                    <View style={profileStyles.contactRow}>
                      {user.mobile ? (
                        <View style={profileStyles.contactItem}>
                          <MaterialIcons name="phone" size={14} color="#FCC61C" />
                          <Text style={profileStyles.contactText}>+91 {user.mobile}</Text>
                        </View>
                      ) : (
                        <TouchableOpacity
                          style={profileStyles.contactItem}
                          onPress={() => toggleSection("personal_info")}
                          activeOpacity={0.8}
                        >
                          <MaterialIcons name="phone" size={14} color="#FCC61C" />
                          <Text style={[profileStyles.contactText, { textDecorationLine: "underline" }]}>
                            No mobile linked
                          </Text>
                        </TouchableOpacity>
                      )}
                      {!!user.email && (
                        <View style={profileStyles.contactItem}>
                          <MaterialIcons name="email" size={14} color="#FCC61C" />
                          <Text style={profileStyles.contactText}>{user.email}</Text>
                        </View>
                      )}
                    </View>
                    <View style={profileStyles.badgeRow}>
                      <View style={isApproved || user.role === "malikse" ? profileStyles.heroApprovedBadge : profileStyles.heroPendingBadge}>
                        <MaterialIcons
                          name={isApproved || user.role === "malikse" ? "verified" : "schedule"}
                          size={13}
                          color={isApproved || user.role === "malikse" ? "#4ADE80" : "#FCC61C"}
                        />
                        <Text style={isApproved || user.role === "malikse" ? profileStyles.heroApprovedBadgeText : profileStyles.heroPendingBadgeText}>
                          {user.role === "malikse" ? "Official team" : isApproved ? "Identity approved" : "Verification pending"}
                        </Text>
                      </View>
                      <View style={profileStyles.roleBadge}>
                        <Text style={profileStyles.roleBadgeText}>
                          {user.role === "user"
                            ? "Property Owner / Buyer"
                            : user.role === "agent"
                              ? "Registered Agent"
                              : user.role === "malikse"
                                ? "MalikSe Team"
                                : String(user.role).toUpperCase()}
                        </Text>
                      </View>
                    </View>
                  </View>
                </View>

                {/* Right side stats & action */}
                <View style={profileStyles.statsRow}>
                  <>
                    <TouchableOpacity
                      style={profileStyles.statTile}
                      onPress={() => router.push("/my-properties")}
                      activeOpacity={0.8}
                    >
                      <View style={profileStyles.statTileIconWrap}>
                        <MaterialIcons name="apartment" size={19} color="#FCC61C" />
                      </View>
                      <View>
                        <Text style={profileStyles.statTileVal}>{myListings.data?.length ?? 0}</Text>
                        <Text style={profileStyles.statTileLabel}>Properties</Text>
                      </View>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={profileStyles.statTile}
                      onPress={() => router.push("/saved")}
                      activeOpacity={0.8}
                    >
                      <View style={profileStyles.statTileIconWrap}>
                        <MaterialIcons name="favorite" size={18} color="#FCC61C" />
                      </View>
                      <View>
                        <Text style={profileStyles.statTileVal}>{mySaved.data?.length ?? 0}</Text>
                        <Text style={profileStyles.statTileLabel}>Wishlist</Text>
                      </View>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={profileStyles.statTile}
                      onPress={() => router.push("/visits" as any)}
                      activeOpacity={0.8}
                    >
                      <View style={profileStyles.statTileIconWrap}>
                        <MaterialIcons name="event-available" size={18} color="#FCC61C" />
                      </View>
                      <View>
                        <Text style={profileStyles.statTileVal}>{Array.isArray(myVisits.data) ? myVisits.data.length : 0}</Text>
                        <Text style={profileStyles.statTileLabel}>Visits</Text>
                      </View>
                    </TouchableOpacity>
                  </>

                  <TouchableOpacity
                    style={profileStyles.editProfileBtn}
                    onPress={() => toggleSection("personal_info")}
                    activeOpacity={0.85}
                  >
                    <MaterialIcons name="edit" size={16} color="#14263E" />
                    <Text style={profileStyles.editProfileBtnText}>Edit profile</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>

            {settings}

            {/* Dashboard shortcut (role-aware) */}
            {user.role !== "user" && user.role !== "verifier" && dashboardRoutes[user.role] && (
              <TouchableOpacity
                style={optionCardStyle}
                onPress={() => router.push(dashboardRoutes[user.role] as any)}
                activeOpacity={0.8}
              >
                <View style={[profileStyles.optionIconBox, { backgroundColor: "#FFF7ED" }]}>
                  <MaterialIcons name="dashboard" size={22} color="#EA580C" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={profileStyles.optionTitle}>
                    {user.role === "agent"
                      ? "Agent dashboard"
                      : user.role === "malikse"
                        ? "MalikSe dashboard"
                        : "Staff dashboard"}
                  </Text>
                  <Text style={profileStyles.optionSubtitle}>
                    {user.role === "agent"
                      ? "Post listings, manage properties, and track KYC"
                      : user.role === "malikse"
                        ? "Publish and manage official MalikSe listings"
                        : "Assigned work, queue inspections, and reviews"}
                  </Text>
                </View>
                <MaterialIcons name="chevron-right" size={22} color="#94A3B8" />
              </TouchableOpacity>
            )}

            {/* Session Footer Bar */}
            <View style={profileStyles.sessionStrip}>
              <View style={{ flex: 1, minWidth: 200 }}>
                <Text style={profileStyles.sessionTitle}>Account session</Text>
                <Text style={profileStyles.sessionSubtitle} numberOfLines={1}>
                  Signed in as {user.email || (user.mobile ? `+91 ${user.mobile}` : user.name)}
                </Text>
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                {user.role === "user" && (
                  <TouchableOpacity
                    style={profileStyles.deleteAccountLink}
                    onPress={() => router.push("/delete-account" as any)}
                    activeOpacity={0.8}
                  >
                    <Text style={profileStyles.deleteAccountLinkText}>Delete account</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={profileStyles.logoutBtn}
                  onPress={() =>
                    action.run(async () => {
                      await authService.logout();
                      router.replace("/home");
                    })
                  }
                  activeOpacity={0.8}
                >
                  <MaterialIcons name="logout" size={16} color="#BE123C" />
                  <Text style={profileStyles.logoutBtnText}>Log out</Text>
                </TouchableOpacity>
              </View>
            </View>

            {accountEditModal}
            {passwordConfirmation}
          </View>
        )}
      </Protected>
    </MarketplaceShell>
  );
}
export function ListingsScreen() {
  const user = useAuthStore((x) => x.user),
    router = useRouter(),
    isLister = Boolean(user && ["user", "agent", "malikse"].includes(user.role)),
    feed = useData(isLister ? "/properties/mine" : null, [user?.id, user?.role]);

  useEffect(() => {
    if (isLister && Array.isArray(feed.data)) {
      useUserListingsStore.getState().setListingsCount(feed.data.length);
    }
  }, [isLister, feed.data]);

  const hasQueuedListing = Array.isArray(feed.data) && feed.data.some((p: any) => p.status === "queued");
  const refreshListingsRef = useRef(feed.refresh);
  refreshListingsRef.current = feed.refresh;
  useEffect(() => {
    if (!hasQueuedListing) return;
    const timer = setTimeout(() => {
      void refreshListingsRef.current();
    }, 3000);
    return () => clearTimeout(timer);
  }, [hasQueuedListing, feed.data]);

  if (user && !isLister) {
    return (
      <MarketplaceShell title="Your Listings" back>
        <Empty
          title="Your listings are part of your personal account"
          text="To post or manage your own properties, sign in with a personal account. You can review assigned work from your dashboard."
          action={<Button title="Go to dashboard" icon="dashboard" onPress={() => router.replace(dashboardRoutes[user.role] as any)} />}
        />
      </MarketplaceShell>
    );
  }
  return (
    <MarketplaceShell>
      <Protected>
        <MyListingsView
          listings={feed.data}
          loading={feed.loading}
          error={feed.error}
          nextCursor={feed.nextCursor}
          onRefresh={feed.refresh}
          onLoadMore={feed.loadMore}
          onPostNew={() => router.push("/post")}
          onEdit={(id) =>
            router.push({
              pathname: "/post",
              params: { id },
            } as any)
          }
          onTrack={(id) => router.push(`/verification/${id}` as any)}
          onViewLive={(id) => router.push(`/property/${id}` as any)}
        />
      </Protected>
    </MarketplaceShell>
  );
}
export function KycScreen() {
  const user = useAuthStore((x) => x.user),
    router = useRouter(),
    params = useLocalSearchParams(),
    feed = useData(user ? "/users/kyc" : null, [user?.id]),
    [files, setFiles] = useState<DocumentPicker.DocumentPickerAsset[]>([]),
    action = useAction();
  return (
    <MarketplaceShell
      title="KYC Verification"
      subtitle="Verify your identity to sell, make offers and contact staff."
      back
    >
      <Protected>
        <View style={s.panel}>
          <View style={s.row}>
            <Icon name="verified-user" size={42} />
            <View style={{ flex: 1 }}>
              <Text style={s.h2}>Verification status</Text>
              <Tag green={feed.data?.isVerifiedIdentity}>
                {feed.data?.isVerifiedIdentity
                  ? "Approved"
                  : (feed.data?.kycStatus || "not_submitted").replaceAll(
                    "_",
                    " ",
                  )}
              </Tag>
            </View>
          </View>
          <Text style={s.muted}>
            Your documents are private and reviewed by authorized staff.
            Submission does not automatically approve your identity.
          </Text>
          {!!feed.data?.identityReview?.notes && (
            <Text style={s.muted}>{feed.data.identityReview.notes}</Text>
          )}
        </View>
        <ErrorBox text={feed.error || action.error} />
        {!feed.data?.isVerifiedIdentity &&
          feed.data?.kycStatus !== "pending" && (
            <View style={s.panel}>
              <Text style={s.h2}>Identity documents</Text>
              <Text style={s.muted}>
                Upload clear identity documents. JPG, PNG, WebP or PDF, up to 10 MB
                each; maximum 3 files.
              </Text>
              <Button
                title="Choose documents"
                secondary
                icon="cloud-upload"
                onPress={() =>
                  action.run(async () => {
                    const result = await DocumentPicker.getDocumentAsync({
                      type: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
                      multiple: true,
                      copyToCacheDirectory: true,
                    });
                    if (!result.canceled && result.assets?.length) {
                      for (const asset of result.assets) {
                        if ((asset.size || 0) > 10 * 1024 * 1024) {
                          throw new Error(`"${asset.name}" exceeds the 10 MB KYC file size limit.`);
                        }
                      }
                      setFiles(result.assets.slice(0, 3));
                    }
                  })
                }
              />
              {files.map((f) => (
                <Text key={f.uri} style={s.muted}>
                  {f.name}
                </Text>
              ))}
              <Button
                title="Submit KYC for review"
                disabled={action.busy || !files.length}
                onPress={() =>
                  action.run(async () => {
                    const form = new FormData();
                    for (const asset of files) {
                      const prepared = await prepareUpload(asset, true);
                      if (Platform.OS === "web")
                        form.append("files", prepared.file, prepared.name);
                      else form.append("files", prepared.file as any);
                    }
                    await api.post("/users/kyc", form, {
                      headers: { "Content-Type": "multipart/form-data" },
                      timeout: 120000,
                    });
                    setFiles([]);
                    await feed.refresh();
                  })
                }
              />
            </View>
          )}
        {(feed.data?.isVerifiedIdentity || approved(user)) && (
          <Button
            title="Continue"
            onPress={() => {
              void authService.getMe();
              router.replace(
                (typeof params.returnTo === "string" &&
                  params.returnTo.startsWith("/") &&
                  !params.returnTo.startsWith("//")
                  ? params.returnTo
                  : "/profile") as any,
              );
            }}
          />
        )}
      </Protected>
    </MarketplaceShell>
  );
}
const detailStyles = StyleSheet.create({
  topNavRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: 4,
    width: "100%",
  },
  navLeftGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  backBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FFFFFF",
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
    ...Platform.select({
      web: {
        cursor: "pointer",
        boxShadow: "0 2px 8px rgba(11, 27, 63, 0.04)",
      },
    }),
  },
  backBtnText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#0A45B5",
    fontFamily: font,
  },
  navRightGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  actionPillBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#FFFFFF",
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
    ...Platform.select({
      web: {
        cursor: "pointer",
        boxShadow: "0 2px 6px rgba(11, 27, 63, 0.04)",
      },
    }),
  },
  actionPillBtnActive: {
    borderColor: "#FCA5A5",
    backgroundColor: "#FEF2F2",
  },
  actionPillText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#475A82",
  },
  titleCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 22,
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
    gap: 12,
    ...Platform.select({
      web: {
        boxShadow: "0 2px 12px rgba(11, 27, 63, 0.04)",
      },
    }),
  },
  headerLocationRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  headerLocationText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#0A45B5",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  propertyTitle: {
    fontSize: 26,
    fontWeight: "600",
    color: "#0B1B3F",
    lineHeight: 34,
    letterSpacing: -0.4,
    fontFamily: fontDisplay,
  },
  headerBadgesRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
    marginTop: 2,
  },
  verifiedPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#ECFDF5",
    borderWidth: 1,
    borderColor: "#A7F3D0",
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  verifiedPillText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#059669",
  },
  directOwnerPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#EFF6FF",
    borderWidth: 1,
    borderColor: "#BFDBFE",
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  directOwnerPillText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#1D4ED8",
  },
  typePill: {
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  typePillText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#475569",
  },
  galleryContainer: {
    borderRadius: 22,
    overflow: "hidden",
    backgroundColor: "#FFFFFF",
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
    padding: 8,
    gap: 8,
    ...Platform.select({
      web: {
        boxShadow: "0 4px 20px rgba(11, 27, 63, 0.06)",
      },
    }),
  },
  heroPhotoWrap: {
    position: "relative",
    width: "100%",
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: "#0F172A",
  },
  floatingBackBtn: {
    position: "absolute",
    top: 14,
    left: 14,
    zIndex: 10,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(255, 255, 255, 0.94)",
    alignItems: "center",
    justifyContent: "center",
    ...Platform.select({
      web: {
        cursor: "pointer",
        backdropFilter: "blur(8px)",
        boxShadow: "0 2px 8px rgba(0, 0, 0, 0.2)",
      },
    }),
  },
  heroPhotoCounter: {
    position: "absolute",
    bottom: 14,
    right: 14,
    zIndex: 5,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(0, 0, 0, 0.7)",
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: 14,
    ...Platform.select({
      web: {
        backdropFilter: "blur(6px)",
      },
    }),
  },
  heroPhotoCounterText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#FFFFFF",
  },
  thumbnailsRow: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 4,
    paddingVertical: 4,
  },
  thumbItem: {
    width: 86,
    height: 60,
    borderRadius: 10,
    overflow: "hidden",
    borderWidth: 2,
    borderColor: "transparent",
    ...Platform.select({
      web: {
        cursor: "pointer",
        transition: "all 0.15s ease",
      },
    }),
  },
  thumbItemActive: {
    borderColor: "#0A45B5",
  },
  mainLayoutGrid: {
    gap: 24,
    width: "100%",
  },
  leftCol: {
    flex: 1,
    minWidth: 0,
    gap: 20,
  },
  rightCol: {
    gap: 20,
    ...Platform.select({
      web: {
        position: "sticky" as any,
        top: 24,
      },
    }),
  },
  metricsCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 20,
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 16,
    ...Platform.select({
      web: {
        boxShadow: "0 2px 12px rgba(11, 27, 63, 0.04)",
      },
    }),
  },
  metricBox: {
    flex: 1,
    minWidth: 130,
    gap: 4,
    paddingRight: 10,
  },
  metricLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: "#64748B",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  metricValue: {
    fontSize: 18,
    fontWeight: "700",
    color: "#0B1B3F",
    fontFamily: fontNumeric,
  },
  metricSub: {
    fontSize: 12,
    color: "#059669",
    fontWeight: "600",
  },
  cardSection: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 24,
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
    gap: 16,
    ...Platform.select({
      web: {
        boxShadow: "0 2px 12px rgba(11, 27, 63, 0.04)",
      },
    }),
  },
  trustRibbonCard: {
    backgroundColor: "#F0FDF4",
    borderRadius: 18,
    padding: 20,
    borderWidth: 1.5,
    borderColor: "#BBF7D0",
    gap: 14,
  },
  trustRibbonTitle: {
    fontSize: 11,
    fontWeight: "800",
    color: "#166534",
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  trustBadgesGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 14,
  },
  trustBadgeBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    width: "48%",
    minWidth: 180,
  },
  trustBadgeBoxText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#14532D",
  },
  specsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  specBox: {
    width: "48%",
    minWidth: 140,
    backgroundColor: "#F8FAFC",
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 4,
  },
  specLabel: {
    fontSize: 12,
    color: "#64748B",
    fontWeight: "500",
  },
  specValue: {
    fontSize: 15,
    fontWeight: "700",
    color: "#0B1B3F",
  },
  revenueCard: {
    backgroundColor: "#EFF6FF",
    borderRadius: 18,
    padding: 20,
    borderWidth: 1.5,
    borderColor: "#BFDBFE",
    gap: 14,
  },
  revenueGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 14,
  },
  revenueItem: {
    width: "48%",
    minWidth: 140,
    gap: 3,
  },
  revenueLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: "#1D4ED8",
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  revenueValue: {
    fontSize: 15,
    fontWeight: "700",
    color: "#1E3A8A",
  },
  sectionHeading: {
    fontSize: 19,
    fontWeight: "600",
    color: "#0B1B3F",
    letterSpacing: -0.25,
    fontFamily: fontDisplay,
  },
  sectionSub: {
    fontSize: 13,
    color: "#64748B",
    marginTop: -4,
  },
  descriptionText: {
    fontSize: 15,
    color: "#334155",
    lineHeight: 24,
  },
  mapCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    overflow: "hidden",
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
    ...Platform.select({
      web: {
        boxShadow: "0 2px 12px rgba(11, 27, 63, 0.04)",
      },
    }),
  },
  mapHeader: {
    padding: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
  },
  mapHeaderLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  mapCoordTag: {
    backgroundColor: "#F1F5F9",
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  mapCoordTagText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#475569",
  },
  advisorCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 20,
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
  },
  advisorAvatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: "#EFF6FF",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: "#BFDBFE",
  },
  advisorRolePill: {
    fontSize: 11,
    fontWeight: "700",
    color: "#059669",
    backgroundColor: "#ECFDF5",
    paddingVertical: 2,
    paddingHorizontal: 8,
    borderRadius: 6,
    alignSelf: "flex-start",
    marginTop: 2,
  },
  stickyCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    padding: 24,
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
    gap: 18,
    ...Platform.select({
      web: {
        boxShadow: "0 8px 30px rgba(11, 27, 63, 0.08)",
      },
    }),
  },
  mainPriceText: {
    fontSize: 34,
    fontWeight: "700",
    color: "#0A45B5",
    letterSpacing: -0.7,
    fontFamily: fontNumeric,
  },
  rateText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#64748B",
  },
  negotiableBadge: {
    backgroundColor: "#ECFDF5",
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    alignSelf: "flex-start",
  },
  negotiableBadgeText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#059669",
  },
  primaryChatBtn: {
    backgroundColor: "#0A45B5",
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    ...Platform.select({
      web: {
        cursor: "pointer",
        boxShadow: "0 4px 14px rgba(10, 69, 181, 0.25)",
      },
    }),
  },
  primaryChatBtnText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "700",
    fontFamily: font,
  },
  offerToggleBtn: {
    backgroundColor: "#F8FAFC",
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    ...Platform.select({
      web: {
        cursor: "pointer",
      },
    }),
  },
  offerToggleBtnText: {
    color: "#0B1B3F",
    fontSize: 14,
    fontWeight: "700",
  },
  offerFormBox: {
    backgroundColor: "#F8FAFC",
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 12,
  },
  assuranceBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    backgroundColor: "#F8FAFC",
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  assuranceText: {
    fontSize: 12,
    color: "#64748B",
    lineHeight: 18,
    flex: 1,
  },
  // Modal & Sharing styles
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(11, 27, 63, 0.65)",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
    ...Platform.select({
      web: {
        backdropFilter: "blur(6px)",
      },
    }),
  },
  modalCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 22,
    width: "100%",
    maxWidth: 480,
    padding: 24,
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
    gap: 18,
    ...Platform.select({
      web: {
        boxShadow: "0 20px 40px rgba(11, 27, 63, 0.2)",
      },
    }),
  },
  modalHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  modalHeaderLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  modalHeaderTitle: {
    fontSize: 19,
    fontWeight: "600",
    color: "#0B1B3F",
    letterSpacing: -0.25,
    fontFamily: fontDisplay,
  },
  modalCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
    ...Platform.select({
      web: {
        cursor: "pointer",
      },
    }),
  },
  sharePropertyPreview: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#F8FAFC",
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  sharePropertyThumb: {
    width: 58,
    height: 58,
    borderRadius: 10,
    overflow: "hidden",
    backgroundColor: "#E2E8F0",
  },
  sharePreviewTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#0B1B3F",
  },
  sharePreviewPrice: {
    fontSize: 14,
    fontWeight: "800",
    color: "#0A45B5",
    marginTop: 2,
  },
  sharePreviewLocation: {
    fontSize: 12,
    color: "#64748B",
    marginTop: 1,
  },
  shareChannelsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  shareChannelBtn: {
    flex: 1,
    minWidth: 90,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderWidth: 1.5,
    ...Platform.select({
      web: {
        cursor: "pointer",
        transition: "all 0.15s ease",
      },
    }),
  },
  shareChannelWhatsapp: {
    backgroundColor: "#F0FDF4",
    borderColor: "#86EFAC",
  },
  shareChannelTelegram: {
    backgroundColor: "#F0F9FF",
    borderColor: "#BAE6FD",
  },
  shareChannelEmail: {
    backgroundColor: "#EEF2FF",
    borderColor: "#C7D2FE",
  },
  shareChannelText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#0B1B3F",
  },
  copyLinkBox: {
    gap: 8,
  },
  copyLinkLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: "#64748B",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  copyLinkInputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  copyLinkInput: {
    flex: 1,
    backgroundColor: "#F8FAFC",
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: "#334155",
  },
  copyLinkBtn: {
    backgroundColor: "#0A45B5",
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    ...Platform.select({
      web: {
        cursor: "pointer",
      },
    }),
  },
  copyLinkBtnCopied: {
    backgroundColor: "#059669",
  },
  copyLinkBtnText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
});

export function PropertyDetailScreen() {
  const { id } = useLocalSearchParams(),
    router = useRouter(),
    gate = useGate(),
    feed = useData(id ? `/properties/${id}` : null),
    [amount, setAmount] = useState(""),
    [message, setMessage] = useState("I am interested in this property."),
    [selectedPhotoIndex, setSelectedPhotoIndex] = useState(0),
    [saved, setSaved] = useState(false),
    [copied, setCopied] = useState(false),
    [showShareModal, setShowShareModal] = useState(false),
    [modalCopied, setModalCopied] = useState(false),
    [showOfferForm, setShowOfferForm] = useState(false),
    [visitModalOpen, setVisitModalOpen] = useState(false),
    action = useAction(),
    p = feed.data;

  const { width } = useWindowDimensions();
  const isDesktop = width >= 920;
  const authState = useAuthStore((s) => s.authState);
  const currentUser = useAuthStore((s) => s.user);
  const [termsConfirmed, setTermsConfirmed] = useState(Boolean(currentUser?.termsAcceptedAt));
  useEffect(() => {
    if (currentUser?.termsAcceptedAt) setTermsConfirmed(true);
  }, [currentUser?.termsAcceptedAt]);

  useEffect(() => {
    if (id)
      void api
        .post(`/recommendations/${id}/activity`, { kind: "view" })
        .catch(() => { });
  }, [id]);

  useEffect(() => {
    if (p?._id && authState === "AUTHENTICATED") {
      void userService
        .getWishlist()
        .then((list: any) => {
          const isSaved =
            Array.isArray(list) &&
            list.some((item: any) => (item._id || item.id) === p._id);
          setSaved(isSaved);
        })
        .catch(() => { });
    }
  }, [p?._id, authState]);

  const handleToggleSave = () => {
    if (!gate(true)) return false;
    void action.run(async () => {
      const result = await userService.toggleWishlist(p._id);
      setSaved(result.isWishlisted);
    });
    return true;
  };

  const handleBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push("/search");
    }
  };

  const rawPhotos: string[] = Array.isArray(p?.media?.photos) ? p.media.photos.filter(Boolean) : [];
  const photos: string[] = rawPhotos.length > 0 ? rawPhotos : (p ? [resolvePropertyPhotoUrl(p)] : []);
  const heroPhotoUrl = photos[selectedPhotoIndex] || photos[0];
  const area = Number(p?.sellableArea || p?.totalArea || 0);
  const price = Number(p?.price || 0);
  const pricePerSqFt = area > 0 ? Math.round(price / area) : 0;
  const kattha = area > 0 ? (area / 1361.25).toFixed(2) : null;
  const decimal = area > 0 ? (area / 435.6).toFixed(2) : null;

  // Polished display title
  const displayTitle = React.useMemo(() => {
    if (!p) return "";
    const raw = (p.title || "").trim();
    const typeLabel = p.type ? p.type.charAt(0).toUpperCase() + p.type.slice(1) : "Property";
    const district = p.location?.district || "Bihar";
    if (!raw || raw.length <= 4) {
      return `${raw ? raw.toUpperCase() + " · " : ""}${typeLabel} in ${district}`;
    }
    return raw;
  }, [p]);

  const getShareDetails = () => {
    const url = typeof window !== "undefined" ? window.location.href : "";
    const title = displayTitle || p?.title || "Property on MalikSe";
    const priceStr = price > 0 ? money(price) : "";
    const districtStr = p?.location?.district || "Bihar";
    const text = `Take a look at this verified property on MalikSe: ${title}${priceStr ? " (" + priceStr + ")" : ""} in ${districtStr}.
Owner listing on MalikSe

Link: ${url}`;
    return { url, title, text };
  };

  const handleShare = async () => {
    const { url, title, text } = getShareDetails();

    // Check if Web Share API is available (e.g. mobile Safari / Chrome)
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title,
          text,
          url,
        });
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
        return;
      } catch (err: any) {
        if (err?.name === "AbortError") return;
      }
    }

    // Fallback: Open rich Share Modal
    setShowShareModal(true);
  };

  const handleShareWhatsApp = () => {
    const { text } = getShareDetails();
    if (typeof window !== "undefined") {
      window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, "_blank");
    }
  };

  const handleShareTelegram = () => {
    const { url, title } = getShareDetails();
    if (typeof window !== "undefined") {
      window.open(`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(title)}`, "_blank");
    }
  };

  const handleShareEmail = () => {
    const { url, title, text } = getShareDetails();
    if (typeof window !== "undefined") {
      window.open(`mailto:?subject=${encodeURIComponent(title + " on MalikSe")}&body=${encodeURIComponent(text)}`, "_blank");
    }
  };

  const handleCopyLink = () => {
    const { url } = getShareDetails();
    if (typeof window !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(url);
      setCopied(true);
      setModalCopied(true);
      setTimeout(() => {
        setCopied(false);
        setModalCopied(false);
      }, 2500);
    }
  };

  const offerRequest = useRef<{ amount: string; key: string } | null>(null);
  const sendInquiry = async (offer: boolean, offerAmountRupees?: number, offerNoteText?: string) => {
    if (!gate(true)) return;
    const requiresTerms = currentUser?.role === "user" || currentUser?.role === "agent";
    if (requiresTerms && !currentUser?.termsAcceptedAt && !termsConfirmed) {
      throw new Error("Please accept MalikSe's Terms & Conditions before contacting assigned staff or making an offer.");
    }
    if (requiresTerms && !currentUser?.termsAcceptedAt && termsConfirmed) {
      await userService.acceptTerms();
    }
    const resolvedAmount = offer ? String(offerAmountRupees ?? amount) : "";
    const resolvedMessage = (offerNoteText ?? message).trim() || "I am interested in this property.";
    if (offer && offerRequest.current?.amount !== resolvedAmount) {
      offerRequest.current = { amount: resolvedAmount, key: randomUUID() };
    }
    const conversation = (
      await api.post("/inquiries", {
        propertyId: id,
        message: resolvedMessage,
        termsAccepted: true,
        ...(offer
          ? {
              offerAmount: Number(resolvedAmount),
              requestKey: offerRequest.current?.key,
            }
          : {}),
      })
    ).data;
    router.push({
      pathname: "/messages",
      params: { inquiryId: conversation._id },
    } as any);
  };
  const contact = (offer = false) => action.run(() => sendInquiry(offer));
  const needsTerms = Boolean(currentUser?.id && (currentUser?.role === "user" || currentUser?.role === "agent") && !currentUser?.termsAcceptedAt);

  return (
    <MarketplaceShell back={false} fullBleed>
      {feed.loading && !p && (
        <View style={{ paddingVertical: 84, alignItems: "center", backgroundColor: "#FAF6EE" }}>
          <ActivityIndicator size="large" color={C.blue} />
        </View>
      )}
      {!feed.loading && !p && Boolean(feed.error) && (
        <View style={{ padding: 24, maxWidth: 1180, width: "100%", alignSelf: "center" }}>
          <ErrorBox text={feed.error} onRetry={() => void feed.refresh()} />
        </View>
      )}
      {p && (
        <>
          <PropertyDetailView
            property={p}
            displayTitle={displayTitle}
            photos={photos}
            hasUploadedPhotos={rawPhotos.length > 0}
            selectedPhotoIndex={selectedPhotoIndex}
            onSelectPhoto={setSelectedPhotoIndex}
            saved={saved}
            copied={copied}
            actionBusy={action.busy}
            actionError={feed.error || action.error}
            needsTerms={needsTerms}
            termsConfirmed={termsConfirmed}
            onToggleTerms={setTermsConfirmed}
            onOpenTerms={() => router.push("/terms-and-conditions" as any)}
            isKycApproved={approved(currentUser)}
            onBack={handleBack}
            onShare={handleShare}
            onToggleSave={handleToggleSave}
            onReport={() => router.push({ pathname: "/support", params: { referenceKind: "property", referenceId: String(p._id) } } as any)}
            onChat={() => contact(false)}
            onBookVisit={() => { if (gate(true)) setVisitModalOpen(true); }}
            onSubmitOffer={(offerAmountRupees, note) => sendInquiry(true, offerAmountRupees, note)}
            showShareModal={showShareModal}
            onCloseShareModal={() => setShowShareModal(false)}
            modalCopied={modalCopied}
            onShareWhatsApp={handleShareWhatsApp}
            onShareTelegram={handleShareTelegram}
            onShareEmail={handleShareEmail}
            onCopyLink={handleCopyLink}
          />
          <SiteVisitBookingModal
            visible={visitModalOpen}
            propertyId={String(p._id || id)}
            propertyTitle={label(p)}
            propertyLocation={[p.location?.district, p.location?.state].filter(Boolean).join(", ")}
            onClose={() => setVisitModalOpen(false)}
          />
        </>
      )}
    </MarketplaceShell>
  );
}
export function ChatsScreen() {
  const user = useAuthStore((x) => x.user),
    hydrated = useAuthStore((x) => x.hydrated),
    router = useRouter(),
    params = useLocalSearchParams(),
    [selected, setSelected] = useState(String(params.inquiryId || "")),
    [text, setText] = useState(""),
    [tabChoice, setTabChoice] = useState<ChatsTabId | null>(null),
    [chipFilter, setChipFilter] = useState<ChatsChipKey>("all"),
    [searchQuery, setSearchQuery] = useState(""),
    [sort, setSort] = useState<ChatsSortKey>("activity"),
    [layout, setLayout] = useState<ChatsLayout>(() => loadChatsLayoutPreference()),
    [page, setPage] = useState(1),
    [refreshing, setRefreshing] = useState(false),
    [toast, setToast] = useState(""),
    toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null),
    resultsTopRef = useRef<HTMLDivElement>(null),
    [profileModalOpen, setProfileModalOpen] = useState(false),
    [dealState, setDealState] = useState<Deal | null>(null),
    [resolvedDeal, setResolvedDeal] = useState<{ scope: string; id: string } | null>(null),
    [confirmDealId, setConfirmDealId] = useState<string | null>(null),
    [dealBusy, setDealBusy] = useState(false),
    [dealError, setDealError] = useState(""),
    [blockConfirm, setBlockConfirm] = useState(false),
    [blockBusy, setBlockBusy] = useState(false),
    [showBlockedHistory, setShowBlockedHistory] = useState(false),
    [termsBusy, setTermsBusy] = useState(false),
    feed = useData(user ? "/inquiries?limit=100" : null, [user?.id], true),
    chat = useData(user && selected ? `/inquiries/${selected}` : null, [
      user?.id,
    ]),
    messages = useData(
      user && selected ? `/inquiries/${selected}/messages` : null,
      [user?.id],
    ),
    action = useAction();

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

  useEffect(() => {
    if (params.inquiryId) setSelected(String(params.inquiryId));
  }, [params.inquiryId]);

  useEffect(() => {
    setDealState(null);
    setConfirmDealId(null);
    setDealError("");
    setProfileModalOpen(false);
    setBlockConfirm(false);
    setShowBlockedHistory(false);
  }, [selected]);

  useEffect(() => {
    if (!selected || !user) return;
    const timer = setInterval(() => {
      void messages.refresh(true);
      void chat.refresh(true);
    }, 7000);
    return () => clearInterval(timer);
  }, [selected, user?.id, messages.refresh, chat.refresh]);

  useEffect(() => {
    if (selected || !user) return;
    const silentPoll = () => {
      if (document.visibilityState === "hidden") return;
      void feed.refresh(true);
    };
    const timer = setInterval(silentPoll, 30_000);
    document.addEventListener("visibilitychange", silentPoll);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", silentPoll);
    };
  }, [selected, user?.id, feed.refresh]);

  useEffect(() => {
    if (chat.data && messages.data) {
      const latest =
        messages.data.messages?.at(-1)?.createdAt || chat.data.createdAt;
      if (latest)
        void api
          .post(`/inquiries/${selected}/read`, { through: latest })
          .catch(() => { });
    }
  }, [messages.data, chat.data?.createdAt]);

  const c = chat.data;
  const isBuyer = c ? identity(c.buyerId) === user?.id : false;
  const isStaffViewer = user?.role === "admin";
  const isAssignedStaff = Boolean(
    c && !isBuyer && (identity(c.staffId) === user?.id || user?.role === "admin")
  );
  const other = c && (isBuyer ? c.staffId : c.buyerId);
  const otherId = identity(other) || messages.data?.peerId || c?.peerId || "";
  const otherObj = typeof other === "object" ? other : null;
  const isBlockedByMe = Boolean(
    messages.data?.blockedByMe ||
    c?.blockedByMe ||
    (otherId && user?.blockedUserIds?.includes(otherId)),
  );
  const isBlockedByPeer = Boolean(messages.data?.blockedByPeer || c?.blockedByPeer);
  const conversationBlocked = isBlockedByMe || isBlockedByPeer;
  const needsTermsAcceptance = Boolean((user?.role === "user" || user?.role === "agent") && !user?.termsAcceptedAt);

  const handleToggleBlock = async () => {
    if (!otherId || blockBusy) return;
    setBlockBusy(true);
    try {
      if (isBlockedByMe) await userService.unblockUser(otherId);
      else await userService.blockUser(otherId);
      setBlockConfirm(false);
      await Promise.allSettled([chat.refresh(), messages.refresh(), feed.refresh()]);
    } finally {
      setBlockBusy(false);
    }
  };

  const handleAcceptTerms = async () => {
    if (termsBusy) return;
    setTermsBusy(true);
    try {
      await userService.acceptTerms();
    } finally {
      setTermsBusy(false);
    }
  };

  const directDealId = identity(c?.dealId) || "";
  const resolvedDealId = resolvedDeal?.scope === selected ? resolvedDeal.id : "";
  const dealId = directDealId || resolvedDealId;
  const deal = dealState && (dealState._id || dealState.id) === dealId ? dealState : null;

  useEffect(() => {
    if (!selected || !c || !user) return;
    let active = true;
    if (dealId) {
      void dealService
        .getDeal(dealId)
        .then((data) => {
          if (active) setDealState(data);
        })
        .catch(() => { });
      return () => {
        active = false;
      };
    }
    const propertyId = identity(c.propertyId);
    const buyerId = identity(c.buyerId);
    if (!isAssignedStaff || !propertyId || !buyerId || resolvedDealId) return;
    void dealService
      .findDealForInquiry(propertyId, buyerId)
      .then((found) => {
        if (!active || !found) return;
        const foundId = found._id || found.id;
        if (foundId) {
          setResolvedDeal({ scope: selected, id: foundId });
          setDealState(found);
        }
      })
      .catch(() => { });
    return () => {
      active = false;
    };
  }, [selected, c?._id, dealId, isAssignedStaff, resolvedDealId, user?.id]);

  const dealPropertyStatus = typeof deal?.propertyId === "object" ? deal.propertyId?.status : undefined;
  const isSold = Boolean(
    c?.propertyId?.status === "sold" ||
    messages.data?.propertyStatus === "sold" ||
    dealPropertyStatus === "sold" ||
    deal?.status === "completed"
  );
  const isClosedConversation = Boolean(
    isSold ||
    c?.status === "rejected" ||
    messages.data?.inquiryStatus === "rejected" ||
    (deal && ["cancelled", "rejected"].includes(deal.status))
  );
  const lastProposal = deal?.history
    ?.filter((entry) => ["offered", "countered"].includes(entry.status))
    .at(-1);
  const ownProposal = Boolean(lastProposal?.actorId && String(lastProposal.actorId) === user?.id);
  const confirmMarkSold = Boolean(dealId && confirmDealId === dealId);

  const handleCloseDeal = async () => {
    if (dealBusy || !selected) return;
    setDealBusy(true);
    setDealError("");
    try {
      if (!dealId) {
        const result = await inquiryService.closeDeal(selected);
        const nextDeal = result.deal;
        const updatedInquiry = result.inquiry;
        const nextId =
          nextDeal._id ||
          nextDeal.id ||
          identity(updatedInquiry?.dealId) ||
          "";
        if (nextId) {
          setResolvedDeal({ scope: selected, id: nextId });
          setConfirmDealId(nextId);
        }
        setDealState(nextDeal);
        if (updatedInquiry) chat.setData(updatedInquiry);
        void feed.refresh();
      } else {
        const updated = await dealService.updateDealStatus(dealId, "accepted");
        setDealState(updated);
        setConfirmDealId(dealId);
        void chat.refresh();
        void feed.refresh();
      }
    } catch (err: any) {
      setDealError(errorText(err));
      if (dealId) {
        void dealService.getDeal(dealId).then((fresh) => setDealState(fresh)).catch(() => { });
      }
    } finally {
      setDealBusy(false);
    }
  };

  const handleMarkPropertySold = async () => {
    if (!dealId || !deal || dealBusy) return;
    setDealBusy(true);
    setDealError("");
    try {
      const updated = await dealService.updateDealStatus(dealId, "completed");
      setDealState(updated);
      setConfirmDealId(null);
      if (c) {
        chat.setData({
          ...c,
          propertyId: c.propertyId ? { ...c.propertyId, status: "sold" } : c.propertyId,
        });
      }
      await Promise.allSettled([chat.refresh(), messages.refresh(), feed.refresh()]);
    } catch (err: any) {
      setDealError(errorText(err));
    } finally {
      setDealBusy(false);
    }
  };

  const rawConversations = useMemo(
    () => (Array.isArray(feed.data) ? feed.data : []),
    [feed.data],
  );
  const isAdvisorInbox = user?.role === "advisor" || user?.role === "verifier";
  const defaultTab: ChatsTabId = isAdvisorInbox ? "open" : "all";
  const activeTab: ChatsTabId = tabChoice ?? defaultTab;

  const consolidated = useMemo(
    () => consolidateConversations(rawConversations, activeTab, user?.id),
    [rawConversations, activeTab, user?.id],
  );
  const tabCounts = useMemo(
    () => computeChatTabCounts(rawConversations, user?.id),
    [rawConversations, user?.id],
  );
  const statusTiles = useMemo(
    () => getVisibleChatTiles(tabCounts, activeTab, isAdvisorInbox),
    [tabCounts, activeTab, isAdvisorInbox],
  );
  const tabAndSearchMatches = useMemo(
    () =>
      filterAndSortChats(consolidated, {
        tab: activeTab,
        chip: "all",
        search: searchQuery,
        sort,
        currentUserId: user?.id,
      }),
    [consolidated, activeTab, searchQuery, sort, user?.id],
  );
  const filterChips = useMemo(
    () => getChatFilterChips(tabAndSearchMatches, chipFilter),
    [tabAndSearchMatches, chipFilter],
  );
  const filteredConversations = useMemo(
    () =>
      filterAndSortChats(consolidated, {
        tab: activeTab,
        chip: chipFilter,
        search: searchQuery,
        sort,
        currentUserId: user?.id,
      }),
    [consolidated, activeTab, chipFilter, searchQuery, sort, user?.id],
  );

  const totalPages = Math.max(1, Math.ceil(filteredConversations.length / CHATS_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * CHATS_PAGE_SIZE;
  const pageItems = filteredConversations.slice(startIdx, startIdx + CHATS_PAGE_SIZE);
  const hasFilters = activeTab !== defaultTab || chipFilter !== "all" || searchQuery.trim().length > 0;
  const backTarget = user?.role ? dashboardRoutes[user.role] : "/";

  const handleLayoutChange = (next: ChatsLayout) => {
    setLayout(next);
    saveChatsLayoutPreference(next);
  };

  const handleTabChange = (next: ChatsTabId) => {
    setTabChoice(next);
    setPage(1);
  };

  const handleChipChange = (next: ChatsChipKey) => {
    setChipFilter(next);
    setPage(1);
  };

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    setPage(1);
  };

  const handleSortChange = (next: ChatsSortKey) => {
    setSort(next);
    setPage(1);
  };

  const handleClearFilters = () => {
    setTabChoice(defaultTab);
    setChipFilter("all");
    setSearchQuery("");
    setSort("activity");
    setPage(1);
  };

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      if (selected) {
        await Promise.allSettled([chat.refresh(true), messages.refresh(true)]);
        showToast("Conversation refreshed");
      } else {
        await feed.refresh(true);
        showToast("Conversations refreshed");
      }
    } finally {
      setRefreshing(false);
    }
  };

  const handlePageChange = (target: number) => {
    const clamped = Math.min(totalPages, Math.max(1, target));
    setPage(clamped);
    resultsTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const eyebrow = selected
    ? "PROPERTY CHAT"
    : user?.role === "advisor"
      ? "ADVISOR INBOX"
      : user?.role === "verifier"
        ? "VERIFIER INBOX"
        : user?.role === "admin"
          ? "ADMIN INBOX"
          : "PRIVATE INBOX";

  const heroTitle = selected ? "Property conversation" : "Conversations";
  const heroSubtitle = selected
    ? c?.propertyId?.title
      ? `Private thread for ${c.propertyId.title}.`
      : "Private conversation with your assigned MalikSe team."
    : isAdvisorInbox || user?.role === "admin"
      ? "Coordinate with buyers, review active offers, and close deals smoothly."
      : "Private conversations with your assigned Advisor or Verifier.";

  const combinedError = feed.error || chat.error || messages.error || action.error || dealError;
  const paginationTokens = buildPaginationRange(safePage, totalPages);

  return (
    <div className="aq-page">
      <AppHeader showBack={false} showNavLinks showPostPropertyBtn />

      <main className="aq-page-body">
        <section className={`aq-hero${selected ? " cht-hero" : ""}`}>
          <div className="aq-hero-ring" aria-hidden="true" />
          <div className="aq-hero-in">
            <div className="aq-hero-left">
              <button
                type="button"
                className="aq-icon-btn"
                aria-label={selected ? "Back to all conversations" : "Back to dashboard"}
                onClick={() => {
                  if (selected) {
                    setSelected("");
                    void feed.refresh(true);
                  } else {
                    router.replace(backTarget as any);
                  }
                }}
              >
                <MaterialIcons name="arrow-back" size={20} color="#ffffff" />
              </button>
              <div style={{ minWidth: 0 }}>
                <span className="aq-eyebrow">{eyebrow}</span>
                <h1>{heroTitle}</h1>
                <p className="aq-hero-sub">{heroSubtitle}</p>
              </div>
            </div>

            {Boolean(user) && (
              <button
                type="button"
                className="aq-icon-btn is-refresh"
                aria-label="Refresh conversations"
                title="Refresh conversations"
                disabled={refreshing || (!selected && feed.loading && rawConversations.length === 0)}
                onClick={() => void handleRefresh()}
              >
                <span className={refreshing ? "aq-spin" : ""} style={{ display: "flex" }}>
                  <MaterialIcons name="refresh" size={21} color="#14213d" />
                </span>
              </button>
            )}
          </div>
        </section>

        <div className="aq-wrap">
          {!hydrated ? (
            <div style={{ marginTop: 28 }}>
              <div className="aq-skel aq-card-skel" />
            </div>
          ) : !user ? (
            <div style={{ marginTop: 28 }}>
              <div className="aq-state-card">
                <div className="aq-state-icon">
                  <MaterialIcons name="lock-outline" size={30} color="#14213d" />
                </div>
                <h2>Your next step starts here</h2>
                <p>Browse freely. Sign in to view and send private conversations with MalikSe staff.</p>
                <div className="aq-state-actions">
                  <button
                    type="button"
                    className="aq-open-btn"
                    onClick={() => router.push("/login" as any)}
                  >
                    Sign in / Register
                  </button>
                </div>
              </div>
            </div>
          ) : selected ? (
            <ChatThreadView
              selectedId={selected}
              user={user}
              conversation={c}
              messagesData={messages.data}
              combinedError={combinedError}
              loading={chat.loading}
              isBuyer={isBuyer}
              isStaffViewer={isStaffViewer}
              isAssignedStaff={isAssignedStaff}
              otherId={otherId}
              otherObj={otherObj}
              isBlockedByMe={isBlockedByMe}
              conversationBlocked={conversationBlocked}
              needsTermsAcceptance={needsTermsAcceptance}
              blockConfirm={blockConfirm}
              setBlockConfirm={setBlockConfirm}
              blockBusy={blockBusy}
              showBlockedHistory={showBlockedHistory}
              setShowBlockedHistory={setShowBlockedHistory}
              termsBusy={termsBusy}
              dealId={dealId}
              deal={deal}
              isSold={isSold}
              isClosedConversation={isClosedConversation}
              ownProposal={ownProposal}
              confirmMarkSold={confirmMarkSold}
              dealBusy={dealBusy}
              actionBusy={action.busy}
              draftText={text}
              setDraftText={setText}
              onSendMessage={async () => {
                const payload = text.trim();
                if (!payload) return;
                await action.run(async () => {
                  await api.post(`/inquiries/${selected}/message`, { text: payload });
                  setText("");
                  await messages.refresh(true);
                });
              }}
              onLoadEarlier={() => {
                void action.run(async () => {
                  const older = (
                    await api.get(`/inquiries/${selected}/messages`, {
                      params: { before: messages.data.nextBefore },
                    })
                  ).data;
                  messages.setData({
                    ...messages.data,
                    messages: [...older.messages, ...messages.data.messages],
                    nextBefore: older.nextBefore,
                  });
                });
              }}
              onToggleBlock={handleToggleBlock}
              onAcceptTerms={handleAcceptTerms}
              onCloseDeal={handleCloseDeal}
              onMarkPropertySold={handleMarkPropertySold}
              onCancelMarkSold={() => {
                setConfirmDealId(null);
                setDealError("");
              }}
              onOpenProfile={() => setProfileModalOpen(true)}
              onOpenReport={() =>
                router.push({
                  pathname: "/support",
                  params: { referenceKind: "conversation", referenceId: selected },
                } as any)
              }
              onOpenTerms={() => router.push("/terms-and-conditions" as any)}
              onOpenDeal={() => router.push(`/deal/${dealId}` as any)}
              onOpenProperty={(pid) => router.push(`/property/${pid}` as any)}
              onOpenVisit={(vid) => router.push(`/visits/${vid}` as any)}
              onManageVisits={() => router.push("/visits" as any)}
            />
          ) : (
            <>
              <ChatStatusTiles
                tiles={statusTiles}
                selectedTab={activeTab}
                onSelectTab={handleTabChange}
                loading={feed.loading && rawConversations.length === 0}
              />

              <div ref={resultsTopRef}>
                <ChatsToolbar
                  search={searchQuery}
                  onSearchChange={handleSearchChange}
                  chips={filterChips}
                  selectedChip={chipFilter}
                  onSelectChip={handleChipChange}
                  sort={sort}
                  onSortChange={handleSortChange}
                  layout={layout}
                  onLayoutChange={handleLayoutChange}
                  hasActiveFilters={hasFilters}
                  onClearFilters={handleClearFilters}
                />
              </div>

              {Boolean(combinedError) && rawConversations.length > 0 && (
                <div style={{ marginBottom: 12 }}>
                  <ErrorBox text={combinedError} />
                </div>
              )}

              {!(feed.loading && rawConversations.length === 0) &&
                !(combinedError && rawConversations.length === 0) && (
                  <div className="aq-count-line" aria-live="polite">
                    <span>
                      {filteredConversations.length === 0 ? (
                        "Showing 0 Conversations"
                      ) : (
                        <>
                          Showing{" "}
                          <strong>
                            {(startIdx + 1).toLocaleString("en-IN")}–
                            {Math.min(
                              startIdx + CHATS_PAGE_SIZE,
                              filteredConversations.length,
                            ).toLocaleString("en-IN")}
                          </strong>{" "}
                          of{" "}
                          <strong>
                            {filteredConversations.length.toLocaleString("en-IN")}
                          </strong>{" "}
                          {filteredConversations.length === 1 ? "Conversation" : "Conversations"}
                        </>
                      )}
                    </span>
                    {hasFilters && (
                      <button
                        type="button"
                        className="aq-btn-outline"
                        style={{ minHeight: 36, padding: "0 14px", fontSize: 12.5 }}
                        onClick={handleClearFilters}
                      >
                        Clear filters
                      </button>
                    )}
                  </div>
                )}

              {feed.loading && rawConversations.length === 0 && (
                <div className="aq-cards-grid" aria-busy="true" aria-label="Loading conversations">
                  {Array.from({ length: 4 }, (_, i) => (
                    <div key={i} className="aq-skel aq-card-skel" />
                  ))}
                </div>
              )}

              {!feed.loading && Boolean(combinedError) && rawConversations.length === 0 && (
                <div className="aq-state-card" role="alert">
                  <div className="aq-state-icon is-err">
                    <MaterialIcons name="error-outline" size={30} color="#c0392b" />
                  </div>
                  <h2>Could not load conversations</h2>
                  <p>{combinedError}</p>
                  <div className="aq-state-actions">
                    <button
                      type="button"
                      className="aq-open-btn"
                      onClick={() => void handleRefresh()}
                    >
                      Retry
                    </button>
                  </div>
                </div>
              )}

              {!(feed.loading && rawConversations.length === 0) &&
                !(combinedError && rawConversations.length === 0) &&
                filteredConversations.length === 0 && (
                  <div className="aq-state-card">
                    <div className="aq-state-icon">
                      <MaterialIcons name="chat-bubble-outline" size={30} color="#14213d" />
                    </div>
                    <h2>
                      {searchQuery.trim()
                        ? "No matching conversations"
                        : activeTab === "open"
                          ? "No open chats"
                          : activeTab === "closed"
                            ? "No closed deals yet"
                            : activeTab === "unread"
                              ? "No unread conversations"
                              : "Start a conversation"}
                    </h2>
                    <p>
                      {hasFilters
                        ? "Try adjusting your status tile, filter chip, or search query."
                        : activeTab === "open"
                          ? "Ongoing deals and buyer enquiries appear here."
                          : "Open a verified property and contact its assigned team."}
                    </p>
                    <div className="aq-state-actions">
                      {hasFilters ? (
                        <button
                          type="button"
                          className="aq-open-btn"
                          onClick={handleClearFilters}
                        >
                          Clear filters
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="aq-open-btn"
                          onClick={() => router.push("/search" as any)}
                        >
                          Explore Properties
                        </button>
                      )}
                    </div>
                  </div>
                )}

              {!(feed.loading && rawConversations.length === 0) && pageItems.length > 0 && (
                <>
                  {layout === "cards" && (
                    <section className="ch-cards-grid" aria-label="Conversation cards">
                      {pageItems.map((row: any) => (
                        <ChatCard
                          key={row._id}
                          row={row}
                          currentUserId={user?.id}
                          onOpen={setSelected}
                        />
                      ))}
                    </section>
                  )}

                  {layout === "list" && (
                    <section className="aq-list" aria-label="Conversation list">
                      {pageItems.map((row: any) => (
                        <ChatRow
                          key={row._id}
                          row={row}
                          currentUserId={user?.id}
                          onOpen={setSelected}
                        />
                      ))}
                    </section>
                  )}

                  {layout === "table" && (
                    <ChatTable
                      items={pageItems}
                      currentUserId={user?.id}
                      onOpen={setSelected}
                    />
                  )}

                  {totalPages > 1 && (
                    <nav className="aq-pager" aria-label="Conversations pages">
                      <button
                        type="button"
                        className="aq-page-btn"
                        aria-label="Previous page"
                        disabled={safePage <= 1}
                        onClick={() => handlePageChange(safePage - 1)}
                      >
                        <MaterialIcons name="chevron-left" size={18} color="#14213d" />
                      </button>

                      {paginationTokens.map((token, idx) =>
                        token === "ellipsis" ? (
                          <span key={`e-${idx}`} className="aq-page-ellipsis" aria-hidden="true">
                            …
                          </span>
                        ) : (
                          <button
                            key={token}
                            type="button"
                            className="aq-page-btn"
                            aria-current={token === safePage ? "page" : undefined}
                            aria-label={`Page ${token}`}
                            onClick={() => handlePageChange(token)}
                          >
                            {token}
                          </button>
                        ),
                      )}

                      <button
                        type="button"
                        className="aq-page-btn"
                        aria-label="Next page"
                        disabled={safePage >= totalPages}
                        onClick={() => handlePageChange(safePage + 1)}
                      >
                        <MaterialIcons name="chevron-right" size={18} color="#14213d" />
                      </button>
                    </nav>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </main>

      <WebFooter />

      <div className={`aq-toast${toast ? " is-show" : ""}`} role="status" aria-live="polite">
        {toast}
      </div>

      {isStaffViewer && (
        <UserProfileModal
          visible={profileModalOpen}
          userId={otherId || null}
          initialUser={otherObj}
          onClose={() => setProfileModalOpen(false)}
          onBrowseAll={() => {
            setProfileModalOpen(false);
            router.push("/staff-users" as any);
          }}
        />
      )}
    </div>
  );
}
export function DealScreen() {
  const { id } = useLocalSearchParams(),
    user = useAuthStore((x) => x.user),
    feed = useData(user && id ? `/deals/${id}` : null, [user?.id]),
    [counter, setCounter] = useState(""),
    [confirm, setConfirm] = useState(false),
    action = useAction(),
    d = feed.data,
    staff = d && (identity(d.staffId) === user?.id || user?.role === "admin");
  const ownProposal =
    d?.history
      ?.filter((h: any) => ["offered", "countered"].includes(h.status))
      .at(-1)?.actorId === user?.id;
  const update = (status: string) =>
    action.run(async () => {
      await api.patch(`/deals/${id}/status`, {
        status,
        ...(status === "countered" ? { counterAmount: Number(counter) } : {}),
      });
      setConfirm(false);
      await feed.refresh();
    });
  return (
    <MarketplaceShell title="Offer & deal" back>
      <Protected>
        <ErrorBox text={feed.error || action.error} />
        {d && (
          <View style={s.panel}>
            <Tag>{d.status.replaceAll("_", " ")}</Tag>
            <Text style={s.h2}>{d.propertyId?.title || "Property deal"}</Text>
            <Text style={s.price}>
              {money(d.counterAmount || d.offerAmount)}
            </Text>
            <SellerCommissionNotice price={Number(d.counterAmount || d.offerAmount)} />
            <Text style={s.muted}>
              Assigned staff: {d.staffId?.name || "Property team"}
            </Text>
            {staff && ["offered", "countered"].includes(d.status) && (
              <>
                <Field
                  title="Counteroffer amount (₹)"
                  value={counter}
                  onChangeText={setCounter}
                  numeric
                />
                <View style={s.wrap}>
                  <Button
                    title="Accept & reserve"
                    disabled={action.busy || ownProposal}
                    onPress={() => update("accepted")}
                  />
                  <Button
                    secondary
                    title="Reject offer"
                    disabled={action.busy}
                    onPress={() => update("rejected")}
                  />
                  <Button
                    secondary
                    title="Send counteroffer"
                    disabled={action.busy || Number(counter) <= 0 || !counter}
                    onPress={() => update("countered")}
                  />
                </View>
              </>
            )}
            {!staff && d.status === "countered" && (
              <View style={s.wrap}>
                <Button
                  title="Accept counteroffer"
                  disabled={action.busy || ownProposal}
                  onPress={() => update("accepted")}
                />
                <Button
                  secondary
                  title="Reject counteroffer"
                  onPress={() => update("rejected")}
                />
              </View>
            )}
            {!staff && d.status === "countered" && (
              <View style={s.panel}>
                <Field
                  title="Your revised offer (₹)"
                  value={counter}
                  onChangeText={setCounter}
                  numeric
                />
                <Button
                  title="Send revised offer"
                  disabled={action.busy || !counter || Number(counter) <= 0}
                  onPress={() => update("countered")}
                />
              </View>
            )}
            {["offered", "countered", "accepted", "token_paid"].includes(
              d.status,
            ) && (
                <Button
                  title="Cancel offer / reservation"
                  secondary
                  disabled={action.busy}
                  onPress={() => update("cancelled")}
                />
              )}
            {staff && ["accepted", "token_paid"].includes(d.status) && (
              <View style={s.panel}>
                <Text style={s.cardTitle}>Confirm the completed sale</Text>
                <Text style={s.muted}>
                  Only confirm once the deal is complete. This removes the
                  property from the marketplace and closes competing offers.
                </Text>
                <Button
                  title={
                    confirm
                      ? "Confirm sale and mark sold"
                      : "Close completed deal"
                  }
                  disabled={action.busy}
                  onPress={() =>
                    confirm ? update("completed") : setConfirm(true)
                  }
                />
              </View>
            )}
            {d.history?.map((h: any, i: number) => (
              <View key={i} style={s.history}>
                <Text style={s.cardTitle}>{h.status.replaceAll("_", " ")}</Text>
                <Text style={s.small}>
                  {new Date(h.at).toLocaleString()}
                  {h.amount ? " · " + money(h.amount) : ""}
                </Text>
              </View>
            ))}
          </View>
        )}
      </Protected>
    </MarketplaceShell>
  );
}
const BIHAR_DISTRICTS = [
  { name: "Patna", lat: "25.5941", lng: "85.1376", pincode: "800001" },
  { name: "Gaya", lat: "24.7914", lng: "85.0002", pincode: "823001" },
  { name: "Muzaffarpur", lat: "26.1209", lng: "85.3647", pincode: "842001" },
  { name: "Bhagalpur", lat: "25.2425", lng: "86.9842", pincode: "812001" },
  { name: "Darbhanga", lat: "26.1542", lng: "85.8918", pincode: "846004" },
  { name: "Purnia", lat: "25.7771", lng: "87.4753", pincode: "854301" },
  { name: "Begusarai", lat: "25.4182", lng: "86.1272", pincode: "851101" },
  { name: "Vaishali", lat: "25.6833", lng: "85.2167", pincode: "844101" },
];

const SAMPLE_PROPERTY_PHOTO = "https://images.unsplash.com/photo-1500382017468-9049fed747ef?w=1200";

const defaultPostForm = {
  title: "",
  description: "",
  type: "land",
  state: "",
  district: "",
  block: "",
  pincode: "",
  lat: "25.5941",
  lng: "85.1376",
  price: "",
  totalArea: "",
  sellableArea: "",
  boundary: "",
  roadWidth: "",
  requestedAdvisorId: "",
  negotiable: true,
  hasLoan: false,
  hasDispute: false,
  possessionStatus: "Immediate",
  media: { photos: [], videos: [] },
};

const postCategories = [
  {
    id: "land",
    title: "Plot / Land",
    sub: "Residential & Commercial",
    icon: "landscape",
    titleExample: "2,400 sq ft corner plot on Bailey Road",
  },
  {
    id: "flat",
    title: "Flat / Apartment",
    sub: "Flats & Builder Floors",
    icon: "apartment",
    titleExample: "2 BHK flat in Kankarbagh",
  },
  {
    id: "house",
    title: "House / Villa",
    sub: "Independent Houses",
    icon: "home",
    titleExample: "3 BHK house with parking in Danapur",
  },
  {
    id: "shop",
    title: "Commercial Shop",
    sub: "Shops & Showrooms",
    icon: "storefront",
    titleExample: "500 sq ft street-facing shop in Boring Road",
  },
  {
    id: "office",
    title: "Office Space",
    sub: "Offices & Workspaces",
    icon: "business",
    titleExample: "1,200 sq ft furnished office in Patliputra",
  },
];

const postSteps = [
  { num: 1, label: "Category & Title", icon: "category" },
  { num: 2, label: "Location & GPS", icon: "place" },
  { num: 3, label: "Price & Area", icon: "payments" },
  { num: 4, label: "Photos & Docs", icon: "photo-library" },
  { num: 5, label: "Review & Submit", icon: "verified" },
];

export function PostScreen() {
  const router = useRouter(),
    params = useLocalSearchParams(),
    user = useAuthStore((x) => x.user),
    { width } = useWindowDimensions(),
    isDesktop = width >= 768,
    [draftId, setDraftId] = useState(String(params.id || "")),
    [step, setStep] = useState(1),
    [done, setDone] = useState(false),
    [directPublished, setDirectPublished] = useState(false),
    [consent, setConsent] = useState(false),
    [points, setPoints] = useState<LatLngPoint[]>([]),
    [photos, setPhotos] = useState<DocumentPicker.DocumentPickerAsset[]>([]),
    [documents, setDocuments] = useState<DocumentPicker.DocumentPickerAsset[]>([]),
    [form, setForm] = useState<any>(defaultPostForm),
    [pincodeLoading, setPincodeLoading] = useState(false),
    [pincodeStatus, setPincodeStatus] = useState<{ message: string; isError?: boolean } | null>(null),
    action = useAction();

  const set = (key: string) => (value: any) =>
    setForm((f: any) => ({ ...f, [key]: value }));

  const pincodeAbortRef = useRef<AbortController | null>(null);
  const pincodeReqIdRef = useRef(0);
  const lastPincodeRef = useRef<string>("");

  useEffect(() => {
    return () => {
      pincodeAbortRef.current?.abort();
    };
  }, []);

  const lookupPincode = useCallback(async (code: string) => {
    pincodeAbortRef.current?.abort();
    const reqId = ++pincodeReqIdRef.current;

    if (code.length !== 6) {
      setPincodeLoading(false);
      setPincodeStatus(null);
      return;
    }

    const controller = new AbortController();
    pincodeAbortRef.current = controller;
    const isActive = () => reqId === pincodeReqIdRef.current && !controller.signal.aborted;
    const pincodeChanged = Boolean(lastPincodeRef.current && lastPincodeRef.current !== code);
    lastPincodeRef.current = code;

    setPincodeLoading(true);
    setPincodeStatus({ message: "Auto-detecting City & State across India..." });

    // 1. Fast local cache check for instant feedback
    const localMatch = BIHAR_DISTRICTS.find((d) => d.pincode === code);
    if (localMatch) {
      setForm((f: any) => ({
        ...f,
        district: localMatch.name,
        state: "Bihar",
        lat: (!f.lat || f.lat === "25.5941" || pincodeChanged) ? localMatch.lat : f.lat,
        lng: (!f.lng || f.lng === "85.1376" || pincodeChanged) ? localMatch.lng : f.lng,
      }));
    }

    const applyFallbackGeocode = async (): Promise<boolean> => {
      // 2b. Google Maps Geocoder fallback (handles all Indian PIN codes)
      const gGeo = await geocodeAddress(code).catch(() => null);
      if (!isActive()) return true;
      if (gGeo && Number.isFinite(gGeo.lat) && Number.isFinite(gGeo.lng)) {
        const parts = (gGeo.formattedAddress || "").split(",").map((p) => p.trim()).filter(Boolean);
        const stateToken = parts.find((p) => /\b(bihar|jharkhand|delhi|maharashtra|uttar pradesh|west bengal|karnataka|tamil nadu|telangana|gujarat|rajasthan|madhya pradesh|punjab|haryana|kerala|odisha|assam|uttarakhand)\b/i.test(p))?.replace(/\s*\d{6}\s*/g, "").trim();
        const distToken = parts.length >= 2 ? parts[Math.max(0, parts.length - 3)].replace(/\s*\d{6}\s*/g, "").trim() : "";
        setForm((f: any) => ({
          ...f,
          district: distToken || f.district,
          state: stateToken || (isBiharPincode(code) ? "Bihar" : f.state),
          lat: (!f.lat || f.lat === "25.5941" || pincodeChanged) ? String(gGeo.lat) : f.lat,
          lng: (!f.lng || f.lng === "85.1376" || pincodeChanged) ? String(gGeo.lng) : f.lng,
        }));
        setPincodeStatus({
          message: `✓ Auto-filled: ${distToken ? distToken + ", " : ""}${stateToken || gGeo.formattedAddress || `PIN ${code}`}`,
          isError: false,
        });
        return true;
      }

      // 2c. OpenStreetMap Nominatim postalcode fallback (with bounded timeout)
      const nomCtrl = new AbortController();
      const nomTimer = setTimeout(() => nomCtrl.abort(), 4500);
      const onParentAbort = () => nomCtrl.abort();
      controller.signal.addEventListener("abort", onParentAbort, { once: true });
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?format=jsonv2&postalcode=${encodeURIComponent(code)}&countrycodes=in&addressdetails=1&limit=1`,
          { signal: nomCtrl.signal, headers: { Accept: "application/json" } }
        );
        if (res.ok) {
          const rows = await res.json();
          if (!isActive()) return true;
          const top = Array.isArray(rows) ? rows[0] : null;
          if (top) {
            const addr = top.address || {};
            const districtName = addr.state_district || addr.city || addr.county || addr.town || "";
            const stateName = addr.state || (isBiharPincode(code) ? "Bihar" : "");
            const blockName = addr.suburb || addr.neighbourhood || addr.village || "";
            const lat = parseFloat(top.lat);
            const lng = parseFloat(top.lon);
            setForm((f: any) => ({
              ...f,
              district: districtName || f.district,
              state: stateName || f.state,
              block: pincodeChanged ? blockName : (f.block || blockName),
              lat: Number.isFinite(lat) && (!f.lat || f.lat === "25.5941" || pincodeChanged) ? String(lat) : f.lat,
              lng: Number.isFinite(lng) && (!f.lng || f.lng === "85.1376" || pincodeChanged) ? String(lng) : f.lng,
            }));
            setPincodeStatus({
              message: `✓ Auto-filled: ${districtName ? districtName + ", " : ""}${stateName}`,
              isError: false,
            });
            return true;
          }
        }
      } catch {
        // Handled cleanly below
      } finally {
        clearTimeout(nomTimer);
        controller.signal.removeEventListener("abort", onParentAbort);
      }
      return false;
    };

    try {
      // 2a. Authoritative India Post PIN Code API lookup
      const postCtrl = new AbortController();
      const timeoutId = setTimeout(() => postCtrl.abort(), 4500);
      const onParentAbort = () => postCtrl.abort();
      controller.signal.addEventListener("abort", onParentAbort, { once: true });

      let data: any = null;
      try {
        const res = await fetch(`https://api.postalpincode.in/pincode/${code}`, {
          signal: postCtrl.signal,
          headers: { Accept: "application/json" },
        });
        if (!res.ok) throw new Error("Network request failed");
        data = await res.json();
      } finally {
        clearTimeout(timeoutId);
        controller.signal.removeEventListener("abort", onParentAbort);
      }

      if (!isActive()) return;

      if (
        data &&
        Array.isArray(data) &&
        data[0]?.Status === "Success" &&
        Array.isArray(data[0]?.PostOffice) &&
        data[0].PostOffice.length > 0
      ) {
        const po = data[0].PostOffice[0];
        const districtName = po.District || "";
        const stateName = po.State || "";
        const blockName =
          po.Block && po.Block !== "NA"
            ? po.Block
            : po.Name && po.Name !== districtName
              ? po.Name
              : "";

        setForm((f: any) => ({
          ...f,
          district: districtName || f.district,
          state: stateName || f.state,
          block: pincodeChanged ? blockName : (f.block || blockName),
        }));

        setPincodeStatus({
          message: `✓ Auto-filled: ${districtName ? districtName + ", " : ""}${stateName}`,
          isError: false,
        });
        return;
      }

      if (await applyFallbackGeocode()) return;
      if (!isActive()) return;

      if (localMatch) {
        setPincodeStatus({
          message: `✓ Auto-filled: ${localMatch.name}, Bihar`,
          isError: false,
        });
      } else {
        setPincodeStatus({
          message: "Pincode not found. Please enter City & State manually.",
          isError: true,
        });
      }
    } catch {
      if (!isActive()) return;
      if (await applyFallbackGeocode()) return;
      if (!isActive()) return;

      if (localMatch) {
        setPincodeStatus({
          message: `✓ Auto-filled: ${localMatch.name}, Bihar`,
          isError: false,
        });
      } else {
        setPincodeStatus({
          message: "Could not auto-fetch. Please enter City and State manually.",
          isError: true,
        });
      }
    } finally {
      if (isActive()) setPincodeLoading(false);
    }
  }, []);

  const [advisorLookup, setAdvisorStatus] = useState<{ advisorId?: string; loading: boolean; valid?: boolean; name?: string; message?: string }>({ loading: false });

  const advisorId = form.requestedAdvisorId?.trim();
  const advisorStatus = advisorLookup.advisorId === advisorId
    ? advisorLookup
    : { loading: Boolean(advisorId) };

  useEffect(() => {
    if (!advisorId) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setAdvisorStatus({ advisorId, loading: true });
      try {
        const res = await api.get(`/properties/advisor-lookup/${encodeURIComponent(advisorId)}`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (res.data?.valid) {
          setAdvisorStatus({ advisorId, loading: false, valid: true, name: res.data.advisor?.name });
        } else {
          setAdvisorStatus({ advisorId, loading: false, valid: false, message: res.data?.message || "Advisor not found." });
        }
      } catch (err: any) {
        if (controller.signal.aborted) return;
        setAdvisorStatus({
          advisorId,
          loading: false,
          valid: false,
          message: err?.response?.data?.message || "Advisor not found. Leave blank to auto-assign.",
        });
      }
    }, 400);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [advisorId]);

  const onAdvisorIdChange = (text: string) => {
    let clean = text.trim().toUpperCase();
    if (/^[1-9][0-9]{5}$/.test(clean)) {
      clean = `ADV-${clean}`;
    } else if (/^ADV[1-9][0-9]{5}$/.test(clean)) {
      clean = `ADV-${clean.slice(3)}`;
    }
    setForm((f: any) => ({ ...f, requestedAdvisorId: clean }));
  };

  const handlePincodeChange = (text: string) => {
    const clean = text.replace(/[^0-9]/g, "").slice(0, 6);
    setForm((f: any) => ({ ...f, pincode: clean }));
    if (clean.length === 6) {
      void lookupPincode(clean);
    } else {
      pincodeAbortRef.current?.abort();
      pincodeReqIdRef.current++;
      setPincodeLoading(false);
      setPincodeStatus(null);
    }
  };

  const onParcelChange = useCallback((next: LatLngPoint[]) => {
    setPoints(next);
    if (next.length) {
      setForm((f: any) => ({
        ...f,
        lat: String(next[0].lat),
        lng: String(next[0].lng),
      }));
    }
  }, []);

  useEffect(() => {
    if (params.id && user)
      void action.run(async () => {
        const p = (await api.get(`/properties/${params.id}/workspace`)).data;
        if (p.parcelPoints && Array.isArray(p.parcelPoints)) {
          setPoints(p.parcelPoints);
        }
        setForm({
          ...p,
          ...p.location,
          ...p.disclosures,
          price: String(p.price || ""),
          totalArea: String(p.totalArea || ""),
          sellableArea: String(p.sellableArea || p.totalArea || ""),
          lat: String(p.location?.lat || "25.5941"),
          lng: String(p.location?.lng || "85.1376"),
          boundary: p.boundary || "",
          roadWidth: p.roadWidth ? String(p.roadWidth) : "",
          requestedAdvisorId: p.requestedAdvisorId || "",
          media: p.media || { photos: [], videos: [] },
        });
      });
  }, [params.id, user?.id]);

  const pick = async (doc = false) => {
    const result = await DocumentPicker.getDocumentAsync({
      type: doc
        ? ["application/pdf", "image/jpeg", "image/png"]
        : ["image/jpeg", "image/png", "image/webp"],
      multiple: true,
      copyToCacheDirectory: true,
    });
    if (result.canceled || !result.assets?.length) return;
    if (doc) {
      const existingBytes = documents.reduce((sum, item) => sum + (item.size || 0), 0);
      let nextBytes = existingBytes;
      const accepted: DocumentPicker.DocumentPickerAsset[] = [];
      for (const asset of result.assets) {
        const mime = (asset.mimeType || "").toLowerCase();
        const name = (asset.name || "").toLowerCase();
        const validType = ["application/pdf", "image/jpeg", "image/jpg", "image/png"].includes(mime) || /\.(pdf|jpe?g|png)$/i.test(name);
        if (!validType) throw new Error(`"${asset.name}" is not supported. Ownership documents must be PDF, JPG/JPEG, or PNG.`);
        if ((asset.size || 0) > 20 * 1024 * 1024) throw new Error(`"${asset.name}" exceeds the 20 MB per-file document limit.`);
        if (documents.length + accepted.length >= 20) throw new Error("You can attach up to 20 ownership documents per property.");
        nextBytes += asset.size || 0;
        if (nextBytes > 180 * 1024 * 1024) throw new Error("Total ownership documents size cannot exceed 180 MB per property.");
        accepted.push(asset);
      }
      setDocuments((current) => [...current, ...accepted]);
      return;
    }
    const currentTotal = (form.media?.photos?.length || 0) + photos.length;
    const accepted: DocumentPicker.DocumentPickerAsset[] = [];
    for (const asset of result.assets) {
      const mime = (asset.mimeType || "").toLowerCase();
      const name = (asset.name || "").toLowerCase();
      const validType = ["image/jpeg", "image/jpg", "image/png", "image/webp"].includes(mime) || /\.(jpe?g|png|webp)$/i.test(name);
      if (!validType) throw new Error(`"${asset.name}" is not supported. Property photos must be JPG/JPEG, PNG, or WebP.`);
      if ((asset.size || 0) > 25 * 1024 * 1024) throw new Error(`"${asset.name}" exceeds the 25 MB per-photo size limit.`);
      if (currentTotal + accepted.length >= 10) throw new Error("You can upload up to 10 property photos per listing.");
      accepted.push(asset);
    }
    setPhotos((current) => [...current, ...accepted]);
  };

  const addSamplePhoto = () => {
    setForm((f: any) => ({
      ...f,
      media: {
        ...f.media,
        photos: [...(f.media?.photos || []), SAMPLE_PROPERTY_PHOTO],
      },
    }));
  };

  const removePhoto = (index: number, isLocal: boolean) => {
    if (isLocal) {
      setPhotos((current) => current.filter((_, i) => i !== index));
    } else {
      setForm((f: any) => ({
        ...f,
        media: {
          ...f.media,
          photos: f.media.photos.filter((_: any, i: number) => i !== index),
        },
      }));
    }
  };

  const removeDocument = (index: number) => {
    setDocuments((current) => current.filter((_, i) => i !== index));
  };

  const uploadKeys = useRef(new Map<string, string>());
  const uploadKey = (uri: string) => {
    if (!uploadKeys.current.has(uri)) uploadKeys.current.set(uri, randomUUID());
    return uploadKeys.current.get(uri)!;
  };

  const handleBack = () => {
    action.clearError();
    if (step > 1) {
      setStep(step - 1);
    } else if (router.canGoBack()) {
      router.back();
    } else {
      router.push("/home");
    }
  };

  const validateStep = (targetStep: number): string => {
    if (targetStep === 1) {
      if (!["land", "flat", "house", "shop", "office"].includes(form.type)) {
        return "Please select a property category before continuing.";
      }
      const title = form.title?.trim() || "";
      if (!title) return "Please enter a mandatory Listing Title before continuing.";
      if (title.length > 500) return "Listing Title must be 500 characters or fewer.";
      if (form.description && form.description.length > 10000) return "Description must be 10,000 characters or fewer.";
    }
    if (targetStep === 2) {
      const pin = form.pincode?.trim() || "";
      if (!/^[1-9]\d{5}$/.test(pin)) return "Please enter a valid 6-digit Indian Pincode before continuing.";
      if (!form.district?.trim()) return "Please enter City / District before continuing.";
      if (!form.state?.trim()) return "Please enter State before continuing.";
      const lat = Number(form.lat);
      const lng = Number(form.lng);
      if (!String(form.lat ?? "").trim() || !String(form.lng ?? "").trim() || !Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) {
        return "Please set valid Latitude (-90 to 90) and Longitude (-180 to 180) coordinates.";
      }
      if (points.length > 0 && points.length < 3) return "Complete the map boundary with at least 3 corner points, or clear it.";
      if (points.length > 500) return "Map boundary cannot exceed 500 points.";
      if (form.boundary && form.boundary.length > 2000) return "Boundary description must be 2,000 characters or fewer.";
      if (String(form.roadWidth ?? "").trim() && (!Number.isFinite(Number(form.roadWidth)) || Number(form.roadWidth) < 0)) {
        return "Road width must be 0 or a positive number in feet.";
      }
    }
    if (targetStep === 3) {
      const price = Number(form.price);
      const totalArea = Number(form.totalArea);
      const effectiveSellable = String(form.sellableArea ?? "").trim() ? Number(form.sellableArea) : totalArea;
      if (!Number.isFinite(price) || price <= 0) return "Please enter a valid Expected Price greater than ₹0.";
      if (!Number.isFinite(totalArea) || totalArea <= 0) return "Please enter a valid Total Area greater than 0 sq ft.";
      if (!Number.isFinite(effectiveSellable) || effectiveSellable <= 0) return "Sellable Area must be greater than 0 sq ft.";
      if (effectiveSellable > totalArea) return "Sellable Area cannot exceed Total Area.";
    }
    if (targetStep === 4) {
      const totalPhotos = photos.length + (form.media?.photos?.length || 0);
      if (totalPhotos < 1) return "Please upload at least 1 property photo (JPG/JPEG, PNG, or WebP, max 25 MB) before continuing.";
      if (totalPhotos > 10) return "You can attach at most 10 property photos.";
    }
    return "";
  };

  const goToNextStep = () => {
    const err = validateStep(step);
    if (err) {
      void action.run(async () => {
        throw new Error(err);
      });
      return;
    }
    if (step === 3 && !String(form.sellableArea ?? "").trim()) {
      setForm((f: any) => ({ ...f, sellableArea: f.totalArea }));
    }
    action.clearError();
    setStep(step + 1);
  };

  const submit = () =>
    action.run(async () => {
      for (const sNum of [1, 2, 3, 4]) {
        const err = validateStep(sNum);
        if (err) throw new Error(err);
      }
      if (!consent)
        throw new Error("Please accept MalikSe's Terms & Conditions and declaration before submitting.");

      const isMalikSeAccount = user?.role === "malikse";
      if (!isMalikSeAccount && !approved(user)) {
        throw new Error(
          user?.kycStatus === "pending"
            ? "Your KYC is awaiting verifier review. You can submit properties once approved."
            : "Complete KYC verification before submitting a property."
        );
      }
      if (!isMalikSeAccount && !user?.termsAcceptedAt) {
        await userService.acceptTerms();
      }

      const payload = {
        termsAccepted: true,
        title: form.title.trim(),
        description: form.description ? form.description.trim() : undefined,
        type: form.type,
        location: {
          state: form.state?.trim() || "Bihar",
          district: form.district?.trim() || "Patna",
          block: form.block ? form.block.trim() : undefined,
          pincode: form.pincode ? form.pincode.trim() : undefined,
          lat: Number(form.lat || 25.5941),
          lng: Number(form.lng || 85.1376),
        },
        price: Number(form.price),
        totalArea: Number(form.totalArea),
        sellableArea: Number(form.sellableArea || form.totalArea),
        boundary: form.boundary ? form.boundary.trim() : undefined,
        roadWidth: form.roadWidth ? Number(form.roadWidth) : undefined,
        parcelPoints: points.length ? points : undefined,
        requestedAdvisorId: form.requestedAdvisorId ? form.requestedAdvisorId.trim() : undefined,
        requestedAdvisorCode: form.requestedAdvisorId ? form.requestedAdvisorId.trim() : undefined,
        negotiable: Boolean(form.negotiable),
        disclosures: {
          hasLoan: Boolean(form.hasLoan),
          hasDispute: Boolean(form.hasDispute),
          possessionStatus: form.possessionStatus || "Immediate",
        },
        media: form.media || { photos: [], videos: [] },
      };

      let id = draftId;
      if (id) {
        await api.patch(`/properties/${id}`, payload);
      } else {
        const createRes = await api.post("/properties", payload);
        id = createRes.data._id;
        setDraftId(id);
      }

      for (const asset of photos) {
        const prepared = await prepareUpload(asset, false);
        try {
          const body = new FormData();
          body.append("uploadId", uploadKey(asset.uri));
          if (Platform.OS === "web") {
            body.append("file", prepared.file, prepared.name);
          } else {
            body.append("file", prepared.file as any);
          }
          const result = await api.post(`/properties/${id}/photos`, body, {
            headers: { "Content-Type": "multipart/form-data" },
            timeout: 120000,
          });
          setForm((f: any) => ({
            ...f,
            media: { ...f.media, photos: [...(f.media?.photos || []), result.data.url] },
          }));
          setPhotos((current) => current.filter((a) => a.uri !== asset.uri));
        } finally {
          prepared.cleanup?.();
        }
      }

      for (const asset of documents) {
        const prepared = await prepareUpload(asset, true);
        try {
          const body = new FormData();
          const docUploadId = uploadKey(`doc:${asset.uri}`);
          body.append("uploadId", docUploadId);
          body.append("propertyId", id);
          body.append("type", "Registry");
          if (Platform.OS === "web") {
            body.append("file", prepared.file, prepared.name);
          } else {
            body.append("file", prepared.file as any);
          }
          await api.post(
            `/documents?propertyId=${encodeURIComponent(id)}&uploadId=${encodeURIComponent(docUploadId)}`,
            body,
            {
              headers: { "Content-Type": "multipart/form-data" },
              timeout: 120000,
            }
          );
          setDocuments((current) => current.filter((a) => a.uri !== asset.uri));
        } finally {
          prepared.cleanup?.();
        }
      }

      const submitRes = await api.post(`/properties/${id}/submit`, { consent: true });
      const publishedDirectly = Boolean(submitRes.data?.directPublished) || user?.role === "agent" || user?.role === "malikse";
      setDirectPublished(publishedDirectly);
      if (user?.id) {
        void useUserListingsStore.getState().checkUserListings(user.id, user.role, true);
      }
      uploadKeys.current.clear();
      setDone(true);
    });

  const isDirectPublisher = user?.role === "agent" || user?.role === "malikse";
  const katthaApprox = form.totalArea && Number(form.totalArea) > 0
    ? (Number(form.totalArea) / 1361.25).toFixed(2)
    : null;

  if (user && !["user", "agent", "malikse"].includes(user.role)) {
    const roleLabel =
      user.role === "admin"
        ? "Admin"
        : user.role === "verifier"
          ? "Verifier"
          : user.role === "advisor"
            ? "Advisor"
            : "Staff";
    const staffDashboardRoute = dashboardRoutes[user.role] || "/dashboard";

    return (
      <MarketplaceShell back={false}>
        <section className="saved-page" aria-labelledby="post-staff-title">
          <header className="saved-page-header">
            <h1 id="post-staff-title" style={{ fontFamily: fontDisplay }}>
              Post property
            </h1>
            <p>List a plot, home, or commercial space directly for buyers across Bihar.</p>
          </header>

          <div className="saved-page-intro">
            <div className="saved-page-intro-copy">
              <span className="saved-page-illustration" aria-hidden="true">
                <span className="saved-page-illustration-sheet">
                  <MaterialIcons name="home-work" size={26} color="#14263E" />
                </span>
                <span className="saved-page-illustration-heart">
                  <MaterialIcons name="verified-user" size={14} color="#14263E" />
                </span>
              </span>
              <h2 style={{ fontFamily: fontDisplay }}>Posting is for buyer &amp; seller accounts</h2>
              <p>
                You are signed in with a {roleLabel.toLowerCase()} account. Staff accounts review submissions and verify KYC rather than publishing listings.
              </p>
              <div className="saved-page-actions">
                <Link to={staffDashboardRoute}>
                  Go to {roleLabel.toLowerCase()} dashboard <span aria-hidden="true">→</span>
                </Link>
                <Link to="/profile" className="saved-page-secondary">
                  Switch account
                </Link>
              </div>
            </div>
          </div>
        </section>
      </MarketplaceShell>
    );
  }

  const heroEyebrow = !user
    ? "Direct owner listing"
    : done
      ? directPublished
        ? "Published live"
        : "Submission complete"
      : isDirectPublisher
        ? `Step ${step} of 5 · ${user?.role === "malikse" ? "Official MalikSe listing" : "Agent direct publish"}`
        : `Step ${step} of 5 · Owner submission`;

  const heroHeading = !user
    ? "List your property on MalikSe"
    : done
      ? directPublished
        ? "Property published live"
        : "Property submitted for review"
      : "Post your property in Bihar";

  const heroSubtitle = !user
    ? "List your property across Bihar with photos, location details and optional supporting documents."
    : done
      ? directPublished
        ? "Your listing is now live on MalikSe and visible to buyers across web and mobile."
        : "Your listing has been placed in the verification queue for Advisor and Verifier review."
      : isDirectPublisher
        ? user?.role === "malikse"
          ? "Official MalikSe team listings publish directly without verification review."
          : "Agent listings publish directly and are not verified by MalikSe."
        : "Private & confidential until verified by your assigned Advisor and Verifier.";

  return (
    <MarketplaceShell back={false} fullBleed>
      <div className="post-page">
        <header className="post-hero" aria-labelledby="post-page-title">
          <div className="post-wrap">
            <div className="post-hero-top">
              {user && ["user", "agent", "malikse"].includes(user.role) && !done ? (
                <button type="button" className="post-hero-back" onClick={handleBack}>
                  <MaterialIcons name="arrow-back" size={16} color="#FFFFFF" />
                  {step > 1 ? `Back to Step ${step - 1}` : "Back to Home"}
                </button>
              ) : (
                <span className="post-hero-pill">
                  <MaterialIcons name="verified-user" size={14} color="#FCC61C" />
                  Platform-Reviewed Portal
                </span>
              )}
              <span className="post-hero-pill">
                <MaterialIcons name="handshake" size={14} color="#FCC61C" />
                Owner listing
              </span>
            </div>

            <span className="post-eyebrow">{heroEyebrow}</span>
            <h1 id="post-page-title">{heroHeading}</h1>
            <p>{heroSubtitle}</p>
          </div>
        </header>

        <div className="post-wrap post-stage">
          {!user ? (
            <>
              <section className="post-card post-center-card" aria-label="Sign in to post property">
                <div className="post-icon-tile is-lg" aria-hidden="true">
                  <MaterialIcons name="add-business" size={28} color="#14263E" />
                </div>
                <h2>Ready to list a verified property?</h2>
                <p className="post-lead">
                  Sign in or create a free owner account to upload property photos, pin plot boundaries on the satellite map, and work directly with an assigned MalikSe team.
                </p>
                <div className="post-chip-row">
                  <span className="post-chip">
                    <MaterialIcons name="verified" size={15} color="#14263E" />
                    Document Screening
                  </span>
                  <span className="post-chip is-ok">
                    <MaterialIcons name="check-circle" size={15} color="#0B8A3E" />
                    Owner listing
                  </span>
                  <span className="post-chip is-sun">
                    <MaterialIcons name="place" size={15} color="#8A6500" />
                    Map Pinned
                  </span>
                </div>
                <div className="post-actions">
                  <button
                    type="button"
                    className="post-btn-sun"
                    onClick={() =>
                      router.push({
                        pathname: "/login",
                        params: { returnTo: "/post" },
                      } as any)
                    }
                  >
                    <MaterialIcons name="login" size={18} color="#14263E" />
                    Sign In to Post Property
                  </button>
                  <button
                    type="button"
                    className="post-btn-outline"
                    onClick={() =>
                      router.push({
                        pathname: "/register",
                        params: { returnTo: "/post" },
                      } as any)
                    }
                  >
                    <MaterialIcons name="person-add" size={18} color="#14263E" />
                    Create Free Account
                  </button>
                </div>
              </section>

              <div className="post-trust-grid">
                <div className="post-trust-card">
                  <div className="post-icon-tile" aria-hidden="true">
                    <MaterialIcons name="gavel" size={22} color="#14263E" />
                  </div>
                  <div>
                    <strong>Submitted Document Review</strong>
                    <small>Owner-submitted Jamabandi, Khatiyan &amp; LPC check</small>
                  </div>
                </div>
                <div className="post-trust-card">
                  <div className="post-icon-tile" aria-hidden="true">
                    <MaterialIcons name="place" size={22} color="#14263E" />
                  </div>
                  <div>
                    <strong>Map Boundary Pinning</strong>
                    <small>Owner-pinned map coordinates &amp; corner boundaries</small>
                  </div>
                </div>
                <div className="post-trust-card">
                  <div className="post-icon-tile" aria-hidden="true">
                    <MaterialIcons name="support-agent" size={22} color="#14263E" />
                  </div>
                  <div>
                    <strong>Assigned Property Team</strong>
                    <small>Dedicated Advisor and Verifier to assist offers &amp; closure</small>
                  </div>
                </div>
              </div>
            </>
          ) : done ? (
            <section className="post-card post-center-card" aria-label={directPublished ? "Property published live" : "Property submitted"}>
              <div className="post-icon-tile is-lg is-ok" aria-hidden="true">
                <MaterialIcons name="check-circle" size={32} color="#0B8A3E" />
              </div>
              <h2>{directPublished ? "Property Published Live" : "Property Submitted Successfully"}</h2>
              <p className="post-lead">
                {directPublished
                  ? "Your listing is now published and visible to buyers across MalikSe. Buyer inquiries and offers are coordinated by an assigned Advisor."
                  : "Your listing has been submitted and placed in review. Your assigned Advisor or Verifier will review submitted documents and coordinate location checks."}
              </p>
              <div className="post-actions">
                <button
                  type="button"
                  className="post-btn-sun"
                  onClick={() => router.replace("/my-properties")}
                >
                  <MaterialIcons name="list-alt" size={18} color="#14263E" />
                  View My Listings
                </button>
                <button
                  type="button"
                  className="post-btn-outline"
                  onClick={() => {
                    setDone(false);
                    setDirectPublished(false);
                    setStep(1);
                    setForm(defaultPostForm);
                    setPoints([]);
                    setPhotos([]);
                    setDocuments([]);
                    setConsent(false);
                    setDraftId("");
                  }}
                >
                  <MaterialIcons name="add" size={18} color="#14263E" />
                  Post Another Property
                </button>
              </div>
            </section>
          ) : (
            <View style={postStyles.pageContainer}>

          {/* Premium Stepper Wizard */}
          <View style={[postStyles.stepperContainer, !isDesktop && { flexWrap: "wrap", gap: 10, paddingHorizontal: 14, paddingVertical: 12 }]}>
            {postSteps.map((st, idx) => {
              const isActive = step === st.num;
              const isCompleted = step > st.num;
              return (
                <React.Fragment key={st.num}>
                  <TouchableOpacity
                    onPress={() => {
                      if (st.num < step) setStep(st.num);
                    }}
                    disabled={st.num > step}
                    style={postStyles.stepItem}
                    activeOpacity={st.num < step ? 0.7 : 1}
                  >
                    <View
                      style={[
                        postStyles.stepCircle,
                        isActive && postStyles.stepCircleActive,
                        isCompleted && postStyles.stepCircleCompleted,
                      ]}
                    >
                      {isCompleted ? (
                        <MaterialIcons name="check" size={16} color="#FFFFFF" />
                      ) : (
                        <Text
                          style={[
                            postStyles.stepCircleText,
                            isActive && postStyles.stepCircleTextActive,
                          ]}
                        >
                          {st.num}
                        </Text>
                      )}
                    </View>
                    {isDesktop && (
                      <View style={postStyles.stepTextCol}>
                        <Text
                          style={[
                            postStyles.stepLabel,
                            isActive && postStyles.stepLabelActive,
                            isCompleted && postStyles.stepLabelCompleted,
                          ]}
                          numberOfLines={1}
                        >
                          {st.label}
                        </Text>
                        <Text style={postStyles.stepSubLabel}>
                          {isCompleted ? "Completed" : isActive ? "Active" : `Step ${st.num}`}
                        </Text>
                      </View>
                    )}
                  </TouchableOpacity>
                  {idx < postSteps.length - 1 && (
                    <View
                      style={[
                        postStyles.stepConnectorLine,
                        isCompleted && postStyles.stepConnectorLineCompleted,
                      ]}
                    />
                  )}
                </React.Fragment>
              );
            })}
          </View>

          <ErrorBox text={action.error} />

          {/* Main Card Container */}
          <View style={postStyles.cardContainer}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#F8FAFC", borderWidth: 1, borderColor: "#E2E8F0", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 14 }}>
              <MaterialIcons name="info-outline" size={16} color="#0A45B5" />
              <Text style={{ fontSize: 12.5, color: "#334155", flex: 1 }}>
                Fields marked with <Text style={{ color: "#EF4444", fontWeight: "800" }}>*</Text> are mandatory. Complete all required fields on each step to proceed.
              </Text>
            </View>
            {/* STEP 1: Property Type & Title */}
            {step === 1 && (
              <View style={{ gap: 20 }}>
                <View style={{ gap: 4 }}>
                  <Text style={postStyles.cardHeaderTitle}>Property basics</Text>
                  <Text style={postStyles.cardHeaderSubtitle}>
                    Choose a property type, then add a title and optional description.
                  </Text>
                </View>

                <View style={{ gap: 8 }}>
                  <Text style={postStyles.inputLabel}>
                    Property type <Text style={{ color: "#EF4444" }}>*</Text>
                  </Text>
                  <View style={postStyles.categoryGrid}>
                    {postCategories.map((cat) => {
                      const isSelected = form.type === cat.id;
                      return (
                        <TouchableOpacity
                          key={cat.id}
                          accessibilityRole="button"
                          accessibilityState={{ selected: isSelected }}
                          accessibilityLabel={cat.title}
                          accessibilityHint={cat.sub}
                          style={[
                            postStyles.categoryCard,
                            isSelected && postStyles.categoryCardSelected,
                          ]}
                          onPress={() => set("type")(cat.id)}
                          activeOpacity={0.85}
                        >
                          {isSelected && (
                            <View style={postStyles.categoryCheckBadge}>
                              <MaterialIcons name="check" size={12} color="#14263E" />
                            </View>
                          )}
                          <View
                            style={[
                              postStyles.categoryIconBox,
                              isSelected && postStyles.categoryIconBoxSelected,
                            ]}
                          >
                            <MaterialIcons
                              name={cat.icon as any}
                              size={24}
                              color={isSelected ? "#14263E" : "#8A6500"}
                            />
                          </View>
                          <View style={postStyles.categoryTextWrapper}>
                            <Text
                              style={[
                                postStyles.categoryCardTitle,
                                isSelected && postStyles.categoryCardTitleSelected,
                              ]}
                              numberOfLines={1}
                            >
                              {cat.title}
                            </Text>
                            <Text
                              style={[
                                postStyles.categoryCardSub,
                                isSelected && postStyles.categoryCardSubSelected,
                              ]}
                              numberOfLines={1}
                            >
                              {cat.sub}
                            </Text>
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                </View>

                <View style={{ gap: 18 }}>
                  <View style={{ gap: 6 }}>
                    <Text style={postStyles.inputLabel}>
                      Listing title <Text style={{ color: "#EF4444" }}>*</Text>
                    </Text>
                    <TextInput
                      style={postStyles.customInput}
                      placeholder={`e.g. ${(postCategories.find((category) => category.id === form.type) ?? postCategories[0]).titleExample}`}
                      placeholderTextColor="#64748B"
                      accessibilityLabel="Listing title (required)"
                      value={form.title}
                      onChangeText={set("title")}
                    />
                    <Text style={postStyles.inputHelperText}>
                      Required (max 500 characters). Include the property type, size, and area.
                    </Text>
                  </View>

                  <View style={{ gap: 6 }}>
                    <Text style={postStyles.inputLabel}>Description (optional)</Text>
                    <TextInput
                      style={[postStyles.customInput, { minHeight: 110, textAlignVertical: "top" }]}
                      placeholder="What should buyers know about this property?"
                      placeholderTextColor="#64748B"
                      accessibilityLabel="Description (optional)"
                      value={form.description}
                      onChangeText={set("description")}
                      multiline
                    />
                    <Text style={postStyles.inputHelperText}>
                      Optional (max 10,000 characters). Add details such as road access, water, electricity, or nearby landmarks.
                    </Text>
                  </View>
                </View>
              </View>
            )}

            {/* STEP 2: Location & GPS Demarcation */}
            {step === 2 && (
              <View style={{ gap: 20 }}>
                <View style={{ gap: 4 }}>
                  <Text style={postStyles.cardHeaderTitle}>Where is your property located?</Text>
                  <Text style={postStyles.cardHeaderSubtitle}>
                    Enter your 6-digit Indian Pincode to auto-fill City and State, then confirm map coordinates for the property.
                  </Text>
                </View>

                {/* Address inputs */}
                <View style={postStyles.formRowTwoCol}>
                  {/* Pincode with Auto-fill */}
                  <View style={{ flex: isDesktop ? 1 : undefined, width: isDesktop ? undefined : "100%", minWidth: isDesktop ? 260 : 0, gap: 6 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                      <Text style={postStyles.inputLabel}>
                        Pincode <Text style={{ color: "#EF4444" }}>*</Text>
                      </Text>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                        <MaterialIcons name="bolt" size={14} color="#8A6500" />
                        <Text style={{ fontSize: 11, fontWeight: "700", color: "#8A6500" }}>
                          Auto-fills City & State
                        </Text>
                      </View>
                    </View>
                    <View style={postStyles.pincodeInputWrapper}>
                      <TextInput
                        style={[postStyles.customInput, postStyles.pincodeInput]}
                        placeholder="e.g. 800001 or 110001"
                        placeholderTextColor="#94A3B8"
                        value={form.pincode}
                        onChangeText={handlePincodeChange}
                        keyboardType="numeric"
                        maxLength={6}
                      />
                      <View style={postStyles.pincodeIconBadge}>
                        {pincodeLoading ? (
                          <ActivityIndicator size="small" color="#14263E" />
                        ) : pincodeStatus && !pincodeStatus.isError ? (
                          <MaterialIcons name="check-circle" size={20} color="#10B981" />
                        ) : pincodeStatus && pincodeStatus.isError ? (
                          <MaterialIcons name="info-outline" size={20} color="#F59E0B" />
                        ) : (
                          <MaterialIcons name="pin-drop" size={20} color="#94A3B8" />
                        )}
                      </View>
                    </View>
                    <Text
                      style={[
                        postStyles.pincodeHelperText,
                        {
                          color: pincodeLoading
                            ? "#14263E"
                            : pincodeStatus
                              ? pincodeStatus.isError
                                ? "#D97706"
                                : "#059669"
                              : "#64748B",
                          fontWeight: pincodeStatus && !pincodeStatus.isError ? "600" : "400",
                        },
                      ]}
                    >
                      {pincodeLoading
                        ? "Checking Indian Postal Database..."
                        : pincodeStatus
                          ? pincodeStatus.message
                          : "Enter 6-digit Indian PIN code to auto-detect City and State."}
                    </Text>
                  </View>

                  {/* City / District */}
                  <View style={{ flex: isDesktop ? 1 : undefined, width: isDesktop ? undefined : "100%", minWidth: isDesktop ? 260 : 0, gap: 6 }}>
                    <Text style={postStyles.inputLabel}>
                      City / District <Text style={{ color: "#EF4444" }}>*</Text>
                    </Text>
                    <TextInput
                      style={postStyles.customInput}
                      placeholder="Auto-filled from Pincode"
                      placeholderTextColor="#94A3B8"
                      value={form.district}
                      onChangeText={set("district")}
                    />
                    <Text style={{ fontSize: 11, color: "#64748B" }}>
                      Populated automatically or editable manually
                    </Text>
                  </View>
                </View>

                <View style={postStyles.formRowTwoCol}>
                  {/* State */}
                  <View style={{ flex: isDesktop ? 1 : undefined, width: isDesktop ? undefined : "100%", minWidth: isDesktop ? 260 : 0, gap: 6 }}>
                    <Text style={postStyles.inputLabel}>
                      State <Text style={{ color: "#EF4444" }}>*</Text>
                    </Text>
                    <TextInput
                      style={postStyles.customInput}
                      placeholder="Auto-filled from Pincode"
                      placeholderTextColor="#94A3B8"
                      value={form.state}
                      onChangeText={set("state")}
                    />
                  </View>

                  {/* Locality / Block */}
                  <View style={{ flex: isDesktop ? 1 : undefined, width: isDesktop ? undefined : "100%", minWidth: isDesktop ? 260 : 0, gap: 6 }}>
                    <Text style={postStyles.inputLabel}>Locality / Area / Block (Optional)</Text>
                    <TextInput
                      style={postStyles.customInput}
                      placeholder="e.g. Saguna More, Bailey Road"
                      placeholderTextColor="#94A3B8"
                      value={form.block}
                      onChangeText={set("block")}
                    />
                  </View>
                </View>

                {/* Coordinates & GPS fetch */}
                <View style={postStyles.gpsBox}>
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
                    <View style={{ gap: 2 }}>
                      <Text style={{ fontWeight: "700", color: "#14263E", fontSize: 15 }}>
                        GPS Location Coordinates <Text style={{ color: "#EF4444" }}>*</Text>
                      </Text>
                      <Text style={{ fontSize: 13, color: "#64748B" }}>
                        Mandatory (Latitude -90 to 90, Longitude -180 to 180) for on-ground inspection.
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={postStyles.useGpsBtn}
                      onPress={() =>
                        action.run(async () => {
                          const permission = await Location.requestForegroundPermissionsAsync();
                          if (permission.status !== "granted") {
                            throw new Error("Location permission denied. Enter coordinates manually.");
                          }
                          const location = await Location.getCurrentPositionAsync({
                            accuracy: Location.Accuracy.High,
                          });
                          set("lat")(String(location.coords.latitude));
                          set("lng")(String(location.coords.longitude));
                        })
                      }
                      activeOpacity={0.8}
                    >
                      <MaterialIcons name="my-location" size={16} color="#14263E" />
                      <Text style={postStyles.useGpsBtnText}>Use Current Location</Text>
                    </TouchableOpacity>
                  </View>

                  <View style={postStyles.formRowTwoCol}>
                    <View style={{ flex: 1, gap: 6 }}>
                      <Text style={postStyles.inputLabel}>Latitude *</Text>
                      <TextInput
                        style={postStyles.customInput}
                        value={form.lat}
                        onChangeText={set("lat")}
                        keyboardType="decimal-pad"
                      />
                    </View>
                    <View style={{ flex: 1, gap: 6 }}>
                      <Text style={postStyles.inputLabel}>Longitude *</Text>
                      <TextInput
                        style={postStyles.customInput}
                        value={form.lng}
                        onChangeText={set("lng")}
                        keyboardType="decimal-pad"
                      />
                    </View>
                  </View>
                </View>

                {/* Satellite Demarcation Map */}
                <View style={{ gap: 10, marginTop: 8 }}>
                  <Text style={postStyles.cardHeaderTitle}>Demarcate Property Boundary (Optional)</Text>
                  <Text style={postStyles.cardHeaderSubtitle}>
                    Draw the boundary outline on the satellite map. Tap points around the plot corners to mark the perimeter.
                  </Text>
                  <View style={postStyles.mapContainer}>
                    <MapParcelPicker
                      initialPoints={points}
                      onParcelChange={onParcelChange}
                      areaSqFt={form.totalArea || "2,400"}
                    />
                  </View>

                  <View style={postStyles.formRowTwoCol}>
                    <View style={{ flex: 2, gap: 6 }}>
                      <Text style={postStyles.inputLabel}>Boundary Description (Optional · max 2,000 chars)</Text>
                      <TextInput
                        style={postStyles.customInput}
                        placeholder="e.g. North: 30ft Road, South: Plot 42, East: Boundary wall, West: Green belt"
                        placeholderTextColor="#94A3B8"
                        value={form.boundary}
                        onChangeText={set("boundary")}
                      />
                    </View>
                    <View style={{ flex: 1, gap: 6 }}>
                      <Text style={postStyles.inputLabel}>Road Width (ft · Optional)</Text>
                      <TextInput
                        style={postStyles.customInput}
                        placeholder="e.g. 30"
                        placeholderTextColor="#94A3B8"
                        value={form.roadWidth}
                        onChangeText={set("roadWidth")}
                        keyboardType="numeric"
                      />
                    </View>
                  </View>
                </View>
              </View>
            )}

            {/* STEP 3: Price, Area & Disclosures */}
            {step === 3 && (
              <View style={{ gap: 22 }}>
                <View style={{ gap: 4 }}>
                  <Text style={postStyles.cardHeaderTitle}>Expected Price & Plot Dimensions</Text>
                  <Text style={postStyles.cardHeaderSubtitle}>
                    Set fair pricing and area metrics. Enter your asking price and measurements.
                  </Text>
                </View>

                {/* Price input with live badge */}
                <View style={{ gap: 8 }}>
                  <Text style={postStyles.inputLabel}>
                    Expected Price (₹) <Text style={{ color: "#EF4444" }}>*</Text>
                  </Text>
                  <View style={postStyles.priceInputWrapper}>
                    <Text style={postStyles.currencySymbol}>₹</Text>
                    <TextInput
                      style={postStyles.priceInput}
                      placeholder="e.g. 45,00,000"
                      placeholderTextColor="#94A3B8"
                      value={formatIndianCurrencyInput(form.price)}
                      onChangeText={(v: string) => set("price")(stripIndianDigits(v))}
                      keyboardType="numeric"
                    />
                  </View>
                  {Number(form.price) > 0 && (
                    <View style={postStyles.formattedPricePill}>
                      <MaterialIcons name="payments" size={16} color="#8A6500" />
                      <Text style={postStyles.formattedPriceText}>
                        Asking Price: {money(Number(form.price))}
                      </Text>
                    </View>
                  )}
                </View>

                {/* Area fields */}
                <View style={postStyles.formRowTwoCol}>
                  <View style={{ flex: 1, gap: 6 }}>
                    <Text style={postStyles.inputLabel}>
                      Total Area (sq ft) <Text style={{ color: "#EF4444" }}>*</Text>
                    </Text>
                    <TextInput
                      style={postStyles.customInput}
                      placeholder="e.g. 1800"
                      placeholderTextColor="#94A3B8"
                      value={form.totalArea}
                      onChangeText={(v: string) => {
                        setForm((f: any) => ({
                          ...f,
                          totalArea: v,
                          sellableArea: (!f.sellableArea || f.sellableArea === f.totalArea) ? v : f.sellableArea,
                        }));
                      }}
                      keyboardType="numeric"
                    />
                  </View>
                  <View style={{ flex: 1, gap: 6 }}>
                    <Text style={postStyles.inputLabel}>
                      Sellable Area (sq ft) <Text style={{ color: "#EF4444" }}>*</Text>
                    </Text>
                    <TextInput
                      style={postStyles.customInput}
                      placeholder="e.g. 1800"
                      placeholderTextColor="#94A3B8"
                      value={form.sellableArea}
                      onChangeText={set("sellableArea")}
                      keyboardType="numeric"
                    />
                    <Text style={{ fontSize: 11, color: "#64748B" }}>
                      Required (&gt; 0 sq ft, must not exceed Total Area)
                    </Text>
                  </View>
                </View>

                {katthaApprox && (
                  <View style={postStyles.katthaCalcBadge}>
                    <MaterialIcons name="square-foot" size={16} color="#059669" />
                    <Text style={postStyles.katthaCalcText}>
                      Area Estimate: {form.totalArea} sq ft ≈ {katthaApprox} Kattha (Bihar Standard: ~1,361 sq ft / Kattha)
                    </Text>
                  </View>
                )}

                {/* Checkbox Disclosures */}
                <View style={{ gap: 12, marginTop: 4 }}>
                  {[
                    ["negotiable", "Price is negotiable"],
                    ["hasLoan", "Property has an existing bank loan / lien"],
                    ["hasDispute", "Property has an ongoing legal dispute"],
                  ].map(([key, labelText]) => (
                    <TouchableOpacity
                      key={key}
                      style={postStyles.checkboxRow}
                      onPress={() => set(key)(!form[key])}
                      activeOpacity={0.8}
                    >
                      <MaterialIcons
                        name={form[key] ? "check-box" : "check-box-outline-blank"}
                        size={22}
                        color={form[key] ? "#14263E" : "#94A3B8"}
                      />
                      <Text style={postStyles.checkboxLabel}>{labelText}</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                {/* Possession Status pills */}
                <View style={{ gap: 8, marginTop: 4 }}>
                  <Text style={postStyles.inputLabel}>Possession Status</Text>
                  <View style={postStyles.possessionChipsRow}>
                    {["Immediate", "Within 3 Months", "Under Construction", "With Owner"].map((pos) => {
                      const isSelected = form.possessionStatus === pos;
                      return (
                        <TouchableOpacity
                          key={pos}
                          style={[
                            postStyles.possessionChip,
                            isSelected && postStyles.possessionChipSelected,
                          ]}
                          onPress={() => set("possessionStatus")(pos)}
                          activeOpacity={0.8}
                        >
                          <Text
                            style={[
                              postStyles.possessionChipText,
                              isSelected && postStyles.possessionChipTextSelected,
                            ]}
                          >
                            {pos}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              </View>
            )}

            {/* STEP 4: Photos & Documents */}
            {step === 4 && (() => {
              const savedPhotos: string[] = form.media?.photos || [];
              const totalPhotoCount = savedPhotos.length + photos.length;
              const photosFull = totalPhotoCount >= 10;
              const docsFull = documents.length >= 20;
              const formatFileSize = (bytes?: number) => {
                if (!bytes || !Number.isFinite(bytes)) return "";
                if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
                return `${Math.max(1, Math.round(bytes / 1024))} KB`;
              };
              const combinedPhotos = [
                ...savedPhotos.map((uri, idx) => ({ key: `saved-${uri}-${idx}`, uri, isPending: false, localIndex: idx })),
                ...photos.map((p, idx) => ({ key: `new-${p.uri}-${idx}`, uri: p.uri, isPending: true, localIndex: idx })),
              ];
              return (
                <View style={{ gap: 20 }}>
                  {/* Card 1: Property Photos (Mandatory) */}
                  <View style={postStyles.step4Card}>
                    <View style={postStyles.step4HeaderRow}>
                      <View style={postStyles.step4TitleGroup}>
                        <View style={postStyles.step4IconTile}>
                          <MaterialIcons name="photo-library" size={22} color="#14263E" />
                        </View>
                        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            <Text style={postStyles.step4CardTitle}>
                              Property Photos <Text style={{ color: "#C0392B" }}>*</Text>
                            </Text>
                            <View style={postStyles.step4RequiredTag}>
                              <Text style={postStyles.step4RequiredTagText}>Required</Text>
                            </View>
                          </View>
                          <Text style={postStyles.cardHeaderSubtitle}>
                            Upload at least 1 clear photo to continue. Your first photo is used as the cover image.
                          </Text>
                        </View>
                      </View>
                      <View
                        style={[
                          postStyles.step4CountPill,
                          totalPhotoCount > 0 && postStyles.step4CountPillDone,
                        ]}
                      >
                        <MaterialIcons
                          name={totalPhotoCount > 0 ? "check-circle" : "schedule"}
                          size={14}
                          color={totalPhotoCount > 0 ? "#1C7C4D" : "#8A5D00"}
                        />
                        <Text
                          style={[
                            postStyles.step4CountPillText,
                            totalPhotoCount > 0 && postStyles.step4CountPillTextDone,
                          ]}
                        >
                          {totalPhotoCount} / 10 photos
                        </Text>
                      </View>
                    </View>

                    {/* Warm Requirements Strip */}
                    <View style={postStyles.step4RulesStrip}>
                      {[
                        ["image", "JPG, PNG or WebP"],
                        ["data-usage", "Max 25 MB per photo"],
                        ["collections", "1 to 10 photos"],
                      ].map(([iconName, ruleLabel]) => (
                        <View key={ruleLabel} style={postStyles.step4RuleChip}>
                          <MaterialIcons name={iconName as any} size={14} color="#8A5D00" />
                          <Text style={postStyles.step4RuleText}>{ruleLabel}</Text>
                        </View>
                      ))}
                    </View>

                    {/* Upload Dropzone & Actions */}
                    <View style={postStyles.step4Dropzone}>
                      <View style={{ flex: 1, minWidth: 200, gap: 2 }}>
                        <Text style={postStyles.step4DropzoneTitle}>
                          {photosFull ? "Maximum 10 photos added" : "Add exterior, road access & boundary views"}
                        </Text>
                        <Text style={postStyles.step4DropzoneHint}>
                          {photosFull
                            ? "Remove an existing photo if you want to replace it."
                            : "Select one or multiple images at once for faster upload."}
                        </Text>
                      </View>
                      <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                        <TouchableOpacity
                          accessibilityRole="button"
                          disabled={photosFull}
                          style={[
                            postStyles.step4PrimaryBtn,
                            photosFull && { opacity: 0.5 },
                          ]}
                          onPress={() => action.run(() => pick(false))}
                          activeOpacity={0.85}
                        >
                          <MaterialIcons name="add-a-photo" size={17} color="#FCC61C" />
                          <Text style={postStyles.step4PrimaryBtnText}>
                            {photosFull ? "Limit Reached" : "Upload Photos"}
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          accessibilityRole="button"
                          disabled={photosFull}
                          style={[
                            postStyles.step4SecondaryBtn,
                            photosFull && { opacity: 0.5 },
                          ]}
                          onPress={addSamplePhoto}
                          activeOpacity={0.85}
                        >
                          <MaterialIcons name="auto-awesome" size={16} color="#14263E" />
                          <Text style={postStyles.step4SecondaryBtnText}>Add Sample Photo</Text>
                        </TouchableOpacity>
                      </View>
                    </View>

                    {/* Gallery Grid / Empty State */}
                    {combinedPhotos.length > 0 ? (
                      <View style={postStyles.photoThumbnailGrid}>
                        {combinedPhotos.map((item, globalIndex) => (
                          <View
                            key={item.key}
                            style={[
                              postStyles.thumbnailWrapper,
                              !isDesktop && { width: 138, height: 102 },
                            ]}
                          >
                            <Image source={{ uri: item.uri }} style={postStyles.thumbnailImg} />
                            <View
                              style={[
                                postStyles.thumbOrderPill,
                                globalIndex === 0 && postStyles.thumbCoverPill,
                              ]}
                            >
                              <Text
                                style={[
                                  postStyles.thumbOrderPillText,
                                  globalIndex === 0 && postStyles.thumbCoverPillText,
                                ]}
                              >
                                {globalIndex === 0 ? "COVER" : `#${globalIndex + 1}`}
                              </Text>
                            </View>
                            {item.isPending && (
                              <View style={postStyles.thumbReadyPill}>
                                <Text style={postStyles.thumbReadyPillText}>Ready</Text>
                              </View>
                            )}
                            <TouchableOpacity
                              accessibilityRole="button"
                              accessibilityLabel={`Remove photo ${globalIndex + 1}`}
                              onPress={() => removePhoto(item.localIndex, item.isPending)}
                              style={postStyles.deleteBadge}
                              activeOpacity={0.85}
                            >
                              <MaterialIcons name="close" size={15} color="#FFFFFF" />
                            </TouchableOpacity>
                          </View>
                        ))}
                      </View>
                    ) : (
                      <View style={postStyles.step4EmptyBox}>
                        <View style={postStyles.step4EmptyIcon}>
                          <MaterialIcons name="add-photo-alternate" size={24} color="#8A5D00" />
                        </View>
                        <Text style={postStyles.step4EmptyTitle}>No property photos added yet</Text>
                        <Text style={postStyles.step4EmptySub}>
                          Upload at least 1 photo above to unlock the Review step.
                        </Text>
                      </View>
                    )}
                  </View>

                  {/* Card 2: Ownership Documents (Optional) */}
                  <View style={postStyles.step4Card}>
                    <View style={postStyles.step4HeaderRow}>
                      <View style={postStyles.step4TitleGroup}>
                        <View style={postStyles.step4IconTile}>
                          <MaterialIcons name="folder-shared" size={22} color="#14263E" />
                        </View>
                        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            <Text style={postStyles.step4CardTitle}>Ownership Documents</Text>
                            <View style={postStyles.step4OptionalTag}>
                              <Text style={postStyles.step4OptionalTagText}>Optional</Text>
                            </View>
                          </View>
                          <Text style={postStyles.cardHeaderSubtitle}>
                            Attach Jamabandi, Khatiyan, LPC, or deed copies to support internal review.
                          </Text>
                        </View>
                      </View>
                      <View style={postStyles.step4CountPillNeutral}>
                        <Text style={postStyles.step4CountPillNeutralText}>
                          {documents.length} / 20 files
                        </Text>
                      </View>
                    </View>

                    {/* Privacy & Format Strip */}
                    <View style={postStyles.step4PrivacyStrip}>
                      <MaterialIcons name="lock" size={16} color="#14263E" />
                      <Text style={postStyles.step4PrivacyText}>
                        <Text style={{ fontWeight: "700", color: "#14263E" }}>Private &amp; protected: </Text>
                        Reviewed only by assigned MalikSe staff and never shown publicly. PDF, JPG or PNG · Max 20 MB per file · Up to 20 files (180 MB total).
                      </Text>
                    </View>

                    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                      <TouchableOpacity
                        accessibilityRole="button"
                        disabled={docsFull}
                        style={[postStyles.step4SecondaryBtn, docsFull && { opacity: 0.5 }]}
                        onPress={() => action.run(() => pick(true))}
                        activeOpacity={0.85}
                      >
                        <MaterialIcons name="upload-file" size={18} color="#14263E" />
                        <Text style={postStyles.step4SecondaryBtnText}>
                          {docsFull ? "Document Limit Reached" : "Add Ownership Documents"}
                        </Text>
                      </TouchableOpacity>
                      {documents.length === 0 && (
                        <Text style={{ fontFamily: font, fontSize: 12.5, color: "#667085" }}>
                          No documents attached yet — you can continue without them.
                        </Text>
                      )}
                    </View>

                    {documents.length > 0 && (
                      <View style={{ gap: 10 }}>
                        {documents.map((d, index) => (
                          <View key={d.uri + index} style={postStyles.docListItem}>
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 12, flex: 1, minWidth: 0 }}>
                              <View style={postStyles.docIconTile}>
                                <MaterialIcons name="description" size={18} color="#14263E" />
                              </View>
                              <View style={{ flex: 1, minWidth: 0 }}>
                                <Text style={postStyles.docFileName} numberOfLines={1}>
                                  {d.name}
                                </Text>
                                {Boolean(formatFileSize(d.size)) && (
                                  <Text style={postStyles.docFileMeta}>
                                    {formatFileSize(d.size)} · Ready to upload
                                  </Text>
                                )}
                              </View>
                            </View>
                            <TouchableOpacity
                              accessibilityRole="button"
                              accessibilityLabel={`Remove document ${d.name}`}
                              style={postStyles.docDeleteBtn}
                              onPress={() => removeDocument(index)}
                              activeOpacity={0.75}
                            >
                              <MaterialIcons name="delete-outline" size={18} color="#C0392B" />
                            </TouchableOpacity>
                          </View>
                        ))}
                      </View>
                    )}
                  </View>
                </View>
              );
            })()}

            {/* STEP 5: Review, Advisor Assignment & Submit */}
            {step === 5 && (
              <View style={{ gap: 22 }}>
                <View style={{ gap: 4 }}>
                  <Text style={postStyles.cardHeaderTitle}>Review Details & Final Submission</Text>
                  <Text style={postStyles.cardHeaderSubtitle}>
                    Review your property parameters before submitting for verification and team assignment.
                  </Text>
                </View>

                {/* Comprehensive Summary Preview Card */}
                <View style={postStyles.reviewSummaryCard}>
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                    <View style={postStyles.categoryReviewPill}>
                      <Text style={postStyles.categoryReviewPillText}>
                        {form.type?.toUpperCase()}
                      </Text>
                    </View>
                    <Text style={postStyles.reviewPriceText}>{money(Number(form.price))}</Text>
                  </View>

                  <Text style={postStyles.reviewTitleText}>
                    {form.title || `${form.type} in ${form.district}`}
                  </Text>

                  <View style={postStyles.reviewLocationRow}>
                    <MaterialIcons name="place" size={16} color="#8A6500" />
                    <Text style={postStyles.reviewLocationText}>
                      {form.block ? `${form.block}, ` : ""}{form.district}, {form.state} {form.pincode}
                    </Text>
                  </View>

                  <View style={postStyles.reviewSpecsGrid}>
                    <View style={postStyles.reviewSpecItem}>
                      <Text style={postStyles.reviewSpecLabel}>Total Area</Text>
                      <Text style={postStyles.reviewSpecValue}>{form.totalArea} sq ft</Text>
                    </View>
                    <View style={postStyles.reviewSpecItem}>
                      <Text style={postStyles.reviewSpecLabel}>Sellable Area</Text>
                      <Text style={postStyles.reviewSpecValue}>{form.sellableArea || form.totalArea} sq ft</Text>
                    </View>
                    {katthaApprox && (
                      <View style={postStyles.reviewSpecItem}>
                        <Text style={postStyles.reviewSpecLabel}>Bihar Kattha</Text>
                        <Text style={postStyles.reviewSpecValue}>~{katthaApprox} Kattha</Text>
                      </View>
                    )}
                    <View style={postStyles.reviewSpecItem}>
                      <Text style={postStyles.reviewSpecLabel}>Possession</Text>
                      <Text style={postStyles.reviewSpecValue}>{form.possessionStatus}</Text>
                    </View>
                  </View>

                  {points.length >= 3 && (
                    <View style={postStyles.demarcationDoneBadge}>
                      <MaterialIcons name="check-circle" size={15} color="#059669" />
                      <Text style={postStyles.demarcationDoneText}>
                        Boundary Pinned: {points.length} GPS Map Points
                      </Text>
                    </View>
                  )}

                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <MaterialIcons name="photo-library" size={16} color="#526478" />
                    <Text style={postStyles.photoCountText}>
                      {photos.length + (form.media?.photos?.length || 0)} Property Photo(s) Attached
                    </Text>
                  </View>
                </View>

                {/* Advisor ID */}
                <View style={{ gap: 6 }}>
                  <Text style={postStyles.inputLabel}>Advisor ID (Optional)</Text>
                  <TextInput
                    style={postStyles.customInput}
                    placeholder="e.g. ADV-482910"
                    placeholderTextColor="#94A3B8"
                    value={form.requestedAdvisorId}
                    onChangeText={onAdvisorIdChange}
                  />
                  {advisorStatus.loading ? (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <ActivityIndicator size="small" color="#1E3A5F" />
                      <Text style={{ fontSize: 13, color: "#64748B" }}>Verifying Advisor ID...</Text>
                    </View>
                  ) : advisorStatus.valid ? (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, padding: 10, backgroundColor: "#EBF7EE", borderRadius: 8 }}>
                      <MaterialIcons name="check-circle" color="#16A34A" size={18} />
                      <Text style={{ fontSize: 13, color: "#16A34A", fontWeight: "600" }}>
                        ✓ Verified Advisor: {advisorStatus.name}
                      </Text>
                    </View>
                  ) : form.requestedAdvisorId?.trim() ? (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, padding: 10, backgroundColor: "#FDF4E7", borderRadius: 8 }}>
                      <MaterialIcons name="error-outline" color="#B45309" size={18} />
                      <Text style={{ fontSize: 13, color: "#B45309" }}>
                        {advisorStatus.message || "Advisor not found. Leave blank to auto-assign."}
                      </Text>
                    </View>
                  ) : (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, padding: 10, backgroundColor: "#F0F5FA", borderRadius: 8 }}>
                      <MaterialIcons name="bolt" color="#1E3A5F" size={18} />
                      <Text style={{ fontSize: 13, color: "#1E3A5F" }}>
                        Auto-Assignment: Leave blank to automatically match with an active advisor covering {form.district || "your district"}.
                      </Text>
                    </View>
                  )}
                </View>

                {/* Identity Verification Status */}
                <View
                  style={[
                    postStyles.idVerifyBox,
                    approved(user) ? postStyles.idVerifyBoxApproved : postStyles.idVerifyBoxPending,
                  ]}
                >
                  <MaterialIcons
                    name={approved(user) ? "verified" : "info"}
                    size={26}
                    color={approved(user) ? "#059669" : "#8A6500"}
                  />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text
                      style={[
                        postStyles.idVerifyTitle,
                        approved(user) ? { color: "#065F46" } : { color: "#14263E" },
                      ]}
                    >
                      {approved(user)
                        ? "Identity Verified Seller"
                        : user?.kycStatus === "pending"
                          ? "KYC Awaiting Verifier Review"
                          : "Verifier KYC Approval Required"}
                    </Text>
                    <Text
                      style={[
                        postStyles.idVerifyDesc,
                        approved(user) ? { color: "#047857" } : { color: "#526478" },
                      ]}
                    >
                      {approved(user)
                        ? "Your account has verified seller privileges."
                        : user?.kycStatus === "pending"
                          ? "Your KYC details are waiting in the verifier queue before final submission."
                          : "Submit your KYC details and ID documents for verifier review before posting."}
                    </Text>
                  </View>
                  {!approved(user) && (
                    <TouchableOpacity
                      onPress={() => router.push("/kyc" as any)}
                      style={postStyles.verifyNowPill}
                      activeOpacity={0.8}
                    >
                      <Text style={postStyles.verifyNowPillText}>
                        {user?.kycStatus === "pending" ? "View Status" : "Complete KYC"}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>

                {/* Declaration & Authorization Card */}
                <View
                  style={{
                    borderRadius: 16,
                    borderWidth: 1,
                    borderColor: consent ? "#E9CF77" : "#ECE6D9",
                    backgroundColor: consent ? "#FFF8E4" : "#FAF8F2",
                    padding: 16,
                    gap: 10,
                  }}
                >
                  <TouchableOpacity
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: consent }}
                    style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}
                    onPress={() => setConsent(!consent)}
                    activeOpacity={0.82}
                  >
                    <MaterialIcons
                      name={consent ? "check-box" : "check-box-outline-blank"}
                      size={22}
                      color={consent ? "#14263E" : "#8C97A6"}
                    />
                    <View style={{ flex: 1, gap: 3 }}>
                      <Text style={{ fontFamily: font, fontSize: 13.5, fontWeight: "700", color: "#14263E" }}>
                        Seller Declaration <Text style={{ color: "#C0392B" }}>*</Text>
                      </Text>
                      <Text style={{ fontFamily: font, fontSize: 13, lineHeight: 20, color: "#475467" }}>
                        I confirm that I am authorized to list this property, accept MalikSe&apos;s Terms &amp; Conditions and Privacy Policy, and that all details, coordinates, and disclosures provided are accurate and truthful.
                      </Text>
                    </View>
                  </TouchableOpacity>
                  <TouchableOpacity
                    accessibilityRole="link"
                    onPress={() => window.open("/listing-review-terms", "_blank", "noopener,noreferrer")}
                    style={{
                      alignSelf: "flex-start",
                      marginLeft: 34,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 5,
                      paddingHorizontal: 11,
                      paddingVertical: 5,
                      borderRadius: 999,
                      backgroundColor: "#FFFFFF",
                      borderWidth: 1,
                      borderColor: "#E4DFD2",
                    }}
                  >
                    <MaterialIcons name="article" size={14} color="#14263E" />
                    <Text style={{ fontFamily: font, fontSize: 12, fontWeight: "700", color: "#14263E" }}>
                      Listing review terms · English / हिन्दी
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {/* Integrated Card Action Footer */}
            <View style={postStyles.cardActionFooter}>
              <TouchableOpacity
                style={postStyles.footerBackBtn}
                onPress={handleBack}
                activeOpacity={0.8}
              >
                <MaterialIcons name="arrow-back" size={16} color="#14263E" />
                <Text style={postStyles.footerBackBtnText}>
                  {step > 1 ? "Previous Step" : "Cancel & Return to Home"}
                </Text>
              </TouchableOpacity>

              <View style={{ flexDirection: "row", alignItems: "center", gap: 14, flexWrap: "wrap", justifyContent: "flex-end", flex: isDesktop ? undefined : 1 }}>
                <Text style={postStyles.stepIndicatorBadge}>Step {step} of 5</Text>
                <TouchableOpacity
                  style={[
                    postStyles.footerContinueBtn,
                    (action.busy || (step === 5 && !consent)) && postStyles.footerContinueBtnDisabled,
                  ]}
                  onPress={() => (step === 5 ? submit() : goToNextStep())}
                  activeOpacity={0.85}
                  disabled={action.busy || (step === 5 && !consent)}
                >
                  <Text style={postStyles.footerContinueBtnText}>
                    {action.busy
                      ? isDirectPublisher ? "Publishing Listing..." : "Submitting Listing..."
                      : step === 5
                        ? isDirectPublisher ? "Publish Listing Live" : "Submit for Verification"
                        : step === 1
                          ? "Continue to Location"
                          : step === 2
                            ? "Continue to Pricing"
                            : step === 3
                              ? "Continue to Photos"
                              : "Review Listing"}
                  </Text>
                  {!action.busy && (
                    <MaterialIcons name="arrow-forward" size={17} color="#14263E" />
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>

          <div className="post-trust-grid">
            <div className="post-trust-card">
              <div className="post-icon-tile" aria-hidden="true">
                <MaterialIcons name="gavel" size={22} color="#14263E" />
              </div>
              <div>
                <strong>Submitted Document Review</strong>
                <small>Owner-submitted Jamabandi, Khatiyan &amp; LPC check</small>
              </div>
            </div>
            <div className="post-trust-card">
              <div className="post-icon-tile" aria-hidden="true">
                <MaterialIcons name="place" size={22} color="#14263E" />
              </div>
              <div>
                <strong>Map Boundary Pinning</strong>
                <small>Owner-pinned map coordinates &amp; corner boundaries</small>
              </div>
            </div>
            <div className="post-trust-card">
              <div className="post-icon-tile" aria-hidden="true">
                <MaterialIcons name="support-agent" size={22} color="#14263E" />
              </div>
              <div>
                <strong>Assigned Property Team</strong>
                <small>Dedicated Advisor and Verifier to assist offers &amp; closure</small>
              </div>
            </div>
          </div>
        </View>
          )}
        </div>
      </div>
    </MarketplaceShell>
  );
}

const postStyles = StyleSheet.create({
  pageContainer: {
    width: "100%",
    gap: 20,
  },
  stepperContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#E4E3DD",
    paddingHorizontal: 20,
    paddingVertical: 16,
    shadowColor: "#14263E",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.06,
    shadowRadius: 16,
    elevation: 2,
  },
  stepItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  stepCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#F7F4EC",
    borderWidth: 1,
    borderColor: "#D5DCE4",
    alignItems: "center",
    justifyContent: "center",
  },
  stepCircleActive: {
    backgroundColor: "#FCC61C",
    borderColor: "#FCC61C",
  },
  stepCircleCompleted: {
    backgroundColor: "#14263E",
    borderColor: "#14263E",
  },
  stepCircleText: {
    fontFamily: font,
    fontSize: 13,
    fontWeight: "700",
    color: "#526478",
  },
  stepCircleTextActive: {
    color: "#14263E",
    fontWeight: "800",
  },
  stepTextCol: {
    gap: 1,
  },
  stepLabel: {
    fontFamily: font,
    fontSize: 13,
    fontWeight: "600",
    color: "#526478",
  },
  stepLabelActive: {
    fontWeight: "800",
    color: "#14263E",
  },
  stepLabelCompleted: {
    fontWeight: "700",
    color: "#14263E",
  },
  stepSubLabel: {
    fontFamily: font,
    fontSize: 11,
    color: "#64748B",
  },
  stepConnectorLine: {
    flex: 1,
    height: 2,
    backgroundColor: "#E4E3DD",
    marginHorizontal: 12,
  },
  stepConnectorLineCompleted: {
    backgroundColor: "#14263E",
  },
  cardContainer: {
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "#E4E3DD",
    padding: 28,
    shadowColor: "#14263E",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.05,
    shadowRadius: 18,
    elevation: 2,
    gap: 20,
  },
  cardHeaderTitle: {
    fontFamily: fontDisplay,
    fontSize: 22,
    fontWeight: "600",
    color: "#14263E",
    letterSpacing: -0.3,
  },
  cardHeaderSubtitle: {
    fontFamily: font,
    fontSize: 14,
    color: "#526478",
    lineHeight: 20,
  },
  categoryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  categoryCard: {
    flex: 1,
    minWidth: 136,
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E4E3DD",
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 12,
    position: "relative",
    minHeight: 116,
  },
  categoryCardSelected: {
    borderColor: "#D9BE63",
    backgroundColor: "#FFFAEA",
    borderWidth: 2,
  },
  categoryIconBox: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: "#FFF1C0",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  categoryIconBoxSelected: {
    backgroundColor: "#FCC61C",
  },
  categoryTextWrapper: {
    alignItems: "center",
    gap: 3,
    width: "100%",
  },
  categoryCardTitle: {
    fontFamily: font,
    fontSize: 14,
    fontWeight: "700",
    color: "#14263E",
    textAlign: "center",
    letterSpacing: -0.2,
  },
  categoryCardTitleSelected: {
    color: "#14263E",
    fontWeight: "800",
  },
  categoryCardSub: {
    fontFamily: font,
    fontSize: 12,
    color: "#526478",
    textAlign: "center",
    lineHeight: 16,
  },
  categoryCardSubSelected: {
    color: "#8A6500",
    fontWeight: "600",
  },
  categoryCheckBadge: {
    position: "absolute",
    top: 10,
    right: 10,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "#FCC61C",
    alignItems: "center",
    justifyContent: "center",
  },
  inputLabel: {
    fontFamily: font,
    fontSize: 13,
    fontWeight: "700",
    color: "#14263E",
  },
  customInput: {
    fontFamily: font,
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#D5DCE4",
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: "#FAF8F2",
    fontSize: 14,
    color: "#14263E",
  },
  inputHelperText: {
    fontFamily: font,
    fontSize: 12,
    color: "#526478",
  },
  pincodeInputWrapper: {
    position: "relative",
    justifyContent: "center",
  },
  pincodeInput: {
    paddingRight: 42,
  },
  pincodeIconBadge: {
    position: "absolute",
    right: 12,
    top: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  pincodeHelperText: {
    fontFamily: font,
    fontSize: 12,
    lineHeight: 16,
  },
  formRowTwoCol: {
    flexDirection: "row",
    gap: 14,
    flexWrap: "wrap",
  },
  gpsBox: {
    backgroundColor: "#FAF7EE",
    borderWidth: 1,
    borderColor: "#E4E3DD",
    borderRadius: 18,
    padding: 16,
    gap: 14,
  },
  useGpsBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#FFF1C0",
    borderWidth: 1,
    borderColor: "#ECD47A",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  useGpsBtnText: {
    fontFamily: font,
    fontSize: 12.5,
    fontWeight: "700",
    color: "#14263E",
  },
  mapContainer: {
    minHeight: Platform.OS === "web" ? 440 : 380,
    borderRadius: 18,
    marginVertical: 4,
  },
  priceInputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#D5DCE4",
    backgroundColor: "#FAF8F2",
    paddingHorizontal: 14,
  },
  currencySymbol: {
    fontFamily: font,
    fontSize: 18,
    fontWeight: "800",
    color: "#14263E",
    marginRight: 6,
  },
  priceInput: {
    fontFamily: font,
    flex: 1,
    minHeight: 48,
    fontSize: 16,
    fontWeight: "700",
    color: "#14263E",
  },
  formattedPricePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    backgroundColor: "#FFFAEA",
    borderWidth: 1,
    borderColor: "#ECD47A",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  formattedPriceText: {
    fontFamily: font,
    fontSize: 13,
    fontWeight: "700",
    color: "#14263E",
  },
  katthaCalcBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#ECFDF5",
    borderWidth: 1,
    borderColor: "#A7F3D0",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  katthaCalcText: {
    fontFamily: font,
    fontSize: 12,
    fontWeight: "700",
    color: "#059669",
  },
  checkboxRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  checkboxLabel: {
    fontFamily: font,
    fontSize: 14,
    color: "#14263E",
    fontWeight: "500",
  },
  possessionChipsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  possessionChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "#F7F4EC",
    borderWidth: 1,
    borderColor: "#E4E3DD",
  },
  possessionChipSelected: {
    backgroundColor: "#14263E",
    borderColor: "#14263E",
  },
  possessionChipText: {
    fontFamily: font,
    fontSize: 13,
    fontWeight: "600",
    color: "#526478",
  },
  possessionChipTextSelected: {
    color: "#FCC61C",
    fontWeight: "700",
  },
  uploadBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FAF7EE",
    borderWidth: 1,
    borderColor: "#E4E3DD",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
  },
  uploadBtnText: {
    fontFamily: font,
    fontSize: 13,
    fontWeight: "700",
    color: "#14263E",
  },
  demoSamplePhotoBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#ECFDF5",
    borderWidth: 1,
    borderColor: "#A7F3D0",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
  },
  demoSamplePhotoBtnText: {
    fontFamily: font,
    fontSize: 13,
    fontWeight: "700",
    color: "#059669",
  },
  step4Card: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#ECE6D9",
    borderRadius: 22,
    padding: 20,
    gap: 16,
    boxShadow: "0 14px 28px -24px rgba(20,33,61,0.38)",
  } as any,
  step4HeaderRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
    flexWrap: "wrap",
  },
  step4TitleGroup: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    flex: 1,
    minWidth: 220,
  },
  step4IconTile: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: "#FFF3CC",
    borderWidth: 1,
    borderColor: "#F5DC87",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  step4CardTitle: {
    fontFamily: fontDisplay,
    fontSize: 20,
    lineHeight: 26,
    fontWeight: "600",
    color: "#14263E",
  },
  step4RequiredTag: {
    paddingHorizontal: 9,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: "#FFF3CC",
  },
  step4RequiredTagText: {
    fontFamily: font,
    fontSize: 11,
    fontWeight: "800",
    color: "#8A5D00",
  },
  step4OptionalTag: {
    paddingHorizontal: 9,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: "#F0F2F4",
  },
  step4OptionalTagText: {
    fontFamily: font,
    fontSize: 11,
    fontWeight: "700",
    color: "#526478",
  },
  step4CountPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "#FFF3CC",
    borderWidth: 1,
    borderColor: "#F5DC87",
  },
  step4CountPillDone: {
    backgroundColor: "#E4F5EC",
    borderColor: "#B7E2C9",
  },
  step4CountPillText: {
    fontFamily: font,
    fontSize: 12.5,
    fontWeight: "800",
    color: "#8A5D00",
  },
  step4CountPillTextDone: {
    color: "#1C7C4D",
  },
  step4CountPillNeutral: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "#FAF6EE",
    borderWidth: 1,
    borderColor: "#ECE6D9",
  },
  step4CountPillNeutralText: {
    fontFamily: font,
    fontSize: 12.5,
    fontWeight: "700",
    color: "#526478",
  },
  step4RulesStrip: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: "#FFF8E4",
    borderWidth: 1,
    borderColor: "#F0DFA5",
  },
  step4RuleChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#F0DFA5",
  },
  step4RuleText: {
    fontFamily: font,
    fontSize: 12,
    fontWeight: "700",
    color: "#6F4B00",
  },
  step4Dropzone: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 14,
    padding: 16,
    borderRadius: 18,
    backgroundColor: "#FAF6EE",
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: "#D6CEBD",
  },
  step4DropzoneTitle: {
    fontFamily: font,
    fontSize: 14,
    fontWeight: "700",
    color: "#14263E",
  },
  step4DropzoneHint: {
    fontFamily: font,
    fontSize: 12.5,
    color: "#667085",
  },
  step4PrimaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 999,
    backgroundColor: "#14263E",
  },
  step4PrimaryBtnText: {
    fontFamily: font,
    fontSize: 13.5,
    fontWeight: "800",
    color: "#FCC61C",
  },
  step4SecondaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#D8D1C2",
  },
  step4SecondaryBtnText: {
    fontFamily: font,
    fontSize: 13.5,
    fontWeight: "700",
    color: "#14263E",
  },
  step4EmptyBox: {
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 26,
    paddingHorizontal: 16,
    borderRadius: 16,
    backgroundColor: "#FAF8F2",
    borderWidth: 1,
    borderColor: "#ECE6D9",
  },
  step4EmptyIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: "#FFF3CC",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 2,
  },
  step4EmptyTitle: {
    fontFamily: font,
    fontSize: 14,
    fontWeight: "700",
    color: "#14263E",
  },
  step4EmptySub: {
    fontFamily: font,
    fontSize: 12.5,
    color: "#667085",
    textAlign: "center",
  },
  step4PrivacyStrip: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 14,
    backgroundColor: "#FAF6EE",
    borderWidth: 1,
    borderColor: "#ECE6D9",
  },
  step4PrivacyText: {
    flex: 1,
    fontFamily: font,
    fontSize: 12.5,
    lineHeight: 19,
    color: "#526478",
  },
  photoThumbnailGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 14,
  },
  thumbnailWrapper: {
    position: "relative",
    width: 164,
    height: 118,
    borderRadius: 16,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#ECE6D9",
    backgroundColor: "#FAF6EE",
  },
  thumbnailImg: {
    width: "100%",
    height: "100%",
    backgroundColor: "#ECE6D9",
  },
  thumbOrderPill: {
    position: "absolute",
    top: 8,
    left: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: "rgba(20,38,62,0.72)",
  },
  thumbCoverPill: {
    backgroundColor: "#14263E",
    borderWidth: 1,
    borderColor: "#FCC61C",
  },
  thumbOrderPillText: {
    fontFamily: font,
    fontSize: 10.5,
    fontWeight: "800",
    color: "#FFFFFF",
    letterSpacing: 0.4,
  },
  thumbCoverPillText: {
    color: "#FCC61C",
  },
  thumbReadyPill: {
    position: "absolute",
    bottom: 8,
    left: 8,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: "rgba(255,243,204,0.95)",
  },
  thumbReadyPillText: {
    fontFamily: font,
    fontSize: 10.5,
    fontWeight: "800",
    color: "#8A5D00",
  },
  deleteBadge: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "rgba(20,38,62,0.8)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.6)",
  },
  docListItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    backgroundColor: "#FAF8F2",
    borderWidth: 1,
    borderColor: "#ECE6D9",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
  },
  docIconTile: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: "#FFF3CC",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  docFileName: {
    fontFamily: font,
    fontSize: 13.5,
    fontWeight: "700",
    color: "#14263E",
  },
  docFileMeta: {
    fontFamily: font,
    fontSize: 12,
    color: "#667085",
    marginTop: 1,
  },
  docDeleteBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: "#FDE7E4",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  reviewSummaryCard: {
    backgroundColor: "#FAF8F2",
    borderWidth: 1,
    borderColor: "#E4E3DD",
    borderRadius: 18,
    padding: 20,
    gap: 12,
  },
  categoryReviewPill: {
    backgroundColor: "#14263E",
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  categoryReviewPillText: {
    color: "#FCC61C",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  reviewPriceText: {
    fontFamily: font,
    fontSize: 22,
    fontWeight: "800",
    color: "#14263E",
  },
  reviewTitleText: {
    fontFamily: fontDisplay,
    fontSize: 19,
    fontWeight: "600",
    color: "#14263E",
  },
  reviewLocationRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  reviewLocationText: {
    fontFamily: font,
    fontSize: 13,
    color: "#526478",
    fontWeight: "600",
  },
  reviewSpecsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#E4E3DD",
  },
  reviewSpecItem: {
    flex: 1,
    minWidth: 120,
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: "#E4E3DD",
    gap: 2,
  },
  reviewSpecLabel: {
    fontFamily: font,
    fontSize: 11,
    color: "#526478",
    textTransform: "uppercase",
    fontWeight: "700",
  },
  reviewSpecValue: {
    fontFamily: font,
    fontSize: 13,
    fontWeight: "700",
    color: "#14263E",
  },
  demarcationDoneBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#ECFDF5",
    padding: 8,
    borderRadius: 8,
  },
  demarcationDoneText: {
    fontFamily: font,
    fontSize: 12,
    fontWeight: "700",
    color: "#059669",
  },
  photoCountText: {
    fontFamily: font,
    fontSize: 12.5,
    color: "#526478",
    fontWeight: "600",
  },
  idVerifyBox: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  idVerifyBoxApproved: {
    backgroundColor: "#ECFDF5",
    borderColor: "#A7F3D0",
  },
  idVerifyBoxPending: {
    backgroundColor: "#FFFAEA",
    borderColor: "#ECD47A",
  },
  idVerifyTitle: {
    fontFamily: font,
    fontWeight: "700",
    fontSize: 14,
  },
  idVerifyDesc: {
    fontFamily: font,
    fontSize: 12.5,
  },
  verifyNowPill: {
    backgroundColor: "#FCC61C",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  verifyNowPillText: {
    fontFamily: font,
    color: "#14263E",
    fontSize: 12.5,
    fontWeight: "800",
  },
  cardActionFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 14,
    paddingTop: 20,
    borderTopWidth: 1,
    borderTopColor: "#E4E3DD",
    marginTop: 8,
  },
  footerBackBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: "#F7F4EC",
    borderWidth: 1,
    borderColor: "#E4E3DD",
  },
  footerBackBtnText: {
    fontFamily: font,
    fontSize: 13,
    fontWeight: "700",
    color: "#14263E",
  },
  stepIndicatorBadge: {
    fontFamily: font,
    fontSize: 13,
    fontWeight: "700",
    color: "#526478",
  },
  footerContinueBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FCC61C",
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 999,
    shadowColor: "#14263E",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 2,
  },
  footerContinueBtnDisabled: {
    opacity: 0.5,
  },
  footerContinueBtnText: {
    fontFamily: font,
    fontSize: 14,
    fontWeight: "800",
    color: "#14263E",
  },
});


const profileStyles = StyleSheet.create({
  verifierOptionCard: {
    borderWidth: 0,
    borderBottomWidth: 1,
    borderBottomColor: "#14263E14",
    borderRadius: 0,
    paddingHorizontal: 4,
    paddingVertical: 12,
    minHeight: 60,
    backgroundColor: "transparent",
    shadowOpacity: 0,
    elevation: 0,
  },
  profileHeaderCard: {
    backgroundColor: "#14263E",
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
    borderBottomWidth: 3,
    borderBottomColor: "#FCC61C",
    padding: 26,
    shadowColor: "#14263E",
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.16,
    shadowRadius: 24,
    elevation: 4,
    gap: 20,
  },
  profileHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 20,
  },
  profileUserGroup: {
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 18,
    flexWrap: "wrap",
  },
  avatarCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#FCC61C",
    borderWidth: 3,
    borderColor: "rgba(252, 198, 28, 0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarInitial: {
    fontSize: 30,
    fontWeight: "800",
    color: "#14263E",
    fontFamily: fontDisplay,
  },
  profileInfo: {
    maxWidth: "100%",
    flexShrink: 1,
    gap: 5,
  },
  heroEyebrow: {
    fontSize: 10.5,
    fontWeight: "800",
    letterSpacing: 1.4,
    color: "#FCC61C",
    fontFamily: font,
  },
  userName: {
    fontSize: 30,
    lineHeight: 36,
    fontWeight: "700",
    color: "#FFFFFF",
    letterSpacing: -0.5,
    fontFamily: fontDisplay,
  },
  profilePopupCard: {
    width: "100%",
    maxWidth: 480,
    backgroundColor: "#FFFFFF",
    borderRadius: 22,
    overflow: "hidden",
    shadowColor: "#0E1D31",
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.28,
    shadowRadius: 36,
    elevation: 10,
  },
  profilePopupHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    backgroundColor: "#14263E",
    borderBottomWidth: 3,
    borderBottomColor: "#FCC61C",
    paddingHorizontal: 22,
    paddingVertical: 18,
  },
  profilePopupIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "#FCC61C",
    alignItems: "center",
    justifyContent: "center",
  },
  profilePopupTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#FFFFFF",
    fontFamily: fontDisplay,
  },
  profilePopupSubtitle: {
    fontSize: 12,
    color: "rgba(255, 255, 255, 0.72)",
    marginTop: 2,
    fontFamily: font,
  },
  profilePopupClose: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "rgba(255, 255, 255, 0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  profilePopupBody: {
    padding: 22,
    gap: 14,
  },
  contactRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    flexWrap: "wrap",
  },
  contactItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  contactText: {
    fontSize: 13,
    color: "rgba(255, 255, 255, 0.8)",
    fontWeight: "500",
    fontFamily: font,
  },
  badgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 4,
    flexWrap: "wrap",
  },
  heroApprovedBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "rgba(34, 197, 94, 0.16)",
    borderWidth: 1,
    borderColor: "rgba(74, 222, 128, 0.38)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  heroApprovedBadgeText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: "#86EFAC",
    fontFamily: font,
  },
  heroPendingBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "rgba(252, 198, 28, 0.15)",
    borderWidth: 1,
    borderColor: "rgba(252, 198, 28, 0.42)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  heroPendingBadgeText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: "#FCC61C",
    fontFamily: font,
  },
  approvedBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#ECFDF5",
    borderWidth: 1,
    borderColor: "#A7F3D0",
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
  },
  approvedBadgeText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: "#0B8A3E",
    fontFamily: font,
  },
  pendingBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#FFF6D6",
    borderWidth: 1,
    borderColor: "#F2D26E",
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
  },
  pendingBadgeText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: "#805400",
    fontFamily: font,
  },
  roleBadge: {
    backgroundColor: "rgba(255, 255, 255, 0.1)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.2)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  roleBadgeText: {
    fontSize: 11.5,
    fontWeight: "600",
    color: "#E2E8F0",
    fontFamily: font,
  },
  statsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flexWrap: "wrap",
  },
  statTile: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.14)",
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 9,
  },
  statTileIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "rgba(252, 198, 28, 0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  statTileVal: {
    fontSize: 16,
    fontWeight: "800",
    color: "#FFFFFF",
    fontFamily: fontNumeric,
  },
  statTileLabel: {
    fontSize: 11,
    color: "rgba(255, 255, 255, 0.68)",
    fontWeight: "600",
    fontFamily: font,
  },
  editProfileBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#FCC61C",
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 999,
  },
  editProfileBtnText: {
    fontSize: 13,
    fontWeight: "800",
    color: "#14263E",
    fontFamily: font,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: "#14263E",
    letterSpacing: -0.3,
    marginTop: 10,
    marginBottom: 4,
    fontFamily: font,
  },
  optionCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.1)",
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    shadowColor: "#14263E",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.04,
    shadowRadius: 12,
    elevation: 1,
  },
  optionCardActive: {
    borderColor: "#14263E",
    backgroundColor: "#FFFDF7",
  },
  optionIconBox: {
    width: 44,
    height: 44,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  optionTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#14263E",
    fontFamily: font,
  },
  optionSubtitle: {
    fontSize: 12.5,
    color: "#526174",
    marginTop: 2,
    fontFamily: font,
  },
  countPill: {
    backgroundColor: "#FFF6D6",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#F2D26E",
  },
  countPillText: {
    fontSize: 11,
    fontWeight: "800",
    color: "#14263E",
    fontFamily: font,
  },
  expandableBox: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: "#14263E",
    padding: 20,
    gap: 16,
    shadowColor: "#14263E",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 18,
    elevation: 2,
  },
  expandableHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: "#F1F5F9",
    paddingBottom: 12,
  },
  expandableTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: "#0B1B3F",
    fontFamily: font,
  },
  formInputWrap: {
    gap: 6,
  },
  formInputLabel: {
    fontSize: 13,
    fontWeight: "700",
    color: "#0B1B3F",
    fontFamily: font,
  },
  formTextInput: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: "#FFFFFF",
    fontSize: 14,
    color: "#0B1B3F",
    fontFamily: font,
  },
  formActionsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 8,
    flexWrap: "wrap",
  },
  saveBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#14263E",
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 999,
  },
  saveBtnText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#FCC61C",
    fontFamily: font,
  },
  cancelBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.16)",
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 999,
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#526174",
    fontFamily: font,
  },
  successBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#ECFDF5",
    borderWidth: 1,
    borderColor: "#A7F3D0",
    padding: 12,
    borderRadius: 12,
  },
  successBannerText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#0B8A3E",
    fontFamily: font,
  },
  listingCardRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    backgroundColor: "#FBF9F4",
    borderWidth: 1,
    borderColor: "#E8E2D5",
    borderRadius: 14,
    padding: 14,
    flexWrap: "wrap",
  },
  listingThumbnail: {
    width: 64,
    height: 64,
    borderRadius: 10,
    backgroundColor: "#E8E2D5",
  },
  postNewBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#FCC61C",
    paddingHorizontal: 15,
    paddingVertical: 9,
    borderRadius: 999,
  },
  postNewBtnText: {
    fontSize: 13,
    fontWeight: "800",
    color: "#14263E",
    fontFamily: font,
  },
  sessionStrip: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 14,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.1)",
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 20,
    marginTop: 4,
  },
  sessionTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: "#14263E",
    fontFamily: font,
  },
  sessionSubtitle: {
    fontSize: 12.5,
    color: "#526174",
    marginTop: 2,
    fontFamily: font,
  },
  deleteAccountLink: {
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.14)",
    backgroundColor: "#FBF9F4",
  },
  deleteAccountLinkText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#526174",
    fontFamily: font,
  },
  logoutBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#FFF1F2",
    borderWidth: 1,
    borderColor: "#FECDD3",
    borderRadius: 999,
    paddingVertical: 9,
    paddingHorizontal: 18,
  },
  logoutBtnText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#BE123C",
    fontFamily: font,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(11, 27, 63, 0.65)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
    zIndex: 9999,
  },
  modalContent: {
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    padding: 28,
    width: "100%",
    maxWidth: 480,
    alignItems: "center",
    shadowColor: "#0B1B3F",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 24,
    elevation: 8,
    gap: 16,
  },
  modalIconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: "#ECFDF5",
    borderWidth: 2,
    borderColor: "#A7F3D0",
    alignItems: "center",
    justifyContent: "center",
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: "#0B1B3F",
    textAlign: "center",
    fontFamily: font,
  },
  modalDescription: {
    fontSize: 14,
    color: "#64748B",
    textAlign: "center",
    lineHeight: 20,
    fontFamily: font,
  },
  modalMailBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FBF9F4",
    borderWidth: 1,
    borderColor: "#E7E1D4",
    borderRadius: 14,
    padding: 14,
    gap: 12,
    width: "100%",
  },
  modalMailTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: "#14263E",
    fontFamily: font,
  },
  modalMailSubtitle: {
    fontSize: 12,
    color: "#526174",
    marginTop: 2,
    fontFamily: font,
    lineHeight: 16,
  },
  modalOkayBtn: {
    backgroundColor: "#14263E",
    width: "100%",
    paddingVertical: 13,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
  },
  modalOkayBtnText: {
    color: "#FCC61C",
    fontSize: 15,
    fontWeight: "800",
    fontFamily: font,
  },
  eyeBtn: {
    position: "absolute",
    right: 12,
    top: 12,
    padding: 4,
  },
});

const savedCardStyles = StyleSheet.create({
  cardContainer: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "stretch",
    shadowColor: "#0B1B3F",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.04,
    shadowRadius: 12,
    elevation: 2,
    ...Platform.select({
      web: {
        boxShadow: "0 4px 16px rgba(11, 27, 63, 0.05)",
      },
    }),
  },
  thumbnailWrap: {
    width: 250,
    minHeight: 170,
    backgroundColor: "#F1F5F9",
    position: "relative",
    overflow: "hidden",
  },
  placeholderWrap: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F1F5F9",
    gap: 6,
  },
  placeholderText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#94A3B8",
    fontFamily: font,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  badgeOverlay: {
    position: "absolute",
    top: 10,
    left: 10,
    right: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  verifiedBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(255, 255, 255, 0.95)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  verifiedBadgeText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#059669",
    fontFamily: font,
  },
  typeBadge: {
    backgroundColor: "rgba(11, 27, 63, 0.82)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  typeBadgeText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#FFFFFF",
    fontFamily: font,
  },
  contentWrap: {
    flex: 1,
    padding: 18,
    justifyContent: "space-between",
    gap: 12,
  },
  priceText: {
    fontSize: 22,
    fontWeight: "800",
    color: "#0A45B5",
    letterSpacing: -0.5,
    fontFamily: font,
  },
  savedHeartBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#FFF1F2",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#FECDD3",
  },
  titleText: {
    fontSize: 16.5,
    fontWeight: "700",
    color: "#0B1B3F",
    letterSpacing: -0.2,
    fontFamily: font,
  },
  locationRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  locationText: {
    fontSize: 13,
    color: "#64748B",
    fontWeight: "500",
    fontFamily: font,
  },
  specsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
  },
  specChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  specChipText: {
    fontSize: 11.5,
    fontWeight: "600",
    color: "#475569",
    fontFamily: font,
  },
  actionsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopColor: "#F1F5F9",
    paddingTop: 12,
    gap: 10,
    flexWrap: "wrap",
  },
  viewDetailsBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#0A45B5",
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 12,
  },
  viewDetailsText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#FFFFFF",
    fontFamily: font,
  },

});

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  headerWrapper: {
    width: "100%",
    paddingTop: 14,
    paddingHorizontal: 20,
    paddingBottom: 4,
    backgroundColor: "transparent",
    zIndex: 100,
  },
  header: {
    width: "100%",
    maxWidth: 1240,
    alignSelf: "center",
    minHeight: 66,
    paddingHorizontal: 20,
    paddingVertical: 10,
    backgroundColor: "white",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    boxShadow: "0 4px 20px rgba(11, 27, 63, 0.05)",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 16,
  },
  backBtn: {
    padding: 6,
    marginRight: 4,
    borderRadius: 8,
  },
  brandLockup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  brandTextCol: {
    justifyContent: "center",
  },
  logo: {
    fontFamily: fontDisplay,
    fontSize: 23,
    fontWeight: "900",
    color: C.ink,
    letterSpacing: -0.7,
    lineHeight: 27,
  },
  brandTagline: {
    fontFamily: font,
    fontSize: 10,
    fontWeight: "700",
    color: "#64748b",
    letterSpacing: 0.3,
    lineHeight: 14,
    textTransform: "uppercase",
  },
  logoIcon: {
    backgroundColor: C.blue,
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    boxShadow: "0 2px 8px rgba(10, 69, 181, 0.22)",
  },
  topNavRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#f8fafc",
    paddingVertical: 4,
    paddingHorizontal: 6,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "#f1f5f9",
  },
  topNavItem: {
    paddingVertical: 7,
    paddingHorizontal: 16,
    borderRadius: 20,
  },
  topNavItemActive: {
    backgroundColor: "white",
    boxShadow: "0 1px 4px rgba(0,0,0,0.06)",
  },
  topNavText: {
    fontFamily: font,
    fontSize: 13.5,
    fontWeight: "600",
    color: "#64748b",
  },
  topNavTextActive: {
    color: C.blue,
    fontWeight: "700",
  },
  topPostBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: C.blue,
    paddingVertical: 8,
    paddingHorizontal: 18,
    borderRadius: 20,
    boxShadow: "0 2px 8px rgba(10, 69, 181, 0.22)",
  },
  topPostBtnText: {
    fontFamily: font,
    fontSize: 13,
    fontWeight: "700",
    color: "white",
  },
  topProfileBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 4,
    paddingLeft: 4,
    paddingRight: 10,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    backgroundColor: "white",
  },
  avatarSmall: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: C.blue,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarSmallText: {
    fontWeight: "800",
    color: "white",
    fontSize: 13,
  },
  topProfileName: {
    fontFamily: font,
    fontSize: 13,
    fontWeight: "600",
    color: "#0f172a",
  },
  heroContainer: {
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 24,
    padding: 34,
    gap: 20,
    boxShadow: "0 4px 20px rgba(11,27,63,0.04)",
  },
  heroBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  heroBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#eff6ff",
    borderWidth: 1,
    borderColor: "#dbeafe",
    borderRadius: 20,
    paddingVertical: 4,
    paddingHorizontal: 12,
  },
  heroBadgeText: {
    fontFamily: font,
    fontSize: 11.5,
    fontWeight: "800",
    color: C.blue,
    letterSpacing: 0.6,
  },
  heroHeading: {
    fontFamily: fontDisplay,
    fontSize: 34,
    fontWeight: "800",
    color: C.ink,
    letterSpacing: -0.8,
    lineHeight: 42,
  },
  heroSubheading: {
    fontFamily: font,
    fontSize: 16,
    lineHeight: 26,
    color: "#475569",
    fontWeight: "500",
    letterSpacing: -0.15,
  },
  searchConsole: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
    borderRadius: 22,
    padding: 7,
    shadowColor: "#0B1B3F",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.05,
    shadowRadius: 18,
    elevation: 3,
    ...Platform.select({
      web: {
        boxShadow: "0 10px 30px -4px rgba(11, 27, 63, 0.08), 0 2px 8px rgba(11, 27, 63, 0.03)",
      },
    }),
  },
  searchSegmentLocation: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 16,
    minWidth: 190,
    backgroundColor: "transparent",
  },
  searchSegmentFocused: {
    backgroundColor: "#F8FAFC",
  },
  searchSegmentIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: "#EFF6FF",
    alignItems: "center",
    justifyContent: "center",
  },
  searchSegmentLabel: {
    fontFamily: font,
    fontSize: 10,
    fontWeight: "800",
    color: "#64748B",
    letterSpacing: 0.7,
    marginBottom: 2,
  },
  searchSegmentValue: {
    fontFamily: font,
    fontSize: 13.5,
    fontWeight: "700",
    color: C.ink,
  },
  searchDivider: {
    width: 1.5,
    height: 36,
    backgroundColor: "#E2E8F0",
    marginHorizontal: 4,
  },
  searchSegmentInput: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: "transparent",
  },
  searchTextInput: {
    fontFamily: font,
    fontSize: 14.5,
    fontWeight: "600",
    color: "#0B1B3F",
    padding: 0,
    margin: 0,
    height: 24,
    borderWidth: 0,
    outlineWidth: 0 as any,
    outlineStyle: "none" as any,
    outlineColor: "transparent" as any,
    backgroundColor: "transparent",
  },
  searchClearBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },
  searchSubmitBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#0A45B5",
    paddingVertical: 13,
    paddingHorizontal: 26,
    borderRadius: 16,
    shadowColor: "#0A45B5",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 3,
    ...Platform.select({
      web: {
        boxShadow: "0 4px 14px rgba(10, 69, 181, 0.28)",
      },
    }),
  },
  searchSubmitBtnText: {
    fontFamily: font,
    fontSize: 14,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  categoryPillsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    alignItems: "center",
  },
  categoryPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  categoryPillActive: {
    backgroundColor: C.blue,
    borderColor: C.blue,
  },
  categoryPillText: {
    fontFamily: font,
    fontSize: 13,
    fontWeight: "600",
    color: "#475569",
  },
  categoryPillTextActive: {
    color: "white",
    fontWeight: "700",
  },
  heroTrustStrip: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 14,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
  },
  trustItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  trustItemText: {
    fontFamily: font,
    fontSize: 12.5,
    fontWeight: "500",
    color: "#64748b",
  },
  trustDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#cbd5e1",
  },
  scroll: { padding: 20, paddingBottom: 40 },
  content: { width: "100%", maxWidth: 1180, alignSelf: "center", gap: 22 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  between: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 16 },
  h1: { fontFamily: fontDisplay, fontSize: 26, fontWeight: "600", color: C.ink, letterSpacing: -0.45 },
  h2: { fontFamily: fontDisplay, fontSize: 21, fontWeight: "600", color: C.ink, letterSpacing: -0.35 },
  muted: { fontFamily: font, fontSize: 13, lineHeight: 19, color: "#64748b", fontWeight: "500" },
  small: { fontFamily: font, fontSize: 12.5, lineHeight: 18, color: "#64748b", fontWeight: "500" },
  body: { fontFamily: font, fontSize: 14.5, lineHeight: 23, color: "#334155", fontWeight: "400" },
  fieldLabel: {
    fontFamily: font,
    fontSize: 13,
    fontWeight: "700",
    color: C.ink,
  },
  button: {
    minHeight: 48,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 999,
    backgroundColor: "#14263E",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  secondary: {
    backgroundColor: "#FFF1C0",
    borderWidth: 1,
    borderColor: "rgba(232, 174, 0, 0.35)",
  },
  buttonText: {
    fontFamily: font,
    fontSize: 14,
    fontWeight: "800",
    color: "#FCC61C",
  },
  input: {
    fontFamily: font,
    minHeight: 48,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: "white",
    fontSize: 15,
    color: C.ink,
  },
  hero: {
    padding: 28,
    gap: 18,
    borderRadius: 24,
    backgroundColor: "#14263E",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  heroTitle: {
    fontFamily: fontDisplay,
    fontSize: 42,
    fontWeight: "600",
    color: C.ink,
    letterSpacing: -0.9,
  },
  tag: {
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
    backgroundColor: "#FFF1C0",
  },
  tagText: { fontFamily: fontMono, fontSize: 11.5, fontWeight: "800", letterSpacing: 0.2, color: "#14263E" },
  typeChip: {
    padding: 14,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 16,
    backgroundColor: "white",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  panel: {
    padding: 24,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: "white",
    gap: 16,
    ...Platform.select({
      web: { boxShadow: "0 1px 0 rgba(20,38,62,.04), 0 16px 34px -20px rgba(20,38,62,.24)" },
    }),
  },
  card: {
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.06)",
    borderRadius: 22,
    overflow: "hidden",
    ...Platform.select({
      web: { boxShadow: "0 1px 0 rgba(20,38,62,.04), 0 16px 34px -20px rgba(20,38,62,.3)" },
    }),
  },
  photo: { height: 186, backgroundColor: "#E9E4D5" },
  placeholder: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#E9E4D5",
  },
  imageTags: { position: "absolute", top: 12, left: 12 },
  cardBody: { padding: 15, gap: 6 },
  price: { fontFamily: fontNumeric, fontSize: 21, fontWeight: "800", color: C.ink, letterSpacing: -0.4 },
  cardTitle: {
    fontFamily: font,
    fontSize: 15.5,
    lineHeight: 21,
    fontWeight: "700",
    color: C.ink,
  },
  link: { fontSize: 14, fontWeight: "800", color: C.ink },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#FFF1C0",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { fontWeight: "800", color: "#14263E", fontSize: 17 },
  nav: {
    minHeight: 76,
    paddingBottom: Platform.OS === "web" ? 10 : 22,
    paddingTop: 9,
    flexDirection: "row",
    backgroundColor: "white",
    borderTopWidth: 1,
    borderColor: C.line,
    justifyContent: "center",
  },
  navItem: {
    flex: 1,
    maxWidth: 180,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  navText: { fontSize: 11, fontWeight: "700", color: C.muted },
  postCircle: {
    height: 52,
    width: 52,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FCC61C",
    borderWidth: 4,
    borderColor: C.bg,
  },
  error: {
    padding: 14,
    borderRadius: 12,
    backgroundColor: "#fff0f2",
    color: "#a8193c",
    fontSize: 14,
  },
  map: {
    height: 420,
    borderRadius: 22,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: C.line,
  },
  spec: {
    minWidth: 140,
    flex: 1,
    padding: 16,
    backgroundColor: C.bg,
    borderRadius: 14,
    gap: 6,
  },
  chatArea: { gap: 16, minHeight: 260 },
  bubble: { maxWidth: "85%", padding: 16, borderRadius: 18, gap: 7 },
  mine: {
    alignSelf: "flex-end",
    backgroundColor: "#dce9ff",
    borderBottomRightRadius: 4,
  },
  theirs: {
    alignSelf: "flex-start",
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: C.line,
    borderBottomLeftRadius: 4,
  },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: C.blue },
  history: { padding: 12, borderLeftWidth: 3, borderColor: C.line, gap: 4 },
  progress: { flexDirection: "row", gap: 6 },
  progressPart: {
    height: 5,
    flex: 1,
    borderRadius: 5,
    backgroundColor: C.line,
  },
});
