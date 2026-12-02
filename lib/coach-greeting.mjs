const philippineHour = new Intl.DateTimeFormat("en-PH", {timeZone:"Asia/Manila",hour:"numeric",hourCycle:"h23"})
/** @param {Date} now */
export function coachGreeting(now = new Date()){
 const hour = Number(philippineHour.formatToParts(now).find(p=>p.type==="hour")?.value)
 return hour<12 ? "Good morning" : hour<18 ? "Good afternoon" : "Good evening"
}
/** @param {string} displayName */
export function coachGreetingName(displayName){
 const name=displayName.trim().replace(/^coach\s+/i,"")
 return name ? "Coach "+name : "Coach"
}
