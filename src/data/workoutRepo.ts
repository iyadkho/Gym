import { toZurichDate } from '../domain/dates';
import type { ID, SetLog, Workout } from '../domain/types';
import { db, type VisionGymDB } from './db';
import { newId, nowIso, stamp } from './util';

export function createWorkoutRepo(database: VisionGymDB = db) {
  return {
    async listAll(): Promise<Workout[]> {
      return database.workouts.toArray();
    },

    async get(id: ID): Promise<Workout | undefined> {
      return database.workouts.get(id);
    },

    /** Die laufende (nicht beendete) Einheit, falls vorhanden – die zuletzt gestartete. */
    async getActive(): Promise<Workout | undefined> {
      const open = (await database.workouts.toArray()).filter((w) => !w.finishedAt);
      return open.sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
    },

    async start(planDayId: ID, at = new Date()): Promise<Workout> {
      const workout: Workout = stamp({
        id: newId(),
        date: toZurichDate(at),
        planDayId,
        startedAt: at.toISOString(),
        finishedAt: null,
        note: '',
        exerciseSwaps: {},
      });
      await database.workouts.add(workout);
      return workout;
    },

    async finish(id: ID, at = new Date()): Promise<void> {
      await database.workouts.update(id, { finishedAt: at.toISOString(), updatedAt: nowIso() });
    },

    /** Eine Einheit samt Sätzen löschen (z. B. aus Versehen gestartet). */
    async discard(id: ID): Promise<void> {
      await database.transaction('rw', database.workouts, database.setLogs, async () => {
        await database.setLogs.where('workoutId').equals(id).delete();
        await database.workouts.delete(id);
      });
    },

    /** Variante für eine Planposition setzen (exerciseId) oder zurücksetzen (null). */
    async swapExercise(workoutId: ID, planItemId: ID, exerciseId: ID | null): Promise<void> {
      await database.transaction('rw', database.workouts, async () => {
        const w = await database.workouts.get(workoutId);
        if (!w) return;
        const swaps = { ...(w.exerciseSwaps ?? {}) };
        if (exerciseId) swaps[planItemId] = exerciseId;
        else delete swaps[planItemId];
        await database.workouts.update(workoutId, { exerciseSwaps: swaps, updatedAt: nowIso() });
      });
    },

    /** Sätze bestimmter Übungen aus allen ANDEREN Einheiten (für Bestleistungen im Training). */
    async logsForExercises(exerciseIds: ID[], excludeWorkoutId: ID): Promise<SetLog[]> {
      if (exerciseIds.length === 0) return [];
      return (await database.setLogs.where('exerciseId').anyOf(exerciseIds).toArray()).filter((l) => l.workoutId !== excludeWorkoutId);
    },

    async listAllSetLogs(): Promise<SetLog[]> {
      return database.setLogs.toArray();
    },

    async listSetLogs(workoutId: ID): Promise<SetLog[]> {
      return database.setLogs.where('workoutId').equals(workoutId).toArray();
    },

    /**
     * Speichert einen Satz. Gibt es in der Einheit schon einen Satz mit gleicher Übung und Satznummer,
     * wird er überschrieben (Korrektur).
     */
    async logSet(input: Omit<SetLog, 'id' | 'createdAt' | 'updatedAt'>): Promise<SetLog> {
      return database.transaction('rw', database.setLogs, async () => {
        const existing = (await database.setLogs.where('workoutId').equals(input.workoutId).toArray()).find(
          (l) => l.exerciseId === input.exerciseId && l.setNumber === input.setNumber,
        );
        if (existing) {
          const updated: SetLog = { ...existing, ...input, updatedAt: nowIso() };
          await database.setLogs.put(updated);
          return updated;
        }
        const row: SetLog = stamp({ id: newId(), ...input });
        await database.setLogs.add(row);
        return row;
      });
    },

    async deleteSet(id: ID): Promise<void> {
      await database.setLogs.delete(id);
    },

    /**
     * Sätze einer Übung aus der letzten früheren Einheit (nach Startzeit), die diese Übung enthält.
     * Grundlage für 'Werte vom letzten Mal' – über alle Trainingstage hinweg.
     */
    async lastLogsForExercise(exerciseId: ID, excludeWorkoutId: ID): Promise<SetLog[]> {
      const logs = (await database.setLogs.where('exerciseId').equals(exerciseId).toArray()).filter(
        (l) => l.workoutId !== excludeWorkoutId,
      );
      if (logs.length === 0) return [];
      const workoutIds = [...new Set(logs.map((l) => l.workoutId))];
      const workouts = (await database.workouts.bulkGet(workoutIds)).filter((w): w is Workout => !!w);
      const latest = workouts.sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
      if (!latest) return [];
      return logs.filter((l) => l.workoutId === latest.id).sort((a, b) => a.setNumber - b.setNumber);
    },
  };
}

export const workoutRepo = createWorkoutRepo();
