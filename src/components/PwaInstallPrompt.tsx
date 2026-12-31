"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Download, Share, Smartphone, X } from "lucide-react";
import { registerAppServiceWorker } from "@/lib/push-notifications";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const INSTALLED_KEY = "pj_pwa_installed";
const DISMISSED_SESSION_KEY = "pj_pwa_dismissed_session";
export const SIGNUP_INSTALL_FLAG_KEY = "pj_show_install_after_signup";

function checkIsStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  if (nav.standalone === true) return true;
  if (window.matchMedia?.("(display-mode: standalone)").matches) return true;
  if (window.matchMedia?.("(display-mode: window-controls-overlay)").matches) return true;
  try {
    if (window.localStorage.getItem(INSTALLED_KEY) === "1") return true;
  } catch {
    // Stockage local indisponible
  }
  return false;
}

function detectIosSafari(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent || "";
  const isIos = /iPad|iPhone|iPod/.test(ua);
  const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  return isIos && isSafari;
}

export function PwaInstallPrompt() {
  const pathname = usePathname();
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);
  const [showInstructions, setShowInstructions] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [isIos, setIsIos] = useState(false);

  const isExcludedRoute =
    (pathname?.startsWith("/admin") ?? false) || (pathname?.startsWith("/auth") ?? false);

  const dismiss = useCallback(() => {
    setVisible(false);
    setShowInstructions(false);
    try {
      window.sessionStorage.setItem(DISMISSED_SESSION_KEY, "1");
      window.sessionStorage.removeItem(SIGNUP_INSTALL_FLAG_KEY);
    } catch {
      // Ignorer
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || isExcludedRoute) return;

    void registerAppServiceWorker();
    if (checkIsStandalone()) return;

    setIsIos(detectIosSafari());

    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const onAppInstalled = () => {
      try {
        window.localStorage.setItem(INSTALLED_KEY, "1");
        window.sessionStorage.removeItem(SIGNUP_INSTALL_FLAG_KEY);
      } catch {
        // Ignorer
      }
      setDeferredPrompt(null);
      setVisible(false);
      setShowInstructions(false);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);

    let afterSignup = false;
    let dismissedThisSession = false;
    try {
      afterSignup = window.sessionStorage.getItem(SIGNUP_INSTALL_FLAG_KEY) === "1";
      dismissedThisSession = window.sessionStorage.getItem(DISMISSED_SESSION_KEY) === "1";
    } catch {
      // Ignorer
    }

    let timer: number | undefined;
    if (afterSignup || !dismissedThisSession) {
      timer = window.setTimeout(
        () => {
          if (!checkIsStandalone()) {
            setVisible(true);
            try {
              window.sessionStorage.removeItem(SIGNUP_INSTALL_FLAG_KEY);
            } catch {
              // Ignorer
            }
          }
        },
        afterSignup ? 250 : 1200
      );
    }

    const onTrigger = () => {
      if (!checkIsStandalone()) {
        setVisible(true);
      }
    };
    window.addEventListener("pj:show-install-prompt", onTrigger);

    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
      window.removeEventListener("pj:show-install-prompt", onTrigger);
    };
  }, [isExcludedRoute]);

  useEffect(() => {
    if (!visible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismiss();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [visible, dismiss]);

  async function handleInstall() {
    if (installing) return;
    if (deferredPrompt) {
      setInstalling(true);
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice.outcome === "accepted") {
          try {
            window.localStorage.setItem(INSTALLED_KEY, "1");
          } catch {
            // Ignorer
          }
          setDeferredPrompt(null);
          setVisible(false);
          return;
        }
        dismiss();
      } catch {
        setShowInstructions(true);
      } finally {
        setInstalling(false);
      }
      return;
    }
    setShowInstructions(true);
  }

  if (isExcludedRoute || !visible) return null;

  return (
    <div
      className="fixed inset-0 z-[160] flex items-end justify-center bg-slate-950/45 p-4 backdrop-blur-[2px] sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pj-install-title"
      aria-describedby="pj-install-desc"
      onClick={(e) => {
        if (e.target === e.currentTarget) dismiss();
      }}
    >
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 bg-gradient-to-br from-client-600 to-client-700 px-5 py-4 text-white">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/icons/icon-192.png"
              alt="ProxyJob"
              width={48}
              height={48}
              className="h-12 w-12 shrink-0 rounded-2xl bg-white object-cover shadow-md ring-2 ring-white/30"
            />
            <div>
              <h2 id="pj-install-title" className="font-display text-base font-bold leading-snug">
                Installer ProxyJob
              </h2>
              <p className="text-xs text-white/85">Accès rapide depuis votre écran d&apos;accueil</p>
            </div>
          </div>
          <button
            type="button"
            onClick={dismiss}
            aria-label="Fermer la fenêtre d'installation"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white transition-colors hover:bg-white/25"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <p id="pj-install-desc" className="text-sm leading-relaxed text-slate-600">
            Ajoutez <strong>ProxyJob</strong> sur votre téléphone ou votre bureau pour ouvrir
            l&apos;application en un geste et recevoir vos notifications plus facilement.
          </p>

          {showInstructions && (
            <div className="rounded-2xl border border-client-200 bg-client-50/70 p-3.5 text-xs leading-relaxed text-slate-700">
              {isIos ? (
                <div className="flex items-start gap-2.5">
                  <Share size={18} className="mt-0.5 shrink-0 text-client-600" aria-hidden="true" />
                  <p>
                    Sur Safari : appuyez sur l&apos;icône <strong>Partager</strong> en bas de
                    l&apos;écran, puis choisissez <strong>« Sur l&apos;écran d&apos;accueil »</strong>.
                  </p>
                </div>
              ) : (
                <div className="flex items-start gap-2.5">
                  <Smartphone size={18} className="mt-0.5 shrink-0 text-client-600" aria-hidden="true" />
                  <p>
                    Ouvrez le menu de votre navigateur (<strong>⋮</strong> ou icône d&apos;installation
                    dans la barre d&apos;adresse), puis sélectionnez{" "}
                    <strong>« Installer l&apos;application »</strong> ou{" "}
                    <strong>« Ajouter à l&apos;écran d&apos;accueil »</strong>.
                  </p>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={dismiss}
              className="pj-btn min-h-11 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Plus tard
            </button>
            <button
              type="button"
              onClick={() => void handleInstall()}
              disabled={installing}
              className="pj-btn min-h-11 rounded-2xl bg-client-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-client-700 disabled:opacity-60"
            >
              <Download size={16} aria-hidden="true" />
              {installing
                ? "Installation…"
                : deferredPrompt
                  ? "Installer l'application"
                  : showInstructions
                    ? "Compris, voir comment faire"
                    : "Créer un raccourci"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
