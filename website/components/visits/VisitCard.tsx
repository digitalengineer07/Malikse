import React from "react";
import { MaterialIcons } from "@/web/icons";
import type { SiteVisit } from "../../src/types/siteVisit.types";
import {
  formatVisitAdvisorSummary,
  formatVisitDateLong,
  formatVisitSlot,
  formatVisitVerifierSummary,
  getVisitHints,
  getVisitLocation,
  getVisitPriceLabel,
  getVisitPropertyTitle,
  getVisitStatusMeta,
  type TxFn,
} from "./siteVisitsQueueUtils";
import VisitThumbnail from "./VisitThumbnail";

interface VisitCardProps {
  visit: SiteVisit;
  currentUserId?: string;
  showBuyerName?: boolean;
  nowMs?: number;
  onOpen: (visit: SiteVisit) => void;
  tx: TxFn;
}

export default function VisitCard({
  visit,
  currentUserId,
  showBuyerName = false,
  nowMs,
  onOpen,
  tx,
}: VisitCardProps) {
  const statusMeta = getVisitStatusMeta(visit.status, tx);
  const title = getVisitPropertyTitle(visit, tx);
  const location = getVisitLocation(visit, tx);
  const advisor = formatVisitAdvisorSummary(visit, tx);
  const verifier = formatVisitVerifierSummary(visit);
  const priceLabel = getVisitPriceLabel(visit);
  const hints = getVisitHints(visit, nowMs, tx);
  const showBuyerCode = Boolean(
    visit.checkInCode && currentUserId && visit.buyerId?._id === currentUserId,
  );

  return (
    <article
      className="aq-card"
      style={{ "--aq-accent": statusMeta.accent } as React.CSSProperties}
      onClick={() => onOpen(visit)}
    >
      <VisitThumbnail visit={visit} showChips thumbnailWidth={560} />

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

            <div className="sv-meta-list">
              <div className="sv-meta-line">
                <MaterialIcons name="badge" size={14} color="#667085" />
                <span>
                  {tx("Advisor", "एडवाइज़र")}: <strong>{advisor}</strong>
                </span>
              </div>
              {!visit.staffId?.name && verifier && (
                <div className="sv-meta-line">
                  <MaterialIcons name="verified-user" size={14} color="#667085" />
                  <span>
                    {tx("Verifier", "वेरिफायर")}: <strong>{verifier}</strong>
                  </span>
                </div>
              )}
              {showBuyerName && Boolean(visit.buyerId?.name) && (
                <div className="sv-meta-line">
                  <MaterialIcons name="person" size={14} color="#667085" />
                  <span>
                    {tx("Buyer", "खरीदार")}: <strong>{visit.buyerId?.name}</strong>
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="sv-schedule">
            <span className="sv-schedule-date">{formatVisitDateLong(visit.scheduledDate)}</span>
            <span className="sv-schedule-slot">
              <MaterialIcons name="schedule" size={13} color="#667085" />
              {formatVisitSlot(visit)}
            </span>
            {priceLabel && <span className="sv-schedule-price">{priceLabel}</span>}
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
                <MaterialIcons
                  name={hint.icon}
                  size={13}
                  color={hint.tone === "warn" ? "#c0392b" : "#8a5d00"}
                />
                {hint.label}
              </span>
            ))}
          </div>

          <button
            type="button"
            className="aq-open-btn aq-card-cta"
            onClick={(e) => {
              e.stopPropagation();
              onOpen(visit);
            }}
          >
            <span>{tx("Manage Visit", "विज़िट प्रबंधन")}</span>
            <MaterialIcons name="arrow-forward" size={16} color="#ffc21a" />
          </button>
        </div>
      </div>
    </article>
  );
}
