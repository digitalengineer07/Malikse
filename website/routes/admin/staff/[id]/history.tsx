import React, { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { StaffShell } from "../../../../components/staff/StaffShell";
import { StaffIcon } from "../../../../components/staff/StaffIcon";
import { PropertyActivity, type PropertyRow } from "../../../../components/staff/PropertyActivity";
import { useStaffActivity, type Profile } from "../../../../src/hooks/useStaffActivity";
import { PropertyDetail } from "../../../../components/staff/PropertyDetail";
import "./history.css";

function ContactStrip({ member }: { member: Profile }) {
  const districts = member.assignedDistricts?.join(", ");
  const joined = Date.parse(member.createdAt);
  const fields = [
    ["phone", "Mobile", member.mobile ? <a href={`tel:+91${member.mobile}`}>+91 {member.mobile}</a> : "—"],
    ["mail", "Email", member.email ? <a href={`mailto:${member.email}`}>{member.email}</a> : "—"],
    ["calendar", "Joined", Number.isFinite(joined) ? new Date(joined).toLocaleDateString("en-IN", {
      day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata",
    }) : "—"],
    ["pin", "Assigned districts", districts || "None assigned"],
  ] as const;
  return <div className="card strip">{fields.map(([icon, label, value]) => <div className="cell" key={label}>
    <span className="ico"><StaffIcon name={icon} /></span><div><small>{label}</small><b>{value}</b></div>
  </div>)}</div>;
}

function StaffHero({ member, propertyId }: { member?: Profile; propertyId?: string }) {
  return <header className="whero"><div className="wrap">
      <Link className="back" to="/admin/staff"><StaffIcon name="back" />Advisors and verifiers</Link>
      <div className="whorow"><div className="who">
        <span className="bav disp" aria-hidden="true">{member?.name?.[0]?.toUpperCase() || <StaffIcon name="person" />}</span>
        <div><h1 className="disp">{member?.name || "Staff history"}</h1>
          {member && <div className="meta">
            <span className="chip sun">{member.role === "verifier" ? "Verifier" : "Advisor"}</span>
            <span className="chip">{member.advisorCode || "—"}</span>
            <span className="chip">{member.isActive !== false && <i aria-hidden="true" />}
              {member.isActive === false ? "Inactive" : "Active"}</span>
          </div>}
        </div>
      </div>
    <div className="hact">
      {member?.mobile && <a className="pb btn-sun" href={`tel:+91${member.mobile}`}><StaffIcon name="phone" />Call</a>}
      {member?.email && <a className="pb btn-glass" href={`mailto:${member.email}`}>Email</a>}
      {propertyId && <Link className="pb btn-glass" to={`/verification/${propertyId}#assignment`}>Reassign</Link>}
    </div>
    </div></div></header>;
}

function StaffKpis({ values, verifier }: { values: (number | string)[]; verifier: boolean }) {
  const labels = ["Assigned properties", verifier ? "Awaiting verification" : "Open", "Verified", verifier ? "Properties reviewed" : "Reviews completed"];
  const icons = ["house", "work", "shield", "history"] as const;
  return <div className="stats kp4">{labels.map((label, index) => <div key={label}
    className={`card stat lift ${index === 2 ? "ok" : index === 3 ? "dark" : ""}`}>
    <span className="ico"><StaffIcon name={icons[index]} /></span>
    <div><b className="disp">{values[index]}</b><small>{label}</small></div>
  </div>)}</div>;
}

type ActivityView = "assigned" | "reviews";

function ActivityTabs({ view, onChange, assigned, reviews }: {
  view: ActivityView; onChange: (view: ActivityView) => void; assigned: number | string; reviews: number | string;
}) {
  return <div className="tabs" role="group" aria-label="Staff activity view">
    <button className="tab" aria-pressed={view === "assigned"} onClick={() => onChange("assigned")}>Assigned properties <i>{assigned}</i></button>
    <button className="tab" aria-pressed={view === "reviews"} onClick={() => onChange("reviews")}>Review history <i>{reviews}</i></button>
  </div>;
}

const isOpen = (row: PropertyRow) => ["pending", "advisor_verified"].includes(row.status);

function PropertyList({ rows, selected, onSelect, filter, onFilter, counts, empty }: {
  rows: PropertyRow[]; selected?: string; onSelect: (id: string) => void;
  filter: string; onFilter: (filter: string) => void; counts: (number | string)[]; empty: string;
}) {
  return <aside className="card plist" aria-labelledby="assigned-title">
    <h3 className="disp" id="assigned-title">Property list</h3>
    <div className="fl" role="group" aria-label="Assignment status">
      {([["all","All"],["open","Open"],["verified","Verified"]] as const).map(([key,label], index) =>
        <button key={key} aria-pressed={filter === key} onClick={() => onFilter(key)}>{label} {counts[index]}</button>)}
    </div>
    {!!rows.length && <div className="property-list-scroll site-scrollbar" role="region" aria-label="Assigned property results" tabIndex={0}>
    {rows.map(row => <button key={row._id} className={row._id === selected ? "pi on" : "pi"}
      aria-pressed={row._id === selected} onClick={() => onSelect(row._id)}>
      <span className="ico"><StaffIcon name="house" /></span>
      <span className="t"><b>{row.title || "—"}</b><small>{row.location?.district || "—"}</small></span>
      <span className={row.status === "verified" ? "dot v" : isOpen(row) ? "dot" : "dot neutral"}
        aria-label={row.status.replaceAll("_"," ")} role="img" />
    </button>)}
    </div>}
    {!rows.length && <p role="status">{empty}</p>}
  </aside>;
}

function History({ id }: { id: string }) {
  const { member, workload, profileError, error, loading, loadProperty, retry } = useStaffActivity(id);
  const verifier = member?.role === "verifier";
  const [view, setView] = useState<"assigned" | "reviews">("assigned");
  const [params, setParams] = useSearchParams();
  const selectedId = params.get("property");
  function selectProperty(propertyId: string) {
    setParams(current => { const next = new URLSearchParams(current); next.set("property", propertyId); return next; }, { replace: true, preventScrollReset: true });
  }
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const assigned = workload?.assigned ?? [];
  const reviews = workload?.history ?? [];
  const term = search.trim().toLowerCase();
  const open = assigned.filter(isOpen).length;
  const verified = assigned.filter(row => row.status === "verified").length;
  const matches = (row: PropertyRow) => [row.title, row._id, row.location?.district,
    row.location?.mauza, row.location?.block, row.location?.state, row.location?.pincode]
    .some(value => value?.toLowerCase().includes(term));
  const filtered = assigned.filter(row => matches(row) &&
    (filter === "all" || (filter === "open" ? isOpen(row) : row.status === filter)));
  const reviewed = reviews.filter(matches);
  const matchingAssignments = assigned.filter(matches);
  const selected = filtered.find(row => row._id === selectedId) ?? filtered[0];
  const selectedIndex = selected ? filtered.indexOf(selected) : -1;
  function stepProperty(offset: number) {
    const next = filtered[selectedIndex + offset];
    if (!next) return;
    selectProperty(next._id);
    document.getElementById("staff-split")?.scrollIntoView({ block: "start" });
  }
  const partial = loading || !!error;
  const count = (value: number) => partial ? value + "+" : value;
  return <div className="staff-record">
    <StaffHero member={member} propertyId={selected && ["pending", "advisor_verified", "verified", "correction_required"].includes(selected.status) ? selected._id : undefined} />
    <div className="wrap">
      {member ? <ContactStrip member={member} /> : !profileError && <div className="card record-loading" role="status">Loading profile…</div>}
      {(error || profileError) && <div className="card record-error" role="alert">
        <span>{[profileError, error].filter(Boolean).join(" ")}</span>
        <button className="btn-sun" onClick={retry}>Retry</button>
      </div>}
      {!workload && loading && <div className="loading-grid" role="status" aria-label="Loading assignments and reviews"><div className="card skeleton" /><div className="card skeleton" /></div>}
      {workload && <>
        <StaffKpis verifier={verifier} values={[assigned.length, open, verified, reviews.length].map(count)} />
        <div className="sec">
          <h2 className="disp">{verifier ? "Verifier activity" : "Staff activity"}</h2>
          <label className="search"><StaffIcon name="search" />
            <input type="search" aria-label="Search assignments and reviews" placeholder="Search property, location or ID"
              value={search} onChange={event => setSearch(event.target.value)} /></label>
        </div>
        <ActivityTabs view={view} onChange={setView} assigned={count(assigned.length)} reviews={count(reviews.length)} />
        {view === "assigned" ? <div className="split" id="staff-split">
          <PropertyList rows={filtered} selected={selected?._id} onSelect={selectProperty}
            filter={filter} onFilter={setFilter} counts={[matchingAssignments.length, matchingAssignments.filter(isOpen).length, matchingAssignments.filter(row => row.status === "verified").length].map(count)}
            empty={assigned.length ? "No properties match." : partial ? "No properties loaded yet." : "No properties assigned yet."} />
          {selected && <section className="selected-property" aria-label="Selected property details">
            <PropertyDetail key={selected._id} row={selected} staffId={id} staffName={member?.name} verifier={verifier} loadProperty={loadProperty}
              nextId={filtered[selectedIndex + 1]?._id} />
            <div className="pn">
              <button disabled={selectedIndex === 0} onClick={() => stepProperty(-1)}>← Previous property</button>
              <button disabled={selectedIndex === filtered.length - 1} onClick={() => stepProperty(1)}>Next property →</button>
            </div>
          </section>}
        </div> : <section className="card record-panel review-panel" aria-labelledby="review-title">
            <h3 id="review-title">Review history <span>{count(reviews.length)}</span></h3>
            {reviewed.map(row => <PropertyActivity key={row._id} row={row} staffId={id} review />)}
            {!reviewed.length && <div className="empty" role="status"><span className="ico"><StaffIcon name="history" /></span>
              <b>{partial ? "No matching reviews loaded." : reviews.length ? "No matching reviews" : "No reviews yet"}</b>
              {!partial && !reviews.length && <p>Approvals, correction requests and rejections by this staff member will appear here.</p>}
            </div>}
          </section>}
      </>}
    </div>
  </div>;
}

export default function StaffHistoryScreen() {
  const { id = "" } = useParams();
  return <StaffShell><History key={id} id={id} /></StaffShell>;
}
