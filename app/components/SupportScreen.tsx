import React, { useCallback, useRef, useState } from "react";
import { ActivityIndicator, BackHandler, Platform, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import { randomUUID } from "expo-crypto";
import { Redirect, useFocusEffect, useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { MaterialIcons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AccountArtworkFooter from "./AccountArtworkFooter";
import { BrandLockup } from "./BrandLockup";
import NotificationBell from "./NotificationBell";
import { dashboardRoutes } from "../src/utils/accountRoutes";
import api from "../src/services/authService";
import { useAuthStore } from "../src/store/authStore";
import { WorkflowScreen } from "./WorkflowUI";
import { formatAppDate, localizeRole, tx as localizeTx, useL, type Language } from "../src/i18n/localize";
import { useLanguageStore } from "../src/store/languageStore";
import { UserProfileModal } from "./UserProfileModal";

const categories = {
  account: ["Account access", "खाता लॉगिन / पहुंच"],
  verification: ["Identity verification", "पहचान (KYC) जांच"],
  listing: ["Property listing", "प्रॉपर्टी लिस्टिंग"],
  conversation: ["Property conversation", "प्रॉपर्टी बातचीत"],
  assignment: ["Staff assignment", "स्टाफ असाइनमेंट"],
  other: ["Other", "अन्य"],
} as const;
const categoryIcons: Record<keyof typeof categories, React.ComponentProps<typeof MaterialIcons>["name"]> = {
  account: "person-outline",
  verification: "verified-user",
  listing: "home-work",
  conversation: "forum",
  assignment: "support-agent",
  other: "help-outline",
};
const statuses = {
  open: ["Open", "खुला"],
  awaiting_reply: ["Awaiting your reply", "आपके जवाब का इंतज़ार"],
  resolved: ["Resolved", "हल हो गया"],
} as const;
type Category = keyof typeof categories;
type Status = keyof typeof statuses;
type Filter = Status | "all";
const inboxFilters = [
  { id: "all", icon: "inbox", hint: ["Every request", "सभी अनुरोध"] },
  { id: "open", icon: "forum", hint: ["Needs a support reply", "जवाब बाकी है"] },
  { id: "awaiting_reply", icon: "schedule", hint: ["Waiting for a follow-up", "अगले जवाब का इंतज़ार"] },
  { id: "resolved", icon: "check-circle-outline", hint: ["Closed requests", "बंद हो चुके अनुरोध"] },
] as const;

type TicketSummary = {
  _id: string;
  subject: string;
  category: Category;
  status: Status;
  referenceKind?: "property" | "conversation" | "user";
  referenceId?: string;
  updatedAt: string;
  requester?: { _id?: string; name: string; role: string };
};
type Ticket = TicketSummary & {
  referenceSummary?: {
    kind: "property" | "conversation" | "user";
    title?: string;
    status?: string;
    district?: string;
    ownerId?: string;
    ownerName?: string;
    ownerSuspended?: boolean;
    propertyId?: string;
    propertyTitle?: string;
    buyerId?: string;
    buyerName?: string;
    buyerSuspended?: boolean;
    staffId?: string;
    staffName?: string;
    name?: string;
    role?: string;
    isSuspended?: boolean;
  };
  messages: { side: "support" | "requester"; body: string; sentAt: string; requestId: string }[];
};
const referenceKindLabel = (kind: "property" | "conversation" | "user", language: Language) =>
  kind === "property"
    ? localizeTx(language, "Listing report", "लिस्टिंग रिपोर्ट")
    : kind === "conversation"
      ? localizeTx(language, "Chat report", "चैट रिपोर्ट")
      : localizeTx(language, "User report", "यूज़र रिपोर्ट");
const categoryLabel = (category: Category, language: Language) => localizeTx(language, categories[category][0], categories[category][1]);
const statusLabel = (status: Status, admin: boolean, language: Language) =>
  admin && status === "awaiting_reply"
    ? localizeTx(language, "Awaiting requester", "यूज़र के जवाब का इंतज़ार")
    : localizeTx(language, statuses[status][0], statuses[status][1]);
const deploymentError = "Support is unavailable on this server.";
function errorMessage(error: unknown, language: Language) {
  const response = (error as { response?: { status?: number; data?: { message?: string } } }).response;
  if (response?.status === 404 && response.data?.message === "Endpoint not found") return deploymentError;
  return response?.data?.message || localizeTx(language, "Support could not load. Please try again.", "सहायता पेज लोड नहीं हो सका। फिर से कोशिश करें।");
}

function TicketStatus({ status, admin, language }: { status: Status; admin: boolean; language: Language }) {
  return <View style={[styles.badge, status === "resolved" ? styles.resolved : status === "awaiting_reply" ? styles.awaiting : styles.activeChoiceBadge]}>
    <Text style={styles.label}>{statusLabel(status, admin, language)}</Text>
  </View>;
}

function Choice({
  label,
  icon,
  selected,
  disabled,
  onPress,
}: {
  label: string;
  icon: React.ComponentProps<typeof MaterialIcons>["name"];
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.choiceTile, selected && styles.choiceTileSelected, pressed && styles.pressed]}
    >
      <View style={[styles.choiceIcon, selected && styles.choiceIconSelected]}>
        <MaterialIcons name={icon} size={17} color="#14263E" />
      </View>
      <Text numberOfLines={2} style={[styles.choiceLabel, selected && styles.choiceLabelSelected]}>{label}</Text>
    </Pressable>
  );
}

function SupportAction({
  title,
  onPress,
  disabled,
  secondary = false,
  icon,
  style,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
  icon?: React.ComponentProps<typeof MaterialIcons>["name"];
  style?: object;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.actionButton,
        secondary ? styles.actionSecondary : styles.actionPrimary,
        disabled && (secondary ? styles.actionSecondaryDisabled : styles.actionPrimaryDisabled),
        pressed && !disabled && styles.pressed,
        style,
      ]}
    >
      {icon && <MaterialIcons name={icon} size={18} color={disabled && !secondary ? "#6E6340" : "#14263E"} />}
      <Text style={[styles.actionText, secondary ? styles.actionSecondaryText : styles.actionPrimaryText, disabled && !secondary && styles.actionDisabledText]}>
        {title}
      </Text>
    </Pressable>
  );
}

