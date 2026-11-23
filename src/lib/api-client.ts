import type { MeResponse } from "@/lib/types";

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
    return window.localStorage.getItem(key);
  } catch {
    try {
      return window.sessionStorage.getItem(key);
    } catch {
      return null;
    }
  }
}

function safeSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
    return;
  } catch {
    // stockage bloqué : on continue en mémoire
  }
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // ignoré
  }
}

function safeRemove(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignoré
  }
  try {
    window.sessionStorage.removeItem(key);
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
 * Capture un jeton passé en paramètre d'URL (?pj_t=…), le stocke puis le
 * retire de l'URL. C'est le filet de sécurité qui garantit l'ouverture de
 * l'application après inscription, même si le stockage local est bloqué.
 */
export function captureUrlToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const url = new URL(window.location.href);
    const t = url.searchParams.get("pj_t");
    if (t) {
      setToken(t);
      url.searchParams.delete("pj_t");
      try {
        window.history.replaceState({}, "", url.toString());
      } catch {
        // ignoré
      }
      return t;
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
  if (typeof window !== "undefined") safeRemove(ME_KEY);
}

/**
 * Client API : envoie le jeton dans l'en-tête Authorization, ce qui fonctionne
 * même quand les cookies sont bloqués (iframe d'aperçu, navigateurs stricts…).
 */
export async function api<T = unknown>(path: string, opts?: RequestInit): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(path, {
    headers,
    ...opts,
  });

  if (res.status === 401) {
    // Session expirée ou invalide : on purge le jeton (le cache utilisateur
    // reste disponible comme mode dégradé).
    clearToken();
  }

  if (!res.ok) {
    let msg = "Une erreur est survenue";
    try {
      const data = await res.json();
      if (data?.error) msg = data.error;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}
