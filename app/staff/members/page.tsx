import {getStaffAccess} from "@/lib/staff-access-server"
import StaffMembersPageClient, { type MemberDirectoryItem } from "./StaffMembersPageClient"

export default async function StaffMembersPage({searchParams}:{searchParams:Promise<{branch?:string;view?:string;scope?:string;readiness?:string}>}) {
  const params=await searchParams
  const {supabase,role}=await getStaffAccess()

  const { data, error } = await supabase
    .from("members")
    .select(
      "id,user_id,member_code,membership_id,name,full_name,email,phone,branch,coach_name,package_name,package_type,status,membership_status,total_sessions,sessions_used,sessions_left,remaining_sessions,payment_status,last_paid_at,last_paid_amount,total_paid,join_date,is_demo",
    )
    .order("full_name", { ascending: true })

  const cycles=role==="admin"?await supabase.from("member_package_cycles").select("member_id").limit(1000):null
  const cycleIds=cycles&&!cycles.error&&(cycles.data?.length??0)<1000?[...new Set((cycles.data??[]).map(c=>c.member_id))]:null

  return (
    <StaffMembersPageClient
      key={JSON.stringify([params.branch,params.view,params.scope,params.readiness])}
      role={role}
      initialBranch={params.branch}
      initialView={params.view}
      initialScope={params.scope}
      initialReadiness={params.readiness}
      cycleMemberIds={cycleIds}
      initialMembers={(data ?? []) as MemberDirectoryItem[]}
      loadError={error?.message ?? null}
    />
  )
}
