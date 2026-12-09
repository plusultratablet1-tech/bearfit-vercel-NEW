"use client"

import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { useState, type ReactNode } from "react"
import {
  Menu,
  X,
  CalendarDays,
  LayoutDashboard,
  ClipboardList,
  ClipboardCheck,
  CreditCard,
  Gift,
  LogOut,
  Package,
  ScanLine,
  ShieldCheck,
  UsersRound,
  UserRound,
  TicketCheck,
} from "lucide-react"
import { createClient } from "@/lib/supabase/client"

const supabase = createClient()

const navItems = [
  { label: "Home", icon: LayoutDashboard, href: "/staff/home" },
  { label: "Reconcile", icon: ClipboardCheck, href: "/staff/reconciliation" },
  { label: "Schedule", icon: CalendarDays, href: "/staff/schedule" },
  { label: "Coaches", icon: ClipboardList, href: "/staff/coaches" },
  { label: "Check-In", icon: ScanLine, href: "/staff/checkin" },
  { label: "Members", icon: UsersRound, href: "/staff/members" },
  { label: "Guest Passes", icon: TicketCheck, href: "/staff/guests" },
  { label: "Payments", icon: CreditCard, href: "/staff/payments" },
  { label: "Packages", icon: Package, href: "/staff/packages" },
  { label: "Rewards", icon: Gift, href: "/staff/rewards" },
  { label: "Profile", icon: UserRound, href: "/staff/profile" },
]

type Props = {
  role: "staff" | "admin"
  children: ReactNode
}

