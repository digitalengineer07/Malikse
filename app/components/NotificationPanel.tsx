import { onLiveEvent } from "../src/services/realtime";
import { brandHeader } from "./BrandLockup";
import { MaterialIcons } from "@expo/vector-icons";
import { useIsFocused, useRouter, type Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppTheme, marketplaceBackground } from "../constants/theme";
import api from "../src/services/authService";
import { useAuthStore } from "../src/store/authStore";
import { readLiveNotification, refreshNotificationCount, useNotificationStore } from "../src/store/notificationStore";
import { useL } from "../src/i18n/localize";

type NotificationItem = {
  id: string;
  title: string;
  senderName?: string;
  transient?: boolean;
  body: string;
  createdAt: string;
  readAt?: string;
  target: { kind: "inquiry" | "deal" | "property" | "listings" | "site_visit"; id: string } | null;
};
type NotificationPage = { items: NotificationItem[]; nextCursor: string | null };
const navy = "#14263E";
const yellow = "#FCC61C";
const paleYellow = "#FFF1C0";
const { cardSolid, textSecondary, divider, white } = AppTheme.colors;
// Some Android Hermes runtimes expose Intl without RelativeTimeFormat.
const RelativeTimeFormat = globalThis.Intl?.RelativeTimeFormat;
function createRelativeFormatter(locale: string) {
  try {
    return typeof RelativeTimeFormat === "function"
      ? new RelativeTimeFormat(locale, { numeric: "auto" })
      : undefined;
  } catch {
    return undefined;
  }
}
const relativeTimeByLang = {
  en: createRelativeFormatter("en-IN"),
  hi: createRelativeFormatter("hi-IN"),
} as const;

const rowIcons = {
  inquiry: "chat-bubble-outline",
  deal: "handshake",
  property: "home-work",
  listings: "assignment",
  site_visit: "event-available",
} as const;

function initials(name?: string) {
  return name?.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join("").toLocaleUpperCase();
}

function formatTimestamp(value: string, language: "en" | "hi") {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const elapsedMinutes = Math.floor((Date.now() - date.getTime()) / 60_000);
  const relativeTime = relativeTimeByLang[language];
  if (relativeTime && elapsedMinutes >= 0 && elapsedMinutes < 60) return relativeTime.format(-elapsedMinutes, "minute");
  if (relativeTime && elapsedMinutes >= 60 && elapsedMinutes < 1440) return relativeTime.format(-Math.floor(elapsedMinutes / 60), "hour");
  if (elapsedMinutes >= 0 && elapsedMinutes < 60) {
    return language === "hi"
      ? elapsedMinutes <= 1 ? "अभी" : `${elapsedMinutes} मिनट पहले`
      : elapsedMinutes <= 1 ? "Just now" : `${elapsedMinutes}m ago`;
  }
  return date.toLocaleString(language === "hi" ? "hi-IN" : undefined, { month: "short", day: "numeric",
    ...(date.getFullYear() !== new Date().getFullYear() && { year: "numeric" }),
    hour: "numeric", minute: "2-digit" });
}

