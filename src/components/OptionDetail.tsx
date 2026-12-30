import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  CarTaxiFront,
  Check,
  CircleAlert,
  Clock,
  Copy,
  ExternalLink,
  Flag,
  Footprints,
  Map as MapIcon,
  Navigation,
} from 'lucide-react';
import type { Currency, OsrmStep, Place, TransitItinerary, TransitLeg, TravelOption } from '../types';
import { formatClock, formatDistance, formatDuration, formatMoney, formatPlaceCoords, pluralize } from '../lib/format';
import { CURRENCY_OPTIONS } from '../lib/geo';
import { googleDirectionsUrl, googleTaxiSearchUrl } from '../lib/links';
import { BustimesLink } from './BustimesLink';
import { ShareRoute } from './ShareRoute';
import {
  estimateTaxiFare,
  getBadgeText,
  getShortLineCode,
  getTransitStyle,
  modeNoun,
  transitGroup,
  WALK_STYLE,
} from '../lib/plan';

type OptionDetailProps = {
  option: TravelOption;
  landing: Place;
  car: Place;
  currency: Currency;
  requestedAt: string;
  onCurrencyChange: (currency: Currency) => void;
  onViewMap: () => void;
};

function transitLegTitle(leg: TransitLeg): string {
  const destination = (leg.headsign || leg.tripTo?.name || leg.to.name || '').trim();
  const code = getShortLineCode(leg);
  const vehicle = code ? `${modeNoun(leg.mode)} ${code}` : modeNoun(leg.mode);
  return destination ? `${vehicle} towards ${destination}` : vehicle;
}

function trackNote(leg: TransitLeg): string {
  const track = (leg.from.track || leg.from.scheduledTrack || '').trim();
  if (!track) return '';
  const group = transitGroup(leg.mode);
  if (group === 'rail' || group === 'metro' || group === 'tram') return `Platform ${track}`;
  if (group === 'bus' || group === 'coach') return `Stand ${track}`;
  return `Stop ${track}`;
}

function liveNote(leg: TransitLeg): string {
  if (!leg.realTime) return '';
  const actual = Date.parse(leg.startTime);
  const scheduled = Date.parse(leg.scheduledStartTime ?? leg.startTime);
  if (!Number.isFinite(actual) || !Number.isFinite(scheduled)) return 'Live time';
  const diffMinutes = Math.round((actual - scheduled) / 60000);
  if (diffMinutes >= 2) return `Live, ${diffMinutes} min late`;
  if (diffMinutes <= -1) return `Live, ${Math.abs(diffMinutes)} min early`;
  return 'Live time';
}

function transitLegDetail(leg: TransitLeg): string {
  const parts: string[] = [];
  if (leg.from.name && leg.to.name) parts.push(`${leg.from.name} → ${leg.to.name}`);
  parts.push(formatDuration(leg.duration));
  if (leg.intermediateStops && leg.intermediateStops.length > 0) {
    parts.push(pluralize(leg.intermediateStops.length + 1, 'stop'));
  }
  const track = trackNote(leg);
  if (track) parts.push(track);
  const live = liveNote(leg);
  if (live) parts.push(live);
  return parts.join(' · ');
}

function walkLegTitle(leg: TransitLeg, index: number, total: number, pickup?: Place): string {
  if (index === total - 1) return pickup ? `Meet Lyn at ${pickup.name}` : 'Walk to your car';
  const destination = leg.to.name && leg.to.name !== 'END' ? leg.to.name : 'the stop';
  return `Walk to ${destination}`;
}

function walkLegDetail(leg: TransitLeg): string {
  const parts = [formatDuration(leg.duration)];
  if (leg.distance && leg.distance > 0) parts.push(formatDistance(leg.distance));
  return parts.join(' · ');
}

