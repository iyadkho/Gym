// Habit-Logik (Phase 3): Perioden, Quote, Streak, "fällig heute", Bilanz ab Jahresbeginn, Gesamtquote.
// Reine Funktionen ohne React und ohne Datenbank.

import { addDays, isoWeekday, toZurichDate, weekStart } from './dates';
import type { DateStr, Habit, HabitLog, Workout } from './types';

export type H = Pick<Habit, 'id' | 'period' | 'targetCount' | 'source' | 'measure' | 'weekdays' | 'active' | 'createdAt'>;
export type HL = Pick<HabitLog, 'habitId' | 'date' | 'value'> & { mini?: boolean };
export type WO = Pick<Workout, 'date' | 'finishedAt'>;

// ---------------------------------------------------------------------------
// Perioden
// ---------------------------------------------------------------------------

export function monthStart(date: DateStr): DateStr {
  return `${date.slice(0, 7)}-01`;
}

export function daysInMonth(date: DateStr): number {
  const [y, m] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function periodStart(date: DateStr, period: H['period']): DateStr {
  return period === 'week' ? weekStart(date) : monthStart(date);
}

export function periodEnd(date: DateStr, period: H['period']): DateStr {
  const start = periodStart(date, period);
  return period === 'week' ? addDays(start, 6) : addDays(start, daysInMonth(start) - 1);
}

export function previousPeriodStart(start: DateStr, period: H['period']): DateStr {
  return periodStart(addDays(start, -1), period);
}

/** Länge der Periode in Tagen, in der `date` liegt (7 bzw. 28–31). */
export function periodLength(date: DateStr, period: H['period']): number {
  return period === 'week' ? 7 : daysInMonth(date);
}

// ---------------------------------------------------------------------------
// Menge, Quote, Streak
// ---------------------------------------------------------------------------

/** Erster Tag, ab dem der Habit zählt: Anlegedatum oder ein früher nachgetragener Eintrag. */
export function habitStartDate(habit: H, logs: HL[]): DateStr {
  const created = toZurichDate(new Date(habit.createdAt));
  const firstLog = logs.filter((l) => l.habitId === habit.id).reduce<DateStr | null>((m, l) => (!m || l.date < m ? l.date : m), null);
  return firstLog && firstLog < created ? firstLog : created;
}

/**
 * Menge im Zeitraum [from, to] (inklusive):
 * Krafttraining (source 'workouts') = abgeschlossene Einheiten; sonst Anzahl Einträge bzw. Summe der Werte.
 */
export function amountBetween(habit: H, logs: HL[], workouts: WO[], from: DateStr, to: DateStr): number {
  if (habit.source === 'workouts') return workouts.filter((w) => w.finishedAt && w.date >= from && w.date <= to).length;
  // Mini-Versionen zählen nicht für Quote und Bilanz (ehrliche Zahlen), nur als Stimme und gegen 'zweimal aussetzen'.
  const inRange = logs.filter((l) => l.habitId === habit.id && !l.mini && l.date >= from && l.date <= to);
  return habit.measure === 'sum' ? inRange.reduce((s, l) => s + (l.value ?? 0), 0) : inRange.length;
}

export function amountInPeriod(habit: H, logs: HL[], workouts: WO[], anyDate: DateStr): number {
  return amountBetween(habit, logs, workouts, periodStart(anyDate, habit.period), periodEnd(anyDate, habit.period));
}

/** Spec: Einträge in der Periode geteilt durch targetCount, maximal 100 % (als Anteil 0..1). */
export function habitQuota(amount: number, target: number): number {
  if (target <= 0) return 0;
  return Math.min(1, amount / target);
}

/**
 * Spec: Streak = aufeinanderfolgende Perioden mit erreichtem Ziel.
 * Die laufende Periode zählt, sobald ihr Ziel erreicht ist; solange sie läuft, bricht sie den Streak nicht.
 */
export function habitStreak(habit: H, logs: HL[], workouts: WO[], today: DateStr): number {
  const first = periodStart(habitStartDate(habit, logs), habit.period);
  const reached = (start: DateStr) => amountInPeriod(habit, logs, workouts, start) >= habit.targetCount;
  let current = periodStart(today, habit.period);
  let streak = 0;
  if (reached(current)) streak++;
  current = previousPeriodStart(current, habit.period);
  while (current >= first && reached(current)) {
    streak++;
    current = previousPeriodStart(current, habit.period);
  }
  return streak;
}

// ---------------------------------------------------------------------------
// Fällig heute
// ---------------------------------------------------------------------------

export function loggedOn(habit: Pick<H, 'id'>, logs: HL[], date: DateStr): boolean {
  return logs.some((l) => l.habitId === habit.id && l.date === date);
}

/** Ist der Habit für diesen Tag eingeplant? Ohne Wochentage: nie (er steht dann nur im Habits-Tab). */
export function isScheduledOn(habit: Pick<H, 'weekdays'>, date: DateStr): boolean {
  return habit.weekdays.includes(isoWeekday(date));
}

/**
 * Fällig heute: aktiv, manuell, heute eingeplant (Wochentag gewählt), heute noch nicht erledigt
 * und Ziel der Periode noch offen. Verpasste Tage erscheinen nicht.
 */
export function isDueToday(habit: H, logs: HL[], workouts: WO[], today: DateStr): boolean {
  if (!habit.active || habit.source !== 'manual') return false;
  if (!isScheduledOn(habit, today)) return false;
  if (loggedOn(habit, logs, today)) return false;
  if (amountInPeriod(habit, logs, workouts, today) >= habit.targetCount) return false;
  return true;
}

// ---------------------------------------------------------------------------
// Bilanz ab Jahresbeginn
// ---------------------------------------------------------------------------

export type BalanceStatus = 'ahead' | 'onPlan' | 'behind';

export interface Balance {
  from: DateStr;
  /** Bisher erreicht (seit `from`). */
  actual: number;
  /** Anteilig fällig bis einschliesslich gestern. */
  expected: number;
  /** actual − expected: positiv = voraus. */
  diff: number;
  /** Jahresziel (ab `from` bis 31.12.). */
  yearTarget: number;
  status: BalanceStatus;
}

/** Anteiliges Soll von `from` bis `to` (inklusive): pro Tag Ziel ÷ Länge der jeweiligen Periode. */
export function expectedBetween(habit: Pick<H, 'period' | 'targetCount'>, from: DateStr, to: DateStr): number {
  let sum = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) sum += habit.targetCount / periodLength(d, habit.period);
  return sum;
}

