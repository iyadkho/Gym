// Logik für Dashboard und Training (Phase 2): Bestleistungen, Steigerungshinweis,
// Wochenvolumen, Einheiten pro Woche, Zeiträume, Gesamtentwicklung, Trainingsvolumen, Körpergewicht.
// Reine Funktionen ohne React und ohne Datenbank.

import { addDays, weekStart } from './dates';
import type { BodyWeight, DateStr, Exercise, ID, PlanItem, SetLog, Workout } from './types';

type Ex = Pick<Exercise, 'id' | 'repMin' | 'repMax' | 'assisted' | 'muscleGroup'>;
type Log = Pick<SetLog, 'workoutId' | 'exerciseId' | 'setNumber' | 'weightKg' | 'reps'>;

// ---------------------------------------------------------------------------
// Bestleistung
// ---------------------------------------------------------------------------

/** Spec: Geschätztes Maximum = Gewicht × (1 + Wiederholungen / 30). */
export function estimatedMax(weightKg: number, reps: number): number {
  return weightKg * (1 + reps / 30);
}

/** Zählt der Satz für Bestleistungen? Unterstützt: nur mit mindestens repMin Wdh. */
function qualifies(log: Pick<Log, 'reps' | 'weightKg'>, ex: Ex): boolean {
  if (log.reps <= 0) return false;
  return ex.assisted ? log.reps >= ex.repMin : true;
}

/**
 * Vergleich zweier Sätze: > 0 wenn a besser ist.
 * Normal: höheres geschätztes Maximum. Unterstützt: weniger Unterstützung, bei Gleichstand mehr Wiederholungen.
 */
export function compareSets(a: Pick<Log, 'reps' | 'weightKg'>, b: Pick<Log, 'reps' | 'weightKg'>, ex: Ex): number {
  if (ex.assisted) {
    if (a.weightKg !== b.weightKg) return b.weightKg - a.weightKg;
    return a.reps - b.reps;
  }
  return estimatedMax(a.weightKg, a.reps) - estimatedMax(b.weightKg, b.reps);
}

/** Bester zählender Satz einer Liste, oder null. */
export function bestSet<T extends Pick<Log, 'reps' | 'weightKg'>>(logs: T[], ex: Ex): T | null {
  let best: T | null = null;
  for (const l of logs) {
    if (!qualifies(l, ex)) continue;
    if (!best || compareSets(l, best, ex) > 0) best = l;
  }
  return best;
}

/** Kennzahl eines Satzes für Diagramme: geschätztes Maximum bzw. Unterstützung in kg. */
export function setValue(log: Pick<Log, 'reps' | 'weightKg'>, ex: Ex): number {
  return ex.assisted ? log.weightKg : estimatedMax(log.weightKg, log.reps);
}

export interface SessionPoint {
  workoutId: ID;
  date: DateStr;
  startedAt: string;
  best: Log;
  value: number;
  /** Neue Bestleistung gegenüber allen früheren Einheiten (die erste Einheit ist nur Basiswert). */
  isRecord: boolean;
}

/** Verlauf einer Übung: pro Einheit der beste Satz, chronologisch, mit Bestleistungs-Markierung. */
export function exerciseHistory(ex: Ex, logs: Log[], workouts: Pick<Workout, 'id' | 'date' | 'startedAt'>[]): SessionPoint[] {
  const byWorkout = new Map<ID, Log[]>();
  for (const l of logs) {
    if (l.exerciseId !== ex.id) continue;
    const list = byWorkout.get(l.workoutId) ?? [];
    list.push(l);
    byWorkout.set(l.workoutId, list);
  }
  const sessions = workouts
    .filter((w) => byWorkout.has(w.id))
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const points: SessionPoint[] = [];
  let record: Log | null = null;
  for (const w of sessions) {
    const best = bestSet(byWorkout.get(w.id)!, ex);
    if (!best) continue;
    const isRecord = record !== null && compareSets(best, record, ex) > 0;
    if (record === null || isRecord) record = best;
    points.push({ workoutId: w.id, date: w.date, startedAt: w.startedAt, best, value: setValue(best, ex), isRecord });
  }
  return points;
}

