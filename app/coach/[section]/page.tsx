import { notFound, redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import CoachHomeClient from "../CoachHomeClient"

const sections = ["schedule","clients","scan-qr","payments","profile"] as const
type Section = typeof sections[number]

export default async function CoachSectionPage({
  params,searchParams,
}: {
  params: Promise<{section:string}>
  searchParams: Promise<{client?:string|string[]}>
}) {
  const {section}=await params
  if (!sections.includes(section as Section)) notFound()
  const supabase=await createClient()
  const {data:{user}}=await supabase.auth.getUser()
  if (!user) redirect("/login")
  const {data:profile}=await supabase.from("profiles").select("role").eq("id",user.id).maybeSingle()
  if (profile?.role!=="coach") redirect("/launch")
  const {data:coach}=await supabase.from("coaches")
    .select("id,display_name,branch,username,is_active").eq("user_id",user.id).maybeSingle()
  if(section==="scan-qr") redirect("/coach/clients")
  const query=await searchParams
  const requestedClient=typeof query.client==="string"&&/^M[0-9]{3,12}$/i.test(query.client)?query.client.toUpperCase():undefined
  let allowedBranches:string[]|undefined
  if(coach?.username?.toLowerCase()==="coachnate"){
    const {data:grants,error:grantError}=await supabase.from("coach_branch_access").select("branch").eq("coach_id",coach.id)
    if(grantError||!grants||grants.length!==3)throw new Error("CoachNate branch permissions are not ready; contact Admin")
    allowedBranches=[...new Set(grants.map(grant=>grant.branch))]
  }
  return <CoachHomeClient coach={coach?{...coach,allowedBranches}:null} tab={section as "schedule"|"clients"|"payments"|"profile"} initialMemberCode={section==="schedule"?requestedClient:undefined}/>
}
