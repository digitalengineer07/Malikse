import { MaterialIcons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { isRunningInExpoGo } from "expo";
import { randomUUID } from "expo-crypto";
import * as DocumentPicker from "expo-document-picker";
import {
  useFocusEffect,
  useIsFocused,
  useLocalSearchParams,
  usePathname,
  useRouter,
  useSegments,
} from "expo-router";
import { StatusBar } from "expo-status-bar";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type ScrollViewInstance,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Rect } from "react-native-svg";
import {
  formatAppDate,
  localizeDealStatus,
  localizeHomeMessage,
  localizeKycStatus,
  localizePropertyStatus,
  localizePropertyType,
  tx as localizeTx,
  useL,
  type Language,
} from "../src/i18n/localize";
import {
  distanceKm,
  ensureCandidateCoordinates,
  fetchAddressAvailability,
  resolveSearchAddress,
  type AddressCandidate,
} from "../src/services/addressSearch";
import api, { authService } from "../src/services/authService";
import { currentMapLocation, LocationPermissionBlocked } from "../src/services/currentMapLocation";
import { documentService } from "../src/services/documentService";
import { homeFeedBusyMessage, loadHomeRecommendations } from "../src/services/homeRecommendations";
import {
  appendKycDetailsToFormData,
  formatKycDobInput,
  formatKycDocumentNumber,
  formatKycFileSize,
  KYC_DOCUMENT_OPTIONS,
  KYC_UPLOAD_POLICY,
  kycDocumentLabel,
  kycFileKindLabel,
  toDdMmYyyy,
  validateKycDetailsInput,
  validateKycFileAsset,
  type KycDocumentType,
} from "../src/services/kycService";
import { prepareUpload } from "../src/services/prepareUpload";
import { fetchRegionCounts } from "../src/services/regionService";
import { userService } from "../src/services/userService";
import { useAuthStore } from "../src/store/authStore";
import { useLanguageStore } from "../src/store/languageStore";
import { dashboardRoutes } from "../src/utils/accountRoutes";
import { validMapPoint, validParcelPoint, type MapFocus, type MapPoint } from "../src/utils/nativeMapHtml";
import { getFallbackPropertyPhotoSource, resolvePropertyPhotoSource } from "../src/utils/propertyImages";
import { websiteUrl } from "../src/utils/websiteUrl";
import AccountArtworkFooter from "./AccountArtworkFooter";
import { AccountHeaderBackdrop, accountHeaderStyle } from "./AccountHeaderBackdrop";
import { brandHeader, BrandLockup } from "./BrandLockup";
import EmailChangeForm from "./EmailChangeForm";
import SellerCommissionNotice from "./SellerCommissionNotice";
import GovernmentDisclaimerCard from "./GovernmentDisclaimerCard";
import MapParcelPicker, { LatLngPoint } from "./MapParcelPicker";
import NotificationBell from "./NotificationBell";
import PropertyImage, { resolveAdaptivePhotoFrame } from "./PropertyImage";
import SearchAddressDropdown from "./SearchAddressDropdown";
import SiteVisitBookingModal from "./SiteVisitBookingModal";
import VerifiedPropertyMap from "./VerifiedPropertyMap";
const C = {
  bg: "#F7F4EC",
  ink: "#14263E",
  muted: "#536174",
  blue: "#14263E",
  sun: "#FCC61C",
  sunSoft: "#FFF1C0",
  line: "rgba(20, 38, 62, 0.12)",
  green: "#076c31",
};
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
const money = (n: number, language: Language = "en") => {
  const num = Number(n || 0);
  if (n >= 10000000) return `₹${(n / 10000000).toFixed(2)}${language === "hi" ? " करोड़" : " Cr"}`;
  if (n >= 100000) return `₹${(n / 100000).toFixed(1)}${language === "hi" ? " लाख" : " Lakh"}`;
  return `₹${num.toLocaleString("en-IN")}`;
};
const label = (p: any, language: Language = "en") =>
  p.title || (language === "hi"
    ? `${localizePropertyType(p.type, language)} · ${p.location?.district || ""}`
    : `${p.type} in ${p.location?.district || ""}`);
const errorText = (e: any) => {
  if (e?.response?.status === 413) {
    return useLanguageStore.getState().language === "hi"
      ? "फ़ाइल का आकार बहुत बड़ा है। कृपया छोटी फ़ोटो या 10 MB से कम की PDF चुनें।"
      : "Uploaded file exceeds the server size limit. Please upload a smaller image or PDF under 10 MB.";
  }
  return (
    e?.response?.data?.message ||
    e?.response?.data?.error ||
    e?.message ||
    (useLanguageStore.getState().language === "hi" ? "कृपया फिर कोशिश करें।" : "Please retry.")
  );
};
const identity = (v: any) => (typeof v === "string" ? v : v?._id);
const approved = (u: any) => Boolean(u?.isVerifiedIdentity);
const types = [
  ["", "All", "सभी", "domain"],
  ["flat", "Apartment", "फ्लैट", "apartment"],
  ["house", "House", "घर", "home"],
  ["land", "Plot", "ज़मीन", "landscape"],
  ["shop", "Commercial", "दुकान", "storefront"],
  ["office", "Office", "ऑफिस", "business"],
] as const;
function Icon({ name, color = C.blue, size = 22 }: any) {
  return <MaterialIcons name={name} size={size} color={color} />;
}
function Button({
  title,
  onPress,
  secondary = false,
  danger = false,
  disabled = false,
  icon,
}: any) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      disabled={disabled}
      onPress={onPress}
      style={[s.button, secondary && s.secondary, danger && s.dangerButton, disabled && { opacity: 0.5 }]}
    >
      {icon && <Icon name={icon} size={17} color={danger ? "#FFFFFF" : undefined} />}
      <Text style={[s.buttonText, secondary && { color: C.blue }, danger && s.dangerButtonText]}>
        {title}
      </Text>
    </Pressable>
  );
}
function Tag({ children, green = false, red = false, accessibilityLabel, style }: any) {
  return (
    <View
      accessibilityLabel={accessibilityLabel}
      style={[
        s.tag,
        green && {
          backgroundColor: "#e8f7ee",
          borderColor: "rgba(7, 108, 49, 0.28)",
          borderWidth: 1,
        },
        red && {
          backgroundColor: "#FFF1F2",
          borderColor: "#FECDD3",
          borderWidth: 1,
        },
        style,
      ]}
    >
      <Text style={[s.tagText, green && { color: "#076c31" }, red && { color: "#A52239" }]}>{children}</Text>
    </View>
  );
}
function Empty({
  title,
  text,
  icon = "real-estate-agent",
  action,
}: any) {
  const { tx } = useL();
  return (
    <View style={[s.panel, { alignItems: "center", padding: 32 }]}>
      <Icon name={icon} size={40} />
      <Text style={s.h2}>{title ?? tx("Nothing here yet", "अभी यहाँ कुछ नहीं है")}</Text>
      <Text style={s.muted}>{text ?? tx("New activity will appear here.", "नई जानकारी यहाँ दिखाई देगी।")}</Text>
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
  uppercaseLabel = false,
  singleLineLabel = false,
  placeholder,
  helperText,
  fill = true,
}: any) {
  return (
    <View style={{ flex: fill ? 1 : undefined, minWidth: uppercaseLabel ? 0 : 140, gap: 5 }}>
      <Text
        numberOfLines={singleLineLabel ? 1 : undefined}
        adjustsFontSizeToFit={singleLineLabel}
        minimumFontScale={0.75}
        style={[s.fieldLabel, uppercaseLabel && s.postFieldLabel]}
      >
        {title}
      </Text>
      <TextInput
        accessibilityLabel={title}
        style={[
          s.input,
          multiline && { minHeight: 90, textAlignVertical: "top" },
        ]}
        value={value}
        onChangeText={onChangeText}
        keyboardType={numeric ? "decimal-pad" : "default"}
        multiline={multiline}
        placeholder={placeholder || title}
        placeholderTextColor="#6f82a8"
      />
      {Boolean(helperText) && (
        <Text style={[s.small, { color: C.green, fontFamily: "ManropeBold" }]}>
          {helperText}
        </Text>
      )}
    </View>
  );
}
let searchRetryAt = 0;
const searchBusy = "Search is temporarily limited. Tap Retry search to try again.";
const isPropertySearch = (path: string | null) => Boolean(path?.startsWith("/properties/search?"));

async function waitForSearch(delay: number, signal?: AbortSignal) {
  if (signal?.aborted) throw new Error("Search canceled");
  if (delay <= 0) return;
  await new Promise<void>((resolve, reject) => {
    const stop = () => { clearTimeout(timer); reject(new Error("Search canceled")); };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", stop);
      resolve();
    }, delay);
    signal?.addEventListener("abort", stop, { once: true });
  });
}

async function getData(path: string, signal?: AbortSignal) {
  if (!isPropertySearch(path)) return api.get(path);
  for (let attempt = 0; attempt < 2; attempt++) {
    const remaining = searchRetryAt - Date.now();
    if (remaining > 60_000) break;
    await waitForSearch(remaining, signal);
    try {
      return await api.get(path, { signal });
    } catch (error: any) {
      if (error.response?.status !== 429) throw error;
      const headers = error.response.headers;
      const raw = String(headers?.["retry-after"] ?? "");
      const now = Date.now();
      const delay = /^\d+$/.test(raw) ? Number(raw) * 1000 : Date.parse(raw) - now;
      searchRetryAt = Math.max(searchRetryAt, now + (Number.isFinite(delay) && delay > 0 ? delay : 15_000));
      console.warn("[Property search] Rate limited", {
        requestId: headers?.["x-request-id"], edgeRequestId: headers?.["x-hcdn-request-id"],
        server: headers?.server, retryAfter: headers?.["retry-after"],
      });
    }
  }
  throw new Error(localizeTx(useLanguageStore.getState().language, searchBusy, "खोज अभी व्यस्त है। फिर से कोशिश करें दबाएं।"));
}

function useData(path: string | null, deps: any[] = [], homeScope?: string, keepLoadedPages = false) {
  const [data, setData] = useState<any>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false),
    [nextCursor, setNextCursor] = useState<string | null>(null);
  const requestKey = JSON.stringify([path, deps, homeScope]);
  const latestRequest = useRef(requestKey);
  const refreshSequence = useRef(0);
  const loadedPagesKey = useRef<string | null>(null);
  const pagingRequest = useRef<{ key: string; signal?: AbortSignal } | null>(null);
  const searchScope = useRef<AbortController | null>(null);
  const searchRefresh = useRef<AbortSignal | null>(null);
  useEffect(() => { latestRequest.current = requestKey; }, [requestKey]);
  const [resultKey, setResultKey] = useState(requestKey);
  const refresh = useCallback(async (forceHomeRefresh = false) => {
    const [path, , homeScope] = JSON.parse(requestKey);
    if (!path) return;
    const signal = isPropertySearch(path) ? searchScope.current?.signal : undefined;
    if (signal && (searchRefresh.current === signal || pagingRequest.current?.signal === signal)) return;
    if (signal) searchRefresh.current = signal;
    const sequence = ++refreshSequence.current;
    setLoading(true);
    if (!path.startsWith("/inquiries")) setError("");
    try {
      const response = homeScope ? await loadHomeRecommendations(path, homeScope, forceHomeRefresh) : await getData(path, signal);
      if (signal?.aborted || latestRequest.current !== requestKey || sequence !== refreshSequence.current) return;
      setError("");
      setResultKey(requestKey);
      if (keepLoadedPages && loadedPagesKey.current === requestKey) {
        setData((previous: any[]) => {
          const fresh: any[] = response.data;
          const ids = new Set(fresh.map(item => item._id));
          return [...fresh, ...(previous || []).filter(item => !ids.has(item._id))];
        });
      } else {
        setData(response.data);
        setNextCursor(response.headers["x-next-cursor"] || null);
      }
    } catch (e) {
      if (!signal?.aborted && latestRequest.current === requestKey && sequence === refreshSequence.current) setError(errorText(e));
    } finally {
      if (signal && searchRefresh.current === signal) searchRefresh.current = null;
      if (latestRequest.current === requestKey && sequence === refreshSequence.current) setLoading(false);
    }
  }, [requestKey, keepLoadedPages]);
  useFocusEffect(
    useCallback(() => {
      const scope = isPropertySearch(path) ? new AbortController() : null;
      searchScope.current = scope;
      void refresh();
      return () => scope?.abort();
    }, [path, refresh]),
  );

  const loadPages = async (all: boolean) => {
    const signal = isPropertySearch(path) ? searchScope.current?.signal : undefined;
    if (!path || !nextCursor || loading || resultKey !== requestKey ||
      (pagingRequest.current?.key === requestKey && !pagingRequest.current.signal?.aborted)) return;
    const request = { key: requestKey, signal };
    pagingRequest.current = request;
    setLoading(true);
    setError("");
    try {
      let cursor: string | null = nextCursor;
      const items = new Map<string, any>(data.map((item: any) => [item._id, item]));
      const visited = new Set<string>();
      while (cursor && !visited.has(cursor)) {
        visited.add(cursor);
        const pagePath: string = path + (path.includes("?") ? "&" : "?") + "cursor=" + encodeURIComponent(cursor);
        if (signal && visited.size > 1) await waitForSearch(300, signal);
        const response = await getData(pagePath, signal);
        if (signal?.aborted || latestRequest.current !== requestKey) return;
        for (const item of response.data) items.set(item._id, item);
        cursor = response.headers["x-next-cursor"] || null;
        if (path.startsWith("/properties/search?")) {
          setData([...items.values()]);
          setNextCursor(cursor);
        }
        if (!all) break;
      }
      if (keepLoadedPages) {
        loadedPagesKey.current = requestKey;
        setData((current: any[]) => {
          const merged = new Map(items);
          for (const item of current || []) merged.set(item._id, item);
          return [...merged.values()].sort((a, b) =>
            Date.parse(b.updatedAt || b.createdAt) - Date.parse(a.updatedAt || a.createdAt));
        });
      } else setData([...items.values()]);
      setNextCursor(cursor);
    } catch (e) {
      if (!signal?.aborted && latestRequest.current === requestKey) setError(errorText(e));
    } finally {
      if (pagingRequest.current === request) pagingRequest.current = null;
      if (!signal?.aborted && latestRequest.current === requestKey) setLoading(false);
    }
  };
  return {
    data: resultKey === requestKey ? data : null, error, loading, refresh, setData, nextCursor,
    loadMore: () => loadPages(false), loadAll: () => loadPages(true)
  };
}
function useAction() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const run = useCallback(async (fn: () => Promise<any>) => {
    setBusy(true); setError("");
    try { await fn(); } catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  }, []);
  const clearError = useCallback(() => setError(""), []);
  return { busy, error, clearError, run };
}

