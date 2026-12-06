import type { MeResponse } from "@/lib/types";
import {
  dispatchFirebaseApi,
  invalidateApiReadCache,
  peekApiReadCache,
} from "@/lib/firebase-data";

const TOKEN_KEY = "pj_token";
const ME_KEY = "pj_me";

/**
 * Jeton en mémoire (module) : survit aux navigations internes de l'application
 * même si localStorage est bloqué (iframe d'aperçu, navigation privée…).
 */
let memoryToken: string | null = null;
let memoryMe: MeResponse | null = null;

function safeGet(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // stockage bloqué : on continue en mémoire uniquement
  }
  // Nettoyage d'éventuelles anciennes clés dans localStorage (migration sécurité)
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignoré
  }
}

function safeRemove(key: string): void {
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // ignoré
  }
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignoré
  }
}

export function getToken(): string | null {
  if (memoryToken) return memoryToken;
  if (typeof window === "undefined") return null;
  const stored = safeGet(TOKEN_KEY);
  if (stored) memoryToken = stored;
  return memoryToken;
}

export function setToken(token: string): void {
  memoryToken = token;
  if (typeof window !== "undefined") safeSet(TOKEN_KEY, token);
}

export function clearToken(): void {
  memoryToken = null;
  if (typeof window !== "undefined") safeRemove(TOKEN_KEY);
}

/**
 * Nettoie un éventuel ancien paramètre `?pj_t=` de l'URL sans jamais le consommer
 * (évite la fuite de jeton via l'historique ou les en-têtes Referer).
 */
export function captureUrlToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has("pj_t")) {
      url.searchParams.delete("pj_t");
      try {
        window.history.replaceState({}, "", url.toString());
      } catch {
        // ignoré
      }
    }
  } catch {
    // URL illisible : ignoré
  }
  return null;
}

export function cacheMe(me: MeResponse): void {
  memoryMe = me;
  if (typeof window !== "undefined") safeSet(ME_KEY, JSON.stringify(me));
}

export function getMemoryMe(): MeResponse | null {
  return memoryMe;
}

export function peekApi<T = unknown>(path: string): T | null {
  return peekApiReadCache<T>(path);
}

export function getCachedMe(): MeResponse | null {
  if (memoryMe) return memoryMe;
  if (typeof window === "undefined") return null;
  try {
    const raw = safeGet(ME_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as MeResponse;
      // Validation : le cache doit contenir les espaces (nouveau format).
      if (!parsed?.spaces || !Array.isArray(parsed.spaces)) {
        clearCachedMe();
        return null;
      }
      memoryMe = parsed;
      return memoryMe;
    }
  } catch {
    // cache corrompu : ignoré
  }
  return null;
}

export function clearCachedMe(): void {
  memoryMe = null;
  invalidateApiReadCache();
  if (typeof window !== "undefined") safeRemove(ME_KEY);
}

/**
 * Client API unifié : exécute les appels `/api/*` directement via Firebase Auth /
 * Cloud Firestore afin de fonctionner sur Firebase Hosting statique sans jamais
 * recevoir de fallback HTML 200.
 */
export async function api<T = unknown>(path: string, opts?: RequestInit): Promise<T> {
  try {
    return await dispatchFirebaseApi<T>(path, opts);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Une erreur est survenue";
    if (msg === "Non connecté") {
      clearToken();
      clearCachedMe();
    }
    throw new Error(msg);
  }
}
