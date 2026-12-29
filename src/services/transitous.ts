import type { Place, TransitItinerary } from '../types';

type PlanResponse = {
  itineraries?: TransitItinerary[];
  error?: string;
};

const PLAN_API = 'https://api.transitous.org/api/v6/plan';

// Tram, metro, local and long-distance buses, national and regional rail, ferries.
const TRANSIT_MODES = 'TRAM,SUBWAY,BUS,COACH,RAIL,SUBURBAN,FERRY';

function hasTransitLeg(itinerary: TransitItinerary): boolean {
  return itinerary.legs.some((leg) => leg.mode !== 'WALK');
}

function isUsable(itinerary: TransitItinerary): boolean {
  if (!Array.isArray(itinerary.legs) || !itinerary.legs.length) return false;
  if (!itinerary.legs.every((leg) => !leg.cancelled)) return false;
  return hasTransitLeg(itinerary);
}

function signature(itinerary: TransitItinerary): string {
  const legs = itinerary.legs
    .map((leg) => `${leg.mode}:${leg.routeShortName ?? ''}:${leg.startTime}:${leg.endTime}`)
    .join('|');
  return `${itinerary.startTime}|${itinerary.endTime}|${legs}`;
}

/**
 * Plan a public transport journey from the landing spot to the car.
 * Returns up to four useful itineraries, sorted by arrival time, then departure time.
 */
export async function planTransit(from: Place, to: Place, departAt: Date): Promise<TransitItinerary[]> {
  const params = new URLSearchParams({
    fromPlace: `${from.lat.toFixed(6)},${from.lon.toFixed(6)}`,
    toPlace: `${to.lat.toFixed(6)},${to.lon.toFixed(6)}`,
    time: departAt.toISOString(),
    arriveBy: 'false',
    transitModes: TRANSIT_MODES,
    maxTransfers: '3',
    // Rural landing spots can be up to an hour on foot from the nearest stop.
    // The API default is 15 minutes, which hides whole journeys such as trains.
    maxPreTransitTime: '3600',
    maxPostTransitTime: '3600',
    numItineraries: '4',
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
  const usable = itineraries.filter(isUsable);
  if (usable.length === 0) return [];

  // A long, convoluted detour is not a useful alternative to the best journey.
  const bestDuration = Math.min(...usable.map((itinerary) => itinerary.duration));
  const withinReach = usable.filter((itinerary) => itinerary.duration <= bestDuration * 1.6 + 10 * 60);

  // Show a 3-change journey when it is quicker than the best journey with fewer changes.
  // The timeline starts at the landing spot, so the pilot can judge the walk or bus to the first stop.
  const simpleDurations = withinReach
    .filter((itinerary) => (itinerary.transfers ?? 0) <= 2)
    .map((itinerary) => itinerary.duration);
  const bestSimpleDuration = simpleDurations.length > 0 ? Math.min(...simpleDurations) : Infinity;
  const pool = withinReach.filter(
    (itinerary) => (itinerary.transfers ?? 0) <= 2 || itinerary.duration < bestSimpleDuration,
  );

  const seen = new Set<string>();
  const unique = pool.filter((itinerary) => {
    const key = signature(itinerary);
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
  return unique.slice(0, 4);
}
