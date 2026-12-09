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
  resolveSearchAddress,
  type AddressCandidate,
} from "../src/services/addressSearch";
import api, { authService } from "../src/services/authService";
import { dealService } from "../src/services/dealService";
import { inquiryService } from "../src/services/inquiryService";
import { prepareUpload } from "../src/services/prepareUpload";
import { fetchRegionCounts } from "../src/services/regionService";
import { userService } from "../src/services/userService";
import { useAuthStore } from "../src/store/authStore";
import type { Deal } from "../src/types/deal.types";
import { dashboardRoutes } from "../src/utils/accountRoutes";
import { validMapPoint, type MapFocus, type MapPoint } from "../src/utils/nativeMapHtml";
import AppHeader from "./AppHeader";
import GovernmentDisclaimerCard from "./GovernmentDisclaimerCard";
import MapParcelPicker, { LatLngPoint } from "./MapParcelPicker";
import PropertyImage from "./PropertyImage";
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

const money = (n: number) =>
  `₹${n >= 10000000 ? (n / 10000000).toFixed(2) + " Cr" : n >= 100000 ? (n / 100000).toFixed(1) + " Lakh" : Number(n || 0).toLocaleString("en-IN")}`;
const label = (p: any) =>
  p.title || `${p.type} in ${p.location?.district || ""}`;
