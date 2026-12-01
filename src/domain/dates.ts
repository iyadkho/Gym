import type { DateStr, Weekday } from './types';

export const TIME_ZONE = 'Europe/Zurich';

const ymdFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Kalenderdatum eines Zeitpunkts in Europe/Zurich, als 'JJJJ-MM-TT'. */
export function toZurichDate(at: Date): DateStr {
  return ymdFormatter.format(at);
}

function parse(date: DateStr): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`Ungültiges Datum: ${date}`);
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function format(utcDate: Date): DateStr {
  return utcDate.toISOString().slice(0, 10);
}

export function addDays(date: DateStr, days: number): DateStr {
  const d = parse(date);
  d.setUTCDate(d.getUTCDate() + days);
  return format(d);
}

/** ISO-Wochentag (1 = Montag … 7 = Sonntag). */
export function isoWeekday(date: DateStr): Weekday {
  const day = parse(date).getUTCDay(); // 0 = Sonntag
  return (day === 0 ? 7 : day) as Weekday;
}

/** Montag der Kalenderwoche, in der das Datum liegt. Die Woche beginnt am Montag. */
export function weekStart(date: DateStr): DateStr {
  return addDays(date, 1 - isoWeekday(date));
}

/** Montag und Sonntag der Woche. */
export function weekRange(date: DateStr): { start: DateStr; end: DateStr } {
  const start = weekStart(date);
  return { start, end: addDays(start, 6) };
}

export function isInWeek(date: DateStr, anyDayOfWeek: DateStr): boolean {
  const { start, end } = weekRange(anyDayOfWeek);
  return date >= start && date <= end;
}

const WEEKDAY_NAMES = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
const WEEKDAY_SHORT = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const MONTH_NAMES = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
  'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
];

export function weekdayName(weekday: Weekday): string {
  return WEEKDAY_NAMES[weekday - 1];
}

export function weekdayShort(weekday: Weekday): string {
  return WEEKDAY_SHORT[weekday - 1];
}

/** z. B. 'Dienstag, 1. Dezember 2026' */
export function formatLongDate(date: DateStr): string {
  const d = parse(date);
  return `${weekdayName(isoWeekday(date))}, ${d.getUTCDate()}. ${MONTH_NAMES[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** z. B. '1.12.2026' */
export function formatShortDate(date: DateStr): string {
  const d = parse(date);
  return `${d.getUTCDate()}.${d.getUTCMonth() + 1}.${d.getUTCFullYear()}`;
}
