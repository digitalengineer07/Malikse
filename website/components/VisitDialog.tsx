import React,{useEffect,useRef,useState} from "react";
import {siteVisitService as api,extractSiteVisitError} from "../src/services/siteVisitService";
import type {SiteVisit,VisitAvailabilitySlot} from "../src/types/siteVisit.types";
import {actions,clampVisitDate,isBookableVisitDate,ist,maxVisitDate,slot,today,visitState,type Operation} from "./visitState";

export default function VisitDialog({v,op,close,save,busy,error}:{
  v:SiteVisit;op:Operation;close:()=>void;busy:boolean;error:string;
  save:(request:()=>Promise<SiteVisit>)=>void;
}){
 const ref=useRef<HTMLDialogElement>(null);
 const [reason,write]=useState("");
 const [attempted,submit]=useState(false);
 const [day,date]=useState(clampVisitDate(v.scheduledDate));
 const [slots,list]=useState<VisitAvailabilitySlot[]>([]);
 const [time,choose]=useState("");
 const [loading,wait]=useState(true);
 const [failure,fail]=useState("");
 const [retry,reload]=useState(0);
 const k=op.kind;
 const required=k==="cancel"||k==="absent"||k==="reschedule";
 useEffect(()=>{
   const dialog=ref.current!;
   dialog.showModal();
   return ()=>dialog.close();
 },[]);
 useEffect(()=>{
   if(k!=="reschedule"||!isBookableVisitDate(day)) return;
   let live=true;
   wait(true);fail("");list([]);
   api.getAvailability(v.propertyId._id,day).then(data=>{
     if(live) list(data.slots);
   }).catch(e=>{if(live)fail(extractSiteVisitError(e).message)})
     .finally(()=>{if(live)wait(false)});
   return ()=>{live=false};
 },[day,k,v,retry]);
 function send(e:React.FormEvent){
   e.preventDefault();submit(true);
   if(busy||!visitState(v,Date.now()).allowed[k]||(required&&!reason.trim()))return;
   const note=reason.trim();
   if("advisor" in op){
     save(()=>api.assignAdvisor(v._id,op.advisor._id,k==="change"?{reassign:true,expectedAdvisorId:v.staffId!._id}:undefined));
   }else if(k==="reset") save(()=>api.resetCode(v._id));
   else if(k==="reschedule"){
     if(isBookableVisitDate(day)&&!loading&&slots.some(s=>s.available&&s.slotStart===time))
       save(()=>api.rescheduleVisit(v._id,{scheduledDate:day,slotStart:time,reason:note}));
   }else save(()=>api.cancelVisit(v._id,{reason:note,noShow:k==="absent"}));
 }
 return <dialog className="site-scrollbar" ref={ref} aria-labelledby="visit-heading" onCancel={e=>{e.preventDefault();if(!busy)close()}}>
 <form onSubmit={send} noValidate>
 <h2 id="visit-heading">{actions[k]}</h2>
 <p>{v.propertyId?.title} · {v.buyerId?.name}</p>
 <div className="tile">{ist(v.scheduledDate,true)} · {slot(v)}</div>
 {"advisor" in op&&<>
 <p><b>{v.staffId?.name||"Unassigned"} → {op.advisor.name} {op.advisor.advisorCode}</b></p>
 {k==="change"?<table className="ba"><thead><tr><th>Record</th><th>After reassignment</th></tr></thead>
 <tbody>{[["Property, buyer, date and time","Unchanged"],["Buyer code","New four-digit code generated"],
 ["Previous advisor GPS, notes and report","Cleared from the active visit"],
 ["Assignment history","Retained with an Advisor changed event"],["Notifications","Buyer and replacement advisor"]].map(([a,b])=>
 <tr key={a}><td>{a}</td><td>{b}</td></tr>)}</tbody></table>:<p>Confirm this appointment and notify the buyer and advisor.</p>}
 </>}
 {k==="reset"&&<p>Replace the code, clear failed attempts and notify the buyer?</p>}
 {k==="reschedule"&&<>
 <label>New date (IST)<input type="date" min={today()} max={maxVisitDate()} value={day} onChange={e=>{date(e.target.value);choose("");list([])}}/></label>
 {!isBookableVisitDate(day)?<p role="alert">Choose a date between today and {maxVisitDate()}.</p>:loading?<p>Loading slots…</p>:failure?<p role="alert">{failure} <button type="button" className="btn" onClick={()=>reload(n=>n+1)}>Retry</button></p>:
 <label>Available time (IST)<select value={time} onChange={e=>choose(e.target.value)} aria-invalid={attempted&&!time}>
 <option value="">{slots.some(s=>s.available)?"Select a time":"No available times"}</option>
 {slots.filter(s=>s.available).map(s=><option key={s.slotStart} value={s.slotStart}>{s.label}</option>)}</select></label>}
 {attempted&&!time&&<p role="alert">Select an available slot.</p>}
 {v.staffId&&<p>The buyer will be asked to confirm the new time.</p>}</>}
 {required&&<><label>Reason (required)<textarea required rows={3} maxLength={500} value={reason}
 aria-invalid={attempted&&!reason.trim()} onChange={e=>write(e.target.value)}/></label>
 {attempted&&!reason.trim()&&<p role="alert">Enter a reason to continue.</p>}</>}
 {error&&<p role="alert">{error}</p>}
 <div className="mf"><button type="button" className="btn ghost" disabled={busy} onClick={close}>Go back</button>
 <button className="btn" disabled={busy}>{busy?"Saving…":error?"Retry":k==="cancel"?"Confirm cancellation":k==="absent"?"Confirm no-show":k==="reset"?"Confirm reset":k==="reschedule"?"Submit":"Confirm assignment"}</button></div>
 </form></dialog>
}