function TransitTimeline({ itinerary, pickup }: { itinerary: TransitItinerary; pickup?: Place }) {
  const rows: ReactNode[] = [];
  itinerary.legs.forEach((leg, index) => {
    if (index > 0) {
      const previous = itinerary.legs[index - 1];
      const waitSec = (Date.parse(leg.startTime) - Date.parse(previous.endTime)) / 1000;
      if (Number.isFinite(waitSec) && waitSec >= 90) {
        rows.push(
          <li key={`wait-${index}`} className="timeline-wait">
            <Clock size={12} aria-hidden="true" />
            <span>
              Wait {formatDuration(waitSec)}
              {leg.from.name ? ` at ${leg.from.name}` : ''}
            </span>
          </li>,
        );
      }
    }

    const isWalk = leg.mode === 'WALK';
    const style = isWalk ? WALK_STYLE : getTransitStyle(leg.mode);
    const badge = isWalk ? null : getBadgeText(leg);
    rows.push(
      <li key={`leg-${index}-${leg.startTime}`} className={`timeline-step${isWalk ? ' is-walk' : ''}`}>
        <span
          className="timeline-badge"
          style={{ background: style.badgeBg, color: style.badgeFg }}
          aria-hidden="true"
        >
          {isWalk ? <Footprints size={15} /> : badge}
        </span>
        <div className="timeline-body">
          <div className="timeline-row">
            <span className="timeline-time">{formatClock(leg.startTime)}</span>
            <span className="timeline-title">
              {isWalk ? walkLegTitle(leg, index, itinerary.legs.length, pickup) : transitLegTitle(leg)}
            </span>
          </div>
          <p className="timeline-detail">{isWalk ? walkLegDetail(leg) : transitLegDetail(leg)}</p>
          {!isWalk ? <BustimesLink leg={leg} /> : null}
        </div>
      </li>,
    );
  });

  return <ol className="timeline">{rows}</ol>;
}

function capitalize(value: string): string {
  return value.length > 0 ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}

function walkInstruction(step: OsrmStep, index: number, total: number): string {
  const type = step.maneuver?.type ?? '';
  const name = (step.name ?? '').trim();
  if (index === total - 1 || type === 'arrive') return 'Arrive at your car';

  const modifier = (step.maneuver?.modifier ?? '').replace('sharp ', 'sharply ').replace('slight ', 'slightly ');
  const onto = name ? ` onto ${name}` : '';

  switch (type) {
    case 'depart':
      return name ? `Start on ${name}` : 'Start walking';
    case 'turn':
      return `Turn ${modifier || 'left'}${onto}`;
    case 'new name':
    case 'continue':
      return `Continue${modifier && modifier !== 'straight' ? ` ${modifier}` : ''}${name ? ` on ${name}` : ''}`;
    case 'end of road':
      return `Turn ${modifier || 'left'} at the end of the road${onto}`;
    case 'fork':
      return `Keep ${modifier || 'left'}${onto}`;
    case 'merge':
      return `Merge ${modifier || 'left'}${onto}`;
    case 'roundabout':
    case 'rotary':
      return `Take the roundabout exit${onto}`;
    case 'exit roundabout':
    case 'exit rotary':
      return `Leave the roundabout${onto}`;
    case 'use lane':
      return `Keep ${modifier || 'left'}${name ? ` to stay on ${name}` : ''}`;
    default:
      return `${capitalize(type.replace(/_/g, ' '))}${onto}`;
  }
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the older copy method.
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    textarea.remove();
    return ok;
  } catch {
    return false;
  }
}

function ViewMapButton({ onViewMap }: { onViewMap: () => void }) {
  return (
    <button type="button" className="action-button action-button--secondary view-map-btn" onClick={onViewMap}>
      <MapIcon size={15} aria-hidden="true" /> View on map
    </button>
  );
}

