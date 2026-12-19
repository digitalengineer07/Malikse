import React from "react";
import { useRouter } from "@/web/navigation";
import { MaterialIcons } from "@/web/icons";
import AppHeader from "../components/AppHeader";
import WebFooter from "../components/WebFooter";
import NotificationInbox from "../components/NotificationInbox";
import { useAuthStore } from "../src/store/authStore";
import { useLanguageStore } from "../src/store/languageStore";
import {
  refreshNotificationCount,
  useNotificationStore,
} from "../src/store/notificationStore";
import "../components/Notifications.css";

export default function NotificationsPage() {
  const router = useRouter();
  const { authState, user } = useAuthStore();
  const language = useLanguageStore((state) => state.language);
  const unread = useNotificationStore((state) =>
    state.userId === user?.id ? state.unread : 0
  );
  const tx = (en: string, hi: string) => (language === "hi" ? hi : en);

  const [showAll, setShowAll] = React.useState(false);
  const [revision, setRevision] = React.useState(0);

  const isAuthenticated = authState === "AUTHENTICATED" && Boolean(user?.id);
  const badgeLabel = unread > 99 ? "99+" : String(unread);

  React.useEffect(() => {
    if (isAuthenticated) {
      void refreshNotificationCount({ force: true });
    }
  }, [isAuthenticated, user?.id]);

  const handleRefresh = () => {
    void refreshNotificationCount({ force: true });
    setRevision((value) => value + 1);
  };

  return (
    <div className="notif-page-shell">
      <AppHeader showBack fallbackRoute="/home" />

      <section className="notif-page-hero" aria-labelledby="notifications-page-heading">
        <div className="notif-page-hero-inner">
          <div>
            <p className="notif-page-kicker">
              {tx("Activity & alerts", "गतिविधि एवं अलर्ट")}
            </p>
            <div className="notif-page-heading-row">
              <h1 id="notifications-page-heading" className="notif-page-title">
                {tx("Notifications", "सूचनाएं")}
              </h1>
              {isAuthenticated && unread > 0 && (
                <span
                  className="notif-count-pill"
                  aria-label={tx(`${unread} unread`, `${unread} अनपढ़ी`)}
                >
                  {badgeLabel}
                </span>
              )}
            </div>
            <p className="notif-page-sub">
              {tx(
                "Messages, site visits, deals, and verification updates for your account.",
                "आपके खाते के संदेश, साइट विज़िट, डील और सत्यापन अपडेट।"
              )}
            </p>
          </div>

          {isAuthenticated && (
            <div className="notif-page-controls">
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
                <MaterialIcons name="refresh" size={19} color="#FCC61C" />
              </button>
            </div>
          )}
        </div>
      </section>

      <main className="notif-page-main">
        <div className="notif-page-card">
          {isAuthenticated ? (
            <NotificationInbox
              key={`${user!.id}-${showAll ? "all" : "unread"}`}
              unreadOnly={!showAll}
              revision={revision}
              onRetry={handleRefresh}
            />
          ) : (
            <div className="notif-state-box">
              <span className="notif-state-icon" aria-hidden="true">
                <MaterialIcons name="lock-outline" size={22} color="#14263E" />
              </span>
              <p className="notif-state-title">
                {tx("Sign in to view notifications.", "सूचनाएं देखने के लिए साइन इन करें।")}
              </p>
              <button
                type="button"
                className="notif-retry-btn"
                onClick={() =>
                  router.push({ pathname: "/login", params: { returnTo: "/notifications" } } as any)
                }
              >
                {tx("Sign In", "लॉग इन")}
              </button>
            </div>
          )}
        </div>
      </main>

      <WebFooter />
    </div>
  );
}
