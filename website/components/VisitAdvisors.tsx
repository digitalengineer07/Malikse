import React,{useState,useEffect} from "react";
import type {SiteVisit,VisitAdvisorOption} from "../src/types/siteVisit.types";
import {siteVisitService as api,extractSiteVisitError} from "../src/services/siteVisitService";
import {rank,visitState,type Operation} from "./visitState";

export default function VisitAdvisors({v,start,refresh}:{v:SiteVisit;start:(op:Operation)=>void;refresh:()=>void}){
 const [open,toggle]=useState(false);
 const [rows,set]=useState<VisitAdvisorOption[]>();
 const [error,fail]=useState("");
 const [query,input]=useState("");
 const [search,find]=useState("");
 const [local,near]=useState(false);
 const [free,available]=useState(false);
 const [page,go]=useState(0);
 const current=v.staffId;
 const state=visitState(v,Date.now());
 useEffect(()=>{
   if(query.toLowerCase().trim()===search)return;
   const timer=setTimeout(()=>{find(query.toLowerCase().trim());go(0)},300);
   return ()=>clearTimeout(timer);
 },[query,search]);
 useEffect(()=>{
   if(!current&&!open)return;
   let live=true;
   fail("");set(undefined);
   api.getAvailableAdvisors(v._id).then(data=>{
     if(!live)return;
     if(data.currentAdvisorId!==(current?._id??null)||data.scheduledDate!==v.scheduledDate||
       data.slotStart!==v.slotStart||data.status!==v.status)fail("Visit changed. Refresh to continue.");
     else set([...data.advisors].sort(rank));
   }).catch(e=>{if(live)fail(extractSiteVisitError(e).message)});
   return ()=>{live=false};
 },[current,v,open]);
 const advisor=rows?.find(a=>a._id===current?._id);
 const results=rows?.filter(a=>(!local||a.matchesDistrict)&&(!free||a.available)&&
   [a.name,a.advisorCode,...(a.assignedDistricts||[])].join(" ").toLowerCase().includes(search))||[];
 const pageIndex=Math.min(page,Math.max(0,Math.ceil(results.length/6)-1));
 const offset=pageIndex*6;
 function details(a:VisitAdvisorOption){
   return <div className="sub">{a.assignedDistricts?.map(d=>d==="*"?"All districts":d).join(", ")||"District unavailable"} · {a.busyVisitCountOnDate} other visits that day</div>
 }
 return <section className="card">
 <div className="ch"><h2>Field advisor</h2><span className="sp"/>
 {(state.allowed.assign||state.allowed.change)&&<button className="btn" aria-expanded={open} onClick={()=>toggle(!open)}>{open?"Close directory":current?"Change advisor":"Assign advisor"}</button>}</div>
 {current?<div className="cur"><span className="av">{current.name?.slice(0,1)}</span>
 <div className="n"><b>{current.name||"Assigned advisor"}</b> {current.advisorCode}
 {advisor?details(advisor):<div className="sub">{rows||error?"District and workload unavailable":"Loading schedule…"}</div>}</div>
 <span className="chip">{state.closed?state.label:state.awaiting?"Awaiting confirmation":"Slot confirmed"}</span></div>:<div className="tile">No advisor assigned</div>}
 {v.staffNote&&<div className="note"><small>Advisor notes</small>{v.staffNote}</div>}
 {error&&<p role="alert">{error} <button className="btn" onClick={refresh}>Retry</button></p>}
 {open&&<div className="dir">
 <div className="row"><input type="search" className="search" aria-label="Search advisors" placeholder="Name, code or district" value={query} onChange={e=>input(e.target.value)}/>
 <label className="tog"><input type="checkbox" checked={free} onChange={()=>{available(!free);go(0)}}/>Available only</label>
 <label className="tog"><input type="checkbox" checked={local} onChange={()=>{near(!local);go(0)}}/>Same district</label></div>
 {!rows?!error&&"Checking availability…":!results.length?<p>{rows.length?"No matching advisors. Try different filters.":"No advisors available."}</p>:
 results.slice(offset,offset+6).map(a=>{
 const same=a._id===current?._id;
 return <button key={a._id} className="adv" disabled={same||!a.available}
 onClick={()=>start({kind:current?"change":"assign",advisor:a})}>
 <div className="n"><b>{a.name} · {a.advisorCode}</b>{details(a)}</div>
 <span className={"chip "+(same?"info":a.available?"ok":"bad")}>{same?"Current":a.available?"Select":"Occupied "+v.slotStart+"–"+v.slotEnd}</span></button>
 })}
 {!!results.length&&<div className="pg"><button className="btn ghost" disabled={!pageIndex} onClick={()=>go(pageIndex-1)}>Prev</button>
 <span aria-live="polite">{offset+1}–{Math.min(offset+6,results.length)} of {results.length}</span>
 <button className="btn ghost" disabled={offset+6>=results.length} onClick={()=>go(pageIndex+1)}>Next</button></div>}
 </div>}</section>
}
