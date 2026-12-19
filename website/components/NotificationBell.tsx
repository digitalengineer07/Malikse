import React from "react";
import { usePathname, useRouter } from "@/web/navigation";
import { MaterialIcons } from "@/web/icons";
import { useAuthStore } from "../src/store/authStore";
import { useLanguageStore } from "../src/store/languageStore";
import { refreshNotificationCount, useNotificationStore } from "../src/store/notificationStore";
import NotificationInbox from "./NotificationInbox";
import "./Notifications.css";

interface NotificationBellProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const POLL_INTERVAL_MS = 30_000;

export default function NotificationBell({ open, onOpenChange }: NotificationBellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const language = useLanguageStore((state) => state.language);
  const authState = useAuthStore((state) => state.authState);
  const userId = useAuthStore((state) => state.user?.id);
  const unread = useNotificationStore((state) =>
    state.userId === userId ? state.unread : 0
  );
  const tx = (en: string, hi: string) => (language === "hi" ? hi : en);

  const [showAll, setShowAll] = React.useState(false);
  const [revision, setRevision] = React.useState(0);
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const popoverId = React.useId();

  const isNotificationsPage =
    (pathname || "/").replace(/\/+$/, "") === "/notifications";
  const isAuthenticated = authState === "AUTHENTICATED" && Boolean(userId);

  // Fetch unread count on mount, route changes, tab focus, and gently every 30s while visible.
  React.useEffect(() => {
    if (!isAuthenticated) return;
    void refreshNotificationCount();

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        void refreshNotificationCount();
      }
    };
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void refreshNotificationCount({ force: true });
      }
    }, POLL_INTERVAL_MS);

    window.addEventListener("focus", onVisibilityOrFocus);
    document.addEventListener("visibilitychange", onVisibilityOrFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onVisibilityOrFocus);
      document.removeEventListener("visibilitychange", onVisibilityOrFocus);
    };
  }, [isAuthenticated, userId]);

  // Refresh badge count softly when navigating between screens.
  React.useEffect(() => {
    if (isAuthenticated) void refreshNotificationCount();
  }, [pathname, isAuthenticated]);

  // Close popover on outside click or Escape key.
  React.useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !wrapRef.current?.contains(event.target)) {
        onOpenChange(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      onOpenChange(false);
      if (wrapRef.current?.contains(document.activeElement)) {
        wrapRef.current.querySelector<HTMLButtonElement>(".notif-bell-btn")?.focus();
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onOpenChange]);

  if (!isAuthenticated) return null;

  const badgeLabel = unread > 99 ? "99+" : String(unread);
  const handleRefresh = () => {
    void refreshNotificationCount({ force: true });
    setRevision((value) => value + 1);
  };

  return (
    <div ref={wrapRef} className="notif-bell-wrap">
      <button
        type="button"
        className={`notif-bell-btn${open || isNotificationsPage ? " is-active" : ""}`}
        aria-label={
          unread > 0
            ? tx(`Notifications, ${unread} unread`, `सूचनाएं, ${unread} अनपढ़ी`)
            : tx("Notifications", "सूचनाएं")
        }
        aria-controls={open ? popoverId : undefined}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          const next = !open;
          if (next) {
            void refreshNotificationCount({ force: true });
            setRevision((value) => value + 1);
          }
          onOpenChange(next);
        }}
      >
        <MaterialIcons
          name={unread > 0 && !open && !isNotificationsPage ? "notifications-active" : "notifications-none"}
          size={21}
          color="currentColor"
        />
        {unread > 0 && (
          <span className="notif-bell-badge" aria-hidden="true">
            {badgeLabel}
          </span>
        )}
      </button>

      {open && (
        <div
          id={popoverId}
          className="notif-popover"
          role="dialog"
          aria-label={tx("Notifications", "सूचनाएं")}
        >
          <div className="notif-popover-head">
            <div className="notif-popover-title-wrap">
              <h2 className="notif-popover-title">{tx("Notifications", "सूचनाएं")}</h2>
              {unread > 0 && (
                <span className="notif-count-pill" aria-label={tx(`${unread} unread`, `${unread} अनपढ़ी`)}>
                  {badgeLabel}
                </span>
              )}
            </div>
            <div className="notif-popover-actions">
              <button
                type="button"
                className={`notif-filter-pill${showAll ? " is-solid" : ""}`}
                onClick={() => setShowAll((current) => !current)}
              >
                {showAll ? tx("Unread", "अनपढ़ी") : tx("View all", "सभी देखें")}
              </button>
              <button
                type="button"
                className="notif-icon-btn"
                aria-label={tx("Refresh notifications", "सूचनाएं रीफ्रेश करें")}
                onClick={handleRefresh}
              >
                <MaterialIcons name="refresh" size={17} color="#FCC61C" />
              </button>
            </div>
          </div>

          <div className="notif-popover-scroll">
            <NotificationInbox
              key={`${userId}-${showAll ? "all" : "unread"}`}
              unreadOnly={!showAll}
              revision={revision}
              compact
              onRetry={handleRefresh}
              onNavigate={() => onOpenChange(false)}
            />
          </div>

          <div className="notif-popover-footer">
            <button
              type="button"
              onClick={() => {
                onOpenChange(false);
                router.push("/notifications" as any);
              }}
            >
              {tx("View all notifications", "सभी सूचनाएं देखें")}
              <MaterialIcons name="arrow-forward" size={15} color="#14263E" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
