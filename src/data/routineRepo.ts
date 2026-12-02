import type { DateStr, ID, Routine, RoutineLog, RoutineStep } from '../domain/types';
import { db, type VisionGymDB } from './db';
import { newId, nowIso, stamp } from './util';

export type StepInput = Pick<RoutineStep, 'phase' | 'label' | 'details' | 'link' | 'habitId'>;
export type RoutinePatch = Partial<Pick<Routine, 'name' | 'startDate' | 'stages' | 'targetPct' | 'active'>>;

export function createRoutineRepo(database: VisionGymDB = db) {
  async function stepsOf(routineId: ID): Promise<RoutineStep[]> {
    return (await database.routineSteps.where('routineId').equals(routineId).toArray()).sort((a, b) => a.order - b.order);
  }

  return {
    async listRoutines(): Promise<Routine[]> {
      return (await database.routines.toArray()).sort((a, b) => a.order - b.order);
    },
    async listSteps(): Promise<RoutineStep[]> {
      return (await database.routineSteps.toArray()).sort((a, b) => a.order - b.order);
    },
    stepsOf,
    async listLogs(): Promise<RoutineLog[]> {
      return database.routineLogs.toArray();
    },
    async logFor(routineId: ID, date: DateStr): Promise<RoutineLog | undefined> {
      return (await database.routineLogs.where('date').equals(date).toArray()).find((l) => l.routineId === routineId);
    },

    /** Erledigte Schritte eines Tages setzen (ein Eintrag pro Routine und Tag). */
    async setDone(routineId: ID, date: DateStr, doneStepIds: ID[]): Promise<void> {
      await database.transaction('rw', database.routineLogs, async () => {
        const existing = (await database.routineLogs.where('date').equals(date).toArray()).find((l) => l.routineId === routineId);
        if (existing) await database.routineLogs.update(existing.id, { doneStepIds, updatedAt: nowIso() });
        else await database.routineLogs.add(stamp({ id: newId(), routineId, date, doneStepIds, wakeTime: null }));
      });
    },
    async setWakeTime(routineId: ID, date: DateStr, wakeTime: string | null): Promise<void> {
      await database.transaction('rw', database.routineLogs, async () => {
        const existing = (await database.routineLogs.where('date').equals(date).toArray()).find((l) => l.routineId === routineId);
        if (existing) await database.routineLogs.update(existing.id, { wakeTime, updatedAt: nowIso() });
        else await database.routineLogs.add(stamp({ id: newId(), routineId, date, doneStepIds: [], wakeTime }));
      });
    },

    async updateRoutine(id: ID, patch: RoutinePatch): Promise<void> {
      await database.routines.update(id, { ...patch, updatedAt: nowIso() });
    },

    /** Neuer Schritt ans Ende der Routine (ohne Code-Änderung). */
    async createStep(routineId: ID, input: StepInput): Promise<RoutineStep> {
      const steps = await stepsOf(routineId);
      const row: RoutineStep = stamp({
        id: newId(),
        routineId,
        order: steps.reduce((m, s) => Math.max(m, s.order), 0) + 1,
        active: true,
        ...input,
      });
      await database.routineSteps.add(row);
      return row;
    },
    async updateStep(id: ID, patch: Partial<StepInput>): Promise<void> {
      await database.routineSteps.update(id, { ...patch, updatedAt: nowIso() });
    },
    /** Schritte werden nicht gelöscht (Verlauf), nur deaktiviert. */
    async setStepActive(id: ID, active: boolean): Promise<void> {
      await database.routineSteps.update(id, { active, updatedAt: nowIso() });
    },
    async moveStep(id: ID, direction: -1 | 1): Promise<void> {
      await database.transaction('rw', database.routineSteps, async () => {
        const st = await database.routineSteps.get(id);
        if (!st) return;
        const steps = await stepsOf(st.routineId);
        const idx = steps.findIndex((s) => s.id === id);
        const other = steps[idx + direction];
        if (!other) return;
        const at = nowIso();
        await database.routineSteps.update(st.id, { order: other.order, phase: other.phase, updatedAt: at });
        await database.routineSteps.update(other.id, { order: st.order, updatedAt: at });
      });
    },
  };
}

export const routineRepo = createRoutineRepo();
