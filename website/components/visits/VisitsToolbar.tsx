import React from "react";
import { MaterialIcons } from "@/web/icons";
import {
  VISIT_SORT_OPTIONS,
  type TxFn,
  type VisitsLayout,
  type VisitsSortKey,
} from "./siteVisitsQueueUtils";

interface VisitsToolbarProps {
  search: string;
  onSearchChange: (value: string) => void;
  typeChips: { key: string; label: string; count?: number }[];
  selectedType: string;
  onSelectType: (typeKey: string) => void;
  sort: VisitsSortKey;
  onSortChange: (sort: VisitsSortKey) => void;
  layout: VisitsLayout;
  onLayoutChange: (layout: VisitsLayout) => void;
  hasActiveFilters?: boolean;
  onClearFilters?: () => void;
  tx: TxFn;
}

export default function VisitsToolbar({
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
  tx,
}: VisitsToolbarProps) {
  return (
    <div
      className="aq-toolbar sv-toolbar"
      role="region"
      aria-label={tx("Site visit filters and view options", "साइट विज़िट फ़िल्टर और लेआउट विकल्प")}
    >
      <div className="sv-toolbar-row">
        <div className="aq-search sv-search">
          <span className="aq-search-icon" aria-hidden="true">
            <MaterialIcons name="search" size={18} color="#667085" />
          </span>
          <input
            type="text"
            role="searchbox"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={tx(
              "Search property, area, advisor or date…",
              "प्रॉपर्टी, क्षेत्र, एडवाइज़र या तारीख खोजें…"
            )}
            aria-label={tx(
              "Search property, area, advisor or date",
              "प्रॉपर्टी, क्षेत्र, एडवाइज़र या तारीख खोजें"
            )}
          />
          {search.length > 0 && (
            <button
              type="button"
              className="aq-search-clear"
              aria-label={tx("Clear search", "खोज साफ़ करें")}
              onClick={() => onSearchChange("")}
            >
              <MaterialIcons name="close" size={15} color="#14213d" />
            </button>
          )}
        </div>

        <div
          className="aq-type-chips sv-type-chips"
          role="group"
          aria-label={tx("Filter by property type", "प्रॉपर्टी प्रकार से फ़िल्टर करें")}
        >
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
          {hasActiveFilters && onClearFilters && (
            <button type="button" className="aq-reset-link" onClick={onClearFilters}>
              <MaterialIcons name="close" size={14} color="#14213d" />
              <span>{tx("Reset", "रीसेट")}</span>
            </button>
          )}
        </div>

        <div className="aq-toolbar-controls sv-toolbar-controls">
          <div className="aq-sort-wrap">
            <select
              className="aq-sort"
              value={sort}
              aria-label={tx("Sort site visits", "साइट विज़िट क्रमबद्ध करें")}
              onChange={(e) => onSortChange(e.target.value as VisitsSortKey)}
            >
              {VISIT_SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {tx(opt.labelEn, opt.labelHi)}
                </option>
              ))}
            </select>
            <span className="aq-sort-caret" aria-hidden="true">
              <MaterialIcons name="expand-more" size={18} color="#14213d" />
            </span>
          </div>

          <div
            className="aq-view-switch"
            role="group"
            aria-label={tx("Choose site visits layout", "लेआउट चुनें")}
          >
            {(
              [
                ["cards", "grid-view", tx("Cards", "कार्ड")],
                ["list", "view-agenda", tx("List", "सूची")],
                ["table", "table-rows", tx("Table", "तालिका")],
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
