import type { Currency, Place, PlanResult, TransitLeg, TravelOption } from '../types';
import { SOURCE_URL } from './contact';
import {
  formatClock,
  formatDistance,
  formatDuration,
  formatMoney,
  formatPlaceCoords,
  pluralize,
} from './format';
import { estimateTaxiFare, getShortLineCode, modeNoun } from './plan';

export const ROUTE_REPORT_TEMPLATE = 'route-report.md';

export type RouteReportInput = {
  result: PlanResult;
  option: TravelOption;
  landing: Place;
  car: Place;
  currency: Currency;
  userAgent?: string;
};

export type RouteReport = {
  title: string;
  body: string;
  url: string;
};

const DATE_FORMAT = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function oneLine(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

function shorten(value: string, max: number): string {
  const text = oneLine(value);
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function formatRequestedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  const abs = Math.abs(offset);
  const zone = `UTC${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
  return `${DATE_FORMAT.format(date)} (${zone})`;
}

function placeLine(place: Place): string {
  const name = oneLine(place.name || place.label || 'Unknown place');
  const label = oneLine(place.label);
  let text = name;
  if (label && label !== name) {
    text = label.startsWith(name) ? label : `${name} — ${label}`;
  }
  return `${text} (${formatPlaceCoords(place)})`;
}

function optionSummary(option: TravelOption, requestedAt: string, currency: Currency): string {
  if (option.kind === 'taxi') {
    const fare = estimateTaxiFare(option.distanceMeters ?? 0, option.durationSec, currency);
    const drive = formatDistance(option.distanceMeters);
    return `drive${drive ? ` ${drive}` : ''} · guide fare ${formatMoney(fare.min, currency)}–${formatMoney(fare.max, currency)}`;
  }

  if (option.kind === 'transit' && option.itinerary) {
    const itinerary = option.itinerary;
    const changes = itinerary.transfers === 0 ? 'direct' : pluralize(itinerary.transfers, 'change');
    return `leave ${formatClock(itinerary.startTime)} · arrive ${formatClock(itinerary.endTime)} · ${changes}`;
  }

  const distance = formatDistance(option.distanceMeters);
  const arrival = new Date(Date.parse(requestedAt) + option.durationSec * 1000);
  const arrivalText = Number.isNaN(arrival.getTime()) ? '' : ` · arrive about ${formatClock(arrival)}`;
  return `walk${distance ? ` ${distance}` : ''}${arrivalText}`;
}

function legLine(leg: TransitLeg): string {
  const time = `${formatClock(leg.startTime)}–${formatClock(leg.endTime)}`;
  const from = oneLine(leg.from.name);
  const to = oneLine(leg.to.name);
  const route = from && to ? `${from} → ${to}` : from || to || 'stop names missing';

  if (leg.mode === 'WALK') {
    const distance = formatDistance(leg.distance);
    return `${time} Walk: ${route}${distance ? ` (${distance})` : ''}`;
  }

  const code = getShortLineCode(leg);
  const vehicle = `${modeNoun(leg.mode)}${code ? ` ${code}` : ''}`;
  const destination = oneLine(leg.headsign || leg.tripTo?.name || leg.to.name);
  const bits = [`${time} ${vehicle}${destination ? ` towards ${destination}` : ''}: ${route}`];
  if (leg.duration > 0) bits.push(formatDuration(leg.duration));
  if (leg.realTime) bits.push('live time');
  if (leg.cancelled) bits.push('cancelled');
  return bits.join(' · ');
}

function chosenOptionLines(option: TravelOption, requestedAt: string, currency: Currency): string[] {
  const lines = [
    `- Option: ${oneLine(option.title)}`,
    `- Tag: ${option.tag ?? 'none'}`,
    `- Duration: ${formatDuration(option.durationSec)}`,
    '- Details:',
  ];

  if (option.kind === 'taxi') {
    const fare = estimateTaxiFare(option.distanceMeters ?? 0, option.durationSec, currency);
    const distance = formatDistance(option.distanceMeters);
    lines.push(
      `  - Guide fare: ${formatMoney(fare.min, currency)}–${formatMoney(fare.max, currency)} (${currency}), rough guide only`,
    );
    lines.push(`  - Drive: ${distance || 'distance unknown'} · ${formatDuration(option.durationSec)}`);
  } else if (option.kind === 'transit' && option.itinerary) {
    const itinerary = option.itinerary;
    const changes = itinerary.transfers === 0 ? 'direct' : pluralize(itinerary.transfers, 'change');
    lines.push(
      `  - Leave ${formatClock(itinerary.startTime)} · arrive ${formatClock(itinerary.endTime)} · ${changes}`,
    );
    if (option.pickup) lines.push(`  - Lyn pickup at: ${placeLine(option.pickup)}`);
    lines.push('  - Steps:');
    for (const leg of itinerary.legs) lines.push(`    - ${legLine(leg)}`);
    if (option.taxiTail) {
      const tail = option.taxiTail;
      const fare = estimateTaxiFare(tail.drive.distance, tail.drive.duration, currency);
      const distance = formatDistance(tail.drive.distance);
      lines.push(
        `  - Taxi from ${placeLine(tail.station)} to car: ${distance || 'distance unknown'} · ${formatDuration(tail.drive.duration)} · guide fare ${formatMoney(fare.min, currency)}–${formatMoney(fare.max, currency)} (${currency}), rough guide only`,
      );
    }
  } else {
    const distance = formatDistance(option.distanceMeters);
    const arrival = new Date(Date.parse(requestedAt) + option.durationSec * 1000);
    const arrivalText = Number.isNaN(arrival.getTime()) ? '' : ` · arrive about ${formatClock(arrival)}`;
    lines.push(`  - Walk: ${distance || 'distance unknown'}${arrivalText}`);
  }

  return lines;
}

function appNoticeLines(result: PlanResult): string[] {
  const notices: string[] = [];
  if (result.transitError) {
    notices.push(`Bus and train times failed to load: ${oneLine(result.transitError)}`);
  } else if (result.transitStatus === 'empty') {
    notices.push('No bus or train options were found for this time.');
  }
  if (result.taxiError) notices.push(`Taxi route failed to load: ${oneLine(result.taxiError)}`);
  if (result.walkError) notices.push(`Walking route failed to load: ${oneLine(result.walkError)}`);
  if (notices.length === 0) return ['- None.'];
  return notices.map((notice) => `- ${notice}`);
}

/** Build a GitHub new-issue link for the option selected in the app. */
export function buildRouteReport({
  result,
  option,
  landing,
  car,
  currency,
  userAgent,
}: RouteReportInput): RouteReport {
  const title = `Route report: ${shorten(landing.name, 32)} → ${shorten(car.name, 32)}`;
  const isExample = landing.source === 'example' || car.source === 'example';

  const otherOptions = result.options.map((item) => {
    const tag = item.tag ? ` (${item.tag})` : '';
    return `- ${oneLine(item.title)}${tag} — ${formatDuration(item.durationSec)} · ${optionSummary(
      item,
      result.requestedAt,
      currency,
    )}`;
  });

  const body = [
    '<!-- Generated by Retrieve. Remove any private places or details before you submit. -->',
    '',
    '## What looks wrong?',
    '',
    'Replace this line with what is wrong or surprising about the route decision.',
    '',
    '## Expected route or decision',
    '',
    'Replace this line with the route or decision you expected, and why.',
    '',
    '## Trip details',
    '',
    `- Landing (start): ${placeLine(landing)}`,
    `- Car (destination): ${placeLine(car)}`,
    ...(option.pickup ? [`- Lyn pickup point: ${placeLine(option.pickup)}`] : []),
    `- Requested departure: ${formatRequestedAt(result.requestedAt)}`,
    `- Trip type: ${isExample ? 'Example trip' : 'User-entered places'}`,
    `- Currency for taxi guide: ${currency}`,
    '',
    '## Chosen option',
    '',
    ...chosenOptionLines(option, result.requestedAt, currency),
    '',
    '## Other options shown',
    '',
    ...otherOptions,
    '',
    '## App notices',
    '',
    ...appNoticeLines(result),
    '',
    '## Device and browser',
    '',
    userAgent ? `- ${oneLine(userAgent)}` : '- Not recorded',
  ].join('\n');

  const params = new URLSearchParams({
    template: ROUTE_REPORT_TEMPLATE,
    title,
    body,
  });

  return {
    title,
    body,
    url: `${SOURCE_URL}/issues/new?${params.toString()}`,
  };
}
