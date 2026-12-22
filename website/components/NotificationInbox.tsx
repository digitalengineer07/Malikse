import React from "react";
import { useRouter } from "@/web/navigation";
import { MaterialIcons } from "@/web/icons";
import { useAuthStore } from "../src/store/authStore";
import { useLanguageStore } from "../src/store/languageStore";
import {
  formatNotificationTime,
  notificationInitials,
  notificationService,
  resolveNotificationRoute,
  type NotificationItem,
  type NotificationPage,
  type NotificationTargetKind,
} from "../src/services/notificationService";
import {
  markNotificationReadLocally,
  recordKnownNotifications,
  refreshNotificationCount,
  useNotificationStore,
} from "../src/store/notificationStore";
import {
  NOTIFICATION_HISTORY_DAYS,
  isNotificationCategoryAllowed,
  isWithinNotificationWindow,
  useNotificationPrefsStore,
} from "../src/utils/notificationPrefs";
import "./Notifications.css";

const POPOVER_MAX_ITEMS = 8;

const targetIcons: Record<NotificationTargetKind, string> = {
  inquiry: "chat-bubble-outline",
  deal: "handshake",
  property: "home-work",
  listings: "assignment",
  site_visit: "event-available",
  kyc: "verified-user",
  verifier_kyc: "fact-check",
};

type IconTone = "green" | "blue" | "amber" | "indigo" | "neutral";

function resolveRowVisual(item: NotificationItem): { icon: string; tone: IconTone } {
  const title = (item.title || "").toLowerCase();

  if (title.includes("code") || title.includes("otp") || title.includes("pin") || title.includes("key")) {
    return { icon: "vpn-key", tone: "amber" };
  }
  if (title.includes("completed") || title.includes("closed") || title.includes("sold")) {
    return { icon: item.target ? targetIcons[item.target.kind] : "check-circle-outline", tone: "blue" };
  }
  if (title.includes("confirmed") || title.includes("assigned") || title.includes("approved")) {
    return { icon: item.target ? targetIcons[item.target.kind] : "event-available", tone: "green" };
  }
  switch (item.target?.kind) {
    case "inquiry":
      return { icon: "chat-bubble-outline", tone: "indigo" };
    case "deal":
      return { icon: "handshake", tone: "blue" };
    case "property":
      return { icon: "home-work", tone: "green" };
    case "listings":
      return { icon: "assignment", tone: "amber" };
    case "site_visit":
      return { icon: "event-available", tone: "green" };
    default:
      return { icon: "notifications-none", tone: "amber" };
  }
}

interface NotificationInboxProps {
  unreadOnly: boolean;
  revision: number;
  markAllSignal?: number;
  onMarkingAllChange?: (busy: boolean) => void;
  compact?: boolean;
  onNavigate?: () => void;
  onRetry?: () => void;
  onLoaded?: () => void;
}

