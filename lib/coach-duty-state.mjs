const dayFormatter=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Manila",year:"numeric",month:"2-digit",day:"2-digit"})
/** @param {string|Date} value */
export function manilaDay(value){
 const d=new Date(value)
 if(!Number.isFinite(d.getTime()))return ""
 const parts=dayFormatter.formatToParts(d)
 return ["year","month","day"].map(k=>parts.find(p=>p.type===k)?.value||"").join("-")
}
/** @typedef {{id:string,starts_at:string,ends_at:string,branch:string,response:string,clock_in_at:string|null,clock_out_at:string|null}} Shift */
/** @typedef {{enabled:boolean,clock_in_at?:string|null,clock_out_at?:string|null,blocking_clock_in_at?:string|null}} OpenStatus */
/** @param {Shift[]} shifts @param {OpenStatus} open @param {boolean} gpsEnabled @param {number} now @param {string} homeBranch @param {string} [selectedId] */
export function coachDutyState(shifts,open,gpsEnabled,now,homeBranch,selectedId){
 const today=manilaDay(new Date(now))
 const blocking=open.blocking_clock_in_at||shifts.find(s=>s.clock_in_at&&!s.clock_out_at)?.clock_in_at
 const active=shifts.find(s=>s.clock_in_at&&!s.clock_out_at)
 const openActive=open.enabled&&open.clock_in_at&&!open.clock_out_at
 const options=shifts.filter(s=>!s.clock_in_at&&!s.clock_out_at&&s.response!=="unavailable"&&Date.parse(s.starts_at)-7200000<=now&&Date.parse(s.ends_at)>=now)
 const selected=options.find(s=>s.id===selectedId)||(options.length===1?options[0]:undefined)
 const completed=shifts.filter(s=>s.clock_out_at&&s.clock_in_at&&manilaDay(s.clock_in_at)===today).sort((a,b)=>Date.parse(b.clock_out_at||"")-Date.parse(a.clock_out_at||""))[0]
 const base={options,shiftId:"",action:/** @type {"in"|"out"} */("in"),branch:homeBranch,clockIn:/** @type {string|null} */(null),clockOut:/** @type {string|null} */(null),reason:"",status:"off"}
 if(blocking&&(manilaDay(blocking)!==today||(!active&&!openActive)||now>Date.parse(blocking)+86400000))return {...base,status:"review",clockIn:blocking,reason:"Previous clock-in requires Management review before another attendance action."}
 if(active)return {...base,branch:active.branch,status:"on",clockIn:active.clock_in_at,shiftId:active.id,action:/** @type {"out"} */("out"),reason:!gpsEnabled?"GPS attendance is not enabled.":active.response==="unavailable"?"Shift is marked unavailable. Ask Management to resolve.":""}
 if(openActive)return {...base,status:"on",clockIn:open.clock_in_at||null,shiftId:"OPEN_WEEK",action:/** @type {"out"} */("out"),reason:gpsEnabled?"":"GPS attendance is not enabled."}
 if(open.enabled&&!open.clock_out_at)return {...base,shiftId:"OPEN_WEEK",reason:gpsEnabled?"":"GPS attendance is not enabled."}
 if(selected)return {...base,shiftId:selected.id,branch:selected.branch,reason:gpsEnabled?"":"GPS attendance is not enabled."}
 if(options.length>1)return {...base,reason:"Select your assigned shift."}
 if(completed||open.clock_out_at)return {...base,status:"completed",branch:completed?.branch||homeBranch,clockIn:completed?.clock_in_at||open.clock_in_at||null,clockOut:completed?.clock_out_at||open.clock_out_at||null,reason:"Today's attendance is recorded."}
 return {...base,reason:!gpsEnabled?"GPS attendance is not enabled.":"No eligible shift is available. Ask Management to assign a shift or enable an authorized open-attendance period."}
}
