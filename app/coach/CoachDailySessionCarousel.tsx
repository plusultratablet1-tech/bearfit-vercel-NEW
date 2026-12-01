"use client"

import Link from "next/link"
import {useEffect,useMemo,useRef,useState,type ReactNode} from "react"
import {CalendarDays,ChevronLeft,ChevronRight,Clock3,MapPin} from "lucide-react"
import {displaySessionLabel} from "@/lib/session-taxonomy"

type DailyBooking={id:string;start_at:string;end_at?:string|null;branch?:string|null;session_label:string|null;session_type:string;member_name:string;member_code:string;status:string}
const zone="Asia/Manila"
function day(value:string|number){
 const d=new Date(value)
 if(Number.isNaN(d.getTime()))return ""
 const p=new Intl.DateTimeFormat("en-US",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(d)
 const get=(key:string)=>p.find(part=>part.type===key)?.value||""
 return get("year")+"-"+get("month")+"-"+get("day")
}
function dateTime(value:string){
 return new Intl.DateTimeFormat("en-PH",{timeZone:zone,dateStyle:"medium",timeStyle:"short"}).format(new Date(value))
}
function visualFor(b:DailyBooking){
 const normalized=(b.session_label||"")+" "+b.session_type
 const s=normalized.toLowerCase()
 if(s.includes("pilates"))return {image:"/onboarding/better-function1.jpg",position:"center 38%"}
 if(s.includes("cardio")||s.includes("conditioning"))return {image:"/better-form.png",position:"center 32%"}
 if(s.includes("boxing"))return {image:"/onboarding/better-function.jpg",position:"center 35%"}
 return {image:"/onboarding/better-fintness1.jpg",position:"center 34%"}
}
function labelFor(status:string){
 return status==="confirmed"?"Confirmed":status==="pending"?"Pending approval":status==="completed"?"Completed":status==="no_show"?"No-show":status.replaceAll("_"," ")
}
function Timer({booking,now}:{booking:DailyBooking;now:number}){
 const start=Date.parse(booking.start_at),end=Date.parse(booking.end_at||"")
 const seconds=Math.max(0,Math.floor((start-now)/1000))
 const values=[Math.floor(seconds/86400),Math.floor(seconds%86400/3600),Math.floor(seconds%3600/60),seconds%60]
 const label=booking.status!=="confirmed" ? labelFor(booking.status):now<start?"Starts in":Number.isFinite(end)&&now>end?"Scheduled time ended":"Scheduled time started"
 return <div className="rounded-[22px] border border-white/15 bg-[#111111]/95 p-3 sm:p-4">
  <div className="mb-3 flex items-center justify-between gap-3"><p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-white/55">{label}</p><Clock3 size={15} className="text-[#ff9b54]"/></div>
  {booking.status==="confirmed"&&now<start?<div className="grid grid-cols-2 gap-2">{["Days","Hours","Minutes","Seconds"].map((name,i)=><div key={name} className="rounded-[18px] border border-white/10 bg-[#242424] px-3 py-4 text-center"><p className="text-2xl font-black tabular-nums sm:text-3xl">{String(values[i]).padStart(2,"0")}</p><p className="mt-1 text-[10px] font-bold uppercase tracking-widest text-white/45">{name}</p></div>)}</div>:<p className="py-4 text-center text-sm font-semibold text-white/65">{booking.status==="pending"?"Not a confirmed training session":booking.status==="completed"?"Session recorded":booking.status==="confirmed"?"Check attendance in Schedule":labelFor(booking.status)}</p>}
 </div>
}

export default function CoachDailySessionCarousel<T extends DailyBooking>({bookings,renderActions,showManageLink=true,embedded=false}:{bookings:T[];renderActions?:(booking:T)=>ReactNode;showManageLink?:boolean;embedded?:boolean}){
 const [now,setNow]=useState(()=>Date.now())
 const [index,setIndex]=useState(0)
 const track=useRef<HTMLDivElement>(null)
 useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),1000);return()=>window.clearInterval(timer)},[])
 const today=day(now)
 const sessions=useMemo(()=>bookings.filter(b=>day(b.start_at)===today).sort((a,b)=>Date.parse(a.start_at)-Date.parse(b.start_at)||a.member_name.localeCompare(b.member_name)||a.id.localeCompare(b.id)),[bookings,today])
 const active=Math.min(index,Math.max(0,sessions.length-1))
 function goTo(i:number){
  const next=Math.max(0,Math.min(sessions.length-1,i))
  const element=track.current
  if(!element)return
  setIndex(next)
  const reduce=window.matchMedia("(prefers-reduced-motion: reduce)").matches
  element.scrollTo({left:next*element.clientWidth,behavior:reduce?"auto":"smooth"})
 }
 function syncIndex(){
  const element=track.current
  if(element&&element.clientWidth>0)setIndex(Math.round(element.scrollLeft/element.clientWidth))
 }
 return <section aria-label="Today's client sessions" className={embedded?"mt-5 min-w-0 border-t border-white/10 pt-5":"mt-7 min-w-0"}>
  <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
   <div>{!embedded&&<p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-[#ff8b38]">Daily Schedule</p>}<h2 className={embedded?"text-lg font-extrabold":"mt-1 text-xl font-extrabold md:text-2xl"}>Today's Client Sessions</h2><p className="mt-1 text-xs text-white/55">{!embedded&&<>{new Intl.DateTimeFormat("en-PH",{timeZone:zone,dateStyle:"full"}).format(new Date(now))} · </>}{sessions.length} session{sessions.length===1?"":"s"}</p></div>
   {showManageLink&&<Link href="/coach/schedule" className="rounded-full bg-[#ff7a1a] px-4 py-2 text-xs font-bold text-white hover:bg-[#ff8b38] md:text-sm">Manage Schedule</Link>}
  </div>
  {sessions.length===0?<div className="relative min-h-[260px] overflow-hidden rounded-[24px] border border-white/10 bg-[#191919]"><img src="/better-form.png" alt="" className="absolute inset-0 h-full w-full object-cover opacity-25"/><div className="absolute inset-0 bg-gradient-to-r from-black/95 to-black/45"/><div className="relative flex min-h-[260px] flex-col items-center justify-center px-6 text-center"><CalendarDays size={32} className="text-[#ff7a1a]"/><h3 className="mt-3 text-xl font-bold">No client sessions today</h3><p className="mt-2 text-sm text-white/55">Your assigned bookings will appear here.</p></div></div>:<>
   <div ref={track} onScroll={syncIndex} className="flex w-full min-w-0 snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-[26px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Daily session cards" tabIndex={0}>
   {sessions.map((b,i)=>{
    const visual=visualFor(b)
    return <article key={b.id} aria-label={"Session "+(i+1)+" of "+sessions.length+": "+b.member_name} className="relative min-h-[400px] w-full min-w-0 flex-none snap-start snap-always overflow-hidden rounded-[26px] border border-white/10 bg-black shadow-xl">
     <img src={visual.image} alt="" className="absolute inset-0 h-full w-full object-cover" style={{objectPosition:visual.position}} draggable={false}/>
     <div className="absolute inset-0 bg-gradient-to-r from-black/95 via-black/75 to-black/25 lg:from-black lg:via-black/75 lg:to-black/5"/>
     <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-black/20"/>
     <div className="relative flex min-h-[400px] flex-col justify-between gap-7 p-5 md:p-7 lg:p-8">
      <div className="flex items-center justify-between gap-3"><span className={"rounded-full px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-[0.1em] text-white "+(b.status==="confirmed"?"bg-[#ff7a1a]":b.status==="completed"?"bg-emerald-700":"bg-[#454545]")}>{labelFor(b.status)}</span><span className="rounded-full border border-white/15 bg-black/35 px-3 py-1.5 text-[11px] font-semibold text-white/75">Client {i+1} of {sessions.length}</span></div>
      <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-end">
       <div className="min-w-0"><p className="text-xs font-bold uppercase tracking-[0.18em] text-white/55">Your client</p><h3 className="mt-2 break-words text-4xl font-black leading-[0.95] sm:text-5xl lg:text-4xl">{b.member_name}</h3><p className="mt-3 text-base font-extrabold text-[#ff9b54]">{b.member_code}</p><p className="mt-4 text-xl font-bold">{displaySessionLabel(b.session_label,b.session_type)}</p><div className="mt-4 grid gap-2 text-sm text-white/75 md:text-base">{b.branch&&<span className="inline-flex items-center gap-2"><MapPin size={17} className="shrink-0 text-[#ff7a1a]"/>{b.branch}</span>}<span className="inline-flex items-center gap-2"><Clock3 size={17} className="shrink-0 text-[#ff7a1a]"/>{dateTime(b.start_at)}</span></div></div>
       <div className="min-w-0 xl:w-[270px]"><Timer booking={b} now={now}/>{renderActions?<div className="mt-3 rounded-[20px] border border-white/10 bg-[#111111]/90 p-3">{renderActions(b)}</div>:<Link href={"/coach/schedule#coach-booking-"+encodeURIComponent(b.id)} className="mt-3 flex min-h-12 items-center justify-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-extrabold text-[#202020] hover:bg-white/90">Session details <ChevronRight size={16}/></Link>}</div>
      </div>
     </div>
    </article>
   })}
   </div>
   {sessions.length>1&&<div className="mt-4 flex flex-wrap items-center justify-between gap-3"><button type="button" aria-label="Previous client session" disabled={active===0} onClick={()=>goTo(active-1)} className="rounded-full border border-white/20 p-3 text-white disabled:opacity-30"><ChevronLeft size={20}/></button><div className="flex flex-1 flex-col items-center gap-2"><div className="flex flex-wrap justify-center gap-1">{sessions.map((b,i)=><button key={b.id} type="button" aria-label={"Show client "+(i+1)} aria-current={i===active?"true":undefined} onClick={()=>goTo(i)} className="flex h-8 w-8 items-center justify-center"><span className={"h-2 rounded-full "+(i===active?"w-5 bg-[#ff7a1a]":"w-2 bg-white/30")}/></button>)}</div><p className="text-xs text-white/55">Swipe to view clients · {active+1} / {sessions.length}</p></div><button type="button" aria-label="Next client session" disabled={active===sessions.length-1} onClick={()=>goTo(active+1)} className="rounded-full border border-white/20 p-3 text-white disabled:opacity-30"><ChevronRight size={20}/></button></div>}
  </>}
 </section>
}
