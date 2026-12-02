import {redirect} from "next/navigation"
import {getStaffAccess} from "@/lib/staff-access-server"
import {AdminPaymentFollowupMonitor} from "@/components/bearfit/CoachPaymentReminders"
export default async function FollowupPage(){
 const {role}=await getStaffAccess()
 if(role!=="admin")redirect("/staff/payments")
 return <AdminPaymentFollowupMonitor/>
}
