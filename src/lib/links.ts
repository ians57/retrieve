import type { Place, TransitLeg } from '../types';

export type GoogleTravelMode = 'transit' | 'driving' | 'walking';

const BUSTIMES_TIMEZONES = new Set(['Europe/London', 'Europe/Dublin']);
const BUSTIMES_STOP_PREFIXES = ['gb-', 'ie-', 'uk-'];

/** UK and Ireland stops use these time zones, with stop IDs as a fallback. */
function isUkOrIrelandStop(place: TransitLeg['from']): boolean {
  const zone = (place.tz ?? '').trim();
  if (zone) return BUSTIMES_TIMEZONES.has(zone);
  const stopId = (place.stopId ?? '').trim().toLowerCase();
  return BUSTIMES_STOP_PREFIXES.some((prefix) => stopId.startsWith(prefix));
}

/** Build a bustimes.org search link for a UK or Ireland bus leg. */
export function bustimesSearchUrl(leg: TransitLeg): string | null {
  if (leg.mode !== 'BUS') return null;
  if (!isUkOrIrelandStop(leg.from) || !isUkOrIrelandStop(leg.to)) return null;
  const line = (leg.routeShortName ?? '').trim();
  const operator = (leg.agencyName ?? '').trim();
  const query = [line, operator].filter(Boolean).join(' ');
  if (!query) return null;
  const params = new URLSearchParams({ q: query });
  return `https://bustimes.org/search?${params.toString()}`;
}

const BUSTIMES_API = 'https://bustimes.org/api';

type BustimesService = {
  id: number;
  slug: string;
  line_name?: string | null;
  mode?: string | null;
};

type BustimesTrip = {
  id: number;
  start?: string | null;
  end?: string | null;
  headsign?: string | null;
};

/** Bustimes.org uses the stop code part of the Transitous stop id (after the last underscore). */
function bustimesStopId(leg: TransitLeg): string | null {
  if (!isUkOrIrelandStop(leg.from)) return null;
  const raw = (leg.from.stopId ?? '').trim();
  if (!raw) return null;
  const part = raw.includes('_') ? raw.slice(raw.lastIndexOf('_') + 1) : raw;
  return part.length >= 4 ? part : null;
}

function localDate(iso: string, tz: string): string | null {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return null;
  try {
    // en-CA formats as YYYY-MM-DD.
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return null;
  }
}

function localTime(iso: string, tz: string): string | null {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return null;
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(date);
  } catch {
    return null;
  }
}

/** Transitous trip ids start with the service date and trip start time, like 20261230_12:05_... */
function tripIdDate(tripId?: string | null): string | null {
  const match = /^(\d{4})(\d{2})(\d{2})_/.exec(tripId ?? '');
  return match ? `${match[1]}-${match[2]}-${match[3]}` : null;
}

function tripIdStartTime(tripId?: string | null): string | null {
  const match = /^\d{8}_(\d{2}):(\d{2})(?:_|$)/.exec(tripId ?? '');
  return match ? `${match[1]}:${match[2]}` : null;
}

async function bustimesJson<T>(url: string): Promise<T | null> {
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

const bustimesTripCache = new Map<string, Promise<string | null>>();

async function fetchBustimesTripUrl(leg: TransitLeg): Promise<string | null> {
  const stopId = bustimesStopId(leg);
  const line = (leg.routeShortName ?? '').trim();
  if (leg.mode !== 'BUS' || !stopId || !line) return null;
  const tz = (leg.from.tz ?? '').trim() || 'Europe/London';
  const date = tripIdDate(leg.tripId) ?? localDate(leg.startTime, tz);
  if (!date) return null;

  const services = await bustimesJson<{ results?: BustimesService[] }>(
    `${BUSTIMES_API}/services/?stops=${encodeURIComponent(stopId)}&limit=100`,
  );
  const serviceList = services?.results ?? [];
  if (serviceList.length === 0) return null;
  const lowerLine = line.toLowerCase();
  const lineMatches = serviceList.filter((item) => (item.line_name ?? '').trim().toLowerCase() === lowerLine);
  const service = lineMatches[0] ?? (serviceList.length === 1 ? serviceList[0] : null);
  if (!service) return null;

  const trips = await bustimesJson<{ results?: BustimesTrip[] }>(
    `${BUSTIMES_API}/trips/?service=${service.id}&date=${encodeURIComponent(date)}&limit=200`,
  );
  const tripList = trips?.results ?? [];
  if (tripList.length === 0) return null;

  const wantedStart = tripIdStartTime(leg.tripId);
  const legTime = localTime(leg.startTime, tz);
  const candidates = tripList.filter((trip) => {
    const start = (trip.start ?? '').slice(0, 5);
    if (!start) return false;
    if (wantedStart) return start === wantedStart;
    const end = (trip.end ?? '').slice(0, 5);
    return Boolean(legTime && start <= legTime && legTime <= end);
  });
  if (candidates.length === 0) return null;

  const headsign = (leg.headsign || leg.tripTo?.name || '').trim().toLowerCase();
  const best =
    (headsign
      ? candidates.find((trip) => (trip.headsign ?? '').trim().toLowerCase() === headsign)
      : undefined) ?? candidates[0];
  return `https://bustimes.org/trips/${best.id}`;
}

/** Resolve the exact bustimes.org trip page for a UK or Ireland bus leg. */
export function resolveBustimesTripUrl(leg: TransitLeg): Promise<string | null> {
  const key = [
    leg.from.stopId ?? '',
    leg.routeShortName ?? '',
    leg.tripId ?? leg.startTime,
    leg.headsign ?? '',
  ].join('|');
  let pending = bustimesTripCache.get(key);
  if (!pending) {
    pending = fetchBustimesTripUrl(leg).catch(() => null);
    bustimesTripCache.set(key, pending);
  }
  return pending;
}

export function googleDirectionsUrl(origin: Place, destination: Place, mode: GoogleTravelMode): string {
  const params = new URLSearchParams({
    api: '1',
    origin: `${origin.lat},${origin.lon}`,
    destination: `${destination.lat},${destination.lon}`,
    travelmode: mode,
  });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function googleTaxiSearchUrl(place: Place): string {
  const params = new URLSearchParams({
    api: '1',
    query: `taxi near ${place.lat.toFixed(5)}, ${place.lon.toFixed(5)}`,
  });
  return `https://www.google.com/maps/search/?${params.toString()}`;
}
