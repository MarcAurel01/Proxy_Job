import { DEFAULT_LOCATION } from "./constants";
import { haversineKm } from "./distance";

export type GeoPoint = { lat: number; lng: number };

const CITY_ENTRIES: ReadonlyArray<{ city: string; lat: number; lng: number }> = [
  // Bénin & Afrique de l'Ouest / Afrique francophone en tête
  { city: "Cotonou", lat: 6.3703, lng: 2.3912 },
  { city: "Abomey-Calavi", lat: 6.4485, lng: 2.3557 },
  { city: "Porto-Novo", lat: 6.4969, lng: 2.6289 },
  { city: "Parakou", lat: 9.3372, lng: 2.6303 },
  { city: "Ouidah", lat: 6.3631, lng: 2.0851 },
  { city: "Bohicon", lat: 7.1783, lng: 2.0667 },
  { city: "Abomey", lat: 7.1853, lng: 1.9912 },
  { city: "Natitingou", lat: 10.3042, lng: 1.3796 },
  { city: "Djougou", lat: 9.7085, lng: 1.666 },
  { city: "Kandi", lat: 11.1342, lng: 2.9386 },
  { city: "Lokossa", lat: 6.6387, lng: 1.7167 },
  { city: "Abidjan", lat: 5.36, lng: -4.0083 },
  { city: "Bouaké", lat: 7.6939, lng: -5.0303 },
  { city: "Yamoussoukro", lat: 6.8276, lng: -5.2893 },
  { city: "San-Pédro", lat: 4.7485, lng: -6.6363 },
  { city: "Korhogo", lat: 9.458, lng: -5.6296 },
  { city: "Lomé", lat: 6.1319, lng: 1.2228 },
  { city: "Kara", lat: 9.5511, lng: 1.1861 },
  { city: "Sokodé", lat: 8.9833, lng: 1.1333 },
  { city: "Dakar", lat: 14.7167, lng: -17.4677 },
  { city: "Thiès", lat: 14.7886, lng: -16.926 },
  { city: "Saint-Louis", lat: 16.0179, lng: -16.4896 },
  { city: "Douala", lat: 4.0511, lng: 9.7679 },
  { city: "Yaoundé", lat: 3.848, lng: 11.5021 },
  { city: "Ouagadougou", lat: 12.3714, lng: -1.5197 },
  { city: "Bobo-Dioulasso", lat: 11.1771, lng: -4.2979 },
  { city: "Bamako", lat: 12.6392, lng: -8.0029 },
  { city: "Niamey", lat: 13.5116, lng: 2.1254 },
  { city: "Conakry", lat: 9.6412, lng: -13.5784 },
  { city: "Kinshasa", lat: -4.4419, lng: 15.2663 },
  { city: "Brazzaville", lat: -4.2634, lng: 15.2429 },
  { city: "Libreville", lat: 0.4162, lng: 9.4673 },
  { city: "Accra", lat: 5.6037, lng: -0.187 },
  { city: "Lagos", lat: 6.5244, lng: 3.3792 },
  { city: "Nairobi", lat: -1.2921, lng: 36.8219 },
  { city: "Casablanca", lat: 33.5731, lng: -7.5898 },
  { city: "Rabat", lat: 34.0209, lng: -6.8416 },
  { city: "Marrakech", lat: 31.6295, lng: -7.9811 },
  { city: "Tunis", lat: 36.8065, lng: 10.1815 },
  { city: "Alger", lat: 36.7538, lng: 3.0588 },
  // Europe, Amérique & reste du monde (ordre international équilibré)
  { city: "Paris", lat: 48.8566, lng: 2.3522 },
  { city: "Bruxelles", lat: 50.8503, lng: 4.3517 },
  { city: "Genève", lat: 46.2044, lng: 6.1432 },
  { city: "Montréal", lat: 45.5017, lng: -73.5673 },
  { city: "Québec", lat: 46.8139, lng: -71.208 },
  { city: "Lyon", lat: 45.764, lng: 4.8357 },
  { city: "Marseille", lat: 43.2965, lng: 5.3698 },
  { city: "Londres", lat: 51.5072, lng: -0.1276 },
  { city: "Madrid", lat: 40.4168, lng: -3.7038 },
  { city: "Lisbonne", lat: 38.7223, lng: -9.1393 },
  { city: "Rome", lat: 41.9028, lng: 12.4964 },
  { city: "Berlin", lat: 52.52, lng: 13.405 },
  { city: "New York", lat: 40.7128, lng: -74.006 },
  { city: "Lausanne", lat: 46.5197, lng: 6.6323 },
  { city: "Liège", lat: 50.6326, lng: 5.5797 },
  { city: "Toulouse", lat: 43.6047, lng: 1.4442 },
  { city: "Nice", lat: 43.7102, lng: 7.262 },
  { city: "Nantes", lat: 47.2184, lng: -1.5536 },
  { city: "Montpellier", lat: 43.6108, lng: 3.8767 },
  { city: "Strasbourg", lat: 48.5734, lng: 7.7521 },
  { city: "Bordeaux", lat: 44.8378, lng: -0.5792 },
  { city: "Lille", lat: 50.6292, lng: 3.0573 },
  { city: "Rennes", lat: 48.1173, lng: -1.6778 },
  { city: "Grenoble", lat: 45.1885, lng: 5.7245 },
  { city: "Monaco", lat: 43.7384, lng: 7.4246 },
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
 * Géocode librement n'importe quelle ville dans le monde (Nominatim OSM mondial en priorité,
 * répertoire international rapide et API adresse en repli).
 */
export async function geocodeCity(
  city?: string | null
): Promise<{ city: string; lat: number; lng: number } | null> {
  const local = lookupCityCoords(city);
  if (local) return local;
  if (!city || !city.trim()) return null;

  const queryText = city.trim();

  // 1. Nominatim OpenStreetMap (recherche mondiale libre sans restriction de pays)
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
    `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(queryText)}&addressdetails=1&limit=1&accept-language=fr`,
    4500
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

  // 2. Repli secondaire si Nominatim n'a rien renvoyé
  const fallbackData = await fetchJsonWithTimeout<{
    features?: Array<{
      geometry?: { coordinates?: [number, number] };
      properties?: { city?: string; municipality?: string; label?: string };
    }>;
  }>(
    `https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(queryText)}&type=municipality&limit=1`
  );
  const fallbackFirst = fallbackData?.features?.[0];
  if (fallbackFirst?.geometry?.coordinates && fallbackFirst.geometry.coordinates.length >= 2) {
    const [lng, lat] = fallbackFirst.geometry.coordinates;
    if (isValidGeoPoint(lat, lng)) {
      return {
        city: fallbackFirst.properties?.city || fallbackFirst.properties?.municipality || fallbackFirst.properties?.label || queryText,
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

  // Masque la précision exacte au niveau quartier (~100 m) avant interrogation des services tiers
  const approxLat = Math.round(lat * 1000) / 1000;
  const approxLng = Math.round(lng * 1000) / 1000;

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
    `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(approxLat)}&lon=${encodeURIComponent(approxLng)}&zoom=16&addressdetails=1&accept-language=fr`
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

  // 2. Repli API adresse France (coordonnées arrondies pour préserver la vie privée)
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
    `https://api-adresse.data.gouv.fr/reverse/?lon=${encodeURIComponent(approxLng)}&lat=${encodeURIComponent(approxLat)}`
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
