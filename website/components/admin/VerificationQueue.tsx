import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { MaterialIcons } from "@/web/icons";
import api from "../../src/services/authService";
import type { Listing } from "../../src/services/workflowService";
import {
  formatArea,
  formatINR,
  formatTypeLabel,
  getAvailableTypeChips,
  getDateChipInfo,
  getDisplayArea,
  getDisplayTitle,
  getFullLocation,
  getStatusMeta,
  getWaitingInfo,
  shouldCheckValues,
  type AdvisorLayout,
} from "../advisor/advisorQueueUtils";
import QueueThumbnail from "../advisor/QueueThumbnail";
import { StaffShell } from "../staff/StaffShell";
import QueueStatusFilter from "./QueueStatusFilter";
import "../advisor/AdvisorQueue.css";
import "./VerificationQueue.css";

export const QUEUE_PAGE_SIZE = 20;
const ADMIN_LAYOUT_KEY = "malikse_admin_queue_layout_v1";

function readAdminLayout(): AdvisorLayout {
  try {
    const saved = typeof window !== "undefined" ? window.localStorage?.getItem(ADMIN_LAYOUT_KEY) : null;
    if (saved === "cards" || saved === "list" || saved === "table") return saved;
  } catch {
    // Ignore storage access errors in restricted/SSR environments.
  }
  return "cards";
}

function writeAdminLayout(layout: AdvisorLayout) {
  try {
    if (typeof window !== "undefined") window.localStorage?.setItem(ADMIN_LAYOUT_KEY, layout);
  } catch {
    // Ignore storage access errors.
  }
}

type SourceFilter = "all" | "owner" | "agent" | "malikse";

type QueueProps = {
  listings: Listing[];
  labels: Record<string, string>;
  filter: string;
  onFilter: (value: string) => void;
  listingSource?: SourceFilter;
  onListingSourceChange?: (value: SourceFilter) => void;
  loading: boolean;
  search: string;
  appliedSearch: string;
  onSearch: (value: string) => void;
  page: number;
  pageCount: number;
  total?: number;
  onPageChange: (page: number) => void;
  error: string;
  refresh: () => void;
  revision: number;
};

const SOURCE_CHIPS: readonly [SourceFilter, string][] = [
  ["all", "All sources"],
  ["owner", "Owner"],
  ["agent", "Agents"],
  ["malikse", "MalikSe"],
];

function getListingSourceMeta(item: Listing) {
  if (item.listingSource === "malikse") {
    return { label: "MalikSe", className: "avq-source-pill is-malikse" };
  }
  if (item.listingSource === "agent") {
    return { label: "Agent", className: "avq-source-pill is-agent" };
  }
  return { label: "Owner", className: "avq-source-pill is-owner" };
}

const metrics = [
  ["awaiting", "Awaiting review", "schedule"],
  ["advisor_queue", "Advisor review", "assignment-ind"],
  ["verifier_queue", "Verifier review", "fact-check"],
  ["verified", "Live listings", "verified-user"],
] as const;

function getAdminStageMeta(item: Listing, fallbackLabel: string) {
  const isVerifierStage =
    item.status === "advisor_verified" ||
    (item.status === "pending" && Boolean(item.assignedVerifierId));
  if (item.status === "verified" && item.listingSource === "malikse") {
    return { label: "Official Live", bg: "#fff3cc", color: "#8a5d00", accent: "#ffc21a" };
  }
  if (item.status === "verified" && item.listingSource === "agent") {
    return { label: "Direct Live", bg: "#e6f0fd", color: "#1f5fbf", accent: "#1f5fbf" };
  }
  const label = isVerifierStage ? "Pending verifier" : fallbackLabel;
  const visual = getStatusMeta(isVerifierStage ? "advisor_verified" : item.status);
  return { ...visual, label };
}

