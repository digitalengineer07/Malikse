import React from "react";
import { useRouter } from "@/web/navigation";
import { MaterialIcons } from "@/web/icons";
import AppHeader from "../components/AppHeader";
import WebFooter from "../components/WebFooter";
import {
  formatNotificationTime,
  notificationInitials,
  notificationService,
  resolveNotificationRoute,
  type NotificationItem,
  type NotificationPage,
} from "../src/services/notificationService";
import { useAuthStore } from "../src/store/authStore";
import { useLanguageStore } from "../src/store/languageStore";
import {
  markNotificationReadLocally,
  recordKnownNotifications,
  refreshNotificationCount,
  useNotificationStore,
} from "../src/store/notificationStore";
import {
  NOTIFICATION_HISTORY_DAYS,
  classifyNotificationCategory,
  isNotificationCategoryAllowed,
  isWithinNotificationWindow,
  useNotificationPrefsStore,
  type AlertPrefs,
  type NotificationCategory,
} from "../src/utils/notificationPrefs";
import "./NotificationsPage.css";

type FilterCategory = "all" | NotificationCategory;

function resolveVisual(
  item: NotificationItem,
  category: NotificationCategory
): { icon: string; toneClass: string } {
  const title = (item.title || "").toLowerCase();
  if (title.includes("code") || title.includes("otp") || title.includes("pin") || title.includes("key")) {
    return { icon: "vpn-key", toneClass: "c-code" };
  }
  if (title.includes("completed") || title.includes("closed") || title.includes("sold")) {
    return { icon: category === "visits" ? "event-available" : "handshake", toneClass: "c-done" };
  }
  if (category === "visits") return { icon: "event-available", toneClass: "c-visit" };
  if (category === "messages") return { icon: "chat-bubble-outline", toneClass: "c-msg" };
  if (category === "deals") return { icon: "handshake", toneClass: "c-deal" };
  if (item.target?.kind === "property") return { icon: "home-work", toneClass: "c-kyc" };
  if (item.target?.kind === "listings") return { icon: "assignment", toneClass: "c-kyc" };
  return { icon: "verified-user", toneClass: "c-kyc" };
}

function actionLabel(
  item: NotificationItem,
  category: NotificationCategory,
  tx: (en: string, hi: string) => string
): string {
  const title = (item.title || "").toLowerCase();
  if (category === "visits") {
    if (title.includes("confirmed") || title.includes("assigned") || title.includes("pass")) {
      return tx("Open visit pass", "विज़िट पास खोलें");
    }
    return tx("View visit", "विज़िट देखें");
  }
  if (category === "messages") return tx("Open chat", "चैट खोलें");
  if (category === "deals") return tx("View offer", "ऑफ़र देखें");
  if (item.target?.kind === "listings") return tx("Open listing", "लिस्टिंग देखें");
  if (item.target?.kind === "property") return tx("View property", "प्रॉपर्टी देखें");
  return tx("View profile", "प्रोफ़ाइल देखें");
}

