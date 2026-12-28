import React, { useEffect, useRef } from "react";
import { MaterialIcons } from "@/web/icons";
import type { Listing } from "../../src/services/workflowService";
import {
  buildDrawerChecklist,
  formatArea,
  formatINR,
  formatTypeLabel,
  getDateChipInfo,
  getDisplayArea,
  getDisplayTitle,
  getFullLocation,
  getRatePerSqFt,
  getStatusMeta,
  getWaitingInfo,
  shouldCheckValues,
} from "./advisorQueueUtils";
import QueueThumbnail from "./QueueThumbnail";

interface ReviewDrawerProps {
  item: Listing | null;
  nowMs?: number;
  onClose: () => void;
  onStartReview: (item: Listing) => void;
}

export default function ReviewDrawer({
  item,
  nowMs,
  onClose,
  onStartReview,
}: ReviewDrawerProps) {
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!item) return;
    const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeBtnRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      prevFocus?.focus();
    };
  }, [item, onClose]);

  if (!item) return null;

  const statusMeta = getStatusMeta(item.status);
  const title = getDisplayTitle(item);
  const location = getFullLocation(item);
  const area = getDisplayArea(item);
  const rate = getRatePerSqFt(item.price, area);
  const dateInfo = getDateChipInfo(item);
  const waiting = getWaitingInfo(item, nowMs);
  const checkValues = shouldCheckValues(item);
  const checklist = buildDrawerChecklist(item);

  return (
    <div
      className="aq-drawer-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        className="aq-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="aq-drawer-title"
      >
        <div className="aq-drawer-scroll">
          <div className="aq-drawer-top">
            <div className="aq-badges">
              <span
                className="aq-status-pill"
                style={{ background: statusMeta.bg, color: statusMeta.color }}
              >
                {statusMeta.label}
              </span>
              {waiting && (
                <span className={`aq-flag is-wait${waiting.amber ? " is-amber" : ""}`}>
                  {waiting.label}
                </span>
              )}
              {checkValues && (
                <span className="aq-flag is-check">Check values</span>
              )}
            </div>
            <button
              ref={closeBtnRef}
              type="button"
              className="aq-drawer-close"
              aria-label="Close review preview"
              onClick={onClose}
            >
              <MaterialIcons name="close" size={18} color="#14213d" />
            </button>
          </div>

          <QueueThumbnail item={item} thumbnailWidth={720} />

          <div>
            <h2 id="aq-drawer-title" className="aq-drawer-title">
              {title}
            </h2>
            <div className="aq-loc" style={{ marginTop: 6 }}>
              <span className="aq-loc-icon" aria-hidden="true">
                <MaterialIcons name="location-on" size={15} color="#1f5fbf" />
              </span>
              <span>{location}</span>
            </div>
          </div>

          <div className="aq-drawer-price">{formatINR(item.price)}</div>

          <div className="aq-detail-grid">
            <div className="aq-detail-cell">
              <small>Type</small>
              <b>{formatTypeLabel(item.type)}</b>
            </div>
            <div className="aq-detail-cell">
              <small>Area</small>
              <b>{formatArea(area)}</b>
            </div>
            <div className="aq-detail-cell">
              <small>Rate per sq ft</small>
              <b>{rate !== null ? `₹${rate.toLocaleString("en-IN")}/sq ft` : "—"}</b>
            </div>
            <div className="aq-detail-cell">
              <small>{dateInfo.kind}</small>
              <b>{dateInfo.formatted.replace(/^(Added|Updated)\s+/, "")}</b>
            </div>
            <div className="aq-detail-cell" style={{ gridColumn: "1 / -1" }}>
              <small>Status</small>
              <b>{statusMeta.label}</b>
            </div>
          </div>

          <section className="aq-checklist" aria-label="Review checklist">
            <h3>Review checklist</h3>
            {checklist.map((entry) => (
              <div key={entry.label} className="aq-check-row">
                <span
                  className={`aq-check-dot${entry.state === "done" ? " is-done" : entry.state === "warn" ? " is-warn" : ""}`}
                >
                  <MaterialIcons
                    name={
                      entry.state === "done"
                        ? "check"
                        : entry.state === "warn"
                          ? "priority-high"
                          : "schedule"
                    }
                    size={13}
                    color={entry.state === "pending" ? "#475569" : "#ffffff"}
                  />
                </span>
                <span>{entry.label}</span>
              </div>
            ))}
          </section>

          <p className="aq-drawer-note">
            Owner contact details and identity documents appear only inside the verification workspace after claiming this property.
          </p>
        </div>

        <div className="aq-drawer-foot">
          <button type="button" className="aq-btn-outline" onClick={onClose}>
            Close
          </button>
          <button
            type="button"
            className="aq-open-btn"
            onClick={() => onStartReview(item)}
          >
            <span>Start review</span>
            <MaterialIcons name="arrow-forward" size={16} color="#ffc21a" />
          </button>
        </div>
      </aside>
    </div>
  );
}
