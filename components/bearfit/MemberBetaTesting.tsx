"use client"
import Link from "next/link"
import {useCallback,useEffect,useState,type ChangeEvent} from "react"
import {ClipboardCheck,ArrowRight} from "lucide-react"
import {createClient} from "@/lib/supabase/client"

const db=createClient()
const panel="rounded-[24px] border border-white/10 bg-[#141414] p-4 md:p-5"
const btn="rounded-xl bg-orange-500 px-4 py-3 text-sm font-bold text-white disabled:opacity-40"
const outline="rounded-xl border border-white/15 px-3 py-2 text-sm font-bold disabled:opacity-40"
type Status="not_tested"|"passed"|"failed"|"not_applicable"
const labels:Record<Status,string>={not_tested:"Not tested",passed:"Passed",failed:"Failed",not_applicable:"Not applicable"}
type Result={task_id:string;status:Status;feedback:string;has_screenshot:boolean;updated_at:string}
type Task={id:string;group:string;title:string;path:string;steps:string[];expected:string}
const tasks:Task[]=[
 {id:"login",group:"Account & records",title:"Sign in to your Member Portal",path:"/member/dashboard",steps:["Open the BearFit portal and sign in with your own account.","Check that your own Home dashboard opens. If already logged in, test during your next normal login."],expected:"Your own account opens without an error."},
 {id:"navigation",group:"Account & records",title:"Explore the main tabs",path:"/member/dashboard",steps:["Open Home, Schedule, Rewards, Payments and Profile.","Return to Home and reopen this checklist."],expected:"All five tabs load and show your own account information."},
 {id:"profile",group:"Account & records",title:"Verify your profile and assigned branch",path:"/member/profile",steps:["Open Profile.","Check your name, member ID, branch and membership information.","Report incorrect details privately; do not include contact details in screenshots."],expected:"Your identity and membership details are correct."},
 {id:"balance",group:"Account & records",title:"Verify your package and remaining sessions",path:"/member/dashboard",steps:["Open Home and review your package progress.","Compare the remaining and used sessions with your verified training records.","If unsure, ask your coach or Admin to reconcile the balance."],expected:"The package balance agrees with your verified records."},
 {id:"history",group:"Account & records",title:"Review your training activity",path:"/member/dashboard",steps:["Open Home and find your recent activity or session history.","Compare the recorded training dates with the sessions you actually attended."],expected:"Your recorded activity is accurate; any missing or incorrect record is reported."},
 {id:"calendar",group:"Booking & attendance",title:"Check the schedule and available slots",path:"/member/schedule",steps:["Open Schedule and select a date on the calendar.","Review available times and your existing sessions.","Do not request a slot merely to test availability."],expected:"The calendar and existing bookings load with the correct Philippine dates and times."},
 {id:"request",group:"Booking & attendance",title:"Request an actual training session",path:"/member/schedule",steps:["Choose a real future training time you intend to attend.","Read and accept the session request policy if you agree.","Choose an eligible slot and tap Request session, or use Custom request for a genuine request.","Check My requests."],expected:"Your request appears with the correct time and status, without deducting a session."},
 {id:"confirmation",group:"Booking & attendance",title:"Verify your coach's confirmation",path:"/member/schedule",steps:["After your coach confirms an actual request, open Schedule.","Select the relevant date and review your booking.","Compare the confirmed time with what you agreed with your coach."],expected:"The confirmed booking shows the correct agreed date and time."},
 {id:"arrival",group:"Booking & attendance",title:"Check in at the gym using I'm Here",path:"/member/dashboard",steps:["Arrive at the assigned gym for your actual confirmed session.","Enable location services, open Home and tap I'm Here — Check In when available.","Allow location access and check the confirmation. Ask your coach to verify the arrival."],expected:"Your genuine GPS arrival is recorded against the correct confirmed booking. Do not simulate attendance."},
 {id:"completion",group:"Booking & attendance",title:"Verify training completion and session balance",path:"/member/dashboard",steps:["Before your actual training, note your remaining sessions.","Attend the session and let your coach complete it after training.","Refresh Home and compare the same package balance and activity."],expected:"The completed training is reflected and exactly one eligible package session is deducted. Report any mismatch to Admin."},
 {id:"payment",group:"Payments & policies",title:"Review your payment and package records",path:"/member/payments",steps:["Open Payments & Package.","Review your package/payment status and Recent payments.","Compare with actual receipts or Admin confirmation; do not make a payment just for this test."],expected:"Recorded payments and package status match verified records; missing verification does not itself prove a debt."},
 {id:"policy",group:"Payments & policies",title:"Understand cancellation and freeze policies",path:"/member/schedule",steps:["Open Schedule and read the session request and cancellation rules.","Open View No-Show Notices & Disputes and Request Package Freeze / Extension to inspect the options.","Do not submit a false dispute, cancellation, freeze request or supporting document."],expected:"The policy and relevant options are accessible and understandable."}
]
const groups=[...new Set(tasks.map(t=>t.group))]
function counts(results:Result[]){
 const valid=results.filter(r=>tasks.some(t=>t.id===r.task_id))
 const passed=valid.filter(r=>r.status==="passed").length,failed=valid.filter(r=>r.status==="failed").length,na=valid.filter(r=>r.status==="not_applicable").length
 return {passed,failed,na,reviewed:passed+failed+na}
}
function Progress({results}:{results:Result[]}){
 const p=counts(results)
 return <div className="mt-3"><div className="flex justify-between text-xs"><span>{p.reviewed}/{tasks.length} reviewed</span><span className="text-emerald-300">{p.passed} passed</span></div><div className="mt-2 flex h-2 overflow-hidden rounded-full bg-white/10"><div className="bg-emerald-500" style={{width:100*p.passed/tasks.length+"%"}}/><div className="bg-red-500" style={{width:100*p.failed/tasks.length+"%"}}/><div className="bg-slate-500" style={{width:100*p.na/tasks.length+"%"}}/></div><p className="mt-2 text-xs text-white/60">{p.failed} failed · {p.na} N/A · {tasks.length-p.reviewed} not tested</p></div>
}
function errorText(e:unknown){return e instanceof Error?e.message:"Unable to complete this action"}
async function screenshotJpeg(file:File){
 if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>12*1024*1024)throw Error("Choose a PNG, JPEG or WebP screenshot under 12 MB.")
 const url=URL.createObjectURL(file)
 try{
  const img=new window.Image()
  await new Promise<void>((resolve,reject)=>{img.onload=()=>resolve();img.onerror=()=>reject(Error("Image could not be opened."));img.src=url})
  if(!img.naturalWidth||!img.naturalHeight)throw Error("Invalid image.")
  const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d")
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
function Screenshot({task,member,user}:{task:string;member?:string;user?:string}){
 const [src,setSrc]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("")
 async function show(){
  if(src){setSrc("");return}
  setBusy(true);setError("")
  try{const r=await db.rpc("member_beta_screenshot",{p_task_id:task,p_member_id:member??null,p_user_id:user??null});if(r.error||!r.data)throw Error(r.error?.message||"Screenshot unavailable");setSrc("data:image/jpeg;base64,"+r.data)}catch(e){setError(errorText(e))}finally{setBusy(false)}
 }
 return <div className="mt-2"><button type="button" className={outline} disabled={busy} onClick={()=>void show()}>{busy?"Loading…":src?"Hide screenshot":"View screenshot"}</button>{error&&<p role="alert" className="mt-2 text-xs text-red-300">{error}</p>}{src&&<img src={src} alt="Member-submitted test screenshot" className="mt-2 max-h-[500px] max-w-full rounded-lg object-contain"/>}</div>
}
function TestTask({task,result,onSaved}:{task:Task;result?:Result;onSaved:(r:Result)=>void}){
 const [status,setStatus]=useState<Status>(result?.status||"not_tested"),[feedback,setFeedback]=useState(result?.feedback||""),[photo,setPhoto]=useState<string|null>(null),[remove,setRemove]=useState(false),[processing,setProcessing]=useState(false),[saving,setSaving]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("")
 const dirty=status!==(result?.status||"not_tested")||feedback!==(result?.feedback||"")||photo!==null||remove
 async function pick(e:ChangeEvent<HTMLInputElement>){
  const f=e.target.files?.[0];e.target.value="";if(!f)return
  setProcessing(true);setError("");setNotice("")
  try{setPhoto(await screenshotJpeg(f));setRemove(false)}catch(e){setError(errorText(e))}finally{setProcessing(false)}
 }
 async function save(){
  if(saving||processing||!dirty)return
  if((status==="failed"||status==="not_applicable")&&feedback.trim().length<5){setError("Please explain the result before saving.");return}
  setSaving(true);setError("");setNotice("")
  try{const r=await db.rpc("member_beta_save",{p_task_id:task.id,p_status:status,p_feedback:feedback,p_screenshot_base64:photo,p_remove_screenshot:remove});if(r.error||!r.data)throw Error(r.error?.message||"Could not save");const saved=r.data as Result;setFeedback(saved.feedback);setPhoto(null);setRemove(false);onSaved(saved);setNotice("Saved · visible to Admin")}catch(e){setError(errorText(e))}finally{setSaving(false)}
 }
 return <details className="rounded-xl border border-white/10 bg-[#242424] p-3"><summary className="cursor-pointer text-sm font-bold"><span>{tasks.indexOf(task)+1}. {task.title}</span><span className={"ml-2 text-xs "+(result?.status==="passed"?"text-emerald-300":result?.status==="failed"?"text-red-300":"text-white/55")}>{labels[result?.status||"not_tested"]}</span></summary>
 <div className="mt-3 space-y-3 border-t border-white/10 pt-3">
 <section className="rounded-xl border border-orange-500/20 bg-[#171717] p-3"><h3 className="text-sm font-bold text-orange-300">How to test</h3><ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-white/80">{task.steps.map((s,i)=><li key={i}>{s}</li>)}</ol><div className="mt-4 rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3"><p className="text-xs font-bold text-emerald-300">Expected result</p><p className="mt-1 text-sm text-white/80">{task.expected}</p></div></section>
 <Link href={task.path} className="inline-flex items-center gap-2 text-sm font-bold text-orange-300">Open feature <ArrowRight size={15}/></Link>
 <p className="text-xs text-white/60">Mark Passed only after testing. If you are waiting for an actual session, leave Not tested.</p>
 <label className="block text-xs font-semibold">Test result<select value={status} disabled={saving} onChange={e=>{setStatus(e.target.value as Status);setNotice("")}} className="mt-2 block w-full rounded-xl border border-white/15 bg-[#141414] p-3 text-sm">{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 <label className="block text-xs font-semibold">Feedback {status==="failed"||status==="not_applicable"?"(required)":"(optional)"}<textarea value={feedback} disabled={saving} maxLength={2000} rows={3} onChange={e=>{setFeedback(e.target.value);setNotice("")}} className="mt-2 block w-full rounded-xl border border-white/15 bg-[#141414] p-3 text-sm" placeholder="What worked or what went wrong?"/></label>
 <label className="block text-xs text-white/70">Attach screenshot (optional)<input type="file" accept="image/png,image/jpeg,image/webp" disabled={saving||processing} onChange={e=>void pick(e)} className="mt-2 block w-full text-xs"/><span className="mt-1 block">Redact personal information, passwords, payment details and other members' information. Admin can view your screenshot.</span></label>
 {processing&&<p className="text-xs">Compressing screenshot…</p>}{photo&&<div><img src={"data:image/jpeg;base64,"+photo} alt="Screenshot preview" className="max-h-48 max-w-full rounded-lg"/><button type="button" disabled={saving} className={outline+" mt-2"} onClick={()=>setPhoto(null)}>Discard image</button></div>}
 {result?.has_screenshot&&!remove&&<><Screenshot key={result.updated_at} task={task.id}/><button disabled={saving} type="button" className={outline} onClick={()=>{setPhoto(null);setRemove(true)}}>Remove saved screenshot</button></>}
 {remove&&<button type="button" disabled={saving} className={outline} onClick={()=>setRemove(false)}>Undo removal</button>}
 {error&&<p role="alert" className="text-xs text-red-300">{error}</p>}{notice&&<p role="status" className="text-xs text-emerald-300">{notice}</p>}
 <button type="button" className={btn} disabled={saving||processing||!dirty} onClick={()=>void save()}>{saving?"Saving…":"Save result"}</button>{dirty&&<p className="text-xs text-amber-200">Save before leaving this page.</p>}
 </div></details>
}
type MemberData={enabled:boolean;results:Result[]}
export function MemberBetaTesting({full=false}:{full?:boolean}){
 const [data,setData]=useState<MemberData|null>(null),[error,setError]=useState(""),[loading,setLoading]=useState(true)
 const load=useCallback(async()=>{setLoading(true);setError("");try{const r=await db.rpc("member_beta_overview");if(r.error||!r.data)throw Error(r.error?.message||"Unable to load");setData(r.data as MemberData)}catch(e){setData(null);setError(errorText(e))}finally{setLoading(false)}},[])
 useEffect(()=>{void load()},[load])
 if(loading&&!data)return full?<p className={panel}>Loading beta checklist…</p>:null
 if(error)return full?<section className={panel}><p role="alert">Unable to load your checklist: {error}</p><button className={outline+" mt-2"} onClick={()=>void load()}>Retry</button></section>:null
 if(!data?.enabled)return full?<section className={panel}><p>Client beta testing is available only to members invited by Admin. Your regular portal remains available.</p><Link href="/member/dashboard" className="mt-3 inline-block font-bold text-orange-300">Back to Home</Link></section>:null
 if(!full)return <section className="mb-5 rounded-[24px] border border-orange-500/30 bg-[#171717] p-4"><div className="flex items-center gap-3"><ClipboardCheck size={24} className="text-orange-300"/><div><h2 className="text-lg font-black">Client Beta Testing Checklist</h2><p className="text-xs text-white/60">You're invited to help improve BearFit.</p></div></div><Progress results={data.results}/><Link href="/member/beta-testing" className={btn+" mt-4 flex items-center justify-center gap-2"}>Continue Testing <ArrowRight size={16}/></Link></section>
 return <div className="mx-auto max-w-4xl space-y-4 p-4 pb-28 md:p-6"><Link href="/member/dashboard" className="text-sm font-bold text-orange-300">← Member Home</Link><section className={panel}><h1 className="text-2xl font-black">Client Beta Testing Checklist</h1><Progress results={data.results}/><p className="mt-3 text-sm text-white/65">Follow the instructions and save each result. Report issues honestly. Admin can review your submissions.</p><p className="mt-3 rounded-xl bg-orange-500/10 p-3 text-xs text-orange-200">Test during normal gym activity. Never make fake bookings, check-ins, payments or disputes. Participation does not change your package or membership.</p></section>{groups.map(g=><section key={g} className={panel}><h2 className="text-lg font-black">{g}</h2><div className="mt-3 space-y-2">{tasks.filter(t=>t.group===g).map(t=><TestTask key={t.id} task={t} result={data.results.find(r=>r.task_id===t.id)} onSaved={r=>setData(old=>old?{...old,results:[...old.results.filter(x=>x.task_id!==r.task_id),r]}:old)}/>)}</div></section>)}</div>
}
type Participant={member_id:string;user_id:string;code:string;name:string;branch:string;coach:string;enrolled:boolean;enabled:boolean;results:Result[]}
export function AdminMemberBetaMonitor(){
 const [roster,setRoster]=useState<Participant[]>([]),[query,setQuery]=useState(""),[filter,setFilter]=useState("enrolled"),[loading,setLoading]=useState(true),[busy,setBusy]=useState<string|null>(null),[error,setError]=useState(""),[notice,setNotice]=useState("")
 const load=useCallback(async()=>{setLoading(true);setError("");try{const r=await db.rpc("admin_member_beta_overview");if(r.error)throw Error(r.error.message);setRoster((r.data||[]) as Participant[])}catch(e){setError(errorText(e))}finally{setLoading(false)}},[])
 useEffect(()=>{void load()},[load])
 async function toggle(p:Participant){
  if(busy||!window.confirm(p.enabled?"Pause this participant? Existing reports remain saved.":"Enable beta testing for this member? Confirm they have agreed to participate."))return
  setBusy(p.member_id);setError("");setNotice("")
  try{const r=await db.rpc("admin_member_beta_set_enabled",{p_member_id:p.member_id,p_enabled:!p.enabled});if(r.error)throw Error(r.error.message);setRoster(old=>old.map(x=>x.member_id===p.member_id?{...x,enrolled:true,enabled:Boolean(r.data)}:x));setNotice(p.enabled?"Participation paused; reports retained.":"Participant enabled.")}catch(e){setError(errorText(e))}finally{setBusy(null)}
 }
 const enrolled=roster.filter(p=>p.enrolled),shown=roster.filter(p=>(filter==="all"||filter==="enrolled"&&p.enrolled||filter==="active"&&p.enabled)&&[p.code,p.name,p.branch,p.coach].join(" ").toLowerCase().includes(query.toLowerCase().trim()))
 return <div className="mx-auto max-w-6xl space-y-4 p-4 pb-28 md:p-6"><Link href="/staff/home" className="text-sm font-bold text-orange-300">← Admin Home</Link><section className={panel}><div className="flex flex-wrap justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-widest text-orange-300">BearFit · Client pilot</p><h1 className="mt-2 text-2xl font-black">Client Beta Testing Monitor</h1><p className="mt-2 text-sm text-white/60">Select only consenting members for the pilot. Their regular membership records are unaffected.</p></div><button className={outline} disabled={loading||!!busy} onClick={()=>void load()}>Refresh results</button></div>{error&&<p role="alert" className="mt-3 text-red-300">{error}</p>}{notice&&<p role="status" className="mt-3 text-emerald-300">{notice}</p>}</section>
 <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{[["Eligible accounts",roster.length],["Active participants",roster.filter(p=>p.enabled).length],["Reviewed tests",enrolled.reduce((s,p)=>s+counts(p.results).reviewed,0)],["Failed tests",enrolled.reduce((s,p)=>s+counts(p.results).failed,0)]].map(([k,v])=><div key={k} className={panel}><p className="text-2xl font-black">{v}</p><p className="text-xs text-white/60">{k}</p></div>)}</div>
 <section className={panel}><label className="block text-sm font-semibold">Find members<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Name, member ID, branch or coach" className="mt-2 w-full rounded-xl border border-white/15 bg-[#242424] p-3"/></label><div className="mt-3 flex flex-wrap gap-2">{[["enrolled","Enrolled"],["active","Active pilot"],["all","All eligible members"]].map(([k,v])=><button key={k} className={filter===k?btn:outline} onClick={()=>setFilter(k)} aria-pressed={filter===k}>{v}</button>)}</div></section>
 {loading?<p className={panel}>Loading participants…</p>:shown.length===0?<p className={panel}>{filter==="enrolled"?"No participants yet. Select All eligible members to enroll your first pilot client.":"No matching members."}</p>:shown.map(p=><section key={p.member_id} className={panel}><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-black">{p.name} · {p.code}</h2><p className="text-xs text-white/60">{p.branch}{p.coach?" · "+p.coach:""} · {p.enabled?"Enabled":p.enrolled?"Paused":"Not enrolled"}</p></div><button className={p.enabled?outline:btn} disabled={!!busy} onClick={()=>void toggle(p)}>{busy===p.member_id?"Saving…":p.enabled?"Pause":p.enrolled?"Resume":"Enroll"}</button></div>{p.enrolled&&<><Progress results={p.results}/><details className="mt-3"><summary className="cursor-pointer text-sm font-bold text-orange-300">Review individual tests</summary><div className="mt-3 space-y-2">{tasks.map((t,i)=>{const r=p.results.find(x=>x.task_id===t.id);return <div key={t.id} className="rounded-xl border border-white/10 p-3"><p className="text-sm font-semibold">{i+1}. {t.title} · {labels[r?.status||"not_tested"]}</p>{r?.feedback&&<p className="mt-2 whitespace-pre-wrap break-words text-sm text-white/75">{r.feedback}</p>}{r?.has_screenshot&&<Screenshot key={r.updated_at} task={t.id} member={p.member_id} user={p.user_id}/>}</div>})}</div></details></>}</section>)}</div>
}
