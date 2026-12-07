import {redirect} from "next/navigation"
import {createClient} from "@/lib/supabase/server"
import {CoachBetaTesting} from "@/components/bearfit/BetaTesting"
export default async function CoachBetaPage(){
 const db=await createClient()
 const {data:{user}}=await db.auth.getUser()
 if(!user)redirect("/login")
 const {data:p}=await db.from("profiles").select("role").eq("id",user.id).maybeSingle()
 if(p?.role!=="coach")redirect("/launch")
 return <CoachBetaTesting full/>
}
