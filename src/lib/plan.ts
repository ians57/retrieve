import type {
  LatLon,
  Place,
  RoadRoute,
  RouteSegment,
  TransitItinerary,
  TransitLeg,
  TravelOption,
} from '../types';
import { formatDistance, formatDuration, isSameLocalDay } from './format';
import { decodePolyline } from './polyline';

type ModeGroup = 'rail' | 'bus' | 'coach' | 'tram' | 'metro' | 'ferry' | 'other';

type ModeStyle = {
  line: string;
  badgeBg: string;
  badgeFg: string;
};

const TRANSIT_STYLES: Record<ModeGroup, ModeStyle> = {
  rail: { line: '#2f5bd3', badgeBg: '#2f5bd3', badgeFg: '#ffffff' },
  bus: { line: '#d95f12', badgeBg: '#f3a04d', badgeFg: '#122826' },
  coach: { line: '#a8480a', badgeBg: '#a8480a', badgeFg: '#ffffff' },
  tram: { line: '#7b45b4', badgeBg: '#7b45b4', badgeFg: '#ffffff' },
  metro: { line: '#0b7c7c', badgeBg: '#0b7c7c', badgeFg: '#ffffff' },
  ferry: { line: '#0f6f8f', badgeBg: '#0f6f8f', badgeFg: '#ffffff' },
  other: { line: '#5b5f7a', badgeBg: '#5b5f7a', badgeFg: '#ffffff' },
};

export const WALK_STYLE = {
  line: '#4f6f64',
  badgeBg: '#e4efe8',
  badgeFg: '#234e3f',
};

export const TAXI_STYLE = {
  line: '#122826',
  badgeBg: '#122826',
  badgeFg: '#ffffff',
};

export function transitGroup(mode: string): ModeGroup {
  switch (mode) {
    case 'RAIL':
    case 'REGIONAL_RAIL':
    case 'REGIONAL_FAST_RAIL':
    case 'HIGHSPEED_RAIL':
    case 'LONG_DISTANCE':
    case 'NIGHT_RAIL':
    case 'SUBURBAN':
      return 'rail';
    case 'BUS':
    case 'ODM':
    case 'FLEX':
      return 'bus';
    case 'COACH':
      return 'coach';
    case 'TRAM':
      return 'tram';
    case 'SUBWAY':
    case 'METRO':
      return 'metro';
    case 'FERRY':
      return 'ferry';
    default:
      return 'other';
  }
}

export function modeNoun(mode: string): string {
  switch (mode) {
    case 'ODM':
    case 'FLEX':
      return 'Shuttle';
    case 'SUBWAY':
    case 'METRO':
      return 'Metro';
    case 'FUNICULAR':
      return 'Funicular';
    case 'AERIAL_LIFT':
    case 'AREAL_LIFT':
      return 'Cable car';
    case 'RIDE_SHARING':
      return 'Shared ride';
    default:
      break;
  }
  switch (transitGroup(mode)) {
    case 'rail':
      return 'Train';
    case 'bus':
      return 'Bus';
    case 'coach':
      return 'Coach';
    case 'tram':
      return 'Tram';
    case 'metro':
      return 'Metro';
    case 'ferry':
      return 'Ferry';
    default:
      return 'Transit';
  }
}

export function getTransitStyle(mode: string): ModeStyle {
  return TRANSIT_STYLES[transitGroup(mode)];
}

export function getRouteLineColor(mode: string): string {
  if (mode === 'WALK') return WALK_STYLE.line;
  return getTransitStyle(mode).line;
}

/** The short line code printed on the vehicle, e.g. "62" or "X1". */
export function getLineCode(leg: TransitLeg): string {
  return (leg.routeShortName ?? '').trim();
}

/** Short code for an option title, only when it is genuinely short. */
export function getShortLineCode(leg: TransitLeg): string {
  const code = getLineCode(leg);
  return code.length > 0 && code.length <= 8 ? code : '';
}

/** Text for the square badge in the timeline. */
export function getBadgeText(leg: TransitLeg): string {
  const code = getLineCode(leg);
  return code.length > 0 && code.length <= 6 ? code : modeNoun(leg.mode);
}

