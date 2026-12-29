import type { Place } from '../types';

export type GoogleTravelMode = 'transit' | 'driving' | 'walking';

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
