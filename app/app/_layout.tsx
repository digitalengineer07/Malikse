import { onLiveEvent, startLiveSession } from "../src/services/realtime";
import { renderAppScreen } from "../components/AppScreen";
import React, { useState, useEffect } from "react";
import { useFonts } from "expo-font";
import { Stack, useRootNavigationState, useRouter, type Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { AppState, LogBox, Platform } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import * as SplashScreen from "expo-splash-screen";
import "react-native-reanimated";
import AppOpeningScreen from "../components/AppOpeningScreen";
import { useAuthStore } from "../src/store/authStore";
import { authService } from "../src/services/authService";

import { marketplaceBackground } from "../constants/theme";
import { hydrateResume } from "../src/store/resumeStore";
import { hydrateLanguage } from "../src/store/languageStore";
import { preloadStartupResources } from "../src/services/startupPreload";
import { cachedMapAssets, preloadMapAssets } from "../src/services/mapAssets";
import { receiveLiveNotification, refreshNotificationCount, scheduleNotificationCount } from "../src/store/notificationStore";
import { useNotificationPrefsStore } from "../src/utils/notificationPrefs";
import { initializeAndroidNotificationChannels, observePushOpens, registerPushDevice } from "../src/services/pushNotifications";
import { resumeChatDelivery } from "../src/features/chat/chatDelivery";

LogBox.ignoreLogs([
  '"shadow*" style props are deprecated. Use "boxShadow".',
  '"textShadow*" style props are deprecated. Use "textShadow".',
  "props.pointerEvents is deprecated. Use style.pointerEvents",
  "Animated: `useNativeDriver` is not supported",
]);

if (Platform.OS === "web" && typeof window !== "undefined") {
  const originalWarn = console.warn;
  console.warn = (...args: any[]) => {
    const msg = typeof args[0] === "string" ? args[0] : "";
    if (
      msg.includes('"shadow*" style props are deprecated') ||
      msg.includes('"textShadow*" style props are deprecated') ||
      msg.includes("props.pointerEvents is deprecated") ||
      msg.includes("useNativeDriver")
    ) {
      return;
    }
    originalWarn(...args);
  };
}

// Prevent native splash screen from auto hiding before JS initializes
SplashScreen.preventAutoHideAsync().catch(() => {});

if (Platform.OS === "web" && typeof window !== "undefined") {
  const id = "leaflet-css";
  if (!document.getElementById(id)) {
    const link = document.createElement("link");
    link.id = id;
    link.rel = "stylesheet";
    link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
    document.head.appendChild(link);
  }
}

let openingCompleted = false;

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    PoppinsRegular: require("../assets/fonts/Poppins-Regular.ttf"),
    Fraunces: require("../assets/fonts/Fraunces_400Regular.ttf"),
    Manrope: require("../assets/fonts/Manrope_400Regular.ttf"),
    ManropeBold: require("../assets/fonts/Manrope_700Bold.ttf"),
    ManropeExtraBold: require("../assets/fonts/Manrope_800ExtraBold.ttf"),
    PoppinsMedium: require("../assets/fonts/Poppins-Medium.ttf"),
    PoppinsSemiBold: require("../assets/fonts/Poppins-SemiBold.ttf"),
    PoppinsBold: require("../assets/fonts/Poppins-Bold.ttf"),
  });
  const [showOpeningScreen, setShowOpeningScreen] = useState(!openingCompleted);
  const hydrated = useAuthStore(state => state.hydrated);
  const userId = useAuthStore(state => state.user?.id);
  const authenticated = useAuthStore(state => Boolean(state.accessToken));
  const router = useRouter();
  const navigationReady = Boolean(useRootNavigationState()?.key);
  const [resumeReady, setResumeReady] = useState(Platform.OS === "web");
  useEffect(() => {
    Promise.all([hydrateResume(), hydrateLanguage()]).finally(() => setResumeReady(true));
  }, []);
  useEffect(() => {
    if (!hydrated) return;
    void refreshNotificationCount();
    if (!userId || !authenticated) {
      useNotificationPrefsStore.getState().resetForLogout();
      return;
    }
    void useNotificationPrefsStore.getState().hydrateFromServer(userId);
    const stopEvents = onLiveEvent(event => {
      if (event.type === "notification" && event.item?.transient) {
        receiveLiveNotification(userId, event.item);
      } else if (event.type === "preferences.changed") {
        void useNotificationPrefsStore.getState().hydrateFromServer(userId, { force: true });
        scheduleNotificationCount();
      } else if (event.type === "sync") {
        scheduleNotificationCount();
        void useNotificationPrefsStore.getState().hydrateFromServer(userId, { force: true });
      } else if (event.type === "notification" || event.type === "inbox.changed") {
        scheduleNotificationCount();
      }
    });
    const stopSession = startLiveSession(userId);
    return () => { stopEvents(); stopSession(); };
  }, [hydrated, userId, authenticated]);

  useEffect(() => {
    if (Platform.OS === "web") return;
    void preloadStartupResources();
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active" && !cachedMapAssets()) preloadMapAssets().catch(() => {});
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    useAuthStore.getState().hydrateSession().then(() => {
      if (useAuthStore.getState().accessToken) authService.getMe().catch(() => {});
    });
  }, []);

  useEffect(() => {
    void initializeAndroidNotificationChannels().catch(() => {
      console.warn("[Device alerts] Android notification channels unavailable");
    });
  }, []);

  useEffect(() => {
    if (hydrated && userId) return resumeChatDelivery(userId);
  }, [hydrated, userId]);

  useEffect(() => {
    if (!hydrated || !userId || !authenticated || !navigationReady || showOpeningScreen || Platform.OS !== "android") return;
    let active = true;
    let dispose: (() => void) | undefined;
    let nextRegistration = 0;
    let registering = false;
    const isCurrent = () => active && useAuthStore.getState().user?.id === userId
      && Boolean(useAuthStore.getState().accessToken);
    const register = async (requestPermission = false) => {
      if (!isCurrent() || registering || Date.now() < nextRegistration) return;
      registering = true;
      try {
        if (await registerPushDevice(userId, requestPermission)) nextRegistration = Date.now() + 5 * 60_000;
      } finally {
        registering = false;
      }
    };
    void register(true);
    const foreground = AppState.addEventListener("change", state => {
      if (state === "active") void register();
    });
    void observePushOpens((kind, id, listingAnnouncement) => {
      if (!isCurrent()) return;
      const currentRole = useAuthStore.getState().user?.role;
      const isStaff = currentRole === "admin" || currentRole === "advisor" || currentRole === "verifier";
      if (kind === "inquiry") router.navigate({ pathname: "/(tabs)/messages", params: { inquiryId: id } });
      else if (kind === "deal") router.navigate(`/deal/${id}` as Href);
      else if (kind === "property") router.navigate((isStaff && !listingAnnouncement ? `/verification/${id}` : `/property/${id}`) as Href);
      else if (kind === "site_visit") router.navigate(`/visits/${id}` as Href);
      else if (kind === "kyc") router.navigate("/kyc" as Href);
      else if (kind === "verifier_kyc") router.navigate((currentRole === "admin" || currentRole === "verifier" ? "/verifier/kyc" : "/kyc") as Href);
      else router.navigate((isStaff ? `/verification/${id}` : "/my-properties") as Href);
    }, () => { if (isCurrent()) scheduleNotificationCount(); })
      .then(stop => { if (active) dispose = stop; else stop(); })
      .catch(() => console.warn("[Device alerts] Notification listener unavailable"));
    return () => { active = false; foreground.remove(); dispose?.(); };
  }, [hydrated, userId, authenticated, navigationReady, showOpeningScreen, router]);

  useEffect(() => {
    if ((fontsLoaded || fontError) && resumeReady) SplashScreen.hideAsync().catch(() => {});
  }, [fontsLoaded, fontError, resumeReady]);

  if ((!fontsLoaded && !fontError) || !resumeReady) return null;

  return (
    <SafeAreaProvider style={{ flex: 1, backgroundColor: marketplaceBackground }}>
      <Stack screenLayout={renderAppScreen} screenOptions={{ headerShown: false, contentStyle: { backgroundColor: marketplaceBackground } }}>
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="property/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="listing/create" options={{ headerShown: false }} />
        <Stack.Screen name="dashboard" options={{ headerShown: false }} />
        <Stack.Screen name="deal/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="visits/index" options={{ headerShown: false }} />
        <Stack.Screen name="visits/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="kyc" options={{ headerShown: false }} />
        <Stack.Screen name="insights" options={{ headerShown: false }} />
        <Stack.Screen name="advisor" options={{ headerShown: false }} />
        <Stack.Screen name="verifier" options={{ headerShown: false }} />
        <Stack.Screen name="admin" options={{ headerShown: false }} />
        <Stack.Screen name="staff-users" options={{ headerShown: false }} />
        <Stack.Screen name="notifications" options={{ presentation: "card" }} />
        <Stack.Screen name="about" options={{ headerShown: false }} />
        <Stack.Screen name="modal" options={{ presentation: "modal" }} />
      </Stack>
      <StatusBar style="dark" />

      {/* Opening screen with active loading bar */}
      {showOpeningScreen && (
        <AppOpeningScreen ready={hydrated} onFinish={() => { openingCompleted = true; setShowOpeningScreen(false); }} />
      )}
    </SafeAreaProvider>
  );
}
