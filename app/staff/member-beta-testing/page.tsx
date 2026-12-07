import {redirect} from "next/navigation"
import {getStaffAccess} from "@/lib/staff-access-server"
import {AdminMemberBetaMonitor} from "@/components/bearfit/MemberBetaTesting"
export default async function AdminMemberBetaPage(){
 const {role}=await getStaffAccess()
 if(role!=="admin")redirect("/staff/schedule")
 return <AdminMemberBetaMonitor/>
}