/** Text for the legend under a route ribbon. */
export function getLegendLabel(leg: TransitLeg): string {
  const noun = modeNoun(leg.mode);
  const code = getLineCode(leg);
  if (code.length === 0 || code.length > 14) return noun;
  return code.toLowerCase().startsWith(noun.toLowerCase()) ? code : `${noun} ${code}`;
}

function legDurationSec(leg: TransitLeg): number {
  if (leg.duration > 0) return leg.duration;
  const diff = (Date.parse(leg.endTime) - Date.parse(leg.startTime)) / 1000;
  return Number.isFinite(diff) ? Math.max(0, diff) : 0;
}

function legFallbackCoords(leg: TransitLeg): LatLon[] {
  const from: LatLon = [leg.from.lat, leg.from.lon];
  const to: LatLon = [leg.to.lat, leg.to.lon];
  return [from, to];
}

function legCoordinates(leg: TransitLeg): LatLon[] {
  const encoded = leg.legGeometry?.points ?? '';
  if (!encoded) return legFallbackCoords(leg);
  const precision = leg.legGeometry?.precision ?? 6;
  const decoded = decodePolyline(encoded, precision).filter(
    ([lat, lon]) => Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180,
  );
  return decoded.length >= 2 ? decoded : legFallbackCoords(leg);
}

function buildLegSegment(leg: TransitLeg, optionId: string, index: number): RouteSegment {
  const isWalk = leg.mode === 'WALK';
  const durationSec = legDurationSec(leg);
  const label = isWalk
    ? `Walk ${formatDuration(durationSec)}`
    : `${getLegendLabel(leg)} · ${formatDuration(durationSec)}`;
  return {
    id: `${optionId}-leg-${index}`,
    kind: isWalk ? 'walk' : 'transit',
    label,
    color: isWalk ? WALK_STYLE.line : getTransitStyle(leg.mode).line,
    dash: isWalk,
    durationSec,
    coords: legCoordinates(leg),
  };
}

function uniqueValues<T>(values: T[]): T[] {
  return values.filter((value, index) => values.indexOf(value) === index);
}

function transitTitle(legs: TransitLeg[], hasWalk: boolean): string {
  if (legs.length === 1) {
    const leg = legs[0];
    const code = getShortLineCode(leg);
    return `${modeNoun(leg.mode)}${code ? ` ${code}` : ''}${hasWalk ? ' + walk' : ''}`;
  }
  const nouns = uniqueValues(legs.map((leg) => modeNoun(leg.mode).toLowerCase()));
  const joined = nouns.map((noun, index) => (index === 0 ? noun.charAt(0).toUpperCase() + noun.slice(1) : noun)).join(' + ');
  return `${joined}${hasWalk ? ' + walk' : ''}`;
}

function buildTransitOptions(
  itineraries: TransitItinerary[],
  requestedAt: Date,
  idPrefix = 'transit',
  pickup?: Place,
): TravelOption[] {
  return itineraries.map((itinerary, index) => {
    const id = `${idPrefix}-${index}`;
    const legs = itinerary.legs;
    const transitLegs = legs.filter((leg) => leg.mode !== 'WALK');
    const walkLegs = legs.filter((leg) => leg.mode === 'WALK');
    const walkingSec = walkLegs.reduce((sum, leg) => sum + legDurationSec(leg), 0);
    const walkingMeters = walkLegs.reduce((sum, leg) => sum + (leg.distance ?? 0), 0);
    const durationSec = itinerary.duration > 0 ? itinerary.duration : legs.reduce((sum, leg) => sum + legDurationSec(leg), 0);
    const startMs = Date.parse(itinerary.startTime);
    const waitSec = Number.isFinite(startMs) ? Math.max(0, (startMs - requestedAt.getTime()) / 1000) : 0;

    const baseTitle = transitTitle(transitLegs, walkLegs.length > 0);

    return {
      id,
      kind: 'transit',
      title: pickup ? `${baseTitle} to ${pickup.name}` : baseTitle,
      durationSec,
      effectiveDurationSec: durationSec + waitSec,
      waitSec,
      walkingSec,
      walkingMeters,
      segments: legs.map((leg, legIndex) => buildLegSegment(leg, id, legIndex)),
      itinerary,
      ...(pickup ? { pickup } : {}),
    };
  });
}