const errorText = (e: any) =>
  e?.response?.data?.message ||
  e?.response?.data?.error ||
  e?.message ||
  "Please retry.";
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
function useData(path: string | null, deps: any[] = []) {
  const [data, setData] = useState<any>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false),
    [nextCursor, setNextCursor] = useState("");
  const retryTimeoutRef = useRef<any>(null);

  const refresh = useCallback(async (isRetry = false) => {
    if (!path) return;
    if (!isRetry) setLoading(true);
    setError("");
    try {
      const response = await api.get(path);
      setData(response.data);
      setNextCursor(response.headers["x-next-cursor"] || "");
    } catch (e: any) {
      const msg = errorText(e);
      // Auto-retry once after 1.5s if temporary startup or network glitch
      if (!isRetry && (msg === "Network Error" || e?.response?.status === 503)) {
        if (retryTimeoutRef.current) clearTimeout(retryTimeoutRef.current);
        retryTimeoutRef.current = setTimeout(() => {
          void refresh(true);
        }, 1500);
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  }, [path, ...deps]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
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
    setLoading(true);
    try {
      const response = await api.get(
        path +
        (path.includes("?") ? "&" : "?") +
        "cursor=" +
        encodeURIComponent(nextCursor),
      );
      setData((old: any[]) => [
        ...old,
        ...response.data.filter(
          (p: any) => !old.some((item) => item._id === p._id),
        ),
      ]);
      setNextCursor(response.headers["x-next-cursor"] || "");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  };
  return { data, error, loading, refresh: () => refresh(false), setData, nextCursor, loadMore };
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
      <AppHeader showBack={back} />

      <ScrollView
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
  style,
}: any) {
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
            gap: 14,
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
          style={{
            width: 138,
            height: 124,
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

        <View style={{ flex: 1, minWidth: 0, justifyContent: "space-between", paddingVertical: 1 }}>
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
              <Text style={{ fontFamily: font, fontSize: 12.5, fontWeight: "600", color: "rgba(20, 38, 62, 0.62)" }} numberOfLines={1}>
                {p.location?.district}, {p.location?.state || "Bihar"}
              </Text>
            </View>
          </View>

          <View style={{ gap: 2, marginTop: 6 }}>
            <Text style={{ fontFamily: font, fontSize: 19, fontWeight: "800", color: "#14263E", letterSpacing: -0.4 }}>
              {money(p.price)}
            </Text>
            <Text style={{ fontFamily: font, fontSize: 12, fontWeight: "700", color: "rgba(20, 38, 62, 0.58)" }}>
              {typeLabel}
              {areaSqFt > 0 ? ` · ${areaSqFt.toLocaleString("en-IN")} sq.ft` : ""}
              {p.negotiable ? " · Negotiable" : ""}
            </Text>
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
              backgroundColor: "rgba(255, 255, 255, 0.96)",
              paddingHorizontal: 9,
              paddingVertical: 4,
              borderRadius: 999,
              ...Platform.select({ web: { boxShadow: "0 2px 8px rgba(20,38,62,0.14)" } }),
            }}
          >
            <Icon name="verified-user" size={13} color="#0B8A3E" />
            <Text style={{ fontFamily: font, fontSize: 12, fontWeight: "800", color: "#0B8A3E" }}>
              Verified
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
                backgroundColor: "#FCC61C",
                paddingHorizontal: 12,
                paddingVertical: 5,
                borderRadius: 999,
              }}
            >
              <Text style={{ fontFamily: fontMono, fontSize: 12, fontWeight: "800", letterSpacing: 0.1, color: "#14263E" }}>
                0% Brokerage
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
              {areaSqFt > 0 ? `${areaSqFt.toLocaleString("en-IN")} sq.ft` : "Verified"}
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
  emptyTitle?: string;
  emptyText?: string;
}) {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const scrollRef = useRef<ScrollView>(null);
  const scrollOffset = useRef(0);
  const [containerWidth, setContainerWidth] = useState(0);
  const [contentWidth, setContentWidth] = useState(0);

  const cardWidth = width > 1100 ? 372 : width > 768 ? 330 : 292;
  const gap = 22;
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

    if (scrollRef.current) {
      if (typeof (scrollRef.current as any).scrollTo === "function") {
        (scrollRef.current as any).scrollTo({ x: target, animated: true });
      } else {
        const node = (scrollRef.current as any)?.getScrollableNode?.() || scrollRef.current;
        if (node && typeof node.scrollTo === "function") {
          node.scrollTo({ left: target, behavior: "smooth" });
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
            {headerRight || (
              <ViewAllPill onPress={() => router.push("/search")} />
            )}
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
          {/* Floating Left Slide Button */}
          {canScrollLeft && (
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
          {canScrollRight && (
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
  const [popularHovered, setPopularHovered] = useState(false);
  const [popularViewportW, setPopularViewportW] = useState(0);
  const [popularTrackW, setPopularTrackW] = useState(0);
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
          if (parsed.district && parsed.district.toLowerCase() !== "rps" && !locationInput) {
            setLocationInput(parsed.district);
          }
        }
      })
      .catch(() => { });
  }, [user?.id]);

  useEffect(() => {
    loadPreferences();
  }, [loadPreferences]);

  useFocusEffect(
    useCallback(() => {
      loadPreferences();
      setRefreshSeed(Date.now());
    }, [loadPreferences])
  );

  const saveInterest = (newDistrict?: string, newType?: string) => {
    const dist = newDistrict && newDistrict.toLowerCase() !== "all bihar" ? newDistrict : "";
    const pType = newType || "";
    const recentDistricts = Array.from(
      new Set([dist, ...(prefs.recentDistricts || [])])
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

  const handleSearch = async () => {
    setHomeDropdownOpen(false);
    const cleanQ = query.trim();
    const cleanLoc = locationInput.trim();
    const hasLocFilter =
      Boolean(cleanLoc) &&
      cleanLoc.toLowerCase() !== "all bihar" &&
      cleanLoc.toLowerCase() !== "explore all bihar";
    const params: Record<string, string> = {};
    if (cleanQ) params.q = cleanQ;
    if (hasLocFilter) {
      params.district = cleanLoc;
      saveInterest(cleanLoc, type);
    }
    if (type) {
      params.type = type;
      saveInterest(hasLocFilter ? cleanLoc : cleanQ, type);
    }

    if (
      homeNearby &&
      homePickedRef.current &&
      homePickedRef.current.query.trim().toLowerCase() === cleanQ.toLowerCase()
    ) {
      params.nearLat = String(homeNearby.lat);
      params.nearLng = String(homeNearby.lng);
      params.zoom = String(homeNearby.zoom);
      if (homeNearby.label) params.nearLabel = homeNearby.label;
      delete params.district;
    } else if (cleanQ.length >= 2) {
      const resolveInput =
        hasLocFilter && !cleanQ.toLowerCase().includes(cleanLoc.toLowerCase())
          ? `${cleanQ}, ${cleanLoc}`
          : cleanQ;
      homeResolveControllerRef.current?.abort();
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
          params.district = resolution.query;
          params.nearLat = String(resolution.focus.lat);
          params.nearLng = String(resolution.focus.lng);
          params.zoom = String(resolution.focus.zoom);
          if (resolution.focus.label) params.nearLabel = resolution.focus.label;
          params.nearKind = "region";
        } else if (resolution.kind === "nearby") {
          params.nearLat = String(resolution.focus.lat);
          params.nearLng = String(resolution.focus.lng);
          params.zoom = String(resolution.focus.zoom);
          if (resolution.focus.label) params.nearLabel = resolution.focus.label;
          delete params.district;
        }
      } catch {
        // Fallback to standard param navigation if geocoding fails.
      } finally {
        if (!controller.signal.aborted) setResolvingHomeSearch(false);
      }
    }

    router.push({
      pathname: "/search",
      params,
    } as any);
  };

  const onSelectHomeSuggestion = async (candidate: AddressCandidate) => {
    setHomeDropdownOpen(false);
    setFocusedField(null);
    setResolvingHomeSearch(true);
    homeResolveControllerRef.current?.abort();
    const controller = new AbortController();
    homeResolveControllerRef.current = controller;
    try {
      const resolved = await ensureCandidateCoordinates(candidate, controller.signal);
      if (controller.signal.aborted) return;
      if (resolved.kind === "district" || resolved.kind === "state") {
        const distName = resolved.kind === "state" ? "" : resolved.district || resolved.mainText;
        setHomeNearby(undefined);
        setQuery("");
        setLocationInput(distName);
        homePickedRef.current = null;
        if (distName) saveInterest(distName, type);
      } else {
        setQuery(resolved.fullLabel);
        if (hasValidCoords(resolved)) {
          const nextFocus: MapFocus = {
            lat: resolved.lat,
            lng: resolved.lng,
            zoom: resolved.kind === "pincode" ? 13.5 : 14.5,
            label: resolved.mainText,
          };
          setHomeNearby(nextFocus);
          setLocationInput("");
          homePickedRef.current = { query: resolved.fullLabel, candidate: resolved };
        } else {
          setHomeNearby(undefined);
          if (resolved.district) setLocationInput(resolved.district);
        }
        saveInterest(resolved.fullLabel, type);
      }
    } finally {
      if (!controller.signal.aborted) setResolvingHomeSearch(false);
    }
  };

  const hasActiveSearch = Boolean(
    homeNearby ||
    query.trim() ||
    (locationInput.trim() && locationInput.trim().toLowerCase() !== "all bihar") ||
    type
  );

  const activeDistrictParam =
    locationInput.trim() && locationInput.trim().toLowerCase() !== "all bihar"
      ? locationInput.trim()
      : "";

  const liveSearchResults = useData(
    hasActiveSearch
      ? `/properties/search?limit=12&q=${encodeURIComponent(homeNearby ? "" : query.trim())}${!homeNearby && activeDistrictParam ? "&district=" + encodeURIComponent(activeDistrictParam) : ""
      }${type ? "&type=" + type : ""}${homeNearby ? `&nearLat=${homeNearby.lat.toFixed(4)}&nearLng=${homeNearby.lng.toFixed(4)}` : ""
      }`
      : null,
    [query, activeDistrictParam, type, homeNearby?.lat, homeNearby?.lng]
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
    const lookupQuery =
      activeDistrictParam && !clean.toLowerCase().includes(activeDistrictParam.toLowerCase())
        ? `${clean}, ${activeDistrictParam}`
        : clean;
    const controller = new AbortController();
    let active = true;
    const timer = setTimeout(() => {
      setHomeSuggesting(true);
      void fetchAddressAvailability(lookupQuery, {
        type: (type || undefined) as any,
        signal: controller.signal,
        propertyPoints: homeKnownPointsRef.current,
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
    }, 400);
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

  const popularOverflow = Math.max(0, Math.ceil(popularTrackW - popularViewportW));
  const popularSlideShift = popularOverflow > 2 ? Math.min(popularOverflow, 140) : 0;

  const popularDistrictPills = popularDistricts.map((d) => {
    const isSelected =
      (d === "All Bihar" && (!locationInput || locationInput.toLowerCase() === "all bihar")) ||
      locationInput.toLowerCase() === d.toLowerCase();
    return (
      <Pressable
        key={d}
        onPress={() => {
          const nextVal = d === "All Bihar" ? "" : d;
          setHomeNearby(undefined);
          homePickedRef.current = null;
          setHomeDropdownOpen(false);
          setLocationInput(nextVal);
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
          paddingTop: isMobile ? 28 : 42,
          paddingBottom: isMobile ? 76 : 94,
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
            <View style={{ flex: 1, minWidth: 0, maxWidth: showHeroShowcase ? 700 : "100%", gap: 18 }}>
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
                  paddingHorizontal: 13,
                  paddingVertical: 6,
                  borderRadius: 999,
                }}
              >
                <Icon name="verified-user" size={14} color="#FCC61C" />
                <Text style={{ fontFamily: font, fontSize: 12.5, fontWeight: "700", color: "#FCC61C" }}>
                  {user
                    ? `Hello, ${user.name.split(" ")[0]} · Verified owner-to-buyer marketplace`
                    : "India's verified owner-to-buyer marketplace"}
                </Text>
              </View>

              {/* Editorial Fraunces Hero Headline */}
              <View style={{ gap: 10 }}>
                <Text
                  style={{
                    fontFamily: fontDisplay,
                    fontSize: isMobile ? 34 : 48,
                    lineHeight: isMobile ? 38 : 52,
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
                  No brokers. No commission. Every owner and listing submission is platform-reviewed before going live.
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
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{
                    flexDirection: "row",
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
                        onPress={() => {
                          const next = active && id !== "" ? "" : id;
                          setType(next);
                          if (next) saveInterest(locationInput, next);
                          setRefreshSeed(Date.now());
                        }}
                        style={{
                          paddingHorizontal: 14,
                          paddingVertical: 7,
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
                        onChangeText={setLocationInput}
                        onFocus={() => setFocusedField("location")}
                        onBlur={() => setFocusedField(null)}
                        style={[s.searchTextInput, { fontSize: 13.5, height: 22 }]}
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
                        style={[s.searchTextInput, { fontSize: 13.5, height: 22 }]}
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

              {/* Single-Line Quick Popular Bihar Districts Static + Hover-Peek Strip */}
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
                <View
                  testID={popularSlideShift > 0 || popularViewportW === 0 ? "popular-marquee-viewport" : undefined}
                  onLayout={(e) => {
                    const nextW = e.nativeEvent.layout.width;
                    setPopularViewportW((prev) => (Math.abs(prev - nextW) > 1 ? nextW : prev));
                  }}
                  {...(Platform.OS === "web"
                    ? ({
                      onMouseEnter: () => setPopularHovered(true),
                      onMouseLeave: () => setPopularHovered(false),
                    } as any)
                    : {})}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    overflow: "hidden",
                  }}
                >
                  <View
                    testID="popular-marquee-track"
                    onLayout={(e) => {
                      const nextW = e.nativeEvent.layout.width;
                      setPopularTrackW((prev) => (Math.abs(prev - nextW) > 1 ? nextW : prev));
                    }}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 7,
                      paddingRight: 10,
                      ...Platform.select({
                        web: {
                          transition: "transform 0.48s cubic-bezier(0.22, 1, 0.36, 1)",
                          transform: [{ translateX: popularHovered && popularSlideShift > 0 ? -popularSlideShift : 0 }],
                        } as any,
                      }),
                    }}
                  >
                    {popularDistrictPills}
                  </View>
                </View>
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
                          backgroundColor: "rgba(255,255,255,0.96)",
                          paddingHorizontal: card.badgePadH,
                          paddingVertical: 3,
                          borderRadius: 999,
                        }}
                      >
                        <Icon name="verified-user" size={card.badgeIconSize} color="#0B8A3E" />
                        <Text
                          style={{
                            fontFamily: font,
                            fontSize: card.badgeFontSize,
                            fontWeight: "800",
                            color: "#0B8A3E",
                          }}
                        >
                          Verified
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
            marginTop: isMobile ? -38 : -46,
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
            { icon: "verified-user", stat: "KYC Checked", desc: "Verified owners" },
            { icon: "bolt", stat: "₹0", desc: "Brokerage, always" },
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
                gap: isMobile ? 8 : 12,
                paddingHorizontal: isMobile ? 10 : isDesktop ? 14 : 18,
                paddingVertical: isDesktop ? 6 : 14,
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
        <View style={[wrapContainer, { marginTop: 36 }]}>
          <PropertySlideRow
            eyebrow="LIVE RESULTS"
            title="Search Results"
            badge={`${liveSearchResults.data?.length ?? 0} Found`}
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
                    setQuery("");
                    setLocationInput("");
                    setType("");
                    setHomeNearby(undefined);
                    homePickedRef.current = null;
                    setHomeDropdownOpen(false);
                    setHomeSuggestions([]);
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
                <ViewAllPill onPress={() => void handleSearch()} labelText="Open in Map" />
              </View>
            }
          />
        </View>
      )}

      {/* ═══════════════════════════════════════════════════════════════
          4. BROWSE BY TYPE (6 Interactive Property Cards)
      ═══════════════════════════════════════════════════════════════ */}
      <View style={[wrapContainer, { marginTop: isMobile ? 36 : 52, gap: 20 }]}>
        <SectionHeading
          eyebrow="BROWSE BY TYPE"
          title="What are you looking for?"
          right={<ViewAllPill onPress={() => router.push("/search")} />}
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
            const cardBasis = width >= 1020 ? "15.2%" : isTablet ? "31.2%" : "47%";
            return (
              <Pressable
                key={cat.title}
                onPress={() => {
                  const nextType = cat.id === "" ? "" : isSelected ? "" : cat.id;
                  setType(nextType);
                  if (nextType) saveInterest(locationInput, nextType);
                  setRefreshSeed(Date.now());
                }}
                style={({ hovered }: any) => [
                  {
                    flexGrow: 1,
                    flexBasis: cardBasis as any,
                    minWidth: 136,
                    backgroundColor: isSelected ? "#14263E" : "#FFFFFF",
                    borderRadius: 18,
                    paddingVertical: 18,
                    paddingHorizontal: 12,
                    alignItems: "center",
                    gap: 9,
                    borderWidth: 1,
                    borderColor: isSelected
                      ? "#14263E"
                      : hovered
                        ? "rgba(252, 198, 28, 0.7)"
                        : "rgba(20, 38, 62, 0.06)",
                    ...Platform.select({
                      web: {
                        boxShadow: hovered
                          ? "0 1px 0 rgba(20,38,62,.05), 0 22px 38px -18px rgba(20,38,62,.34)"
                          : "0 1px 0 rgba(20,38,62,.04), 0 12px 26px -18px rgba(20,38,62,.24)",
                        transition: "transform 0.22s cubic-bezier(.2,.7,.2,1), box-shadow 0.22s, border-color 0.22s",
                        ...(hovered ? { transform: [{ translateY: -3 }] } : {}),
                      } as any,
                    }),
                  },
                ]}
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
                    color: isSelected ? "#FCC61C" : "rgba(20, 38, 62, 0.52)",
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
      <View style={[wrapContainer, { marginTop: isMobile ? 40 : 56, gap: 20 }]}>
        <SectionHeading
          eyebrow="RECOMMENDED"
          title="Homes picked for you"
          sub={
            activeDistrictParam || prefs.district
              ? `Based on what you explored in ${activeDistrictParam || prefs.district} and nearby.`
              : "Inspired by verified searches and top owner listings."
          }
          right={
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: isMobile ? "space-between" : "flex-end",
                width: isMobile ? "100%" : undefined,
                gap: 12,
              }}
            >
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Refresh recommendations"
                onPress={() => setRefreshSeed(Date.now())}
                style={sSlide.headerRefreshBtn}
                activeOpacity={0.75}
              >
                <MaterialIcons name="refresh" size={15} color="#14263E" />
                <Text style={sSlide.headerRefreshText}>Refresh</Text>
              </TouchableOpacity>
              <ViewAllPill onPress={() => router.push("/search")} />
            </View>
          }
        />

        {personal.loading ? (
          <ActivityIndicator color="#14263E" style={{ padding: 28 }} />
        ) : personal.error ? (
          <ErrorBox text={personal.error} onRetry={personal.refresh} />
        ) : !recommendedList.length ? (
          <Empty
            title="Properties are on their way"
            text="Verified recommendations will appear here as listings match your criteria."
          />
        ) : isDesktop ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 20 }}>
            {recommendedList.map((p: any) => (
              <View key={p._id} style={{ width: "31.7%", minWidth: 290, flexGrow: 1 }}>
                <PropertyCard property={p} style={{ flex: 1 }} />
              </View>
            ))}
          </View>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 16, paddingVertical: 6 }}>
            {recommendedList.map((p: any) => (
              <View key={p._id} style={{ width: 284 }}>
                <PropertyCard property={p} style={{ flex: 1 }} />
              </View>
            ))}
          </ScrollView>
        )}
      </View>

      {/* ═══════════════════════════════════════════════════════════════
          6. HOW IT WORKS ("Buy direct in three steps")
      ═══════════════════════════════════════════════════════════════ */}
      <View style={[wrapContainer, { marginTop: isMobile ? 44 : 62, gap: 22 }]}>
        <SectionHeading
          eyebrow="HOW IT WORKS"
          title="Buy direct in three steps"
        />

        <View
          style={{
            flexDirection: isDesktop ? "row" : "column",
            gap: 20,
            paddingTop: 14,
          }}
        >
          {[
            {
              step: "1",
              icon: "search",
              title: "Search verified homes",
              desc: "Browse listings posted directly by owners, reviewed by our moderation team before publication.",
            },
            {
              step: "2",
              icon: "chat-bubble-outline",
              title: "Talk to your advisor",
              desc: "A dedicated MalikSe advisor screens submitted documents, handles questions, and coordinates site visits where applicable.",
            },
            {
              step: "3",
              icon: "verified-user",
              title: "Close with zero brokerage",
              desc: "Connect directly with owners—zero middlemen and independent due diligence guidance at every step.",
            },
          ].map((item) => (
            <View
              key={item.step}
              style={{
                flex: isDesktop ? 1 : undefined,
                width: isDesktop ? undefined : "100%",
                backgroundColor: "#FFFFFF",
                borderRadius: 20,
                padding: isMobile ? 18 : 22,
                paddingTop: isMobile ? 24 : 28,
                borderWidth: 1,
                borderColor: "rgba(20, 38, 62, 0.06)",
                position: "relative",
                ...Platform.select({
                  web: { boxShadow: "0 1px 0 rgba(20,38,62,.04), 0 14px 28px -18px rgba(20,38,62,.24)" },
                }),
              }}
            >
              {/* Numbered Badge Overlapping Top-Left */}
              <View
                style={{
                  position: "absolute",
                  top: -16,
                  left: 22,
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  backgroundColor: "#14263E",
                  borderWidth: 3,
                  borderColor: "#F7F4EC",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ fontFamily: fontNumeric, fontSize: 15, fontWeight: "800", color: "#FCC61C" }}>
                  {item.step}
                </Text>
              </View>

              <View
                style={{
                  width: 46,
                  height: 46,
                  borderRadius: 14,
                  backgroundColor: "#FFF1C0",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name={item.icon} size={23} color="#14263E" />
              </View>

              <Text
                style={{
                  fontFamily: fontDisplay,
                  fontSize: 21,
                  lineHeight: 26,
                  fontWeight: "600",
                  letterSpacing: -0.3,
                  color: "#14263E",
                  marginTop: 14,
                }}
              >
                {item.title}
              </Text>
              <Text
                style={{
                  fontFamily: font,
                  fontSize: 13.5,
                  lineHeight: 21,
                  fontWeight: "500",
                  color: "rgba(20, 38, 62, 0.65)",
                  marginTop: 6,
                }}
              >
                {item.desc}
              </Text>
            </View>
          ))}
        </View>
      </View>

      {/* ═══════════════════════════════════════════════════════════════
          7. WHY MALIKSE (Full-Bleed Dark Navy Showcase Section)
      ═══════════════════════════════════════════════════════════════ */}
      <View
        style={{
          marginTop: isMobile ? 36 : 64,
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
              gap: isDesktop ? 42 : 22,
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
              style={{
                fontFamily: fontDisplay,
                fontSize: isMobile ? 27 : 38,
                lineHeight: isMobile ? 32 : 43,
                fontWeight: "600",
                color: "#FFFFFF",
                letterSpacing: -0.6,
              }}
            >
              {isMobile ? "Trust is built into every listing." : "Trust is built into\nevery listing."}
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
              Property fraud is the biggest fear in Indian real estate. We check the person and the paperwork before anything goes live.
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

          {/* Right 2x2 Glassmorphic Feature Grid (2-col balanced grid on mobile too) */}
          <View
            style={
              isDesktop
                ? { flex: 1, flexDirection: "row", flexWrap: "wrap", gap: 14 }
                : { width: "100%", flexDirection: "row", flexWrap: "wrap", gap: isMobile ? 10 : 14 }
            }
          >
            {[
              { icon: "badge", title: "Owner KYC", desc: "Identity & ownership matched for every seller." },
              { icon: "description", title: "Document check", desc: "Review team screens owner-submitted documents before listing." },
              { icon: "support-agent", title: "Advisor on call", desc: "One assigned advisor per property, start to finish." },
              { icon: "bolt", title: "Zero brokerage", desc: "Save lakhs in commission on every direct deal." },
            ].map((feat) => (
              <View
                key={feat.title}
                style={{
                  width: "47.5%",
                  minWidth: isMobile ? 142 : 200,
                  flexGrow: 1,
                  backgroundColor: "rgba(255, 255, 255, 0.07)",
                  borderWidth: 1,
                  borderColor: "rgba(255, 255, 255, 0.14)",
                  borderRadius: isMobile ? 16 : 20,
                  padding: isMobile ? 13 : 18,
                  gap: isMobile ? 6 : 8,
                }}
              >
                <View
                  style={{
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
                <Text style={{ fontFamily: font, fontSize: isMobile ? 14 : 15.5, fontWeight: "800", color: "#FFFFFF" }}>
                  {feat.title}
                </Text>
                <Text style={{ fontFamily: font, fontSize: isMobile ? 12 : 13, lineHeight: isMobile ? 17 : 19, fontWeight: "500", color: "rgba(255, 255, 255, 0.68)" }}>
                  {feat.desc}
                </Text>
              </View>
            ))}
          </View>
        </View>
      </View>

      {/* ═══════════════════════════════════════════════════════════════
          8. FOR OWNERS CTA BANNER ("List your property free.")
      ═══════════════════════════════════════════════════════════════ */}
      <View style={[wrapContainer, { marginTop: isMobile ? 40 : 56 }]}>
        <View
          style={{
            backgroundColor: "#FCC61C",
            borderRadius: 26,
            paddingHorizontal: isMobile ? 22 : 42,
            paddingVertical: isMobile ? 28 : 38,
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
                fontSize: isMobile ? 30 : 38,
                lineHeight: isMobile ? 34 : 42,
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
              Reach verified buyers across Bihar. No brokers, no commission, and an advisor to handle every enquiry.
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
      <View style={[wrapContainer, { marginTop: isMobile ? 40 : 56, gap: 20 }]}>
        <SectionHeading
          eyebrow={activeDistrictParam ? `NEW IN ${activeDistrictParam.toUpperCase()}` : "NEW LISTINGS"}
          title="Fresh on the market"
          sub="Recently verified and published."
          right={<ViewAllPill onPress={() => router.push("/search")} />}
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
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}>
            {newPropertiesList.map((p: any) => (
              <View key={p._id} style={{ width: isDesktop ? "48.8%" : "100%", flexGrow: 1 }}>
                <PropertyCard property={p} horizontal freshTag="New" />
              </View>
            ))}
          </View>
        )}
      </View>

      {/* ═══════════════════════════════════════════════════════════════
          10. TRENDING PROPERTIES (Horizontal Carousel)
      ═══════════════════════════════════════════════════════════════ */}
      <View style={[wrapContainer, { marginTop: isMobile ? 40 : 56 }]}>
        <PropertySlideRow
          eyebrow="TRENDING THIS WEEK"
          title="Popular properties"
          sub="Most viewed and wishlisted listings right now."
          feed={trending}
          typeFilter={type}
        />
      </View>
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

const DEFAULT_EXPLORE_PROPERTIES: any[] = [
  {
    _id: "demo_patna_1",
    title: "rps residential plot",
    price: 2000000,
    type: "land",
    sellableArea: 1200,
    totalArea: 1200,
    roadWidth: 25,
    location: { district: "patna", state: "Bihar", mauza: "Bailey Road" },
    corridor: "Bailey Road · Patna",
    highlightTag: { label: "Direct Malik", theme: "blue" },
    featureChip: "25ft Road",
    media: { photos: [PROPERTY_IMAGES.plotPatnaAerial] },
    status: "verified",
    badges: { fullyVerified: true },
  },
  {
    _id: "demo_patna_2",
    title: "rps corner land",
    price: 2000000,
    type: "land",
    sellableArea: 1200,
    totalArea: 1200,
    khata: "114",
    cornerPlot: true,
    location: { district: "patna", state: "Bihar", mauza: "Danapur" },
    corridor: "Danapur · Patna",
    highlightTag: { label: "Khata 114", theme: "green" },
    featureChip: "Corner",
    media: { photos: [PROPERTY_IMAGES.plotDanapurField] },
    status: "verified",
    badges: { fullyVerified: true },
  },
  {
    _id: "demo_beg_194",
    title: "Commercial Showroom · Harrakh",
    price: 28700000,
    type: "shop",
    sellableArea: 2750,
    totalArea: 2750,
    roadWidth: 40,
    location: { district: "Begusarai", state: "Bihar", mauza: "Harrakh" },
    corridor: "Harrakh · Begusarai",
    highlightTag: { label: "High ROI", theme: "amber" },
    featureChip: "NH-31 Front",
    media: { photos: [PROPERTY_IMAGES.commercialShop] },
    status: "verified",
    badges: { fullyVerified: true },
  },
  {
    _id: "demo_beg_193",
    title: "4 BHK Duplex Villa · Ratanpur",
    price: 27900000,
    type: "house",
    sellableArea: 2575,
    totalArea: 2575,
    bedrooms: 4,
    location: { district: "Begusarai", state: "Bihar", mauza: "Ratanpur" },
    corridor: "Ratanpur · Begusarai",
    highlightTag: { label: "Furnished", theme: "blue" },
    featureChip: "4 BHK",
    media: { photos: [PROPERTY_IMAGES.duplexHouse] },
    status: "verified",
    badges: { fullyVerified: true },
  },
  {
    _id: "demo_beg_192",
    title: "Modern 3 BHK Residence · Vishnupur",
    price: 27100000,
    type: "flat",
    sellableArea: 2100,
    totalArea: 2100,
    location: { district: "Begusarai", state: "Bihar", mauza: "Vishnupur" },
    corridor: "Vishnupur · Begusarai",
    highlightTag: { label: "RERA Registered", theme: "green" },
    featureChip: "Lift + Parking",
    media: { photos: [PROPERTY_IMAGES.savedVillaHouse] },
    status: "verified",
    badges: { fullyVerified: true },
  },
  {
    _id: "demo_beg_191",
    title: "Walled Residential Plot · Barauni",
    price: 26400000,
    type: "land",
    sellableArea: 4764,
    totalArea: 4764,
    location: { district: "Begusarai", state: "Bihar", mauza: "Barauni" },
    corridor: "Barauni · Begusarai",
    highlightTag: { label: "G+2 Duplex", theme: "blue" },
    featureChip: "Boundary Wall",
    media: { photos: [PROPERTY_IMAGES.savedPlotLand] },
    status: "verified",
    badges: { fullyVerified: true },
  },
  {
    _id: "demo_beg_190",
    title: "Commercial Office Hub · Main Market",
    price: 28800000,
    type: "office",
    sellableArea: 3200,
    totalArea: 3200,
    location: { district: "Begusarai", state: "Bihar", mauza: "Main Market" },
    corridor: "Main Market · Begusarai",
    highlightTag: { label: "GPS Demarcated", theme: "green" },
    featureChip: "Main Market",
    media: { photos: [PROPERTY_IMAGES.commercialOffice] },
    status: "verified",
    badges: { fullyVerified: true },
  },
  {
    _id: "demo_beg_189",
    title: "Prime Retail Corner · Karpuri Chowk",
    price: 28100000,
    type: "shop",
    sellableArea: 1950,
    totalArea: 1950,
    location: { district: "Begusarai", state: "Bihar", mauza: "Karpuri Chowk" },
    corridor: "Karpuri Chowk · Begusarai",
    highlightTag: { label: "Prime Commercial", theme: "blue" },
    featureChip: "Two Sides Open",
    media: { photos: [PROPERTY_IMAGES.commercialOffice] },
    status: "verified",
    badges: { fullyVerified: true },
  },
];

function formatArea(sqft: number, unit: "Kattha" | "Sq.Ft." | "Decimal" | "Bigha", rawProperty?: any) {
  if (unit === "Kattha") {
    if (rawProperty?._id === "demo_beg_191") return "3.5 Kattha";
    const kattha = (sqft || 1200) / 1361.25;
    return `${kattha >= 1 ? kattha.toFixed(1) : kattha.toFixed(2)} Kattha`;
  }
  if (unit === "Decimal") {
    const dec = (sqft || 1200) / 435.6;
    return `${dec.toFixed(1)} Decimal`;
  }
  if (unit === "Bigha") {
    const bigha = (sqft || 1200) / 27225;
    return `${bigha.toFixed(2)} Bigha`;
  }
  return `${(sqft || 1200).toLocaleString("en-IN")} sq ft`;
}

function getCardHighlight(p: any, index: number): { label: string; theme: "blue" | "green" | "amber" } {
  if (p.highlightTag) return p.highlightTag;
  const pTitle = (p.title || "").toLowerCase();
  const pType = (p.type || "").toLowerCase();
  if (p.isDirectOwner || pTitle.includes("direct")) {
    return { label: "Direct Malik", theme: "blue" };
  }
  if (p.khata || pTitle.includes("khata")) {
    return { label: `Khata ${p.khata || "114"}`, theme: "green" };
  }
  if (pType === "shop") {
    return index % 2 === 0 ? { label: "High ROI", theme: "amber" } : { label: "Prime Commercial", theme: "blue" };
  }
  if (pType === "house") {
    return { label: "Furnished", theme: "blue" };
  }
  if (pType === "flat") {
    return { label: "RERA Registered", theme: "green" };
  }
  if (pType === "land") {
    return index % 2 === 0 ? { label: "Direct Malik", theme: "blue" } : { label: "G+2 Duplex", theme: "blue" };
  }
  if (pType === "office") {
    return { label: "GPS Demarcated", theme: "green" };
  }
  return { label: "Direct Malik", theme: "blue" };
}

function getCardFeature(p: any, index: number): string {
  if (p.featureChip) return p.featureChip;
  const pTitle = (p.title || "").toLowerCase();
  const pType = (p.type || "").toLowerCase();
  if (p.cornerPlot || pTitle.includes("corner")) return "Corner";
  if (p.roadWidth) return `${p.roadWidth}ft Road`;
  if (pType === "shop") return index % 2 === 0 ? "NH-31 Front" : "Two Sides Open";
  if (pType === "house") return p.bedrooms ? `${p.bedrooms} BHK` : "4 BHK";
  if (pType === "flat") return "Lift + Parking";
  if (pType === "office") return "Main Market";
  if (pType === "land") return index % 2 === 0 ? "25ft Road" : "Boundary Wall";
  return "25ft Road";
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
    [max, setMax] = useState(""),
    [filter, setFilter] = useState(false),
    [map, setMap] = useState(true),
    [selected, setSelected] = useState<any>(null),
    [submitted, setSubmitted] = useState(String(params.q || params.location || "")),
    [areaUnit, setAreaUnit] = useState<"Kattha" | "Sq.Ft." | "Decimal" | "Bigha">("Kattha"),
    [mapLayer, setMapLayer] = useState<"standard" | "satellite" | "mouza">("standard"),
    [directOnly, setDirectOnly] = useState(false),
    [cornerPlot, setCornerPlot] = useState(false),
    [showBudgetDropdown, setShowBudgetDropdown] = useState(false),
    [detectedDistrict, setDetectedDistrict] = useState<string | null>(null),
    [sortBy, setSortBy] = useState<"recommended" | "price_asc" | "price_desc" | "area_desc" | "newest">("recommended"),
    [showSortDropdown, setShowSortDropdown] = useState(false),
    [visibleLimit, setVisibleLimit] = useState(8),
    [savedMap, setSavedMap] = useState<Record<string, boolean>>({}),
    [compareIds, setCompareIds] = useState<string[]>(["demo_patna_1", "demo_patna_2"]),
    [showCompareModal, setShowCompareModal] = useState(false),
    [showVerifyModal, setShowVerifyModal] = useState(false),
    [verifySuccess, setVerifySuccess] = useState(false),
    [verifyPhone, setVerifyPhone] = useState(user?.mobile || "");

  const [nearby, setNearby] = useState<MapFocus>();
  const [regionFocus, setRegionFocus] = useState<MapFocus>();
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
  const autoResolvedParamRef = useRef("");
  const userEditedQueryRef = useRef(false);
  const latestSuggestionsRef = useRef<{ items: AddressCandidate[]; query: string }>({
    items: [],
    query: "",
  });
  latestSuggestionsRef.current = { items: suggestions, query: suggestionsQuery };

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
    const nearLat = Number(params.nearLat);
    const nearLng = Number(params.nearLng);
    const nearZoom = Number(params.zoom);
    const nearLabel = String(params.nearLabel || qVal || "").trim();
    const nearKind = String(params.nearKind || "").trim();

    setQuery(qVal);
    userEditedQueryRef.current = false;
    if (params.district !== undefined) setDistrict(dVal);
    if (params.type !== undefined) setType(String(params.type || ""));
    setSearchNotice("");

    if (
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
        setDistrict("");
      }
      setSubmitted("");
      autoResolvedParamRef.current = `${qVal}::${dVal}`;
      return;
    }

    if (qVal) {
      const paramKey = `${qVal}::${dVal}`;
      if (autoResolvedParamRef.current === paramKey) return;
      autoResolvedParamRef.current = paramKey;
      const resolveInput =
        dVal && !qVal.toLowerCase().includes(dVal.toLowerCase()) ? `${qVal}, ${dVal}` : qVal;
      const controller = new AbortController();
      setResolvingSearch(true);
      void resolveSearchAddress(resolveInput, {
        signal: controller.signal,
        propertyPoints: knownPointsRef.current,
      })
        .then((resolution) => {
          if (controller.signal.aborted) return;
          if (resolution.kind === "region") {
            setNearby(undefined);
            setRegionFocus(resolution.focus);
            setDistrict(resolution.query);
            setSubmitted("");
            lastPickedRef.current = { query: qVal, candidate: resolution.candidate };
          } else if (resolution.kind === "nearby") {
            setRegionFocus(undefined);
            setNearby(resolution.focus);
            setDistrict("");
            setSubmitted("");
            lastPickedRef.current = { query: qVal, candidate: resolution.candidate };
          } else if (resolution.kind === "keyword") {
            setNearby(undefined);
            setRegionFocus(undefined);
            setSubmitted(resolution.query);
          } else {
            setNearby(undefined);
            setRegionFocus(undefined);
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
    params.nearLat,
    params.nearLng,
    params.zoom,
    params.nearLabel,
    params.nearKind,
    findDistrictCenter,
  ]);

  const nearbyQuery = nearby
    ? `&nearLat=${nearby.lat.toFixed(4)}&nearLng=${nearby.lng.toFixed(4)}`
    : "";
  const feed = useData(
    `/properties/search?limit=50&q=${encodeURIComponent(nearby ? "" : submitted)}${!nearby && district ? "&district=" + encodeURIComponent(district) : ""
    }${type ? "&type=" + type : ""}${max ? "&maxPrice=" + max : ""}${nearbyQuery}`,
    [submitted, district, type, max, nearby?.lat, nearby?.lng]
  );
  const select = useCallback((p: any) => setSelected(p), []);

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
    const lookupQuery =
      district.trim() && !clean.toLowerCase().includes(district.trim().toLowerCase())
        ? `${clean}, ${district.trim()}`
        : clean;
    const controller = new AbortController();
    let active = true;
    const timer = setTimeout(() => {
      setSuggesting(true);
      void fetchAddressAvailability(lookupQuery, {
        type: (type || undefined) as any,
        signal: controller.signal,
        propertyPoints: knownPointsRef.current,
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
    }, 400);
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, district, type, dropdownOpen]);

  // Refresh the map only after the user pauses typing their address cleanly.
  useEffect(() => {
    if (!userEditedQueryRef.current) return;
    const clean = query.trim();
    const cleanDistrict = district.trim();
    const controller = new AbortController();

    if (!clean) {
      const resetTimer = setTimeout(() => {
        if (!userEditedQueryRef.current) return;
        userEditedQueryRef.current = false;
        setNearby(undefined);
        setSubmitted("");
        setSelected(null);
        setRegionFocus(cleanDistrict ? findDistrictCenter(cleanDistrict) : undefined);
      }, 450);
      return () => clearTimeout(resetTimer);
    }

    if (clean.length < 3 || lastPickedRef.current?.query === clean) return;

    const resolveInput =
      cleanDistrict && !clean.toLowerCase().includes(cleanDistrict.toLowerCase())
        ? `${clean}, ${cleanDistrict}`
        : clean;

    const idleTimer = setTimeout(() => {
      if (!userEditedQueryRef.current) return;
      const fresh = latestSuggestionsRef.current;
      void resolveSearchAddress(resolveInput, {
        type: (type || undefined) as any,
        signal: controller.signal,
        propertyPoints: knownPointsRef.current,
        currentSuggestions: fresh.items,
        suggestionsQuery: fresh.query,
      })
        .then((resolution) => {
          if (controller.signal.aborted || !userEditedQueryRef.current) return;
          if (resolution.kind === "region") {
            userEditedQueryRef.current = false;
            setSelected(null);
            setNearby(undefined);
            setRegionFocus(resolution.focus);
            setSubmitted(resolution.query);
            setVisibleLimit(8);
            lastPickedRef.current = { query: clean, candidate: resolution.candidate };
          } else if (resolution.kind === "nearby") {
            userEditedQueryRef.current = false;
            setSelected(null);
            setRegionFocus(undefined);
            setNearby(resolution.focus);
            setSubmitted("");
            setVisibleLimit(8);
            lastPickedRef.current = { query: clean, candidate: resolution.candidate };
          } else if (resolution.kind === "keyword") {
            userEditedQueryRef.current = false;
            setSelected(null);
            setNearby(undefined);
            setRegionFocus(undefined);
            setSubmitted(resolution.query);
            setVisibleLimit(8);
          }
        })
        .catch(() => { });
    }, 850);

    return () => {
      clearTimeout(idleTimer);
      controller.abort();
    };
  }, [query, district, type, findDistrictCenter]);

  useEffect(() => {
    if ((submitted || nearby) && feed.data)
      for (const property of feed.data.slice(0, 5))
        void api
          .post(`/recommendations/${property._id}/activity`, { kind: "search" })
          .catch(() => { });
  }, [feed.data, submitted, nearby]);

  const saveSearchPreference = (locationText: string) => {
    if (user) {
      void api
        .post("/recommendations/preferences", {
          district: locationText,
          type,
          ...(max ? { maxPrice: Number(max) } : {}),
        })
        .catch(() => { });
    }
    void AsyncStorage.setItem(
      `marketplace_preferences_${user?.id || "guest"}`,
      JSON.stringify({ district: locationText, type, maxPrice: max }),
    );
  };

  const applyResolvedCandidate = (candidate: AddressCandidate) => {
    setSelected(null);
    setVisibleLimit(8);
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
      setSubmitted("");
      saveSearchPreference(distName || candidate.mainText);
    } else {
      setRegionFocus(undefined);
      setDistrict("");
      setNearby({
        lat: candidate.lat,
        lng: candidate.lng,
        zoom: candidate.kind === "pincode" ? 13.5 : 14.5,
        label: candidate.mainText,
      });
      setSubmitted("");
      saveSearchPreference(candidate.fullLabel);
    }
  };

  const onSelectSuggestion = async (candidate: AddressCandidate) => {
    userEditedQueryRef.current = false;
    setDropdownOpen(false);
    setShowBudgetDropdown(false);
    setSearchNotice("");
    setQuery(candidate.fullLabel);
    setResolvingSearch(true);
    resolveControllerRef.current?.abort();
    const controller = new AbortController();
    resolveControllerRef.current = controller;
    try {
      const resolved = await ensureCandidateCoordinates(candidate, controller.signal);
      if (controller.signal.aborted) return;
      if (hasValidCoords(resolved)) {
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
    userEditedQueryRef.current = false;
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
    setRegionFocus(district ? findDistrictCenter(district) : undefined);
    setSelected(null);
    setSubmitted("");
    setVisibleLimit(8);
  };

  const clearAllFilters = () => {
    userEditedQueryRef.current = false;
    resolveControllerRef.current?.abort();
    lastPickedRef.current = null;
    setQuery("");
    setSubmitted("");
    setDistrict("");
    setType("");
    setMax("");
    setDirectOnly(false);
    setCornerPlot(false);
    setNearby(undefined);
    setRegionFocus(undefined);
    setSelected(null);
    setSearchNotice("");
    setDropdownOpen(false);
    setSuggestions([]);
    setSuggestionsQuery("");
    setVisibleLimit(8);
  };

  const search = async () => {
    userEditedQueryRef.current = false;
    setDropdownOpen(false);
    setShowBudgetDropdown(false);
    setSearchNotice("");
    const clean = query.trim();
    const cleanDistrict = district.trim();

    if (!clean) {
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

    const resolveInput =
      cleanDistrict && !clean.toLowerCase().includes(cleanDistrict.toLowerCase())
        ? `${clean}, ${cleanDistrict}`
        : clean;

    resolveControllerRef.current?.abort();
    const controller = new AbortController();
    resolveControllerRef.current = controller;
    setResolvingSearch(true);
    try {
      const resolution = await resolveSearchAddress(resolveInput, {
        type: (type || undefined) as any,
        signal: controller.signal,
        propertyPoints: knownPointsRef.current,
        currentSuggestions: suggestions,
        suggestionsQuery,
      });
      if (controller.signal.aborted) return;

      if (resolution.kind === "keyword") {
        setNearby(undefined);
        setRegionFocus(undefined);
        setSelected(null);
        setVisibleLimit(8);
        if (submitted === resolution.query) void feed.refresh();
        else setSubmitted(resolution.query);
        saveSearchPreference(resolution.query);
      } else if (resolution.kind === "region") {
        const sameFocus =
          regionFocus &&
          Math.abs(regionFocus.lat - resolution.focus.lat) < 0.0005 &&
          Math.abs(regionFocus.lng - resolution.focus.lng) < 0.0005 &&
          district.toLowerCase() === resolution.query.toLowerCase();
        setSelected(null);
        setNearby(undefined);
        setRegionFocus(resolution.focus);
        setDistrict(resolution.query);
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
        setDistrict("");
        setNearby(resolution.focus);
        setMap(true);
        setSubmitted("");
        setVisibleLimit(8);
        lastPickedRef.current = { query: clean, candidate: resolution.candidate };
        saveSearchPreference(resolution.candidate.fullLabel);
        if (sameNearby) void feed.refresh();
      } else {
        setNearby(undefined);
        setRegionFocus(undefined);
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

  const combined = useMemo(() => {
    const rawApiProperties = (feed.data || []).filter(
      (p: any) =>
        p.status !== "sold" &&
        p.status !== "reserved" &&
        p.status !== "rejected" &&
        !p.reservedDealId
    );
    const merged = [...rawApiProperties];
    for (const def of DEFAULT_EXPLORE_PROPERTIES) {
      if (!merged.some((p: any) => p._id === def._id || p.title === def.title)) {
        merged.push(def);
      }
    }
    return merged;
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

      if (nearby) {
        if (hasValidCoords(p.location)) {
          if (distanceKm(nearby, p.location) > NEARBY_RADIUS_KM) return false;
        } else {
          const center = findDistrictCenter(p.location?.district);
          if (!center || distanceKm(nearby, center) > NEARBY_RADIUS_KM) return false;
        }
        return true;
      }

      if (district) {
        const pDist = (p.location?.district || "").toLowerCase();
        if (!pDist.includes(district.toLowerCase())) return false;
      }

      if (submitted) {
        const sLower = submitted.toLowerCase();
        const match =
          (p.title || "").toLowerCase().includes(sLower) ||
          (p.location?.district || "").toLowerCase().includes(sLower) ||
          (p.location?.mauza || "").toLowerCase().includes(sLower) ||
          (p.location?.block || "").toLowerCase().includes(sLower) ||
          (p.location?.pincode || "").toLowerCase().includes(sLower);
        if (!match) return false;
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
        return String(b.property._id).localeCompare(String(a.property._id));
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
    district,
    submitted,
    sortBy,
    effectiveLocation,
    findDistrictCenter,
  ]);
  const visibleProperties = finalProperties.slice(0, visibleLimit);
  const activeFocus = useMemo(() => nearby ?? regionFocus, [nearby, regionFocus]);
  const formatDistance = (p: any): string | undefined => {
    if (!nearby || !hasValidCoords(p?.location)) return undefined;
    const km = distanceKm(nearby, p.location);
    if (!Number.isFinite(km)) return undefined;
    return km < 1 ? `${Math.round(km * 1000)} m away` : `${km.toFixed(1)} km away`;
  };

  // Dynamic Section Title:
  let sectionHeading = "Properties in Begusarai, Patna & Bhagalpur";
  if (nearby?.label) {
    sectionHeading = `Properties near ${nearby.label}`;
  } else if (effectiveLocation) {
    const locCap =
      effectiveLocation.charAt(0).toUpperCase() + effectiveLocation.slice(1).toLowerCase();
    if (locCap.toLowerCase().includes("patna")) {
      sectionHeading = "Properties in Patna, Begusarai & Bhagalpur";
    } else if (locCap.toLowerCase().includes("begusarai")) {
      sectionHeading = "Properties in Begusarai, Patna & Bhagalpur";
    } else {
      sectionHeading = `Properties in ${locCap} & Top Demand Corridors`;
    }
  }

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

  const compareProps = (
    compareIds.length > 0 ? compareIds : ["demo_patna_1", "demo_patna_2"]
  )
    .map((id) => combined.find((p: any) => p._id === id))
    .filter(Boolean)
    .slice(0, 2);
  if (compareProps.length === 0 && combined.length >= 2) {
    compareProps.push(combined[0], combined[1]);
  }

  const activeFiltersCount = (nearby ? 1 : 0) + (submitted ? 1 : 0) + (district ? 1 : 0) + (type ? 1 : 0) + (max ? 1 : 0) + (directOnly ? 1 : 0) + (cornerPlot ? 1 : 0);

  const isMobile = windowWidth < 680;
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
                    INTERACTIVE PROPERTY MAP EXPLORER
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
                Find your place on the map. Every listing is geo-tagged and reviewed by MalikSe staff before going live.
              </Text>
            </View>

            {/* Top Right / Mobile Full-Row Area Unit Switcher */}
            <View style={[exploreStyles.areaUnitContainer, isMobile && exploreStyles.areaUnitContainerMobile]}>
              <Text style={exploreStyles.areaUnitLabel}>Area Unit</Text>
              <View style={[exploreStyles.areaUnitPills, isMobile && { flex: 1, justifyContent: "space-between" }]}>
                {(["Kattha", "Sq.Ft.", "Decimal", "Bigha"] as const).map((unit) => (
                  <TouchableOpacity
                    key={unit}
                    style={[
                      exploreStyles.unitBtn,
                      isMobile && exploreStyles.unitBtnMobile,
                      areaUnit === unit && exploreStyles.unitBtnActive,
                    ]}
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
        <View style={[exploreStyles.searchBoxCard, isMobile && { padding: 13, gap: 10, borderRadius: 18 }]}>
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
                <TextInput
                  accessibilityLabel="Search properties"
                  autoCorrect={false}
                  autoCapitalize="none"
                  {...(Platform.OS === "web" ? ({ autoComplete: "off", spellCheck: false } as any) : {})}
                  value={query}
                  onChangeText={(next) => {
                    userEditedQueryRef.current = true;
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
                  placeholder="Address, landmark, area or pincode"
                  placeholderTextColor="rgba(20, 38, 62, 0.42)"
                  onSubmitEditing={() => void search()}
                  style={exploreStyles.textInput}
                />
                {!!query ? (
                  <TouchableOpacity onPress={clearLocalitySearch} accessibilityLabel="Clear search text">
                    <MaterialIcons name="close" size={16} color="rgba(20, 38, 62, 0.48)" />
                  </TouchableOpacity>
                ) : (
                  <MaterialIcons name="keyboard-arrow-down" size={18} color="rgba(20, 38, 62, 0.45)" />
                )}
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
              <TextInput
                accessibilityLabel="Filter by district"
                value={district}
                onChangeText={setDistrict}
                placeholder="Patna, Begusarai, Bhagalpur"
                placeholderTextColor="rgba(20, 38, 62, 0.42)"
                onSubmitEditing={() => void search()}
                style={exploreStyles.textInput}
              />
              {!!district ? (
                <TouchableOpacity
                  onPress={() => {
                    setDistrict("");
                    if (!nearby) setRegionFocus(undefined);
                  }}
                >
                  <MaterialIcons name="close" size={16} color="rgba(20, 38, 62, 0.48)" />
                </TouchableOpacity>
              ) : (
                <MaterialIcons name="keyboard-arrow-down" size={18} color="rgba(20, 38, 62, 0.45)" />
              )}
            </View>

            {/* Input 3: Budget Range Button */}
            <TouchableOpacity
              style={[exploreStyles.budgetDropdownBtn, isMobile && { width: "100%", minWidth: 0, height: 48 }]}
              onPress={() => setShowBudgetDropdown(!showBudgetDropdown)}
              activeOpacity={0.8}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <MaterialIcons name="payments" size={18} color="#14263E" />
                <Text style={exploreStyles.budgetText}>
                  {max ? `Up to ₹${(Number(max) / 100000).toFixed(0)}L` : "₹20L - ₹2.50 Cr"}
                </Text>
              </View>
              <MaterialIcons name="keyboard-arrow-down" size={18} color="rgba(20, 38, 62, 0.55)" />
            </TouchableOpacity>

            <View style={isMobile ? { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 2 } : { flexDirection: "row", alignItems: "center", gap: 10 }}>
              {/* Action 1: Sun Gold Search Button */}
              <TouchableOpacity
                style={[exploreStyles.searchBtn, isMobile && { flex: 1, minWidth: 104, height: 44 }]}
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

              {/* Action 2: Filters Button */}
              <TouchableOpacity
                style={[exploreStyles.filtersBtn, filter && exploreStyles.filtersBtnActive, isMobile && { paddingHorizontal: 13, height: 44 }]}
                onPress={() => setFilter(!filter)}
                activeOpacity={0.8}
              >
                <MaterialIcons name="tune" size={16} color={filter ? "#FCC61C" : "#14263E"} />
                <Text style={[exploreStyles.filtersBtnText, filter && exploreStyles.filtersBtnTextActive]}>
                  Filters {activeFiltersCount > 0 ? `(${activeFiltersCount})` : "(4)"}
                </Text>
              </TouchableOpacity>

              {/* Action 3: List / Map Toggle Button */}
              <TouchableOpacity
                style={[exploreStyles.viewToggleBtn, isMobile && { paddingHorizontal: 13, height: 44 }]}
                onPress={() => setMap(!map)}
                activeOpacity={0.8}
              >
                <MaterialIcons name={map ? "view-list" : "map"} size={17} color="#14263E" />
                <Text style={exploreStyles.viewToggleText}>
                  {map ? "List view" : "Map view"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Budget Popover when toggled */}
          {showBudgetDropdown && (
            <View style={exploreStyles.budgetPopover}>
              <Text style={exploreStyles.popoverTitle}>Select Budget Range</Text>
              <View style={exploreStyles.budgetChipsRow}>
                {[
                  { label: "Any Budget", val: "" },
                  { label: "Under ₹25 Lakh", val: "2500000" },
                  { label: "₹25L - ₹50 Lakh", val: "5000000" },
                  { label: "₹50L - ₹1 Crore", val: "10000000" },
                  { label: "₹1 Cr - ₹2.5 Crore", val: "25000000" },
                  { label: "₹2.5 Crore+", val: "50000000" },
                ].map((b) => (
                  <TouchableOpacity
                    key={b.label}
                    style={[
                      exploreStyles.budgetChip,
                      max === b.val && exploreStyles.budgetChipActive,
                    ]}
                    onPress={() => {
                      setMax(b.val);
                      setShowBudgetDropdown(false);
                    }}
                    activeOpacity={0.7}
                  >
                    <Text
                      style={[
                        exploreStyles.budgetChipText,
                        max === b.val && exploreStyles.budgetChipTextActive,
                      ]}
                    >
                      {b.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}

          {/* Quick Filter Chips Row */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[exploreStyles.quickChipsScroll, isMobile && { gap: 7, paddingRight: 8 }]}
          >
            {/* Chip 1: Verified properties only (Always Active) */}
            <TouchableOpacity
              style={exploreStyles.chipVerified}
              activeOpacity={0.8}
            >
              <MaterialIcons name="check-circle" size={14} color="#0B8A3E" />
              <Text style={exploreStyles.chipVerifiedText}>Verified properties only</Text>
            </TouchableOpacity>

            {/* Chip 2: Direct from Malik (No Broker) */}
            <TouchableOpacity
              style={[
                exploreStyles.chipDefault,
                directOnly && exploreStyles.chipDefaultActive,
              ]}
              onPress={() => setDirectOnly(!directOnly)}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  exploreStyles.chipDefaultText,
                  directOnly && exploreStyles.chipDefaultTextActive,
                ]}
              >
                Direct from Malik (No Broker)
              </Text>
            </TouchableOpacity>

            {/* Chip 3: Independent House */}
            <TouchableOpacity
              style={[
                exploreStyles.chipDefault,
                type === "house" && exploreStyles.chipBlueActive,
              ]}
              onPress={() => setType(type === "house" ? "" : "house")}
              activeOpacity={0.8}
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
              style={[
                exploreStyles.chipDefault,
                type === "land" && exploreStyles.chipBlueActive,
              ]}
              onPress={() => setType(type === "land" ? "" : "land")}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  exploreStyles.chipDefaultText,
                  type === "land" && exploreStyles.chipBlueTextActive,
                ]}
              >
                Residential Land / Plot
              </Text>
            </TouchableOpacity>

            {/* Chip 5: Corner Plot (30ft+ Road) */}
            <TouchableOpacity
              style={[
                exploreStyles.chipDefault,
                cornerPlot && exploreStyles.chipDefaultActive,
              ]}
              onPress={() => setCornerPlot(!cornerPlot)}
              activeOpacity={0.8}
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
              style={[
                exploreStyles.chipDefault,
                (type === "shop" || type === "commercial") && exploreStyles.chipBlueActive,
              ]}
              onPress={() => setType((type === "shop" || type === "commercial") ? "" : "shop")}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  exploreStyles.chipDefaultText,
                  (type === "shop" || type === "commercial") && exploreStyles.chipBlueTextActive,
                ]}
              >
                Commercial / Showroom
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </View>

        {/* Active Filter Tags */}
        {(Boolean(nearby) || !!submitted || !!district || !!type || !!max || directOnly || cornerPlot) && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap", paddingVertical: 2 }}>
            <Text style={{ fontSize: 12.5, color: "rgba(20, 38, 62, 0.62)", fontWeight: "700", fontFamily: font }}>Active Filters:</Text>
            {nearby && (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "#FFF1C0", paddingHorizontal: 11, paddingVertical: 4, borderRadius: 999, borderWidth: 1, borderColor: "rgba(232, 174, 0, 0.35)" }}>
                <MaterialIcons name="place" size={13} color="#14263E" />
                <Text style={{ fontSize: 12, fontWeight: "800", color: "#14263E", fontFamily: font }}>
                  Near: {nearby.label || query} ({NEARBY_RADIUS_KM} km)
                </Text>
                <TouchableOpacity onPress={clearLocalitySearch}>
                  <MaterialIcons name="close" size={14} color="#14263E" />
                </TouchableOpacity>
              </View>
            )}
            {!!submitted && (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "#FFF1C0", paddingHorizontal: 11, paddingVertical: 4, borderRadius: 999, borderWidth: 1, borderColor: "rgba(232, 174, 0, 0.35)" }}>
                <Text style={{ fontSize: 12, fontWeight: "800", color: "#14263E", fontFamily: font }}>Locality: &quot;{submitted}&quot;</Text>
                <TouchableOpacity onPress={clearLocalitySearch}>
                  <MaterialIcons name="close" size={14} color="#14263E" />
                </TouchableOpacity>
              </View>
            )}
            {!!district && (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "#ECFDF5", paddingHorizontal: 11, paddingVertical: 4, borderRadius: 999, borderWidth: 1, borderColor: "#A7F3D0" }}>
                <Text style={{ fontSize: 12, fontWeight: "800", color: "#0B8A3E", fontFamily: font }}>District: {district}</Text>
                <TouchableOpacity onPress={() => { setDistrict(""); if (!nearby) setRegionFocus(undefined); }}>
                  <MaterialIcons name="close" size={14} color="#0B8A3E" />
                </TouchableOpacity>
              </View>
            )}
            {!!type && (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "#14263E", paddingHorizontal: 11, paddingVertical: 4, borderRadius: 999 }}>
                <Text style={{ fontSize: 12, fontWeight: "800", color: "#FCC61C", fontFamily: font }}>Type: {type.toUpperCase()}</Text>
                <TouchableOpacity onPress={() => setType("")}>
                  <MaterialIcons name="close" size={14} color="#FCC61C" />
                </TouchableOpacity>
              </View>
            )}
            {!!max && (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "#FFFFFF", paddingHorizontal: 11, paddingVertical: 4, borderRadius: 999, borderWidth: 1, borderColor: "rgba(20, 38, 62, 0.14)" }}>
                <Text style={{ fontSize: 12, fontWeight: "800", color: "#14263E", fontFamily: font }}>Max: ₹{(Number(max) / 100000).toFixed(0)}L</Text>
                <TouchableOpacity onPress={() => setMax("")}>
                  <MaterialIcons name="close" size={14} color="#14263E" />
                </TouchableOpacity>
              </View>
            )}
            <TouchableOpacity onPress={clearAllFilters}>
              <Text style={{ fontSize: 12, fontWeight: "800", color: "#DC2626", marginLeft: 4, fontFamily: font, textDecorationLine: "underline" }}>Clear All</Text>
            </TouchableOpacity>
          </View>
        )}

        {!!searchNotice && (
          <View style={exploreStyles.searchNoticeBox}>
            <MaterialIcons name="info-outline" size={16} color="#8C4518" />
            <Text style={exploreStyles.searchNoticeText}>{searchNotice}</Text>
          </View>
        )}

        {/* Advanced Filter Drawer */}
        {filter && (
          <View style={exploreStyles.advancedFilterCard}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
              <Text style={{ fontFamily: fontDisplay, fontSize: 18, fontWeight: "600", color: "#14263E" }}>
                Refine your search
              </Text>
              <TouchableOpacity
                onPress={() => {
                  setType("");
                  setMax("");
                  setDirectOnly(false);
                  setCornerPlot(false);
                }}
                style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: "#FFF1C0" }}
              >
                <Text style={{ fontFamily: font, fontSize: 12, fontWeight: "800", color: "#14263E" }}>Reset filters</Text>
              </TouchableOpacity>
            </View>
            <Field
              title="Maximum price (₹)"
              value={max}
              onChangeText={setMax}
              numeric
            />
            <View style={s.wrap}>
              {types.map(([id, text]) => {
                const isActive = type === id;
                return (
                  <TouchableOpacity
                    key={id}
                    onPress={() => setType(type === id ? "" : id)}
                    style={[
                      exploreStyles.chipDefault,
                      isActive && exploreStyles.chipBlueActive,
                      { paddingHorizontal: 14, paddingVertical: 8 },
                    ]}
                  >
                    <Text style={[exploreStyles.chipDefaultText, isActive && exploreStyles.chipBlueTextActive]}>
                      {text}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        {/* Showing 38 districts count & map hint bar */}
        <View style={exploreStyles.statusRow}>
          <Text style={exploreStyles.statusText}>
            Showing verified plots &amp; houses across <Text style={exploreStyles.statusBold}>38 districts</Text>
          </Text>
          <View style={exploreStyles.statusCountPill}>
            <View style={exploreStyles.pulseGreenDot} />
            <Text style={exploreStyles.statusCountText}>
              {finalProperties.length} matching listings{map ? " · Tap any map pin to preview" : ""}
            </Text>
          </View>
        </View>

        <ErrorBox text={feed.error} />
        {feed.loading && <ActivityIndicator color="#14263E" />}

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
                {isMobile ? "Bihar Property GPS Grid" : "Bihar Property & Boundary Map Grid"}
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
              onSelect={select}
              focus={activeFocus}
              mapLayer={mapLayer}
            />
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

        {selected && map && (
          <View style={exploreStyles.selectedPreviewCard}>
            <View style={{ flex: 1 }}>
              <PropertyCard property={selected} compact distanceLabel={formatDistance(selected)} />
            </View>
            <TouchableOpacity
              style={exploreStyles.selectedActionBtn}
              onPress={() => router.push(`/property/${selected._id}` as any)}
              activeOpacity={0.85}
            >
              <Text style={exploreStyles.selectedActionBtnText}>View full property details</Text>
              <MaterialIcons name="arrow-forward" size={17} color="#14263E" />
            </TouchableOpacity>
          </View>
        )}

        {/* Recommended Properties Grid Section */}
        <View style={exploreStyles.bottomSection}>
          {/* Section Header */}
          <View style={[exploreStyles.sectionHeaderRow, isMobile && { flexDirection: "column", alignItems: "stretch", gap: 12 }]}>
            <View style={[exploreStyles.sectionHeaderLeft, isMobile && { flex: undefined, width: "100%", minWidth: 0 }]}>
              <Text style={exploreStyles.sectionEyebrow}>VERIFIED INVENTORY</Text>
              <Text style={[exploreStyles.sectionTitle, isMobile && { fontSize: 22, lineHeight: 28 }]}>{sectionHeading}</Text>
              <Text style={exploreStyles.sectionSubtitle}>
                {activeFiltersCount > 0
                  ? `Showing ${finalProperties.length} matching reviewed ${finalProperties.length === 1 ? "property" : "properties"}${nearby?.label ? ` within ${NEARBY_RADIUS_KM} km of ${nearby.label}` : ""}`
                  : `Showing ${finalProperties.length.toLocaleString()} platform-reviewed ${finalProperties.length === 1 ? "property" : "properties"}`}
              </Text>
            </View>

            <View style={[exploreStyles.sectionHeaderRight, isMobile && { width: "100%", justifyContent: "flex-start" }]}>
              {/* Action Bar: Request Field Verification & Compare */}
              <View style={exploreStyles.actionBar}>
                <TouchableOpacity
                  style={exploreStyles.btnVerify}
                  onPress={() => {
                    setVerifySuccess(false);
                    setShowVerifyModal(true);
                  }}
                  activeOpacity={0.85}
                >
                  <MaterialIcons name="verified-user" size={14} color="#FCC61C" />
                  <Text style={exploreStyles.btnVerifyText}>Request Field Verification</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={exploreStyles.btnCompare}
                  onPress={() => setShowCompareModal(true)}
                  activeOpacity={0.85}
                >
                  <Text style={exploreStyles.btnCompareText}>Compare</Text>
                  <View style={exploreStyles.compareBadge}>
                    <Text style={exploreStyles.compareBadgeText}>{compareProps.length || 2}</Text>
                  </View>
                </TouchableOpacity>
              </View>

              {/* Sort Dropdown */}
              <View style={exploreStyles.sortRow}>
                <Text style={exploreStyles.sortLabel}>Sort By:</Text>
                <TouchableOpacity
                  style={exploreStyles.sortDropdownBtn}
                  onPress={() => setShowSortDropdown(!showSortDropdown)}
                  activeOpacity={0.8}
                >
                  <Text style={exploreStyles.sortDropdownText}>
                    {sortBy === "recommended"
                      ? "Recommended (Verified First)"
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
                  <View style={exploreStyles.sortPopover}>
                    {[
                      { id: "recommended", label: "Recommended (Verified First)" },
                      { id: "price_asc", label: "Price: Low to High" },
                      { id: "price_desc", label: "Price: High to Low" },
                      { id: "area_desc", label: "Area: Largest First" },
                      { id: "newest", label: "Recently Added" },
                    ].map((opt) => (
                      <TouchableOpacity
                        key={opt.id}
                        style={[
                          exploreStyles.sortOption,
                          sortBy === opt.id && exploreStyles.sortOptionActive,
                        ]}
                        onPress={() => {
                          setSortBy(opt.id as any);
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

          {/* 4-Column Card Grid */}
          <View style={exploreStyles.exploreGrid}>
            {visibleProperties.map((p: any, idx: number) => {
              const highlight = getCardHighlight(p, idx);
              const isSaved = !!savedMap[p._id];

              return (
                <View
                  key={p._id || idx}
                  style={[
                    exploreStyles.cardItem,
                    Platform.OS === "web"
                      ? ({ width: cardWidth as any, flexGrow: 0, flexShrink: 0 } as any)
                      : { width: "100%" },
                  ]}
                >
                  {/* Top Media / Thumbnail Box */}
                  <Pressable
                    onPress={() => router.push(`/property/${p._id}` as any)}
                    style={{ position: "relative" }}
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
                      <View style={exploreStyles.cardCorridorPill}>
                        <Text style={exploreStyles.cardCorridorText}>
                          {p.corridor || `${p.location?.mauza || p.location?.block || "Corridor"} · ${p.location?.district || "Bihar"}`}
                        </Text>
                      </View>
                    </View>

                    {/* Verified Badge */}
                    <View style={exploreStyles.cardVerifiedBadge}>
                      <MaterialIcons name="verified-user" size={11} color="#0B8A3E" />
                      <Text style={exploreStyles.cardVerifiedText}>Verified</Text>
                    </View>

                    {/* Wishlist Heart Button */}
                    <TouchableOpacity
                      style={[
                        exploreStyles.cardHeartBtn,
                        isSaved && { backgroundColor: "#FCC61C", borderColor: "#FCC61C" },
                      ]}
                      onPress={(e) => {
                        e.stopPropagation();
                        toggleWishlist(p._id);
                      }}
                      activeOpacity={0.8}
                    >
                      <MaterialIcons
                        name={isSaved ? "favorite" : "favorite-border"}
                        size={16}
                        color={isSaved ? "#14263E" : "#14263E"}
                      />
                    </TouchableOpacity>
                  </Pressable>

                  {/* Card Body */}
                  <Pressable
                    style={exploreStyles.cardBody}
                    onPress={() => router.push(`/property/${p._id}` as any)}
                  >
                    {/* Price & Highlight Tag */}
                    <View style={exploreStyles.cardPriceRow}>
                      <Text style={exploreStyles.cardPriceText}>{money(p.price)}</Text>
                      <View
                        style={[
                          exploreStyles.cardHighlightTag,
                          highlight.theme === "green"
                            ? exploreStyles.cardTagGreen
                            : highlight.theme === "amber"
                              ? exploreStyles.cardTagAmber
                              : exploreStyles.cardTagBlue,
                        ]}
                      >
                        <Text
                          style={[
                            highlight.theme === "green"
                              ? exploreStyles.cardTagGreenText
                              : highlight.theme === "amber"
                                ? exploreStyles.cardTagAmberText
                                : exploreStyles.cardTagBlueText,
                          ]}
                        >
                          {highlight.label}
                        </Text>
                      </View>
                    </View>

                    {/* Title */}
                    <Text style={exploreStyles.cardTitleText} numberOfLines={1}>
                      {p.title || label(p)}
                    </Text>

                    {/* Location */}
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                      <MaterialIcons name="location-on" size={13} color="rgba(20, 38, 62, 0.5)" />
                      <Text style={exploreStyles.cardLocationText} numberOfLines={1}>
                        {`${p.location?.district || "Patna"}, ${p.location?.state || "Bihar"}`}
                        {formatDistance(p) ? ` · ${formatDistance(p)}` : ""}
                      </Text>
                    </View>

                    {/* Specs Row */}
                    <View style={exploreStyles.cardSpecsRow}>
                      <View style={exploreStyles.cardTypePill}>
                        <Text style={exploreStyles.cardTypeText}>{p.type || "land"}</Text>
                      </View>
                      <Text style={exploreStyles.cardSpecText}>
                        {formatArea(p.sellableArea || p.totalArea, areaUnit, p)}
                      </Text>
                      <Text style={exploreStyles.cardSpecDot}>·</Text>
                      <Text style={exploreStyles.cardSpecText} numberOfLines={1}>
                        {getCardFeature(p, idx)}
                      </Text>
                    </View>
                  </Pressable>
                </View>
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
                <Text style={exploreStyles.modalTitle}>Property Comparison</Text>
              </View>
              <TouchableOpacity onPress={() => setShowCompareModal(false)}>
                <MaterialIcons name="close" size={20} color="rgba(20, 38, 62, 0.55)" />
              </TouchableOpacity>
            </View>

            <View style={exploreStyles.compareTable}>
              {compareProps.map((cp: any, cIdx: number) => (
                <View key={cp._id || cIdx} style={exploreStyles.compareCol}>
                  <Text style={{ fontFamily: font, fontSize: 14, fontWeight: "800", color: "#14263E", marginBottom: 4 }} numberOfLines={1}>
                    {cp.title}
                  </Text>
                  <Text style={{ fontFamily: font, fontSize: 19, fontWeight: "800", color: "#14263E", marginBottom: 12 }}>
                    {money(cp.price)}
                  </Text>
                  <View style={exploreStyles.compareRow}>
                    <Text style={exploreStyles.compareLabel}>Type:</Text>
                    <Text style={exploreStyles.compareVal}>{cp.type?.toUpperCase()}</Text>
                  </View>
                  <View style={exploreStyles.compareRow}>
                    <Text style={exploreStyles.compareLabel}>Location:</Text>
                    <Text style={exploreStyles.compareVal}>{cp.location?.district}, Bihar</Text>
                  </View>
                  <View style={exploreStyles.compareRow}>
                    <Text style={exploreStyles.compareLabel}>Area:</Text>
                    <Text style={exploreStyles.compareVal}>{formatArea(cp.sellableArea || cp.totalArea, areaUnit, cp)}</Text>
                  </View>
                  <View style={exploreStyles.compareRow}>
                    <Text style={exploreStyles.compareLabel}>Road Width:</Text>
                    <Text style={exploreStyles.compareVal}>{cp.roadWidth || 25} ft Road</Text>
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
            </View>
          </View>
        </View>
      </Modal>

      {/* Field Verification Modal */}
      <Modal
        visible={showVerifyModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowVerifyModal(false)}
      >
        <View style={exploreStyles.modalOverlay}>
          <View style={[exploreStyles.modalContent, { maxWidth: 520 }]}>
            <View style={exploreStyles.modalHeader}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <MaterialIcons name="verified-user" size={20} color="#0B8A3E" />
                <Text style={exploreStyles.modalTitle}>Request Field Verification</Text>
              </View>
              <TouchableOpacity onPress={() => setShowVerifyModal(false)}>
                <MaterialIcons name="close" size={20} color="rgba(20, 38, 62, 0.55)" />
              </TouchableOpacity>
            </View>

            {verifySuccess ? (
              <View style={{ alignItems: "center", paddingVertical: 24, gap: 12 }}>
                <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: "#ECFDF5", alignItems: "center", justifyContent: "center" }}>
                  <MaterialIcons name="check" size={32} color="#0B8A3E" />
                </View>
                <Text style={{ fontFamily: fontDisplay, fontSize: 19, fontWeight: "600", color: "#14263E" }}>
                  Field Verification Request Received!
                </Text>
                <Text style={{ fontFamily: font, fontSize: 13.5, color: "rgba(20, 38, 62, 0.68)", textAlign: "center", lineHeight: 20 }}>
                  An assigned MalikSe field reviewer will inspect the property location, check owner-submitted documents, and share a platform review summary.
                </Text>
                <TouchableOpacity
                  style={[exploreStyles.compareActionBtn, { width: 160, marginTop: 12 }]}
                  onPress={() => setShowVerifyModal(false)}
                >
                  <Text style={exploreStyles.compareActionBtnText}>Done</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={{ gap: 14, paddingTop: 4 }}>
                <Text style={{ fontFamily: font, fontSize: 13.5, color: "rgba(20, 38, 62, 0.7)", lineHeight: 20 }}>
                  MalikSe staff review owner KYC identity proof, screen submitted Jamabandi/deed copies and boundaries, and conduct site visits when scheduled or applicable. A Verified badge reflects this internal review and does not guarantee legal title. Always confirm official land records at land.bihar.gov.in/landbihar/Default.aspx.
                </Text>

                <View style={{ gap: 6 }}>
                  <Text style={{ fontFamily: font, fontSize: 12.5, fontWeight: "800", color: "#14263E" }}>
                    Selected Property
                  </Text>
                  <View style={{ backgroundColor: "#FAF8F2", padding: 11, borderRadius: 12, borderWidth: 1, borderColor: "rgba(20, 38, 62, 0.1)" }}>
                    <Text style={{ fontFamily: font, fontSize: 13.5, fontWeight: "800", color: "#14263E" }}>
                      {selected?.title || visibleProperties[0]?.title || "Property Field Audit"}
                    </Text>
                    <Text style={{ fontFamily: font, fontSize: 12, color: "rgba(20, 38, 62, 0.62)", marginTop: 2 }}>
                      {selected?.location?.district || visibleProperties[0]?.location?.district || "Bihar"}, Bihar
                    </Text>
                  </View>
                </View>

                <View style={{ gap: 6 }}>
                  <Text style={{ fontFamily: font, fontSize: 12.5, fontWeight: "800", color: "#14263E" }}>
                    Contact Mobile Number
                  </Text>
                  <TextInput
                    style={[exploreStyles.textInput, { borderWidth: 1.5, borderColor: "rgba(20, 38, 62, 0.14)", backgroundColor: "#FAF8F2", borderRadius: 12, paddingHorizontal: 12, height: 44 }]}
                    value={verifyPhone}
                    onChangeText={setVerifyPhone}
                    placeholder="Enter your 10-digit mobile number"
                    placeholderTextColor="rgba(20, 38, 62, 0.42)"
                    keyboardType="phone-pad"
                  />
                </View>

                <TouchableOpacity
                  style={[exploreStyles.compareActionBtn, { marginTop: 10 }]}
                  onPress={() => setVerifySuccess(true)}
                >
                  <Text style={exploreStyles.compareActionBtnText}>Confirm Verification Request</Text>
                </TouchableOpacity>
              </View>
            )}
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
    color: "rgba(255, 255, 255, 0.72)",
    fontFamily: font,
  },
  areaUnitPills: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255, 255, 255, 0.10)",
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
    paddingHorizontal: 9,
    paddingVertical: 5,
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
    color: "rgba(255, 255, 255, 0.78)",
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
    height: 48,
  },
  textInput: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: "600",
    color: "#14263E",
    fontFamily: font,
    height: "100%",
  },
  budgetDropdownBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#FAF8F2",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.12)",
    borderRadius: 14,
    paddingHorizontal: 13,
    height: 46,
    minWidth: 145,
    gap: 6,
    ...Platform.select({
      web: { cursor: "pointer" },
    }),
  },
  budgetText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#14263E",
    fontFamily: font,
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
  filtersBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFF1C0",
    borderWidth: 1,
    borderColor: "rgba(232, 174, 0, 0.38)",
    borderRadius: 999,
    paddingHorizontal: 15,
    height: 46,
    gap: 6,
    ...Platform.select({
      web: { cursor: "pointer" },
    }),
  },
  filtersBtnActive: {
    backgroundColor: "#14263E",
    borderColor: "#14263E",
  },
  filtersBtnText: {
    fontSize: 13,
    fontWeight: "800",
    color: "#14263E",
    fontFamily: font,
  },
  filtersBtnTextActive: {
    color: "#FCC61C",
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
  quickChipsScroll: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
    paddingTop: 2,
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
  advancedFilterCard: {
    padding: 20,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.08)",
    backgroundColor: "#FFFFFF",
    gap: 14,
    ...Platform.select({
      web: { boxShadow: "0 1px 0 rgba(20,38,62,.04), 0 16px 34px -20px rgba(20,38,62,.24)" },
    }),
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 10,
    paddingVertical: 2,
    paddingHorizontal: 2,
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
  budgetPopover: {
    backgroundColor: "#FAF8F2",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.1)",
    borderRadius: 14,
    padding: 13,
    gap: 9,
  },
  popoverTitle: {
    fontSize: 12,
    fontWeight: "800",
    color: "#14263E",
    fontFamily: font,
  },
  budgetChipsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
  },
  budgetChip: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.14)",
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  budgetChipActive: {
    backgroundColor: "#14263E",
    borderColor: "#14263E",
  },
  budgetChipText: {
    fontSize: 12,
    color: "#14263E",
    fontWeight: "700",
    fontFamily: font,
  },
  budgetChipTextActive: {
    color: "#FCC61C",
    fontWeight: "800",
  },
  bottomSection: {
    marginTop: 18,
    marginBottom: 42,
  },
  sectionHeaderRow: {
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
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.14)",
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
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 16,
    marginTop: 6,
    marginBottom: 22,
  },
  cardItem: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.06)",
    overflow: "hidden",
    position: "relative",
    ...Platform.select({
      web: {
        boxShadow: "0 1px 0 rgba(20, 38, 62, 0.04), 0 16px 34px -20px rgba(20, 38, 62, 0.28)",
        transition: "transform 0.2s cubic-bezier(.2,.7,.2,1), box-shadow 0.2s",
      },
    }),
  },
  cardMedia: {
    height: 164,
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
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(255, 255, 255, 0.94)",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.1)",
    alignItems: "center",
    justifyContent: "center",
    ...Platform.select({
      web: {
        cursor: "pointer",
        boxShadow: "0 4px 10px rgba(12, 26, 44, 0.14)",
      },
    }),
  },
  cardCorridorPill: {
    position: "absolute",
    bottom: 10,
    left: 10,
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
    gap: 6,
  },
  cardPriceText: {
    fontSize: 20,
    fontWeight: "800",
    color: "#14263E",
    fontFamily: font,
    letterSpacing: -0.4,
  },
  cardHighlightTag: {
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  cardTagBlue: {
    backgroundColor: "#FFF1C0",
  },
  cardTagBlueText: {
    color: "#14263E",
    fontSize: 10.5,
    fontWeight: "800",
    fontFamily: font,
  },
  cardTagGreen: {
    backgroundColor: "#ECFDF5",
  },
  cardTagGreenText: {
    color: "#0B8A3E",
    fontSize: 10.5,
    fontWeight: "800",
    fontFamily: font,
  },
  cardTagAmber: {
    backgroundColor: "#14263E",
  },
  cardTagAmberText: {
    color: "#FCC61C",
    fontSize: 10.5,
    fontWeight: "800",
    fontFamily: font,
  },
  cardTitleText: {
    fontSize: 14.5,
    fontWeight: "800",
    color: "#14263E",
    fontFamily: font,
  },
  cardLocationText: {
    fontSize: 12.5,
    color: "rgba(20, 38, 62, 0.58)",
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
    textTransform: "lowercase",
  },
  cardSpecText: {
    fontSize: 12,
    color: "#14263E",
    fontFamily: font,
    fontWeight: "700",
    flexShrink: 1,
  },
  cardSpecDot: {
    fontSize: 12,
    color: "rgba(20, 38, 62, 0.35)",
    fontWeight: "800",
  },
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
    minWidth: 240,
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
          <View style={savedCardStyles.verifiedBadge}>
            <MaterialIcons name="verified" size={13} color="#059669" />
            <Text style={savedCardStyles.verifiedBadgeText}>Verified</Text>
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
              accessibilityLabel="Remove from saved"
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

          <TouchableOpacity
            style={savedCardStyles.removeBtn}
            onPress={handleToggleWishlist}
            activeOpacity={0.8}
          >
            <MaterialIcons name="delete-outline" size={16} color="#64748B" />
            <Text style={savedCardStyles.removeBtnText}>Remove</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

export function WishlistScreen() {
  const user = useAuthStore((x) => x.user),
    feed = useData(user ? "/users/wishlist" : null, [user?.id]),
    [sort, setSort] = useState(false);
  const rows = [...(feed.data || [])];
  if (sort) rows.sort((a, b) => a.price - b.price);
  return (
    <MarketplaceShell
      title="Saved Properties"
      subtitle={`${rows.length} available properties bookmarked`}
    >
      <Protected>
        <View style={s.between}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <Tag>Your wishlist</Tag>
            <View
              style={{
                backgroundColor: "#EFF6FF",
                paddingHorizontal: 10,
                paddingVertical: 3,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: "#DBEAFE",
              }}
            >
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: "700",
                  color: "#0A45B5",
                  fontFamily: font,
                }}
              >
                {rows.length} Saved
              </Text>
            </View>
          </View>
          <Button
            secondary
            title={sort ? "Newest saved" : "Sort by price"}
            icon="sort"
            onPress={() => setSort(!sort)}
          />
        </View>
        <ErrorBox text={feed.error} />
        {feed.loading && <ActivityIndicator color={C.blue} style={{ padding: 24 }} />}
        <View style={{ gap: 16 }}>
          {rows.map((p) => (
            <SavedPropertyCard
              key={p._id}
              property={p}
              onRemoved={feed.refresh}
            />
          ))}
        </View>
        {!!feed.nextCursor && (
          <Button
            title="Load more properties"
            secondary
            disabled={feed.loading}
            onPress={feed.loadMore}
          />
        )}
        {!feed.loading && rows.length === 0 && (
          <Empty
            title="Keep your favourites close"
            text="Tap the heart on a property to save it here. Sold listings are no longer shown."
          />
        )}
      </Protected>
    </MarketplaceShell>
  );
}
export function ProfileScreen() {
  const user = useAuthStore((x) => x.user),
    router = useRouter(),
    action = useAction(),
    [expandedSection, setExpandedSection] = useState<string | null>(null),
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
    myListings = useData(user ? "/properties/mine" : null, [user?.id]),
    mySaved = useData(user ? "/users/wishlist" : null, [user?.id]);

  useEffect(() => {
    void authService.getMe().catch(() => { });
  }, []);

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
    if (newPassword.length < 6) {
      setPasswordError("New password must be at least 6 characters long.");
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

  const isApproved = approved(user);

  return (
    <MarketplaceShell title="Your account">
      <Protected>
        {user && (
          <View style={{ gap: 20 }}>
            {/* Top Profile Header Card */}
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
                      <View style={profileStyles.contactItem}>
                        <MaterialIcons name="phone" size={15} color="#64748B" />
                        <Text style={profileStyles.contactText}>
                          {user.mobile ? `+91 ${user.mobile}` : "No mobile"}
                        </Text>
                      </View>
                      {!!user.email && (
                        <View style={profileStyles.contactItem}>
                          <MaterialIcons name="email" size={15} color="#64748B" />
                          <Text style={profileStyles.contactText}>{user.email}</Text>
                        </View>
                      )}
                    </View>
                    <View style={profileStyles.badgeRow}>
                      <View style={isApproved ? profileStyles.approvedBadge : profileStyles.pendingBadge}>
                        <MaterialIcons
                          name={isApproved ? "verified" : "schedule"}
                          size={14}
                          color={isApproved ? "#059669" : "#D97706"}
                        />
                        <Text style={isApproved ? profileStyles.approvedBadgeText : profileStyles.pendingBadgeText}>
                          {isApproved ? "✓ Identity Approved" : "Identity Verification Pending"}
                        </Text>
                      </View>
                      <View style={profileStyles.roleBadge}>
                        <Text style={profileStyles.roleBadgeText}>
                          {user.role === "user" ? "Property Owner / Buyer" : String(user.role).toUpperCase()}
                        </Text>
                      </View>
                    </View>
                  </View>
                </View>

                {/* Right side stats & action */}
                <View style={profileStyles.statsRow}>
                  <TouchableOpacity
                    style={profileStyles.statTile}
                    onPress={() => toggleSection("my_properties")}
                    activeOpacity={0.8}
                  >
                    <View style={[profileStyles.statTileIconWrap, { backgroundColor: "#EFF6FF" }]}>
                      <MaterialIcons name="apartment" size={20} color="#0A45B5" />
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
                    <View style={[profileStyles.statTileIconWrap, { backgroundColor: "#FDF2F8" }]}>
                      <MaterialIcons name="favorite" size={20} color="#DB2777" />
                    </View>
                    <View>
                      <Text style={profileStyles.statTileVal}>{mySaved.data?.length ?? 0}</Text>
                      <Text style={profileStyles.statTileLabel}>Wishlist</Text>
                    </View>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={profileStyles.editProfileBtn}
                    onPress={() => toggleSection("personal_info")}
                    activeOpacity={0.8}
                  >
                    <MaterialIcons name="edit" size={16} color="#0A45B5" />
                    <Text style={profileStyles.editProfileBtnText}>Edit Profile</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>

            <Text style={profileStyles.sectionTitle}>Account & preferences</Text>

            {/* 1. Personal Information Option */}
            <View style={{ gap: 10 }}>
              <TouchableOpacity
                style={[
                  profileStyles.optionCard,
                  expandedSection === "personal_info" && profileStyles.optionCardActive,
                ]}
                onPress={() => toggleSection("personal_info")}
                activeOpacity={0.8}
              >
                <View style={[profileStyles.optionIconBox, { backgroundColor: "#EFF6FF" }]}>
                  <MaterialIcons name="manage-accounts" size={22} color="#0A45B5" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={profileStyles.optionTitle}>Personal information</Text>
                  <Text style={profileStyles.optionSubtitle}>Update your name, email, and contact details</Text>
                </View>
                <MaterialIcons
                  name={expandedSection === "personal_info" ? "keyboard-arrow-up" : "keyboard-arrow-down"}
                  size={24}
                  color={expandedSection === "personal_info" ? "#0A45B5" : "#94A3B8"}
                />
              </TouchableOpacity>

              {expandedSection === "personal_info" && (
                <View style={profileStyles.expandableBox}>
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
                      style={profileStyles.saveBtn}
                      onPress={handleSaveProfile}
                      disabled={action.busy}
                      activeOpacity={0.8}
                    >
                      {action.busy ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <MaterialIcons name="check" size={18} color="#FFFFFF" />
                      )}
                      <Text style={profileStyles.saveBtnText}>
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
            <View style={{ gap: 10 }}>
              <TouchableOpacity
                style={[
                  profileStyles.optionCard,
                  expandedSection === "security" && profileStyles.optionCardActive,
                ]}
                onPress={() => toggleSection("security")}
                activeOpacity={0.8}
              >
                <View style={[profileStyles.optionIconBox, { backgroundColor: "#EEF2FF" }]}>
                  <MaterialIcons name="lock-outline" size={22} color="#4F46E5" />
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
                <MaterialIcons
                  name={expandedSection === "security" ? "keyboard-arrow-up" : "keyboard-arrow-down"}
                  size={24}
                  color={expandedSection === "security" ? "#0A45B5" : "#94A3B8"}
                />
              </TouchableOpacity>

              {expandedSection === "security" && (
                <View style={profileStyles.expandableBox}>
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
                        placeholder="At least 6 characters"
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
                      Must be at least 6 characters. Avoid common words or sequential numbers.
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
                        <>Confirmation alert will be sent to <Text style={{ fontWeight: "700", color: "#0A45B5" }}>{user.email}</Text></>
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
                        (((hasExistingPassword && !oldPassword) || !newPassword || !confirmPassword || passwordBusy)) && { opacity: 0.7 },
                      ]}
                      onPress={handleChangePassword}
                      disabled={passwordBusy || (hasExistingPassword && !oldPassword) || !newPassword || !confirmPassword}
                      activeOpacity={0.8}
                    >
                      {passwordBusy ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <MaterialIcons name={hasExistingPassword ? "lock-reset" : "add-moderator"} size={18} color="#FFFFFF" />
                      )}
                      <Text style={profileStyles.saveBtnText}>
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

            {/* 3. My Posted Properties Option */}
            <View style={{ gap: 10 }}>
              <TouchableOpacity
                style={[
                  profileStyles.optionCard,
                  expandedSection === "my_properties" && profileStyles.optionCardActive,
                ]}
                onPress={() => toggleSection("my_properties")}
                activeOpacity={0.8}
              >
                <View style={[profileStyles.optionIconBox, { backgroundColor: "#ECFDF5" }]}>
                  <MaterialIcons name="real-estate-agent" size={22} color="#059669" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={profileStyles.optionTitle}>My posted properties</Text>
                  <Text style={profileStyles.optionSubtitle}>Manage listings, review status, and track verifications</Text>
                </View>
                <View style={profileStyles.countPill}>
                  <Text style={profileStyles.countPillText}>{myListings.data?.length ?? 0} Listed</Text>
                </View>
                <MaterialIcons
                  name={expandedSection === "my_properties" ? "keyboard-arrow-up" : "keyboard-arrow-down"}
                  size={24}
                  color={expandedSection === "my_properties" ? "#0A45B5" : "#94A3B8"}
                />
              </TouchableOpacity>

              {expandedSection === "my_properties" && (
                <View style={profileStyles.expandableBox}>
                  <View style={profileStyles.expandableHeader}>
                    <View style={{ gap: 2 }}>
                      <Text style={profileStyles.expandableTitle}>Your Property Portfolio</Text>
                      <Text style={{ fontSize: 13, color: "#64748B" }}>
                        {myListings.data?.length || 0} active listing(s) associated with this account
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={profileStyles.postNewBtn}
                      onPress={() => router.push("/post")}
                      activeOpacity={0.8}
                    >
                      <MaterialIcons name="add" size={16} color="#FFFFFF" />
                      <Text style={profileStyles.postNewBtnText}>Post New</Text>
                    </TouchableOpacity>
                  </View>

                  {myListings.loading && (
                    <View style={{ padding: 20, alignItems: "center" }}>
                      <ActivityIndicator size="small" color="#0A45B5" />
                    </View>
                  )}

                  {!myListings.loading && myListings.data?.length > 0 && (
                    <View style={{ gap: 12 }}>
                      {myListings.data.map((p: any) => (
                        <View key={p._id} style={profileStyles.listingCardRow}>
                          <PropertyImage
                            source={{ uri: resolvePropertyPhotoUrl(p) }}
                            fallbackUri={getFallbackPropertyPhotoUrl(p)}
                            thumbnailWidth={400}
                            style={profileStyles.listingThumbnail}
                            resizeMode="cover"
                          />
                          <View style={{ flex: 1, minWidth: 160, gap: 3 }}>
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                              <Text style={{ fontSize: 15, fontWeight: "700", color: "#0B1B3F" }}>
                                {label(p)}
                              </Text>
                              <View style={[
                                profileStyles.approvedBadge,
                                { backgroundColor: p.status === "verified" ? "#ECFDF5" : "#EFF6FF", borderColor: p.status === "verified" ? "#A7F3D0" : "#DBEAFE" }
                              ]}>
                                <Text style={{ fontSize: 11, fontWeight: "700", color: p.status === "verified" ? "#059669" : "#0A45B5" }}>
                                  {p.status?.replaceAll("_", " ")?.toUpperCase()}
                                </Text>
                              </View>
                            </View>
                            <Text style={{ fontSize: 12, color: "#64748B" }}>
                              {p.location?.district || "Bihar"} · {p.totalArea || "N/A"} sq ft
                            </Text>
                            <Text style={{ fontSize: 14, fontWeight: "800", color: "#0A45B5" }}>
                              {money(p.price)}
                            </Text>
                          </View>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                            {["draft", "correction_required"].includes(p.status) && (
                              <TouchableOpacity
                                style={profileStyles.cancelBtn}
                                onPress={() => router.push({ pathname: "/post", params: { id: p._id } } as any)}
                              >
                                <MaterialIcons name="edit" size={14} color="#64748B" />
                                <Text style={profileStyles.cancelBtnText}>Edit</Text>
                              </TouchableOpacity>
                            )}
                            <TouchableOpacity
                              style={profileStyles.editProfileBtn}
                              onPress={() => router.push(`/verification/${p._id}` as any)}
                            >
                              <MaterialIcons name="timeline" size={14} color="#0A45B5" />
                              <Text style={profileStyles.editProfileBtnText}>Track</Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      ))}
                    </View>
                  )}

                  {!myListings.loading && (!myListings.data || myListings.data.length === 0) && (
                    <View style={{ alignItems: "center", padding: 24, gap: 10 }}>
                      <MaterialIcons name="roofing" size={40} color="#94A3B8" />
                      <Text style={{ fontSize: 15, fontWeight: "700", color: "#0B1B3F" }}>
                        No properties listed yet
                      </Text>
                      <Text style={{ fontSize: 13, color: "#64748B", textAlign: "center", maxWidth: 360 }}>
                        List your plot, apartment, or commercial space with map boundary pinning and platform document review.
                      </Text>
                      <TouchableOpacity
                        style={[profileStyles.saveBtn, { marginTop: 6 }]}
                        onPress={() => router.push("/post")}
                      >
                        <MaterialIcons name="add" size={18} color="#FFFFFF" />
                        <Text style={profileStyles.saveBtnText}>Post Property Now</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              )}
            </View>

            {/* 3. Wishlist Option */}
            <TouchableOpacity
              style={profileStyles.optionCard}
              onPress={() => router.push("/saved")}
              activeOpacity={0.8}
            >
              <View style={[profileStyles.optionIconBox, { backgroundColor: "#FDF2F8" }]}>
                <MaterialIcons name="favorite-border" size={22} color="#DB2777" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={profileStyles.optionTitle}>Wishlist</Text>
                <Text style={profileStyles.optionSubtitle}>Your saved properties and inspection shortlist</Text>
              </View>
              <View style={[profileStyles.countPill, { backgroundColor: "#FDF2F8", borderColor: "#FCE7F3" }]}>
                <Text style={[profileStyles.countPillText, { color: "#DB2777" }]}>
                  {mySaved.data?.length ?? 0} Saved
                </Text>
              </View>
              <MaterialIcons name="chevron-right" size={22} color="#94A3B8" />
            </TouchableOpacity>

            {/* 4. Identity Verification (KYC) Option */}
            <View style={{ gap: 10 }}>
              <TouchableOpacity
                style={[
                  profileStyles.optionCard,
                  expandedSection === "kyc" && profileStyles.optionCardActive,
                ]}
                onPress={() => toggleSection("kyc")}
                activeOpacity={0.8}
              >
                <View style={[profileStyles.optionIconBox, { backgroundColor: "#F5F3FF" }]}>
                  <MaterialIcons name="verified-user" size={22} color="#7C3AED" />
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
                  color={expandedSection === "kyc" ? "#0A45B5" : "#94A3B8"}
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
                    <MaterialIcons name="open-in-new" size={16} color="#0A45B5" />
                    <Text style={profileStyles.editProfileBtnText}>Open KYC Document Center</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>

            {/* 5. Conversations Option */}
            <TouchableOpacity
              style={profileStyles.optionCard}
              onPress={() => router.push("/messages")}
              activeOpacity={0.8}
            >
              <View style={[profileStyles.optionIconBox, { backgroundColor: "#EFF6FF" }]}>
                <MaterialIcons name="chat-bubble-outline" size={22} color="#0A45B5" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={profileStyles.optionTitle}>Conversations</Text>
                <Text style={profileStyles.optionSubtitle}>Direct chat with assigned advisor and verifier</Text>
              </View>
              <MaterialIcons name="chevron-right" size={22} color="#94A3B8" />
            </TouchableOpacity>

            {/* Staff Dashboard (if staff) */}
            {user.role !== "user" && dashboardRoutes[user.role] && (
              <TouchableOpacity
                style={profileStyles.optionCard}
                onPress={() => router.push(dashboardRoutes[user.role] as any)}
                activeOpacity={0.8}
              >
                <View style={[profileStyles.optionIconBox, { backgroundColor: "#FFF7ED" }]}>
                  <MaterialIcons name="dashboard" size={22} color="#EA580C" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={profileStyles.optionTitle}>Staff dashboard</Text>
                  <Text style={profileStyles.optionSubtitle}>Assigned work, queue inspections, and reviews</Text>
                </View>
                <MaterialIcons name="chevron-right" size={22} color="#94A3B8" />
              </TouchableOpacity>
            )}

            {/* Log out Button */}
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
              <MaterialIcons name="logout" size={18} color="#E11D48" />
              <Text style={profileStyles.logoutBtnText}>Log out of MalikSe</Text>
            </TouchableOpacity>

            {/* Password Change Confirmation Modal Window */}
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
                      <MaterialIcons name="mark-email-read" size={24} color="#0A45B5" />
                      <View style={{ flex: 1 }}>
                        <Text style={profileStyles.modalMailTitle}>Confirmation Email Sent</Text>
                        <Text style={profileStyles.modalMailSubtitle}>
                          A security confirmation has been dispatched to{"\n"}
                          <Text style={{ fontWeight: "700", color: "#0A45B5" }}>{passwordSuccessModal.email}</Text>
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
                    <View style={[profileStyles.modalMailBox, { backgroundColor: "#EFF6FF", borderColor: "#DBEAFE" }]}>
                      <MaterialIcons name="security" size={24} color="#0A45B5" />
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
          </View>
        )}
      </Protected>
    </MarketplaceShell>
  );
}
export function ListingsScreen() {
  const user = useAuthStore((x) => x.user),
    router = useRouter(),
    feed = useData(user ? "/properties/mine" : null, [user?.id]);
  return (
    <MarketplaceShell
      title="Your Listings"
      subtitle="Manage your portfolio"
      back
    >
      <Protected>
        <View style={s.between}>
          <Tag>{feed.data?.length || 0} listings</Tag>
          <Button
            title="Post new"
            icon="add"
            onPress={() => router.push("/post")}
          />
        </View>
        <ErrorBox text={feed.error} />
        {feed.loading && <ActivityIndicator />}
        {feed.data?.map((p: any) => (
          <View key={p._id} style={s.panel}>
            <View style={s.between}>
              <Tag green={p.status === "verified"}>
                {p.status.replaceAll("_", " ")}
              </Tag>
              <Text style={s.small}>ID: {p._id.slice(-8)}</Text>
            </View>
            <Text style={s.h2}>{label(p)}</Text>
            <Text style={s.muted}>
              {p.location.district} · {p.totalArea} sq ft
            </Text>
            <Text style={s.price}>{money(p.price)}</Text>
            {!!p.rejectionReason && <ErrorBox text={p.rejectionReason} />}
            <View style={s.wrap}>
              {["draft", "correction_required"].includes(p.status) && (
                <Button
                  secondary
                  title="Edit listing"
                  icon="edit"
                  onPress={() =>
                    router.push({
                      pathname: "/post",
                      params: { id: p._id },
                    } as any)
                  }
                />
              )}
              <Button
                secondary
                title="Track verification"
                onPress={() => router.push(`/verification/${p._id}` as any)}
              />
            </View>
          </View>
        ))}
        {!!feed.nextCursor && (
          <Button
            title="Load more properties"
            secondary
            disabled={feed.loading}
            onPress={feed.loadMore}
          />
        )}
        {feed.data?.length === 0 && (
          <Empty
            title="Your first listing starts here"
            text="Create a draft, add details, and submit it to your assigned reviewer."
          />
        )}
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
                Upload clear identity documents. JPG, PNG or PDF, up to 5 MB
                each; maximum 3 files.
              </Text>
              <Button
                title="Choose documents"
                secondary
                icon="cloud-upload"
                onPress={() =>
                  action.run(async () => {
                    const result = await DocumentPicker.getDocumentAsync({
                      type: ["image/jpeg", "image/png", "application/pdf"],
                      multiple: true,
                      copyToCacheDirectory: true,
                    });
                    if (!result.canceled) setFiles(result.assets.slice(0, 3));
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
    if (!gate(true)) return;
    void action.run(async () => {
      const result = await userService.toggleWishlist(p._id);
      setSaved(result.isWishlisted);
    });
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
Zero Brokerage · Direct Owner Deal!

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
  const contact = (offer = false) =>
    action.run(async () => {
      if (!gate(true)) return;
      if (currentUser?.role === "user" && !currentUser?.termsAcceptedAt && !termsConfirmed) {
        throw new Error("Please accept MalikSe's Terms & Conditions before contacting assigned staff or making an offer.");
      }
      if (currentUser?.role === "user" && !currentUser?.termsAcceptedAt && termsConfirmed) {
        await userService.acceptTerms();
      }
      if (offer && offerRequest.current?.amount !== amount)
        offerRequest.current = { amount, key: randomUUID() };
      const conversation = (
        await api.post("/inquiries", {
          propertyId: id,
          message,
          termsAccepted: true,
          ...(offer
            ? {
              offerAmount: Number(amount),
              requestKey: offerRequest.current?.key,
            }
            : {}),
        })
      ).data;
      router.push({
        pathname: "/messages",
        params: { inquiryId: conversation._id },
      } as any);
    });

  return (
    <MarketplaceShell back={false}>
      <ErrorBox text={feed.error || action.error} />
      {feed.loading && (
        <View style={{ paddingVertical: 48, alignItems: "center" }}>
          <ActivityIndicator size="large" color={C.blue} />
        </View>
      )}

      {p && (
        <View style={{ gap: 20 }}>
          {/* 1. Top Navigation Row: Back Button + Share & Save (Breadcrumbs Removed) */}
          <View style={detailStyles.topNavRow}>
            <View style={detailStyles.navLeftGroup}>
              <TouchableOpacity
                style={detailStyles.backBtn}
                onPress={handleBack}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Back to properties"
              >
                <MaterialIcons name="arrow-back" size={18} color="#0A45B5" />
                <Text style={detailStyles.backBtnText}>Back to properties</Text>
              </TouchableOpacity>
            </View>

            <View style={detailStyles.navRightGroup}>
              <TouchableOpacity
                style={detailStyles.actionPillBtn}
                onPress={handleShare}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Share property"
              >
                <MaterialIcons
                  name={copied ? "check" : "share"}
                  size={16}
                  color={copied ? "#059669" : "#475A82"}
                />
                <Text
                  style={[
                    detailStyles.actionPillText,
                    copied && { color: "#059669", fontWeight: "700" },
                  ]}
                >
                  {copied ? "Link Copied!" : "Share"}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  detailStyles.actionPillBtn,
                  saved && detailStyles.actionPillBtnActive,
                ]}
                onPress={handleToggleSave}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={saved ? "Saved to wishlist" : "Save property"}
              >
                <MaterialIcons
                  name={saved ? "favorite" : "favorite-border"}
                  size={16}
                  color={saved ? "#EF4444" : "#475A82"}
                />
                <Text
                  style={[
                    detailStyles.actionPillText,
                    saved && { color: "#EF4444", fontWeight: "700" },
                  ]}
                >
                  {saved ? "Saved" : "Save"}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={detailStyles.actionPillBtn}
                onPress={() => router.push({ pathname: "/support", params: { referenceKind: "property", referenceId: String(p._id) } } as any)}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Report this listing"
              >
                <MaterialIcons name="flag" size={16} color="#475A82" />
                <Text style={detailStyles.actionPillText}>Report</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* 2. Top Property Header Block (Above Photos) */}
          <View style={detailStyles.titleCard}>
            <View style={detailStyles.headerLocationRow}>
              <MaterialIcons name="place" size={17} color="#0A45B5" />
              <Text style={detailStyles.headerLocationText}>
                {p.location?.district || "Patna"},{" "}
                {p.location?.state || "Bihar"}
                {p.location?.block ? ` · ${p.location.block}` : ""}
                {p.location?.pincode ? ` (${p.location.pincode})` : ""}
              </Text>
            </View>

            <Text style={detailStyles.propertyTitle}>{displayTitle}</Text>

            <View style={detailStyles.headerBadgesRow}>
              <View style={detailStyles.verifiedPill}>
                <MaterialIcons name="verified" size={14} color="#059669" />
                <Text style={detailStyles.verifiedPillText}>
                  Platform-Reviewed Property
                </Text>
              </View>

              <View style={detailStyles.directOwnerPill}>
                <MaterialIcons name="handshake" size={14} color="#1D4ED8" />
                <Text style={detailStyles.directOwnerPillText}>
                  Direct Owner · Zero Brokerage
                </Text>
              </View>

              <View style={detailStyles.typePill}>
                <Text style={detailStyles.typePillText}>
                  {String(p.type || "Land").toUpperCase()}
                </Text>
              </View>

              {p.location?.mauza && (
                <View style={detailStyles.typePill}>
                  <Text style={detailStyles.typePillText}>
                    Mauza: {p.location.mauza}
                  </Text>
                </View>
              )}
            </View>
          </View>

          {/* 3. Hero Photo Showcase Gallery */}
          <View style={detailStyles.galleryContainer}>
            <View
              style={[
                detailStyles.heroPhotoWrap,
                { height: isDesktop ? 450 : 280 },
              ]}
            >
              {heroPhotoUrl ? (
                <PropertyImage
                  source={{ uri: heroPhotoUrl }}
                  fallbackUri={getFallbackPropertyPhotoUrl(p, selectedPhotoIndex)}
                  thumbnailWidth={1200}
                  isPublic
                  style={StyleSheet.absoluteFill}
                  resizeMode="contain"
                />
              ) : (
                <View
                  style={[
                    StyleSheet.absoluteFill,
                    s.placeholder,
                    { backgroundColor: "#F1F5F9" },
                  ]}
                >
                  <Icon name="home-work" size={72} color="#94A3B8" />
                </View>
              )}

              {/* Floating Back Button for Touch / Mobile Screens */}
              {!isDesktop && (
                <TouchableOpacity
                  style={detailStyles.floatingBackBtn}
                  onPress={handleBack}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="Back"
                >
                  <MaterialIcons name="arrow-back" size={20} color="#0B1B3F" />
                </TouchableOpacity>
              )}

              {/* Photo Counter */}
              {photos.length > 0 && (
                <View style={detailStyles.heroPhotoCounter}>
                  <MaterialIcons name="photo-camera" size={14} color="#FFFFFF" />
                  <Text style={detailStyles.heroPhotoCounterText}>
                    {selectedPhotoIndex + 1} / {photos.length} Photos
                  </Text>
                </View>
              )}
            </View>

            {/* Clickable Thumbnail Gallery Strip */}
            {photos.length > 1 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={detailStyles.thumbnailsRow}
              >
                {photos.map((uri: string, index: number) => {
                  const isActive = index === selectedPhotoIndex;
                  return (
                    <TouchableOpacity
                      key={uri + index}
                      onPress={() => setSelectedPhotoIndex(index)}
                      activeOpacity={0.8}
                      style={[
                        detailStyles.thumbItem,
                        isActive && detailStyles.thumbItemActive,
                      ]}
                    >
                      <PropertyImage
                        source={{ uri }}
                        fallbackUri={getFallbackPropertyPhotoUrl(p, index)}
                        thumbnailWidth={400}
                        isPublic
                        style={StyleSheet.absoluteFill}
                        resizeMode="cover"
                      />
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}
          </View>

          {/* 4. Master Two-Column Content Grid */}
          <View
            style={[
              detailStyles.mainLayoutGrid,
              isDesktop
                ? { flexDirection: "row", alignItems: "flex-start" }
                : { flexDirection: "column" },
            ]}
          >
            {/* Left Column: Comprehensive Property Information (NO Duplicate Price) */}
            <View style={[detailStyles.leftCol, !isDesktop && { flex: undefined, width: "100%" }]}>
              {/* Key Metrics Quick Strip */}
              <View style={detailStyles.metricsCard}>
                <View style={detailStyles.metricBox}>
                  <Text style={detailStyles.metricLabel}>Total Area</Text>
                  <Text style={detailStyles.metricValue}>
                    {area > 0 ? area.toLocaleString("en-IN") + " sq.ft" : "N/A"}
                  </Text>
                  {kattha && (
                    <Text style={detailStyles.metricSub}>
                      ~{kattha} Kattha ({decimal} Dec.)
                    </Text>
                  )}
                </View>

                {pricePerSqFt > 0 && (
                  <View style={detailStyles.metricBox}>
                    <Text style={detailStyles.metricLabel}>Rate</Text>
                    <Text style={detailStyles.metricValue}>
                      ₹{pricePerSqFt.toLocaleString("en-IN")}/sq.ft
                    </Text>
                    <Text style={detailStyles.metricSub}>
                      {p.negotiable ? "Negotiable" : "Fixed Price"}
                    </Text>
                  </View>
                )}

                {p.roadWidth && (
                  <View style={detailStyles.metricBox}>
                    <Text style={detailStyles.metricLabel}>Front Road</Text>
                    <Text style={detailStyles.metricValue}>
                      {p.roadWidth} Feet
                    </Text>
                    <Text style={detailStyles.metricSub}>Paved Access</Text>
                  </View>
                )}

                <View style={detailStyles.metricBox}>
                  <Text style={detailStyles.metricLabel}>Possession</Text>
                  <Text style={detailStyles.metricValue}>
                    {p.disclosures?.possessionStatus || "Immediate"}
                  </Text>
                  <Text style={detailStyles.metricSub}>Ready for Registry</Text>
                </View>
              </View>

              {/* Platform Review Summary */}
              <View style={detailStyles.trustRibbonCard}>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <MaterialIcons name="verified-user" size={20} color="#15803D" />
                  <Text style={detailStyles.trustRibbonTitle}>
                    MALIKSE PLATFORM REVIEW SUMMARY
                  </Text>
                </View>

                <View style={detailStyles.trustBadgesGrid}>
                  <View style={detailStyles.trustBadgeBox}>
                    <MaterialIcons name="check-circle" size={17} color="#16A34A" />
                    <Text style={detailStyles.trustBadgeBoxText}>
                      Owner Documents Screened
                    </Text>
                  </View>

                  <View style={detailStyles.trustBadgeBox}>
                    <MaterialIcons name="check-circle" size={17} color="#16A34A" />
                    <Text style={detailStyles.trustBadgeBoxText}>
                      Location &amp; GPS Pin Checked
                    </Text>
                  </View>

                  <View style={detailStyles.trustBadgeBox}>
                    <MaterialIcons name="check-circle" size={17} color="#16A34A" />
                    <Text style={detailStyles.trustBadgeBoxText}>
                      Loan &amp; Dispute Disclosures Noted
                    </Text>
                  </View>

                  <View style={detailStyles.trustBadgeBox}>
                    <MaterialIcons name="check-circle" size={17} color="#16A34A" />
                    <Text style={detailStyles.trustBadgeBoxText}>
                      Dedicated Field Advisor Assigned
                    </Text>
                  </View>
                </View>

                <Text style={{ fontSize: 12, lineHeight: 18, color: "#475569", marginTop: 8 }}>
                  MalikSe staff check owner KYC IDs, submitted property documents, and map coordinates (with site visits when applicable). A Verified badge means MalikSe reviewed the listing and does not guarantee legal title.
                </Text>
              </View>

              {/* Overview & Key Specifications Grid */}
              <View style={detailStyles.cardSection}>
                <Text style={detailStyles.sectionHeading}>
                  Overview & Specifications
                </Text>
                <View style={detailStyles.specsGrid}>
                  <View style={detailStyles.specBox}>
                    <Text style={detailStyles.specLabel}>Property Type</Text>
                    <Text style={detailStyles.specValue}>
                      {String(p.type || "Land").toUpperCase()}
                    </Text>
                  </View>

                  <View style={detailStyles.specBox}>
                    <Text style={detailStyles.specLabel}>Sellable Area</Text>
                    <Text style={detailStyles.specValue}>
                      {area > 0 ? area.toLocaleString("en-IN") + " sq ft" : "N/A"}
                    </Text>
                  </View>

                  {p.roadWidth && (
                    <View style={detailStyles.specBox}>
                      <Text style={detailStyles.specLabel}>Front Road Width</Text>
                      <Text style={detailStyles.specValue}>
                        {p.roadWidth} ft Wide Road
                      </Text>
                    </View>
                  )}

                  <View style={detailStyles.specBox}>
                    <Text style={detailStyles.specLabel}>Bank Loan</Text>
                    <Text style={detailStyles.specValue}>
                      {p.disclosures?.loanEligible ? "Eligible for Loan" : "Inquire with Staff"}
                    </Text>
                  </View>

                  <View style={detailStyles.specBox}>
                    <Text style={detailStyles.specLabel}>Ownership</Text>
                    <Text style={detailStyles.specValue}>
                      {p.disclosures?.ownershipType || "Freehold / Direct Owner"}
                    </Text>
                  </View>

                  <View style={detailStyles.specBox}>
                    <Text style={detailStyles.specLabel}>Boundary Wall</Text>
                    <Text style={detailStyles.specValue}>
                      {p.disclosures?.boundaryWall ? "Constructed / Marked" : "Open Plot"}
                    </Text>
                  </View>
                </View>
              </View>

              {/* Property Land Reference Details (Self-Reported / Screened) */}
              {(p.khata || p.khesra || p.location?.mauza || p.location?.policeStation) && (
                <View style={detailStyles.revenueCard}>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <MaterialIcons name="account-balance" size={18} color="#1D4ED8" />
                    <Text style={detailStyles.revenueLabel}>
                      LAND REFERENCE DETAILS (SELF-REPORTED · VERIFY AT LAND.BIHAR.GOV.IN)
                    </Text>
                  </View>

                  <View style={detailStyles.revenueGrid}>
                    {p.khata && (
                      <View style={detailStyles.revenueItem}>
                        <Text style={detailStyles.specLabel}>Khata Number</Text>
                        <Text style={detailStyles.revenueValue}>{p.khata}</Text>
                      </View>
                    )}

                    {p.khesra && (
                      <View style={detailStyles.revenueItem}>
                        <Text style={detailStyles.specLabel}>Khesra (Plot) Number</Text>
                        <Text style={detailStyles.revenueValue}>{p.khesra}</Text>
                      </View>
                    )}

                    {p.location?.mauza && (
                      <View style={detailStyles.revenueItem}>
                        <Text style={detailStyles.specLabel}>Mauza / Village</Text>
                        <Text style={detailStyles.revenueValue}>{p.location.mauza}</Text>
                      </View>
                    )}

                    {p.location?.policeStation && (
                      <View style={detailStyles.revenueItem}>
                        <Text style={detailStyles.specLabel}>Police Station (Thana)</Text>
                        <Text style={detailStyles.revenueValue}>{p.location.policeStation}</Text>
                      </View>
                    )}
                  </View>
                </View>
              )}

              <GovernmentDisclaimerCard compact />

              {/* Detailed Description */}
              <View style={detailStyles.cardSection}>
                <Text style={detailStyles.sectionHeading}>
                  About This Property
                </Text>
                <Text style={detailStyles.descriptionText}>
                  {p.description ||
                    "This property is listed directly by the owner on MalikSe after platform staff screening of submitted details and location. Direct communication keeps negotiations transparent without broker commissions."}
                </Text>
              </View>

              {/* Interactive Property Map */}
              <View style={detailStyles.mapCard}>
                <View style={detailStyles.mapHeader}>
                  <View style={detailStyles.mapHeaderLeft}>
                    <MaterialIcons name="satellite-alt" size={20} color="#0A45B5" />
                    <Text style={detailStyles.sectionHeading}>
                      Location Map &amp; Boundary Pinning
                    </Text>
                  </View>
                  {p.location?.lat && p.location?.lng && (
                    <View style={detailStyles.mapCoordTag}>
                      <Text style={detailStyles.mapCoordTagText}>
                        {Number(p.location.lat).toFixed(4)},{" "}
                        {Number(p.location.lng).toFixed(4)}
                      </Text>
                    </View>
                  )}
                </View>

                <View style={{ height: 380 }}>
                  <VerifiedPropertyMap properties={[p]} onSelect={() => { }} />
                </View>
              </View>

              {/* Assigned Advisory & Support Team */}
              <View style={detailStyles.advisorCard}>
                <View style={detailStyles.advisorAvatar}>
                  <MaterialIcons name="support-agent" size={28} color="#0A45B5" />
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={detailStyles.sectionHeading}>
                    Assigned Property Advisory Team
                  </Text>
                  <Text style={detailStyles.sectionSub}>
                    A dedicated MalikSe Advisor screens submitted details, coordinates site visits when applicable, and assists with direct communication.
                  </Text>
                  <Text style={detailStyles.advisorRolePill}>
                    Active Local Advisor Assigned
                  </Text>
                </View>
              </View>
            </View>

            {/* Right Column: Sticky Contact & Direct Offer Card */}
            <View style={[detailStyles.rightCol, isDesktop ? { width: 380 } : { width: "100%" }]}>
              <View style={detailStyles.stickyCard}>
                <View style={{ gap: 6 }}>
                  <Text style={{ fontSize: 13, fontWeight: "600", color: "#64748B" }}>
                    Listing Price
                  </Text>
                  <View style={{ flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", gap: 8 }}>
                    <Text style={detailStyles.mainPriceText}>
                      {money(p.price)}
                    </Text>
                    {pricePerSqFt > 0 && (
                      <Text style={detailStyles.rateText}>
                        ₹{pricePerSqFt.toLocaleString("en-IN")}/sq.ft
                      </Text>
                    )}
                  </View>
                  {p.negotiable && (
                    <View style={detailStyles.negotiableBadge}>
                      <Text style={detailStyles.negotiableBadgeText}>
                        ✓ Price Negotiable
                      </Text>
                    </View>
                  )}
                  <Text style={{ fontSize: 12, fontWeight: "600", color: "#059669", marginTop: 2 }}>
                    Direct Owner Deal · Zero Brokerage Fee
                  </Text>
                </View>

                {Boolean(currentUser?.id && currentUser?.role === "user" && !currentUser?.termsAcceptedAt) && (
                  <TouchableOpacity
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: termsConfirmed }}
                    onPress={() => setTermsConfirmed((v) => !v)}
                    activeOpacity={0.8}
                    style={{
                      flexDirection: "row",
                      alignItems: "flex-start",
                      gap: 8,
                      padding: 10,
                      borderRadius: 12,
                      backgroundColor: "#FFFBEB",
                      borderWidth: 1,
                      borderColor: "#FDE68A",
                      marginBottom: 8,
                    }}
                  >
                    <MaterialIcons
                      name={termsConfirmed ? "check-box" : "check-box-outline-blank"}
                      size={18}
                      color={termsConfirmed ? "#0B8A3E" : "#64748B"}
                    />
                    <Text style={{ fontSize: 12, lineHeight: 17, color: "#0B1B3F", flex: 1 }}>
                      I agree to MalikSe&apos;s{" "}
                      <Text
                        style={{ textDecorationLine: "underline", fontWeight: "700" }}
                        onPress={() => router.push("/terms-and-conditions" as any)}
                      >
                        Terms &amp; Conditions
                      </Text>{" "}
                      before contacting staff or submitting an offer.
                    </Text>
                  </TouchableOpacity>
                )}

                {/* Primary Action Button: Chat with Assigned Staff */}
                <TouchableOpacity
                  style={[detailStyles.primaryChatBtn, Boolean(currentUser?.id && currentUser?.role === "user" && !currentUser?.termsAcceptedAt && !termsConfirmed) && { opacity: 0.6 }]}
                  onPress={() => contact(false)}
                  disabled={action.busy || Boolean(currentUser?.id && currentUser?.role === "user" && !currentUser?.termsAcceptedAt && !termsConfirmed)}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="Chat with assigned staff"
                >
                  <MaterialIcons name="chat-bubble-outline" size={20} color="#FFFFFF" />
                  <Text style={detailStyles.primaryChatBtnText}>
                    {action.busy ? "Connecting..." : "Chat with Assigned Staff"}
                  </Text>
                </TouchableOpacity>

                {/* Secondary Action: Make an Offer Toggle */}
                <TouchableOpacity
                  style={detailStyles.offerToggleBtn}
                  onPress={() => setShowOfferForm(!showOfferForm)}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Make an offer"
                >
                  <MaterialIcons
                    name={showOfferForm ? "keyboard-arrow-up" : "local-offer"}
                    size={18}
                    color="#0B1B3F"
                  />
                  <Text style={detailStyles.offerToggleBtnText}>
                    {showOfferForm ? "Hide Offer Form" : "Make a Price Offer"}
                  </Text>
                </TouchableOpacity>

                {/* Expandable Make an Offer Section */}
                {showOfferForm && (
                  <View style={detailStyles.offerFormBox}>
                    <Text style={{ fontSize: 14, fontWeight: "700", color: "#0B1B3F" }}>
                      Send Private Price Offer
                    </Text>
                    <Text style={{ fontSize: 12, color: "#64748B", lineHeight: 16 }}>
                      Your offer goes directly to the property owner and assigned advisor for review.
                    </Text>

                    <Field
                      title="Offer Amount (₹)"
                      numeric
                      placeholder="e.g. 1800000"
                      value={amount}
                      onChangeText={setAmount}
                    />

                    <Field
                      title="Message to Team"
                      value={message}
                      onChangeText={setMessage}
                      multiline
                    />

                    <Button
                      title={action.busy ? "Sending..." : "Submit Private Offer"}
                      disabled={
                        action.busy || !Number(amount) || Number(amount) <= 0
                      }
                      onPress={() => contact(true)}
                    />
                  </View>
                )}

                {/* Safety & Direct Review Note */}
                <View style={detailStyles.assuranceBox}>
                  <MaterialIcons name="shield" size={18} color="#059669" />
                  <Text style={detailStyles.assuranceText}>
                    MalikSe Platform Review: Staff-screened owner submissions and direct communication without broker fees. Perform independent legal checks before purchasing.
                  </Text>
                </View>
              </View>
            </View>
          </View>

          {/* 5. Rich Share Property Modal Dialog */}
          <Modal
            visible={showShareModal}
            transparent
            animationType="fade"
            onRequestClose={() => setShowShareModal(false)}
          >
            <Pressable
              style={detailStyles.modalOverlay}
              onPress={() => setShowShareModal(false)}
            >
              <Pressable
                style={detailStyles.modalCard}
                onPress={(e) => e.stopPropagation()}
              >
                {/* Modal Header */}
                <View style={detailStyles.modalHeaderRow}>
                  <View style={detailStyles.modalHeaderLeft}>
                    <MaterialIcons name="share" size={22} color="#0A45B5" />
                    <Text style={detailStyles.modalHeaderTitle}>
                      Share Property
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={detailStyles.modalCloseBtn}
                    onPress={() => setShowShareModal(false)}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel="Close share modal"
                  >
                    <MaterialIcons name="close" size={20} color="#64748B" />
                  </TouchableOpacity>
                </View>

                {/* Property Mini Preview */}
                <View style={detailStyles.sharePropertyPreview}>
                  <View style={detailStyles.sharePropertyThumb}>
                    {heroPhotoUrl ? (
                      <PropertyImage
                        source={{ uri: heroPhotoUrl }}
                        fallbackUri={getFallbackPropertyPhotoUrl(p)}
                        thumbnailWidth={160}
                        isPublic
                        style={StyleSheet.absoluteFill}
                        resizeMode="cover"
                      />
                    ) : (
                      <View
                        style={[
                          StyleSheet.absoluteFill,
                          {
                            alignItems: "center",
                            justifyContent: "center",
                            backgroundColor: "#F1F5F9",
                          },
                        ]}
                      >
                        <MaterialIcons name="home-work" size={24} color="#94A3B8" />
                      </View>
                    )}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={detailStyles.sharePreviewTitle}
                      numberOfLines={1}
                    >
                      {displayTitle}
                    </Text>
                    <Text style={detailStyles.sharePreviewPrice}>
                      {price > 0 ? money(price) : "Price on Request"}
                    </Text>
                    <Text
                      style={detailStyles.sharePreviewLocation}
                      numberOfLines={1}
                    >
                      {p.location?.district || "Patna"},{" "}
                      {p.location?.state || "Bihar"}
                    </Text>
                  </View>
                </View>

                {/* One-Click Share Options */}
                <View style={detailStyles.shareChannelsRow}>
                  {/* WhatsApp */}
                  <TouchableOpacity
                    style={[detailStyles.shareChannelBtn, detailStyles.shareChannelWhatsapp]}
                    onPress={handleShareWhatsApp}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel="Share on WhatsApp"
                  >
                    <MaterialIcons name="chat" size={24} color="#16A34A" />
                    <Text style={detailStyles.shareChannelText}>WhatsApp</Text>
                  </TouchableOpacity>

                  {/* Telegram */}
                  <TouchableOpacity
                    style={[detailStyles.shareChannelBtn, detailStyles.shareChannelTelegram]}
                    onPress={handleShareTelegram}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel="Share on Telegram"
                  >
                    <MaterialIcons name="send" size={24} color="#0284C7" />
                    <Text style={detailStyles.shareChannelText}>Telegram</Text>
                  </TouchableOpacity>

                  {/* Email */}
                  <TouchableOpacity
                    style={[detailStyles.shareChannelBtn, detailStyles.shareChannelEmail]}
                    onPress={handleShareEmail}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel="Share via Email"
                  >
                    <MaterialIcons name="mail-outline" size={24} color="#4F46E5" />
                    <Text style={detailStyles.shareChannelText}>Email</Text>
                  </TouchableOpacity>
                </View>

                {/* Direct Link Copy */}
                <View style={detailStyles.copyLinkBox}>
                  <Text style={detailStyles.copyLinkLabel}>Or Copy Link</Text>
                  <View style={detailStyles.copyLinkInputRow}>
                    <TextInput
                      style={detailStyles.copyLinkInput}
                      value={typeof window !== "undefined" ? window.location.href : ""}
                      editable={false}
                      selectTextOnFocus
                    />
                    <TouchableOpacity
                      style={[
                        detailStyles.copyLinkBtn,
                        modalCopied && detailStyles.copyLinkBtnCopied,
                      ]}
                      onPress={handleCopyLink}
                      activeOpacity={0.8}
                      accessibilityRole="button"
                      accessibilityLabel="Copy property link"
                    >
                      <MaterialIcons
                        name={modalCopied ? "check" : "content-copy"}
                        size={16}
                        color="#FFFFFF"
                      />
                      <Text style={detailStyles.copyLinkBtnText}>
                        {modalCopied ? "Copied!" : "Copy"}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </Pressable>
            </Pressable>
          </Modal>
        </View>
      )}
    </MarketplaceShell>
  );
}
export function ChatsScreen() {
  const user = useAuthStore((x) => x.user),
    router = useRouter(),
    params = useLocalSearchParams(),
    [selected, setSelected] = useState(String(params.inquiryId || "")),
    [text, setText] = useState(""),
    [tabChoice, setTabChoice] = useState<"open" | "all" | "unread" | "closed" | null>(null),
    [searchQuery, setSearchQuery] = useState(""),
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
    feed = useData(user ? "/inquiries" : null, [user?.id]),
    chat = useData(user && selected ? `/inquiries/${selected}` : null, [
      user?.id,
    ]),
    messages = useData(
      user && selected ? `/inquiries/${selected}/messages` : null,
      [user?.id],
    ),
    action = useAction();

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
      void messages.refresh();
      void chat.refresh();
    }, 7000);
    return () => clearInterval(timer);
  }, [selected, user?.id, messages.refresh, chat.refresh]);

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
  const isStaffViewer = ["advisor", "verifier", "admin"].includes(user?.role || "");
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
  const needsTermsAcceptance = Boolean(user?.role === "user" && !user?.termsAcceptedAt);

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

  const isAdvisorInbox = user?.role === "advisor" || user?.role === "verifier";
  const activeTab: "open" | "all" | "unread" | "closed" =
    tabChoice ?? (isAdvisorInbox ? "open" : "all");
  const dealStatusOf = (row: any) =>
    typeof row?.dealId === "object" ? row.dealId?.status : undefined;
  const isClosedThread = (row: any) => {
    const ds = dealStatusOf(row);
    return Boolean(
      row?.propertyId?.status === "sold" ||
      row?.status === "rejected" ||
      (ds !== undefined && ["completed", "cancelled", "rejected"].includes(ds))
    );
  };
  const isSoldToBuyer = (row: any) =>
    Boolean(
      dealStatusOf(row) === "completed" ||
      (row?.propertyId?.status === "sold" && row?.status === "accepted")
    );

  const tabs: { id: "open" | "all" | "unread" | "closed"; label: string }[] = isAdvisorInbox
    ? [
      { id: "open", label: "Open chat" },
      { id: "all", label: "All" },
      { id: "closed", label: "Deal closed" },
    ]
    : [
      { id: "all", label: "All" },
      { id: "unread", label: "Unread" },
      { id: "closed", label: "Closed" },
    ];

  const filteredConversations = Array.isArray(feed.data)
    ? feed.data.filter((row: any) => {
      if (activeTab === "open" && isClosedThread(row)) return false;
      if (activeTab === "unread" && !row.unread && (!row.unreadCount || row.unreadCount <= 0)) {
        return false;
      }
      if (activeTab === "closed" && !isClosedThread(row)) return false;

      const q = searchQuery.trim().toLowerCase();
      if (!q) return true;
      const buyerFlag = identity(row.buyerId) === user?.id;
      const participant = buyerFlag ? row.staffId : row.buyerId;
      const participantName = (typeof participant === "object" && participant?.name) || "";
      const propTitle = row.propertyId?.title || "";
      const lastMsg = row.messages?.at(-1)?.text || row.message || "";
      return (
        participantName.toLowerCase().includes(q) ||
        propTitle.toLowerCase().includes(q) ||
        lastMsg.toLowerCase().includes(q)
      );
    })
    : [];

  return (
    <MarketplaceShell
      title={selected ? "Property conversation" : "Conversations"}
      subtitle="Private conversations with your assigned Advisor or Verifier."
    >
      <Protected>
        <ErrorBox
          text={feed.error || chat.error || messages.error || action.error || dealError}
        />
        {selected ? (
          <>
            <Button
              title="All conversations"
              secondary
              onPress={() => {
                setSelected("");
                void feed.refresh();
              }}
            />
            {Boolean(c) && (
              <>
                <View style={[s.panel, s.row, { flexWrap: "wrap" }]}>
                  <Pressable
                    accessibilityRole={isStaffViewer && otherId ? "button" : undefined}
                    accessibilityLabel={
                      isStaffViewer && otherId ? "View user profile and contact details" : undefined
                    }
                    disabled={!isStaffViewer || !otherId}
                    onPress={() => {
                      if (isStaffViewer && otherId) setProfileModalOpen(true);
                    }}
                    style={[s.row, { flex: 1, minWidth: 200 }]}
                  >
                    <View style={s.avatar}>
                      <Text style={s.avatarText}>{otherObj?.name?.[0] || "A"}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.h2}>{otherObj?.name || (isBuyer ? "Assigned staff" : "Buyer")}</Text>
                      <Text style={s.small}>
                        {c.propertyId?.title || "Property conversation"}
                      </Text>
                    </View>
                  </Pressable>
                  <View style={[s.row, { flexWrap: "wrap" }]}>
                    {Boolean(isStaffViewer && otherId) && (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => setProfileModalOpen(true)}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 5,
                          paddingHorizontal: 12,
                          paddingVertical: 6,
                          borderRadius: 999,
                          backgroundColor: "#FFF1C0",
                          borderWidth: 1,
                          borderColor: "rgba(232, 174, 0, 0.4)",
                        }}
                      >
                        <Icon name="person-outline" size={16} color={C.ink} />
                        <Text style={{ fontFamily: font, fontSize: 12, fontWeight: "800", color: C.ink }}>
                          Profile
                        </Text>
                      </Pressable>
                    )}
                    {Boolean(user?.role !== "admin" && otherId) && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={isBlockedByMe ? "Unblock user" : "Block user"}
                        disabled={blockBusy}
                        onPress={() => {
                          if (isBlockedByMe) void handleToggleBlock();
                          else setBlockConfirm((v) => !v);
                        }}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 5,
                          paddingHorizontal: 11,
                          paddingVertical: 6,
                          borderRadius: 999,
                          backgroundColor: isBlockedByMe ? "#ECFDF5" : "#FEF2F2",
                          borderWidth: 1,
                          borderColor: isBlockedByMe ? "#86EFAC" : "#FECACA",
                        }}
                      >
                        <Icon name={isBlockedByMe ? "lock-open" : "block"} size={15} color={isBlockedByMe ? "#166534" : "#B91C1C"} />
                        <Text style={{ fontFamily: font, fontSize: 12, fontWeight: "700", color: isBlockedByMe ? "#166534" : "#B91C1C" }}>
                          {blockBusy ? "Updating…" : isBlockedByMe ? "Unblock" : "Block"}
                        </Text>
                      </Pressable>
                    )}
                    {user?.role !== "admin" && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Report conversation"
                        onPress={() => router.push({ pathname: "/support", params: { referenceKind: "conversation", referenceId: selected } } as any)}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 5,
                          paddingHorizontal: 11,
                          paddingVertical: 6,
                          borderRadius: 999,
                          backgroundColor: "#FFF5F5",
                          borderWidth: 1,
                          borderColor: "#FECACA",
                        }}
                      >
                        <Icon name="flag" size={15} color="#B91C1C" />
                        <Text style={{ fontFamily: font, fontSize: 12, fontWeight: "700", color: "#B91C1C" }}>
                          Report
                        </Text>
                      </Pressable>
                    )}
                    <Tag green={!isClosedConversation || isSoldToBuyer(c)}>
                      {isSold
                        ? c.status === "accepted" || deal?.status === "completed"
                          ? "Sold"
                          : "Chat closed"
                        : isClosedConversation
                          ? "Chat closed"
                          : c.status}
                    </Tag>
                  </View>
                </View>

                {blockConfirm && !isBlockedByMe && (
                  <View style={[s.panel, { backgroundColor: "#FEF2F2", borderColor: "#FECACA", gap: 8 }]}>
                    <Text style={[s.cardTitle, { color: "#991B1B" }]}>
                      Block {otherObj?.name || "this user"}?
                    </Text>
                    <Text style={[s.small, { color: "#7F1D1D" }]}>
                      They will no longer be able to send you messages or new inquiries. You can unblock them anytime or report this conversation.
                    </Text>
                    <View style={[s.row, { flexWrap: "wrap", gap: 8 }]}>
                      <Button title={blockBusy ? "Blocking…" : "Confirm Block"} disabled={blockBusy} onPress={() => void handleToggleBlock()} />
                      <Button title="Report instead" secondary onPress={() => { setBlockConfirm(false); router.push({ pathname: "/support", params: { referenceKind: "conversation", referenceId: selected } } as any); }} />
                      <Button title="Cancel" secondary disabled={blockBusy} onPress={() => setBlockConfirm(false)} />
                    </View>
                  </View>
                )}

                {Boolean(dealId || (isAssignedStaff && !isClosedConversation)) && (
                  <View style={s.wrap}>
                    {Boolean(dealId) && (
                      <Button
                        title="View offer & deal"
                        secondary
                        onPress={() =>
                          router.push(`/deal/${dealId}` as any)
                        }
                      />
                    )}
                    {isAssignedStaff &&
                      !isClosedConversation &&
                      (!dealId ||
                        (deal !== null &&
                          ["offered", "countered", "accepted", "token_paid"].includes(deal.status) &&
                          !(deal.status === "countered" && ownProposal))) && (
                        !confirmMarkSold || !deal || !["accepted", "token_paid"].includes(deal.status) ? (
                          <Button
                            title={dealBusy ? "Closing deal…" : "Close deal"}
                            icon="task-alt"
                            disabled={dealBusy}
                            onPress={() => void handleCloseDeal()}
                          />
                        ) : (
                          <>
                            <Pressable
                              accessibilityRole="button"
                              disabled={dealBusy}
                              onPress={() => void handleMarkPropertySold()}
                              style={[
                                s.button,
                                { backgroundColor: "#146C43" },
                                dealBusy && { opacity: 0.6 },
                              ]}
                            >
                              <Icon name="sell" size={18} color="#FFFFFF" />
                              <Text style={[s.buttonText, { color: "#FFFFFF" }]}>
                                {dealBusy ? "Marking sold…" : "Mark property sold"}
                              </Text>
                            </Pressable>
                            <Button
                              title="Cancel"
                              secondary
                              disabled={dealBusy}
                              onPress={() => {
                                setConfirmDealId(null);
                                setDealError("");
                              }}
                            />
                          </>
                        )
                      )}
                  </View>
                )}

                {isAssignedStaff && deal !== null && (
                  <Text style={s.small}>
                    {isSold
                      ? deal.status === "completed"
                        ? "Deal closed · Property marked sold"
                        : "Property sold · Conversation closed"
                      : deal.status === "countered" && ownProposal
                        ? "Counteroffer sent · Waiting for buyer to accept"
                        : ["accepted", "token_paid"].includes(deal.status) && confirmMarkSold
                          ? "Confirm to mark this property sold, close other offers, and lock chat."
                          : `Deal status: ${deal.status.replaceAll("_", " ")}`}
                  </Text>
                )}

                {isBlockedByMe && !showBlockedHistory ? (
                  <View style={[s.panel, { backgroundColor: "#FEF2F2", borderColor: "#FECACA", gap: 8, alignItems: "center" }]}>
                    <Icon name="block" size={28} color="#B91C1C" />
                    <Text style={[s.cardTitle, { color: "#991B1B", textAlign: "center" }]}>
                      Messages from {otherObj?.name || "this user"} are hidden
                    </Text>
                    <Text style={[s.small, { color: "#7F1D1D", textAlign: "center" }]}>
                      You blocked this user. They cannot send you new messages or inquiries.
                    </Text>
                    <View style={[s.row, { flexWrap: "wrap", gap: 8, justifyContent: "center" }]}>
                      <Button title={blockBusy ? "Updating…" : "Unblock user"} secondary disabled={blockBusy} onPress={() => void handleToggleBlock()} />
                      <Button title="Report conversation" secondary onPress={() => router.push({ pathname: "/support", params: { referenceKind: "conversation", referenceId: selected } } as any)} />
                      <Button title="View hidden messages" secondary onPress={() => setShowBlockedHistory(true)} />
                    </View>
                  </View>
                ) : (
                  <View style={s.chatArea}>
                    <View
                      style={[
                        s.bubble,
                        identity(c.buyerId) === user?.id ? s.mine : s.theirs,
                      ]}
                    >
                      <Text style={s.body}>{c.message}</Text>
                      {Boolean(c.offerAmount) && (
                        <Text style={s.cardTitle}>
                          Offer: {money(c.offerAmount)}
                        </Text>
                      )}
                    </View>
                    {messages.data?.nextBefore != null && (
                      <Button
                        secondary
                        title="Load earlier messages"
                        onPress={() =>
                          action.run(async () => {
                            const older = (
                              await api.get(`/inquiries/${selected}/messages`, {
                                params: { before: messages.data.nextBefore },
                              })
                            ).data;
                            messages.setData({
                              ...messages.data,
                              messages: [
                                ...older.messages,
                                ...messages.data.messages,
                              ],
                              nextBefore: older.nextBefore,
                            });
                          })
                        }
                      />
                    )}
                    {messages.data?.messages?.map((m: any, i: number) => (
                      <View
                        key={m._id || i}
                        style={[
                          s.bubble,
                          identity(m.senderId) === user?.id ? s.mine : s.theirs,
                        ]}
                      >
                        <Text style={s.body}>{m.text}</Text>
                        <Text style={s.small}>
                          {new Date(m.createdAt).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}
                {isClosedConversation ? (
                  <Tag>
                    {isSold && (c.status === "rejected" || messages.data?.inquiryStatus === "rejected")
                      ? "This property has been sold. This conversation is now closed."
                      : isSold
                        ? "This property is sold. Conversation is read-only."
                        : "This conversation is closed and read-only."}
                  </Tag>
                ) : conversationBlocked ? (
                  <View style={[s.panel, { backgroundColor: "#FEF2F2", borderColor: "#FECACA", gap: 8 }]}>
                    <Text style={[s.body, { color: "#991B1B", fontWeight: "700" }]}>
                      {isBlockedByMe
                        ? `You blocked ${otherObj?.name || "this user"}. Messaging is disabled.`
                        : "Messaging is disabled because a participant blocked interaction."}
                    </Text>
                    {isBlockedByMe && (
                      <View style={[s.row, { gap: 8 }]}>
                        <Button title={blockBusy ? "Updating…" : "Unblock user"} secondary disabled={blockBusy} onPress={() => void handleToggleBlock()} />
                        <Button title="Report conversation" secondary onPress={() => router.push({ pathname: "/support", params: { referenceKind: "conversation", referenceId: selected } } as any)} />
                      </View>
                    )}
                  </View>
                ) : needsTermsAcceptance ? (
                  <View style={[s.panel, { backgroundColor: "#FFFBEB", borderColor: "#FDE68A", gap: 8 }]}>
                    <Text style={[s.body, { color: "#92400E", fontWeight: "700" }]}>
                      Accept MalikSe&apos;s Terms &amp; Conditions and respectful communication guidelines to send messages or offers.
                    </Text>
                    <View style={[s.row, { flexWrap: "wrap", gap: 10 }]}>
                      <Button title={termsBusy ? "Saving…" : "Accept Terms & Continue"} disabled={termsBusy} onPress={() => void handleAcceptTerms()} />
                      <Button title="Read Terms" secondary onPress={() => router.push("/terms-and-conditions" as any)} />
                    </View>
                  </View>
                ) : (
                  <View style={s.row}>
                    <TextInput
                      accessibilityLabel="Message"
                      value={text}
                      onChangeText={setText}
                      style={[s.input, { flex: 1 }]}
                      placeholder="Write a message…"
                      multiline
                    />
                    <Button
                      title="Send"
                      icon="send"
                      disabled={action.busy || !text.trim()}
                      onPress={() =>
                        action.run(async () => {
                          await api.post(`/inquiries/${selected}/message`, {
                            text,
                          });
                          setText("");
                          await messages.refresh();
                        })
                      }
                    />
                  </View>
                )}
              </>
            )}
          </>
        ) : (
          <>
            <View style={s.categoryPillsRow}>
              {tabs.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <Pressable
                    key={tab.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => setTabChoice(tab.id)}
                    style={[s.categoryPill, active && s.categoryPillActive]}
                  >
                    <Text style={[s.categoryPillText, active && s.categoryPillTextActive]}>
                      {tab.label}
                    </Text>
                  </Pressable>
                );
              })}
              <TextInput
                accessibilityLabel="Search conversations"
                placeholder="Search buyer, property, or message…"
                placeholderTextColor="#8291ac"
                value={searchQuery}
                onChangeText={setSearchQuery}
                style={[s.input, { minHeight: 38, paddingVertical: 6, minWidth: 220, flex: 1 }]}
              />
            </View>

            {feed.loading && <ActivityIndicator />}
            {filteredConversations.map((row: any) => {
              const staff = identity(row.buyerId) === user?.id;
              const participant = staff ? row.staffId : row.buyerId;
              const closed = isClosedThread(row);
              const soldToBuyer = isSoldToBuyer(row);
              return (
                <Pressable
                  key={row._id}
                  onPress={() => setSelected(row._id)}
                  style={[s.panel, s.row]}
                >
                  <View style={s.avatar}>
                    <Text style={s.avatarText}>{participant?.name?.[0] || "A"}</Text>
                  </View>
                  <View style={{ flex: 1, gap: 5 }}>
                    <View style={[s.between, { flexWrap: "wrap" }]}>
                      <Text style={s.cardTitle}>
                        {participant?.name || (staff ? "Property team" : "Buyer")}
                      </Text>
                      <View style={[s.row, { gap: 6 }]}>
                        {Boolean(row.isBlocked) && (
                          <View style={[s.tag, { backgroundColor: "#FEE2E2" }]}>
                            <Text style={[s.tagText, { color: "#991B1B" }]}>Blocked</Text>
                          </View>
                        )}
                        {closed && (
                          <View
                            style={[
                              s.tag,
                              soldToBuyer
                                ? { backgroundColor: "#DCFCE7" }
                                : { backgroundColor: "#E2E8F0" },
                            ]}
                          >
                            <Text
                              style={[
                                s.tagText,
                                { color: soldToBuyer ? "#166534" : "#475569" },
                              ]}
                            >
                              {soldToBuyer ? "Sold" : "Chat closed"}
                            </Text>
                          </View>
                        )}
                        <Tag green>{staff ? "Assigned staff" : "Buyer"}</Tag>
                      </View>
                    </View>
                    <Text style={s.muted} numberOfLines={2}>
                      {row.blockedByMe ? "User blocked · messages hidden" : (row.messages?.at(-1)?.text || row.message)}
                    </Text>
                    <Text style={s.small}>{row.propertyId?.title}</Text>
                  </View>
                  {Boolean(row.unread) && <View style={s.dot} />}
                </Pressable>
              );
            })}
            {Boolean(feed.nextCursor) && (
              <Button
                title="Load more conversations"
                secondary
                disabled={feed.loading}
                onPress={feed.loadMore}
              />
            )}
            {!feed.loading && filteredConversations.length === 0 && (
              <Empty
                title={
                  searchQuery.trim()
                    ? "No matching conversations"
                    : activeTab === "open"
                      ? "No open chats"
                      : activeTab === "closed"
                        ? "No closed deals yet"
                        : activeTab === "unread"
                          ? "No unread conversations"
                          : "Start a conversation"
                }
                text={
                  activeTab === "open"
                    ? "Ongoing deals and buyer enquiries appear here."
                    : activeTab === "closed"
                      ? "Completed sales and closed property chats appear here."
                      : "Open a verified property and contact its assigned team."
                }
              />
            )}
          </>
        )}
      </Protected>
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
    </MarketplaceShell>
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
  },
  {
    id: "flat",
    title: "Flat / Apartment",
    sub: "Flats & Builder Floors",
    icon: "apartment",
  },
  {
    id: "house",
    title: "House / Villa",
    sub: "Independent Houses",
    icon: "home",
  },
  {
    id: "shop",
    title: "Commercial Shop",
    sub: "Shops & Showrooms",
    icon: "storefront",
  },
  {
    id: "office",
    title: "Office Space",
    sub: "Offices & Workspaces",
    icon: "business",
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

  const lookupPincode = useCallback(async (code: string) => {
    if (code.length !== 6) {
      setPincodeStatus(null);
      return;
    }

    setPincodeLoading(true);
    setPincodeStatus({ message: "Auto-detecting City & State across India..." });

    try {
      // 1. Fast local cache check for instant feedback
      const localMatch = BIHAR_DISTRICTS.find((d) => d.pincode === code);
      if (localMatch) {
        setForm((f: any) => ({
          ...f,
          district: localMatch.name,
          state: "Bihar",
          lat: (!f.lat || f.lat === "25.5941") ? localMatch.lat : f.lat,
          lng: (!f.lng || f.lng === "85.1376") ? localMatch.lng : f.lng,
        }));
      }

      // 2. Authoritative India Post PIN Code API lookup
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4500);

      const res = await fetch(`https://api.postalpincode.in/pincode/${code}`, {
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (!res.ok) throw new Error("Network request failed");
      const data = await res.json();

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
          block: f.block || blockName,
        }));

        setPincodeStatus({
          message: `✓ Auto-filled: ${districtName ? districtName + ", " : ""}${stateName}`,
          isError: false,
        });
      } else {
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
      }
    } catch {
      const localMatch = BIHAR_DISTRICTS.find((d) => d.pincode === code);
      if (localMatch) {
        setForm((f: any) => ({
          ...f,
          district: localMatch.name,
          state: "Bihar",
        }));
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
      setPincodeLoading(false);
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
        if ((asset.size || 0) > 10 * 1024 * 1024) throw new Error(`"${asset.name}" exceeds the 10 MB per-photo size limit.`);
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
    const removeDocument = (index: number) => {
      setDocuments((current) => current.filter((_, i) => i !== index));
    };

    const uploadKeys = useRef(new Map<string, string>());
    const uploadKey = (uri: string) => {
      if (!uploadKeys.current.has(uri)) uploadKeys.current.set(uri, randomUUID());
      return uploadKeys.current.get(uri)!;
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

    const goToNextStep = () => {
      if (step === 1) {
        if (!form.title || !form.title.trim()) {
          action.run(async () => {
            throw new Error("Please enter a property title before continuing.");
          });
          return;
          const validateStep = (targetStep: number): string => {
            if (targetStep === 1) {
              if (!["land", "flat", "house", "shop", "office"].includes(form.type)) {
                return "Please select a property category before continuing.";
              }
              const title = form.title?.trim() || "";
              if (!title) return "Please enter a mandatory Property Title before continuing.";
              if (title.length > 500) return "Property Title must be 500 characters or fewer.";
              if (form.description && form.description.length > 10000) return "Property Description must be 10,000 characters or fewer.";
            }
            if (step === 2) {
              if (!form.district || !form.district.trim()) {
                action.run(async () => {
                  throw new Error("Please enter your Pincode or City / District before continuing.");
                });
                return;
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
                  if (!form.lat || !form.lng) {
                    setForm((f: any) => ({ ...f, lat: "25.5941", lng: "85.1376" }));
                    if (points.length > 0 && points.length < 3) return "Complete the map boundary with at least 3 corner points, or clear it.";
                    if (points.length > 500) return "Map boundary cannot exceed 500 points.";
                    if (form.boundary && form.boundary.length > 2000) return "Boundary description must be 2,000 characters or fewer.";
                    if (String(form.roadWidth ?? "").trim() && (!Number.isFinite(Number(form.roadWidth)) || Number(form.roadWidth) < 0)) {
                      return "Road width must be 0 or a positive number in feet.";
                    }
                  }
                  if (step === 3) {
                    if (!form.price || Number(form.price) <= 0) {
                      action.run(async () => {
                        throw new Error("Please enter a valid price greater than ₹0.");
                      });
                      return;
                    }
                    if (!form.totalArea || Number(form.totalArea) <= 0) {
                      action.run(async () => {
                        throw new Error("Please enter total area in sq ft.");
                      });
                      return;
                    }
                    if (!form.sellableArea) {
                      setForm((f: any) => ({ ...f, sellableArea: f.totalArea }));
                    } else if (Number(form.sellableArea) > Number(form.totalArea)) {
                      action.run(async () => {
                        throw new Error("Sellable area cannot exceed total area.");
                      });
                      return;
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
                    if (step === 4) {
                      if (!photos.length && (!form.media?.photos || !form.media.photos.length)) {
                        action.run(async () => {
                          throw new Error("Please add at least one property photo before continuing.");
                        });
                        return;
                      }
                      if (targetStep === 4) {
                        const totalPhotos = photos.length + (form.media?.photos?.length || 0);
                        if (totalPhotos < 1) return "Please upload at least 1 property photo (JPG/JPEG, PNG, or WebP, max 10 MB) before continuing.";
                        if (totalPhotos > 10) return "You can attach at most 10 property photos.";
                      }
                      return "";
                    };
                    const validateStep = (targetStep: number): string => {
                      if (targetStep === 1) {
                        if (!["land", "flat", "house", "shop", "office"].includes(form.type)) {
                          return "Please select a property category before continuing.";
                        }
                        const title = form.title?.trim() || "";
                        if (!title) return "Please enter a mandatory Property Title before continuing.";
                        if (title.length > 500) return "Property Title must be 500 characters or fewer.";
                        if (form.description && form.description.length > 10000) return "Property Description must be 10,000 characters or fewer.";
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
                        if (totalPhotos < 1) return "Please upload at least 1 property photo (JPG/JPEG, PNG, or WebP, max 10 MB) before continuing.";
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
                        if (points.length > 0 && points.length < 3)
                          throw new Error("Complete the boundary with at least 3 points, or clear it.");
                        if (!form.title || !form.title.trim())
                          throw new Error("Please enter a property title.");
                        if (!form.district || !form.district.trim())
                          throw new Error("Please enter City / District.");
                        if (!form.lat || !form.lng)
                          throw new Error("Please set property location coordinates.");
                        if (!form.price || Number(form.price) <= 0)
                          throw new Error("Please enter a valid price.");
                        if (!form.totalArea || Number(form.totalArea) <= 0)
                          throw new Error("Please enter total area.");
                        if (!photos.length && (!form.media?.photos || !form.media.photos.length))
                          throw new Error("Please add at least one property photo before submitting.");
                        const submit = () =>
                          action.run(async () => {
                            for (const sNum of [1, 2, 3, 4]) {
                              const err = validateStep(sNum);
                              if (err) throw new Error(err);
                            }
                            if (!consent)
                              throw new Error("Please accept MalikSe's Terms & Conditions and declaration before submitting.");

                            if (!approved(user)) {
                              throw new Error(
                                user?.kycStatus === "pending"
                                  ? "Your KYC is awaiting verifier review. You can submit properties once approved."
                                  : "Complete KYC verification before submitting a property."
                              );
                            }
                            if (!user?.termsAcceptedAt) {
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
                            }

                            for (const asset of documents) {
                              const prepared = await prepareUpload(asset, true);
                              const body = new FormData();
                              body.append("uploadId", uploadKey(asset.uri));
                              body.append("propertyId", id);
                              body.append("type", "Registry");
                              if (Platform.OS === "web") {
                                body.append("file", prepared.file, prepared.name);
                              } else {
                                body.append("file", prepared.file as any);
                              }
                              await api.post("/documents", body, {
                                headers: { "Content-Type": "multipart/form-data" },
                                timeout: 120000,
                              });
                              setDocuments((current) => current.filter((a) => a.uri !== asset.uri));
                            }

                            await api.post(`/properties/${id}/submit`, { consent: true });
                            setDone(true);
                          });

                        const katthaApprox = form.totalArea && Number(form.totalArea) > 0
                          ? (Number(form.totalArea) / 1361.25).toFixed(2)
                          : null;

                        return (
                          <MarketplaceShell back={false}>
                            {!user ? (
                              <View style={postStyles.cardContainer}>
                                <View style={{ alignItems: "center", paddingVertical: 36, gap: 16 }}>
                                  <View
                                    style={{
                                      width: 72,
                                      height: 72,
                                      borderRadius: 36,
                                      backgroundColor: "#EBF2FF",
                                      alignItems: "center",
                                      justifyContent: "center",
                                    }}
                                  >
                                    <MaterialIcons name="add-business" size={36} color="#0A45B5" />
                                  </View>
                                  <Text style={[postStyles.cardHeaderTitle, { textAlign: "center", fontSize: 28 }]}>
                                    List Your Property on MalikSe
                                  </Text>
                                  <Text
                                    style={{
                                      textAlign: "center",
                                      color: "#475A82",
                                      maxWidth: 540,
                                      lineHeight: 24,
                                      fontSize: 15,
                                    }}
                                  >
                                    Connect directly with buyers across Bihar. Enjoy 0% brokerage, platform document screening, and interactive map boundary pinning with your assigned property team.
                                  </Text>

                                  <View style={{ flexDirection: "row", gap: 12, marginVertical: 12, flexWrap: "wrap", justifyContent: "center" }}>
                                    <View style={postStyles.trustMiniBadge}>
                                      <MaterialIcons name="verified" size={16} color="#0A45B5" />
                                      <Text style={postStyles.trustMiniBadgeText}>Document Screening</Text>
                                    </View>
                                    <View style={[postStyles.trustMiniBadge, { backgroundColor: "#ECFDF5", borderColor: "#A7F3D0" }]}>
                                      <MaterialIcons name="check-circle" size={16} color="#059669" />
                                      <Text style={[postStyles.trustMiniBadgeText, { color: "#059669" }]}>0% Brokerage</Text>
                                    </View>
                                    <View style={[postStyles.trustMiniBadge, { backgroundColor: "#FEF3C7", borderColor: "#FDE68A" }]}>
                                      <MaterialIcons name="place" size={16} color="#B45309" />
                                      <Text style={[postStyles.trustMiniBadgeText, { color: "#B45309" }]}>Map Pinned</Text>
                                    </View>
                                  </View>

                                  <View style={{ flexDirection: "row", gap: 14, flexWrap: "wrap", justifyContent: "center", marginTop: 8 }}>
                                    <TouchableOpacity
                                      style={postStyles.primaryBtnLg}
                                      onPress={() =>
                                        router.push({
                                          pathname: "/login",
                                          params: { returnTo: "/post" },
                                        } as any)
                                      }
                                    >
                                      <MaterialIcons name="login" size={18} color="#FFFFFF" />
                                      <Text style={postStyles.primaryBtnLgText}>Sign In to Post Property</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                      style={postStyles.secondaryBtnLg}
                                      onPress={() =>
                                        router.push({
                                          pathname: "/register",
                                          params: { returnTo: "/post" },
                                        } as any)
                                      }
                                    >
                                      <MaterialIcons name="person-add" size={18} color="#0A45B5" />
                                      <Text style={postStyles.secondaryBtnLgText}>Create Free Account</Text>
                                    </TouchableOpacity>
                                  </View>
                                </View>
                              </View>
                            ) : user.role !== "user" ? (
                              <View style={postStyles.cardContainer}>
                                <Text style={postStyles.cardHeaderTitle}>Staff Account Notice</Text>
                                <Text style={{ color: "#475A82", fontSize: 15, marginVertical: 8 }}>
                                  Property posting is available for User accounts (buyers & sellers). You are currently logged in with a staff account ({user.role}).
                                </Text>
                                <TouchableOpacity
                                  style={[postStyles.primaryBtnLg, { alignSelf: "flex-start", marginTop: 12 }]}
                                  onPress={() =>
                                    router.push((dashboardRoutes[user.role] || "/dashboard") as any)
                                  }
                                >
                                  <Text style={postStyles.primaryBtnLgText}>Go to Staff Dashboard</Text>
                                </TouchableOpacity>
                              </View>
                            ) : done ? (
                              <View style={postStyles.cardContainer}>
                                <View style={{ alignItems: "center", paddingVertical: 36, gap: 16 }}>
                                  <View
                                    style={{
                                      width: 72,
                                      height: 72,
                                      borderRadius: 36,
                                      backgroundColor: "#DCFCE7",
                                      alignItems: "center",
                                      justifyContent: "center",
                                    }}
                                  >
                                    <MaterialIcons name="check-circle" size={42} color="#15803D" />
                                  </View>
                                  <Text style={[postStyles.cardHeaderTitle, { fontSize: 26, textAlign: "center" }]}>
                                    Property Submitted Successfully!
                                  </Text>
                                  <Text style={{ textAlign: "center", maxWidth: 540, lineHeight: 24, color: "#475A82", fontSize: 15 }}>
                                    Your listing has been submitted and placed in review. Your assigned Advisor or Verifier will review submitted documents and coordinate location checks.
                                  </Text>
                                  <View style={{ flexDirection: "row", gap: 14, flexWrap: "wrap", justifyContent: "center", marginTop: 14 }}>
                                    <TouchableOpacity
                                      style={postStyles.primaryBtnLg}
                                      onPress={() => router.replace("/my-properties")}
                                    >
                                      <MaterialIcons name="list-alt" size={18} color="#FFFFFF" />
                                      <Text style={postStyles.primaryBtnLgText}>View My Listings</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                      style={postStyles.secondaryBtnLg}
                                      onPress={() => {
                                        setDone(false);
                                        setStep(1);
                                        setForm(defaultPostForm);
                                        setPoints([]);
                                        setPhotos([]);
                                        setDocuments([]);
                                        setConsent(false);
                                        setDraftId("");
                                      }}
                                    >
                                      <MaterialIcons name="add" size={18} color="#0A45B5" />
                                      <Text style={postStyles.secondaryBtnLgText}>Post Another Property</Text>
                                    </TouchableOpacity>
                                  </View>
                                </View>
                              </View>
                            ) : (
                              <View style={postStyles.pageContainer}>
                                {/* Top Row: Back button (relocated here) & Trust Badges */}
                                <View style={postStyles.topNavRow}>
                                  <TouchableOpacity
                                    style={postStyles.backButtonPill}
                                    onPress={handleBack}
                                    activeOpacity={0.8}
                                  >
                                    <MaterialIcons name="arrow-back" size={18} color="#0A45B5" />
                                    <Text style={postStyles.backButtonPillText}>
                                      {step > 1 ? `Back to Step ${step - 1}` : "Back to Home"}
                                    </Text>
                                  </TouchableOpacity>

                                  <View style={postStyles.verifiedBadgePill}>
                                    <MaterialIcons name="verified-user" size={15} color="#0A45B5" />
                                    <Text style={postStyles.verifiedBadgeText}>
                                      {isDesktop ? "Platform-Reviewed Property Portal" : "Reviewed Portal"}
                                    </Text>
                                  </View>
                                </View>

                                {/* Hero Header Block */}
                                <View style={[postStyles.heroHeaderRow, !isDesktop && { flexWrap: "wrap", gap: 8 }]}>
                                  <View style={{ gap: 4, flex: 1 }}>
                                    <Text style={[postStyles.heroTitle, !isDesktop && { fontSize: 23 }]}>Post Your Property in Bihar</Text>
                                    <Text style={postStyles.heroSubtitle}>
                                      Step {step} of 5 · Private & confidential until verified by your assigned Advisor
                                    </Text>
                                  </View>
                                  {isDesktop && (
                                    <View style={postStyles.zeroBrokerageBadge}>
                                      <MaterialIcons name="handshake" size={16} color="#059669" />
                                      <Text style={postStyles.zeroBrokerageText}>Zero Brokerage</Text>
                                    </View>
                                  )}
                                </View>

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
                                    <View style={{ gap: 24 }}>
                                      <View style={{ gap: 4 }}>
                                        <Text style={postStyles.cardHeaderTitle}>What type of property are you listing?</Text>
                                        <Text style={postStyles.cardHeaderTitle}>
                                          What type of property are you listing? <Text style={{ color: "#EF4444" }}>*</Text>
                                        </Text>
                                        <Text style={postStyles.cardHeaderSubtitle}>
                                          Select your property category to configure the right listing details and map options.
                                          Select 1 mandatory property category to configure the right listing details and map options.
                                        </Text>
                                      </View>

                                      {/* 5 Property Category Cards */}
                                      <View style={postStyles.categoryGrid}>
                                        {postCategories.map((cat) => {
                                          const isSelected = form.type === cat.id;
                                          return (
                                            <TouchableOpacity
                                              key={cat.id}
                                              style={[
                                                postStyles.categoryCard,
                                                isSelected && postStyles.categoryCardSelected,
                                              ]}
                                              onPress={() => set("type")(cat.id)}
                                              activeOpacity={0.85}
                                            >
                                              {isSelected && (
                                                <View style={postStyles.categoryCheckBadge}>
                                                  <MaterialIcons name="check" size={12} color="#FFFFFF" />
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
                                                  color={isSelected ? "#FFFFFF" : "#0A45B5"}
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

                                      <View style={{ gap: 16, marginTop: 4 }}>
                                        <View style={{ gap: 6 }}>
                                          <Text style={postStyles.inputLabel}>
                                            Property Title <Text style={{ color: "#EF4444" }}>*</Text>
                                          </Text>
                                          <TextInput
                                            style={postStyles.customInput}
                                            placeholder="e.g. 2,400 sq ft Commercial Corner Plot on 40ft Main Road, Bailey Road"
                                            placeholderTextColor="#94A3B8"
                                            value={form.title}
                                            onChangeText={set("title")}
                                          />
                                          <Text style={postStyles.inputHelperText}>
                                            A clear, specific title gets up to 3x more views from verified buyers.
                                            Required (max 500 characters). A clear, specific title gets up to 3x more views from verified buyers.
                                          </Text>
                                        </View>

                                        <View style={{ gap: 6 }}>
                                          <Text style={postStyles.inputLabel}>Property Description</Text>
                                          <Text style={postStyles.inputLabel}>Property Description (Optional)</Text>
                                          <TextInput
                                            style={[postStyles.customInput, { minHeight: 110, textAlignVertical: "top" }]}
                                            placeholder="Provide details about road access, boundary walls, plot frontage, distance from main road, utilities, and registry documents..."
                                            placeholderTextColor="#94A3B8"
                                            value={form.description}
                                            onChangeText={set("description")}
                                            multiline
                                          />
                                          <Text style={postStyles.inputHelperText}>
                                            Mention key details like connectivity, nearby hospitals/schools, and water/electricity.
                                            Optional (max 10,000 characters). Mention key details like connectivity, nearby hospitals/schools, and water/electricity.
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
                                              <MaterialIcons name="bolt" size={14} color="#0A45B5" />
                                              <Text style={{ fontSize: 11, fontWeight: "700", color: "#0A45B5" }}>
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
                                                <ActivityIndicator size="small" color="#0A45B5" />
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
                                                  ? "#0A45B5"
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
                                          <Text style={postStyles.inputLabel}>Locality / Area / Block</Text>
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
                                            <Text style={{ fontWeight: "700", color: "#0B1B3F", fontSize: 15 }}>
                                              GPS Location Coordinates
                                              GPS Location Coordinates <Text style={{ color: "#EF4444" }}>*</Text>
                                            </Text>
                                            <Text style={{ fontSize: 13, color: "#64748B" }}>
                                              Required for assigned Verifier on-ground plot inspection.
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
                                            <MaterialIcons name="my-location" size={16} color="#0A45B5" />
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
                                            <Text style={postStyles.inputLabel}>Boundary Description</Text>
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
                                            <Text style={postStyles.inputLabel}>Road Width (ft)</Text>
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
                                          Set fair pricing and area metrics. MalikSe charges 0% brokerage on your deal.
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
                                            placeholder="e.g. 4500000"
                                            placeholderTextColor="#94A3B8"
                                            value={form.price}
                                            onChangeText={set("price")}
                                            keyboardType="numeric"
                                          />
                                        </View>
                                        {Number(form.price) > 0 && (
                                          <View style={postStyles.formattedPricePill}>
                                            <MaterialIcons name="payments" size={16} color="#0A45B5" />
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
                                          <Text style={postStyles.inputLabel}>Sellable Area (sq ft)</Text>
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
                                              color={form[key] ? "#0A45B5" : "#94A3B8"}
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
                                  {step === 4 && (
                                    <View style={{ gap: 22 }}>
                                      <View style={{ gap: 4 }}>
                                        <Text style={postStyles.cardHeaderTitle}>Property Photos & Ownership Documents</Text>
                                        <Text style={postStyles.cardHeaderTitle}>
                                          Property Photos <Text style={{ color: "#EF4444" }}>*</Text> &amp; Ownership Documents
                                        </Text>
                                        <Text style={postStyles.cardHeaderSubtitle}>
                                          Upload at least one high-resolution photo. Ownership deeds remain private and reviewed only by assigned staff.
                                          Upload at least 1 property photo to continue. Ownership deeds remain private and are reviewed only by assigned staff.
                                        </Text>
                                        <View style={{ marginTop: 6, backgroundColor: "#EFF6FF", borderWidth: 1, borderColor: "#BFDBFE", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, gap: 3 }}>
                                          <Text style={{ fontSize: 12.5, fontWeight: "700", color: "#1E3A8A" }}>
                                            Photo Upload Requirements (Mandatory):
                                          </Text>
                                          <Text style={{ fontSize: 12, color: "#1E40AF" }}>
                                            • Accepted formats: JPG / JPEG, PNG, WebP only  ·  Max size: 10 MB per photo  ·  Count: 1 to 10 photos (first photo is cover)
                                          </Text>
                                        </View>
                                      </View>

                                      {/* Photo Action Buttons */}
                                      <View style={{ flexDirection: "row", gap: 12, flexWrap: "wrap" }}>
                                        <TouchableOpacity
                                          style={postStyles.uploadBtn}
                                          onPress={() => action.run(() => pick(false))}
                                          activeOpacity={0.8}
                                        >
                                          <MaterialIcons name="add-a-photo" size={18} color="#0A45B5" />
                                          <Text style={postStyles.uploadBtnText}>Upload Property Photos</Text>
                                        </TouchableOpacity>

                                        <TouchableOpacity
                                          style={postStyles.demoSamplePhotoBtn}
                                          onPress={addSamplePhoto}
                                          activeOpacity={0.8}
                                        >
                                          <MaterialIcons name="image" size={18} color="#059669" />
                                          <Text style={postStyles.demoSamplePhotoBtnText}>Add Demo Sample Photo</Text>
                                        </TouchableOpacity>
                                      </View>

                                      {/* Photos Thumbnail Grid */}
                                      <View style={postStyles.photoThumbnailGrid}>
                                        {form.media?.photos?.map((uri: string, index: number) => (
                                          <View key={uri + index} style={postStyles.thumbnailWrapper}>
                                            <Image source={{ uri }} style={postStyles.thumbnailImg} />
                                            <TouchableOpacity
                                              onPress={() => removePhoto(index, false)}
                                              style={postStyles.deleteBadge}
                                              activeOpacity={0.8}
                                            >
                                              <MaterialIcons name="close" size={13} color="#FFFFFF" />
                                            </TouchableOpacity>
                                          </View>
                                        ))}
                                        {photos.map((p, index) => (
                                          <View key={p.uri + index} style={postStyles.thumbnailWrapper}>
                                            <Image source={{ uri: p.uri }} style={postStyles.thumbnailImg} />
                                            <TouchableOpacity
                                              onPress={() => removePhoto(index, true)}
                                              style={postStyles.deleteBadge}
                                              activeOpacity={0.8}
                                            >
                                              <MaterialIcons name="close" size={13} color="#FFFFFF" />
                                            </TouchableOpacity>
                                          </View>
                                        ))}
                                      </View>

                                      {/* Ownership Documents section */}
                                      <View style={{ gap: 12, marginTop: 12, paddingTop: 18, borderTopWidth: 1, borderTopColor: "#E2E8F0" }}>
                                        <View style={{ gap: 4 }}>
                                          <Text style={postStyles.cardHeaderTitle}>Ownership Documents (Optional)</Text>
                                          <Text style={postStyles.cardHeaderSubtitle}>
                                            Attach Registry Deed, Mutation Receipt, or Khatiyan LPC to fast-track verification.
                                          </Text>
                                          <Text style={{ fontSize: 12, fontWeight: "600", color: "#475569", marginTop: 2 }}>
                                            Accepted formats: PDF, JPG / JPEG, PNG only · Max size: 20 MB per file · Up to 20 files (180 MB total)
                                          </Text>
                                        </View>

                                        <TouchableOpacity
                                          style={[postStyles.uploadBtn, { alignSelf: "flex-start" }]}
                                          onPress={() => action.run(() => pick(true))}
                                          activeOpacity={0.8}
                                        >
                                          <MaterialIcons name="upload-file" size={18} color="#0A45B5" />
                                          <Text style={postStyles.uploadBtnText}>Add Ownership Documents (PDF, JPG)</Text>
                                          <Text style={postStyles.uploadBtnText}>Add Ownership Documents (PDF, JPG, PNG · Max 20 MB)</Text>
                                        </TouchableOpacity>

                                        {documents.map((d, index) => (
                                          <View key={d.uri + index} style={postStyles.docListItem}>
                                            <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }}>
                                              <MaterialIcons name="description" size={20} color="#0A45B5" />
                                              <Text style={postStyles.docFileName} numberOfLines={1}>
                                                {d.name}
                                              </Text>
                                            </View>
                                            <TouchableOpacity onPress={() => removeDocument(index)} activeOpacity={0.7}>
                                              <MaterialIcons name="delete" size={18} color="#EF4444" />
                                            </TouchableOpacity>
                                          </View>
                                        ))}
                                      </View>
                                    </View>
                                  )}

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
                                          <MaterialIcons name="place" size={16} color="#0A45B5" />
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

                                        <Text style={postStyles.photoCountText}>
                                          📷 {photos.length + (form.media?.photos?.length || 0)} Property Photo(s) Attached
                                        </Text>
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
                                          color={approved(user) ? "#059669" : "#0A45B5"}
                                        />
                                        <View style={{ flex: 1, gap: 2 }}>
                                          <Text
                                            style={[
                                              postStyles.idVerifyTitle,
                                              approved(user) ? { color: "#065F46" } : { color: "#1E40AF" },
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
                                              approved(user) ? { color: "#047857" } : { color: "#3B82F6" },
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

                                      {/* Consent Checkbox */}
                                      <TouchableOpacity
                                        style={postStyles.checkboxRow}
                                        onPress={() => setConsent(!consent)}
                                        activeOpacity={0.8}
                                      >
                                        <MaterialIcons
                                          name={consent ? "check-box" : "check-box-outline-blank"}
                                          size={24}
                                          color={consent ? "#0A45B5" : "#94A3B8"}
                                        />
                                        <Text style={[postStyles.checkboxLabel, { flex: 1, lineHeight: 20 }]}>
                                          <Text style={{ color: "#EF4444", fontWeight: "800" }}>* </Text>
                                          I confirm that I am authorized to list this property, accept MalikSe&apos;s Terms &amp; Conditions and Privacy Policy, and that all details, coordinates, and disclosures provided are accurate and truthful.
                                        </Text>
                                      </TouchableOpacity>
                                      <TouchableOpacity accessibilityRole="link" onPress={() => window.open("/listing-review-terms", "_blank", "noopener,noreferrer")}>
                                        <Text style={{ textDecorationLine: "underline", color: C.ink }}>Listing review terms · English / हिन्दी</Text>
                                      </TouchableOpacity>
                                    </View>
                                  )}

                                  {/* Integrated Card Action Footer */}
                                  <View style={postStyles.cardActionFooter}>
                                    <TouchableOpacity
                                      style={postStyles.footerBackBtn}
                                      onPress={handleBack}
                                      activeOpacity={0.8}
                                    >
                                      <MaterialIcons name="arrow-back" size={16} color="#0A45B5" />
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
                                            ? "Submitting Listing..."
                                            : step === 5
                                              ? "Submit for Verification →"
                                              : step === 1
                                                ? "Continue to Location →"
                                                : step === 2
                                                  ? "Continue to Pricing →"
                                                  : step === 3
                                                    ? "Continue to Photos →"
                                                    : "Review Listing →"}
                                        </Text>
                                        {!action.busy && (
                                          <MaterialIcons name="arrow-forward" size={17} color="#FFFFFF" />
                                        )}
                                      </TouchableOpacity>
                                    </View>
                                  </View>
                                </View>

                                {/* Bottom Trust Assurance Ribbon matching website design */}
                                <View style={postStyles.trustAssuranceRow}>
                                  <View style={postStyles.trustAssuranceTile}>
                                    <View style={[postStyles.trustTileIconBox, { backgroundColor: "#EFF6FF" }]}>
                                      <MaterialIcons name="gavel" size={20} color="#0A45B5" />
                                    </View>
                                    <View style={{ gap: 2, flex: 1 }}>
                                      <Text style={postStyles.trustTileTitle}>Submitted Document Review</Text>
                                      <Text style={postStyles.trustTileDesc}>
                                        Owner-submitted Jamabandi, Khatiyan & LPC check
                                      </Text>
                                    </View>
                                  </View>

                                  <View style={postStyles.trustAssuranceTile}>
                                    <View style={[postStyles.trustTileIconBox, { backgroundColor: "#ECFDF5" }]}>
                                      <MaterialIcons name="place" size={20} color="#059669" />
                                    </View>
                                    <View style={{ gap: 2, flex: 1 }}>
                                      <Text style={postStyles.trustTileTitle}>Map Boundary Pinning</Text>
                                      <Text style={postStyles.trustTileDesc}>
                                        Owner-pinned map coordinates &amp; corner boundaries
                                      </Text>
                                    </View>
                                  </View>

                                  <View style={postStyles.trustAssuranceTile}>
                                    <View style={[postStyles.trustTileIconBox, { backgroundColor: "#FEF3C7" }]}>
                                      <MaterialIcons name="support-agent" size={20} color="#D97706" />
                                    </View>
                                    <View style={{ gap: 2, flex: 1 }}>
                                      <Text style={postStyles.trustTileTitle}>Assigned Property Team</Text>
                                      <Text style={postStyles.trustTileDesc}>
                                        Dedicated Advisor and Verifier to assist offers & closure
                                      </Text>
                                    </View>
                                  </View>
                                </View>
                              </View>
                            )}
                          </MarketplaceShell>
                        );
                      }

                    const postStyles = StyleSheet.create({
                        pageContainer: {
                          width: "100%",
                          maxWidth: 1040,
                          alignSelf: "center",
                          gap: 20,
                          paddingVertical: 10,
                        },
                        topNavRow: {
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                          flexWrap: "wrap",
                          gap: 12,
                        },
                        backButtonPill: {
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 8,
                          backgroundColor: "#FFFFFF",
                          borderWidth: 1.5,
                          borderColor: "#DBEAFE",
                          paddingHorizontal: 16,
                          paddingVertical: 9,
                          borderRadius: 22,
                          shadowColor: "#0A45B5",
                          shadowOffset: { width: 0, height: 2 },
                          shadowOpacity: 0.04,
                          shadowRadius: 6,
                          elevation: 1,
                        },
                        backButtonPillText: {
                          fontSize: 14,
                          fontWeight: "700",
                          color: "#0A45B5",
                        },
                        verifiedBadgePill: {
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 6,
                          backgroundColor: "#EFF6FF",
                          borderWidth: 1,
                          borderColor: "#BFDBFE",
                          paddingHorizontal: 14,
                          paddingVertical: 7,
                          borderRadius: 20,
                        },
                        verifiedBadgeText: {
                          fontSize: 12,
                          fontWeight: "700",
                          color: "#0A45B5",
                          letterSpacing: 0.2,
                        },
                        heroHeaderRow: {
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 16,
                        },
                        heroTitle: {
                          fontSize: 30,
                          fontWeight: "800",
                          color: "#0B1B3F",
                          letterSpacing: -0.6,
                        },
                        heroSubtitle: {
                          fontSize: 15,
                          color: "#475A82",
                          lineHeight: 22,
                        },
                        zeroBrokerageBadge: {
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 6,
                          backgroundColor: "#ECFDF5",
                          borderWidth: 1,
                          borderColor: "#A7F3D0",
                          paddingHorizontal: 14,
                          paddingVertical: 8,
                          borderRadius: 20,
                        },
                        zeroBrokerageText: {
                          fontSize: 13,
                          fontWeight: "700",
                          color: "#059669",
                        },
                        stepperContainer: {
                          flexDirection: "row",
                          alignItems: "center",
                          backgroundColor: "#FFFFFF",
                          borderRadius: 20,
                          borderWidth: 1,
                          borderColor: "#E2E8F0",
                          paddingHorizontal: 20,
                          paddingVertical: 14,
                          shadowColor: "#0A45B5",
                          shadowOffset: { width: 0, height: 2 },
                          shadowOpacity: 0.04,
                          shadowRadius: 8,
                          elevation: 1,
                        },
                        stepItem: {
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 10,
                        },
                        stepCircle: {
                          width: 32,
                          height: 32,
                          borderRadius: 16,
                          backgroundColor: "#F1F5F9",
                          borderWidth: 1.5,
                          borderColor: "#CBD5E1",
                          alignItems: "center",
                          justifyContent: "center",
                        },
                        stepCircleActive: {
                          backgroundColor: "#0A45B5",
                          borderColor: "#0A45B5",
                        },
                        stepCircleCompleted: {
                          backgroundColor: "#059669",
                          borderColor: "#059669",
                        },
                        stepCircleText: {
                          fontSize: 13,
                          fontWeight: "700",
                          color: "#64748B",
                        },
                        stepCircleTextActive: {
                          color: "#FFFFFF",
                        },
                        stepTextCol: {
                          gap: 1,
                        },
                        stepLabel: {
                          fontSize: 13,
                          fontWeight: "600",
                          color: "#64748B",
                        },
                        stepLabelActive: {
                          fontWeight: "800",
                          color: "#0B1B3F",
                        },
                        stepLabelCompleted: {
                          fontWeight: "700",
                          color: "#059669",
                        },
                        stepSubLabel: {
                          fontSize: 11,
                          color: "#94A3B8",
                        },
                        stepConnectorLine: {
                          flex: 1,
                          height: 2,
                          backgroundColor: "#E2E8F0",
                          marginHorizontal: 12,
                        },
                        stepConnectorLineCompleted: {
                          backgroundColor: "#059669",
                        },
                        cardContainer: {
                          backgroundColor: "#FFFFFF",
                          borderRadius: 24,
                          borderWidth: 1,
                          borderColor: "#E2E8F0",
                          padding: 30,
                          shadowColor: "#0A45B5",
                          shadowOffset: { width: 0, height: 4 },
                          shadowOpacity: 0.05,
                          shadowRadius: 16,
                          elevation: 2,
                          gap: 20,
                        },
                        cardHeaderTitle: {
                          fontSize: 20,
                          fontWeight: "800",
                          color: "#0B1B3F",
                          letterSpacing: -0.3,
                        },
                        cardHeaderSubtitle: {
                          fontSize: 14,
                          color: "#64748B",
                          lineHeight: 20,
                        },
                        categoryGrid: {
                          flexDirection: "row",
                          flexWrap: "wrap",
                          gap: 12,
                        },
                        categoryCard: {
                          flex: 1,
                          minWidth: 160,
                          flexDirection: "column",
                          alignItems: "center",
                          justifyContent: "center",
                          backgroundColor: "#FFFFFF",
                          borderWidth: 1.5,
                          borderColor: "#E2E8F0",
                          borderRadius: 16,
                          paddingVertical: 18,
                          paddingHorizontal: 10,
                          position: "relative",
                          minHeight: 136,
                        },
                        categoryCardSelected: {
                          borderColor: "#0A45B5",
                          backgroundColor: "#F4F8FF",
                          borderWidth: 2,
                          shadowColor: "#0A45B5",
                          shadowOffset: { width: 0, height: 4 },
                          shadowOpacity: 0.12,
                          shadowRadius: 10,
                          elevation: 3,
                        },
                        categoryIconBox: {
                          width: 48,
                          height: 48,
                          borderRadius: 14,
                          backgroundColor: "#EFF6FF",
                          alignItems: "center",
                          justifyContent: "center",
                          marginBottom: 10,
                        },
                        categoryIconBoxSelected: {
                          backgroundColor: "#0A45B5",
                          shadowColor: "#0A45B5",
                          shadowOffset: { width: 0, height: 2 },
                          shadowOpacity: 0.25,
                          shadowRadius: 4,
                          elevation: 2,
                        },
                        categoryTextWrapper: {
                          alignItems: "center",
                          gap: 3,
                          width: "100%",
                        },
                        categoryCardTitle: {
                          fontSize: 14,
                          fontWeight: "700",
                          color: "#0B1B3F",
                          textAlign: "center",
                          letterSpacing: -0.2,
                        },
                        categoryCardTitleSelected: {
                          color: "#0A45B5",
                          fontWeight: "800",
                        },
                        categoryCardSub: {
                          fontSize: 12,
                          color: "#64748B",
                          textAlign: "center",
                          lineHeight: 16,
                        },
                        categoryCardSubSelected: {
                          color: "#2563EB",
                          fontWeight: "500",
                        },
                        categoryCheckBadge: {
                          position: "absolute",
                          top: 9,
                          right: 9,
                          width: 20,
                          height: 20,
                          borderRadius: 10,
                          backgroundColor: "#0A45B5",
                          alignItems: "center",
                          justifyContent: "center",
                          shadowColor: "#0A45B5",
                          shadowOffset: { width: 0, height: 1 },
                          shadowOpacity: 0.2,
                          shadowRadius: 3,
                          elevation: 2,
                        },
                        inputLabel: {
                          fontSize: 13,
                          fontWeight: "700",
                          color: "#0B1B3F",
                        },
                        customInput: {
                          minHeight: 46,
                          borderRadius: 12,
                          borderWidth: 1.5,
                          borderColor: "#E2E8F0",
                          paddingHorizontal: 14,
                          paddingVertical: 10,
                          backgroundColor: "#FFFFFF",
                          fontSize: 14,
                          color: "#0B1B3F",
                        },
                        inputHelperText: {
                          fontSize: 12,
                          color: "#64748B",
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
                          fontSize: 12,
                          lineHeight: 16,
                        },
                        formRowTwoCol: {
                          flexDirection: "row",
                          gap: 14,
                          flexWrap: "wrap",
                        },
                        gpsBox: {
                          backgroundColor: "#F8FAFC",
                          borderWidth: 1,
                          borderColor: "#E2E8F0",
                          borderRadius: 16,
                          padding: 16,
                          gap: 14,
                        },
                        useGpsBtn: {
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 6,
                          backgroundColor: "#FFFFFF",
                          borderWidth: 1.5,
                          borderColor: "#DBEAFE",
                          paddingHorizontal: 14,
                          paddingVertical: 8,
                          borderRadius: 20,
                        },
                        useGpsBtnText: {
                          fontSize: 12,
                          fontWeight: "700",
                          color: "#0A45B5",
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
                          borderWidth: 1.5,
                          borderColor: "#E2E8F0",
                          backgroundColor: "#FFFFFF",
                          paddingHorizontal: 14,
                        },
                        currencySymbol: {
                          fontSize: 18,
                          fontWeight: "800",
                          color: "#0A45B5",
                          marginRight: 6,
                        },
                        priceInput: {
                          flex: 1,
                          minHeight: 48,
                          fontSize: 16,
                          fontWeight: "700",
                          color: "#0B1B3F",
                        },
                        formattedPricePill: {
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 6,
                          alignSelf: "flex-start",
                          backgroundColor: "#EFF6FF",
                          borderWidth: 1,
                          borderColor: "#DBEAFE",
                          paddingHorizontal: 12,
                          paddingVertical: 5,
                          borderRadius: 16,
                        },
                        formattedPriceText: {
                          fontSize: 13,
                          fontWeight: "700",
                          color: "#0A45B5",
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
                          fontSize: 14,
                          color: "#0B1B3F",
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
                          borderRadius: 12,
                          backgroundColor: "#F1F5F9",
                          borderWidth: 1,
                          borderColor: "#E2E8F0",
                        },
                        possessionChipSelected: {
                          backgroundColor: "#0A45B5",
                          borderColor: "#0A45B5",
                        },
                        possessionChipText: {
                          fontSize: 13,
                          fontWeight: "600",
                          color: "#475A82",
                        },
                        possessionChipTextSelected: {
                          color: "#FFFFFF",
                          fontWeight: "700",
                        },
                        uploadBtn: {
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 8,
                          backgroundColor: "#EFF6FF",
                          borderWidth: 1.5,
                          borderColor: "#DBEAFE",
                          paddingHorizontal: 16,
                          paddingVertical: 10,
                          borderRadius: 12,
                        },
                        uploadBtnText: {
                          fontSize: 13,
                          fontWeight: "700",
                          color: "#0A45B5",
                        },
                        demoSamplePhotoBtn: {
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 8,
                          backgroundColor: "#ECFDF5",
                          borderWidth: 1.5,
                          borderColor: "#A7F3D0",
                          paddingHorizontal: 16,
                          paddingVertical: 10,
                          borderRadius: 12,
                        },
                        demoSamplePhotoBtnText: {
                          fontSize: 13,
                          fontWeight: "700",
                          color: "#059669",
                        },
                        photoThumbnailGrid: {
                          flexDirection: "row",
                          flexWrap: "wrap",
                          gap: 12,
                        },
                        thumbnailWrapper: {
                          position: "relative",
                          width: 130,
                          height: 95,
                        },
                        thumbnailImg: {
                          width: 130,
                          height: 95,
                          borderRadius: 14,
                          backgroundColor: "#E2E8F0",
                        },
                        deleteBadge: {
                          position: "absolute",
                          top: -6,
                          right: -6,
                          width: 22,
                          height: 22,
                          borderRadius: 11,
                          backgroundColor: "#EF4444",
                          alignItems: "center",
                          justifyContent: "center",
                        },
                        docListItem: {
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                          backgroundColor: "#F8FAFC",
                          borderWidth: 1,
                          borderColor: "#E2E8F0",
                          padding: 12,
                          borderRadius: 10,
                        },
                        docFileName: {
                          fontSize: 13,
                          fontWeight: "600",
                          color: "#0B1B3F",
                        },
                        reviewSummaryCard: {
                          backgroundColor: "#F8FAFC",
                          borderWidth: 1.5,
                          borderColor: "#E2E8F0",
                          borderRadius: 18,
                          padding: 20,
                          gap: 12,
                        },
                        categoryReviewPill: {
                          backgroundColor: "#0A45B5",
                          paddingHorizontal: 10,
                          paddingVertical: 4,
                          borderRadius: 12,
                        },
                        categoryReviewPillText: {
                          color: "#FFFFFF",
                          fontSize: 11,
                          fontWeight: "800",
                          letterSpacing: 0.5,
                        },
                        reviewPriceText: {
                          fontSize: 22,
                          fontWeight: "800",
                          color: "#0B1B3F",
                        },
                        reviewTitleText: {
                          fontSize: 17,
                          fontWeight: "800",
                          color: "#0B1B3F",
                        },
                        reviewLocationRow: {
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 6,
                        },
                        reviewLocationText: {
                          fontSize: 13,
                          color: "#475A82",
                          fontWeight: "600",
                        },
                        reviewSpecsGrid: {
                          flexDirection: "row",
                          flexWrap: "wrap",
                          gap: 12,
                          paddingTop: 10,
                          borderTopWidth: 1,
                          borderTopColor: "#E2E8F0",
                        },
                        reviewSpecItem: {
                          flex: 1,
                          minWidth: 120,
                          backgroundColor: "#FFFFFF",
                          borderRadius: 10,
                          padding: 10,
                          borderWidth: 1,
                          borderColor: "#E2E8F0",
                          gap: 2,
                        },
                        reviewSpecLabel: {
                          fontSize: 11,
                          color: "#64748B",
                          textTransform: "uppercase",
                          fontWeight: "600",
                        },
                        reviewSpecValue: {
                          fontSize: 13,
                          fontWeight: "700",
                          color: "#0B1B3F",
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
                          fontSize: 12,
                          fontWeight: "700",
                          color: "#059669",
                        },
                        photoCountText: {
                          fontSize: 12,
                          color: "#64748B",
                          fontWeight: "600",
                        },
                        idVerifyBox: {
                          borderWidth: 1.5,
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
                          backgroundColor: "#EFF6FF",
                          borderColor: "#BFDBFE",
                        },
                        idVerifyTitle: {
                          fontWeight: "700",
                          fontSize: 14,
                        },
                        idVerifyDesc: {
                          fontSize: 12,
                        },
                        verifyNowPill: {
                          backgroundColor: "#0A45B5",
                          paddingHorizontal: 12,
                          paddingVertical: 7,
                          borderRadius: 8,
                        },
                        verifyNowPillText: {
                          color: "#FFFFFF",
                          fontSize: 12,
                          fontWeight: "700",
                        },
                        cardActionFooter: {
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                          flexWrap: "wrap",
                          gap: 14,
                          paddingTop: 20,
                          borderTopWidth: 1.5,
                          borderTopColor: "#EDF2F7",
                          marginTop: 8,
                        },
                        footerBackBtn: {
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 6,
                          paddingVertical: 10,
                          paddingHorizontal: 14,
                          borderRadius: 12,
                          backgroundColor: "#F1F5F9",
                        },
                        footerBackBtnText: {
                          fontSize: 13,
                          fontWeight: "700",
                          color: "#0A45B5",
                        },
                        stepIndicatorBadge: {
                          fontSize: 13,
                          fontWeight: "700",
                          color: "#64748B",
                        },
                        footerContinueBtn: {
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 8,
                          backgroundColor: "#0A45B5",
                          paddingHorizontal: 22,
                          paddingVertical: 12,
                          borderRadius: 14,
                          shadowColor: "#0A45B5",
                          shadowOffset: { width: 0, height: 3 },
                          shadowOpacity: 0.16,
                          shadowRadius: 8,
                          elevation: 3,
                        },
                        footerContinueBtnDisabled: {
                          opacity: 0.5,
                        },
                        footerContinueBtnText: {
                          fontSize: 14,
                          fontWeight: "800",
                          color: "#FFFFFF",
                        },
                        primaryBtnLg: {
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 8,
                          backgroundColor: "#0A45B5",
                          paddingHorizontal: 22,
                          paddingVertical: 13,
                          borderRadius: 14,
                        },
                        primaryBtnLgText: {
                          color: "#FFFFFF",
                          fontSize: 14,
                          fontWeight: "700",
                        },
                        secondaryBtnLg: {
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 8,
                          backgroundColor: "#EFF6FF",
                          borderWidth: 1.5,
                          borderColor: "#DBEAFE",
                          paddingHorizontal: 20,
                          paddingVertical: 13,
                          borderRadius: 14,
                        },
                        secondaryBtnLgText: {
                          color: "#0A45B5",
                          fontSize: 14,
                          fontWeight: "700",
                        },
                        trustMiniBadge: {
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 6,
                          backgroundColor: "#EBF2FF",
                          borderWidth: 1,
                          borderColor: "#DBEAFE",
                          paddingHorizontal: 12,
                          paddingVertical: 6,
                          borderRadius: 20,
                        },
                        trustMiniBadgeText: {
                          fontSize: 12,
                          fontWeight: "700",
                          color: "#0A45B5",
                        },
                        trustAssuranceRow: {
                          flexDirection: "row",
                          gap: 14,
                          flexWrap: "wrap",
                          marginTop: 10,
                        },
                        trustAssuranceTile: {
                          flex: 1,
                          minWidth: 260,
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 14,
                          backgroundColor: "#FFFFFF",
                          borderWidth: 1,
                          borderColor: "#E2E8F0",
                          borderRadius: 18,
                          padding: 16,
                          shadowColor: "#0A45B5",
                          shadowOffset: { width: 0, height: 2 },
                          shadowOpacity: 0.03,
                          shadowRadius: 6,
                          elevation: 1,
                        },
                        trustTileIconBox: {
                          width: 44,
                          height: 44,
                          borderRadius: 12,
                          alignItems: "center",
                          justifyContent: "center",
                        },
                        trustTileTitle: {
                          fontSize: 13,
                          fontWeight: "800",
                          color: "#0B1B3F",
                        },
                        trustTileDesc: {
                          fontSize: 12,
                          color: "#64748B",
                          lineHeight: 16,
                        },
                      });


                    const profileStyles = StyleSheet.create({
                      profileHeaderCard: {
                        backgroundColor: "#FFFFFF",
                        borderRadius: 20,
                        borderWidth: 1.5,
                        borderColor: "#E2E8F0",
                        padding: 24,
                        shadowColor: "#0B1B3F",
                        shadowOffset: { width: 0, height: 4 },
                        shadowOpacity: 0.04,
                        shadowRadius: 12,
                        elevation: 2,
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
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 18,
                        flexWrap: "wrap",
                      },
                      avatarCircle: {
                        width: 74,
                        height: 74,
                        borderRadius: 37,
                        backgroundColor: "#0A45B5",
                        alignItems: "center",
                        justifyContent: "center",
                        shadowColor: "#0A45B5",
                        shadowOffset: { width: 0, height: 4 },
                        shadowOpacity: 0.25,
                        shadowRadius: 8,
                        elevation: 3,
                      },
                      avatarInitial: {
                        fontSize: 30,
                        fontWeight: "800",
                        color: "#FFFFFF",
                        fontFamily: font,
                      },
                      profileInfo: {
                        gap: 6,
                      },
                      userName: {
                        fontSize: 22,
                        fontWeight: "800",
                        color: "#0B1B3F",
                        letterSpacing: -0.4,
                        fontFamily: font,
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
                        color: "#64748B",
                        fontWeight: "500",
                        fontFamily: font,
                      },
                      badgeRow: {
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 8,
                        marginTop: 2,
                        flexWrap: "wrap",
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
                        borderRadius: 14,
                      },
                      approvedBadgeText: {
                        fontSize: 12,
                        fontWeight: "700",
                        color: "#059669",
                        fontFamily: font,
                      },
                      pendingBadge: {
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 5,
                        backgroundColor: "#FFFBEB",
                        borderWidth: 1,
                        borderColor: "#FDE68A",
                        paddingHorizontal: 10,
                        paddingVertical: 3,
                        borderRadius: 14,
                      },
                      pendingBadgeText: {
                        fontSize: 12,
                        fontWeight: "700",
                        color: "#D97706",
                        fontFamily: font,
                      },
                      roleBadge: {
                        backgroundColor: "#EFF6FF",
                        borderWidth: 1,
                        borderColor: "#DBEAFE",
                        paddingHorizontal: 10,
                        paddingVertical: 3,
                        borderRadius: 14,
                      },
                      roleBadgeText: {
                        fontSize: 12,
                        fontWeight: "600",
                        color: "#0A45B5",
                        fontFamily: font,
                      },
                      statsRow: {
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 12,
                        flexWrap: "wrap",
                      },
                      statTile: {
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 10,
                        backgroundColor: "#F8FAFC",
                        borderWidth: 1,
                        borderColor: "#E2E8F0",
                        borderRadius: 14,
                        paddingHorizontal: 14,
                        paddingVertical: 10,
                      },
                      statTileIconWrap: {
                        width: 36,
                        height: 36,
                        borderRadius: 10,
                        alignItems: "center",
                        justifyContent: "center",
                      },
                      statTileVal: {
                        fontSize: 16,
                        fontWeight: "800",
                        color: "#0B1B3F",
                        fontFamily: font,
                      },
                      statTileLabel: {
                        fontSize: 11,
                        color: "#64748B",
                        fontWeight: "500",
                        fontFamily: font,
                      },
                      editProfileBtn: {
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 6,
                        backgroundColor: "#EFF6FF",
                        borderWidth: 1.5,
                        borderColor: "#0A45B5",
                        paddingHorizontal: 16,
                        paddingVertical: 9,
                        borderRadius: 12,
                      },
                      editProfileBtnText: {
                        fontSize: 13,
                        fontWeight: "700",
                        color: "#0A45B5",
                        fontFamily: font,
                      },
                      sectionTitle: {
                        fontSize: 18,
                        fontWeight: "800",
                        color: "#0B1B3F",
                        letterSpacing: -0.3,
                        marginTop: 10,
                        marginBottom: 4,
                        fontFamily: font,
                      },
                      optionCard: {
                        backgroundColor: "#FFFFFF",
                        borderRadius: 18,
                        borderWidth: 1.5,
                        borderColor: "#E2E8F0",
                        padding: 16,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 14,
                        shadowColor: "#0B1B3F",
                        shadowOffset: { width: 0, height: 2 },
                        shadowOpacity: 0.03,
                        shadowRadius: 6,
                        elevation: 1,
                      },
                      optionCardActive: {
                        borderColor: "#0A45B5",
                        backgroundColor: "#FAFCFF",
                      },
                      optionIconBox: {
                        width: 44,
                        height: 44,
                        borderRadius: 12,
                        alignItems: "center",
                        justifyContent: "center",
                      },
                      optionTitle: {
                        fontSize: 15,
                        fontWeight: "700",
                        color: "#0B1B3F",
                        fontFamily: font,
                      },
                      optionSubtitle: {
                        fontSize: 12,
                        color: "#64748B",
                        marginTop: 2,
                        fontFamily: font,
                      },
                      countPill: {
                        backgroundColor: "#EFF6FF",
                        paddingHorizontal: 10,
                        paddingVertical: 3,
                        borderRadius: 12,
                        borderWidth: 1,
                        borderColor: "#DBEAFE",
                      },
                      countPillText: {
                        fontSize: 11,
                        fontWeight: "700",
                        color: "#0A45B5",
                        fontFamily: font,
                      },
                      expandableBox: {
                        backgroundColor: "#FFFFFF",
                        borderRadius: 18,
                        borderWidth: 1.5,
                        borderColor: "#0A45B5",
                        padding: 20,
                        gap: 16,
                        shadowColor: "#0A45B5",
                        shadowOffset: { width: 0, height: 4 },
                        shadowOpacity: 0.06,
                        shadowRadius: 10,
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
                        backgroundColor: "#0A45B5",
                        paddingHorizontal: 20,
                        paddingVertical: 11,
                        borderRadius: 12,
                      },
                      saveBtnText: {
                        fontSize: 14,
                        fontWeight: "700",
                        color: "#FFFFFF",
                        fontFamily: font,
                      },
                      cancelBtn: {
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 6,
                        backgroundColor: "#FFFFFF",
                        borderWidth: 1.5,
                        borderColor: "#E2E8F0",
                        paddingHorizontal: 18,
                        paddingVertical: 11,
                        borderRadius: 12,
                      },
                      cancelBtnText: {
                        fontSize: 14,
                        fontWeight: "700",
                        color: "#64748B",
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
                        color: "#059669",
                        fontFamily: font,
                      },
                      listingCardRow: {
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 14,
                        backgroundColor: "#F8FAFC",
                        borderWidth: 1,
                        borderColor: "#E2E8F0",
                        borderRadius: 14,
                        padding: 14,
                        flexWrap: "wrap",
                      },
                      listingThumbnail: {
                        width: 64,
                        height: 64,
                        borderRadius: 10,
                        backgroundColor: "#E2E8F0",
                      },
                      postNewBtn: {
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 6,
                        backgroundColor: "#0A45B5",
                        paddingHorizontal: 14,
                        paddingVertical: 8,
                        borderRadius: 10,
                      },
                      postNewBtnText: {
                        fontSize: 13,
                        fontWeight: "700",
                        color: "#FFFFFF",
                        fontFamily: font,
                      },
                      logoutBtn: {
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 8,
                        backgroundColor: "#FFF1F2",
                        borderWidth: 1.5,
                        borderColor: "#FECDD3",
                        borderRadius: 16,
                        paddingVertical: 14,
                        paddingHorizontal: 20,
                        marginTop: 8,
                      },
                      logoutBtnText: {
                        fontSize: 14,
                        fontWeight: "700",
                        color: "#E11D48",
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
                        backgroundColor: "#EFF6FF",
                        borderWidth: 1.5,
                        borderColor: "#BFDBFE",
                        borderRadius: 14,
                        padding: 14,
                        gap: 12,
                        width: "100%",
                      },
                      modalMailTitle: {
                        fontSize: 13,
                        fontWeight: "700",
                        color: "#1E3A8A",
                        fontFamily: font,
                      },
                      modalMailSubtitle: {
                        fontSize: 12,
                        color: "#3B82F6",
                        marginTop: 2,
                        fontFamily: font,
                        lineHeight: 16,
                      },
                      modalOkayBtn: {
                        backgroundColor: "#0A45B5",
                        width: "100%",
                        paddingVertical: 13,
                        borderRadius: 14,
                        alignItems: "center",
                        justifyContent: "center",
                        marginTop: 4,
                      },
                      modalOkayBtnText: {
                        color: "#FFFFFF",
                        fontSize: 15,
                        fontWeight: "700",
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
                      removeBtn: {
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 4,
                        paddingVertical: 6,
                        paddingHorizontal: 10,
                        borderRadius: 10,
                        backgroundColor: "#F8FAFC",
                        borderWidth: 1,
                        borderColor: "#E2E8F0",
                      },
                      removeBtnText: {
                        fontSize: 12,
                        fontWeight: "600",
                        color: "#64748B",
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
