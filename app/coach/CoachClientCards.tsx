"use client"
import {useEffect,useState} from "react"
import Link from "next/link"
import {Search,CalendarPlus,ChevronDown,Users} from "lucide-react"
import {createClient} from "@/lib/supabase/client"

type Card={
 member_name:string;member_code:string;package_name:string;branch?:string
 total_sessions:number;sessions_used:number;sessions_left:number
 last_sessions:string[];membership_status?:string;balance_verified?:boolean;assignment_source?:string
}
type Booking={member_code:string;start_at:string;status:string;session_label?:string|null;session_type?:string}
type Payment={member_code:string;payment_status:string;has_verified_payment:boolean}
type Filter="All Clients"|"Active"|"Renewal Soon"|"Inactive"|"This Week"|"Today"|"Upcoming"
const FILTERS:Filter[]=["All Clients","Active","Renewal Soon","Inactive","This Week","Today","Upcoming"]
const db=createClient()
function manilaDay(value:string|Date){
 const date=value instanceof Date?value:new Date(value)
 if(Number.isNaN(date.getTime()))return ""
 const parts=new Intl.DateTimeFormat("en-US",{timeZone:"Asia/Manila",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(date)
 const get=(type:string)=>parts.find(part=>part.type===type)?.value||""
 return get("year")+"-"+get("month")+"-"+get("day")
}
function weekBounds(today:string){
 const date=new Date(today+"T12:00:00Z")
 const offset=(date.getUTCDay()+6)%7
 date.setUTCDate(date.getUTCDate()-offset)
 const monday=date.toISOString().slice(0,10)
 date.setUTCDate(date.getUTCDate()+6)
 return {start:monday,end:date.toISOString().slice(0,10)}
}
function sessionLabel(value:string){
 const date=new Date(value+"T12:00:00Z")
 return Number.isNaN(date.getTime())?value:new Intl.DateTimeFormat("en-PH",{timeZone:"Asia/Manila",month:"short",day:"numeric",year:"numeric"}).format(date)
}
const bookingLabel=(value:string)=>{
 const date=new Date(value)
 return Number.isNaN(date.getTime())?"Date not recorded":new Intl.DateTimeFormat("en-PH",{timeZone:"Asia/Manila",dateStyle:"medium",timeStyle:"short"}).format(date)
}
const isActive=(c:Card)=>c.membership_status?.toLowerCase()==="active"
const renewalSoon=(c:Card)=>isActive(c)&&c.sessions_left>=0&&c.sessions_left<=2
export default function CoachClientCards({bookings=[],scheduleLoading=false}:{bookings?:Booking[];scheduleLoading?:boolean}){
 const [cards,setCards]=useState<Card[]>([]),[payments,setPayments]=useState<Record<string,Payment>>({})
 const [loading,setLoading]=useState(true),[error,setError]=useState(""),[paymentError,setPaymentError]=useState(false)
 const [filter,setFilter]=useState<Filter>("All Clients"),[query,setQuery]=useState(""),[visibleCount,setVisibleCount]=useState(9)
 const [version,setVersion]=useState(0)
 useEffect(()=>{
  let mounted=true
  setLoading(true);setError("");setPaymentError(false)
  void Promise.all([db.rpc("coach_client_cards"),db.rpc("coach_payment_tracking_overview")]).then(([roster,payment])=>{
   if(!mounted)return
   if(roster.error){setError(roster.error.message);setCards([])}else setCards(Array.isArray(roster.data)?roster.data as Card[]:[])
   if(payment.error){setPaymentError(true);setPayments({})}
   else{
    const list=(payment.data as {clients?:Payment[]}|null)?.clients
    setPayments(Object.fromEntries((Array.isArray(list)?list:[]).map(c=>[c.member_code,c])))
   }
  }).catch(()=>{if(mounted){setError("Could not load client records.");setCards([]);setPayments({})}}).finally(()=>{if(mounted)setLoading(false)})
  return()=>{mounted=false}
 },[version])
 const now=Date.now(),today=manilaDay(new Date()),{start:weekStart,end:weekEnd}=weekBounds(today)
 const booked=new Set(bookings.filter(b=>{
  const date=manilaDay(b.start_at)
  if(!date)return false
  if(filter==="Today")return date===today&&["confirmed","completed","no_show"].includes(b.status)
  if(filter==="This Week")return date>=weekStart&&date<=weekEnd&&["confirmed","completed","no_show"].includes(b.status)
  if(filter==="Upcoming")return b.status==="confirmed"&&Date.parse(b.start_at)>now
  return false
 }).map(b=>b.member_code))
 const filtered=cards.filter(c=>{
  const matches=(c.member_name+" "+c.member_code+" "+(c.branch||"")).toLowerCase().includes(query.trim().toLowerCase())
  return matches&&(filter==="All Clients"||filter==="Active"&&isActive(c)||filter==="Inactive"&&Boolean(c.membership_status)&&!isActive(c)||filter==="Renewal Soon"&&renewalSoon(c)||["Today","This Week","Upcoming"].includes(filter)&&booked.has(c.member_code))
 })
 const visible=filtered.slice(0,visibleCount)
 return <section className="rounded-[26px] border border-white/10 bg-[#121212] p-4 md:p-6">
  <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-widest text-orange-300">Coach operations</p><h2 className="mt-2 text-3xl font-black">My Clients</h2><p className="mt-2 text-sm text-white/55">Your assigned clients and recorded package balances.</p></div><button type="button" disabled={loading} onClick={()=>setVersion(v=>v+1)} className="rounded-xl border border-white/15 px-4 py-3 text-xs font-bold disabled:opacity-50">Refresh clients</button></div>
  <div className="mt-5 grid grid-cols-3 gap-2">{[[cards.length,"Assigned"],[cards.filter(isActive).length,"Active"],[cards.filter(renewalSoon).length,"Renewal soon"]].map(([count,label])=><div key={label} className="rounded-2xl bg-[#242424] p-3 text-center"><p className="text-2xl font-black">{loading||error?"—":count}</p><p className="mt-1 text-xs text-white/55">{label}</p></div>)}</div>
  <label className="mt-5 flex items-center gap-3 rounded-xl border border-white/10 bg-[#242424] px-4 py-3"><Search size={18} className="shrink-0 text-white/50"/><input aria-label="Search clients" placeholder="Search client name or ID" value={query} onChange={e=>{setQuery(e.target.value);setVisibleCount(9)}} className="min-w-0 flex-1 bg-transparent text-sm outline-none"/></label>
  <div role="group" aria-label="Filter clients" className="mt-4 flex flex-wrap gap-2">{FILTERS.map(option=><button key={option} type="button" aria-pressed={filter===option} onClick={()=>{setFilter(option);setVisibleCount(9)}} className={"rounded-full px-3 py-2 text-xs font-semibold "+(filter===option?"bg-orange-500 text-white":"border border-white/15 text-white/65")}>{option}</button>)}</div>
  {loading?<p role="status" className="mt-5 rounded-2xl bg-[#242424] p-5 text-sm text-white/60">Loading assigned clients…</p>:error?<p role="alert" className="mt-5 text-sm text-red-300">{error}</p>:scheduleLoading&&["Today","This Week","Upcoming"].includes(filter)?<p className="mt-5 text-sm text-white/60">Loading booking schedule…</p>:visible.length===0?<p className="mt-5 rounded-2xl bg-[#242424] p-5 text-sm text-white/60">{cards.length===0?"No real clients assigned to your coach account.":"No clients match these filters."}</p>:
  <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">{visible.map(c=>{
   const remaining=c.sessions_left,total=c.total_sessions,used=c.sessions_used
   const progress=total>0?Math.max(0,Math.min(100,remaining/total*100)):0
   const p=payments[c.member_code]
   const upcoming=bookings.filter(b=>b.member_code===c.member_code&&b.status==="confirmed"&&Date.parse(b.start_at)>now).sort((a,b)=>Date.parse(a.start_at)-Date.parse(b.start_at))
   const href="/coach/schedule?client="+encodeURIComponent(c.member_code)+"#coach-book-session"
   return <article key={c.member_code} className="min-w-0 rounded-[20px] bg-[#242424] p-4">
    <div className="flex items-start gap-3"><div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#363636] font-black text-orange-300">{c.member_name.slice(0,1).toUpperCase()}</div><div className="min-w-0 flex-1"><h3 className="break-words font-black">{c.member_name}</h3><p className="mt-1 text-xs text-orange-300">{c.member_code} · {c.package_name||"Package not recorded"}</p></div></div>
    <p className="mt-3 text-xs text-white/55">{c.branch||"Branch not recorded"} · {c.membership_status?.replaceAll("_"," ")||"Membership not recorded"}</p>
    <div className="mt-4 flex items-end justify-between gap-2"><span className="text-xs text-white/65">Remaining sessions</span><strong className={renewalSoon(c)?"text-orange-300":"text-emerald-300"}>{remaining} / {total}</strong></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10"><div className={"h-full rounded-full "+(renewalSoon(c)?"bg-orange-500":"bg-emerald-500")} style={{width:progress+"%"}}/></div>
    <p className="mt-2 text-xs text-white/55">Used: {used}</p>
    {renewalSoon(c)&&<p className="mt-2 text-xs font-semibold text-orange-300">Renewal reminder · {remaining===0?"No sessions remaining":remaining+" session(s) left"}</p>}
    {c.balance_verified===false&&<p className="mt-2 text-xs text-amber-200">Legacy balance — no active package cycle</p>}
    <div className="mt-3 rounded-xl border border-white/10 p-3"><p className="text-xs text-white/50">Next session</p><p className="mt-1 text-sm">{scheduleLoading?"Loading…":upcoming[0]?bookingLabel(upcoming[0].start_at):"No upcoming confirmed session"}</p></div>
    <Link href={href} className="mt-4 flex items-center justify-center gap-2 rounded-xl bg-orange-500 px-3 py-3 text-sm font-bold"><CalendarPlus size={16}/>Book Session</Link>
    <details className="mt-2 rounded-xl border border-white/15 p-3"><summary className="flex cursor-pointer items-center justify-between text-sm font-bold">View Client <ChevronDown size={16}/></summary>
     <div className="mt-4 space-y-3 text-sm"><div><p className="text-xs font-bold uppercase text-white/45">Recent training history</p>{c.last_sessions?.length?<ul className="mt-2 space-y-1">{c.last_sessions.map(d=><li key={d}>{sessionLabel(d)}</li>)}</ul>:<p className="mt-2 text-xs text-white/55">No linked session dates recorded.</p>}</div>
     <div className="border-t border-white/10 pt-3"><p className="text-xs font-bold uppercase text-white/45">Upcoming confirmed sessions</p>{upcoming.length?upcoming.map((b,i)=><p key={b.start_at+":"+i} className="mt-2 text-xs">{bookingLabel(b.start_at)} · {b.session_label||b.session_type||"Training"}</p>):<p className="mt-2 text-xs text-white/55">{scheduleLoading?"Loading…":"None scheduled"}</p>}</div>
     <div className="border-t border-white/10 pt-3"><p className="text-xs font-bold uppercase text-white/45">Payment status · view only</p><p className="mt-2 text-orange-300">{paymentError?"Payment status unavailable":p?.payment_status||"Not recorded"}</p>{!paymentError&&p&&!p.has_verified_payment&&<p className="mt-1 text-xs text-white/55">No verified payment record. This does not establish an amount owed.</p>}<Link href="/coach/payments" className="mt-2 inline-block text-xs font-bold text-orange-300">View Payments →</Link></div></div>
    </details>
   </article>
  })}</div>}
  {!loading&&!error&&filtered.length>0&&<div className="mt-4 flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-white/50">Showing {visible.length} of {filtered.length} clients</p>{visible.length<filtered.length&&<button type="button" onClick={()=>setVisibleCount(n=>n+9)} className="rounded-xl border border-orange-500/30 px-4 py-3 text-sm font-bold text-orange-300">Show more</button>}</div>}
 </section>
}