export type TaxiStationCandidate = {
  place: Place;
  itineraryIndex: number;
  legIndex: number;
  waitSec: number;
};

export type TaxiTail = {
  candidate: TaxiStationCandidate;
  drive: RoadRoute;
};

/** Find stations where a transit route waits a long time before the next leg. */
export function findTaxiStationCandidates(
  itineraries: TransitItinerary[],
  minWaitSec = 90 * 60,
): TaxiStationCandidate[] {
  const candidates: TaxiStationCandidate[] = [];
  const seen = new Set<string>();

  itineraries.forEach((itinerary, itineraryIndex) => {
    itinerary.legs.forEach((leg, legIndex) => {
      if (leg.mode === 'WALK') return;
      const nextTransit = itinerary.legs.slice(legIndex + 1).find((next) => next.mode !== 'WALK');
      if (!nextTransit) return;
      const endMs = Date.parse(leg.endTime);
      const nextMs = Date.parse(nextTransit.startTime);
      if (!Number.isFinite(endMs) || !Number.isFinite(nextMs)) return;
      const waitSec = (nextMs - endMs) / 1000;
      if (waitSec < minWaitSec) return;
      const stop = leg.to;
      if (!stop.name || stop.name === 'END' || !Number.isFinite(stop.lat) || !Number.isFinite(stop.lon)) return;
      const key = stop.stopId || `${stop.name}:${stop.lat.toFixed(4)},${stop.lon.toFixed(4)}`;
      if (seen.has(key)) return;
      seen.add(key);
      candidates.push({
        place: {
          id: `station-${key}`,
          name: stop.name,
          label: stop.name,
          lat: stop.lat,
          lon: stop.lon,
          source: 'transit',
        },
        itineraryIndex,
        legIndex,
        waitSec,
      });
    });
  });

  return candidates;
}

function buildTaxiTailOptions(
  taxiTails: TaxiTail[],
  itineraries: TransitItinerary[],
  requestedAt: Date,
): TravelOption[] {
  const options: TravelOption[] = [];
  taxiTails.forEach(({ candidate, drive }, index) => {
    const itinerary = itineraries[candidate.itineraryIndex];
    if (!itinerary) return;
    const id = `taxi-tail-${index}`;
    const legs = itinerary.legs.slice(0, candidate.legIndex + 1);
    const transitLegs = legs.filter((leg) => leg.mode !== 'WALK');
    const walkLegs = legs.filter((leg) => leg.mode === 'WALK');
    const walkingSec = walkLegs.reduce((sum, leg) => sum + legDurationSec(leg), 0);
    const walkingMeters = walkLegs.reduce((sum, leg) => sum + (leg.distance ?? 0), 0);
    const startMs = Date.parse(legs[0].startTime);
    const stationMs = Date.parse(legs[legs.length - 1].endTime);
    const waitSec = Number.isFinite(startMs) ? Math.max(0, (startMs - requestedAt.getTime()) / 1000) : 0;
    const durationSec =
      (Number.isFinite(stationMs) ? Math.max(0, (stationMs - startMs) / 1000) : 0) + drive.duration;
    const arrivalMs = (Number.isFinite(stationMs) ? stationMs : requestedAt.getTime()) + drive.duration * 1000;
    const baseTitle = transitTitle(transitLegs, false);

    options.push({
      id,
      kind: 'transit',
      title: `${baseTitle} to ${candidate.place.name} + taxi`,
      durationSec,
      effectiveDurationSec: durationSec + waitSec,
      waitSec,
      walkingSec,
      walkingMeters,
      segments: [
        ...legs.map((leg, legIndex) => buildLegSegment(leg, id, legIndex)),
        {
          id: `${id}-taxi`,
          kind: 'taxi',
          label: `Taxi ${formatDuration(drive.duration)}`,
          color: TAXI_STYLE.line,
          dash: false,
          durationSec: drive.duration,
          coords: drive.coordinates,
        },
      ],
      itinerary: {
        ...itinerary,
        id: `${id}-itinerary`,
        duration: durationSec,
        startTime: legs[0].startTime,
        endTime: new Date(arrivalMs).toISOString(),
        transfers: Math.max(0, transitLegs.length - 1),
        legs,
      },
      taxiTail: { station: candidate.place, drive },
    });
  });
  return options;
}

