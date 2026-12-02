import { describe, expect, it } from 'vitest';
import {
  allRecords,
  bestSet,
  bodyWeightWeekly,
  estimatedMax,
  exerciseHistory,
  hasBodyWeightThisWeek,
  increaseHintText,
  isNewRecord,
  overallProgress,
  periodWeeks,
  plannedSetsByMuscle,
  shouldIncrease,
  tonnagePerWeek,
  weeklyVolume,
  workoutsPerWeek,
} from './progress';

// ---------------------------------------------------------------------------
// Testdaten "zwei geloggte Wochen" – alle erwarteten Zahlen unten sind von Hand gerechnet.
// ---------------------------------------------------------------------------
const ex = (id: string, muscleGroup: string, assisted = false) => ({ id, muscleGroup, repMin: 6, repMax: 10, assisted });
const BF = ex('bf', 'Brust'); // Butterfly
const SBP = ex('sbp', 'Brust'); // Schrägbank
const RU = ex('ru', 'Rücken'); // Rudern
const KZ = ex('kz', 'Rücken', true); // Klimmzüge unterstützt
const EXERCISES = [BF, SBP, RU, KZ];
const EX_MAP = new Map(EXERCISES.map((e) => [e.id, e]));

// Plan: Mo = BF 2, RU 2, KZ 2 · Do = SBP 2, RU 2  → Soll Brust 4, Rücken 6
const PLAN = [
  { exerciseId: 'bf', sets: 2 }, { exerciseId: 'ru', sets: 2 }, { exerciseId: 'kz', sets: 2 },
  { exerciseId: 'sbp', sets: 2 }, { exerciseId: 'ru', sets: 2 },
];

const W = (id: string, date: string, finished = true) => ({ id, date, startedAt: `${date}T17:00:00Z`, finishedAt: finished ? `${date}T18:00:00Z` : null });
const WORKOUTS = [
  W('w1', '2026-11-30'), // Woche 1, Mo
  W('w2', '2026-12-03'), // Woche 1, Do
  W('w3', '2026-12-07'), // Woche 2, Mo
  W('w4', '2026-12-10', false), // Woche 2, Do – läuft noch
];
const L = (workoutId: string, exerciseId: string, setNumber: number, weightKg: number, reps: number) => ({ workoutId, exerciseId, setNumber, weightKg, reps });
const LOGS = [
  L('w1', 'bf', 1, 40, 8), L('w1', 'bf', 2, 40, 7), L('w1', 'ru', 1, 50, 10), L('w1', 'ru', 2, 50, 10), L('w1', 'kz', 1, 30, 8), L('w1', 'kz', 2, 30, 6),
  L('w2', 'sbp', 1, 60, 6), L('w2', 'sbp', 2, 60, 6), L('w2', 'ru', 1, 52.5, 8), L('w2', 'ru', 2, 52.5, 8),
  L('w3', 'bf', 1, 42.5, 9), L('w3', 'bf', 2, 42.5, 8), L('w3', 'ru', 1, 52.5, 10), L('w3', 'ru', 2, 52.5, 10), L('w3', 'kz', 1, 25, 8), L('w3', 'kz', 2, 25, 7),
  L('w4', 'sbp', 1, 62.5, 6),
];
const WEEK1 = '2026-11-30';
const WEEK2 = '2026-12-07';

