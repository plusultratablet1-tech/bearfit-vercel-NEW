"use client"
import {useCallback,useEffect,useState,type ChangeEvent} from "react"
import Link from "next/link"
import {ClipboardCheck,ArrowRight,RefreshCw,ChevronDown,Image as ImageIcon} from "lucide-react"
import {createClient} from "@/lib/supabase/client"

const db=createClient()
type Status="passed"|"failed"|"not_tested"|"not_applicable"
type Task={task_id:string;group_name:string;label:string;target_path:string;sort_order:number}
type Result={task_id:string;status:Status;feedback:string;has_screenshot:boolean;updated_at:string}
type Evidence={gps_in:number;gps_out:number;arrivals:number;completed:number}
type Base={enabled:boolean;started_at:string;tasks:Task[]}
type CoachData=Base&{results:Result[];evidence:Evidence}
type Coach={coach_id:string;name:string;branch:string;active:boolean;results:Result[];evidence:Evidence}
type AdminData=Base&{coaches:Coach[]}
const labels:Record<Status,string>={passed:"Passed",failed:"Failed",not_tested:"Not tested",not_applicable:"Not applicable"}
const statuses:Status[]=["not_tested","passed","failed","not_applicable"]
const panel="rounded-[24px] border border-white/10 bg-[#141414] p-4 md:p-5"
const btn="rounded-xl bg-orange-500 px-4 py-3 text-sm font-bold text-white disabled:opacity-40"
const outline="rounded-xl border border-white/15 px-3 py-2 text-xs font-bold disabled:opacity-40"
const date=(v:string)=>new Intl.DateTimeFormat("en-PH",{timeZone:"Asia/Manila",dateStyle:"medium",timeStyle:"short"}).format(new Date(v))
function tally(tasks:Task[],results:Result[]){
 const valid=results.filter(r=>tasks.some(t=>t.task_id===r.task_id))
 const passed=valid.filter(r=>r.status==="passed").length,failed=valid.filter(r=>r.status==="failed").length,na=valid.filter(r=>r.status==="not_applicable").length
 return {passed,failed,na,reviewed:passed+failed+na,total:tasks.length}
}
function Progress({tasks,results}:{tasks:Task[];results:Result[]}){
 const p=tally(tasks,results)
 return <div className="mt-3"><div className="flex flex-wrap justify-between gap-2 text-xs"><span className="font-semibold">{p.reviewed}/{p.total} reviewed</span><span className="text-emerald-300">{p.passed} passed</span></div><div className="mt-2 flex h-2 overflow-hidden rounded-full bg-white/10">{p.total>0&&<><div className="bg-emerald-500" style={{width:100*p.passed/p.total+"%"}}/><div className="bg-red-500" style={{width:100*p.failed/p.total+"%"}}/><div className="bg-slate-500" style={{width:100*p.na/p.total+"%"}}/></>}</div><p className="mt-2 text-xs text-white/55">{p.failed} failed · {p.na} N/A · {p.total-p.reviewed} not tested</p></div>
}
function EvidencePanel({evidence,startedAt}:{evidence:Evidence;startedAt:string}){
 return <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3"><p className="text-xs font-bold text-emerald-300">System-recorded activity</p><p className="mt-1 text-xs text-white/55">Since {date(startedAt)}. These counts are actual records, not automatic test passes or proof of a correct deduction.</p><div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">{([["GPS clock-ins",evidence.gps_in],["GPS clock-outs",evidence.gps_out],["Client arrivals",evidence.arrivals],["Completed bookings with logs",evidence.completed]] as const).map(([name,count])=><div key={name} className="rounded-lg bg-white/5 p-2"><p className="font-black">{count}</p><p className="text-xs text-white/55">{name}</p></div>)}</div></div>
}
async function screenshotJpeg(file:File){
 if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>12*1024*1024)throw Error("Choose a PNG, JPEG or WebP screenshot under 12 MB.")
 const url=URL.createObjectURL(file)
 try{
  const img=new window.Image()
  await new Promise<void>((resolve,reject)=>{img.onload=()=>resolve();img.onerror=()=>reject(Error("Image could not be opened."));img.src=url})
  if(!img.naturalWidth||!img.naturalHeight)throw Error("Invalid image.")
  const canvas=document.createElement("canvas")
  const ctx=canvas.getContext("2d")
  if(!ctx)throw Error("Screenshot processing unavailable.")
  for(const size of [1400,1100,800,600]){
   const ratio=Math.min(1,size/Math.max(img.naturalWidth,img.naturalHeight))
   canvas.width=Math.max(1,Math.round(img.naturalWidth*ratio));canvas.height=Math.max(1,Math.round(img.naturalHeight*ratio))
   ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height)
   const base64=canvas.toDataURL("image/jpeg",0.75).split(",")[1]
   if(base64&&base64.length<=333332)return base64
  }
  throw Error("Screenshot too large after compression.")
 }finally{URL.revokeObjectURL(url)}
}
function ScreenshotView({taskId,coachId}:{taskId:string;coachId?:string}){
 const [src,setSrc]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("")
 async function show(){
  if(src){setSrc("");return}
  setBusy(true);setError("")
  try{const r=await db.rpc("beta_screenshot",{p_task_id:taskId,p_coach_id:coachId??null});if(r.error||!r.data)throw Error(r.error?.message||"Screenshot unavailable");setSrc("data:image/jpeg;base64,"+r.data)}catch(e){setError(e instanceof Error?e.message:"Unable to load screenshot")}finally{setBusy(false)}
 }
 return <div className="mt-2"><button type="button" className={outline} disabled={busy} onClick={()=>void show()}>{busy?"Loading…":src?"Hide screenshot":"View screenshot"}</button>{error&&<p role="alert" className="mt-2 text-xs text-red-300">{error}</p>}{src&&<img src={src} alt="Coach-submitted beta test screenshot" className="mt-2 max-h-[500px] max-w-full rounded-lg object-contain"/>}</div>
}
const testGuides: Partial<Record<string, {steps:string[];expected:string}>> = {
  "login": {
    "steps": [
      "Open the Coach Portal. If already signed in, use your next normal login rather than interrupting active work.",
      "Enter your assigned username and password, then sign in.",
      "Check that the coach Home opens under your own account."
    ],
    "expected": "Your own coach dashboard opens without a login error."
  },
  "profile": {
    "steps": [
      "Open Home and check your displayed name, Coach ID and branch or allowed branches.",
      "Open Profile and compare the displayed account details with your actual assignment.",
      "Report any discrepancy without changing another person's information."
    ],
    "expected": "The name, ID and branch assignment are correct."
  },
  "nav": {
    "steps": [
      "Open Home, Schedule, Clients, Payments and Profile using the navigation.",
      "Check each page loads and displays information appropriate to your coach account.",
      "Return to Home and reopen the checklist."
    ],
    "expected": "All five tabs work and remain within your coach account."
  },
  "roster": {
    "steps": [
      "Open Clients and choose All Clients; clear any search text.",
      "Compare the displayed roster with your actual assigned clients.",
      "Use Show more if available; report missing or unexpected clients by member ID only."
    ],
    "expected": "All and only your assigned clients appear."
  },
  "search": {
    "steps": [
      "Open Clients and select All Clients.",
      "Enter a known assigned client's name in Search client name or ID.",
      "Clear the field and repeat using the client's member ID."
    ],
    "expected": "Both searches return the correct assigned client; clearing restores the roster."
  },
  "profiledetail": {
    "steps": [
      "Find one assigned client in Clients.",
      "Tap View Client and inspect Overview, History, Schedule and Notes.",
      "Check member identity, branch, package and assignment against your records."
    ],
    "expected": "The correct client profile opens with the appropriate coach-scoped information."
  },
  "balance": {
    "steps": [
      "Open Clients and tap View Client for an assigned member.",
      "Review Overview and Package Records, including Total / Used / Left for the relevant cycle.",
      "Compare with reliable records; do not adjust balances or treat incomplete history as a deduction."
    ],
    "expected": "The recorded package and remaining balance agree with verified records, or a discrepancy is reported."
  },
  "history": {
    "steps": [
      "Open an assigned client's View Client page.",
      "Select History and review training dates, labels and recorded remaining sessions when available.",
      "Compare with your records; distinguish session logs from owner-reported dates."
    ],
    "expected": "Recorded sessions are accurate; incomplete historical coverage is identified rather than guessed."
  },
  "notes": {
    "steps": [
      "Open View Client for a member you actually train and select Notes.",
      "Enter a genuine training note about exercises, progress or goals; avoid sensitive details.",
      "Tap Save note, then reopen Notes or refresh and verify the same entry."
    ],
    "expected": "The genuine note persists under the correct client without changing package balances."
  },
  "book": {
    "steps": [
      "Agree on an actual future training time with an assigned client.",
      "Open Schedule, find Book a client session and tap Book New Session.",
      "Select the client, training type, Philippine date/time and duration; leave repeat off unless genuinely agreed.",
      "Tap Book daily session (or the weekly option only for agreed recurring sessions)."
    ],
    "expected": "The valid booking is confirmed and visible to Member and Admin; no sessions are deducted."
  },
  "request": {
    "steps": [
      "Open Schedule and locate Session Requests.",
      "Select a genuine pending request from your client and verify the agreed time and availability.",
      "Tap Confirm Session and check the booking status."
    ],
    "expected": "The request becomes a confirmed session visible to the client; no duplicate booking or deduction occurs."
  },
  "reschedule": {
    "steps": [
      "Agree on the revised date/time with a client who has an actual pending request.",
      "In Schedule → Session Requests, expand Reschedule for that request.",
      "Enter the agreed revised time and tap Confirm revised schedule.",
      "Check the revised schedule and ask the client to verify their portal."
    ],
    "expected": "The request is confirmed at the agreed revised time. If no eligible request exists, leave Not tested."
  },
  "calendar": {
    "steps": [
      "Open Schedule and find Weekly Calendar.",
      "Navigate to the booking week and select its date to open the Daily view.",
      "Compare the client's name, training type, time and status with the agreed booking.",
      "Ask the client to verify the same booking in their own portal."
    ],
    "expected": "Both portals show the same correct booking and Philippine time."
  },
  "swipe": {
    "steps": [
      "Open Home on your phone when you have multiple actual sessions for the day.",
      "Locate today's scheduled client cards and try swiping horizontally; use any visible navigation controls.",
      "Verify each displayed client and time against Schedule."
    ],
    "expected": "All scheduled clients can be reviewed without missing or duplicated entries. Report if swipe/navigation is unavailable."
  },
  "clockin": {
    "steps": [
      "At your assigned gym when starting actual duty, enable location services and open Schedule.",
      "Tap the available clock-in control; select the correct branch if prompted.",
      "Tap Verify GPS & Clock In and grant location permission.",
      "Check the recorded time and on-duty status; if a prior shift is open, contact Admin."
    ],
    "expected": "A valid GPS-verified clock-in records the correct actual time and branch. Do not create a fake shift."
  },
  "arrival": {
    "steps": [
      "Use an actual confirmed session with a client who has arrived at the gym.",
      "Ask the client to open their own Member Portal and find I'm Here.",
      "Have the client tap I'm Here and grant GPS permission at the gym; never sign in for them.",
      "Ask them to confirm the success message."
    ],
    "expected": "The client's genuine arrival is recorded for the correct booking."
  },
  "verify": {
    "steps": [
      "After a real client check-in, open Schedule → Weekly Calendar.",
      "Select today's date and tap Refresh attendance in the Daily view.",
      "Locate that client's confirmed booking and inspect the arrival indicator and time."
    ],
    "expected": "The correct booking shows the client's recorded GPS arrival."
  },
  "complete": {
    "steps": [
      "Use a real confirmed booking with a verified client arrival.",
      "Conduct the actual training session; do not complete it early merely to test.",
      "Open Schedule, select the correct date and booking, then tap Complete Session when eligible.",
      "Follow any confirmation prompt and verify the completed status."
    ],
    "expected": "The actual session is marked completed and the package record is updated once."
  },
  "deduct": {
    "steps": [
      "Before an actual session is completed, record the client's relevant remaining balance in View Client.",
      "After genuine completion via Schedule, reopen the same client and package cycle.",
      "Compare the remaining balance and History with the earlier recorded value."
    ],
    "expected": "Exactly one eligible package session is deducted for the completed booking. Report a mismatch; never manually deduct to test."
  },
  "duplicate": {
    "steps": [
      "Open Schedule and select the date of a genuinely completed booking.",
      "Inspect the completed booking and refresh the page.",
      "Verify Complete Session is no longer available for that booking and compare the remaining balance again.",
      "Do not submit a second deduction or create another booking to test this."
    ],
    "expected": "The completed booking cannot be completed again through the UI and the balance is unchanged."
  },
  "clockout": {
    "steps": [
      "At the gym at the actual end of your duty, open Schedule.",
      "Tap the available clock-out control and select the correct branch if prompted.",
      "Tap Verify GPS & Clock Out and allow location access.",
      "Check the recorded time and off-duty status."
    ],
    "expected": "Your actual duty is closed with a GPS-verified clock-out. Escalate an incorrect or blocked record to Admin."
  },
  "payment": {
    "steps": [
      "Open Payments and review Client Payment Status.",
      "Select or locate an assigned client and compare the displayed status and Admin-confirmed payable with verified records.",
      "Inspect Payment records & transfer reporting if needed; never submit a fictitious transfer."
    ],
    "expected": "The verified payment status and confirmed payable match records. Missing verification alone does not imply debt."
  },
  "discrepancy": {
    "steps": [
      "Open Clients, find the affected member and inspect View Client; use Payments for payment concerns.",
      "Compare the package or payment with verified records and identify the discrepancy.",
      "Return to this checklist, choose Failed if a discrepancy exists, and describe it using member ID only where needed.",
      "Attach a redacted screenshot if helpful and tap Save result for Admin."
    ],
    "expected": "Admin receives the actual discrepancy; no underlying payment or package record is edited. If none exists, note that rather than inventing an issue."
  },
  "renewal": {
    "steps": [
      "Open Clients and clear the search field.",
      "Tap Renewal Soon and review the displayed client cards.",
      "Compare with active clients who have zero to two sessions left; inspect the count."
    ],
    "expected": "Only active clients with 0–2 remaining sessions appear; an accurate empty list is valid."
  },
  "reminders": {
    "steps": [
      "Open Home and inspect Updates & Reminders and any payment or renewal reminders.",
      "Use Open Schedule to check the actual session reminders and pending requests.",
      "Open Clients → Renewal Soon and compare relevant renewal information."
    ],
    "expected": "Reminder links work and relevant reminders match actual records; report missing or incorrect reminders."
  },
  "qr": {
    "steps": [
      "Open the coach portal and inspect the main navigation.",
      "Verify Clients is present instead of a dedicated member Scan QR tab.",
      "Tap Clients and confirm that your assigned roster opens."
    ],
    "expected": "Clients replaces the member QR navigation; legitimate guest operations elsewhere are unaffected."
  }
}

