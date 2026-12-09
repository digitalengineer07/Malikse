import { MaterialIcons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { isRunningInExpoGo } from "expo";
import Constants from "expo-constants";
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
  BackHandler,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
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
import {
  appendKycDetailsToFormData,
  KYC_DOCUMENT_OPTIONS,
  kycDocumentLabel,
  validateKycDetailsInput,
  type KycDocumentType,
} from "../src/services/kycService";
import { currentMapLocation, LocationPermissionBlocked } from "../src/services/currentMapLocation";
import { homeFeedBusyMessage, loadHomeRecommendations } from "../src/services/homeRecommendations";
import { prepareUpload } from "../src/services/prepareUpload";
import { fetchRegionCounts } from "../src/services/regionService";
import { userService } from "../src/services/userService";
import { useAuthStore } from "../src/store/authStore";
import { useLanguageStore } from "../src/store/languageStore";
import { dashboardRoutes } from "../src/utils/accountRoutes";
import { validMapPoint, type MapFocus, type MapPoint } from "../src/utils/nativeMapHtml";
import { getFallbackPropertyPhotoSource, resolvePropertyPhotoSource } from "../src/utils/propertyImages";
import { websiteUrl } from "../src/utils/websiteUrl";
import AccountArtworkFooter from "./AccountArtworkFooter";
import { AccountHeaderBackdrop, accountHeaderStyle } from "./AccountHeaderBackdrop";
import { brandHeader, BrandLockup } from "./BrandLockup";
import EmailChangeForm from "./EmailChangeForm";
import GovernmentDisclaimerCard from "./GovernmentDisclaimerCard";
import MapParcelPicker, { LatLngPoint } from "./MapParcelPicker";
import NotificationBell from "./NotificationBell";
import PropertyImage from "./PropertyImage";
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
const errorText = (e: any) =>
  e?.response?.data?.message ||
  e?.response?.data?.error ||
  e?.message ||
  (useLanguageStore.getState().language === "hi" ? "कृपया फिर कोशिश करें।" : "Please retry.");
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
      {icon && <Icon name={icon} size={17} color={danger ? "#A52239" : undefined} />}
      <Text style={[s.buttonText, secondary && { color: C.blue }, danger && s.dangerButtonText]}>
        {title}
      </Text>
    </Pressable>
  );
}
function Tag({ children, green = false, accessibilityLabel, style }: any) {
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
        style,
      ]}
    >
      <Text style={[s.tagText, green && { color: "#076c31" }]}>{children}</Text>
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
}: any) {
  return (
    <View style={{ flex: 1, minWidth: uppercaseLabel ? 0 : 140, gap: 5 }}>
      <Text style={[s.fieldLabel, uppercaseLabel && s.postFieldLabel]}>{title}</Text>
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
        placeholder={title}
        placeholderTextColor="#6f82a8"
      />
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

function ErrorBox({ text }: any) {
  return text ? (
    <Text accessibilityRole="alert" style={s.error}>
      {text}
    </Text>
  ) : null;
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
  subtitle: _subtitle,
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
          isPublic
          thumbnailWidth={compact ? 320 : 600}
          style={s.cardMediaImage}
          resizeMode="cover"
        />
        <View style={s.imageTags}>
          <Tag green accessibilityLabel={tx("Verified Owner", "सत्यापित मालिक")} style={s.verifiedTickBadge}>✓</Tag>
        </View>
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
  const recent = useData("/recommendations?mode=new", [], "public"),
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
      else await Promise.all([personal.refresh(true), recent.refresh(true), trending.refresh(true)]);
    } finally {
      homeRefreshPending.current = false;
      setRefreshingHome(false);
    }
  };
  const closeHomeSearch = useCallback(() => {
    Keyboard.dismiss();
    setQuery("");
    setSubmittedQuery("");
    void Promise.all([personal.refresh(true), recent.refresh(true), trending.refresh(true)]);
  }, [personal.refresh, recent.refresh, trending.refresh]);
  useFocusEffect(useCallback(() => {
    if (Platform.OS !== "android" || !submittedQuery) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      closeHomeSearch();
      return true;
    });
    return () => subscription.remove();
  }, [submittedQuery, closeHomeSearch]));
  const homeBusy = [personal, recent, trending].some(feed => feed.error === homeFeedBusyMessage);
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
        {prefs.district && !submittedQuery ? (
          <Pressable accessibilityRole="button" style={s.homeDistrict}
            onPress={() => submitHomeSearch(prefs.district)}>
            <Icon name="location-on" size={17} color={C.ink} />
            <Text style={s.homeDistrictLabel}>{tx(`Browse ${prefs.district}`, `${prefs.district} की प्रॉपर्टी देखें`)}</Text>
            <Icon name="arrow-forward" size={15} color={C.ink} />
          </Pressable>
        ) : null}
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
          ],
          ["recent", tx("New Properties", "नई प्रॉपर्टी"), tx("Recently verified and published", "हाल ही में जांची और प्रकाशित"), recent],
          [
            "trending",
            tx("Trending Properties", "लोकप्रिय प्रॉपर्टी"),
            tx("Popular with property seekers this week", "इस सप्ताह लोगों की पहली पसंद"),
            trending,
          ],
        ].map(([key, title, , feed]: any) => {
          const listings = (feed.data || []).filter((p: any) => !type || p.type === type).slice(0, 6);
          const carousel = key === "recommended" && width < 650;
          return (
            <View key={key} style={{ gap: 14 }}>
              <View style={s.between}>
                <View style={{ flex: 1 }}>
                  <Text style={s.h2}>{title}</Text>
                </View>
                <Pressable onPress={() => router.push({ pathname: "/search", params: { type } })}>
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
                  text={type ? tx("Choose another property type to see more listings.", "और प्रॉपर्टी देखने के लिए दूसरा प्रकार चुनें।") : tx("Verified listings will appear here as they become available.", "सत्यापित प्रॉपर्टी उपलब्ध होते ही यहाँ दिखेंगी।")}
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
                        compact={key === "recent" && width < 650}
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
    `/properties/search?limit=50&location=${encodeURIComponent(nearby ? "" : submitted)}${type ? "&type=" + type : ""}${max ? "&maxPrice=" + max : ""}${nearbyQuery}`,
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
    }, 200);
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
          <Button
            secondary
            title={tx("Reset filters", "फ़िल्टर साफ़ करें")}
            onPress={() => {
              setType("");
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
          <PropertyCard property={visibleSelection} compact distanceLabel={formatDistance(visibleSelection)} />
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
  const listings = useData(user?.role === "user" ? "/properties/mine" : null, [user?.id]);
  const wishlist = useData(user ? "/users/wishlist" : null, [user?.id]);
  const kyc = useData(user ? "/users/kyc" : null, [user?.id]);
  const initials = user?.name?.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase();
  const listingCount = listings.data ? `${listings.data.length}${listings.nextCursor ? "+" : ""}` : null;
  const savedCount = wishlist.data ? `${wishlist.data.length}${wishlist.nextCursor ? "+" : ""}` : null;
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
          <Pressable accessibilityRole="button" accessibilityLabel={tx("Identity verification", "पहचान (KYC) जांच")}
            style={s.profileVerification} onPress={() => router.push("/kyc")}>
            <Icon name="verified-user" size={17} color={isKycVerified ? C.green : C.ink} />
            <Text style={[s.cardTitle, { flexShrink: 1 }, isKycVerified && { color: C.green }]}>
              {isKycVerified ? tx("Identity verified", "पहचान सत्यापित है") : kycLabel || tx("Identity verification", "पहचान (KYC) जांच")}
            </Text>
          </Pressable>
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
          title: tx("Staff dashboard", "स्टाफ डैशबोर्ड"),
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
              { id: "listings", label: tx("Listings", "लिस्टिंग"), value: listingCount, onPress: user.role === "user" ? () => router.push("/my-properties") : undefined },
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
              ...(user.role === "user" ? [{
                id: "listings", title: tx("My listings", "मेरी लिस्टिंग"), icon: "apartment", sub: listingSummary, badge: listingCount,
                onPress: () => router.push("/my-properties"),
              }] : []),
              { id: "kyc", title: tx("KYC verification", "KYC सत्यापन"), icon: "badge", sub: tx("Identity and documents", "पहचान और दस्तावेज़"), badge: kycLabel, onPress: () => router.push("/kyc") },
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
                  `Version ${Constants.expoConfig?.version || "3.1.4"} · App info & policies`,
                  `संस्करण ${Constants.expoConfig?.version || "3.1.4"} · ऐप जानकारी और नीतियां`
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
                            color={isNavy ? C.sun : isDanger ? "#A52239" : C.ink}
                          />
                        </View>
                        <Icon
                          name="north-east"
                          size={16}
                          color={isDanger ? "#A52239" : C.muted}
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
            title={tx(`About MalikSe · v${Constants.expoConfig?.version || "3.1.4"}`, `MalikSe के बारे में · v${Constants.expoConfig?.version || "3.1.4"}`)}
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
                <Tag green={p.status === "verified"}>{localizePropertyStatus(p.status, language)}</Tag>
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
  const { language, tx } = useL();
  const hi = language === "hi";
  const user = useAuthStore((x) => x.user),
    router = useRouter(),
    params = useLocalSearchParams(),
    feed = useData(user ? "/users/kyc" : null, [user?.id]),
    [files, setFiles] = useState<DocumentPicker.DocumentPickerAsset[]>([]),
    [fullNameDraft, setFullName] = useState<string | null>(null),
    [documentTypeDraft, setDocumentType] = useState<KycDocumentType | null>(null),
    [documentNumber, setDocumentNumber] = useState(""),
    [dateOfBirthDraft, setDateOfBirth] = useState<string | null>(null),
    [fatherOrSpouseNameDraft, setFatherOrSpouseName] = useState<string | null>(null),
    [districtDraft, setDistrict] = useState<string | null>(null),
    [pincodeDraft, setPincode] = useState<string | null>(null),
    [addressDraft, setAddress] = useState<string | null>(null),
    [declarationAccepted, setDeclarationAccepted] = useState(false),
    [formError, setFormError] = useState(""),
    action = useAction();

  const savedDetails = feed.data?.kycDetails;
  const fullName = fullNameDraft ?? (savedDetails?.fullName || (feed.data ? user?.name : "") || "");
  const documentType = documentTypeDraft ?? savedDetails?.documentType ?? "aadhaar";
  const dateOfBirth = dateOfBirthDraft ?? savedDetails?.dateOfBirth ?? "";
  const fatherOrSpouseName = fatherOrSpouseNameDraft ?? savedDetails?.fatherOrSpouseName ?? "";
  const district = districtDraft ?? savedDetails?.district ?? "";
  const pincode = pincodeDraft ?? savedDetails?.pincode ?? "";
  const address = addressDraft ?? savedDetails?.address ?? "";

  const kycStatus = feed.data?.kycStatus || (feed.data?.isVerifiedIdentity ? "approved" : "not_submitted");
  const isApproved = Boolean(feed.data?.isVerifiedIdentity || kycStatus === "approved");
  const isPending = !isApproved && kycStatus === "pending";
  const needsCorrection = !isApproved && kycStatus === "correction_required";
  const isRejected = !isApproved && kycStatus === "rejected";
  const canEdit = Boolean(user && feed.data && !isApproved && !isPending);
  const selectedDocOption =
    KYC_DOCUMENT_OPTIONS.find((item) => item.id === documentType) || KYC_DOCUMENT_OPTIONS[0];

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
      for (const asset of files) {
        const prepared = await prepareUpload(asset, true);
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
      setFiles([]);
      setDocumentNumber("");
      setDeclarationAccepted(false);
      await feed.refresh();
      void authService.getMe().catch(() => { });
    });
  };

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
          <Button
            title={
              action.busy
                ? tx("Submitting to verifier…", "वेरिफायर को भेजा जा रहा है…")
                : tx("Submit KYC for verifier review", "वेरिफायर जांच के लिए KYC जमा करें")
            }
            disabled={action.busy}
            onPress={handleSubmitKyc}
          />
        ) : undefined
      }
    >
      <Protected>
        <View style={[s.panel, s.kycSummary]}>
          <View style={s.row}>
            <View style={s.featureIcon}><Icon name="verified-user" size={26} /></View>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={s.h2}>{tx("Verification status", "सत्यापन स्थिति")}</Text>
              <Tag green={isApproved}>
                {isApproved
                  ? tx("Verified by Verifier", "वेरिफायर द्वारा सत्यापित")
                  : isPending && feed.data?.isClaimedByVerifier
                    ? tx("Under Active Verifier Review", "वेरिफायर द्वारा जांच जारी")
                    : localizeKycStatus(kycStatus, language)}
              </Tag>
            </View>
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
          {(needsCorrection || isRejected) && (
            <View style={{ padding: 12, borderRadius: 14, backgroundColor: "#FFF5F5", borderWidth: 1, borderColor: "#EAC3CA", gap: 4 }}>
              <Text style={[s.cardTitle, { color: "#A52239" }]}>
                {needsCorrection
                  ? tx("Correction requested by verifier", "वेरिफायर ने सुधार मांगा है")
                  : tx("Submission declined by verifier", "वेरिफायर द्वारा अस्वीकृत")}
              </Text>
              <Text style={[s.body, { color: "#7F1D1D" }]}>
                {feed.data?.identityReview?.notes ||
                  tx("Please update your details and upload clear documents.", "कृपया विवरण सुधारें और साफ़ कागज़ात दोबारा अपलोड करें।")}
              </Text>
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

        <GovernmentDisclaimerCard compact />
        <ErrorBox text={formError || feed.error || action.error} />
        {feed.loading && <ActivityIndicator color={C.ink} />}

        {(isPending || isApproved) && feed.data?.kycDetails && (
          <View style={s.panel}>
            <Text style={s.h2}>{tx("Submitted details", "जमा किया गया KYC रिकॉर्ड")}</Text>
            <View style={{ gap: 6 }}>
              <Text style={s.body}>
                <Text style={{ fontFamily: "ManropeExtraBold" }}>{tx("Full name:", "पूरा नाम:")} </Text>
                {feed.data.kycDetails.fullName}
              </Text>
              <Text style={s.body}>
                <Text style={{ fontFamily: "ManropeExtraBold" }}>{tx("Document:", "दस्तावेज़:")} </Text>
                {kycDocumentLabel(feed.data.kycDetails.documentType, hi)}
                {feed.data.kycDetails.documentNumberMasked ? ` (${feed.data.kycDetails.documentNumberMasked})` : ""}
              </Text>
              <Text style={s.body}>
                <Text style={{ fontFamily: "ManropeExtraBold" }}>{tx("Date of birth:", "जन्म तिथि:")} </Text>
                {feed.data.kycDetails.dateOfBirth}
              </Text>
              {Boolean(feed.data.kycDetails.fatherOrSpouseName) && (
                <Text style={s.body}>
                  <Text style={{ fontFamily: "ManropeExtraBold" }}>{tx("Father/Spouse:", "पिता/पति-पत्नी:")} </Text>
                  {feed.data.kycDetails.fatherOrSpouseName}
                </Text>
              )}
              <Text style={s.body}>
                <Text style={{ fontFamily: "ManropeExtraBold" }}>{tx("Location:", "स्थान:")} </Text>
                {feed.data.kycDetails.district} - {feed.data.kycDetails.pincode}
              </Text>
              <Text style={s.body}>
                <Text style={{ fontFamily: "ManropeExtraBold" }}>{tx("Address:", "पता:")} </Text>
                {feed.data.kycDetails.address}
              </Text>
            </View>
            {isPending && (
              <Button
                title={tx("Refresh status", "स्थिति ताज़ा करें")}
                secondary
                onPress={() => {
                  void feed.refresh();
                  void authService.getMe().catch(() => { });
                }}
              />
            )}
          </View>
        )}

        {canEdit && (
          <>
            <View style={s.panel}>
              <Text style={s.h2}>{tx("Identity details", "पहचान के विवरण")}</Text>
              <Text style={s.muted}>
                {tx(
                  "Enter details exactly as printed on your official ID card. A verifier will match these fields with your uploaded document.",
                  "अपने पहचान पत्र में छपे विवरण बिल्कुल सही दर्ज करें। वेरिफायर इन जानकारियों का आपके कागज़ात से मिलान करेगा।"
                )}
              </Text>

              <View style={{ gap: 6 }}>
                <Text style={s.fieldLabel}>{tx("Legal name", "पूरा नाम (ID के अनुसार)")} *</Text>
                <TextInput
                  style={s.input}
                  value={fullName}
                  onChangeText={setFullName}
                  placeholder={tx("Full name on ID", "पहचान पत्र पर नाम")}
                  placeholderTextColor="#6f82a8"
                />
              </View>

              <View style={{ gap: 8 }}>
                <Text style={s.fieldLabel}>{tx("ID type", "पहचान पत्र")} *</Text>
                <View style={[s.row, { flexWrap: "wrap", gap: 8 }]}>
                  {KYC_DOCUMENT_OPTIONS.map((opt) => {
                    const active = opt.id === documentType;
                    return (
                      <Pressable
                        key={opt.id}
                        accessibilityRole="button"
                        onPress={() => setDocumentType(opt.id)}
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
                </View>
              </View>

              <View style={{ gap: 6 }}>
                <Text style={s.fieldLabel}>{tx("ID number", "पहचान पत्र नंबर")} *</Text>
                <TextInput
                  style={s.input}
                  value={documentNumber}
                  onChangeText={setDocumentNumber}
                  placeholder={selectedDocOption.placeholder}
                  placeholderTextColor="#6f82a8"
                  autoCapitalize="characters"
                />
              </View>

              <View style={{ gap: 6 }}>
                <Text style={s.fieldLabel}>{tx("Date of birth (YYYY-MM-DD)", "जन्म तिथि (YYYY-MM-DD)")} *</Text>
                <TextInput
                  style={s.input}
                  value={dateOfBirth}
                  onChangeText={setDateOfBirth}
                  placeholder="1994-05-18"
                  placeholderTextColor="#6f82a8"
                  keyboardType="numbers-and-punctuation"
                />
              </View>

              <View style={{ gap: 6 }}>
                <Text style={s.fieldLabel}>{tx("Father's / Spouse's name (optional)", "पिता / जीवनसाथी का नाम (वैकल्पिक)")}</Text>
                <TextInput
                  style={s.input}
                  value={fatherOrSpouseName}
                  onChangeText={setFatherOrSpouseName}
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
                    onChangeText={setDistrict}
                    placeholder={tx("e.g. Patna", "जैसे पटना")}
                    placeholderTextColor="#6f82a8"
                  />
                </View>
                <View style={{ width: 130, gap: 6 }}>
                  <Text style={s.fieldLabel}>{tx("Pincode", "पिनकोड")} *</Text>
                  <TextInput
                    style={s.input}
                    value={pincode}
                    onChangeText={setPincode}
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
                  onChangeText={setAddress}
                  multiline
                  placeholder={tx("House/flat, street, locality, city/district", "मकान नंबर, गली, मोहल्ला, शहर/ज़िला")}
                  placeholderTextColor="#6f82a8"
                />
              </View>
            </View>

            <View style={s.panel}>
              <Text style={s.h2}>{tx("Identity documents", "पहचान के कागज़ात")}</Text>
              <Text style={s.muted}>
                {tx(
                  "Upload clear front & back photos or PDF of your chosen ID. JPG, PNG or PDF, up to 5 MB each; max 3 files.",
                  "चुने गए पहचान पत्र की साफ़ आगे-पीछे की फोटो या PDF अपलोड करें (5 MB तक, अधिकतम 3 फ़ाइलें)।"
                )}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tx("Choose identity documents", "पहचान पत्र चुनें")}
                disabled={action.busy}
                style={s.uploadTarget}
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
              >
                <View style={s.featureIcon}><Icon name="cloud-upload" size={24} /></View>
                <Text style={s.cardTitle}>
                  {files.length
                    ? tx("Replace selected documents", "चुने गए कागज़ात बदलें")
                    : tx("Tap to upload documents", "कागज़ात अपलोड करने के लिए टैप करें")}
                </Text>
                <Text style={s.muted}>JPG, PNG {tx("or", "या")} PDF</Text>
              </Pressable>
              {files.map((f, index) => (
                <View key={`${f.uri}-${index}`} style={s.documentRow}>
                  <Icon name="description" size={18} />
                  <Text style={[s.body, { flex: 1 }]} numberOfLines={1}>{f.name}</Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setFiles((prev) => prev.filter((_, idx) => idx !== index))}
                    style={{ padding: 6 }}
                  >
                    <Icon name="close" size={18} color="#A52239" />
                  </Pressable>
                </View>
              ))}

              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: declarationAccepted }}
                onPress={() => setDeclarationAccepted((prev) => !prev)}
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
      </Protected>
    </MarketplaceShell>
  );
}
export function PropertyDetailScreen() {
  const { language, tx } = useL();
  const { id } = useLocalSearchParams(),
    router = useRouter(),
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
      if (userRole === "user" && !termsAcceptedAt && !termsConfirmed) {
        throw new Error(tx("Please accept the Terms & Conditions before contacting staff or making an offer.", "टीम से संपर्क करने या ऑफ़र भेजने से पहले कृपया नियम एवं शर्तें स्वीकार करें।"));
      }
      if (userRole === "user" && !termsAcceptedAt && termsConfirmed) {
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
  const photos: string[] = p?.media?.photos || [];
  const activePhoto = Math.min(galleryIndex, Math.max(0, photos.length - 1));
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
          {Boolean(userId && userRole === "user" && !termsAcceptedAt) && (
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
              disabled={action.busy || Boolean(userId && userRole === "user" && !termsAcceptedAt && !termsConfirmed)}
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
            style={[
              s.photo,
              { height: 340, borderRadius: 24, overflow: "hidden", backgroundColor: "#0F172A" },
            ]}
          >
            <PropertyImage
              source={photos.length ? { uri: photos[activePhoto] } : resolvePropertyPhotoSource(p)}
              fallbackSource={getFallbackPropertyPhotoSource(p, activePhoto)}
              isPublic
              style={StyleSheet.absoluteFill}
              resizeMode="contain"
            />
            {photos.length > 0 && <Text style={s.photoCounter}>{activePhoto + 1} / {photos.length} {tx("photos", "फ़ोटो")}</Text>}
            <View style={s.imageTags}>
              <Tag green>{tx("✓ MalikSe Reviewed", "✓ MalikSe समीक्षित")}</Tag>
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
                    isPublic
                    style={StyleSheet.absoluteFill}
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
          {(checks.length > 0 || p?.badges?.fullyVerified) && <View style={[s.panel, s.kycSummary]}>
            <Text style={s.h2}>{tx("Internal review", "MalikSe आंतरिक समीक्षा विवरण")}</Text>
            {checks.map(([key, title]) => (
              <View key={key} style={s.row}><Icon name="check-circle" size={19} color={C.green} /><Text style={s.body}>{title}</Text></View>
            ))}
            <Text style={s.small}>
              {tx(
                "Staff check owner KYC IDs, submitted property documents, and map coordinates (with site visits where applicable). A Verified badge means MalikSe reviewed the listing and does not guarantee legal title.",
                "टीम जमा KYC पहचान, प्रॉपर्टी दस्तावेज़ व लोकेशन पिन की जांच करती है (जहां लागू हो वहां साइट विज़िट सहित)। Verified बैज केवल आंतरिक समीक्षा दर्शाता है और कानूनी मालिकाना हक़ की गारंटी नहीं है।"
              )}
            </Text>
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
            <View style={s.map}><VerifiedPropertyMap properties={[p]} onSelect={() => { }} /></View>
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
              numeric
              value={amount}
              onChangeText={setAmount}
            />
            <Field
              title={tx("Message", "संदेश")}
              value={message}
              onChangeText={setMessage}
              multiline
            />
            {Boolean(userId && userRole === "user" && !termsAcceptedAt) && (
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
              disabled={action.busy || !Number(amount) || Number(amount) <= 0 || Boolean(userId && userRole === "user" && !termsAcceptedAt && !termsConfirmed)}
              onPress={() => contact(true)}
            />
          </View>
          <GovernmentDisclaimerCard compact />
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
  { type: "Registry", titleEn: "Sale deed / title document", titleHi: "रजिस्ट्री / मालिकाना कागज़", subEn: "Optional · PDF, JPG/JPEG or PNG (max 20 MB)", subHi: "वैकल्पिक · PDF, JPG/JPEG या PNG (अधिकतम 20 MB)" },
  { type: "Utility or Tax Bill", titleEn: "Electricity or tax bill", titleHi: "बिजली बिल या रसीद", subEn: "Optional · PDF, JPG/JPEG or PNG (max 20 MB)", subHi: "वैकल्पिक · PDF, JPG/JPEG या PNG (अधिकतम 20 MB)" },
] as const;
type PostDocumentType = (typeof postDocumentOptions)[number]["type"];
type PostDocument = { asset: DocumentPicker.DocumentPickerAsset; type: PostDocumentType };

export function PostScreen() {
  const { language, tx } = useL();
  const router = useRouter(),
    params = useLocalSearchParams(),
    user = useAuthStore((x) => x.user),
    [draftId, setDraftId] = useState(String(params.id || "")),
    [showCoordinates, setShowCoordinates] = useState(false),
    [parcelFocus, setParcelFocus] = useState<MapFocus>(),
    [step, setStep] = useState(1),
    [done, setDone] = useState(false),
    [consent, setConsent] = useState(false),
    [reviewLinkError, setReviewLinkError] = useState(false),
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
  const canPost = user?.role === "user" && approved(user);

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

  const onAdvisorIdChange = (text: string) => {
    let clean = text.trim().toUpperCase();
    if (/^[1-9][0-9]{5}$/.test(clean)) {
      clean = `ADV-${clean}`;
    } else if (/^ADV[1-9][0-9]{5}$/.test(clean)) {
      clean = `ADV-${clean.slice(3)}`;
    }
    setForm((f: any) => ({ ...f, requestedAdvisorId: clean }));
  };

  const set = (key: string) => (value: any) =>
    setForm((f: any) => ({ ...f, [key]: value }));

  const onParcelChange = useCallback((next: LatLngPoint[]) => {
    setPoints(next);
    if (next.length) {
      setForm((f: any) => f.lat && f.lng ? f : ({
        ...f,
        lat: String(next[0].lat),
        lng: String(next[0].lng),
      }));
    }
  }, []);
  const setPropertyLocation = useCallback((point: MapPoint) => {
    setForm((current: any) => ({ ...current, lat: String(point.lat), lng: String(point.lng) }));
  }, []);
  const formLocation = { lat: Number(form.lat), lng: Number(form.lng) };
  const selectedLocation = form.lat?.trim() && form.lng?.trim() && validMapPoint(formLocation) ? formLocation : undefined;

  const runAction = action.run;
  const editorUserId = user?.id;
  useEffect(() => {
    if (canPost && params.id && editorUserId)
      void runAction(async () => {
        const p = (await api.get(`/properties/${params.id}/workspace`)).data;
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
          requestedAdvisorId: p.requestedAdvisorId || "",
        });
      });
  }, [canPost, params.id, editorUserId, runAction]);
  const pick = async (documentType?: PostDocumentType) => {
    const lang = useLanguageStore.getState().language;
    const result = await DocumentPicker.getDocumentAsync({
      type: documentType
        ? ["application/pdf", "image/jpeg", "image/png"]
        : ["image/jpeg", "image/png", "image/webp"],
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
      return;
    }
    const existingCount = (form.media?.photos?.length || 0) + photos.length;
    const accepted: DocumentPicker.DocumentPickerAsset[] = [];
    for (const asset of result.assets) {
      const mime = (asset.mimeType || "").toLowerCase();
      const name = (asset.name || "").toLowerCase();
      const validType = ["image/jpeg", "image/jpg", "image/png", "image/webp"].includes(mime) || /\.(jpe?g|png|webp)$/i.test(name);
      if (!validType) {
        throw new Error(localizeTx(lang, `"${asset.name}" is not supported. Photos must be JPG/JPEG, PNG, or WebP.`, `"${asset.name}" समर्थित नहीं है। फ़ोटो केवल JPG/JPEG, PNG या WebP होनी चाहिए।`));
      }
      if ((asset.size || 0) > 10 * 1024 * 1024) {
        throw new Error(localizeTx(lang, `"${asset.name}" exceeds the 10 MB per-photo size limit.`, `"${asset.name}" 10 MB प्रति फ़ोटो सीमा से बड़ा है।`));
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
        return localizeTx(lang, "Upload at least 1 property photo (JPG/JPEG, PNG, or WebP, max 10 MB) before continuing.", "आगे बढ़ने से पहले कम से कम 1 प्रॉपर्टी फ़ोटो (JPG/JPEG, PNG या WebP, अधिकतम 10 MB) जोड़ें।");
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
      if (!canPost) throw new Error(localizeTx(lang, "A verified buyer/seller account is required to post property.", "प्रॉपर्टी जोड़ने के लिए सत्यापित खरीदार/विक्रेता खाता ज़रूरी है।"));
      for (const sNum of [1, 2, 3, 4]) {
        const err = validateStep(sNum);
        if (err) throw new Error(err);
      }
      if (!consent)
        throw new Error(localizeTx(lang, "Accept the declaration before submitting.", "जमा करने से पहले घोषणा पर सही का निशान लगाएं।"));
      if (points.length > 0 && points.length < 3)
        throw new Error(localizeTx(lang, "Complete the boundary with at least 3 points, or clear it.", "सीमा पूरी करने के लिए कम से कम 3 बिंदु चुनें, या इसे साफ़ करें।"));
      if (!user?.termsAcceptedAt) {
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
      if (!form.lat || !form.lng)
        throw new Error(localizeTx(useLanguageStore.getState().language, "Set the property location before submitting.", "जमा करने से पहले नक्शे पर प्रॉपर्टी की लोकेशन सेट करें।"));
      let id = draftId;
      if (id) await api.patch(`/properties/${id}`, payload);
      else {
        id = (await api.post("/properties", payload)).data._id;
        setDraftId(id);
      }
      for (const asset of photos) {
        const prepared = await prepareUpload(asset, false),
          body = new FormData();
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
      }
      for (const document of documents) {
        const { asset, type } = document;
        const prepared = await prepareUpload(asset, true),
          body = new FormData();
        body.append("uploadId", uploadKey(`${type}:${asset.uri}`));
        body.append("propertyId", id);
        body.append("type", type);
        if (Platform.OS === "web")
          body.append("file", prepared.file, prepared.name);
        else body.append("file", prepared.file as any);
        await api.post("/documents", body, {
          headers: { "Content-Type": "multipart/form-data" },
          timeout: 120000,
        });
        setDocuments(current => current.filter(item => item !== document));
      }
      await api.post(`/properties/${id}/submit`, { consent: true });
      setDone(true);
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
  if (user && user.role !== "user") {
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
          "Listings come from verified owners; complete assigned inspections from your workspace.",
          "प्रॉपर्टी सत्यापित मालिक जोड़ते हैं; अपने डैशबोर्ड से सौंपी गई जांचें पूरी करें।"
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
          ? tx("Your listing has been submitted", "आपकी लिस्टिंग जमा हो गई है")
          : canPost
            ? tx(`Step ${step} of 5 · Private until verified`, `चरण ${step} / 5 · सत्यापन तक निजी रहेगी`)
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
              <ErrorBox text={action.error} />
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
                      ? tx("Submitting…", "जमा हो रहा है…")
                      : step === 5
                        ? tx("Submit for verification", "जांच के लिए जमा करें")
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
                        <Text style={[s.progressLabel, reached && { color: C.sun }]}>{label}</Text>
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
                <Empty
                  title={tx("Submitted for review", "जांच के लिए जमा हो गया")}
                  text={tx("Your assigned Advisor or Verifier will review your property. Track updates in My Listings.", "आपकी टीम जल्द ही प्रॉपर्टी की जांच करेगी। ताज़ा स्थिति 'मेरी लिस्टिंग' में देखें।")}
                  action={
                    <Button
                      title={tx("My listings", "मेरी लिस्टिंग")}
                      onPress={() => router.replace("/my-properties")}
                    />
                  }
                />
              ) : (
          <>
                  <ErrorBox text={action.error} />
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
                              <View style={s.row}>
                                <Field uppercaseLabel numeric title={tx("Price (₹) * (> 0)", "कीमत (₹) * (> 0)")} value={form.price} onChangeText={set("price")} />
                                <Field uppercaseLabel numeric title={tx("Total area (sq ft) * (> 0)", "कुल क्षेत्रफल (वर्गफ़ीट) * (> 0)")} value={form.totalArea} onChangeText={(v: string) => setForm((f: any) => ({ ...f, totalArea: v, sellableArea: (!f.sellableArea || f.sellableArea === f.totalArea) ? v : f.sellableArea }))} />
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
                                {step === 4 && (
                          <>
                                        <PostSection number={4} title={tx("Photos *", "फ़ोटो *")}>
                                          <Text style={s.small}>
                                            {tx(
                                              "Mandatory: 1–10 photos · Accepted formats: JPG / JPEG, PNG, WebP only · Max size: 10 MB per photo. First photo is the cover.",
                                              "अनिवार्य: 1–10 फ़ोटो · मान्य फ़ॉर्मैट: केवल JPG / JPEG, PNG, WebP · अधिकतम आकार: 10 MB प्रति फ़ोटो। पहली फ़ोटो मुख्य होगी।"
                                            )}
                                          </Text>
                                          <View style={s.postTypeGrid}>
                                            <Pressable accessibilityRole="button" accessibilityLabel={tx("Add photo", "फ़ोटो जोड़ें")}
                                              style={[s.postMediaTile, s.postMediaAdd]} disabled={action.busy || form.media.photos.length + photos.length >= 10}
                                              onPress={() => action.run(() => pick())}>
                                              <Icon name="photo-camera" size={26} />
                                              <Text style={s.cardTitle}>{tx("Add photo", "फ़ोटो जोड़ें")}</Text>
                                            </Pressable>
                                            {form.media.photos.map((uri: string, index: number) => (
                                              <View key={uri} style={s.postMediaTile}>
                                                <PropertyImage
                                                  source={{ uri }}
                                                  fallbackSource={getFallbackPropertyPhotoSource(form, index)}
                                                  style={StyleSheet.absoluteFill}
                                                />
                                                {index === 0 && <Text style={s.postCover}>{tx("Cover", "मुख्य फ़ोटो")}</Text>}
                                              </View>
                                            ))}
                                            {photos.map((photo, index) => (
                                              <View key={photo.uri} style={s.postMediaTile}>
                                                <Image source={{ uri: photo.uri }} style={StyleSheet.absoluteFill} />
                                                {index === 0 && !form.media.photos.length && <Text style={s.postCover}>{tx("Cover", "मुख्य फ़ोटो")}</Text>}
                                                <Pressable accessibilityRole="button" accessibilityLabel={`${tx("Remove", "हटाएं")} ${photo.name}`}
                                                  disabled={action.busy} style={s.postPhotoRemove}
                                                  onPress={() => setPhotos(current => current.filter(item => item.uri !== photo.uri))}>
                                                  <Icon name="close" color="white" size={18} />
                                                </Pressable>
                                              </View>
                                            ))}
                                          </View>
                                          <Text style={s.muted}>{tx("Uploaded photos: 1–10 · JPG/JPEG, PNG, WebP · Max 10 MB each.", "अपलोड फ़ोटो: 1–10 · JPG/JPEG, PNG, WebP · अधिकतम 10 MB प्रति फ़ोटो।")}</Text>
                                        </PostSection>
                                            <PostSection number={5} title={tx("Documents (Optional)", "कागज़ात (वैकल्पिक)")}>
                                              <Text style={s.small}>
                                                {tx(
                                                  "Optional: Up to 20 files (180 MB total) · Accepted formats: PDF, JPG / JPEG, PNG only · Max size: 20 MB per file.",
                                                  "वैकल्पिक: अधिकतम 20 फ़ाइलें (कुल 180 MB) · मान्य फ़ॉर्मैट: केवल PDF, JPG / JPEG, PNG · अधिकतम आकार: 20 MB प्रति फ़ाइल।"
                                                )}
                                              </Text>
                                              {postDocumentOptions.map(({ type, titleEn, titleHi, subEn, subHi }) => {
                                                const selected = documents.filter(document => document.type === type);
                                                return (
                                                  <View key={type} style={[s.row, s.postCounter]}>
                                                    <View style={s.postDocumentIcon}><Icon name="description" size={22} /></View>
                                                    <View style={{ flex: 1 }}>
                                                      <Text style={s.cardTitle}>{language === "hi" ? titleHi : titleEn}</Text>
                                                      {selected.length ? selected.map(({ asset }) => (
                                                        <Text key={asset.uri} style={s.small}>
                                                          {asset.name}{asset.size != null ? ` · ${(asset.size / 1048576).toFixed(2)} MB` : ""}
                                                        </Text>
                                                      )) : <Text style={s.muted}>{language === "hi" ? subHi : subEn}</Text>}
                                                      {selected.length > 0 && <Text style={[s.small, { color: C.green }]}>{tx("Ready to upload", "अपलोड के लिए तैयार")}</Text>}
                                                    </View>
                                                    <Button title={selected.length ? tx("Replace", "बदलें") : tx("Upload", "अपलोड करें")} disabled={action.busy} onPress={() => action.run(() => pick(type))} />
                                                  </View>
                                                );
                                              })}
                                              <View style={s.row}>
                                                <Icon name="lock-outline" color={C.muted} size={18} />
                                                <Text style={[s.muted, { flex: 1 }]}>{tx("Ownership documents are private and used for verification.", "मालिकाना कागज़ात निजी रहते हैं और केवल सत्यापन के लिए इस्तेमाल होते हैं।")}</Text>
                                              </View>
                                            </PostSection>
                                          </>
            )}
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
                                                style={s.row}
                                                onPress={() => setConsent(!consent)}
                                              >
                                                <Icon
                                                  name={consent ? "check-box" : "check-box-outline-blank"}
                                                />
                                                <Text style={[s.body, { flex: 1 }]}>
                                                  {tx(
                                                    "* I am authorized to list this property, accept MalikSe's Terms & Conditions and Privacy Policy, and confirm that all details and disclosures are accurate.",
                                                    "* मुझे इस प्रॉपर्टी को लिस्ट करने का अधिकार है, मैं MalikSe के नियम एवं शर्तें और प्राइवेसी पॉलिसी स्वीकार करता/करती हूँ, और दी गई सभी जानकारियां सही हैं।"
                                                  )}
                                                </Text>
                                              </Pressable>
                                            </PostSection>
                                          )}
                                          {Boolean(draftId) && (
                                            <Text style={s.small}>
                                              {tx(
                                                `Draft saved: ${draftId}. Uploads are retained if submission needs to be retried.`,
                                                `ड्राफ्ट सेव: ${draftId}। जरूरत पड़ने पर दोबारा कोशिश करने पर अपलोड सुरक्षित रहेंगे।`
                                              )}
                                            </Text>
                                          )}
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
                                      root: {flex: 1, backgroundColor: C.bg },
                                    header: {flexDirection: "row", alignItems: "center", gap: 10 },
                                    heroInner: {width: "100%", maxWidth: 1140, alignSelf: "center", gap: brandHeader.gap },
                                    heroBrandGroup: {gap: brandHeader.gap },
                                    compactHeroInner: {gap: 10 },
                                    heroIcon: {
                                      width: 42, height: 42, borderRadius: 21, alignItems: "center",
                                    justifyContent: "center", backgroundColor: "rgba(255,255,255,0.15)",
                                    borderWidth: 1, borderColor: "rgba(255,255,255,0.20)",
  },
                                    scroll: {paddingBottom: 108 },
                                    scrollWithArtwork: {flexGrow: 1, paddingBottom: 0 },
                                    fitArtworkToViewport: {flex: 1 },
                                    wishlistGuestToolbar: {flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 },
                                    wishlistHeaderBrowse: {
                                      minHeight: 44, maxWidth: "100%", flexDirection: "row", alignItems: "center", gap: 7,
                                    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, backgroundColor: C.sun,
  },
                                    wishlistSaveTip: {flexGrow: 1, flexBasis: 104, maxWidth: 158, flexDirection: "row", alignItems: "center", gap: 6 },
                                    wishlistSaveTipText: {flexShrink: 1, color: "#E7EDF5", fontFamily: font, fontSize: 12, lineHeight: 17 },
                                    wishlistToolbar: {
                                      flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between",
                                    gap: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: "#FFFFFF26",
  },
                                    wishlistSummary: {flexDirection: "row", alignItems: "center", gap: 7, maxWidth: "100%" },
                                    wishlistSummaryText: {flexShrink: 1, fontFamily: "ManropeBold", fontSize: 13, color: "#fff" },
                                    wishlistSort: {
                                      minHeight: 44, maxWidth: "100%", paddingHorizontal: 13, paddingVertical: 8,
                                    flexDirection: "row", alignItems: "center", gap: 7, borderRadius: 22, backgroundColor: "#fff",
  },
                                    wishlistBrowse: {backgroundColor: C.sunSoft },
                                    wishlistSortText: {flexShrink: 1, fontFamily: "ManropeBold", fontSize: 13, color: C.ink },
                                    wishlistArtwork: {flex: 1, minHeight: 0, alignItems: "center", justifyContent: "center" },
                                    wishlistWatermarkFrame: {width: "86%", maxWidth: 335, height: "95%" },
                                    watermarkFrame: {width: "72%", maxWidth: 280, aspectRatio: 1.2 },
                                    watermarkImage: {width: "100%", height: "100%" },
                                    advisorPostCard: {padding: 18, gap: 12, backgroundColor: "#FFFDF7" },
                                    advisorPostShortcut: {
                                      flexDirection: "row", alignItems: "center", gap: 12, padding: 11,
                                    borderRadius: 18, backgroundColor: C.sunSoft,
  },
                                    advisorPostShortcutCopy: {flex: 1, minWidth: 0, gap: 2 },
                                    advisorPostShortcutTitle: {color: C.ink, fontFamily: "ManropeExtraBold", fontSize: 15 },
                                    advisorPostShortcutHint: {color: C.muted, fontFamily: font, fontSize: 12 },
                                    advisorPostIcon: {
                                      width: 44, height: 44, borderRadius: 14, backgroundColor: C.sun,
                                    alignItems: "center", justifyContent: "center",
  },
                                    advisorPostTitle: {fontFamily: fontDisplay, fontSize: 22, lineHeight: 27, color: C.ink },
                                    advisorPostDescription: {fontFamily: font, fontSize: 14, lineHeight: 20, color: C.muted },
                                    advisorPostArtwork: {minHeight: 152, maxHeight: 265, marginTop: 10 },
                                    staffPostCard: {padding: 18, gap: 12, backgroundColor: "#FFFDF7" },
                                    staffPostTop: {flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
                                    staffPostBadgeIcon: {
                                      width: 42, height: 42, borderRadius: 14, backgroundColor: C.sunSoft,
                                    alignItems: "center", justifyContent: "center",
  },
                                    staffRoleChip: {
                                      paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14, backgroundColor: C.sunSoft,
                                    borderWidth: 1, borderColor: "rgba(20, 38, 62, 0.1)",
  },
                                    staffRoleChipText: {fontFamily: "ManropeExtraBold", fontSize: 11.5, color: C.ink },
                                    staffPostPoints: {
                                      gap: 10, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(20, 38, 62, 0.12)",
  },
                                    staffPostPointText: {flex: 1, lineHeight: 17 },
                                    staffPostActions: {flexDirection: "row", flexWrap: "wrap", gap: 10, paddingTop: 2 },
                                    staffPostActionBtn: {flexGrow: 1, flexBasis: 138 },
                                    staffPostArtwork: {minHeight: 165, maxHeight: 250, marginTop: 6, opacity: 0.94 },
                                    postWatermarkFrame: {flex: 1, minHeight: 0, width: "86%", maxWidth: 420, alignSelf: "center" },
                                    postPrepIcon: {width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#FFF1C0" },
                                    bodyOverlayHost: {position: "relative" },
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
                                    content: {width: "100%", maxWidth: 1180, alignSelf: "center", padding: 20, gap: 18 },
                                    row: {flexDirection: "row", alignItems: "center", gap: 10 },
                                    between: {
                                      flexDirection: "row",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    gap: 10,
  },
                                    wrap: {flexDirection: "row", flexWrap: "wrap", gap: 10 },
                                    searchControls: {flexDirection: "row", alignItems: "center", gap: 8 },
                                    searchInputRow: {flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", padding: 4, borderRadius: 16, backgroundColor: "#fff" },
                                    searchInputText: {
                                      flex: 1, minWidth: 0, minHeight: 44, paddingLeft: 10, paddingRight: 4, paddingVertical: 0,
                                    color: C.ink, fontFamily: "ManropeBold", fontSize: 15.5, textAlignVertical: "center",
  },
                                    searchDisplayButton: {flex: 1, minWidth: 0, minHeight: 44, paddingLeft: 10, paddingRight: 4, justifyContent: "center" },
                                    searchDisplayText: {fontFamily: "ManropeBold", fontSize: 15.5, lineHeight: 20, color: C.ink },
                                    searchClear: {width: 28, height: 38, marginRight: 2, alignItems: "center", justifyContent: "center", borderRadius: 10 },
                                    searchSubmit: {width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: C.sun },
                                    searchNoticeText: {color: "#8C4518", backgroundColor: "#FCEBD9", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12 },
                                    searchResultsControls: {flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8 },
                                    searchFilterPanel: {gap: 12 },
                                    searchFilterHeader: {flexDirection: "row", alignItems: "center", gap: 10 },
                                    searchFilterIcon: {width: 40, height: 40, borderRadius: 13, backgroundColor: "#FFF1C0", alignItems: "center", justifyContent: "center" },
                                    searchFilterTitle: {flex: 1, color: C.ink, fontFamily: "Fraunces", fontSize: 21 },
                                    searchFilterClose: {width: 44, height: 44, borderRadius: 22, backgroundColor: C.bg, alignItems: "center", justifyContent: "center" },
                                    searchFilterChip: {minHeight: 44, borderWidth: 1, borderColor: C.line, paddingHorizontal: 14, borderRadius: 22, alignItems: "center", justifyContent: "center" },
                                    searchFilterChipSelected: {backgroundColor: C.ink, borderColor: C.ink },
                                    searchFilterChipTextSelected: {color: C.sun },
                                    searchMapLoading: {alignItems: "center", justifyContent: "center", zIndex: 1100, backgroundColor: "rgba(20,38,62,0.16)" },
                                    searchMapLoadingPill: {flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 24, backgroundColor: "#fff" },
                                    searchMapLoadingText: {color: C.ink, fontFamily: "ManropeBold" },
                                    searchMapLocation: {position: "absolute", top: 10, right: 10, zIndex: 1001, width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: C.sun, elevation: 3 },
                                    grid: {flexDirection: "row", flexWrap: "wrap", gap: 14 },
                                    h1: {
                                      fontFamily: fontDisplay,
                                    fontSize: 24,
                                    lineHeight: 30,
                                    color: C.ink,
                                    letterSpacing: -0.4,
                                    textShadowColor: "rgba(255, 255, 255, 0.85)",
                                    textShadowOffset: {width: 0, height: 1 },
                                    textShadowRadius: 2,
  },
                                    h2: {
                                      fontFamily: fontDisplay,
                                    fontSize: 20,
                                    lineHeight: 26,
                                    color: C.ink,
                                    letterSpacing: -0.3,
                                    textShadowColor: "rgba(255, 255, 255, 0.85)",
                                    textShadowOffset: {width: 0, height: 1 },
                                    textShadowRadius: 2,
  },
                                    muted: {fontFamily: font, fontSize: 12.5, lineHeight: 18, color: C.muted, fontWeight: "500" },
                                    small: {fontFamily: font, fontSize: 11.5, lineHeight: 16, color: "#536174", fontWeight: "600" },
                                    body: {fontFamily: font, fontSize: 13.5, lineHeight: 21, color: C.ink, fontWeight: "500" },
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
                                    shadowOffset: {width: 0, height: 4 },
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
                                    dangerButton: {backgroundColor: "#FFF0F2", borderWidth: 1, borderColor: "#EAC3CA", shadowOpacity: 0, elevation: 0 },
                                    dangerButtonText: {color: "#A52239" },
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
                                    shadowOffset: {width: 0, height: 2 },
                                    shadowOpacity: 0.03,
                                    shadowRadius: 4,
                                    elevation: 1,
  },
                                    hero: {
                                      paddingHorizontal: 20, paddingBottom: 16, backgroundColor: C.ink,
                                    borderBottomLeftRadius: 34, borderBottomRightRadius: 34, overflow: "hidden",
  },
                                    compactHero: {paddingBottom: 13 },
                                    smallHero: {paddingHorizontal: 16, paddingBottom: 10 },
                                    smallHeroSubtitle: {fontSize: 13, lineHeight: 18 },
                                    heroSun: {
                                      position: "absolute", width: 178, height: 178, borderRadius: 89,
                                    right: -52, top: -58, backgroundColor: C.sun,
  },
                                    heroRay: {
                                      position: "absolute", width: 74, height: 210, borderRadius: 40,
                                    right: 62, top: 70, backgroundColor: "#1C3556", transform: [{rotate: "-30deg" }],
  },
                                    illustratedHeroTitle: {flexDirection: "row", alignItems: "center", gap: 8 },
                                    heroTitle: {fontFamily: fontDisplay, fontSize: 26, lineHeight: 33, color: "#fff" },
                                    heroSubtitle: {fontFamily: font, fontSize: 14, lineHeight: 20, color: "rgba(255,255,255,0.78)" },
                                    homeDistrict: {
                                      flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 8,
                                    minHeight: 44, maxWidth: "100%", paddingHorizontal: 12, paddingVertical: 6,
                                    backgroundColor: C.sunSoft, borderRadius: 22,
  },
                                    homeDistrictLabel: {fontFamily: "ManropeBold", fontSize: 13, color: C.ink, flexShrink: 1 },
                                    tag: {
                                      alignSelf: "flex-start",
                                    paddingHorizontal: 9,
                                    paddingVertical: 4,
                                    borderRadius: 14,
                                    backgroundColor: "rgba(255, 255, 255, 0.95)",
                                    borderWidth: 1,
                                    borderColor: "rgba(10, 69, 181, 0.14)",
                                    shadowColor: "#14263E",
                                    shadowOffset: {width: 0, height: 1 },
                                    shadowOpacity: 0.04,
                                    shadowRadius: 2,
  },
                                    tagText: {fontFamily: font, fontSize: 11, fontWeight: "700", color: C.blue, letterSpacing: 0.1 },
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
                                    shadowOffset: {width: 0, height: 2 },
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
                                    shadowOffset: {width: 0, height: 6 },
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
                                    shadowOffset: {width: 0, height: 6 },
                                    shadowOpacity: 0.08,
                                    shadowRadius: 16,
                                    elevation: 3,
  },
                                    photo: {height: 180 },
                                    listingReviewGuide: {padding: 14, gap: 12, borderRadius: 16, backgroundColor: C.sunSoft, minHeight: 56 },
                                    listingReviewSummary: {padding: 14, gap: 8, borderRadius: 16, backgroundColor: "#F6F3EB", alignItems: "flex-start" },
                                    listingReviewHeader: {alignSelf: "stretch", flexDirection: "row", alignItems: "flex-start", gap: 10 },
                                    listingReviewType: {maxWidth: "48%", backgroundColor: C.sunSoft },
                                    listingReviewTitle: {alignSelf: "stretch", marginBottom: 4 },
                                    listingReviewRow: {alignSelf: "stretch", flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 9, minHeight: 44, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "#CFC8B8" },
                                    listingReviewLabel: {flex: 1 },
                                    listingReviewValue: {flex: 2, textAlign: "right" },
                                    listingReviewEdit: {justifyContent: "center", minHeight: 44 },
                                    cardMedia: {position: "relative", overflow: "hidden", backgroundColor: "#EEE8D9" },
                                    compactCardMedia: {width: "32%", minHeight: 130, flexShrink: 0 },
                                    cardMediaImage: {position: "absolute", top: 0, left: 0, width: "100%", height: "100%" },
                                    compactCardBody: {flex: 1, minWidth: 0 },
                                    placeholder: {
                                      alignItems: "center",
                                    justifyContent: "center",
                                    backgroundColor: "#EEE8D9",
  },
                                    imageTags: {position: "absolute", top: 10, left: 10 },
                                    verifiedTickBadge: {
                                      width: 26,
                                    height: 26,
                                    borderRadius: 13,
                                    paddingHorizontal: 0,
                                    paddingVertical: 0,
                                    alignItems: "center",
                                    justifyContent: "center",
  },
                                    cardBody: {padding: 14, gap: 6 },
                                    price: {fontFamily: font, fontSize: 19, lineHeight: 23, fontWeight: "800", color: C.ink, letterSpacing: -0.4 },
                                    cardTitle: {
                                      fontFamily: "ManropeBold",
                                    fontSize: 14.5,
                                    lineHeight: 20,
                                    color: C.ink,
                                    letterSpacing: -0.2,
  },
                                    link: {fontSize: 12.5, fontWeight: "700", color: C.blue },
                                    dockArtwork: {position: "absolute", left: 0, right: 0, bottom: 0 },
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
                                    shadowOffset: {width: 0, height: 10 },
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
                                    navGlyph: {width: 48, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
                                    navText: {fontFamily: "ManropeBold", fontSize: 10.5, color: "#C7A532" },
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
                                    shadowOffset: {width: 0, height: 6 },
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
                                    kycSummary: {backgroundColor: C.sunSoft },
                                    featureIcon: {width: 46, height: 46, borderRadius: 16, backgroundColor: C.sun, alignItems: "center", justifyContent: "center" },
                                    uploadTarget: {alignItems: "center", justifyContent: "center", gap: 8, padding: 22, borderRadius: 18, borderWidth: 2, borderStyle: "dashed", borderColor: C.line, backgroundColor: C.bg },
                                    documentRow: {flexDirection: "row", alignItems: "center", gap: 8, padding: 10, backgroundColor: C.bg, borderRadius: 12 },
                                    photoCounter: {position: "absolute", right: 12, bottom: 12, color: "#fff", backgroundColor: C.ink, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6, fontFamily: "ManropeBold" },
                                    galleryThumb: {width: 82, height: 62, borderRadius: 14, borderWidth: 2, borderColor: C.line, overflow: "hidden" },
                                    gallerySave: {position: "absolute", top: 12, right: 12, width: 42, height: 42, borderRadius: 21 },
                                    scrollViewport: {flex: 1 },
                                    history: {
                                      padding: 10,
                                    borderLeftWidth: 3,
                                    borderColor: C.blue,
                                    gap: 3,
  },
                                    progress: {flexDirection: "row", justifyContent: "center", gap: 4 },
                                    progressStep: {width: 48, alignItems: "center", gap: 6 },
                                    progressLine: {height: 3, flex: 1, maxWidth: 64, marginTop: 18, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.18)" },
                                    progressCircle: {
                                      height: 36, width: 36, borderRadius: 18, alignItems: "center", justifyContent: "center",
                                    backgroundColor: "rgba(255,255,255,0.14)", borderWidth: 1, borderColor: "rgba(255,255,255,0.22)",
  },
                                    progressReached: {backgroundColor: C.sun, borderColor: C.sun },
                                    progressNumber: {fontFamily: "ManropeExtraBold", color: "#fff" },
                                    progressLabel: {fontFamily: "ManropeBold", fontSize: 11, color: "rgba(255,255,255,0.76)", textAlign: "center" },
                                    postSection: {padding: 18, borderRadius: 22, gap: 16 },
                                    postSectionNumber: {width: 28, height: 28, borderRadius: 14, backgroundColor: C.sun, alignItems: "center", justifyContent: "center" },
                                    postSectionNumberText: {color: C.ink, fontFamily: "ManropeExtraBold", fontSize: 14 },
                                    postPurpose: {flexDirection: "row", padding: 4, gap: 4, borderRadius: 16, backgroundColor: C.bg },
                                    postPurposeOption: {flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 12, paddingVertical: 4 },
                                    postPurposeSelected: {backgroundColor: C.ink },
                                    postPurposeText: {color: C.sun, fontFamily: "ManropeExtraBold", fontSize: 14 },
                                    postPurposeUnavailable: {color: C.muted, fontFamily: "ManropeBold", fontSize: 14 },
                                    postTypeGrid: {flexDirection: "row", flexWrap: "wrap", gap: 8 },
                                    postTypeTile: {width: "31%", minHeight: 86, borderRadius: 16, borderWidth: 1, borderColor: C.line, alignItems: "center", justifyContent: "center", padding: 5, gap: 6, overflow: "hidden" },
                                    postTypeTileSelected: {backgroundColor: C.ink, borderColor: C.ink },
                                    postTypeLabel: {color: C.ink, fontFamily: "ManropeBold", fontSize: 13, textAlign: "center" },
                                    postFieldLabel: {textTransform: "uppercase", letterSpacing: 0.6, color: C.muted, fontFamily: "ManropeExtraBold" },
                                    postCoordinates: {minHeight: 56, flexDirection: "row", alignItems: "center", gap: 10, padding: 12, backgroundColor: C.bg, borderRadius: 14 },
                                    postCounter: {backgroundColor: C.bg, borderRadius: 16, padding: 12 },
                                    postCounterButton: {width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: C.line, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
                                    postCounterValue: {minWidth: 22, textAlign: "center", color: C.ink, fontFamily: "ManropeExtraBold", fontSize: 16 },
                                    postMediaTile: {width: "31%", aspectRatio: 1, borderRadius: 16, overflow: "hidden", backgroundColor: C.bg },
                                    postMediaAdd: {borderWidth: 2, borderStyle: "dashed", borderColor: C.line, backgroundColor: "#FFF7DA", alignItems: "center", justifyContent: "center", gap: 6 },
                                    postCover: {position: "absolute", left: 5, top: 5, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: C.sun, color: C.ink, fontFamily: "ManropeExtraBold", fontSize: 11 },
                                    postPhotoRemove: {position: "absolute", right: 4, top: 4, height: 28, width: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: C.ink },
                                    postDocumentIcon: {width: 40, height: 40, borderRadius: 12, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
                                    footer: {backgroundColor: "#fff", borderTopWidth: 1, borderColor: C.line, paddingHorizontal: 20, paddingTop: 12 },
                                    profileHero: {paddingBottom: 82 },
                                    guestAccountCard: {padding: 20, gap: 14, backgroundColor: "#FFFDF7" },
                                    guestAccountHeading: {flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
                                    guestAccountTitle: {flex: 1, fontFamily: fontDisplay, fontSize: 22, lineHeight: 28, color: C.ink },
                                    guestAccountIcon: {width: 44, height: 44, borderRadius: 14, backgroundColor: C.sunSoft, alignItems: "center", justifyContent: "center" },
                                    guestAccountDescription: {fontFamily: font, fontSize: 14, lineHeight: 21, color: C.muted },
                                    profileHeaderCopy: {flexShrink: 1, minWidth: 0 },
                                    guestProfileHero: {paddingBottom: 24 },
                                    spacedBrandGroup: {gap: 16 },
                                    profileHeroCaption: {fontSize: 13, lineHeight: 15 },
                                    profileContent: {marginTop: -50 },
                                    profileEdit: {width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: C.ink },
                                    profileIdentity: {flexDirection: "row", alignItems: "center", gap: 14, marginTop: 8 },
                                    profilePortrait: {width: 90, height: 90, borderRadius: 45, borderWidth: 3, borderColor: C.sun, alignItems: "center", justifyContent: "center", backgroundColor: "#244268" },
                                    profileInitials: {color: "#fff", fontFamily: fontDisplay, fontSize: 28 },
                                    profileDetails: {flex: 1, gap: 3, alignItems: "flex-start" },
                                    profileName: {color: "#fff", fontFamily: fontDisplay, fontSize: 24, lineHeight: 30 },
                                    profileVerification: {flexDirection: "row", alignItems: "center", gap: 6, marginTop: 7, backgroundColor: "#fff", paddingVertical: 6, paddingHorizontal: 11, borderRadius: 22, maxWidth: "100%" },
                                    profileStats: {flexDirection: "row", paddingVertical: 16, borderRadius: 22, backgroundColor: "#fff", borderWidth: 1, borderColor: C.line, shadowColor: C.ink, shadowOffset: {width: 0, height: 8 }, shadowOpacity: 0.1, shadowRadius: 16, elevation: 3 },
                                    profileStat: {flex: 1, alignItems: "center", justifyContent: "center", minHeight: 52, gap: 2 },
                                    profileDivider: {borderLeftWidth: 1, borderColor: C.line },
                                    profileStatValue: {color: C.ink, fontSize: 23, fontFamily: "ManropeExtraBold" },
                                    profileMenu: {backgroundColor: "#fff", borderRadius: 22, borderWidth: 1, borderColor: C.line, overflow: "hidden", shadowColor: C.ink, shadowOffset: {width: 0, height: 6 }, shadowOpacity: 0.08, shadowRadius: 14, elevation: 2 },
                                    profileMenuTitle: {fontFamily: "ManropeExtraBold", fontSize: 16, color: C.ink, marginBottom: 2 },
                                    preferenceRow: {minHeight: 72, flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
                                    preferenceSeparator: {borderTopWidth: StyleSheet.hairlineWidth, borderColor: C.line },
                                    preferenceDetails: {paddingHorizontal: 14, paddingBottom: 14 },
                                    preferenceIcon: {height: 44, width: 44, borderRadius: 16, backgroundColor: C.sun, alignItems: "center", justifyContent: "center" },
                                    profileBadge: {minWidth: 29, minHeight: 29, borderRadius: 16, backgroundColor: C.ink, paddingHorizontal: 8, alignItems: "center", justifyContent: "center" },
                                    profileBadgeText: {color: C.sun, fontFamily: "ManropeExtraBold", fontSize: 12 },
                                    profileKycBadge: {backgroundColor: C.sunSoft },
                                    profileChevron: {width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: C.bg },
                                    profileActionGrid: {gap: 11 },
                                    profileActionRow: {flexDirection: "row", gap: 11 },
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
                                    shadowOffset: {width: 0, height: 6 },
                                    shadowOpacity: 0.07,
                                    shadowRadius: 14,
                                    elevation: 2,
  },
                                    profileActionDangerTile: {backgroundColor: "#FFFDFD", borderColor: "#EAC3CA" },
                                    profileActionPressed: {opacity: 0.85, transform: [{scale: 0.985 }] },
                                    profileActionTop: {flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
                                    profileActionIcon: {width: 40, height: 40, borderRadius: 13, backgroundColor: C.sun, alignItems: "center", justifyContent: "center" },
                                    profileActionNavyIcon: {backgroundColor: C.ink },
                                    profileActionDangerIcon: {backgroundColor: "#FFF0F2" },
                                    profileActionCopy: {gap: 2 },
                                    profileActionTitle: {fontFamily: "ManropeExtraBold", fontSize: 14.5, lineHeight: 20, color: C.ink },
                                    profileActionSub: {fontFamily: font, fontSize: 12, lineHeight: 16, color: C.muted },
                                    stat: {flex: 1, minHeight: 52, borderRadius: 12, alignItems: "center", justifyContent: "center" },
                                    listingPhoto: {width: 96, height: 104, borderRadius: 16, backgroundColor: C.bg },
});
