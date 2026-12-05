"use client";

import { useEffect } from "react";

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const INSTALL_PROMPT_EVENT = "jj-install-prompt-change";

declare global {
  interface Window {
    __jjDeferredInstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

export function getDeferredInstallPrompt(): BeforeInstallPromptEvent | null {
  if (typeof window === "undefined") return null;
  return window.__jjDeferredInstallPrompt ?? null;
}

export function clearDeferredInstallPrompt(): void {
  if (typeof window === "undefined") return;
  window.__jjDeferredInstallPrompt = null;
  window.dispatchEvent(new Event(INSTALL_PROMPT_EVENT));
}

export function subscribeInstallPromptChange(
  onStoreChange: () => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(INSTALL_PROMPT_EVENT, onStoreChange);
  return () => window.removeEventListener(INSTALL_PROMPT_EVENT, onStoreChange);
}

/**
 * Registers the PWA service worker cleanly at root layout and captures
 * `beforeinstallprompt` globally so dashboard headers never miss early events
 * fired on /login or prior to dashboard mount.
 */
export default function PwaRegister() {
  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      window.__jjDeferredInstallPrompt = e as BeforeInstallPromptEvent;
      window.dispatchEvent(new Event(INSTALL_PROMPT_EVENT));
    };

    const handleAppInstalled = () => {
      clearDeferredInstallPrompt();
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleAppInstalled);

    if ("serviceWorker" in navigator && window.location.protocol !== "file:") {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Non-fatal: app continues normally if service worker registration is blocked
      });
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  return null;
}
