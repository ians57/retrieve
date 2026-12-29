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
 * Returns up to three useful itineraries, sorted by departure time.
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

  // Keep simple journeys first. Only fall back to 3-transfer options when nothing simpler exists.
  const simple = usable.filter((itinerary) => (itinerary.transfers ?? 0) <= 2);
  const pool = simple.length > 0 ? simple : usable;

  // A long, convoluted detour is not a useful alternative to the best journey.
  const bestDuration = Math.min(...pool.map((itinerary) => itinerary.duration));
  const good = pool.filter((itinerary) => itinerary.duration <= bestDuration * 1.6 + 10 * 60);

  const seen = new Set<string>();
  const unique = good.filter((itinerary) => {
    const key = signature(itinerary);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  unique.sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime));
  return unique.slice(0, 3);
}
