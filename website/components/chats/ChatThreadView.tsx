import React, { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet } from "react-native";
import { MaterialIcons } from "@/web/icons";
import api from "../../src/services/authService";
import { siteVisitService } from "../../src/services/siteVisitService";
import type { Deal } from "../../src/types/deal.types";
import type { SiteVisit } from "../../src/types/siteVisit.types";
import { formatINR } from "../advisor/advisorQueueUtils";
import PropertyImage from "../PropertyImage";
import { getVisitStatusMeta } from "../visits/siteVisitsQueueUtils";
import { extractId, isSoldToBuyer } from "./chatsQueueUtils";
import "./ChatThread.css";

interface ChatThreadViewProps {
  selectedId: string;
  user: any;
  conversation: any;
  messagesData: any;
  combinedError: string;
  loading: boolean;
  isBuyer: boolean;
  isStaffViewer: boolean;
  isAssignedStaff: boolean;
  otherId: string;
  otherObj: any;
  isBlockedByMe: boolean;
  conversationBlocked: boolean;
  needsTermsAcceptance: boolean;
  blockConfirm: boolean;
  setBlockConfirm: (v: boolean) => void;
  blockBusy: boolean;
  showBlockedHistory: boolean;
  setShowBlockedHistory: (v: boolean) => void;
  termsBusy: boolean;
  dealId: string;
  deal: Deal | null;
  isSold: boolean;
  isClosedConversation: boolean;
  ownProposal: boolean;
  confirmMarkSold: boolean;
  dealBusy: boolean;
  actionBusy: boolean;
  draftText: string;
  setDraftText: (v: string) => void;
  onSendMessage: () => Promise<void>;
  onLoadEarlier: () => void;
  onToggleBlock: () => Promise<void>;
  onAcceptTerms: () => Promise<void>;
  onCloseDeal: () => Promise<void>;
  onMarkPropertySold: () => Promise<void>;
  onCancelMarkSold: () => void;
  onOpenProfile: () => void;
  onOpenReport: () => void;
  onOpenTerms: () => void;
  onOpenDeal: () => void;
  onOpenProperty: (propertyId: string) => void;
  onOpenVisit: (visitId: string) => void;
  onManageVisits: () => void;
}

const BUYER_QUICK_REPLIES = [
  "Is this property still available?",
  "Can we schedule a site visit?",
  "Is the price negotiable?",
  "Please share more details.",
];

const STAFF_QUICK_REPLIES = [
  "Thanks for your interest!",
  "Is the visit time okay for you?",
  "The price is negotiable.",
  "Please share your preferred time.",
];

function formatDayLabel(raw?: string, nowMs = Date.now()): string {
  const ms = raw ? Date.parse(raw) : 0;
  if (!ms || !Number.isFinite(ms)) return "Recent";
  const date = new Date(ms);
  const now = new Date(nowMs);
  const dayKey = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  if (dayKey(date) === dayKey(now)) return "Today";
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

function formatTimeIST(raw?: string): string {
  const ms = raw ? Date.parse(raw) : 0;
  if (!ms || !Number.isFinite(ms)) return "";
  return new Date(ms).toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  });
}