function ErrorBox({ text, onDismiss, plain = false }: { text?: string; onDismiss?: () => void; plain?: boolean }) {
  if (!text) return null;
  if (plain) {
    return (
      <View accessibilityRole="alert" style={s.errorPlainWrap}>
        <MaterialIcons name="error-outline" size={16} color="#B91C1C" style={{ marginTop: 1 }} />
        <Text style={s.errorPlainText}>{text}</Text>
        {onDismiss && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss alert"
            hitSlop={10}
            onPress={onDismiss}
            style={{ padding: 2 }}
          >
            <MaterialIcons name="close" size={16} color="#B91C1C" />
          </Pressable>
        )}
      </View>
    );
  }
  return (
    <View accessibilityRole="alert" style={s.errorBoxWrap}>
      <MaterialIcons name="error-outline" size={16} color="#a8193c" style={{ marginTop: 1 }} />
      <Text style={s.errorBoxText}>{text}</Text>
      {onDismiss && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dismiss alert"
          hitSlop={10}
          onPress={onDismiss}
          style={s.errorCloseBtn}
        >
          <MaterialIcons name="close" size={16} color="#a8193c" />
        </Pressable>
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
const dockHeight = 70;

export function MarketplaceShell({
  title,
  subtitle,
  compactHeader = false,
  children,
  back = false,
  onBack,
  headerContent,
  headerAction,
  heroIllustration,
  listBody = false,
  backgroundArtwork,
  fixedHeader,
  belowHeaderOverlay,
  transcriptRef,
  transcriptEvents,
  showDock = true,
  footer,
  footerStyle,
  profileHeader,
  scrollFooter,
  dockArtwork = false,
  scrollEnabled = true,
  onRegisterScrollLock,
  refreshControl,
  step,
}: {
  title?: React.ReactNode;
  subtitle?: string;
  compactHeader?: boolean;
  children: React.ReactNode;
  back?: boolean;
  onBack?: () => void;
  headerContent?: React.ReactNode;
  headerAction?: React.ReactNode;
  heroIllustration?: React.ReactNode;
  listBody?: boolean;
  backgroundArtwork?: React.ReactNode;
  fixedHeader?: React.ReactNode;
  belowHeaderOverlay?: React.ReactNode;
  transcriptRef?: React.RefObject<ScrollViewInstance | null>;
  transcriptEvents?: Pick<ScrollViewProps, "onLayout" | "onScroll" | "onScrollBeginDrag" | "onContentSizeChange">;
  showDock?: boolean;
  footer?: React.ReactNode;
  footerStyle?: StyleProp<ViewStyle>;
  profileHeader?: React.ReactElement;
  scrollFooter?: (dockClearance: number) => React.ReactElement;
  dockArtwork?: boolean;
  scrollEnabled?: boolean;
  onRegisterScrollLock?: (fn: (locked: boolean) => void) => void;
  refreshControl?: ScrollViewProps["refreshControl"];
  step?: number;
}) {
  const { tx } = useL();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [homeIntroExpanded, setHomeIntroExpanded] = useState(true);
  const [homeIntroProgress] = useState(() => new Animated.Value(1));
  useEffect(() => {
    Animated.timing(homeIntroProgress, {
      toValue: homeIntroExpanded ? 1 : 0,
      duration: 320,
      useNativeDriver: false,
    }).start();
  }, [homeIntroExpanded, homeIntroProgress]);
  useEffect(() => {
    if (Platform.OS === "web") return;
    const showSub = Keyboard.addListener("keyboardDidShow", () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener("keyboardDidHide", () => setKeyboardVisible(false));
    return () => { showSub.remove(); hideSub.remove(); };
  }, []);
  const dockVisible = showDock && !keyboardVisible;
  const smallHeader = compactHeader && (width < 370 || height - insets.top - insets.bottom < 620);
  const dockBottom = Math.max(insets.bottom, 8);
  const dockClearance = dockBottom - insets.bottom + dockHeight;
  const router = useRouter(),
    path = usePathname(),
    user = useAuthStore((x) => x.user);
  const focused = useIsFocused();
  const [routeGroup] = useSegments();
  const contextualTab =
    path === "/saved" ? ["/saved", "favorite-border", tx("Wishlist", "पसंदीदा")] :
      path === "/my-properties" ? ["/my-properties", "apartment", tx("Listings", "लिस्टिंग")] :
        path.startsWith("/deal/") ? [path, "handshake", tx("Deal", "डील")] :
          ["/messages", "chat-bubble-outline", tx("Chats", "चैट")];
  const scroll = useRef<ScrollViewInstance>(null);
  useEffect(() => {
    if (step !== undefined) scroll.current?.scrollTo({ y: 0, animated: false });
  }, [step]);
  useEffect(() => {
    if (!onRegisterScrollLock) return;
    onRegisterScrollLock((locked: boolean) => {
      const target = (transcriptRef ?? scroll).current as { setNativeProps?: (props: { scrollEnabled: boolean }) => void } | null;
      target?.setNativeProps?.({ scrollEnabled: !locked });
    });
  }, [onRegisterScrollLock, transcriptRef]);
  const isProfile = path === "/profile" || Boolean(profileHeader);
  const hero = !fixedHeader && (
    <View style={[s.hero, { paddingTop: insets.top + (smallHeader ? 8 : 14) }, compactHeader && s.compactHero,
    smallHeader && s.smallHero, isProfile && !profileHeader && s.guestProfileHero, profileHeader && s.profileHero]}>
      {isProfile ? <AccountHeaderBackdrop top={insets.top + 4} /> : (
        <>
          <View pointerEvents="none" style={s.heroSun} />
          <View pointerEvents="none" style={s.heroRay} />
        </>
      )}
      <View style={[s.heroInner, compactHeader && s.compactHeroInner]}>
        {profileHeader || <>
          <View style={[s.heroBrandGroup, (isProfile || path === "/saved") && s.spacedBrandGroup]}>
            <View style={[s.header, Boolean(user) && width < 390 && { gap: 6 }]}>
              <View style={[s.row, { flex: 1, minWidth: 0 }]}>
                {back ? (
                  <Pressable
                    accessibilityLabel={tx("Back", "पीछे")}
                    accessibilityRole="button"
                    style={s.heroIcon}
                    onPress={onBack ?? (() =>
                      router.canGoBack() ? router.back() : router.replace("/home")
                    )}
                  >
                    <Icon name="arrow-back" color="white" size={20} />
                  </Pressable>
                ) : null}
                <Pressable style={[s.row, { flexShrink: 1, minWidth: 0, gap: 6 }]} onPress={() => router.push("/home")}>
                  <BrandLockup />
                </Pressable>
              </View>
              {headerAction ?? (
                <Pressable
                  accessibilityLabel={tx("Wishlist", "पसंदीदा")}
                  accessibilityRole="button"
                  style={s.heroIcon}
                  onPress={() => router.push("/saved")}
                >
                  <Icon name="favorite-border" color="white" size={20} />
                </Pressable>
              )}
              <NotificationBell />
            </View>
            {Boolean(title) && (
              <View style={[heroIllustration ? s.illustratedHeroTitle : undefined, isProfile && accountHeaderStyle.titleGroup]}>
                <View style={heroIllustration ? { flex: 1, minWidth: 0, gap: 2 } : { gap: 4 }}>
                  <Text accessibilityRole="header" style={[s.heroTitle, isProfile && accountHeaderStyle.heading]}>{title}</Text>
                  {path === "/home" ? (
                    <Animated.View style={{
                      height: homeIntroProgress.interpolate({ inputRange: [0, 1], outputRange: [0, 24] }),
                      opacity: homeIntroProgress,
                      overflow: "hidden",
                    }}>
                      <Text numberOfLines={1} style={{ color: "#DCE6F4", fontSize: 13, lineHeight: 19 }}>
                        {tx("Browse listings reviewed by MalikSe.", "MalikSe टीम की समीक्षित लिस्टिंग देखें।")}
                      </Text>
                    </Animated.View>
                  ) : (
                    <Text numberOfLines={1} style={{ color: "#DCE6F4", fontSize: 13, lineHeight: 19 }}>
                      {subtitle || tx("Explore properties and services on MalikSe.", "MalikSe पर प्रॉपर्टी और सेवाएं देखें।")}
                    </Text>
                  )}
                </View>
                {heroIllustration}
              </View>
            )}
          </View>
          {headerContent}
        </>}
      </View>
    </View>
  );
  return (
    <KeyboardAvoidingView
      style={s.root}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      {focused && <StatusBar style="light" />}
      {fixedHeader}
      <View style={s.scrollViewport}>
        {backgroundArtwork}
        {listBody ? <>
          {hero}
          <View style={{ flex: 1, paddingBottom: dockVisible ? dockBottom + dockHeight + 12 : 0 }}>{children}</View>
        </> : <ScrollView
          ref={transcriptRef ?? scroll}
          {...transcriptEvents}
          onTouchStart={() => { if (path === "/home") setHomeIntroExpanded(false); }}
          onScroll={(event) => {
            transcriptEvents?.onScroll?.(event);
            if (path === "/home" && event.nativeEvent.contentOffset.y > 0) setHomeIntroExpanded(false);
          }}
          scrollEventThrottle={transcriptEvents ? 16 : undefined}
          scrollEnabled={scrollEnabled}
          refreshControl={refreshControl}
          style={{ flex: 1 }}
          contentContainerStyle={[s.scroll, !dockVisible && { paddingBottom: 12 }, scrollFooter && s.scrollWithArtwork,
          !scrollEnabled && scrollFooter && s.fitArtworkToViewport,
          !scrollEnabled && scrollFooter && dockVisible && !dockArtwork && { paddingBottom: dockBottom + dockHeight + 16 },
          dockVisible && dockArtwork && { paddingBottom: dockBottom + dockHeight + 54 }]}
          keyboardShouldPersistTaps={belowHeaderOverlay ? "always" : "handled"}
        >
          {hero}
          <View style={s.bodyOverlayHost}>
            <View style={[s.content, profileHeader && s.profileContent]}>
              {children}
            </View>
            {belowHeaderOverlay ? (
              <View pointerEvents="box-none" style={s.belowHeaderOverlay}>
                {belowHeaderOverlay}
              </View>
            ) : null}
          </View>
          {scrollFooter?.(dockVisible ? dockClearance : 0)}
        </ScrollView>}
      </View>
      {footer && <View style={[s.footer, footerStyle, { paddingBottom: Math.max(insets.bottom, 12) }]}>{footer}</View>}
      {dockVisible && dockArtwork && <View pointerEvents="none" style={s.dockArtwork}>
        <AccountArtworkFooter wavesOnly bottomExtension={dockClearance} hideWhileTyping={false} />
      </View>}
      {dockVisible && <View
        style={[s.dockWrapper, { bottom: dockBottom, pointerEvents: "box-none" }]}
      >
        <View style={s.nav}>
          {[
            ["/home", "home", tx("Home", "होम")],
            ["/search", "search", tx("Search", "खोजें")],
            ["/post", "add", tx("Post", "जोड़ें")],
            contextualTab,
            ["/profile", "person-outline", tx("Profile", "प्रोफ़ाइल")],
          ].map(([url, icon, text]) => {
            const isActive = path === url;
            const isPost = url === "/post";
            return (
              <Pressable
                key={url}
                accessibilityRole="button"
                accessibilityLabel={text}
                onPress={() => {
                  if (isActive) return;
                  if (url === "/post") {
                    router.push("/post");
                    return;
                  }
                  if (routeGroup === "(tabs)" || Platform.OS === "web") {
                    router.navigate(url as any);
                    return;
                  }
                  router.dismissTo(url as any);
                }}
                accessibilityState={{ selected: isActive }}
                style={s.navItem}
              >
                {isPost ? (
                  <View style={s.postCircle}>
                    <Icon name="add" color={C.ink} size={24} />
                  </View>
                ) : (
                  <View style={s.navGlyph}>
                    {isActive && (
                      <Svg width={48} height={32} viewBox="0 0 48 32" style={StyleSheet.absoluteFill} pointerEvents="none">
                        <Rect width={48} height={32} rx={16} fill={C.sun} />
                      </Svg>
                    )}
                    <Icon name={icon} color={isActive ? C.ink : "#C7A532"} size={20} />
                  </View>
                )}
                <Text
                  style={[
                    s.navText,
                    isActive && { color: C.sun },
                  ]}
                >
                  {text}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>}
    </KeyboardAvoidingView>
  );
}
function Protected({ children, kyc = false, guest }: {
  children: React.ReactNode;
  kyc?: boolean;
  guest?: { title: string; text: string; icon: keyof typeof MaterialIcons.glyphMap };
}) {
  const { tx } = useL();
  const user = useAuthStore((x) => x.user),
    gate = useGate();
  if (!user || (kyc && !approved(user)))
    return (
      <Empty
        icon={!user ? guest?.icon : undefined}
        title={
          !user
            ? guest?.title ?? tx("Your next step starts here", "आगे बढ़ने के लिए साइन इन करें")
            : tx("Complete identity verification", "पहचान (KYC) पूरी करें")
        }
        text={
          !user
            ? guest?.text ?? tx("Browse freely. Sign in to save properties and manage your account.", "आराम से प्रॉपर्टी देखें। पसंद सेव करने और खाता संभालने के लिए साइन इन करें।")
            : tx("Approved KYC is required to sell, make an offer or contact assigned staff.", "प्रॉपर्टी बेचने, ऑफ़र देने या टीम से बात करने के लिए KYC मंज़ूरी ज़रूरी है।")
        }
        action={
          <Button
            title={!user ? tx("Sign in / Register", "साइन इन / नया खाता") : tx("Continue to KYC", "KYC पूरा करें")}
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
  onSaved,
  initiallySaved = false,
  distanceLabel,
}: any) {
  const { language, tx } = useL();
  const router = useRouter(),
    gate = useGate(),
    action = useAction(),
    [saved, setSaved] = useState(initiallySaved);
  return (
    <View style={[s.card, compact && { flexDirection: "row" }]}>
      <Pressable
        style={[s.cardMedia, compact ? s.compactCardMedia : s.photo]}
        onPress={() => router.push(`/property/${p._id}` as any)}
      >
        <PropertyImage
          source={resolvePropertyPhotoSource(p)}
          fallbackSource={getFallbackPropertyPhotoSource(p)}
          isPublic={(!p.status || p.status === "verified") && !p.reservedDealId}
          thumbnailWidth={compact ? 320 : 600}
          style={s.cardMediaImage}
          resizeMode="cover"
        />
        {(p.status === "verified" || p.badges?.fullyVerified === true) && (
          <View style={s.imageTags}>
            {p.listingSource === "malikse" ? (
              <Tag accessibilityLabel={tx("Posted by MalikSe", "MalikSe द्वारा प्रकाशित")} style={{ backgroundColor: "#14263E" }}>
                <Text style={{ color: "#FCC61C", fontSize: 10.5, fontWeight: "800" }}>MalikSe</Text>
              </Tag>
            ) : p.listingSource === "agent" ? (
              <Tag
                accessibilityLabel={tx("Posted by Agent", "एजेंट द्वारा प्रकाशित")}
                style={{ backgroundColor: "#E6F0FD" }}
              >
                <Text style={{ color: "#1F5FBF", fontSize: 10.5, fontWeight: "800" }}>
                  {tx("Posted by Agent", "एजेंट लिस्टिंग")}
                </Text>
              </Tag>
            ) : (
              <Tag green accessibilityLabel={tx("Reviewed by MalikSe", "MalikSe ने समीक्षा की")} style={s.verifiedTickBadge}>✓</Tag>
            )}
          </View>
        )}
      </Pressable>
      <View style={[s.cardBody, compact && s.compactCardBody]}>
        <View style={s.between}>
          <Text style={s.price}>{money(p.price, language)}</Text>
          <Pressable
            accessibilityLabel={
              saved ? tx("Remove from wishlist", "पसंदीदा से हटाएं") : tx("Save property", "पसंदीदा में सेव करें")
            }
            disabled={action.busy}
            style={[s.heartBtn, saved && { backgroundColor: C.sun }]}
            onPress={() => {
              if (gate())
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
            }}
          >
            <Icon name={saved ? "favorite" : "favorite-border"} color={C.ink} size={18} />
          </Pressable>
        </View>
        <Pressable onPress={() => router.push(`/property/${p._id}` as any)}>
          <Text style={s.cardTitle} numberOfLines={1}>{label(p, language)}</Text>
        </Pressable>
        <Text style={s.muted} numberOfLines={1}>
          ⌖ {p.location?.district}, {p.location?.state}{distanceLabel ? ` · ${distanceLabel}` : ""}
        </Text>
        <View style={s.row}>
          <Tag>{localizePropertyType(p.type, language)}</Tag>
          <Text style={s.small}>{p.sellableArea || p.totalArea} {tx("sq ft", "वर्गफ़ीट")}</Text>
        </View>
        <ErrorBox text={action.error} />
      </View>
    </View>
  );
}
export function HomeScreen() {
  const { language, tx } = useL();
  const user = useAuthStore((x) => x.user),
    router = useRouter(),
    [query, setQuery] = useState(""),
    [submittedQuery, setSubmittedQuery] = useState(""),
    [type, setType] = useState(""),
    [storedPrefs, setStoredPrefs] = useState<{ scope: string; value: any }>();
  const scope = user?.id || "guest";
  const prefs = storedPrefs?.scope === scope ? storedPrefs.value : {};
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(`marketplace_preferences_${scope}`)
      .then(v => v ? JSON.parse(v) || {} : {})
      .catch(() => ({}))
      .then(value => { if (active) setStoredPrefs({ scope, value }); });
    return () => { active = false; };
  }, [scope]);
  const ownerFeed = useData("/recommendations?mode=new&listingSource=owner", [], "public"),
    agentFeed = useData("/recommendations?mode=new&listingSource=agent", [], "public"),
    malikseFeed = useData("/recommendations?mode=new&listingSource=malikse", [], "public"),
    trending = useData("/recommendations?mode=trending", [], "public"),
    personal = useData(
      storedPrefs?.scope === scope ? `/recommendations?mode=personalized&district=${encodeURIComponent(prefs.district || "")}&type=${type || prefs.type || ""}&maxPrice=${prefs.maxPrice || ""}` : null,
      [user?.id],
      scope,
    ),
    { width } = useWindowDimensions();
  const homeSearch = useData(submittedQuery
    ? `/properties/search?limit=20&location=${encodeURIComponent(submittedQuery)}${type ? "&type=" + encodeURIComponent(type) : ""}`
    : null);
  const submitHomeSearch = (value: string) => {
    const search = value.trim();
    Keyboard.dismiss();
    setQuery(search);
    if (search && search === submittedQuery) void homeSearch.refresh();
    else setSubmittedQuery(search);
  };
  const [refreshingHome, setRefreshingHome] = useState(false);
  const homeRefreshPending = useRef(false);
  const refreshHome = async () => {
    if (homeRefreshPending.current) return;
    homeRefreshPending.current = true;
    setRefreshingHome(true);
    try {
      if (submittedQuery) await homeSearch.refresh();
      else await Promise.all([personal.refresh(true), ownerFeed.refresh(true), agentFeed.refresh(true), malikseFeed.refresh(true), trending.refresh(true)]);
    } finally {
      homeRefreshPending.current = false;
      setRefreshingHome(false);
    }
  };
  const closeHomeSearch = useCallback(() => {
    Keyboard.dismiss();
    setQuery("");
    setSubmittedQuery("");
    void Promise.all([personal.refresh(true), ownerFeed.refresh(true), agentFeed.refresh(true), malikseFeed.refresh(true), trending.refresh(true)]);
  }, [personal.refresh, ownerFeed.refresh, agentFeed.refresh, malikseFeed.refresh, trending.refresh]);
  useFocusEffect(useCallback(() => {
    if (Platform.OS !== "android" || !submittedQuery) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      closeHomeSearch();
      return true;
    });
    return () => subscription.remove();
  }, [submittedQuery, closeHomeSearch]));
  const homeBusy = [personal, ownerFeed, agentFeed, malikseFeed, trending].some(feed => feed.error === homeFeedBusyMessage);
  return (
    <MarketplaceShell
      title={tx("Find your home", "अपना घर खोजें")}
      refreshControl={Platform.OS !== "web" ? (
        <RefreshControl refreshing={refreshingHome} onRefresh={() => void refreshHome()}
          tintColor={C.sun} colors={[C.ink]} progressBackgroundColor={C.sunSoft} />
      ) : undefined}
    >
      <View style={s.panel}>
        <View style={s.row}>
          <View style={[s.input, s.row, { flex: 1, backgroundColor: "#ffffff" }]}>
            <Icon name="search" size={19} />
            <TextInput
              accessibilityLabel={tx("Search location", "लोकेशन खोजें")}
              placeholder={tx("Search city, locality or property", "शहर, इलाका या प्रॉपर्टी खोजें")}
              placeholderTextColor="#6f82a8"
              value={query}
              onChangeText={setQuery}
              style={{ flex: 1, color: C.ink, fontSize: 13.5 }}
              returnKeyType="search"
              onSubmitEditing={({ nativeEvent }) => submitHomeSearch(nativeEvent.text)}
            />
          </View>
          <Button title={tx("Search", "खोजें")} onPress={() => submitHomeSearch(query)} />
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8 }}
        >
          {types.map(([id, textEn, textHi, icon]) => (
            <Pressable
              key={id}
              onPress={() => setType(type === id ? "" : id)}
              style={[s.typeChip, type === id && { backgroundColor: C.blue }]}
            >
              <Icon name={icon} color={type === id ? C.sun : C.blue} size={16} />
              <Text style={[s.small, { color: type === id ? C.sun : C.ink }]}>{language === "hi" ? textHi : textEn}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
      {submittedQuery ? (
        <View style={{ gap: 14 }}>
          <View style={s.between}>
            <View style={{ flex: 1 }}>
              <Text accessibilityRole="header" style={s.h2}>{tx("Search results", "खोज के नतीजे")}</Text>
              <Text style={s.small}>{submittedQuery}</Text>
            </View>
            <Button title={tx("Clear", "हटाएँ")} secondary onPress={closeHomeSearch} />
          </View>
          {homeSearch.error ? (
            <View style={{ gap: 10 }}>
              <ErrorBox text={homeSearch.error} />
              <Button title={tx("Try again", "फिर कोशिश करें")} secondary onPress={() => void homeSearch.refresh()} />
            </View>
          ) : !homeSearch.data ? (
            <ActivityIndicator color={C.blue} />
          ) : homeSearch.data.length ? (
            <>
              {homeSearch.data.map((property: any) => <PropertyCard key={property._id} property={property} compact={width < 650} />)}
              {homeSearch.nextCursor && (
                <Button title={tx("Load more", "और देखें")} secondary disabled={homeSearch.loading} onPress={() => void homeSearch.loadMore()} />
              )}
            </>
          ) : (
            <Empty title={tx("No matching properties", "कोई प्रॉपर्टी नहीं मिली")}
              text={tx("Try another locality, property name, or type.", "दूसरा इलाका, प्रॉपर्टी का नाम या प्रकार आज़माएँ।")} />
          )}
        </View>
      ) : <>
        {homeBusy && <View style={s.panel}>
          <Text accessibilityRole="alert" style={s.body}>{localizeHomeMessage(homeFeedBusyMessage, language)}</Text>
          <Button title={tx("Retry listings", "फिर से लोड करें")} secondary disabled={refreshingHome} onPress={() => void refreshHome()} />
        </View>}
        {[
          [
            "recommended",
            tx("Recommended for You", "आपके लिए खास सुझाव"),
            tx("Inspired by your searches and wishlist", "आपकी खोज और पसंदीदा प्रॉपर्टी के अनुसार"),
            personal,
            "",
          ],
          [
            "owner",
            tx("Posted by Owner", "मालिक द्वारा प्रकाशित"),
            tx("Owner listings reviewed by MalikSe staff", "MalikSe स्टाफ द्वारा जांची गई मालिक की प्रॉपर्टी"),
            ownerFeed,
            "owner",
          ],
          [
            "agent",
            tx("Posted by Agents", "एजेंट द्वारा प्रकाशित"),
            tx("Direct listings from independent agents (not verified by MalikSe)", "स्वतंत्र एजेंटों की सीधी प्रॉपर्टी (MalikSe द्वारा सत्यापित नहीं)"),
            agentFeed,
            "agent",
          ],
          [
            "malikse",
            tx("Posted by MalikSe", "MalikSe द्वारा प्रकाशित"),
            tx("Official properties listed by the MalikSe team", "MalikSe टीम की आधिकारिक प्रॉपर्टी"),
            malikseFeed,
            "malikse",
          ],
          [
            "trending",
            tx("Trending Properties", "लोकप्रिय प्रॉपर्टी"),
            tx("Popular with property seekers this week", "इस सप्ताह लोगों की पहली पसंद"),
            trending,
            "",
          ],
        ].map(([key, title, , feed, sourceParam]: any) => {
          const listings = (feed.data || []).filter((p: any) => !type || p.type === type).slice(0, 6);
          const carousel = key === "recommended" && width < 650;
          return (
            <View key={key} style={{ gap: 14 }}>
              <View style={s.between}>
                <View style={{ flex: 1 }}>
                  <Text style={s.h2}>{title}</Text>
                </View>
                <Pressable onPress={() => router.push({ pathname: "/search", params: { type, ...(sourceParam ? { listingSource: sourceParam } : {}) } })}>
                  <Text style={s.link}>{tx("View all →", "सभी देखें →")}</Text>
                </Pressable>
              </View>
              {feed.error === homeFeedBusyMessage && !listings.length ? null : (feed.loading || (feed === personal && storedPrefs?.scope !== scope)) && !listings.length ? (
                <ActivityIndicator color={C.blue} />
              ) : feed.error && !listings.length ? (
                <ErrorBox text={feed.error} />
              ) : !listings.length ? (
                <Empty
                  title={type ? tx("No listings in this category", "इस श्रेणी में अभी प्रॉपर्टी नहीं है") : tx("Properties are on their way", "प्रॉपर्टी जल्द आ रही हैं")}
                  text={type ? tx("Choose another property type to see more listings.", "और प्रॉपर्टी देखने के लिए दूसरा प्रकार चुनें।") : key === "agent" ? tx("Direct listings from independent agents will appear here.", "स्वतंत्र एजेंटों की प्रॉपर्टी यहाँ दिखेंगी।") : key === "malikse" ? tx("Official MalikSe listings will appear here.", "आधिकारिक MalikSe प्रॉपर्टी यहाँ दिखेंगी।") : tx("Verified listings will appear here as they become available.", "सत्यापित प्रॉपर्टी उपलब्ध होते ही यहाँ दिखेंगी।")}
                />
              ) : (
                <ScrollView horizontal={carousel} scrollEnabled={carousel} showsHorizontalScrollIndicator={false}
                  contentContainerStyle={carousel ? { gap: 14 } : s.grid}>
                  {listings.map((p: any) => (
                    <View
                      key={p._id}
                      style={{
                        width:
                          width > 1000 ? "31.8%" : width > 650 ? "48.5%" :
                            key === "recommended" ? Math.min(width - 64, 320) :
                              key === "trending" && width >= 360 ? "47.5%" : "100%",
                      }}
                    >
                      <PropertyCard
                        property={p}
                        compact={key === "owner" && width < 650}
                      />
                    </View>
                  ))}
                </ScrollView>
              )}
            </View>
          );
        })}
      </>}
      <View style={[s.panel, { backgroundColor: C.sunSoft }]}>
        <View style={{ flex: 1 }}>
          <Text style={s.h2}>{tx("List your property", "अपनी प्रॉपर्टी बेचें")}</Text>
        </View>
        <Button title={tx("Post property", "प्रॉपर्टी जोड़ें")} icon="add" onPress={() => router.push("/post")} />
      </View>
      <GovernmentDisclaimerCard compact includeSurveySource />
    </MarketplaceShell>
  );
}
export function SearchScreen() {
  const { language, tx } = useL();
  const params = useLocalSearchParams(),
    router = useRouter(),
    user = useAuthStore((x) => x.user),
    [query, setQuery] = useState(String(params.q || "")),
    [type, setType] = useState(String(params.type || "")),
    [sourceFilter, setSourceFilter] = useState(() => {
      const s = String(params.listingSource || "").toLowerCase();
      return ["owner", "agent", "malikse"].includes(s) ? s : "";
    }),
    [max, setMax] = useState(""),
    [filter, setFilter] = useState(false),
    [map, setMap] = useState(true),
    [selected, setSelected] = useState<any>(null),
    [submitted, setSubmitted] = useState(String(params.q || ""));
  const [nearby, setNearby] = useState<MapFocus>();
  const [regionFocus, setRegionFocus] = useState<MapFocus>();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<AddressCandidate[]>([]);
  const [suggesting, setSuggesting] = useState(false);
  const [suggestionsQuery, setSuggestionsQuery] = useState("");
  const [resolvingSearch, setResolvingSearch] = useState(false);
  const [searchNotice, setSearchNotice] = useState("");
  const locationAction = useAction();
  const [locationPermissionBlocked, setLocationPermissionBlocked] = useState(false);
  const directionsAction = useAction();
  const nearbyQuery = nearby ? `&nearLat=${nearby.lat.toFixed(3)}&nearLng=${nearby.lng.toFixed(3)}` : "";
  const feed = useData(
    `/properties/search?limit=50&location=${encodeURIComponent(nearby ? "" : submitted)}${type ? "&type=" + type : ""}${sourceFilter ? "&listingSource=" + sourceFilter : ""}${max ? "&maxPrice=" + max : ""}${nearbyQuery}`,
  );
  const select = useCallback((p: any) => setSelected(p), []);
  const searchInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [searchFocused, setSearchFocused] = useState(false);
  const [editAutoFocus, setEditAutoFocus] = useState(false);
  const blurSearchInput = useCallback(() => {
    searchInputRef.current?.blur();
    setSearchFocused(false);
    setEditAutoFocus(false);
    Keyboard.dismiss();
  }, []);
  const scrollLockRef = useRef<(locked: boolean) => void>(() => { });
  const scrollLockedRef = useRef(false);
  const registerScrollLock = useCallback((fn: (locked: boolean) => void) => {
    scrollLockRef.current = fn;
  }, []);
  const lockMapScroll = useCallback((locked: boolean) => {
    if (scrollLockedRef.current === locked) return;
    scrollLockedRef.current = locked;
    scrollLockRef.current(locked);
  }, []);
  const [mapFitVersion, setMapFitVersion] = useState(0);
  const { height } = useWindowDimensions();
  const knownPointsRef = useRef<MapPoint[]>([]);
  const knownKeysRef = useRef<Set<string>>(new Set());
  const resolveControllerRef = useRef<AbortController | null>(null);
  const lastPickedRef = useRef<{ query: string; candidate: AddressCandidate } | null>(null);
  const autoResolvedParamRef = useRef("");

  useEffect(() => {
    void fetchRegionCounts({ state: "Bihar" }).catch(() => { });
  }, []);

  useEffect(() => {
    for (const item of feed.data || []) {
      if (validMapPoint(item.location)) {
        const key = `${item.location.lat.toFixed(4)},${item.location.lng.toFixed(4)}`;
        if (!knownKeysRef.current.has(key)) {
          knownKeysRef.current.add(key);
          knownPointsRef.current.push({ lat: item.location.lat, lng: item.location.lng });
        }
      }
    }
  }, [feed.data]);

  const properties = useMemo(() => {
    const rows = feed.data || [];
    if (!nearby) return rows;
    return [...rows].sort((a: any, b: any) => {
      const da = validMapPoint(a.location) ? distanceKm(nearby, a.location) : Number.POSITIVE_INFINITY;
      const db = validMapPoint(b.location) ? distanceKm(nearby, b.location) : Number.POSITIVE_INFINITY;
      return da - db;
    });
  }, [feed.data, nearby]);

  const activeFocus = nearby ?? regionFocus;
  const visibleSelection = selected && properties.find((property: any) => property._id === selected._id);
  const hasMapSelection = Boolean(map && visibleSelection);

  const formatDistance = (property: any): string | undefined => {
    if (!nearby || !validMapPoint(property?.location)) return undefined;
    const km = distanceKm(nearby, property.location);
    if (!Number.isFinite(km)) return undefined;
    return km < 1
      ? tx(`${Math.round(km * 1000)} m away`, `${Math.round(km * 1000)} मी. दूर`)
      : tx(`${km.toFixed(1)} km away`, `${km.toFixed(1)} किमी दूर`);
  };

  useEffect(() => {
    const clean = query.trim();
    if (!dropdownOpen || clean.length < 2) return;
    if (lastPickedRef.current?.query === clean) return;
    const controller = new AbortController();
    let active = true;
    const timer = setTimeout(() => {
      setSuggesting(true);
      void fetchAddressAvailability(clean, {
        type: (type || undefined) as any,
        signal: controller.signal,
        propertyPoints: knownPointsRef.current,
      })
        .then(items => {
          if (!active) return;
          setSuggestions(items);
          setSuggestionsQuery(clean);
        })
        .catch(() => {
          if (active) setSuggestions([]);
        })
        .finally(() => {
          if (active) setSuggesting(false);
        });
    }, 110);
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, type, dropdownOpen]);

  useEffect(() => {
    const routeQ = String(params.q || "").trim();
    if (!routeQ || autoResolvedParamRef.current === routeQ) return;
    autoResolvedParamRef.current = routeQ;
    const controller = new AbortController();
    void resolveSearchAddress(routeQ, {
      signal: controller.signal,
      propertyPoints: knownPointsRef.current,
    }).then(resolution => {
      if (controller.signal.aborted) return;
      if (resolution.kind === "region") {
        setNearby(undefined);
        setRegionFocus(resolution.focus);
        setSubmitted(resolution.query);
      } else if (resolution.kind === "nearby") {
        setRegionFocus(undefined);
        setNearby(resolution.focus);
        setSubmitted("");
      }
    }).catch(() => { });
    return () => controller.abort();
  }, [params.q]);

  useEffect(() => {
    const s = String(params.listingSource || "").toLowerCase();
    if (params.listingSource !== undefined) {
      setSourceFilter(["owner", "agent", "malikse"].includes(s) ? s : "");
    }
  }, [params.listingSource]);

  useFocusEffect(useCallback(() => () => {
    resolveControllerRef.current?.abort();
  }, []));

  useEffect(() => {
    if (Platform.OS === "web") return;
    const hideSub = Keyboard.addListener("keyboardDidHide", () => {
      searchInputRef.current?.blur();
      setSearchFocused(false);
      setEditAutoFocus(false);
      setDropdownOpen(false);
    });
    return () => hideSub.remove();
  }, []);

  useFocusEffect(useCallback(() => {
    if (Platform.OS !== "android") return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (dropdownOpen) {
        setDropdownOpen(false);
      } else if (hasMapSelection) {
        setSelected(null);
      } else if (filter) {
        setFilter(false);
      } else if (nearby || regionFocus) {
        setNearby(undefined);
        setRegionFocus(undefined);
        setSelected(null);
      } else if (!map) {
        setMap(true);
      }
      lockMapScroll(false);
      // Search is a primary tab. Home is available from the bottom navigation.
      return true;
    });
    return () => subscription.remove();
  }, [dropdownOpen, filter, hasMapSelection, lockMapScroll, map, nearby, regionFocus]));
  useFocusEffect(useCallback(() => () => setSelected(null), []));

  const destination = visibleSelection?.location;
  const directionsUrl = validMapPoint(destination)
    ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${destination.lat},${destination.lng}`)}&dir_action=navigate`
    : null;
  const recordedSearch = useRef("");
  useEffect(() => {
    const activityKey = JSON.stringify([user?.id, submitted, nearby?.lat, nearby?.lng]);
    if (!user?.id || (!submitted && !nearby) || !feed.data?.length || recordedSearch.current === activityKey) return;
    recordedSearch.current = activityKey;
    for (const property of feed.data.slice(0, 5))
      void api.post(`/recommendations/${property._id}/activity`, { kind: "search" }).catch(() => { });
  }, [feed.data, nearby, submitted, user?.id]);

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
    setMap(true);
    if (candidate.kind === "district" || candidate.kind === "state") {
      const distName = candidate.district || candidate.mainText;
      setNearby(undefined);
      setRegionFocus({ lat: candidate.lat, lng: candidate.lng, zoom: candidate.zoom || 11.5, label: candidate.mainText });
      setSubmitted(distName);
      saveSearchPreference(distName);
    } else {
      setRegionFocus(undefined);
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
    blurSearchInput();
    setDropdownOpen(false);
    setSearchNotice("");
    setQuery(candidate.fullLabel);
    setResolvingSearch(true);
    resolveControllerRef.current?.abort();
    const controller = new AbortController();
    resolveControllerRef.current = controller;
    try {
      const resolved = await ensureCandidateCoordinates(candidate, controller.signal);
      if (controller.signal.aborted) return;
      if (validMapPoint(resolved) && (Math.abs(resolved.lat) > 0.01 || Math.abs(resolved.lng) > 0.01)) {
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

  const clearSearchInput = () => {
    resolveControllerRef.current?.abort();
    lastPickedRef.current = null;
    blurSearchInput();
    setQuery("");
    setSuggestions([]);
    setSuggestionsQuery("");
    setDropdownOpen(false);
    setSuggesting(false);
    setResolvingSearch(false);
    setSearchNotice("");
    setNearby(undefined);
    setRegionFocus(undefined);
    setSelected(null);
    setSubmitted("");
  };

  const onChangeQuery = (nextText: string) => {
    setQuery(nextText);
    setSearchNotice("");
    lastPickedRef.current = null;
    if (nextText.trim().length >= 2) {
      setDropdownOpen(true);
      setSuggesting(true);
    } else {
      setDropdownOpen(false);
      setSuggesting(false);
      setSuggestions([]);
      setSuggestionsQuery("");
    }
  };

  const triggerNearMe = () => {
    setDropdownOpen(false);
    Keyboard.dismiss();
    void locationAction.run(async () => {
      setLocationPermissionBlocked(false);
      let point: MapPoint;
      try {
        point = await currentMapLocation({ allowRecent: true });
      } catch (error) {
        setLocationPermissionBlocked(error instanceof LocationPermissionBlocked);
        throw error;
      }
      setSelected(null);
      setRegionFocus(undefined);
      setNearby({ ...point, zoom: 11, label: tx("Near you", "आपके पास") });
      setMap(true);
    });
  };

  const search = async () => {
    blurSearchInput();
    setDropdownOpen(false);
    setSearchNotice("");
    const clean = query.trim();
    if (!clean) {
      const alreadyReset = !nearby && !regionFocus && submitted === "";
      setNearby(undefined);
      setRegionFocus(undefined);
      setSelected(null);
      setSubmitted("");
      if (alreadyReset) void feed.refresh();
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

    resolveControllerRef.current?.abort();
    const controller = new AbortController();
    resolveControllerRef.current = controller;
    setResolvingSearch(true);
    try {
      const resolution = await resolveSearchAddress(clean, {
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
        if (submitted === resolution.query) void feed.refresh();
        else setSubmitted(resolution.query);
        saveSearchPreference(resolution.query);
      } else if (resolution.kind === "region") {
        const sameFocus =
          regionFocus &&
          Math.abs(regionFocus.lat - resolution.focus.lat) < 0.0005 &&
          Math.abs(regionFocus.lng - resolution.focus.lng) < 0.0005 &&
          submitted === resolution.query;
        setSelected(null);
        setNearby(undefined);
        setRegionFocus(resolution.focus);
        setMap(true);
        setSubmitted(resolution.query);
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
        setNearby(resolution.focus);
        setMap(true);
        setSubmitted("");
        lastPickedRef.current = { query: clean, candidate: resolution.candidate };
        saveSearchPreference(resolution.candidate.fullLabel);
        if (sameNearby) void feed.refresh();
      } else {
        setNearby(undefined);
        setRegionFocus(undefined);
        setSelected(null);
        setSearchNotice(
          tx(
            `Could not pinpoint "${clean}" on the map: searching matching listing text instead.`,
            `"${clean}" नक्शे पर नहीं मिला: लिस्टिंग के नाम से खोज रहे हैं।`
          )
        );
        if (submitted === clean) void feed.refresh();
        else setSubmitted(clean);
        saveSearchPreference(clean);
      }
    } finally {
      if (!controller.signal.aborted) setResolvingSearch(false);
    }
  };

  return (
    <MarketplaceShell
      title={tx("Search", "खोजें")}
      onRegisterScrollLock={registerScrollLock}
      headerContent={
        <View style={s.searchControls}>
          <View style={s.searchInputRow}>
            {!searchFocused && query.trim().length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={query}
                onPress={() => {
                  setEditAutoFocus(true);
                  setSearchFocused(true);
                  if (query.trim().length >= 2) setDropdownOpen(true);
                }}
                style={s.searchDisplayButton}
              >
                <Text numberOfLines={1} ellipsizeMode="tail" style={s.searchDisplayText}>
                  {query}
                </Text>
              </Pressable>
            ) : (
              <TextInput
                ref={searchInputRef}
                autoFocus={editAutoFocus}
                accessibilityLabel={tx("Search", "खोजें")}
                value={query}
                onChangeText={onChangeQuery}
                onFocus={() => {
                  setSearchFocused(true);
                  if (query.trim().length >= 2) setDropdownOpen(true);
                }}
                onBlur={() => {
                  setSearchFocused(false);
                  setEditAutoFocus(false);
                }}
                placeholder={tx("Address, landmark, area or pincode", "पता, पहचान, इलाका या पिनकोड")}
                placeholderTextColor="#6f82a8"
                onSubmitEditing={() => {
                  blurSearchInput();
                  void search();
                }}
                returnKeyType="search"
                autoCorrect={false}
                style={s.searchInputText}
              />
            )}
            {query.length > 0 && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tx("Clear search text", "खोज साफ़ करें")}
                onPress={clearSearchInput}
                style={s.searchClear}
              >
                <Icon name="close" size={17} color={C.muted} />
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tx("Search", "खोजें")}
              disabled={resolvingSearch}
              onPress={() => void search()}
              style={s.searchSubmit}
            >
              {resolvingSearch ? <ActivityIndicator size="small" color={C.ink} /> : <Icon name="search" size={21} color={C.ink} />}
            </Pressable>
          </View>
          <Button
            title={tx("Filters", "फ़िल्टर")}
            secondary
            icon="tune"
            onPress={() => {
              blurSearchInput();
              setDropdownOpen(false);
              setFilter(!filter);
            }}
          />
        </View>
      }
      belowHeaderOverlay={
        <SearchAddressDropdown
          visible={dropdownOpen}
          query={query}
          loading={suggesting}
          suggestions={suggestions}
          onSelect={candidate => void onSelectSuggestion(candidate)}
        />
      }
    >
      {filter && (
        <View style={[s.panel, s.searchFilterPanel]}>
          <View style={s.searchFilterHeader}>
            <View style={s.searchFilterIcon}><Icon name="tune" color={C.ink} size={20} /></View>
            <Text accessibilityRole="header" style={s.searchFilterTitle}>{tx("Filters", "फ़िल्टर")}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={tx("Close filters", "फ़िल्टर बंद करें")} onPress={() => setFilter(false)} style={s.searchFilterClose}>
              <Icon name="close" color={C.ink} size={20} />
            </Pressable>
          </View>
          <Field
            title={tx("Maximum price (₹)", "अधिकतम कीमत (₹)")}
            value={max}
            onChangeText={setMax}
            numeric
          />
          <Text style={s.fieldLabel}>{tx("Property type", "प्रॉपर्टी का प्रकार")}</Text>
          <View style={s.wrap}>
            {types.map(([id, textEn, textHi]) => (
              <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: type === id }}
                onPress={() => setType(id)} style={[s.searchFilterChip, type === id && s.searchFilterChipSelected]}>
                <Text style={[s.searchMapLoadingText, type === id && s.searchFilterChipTextSelected]}>{language === "hi" ? textHi : textEn}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={s.fieldLabel}>{tx("Listing source", "किसने प्रकाशित किया")}</Text>
          <View style={s.wrap}>
            {([
              ["", tx("All", "सभी")],
              ["owner", tx("Owner", "मालिक")],
              ["agent", tx("Agents", "एजेंट")],
              ["malikse", tx("MalikSe", "MalikSe")],
            ] as const).map(([id, chipLabel]) => (
              <Pressable key={id || "all"} accessibilityRole="button" accessibilityState={{ selected: sourceFilter === id }}
                onPress={() => setSourceFilter(sourceFilter === id ? "" : id)} style={[s.searchFilterChip, sourceFilter === id && s.searchFilterChipSelected]}>
                <Text style={[s.searchMapLoadingText, sourceFilter === id && s.searchFilterChipTextSelected]}>{chipLabel}</Text>
              </Pressable>
            ))}
          </View>
          <Button
            secondary
            title={tx("Reset filters", "फ़िल्टर साफ़ करें")}
            onPress={() => {
              setType("");
              setSourceFilter("");
              setMax("");
            }}
          />
        </View>
      )}
      <View style={s.searchResultsControls}>
        <Button
          secondary
          title={map ? tx("List view", "सूची देखें") : tx("Map view", "नक्शा देखें")}
          icon={map ? "view-list" : "map"}
          onPress={() => { lockMapScroll(false); setSelected(null); setMap(!map); }}
        />
        <Button title={tx("Show all on map", "सभी नक्शे पर दिखाएं")} icon="map" disabled={feed.loading || !properties.length}
          onPress={() => {
            lockMapScroll(false);
            setSelected(null);
            setRegionFocus(undefined);
            setMap(true);
            if (!feed.nextCursor) setMapFitVersion(version => version + 1);
            void feed.loadAll();
          }} />
      </View>
      {!!searchNotice && (
        <Text style={[s.small, s.searchNoticeText]}>{searchNotice}</Text>
      )}
      <ErrorBox text={feed.error} />
      {!!feed.error && <Button title={tx("Retry search", "फिर खोजें")} secondary disabled={feed.loading} onPress={() => void feed.refresh()} />}
      <ErrorBox text={locationAction.error} />
      {locationPermissionBlocked && locationAction.error && <Button title={tx("Open app settings", "ऐप सेटिंग खोलें")} icon="settings" secondary
        onPress={() => void locationAction.run(() => Linking.openSettings())} />}
      {feed.loading && !map && <ActivityIndicator color={C.blue} />}
      {map && (
        <View style={[s.map, { height: Math.min(420, Math.max(260, height * 0.44)), zIndex: 0 }]}
          onTouchStartCapture={event => { if (Platform.OS !== "web" && event.nativeEvent.touches.length >= 2) lockMapScroll(true); }}
          onTouchMoveCapture={event => { if (Platform.OS !== "web" && event.nativeEvent.touches.length >= 2) lockMapScroll(true); }}
          onTouchEndCapture={event => { if (Platform.OS !== "web" && event.nativeEvent.touches.length === 0) lockMapScroll(false); }}
          onTouchCancel={() => lockMapScroll(false)}>
          <VerifiedPropertyMap key={mapFitVersion} properties={properties} onSelect={select}
            focus={activeFocus} selectedId={visibleSelection ? visibleSelection.id || visibleSelection._id : null} zoomControls twoFingerPan onGestureChange={lockMapScroll} />
          <Pressable accessibilityRole="button" accessibilityLabel={tx("Find properties near my location", "मेरी लोकेशन के पास प्रॉपर्टी खोजें")}
            accessibilityState={{ disabled: locationAction.busy, busy: locationAction.busy }}
            disabled={locationAction.busy} style={s.searchMapLocation}
            onPress={triggerNearMe}>
            {locationAction.busy ? <ActivityIndicator color={C.ink} /> : <Icon name="my-location" color={C.ink} />}
          </Pressable>
          {(locationAction.busy || resolvingSearch || feed.loading) && (
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, s.searchMapLoading]} accessibilityLiveRegion="polite">
              <View style={s.searchMapLoadingPill}>
                <ActivityIndicator color={C.ink} />
                <Text style={s.searchMapLoadingText}>
                  {locationAction.busy
                    ? tx("Finding your location…", "लोकेशन ढूँढ रहे हैं…")
                    : resolvingSearch
                      ? tx("Locating address on map…", "नक्शे पर पता खोज रहे हैं…")
                      : tx("Loading properties…", "प्रॉपर्टी लोड हो रही हैं…")}
                </Text>
              </View>
            </View>
          )}
        </View>
      )}
      {visibleSelection && map && (
        <View style={s.panel}>
          <PropertyCard key={visibleSelection._id} property={visibleSelection} compact distanceLabel={formatDistance(visibleSelection)} />
          {directionsUrl && <Button title={tx("Google Maps directions", "Google Maps से रास्ता")} icon="directions" disabled={directionsAction.busy}
            onPress={() => void directionsAction.run(async () => {
              await Linking.openURL(directionsUrl);
              setSelected(null);
            })} />}
          <ErrorBox text={directionsAction.error} />
          <Button
            secondary
            title={tx("View full property details", "पूरी जानकारी देखें")}
            onPress={() => router.push(`/property/${visibleSelection._id}` as any)}
          />
        </View>
      )}
      {(!map || !visibleSelection) && (
        <View style={s.grid}>
          {properties.map((p: any) => (
            <View style={{ minWidth: 270, flex: 1, maxWidth: 520 }} key={p._id}>
              <PropertyCard property={p} distanceLabel={formatDistance(p)} />
            </View>
          ))}
        </View>
      )}
      {Boolean(feed.nextCursor) && (
        <Button
          title={tx("Load more", "और देखें")}
          secondary
          disabled={feed.loading}
          onPress={feed.loadMore}
        />
      )}
      {feed.data?.length === 0 && (
        <Empty
          title={tx("No matches yet", "कोई प्रॉपर्टी नहीं मिली")}
          text={
            nearby?.label
              ? tx(
                `No verified properties within 25 km of ${nearby.label} match your current filters.`,
                `${nearby.label} के 25 किमी के भीतर अभी ऐसी कोई सत्यापित प्रॉपर्टी नहीं है।`
              )
              : tx("Try a different location or budget.", "कोई दूसरा इलाका या बजट आज़माएं।")
          }
          action={
            nearby || regionFocus || submitted ? (
              <Button title={tx("Show all properties", "सभी प्रॉपर्टी देखें")} secondary onPress={clearSearchInput} />
            ) : undefined
          }
        />
      )}
    </MarketplaceShell>
  );
}
export function WishlistScreen() {
  const { tx } = useL();
  const router = useRouter();
  const goToChats = useCallback(() => router.navigate("/messages"), [router]);
  useFocusEffect(useCallback(() => {
    if (Platform.OS !== "android") return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      goToChats();
      return true;
    });
    return () => subscription.remove();
  }, [goToChats]));
  const user = useAuthStore((x) => x.user),
    feed = useData(user ? "/users/wishlist" : null, [user?.id]),
    [sort, setSort] = useState(false);
  const rows = [...(feed.data || [])];
  const showArtwork = !user || (!feed.loading && !feed.error && feed.data?.length === 0);
  const savedCount = `${rows.length}${feed.nextCursor ? "+" : ""}`;
  if (sort) rows.sort((a, b) => a.price - b.price);
  return (
    <MarketplaceShell
      title={tx("Wishlist", "पसंदीदा")}
      dockArtwork
      scrollEnabled={rows.length > 0}
      scrollFooter={showArtwork ? () => (
        <View style={s.wishlistArtwork} pointerEvents="none">
          <View style={s.wishlistWatermarkFrame}>
            <Image source={require("../assets/images/wishlist_watermark.png")}
              style={s.watermarkImage} resizeMode="contain"
              accessible={Boolean(user)} accessibilityLabel={user ? tx("Your wishlist is empty", "आपकी पसंदीदा सूची खाली है") : undefined} />
          </View>
        </View>
      ) : undefined}
      headerAction={false}
      headerContent={user ? (
        <View style={s.wishlistToolbar}>
          <View style={s.wishlistSummary}>
            <Icon name="favorite" size={16} color={C.sun} />
            <Text style={s.wishlistSummaryText}>
              {user && feed.data
                ? tx(`${savedCount} saved ${rows.length === 1 && !feed.nextCursor ? "property" : "properties"}`, `${savedCount} सेव की गई प्रॉपर्टी`)
                : tx("Tap the heart on a listing to save it.", "प्रॉपर्टी सेव करने के लिए दिल वाले निशान पर टैप करें।")}
            </Text>
          </View>
          {rows.length > 1 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={sort ? tx("Show newest saved first", "नई सेव प्रॉपर्टी पहले दिखाएं") : tx("Sort by lowest price", "सबसे कम कीमत के अनुसार क्रम से रखें")}
              onPress={() => setSort(current => !current)}
              style={({ pressed }) => [s.wishlistSort, pressed && { opacity: 0.8 }]}
            >
              <Icon name="sort" size={17} />
              <Text style={s.wishlistSortText}>{sort ? tx("Newest saved", "नई पहले") : tx("Sort by price", "कीमत अनुसार")}</Text>
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.navigate("/(tabs)/search")}
              style={({ pressed }) => [s.wishlistSort, s.wishlistBrowse, pressed && { opacity: 0.8 }]}
            >
              <Icon name="search" size={17} />
              <Text style={s.wishlistSortText}>{tx("Browse", "प्रॉपर्टी देखें")}</Text>
            </Pressable>
          )}
        </View>
      ) : (
        <View style={s.wishlistGuestToolbar}>
          <Pressable accessibilityRole="button" onPress={() => router.navigate("/(tabs)/search")}
            style={({ pressed }) => [s.wishlistHeaderBrowse, pressed && { opacity: 0.8 }]}>
            <Icon name="search" size={18} />
            <Text style={s.wishlistSortText}>{tx("Browse", "प्रॉपर्टी देखें")}</Text>
            <Icon name="arrow-forward" size={16} />
          </Pressable>
          <View style={s.wishlistSaveTip}>
            <Icon name="favorite-border" color={C.sun} size={17} />
            <Text style={s.wishlistSaveTipText}>{tx("Tap a heart to save a listing.", "लिस्टिंग सेव करने के लिए दिल पर टैप करें।")}</Text>
          </View>
        </View>
      )}
      back
      onBack={goToChats}
    >
      <Protected guest={{
        title: tx("Keep your favourites together", "अपनी पसंदीदा प्रॉपर्टी एक साथ रखें"),
        text: tx("Sign in, then tap the heart on any listing to add it to your Wishlist.", "साइन इन करें और किसी भी प्रॉपर्टी को सेव करने के लिए दिल के निशान पर टैप करें।"),
        icon: "favorite-border",
      }}>
        <ErrorBox text={feed.error} />
        {feed.loading && <ActivityIndicator />}
        {rows.map((p) => (
          <PropertyCard
            key={p._id}
            property={p}
            compact
            initiallySaved
            onSaved={feed.refresh}
          />
        ))}
        {Boolean(feed.nextCursor) && (
          <Button
            title={tx("Load more", "और देखें")}
            secondary
            disabled={feed.loading}
            onPress={feed.loadMore}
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
    [editing, setEditing] = useState(false),
    [name, setName] = useState(user?.name || ""),
    [email, setEmail] = useState(user?.email || "");
  const { language, setLanguage, tx } = useL();
  const [openPreference, setOpenPreference] = useState<"language" | "notifications" | null>(null);
  const notificationSettingsAvailable = Platform.OS !== "web" && !isRunningInExpoGo();
  const isListerRole = Boolean(user && ["user", "agent", "malikse"].includes(user.role));
  const listings = useData(isListerRole ? "/properties/mine" : null, [user?.id, user?.role]);
  const wishlist = useData(user ? "/users/wishlist" : null, [user?.id]);
  const visits = useData(user ? "/visits" : null, [user?.id]);
  const kyc = useData(user ? "/users/kyc" : null, [user?.id]);
  const initials = user?.name?.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase();
  const listingCount = listings.data ? `${listings.data.length}${listings.nextCursor ? "+" : ""}` : null;
  const savedCount = wishlist.data ? `${wishlist.data.length}${wishlist.nextCursor ? "+" : ""}` : null;
  const visitsCount = visits.data ? `${visits.data.length}${visits.nextCursor ? "+" : ""}` : null;
  const listingSummary = listings.data && !listings.nextCursor
    ? tx(
      `${listings.data.filter((property: any) => property.status === "verified").length} active · ${listings.data.filter((property: any) => ["queued", "pending", "advisor_verified"].includes(property.status)).length} under review`,
      `${listings.data.filter((property: any) => property.status === "verified").length} लाइव · ${listings.data.filter((property: any) => ["queued", "pending", "advisor_verified"].includes(property.status)).length} जांच में`
    )
    : tx("Manage properties and track reviews", "प्रॉपर्टी और उनकी जांच स्थिति देखें");
  const isKycVerified = Boolean(approved(user) || kyc.data?.isVerifiedIdentity);
  const kycLabel = isKycVerified ? tx("Verified", "सत्यापित") :
    kyc.data?.kycStatus === "pending" ? tx("In review", "जांच जारी") :
      kyc.data?.kycStatus === "correction_required" ? tx("Action needed", "सुधार ज़रूरी") :
        kyc.data?.kycStatus === "rejected" ? tx("Rejected", "अस्वीकृत") :
          kyc.data ? tx("Not submitted", "जमा नहीं हुआ") : null;

  const openEditor = () => {
    if (editing) {
      setEditing(false);
      return;
    }
    setName(user?.name || "");
    setEmail(user?.email || "");
    setEditing(true);
  };
  const profileHeader = user ? (
    <>
      <View style={s.between}>
        <View style={s.profileHeaderCopy}>
          <Text accessibilityRole="header" style={[s.heroTitle, accountHeaderStyle.heading]}>{tx("Profile", "प्रोफ़ाइल")}</Text>
        </View>
        <View style={s.row}>
          <Pressable accessibilityRole="button" accessibilityLabel={tx("Edit profile", "प्रोफ़ाइल संपादित करें")}
            accessibilityState={{ expanded: editing }} onPress={openEditor} style={s.profileEdit}>
            <Icon name="edit" color={C.sun} />
          </Pressable>
          <NotificationBell />
        </View>
      </View>
      <View style={[s.profileIdentity, accountHeaderStyle.divider]}>
        <View style={s.profilePortrait}>
          {initials ? <Text style={s.profileInitials}>{initials}</Text> : <Icon name="person-outline" color={C.sun} size={32} />}
        </View>
        <View style={s.profileDetails}>
          <Text style={s.profileName}>{user.name}</Text>
          {!!user.mobile && <Text style={s.heroSubtitle}>{/^\d{10}$/.test(user.mobile) ? `+91 ${user.mobile}` : user.mobile}</Text>}
          {!!user.email && <Text style={s.heroSubtitle}>{user.email}</Text>}
          <View style={s.profileBadgeRow}>
            {user.role === "malikse" ? (
              <View accessibilityLabel={tx("Official MalikSe team account", "आधिकारिक MalikSe टीम खाता")} style={s.profileRolePill}>
                <Icon name="verified" size={14} color={C.ink} />
                <Text style={s.profileRolePillText}>{tx("Official team", "आधिकारिक टीम")}</Text>
              </View>
            ) : (
              <Pressable accessibilityRole="button" accessibilityLabel={tx("Identity verification", "पहचान (KYC) जांच")}
                style={s.profileVerification} onPress={() => router.push("/kyc")}>
                <Icon name="verified-user" size={17} color={isKycVerified ? C.green : C.ink} />
                <Text style={[s.cardTitle, { flexShrink: 1 }, isKycVerified && { color: C.green }]}>
                  {isKycVerified ? tx("Identity verified", "पहचान सत्यापित है") : kycLabel || tx("Identity verification", "पहचान (KYC) जांच")}
                </Text>
              </Pressable>
            )}
            {user.role === "agent" && (
              <View accessibilityLabel={tx("Agent account", "एजेंट खाता")} style={s.profileRolePill}>
                <Icon name="badge" size={14} color={C.ink} />
                <Text style={s.profileRolePillText}>{tx("Agent", "एजेंट")}</Text>
              </View>
            )}
          </View>
        </View>
      </View>
    </>
  ) : undefined;
  const quickActions = user
    ? [
      {
        title: tx("Conversations", "बातचीत"),
        subtitle: tx("Messages & replies", "संदेश और जवाब"),
        icon: "forum",
        tone: "sun" as const,
        onPress: () => router.push("/messages"),
      },
      ...(user.role !== "user"
        ? [{
          title: user.role === "agent" || user.role === "malikse" ? tx("My dashboard", "मेरा डैशबोर्ड") : tx("Staff dashboard", "स्टाफ डैशबोर्ड"),
          subtitle: tx("Workspace & tasks", "कार्यक्षेत्र और काम"),
          icon: "dashboard",
          tone: "navy" as const,
          onPress: () => router.push(dashboardRoutes[user.role] as any),
        }]
        : []),
      {
        title: user.role === "admin" ? tx("Support inbox", "सहायता इनबॉक्स") : tx("Support", "सहायता से बात"),
        subtitle: user.role === "admin" ? tx("Open help tickets", "मदद अनुरोध देखें") : tx("Get assistance", "मदद प्राप्त करें"),
        icon: "support-agent",
        tone: "sun" as const,
        onPress: () =>
          user.role === "admin"
            ? router.navigate("/support")
            : action.run(() => Linking.openURL(websiteUrl("/support"))),
      },
      {
        title: tx("Privacy policy", "प्राइवेसी पॉलिसी"),
        subtitle: tx("Terms & data", "नियम और डेटा सुरक्षा"),
        icon: "lock-outline",
        tone: "sun" as const,
        onPress: () => action.run(() => Linking.openURL(websiteUrl("/privacy-policy"))),
      },
      ...(user.role === "user"
        ? [{
          title: tx("Delete account", "खाता हटाएं"),
          subtitle: tx("Permanent removal", "हमेशा के लिए हटाएं"),
          icon: "delete-outline",
          tone: "danger" as const,
          onPress: () => router.push("/delete-account" as any),
        }]
        : []),
    ]
    : [];
  const quickActionRows = Array.from(
    { length: Math.ceil(quickActions.length / 2) },
    (_, rowIndex) => quickActions.slice(rowIndex * 2, rowIndex * 2 + 2)
  );
  return (
    <MarketplaceShell title={tx("Profile", "प्रोफ़ाइल")} subtitle={tx("Your saved homes and account settings.", "आपके सेव किए घर और खाता सेटिंग्स।")} profileHeader={profileHeader}
      scrollFooter={!user ? bottomExtension => <AccountArtworkFooter bottomExtension={bottomExtension} /> : undefined}>
      {user ? (
        <>
          <View style={s.profileStats}>
            {[
              { id: "listings", label: tx("Listings", "लिस्टिंग"), value: listingCount, onPress: isListerRole ? () => router.push("/my-properties") : undefined },
              { id: "saved", label: tx("Saved", "सहेजी गई"), value: savedCount, onPress: () => router.push("/saved") },
              { id: "rating", label: tx("Rating", "रेटिंग"), value: null, onPress: undefined },
            ].map(({ id, label, value, onPress }, index) => (
              <Pressable key={id} disabled={!onPress} accessibilityRole={onPress ? "button" : undefined}
                accessibilityLabel={value == null ? `${label}` : `${value} ${label}`}
                style={[s.profileStat, index > 0 && s.profileDivider]} onPress={onPress}>
                <Text style={s.profileStatValue}>{value ?? "—"}</Text>
                <Text style={s.muted}>{label}</Text>
              </Pressable>
            ))}
          </View>
          <View style={s.profileMenu}>
            {[
              { id: "profile", title: tx("Profile", "प्रोफ़ाइल"), icon: "person-outline", sub: tx("Name, phone and email", "नाम, फ़ोन और ईमेल"), onPress: openEditor },
              ...(isListerRole ? [{
                id: "listings", title: tx("My listings", "मेरी लिस्टिंग"), icon: "apartment", sub: listingSummary, badge: listingCount,
                onPress: () => router.push("/my-properties"),
              }] : []),
              { id: "visits", title: tx("Site visits", "साइट विज़िट"), icon: "event-available", sub: tx("View all site visit requests", "सभी साइट विज़िट अनुरोध देखें"), badge: visitsCount, onPress: () => router.push("/visits" as any) },
              ...(user.role !== "malikse" ? [{ id: "kyc", title: tx("KYC verification", "KYC सत्यापन"), icon: "badge", sub: tx("Identity and documents", "पहचान और दस्तावेज़"), badge: kycLabel, onPress: () => router.push("/kyc") }] : []),
              { id: "wishlist", title: tx("Wishlist", "पसंदीदा"), icon: "favorite-border", sub: savedCount == null ? tx("Your saved properties", "आपकी सेव की गई प्रॉपर्टी") : tx(`${savedCount} saved properties`, `${savedCount} सेव की गई प्रॉपर्टी`), badge: savedCount, onPress: () => router.push("/saved") },
            ].map(({ id, title, icon, badge, onPress }, index) => (
              <Pressable key={id} accessibilityRole="button" onPress={onPress}
                style={[s.preferenceRow, index > 0 && s.preferenceSeparator]}>
                <View style={s.preferenceIcon}><Icon name={icon} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={s.profileMenuTitle}>{title}</Text>
                </View>
                {badge != null ? (
                  <View style={[s.profileBadge, id === "kyc" && s.profileKycBadge]}>
                    <Text style={[s.profileBadgeText, id === "kyc" && { color: C.ink }]}>{badge}</Text>
                  </View>
                ) : (
                  <View style={s.profileChevron}><Icon name="chevron-right" size={19} /></View>
                )}
              </Pressable>
            ))}
          </View>
          {editing && (
            <View style={s.panel}>
              <Text style={s.h2}>{tx("Edit profile", "प्रोफ़ाइल बदलें")}</Text>
              <Field title={tx("Full name", "पूरा नाम")} value={name} onChangeText={setName} />
              <Field title={tx("New email", "नया ईमेल")} value={email} onChangeText={setEmail} />
              <EmailChangeForm email={email} />
              <Button
                title={tx("Save profile", "प्रोफ़ाइल सेव करें")}
                disabled={action.busy}
                onPress={() =>
                  action.run(async () => {
                    await userService.updateProfile({ name });
                    await authService.getMe();
                    setEditing(false);
                  })
                }
              />
            </View>
          )}
          <Text style={s.h2}>{tx("Preferences", "प्राथमिकताएं")}</Text>
          <View style={s.profileMenu}>
            {[
              {
                id: "notifications",
                title: tx("Notifications", "सूचनाएं"), subtitle: tx("Advisor replies & deal updates", "एडवाइज़र जवाब और डील अपडेट"), icon: "notifications-none",
                expanded: notificationSettingsAvailable ? undefined : openPreference === "notifications",
                onPress: () => {
                  if (notificationSettingsAvailable) void action.run(() => Linking.openSettings());
                  else setOpenPreference(current => current === "notifications" ? null : "notifications");
                },
              },
              {
                id: "language",
                title: tx("Language", "भाषा"), subtitle: "English · हिंदी", icon: "language",
                expanded: openPreference === "language",
                onPress: () => setOpenPreference(current => current === "language" ? null : "language"),
              },
              {
                id: "about",
                title: tx("About", "ऐप के बारे में"),
                subtitle: tx(
                    "Version 3.2.0 · App info & policies",
                  "संस्करण 3.2.0 · ऐप जानकारी और नीतियां"
                ),
                icon: "info-outline",
                onPress: () => router.push("/about" as any),
              },
            ].map(({ id, title, icon, expanded, onPress }, index) => (
              <React.Fragment key={id}>
                <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
                  onPress={onPress} style={[s.preferenceRow, index > 0 && s.preferenceSeparator]}>
                  <View style={s.preferenceIcon}><Icon name={icon} /></View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.profileMenuTitle}>{title}</Text>
                  </View>
                  <View style={s.profileChevron}><Icon name={expanded ? "expand-less" : "chevron-right"} size={19} /></View>
                </Pressable>
                {expanded && id === "notifications" && (
                  <Text style={[s.muted, s.preferenceDetails]}>{tx("Push notifications are available in the installed MalikSe app.", "पुश सूचनाएं इंस्टॉल किए गए MalikSe ऐप में उपलब्ध हैं।")}</Text>
                )}
                {expanded && id === "language" && (
                  <View style={[s.wrap, s.preferenceDetails]}>
                    {([{ id: "en", label: "English" }, { id: "hi", label: "हिंदी" }] as const).map(option => (
                      <Pressable key={option.id} accessibilityRole="radio" accessibilityState={{ checked: language === option.id }}
                        onPress={() => { setLanguage(option.id); setOpenPreference(null); }}
                        style={[s.typeChip, language === option.id && { backgroundColor: C.sunSoft }]}>
                        <Text style={s.cardTitle}>{option.label}</Text>
                      </Pressable>
                    ))}
                  </View>
                )}
              </React.Fragment>
            ))}
          </View>
          <Text style={s.h2}>{tx("Quick actions", "त्वरित विकल्प")}</Text>
          <View style={s.profileActionGrid}>
            {quickActionRows.map((rowItems, rowIndex) => (
              <View key={rowIndex} style={s.profileActionRow}>
                {rowItems.map(item => {
                  const isDanger = item.tone === "danger";
                  const isNavy = item.tone === "navy";
                  return (
                    <Pressable
                      key={item.title}
                      accessibilityRole="button"
                      accessibilityLabel={`${item.title}, ${item.subtitle}`}
                      onPress={item.onPress}
                      style={({ pressed }) => [
                        s.profileActionTile,
                        isDanger && s.profileActionDangerTile,
                        pressed && s.profileActionPressed,
                      ]}
                    >
                      <View style={s.profileActionTop}>
                        <View
                          style={[
                            s.profileActionIcon,
                            isNavy && s.profileActionNavyIcon,
                            isDanger && s.profileActionDangerIcon,
                          ]}
                        >
                          <Icon
                            name={item.icon}
                            size={20}
                            color={isNavy ? C.sun : isDanger ? "#FFFFFF" : C.ink}
                          />
                        </View>
                        <Icon
                          name="north-east"
                          size={16}
                          color={isDanger ? "#FFFFFF" : C.muted}
                        />
                      </View>
                      <View style={s.profileActionCopy}>
                        <Text numberOfLines={1} style={[s.profileActionTitle, isDanger && s.dangerButtonText]}>
                          {item.title}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
          <ErrorBox text={action.error} />
          <Button
            title={tx("Log out of MalikSe", "MalikSe से लॉग आउट करें")}
            danger
            icon="logout"
            onPress={() =>
              action.run(async () => {
                await authService.logout();
                router.replace("/home");
              })
            }
          />
        </>
      ) : (
        <View style={[s.card, s.guestAccountCard]}>
          <View style={s.guestAccountHeading}>
            <Text accessibilityRole="header" style={s.guestAccountTitle}>{tx("Make yourself at home", "MalikSe में आपका स्वागत है")}</Text>
            <View style={s.guestAccountIcon} accessible={false}>
              <Icon name="vpn-key" color={C.ink} size={22} />
            </View>
          </View>
          <Text style={s.guestAccountDescription}>{tx("Sign in to save homes and send enquiries.", "प्रॉपर्टी सेव करने और पूछताछ के लिए साइन इन करें।")}</Text>
          <Button title={tx("Sign in / Register", "साइन इन / नया खाता")} onPress={() => router.push({ pathname: "/login", params: { returnTo: "/profile" } })} />
          <Button
            title={tx("About MalikSe · v3.2.0", "MalikSe के बारे में · v3.2.0")}
            secondary
            icon="info-outline"
            onPress={() => router.push("/about" as any)}
          />
          <View style={[s.row, { justifyContent: "center", gap: 14, paddingTop: 4 }]}>
            <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(websiteUrl("/privacy-policy")).catch(() => { })}>
              <Text style={[s.small, { textDecorationLine: "underline", color: C.ink }]}>{tx("Privacy Policy", "प्राइवेसी पॉलिसी")}</Text>
            </Pressable>
            <Text style={s.small}>·</Text>
            <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(websiteUrl("/terms-and-conditions")).catch(() => { })}>
              <Text style={[s.small, { textDecorationLine: "underline", color: C.ink }]}>{tx("Terms & Conditions", "नियम एवं शर्तें")}</Text>
            </Pressable>
          </View>
        </View>
      )}
    </MarketplaceShell>
  );
}
export function ListingsScreen() {
  const { language, tx } = useL();
  const user = useAuthStore((x) => x.user),
    router = useRouter(),
    feed = useData(user ? "/properties/mine" : null, [user?.id]);
  const groups = [
    { id: "all", label: tx("All listings", "सभी लिस्टिंग"), status: null },
    { id: "verified", label: tx("Verified", "सत्यापित"), status: ["verified"] },
    { id: "review", label: tx("In review", "जांच जारी"), status: ["queued", "pending", "advisor_verified"] },
  ].map(group => ({
    ...group,
    rows: (feed.data || []).filter((property: any) => !group.status || group.status.includes(property.status)),
  }));
  const [activeGroup, setActiveGroup] = useState("all");
  const visible = groups.find(group => group.id === activeGroup)?.rows ?? groups[0].rows;
  return (
    <MarketplaceShell
      title={tx("My listings", "मेरी लिस्टिंग")}
      headerAction={<Button title={tx("Post new", "नई जोड़ें")} icon="add" onPress={() => router.push("/post")} />}
      back
    >
      <Protected>
        {feed.data && <View style={[s.panel, s.row]}>
          {groups.map(group => (
            <Pressable
              key={group.id}
              style={[s.stat, activeGroup === group.id && { backgroundColor: C.sunSoft }]}
              accessibilityRole="button"
              accessibilityState={{ selected: activeGroup === group.id }}
              onPress={() => setActiveGroup(group.id)}
            >
              <Text style={s.price}>{group.rows.length}{feed.nextCursor ? "+" : ""}</Text>
              <Text style={s.small}>{group.label}</Text>
            </Pressable>
          ))}
        </View>}
        <ErrorBox text={feed.error} />
        {feed.loading && <ActivityIndicator />}
        {visible.map((p: any) => (
          <View key={p._id} style={s.panel}>
            <View style={s.row}>
              <PropertyImage
                source={resolvePropertyPhotoSource(p)}
                fallbackSource={getFallbackPropertyPhotoSource(p)}
                style={s.listingPhoto}
                resizeMode="cover"
                thumbnailWidth={240}
              />
              <View style={{ flex: 1, gap: 4 }}>
                <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                  <Tag green={p.status === "verified"}>{localizePropertyStatus(p.status, language)}</Tag>
                  {Boolean(p.referenceCode) && <Text style={s.small}>{p.referenceCode}</Text>}
                </View>
                <Text style={s.cardTitle}>{label(p, language)}</Text>
                <Text style={s.muted}>{[p.location?.district, p.totalArea ? `${p.totalArea} ${tx("sq ft", "वर्गफ़ीट")}` : null].filter(Boolean).join(" · ")}</Text>
                <Text style={s.price}>{money(p.price, language)}</Text>
              </View>
            </View>
            {Boolean(p.rejectionReason) && <ErrorBox text={p.rejectionReason} />}
            <View style={s.wrap}>
              {["draft", "correction_required"].includes(p.status) && (
                <Button
                  secondary
                  title={tx("Edit listing", "लिस्टिंग सुधारें")}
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
                title={tx("Track verification", "जांच स्थिति देखें")}
                onPress={() => router.push(`/verification/${p._id}` as any)}
              />
            </View>
          </View>
        ))}
        {feed.data?.length > 0 && visible.length === 0 && (
          <Empty title={tx("No matching listings", "इस सूची में कोई प्रॉपर्टी नहीं")} text={feed.nextCursor ? tx("Load more properties to see additional listings.", "और प्रॉपर्टी देखने के लिए नीचे लोड करें।") : tx("Choose All listings to view your other properties.", "बाकी प्रॉपर्टी देखने के लिए 'सभी लिस्टिंग' चुनें।")} />
        )}
        {Boolean(feed.nextCursor) && (
          <Button
            title={tx("Load more", "और देखें")}
            secondary
            disabled={feed.loading}
            onPress={feed.loadMore}
          />
        )}
        {feed.data?.length === 0 && (
          <Empty
            title={tx("No listings yet", "अपनी पहली प्रॉपर्टी यहाँ जोड़ें")}
            text={tx("Create a draft, add details, and submit it to your assigned reviewer.", "ड्राफ्ट बनाएं, जानकारी भरें और जांच के लिए जमा करें।")}
          />
        )}
      </Protected>
    </MarketplaceShell>
  );
}
export function KycScreen() {
  const userId = useAuthStore((x) => x.user?.id) || "guest";
  return <KycScreenContent key={userId} />;
}

function KycScreenContent() {
  const { language, tx } = useL();
  const hi = language === "hi";
  const user = useAuthStore((x) => x.user),
    router = useRouter(),
    params = useLocalSearchParams(),
    feed = useData(user ? "/users/kyc" : null, [user?.id]),
    [files, setFiles] = useState<DocumentPicker.DocumentPickerAsset[]>([]),
    [fullName, setFullName] = useState(""),
    [documentType, setDocumentType] = useState<KycDocumentType>("aadhaar"),
    [documentNumber, setDocumentNumber] = useState(""),
    [dateOfBirth, setDateOfBirth] = useState(""),
    [fatherOrSpouseName, setFatherOrSpouseName] = useState(""),
    [district, setDistrict] = useState(""),
    [pincode, setPincode] = useState(""),
    [address, setAddress] = useState(""),
    [declarationAccepted, setDeclarationAccepted] = useState(false),
    [formError, setFormError] = useState(""),
    action = useAction();

  const savedDetails = feed.data?.kycDetails;
  const kycStatus = feed.data?.kycStatus || (feed.data?.isVerifiedIdentity ? "approved" : "not_submitted");
  const isApproved = Boolean(feed.data?.isVerifiedIdentity || kycStatus === "approved");
  const isPending = !isApproved && kycStatus === "pending";
  const needsCorrection = !isApproved && kycStatus === "correction_required";
  const isRejected = !isApproved && kycStatus === "rejected";
  const canEdit = Boolean(user && feed.data && !isApproved && !isPending);
  const selectedDocOption =
    KYC_DOCUMENT_OPTIONS.find((item) => item.id === documentType) || KYC_DOCUMENT_OPTIONS[0];

  const uploadPolicy = feed.data?.uploadPolicy || KYC_UPLOAD_POLICY;
  const maxFileSizeBytes = uploadPolicy.maxFileSizeBytes || KYC_UPLOAD_POLICY.maxFileSizeBytes;
  const maxFileSizeMb = uploadPolicy.maxFileSizeMb || KYC_UPLOAD_POLICY.maxFileSizeMb;
  const maxFiles = uploadPolicy.maxFiles || KYC_UPLOAD_POLICY.maxFiles;
  const { clearError: clearActionError } = action;
  const clearErrors = useCallback(() => {
    setFormError("");
    clearActionError();
  }, [clearActionError]);

  const resetKycForm = useCallback(() => {
    setFiles([]);
    setFullName("");
    setDocumentType("aadhaar");
    setDocumentNumber("");
    setDateOfBirth("");
    setFatherOrSpouseName("");
    setDistrict("");
    setPincode("");
    setAddress("");
    setDeclarationAccepted(false);
    setFormError("");
    clearActionError();
  }, [clearActionError]);

  useFocusEffect(
    useCallback(
      () => () => {
        setFormError("");
        clearActionError();
      },
      [clearActionError]
    )
  );

  const handleSubmitKyc = () => {
    setFormError("");
    const payload = {
      fullName,
      documentType,
      documentNumber,
      dateOfBirth,
      fatherOrSpouseName,
      district,
      pincode,
      address,
      declarationAccepted,
    };
    const validationError = validateKycDetailsInput(payload, hi);
    if (validationError) {
      setFormError(validationError);
      return;
    }
    if (!files.length) {
      setFormError(
        tx(
          "Please attach at least 1 clear identity document image or PDF.",
          "कृपया कम से कम 1 साफ़ पहचान पत्र फोटो या PDF अपलोड करें।"
        )
      );
      return;
    }
    action.run(async () => {
      const form = new FormData();
      appendKycDetailsToFormData(form, payload);
      const cleanups: ((() => void) | undefined)[] = [];
      try {
        for (const asset of files) {
          const prepared = await prepareUpload(asset, true);
          cleanups.push(prepared.cleanup);
          if (Platform.OS === "web") {
            form.append("files", prepared.file, prepared.name);
          } else {
            form.append("files", prepared.file as any);
          }
        }
        await api.post("/users/kyc", form, {
          headers: { "Content-Type": "multipart/form-data" },
          timeout: 120000,
        });
      } finally {
        cleanups.forEach(fn => fn?.());
      }
      resetKycForm();
      await feed.refresh();
      void authService.getMe().catch(() => { });
    });
  };

  if (user?.role === "malikse") {
    return (
      <MarketplaceShell
        title={tx("KYC verification", "KYC सत्यापन")}
        subtitle={tx("Official MalikSe team account.", "आधिकारिक MalikSe टीम खाता।")}
        back
        showDock={false}
      >
        <View style={[s.panel, { gap: 12, backgroundColor: "#F2FBF6", borderColor: "#A7F3D0" }]}>
          <Text style={s.cardTitle}>{tx("Personal KYC not required", "व्यक्तिगत KYC आवश्यक नहीं")}</Text>
          <Text style={s.body}>
            {tx(
              "The official MalikSe team account is exempt from personal KYC verification and can publish listings directly.",
              "आधिकारिक MalikSe टीम खाता व्यक्तिगत KYC सत्यापन से मुक्त है और सीधे प्रॉपर्टी प्रकाशित कर सकता है।"
            )}
          </Text>
          <Button title={tx("Go to dashboard", "डैशबोर्ड पर जाएं")} onPress={() => router.replace("/dashboard")} />
        </View>
      </MarketplaceShell>
    );
  }

  return (
    <MarketplaceShell
      title={tx("KYC verification", "KYC सत्यापन")}
      subtitle={tx(
        "Submit your identity details & documents. Every record is reviewed by a MalikSe Verifier before approval.",
        "अपनी पहचान के विवरण और कागज़ात जमा करें। स्वीकृति से पहले हर रिकॉर्ड की जांच MalikSe वेरिफायर द्वारा की जाती है।"
      )}
      back
      showDock={false}
      footer={
        canEdit ? (
          <View style={{ gap: 8 }}>
            <ErrorBox
              text={formError || action.error || feed.error}
              onDismiss={clearErrors}
              plain
            />
            <Button
              title={
                action.busy
                  ? tx("Submitting to verifier…", "वेरिफायर को भेजा जा रहा है…")
                  : tx("Submit KYC for verifier review", "वेरिफायर जांच के लिए KYC जमा करें")
              }
              disabled={action.busy}
              onPress={handleSubmitKyc}
            />
          </View>
        ) : undefined
      }
    >
      <Protected>
        <View
          style={[
            s.panel,
            { gap: 14 },
            isApproved
              ? { backgroundColor: "#F2FBF6", borderColor: "#A7F3D0" }
              : isPending
                ? { backgroundColor: "#FFFDF5", borderColor: "#E8D082" }
                : s.kycSummary,
          ]}
        >
          <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12, flex: 1 }}>
              <View
                style={[
                  s.kycStatusBadgeIcon,
                  isApproved
                    ? { backgroundColor: "#DCFCE7", borderColor: "#86EFAC" }
                    : isPending
                      ? { backgroundColor: "#FEF3C7", borderColor: "#FCD34D" }
                      : isRejected
                        ? { backgroundColor: "#FFF1F2", borderColor: "#FECDD3" }
                        : { backgroundColor: C.sun, borderColor: "#E5B200" },
                ]}
              >
                <Icon
                  name={isApproved ? "verified" : isPending ? "hourglass-top" : isRejected ? "error-outline" : "verified-user"}
                  size={24}
                  color={isApproved ? "#0B8A3E" : isPending ? "#92400E" : isRejected ? "#A52239" : C.ink}
                />
              </View>
              <Text style={[s.h2, { flex: 1 }]}>{tx("Verification status", "सत्यापन स्थिति")}</Text>
            </View>
            <Tag green={isApproved} red={isRejected} style={{ alignSelf: "flex-start" }}>
              {isApproved
                ? tx("Verified by Verifier", "वेरिफायर द्वारा सत्यापित")
                : isPending && feed.data?.isClaimedByVerifier
                  ? tx("Under Active Verifier Review", "वेरिफायर द्वारा जांच जारी")
                  : localizeKycStatus(kycStatus, language)}
            </Tag>
          </View>
          <Text style={s.body}>
            {isApproved
              ? tx(
                "Your identity details and documents were checked and approved by an authorized MalikSe verifier.",
                "आपकी पहचान के विवरण और कागज़ात अधिकृत MalikSe वेरिफायर द्वारा जांच और स्वीकृत किए गए हैं।"
              )
              : isPending
                ? feed.data?.isClaimedByVerifier
                  ? tx(
                    "A MalikSe verifier has claimed your file and is verifying your submitted details against your documents.",
                    "एक MalikSe वेरिफायर ने आपकी फ़ाइल ली है और आपके कागज़ात की जांच कर रहे हैं।"
                  )
                  : tx(
                    "Your KYC record is in the verifier review queue. Selling, posting properties, and making offers will unlock once approved.",
                    "आपका KYC रिकॉर्ड वेरिफायर समीक्षा कतार में है। स्वीकृति के बाद ही प्रॉपर्टी पोस्ट करना और ऑफ़र भेजना अनलॉक होगा।"
                  )
                : tx(
                  "Your details and documents are encrypted in transit (HTTPS/TLS), inspected strictly by authorized MalikSe verifiers to prevent fraud, never shared for ads, and can be deleted anytime via Profile.",
                  "आपके विवरण और कागज़ात HTTPS/TLS से सुरक्षित भेजे जाते हैं, धोखाधड़ी रोकने के लिए केवल अधिकृत MalikSe वेरिफायर द्वारा देखे जाते हैं, और प्रोफ़ाइल से कभी भी हटाए जा सकते हैं।"
                )}
          </Text>

          {isPending && (
            <View style={s.kycStepCard}>
              <View style={s.kycStepRow}>
                {[
                  { label: tx("Submitted", "जमा हुआ"), done: true, active: false },
                  {
                    label: feed.data?.isClaimedByVerifier
                      ? tx("Under check", "जांच जारी")
                      : tx("In queue", "कतार में"),
                    done: false,
                    active: true,
                  },
                  { label: tx("Verified", "सत्यापित"), done: false, active: false },
                ].map((stepItem, stepIdx) => (
                  <React.Fragment key={stepIdx}>
                    {stepIdx > 0 && (
                      <View
                        style={[
                          s.kycStepConnector,
                          (stepItem.active || stepItem.done) && { backgroundColor: C.sun },
                        ]}
                      />
                    )}
                    <View style={s.kycStepNode}>
                      <View
                        style={[
                          s.kycStepDot,
                          stepItem.done && { backgroundColor: "#0B8A3E", borderColor: "#0B8A3E" },
                          stepItem.active && { backgroundColor: C.sun, borderColor: "#D97706" },
                        ]}
                      >
                        <Icon
                          name={stepItem.done ? "check" : stepItem.active ? "schedule" : "verified-user"}
                          size={13}
                          color={stepItem.done ? "#fff" : stepItem.active ? C.ink : C.muted}
                        />
                      </View>
                      <Text
                        numberOfLines={1}
                        style={[
                          s.kycStepLabel,
                          (stepItem.done || stepItem.active) && { color: C.ink },
                        ]}
                      >
                        {stepItem.label}
                      </Text>
                    </View>
                  </React.Fragment>
                ))}
              </View>
              {Boolean(feed.data?.kycSubmittedAt) && (
                <Text style={s.kycStepMeta}>
                  {tx("Submitted on:", "जमा करने की तिथि:")}{" "}
                  {formatAppDate(feed.data.kycSubmittedAt, language, true)}
                </Text>
              )}
              <Button
                title={tx("Refresh status", "स्थिति ताज़ा करें")}
                secondary
                onPress={() => {
                  void feed.refresh();
                  void authService.getMe().catch(() => { });
                }}
              />
            </View>
          )}

          {isApproved && Boolean(feed.data?.identityReview?.reviewedAt) && (
            <View style={s.kycApprovedMeta}>
              <Icon name="event-available" size={16} color="#0B8A3E" />
              <Text style={s.kycApprovedMetaText}>
                {tx("Verified on:", "सत्यापन तिथि:")}{" "}
                {formatAppDate(feed.data.identityReview.reviewedAt, language, true)}
              </Text>
            </View>
          )}

          {(needsCorrection || isRejected) && (
            <View style={{ padding: 12, borderRadius: 14, backgroundColor: "#FFF5F5", borderWidth: 1, borderColor: "#EAC3CA", gap: 6 }}>
              <Text style={[s.cardTitle, { color: "#A52239" }]}>
                {needsCorrection
                  ? tx("Correction requested by verifier", "वेरिफायर ने सुधार मांगा है")
                  : tx("Submission declined by verifier", "वेरिफायर द्वारा अस्वीकृत")}
              </Text>
              <Text style={[s.body, { color: "#7F1D1D" }]}>
                <Text style={{ fontFamily: "ManropeExtraBold" }}>
                  {needsCorrection
                    ? tx("Correction Note:", "सुधार नोट:")
                    : tx("Rejection Note:", "अस्वीकृति कारण:")}{" "}
                </Text>
                {feed.data?.identityReview?.notes ||
                  tx("Please update your details and upload clear documents.", "कृपया विवरण सुधारें और साफ़ कागज़ात दोबारा अपलोड करें।")}
              </Text>
              {needsCorrection && Boolean(savedDetails) && (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    clearErrors();
                    setFullName(savedDetails.fullName || "");
                    if (savedDetails.documentType) setDocumentType(savedDetails.documentType);
                    setDocumentNumber("");
                    setDateOfBirth(toDdMmYyyy(savedDetails.dateOfBirth) || "");
                    setFatherOrSpouseName(savedDetails.fatherOrSpouseName || "");
                    setDistrict(savedDetails.district || "");
                    setPincode(savedDetails.pincode || "");
                    setAddress(savedDetails.address || "");
                  }}
                  style={{ alignSelf: "flex-start", paddingVertical: 4 }}
                >
                  <Text style={{ fontFamily: "ManropeExtraBold", fontSize: 12.5, color: C.ink, textDecorationLine: "underline" }}>
                    {tx("Fill from previous submission", "पिछले विवरण भरें")}
                  </Text>
                </Pressable>
              )}
            </View>
          )}
          {Boolean(feed.data?.identityReview?.notes) && !needsCorrection && !isRejected && (
            <Text style={s.muted}>{feed.data.identityReview.notes}</Text>
          )}
          {(user?.role === "verifier" || user?.role === "admin") && (
            <Button
              title={tx("KYC desk", "वेरिफायर KYC डेस्क खोलें")}
              secondary
              onPress={() => router.push("/verifier/kyc" as any)}
            />
          )}
        </View>

        {!canEdit && <ErrorBox text={feed.error} />}
        {feed.loading && <ActivityIndicator color={C.ink} />}

        {(isPending || isApproved) && feed.data?.kycDetails && (
          <View style={[s.panel, { gap: 12 }]}>
            <View style={s.kycSectionHeader}>
              <View style={s.kycSectionIcon}>
                <Icon name="assignment-turned-in" size={20} color={C.ink} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.h2}>{tx("Submitted details", "जमा किया गया KYC रिकॉर्ड")}</Text>
                <Text style={s.muted}>
                  {isApproved
                    ? tx("Verified identity summary", "सत्यापित पहचान विवरण")
                    : tx("Masked ID protected for verifier review", "वेरिफायर जांच के लिए सुरक्षित पहचान विवरण")}
                </Text>
              </View>
            </View>
            <View style={s.kycSummaryTable}>
              {[
                { label: tx("Full name", "पूरा नाम"), value: feed.data.kycDetails.fullName },
                {
                  label: tx("ID type", "पहचान पत्र"),
                  value: kycDocumentLabel(feed.data.kycDetails.documentType, hi),
                },
                ...(feed.data.kycDetails.documentNumberMasked
                  ? [{ label: tx("ID number", "पहचान पत्र संख्या"), value: feed.data.kycDetails.documentNumberMasked }]
                  : []),
                {
                  label: tx("Date of birth", "जन्म तिथि"),
                  value: toDdMmYyyy(feed.data.kycDetails.dateOfBirth),
                },
                ...(feed.data.kycDetails.fatherOrSpouseName
                  ? [{ label: tx("Father / Spouse", "पिता / जीवनसाथी"), value: feed.data.kycDetails.fatherOrSpouseName }]
                  : []),
                {
                  label: tx("District & Pincode", "ज़िला व पिनकोड"),
                  value: `${feed.data.kycDetails.district} - ${feed.data.kycDetails.pincode}`,
                },
                { label: tx("Home address", "घर का पता"), value: feed.data.kycDetails.address },
              ].map((row, idx, arr) => (
                <View
                  key={row.label}
                  style={[
                    s.kycSummaryRow,
                    idx === arr.length - 1 && { borderBottomWidth: 0, paddingBottom: 0 },
                  ]}
                >
                  <Text style={s.kycSummaryKey}>{row.label}</Text>
                  <Text style={s.kycSummaryVal}>{row.value}</Text>
                </View>
              ))}
            </View>
            {Array.isArray(feed.data?.kycDocumentMeta) && feed.data.kycDocumentMeta.length > 0 ? (
              <View style={{ gap: 6 }}>
                <Text style={s.fieldLabel}>
                  {tx(
                    `Attached documents (${feed.data.kycDocumentMeta.length})`,
                    `संलग्न दस्तावेज़ (${feed.data.kycDocumentMeta.length})`
                  )}
                </Text>
                {feed.data.kycDocumentMeta.map((doc: any, idx: number) => {
                  const kind = kycFileKindLabel({ name: doc.fileName, mimeType: doc.mimeType });
                  const sizeLabel = formatKycFileSize(doc.fileSize);
                  return (
                    <View key={doc.fileId || idx} style={s.kycDocItemRow}>
                      <View style={kind === "PDF" ? s.kycDocPdfThumb : s.kycSectionIcon}>
                        <Icon
                          name={kind === "PDF" ? "picture-as-pdf" : "image"}
                          size={18}
                          color={kind === "PDF" ? "#A52239" : C.ink}
                        />
                      </View>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={s.kycDocFileName} numberOfLines={1}>{doc.fileName || `Document ${idx + 1}`}</Text>
                        <Text style={s.kycDocFileMeta}>{sizeLabel ? `${kind} · ${sizeLabel}` : kind}</Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            ) : Array.isArray(feed.data?.kycDocuments) && feed.data.kycDocuments.length > 0 ? (
              <View style={s.kycApprovedMeta}>
                <Icon name="attach-file" size={16} color={C.ink} />
                <Text style={[s.kycApprovedMetaText, { color: C.ink }]}>
                  {tx(
                    `${feed.data.kycDocuments.length} identity document(s) attached for review`,
                    `जांच के लिए ${feed.data.kycDocuments.length} पहचान दस्तावेज़ संलग्न`
                  )}
                </Text>
              </View>
            ) : null}
          </View>
        )}

        {canEdit && (
          <>
            <View style={[s.panel, { gap: 14 }]}>
              <View style={s.kycSectionHeader}>
                <View style={s.kycSectionIcon}>
                  <Icon name="badge" size={20} color={C.ink} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.h2}>{tx("Identity details", "पहचान के विवरण")}</Text>
                  <Text style={s.muted}>
                    {tx("Match details exactly as printed on your official ID.", "अपने आधिकारिक पहचान पत्र पर छपे विवरण दर्ज करें।")}
                  </Text>
                </View>
              </View>

              <View style={{ gap: 6 }}>
                <Text style={s.fieldLabel}>{tx("Legal name", "पूरा नाम (ID के अनुसार)")} *</Text>
                <TextInput
                  style={s.input}
                  value={fullName}
                  onChangeText={(value) => { clearErrors(); setFullName(value); }}
                  placeholder={tx("Full name on ID", "पहचान पत्र पर नाम")}
                  placeholderTextColor="#6f82a8"
                />
              </View>

              <View style={{ gap: 8 }}>
                <Text style={s.fieldLabel}>{tx("ID type", "पहचान पत्र")} *</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 8, paddingRight: 8 }}
                >
                  {KYC_DOCUMENT_OPTIONS.map((opt) => {
                    const active = opt.id === documentType;
                    return (
                      <Pressable
                        key={opt.id}
                        accessibilityRole="button"
                        onPress={() => {
                          clearErrors();
                          setDocumentType(opt.id);
                          setDocumentNumber("");
                        }}
                        style={[
                          s.typeChip,
                          active && { backgroundColor: C.ink, borderColor: C.ink },
                        ]}
                      >
                        <Text
                          style={[
                            s.cardTitle,
                            { fontSize: 13 },
                            active && { color: "#fff" },
                          ]}
                        >
                          {hi ? opt.labelHi : opt.labelEn}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>

              <View style={{ gap: 6 }}>
                <Text style={s.fieldLabel}>{tx("ID number", "पहचान पत्र नंबर")} *</Text>
                <TextInput
                  style={s.input}
                  value={documentNumber}
                  onChangeText={(text) => {
                    clearErrors();
                    setDocumentNumber(formatKycDocumentNumber(documentType, text));
                  }}
                  placeholder={selectedDocOption.placeholder}
                  placeholderTextColor="#6f82a8"
                  keyboardType={selectedDocOption.numericOnly ? "number-pad" : "default"}
                  autoCapitalize={selectedDocOption.numericOnly ? "none" : "characters"}
                  maxLength={selectedDocOption.maxInputLength}
                />
              </View>

              <View style={{ gap: 6 }}>
                <Text style={s.fieldLabel}>{tx("Date of birth (DD-MM-YYYY)", "जन्म तिथि (DD-MM-YYYY)")} *</Text>
                <TextInput
                  style={s.input}
                  value={dateOfBirth}
                  onChangeText={(text) => {
                    clearErrors();
                    setDateOfBirth(formatKycDobInput(text, dateOfBirth));
                  }}
                  placeholder="DD-MM-YYYY"
                  placeholderTextColor="#6f82a8"
                  keyboardType="number-pad"
                  maxLength={10}
                />
              </View>

              <View style={{ gap: 6 }}>
                <Text style={s.fieldLabel}>{tx("Father's / Spouse's name (optional)", "पिता / जीवनसाथी का नाम (वैकल्पिक)")}</Text>
                <TextInput
                  style={s.input}
                  value={fatherOrSpouseName}
                  onChangeText={(value) => { clearErrors(); setFatherOrSpouseName(value); }}
                  placeholder={tx("As shown on ID", "ID के अनुसार")}
                  placeholderTextColor="#6f82a8"
                />
              </View>

              <View style={[s.row, { gap: 10 }]}>
                <View style={{ flex: 1, gap: 6 }}>
                  <Text style={s.fieldLabel}>{tx("District", "ज़िला")} *</Text>
                  <TextInput
                    style={s.input}
                    value={district}
                    onChangeText={(value) => { clearErrors(); setDistrict(value); }}
                    placeholder={tx("e.g. Patna", "जैसे पटना")}
                    placeholderTextColor="#6f82a8"
                  />
                </View>
                <View style={{ width: 130, gap: 6 }}>
                  <Text style={s.fieldLabel}>{tx("Pincode", "पिनकोड")} *</Text>
                  <TextInput
                    style={s.input}
                    value={pincode}
                    onChangeText={(value) => {
                      clearErrors();
                      setPincode(value.replace(/\D/g, "").slice(0, 6));
                    }}
                    placeholder="800001"
                    placeholderTextColor="#6f82a8"
                    keyboardType="number-pad"
                    maxLength={6}
                  />
                </View>
              </View>

              <View style={{ gap: 6 }}>
                <Text style={s.fieldLabel}>{tx("Home address", "घर का पता")} *</Text>
                <TextInput
                  style={[s.input, { minHeight: 82, textAlignVertical: "top", paddingTop: 12 }]}
                  value={address}
                  onChangeText={(value) => { clearErrors(); setAddress(value); }}
                  multiline
                  placeholder={tx("House/flat, street, locality, city/district", "मकान नंबर, गली, मोहल्ला, शहर/ज़िला")}
                  placeholderTextColor="#6f82a8"
                />
              </View>
            </View>

            <View style={[s.panel, { gap: 12 }]}>
              <View style={s.kycSectionHeader}>
                <View style={s.kycSectionIcon}>
                  <Icon name="description" size={20} color={C.ink} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.h2}>{tx("Identity documents", "पहचान के कागज़ात")} *</Text>
                  <Text style={s.muted}>
                    {tx(
                      "Upload clear front & back photos or PDF of your chosen ID.",
                      "चुने गए पहचान पत्र की साफ़ आगे-पीछे की फ़ोटो या PDF अपलोड करें।"
                    )}
                  </Text>
                </View>
              </View>

              <View style={s.kycDocSpecRow}>
                <View style={{ paddingTop: 1 }}>
                  <Icon name="info-outline" size={17} color={C.ink} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={s.kycDocSpecText}>
                    {tx("Accepted files: JPG, PNG, WebP, or PDF", "मान्य फ़ाइलें: JPG, PNG, WebP या PDF")}
                  </Text>
                  <Text style={s.kycDocSpecSubText}>
                    {tx(
                      `Max size: ${maxFileSizeMb} MB per file · Up to ${maxFiles} files`,
                      `अधिकतम आकार: ${maxFileSizeMb} MB प्रति फ़ाइल · ${maxFiles} फ़ाइलें तक`
                    )}
                  </Text>
                </View>
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tx("Choose identity documents", "पहचान पत्र चुनें")}
                disabled={action.busy}
                style={s.uploadTarget}
                onPress={() =>
                  action.run(async () => {
                    clearErrors();
                    const result = await DocumentPicker.getDocumentAsync({
                      type: uploadPolicy.acceptedMimeTypes || KYC_UPLOAD_POLICY.acceptedMimeTypes,
                      multiple: true,
                      copyToCacheDirectory: true,
                    });
                    if (!result.canceled && result.assets?.length) {
                      for (const asset of result.assets) {
                        const fileErr = validateKycFileAsset(asset, maxFileSizeBytes, hi);
                        if (fileErr) {
                          throw new Error(fileErr);
                        }
                      }
                      const existingKeys = new Set(files.map((item) => `${item.name}:${item.size || 0}`));
                      const fresh = result.assets.filter(
                        (item) => !existingKeys.has(`${item.name}:${item.size || 0}`)
                      );
                      const merged = files.length >= maxFiles ? result.assets : [...files, ...fresh];
                      if (merged.length > maxFiles) {
                        setFormError(
                          tx(
                            `Only up to ${maxFiles} identity documents can be attached. Extra files were skipped.`,
                            `अधिकतम ${maxFiles} पहचान पत्र ही जोड़े जा सकते हैं। अतिरिक्त फ़ाइलें छोड़ दी गईं।`
                          )
                        );
                      }
                      setFiles(merged.slice(0, maxFiles));
                    }
                  })
                }
              >
                <View style={s.featureIcon}><Icon name="cloud-upload" size={24} color={C.ink} /></View>
                <Text style={s.cardTitle}>
                  {files.length === 0
                    ? tx("Tap to select ID documents", "पहचान पत्र चुनने के लिए टैप करें")
                    : files.length < maxFiles
                      ? tx(`Add another document (${files.length}/${maxFiles})`, `एक और दस्तावेज़ जोड़ें (${files.length}/${maxFiles})`)
                      : tx(`Replace selected documents (${files.length}/${maxFiles})`, `चुने गए कागज़ात बदलें (${files.length}/${maxFiles})`)}
                </Text>
                <Text style={s.muted}>
                  {tx(
                    "Make sure all text and corners are clearly visible",
                    "ध्यान रखें कि सभी विवरण और किनारे साफ़ दिखाई दें"
                  )}
                </Text>
              </Pressable>

              {files.map((f, index) => {
                const kind = kycFileKindLabel(f);
                const sizeText = formatKycFileSize(f.size);
                return (
                  <View key={`${f.uri}-${index}`} style={s.kycDocItemRow}>
                    {kind === "PDF" ? (
                      <View style={s.kycDocPdfThumb}>
                        <Icon name="picture-as-pdf" size={20} color="#A52239" />
                      </View>
                    ) : (
                      <Image source={{ uri: f.uri }} style={s.kycDocThumb} resizeMode="cover" />
                    )}
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={s.kycDocFileName} numberOfLines={1}>{f.name}</Text>
                      <Text style={s.kycDocFileMeta}>
                        {sizeText ? `${kind} · ${sizeText}` : kind}
                      </Text>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={tx("Remove document", "दस्तावेज़ हटाएं")}
                      onPress={() => {
                        clearErrors();
                        setFiles((prev) => prev.filter((_, idx) => idx !== index));
                      }}
                      style={{ padding: 6 }}
                    >
                      <Icon name="close" size={18} color="#A52239" />
                    </Pressable>
                  </View>
                );
              })}

              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: declarationAccepted }}
                onPress={() => {
                  clearErrors();
                  setDeclarationAccepted((prev) => !prev);
                }}
                style={{
                  flexDirection: "row",
                  alignItems: "flex-start",
                  gap: 10,
                  padding: 12,
                  borderRadius: 14,
                  backgroundColor: declarationAccepted ? "#FFFBEB" : "#F8FAFC",
                  borderWidth: 1,
                  borderColor: declarationAccepted ? C.sun : C.line,
                }}
              >
                <Icon
                  name={declarationAccepted ? "check-box" : "check-box-outline-blank"}
                  size={22}
                  color={C.ink}
                />
                <Text style={[s.body, { flex: 1, fontSize: 13, lineHeight: 19 }]}>
                  {tx(
                    "I confirm that the identity details and documents uploaded belong to me and are accurate for MalikSe Verifier inspection.",
                    "मैं पुष्टि करता/करती हूं कि दर्ज पहचान विवरण और अपलोड किए गए कागज़ात मेरे स्वयं के और सही हैं।"
                  )}
                </Text>
              </Pressable>
            </View>
          </>
        )}

        {isApproved && (
          <Button
            title={tx("Continue", "आगे बढ़ें")}
            onPress={() => {
              void authService.getMe().catch(() => { });
              router.replace(
                (typeof params.returnTo === "string" &&
                  params.returnTo.startsWith("/") &&
                  !params.returnTo.startsWith("//")
                  ? params.returnTo
                  : "/profile") as any
              );
            }}
          />
        )}
        <GovernmentDisclaimerCard compact />
      </Protected>
    </MarketplaceShell>
  );
}
export function PropertyDetailScreen() {
  const { id } = useLocalSearchParams();
  const normalizedId = Array.isArray(id) ? id[0] : id;
  return <PropertyDetailContent key={String(normalizedId || "")} id={id} />;
}

function PropertyDetailContent({ id }: { id: string | string[] | undefined }) {
  const { language, tx } = useL();
  const router = useRouter(),
    gate = useGate(),
    feed = useData(id ? `/properties/${id}` : null),
    [galleryIndex, setGalleryIndex] = useState(0),
    [amount, setAmount] = useState(""),
    [message, setMessage] = useState(() =>
      useLanguageStore.getState().language === "hi"
        ? "मुझे इस प्रॉपर्टी में रुचि है।"
        : "I am interested in this property."
    ),
    action = useAction(),
    p = feed.data;
  const userId = useAuthStore((state) => state.user?.id);
  const userRole = useAuthStore(state => state.user?.role);
  const termsAcceptedAt = useAuthStore(state => state.user?.termsAcceptedAt);
  const [termsConfirmed, setTermsConfirmed] = useState(false);
  const [internalReviewExpanded, setInternalReviewExpanded] = useState(false);
  const [visitModalOpen, setVisitModalOpen] = useState(false);
  const wishlist = useData(userId && id ? `/users/wishlist/${id}` : null, [userId]);
  const saved = Boolean(wishlist.data?.isWishlisted);
  useEffect(() => {
    if (id)
      void api
        .post(`/recommendations/${id}/activity`, { kind: "view" })
        .catch(() => { });
  }, [id]);
  const offerRequest = useRef<{ amount: string; key: string } | null>(null);
  const contact = (offer = false) =>
    action.run(async () => {
      if (!gate(true)) return;
      const requiresTerms = userRole === "user" || userRole === "agent";
      if (requiresTerms && !termsAcceptedAt && !termsConfirmed) {
        throw new Error(tx("Please accept the Terms & Conditions before contacting staff or making an offer.", "टीम से संपर्क करने या ऑफ़र भेजने से पहले कृपया नियम एवं शर्तें स्वीकार करें।"));
      }
      if (requiresTerms && !termsAcceptedAt && termsConfirmed) {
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
  const { width: windowWidth } = useWindowDimensions();
  const [photoRatios, setPhotoRatios] = useState<Record<string, number>>({});
  const photos: string[] = (p?.media?.photos || []).filter(
    (u: unknown): u is string => typeof u === "string" && u.trim().length > 0
  );
  const activePhoto = Math.min(galleryIndex, Math.max(0, photos.length - 1));
  const activePhotoKey = photos[activePhoto] || `fallback-${String(p?._id || id || "default")}-${activePhoto}`;
  const naturalRatio = photoRatios[activePhotoKey];
  const { frameAspectRatio, isExtremeAspect } = resolveAdaptivePhotoFrame(naturalRatio);
  const checks = [
    ["identityVerified", tx("Owner KYC ID proof checked", "मालिक के KYC पहचान पत्र की जांच")],
    ["documentsChecked", tx("Submitted property documents screened", "जमा प्रॉपर्टी कागज़ात की जांच")],
    ["siteVisited", tx("Site visit completed (where applicable)", "साइट विज़िट पूरी (जहां लागू)")],
    ["lawyerReviewed", tx("Internal listing review completed", "लिस्टिंग की आंतरिक समीक्षा पूरी")],
  ].filter(([key]) => p?.badges?.[key]);
  return (
    <MarketplaceShell title={tx("Property details", "प्रॉपर्टी विवरण")} back showDock={false}
      headerContent={p && userId && userRole !== "admin" ? (
        <Button title={tx("Report listing", "लिस्टिंग की रिपोर्ट करें")} icon="flag" secondary
          onPress={() => router.push({ pathname: "/support", params: { referenceKind: "property", referenceId: String(p._id) } })} />
      ) : undefined}
      footer={p && (
        <View style={{ gap: 8 }}>
          {Boolean(userId && (userRole === "user" || userRole === "agent") && !termsAcceptedAt) && (
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: termsConfirmed }}
              onPress={() => setTermsConfirmed((v) => !v)}
              style={[s.row, { alignItems: "flex-start", gap: 8, backgroundColor: "#FFFBEB", padding: 8, borderRadius: 10 }]}
            >
              <Icon name={termsConfirmed ? "check-box" : "check-box-outline-blank"} size={18} color={termsConfirmed ? C.ink : "#64748B"} />
              <Text style={[s.small, { flex: 1, color: C.ink }]}>
                {tx("I accept MalikSe's ", "मैं MalikSe के ")}
                <Text style={{ textDecorationLine: "underline", fontWeight: "700" }} onPress={() => void Linking.openURL(websiteUrl("/terms-and-conditions")).catch(() => { })}>
                  {tx("Terms & Conditions", "नियम एवं शर्तें")}
                </Text>
                {tx(" before messaging or making an offer.", " संदेश या ऑफ़र से पहले स्वीकार करता/करती हूँ।")}
              </Text>
            </Pressable>
          )}
          <View style={s.between}>
            <Text style={s.price}>{money(p.price, language)}</Text>
            <Button
              title={tx("Chat with team", "टीम से चैट करें")}
              icon="chat-bubble-outline"
              disabled={action.busy || Boolean(userId && (userRole === "user" || userRole === "agent") && !termsAcceptedAt && !termsConfirmed)}
              onPress={() => contact()}
            />
          </View>
        </View>
      )}
    >
      <ErrorBox text={feed.error || action.error || wishlist.error} />
      {feed.loading && <ActivityIndicator />}
      {p && (
        <>
          <View
            style={{
              width: "100%",
              aspectRatio: frameAspectRatio,
              maxHeight: windowWidth < 600 ? 440 : 480,
              borderRadius: 24,
              overflow: "hidden",
              backgroundColor: "#EAE6DC",
              position: "relative",
            }}
          >
            <PropertyImage
              source={photos.length ? { uri: photos[activePhoto] } : resolvePropertyPhotoSource(p)}
              fallbackSource={getFallbackPropertyPhotoSource(p, activePhoto)}
              isPublic={(!p.status || p.status === "verified") && !p.reservedDealId}
              thumbnailWidth={1200}
              style={[StyleSheet.absoluteFill, { width: "100%", height: "100%" }]}
              resizeMode={isExtremeAspect ? "contain" : "cover"}
              onAspectRatio={(ratio) =>
                setPhotoRatios((prev) =>
                  prev[activePhotoKey] === ratio ? prev : { ...prev, [activePhotoKey]: ratio }
                )
              }
            />
            {photos.length > 0 && <Text style={s.photoCounter}>{activePhoto + 1} / {photos.length} {tx("photos", "फ़ोटो")}</Text>}
            <View style={s.imageTags}>
              {p.listingSource === "malikse" ? (
                <Tag style={{ backgroundColor: "#14263E" }}>
                  <Text style={{ color: "#FCC61C", fontWeight: "800" }}>{tx("Official MalikSe", "आधिकारिक MalikSe")}</Text>
                </Tag>
              ) : p.listingSource === "agent" ? (
                <Tag style={{ backgroundColor: "#E6F0FD" }}>
                  <Text style={{ color: "#1F5FBF", fontWeight: "800" }}>
                    {tx("Posted by Agent", "एजेंट लिस्टिंग")}
                  </Text>
                </Tag>
              ) : (
                <Tag green>{tx("✓ MalikSe Reviewed", "✓ MalikSe समीक्षित")}</Tag>
              )}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={saved ? tx("Remove from wishlist", "पसंदीदा से हटाएं") : tx("Save property", "पसंदीदा में सेव करें")}
              accessibilityState={{ selected: saved }}
              disabled={action.busy || wishlist.loading}
              style={[s.heartBtn, s.gallerySave, saved && { backgroundColor: C.sun }]}
              onPress={() => {
                if (!gate() || typeof id !== "string") return;
                void action.run(async () => {
                  const result = await userService.toggleWishlist(id);
                  wishlist.setData(result);
                  if (result.isWishlisted) {
                    void api.post(`/recommendations/${id}/activity`, { kind: "save" }).catch(() => { });
                  }
                });
              }}
            >
              <Icon name={saved ? "favorite" : "favorite-border"} size={19} />
            </Pressable>
          </View>
          {photos.length > 1 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {photos.map((uri, index) => (
                <Pressable key={`${uri}-${index}`} accessibilityRole="button"
                  accessibilityLabel={tx(`View photo ${index + 1}`, `फ़ोटो ${index + 1} देखें`)}
                  accessibilityState={{ selected: index === activePhoto }}
                  onPress={() => setGalleryIndex(index)} style={[s.galleryThumb, index === activePhoto && { borderColor: C.sun }]}>
                  <PropertyImage
                    source={{ uri }}
                    fallbackSource={getFallbackPropertyPhotoSource(p, index)}
                    isPublic={(!p.status || p.status === "verified") && !p.reservedDealId}
                    thumbnailWidth={240}
                    style={[StyleSheet.absoluteFill, { width: "100%", height: "100%" }]}
                    resizeMode="cover"
                  />
                </Pressable>
              ))}
            </ScrollView>
          )}
          <View style={s.panel}>
            <Text style={[s.price, { fontSize: 22, lineHeight: 28 }]}>{money(p.price, language)}</Text>
            <Text style={s.h1}>{label(p, language)}</Text>
            <Text style={s.muted}>
              ⌖ {p.location?.district}, {p.location?.state}
            </Text>
            <View style={s.wrap}>
              <Tag>{localizePropertyType(p.type, language)}</Tag>
              <Tag>{p.sellableArea} {tx("sq ft", "वर्गफ़ीट")}</Tag>
              <Tag>{p.negotiable ? tx("Negotiable", "बातचीत योग्य") : tx("Fixed price", "तय कीमत")}</Tag>
            </View>
          </View>
          {(checks.length > 0 || p?.badges?.fullyVerified || p?.listingSource === "agent" || p?.listingSource === "malikse") && <View style={[s.panel, p.listingSource === "agent" ? { backgroundColor: "#FFFDF5", borderWidth: 1, borderColor: "#EBD7A7", borderLeftWidth: 4, borderLeftColor: "#D9730D" } : p.listingSource === "malikse" ? { backgroundColor: "#F3FAF6", borderWidth: 1, borderColor: "#C6E8D4", borderLeftWidth: 4, borderLeftColor: "#1C7C4D" } : s.kycSummary]}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: p.listingSource === "agent" || p.listingSource === "malikse" ? true : internalReviewExpanded }}
              onPress={() => {
                if (p.listingSource !== "agent" && p.listingSource !== "malikse") setInternalReviewExpanded((value) => !value);
              }}
              style={[s.row, { justifyContent: "space-between" }]}
            >
              <Text style={[s.h2, p.listingSource === "agent" && { color: "#8A5D00" }, p.listingSource === "malikse" && { color: "#0B6E32" }]}>
                {p.listingSource === "malikse"
                  ? tx("Verified by MalikSe Team", "MalikSe टीम द्वारा सत्यापित")
                  : p.listingSource === "agent"
                    ? tx("Agent Listing · Please Verify", "एजेंट लिस्टिंग · कृपया स्वयं जाँचें")
                    : tx("Verified by MalikSe", "MalikSe द्वारा सत्यापित")}
              </Text>
              {p.listingSource !== "agent" && p.listingSource !== "malikse" && (
                <Icon name={internalReviewExpanded ? "expand-less" : "expand-more"} size={22} color={C.ink} />
              )}
            </Pressable>
            {(internalReviewExpanded || p.listingSource === "agent" || p.listingSource === "malikse") && <>
            {p.listingSource !== "agent" && p.listingSource !== "malikse" ? checks.map(([key, title]) => (
              <View key={key} style={s.row}><Icon name="check-circle" size={19} color={C.green} /><Text style={s.body}>{title}</Text></View>
            )) : null}
            <Text style={[s.small, p.listingSource === "malikse" && { color: "#0B6E32" }]}>
              {p.listingSource === "malikse"
                ? tx(
                    "This property is verified and listed directly by the MalikSe Team.",
                    "यह प्रॉपर्टी MalikSe टीम द्वारा सत्यापित और सीधे प्रकाशित है।"
                  )
                : p.listingSource === "agent"
                  ? tx(
                      "This property is posted directly by an independent agent, not verified by MalikSe. MalikSe is not responsible for agent-listed properties. Please visit the site and verify all property details and original documents yourself before making any decision.",
                      "यह प्रॉपर्टी एक स्वतंत्र एजेंट द्वारा सीधे पोस्ट की गई है, इसे MalikSe ने सत्यापित नहीं किया है। एजेंट की प्रॉपर्टी के लिए MalikSe ज़िम्मेदार नहीं है। कृपया कोई भी निर्णय लेने से पहले मौके पर जाकर सभी जानकारी और मूल दस्तावेज़ स्वयं जाँच लें।"
                    )
                  : tx(
                      "Every property posted by an owner is fully verified by the MalikSe Advisor & Verifier team before going live. Buyers are advised to independently confirm original legal title documents before any transaction.",
                      "मालिक द्वारा पोस्ट की गई हर प्रॉपर्टी प्रकाशन से पहले MalikSe एडवाइजर और वेरिफायर टीम द्वारा पूरी तरह जाँची और सत्यापित की जाती है। किसी भी लेन-देन से पहले खरीदार मूल कानूनी दस्तावेज़ स्वतंत्र रूप से ज़रूर जाँच लें।"
                    )}
            </Text>
            </>}
          </View>}
          <View style={s.panel}>
            <Text style={s.h2}>{tx("About", "परिचय")}</Text>
            <View style={s.wrap}>
              {[
                [tx("Total area", "कुल क्षेत्रफल"), `${p.totalArea} ${tx("sq ft", "वर्गफ़ीट")}`],
                [tx("Sellable area", "बिक्री क्षेत्रफल"), `${p.sellableArea} ${tx("sq ft", "वर्गफ़ीट")}`],
                [
                  tx("Possession", "कब्ज़ा स्थिति"),
                  p.disclosures?.possessionStatus || tx("Not specified", "दर्ज नहीं"),
                ],
                [
                  tx("Road width", "सड़क की चौड़ाई"),
                  p.roadWidth ? `${p.roadWidth} ${tx("ft", "फीट")}` : tx("Not specified", "दर्ज नहीं"),
                ],
              ].map(([key, value]) => (
                <View key={key} style={s.spec}>
                  <Text style={s.small}>{key}</Text>
                  <Text style={s.cardTitle}>{value}</Text>
                </View>
              ))}
            </View>
            <Text style={s.muted}>
              {p.description ||
                tx("Contact the assigned team for more details about this property.", "इस प्रॉपर्टी की अधिक जानकारी के लिए जुड़ी हुई टीम से संपर्क करें।")}
            </Text>
          </View>
          <View style={s.panel}>
            <View style={s.row}>
              <Icon name="support-agent" size={36} />
              <View style={{ flex: 1 }}>
                <Text style={s.h2}>{tx("Your property team", "आपकी प्रॉपर्टी टीम")}</Text>
                <Text style={s.muted}>
                  {tx(
                    "An Advisor or Verifier checks submitted listing details, coordinates site visits where applicable, and assists with negotiation.",
                    "एडवाइज़र या वेरिफायर जमा विवरण जांचते हैं, जहां लागू हो वहां साइट दौरा तय करते हैं और बातचीत में मदद करते हैं।"
                  )}
                </Text>
              </View>
            </View>
          </View>
          <View style={s.panel}>
            <Text style={s.h2}>{tx("Location", "लोकेशन")}</Text>
            <Text style={s.small}>{tx("Pins and outlines are approximate and do not establish legal boundaries.", "पिन और रूपरेखा अनुमानित हैं। इनसे कानूनी सीमा तय नहीं होती।")}</Text>
            <View style={s.map}><VerifiedPropertyMap properties={[p]} fixedPreview onSelect={() => { }} /></View>
            {validParcelPoint(p.location) ? (
              <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={tx("Get directions in Google Maps", "Google Maps में रास्ता देखें")}
                  style={({ pressed }) => [
                    {
                      flex: 1.2,
                      minHeight: 46,
                      paddingHorizontal: 14,
                      borderRadius: 999,
                      backgroundColor: C.ink,
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 7,
                    },
                    pressed && { opacity: 0.88 },
                  ]}
                  onPress={() => {
                    const url = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${p.location.lat},${p.location.lng}`)}&travelmode=driving&dir_action=navigate`;
                    void action.run(() => Linking.openURL(url));
                  }}
                >
                  <Icon name="directions" size={19} color={C.sun} />
                  <Text style={{ color: C.sun, fontWeight: "800", fontSize: 13.5 }} numberOfLines={1}>
                    {tx("Get Directions", "रास्ता देखें")}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={tx("Open pin in Google Maps", "Google Maps में पिन खोलें")}
                  style={({ pressed }) => [
                    {
                      flex: 1,
                      minHeight: 46,
                      paddingHorizontal: 12,
                      borderRadius: 999,
                      backgroundColor: C.bg,
                      borderWidth: 1,
                      borderColor: C.line,
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 6,
                    },
                    pressed && { opacity: 0.88 },
                  ]}
                  onPress={() => {
                    const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.location.lat},${p.location.lng}`)}`;
                    void action.run(() => Linking.openURL(url));
                  }}
                >
                  <Icon name="map" size={18} color={C.ink} />
                  <Text style={{ color: C.ink, fontWeight: "700", fontSize: 13.5 }} numberOfLines={1}>
                    {tx("Open in Maps", "मैप में खोलें")}
                  </Text>
                </Pressable>
              </View>
            ) : (
              <Text style={[s.small, { marginTop: 10 }]}>
                {tx("Exact map coordinates are not available for this listing yet.", "इस लिस्टिंग के लिए सटीक मैप लोकेशन अभी उपलब्ध नहीं है।")}
              </Text>
            )}
            {p.status === "verified" && (
              <View style={{ marginTop: 12, padding: 14, borderRadius: 16, backgroundColor: C.bg, borderWidth: 1, borderColor: C.line, gap: 10 }}>
                <View style={s.row}>
                  <Icon name="pin-drop" size={22} color={C.ink} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.cardTitle}>
                      {tx("Verify physical location on-site", "मौके पर जाकर लोकेशन सत्यापित करें")}
                    </Text>
                    <Text style={s.small}>
                      {tx(
                        "Book a site visit (06:00 AM – 06:00 PM IST) with your assigned Advisor. KYC verification required.",
                        "अपनी असाइन की गई टीम के साथ सुबह 06:00 से शाम 06:00 IST के बीच साइट विज़िट बुक करें (KYC ज़रूरी)।"
                      )}
                    </Text>
                  </View>
                </View>
                <Button
                  title={tx("Book Site Visit", "साइट विज़िट बुक करें")}
                  onPress={() => setVisitModalOpen(true)}
                />
              </View>
            )}
          </View>
          {p && (
            <SiteVisitBookingModal
              visible={visitModalOpen}
              propertyId={String(p._id || id)}
              propertyTitle={label(p, language)}
              propertyLocation={`${p.location?.district || ""}, ${p.location?.state || ""}`}
              onClose={() => setVisitModalOpen(false)}
            />
          )}
          <View style={s.panel}>
            <Text style={s.h2}>{tx("Make an offer", "ऑफ़र भेजें")}</Text>
            <Text style={s.muted}>
              {tx(
                "Your offer goes privately to the assigned Advisor or Verifier. Approved KYC is required.",
                "आपका ऑफ़र सीधे जुड़ी हुई टीम के पास जाता है। इसके लिए KYC मंज़ूर होना ज़रूरी है।"
              )}
            </Text>
            <Field
              title={tx("Offer amount (₹)", "ऑफ़र राशि (₹)")}
              fill={false}
              numeric
              value={amount}
              onChangeText={setAmount}
            />
            <Field
              title={tx("Message", "संदेश")}
              fill={false}
              value={message}
              onChangeText={setMessage}
              multiline
            />
            {Boolean(userId && (userRole === "user" || userRole === "agent") && !termsAcceptedAt) && (
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: termsConfirmed }}
                onPress={() => setTermsConfirmed((v) => !v)}
                style={[s.row, { alignItems: "flex-start", gap: 8, paddingVertical: 6 }]}
              >
                <Icon name={termsConfirmed ? "check-box" : "check-box-outline-blank"} size={20} color={termsConfirmed ? C.ink : "#64748B"} />
                <Text style={[s.muted, { flex: 1 }]}>
                  {tx("I agree to MalikSe's ", "मैं MalikSe की ")}
                  <Text style={{ textDecorationLine: "underline", fontWeight: "700", color: C.ink }} onPress={() => void Linking.openURL(websiteUrl("/terms-and-conditions")).catch(() => { })}>
                    {tx("Terms & Conditions", "नियम एवं शर्तें")}
                  </Text>
                  {tx(" before messaging.", " संदेश भेजने से पहले स्वीकार करता/करती हूँ।")}
                </Text>
              </Pressable>
            )}
            <Button
              title={tx("Send offer", "ऑफ़र भेजें")}
              disabled={action.busy || !Number(amount) || Number(amount) <= 0 || Boolean(userId && (userRole === "user" || userRole === "agent") && !termsAcceptedAt && !termsConfirmed)}
              onPress={() => contact(true)}
            />
          </View>
          <GovernmentDisclaimerCard compact includeSurveySource />
        </>
      )}
    </MarketplaceShell>
  );
}