/** Alle Bestleistungen über alle Übungen, neueste zuerst. */
export function allRecords(
  exercises: Ex[],
  logs: Log[],
  workouts: Pick<Workout, 'id' | 'date' | 'startedAt'>[],
): (SessionPoint & { exerciseId: ID })[] {
  return exercises
    .flatMap((ex) => exerciseHistory(ex, logs, workouts).filter((p) => p.isRecord).map((p) => ({ ...p, exerciseId: ex.id })))
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

/**
 * Ist ein gerade gespeicherter Satz eine neue Bestleistung?
 * Ja, wenn es frühere Einheiten mit dieser Übung gibt (Basiswert) und der Satz besser ist als
 * alles davor UND als die anderen Sätze der laufenden Einheit.
 */
export function isNewRecord(log: Pick<Log, 'reps' | 'weightKg'>, ex: Ex, previousLogs: Log[], otherLogsThisWorkout: Pick<Log, 'reps' | 'weightKg'>[]): boolean {
  if (!qualifies(log, ex)) return false;
  const previousBest = bestSet(previousLogs, ex);
  if (!previousBest) return false;
  if (compareSets(log, previousBest, ex) <= 0) return false;
  const workoutBest = bestSet(otherLogsThisWorkout, ex);
  return !workoutBest || compareSets(log, workoutBest, ex) > 0;
}

// ---------------------------------------------------------------------------
// Steigerungshinweis
// ---------------------------------------------------------------------------

/**
 * Spec: Wurde in der letzten Einheit in allen Sätzen repMax erreicht, zeigt die App "Gewicht erhöhen".
 * Abgestimmt: Alle GEPLANTEN Sätze (1..plannedSets) müssen geloggt sein und jeder mindestens repMax haben.
 */
export function shouldIncrease(lastSessionLogs: Pick<Log, 'setNumber' | 'reps'>[], plannedSets: number, ex: Pick<Ex, 'repMax'>): boolean {
  if (plannedSets <= 0) return false;
  for (let n = 1; n <= plannedSets; n++) {
    const l = lastSessionLogs.find((x) => x.setNumber === n);
    if (!l || l.reps < ex.repMax) return false;
  }
  return true;
}

export function increaseHintText(ex: Pick<Ex, 'assisted'>): string {
  return ex.assisted ? 'Unterstützung reduzieren' : 'Gewicht erhöhen';
}

// ---------------------------------------------------------------------------
// Zeiträume
// ---------------------------------------------------------------------------

export type PeriodKey = '4w' | '8w' | '12w' | '6m' | '1y' | 'all';

export const PERIODS: { key: PeriodKey; label: string; weeks: number | null }[] = [
  { key: '4w', label: '4 W', weeks: 4 },
  { key: '8w', label: '8 W', weeks: 8 },
  { key: '12w', label: '12 W', weeks: 12 },
  { key: '6m', label: '6 M', weeks: 26 },
  { key: '1y', label: '1 J', weeks: 52 },
  { key: 'all', label: 'Gesamt', weeks: null },
];

/**
 * Wochenanfänge (Montage) des Zeitraums bis einschliesslich der aktuellen Woche.
 * 'all': ab der Woche des ersten Datensatzes (firstDate), mindestens die aktuelle Woche.
 */
export function periodWeeks(key: PeriodKey, today: DateStr, firstDate: DateStr | null): DateStr[] {
  const current = weekStart(today);
  const def = PERIODS.find((p) => p.key === key) ?? PERIODS[2];
  let start: DateStr;
  if (def.weeks === null) start = firstDate && firstDate < current ? weekStart(firstDate) : current;
  else start = addDays(current, -7 * (def.weeks - 1));
  const weeks: DateStr[] = [];
  for (let w = start; w <= current; w = addDays(w, 7)) weeks.push(w);
  return weeks;
}

// ---------------------------------------------------------------------------
// Einheiten pro Woche, Wochenvolumen, Trainingsvolumen
// ---------------------------------------------------------------------------

/** Abgeschlossene Einheiten pro Kalenderwoche. */
export function workoutsPerWeek(workouts: Pick<Workout, 'date' | 'finishedAt'>[], weeks: DateStr[]): { week: DateStr; count: number }[] {
  return weeks.map((week) => ({
    week,
    count: workouts.filter((w) => w.finishedAt && weekStart(w.date) === week).length,
  }));
}

/** Geplante Sätze pro Muskelgruppe und Woche aus dem aktuellen Plan. */
export function plannedSetsByMuscle(items: Pick<PlanItem, 'exerciseId' | 'sets'>[], exercises: Map<ID, Ex>): Map<string, number> {
  const map = new Map<string, number>();
  for (const it of items) {
    const mg = exercises.get(it.exerciseId)?.muscleGroup;
    if (mg) map.set(mg, (map.get(mg) ?? 0) + it.sets);
  }
  return map;
}

export interface VolumeRow {
  muscleGroup: string;
  done: number;
  planned: number;
}

/**
 * Spec: Wochenvolumen = Anzahl geloggter Sätze pro Muskelgruppe und Kalenderwoche, verglichen mit den geplanten Sätzen.
 * Sortiert nach Soll (absteigend), dann Name.
 */
export function weeklyVolume(
  week: DateStr,
  logs: Log[],
  workouts: Pick<Workout, 'id' | 'date'>[],
  exercises: Map<ID, Ex>,
  planned: Map<string, number>,
): VolumeRow[] {
  const inWeek = new Set(workouts.filter((w) => weekStart(w.date) === week).map((w) => w.id));
  const done = new Map<string, number>();
  for (const l of logs) {
    if (!inWeek.has(l.workoutId)) continue;
    const mg = exercises.get(l.exerciseId)?.muscleGroup;
    if (mg) done.set(mg, (done.get(mg) ?? 0) + 1);
  }
  const groups = new Set([...planned.keys(), ...done.keys()]);
  return [...groups]
    .map((muscleGroup) => ({ muscleGroup, done: done.get(muscleGroup) ?? 0, planned: planned.get(muscleGroup) ?? 0 }))
    .sort((a, b) => b.planned - a.planned || a.muscleGroup.localeCompare(b.muscleGroup, 'de'));
}

/** Trainingsvolumen (Gewicht × Wdh.) pro Woche; unterstützte Übungen zählen nicht. */
export function tonnagePerWeek(
  logs: Log[],
  workouts: Pick<Workout, 'id' | 'date'>[],
  exercises: Map<ID, Ex>,
  weeks: DateStr[],
): { week: DateStr; kg: number }[] {
  const weekOf = new Map(workouts.map((w) => [w.id, weekStart(w.date)]));
  const sums = new Map<DateStr, number>(weeks.map((w) => [w, 0]));
  for (const l of logs) {
    const ex = exercises.get(l.exerciseId);
    const wk = weekOf.get(l.workoutId);
    if (!ex || ex.assisted || !wk || !sums.has(wk)) continue;
    sums.set(wk, sums.get(wk)! + l.weightKg * l.reps);
  }
  return weeks.map((week) => ({ week, kg: Math.round(sums.get(week)! * 10) / 10 }));
}

// ---------------------------------------------------------------------------
// Gesamtentwicklung
// ---------------------------------------------------------------------------

export interface ExerciseChange {
  exerciseId: ID;
  first: number;
  last: number;
  /** Veränderung in %; positiv = besser (bei unterstützten Übungen: weniger Unterstützung). */
  changePct: number;
  sessions: number;
}

/**
 * Gesamtentwicklung im Zeitraum: pro Übung mit mindestens 2 Einheiten im Zeitraum
 * die Veränderung vom ersten zum letzten Wert; dazu der Durchschnitt über alle Übungen.
 */
export function overallProgress(
  exercises: Ex[],
  logs: Log[],
  workouts: Pick<Workout, 'id' | 'date' | 'startedAt'>[],
  fromDate: DateStr,
): { averagePct: number | null; rows: ExerciseChange[] } {
  const raw: (ExerciseChange & { exact: number })[] = [];
  for (const ex of exercises) {
    const pts = exerciseHistory(ex, logs, workouts).filter((p) => p.date >= fromDate);
    if (pts.length < 2) continue;
    const first = pts[0].value;
    const last = pts[pts.length - 1].value;
    if (first <= 0) continue;
    const exact = ex.assisted ? ((first - last) / first) * 100 : ((last - first) / first) * 100;
    raw.push({ exerciseId: ex.id, first: round1(first), last: round1(last), changePct: round1(exact), sessions: pts.length, exact });
  }
  raw.sort((a, b) => b.exact - a.exact);
  // Durchschnitt aus den ungerundeten Werten, damit sich Rundungen nicht aufsummieren.
  const averagePct = raw.length ? round1(raw.reduce((s, r) => s + r.exact, 0) / raw.length) : null;
  return { averagePct, rows: raw.map(({ exact: _exact, ...r }) => r) };
}

// ---------------------------------------------------------------------------
// Körpergewicht
// ---------------------------------------------------------------------------

/** Wochenschnitt des Körpergewichts für die Wochen des Zeitraums (Wochen ohne Eintrag fehlen). */
export function bodyWeightWeekly(entries: Pick<BodyWeight, 'date' | 'weightKg'>[], weeks: DateStr[]): { week: DateStr; kg: number; count: number }[] {
  const wanted = new Set(weeks);
  const groups = new Map<DateStr, number[]>();
  for (const e of entries) {
    const wk = weekStart(e.date);
    if (!wanted.has(wk)) continue;
    groups.set(wk, [...(groups.get(wk) ?? []), e.weightKg]);
  }
  return weeks
    .filter((w) => groups.has(w))
    .map((week) => {
      const vals = groups.get(week)!;
      return { week, kg: round1(vals.reduce((s, v) => s + v, 0) / vals.length), count: vals.length };
    });
}

/** Gibt es in der Woche von `today` schon einen Eintrag? */
export function hasBodyWeightThisWeek(entries: Pick<BodyWeight, 'date'>[], today: DateStr): boolean {
  const wk = weekStart(today);
  return entries.some((e) => weekStart(e.date) === wk);
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}
