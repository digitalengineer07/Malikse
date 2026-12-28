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
  const hasExtraBadges =
    (Boolean(row?.isBlocked) && closed) || (unreadCount > 0 && !closed) || Boolean(dealLabel);

  return (
    <article
      className="ch-vcard"
      style={{ "--aq-accent": meta.accent } as React.CSSProperties}
      onClick={() => onOpen(row._id)}
    >
      <div className="ch-vcard-media" style={{ background: meta.panelBg }}>
        <div className="ch-vcard-accent" aria-hidden="true" />
        <div className="ch-vcard-media-top">
          <span className="ch-vcard-role">{participant.roleLabel}</span>
          <span className="ch-vcard-date">{activity}</span>
        </div>
        <div
          className="ch-avatar-circle"
          style={{ background: meta.avatarBg, color: meta.avatarFg }}
          aria-hidden="true"
        >
          {participant.initial}
          {unreadCount > 0 && !closed && <span className="ch-unread-dot" />}
        </div>
      </div>

      <div className="ch-vcard-body">
        <div className="ch-vcard-head">
          <h3 className="ch-vcard-title">{participant.name}</h3>

          <div className="ch-vcard-prop">
            <span className="ch-vcard-prop-icon" aria-hidden="true">
              <MaterialIcons name="home" size={14} color="#1f5fbf" />
            </span>
            <div className="ch-vcard-prop-text">
              <span className="ch-vcard-prop-title">{property.title}</span>
              {property.location && (
                <span className="ch-vcard-prop-loc">{property.location}</span>
              )}
            </div>
          </div>
        </div>

        <p
          className={`ch-vcard-snippet${
            row?.blockedByMe ? " is-blocked" : unreadCount > 0 && !closed ? " is-unread" : ""
          }`}
        >
          {preview}
        </p>

        <div className="ch-vcard-foot">
          <div className="ch-vcard-meta-row">
            {offerOrPrice ? (
              <div className="ch-vcard-price-block">
                <span className="aq-price">{formatINR(offerOrPrice.amount)}</span>
                <span className="ch-metric-label">{offerOrPrice.label}</span>
              </div>
            ) : (
              <span />
            )}

            <span
              className="aq-status-pill ch-status-dot-pill"
              style={{ background: meta.bg, color: meta.color }}
            >
              {meta.label}
            </span>
          </div>

          {hasExtraBadges && (
            <div className="aq-badges">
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
          )}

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
