import type { LatLon } from '../types';

/**
 * Decode a Google-style encoded polyline.
 * MOTIS v6 returns polylines with precision 6. OSRM GeoJSON uses plain coordinates.
 */
export function decodePolyline(encoded: string, precision = 6): LatLon[] {
  const coords: LatLon[] = [];
  if (!encoded) return coords;

  const factor = 10 ** precision;
  let index = 0;
  let lat = 0;
  let lon = 0;

  const nextValue = (): number => {
    let result = 1;
    let shift = 0;
    let byte = 0x20;
    do {
      byte = encoded.charCodeAt(index++) - 63 - 1;
      result += byte << shift;
      shift += 5;
    } while (byte >= 0x1f && index < encoded.length);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };

  while (index < encoded.length) {
    lat += nextValue();
    if (index >= encoded.length) break;
    lon += nextValue();
    coords.push([lat / factor, lon / factor]);
  }

  return coords;
}
