import { MaterialIcons } from "@/web/icons";
import React,{useCallback,useEffect,useState} from "react";
import {Link} from "react-router-dom";
import {siteVisitService as api,extractSiteVisitError} from "../src/services/siteVisitService";
import type {SiteVisit} from "../src/types/siteVisit.types";
import PropertyImage from "./PropertyImage";
import VerifiedPropertyMap from "./VerifiedPropertyMap";
import VisitAdvisors from "./VisitAdvisors";
import VisitDialog from "./VisitDialog";
import {actions,ist,slot,steps,visitState,type Operation} from "./visitState";
import "./ManageVisit.css";

const events:Record<string,string>={
 requested:"Visit requested", verifier_assigned:"Assigned to verifier", advisor_assigned:"Advisor assigned",advisor_reassigned:"Advisor changed",
 confirmed:"Visit confirmed",rescheduled:"Visit rescheduled",buyer_checked_in:"Buyer checked in",
 staff_checked_in:"Advisor checked in",buyer_code_verified:"Code verified",code_reset:"Code reset",
 code_locked:"Code locked",completed:"Visit completed",cancelled:"Visit cancelled",no_show:"No-show"
};
function Timeline({v}:{v:SiteVisit}){
 const history=[...(v.history||[])].reverse().sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
 return <section className="card"><h2>Visit activity</h2><div className="sub">Latest first · {history.length} events</div>
 <ul className="tl">{history.map((h,i)=>{
 const actor=[v.buyerId,v.staffId,v.assignedVerifierId].find(person=>person?._id===h.by)?.name;
 return <li key={i} className={["cancelled","no_show","code_locked"].includes(h.action)?"r":["confirmed","completed","buyer_code_verified"].includes(h.action)?"g":"b"}>
 <div className="activity-head"><b>{events[h.action]||h.action.replaceAll("_"," ")}</b>
 <time dateTime={h.at}>{ist(h.at)}</time></div><span>{actor|| (h.by?"Account ending "+String(h.by).slice(-6):"Account unavailable")}</span>
 {h.note&&<div>{h.note}</div>}
 {h.scheduledDate&&<span>Slot · {ist(h.scheduledDate,true)} {h.slotStart} {h.slotEnd&&"– "+h.slotEnd+" IST"}</span>}</li>
 })}</ul>
 <small className="sub">Shows recorded workflow events only; page views and failed attempts are not audited.</small></section>
}

function Evidence({v}:{v:SiteVisit}){
 const {verified,locked}=visitState(v,Date.now());
 const r=v.verificationReport;
 const p=v.propertyId, lat=p?.location?.lat,lng=p?.location?.lng;
 const mapped=v.locationUnlocked!==false&&typeof lat==="number"&&typeof lng==="number"&&
   Math.abs(lat)<=90&&Math.abs(lng)<=180&&(lat!==0||lng!==0);
 return <>
 <section className="card"><h2>Visit progress</h2><div className="three">
 {[v.buyerCheckIn,v.staffCheckIn].map((c,i)=><div className="mon" key={i}>
 <h3>{i?"Advisor":"Buyer"} GPS check-in</h3>
 <span className={"chip "+(c?.checkedInAt?"ok":"mute")}>{c?.checkedInAt?"Recorded":"Not recorded"}</span>
 {c?.checkedInAt&&<div className="sub">{ist(c.checkedInAt)}</div>}
 {c?.distanceMeters!=null&&<div>{c.distanceMeters} m from property</div>}</div>)}
 <div className="mon"><h3>Buyer verification code</h3>
 <span className={"chip "+(verified?"ok":locked?"bad":"mute")}>{verified?"Verified":locked?"Locked":"Unverified"}</span>
 <div className="code">• • • •</div><div className="sub">Visible to the buyer only</div></div>
 </div></section>
 <section className="card" id="visit-report" tabIndex={-1}><h2>Final verification report</h2>
 {r?.outcome||r?.completedAt?<div className="note">
 {r.outcome&&<b className={"chip "+(r.outcome==="discrepancy_noted"?"bad":"ok")}>{({location_matched:"Location matched",boundary_clarified:"Boundary clarified",discrepancy_noted:"Discrepancy noted"})[r.outcome]}</b>}
 {r.notes&&<p>{r.notes}</p>}{r.distanceMeters!=null&&<p>Verified distance · {r.distanceMeters} m</p>}
 {r.completedAt&&<small>Completed {ist(r.completedAt)}</small>}</div>:<div className="tile">{visitState(v,Date.now()).closed?"No report submitted.":"Awaiting the advisor’s report."}</div>}</section>
 <section className="card"><h2>Property location</h2>
 {mapped?<><div className="visit-map"><VerifiedPropertyMap properties={[p as any]} onSelect={()=>{}} mapLayer="satellite" showControls/></div>
 <div className="mapbar"><span>{lat}, {lng}</span><a className="btn" target="_blank" rel="noopener noreferrer" href={"https://www.google.com/maps/dir/?api=1&destination="+lat+","+lng}>Google Maps directions ↗</a></div></>:<div className="tile">Property coordinates unavailable.</div>}</section>
 </>
}

