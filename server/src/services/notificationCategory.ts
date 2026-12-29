import type { INotificationPreferences } from "../models/User.model";

export type AlertCategory = Exclude<keyof INotificationPreferences, "push">;

export function classifyAlertCategory(
  kind?: string | null,
  title?: string | null
): AlertCategory {
  const normalizedTitle = (title || "").toLowerCase();
  if (
    kind === "site_visit" ||
    normalizedTitle.includes("visit") ||
    normalizedTitle.includes("advisor assigned")
  ) {
    return "visits";
  }
  if (
    kind === "inquiry" ||
    normalizedTitle.includes("message") ||
    normalizedTitle.includes("chat")
  ) {
    return "messages";
  }
  if (
    kind === "deal" ||
    normalizedTitle.includes("offer") ||
    normalizedTitle.includes("deal") ||
    normalizedTitle.includes("sold")
  ) {
    return "deals";
  }
  return "kyc";
}

export function isAlertCategoryEnabled(
  prefs: Partial<INotificationPreferences> | undefined | null,
  kind?: string | null,
  title?: string | null,
  options?: { listingAnnouncement?: boolean }
): boolean {
  if (options?.listingAnnouncement) return true;
  if (!prefs) return true;
  const category = classifyAlertCategory(kind, title);
  return prefs[category] !== false;
}

export function isDeviceAlertAllowedByPrefs(
  prefs: Partial<INotificationPreferences> | undefined | null,
  kind?: string | null,
  title?: string | null,
  options?: { listingAnnouncement?: boolean }
): boolean {
  if (!prefs) return true;
  if (prefs.push === false) return false;
  return isAlertCategoryEnabled(prefs, kind, title, options);
}
