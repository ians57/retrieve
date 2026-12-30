import type { CSSProperties } from 'react';
import '../results-actions.css';
import {
  BusFront,
  CarTaxiFront,
  Check,
  ChevronDown,
  CircleAlert,
  Flag,
  Footprints,
  Info,
  LoaderCircle,
  RefreshCw,
  Search,
  Ship,
  TrainFront,
  TramFront,
} from 'lucide-react';
import type { Currency, MoreRoutesState, Place, PlanResult, TravelOption } from '../types';
import { formatClock, formatDistance, formatDuration, formatMoney, isSameLocalDay, pluralize, waitNote } from '../lib/format';
import { estimateTaxiFare, getShortLineCode, modeNoun, transitGroup } from '../lib/plan';
import { buildRouteReport } from '../lib/report';
import { bustimesSearchUrl } from '../lib/links';
import { BustimesLink } from './BustimesLink';
import { OptionDetail } from './OptionDetail';

type ResultsStatus = 'loading' | 'done' | 'error';

type ResultsProps = {
  status: ResultsStatus;
  result: PlanResult | null;
  error: string | null;
  landing: Place;
  car: Place;
  selectedId: string | null;
  currency: Currency;
  onSelect: (id: string) => void;
  onRetry: () => void;
  onViewMap: () => void;
  onCurrencyChange: (currency: Currency) => void;
  moreState: MoreRoutesState;
  moreError: string | null;
  moreAdded: number;
  onMoreRoutes: () => void;
};

type NoteTone = 'plain' | 'live' | 'warn' | 'pickup' | 'taxi';
type Note = { text: string; tone: NoteTone };

function transitGroups(option: TravelOption): Set<string> {
  return new Set(
    (option.itinerary?.legs ?? [])
      .filter((leg) => leg.mode !== 'WALK')
      .map((leg) => transitGroup(leg.mode)),
  );
}

function modeTileStyle(option: TravelOption): CSSProperties {
  if (option.kind === 'taxi') return { background: '#122826', color: '#ffffff' };
  if (option.kind === 'walk') return { background: '#e4efe8', color: '#2f6653' };
  const groups = transitGroups(option);
  if (groups.has('rail') || groups.has('metro')) return { background: '#e8eefb', color: '#2f5bd3' };
  if (groups.has('tram')) return { background: '#f1e8fa', color: '#6e3aa3' };
  if (groups.has('ferry')) return { background: '#e3f2f7', color: '#0f6f8f' };
  return { background: '#fcebdb', color: '#b4470d' };
}

function ModeIcon({ option }: { option: TravelOption }) {
  if (option.kind === 'taxi') return <CarTaxiFront size={20} aria-hidden="true" />;
  if (option.kind === 'walk') return <Footprints size={19} aria-hidden="true" />;
  const groups = transitGroups(option);
  if (groups.has('rail') || groups.has('metro')) return <TrainFront size={20} aria-hidden="true" />;
  if (groups.has('tram')) return <TramFront size={20} aria-hidden="true" />;
  if (groups.has('ferry')) return <Ship size={20} aria-hidden="true" />;
  return <BusFront size={20} aria-hidden="true" />;
}

function optionSub(option: TravelOption, requestedAt: string, currency: Currency): string {
  if (option.kind === 'taxi') {
    const fare = estimateTaxiFare(option.distanceMeters ?? 0, option.durationSec, currency);
    return `Door to door · guide fare ${formatMoney(fare.min, currency)}–${formatMoney(fare.max, currency)}`;
  }
  if (option.kind === 'transit' && option.itinerary) {
    return `Leave ${formatClock(option.itinerary.startTime)} · arrive ${option.taxiTail ? 'about ' : ''}${formatClock(option.itinerary.endTime)}`;
  }
  const arrival = new Date(Date.parse(requestedAt) + option.durationSec * 1000);
  const distance = formatDistance(option.distanceMeters);
  return `Arrive about ${formatClock(arrival)}${distance ? ` · ${distance}` : ''}`;
}

