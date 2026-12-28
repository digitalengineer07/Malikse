import React from "react";
import { MaterialIcons } from "@/web/icons";
import type { Listing } from "../../src/services/workflowService";
import {
  formatArea,
  formatINR,
  formatTypeLabel,
  getDateChipInfo,
  getDisplayArea,
  getDisplayTitle,
  getFullLocation,
  getStatusMeta,
  getWaitingInfo,
  shouldCheckValues,
} from "./advisorQueueUtils";
import QueueThumbnail from "./QueueThumbnail";

interface PropertyRowProps {
  item: Listing;
  nowMs?: number;
  onOpen: (item: Listing) => void;
}

export default function PropertyRow({ item, nowMs, onOpen }: PropertyRowProps) {
  const statusMeta = getStatusMeta(item.status);
  const title = getDisplayTitle(item);
  const location = getFullLocation(item);
  const area = getDisplayArea(item);
  const dateInfo = getDateChipInfo(item);
  const waiting = getWaitingInfo(item, nowMs);
  const checkValues = shouldCheckValues(item);

  return (
    <article
      className="aq-row"
      style={{ "--aq-accent": statusMeta.accent } as React.CSSProperties}
      onClick={() => onOpen(item)}
    >
      <QueueThumbnail item={item} thumbnailWidth={240} />

      <div className="aq-row-main">
        <div className="aq-row-meta">
          <span className="aq-row-type">{formatTypeLabel(item.type)}</span>
          <span>{dateInfo.formatted}</span>
        </div>
        <h3 className="aq-row-title">{title}</h3>
        <div className="aq-loc">
          <span className="aq-loc-icon" aria-hidden="true">
            <MaterialIcons name="location-on" size={14} color="#1f5fbf" />
          </span>
          <span>{location}</span>
        </div>
      </div>

      <div className="aq-row-numbers">
        <span className="aq-price">{formatINR(item.price)}</span>
        <span className="aq-area">{formatArea(area)}</span>
      </div>

      <div className="aq-badges aq-row-badges">
        <span
          className="aq-status-pill"
          style={{ background: statusMeta.bg, color: statusMeta.color }}
        >
          {statusMeta.label}
        </span>
        {waiting && (
          <span className={`aq-flag is-wait${waiting.amber ? " is-amber" : ""}`}>
            <MaterialIcons
              name="schedule"
              size={13}
              color={waiting.amber ? "#8a5d00" : "#475569"}
            />
            {waiting.label}
          </span>
        )}
        {checkValues && (
          <span className="aq-flag is-check">
            <MaterialIcons name="error-outline" size={13} color="#c0392b" />
            Check values
          </span>
        )}
      </div>

      <div className="aq-row-action">
        <button
          type="button"
          className="aq-open-btn"
          onClick={(e) => {
            e.stopPropagation();
            onOpen(item);
          }}
        >
          <span>Open Review</span>
          <MaterialIcons name="arrow-forward" size={15} color="#ffc21a" />
        </button>
      </div>
    </article>
  );
}
