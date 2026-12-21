import {describe,it,expect} from "vitest";
import type {SiteVisit} from "../src/types/siteVisit.types";
import {clampVisitDate,isBookableVisitDate,visitState} from "./visitState";

const state=(fields:Partial<SiteVisit>={})=>visitState({
  status:"confirmed",staffId:{_id:"a"},slotEndUtc:new Date(2000).toISOString(),...fields
} as SiteVisit,1000);
describe("Visit state",()=>{
 it("prioritises assignment and confirmation over check-in",()=>{
   const a=state({staffId:null,status:"requested"});
   expect(a.step).toBe(0);
   expect(a.allowed.assign).toBe(true);
   expect(a.guide).toMatch(/Select/);
   const b=state({status:"rescheduled",staffCheckIn:{lockedAt:"now"}});
   expect(b.step).toBe(1);
   expect(b.guide).toMatch(/slot confirmation/);
 });
 it("distinguishes verification, lock and report",()=>{
   expect(state().step).toBe(2);
   expect(state().guide).toMatch(/buyer code/);
   const locked=state({staffCheckIn:{lockedAt:"now"}});
   expect(locked.allowed.reset).toBe(true);
   expect(locked.guide).toMatch(/Reset/);
   const checked=state({status:"checked_in",staffCheckIn:{lockedAt:"now",codeVerified:true}});
   expect(checked.step).toBe(3);
   expect(checked.guide).toMatch(/final report/);
   expect(checked.allowed.reset||checked.allowed.reschedule).toBe(false);
 });
 it("requires an ended slot and neither kind of attendance",()=>{
   const past={slotEndUtc:new Date(999).toISOString()};
   expect(state().allowed.absent).toBe(false);
   expect(state(past).allowed.absent).toBe(true);
   expect(state(past).guide).toMatch(/no-show/);
   expect(state({...past,buyerCheckIn:{checkedInAt:"now"}}).allowed.absent).toBe(false);
   expect(state({...past,verificationReport:{codeVerified:true}}).allowed.absent).toBe(false);
 });
 it.each(["completed","cancelled","no_show"] as const)("closes %s",status=>{
   const r=state({status,slotEndUtc:new Date(0).toISOString()});
   expect(r.guide).toBe("Visit closed.");
   expect(Object.values(r.allowed).some(Boolean)).toBe(false);
   expect(r.stopped).toBe(status!=="completed");
   if(!r.stopped)expect(r.step).toBe(4);
 });
 it("validates and clamps reschedule dates to the bookable IST range",()=>{
   expect(isBookableVisitDate("2026-12-11","2026-12-21","2027-01-20")).toBe(false);
   expect(isBookableVisitDate("2026-12-25","2026-12-21","2027-01-20")).toBe(true);
   expect(isBookableVisitDate("2027-02-01","2026-12-21","2027-01-20")).toBe(false);
   expect(isBookableVisitDate("invalid","2026-12-21","2027-01-20")).toBe(false);
   expect(clampVisitDate("2026-12-11","2026-12-21","2027-01-20")).toBe("2026-12-21");
   expect(clampVisitDate("2026-12-25","2026-12-21","2027-01-20")).toBe("2026-12-25");
   expect(clampVisitDate("2027-02-01","2026-12-21","2027-01-20")).toBe("2027-01-20");
   expect(clampVisitDate(undefined,"2026-12-21","2027-01-20")).toBe("2026-12-21");
 });
});
