"use client";

import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(", ");

const activeTrapStack: Array<RefObject<HTMLElement | null>> = [];
let scrollLockCount = 0;
let previousBodyOverflow = "";

/**
 * Verrouille le défilement du corps de page avec compteur partagé
 * afin de ne pas casser une modale parente lorsque l'enfant se ferme.
 */
export function useBodyScrollLock(active: boolean) {
  useEffect(() => {
    if (!active || typeof document === "undefined") return;
    if (scrollLockCount === 0) {
      previousBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    scrollLockCount += 1;
    return () => {
      scrollLockCount = Math.max(0, scrollLockCount - 1);
      if (scrollLockCount === 0) {
        document.body.style.overflow = previousBodyOverflow;
      }
    };
  }, [active]);
}

/**
 * Piège la navigation clavier (`Tab` / `Shift+Tab`) à l'intérieur du dialogue
 * actif au premier plan, gère `Escape` via ref stable (sans voler le focus au
 * re-rendu parent) et restaure le focus à la fermeture.
 */
export function useFocusTrap(
  containerRef: RefObject<HTMLElement | null>,
  active: boolean,
  onEscape?: () => void
) {
  const onEscapeRef = useRef(onEscape);
  useEffect(() => {
    onEscapeRef.current = onEscape;
  }, [onEscape]);

  useEffect(() => {
    if (!active) return;
    const prevFocused =
      typeof document !== "undefined" ? (document.activeElement as HTMLElement | null) : null;

    activeTrapStack.push(containerRef);

    const getFocusable = (): HTMLElement[] => {
      const root = containerRef.current;
      if (!root) return [];
      return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (el) => el.offsetParent !== null || el.getClientRects().length > 0
      );
    };

    const timer = window.requestAnimationFrame(() => {
      if (activeTrapStack[activeTrapStack.length - 1] !== containerRef) return;
      const root = containerRef.current;
      if (!root) return;
      if (!root.contains(document.activeElement)) {
        const items = getFocusable();
        if (items.length > 0) items[0].focus();
      }
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (activeTrapStack[activeTrapStack.length - 1] !== containerRef) return;

      if (e.key === "Escape" && onEscapeRef.current) {
        e.stopPropagation();
        onEscapeRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const items = getFocusable();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const activeEl = document.activeElement as HTMLElement | null;

      if (e.shiftKey) {
        if (!activeEl || activeEl === first || !containerRef.current?.contains(activeEl)) {
          e.preventDefault();
          last.focus();
        }
      } else if (!activeEl || activeEl === last || !containerRef.current?.contains(activeEl)) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.cancelAnimationFrame(timer);
      window.removeEventListener("keydown", onKeyDown);
      const idx = activeTrapStack.lastIndexOf(containerRef);
      if (idx !== -1) activeTrapStack.splice(idx, 1);
      if (prevFocused && typeof prevFocused.focus === "function" && prevFocused.isConnected) {
        prevFocused.focus();
      }
    };
  }, [containerRef, active]);
}
