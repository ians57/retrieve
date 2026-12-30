import type { Place, TransitLeg, TravelOption } from '../types';
import { formatClock, formatDistance, formatDuration, pluralize } from './format';
import { getShortLineCode, modeNoun } from './plan';

const DAY_FORMAT = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

function oneLine(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

function appUrl(): string {
  if (typeof window !== 'undefined' && window.location?.origin) return window.location.origin;
  return 'https://retrieve-rlxynw.freebuff.site';
}

function legShareLine(leg: TransitLeg): string {
  const time = formatClock(leg.startTime);
  if (leg.mode === 'WALK') {
    const distance = formatDistance(leg.distance);
    const to = oneLine(leg.to.name) || 'the next stop';
    return `${time} Walk to ${to} (${formatDuration(leg.duration)}${distance ? `, ${distance}` : ''})`;
  }
  const code = getShortLineCode(leg);
  const vehicle = `${modeNoun(leg.mode)}${code ? ` ${code}` : ''}`;
  const destination = oneLine(leg.headsign || leg.tripTo?.name || leg.to.name);
  const from = oneLine(leg.from.name);
  const to = oneLine(leg.to.name);
  const stops = from && to ? `: ${from} → ${to}` : '';
  return `${time} ${vehicle}${destination ? ` towards ${destination}` : ''}${stops}`;
}

/** Plain-text summary of the selected route, for WhatsApp, Telegram and email. */
export function buildRouteShareText(
  option: TravelOption,
  landing: Place,
  car: Place,
  requestedAt: string,
): string {
  const lines: string[] = [];
  lines.push(`Retrieve route: ${oneLine(option.title)}`);
  lines.push(`${oneLine(landing.name)} → ${oneLine(car.name)}`);
  lines.push(`Total: ${formatDuration(option.durationSec)}`);

  if (option.kind === 'transit' && option.itinerary) {
    const itinerary = option.itinerary;
    const changes = itinerary.transfers === 0 ? 'direct' : pluralize(itinerary.transfers, 'change');
    const day = DAY_FORMAT.format(new Date(itinerary.startTime));
    lines.push(`Leave ${day} at ${formatClock(itinerary.startTime)} · arrive ${formatClock(itinerary.endTime)} · ${changes}`);
    if (option.pickup) lines.push(`Return location: ${oneLine(option.pickup.name)}`);
    lines.push('Steps:');
    for (const leg of itinerary.legs) lines.push(`- ${legShareLine(leg)}`);
    if (option.taxiTail) {
      lines.push(`- Taxi from ${oneLine(option.taxiTail.station.name)} to your car`);
    }
  } else if (option.kind === 'taxi') {
    const distance = formatDistance(option.distanceMeters);
    lines.push(`Taxi door to door${distance ? ` (${distance})` : ''} · about ${formatDuration(option.durationSec)}`);
  } else {
    const distance = formatDistance(option.distanceMeters);
    const arrival = new Date(Date.parse(requestedAt) + option.durationSec * 1000);
    const arrivalText = Number.isNaN(arrival.getTime()) ? '' : ` · arrive about ${formatClock(arrival)}`;
    lines.push(`Walk${distance ? ` ${distance}` : ''}${arrivalText}`);
  }

  lines.push(`Open Retrieve: ${appUrl()}`);
  return lines.join('\n');
}

export type ShareLinks = {
  whatsapp: string;
  telegram: string;
  email: string;
};

export function buildShareLinks(
  option: TravelOption,
  landing: Place,
  car: Place,
  requestedAt: string,
): ShareLinks {
  const text = buildRouteShareText(option, landing, car, requestedAt);
  const subject = `Route: ${oneLine(landing.name)} → ${oneLine(car.name)}`;
  return {
    whatsapp: `https://wa.me/?text=${encodeURIComponent(text)}`,
    telegram: `https://t.me/share/url?url=${encodeURIComponent(appUrl())}&text=${encodeURIComponent(text)}`,
    email: `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`,
  };
}