function SupportField({
  label,
  value = "",
  maxLength,
  multiline,
  style,
  ...props
}: TextInputProps & { label: string }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.fieldGroup}>
      <View style={styles.fieldLabelRow}>
        <Text style={styles.fieldLabel}>{label}</Text>
        {typeof maxLength === "number" && (
          <Text style={styles.fieldCount}>{value.length}/{maxLength}</Text>
        )}
      </View>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor="#758192"
        selectionColor="#14263E"
        value={value}
        maxLength={maxLength}
        multiline={multiline}
        {...props}
        onFocus={event => { setFocused(true); props.onFocus?.(event); }}
        onBlur={event => { setFocused(false); props.onBlur?.(event); }}
        style={[
          styles.input,
          multiline && styles.textArea,
          focused && styles.inputFocused,
          props.editable === false && styles.inputDisabled,
          style,
        ]}
      />
    </View>
  );
}

export default function SupportScreen({ staffChat = false }: { staffChat?: boolean } = {}) {
  const { user, authState, hydrated } = useAuthStore();
  if (!hydrated) return <ActivityIndicator />;
  if (!user || authState !== "AUTHENTICATED") return <Redirect href="/login" />;
  if (staffChat && user.role !== "admin" && user.role !== "verifier") return <Redirect href="/messages" />;
  return <SupportInbox key={`${user.id}:${user.role}:${staffChat}`} admin={user.role === "admin"} staffChat={staffChat} />;
}

