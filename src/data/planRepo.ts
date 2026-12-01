import type { Exercise, ID, PlanDay, PlanItem } from '../domain/types';
import { db, type VisionGymDB } from './db';

export function createPlanRepo(database: VisionGymDB = db) {
  return {
    async listPlanDays(): Promise<PlanDay[]> {
      return (await database.planDays.toArray()).sort((a, b) => a.weekday - b.weekday);
    },
    async getPlanDay(id: ID): Promise<PlanDay | undefined> {
      return database.planDays.get(id);
    },
    async listItems(planDayId: ID): Promise<PlanItem[]> {
      return (await database.planItems.where('planDayId').equals(planDayId).toArray()).sort((a, b) => a.order - b.order);
    },
    async listExercises(): Promise<Exercise[]> {
      return database.exercises.toArray();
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
  };
}

export const planRepo = createPlanRepo();
