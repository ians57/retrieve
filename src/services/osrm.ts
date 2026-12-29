import type { LatLon, OsrmStep, Place, RoadRoute } from '../types';

type OsrmRoute = {
  distance: number;
  duration: number;
  geometry?: { coordinates?: [number, number][] };
  legs?: { steps?: OsrmStep[] }[];
};

type OsrmResponse = {
  code?: string;
  message?: string;
  routes?: OsrmRoute[];
};

type RoadProfile = 'driving' | 'foot';

export type RoadRoutesResult = {
  drive: RoadRoute | null;
  walk: RoadRoute | null;
  driveError?: string;
  walkError?: string;
};

const ROUTE_BASE: Record<RoadProfile, string> = {
  driving: 'https://router.project-osrm.org/route/v1/driving',
  foot: 'https://routing.openstreetmap.de/routed-foot/route/v1/foot',
};

const routeCache = new Map<string, RoadRoute>();
const MAX_CACHE_ENTRIES = 40;

// The public OSRM demo asks for at most one request per second.
// Queue both road requests through this one throttle.
let queue: Promise<void> = Promise.resolve();
let lastStart = 0;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function throttled<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    const wait = Math.max(0, 1050 - (Date.now() - lastStart));
    if (wait > 0) await delay(wait);
    lastStart = Date.now();
    return task();
  });
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function errorMessage(error: unknown): string {
  if (error instanceof DOMException && error.name === 'TimeoutError') {
    return 'The route service took too long to answer.';
  }
  if (error instanceof Error && error.message) return error.message;
  return 'The route service did not answer.';
}

async function requestRoute(profile: RoadProfile, from: Place, to: Place, withSteps: boolean): Promise<RoadRoute> {
  const cacheKey = `${profile}:${from.lat.toFixed(5)},${from.lon.toFixed(5)}:${to.lat.toFixed(5)},${to.lon.toFixed(5)}`;
  const cached = routeCache.get(cacheKey);
  if (cached) return cached;

  const coords = `${from.lon.toFixed(6)},${from.lat.toFixed(6)};${to.lon.toFixed(6)},${to.lat.toFixed(6)}`;
  const params = new URLSearchParams({
    overview: 'full',
    geometries: 'geojson',
    steps: withSteps ? 'true' : 'false',
    alternatives: 'false',
  });

  const route = await throttled(async () => {
    let response: Response;
    try {
      response = await fetch(`${ROUTE_BASE[profile]}/${coords}?${params.toString()}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(20000),
      });
    } catch (error) {
      throw new Error(errorMessage(error));
    }

    if (!response.ok) {
      if (response.status === 429) throw new Error('The route service is busy. Wait a moment and try again.');
      throw new Error('The route service did not answer.');
    }

    const data = (await response.json()) as OsrmResponse;
    if (data.code !== 'Ok' || !data.routes || data.routes.length === 0) {
      if (data.code === 'NoRoute' || data.code === 'NoSegment') throw new Error('No road or path route was found.');
      throw new Error('The route service did not return a route.');
    }

    const first = data.routes[0];
    const coordsFromOsrm: LatLon[] = (first.geometry?.coordinates ?? [])
      .filter((point) => Array.isArray(point) && point.length >= 2)
      .map(([lon, lat]) => [Number(lat), Number(lon)] as LatLon)
      .filter(([lat, lon]) => Number.isFinite(lat) && Number.isFinite(lon));
    const fallback: LatLon[] = [
      [from.lat, from.lon],
      [to.lat, to.lon],
    ];

    return {
      distance: Number(first.distance) || 0,
      duration: Number(first.duration) || 0,
      coordinates: coordsFromOsrm.length >= 2 ? coordsFromOsrm : fallback,
      steps: (first.legs ?? []).flatMap((leg) => leg.steps ?? []),
    };
  });

  if (routeCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = routeCache.keys().next().value;
    if (oldest) routeCache.delete(oldest);
  }
  routeCache.set(cacheKey, route);
  return route;
}

/** Fetch a driving route, for example a taxi from a station. Return null when unavailable. */
export async function fetchDrivingRoute(from: Place, to: Place): Promise<RoadRoute | null> {
  try {
    return await requestRoute('driving', from, to, false);
  } catch {
    return null;
  }
}

/** Fetch the driving and walking routes one after the other. One failure does not block the other. */
export async function fetchRoadRoutes(from: Place, to: Place): Promise<RoadRoutesResult> {
  let drive: RoadRoute | null = null;
  let walk: RoadRoute | null = null;
  let driveError: string | undefined;
  let walkError: string | undefined;

  try {
    drive = await requestRoute('driving', from, to, false);
  } catch (error) {
    driveError = errorMessage(error);
  }

  try {
    walk = await requestRoute('foot', from, to, true);
  } catch (error) {
    walkError = errorMessage(error);
  }

  return {
    drive,
    walk,
    ...(driveError ? { driveError } : {}),
    ...(walkError ? { walkError } : {}),
  };
}
