import { linkWithNext, moveItem, nextOrder, normalizeItems, removeItem, unlink } from '../domain/planEdit';
import type { Exercise, ID, PlanDay, PlanItem, Weekday } from '../domain/types';
import { db, type VisionGymDB } from './db';
import { newId, nowIso, stamp } from './util';

export type ExerciseInput = Pick<Exercise, 'name' | 'muscleGroup' | 'repMin' | 'repMax' | 'restSeconds' | 'assisted'>;
export type PlanDayInput = Pick<PlanDay, 'name' | 'weekday' | 'focus'>;

const byWeekday = (a: PlanDay, b: PlanDay) => a.weekday - b.weekday || a.name.localeCompare(b.name, 'de');

export function createPlanRepo(database: VisionGymDB = db) {
  /** Speichert die neue Liste eines Tages; nur geänderte Zeilen werden geschrieben. */
  async function saveItems(planDayId: ID, next: PlanItem[]): Promise<void> {
    await database.transaction('rw', database.planItems, async () => {
      const current = await database.planItems.where('planDayId').equals(planDayId).toArray();
      const nextIds = new Set(next.map((i) => i.id));
      const at = nowIso();
      for (const old of current) if (!nextIds.has(old.id)) await database.planItems.delete(old.id);
      for (const it of next) {
        const old = current.find((c) => c.id === it.id);
        if (!old || old.order !== it.order || old.supersetGroup !== it.supersetGroup || old.sets !== it.sets || old.exerciseId !== it.exerciseId) {
          await database.planItems.put({ ...it, updatedAt: at });
        }
      }
    });
  }

  async function itemsOf(planDayId: ID): Promise<PlanItem[]> {
    return normalizeItems(await database.planItems.where('planDayId').equals(planDayId).toArray());
  }

  async function dayOfItem(itemId: ID): Promise<ID> {
    const item = await database.planItems.get(itemId);
    if (!item) throw new Error('Planposition nicht gefunden');
    return item.planDayId;
  }

  return {
    /** Aktive Trainingstage (der aktuelle Plan). */
    async listPlanDays(): Promise<PlanDay[]> {
      return (await database.planDays.toArray()).filter((d) => d.active !== false).sort(byWeekday);
    },
    /** Alle Trainingstage inkl. entfernter (für Verlauf und Namen alter Einheiten). */
    async listAllPlanDays(): Promise<PlanDay[]> {
      return (await database.planDays.toArray()).sort(byWeekday);
    },
    async getPlanDay(id: ID): Promise<PlanDay | undefined> {
      return database.planDays.get(id);
    },
    async listItems(planDayId: ID): Promise<PlanItem[]> {
      return (await database.planItems.where('planDayId').equals(planDayId).toArray()).sort((a, b) => a.order - b.order);
    },
    /** Alle Planpositionen der aktiven Trainingstage. */
    async listActiveItems(): Promise<PlanItem[]> {
      const active = new Set((await database.planDays.toArray()).filter((d) => d.active !== false).map((d) => d.id));
      return (await database.planItems.toArray()).filter((i) => active.has(i.planDayId));
    },
    async listExercises(): Promise<Exercise[]> {
      return (await database.exercises.toArray()).sort((a, b) => a.name.localeCompare(b.name, 'de'));
    },
    async exercisesById(): Promise<Map<ID, Exercise>> {
      return new Map((await database.exercises.toArray()).map((e) => [e.id, e]));
    },
    /** Anzahl Sätze pro Trainingstag. */
    async setsPerPlanDay(): Promise<Map<ID, number>> {
      const map = new Map<ID, number>();
      for (const it of await database.planItems.toArray()) map.set(it.planDayId, (map.get(it.planDayId) ?? 0) + it.sets);
      return map;
    },

    // ---------- Übungskatalog ----------
    async createExercise(input: ExerciseInput): Promise<Exercise> {
      const row: Exercise = stamp({ id: newId(), active: true, ...input });
      await database.exercises.add(row);
      return row;
    },
    async updateExercise(id: ID, patch: Partial<ExerciseInput>): Promise<void> {
      await database.exercises.update(id, { ...patch, updatedAt: nowIso() });
    },
    /** Übungen werden nie gelöscht (Verlauf), nur deaktiviert. */
    async setExerciseActive(id: ID, active: boolean): Promise<void> {
      await database.exercises.update(id, { active, updatedAt: nowIso() });
    },
    async muscleGroups(): Promise<string[]> {
      return [...new Set((await database.exercises.toArray()).map((e) => e.muscleGroup))].sort((a, b) => a.localeCompare(b, 'de'));
    },

    // ---------- Trainingstage ----------
    async createPlanDay(input: PlanDayInput): Promise<PlanDay> {
      const row: PlanDay = stamp({ id: newId(), active: true, ...input, weekday: input.weekday as Weekday });
      await database.planDays.add(row);
      return row;
    },
    async updatePlanDay(id: ID, patch: Partial<PlanDayInput>): Promise<void> {
      await database.planDays.update(id, { ...patch, updatedAt: nowIso() });
    },
    /**
     * Tag aus dem Plan entfernen. Mit Verlauf: nur ausblenden (alte Einheiten behalten ihren Namen).
     * Ohne Verlauf: endgültig löschen samt Positionen.
     */
    async removePlanDay(id: ID): Promise<'archived' | 'deleted'> {
      return database.transaction('rw', database.planDays, database.planItems, database.workouts, async () => {
        const used = (await database.workouts.where('planDayId').equals(id).count()) > 0;
        if (used) {
          await database.planDays.update(id, { active: false, updatedAt: nowIso() });
          return 'archived' as const;
        }
        await database.planItems.where('planDayId').equals(id).delete();
        await database.planDays.delete(id);
        return 'deleted' as const;
      });
    },

    // ---------- Positionen eines Tages ----------
    async addItem(planDayId: ID, exerciseId: ID, sets = 2): Promise<void> {
      const items = await itemsOf(planDayId);
      await database.planItems.add(stamp({ id: newId(), planDayId, exerciseId, order: nextOrder(items), sets, supersetGroup: null }));
    },
    async setItemSets(itemId: ID, sets: number): Promise<void> {
      await database.planItems.update(itemId, { sets: Math.max(1, Math.min(10, Math.round(sets))), updatedAt: nowIso() });
    },
    async moveItem(itemId: ID, direction: -1 | 1): Promise<void> {
      const day = await dayOfItem(itemId);
      await saveItems(day, moveItem(await itemsOf(day), itemId, direction));
    },
    async linkWithNext(itemId: ID): Promise<void> {
      const day = await dayOfItem(itemId);
      await saveItems(day, linkWithNext(await itemsOf(day), itemId));
    },
    async unlink(itemId: ID): Promise<void> {
      const day = await dayOfItem(itemId);
      await saveItems(day, unlink(await itemsOf(day), itemId));
    },
    async removeItem(itemId: ID): Promise<void> {
      const day = await dayOfItem(itemId);
      await saveItems(day, removeItem(await itemsOf(day), itemId));
    },
  };
}

export const planRepo = createPlanRepo();
