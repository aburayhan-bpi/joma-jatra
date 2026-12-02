/**
 * Client-side browser PushManager helpers.
 * Uses native Service Worker + VAPID keys (zero WebSockets / polling overhead).
 */

export function isPushSupportedInBrowser(): boolean {
  if (typeof window === "undefined") return false;
  return (
    "Notification" in window &&
    "serviceWorker" in navigator &&
    "PushManager" in window
  );
}

export function getBrowserNotificationPermission():
  | NotificationPermission
  | "unsupported" {
  if (!isPushSupportedInBrowser()) return "unsupported";
  return Notification.permission;
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding)
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function detectDeviceMetadata(): {
  deviceLabel: string;
  platform: "desktop" | "mobile";
} {
  if (typeof navigator === "undefined") {
    return { deviceLabel: "Browser Device", platform: "desktop" };
  }
  const ua = navigator.userAgent;
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);

  let os = "Desktop";
  if (/Android/i.test(ua)) os = "Android";
  else if (/iPhone|iPad|iPod/i.test(ua)) os = "iOS";
  else if (/Windows/i.test(ua)) os = "Windows";
  else if (/Mac OS X/i.test(ua)) os = "macOS";
  else if (/Linux/i.test(ua)) os = "Linux";

  let browser = "Browser";
  if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = "Chrome";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = "Safari";

  return {
    deviceLabel: `${browser} on ${os}`,
    platform: isMobile ? "mobile" : "desktop",
  };
}

export async function getActiveBrowserPushSubscription(): Promise<PushSubscription | null> {
  if (!isPushSupportedInBrowser()) return null;
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

export async function subscribeBrowserPush(vapidPublicKey: string): Promise<{
  endpoint: string;
  keys: { p256dh: string; auth: string };
  deviceLabel: string;
  platform: "desktop" | "mobile";
}> {
  if (!isPushSupportedInBrowser()) {
    throw new Error("Push notifications are not supported in this browser.");
  }

  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error(
      permission === "denied"
        ? "Notifications are blocked in your browser site settings. Allow notifications and try again."
        : "Notification permission was dismissed.",
    );
  }

  try {
    await navigator.serviceWorker.register("/sw.js");
  } catch {
    throw new Error(
      "Could not register notification service worker on this browser.",
    );
  }

  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(
      () =>
        reject(
          new Error(
            "Notification service worker took too long to activate. Please reload and try again.",
          ),
        ),
      6000,
    ),
  );

  const registration = await Promise.race([
    navigator.serviceWorker.ready,
    timeoutPromise,
  ]);
  await registration.update().catch(() => undefined);
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    const applicationServerKey = urlBase64ToUint8Array(vapidPublicKey);
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: applicationServerKey.buffer as ArrayBuffer,
    });
  }

  const json = subscription.toJSON();
  const endpoint = json.endpoint || subscription.endpoint;
  const p256dh = json.keys?.p256dh || "";
  const auth = json.keys?.auth || "";

  if (!endpoint || !p256dh || !auth) {
    throw new Error("Could not extract browser push subscription keys.");
  }

  const meta = detectDeviceMetadata();
  return {
    endpoint,
    keys: { p256dh, auth },
    deviceLabel: meta.deviceLabel,
    platform: meta.platform,
  };
}

export async function unsubscribeBrowserPush(): Promise<string | null> {
  const existing = await getActiveBrowserPushSubscription();
  if (!existing) return null;
  const endpoint = existing.endpoint;
  await existing.unsubscribe();
  return endpoint;
}
