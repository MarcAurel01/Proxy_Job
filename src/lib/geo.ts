import { DEFAULT_LOCATION } from "./constants";
import { haversineKm } from "./distance";

export type GeoPoint = { lat: number; lng: number };

const CITY_ENTRIES: ReadonlyArray<{ city: string; lat: number; lng: number }> = [
  { city: "Paris", lat: 48.8566, lng: 2.3522 },
  { city: "Marseille", lat: 43.2965, lng: 5.3698 },
  { city: "Lyon", lat: 45.764, lng: 4.8357 },
  { city: "Toulouse", lat: 43.6047, lng: 1.4442 },
  { city: "Nice", lat: 43.7102, lng: 7.262 },
  { city: "Nantes", lat: 47.2184, lng: -1.5536 },
  { city: "Montpellier", lat: 43.6108, lng: 3.8767 },
  { city: "Strasbourg", lat: 48.5734, lng: 7.7521 },
  { city: "Bordeaux", lat: 44.8378, lng: -0.5792 },
  { city: "Lille", lat: 50.6292, lng: 3.0573 },
  { city: "Rennes", lat: 48.1173, lng: -1.6778 },
  { city: "Reims", lat: 49.2583, lng: 4.0317 },
  { city: "Toulon", lat: 43.1242, lng: 5.928 },
  { city: "Saint-Étienne", lat: 45.4397, lng: 4.3872 },
  { city: "Le Havre", lat: 49.4944, lng: 0.1079 },
  { city: "Grenoble", lat: 45.1885, lng: 5.7245 },
  { city: "Dijon", lat: 47.322, lng: 5.0415 },
  { city: "Angers", lat: 47.4784, lng: -0.5632 },
  { city: "Nîmes", lat: 43.8367, lng: 4.3601 },
  { city: "Villeurbanne", lat: 45.7676, lng: 4.8798 },
  { city: "Clermont-Ferrand", lat: 45.7772, lng: 3.087 },
  { city: "Le Mans", lat: 48.0061, lng: 0.1996 },
  { city: "Aix-en-Provence", lat: 43.5297, lng: 5.4474 },
  { city: "Brest", lat: 48.3904, lng: -4.4861 },
  { city: "Tours", lat: 47.3941, lng: 0.6848 },
  { city: "Amiens", lat: 49.8941, lng: 2.2958 },
  { city: "Limoges", lat: 45.8336, lng: 1.2611 },
  { city: "Annecy", lat: 45.8992, lng: 6.1294 },
  { city: "Perpignan", lat: 42.6887, lng: 2.8948 },
  { city: "Boulogne-Billancourt", lat: 48.8397, lng: 2.2399 },
  { city: "Metz", lat: 49.1193, lng: 6.1757 },
  { city: "Besançon", lat: 47.2378, lng: 6.0241 },
  { city: "Orléans", lat: 47.9029, lng: 1.9093 },
  { city: "Saint-Denis", lat: 48.9362, lng: 2.3574 },
  { city: "Argenteuil", lat: 48.9472, lng: 2.2467 },
  { city: "Rouen", lat: 49.4432, lng: 1.0999 },
  { city: "Mulhouse", lat: 47.7508, lng: 7.3359 },
  { city: "Montreuil", lat: 48.8638, lng: 2.4485 },
  { city: "Caen", lat: 49.1829, lng: -0.3707 },
  { city: "Nancy", lat: 48.6921, lng: 6.1844 },
  { city: "Roubaix", lat: 50.6927, lng: 3.1778 },
  { city: "Tourcoing", lat: 50.7239, lng: 3.1612 },
  { city: "Nanterre", lat: 48.8924, lng: 2.2069 },
  { city: "Avignon", lat: 43.9493, lng: 4.8055 },
  { city: "Créteil", lat: 48.7904, lng: 2.4556 },
  { city: "Dunkerque", lat: 51.0344, lng: 2.3768 },
  { city: "Poitiers", lat: 46.5802, lng: 0.3404 },
  { city: "Versailles", lat: 48.8014, lng: 2.1301 },
  { city: "Courbevoie", lat: 48.8973, lng: 2.2567 },
  { city: "Vitry-sur-Seine", lat: 48.7875, lng: 2.3928 },
  { city: "Pau", lat: 43.2951, lng: -0.3708 },
  { city: "La Rochelle", lat: 46.1603, lng: -1.1511 },
  { city: "Antibes", lat: 43.5804, lng: 7.1251 },
  { city: "Cannes", lat: 43.5528, lng: 7.0174 },
  { city: "Calais", lat: 50.9513, lng: 1.8587 },
  { city: "Béziers", lat: 43.3442, lng: 3.2158 },
  { city: "Saint-Nazaire", lat: 47.2735, lng: -2.2138 },
  { city: "Colmar", lat: 48.0794, lng: 7.3585 },
  { city: "Bourges", lat: 47.081, lng: 2.3988 },
  { city: "Ajaccio", lat: 41.9192, lng: 8.7386 },
  { city: "Bastia", lat: 42.6973, lng: 9.4509 },
  { city: "Quimper", lat: 47.9975, lng: -4.0979 },
  { city: "Valenciennes", lat: 50.3571, lng: 3.5183 },
  { city: "Chambéry", lat: 45.5646, lng: 5.9178 },
  { city: "Troyes", lat: 48.2973, lng: 4.0744 },
  { city: "Lorient", lat: 47.7482, lng: -3.3702 },
  { city: "Niort", lat: 46.3237, lng: -0.4648 },
  { city: "Bayonne", lat: 43.4929, lng: -1.4748 },
  { city: "Bruxelles", lat: 50.8503, lng: 4.3517 },
  { city: "Liège", lat: 50.6326, lng: 5.5797 },
  { city: "Genève", lat: 46.2044, lng: 6.1432 },
  { city: "Lausanne", lat: 46.5197, lng: 6.6323 },
  { city: "Monaco", lat: 43.7384, lng: 7.4246 },
  { city: "Abidjan", lat: 5.36, lng: -4.0083 },
  { city: "Dakar", lat: 14.7167, lng: -17.4677 },
  { city: "Casablanca", lat: 33.5731, lng: -7.5898 },
  { city: "Rabat", lat: 34.0209, lng: -6.8416 },
  { city: "Tunis", lat: 36.8065, lng: 10.1815 },
  { city: "Alger", lat: 36.7538, lng: 3.0588 },
  { city: "Montréal", lat: 45.5017, lng: -73.5673 },
];

