import type { LatLon, Place, TransitItinerary } from '../types';

type PlanResponse = {
  itineraries?: TransitItinerary[];
  error?: string;
  debugOutput?: {
    n_start_offsets?: number;
    n_dest_offsets?: number;
  };
};

const PLAN_API = 'https://api.transitous.org/api/v6/plan';

// Tram, metro, local and long-distance buses, national and regional rail, ferries.
const TRANSIT_MODES = 'TRAM,SUBWAY,BUS,COACH,RAIL,SUBURBAN,FERRY';

export type PlanTransitOptions = {
  numItineraries?: number;
  maxTransfers?: number;
  maxDurationFactor?: number;
  maxDurationExtraSec?: number;
  maxResults?: number;
};

/** Ask for more and less direct journeys. Used by the More routes button. */
export const MORE_ROUTES_OPTIONS: PlanTransitOptions = {
  numItineraries: 10,
  maxTransfers: 5,
  maxDurationFactor: 2.5,
  maxDurationExtraSec: 20 * 60,
  maxResults: 8,
};

function hasTransitLeg(itinerary: TransitItinerary): boolean {
  return itinerary.legs.some((leg) => leg.mode !== 'WALK');
}

function isUsable(itinerary: TransitItinerary): boolean {
  if (!Array.isArray(itinerary.legs) || !itinerary.legs.length) return false;
  if (!itinerary.legs.every((leg) => !leg.cancelled)) return false;
  return hasTransitLeg(itinerary);
}

export function itinerarySignature(itinerary: TransitItinerary): string {
  const legs = itinerary.legs
    .map((leg) => `${leg.mode}:${leg.routeShortName ?? ''}:${leg.startTime}:${leg.endTime}`)
    .join('|');
  return `${itinerary.startTime}|${itinerary.endTime}|${legs}`;
}

type PlanQuery = {
  numItineraries: number;
  maxTransfers: number;
};

type PlanOutcome = {
  usable: TransitItinerary[];
  /** False when Transitous found no stop it can walk to from the start point. */
  startLinked: boolean | null;
  /** False when Transitous found no stop it can walk to from the end point. */
  destLinked: boolean | null;
};

