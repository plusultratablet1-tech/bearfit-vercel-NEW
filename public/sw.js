const CACHE_PREFIX = "bearfit-static-"
const CACHE_NAME = "bearfit-static-v2"
const PRECACHE_URLS = [
  "/icons/bearfit-orange-192.png",
  "/icons/bearfit-orange-512.png",
  "/icons/bearfit-orange-maskable-512.png",
  "/icons/bearfit-orange-apple-180.png",
  "/Bearfit-Logo.png",
]

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  )
})

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  )
})

function fetchFromNetwork(request) {
  return fetch(request)
}

self.addEventListener("fetch", (event) => {
  const { request } = event

  if (request.method !== "GET") return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  const pathname = url.pathname
  const isPrivateOrDynamic =
    request.mode === "navigate" ||
    pathname.startsWith("/api/") ||
    pathname.startsWith("/auth/") ||
    pathname.startsWith("/member/") ||
    pathname.startsWith("/staff/") ||
    pathname === "/payments" ||
    pathname === "/checkin"

  if (isPrivateOrDynamic) {
    event.respondWith(fetchFromNetwork(request))
    return
  }

  const isStaticAsset =
    PRECACHE_URLS.includes(pathname) || pathname.startsWith("/_next/static/")

  if (!isStaticAsset) return

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached

      return fetch(request).then((response) => {
        if (!response || !response.ok) return response

        const copy = response.clone()
        caches.open(CACHE_NAME).then((cache) => cache.put(request, copy))
        return response
      })
    })
  )
})

const COACH_NOTIFICATIONS = {
  start: { title: "Ready to start your day?", body: "Check in when you arrive at BearFit.", url: "/coach#coach-day-routine", action: "Start My Day" },
  upcoming: { title: "Your next session is coming up!", body: "Open your schedule to review the upcoming training session.", url: "/coach/schedule", action: "View Session" },
  arrival: { title: "Your client is here!", body: "A client has verified their arrival. Open your schedule.", url: "/coach/schedule", action: "View Session" },
  end: { title: "Great work today, Coach!", body: "Remember to clock out when you finish work.", url: "/coach#coach-day-routine", action: "End My Day" },
  test: { title: "BearFit notifications enabled", body: "Your coach reminders can appear here.", url: "/coach", action: "Open BearFit" },
}
self.addEventListener("push", (event) => {
  let data
  try { data = event.data?.json() } catch { return }
  if (!data || !Object.prototype.hasOwnProperty.call(COACH_NOTIFICATIONS, data.kind)) return
  const config = COACH_NOTIFICATIONS[data.kind]
  const id = typeof data.id === "string" ? data.id.slice(0, 100) : data.kind
  event.waitUntil(self.registration.showNotification(config.title, {
    body: config.body,
    icon: "/icons/bearfit-orange-192.png",
    badge: "/icons/bearfit-orange-192.png",
    tag: "bearfit-coach-" + id,
    data: { kind: data.kind },
    actions: [{ action: "open", title: config.action }],
  }))
})
self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  const kind = event.notification.data?.kind
  if (!Object.prototype.hasOwnProperty.call(COACH_NOTIFICATIONS, kind)) return
  const url = new URL(COACH_NOTIFICATIONS[kind].url, self.location.origin).href
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true })
    const existing = windows.find((client) => {
      const current = new URL(client.url)
      return current.origin === self.location.origin && current.pathname.startsWith("/coach")
    })
    if (existing) { await existing.navigate(url); await existing.focus(); return }
    await self.clients.openWindow(url)
  })())
})