function formatVisitDateShort(dateStr?: string): string {
  if (!dateStr) return "Date pending";
  const parsed = new Date(`${dateStr}T12:00:00+05:30`);
  if (!Number.isFinite(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

export default function ChatThreadView(props: ChatThreadViewProps) {
  const {
    selectedId,
    user,
    conversation: c,
    messagesData,
    combinedError,
    loading,
    isBuyer,
    isStaffViewer,
    isAssignedStaff,
    otherId,
    otherObj,
    isBlockedByMe,
    conversationBlocked,
    needsTermsAcceptance,
    blockConfirm,
    setBlockConfirm,
    blockBusy,
    showBlockedHistory,
    setShowBlockedHistory,
    termsBusy,
    dealId,
    deal,
    isSold,
    isClosedConversation,
    ownProposal,
    confirmMarkSold,
    dealBusy,
    actionBusy,
    draftText,
    setDraftText,
    onSendMessage,
    onLoadEarlier,
    onToggleBlock,
    onAcceptTerms,
    onCloseDeal,
    onMarkPropertySold,
    onCancelMarkSold,
    onOpenProfile,
    onOpenReport,
    onOpenTerms,
    onOpenDeal,
    onOpenProperty,
    onOpenVisit,
    onManageVisits,
  } = props;

  const [detailsOpen, setDetailsOpen] = useState(false);
  const [propertyPhoto, setPropertyPhoto] = useState<string | null>(null);
  const [visits, setVisits] = useState<SiteVisit[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const didInitialScrollRef = useRef(false);

  const propertyId = extractId(c?.propertyId);
  const peerName = otherObj?.name || (isBuyer ? "Assigned staff" : "Buyer");
  const peerInitial = String(peerName).trim().charAt(0).toUpperCase() || "A";
  const propertyTitle = c?.propertyId?.title || "Property conversation";
  const loc = c?.propertyId?.location;
  const propertyLocation = loc
    ? [loc.block, loc.district, loc.state].filter(Boolean).join(", ")
    : "";
  const priceNum = Number(c?.propertyId?.price || 0);

  // Reset scroll flag when switching conversations.
  useEffect(() => {
    didInitialScrollRef.current = false;
    setDetailsOpen(false);
    setPropertyPhoto(null);
    setVisits([]);
  }, [selectedId]);

  // Fetch public property cover photo (inquiry populate omits media.photos).
  useEffect(() => {
    if (!propertyId) return;
    let active = true;
    void api
      .get(`/properties/${propertyId}`)
      .then((res) => {
        if (!active) return;
        const photos = res.data?.media?.photos;
        const first = Array.isArray(photos)
          ? photos.find((u: any) => typeof u === "string" && u.trim())
          : null;
        setPropertyPhoto(first || null);
      })
      .catch(() => {
        if (active) setPropertyPhoto(null);
      });
    return () => {
      active = false;
    };
  }, [propertyId]);

  // Fetch real site visits scoped to this property & conversation.
  useEffect(() => {
    if (!propertyId || !selectedId) return;
    let active = true;
    void siteVisitService
      .listVisits({ propertyId, limit: 20 })
      .then((res) => {
        if (!active) return;
        const related = res.items.filter(
          (v) =>
            !v.inquiryId ||
            v.inquiryId === selectedId ||
            (extractId(v.buyerId) === extractId(c?.buyerId) &&
              (!v.staffId || extractId(v.staffId) === extractId(c?.staffId))),
        );
        setVisits(related);
      })
      .catch(() => {
        if (active) setVisits([]);
      });
    return () => {
      active = false;
    };
  }, [propertyId, selectedId, c?.buyerId, c?.staffId]);

  // Close modals on Escape key.
  useEffect(() => {
    if (!blockConfirm && !detailsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setBlockConfirm(false);
        setDetailsOpen(false);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [blockConfirm, detailsOpen, setBlockConfirm]);

  // Combine initial inquiry message, replies, and real site visit events chronologically.
  const timeline = useMemo(() => {
    const entries: Array<
      | { kind: "msg"; id: string; mine: boolean; text: string; offer?: number; createdAt?: string; ts: number }
      | { kind: "visit"; id: string; visit: SiteVisit; createdAt?: string; ts: number }
    > = [];

    if (c && (c.message || c.offerAmount)) {
      const createdAt = c.createdAt;
      entries.push({
        kind: "msg",
        id: `init-${c._id}`,
        mine: extractId(c.buyerId) === user?.id,
        text: String(c.message || ""),
        offer: Number(c.offerAmount || 0) > 0 ? Number(c.offerAmount) : undefined,
        createdAt,
        ts: createdAt ? Date.parse(createdAt) || 0 : 0,
      });
    }

    const msgList = Array.isArray(messagesData?.messages) ? messagesData.messages : [];
    msgList.forEach((m: any, idx: number) => {
      const createdAt = m.createdAt;
      entries.push({
        kind: "msg",
        id: m._id || `m-${idx}`,
        mine: extractId(m.senderId) === user?.id,
        text: String(m.text || ""),
        createdAt,
        ts: createdAt ? Date.parse(createdAt) || 0 : 0,
      });
    });

    for (const v of visits) {
      const createdAt = v.createdAt || v.updatedAt;
      entries.push({
        kind: "visit",
        id: `visit-${v._id}`,
        visit: v,
        createdAt,
        ts: createdAt ? Date.parse(createdAt) || 0 : 0,
      });
    }

    return entries.sort((a, b) => a.ts - b.ts);
  }, [c, messagesData?.messages, visits, user?.id]);

  // Auto-scroll to bottom on open or when already near bottom.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (!didInitialScrollRef.current || distanceFromBottom < 160) {
      el.scrollTop = el.scrollHeight;
      didInitialScrollRef.current = true;
    }
  }, [timeline.length]);

  // Auto-grow textarea height smoothly.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 130)}px`;
  }, [draftText]);

  const statusTone = isClosedConversation
    ? isSoldToBuyer(c)
      ? "is-ok"
      : "is-info"
    : conversationBlocked
      ? "is-bad"
      : "";
  const statusLabel = isSold
    ? c?.status === "accepted" || deal?.status === "completed"
      ? "Sold"
      : "Chat closed"
    : isClosedConversation
      ? "Chat closed"
      : conversationBlocked
        ? "Blocked"
        : String(c?.status || "pending");

  const showDealStrip = Boolean(dealId || (isAssignedStaff && !isClosedConversation));
  const quickReplies = isBuyer ? BUYER_QUICK_REPLIES : STAFF_QUICK_REPLIES;
  const composerActive = !isClosedConversation && !conversationBlocked && !needsTermsAcceptance;

  const renderSidebar = () => (
    <>
      <div className="cht-side-card">
        <div className="cht-prop-thumb">
          {propertyPhoto ? (
            <PropertyImage
              source={{ uri: propertyPhoto }}
              thumbnailWidth={480}
              resizeMode="cover"
              style={StyleSheet.absoluteFill}
            />
          ) : (
            <MaterialIcons name="home-work" size={38} color="#1f5fbf" />
          )}
        </div>
        <h3 style={{ marginBottom: 4 }}>{propertyTitle}</h3>
        {propertyLocation && (
          <div className="aq-loc">
            <span className="aq-loc-icon" aria-hidden="true">
              <MaterialIcons name="location-on" size={14} color="#1f5fbf" />
            </span>
            <span>{propertyLocation}</span>
          </div>
        )}
        {priceNum > 0 && (
          <div className="aq-price" style={{ fontSize: 19, marginTop: 8 }}>
            {formatINR(priceNum)}
          </div>
        )}
        <div className="cht-side-prop-foot">
          <span className={`cht-status-dot ${statusTone}`}>{statusLabel}</span>
          {propertyId && (
            <button
              type="button"
              className="cht-pill-btn"
              onClick={() => onOpenProperty(propertyId)}
            >
              View property ↗
            </button>
          )}
        </div>
      </div>

      <div className="cht-side-card">
        <h3>Visit requests</h3>
        {visits.length === 0 ? (
          <p style={{ margin: 0, fontSize: 13, color: "#667085" }}>
            No site visits scheduled for this conversation yet.
          </p>
        ) : (
          [...visits]
            .sort((a, b) => Date.parse(b.createdAt || "") - Date.parse(a.createdAt || ""))
            .slice(0, 3)
            .map((v) => {
              const vMeta = getVisitStatusMeta(v.status);
              return (
                <button
                  key={v._id}
                  type="button"
                  className="cht-vr"
                  onClick={() => onOpenVisit(v._id)}
                >
                  <span className="cht-vr-ic" aria-hidden="true">
                    <MaterialIcons name="event" size={18} color="#1f5fbf" />
                  </span>
                  <span className="cht-vr-body">
                    <b>{formatVisitDateShort(v.scheduledDate)}</b>
                    <small>
                      {v.slotLabel} · {v.visitorsCount} visitor{v.visitorsCount > 1 ? "s" : ""}
                    </small>
                  </span>
                  <span
                    className="cht-ev-chip"
                    style={{ background: vMeta.bg, color: vMeta.color }}
                  >
                    {vMeta.label}
                  </span>
                </button>
              );
            })
        )}
        <button
          type="button"
          className="aq-open-btn"
          style={{ width: "100%", marginTop: 12, minHeight: 42 }}
          onClick={onManageVisits}
        >
          <span>Manage visits</span>
          <MaterialIcons name="arrow-forward" size={16} color="#ffc21a" />
        </button>
      </div>

      <div className="cht-tip">
        <MaterialIcons name="verified-user" size={20} color="#15683f" />
        <span>
          <b>Stay safe.</b> Keep payments and documents inside MalikSe and never share OTPs in chat.
        </span>
      </div>
    </>
  );

  if (!c && loading) {
    return (
      <div className="cht-grid">
        <div className="aq-skel" style={{ height: 540, borderRadius: 32 }} />
        <div className="aq-skel" style={{ height: 320, borderRadius: 28 }} />
      </div>
    );
  }

  if (!c) {
    return (
      <div className="aq-state-card" style={{ marginTop: -40, position: "relative", zIndex: 2 }} role="alert">
        <div className="aq-state-icon is-err">
          <MaterialIcons name="error-outline" size={30} color="#c0392b" />
        </div>
        <h2>Conversation unavailable</h2>
        <p>{combinedError || "This conversation could not be loaded."}</p>
      </div>
    );
  }

  let prevDay = "";

  return (
    <>
      <div className="cht-grid">
        <section className="cht-card" aria-label={`Conversation with ${peerName}`}>
          {/* Header */}
          <header className="cht-head">
            <button
              type="button"
              className={`cht-head-peer${isStaffViewer && otherId ? " is-clickable" : ""}`}
              disabled={!isStaffViewer || !otherId}
              onClick={() => {
                if (isStaffViewer && otherId) onOpenProfile();
              }}
            >
              <span className="cht-av" aria-hidden="true">
                {peerInitial}
              </span>
              <span className="cht-peer-meta">
                <h2>{peerName}</h2>
                <small>{propertyTitle}</small>
              </span>
            </button>

            <div className="cht-head-actions">
              {Boolean(isStaffViewer && otherId) && (
                <button type="button" className="cht-pill-btn is-yellow" onClick={onOpenProfile}>
                  <MaterialIcons name="person-outline" size={15} color="#8a5d00" />
                  <span>Profile</span>
                </button>
              )}

              {Boolean(user?.role !== "admin" && otherId) && (
                <button
                  type="button"
                  className={`cht-pill-btn ${isBlockedByMe ? "is-ok" : "is-danger"}`}
                  disabled={blockBusy}
                  onClick={() => {
                    if (isBlockedByMe) void onToggleBlock();
                    else setBlockConfirm(true);
                  }}
                >
                  <MaterialIcons
                    name={isBlockedByMe ? "lock-open" : "block"}
                    size={14}
                    color={isBlockedByMe ? "#1c7c4d" : "#c0392b"}
                  />
                  <span>{blockBusy ? "Updating…" : isBlockedByMe ? "Unblock" : "Block"}</span>
                </button>
              )}

              {user?.role !== "admin" && (
                <button type="button" className="cht-pill-btn is-danger" onClick={onOpenReport}>
                  <MaterialIcons name="flag" size={14} color="#c0392b" />
                  <span>Report</span>
                </button>
              )}

              <span className={`cht-status-dot ${statusTone}`}>{statusLabel}</span>

              <button
                type="button"
                className="cht-pill-btn cht-det-btn"
                onClick={() => setDetailsOpen(true)}
              >
                Details
              </button>
            </div>
          </header>

          {/* Deal toolbar */}
          {showDealStrip && (
            <div className="cht-deal-strip">
              <div className="cht-deal-btns">
                {Boolean(dealId) && (
                  <button type="button" className="cht-pill-btn" onClick={onOpenDeal}>
                    View offer &amp; deal
                  </button>
                )}
                {isAssignedStaff &&
                  !isClosedConversation &&
                  (!dealId ||
                    (deal !== null &&
                      ["offered", "countered", "accepted", "token_paid"].includes(deal.status) &&
                      !(deal.status === "countered" && ownProposal))) &&
                  (!confirmMarkSold || !deal || !["accepted", "token_paid"].includes(deal.status) ? (
                    <button
                      type="button"
                      disabled={dealBusy}
                      className="cht-pill-btn is-navy"
                      onClick={() => void onCloseDeal()}
                    >
                      <MaterialIcons name="task-alt" size={15} color="#ffc21a" />
                      <span>{dealBusy ? "Closing deal…" : "Close deal"}</span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={dealBusy}
                        className="cht-pill-btn is-emerald"
                        onClick={() => void onMarkPropertySold()}
                      >
                        <MaterialIcons name="sell" size={15} color="#ffffff" />
                        <span>{dealBusy ? "Marking sold…" : "Mark property sold"}</span>
                      </button>
                      <button
                        type="button"
                        disabled={dealBusy}
                        className="cht-pill-btn"
                        onClick={onCancelMarkSold}
                      >
                        Cancel
                      </button>
                    </>
                  ))}
              </div>
              {isAssignedStaff && deal !== null && (
                <span className="cht-deal-status">
                  {isSold
                    ? deal.status === "completed"
                      ? "Deal closed · Property marked sold"
                      : "Property sold · Conversation closed"
                    : deal.status === "countered" && ownProposal
                      ? "Counteroffer sent · Waiting for buyer"
                      : ["accepted", "token_paid"].includes(deal.status) && confirmMarkSold
                        ? "Confirm to mark sold & lock chat."
                        : `Deal status: ${deal.status.replaceAll("_", " ")}`}
                </span>
              )}
            </div>
          )}

          {Boolean(combinedError) && (
            <div className="cht-err-strip" role="alert">
              <MaterialIcons name="error-outline" size={17} color="#c0392b" />
              <span>{combinedError}</span>
            </div>
          )}

          {/* Blocked curtain OR live messages stream */}
          {isBlockedByMe && !showBlockedHistory ? (
            <div className="cht-blocked-curtain">
              <MaterialIcons name="block" size={34} color="#c0392b" />
              <h3>Messages from {peerName} are hidden</h3>
              <p>You blocked this user. They cannot send you new messages or inquiries.</p>
              <div className="cht-blocked-actions">
                <button
                  type="button"
                  disabled={blockBusy}
                  className="cht-pill-btn is-ok"
                  onClick={() => void onToggleBlock()}
                >
                  {blockBusy ? "Updating…" : "Unblock user"}
                </button>
                <button type="button" className="cht-pill-btn is-danger" onClick={onOpenReport}>
                  Report conversation
                </button>
                <button
                  type="button"
                  className="cht-pill-btn"
                  onClick={() => setShowBlockedHistory(true)}
                >
                  View hidden messages
                </button>
              </div>
            </div>
          ) : (
            <div ref={scrollRef} className="cht-msgs" aria-live="polite">
              {messagesData?.nextBefore != null && (
                <button
                  type="button"
                  className="cht-pill-btn cht-earlier-btn"
                  disabled={actionBusy}
                  onClick={onLoadEarlier}
                >
                  Load earlier messages
                </button>
              )}

              {timeline.map((entry) => {
                const day = formatDayLabel(entry.createdAt);
                const showDay = day !== prevDay;
                prevDay = day;

                return (
                  <React.Fragment key={entry.id}>
                    {showDay && <div className="cht-day">{day}</div>}

                    {entry.kind === "visit" ? (
                      <button
                        type="button"
                        className="cht-ev"
                        onClick={() => onOpenVisit(entry.visit._id)}
                      >
                        <span className="cht-ev-ic" aria-hidden="true">
                          <MaterialIcons name="event" size={20} color="#1f5fbf" />
                        </span>
                        <span className="cht-ev-body">
                          <b>Site visit requested</b>
                          <small>
                            {formatVisitDateShort(entry.visit.scheduledDate)} ·{" "}
                            {entry.visit.slotLabel} · {entry.visit.visitorsCount} visitor
                            {entry.visit.visitorsCount > 1 ? "s" : ""}
                          </small>
                        </span>
                        <span className="cht-ev-side">
                          <span className="cht-ev-chip">
                            {getVisitStatusMeta(entry.visit.status).label}
                          </span>
                          <span className="cht-ev-tm">{formatTimeIST(entry.createdAt)}</span>
                        </span>
                      </button>
                    ) : (
                      <div className={`cht-msg ${entry.mine ? "is-me" : "is-them"}`}>
                        <div className="cht-bub">
                          {entry.text}
                          {entry.offer && (
                            <div className="cht-offer-pill">
                              Offer: {formatINR(entry.offer)}
                            </div>
                          )}
                        </div>
                        <div className="cht-meta">
                          <span>{formatTimeIST(entry.createdAt)}</span>
                          {entry.mine && <span className="cht-tick" aria-label="Sent">✓</span>}
                        </div>
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          )}

          {/* Quick replies + Composer OR status banner */}
          {isClosedConversation ? (
            <div className="cht-ban is-ok">
              <MaterialIcons name="check-circle" size={18} color="#1c7c4d" />
              <span>
                {isSold && (c.status === "rejected" || messagesData?.inquiryStatus === "rejected")
                  ? "This property has been sold. This conversation is now closed."
                  : isSold
                    ? "This property is sold. This conversation is read-only."
                    : "This conversation is closed and read-only."}
              </span>
            </div>
          ) : conversationBlocked ? (
            <div className="cht-ban is-bad">
              <MaterialIcons name="block" size={18} color="#c0392b" />
              <span>
                {isBlockedByMe
                  ? `You blocked ${peerName}. They can't message you.`
                  : "Messaging is disabled because a participant blocked interaction."}
              </span>
              {isBlockedByMe && (
                <div className="cht-ban-actions">
                  <button
                    type="button"
                    disabled={blockBusy}
                    className="cht-pill-btn"
                    onClick={() => void onToggleBlock()}
                  >
                    {blockBusy ? "Updating…" : "Unblock"}
                  </button>
                  <button type="button" className="cht-pill-btn is-danger" onClick={onOpenReport}>
                    Report
                  </button>
                </div>
              )}
            </div>
          ) : needsTermsAcceptance ? (
            <div className="cht-ban is-warn">
              <MaterialIcons name="info-outline" size={18} color="#8a5d00" />
              <span>
                Accept MalikSe&apos;s Terms &amp; Conditions to send messages or offers.
              </span>
              <div className="cht-ban-actions">
                <button
                  type="button"
                  disabled={termsBusy}
                  className="cht-pill-btn is-navy"
                  onClick={() => void onAcceptTerms()}
                >
                  {termsBusy ? "Saving…" : "Accept Terms"}
                </button>
                <button type="button" className="cht-pill-btn" onClick={onOpenTerms}>
                  Read Terms
                </button>
              </div>
            </div>
          ) : (
            <>
              {composerActive && (
                <div className="cht-qr" aria-label="Quick replies">
                  {quickReplies.map((reply) => (
                    <button
                      key={reply}
                      type="button"
                      onClick={() => {
                        setDraftText(reply);
                        window.setTimeout(() => {
                          const el = textareaRef.current;
                          if (el) {
                            el.focus();
                            el.setSelectionRange(reply.length, reply.length);
                          }
                        }, 0);
                      }}
                    >
                      {reply}
                    </button>
                  ))}
                </div>
              )}

              <div className="cht-cp">
                <div className="cht-ta">
                  <textarea
                    ref={textareaRef}
                    rows={1}
                    value={draftText}
                    onChange={(e) => setDraftText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        if (!actionBusy && draftText.trim()) void onSendMessage();
                      }
                    }}
                    placeholder="Write a message…"
                    aria-label="Message"
                  />
                </div>
                <button
                  type="button"
                  className="cht-send"
                  disabled={actionBusy || !draftText.trim()}
                  onClick={() => void onSendMessage()}
                >
                  <MaterialIcons name="send" size={17} color="#ffc21a" />
                  <span>Send</span>
                </button>
              </div>
            </>
          )}
        </section>

        <aside className="cht-side">{renderSidebar()}</aside>
      </div>

      {/* Block confirmation modal */}
      {blockConfirm && !isBlockedByMe && (
        <div
          className="cht-ov"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setBlockConfirm(false);
          }}
        >
          <div className="cht-md" role="dialog" aria-modal="true" aria-label={`Block ${peerName}`}>
            <h2>Block {peerName}?</h2>
            <p>
              They will no longer be able to send you messages or new inquiries. You can unblock
              them anytime or report this conversation.
            </p>
            <div className="cht-md-foot">
              <button
                type="button"
                disabled={blockBusy}
                className="cht-pill-btn"
                onClick={() => setBlockConfirm(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={blockBusy}
                className="cht-pill-btn is-danger"
                onClick={() => void onToggleBlock()}
              >
                {blockBusy ? "Blocking…" : "Block"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile details modal */}
      {detailsOpen && (
        <div
          className="cht-ov"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDetailsOpen(false);
          }}
        >
          <div className="cht-md" role="dialog" aria-modal="true" aria-label="Conversation details">
            <div style={{ display: "grid", gap: 14 }}>{renderSidebar()}</div>
            <div className="cht-md-foot">
              <button type="button" className="cht-pill-btn" onClick={() => setDetailsOpen(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
