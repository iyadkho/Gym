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

/** Hebt alle Tabellen eines Backups mit älterer Schema-Version auf den aktuellen Stand. */
export function upgradeBackupTables<T extends Record<string, Row[]>>(tables: T, fromVersion: number): T {
  if (fromVersion >= 2) return tables;
  return {
    ...tables,
    planDays: tables.planDays.map(upgradePlanDayV2),
    workouts: tables.workouts.map(upgradeWorkoutV2),
    exercises: withDipsMaschine(tables.exercises),
    bodyWeights: tables.bodyWeights ?? [],
  };
}
