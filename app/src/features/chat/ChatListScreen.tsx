import { onLiveEvent } from "../../services/realtime";
import React, { useEffect, useState, useSyncExternalStore } from "react";
import {
  ActivityIndicator,
  AppState,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { useIsFocused } from "expo-router";
import { useAuthStore } from "../../store/authStore";
import { chatApi } from "./chatApi";
import { InboxFeed } from "./inboxFeed";
import { chatRetryDelay } from "./chatWire";
import type { ChatConversation } from "./chatTypes";
import { useL } from "../../i18n/localize";

let inbox: { owner: string; feed: InboxFeed } | undefined;
useAuthStore.subscribe((state, previous) => {
  if (state.user?.id !== previous.user?.id) inbox = undefined;
});
function inboxFor(owner: string) {
  if (inbox?.owner !== owner) inbox = { owner, feed: new InboxFeed(() => chatApi.getConversations()) };
  return inbox.feed;
}

interface ChatListScreenProps {
  onSelectConversation: (inquiryId: string) => void;
  searchQuery: string;
  emptyArtwork: React.ReactNode;
}

const C = {
  ink: "#14263E",
  sun: "#FCC61C",
  sunSoft: "#FBF2C0",
  blue: "#0A45B5",
  bg: "#F7F4EC",
  line: "rgba(20, 38, 62, 0.12)",
  muted: "#536174",
  green: "#12964C",
};

function getParticipantId(party: any): string {
  if (!party) return "";
  return typeof party === "object" ? String(party._id || "") : String(party);
}

function formatLocationPart(value: unknown): string {
  return typeof value === "string" && value.trim()
    ? value.trim().toLocaleLowerCase().replace(/(^|[\s-])\p{L}/gu, (start) => start.toLocaleUpperCase())
    : "";
}

function formatThreadDate(dateString?: string): string {
  if (!dateString) return "";
  try {
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true });
  } catch {
    return "";
  }
}