async function requestPlan(
  from: LatLon,
  to: LatLon,
  departAt: Date,
  query: PlanQuery,
): Promise<PlanOutcome> {
  const params = new URLSearchParams({
    fromPlace: `${from[0].toFixed(6)},${from[1].toFixed(6)}`,
    toPlace: `${to[0].toFixed(6)},${to[1].toFixed(6)}`,
    time: departAt.toISOString(),
    arriveBy: 'false',
    transitModes: TRANSIT_MODES,
    maxTransfers: String(query.maxTransfers),
    // Rural landing spots can be up to an hour on foot from the nearest stop.
    // The API default is 15 minutes, which hides whole journeys such as trains.
    maxPreTransitTime: '3600',
    maxPostTransitTime: '3600',
    numItineraries: String(query.numItineraries),
    detailedTransfers: 'false',
    language: 'en',
  });

  let response: Response;
  try {
    response = await fetch(`${PLAN_API}?${params.toString()}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(30000),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'TimeoutError') {
      throw new Error('The public transport planner took too long to answer.');
    }
    throw new Error('The public transport planner could not be reached. Check your connection and try again.');
  }

  if (!response.ok) {
    if (response.status === 429) {
      throw new Error('The public transport planner is busy. Wait a minute and try again.');
    }
    if (response.status === 400 || response.status === 422) {
      throw new Error('The public transport planner could not plan this journey.');
    }
    throw new Error('The public transport planner could not answer just now.');
  }

  let data: PlanResponse;
  try {
    data = (await response.json()) as PlanResponse;
  } catch {
    throw new Error('The public transport planner sent an unexpected answer.');
  }

  const itineraries = Array.isArray(data.itineraries) ? data.itineraries : [];
  const debug = data.debugOutput;
  const startOffsets = debug?.n_start_offsets;
  const destOffsets = debug?.n_dest_offsets;
  return {
    usable: itineraries.filter(isUsable),
    startLinked: typeof startOffsets === 'number' ? startOffsets > 0 : null,
    destLinked: typeof destOffsets === 'number' ? destOffsets > 0 : null,
  };
}

// Degenerate spots (often a field with no footpath link) return no journeys at
// all. Nudging the point by a few hundred metres gives Transitous a walkable
// start, so trains and buses still show up.
const FALLBACK_RADII_DEG = [0.006, 0.012];
const COMPASS: LatLon[] = [
  [0, 1],
  [0.7071, 0.7071],
  [1, 0],
  [0.7071, -0.7071],
  [0, -1],
  [-0.7071, -0.7071],
  [-1, 0],
  [-0.7071, 0.7071],
];

function shiftPoint([lat, lon]: LatLon, delta: LatLon): LatLon {
  return [lat + delta[0], lon + delta[1]];
}

async function planWithNudgedPoints(
  from: LatLon,
  to: LatLon,
  departAt: Date,
  query: PlanQuery,
  first: PlanOutcome,
): Promise<PlanOutcome> {
  const startDead = first.startLinked === false;
  const destDead = first.destLinked === false;
  const unknown = first.startLinked === null || first.destLinked === null;
  if (!startDead && !destDead && !unknown) return first;

  // When the API does not say which end is broken, move both ends together.
  const moveBoth = unknown || (startDead && destDead);
  const moveStart = moveBoth || startDead;
  const moveDest = moveBoth || destDead;
  const radii = startDead || destDead ? FALLBACK_RADII_DEG : [FALLBACK_RADII_DEG[0]];

  for (const radius of radii) {
    for (const direction of COMPASS) {
      const delta: LatLon = [direction[0] * radius, direction[1] * radius];
      const nextFrom = moveStart ? shiftPoint(from, delta) : from;
      const nextTo = moveDest ? shiftPoint(to, delta) : to;
      const outcome = await requestPlan(nextFrom, nextTo, departAt, query);
      if (outcome.usable.length > 0) return outcome;
    }
  }
  return first;
}

/**
 * Plan a public transport journey from the landing spot to the car.
 * Returns useful itineraries, sorted by arrival time, then departure time.
 */
export async function planTransit(
  from: Place,
  to: Place,
  departAt: Date,
  options: PlanTransitOptions = {},
): Promise<TransitItinerary[]> {
  const {
    numItineraries = 6,
    maxTransfers = 3,
    maxDurationFactor = 1.8,
    maxDurationExtraSec = 15 * 60,
    maxResults = 6,
  } = options;

  const query: PlanQuery = { numItineraries, maxTransfers };
  const fromPoint: LatLon = [from.lat, from.lon];
  const toPoint: LatLon = [to.lat, to.lon];

  let outcome = await requestPlan(fromPoint, toPoint, departAt, query);
  if (outcome.usable.length === 0) {
    outcome = await planWithNudgedPoints(fromPoint, toPoint, departAt, query, outcome);
  }

  const usable = outcome.usable;
  if (usable.length === 0) return [];

  // A long, convoluted detour is not a useful alternative to the best journey.
  // The More routes search widens this limit so slower journeys stay in the list.
  const bestDuration = Math.min(...usable.map((itinerary) => itinerary.duration));
  const withinReach = usable.filter(
    (itinerary) => itinerary.duration <= bestDuration * maxDurationFactor + maxDurationExtraSec * 1000,
  );

  // Keep every journey that is within reach of the best one, including ones with more
  // changes. More routes widens the reach and transfer limits further on demand.
  // Train options can be complicated and still get you home, so they stay visible.
  const pool: TransitItinerary[] = withinReach;

  const seen = new Set<string>();
  const unique = pool.filter((itinerary) => {
    const key = itinerarySignature(itinerary);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  // Sort by arrival at the car first, so a quicker journey is not pushed down the list.
  unique.sort((a, b) => {
    const arrival = Date.parse(a.endTime) - Date.parse(b.endTime);
    if (arrival !== 0) return arrival;
    return Date.parse(a.startTime) - Date.parse(b.startTime);
  });
  return unique.slice(0, maxResults);
}
