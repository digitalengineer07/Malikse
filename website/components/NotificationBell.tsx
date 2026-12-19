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

  const [tab, setTab] = React.useState<"all" | "unread">("all");
  const [revision, setRevision] = React.useState(0);
  const [markAllSignal, setMarkAllSignal] = React.useState(0);
  const [markingAll, setMarkingAll] = React.useState(false);
  const [refreshing, setRefreshing] = React.useState(false);
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const popoverId = React.useId();

  const isNotificationsPage =
    (pathname || "/").replace(/\/+$/, "") === "/notifications";
  const isAuthenticated = authState === "AUTHENTICATED" && Boolean(userId);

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
    setRefreshing(true);
    void refreshNotificationCount({ force: true, detectToasts: false });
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
            void refreshNotificationCount({ force: true, detectToasts: false });
            setRevision((value) => value + 1);
          }
          onOpenChange(next);
        }}
      >
        <MaterialIcons
          name={
            unread > 0 && !open && !isNotificationsPage
              ? "notifications-active"
              : "notifications-none"
          }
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
          <div className="notif-popover-top">
            <div className="notif-popover-head">
              <div className="notif-popover-title-wrap">
                <h2 className="notif-popover-title">{tx("Notifications", "सूचनाएं")}</h2>
              </div>
              <button
                type="button"
                className={`notif-refresh-btn${refreshing ? " is-spinning" : ""}`}
                aria-label={tx("Refresh notifications", "सूचनाएं रीफ्रेश करें")}
                onClick={handleRefresh}
              >
                <MaterialIcons name="refresh" size={18} color="#14263E" />
              </button>
            </div>

            <div className="notif-popover-toolbar">
              <div className="notif-segmented" role="tablist" aria-label={tx("Filter notifications", "सूचनाएं फ़िल्टर करें")}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === "all"}
                  className={`notif-seg-btn${tab === "all" ? " is-active" : ""}`}
                  onClick={() => setTab("all")}
                >
                  {tx("All", "सभी")}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === "unread"}
                  className={`notif-seg-btn${tab === "unread" ? " is-active" : ""}`}
                  onClick={() => setTab("unread")}
                >
                  {tx("Unread", "अनपढ़ी")}
                </button>
              </div>

              <button
                type="button"
                className="notif-mark-all-btn"
                disabled={unread === 0 || markingAll}
                onClick={() => setMarkAllSignal((value) => value + 1)}
              >
                {markingAll
                  ? tx("Marking…", "अपडेट हो रहा है…")
                  : tx("Mark all as read", "सभी पढ़ी मार्क करें")}
              </button>
            </div>
          </div>

          <div className="notif-popover-scroll">
            <NotificationInbox
              key={`${userId}-${tab}`}
              unreadOnly={tab === "unread"}
              revision={revision}
              markAllSignal={markAllSignal}
              onMarkingAllChange={setMarkingAll}
              compact
              onRetry={handleRefresh}
              onLoaded={() => setRefreshing(false)}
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
