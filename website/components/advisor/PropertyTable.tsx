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

interface PropertyTableProps {
  items: Listing[];
  nowMs?: number;
  onOpen: (item: Listing) => void;
}

export default function PropertyTable({ items, nowMs, onOpen }: PropertyTableProps) {
  return (
    <div className="aq-table-scroll">
      <table className="aq-table" aria-label="Advisor review properties table">
        <thead>
          <tr>
            <th scope="col">Property</th>
            <th scope="col">Type</th>
            <th scope="col">Location</th>
            <th scope="col">Price</th>
            <th scope="col">Area</th>
            <th scope="col">Status</th>
            <th scope="col">Action</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const statusMeta = getStatusMeta(item.status);
            const title = getDisplayTitle(item);
            const location = getFullLocation(item);
            const area = getDisplayArea(item);
            const dateInfo = getDateChipInfo(item);
            const waiting = getWaitingInfo(item, nowMs);
            const checkValues = shouldCheckValues(item);

            return (
              <tr
                key={item._id}
                style={{ "--aq-accent": statusMeta.accent } as React.CSSProperties}
                onClick={() => onOpen(item)}
              >
                <td>
                  <div className="aq-table-prop">
                    <QueueThumbnail item={item} thumbnailWidth={160} />
                    <div style={{ minWidth: 0 }}>
                      <div className="aq-table-title">{title}</div>
                      <div className="aq-table-date">{dateInfo.formatted}</div>
                    </div>
                  </div>
                </td>
                <td>{formatTypeLabel(item.type)}</td>
                <td>
                  <div className="aq-loc" style={{ maxWidth: 200 }}>
                    <span>{location}</span>
                  </div>
                </td>
                <td>
                  <span className="aq-price" style={{ fontSize: 16 }}>
                    {formatINR(item.price)}
                  </span>
                </td>
                <td>
                  <span className="aq-area">{formatArea(area)}</span>
                </td>
                <td>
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
                </td>
                <td>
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
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
