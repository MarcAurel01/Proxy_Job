"use client";

import { auth } from "@/lib/firebase";
import { getAdminApiBaseUrl } from "@/lib/admin-client";
import { sanitizeInternalPath } from "@/lib/validation";

export type NotificationPermissionState = "default" | "granted" | "denied" | "unsupported";

export type AccountNotificationEvent =
  | "email_change_requested"
  | "phone_changed"
  | "phone_verified"
  | "password_reset_requested"
  | "profile_updated";

const DEVICE_NOTIF_PREF_KEY = "pj_device_notif_enabled";

let swPromise: Promise<ServiceWorkerRegistration | null> | null = null;

export function registerAppServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    return Promise.resolve(null);
  }
  const isSecure =
    window.isSecureContext ||
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1";
  if (!isSecure) return Promise.resolve(null);

  if (!swPromise) {
    swPromise = navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then((reg) => reg)
      .catch(() => {
        swPromise = null;
        return null;
      });
  }
  return swPromise;
}

export function getNotificationPermissionState(): NotificationPermissionState {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  return Notification.permission;
}

export function isDeviceNotificationsEnabled(): boolean {
  if (typeof window === "undefined") return false;
  if (getNotificationPermissionState() !== "granted") return false;
  try {
    return window.localStorage.getItem(DEVICE_NOTIF_PREF_KEY) !== "0";
  } catch {
    return true;
  }
}

export function setDeviceNotificationsPref(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DEVICE_NOTIF_PREF_KEY, enabled ? "1" : "0");
  } catch {
    // Stockage local indisponible
  }
}

export async function requestPhoneNotificationPermission(): Promise<NotificationPermissionState> {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  try {
    const result = await Notification.requestPermission();
    if (result === "granted") {
      setDeviceNotificationsPref(true);
      await registerAppServiceWorker();
    }
    return result;
  } catch {
    return getNotificationPermissionState();
  }
}

export async function showDeviceNotification(params: {
  title?: string;
  body: string;
  link?: string;
  tag?: string;
}): Promise<boolean> {
  if (!isDeviceNotificationsEnabled()) return false;
  const title = (params.title || "ProxyJob").trim().slice(0, 80);
  const body = params.body.trim().slice(0, 240);
  if (!body) return false;
  const safeUrl = sanitizeInternalPath(params.link || "/notifications", "/notifications");
  const tag = (params.tag || `pj-${Date.now()}`).slice(0, 80);

  try {
    const reg = await registerAppServiceWorker();
    if (reg && typeof reg.showNotification === "function") {
      await reg.showNotification(title, {
        body,
        icon: "/icons/icon-192.png",
        badge: "/icons/icon-192.png",
        tag,
        data: { url: safeUrl },
      });
      return true;
    }
  } catch {
    // Repli sur l'API Notification standard
  }

  try {
    const notif = new Notification(title, {
      body,
      icon: "/icons/icon-192.png",
      tag,
    });
    notif.onclick = () => {
      window.focus();
      window.location.assign(safeUrl);
      notif.close();
    };
    return true;
  } catch {
    return false;
  }
}

/**
 * Envoie de manière non bloquante un événement de sécurité/compte vers le serveur
 * afin de créer une notification officielle (`type: "system"`) sans affaiblir firestore.rules.
 */
export async function triggerAccountEventNotif(
  event: AccountNotificationEvent,
  detail?: string
): Promise<void> {
  if (typeof window === "undefined") return;
  const fbUser = auth.currentUser;
  if (!fbUser) return;

  try {
    const token = await fbUser.getIdToken();
    const base = getAdminApiBaseUrl();
    const endpoint = base ? `${base}/api/public/account-event` : "/api/public/account-event";
    await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ event, detail: detail ? detail.slice(0, 120) : undefined }),
      keepalive: true,
    });
  } catch {
    // Non bloquant pour l'action utilisateur principale
  }
}

export function getNotifTitleForType(type: string): string {
  switch (type) {
    case "message":
      return "Nouveau message · ProxyJob";
    case "offer":
      return "Nouvelle mission · ProxyJob";
    case "proposal":
      return "Proposition reçue · ProxyJob";
    case "completed":
      return "Prestation validée · ProxyJob";
    case "review":
      return "Nouvel avis reçu · ProxyJob";
    case "system":
      return "Alerte compte · ProxyJob";
    default:
      return "ProxyJob";
  }
}
