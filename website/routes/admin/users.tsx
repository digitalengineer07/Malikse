import React, { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { StaffShell } from "../../components/staff/StaffShell";
import { Icon, InspectPanel, KycBadge, joinedDate, type IconName } from "../../components/admin/UserInspectPanel";
import { approved, filters, PAGE_SIZE, useUsers, type Account, type Decision, type Filter, type RoleChangeResult, type Sort } from "../../src/hooks/useUsers";
import "./users.css";

type View = "list" | "cards";
type RoleFilter = "all" | "user" | "agent" | "malikse";
type Directory = NonNullable<ReturnType<typeof useUsers>["directory"]>;
const FILTER_IDS = filters.map(([id]) => id);
const ROLE_TABS: readonly [RoleFilter, string][] = [
  ["all", "All accounts"],
  ["user", "Clients"],
  ["agent", "Agents"],
  ["malikse", "MalikSe"],
];
const statTiles = [
  ["all", "all", "Total accounts", "people"],
  ["verified", "verified", "Verified identity", "verified-user"],
  ["pending_kyc", "pending", "Pending review", "schedule"],
  ["suspended", "suspended", "Suspended", "lock"],
] as const;

function UsersHero({ refresh, refreshing }: { refresh: () => void; refreshing: boolean }) {
  return <header className="whero"><div className="wrap">
    <div className="hero-actions">
      <Link className="back" to="/admin/dashboard"><Icon name="arrow-back" />Admin dashboard</Link>
      <button className={`btn-sun refresh ${refreshing ? "spin" : ""}`} disabled={refreshing} onClick={refresh}>
        <Icon name="refresh" />{refreshing ? "Refreshing…" : "Refresh"}
      </button>
    </div>
    <h1 className="disp">User accounts</h1>
    <p>View registered users, verify identity documents, inspect listed properties and deal history.</p>
  </div></header>;
}

function StatTiles({ counts, selected, onFilter }: {
  counts?: Directory["counts"]; selected: Filter; onFilter: (value: Filter) => void;
}) {
  return <div className="tiles">{statTiles.map(([filter,key,label,icon]) =>
    <button key={filter} className="tile" aria-pressed={selected === filter} onClick={() => onFilter(filter)}>
      <span className="ico"><Icon name={icon} size={25} /></span><span><b>{counts?.[key] ?? "—"}</b><small>{label}</small></span>
    </button>)}</div>;
}

function SearchPanel({ draft, setDraft, apply, counts, filter, onFilter, roleFilter, onRoleFilter, sort, onSort, view, onView }: {
  draft: string; setDraft: (value: string) => void; apply: (value: string) => void;
  counts?: Directory["counts"]; filter: Filter; onFilter: (value: Filter) => void;
  roleFilter: RoleFilter; onRoleFilter: (value: RoleFilter) => void;
  sort: Sort; onSort: (value: Sort) => void; view: View; onView: (value: View) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.key !== "/" || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey ||
          (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.matches("input, textarea, select")))) return;
      event.preventDefault();
      input.current?.focus();
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);
  return <section className="card panel" id="user-filters" aria-label="Search and filter accounts">
    <form className="sb" onSubmit={event => { event.preventDefault(); apply(draft); }}>
      <Icon name="search" size={22} />
      <input ref={input} value={draft} maxLength={120} aria-label="Search by name, email or mobile number"
        placeholder="Search by name, email or mobile number…" onChange={event => setDraft(event.target.value)} />
      {draft ? <button type="button" className="clr on" aria-label="Clear search"
        onClick={() => { setDraft(""); apply(""); input.current?.focus(); }}><Icon name="close" /></button> :
        <kbd className="kbd" aria-hidden="true">/</kbd>}
      <button className="btn-sun go" type="submit" aria-label="Search"><Icon name="search" /><span>Search</span></button>
    </form>
    <div className="fr">
      <div className="chips" role="group" aria-label="Account role filter">
        {ROLE_TABS.map(([id, label]) => (
          <button key={id} className="chip role-chip" aria-pressed={roleFilter === id} onClick={() => onRoleFilter(id)}>
            {label}
          </button>
        ))}
      </div>
      <div className="chips" role="group" aria-label="Account filter">
        {filters.map(([id,label,key]) => <button key={id} className="chip" aria-pressed={filter === id} onClick={() => onFilter(id)}>
          {label}<i>{counts?.[key] ?? "—"}</i></button>)}
      </div>
      <div className="ctl">
        <label className="sel"><select aria-label="Sort accounts" value={sort} onChange={event => onSort(event.target.value as Sort)}>
          <option value="new">Newest first</option><option value="old">Oldest first</option><option value="az">Name A–Z</option>
        </select><Icon name="expand-more" /></label>
        <div className="vt2" role="group" aria-label="Account view">
          <button aria-pressed={view === "list"} onClick={() => onView("list")}><Icon name="view-list" size={16} />List</button>
          <button aria-pressed={view === "cards"} onClick={() => onView("cards")}><Icon name="grid-view" size={16} />Cards</button>
        </div>
      </div>
    </div>
  </section>;
}

