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

import {coachDutyState} from "../lib/coach-duty-state.mjs"
const now=Date.parse("2026-12-02T02:00:00Z")
const shift={id:"shift1",starts_at:"2026-12-02T01:00:00Z",ends_at:"2026-12-02T08:00:00Z",branch:"Malingap",response:"confirmed",clock_in_at:null,clock_out_at:null}
const closed={enabled:false}
test("no shift or authorized open mode cannot clock in",()=>assert.equal(coachDutyState([],closed,true,now,"Malingap").shiftId,""))
test("eligible assigned shift can clock in",()=>assert.equal(coachDutyState([shift],closed,true,now,"Malingap").shiftId,"shift1"))
test("disabled GPS blocks action",()=>assert.ok(coachDutyState([shift],closed,false,now,"Malingap").reason))
test("multiple branches require choosing actual shift",()=>{
 const other={...shift,id:"shift2",branch:"Primark"}
 assert.equal(coachDutyState([shift,other],closed,true,now,"Malingap").shiftId,"")
 assert.equal(coachDutyState([shift,other],closed,true,now,"Malingap","shift2").branch,"Primark")
})
test("assigned shift in progress can clock out",()=>assert.equal(coachDutyState([{...shift,clock_in_at:"2026-12-02T01:00:00Z"}],closed,true,now,"Malingap").action,"out"))
test("completed shift cannot be repeated",()=>assert.equal(coachDutyState([{...shift,clock_in_at:"2026-12-02T01:00:00Z",clock_out_at:"2026-12-02T01:45:00Z"}],closed,true,now,"Malingap").status,"completed"))
test("authorized open mode uses existing open GPS endpoint",()=>assert.equal(coachDutyState([],{enabled:true},true,now,"Malingap").shiftId,"OPEN_WEEK"))
test("open mode recorded clock-in can clock out",()=>assert.equal(coachDutyState([],{enabled:true,clock_in_at:"2026-12-02T01:00:00Z",blocking_clock_in_at:"2026-12-02T01:00:00Z"},true,now,"Malingap").action,"out"))
test("overdue open clock-in cannot create a new one",()=>assert.equal(coachDutyState([shift],{enabled:true,blocking_clock_in_at:"2026-12-01T02:00:00Z"},true,now,"Malingap").status,"review"))
test("unavailable and expired shifts cannot clock in",()=>assert.equal(coachDutyState([{...shift,response:"unavailable"},{...shift,id:"expired",ends_at:"2026-12-02T01:30:00Z"}],closed,true,now,"Malingap").shiftId,""))
test("home attendance uses existing GPS handler",()=>{
 const home=fs.readFileSync("app/coach/CoachHomeClient.tsx","utf8")
 const card=fs.readFileSync("app/coach/CoachStartDayCard.tsx","utf8")
 assert.match(home,/CoachStartDayCard/)
 assert.match(home,/onPunch=\{punch\}/)
 assert.match(home,/coach_gps_time_punch/)
 assert.match(home,/coach_open_gps_punch/)
 assert.match(card,/navigator\.geolocation\.getCurrentPosition/)
 assert.match(card,/coach_open_gps_status/)
 assert.match(card,/coach_gps_attendance_status/)
 assert.match(card,/onPunch\(duty\.shiftId,duty\.action/)
})
