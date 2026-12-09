/**
 * MalikSe — Mobile App Promotion Configuration
 * Single source of truth for store URLs, UTM tracking, iOS availability flag,
 * dismissal TTLs, and route visibility exclusions.
 */

export const ANDROID_PACKAGE_NAME = "com.devoxa.malikse";

export const PLAY_STORE_URL = `https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE_NAME}&pcampaignid=web_share`;

/** Flip to "live" and set IOS_APP_STORE_URL when the iOS app is published. */
export const IOS_STATUS: "coming_soon" | "live" = "coming_soon" as "coming_soon" | "live";

export const IOS_APP_STORE_URL: string = "";

export type AppPromoPlacement =
  | "topbar"
  | "home_section"
  | "footer"
  | "sticky_mobile"
  | "modal"
  | "qr"
  | "nav_menu";

export const APP_BAR_DISMISS_KEY = "malikse_app_bar_dismissed_at";
export const APP_SHEET_DISMISS_KEY = "malikse_app_sheet_dismissed_at";
export const APP_PROMO_DISMISS_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function getPlayStoreUrl(placement: AppPromoPlacement): string {
  return `${PLAY_STORE_URL}&utm_source=website&utm_medium=${encodeURIComponent(
    placement
  )}&utm_campaign=app_promo`;
}

export function getAppStoreUrl(placement: AppPromoPlacement): string {
  if (!IOS_APP_STORE_URL) return "";
  const sep = IOS_APP_STORE_URL.includes("?") ? "&" : "?";
  return `${IOS_APP_STORE_URL}${sep}utm_source=website&utm_medium=${encodeURIComponent(
    placement
  )}&utm_campaign=app_promo`;
}

export function isTopBarHiddenRoute(pathname: string): boolean {
  const path = (pathname || "/").toLowerCase();
  if (path === "/admin" || path.startsWith("/admin/")) return true;
  if (path === "/login" || path.startsWith("/login/")) return true;
  if (path === "/register" || path.startsWith("/register/")) return true;
  return false;
}

export function isSheetHiddenRoute(pathname: string): boolean {
  if (isTopBarHiddenRoute(pathname)) return true;
  const path = (pathname || "/").toLowerCase();
  if (path === "/deal" || path.startsWith("/deal/")) return true;
  if (path === "/post" || path.startsWith("/post/")) return true;
  if (path === "/listing" || path.startsWith("/listing/")) return true;
  return false;
}
