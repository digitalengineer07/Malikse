import { useCallback } from "react";
import { create } from "zustand";
import {
  APP_BAR_DISMISS_KEY,
  APP_PROMO_DISMISS_TTL_MS,
  APP_SHEET_DISMISS_KEY,
  IOS_STATUS,
  isSheetHiddenRoute,
  isTopBarHiddenRoute,
  type AppPromoPlacement,
} from "../config/appPromo";

export type AppPlatform = "android" | "ios" | "desktop";

export function detectAppPlatform(): AppPlatform {
  if (typeof navigator === "undefined") return "desktop";
  const ua = navigator.userAgent || "";
  const touchPoints = typeof navigator.maxTouchPoints === "number" ? navigator.maxTouchPoints : 0;
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && touchPoints > 1)) {
    return "ios";
  }
  if (/Android/i.test(ua)) {
    return "android";
  }
  return "desktop";
}

function isDismissedWithinTtl(key: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return false;
    const ts = Number(raw);
    if (!Number.isFinite(ts) || ts <= 0) return false;
    return Date.now() - ts < APP_PROMO_DISMISS_TTL_MS;
  } catch {
    return false;
  }
}

function writeDismissTimestamp(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, String(Date.now()));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

const viewedPlacements = new Set<string>();

export type AppPromoEventName =
  | "app_promo_view"
  | "app_promo_click"
  | "app_promo_dismiss"
  | "ios_notify_open"
  | "ios_notify_submit";

export function trackAppPromoEvent(
  event: AppPromoEventName,
  payload: Record<string, unknown> = {}
): void {
  if (typeof window !== "undefined") {
    const gtag = (window as any).gtag;
    if (typeof gtag === "function") {
      try {
        gtag("event", event, payload);
      } catch {
        // Ignore analytics runtime errors
      }
    }
  }
  console.debug("[app_promo]", event, payload);
}

interface AppPromoStoreState {
  topBarDismissed: boolean;
  sheetDismissed: boolean;
  topBarMountedVisible: boolean;
  notifyModalOpen: boolean;
  notifySource: AppPromoPlacement | "other";
  setTopBarDismissed: (v: boolean) => void;
  setSheetDismissed: (v: boolean) => void;
  setTopBarMountedVisible: (v: boolean) => void;
  openNotifyModal: (source?: AppPromoPlacement | "other") => void;
  closeNotifyModal: () => void;
}

export const useAppPromoStore = create<AppPromoStoreState>((set) => ({
  topBarDismissed: isDismissedWithinTtl(APP_BAR_DISMISS_KEY),
  sheetDismissed: isDismissedWithinTtl(APP_SHEET_DISMISS_KEY),
  topBarMountedVisible: false,
  notifyModalOpen: false,
  notifySource: "home_section",
  setTopBarDismissed: (topBarDismissed) => set({ topBarDismissed }),
  setSheetDismissed: (sheetDismissed) => set({ sheetDismissed }),
  setTopBarMountedVisible: (topBarMountedVisible) => set({ topBarMountedVisible }),
  openNotifyModal: (source = "home_section") => {
    trackAppPromoEvent("ios_notify_open", { source });
    set({ notifyModalOpen: true, notifySource: source });
  },
  closeNotifyModal: () => set({ notifyModalOpen: false }),
}));

export function useAppPromo(pathname = "/") {
  const platform = detectAppPlatform();
  const topBarDismissed = useAppPromoStore((s) => s.topBarDismissed);
  const sheetDismissed = useAppPromoStore((s) => s.sheetDismissed);
  const topBarMountedVisible = useAppPromoStore((s) => s.topBarMountedVisible);
  const notifyModalOpen = useAppPromoStore((s) => s.notifyModalOpen);
  const notifySource = useAppPromoStore((s) => s.notifySource);
  const setTopBarDismissed = useAppPromoStore((s) => s.setTopBarDismissed);
  const setSheetDismissed = useAppPromoStore((s) => s.setSheetDismissed);
  const setTopBarMountedVisible = useAppPromoStore((s) => s.setTopBarMountedVisible);
  const openNotifyModal = useAppPromoStore((s) => s.openNotifyModal);
  const closeNotifyModal = useAppPromoStore((s) => s.closeNotifyModal);

  const showTopBar = !topBarDismissed && !isTopBarHiddenRoute(pathname);
  const canShowInstallSheet =
    platform === "android" &&
    !sheetDismissed &&
    !topBarMountedVisible &&
    !isSheetHiddenRoute(pathname);

  const dismissTopBar = useCallback(() => {
    writeDismissTimestamp(APP_BAR_DISMISS_KEY);
    setTopBarDismissed(true);
    setTopBarMountedVisible(false);
    trackAppPromoEvent("app_promo_dismiss", { placement: "topbar" });
  }, [setTopBarDismissed, setTopBarMountedVisible]);

  const dismissSheet = useCallback(() => {
    writeDismissTimestamp(APP_SHEET_DISMISS_KEY);
    setSheetDismissed(true);
    trackAppPromoEvent("app_promo_dismiss", { placement: "sticky_mobile" });
  }, [setSheetDismissed]);

  const trackView = useCallback((placement: AppPromoPlacement) => {
    if (viewedPlacements.has(placement)) return;
    viewedPlacements.add(placement);
    trackAppPromoEvent("app_promo_view", { placement });
  }, []);

  const trackClick = useCallback(
    (placement: AppPromoPlacement, targetPlatform: "android" | "ios" = "android") => {
      trackAppPromoEvent("app_promo_click", { placement, platform: targetPlatform });
    },
    []
  );

  const trackNotifySubmit = useCallback((source: string) => {
    trackAppPromoEvent("ios_notify_submit", { source });
  }, []);

  return {
    platform,
    isAndroid: platform === "android",
    isIos: platform === "ios",
    isDesktop: platform === "desktop",
    iosStatus: IOS_STATUS,
    topBarDismissed,
    sheetDismissed,
    topBarMountedVisible,
    showTopBar,
    canShowInstallSheet,
    notifyModalOpen,
    notifySource,
    setTopBarMountedVisible,
    dismissTopBar,
    dismissSheet,
    openNotifyModal,
    closeNotifyModal,
    trackView,
    trackClick,
    trackNotifySubmit,
  };
}