function formatDayGroup(value: string, language: "en" | "hi"): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return language === "hi" ? "हालिया" : "Recent";
  const now = new Date();
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  if (sameDay(date, now)) {
    return language === "hi" ? "आज" : "Today";
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(date, yesterday)) {
    return language === "hi" ? "कल" : "Yesterday";
  }
  return date.toLocaleDateString(language === "hi" ? "hi-IN" : "en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

const CATEGORY_ORDER: NotificationCategory[] = ["visits", "messages", "deals", "kyc"];
const MINI_BG: Record<NotificationCategory, string> = {
  visits: "#e4f5ec",
  messages: "#e8f6f7",
  deals: "#fde9e6",
  kyc: "#f1e9fb",
};

export default function NotificationsPage() {
  const router = useRouter();
  const { authState, user } = useAuthStore();
  const language = useLanguageStore((state) => state.language);
  const lastReadEvent = useNotificationStore((state) => state.lastReadEvent);
  const prefs = useNotificationPrefsStore((state) => state.prefs);
  const togglePref = useNotificationPrefsStore((state) => state.togglePref);
  const prefsSyncing = useNotificationPrefsStore((state) => state.syncing);
  const prefsSyncError = useNotificationPrefsStore((state) => state.syncError);
  const hydratePrefs = useNotificationPrefsStore((state) => state.hydrateFromServer);

  React.useEffect(() => {
    if (user?.id) {
      void hydratePrefs(user.id);
    }
  }, [user?.id, hydratePrefs]);
  const tx = (en: string, hi: string) => (language === "hi" ? hi : en);

  const [category, setCategory] = React.useState<FilterCategory>("all");
  const [tab, setTab] = React.useState<"all" | "unread">("all");
  const [expandedId, setExpandedId] = React.useState<string | null>(null);
  const [page, setPage] = React.useState<NotificationPage | null>(null);
  const [loadingOlder, setLoadingOlder] = React.useState(false);
  const [refreshing, setRefreshing] = React.useState(false);
  const [markingAll, setMarkingAll] = React.useState(false);
  const [revision, setRevision] = React.useState(0);
  const [error, setError] = React.useState("");
  const [statusNote, setStatusNote] = React.useState("");

  const isAuthenticated = authState === "AUTHENTICATED" && Boolean(user?.id);

  const categoryLabels: Record<NotificationCategory, string> = {
    visits: tx("Site visits", "साइट विज़िट"),
    messages: tx("Messages", "संदेश"),
    deals: tx("Deals", "डील"),
    kyc: tx("Verification", "सत्यापन"),
  };

  React.useEffect(() => {
    if (!statusNote) return;
    const t = window.setTimeout(() => setStatusNote(""), 2600);
    return () => window.clearTimeout(t);
  }, [statusNote]);

  // Load notifications for the signed-in user (strictly within the last 5 days).
  React.useEffect(() => {
    if (!isAuthenticated || !user?.id) return;
    const controller = new AbortController();
    setError("");
    void refreshNotificationCount({ force: true, detectToasts: false });
    void notificationService
      .list({ unread: false, signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        recordKnownNotifications(data.items);
        const withinWindow = data.items.filter((item) => isWithinNotificationWindow(item.createdAt));
        const reachedCutoff = data.items.some((item) => !isWithinNotificationWindow(item.createdAt));
        setPage({
          items: withinWindow,
          nextCursor: reachedCutoff ? null : data.nextCursor,
        });
        setError("");
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setError(tx("Couldn’t load notifications.", "सूचनाएं लोड नहीं हो सकीं।"));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setRefreshing(false);
      });
    return () => controller.abort();
  }, [isAuthenticated, user?.id, revision, language]);

  // Sync read state when a notification is clicked from a toast or popover.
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

  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/home");
  };

  const handleRefresh = () => {
    setRefreshing(true);
    setRevision((v) => v + 1);
    setStatusNote(tx("You’re up to date", "सूची अपडेट हो गई"));
  };

  const handleMarkOneRead = async (item: NotificationItem) => {
    if (item.readAt || !user?.id) return;
    const readAt = new Date().toISOString();
    markNotificationReadLocally(item.id, user.id);
    setPage((current) =>
      current
        ? {
            ...current,
            items: current.items.map((row) =>
              row.id === item.id ? { ...row, readAt } : row
            ),
          }
        : current
    );
    try {
      await notificationService.markRead(item.id);
      void refreshNotificationCount({ force: true, detectToasts: false });
    } catch {
      void refreshNotificationCount({ force: true, detectToasts: false });
    }
  };

  const handleRowToggle = (item: NotificationItem) => {
    const nextExpanded = expandedId === item.id ? null : item.id;
    setExpandedId(nextExpanded);
    if (!item.readAt) {
      void handleMarkOneRead(item);
    }
  };

  const handleMarkAllRead = async () => {
    if (!user?.id || markingAll) return;
    setMarkingAll(true);
    try {
      const idsToMark = (page?.items ?? [])
        .filter((row) => !row.readAt && isNotificationCategoryAllowed(row, prefs))
        .map((row) => row.id);
      if (idsToMark.length === 0) {
        setStatusNote(tx("You’re all caught up", "सभी सूचनाएं पढ़ी जा चुकी हैं"));
        return;
      }
      const readAt = new Date().toISOString();
      const succeeded = new Set<string>();
      const applySucceeded = (chunkIds: string[]) => {
        if (chunkIds.length === 0) return;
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
        await notificationService.markAllRead(idsToMark, { onChunkSuccess: applySucceeded });
      } finally {
        if (succeeded.size > 0) {
          void refreshNotificationCount({ force: true, detectToasts: false });
        }
      }
      void refreshNotificationCount({ force: true, detectToasts: false });
      setStatusNote(tx("All notifications marked as read", "सभी सूचनाएं पढ़ी मार्क हो गईं"));
    } catch {
      setError(tx("Couldn’t mark notifications as read.", "सूचनाएं पढ़ी मार्क नहीं हो सकीं।"));
    } finally {
      setMarkingAll(false);
    }
  };

  const loadOlder = async () => {
    if (!page?.nextCursor || loadingOlder) return;
    const before = page.nextCursor;
    setLoadingOlder(true);
    try {
      const data = await notificationService.list({ unread: false, before });
      recordKnownNotifications(data.items);
      const withinWindow = data.items.filter((item) => isWithinNotificationWindow(item.createdAt));
      const reachedCutoff = data.items.some((item) => !isWithinNotificationWindow(item.createdAt));
      setPage((current) => {
        if (!current || current.nextCursor !== before) return current;
        const existing = new Set(current.items.map((r) => r.id));
        return {
          items: [...current.items, ...withinWindow.filter((r) => !existing.has(r.id))],
          nextCursor: reachedCutoff ? null : data.nextCursor,
        };
      });
    } catch {
      setError(tx("Couldn’t load older notifications.", "पुरानी सूचनाएं लोड नहीं हो सकीं।"));
    } finally {
      setLoadingOlder(false);
    }
  };

  const handleTogglePref = (key: keyof AlertPrefs) => {
    const enabled = togglePref(key);
    if (key === "push" && enabled && typeof window !== "undefined" && "Notification" in window) {
      if (window.Notification.permission === "default") {
        void window.Notification.requestPermission().then((perm) => {
          if (perm === "granted") {
            setStatusNote(tx("Browser push alerts enabled", "ब्राउज़र अलर्ट चालू हो गए"));
          } else if (perm === "denied") {
            setStatusNote(tx("Browser alerts blocked in browser settings", "ब्राउज़र सेटिंग में अलर्ट बंद हैं"));
          }
        });
      } else if (window.Notification.permission === "denied") {
        setStatusNote(tx("In-app alerts on (browser alerts blocked)", "ऐप अलर्ट चालू (ब्राउज़र अलर्ट बंद)"));
      } else {
        setStatusNote(tx("Alert preferences saved", "प्राथमिकताएं सहेजी गईं"));
      }
      return;
    }
    setStatusNote(
      enabled
        ? tx("Preference enabled", "सूचना चालू हो गई")
        : tx("Preference paused", "सूचना बंद हो गई")
    );
  };

  // Only show last 5 days AND only enabled categories.
  const recentItems = (page?.items ?? []).filter((item) =>
    isWithinNotificationWindow(item.createdAt)
  );
  const allowedItems = recentItems.filter((item) =>
    isNotificationCategoryAllowed(item, prefs)
  );
  const hiddenByPrefsCount = recentItems.length - allowedItems.length;
  const visibleUnreadCount = allowedItems.filter((item) => !item.readAt).length;

  const totalCountByCategory = (c: FilterCategory) =>
    c === "all"
      ? allowedItems.length
      : allowedItems.filter((item) => classifyNotificationCategory(item) === c).length;

  const unreadCountByCategory = (c: NotificationCategory) =>
    allowedItems.filter(
      (item) => !item.readAt && classifyNotificationCategory(item) === c
    ).length;

  const filteredItems = allowedItems.filter((item) => {
    if (category !== "all" && classifyNotificationCategory(item) !== category) return false;
    if (tab === "unread" && item.readAt) return false;
    return true;
  });

  // Group filtered items by day while preserving server order.
  const groups: Array<{ day: string; items: NotificationItem[] }> = [];
  for (const item of filteredItems) {
    const day = formatDayGroup(item.createdAt, language);
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.items.push(item);
    else groups.push({ day, items: [item] });
  }

  return (
    <div className="notif-pg-shell">
      <AppHeader showBack={false} />

      <section className="notif-pg-band" aria-labelledby="notifications-page-heading">
        <div className="notif-pg-band-in">
          <div className="notif-pg-back-row">
            <button
              type="button"
              className="notif-pg-back-btn"
              onClick={handleBack}
            >
              <MaterialIcons name="arrow-back" size={16} color="#14213D" />
              {tx("Back", "वापस")}
            </button>
          </div>

          <div className="notif-pg-band-row">
            <div>
              <div className="notif-pg-eyebrow">
                {tx(
                  `Activity & alerts · Last ${NOTIFICATION_HISTORY_DAYS} days`,
                  `गतिविधि एवं अलर्ट · पिछले ${NOTIFICATION_HISTORY_DAYS} दिन`
                )}
              </div>
              <h1 id="notifications-page-heading" className="notif-pg-title">
                {tx("Notifications", "सूचनाएं")}
                {isAuthenticated && visibleUnreadCount > 0 && (
                  <span
                    className="notif-pg-cnt"
                    aria-label={tx(`${visibleUnreadCount} unread`, `${visibleUnreadCount} अनपढ़ी`)}
                  >
                    {visibleUnreadCount > 99 ? "99+" : visibleUnreadCount}
                  </span>
                )}
              </h1>
              <p className="notif-pg-sub">
                {tx(
                  `Showing notifications from the last ${NOTIFICATION_HISTORY_DAYS} days based on your alert preferences.`,
                  `आपकी प्राथमिकताओं के अनुसार पिछले ${NOTIFICATION_HISTORY_DAYS} दिनों की सूचनाएं दिखाई जा रही हैं।`
                )}
              </p>
            </div>

            <span className="notif-pg-spacer" />

            {isAuthenticated && (
              <div className="notif-pg-band-actions">
                {statusNote && (
                  <span className="notif-pg-status-note" role="status">
                    {statusNote}
                  </span>
                )}
                <button
                  type="button"
                  className="notif-pg-btn is-ghost"
                  disabled={visibleUnreadCount === 0 || markingAll}
                  onClick={() => void handleMarkAllRead()}
                >
                  {markingAll
                    ? tx("Marking…", "अपडेट हो रहा है…")
                    : tx("Mark all as read", "सभी पढ़ी मार्क करें")}
                </button>
                <button
                  type="button"
                  className={`notif-pg-icon-btn${refreshing ? " is-spinning" : ""}`}
                  aria-label={tx("Refresh notifications", "सूचनाएं रीफ्रेश करें")}
                  onClick={handleRefresh}
                >
                  <MaterialIcons name="refresh" size={18} color="#14213D" />
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      <main className="notif-pg-wrap">
        {!isAuthenticated ? (
          <section className="notif-pg-card" style={{ gridColumn: "1 / -1" }}>
            <div className="notif-pg-empty">
              <span className="notif-pg-empty-ic" aria-hidden="true">
                <MaterialIcons name="lock-outline" size={24} color="#14213D" />
              </span>
              <b>{tx("Sign in to view notifications", "सूचनाएं देखने के लिए साइन इन करें")}</b>
              <span>
                {tx(
                  "Track your site visits, messages, deals, and verification alerts in one place.",
                  "अपनी साइट विज़िट, संदेश, डील और सत्यापन अपडेट एक जगह देखें।"
                )}
              </span>
              <button
                type="button"
                className="notif-pg-btn"
                style={{ marginTop: 6 }}
                onClick={() =>
                  router.push({ pathname: "/login", params: { returnTo: "/notifications" } } as any)
                }
              >
                {tx("Sign In", "लॉग इन")}
              </button>
            </div>
          </section>
        ) : (
          <>
            <section aria-label={tx("Notification feed", "सूचना सूची")}>
              <div className="notif-pg-bar">
                <div className="notif-pg-chips" role="tablist" aria-label={tx("Categories", "श्रेणियां")}>
                  {(["all", ...CATEGORY_ORDER] as FilterCategory[]).map((key) => {
                    const label = key === "all" ? tx("All", "सभी") : categoryLabels[key];
                    return (
                      <button
                        key={key}
                        type="button"
                        role="tab"
                        aria-selected={category === key}
                        className={`notif-pg-chip${category === key ? " is-on" : ""}`}
                        onClick={() => {
                          setCategory(key);
                          setExpandedId(null);
                        }}
                      >
                        {label}
                        <i className="notif-pg-chip-count">{totalCountByCategory(key)}</i>
                      </button>
                    );
                  })}
                </div>

                <div className="notif-pg-seg" role="group" aria-label={tx("Read status", "पढ़ने की स्थिति")}>
                  <button
                    type="button"
                    className={tab === "all" ? "is-on" : ""}
                    onClick={() => setTab("all")}
                  >
                    {tx("All", "सभी")}
                  </button>
                  <button
                    type="button"
                    className={tab === "unread" ? "is-on" : ""}
                    onClick={() => setTab("unread")}
                  >
                    {tx("Unread", "अनपढ़ी")}
                  </button>
                </div>
              </div>

              <div aria-live="polite">
                {error && !page ? (
                  <div className="notif-pg-card notif-pg-empty" role="alert">
                    <span className="notif-pg-empty-ic" aria-hidden="true">
                      <MaterialIcons name="error-outline" size={24} color="#14213D" />
                    </span>
                    <b>{error}</b>
                    <button type="button" className="notif-pg-btn" onClick={handleRefresh}>
                      {tx("Retry", "फिर कोशिश करें")}
                    </button>
                  </div>
                ) : !page ? (
                  <div className="notif-pg-card notif-pg-empty" role="status">
                    <span className="notif-pg-spinner" aria-hidden="true" />
                    <span>{tx("Loading notifications…", "सूचनाएं लोड हो रही हैं…")}</span>
                  </div>
                ) : groups.length === 0 ? (
                  <div className="notif-pg-card notif-pg-empty">
                    <span className="notif-pg-empty-ic" aria-hidden="true">
                      <MaterialIcons name="notifications-none" size={24} color="#14213D" />
                    </span>
                    <b>{tx("You’re all caught up", "सभी सूचनाएं पढ़ ली गई हैं")}</b>
                    <span>
                      {hiddenByPrefsCount > 0
                        ? tx(
                            `${hiddenByPrefsCount} recent alert(s) hidden by your Alert preferences.`,
                            `आपकी अलर्ट प्राथमिकताओं के कारण ${hiddenByPrefsCount} सूचनाएं छुपी हैं।`
                          )
                        : tx(
                            `No notifications from the last ${NOTIFICATION_HISTORY_DAYS} days match this view.`,
                            `पिछले ${NOTIFICATION_HISTORY_DAYS} दिनों में इस फ़िल्टर की कोई सूचना नहीं है।`
                          )}
                    </span>
                  </div>
                ) : (
                  groups.map((group) => (
                    <React.Fragment key={group.day}>
                      <div className="notif-pg-day">{group.day}</div>
                      <div className="notif-pg-card">
                        {group.items.map((item) => {
                          const cat = classifyNotificationCategory(item);
                          const { icon, toneClass } = resolveVisual(item, cat);
                          const initials = notificationInitials(item.senderName);
                          const isUnread = !item.readAt;
                          const isExpanded = expandedId === item.id;
                          const targetRoute = resolveNotificationRoute(item.target, user?.role);
                          const cta = actionLabel(item, cat, tx);
                          const timestamp = formatNotificationTime(item.createdAt, language);

                          return (
                            <div
                              key={item.id}
                              className={`notif-pg-row${isUnread ? " is-unread" : ""}${isExpanded ? " is-expanded" : ""}`}
                            >
                              <button
                                type="button"
                                className="notif-pg-row-btn"
                                aria-expanded={isExpanded}
                                onClick={() => handleRowToggle(item)}
                              >
                                <span className={`notif-pg-ic ${toneClass}`} aria-hidden="true">
                                  {initials ? initials : (
                                    <MaterialIcons name={icon as any} size={20} color="currentColor" />
                                  )}
                                </span>
                                <span className="notif-pg-body">
                                  <b className="notif-pg-row-title">{item.title}</b>
                                  <p className="notif-pg-row-msg">{item.body}</p>
                                  <span className="notif-pg-meta">
                                    {timestamp && <span>{timestamp}</span>}
                                    <span className="notif-pg-tag">{categoryLabels[cat]}</span>
                                    {!isUnread && (
                                      <span className="notif-pg-tag">{tx("Read", "पढ़ी गई")}</span>
                                    )}
                                  </span>
                                </span>
                                {isUnread && (
                                  <span className="notif-pg-dot" aria-label={tx("Unread", "अनपढ़ी")} />
                                )}
                                <span className="notif-pg-cv" aria-hidden="true">
                                  <MaterialIcons name="chevron-right" size={19} color="currentColor" />
                                </span>
                              </button>

                              {isExpanded && (
                                <div className="notif-pg-act">
                                  {targetRoute && (
                                    <button
                                      type="button"
                                      className="notif-pg-btn is-sm"
                                      onClick={() => router.push(targetRoute as any)}
                                    >
                                      {cta}
                                    </button>
                                  )}
                                  {isUnread && (
                                    <button
                                      type="button"
                                      className="notif-pg-btn is-sm is-ghost"
                                      onClick={() => void handleMarkOneRead(item)}
                                    >
                                      {tx("Mark as read", "पढ़ी मार्क करें")}
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </React.Fragment>
                  ))
                )}

                {page?.nextCursor && (
                  <div className="notif-pg-more-wrap">
                    <button
                      type="button"
                      className="notif-pg-btn is-ghost"
                      disabled={loadingOlder}
                      onClick={() => void loadOlder()}
                    >
                      {loadingOlder
                        ? tx("Loading…", "लोड हो रहा है…")
                        : tx("Load older notifications", "पुरानी सूचनाएं देखें")}
                    </button>
                  </div>
                )}
              </div>
            </section>

            <aside className="notif-pg-side" aria-label={tx("Overview and preferences", "सारांश और प्राथमिकताएं")}>
              <section className="notif-pg-card notif-pg-side-card">
                <h3>{tx("Overview", "सारांश")}</h3>
                <div className="notif-pg-big">
                  {visibleUnreadCount}
                  <small>{tx("unread (5 days)", "अनपढ़ी (5 दिन)")}</small>
                </div>
                <div className="notif-pg-mini">
                  {CATEGORY_ORDER.map((key) => (
                    <div
                      key={key}
                      className="notif-pg-mini-tile"
                      style={{
                        background: MINI_BG[key],
                        opacity: prefs[key] ? 1 : 0.45,
                      }}
                    >
                      <b>{prefs[key] ? unreadCountByCategory(key) : "—"}</b>
                      {categoryLabels[key]}
                    </div>
                  ))}
                </div>
              </section>

              <section className="notif-pg-card notif-pg-side-card">
                <h3>{tx("Alert preferences", "अलर्ट प्राथमिकताएं")}</h3>
                <p style={{ margin: "4px 0 10px", fontSize: 12, color: prefsSyncError ? "#B91C1C" : "#64748B" }}>
                  {prefsSyncError
                    ? tx("Could not save to your account. Please retry.", "खाते में सहेजा नहीं जा सका। पुनः प्रयास करें।")
                    : prefsSyncing
                      ? tx("Syncing with your account…", "आपके खाते में सहेजा जा रहा है…")
                      : tx("Synced across all your devices.", "आपके सभी डिवाइस पर सिंक रहता है।")}
                </p>
                {([
                  ["visits", tx("Site visit updates", "साइट विज़िट अपडेट")],
                  ["messages", tx("Messages", "संदेश")],
                  ["deals", tx("Deals and offers", "डील और ऑफ़र")],
                  ["kyc", tx("Verification (KYC)", "सत्यापन (KYC)")],
                  ["push", tx("Push notifications", "पुश सूचनाएं")],
                ] as Array<[keyof AlertPrefs, string]>).map(([key, label]) => (
                  <label key={key} className="notif-pg-pref-row">
                    <span className="label">{label}</span>
                    <span className="notif-pg-sw">
                      <input
                        type="checkbox"
                        checked={prefs[key]}
                        onChange={() => handleTogglePref(key)}
                      />
                      <i />
                    </span>
                  </label>
                ))}
                <p className="notif-pg-pref-hint">
                  {tx(
                    "Filters your alerts, pop-ups, and feed across this website on this device.",
                    "यह इस डिवाइस पर वेबसाइट के अलर्ट, पॉप-अप और सूचना सूची को नियंत्रित करता है।"
                  )}
                </p>
              </section>
            </aside>
          </>
        )}
      </main>

      <WebFooter />
    </div>
  );
}
