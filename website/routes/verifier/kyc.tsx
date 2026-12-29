import React,{useEffect,useRef,useState} from "react";
import {Link} from "react-router-dom";
import AppHeader from "../../components/AppHeader";
import WebFooter from "../../components/WebFooter";
import {MaterialIcons} from "@/web/icons";
import {useAuthStore} from "../../src/store/authStore";
import {kycService as api,KYC_DOCUMENT_OPTIONS,kycDocumentLabel,type KycApplicantRole,type KycReviewRecord as RecordRow,type KycDocumentType,type KycQueueStatus as Tab,type KycQueueSummary} from "../../src/services/kycService";
import {applicant,applicantRole,applicantRoleLabel,counts,issue,member,stamp,tabs} from "../../components/kycDeskState";
import {ApplicantDetail,Chip,type Submit} from "../../components/KycApplicant";
import "./KycDesk.css";

export default function VerifierKycQueuePage(){
 const {user,authState}=useAuthStore();
 const allowed=authState==="AUTHENTICATED"&&user?.id&&(user.role==="verifier"||user.role==="admin");
 return <div><AppHeader showBack={false}/><main className="kd">
 {allowed?<Desk key={user.id} id={user.id} admin={user.role==="admin"}/>:<div className="wrap"><h1>No access</h1>
 <p>Sign in with an authorized verifier or administrator account.</p><Link to="/login">Sign in</Link></div>}
 </main><WebFooter/></div>;
}
const names=Object.keys(tabs) as Tab[];
const icons=["pending-actions","assignment-ind","verified","fact-check"] as const;
const roleTabs:{id:KycApplicantRole;label:string}[]=[
 {id:"all",label:"All KYC"},
 {id:"user",label:"Client KYC"},
 {id:"agent",label:"Agent KYC"},
];
function Desk({id,admin}:{id:string;admin:boolean}){
 const [tab,switchTab]=useState<Tab>("pending");
 const [roleFilter,setRoleFilter]=useState<KycApplicantRole>("all");
 const [query,input]=useState("");
 const [search,find]=useState("");
 const [order,sort]=useState<"newest"|"oldest">("newest");
 const [type,filter]=useState<KycDocumentType>();
 const [filters,toggle]=useState(false);
 const [summary,stats]=useState<KycQueueSummary>();
 const [rows,list]=useState<RecordRow[]>([]);
 const [cursor,next]=useState<string>();
 const [selection,select]=useState("");
 const [batch,loaded]=useState(0);
 const [record,show]=useState<RecordRow>();
 const [loading,load]=useState(true);
 const [more,paging]=useState(false);
 const [busy,wait]=useState(false);
 const [error,fail]=useState("");
 const [detailError,problem]=useState("");
 const [toast,notify]=useState("");
 const [revision,refresh]=useState(0);
 const target=useRef("");
 const version=useRef(0);
 const queue=useRef<HTMLDivElement>(null);
 const panel=useRef<HTMLElement>(null);
 const strip=useRef<HTMLDivElement>(null);
 useEffect(()=>{
   const row=strip.current;
   const active=row?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
   if(!row||!active||row.scrollWidth<=row.clientWidth)return;
   row.scrollTo({
     left:active.offsetLeft-(row.clientWidth-active.offsetWidth)/2,
     behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"
   });
 },[tab,!!summary]);
 const totals=summary&&counts(summary);
 const roleParam=roleFilter==="all"?undefined:roleFilter;
 const request={status:tab,role:roleParam,search,order,documentType:type,limit:20};
 useEffect(()=>{
   const timer=setTimeout(()=>find(query.trim()),300);
   return ()=>clearTimeout(timer);
 },[query]);
 useEffect(()=>{
   if(!toast)return;
   const timer=setTimeout(()=>notify(""),4800);
   return ()=>clearTimeout(timer);
 },[toast]);
 useEffect(()=>{
   const seq=++version.current;
   load(true);fail("");list([]);next(undefined);select("");show(undefined);problem("");paging(false);
   Promise.all([api.getQueueSummary(roleParam),api.listQueue({status:tab,role:roleParam,search,order,documentType:type,limit:20})])
     .then(([s,page])=>{
       if(seq!==version.current)return;
       queue.current?.scrollTo(0,0);loaded(seq);stats(s);list(page.items);next(page.nextCursor);
       select(target.current||page.items[0]?._id||"");
       target.current="";
     }).catch(e=>{if(seq===version.current)fail(issue(e))})
     .finally(()=>{if(seq===version.current)load(false)});
   return ()=>{version.current++};
 },[tab,roleFilter,search,order,type,revision]);
 useEffect(()=>{
   if(!selection||batch!==version.current)return;
   let live=true;
   show(undefined);problem("");
   api.getRecord(selection).then(r=>{
     if(!live)return;
     if(member(r,id,tab)){
       show(r);
       list(items=>items.some(x=>x._id===r._id)?items:[r,...items]);
     }
     else {notify("The record moved. Queue refreshed.");refresh(n=>n+1)}
   }).catch(e=>{if(live)problem(issue(e))});
   return ()=>{live=false};
 },[selection,id,tab,batch]);
 async function append(){
   const seq=version.current;
   paging(true);
   try{
     const page=await api.listQueue({...request,cursor});
     if(seq!==version.current)return;
     list(prev=>[...prev,...page.items.filter(x=>!prev.some(r=>r._id===x._id))]);next(page.nextCursor);
   }catch(e){if(seq===version.current)notify(issue(e))}
   finally{if(seq===version.current)paging(false)}
 }
 const submit:Submit=async(action,request)=>{
   if(busy)return;
   wait(true);notify("");
   try{
     const updated=await request();
     const destination:Tab=action==="claim"?"assigned":action==="release"?"pending":action==="approve"?"approved":action==="reject"?"rejected":"correction_required";
     target.current=updated._id;show(undefined);select("");list([]);input("");find("");filter(undefined);sort("newest");
     switchTab(destination);refresh(n=>n+1);
     notify(({claim:"Claim successful",release:"Claim released",approve:"KYC approved",correction:"Correction requested",reject:"Submission declined"})[action]);
   }catch(e){
     const code=(e as {response?:{status?:number}})?.response?.status;
     notify(action==="claim"&&code===409?"Already claimed by another verifier":issue(e));
     if([401,403,404,409].includes(code||0)){show(undefined);refresh(n=>n+1)}
     else problem(issue(e));
   }finally{wait(false)}
 };
 const retry=()=>refresh(n=>n+1);
 const choose=(row:RecordRow)=>{
   if(row._id!==selection){show(undefined);select(row._id)}
   if(window.matchMedia("(max-width:959px)").matches)panel.current?.focus();
 };
 return <div className="wrap">
 <section className="hero"><div className="ht">
 <Link className="pill" to={admin?"/admin/dashboard":"/verifier/dashboard"}>← {admin?"Admin":"Verifier"} dashboard</Link>
 <span className="sp"/><button className="btn" disabled={busy||loading} onClick={retry}>↻ Refresh</button></div>
 <div className="eyebrow">Identity review</div><h1>KYC Verification Desk</h1>
 <p>Claim a submission, compare the details with the uploaded ID and record your decision.</p></section>
 <div className="stats">{names.slice(0,4).map((key,i)=>
 <button key={key} className={"stat s"+(i+1)+(key===tab?" on":"")} aria-pressed={tab===key} disabled={busy} onClick={()=>switchTab(key)}>
 <span className="ic"><MaterialIcons name={icons[i]} size={23} color="currentColor"/></span>
 <span><b className={!totals&&loading?"sk":""}>{totals?.[key]??"—"}</b>{["Pending Queue","Assigned to Me","Approved KYC","Needs Update"][i]}</span></button>)}</div>
 <section className="bar" inert={busy}>
 <div className="srow"><input className="search" aria-label="Search applicants" type="search" autoComplete="off" maxLength={100} value={query} onChange={e=>input(e.target.value)} placeholder="Search applicants" aria-description="Search by name, district, mobile or last four digits" title="Search by name, district, mobile or last four digits"/>
 <button className="btn" aria-expanded={filters} onClick={()=>toggle(!filters)}>Filter{type||order==="oldest"?" •":""}</button></div>
 {filters&&<div className="fil on"><label>Sort <select value={order} onChange={e=>sort(e.target.value==="oldest"?"oldest":"newest")}><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label>
 <label>ID type <select value={type||""} onChange={e=>filter(e.target.value as KycDocumentType||undefined)}><option value="">All types</option>
 {KYC_DOCUMENT_OPTIONS.map(o=><option value={o.id} key={o.id}>{o.label}</option>)}</select></label></div>}
 <div className="role-row" role="group" aria-label="Applicant type">
 {roleTabs.map(rt=>{
   const active=roleFilter===rt.id;
   const totalCount=summary?.byRole?.[rt.id];
   const pendingCount=summary?.pendingByRole?.[rt.id]??0;
   return <button key={rt.id} type="button" className={"role-pill"+(active?" on":"")} aria-pressed={active} onClick={()=>setRoleFilter(rt.id)}>
   <span>{rt.label}</span>
   {typeof totalCount==="number"&&<i className="cnt">{totalCount}</i>}
   {pendingCount>0&&<em className="pend" title={`${pendingCount} pending`}>{pendingCount} pending</em>}
   </button>;
 })}
 </div>
 <div className="tabs" ref={strip} role="group" aria-label="Application status">{names.map(key=><button key={key} className={"tab"+(key===tab?" on":"")} aria-pressed={key===tab} onClick={()=>switchTab(key)}>{tabs[key]}<i>{totals?.[key]??"—"}</i></button>)}</div>
 </section>
 {error?<div className="card" role="alert">{error} <button className="btn" onClick={retry}>Retry</button></div>:
 <div className="split">
 <div ref={queue} className="q site-scrollbar" inert={busy}>{loading?<div className="sk skeleton"/>:!rows.length?<div className="card">No {roleFilter==="agent"?"Agent":roleFilter==="user"?"Client":""} KYC records match. Try another tab or clear the search.</div>:
 rows.map((r)=>{
 const name=applicant(r,id),role=applicantRole(r),roleText=applicantRoleLabel(r),locked=r.kycStatus==="pending"&&!member(r,id,"assigned"),d=locked?undefined:r.kycDetails;
 return <button key={r._id} className={"it"+(selection===r._id?" on":"")} aria-pressed={selection===r._id} onClick={()=>choose(r)}>
 <span className="t"><span className={"av "+role}>{name.slice(0,1).toUpperCase()}</span>
 <span className="n"><b>{name}</b><small>{d?kycDocumentLabel(d.documentType)+" · ••••"+(d.documentLast4||"").slice(-4):"Claim to inspect ID & contact"}</small></span>
 <span className="it-badges"><span className={"role-badge "+role}>{roleText}</span><Chip status={r.kycStatus}/></span></span>
 <span className="f">{d?.district&&<span>{d.district}</span>}<span>{r.kycDocumentsCount} {r.kycDocumentsCount===1?"file":"files"}</span><span>{stamp(r.kycSubmittedAt)}</span></span></button>
 })}
 {cursor&&<button className="btn" disabled={more} onClick={append}>{more?"Loading…":"Load more"}</button>}</div>
 <section className="card" ref={panel} tabIndex={-1} aria-live="polite" aria-label="Applicant details">
 {detailError?<p role="alert">{detailError} <button className="btn" onClick={retry}>Retry</button></p>:
 loading||selection&&!record?<div className="sk skeleton"/>:record?
 <ApplicantDetail key={record._id+":"+record.kycRevision} r={record} id={id} submit={submit} busy={busy} notify={notify}/>:<div className="empty">Select a submission to review.</div>}
 </section></div>}
 <div role="status" aria-live="polite" className={"toast"+(toast?" show":"")}>{toast}</div>
 </div>
}
