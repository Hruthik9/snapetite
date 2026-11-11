"use client";
import { api } from "./api";

export type PushState =
  | { kind: "unsupported"; reason: "browser" | "not_installed" }
  | { kind: "denied" }
  | { kind: "off" }
  | { kind: "on"; endpoint: string };

export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function isIos(): boolean {
  return typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent);
}

export async function pushState(): Promise<PushState> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    // iOS Safari only exposes push to Home Screen apps
    return { kind: "unsupported", reason: isIos() && !isStandalone() ? "not_installed" : "browser" };
  }
  if (Notification.permission === "denied") return { kind: "denied" };
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub ? { kind: "on", endpoint: sub.endpoint } : { kind: "off" };
}

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** Must be called from a tap (iOS requires a user gesture for the permission prompt). */
export async function enablePush(): Promise<PushState> {
  const cfg = await api<{ configured: boolean; publicKey: string | null }>("/api/push/config");
  if (!cfg.configured || !cfg.publicKey) throw new Error("Notifications aren't set up on the server yet (VAPID keys missing in Vercel).");
  const perm = await Notification.requestPermission();
  if (perm !== "granted") return { kind: perm === "denied" ? "denied" : "off" };
  const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js", { scope: "/" }));
  await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(cfg.publicKey) }));
  const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
  await api("/api/push/subscribe", { method: "POST", json: { endpoint: json.endpoint, keys: json.keys } });
  return { kind: "on", endpoint: sub.endpoint };
}

export async function disablePush(): Promise<PushState> {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await api(`/api/push/subscribe?endpoint=${encodeURIComponent(sub.endpoint)}`, { method: "DELETE" }).catch(() => {});
    await sub.unsubscribe();
  }
  return { kind: "off" };
}