const palette = [
  ["#FFF1C0","#8a6200","#FCC61C"], ["#e6edfd","#2457d6","#b7c9f7"], ["#e3f4e9","#0B8A3E","#9fd8b8"],
  ["#fde9ed","#C4233F","#f2b3c0"], ["#efe6fb","#6b3fc4","#d3bff3"], ["#ddf3f6","#0b7285","#a5d9e2"],
];
function Avatar({ user, large }: { user: Account; large?: boolean }) {
  const name = user.name?.trim() || "";
  const words = name.split(/\s+/);
  const initials = words.length > 1 ? words[0][0] + words[1][0] : name.slice(0,2);
  const [background,color,ring] = palette[(name.length + (name.codePointAt(0) || 0)) % palette.length];
  return <span className={large ? "gav" : "av"} style={{ background,color,"--c2":ring } as React.CSSProperties} aria-hidden="true">
    {initials.toUpperCase() || "—"}</span>;
}
function RoleBadge({ role }: { role?: Account["role"] }) {
  if (role === "agent") return <span className="role-tag is-agent">Agent</span>;
  if (role === "malikse") return <span className="role-tag is-malikse">MalikSe Team</span>;
  return <span className="role-tag is-user">Client</span>;
}
function ProfileName({ user }: { user: Account }) {
  return <><span>{user.name || "—"}</span>{approved(user) && <i className="vt" title="Identity verified" aria-label="Identity verified">
    <Icon name="check" size={11} /></i>}<RoleBadge role={user.role} /></>;
}
function InspectButton({ open, toggle, user }: { open: boolean; toggle: () => void; user: Account }) {
  return <button className="ins" aria-expanded={open} aria-label={`Inspect ${user.name || "account"}`} onClick={toggle}>
    Inspect <Icon name="expand-more" size={16} /></button>;
}
function DocumentCount({ user }: { user: Account }) {
  const count = user.kycDocuments?.length;
  return <small>{count == null ? "—" : count === 0 ? "No documents yet" : `${count} ${count === 1 ? "document" : "documents"} uploaded`}</small>;
}
type AccountViewProps = React.PropsWithChildren<{ user: Account; open: boolean; toggle: () => void }>;
function UserRow({ user, open, toggle, children }: AccountViewProps) {
  return <article className={`u ${open ? "open" : ""} ${user.isSuspended ? "sus" : approved(user) ? "ap" : ""}`}>
    <div className="row">
      <div className="pf"><Avatar user={user} /><div className="profile-meta"><b><ProfileName user={user} /></b><small><Icon name="event" size={14} />Joined {joinedDate(user.createdAt)}</small></div></div>
      <div className="ct"><div><Icon name="email" size={16} /><span>{user.email || "—"}</span></div><div><Icon name="phone" size={16} /><span>{user.mobile ? "+91 " + user.mobile : "—"}</span></div></div>
      <div className="kc"><KycBadge user={user} /><DocumentCount user={user} /></div>
      <InspectButton user={user} open={open} toggle={toggle} />
    </div>{children}
  </article>;
}

function ContactCopy({ icon, value }: { icon: IconName; value?: string }) {
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), 1500);
    return () => clearTimeout(timer);
  }, [message]);
  if (!value) return <div className="cc2 none"><Icon name={icon} />—</div>;
  return <button className="cc2" onClick={async () => {
    try { await navigator.clipboard.writeText(value); setMessage("Copied"); }
    catch { setMessage("Copy failed"); }
  }}><Icon name={icon} /><span>{value}</span><em aria-live="polite">{message || "Copy"}</em></button>;
}

