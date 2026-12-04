const CACHE_NAME = "jomajatra-static-v1";
const STATIC_ASSETS = [
  "/icons/icon-192x192.png",
  "/icons/icon-512x512.png",
  "/icons/apple-touch-icon.png",
  "/joma-jatra.png",
  "/joma-jatra-icononly.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .catch(() => undefined),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept or cache financial API calls so balances & approvals stay 100% live
  if (url.pathname.startsWith("/api/")) return;

  // Serve cached static icons/logos fast, falling back to network
  if (STATIC_ASSETS.includes(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cached) => cached || fetch(request)),
    );
    return;
  }

  // Network-first for navigation with a clean offline message if the device loses internet
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(
        () =>
          new Response(
            `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>Offline — Savings Ledger</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f6faf7;color:#072a1f;font-family:system-ui,-apple-system,sans-serif;padding:24px;text-align:center}.card{max-width:360px;background:#fff;border:1px solid #d7e5dd;border-radius:8px;padding:28px 24px}h1{font-size:18px;margin:0 0 8px}p{font-size:13px;color:#4f6b61;margin:0 0 18px;line-height:1.5}button{background:#046c4e;color:#fff;border:0;border-radius:6px;padding:10px 18px;font-size:13px;font-weight:600;cursor:pointer}</style></head><body><div class="card"><h1>You're Offline</h1><p>This app needs an active internet connection to show live group balances and transactions.</p><button onclick="location.reload()">Try Again</button></div></body></html>`,
            { headers: { "Content-Type": "text/html; charset=utf-8" } },
          ),
      ),
    );
  }
});

// Handle incoming Web Push notifications (even when the browser tab is closed)
self.addEventListener("push", (event) => {
  if (!event.data) return;

  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { title: "Savings Ledger", body: event.data.text() };
  }

  const title = payload.title || "Ledger Update";
  const actions = Array.isArray(payload.actions)
    ? payload.actions
        .filter((a) => a && a.title)
        .slice(0, 2)
        .map((a, idx) => ({
          action: "action-" + idx,
          title: String(a.title),
        }))
    : [];

  const isSilent = Boolean(payload.silent);
  const tagValue =
    payload.tag || (payload.campaignId ? "jj-" + payload.campaignId : "jj-alert");

  const options = {
    body: payload.body || "",
    icon: payload.icon || "/icons/icon-192x192.png",
    badge: payload.badge || "/icons/icon-192x192.png",
    tag: tagValue,
    // Spec forbids setting renotify: true alongside silent: true (throws TypeError)
    ...(isSilent ? {} : { renotify: Boolean(payload.tag) }),
    requireInteraction: Boolean(payload.requireInteraction),
    silent: isSilent,
    data: {
      campaignId: payload.campaignId || "",
      userId: payload.userId || "",
      ackToken: payload.ackToken || "",
      url: payload.url || "/dashboard/notifications",
      actions: Array.isArray(payload.actions) ? payload.actions.slice(0, 2) : [],
    },
  };

  if (payload.image) {
    options.image = payload.image;
  }
  if (!isSilent && Array.isArray(payload.vibrate)) {
    options.vibrate = payload.vibrate;
  }
  if (actions.length > 0) {
    options.actions = actions;
  }

  const sendShownAck = () =>
    payload.campaignId && payload.userId && payload.ackToken
      ? fetch("/api/v1/notifications/ack", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            campaignId: payload.campaignId,
            userId: payload.userId,
            ackToken: payload.ackToken,
            event: "SHOWN",
          }),
        }).catch(() => undefined)
      : Promise.resolve();

  event.waitUntil(
    self.registration.showNotification(title, options).then(sendShownAck),
  );
});

// Handle notification click and custom action buttons
self.addEventListener("notificationclick", (event) => {
  const notification = event.notification;
  const data = notification.data || {};
  notification.close();

  let targetUrl = data.url || "/dashboard/notifications";
  if (event.action && event.action.startsWith("action-")) {
    const idx = Number(event.action.replace("action-", ""));
    const matched = Array.isArray(data.actions) ? data.actions[idx] : null;
    if (matched && matched.url) {
      targetUrl = matched.url;
    }
  }

  let resolvedUrl;
  try {
    resolvedUrl = new URL(targetUrl, self.location.origin);
  } catch {
    resolvedUrl = new URL("/dashboard/notifications", self.location.origin);
  }

  const isSameOrigin = resolvedUrl.origin === self.location.origin;

  const ackClicked =
    data.campaignId && data.userId && data.ackToken
      ? fetch("/api/v1/notifications/ack", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            campaignId: data.campaignId,
            userId: data.userId,
            ackToken: data.ackToken,
            event: "CLICKED",
          }),
        }).catch(() => undefined)
      : Promise.resolve();

  const focusOrOpen = isSameOrigin
    ? self.clients
        .matchAll({ type: "window", includeUncontrolled: true })
        .then((clientList) => {
          for (const client of clientList) {
            if ("focus" in client && client.url.startsWith(self.location.origin)) {
              return client.focus().then((focused) => {
                if (focused && "navigate" in focused) {
                  return focused.navigate(resolvedUrl.href).catch(() => {
                    if (self.clients.openWindow) {
                      return self.clients.openWindow(resolvedUrl.href);
                    }
                    return undefined;
                  });
                }
                return focused;
              });
            }
          }
          if (self.clients.openWindow) {
            return self.clients.openWindow(resolvedUrl.href);
          }
          return undefined;
        })
    : self.clients.openWindow
      ? self.clients.openWindow(resolvedUrl.href)
      : Promise.resolve(undefined);

  event.waitUntil(Promise.all([ackClicked, focusOrOpen]));
});