export default function NotificationPanel() {
  const { language, tx } = useL();
  const router = useRouter();
  const focused = useIsFocused();
  const user = useAuthStore(state => state.user);
  const unread = useNotificationStore(state => state.userId === user?.id ? state.unread : 0);
  const [revision, setRevision] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const insets = useSafeAreaInsets();
  const accountInitials = initials(user?.name);
  const goBack = () => router.canGoBack() ? router.back() : router.replace("/home");
  const refresh = () => {
    void refreshNotificationCount();
    setRevision(value => value + 1);
  };
  return (
    <View style={styles.screen}>
        {focused && <StatusBar style="light" />}
        <View style={[styles.header, {
          paddingTop: insets.top + 14,
          paddingLeft: insets.left + 20,
          paddingRight: insets.right + 20,
        }]}>
          <View style={styles.headerContent}>
            <View style={styles.toolbar}>
              <Pressable accessibilityRole="button" accessibilityLabel={tx("Go back", "पीछे जाएं")} onPress={goBack} style={styles.back}>
                <MaterialIcons name="arrow-back" size={22} color={white} />
              </Pressable>
              {user && <View style={styles.toolbarActions}>
                <Pressable accessibilityRole="button" accessibilityLabel={tx("Refresh notifications", "सूचनाएं रीफ्रेश करें")} onPress={refresh} style={styles.back}>
                  <MaterialIcons name="refresh" size={21} color={yellow} />
                </Pressable>
                <View accessible={false} style={styles.account}>
                  {accountInitials ? <Text style={styles.accountText}>{accountInitials}</Text> :
                    <MaterialIcons name="person-outline" size={22} color={navy} />}
                </View>
              </View>}
            </View>
            <View style={styles.headingRow}>
              <View style={styles.headingGroup}>
                <Text accessibilityRole="header" style={styles.heading}>{tx("Notifications", "सूचनाएं")}</Text>
                {unread > 0 && <View style={styles.count} accessibilityLabel={tx(`${unread} unread`, `${unread} अनपढ़ी`)}>
                  <Text style={styles.countText}>{unread > 99 ? "99+" : unread}</Text>
                </View>}
              </View>
              {user && <Pressable accessibilityRole="button" onPress={() => setShowAll(current => !current)} style={styles.filter}>
                <Text style={styles.filterText}>{showAll ? tx("Unread", "अनपढ़ी") : tx("View all", "सभी देखें")}</Text>
              </Pressable>}
            </View>
          </View>
        </View>
        <View style={[styles.listSurface, {
          marginLeft: insets.left,
          marginRight: insets.right,
        }]}>
          {user ? <Inbox key={`${user.id}-${showAll}`} userId={user.id} unreadOnly={!showAll} revision={revision}
            refresh={refresh} bottomInset={insets.bottom} language={language} /> :
            <Text style={[styles.body, styles.action]}>{tx("Sign in to view notifications.", "सूचनाएं देखने के लिए साइन इन करें।")}</Text>}
        </View>
    </View>
  );
}

