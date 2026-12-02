// Gemeinsame Upgrade-Schritte: werden beim Öffnen der Datenbank (Dexie-Upgrade)
// UND beim Einspielen älterer Backups verwendet, damit beide Wege dasselbe Ergebnis liefern.

import type { Exercise } from '../domain/types';
import { stamp } from './util';

/** Neue Variante ab Schema v2 (siehe docs/decisions.md). */
export const DIPS_MASCHINE: Omit<Exercise, 'createdAt' | 'updatedAt'> = {
  id: 'ex-dips-maschine',
  name: 'Dips Maschine',
  muscleGroup: 'Trizeps',
  repMin: 6,
  repMax: 10,
  restSeconds: 180,
  active: true,
  assisted: false,
};

type Row = Record<string, unknown>;

/** v1 → v2 für einen Trainingstag. */
export function upgradePlanDayV2(row: Row): Row {
  return row.active === undefined ? { ...row, active: true } : row;
}

/** v1 → v2 für eine Einheit. */
export function upgradeWorkoutV2(row: Row): Row {
  return row.exerciseSwaps ? row : { ...row, exerciseSwaps: {} };
}

/** Fügt 'Dips Maschine' hinzu, falls ein Katalog existiert und die Übung fehlt. */
export function withDipsMaschine(exercises: Row[]): Row[] {
  if (exercises.length === 0 || exercises.some((e) => e.id === DIPS_MASCHINE.id)) return exercises;
  return [...exercises, stamp({ ...DIPS_MASCHINE }) as unknown as Row];
}

/**
 * v2 → v3 für einen Habit: Wochentage (leer = jeden Tag), Eingabeart und Messgrösse.
 * Ohne Einheit → nur abhaken; Wochen-Check-in → Check-in; sonst Wert eingeben. Messgrösse: Anzahl (wie in der Spec).
 */
export function upgradeHabitV3(row: Row): Row {
  const unit = typeof row.unit === 'string' ? row.unit.trim() : '';
  const isCheckin = row.id === 'habit-wochen-check-in' || unit.startsWith('Wohlbefinden');
  const inputType = row.source === 'workouts' || !unit ? 'check' : isCheckin ? 'checkin' : 'number';
  return {
    ...row,
    weekdays: Array.isArray(row.weekdays) ? row.weekdays : [],
    inputType: row.inputType ?? inputType,
    measure: row.measure ?? 'count',
  };
}

/** v3 → v4: Felder der 1%-Methode (leer) für Habits. */
export function upgradeHabitV4(row: Row): Row {
  return {
    ...row,
    identity: row.identity ?? null,
    cue: row.cue ?? null,
    timeOfDay: row.timeOfDay ?? null,
    miniVersion: row.miniVersion ?? null,
  };
}

/** v3 → v4: Einträge sind keine Mini-Versionen. */
export function upgradeHabitLogV4(row: Row): Row {
  return row.mini === undefined ? { ...row, mini: false } : row;
}

export const V4_TABLES = ['routines', 'routineSteps', 'routineLogs', 'journalTemplates', 'journalEntries', 'adhkar', 'adhkarCounts'] as const;

/** Hebt alle Tabellen eines Backups mit älterer Schema-Version auf den aktuellen Stand. */
export function upgradeBackupTables<T extends Record<string, Row[]>>(tables: T, fromVersion: number): T {
  let t: Record<string, Row[]> = tables;
  if (fromVersion < 2) {
    t = {
      ...t,
      planDays: t.planDays.map(upgradePlanDayV2),
      workouts: t.workouts.map(upgradeWorkoutV2),
      exercises: withDipsMaschine(t.exercises),
      bodyWeights: t.bodyWeights ?? [],
    };
  }
  if (fromVersion < 3) t = { ...t, habits: (t.habits ?? []).map(upgradeHabitV3) };
  if (fromVersion < 4) {
    t = { ...t, habits: (t.habits ?? []).map(upgradeHabitV4), habitLogs: (t.habitLogs ?? []).map(upgradeHabitLogV4) };
    for (const name of V4_TABLES) t[name] = t[name] ?? [];
  }
  return t as T;
}
