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

interface ChatTableProps {
  items: any[];
  currentUserId?: string;
  nowMs?: number;
  onOpen: (id: string) => void;
}

export default function ChatTable({ items, currentUserId, nowMs, onOpen }: ChatTableProps) {
  return (
    <div className="aq-table-scroll">
      <table className="aq-table ch-table" aria-label="Conversations table">
        <thead>
          <tr>
            <th scope="col">Participant</th>
            <th scope="col">Property</th>
            <th scope="col">Last message</th>
            <th scope="col">Amount</th>
            <th scope="col">Status</th>
            <th scope="col">Action</th>
          </tr>
        </thead>
        <tbody>
          {items.map((row) => {
            const meta = getChatStatusMeta(row, currentUserId);
            const participant = getParticipantInfo(row, currentUserId);
            const property = getPropertyLine(row);
            const preview = getLastMessagePreview(row);
            const offerOrPrice = getChatOfferOrPrice(row);
            const unreadCount = getUnreadCount(row);
            const dealLabel = formatDealLabel(getDealStatus(row));
            const closed = isClosedThread(row);

            return (
              <tr
                key={row._id}
                style={{ "--aq-accent": meta.accent } as React.CSSProperties}
                onClick={() => onOpen(row._id)}
              >
                <td>
                  <div className="aq-table-prop">
                    <div
                      className="ch-avatar-xs"
                      style={{ background: meta.panelBg, color: meta.avatarFg }}
                      aria-hidden="true"
                    >
                      {participant.initial}
                      {unreadCount > 0 && !closed && <span className="ch-unread-dot" style={{ width: 11, height: 11 }} />}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div className="aq-table-title">{participant.name}</div>
                      <div className="aq-table-date">
                        {participant.roleLabel} · {formatActivityDate(row, nowMs)}
                      </div>
                    </div>
                  </div>
                </td>
                <td>
                  <div className="aq-loc" style={{ maxWidth: 210 }}>
                    <span>{property.title}</span>
                  </div>
                </td>
                <td>
                  <div
                    style={{
                      maxWidth: 230,
                      fontSize: 13,
                      color: row?.blockedByMe ? "#c0392b" : "#334155",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {preview}
                  </div>
                </td>
                <td>
                  {offerOrPrice ? (
                    <div>
                      <div className="ch-metric-label">{offerOrPrice.label}</div>
                      <span className="aq-price" style={{ fontSize: 15.5 }}>
                        {formatINR(offerOrPrice.amount)}
                      </span>
                    </div>
                  ) : (
                    <span className="aq-area">—</span>
                  )}
                </td>
                <td>
                  <div className="aq-badges">
                    <span className="aq-status-pill" style={{ background: meta.bg, color: meta.color }}>
                      {meta.label}
                    </span>
                    {unreadCount > 0 && !closed && (
                      <span className="ch-unread-pill">{unreadCount.toLocaleString("en-IN")} new</span>
                    )}
                    {dealLabel && <span className="ch-deal-pill">{dealLabel}</span>}
                  </div>
                </td>
                <td>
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
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
