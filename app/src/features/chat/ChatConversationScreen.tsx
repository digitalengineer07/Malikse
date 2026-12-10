import { onLiveEvent } from "../../services/realtime";
import { CryptoDigestAlgorithm, digestStringAsync, randomUUID } from "expo-crypto";
import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  ActivityIndicator,
  AppState,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MaterialIcons } from "@expo/vector-icons";
import { useIsFocused, useRouter } from "expo-router";
import { useAuthStore } from "../../store/authStore";
import { readLiveChatNotifications, scheduleNotificationCount, useNotificationStore } from "../../store/notificationStore";
import { chatApi, transcriptRetryAt } from "./chatApi";
import { outboxFor } from "./chatDelivery";
import { ChatBubble } from "./ChatBubble";
import type { ChatConversation, ChatMessage, MessagePageResponse } from "./chatTypes";
import { localizeDealStatus, tx as localizeTx, useL } from "../../i18n/localize";
import { useLanguageStore } from "../../store/languageStore";
import { dealService } from "../../services/dealService";
import { userService } from "../../services/userService";
import type { Deal } from "../../types/deal.types";
import { UserProfileModal } from "../../../components/UserProfileModal";
import { websiteUrl } from "../../utils/websiteUrl";

interface ChatConversationScreenProps {
  inquiryId: string;
  onBack: () => void;
}

const C = {
  ink: "#14263E",
  sun: "#FCC61C",
  sunSoft: "#FBF2C0",
  blue: "#0A45B5",
  bg: "#F4F8FF",
  line: "#E2ECF8",
  muted: "#5D7089",
};

type ConversationSnapshot = {
  conversation: ChatConversation | null;
  messages: ChatMessage[];
  nextBefore: number | null;
  live: NonNullable<MessagePageResponse["live"]>;
};
const recentConversations = new Map<string, ConversationSnapshot>();
useAuthStore.subscribe((state, previous) => {
  if (state.user?.id !== previous.user?.id) recentConversations.clear();
});

function getParticipantId(party: any): string {
  if (!party) return "";
  return typeof party === "object" ? String(party._id || "") : String(party);
}

function mergeTranscriptMessages(
  priorMessages: ChatMessage[],
  incomingMessages: ChatMessage[],
  convData: ChatConversation | null,
  includeInitial: boolean,
): ChatMessage[] {
  const serverList = [...incomingMessages];
  if (includeInitial && convData && convData.message) {
    const hasInitialInList = serverList.some(
      (m) => m.text === convData.message && m.createdAt === convData.createdAt
    );
    if (!hasInitialInList) {
      serverList.unshift({
        _id: `initial_${convData._id}`,
        senderId: getParticipantId(convData.buyerId),
        text: convData.message,
        createdAt: convData.createdAt,
      });
    }
  }
  const combined = [...serverList];
  for (const opt of priorMessages) {
    if (!combined.some((m) => m._id === opt._id)) {
      combined.push(opt);
    }
  }
  combined.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  return combined.reverse();
}

function formatLocationPart(value: unknown): string {
  return typeof value === "string" && value.trim()
    ? value.trim().toLocaleLowerCase().replace(/(^|[\s-])\p{L}/gu, (start) => start.toLocaleUpperCase())
    : "";
}

