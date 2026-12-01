"use client"
import {useCallback,useEffect,useState,type FormEvent} from "react"
import Link from "next/link"
import {ArrowLeft,CalendarPlus,RefreshCw} from "lucide-react"
import {createClient} from "@/lib/supabase/client"

const db=createClient()
type Member={name:string;code:string;branch:string;package_name:string|null;membership_status:string|null;status:string|null;joined_at:string|null;assigned_coach:string|null;total_sessions:number|null;sessions_used:number|null;sessions_left:number|null}
type Cycle={id:string;package_name:string;package_code:string;service_category:string;status:string;sessions_total:number;sessions_used:number;sessions_left:number;starts_at:string|null;expires_at:string|null;created_at:string}
type History={id:string;session_date:string;trained_at:string|null;session_label:string|null;sessions_left_after:number|null;source:string}
type Booking={id:string;status:string;branch:string;session_label:string|null;session_type:string;scheduled_at:string|null;end_at:string|null;checked_in_at:string|null;no_show_charged:boolean}
type Note={id:string;note:string;created_at:string}
type Data={member:Member;packages:Cycle[];history:History[];bookings:Booking[];notes:Note[];payment:{status:string;has_verified_payment:boolean;verified_total:number;open_payable:number;payable_count:number}}
type Tab="Overview"|"History"|"Schedule"|"Notes"
const tabs:Tab[]=["Overview","History","Schedule","Notes"]
const panel="rounded-[24px] border border-white/10 bg-[#1c1c1c] p-4 md:p-6"
const date=(s:string|null|undefined,withTime=false)=>{
 if(!s)return "Not recorded"
 const d=new Date(s.length===10?s+"T12:00:00Z":s)
 if(Number.isNaN(d.getTime()))return "Not recorded"
 return new Intl.DateTimeFormat("en-PH",{timeZone:"Asia/Manila",dateStyle:"medium",...(withTime?{timeStyle:"short"}:{})}).format(d)
}
const label=(v:string|null|undefined)=>v?.replaceAll("_"," ")||"Not recorded"
const money=(v:number)=>new Intl.NumberFormat("en-PH",{style:"currency",currency:"PHP"}).format(v)
function Details({rows}:{rows:[string,string|number|null|undefined][]}){
 return <dl className="mt-3 divide-y divide-white/10">{rows.map(([key,value])=><div key={key} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-3 text-sm"><dt className="text-white/55">{key}</dt><dd className="max-w-full break-words text-right font-semibold">{value??"Not recorded"}</dd></div>)}</dl>
}
export default function CoachClientProfile({memberCode}:{memberCode:string}){
 const [data,setData]=useState<Data|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState("")
 const [tab,setTab]=useState<Tab>("Overview"),[draft,setDraft]=useState(""),[saving,setSaving]=useState(false),[noteError,setNoteError]=useState(""),[notice,setNotice]=useState("")
 const [historyLimit,setHistoryLimit]=useState(20),[bookingLimit,setBookingLimit]=useState(20),[noteLimit,setNoteLimit]=useState(20)
 const load=useCallback(async()=>{
  setLoading(true);setError("")
  try{
   const {data:result,error:e}=await db.rpc("coach_client_profile",{p_member_code:memberCode})
   if(e||!result){setData(null);setError(e?.message||"Unable to load this client.")}
   else setData(result as Data)
  }catch{setData(null);setError("Unable to load client records.")}
  finally{setLoading(false)}
 },[memberCode])
 useEffect(()=>{void load()},[load])
 async function saveNote(e:FormEvent){
  e.preventDefault()
  if(saving||!draft.trim())return
  setSaving(true);setNoteError("");setNotice("")
  try{
   const {error:e}=await db.rpc("coach_add_client_training_note",{p_member_code:memberCode,p_note:draft.trim()})
   if(e){setNoteError(e.message);return}
   setDraft("");setNotice("Training note saved.");await load()
  }catch{setNoteError("Unable to save note.")}
  finally{setSaving(false)}
 }
 const m=data?.member,p=data?.payment
 const bookHref="/coach/schedule?client="+encodeURIComponent(memberCode)+"#coach-book-session"
 const total=m?.total_sessions,used=m?.sessions_used,left=m?.sessions_left
 const progress=typeof total==="number"&&total>0&&typeof left==="number"?Math.max(0,Math.min(100,left/total*100)):0
 const activeCycles=(data?.packages||[]).filter(x=>x.status==="active")
 const matching=activeCycles.some(x=>x.sessions_total===total&&x.sessions_used===used&&x.sessions_left===left)
 const displayCycle=activeCycles.length===1?activeCycles[0]:null
 const future=(data?.bookings||[]).filter(b=>["pending","confirmed"].includes(b.status)&&Date.parse(b.scheduled_at||"")>=Date.now()).sort((a,b)=>Date.parse(a.scheduled_at||"")-Date.parse(b.scheduled_at||""))
 const futureIds=new Set(future.map(b=>b.id))
 const past=(data?.bookings||[]).filter(b=>!futureIds.has(b.id))
 return <div className="mx-auto max-w-[1180px] space-y-5 px-4 pb-28 pt-5 md:px-6 lg:px-8 lg:pb-8">
  <div className="flex items-center justify-between gap-3"><Link href="/coach/clients" className="inline-flex items-center gap-2 text-sm font-bold text-orange-300"><ArrowLeft size={18}/>My Clients</Link><button type="button" onClick={()=>void load()} disabled={loading||saving} aria-label="Refresh client profile" className="rounded-xl border border-white/15 p-3 disabled:opacity-40"><RefreshCw size={16}/></button></div>
  {loading&&!data?<p role="status" className={panel}>Loading client profile…</p>:error?<p role="alert" className={panel+" text-red-300"}>{error}</p>:m&&data&&<>
   <header className={panel}><div className="flex items-center gap-4"><div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-[#363636] text-2xl font-black text-orange-300">{m.name.slice(0,1).toUpperCase()}</div><div className="min-w-0"><p className="text-xs font-bold uppercase tracking-widest text-orange-300">Client profile</p><h1 className="mt-1 break-words text-3xl font-black">{m.name}</h1><p className="mt-1 text-sm text-white/60">{m.code} · {m.branch}</p><p className="mt-1 text-xs text-emerald-300">{label(m.membership_status)}</p></div></div>
   <div className="mt-5 rounded-2xl bg-[#242424] p-4"><p className="text-sm font-semibold text-orange-300">Current recorded package · {m.package_name||"Not recorded"}</p><div className="mt-4 grid grid-cols-3 gap-2">{[[total,"Total"],[used,"Used"],[left,"Remaining"]].map(([value,caption])=><div key={caption} className="text-center"><p className={"text-2xl font-black "+(caption==="Remaining"?"text-emerald-300":"")}>{value??"—"}</p><p className="mt-1 text-xs text-white/55">{caption}</p></div>)}</div><div className="mt-4 h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-emerald-500" style={{width:progress+"%"}}/></div>
   {!matching&&<p className="mt-3 text-xs text-amber-200">Profile balance has no matching active package cycle. Do not adjust it without reconciliation.</p>}
   {typeof left==="number"&&left<=2&&<p className="mt-2 text-xs text-orange-300">Renewal reminder · {left} session(s) left</p>}</div>
   <Link href={bookHref} className="mt-4 flex items-center justify-center gap-2 rounded-xl bg-orange-500 px-4 py-3 font-bold"><CalendarPlus size={18}/>Book Session</Link></header>
   <div role="group" aria-label="Client profile sections" className="grid grid-cols-4 gap-2">{tabs.map(t=><button key={t} type="button" aria-pressed={t===tab} onClick={()=>setTab(t)} className={"rounded-xl px-2 py-3 text-xs font-bold sm:text-sm "+(tab===t?"bg-orange-500 text-white":"bg-[#242424] text-white/65")}>{t}</button>)}</div>
   {tab==="Overview"&&<><section className={panel}><h2 className="text-xl font-black">Membership Details</h2><Details rows={[["Member ID",m.code],["Branch",m.branch],["Assigned coach",m.assigned_coach],["Membership",label(m.membership_status)],["Account status",label(m.status)],["Joined",date(m.joined_at)],["Package",m.package_name],["Package start",displayCycle?date(displayCycle.starts_at):"See package records"],["Expiration",displayCycle?date(displayCycle.expires_at):"See package records"]]}/></section>
    <section className={panel}><h2 className="text-xl font-black">Package Records</h2><p className="mt-2 text-xs text-white/55">Separate recorded package cycles; profile balances are not recalculated here.</p>{data.packages.length===0?<p className="mt-3 text-sm text-white/55">No package cycle recorded.</p>:data.packages.map(c=><div key={c.id} className="mt-3 rounded-xl border border-white/10 p-3"><p className="font-bold">{c.package_name} · {label(c.status)}</p><Details rows={[["Total / Used / Left",c.sessions_total+" / "+c.sessions_used+" / "+c.sessions_left],["Start",date(c.starts_at)],["Expiration",date(c.expires_at)]]}/></div>)}</section>
    {p&&<section className={panel}><h2 className="text-xl font-black">Payment status · View only</h2><Details rows={[["Recorded status",label(p.status)],["Verified payments",p.has_verified_payment?money(p.verified_total):"No verified payment entry"],["Admin-set payable",p.payable_count?money(p.open_payable):"Amount due not recorded"]]}/><p className="mt-2 text-xs text-white/55">Missing payment records do not establish an amount owed.</p><Link href="/coach/payments" className="mt-3 inline-flex text-sm font-bold text-orange-300">Open Payments →</Link></section>}</>}
   {tab==="History"&&<section className={panel}><h2 className="text-xl font-black">Training History</h2><p className="mt-2 text-xs text-white/55">Coach-linked session logs and owner-reported historical dates. These may not account for every used package session.</p>{data.history.length===0?<p className="mt-4 text-sm text-white/55">No linked history recorded.</p>:data.history.slice(0,historyLimit).map(h=><article key={h.id} className="mt-3 rounded-xl bg-[#242424] p-4"><p className="font-bold">{date(h.trained_at||h.session_date,Boolean(h.trained_at))}</p><p className="mt-1 text-xs text-white/60">{h.session_label||"Training"} · {h.source==="session_log"?"Session log":"Owner-reported date"}</p><p className="mt-1 text-xs text-white/55">{h.sessions_left_after===null?"Deduction not recorded in this entry":"Recorded remaining after session: "+h.sessions_left_after}</p></article>)}{historyLimit<data.history.length&&<button onClick={()=>setHistoryLimit(n=>n+20)} className="mt-4 rounded-xl border border-white/15 px-4 py-3 text-sm">Show more history</button>}</section>}
   {tab==="Schedule"&&<section className={panel}><h2 className="text-xl font-black">Upcoming Sessions</h2>{!future.length&&<p className="mt-4 text-sm text-white/55">No upcoming pending or confirmed sessions with this coach.</p>}{future.map(b=><BookingCard key={b.id} b={b}/>)}<h3 className="mt-6 text-lg font-black">Previous bookings</h3>{!past.length&&<p className="mt-3 text-sm text-white/55">No previous bookings recorded.</p>}{past.slice(0,bookingLimit).map(b=><BookingCard key={b.id} b={b}/>)}{bookingLimit<past.length&&<button onClick={()=>setBookingLimit(n=>n+20)} className="mt-4 rounded-xl border border-white/15 px-4 py-3 text-sm">Show more bookings</button>}</section>}
   {tab==="Notes"&&<section className={panel}><h2 className="text-xl font-black">Training Notes</h2><p className="mt-2 text-xs text-white/55">Private to your coach account for this client. Record training goals, exercises and progress. Avoid sensitive medical or personal details. Notes do not change package balances.</p><form onSubmit={e=>void saveNote(e)} className="mt-4 space-y-3"><label className="block text-sm font-bold">New training note<textarea required maxLength={2000} value={draft} onChange={e=>setDraft(e.target.value)} rows={5} placeholder="Exercises, progress or next-session goals" className="mt-2 block w-full rounded-xl border border-white/10 bg-[#242424] p-3 text-sm"/></label><p className="text-right text-xs text-white/45">{draft.length}/2000</p>{noteError&&<p role="alert" className="text-sm text-red-300">{noteError}</p>}{notice&&<p role="status" className="text-sm text-emerald-300">{notice}</p>}<button disabled={saving||!draft.trim()} className="rounded-xl bg-orange-500 px-5 py-3 text-sm font-bold disabled:opacity-40">{saving?"Saving…":"Save note"}</button></form>{data.notes.length===0?<p className="mt-5 text-sm text-white/55">No training notes yet.</p>:data.notes.slice(0,noteLimit).map(n=><article key={n.id} className="mt-3 rounded-xl bg-[#242424] p-4"><p className="text-xs text-orange-300">{date(n.created_at,true)}</p><p className="mt-2 whitespace-pre-wrap break-words text-sm">{n.note}</p></article>)}{noteLimit<data.notes.length&&<button onClick={()=>setNoteLimit(n=>n+20)} className="mt-4 rounded-xl border border-white/15 px-4 py-3 text-sm">Show more notes</button>}</section>}
  </>}
 </div>
}
function BookingCard({b}:{b:Booking}){
 return <article className="mt-3 rounded-xl bg-[#242424] p-4"><div className="flex flex-wrap items-center justify-between gap-2"><p className="font-bold">{date(b.scheduled_at,true)}</p><span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-orange-300">{label(b.status)}</span></div><p className="mt-1 text-sm text-white/65">{b.session_label||b.session_type} · {b.branch}</p>{b.checked_in_at&&<p className="mt-2 text-xs text-emerald-300">GPS check-in: {date(b.checked_in_at,true)}</p>}{b.no_show_charged&&<p className="mt-2 text-xs text-amber-200">No-show charge recorded</p>}</article>
}
