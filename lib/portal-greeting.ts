export type PortalRole = "coach" | "member"

const messages: Record<PortalRole, readonly string[]> = {
  coach: [
    "Every session is an opportunity to make someone stronger.",
    "Your guidance makes a difference, one client at a time.",
    "Bring your energy, lead with purpose, and make today count.",
    "Small improvements in every session lead to lasting results.",
    "Great coaching starts with showing up and caring.",
    "Celebrate your clients’ progress, no matter how small.",
    "Keep inspiring confidence and building stronger habits.",
  ],
  member: [
    "Every step forward counts. Keep showing up for yourself.",
    "Progress takes practice, not perfection. You've got this!",
    "A little stronger today, a little closer to your goals.",
    "Celebrate your progress and enjoy the journey.",
    "Make time for yourself, your health, and your goals.",
    "Consistency builds strength. Keep moving at your own pace.",
    "One good session at a time. Let's make today count.",
  ],
}

export function getPortalGreeting(now: Date, role: PortalRole) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Manila", year: "numeric", month: "numeric",
    day: "numeric", hour: "numeric", hourCycle: "h23",
  }).formatToParts(now)
  const value = (key: string) => Number(parts.find(part => part.type === key)?.value)
  const hour = value("hour")
  const dayIndex = Math.floor(Date.UTC(value("year"), value("month") - 1, value("day")) / 86400000)
  const choices = messages[role]
  return {
    greeting: hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening",
    message: choices[((dayIndex % choices.length) + choices.length) % choices.length],
    date: new Intl.DateTimeFormat("en-PH", {
      timeZone: "Asia/Manila", weekday: "long", month: "long", day: "numeric",
    }).format(now),
  }
}

export function portalGreetingName(name: string | null | undefined, role: PortalRole) {
  const clean = name?.trim()
  if (role === "coach") return clean ? (/^coach(?:\s|$)/i.test(clean) ? clean : "Coach " + clean) : "Coach"
  return clean || "Member"
}
