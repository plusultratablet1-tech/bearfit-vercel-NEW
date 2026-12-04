"use client"

import { useEffect, useState } from "react"
import { getPortalGreeting, portalGreetingName, type PortalRole } from "@/lib/portal-greeting"

export default function PortalGreeting({ name, role }: { name?: string | null; role: PortalRole }) {
  // Use a stable server/initial client render to avoid hydration mismatches.
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => {
    const refresh = () => setNow(new Date())
    refresh()
    const interval = window.setInterval(refresh, 30_000)
    window.addEventListener("focus", refresh)
    document.addEventListener("visibilitychange", refresh)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener("focus", refresh)
      document.removeEventListener("visibilitychange", refresh)
    }
  }, [])
  const content = now ? getPortalGreeting(now, role) : null
  return (
    <div className="min-w-0">
      {content && <p className="mb-1 text-[11px] font-bold uppercase tracking-widest text-orange-300">{content.date}</p>}
      <h1 className="break-words text-2xl font-medium text-white/75 md:text-3xl">
        {content?.greeting ?? "Welcome"}, <span className="font-extrabold text-white">{portalGreetingName(name, role)}</span>!
      </h1>
      {content && <p className="mt-2 text-sm leading-relaxed text-white/65">{content.message}</p>}
    </div>
  )
}
