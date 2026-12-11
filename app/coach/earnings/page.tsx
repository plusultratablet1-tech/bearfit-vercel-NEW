import {redirect} from "next/navigation"
import {createClient} from "@/lib/supabase/server"
import PayrollWorkspace from "@/components/bearfit/PayrollWorkspace"
export default async function EarningsPage(){
 const db=await createClient()
 const {data:{user}}=await db.auth.getUser()
 if(!user)redirect("/login")
 const {data:p}=await db.from("profiles").select("role").eq("id",user.id).maybeSingle()
 if(p?.role!=="coach")redirect("/launch")
 return <PayrollWorkspace/>
}