export default function StaffPersistentShell({ role, children }: Props) {
  const activePath = usePathname()
  const router=useRouter()
  const [moreOpen,setMoreOpen]=useState(false)
  // Preload likely next tabs, then expand to any destination on user intent.
  // Access to all prefetched routes is still enforced server-side.

  const handleSignOut = async () => {
    await supabase.auth.signOut()
    window.location.href = "/welcome"
  }

  const roleLabel = role === "admin" ? "Admin" : "Staff"
  const visibleNavItems=role==="admin"?navItems:navItems.filter(item=>item.href!=="/staff/home"&&item.href!=="/staff/reconciliation"&&item.href!=="/staff/profile")

  const primaryPaths=["/staff/home","/staff/schedule","/staff/members","/staff/payments"]
  const mobileItems=role==="admin"?visibleNavItems.filter(item=>primaryPaths.includes(item.href)).sort((a,b)=>primaryPaths.indexOf(a.href)-primaryPaths.indexOf(b.href)):visibleNavItems
  const moreItems=visibleNavItems.filter(item=>!primaryPaths.includes(item.href))
  const groups=[{title:"",paths:["/staff/home"]},{title:"Operations",paths:["/staff/schedule","/staff/checkin","/staff/coaches"]},{title:"Client management",paths:["/staff/members","/staff/packages","/staff/guests","/staff/rewards"]},{title:"Financial management",paths:["/staff/payments","/staff/reconciliation"]},{title:"Account",paths:["/staff/profile"]}]
  const desktopGroups=role==="admin"?groups.map(g=>({...g,items:g.paths.map(path=>visibleNavItems.find(item=>item.href===path)).filter((item):item is typeof navItems[number]=>Boolean(item))})):[{title:"",items:visibleNavItems}]
  const moreActive=moreItems.some(item=>activePath===item.href||activePath.startsWith(item.href+"/"))

  return (
    <main className="min-h-screen bg-[#020b1c] text-white">
      <div className="flex min-h-screen">
        <aside className="hidden w-[230px] shrink-0 flex-col border-r border-white/10 bg-[#020817] lg:flex">
          <div className="p-5">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#1f2c45] text-xs font-extrabold text-[#ff7a1a]">
                BF
              </div>
              <div>
                <p className="text-lg font-extrabold tracking-wide">BEARFIT</p>
                <p className="text-[11px] font-medium text-orange-300">Better fitness.</p>
              </div>
            </div>
            <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-[#ff7a1a]/30 bg-[#ff7a1a]/15 px-3 py-1.5 text-xs font-semibold text-[#ff9b54]">
              <ShieldCheck size={14} />
              {roleLabel}
            </div>
          </div>

          <nav className="flex-1 space-y-2 border-t border-white/10 px-3 py-4">
            {desktopGroups.map(group=><div key={group.title} className="space-y-1">{group.title&&<p className="px-4 pb-1 pt-3 text-[10px] font-bold uppercase tracking-wider text-white/45">{group.title}</p>}{group.items.map((item) => {
              const Icon = item.icon
              const active = activePath === item.href || activePath.startsWith(item.href + "/")

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={item.href==="/staff/home" || item.href==="/staff/schedule" || item.href==="/staff/members" ? true : undefined}
                  onPointerEnter={()=>router.prefetch(item.href)}
                  onFocus={()=>router.prefetch(item.href)}
                  onTouchStart={()=>router.prefetch(item.href)}
                  className={`flex items-center gap-3 rounded-xl px-4 py-3.5 text-sm transition ${
                    active
                      ? "bg-[#ff7a1a] font-semibold text-white shadow-lg shadow-orange-950/30"
                      : "text-white/75 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  <Icon size={18} />
                  <span className="font-medium">{item.label}</span>
                </Link>
              )
            })}</div>)}
          </nav>

          <div className="space-y-1 border-t border-white/10 p-3">
            <button
              type="button"
              onClick={handleSignOut}
              className="flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-sm text-white/75 transition hover:bg-white/5"
            >
              <LogOut size={17} /> Sign out
            </button>
          </div>
        </aside>

        <section className="min-w-0 flex-1">
          <header className="sticky top-0 z-40 border-b border-white/10 bg-[#07101f]/90 px-4 py-3 backdrop-blur-xl lg:hidden">
            <div className="mx-auto flex max-w-lg items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1f2c45] text-xs font-extrabold text-[#ff7a1a]">
                  BF
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-extrabold tracking-wide">BEARFIT</p>
                  <p className="text-[11px] font-semibold text-[#ff9b54]">{roleLabel} Portal</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {role==="admin"&&<Link href="/staff/profile" aria-label="My Admin Profile"
                  className="rounded-xl bg-white/5 p-2.5 text-white/70 active:bg-white/10">
                  <UserRound size={18} />
                </Link>}
                <button
                  type="button"
                  onClick={handleSignOut}
                  aria-label="Sign out"
                  className="rounded-xl bg-white/5 p-2.5 text-white/60 active:bg-white/10"
                >
                  <LogOut size={18} />
                </button>
              </div>
            </div>
          </header>

          {children}
        </section>

        {role==="admin"&&moreOpen&&<div className="fixed inset-0 z-[60] lg:hidden" role="dialog" aria-modal="true" aria-label="More admin workspaces">
          <button className="absolute inset-0 bg-black/65" aria-label="Close menu" onClick={()=>setMoreOpen(false)}/>
          <div className="absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto rounded-t-3xl border border-white/15 bg-[#07101f] p-5 pb-[max(24px,env(safe-area-inset-bottom))]">
            <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-bold">More workspaces</h2><button autoFocus aria-label="Close menu" onClick={()=>setMoreOpen(false)} className="rounded-lg p-2"><X size={20}/></button></div>
            <div className="grid grid-cols-2 gap-2">{moreItems.map(item=>{const Icon=item.icon;return <Link key={item.href} href={item.href} onClick={()=>setMoreOpen(false)} className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-4 text-sm"><Icon size={18} className="text-orange-300"/>{item.label}</Link>})}</div>
          </div>
        </div>}
        <nav
          aria-label={`${roleLabel} app navigation`}
          className="fixed inset-x-0 bottom-0 z-50 border-t border-white/10 bg-[#07101f]/95 px-2 pt-2 backdrop-blur-xl lg:hidden"
          style={{ paddingBottom: "max(env(safe-area-inset-bottom), 10px)" }}
        >
          <div className={role==="admin"?"mx-auto flex max-w-lg gap-1":"mx-auto flex max-w-lg gap-1 overflow-x-auto"}>
            {mobileItems.map((item) => {
              const Icon = item.icon
              const active = activePath === item.href || activePath.startsWith(item.href + "/")

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={item.href==="/staff/home" || item.href==="/staff/schedule" || item.href==="/staff/members" ? true : undefined}
                  onPointerEnter={()=>router.prefetch(item.href)}
                  onFocus={()=>router.prefetch(item.href)}
                  onTouchStart={()=>router.prefetch(item.href)}
                  className={`flex min-h-14 ${role==="admin"?"min-w-0":"min-w-[65px]"} flex-1 flex-col items-center justify-center gap-1 rounded-2xl px-1 py-2 text-[10px] font-semibold transition ${
                    active ? "bg-[#ff7a1a] text-white" : "text-white/55 active:bg-white/10 active:text-white"
                  }`}
                >
                  <Icon size={18} />
                  <span>{item.label}</span>
                </Link>
              )
            })}
            {role==="admin"&&<button type="button" aria-expanded={moreOpen} onClick={()=>setMoreOpen(true)} className={`flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-2xl px-1 py-2 text-[10px] font-semibold ${moreActive?"bg-[#ff7a1a] text-white":"text-white/55"}`}><Menu size={18}/><span>More</span></button>}
          </div>
        </nav>
      </div>
    </main>
  )
}