function SupportInbox({ admin, staffChat }: { admin: boolean; staffChat: boolean }) {
  const { language, tx } = useL();
  const router = useRouter();
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { ticketId, referenceKind, referenceId } = useLocalSearchParams<{ ticketId?: string; referenceKind?: string; referenceId?: string }>();
  const channel = staffChat ? "verifier_chat" : undefined;
  const linked = !staffChat && (referenceKind === "property" || referenceKind === "conversation" || referenceKind === "user") && typeof referenceId === "string";
  const [creating, setCreating] = useState(Boolean(linked));
  const [category, setCategory] = useState<Category>(referenceKind === "conversation" ? "conversation" : referenceKind === "property" ? "listing" : referenceKind === "user" ? "account" : "account");
  const [filter, setFilter] = useState<Filter>(admin && !staffChat ? "open" : "all");
  const [reportsOnly, setReportsOnly] = useState(false);
  const [tickets, setTickets] = useState<TicketSummary[]>([]);
  const [ticket, setTicket] = useState<Ticket>();
  const [cursor, setCursor] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [profileUser, setProfileUser] = useState<{ _id: string; name?: string; role?: string } | null>(null);
  const activeMutation = useRef(false);
  const requestKey = useRef<{ payload: string; id: string } | undefined>(undefined);
  const listRequest = useRef(0);
  const openTicket = (id: string) => {
    if (staffChat) { setCreating(false); router.setParams({ ticketId: id }); }
    else router.push({ pathname: "/support", params: { ticketId: id } });
  };
  const closeStaffChatView = useCallback(() => {
    if (ticketId) {
      setBody("");
      setTicket(undefined);
      router.setParams({ ticketId: "" });
    } else if (creating) setCreating(false);
    else router.setParams({ staffChat: "" });
  }, [creating, router, ticketId]);

  useFocusEffect(useCallback(() => {
    if (!staffChat || Platform.OS !== "android" || (admin && !ticketId && !creating)) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      closeStaffChatView();
      return true;
    });
    return () => subscription.remove();
  }, [admin, closeStaffChatView, creating, staffChat, ticketId]));

  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    const request = ++listRequest.current;
    if (creating && !ticketId) { setLoading(false); return; }
    setError("");
    setLoading(true);
    const promise = ticketId
      ? api.get<Ticket>(`/support/${ticketId}`, { signal: controller.signal, params: { channel } }).then(response => {
          if (!controller.signal.aborted) setTicket(response.data);
        })
      : api.get<TicketSummary[]>("/support", { signal: controller.signal, params: { channel, limit: 20, status: filter === "all" ? undefined : filter, ...(admin && !staffChat && reportsOnly ? { reportsOnly: 1 } : {}) } }).then(response => {
          if (!controller.signal.aborted) {
            setTickets(response.data);
            setCursor(response.headers["x-next-cursor"] || undefined);
          }
        });
    void promise.catch(error => { if (!controller.signal.aborted) setError(errorMessage(error, useLanguageStore.getState().language)); })
      .finally(() => { if (!controller.signal.aborted && listRequest.current === request) setLoading(false); });
    return () => { controller.abort(); listRequest.current++; };
  }, [admin, channel, creating, filter, reportsOnly, revision, staffChat, ticketId]));

  async function run(operation: () => Promise<void>) {
    if (activeMutation.current) return;
    activeMutation.current = true;
    setBusy(true);
    setError("");
    try { await operation(); } catch (error) { setError(errorMessage(error, language)); }
    finally { activeMutation.current = false; setBusy(false); }
  }

  function submit() {
    void run(async () => {
      const payload = ticketId ? { body: body.trim() } : {
        subject: subject.trim(), category, body: body.trim(),
        ...(linked ? { referenceKind, referenceId } : {}),
      };
      const serialized = JSON.stringify(payload);
      if (requestKey.current?.payload !== serialized) requestKey.current = { payload: serialized, id: randomUUID() };
      const response = await api.post(ticketId ? `/support/${ticketId}/replies` : "/support", { ...payload, requestId: requestKey.current.id }, { params: { channel } });
      requestKey.current = undefined;
      setBody("");
      if (ticketId) setRevision(value => value + 1);
      else if (staffChat) openTicket(response.data._id);
      else router.replace({ pathname: "/support", params: { ticketId: response.data._id } });
    });
  }

  const currentTicket = ticket?._id === ticketId ? ticket : undefined;
  const title = staffChat
    ? (ticketId ? tx("Conversation", "बातचीत") : creating ? tx("New message", "नया संदेश") : admin ? tx("Verifier chats", "वेरिफायर चैट") : tx("Chat with admin", "एडमिन से चैट"))
    : ticketId
      ? tx("Support request", "सहायता अनुरोध")
      : creating && !admin
        ? tx("New request", "नया अनुरोध")
        : admin
          ? tx("Support inbox", "सहायता इनबॉक्स")
          : tx("Contact support", "सहायता से संपर्क करें");
  const description = staffChat
    ? (admin ? tx("Read and reply to messages from verifiers.", "वेरिफायर के संदेश पढ़ें और जवाब दें।") : tx("Discuss verification work with the admin team.", "जांच से जुड़े काम पर एडमिन टीम से बात करें।"))
    : ticketId
      ? tx("Read the conversation and follow up here.", "पूरी बातचीत पढ़ें और यहाँ आगे जवाब भेजें।")
      : creating && !admin
        ? tx("Tell us what you need help with.", "बताएं कि आपको किस विषय में मदद चाहिए।")
        : admin
          ? tx("Review requests, reply, and track what still needs attention.", "सभी अनुरोध देखें, जवाब दें और लंबित मामलों पर ध्यान दें।")
          : tx("Get help with your account, listings, or property conversations.", "अपने खाते, लिस्टिंग या प्रॉपर्टी चैट से जुड़ी मदद पाएं।");
  const refresh = () => setRevision(value => value + 1);
  const canRetryList = !ticketId && !creating;
  const headerBadgeText = staffChat
    ? (ticketId ? tx("Staff channel · Reply directly below", "स्टाफ चैनल · नीचे सीधे जवाब दें") : tx("Staff channel · Synced with admin", "स्टाफ चैनल · एडमिन से सीधे जुड़ा"))
    : ticketId
      ? (currentTicket ? `${categoryLabel(currentTicket.category, language)} · ${statusLabel(currentTicket.status, admin, language)}` : tx("Support thread · Loading conversation", "सहायता बातचीत · विवरण लोड हो रहा है"))
      : creating && !admin
        ? tx("Direct MalikSe support · Replies appear in your inbox", "सीधी MalikSe सहायता · जवाब आपके इनबॉक्स में दिखेंगे")
        : admin
          ? tx("Admin queue · Filter and reply to requests", "एडमिन सूची · अनुरोध फ़िल्टर करें और जवाब दें")
          : tx("Track requests and team replies in one place", "सभी अनुरोध और टीम के जवाब एक ही जगह देखें");
  const headerIcon: React.ComponentProps<typeof MaterialIcons>["name"] = staffChat
    ? "forum"
    : ticketId
      ? "forum"
      : creating && !admin
        ? "support-agent"
        : "inbox";
  const header = (
    <View style={[styles.header, { paddingTop: insets.top + 14 }]}>
      {focused && <StatusBar style="light" />}
      <View pointerEvents="none" style={styles.heroSun} />
      <View pointerEvents="none" style={styles.heroRay} />
      <View style={styles.headerInner}>
        <View style={styles.toolbar}>
          <Pressable accessibilityRole="button" accessibilityLabel={tx("Go back", "पीछे जाएं")} style={styles.headerButton}
            onPress={() => staffChat && (ticketId || creating || !admin) ? closeStaffChatView() : router.canGoBack() ? router.back() : router.replace(admin ? dashboardRoutes.admin : "/profile")}>
            <MaterialIcons name="arrow-back" size={21} color="#fff" />
          </Pressable>
          <BrandLockup style={styles.brand} />
          <View style={styles.toolbarActions}>
            {(!creating || ticketId) && <Pressable accessibilityRole="button" accessibilityLabel={tx("Refresh support", "सहायता रीफ्रेश करें")}
              disabled={loading || busy} style={styles.headerButton} onPress={refresh}>
              {loading ? <ActivityIndicator color="#FCC61C" /> : <MaterialIcons name="refresh" size={21} color="#fff" />}
            </Pressable>}
            <NotificationBell />
          </View>
        </View>
        <View style={styles.heroTitleGroup}>
          <View style={styles.heroTitleRow}>
            <View style={styles.heroTitleCopy}>
              <Text accessibilityRole="header" style={styles.headerTitle}>{title}</Text>
              <Text style={styles.headerDescription}>{description}</Text>
            </View>
            <View pointerEvents="none" style={styles.heroEmblem}>
              <MaterialIcons name={headerIcon} size={23} color="#FCC61C" />
            </View>
          </View>
          <View style={styles.headerBanner}>
            <MaterialIcons name="verified-user" size={15} color="#FCC61C" />
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.84} style={styles.headerBannerText}>
              {headerBadgeText}
            </Text>
          </View>
        </View>
      </View>
    </View>
  );

  return (
    <View style={styles.screen}>
      <WorkflowScreen title={title} header={header} contentStyle={styles.scrollContent} backgroundColor={creamSurface}>
      {!!error && <View style={[styles.card, styles.errorCard]}>
        <View style={styles.noticeRow} accessibilityRole="alert">
          <View style={[styles.tileIcon, styles.errorIcon]}><MaterialIcons name="cloud-off" size={22} color="#87452D" /></View>
          <View style={styles.noticeCopy}>
            <Text style={styles.cardTitle}>{error === deploymentError ? tx("Support unavailable", "सहायता अभी उपलब्ध नहीं है") : tx("Something went wrong", "कुछ गड़बड़ हो गई")}</Text>
            <Text style={styles.meta}>{error === deploymentError && admin
              ? tx("This server needs the support update before it can load requests.", "अनुरोध लोड करने के लिए सर्वर पर सपोर्ट अपडेट ज़रूरी है।")
              : error}</Text>
          </View>
        </View>
        {canRetryList && <Pressable accessibilityRole="button" accessibilityState={{ disabled: loading || busy }}
          disabled={loading || busy} onPress={refresh} style={styles.retryButton}>
          <MaterialIcons name="refresh" size={18} color="#14263E" />
          <Text style={styles.label}>{tx("Retry loading requests", "अनुरोध फिर लोड करें")}</Text>
        </Pressable>}
      </View>}
      {ticketId ? currentTicket ? <>
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.ticketHeading}>{currentTicket.subject}</Text>
          <View style={styles.cardMeta}>
            <Text style={styles.meta}>{staffChat ? tx("Verifier and admin", "वेरिफायर और एडमिन") : categoryLabel(currentTicket.category, language)}</Text>
            <TicketStatus status={currentTicket.status} admin={admin} language={language} />
          </View>
          {currentTicket.requester && <Text style={styles.meta}>{tx("Requester:", "भेजने वाले:")} {currentTicket.requester.name} · {localizeRole(currentTicket.requester.role, language)}</Text>}
          {Boolean(admin && currentTicket.requester?._id) && (
            <SupportAction
              title={tx("View user profile & contacts", "यूज़र प्रोफ़ाइल और संपर्क देखें")}
              icon="person-outline"
              secondary
              onPress={() =>
                setProfileUser({
                  _id: currentTicket.requester!._id!,
                  name: currentTicket.requester!.name,
                  role: currentTicket.requester!.role,
                })
              }
            />
          )}
          {Boolean(currentTicket.referenceId && currentTicket.referenceKind) && (
            <Text selectable style={styles.meta}>
              {referenceKindLabel(currentTicket.referenceKind!, language)} · {currentTicket.referenceId}
            </Text>
          )}
          {Boolean(admin && currentTicket.referenceSummary) && (
            <View style={{ padding: 10, borderRadius: 12, backgroundColor: "#FAF8F2", borderWidth: 1, borderColor: "#E5E7EB", gap: 4 }}>
              {currentTicket.referenceSummary?.title && (
                <Text style={styles.label}>{currentTicket.referenceSummary.title} ({currentTicket.referenceSummary.status})</Text>
              )}
              {currentTicket.referenceSummary?.propertyTitle && (
                <Text style={styles.label}>{currentTicket.referenceSummary.propertyTitle}</Text>
              )}
              {currentTicket.referenceSummary?.ownerName && (
                <Text style={styles.meta}>{tx("Owner:", "मालिक:")} {currentTicket.referenceSummary.ownerName}</Text>
              )}
              {currentTicket.referenceSummary?.buyerName && (
                <Text style={styles.meta}>
                  {tx("Participants:", "प्रतिभागी:")} {currentTicket.referenceSummary.buyerName} ↔ {currentTicket.referenceSummary.staffName || tx("Staff", "स्टाफ")}
                </Text>
              )}
              {currentTicket.referenceSummary?.name && (
                <Text style={styles.meta}>
                  {currentTicket.referenceSummary.name} · {localizeRole(currentTicket.referenceSummary.role || "user", language)}
                  {currentTicket.referenceSummary.isSuspended ? ` · ${tx("Suspended", "निलंबित")}` : ""}
                </Text>
              )}
            </View>
          )}
          {Boolean(admin && currentTicket.referenceKind === "property" && currentTicket.referenceId) && (
            <View style={{ gap: 8 }}>
              <SupportAction title={tx("Open linked property", "जुड़ी प्रॉपर्टी खोलें")} secondary onPress={() => router.push({
                pathname: "/verification/[id]", params: { id: currentTicket.referenceId! },
              })} />
              {currentTicket.referenceSummary?.status === "verified" && (
                <SupportAction
                  title={tx("Unpublish reported listing", "रिपोर्ट की गई लिस्टिंग हटाएं")}
                  secondary
                  disabled={busy}
                  onPress={() => void run(async () => {
                    await api.put(`/admin/properties/${currentTicket.referenceId}/moderate`, {
                      action: "unpublish",
                      reason: "Listing unpublished during moderation review of user report",
                    });
                    setRevision(v => v + 1);
                  })}
                />
              )}
            </View>
          )}
          {Boolean(admin && ((currentTicket.referenceKind === "conversation" && currentTicket.referenceSummary?.buyerId) || (currentTicket.referenceKind === "user" && currentTicket.referenceId))) && (
            <SupportAction
              title={
                (currentTicket.referenceKind === "user" ? currentTicket.referenceSummary?.isSuspended : currentTicket.referenceSummary?.buyerSuspended)
                  ? tx("User already suspended", "यूज़र पहले से निलंबित")
                  : tx("Suspend reported user", "रिपोर्ट किए गए यूज़र को निलंबित करें")
              }
              secondary
              disabled={busy || Boolean(currentTicket.referenceKind === "user" ? currentTicket.referenceSummary?.isSuspended : currentTicket.referenceSummary?.buyerSuspended)}
              onPress={() => void run(async () => {
                const targetId = currentTicket.referenceKind === "user"
                  ? currentTicket.referenceId!
                  : currentTicket.referenceSummary!.buyerId!;
                await api.put(`/admin/users/${targetId}/suspend`, {
                  isSuspended: true,
                  reason: `Moderation action on report ${currentTicket._id}`,
                });
                setRevision(v => v + 1);
              })}
            />
          )}
        </View>
        {currentTicket.messages.map(message => (
          <View key={message.requestId} style={[styles.card, message.side === "support" && styles.supportReply]}>
            <Text style={styles.label}>{message.side === "support" ? (staffChat ? tx("Admin", "एडमिन") : tx("MalikSe support", "MalikSe सहायता")) : admin ? (staffChat ? tx("Verifier", "वेरिफायर") : tx("Requester", "यूज़र")) : tx("You", "आप")}</Text>
            <Text selectable style={styles.messageText}>{message.body}</Text>
            <Text style={styles.tileHint}>{formatAppDate(message.sentAt, language, true)}</Text>
          </View>
        ))}
        {currentTicket.status !== "resolved" && <View style={styles.card}>
          <SupportField
            label={tx("Your reply", "आपका जवाब")}
            placeholder={tx("Write your follow-up message…", "अपना जवाब यहाँ लिखें…")}
            value={body}
            onChangeText={setBody}
            multiline
            maxLength={2000}
            editable={!busy}
          />
          <SupportAction title={tx("Send reply", "जवाब भेजें")} icon="send" disabled={busy || loading || !body.trim()} onPress={submit} />
          <SupportAction title={staffChat ? tx("Close conversation", "बातचीत बंद करें") : tx("Mark as resolved", "हल हो गया चिह्नित करें")} secondary disabled={busy || loading} onPress={() => void run(async () => {
            await api.post(`/support/${ticketId}/resolve`, undefined, { params: { channel } });
            setRevision(value => value + 1);
          })} />
        </View>}
      </> : !loading && <SupportAction title={tx("Retry", "फिर कोशिश करें")} secondary icon="refresh" onPress={() => setRevision(value => value + 1)} /> : creating && !admin ? (
        <View style={styles.formCard}>
          <View style={styles.formHeader}>
            <View style={styles.formHeaderIcon}>
              <MaterialIcons name={staffChat ? "forum" : "support-agent"} size={21} color="#14263E" />
            </View>
            <View style={styles.formHeaderCopy}>
              <Text style={styles.formHeading}>
                {staffChat ? tx("Direct message", "सीधा संदेश") : tx("Request details", "अनुरोध विवरण")}
              </Text>
              <Text style={styles.formHint}>
                {staffChat
                  ? tx("Share details clearly with the MalikSe admin team.", "MalikSe एडमिन टीम को अपनी बात स्पष्ट रूप से लिखें।")
                  : tx("Pick a topic and explain what you need help with.", "सही विषय चुनें और बताएं कि आपको क्या मदद चाहिए।")}
              </Text>
            </View>
          </View>
          {!staffChat && (
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>{tx("What do you need help with?", "आपको किस विषय में मदद चाहिए?")}</Text>
              <View style={styles.choiceGrid}>
                {(Object.keys(categories) as Category[]).map(value => (
                  <Choice
                    key={value}
                    label={categoryLabel(value, language)}
                    icon={categoryIcons[value]}
                    selected={category === value}
                    disabled={busy}
                    onPress={() => { if (!busy) setCategory(value); }}
                  />
                ))}
              </View>
            </View>
          )}
          {linked && (
            <View style={styles.linkedBanner}>
              <MaterialIcons name="flag" size={18} color="#14263E" />
              <Text style={styles.linkedBannerText}>
                {tx(
                  `This ${referenceKind} will be linked for MalikSe team review and moderation.`,
                  `यह ${referenceKind === "conversation" ? "बातचीत" : "प्रॉपर्टी"} MalikSe टीम की समीक्षा और मॉडरेशन के लिए जुड़ जाएगी।`
                )}
              </Text>
            </View>
          )}
          <SupportField
            label={tx("Subject", "विषय")}
            placeholder={tx("Brief summary (e.g. Verification pending)", "संक्षिप्त विषय (जैसे: वेरिफिकेशन लंबित है)")}
            value={subject}
            onChangeText={setSubject}
            editable={!busy}
            maxLength={100}
          />
          <SupportField
            label={tx("Message", "संदेश")}
            placeholder={tx("Describe the issue, property details, or how we can help…", "समस्या या प्रॉपर्टी से जुड़ी पूरी जानकारी लिखें…")}
            value={body}
            onChangeText={setBody}
            editable={!busy}
            multiline
            maxLength={2000}
          />
          <View style={styles.actionRow}>
            <SupportAction
              title={tx("Cancel", "रद्द करें")}
              secondary
              disabled={busy}
              style={styles.cancelButton}
              onPress={() => linked && router.canGoBack() ? router.back() : setCreating(false)}
            />
            <SupportAction
              title={busy ? tx("Sending…", "भेज रहे हैं…") : staffChat ? tx("Send message", "संदेश भेजें") : tx("Send request", "अनुरोध भेजें")}
              icon={busy ? undefined : "send"}
              disabled={busy || !subject.trim() || !body.trim()}
              style={styles.submitButton}
              onPress={submit}
            />
          </View>
        </View>
      ) : <>
        {!admin && <SupportAction title={staffChat ? tx("New message to admin", "एडमिन को नया संदेश") : tx("New support request", "नया सहायता अनुरोध")} icon="add" onPress={() => setCreating(true)} />}
        {!staffChat && <View style={styles.filterPanel}>
          <Text accessibilityRole="header" style={styles.cardTitle}>{tx("Request status", "अनुरोध की स्थिति")}</Text>
          {admin && (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: reportsOnly }}
              onPress={() => { setTickets([]); setCursor(undefined); setReportsOnly(v => !v); }}
              style={[styles.filterTile, { flexBasis: "100%" }, reportsOnly && styles.selectedTile]}
            >
              <Text style={styles.label}>
                {reportsOnly ? tx("✓ Showing listing & user reports only", "✓ केवल लिस्टिंग व यूज़र रिपोर्ट दिख रही हैं") : tx("Filter: Moderation reports (listings & users)", "फ़िल्टर: मॉडरेशन रिपोर्ट (लिस्टिंग व यूज़र)")}
              </Text>
            </Pressable>
          )}
          <View style={styles.filterGrid}>{inboxFilters.map(({ id, icon, hint }) => {
            const selected = id === filter;
            return (
              <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected }}
                onPress={() => { if (!selected) { setTickets([]); setCursor(undefined); setFilter(id); } }}
                style={({ pressed }) => [styles.filterTile, selected && styles.selectedTile, pressed && styles.pressed]}>
                <View style={styles.tileTop}>
                  <View style={[styles.tileIcon, selected && styles.tileIconSelected]}><MaterialIcons name={icon} size={20} color="#14263E" /></View>
                  {selected && <MaterialIcons name="check" size={18} color="#14263E" />}
                </View>
                <Text style={styles.label}>{id === "all" ? tx("All requests", "सभी अनुरोध") : statusLabel(id, admin, language)}</Text>
                <Text style={styles.tileHint}>{tx(hint[0], hint[1])}</Text>
              </Pressable>
            );
          })}</View>
        </View>}
        {!loading && !error && tickets.length === 0 && <View style={styles.empty}>
          <MaterialIcons name="inbox" size={32} color="#536174" />
          <Text style={styles.cardTitle}>{staffChat ? tx("No conversations yet", "अभी कोई बातचीत नहीं है") : tx("No requests in this view", "यहाँ कोई अनुरोध नहीं है")}</Text>
          <Text style={styles.emptyText}>{staffChat ? (admin ? tx("Messages from verifiers will appear here.", "वेरिफायर के संदेश यहाँ दिखेंगे।") : tx("Start a conversation with the admin team.", "एडमिन टीम से बातचीत शुरू करें।")) : admin ? tx("Try another status to see other requests.", "अन्य अनुरोध देखने के लिए दूसरी स्थिति चुनें।") : tx("Requests you send will appear here.", "आपके भेजे गए अनुरोध यहाँ दिखेंगे।")}</Text>
        </View>}
        {tickets.map(row => <Pressable key={row._id} accessibilityRole="button" style={styles.card} onPress={() => openTicket(row._id)}>
          <View style={styles.cardMeta}>
            <Text style={styles.meta}>
              {staffChat ? (admin ? row.requester?.name || tx("Verifier", "वेरिफायर") : tx("MalikSe admin", "MalikSe एडमिन")) : categoryLabel(row.category, language)}
              {row.referenceKind ? ` · ${referenceKindLabel(row.referenceKind, language)}` : ""}
            </Text>
            <TicketStatus status={row.status} admin={admin} language={language} />
          </View>
          <View style={styles.cardMeta}>
            <Text style={styles.cardTitle}>{row.subject}</Text>
            <MaterialIcons name="chevron-right" size={21} color="#14263E" />
          </View>
          {row.updatedAt && formatAppDate(row.updatedAt, language, true) !== "—" && <Text style={styles.meta}>{tx("Updated", "अपडेट:")} {formatAppDate(row.updatedAt, language, true)}</Text>}
        </Pressable>)}
        {!!cursor && <SupportAction title={tx("Load more requests", "और अनुरोध देखें")} secondary disabled={busy || loading} onPress={() => void run(async () => {
          const request = listRequest.current;
          const response = await api.get<TicketSummary[]>("/support", { params: { channel, limit: 20, cursor, status: filter === "all" ? undefined : filter, ...(admin && !staffChat && reportsOnly ? { reportsOnly: 1 } : {}) } });
          if (request !== listRequest.current) return;
          setTickets(previous => {
            const seen = new Set(previous.map(row => row._id));
            return [...previous, ...response.data.filter(row => !seen.has(row._id))];
          });
          setCursor(response.headers["x-next-cursor"] || undefined);
        })} />}
      </>}
      </WorkflowScreen>
      <View pointerEvents="none"><AccountArtworkFooter wavesOnly hideWhileTyping={creating || Boolean(ticketId)} /></View>
      {admin && (
        <UserProfileModal
          visible={Boolean(profileUser)}
          userId={profileUser?._id || null}
          initialUser={profileUser as any}
          onClose={() => setProfileUser(null)}
          onBrowseAll={() => {
            setProfileUser(null);
            router.push("/staff-users" as any);
          }}
        />
      )}
    </View>
  );
}