describe('Handrechnung: zwei geloggte Wochen (Abnahme Phase 2)', () => {
  it('Einheiten pro Woche: W1 = 2, W2 = 1 (laufende Einheit zählt nicht)', () => {
    expect(workoutsPerWeek(WORKOUTS, [WEEK1, WEEK2])).toEqual([{ week: WEEK1, count: 2 }, { week: WEEK2, count: 1 }]);
  });

  it('Soll pro Muskelgruppe: Brust 2+2 = 4, Rücken 2+2+2 = 6', () => {
    expect(Object.fromEntries(plannedSetsByMuscle(PLAN, EX_MAP))).toEqual({ Brust: 4, Rücken: 6 });
  });

  it('Wochenvolumen W1: Brust 4/4, Rücken 6/6', () => {
    const planned = plannedSetsByMuscle(PLAN, EX_MAP);
    expect(weeklyVolume(WEEK1, LOGS, WORKOUTS, EX_MAP, planned)).toEqual([
      { muscleGroup: 'Rücken', done: 6, planned: 6 },
      { muscleGroup: 'Brust', done: 4, planned: 4 },
    ]);
  });

  it('Wochenvolumen W2: Brust 2+1 = 3/4, Rücken 2+2 = 4/6 (Sätze der laufenden Einheit zählen)', () => {
    const planned = plannedSetsByMuscle(PLAN, EX_MAP);
    expect(weeklyVolume(WEEK2, LOGS, WORKOUTS, EX_MAP, planned)).toEqual([
      { muscleGroup: 'Rücken', done: 4, planned: 6 },
      { muscleGroup: 'Brust', done: 3, planned: 4 },
    ]);
  });

  it('Trainingsvolumen: W1 = 320+280+500+500+720+840 = 3160 kg, W2 = 382,5+340+525+525+375 = 2147,5 kg (ohne Klimmzüge unterstützt)', () => {
    expect(tonnagePerWeek(LOGS, WORKOUTS, EX_MAP, [WEEK1, WEEK2])).toEqual([{ week: WEEK1, kg: 3160 }, { week: WEEK2, kg: 2147.5 }]);
  });

  it('Verlauf Butterfly: 40×8 → 50,67 (Basiswert), 42,5×9 → 55,25 (Bestleistung)', () => {
    const h = exerciseHistory(BF, LOGS, WORKOUTS);
    expect(h.map((p) => [p.workoutId, Math.round(p.value * 100) / 100, p.isRecord])).toEqual([
      ['w1', 50.67, false],
      ['w3', 55.25, true],
    ]);
  });

  it('Verlauf Rudern: 66,67 → 66,5 (keine Bestleistung) → 70 (Bestleistung)', () => {
    const h = exerciseHistory(RU, LOGS, WORKOUTS);
    expect(h.map((p) => [Math.round(p.value * 100) / 100, p.isRecord])).toEqual([[66.67, false], [66.5, false], [70, true]]);
  });

  it('Verlauf Klimmzüge unterstützt: 30 kg → 25 kg (weniger Unterstützung = Bestleistung)', () => {
    const h = exerciseHistory(KZ, LOGS, WORKOUTS);
    expect(h.map((p) => [p.value, p.best.reps, p.isRecord])).toEqual([[30, 8, false], [25, 8, true]]);
  });

  it('Bestleistungen gesamt: 4, neueste zuerst (Schrägbank in der laufenden Einheit)', () => {
    const r = allRecords(EXERCISES, LOGS, WORKOUTS);
    expect(r).toHaveLength(4);
    expect(r[0]).toMatchObject({ exerciseId: 'sbp', workoutId: 'w4', value: 75 });
    expect(r.map((x) => x.exerciseId).sort()).toEqual(['bf', 'kz', 'ru', 'sbp']);
  });

  it('Gesamtentwicklung: Klimmzüge +16,7 %, Butterfly +9,0 %, Rudern +5,0 %, Schrägbank +4,2 %, Schnitt +8,7 %', () => {
    const res = overallProgress(EXERCISES, LOGS, WORKOUTS, WEEK1);
    expect(res.rows.map((r) => [r.exerciseId, r.changePct])).toEqual([['kz', 16.7], ['bf', 9], ['ru', 5], ['sbp', 4.2]]);
    // (16,667 + 9,046 + 5,0 + 4,167) / 4 = 8,72
    expect(res.averagePct).toBe(8.7);
  });

  it('Gesamtentwicklung nur ab Woche 2: zu wenig Einheiten pro Übung → kein Schnitt', () => {
    expect(overallProgress(EXERCISES, LOGS, WORKOUTS, WEEK2)).toEqual({ averagePct: null, rows: [] });
  });

  it('Steigerungshinweis nach Woche 2: nur Rudern (alle 2 Sätze mit 10 = repMax)', () => {
    const last = (id: string) => LOGS.filter((l) => l.workoutId === 'w3' && l.exerciseId === id);
    expect(shouldIncrease(last('ru'), 2, RU)).toBe(true);
    expect(shouldIncrease(last('bf'), 2, BF)).toBe(false);
    expect(shouldIncrease(last('kz'), 2, KZ)).toBe(false);
  });
});

