import React,{useEffect,useState} from "react";
import {MaterialIcons} from "@/web/icons";
import {kycService as api,kycDocumentLabel,toDdMmYyyy,type KycReviewRecord as Row,type KycChecklist,type KycStatus,type KycDecision} from "../src/services/kycService";
import {applicant,applicantRole,applicantRoleLabel,stamp,member,progress,canApprove,statuses} from "./kycDeskState";
export type Submit=(action:KycDecision|"claim"|"release",request:()=>Promise<Row>)=>Promise<void>;
type Props={r:Row;id:string;busy:boolean;submit:Submit;notify:(s:string)=>void};
export function Chip({status}:{status:KycStatus}){
 return <span className={"chip "+(status==="approved"?"ok":status==="rejected"?"bad":status==="correction_required"?"info":"")}>{statuses[status]}</span>
}

function Scan({file,mime}:{file:string;mime?:string}){
 const [attempt,retry]=useState(0);
 const [src,set]=useState("");
 const [error,fail]=useState(false);
 const [pdf,isPdf]=useState(false);
 useEffect(()=>{
   const controller=new AbortController();
   let live=true,url="";
   fail(false);set("");
   const timer=setTimeout(()=>controller.abort(),30000);
   async function read(){
     const ticket=await api.getDocumentDownloadUrl(file);
     if(!live)return;
     const response=await fetch(ticket,{signal:controller.signal,cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer",redirect:"error"});
     if(!response.ok)throw Error();
     const data=await response.arrayBuffer();
     if(!live)return;
     const bytes=new Uint8Array(data,0,Math.min(data.byteLength,12));
     const prefix=String.fromCharCode(...bytes);
     const type=prefix.startsWith("%PDF-")?"application/pdf":prefix.startsWith("RIFF")&&prefix.endsWith("WEBP")?"image/webp":
       bytes[0]===255&&bytes[1]===216?"image/jpeg":bytes[0]===137&&prefix.slice(1,4)==="PNG"?"image/png":"";
     if(!type||(mime&&mime!==type&&mime!=="image/jpg"))throw Error();
     url=URL.createObjectURL(new Blob([data],{type}));
     isPdf(type==="application/pdf");set(url);
   }
   read().catch(()=>{if(live)fail(true)}).finally(()=>clearTimeout(timer));
   return ()=>{live=false;clearTimeout(timer);controller.abort();if(url)URL.revokeObjectURL(url)};
 },[file,mime,attempt]);
 return <div className="scan">{error?<p role="alert">Preview unavailable. <button className="btn" onClick={()=>retry(n=>n+1)}>Retry</button></p>:
 !src?<div className="sk skeleton" role="status">Loading protected document…</div>:<>
 {pdf?<iframe src={src} title="Submitted ID document" referrerPolicy="no-referrer"/>:
 <img src={src} alt="Submitted ID document" onError={()=>fail(true)}/>}
 <a href={src} target="_blank" rel="noopener noreferrer">Open full preview ↗</a></>}</div>
}
const fields=["Full name","Father / spouse","Date of birth","Address"];
const checks={documentLegible:"Document is legible",photoVisible:"Photo is visible"};
const events:Record<string,string>={submitted:"Submitted",claimed:"Claimed",released:"Claim released",approved:"Approved",correction_required:"Correction requested",rejected:"Declined"};
export function ApplicantDetail({r,id,busy,submit,notify}:Props){
 const [matches,match]=useState<boolean[]>([false,false,false,false]);
 const [quality,check]=useState({documentLegible:false,photoVisible:false});
 const [index,choose]=useState(0);
 const [decision,decide]=useState<KycDecision>();
 const [notes,write]=useState("");
 const [signature,sign]=useState("");
 const [invalid,validate]=useState(false);
 const pending=r.kycStatus==="pending";
 const mine=member(r,id,"assigned")&&r.canInspectFullRecord;
 const locked=pending&&!mine;
 const d=locked?undefined:r.kycDetails;
 const [expanded,setExpanded]=useState(false);
 const history=[...(r.kycHistory||[])].reverse().sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
 const hiddenCount=history.length-3;
 const files=mine?r.kycDocuments||[]:[];
 const address=[d?.address,d?.district,d?.pincode].filter(Boolean).join(", ");
 const values=[d?.fullName,d?.fatherOrSpouseName,toDdMmYyyy(d?.dateOfBirth),address];
 const count=matches.filter(Boolean).length;
 const checklist:KycChecklist={...quality,detailsMatch:matches.slice(0,3).every(Boolean),addressConsistent:matches[3]};
 const approve=files.length>0&&canApprove(r,id,count,checklist);
 const step=progress(r,count);
 const reasonError=invalid&&notes.trim().length<10;
 const nameError=invalid&&signature.trim().length<2;
 function send(){
   if(!decision||busy||(decision==="approve"&&!approve))return;
   validate(true);
   if(notes.trim().length<10||signature.trim().length<2){
     notify("Enter at least 10 characters of notes and sign with your full name.");return;
   }
   void submit(decision,()=>api.submitDecision(r._id,{decision,notes:notes.trim(),signature:signature.trim(),checklist}));
 }
 return <div aria-busy={busy}>
 <div className="dh"><div className="sp"><h2>{applicant(r,id)}</h2><div className="sub">Submitted {stamp(r.kycSubmittedAt)}</div>
 <small className="sec">{location.protocol==="https:"?"Encrypted TLS · ":""}Workflow history recorded</small></div><div className="dh-badges"><span className={"role-badge "+applicantRole(r)}>{applicantRoleLabel(r)}</span><Chip status={r.kycStatus}/></div></div>
 <div className="trail">{["Submitted","Claimed","Reviewed","Decision"].map((label,i)=>
 <div className={"tr"+(i<step?" d":"")} key={label} aria-current={step===i+1?"step":undefined}><i>{i<step?"✓":i+1}</i>{label}</div>)}</div>
 {locked?<><div className="claim"><div><b>{r.kycAssignedVerifierId?"Claimed by another reviewer":"Unassigned pending request"}</b></div>
 {!r.kycAssignedVerifierId&&<button className="btn" disabled={busy} onClick={()=>submit("claim",()=>api.claimRecord(r._id))}>Claim for review</button>}</div>
 <div className="locked"><div aria-hidden="true" className="blur">{"•••••••• •••••• ••••••••• ".repeat(26)}</div>
 <div className="lk"><MaterialIcons name="lock-outline" size={32} color="currentColor"/>Applicant details, contact numbers and ID scans stay protected until you claim this record.</div></div></>:
 <div className="grid2">{[["ID reference",kycDocumentLabel(d?.documentType)+" · ••••"+(d?.documentLast4||"").slice(-4)],["District",d?.district],
 ...(mine?[["Date of birth",values[2]],["Father / spouse",values[1]],["Mobile",r.mobile],["Address",address],["Declaration",d?.declarationAccepted?"Accepted":"Not recorded"]]:[])].map(([key,value])=>
 <div className="tile" key={key}><small>{key}</small><b>{value||"Not provided"}</b></div>)}</div>}
 {mine&&<fieldset disabled={busy}>
 <h3 className="s">Compare with ID document</h3>
 {files.length?<><div className="tabs">{files.map((f,i)=><button key={f} aria-pressed={index===i} className={"tab"+(index===i?" on":"")} onClick={()=>choose(i)}>File {i+1}</button>)}</div>
 <Scan key={files[index]} file={files[index]} mime={r.kycDocumentMeta?.find(m=>m.fileId===files[index])?.mimeType}/></>:<p>No files available. Approval is disabled.</p>}
 <table className="cmp"><thead><tr><th>Declared details</th><th>Confirmed against document</th></tr></thead><tbody>
 {fields.map((field,i)=><tr key={field}><td><small>{field}</small><b>{values[i]||"Not provided"}</b></td>
 <td><input type="checkbox" aria-label={field+" confirmed against document"} checked={matches[i]} disabled={!values[i]||!files.length}
 onChange={()=>match(prev=>prev.map((v,j)=>i===j?!v:v))}/></td></tr>)}</tbody></table>
 {(["documentLegible","photoVisible"] as const).map(k=><label className="quality" key={k}><input type="checkbox" checked={quality[k]} onChange={()=>check({...quality,[k]:!quality[k]})}/>{checks[k]}</label>)}
 <div className="dec"><div className="rs"><b>{count} of 4 fields matched</b><div className="prog"><i style={{width:count*25+"%"}}/></div>
 {!approve&&<small>Confirm all four fields, legibility and photo visibility to approve.</small>}</div>
 {(["approve","correction","reject"] as const).map(action=><button className={"btn "+(action==="approve"?"ok":action==="reject"?"danger":"")} key={action}
 disabled={action==="approve"&&!approve} aria-pressed={decision===action} onClick={()=>{if(decision!==action)write("");decide(action);validate(false)}}>
 {action==="approve"?"Approve KYC":action==="correction"?"Request correction":"Decline"}</button>)}
 <button className="btn ghost" onClick={()=>submit("release",()=>api.releaseRecord(r._id))}>Release claim</button>
 {decision&&<div className="rs">
 <label>{decision==="approve"?"Review notes":"Reason"} (10–2,000 characters)<textarea required maxLength={2000} aria-invalid={reasonError} value={notes} onChange={e=>write(e.target.value)}/></label>
 {reasonError&&<div role="alert">Enter at least 10 characters.</div>}
 <label>Reviewer signature (full name)<input required maxLength={200} aria-invalid={nameError} value={signature} onChange={e=>sign(e.target.value)}/></label>
 {nameError&&<div role="alert">Enter your full name.</div>}
 <button className="btn" disabled={decision==="approve"&&!approve} onClick={send}>Confirm {decision==="approve"?"approval":decision==="reject"?"decline":"correction"}</button></div>}
 </div></fieldset>}
 <div className="audit-head">
   <h3>Audit trail</h3>
   {hiddenCount>0&&<button type="button" className="btn sm" aria-expanded={expanded}
     aria-controls="kyc-events" onClick={()=>setExpanded(!expanded)}>
     {expanded?"Show less":"Show "+hiddenCount+" older "+(hiddenCount===1?"event":"events")}
   </button>}
 </div>
 {!history.length?<small>No recorded events available.</small>:
 <ol id="kyc-events" className="audit">
   {(expanded?history:history.slice(0,3)).map((h,i)=>
     <li key={i} data-action={h.action}>
       <div className="audit-row">
         <b>{events[h.action]||h.action.replaceAll("_"," ")}</b>
         <time dateTime={h.at}>{stamp(h.at)}</time>
       </div>
       <small>{(!locked&&h.actorName)||h.actorRole||"Account unavailable"}</small>
       {!locked&&h.notes&&<div>{h.notes}</div>}
     </li>)}
 </ol>}
 </div>
}
