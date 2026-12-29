import { useCallback, useEffect, useRef, useState } from 'react';
import { Info } from 'lucide-react';
import type { Currency, Place, PlanResult, TransitItinerary, TransitStatus } from './types';
import { AboutDialog } from './components/AboutDialog';
import { InstallButton } from './components/InstallButton';
import { MapStage } from './components/MapStage';
import { PlannerForm } from './components/PlannerForm';
import { Results } from './components/Results';
import { WingIcon } from './components/WingIcon';
import { CONTACT_URL, SOURCE_URL } from './lib/contact';
import { nextQuarterHour, toLocalDateTimeInput } from './lib/format';
import { detectCurrency, haversineMeters, isCurrency, isPlaceLike } from './lib/geo';
import { buildOptions, findTaxiStationCandidates } from './lib/plan';
import type { TaxiTail } from './lib/plan';
import { fetchDrivingRoute, fetchRoadRoutes } from './services/osrm';
import type { RoadRoutesResult } from './services/osrm';
import { reverseGeocode } from './services/photon';
import { planTransit } from './services/transitous';

type Status = 'idle' | 'loading' | 'done' | 'error';
type DepartureMode = 'now' | 'later';

const STORAGE_CAR = 'retrieve.car.v1';
const STORAGE_PICKUP = 'retrieve.pickup.v1';
const STORAGE_CURRENCY = 'retrieve.currency.v1';

const EXAMPLE_LANDING: Place = {
  id: 'example-landing',
  name: 'Landing field near Hope',
  label: 'Landing field near Hope, Derbyshire (example)',
  lat: 53.347,
  lon: -1.746,
  source: 'example',
};

const EXAMPLE_CAR: Place = {
  id: 'example-car',
  name: 'Mam Nick Car Park',
  label: 'Mam Nick Car Park, Sheffield Road, High Peak, Derbyshire (example)',
  lat: 53.3454,
  lon: -1.8155,
  source: 'example',
};

function loadSavedPlace(key: string): Place | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (isPlaceLike(parsed)) return { ...parsed, source: 'saved' };
  } catch {
    // Storage can be blocked or contain old data. Start with an empty field.
  }
  return null;
}

function loadSavedCar(): Place | null {
  return loadSavedPlace(STORAGE_CAR);
}

function loadSavedPickup(): Place | null {
  return loadSavedPlace(STORAGE_PICKUP);
}

function loadSavedCurrency(): Currency {
  try {
    const raw = window.localStorage.getItem(STORAGE_CURRENCY);
    if (isCurrency(raw)) return raw;
  } catch {
    // Ignore unavailable storage.
  }
  return detectCurrency();
}

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

