import {redirect} from "next/navigation"
import {getStaffAccess} from "@/lib/staff-access-server"
import {AdminBetaMonitor} from "@/components/bearfit/BetaTesting"
export default async function AdminBetaPage(){
 const {role}=await getStaffAccess()
 if(role!=="admin")redirect("/staff/schedule")
 return <AdminBetaMonitor/>
}
