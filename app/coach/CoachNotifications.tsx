"use client"
import {useEffect,useState,useRef} from "react"
import {Bell, BellOff} from "lucide-react"
import {createClient} from "@/lib/supabase/client"

const db=createClient()
const key=process.env.NEXT_PUBLIC_COACH_PUSH_VAPID_PUBLIC_KEY||""
function keyBytes(value:string){const padded=(value+"=".repeat((4-value.length%4)%4)).replace(/-/g,"+").replace(/_/g,"/");return Uint8Array.from(atob(padded),v=>v.charCodeAt(0))}
function supported(){return typeof window!=="undefined"&&"Notification" in window&&"serviceWorker" in navigator&&"PushManager" in window}
async function registration(){const worker=await navigator.serviceWorker.getRegistration("/");if(!worker?.active)throw new Error("Open BearFit again after installation to activate notifications.");return worker}
async function save(sub:PushSubscription){
 const json=sub.toJSON(),keys=json.keys
 if(!keys?.p256dh||!keys.auth)throw new Error("Invalid notification subscription.")
 const {error}=await db.rpc("coach_push_register",{p_endpoint:sub.endpoint,p_p256dh:keys.p256dh,p_auth:keys.auth})
 if(error)throw new Error(error.message)
}
export async function disableCoachNotifications(){
 if(!supported())return
 const worker=await navigator.serviceWorker.getRegistration("/")
 const sub=await worker?.pushManager.getSubscription()
 if(!sub)return
 const {error}=await db.rpc("coach_push_unregister",{p_endpoint:sub.endpoint})
 // Revoke at the browser even if the server is unavailable.
 const removed=await sub.unsubscribe()
 if(error&&!removed)throw new Error("Could not disable notifications.")
}
export default function CoachNotifications(){
 const [state,setState]=useState<"checking"|"unsupported"|"off"|"on"|"unconfigured">("checking")
 const [busy,setBusy]=useState(false),[message,setMessage]=useState("")
 const lock=useRef(false)
 useEffect(()=>{
  let active=true
  async function inspect(){
   if(!supported()){if(active)setState("unsupported");return}
   if(!key){if(active)setState("unconfigured");return}
   try{
    const worker=await navigator.serviceWorker.getRegistration("/")
    const sub=await worker?.pushManager.getSubscription()
    if(sub&&Notification.permission==="granted"){await save(sub);if(active)setState("on")}
    else if(active)setState("off")
   }catch{if(active){setState("off");setMessage("Unable to refresh this device's subscription. Try enabling again.")}}
  }
  void inspect()
  return()=>{active=false}
 },[])
 async function toggle(){
  if(lock.current)return
  lock.current=true;setBusy(true);setMessage("")
  try{
   if(state==="on"){await disableCoachNotifications();setState("off");setMessage("Coach reminders disabled on this device.");return}
   if(!supported()||!key)throw new Error("Phone reminders are not configured.")
   // Request permission directly inside the user's click, especially for iOS.
   if(await Notification.requestPermission()!=="granted")throw new Error("Allow BearFit notifications in your phone settings.")
   const worker=await registration()
   let sub=await worker.pushManager.getSubscription()
   if(!sub)sub=await worker.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:keyBytes(key)})
   try{await save(sub)}catch(e){await sub.unsubscribe();throw e}
   setState("on");setMessage("Phone reminders enabled on this device.")
  }catch(e){setMessage(e instanceof Error?e.message:"Unable to change notification settings.")}
  finally{lock.current=false;setBusy(false)}
 }
 return <section className="mb-3 rounded-xl border border-white/10 bg-[#171717] px-4 py-3" aria-label="Phone reminders">
  <div className="flex items-center justify-between gap-3"><div className="flex items-center gap-2">{state==="on"?<Bell size={18} className="text-orange-300"/>:<BellOff size={18} className="text-white/55"/>}<div><p className="text-sm font-bold">Phone reminders</p><p className="text-xs text-white/55">{state==="on"?"Enabled on this device":state==="checking"?"Checking settings…":state==="unconfigured"?"Coming soon":state==="unsupported"?"Install BearFit on your Home Screen":"Start, sessions, arrivals and end of day"}</p></div></div>{(state==="on"||state==="off")&&<button type="button" disabled={busy} onClick={()=>void toggle()} className="shrink-0 rounded-lg border border-orange-500/50 px-3 py-2 text-xs font-bold text-orange-300 disabled:opacity-40">{busy?"Working…":state==="on"?"Disable":"Enable"}</button>}</div>
  {message&&<p className="mt-2 text-xs text-white/70" role="status">{message}</p>}
 </section>
}
