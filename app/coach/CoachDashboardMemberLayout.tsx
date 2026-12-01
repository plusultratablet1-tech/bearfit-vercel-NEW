"use client"
import Link from "next/link"
import CoachDailySessionCarousel from "./CoachDailySessionCarousel"
import CoachActivityPanel from "./CoachActivityPanel"
import CoachNotifications from "./CoachNotifications"
import {useCallback,useEffect,useRef,useState} from "react"
import {createClient} from "@/lib/supabase/client"
import {CalendarDays,MapPin,Sunrise,CheckCircle2,Clock3,Moon,Sun} from "lucide-react"
type B={id:string;start_at:string;end_at?:string|null;branch?:string|null;session_label:string|null;session_type:string;member_name:string;member_code:string;status:string}
type C={display_name:string;branch:string;username:string|null;is_active:boolean;allowedBranches?:string[]}
type D={session_date:string;status:string;member_name:string}
type S={id:string;starts_at:string;clock_in_at:string|null;clock_out_at:string|null}
type Fix={latitude:number;longitude:number;accuracy:number;observedAt:string}
type Punch=(id:string,action:"in"|"out",fix:Fix)=>Promise<boolean>
type OpenStatus={enabled:boolean;clock_in_at?:string|null;clock_out_at?:string|null;blocking_clock_in_at?:string|null}
const db=createClient()
function day(s:string){if(!s||!Number.isFinite(Date.parse(s)))return "";const p=new Intl.DateTimeFormat("en-US",{timeZone:"Asia/Manila",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(s));const x=(v:string)=>p.find(z=>z.type===v)?.value||"";return x("year")+"-"+x("month")+"-"+x("day")}
const date=(s:string)=>new Intl.DateTimeFormat("en-PH",{timeZone:"Asia/Manila",dateStyle:"medium",timeStyle:"short"}).format(new Date(s))
type DaySnapshot={state:"checking"|"before"|"during"|"after"|"review";today:string;now:number;count:number;completed:number;remaining:number}
function CoachDayRoutine({bookings,shifts,onPunch,punchBusy,refreshing,onSnapshot}:{bookings:B[];shifts:S[];onPunch:Punch;punchBusy:boolean;refreshing:boolean;onSnapshot:(snapshot:DaySnapshot)=>void}){
 const [now,setNow]=useState(()=>Date.now())
 const [attendance,setAttendance]=useState<OpenStatus|null>(null)
 const [gpsEnabled,setGpsEnabled]=useState(false)
 const [error,setError]=useState("")
 const [submitting,setSubmitting]=useState(false)
 const [dialog,setDialog]=useState<{id:string;action:"in"|"out"}|null>(null)
 const sequence=useRef(0)
 const locked=useRef(false)
 const refreshStatus=useCallback(async()=>{
  const request=++sequence.current
  try{
   const [open,gps]=await Promise.all([db.rpc("coach_open_gps_status"),db.rpc("coach_gps_attendance_status")])
   if(request!==sequence.current)return
   if(open.error||gps.error||!open.data||!gps.data){setAttendance(null);setGpsEnabled(false);setError("Attendance status unavailable. Refresh to try again.");return}
   setAttendance(open.data as OpenStatus);setGpsEnabled(Boolean(gps.data.enabled));setError("")
  }catch{if(request===sequence.current){setAttendance(null);setGpsEnabled(false);setError("Unable to check attendance. Refresh to try again.")}}
 },[])
 useEffect(()=>{const t=window.setInterval(()=>setNow(Date.now()),30000);return()=>window.clearInterval(t)},[])
 const today=day(new Date(now).toISOString())
 useEffect(()=>{
  if(refreshing||punchBusy||submitting)return
  void refreshStatus()
  const timer=window.setInterval(()=>{if(document.visibilityState==="visible")void refreshStatus()},30000)
  const onVisible=()=>{if(document.visibilityState==="visible")void refreshStatus()}
  document.addEventListener("visibilitychange",onVisible)
  return()=>{sequence.current++;window.clearInterval(timer);document.removeEventListener("visibilitychange",onVisible)}
 },[refreshStatus,refreshing,punchBusy,submitting,today])
 const currentShift=shifts.find(s=>s.clock_in_at&&!s.clock_out_at)||shifts.find(s=>day(s.starts_at)===today&&s.clock_out_at)||shifts.find(s=>day(s.starts_at)===today)
 const record=attendance?.enabled?attendance:currentShift
 const overdue=Boolean(attendance?.blocking_clock_in_at&&day(attendance.blocking_clock_in_at)!==today)
 const ready=attendance!==null&&!refreshing
 const onDuty=ready&&!overdue&&Boolean(record?.clock_in_at&&!record.clock_out_at)
 const closed=ready&&!overdue&&Boolean(record?.clock_out_at)
 const canPunch=ready&&!overdue&&!closed&&gpsEnabled&&Boolean(attendance?.enabled||currentShift)&&!punchBusy&&!submitting
 const todayBookings=bookings.filter(b=>day(b.start_at)===today)
 const completed=todayBookings.filter(b=>b.status==="completed").length
 const remaining=todayBookings.filter(b=>b.status==="confirmed").sort((a,b)=>Date.parse(a.start_at)-Date.parse(b.start_at))
 const pending=todayBookings.filter(b=>b.status==="pending").length
 const next=remaining.find(b=>Date.parse(b.end_at||"")>=now)||remaining[0]
 const count=completed+remaining.length
 const state:DaySnapshot["state"]=!ready?"checking":overdue?"review":closed?"after":onDuty?"during":"before"
 useEffect(()=>{onSnapshot({state,today,now,count,completed,remaining:remaining.length})},[state,today,now,count,completed,remaining.length,onSnapshot])
 const clockLabel=(s:string|null|undefined)=>s&&Number.isFinite(Date.parse(s))?new Intl.DateTimeFormat("en-PH",{timeZone:"Asia/Manila",hour:"numeric",minute:"2-digit"}).format(new Date(s)):"—"
 const duration=record?.clock_in_at?Math.max(0,Math.floor(((record.clock_out_at?Date.parse(record.clock_out_at):now)-Date.parse(record.clock_in_at))/60000)):0
 const validDuration=Number.isFinite(duration)
 const hours=validDuration?Math.floor(duration/60)+"h "+duration%60+"m":"—"
 function openDialog(action:"in"|"out"){
  if(!canPunch||locked.current||(action==="out")!==onDuty)return
  setError("");setDialog({id:attendance?.enabled?"OPEN_WEEK":currentShift!.id,action})
 }
 async function submit(){
  if(!dialog||locked.current||!canPunch||(dialog.action==="out")!==onDuty||dialog.id!==(attendance?.enabled?"OPEN_WEEK":currentShift?.id))return
  if(!navigator.geolocation){setError("This browser does not support GPS.");return}
  locked.current=true;setSubmitting(true);setError("");sequence.current++
  try{
   const position=await new Promise<GeolocationPosition>((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:true,timeout:15000,maximumAge:0}))
   const ok=await onPunch(dialog.id,dialog.action,{latitude:position.coords.latitude,longitude:position.coords.longitude,accuracy:position.coords.accuracy,observedAt:new Date(position.timestamp).toISOString()})
   if(ok){setDialog(null);setAttendance(null);await refreshStatus()}else setError("Attendance not recorded. Review the error above and try again.")
  }catch(e){setError(e instanceof Error?e.message:"GPS location unavailable. Check your permission and try again.")}
  finally{locked.current=false;setSubmitting(false)}
 }
 const title=!ready?"Checking your day…":overdue?"Attendance review required":closed?"Great work today, Coach!":onDuty?"You're on duty!":"Start My Day"
 return <section className="mb-6 rounded-[26px] border border-orange-500/30 bg-[#242424] p-5 md:p-6" aria-label="Your daily routine">
  <div className="flex items-center justify-between gap-3"><p className="text-xs font-black uppercase tracking-[.2em] text-orange-300">Your day at a glance</p>{onDuty&&<span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-300">On duty · {clockLabel(record?.clock_in_at)}</span>}{closed&&<span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-300">Clocked out · {clockLabel(record?.clock_out_at)}</span>}</div>
  <div className="mt-4 flex items-center gap-3">{closed?<CheckCircle2 size={30} className="shrink-0 text-emerald-400"/>:onDuty?<Clock3 size={30} className="shrink-0 text-orange-400"/>:<Sunrise size={32} className="shrink-0 text-orange-400"/>}<h2 className="text-2xl font-black">{title}</h2></div>
  <p className="mt-2 text-sm text-white/60">{new Intl.DateTimeFormat("en-PH",{timeZone:"Asia/Manila",dateStyle:"full"}).format(new Date(now))}</p>
  <div className="mt-4 grid grid-cols-3 gap-2">{[[count,"Scheduled"],[completed,"Completed"],[remaining.length,"Remaining"]].map(([n,label])=><div key={label} className="rounded-xl bg-[#171717] p-3 text-center"><p className="text-2xl font-black tabular-nums">{refreshing?"—":n}</p><p className="mt-1 text-xs text-white/55">{label}</p></div>)}</div>
  {pending>0&&<p className="mt-2 text-xs text-orange-300">{pending} pending session request(s) scheduled for today.</p>}
  {error&&!dialog&&<p role="alert" className="mt-3 text-sm text-amber-200">{error}</p>}
  {!ready?<button type="button" disabled={refreshing||submitting} onClick={()=>void refreshStatus()} className="mt-4 w-full rounded-xl border border-white/20 p-3 text-sm font-bold disabled:opacity-40">Refresh attendance</button>:overdue?<p role="alert" className="mt-4 text-sm text-amber-200">A previous clock-in is still open. Ask Admin to correct it before starting a new day.</p>:closed?<div className="mt-4 space-y-3"><p className="text-sm text-white/70">Time on duty: <strong>{hours}</strong></p>{remaining.length>0&&<p className="text-sm text-amber-200">{remaining.length} session(s) still require attention. Clock-out did not change their records.</p>}<Link href="/coach/schedule" className="block rounded-xl border border-white/20 p-3 text-center font-bold">Review My Day</Link></div>:onDuty?<div className="mt-4 space-y-3">{next?<div className="rounded-xl border border-white/10 p-3"><p className="text-xs text-orange-300">{Date.parse(next.end_at||"")<now?"Session needs review":"Next client session"}</p><p className="mt-1 font-black">{next.member_name}</p><p className="mt-1 text-sm text-white/60">{clockLabel(next.start_at)} · {next.session_label||next.session_type}</p></div>:<p className="text-sm text-white/65">No remaining confirmed sessions today. You can still book sessions or review requests.</p>}<Link href="/coach/schedule" className="block rounded-xl bg-orange-500 p-3 text-center font-bold">{remaining.length?"Continue My Day":"Review My Day"}</Link><button type="button" disabled={!canPunch} onClick={()=>openDialog("out")} className="w-full rounded-xl border border-white/20 p-3 font-bold disabled:opacity-40">End My Day</button></div>:<div className="mt-4"><button type="button" disabled={!canPunch} onClick={()=>openDialog("in")} className="w-full rounded-xl bg-orange-500 p-3 font-bold disabled:opacity-40">Start My Day</button><p className="mt-2 flex items-center justify-center gap-1 text-xs text-white/55"><MapPin size={14}/> GPS-verified clock-in</p></div>}
  {ready&&!overdue&&!closed&&!gpsEnabled&&<p className="mt-3 text-xs text-amber-200">GPS attendance is not enabled for your branch. Ask Admin for assistance.</p>}
  {ready&&!overdue&&!closed&&!attendance?.enabled&&!currentShift&&<p className="mt-3 text-xs text-amber-200">No assigned shift today. Ask Admin for assistance.</p>}
  {dialog&&<div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-4" role="presentation"><div role="dialog" aria-modal="true" aria-labelledby="coach-day-dialog-title" className="w-full max-w-sm rounded-[24px] border border-white/15 bg-[#171717] p-6"><h2 id="coach-day-dialog-title" className="text-xl font-black">{dialog.action==="in"?"Start My Day":"End My Day"}</h2><p className="mt-2 text-sm text-white/60">Verify your location at the gym using the existing GPS attendance process.</p>{dialog.action==="out"&&remaining.length>0&&<p className="mt-2 text-sm text-amber-200">{remaining.length} confirmed session(s) remain. Ending your day does not complete or cancel them.</p>}{error&&<p role="alert" className="mt-3 text-sm text-red-300">{error}</p>}<div className="mt-5 flex gap-2"><button type="button" disabled={!canPunch} onClick={()=>void submit()} className="flex-1 rounded-xl bg-orange-500 px-4 py-3 text-sm font-bold disabled:opacity-40">{submitting?"Checking GPS…":dialog.action==="in"?"Verify GPS & Start":"Verify GPS & End"}</button><button type="button" disabled={submitting||punchBusy} onClick={()=>{setDialog(null);setError("")}} className="rounded-xl border border-white/15 px-4 py-3 text-sm">Cancel</button></div></div></div>}
 </section>
}
export default function CoachDashboard({coach,bookings,conductions,shifts,onPunch,punchBusy,refreshing}:{coach:C;bookings:B[];conductions:D[];shifts:S[];onPunch:Punch;punchBusy:boolean;refreshing:boolean}){
const [snapshot,setSnapshot]=useState<DaySnapshot|null>(null)
useEffect(()=>{
 const reveal=()=>{if(window.location.hash==="#coach-day-routine"){const details=document.getElementById("coach-day-routine");if(details instanceof HTMLDetailsElement){details.open=true;details.scrollIntoView({block:"start"})}}}
 reveal();window.addEventListener("hashchange",reveal);return()=>window.removeEventListener("hashchange",reveal)
},[])
const today=snapshot?.today||day(new Date().toISOString()),month=today.slice(0,7)
const displayName=coach.display_name.trim()
const coachName=/^coach\b/i.test(displayName)?displayName:"Coach"+(displayName?" "+displayName:"")
const hour=Number(new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Manila",hour:"2-digit",hourCycle:"h23"}).format(new Date(snapshot?.now||Date.now())))
const greeting=hour<12?"Good morning":hour<18?"Good afternoon":"Good evening"
const state=snapshot?.state||"checking"
const count=snapshot?.count??0,completed=snapshot?.completed??0,remaining=snapshot?.remaining??0
const welcome=state==="after"?"Great work today, "+coachName+"!":state==="during"?"Keep it going, "+coachName+"!":greeting+", "+coachName+"!"
const supporting=state==="after"?"Rest, recover and come back stronger.":state==="during"?"Every session makes a difference.":"Another day to make your clients stronger."
const GreetingIcon=state==="after"||hour>=18&&state!=="during"?Moon:state==="during"||hour>=12?Sun:Sunrise
const monthBookings=bookings.filter(b=>day(b.start_at).startsWith(month))
const approved=conductions.filter(c=>c.session_date.startsWith(month)&&c.status==="approved")
const id=coach.username?.toLowerCase()==="coachnate" ? "CoachNate" : "C"+(coach.username?.match(/^coach(\d+)$/i)?.[1]||"0").padStart(4,"0")
return <div className="w-full min-w-0"><section aria-label="Daily welcome" className="pb-5">
 <div className="flex items-start justify-between gap-4">
  <div className="min-w-0"><p className="text-xs font-bold uppercase tracking-widest text-orange-300">{new Intl.DateTimeFormat("en-PH",{timeZone:"Asia/Manila",dateStyle:"full"}).format(new Date(snapshot?.now||Date.now()))}</p><h1 className="mt-2 break-words text-2xl font-black md:text-3xl">{welcome}</h1><p className="mt-2 text-sm text-white/55">{supporting}</p></div>
  <GreetingIcon size={32} className="shrink-0 text-orange-400" aria-hidden="true"/>
 </div>
 {state==="review"?<p className="mt-3 text-sm text-amber-200">Attendance needs review before you begin another day.</p>:state!=="checking"&&<div className="mt-4 rounded-xl border border-white/10 bg-[#1c1c1c] p-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold">{state==="before"?(count?count+" training session"+(count===1?"":"s")+" scheduled today.":"No confirmed training sessions today."):state==="after"?completed+" session"+(completed===1?"":"s")+" completed today.":completed+" of "+count+" sessions completed today."}</p><span className={"text-xs font-bold "+(state==="during"||state==="after"?"text-emerald-300":"text-white/50")}>{state==="during"?"On duty":state==="after"?"Clocked out":"Before work"}</span></div>{state==="during"&&count>0&&<div role="progressbar" aria-label="Daily session progress" aria-valuemin={0} aria-valuemax={count} aria-valuenow={completed} className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-orange-500" style={{width:(100*completed/count)+"%"}}/></div>}{state==="after"&&remaining>0&&<p className="mt-2 text-xs text-amber-200">{remaining} confirmed session(s) still need attention.</p>}</div>}
 </section><div className="overflow-hidden rounded-[26px] border border-[#30394a] bg-[#121212] shadow-2xl"><div className="p-4 md:p-6">
<CoachNotifications/>
<details id="coach-day-routine" className="mb-5 rounded-xl border border-white/10 bg-[#171717] p-3 [&_section]:mb-0 [&_section]:mt-3"><summary className="cursor-pointer text-sm font-bold">Daily attendance · Start / End My Day</summary><CoachDayRoutine bookings={bookings} shifts={shifts} onPunch={onPunch} punchBusy={punchBusy} refreshing={refreshing} onSnapshot={setSnapshot}/></details>
<section className="flex flex-col gap-4 sm:flex-row sm:items-center"><div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border-[3px] border-[#ff7a1a] bg-[#25324a] text-2xl font-black text-orange-300">{coach.display_name.slice(0,1)}</div><div className="flex-1"><h2 className="text-2xl font-black">{coach.display_name} <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs text-emerald-300">Active</span></h2><div className="mt-4 flex justify-between text-xs uppercase text-white/50"><span>Monthly Session Progress</span><span>{approved.length} of {monthBookings.length} sessions</span></div><div className="mt-2 h-2 rounded-full bg-[#243246]"><div className="h-2 rounded-full bg-gradient-to-r from-emerald-500 to-amber-400" style={{width:monthBookings.length?Math.min(100,100*approved.length/monthBookings.length)+"%":"0%"}}/></div><p className="mt-2 text-xs text-white/50">Approved conductions / assigned bookings</p></div></section>
<section className="mt-6 rounded-[22px] bg-[#1c1c1c] p-6 text-center"><p className="text-xs font-bold uppercase tracking-widest text-emerald-400">Coach ID</p><p className="mt-1 text-5xl font-black">{id}</p><p className="mt-2 flex justify-center gap-2 text-white/60"><MapPin size={18} className="text-orange-500"/>{coach.allowedBranches?.length ? coach.allowedBranches.join(" · ") : coach.branch}</p><div className="mt-5 flex flex-wrap justify-center gap-3 text-xs"><span className="rounded-full bg-emerald-500/15 p-3 text-emerald-300">Coach: Strength &amp; Conditioning</span></div></section>
<CoachDailySessionCarousel bookings={bookings}/>
<div className="mt-5"><Link href="/coach/clients" className="inline-flex rounded-xl border border-white/15 px-4 py-3 text-sm font-bold text-orange-300">View my clients →</Link></div>
<CoachActivityPanel/>

</div></div></div>
}