/** First step from the landing spot, so a collapsed card shows the walk or bus to the first stop. */
function firstLegText(option: TravelOption): string {
  if (option.kind !== 'transit') return '';
  const leg = option.itinerary?.legs[0];
  if (!leg) return '';
  const time = formatClock(leg.startTime);

  if (leg.mode === 'WALK') {
    const stop = leg.to.name && leg.to.name !== 'END' ? leg.to.name : 'the first stop';
    const distance = formatDistance(leg.distance);
    return `${time} Walk ${formatDuration(leg.duration)} to ${stop}${distance ? ` (${distance})` : ''}`;
  }

  const code = getShortLineCode(leg);
  const vehicle = `${modeNoun(leg.mode)}${code ? ` ${code}` : ''}`;
  const from = leg.from.name && leg.from.name !== 'START' ? ` from ${leg.from.name}` : '';
  const destination = (leg.headsign || leg.tripTo?.name || leg.to.name || '').trim();
  return `${time} ${vehicle}${from}${destination ? ` towards ${destination}` : ''}`;
}

function optionNotes(option: TravelOption): Note[] {
  const notes: Note[] = [];
  if (option.kind === 'transit') {
    if (option.taxiTail) notes.push({ text: `Taxi from ${option.taxiTail.station.name}`, tone: 'taxi' });
    if (option.pickup) notes.push({ text: 'Lyn pickup', tone: 'pickup' });
    const wait = waitNote(option.waitSec);
    if (wait) notes.push({ text: wait, tone: 'warn' });
    const transfers = option.itinerary?.transfers ?? 0;
    notes.push({ text: transfers === 0 ? 'Direct' : pluralize(transfers, 'change'), tone: 'plain' });
    const live = option.itinerary?.legs.some((leg) => leg.mode !== 'WALK' && leg.realTime);
    if (live) notes.push({ text: 'Live times', tone: 'live' });
  } else if (option.kind === 'walk') {
    if (option.durationSec > 3 * 3600 || (option.distanceMeters ?? 0) > 20000) {
      notes.push({ text: 'Long walk', tone: 'warn' });
    }
  }
  return notes;
}

function transitOnlyNextDay(result: PlanResult): boolean {
  const itineraries = result.options
    .map((option) => option.itinerary)
    .filter((itinerary): itinerary is NonNullable<typeof itinerary> => Boolean(itinerary));
  if (itineraries.length === 0) return false;
  return itineraries.every((itinerary) => !isSameLocalDay(itinerary.endTime, result.requestedAt));
}

function pickReason(result: PlanResult): string {
  const pick = result.options.find((option) => option.id === result.pickId) ?? result.options[0];
  if (!pick) return '';
  const hasTaxi = result.options.some((option) => option.kind === 'taxi');
  const hasTransit = result.options.some((option) => option.kind === 'transit');

  if (pick.kind === 'transit') {
    if (pick.taxiTail) {
      const carItineraries = result.options
        .filter((option) => option.kind === 'transit' && option.itinerary && !option.pickup && !option.taxiTail)
        .map((option) => option.itinerary);
      const carOnlyNextDay =
        carItineraries.length > 0 &&
        carItineraries.every((itinerary) => itinerary && !isSameLocalDay(itinerary.endTime, result.requestedAt));
      return carOnlyNextDay
        ? `Bus and train routes to your car arrive the next day, so a taxi from ${pick.taxiTail.station.name} gets you back sooner.`
        : `Take a taxi from ${pick.taxiTail.station.name} to finish the trip to your car.`;
    }
    if (pick.pickup) {
      const carItineraries = result.options
        .filter((option) => option.kind === 'transit' && option.itinerary && !option.pickup)
        .map((option) => option.itinerary);
      const carOnlyNextDay =
        carItineraries.length > 0 &&
        carItineraries.every((itinerary) => itinerary && !isSameLocalDay(itinerary.endTime, result.requestedAt));
      return carOnlyNextDay
        ? `Bus and train routes to your car arrive the next day, so this route to ${pick.pickup.name} is the best way home. Lyn can pick you up there.`
        : `This route gets you to ${pick.pickup.name}, where Lyn can pick you up.`;
    }
    return hasTaxi
      ? 'Our pick balances time and cost. A taxi is faster, but costs more.'
      : 'Our pick is the best bus or train option for this time.';
  }
  if (pick.kind === 'taxi') {
    if (transitOnlyNextDay(result)) {
      return 'Bus and train options only get you back the next day, so a taxi makes more sense here.';
    }
    if (hasTransit) return 'The next bus or train means a long wait, so a taxi makes more sense here.';
    if (result.transitStatus === 'error') {
      return 'Bus and train times could not be loaded, so a taxi is the quickest option shown.';
    }
    return 'No bus or train route was found for this time, so a taxi is the quickest way back.';
  }
  return 'Walking is your best option for this trip.';
}

