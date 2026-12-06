"use client";

import {
  geocodeCity,
  isValidGeoPoint,
  lookupCityCoords,
  reverseGeocodeCoords,
  SUGGESTED_CITIES,
  validateGpsReading,
} from "@/lib/geo";

export type StoredLocation = {
  lat: number;
  lng: number;
  city?: string;
  district?: string;
  accuracy?: number;
};
export type LocationSource = "gps" | "city" | "unset";

export { geocodeCity, isValidGeoPoint, lookupCityCoords, reverseGeocodeCoords, SUGGESTED_CITIES };

const KEY_LAT = "pj_lat";
const KEY_LNG = "pj_lng";
const KEY_GPS = "pj_gps_granted";
const KEY_SOURCE = "pj_location_source";
const KEY_CITY = "pj_location_city";
const KEY_UID = "pj_location_uid";
export const LOCATION_EVENT = "pj:location-changed";

function notifyLocationChange() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(LOCATION_EVENT));
  }
}

export function clearStoredLocation(notify = false): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(KEY_LAT);
  window.localStorage.removeItem(KEY_LNG);
  window.localStorage.removeItem(KEY_GPS);
  window.localStorage.removeItem(KEY_SOURCE);
  window.localStorage.removeItem(KEY_CITY);
  window.localStorage.removeItem(KEY_UID);
  if (notify) notifyLocationChange();
}

/**
 * Lit la localisation mémorisée. Retourne `null` si non définie (jamais "Paris" simulé).
 */
export function getStoredLocation(): StoredLocation | null {
  if (typeof window === "undefined") return null;
  const rawLat = window.localStorage.getItem(KEY_LAT);
  const rawLng = window.localStorage.getItem(KEY_LNG);
  const source = window.localStorage.getItem(KEY_SOURCE);
  if (rawLat === null || rawLng === null || rawLat.trim() === "" || rawLng.trim() === "") {
    return null;
  }
  const lat = Number(rawLat);
  const lng = Number(rawLng);
  if (!isValidGeoPoint(lat, lng) || (source !== "gps" && source !== "city")) {
    clearStoredLocation(false);
    return null;
  }
  const city = window.localStorage.getItem(KEY_CITY) || undefined;
  return { lat, lng, city };
}

export function storeLocation(
  lat: number,
  lng: number,
  opts?: { source?: "gps" | "city"; city?: string; userId?: string }
): void {
  if (typeof window === "undefined") return;
  if (!isValidGeoPoint(lat, lng)) return;
  const source = opts?.source ?? "gps";
  window.localStorage.setItem(KEY_LAT, String(lat));
  window.localStorage.setItem(KEY_LNG, String(lng));
  window.localStorage.setItem(KEY_SOURCE, source);
  if (source === "gps") {
    window.localStorage.setItem(KEY_GPS, "true");
  } else {
    window.localStorage.removeItem(KEY_GPS);
  }
  if (opts?.city && opts.city.trim()) {
    window.localStorage.setItem(KEY_CITY, opts.city.trim());
  } else {
    window.localStorage.removeItem(KEY_CITY);
  }
  if (opts?.userId) {
    window.localStorage.setItem(KEY_UID, opts.userId);
  }
  notifyLocationChange();
}

export function getStoredLocationMeta(): {
  lat: number | null;
  lng: number | null;
  source: LocationSource;
  city: string;
} {
  const loc = getStoredLocation();
  if (!loc || typeof window === "undefined") {
    return { lat: null, lng: null, source: "unset", city: "" };
  }
  const source = window.localStorage.getItem(KEY_SOURCE) === "gps" ? "gps" : "city";
  const city = window.localStorage.getItem(KEY_CITY) || "";
  return { lat: loc.lat, lng: loc.lng, source, city };
}

export function hasRealGps(): boolean {
  return getStoredLocationMeta().source === "gps";
}

export function isUsingDefaultPosition(): boolean {
  return getStoredLocationMeta().source === "unset";
}

/**
 * Synchronise la localisation locale avec le compte connecté (isolée par `user.id`),
 * sans jamais hériter de l'emplacement d'un autre compte ni simuler "Paris".
 */
export function syncLocationFromUser(user?: {
  id?: string;
  lat?: number | null;
  lng?: number | null;
  city?: string | null;
}): void {
  if (typeof window === "undefined" || !user) return;

  const prevUid = window.localStorage.getItem(KEY_UID);
  if (user.id && prevUid && prevUid !== user.id) {
    clearStoredLocation(false);
  }

  if (hasRealGps()) {
    if (user.id) window.localStorage.setItem(KEY_UID, user.id);
    return;
  }

  if (typeof user.lat === "number" && typeof user.lng === "number" && isValidGeoPoint(user.lat, user.lng)) {
    const cleanCity = (user.city || "").trim();
    const cur = getStoredLocationMeta();
    const sameCoords =
      cur.lat !== null &&
      cur.lng !== null &&
      Math.abs(cur.lat - user.lat) < 0.002 &&
      Math.abs(cur.lng - user.lng) < 0.002;
    if (!sameCoords || cur.city !== cleanCity) {
      storeLocation(user.lat, user.lng, {
        source: "city",
        city: cleanCity,
        userId: user.id,
      });
    } else if (user.id) {
      window.localStorage.setItem(KEY_UID, user.id);
    }
    return;
  }

  if (user.city && user.city.trim()) {
    const cityMatch = lookupCityCoords(user.city);
    if (cityMatch) {
      storeLocation(cityMatch.lat, cityMatch.lng, {
        source: "city",
        city: cityMatch.city,
        userId: user.id,
      });
      return;
    }
  }

  if (getStoredLocationMeta().source !== "unset") {
    clearStoredLocation(true);
  }
}

export function requestLocation(userId?: string): Promise<StoredLocation> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("geolocation" in navigator)) {
      reject(new Error("Géolocalisation non disponible sur ce navigateur."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        const check = validateGpsReading({ lat: latitude, lng: longitude, accuracy });
        if (!check.ok) {
          reject(new Error(check.error));
          return;
        }
        const rev = await reverseGeocodeCoords(check.lat, check.lng);
        const resolvedLabel = rev?.label || "";
        storeLocation(check.lat, check.lng, {
          source: "gps",
          city: resolvedLabel,
          userId,
        });
        resolve({
          lat: check.lat,
          lng: check.lng,
          city: resolvedLabel,
          district: rev?.district || "",
          accuracy,
        });
      },
      () =>
        reject(
          new Error(
            "Position GPS refusée ou bloquée (VPN/navigateur). Choisissez votre ville manuellement."
          )
        ),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  });
}