export const ChatConversationScreen: React.FC<ChatConversationScreenProps> = ({
  inquiryId,
  onBack,
}) => {
  const { language, tx } = useL();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);
  const currentUserId = user?.id || "";
  const focused = useIsFocused();
  const box = outboxFor(currentUserId);
  const pending = useSyncExternalStore(box.subscribe, box.snapshot, box.snapshot);

  // State
  const cacheKey = `${currentUserId}:${inquiryId}`;
  const [cached] = useState(() => recentConversations.get(cacheKey));
  const [conversation, setConversation] = useState<ChatConversation | null>(cached?.conversation ?? null);
  const summaryRef = useRef(conversation);
  const [messages, setMessages] = useState<ChatMessage[]>(cached?.messages ?? []);
  const [nextBefore, setNextBefore] = useState<number | null>(cached?.nextBefore ?? null);
  const [loading, setLoading] = useState(!cached);
  const [accessLost, setAccessLost] = useState(false);
  const liveState = useRef<MessagePageResponse["live"]>(cached?.live);
  const [loadingEarlier, setLoadingEarlier] = useState<boolean>(false);
  const [historyError, setHistoryError] = useState("");
  const [transcriptError, setTranscriptError] = useState("");
  const [text, setText] = useState<string>("");
  const [sending, setSending] = useState<boolean>(false);
  const [resolvedDeal, setResolvedDeal] = useState<{ scope: string; id: string } | null>(null);
  const [dealState, setDealState] = useState<Deal | null>(null);
  const [dealLoadedId, setDealLoadedId] = useState<string | null>(null);
  const [dealBusy, setDealBusy] = useState(false);
  const [confirmDealId, setConfirmDealId] = useState<string | null>(null);
  const [dealErrorState, setDealErrorState] = useState<{ scope: string; message: string } | null>(null);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [menuScope, setMenuScope] = useState<string | null>(null);
  const [headerHeight, setHeaderHeight] = useState(0);
  const menuOpen = menuScope === inquiryId;
  const setMenuOpen = (open: boolean) => setMenuScope(open ? inquiryId : null);
  const unreadNotifications = useNotificationStore(state => state.userId === user?.id ? state.unread : 0);
  const [blockInfo, setBlockInfo] = useState<{ scope: string; peerId?: string | null; blockedByMe?: boolean; blockedByPeer?: boolean }>({ scope: "" });
  const [blockModalOpen, setBlockModalOpen] = useState(false);
  const [blockBusy, setBlockBusy] = useState(false);
  const [revealedBlockedScope, setRevealedBlockedScope] = useState<string | null>(null);
  const showBlockedHistory = revealedBlockedScope === cacheKey;
  const [termsBusy, setTermsBusy] = useState(false);
  const [termsModalOpen, setTermsModalOpen] = useState(false);
  const [termsLinkError, setTermsLinkError] = useState("");
  const historyLoaded = useRef(Boolean(cached));
  const paging = useRef(false);
  useEffect(() => {
    const live = liveState.current;
    if (accessLost || !messages.length || !live || useAuthStore.getState().user?.id !== currentUserId) return;
    recentConversations.delete(cacheKey);
    recentConversations.set(cacheKey, { conversation, messages, nextBefore, live });
    if (recentConversations.size > 4) recentConversations.delete(recentConversations.keys().next().value!);
  }, [accessLost, cacheKey, conversation, currentUserId, messages, nextBefore]);
  const visibleMessages = useMemo(() => {
    if (accessLost) return [];
    const confirmed = new Set(messages.map(message => message._id));
    const queued: ChatMessage[] = pending.filter(row => row.thread === inquiryId && !confirmed.has(row.id))
      .map(row => ({ _id: row.id, clientTempId: row.key, text: row.text, createdAt: row.createdAt,
        senderId: currentUserId, sending: !row.failure, sendError: Boolean(row.failure), failureReason: row.failure }));
    return [...queued.reverse(), ...messages].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }, [accessLost, pending, messages, inquiryId, currentUserId]);
  useEffect(() => box.onDelivered((thread, saved) => {
    if (thread === inquiryId) setMessages(prev => [saved, ...prev.filter(m => m._id !== saved._id)]);
  }), [inquiryId, box]);


  const flatListRef = useRef<FlatList<ChatMessage>>(null);
  const sendLock = useRef<boolean>(false);
  const summaryFresh = useRef(false);
  const [composerError, setComposerError] = useState("");
  const unreadClearedThrough = useRef<string>("");
  const ownReadThrough = useRef(0);

  // 1. Initial Load & Refresh
  const loadMessages = useCallback(async (signal: AbortSignal) => {
    const previous = liveState.current;
    try {
      if (!summaryFresh.current) {
        const summary = await chatApi.getConversation(inquiryId);
        if (signal.aborted) return;
        summaryFresh.current = true;
        summaryRef.current = summary;
        setConversation(summary);
        setBlockInfo((prev) => ({
          scope: cacheKey,
          peerId: summary.peerId ?? prev.peerId,
          blockedByMe: summary.blockedByMe ?? prev.blockedByMe,
          blockedByPeer: summary.blockedByPeer ?? prev.blockedByPeer,
        }));
      }
      const msgData = await chatApi.getMessages(inquiryId, undefined, { since: previous?.count,
        signal });
      if (signal.aborted) return;
      setTranscriptError("");
      liveState.current = msgData.live;
      const convData = summaryRef.current;

      if (msgData) {
        setBlockInfo({
          scope: cacheKey,
          peerId: msgData.peerId ?? summaryRef.current?.peerId,
          blockedByMe: msgData.blockedByMe,
          blockedByPeer: msgData.blockedByPeer,
        });
        if (msgData.ownReadAt) ownReadThrough.current = Math.max(ownReadThrough.current, Date.parse(msgData.ownReadAt));
        if (!historyLoaded.current && (!previous || !msgData.live)) setNextBefore(msgData.nextBefore);
        void box.reconcile(inquiryId, msgData.messages).catch(() => {});

        if (msgData.propertyStatus === "sold" || msgData.inquiryStatus === "rejected") {
          setConversation((prev) => {
            if (!prev) return prev;
            const nextStatus = msgData.inquiryStatus === "rejected" ? "rejected" : prev.status;
            const nextPropStatus = msgData.propertyStatus || prev.propertyId?.status;
            if (prev.status === nextStatus && prev.propertyId?.status === nextPropStatus) return prev;
            const next = {
              ...prev,
              status: nextStatus as ChatConversation["status"],
              propertyId: prev.propertyId ? { ...prev.propertyId, status: nextPropStatus } : prev.propertyId,
            };
            summaryRef.current = next;
            return next;
          });
        }

        setMessages((prev) =>
          mergeTranscriptMessages(prev, msgData.messages, convData, msgData.nextBefore == null)
        );
      }
      return msgData.live;
    } catch (err: any) {
      if (signal.aborted) return;
      if ([401, 403, 404].includes(err.response?.status)) {
        recentConversations.delete(cacheKey);
        setAccessLost(true);
        setConversation(null);
        setMessages([]);
        setNextBefore(null);
        setTranscriptError(localizeTx(useLanguageStore.getState().language, "This conversation is unavailable. Return to Chats and open it again.", "यह बातचीत अभी उपलब्ध नहीं है। चैट सूची पर लौटकर फिर से खोलें।"));
        return;
      }
      setTranscriptError(localizeTx(useLanguageStore.getState().language, "Could not refresh messages. Retrying automatically.", "संदेश अपडेट नहीं हो सके। अपने आप फिर कोशिश हो रही है।"));
      throw err;
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [inquiryId, box, cacheKey]);

  // Synchronize on events, resume, and failures; never poll a healthy idle chat.
  useEffect(() => {
    if (!inquiryId || !currentUserId || !focused || accessLost) return;
    let mounted = true;
    let running = false;
    let dirty = false;
    let retryAt = 0;
    let failures = 0;
    let controller: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const active = () => mounted && (AppState.currentState == null || AppState.currentState === "active");
    const schedule = () => {
      dirty = true;
      if (running || timer || !active()) return;
      timer = setTimeout(refresh, Math.max(250, retryAt - Date.now(), transcriptRetryAt(inquiryId) - Date.now()));
    };
    async function refresh() {
      timer = undefined;
      if (!active() || running) return;
      running = true; dirty = false;
      controller = new AbortController();
      try {
        const live = await loadMessages(controller.signal);
        failures = 0; retryAt = 0;
        if (live?.more || transcriptRetryAt(inquiryId) > Date.now()) dirty = true;
      } catch {
        retryAt = Date.now() + Math.min(60000, 2000 * 2 ** Math.min(failures++, 5));
        dirty = true;
      } finally { running = false; if (dirty) schedule(); }
    }
    const stop = onLiveEvent(event => {
      if (event.type === "sync" || event.target?.kind === "deal" || event.target?.kind === "property"
        || event.target?.id === inquiryId) {
        summaryFresh.current = false;
        schedule();
      }
    });
    const app = AppState.addEventListener("change", state => {
      if (state !== "active") { controller?.abort(); clearTimeout(timer); timer = undefined; }
      else { summaryFresh.current = false; schedule(); }
    });
    schedule();
    return () => { mounted = false; stop(); controller?.abort(); clearTimeout(timer); app.remove(); };
  }, [inquiryId, currentUserId, loadMessages, focused, accessLost]);

  // 3. Clear this user's unread state (no peer receipts).
  useEffect(() => {
    if (!focused || !messages.length || !conversation || !currentUserId) return;

    const latestIncoming = messages.find((m) => {
      const sender = getParticipantId(m.senderId);
      return sender && sender !== currentUserId;
    });

    if (latestIncoming && Date.parse(latestIncoming.createdAt) > ownReadThrough.current) {
      const readKey = `${inquiryId}_${latestIncoming.createdAt}`;
      if (unreadClearedThrough.current !== readKey) {
        const timer = setTimeout(() => {
          if (AppState.currentState !== "active") return;
          unreadClearedThrough.current = readKey;
          chatApi.markRead(inquiryId, latestIncoming.createdAt)
            .then(() => {
              ownReadThrough.current = Math.max(ownReadThrough.current, Date.parse(latestIncoming.createdAt));
              readLiveChatNotifications(inquiryId, latestIncoming.createdAt);
              scheduleNotificationCount();
            })
            .catch(() => { if (unreadClearedThrough.current === readKey) unreadClearedThrough.current = ""; });
        }, 1500);
        return () => clearTimeout(timer);
      }
    }
  }, [messages, conversation, currentUserId, inquiryId, focused]);

  // 4. Pagination
  const handleLoadEarlier = async () => {
    if (nextBefore == null || paging.current || !inquiryId) return;
    if (Date.now() < transcriptRetryAt(inquiryId)) {
      setHistoryError(tx("Chat updates are temporarily limited. Try again shortly.", "चैट अपडेट अभी सीमित हैं। थोड़ी देर में फिर कोशिश करें।"));
      return;
    }
    paging.current = true;
    setLoadingEarlier(true);
    setHistoryError("");

    try {
      const olderData = await chatApi.getMessages(inquiryId, nextBefore);
      historyLoaded.current = true;
      if (olderData && olderData.messages.length > 0) {
        setNextBefore(olderData.nextBefore);
        setMessages((prev) => {
          const existingIds = new Set(prev.map((m) => m._id));
          const newOlder = olderData.messages.filter((m) => !existingIds.has(m._id));
          const summary = summaryRef.current;
          if (olderData.nextBefore == null && summary?.message && !existingIds.has(`initial_${summary._id}`) &&
              ![...prev, ...newOlder].some(m => m.text === summary.message && m.createdAt === summary.createdAt)) {
            newOlder.unshift({
              _id: `initial_${summary._id}`, senderId: getParticipantId(summary.buyerId),
              text: summary.message, createdAt: summary.createdAt,
            });
          }
          return [...prev, ...newOlder.reverse()];
        });
      } else {
        setNextBefore(null);
      }
    } catch {
      setHistoryError(tx("Could not load older messages. Try again.", "पुराने संदेश लोड नहीं हो सके। फिर कोशिश करें।"));
    } finally {
      paging.current = false;
      setLoadingEarlier(false);
    }
  };

  const handleSend = async () => {
    const draft = text.trim();
    if (!draft || sendLock.current) return;
    sendLock.current = true;
    setSending(true);
    setComposerError("");
    try {
      const key = randomUUID();
      const id = (await digestStringAsync(CryptoDigestAlgorithm.SHA256,
        [inquiryId, currentUserId, key].join("/"))).slice(0, 24);
      await box.enqueue({ id, key, thread: inquiryId, text: draft, createdAt: new Date().toISOString(), attempts: 0, retryAt: 0 });
      setText(current => current.trim() === draft ? "" : current);
    } catch {
      setComposerError(tx("Could not save the message on this device. Your draft is still here.", "संदेश फ़ोन पर सेव नहीं हो सका। आपका लिखा हुआ संदेश यहीं सुरक्षित है।"));
    } finally {
      sendLock.current = false;
      setSending(false);
    }
  };

  // Header Details
  const isBuyer = getParticipantId(conversation?.buyerId) === currentUserId;
  const isStaffViewer = ["advisor", "verifier", "admin"].includes(user?.role || "");
  const isAssignedStaff = Boolean(
    conversation &&
      !isBuyer &&
      (getParticipantId(conversation.staffId) === currentUserId || user?.role === "admin")
  );
  const otherParty = isBuyer ? conversation?.staffId : conversation?.buyerId;
  const otherPartyId = getParticipantId(otherParty) || (blockInfo.scope === cacheKey ? blockInfo.peerId || "" : "");
  const isBlockedByMe = Boolean(
    (blockInfo.scope === cacheKey && blockInfo.blockedByMe) ||
      (otherPartyId && user?.blockedUserIds?.includes(otherPartyId))
  );
  const isBlockedByPeer = Boolean(blockInfo.scope === cacheKey && blockInfo.blockedByPeer);
  const conversationBlocked = isBlockedByMe || isBlockedByPeer;
  const needsTermsAcceptance = Boolean(user?.role === "user" && !user?.termsAcceptedAt);

  const handleToggleBlock = async () => {
    if (!otherPartyId || blockBusy) return;
    setBlockBusy(true);
    setComposerError("");
    try {
      if (isBlockedByMe) {
        await userService.unblockUser(otherPartyId);
        setBlockInfo((prev) => ({ ...prev, scope: cacheKey, blockedByMe: false }));
      } else {
        await userService.blockUser(otherPartyId);
        setBlockInfo((prev) => ({ ...prev, scope: cacheKey, blockedByMe: true }));
      }
      setBlockModalOpen(false);
    } catch (err: any) {
      setComposerError(
        err?.response?.status === 404
          ? tx(
              "Blocking requires the updated server deployment. Deploy server/ or connect to the updated API and try again.",
              "यूज़र ब्लॉक करने के लिए नया सर्वर अपडेट ज़रूरी है। कृपया अपडेटेड सर्वर से कनेक्ट करें।"
            )
          : err?.response?.data?.message ||
            tx("Could not update block status. Please try again.", "ब्लॉक स्थिति अपडेट नहीं हो सकी। कृपया फिर कोशिश करें।")
      );
    } finally {
      setBlockBusy(false);
    }
  };

  const handleAcceptTerms = async () => {
    if (termsBusy) return;
    setTermsBusy(true);
    setComposerError("");
    try {
      await userService.acceptTerms();
      setTermsModalOpen(false);
    } catch (err: any) {
      setComposerError(
        err?.response?.status === 404
          ? tx("Terms service endpoint is unavailable on this server. Update the server deployment and retry.", "इस सर्वर पर नियम स्वीकार सेवा उपलब्ध नहीं है। कृपया सर्वर अपडेट करें।")
          : err?.response?.data?.message ||
            tx("Could not record terms acceptance. Please retry.", "नियम स्वीकार सुरक्षित नहीं हो सके। कृपया फिर कोशिश करें।")
      );
    } finally {
      setTermsBusy(false);
    }
  };
  const otherPartyObj = typeof otherParty === "object" ? otherParty : null;
  const participantName =
    (typeof otherParty === "object" && otherParty?.name?.trim()) ||
    (isBuyer ? tx("Property Advisor", "प्रॉपर्टी एडवाइज़र") : tx("Buyer", "खरीदार"));
  const participantInitials = participantName.trim().split(/\s+/).slice(0, 2)
    .map((part: string) => Array.from(part)[0]).join("").toLocaleUpperCase();
  const propertyTitle = formatLocationPart(conversation?.propertyId?.title);
  const directDealId = conversation?.dealId
    ? typeof conversation.dealId === "object"
      ? conversation.dealId._id
      : conversation.dealId
    : null;
  const resolvedDealId = resolvedDeal?.scope === cacheKey ? resolvedDeal.id : null;
  const dealId = directDealId || resolvedDealId;
  const deal = dealState && (dealState._id || dealState.id) === dealId ? dealState : null;
  const confirmMarkSold = Boolean(dealId && confirmDealId === dealId);
  const dealLoading = Boolean(dealId && isAssignedStaff && !deal && dealLoadedId !== dealId);
  const dealError = dealErrorState?.scope === cacheKey ? dealErrorState.message : "";
  const setDealError = (message: string) =>
    setDealErrorState(message ? { scope: cacheKey, message } : null);
  const isOffer = Boolean(dealId || conversation?.dealId) || typeof conversation?.offerAmount === "number";
  const dealPropertyStatus = typeof deal?.propertyId === "object" ? deal.propertyId?.status : undefined;
  const isSold =
    conversation?.propertyId?.status === "sold" ||
    dealPropertyStatus === "sold" ||
    deal?.status === "completed";
  const lastProposal = deal?.history
    ?.filter((entry) => ["offered", "countered"].includes(entry.status))
    .at(-1);
  const ownProposal = Boolean(lastProposal?.actorId && String(lastProposal.actorId) === currentUserId);
  const conversationPropertyId = conversation?.propertyId?._id || "";
  const conversationBuyerId = getParticipantId(conversation?.buyerId);

  useEffect(() => {
    if (!focused || accessLost || !isAssignedStaff || directDealId || !conversationPropertyId || !conversationBuyerId) {
      return;
    }
    let cancelled = false;
    dealService
      .findDealForInquiry(conversationPropertyId, conversationBuyerId)
      .then((found) => {
        if (cancelled || !found) return;
        const id = found._id || found.id || null;
        if (id) setResolvedDeal({ scope: cacheKey, id });
        setDealState(found);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [focused, accessLost, isAssignedStaff, directDealId, conversationPropertyId, conversationBuyerId, cacheKey]);

  useEffect(() => {
    if (!dealId || !focused || accessLost) return;
    let cancelled = false;
    dealService
      .getDeal(dealId)
      .then((fresh) => {
        if (cancelled) return;
        setDealState(fresh);
        setDealLoadedId(dealId);
        if (!["accepted", "token_paid"].includes(fresh.status)) {
          setConfirmDealId((curr) => (curr === dealId ? null : curr));
        }
        const freshPropStatus = typeof fresh.propertyId === "object" ? fresh.propertyId?.status : undefined;
        if (fresh.status === "completed" || freshPropStatus === "sold") {
          setConversation((prev) => {
            if (!prev?.propertyId || prev.propertyId.status === "sold") return prev;
            const next = { ...prev, propertyId: { ...prev.propertyId, status: "sold" } };
            summaryRef.current = next;
            return next;
          });
        }
      })
      .catch(() => {
        if (!cancelled) setDealLoadedId(dealId);
      });
    return () => {
      cancelled = true;
    };
  }, [dealId, focused, accessLost]);

  const mergeDealUpdate = (updated: Deal) => {
    setDealState((prev) => ({
      ...(prev || {}),
      ...updated,
      propertyId: prev?.propertyId ?? updated.propertyId,
      buyerId: prev?.buyerId ?? updated.buyerId,
      staffId: prev?.staffId ?? updated.staffId,
    }));
  };

  const handleCloseDeal = async () => {
    if (dealBusy || !isAssignedStaff || isSold) return;
    setDealError("");
    if (dealId && deal && ["accepted", "token_paid"].includes(deal.status)) {
      setConfirmDealId(dealId);
      return;
    }
    if (dealId && deal && deal.status !== "offered" && !(deal.status === "countered" && !ownProposal)) return;
    setDealBusy(true);
    try {
      if (!dealId) {
        const { deal: nextDeal, inquiry: updatedInquiry } = await chatApi.closeDeal(inquiryId);
        const nextId =
          nextDeal._id ||
          nextDeal.id ||
          (typeof updatedInquiry?.dealId === "object" ? updatedInquiry.dealId._id : updatedInquiry?.dealId) ||
          null;
        if (nextId) {
          setResolvedDeal({ scope: cacheKey, id: nextId });
          setDealLoadedId(nextId);
          setConfirmDealId(nextId);
        }
        setDealState(nextDeal);
        if (updatedInquiry) {
          summaryRef.current = updatedInquiry;
          setConversation(updatedInquiry);
        }
      } else {
        const updated = await dealService.updateDealStatus(dealId, "accepted");
        mergeDealUpdate(updated);
        setConfirmDealId(dealId);
        void chatApi.getConversation(inquiryId).then((summary) => {
          summaryRef.current = summary;
          setConversation(summary);
        }).catch(() => {});
      }
    } catch (err: any) {
      if (err?.response?.status === 404 && !dealId) {
        setDealError(
          tx(
            "Backend update required to close an enquiry without an offer. Restart/deploy the server or ask the buyer to send an offer.",
            "बिना ऑफ़र वाली पूछताछ बंद करने के लिए बैकएंड सर्वर अपडेट/रीस्टार्ट करें या खरीदार से ऑफ़र भेजने को कहें।"
          )
        );
      } else {
        setDealError(
          err?.response?.data?.message ||
            err?.response?.data?.error ||
            tx("Could not close the deal. Please try again.", "डील बंद नहीं हो सकी। कृपया फिर कोशिश करें।")
        );
      }
      if (dealId) {
        void dealService.getDeal(dealId).then((fresh) => setDealState(fresh)).catch(() => {});
      }
    } finally {
      setDealBusy(false);
    }
  };

  const handleMarkPropertySold = async () => {
    if (!dealId || !deal || dealBusy) return;
    setDealBusy(true);
    setDealError("");
    try {
      const updated = await dealService.updateDealStatus(dealId, "completed");
      mergeDealUpdate(updated);
      setConfirmDealId(null);
      setConversation((prev) => {
        if (!prev) return prev;
        const next = {
          ...prev,
          propertyId: prev.propertyId ? { ...prev.propertyId, status: "sold" } : prev.propertyId,
        };
        summaryRef.current = next;
        return next;
      });
      void chatApi.getConversation(inquiryId).then((summary) => {
        summaryRef.current = summary;
        setConversation(summary);
      }).catch(() => {});
      void chatApi.getMessages(inquiryId).then((page) => {
        if (page.live) liveState.current = page.live;
        setMessages((prev) =>
          mergeTranscriptMessages(prev, page.messages, summaryRef.current, page.nextBefore == null)
        );
      }).catch(() => {});
    } catch (err: any) {
      setDealError(
        err?.response?.data?.message ||
          err?.response?.data?.error ||
          tx("Could not mark property sold. Please try again.", "प्रॉपर्टी को बिका हुआ चिह्नित नहीं किया जा सका। कृपया फिर कोशिश करें।")
      );
    } finally {
      setDealBusy(false);
    }
  };

  return (
    <View style={styles.screen}>
      <View
        style={[styles.conversationHeader, { paddingTop: insets.top + 6 }]}
        onLayout={(event) => {
          const nextHeight = Math.round(event.nativeEvent.layout.height);
          if (nextHeight > 0 && nextHeight !== headerHeight) {
            setHeaderHeight(nextHeight);
          }
        }}
      >
        <View style={styles.conversationHeaderRow}>
          <Pressable accessibilityRole="button" accessibilityLabel={tx("Back to messages", "संदेशों पर लौटें")}
            style={styles.conversationBack} onPress={onBack}>
            <MaterialIcons name="arrow-back" size={20} color="#FFFFFF" />
          </Pressable>
          <Pressable style={styles.headerProfile}
            accessibilityRole={isStaffViewer && otherPartyId ? "button" : undefined}
            accessibilityLabel={isStaffViewer && otherPartyId ? tx("View customer details", "ग्राहक की जानकारी देखें") : undefined}
            disabled={!isStaffViewer || !otherPartyId}
            onPress={() => setProfileModalOpen(true)}>
            <View style={styles.headerAvatar} accessible={false}>
              <Text style={styles.chatIdentityInitials}>{participantInitials}</Text>
            </View>
            <Text accessibilityRole="header" style={styles.chatIdentityName} numberOfLines={1} ellipsizeMode="tail">
              {participantName || tx("Conversation", "बातचीत")}
            </Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={tx("Chat menu", "चैट मेन्यू")}
            accessibilityState={{ expanded: menuOpen }} style={styles.conversationBack} onPress={() => setMenuOpen(true)}>
            <MaterialIcons name="more-vert" size={24} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>
      <Modal visible={menuOpen} transparent statusBarTranslucent animationType="fade" onRequestClose={() => setMenuOpen(false)}>
        <View style={styles.menuOverlay}>
          <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button"
            accessibilityLabel={tx("Close menu", "मेन्यू बंद करें")} onPress={() => setMenuOpen(false)} />
          <View
            pointerEvents="box-none"
            style={[
              styles.menuAnchorContainer,
              { paddingTop: Math.max(8, (headerHeight || insets.top + 62) - 8) },
            ]}
          >
            <View accessibilityViewIsModal style={styles.chatMenu}>
              <View style={styles.menuHeading}>
                <View style={styles.menuHeadingCopy}>
                  <Text style={styles.menuHeadingTitle}>{tx("Chat options", "चैट विकल्प")}</Text>
                  {!!conversation && (
                    <Text style={styles.menuContext} numberOfLines={1}>
                      {[isOffer ? tx("Offer", "ऑफ़र") : tx("Enquiry", "पूछताछ"), propertyTitle].filter(Boolean).join(" · ")}
                    </Text>
                  )}
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel={tx("Close menu", "मेन्यू बंद करें")}
                  style={({ pressed }) => [styles.menuCloseButton, pressed && { opacity: 0.7 }]} onPress={() => setMenuOpen(false)}>
                  <MaterialIcons name="close" size={17} color={C.ink} />
                </Pressable>
              </View>
              <View style={styles.menuDivider} />
              <View style={styles.menuList}>
                {Boolean(isStaffViewer && otherPartyId) && (
                  <Pressable
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.menuItem, pressed && styles.menuItemPressed]}
                    onPress={() => { setMenuOpen(false); setProfileModalOpen(true); }}
                  >
                    <View style={[styles.menuIconChip, { backgroundColor: "#EAF2FF" }]}>
                      <MaterialIcons name="person-outline" size={18} color={C.blue} />
                    </View>
                    <Text style={styles.menuText}>{tx("View profile", "प्रोफ़ाइल देखें")}</Text>
                  </Pressable>
                )}
                {Boolean(conversation && user?.role !== "admin" && otherPartyId) && (
                  <Pressable
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.menuItem, pressed && styles.menuItemPressed]}
                    disabled={blockBusy}
                    accessibilityState={{ disabled: blockBusy }}
                    onPress={() => {
                      setMenuOpen(false);
                      if (isBlockedByMe) void handleToggleBlock();
                      else setBlockModalOpen(true);
                    }}
                  >
                    <View style={[styles.menuIconChip, { backgroundColor: isBlockedByMe ? "#ECFDF5" : "#FEE2E2" }]}>
                      <MaterialIcons name={isBlockedByMe ? "lock-open" : "block"} size={18} color={isBlockedByMe ? "#047857" : "#B91C1C"} />
                    </View>
                    <Text style={[styles.menuText, !isBlockedByMe && { color: "#B91C1C" }]}>
                      {isBlockedByMe ? tx("Unblock user", "यूज़र अनब्लॉक करें") : tx("Block user", "यूज़र ब्लॉक करें")}
                    </Text>
                  </Pressable>
                )}
                {Boolean(conversation && user?.role !== "admin") && (
                  <Pressable
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.menuItem, pressed && styles.menuItemPressed]}
                    onPress={() => {
                      setMenuOpen(false);
                      router.push({ pathname: "/support", params: { referenceKind: "conversation", referenceId: inquiryId } });
                    }}
                  >
                    <View style={[styles.menuIconChip, { backgroundColor: "#F1F5F9" }]}>
                      <MaterialIcons name="flag" size={18} color={C.ink} />
                    </View>
                    <Text style={styles.menuText}>{tx("Report conversation", "बातचीत रिपोर्ट करें")}</Text>
                  </Pressable>
                )}
                {!!user?.id && (
                  <Pressable
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.menuItem, pressed && styles.menuItemPressed]}
                    onPress={() => { setMenuOpen(false); router.navigate("/notifications"); }}
                  >
                    <View style={[styles.menuIconChip, { backgroundColor: "#FEF3C7" }]}>
                      <MaterialIcons name="notifications-none" size={18} color="#B45309" />
                    </View>
                    <Text style={styles.menuText}>{tx("Notifications", "सूचनाएं")}</Text>
                    {unreadNotifications > 0 && (
                      <View style={styles.menuCountPill}>
                        <Text style={styles.menuCountText}>{unreadNotifications > 99 ? "99+" : unreadNotifications}</Text>
                      </View>
                    )}
                  </Pressable>
                )}
              </View>
            </View>
          </View>
        </View>
      </Modal>

      {/* Main Chat Canvas with Floating Watermark */}
      <View style={styles.chatBody}>
        {/* Previous Conversation Watermark */}
        <View pointerEvents="none" accessible={false} style={styles.conversationWatermark}>
          <Image
            source={require("../../../assets/images/conversation_watermark.png")}
            resizeMode="contain"
            style={styles.conversationWatermarkImage}
          />
        </View>

        {/* Offer & Deal Action Buttons */}
        {Boolean(dealId || (isAssignedStaff && !isSold)) && (
          <View style={styles.dealBannerRow}>
            <View style={styles.dealActionGroup}>
              {Boolean(dealId) && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={tx("View offer & deal", "ऑफ़र और डील देखें")}
                  style={({ pressed }) => [styles.dealButton, pressed && { opacity: 0.85 }]}
                  onPress={() => router.push(`/deal/${dealId}` as any)}
                >
                  <MaterialIcons name="handshake" size={16} color={C.ink} />
                  <Text style={styles.dealButtonText}>{tx("View offer & deal", "ऑफ़र और डील देखें")}</Text>
                </Pressable>
              )}

              {isAssignedStaff &&
                !isSold &&
                (!dealId ||
                  (deal &&
                    ["offered", "countered", "accepted", "token_paid"].includes(deal.status) &&
                    !(deal.status === "countered" && ownProposal))) && (
                  !confirmMarkSold || !deal || !["accepted", "token_paid"].includes(deal.status) ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={tx("Close deal", "डील बंद करें")}
                      disabled={dealBusy || Boolean(dealId && dealLoading && !deal)}
                      style={({ pressed }) => [styles.closeDealButton, (dealBusy || pressed) && { opacity: 0.8 }]}
                      onPress={() => void handleCloseDeal()}
                    >
                      {dealBusy ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <MaterialIcons name="task-alt" size={16} color="#FFFFFF" />
                      )}
                      <Text style={styles.closeDealButtonText}>{tx("Close deal", "डील बंद करें")}</Text>
                    </Pressable>
                  ) : (
                    <>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={tx("Mark property sold", "प्रॉपर्टी बिका हुआ चिह्नित करें")}
                        disabled={dealBusy}
                        style={({ pressed }) => [styles.markSoldButton, (dealBusy || pressed) && { opacity: 0.8 }]}
                        onPress={() => void handleMarkPropertySold()}
                      >
                        {dealBusy ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                          <MaterialIcons name="sell" size={16} color="#FFFFFF" />
                        )}
                        <Text style={styles.closeDealButtonText}>{tx("Mark property sold", "प्रॉपर्टी बिका हुआ चिह्नित करें")}</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={tx("Cancel", "रद्द करें")}
                        disabled={dealBusy}
                        style={({ pressed }) => [styles.dealCancelButton, pressed && { opacity: 0.8 }]}
                        onPress={() => {
                          setConfirmDealId(null);
                          setDealError("");
                        }}
                      >
                        <Text style={styles.dealButtonText}>{tx("Cancel", "रद्द करें")}</Text>
                      </Pressable>
                    </>
                  )
                )}
            </View>

            {isAssignedStaff && deal !== null && (
              <Text style={styles.dealStatusCaption}>
                {isSold
                  ? deal.status === "completed"
                    ? tx("Deal closed · Property marked sold", "डील बंद · प्रॉपर्टी बिका हुआ चिह्नित")
                    : tx("Property sold · Conversation closed", "प्रॉपर्टी बिक चुकी · बातचीत बंद")
                  : deal.status === "countered" && ownProposal
                    ? tx("Counteroffer sent · Waiting for buyer to accept", "नया प्रस्ताव भेजा गया · खरीदार की मंज़ूरी बाकी है")
                    : ["accepted", "token_paid"].includes(deal.status) && confirmMarkSold
                      ? tx(
                          "Confirm to mark this property sold, close other offers, and lock chat.",
                          "प्रॉपर्टी बिका हुआ चिह्नित करने, बाकी ऑफ़र बंद करने और चैट लॉक करने की पुष्टि करें।"
                        )
                      : `${tx("Deal status:", "डील स्थिति:")} ${localizeDealStatus(deal.status, language)}`}
              </Text>
            )}

            {isAssignedStaff && dealLoading && !deal && (
              <ActivityIndicator size="small" color={C.ink} />
            )}

            {!!dealError && (
              <Text accessibilityRole="alert" style={styles.dealErrorText}>{dealError}</Text>
            )}
          </View>
        )}

        {isBlockedByMe && !showBlockedHistory ? (
          <View style={styles.centerContainer}>
            <View style={{ backgroundColor: "#FEF2F2", borderColor: "#FECACA", borderWidth: 1, borderRadius: 18, padding: 18, margin: 16, maxWidth: 420, gap: 10, alignItems: "center" }}>
              <MaterialIcons name="block" size={32} color="#B91C1C" />
              <Text style={{ fontSize: 16, fontWeight: "800", color: "#991B1B", textAlign: "center" }}>
                {tx(`Messages from ${participantName} are hidden`, `${participantName} के संदेश छिपाए गए हैं`)}
              </Text>
              <Text style={{ fontSize: 13.5, lineHeight: 20, color: "#7F1D1D", textAlign: "center" }}>
                {tx(
                  "You blocked this user. They cannot send you new messages or property inquiries.",
                  "आपने इस यूज़र को ब्लॉक किया है। वे आपको नए संदेश या पूछताछ नहीं भेज सकते।"
                )}
              </Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center", marginTop: 4 }}>
                <Pressable accessibilityRole="button" disabled={blockBusy} onPress={() => void handleToggleBlock()} style={{ paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D1D5DB" }}>
                  <Text style={{ color: C.ink, fontWeight: "700", fontSize: 12 }}>
                    {blockBusy ? tx("Updating…", "अपडेट हो रहा है…") : tx("Unblock user", "यूज़र अनब्लॉक करें")}
                  </Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: "/support", params: { referenceKind: "conversation", referenceId: inquiryId } })} style={{ paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999, backgroundColor: "#B91C1C" }}>
                  <Text style={{ color: "#FFFFFF", fontWeight: "700", fontSize: 12 }}>
                    {tx("Report conversation", "बातचीत रिपोर्ट करें")}
                  </Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => setRevealedBlockedScope(cacheKey)} style={{ paddingHorizontal: 12, paddingVertical: 9 }}>
                  <Text style={{ color: "#7F1D1D", fontWeight: "700", fontSize: 12, textDecorationLine: "underline" }}>
                    {tx("View hidden messages", "पुराने संदेश देखें")}
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        ) : loading && !visibleMessages.length ? (
          <View style={styles.centerContainer}>
            <ActivityIndicator size="large" color={C.blue} />
          </View>
        ) : (
          <FlatList
            ref={flatListRef}
            data={visibleMessages}
            inverted
            keyExtractor={(item) => item._id || item.clientTempId || Math.random().toString()}
            renderItem={({ item }) => {
              const mine = getParticipantId(item.senderId) === currentUserId;
              const isInitialMessage = item._id.startsWith("initial_");
              const bubble = (
                <ChatBubble
                  mine={mine}
                  text={item.text}
                  createdAt={item.createdAt}
                  offer={isInitialMessage ? conversation?.offerAmount : undefined}
                  sending={item.sending}
                  sendError={item.sendError}
                />
              );
              if (!item.sendError) return bubble;
              return (
                <Pressable accessibilityRole="button" onPress={() => void box.retry(item._id).catch(() => setComposerError(tx("Could not queue the retry. Try again.", "फिर से भेजने की कोशिश असफल रही।")))}>
                  {bubble}
                  <Text style={styles.chatSendError}>{item.failureReason ?? tx("Send unconfirmed", "भेजा नहीं जा सका")}. {tx("Tap to retry.", "दोबारा भेजने के लिए टैप करें।")}</Text>
                </Pressable>
              );
            }}
            contentContainerStyle={styles.listContent}
            ListFooterComponent={
              loadingEarlier ? (
                <View style={styles.footerLoader}>
                  <ActivityIndicator size="small" color={C.blue} />
                </View>
              ) : nextBefore != null ? (
                <View style={styles.footerLoader}>
                  {historyError ? <Text accessibilityRole="alert" style={styles.chatSendError}>{historyError}</Text> : null}
                  <Pressable accessibilityRole="button" onPress={handleLoadEarlier}>
                    <Text style={{ color: C.blue, padding: 12 }}>{tx("Load older messages", "पुराने संदेश लोड करें")}</Text>
                  </Pressable>
                </View>
              ) : undefined
            }
          />
        )}
      </View>

      {transcriptError && !visibleMessages.length ? <Text accessibilityRole="alert" style={styles.chatSendError}>{transcriptError}</Text> : null}
      {composerError ? <Text accessibilityRole="alert" style={styles.chatSendError}>{composerError}</Text> : null}

      {/* Sold / Blocked Banners */}
      {isSold && (
        <View style={[styles.soldBanner, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <Text style={styles.soldBannerText}>{tx("This property is sold. Conversation is read-only.", "यह प्रॉपर्टी बिक चुकी है। अब आप केवल पुराने संदेश पढ़ सकते हैं।")}</Text>
        </View>
      )}
      {!isSold && conversationBlocked && (
        <View style={[styles.soldBanner, { backgroundColor: "#FEF2F2", borderTopWidth: 1, borderTopColor: "#FECACA", gap: 8, paddingBottom: Math.max(insets.bottom, 12) }]}>
          <Text style={[styles.soldBannerText, { color: "#991B1B", textAlign: "center" }]}>
            {isBlockedByMe
              ? tx(`You blocked ${participantName}. They cannot send you messages.`, `आपने ${participantName} को ब्लॉक किया है। वे आपको संदेश नहीं भेज सकते।`)
              : tx("Messaging is disabled because a participant blocked interaction.", "प्रतिभागी द्वारा ब्लॉक किए जाने के कारण संदेश भेजना बंद है।")}
          </Text>
          {isBlockedByMe && (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
              <Pressable
                accessibilityRole="button"
                disabled={blockBusy}
                onPress={() => void handleToggleBlock()}
                style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D1D5DB" }}
              >
                <Text style={{ color: C.ink, fontWeight: "700", fontSize: 12 }}>
                  {blockBusy ? tx("Updating…", "अपडेट हो रहा है…") : tx("Unblock user", "यूज़र अनब्लॉक करें")}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push({ pathname: "/support", params: { referenceKind: "conversation", referenceId: inquiryId } })}
                style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: "#B91C1C" }}
              >
                <Text style={{ color: "#FFFFFF", fontWeight: "700", fontSize: 12 }}>
                  {tx("Report conversation", "बातचीत रिपोर्ट करें")}
                </Text>
              </Pressable>
            </View>
          )}
        </View>
      )}

      {/* Enhanced Terms & Messaging Guidelines Gate */}
      {!isSold && !accessLost && !conversationBlocked && needsTermsAcceptance && (
        <View style={[styles.termsDock, { paddingBottom: Math.max(insets.bottom, 14) }]}>
          <View style={styles.termsCard}>
            <View style={styles.termsHeaderRow}>
              <View style={styles.termsIconBadge}>
                <MaterialIcons name="verified-user" size={19} color={C.ink} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.termsTitle}>
                  {tx("Accept Chat Terms & Guidelines", "चैट और उपयोग के नियम स्वीकार करें")}
                </Text>
                <Text style={styles.termsSub}>
                  {tx(
                    "Please review and accept MalikSe's Terms & Conditions and respectful communication rules to continue chatting.",
                    "संदेश भेजना जारी रखने के लिए कृपया MalikSe के नियम एवं शर्तें और सम्मानजनक संवाद दिशानिर्देश स्वीकार करें।"
                  )}
                </Text>
              </View>
            </View>
            <View style={styles.termsActionRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tx("Read Terms & Conditions", "नियम एवं शर्तें पढ़ें")}
                onPress={() => {
                  setTermsLinkError("");
                  setTermsModalOpen(true);
                }}
                style={({ pressed }) => [styles.termsSecondaryBtn, pressed && { opacity: 0.85 }]}
              >
                <MaterialIcons name="description" size={16} color={C.ink} />
                <Text style={styles.termsSecondaryText}>
                  {tx("Read Terms", "नियम पढ़ें")}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tx("Accept Terms & Continue", "नियम स्वीकार करें और आगे बढ़ें")}
                disabled={termsBusy}
                onPress={() => void handleAcceptTerms()}
                style={({ pressed }) => [
                  styles.termsPrimaryBtn,
                  (termsBusy || pressed) && { opacity: 0.85 },
                ]}
              >
                {termsBusy ? (
                  <ActivityIndicator size="small" color={C.ink} />
                ) : (
                  <MaterialIcons name="check-circle" size={17} color={C.ink} />
                )}
                <Text style={styles.termsPrimaryText}>
                  {termsBusy ? tx("Saving…", "सहेजा जा रहा है…") : tx("Accept & Continue", "स्वीकार करें और आगे बढ़ें")}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      )}

      {/* Exact Previous Bottom Composer with Gold Button */}
      {!isSold && !accessLost && !conversationBlocked && !needsTermsAcceptance && (
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          keyboardVerticalOffset={Platform.OS === "ios" ? 10 : 0}
        >
          <View style={[styles.chatFooter, { paddingBottom: Math.max(insets.bottom, 10) }]}>
            <View style={styles.chatComposerArea}>
              <View style={styles.chatComposerRow}>
                <TextInput
                  accessibilityLabel={tx("Message", "संदेश")}
                  value={text}
                  onChangeText={setText}
                  style={styles.chatInput}
                  placeholder={tx("Write a message…", "संदेश लिखें…")}
                  placeholderTextColor={C.muted}
                  multiline
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={tx("Send message", "संदेश भेजें")}
                  disabled={!text.trim() || sending}
                  style={({ pressed }) => [
                    styles.chatSend,
                    (!text.trim() || sending || pressed) && styles.chatSendDimmed,
                  ]}
                  onPress={() => void handleSend()}
                >
                  {sending ? (
                    <ActivityIndicator size="small" color={C.ink} />
                  ) : (
                    <MaterialIcons name="send" size={20} color={C.ink} />
                  )}
                </Pressable>
              </View>
            </View>
          </View>
        </KeyboardAvoidingView>
      )}

      {isStaffViewer && (
        <UserProfileModal
          visible={profileModalOpen}
          userId={otherPartyId || null}
          initialUser={otherPartyObj}
          onClose={() => setProfileModalOpen(false)}
          onBrowseAll={() => {
            setProfileModalOpen(false);
            router.push("/staff-users" as any);
          }}
        />
      )}

      <Modal visible={blockModalOpen} transparent animationType="fade" onRequestClose={() => setBlockModalOpen(false)}>
        <Pressable style={{ flex: 1, backgroundColor: "rgba(15,23,42,0.55)", justifyContent: "center", padding: 20 }} onPress={() => setBlockModalOpen(false)}>
          <Pressable style={{ backgroundColor: "#FFFFFF", borderRadius: 20, padding: 20, gap: 12, maxWidth: 420, alignSelf: "center", width: "100%" }} onPress={(e) => e.stopPropagation()}>
            <Text style={{ fontSize: 18, fontWeight: "800", color: C.ink }}>
              {tx(`Block ${participantName}?`, `क्या ${participantName} को ब्लॉक करें?`)}
            </Text>
            <Text style={{ fontSize: 13.5, lineHeight: 20, color: "#475569" }}>
              {tx(
                "They will not be able to send you messages or new inquiries while blocked. You can unblock them anytime or report inappropriate behavior.",
                "ब्लॉक रहने तक वे आपको संदेश या नई पूछताछ नहीं भेज पाएंगे। आप कभी भी अनब्लॉक कर सकते हैं या रिपोर्ट कर सकते हैं।"
              )}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "flex-end", marginTop: 4 }}>
              <Pressable accessibilityRole="button" disabled={blockBusy} onPress={() => setBlockModalOpen(false)} style={{ paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, backgroundColor: "#F1F5F9" }}>
                <Text style={{ color: C.ink, fontWeight: "700" }}>{tx("Cancel", "रद्द करें")}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" disabled={blockBusy} onPress={() => { setBlockModalOpen(false); router.push({ pathname: "/support", params: { referenceKind: "conversation", referenceId: inquiryId } }); }} style={{ paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, backgroundColor: "#FEF3C7" }}>
                <Text style={{ color: "#92400E", fontWeight: "700" }}>{tx("Report instead", "रिपोर्ट करें")}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" disabled={blockBusy} onPress={() => void handleToggleBlock()} style={{ paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12, backgroundColor: "#B91C1C" }}>
                <Text style={{ color: "#FFFFFF", fontWeight: "800" }}>{blockBusy ? tx("Blocking…", "ब्लॉक हो रहा है…") : tx("Block user", "यूज़र ब्लॉक करें")}</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={termsModalOpen} transparent animationType="fade" onRequestClose={() => setTermsModalOpen(false)}>
        <Pressable style={{ flex: 1, backgroundColor: "rgba(15,23,42,0.55)", justifyContent: "center", padding: 20 }} onPress={() => setTermsModalOpen(false)}>
          <Pressable style={{ backgroundColor: "#FFFFFF", borderRadius: 22, padding: 20, gap: 12, maxWidth: 460, alignSelf: "center", width: "100%" }} onPress={(e) => e.stopPropagation()}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View style={styles.termsIconBadge}>
                <MaterialIcons name="verified-user" size={20} color={C.ink} />
              </View>
              <Text style={{ fontSize: 17, fontWeight: "800", color: C.ink, flex: 1 }}>
                {tx("MalikSe Terms & Messaging Rules", "MalikSe नियम एवं चैट दिशानिर्देश")}
              </Text>
            </View>
            <View style={{ gap: 8 }}>
              <Text style={{ fontSize: 13.5, lineHeight: 20, color: "#334155" }}>
                {tx(
                  "• Keep all inquiries, offers, and property chats respectful, truthful, and free of harassment, fraud, or spam.",
                  "• सभी पूछताछ, ऑफ़र और बातचीत में सम्मानजनक, सत्य और स्पैम-रहित भाषा का उपयोग करें।"
                )}
              </Text>
              <Text style={{ fontSize: 13.5, lineHeight: 20, color: "#334155" }}>
                {tx(
                  "• You can block users from one-to-one chat or flag abusive conversations/listings at any time for moderator review.",
                  "• आप किसी भी समय चैट से किसी यूज़र को ब्लॉक कर सकते हैं या अनुचित बातचीत/लिस्टिंग की रिपोर्ट कर सकते हैं।"
                )}
              </Text>
              <Text style={{ fontSize: 13.5, lineHeight: 20, color: "#334155" }}>
                {tx(
                  "• MalikSe is a private marketplace (not a government entity); Verified indicates internal staff review and does not guarantee legal title.",
                  "• MalikSe एक निजी मार्केटप्लेस है; Verified केवल आंतरिक समीक्षा दर्शाता है और कानूनी मालिकाना हक़ की गारंटी नहीं है।"
                )}
              </Text>
            </View>
            {!!termsLinkError && (
              <Text accessibilityRole="alert" style={{ fontSize: 12.5, color: "#B91C1C", fontWeight: "600" }}>
                {termsLinkError}
              </Text>
            )}
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setTermsLinkError("");
                void Linking.openURL(websiteUrl("/terms-and-conditions")).catch(() => {
                  setTermsLinkError(tx("Could not open browser. Visit malikse.com/terms-and-conditions.", "ब्राउज़र नहीं खुल सका। कृपया malikse.com/terms-and-conditions देखें।"));
                });
              }}
              style={{ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", paddingVertical: 4 }}
            >
              <MaterialIcons name="open-in-new" size={16} color={C.blue} />
              <Text style={{ color: C.blue, fontWeight: "700", fontSize: 13, textDecorationLine: "underline" }}>
                {tx("Read full Terms & Conditions on web", "वेब पर पूरे नियम एवं शर्तें पढ़ें")}
              </Text>
            </Pressable>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, justifyContent: "flex-end", marginTop: 4 }}>
              <Pressable accessibilityRole="button" disabled={termsBusy} onPress={() => setTermsModalOpen(false)} style={styles.termsSecondaryBtn}>
                <Text style={styles.termsSecondaryText}>{tx("Close", "बंद करें")}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" disabled={termsBusy} onPress={() => void handleAcceptTerms()} style={styles.termsPrimaryBtn}>
                {termsBusy ? <ActivityIndicator size="small" color={C.ink} /> : <MaterialIcons name="check-circle" size={17} color={C.ink} />}
                <Text style={styles.termsPrimaryText}>{termsBusy ? tx("Saving…", "सहेजा जा रहा है…") : tx("Accept & Continue", "स्वीकार करें और आगे बढ़ें")}</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: C.bg,
  },
  headerProfile: { flex: 1, minWidth: 0, minHeight: 44, flexDirection: "row", alignItems: "center", gap: 10 },
  headerAvatar: { width: 36, height: 36, borderRadius: 18, flexShrink: 0, backgroundColor: C.sun, alignItems: "center", justifyContent: "center" },
  menuOverlay: { flex: 1, backgroundColor: "rgba(15, 29, 49, 0.24)" },
  menuAnchorContainer: { width: "100%", maxWidth: 760, alignSelf: "center", paddingHorizontal: 14 },
  chatMenu: {
    alignSelf: "flex-end",
    width: 248,
    maxWidth: "88%",
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.08)",
    overflow: "hidden",
    elevation: 10,
    shadowColor: "#14263E",
    shadowOpacity: 0.16,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
  },
  menuHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingLeft: 14,
    paddingRight: 10,
    paddingTop: 12,
    paddingBottom: 10,
  },
  menuHeadingCopy: { flex: 1, minWidth: 0, gap: 2 },
  menuHeadingTitle: { fontFamily: "ManropeBold", fontSize: 15, color: C.ink },
  menuCloseButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "#F4F1EA",
    alignItems: "center",
    justifyContent: "center",
  },
  menuDivider: { height: StyleSheet.hairlineWidth, backgroundColor: "#E8E3D8" },
  menuList: { paddingVertical: 6, paddingHorizontal: 6, gap: 2 },
  menuItem: {
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
  },
  menuItemPressed: { backgroundColor: "#F6F3EC" },
  menuIconChip: { width: 32, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  menuText: { flex: 1, flexShrink: 1, fontFamily: "ManropeBold", fontSize: 13.5, color: C.ink },
  menuContext: { fontSize: 12, color: C.muted },
  menuCountPill: {
    minWidth: 22,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 6,
    backgroundColor: C.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  menuCountText: { fontSize: 11, fontFamily: "ManropeBold", color: "#FFFFFF" },
  conversationHeader: {
    backgroundColor: C.ink,
    paddingHorizontal: 14,
    paddingBottom: 12,
    borderBottomLeftRadius: 12,
    borderBottomRightRadius: 28,
  },
  conversationHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    width: "100%",
    maxWidth: 760,
    alignSelf: "center",
  },
  conversationBack: {
    flexShrink: 0,
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  reportConversationButton: {
    borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.12)",
    borderWidth: 1,
    borderColor: "rgba(252,198,28,0.28)",
  },
  chatIdentityCard: {
    flex: 1,
    minWidth: 0,
    minHeight: 54,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 7,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: "#1C3556",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#FFFFFF30",
  },
  chatIdentityIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: C.sun,
  },
  chatIdentityInitials: {
    color: C.ink,
    fontFamily: "ManropeExtraBold",
    fontSize: 14,
    fontWeight: "800",
  },
  chatIdentityDetails: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  chatIdentityNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  chatCategory: {
    flexShrink: 0,
    borderRadius: 9,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#FFFFFF45",
    backgroundColor: "#FFFFFF12",
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  chatCategoryText: {
    fontFamily: "ManropeBold",
    fontSize: 10,
    color: "#E3ECF8",
    fontWeight: "700",
  },
  chatOffer: {
    borderColor: "#FCC61C66",
    backgroundColor: "#FCC61C1A",
  },
  chatOfferText: {
    color: C.sunSoft,
  },
  chatProfileChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: "#26446B",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#FCC61C66",
  },
  chatProfileChipText: {
    fontFamily: "ManropeBold",
    fontSize: 11,
    color: C.sunSoft,
  },
  chatIdentityName: {
    flex: 1,
    minWidth: 0,
    fontFamily: "Fraunces_400Regular",
    fontSize: 17,
    color: "#FFFFFF",
  },
  chatIdentityListing: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  chatIdentityProperty: {
    flexShrink: 1,
    fontFamily: "Manrope_400Regular",
    fontSize: 12,
    color: "#D4DEEC",
  },
  chatBody: {
    flex: 1,
    backgroundColor: C.bg,
    position: "relative",
  },
  conversationWatermark: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "flex-end",
    justifyContent: "flex-end",
    paddingRight: 8,
    paddingBottom: 8,
  },
  conversationWatermarkImage: {
    width: "66%",
    height: "92%",
    maxWidth: 304,
    maxHeight: 304,
    opacity: 0.35,
  },
  dealBannerRow: {
    paddingHorizontal: 16,
    paddingTop: 10,
    gap: 6,
    alignItems: "center",
  },
  dealActionGroup: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
  },
  dealButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: C.sunSoft,
    borderColor: C.sun,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    shadowColor: C.ink,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  closeDealButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: C.ink,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    shadowColor: C.ink,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.14,
    shadowRadius: 2,
    elevation: 2,
  },
  markSoldButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#0B8A3E",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    shadowColor: C.ink,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.14,
    shadowRadius: 2,
    elevation: 2,
  },
  dealCancelButton: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderColor: C.line,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
  },
  closeDealButtonText: {
    fontFamily: "ManropeBold",
    fontSize: 13,
    color: "#FFFFFF",
    fontWeight: "700",
  },
  dealButtonText: {
    fontFamily: "ManropeBold",
    fontSize: 13,
    color: C.ink,
    fontWeight: "700",
  },
  dealStatusCaption: {
    fontFamily: "Manrope_400Regular",
    fontSize: 12,
    color: C.muted,
    textAlign: "center",
  },
  dealErrorText: {
    fontFamily: "ManropeBold",
    fontSize: 12,
    color: "#9A2D20",
    textAlign: "center",
  },
  centerContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  listContent: {
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  footerLoader: {
    paddingVertical: 10,
    alignItems: "center",
  },
  chatSendErrorBox: {
    paddingHorizontal: 16,
    paddingVertical: 6,
    backgroundColor: "#FFF0F2",
  },
  chatSendError: {
    fontFamily: "Manrope_400Regular",
    fontSize: 12,
    color: "#9A2D20",
  },
  soldBanner: {
    backgroundColor: "#F0F4F8",
    paddingVertical: 10,
    paddingHorizontal: 16,
    alignItems: "center",
  },
  soldBannerText: {
    fontSize: 13,
    color: C.muted,
    fontFamily: "ManropeBold",
  },
  chatFooter: {
    backgroundColor: C.bg,
    borderTopWidth: 1,
    borderTopColor: C.line,
    paddingTop: 8,
    paddingHorizontal: 14,
  },
  chatComposerArea: {
    gap: 5,
  },
  chatComposerRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
  },
  chatInput: {
    flex: 1,
    minHeight: 44,
    maxHeight: 116,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: "#FFFFFF",
    fontFamily: "Manrope_400Regular",
    fontSize: 15,
    lineHeight: 21,
    color: C.ink,
  },
  chatSend: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: C.sun,
    shadowColor: C.ink,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3,
  },
  chatSendDimmed: {
    opacity: 0.6,
  },
  termsDock: {
    backgroundColor: "#FFFDF6",
    borderTopWidth: 1,
    borderTopColor: "rgba(252, 198, 28, 0.5)",
    paddingTop: 12,
    paddingHorizontal: 14,
  },
  termsCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.12)",
    padding: 14,
    gap: 12,
    shadowColor: C.ink,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 2,
  },
  termsHeaderRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  termsIconBadge: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: C.sunSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  termsTitle: {
    fontFamily: "ManropeBold",
    fontSize: 14.5,
    fontWeight: "800",
    color: C.ink,
  },
  termsSub: {
    fontFamily: "Manrope_400Regular",
    fontSize: 12.5,
    lineHeight: 18.5,
    color: "#475569",
  },
  termsActionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    alignItems: "center",
  },
  termsSecondaryBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: "#FFFFFF",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  termsSecondaryText: {
    fontFamily: "ManropeBold",
    fontSize: 13,
    fontWeight: "700",
    color: C.ink,
  },
  termsPrimaryBtn: {
    flexGrow: 1,
    minHeight: 44,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: C.sun,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    shadowColor: C.ink,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
    elevation: 2,
  },
  termsPrimaryText: {
    fontFamily: "ManropeBold",
    fontSize: 13,
    fontWeight: "800",
    color: C.ink,
  },
});
