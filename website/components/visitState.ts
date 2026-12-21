import type {SiteVisit, VisitAdvisorOption} from "../src/types/siteVisit.types";

export const steps = ["Requested","Advisor assigned","Confirmed","Verified on site","Completed"];
export const actions = {
  assign: "Assign advisor", change: "Change advisor", reschedule: "Reschedule visit",
  reset: "Reset verification code", cancel: "Cancel visit", absent: "Mark no-show"
};
export type Action = keyof typeof actions;
export type Operation = {kind: "assign"|"change"; advisor:VisitAdvisorOption} |
  {kind: Exclude<Action,"assign"|"change">};

export function visitState(v:SiteVisit, now:number) {
  const s=v.status;
  const stopped=s==="cancelled"||s==="no_show";
  const closed=stopped||s==="completed";
  const assigned=!!v.staffId?._id;
  const verified=!!(v.staffCheckIn?.codeVerified||v.verificationReport?.codeVerified);
  const locked=!verified&&!!v.staffCheckIn?.lockedAt;
  const absent=!closed && Date.parse(v.slotEndUtc)<=now && !v.buyerCheckIn?.checkedInAt && !verified;
  const awaiting=["pending","requested","rescheduled"].includes(s);
  const confirmed=s==="confirmed"||s==="checked_in"||(stopped&&
    [...(v.history||[])].reverse().find(h=>["confirmed","rescheduled","advisor_assigned"].includes(h.action))?.action?.match(/^(confirmed|advisor_assigned)$/));
  const step=s==="completed"?4:verified?3:confirmed?2:assigned?1:0;
  const label=s==="no_show"?"No-show":s==="rescheduled"?"Awaiting confirmation":
    s[0].toUpperCase()+s.slice(1).replace(/_/g," ");
  const guide=closed?"Visit closed.":!assigned?"Select an available advisor.":
    awaiting?"Awaiting slot confirmation.":locked?"Reset the locked verification code.":
    verified&&!v.verificationReport?.outcome?"Awaiting the advisor’s final report.":
    absent?"The slot has ended. Check attendance before marking a no-show.":
    "Awaiting buyer code verification.";
  const allowed:Record<Action,boolean>={
    assign:!assigned&&(s==="pending"||s==="requested"), change:assigned&&!closed,
    reschedule:!closed&&s!=="checked_in"&&!!v.propertyId?._id,
    reset:!closed&&locked, cancel:!closed, absent
  };
  return {step,closed,stopped,verified,locked,allowed,label,guide,awaiting,
    tone:stopped?"bad":s==="completed"?"ok":awaiting?"":"info"};
}

export function rank(a:VisitAdvisorOption,b:VisitAdvisorOption){
  return Number(b.available)-Number(a.available)||Number(b.matchesDistrict)-Number(a.matchesDistrict)
    ||a.busyVisitCountOnDate-b.busyVisitCountOnDate||a.name.localeCompare(b.name);
}
export function ist(value?:string,dayOnly=false){
  if(!value||!Number.isFinite(Date.parse(value))) return "Unavailable";
  return new Date(value).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",
    timeStyle:dayOnly?undefined:"short"})+(dayOnly?"":" IST");
}
export const MAX_VISIT_ADVANCE_DAYS = 30;
export const today=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Kolkata"}).format(new Date());
export const addDaysIst=(days:number,now=Date.now())=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Kolkata"}).format(new Date(now+days*86400000));
export const maxVisitDate=()=>addDaysIst(MAX_VISIT_ADVANCE_DAYS);
export function isBookableVisitDate(value?:string,minDate=today(),maxDate=maxVisitDate()):boolean{
  if(!value||!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return value>=minDate && value<=maxDate;
}
export function clampVisitDate(value?:string,minDate=today(),maxDate=maxVisitDate()):string{
  if(!value||!/^\d{4}-\d{2}-\d{2}$/.test(value)) return minDate;
  if(value<minDate) return minDate;
  if(value>maxDate) return maxDate;
  return value;
}
export const slot=(v:SiteVisit)=>v.slotLabel||[v.slotStart,v.slotEnd].join(" – ")+" IST";
