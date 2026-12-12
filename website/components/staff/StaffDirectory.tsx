import React from "react";
import { Link } from "react-router-dom";
import type { Member, Role } from "../../src/hooks/useStaff";
import { StaffIcon } from "./StaffIcon";

export function StaffHero() {
  return <header className="whero"><div className="wrap"><div>
    <Link className="back" to="/admin/dashboard"><StaffIcon name="back" />Admin dashboard</Link>
    <h1 className="disp">Advisors and verifiers</h1>
    <p>Create staff accounts and track their active assignments and review history.</p>
  </div></div></header>;
}

export function StatCards({ members, openAssignments, ready, onAdd }: {
  members: Member[]; openAssignments?: number; ready: boolean; onAdd: () => void;
}) {
  const stats = [
    { label: "Total staff", value: members.length, icon: "people", tone: "" },
    { label: "Active accounts", value: members.filter(member => member.active).length, icon: "shield", tone: "ok" },
    { label: "Open assignments", value: openAssignments, icon: "work", tone: "dark" },
  ] as const;
  return <section aria-label="Staff overview" className="mix">
    <button className="cta" onClick={onAdd}><span className="plus"><StaffIcon name="plus" /></span>
      <span><b>Add staff member</b><br /><small>Create an advisor or verifier</small></span></button>
    {stats.map(stat => <div key={stat.label} className={`card stat lift ${stat.tone}`}>
      <span className="ico"><StaffIcon name={stat.icon} /></span>
      <div><b>{ready ? stat.value ?? "—" : "—"}</b><small>{stat.label}</small></div>
    </div>)}
  </section>;
}

export type Filter = "all" | Role;
export function FilterBar({ matches, filter, setFilter, search, setSearch, ready }: {
  matches: Member[]; filter: Filter; setFilter: (role: Filter) => void;
  search: string; setSearch: (term: string) => void; ready: boolean;
}) {
  return <div className="bar"><div className="tabs" role="group" aria-label="Filter by role">
    {(["all", "ADVISOR", "VERIFIER"] as const).map(role => <button key={role} className="tab"
      aria-pressed={filter === role} onClick={() => setFilter(role)}>
      {{ all: "All", ADVISOR: "Advisors", VERIFIER: "Verifiers" }[role]}
      <i>{ready ? matches.filter(row => role === "all" || row.role === role).length : "—"}</i>
    </button>)}
  </div><label className="search"><StaffIcon name="search" /><input type="search" autoComplete="off"
    aria-label="Search staff by name, phone or email" placeholder="Search name, phone or email"
    value={search} onChange={event => setSearch(event.target.value)} /></label></div>;
}

type Actions = { onReset: (member: Member) => void; onStatus: (member: Member) => void };
export function StaffCard({ member, onReset, onStatus }: Actions & { member: Member }) {
  const verifier = member.role === "VERIFIER";
  const statusAction = member.active ? "Deactivate" : "Reactivate";
  return <article className={`card pc lift ${verifier ? "v" : ""}`}>
    <div className="ph"><span className="sav disp" aria-hidden="true">{member.name.charAt(0).toUpperCase()}</span>
      <div><b>{member.name}</b><span className="role">{verifier ? "Verifier" : "Advisor"}</span>
        {!member.active && <strong className="inactive">Inactive</strong>}</div></div>
    <div className="ct"><div><StaffIcon name="phone" /><span>+91 {member.phone}</span></div>
      {member.email && <div><StaffIcon name="mail" /><span title={member.email}>{member.email}</span></div>}</div>
    <div className="wk"><div><small>Assignments</small><b>{member.activeAssignments ?? "—"}</b></div>
      <div><small>Reviews done</small><b>{member.reviewsCompleted ?? "—"}</b></div></div>
    <div className="pa"><Link className="btn-navy" aria-label={`History for ${member.name}`} to={`/admin/staff/${member.id}/history`}>History</Link>
      <button className="btn-ghost" aria-label={`Reset password for ${member.name}`} onClick={() => onReset(member)}>Reset</button>
      <button className="ic" title={statusAction} aria-label={`${statusAction} ${member.name}`} onClick={() => onStatus(member)}>
        <StaffIcon name={member.active ? "block" : "check"} /></button></div>
  </article>;
}

export function StaffGrid({ members, loading, error, onAdd, onReset, onStatus, retry }: Actions & {
  members: Member[]; loading: boolean; error: string; onAdd: () => void; retry: () => void;
}) {
  if (error && !members.length) return <div className="nores" role="alert"><b>{error}</b><button className="btn-sun" onClick={retry}>Try again</button></div>;
  if (loading) return <div className="grid" aria-label="Loading staff" aria-busy="true">
    {[0,1,2].map(key => <div key={key} className="card pc skeleton" aria-hidden="true"><span /><span /><span /></div>)}</div>;
  return <>{error && <div className="nores" role="alert"><b>Could not refresh staff. Showing the last loaded profiles.</b>
    <button className="btn-sun" onClick={retry}>Refresh</button></div>}
    {!members.length && <div className="nores" role="status"><b>No staff found</b>Try another name or filter.</div>}
    <section className="grid" aria-label="Staff accounts">{members.map(member =>
      <StaffCard key={member.id} member={member} onReset={onReset} onStatus={onStatus} />)}
      <button className="card pc addc" onClick={onAdd}><span className="plus"><StaffIcon name="plus" /></span>Add another member</button>
    </section></>;
}
