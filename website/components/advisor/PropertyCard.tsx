import React from "react";
import { MaterialIcons } from "@/web/icons";
import type { Listing } from "../../src/services/workflowService";
import {
  formatArea,
  formatINR,
  getDisplayArea,
  getDisplayTitle,
  getFullLocation,
  getStatusMeta,
  getWaitingInfo,
  shouldCheckValues,
} from "./advisorQueueUtils";
import QueueThumbnail from "./QueueThumbnail";

interface PropertyCardProps {
  item: Listing;
  nowMs?: number;
  onOpen: (item: Listing) => void;
}

export default function PropertyCard({ item, nowMs, onOpen }: PropertyCardProps) {
  const statusMeta = getStatusMeta(item.status);
  const title = getDisplayTitle(item);
  const location = getFullLocation(item);
  const area = getDisplayArea(item);
  const waiting = getWaitingInfo(item, nowMs);
  const checkValues = shouldCheckValues(item);

  return (
    <article
      className="aq-card"
      style={{ "--aq-accent": statusMeta.accent } as React.CSSProperties}
      onClick={() => onOpen(item)}
    >
      <QueueThumbnail item={item} showChips thumbnailWidth={560} />

      <div className="aq-card-body">
        <div className="aq-card-top">
          <div className="aq-card-heading">
            <h3 className="aq-card-title">{title}</h3>
            <div className="aq-loc">
              <span className="aq-loc-icon" aria-hidden="true">
                <MaterialIcons name="location-on" size={15} color="#1f5fbf" />
              </span>
              <span>{location}</span>
            </div>
          </div>

          <div className="aq-metrics aq-card-metrics">
            <span className="aq-price">{formatINR(item.price)}</span>
            <span className="aq-area">{formatArea(area)}</span>
          </div>
        </div>

        <div className="aq-card-foot">
          <div className="aq-badges">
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

          <button
            type="button"
            className="aq-open-btn aq-card-cta"
            onClick={(e) => {
              e.stopPropagation();
              onOpen(item);
            }}
          >
            <span>Open Review</span>
            <MaterialIcons name="arrow-forward" size={16} color="#ffc21a" />
          </button>
        </div>
      </div>
    </article>
  );
}