function TransitDetail({
  option,
  landing,
  car,
 currency,
  requestedAt,
  onViewMap,
}: {
  option: TravelOption;
  landing: Place;
  car: Place;
  currency: Currency;
  requestedAt: string;
  onViewMap: () => void;
}) {
  if (!option.itinerary) return null;
  const transitLegs = option.itinerary.legs.filter((leg) => leg.mode !== 'WALK');
  const hasLive = transitLegs.some((leg) => leg.realTime);
  const destination = option.pickup ?? car;
  const taxiTail = option.taxiTail;
  const taxiFare = taxiTail
    ? estimateTaxiFare(taxiTail.drive.distance, taxiTail.drive.duration, currency)
    : null;

  return (
    <div className="option-detail">
      <div className="detail-status-row">
        <span className={`status-pill${hasLive ? ' status-pill--live' : ''}`}>
          {hasLive ? <span className="live-dot" aria-hidden="true" /> : null}
          {hasLive ? 'Live times where available' : 'Timetable times'}
        </span>
        <span className="detail-caption">Check before you set off</span>
      </div>

      {option.pickup ? (
        <div className="pickup-box">
          <Flag size={17} aria-hidden="true" />
          <p>
            Lyn can pick you up at <strong>{option.pickup.name}</strong>.
          </p>
        </div>
      ) : null}

      <TransitTimeline itinerary={option.itinerary} pickup={option.pickup} />

      {taxiTail && taxiFare ? (
        <div className="taxi-tail-box">
          <CarTaxiFront size={18} aria-hidden="true" />
          <div>
            <strong>Taxi from {taxiTail.station.name} to your car</strong>
            <p>
              {formatDistance(taxiTail.drive.distance)} · about {formatDuration(taxiTail.drive.duration)} · guide fare{' '}
              {formatMoney(taxiFare.min, currency)}–{formatMoney(taxiFare.max, currency)}
            </p>
            <a
              className="taxi-tail-link"
              href={googleTaxiSearchUrl(taxiTail.station)}
              target="_blank"
              rel="noopener noreferrer"
            >
              Find a taxi nearby
              <ExternalLink size={12} aria-hidden="true" />
            </a>
          </div>
        </div>
      ) : null}

      <div className="detail-actions">
        <a
          className="action-button"
          href={googleDirectionsUrl(landing, destination, 'transit')}
          target="_blank"
          rel="noopener noreferrer"
        >
          <Navigation size={15} aria-hidden="true" /> Open in Google Maps
          <ExternalLink size={13} aria-hidden="true" />
        </a>
        <ViewMapButton onViewMap={onViewMap} />
      </div>
      <ShareRoute option={option} landing={landing} car={car} requestedAt={requestedAt} />
      <p className="detail-source">
        Bus and train data from Transitous. Fares are not included. Check with the operator before you travel.
      </p>
    </div>
  );
}

