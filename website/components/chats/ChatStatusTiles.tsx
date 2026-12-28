import React from "react";
import type { ChatsTabId } from "./chatsQueueUtils";

interface ChatStatusTilesProps {
  tiles: { id: ChatsTabId; label: string; count: number }[];
  selectedTab: ChatsTabId;
  onSelectTab: (tab: ChatsTabId) => void;
  loading?: boolean;
}

export default function ChatStatusTiles({
  tiles,
  selectedTab,
  onSelectTab,
  loading = false,
}: ChatStatusTilesProps) {
  if (loading) {
    return (
      <div className="aq-tiles-scroll" aria-hidden="true">
        <div className="aq-tiles">
          {[0, 1, 2].map((idx) => (
            <div key={idx} className="aq-skel aq-tile-skel" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="aq-tiles-scroll">
      <div className="aq-tiles" role="tablist" aria-label="Filter conversations by status">
        {tiles.map((tile) => {
          const selected = selectedTab === tile.id;
          return (
            <button
              key={tile.id}
              type="button"
              role="tab"
              aria-selected={selected}
              className="aq-tile"
              onClick={() => onSelectTab(tile.id)}
            >
              <span className="aq-tile-label">{tile.label}</span>
              <span className="aq-tile-count">{tile.count.toLocaleString("en-IN")}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