const creamSurface = "#F7F4EC";
const border = "#DEDCD5";
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: creamSurface },
  scrollContent: { paddingBottom: 24, gap: 14 },
  header: { backgroundColor: "#14263E", borderBottomLeftRadius: 34, borderBottomRightRadius: 34, overflow: "hidden" },
  heroSun: {
    position: "absolute",
    width: 178,
    height: 178,
    borderRadius: 89,
    right: -52,
    top: -58,
    backgroundColor: "#FCC61C",
  },
  heroRay: {
    position: "absolute",
    width: 74,
    height: 210,
    borderRadius: 40,
    right: 62,
    top: 70,
    backgroundColor: "#1C3556",
    transform: [{ rotate: "-30deg" }],
  },
  headerInner: { width: "100%", maxWidth: 1000, alignSelf: "center", paddingHorizontal: 20, paddingBottom: 18, gap: 14 },
  toolbar: { flexDirection: "row", alignItems: "center", gap: 10 },
  brand: { flex: 1, minWidth: 0 },
  toolbarActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  headerButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" },
  heroTitleGroup: { paddingTop: 12, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.16)", gap: 10 },
  heroTitleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  heroTitleCopy: { flex: 1, minWidth: 0, gap: 4 },
  headerTitle: { color: "#fff", fontFamily: "Fraunces", fontSize: 29, lineHeight: 35 },
  headerDescription: { color: "rgba(255,255,255,0.82)", fontFamily: "Manrope", fontSize: 13.5, lineHeight: 19 },
  heroEmblem: {
    width: 46,
    height: 46,
    borderRadius: 15,
    backgroundColor: "rgba(255,255,255,0.11)",
    borderWidth: 1,
    borderColor: "rgba(252,198,28,0.34)",
    alignItems: "center",
    justifyContent: "center",
  },
  headerBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.1)",
    borderWidth: 1,
    borderColor: "rgba(252,198,28,0.22)",
  },
  headerBannerText: { flex: 1, minWidth: 0, color: "#FFF5CD", fontFamily: "ManropeBold", fontSize: 12.5, lineHeight: 17 },
  formCard: {
    backgroundColor: "#fff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: border,
    padding: 16,
    gap: 14,
    shadowColor: "#14263E",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 2,
  },
  formHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: border,
  },
  formHeaderIcon: { width: 40, height: 40, borderRadius: 13, backgroundColor: "#FFF1C0", alignItems: "center", justifyContent: "center" },
  formHeaderCopy: { flex: 1, minWidth: 0, gap: 2 },
  formHeading: { fontFamily: "Fraunces", fontSize: 19, lineHeight: 24, color: "#14263E" },
  formHint: { fontFamily: "Manrope", fontSize: 12.5, lineHeight: 18, color: "#536174" },
  choiceGrid: { flexDirection: "row", flexWrap: "wrap", gap: 9 },
  choiceTile: {
    flexBasis: "46%",
    flexGrow: 1,
    minWidth: 136,
    minHeight: 54,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: border,
    backgroundColor: "#FAF8F2",
  },
  choiceTileSelected: { backgroundColor: "#FFF5CD", borderColor: "#DFC052", borderWidth: 1.5 },
  choiceIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  choiceIconSelected: { backgroundColor: "#FCC61C" },
  choiceLabel: { flex: 1, color: "#14263E", fontFamily: "ManropeBold", fontSize: 12.5, lineHeight: 17 },
  choiceLabelSelected: { fontFamily: "ManropeExtraBold" },
  linkedBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: "#FFF8E1",
    borderWidth: 1,
    borderColor: "#E8D286",
  },
  linkedBannerText: { flex: 1, fontFamily: "ManropeBold", fontSize: 12.5, lineHeight: 17, color: "#14263E" },
  fieldGroup: { gap: 6, minWidth: 0 },
  fieldLabelRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  fieldLabel: { color: "#14263E", fontFamily: "ManropeBold", fontSize: 13 },
  fieldCount: { color: "#6F7B8B", fontFamily: "Manrope", fontSize: 11.5 },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: border,
    borderRadius: 14,
    backgroundColor: "#FAF8F2",
    paddingHorizontal: 14,
    paddingVertical: 11,
    color: "#14263E",
    fontFamily: "Manrope",
    fontSize: 15,
  },
  textArea: { minHeight: 116, textAlignVertical: "top", paddingTop: 12 },
  inputFocused: { borderColor: "#14263E", borderWidth: 1.5, backgroundColor: "#fff" },
  inputDisabled: { opacity: 0.65 },
  actionRow: { flexDirection: "row", flexWrap: "wrap", gap: 10, paddingTop: 4 },
  cancelButton: { flexGrow: 1, flexBasis: 108 },
  submitButton: { flexGrow: 2, flexBasis: 168 },
  actionButton: {
    minHeight: 50,
    borderRadius: 25,
    paddingHorizontal: 18,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  actionPrimary: {
    backgroundColor: "#FCC61C",
    shadowColor: "#14263E",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.16,
    shadowRadius: 8,
    elevation: 2,
  },
  actionPrimaryDisabled: { backgroundColor: "#F5E29E", shadowOpacity: 0, elevation: 0 },
  actionSecondary: { backgroundColor: "#FAF8F2", borderWidth: 1, borderColor: border },
  actionSecondaryDisabled: { opacity: 0.55 },
  actionText: { fontSize: 15, textAlign: "center" },
  actionPrimaryText: { color: "#14263E", fontFamily: "ManropeExtraBold" },
  actionSecondaryText: { color: "#14263E", fontFamily: "ManropeBold" },
  actionDisabledText: { color: "#6E6340" },
  filterPanel: { gap: 10 },
  filterGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  filterTile: { flexBasis: "46%", flexGrow: 1, minWidth: 0, gap: 5, padding: 11, borderRadius: 16, borderWidth: 1, borderColor: border, backgroundColor: "#fff" },
  selectedTile: { backgroundColor: "#FFF5CD", borderColor: "#DFC052" },
  pressed: { opacity: 0.8 },
  tileTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6, marginBottom: 3 },
  tileIcon: { width: 35, height: 35, borderRadius: 10, backgroundColor: "#F2EEE3", justifyContent: "center", alignItems: "center" },
  tileIconSelected: { backgroundColor: "#FCC61C" },
  tileHint: { color: "#536174", fontFamily: "Manrope", fontSize: 12, lineHeight: 17 },
  noticeRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  noticeCopy: { flex: 1, minWidth: 0, gap: 5 },
  errorIcon: { backgroundColor: "#F8E6DA" },
  retryButton: { alignSelf: "flex-start", minHeight: 44, flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 12, borderRadius: 12, backgroundColor: "#FFF1C0" },
  errorCard: { backgroundColor: "#FFF6F0", borderColor: "#E8C8B2" },
  empty: { alignItems: "center", gap: 8, paddingVertical: 20 },
  emptyText: { textAlign: "center", fontFamily: "Manrope", fontSize: 13, color: "#536174" },
  ticketHeading: { fontFamily: "Fraunces", fontSize: 20, lineHeight: 26, color: "#14263E" },
  messageText: { fontFamily: "Manrope", fontSize: 14.5, lineHeight: 22, color: "#14263E" },
  cardMeta: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 },
  cardTitle: { flexShrink: 1, fontFamily: "ManropeExtraBold", fontSize: 16, color: "#14263E" },
  meta: { flexShrink: 1, fontFamily: "Manrope", fontSize: 13, lineHeight: 19, color: "#536174" },
  badge: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: 10, maxWidth: "100%" },
  resolved: { backgroundColor: "#E1F2E7" },
  awaiting: { backgroundColor: "#E7EDF8" },
  activeChoiceBadge: { backgroundColor: "#FFF1C0" },
  card: { backgroundColor: "#fff", borderRadius: 18, borderWidth: 1, borderColor: border, padding: 16, gap: 10 },
  supportReply: { backgroundColor: "#FFFAE8" },
  label: { color: "#14263E", fontFamily: "ManropeBold", fontSize: 13 },
});
