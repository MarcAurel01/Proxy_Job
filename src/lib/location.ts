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

const LEGACY_LOCATION_KEYS = [
  "pj_lat",
  "pj_lng",
  "pj_gps_granted",
  "pj_location_source",
  "pj_location_city",
  "pj_location_uid",
] as const;
export const LOCATION_EVENT = "pj:location-changed";

let memoryLocation: {
  lat: number;
  lng: number;
  source: LocationSource;
  city: string;
  userId: string;
} | null = null;

function scrubLegacyLocalStorage(): void {
  if (typeof window === "undefined") return;
  try {
    for (const key of LEGACY_LOCATION_KEYS) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Stockage local bloqué : ignoré
  }
}

function notifyLocationChange() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(LOCATION_EVENT));
  }
}

export function clearStoredLocation(notify = false): void {
  if (typeof window === "undefined") return;
  memoryLocation = null;
  scrubLegacyLocalStorage();
  if (notify) notifyLocationChange();
}

/**
 * Lit la localisation mémorisée en mémoire uniquement (jamais persistée en localStorage).
 * Retourne `null` si non définie (jamais "Paris" simulé).
 */
export function getStoredLocation(): StoredLocation | null {
  if (typeof window === "undefined") return null;
  scrubLegacyLocalStorage();
  if (!memoryLocation) return null;
  if (
    !isValidGeoPoint(memoryLocation.lat, memoryLocation.lng) ||
    (memoryLocation.source !== "gps" && memoryLocation.source !== "city")
  ) {
    clearStoredLocation(false);
    return null;
  }
  return {
    lat: memoryLocation.lat,
    lng: memoryLocation.lng,
    city: memoryLocation.city || undefined,
  };
}

export function storeLocation(
  lat: number,
  lng: number,
  opts?: { source?: "gps" | "city"; city?: string; userId?: string }
): void {
  if (typeof window === "undefined") return;
  scrubLegacyLocalStorage();
  if (!isValidGeoPoint(lat, lng)) return;
  const source = opts?.source ?? "gps";
  memoryLocation = {
    lat,
    lng,
    source,
    city: opts?.city?.trim() ?? "",
    userId: opts?.userId ?? memoryLocation?.userId ?? "",
  };
  notifyLocationChange();
}

export function getStoredLocationMeta(): {
  lat: number | null;
  lng: number | null;
  source: LocationSource;
  city: string;
} {
  const loc = getStoredLocation();
  if (!loc || typeof window === "undefined" || !memoryLocation) {
    return { lat: null, lng: null, source: "unset", city: "" };
  }
  return {
    lat: loc.lat,
    lng: loc.lng,
    source: memoryLocation.source,
    city: memoryLocation.city,
  };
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

  const prevUid = memoryLocation?.userId ?? null;
  if (user.id && prevUid !== user.id) {
    clearStoredLocation(false);
  }

  if (hasRealGps()) {
    if (user.id && memoryLocation) {
      memoryLocation = { ...memoryLocation, userId: user.id };
    }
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
    } else if (user.id && memoryLocation) {
      memoryLocation = { ...memoryLocation, userId: user.id };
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
      reject(new Error("Géolocalisation non disponible sur cet appareil."));
      return;
    }

    const handleSuccess = async (pos: GeolocationPosition) => {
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
    };

    const handleFinalError = (err?: GeolocationPositionError) => {
      if (err?.code === 1) {
        reject(
          new Error(
            "Autorisation de localisation refusée. Activez la localisation du téléphone ou choisissez votre ville manuellement."
          )
        );
        return;
      }
      reject(
        new Error(
          "Impossible de récupérer la position du téléphone pour le moment. Vérifiez que le GPS est activé ou choisissez votre ville."
        )
      );
    };

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void handleSuccess(pos);
      },
      (err) => {
        // Si le GPS haute précision échoue ou expire (ex. en intérieur), bascule vers la localisation réseau/Wi-Fi du téléphone
        if (err.code === 2 || err.code === 3) {
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              void handleSuccess(pos);
            },
            handleFinalError,
            { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
          );
          return;
        }
        handleFinalError(err);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  });
}
