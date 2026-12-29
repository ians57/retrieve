import type { Currency, Place } from '../types';

const CLOCK_FORMAT = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** 24-hour clock, in the pilot's own time zone. */
export function formatClock(value: string | number | Date): string {
  return CLOCK_FORMAT.format(new Date(value));
}

/** True when two times fall on the same calendar day in the pilot's time zone. */
export function isSameLocalDay(first: string | number | Date, second: string | number | Date): boolean {
  const a = new Date(first);
  const b = new Date(second);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return true;
  return a.toDateString() === b.toDateString();
}

export function formatDuration(seconds: number): string {
  const totalMinutes = Math.max(1, Math.round(seconds / 60));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes} min`;
  if (minutes === 0) return `${hours} h`;
  return `${hours} h ${minutes} min`;
}

export function formatDistance(meters: number | undefined): string {
  if (meters == null || !Number.isFinite(meters)) return '';
  if (meters < 1000) {
    const rounded = Math.round(meters / 10) * 10;
    return `${Math.max(0, rounded)} m`;
  }
  const km = meters / 1000;
  if (km < 10) return `${km.toFixed(1)} km`;
  return `${Math.round(km)} km`;
}

export function formatMoney(amount: number, currency: Currency): string {
  return new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatCoords(lat: number, lon: number): string {
  return `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
}

export function formatPlaceCoords(place: Place): string {
  return formatCoords(place.lat, place.lon);
}

export function formatMinutes(seconds: number): string {
  return `${Math.max(1, Math.round(seconds / 60))} min`;
}

/** Convert a Date to the value format used by <input type="datetime-local">. */
export function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Default "later" departure: next quarter hour, at least 15 minutes from now. */
export function nextQuarterHour(now = new Date()): Date {
  const result = new Date(now);
  result.setSeconds(0, 0);
  result.setMinutes(result.getMinutes() + (15 - (result.getMinutes() % 15)));
  return result;
}

export function waitNote(waitSec: number): string | null {
  if (waitSec < 5 * 60) return null;
  const rounded = Math.round(waitSec / 60);
  const text = rounded >= 60 ? formatDuration(rounded * 60) : `${rounded} min`;
  return `Next departure in ${text}`;
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}