export const ChatListScreen: React.FC<ChatListScreenProps> = ({ onSelectConversation, searchQuery, emptyArtwork }) => {
  const { tx } = useL();
  const user = useAuthStore((s) => s.user);
  const currentUserId = user?.id || "";

  const feed = inboxFor(currentUserId);
  const { rows, failures } = useSyncExternalStore(feed.subscribe, feed.snapshot, feed.snapshot);
  const focused = useIsFocused();
  const loading = !rows && !failures;
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const isAdvisorInbox = user?.role === "advisor" || user?.role === "verifier";
  const [filterTab, setFilterTab] = useState<"open" | "all" | "unread" | "closed">(() =>
    user?.role === "advisor" || user?.role === "verifier" ? "open" : "all"
  );
  const dealStatusOf = (c: ChatConversation) =>
    typeof c.dealId === "object" ? c.dealId?.status : undefined;
  const isClosedThread = (c: ChatConversation) => {
    const dealStatus = dealStatusOf(c);
    return (
      c.propertyId?.status === "sold" ||
      c.status === "rejected" ||
      (dealStatus !== undefined && ["completed", "cancelled", "rejected"].includes(dealStatus))
    );
  };

  useEffect(() => {
    if (!focused || !currentUserId) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let eligibleAt = 0;
    let running = false;
    let dirty = false;
    const active = () => alive && (AppState.currentState == null || AppState.currentState === "active");
    const schedule = (delay: number) => {
      dirty = true;
      if (!timer && !running && active()) timer = setTimeout(refresh, Math.max(delay, eligibleAt - Date.now()));
    };
    async function refresh() {
      timer = undefined;
      if (!active()) return;
      running = true; dirty = false;
      try { await feed.refresh(); }
      finally {
        running = false;
        const state = feed.snapshot();
        const delay = state.failures ? chatRetryDelay(state.failures - 1, state.status, state.retryAfter) : 500;
        eligibleAt = state.failures ? Date.now() + delay : 0;
        if (state.failures || dirty) schedule(delay);
      }
    }
    const stop = onLiveEvent(() => schedule(500));
    schedule(0);
    const app = AppState.addEventListener("change", state => {
      if (state === "active") schedule(0);
      else { clearTimeout(timer); timer = undefined; }
    });
    return () => { alive = false; stop(); clearTimeout(timer); app.remove(); };
  }, [currentUserId, feed, focused]);

  const handleRefresh = () => {
    setRefreshing(true);
    void feed.refresh().finally(() => setRefreshing(false));
  };

  // Consolidate multiple threads for the same peer user into a single chat box outside the Closed tab
  const dedupedRows = React.useMemo(() => {
    const raw = rows ?? [];
    if (filterTab === "closed") return raw;
    const isClosed = (c: ChatConversation) => {
      const ds = typeof c.dealId === "object" ? c.dealId?.status : undefined;
      return (
        c.propertyId?.status === "sold" ||
        c.status === "rejected" ||
        (ds !== undefined && ["completed", "cancelled", "rejected"].includes(ds))
      );
    };
    const byPeer = new Map<string, ChatConversation>();
    for (const c of raw) {
      const isBuyer = getParticipantId(c.buyerId) === currentUserId;
      const other = isBuyer ? c.staffId : c.buyerId;
      const peerKey = getParticipantId(other) || c.peerId || c._id;
      const existing = byPeer.get(peerKey);
      if (!existing) {
        byPeer.set(peerKey, c);
        continue;
      }
      const existingClosed = isClosed(existing);
      const candidateClosed = isClosed(c);
      const preferred =
        existingClosed && !candidateClosed
          ? c
          : !existingClosed && candidateClosed
            ? existing
            : new Date(c.updatedAt || c.createdAt || 0).getTime() >=
                new Date(existing.updatedAt || existing.createdAt || 0).getTime()
              ? c
              : existing;
      const otherRow = preferred === c ? existing : c;
      const mergedUnreadCount =
        (!isClosed(preferred) ? preferred.unreadCount || (preferred.unread ? 1 : 0) : 0) +
        (!isClosed(otherRow) ? otherRow.unreadCount || (otherRow.unread ? 1 : 0) : 0);
      byPeer.set(peerKey, {
        ...preferred,
        unread: Boolean(preferred.unread || (!isClosed(otherRow) && otherRow.unread)),
        unreadCount: mergedUnreadCount,
      });
    }
    return Array.from(byPeer.values());
  }, [rows, filterTab, currentUserId]);

  // Filter threads
  const filtered = dedupedRows.filter((c) => {
    if (filterTab === "open" && isClosedThread(c)) return false;
    if (filterTab === "unread" && !c.unread && (!c.unreadCount || c.unreadCount <= 0)) return false;
    if (filterTab === "closed" && !isClosedThread(c)) return false;

    if (!searchQuery.trim()) return true;
    const query = searchQuery.trim().toLowerCase();

    const isBuyer = getParticipantId(c.buyerId) === currentUserId;
    const other = isBuyer ? c.staffId : c.buyerId;
    const otherName = (typeof other === "object" && other?.name) || "";
    const propertyTitle = c.propertyId?.title || "";
    const lastMsg = c.messages?.at(-1)?.text || c.message || "";

    return (
      otherName.toLowerCase().includes(query) ||
      propertyTitle.toLowerCase().includes(query) ||
      lastMsg.toLowerCase().includes(query)
    );
  });

  const tabs: { id: "open" | "all" | "unread" | "closed"; label: string }[] = isAdvisorInbox
    ? [
        { id: "open", label: tx("Open chat", "खुली चैट") },
        { id: "all", label: tx("All", "सभी") },
        { id: "closed", label: tx("Deal closed", "डील बंद") },
      ]
    : [
        { id: "all", label: tx("All", "सभी") },
        { id: "unread", label: tx("Unread", "अनपढ़ी") },
        { id: "closed", label: tx("Closed", "बंद") },
      ];

  const defaultTab = isAdvisorInbox ? "open" : "all";
  const showEmptyArtwork = rows?.length === 0 && !searchQuery.trim() && filterTab === defaultTab;

  return (
    <View style={styles.screen}>
      {/* Filter Tabs */}
      <View style={styles.filterWrap}>
        {tabs.map((tab) => {
          const active = filterTab === tab.id;
          return (
            <Pressable
              key={tab.id}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => setFilterTab(tab.id)}
              style={[styles.filterButton, active && styles.filterButtonActive]}
            >
              <Text style={[styles.filterButtonText, active && styles.filterButtonTextActive]}>
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Conversation Thread Feed */}
      {loading && !refreshing ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={C.blue} />
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item._id}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} colors={[C.blue]} />
          }
          renderItem={({ item }) => {
            const isBuyer = getParticipantId(item.buyerId) === currentUserId;
            const other = isBuyer ? item.staffId : item.buyerId;
            const otherId = getParticipantId(other) || item.peerId || "";
            const participantName =
              (typeof other === "object" && other?.name?.trim()) ||
              (isBuyer ? tx("Property Advisor", "प्रॉपर्टी एडवाइज़र") : tx("Buyer", "खरीदार"));
            const role =
              !isBuyer
                ? tx("Buyer", "खरीदार")
                : typeof other === "object" && other?.role === "advisor"
                ? tx("Advisor", "एडवाइज़र")
                : typeof other === "object" && other?.role === "verifier"
                ? tx("Verifier", "वेरिफायर")
                : tx("Property team", "प्रॉपर्टी टीम");

            const lastMessage = item.messages?.at(-1);
            const previewText = lastMessage?.text || item.message;
            const timestamp = lastMessage?.createdAt || item.updatedAt || item.createdAt;
            const timeFormatted = formatThreadDate(timestamp);

            const location = item.propertyId?.location;
            const address = [location?.block, location?.district].map(formatLocationPart);
            const listing = [formatLocationPart(item.propertyId?.title), ...new Set(address)]
              .filter(Boolean)
              .join(" · ");

            const unreadCount = item.unreadCount || (item.unread ? 1 : 0);
            const blocked = Boolean(
              item.isBlocked ||
              item.blockedByMe ||
              (otherId && user?.blockedUserIds?.includes(otherId))
            );
            const blockedByMe = Boolean(
              item.blockedByMe ||
              (otherId && user?.blockedUserIds?.includes(otherId))
            );
            const closed = isClosedThread(item);
            const dealStatus = dealStatusOf(item);
            const isSoldToBuyer =
              dealStatus === "completed" ||
              (item.propertyId?.status === "sold" && item.status === "accepted");

            return (
              <Pressable
                key={item._id}
                accessibilityRole="button"
                onPress={() => onSelectConversation(item._id)}
                style={({ pressed }) => [styles.threadCard, pressed && { opacity: 0.78 }]}
              >
                {/* Left Column Avatar with Initials */}
                <View style={styles.threadAvatarColumn}>
                  <View style={styles.threadAvatar}>
                    <Text style={styles.threadAvatarText}>
                      {Array.from(participantName)[0]?.toLocaleUpperCase()}
                    </Text>
                    {item.unread && <View style={styles.threadUnreadDot} />}
                  </View>
                </View>

                {/* Center Content Column */}
                <View style={styles.threadCopy}>
                  <View style={styles.threadNameRow}>
                    <Text style={styles.threadName} numberOfLines={1}>
                      {participantName}
                    </Text>
                    <View style={styles.threadRole}>
                      <Text style={styles.threadRoleText}>{role}</Text>
                    </View>
                    {blocked && (
                      <View style={[styles.closedBadge, { backgroundColor: "#FEE2E2" }]}>
                        <Text style={[styles.closedBadgeText, { color: "#991B1B" }]}>
                          {tx("Blocked", "ब्लॉक")}
                        </Text>
                      </View>
                    )}
                    {closed && (
                      <View style={[styles.closedBadge, isSoldToBuyer && styles.soldBadge]}>
                        <Text style={[styles.closedBadgeText, isSoldToBuyer && styles.soldBadgeText]}>
                          {isSoldToBuyer
                            ? tx("Sold", "बिक चुकी")
                            : tx("Chat closed", "चैट बंद")}
                        </Text>
                      </View>
                    )}
                  </View>

                  {listing ? (
                    <View style={styles.threadListing}>
                      <MaterialIcons name="home" size={15} color={C.muted} />
                      <Text style={styles.threadListingText} numberOfLines={1}>
                        {listing}
                      </Text>
                    </View>
                  ) : null}

                  <Text style={styles.threadPreview} numberOfLines={1}>
                    {blockedByMe ? tx("User blocked · messages hidden", "यूज़र ब्लॉक है · संदेश छिपे हैं") : previewText}
                  </Text>
                </View>

                {/* Right Meta Column */}
                <View style={styles.threadMeta}>
                  {timeFormatted ? (
                    <Text style={styles.threadTime}>{timeFormatted}</Text>
                  ) : null}

                  {item.unread && (
                    <View style={unreadCount > 0 ? styles.threadCount : styles.threadCountDot}>
                      {unreadCount > 0 && (
                        <Text style={styles.threadCountText}>
                          {unreadCount > 99 ? "99+" : unreadCount}
                        </Text>
                      )}
                    </View>
                  )}
                </View>

                <MaterialIcons name="chevron-right" size={19} color={C.ink} />
              </Pressable>
            );
          }}
          ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
          ListEmptyComponent={
            <View style={[styles.emptyContainer, showEmptyArtwork && styles.illustratedEmpty]}>
              {showEmptyArtwork ? emptyArtwork : <MaterialIcons name="chat-bubble-outline" size={56} color="#B0BEC5" />}
              <Text style={styles.emptyTitle}>
                {!rows
                  ? tx("Reconnecting to your chats", "चैट से फिर जुड़ रहे हैं")
                  : searchQuery
                    ? tx("No matching conversations", "कोई मिलती-जुलती चैट नहीं मिली")
                    : filterTab === "open"
                      ? tx("No open chats", "कोई खुली चैट नहीं है")
                    : filterTab === "unread"
                      ? tx("No unread conversations", "कोई अनपढ़ी चैट नहीं है")
                      : filterTab === "closed"
                        ? tx("No closed deals yet", "अभी कोई बंद डील नहीं है")
                      : user?.role === "admin"
                        ? tx("No conversations yet", "अभी कोई बातचीत नहीं है")
                        : tx("Start a conversation", "बातचीत शुरू करें")}
              </Text>
              <Text style={styles.emptySubtitle}>
                {!rows
                  ? tx("Your inbox will refresh automatically.", "आपका इनबॉक्स अपने आप ताज़ा होगा।")
                  : searchQuery
                    ? tx("Try another search or filter.", "दूसरा शब्द या फ़िल्टर आज़माएं।")
                    : filterTab === "open"
                      ? tx("Ongoing enquiries and active deals will appear here.", "चल रही पूछताछ और सक्रिय डील यहाँ दिखाई देंगी।")
                      : filterTab === "closed"
                        ? tx("Completed sales and closed deals will appear here.", "पूरी हो चुकी बिक्री और बंद डील यहाँ दिखाई देंगी।")
                        : filterTab !== "all"
                          ? tx("Try another search or filter.", "दूसरा शब्द या फ़िल्टर आज़माएं।")
                    : user?.role === "admin"
                      ? tx("Property enquiries you can access will appear in this inbox.", "प्रॉपर्टी से जुड़ी पूछताछ यहाँ दिखाई देंगी।")
                      : tx("Open a verified property and contact its assigned team.", "कोई सत्यापित प्रॉपर्टी खोलें और उसकी टीम से बात करें।")}
              </Text>
              {!rows && <Pressable accessibilityRole="button" onPress={handleRefresh}><Text style={styles.emptySubtitle}>{tx("Retry now", "अभी फिर कोशिश करें")}</Text></Pressable>}
            </View>
          }
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: C.bg,
  },
  filterWrap: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  filterButton: {
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: C.line,
  },
  filterButtonActive: {
    backgroundColor: C.ink,
    borderColor: C.ink,
  },
  filterButtonText: {
    fontFamily: "ManropeBold",
    fontSize: 13,
    color: C.ink,
    fontWeight: "700",
  },
  filterButtonTextActive: {
    color: "#FFFFFF",
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  threadCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.line,
    paddingLeft: 13,
    paddingRight: 9,
    paddingVertical: 12,
    shadowColor: C.ink,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  threadAvatarColumn: {
    alignSelf: "stretch",
    justifyContent: "center",
    paddingRight: 11,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderColor: C.line,
  },
  threadAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: C.sunSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  threadAvatarText: {
    fontFamily: "ManropeExtraBold",
    fontSize: 20,
    color: C.ink,
    fontWeight: "800",
  },
  threadUnreadDot: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: 11,
    height: 11,
    borderWidth: 2,
    borderColor: "#FFFFFF",
    borderRadius: 6,
    backgroundColor: C.green,
  },
  threadCopy: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  threadNameRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 5,
  },
  threadName: {
    flexShrink: 1,
    fontFamily: "ManropeExtraBold",
    fontSize: 15,
    color: C.ink,
    fontWeight: "800",
  },
  threadRole: {
    borderRadius: 12,
    backgroundColor: "#E3F5E9",
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  threadRoleText: {
    color: C.green,
    fontFamily: "ManropeBold",
    fontSize: 10,
    fontWeight: "700",
  },
  closedBadge: {
    borderRadius: 12,
    backgroundColor: "#E7EDF8",
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  closedBadgeText: {
    color: "#304F7D",
    fontFamily: "ManropeBold",
    fontSize: 10,
    fontWeight: "700",
  },
  soldBadge: {
    backgroundColor: C.sunSoft,
  },
  soldBadgeText: {
    color: "#705213",
  },
  threadListing: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  threadListingText: {
    flexShrink: 1,
    fontFamily: "ManropeBold",
    fontSize: 12,
    color: C.muted,
  },
  threadPreview: {
    fontFamily: "Manrope_400Regular",
    fontSize: 12,
    color: C.ink,
  },
  threadMeta: {
    flexDirection: "column",
    alignItems: "flex-end",
    gap: 6,
  },
  threadTime: {
    fontFamily: "Manrope_400Regular",
    fontSize: 10,
    color: C.muted,
  },
  threadCount: {
    minHeight: 20,
    minWidth: 20,
    paddingHorizontal: 4,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: C.sun,
  },
  threadCountText: {
    fontFamily: "ManropeExtraBold",
    fontSize: 11,
    lineHeight: 14,
    includeFontPadding: false,
    textAlign: "center",
    color: C.ink,
    fontWeight: "800",
  },
  threadCountDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: C.sun,
  },
  centerContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyContainer: {
    paddingVertical: 60,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 30,
  },
  illustratedEmpty: { paddingVertical: 20 },
  emptyTitle: {
    fontSize: 17,
    fontWeight: "600",
    color: C.ink,
    fontFamily: "ManropeBold",
    marginTop: 14,
  },
  emptySubtitle: {
    fontSize: 14,
    color: C.muted,
    textAlign: "center",
    marginTop: 6,
    lineHeight: 20,
    fontFamily: "Manrope_400Regular",
  },
});
