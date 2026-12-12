// Run from website with playwright-core on NODE_PATH and CHROME_PATH set.
const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
(async()=>{
const v=await (await import("vite")).createServer({server:{host:"127.0.0.1",port:5195,open:false}});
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
 const {siteVisitService:service}=await import("/src/services/siteVisitService.ts");
 let visit={_id:"visit1",status:"confirmed",propertyId:{_id:"p",title:"Property".repeat(32)},
   buyerId:{_id:"b",name:"Buyer"},staffId:{_id:"0",name:"Advisor 0"},scheduledDate:"2035-01-02",
   slotStart:"12:00",slotEnd:"14:00",slotLabel:"12 PM - 2 PM IST",history:[],visitorsCount:2,checkInCode:"NEVER_RENDER"};
 const advisors=Array.from({length:104},(_,i)=>({_id:String(i),name:"Advisor "+i,advisorCode:"ADV-"+i,available:i!==91,assignedDistricts:["Patna"],matchesDistrict:true,busyVisitCountOnDate:i}));
 window.calls=[];
 function update(action,fields){
   visit={...visit,...fields,updatedAt:new Date().toISOString(),history:[...visit.history,{action,at:new Date().toISOString()}]};
   return visit;
 }
 Object.assign(service,{
   getVisit:async()=>visit,
   getAvailableAdvisors:async()=>({...visit,advisors,currentAdvisorId:visit.staffId._id}),
   getAvailability:async(id,day)=>({slots:[{available:true,slotStart:"14:00",label:"2 PM"}]}),
   assignAdvisor:async(id,a,opts)=>{
     window.calls.push([a,opts]);
     if(a==="2")throw {response:{status:409,data:{message:"Assignment changed"}}};
     return update("advisor_reassigned",{staffId:advisors[Number(a)]});
   },
   rescheduleVisit:async(id,payload)=>{window.calls.push(payload);return update("rescheduled",{...payload,status:"rescheduled"})},
   cancelVisit:async(id,payload)=>{window.calls.push(payload);return update("cancelled",{status:"cancelled"})}
 });
});
await p.evaluate(()=>{history.pushState({},"","/visits/visit1");dispatchEvent(new PopStateEvent("popstate"))});
const click=name=>p.getByRole("button",{name,exact:true}).first().click();
await click("Change advisor");
await click("Next");
await click("Prev");
await p.fill(".mv input[type=search]","ADV-91");
await p.locator(".adv:disabled").filter({hasText:"Occupied"}).waitFor();
for(const width of [1440,920,768,390,320]){
 await p.setViewportSize({width,height:900});
 await p.emulateMedia({colorScheme:width<500?"dark":"light"});
 assert(await p.locator(".mv").evaluate(e=>e.scrollWidth<=e.clientWidth+1),"overflow "+width);
}
assert(!(await p.innerText(".mv")).includes("NEVER_RENDER"));
const select=async n=>{
 await p.fill(".mv input[type=search]","ADV-"+n);
 await p.locator(".adv").filter({hasText:"ADV-"+n}).first().click();
 await click("Confirm assignment");
};
await select(2);
await p.getByText(/This visit was changed/).first().waitFor();
assert.equal(await p.locator("dialog[open]").count(),0);
await select(99);
await p.locator(".cur").filter({hasText:"Advisor 99"}).waitFor();
await click("Reschedule visit");
assert(await p.evaluate(()=>document.activeElement.closest("dialog")!==null));
await p.keyboard.press("Shift+Tab");
await p.keyboard.press("Tab");
assert(await p.evaluate(()=>document.activeElement.closest("dialog")!==null));
await p.keyboard.press("Escape");
await click("Reschedule visit");
await p.fill("dialog input","2035-01-03");
await p.selectOption("dialog select","14:00");
await click("Submit");
await p.locator("textarea[aria-invalid=true]").waitFor();
await p.fill("textarea","New date");
await click("Submit");
await p.locator(".guide").filter({hasText:"Awaiting slot confirmation"}).waitFor();
await click("Cancel visit");
await click("Confirm cancellation");
await p.locator("textarea[aria-invalid=true]").waitFor();
await p.fill("textarea","Cancelled by buyer");
await click("Confirm cancellation");
await p.getByText("No actions available").waitFor();
assert.deepEqual(await p.evaluate(()=>window.calls.slice(1)),[
 ["99",{reassign:true,expectedAdvisorId:"0"}],
 {scheduledDate:"2035-01-03",slotStart:"14:00",reason:"New date"},
 {reason:"Cancelled by buyer",noShow:false}
]);
console.log("Manage Visit component flows passed");
}finally{await b?.close();await v.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
