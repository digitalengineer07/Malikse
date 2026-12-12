import {describe,it,expect} from "vitest";
import type {KycReviewRecord} from "../src/services/kycService";
import {member,counts,canApprove,progress,applicant} from "./kycDeskState";

const r={kycStatus:"pending",name:"Private",kycAssignedVerifierId:"me",canInspectFullRecord:true} as KycReviewRecord;
const checks={detailsMatch:true,addressConsistent:true,photoVisible:true,documentLegible:true};
describe("KYC desk",()=>{
 it("separates unclaimed, assigned and closed",()=>{
   expect(member(r,"me","assigned")).toBe(true);
   expect(member(r,"other","assigned")).toBe(false);
   expect(member({...r,kycAssignedVerifierId:null},"me","pending")).toBe(true);
   expect(member({...r,kycStatus:"approved"},"me","approved")).toBe(true);
   expect(applicant(r,"other")).toBe("Protected applicant");
 });
 it("uses backend totals, including other admins' assignments",()=>{
   const s={unassignedPending:4,assignedToMe:2,approved:5,correctionRequired:1,rejected:3};
   expect(counts(s)).toEqual({pending:4,assigned:2,approved:5,correction_required:1,rejected:3,all:15});
   expect(counts({...s,total:20}).all).toBe(20);
 });
 it("advances only with evidence",()=>{
   expect(progress({...r,kycAssignedVerifierId:null},0)).toBe(1);
   expect(progress(r,3)).toBe(2);
   expect(progress(r,4)).toBe(3);
   expect(progress({...r,kycStatus:"rejected"},0)).toBe(4);
 });
 it("requires ownership, comparison and quality checks",()=>{
   expect(canApprove(r,"me",4,checks)).toBe(true);
   expect(canApprove(r,"other",4,checks)).toBe(false);
   expect(canApprove(r,"me",3,checks)).toBe(false);
   expect(canApprove(r,"me",4,{...checks,photoVisible:false})).toBe(false);
   expect(canApprove({...r,kycStatus:"approved"},"me",4,checks)).toBe(false);
 });
});