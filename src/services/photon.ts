import type { Place } from '../types';

type PhotonProperties = {
  osm_id?: number;
  osm_type?: string;
  osm_key?: string;
  osm_value?: string;
  type?: string;
  name?: string;
  housenumber?: string;
  street?: string;
  postcode?: string;
  city?: string;
  district?: string;
  county?: string;
  state?: string;
  country?: string;
};

type PhotonFeature = {
  geometry?: { coordinates?: [number, number] };
  properties?: PhotonProperties;
};

type PhotonResponse = {
  features?: PhotonFeature[];
};

const PHOTON_API = 'https://photon.komoot.io/api/';
const PHOTON_REVERSE = 'https://photon.komoot.io/reverse';
const searchCache = new Map<string, Place[]>();
const MAX_CACHE_ENTRIES = 60;

function clean(value: string | undefined | null): string {
  return (value ?? '').trim();
}

function buildNameAndLabel(properties: PhotonProperties): { name: string; label: string } | null {
  const name = clean(properties.name);
  const street = [clean(properties.housenumber), clean(properties.street)].filter(Boolean).join(' ');
  const city = clean(properties.city);
  const fallbackName = street || city || clean(properties.county) || clean(properties.state);
  const finalName = name || fallbackName;
  if (!finalName) return null;

  const parts: string[] = [finalName];
  const add = (value: string) => {
    if (value && !parts.includes(value)) parts.push(value);
  };
  if (street && street !== finalName) add(street);
  add(city);
  add(clean(properties.county));
  add(clean(properties.state));
  add(clean(properties.country));

  return { name: finalName, label: parts.join(', ') };
}

function featureToPlace(feature: PhotonFeature, source: Place['source']): Place | null {
  const coords = feature.geometry?.coordinates;
  const properties = feature.properties;
  if (!coords || coords.length < 2 || !properties) return null;
  const lon = Number(coords[0]);
  const lat = Number(coords[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;

  const names = buildNameAndLabel(properties);
  if (!names) return null;

  const osmId = properties.osm_id != null ? `${properties.osm_type ?? 'osm'}/${properties.osm_id}` : '';
  return {
    id: `${source}-${osmId || `${lat.toFixed(5)},${lon.toFixed(5)}`}`,
    name: names.name,
    label: names.label,
    lat,
    lon,
    source,
  };
}

export async function searchPlaces(query: string, signal?: AbortSignal): Promise<Place[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const cacheKey = trimmed.toLowerCase();
  const cached = searchCache.get(cacheKey);
  if (cached) return cached;

  const params = new URLSearchParams({ q: trimmed, limit: '6', lang: 'en' });
  const response = await fetch(`${PHOTON_API}?${params.toString()}`, {
    signal,
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(`Place search failed (${response.status})`);
  }

  const data = (await response.json()) as PhotonResponse;
  const seen = new Set<string>();
  const places: Place[] = [];
  for (const feature of data.features ?? []) {
    const place = featureToPlace(feature, 'search');
    if (!place || seen.has(place.id)) continue;
    seen.add(place.id);
    places.push(place);
  }

  if (searchCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = searchCache.keys().next().value;
    if (oldest) searchCache.delete(oldest);
  }
  searchCache.set(cacheKey, places);
  return places;
}

/** Turn a GPS fix into a readable place. Falls back to coordinates if Photon is unavailable. */
export async function reverseGeocode(lat: number, lon: number): Promise<Place> {
  const fallback: Place = {
    id: `gps-${lat.toFixed(5)},${lon.toFixed(5)}`,
    name: 'Dropped pin',
    label: `${lat.toFixed(5)}, ${lon.toFixed(5)}`,
    lat,
    lon,
    source: 'gps',
  };

  try {
    const params = new URLSearchParams({ lat: String(lat), lon: String(lon), lang: 'en', limit: '1' });
    const response = await fetch(`${PHOTON_REVERSE}?${params.toString()}`, {
      signal: AbortSignal.timeout(8000),
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return fallback;
    const data = (await response.json()) as PhotonResponse;
    const place = data.features?.length ? featureToPlace(data.features[0], 'gps') : null;
    if (!place) return fallback;
    return { ...place, lat, lon };
  } catch {
    return fallback;
  }
}