function Inbox({ userId, unreadOnly, revision, refresh, bottomInset, language }: {
  userId: string; unreadOnly: boolean; revision: number; refresh: () => void; bottomInset: number; language: "en" | "hi";
}) {
  const { tx } = useL();
  const router = useRouter();
  const unread = useNotificationStore(state => state.userId === userId ? state.unread : 0);
  const transientItems = useNotificationStore(state => state.liveItems);
  const [page, setPage] = useState<NotificationPage>();
  const [loading, setLoading] = useState(false);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState("");
  const [liveRevision, setLiveRevision] = useState(0);
  const liveItems = useRef(new Map<string, NotificationItem>());

  useEffect(() => {
    void refreshNotificationCount();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    liveItems.current.clear();
    void api.get<NotificationPage>("/push/notifications", {
      signal: controller.signal, params: { unread: unreadOnly ? "true" : undefined },
    })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        const merged = new Map(data.items.map(item => [item.id, item]));
        for (const item of liveItems.current.values()) merged.set(item.id, item);
        const items = [...merged.values()].sort((a, b) => b.id.localeCompare(a.id));
        setPage({ ...data, items: items.slice(0, 100), nextCursor: items.length > 100 ? items[99].id : data.nextCursor });
        setError("");
      })
      .catch(() => { if (!controller.signal.aborted) setError(language === "hi" ? "सूचनाएं लोड नहीं हो सकीं।" : "Couldn’t load notifications."); });
    return () => controller.abort();
  }, [language, unreadOnly, revision, liveRevision]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const stop = onLiveEvent(event => {
      if (event.type === "notification" && event.item && !event.item.transient) {
        const item = event.item;
        liveItems.current.set(item.id, item);
        if (liveItems.current.size > 100) liveItems.current.delete(liveItems.current.keys().next().value!);
        setPage(current => {
          if (!current) return current;
          const items = [item, ...current.items.filter(row => row.id !== item.id)].sort((a, b) => b.id.localeCompare(a.id));
          return { ...current, items: items.slice(0, 100), nextCursor: items.length > 100 ? items[99].id : current.nextCursor };
        });
      } else if (event.type === "sync" || event.type === "inbox.changed") {
        clearTimeout(timer);
        timer = setTimeout(() => setLiveRevision(value => value + 1), 500);
      }
    });
    return () => { stop(); clearTimeout(timer); };
  }, []);

  async function loadOlder(before: string) {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get<NotificationPage>("/push/notifications", {
        params: { before, unread: unreadOnly ? "true" : undefined },
      });
      setPage(current => current?.nextCursor === before
        ? { items: [...current.items, ...data.items], nextCursor: data.nextCursor }
        : current);
    } catch {
      setError(tx("Couldn’t load older notifications.", "पुरानी सूचनाएं लोड नहीं हो सकीं।"));
    } finally {
      setLoading(false);
    }
  }

  async function open(item: NotificationItem) {
    setOpening(true);
    try {
      if (item.transient) {
        readLiveNotification(item.id);
      } else if (!item.readAt) {
        await api.patch(`/push/notifications/${item.id}/read`);
        const readAt = new Date().toISOString();
        setPage(current => current && { ...current, items: current.items.map(row => row.id === item.id ? { ...row, readAt } : row) });
        void refreshNotificationCount();
      }
      if (useAuthStore.getState().user?.id !== userId) return;
      if (item.target?.kind === "inquiry") {
        router.push({ pathname: "/(tabs)/messages", params: { inquiryId: item.target.id } });
      } else if (item.target?.kind === "deal") {
        router.push(`/deal/${item.target.id}` as Href);
      } else if (item.target?.kind === "property") {
        router.push(`/property/${item.target.id}` as Href);
      } else if (item.target?.kind === "listings") {
        router.push("/my-properties" as Href);
      } else if (item.target?.kind === "site_visit") {
        router.push(`/visits/${item.target.id}` as Href);
      }
    } catch {
      setError(tx("Couldn’t open this notification. Tap it to try again.", "यह सूचना खुल नहीं सकी। फिर से टैप करें।"));
    } finally {
      setOpening(false);
    }
  }

  const visibleItems: NotificationItem[] = [...transientItems, ...(page?.items ?? [])]
    .filter(item => !unreadOnly || !item.readAt);
  const lastItem = visibleItems[visibleItems.length - 1];
  return <ScrollView style={{ backgroundColor: lastItem?.readAt ? cardSolid : marketplaceBackground }}
    contentContainerStyle={[styles.scroll, { paddingBottom: bottomInset + 12 }]}>
    {error ? <Pressable accessibilityRole="button" onPress={refresh} style={styles.action}>
      <Text style={styles.body}>{error} {tx("Refresh", "रीफ्रेश")}</Text>
    </Pressable> : !page ? <ActivityIndicator style={styles.action} color={navy} accessibilityLabel={tx("Loading notifications", "सूचनाएं लोड हो रही हैं")} /> : null}
    {page && !page.nextCursor && visibleItems.length === 0 &&
      <View style={styles.empty}>
        <View style={[styles.itemIcon, styles.unreadIcon]}>
          <MaterialIcons name="notifications-none" size={22} color={navy} accessible={false} />
        </View>
        <Text style={styles.title}>{unreadOnly ? tx("You’re all caught up.", "सभी सूचनाएं पढ़ ली गई हैं।") : tx("No notifications yet.", "अभी कोई सूचना नहीं है।")}</Text>
      </View>}
    {visibleItems.map(item => {
      const unread = !item.readAt;
      const senderInitials = initials(item.senderName);
      const timestamp = formatTimestamp(item.createdAt, language);
      return <Pressable key={item.id} accessibilityRole="button"
        accessibilityLabel={[item.title, item.body, timestamp, unread ? tx("Unread", "अनपढ़ी") : ""].filter(Boolean).join(", ")}
        disabled={opening || (!unread && !item.target)}
        onPress={() => void open(item)} style={({ pressed }) => [
          styles.row, unread && styles.unread, item === lastItem && styles.lastRow, pressed && styles.pressed,
        ]}>
        <View style={[styles.itemIcon, unread && styles.unreadIcon]}>
          {senderInitials ? <Text style={styles.accountText}>{senderInitials}</Text> :
            <MaterialIcons name={item.target ? rowIcons[item.target.kind] : "notifications-none"} size={20} color={navy} />}
        </View>
        <View style={styles.details}>
          <Text style={styles.title}>{item.title}</Text>
          <Text style={styles.body} numberOfLines={3}>{item.body}</Text>
          <Text style={styles.date}>{timestamp}</Text>
        </View>
        {unread && <View style={styles.unreadDot} />}
      </Pressable>;
    })}
    {page?.nextCursor && <Pressable accessibilityRole="button" disabled={loading} style={styles.action}
      onPress={() => void loadOlder(page.nextCursor!)}>
      {loading ? <ActivityIndicator color={navy} /> : <Text style={styles.title}>{tx("Load older notifications", "पुरानी सूचनाएं देखें")}</Text>}
    </Pressable>}
  </ScrollView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: navy },
  header: { paddingBottom: 16 },
  headerContent: { width: "100%", maxWidth: 720, alignSelf: "center", gap: brandHeader.gap },
  toolbar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#FFFFFF24", alignItems: "center", justifyContent: "center" },
  toolbarActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  account: { width: 42, height: 42, borderRadius: 21, backgroundColor: paleYellow, alignItems: "center", justifyContent: "center" },
  accountText: { fontFamily: "ManropeBold", color: navy, fontSize: 14 },
  headingRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  headingGroup: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8 },
  heading: { color: white, fontFamily: "Fraunces", fontSize: brandHeader.headingSize, lineHeight: brandHeader.headingLineHeight, flexShrink: 1 },
  count: { minWidth: 24, minHeight: 24, borderRadius: 12, paddingHorizontal: 5, justifyContent: "center", alignItems: "center", backgroundColor: yellow },
  countText: { fontFamily: "ManropeBold", color: navy, fontSize: 12 },
  filter: { minHeight: 44, paddingHorizontal: 12, borderRadius: 22, backgroundColor: "#FFFFFF24", alignItems: "center", justifyContent: "center" },
  filterText: { color: paleYellow, fontFamily: "ManropeBold", fontSize: 13 },
  listSurface: { flex: 1, backgroundColor: marketplaceBackground, borderTopLeftRadius: 34, borderTopRightRadius: 34, overflow: "hidden" },
  scroll: { width: "100%", maxWidth: 760, alignSelf: "center", paddingTop: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingLeft: 24, paddingRight: 20,
    backgroundColor: cardSolid, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: divider },
  lastRow: { borderBottomWidth: 0 },
  itemIcon: { width: 42, height: 42, borderRadius: 21, backgroundColor: marketplaceBackground, alignItems: "center", justifyContent: "center" },
  unreadIcon: { backgroundColor: paleYellow },
  unread: { backgroundColor: marketplaceBackground },
  pressed: { opacity: 0.72 },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: yellow },
  details: { flex: 1, gap: 2 },
  title: { fontFamily: "ManropeBold", color: navy, fontSize: 15 },
  body: { fontFamily: "Manrope", color: textSecondary, fontSize: 14 },
  date: { fontFamily: "Manrope", color: textSecondary, fontSize: 12, marginTop: 2 },
  action: { alignItems: "center", padding: 18 },
  empty: { alignItems: "center", gap: 10, padding: 28 },
});
