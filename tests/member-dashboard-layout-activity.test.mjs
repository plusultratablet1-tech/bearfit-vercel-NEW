import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
const dashboard = fs.readFileSync("components/bearfit/BearfitDashboardClient.tsx", "utf8")
const account = fs.readFileSync("lib/member-account-server.ts", "utf8")
const login = fs.readFileSync("lib/coach-login.ts", "utf8")
const payments = fs.readFileSync("app/member/payments/MemberPaymentsPageClient.tsx", "utf8")

test("member-facing address is derived without rewriting authentication IDs", () => {
  assert.ok(dashboard.includes("member.member_code.toLowerCase()"))
  assert.ok(dashboard.includes("@members.bearfit.ph"))
  assert.ok(login.includes("friendlyMemberHandle"))
  assert.ok(login.includes("memberAliasEmail(friendlyMemberHandle?.[1] ?? input)"))
  assert.ok(login.includes("members.bearfit.invalid"))
})
test("notice accompanies Welcome; membership is beside confirmed sessions", () => {
  assert.ok(dashboard.includes('lg:grid-cols-[minmax(0,1.45fr)_minmax(280px,1fr)]'))
  assert.ok(dashboard.includes("headerNotice"))
  assert.ok(dashboard.includes("Bring a Friend / Guest Pass"))
  assert.ok(dashboard.includes("xl:grid-cols-[minmax(260px,0.78fr)_minmax(0,1.5fr)]"))
  assert.ok(dashboard.indexOf("Membership ID") < dashboard.indexOf("Upcoming Sessions"))
  assert.ok(dashboard.indexOf("Upcoming Sessions") < dashboard.indexOf("Your Progression"))
})
test("activity filters and controls display genuine scoped session/payment records", () => {
  for (const x of ['role="tablist"',"setActivityTab(tab.id)","visibleActivityItems.map",
    "activityLimit === 3 ? 10 : 3",'"Show 10"','"Payment pending"',
    'href="/member/payments"','href="/member/schedule"']) assert.ok(dashboard.includes(x),x)
  assert.ok(payments.includes("payments.map((payment)"))
  assert.ok(account.includes('.eq("member_id", member.id)'))
  assert.ok(account.includes('.in("status", ["pending", "confirmed"])'))
  assert.ok(dashboard.includes("confirmedBookings[0]"))
})

test("shared greetings follow Philippine time, rotate daily, and use the correct role", async () => {
  const ts = await import("typescript")
  const source = fs.readFileSync("lib/portal-greeting.ts", "utf8")
  const compiled = ts.default.transpileModule(source, { compilerOptions: { module: ts.default.ModuleKind.ESNext, target: ts.default.ScriptTarget.ES2022 } }).outputText
  const { getPortalGreeting, portalGreetingName } = await import("data:text/javascript;base64," + Buffer.from(compiled).toString("base64"))
  for (const role of ["coach", "member"]) {
    const get = iso => getPortalGreeting(new Date(iso), role)
    assert.equal(get("2026-12-03T16:00:00Z").greeting, "Good morning")
    assert.equal(get("2026-12-04T03:59:59Z").greeting, "Good morning")
    assert.equal(get("2026-12-04T04:00:00Z").greeting, "Good afternoon")
    assert.equal(get("2026-12-04T09:59:59Z").greeting, "Good afternoon")
    assert.equal(get("2026-12-04T10:00:00Z").greeting, "Good evening")
    assert.equal(get("2026-12-04T15:59:59Z").message, get("2026-12-04T04:00:00Z").message)
    assert.notEqual(get("2026-12-04T15:59:59Z").message, get("2026-12-04T16:00:00Z").message)
  }
  assert.notEqual(getPortalGreeting(new Date("2026-12-04T04:00:00Z"),"coach").message, getPortalGreeting(new Date("2026-12-04T04:00:00Z"),"member").message)
  assert.equal(portalGreetingName("Nate","coach"), "Coach Nate")
  assert.equal(portalGreetingName("Coach Joaquin","coach"), "Coach Joaquin")
  assert.equal(portalGreetingName("Debbie Singson","member"), "Debbie Singson")
  assert.equal(portalGreetingName(null,"member"), "Member")
  const coach = fs.readFileSync("app/coach/CoachHomeClient.tsx", "utf8")
  assert.ok(coach.includes('<PortalGreeting name={coach.display_name} role="coach"/>'))
  assert.doesNotMatch(dashboard, /<PortalGreeting/)
  assert.match(dashboard, /Welcome,/)
})
