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

interface VisitTableProps {
  items: SiteVisit[];
  currentUserId?: string;
  showBuyerName?: boolean;
  nowMs?: number;
  onOpen: (visit: SiteVisit) => void;
  tx: TxFn;
}

export default function VisitTable({
  items,
  currentUserId,
  showBuyerName = false,
  nowMs,
  onOpen,
  tx,
}: VisitTableProps) {
  return (
    <div className="aq-table-scroll">
      <table className="aq-table" aria-label={tx("Property site visits table", "प्रॉपर्टी साइट विज़िट तालिका")}>
        <thead>
          <tr>
            <th scope="col">{tx("Property", "प्रॉपर्टी")}</th>
            <th scope="col">{tx("Type", "प्रकार")}</th>
            <th scope="col">{tx("Schedule", "समय")}</th>
            <th scope="col">{tx("Advisor", "एडवाइज़र")}</th>
            <th scope="col">{tx("Status", "स्थिति")}</th>
            <th scope="col">{tx("Action", "कार्रवाई")}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((visit) => {
            const statusMeta = getVisitStatusMeta(visit.status, tx);
            const title = getVisitPropertyTitle(visit, tx);
            const location = getVisitLocation(visit, tx);
            const advisor = formatVisitAdvisorSummary(visit, tx);
            const hints = getVisitHints(visit, nowMs, tx);
            const showBuyerCode = Boolean(
              visit.checkInCode && currentUserId && visit.buyerId?._id === currentUserId,
            );

            return (
              <tr
                key={visit._id}
                style={{ "--aq-accent": statusMeta.accent } as React.CSSProperties}
                onClick={() => onOpen(visit)}
              >
                <td>
                  <div className="aq-table-prop">
                    <VisitThumbnail visit={visit} thumbnailWidth={160} />
                    <div style={{ minWidth: 0 }}>
                      <div className="aq-table-title">{title}</div>
                      <div className="sv-table-sub">{location}</div>
                    </div>
                  </div>
                </td>
                <td>
                  {visit.propertyId?.type
                    ? formatTypeLabel(visit.propertyId.type)
                    : tx("Property", "प्रॉपर्टी")}
                </td>
                <td>
                  <div className="sv-table-date">{formatVisitDateLong(visit.scheduledDate)}</div>
                  <div className="sv-table-sub">{formatVisitSlot(visit)}</div>
                </td>
                <td>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>{advisor}</div>
                  {showBuyerName && Boolean(visit.buyerId?.name) && (
                    <div className="sv-table-sub">
                      {tx("Buyer", "खरीदार")}: {visit.buyerId?.name}
                    </div>
                  )}
                </td>
                <td>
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
                        {hint.label}
                      </span>
                    ))}
                  </div>
                </td>
                <td>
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
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
