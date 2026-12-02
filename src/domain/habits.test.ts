import { describe, expect, it } from 'vitest';
import {
  amountInPeriod,
  averageQuota,
  describeTarget,
  habitBalance,
  habitQuota,
  habitStreak,
  isDueToday,
  overallWeeklyQuota,
  periodEnd,
  periodStart,
  type H,
  type HL,
} from './habits';
import type { Weekday } from './types';

// Heute: Donnerstag, 14.1.2027 (Woche ab Mo 11.1.). Alle Habits angelegt am 1.1.2027.
const TODAY = '2027-01-14';
const habit = (id: string, over: Partial<H> = {}): H => ({
  id,
  period: 'week',
  targetCount: 2,
  source: 'manual',
  measure: 'count',
  weekdays: [],
  active: true,
  createdAt: '2027-01-01T08:00:00.000Z',
  ...over,
});
const log = (habitId: string, date: string, value: number | null = null): HL => ({ habitId, date, value });

// Englisch: 2× pro Woche (Anzahl)
const EN = habit('en');
// Laufen: 20 km pro Woche (Summe)
const RUN = habit('run', { targetCount: 20, measure: 'sum' });
// Finanzen prüfen: 1× pro Monat
const FIN = habit('fin', { period: 'month', targetCount: 1 });
// Krafttraining: 4× pro Woche aus Workouts
const GYM = habit('gym', { targetCount: 4, source: 'workouts' });

const LOGS: HL[] = [
  log('en', '2027-01-02'), // Woche ab 28.12.
  log('en', '2027-01-05'), log('en', '2027-01-07'), // Woche ab 4.1. → 2/2
  log('en', '2027-01-12'), // Woche ab 11.1. → 1/2
  log('run', '2027-01-05', 8), log('run', '2027-01-07', 10), log('run', '2027-01-09', 5), // 23 km
  log('run', '2027-01-12', 6), log('run', '2027-01-13', 7), // 13 km
];
const W = (date: string, finished = true) => ({ date, finishedAt: finished ? `${date}T18:00:00Z` : null });
const WORKOUTS = [W('2027-01-04'), W('2027-01-05'), W('2027-01-07'), W('2027-01-08'), W('2027-01-11'), W('2027-01-13', false)];

describe('Perioden', () => {
  it('Woche ab Montag, Monat ab dem 1.', () => {
    expect(periodStart(TODAY, 'week')).toBe('2027-01-11');
    expect(periodEnd(TODAY, 'week')).toBe('2027-01-17');
    expect(periodStart(TODAY, 'month')).toBe('2027-01-01');
    expect(periodEnd('2028-02-10', 'month')).toBe('2028-02-29');
  });
});

describe('Handrechnung Habit-Quote (Spec: Einträge ÷ Ziel, max. 100 %)', () => {
  it('Englisch diese Woche 1/2 = 50 %, letzte Woche 2/2 = 100 %', () => {
    expect(amountInPeriod(EN, LOGS, WORKOUTS, TODAY)).toBe(1);
    expect(habitQuota(1, 2)).toBe(0.5);
    expect(habitQuota(amountInPeriod(EN, LOGS, WORKOUTS, '2027-01-04'), 2)).toBe(1);
  });

  it('Laufen (Summe): letzte Woche 8+10+5 = 23 km → 100 % (gedeckelt), diese Woche 6+7 = 13 km → 65 %', () => {
    expect(amountInPeriod(RUN, LOGS, WORKOUTS, '2027-01-04')).toBe(23);
    expect(habitQuota(23, 20)).toBe(1);
    expect(amountInPeriod(RUN, LOGS, WORKOUTS, TODAY)).toBe(13);
    expect(habitQuota(13, 20)).toBe(0.65);
  });

  it('Krafttraining zählt abgeschlossene Workouts automatisch (laufende nicht)', () => {
    expect(amountInPeriod(GYM, [], WORKOUTS, '2027-01-04')).toBe(4);
    expect(amountInPeriod(GYM, [], WORKOUTS, TODAY)).toBe(1);
  });
});

describe('Streak', () => {
  it('Englisch: laufende Woche (1/2) bricht nicht, Woche 4.1. erreicht, Woche 28.12. nicht → 1', () => {
    expect(habitStreak(EN, LOGS, WORKOUTS, TODAY)).toBe(1);
  });

  it('laufende Periode zählt, sobald erreicht', () => {
    expect(habitStreak(EN, [...LOGS, log('en', '2027-01-14')], WORKOUTS, TODAY)).toBe(2);
  });

  it('Monats-Habit: Januar und Februar erreicht, März läuft → 2', () => {
    const logs = [log('fin', '2027-01-20'), log('fin', '2027-02-05'), log('fin', '2027-02-25')];
    expect(habitStreak(FIN, logs, [], '2027-03-10')).toBe(2);
  });

  it('eine verpasste Woche beendet den Streak', () => {
    const logs = [log('en', '2027-01-05'), log('en', '2027-01-06'), log('en', '2027-01-19'), log('en', '2027-01-20')];
    // Woche 18.1. erreicht, Woche 11.1. verpasst → 1
    expect(habitStreak(EN, logs, [], '2027-01-21')).toBe(1);
  });
});