export function DealScreen() {
  const { language, tx } = useL();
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
    <MarketplaceShell title={tx("Offer & deal", "ऑफ़र और डील")} back>
      <Protected>
        <ErrorBox text={feed.error || action.error} />
        {d && (
          <View style={s.panel}>
            <Tag>{localizeDealStatus(d.status, language)}</Tag>
            <Text style={s.h2}>{d.propertyId?.title || tx("Property deal", "प्रॉपर्टी डील")}</Text>
            <Text style={s.price}>
              {money(d.counterAmount || d.offerAmount, language)}
            </Text>
            <SellerCommissionNotice price={Number(d.counterAmount || d.offerAmount)} />
            <Text style={s.muted}>
              {tx("Assigned staff:", "नियुक्त स्टाफ:")} {d.staffId?.name || tx("Property team", "प्रॉपर्टी टीम")}
            </Text>
            {staff && ["offered", "countered"].includes(d.status) && (
              <>
                <Field
                  title={tx("Counteroffer amount (₹)", "नया प्रस्ताव राशि (₹)")}
                  value={counter}
                  onChangeText={setCounter}
                  numeric
                />
                <View style={s.wrap}>
                  <Button
                    title={tx("Accept & reserve", "स्वीकार करें और बुक करें")}
                    disabled={action.busy || ownProposal}
                    onPress={() => update("accepted")}
                  />
                  <Button
                    secondary
                    title={tx("Reject offer", "ऑफ़र अस्वीकार करें")}
                    disabled={action.busy}
                    onPress={() => update("rejected")}
                  />
                  <Button
                    secondary
                    title={tx("Send counteroffer", "नया प्रस्ताव भेजें")}
                    disabled={action.busy || Number(counter) <= 0 || !counter}
                    onPress={() => update("countered")}
                  />
                </View>
              </>
            )}
            {!staff && d.status === "countered" && (
              <View style={s.wrap}>
                <Button
                  title={tx("Accept counteroffer", "नया प्रस्ताव स्वीकार करें")}
                  disabled={action.busy || ownProposal}
                  onPress={() => update("accepted")}
                />
                <Button
                  secondary
                  title={tx("Reject counteroffer", "नया प्रस्ताव अस्वीकार करें")}
                  onPress={() => update("rejected")}
                />
              </View>
            )}
            {!staff && d.status === "countered" && (
              <View style={s.panel}>
                <Field
                  title={tx("Your revised offer (₹)", "आपका नया ऑफ़र (₹)")}
                  value={counter}
                  onChangeText={setCounter}
                  numeric
                />
                <Button
                  title={tx("Send revised offer", "संशोधित ऑफ़र भेजें")}
                  disabled={action.busy || !counter || Number(counter) <= 0}
                  onPress={() => update("countered")}
                />
              </View>
            )}
            {["offered", "countered", "accepted", "token_paid"].includes(
              d.status,
            ) && (
                <Button
                  title={tx("Cancel offer / reservation", "ऑफ़र / बुकिंग रद्द करें")}
                  secondary
                  disabled={action.busy}
                  onPress={() => update("cancelled")}
                />
              )}
            {staff && ["accepted", "token_paid"].includes(d.status) && (
              <View style={s.panel}>
                <Text style={s.cardTitle}>{tx("Confirm the completed sale", "पूरी हुई बिक्री की पुष्टि करें")}</Text>
                <Text style={s.muted}>
                  {tx(
                    "Only confirm once the deal is complete. This removes the property from the marketplace and closes competing offers.",
                    "जब सौदा पूरा हो जाए तभी पुष्टि करें। इससे प्रॉपर्टी बाज़ार से हट जाएगी और बाकी ऑफ़र बंद हो जाएंगे।"
                  )}
                </Text>
                <Button
                  title={
                    confirm
                      ? tx("Confirm sale and mark sold", "बिक्री पक्की करें")
                      : tx("Close completed deal", "पूरी हुई डील बंद करें")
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
                <Text style={s.cardTitle}>{localizeDealStatus(h.status, language)}</Text>
                <Text style={s.small}>
                  {formatAppDate(h.at, language, true)}
                  {h.amount ? " · " + money(h.amount, language) : ""}
                </Text>
              </View>
            ))}
          </View>
        )}
      </Protected>
    </MarketplaceShell>
  );
}
function PostSection({ number, title, children }: { number?: number; title: string; children: React.ReactNode }) {
  return (
    <View style={[s.panel, s.postSection]}>
      <View style={s.row}>
        {number != null && <View style={s.postSectionNumber}><Text style={s.postSectionNumberText}>{number}</Text></View>}
        <Text accessibilityRole="header" style={[s.h2, { flex: 1 }]}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

const postDocumentOptions = [
  { type: "Registry", titleEn: "Sale deed / title documents", titleHi: "रजिस्ट्री / मालिकाना कागज़", subEn: "Optional", subHi: "वैकल्पिक" },
  { type: "Utility or Tax Bill", titleEn: "Electricity or tax bill", titleHi: "बिजली बिल या रसीद", subEn: "Optional", subHi: "वैकल्पिक" },
] as const;
type PostDocumentType = (typeof postDocumentOptions)[number]["type"];
type PostDocument = { asset: DocumentPicker.DocumentPickerAsset; type: PostDocumentType };
type SubmitProgressState = {
  stageIndex: 0 | 1 | 2 | 3;
  title: string;
  detail: string;
  percent: number;
};

export function PostScreen() {
  const { language, tx } = useL();
  const router = useRouter(),
    params = useLocalSearchParams(),
    user = useAuthStore((x) => x.user),
    [draftId, setDraftId] = useState(String(params.id || "")),
    [referenceCode, setReferenceCode] = useState(""),
    [showCoordinates, setShowCoordinates] = useState(false),
    [parcelFocus, setParcelFocus] = useState<MapFocus>(),
    [step, setStep] = useState(1),
    [done, setDone] = useState(false),
    [directPublished, setDirectPublished] = useState(false),
    [consent, setConsent] = useState(false),
    [reviewLinkError, setReviewLinkError] = useState(false),
    [submitStage, setSubmitStage] = useState<SubmitProgressState | null>(null),
    [points, setPoints] = useState<LatLngPoint[]>([]),
    [photos, setPhotos] = useState<DocumentPicker.DocumentPickerAsset[]>([]),
    [documents, setDocuments] = useState<PostDocument[]>([]),
    [form, setForm] = useState<any>({
      title: "",
      description: "",
      streetAddress: "",
      type: "flat",
      state: "",
      district: "",
      block: "",
      pincode: "",
      lat: "",
      lng: "",
      price: "",
      totalArea: "",
      sellableArea: "",
      boundary: "",
      roadWidth: "",
      requestedAdvisorId: "",
      negotiable: true,
      hasLoan: false,
      hasDispute: false,
      possessionStatus: "With Owner",
      media: { photos: [], videos: [] },
    }),
    action = useAction();
  const [advisorLookup, setAdvisorStatus] = useState<{ advisorId?: string; loading: boolean; valid?: boolean; name?: string; message?: string }>({ loading: false });
  const isDirectPublisher = user?.role === "agent" || user?.role === "malikse";
  const canPost = Boolean(
    user && (user.role === "malikse" || ((user.role === "user" || user.role === "agent") && approved(user)))
  );

  const advisorId = form.requestedAdvisorId?.trim();
  const advisorStatus = advisorLookup.advisorId === advisorId
    ? advisorLookup
    : { loading: Boolean(advisorId) };

  useEffect(() => {
    if (!canPost || !advisorId) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setAdvisorStatus({ advisorId, loading: true });
      try {
        const res = await api.get(`/properties/advisor-lookup/${encodeURIComponent(advisorId)}`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (res.data?.valid) {
          setAdvisorStatus({ advisorId, loading: false, valid: true, name: res.data.advisor?.name });
        } else {
          setAdvisorStatus({ advisorId, loading: false, valid: false, message: res.data?.message || localizeTx(useLanguageStore.getState().language, "Advisor not found.", "एडवाइज़र नहीं मिला।") });
        }
      } catch (err: any) {
        if (controller.signal.aborted) return;
        setAdvisorStatus({
          advisorId,
          loading: false,
          valid: false,
          message: err?.response?.data?.message || localizeTx(useLanguageStore.getState().language, "Advisor not found. Leave blank to auto-assign.", "एडवाइज़र नहीं मिला। अपने आप टीम जुड़ने के लिए इसे खाली छोड़ दें।"),
        });
      }
    }, 400);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [canPost, advisorId]);

  const clearActionError = action.clearError;
  useEffect(() => {
    clearActionError();
  }, [step, done, clearActionError]);

  const onAdvisorIdChange = (text: string) => {
    clearActionError();
    let clean = text.trim().toUpperCase();
    if (/^[1-9][0-9]{5}$/.test(clean)) {
      clean = `ADV-${clean}`;
    } else if (/^ADV[1-9][0-9]{5}$/.test(clean)) {
      clean = `ADV-${clean.slice(3)}`;
    }
    setForm((f: any) => ({ ...f, requestedAdvisorId: clean }));
  };

  const set = (key: string) => (value: any) => {
    clearActionError();
    setForm((f: any) => ({ ...f, [key]: value }));
  };

  const onParcelChange = useCallback((next: LatLngPoint[]) => {
    setPoints(prev => {
      if (prev.length !== next.length) clearActionError();
      return next;
    });
    if (next.length) {
      setForm((f: any) => f.lat && f.lng ? f : ({
        ...f,
        lat: String(next[0].lat),
        lng: String(next[0].lng),
      }));
    }
  }, [clearActionError]);
  const setPropertyLocation = useCallback((point: MapPoint) => {
    if (!validParcelPoint(point)) return;
    clearActionError();
    setForm((current: any) => ({ ...current, lat: String(point.lat), lng: String(point.lng) }));
  }, [clearActionError]);
  const formLocation = { lat: Number(form.lat), lng: Number(form.lng) };
  const selectedLocation = form.lat?.trim() && form.lng?.trim() && validParcelPoint(formLocation) ? formLocation : undefined;

  const runAction = action.run;
  const editorUserId = user?.id;
  useEffect(() => {
    if (canPost && params.id && editorUserId)
      void runAction(async () => {
        const p = (await api.get(`/properties/${params.id}/workspace`)).data;
        if (p.referenceCode) setReferenceCode(String(p.referenceCode));
        if (p.parcelPoints && Array.isArray(p.parcelPoints)) {
          setPoints(p.parcelPoints);
        }
        setForm({
          ...p,
          ...p.location,
          ...p.disclosures,
          price: String(p.price),
          totalArea: String(p.totalArea),
          sellableArea: String(p.sellableArea),
          lat: String(p.location.lat),
          lng: String(p.location.lng),
          boundary: p.boundary || "",
          roadWidth: p.roadWidth ? String(p.roadWidth) : "",
          requestedAdvisorId: p.requestedAdvisorCode || p.requestedAdvisorId || "",
        });
      });
  }, [canPost, params.id, editorUserId, runAction]);
  const pick = async (documentType?: PostDocumentType) => {
    const lang = useLanguageStore.getState().language;
    const result = await DocumentPicker.getDocumentAsync({
      type: documentType
        ? ["application/pdf", "image/jpeg", "image/png"]
        : Platform.OS === "web"
          ? ["image/jpeg", "image/png", "image/webp"]
          : ["image/*"],
      multiple: true,
      copyToCacheDirectory: true,
    });
    if (result.canceled || !result.assets?.length) return;
    if (documentType) {
      const retained = documents.filter(document => document.type !== documentType);
      const existingBytes = retained.reduce((sum, item) => sum + (item.asset.size || 0), 0);
      let nextBytes = existingBytes;
      const accepted: PostDocument[] = [];
      for (const asset of result.assets) {
        const mime = (asset.mimeType || "").toLowerCase();
        const name = (asset.name || "").toLowerCase();
        const validType = ["application/pdf", "image/jpeg", "image/jpg", "image/png"].includes(mime) || /\.(pdf|jpe?g|png)$/i.test(name);
        if (!validType) {
          throw new Error(localizeTx(lang, `"${asset.name}" is not supported. Documents must be PDF, JPG/JPEG, or PNG.`, `"${asset.name}" समर्थित नहीं है। कागज़ात केवल PDF, JPG/JPEG या PNG होने चाहिए।`));
        }
        if ((asset.size || 0) > 20 * 1024 * 1024) {
          throw new Error(localizeTx(lang, `"${asset.name}" exceeds the 20 MB per-file document limit.`, `"${asset.name}" 20 MB प्रति फ़ाइल सीमा से बड़ा है।`));
        }
        if (retained.length + accepted.length >= 20) {
          throw new Error(localizeTx(lang, "You can attach up to 20 ownership documents per property.", "प्रति प्रॉपर्टी अधिकतम 20 कागज़ात ही जोड़े जा सकते हैं।"));
        }
        nextBytes += asset.size || 0;
        if (nextBytes > 180 * 1024 * 1024) {
          throw new Error(localizeTx(lang, "Total documents size cannot exceed 180 MB per property.", "सभी कागज़ात का कुल आकार 180 MB से अधिक नहीं हो सकता।"));
        }
        accepted.push({ asset, type: documentType });
      }
      setDocuments([...retained, ...accepted]);
      clearActionError();
      return;
    }
    const existingCount = (form.media?.photos?.length || 0) + photos.length;
    const accepted: DocumentPicker.DocumentPickerAsset[] = [];
    for (const asset of result.assets) {
      const mime = (asset.mimeType || "").toLowerCase();
      const name = (asset.name || "").toLowerCase();
      const validType =
        ["image/jpeg", "image/jpg", "image/png", "image/webp", "image/heic", "image/heif"].includes(mime) ||
        (/\.(jpe?g|png|webp|heic|heif)$/i.test(name)) ||
        (mime.startsWith("image/") && !mime.includes("svg"));
      if (!validType) {
        throw new Error(localizeTx(lang, `"${asset.name}" is not supported. Photos must be JPG/JPEG, PNG, WebP, or HEIC.`, `"${asset.name}" समर्थित नहीं है। फ़ोटो JPG/JPEG, PNG, WebP या HEIC होनी चाहिए।`));
      }
      if ((asset.size || 0) > 25 * 1024 * 1024) {
        throw new Error(localizeTx(lang, `"${asset.name}" exceeds the 25 MB per-photo size limit.`, `"${asset.name}" 25 MB प्रति फ़ोटो सीमा से बड़ा है।`));
      }
      if (existingCount + accepted.length >= 10) {
        throw new Error(localizeTx(lang, "You can upload up to 10 property photos per listing.", "एक लिस्टिंग में अधिकतम 10 फ़ोटो ही जोड़ी जा सकती हैं।"));
      }
      accepted.push(asset);
    }
    setPhotos(current => {
      const unique = new Map([...current, ...accepted].map(asset => [asset.uri, asset]));
      return [...unique.values()].slice(0, Math.max(0, 10 - (form.media?.photos?.length || 0)));
    });
    clearActionError();
  };
  const validateStep = (targetStep: number): string => {
    const lang = useLanguageStore.getState().language;
    if (targetStep === 1) {
      if (!["land", "flat", "house", "shop", "office"].includes(form.type)) {
        return localizeTx(lang, "Select a property type before continuing.", "आगे बढ़ने से पहले प्रॉपर्टी का प्रकार चुनें।");
      }
      const title = String(form.title ?? "").trim();
      if (!title) {
        return localizeTx(lang, "Enter a mandatory Property Title before continuing.", "आगे बढ़ने से पहले प्रॉपर्टी का शीर्षक दर्ज करें।");
      }
      if (title.length > 500) {
        return localizeTx(lang, "Title must be 500 characters or fewer.", "शीर्षक 500 अक्षरों से अधिक नहीं हो सकता।");
      }
      const price = Number(form.price);
      if (!String(form.price ?? "").trim() || !Number.isFinite(price) || price <= 0) {
        return localizeTx(lang, "Enter a valid Price greater than ₹0.", "₹0 से अधिक सही कीमत दर्ज करें।");
      }
      const totalArea = Number(form.totalArea);
      if (!String(form.totalArea ?? "").trim() || !Number.isFinite(totalArea) || totalArea <= 0) {
        return localizeTx(lang, "Enter a valid Total Area greater than 0 sq ft.", "0 से अधिक सही क्षेत्रफल (वर्गफ़ीट) दर्ज करें।");
      }
      if (form.description && String(form.description).length > 10000) {
        return localizeTx(lang, "Description must be 10,000 characters or fewer.", "विवरण 10,000 अक्षरों से अधिक नहीं हो सकता।");
      }
    }
    if (targetStep === 2) {
      const pin = String(form.pincode ?? "").trim();
      if (!/^[1-9]\d{5}$/.test(pin)) {
        return localizeTx(lang, "Enter a valid 6-digit Indian Pincode before continuing.", "आगे बढ़ने से पहले सही 6 अंकों का पिनकोड दर्ज करें।");
      }
      if (!String(form.state ?? "").trim() || !String(form.district ?? "").trim()) {
        return localizeTx(lang, "Enter both State and City / district before continuing.", "आगे बढ़ने से पहले राज्य और शहर / ज़िला दोनों दर्ज करें।");
      }
      const lat = Number(form.lat);
      const lng = Number(form.lng);
      if (!String(form.lat ?? "").trim() || !String(form.lng ?? "").trim() || !Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) {
        return localizeTx(lang, "Set valid GPS coordinates (map pin or Latitude/Longitude) before continuing.", "आगे बढ़ने से पहले नक्शे पर लोकेशन या सही GPS कोऑर्डिनेट सेट करें।");
      }
      if (points.length > 0 && points.length < 3) {
        return localizeTx(lang, "Complete the map boundary with at least 3 points, or clear it.", "सीमा पूरी करने के लिए कम से कम 3 बिंदु चुनें, या इसे साफ़ करें।");
      }
      if (points.length > 500) {
        return localizeTx(lang, "Map boundary cannot exceed 500 points.", "नक्शे की सीमा 500 बिंदुओं से अधिक नहीं हो सकती।");
      }
      if (form.boundary && String(form.boundary).length > 2000) {
        return localizeTx(lang, "Boundary notes must be 2,000 characters or fewer.", "सीमा की जानकारी 2,000 अक्षरों से अधिक नहीं हो सकती।");
      }
      if (String(form.roadWidth ?? "").trim() && (!Number.isFinite(Number(form.roadWidth)) || Number(form.roadWidth) < 0)) {
        return localizeTx(lang, "Road width must be 0 or a positive number.", "सड़क की चौड़ाई 0 या सकारात्मक संख्या होनी चाहिए।");
      }
    }
    if (targetStep === 3) {
      const totalArea = Number(form.totalArea);
      const sellable = Number(String(form.sellableArea ?? "").trim() ? form.sellableArea : form.totalArea);
      if (!Number.isFinite(sellable) || sellable <= 0) {
        return localizeTx(lang, "Enter a valid Sellable Area greater than 0 sq ft.", "0 से अधिक बिक्री क्षेत्रफल (वर्गफ़ीट) दर्ज करें।");
      }
      if (Number.isFinite(totalArea) && sellable > totalArea) {
        return localizeTx(lang, "Sellable area cannot exceed total area.", "बिक्री क्षेत्रफल कुल क्षेत्रफल से अधिक नहीं हो सकता।");
      }
      if (form.possessionStatus && String(form.possessionStatus).length > 200) {
        return localizeTx(lang, "Possession status must be 200 characters or fewer.", "कब्ज़े की स्थिति 200 अक्षरों से कम होनी चाहिए।");
      }
    }
    if (targetStep === 4) {
      const totalPhotos = (form.media?.photos?.length || 0) + photos.length;
      if (totalPhotos < 1) {
        return localizeTx(lang, "Upload at least 1 property photo (JPG/JPEG, PNG, WebP, or HEIC, max 25 MB) before continuing.", "आगे बढ़ने से पहले कम से कम 1 प्रॉपर्टी फ़ोटो (JPG/JPEG, PNG, WebP या HEIC, अधिकतम 25 MB) जोड़ें।");
      }
      if (totalPhotos > 10) {
        return localizeTx(lang, "You can upload up to 10 property photos.", "अधिकतम 10 प्रॉपर्टी फ़ोटो ही जोड़ी जा सकती हैं।");
      }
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
  const uploadKeys = useRef(new Map<string, string>());
  const uploadKey = (uri: string) => {
    if (!uploadKeys.current.has(uri)) uploadKeys.current.set(uri, randomUUID());
    return uploadKeys.current.get(uri)!;
  };
  const submit = () =>
    action.run(async () => {
      const lang = useLanguageStore.getState().language;
      if (!canPost) throw new Error(localizeTx(lang, "A verified client, agent, or MalikSe team account is required to post property.", "प्रॉपर्टी जोड़ने के लिए सत्यापित ग्राहक, एजेंट या MalikSe टीम खाता ज़रूरी है।"));
      for (const sNum of [1, 2, 3, 4]) {
        const err = validateStep(sNum);
        if (err) throw new Error(err);
      }
      if (!consent)
        throw new Error(localizeTx(lang, "Accept the declaration before submitting.", "जमा करने से पहले घोषणा पर सही का निशान लगाएं।"));
      if (points.length > 0 && points.length < 3)
        throw new Error(localizeTx(lang, "Complete the boundary with at least 3 points, or clear it.", "सीमा पूरी करने के लिए कम से कम 3 बिंदु चुनें, या इसे साफ़ करें।"));
      if (!form.lat || !form.lng)
        throw new Error(localizeTx(lang, "Set the property location before submitting.", "जमा करने से पहले नक्शे पर प्रॉपर्टी की लोकेशन सेट करें।"));

      try {
        setSubmitStage({
          stageIndex: 0,
          title: localizeTx(lang, "Saving listing details…", "लिस्टिंग की जानकारी सेव हो रही है…"),
          detail: localizeTx(lang, "Validating property fields and reserving your draft.", "प्रॉपर्टी की जानकारी जांच कर ड्राफ्ट सेव किया जा रहा है।"),
          percent: 15,
        });
        if (user?.role !== "malikse" && !user?.termsAcceptedAt) {
          await userService.acceptTerms();
        }
        const payload = {
          termsAccepted: true,
          title: form.title,
          description: form.description,
          bedrooms: form.bedrooms,
          bathrooms: form.bathrooms,
          furnishing: form.furnishing,
          streetAddress: form.streetAddress,
          type: form.type,
          location: {
            state: form.state,
            district: form.district,
            block: form.block,
            pincode: form.pincode,
            lat: Number(form.lat),
            lng: Number(form.lng),
          },
          price: Number(form.price),
          totalArea: Number(form.totalArea),
          sellableArea: Number(String(form.sellableArea ?? "").trim() || form.totalArea),
          boundary: form.boundary || undefined,
          roadWidth: form.roadWidth ? Number(form.roadWidth) : undefined,
          parcelPoints: points.length ? points : undefined,
          requestedAdvisorId: form.requestedAdvisorId.trim(),
          requestedAdvisorCode: form.requestedAdvisorId.trim(),
          negotiable: form.negotiable,
          disclosures: {
            hasLoan: form.hasLoan,
            hasDispute: form.hasDispute,
            possessionStatus: form.possessionStatus,
          },
          media: form.media,
        };
        let id = draftId;
        if (id) {
          const updatedDraft = (await api.patch(`/properties/${id}`, payload)).data;
          if (updatedDraft?.referenceCode) setReferenceCode(String(updatedDraft.referenceCode));
        } else {
          const created = (await api.post("/properties", payload)).data;
          id = created._id;
          setDraftId(id);
          if (created?.referenceCode) setReferenceCode(String(created.referenceCode));
        }

        const totalPhotos = photos.length;
        for (let idx = 0; idx < totalPhotos; idx++) {
          const asset = photos[idx];
          const pct = Math.round(25 + ((idx + 0.5) / Math.max(1, totalPhotos)) * 45);
          setSubmitStage({
            stageIndex: 1,
            title: localizeTx(lang, "Uploading property photos…", "प्रॉपर्टी के फ़ोटो अपलोड हो रहे हैं…"),
            detail: localizeTx(lang, `Optimizing & uploading photo ${idx + 1} of ${totalPhotos}`, `फ़ोटो ${idx + 1} / ${totalPhotos} ऑप्टिमाइज़ कर अपलोड हो रहा है`),
            percent: pct,
          });
          const prepared = await prepareUpload(asset, false),
            body = new FormData();
          try {
            body.append("uploadId", uploadKey(asset.uri));
            if (Platform.OS === "web")
              body.append("file", prepared.file, prepared.name);
            else body.append("file", prepared.file as any);
            const result = await api.post(`/properties/${id}/photos`, body, {
              headers: { "Content-Type": "multipart/form-data" },
              timeout: 120000,
            });
            setForm((f: any) => ({
              ...f,
              media: { ...f.media, photos: [...f.media.photos, result.data.url] },
            }));
            setPhotos((current) => current.filter((a) => a.uri !== asset.uri));
          } finally {
            prepared.cleanup?.();
          }
        }

        const totalDocs = documents.length;
        for (let idx = 0; idx < totalDocs; idx++) {
          const document = documents[idx];
          const { asset, type } = document;
          const pct = Math.round(72 + ((idx + 0.5) / Math.max(1, totalDocs)) * 20);
          setSubmitStage({
            stageIndex: 2,
            title: localizeTx(lang, "Uploading ownership documents…", "मालिकाना कागज़ात अपलोड हो रहे हैं…"),
            detail: localizeTx(lang, `Encrypting & sending file ${idx + 1} of ${totalDocs}`, `फ़ाइल ${idx + 1} / ${totalDocs} सुरक्षित रूप से भेजी जा रही है`),
            percent: pct,
          });
          const prepared = await prepareUpload(asset, true);
          try {
            await documentService.uploadDocument(id, type, prepared.file, prepared.name, {
              uploadId: uploadKey(`${type}:${asset.uri}`),
              onProgress: () => { },
            });
            setDocuments(current => current.filter(item => item !== document));
          } finally {
            prepared.cleanup?.();
          }
        }

        setSubmitStage({
          stageIndex: 3,
          title: isDirectPublisher
            ? localizeTx(lang, "Publishing listing live…", "लिस्टिंग सीधे प्रकाशित हो रही है…")
            : localizeTx(lang, "Submitting for verification…", "सत्यापन के लिए जमा हो रहा है…"),
          detail: isDirectPublisher
            ? localizeTx(lang, "Finalizing your listing for immediate publication.", "तुरंत प्रकाशन के लिए लिस्टिंग अंतिम की जा रही है।")
            : localizeTx(lang, "Assigning your review queue and finalizing listing.", "समीक्षा कतार में जोड़ा जा रहा है और लिस्टिंग अंतिम हो रही है।"),
          percent: 96,
        });
        const submitRes = await api.post(`/properties/${id}/submit`, { consent: true });
        if (submitRes.data?.referenceCode) setReferenceCode(String(submitRes.data.referenceCode));
        const publishedDirectly = Boolean(submitRes.data?.directPublished) || isDirectPublisher;
        setDirectPublished(publishedDirectly);
        setSubmitStage({
          stageIndex: 3,
          title: publishedDirectly
            ? localizeTx(lang, "Listing published live!", "लिस्टिंग लाइव प्रकाशित हो गई!")
            : localizeTx(lang, "Listing submitted!", "लिस्टिंग जमा हो गई!"),
          detail: localizeTx(lang, "Completed successfully.", "सफलतापूर्वक पूरा हुआ।"),
          percent: 100,
        });
        uploadKeys.current.clear();
        setDone(true);
      } finally {
        setSubmitStage(null);
      }
    });
  if (user?.role === "advisor") {
    return (
      <MarketplaceShell
        title={tx("Post property", "प्रॉपर्टी जोड़ें")}
        subtitle={tx("Review property details and track the status of your assigned listings.", "प्रॉपर्टी की जानकारी जांचें और अपनी लिस्टिंग की स्थिति देखें।")}
        headerContent={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tx("Open Advisor dashboard", "एडवाइज़र डैशबोर्ड खोलें")}
            onPress={() => router.push(dashboardRoutes.advisor)}
            style={({ pressed }) => [s.advisorPostShortcut, pressed && { opacity: 0.8 }]}
          >
            <View style={s.advisorPostIcon}>
              <Icon name="assignment" size={21} color={C.ink} />
            </View>
            <View style={s.advisorPostShortcutCopy}>
              <Text style={s.advisorPostShortcutTitle}>{tx("Assigned listings", "सौंपी गई लिस्टिंग")}</Text>
              <Text style={s.advisorPostShortcutHint}>{tx("Open Advisor dashboard", "एडवाइज़र डैशबोर्ड खोलें")}</Text>
            </View>
            <Icon name="arrow-forward" size={21} color={C.ink} />
          </Pressable>
        }
        back
        dockArtwork
        scrollFooter={() => (
          <View style={[s.postWatermarkFrame, s.advisorPostArtwork]} aria-hidden pointerEvents="none">
            <Image source={require("../assets/images/post_property_watermark.png")}
              style={s.watermarkImage} resizeMode="contain" accessible={false} />
          </View>
        )}
      >
        <View style={[s.card, s.advisorPostCard]}>
          <Text accessibilityRole="header" style={s.advisorPostTitle}>{tx("Who can post a property?", "प्रॉपर्टी कौन जोड़ सकता है?")}</Text>
          <Text style={s.advisorPostDescription}>{tx("New listings are created by verified buyer or seller accounts.", "नई प्रॉपर्टी सत्यापित खरीदार या विक्रेता खाते से जोड़ी जाती है।")}</Text>
        </View>
      </MarketplaceShell>
    );
  }
  if (user && !["user", "agent", "malikse"].includes(user.role)) {
    const isAdmin = user.role === "admin";
    const staffMeta = isAdmin
      ? {
        subtitle: tx(
          "Sellers submit properties here; use your admin console to assign reviewers and approve listings.",
          "यहाँ विक्रेता प्रॉपर्टी जोड़ते हैं; आप एडमिन पैनल से समीक्षक चुनने और मंज़ूरी का काम संभालते हैं।"
        ),
        shortcutIcon: "fact-check" as const,
        shortcutTitle: tx("Verification queue", "सत्यापन कतार"),
        shortcutHint: tx("Assign advisors and review listing approvals", "एडवाइज़र जोड़ें और पेंडिंग व मंज़ूर प्रॉपर्टी देखें"),
        shortcutRoute: "/admin/properties",
        roleBadge: tx("Admin access", "एडमिन एक्सेस"),
        badgeIcon: "admin-panel-settings" as const,
        cardTitle: tx("Seller accounts create listings", "प्रॉपर्टी जोड़ने के लिए विक्रेता खाता चाहिए"),
        cardBody: tx(
          "Only verified customer accounts can submit property listings so ownership details stay accurate before publishing.",
          "प्रकाशन से पहले मालिकाना जानकारी सही रखने के लिए नई प्रॉपर्टी केवल सत्यापित ग्राहक खाते से ही जोड़ी जा सकती है।"
        ),
        highlights: [
          {
            icon: "fact-check" as const,
            text: tx(
              "Assign advisors, check documents, and approve listings",
              "एडवाइज़र नियुक्त करें, दस्तावेज़ जांचें और सही प्रॉपर्टी प्रकाशित करें"
            ),
          },
          {
            icon: "person-outline" as const,
            text: tx(
              "Switch to a verified customer account if you need to test posting",
              "लिस्टिंग जोड़कर देखने के लिए सत्यापित ग्राहक खाते से साइन इन करें"
            ),
          },
        ],
        primaryTitle: tx("Admin dashboard", "एडमिन डैशबोर्ड"),
        primaryRoute: dashboardRoutes.admin,
        secondaryTitle: tx("Manage users", "यूज़र खाते"),
        secondaryRoute: "/admin/users",
      }
      : {
        subtitle: tx(
          "Review submitted listings and complete your assigned inspections.",
          "जमा की गई लिस्टिंग देखें और सौंपी गई जाँच पूरी करें।"
        ),
        shortcutIcon: "verified-user" as const,
        shortcutTitle: tx("Assigned reviews", "सौंपी गई जांचें"),
        shortcutHint: tx("Open Verifier dashboard", "वेरिफायर डैशबोर्ड खोलें"),
        shortcutRoute: dashboardRoutes.verifier,
        roleBadge: tx("Verifier access", "वेरिफायर एक्सेस"),
        badgeIcon: "verified-user" as const,
        cardTitle: tx("Seller accounts create listings", "प्रॉपर्टी जोड़ने के लिए विक्रेता खाता चाहिए"),
        cardBody: tx(
          "New listings are submitted by verified customer accounts before reaching your verification queue.",
          "आपकी जांच कतार में आने से पहले नई प्रॉपर्टी सत्यापित ग्राहक खाते से जोड़ी जाती है।"
        ),
        highlights: [
          {
            icon: "fact-check" as const,
            text: tx(
              "Review documents, site GPS check-ins, and advisor reports",
              "कागज़ात, साइट GPS चेक-इन और एडवाइज़र रिपोर्ट जांचें"
            ),
          },
          {
            icon: "person-outline" as const,
            text: tx(
              "Use a verified customer account to create a new listing",
              "नई प्रॉपर्टी जोड़ने के लिए सत्यापित ग्राहक खाते का उपयोग करें"
            ),
          },
        ],
        primaryTitle: tx("Verifier dashboard", "वेरिफायर डैशबोर्ड"),
        primaryRoute: dashboardRoutes.verifier,
      };
    return (
      <MarketplaceShell
        title={tx("Post property", "प्रॉपर्टी जोड़ें")}
        subtitle={staffMeta.subtitle}
        headerContent={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={staffMeta.shortcutTitle}
            onPress={() => router.push(staffMeta.shortcutRoute as any)}
            style={({ pressed }) => [s.advisorPostShortcut, pressed && { opacity: 0.8 }]}
          >
            <View style={s.advisorPostIcon}>
              <Icon name={staffMeta.shortcutIcon} size={21} color={C.ink} />
            </View>
            <View style={s.advisorPostShortcutCopy}>
              <Text style={s.advisorPostShortcutTitle}>{staffMeta.shortcutTitle}</Text>
              <Text style={s.advisorPostShortcutHint}>{staffMeta.shortcutHint}</Text>
            </View>
            <Icon name="arrow-forward" size={21} color={C.ink} />
          </Pressable>
        }
        back
        dockArtwork
        scrollFooter={() => (
          <View style={[s.postWatermarkFrame, s.staffPostArtwork]} aria-hidden pointerEvents="none">
            <Image
              source={require("../assets/images/post_property_watermark.png")}
              style={s.watermarkImage}
              resizeMode="contain"
              accessible={false}
            />
          </View>
        )}
      >
        <View style={[s.card, s.staffPostCard]}>
          <View style={s.staffPostTop}>
            <View style={s.staffPostBadgeIcon}>
              <Icon name={staffMeta.badgeIcon} size={22} color={C.ink} />
            </View>
            <View style={s.staffRoleChip}>
              <Text style={s.staffRoleChipText}>{staffMeta.roleBadge}</Text>
            </View>
          </View>
          <Text accessibilityRole="header" style={s.advisorPostTitle}>{staffMeta.cardTitle}</Text>
          <Text style={s.advisorPostDescription}>{staffMeta.cardBody}</Text>
          <View style={s.staffPostPoints}>
            {staffMeta.highlights.map(item => (
              <View key={item.icon} style={s.row}>
                <View style={s.postPrepIcon}><Icon name={item.icon} size={18} color={C.ink} /></View>
                <Text style={[s.small, s.staffPostPointText]}>{item.text}</Text>
              </View>
            ))}
          </View>
          <View style={s.staffPostActions}>
            <View style={s.staffPostActionBtn}>
              <Button
                title={staffMeta.primaryTitle}
                onPress={() => router.push(staffMeta.primaryRoute as any)}
              />
            </View>
            {"secondaryRoute" in staffMeta && staffMeta.secondaryRoute && (
              <View style={s.staffPostActionBtn}>
                <Button
                  title={staffMeta.secondaryTitle}
                  secondary
                  onPress={() => router.push(staffMeta.secondaryRoute as any)}
                />
              </View>
            )}
          </View>
        </View>
      </MarketplaceShell>
    );
  }
  return (
    <MarketplaceShell
      title={tx("Post property", "प्रॉपर्टी जोड़ें")}
      subtitle={
        done
          ? directPublished
            ? tx("Your listing is live on MalikSe", "आपकी लिस्टिंग MalikSe पर लाइव है")
            : tx("Your listing has been submitted", "आपकी लिस्टिंग जमा हो गई है")
          : canPost
            ? isDirectPublisher
              ? tx(`Step ${step} of 5 · Direct publish`, `चरण ${step} / 5 · सीधा प्रकाशन`)
              : tx(`Step ${step} of 5 · Private until verified`, `चरण ${step} / 5 · सत्यापन तक निजी रहेगी`)
            : tx("Create a listing for your property on MalikSe.", "MalikSe पर अपनी प्रॉपर्टी बेचने के लिए लिस्टिंग जोड़ें।")
      }
      back={Boolean(user)}
      showDock={!canPost || done}
      scrollEnabled={canPost}
      scrollFooter={!canPost ? () => (
        <View style={s.postWatermarkFrame} aria-hidden pointerEvents="none">
          <Image source={require("../assets/images/post_property_watermark.png")}
            style={s.watermarkImage} resizeMode="contain" accessible={false} />
        </View>
      ) : undefined}
      step={step}
      footer={canPost && !done ? (
        <View style={{ gap: 8 }}>
          <ErrorBox text={action.error} onDismiss={action.clearError} />
          <View style={s.between}>
            <Button
              title={tx("Back", "पीछे")}
              secondary
              disabled={step === 1 || action.busy}
              onPress={() => { action.clearError(); setStep(step - 1); }}
            />
            <Button
              title={
                action.busy
                  ? isDirectPublisher ? tx("Publishing…", "प्रकाशित हो रहा है…") : tx("Submitting…", "जमा हो रहा है…")
                  : step === 5
                    ? isDirectPublisher ? tx("Publish listing live", "प्रॉपर्टी सीधे प्रकाशित करें") : tx("Submit for verification", "जांच के लिए जमा करें")
                    : tx("Continue →", "आगे बढ़ें →")
              }
              disabled={action.busy || (step === 5 && !consent)}
              onPress={() => (step === 5 ? submit() : goToNextStep())}
            />
          </View>
        </View>
      ) : undefined}
      headerContent={canPost && !done ? (
        <View style={s.progress}>
          {[
            tx("Basics", "मूल बातें"),
            tx("Location", "लोकेशन"),
            tx("Details", "विवरण"),
            tx("Uploads", "फ़ोटो/कागज़"),
            tx("Review", "समीक्षा"),
          ].map((label, index) => {
            const number = index + 1;
            const complete = number < step;
            const reached = number <= step;
            return (
              <React.Fragment key={number}>
                {index > 0 && <View style={[s.progressLine, reached && { backgroundColor: C.sun }]} />}
                <View style={s.progressStep} accessibilityLabel={complete ? `${label}, ${tx("completed", "पूरा")}` : label} accessibilityState={{ selected: step === number }}>
                  <View style={[s.progressCircle, reached && s.progressReached]}>
                    {complete ? <Icon name="check" size={17} /> :
                      <Text style={[s.progressNumber, reached && { color: C.ink }]}>{number}</Text>}
                  </View>
                  <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.72} style={[s.progressLabel, reached && { color: C.sun }]}>{label}</Text>
                </View>
              </React.Fragment>
            );
          })}
        </View>
      ) : undefined}
    >
      <Protected kyc guest={{
        title: tx("Add a property", "अपनी प्रॉपर्टी जोड़ना शुरू करें"),
        text: tx("Sign in or create an account to add your property details and submit your listing for verification.", "प्रॉपर्टी की जानकारी जोड़ने और जांच के लिए जमा करने के लिए साइन इन या नया खाता बनाएं।"),
        icon: "real-estate-agent",
      }}>
        {done ? (
          <View style={s.postDoneCard}>
            <View style={s.postDoneIconWrap}>
              <Icon name="verified" size={34} color={C.green} />
            </View>
            <Text style={s.postDoneTitle}>
              {directPublished
                ? tx("Listing published live!", "लिस्टिंग लाइव प्रकाशित हो गई!")
                : tx("Listing submitted for review!", "लिस्टिंग जांच के लिए जमा हो गई!")}
            </Text>
            <Text style={s.postDoneSubtitle}>
              {directPublished
                ? tx(
                    "Your property is now visible to buyers across MalikSe. Buyer chats and offers are coordinated by an assigned Advisor.",
                    "आपकी प्रॉपर्टी अब MalikSe पर खरीदारों के लिए लाइव है। खरीदार चैट और ऑफ़र एक नियुक्त एडवाइज़र द्वारा संभाले जाते हैं।"
                  )
                : tx(
                    "Thank you for listing on MalikSe. Our verification team reviews every submission before it goes live.",
                    "MalikSe पर प्रॉपर्टी जोड़ने के लिए धन्यवाद। हमारी सत्यापन टीम लाइव होने से पहले प्रत्येक लिस्टिंग की जांच करती है।"
                  )}
            </Text>
            {Boolean(form.title?.trim() || draftId) && (
              <View style={s.postDoneMetaBox}>
                {Boolean(form.title?.trim()) && (
                  <Text style={s.postDoneMetaTitle} numberOfLines={2}>{form.title.trim()}</Text>
                )}
                <View style={s.postDoneChipRow}>
                  {Boolean(form.district?.trim()) && (
                    <View style={s.postDoneChip}>
                      <Icon name="place" size={13} color={C.ink} />
                      <Text style={s.postDoneChipText}>{[form.district, form.state].filter(Boolean).join(", ")}</Text>
                    </View>
                  )}
                  {Boolean(referenceCode || draftId) && (
                    <View style={s.postDoneChip}>
                      <Text style={s.postDoneChipText}>{referenceCode || `REF · ${draftId.slice(-6).toUpperCase()}`}</Text>
                    </View>
                  )}
                </View>
              </View>
            )}
            <View style={s.postDoneSteps}>
              <Text style={s.postDoneStepsHeading}>{tx("What happens next", "आगे क्या होगा")}</Text>
              {(directPublished
                ? [
                    {
                      icon: "verified" as const,
                      tone: C.green,
                      bg: "#ECFDF5",
                      line: tx("Your listing is live immediately without review delay", "आपकी लिस्टिंग बिना किसी समीक्षा प्रतीक्षा के तुरंत लाइव है"),
                    },
                    {
                      icon: "support-agent" as const,
                      tone: C.ink,
                      bg: C.sunSoft,
                      line: tx("Buyer chats & offers route to an assigned Advisor", "खरीदार चैट और ऑफ़र नियुक्त एडवाइज़र के पास जाएंगे"),
                    },
                    {
                      icon: "edit" as const,
                      tone: C.ink,
                      bg: C.sunSoft,
                      line: tx("Update details or photos anytime from My Listings", "मेरी लिस्टिंग से कभी भी विवरण या फ़ोटो अपडेट करें"),
                    },
                  ]
                : [
                    {
                      icon: "support-agent" as const,
                      tone: C.ink,
                      bg: C.sunSoft,
                      line: tx("Advisor or Verifier is assigned to your listing", "आपकी लिस्टिंग के लिए एडवाइज़र या वेरिफ़ायर तय होगा"),
                    },
                    {
                      icon: "fact-check" as const,
                      tone: C.ink,
                      bg: C.sunSoft,
                      line: tx("Submitted documents & plot location are reviewed", "जमा कागज़ात और प्लॉट लोकेशन की समीक्षा होगी"),
                    },
                    {
                      icon: "verified" as const,
                      tone: C.green,
                      bg: "#ECFDF5",
                      line: tx("Approved listings go live with an internal review badge", "मंज़ूरी के बाद प्रॉपर्टी आंतरिक समीक्षा बैज के साथ लाइव होगी"),
                    },
                  ]
              ).map((stepItem) => (
                <View key={stepItem.icon} style={s.postDoneStepRow}>
                  <View style={[s.postDoneStepBadge, { backgroundColor: stepItem.bg }]}>
                    <Icon name={stepItem.icon} size={15} color={stepItem.tone} />
                  </View>
                  <Text style={s.postDoneStepText}>{stepItem.line}</Text>
                </View>
              ))}
            </View>
            <View style={{ gap: 10, width: "100%", marginTop: 4 }}>
              <Button
                title={tx("View My Listings", "मेरी लिस्टिंग देखें")}
                icon="list-alt"
                onPress={() => router.replace("/my-properties")}
              />
            </View>
          </View>
        ) : (
          <>
            <Text style={s.small}>
              {tx("* Mandatory fields. Complete each step before continuing.", "* अनिवार्य फ़ील्ड। आगे बढ़ने के लिए प्रत्येक चरण पूरा करें।")}
            </Text>
            {step === 1 && (
              <>
                <PostSection number={1} title={tx("Property type *", "प्रॉपर्टी का प्रकार *")}>
                  <View style={s.postPurpose} accessibilityLabel={tx("Listing purpose", "लिस्टिंग का उद्देश्य")}>
                    <View accessible accessibilityLabel={tx("Sell", "बेचना")} accessibilityState={{ selected: true }}
                      style={[s.postPurposeOption, s.postPurposeSelected]}>
                      <Text style={s.postPurposeText}>{tx("Sell", "बेचें")}</Text>
                    </View>
                    <View accessible accessibilityLabel={tx("Rent out, unavailable", "किराए पर, अभी उपलब्ध नहीं")} accessibilityState={{ disabled: true }}
                      style={s.postPurposeOption}>
                      <Text style={s.postPurposeUnavailable}>{tx("Rent out", "किराए पर")}</Text>
                      <Text style={s.small}>{tx("Unavailable", "उपलब्ध नहीं")}</Text>
                    </View>
                  </View>
                  <View style={s.postTypeGrid}>
                    {[
                      { id: "flat", title: tx("Apartment", "फ्लैट"), icon: "apartment" },
                      { id: "house", title: tx("House", "घर"), icon: "home" },
                      { id: null, title: tx("Villa", "विला"), icon: "park" },
                      { id: "land", title: tx("Plot", "ज़मीन / प्लॉट"), icon: "map" },
                      { id: "shop", title: tx("Commercial", "व्यावसायिक"), icon: "people-outline" },
                      { id: null, title: tx("PG / Room", "PG / कमरा"), icon: "hotel" },
                    ].map(({ id, title, icon }) => {
                      const disabled = id === null;
                      const selected = !disabled && (form.type === id || (id === "shop" && form.type === "office"));
                      return <Pressable
                        key={title}
                        accessibilityRole="button"
                        accessibilityState={{ selected, disabled }}
                        disabled={disabled}
                        style={[s.postTypeTile, selected && s.postTypeTileSelected]}
                        onPress={() => {
                          if (id && !selected) set("type")(id);
                        }}
                      >
                        <Icon name={icon} color={selected ? C.sun : disabled ? C.muted : C.ink} size={26} />
                        <Text style={[s.postTypeLabel, selected && { color: C.sun }, disabled && { color: C.muted }]}>{title}</Text>
                        {disabled && <Text style={s.small}>{tx("Unavailable", "उपलब्ध नहीं")}</Text>}
                      </Pressable>;
                    })}
                  </View>
                  {["shop", "office"].includes(form.type) && (
                    <View style={s.wrap} accessibilityLabel={tx("Commercial property type", "व्यावसायिक प्रॉपर्टी का प्रकार")}>
                      <Button title={tx("Shop", "दुकान")} secondary={form.type !== "shop"} onPress={() => set("type")("shop")} />
                      <Button title={tx("Office", "ऑफिस")} secondary={form.type !== "office"} onPress={() => set("type")("office")} />
                    </View>
                  )}
                </PostSection>
                <PostSection number={2} title={tx("Property details", "प्रॉपर्टी की जानकारी")}>
                  <Field
                    title={tx("Title * (max 500 chars)", "शीर्षक * (अधिकतम 500 अक्षर)")}
                    uppercaseLabel
                    value={form.title}
                    onChangeText={set("title")}
                  />
                  <View style={[s.row, { alignItems: "flex-start" }]}>
                    <Field
                      uppercaseLabel
                      singleLineLabel
                      numeric
                      title={tx("Price (₹) *", "कीमत (₹) *")}
                      placeholder={tx("e.g. 50,00,000", "जैसे 50,00,000")}
                      value={formatIndianCurrencyInput(form.price)}
                      onChangeText={(v: string) => set("price")(stripIndianDigits(v))}
                      helperText={Number(form.price) >= 1000 ? money(Number(form.price), language) : undefined}
                    />
                    <Field
                      uppercaseLabel
                      singleLineLabel
                      numeric
                      title={tx("Total area (sq ft) *", "कुल क्षेत्रफल (वर्गफ़ीट) *")}
                      placeholder={tx("e.g. 1800", "जैसे 1800")}
                      value={form.totalArea}
                      onChangeText={(v: string) => setForm((f: any) => ({ ...f, totalArea: v, sellableArea: (!f.sellableArea || f.sellableArea === f.totalArea) ? v : f.sellableArea }))}
                    />
                  </View>
                  {["flat", "house"].includes(form.type) && <>
                    {[["bedrooms", tx("Bedrooms", "बेडरूम")], ["bathrooms", tx("Bathrooms", "बाथरूम")]].map(([key, title]) => (
                      <View key={key} style={[s.between, s.postCounter]}>
                        <Text style={s.cardTitle}>{title}</Text>
                        <View style={s.row}>
                          <Pressable accessibilityRole="button" accessibilityLabel={tx(`Decrease ${key}`, `${title} कम करें`)} disabled={!form[key]}
                            style={s.postCounterButton} onPress={() => set(key)(Math.max(0, Number(form[key]) - 1))}>
                            <Icon name="remove" size={18} />
                          </Pressable>
                          <Text style={s.postCounterValue}>{form[key] ?? "—"}</Text>
                          <Pressable accessibilityRole="button" accessibilityLabel={tx(`Increase ${key}`, `${title} बढ़ाएं`)} disabled={form[key] >= 99}
                            style={[s.postCounterButton, s.postPurposeSelected]} onPress={() => set(key)(Math.min(99, (form[key] ?? 0) + 1))}>
                            <Icon name="add" color={C.sun} size={18} />
                          </Pressable>
                        </View>
                      </View>
                    ))}
                    <Text style={[s.fieldLabel, s.postFieldLabel]}>{tx("Furnishing", "फर्नीचर स्थिति")}</Text>
                    <View style={s.wrap}>
                      {[
                        { value: "unfurnished", label: tx("Unfurnished", "बिना फर्नीचर") },
                        { value: "semi-furnished", label: tx("Semi-furnished", "आधा फर्नीचर") },
                        { value: "fully furnished", label: tx("Fully furnished", "पूरा फर्नीचर") },
                      ].map(option => {
                        const selected = form.furnishing === option.value;
                        return <Pressable key={option.value} accessibilityRole="button" accessibilityState={{ selected }}
                          onPress={() => set("furnishing")(option.value)}
                          style={[s.typeChip, selected && s.postPurposeSelected]}>
                          <Text style={[s.cardTitle, selected && { color: C.sun }]}>{option.label}</Text>
                        </Pressable>;
                      })}
                    </View>
                  </>}
                  <Field
                    title={tx("Description (optional · max 10,000 chars)", "विवरण (वैकल्पिक · अधिकतम 10,000 अक्षर)")}
                    uppercaseLabel
                    value={form.description}
                    onChangeText={set("description")}
                    multiline
                  />
                </PostSection>
              </>
            )}
            {step === 2 && (
              <>
                <PostSection number={3} title={tx("Location", "लोकेशन")}>
                  <Field uppercaseLabel title={tx("Street address (optional)", "गली / सोसाइटी का पता (वैकल्पिक)")} value={form.streetAddress || ""} onChangeText={set("streetAddress")} />
                  <View style={s.row}>
                    <Field uppercaseLabel title={tx("Locality (optional)", "इलाका / प्रखंड (वैकल्पिक)")} value={form.block} onChangeText={set("block")} />
                    <Field uppercaseLabel numeric title={tx("Pincode * (6 digits)", "पिनकोड * (6 अंक)")} value={form.pincode} onChangeText={set("pincode")} />
                  </View>
                  <View style={s.row}>
                    <Field uppercaseLabel title={tx("State *", "राज्य *")} value={form.state} onChangeText={set("state")} />
                    <Field uppercaseLabel title={tx("City / district *", "शहर / ज़िला *")} value={form.district} onChangeText={set("district")} />
                  </View>
                </PostSection>
                <PostSection title={tx("Map & boundary *", "नक्शा और सीमा *")}>
                  <Text style={s.muted}>{tx("Search for the property area or use optional foreground GPS once when tapped while on site (never tracked in background).", "प्रॉपर्टी का इलाका खोजें या साइट पर होने पर एक बार वैकल्पिक GPS लोकेशन उपयोग करें (बैकग्राउंड में ट्रैक नहीं होती)।")}</Text>
                  <Button secondary title={tx("Use my location", "मेरी लोकेशन लें")} icon="my-location" disabled={action.busy}
                    onPress={() => action.run(async () => {
                      const point = await currentMapLocation();
                      setPropertyLocation(point);
                      setParcelFocus({ ...point, zoom: 17 });
                    })}
                  />
                  <MapParcelPicker initialPoints={points} onParcelChange={onParcelChange} areaSqFt={form.totalArea}
                    locationFocus={parcelFocus} showLocate={false} onLocationSet={setPropertyLocation}
                    selectedLocation={selectedLocation} initialSearch={form.pincode || form.district || ""} />
                  {points.length > 0 && <Text style={s.small}>{points.length} {tx(points.length === 1 ? "corner marked" : "corners marked", "कोने चिह्नित किए गए")}</Text>}
                  <Pressable accessibilityRole="button" accessibilityState={{ expanded: showCoordinates }}
                    style={s.postCoordinates} onPress={() => setShowCoordinates(current => !current)}>
                    <Icon name="place" size={20} />
                    <View style={{ flex: 1 }}>
                      <Text style={s.cardTitle}>{tx("GPS coordinates *", "GPS कोऑर्डिनेट *")}</Text>
                      <Text style={s.small}>{form.lat && form.lng ? tx("Location set · edit manually", "लोकेशन सेट है · चाहें तो बदलें") : tx("Required · tap map or enter coordinates", "अनिवार्य · नक्शे पर चुनें या कोऑर्डिनेट दर्ज करें")}</Text>
                    </View>
                    <Icon name={showCoordinates ? "expand-less" : "expand-more"} size={20} />
                  </Pressable>
                  {showCoordinates && (
                    <View style={s.row}>
                      <Field uppercaseLabel title={tx("Latitude * (-90 to 90)", "अक्षांश * (-90 से 90)")} value={form.lat} onChangeText={set("lat")} numeric />
                      <Field uppercaseLabel title={tx("Longitude * (-180 to 180)", "देशांतर * (-180 से 180)")} value={form.lng} onChangeText={set("lng")} numeric />
                    </View>
                  )}
                  <Field uppercaseLabel title={tx("Boundary notes (optional · max 2,000 chars)", "सीमा की जानकारी (वैकल्पिक · अधिकतम 2,000 अक्षर)")} value={form.boundary} onChangeText={set("boundary")} multiline />
                  <Field uppercaseLabel title={tx("Road width (ft · optional)", "सड़क की चौड़ाई (फीट · वैकल्पिक)")} value={form.roadWidth} onChangeText={set("roadWidth")} numeric />
                </PostSection>
              </>
            )}
            {step === 3 && (
              <PostSection title={tx("More details", "अतिरिक्त जानकारी")}>
                <Field uppercaseLabel numeric title={tx("Sellable area (sq ft) * (≤ total area)", "बिक्री क्षेत्रफल (वर्गफ़ीट) * (≤ कुल क्षेत्रफल)")} value={form.sellableArea} onChangeText={set("sellableArea")} />
                {[
                  ["negotiable", tx("Negotiable price", "कीमत पर बातचीत हो सकती है")],
                  ["hasLoan", tx("Existing loan", "प्रॉपर्टी पर कोई चालू लोन है")],
                  ["hasDispute", tx("Property dispute", "प्रॉपर्टी पर कोई विवाद है")],
                ].map(([key, title]) => (
                  <Pressable
                    key={key}
                    style={s.row}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: form[key] }}
                    onPress={() => set(key)(!form[key])}
                  >
                    <Icon
                      name={form[key] ? "check-box" : "check-box-outline-blank"}
                    />
                    <Text style={s.body}>{title}</Text>
                  </Pressable>
                ))}
                <Field
                  uppercaseLabel
                  title={tx("Possession status", "कब्ज़े की स्थिति")}
                  value={form.possessionStatus}
                  onChangeText={set("possessionStatus")}
                />
              </PostSection>
            )}
            {step === 4 && (() => {
              const savedPhotos: string[] = Array.isArray(form.media?.photos) ? form.media.photos : [];
              const totalPhotoCount = savedPhotos.length + photos.length;
              return (
                <>
                  <PostSection number={4} title={tx("Photos *", "फ़ोटो *")}>
                    <View style={s.postPhotoMetaRow}>
                      <View style={[s.postPhotoCountPill, totalPhotoCount > 0 && s.postPhotoCountActive]}>
                        <Icon name={totalPhotoCount > 0 ? "check-circle" : "photo-library"} size={14} color={totalPhotoCount > 0 ? C.green : C.ink} />
                        <Text style={[s.postPhotoCountText, totalPhotoCount > 0 && { color: C.green }]}>
                          {totalPhotoCount} / 10 {tx("photos", "फ़ोटो")}
                        </Text>
                      </View>
                      <View style={s.postPhotoSizePill}>
                        <Text style={s.postPhotoSizeText}>{tx("Up to 25 MB / photo", "अधिकतम 25 MB / फ़ोटो")}</Text>
                      </View>
                    </View>

                    {totalPhotoCount === 0 ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={tx("Add property photos", "प्रॉपर्टी की फ़ोटो जोड़ें")}
                        disabled={action.busy}
                        style={s.postPhotoDropzone}
                        onPress={() => action.run(() => pick())}
                      >
                        <View style={s.postPhotoDropIcon}>
                          <Icon name="add-a-photo" size={26} color={C.ink} />
                        </View>
                        <Text style={s.postPhotoDropTitle}>
                          {tx("Tap to upload property photos", "प्रॉपर्टी की फ़ोटो चुनने के लिए टैप करें")}
                        </Text>
                        <Text style={s.postPhotoDropSub}>
                          {tx(
                            "1–10 photos · JPG, PNG, WebP or HEIC · First photo appears as your Cover",
                            "1–10 फ़ोटो · JPG, PNG, WebP या HEIC · पहली फ़ोटो मुख्य (कवर) होगी"
                          )}
                        </Text>
                        <View style={s.postPhotoDropCta}>
                          <Icon name="file-upload" size={16} color={C.ink} />
                          <Text style={s.postPhotoDropCtaText}>{tx("Choose Photos", "फ़ोटो चुनें")}</Text>
                        </View>
                      </Pressable>
                    ) : (
                      <View style={s.postTypeGrid}>
                        {savedPhotos.map((uri: string, index: number) => (
                          <View key={uri} style={s.postMediaTile}>
                            <PropertyImage
                              source={{ uri }}
                              fallbackSource={getFallbackPropertyPhotoSource(form, index)}
                              style={s.postMediaImage}
                            />
                            <View style={[s.postPhotoIndexBadge, index === 0 && s.postCoverBadge]}>
                              <Text style={[s.postPhotoIndexText, index === 0 && { color: C.ink }]}>
                                {index === 0 ? tx("★ Cover", "★ मुख्य") : `#${index + 1}`}
                              </Text>
                            </View>
                            <View style={s.postPhotoBottomBar}>
                              <Text style={s.postPhotoBottomText}>{tx("Uploaded", "अपलोडेड")}</Text>
                            </View>
                          </View>
                        ))}
                        {photos.map((photo, index) => {
                          const globalIndex = savedPhotos.length + index;
                          const isCover = globalIndex === 0;
                          const sizeMb = photo.size ? `${(photo.size / 1048576).toFixed(1)} MB` : "";
                          return (
                            <View key={`${photo.uri}-${index}`} style={s.postMediaTile}>
                              <Image source={{ uri: photo.uri }} style={s.postMediaImage} resizeMode="cover" />
                              <View style={[s.postPhotoIndexBadge, isCover && s.postCoverBadge]}>
                                <Text style={[s.postPhotoIndexText, isCover && { color: C.ink }]}>
                                  {isCover ? tx("★ Cover", "★ मुख्य") : `#${globalIndex + 1}`}
                                </Text>
                              </View>
                              <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={`${tx("Remove", "हटाएं")} ${photo.name}`}
                                disabled={action.busy}
                                style={s.postPhotoRemove}
                                onPress={() => {
                                  clearActionError();
                                  uploadKeys.current.delete(photo.uri);
                                  setPhotos(current => current.filter((_, i) => i !== index));
                                }}
                              >
                                <Icon name="close" color="white" size={15} />
                              </Pressable>
                              <View style={s.postPhotoBottomBar}>
                                {Boolean(sizeMb) && <Text style={s.postPhotoBottomText}>{sizeMb}</Text>}
                                {!isCover && savedPhotos.length === 0 && (
                                  <Pressable
                                    accessibilityRole="button"
                                    onPress={() => {
                                      setPhotos(current => {
                                        const chosen = current[index];
                                        if (!chosen) return current;
                                        return [chosen, ...current.filter((_, i) => i !== index)];
                                      });
                                    }}
                                    style={s.postSetCoverBtn}
                                  >
                                    <Text style={s.postSetCoverText}>{tx("Cover", "कवर")}</Text>
                                  </Pressable>
                                )}
                              </View>
                            </View>
                          );
                        })}
                        {totalPhotoCount < 10 && (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={tx("Add more photos", "और फ़ोटो जोड़ें")}
                            style={[s.postMediaTile, s.postMediaAdd]}
                            disabled={action.busy}
                            onPress={() => action.run(() => pick())}
                          >
                            <Icon name="add-a-photo" size={24} color={C.ink} />
                            <Text style={s.postMediaAddTitle}>{tx("Add more", "और जोड़ें")}</Text>
                            <Text style={s.postMediaAddSub}>{`${totalPhotoCount}/10`}</Text>
                          </Pressable>
                        )}
                      </View>
                    )}

                    <Text style={s.muted}>
                      {tx(
                        "Photos are automatically optimized before upload for fast saving on mobile networks.",
                        "मोबाइल नेटवर्क पर तेज़ अपलोड के लिए फ़ोटो अपने आप ऑप्टिमाइज़ हो जाती हैं।"
                      )}
                    </Text>
                  </PostSection>
                  <PostSection number={5} title={tx("Documents (Optional)", "कागज़ात (वैकल्पिक)")}>
                    <Text style={s.small}>
                      {tx("Accepted formats: PDF, JPG, PNG · Max 20 MB per file", "मान्य फ़ॉर्मैट: PDF, JPG, PNG · अधिकतम 20 MB प्रति फ़ाइल")}
                    </Text>

                    {postDocumentOptions.map(({ type, titleEn, titleHi, subEn, subHi }) => {
                      const selected = documents.filter(document => document.type === type);
                      const hasFiles = selected.length > 0;
                      return (
                        <View key={type} style={[s.postDocRow, hasFiles && s.postDocRowSelected]}>
                          <View style={[s.postDocIcon, hasFiles && s.postDocIconSelected]}>
                            <Icon name={hasFiles ? "check-circle" : "description"} size={20} color={hasFiles ? C.green : C.ink} />
                          </View>
                          <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.84} style={s.postDocTitle}>
                              {language === "hi" ? titleHi : titleEn}
                            </Text>
                            {hasFiles ? (
                              selected.map(({ asset }) => (
                                <Text key={asset.uri} style={s.postDocFileText} numberOfLines={1}>
                                  {asset.name}{asset.size != null ? ` · ${(asset.size / 1048576).toFixed(1)} MB` : ""}
                                </Text>
                              ))
                            ) : (
                              <Text style={s.postDocSub} numberOfLines={1}>
                                {language === "hi" ? subHi : subEn}
                              </Text>
                            )}
                          </View>
                          <Pressable
                            accessibilityRole="button"
                            disabled={action.busy}
                            onPress={() => action.run(() => pick(type))}
                            style={({ pressed }) => [
                              s.postDocUploadBtn,
                              hasFiles && s.postDocReplaceBtn,
                              pressed && { opacity: 0.85 },
                            ]}
                          >
                            <Text style={s.postDocUploadText}>
                              {hasFiles ? tx("Replace", "बदलें") : tx("Upload", "अपलोड")}
                            </Text>
                          </Pressable>
                        </View>
                      );
                    })}

                    <View style={s.row}>
                      <Icon name="lock-outline" color={C.muted} size={18} />
                      <Text style={[s.muted, { flex: 1 }]}>
                        {tx("Ownership documents are private and used for verification.", "मालिकाना कागज़ात निजी रहते हैं और केवल सत्यापन के लिए इस्तेमाल होते हैं।")}
                      </Text>
                    </View>
                  </PostSection>
                </>
              );
            })()}
            {step === 5 && (
              <PostSection title={tx("Review & submit", "समीक्षा और जमा करें")}>
                <View style={s.listingReviewSummary}>
                  <View style={s.listingReviewHeader}>
                    <Text accessibilityRole="header" style={[s.cardTitle, s.listingReviewLabel]}>{tx("Listing preview", "लिस्टिंग की झलक")}</Text>
                    <Tag style={s.listingReviewType}>{localizePropertyType(form.type, language)}</Tag>
                  </View>
                  <Text style={[s.price, s.listingReviewTitle]}>{form.title.trim() || tx("Add a listing title", "लिस्टिंग का शीर्षक जोड़ें")}</Text>
                  {[
                    [tx("Price", "कीमत"), Number(form.price) > 0 ? money(Number(form.price), language) : tx("Add price", "कीमत जोड़ें"), 1],
                    [tx("Location", "जगह"), [form.district, form.state].filter((part: string) => part?.trim()).join(", ") || tx("Add location", "जगह जोड़ें"), 2],
                    [tx("Total area", "कुल क्षेत्रफल"), Number(form.totalArea) > 0 ? `${form.totalArea} ${tx("sq ft", "वर्गफ़ीट")}` : tx("Add area", "क्षेत्रफल जोड़ें"), 1],
                    [tx("Photos", "फ़ोटो"), form.media.photos.length + photos.length || tx("Add photos", "फ़ोटो जोड़ें"), 4],
                  ].map(([field, value, editStep]) => (
                    <Pressable
                      key={field}
                      accessibilityRole="button"
                      accessibilityLabel={`${tx("Edit", "बदलें")} ${field}. ${value}`}
                      disabled={action.busy}
                      onPress={() => setStep(Number(editStep))}
                      style={s.listingReviewRow}
                    >
                      <Text style={[s.small, s.listingReviewLabel]}>{field}</Text>
                      <Text style={[s.cardTitle, s.listingReviewValue]}>{value}</Text>
                      <Icon name="chevron-right" color={C.ink} size={18} />
                    </Pressable>
                  ))}
                  {(points.length >= 3 || Boolean(form.boundary)) && (
                    <Text style={s.small}>
                      {points.length >= 3 ? tx("Map boundary marked", "नक्शे पर सीमा चिह्नित") : tx("Boundary", "चौहद्दी")}
                      {form.boundary ? ` · ${form.boundary}` : ""}
                    </Text>
                  )}
                  <Pressable accessibilityRole="button" disabled={action.busy} onPress={() => setStep(1)} style={s.listingReviewEdit}>
                    <Text style={s.link}>{tx("Edit details", "जानकारी बदलें")}</Text>
                  </Pressable>
                </View>
                <Pressable
                  accessibilityRole="link"
                  style={[s.row, s.listingReviewGuide]}
                  onPress={() => {
                    setReviewLinkError(false);
                    void Linking.openURL(websiteUrl(`/listing-review-terms?lang=${language === "hi" ? "hi" : "en"}`))
                      .catch(() => setReviewLinkError(true));
                  }}
                >
                  <Icon name="fact-check" color={C.ink} size={22} />
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={s.cardTitle}>{tx("Listing review terms", "लिस्टिंग समीक्षा की शर्तें")}</Text>
                  </View>
                  <Icon name="open-in-new" color={C.ink} size={18} />
                </Pressable>
                {reviewLinkError && (
                  <ErrorBox text={tx("Could not open the listing review terms. Try again.", "लिस्टिंग समीक्षा की शर्तें नहीं खुलीं। फिर कोशिश करें।")} />
                )}
                <Field
                  uppercaseLabel
                  title={tx("Advisor ID (Optional)", "एडवाइज़र ID (वैकल्पिक)")}
                  placeholder="e.g. ADV-482910"
                  value={form.requestedAdvisorId}
                  onChangeText={onAdvisorIdChange}
                />
                {advisorStatus.loading ? (
                  <View style={[s.row, { marginTop: 6, gap: 6 }]}>
                    <ActivityIndicator size="small" color={C.blue} />
                    <Text style={[s.small, { color: C.muted }]}>{tx("Verifying Advisor ID...", "एडवाइज़र ID जांच रहे हैं...")}</Text>
                  </View>
                ) : advisorStatus.valid ? (
                  <View style={[s.row, { marginTop: 6, padding: 10, backgroundColor: "#EBF7EE", borderRadius: 8, gap: 6 }]}>
                    <Icon name="check-circle" color={C.green} size={18} />
                    <Text style={[s.small, { color: C.green, fontWeight: "600", flex: 1 }]}>
                      {tx("✓ Verified Advisor:", "✓ सत्यापित एडवाइज़र:")} {advisorStatus.name}
                    </Text>
                  </View>
                ) : form.requestedAdvisorId?.trim() ? (
                  <View style={[s.row, { marginTop: 6, padding: 10, backgroundColor: "#FDF4E7", borderRadius: 8, gap: 6 }]}>
                    <Icon name="error-outline" color="#B45309" size={18} />
                    <Text style={[s.small, { color: "#B45309", flex: 1 }]}>
                      {advisorStatus.message || tx("Advisor not found. Leave blank to auto-assign.", "एडवाइज़र नहीं मिला। अपने आप टीम जुड़ने के लिए खाली छोड़ दें।")}
                    </Text>
                  </View>
                ) : (
                  <View style={[s.row, { marginTop: 6, padding: 10, backgroundColor: "#F0F5FA", borderRadius: 8, gap: 6 }]}>
                    <Icon name="bolt" color={C.blue} size={18} />
                    <Text style={[s.small, { color: C.blue, flex: 1 }]}>
                      {tx(
                        "Leave blank and MalikSe will assign an available Advisor or Verifier.",
                        "खाली छोड़ने पर MalikSe किसी उपलब्ध एडवाइज़र या वेरिफ़ायर को समीक्षा सौंपेगा।"
                      )}
                    </Text>
                  </View>
                )}
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: consent }}
                  style={{
                    marginTop: 10,
                    borderRadius: 14,
                    borderWidth: 1,
                    borderColor: consent ? "#E9CF77" : "#E4DFD2",
                    backgroundColor: consent ? "#FFF8E4" : "#FAF8F2",
                    padding: 14,
                    flexDirection: "row",
                    alignItems: "flex-start",
                    gap: 10,
                  }}
                  onPress={() => setConsent(!consent)}
                >
                  <Icon
                    name={consent ? "check-box" : "check-box-outline-blank"}
                    size={22}
                    color={consent ? C.ink : "#8C97A6"}
                  />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={{ fontSize: 13, fontWeight: "700", color: C.ink }}>
                      {tx("Seller Declaration *", "विक्रेता घोषणा *")}
                    </Text>
                    <Text style={[s.small, { color: "#475467", lineHeight: 19 }]}>
                      {tx(
                        "I am authorized to list this property, accept MalikSe's Terms & Conditions and Privacy Policy, and confirm that all details and disclosures are accurate.",
                        "मुझे इस प्रॉपर्टी को लिस्ट करने का अधिकार है, मैं MalikSe के नियम एवं शर्तें और प्राइवेसी पॉलिसी स्वीकार करता/करती हूँ, और दी गई सभी जानकारियां सही हैं।"
                      )}
                    </Text>
                  </View>
                </Pressable>
              </PostSection>
            )}
            {Boolean(draftId) && (
              <View style={s.postDraftSavedCard}>
                <View style={s.postDraftIconWrap}>
                  <Icon name="cloud-done" size={18} color={C.green} />
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                    <Text style={s.postDraftTitle}>{tx("Draft saved safely", "ड्राफ्ट सुरक्षित सेव है")}</Text>
                    <View style={s.postDraftIdBadge}>
                      <Text style={s.postDraftIdText}>{referenceCode || `REF · ${draftId.slice(-6).toUpperCase()}`}</Text>
                    </View>
                  </View>
                  <Text style={s.postDraftSub}>
                    {tx(
                      "Any uploaded photos & documents remain saved if you need to retry.",
                      "दोबारा कोशिश करने पर भी आपके अपलोड किए गए फ़ोटो और कागज़ात सुरक्षित रहेंगे।"
                    )}
                  </Text>
                </View>
              </View>
            )}
            <Modal
              visible={submitStage !== null}
              transparent
              animationType="fade"
              statusBarTranslucent
              onRequestClose={() => { }}
            >
              <View style={s.submitOverlayBackdrop}>
                <View style={s.submitOverlayCard} accessibilityViewIsModal>
                  <View style={s.submitOverlayHeader}>
                    <View style={s.submitOverlaySpinnerWrap}>
                      <ActivityIndicator size="small" color={C.sun} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.submitOverlayHeading}>
                        {submitStage?.title || tx("Submitting listing…", "लिस्टिंग जमा हो रही है…")}
                      </Text>
                      <Text style={s.submitOverlaySub}>
                        {submitStage?.detail}
                      </Text>
                    </View>
                    <View style={s.submitPercentPill}>
                      <Text style={s.submitPercentText}>{`${submitStage?.percent ?? 15}%`}</Text>
                    </View>
                  </View>

                  <View style={s.submitProgressTrack}>
                    <View
                      style={[
                        s.submitProgressFill,
                        { width: `${Math.max(8, Math.min(100, submitStage?.percent ?? 15))}%` },
                      ]}
                    />
                  </View>

                  <View style={s.submitChecklist}>
                    {[
                      { idx: 0, label: tx("Save property details", "प्रॉपर्टी जानकारी सेव करें") },
                      { idx: 1, label: tx("Optimize & upload photos", "फ़ोटो ऑप्टिमाइज़ और अपलोड करें") },
                      { idx: 2, label: tx("Securely attach documents", "कागज़ात सुरक्षित रूप से जोड़ें") },
                      { idx: 3, label: tx("Submit to verification queue", "सत्यापन कतार में जमा करें") },
                    ].map((row) => {
                      const activeIdx = submitStage?.stageIndex ?? 0;
                      const isDone = activeIdx > row.idx;
                      const isActive = activeIdx === row.idx;
                      return (
                        <View key={row.idx} style={s.submitCheckRow}>
                          <View
                            style={[
                              s.submitCheckDot,
                              isDone && s.submitCheckDotDone,
                              isActive && s.submitCheckDotActive,
                            ]}
                          >
                            {isDone ? (
                              <Icon name="check" size={12} color="#fff" />
                            ) : isActive ? (
                              <ActivityIndicator size={10} color={C.ink} />
                            ) : (
                              <Text style={s.submitCheckNum}>{row.idx + 1}</Text>
                            )}
                          </View>
                          <Text
                            style={[
                              s.submitCheckLabel,
                              isActive && s.submitCheckLabelActive,
                              isDone && s.submitCheckLabelDone,
                            ]}
                          >
                            {row.label}
                          </Text>
                        </View>
                      );
                    })}
                  </View>

                  <View style={s.submitOverlayNote}>
                    <Icon name="shield" size={15} color={C.ink} />
                    <Text style={s.submitOverlayNoteText}>
                      {tx(
                        "Please keep this screen open. Uploads are preserved automatically.",
                        "कृपया यह स्क्रीन खुली रखें। आपके अपलोड अपने आप सुरक्षित रहते हैं।"
                      )}
                    </Text>
                  </View>
                </View>
              </View>
            </Modal>
          </>
        )}
      </Protected>
      {!canPost && (
        <View style={s.panel}>
          <Text accessibilityRole="header" style={s.h2}>{tx("What you’ll need", "क्या ज़रूरी होगा")}</Text>
          {([
            ["place", tx("Property address and location", "प्रॉपर्टी का पता और लोकेशन")],
            ["photo-camera", tx("Clear photos and property details", "साफ़ फ़ोटो और प्रॉपर्टी की जानकारी")],
            ["description", tx("Ownership documents for verification", "सत्यापन के लिए मालिकाना कागज़ात")],
          ] as const).map(([icon, text]) => (
            <View key={icon} style={s.row}>
              <View style={s.postPrepIcon}><Icon name={icon} size={19} color={C.ink} /></View>
              <Text style={[s.body, { flex: 1 }]}>{text}</Text>
            </View>
          ))}
        </View>
      )}
    </MarketplaceShell>
  );
}
const font = "Manrope";
const fontDisplay = "Fraunces";
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  heroInner: { width: "100%", maxWidth: 1140, alignSelf: "center", gap: brandHeader.gap },
  heroBrandGroup: { gap: brandHeader.gap },
  compactHeroInner: { gap: 10 },
  heroIcon: {
    width: 42, height: 42, borderRadius: 21, alignItems: "center",
    justifyContent: "center", backgroundColor: "rgba(255,255,255,0.15)",
    borderWidth: 1, borderColor: "rgba(255,255,255,0.20)",
  },
  scroll: { paddingBottom: 108 },
  scrollWithArtwork: { flexGrow: 1, paddingBottom: 0 },
  fitArtworkToViewport: { flex: 1 },
  wishlistGuestToolbar: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 },
  wishlistHeaderBrowse: {
    minHeight: 44, maxWidth: "100%", flexDirection: "row", alignItems: "center", gap: 7,
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, backgroundColor: C.sun,
  },
  wishlistSaveTip: { flexGrow: 1, flexBasis: 104, maxWidth: 158, flexDirection: "row", alignItems: "center", gap: 6 },
  wishlistSaveTipText: { flexShrink: 1, color: "#E7EDF5", fontFamily: font, fontSize: 12, lineHeight: 17 },
  wishlistToolbar: {
    flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between",
    gap: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: "#FFFFFF26",
  },
  wishlistSummary: { flexDirection: "row", alignItems: "center", gap: 7, maxWidth: "100%" },
  wishlistSummaryText: { flexShrink: 1, fontFamily: "ManropeBold", fontSize: 13, color: "#fff" },
  wishlistSort: {
    minHeight: 44, maxWidth: "100%", paddingHorizontal: 13, paddingVertical: 8,
    flexDirection: "row", alignItems: "center", gap: 7, borderRadius: 22, backgroundColor: "#fff",
  },
  wishlistBrowse: { backgroundColor: C.sunSoft },
  wishlistSortText: { flexShrink: 1, fontFamily: "ManropeBold", fontSize: 13, color: C.ink },
  wishlistArtwork: { flex: 1, minHeight: 0, alignItems: "center", justifyContent: "center" },
  wishlistWatermarkFrame: { width: "86%", maxWidth: 335, height: "95%" },
  watermarkFrame: { width: "72%", maxWidth: 280, aspectRatio: 1.2 },
  watermarkImage: { width: "100%", height: "100%" },
  advisorPostCard: { padding: 18, gap: 12, backgroundColor: "#FFFDF7" },
  advisorPostShortcut: {
    flexDirection: "row", alignItems: "center", gap: 12, padding: 11,
    borderRadius: 18, backgroundColor: C.sunSoft,
  },
  advisorPostShortcutCopy: { flex: 1, minWidth: 0, gap: 2 },
  advisorPostShortcutTitle: { color: C.ink, fontFamily: "ManropeExtraBold", fontSize: 15 },
  advisorPostShortcutHint: { color: C.muted, fontFamily: font, fontSize: 12 },
  advisorPostIcon: {
    width: 44, height: 44, borderRadius: 14, backgroundColor: C.sun,
    alignItems: "center", justifyContent: "center",
  },
  advisorPostTitle: { fontFamily: fontDisplay, fontSize: 22, lineHeight: 27, color: C.ink },
  advisorPostDescription: { fontFamily: font, fontSize: 14, lineHeight: 20, color: C.muted },
  advisorPostArtwork: { minHeight: 152, maxHeight: 265, marginTop: 10 },
  staffPostCard: { padding: 18, gap: 12, backgroundColor: "#FFFDF7" },
  staffPostTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  staffPostBadgeIcon: {
    width: 42, height: 42, borderRadius: 14, backgroundColor: C.sunSoft,
    alignItems: "center", justifyContent: "center",
  },
  staffRoleChip: {
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14, backgroundColor: C.sunSoft,
    borderWidth: 1, borderColor: "rgba(20, 38, 62, 0.1)",
  },
  staffRoleChipText: { fontFamily: "ManropeExtraBold", fontSize: 11.5, color: C.ink },
  staffPostPoints: {
    gap: 10, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(20, 38, 62, 0.12)",
  },
  staffPostPointText: { flex: 1, lineHeight: 17 },
  staffPostActions: { flexDirection: "row", flexWrap: "wrap", gap: 10, paddingTop: 2 },
  staffPostActionBtn: { flexGrow: 1, flexBasis: 138 },
  staffPostArtwork: { minHeight: 165, maxHeight: 250, marginTop: 6, opacity: 0.94 },
  postWatermarkFrame: { flex: 1, minHeight: 0, width: "86%", maxWidth: 420, alignSelf: "center" },
  postPrepIcon: { width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#FFF1C0" },
  bodyOverlayHost: { position: "relative" },
  belowHeaderOverlay: {
    position: "absolute",
    top: -8,
    left: 20,
    right: 20,
    maxWidth: 1140,
    alignSelf: "center",
    zIndex: 500,
    elevation: 24,
  },
  content: { width: "100%", maxWidth: 1180, alignSelf: "center", padding: 20, gap: 18 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  between: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  searchControls: { flexDirection: "row", alignItems: "center", gap: 8 },
  searchInputRow: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", padding: 4, borderRadius: 16, backgroundColor: "#fff" },
  searchInputText: {
    flex: 1, minWidth: 0, minHeight: 44, paddingLeft: 10, paddingRight: 4, paddingVertical: 0,
    color: C.ink, fontFamily: "ManropeBold", fontSize: 15.5, textAlignVertical: "center",
  },
  searchDisplayButton: { flex: 1, minWidth: 0, minHeight: 44, paddingLeft: 10, paddingRight: 4, justifyContent: "center" },
  searchDisplayText: { fontFamily: "ManropeBold", fontSize: 15.5, lineHeight: 20, color: C.ink },
  searchClear: { width: 28, height: 38, marginRight: 2, alignItems: "center", justifyContent: "center", borderRadius: 10 },
  searchSubmit: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: C.sun },
  searchNoticeText: { color: "#8C4518", backgroundColor: "#FCEBD9", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12 },
  searchResultsControls: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8 },
  searchFilterPanel: { gap: 12 },
  searchFilterHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
  searchFilterIcon: { width: 40, height: 40, borderRadius: 13, backgroundColor: "#FFF1C0", alignItems: "center", justifyContent: "center" },
  searchFilterTitle: { flex: 1, color: C.ink, fontFamily: "Fraunces", fontSize: 21 },
  searchFilterClose: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.bg, alignItems: "center", justifyContent: "center" },
  searchFilterChip: { minHeight: 44, borderWidth: 1, borderColor: C.line, paddingHorizontal: 14, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  searchFilterChipSelected: { backgroundColor: C.ink, borderColor: C.ink },
  searchFilterChipTextSelected: { color: C.sun },
  searchMapLoading: { alignItems: "center", justifyContent: "center", zIndex: 1100, backgroundColor: "rgba(20,38,62,0.16)" },
  searchMapLoadingPill: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 24, backgroundColor: "#fff" },
  searchMapLoadingText: { color: C.ink, fontFamily: "ManropeBold" },
  searchMapLocation: { position: "absolute", top: 10, right: 10, zIndex: 1001, width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: C.sun, elevation: 3 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 14 },
  h1: {
    fontFamily: fontDisplay,
    fontSize: 24,
    lineHeight: 30,
    color: C.ink,
    letterSpacing: -0.4,
    textShadowColor: "rgba(255, 255, 255, 0.85)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  h2: {
    fontFamily: fontDisplay,
    fontSize: 20,
    lineHeight: 26,
    color: C.ink,
    letterSpacing: -0.3,
    textShadowColor: "rgba(255, 255, 255, 0.85)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  muted: { fontFamily: font, fontSize: 12.5, lineHeight: 18, color: C.muted, fontWeight: "500" },
  small: { fontFamily: font, fontSize: 11.5, lineHeight: 16, color: "#536174", fontWeight: "600" },
  body: { fontFamily: font, fontSize: 13.5, lineHeight: 21, color: C.ink, fontWeight: "500" },
  fieldLabel: {
    fontFamily: font,
    fontSize: 12,
    fontWeight: "700",
    color: C.ink,
    letterSpacing: 0.1,
  },
  button: {
    minHeight: 44,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 22,
    backgroundColor: C.sun,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    shadowColor: "#14263E",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 2,
  },
  secondary: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.18)",
    shadowOpacity: 0,
    elevation: 0,
  },
  dangerButton: { backgroundColor: "#B85A69", borderWidth: 1, borderColor: "#B85A69", shadowOpacity: 0, elevation: 0 },
  dangerButtonText: { color: "#FFFFFF" },
  buttonText: {
    fontFamily: "ManropeExtraBold",
    fontSize: 14,
    color: C.ink,
    letterSpacing: 0.1,
  },
  input: {
    fontFamily: font,
    minHeight: 50,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.18)",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: "#ffffff",
    fontSize: 13.5,
    color: C.ink,
    shadowColor: "#14263E",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  hero: {
    paddingHorizontal: 20, paddingBottom: 16, backgroundColor: C.ink,
    borderBottomLeftRadius: 34, borderBottomRightRadius: 34, overflow: "hidden",
  },
  compactHero: { paddingBottom: 13 },
  smallHero: { paddingHorizontal: 16, paddingBottom: 10 },
  smallHeroSubtitle: { fontSize: 13, lineHeight: 18 },
  heroSun: {
    position: "absolute", width: 178, height: 178, borderRadius: 89,
    right: -52, top: -58, backgroundColor: C.sun,
  },
  heroRay: {
    position: "absolute", width: 74, height: 210, borderRadius: 40,
    right: 62, top: 70, backgroundColor: "#1C3556", transform: [{ rotate: "-30deg" }],
  },
  illustratedHeroTitle: { flexDirection: "row", alignItems: "center", gap: 8 },
  heroTitle: { fontFamily: fontDisplay, fontSize: 26, lineHeight: 33, color: "#fff" },
  heroSubtitle: { fontFamily: font, fontSize: 14, lineHeight: 20, color: "rgba(255,255,255,0.78)" },
  tag: {
    alignSelf: "flex-start",
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 14,
    backgroundColor: "rgba(255, 255, 255, 0.95)",
    borderWidth: 1,
    borderColor: "rgba(10, 69, 181, 0.14)",
    shadowColor: "#14263E",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 2,
  },
  tagText: { fontFamily: font, fontSize: 11, fontWeight: "700", color: C.blue, letterSpacing: 0.1 },
  typeChip: {
    paddingVertical: 7,
    paddingHorizontal: 13,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.12)",
    borderRadius: 20,
    backgroundColor: "#fff",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    shadowColor: "#14263E",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  panel: {
    padding: 16,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.08)",
    backgroundColor: "#fff",
    gap: 12,
    shadowColor: "#14263E",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 3,
  },
  card: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.08)",
    borderRadius: 22,
    overflow: "hidden",
    shadowColor: "#14263E",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 3,
  },
  photo: { width: "100%", aspectRatio: 16 / 10 },
  listingReviewGuide: { padding: 14, gap: 12, borderRadius: 16, backgroundColor: C.sunSoft, minHeight: 56 },
  listingReviewSummary: { padding: 14, gap: 8, borderRadius: 16, backgroundColor: "#F6F3EB", alignItems: "flex-start" },
  listingReviewHeader: { alignSelf: "stretch", flexDirection: "row", alignItems: "flex-start", gap: 10 },
  listingReviewType: { maxWidth: "48%", backgroundColor: C.sunSoft },
  listingReviewTitle: { alignSelf: "stretch", marginBottom: 4 },
  listingReviewRow: { alignSelf: "stretch", flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 9, minHeight: 44, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "#CFC8B8" },
  listingReviewLabel: { flex: 1 },
  listingReviewValue: { flex: 2, textAlign: "right" },
  listingReviewEdit: { justifyContent: "center", minHeight: 44 },
  cardMedia: { position: "relative", overflow: "hidden", backgroundColor: "#EEE8D9" },
  compactCardMedia: {
    width: 120,
    height: 104,
    borderRadius: 16,
    margin: 10,
    marginRight: 0,
    flexShrink: 0,
    alignSelf: "center",
  },
  cardMediaImage: { position: "absolute", top: 0, left: 0, width: "100%", height: "100%" },
  compactCardBody: { flex: 1, minWidth: 0 },
  placeholder: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#EEE8D9",
  },
  imageTags: { position: "absolute", top: 10, left: 10 },
  verifiedTickBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    paddingHorizontal: 0,
    paddingVertical: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  cardBody: { padding: 14, gap: 6 },
  price: { fontFamily: font, fontSize: 19, lineHeight: 23, fontWeight: "800", color: C.ink, letterSpacing: -0.4 },
  cardTitle: {
    fontFamily: "ManropeBold",
    fontSize: 14.5,
    lineHeight: 20,
    color: C.ink,
    letterSpacing: -0.2,
  },
  link: { fontSize: 12.5, fontWeight: "700", color: C.blue },
  dockArtwork: { position: "absolute", left: 0, right: 0, bottom: 0 },
  dockWrapper: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 8,
    alignItems: "center",
    paddingHorizontal: 12,
    zIndex: 100,
  },
  nav: {
    width: "100%",
    maxWidth: 406,
    minHeight: 52,
    height: dockHeight,
    borderRadius: 32,
    backgroundColor: C.ink,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    paddingHorizontal: 6,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.12)",
    shadowColor: "#14263E",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.16,
    shadowRadius: 20,
    elevation: 10,
  },
  navItem: {
    flex: 1,
    maxWidth: 90,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    paddingVertical: 4,
    borderRadius: 18,
  },
  navGlyph: { width: 48, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  navText: { fontFamily: "ManropeBold", fontSize: 10.5, color: "#C7A532" },
  postCircle: {
    height: 58,
    width: 58,
    borderRadius: 29,
    marginTop: -36,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: C.sun,
    borderWidth: 5,
    borderColor: C.bg,
    shadowColor: "#14263E",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.40,
    shadowRadius: 12,
    elevation: 8,
  },
  heartBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: C.bg,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(10, 69, 181, 0.10)",
  },
  error: {
    padding: 12,
    borderRadius: 10,
    backgroundColor: "#fff0f2",
    color: "#a8193c",
    fontSize: 12.5,
    borderWidth: 1,
    borderColor: "rgba(225, 29, 72, 0.20)",
    fontWeight: "600",
  },
  errorBoxWrap: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: "#fff0f2",
    borderWidth: 1,
    borderColor: "rgba(225, 29, 72, 0.25)",
  },
  errorBoxText: {
    flex: 1,
    color: "#a8193c",
    fontSize: 12.5,
    lineHeight: 18,
    fontWeight: "600",
  },
  errorCloseBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(168, 25, 60, 0.08)",
  },
  errorPlainWrap: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 6,
    paddingHorizontal: 2,
    paddingVertical: 2,
  },
  errorPlainText: {
    flex: 1,
    color: "#B91C1C",
    fontSize: 12.5,
    lineHeight: 18,
    fontWeight: "600",
  },
  map: {
    height: 380,
    borderRadius: 18,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(10, 69, 181, 0.14)",
  },
  spec: {
    minWidth: 130,
    flex: 1,
    padding: 12,
    backgroundColor: "rgba(244, 248, 255, 0.95)",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(10, 69, 181, 0.10)",
    gap: 4,
  },
  kycSummary: { backgroundColor: C.sunSoft },
  featureIcon: { width: 46, height: 46, borderRadius: 16, backgroundColor: C.sun, alignItems: "center", justifyContent: "center" },
  uploadTarget: { alignItems: "center", justifyContent: "center", gap: 8, padding: 22, borderRadius: 18, borderWidth: 2, borderStyle: "dashed", borderColor: C.line, backgroundColor: C.bg },
  documentRow: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, backgroundColor: C.bg, borderRadius: 12 },
  photoCounter: { position: "absolute", right: 12, bottom: 12, color: "#fff", backgroundColor: C.ink, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6, fontFamily: "ManropeBold" },
  galleryThumb: { width: 82, height: 62, borderRadius: 14, borderWidth: 2, borderColor: C.line, overflow: "hidden" },
  gallerySave: { position: "absolute", top: 12, right: 12, width: 42, height: 42, borderRadius: 21 },
  scrollViewport: { flex: 1 },
  history: {
    padding: 10,
    borderLeftWidth: 3,
    borderColor: C.blue,
    gap: 3,
  },
  progress: { flexDirection: "row", justifyContent: "center", gap: 4 },
  progressStep: { width: 48, alignItems: "center", gap: 6 },
  progressLine: { height: 3, flex: 1, maxWidth: 64, marginTop: 18, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.18)" },
  progressCircle: {
    height: 36, width: 36, borderRadius: 18, alignItems: "center", justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.14)", borderWidth: 1, borderColor: "rgba(255,255,255,0.22)",
  },
  progressReached: { backgroundColor: C.sun, borderColor: C.sun },
  progressNumber: { fontFamily: "ManropeExtraBold", color: "#fff" },
  progressLabel: { fontFamily: "ManropeBold", fontSize: 11, color: "rgba(255,255,255,0.76)", textAlign: "center" },
  postSection: { padding: 18, borderRadius: 22, gap: 16 },
  postSectionNumber: { width: 28, height: 28, borderRadius: 14, backgroundColor: C.sun, alignItems: "center", justifyContent: "center" },
  postSectionNumberText: { color: C.ink, fontFamily: "ManropeExtraBold", fontSize: 14 },
  postPurpose: { flexDirection: "row", padding: 4, gap: 4, borderRadius: 16, backgroundColor: C.bg },
  postPurposeOption: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 12, paddingVertical: 4 },
  postPurposeSelected: { backgroundColor: C.ink },
  postPurposeText: { color: C.sun, fontFamily: "ManropeExtraBold", fontSize: 14 },
  postPurposeUnavailable: { color: C.muted, fontFamily: "ManropeBold", fontSize: 14 },
  postTypeGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  postTypeTile: { width: "31%", minHeight: 86, borderRadius: 16, borderWidth: 1, borderColor: C.line, alignItems: "center", justifyContent: "center", padding: 5, gap: 6, overflow: "hidden" },
  postTypeTileSelected: { backgroundColor: C.ink, borderColor: C.ink },
  postTypeLabel: { color: C.ink, fontFamily: "ManropeBold", fontSize: 13, textAlign: "center" },
  postFieldLabel: { textTransform: "uppercase", letterSpacing: 0.6, color: C.muted, fontFamily: "ManropeExtraBold" },
  postCoordinates: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 10, padding: 12, backgroundColor: C.bg, borderRadius: 14 },
  postCounter: { backgroundColor: C.bg, borderRadius: 16, padding: 12 },
  postCounterButton: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: C.line, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  postCounterValue: { minWidth: 22, textAlign: "center", color: C.ink, fontFamily: "ManropeExtraBold", fontSize: 16 },
  postMediaTile: { width: "31%", aspectRatio: 1, borderRadius: 16, overflow: "hidden", backgroundColor: C.bg, borderWidth: 1, borderColor: C.line },
  postMediaImage: { width: "100%", height: "100%" },
  postMediaAdd: { borderWidth: 2, borderStyle: "dashed", borderColor: "#D8BE6B", backgroundColor: "#FFF9E4", alignItems: "center", justifyContent: "center", gap: 4, padding: 6 },
  postMediaAddTitle: { fontFamily: "ManropeBold", fontSize: 12, color: C.ink, textAlign: "center" },
  postMediaAddSub: { fontFamily: "ManropeExtraBold", fontSize: 11, color: C.muted },
  postPhotoMetaRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 },
  postPhotoCountPill: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: C.bg, borderWidth: 1, borderColor: C.line },
  postPhotoCountActive: { backgroundColor: "#ECFDF5", borderColor: "#A7F3D0" },
  postPhotoCountText: { fontFamily: "ManropeExtraBold", fontSize: 12, color: C.ink },
  postPhotoSizePill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: C.sunSoft },
  postPhotoSizeText: { fontFamily: "ManropeBold", fontSize: 11.5, color: C.ink },
  postPhotoDropzone: { borderWidth: 2, borderStyle: "dashed", borderColor: "#D8BE6B", backgroundColor: "#FFFDF4", borderRadius: 18, paddingVertical: 22, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", gap: 8 },
  postPhotoDropIcon: { width: 52, height: 52, borderRadius: 26, backgroundColor: C.sunSoft, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#E8D082" },
  postPhotoDropTitle: { fontFamily: "ManropeExtraBold", fontSize: 15, color: C.ink, textAlign: "center" },
  postPhotoDropSub: { fontFamily: font, fontSize: 12.5, lineHeight: 18, color: C.muted, textAlign: "center" },
  postPhotoDropCta: { marginTop: 4, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: C.sun, paddingHorizontal: 16, paddingVertical: 9, borderRadius: 999 },
  postPhotoDropCtaText: { fontFamily: "ManropeExtraBold", fontSize: 13, color: C.ink },
  postPhotoIndexBadge: { position: "absolute", left: 5, top: 5, borderRadius: 10, paddingHorizontal: 7, paddingVertical: 2.5, backgroundColor: "rgba(20, 38, 62, 0.82)" },
  postCoverBadge: { backgroundColor: C.sun },
  postPhotoIndexText: { color: "#fff", fontFamily: "ManropeExtraBold", fontSize: 10.5 },
  postPhotoRemove: { position: "absolute", right: 5, top: 5, height: 24, width: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(20, 38, 62, 0.85)" },
  postPhotoBottomBar: { position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 6, paddingVertical: 4, backgroundColor: "rgba(20, 38, 62, 0.72)" },
  postPhotoBottomText: { color: "#fff", fontFamily: "ManropeBold", fontSize: 10 },
  postSetCoverBtn: { backgroundColor: "rgba(255, 255, 255, 0.92)", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8 },
  postSetCoverText: { color: C.ink, fontFamily: "ManropeExtraBold", fontSize: 9.5 },
  postCover: { position: "absolute", left: 5, top: 5, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: C.sun, color: C.ink, fontFamily: "ManropeExtraBold", fontSize: 11 },
  postDocumentIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  postDocRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#FAF8F2",
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: C.line,
  },
  postDocRowSelected: { backgroundColor: "#F6FEF9", borderColor: "#A7F3D0" },
  postDocIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: C.line,
    alignItems: "center",
    justifyContent: "center",
  },
  postDocIconSelected: { backgroundColor: "#ECFDF5", borderColor: "#A7F3D0" },
  postDocTitle: { fontFamily: "ManropeExtraBold", fontSize: 13.5, color: C.ink },
  postDocSub: { fontFamily: font, fontSize: 12, color: C.muted },
  postDocFileText: { fontFamily: "ManropeBold", fontSize: 12, color: C.green },
  postDocUploadBtn: {
    minHeight: 38,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: C.sun,
    alignItems: "center",
    justifyContent: "center",
  },
  postDocReplaceBtn: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: C.line },
  postDocUploadText: { fontFamily: "ManropeExtraBold", fontSize: 12.5, color: C.ink },
  footer: { backgroundColor: "#fff", borderTopWidth: 1, borderColor: C.line, paddingHorizontal: 20, paddingTop: 12 },
  profileHero: { paddingBottom: 82 },
  guestAccountCard: { padding: 20, gap: 14, backgroundColor: "#FFFDF7" },
  guestAccountHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  guestAccountTitle: { flex: 1, fontFamily: fontDisplay, fontSize: 22, lineHeight: 28, color: C.ink },
  guestAccountIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: C.sunSoft, alignItems: "center", justifyContent: "center" },
  guestAccountDescription: { fontFamily: font, fontSize: 14, lineHeight: 21, color: C.muted },
  profileHeaderCopy: { flexShrink: 1, minWidth: 0 },
  guestProfileHero: { paddingBottom: 24 },
  spacedBrandGroup: { gap: 16 },
  profileHeroCaption: { fontSize: 13, lineHeight: 15 },
  profileContent: { marginTop: -50 },
  profileEdit: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: C.ink },
  profileIdentity: { flexDirection: "row", alignItems: "center", gap: 14, marginTop: 8 },
  profilePortrait: { width: 90, height: 90, borderRadius: 45, borderWidth: 3, borderColor: C.sun, alignItems: "center", justifyContent: "center", backgroundColor: "#244268" },
  profileInitials: { color: "#fff", fontFamily: fontDisplay, fontSize: 28 },
  profileDetails: { flex: 1, gap: 3, alignItems: "flex-start" },
  profileName: { color: "#fff", fontFamily: fontDisplay, fontSize: 24, lineHeight: 30 },
  profileBadgeRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 7, maxWidth: "100%" },
  profileVerification: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#fff", paddingVertical: 6, paddingHorizontal: 11, borderRadius: 22, maxWidth: "100%" },
  profileRolePill: { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: C.sun, paddingVertical: 6, paddingHorizontal: 11, borderRadius: 22 },
  profileRolePillText: { color: C.ink, fontFamily: "ManropeExtraBold", fontSize: 12.5 },
  profileStats: { flexDirection: "row", paddingVertical: 16, borderRadius: 22, backgroundColor: "#fff", borderWidth: 1, borderColor: C.line, shadowColor: C.ink, shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.1, shadowRadius: 16, elevation: 3 },
  profileStat: { flex: 1, alignItems: "center", justifyContent: "center", minHeight: 52, gap: 2 },
  profileDivider: { borderLeftWidth: 1, borderColor: C.line },
  profileStatValue: { color: C.ink, fontSize: 23, fontFamily: "ManropeExtraBold" },
  profileMenu: { backgroundColor: "#fff", borderRadius: 22, borderWidth: 1, borderColor: C.line, overflow: "hidden", shadowColor: C.ink, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.08, shadowRadius: 14, elevation: 2 },
  profileMenuTitle: { fontFamily: "ManropeExtraBold", fontSize: 16, color: C.ink, marginBottom: 2 },
  preferenceRow: { minHeight: 72, flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  preferenceSeparator: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: C.line },
  preferenceDetails: { paddingHorizontal: 14, paddingBottom: 14 },
  preferenceIcon: { height: 44, width: 44, borderRadius: 16, backgroundColor: C.sun, alignItems: "center", justifyContent: "center" },
  profileBadge: { minWidth: 29, minHeight: 29, borderRadius: 16, backgroundColor: C.ink, paddingHorizontal: 8, alignItems: "center", justifyContent: "center" },
  profileBadgeText: { color: C.sun, fontFamily: "ManropeExtraBold", fontSize: 12 },
  profileKycBadge: { backgroundColor: C.sunSoft },
  profileChevron: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: C.bg },
  profileActionGrid: { gap: 11 },
  profileActionRow: { flexDirection: "row", gap: 11 },
  profileActionTile: {
    flex: 1,
    minWidth: 0,
    padding: 14,
    borderRadius: 20,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.10)",
    gap: 12,
    shadowColor: C.ink,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.07,
    shadowRadius: 14,
    elevation: 2,
  },
  profileActionDangerTile: { backgroundColor: "#B85A69", borderColor: "#B85A69" },
  profileActionPressed: { opacity: 0.85, transform: [{ scale: 0.985 }] },
  profileActionTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  profileActionIcon: { width: 40, height: 40, borderRadius: 13, backgroundColor: C.sun, alignItems: "center", justifyContent: "center" },
  profileActionNavyIcon: { backgroundColor: C.ink },
  profileActionDangerIcon: { backgroundColor: "rgba(255,255,255,0.16)" },
  profileActionCopy: { gap: 2 },
  profileActionTitle: { fontFamily: "ManropeExtraBold", fontSize: 14.5, lineHeight: 20, color: C.ink },
  profileActionSub: { fontFamily: font, fontSize: 12, lineHeight: 16, color: C.muted },
  stat: { flex: 1, minHeight: 52, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  listingPhoto: { width: 96, height: 104, borderRadius: 16, backgroundColor: C.bg },
  postDraftSavedCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: "#BBF7D0",
  },
  postDraftIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: "#ECFDF5",
    alignItems: "center",
    justifyContent: "center",
  },
  postDraftTitle: { fontFamily: "ManropeExtraBold", fontSize: 13.5, color: C.ink },
  postDraftIdBadge: { backgroundColor: C.bg, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, borderWidth: 1, borderColor: C.line },
  postDraftIdText: { fontFamily: "ManropeBold", fontSize: 10.5, color: C.muted },
  postDraftSub: { fontFamily: font, fontSize: 12, lineHeight: 17, color: C.muted },
  submitOverlayBackdrop: {
    flex: 1,
    backgroundColor: "rgba(20, 38, 62, 0.56)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  submitOverlayCard: {
    width: "100%",
    maxWidth: 400,
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    padding: 20,
    gap: 16,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.10)",
    shadowColor: C.ink,
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.24,
    shadowRadius: 28,
    elevation: 12,
  },
  submitOverlayHeader: { flexDirection: "row", alignItems: "center", gap: 12 },
  submitOverlaySpinnerWrap: {
    width: 44,
    height: 44,
    borderRadius: 15,
    backgroundColor: C.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  submitOverlayHeading: { fontFamily: fontDisplay, fontSize: 18, lineHeight: 24, color: C.ink },
  submitOverlaySub: { fontFamily: font, fontSize: 12.5, lineHeight: 17, color: C.muted, marginTop: 2 },
  submitPercentPill: {
    backgroundColor: C.sunSoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E8D082",
  },
  submitPercentText: { fontFamily: "ManropeExtraBold", fontSize: 12, color: C.ink },
  submitProgressTrack: {
    height: 8,
    borderRadius: 999,
    backgroundColor: C.bg,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: C.line,
  },
  submitProgressFill: { height: "100%", borderRadius: 999, backgroundColor: C.sun },
  submitChecklist: { gap: 10, backgroundColor: "#FAF8F2", borderRadius: 16, padding: 12, borderWidth: 1, borderColor: C.line },
  submitCheckRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  submitCheckDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "#E5E7EB",
    alignItems: "center",
    justifyContent: "center",
  },
  submitCheckDotActive: { backgroundColor: C.sun },
  submitCheckDotDone: { backgroundColor: C.green },
  submitCheckNum: { fontFamily: "ManropeBold", fontSize: 11, color: C.muted },
  submitCheckLabel: { fontFamily: "ManropeBold", fontSize: 12.5, color: C.muted, flex: 1 },
  submitCheckLabelActive: { color: C.ink, fontFamily: "ManropeExtraBold" },
  submitCheckLabelDone: { color: C.green },
  submitOverlayNote: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: C.sunSoft,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  submitOverlayNoteText: { flex: 1, fontFamily: "ManropeBold", fontSize: 11.5, lineHeight: 16, color: C.ink },
  postDoneCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    padding: 22,
    gap: 14,
    alignItems: "center",
    borderWidth: 1,
    borderColor: C.line,
    shadowColor: C.ink,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 18,
    elevation: 3,
  },
  postDoneIconWrap: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: "#ECFDF5",
    borderWidth: 2,
    borderColor: "#A7F3D0",
    alignItems: "center",
    justifyContent: "center",
  },
  postDoneTitle: { fontFamily: fontDisplay, fontSize: 22, lineHeight: 28, color: C.ink, textAlign: "center" },
  postDoneSubtitle: { fontFamily: font, fontSize: 13.5, lineHeight: 20, color: C.muted, textAlign: "center" },
  postDoneMetaBox: {
    width: "100%",
    backgroundColor: "#FFFDF4",
    borderRadius: 16,
    padding: 12,
    gap: 8,
    borderWidth: 1,
    borderColor: "#E8D082",
  },
  postDoneMetaTitle: { fontFamily: "ManropeExtraBold", fontSize: 14.5, color: C.ink },
  postDoneChipRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  postDoneChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.line,
  },
  postDoneChipText: { fontFamily: "ManropeBold", fontSize: 11.5, color: C.ink },
  postDoneSteps: {
    width: "100%",
    backgroundColor: C.bg,
    borderRadius: 16,
    padding: 14,
    gap: 10,
  },
  postDoneStepsHeading: {
    fontFamily: "ManropeExtraBold",
    fontSize: 11.5,
    textTransform: "uppercase",
    letterSpacing: 0.6,
    color: C.muted,
  },
  postDoneStepRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  postDoneStepBadge: {
    width: 28,
    height: 28,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  postDoneStepText: { flex: 1, fontFamily: "ManropeBold", fontSize: 12.5, lineHeight: 18, color: C.ink },
  kycSectionHeader: { flexDirection: "row", alignItems: "center", gap: 12, paddingBottom: 4, borderBottomWidth: 1, borderColor: C.line },
  kycSectionIcon: { width: 42, height: 42, borderRadius: 13, backgroundColor: C.sunSoft, borderWidth: 1, borderColor: "#E8D082", alignItems: "center", justifyContent: "center" },
  kycStatusBadgeIcon: { width: 48, height: 48, borderRadius: 15, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  kycStepCard: { gap: 10, padding: 12, borderRadius: 14, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: C.line },
  kycStepRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" },
  kycStepNode: { alignItems: "center", gap: 4, width: 78 },
  kycStepDot: { width: 26, height: 26, borderRadius: 13, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg, alignItems: "center", justifyContent: "center" },
  kycStepConnector: { flex: 1, height: 2, marginTop: 12, backgroundColor: C.line, borderRadius: 1 },
  kycStepLabel: { fontFamily: "ManropeBold", fontSize: 11, color: C.muted, textAlign: "center" },
  kycStepMeta: { fontFamily: "ManropeBold", fontSize: 12, color: C.muted },
  kycApprovedMeta: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, backgroundColor: "#ECFDF5", borderWidth: 1, borderColor: "#A7F3D0" },
  kycApprovedMetaText: { fontFamily: "ManropeBold", fontSize: 12, color: "#0B8A3E", flex: 1 },
  kycSummaryTable: { borderRadius: 14, backgroundColor: C.bg, borderWidth: 1, borderColor: C.line, paddingHorizontal: 12, paddingVertical: 6 },
  kycSummaryRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 12, paddingVertical: 9, borderBottomWidth: 1, borderColor: C.line },
  kycSummaryKey: { fontFamily: "ManropeBold", fontSize: 12.5, color: C.muted, minWidth: 105 },
  kycSummaryVal: { flex: 1, fontFamily: "ManropeExtraBold", fontSize: 13, color: C.ink, textAlign: "right" },
  kycDocSpecRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: C.bg,
    borderWidth: 1,
    borderColor: C.line,
  },
  kycDocSpecText: { fontFamily: "ManropeBold", fontSize: 12, lineHeight: 17, color: C.ink },
  kycDocSpecSubText: { fontFamily: "ManropeBold", fontSize: 12, lineHeight: 17, color: C.muted },
  kycDocItemRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 9,
    backgroundColor: C.bg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.line,
  },
  kycDocThumb: { width: 42, height: 42, borderRadius: 10, backgroundColor: "#E5E7EB" },
  kycDocPdfThumb: {
    width: 42,
    height: 42,
    borderRadius: 10,
    backgroundColor: "#FFF1F2",
    borderWidth: 1,
    borderColor: "#FECDD3",
    alignItems: "center",
    justifyContent: "center",
  },
  kycDocFileName: { fontFamily: "ManropeBold", fontSize: 13, color: C.ink },
  kycDocFileMeta: { fontFamily: "ManropeBold", fontSize: 11.5, color: C.muted },
  kycFieldLabelRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  kycCountBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: C.bg, borderWidth: 1, borderColor: C.line },
  kycCountBadgeDone: { backgroundColor: "#ECFDF5", borderColor: "#A7F3D0" },
  kycCountBadgeText: { fontFamily: "ManropeExtraBold", fontSize: 11, color: C.muted },
});