export const SUGGESTED_CITIES = CITY_ENTRIES.map((c) => c.city);

function normalizeCityName(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[,()].*$/, "")
    .replace(/\b\d{4,5}\b/g, "")
    .replace(/[-'’]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const CITY_MAP = new Map(CITY_ENTRIES.map((e) => [normalizeCityName(e.city), e]));

export function formatCityDistrict(city: string, district?: string | null): string {
  const c = (city || "").trim();
  const d = (district || "").trim();
  if (!c) return d;
  if (!d) return c;
  if (d.toLowerCase() === c.toLowerCase() || c.toLowerCase().includes(d.toLowerCase())) {
    return c;
  }
  return `${c}, ${d}`;
}

export function isValidGeoPoint(lat: unknown, lng: unknown): boolean {
  if (typeof lat !== "number" || typeof lng !== "number") return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return false;
  if (lat === 0 && lng === 0) return false;
  return true;
}

function parseFiniteNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "string" && raw.trim() === "") return null;
  const n = typeof raw === "number" ? raw : Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function roundPublicCoord(val: number): number {
  return Math.round(val * 100) / 100;
}

export function validateGpsReading(input: {
  lat: unknown;
  lng: unknown;
  accuracy?: unknown;
}): { ok: true; lat: number; lng: number } | { ok: false; error: string } {
  const lat = parseFiniteNumber(input.lat);
  const lng = parseFiniteNumber(input.lng);
  if (lat === null || lng === null || !isValidGeoPoint(lat, lng)) {
    return { ok: false, error: "Coordonnées GPS invalides." };
  }
  if (input.accuracy !== undefined && input.accuracy !== null) {
    const acc = parseFiniteNumber(input.accuracy);
    if (acc === null || acc <= 0) {
      return {
        ok: false,
        error: "Signal GPS artificiel détecté. Choisissez votre ville manuellement.",
      };
    }
    if (acc > 50_000) {
      return {
        ok: false,
        error:
          "Localisation trop imprécise (VPN ou IP réseau détectée). Choisissez votre ville manuellement.",
      };
    }
  }
  return { ok: true, lat, lng };
}

export function detectLocationJumpKm(
  prev: { lat?: number | null; lng?: number | null; geoUpdatedAt?: string | null },
  nextLat: number,
  nextLng: number,
  nowMs = Date.now()
): { distanceKm: number; elapsedMinutes: number; suspicious: boolean } {
  if (
    typeof prev.lat !== "number" ||
    typeof prev.lng !== "number" ||
    !isValidGeoPoint(prev.lat, prev.lng) ||
    !prev.geoUpdatedAt
  ) {
    return { distanceKm: 0, elapsedMinutes: Infinity, suspicious: false };
  }
  const prevMs = Date.parse(prev.geoUpdatedAt);
  if (!Number.isFinite(prevMs)) {
    return { distanceKm: 0, elapsedMinutes: Infinity, suspicious: false };
  }
  const distanceKm = haversineKm(prev.lat, prev.lng, nextLat, nextLng);
  const elapsedMinutes = Math.max(0, (nowMs - prevMs) / 60_000);
  const suspicious = distanceKm > 300 && elapsedMinutes < 10;
  return { distanceKm, elapsedMinutes, suspicious };
}

export function resolveOptionalCoords(
  rawLat: unknown,
  rawLng: unknown,
  fallbackLat?: unknown,
  fallbackLng?: unknown
): GeoPoint | null {
  const lat = parseFiniteNumber(rawLat);
  const lng = parseFiniteNumber(rawLng);
  if (lat !== null && lng !== null && isValidGeoPoint(lat, lng)) {
    return { lat, lng };
  }
  const fLat = parseFiniteNumber(fallbackLat);
  const fLng = parseFiniteNumber(fallbackLng);
  if (fLat !== null && fLng !== null && isValidGeoPoint(fLat, fLng)) {
    return { lat: fLat, lng: fLng };
  }
  return null;
}

export function resolveCoords(
  rawLat: unknown,
  rawLng: unknown,
  fallbackLat: unknown = DEFAULT_LOCATION.lat,
  fallbackLng: unknown = DEFAULT_LOCATION.lng
): GeoPoint {
  return (
    resolveOptionalCoords(rawLat, rawLng, fallbackLat, fallbackLng) ?? {
      lat: DEFAULT_LOCATION.lat,
      lng: DEFAULT_LOCATION.lng,
    }
  );
}

/**
 * Recherche synchrone dans l'annuaire embarqué (correspondance exacte ou "Ville + Code postal").
 */
export function lookupCityCoords(city?: string | null): { city: string; lat: number; lng: number } | null {
  if (!city || !city.trim()) return null;
  const normalized = normalizeCityName(city);
  if (!normalized) return null;

  const exact = CITY_MAP.get(normalized);
  if (exact) return exact;

  for (const [key, entry] of CITY_MAP.entries()) {
    if (normalized.startsWith(`${key} `)) {
      return entry;
    }
  }
  return null;
}

export function nearestKnownCity(
  lat: number,
  lng: number,
  maxKm = 25
): { city: string; lat: number; lng: number; distanceKm: number } | null {
  if (!isValidGeoPoint(lat, lng)) return null;
  let best: { city: string; lat: number; lng: number; distanceKm: number } | null = null;
  for (const entry of CITY_ENTRIES) {
    const d = haversineKm(lat, lng, entry.lat, entry.lng);
    if (d <= maxKm && (!best || d < best.distanceKm)) {
      best = { ...entry, distanceKm: d };
    }
  }
  return best;
}

async function fetchJsonWithTimeout<T>(url: string, ms = 2800): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Géocode une ville dans le monde (dictionnaire, api-adresse France, puis Nominatim OSM).
 */
export async function geocodeCity(
  city?: string | null
): Promise<{ city: string; lat: number; lng: number } | null> {
  const local = lookupCityCoords(city);
  if (local) return local;
  if (!city || !city.trim()) return null;

  const queryText = city.trim();

  // 1. API officielle française (rapide et précise pour toutes les communes + quartiers en France)
  const frData = await fetchJsonWithTimeout<{
    features?: Array<{
      geometry?: { coordinates?: [number, number] };
      properties?: { city?: string; municipality?: string; label?: string };
    }>;
  }>(
    `https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(queryText)}&type=municipality&limit=1`
  );
  const frFirst = frData?.features?.[0];
  if (frFirst?.geometry?.coordinates && frFirst.geometry.coordinates.length >= 2) {
    const [lng, lat] = frFirst.geometry.coordinates;
    if (isValidGeoPoint(lat, lng)) {
      return {
        city: frFirst.properties?.city || frFirst.properties?.municipality || frFirst.properties?.label || queryText,
        lat,
        lng,
      };
    }
  }

  // 2. Nominatim OpenStreetMap (international : Afrique, Europe, Amérique, etc. + quartiers)
  const osmData = await fetchJsonWithTimeout<
    Array<{
      lat?: string;
      lon?: string;
      name?: string;
      address?: {
        city?: string;
        town?: string;
        village?: string;
        municipality?: string;
        suburb?: string;
        neighbourhood?: string;
      };
    }>
  >(
    `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(queryText)}&addressdetails=1&limit=1&accept-language=fr`
  );
  const osmFirst = osmData?.[0];
  if (osmFirst?.lat && osmFirst?.lon) {
    const lat = Number(osmFirst.lat);
    const lng = Number(osmFirst.lon);
    if (isValidGeoPoint(lat, lng)) {
      const addr = osmFirst.address;
      const cityName =
        addr?.city || addr?.town || addr?.village || addr?.municipality || osmFirst.name || queryText;
      const district = addr?.neighbourhood || addr?.suburb || "";
      return {
        city: formatCityDistrict(cityName, district),
        lat,
        lng,
      };
    }
  }

  return null;
}

/**
 * Résout le nom réel de la ville + quartier à partir des coordonnées GPS (dans le monde entier).
 * Retourne `null` si indisponible (ne simule jamais "Paris").
 */
export async function reverseGeocodeCoords(
  lat: number,
  lng: number
): Promise<{ city: string; district: string; label: string; lat: number; lng: number } | null> {
  if (!isValidGeoPoint(lat, lng)) return null;

  // 1. Nominatim OSM en priorité pour obtenir à la fois Ville ET Quartier/Sous-quartier partout dans le monde
  const osm = await fetchJsonWithTimeout<{
    name?: string;
    address?: {
      neighbourhood?: string;
      quarter?: string;
      suburb?: string;
      city_district?: string;
      borough?: string;
      city?: string;
      town?: string;
      village?: string;
      municipality?: string;
      county?: string;
      state?: string;
    };
  }>(
    `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&zoom=16&addressdetails=1&accept-language=fr`
  );

  if (osm?.address) {
    const a = osm.address;
    const cityName = (
      a.city ||
      a.town ||
      a.village ||
      a.municipality ||
      a.county ||
      a.state ||
      ""
    ).trim();
    const districtName = (
      a.neighbourhood ||
      a.quarter ||
      a.suburb ||
      a.city_district ||
      a.borough ||
      ""
    ).trim();
    if (cityName || districtName) {
      const resolvedCity = cityName || districtName;
      return {
        city: resolvedCity,
        district: districtName,
        label: formatCityDistrict(resolvedCity, districtName),
        lat,
        lng,
      };
    }
  }

  // 2. Repli API adresse France (pour les communes/quartiers/lieux-dits français)
  const fr = await fetchJsonWithTimeout<{
    features?: Array<{
      properties?: {
        city?: string;
        municipality?: string;
        district?: string;
        locality?: string;
        label?: string;
      };
    }>;
  }>(
    `https://api-adresse.data.gouv.fr/reverse/?lon=${encodeURIComponent(lng)}&lat=${encodeURIComponent(lat)}`
  );
  const props = fr?.features?.[0]?.properties;
  if (props) {
    const cityName = (props.city || props.municipality || "").trim();
    const districtName = (props.locality || props.district || "").trim();
    if (cityName || districtName) {
      const resolvedCity = cityName || districtName;
      return {
        city: resolvedCity,
        district: districtName,
        label: formatCityDistrict(resolvedCity, districtName),
        lat,
        lng,
      };
    }
  }

  // 3. Repli annuaire local si proche (<= 25 km), sans jamais forcer Paris à distance
  const near = nearestKnownCity(lat, lng, 25);
  if (near) {
    return { city: near.city, district: "", label: near.city, lat, lng };
  }

  return null;
}