describe('Fällig heute (Donnerstag) – nur was heute eingeplant ist', () => {
  const EN_DO = { ...EN, weekdays: [2, 4] as Weekday[] }; // Di + Do

  it('ohne Wochentage: nie auf "Heute" (nur im Habits-Tab)', () => {
    expect(isDueToday(EN, LOGS, WORKOUTS, TODAY)).toBe(false);
  });

  it('mit Wochentagen: nur an diesen Tagen', () => {
    expect(isDueToday({ ...EN, weekdays: [2, 6] as Weekday[] }, LOGS, WORKOUTS, TODAY)).toBe(false);
    expect(isDueToday(EN_DO, LOGS, WORKOUTS, TODAY)).toBe(true);
  });

  it('verpasst (Dienstag) erscheint am Mittwoch nicht', () => {
    expect(isDueToday(EN_DO, [], WORKOUTS, '2027-01-13')).toBe(false);
  });

  it('heute schon erledigt oder Ziel erreicht → nicht fällig', () => {
    expect(isDueToday(EN_DO, [...LOGS, log('en', TODAY)], WORKOUTS, TODAY)).toBe(false);
    expect(isDueToday({ ...EN, weekdays: [5] as Weekday[] }, LOGS, WORKOUTS, '2027-01-08')).toBe(false); // Woche 4.1. schon 2/2
  });

  it('pausiert oder automatisch (Krafttraining) → nie fällig', () => {
    expect(isDueToday({ ...EN_DO, active: false }, LOGS, WORKOUTS, TODAY)).toBe(false);
    expect(isDueToday({ ...GYM, weekdays: [4] as Weekday[] }, [], WORKOUTS, TODAY)).toBe(false);
  });
});

describe('Handrechnung Bilanz ab Jahresbeginn', () => {
  it('Englisch: Soll bis gestern 1.1.–13.1. = 13 × 2/7 ≈ 3,71, Ist 4 → im Plan; Jahresziel 365 × 2/7 ≈ 104,3', () => {
    const b = habitBalance(EN, LOGS, WORKOUTS, TODAY);
    expect(b.from).toBe('2027-01-01');
    expect(b.actual).toBe(4);
    expect(b.expected).toBeCloseTo((13 * 2) / 7, 10);
    expect(b.status).toBe('onPlan');
    expect(b.yearTarget).toBeCloseTo(104.2857, 3);
  });

  it('Laufen: Soll bis gestern 13 × 20/7 ≈ 37,14 km, Ist 36 km → 1,14 km im Rückstand (Toleranz 1 km)', () => {
    const b = habitBalance(RUN, LOGS, WORKOUTS, TODAY);
    expect(b.actual).toBe(36);
    expect(b.expected).toBeCloseTo((13 * 20) / 7, 10);
    expect(b.diff).toBeCloseTo(36 - (13 * 20) / 7, 10);
    expect(b.status).toBe('behind');
  });

  it('erster Tag eines neuen Habits: Soll 0 → im Plan, auch um 1 Uhr nachts; heute erledigt → voraus', () => {
    const fresh = { ...RUN, createdAt: '2027-01-14T00:10:00.000Z' };
    expect(habitBalance(fresh, [], [], TODAY)).toMatchObject({ expected: 0, status: 'onPlan' });
    expect(habitBalance(fresh, [log('run', TODAY, 5)], [], TODAY).status).toBe('ahead');
  });

  it('Monat: im Februar doppelt gemacht gleicht aus → am 10.3. voraus (3 Ist vs. 1 + 1 + 9/31 ≈ 2,29 Soll)', () => {
    const logs = [log('fin', '2027-01-20'), log('fin', '2027-02-05'), log('fin', '2027-02-25')];
    const b = habitBalance(FIN, logs, [], '2027-03-10');
    expect(b.expected).toBeCloseTo(2 + 9 / 31, 10);
    expect(b.status).toBe('ahead');
    expect(b.yearTarget).toBeCloseTo(12, 10);
  });

  it('Monat am 14.1. ohne Eintrag: Soll 13/31 ≈ 0,42 → noch im Plan', () => {
    expect(habitBalance(FIN, [], [], TODAY).status).toBe('onPlan');
  });

  it('Habit mitten im Jahr angelegt: Bilanz und Jahresziel ab diesem Tag (1.7.–31.12. = 184 Tage × 2/7)', () => {
    const b = habitBalance({ ...EN, createdAt: '2027-07-01T10:00:00.000Z' }, [], [], '2027-07-01');
    expect(b.from).toBe('2027-07-01');
    expect(b.yearTarget).toBeCloseTo((184 * 2) / 7, 10);
  });

  it('neues Jahr beginnt bei 0', () => {
    const b = habitBalance(EN, LOGS, WORKOUTS, '2028-01-01');
    expect(b.from).toBe('2028-01-01');
    expect(b.actual).toBe(0);
  });
});