function UserCard({ user, open, toggle, children }: AccountViewProps) {
  return <article className={`u gc ${open ? "open" : ""} ${user.isSuspended ? "sus" : approved(user) ? "ap" : ""}`}>
    <div className="gtop"><span className="gtag"><KycBadge user={user} /></span></div>
    <Avatar user={user} large />
    <div className="gbd"><h3><ProfileName user={user} /></h3>
      <div className="jd"><Icon name="event" size={14} />Joined {joinedDate(user.createdAt)}</div>
      <div className="gct"><ContactCopy icon="phone" value={user.mobile ? "+91 " + user.mobile : undefined} />
        <ContactCopy icon="email" value={user.email} /></div>
      <div className="gk"><div><KycBadge user={user} /><DocumentCount user={user} /></div>
        <InspectButton user={user} open={open} toggle={toggle} /></div>
    </div>{children}
  </article>;
}

function Pagination({ page, total, onPage }: { page: number; total: number; onPage: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const visible = [...new Set([1,page - 1,page,page + 1,pages].filter(value => value >= 1 && value <= pages))].sort((a,b) => a - b);
  return <nav className="pg" aria-label="User account pages"><span>Page <b>{page}</b> of {pages}</span>
    <div className="pgn"><button disabled={page === 1} onClick={() => onPage(page - 1)}>← Prev</button>
      {visible.map((value,index) => <React.Fragment key={value}>
        {index > 0 && value - visible[index - 1] > 1 && <span aria-hidden="true">…</span>}
        <button aria-current={value === page ? "page" : undefined} onClick={() => onPage(value)}>{value}</button>
      </React.Fragment>)}
      <button disabled={page === pages} onClick={() => onPage(page + 1)}>Next →</button></div>
  </nav>;
}

function Toast({ message }: { message: string }) {
  return <div className={message ? "toast on" : "toast"} role="status">{message}</div>;
}
const decisionMessages: Record<Decision, string> = {
  approve:"Identity approved", correction:"Correction requested", reject:"KYC rejected", suspend:"Account suspended", restore:"Account restored",
};
function savedView(): View {
  try { return localStorage.getItem("malikse-admin-users-view") === "cards" ? "cards" : "list"; }
  catch { return "list"; }
}
function scrollToFilters() {
  document.getElementById("user-filters")?.scrollIntoView({ block: "start",
    behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
}

function UsersDirectory() {
  const [params, setParams] = useSearchParams();
  const search = (params.get("search") || "").slice(0,120);
  const legacyPending = !params.has("filter") && params.get("view") === "pending_kyc";
  const rawFilter = params.get("filter") as Filter;
  const filter = FILTER_IDS.includes(rawFilter) ? rawFilter : legacyPending ? "pending_kyc" : "all";
  const rawRole = params.get("role");
  const roleFilter: RoleFilter =
    rawRole === "user" || rawRole === "agent" || rawRole === "malikse" ? rawRole : "all";
  const rawSort = params.get("sort");
  const sort = rawSort === "old" || rawSort === "az" ? rawSort : "new";
  const rawPage = Number(params.get("page"));
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const requestedView = params.get("view");
  const view = requestedView === "cards" || requestedView === "list" ? requestedView : savedView();
  const [draft, setDraft] = useState(search);
  const [selected, setSelected] = useState<string>();
  const [inspected, setInspected] = useState<Account>();
  const [message, setMessage] = useState("");
  const [refreshRevision, setRefreshRevision] = useState<number>();
  const { directory, loading, error, completed, revision, reload, decide, changeRole } = useUsers(search, filter, sort, page, roleFilter);

  function update(values: Record<string,string>, replace = false) {
    setParams(current => {
      const next = new URLSearchParams(current);
      if (legacyPending) { next.set("filter","pending_kyc"); next.set("view",view); }
      Object.entries(values).forEach(([key,value]) => value ? next.set(key,value) : next.delete(key));
      return next;
    }, { replace, preventScrollReset: true });
  }
  function changeFilter(value: Filter, scroll = false) {
    setSelected(undefined);
    setInspected(undefined);
    update({ filter:value, page:"1" });
    if (scroll) scrollToFilters();
  }
  useEffect(() => setDraft(search), [search]);
  useEffect(() => {
    if (draft.trim() === search) return;
    const timer = setTimeout(() => update({ search:draft.trim(), page:"1" }, true), 250);
    return () => clearTimeout(timer);
  }, [draft, search, params]);
  useEffect(() => {
    if (!loading && directory && refreshRevision !== undefined && refreshRevision === completed) {
      setMessage(`Updated · ${directory.counts.all} accounts loaded`);
      setRefreshRevision(undefined);
    } else if (!loading && error && refreshRevision !== undefined) {
      setRefreshRevision(undefined);
    }
  }, [loading, directory, refreshRevision, completed, error]);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), 2400);
    return () => clearTimeout(timer);
  }, [message]);

  const Entry = view === "cards" ? UserCard : UserRow;
  const rows = directory?.items ?? [];
  const pinned = inspected && selected === inspected._id && !rows.some(row => row._id === selected);
  function onUpdated(user: Account, action: Decision) {
    setInspected(user);
    setMessage(decisionMessages[action] + (user.name ? " · " + user.name : ""));
  }
  function onRoleUpdated(result: RoleChangeResult) {
    setInspected(result.user);
    const label = result.user.role === "agent" ? "Agent" : "Client";
    const notes: string[] = [];
    if (result.liveMovedToAgent > 0) {
      notes.push(`${result.liveMovedToAgent} moved to Agent`);
    }
    if (result.inProcessDiscarded > 0) {
      notes.push(`${result.inProcessDiscarded} in-process discarded`);
    }
    if (result.unpublishedDraftsReset > 0) {
      notes.push(`${result.unpublishedDraftsReset} ${result.unpublishedDraftsReset === 1 ? "draft" : "drafts"} reset to Owner review`);
    }
    setMessage(
      result.changed
        ? `Switched to ${label}${result.user.name ? " · " + result.user.name : ""}${notes.length ? " · " + notes.join(" · ") : ""}`
        : `Account is already ${label}`
    );
  }
  function renderEntry(user: Account) {
    const open = selected === user._id;
    return <Entry key={user._id} user={user} open={open} toggle={() => {
      setSelected(open ? undefined : user._id);
      setInspected(undefined);
    }}>{open && <InspectPanel user={user} decide={decide} changeRole={changeRole} onUpdated={onUpdated} onRoleUpdated={onRoleUpdated} />}</Entry>;
  }
  return <div className="users-directory">
    <UsersHero refreshing={refreshRevision !== undefined} refresh={() => { setRefreshRevision(revision + 1); reload(); }} />
    <div className="wrap">
      <StatTiles counts={directory?.counts} selected={filter} onFilter={value => changeFilter(value,true)} />
      <SearchPanel draft={draft} setDraft={setDraft} apply={value => update({ search:value.trim(),page:"1" })}
        counts={directory?.counts} filter={filter} onFilter={changeFilter}
        roleFilter={roleFilter} onRoleFilter={value => {
          setSelected(undefined);
          setInspected(undefined);
          update({ role: value === "all" ? "" : value, page: "1" });
        }}
        sort={sort} onSort={value => {
          setSelected(undefined); setInspected(undefined); update({ sort:value,page:"1" });
        }} view={view} onView={value => {
          try { localStorage.setItem("malikse-admin-users-view",value); } catch {}
          update({ view:value });
        }} />
      {error && <div className="card nores" role="alert"><b>Could not load user accounts</b><p>{error}</p>
        <button className="btn-sun" onClick={reload}>Retry</button></div>}
      {loading && !directory && <div className="list directory-loading" role="status" aria-label="Loading accounts">
        {[0,1,2,3].map(key => <div className="u" key={key} />)}</div>}
      {rows.length > 0 && view === "list" && <div className="th" aria-hidden="true">
        <span>User profile</span><span>Contact information</span><span>KYC status</span><span>Action</span>
      </div>}
      {!!rows.length && <div className={view === "cards" ? "list grid" : "list"} aria-busy={loading}>{rows.map(renderEntry)}</div>}
      {pinned && <section className="retained-inspection" aria-label="Updated account outside current filter">{renderEntry(inspected)}</section>}
      {!loading && directory && !rows.length && <div className="nores"><span className="ico"><Icon name="search" size={28} /></span>
        <b>No users found</b><p>Try another search or reset your filters.</p>
        <button className="btn-sun" onClick={() => { setDraft(""); update({ search:"",filter:"all",role:"",sort:"new",page:"1" }); }}>Reset filters</button>
      </div>}
      {!!directory?.total && <Pagination page={directory.page} total={directory.total} onPage={value => {
        setSelected(undefined); setInspected(undefined); update({ page:String(value) }); scrollToFilters();
      }} />}
    </div>
    <Toast message={message} />
  </div>;
}

export default function ManageUsersScreen() {
  return <StaffShell pageTitle="User accounts"
    accessDescription="Use your admin account to manage user accounts and review identity verification.">
    <UsersDirectory />
  </StaffShell>;
}
