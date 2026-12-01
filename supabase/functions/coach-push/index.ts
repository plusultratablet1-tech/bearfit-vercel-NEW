// @ts-nocheck -- This file runs in Supabase Edge (Deno), not Next.js.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const headers = { "Content-Type": "application/json", "Cache-Control": "no-store" };
function response(status: number, payload: Record<string, unknown>) {
  return new Response(JSON.stringify(payload), { status, headers });
}
function allowedEndpoint(value: string) {
  try {
    const u = new URL(value);
    return u.protocol === "https:" && !u.username && !u.password && !u.port &&
      (u.hostname === "fcm.googleapis.com" ||
       u.hostname === "updates.push.services.mozilla.com" ||
       /^(?:[a-z0-9-]+\.)?push\.apple\.com$/.test(u.hostname));
  } catch { return false; }
}
async function secureEqual(a: string, b: string) {
  const enc = new TextEncoder();
  const [left,right] = await Promise.all([crypto.subtle.digest("SHA-256",enc.encode(a)),crypto.subtle.digest("SHA-256",enc.encode(b))]);
  let diff = 0;
  const l = new Uint8Array(left), r = new Uint8Array(right);
  for(let i=0;i<l.length;i++)diff |= l[i]^r[i];
  return diff===0;
}
Deno.serve(async (req) => {
  if(req.method!=="POST")return response(405,{error:"Method not allowed"});
  const secret=Deno.env.get("COACH_PUSH_CRON_SECRET");
  if(!secret || secret.length<32 || !(await secureEqual(req.headers.get("x-coach-push-secret")||"",secret)))return response(401,{error:"Unauthorized"});
  const url=Deno.env.get("SUPABASE_URL"), key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const publicKey=Deno.env.get("COACH_PUSH_VAPID_PUBLIC_KEY"), privateKey=Deno.env.get("COACH_PUSH_VAPID_PRIVATE_KEY");
  if(!url||!key||!publicKey||!privateKey)return response(503,{error:"Push delivery not configured"});
  try { webpush.setVapidDetails("https://bearfit-ph.vercel.app",publicKey,privateKey); }
  catch { return response(503,{error:"Push keys not configured"}); }
  const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await db.rpc("coach_push_claim_due");
  if(error)return response(500,{error:"Unable to claim reminders"});
  const jobs=Array.isArray(data)?data:[];
  let sent=0,expired=0,failed=0;
  const kinds=new Set(["start","upcoming","arrival","end"]);
  // Bound concurrency and never log endpoint URLs, keys, or client records.
  for(let i=0;i<jobs.length;i+=10){
    await Promise.all(jobs.slice(i,i+10).map(async job=>{
      if(!allowedEndpoint(job.endpoint)||!kinds.has(job.kind)){failed++;return;}
      try{
        await webpush.sendNotification({endpoint:job.endpoint,keys:{p256dh:job.p256dh,auth:job.auth_key}},
          JSON.stringify({kind:job.kind,id:job.event_key}),{TTL:job.kind==="end"?900:180,timeout:8000});
        sent++;
      }catch(e){
        if(e?.statusCode===404||e?.statusCode===410){
          const result=await db.rpc("coach_push_forget_expired",{p_id:job.subscription_id});
          if(result.error)failed++;else expired++;
        }else failed++;
      }
    }));
  }
  return response(200,{claimed:jobs.length,sent,expired,failed});
});