function QueueTotals({
  filter,
  onFilter,
  revision,
}: Pick<QueueProps, "filter" | "onFilter" | "revision">) {
  const [counts, setCounts] = useState<Record<string, number>>();
  const [bySource, setBySource] = useState<{ owner: number; agent: number; malikse: number }>();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setFailed(false);
    api
      .get("/admin/dashboard/website-summary", { signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        const { advisorPending, verifierPending, verified, bySource: rawSource } = data.properties;
        if (![advisorPending, verifierPending, verified].every(Number.isFinite)) {
          throw new Error("Missing totals");
        }
        setCounts({
          awaiting: advisorPending + verifierPending,
          advisor_queue: advisorPending,
          verifier_queue: verifierPending,
          verified,
        });
        if (
          rawSource &&
          [rawSource.owner, rawSource.agent, rawSource.malikse].every(Number.isFinite)
        ) {
          setBySource({
            owner: rawSource.owner,
            agent: rawSource.agent,
            malikse: rawSource.malikse,
          });
        } else {
          setBySource(undefined);
        }
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setCounts(undefined);
        setBySource(undefined);
        setFailed(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [revision]);

  return (
    <div className="aq-tiles-scroll">
      <div className="aq-tiles" role="group" aria-label="Filter by review stage">
        {metrics.map(([key, label, icon]) => {
          const active = filter === key;
          return loading && !counts ? (
            <div key={key} className="aq-skel aq-tile-skel" aria-hidden="true" />
          ) : (
            <button
              key={key}
              type="button"
              className="aq-tile avq-tile"
              aria-pressed={active}
              onClick={() => onFilter(active ? "all" : key)}
            >
              <div className="avq-tile-top">
                <span className="aq-tile-label">{label}</span>
                <span className="avq-tile-icon" aria-hidden="true">
                  <MaterialIcons
                    name={icon}
                    size={16}
                    color={active ? "#ffc21a" : "#14213d"}
                  />
                </span>
              </div>
              <span className="aq-tile-count">
                {counts?.[key]?.toLocaleString("en-IN") ?? "—"}
              </span>
              {key === "verified" && bySource && (
                <span className="avq-tile-sub">
                  Owner {bySource.owner} · Agent {bySource.agent} · MalikSe {bySource.malikse}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {failed && (
        <p className="avq-totals-note" role="status">
          Queue totals are unavailable. Refresh to try again.
        </p>
      )}
    </div>
  );
}

function VerificationSteps() {
  return (
    <details className="avq-steps">
      <summary>
        <MaterialIcons name="info-outline" size={17} color="#14213d" />
        <span>Verification process</span>
        <span className="avq-steps-caret" aria-hidden="true">
          <MaterialIcons name="expand-more" size={18} color="#14213d" />
        </span>
      </summary>
      <ol>
        {[
          ["Draft", "Seller submits the listing"],
          ["Advisor review", "Listing details and site visit if needed"],
          ["Verifier review", "Review submitted information"],
          ["Published", "Listing goes live"],
        ].map(([title, copy], i) => (
          <li key={title}>
            <b>{i + 1}</b>
            <span>
              <strong>{title}</strong>
              {copy}
            </span>
          </li>
        ))}
      </ol>
    </details>
  );
}

function AdminCardItem({ item, stageLabel }: { item: Listing; stageLabel: string }) {
  const navigate = useNavigate();
  const stage = getAdminStageMeta(item, stageLabel);
  const source = getListingSourceMeta(item);
  const title = getDisplayTitle(item);
  const location = getFullLocation(item);
  const area = getDisplayArea(item);
  const waiting = getWaitingInfo(item);
  const checkValues = shouldCheckValues(item);
  const target = "/verification/" + encodeURIComponent(item._id);

  return (
    <article
      className="aq-card"
      style={{ "--aq-accent": stage.accent } as React.CSSProperties}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("a,button")) return;
        navigate(target);
      }}
    >
      <QueueThumbnail item={item} showChips thumbnailWidth={560} />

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
          </div>

          <div className="aq-metrics aq-card-metrics">
            <span className="aq-price">{formatINR(item.price)}</span>
            <span className="aq-area">{formatArea(area)}</span>
          </div>
        </div>

        {item.rejectionReason && (
          <p className="avq-feedback">
            <strong>Verification feedback</strong> {item.rejectionReason}
          </p>
        )}

        <div className="aq-card-foot">
          <div className="aq-badges">
            <span
              className="aq-status-pill"
              style={{ background: stage.bg, color: stage.color }}
            >
              {stage.label}
            </span>
            <span className={source.className}>{source.label}</span>
            {waiting && (
              <span className={`aq-flag is-wait${waiting.amber ? " is-amber" : ""}`}>
                <MaterialIcons
                  name="schedule"
                  size={13}
                  color={waiting.amber ? "#8a5d00" : "#475569"}
                />
                {waiting.label}
              </span>
            )}
            {checkValues && (
              <span className="aq-flag is-check">
                <MaterialIcons name="error-outline" size={13} color="#c0392b" />
                Check values
              </span>
            )}
          </div>

          <Link
            className="aq-open-btn aq-card-cta avq-open-link"
            to={target}
            aria-label={`Details and history for ${title}`}
          >
            <span>Details &amp; history</span>
            <span className="avq-arrow" aria-hidden="true">
              <MaterialIcons name="arrow-forward" size={16} color="#ffc21a" />
            </span>
          </Link>
        </div>
      </div>
    </article>
  );
}

function AdminListItem({ item, stageLabel }: { item: Listing; stageLabel: string }) {
  const navigate = useNavigate();
  const stage = getAdminStageMeta(item, stageLabel);
  const source = getListingSourceMeta(item);
  const title = getDisplayTitle(item);
  const location = getFullLocation(item);
  const area = getDisplayArea(item);
  const dateInfo = getDateChipInfo(item);
  const waiting = getWaitingInfo(item);
  const checkValues = shouldCheckValues(item);
  const target = "/verification/" + encodeURIComponent(item._id);

  return (
    <article
      className="aq-row"
      style={{ "--aq-accent": stage.accent } as React.CSSProperties}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("a,button")) return;
        navigate(target);
      }}
    >
      <QueueThumbnail item={item} thumbnailWidth={240} />

      <div className="aq-row-main">
        <div className="aq-row-meta">
          <span className="aq-row-type">{formatTypeLabel(item.type)}</span>
          <span>{dateInfo.formatted}</span>
        </div>
        <h3 className="aq-row-title">{title}</h3>
        <div className="aq-loc">
          <span className="aq-loc-icon" aria-hidden="true">
            <MaterialIcons name="location-on" size={14} color="#1f5fbf" />
          </span>
          <span>{location}</span>
        </div>
      </div>

      <div className="aq-row-numbers">
        <span className="aq-price">{formatINR(item.price)}</span>
        <span className="aq-area">{formatArea(area)}</span>
      </div>

      <div className="aq-badges aq-row-badges">
        <span
          className="aq-status-pill"
          style={{ background: stage.bg, color: stage.color }}
        >
          {stage.label}
        </span>
        <span className={source.className}>{source.label}</span>
        {waiting && (
          <span className={`aq-flag is-wait${waiting.amber ? " is-amber" : ""}`}>
            <MaterialIcons
              name="schedule"
              size={13}
              color={waiting.amber ? "#8a5d00" : "#475569"}
            />
            {waiting.label}
          </span>
        )}
        {checkValues && (
          <span className="aq-flag is-check">
            <MaterialIcons name="error-outline" size={13} color="#c0392b" />
            Check values
          </span>
        )}
      </div>

      <div className="aq-row-action">
        <Link
          className="aq-open-btn avq-open-link"
          to={target}
          aria-label={`Details and history for ${title}`}
        >
          <span>Details &amp; history</span>
          <span className="avq-arrow" aria-hidden="true">
            <MaterialIcons name="arrow-forward" size={15} color="#ffc21a" />
          </span>
        </Link>
      </div>

      {item.rejectionReason && (
        <p className="avq-feedback avq-row-feedback">
          <strong>Verification feedback</strong> {item.rejectionReason}
        </p>
      )}
    </article>
  );
}

function AdminTableView({
  items,
  labels,
}: {
  items: Listing[];
  labels: Record<string, string>;
}) {
  const navigate = useNavigate();

  return (
    <div className="aq-table-scroll">
      <table className="aq-table" aria-label="Property verification tracking table">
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
            const stage = getAdminStageMeta(item, labels[item.status] || item.status || "—");
            const source = getListingSourceMeta(item);
            const title = getDisplayTitle(item);
            const location = getFullLocation(item);
            const area = getDisplayArea(item);
            const dateInfo = getDateChipInfo(item);
            const waiting = getWaitingInfo(item);
            const checkValues = shouldCheckValues(item);
            const target = "/verification/" + encodeURIComponent(item._id);

            return (
              <tr
                key={item._id}
                style={{ "--aq-accent": stage.accent } as React.CSSProperties}
                onClick={(e) => {
                  if ((e.target as HTMLElement).closest("a,button")) return;
                  navigate(target);
                }}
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
                  <div className="aq-loc" style={{ maxWidth: 210 }}>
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
                      style={{ background: stage.bg, color: stage.color }}
                    >
                      {stage.label}
                    </span>
                    <span className={source.className}>{source.label}</span>
                    {waiting && (
                      <span className={`aq-flag is-wait${waiting.amber ? " is-amber" : ""}`}>
                        {waiting.label}
                      </span>
                    )}
                    {checkValues && <span className="aq-flag is-check">Check values</span>}
                  </div>
                </td>
                <td>
                  <Link
                    className="aq-open-btn avq-open-link"
                    to={target}
                    aria-label={`Details and history for ${title}`}
                  >
                    <span>Details &amp; history</span>
                    <span className="avq-arrow" aria-hidden="true">
                      <MaterialIcons name="arrow-forward" size={15} color="#ffc21a" />
                    </span>
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function QueuePagination({
  page,
  pageCount,
  disabled,
  onPageChange,
}: {
  page: number;
  pageCount: number;
  disabled: boolean;
  onPageChange: (target: number) => void;
}) {
  const [jump, setJump] = useState(String(page));
  const destination = Number(jump);
  const canJump = Number.isInteger(destination) && destination >= 1 && destination <= pageCount;
  const middle = Math.max(3, Math.min(pageCount - 2, page));
  const numbers =
    pageCount <= 4
      ? Array.from({ length: pageCount }, (_, index) => index + 1)
      : page <= 2
        ? [1, 2, 3, pageCount]
        : page >= pageCount - 1
          ? [1, pageCount - 2, pageCount - 1, pageCount]
          : [1, middle, pageCount];

  return (
    <nav className="card vq-pager" aria-label="Property queue pages">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!disabled && canJump) onPageChange(destination);
        }}
      >
        <label>
          <span>Go to page</span>
          {pageCount <= 200 ? (
            <select
              aria-label="Go to page"
              value={jump}
              disabled={disabled}
              onChange={(event) => setJump(event.target.value)}
            >
              {Array.from({ length: pageCount }, (_, i) => (
                <option key={i} value={i + 1}>
                  {i + 1}
                </option>
              ))}
            </select>
          ) : (
            <input
              aria-label="Go to page"
              type="number"
              inputMode="numeric"
              min={1}
              max={pageCount}
              step={1}
              value={jump}
              disabled={disabled}
              onChange={(event) => setJump(event.target.value)}
            />
          )}
        </label>
        <button
          type="submit"
          className="vq-page-go"
          disabled={disabled || !canJump}
          aria-label="Go to selected page"
        >
          Go
        </button>
      </form>
      <div className="vq-page-nav">
        <button
          type="button"
          className="vq-page-arrow"
          aria-label="Previous page"
          disabled={disabled || page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <MaterialIcons name="chevron-left" size={21} color="currentColor" />
        </button>
        <div className="vq-page-numbers">
          {numbers.map((n, i) => (
            <React.Fragment key={n}>
              {i > 0 && numbers[i - 1] + 1 < n && <span aria-hidden="true">…</span>}
              <button
                type="button"
                aria-label={`Page ${n}`}
                aria-current={page === n ? "page" : undefined}
                disabled={disabled}
                onClick={() => onPageChange(n)}
              >
                {n}
              </button>
            </React.Fragment>
          ))}
        </div>
        <button
          type="button"
          className="vq-page-arrow"
          aria-label="Next page"
          disabled={disabled || page >= pageCount}
          onClick={() => onPageChange(page + 1)}
        >
          <MaterialIcons name="chevron-right" size={21} color="currentColor" />
        </button>
      </div>
    </nav>
  );
}

export default function VerificationQueue(props: QueueProps) {
  const {
    listings,
    labels,
    filter,
    onFilter,
    listingSource = "all",
    onListingSourceChange,
    error,
    refresh,
    page,
    pageCount,
    total,
    search,
    appliedSearch,
    onSearch,
    onPageChange,
  } = props;
  const loading = props.loading || search.trim() !== appliedSearch;
  const resultsTopRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<AdvisorLayout>(readAdminLayout);
  const [typeFilter, setTypeFilter] = useState("all");

  useEffect(() => {
    setTypeFilter("all");
  }, [filter, listingSource, appliedSearch, page]);

  const handleLayoutChange = (next: AdvisorLayout) => {
    setLayout(next);
    writeAdminLayout(next);
  };

  const typeChips = useMemo(
    () => getAvailableTypeChips(listings, typeFilter),
    [listings, typeFilter],
  );

  const visibleListings = useMemo(() => {
    if (typeFilter === "all") return listings;
    return listings.filter(
      (item) => String(item.type || "").trim().toLowerCase() === typeFilter,
    );
  }, [listings, typeFilter]);

  const first = (page - 1) * QUEUE_PAGE_SIZE + 1;
  const last = first + listings.length - 1;
  const hasActiveFilters =
    filter !== "all" ||
    listingSource !== "all" ||
    search.trim().length > 0 ||
    typeFilter !== "all";

  function handleClearFilters() {
    onSearch("");
    setTypeFilter("all");
    if (listingSource !== "all" && onListingSourceChange) onListingSourceChange("all");
    if (filter !== "all") onFilter("all");
  }

  function move(target: number) {
    if (page === target) return;
    onPageChange(target);
    resultsTopRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  return (
    <StaffShell showPostPropertyBtn pageTitle="Property verification tracking">
      <div className="aq-page avq-page">
        <div className="aq-page-body">
          {/* Single dark navy hero banner matching Advisor Queue */}
          <section className="aq-hero">
            <div className="aq-hero-ring" aria-hidden="true" />
            <div className="aq-hero-in">
              <div className="aq-hero-left">
                <Link
                  className="aq-icon-btn avq-back-link"
                  to="/admin/dashboard"
                  aria-label="Back to admin dashboard"
                >
                  <MaterialIcons name="arrow-back" size={20} color="#ffffff" />
                </Link>
                <div style={{ minWidth: 0 }}>
                  <span className="aq-eyebrow">ADMIN QUEUE</span>
                  <h1>Property verification tracking</h1>
                  <p className="aq-hero-sub">
                    Follow each listing from submission to publication across advisor and verifier reviews.
                  </p>
                </div>
              </div>

              <button
                type="button"
                className="aq-icon-btn is-refresh"
                aria-label="Refresh property queue"
                title="Refresh property queue"
                disabled={loading}
                onClick={refresh}
              >
                <span className={loading ? "aq-spin" : ""} style={{ display: "flex" }}>
                  <MaterialIcons name="refresh" size={21} color="#14213d" />
                </span>
              </button>
            </div>
          </section>

          <div className="aq-wrap">
            {/* Clean white overlapping summary tiles (no colored bottom bars) */}
            <QueueTotals filter={filter} onFilter={onFilter} revision={props.revision} />

            {/* Pale yellow filter & layout toolbar matching Advisor Queue */}
            <div ref={resultsTopRef} style={{ scrollMarginTop: 92 }}>
              <div className="aq-toolbar" role="region" aria-label="Queue filters and view options">
                <div className="aq-toolbar-top">
                  <div className="aq-search">
                    <span className="aq-search-icon" aria-hidden="true">
                      <MaterialIcons name="search" size={18} color="#667085" />
                    </span>
                    <input
                      type="text"
                      role="searchbox"
                      maxLength={120}
                      value={search}
                      onChange={(e) => onSearch(e.target.value)}
                      placeholder="Search properties by name, location or ID…"
                      aria-label="Search properties by name, location or ID"
                    />
                    {search.length > 0 && (
                      <button
                        type="button"
                        className="aq-search-clear"
                        aria-label="Clear search"
                        onClick={() => onSearch("")}
                      >
                        <MaterialIcons name="close" size={15} color="#14213d" />
                      </button>
                    )}
                  </div>

                  <div className="aq-toolbar-controls avq-toolbar-controls">
                    <QueueStatusFilter value={filter} labels={labels} onChange={onFilter} />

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
                          onClick={() => handleLayoutChange(key)}
                        >
                          <MaterialIcons
                            name={icon}
                            size={16}
                            color={layout === key ? "#14213d" : "#667085"}
                          />
                          <span>{text}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="aq-toolbar-bottom">
                  <div className="avq-toolbar-filters">
                    {onListingSourceChange && (
                      <div className="avq-source-chips" role="group" aria-label="Filter by listing source">
                        {SOURCE_CHIPS.map(([key, label]) => {
                          const active = listingSource === key;
                          return (
                            <button
                              key={key}
                              type="button"
                              aria-pressed={active}
                              className={`aq-chip avq-source-chip${active ? " is-active" : ""}`}
                              onClick={() => onListingSourceChange(key)}
                            >
                              <span>{label}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div className="aq-type-chips" role="group" aria-label="Filter loaded page by property type">
                      {typeChips.map((chip) => {
                        const active = typeFilter === chip.key;
                        return (
                          <button
                            key={chip.key}
                            type="button"
                            aria-pressed={active}
                            className={`aq-chip${active ? " is-active" : ""}`}
                            onClick={() => setTypeFilter(chip.key)}
                          >
                            <span>{chip.label}</span>
                            <span className="aq-chip-count">
                              {chip.count.toLocaleString("en-IN")}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {hasActiveFilters && (
                    <button
                      type="button"
                      className="aq-reset-link"
                      onClick={handleClearFilters}
                    >
                      <MaterialIcons name="close" size={14} color="#14213d" />
                      <span>Reset</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Count line + collapsible verification process guide */}
            <div className="aq-count-line avq-count-row" aria-live="polite">
              <span>
                {loading ? (
                  "Loading properties…"
                ) : error ? (
                  ""
                ) : listings.length === 0 ? (
                  "Showing 0 Properties"
                ) : typeFilter !== "all" ? (
                  <>
                    Showing{" "}
                    <strong>{visibleListings.length.toLocaleString("en-IN")}</strong> of{" "}
                    <strong>{listings.length.toLocaleString("en-IN")}</strong> on page{" "}
                    <strong>{page.toLocaleString("en-IN")}</strong>
                  </>
                ) : typeof total === "number" && total > 0 ? (
                  <>
                    Showing{" "}
                    <strong>
                      {first.toLocaleString("en-IN")}–{last.toLocaleString("en-IN")}
                    </strong>{" "}
                    of <strong>{total.toLocaleString("en-IN")}</strong>{" "}
                    {total === 1 ? "Property" : "Properties"}
                  </>
                ) : (
                  <>
                    Showing{" "}
                    <strong>
                      {first.toLocaleString("en-IN")}–{last.toLocaleString("en-IN")}
                    </strong>{" "}
                    Properties
                  </>
                )}
              </span>

              <VerificationSteps />
            </div>

            {/* Error state */}
            {error && (
              <div role="alert" className="aq-state-card" style={{ marginBottom: 16 }}>
                <div className="aq-state-icon is-err">
                  <MaterialIcons name="error-outline" size={30} color="#c0392b" />
                </div>
                <h2>Could not load properties</h2>
                <p>{error}</p>
                <div className="aq-state-actions">
                  <button
                    type="button"
                    className="aq-open-btn"
                    disabled={loading}
                    onClick={refresh}
                  >
                    Retry
                  </button>
                </div>
              </div>
            )}

            {/* Loading skeletons */}
            {loading && (
              <div className="aq-cards-grid" aria-busy="true" aria-label="Loading properties">
                {[0, 1, 2, 3].map((n) => (
                  <div key={n} className="aq-skel aq-card-skel" />
                ))}
              </div>
            )}

            {/* Results across Cards / List / Table */}
            {!loading && !error && visibleListings.length > 0 && (
              <>
                {layout === "cards" && (
                  <div className="aq-cards-grid">
                    {visibleListings.map((item) => (
                      <AdminCardItem
                        key={item._id}
                        item={item}
                        stageLabel={labels[item.status] || item.status || "—"}
                      />
                    ))}
                  </div>
                )}

                {layout === "list" && (
                  <div className="aq-list">
                    {visibleListings.map((item) => (
                      <AdminListItem
                        key={item._id}
                        item={item}
                        stageLabel={labels[item.status] || item.status || "—"}
                      />
                    ))}
                  </div>
                )}

                {layout === "table" && <AdminTableView items={visibleListings} labels={labels} />}
              </>
            )}

            {/* Empty state */}
            {!loading && !error && visibleListings.length === 0 && (
              <div className="aq-state-card">
                <div className="aq-state-icon">
                  <MaterialIcons name="search" size={30} color="#14213d" />
                </div>
                <h2>
                  {typeFilter !== "all"
                    ? "No matching properties on this page"
                    : appliedSearch
                      ? "No matching properties"
                      : filter === "all"
                        ? "No properties yet"
                        : "No properties in this queue"}
                </h2>
                <p>
                  {typeFilter !== "all"
                    ? "Switch back to All property types or move to another page."
                    : "Try clearing your active search or status filter to view more listings."}
                </p>
                {hasActiveFilters && (
                  <div className="aq-state-actions">
                    <button
                      type="button"
                      className="aq-btn-outline"
                      onClick={
                        typeFilter !== "all" ? () => setTypeFilter("all") : handleClearFilters
                      }
                    >
                      {typeFilter !== "all" ? "Show all types on page" : "Clear filters"}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Pagination (preserves Jump-to-page select/input) */}
            {(listings.length > 0 || page > 1) && (
              <QueuePagination
                key={`${page}-${pageCount}-${filter}-${listingSource}-${appliedSearch}`}
                page={page}
                pageCount={pageCount}
                disabled={loading}
                onPageChange={move}
              />
            )}
          </div>
        </div>
      </div>
    </StaffShell>
  );
}
