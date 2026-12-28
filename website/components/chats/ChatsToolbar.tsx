import React from "react";
import { MaterialIcons } from "@/web/icons";
import type { ChatsChipKey, ChatsLayout, ChatsSortKey } from "./chatsQueueUtils";

const SORT_OPTIONS: { value: ChatsSortKey; label: string }[] = [
  { value: "activity", label: "Latest activity" },
  { value: "newest", label: "Newest first" },
  { value: "unread", label: "Unread first" },
  { value: "price_desc", label: "Price high to low" },
];

interface ChatsToolbarProps {
  search: string;
  onSearchChange: (value: string) => void;
  chips: { key: ChatsChipKey; label: string; count: number }[];
  selectedChip: ChatsChipKey;
  onSelectChip: (chip: ChatsChipKey) => void;
  sort: ChatsSortKey;
  onSortChange: (sort: ChatsSortKey) => void;
  layout: ChatsLayout;
  onLayoutChange: (layout: ChatsLayout) => void;
  hasActiveFilters?: boolean;
  onClearFilters?: () => void;
}

export default function ChatsToolbar({
  search,
  onSearchChange,
  chips,
  selectedChip,
  onSelectChip,
  sort,
  onSortChange,
  layout,
  onLayoutChange,
  hasActiveFilters = false,
  onClearFilters,
}: ChatsToolbarProps) {
  return (
    <div className="aq-toolbar ch-toolbar" role="region" aria-label="Conversation filters and view options">
      <div className="ch-toolbar-row">
        <div className="aq-search ch-search">
          <span className="aq-search-icon" aria-hidden="true">
            <MaterialIcons name="search" size={18} color="#667085" />
          </span>
          <input
            type="text"
            role="searchbox"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search name, property or text…"
            aria-label="Search conversations"
          />
          {search.length > 0 && (
            <button
              type="button"
              className="aq-search-clear"
              aria-label="Clear search"
              onClick={() => onSearchChange("")}
            >
              <MaterialIcons name="close" size={15} color="#14213d" />
            </button>
          )}
        </div>

        <div className="aq-type-chips ch-type-chips" role="group" aria-label="Filter conversations">
          {chips.map((chip) => {
            const active = selectedChip === chip.key;
            return (
              <button
                key={chip.key}
                type="button"
                aria-pressed={active}
                className={`aq-chip${active ? " is-active" : ""}`}
                onClick={() => onSelectChip(chip.key)}
              >
                <span>{chip.label}</span>
                <span className="aq-chip-count">{chip.count.toLocaleString("en-IN")}</span>
              </button>
            );
          })}
          {hasActiveFilters && onClearFilters && (
            <button type="button" className="aq-reset-link" onClick={onClearFilters}>
              <MaterialIcons name="close" size={14} color="#14213d" />
              <span>Reset</span>
            </button>
          )}
        </div>

        <div className="aq-toolbar-controls ch-toolbar-controls">
          <div className="aq-sort-wrap">
            <select
              className="aq-sort"
              value={sort}
              aria-label="Sort conversations"
              onChange={(e) => onSortChange(e.target.value as ChatsSortKey)}
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <span className="aq-sort-caret" aria-hidden="true">
              <MaterialIcons name="expand-more" size={18} color="#14213d" />
            </span>
          </div>

          <div className="aq-view-switch" role="group" aria-label="Choose conversations layout">
            {(
              [
                ["cards", "grid-view", "Cards"],
                ["list", "view-agenda", "List"],
                ["table", "table-rows", "Table"],
              ] as const
            ).map(([key, icon, text]) => (
              <button
                key={key}
                type="button"
                aria-pressed={layout === key}
                aria-label={`${text} layout`}
                onClick={() => onLayoutChange(key)}
              >
                <MaterialIcons name={icon} size={16} color={layout === key ? "#14213d" : "#667085"} />
                <span>{text}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
