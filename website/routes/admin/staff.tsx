import React, { useState } from "react";
import { useStaff } from "../../src/hooks/useStaff";
import { FilterBar, StaffGrid, StaffHero, StatCards, type Filter } from "../../components/staff/StaffDirectory";
import { CreateStaffDrawer, type StaffAction } from "../../components/staff/CreateStaffDrawer";
import { StaffShell } from "../../components/staff/StaffShell";

function Directory() {
  const staff = useStaff();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [action, setAction] = useState<StaffAction | null>(null);
  const [notice, setNotice] = useState("");
  const query = search.trim().toLowerCase();
  const digits = query.replace(/[\s()+-]/g, "");
  const matches = staff.members.filter(member =>
    member.name.toLowerCase().includes(query) || member.email?.toLowerCase().includes(query) ||
    (/^\d+$/.test(digits) && ("91" + member.phone).includes(digits)));
  const visible = matches.filter(member => filter === "all" || member.role === filter);
  const { ready } = staff;
  const add = () => setAction({ kind: "create" });
  return <><StaffHero /><div className="wrap">
    <StatCards members={staff.members} openAssignments={staff.openAssignments} ready={ready} onAdd={add} />
    <FilterBar matches={matches} search={search} setSearch={setSearch} filter={filter} setFilter={setFilter} ready={ready} />
    {notice && <p className="notice" role="status">{notice}</p>}
    <StaffGrid members={visible} loading={staff.loading && !ready} error={staff.error} retry={staff.refresh}
      onAdd={add} onReset={member => setAction({ kind: "reset", member })}
      onStatus={member => setAction({ kind: "status", member })} />
  </div>{action && <CreateStaffDrawer action={action} close={() => setAction(null)}
    create={staff.create} reset={staff.reset} setActive={staff.setActive} onSuccess={message => {
      if (action.kind === "create") { setFilter("all"); setSearch(""); }
      setNotice(message); setAction(null);
    }} />}</>;
}

export default function ManageStaffScreen() {
  return <StaffShell><Directory /></StaffShell>;
}
