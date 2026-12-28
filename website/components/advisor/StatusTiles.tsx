import React from "react";
import {
  ADVISOR_STATUS_META,
  getVisibleStatusTiles,
  type AdvisorStatusKey,
} from "./advisorQueueUtils";

interface StatusTilesProps {
  counts: Record<AdvisorStatusKey, number>;
  selectedStatus: AdvisorStatusKey;
  onSelectStatus: (status: AdvisorStatusKey) => void;
  loading?: boolean;
}

export default function StatusTiles({
  counts,
  selectedStatus,
  onSelectStatus,
  loading = false,
}: StatusTilesProps) {
  if (loading) {
    return (
      <div className="aq-tiles-scroll" aria-hidden="true">
        <div className="aq-tiles">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="aq-skel aq-tile-skel" />
          ))}
        </div>
      </div>
    );
  }

  const visibleKeys = getVisibleStatusTiles(counts, selectedStatus);

  return (
    <div className="aq-tiles-scroll">
      <div className="aq-tiles" role="tablist" aria-label="Filter queue by status">
        {visibleKeys.map((key) => {
          const meta = ADVISOR_STATUS_META[key];
          const selected = selectedStatus === key;
          const count = counts[key] ?? 0;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={selected}
              className="aq-tile"
              onClick={() => onSelectStatus(key)}
            >
              <span className="aq-tile-label">{meta.label}</span>
              <span className="aq-tile-count">{count.toLocaleString("en-IN")}</span>
              <span className="aq-tile-bar" style={{ background: meta.accent }} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
