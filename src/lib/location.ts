"use client";

import { DEFAULT_LOCATION } from "@/lib/constants";
import { geocodeCity, isValidGeoPoint, lookupCityCoords, SUGGESTED_CITIES } from "@/lib/geo";

export type StoredLocation = { lat: number; lng: number };
export type LocationSource = "gps" | "city" | "default";

export { geocodeCity, isValidGeoPoint, lookupCityCoords, SUGGESTED_CITIES };

const KEY_LAT = "pj_lat";
const KEY_LNG = "pj_lng";
const KEY_GPS = "pj_gps_granted";
const KEY_SOURCE = "pj_location_source";
const KEY_CITY = "pj_location_city";
export const LOCATION_EVENT = "pj:location-changed";

function notifyLocationChange() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(LOCATION_EVENT));
  }
}

export function clearStoredLocation(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(KEY_LAT);
  window.localStorage.removeItem(KEY_LNG);
  window.localStorage.removeItem(KEY_GPS);
  window.localStorage.removeItem(KEY_SOURCE);
  window.localStorage.removeItem(KEY_CITY);
}

/**
 * Lit la position mémorisée en vérifiant que les valeurs brutes existent
 * (évite le piège JavaScript `Number(null) === 0`).
 */
export function getStoredLocation(): StoredLocation {
  if (typeof window === "undefined") {
    return { lat: DEFAULT_LOCATION.lat, lng: DEFAULT_LOCATION.lng };
  }
  const rawLat = window.localStorage.getItem(KEY_LAT);
  const rawLng = window.localStorage.getItem(KEY_LNG);
  if (rawLat === null || rawLng === null || rawLat.trim() === "" || rawLng.trim() === "") {
    return { lat: DEFAULT_LOCATION.lat, lng: DEFAULT_LOCATION.lng };
  }
  const lat = Number(rawLat);
  const lng = Number(rawLng);
  if (isValidGeoPoint(lat, lng)) {
    return { lat, lng };
  }
  // Nettoie d'éventuelles coordonnées corrompues (ex. (0, 0))
  clearStoredLocation();
  return { lat: DEFAULT_LOCATION.lat, lng: DEFAULT_LOCATION.lng };
}

export function storeLocation(
  lat: number,
  lng: number,
  opts?: { source?: "gps" | "city"; city?: string }
): void {
  if (typeof window === "undefined") return;
  if (!isValidGeoPoint(lat, lng)) return;
  const source = opts?.source ?? "gps";
  window.localStorage.setItem(KEY_LAT, String(lat));
  window.localStorage.setItem(KEY_LNG, String(lng));
  window.localStorage.setItem(KEY_SOURCE, source);
  if (source === "gps") {
    window.localStorage.setItem(KEY_GPS, "true");
    if (opts?.city) window.localStorage.setItem(KEY_CITY, opts.city);
    else window.localStorage.removeItem(KEY_CITY);
  } else {
    window.localStorage.removeItem(KEY_GPS);
    if (opts?.city) window.localStorage.setItem(KEY_CITY, opts.city);
  }
  notifyLocationChange();
}

export function getStoredLocationMeta(): {
  lat: number;
  lng: number;
  source: LocationSource;
  city: string;
} {
  const { lat, lng } = getStoredLocation();
  if (typeof window === "undefined") {
    return { lat, lng, source: "default", city: DEFAULT_LOCATION.city };
  }
  const rawLat = window.localStorage.getItem(KEY_LAT);
  if (!rawLat) {
    return { lat: DEFAULT_LOCATION.lat, lng: DEFAULT_LOCATION.lng, source: "default", city: DEFAULT_LOCATION.city };
  }
  if (window.localStorage.getItem(KEY_GPS) === "true") {
    return {
      lat,
      lng,
      source: "gps",
      city: window.localStorage.getItem(KEY_CITY) || "",
    };
  }
  const savedSource = window.localStorage.getItem(KEY_SOURCE);
  const savedCity = window.localStorage.getItem(KEY_CITY) || "";
  if (savedSource === "city" || savedCity) {
    return { lat, lng, source: "city", city: savedCity || DEFAULT_LOCATION.city };
  }
  return { lat, lng, source: "default", city: DEFAULT_LOCATION.city };
}

export function hasRealGps(): boolean {
  if (typeof window === "undefined") return false;
  const rawLat = window.localStorage.getItem(KEY_LAT);
  const rawLng = window.localStorage.getItem(KEY_LNG);
  if (!rawLat || !rawLng) return false;
  return (
    window.localStorage.getItem(KEY_GPS) === "true" &&
    isValidGeoPoint(Number(rawLat), Number(rawLng))
  );
}

export function isUsingDefaultPosition(): boolean {
  return getStoredLocationMeta().source === "default";
}

/**
 * Synchronise la localisation locale avec le profil Firestore au chargement de la session,
 * sans écraser une position GPS déjà active sur cet appareil.
 */
export function syncLocationFromUser(user?: {
  lat?: number | null;
  lng?: number | null;
  city?: string | null;
}): void {
  if (typeof window === "undefined" || !user) return;
  if (hasRealGps()) return;

  if (typeof user.lat === "number" && typeof user.lng === "number" && isValidGeoPoint(user.lat, user.lng)) {
    const isCustom =
      Math.abs(user.lat - DEFAULT_LOCATION.lat) > 0.002 ||
      Math.abs(user.lng - DEFAULT_LOCATION.lng) > 0.002 ||
      Boolean(user.city && user.city.toLowerCase() !== DEFAULT_LOCATION.city.toLowerCase());
    if (isCustom) {
      storeLocation(user.lat, user.lng, {
        source: "city",
        city: user.city || DEFAULT_LOCATION.city,
      });
      return;
    }
  }

  if (user.city && user.city.trim()) {
    const cityMatch = lookupCityCoords(user.city);
    if (cityMatch) {
      storeLocation(cityMatch.lat, cityMatch.lng, {
        source: "city",
        city: cityMatch.city,
      });
    }
  }
}

export function requestLocation(): Promise<StoredLocation> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("geolocation" in navigator)) {
      reject(new Error("Géolocalisation non disponible sur ce navigateur."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        if (!isValidGeoPoint(latitude, longitude)) {
          reject(new Error("Coordonnées GPS invalides reçues."));
          return;
        }
        storeLocation(latitude, longitude, { source: "gps" });
        resolve({ lat: latitude, lng: longitude });
      },
      () => reject(new Error("Position refusée — choisissez votre ville ou autorisez le GPS.")),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  });
}
