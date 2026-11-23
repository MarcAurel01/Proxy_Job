"use client";

import { DEFAULT_LOCATION } from "@/lib/constants";

export type StoredLocation = { lat: number; lng: number };

/**
 * Gestion de la géolocalisation côté client.
 *
 * Distingue clairement une position GPS réelle (accordée par l'utilisateur via
 * `requestLocation`) d'une position par défaut (Paris) utilisée en repli.
 */

export function getStoredLocation(): StoredLocation {
  if (typeof window === "undefined") return DEFAULT_LOCATION;
  const lat = Number(window.localStorage.getItem("pj_lat"));
  const lng = Number(window.localStorage.getItem("pj_lng"));
  if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng };
  return { lat: DEFAULT_LOCATION.lat, lng: DEFAULT_LOCATION.lng };
}

export function storeLocation(lat: number, lng: number): void {
  window.localStorage.setItem("pj_lat", String(lat));
  window.localStorage.setItem("pj_lng", String(lng));
  window.localStorage.setItem("pj_gps_granted", "true");
}

/**
 * Vrai uniquement si l'utilisateur a accordé sa position GPS réelle
 * (via requestLocation). Faux si on utilise la position par défaut.
 */
export function hasRealGps(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem("pj_gps_granted") === "true";
}

export function isUsingDefaultPosition(): boolean {
  return !hasRealGps();
}

export function requestLocation(): Promise<StoredLocation> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("geolocation" in navigator)) {
      reject(new Error("Géolocalisation non disponible"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        storeLocation(latitude, longitude);
        resolve({ lat: latitude, lng: longitude });
      },
      () => reject(new Error("Position refusée — utilisation de la position par défaut (Paris)")),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  });
}