describe('Bestleistung im Moment (isNewRecord)', () => {
  const previous = LOGS.filter((l) => l.exerciseId === 'sbp' && l.workoutId === 'w2');

  it('besser als alle früheren Einheiten → Bestleistung', () => {
    expect(isNewRecord({ weightKg: 62.5, reps: 6 }, SBP, previous, [])).toBe(true);
  });

  it('gleicher Wert ein zweites Mal in derselben Einheit → keine zweite Bestleistung', () => {
    expect(isNewRecord({ weightKg: 62.5, reps: 6 }, SBP, previous, [{ weightKg: 62.5, reps: 6 }])).toBe(false);
  });

  it('erstes Mal = Basiswert, keine Bestleistung', () => {
    expect(isNewRecord({ weightKg: 100, reps: 10 }, SBP, [], [])).toBe(false);
  });

  it('unterstützt: unter repMin Wiederholungen zählt nicht', () => {
    const prev = [L('w1', 'kz', 1, 30, 8)];
    expect(isNewRecord({ weightKg: 20, reps: 5 }, KZ, prev, [])).toBe(false);
    expect(isNewRecord({ weightKg: 20, reps: 6 }, KZ, prev, [])).toBe(true);
  });
});

describe('Einzelregeln', () => {
  it('Spec-Formel geschätztes Maximum', () => {
    expect(estimatedMax(100, 30)).toBe(200);
    expect(estimatedMax(60, 6)).toBe(72);
  });

  it('bestSet: unterstützt bei gleicher Unterstützung mehr Wiederholungen', () => {
    expect(bestSet([{ weightKg: 30, reps: 6 }, { weightKg: 30, reps: 9 }], KZ)).toEqual({ weightKg: 30, reps: 9 });
  });

  it('Steigerungshinweis: übersprungener geplanter Satz → kein Hinweis', () => {
    expect(shouldIncrease([{ setNumber: 1, reps: 12 }], 2, { repMax: 10 })).toBe(false);
    expect(shouldIncrease([{ setNumber: 1, reps: 10 }, { setNumber: 2, reps: 11 }, { setNumber: 3, reps: 5 }], 2, { repMax: 10 })).toBe(true);
  });

  it('Hinweistext', () => {
    expect(increaseHintText(BF)).toBe('Gewicht erhöhen');
    expect(increaseHintText(KZ)).toBe('Unterstützung reduzieren');
  });
});

describe('Zeiträume', () => {
  it('4 Wochen bis einschliesslich der aktuellen Woche', () => {
    expect(periodWeeks('4w', '2026-12-10', null)).toEqual(['2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07']);
  });

  it('6 Monate = 26 Wochen, 1 Jahr = 52 Wochen', () => {
    expect(periodWeeks('6m', '2026-12-10', null)).toHaveLength(26);
    expect(periodWeeks('1y', '2026-12-10', null)).toHaveLength(52);
  });

  it('Gesamt ab der Woche des ersten Eintrags', () => {
    expect(periodWeeks('all', '2026-12-10', '2026-12-01')).toEqual(['2026-11-30', '2026-12-07']);
    expect(periodWeeks('all', '2026-12-10', null)).toEqual(['2026-12-07']);
  });
});

describe('Körpergewicht', () => {
  const entries = [
    { date: '2026-11-30', weightKg: 80 },
    { date: '2026-12-02', weightKg: 79.6 },
    { date: '2026-12-08', weightKg: 79 },
  ];

  it('Wochenschnitt: W1 (80 + 79,6) / 2 = 79,8, W2 = 79', () => {
    expect(bodyWeightWeekly(entries, [WEEK1, WEEK2])).toEqual([
      { week: WEEK1, kg: 79.8, count: 2 },
      { week: WEEK2, kg: 79, count: 1 },
    ]);
  });

  it('Eintrag diese Woche vorhanden?', () => {
    expect(hasBodyWeightThisWeek(entries, '2026-12-10')).toBe(true);
    expect(hasBodyWeightThisWeek(entries, '2026-12-14')).toBe(false);
  });
});