function TestTask({task,result,onSaved}:{task:Task;result?:Result;onSaved:(r:Result)=>void}){
 const [status,setStatus]=useState<Status>(result?.status||"not_tested"),[feedback,setFeedback]=useState(result?.feedback||""),[photo,setPhoto]=useState<string|null>(null),[remove,setRemove]=useState(false),[processing,setProcessing]=useState(false),[saving,setSaving]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("")
 const dirty=status!==(result?.status||"not_tested")||feedback!==(result?.feedback||"")||photo!==null||remove
 async function pick(e:ChangeEvent<HTMLInputElement>){
  const file=e.target.files?.[0];e.target.value=""
  if(!file)return
  setProcessing(true);setError("")
  try{setPhoto(await screenshotJpeg(file));setRemove(false)}catch(e){setError(e instanceof Error?e.message:"Cannot process screenshot")}finally{setProcessing(false)}
 }
 async function save(){
  if(saving||processing||!dirty)return
  setError("");setNotice("")
  if(["failed","not_applicable"].includes(status)&&feedback.trim().length<5){setError("Enter a brief explanation before saving.");return}
  setSaving(true)
  try{const r=await db.rpc("coach_beta_save",{p_task_id:task.task_id,p_status:status,p_feedback:feedback,p_screenshot_base64:photo,p_remove_screenshot:remove});if(r.error||!r.data)throw Error(r.error?.message||"Could not save result");const saved=r.data as Result;setFeedback(saved.feedback);setPhoto(null);setRemove(false);onSaved(saved);setNotice("Saved · visible to Admin")}catch(e){setError(e instanceof Error?e.message:"Could not save result")}finally{setSaving(false)}
 }
 return <details className="rounded-xl border border-white/10 bg-[#242424] p-3">
  <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2"><span className="min-w-0 flex-1 text-sm font-bold">{task.sort_order}. {task.label}</span><span className={"text-xs font-semibold "+(result?.status==="passed"?"text-emerald-300":result?.status==="failed"?"text-red-300":"text-white/55")}>{labels[result?.status||"not_tested"]}</span><ChevronDown size={15}/></summary>
  <div className="mt-3 space-y-3 border-t border-white/10 pt-3">
   {testGuides[task.task_id]&&<section aria-label="How to test" className="rounded-xl border border-orange-500/20 bg-[#171717] p-3 sm:p-4">
    <h3 className="text-sm font-bold text-orange-300">How to test</h3>
    <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-white/80">{testGuides[task.task_id]?.steps.map((step,i)=><li key={i} className="pl-1">{step}</li>)}</ol>
    <div className="mt-4 rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3"><p className="text-xs font-bold text-emerald-300">Expected result</p><p className="mt-1 text-sm leading-relaxed text-white/80">{testGuides[task.task_id]?.expected}</p></div>
   </section>}
   <p className="text-xs text-white/55">Only mark Passed after verifying the expected result. If prerequisites are missing, leave Not tested; use Not applicable only with a reason.</p>
   <Link href={task.target_path} className="inline-flex items-center gap-2 text-xs font-bold text-orange-300">Open feature <ArrowRight size={14}/></Link>
   <label className="block text-xs font-semibold">Test result<select value={status} disabled={saving} onChange={e=>{setStatus(e.target.value as Status);setNotice("")}} className="mt-2 block w-full rounded-xl border border-white/15 bg-[#141414] p-3 text-sm">{statuses.map(s=><option key={s} value={s}>{labels[s]}</option>)}</select></label>
   <label className="block text-xs font-semibold">Feedback {status==="failed"||status==="not_applicable"?"(required)":"(optional)"}<textarea value={feedback} disabled={saving} maxLength={2000} rows={3} onChange={e=>{setFeedback(e.target.value);setNotice("")}} placeholder="Describe what happened, what you expected and the affected feature. Use member ID only if necessary." className="mt-2 block w-full rounded-xl border border-white/15 bg-[#141414] p-3 text-sm"/></label>
   <label className="block text-xs font-semibold text-white/70"><span className="flex items-center gap-2"><ImageIcon size={15}/>Attach screenshot (optional)</span><input type="file" accept="image/png,image/jpeg,image/webp" disabled={saving||processing} onChange={e=>void pick(e)} className="mt-2 block w-full text-xs"/><span className="mt-1 block text-white/50">Crop or redact names, contact details, payment info and other private information before uploading. Admin can view this image.</span></label>
   {processing&&<p className="text-xs text-white/60">Compressing screenshot…</p>}
   {photo&&<div><img alt="Screenshot preview" src={"data:image/jpeg;base64,"+photo} className="max-h-48 max-w-full rounded-lg object-contain"/><button type="button" className={outline+" mt-2"} onClick={()=>setPhoto(null)} disabled={saving}>Discard new image</button></div>}
   {result?.has_screenshot&&!remove&&<div><ScreenshotView key={result.updated_at} taskId={task.task_id}/><button type="button" className={outline+" mt-2"} disabled={saving} onClick={()=>{setRemove(true);setPhoto(null)}}>Remove saved screenshot</button></div>}
   {remove&&<button type="button" className={outline} onClick={()=>setRemove(false)}>Undo removal</button>}
   {error&&<p role="alert" className="text-xs text-red-300">{error}</p>}{notice&&<p role="status" className="text-xs text-emerald-300">{notice}</p>}
   <button type="button" className={btn} disabled={saving||processing||!dirty} onClick={()=>void save()}>{saving?"Saving…":"Save result"}</button>
   {dirty&&<p className="text-xs text-amber-200">Unsaved changes — save before leaving this page.</p>}
   {result&&<p className="text-xs text-white/40">Last saved {date(result.updated_at)}</p>}
  </div>
 </details>
}
export function CoachBetaTesting({full=false}:{full?:boolean}){
 const [data,setData]=useState<CoachData|null>(null),[error,setError]=useState(""),[loading,setLoading]=useState(true)
 const load=useCallback(async()=>{
  setLoading(true);setError("")
  try{const r=await db.rpc("coach_beta_overview");if(r.error||!r.data)throw Error(r.error?.message||"Could not load checklist");setData(r.data as CoachData)}catch(e){setData(null);setError(e instanceof Error?e.message:"Could not load checklist")}finally{setLoading(false)}
 },[])
 useEffect(()=>{void load()},[load])
 if(loading&&!data)return full?<p className={panel}>Loading beta checklist…</p>:null
 if(error)return <section className={panel}><p role="alert" className="text-sm text-amber-200">Beta checklist unavailable: {error}</p><button className={outline+" mt-2"} onClick={()=>void load()}>Retry</button></section>
 if(!data||!data.enabled)return full?<section className={panel}><p>Beta testing is currently paused by Admin. Saved results are retained.</p><Link href="/coach" className="mt-3 inline-block text-orange-300">Back to Home</Link></section>:null
 if(!full)return <section className="rounded-[24px] border border-orange-500/25 bg-[#171717] p-4 md:p-5"><div className="flex items-center gap-3"><ClipboardCheck size={25} className="shrink-0 text-orange-300"/><div><h2 className="text-lg font-black">Beta Testing Checklist</h2><p className="text-xs text-white/55">Help us improve your Coach Portal.</p></div></div><Progress tasks={data.tasks} results={data.results}/><Link href="/coach/beta-testing" className={btn+" mt-4 flex items-center justify-center gap-2"}>Continue Testing <ArrowRight size={16}/></Link></section>
 const groups=[...new Set(data.tasks.map(t=>t.group_name))]
 return <div className="mx-auto max-w-[1000px] space-y-4 px-4 pb-28 pt-5 md:px-6 lg:pb-8">
  <Link href="/coach" className="text-sm font-bold text-orange-300">← Coach Home</Link>
  <section className={panel}><div className="flex items-center justify-between gap-3"><h1 className="text-2xl font-black">Beta Testing Checklist</h1><button className={outline} disabled={loading} onClick={()=>void load()}><RefreshCw size={15}/><span>Refresh</span></button></div><Progress tasks={data.tasks} results={data.results}/><p className="mt-3 text-xs text-white/65">Choose the result and save each test. Only mark Passed after actual testing. These are coach-reported results, separate from system evidence.</p><p className="mt-3 rounded-xl bg-orange-500/10 p-3 text-xs text-orange-200">Only book agreed sessions, clock in/out for actual duty, and complete actual conducted training. Never deduct a real session merely to test.</p></section>
  <EvidencePanel evidence={data.evidence} startedAt={data.started_at}/>
  {groups.map(group=><section key={group} className={panel}><h2 className="text-lg font-black">{group}</h2><div className="mt-3 space-y-2">{data.tasks.filter(t=>t.group_name===group).map(t=><TestTask key={t.task_id} task={t} result={data.results.find(r=>r.task_id===t.task_id)} onSaved={r=>setData(old=>old?{...old,results:[...old.results.filter(x=>x.task_id!==r.task_id),r]}:old)}/>)}</div></section>)}
 </div>
}
export function AdminBetaMonitor(){
 const [data,setData]=useState<AdminData|null>(null),[error,setError]=useState(""),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[notice,setNotice]=useState("")
 const load=useCallback(async()=>{
  setLoading(true);setError("")
  try{const r=await db.rpc("admin_beta_overview");if(r.error||!r.data)throw Error(r.error?.message||"Unable to load testing monitor");setData(r.data as AdminData)}catch(e){setError(e instanceof Error?e.message:"Unable to load testing monitor")}finally{setLoading(false)}
 },[])
 useEffect(()=>{void load()},[load])
 async function toggle(){
  if(!data||busy)return
  setBusy(true);setError("");setNotice("")
  try{const r=await db.rpc("admin_beta_set_enabled",{p_enabled:!data.enabled});if(r.error)throw Error(r.error.message);setData(old=>old?{...old,enabled:Boolean(r.data)}:old);setNotice(r.data?"Beta testing enabled.":"Beta testing paused; reports preserved.")}catch(e){setError(e instanceof Error?e.message:"Unable to change mode")}finally{setBusy(false)}
 }
 return <div className="mx-auto max-w-[1180px] space-y-4 px-4 pb-28 pt-5 md:px-6 lg:pb-8">
  <Link href="/staff/home" className="text-sm font-bold text-orange-300">← Admin Home</Link>
  <section className={panel}><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-widest text-orange-300">BearFit · QA</p><h1 className="mt-2 text-2xl font-black">Beta Testing Monitor</h1><p className="mt-1 text-sm text-white/55">All linked real coach accounts · self-reported results and separate system-recorded evidence</p></div><button className={outline} disabled={loading||busy} onClick={()=>void load()}>Refresh results</button></div>
  {error&&<p role="alert" className="mt-3 text-sm text-red-300">{error}</p>}{notice&&<p role="status" className="mt-3 text-sm text-emerald-300">{notice}</p>}
  {data&&<div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 p-3"><div><p className="font-bold">Beta mode: {data.enabled?"Enabled":"Paused"}</p><p className="text-xs text-white/55">Pausing hides Coach Home checklist and prevents new submissions. Previous results remain.</p></div><button className={btn} disabled={busy||loading} onClick={()=>void toggle()}>{busy?"Saving…":data.enabled?"Pause beta testing":"Enable beta testing"}</button></div>}</section>
  {loading&&!data?<p className={panel}>Loading reports…</p>:data&&<>
   <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{([["Active coaches",data.coaches.filter(c=>c.active).length],["Passed tests",data.coaches.reduce((s,c)=>s+tally(data.tasks,c.results).passed,0)],["Failed tests",data.coaches.reduce((s,c)=>s+tally(data.tasks,c.results).failed,0)],["Reviewed tests",data.coaches.reduce((s,c)=>s+tally(data.tasks,c.results).reviewed,0)]] as const).map(([label,value])=><div key={label} className={panel}><p className="text-2xl font-black">{value}</p><p className="text-xs text-white/55">{label}</p></div>)}</div>
   {data.coaches.map(c=><details key={c.coach_id} className={panel}><summary className="cursor-pointer"><span className="font-black">{c.name}</span><span className="ml-2 text-xs text-white/55">{c.branch} · {c.active?"Active":"Inactive"}</span><Progress tasks={data.tasks} results={c.results}/></summary><div className="mt-4 space-y-3"><EvidencePanel evidence={c.evidence} startedAt={data.started_at}/>{data.tasks.map(t=>{const r=c.results.find(x=>x.task_id===t.task_id);return <div key={t.task_id} className="rounded-xl border border-white/10 p-3"><div className="flex flex-wrap justify-between gap-2"><p className="text-sm font-semibold">{t.sort_order}. {t.label}</p><span className={"text-xs font-bold "+(r?.status==="failed"?"text-red-300":r?.status==="passed"?"text-emerald-300":"text-white/55")}>{labels[r?.status||"not_tested"]}</span></div>{r?.feedback&&<p className="mt-2 whitespace-pre-wrap break-words text-sm text-white/75">{r.feedback}</p>}{r?.has_screenshot&&<ScreenshotView key={r.updated_at} taskId={t.task_id} coachId={c.coach_id}/>} {r&&<p className="mt-2 text-xs text-white/45">{date(r.updated_at)}</p>}</div>})}</div></details>)}
   {!data.coaches.length&&<p className={panel}>No linked real coach accounts.</p>}
  </>}
 </div>
}
