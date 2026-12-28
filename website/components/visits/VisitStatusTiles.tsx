import React from "react";
import {
  getVisitBucketLabel,
  getVisibleVisitTiles,
  type TxFn,
  type VisitStatusBucket,
} from "./siteVisitsQueueUtils";

interface VisitStatusTilesProps {
  counts: Record<VisitStatusBucket, number>;
  selectedBucket: VisitStatusBucket;
  onSelectBucket: (bucket: VisitStatusBucket) => void;
  loading?: boolean;
  tx: TxFn;
}

export default function VisitStatusTiles({
  counts,
  selectedBucket,
  onSelectBucket,
  loading = false,
  tx,
}: VisitStatusTilesProps) {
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

  const visibleKeys = getVisibleVisitTiles(counts, selectedBucket);

  return (
    <div className="aq-tiles-scroll">
      <div
        className="aq-tiles"
        role="tablist"
        aria-label={tx("Filter site visits by status", "स्थिति के अनुसार साइट विज़िट फ़िल्टर करें")}
      >
        {visibleKeys.map((key) => {
          const selected = selectedBucket === key;
          const count = counts[key] ?? 0;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={selected}
              className="aq-tile"
              onClick={() => onSelectBucket(key)}
            >
              <span className="aq-tile-label">{getVisitBucketLabel(key, tx)}</span>
              <span className="aq-tile-count">{count.toLocaleString("en-IN")}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