type ServiceNotice = { text: string; tone: 'error' | 'info' };

function serviceNotices(result: PlanResult): ServiceNotice[] {
  const notices: ServiceNotice[] = [];
  const pick = result.options.find((option) => option.id === result.pickId) ?? result.options[0];

  if (result.transitError) {
    notices.push({ text: `Bus and train times could not be loaded: ${result.transitError}`, tone: 'error' });
  } else if (result.transitStatus === 'empty' && pick?.kind !== 'taxi') {
    notices.push({ text: 'No bus or train options were found for this time. Try a later departure or take a taxi.', tone: 'info' });
  }
  if (result.taxiError) notices.push({ text: `Taxi option unavailable: ${result.taxiError}`, tone: 'error' });
  if (result.walkError) notices.push({ text: `Walking option unavailable: ${result.walkError}`, tone: 'error' });
  if (result.pickupError) notices.push({ text: `Lyn pickup route unavailable: ${result.pickupError}`, tone: 'error' });
  return notices;
}

function tagClass(tag: NonNullable<TravelOption['tag']>): string {
  if (tag === 'Our pick') return 'pick';
  if (tag === 'Fastest') return 'fastest';
  return 'cheapest';
}

type OptionCardProps = {
  option: TravelOption;
  selected: boolean;
  requestedAt: string;
  landing: Place;
  car: Place;
  currency: Currency;
  onSelect: (id: string) => void;
  onViewMap: () => void;
  onCurrencyChange: (currency: Currency) => void;
};