function message(e:unknown){
 const {status,message}=extractSiteVisitError(e);
 if(status===401)return "Your session expired. Please sign in again.";
 if(status===403)return "No access. You do not have permission for this request.";
 if(status===404)return "Visit not found.";
 if(!status)return "Could not reach the server. Check your connection and retry.";
 return message;
}

export default function ManageVisit({id}:{id:string}){
 const [visit,setVisit]=useState<SiteVisit>();
 const [busy,wait]=useState(false);
 const [error,fail]=useState("");
 const [modalError,warn]=useState("");
 const [toast,notify]=useState("");
 const [op,open]=useState<Operation>();
 const [now,tick]=useState(Date.now);
 const load=useCallback(async(signal?:AbortSignal,notice="")=>{
   wait(true);fail(notice);
   try{
     const data=await api.getVisit(id);
     if(!signal?.aborted){setVisit(data);tick(Date.now())}
   }catch(e){
     if(!signal?.aborted){setVisit(undefined);fail(notice+" "+message(e))}
   }finally{if(!signal?.aborted)wait(false)}
 },[id]);
 useEffect(()=>{
   const control=new AbortController();
   void load(control.signal);
   return ()=>control.abort();
 },[load]);
 useEffect(()=>{
   const ms=Date.parse(visit?.slotEndUtc||"")-now;
   if(ms>0){
     const timer=setTimeout(()=>tick(Date.now()),Math.min(ms+20,2147483647));
     return ()=>clearTimeout(timer);
   }
 },[visit,now]);
 useEffect(()=>{
   if(!toast)return;
   const timer=setTimeout(()=>notify(""),4500);
   return ()=>clearTimeout(timer);
 },[toast]);
 async function save(request:()=>Promise<SiteVisit>){
   if(busy||!op)return;
   wait(true);warn("");fail("");notify("");
   try{
     const updated=await request();
     open(undefined);setVisit(updated);
     notify(({assign:"Advisor assigned",change:"Advisor changed",reset:"Code reset",cancel:"Visit cancelled",absent:"No-show recorded",reschedule:"Visit rescheduled"})[op.kind]);
     await load();
   }catch(e){
     const {status}=extractSiteVisitError(e);
     if(status===409||status===403||status===401||status===404){
       open(undefined);
       await load(undefined,(status===409 && !/slot|no-show|booked/i.test(message(e))?"This visit was changed by someone else. ":"")+message(e));
     }else warn(message(e));
   }finally{wait(false)}
 }
 const refresh=()=>void load();
 const start=(action:Operation)=>{warn("");open(action)};
 const v=visit;
 if(!v)return <main className="mv"><div className="wrap">
 <Link className="btn" to="/visits">← Site visits</Link>
 {error?<p role="alert">{error} <button className="btn" disabled={busy} onClick={refresh}>Retry</button></p>:
 <div role="status">Loading visit…<div className="skeleton"/><div className="skeleton"/></div>}
 </div></main>;
 const {step,label,tone,guide,allowed,closed,stopped}=visitState(v,now);
 const p=v.propertyId,l=p?.location;
 const hasReport=!!(v.verificationReport?.outcome||v.verificationReport?.completedAt);
 const closedAt=closed && (v.verificationReport?.completedAt || [...(v.history||[])].reverse().find(h=>h.action===v.status)?.at);
 const chip=<span className={"chip "+tone}>{label}</span>;
 return <main className="mv"><div className="wrap">
 <section className="hero"><div className="ht"><Link className="back" aria-label="Back to site visits" to="/visits"><svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 12H4m7-7-7 7 7 7"/></svg></Link>
 <div><div className="role">Verifier panel</div><h1>Manage Visit</h1></div>
 <span className="sp"/>{chip}<button disabled={busy} className="btn" onClick={refresh}>↻ Refresh</button></div>
 <ol className="steps">{steps.map((s,i)=><li key={s} aria-label={s} aria-current={i===step?"step":undefined}
 className={"step "+(i<step?"done":i===step?stopped?"now bad":"now":"")}><i>{i+1}</i><span>{s}</span></li>)}</ol></section>
 <div className={"guide "+(stopped?"bad":closed?"ok":"")} role="status">
   <span className="guide-icon" aria-hidden="true">
     <MaterialIcons name={stopped?"close":closed?"check":"info-outline"} size={22} color="currentColor"/>
   </span>
   <div className="guide-copy">
     <strong>{stopped?(v.status==="no_show"?"No-show recorded":"Visit cancelled"):closed?"Visit completed":guide}</strong>
     {closed && <small>{closedAt ? ist(closedAt) : "This visit is closed."}</small>}
   </div>
   {closed && hasReport && <a className="guide-link" href="#visit-report">View report <span aria-hidden="true">↓</span></a>}
 </div>
 {error&&<div role="alert">{error} <button className="btn" disabled={busy} onClick={refresh}>Retry</button></div>}
 <div className="grid" inert={busy&&!op}>
 <div><section className="card">
 <div className="prop">
 {p?.media?.photos?.[0]&&<div className="thumb"><PropertyImage source={{uri:p.media.photos[0]}} thumbnailWidth={360} resizeMode="cover" style={{width:"100%",height:"100%"}}/></div>}
 <div className="pi">{chip}<h2>{p?.title||"Property unavailable"}</h2><div className="sub">{[l?.block,l?.district,l?.state,l?.pincode].filter(Boolean).join(", ")||"Location unavailable"}</div>
 {p?._id&&<Link className="btn dark sm" to={"/property/"+p._id}>View property ↗</Link>}</div></div>
 <div className="tiles">{[["Visit date",ist(v.scheduledDate,true)],["Time slot (IST)",slot(v)],["Buyer",v.buyerId?.name],["Verifier",v.assignedVerifierId?.name||"Unassigned"],["Visitors",v.visitorsCount]].map(([name,value])=><div className="tile" key={name}><small>{name}</small><b>{value??"Unavailable"}</b></div>)}</div>
 {[["Buyer notes",v.buyerNote],["Reschedule reason",v.rescheduleReason],["Closure reason",v.cancelReason]].map(([name,value])=>value&&<div className="note" key={name}><small>{name}</small>{value}</div>)}
 </section>
 <VisitAdvisors key={v.updatedAt} v={v} start={start} refresh={refresh}/>
 <Evidence v={v}/></div>
 <aside className="side site-scrollbar"><section className="card"><h2>Visit actions</h2>
 <div className="act">{closed?"No actions available":(["reschedule","reset","absent","cancel"] as const).map(kind=>allowed[kind]&&
 <button key={kind} disabled={busy} className={"btn "+(kind==="cancel"?"danger":kind==="reschedule"?"":"ghost")} onClick={()=>start({kind})}>{actions[kind]}</button>)}</div>
 </section><Timeline v={v}/></aside></div>
 {op&&<VisitDialog op={op} v={v} close={()=>open(undefined)} busy={busy} error={modalError} save={save}/>}
 </div><div className={"toast "+(toast?"show":"")} role="status" aria-live="polite">{toast}</div></main>
}
