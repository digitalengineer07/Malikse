import React from "react";
import { MaterialIcons } from "@/web/icons";
import {
  SORT_OPTIONS,
  type AdvisorLayout,
  type AdvisorSortKey,
} from "./advisorQueueUtils";

interface QueueToolbarProps {
  search: string;
  onSearchChange: (value: string) => void;
  typeChips: { key: string; label: string; count?: number }[];
  selectedType: string;
  onSelectType: (typeKey: string) => void;
  sort: AdvisorSortKey;
  onSortChange: (sort: AdvisorSortKey) => void;
  layout: AdvisorLayout;
  onLayoutChange: (layout: AdvisorLayout) => void;
  hasActiveFilters?: boolean;
  onClearFilters?: () => void;
}

export default function QueueToolbar({
  search,
  onSearchChange,
  typeChips,
  selectedType,
  onSelectType,
  sort,
  onSortChange,
  layout,
  onLayoutChange,
  hasActiveFilters = false,
  onClearFilters,
}: QueueToolbarProps) {
  return (
    <div className="aq-toolbar" role="region" aria-label="Queue filters and view options">
      {/* Row 1: Search bar + Sort + 3-way layout switcher */}
      <div className="aq-toolbar-top">
        <div className="aq-search">
          <span className="aq-search-icon" aria-hidden="true">
            <MaterialIcons name="search" size={18} color="#667085" />
          </span>
          <input
            type="text"
            role="searchbox"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search title, area, status or PIN…"
            aria-label="Search title, area, status or PIN"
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

        <div className="aq-toolbar-controls">
          <div className="aq-sort-wrap">
            <select
              className="aq-sort"
              value={sort}
              aria-label="Sort properties"
              onChange={(e) => onSortChange(e.target.value as AdvisorSortKey)}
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

          <div className="aq-view-switch" role="group" aria-label="Choose queue layout">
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

      {/* Row 2: Live-counted property type chips + Clear filters */}
      <div className="aq-toolbar-bottom">
        <div className="aq-type-chips" role="group" aria-label="Filter by property type">
          {typeChips.map((chip) => {
            const active = selectedType === chip.key;
            return (
              <button
                key={chip.key}
                type="button"
                aria-pressed={active}
                className={`aq-chip${active ? " is-active" : ""}`}
                onClick={() => onSelectType(chip.key)}
              >
                <span>{chip.label}</span>
                {typeof chip.count === "number" && (
                  <span className="aq-chip-count">{chip.count.toLocaleString("en-IN")}</span>
                )}
              </button>
            );
          })}
        </div>

        {hasActiveFilters && onClearFilters && (
          <button
            type="button"
            className="aq-reset-link"
            onClick={onClearFilters}
          >
            <MaterialIcons name="close" size={14} color="#14213d" />
            <span>Reset</span>
          </button>
        )}
      </div>
    </div>
  );
}
