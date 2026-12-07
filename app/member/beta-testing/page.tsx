import {redirect} from "next/navigation"
import {createClient} from "@/lib/supabase/server"
import {MemberBetaTesting} from "@/components/bearfit/MemberBetaTesting"
export default async function MemberBetaPage(){
 const db=await createClient()
 const {data:{user}}=await db.auth.getUser()
 if(!user)redirect("/login")
 const {data:p}=await db.from("profiles").select("role").eq("id",user.id).maybeSingle()
 if(p?.role!=="member")redirect("/launch")
 return <MemberBetaTesting full/>
}
