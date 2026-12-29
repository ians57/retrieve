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
