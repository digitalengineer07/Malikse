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
  isSoldToBuyer,
} from "./chatsQueueUtils";

interface ChatCardProps {
  row: any;
  currentUserId?: string;
  nowMs?: number;
  onOpen: (id: string) => void;
}

export default function ChatCard({ row, currentUserId, nowMs, onOpen }: ChatCardProps) {
  const meta = getChatStatusMeta(row, currentUserId);
  const participant = getParticipantInfo(row, currentUserId);
  const property = getPropertyLine(row);
  const preview = getLastMessagePreview(row);
  const offerOrPrice = getChatOfferOrPrice(row);
  const unreadCount = getUnreadCount(row);
  const dealLabel = formatDealLabel(getDealStatus(row));
  const closed = isClosedThread(row);
  const sold = isSoldToBuyer(row);
  const activity = formatActivityDate(row, nowMs);

  return (
    <article
      className="ch-vcard"
      style={{ "--aq-accent": meta.accent } as React.CSSProperties}
      onClick={() => onOpen(row._id)}
    >
      <div className="ch-vcard-media" style={{ background: meta.panelBg }}>
        <span className="ch-vcard-role">{participant.roleLabel}</span>
        <div
          className="ch-avatar-circle"
          style={{ background: meta.avatarBg, color: meta.avatarFg }}
          aria-hidden="true"
        >
          {participant.initial}
          {unreadCount > 0 && !closed && <span className="ch-unread-dot" />}
        </div>
        <span className="ch-vcard-date">{activity}</span>
      </div>

      <div className="ch-vcard-body">
        <h3 className="ch-vcard-title">{participant.name}</h3>

        <div className="aq-loc">
          <span className="aq-loc-icon" aria-hidden="true">
            <MaterialIcons name="location-on" size={14} color="#1f5fbf" />
          </span>
          <span>
            {property.title}
            {property.location ? ` · ${property.location}` : ""}
          </span>
        </div>

        <p
          className={`ch-preview${
            row?.blockedByMe ? " is-blocked" : unreadCount > 0 && !closed ? " is-unread" : ""
          }`}
        >
          {preview}
        </p>

        {offerOrPrice && (
          <div className="ch-vcard-price-row">
            <span className="aq-price">{formatINR(offerOrPrice.amount)}</span>
            <span className="ch-metric-label">{offerOrPrice.label}</span>
          </div>
        )}

        <div className="ch-vcard-foot">
          <div className="aq-badges">
            <span
              className="aq-status-pill ch-status-dot-pill"
              style={{ background: meta.bg, color: meta.color }}
            >
              {meta.label}
            </span>
            {Boolean(row?.isBlocked) && closed && (
              <span
                className="aq-status-pill ch-status-dot-pill"
                style={{
                  background: sold ? "#e4f5ec" : "#eef2f6",
                  color: sold ? "#1c7c4d" : "#475569",
                }}
              >
                {sold ? "Sold" : "Chat closed"}
              </span>
            )}
            {unreadCount > 0 && !closed && (
              <span className="ch-unread-pill">
                {unreadCount.toLocaleString("en-IN")} new
              </span>
            )}
            {dealLabel && <span className="ch-deal-pill">{dealLabel}</span>}
          </div>

          <button
            type="button"
            className="aq-open-btn ch-vcard-cta"
            onClick={(e) => {
              e.stopPropagation();
              onOpen(row._id);
            }}
          >
            <span>Open Chat</span>
            <MaterialIcons name="arrow-forward" size={16} color="#ffc21a" />
          </button>
        </div>
      </div>
    </article>
  );
}
