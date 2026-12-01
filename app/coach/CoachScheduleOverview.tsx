"use client"
import {useEffect,useRef,useState,type ReactNode} from "react"
import {createClient} from "@/lib/supabase/client"
import {CalendarDays,Clock3,Users,CheckCircle2,AlertTriangle,ChevronLeft,ChevronRight} from "lucide-react"
type Booking={id:string;start_at:string;end_at:string;status:string;member_name:string;member_code:string;session_label:string|null;session_type:string;branch:string;coach_response:string|null;coach_reason:string|null}
type Request={id:string;start_at:string;status:string;member_name:string;member_code:string;session_label:string|null;session_type:string;coach_response:string|null;coach_reason:string|null}
type Overview={bookings:Booking[];requests:Request[]}
type Shift={id:string;starts_at:string;ends_at:string;response:string;clock_in_at:string|null;clock_out_at:string|null}
const db=createClient()
const box="rounded-[24px] border border-white/10 bg-[#171717] p-5 md:p-6"
// Schedule dates may be absent on unconfirmed Admin booking requests.
 // Never pass an invalid Date to Intl: its RangeError previously crashed this tab.
const ph=(s:string|null|undefined)=>{
 if(!s)return "—"
 const value=new Date(s)
 return Number.isNaN(value.getTime())?"—":new Intl.DateTimeFormat("en-PH",{timeZone:"Asia/Manila",dateStyle:"medium",timeStyle:"short"}).format(value)
}
function localDay(s:string|null|undefined){
 if(!s)return ""
 const value=new Date(s)
 if(Number.isNaN(value.getTime()))return ""
 const p=new Intl.DateTimeFormat("en-US",{timeZone:"Asia/Manila",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(value)
 const v=(x:string)=>p.find(a=>a.type===x)?.value||""
 return v("year")+"-"+v("month")+"-"+v("day")
}
function addDays(s:string,n:number){
 const d=new Date(s+"T12:00:00Z")
 if(Number.isNaN(d.getTime()))return s
 d.setUTCDate(d.getUTCDate()+n)
 return d.toISOString().slice(0,10)
}
function monday(s:string){const d=new Date(s+"T12:00:00Z");const dow=d.getUTCDay();return Number.isNaN(d.getTime())?s:addDays(s,-((dow+6)%7))}
function calendarLabel(s:string){
 const value=new Date(s+"T12:00:00Z")
 return Number.isNaN(value.getTime())?"—":new Intl.DateTimeFormat("en-PH",{timeZone:"Asia/Manila",month:"short",day:"numeric",year:"numeric"}).format(value)
}
export default function CoachScheduleOverview({shifts,onRefresh,onPunch,punchBusy,planner}:{planner?:ReactNode;shifts:Shift[];onRefresh:()=>Promise<void>;onPunch:(id:string,action:"in"|"out",fix:{latitude:number;longitude:number;accuracy:number;observedAt:string})=>Promise<boolean>;punchBusy:boolean}){
 const [data,setData]=useState<Overview>({bookings:[],requests:[]}),[loading,setLoading]=useState(true),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState<string|null>(null),[reason,setReason]=useState<Record<string,string>>({}),[week,setWeek]=useState(()=>monday(localDay(new Date().toISOString()))),[selected,setSelected]=useState(()=>localDay(new Date().toISOString()))
 const [now,setNow]=useState(()=>Date.now())
 const [attendanceLoaded,setAttendanceLoaded]=useState(false)
 const [arrivalsLoaded,setArrivalsLoaded]=useState(false)
 const loadSequence=useRef(0)
 const [revisedTimes,setRevisedTimes]=useState<Record<string,string>>({})
 const [clockDialog,setClockDialog]=useState<{shiftId:string;action:"in"|"out"}|null>(null)
 const [clientFinal,setClientFinal]=useState<Record<string,boolean>>({})
 const [clientArrivals,setClientArrivals]=useState<Record<string,string>>({})
 const [gpsEnabled,setGpsEnabled]=useState(false)
 const [openWeek,setOpenWeek]=useState<{enabled:boolean;clock_in_at:string|null;clock_out_at:string|null;blocking_clock_in_at?:string|null}>({enabled:false,clock_in_at:null,clock_out_at:null})
 async function loadOpenWeek(){const {data,error}=await db.rpc("coach_open_gps_status");if(data&&!error)setOpenWeek(data);setAttendanceLoaded(!error)}
 useEffect(()=>{void loadOpenWeek()},[])
 useEffect(()=>{void db.rpc("coach_gps_attendance_status").then(({data})=>setGpsEnabled(Boolean(data?.enabled)))},[])
 const [clockError,setClockError]=useState("")
 const [clockSubmitting,setClockSubmitting]=useState(false)
 async function load(silent=false){
   const sequence=++loadSequence.current
   const [r,finals,arrivals]=await Promise.all([
      db.rpc("coach_schedule_overview"),
      db.rpc("coach_final_booking_confirmation_status"),
      db.rpc("coach_training_arrival_status")
   ])
   if(sequence!==loadSequence.current)return
   if(r.error)setError(r.error.message)
   else{setData(r.data as Overview);if(!silent)setError(finals.error?.message??arrivals.error?.message??"")}
   if(finals.error)setClientFinal({})
   else setClientFinal((finals.data??{}) as Record<string,boolean>)
   setArrivalsLoaded(!arrivals.error)
   if(arrivals.error){setClientArrivals({});if(!silent)setError(arrivals.error.message)}
   else setClientArrivals((arrivals.data??{}) as Record<string,string>)
   setLoading(false)
 }
 useEffect(()=>{void load();return()=>{loadSequence.current++}},[])
 useEffect(()=>{
   const timer=window.setInterval(()=>setNow(Date.now()),1000)
   return()=>window.clearInterval(timer)
 },[])
 useEffect(()=>{
   if(loading||busy!==null||clockSubmitting||punchBusy)return
   const timer=window.setInterval(()=>{if(document.visibilityState==="visible")void load(true)},30000)
   function refreshOnReturn(){if(document.visibilityState==="visible")void load(true)}
   document.addEventListener("visibilitychange",refreshOnReturn)
   return()=>{window.clearInterval(timer);document.removeEventListener("visibilitychange",refreshOnReturn)}
 },[loading,busy,clockSubmitting,punchBusy])
 const today=localDay(new Date(now).toISOString())
 const bookings=data.bookings||[],requests=data.requests||[]
 const todays=bookings.filter(b=>localDay(b.start_at)===today)
 const completed=todays.filter(b=>b.status==="completed")
 const pending=todays.filter(b=>b.status==="confirmed"&&!b.coach_response).length+requests.filter(b=>!b.coach_response).length+shifts.filter(s=>localDay(s.starts_at)===today&&s.response==="pending").length
 const upcoming=bookings.filter(b=>Date.parse(b.start_at)>Date.now()&&b.status==="confirmed").sort((a,b)=>Date.parse(a.start_at)-Date.parse(b.start_at))
 const days=Array.from({length:7},(_,i)=>addDays(week,i))
 const dayList=bookings.filter(b=>localDay(b.start_at)===selected).sort((a,b)=>Date.parse(a.start_at)-Date.parse(b.start_at)||a.member_name.localeCompare(b.member_name))
 const shiftList=shifts.filter(s=>localDay(s.starts_at)===selected)
 const currentShift=shifts.find(v=>v.clock_in_at&&!v.clock_out_at)
  || shifts.find(v=>localDay(v.starts_at)===today&&v.clock_out_at)
  || shifts.find(v=>localDay(v.starts_at)===today)
 const attendance=openWeek.enabled?openWeek:currentShift
 const overdueClockIn=Boolean(openWeek.blocking_clock_in_at&&localDay(openWeek.blocking_clock_in_at)!==today)
 const clockAction=attendance?.clock_in_at?"out":"in"
 const clockTime=(timestamp:string|null|undefined)=>{
   if(!timestamp)return ""
   const value=new Date(timestamp)
   return Number.isNaN(value.getTime())?"—":new Intl.DateTimeFormat("en-PH",{timeZone:"Asia/Manila",hour:"numeric",minute:"2-digit",hour12:true}).format(value)
 }
 function openClockDialog(){
   if(overdueClockIn||(!openWeek.enabled&&!currentShift)||attendance?.clock_out_at||punchBusy)return

   setClockError("")
   setClockDialog({shiftId:openWeek.enabled?"OPEN_WEEK":currentShift!.id,action:clockAction})
 }
 async function submitClock(){
   if(!clockDialog||clockSubmitting)return
   if(!navigator.geolocation){setClockError("This browser does not support location.");return}
   setClockSubmitting(true);setClockError("")
   try{
     const position=await new Promise<GeolocationPosition>((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:true,timeout:15000,maximumAge:0}))
     const ok=await onPunch(clockDialog.shiftId,clockDialog.action,{latitude:position.coords.latitude,longitude:position.coords.longitude,accuracy:position.coords.accuracy,observedAt:new Date(position.timestamp).toISOString()})
     if(ok){setClockDialog(null);await loadOpenWeek()}else setClockError("GPS attendance was not recorded. Check the error displayed on this page.")
   }catch(e){setClockError(e instanceof Error?e.message:"GPS location unavailable.")}
   finally{setClockSubmitting(false)}
 }
  const start=calendarLabel(week),end=calendarLabel(addDays(week,6))
 async function reportNoShow(b:Booking){
   const note=(reason[b.id]??"").trim()
   if(note.length<8){setError("Enter a factual absence report of at least 8 characters. No session is deducted by a coach.");return}
   if(!window.confirm("Submit this attendance report to BearFit Admin? It will NOT deduct a client session."))return
   setBusy(b.id);setError("");setNotice("")
   const {error:e}=await db.rpc("staff_report_no_show",{p_booking_id:b.id,p_notes:note})
   setBusy(null)
   if(e){setError(e.message);return}
   setNotice("Attendance report sent to Admin for review. No session was deducted.")
   await load()
 }
 const canComplete=(b:Booking)=>arrivalsLoaded&&b.status==="confirmed"&&Boolean(clientArrivals[b.id])&&
    now>=Date.parse(b.start_at)+20*60000&&
    now<=Date.parse(b.end_at)+3*3600000
 async function completeSession(b:Booking){
   if(!canComplete(b)||busy!==null)return
   loadSequence.current++
   setBusy(b.id);setError("");setNotice("")
   const {data,error:e}=await db.rpc("coach_complete_checkedin_booking",{p_booking_id:b.id})
   setBusy(null)
   if(e){setError(e.message);return}
   const status=(data as {status?:string}|null)?.status
   setNotice(status==="already_completed"?"This session was already recorded. No additional deduction.":"Session completed with verified member check-in. One session recorded; coach payroll awaits Admin review.")
   await load()
   await onRefresh()
 }
 const canReportNoShow=(b:Booking)=>arrivalsLoaded&&b.status==="confirmed"&&!clientArrivals[b.id]&&Boolean(b.end_at)&&Date.parse(b.end_at)<=now
 async function respond(id:string,response:"available"|"conflict"|"cancel_requested"){if(response!=="available"&&(reason[id]||"").trim().length<5){setError("Please enter a reason or alternative time of at least 5 characters.");return}setBusy(id);setError("");setNotice("");const r=await db.rpc("coach_schedule_respond",{p_booking_id:id,p_response:response,p_reason:reason[id]||null});setBusy(null);if(r.error)setError(r.error.message);else{setNotice("Response saved for Admin review. Official booking status unchanged.");await load();await onRefresh()}}
 async function decideRequest(id:string,action:"confirm"|"reschedule"|"decline"){
   if(busy!==null)return
   let revised:string|null=null
   if(action==="reschedule"){
     const value=revisedTimes[id]
     if(!value){setError("Choose a revised date and time (Philippines).");return}
     const parsed=new Date(value+":00+08:00")
     if(Number.isNaN(parsed.getTime())){setError("Choose a valid date and time.");return}
     revised=parsed.toISOString()
   }
   if(action==="decline"&&(reason[id]||"").trim().length<5){setError("Enter a decline reason of at least 5 characters.");return}
   if(action==="decline"&&!window.confirm("Decline this request? No session will be deducted."))return
   if(action==="reschedule"&&!window.confirm("Confirm the revised schedule? The member must acknowledge the new time."))return
   setBusy(id);setError("");setNotice("")
   try{
     const {error:e}=await db.rpc("coach_decide_session_request",{p_booking_id:id,p_action:action,p_new_start_at:revised,p_reason:reason[id]||null})
     if(e){setError(e.message);return}
     setNotice(action==="decline"?"Request declined. No session deducted.":action==="reschedule"?"Revised schedule confirmed. Member acknowledgment required.":"Session confirmed. Member and Admin records updated.")
     await load();await onRefresh()
   }catch(e){setError(e instanceof Error?e.message:"Unable to update request.")}
   finally{setBusy(null)}
 }
 const confirmedToday=todays.filter(b=>b.status==="confirmed").sort((a,b)=>Date.parse(a.start_at)-Date.parse(b.start_at)||a.member_name.localeCompare(b.member_name))
 const nextBooking=confirmedToday.find(canComplete)
   ||confirmedToday.find(b=>Boolean(clientArrivals[b.id])&&now<=Date.parse(b.end_at)+3*3600000)
   ||confirmedToday.find(b=>now<Date.parse(b.end_at))
   ||confirmedToday[0]
 const onDuty=Boolean(attendance?.clock_in_at&&!attendance.clock_out_at&&!overdueClockIn)
 const dayClosed=Boolean(attendance?.clock_out_at)
 const nextTitle=loading||!attendanceLoaded?"Checking your schedule…":overdueClockIn?"Attendance review required":dayClosed?"Working day completed":!onDuty?"Clock in to begin your day":nextBooking?!arrivalsLoaded?"Attendance status unavailable":canComplete(nextBooking)?"Ready to complete":clientArrivals[nextBooking.id]?now>Date.parse(nextBooking.end_at)+3*3600000?"Completion window closed":"Member checked in":now>=Date.parse(nextBooking.end_at)?"Attendance needs review":now<Date.parse(nextBooking.start_at)?"Your next session":"Awaiting member check-in":requests.length?"Review session requests":"You're up to date"
 const nextDescription=loading||!attendanceLoaded?"Loading coach attendance and session records.":overdueClockIn?"Resolve the previous open clock-in with Admin before starting another.":dayClosed?"Clock-out recorded. Review your sessions and activity below.":!onDuty?"Use the GPS clock-in above when you arrive at the gym.":nextBooking?!arrivalsLoaded?"Refresh attendance in the session details before making attendance decisions.":canComplete(nextBooking)?"Complete after training is finished. One session is recorded.":clientArrivals[nextBooking.id]?now>Date.parse(nextBooking.end_at)+3*3600000?"Ask Admin to review this session.":now<Date.parse(nextBooking.start_at)+20*60000?"Completion becomes available 20 minutes after the scheduled start.":"Review verified attendance.":now>=Date.parse(nextBooking.end_at)?"No verified arrival recorded. Review the session before reporting an absence.":"Ask the member to use I'm Here when they arrive.":requests.length?"Confirm, reschedule or decline pending client requests.":"Book another session or clock out when your work is finished."
 function focusBooking(b:Booking){
   setWeek(monday(today));setSelected(today)
   window.requestAnimationFrame(()=>window.requestAnimationFrame(()=>{
     const target=document.getElementById("coach-booking-"+b.id)
     target?.scrollIntoView({behavior:"auto",block:"start"})
     target?.focus({preventScroll:true})
   }))
 }
 return <div className="space-y-5">
 <div className="flex flex-col gap-4 border-b border-white/10 pb-5 xl:flex-row xl:items-start xl:justify-between">
 <div><p className="text-xs font-black uppercase tracking-[.22em] text-orange-300">Coach Operations · Admin-connected</p><h1 className="mt-2 text-3xl font-black">My Schedule</h1><p className="mt-2 text-sm text-white/50">Coach & Admin-connected schedule · Philippines time</p></div>
 <div id="coach-attendance" className="flex shrink-0 flex-col items-start gap-1.5 xl:items-end">
  {openWeek.enabled&&<p className="text-xs text-orange-300">Open GPS testing · Nov 9–15 · Admin review required</p>}
  {!gpsEnabled&&<p className="text-xs text-amber-200">GPS branch setup required</p>}
  {overdueClockIn&&<p role="alert" className="max-w-sm text-sm font-semibold text-amber-300">Previous clock-in remains open ({ph(openWeek.blocking_clock_in_at)}). Admin must review and correct its actual clock-out time before a new clock-in.</p>}
  {!overdueClockIn&&attendance?.clock_in_at&&<span className="text-xs font-medium text-emerald-300">Clocked in: {clockTime(attendance.clock_in_at)}</span>}
  {attendance?.clock_out_at&&<span className="text-xs font-medium text-white/55">Clocked out: {clockTime(attendance.clock_out_at)}</span>}
  {overdueClockIn
   ?<span className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-5 py-3 text-sm font-bold text-amber-200">Attendance review required</span>
   :attendance?.clock_out_at
   ?<span className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-5 py-3 text-sm font-bold text-emerald-300">Shift completed</span>
   :<button type="button" onClick={openClockDialog} disabled={(!openWeek.enabled&&!currentShift)||punchBusy||!gpsEnabled}
       title={!openWeek.enabled&&!currentShift?"Admin must assign a shift before you can clock in.":!gpsEnabled?"Admin must enable this branch GPS attendance.":undefined}
       className="rounded-xl bg-orange-500 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-orange-950/20 disabled:cursor-not-allowed disabled:opacity-40">
        {attendance?.clock_in_at?"Clock Out":"Clock In"}
     </button>}
 </div>
 </div>
 {error&&<p role="alert" className="rounded-xl border border-red-400/30 bg-red-500/10 p-4 text-sm text-red-200">{error}</p>}
 {notice&&<p role="status" className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-4 text-sm text-emerald-200">{notice}</p>}
 <section className="overflow-hidden rounded-[26px] border border-[#30394a] bg-[#121212] p-4 md:p-6">
  <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{[[CalendarDays,"Today's sessions",loading?"—":todays.length],[CheckCircle2,"Completed today",loading?"—":completed.length],[AlertTriangle,"Pending response",loading?"—":pending],[Clock3,"Next session",loading?"—":upcoming[0]?new Intl.DateTimeFormat("en-PH",{timeZone:"Asia/Manila",hour:"numeric",minute:"2-digit"}).format(new Date(upcoming[0].start_at)):"—"]].map(([Icon,label,value],i)=>{const Glyph=Icon as typeof CalendarDays;return <div key={i} className="rounded-[20px] bg-[#242424] p-4"><Glyph size={20} className="text-orange-400"/><p className="mt-3 text-xs text-white/55">{label as string}</p><p className="mt-2 text-2xl font-black">{value as string|number}</p></div>})}</div>
  <div className="mt-4 rounded-[20px] border border-orange-500/30 bg-[#242424] p-4 md:p-5">
   <p className="text-[11px] font-extrabold uppercase tracking-[.18em] text-orange-300">Next action</p>
   <h2 className="mt-1 text-xl font-black">{nextTitle}</h2>
   {onDuty&&!loading&&attendanceLoaded&&nextBooking&&<p className="mt-2 text-sm font-semibold">{nextBooking.member_name} · {ph(nextBooking.start_at)} · {nextBooking.branch}</p>}
   <p className="mt-2 text-sm text-white/65">{nextDescription}</p>
   {onDuty&&!loading&&attendanceLoaded&&nextBooking&&<div className="mt-3 flex flex-wrap gap-2">
    {canComplete(nextBooking)&&<button type="button" disabled={busy!==null} onClick={()=>void completeSession(nextBooking)} className="rounded-xl bg-orange-500 px-4 py-3 text-sm font-bold disabled:opacity-40">{busy===nextBooking.id?"Recording…":"Complete Session"}</button>}
    <button type="button" onClick={()=>focusBooking(nextBooking)} className="rounded-xl border border-white/20 px-4 py-3 text-sm font-bold">View session details</button>
   </div>}
   {onDuty&&!loading&&attendanceLoaded&&!nextBooking&&requests.length>0&&<a href="#coach-session-requests" className="mt-3 inline-flex rounded-xl bg-orange-500 px-4 py-3 text-sm font-bold">Review requests ({requests.length})</a>}
  </div>
  <section id="coach-session-requests" className="mt-7 scroll-mt-6 rounded-[24px] border border-white/10 bg-[#171717] p-4 md:p-5">
   <div className="flex items-start justify-between gap-3">
    <div><p className="text-[11px] font-extrabold uppercase tracking-[.18em] text-orange-300">Requires your attention</p><h2 className="mt-1 text-xl font-black">Session Requests</h2><p className="mt-1 text-xs text-white/55">Confirm, reschedule or decline your client requests. Admin receives the record.</p></div>
    <span className="rounded-full bg-orange-500/15 px-3 py-2 text-sm font-bold text-orange-300" aria-label="Pending session requests">{requests.length}</span>
   </div>
   <div className="mt-4 grid grid-cols-3 gap-2">
    {[[requests.length,"Pending requests"],[todays.filter(b=>b.status==="confirmed").length,"Confirmed today"],[completed.length,"Completed today"]].map(([value,label])=><div key={label} className="min-w-0 rounded-2xl bg-[#242424] p-3 text-center"><p className="text-xl font-black tabular-nums">{loading?"—":value}</p><p className="mt-1 text-[10px] text-white/55 sm:text-xs">{label}</p></div>)}
   </div>
   <details open={requests.length>0} className="mt-4">
    <summary className="cursor-pointer rounded-xl border border-white/10 px-3 py-3 text-sm font-bold">Pending requests ({requests.length})</summary>
    {loading?<p className="mt-3 text-sm text-white/55">Loading session requests…</p>:requests.length===0?<p className="mt-3 rounded-xl bg-[#242424] p-4 text-sm text-white/55">No pending requests for this coach.</p>:
    [...requests].sort((a,b)=>Number(Boolean(a.coach_response))-Number(Boolean(b.coach_response))||Date.parse(a.start_at)-Date.parse(b.start_at)).map(r=><article key={r.id} className="mt-3 rounded-2xl border border-white/10 bg-[#242424] p-4">
     <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-black">{r.member_name}</p><p className="mt-1 text-xs text-orange-300">{r.member_code} · {r.session_label||r.session_type}</p></div><span className="rounded-full bg-white/10 px-3 py-1 text-[11px] font-semibold text-white/75">{"Pending decision"}</span></div>
     <p className="mt-3 flex items-center gap-2 text-sm text-white/70"><Clock3 size={16} className="shrink-0 text-orange-400"/>{ph(r.start_at)}</p>
     {r.coach_reason&&<p className="mt-2 break-words text-xs text-white/60">Saved note: {r.coach_reason}</p>}
     <div className="mt-4 grid gap-2 sm:grid-cols-2">
      <button type="button" disabled={busy!==null} onClick={()=>void decideRequest(r.id,"confirm")} className="rounded-xl bg-orange-500 px-3 py-3 text-sm font-bold disabled:opacity-40">{busy===r.id?"Saving…":"Confirm Session"}</button>
      <details className="rounded-xl border border-white/20 p-3">
       <summary className="cursor-pointer text-sm font-bold">Reschedule</summary>
       <label className="mt-3 block text-xs text-white/55">New date and time (PH)<input type="datetime-local" value={revisedTimes[r.id]||""} onChange={e=>setRevisedTimes(v=>({...v,[r.id]:e.target.value}))} className="mt-2 block w-full rounded-lg bg-[#161616] p-2 text-sm text-white"/></label>
       <button type="button" disabled={busy!==null} onClick={()=>void decideRequest(r.id,"reschedule")} className="mt-3 w-full rounded-lg bg-orange-500 p-2 text-xs font-bold disabled:opacity-40">Confirm revised schedule</button>
      </details>
     </div>
     <details className="mt-3 rounded-xl border border-white/10 p-3"><summary className="cursor-pointer text-sm font-semibold text-red-300">Decline request</summary>
      <label className="mt-3 block text-xs text-white/55">Reason (required)<textarea maxLength={300} value={reason[r.id]||""} onChange={e=>setReason(v=>({...v,[r.id]:e.target.value}))} className="mt-2 block w-full rounded-lg bg-[#161616] p-3 text-sm text-white"/></label>
      <button type="button" disabled={busy!==null} onClick={()=>void decideRequest(r.id,"decline")} className="mt-2 rounded-lg border border-red-400/40 px-3 py-2 text-xs font-bold text-red-300 disabled:opacity-40">Decline</button>
     </details>
     <p className="mt-2 text-[11px] text-white/50">No session deducted by confirming or rescheduling. Revised times require member acknowledgment.</p>
    </article>)}
   </details>
  </section>
  <section id="coach-daily-sessions" className="mt-7 scroll-mt-6"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-widest text-orange-300">Weekly Calendar</p><h2 className="mt-1 text-xl font-black">Assigned shifts & client sessions</h2></div><div className="flex items-center gap-2"><button aria-label="Previous week" onClick={()=>{setWeek(addDays(week,-7));setSelected(addDays(week,-7))}} className="rounded-xl border border-white/15 p-2"><ChevronLeft size={19}/></button><span className="text-xs text-white/65">{start} – {end}</span><button aria-label="Next week" onClick={()=>{setWeek(addDays(week,7));setSelected(addDays(week,7))}} className="rounded-xl border border-white/15 p-2"><ChevronRight size={19}/></button><button onClick={()=>{setWeek(monday(today));setSelected(today)}} className="rounded-xl bg-orange-500 px-3 py-2 text-xs font-bold">Today</button></div></div>
  <div className="mt-4 grid grid-cols-7 gap-1.5">{days.map(day=><button key={day} onClick={()=>setSelected(day)} aria-pressed={selected===day} className={"min-h-24 rounded-xl border p-2 text-center "+(selected===day?"border-orange-500 bg-orange-500/15":"border-white/10 bg-[#242424]")}><p className="text-[10px] text-white/50">{new Intl.DateTimeFormat("en-PH",{weekday:"short",timeZone:"UTC"}).format(new Date(day+"T12:00:00Z"))}</p><p className="mt-1 font-black">{day.slice(-2)}</p><p className="mt-2 text-[10px] text-orange-300">{bookings.filter(b=>localDay(b.start_at)===day).length} session(s)</p><p className="text-[10px] text-emerald-300">{shifts.filter(s=>localDay(s.starts_at)===day).length} shift(s)</p></button>)}</div>
  <div className="mt-4 rounded-2xl bg-[#202020] p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold">{selected} · Daily view</h3><button type="button" disabled={busy!==null} onClick={()=>void load()} className="rounded-full border border-white/15 px-3 py-2 text-xs font-bold text-white/75 disabled:opacity-40">Refresh attendance</button></div>{dayList.length===0&&shiftList.length===0&&<p className="mt-3 text-sm text-white/50">No sessions or shifts assigned for this day.</p>}{dayList.map(b=><div key={b.id} id={"coach-booking-"+b.id} tabIndex={-1} className="mt-3 scroll-mt-6 rounded-xl border border-white/10 p-3 focus:outline-orange-400"><p className="font-semibold">{b.member_name} · {b.member_code}</p><p className="mt-1 text-xs text-white/60">{ph(b.start_at)} · {b.session_label||b.session_type} · {b.status}</p>{b.coach_response&&<p className="mt-1 text-xs text-orange-300">Coach response: {b.coach_response}</p>}
   {clientArrivals[b.id]&&<p className="mt-2 text-xs font-semibold text-emerald-300">Member checked in at {clientArrivals[b.id]} (PH)</p>}
   {b.status==="confirmed"&&<p className={"mt-2 text-xs font-semibold "+(clientFinal[b.id]?"text-emerald-300":"text-amber-200")}>
     {clientFinal[b.id]?"Member confirmed FINAL schedule":"Awaiting client final schedule acknowledgment — remind member"}
   </p>}
   {b.status==="confirmed"&&<div className="mt-3">
     <button type="button" disabled={busy!==null||!canComplete(b)} onClick={()=>void completeSession(b)}
       className="w-full rounded-xl bg-white px-4 py-3 text-sm font-black text-[#171717] disabled:cursor-not-allowed disabled:opacity-40">
       {busy===b.id?"Recording…":"Complete Session"}
     </button>
     {!clientArrivals[b.id]&&<p className="mt-2 text-xs text-amber-200">{arrivalsLoaded?"Awaiting member's verified I'm Here check-in. Missing arrival? Ask Admin to review.":"Attendance status unavailable. Refresh attendance before proceeding."}</p>}
     {clientArrivals[b.id]&&!canComplete(b)&&<p className="mt-2 text-xs text-white/50">{now>Date.parse(b.end_at)+3*3600000?"Completion window closed. Ask Admin to review.":"Completion opens 20 minutes after the scheduled start."}</p>}
   </div>}
   {b.status==="completed"&&<p className="mt-3 text-xs font-semibold text-emerald-300">Session completed · package record updated</p>}
   {b.status==="confirmed"&&<details className="mt-3 rounded-lg border border-white/10 p-3"><summary className="cursor-pointer text-xs font-bold text-white/70">Booking options</summary><div className="mt-3 flex flex-wrap gap-2"><button disabled={busy!==null||b.status!=="confirmed"} onClick={()=>void respond(b.id,"available")} className="rounded-lg bg-orange-500 px-3 py-2 text-xs font-bold disabled:opacity-40">I'm available</button><button disabled={busy!==null||b.status!=="confirmed"} onClick={()=>void respond(b.id,"cancel_requested")} className="rounded-lg border border-white/20 px-3 py-2 text-xs disabled:opacity-40">Request cancellation</button></div><input aria-label={"Reason for "+b.member_name} placeholder="Reason for conflict/cancellation" maxLength={300} value={reason[b.id]||""} onChange={e=>setReason(v=>({...v,[b.id]:e.target.value}))} className="mt-3 w-full rounded-lg border border-white/10 bg-[#161616] px-3 py-2 text-sm"/></details>}
 {canReportNoShow(b)&&<div className="mt-3 rounded-lg border border-amber-500/20 bg-amber-500/5 p-3">
  <p className="text-xs text-amber-100">Client did not attend? Report evidence to Admin. Coaches cannot deduct sessions.</p>
  <input aria-label={"Absence evidence for "+b.member_name} placeholder="Attendance facts / attempted contact (8+ characters)" maxLength={1200}
   value={reason[b.id]??""} onChange={e=>setReason(v=>({...v,[b.id]:e.target.value}))}
   className="mt-2 w-full rounded-lg border border-white/10 bg-[#161616] px-3 py-2 text-sm"/>
  <button disabled={busy!==null} onClick={()=>void reportNoShow(b)}
   className="mt-2 rounded-lg border border-amber-500/30 px-3 py-2 text-xs font-bold text-amber-200 disabled:opacity-50">Report no-show to Admin</button>
 </div>}</div>)}{shiftList.map(s=><p key={s.id} className="mt-2 rounded-lg border border-white/10 p-3 text-sm">Shift: {ph(s.starts_at)} – {ph(s.ends_at)} · {s.response}</p>)}</div></section>
  {planner&&<div className="mt-7">{planner}</div>}

 </section>
 {clockDialog&&<div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-4" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget&&!clockSubmitting)setClockDialog(null)}}>
  <div role="dialog" aria-modal="true" aria-labelledby="coach-clock-dialog-title" className="w-full max-w-sm rounded-[24px] border border-white/15 bg-[#171717] p-6 shadow-2xl">
    <h2 id="coach-clock-dialog-title" className="text-xl font-black">{clockDialog.action==="in"?"Clock In":"Clock Out"}</h2>
    <p className="mt-2 text-sm text-white/55">Verify your location at the gym. Exact coordinates are not stored.</p>
    {clockError&&<p role="alert" className="mt-3 text-sm text-red-300">{clockError}</p>}
    <div className="mt-5 flex gap-2"><button type="button" disabled={clockSubmitting||punchBusy} onClick={()=>void submitClock()} className="flex-1 rounded-xl bg-orange-500 px-4 py-3 text-sm font-bold disabled:opacity-40">{clockSubmitting?"Checking GPS…":clockDialog.action==="in"?"Verify GPS & Clock In":"Verify GPS & Clock Out"}</button><button type="button" disabled={clockSubmitting} onClick={()=>{setClockDialog(null);setClockError("")}} className="rounded-xl border border-white/15 px-4 py-3 text-sm">Cancel</button></div>
  </div>
 </div>}
 </div>
}
