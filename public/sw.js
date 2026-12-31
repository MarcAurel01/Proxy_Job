/* ProxyJob Service Worker — Notifications & PWA installability */
"use strict";

function sanitizeInternalUrl(raw) {
  if (typeof raw !== "string") return "/notifications";
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return "/notifications";
  }
  return trimmed.slice(0, 300);
}

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

// Événement Push prêt pour l'intégration future Web Push (VAPID/FCM)
self.addEventListener("push", (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      payload = { body: String(event.data.text() || "") };
    }
  }
  const title = typeof payload.title === "string" && payload.title.trim()
    ? payload.title.trim().slice(0, 80)
    : "ProxyJob";
  const body = typeof payload.body === "string" && payload.body.trim()
    ? payload.body.trim().slice(0, 240)
    : "Vous avez une nouvelle notification sur ProxyJob.";
  const url = sanitizeInternalUrl(payload.url || payload.link);
  const tag = typeof payload.tag === "string" && payload.tag.trim()
    ? payload.tag.trim().slice(0, 80)
    : "proxyjob-alert";

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag,
      renotify: true,
      data: { url },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetPath = sanitizeInternalUrl(event.notification?.data?.url);
  const targetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ("focus" in client && client.url.startsWith(self.location.origin)) {
          client.focus();
          if ("navigate" in client) {
            return client.navigate(targetUrl).catch(() => {});
          }
          return undefined;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