/**
 * Bilanz dieses Jahres: Gute und schwache Perioden gleichen sich aus.
 * Start = 1.1. bzw. später der Beginn des Habits. Soll bis gestern, Ist inklusive heute. "Im Plan" innerhalb einer Toleranz
 * (Anzahl: ±0,5 Einträge; Summe: ±5 % des Periodenziels).
 */
export function habitBalance(habit: H, logs: HL[], workouts: WO[], today: DateStr): Balance {
  const year = today.slice(0, 4);
  const yearStart = `${year}-01-01`;
  const start = habitStartDate(habit, logs);
  const from = start > yearStart ? start : yearStart;
  const actual = amountBetween(habit, logs, workouts, from, today);
  // Soll nur bis gestern: Der heutige Tag ist noch nicht vorbei (sonst stündest du um 1 Uhr nachts schon im Rückstand).
  // Was du heute schon erledigt hast, zählt im Ist sofort mit.
  const yesterday = addDays(today, -1);
  const expected = from <= yesterday ? expectedBetween(habit, from, yesterday) : 0;
  const yearTarget = expectedBetween(habit, from, `${year}-12-31`);
  const diff = actual - expected;
  const tolerance = habit.measure === 'sum' ? habit.targetCount * 0.05 : 0.5;
  const status: BalanceStatus = diff >= tolerance ? 'ahead' : diff <= -tolerance ? 'behind' : 'onPlan';
  return { from, actual, expected, diff, yearTarget, status };
}

// ---------------------------------------------------------------------------
// Gesamtquote (Dashboard)
// ---------------------------------------------------------------------------

/** Quote eines Habits in der Woche ab `week`, oder null, wenn es ihn da noch nicht gab. */
export function weekQuota(habit: H, logs: HL[], workouts: WO[], week: DateStr): number | null {
  if (habitStartDate(habit, logs) > addDays(week, 6)) return null;
  return habitQuota(amountBetween(habit, logs, workouts, week, addDays(week, 6)), habit.targetCount);
}

/** Gesamtquote pro Woche: Durchschnitt über alle aktiven Wochen-Habits, die es in der Woche schon gab. */
export function overallWeeklyQuota(habits: H[], logs: HL[], workouts: WO[], weeks: DateStr[]): { week: DateStr; quota: number | null }[] {
  const weekly = habits.filter((h) => h.active && h.period === 'week');
  return weeks.map((week) => {
    const qs = weekly.map((h) => weekQuota(h, logs, workouts, week)).filter((q): q is number => q !== null);
    return { week, quota: qs.length ? qs.reduce((s, q) => s + q, 0) / qs.length : null };
  });
}