function buildTaxiOption(drive: RoadRoute): TravelOption {
  const id = 'taxi';
  return {
    id,
    kind: 'taxi',
    title: 'Taxi',
    durationSec: drive.duration,
    effectiveDurationSec: drive.duration,
    waitSec: 0,
    distanceMeters: drive.distance,
    walkingSec: 0,
    walkingMeters: 0,
    segments: [
      {
        id: 'taxi-drive',
        kind: 'taxi',
        label: `Drive ${formatDistance(drive.distance)}`,
        color: TAXI_STYLE.line,
        dash: false,
        durationSec: drive.duration,
        coords: drive.coordinates,
      },
    ],
    road: drive,
  };
}

function buildWalkOption(foot: RoadRoute): TravelOption {
  const id = 'walk';
  return {
    id,
    kind: 'walk',
    title: 'On foot',
    durationSec: foot.duration,
    effectiveDurationSec: foot.duration,
    waitSec: 0,
    distanceMeters: foot.distance,
    walkingSec: foot.duration,
    walkingMeters: foot.distance,
    segments: [
      {
        id: 'walk-all',
        kind: 'walk',
        label: `Walk ${formatDistance(foot.distance)}`,
        color: WALK_STYLE.line,
        dash: true,
        durationSec: foot.duration,
        coords: foot.coordinates,
      },
    ],
    road: foot,
  };
}

type BuildOptionsInput = {
  requestedAt: Date;
  transit: TransitItinerary[];
  taxiTails?: TaxiTail[];
  pickup?: Place | null;
  pickupTransit?: TransitItinerary[];
  drive: RoadRoute | null;
  foot: RoadRoute | null;
};

type BuildOptionsOutput = {
  options: TravelOption[];
  pickId: string | null;
};

function optionArrivalMs(option: TravelOption, requestedAtMs: number): number {
  if (option.itinerary) {
    const end = Date.parse(option.itinerary.endTime);
    if (Number.isFinite(end)) return end;
  }
  return requestedAtMs + option.durationSec * 1000;
}

/** Display order: same-day transit to car, taxi, other return options, then next day. */
function optionDisplayRank(option: TravelOption, requestedAt: Date): number {
  const arrivalMs = optionArrivalMs(option, requestedAt.getTime());
  const sameDay = isSameLocalDay(arrivalMs, requestedAt);
  if (!sameDay) return 3;
  // A route that still needs a taxi from a station is a return option, not a
  // direct way back to the car, so it sits in the secondary group.
  if (!option.pickup && !option.taxiTail && option.kind === 'transit') return 0;
  if (!option.pickup && option.kind === 'taxi') return 1;
  return 2;
}

