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
      className="aq-card ch-card"
      style={{ "--aq-accent": meta.accent } as React.CSSProperties}
      onClick={() => onOpen(row._id)}
    >
      <div className="ch-avatar-panel" style={{ background: meta.panelBg }}>
        <span className="aq-thumb-chip is-top">{participant.roleLabel}</span>
        <div
          className="ch-avatar-circle"
          style={{ background: meta.avatarBg, color: meta.avatarFg }}
          aria-hidden="true"
        >
          {participant.initial}
          {unreadCount > 0 && !closed && <span className="ch-unread-dot" />}
        </div>
        <span className="aq-thumb-chip is-bottom">{activity}</span>
      </div>

      <div className="aq-card-body">
        <div className="aq-card-top">
          <div className="aq-card-heading">
            <h3 className="aq-card-title">{participant.name}</h3>
            <div className="aq-loc">
              <span className="aq-loc-icon" aria-hidden="true">
                <MaterialIcons name="home" size={15} color="#1f5fbf" />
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
          </div>

          {offerOrPrice && (
            <div className="aq-metrics aq-card-metrics">
              <span className="ch-metric-label">{offerOrPrice.label}</span>
              <span className="aq-price">{formatINR(offerOrPrice.amount)}</span>
            </div>
          )}
        </div>

        <div className="aq-card-foot">
          <div className="aq-badges">
            <span className="aq-status-pill" style={{ background: meta.bg, color: meta.color }}>
              {meta.label}
            </span>
            {Boolean(row?.isBlocked) && closed && (
              <span
                className="aq-status-pill"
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
            className="aq-open-btn aq-card-cta"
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
