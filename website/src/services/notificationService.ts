import api from "./authService";
import type { UserRole } from "../types/auth.types";

export type NotificationTargetKind =
  | "inquiry"
  | "deal"
  | "property"
  | "listings"
  | "site_visit"
  | "kyc"
  | "verifier_kyc";

export interface NotificationTarget {
  kind: NotificationTargetKind;
  id: string;
  listingAnnouncement?: boolean;
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  senderName?: string;
  createdAt: string;
  readAt?: string | null;
  target: NotificationTarget | null;
}

export interface NotificationPage {
  items: NotificationItem[];
  nextCursor: string | null;
}

export const notificationService = {
  async list(options?: { unread?: boolean; before?: string; signal?: AbortSignal }): Promise<NotificationPage> {
    const params: Record<string, string> = {};
    if (options?.unread) params.unread = "true";
    if (options?.before) params.before = options.before;
    const { data } = await api.get<NotificationPage>("/push/notifications", {
      params,
      signal: options?.signal,
    });
    return {
      items: Array.isArray(data?.items) ? data.items : [],
      nextCursor: typeof data?.nextCursor === "string" ? data.nextCursor : null,
    };
  },

  async unreadCount(signal?: AbortSignal): Promise<number> {
    const { data } = await api.get<{ unread?: number }>("/push/notifications/unread", { signal });
    return typeof data?.unread === "number" && Number.isFinite(data.unread) ? Math.max(0, data.unread) : 0;
  },

  async markRead(id: string): Promise<void> {
    await api.patch(`/push/notifications/${encodeURIComponent(id)}/read`);
  },

  async markAllRead(
    ids?: string[],
    options?: { onChunkSuccess?: (chunkIds: string[], modifiedCount: number) => void }
  ): Promise<number> {
    if (!ids) {
      const { data } = await api.patch<{ modifiedCount?: number }>(
        "/push/notifications/read-all",
        {}
      );
      return typeof data?.modifiedCount === "number" ? data.modifiedCount : 0;
    }
    if (ids.length === 0) return 0;
    const chunkSize = 200;
    let totalModified = 0;
    for (let i = 0; i < ids.length; i += chunkSize) {
      const chunk = ids.slice(i, i + chunkSize);
      const { data } = await api.patch<{ modifiedCount?: number }>(
        "/push/notifications/read-all",
        { ids: chunk }
      );
      const modified = typeof data?.modifiedCount === "number" ? data.modifiedCount : 0;
      totalModified += modified;
      options?.onChunkSuccess?.(chunk, modified);
    }
    return totalModified;
  },

  async getPreferences(signal?: AbortSignal): Promise<{
    visits: boolean;
    messages: boolean;
    deals: boolean;
    kyc: boolean;
    push: boolean;
  }> {
    const { data } = await api.get<{
      visits?: boolean;
      messages?: boolean;
      deals?: boolean;
      kyc?: boolean;
      push?: boolean;
    }>("/push/preferences", { signal });
    return {
      visits: typeof data?.visits === "boolean" ? data.visits : true,
      messages: typeof data?.messages === "boolean" ? data.messages : true,
      deals: typeof data?.deals === "boolean" ? data.deals : true,
      kyc: typeof data?.kyc === "boolean" ? data.kyc : true,
      push: typeof data?.push === "boolean" ? data.push : true,
    };
  },

  async updatePreferences(
    patch: Partial<{
      visits: boolean;
      messages: boolean;
      deals: boolean;
      kyc: boolean;
      push: boolean;
    }>
  ): Promise<{
    visits: boolean;
    messages: boolean;
    deals: boolean;
    kyc: boolean;
    push: boolean;
  }> {
    const { data } = await api.patch<{
      visits?: boolean;
      messages?: boolean;
      deals?: boolean;
      kyc?: boolean;
      push?: boolean;
    }>("/push/preferences", patch);
    return {
      visits: typeof data?.visits === "boolean" ? data.visits : true,
      messages: typeof data?.messages === "boolean" ? data.messages : true,
      deals: typeof data?.deals === "boolean" ? data.deals : true,
      kyc: typeof data?.kyc === "boolean" ? data.kyc : true,
      push: typeof data?.push === "boolean" ? data.push : true,
    };
  },
};

export function resolveNotificationRoute(
  target: NotificationTarget | null | undefined,
  role?: UserRole | null
): string | null {
  if (!target?.id) return null;
  const encodedId = encodeURIComponent(target.id);
  switch (target.kind) {
    case "inquiry":
      return `/messages?inquiryId=${encodedId}`;
    case "deal":
      return `/deal/${encodedId}`;
    case "property":
      if (!target.listingAnnouncement && (role === "admin" || role === "advisor" || role === "verifier")) {
        return `/verification/${encodedId}`;
      }
      return `/property/${encodedId}`;
    case "site_visit":
      return `/visits/${encodedId}`;
    case "listings":
      if (role === "admin" || role === "advisor" || role === "verifier") {
        return `/verification/${encodedId}`;
      }
      return "/my-properties";
    case "kyc":
      return "/kyc";
    case "verifier_kyc":
      if (role === "admin" || role === "verifier") {
        return "/verifier/kyc";
      }
      return "/kyc";
    default:
      return null;
  }
}

export function notificationInitials(name?: string): string {
  if (!name) return "";
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0] || "")
    .join("")
    .toLocaleUpperCase();
}

function createRelativeFormatter(locale: string) {
  try {
    return typeof Intl !== "undefined" && typeof Intl.RelativeTimeFormat === "function"
      ? new Intl.RelativeTimeFormat(locale, { numeric: "auto" })
      : undefined;
  } catch {
    return undefined;
  }
}

const relativeFormatters = {
  en: createRelativeFormatter("en-IN"),
  hi: createRelativeFormatter("hi-IN"),
} as const;

export function formatNotificationTime(
  value: string,
  language: "en" | "hi",
  nowMs: number = Date.now()
): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const elapsedMinutes = Math.floor((nowMs - date.getTime()) / 60_000);
  const formatter = relativeFormatters[language];

  if (elapsedMinutes >= 0 && elapsedMinutes < 1) {
    return language === "hi" ? "अभी" : "Just now";
  }
  if (elapsedMinutes >= 1 && elapsedMinutes < 60) {
    if (formatter) return formatter.format(-elapsedMinutes, "minute");
    return language === "hi" ? `${elapsedMinutes} मिनट पहले` : `${elapsedMinutes}m ago`;
  }
  if (elapsedMinutes >= 60 && elapsedMinutes < 1440) {
    const hours = Math.floor(elapsedMinutes / 60);
    if (formatter) return formatter.format(-hours, "hour");
    return language === "hi" ? `${hours} घंटे पहले` : `${hours}h ago`;
  }

  const currentYear = new Date(nowMs).getFullYear();
  return date.toLocaleString(language === "hi" ? "hi-IN" : "en-IN", {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() !== currentYear && { year: "numeric" }),
    hour: "numeric",
    minute: "2-digit",
  });
}
