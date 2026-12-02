import {getStaffAccess} from "@/lib/staff-access-server"
import StaffMembersPageClient, { type MemberDirectoryItem } from "./StaffMembersPageClient"

export default async function StaffMembersPage({searchParams}:{searchParams:Promise<{branch?:string;view?:string}>}) {
  const params=await searchParams
  const {supabase,role}=await getStaffAccess()

  const { data, error } = await supabase
    .from("members")
    .select(
      "id,user_id,member_code,membership_id,name,full_name,email,phone,branch,coach_name,package_name,package_type,status,membership_status,total_sessions,sessions_used,sessions_left,payment_status,last_paid_at,last_paid_amount,total_paid,join_date,is_demo",
    )
    .order("full_name", { ascending: true })

  return (
    <StaffMembersPageClient
      key={JSON.stringify([params.branch,params.view])}
      role={role}
      initialBranch={params.branch}
      initialView={params.view}
      initialMembers={(data ?? []) as MemberDirectoryItem[]}
      loadError={error?.message ?? null}
    />
  )
}
