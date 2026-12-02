import {redirect} from "next/navigation"
import {getStaffAccess} from "@/lib/staff-access-server"
import PayrollWorkspace from "@/components/bearfit/PayrollWorkspace"
export default async function PayrollPage(){
 const {role}=await getStaffAccess()
 if(role!=="admin")redirect("/staff/coaches")
 return <PayrollWorkspace admin/>
}
