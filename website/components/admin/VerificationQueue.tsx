import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { MaterialIcons } from "@/web/icons";
import api from "../../src/services/authService";
import type { Listing } from "../../src/services/workflowService";
import { StaffShell } from "../staff/StaffShell";
import QueueStatusFilter from "./QueueStatusFilter";
import "./VerificationQueue.css";

export const QUEUE_PAGE_SIZE = 20;

type QueueProps = {
  listings: Listing[];
  labels: Record<string, string>;
  filter: string;
  onFilter: (value: string) => void;
  loading: boolean;
  search: string;
  appliedSearch: string;
  onSearch: (value: string) => void;
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
  error: string;
  refresh: () => void;
  revision: number;
};

const metrics = [
  ["awaiting", "Awaiting review", "schedule"],
  ["advisor_queue", "Advisor review", "assignment-ind"],
  ["verifier_queue", "Verifier review", "fact-check"],
  ["verified", "Verified & live", "verified-user"],
] as const;

function QueueTotals({ filter, onFilter, revision }: Pick<QueueProps, "filter" | "onFilter" | "revision">) {
  const [counts, setCounts] = useState<Record<string, number>>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    api.get("/admin/dashboard/website-summary", { signal: controller.signal }).then(({ data }) => {
      if (controller.signal.aborted) return;
      const { advisorPending, verifierPending, verified } = data.properties;
      if (![advisorPending, verifierPending, verified].every(Number.isFinite)) throw new Error("Missing totals");
      setCounts({ awaiting: advisorPending + verifierPending, advisor_queue: advisorPending,
        verifier_queue: verifierPending, verified });
    }).catch(() => {
      if (controller.signal.aborted) return;
      setCounts(undefined);
      setFailed(true);
    });
    return () => controller.abort();
  }, [revision]);
  return <>
    <div className="vq-totals" role="group" aria-label="Filter by review stage">
      {metrics.map(([key, label, icon]) => <button key={key} className="card" aria-pressed={filter === key}
        onClick={() => onFilter(filter === key ? "all" : key)}>
        <span className="vq-icon"><MaterialIcons name={icon} size={25} color="currentColor" /></span>
        <span><strong>{counts?.[key]?.toLocaleString("en-IN") ?? "—"}</strong>{label}</span>
      </button>)}
    </div>
    {failed && <p role="status">Queue totals are unavailable. Refresh to try again.</p>}
  </>;
}

function VerificationSteps() {
  return <details className="vq-steps">
    <summary><MaterialIcons name="info-outline" size={18} color="currentColor" />Verification process
      <MaterialIcons name="expand-more" size={19} color="currentColor" /></summary>
    <ol>{[["Draft", "Seller submits the listing"], ["Advisor review", "Listing details and site visit if needed"],
      ["Verifier review", "Review submitted information"], ["Published", "Listing goes live"]].map(([title, copy], i) =>
      <li key={title}><b>{i + 1}</b><span><strong>{title}</strong>{copy}</span></li>)}</ol>
  </details>;
}

function propertyLocation({ location }: Listing) {
  return [location?.block, location?.district, location?.state].map(s => s?.trim()).filter(Boolean).join(", ");
}

function formatPropertyDate(value?: string) {
  if (!value) return "";
  try {
    const d = new Date(value);
    return Number.isNaN(d.getTime())
      ? ""
      : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  } catch {
    return "";
  }
}

function PropertyRow({ item, status }: { item: Listing; status: string }) {
  const [failed, setFailed] = useState(false);
  const photo = item.media?.photos?.find(Boolean);
  const area = item.sellableArea || item.totalArea;
  const stage = item.status === "advisor_verified" || (item.status === "pending" && item.assignedVerifierId) ? "Pending verifier" : status;
  const title = item.title?.trim() || [item.type, item.location?.district].filter(Boolean).join(" in ") || "Untitled property";
  const dateRaw = item.updatedAt || item.createdAt;
  const dateLabel = formatPropertyDate(dateRaw);
  const datePrefix = item.updatedAt && item.updatedAt !== item.createdAt ? "Updated" : "Added";
  const locationText = propertyLocation(item) || "—";
  return <article className="card vq-row" data-status={item.status}>
    <div className="vq-info">
      <div className="vq-photo" aria-hidden="true">
        {photo && !failed ? <img src={photo} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} /> :
          <MaterialIcons name={item.type === "land" ? "landscape" : item.type === "house" ? "home" : "apartment"} size={30} color="currentColor" />}
      </div>
      <div className="vq-copy">
        <div className="vq-meta">
          <span className="vq-type">{item.type?.replaceAll("_", " ") || "Property"}</span>
          {dateLabel && <span className="vq-date">{datePrefix} {dateLabel}</span>}
        </div>
        <h3>{title}</h3>
        <span className="vq-location"><MaterialIcons name="location-on" size={15} color="currentColor" />{locationText}</span>
      </div>
    </div>
    <div className="vq-price"><strong>{item.price > 0 ? "₹" + item.price.toLocaleString("en-IN") : "Price on request"}</strong>
      <span>{area ? area.toLocaleString("en-IN") + " sq ft" : "—"}</span></div>
    <span className="vq-status" data-status={item.status}>{stage}</span>
    <Link className="vq-link" to={"/verification/" + encodeURIComponent(item._id)} aria-label={"Details and history for " + title}>
      <span>Details &amp; history</span>
      <span className="vq-link-arrow" aria-hidden="true"><MaterialIcons name="arrow-forward" size={16} color="currentColor" /></span>
    </Link>
    {item.rejectionReason && <p className="vq-note"><b>Verification feedback</b> {item.rejectionReason}</p>}
  </article>;
}