function OptionCard({
  option,
  selected,
  requestedAt,
  landing,
  car,
  currency,
  onSelect,
  onViewMap,
  onCurrencyChange,
}: OptionCardProps) {
  const sub = optionSub(option, requestedAt, currency);
  const notes = optionNotes(option);
  const firstLeg = firstLegText(option);
  const busLeg =
    option.kind === 'transit'
      ? (option.itinerary?.legs.find((leg) => leg.mode === 'BUS' && bustimesSearchUrl(leg)) ?? null)
      : null;
  const expandLabel = option.kind === 'transit' ? 'Show steps' : option.kind === 'taxi' ? 'Show taxi details' : 'Show route';
  const ariaLabel = `${option.title}, ${formatDuration(option.durationSec)}, ${sub}${option.tag ? `. ${option.tag}` : ''}.${
    firstLeg ? ` First leg: ${firstLeg}.` : ''
  } ${selected ? 'Details shown.' : 'Show details.'}`;

  return (
    <article className={`option${selected ? ' is-selected' : ''}${option.tag === 'Our pick' ? ' is-pick' : ''}${option.taxiTail ? ' option--taxi-tail' : ''}`}>
      <button
        type="button"
        className="option-summary"
        onClick={() => onSelect(option.id)}
        aria-expanded={selected}
        aria-label={ariaLabel}
      >
        <span className="option-top">
          <span className="option-mode" style={modeTileStyle(option)}>
            <ModeIcon option={option} />
          </span>
          <span className="option-heading">
            <span className="option-title-row">
              <span className="option-title">{option.title}</span>
              {option.tag ? <span className={`tag tag--${tagClass(option.tag)}`}>{option.tag}</span> : null}
            </span>
            <span className="option-sub">{sub}</span>
          </span>
          <span className="option-duration">{formatDuration(option.durationSec)}</span>
        </span>

        <span className="ribbon" aria-hidden="true">
          {option.segments.map((segment) => (
            <span
              key={segment.id}
              className={`ribbon-seg${segment.dash ? ' ribbon-seg--walk' : ''}`}
              style={{
                flexGrow: Math.max(segment.durationSec, 20),
                ...(segment.dash ? {} : { background: segment.color }),
              }}
            />
          ))}
        </span>

        <span className="ribbon-legend" aria-hidden="true">
          {option.segments.map((segment) => (
            <span key={segment.id} className="legend-item">
              <span
                className={`legend-swatch${segment.dash ? ' is-walk' : ''}`}
                style={
                  segment.dash
                    ? { backgroundImage: `repeating-linear-gradient(90deg, ${segment.color} 0 3px, transparent 3px 6px)` }
                    : { background: segment.color }
                }
              />
              {segment.label}
            </span>
          ))}
        </span>

        {!selected && firstLeg ? (
          <span className="option-first-leg">
            <span className="option-first-leg-label">First leg</span>
            <span>{firstLeg}</span>
          </span>
        ) : null}

        {notes.length > 0 ? (
          <span className="option-notes">
            {notes.map((note) => (
              <span
                key={note.text}
                className={`note-chip${note.tone === 'live' ? ' note-chip--live' : note.tone === 'warn' ? ' note-chip--warn' : note.tone === 'pickup' ? ' note-chip--pickup' : note.tone === 'taxi' ? ' note-chip--taxi' : ''}`}
              >
                {note.tone === 'live' ? <span className="live-dot" aria-hidden="true" /> : null}
                {note.text}
              </span>
            ))}
          </span>
        ) : null}

        {!selected ? (
          <span className="option-expand">
            {expandLabel}
            <ChevronDown size={14} aria-hidden="true" />
          </span>
        ) : null}
      </button>

      {!selected && busLeg ? (
        <div className="option-bustimes-row">
          <BustimesLink leg={busLeg} className="option-bustimes" />
        </div>
      ) : null}

      {selected ? (
        <OptionDetail
          key={option.id}
          option={option}
          landing={landing}
          car={car}
          currency={currency}
          requestedAt={requestedAt}
          onCurrencyChange={onCurrencyChange}
          onViewMap={onViewMap}
        />
      ) : null}
    </article>
  );
}

function LoadingResults() {
  return (
    <section className="results" aria-busy="true" role="status">
      <div className="results-head">
        <div>
          <h2>Finding your way back…</h2>
          <p>Checking taxis, timetables and footpaths.</p>
        </div>
      </div>
      <div className="skeleton-list" aria-hidden="true">
        {[0, 1, 2].map((item) => (
          <div className="skeleton-card" key={item}>
            <div className="skeleton-row">
              <span className="skeleton-block skeleton-icon" />
              <span className="skeleton-lines">
                <span className="skeleton-block skeleton-line skeleton-line--title" />
                <span className="skeleton-block skeleton-line skeleton-line--sub" />
              </span>
              <span className="skeleton-block skeleton-line skeleton-line--time" />
            </div>
            <span className="skeleton-block skeleton-ribbon" />
          </div>
        ))}
      </div>
    </section>
  );
}

