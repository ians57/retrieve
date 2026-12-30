export type PlaceSource = 'search' | 'gps' | 'example' | 'saved' | 'transit';

export type Place = {
  id: string;
  name: string;
  label: string;
  lat: number;
  lon: number;
  source: PlaceSource;
};

export type LatLon = [number, number];

/* ---------- Routing services ---------- */

export type OsrmStep = {
  distance: number;
  duration: number;
  name: string;
  maneuver: {
    type: string;
    modifier?: string;
  };
};

export type RoadRoute = {
  distance: number;
  duration: number;
  coordinates: LatLon[];
  steps: OsrmStep[];
};

/* ---------- Transitous / MOTIS ---------- */

export type TransitPlace = {
  name: string;
  stopId?: string | null;
  stopCode?: string | null;
  lat: number;
  lon: number;
  tz?: string | null;
  track?: string | null;
  scheduledTrack?: string | null;
  departure?: string;
  arrival?: string;
  scheduledDeparture?: string;
  scheduledArrival?: string;
};

export type TransitLeg = {
  mode: string;
  from: TransitPlace;
  to: TransitPlace;
  startTime: string;
  endTime: string;
  scheduledStartTime?: string;
  scheduledEndTime?: string;
  duration: number;
  distance?: number;
  routeShortName?: string | null;
  routeLongName?: string | null;
  displayName?: string | null;
  headsign?: string | null;
  agencyName?: string | null;
  /** Transitous trip id, like 20261230_12:05_gb-... */
  tripId?: string | null;
  tripTo?: { name?: string } | null;
  intermediateStops?: TransitPlace[] | null;
  realTime?: boolean;
  cancelled?: boolean;
  legGeometry?: { points?: string; precision?: number } | null;
};

export type TransitItinerary = {
  duration: number;
  startTime: string;
  endTime: string;
  transfers: number;
  id: string;
  legs: TransitLeg[];
};

/* ---------- Normalised travel options ---------- */

export type OptionKind = 'transit' | 'taxi' | 'walk';

export type RouteSegment = {
  id: string;
  kind: 'walk' | 'transit' | 'taxi';
  label: string;
  color: string;
  dash: boolean;
  durationSec: number;
  coords: LatLon[];
};

export type TravelOption = {
  id: string;
  kind: OptionKind;
  title: string;
  durationSec: number;
  effectiveDurationSec: number;
  waitSec: number;
  distanceMeters?: number;
  walkingSec: number;
  walkingMeters: number;
  segments: RouteSegment[];
  itinerary?: TransitItinerary;
  road?: RoadRoute;
  /** Set when this route ends at a pickup point instead of the car. */
  pickup?: Place;
  /** Set when the route takes a taxi from a station to the car. */
  taxiTail?: { station: Place; drive: RoadRoute };
  tag?: 'Our pick' | 'Fastest' | 'Cheapest';
};

export type TransitStatus = 'ok' | 'empty' | 'error';

export type PlanResult = {
  requestedAt: string;
  options: TravelOption[];
  pickId: string | null;
  transitStatus: TransitStatus;
  transitError?: string;
  taxiError?: string;
  walkError?: string;
  pickupError?: string;
  sameSpot?: boolean;
};

export type Currency = 'GBP' | 'EUR' | 'USD' | 'CAD' | 'AUD' | 'NZD' | 'CHF';

export type MoreRoutesState = 'idle' | 'loading' | 'done' | 'empty' | 'error';
