import { describe, expect, it } from 'vitest';
import { addDays, formatLongDate, isInWeek, isoWeekday, toZurichDate, weekRange, weekStart } from './dates';

describe('toZurichDate', () => {
  it('nimmt das Datum in Europe/Zurich, nicht in UTC', () => {
    // 23:30 UTC am 1.12. ist in Zürich (UTC+1) schon der 2.12.
    expect(toZurichDate(new Date('2026-12-01T23:30:00Z'))).toBe('2026-12-02');
    // Sommerzeit (UTC+2): 22:30 UTC am 30.6. ist in Zürich 00:30 am 1.7.
    expect(toZurichDate(new Date('2027-06-30T22:30:00Z'))).toBe('2027-07-01');
    expect(toZurichDate(new Date('2027-06-30T21:30:00Z'))).toBe('2027-06-30');
  });
});

describe('Woche beginnt am Montag', () => {
  it('isoWeekday', () => {
    expect(isoWeekday('2026-11-30')).toBe(1); // Montag
    expect(isoWeekday('2026-12-01')).toBe(2); // Dienstag
    expect(isoWeekday('2026-12-06')).toBe(7); // Sonntag
  });

  it('weekStart liefert den Montag, auch am Sonntag', () => {
    expect(weekStart('2026-12-01')).toBe('2026-11-30');
    expect(weekStart('2026-12-06')).toBe('2026-11-30');
    expect(weekStart('2026-12-07')).toBe('2026-12-07');
  });

  it('weekRange über einen Jahreswechsel', () => {
    expect(weekRange('2027-01-01')).toEqual({ start: '2026-12-28', end: '2027-01-03' });
  });

  it('isInWeek', () => {
    expect(isInWeek('2026-11-30', '2026-12-06')).toBe(true);
    expect(isInWeek('2026-12-07', '2026-12-06')).toBe(false);
    expect(isInWeek('2026-11-29', '2026-12-01')).toBe(false);
  });

  it('addDays über Monatsgrenzen', () => {
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDays('2026-12-01', -1)).toBe('2026-11-30');
  });
});

describe('formatLongDate', () => {
  it('deutsch mit Wochentag', () => {
    expect(formatLongDate('2026-12-01')).toBe('Dienstag, 1. Dezember 2026');
  });
});
