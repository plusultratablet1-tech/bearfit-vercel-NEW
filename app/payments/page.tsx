import Link from "next/link"
import {getStaffAccess} from "@/lib/staff-access-server"
import PaymentsPageClient, { type PaymentPrefill } from "./PaymentsPageClient"

type PaymentsSearchParams = Promise<Record<string, string | string[] | undefined>>

function stringParam(value: string | string[] | undefined) {
  return typeof value === "string" ? value : undefined
}

export default async function PaymentsPage({ searchParams }: { searchParams: PaymentsSearchParams }) {
  const {role}=await getStaffAccess()

  const params = await searchParams
  const prefill: PaymentPrefill = {
    memberId: stringParam(params.memberId),
    packageCode: stringParam(params.packageCode),
    memberPackageId: stringParam(params.memberPackageId),
    stageKey: stringParam(params.stageKey),
  }

  return <>{role==="admin"&&<div className="mx-auto max-w-7xl px-4 pt-4 md:px-6"><Link href="/staff/payments/followups" className="flex items-center justify-between gap-3 rounded-xl border border-orange-400/25 bg-[#171717] p-4 text-sm font-bold text-orange-300">Coach Payment Follow-ups <span className="text-xs">Review reports →</span></Link></div>}<PaymentsPageClient role={role} prefill={prefill}/></>
}
