import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { MaterialIcons } from "@/web/icons";
import api from "../../src/services/authService";
import type { Listing } from "../../src/services/workflowService";
import { StaffShell } from "../staff/StaffShell";
import "./VerificationQueue.css";

type QueueProps = {
  listings: Listing[];
  labels: Record<string, string>;
  filter: string;
  onFilter: (value: string) => void;
  loading: boolean;
  busy: boolean;
  error: string;
  refresh: () => void;
  loadMore?: () => void;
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
    <ol>{[["Draft", "Seller submits the listing"], ["Advisor review", "On-site property survey"],
      ["Verifier review", "Legal and registry checks"], ["Published", "Listing goes live"]].map(([title, copy], i) =>
      <li key={title}><b>{i + 1}</b><span><strong>{title}</strong>{copy}</span></li>)}</ol>
  </details>;
}

function propertyLocation({ location }: Listing) {
  return [location?.block, location?.district, location?.state].map(s => s?.trim()).filter(Boolean).join(", ");
}

function PropertyRow({ item, status }: { item: Listing; status: string }) {
  const [failed, setFailed] = useState(false);
  const photo = item.media?.photos?.find(Boolean);
  const area = item.sellableArea || item.totalArea;
  const stage = item.status === "pending" && item.assignedVerifierId ? "Pending verifier" : status;
  const title = item.title?.trim() || [item.type, item.location?.district].filter(Boolean).join(" in ") || "Untitled property";
  return <article className="card vq-row">
    <div className="vq-info">
      <div className="vq-photo" aria-hidden="true">
        {photo && !failed ? <img src={photo} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} /> :
          <MaterialIcons name={item.type === "land" ? "landscape" : item.type === "house" ? "home" : "apartment"} size={34} color="currentColor" />}
      </div>
      <div><span className="vq-type">{item.type?.replaceAll("_", " ") || "—"}</span>
        <h3>{title}</h3>
        <span className="vq-location"><MaterialIcons name="location-on" size={16} color="currentColor" />{propertyLocation(item) || "—"}</span>
      </div>
    </div>
    <div className="vq-price"><strong>{item.price > 0 ? "₹" + item.price.toLocaleString("en-IN") : "Price on request"}</strong>
      <span>{area ? area.toLocaleString("en-IN") + " sq ft" : "—"}</span></div>
    <span className="vq-status" data-status={item.status}>{stage}</span>
    <Link className="vq-link" to={"/verification/" + encodeURIComponent(item._id)} aria-label={"Details and history for " + title}>
      Details &amp; history <MaterialIcons name="arrow-forward" size={17} color="currentColor" />
    </Link>
    {item.rejectionReason && <p className="vq-note"><b>Verification feedback</b> {item.rejectionReason}</p>}
  </article>;
}

export default function VerificationQueue(props: QueueProps) {
  const { listings, labels, filter, onFilter, loading, error, busy, refresh, loadMore } = props;
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const matches = term ? listings.filter(item =>
    [item.title, propertyLocation(item), item.location?.pincode, item._id, item.type]
      .some(value => String(value ?? "").toLowerCase().includes(term))) : listings;
  return <StaffShell showPostPropertyBtn pageTitle="Property verification tracking">
    <div className="verification-queue">
      <header className="whero"><div className="wrap">
        <div className="vq-actions">
          <Link className="back" to="/admin/dashboard"><MaterialIcons name="arrow-back" size={17} color="currentColor" />Admin dashboard</Link>
          <button className="btn-sun" disabled={loading || busy} onClick={refresh}>
            <MaterialIcons name="refresh" size={19} color="currentColor" />Refresh
          </button>
        </div>
        <h1 className="disp">Property verification tracking</h1>
        <p>Follow each listing from submission to publication.</p>
      </div></header>
      <div className="wrap">
        <QueueTotals filter={filter} onFilter={onFilter} revision={props.revision} />
        <div className="vq-heading">
          <h2 className="disp">Property queue</h2>
          <VerificationSteps />
        </div>
        <div className="card vq-tools">
          <label><MaterialIcons name="search" size={22} color="currentColor" />
            <input type="search" aria-label="Search loaded properties by name, location or ID"
              placeholder="Search loaded properties" value={query} onChange={e => setQuery(e.target.value)} />
          </label>
          <label><MaterialIcons name="filter-list" size={20} color="currentColor" />
            <select aria-label="Filter status" value={filter} onChange={e => onFilter(e.target.value)}>
              {Object.entries(labels).map(([key, label]) => <option key={key} value={key}>{key === "all" ? "All statuses" : label}</option>)}
            </select><MaterialIcons name="expand-more" size={19} color="currentColor" />
          </label>
        </div>
        <div className="vq-results" aria-live="polite">
          <span>{loading ? "Loading properties…" : term ? matches.length + (matches.length === 1 ? " match in " : " matches in ") + listings.length + " loaded" :
            listings.length.toLocaleString("en-IN") + (listings.length === 1 ? " property" : " properties") + (loadMore ? " loaded" : "")}</span>
          {(filter !== "all" || query) && <button onClick={() => { setQuery(""); if (filter !== "all") onFilter("all"); }}>Reset filters</button>}
        </div>
        {error && <div role="alert" className="card vq-message">{error}
          <button className="btn-sun" disabled={busy || loading} onClick={listings.length > 0 && loadMore ? loadMore : refresh}>Retry</button></div>}
        {loading && !listings.length ? [0,1,2].map(n => <div key={n} className="card vq-placeholder" />) :
          matches.map(item => <PropertyRow key={item._id} item={item} status={labels[item.status] || item.status || "—"} />)}
        {!loading && !error && !matches.length && <div className="card vq-message">
          <MaterialIcons name="search" size={30} color="currentColor" />
          <strong>{term ? "No matches in the loaded properties" : filter === "all" ? "No properties yet" : "No properties in this queue"}</strong>
          {term && <button className="btn-ghost" onClick={() => setQuery("")}>Clear search</button>}
        </div>}
        {loadMore && !error && <button className="btn-navy vq-more" disabled={busy || loading} onClick={loadMore}>
          {busy ? "Loading…" : "Load more properties"}</button>}
      </div>
    </div>
  </StaffShell>;
}
