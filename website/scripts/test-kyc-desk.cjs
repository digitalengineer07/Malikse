// Run from website with playwright-core on NODE_PATH and CHROME_PATH set.
const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
(async()=>{
const v=await (await import("vite")).createServer({server:{host:"127.0.0.1",port:5198,open:false}});
await v.listen();
let b;
try{
b=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
const p=await b.newPage(), user={id:"123",name:"Test",role:"verifier",isVerifiedIdentity:true,termsAcceptedAt:"2025-01-01",mobile:"9000000000"};
const apiBaseUrl=JSON.parse(v.config.define["import.meta.env.VITE_API_BASE_URL"])
await p.addInitScript(session=>sessionStorage.setItem("malikse_session",JSON.stringify(session)),{user,apiBaseUrl,accessToken:"test-token",refreshToken:"test-refresh"})

await p.route("**/*",r=>{
 const url=new URL(r.request().url());
 if(url.origin===v.resolvedUrls.local[0].slice(0,-1))return r.continue();
 return r.fulfill({json:url.pathname.endsWith("/me")?user:[]});
});
p.setDefaultTimeout(8000);
await p.goto(v.resolvedUrls.local[0]+"visits");
await p.evaluate(async()=>{
 const {kycService:api}=await import("/src/services/kycService.ts");
 const rows=Array.from({length:104},(_,i)=>({_id:String(i+1),name:"",kycStatus:"pending",kycSubmittedAt:"2026-01-01",kycRevision:0,kycDocumentsCount:1}));
 window.decisions=[];
 window.conflict=true;
 const group=r=>r.kycStatus==="pending"&&r.kycAssignedVerifierId?"assigned":r.kycStatus;
 const record=id=>rows.find(r=>r._id===id);
 Object.assign(api,{
  getQueueSummary:async()=>({unassignedPending:rows.filter(r=>group(r)==="pending").length,assignedToMe:rows.filter(r=>group(r)==="assigned").length,approved:0,rejected:0,correctionRequired:0}),
  listQueue:async({status,cursor,limit})=>{
    const matches=rows.filter(r=>group(r)===status);
    const start=Number(cursor||0);
    return {items:structuredClone(matches.slice(start,start+limit)),nextCursor:matches.length>start+limit?String(start+limit):undefined};
  },
  getRecord:async id=>structuredClone(record(id)),
  claimRecord:async id=>{
    if(window.conflict){window.conflict=false;throw {response:{status:409}}}
    return Object.assign(record(id),{name:"Test applicant",kycAssignedVerifierId:"123",canInspectFullRecord:true,
      kycDetails:{fullName:"Test applicant",fatherOrSpouseName:"Parent",dateOfBirth:"2000-01-01",address:"Address",documentType:"pan",documentLast4:"123A"},kycDocuments:["file"]});
  },
  releaseRecord:async id=>Object.assign(record(id),{kycAssignedVerifierId:null,canInspectFullRecord:false,name:"",kycDetails:undefined,kycDocuments:undefined}),
  getDocumentDownloadUrl:async()=>URL.createObjectURL(new Blob([Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lP9ZVQAAAABJRU5ErkJggg=="),c=>c.charCodeAt(0))])),
  submitDecision:async(id,payload)=>{
    window.decisions.push(payload);
    return Object.assign(record(id),{kycStatus:({approve:"approved",correction:"correction_required",reject:"rejected"})[payload.decision],canInspectFullRecord:false,kycDocuments:undefined,
    kycHistory:[{action:"claimed",at:"2026-01-02"}]});
  }
 });
});
await p.evaluate(()=>{history.pushState({},"","/verifier/kyc");dispatchEvent(new PopStateEvent("popstate"))});
const click=name=>p.getByRole("button",{name,exact:true}).first().click();
await p.waitForSelector(".kd .bar .tabs .tab");
const initialViewport=p.viewportSize();
for(const width of [320,390,490]){
 await p.setViewportSize({width,height:850});
 assert.ok(await p.locator(".kd .bar .tabs").evaluate(row=>{
   row.scrollLeft=row.scrollWidth;
   return row.scrollLeft>0 && row.lastElementChild.offsetTop===row.firstElementChild.offsetTop &&
     document.body.scrollWidth<=innerWidth;
 }));
}
await p.setViewportSize(initialViewport);
await click("Load more");
await p.locator(".kd .it").nth(39).waitFor();
assert.equal(await p.locator(".kd .scan").count(),0);
await click("Claim for review");
await p.getByText("Already claimed by another verifier").waitFor();
await click("Claim for review");
await click("Release claim");
await p.locator(".locked").waitFor();
assert(!(await p.innerText(".kd")).includes("Test applicant"));
for(const [action,confirm] of [["Approve KYC","approval"],["Request correction","correction"],["Decline","decline"]]){
 await click("Claim for review");
 await p.locator(".scan img").waitFor();
 assert(await p.getByRole("button",{name:"Approve KYC"}).isDisabled());
 for(const width of [1440,960,390,320]){
   await p.setViewportSize({width,height:900});
   assert(await p.locator(".kd").evaluate(e=>e.scrollWidth<=e.clientWidth+1),"overflow "+width);
 }
 if(confirm==="approval")for(const c of await p.locator(".kd fieldset input[type=checkbox]").all())await c.check();
 await click(action);
 await click("Confirm "+confirm);
 await p.locator("textarea[aria-invalid=true]").waitFor();
 await p.fill(".kd textarea","Test notes for decision");
 await p.fill(".rs input","Test reviewer");
 await click("Confirm "+confirm);
 await p.locator(".audit").waitFor();
 await p.locator(".kd .stat").first().click();
}
assert.deepEqual(await p.evaluate(()=>window.decisions.map(d=>d.decision)),["approve","correction","reject"]);
console.log("KYC browser flows passed");
}finally{await b?.close();await v.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