export function Results({
  status,
  result,
  error,
  landing,
  car,
  selectedId,
  currency,
  onSelect,
  onRetry,
  onViewMap,
  onCurrencyChange,
  moreState,
  moreError,
  moreAdded,
  onMoreRoutes,
}: ResultsProps) {
  if (status === 'loading') return <LoadingResults />;

  if (status === 'error') {
    return (
      <section className="results" aria-label="Journey options">
        <div className="message-card message-card--error" role="alert">
          <span className="message-icon" aria-hidden="true">
            <CircleAlert size={22} />
          </span>
          <div className="message-content">
            <h2>We couldn’t plan that trip</h2>
            <p>{error ?? 'Something went wrong while planning. Try again in a moment.'}</p>
            <button type="button" className="action-button" onClick={onRetry}>
              <RefreshCw size={15} aria-hidden="true" /> Try again
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (!result) return null;

  if (result.sameSpot) {
    return (
      <section className="results" aria-label="Journey options">
        <div className="message-card">
          <span className="message-icon message-icon--good" aria-hidden="true">
            <Check size={22} />
          </span>
          <div className="message-content">
            <h2>You’re already at your car</h2>
            <p>Your landing spot is right next to where you parked. No retrieve needed.</p>
          </div>
        </div>
      </section>
    );
  }

  if (result.options.length === 0) {
    return (
      <section className="results" aria-label="Journey options">
        <div className="message-card message-card--error" role="alert">
          <span className="message-icon" aria-hidden="true">
            <CircleAlert size={22} />
          </span>
          <div className="message-content">
            <h2>No way back found</h2>
            <p>
              We couldn’t get a taxi, walking or public transport route for this trip. Check your connection,
              the two places and the time, then try again.
            </p>
            <button type="button" className="action-button" onClick={onRetry}>
              <RefreshCw size={15} aria-hidden="true" /> Try again
            </button>
          </div>
        </div>
      </section>
    );
  }

  const selectedOption = result.options.find((option) => option.id === selectedId) ?? null;
  // The report still needs a route when every card is collapsed.
  const reportOption = selectedOption ?? result.options[0];
  const notices = serviceNotices(result);
  const report = buildRouteReport({
    result,
    option: reportOption,
    landing,
    car,
    currency,
    userAgent: typeof navigator === 'undefined' ? '' : navigator.userAgent,
  });

  return (
    <section className="results" aria-label="Journey options">
      <div className="results-head">
        <div>
          <h2>Ways back to your car</h2>
          <p>{pickReason(result)}</p>
        </div>
        <div className="results-actions">
          <button type="button" className="refresh-button" onClick={onRetry}>
            <RefreshCw size={14} aria-hidden="true" /> Refresh
          </button>
          <a
            className="refresh-button report-button"
            href={report.url}
            target="_blank"
            rel="noopener noreferrer"
            title="Open a GitHub issue with the selected route details"
            aria-label={`Report the selected route (${reportOption.title}) on GitHub, opens in a new tab`}
          >
            <Flag size={13} aria-hidden="true" /> Report route
          </a>
        </div>
      </div>

      <div className="options-list">
        {result.options.map((option) => (
          <OptionCard
            key={option.id}
            option={option}
            selected={option.id === selectedOption?.id}
            requestedAt={result.requestedAt}
            landing={landing}
            car={car}
            currency={currency}
            onSelect={onSelect}
            onViewMap={onViewMap}
            onCurrencyChange={onCurrencyChange}
          />
        ))}
      </div>

      <div className="more-routes">
        <button
          type="button"
          className="more-routes-button"
          onClick={onMoreRoutes}
          disabled={moreState === 'loading'}
          aria-busy={moreState === 'loading'}
        >
          {moreState === 'loading' ? (
            <LoaderCircle size={16} className="spin" aria-hidden="true" />
          ) : (
            <Search size={15} aria-hidden="true" />
          )}
          {moreState === 'loading' ? 'Looking for more routes…' : 'More routes'}
        </button>
        <p className="more-routes-hint" role="status">
          {moreState === 'loading'
            ? 'Checking slower journeys, more changes, and departures 30 minutes later.'
            : moreState === 'done'
              ? moreAdded > 0
                ? `Added ${pluralize(moreAdded, 'more route')}. Press More routes again to check 30 minutes later.`
                : 'No new routes found. Press More routes again to check 30 minutes later.'
              : moreState === 'empty'
                ? 'No more routes found. Try a different departure time.'
                : moreState === 'error'
                  ? (moreError ?? 'More routes could not be checked just now.')
                  : 'Find slower journeys with more changes, and a departure 30 minutes later.'}
        </p>
      </div>

      {notices.length > 0 ? (
        <div className="service-notices">
          {notices.map((notice) => (
            <p key={notice.text} className={`service-notice${notice.tone === 'info' ? ' service-notice--info' : ''}`}>
              {notice.tone === 'info' ? (
                <Info size={15} aria-hidden="true" />
              ) : (
                <CircleAlert size={15} aria-hidden="true" />
              )}
              <span>{notice.text}</span>
            </p>
          ))}
        </div>
      ) : null}
    </section>
  );
}
