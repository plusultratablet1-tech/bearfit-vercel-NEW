"use client"
import {useCallback,useEffect,useRef,useState} from "react"
import {Clock3,ShieldCheck,CheckCircle2,LogOut,MapPin,AlertTriangle,RefreshCw} from "lucide-react"
import {createClient} from "@/lib/supabase/client"
import {coachDutyState,manilaDay} from "@/lib/coach-duty-state.mjs"
const db=createClient()
type Shift={id:string;starts_at:string;ends_at:string;branch:string;response:string;clock_in_at:string|null;clock_out_at:string|null}
type Booking={start_at:string;member_code:string;status:string}
type OpenStatus={enabled:boolean;clock_in_at?:string|null;clock_out_at?:string|null;blocking_clock_in_at?:string|null}
type Status={open:OpenStatus;gpsEnabled:boolean}
type Fix={latitude:number;longitude:number;accuracy:number;observedAt:string}
const time=(v:string)=>new Intl.DateTimeFormat("en-PH",{timeZone:"Asia/Manila",hour:"numeric",minute:"2-digit"}).format(new Date(v))
const stamp=(v:string)=>new Intl.DateTimeFormat("en-PH",{timeZone:"Asia/Manila",dateStyle:"medium",timeStyle:"short"}).format(new Date(v))
export default function CoachStartDayCard({branch,allowedBranches,shifts,bookings,ready,punchBusy,onPunch,onRefresh}:{branch:string;allowedBranches?:string[];shifts:Shift[];bookings:Booking[];ready:boolean;punchBusy:boolean;onPunch:(id:string,action:"in"|"out",fix:Fix)=>Promise<boolean>;onRefresh:()=>Promise<void>}){
 const [status,setStatus]=useState<Status|null>(null),[error,setError]=useState(""),[now,setNow]=useState(0),[selected,setSelected]=useState(""),[submitting,setSubmitting]=useState(false),[statusLoading,setStatusLoading]=useState(true)
 const request=useRef(0),inFlight=useRef(false)
 const load=useCallback(async()=>{
  const n=++request.current;setStatusLoading(true);setError("")
  try{const [o,g]=await Promise.all([db.rpc("coach_open_gps_status"),db.rpc("coach_gps_attendance_status")])
   if(n!==request.current)return
   if(o.error||g.error||!o.data||!g.data)throw Error(o.error?.message||g.error?.message||"Could not check attendance status")
   setStatus({open:o.data as OpenStatus,gpsEnabled:Boolean(g.data.enabled)})
  }catch(e){if(n===request.current){setStatus(null);setError(e instanceof Error?e.message:"Attendance status unavailable")}}
  finally{if(n===request.current)setStatusLoading(false)}
 },[])
 useEffect(()=>{
  setNow(Date.now());void load()
  const tick=window.setInterval(()=>setNow(Date.now()),15000)
  const onVisible=()=>{if(document.visibilityState==="visible"&&!inFlight.current){setNow(Date.now());void onRefresh();void load()}}
  document.addEventListener("visibilitychange",onVisible)
  return()=>{request.current++;window.clearInterval(tick);document.removeEventListener("visibilitychange",onVisible)}
 },[load,onRefresh])
 const duty=status&&now?coachDutyState(shifts,status.open,status.gpsEnabled,now,branch,selected):null
 const canAct=Boolean(ready&&duty?.shiftId&&!duty.reason&&!statusLoading&&!submitting&&!punchBusy)
 const clients=ready&&now?new Set(bookings.filter(b=>["confirmed","completed"].includes(b.status)&&manilaDay(b.start_at)===manilaDay(new Date(now))).map(b=>b.member_code)).size:null
 async function act(){
  if(!canAct||!duty||inFlight.current)return
  if(duty.action==="out"&&!window.confirm("Clock out of your recorded shift?"))return
  if(!navigator.geolocation){setError("This browser does not support GPS location.");return}
  inFlight.current=true;setSubmitting(true);setError("")
  try{
   const position=await new Promise<GeolocationPosition>((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:true,timeout:15000,maximumAge:0}))
   const ok=await onPunch(duty.shiftId,duty.action,{latitude:position.coords.latitude,longitude:position.coords.longitude,accuracy:position.coords.accuracy,observedAt:new Date(position.timestamp).toISOString()})
   await load()
   if(!ok)setError("GPS attendance was not recorded. Check the attendance error above and try again.")
  }catch(e){const ge=e as {code?:number;message?:string};setError(ge?.code===1?"Allow precise location in your phone or browser settings, then try again.":ge?.message||"GPS location is unavailable. Try again at your assigned gym.")}
  finally{inFlight.current=false;setSubmitting(false);setNow(Date.now())}
 }
 const on=duty?.status==="on",complete=duty?.status==="completed",review=duty?.status==="review"
 const Icon=review?AlertTriangle:on?ShieldCheck:complete?CheckCircle2:Clock3
 const displayBranch=duty?.shiftId||on||complete?duty?.branch:allowedBranches?.length?allowedBranches.join(" · "):branch
 return <div className="mt-5 rounded-[22px] bg-[#242424] px-4 py-5 text-center md:px-7 md:py-6">
  <Icon size={34} className={"mx-auto "+(on||complete?"text-emerald-300":review?"text-amber-300":"text-white")} aria-hidden="true"/>
  <h2 className="mt-3 text-xl font-black md:text-2xl">{review?"Attendance review required":on?"You're on duty!":complete?"Great work today!":"Ready to start your day?"}</h2>
  <p className="mt-2 text-sm text-white/60">{review?"Ask Management to reconcile the previous clock-in.":on?"Let's make every session count.":complete?"Your recorded shift is complete.":"Your commitment makes a difference in every client's journey."}</p>
  <p className="mt-3 flex items-center justify-center gap-2 text-sm text-white/60"><MapPin size={16} aria-hidden="true"/>{displayBranch||"Branch not recorded"}</p>
  <div className="mx-auto mt-4 grid max-w-xl grid-cols-2 gap-3"><div className="rounded-xl bg-[#191919] p-3"><p className="text-2xl font-black">{clients===null?"—":clients}</p><p className="mt-1 text-xs text-white/55">Today's clients</p></div><div className="rounded-xl bg-[#191919] p-3"><p className={"text-lg font-black "+(on?"text-emerald-300":review?"text-amber-300":"text-white/80")}>{!duty||statusLoading?"Checking…":review?"Needs review":on?"On duty":complete?"Completed":"Off duty"}</p><p className="mt-1 text-xs text-white/55">Attendance status</p></div></div>
  {(duty?.clockIn||duty?.clockOut)&&<p className="mt-3 text-xs text-white/65">{duty.clockIn?"Clocked in: "+(review?stamp(duty.clockIn):time(duty.clockIn)):""}{duty.clockOut?" · Clocked out: "+time(duty.clockOut):""}</p>}
  {duty&&duty.options.length>1&&duty.status==="off"&&!status?.open.enabled&&<label className="mx-auto mt-3 block max-w-xl text-left text-xs text-white/65">Select assigned shift<select className="mt-1 w-full rounded-xl border border-white/15 bg-[#191919] p-3 text-sm" value={selected} onChange={e=>setSelected(e.target.value)} disabled={submitting}><option value="">Choose shift</option>{duty.options.map(s=><option key={s.id} value={s.id}>{s.branch} · {time(s.starts_at)}–{time(s.ends_at)}</option>)}</select></label>}
  <button type="button" disabled={!canAct} onClick={()=>void act()} className={"mx-auto mt-4 flex min-h-[48px] w-full max-w-xl items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-black disabled:cursor-not-allowed disabled:opacity-45 "+(on?"bg-white text-[#121212]":"bg-[#ff7a1a] text-[#121212]")}>{on?<LogOut size={18}/>:<CheckCircle2 size={18}/>} {submitting?"Verifying GPS…":!ready||statusLoading?"Checking attendance…":review?"Attendance review required":complete?"Shift completed":on?"Clock Out":"Clock In · Start My Day"}</button>
  {duty?.reason&&<p className="mx-auto mt-3 max-w-xl text-xs text-amber-200">{duty.reason}</p>}
  {error&&<p role="alert" className="mt-3 text-sm text-red-300">{error}</p>}
  <p className="mx-auto mt-3 max-w-xl text-xs text-white/50">GPS verifies your location when you clock in or out. Exact coordinates are not stored. Attendance is recorded only after server verification.</p>
  <button type="button" disabled={submitting||statusLoading||punchBusy} onClick={()=>{void onRefresh();void load()}} className="mx-auto mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-orange-300 disabled:opacity-50"><RefreshCw size={13}/>Refresh attendance</button>
 </div>
}
