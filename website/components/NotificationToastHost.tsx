import React from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { MaterialIcons } from "@/web/icons";
import { useAuthStore } from "../src/store/authStore";
import { useLanguageStore } from "../src/store/languageStore";
import {
  notificationService,
  resolveNotificationRoute,
  type NotificationItem,
  type NotificationTargetKind,
} from "../src/services/notificationService";
import {
  dismissNotificationToast,
  markNotificationReadLocally,
  refreshNotificationCount,
  useNotificationStore,
} from "../src/store/notificationStore";
import { useNotificationPrefsStore } from "../src/utils/notificationPrefs";
import "./Notifications.css";

const TOAST_POLL_INTERVAL_MS = 15_000;
const TOAST_AUTO_DISMISS_MS = 6_500;

const targetIcons: Record<NotificationTargetKind, string> = {
  inquiry: "chat-bubble-outline",
  deal: "handshake",
  property: "home-work",
  listings: "assignment",
  site_visit: "event-available",
  kyc: "verified-user",
  verifier_kyc: "fact-check",
};

function NotificationToastCard({
  item,
  onDismiss,
  onOpen,
}: {
  item: NotificationItem;
  onDismiss: (id: string) => void;
  onOpen: (item: NotificationItem) => void;
}) {
  const language = useLanguageStore((state) => state.language);
  const [paused, setPaused] = React.useState(false);

  React.useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(() => onDismiss(item.id), TOAST_AUTO_DISMISS_MS);
    return () => window.clearTimeout(timer);
  }, [item.id, paused, onDismiss]);

  const iconName = item.target ? targetIcons[item.target.kind] : "notifications-active";

  return (
    <div
      className="notif-toast-card"
      role="status"
      aria-live="polite"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <button
        type="button"
        className="notif-toast-main"
        onClick={() => onOpen(item)}
      >
        <span className="notif-toast-icon" aria-hidden="true">
          <MaterialIcons name={iconName as any} size={19} color="#FCC61C" />
        </span>
        <span className="notif-toast-content">
          <span className="notif-toast-kicker">
            {language === "hi" ? "नई सूचना" : "New notification"}
          </span>
          <span className="notif-toast-title">{item.title}</span>
          <span className="notif-toast-body">{item.body}</span>
        </span>
      </button>
      <button
        type="button"
        className="notif-toast-close"
        aria-label={language === "hi" ? "सूचना बंद करें" : "Dismiss notification"}
        onClick={(event) => {
          event.stopPropagation();
          onDismiss(item.id);
        }}
      >
        <MaterialIcons name="close" size={16} color="currentColor" />
      </button>
    </div>
  );
}

export default function NotificationToastHost() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const authState = useAuthStore((state) => state.authState);
  const user = useAuthStore((state) => state.user);
  const toasts = useNotificationStore((state) => state.toasts);
  const prefsSyncRevision = useNotificationPrefsStore((state) => state.syncRevision);
  const isAuthenticated = authState === "AUTHENTICATED" && Boolean(user?.id);

  // Single global poller for unread count + new incoming toast alerts + synced alert preferences.
  React.useEffect(() => {
    if (!isAuthenticated || !user?.id) {
      useNotificationPrefsStore.getState().resetForLogout();
      return;
    }
    void useNotificationPrefsStore.getState().hydrateFromServer(user.id);
    void refreshNotificationCount({ force: true, detectToasts: true });

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        void useNotificationPrefsStore.getState().hydrateFromServer(user.id, { force: true });
        void refreshNotificationCount({ detectToasts: true });
      }
    };
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void refreshNotificationCount({ force: true, detectToasts: true });
      }
    }, TOAST_POLL_INTERVAL_MS);

    window.addEventListener("focus", onVisibilityOrFocus);
    document.addEventListener("visibilitychange", onVisibilityOrFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onVisibilityOrFocus);
      document.removeEventListener("visibilitychange", onVisibilityOrFocus);
    };
  }, [isAuthenticated, user?.id]);

  // Softly refresh badge count when navigating across routes.
  React.useEffect(() => {
    if (isAuthenticated) {
      void refreshNotificationCount({ detectToasts: true });
    }
  }, [pathname, isAuthenticated]);

  // Refresh the bell badge count immediately after alert preferences are saved to MongoDB.
  React.useEffect(() => {
    if (isAuthenticated && prefsSyncRevision > 0) {
      void refreshNotificationCount({ force: true, detectToasts: false });
    }
  }, [isAuthenticated, prefsSyncRevision]);

  // Hide the bottom-right jump arrow while a notification toast is visible.
  React.useEffect(() => {
    const active = isAuthenticated && toasts.length > 0;
    document.body.classList.toggle("malikse-notif-toast-open", active);
    return () => {
      document.body.classList.remove("malikse-notif-toast-open");
    };
  }, [isAuthenticated, toasts.length]);

  const handleOpen = React.useCallback(
    async (item: NotificationItem) => {
      const targetRoute = resolveNotificationRoute(item.target, user?.role);
      markNotificationReadLocally(item.id, user?.id);
      try {
        await notificationService.markRead(item.id);
        void refreshNotificationCount({ force: true, detectToasts: false });
      } catch {
        void refreshNotificationCount({ force: true, detectToasts: false });
      }
      navigate(targetRoute || "/notifications");
    },
    [navigate, user?.id, user?.role]
  );

  if (!isAuthenticated || toasts.length === 0 || typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div className="notif-toast-stack" aria-label="Incoming notifications">
      {toasts.map((item) => (
        <NotificationToastCard
          key={item.id}
          item={item}
          onDismiss={dismissNotificationToast}
          onOpen={(row) => void handleOpen(row)}
        />
      ))}
    </div>,
    document.body
  );
}
