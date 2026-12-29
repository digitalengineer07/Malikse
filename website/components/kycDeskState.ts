import type {KycQueueStatus,KycQueueSummary,KycReviewRecord,KycChecklist} from "../src/services/kycService";

export const tabs:Record<KycQueueStatus,string>={
 pending:"Pending Queue",assigned:"Assigned to Me",approved:"Approved",
 correction_required:"Corrections",rejected:"Declined",all:"All Records"
};
export const statuses={not_submitted:"Not submitted",pending:"Pending",approved:"Approved",correction_required:"Correction required",rejected:"Declined"};
export function counts(s:KycQueueSummary){
 const {unassignedPending:pending,assignedToMe:assigned,approved,correctionRequired:correction_required,rejected}=s;
 return {pending,assigned,approved,correction_required,rejected,all:s.total??pending+assigned+approved+correction_required+rejected};
}
export function member(r:KycReviewRecord,id:string,tab:KycQueueStatus){
 if(r.kycStatus==="not_submitted")return false;
 if(tab==="all")return true;
 if(r.kycStatus!=="pending")return r.kycStatus===tab;
 return tab==="pending"?!r.kycAssignedVerifierId:tab==="assigned"&&r.kycAssignedVerifierId===id;
}
export function progress(r:KycReviewRecord,matched:number){
 return r.kycStatus==="not_submitted"?0:r.kycStatus!=="pending"?4:!r.kycAssignedVerifierId?1:matched===4?3:2;
}
export function canApprove(r:KycReviewRecord,id:string,matched:number,c:KycChecklist){
 return !!r.canInspectFullRecord&&member(r,id,"assigned")&&matched===4&&
   c.detailsMatch&&c.documentLegible&&c.photoVisible&&c.addressConsistent;
}
export const stamp=(time?:string)=>time&&Number.isFinite(Date.parse(time))?
 new Date(time).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"})+" IST":"Date unavailable";
export function issue(e:unknown){
 const code=(e as {response?:{status?:number}})?.response?.status;
 return ({401:"Session expired. Sign in again.",403:"Access denied. Check your role or claim.",404:"This submission is no longer available.",409:"The record has changed. Check its current status.",429:"Too many requests. Please wait before retrying.",400:"Check your submission and try again."} as Record<number,string>)[code||0]||"Unable to reach the service. Please retry.";
}
export function applicant(r:KycReviewRecord,_id?:string){
 return r.kycDetails?.fullName?.trim()||r.name?.trim()||"Applicant";
}
export function applicantRole(r:KycReviewRecord):"agent"|"user"{
 if(r.role==="agent")return "agent";
 if(r.role==="user")return "user";
 const submitted=r.kycHistory?.find(ev=>ev.action==="submitted");
 return submitted?.actorRole==="agent"?"agent":"user";
}
export const applicantRoleLabel=(r:KycReviewRecord)=>applicantRole(r)==="agent"?"Agent":"Client";
