import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import {coachGreeting,coachGreetingName} from "../lib/coach-greeting.mjs"
for(const [iso,expected] of [
 ["2026-12-01T16:00:00Z","Good morning"],
 ["2026-12-02T03:59:59Z","Good morning"],
 ["2026-12-02T04:00:00Z","Good afternoon"],
 ["2026-12-02T09:59:59Z","Good afternoon"],
 ["2026-12-02T10:00:00Z","Good evening"],
 ["2026-12-02T15:59:59Z","Good evening"],
 ["2026-12-02T16:00:00Z","Good morning"]
])test("Philippine-time boundary "+iso,()=>assert.equal(coachGreeting(new Date(iso)),expected))
test("coach prefix appears exactly once",()=>{
 assert.equal(coachGreetingName("Joaquin"),"Coach Joaquin")
 assert.equal(coachGreetingName("Coach Joaquin"),"Coach Joaquin")
 assert.equal(coachGreetingName(""),"Coach")
})
test("home has one greeting and retains payments reminder",()=>{
 const home=fs.readFileSync("app/coach/CoachHomeClient.tsx","utf8")
 const layout=fs.readFileSync("app/coach/CoachDashboardMemberLayout.tsx","utf8")
 assert.match(home,/coachGreeting\(\)/)
 assert.match(home,/CoachPaymentHomeReminder/)
 assert.match(home,/window\.clearInterval/)
 assert.doesNotMatch(layout,/Welcome,/)
 assert.match(layout,/CoachDailySessionCarousel/)
})