/** Durchschnittliche Quote eines Habits über die Perioden, die den Zeitraum [from, to] berühren. */
export function averageQuota(habit: H, logs: HL[], workouts: WO[], from: DateStr, to: DateStr): number | null {
  const first = habitStartDate(habit, logs);
  const qs: number[] = [];
  for (let p = periodStart(to, habit.period); p >= periodStart(from, habit.period); p = previousPeriodStart(p, habit.period)) {
    if (periodEnd(p, habit.period) < first) break;
    qs.push(habitQuota(amountInPeriod(habit, logs, workouts, p), habit.targetCount));
  }
  return qs.length ? qs.reduce((s, q) => s + q, 0) / qs.length : null;
}

// ---------------------------------------------------------------------------
// Texte
// ---------------------------------------------------------------------------

/** z. B. '3× pro Woche', '20 km pro Woche', "1'500 CHF pro Monat". */
export function describeTarget(habit: Pick<H, 'period' | 'targetCount' | 'measure'> & { unit: string | null }, fmt: (n: number) => string): string {
  const per = habit.period === 'week' ? 'pro Woche' : 'pro Monat';
  if (habit.measure === 'sum') return `${fmt(habit.targetCount)}${habit.unit ? ` ${habit.unit}` : ''} ${per}`;
  return `${fmt(habit.targetCount)}× ${per}`;
}

// ---------------------------------------------------------------------------
// 1%-Methode: Stimmen, nie zweimal aussetzen, Goldlöckchen
// ---------------------------------------------------------------------------

/**
 * Identität (Kap. 2): Jeder Eintrag – auch die Mini-Version – ist eine Stimme dafür, wer du sein willst.
 * Krafttraining: jede abgeschlossene Einheit. Optional nur ab `from` (z. B. dieses Jahr).
 */
export function identityVotes(habit: H, logs: HL[], workouts: WO[], from: DateStr = '0000-01-01'): number {
  if (habit.source === 'workouts') return workouts.filter((w) => w.finishedAt && w.date >= from).length;
  return logs.filter((l) => l.habitId === habit.id && l.date >= from).length;
}

/**
 * Nie zweimal hintereinander aussetzen (Kap. 16): Wurde die letzte eingeplante Gelegenheit vor heute verpasst?
 * Verpasst = an dem Tag kein Eintrag (auch keine Mini-Version) und das Ziel jener Periode ist nicht erreicht.
 * Nur für Habits mit Wochentagen; Tage vor dem Beginn des Habits zählen nicht.
 */
export function missedLastTime(habit: H, logs: HL[], workouts: WO[], today: DateStr): boolean {
  if (habit.source !== 'manual' || habit.weekdays.length === 0) return false;
  const start = habitStartDate(habit, logs);
  for (let d = addDays(today, -1), i = 0; i < 31 && d >= start; d = addDays(d, -1), i++) {
    if (!habit.weekdays.includes(isoWeekday(d))) continue;
    if (loggedOn(habit, logs, d)) return false;
    return amountInPeriod(habit, logs, workouts, d) < habit.targetCount;
  }
  return false;
}

export type GoldilocksHint = 'raise' | 'lower' | null;

/**
 * Goldlöckchen-Regel (Kap. 19): Motivation ist am grössten am Rand der eigenen Fähigkeiten.
 * - 4 abgeschlossene Perioden in Folge mit 100 % → Ziel leicht erhöhen?
 * - 3 abgeschlossene Perioden in Folge unter 50 % → Mini-Version oder Ziel senken?
 * Nur ein Vorschlag; die laufende Periode zählt nicht.
 */
export function goldilocks(habit: H, logs: HL[], workouts: WO[], today: DateStr): GoldilocksHint {
  if (!habit.active) return null;
  const first = periodStart(habitStartDate(habit, logs), habit.period);
  const quotas: number[] = [];
  let p = previousPeriodStart(periodStart(today, habit.period), habit.period);
  while (p >= first && quotas.length < 4) {
    quotas.push(habitQuota(amountInPeriod(habit, logs, workouts, p), habit.targetCount));
    p = previousPeriodStart(p, habit.period);
  }
  if (quotas.length >= 4 && quotas.every((q) => q >= 1)) return 'raise';
  if (quotas.length >= 3 && quotas.slice(0, 3).every((q) => q < 0.5)) return 'lower';
  return null;
}