export default function App() {
  const [landing, setLanding] = useState<Place | null>(null);
  const [car, setCar] = useState<Place | null>(loadSavedCar);
  const [pickup, setPickup] = useState<Place | null>(loadSavedPickup);
  const [currency, setCurrency] = useState<Currency>(loadSavedCurrency);
  const [departureMode, setDepartureMode] = useState<DepartureMode>('now');
  const [departureTime, setDepartureTime] = useState<string>(() => toLocalDateTimeInput(nextQuarterHour()));
  const [status, setStatus] = useState<Status>('idle');
  const [result, setResult] = useState<PlanResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [aboutOpen, setAboutOpen] = useState(false);

  const requestSeq = useRef(0);
  const resultsRef = useRef<HTMLDivElement>(null);
  const mapPanelRef = useRef<HTMLElement>(null);
  const sidebarRef = useRef<HTMLDivElement>(null);

  // The car is saved for the next session. Example picks never overwrite a real saved car.
  useEffect(() => {
    try {
      if (car && car.source !== 'example') {
        window.localStorage.setItem(STORAGE_CAR, JSON.stringify(car));
      } else if (!car) {
        window.localStorage.removeItem(STORAGE_CAR);
      }
    } catch {
      // Storage is optional.
    }
  }, [car]);

  useEffect(() => {
    try {
      if (pickup) {
        window.localStorage.setItem(STORAGE_PICKUP, JSON.stringify(pickup));
      } else {
        window.localStorage.removeItem(STORAGE_PICKUP);
      }
    } catch {
      // Storage is optional.
    }
  }, [pickup]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_CURRENCY, currency);
    } catch {
      // Storage is optional.
    }
  }, [currency]);

  const clearPlan = useCallback(() => {
    requestSeq.current += 1;
    setStatus('idle');
    setResult(null);
    setError(null);
    setSelectedId(null);
    setFormError(null);
  }, []);

  const executePlan = useCallback(async (from: Place, to: Place, requestedAt: Date, pickupPoint: Place | null = null) => {
    const seq = ++requestSeq.current;
    setStatus('loading');
    setResult(null);
    setError(null);
    setSelectedId(null);
    setFormError(null);

    try {
      if (haversineMeters(from.lat, from.lon, to.lat, to.lon) < 100) {
        setResult({
          requestedAt: requestedAt.toISOString(),
          options: [],
          pickId: null,
          transitStatus: 'empty',
          sameSpot: true,
        });
        setStatus('done');
        return;
      }

      const [transitSettled, roadsSettled, pickupSettled] = await Promise.allSettled([
        planTransit(from, to, requestedAt),
        fetchRoadRoutes(from, to),
        pickupPoint ? planTransit(from, pickupPoint, requestedAt) : Promise.resolve<TransitItinerary[]>([]),
      ]);
      if (seq !== requestSeq.current) return;

      let transit: TransitItinerary[] = [];
      let transitStatus: TransitStatus = 'ok';
      let transitError: string | undefined;
      if (transitSettled.status === 'fulfilled') {
        transit = transitSettled.value;
        if (transit.length === 0) transitStatus = 'empty';
      } else {
        transitStatus = 'error';
        transitError = errorText(transitSettled.reason, 'The public transport planner could not answer just now.');
      }

      let pickupTransit: TransitItinerary[] = [];
      let pickupError: string | undefined;
      if (pickupPoint) {
        if (pickupSettled.status === 'fulfilled') {
          pickupTransit = pickupSettled.value;
        } else {
          pickupError = errorText(
            pickupSettled.reason,
            'The public transport planner could not answer for the pickup point just now.',
          );
        }
      }

      let roads: RoadRoutesResult;
      if (roadsSettled.status === 'fulfilled') {
        roads = roadsSettled.value;
      } else {
        const message = errorText(roadsSettled.reason, 'The route service did not answer.');
        roads = { drive: null, walk: null, driveError: message, walkError: message };
      }

      let taxiTails: TaxiTail[] = [];
      const stationCandidates = findTaxiStationCandidates(transit)
        .sort(
          (a, b) =>
            haversineMeters(a.place.lat, a.place.lon, to.lat, to.lon) -
            haversineMeters(b.place.lat, b.place.lon, to.lat, to.lon),
        )
        .slice(0, 2);
      if (stationCandidates.length > 0) {
        const drives = await Promise.all(
          stationCandidates.map((candidate) => fetchDrivingRoute(candidate.place, to)),
        );
        if (seq !== requestSeq.current) return;
        taxiTails = stationCandidates
          .map((candidate, index) => ({ candidate, drive: drives[index] }))
          .filter((item): item is TaxiTail => item.drive !== null && item.drive.duration < item.candidate.waitSec);
      }

      const { options, pickId } = buildOptions({
        requestedAt,
        transit,
        taxiTails,
        pickup: pickupPoint,
        pickupTransit,
        drive: roads.drive,
        foot: roads.walk,
      });

      const planResult: PlanResult = {
        requestedAt: requestedAt.toISOString(),
        options,
        pickId,
        transitStatus,
        ...(transitError ? { transitError } : {}),
        ...(roads.driveError ? { taxiError: roads.driveError } : {}),
        ...(roads.walkError ? { walkError: roads.walkError } : {}),
        ...(pickupError ? { pickupError } : {}),
      };

      setResult(planResult);
      setSelectedId(pickId);
      setStatus('done');
    } catch (caught) {
      if (seq !== requestSeq.current) return;
      setError(errorText(caught, 'Something went wrong while planning. Try again in a moment.'));
      setResult(null);
      setStatus('error');
    }
  }, []);

  const handleLandingChange = (place: Place | null) => {
    setLanding(place);
    clearPlan();
  };

  const handleCarChange = (place: Place | null) => {
    setCar(place);
    clearPlan();
  };

  const handlePickupChange = (place: Place | null) => {
    setPickup(place);
    clearPlan();
  };

  const handleMapPick = useCallback(
    async (kind: 'landing' | 'car', lat: number, lon: number) => {
      const place = await reverseGeocode(lat, lon);
      if (kind === 'landing') {
        setLanding(place);
      } else {
        setCar(place);
      }
      clearPlan();
    },
    [clearPlan],
  );

  const handleDepartureModeChange = (mode: DepartureMode) => {
    if (mode === 'later') {
      const current = new Date(departureTime);
      if (!departureTime || Number.isNaN(current.getTime()) || current.getTime() < Date.now()) {
        setDepartureTime(toLocalDateTimeInput(nextQuarterHour()));
      }
    }
    setDepartureMode(mode);
    clearPlan();
  };

  const handleDepartureTimeChange = (value: string) => {
    setDepartureTime(value);
    clearPlan();
  };

  const handleSubmit = () => {
    if (!landing || !car) return;
    setFormError(null);

    let requestedAt: Date;
    if (departureMode === 'now') {
      requestedAt = new Date();
    } else {
      requestedAt = new Date(departureTime);
      if (!departureTime || Number.isNaN(requestedAt.getTime())) {
        setFormError('Choose a date and time to leave.');
        return;
      }
      if (requestedAt.getTime() < Date.now() - 60_000) {
        setFormError('That time has passed. Choose a time in the future, or leave now.');
        return;
      }
    }
    void executePlan(landing, car, requestedAt, pickup);
  };

  const handleSelect = useCallback((id: string) => {
    setSelectedId((previous) => (previous === id ? null : id));
  }, []);

  const handleTryExample = () => {
    const requestedAt = new Date();
    setLanding(EXAMPLE_LANDING);
    setCar(EXAMPLE_CAR);
    setDepartureMode('now');
    setFormError(null);
    void executePlan(EXAMPLE_LANDING, EXAMPLE_CAR, requestedAt, null);
  };

  const scrollToTop = () => {
    const behavior: ScrollBehavior = prefersReducedMotion() ? 'auto' : 'smooth';
    sidebarRef.current?.scrollTo({ top: 0, behavior });
    window.scrollTo({ top: 0, behavior });
  };

  const scrollToMap = () => {
    mapPanelRef.current?.scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      block: 'start',
    });
  };

  // Bring the results into view when a plan finishes. Only on a new result, not when selecting options.
  useEffect(() => {
    if (status !== 'done' || !result) return;
    const timer = window.setTimeout(() => {
      resultsRef.current?.scrollIntoView({
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        block: 'start',
      });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [result, status]);

  const selectedOption =
    result && !result.sameSpot
      ? (result.options.find((option) => option.id === selectedId) ?? result.options[0] ?? null)
      : null;

  const liveMessage =
    status === 'loading'
      ? 'Planning your way back.'
      : status === 'error'
        ? 'Planning failed. See the message for details.'
        : status === 'done' && result
          ? result.sameSpot
            ? 'You are already at your car.'
            : `Found ${result.options.length} ${result.options.length === 1 ? 'option' : 'options'} for the way back.`
          : '';

  return (
    <>
      <div className="app" id="top">
        <div className="sidebar" ref={sidebarRef}>
          <header className="masthead">
            <button type="button" className="brand" onClick={scrollToTop} aria-label="Retrieve, back to top">
              <WingIcon size={35} />
              <span>Retrieve</span>
            </button>
            <div className="masthead-actions">
              <InstallButton />
              <button
                type="button"
                className="about-link"
                onClick={() => setAboutOpen(true)}
                title="About the data"
              >
                <Info size={14} aria-hidden="true" />
                <span className="about-label">About the data</span>
              </button>
            </div>
          </header>

          <main className="sidebar-content">
            <section className="hero" aria-labelledby="hero-title">
              <h1 id="hero-title">
                Land anywhere.
                <br />
                Get back to your car.
              </h1>
              <p className="hero-lead">
                Compare a taxi, bus, train or walk from where you landed. Times use live timetables when they
                are available.
              </p>
            </section>

            <PlannerForm
              landing={landing}
              car={car}
              pickup={pickup}
              onLandingChange={handleLandingChange}
              onCarChange={handleCarChange}
              onPickupChange={handlePickupChange}
              departureMode={departureMode}
              onDepartureModeChange={handleDepartureModeChange}
              departureTime={departureTime}
              onDepartureTimeChange={handleDepartureTimeChange}
              loading={status === 'loading'}
              formError={formError}
              onSubmit={handleSubmit}
            />

            <div className="results-anchor" ref={resultsRef}>
              {status !== 'idle' && landing && car ? (
                <Results
                  status={status}
                  result={result}
                  error={error}
                  landing={landing}
                  car={car}
                  selectedId={selectedId}
                  currency={currency}
                  onSelect={handleSelect}
                  onRetry={handleSubmit}
                  onViewMap={scrollToMap}
                  onCurrencyChange={setCurrency}
                />
              ) : null}
            </div>

            <p className="sr-only" role="status" aria-live="polite">
              {liveMessage}
            </p>

            <footer className="data-credit">
              <p>Planning aid only. Check times and fares before you set off.</p>
              <p>
                Bus and train times from{' '}
                <a href="https://transitous.org/sources/" target="_blank" rel="noopener noreferrer">
                  Transitous
                </a>
                . Maps ©{' '}
                <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
                  OpenStreetMap
                </a>{' '}
                contributors. Routes by OSRM.
              </p>
              <p>
                <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer">
                  Open-source code (MIT)
                </a>
                {' · '}
                <a href={CONTACT_URL} target="_blank" rel="noopener noreferrer">
                  Contact
                </a>
              </p>
            </footer>
          </main>
        </div>

        <section className="map-panel" ref={mapPanelRef} aria-label="Journey map">
          <MapStage
            landing={landing}
            car={car}
            pickup={pickup}
            option={selectedOption}
            onTryExample={handleTryExample}
            onMapPick={handleMapPick}
          />
        </section>
      </div>

      <AboutDialog open={aboutOpen} onClose={() => setAboutOpen(false)} />
    </>
  );
}
