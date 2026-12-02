import type { Exercise, SetLog } from './types';

/** Schrittweite der Gewichtstasten (Spec: +2,5 kg / −2,5 kg). */
export const WEIGHT_STEP_KG = 2.5;

export interface SetValues {
  weightKg: number;
  reps: number;
}

/**
 * Vorbelegung eines Satzes:
 * 1. Wert vom letzten Mal (letzte frühere Einheit mit dieser Übung): gleicher Satz, sonst dessen letzter Satz.
 * 2. Sonst der vorige Satz derselben Übung in der laufenden Einheit.
 * 3. Sonst 0 kg und repMin.
 *
 * previousWorkoutLogs: alle Sätze der Übung aus der letzten früheren Einheit (leer, falls es keine gibt).
 * currentWorkoutLogs: bereits geloggte Sätze der Übung in der laufenden Einheit.
 */
export function prefillSet(
  exercise: Pick<Exercise, 'repMin'>,
  setNumber: number,
  previousWorkoutLogs: Pick<SetLog, 'setNumber' | 'weightKg' | 'reps'>[],
  currentWorkoutLogs: Pick<SetLog, 'setNumber' | 'weightKg' | 'reps'>[],
): SetValues {
  if (previousWorkoutLogs.length > 0) {
    const same = previousWorkoutLogs.find((l) => l.setNumber === setNumber);
    const fallback = [...previousWorkoutLogs].sort((a, b) => b.setNumber - a.setNumber)[0];
    const src = same ?? fallback;
    return { weightKg: src.weightKg, reps: src.reps };
  }
  const earlier = currentWorkoutLogs
    .filter((l) => l.setNumber < setNumber)
    .sort((a, b) => b.setNumber - a.setNumber)[0];
  if (earlier) return { weightKg: earlier.weightKg, reps: earlier.reps };
  return { weightKg: 0, reps: exercise.repMin };
}

/** Gewicht um delta ändern; nie unter 0, auf 0,25 kg gerundet (vermeidet Gleitkomma-Reste). */
export function stepWeight(weightKg: number, delta: number): number {
  const next = Math.round((weightKg + delta) * 4) / 4;
  return Math.max(0, next);
}

export function stepReps(reps: number, delta: number): number {
  return Math.max(0, Math.round(reps + delta));
}

/** '52,5' – Komma als Dezimaltrennzeichen. */
export function formatKg(weightKg: number): string {
  return Number.isInteger(weightKg) ? String(weightKg) : weightKg.toFixed(2).replace(/0+$/, '').replace('.', ',');
}

/**
 * Liest eine Eingabe wie '52,5' oder '52.5'. Ungültig: null.
 * step: Rundung – Trainingsgewichte auf 0,25 kg (Hantelscheiben), Körpergewicht auf 0,1 kg.
 */
export function parseKg(input: string, step = 0.25): number | null {
  const trimmed = input.trim().replace(',', '.');
  if (trimmed === '') return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(Math.round(n / step) * step * 100) / 100;
}

/** Körpergewicht: auf 0,1 kg genau. */
export function parseBodyWeight(input: string): number | null {
  return parseKg(input, 0.1);
}
