import type { Currency, Place } from '../types';

const EARTH_RADIUS_M = 6_371_000;

export function haversineMeters(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLon = toRad(bLon - aLon);
  const lat1 = toRad(aLat);
  const lat2 = toRad(bLat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const CURRENCY_OPTIONS: { code: Currency; name: string }[] = [
  { code: 'GBP', name: 'Pounds (GBP)' },
  { code: 'EUR', name: 'Euros (EUR)' },
  { code: 'USD', name: 'US dollars (USD)' },
  { code: 'CAD', name: 'Canadian dollars (CAD)' },
  { code: 'AUD', name: 'Australian dollars (AUD)' },
  { code: 'NZD', name: 'New Zealand dollars (NZD)' },
  { code: 'CHF', name: 'Swiss francs (CHF)' },
];

const REGION_TO_CURRENCY: Record<string, Currency> = {
  GB: 'GBP',
  US: 'USD',
  CA: 'CAD',
  AU: 'AUD',
  NZ: 'NZD',
  CH: 'CHF',
  LI: 'CHF',
  AT: 'EUR',
  BE: 'EUR',
  HR: 'EUR',
  CY: 'EUR',
  EE: 'EUR',
  FI: 'EUR',
  FR: 'EUR',
  DE: 'EUR',
  GR: 'EUR',
  IE: 'EUR',
  IT: 'EUR',
  LV: 'EUR',
  LT: 'EUR',
  LU: 'EUR',
  MT: 'EUR',
  NL: 'EUR',
  PT: 'EUR',
  SK: 'EUR',
  SI: 'EUR',
  ES: 'EUR',
};

export function isCurrency(value: unknown): value is Currency {
  return typeof value === 'string' && CURRENCY_OPTIONS.some((option) => option.code === value);
}

export function detectCurrency(): Currency {
  if (typeof navigator !== 'undefined') {
    try {
      const locale = new Intl.Locale(navigator.language || 'en-GB');
      const region = locale.region;
      if (region && REGION_TO_CURRENCY[region]) return REGION_TO_CURRENCY[region];
    } catch {
      // Ignore unusual browser locales and use the fallbacks below.
    }
  }

  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (zone === 'Europe/London' || zone === 'Europe/Dublin') return zone === 'Europe/Dublin' ? 'EUR' : 'GBP';
    if (zone.startsWith('Europe/')) return 'EUR';
    if (zone.startsWith('Australia/')) return 'AUD';
    if (zone === 'Pacific/Auckland') return 'NZD';
    if (zone === 'America/Toronto' || zone === 'America/Vancouver' || zone === 'America/Edmonton' || zone === 'America/Winnipeg' || zone === 'America/Halifax') return 'CAD';
    if (zone.startsWith('America/')) return 'USD';
  } catch {
    // Fall through to GBP.
  }

  return 'GBP';
}

export function isPlaceLike(value: unknown): value is Place {
  if (!value || typeof value !== 'object') return false;
  const place = value as Partial<Place>;
  return (
    typeof place.name === 'string' &&
    typeof place.label === 'string' &&
    typeof place.lat === 'number' &&
    Number.isFinite(place.lat) &&
    Math.abs(place.lat) <= 90 &&
    typeof place.lon === 'number' &&
    Number.isFinite(place.lon) &&
    Math.abs(place.lon) <= 180
  );
}