export default function NotificationInbox({
  unreadOnly,
  revision,
  markAllSignal = 0,
  onMarkingAllChange,
  compact = false,
  onNavigate,
  onRetry,
  onLoaded,
}: NotificationInboxProps) {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const language = useLanguageStore((state) => state.language);
  const lastReadEvent = useNotificationStore((state) => state.lastReadEvent);
  const prefs = useNotificationPrefsStore((state) => state.prefs);
  const tx = (en: string, hi: string) => (language === "hi" ? hi : en);

  const [page, setPage] = React.useState<NotificationPage | null>(null);
  const [loadingOlder, setLoadingOlder] = React.useState(false);
  const [openingId, setOpeningId] = React.useState<string | null>(null);
  const [error, setError] = React.useState("");
  const lastHandledMarkAll = React.useRef(markAllSignal);

  React.useEffect(() => {
    if (!user?.id) return;
    const controller = new AbortController();
    setError("");
    void notificationService
      .list({ unread: unreadOnly, signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        recordKnownNotifications(data.items);
        setPage(data);
        setError("");
        onLoaded?.();
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setError(tx("Couldn’t load notifications.", "सूचनाएं लोड नहीं हो सकीं।"));
          onLoaded?.();
        }
      });
    return () => controller.abort();
  }, [user?.id, unreadOnly, revision, language]);

  // Reflect read transitions initiated elsewhere (e.g. clicking a bottom-right toast).
  React.useEffect(() => {
    if (!lastReadEvent) return;
    setPage((current) => {
      if (!current) return current;
      if (!current.items.some((row) => row.id === lastReadEvent.id && !row.readAt)) {
        return current;
      }
      return {
        ...current,
        items: current.items.map((row) =>
          row.id === lastReadEvent.id ? { ...row, readAt: lastReadEvent.readAt } : row
        ),
      };
    });
  }, [lastReadEvent]);

  // Handle "Mark all as read" action triggered from popover header.
  React.useEffect(() => {
    if (markAllSignal === lastHandledMarkAll.current) return;
    lastHandledMarkAll.current = markAllSignal;
    if (!user?.id) return;

    let cancelled = false;
    const run = async () => {
      onMarkingAllChange?.(true);
      try {
        const unreadPage = await notificationService.list({ unread: true });
        const idsToMark = new Set<string>(
          unreadPage.items
            .filter(
              (row) =>
                (!compact || isWithinNotificationWindow(row.createdAt)) &&
                isNotificationCategoryAllowed(row, prefs)
            )
            .map((row) => row.id)
        );
        if (page) {
          for (const row of page.items) {
            if (
              !row.readAt &&
              (!compact || isWithinNotificationWindow(row.createdAt)) &&
              isNotificationCategoryAllowed(row, prefs)
            ) {
              idsToMark.add(row.id);
            }
          }
        }
        const ids = Array.from(idsToMark);
        if (ids.length === 0) {
          void refreshNotificationCount({ force: true, detectToasts: false });
          return;
        }
        const readAt = new Date().toISOString();
        const succeeded = new Set<string>();
        const applySucceeded = (chunkIds: string[]) => {
          if (cancelled || chunkIds.length === 0) return;
          for (const id of chunkIds) {
            succeeded.add(id);
            markNotificationReadLocally(id, user.id);
          }
          setPage((current) => {
            if (!current) return current;
            const chunkSet = new Set(chunkIds);
            return {
              ...current,
              items: current.items.map((row) =>
                chunkSet.has(row.id) && !row.readAt ? { ...row, readAt } : row
              ),
            };
          });
        };
        try {
          await notificationService.markAllRead(ids, { onChunkSuccess: applySucceeded });
        } finally {
          if (!cancelled && succeeded.size > 0) {
            void refreshNotificationCount({ force: true, detectToasts: false });
          }
        }
      } catch {
        if (!cancelled) {
          setError(tx("Couldn’t mark notifications as read.", "सूचनाएं पढ़ी हुई मार्क नहीं हो सकीं।"));
        }
      } finally {
        if (!cancelled) onMarkingAllChange?.(false);
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [markAllSignal, user?.id]);

  const loadOlder = async (before: string) => {
    if (loadingOlder) return;
    setLoadingOlder(true);
    setError("");
    try {
      const data = await notificationService.list({ unread: unreadOnly, before });
      recordKnownNotifications(data.items);
      setPage((current) => {
        if (!current || current.nextCursor !== before) return current;
        const existingIds = new Set(current.items.map((row) => row.id));
        const merged = [
          ...current.items,
          ...data.items.filter((row) => !existingIds.has(row.id)),
        ];
        return { items: merged, nextCursor: data.nextCursor };
      });
    } catch {
      setError(tx("Couldn’t load older notifications.", "पुरानी सूचनाएं लोड नहीं हो सकीं।"));
    } finally {
      setLoadingOlder(false);
    }
  };

  const handleOpen = async (item: NotificationItem) => {
    if (openingId) return;
    const isUnread = !item.readAt;
    const targetRoute = resolveNotificationRoute(item.target, user?.role);
    if (!isUnread && !targetRoute) return;

    setOpeningId(item.id);
    try {
      if (isUnread) {
        await notificationService.markRead(item.id);
        const readAt = new Date().toISOString();
        markNotificationReadLocally(item.id, user?.id);
        // Keep clicked item visible in read state right in place.
        setPage((current) => {
          if (!current) return current;
          return {
            ...current,
            items: current.items.map((row) =>
              row.id === item.id ? { ...row, readAt } : row
            ),
          };
        });
        void refreshNotificationCount({ force: true, detectToasts: false });
      }
      if (targetRoute) {
        onNavigate?.();
        router.push(targetRoute as any);
      }
    } catch {
      setError(
        tx(
          "Couldn’t open this notification. Click it to try again.",
          "यह सूचना खुल नहीं सकी। कृपया फिर से प्रयास करें।"
        )
      );
    } finally {
      setOpeningId(null);
    }
  };

  if (error && !page) {
    return (
      <div className="notif-state-box" role="alert">
        <span className="notif-state-icon" aria-hidden="true">
          <MaterialIcons name="error-outline" size={22} color="#14263E" />
        </span>
        <p className="notif-state-title">{error}</p>
        {onRetry && (
          <button type="button" className="notif-retry-btn" onClick={onRetry}>
            <MaterialIcons name="refresh" size={16} color="#14263E" />
            {tx("Retry", "फिर कोशिश करें")}
          </button>
        )}
      </div>
    );
  }

  if (!page) {
    return (
      <div className="notif-state-box" role="status" aria-live="polite">
        <span className="notif-spinner" aria-hidden="true" />
        <span>{tx("Loading notifications…", "सूचनाएं लोड हो रही हैं…")}</span>
      </div>
    );
  }

  const filteredItems = page.items.filter(
    (item) =>
      isWithinNotificationWindow(item.createdAt) &&
      isNotificationCategoryAllowed(item, prefs)
  );
  const visibleItems = compact
    ? filteredItems.slice(0, POPOVER_MAX_ITEMS)
    : filteredItems;

  if (visibleItems.length === 0 && (compact || !page.nextCursor)) {
    return (
      <div className="notif-state-box" role="status">
        <span className="notif-state-icon" aria-hidden="true">
          <MaterialIcons name="notifications-none" size={22} color="#14263E" />
        </span>
        <p className="notif-state-title">
          {unreadOnly
            ? tx("You’re all caught up.", "सभी सूचनाएं पढ़ ली गई हैं।")
            : tx(
                `No notifications in the last ${NOTIFICATION_HISTORY_DAYS} days.`,
                `पिछले ${NOTIFICATION_HISTORY_DAYS} दिनों में कोई सूचना नहीं है।`
              )}
        </p>
        {!compact && (
          <span>
            {unreadOnly
              ? tx(
                  "Switch to All to review earlier updates.",
                  "पुरानी सूचनाएं देखने के लिए 'सभी' चुनें।"
                )
              : tx(
                  "Updates about chats, site visits, deals, and listings appear here.",
                  "चैट, साइट विज़िट, डील और लिस्टिंग के अपडेट यहां दिखेंगे।"
                )}
          </span>
        )}
      </div>
    );
  }

  return (
    <>
      {error && (
        <div className="notif-state-box" role="alert" style={{ padding: "12px 16px" }}>
          <span>{error}</span>
          {onRetry && (
            <button type="button" className="notif-retry-btn" onClick={onRetry}>
              {tx("Refresh", "रीफ्रेश")}
            </button>
          )}
        </div>
      )}
      <div className="notif-list" role="list">
        {visibleItems.map((item) => {
          const isUnread = !item.readAt;
          const initials = notificationInitials(item.senderName);
          const timestamp = formatNotificationTime(item.createdAt, language);
          const targetRoute = resolveNotificationRoute(item.target, user?.role);
          const { icon, tone } = resolveRowVisual(item);
          return (
            <button
              key={item.id}
              type="button"
              role="listitem"
              className={`notif-row${isUnread ? " is-unread" : " is-read"}`}
              disabled={openingId === item.id || (!isUnread && !targetRoute)}
              onClick={() => void handleOpen(item)}
              aria-label={[
                item.title,
                item.body,
                timestamp,
                isUnread ? tx("Unread", "अनपढ़ी") : tx("Read", "पढ़ी गई"),
              ]
                .filter(Boolean)
                .join(", ")}
            >
              <span className={`notif-row-icon is-tone-${tone}`} aria-hidden="true">
                {initials ? (
                  initials
                ) : (
                  <MaterialIcons name={icon as any} size={19} color="currentColor" />
                )}
              </span>
              <span className="notif-row-content">
                <span className="notif-row-title">{item.title}</span>
                <span className="notif-row-body">{item.body}</span>
                {timestamp && <span className="notif-row-time">{timestamp}</span>}
              </span>
              {isUnread && <span className="notif-unread-dot" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      {!compact && page.nextCursor && (
        <div className="notif-load-more-wrap">
          <button
            type="button"
            className="notif-load-more-btn"
            disabled={loadingOlder}
            onClick={() => void loadOlder(page.nextCursor!)}
          >
            {loadingOlder ? (
              <>
                <span className="notif-spinner" style={{ width: 14, height: 14 }} aria-hidden="true" />
                {tx("Loading…", "लोड हो रहा है…")}
              </>
            ) : (
              tx("Load older notifications", "पुरानी सूचनाएं देखें")
            )}
          </button>
        </div>
      )}
    </>
  );
}
