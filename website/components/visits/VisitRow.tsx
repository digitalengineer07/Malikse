import React from "react";
import { MaterialIcons } from "@/web/icons";
import type { SiteVisit } from "../../src/types/siteVisit.types";
import {
  formatTypeLabel,
  formatVisitAdvisorSummary,
  formatVisitDateLong,
  formatVisitSlot,
  getVisitHints,
  getVisitLocation,
  getVisitPropertyTitle,
  getVisitStatusMeta,
  type TxFn,
} from "./siteVisitsQueueUtils";
import VisitThumbnail from "./VisitThumbnail";

interface VisitRowProps {
  visit: SiteVisit;
  currentUserId?: string;
  showBuyerName?: boolean;
  nowMs?: number;
  onOpen: (visit: SiteVisit) => void;
  tx: TxFn;
}

export default function VisitRow({
  visit,
  currentUserId,
  showBuyerName = false,
  nowMs,
  onOpen,
  tx,
}: VisitRowProps) {
  const statusMeta = getVisitStatusMeta(visit.status, tx);
  const title = getVisitPropertyTitle(visit, tx);
  const location = getVisitLocation(visit, tx);
  const advisor = formatVisitAdvisorSummary(visit, tx);
  const hints = getVisitHints(visit, nowMs, tx);
  const showBuyerCode = Boolean(
    visit.checkInCode && currentUserId && visit.buyerId?._id === currentUserId,
  );

  return (
    <article
      className="aq-row sv-row-grid"
      style={{ "--aq-accent": statusMeta.accent } as React.CSSProperties}
      onClick={() => onOpen(visit)}
    >
      <VisitThumbnail visit={visit} thumbnailWidth={240} />

      <div className="aq-row-main">
        <div className="aq-row-meta">
          <span className="aq-row-type">
            {visit.propertyId?.type ? formatTypeLabel(visit.propertyId.type) : tx("Property", "प्रॉपर्टी")}
          </span>
          <span>{advisor}</span>
          {showBuyerName && Boolean(visit.buyerId?.name) && (
            <span>
              {tx("Buyer", "खरीदार")}: {visit.buyerId?.name}
            </span>
          )}
        </div>
        <h3 className="aq-row-title">{title}</h3>
        <div className="aq-loc">
          <span className="aq-loc-icon" aria-hidden="true">
            <MaterialIcons name="location-on" size={14} color="#1f5fbf" />
          </span>
          <span>{location}</span>
        </div>
      </div>

      <div className="aq-row-numbers sv-row-schedule">
        <span className="sv-schedule-date">{formatVisitDateLong(visit.scheduledDate)}</span>
        <span className="sv-schedule-slot">{formatVisitSlot(visit)}</span>
      </div>

      <div className="aq-badges aq-row-badges">
        <span
          className="aq-status-pill"
          style={{ background: statusMeta.bg, color: statusMeta.color }}
        >
          {statusMeta.label}
        </span>
        {showBuyerCode && (
          <span className="sv-code-pill">
            <span>{tx("CODE", "कोड")}</span>
            <b>{visit.checkInCode}</b>
          </span>
        )}
        {hints.map((hint) => (
          <span
            key={hint.label}
            className={`aq-flag ${hint.tone === "warn" ? "is-check" : "is-wait is-amber"}`}
          >
            {hint.label}
          </span>
        ))}
      </div>

      <div className="aq-row-action">
        <button
          type="button"
          className="aq-open-btn"
          onClick={(e) => {
            e.stopPropagation();
            onOpen(visit);
          }}
        >
          <span>{tx("Manage Visit", "विज़िट प्रबंधन")}</span>
          <MaterialIcons name="arrow-forward" size={15} color="#ffc21a" />
        </button>
      </div>
    </article>
  );
}