export function buildOptions({
  requestedAt,
  transit,
  taxiTails = [],
  pickup,
  pickupTransit = [],
  drive,
  foot,
}: BuildOptionsInput): BuildOptionsOutput {
  const transitOptions = buildTransitOptions(transit, requestedAt);
  const hybridOptions = buildTaxiTailOptions(taxiTails, transit, requestedAt).sort(
    (a, b) => (a.taxiTail?.drive.duration ?? 0) - (b.taxiTail?.drive.duration ?? 0),
  );
  const pickupOptions = pickup ? buildTransitOptions(pickupTransit, requestedAt, 'pickup', pickup) : [];
  const taxi = drive ? buildTaxiOption(drive) : null;
  const walk = foot ? buildWalkOption(foot) : null;

  const sameDayTransit = transitOptions.find(
    (option) => option.itinerary && isSameLocalDay(option.itinerary.endTime, requestedAt),
  );
  const sameDayHybrid = hybridOptions.find(
    (option) => option.itinerary && isSameLocalDay(option.itinerary.endTime, requestedAt),
  );
  const sameDayPickup = pickupOptions.find(
    (option) => option.itinerary && isSameLocalDay(option.itinerary.endTime, requestedAt),
  );
  const sameDayTaxi =
    taxi && isSameLocalDay(optionArrivalMs(taxi, requestedAt.getTime()), requestedAt) ? taxi : null;

  // Prefer public transport when it gets you back within a reasonable time of a taxi.
  const transitWithinReach = transitOptions.find((option) => {
    if (!taxi) return true;
    const limit = Math.max(taxi.durationSec * 2.2 + 20 * 60, 40 * 60);
    return option.effectiveDurationSec <= limit;
  });

  const fallback = [taxi, walk]
    .filter((option): option is TravelOption => option !== null)
    .sort((a, b) => a.durationSec - b.durationSec)[0];

  // Same-day return to the car comes first, then the taxi, then other return
  // options, then next-day routes.
  const pick =
    (sameDayTransit && transitWithinReach) ??
    sameDayHybrid ??
    sameDayTaxi ??
    sameDayPickup ??
    sameDayTransit ??
    fallback ??
    transitOptions[0] ??
    hybridOptions[0] ??
    pickupOptions[0] ??
    null;
  const pickId = pick?.id ?? null;

  const pool: TravelOption[] = [
    ...transitOptions,
    ...hybridOptions,
    ...pickupOptions,
    ...(taxi ? [taxi] : []),
    ...(walk ? [walk] : []),
  ];

  const fastest = [...pool].sort((a, b) => a.durationSec - b.durationSec)[0];

  const tagged = pool.map((option) => {
    if (option.id === pickId) return { ...option, tag: 'Our pick' as const };
    if (fastest && option.id === fastest.id) return { ...option, tag: 'Fastest' as const };
    if (option.kind === 'walk') return { ...option, tag: 'Cheapest' as const };
    return { ...option, tag: undefined };
  });

  const poolIndex = new Map(pool.map((option, index) => [option.id, index]));
  const requestedAtMs = requestedAt.getTime();
  const ordered = [...tagged].sort((a, b) => {
    const rankDiff = optionDisplayRank(a, requestedAt) - optionDisplayRank(b, requestedAt);
    if (rankDiff !== 0) return rankDiff;
    if (a.id === pickId) return -1;
    if (b.id === pickId) return 1;
    const rank = optionDisplayRank(a, requestedAt);
    if (rank === 0 || rank === 3) {
      const arrivalDiff = optionArrivalMs(a, requestedAtMs) - optionArrivalMs(b, requestedAtMs);
      if (arrivalDiff !== 0) return arrivalDiff;
    }
    return (poolIndex.get(a.id) ?? 0) - (poolIndex.get(b.id) ?? 0);
  });

  return { options: ordered, pickId };
}

/* ---------- Taxi fare guide ---------- */

type FareRate = { base: number; perKm: number; perMinute: number };

const FARE_RATES: Record<string, FareRate> = {
  GBP: { base: 3.6, perKm: 1.35, perMinute: 0.25 },
  EUR: { base: 4, perKm: 1.5, perMinute: 0.3 },
  USD: { base: 4.5, perKm: 1.65, perMinute: 0.35 },
  CAD: { base: 4, perKm: 1.6, perMinute: 0.3 },
  AUD: { base: 4.5, perKm: 1.8, perMinute: 0.35 },
  NZD: { base: 4.5, perKm: 1.9, perMinute: 0.35 },
  CHF: { base: 6, perKm: 2.2, perMinute: 0.4 },
};

export type FareEstimate = { min: number; max: number };

/**
 * A deliberately broad guide, not a quote. Licensed fares differ by council,
 * time of day, passengers and luggage, so the range is wide on purpose.
 */
export function estimateTaxiFare(distanceMeters: number, durationSec: number, currency: string): FareEstimate {
  const rate = FARE_RATES[currency] ?? FARE_RATES.GBP;
  const midpoint = rate.base + (distanceMeters / 1000) * rate.perKm + (durationSec / 60) * rate.perMinute;
  return {
    min: Math.max(1, Math.round(midpoint * 0.85)),
    max: Math.max(2, Math.round(midpoint * 1.2)),
  };
}
