import React from "react";
import { MaterialIcons } from "@/web/icons";
import { formatINR } from "../advisor/advisorQueueUtils";
import {
  formatActivityDate,
  formatDealLabel,
  getChatOfferOrPrice,
  getChatStatusMeta,
  getDealStatus,
  getLastMessagePreview,
  getParticipantInfo,
  getPropertyLine,
  getUnreadCount,
  isClosedThread,
} from "./chatsQueueUtils";

interface ChatRowProps {
  row: any;
  currentUserId?: string;
  nowMs?: number;
  onOpen: (id: string) => void;
}

export default function ChatRow({ row, currentUserId, nowMs, onOpen }: ChatRowProps) {
  const meta = getChatStatusMeta(row, currentUserId);
  const participant = getParticipantInfo(row, currentUserId);
  const property = getPropertyLine(row);
  const preview = getLastMessagePreview(row);
  const offerOrPrice = getChatOfferOrPrice(row);
  const unreadCount = getUnreadCount(row);
  const dealLabel = formatDealLabel(getDealStatus(row));
  const closed = isClosedThread(row);

  return (
    <article
      className="aq-row ch-row-grid"
      style={{ "--aq-accent": meta.accent } as React.CSSProperties}
      onClick={() => onOpen(row._id)}
    >
      <div
        className="ch-avatar-sm"
        style={{ background: meta.panelBg, color: meta.avatarFg }}
        aria-hidden="true"
      >
        {participant.initial}
        {unreadCount > 0 && !closed && <span className="ch-unread-dot" />}
      </div>

      <div className="aq-row-main">
        <div className="aq-row-meta">
          <span className="aq-row-type">{participant.roleLabel}</span>
          <span>{formatActivityDate(row, nowMs)}</span>
        </div>
        <h3 className="aq-row-title">{participant.name}</h3>
        <div className="aq-loc">
          <span className="aq-loc-icon" aria-hidden="true">
            <MaterialIcons name="home" size={14} color="#1f5fbf" />
          </span>
          <span>{property.title}</span>
        </div>
        <div className={`ch-preview${row?.blockedByMe ? " is-blocked" : ""}`} style={{ padding: "5px 10px", fontSize: 12.5 }}>
          {preview}
        </div>
      </div>

      <div className="aq-row-numbers">
        {offerOrPrice ? (
          <>
            <span className="ch-metric-label">{offerOrPrice.label}</span>
            <span className="aq-price">{formatINR(offerOrPrice.amount)}</span>
          </>
        ) : (
          <span className="aq-area">—</span>
        )}
      </div>

      <div className="aq-badges aq-row-badges">
        <span className="aq-status-pill" style={{ background: meta.bg, color: meta.color }}>
          {meta.label}
        </span>
        {unreadCount > 0 && !closed && (
          <span className="ch-unread-pill">{unreadCount.toLocaleString("en-IN")} new</span>
        )}
        {dealLabel && <span className="ch-deal-pill">{dealLabel}</span>}
      </div>

      <div className="aq-row-action">
        <button
          type="button"
          className="aq-open-btn"
          onClick={(e) => {
            e.stopPropagation();
            onOpen(row._id);
          }}
        >
          <span>Open Chat</span>
          <MaterialIcons name="arrow-forward" size={15} color="#ffc21a" />
        </button>
      </div>
    </article>
  );
}
