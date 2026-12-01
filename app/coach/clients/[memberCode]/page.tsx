import {notFound,redirect} from "next/navigation"
import {createClient} from "@/lib/supabase/server"
import CoachClientProfile from "../../CoachClientProfile"
export default async function ClientProfilePage({params}:{params:Promise<{memberCode:string}>}){
 const {memberCode}=await params
 if(!/^M[0-9]{3,12}$/i.test(memberCode))notFound()
 const db=await createClient()
 const {data:{user}}=await db.auth.getUser()
 if(!user)redirect("/login")
 const {data:profile}=await db.from("profiles").select("role").eq("id",user.id).maybeSingle()
 if(profile?.role!=="coach")redirect("/launch")
 return <CoachClientProfile memberCode={memberCode.toUpperCase()}/>
}