describe('Gesamtquote (Dashboard)', () => {
  it('Woche 4.1.: Englisch 100 %, Laufen 100 %, Krafttraining 4/4 → 100 %; Woche 11.1.: (50 + 65 + 25) / 3 ≈ 46,7 %', () => {
    const res = overallWeeklyQuota([EN, RUN, GYM, FIN], LOGS, WORKOUTS, ['2026-12-21', '2027-01-04', '2027-01-11']);
    expect(res[0].quota).toBeNull(); // vor dem Anlegen
    expect(res[1].quota).toBe(1);
    expect(res[2].quota).toBeCloseTo(1.4 / 3, 10);
  });

  it('Durchschnittsquote Englisch über drei Wochen: (50 + 100 + 50) / 3', () => {
    expect(averageQuota(EN, LOGS, WORKOUTS, '2026-12-28', TODAY)).toBeCloseTo(2 / 3, 10);
  });
});

describe('describeTarget', () => {
  const f = (n: number) => String(n).replace('.', ',');
  it('Anzahl und Summe', () => {
    expect(describeTarget({ ...EN, unit: 'Minuten' }, f)).toBe('2× pro Woche');
    expect(describeTarget({ ...RUN, unit: 'km' }, f)).toBe('20 km pro Woche');
    expect(describeTarget({ ...FIN, unit: null }, f)).toBe('1× pro Monat');
  });
});

describe('1%-Methode', () => {
  const DI_DO = { ...EN, weekdays: [2, 4] as Weekday[] };

  it('Mini-Version zählt nicht für Quote und Bilanz', () => {
    const logs = [{ ...log('en', '2027-01-12'), mini: true }, log('en', '2027-01-14')];
    expect(amountInPeriod(EN, logs, [], TODAY)).toBe(1);
  });

  it('Stimmen: jeder Eintrag inkl. Mini; Krafttraining zählt Workouts', async () => {
    const { identityVotes } = await import('./habits');
    expect(identityVotes(EN, [...LOGS, { ...log('en', '2027-01-13'), mini: true }], [])).toBe(5);
    expect(identityVotes(EN, LOGS, [], '2027-01-04')).toBe(3);
    expect(identityVotes(GYM, [], WORKOUTS)).toBe(5);
  });

  it('nie zweimal: Dienstag verpasst → am Donnerstag Hinweis; mit Mini-Version am Dienstag kein Hinweis', async () => {
    const { missedLastTime } = await import('./habits');
    expect(missedLastTime(DI_DO, [], [], TODAY)).toBe(true);
    expect(missedLastTime(DI_DO, [{ ...log('en', '2027-01-12'), mini: true }], [], TODAY)).toBe(false);
    expect(missedLastTime(DI_DO, [log('en', '2027-01-12')], [], TODAY)).toBe(false);
  });

  it('nie zweimal: Ziel der Woche schon erreicht → Dienstag gilt nicht als verpasst', async () => {
    const { missedLastTime } = await import('./habits');
    const logs = [log('en', '2027-01-11'), log('en', '2027-01-13')]; // Mo + Mi = 2/2
    expect(missedLastTime(DI_DO, logs, [], TODAY)).toBe(false);
  });

  it('nie zweimal: ohne Wochentage oder vor Beginn kein Hinweis', async () => {
    const { missedLastTime } = await import('./habits');
    expect(missedLastTime(EN, [], [], TODAY)).toBe(false);
    expect(missedLastTime({ ...DI_DO, createdAt: '2027-01-13T08:00:00Z' }, [], [], TODAY)).toBe(false);
  });

  it('Goldlöckchen: 4 Wochen 100 % → erhöhen; 3 Wochen < 50 % → senken; sonst nichts', async () => {
    const { goldilocks } = await import('./habits');
    const h = { ...EN, targetCount: 1, createdAt: '2026-12-01T08:00:00Z' };
    const weekly = ['2026-12-15', '2026-12-22', '2026-12-29', '2027-01-05'].map((d) => log('en', d));
    expect(goldilocks(h, weekly, [], TODAY)).toBe('raise');
    // Wochen 4.1., 28.12., 21.12. je 100 %, Woche 14.12. 0 % → weder erhöhen noch senken
    expect(goldilocks(h, weekly.slice(1), [], TODAY)).toBeNull();
    expect(goldilocks(h, [], [], TODAY)).toBe('lower');
    expect(goldilocks({ ...h, createdAt: '2027-01-01T08:00:00Z' }, [], [], TODAY)).toBe(null); // erst 2 abgeschlossene Wochen
  });
});