export function QueuePagination({ page, pageCount, disabled, onPageChange }: {
  page: number; pageCount: number; disabled: boolean; onPageChange: (target: number) => void;
}) {
  const [jump, setJump] = useState(String(page));
  const destination = Number(jump);
  const canJump = Number.isInteger(destination) && destination >= 1 && destination <= pageCount;
  const middle = Math.max(3, Math.min(pageCount - 2, page));
  const numbers = pageCount <= 4 ? Array.from({ length: pageCount }, (_, index) => index + 1)
    : page <= 2 ? [1, 2, 3, pageCount]
    : page >= pageCount - 1 ? [1, pageCount - 2, pageCount - 1, pageCount]
    : [1, middle, pageCount];
  return <nav className="card vq-pager" aria-label="Property queue pages">
    <form onSubmit={event => { event.preventDefault(); if (!disabled && canJump) onPageChange(destination); }}>
      <label><span>Go to page</span>
        {pageCount <= 200 ? <select aria-label="Go to page" value={jump} disabled={disabled} onChange={event => setJump(event.target.value)}>
          {Array.from({ length: pageCount }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
        </select> : <input aria-label="Go to page" type="number" inputMode="numeric" min={1} max={pageCount} step={1} value={jump}
          disabled={disabled} onChange={event => setJump(event.target.value)} />}
      </label>
      <button type="submit" className="vq-page-go" disabled={disabled || !canJump} aria-label="Go to selected page">Go</button>
    </form>
    <div className="vq-page-nav">
      <button type="button" className="vq-page-arrow" aria-label="Previous page" disabled={disabled || page <= 1}
        onClick={() => onPageChange(page - 1)}><MaterialIcons name="chevron-left" size={21} color="currentColor" /></button>
      <div className="vq-page-numbers">{numbers.map((n, i) => <React.Fragment key={n}>
        {i > 0 && numbers[i - 1] + 1 < n && <span aria-hidden="true">…</span>}
        <button type="button" aria-label={`Page ${n}`} aria-current={page === n ? "page" : undefined}
          disabled={disabled} onClick={() => onPageChange(n)}>{n}</button>
      </React.Fragment>)}</div>
      <button type="button" className="vq-page-arrow" aria-label="Next page" disabled={disabled || page >= pageCount}
        onClick={() => onPageChange(page + 1)}><MaterialIcons name="chevron-right" size={21} color="currentColor" /></button>
    </div>
  </nav>;
}

export default function VerificationQueue(props: QueueProps) {
  const { listings, labels, filter, onFilter, error, refresh, page, pageCount,
    search, appliedSearch, onSearch, onPageChange } = props;
  const loading = props.loading || search.trim() !== appliedSearch;
  const heading = useRef<HTMLHeadingElement>(null);
  const first = (page - 1) * QUEUE_PAGE_SIZE + 1;
  const last = first + listings.length - 1;
  function move(target: number) {
    if (page === target) return;
    onPageChange(target);
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }
  return <StaffShell showPostPropertyBtn pageTitle="Property verification tracking">
    <div className="verification-queue">
      <header className="whero"><div className="wrap">
        <div className="vq-actions">
          <Link className="back" to="/admin/dashboard"><MaterialIcons name="arrow-back" size={17} color="currentColor" />Admin dashboard</Link>
          <button className="btn-sun" disabled={loading} onClick={refresh}>
            <MaterialIcons name="refresh" size={19} color="currentColor" />Refresh
          </button>
        </div>
        <h1 className="disp">Property verification tracking</h1>
        <p>Follow each listing from submission to publication.</p>
      </div></header>
      <div className="wrap">
        <QueueTotals filter={filter} onFilter={onFilter} revision={props.revision} />
        <div className="vq-heading">
          <h2 className="disp" ref={heading} tabIndex={-1}>Property queue</h2>
          <VerificationSteps />
        </div>
        <div className="card vq-tools">
          <label><MaterialIcons name="search" size={22} color="currentColor" />
            <input type="search" aria-label="Search properties by name, location or ID" maxLength={120}
              placeholder="Search properties by name, location or ID" value={search} onChange={e => onSearch(e.target.value)} />
          </label>
          <QueueStatusFilter value={filter} labels={labels} onChange={onFilter} />
        </div>
        <div className="vq-results" aria-live="polite">
          <span>{loading ? "Loading properties…" : error ? "" : listings.length
            ? `Properties ${first.toLocaleString("en-IN")}–${last.toLocaleString("en-IN")}` : "0 properties"}</span>
          {(filter !== "all" || search) && <button onClick={() => { onSearch(""); if (filter !== "all") onFilter("all"); }}>Reset filters</button>}
        </div>
        {error && <div role="alert" className="card vq-message">{error}
          <button className="btn-sun" disabled={loading} onClick={refresh}>Retry</button></div>}
        {loading ? [0,1,2].map(n => <div key={n} className="card vq-placeholder" />) :
          listings.map(item => <PropertyRow key={item._id} item={item} status={labels[item.status] || item.status || "—"} />)}
        {!loading && !error && !listings.length && <div className="card vq-message">
          <MaterialIcons name="search" size={30} color="currentColor" />
          <strong>{appliedSearch ? "No matching properties" : filter === "all" ? "No properties yet" : "No properties in this queue"}</strong>
          {appliedSearch && <button className="btn-ghost" onClick={() => onSearch("")}>Clear search</button>}
        </div>}
        {(listings.length > 0 || page > 1) && <QueuePagination key={`${page}-${pageCount}-${filter}-${appliedSearch}`}
          page={page} pageCount={pageCount} disabled={loading} onPageChange={move} />}
      </div>
    </div>
  </StaffShell>;
}