function TaxiDetail({
  option,
  landing,
  car,
  currency,
  requestedAt,
  onCurrencyChange,
  onViewMap,
}: OptionDetailProps) {
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<number | null>(null);
  const coords = formatPlaceCoords(landing);
  const fare = estimateTaxiFare(option.distanceMeters ?? 0, option.durationSec, currency);

  useEffect(
    () => () => {
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
    },
    [],
  );

  const handleCopy = async () => {
    const ok = await copyText(coords);
    if (!ok) return;
    setCopied(true);
    if (copyTimer.current) window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopied(false), 2200);
  };

  return (
    <div className="option-detail">
      <div className="fare-box">
        <div className="fare-row">
          <div>
            <span className="fare-label">Typical taxi fare guide</span>
            <div className="fare-value">
              {formatMoney(fare.min, currency)}–{formatMoney(fare.max, currency)}
            </div>
          </div>
          <label className="currency-field">
            <span className="currency-label">Currency</span>
            <select
              className="currency-select"
              value={currency}
              aria-label="Currency for taxi fare guide"
              onChange={(event) => onCurrencyChange(event.target.value as Currency)}
            >
              {CURRENCY_OPTIONS.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="fare-note">
          A rough guide from driving distance and time, not a quote. Licensed fares vary by area and time of
          day. Tolls and waiting time are not included.
        </p>
      </div>

      <div className="driver-box">
        <div className="driver-copy">
          <span className="driver-label">Tell the driver where you are</span>
          <code className="coords">{coords}</code>
        </div>
        <button
          type="button"
          className="action-button action-button--secondary"
          onClick={handleCopy}
          aria-label={copied ? 'Landing coordinates copied' : 'Copy landing coordinates'}
        >
          {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
          {copied ? 'Copied' : 'Copy coordinates'}
        </button>
      </div>

      <div className="detail-actions">
        <a
          className="action-button"
          href={googleTaxiSearchUrl(landing)}
          target="_blank"
          rel="noopener noreferrer"
        >
          <CarTaxiFront size={16} aria-hidden="true" /> Find a taxi nearby
          <ExternalLink size={13} aria-hidden="true" />
        </a>
        <ViewMapButton onViewMap={onViewMap} />
      </div>
      <ShareRoute option={option} landing={landing} car={car} requestedAt={requestedAt} />
      <p className="detail-source">
        The taxi route drives from your landing spot to your car. Confirm the fare with the driver before you
        set off.
      </p>
    </div>
  );
}

function WalkDetail({ option, landing, car, requestedAt, onViewMap }: OptionDetailProps) {
  const steps = option.road?.steps ?? [];
  const isLongWalk = option.durationSec > 3 * 3600 || (option.distanceMeters ?? 0) > 20000;
  const visibleSteps = steps
    .map((step, index) => ({ step, index }))
    .filter(({ step, index }) => step.distance > 0.5 || index === steps.length - 1 || step.maneuver?.type === 'arrive')
    .slice(0, 40);

  return (
    <div className="option-detail">
      {isLongWalk ? (
        <div className="warning-box">
          <CircleAlert size={17} aria-hidden="true" />
          <p>
            This is a long walk ({formatDistance(option.distanceMeters)}). Check daylight and weather before
            you set off.
          </p>
        </div>
      ) : null}

      {steps.length > 0 ? (
        <details className="walk-directions">
          <summary>Turn-by-turn directions</summary>
          <ol className="walk-step-list">
            {visibleSteps.map(({ step, index }) => (
              <li key={`${index}-${step.maneuver?.type ?? 'step'}`} className="walk-step">
                <span className="walk-step-number">{index + 1}</span>
                <span className="walk-step-text">
                  <span className="walk-step-instruction">{walkInstruction(step, index, steps.length)}</span>
                  {step.distance > 0 ? (
                    <span className="walk-step-distance">{formatDistance(step.distance)}</span>
                  ) : null}
                </span>
              </li>
            ))}
          </ol>
          {steps.length > visibleSteps.length ? (
            <p className="walk-more">Follow the map for the remaining turns.</p>
          ) : null}
        </details>
      ) : null}

      <div className="detail-actions">
        <a
          className="action-button"
          href={googleDirectionsUrl(landing, car, 'walking')}
          target="_blank"
          rel="noopener noreferrer"
        >
          <Footprints size={16} aria-hidden="true" /> Open walking directions
          <ExternalLink size={13} aria-hidden="true" />
        </a>
        <ViewMapButton onViewMap={onViewMap} />
      </div>
      <ShareRoute option={option} landing={landing} car={car} requestedAt={requestedAt} />
      <p className="detail-source">
        Walking route from OpenStreetMap data. Footpaths can be rough, overgrown or closed. Follow local signs
        and access rules.
      </p>
    </div>
  );
}

export function OptionDetail(props: OptionDetailProps) {
  if (props.option.kind === 'transit') {
    return (
      <TransitDetail
        option={props.option}
        landing={props.landing}
        car={props.car}
        currency={props.currency}
        requestedAt={props.requestedAt}
        onViewMap={props.onViewMap}
      />
    );
  }
  if (props.option.kind === 'taxi') {
    return <TaxiDetail {...props} />;
  }
  return <WalkDetail {...props} />;
}
