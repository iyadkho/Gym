import { toZurichDate } from '../domain/dates';
import type { BodyWeight, ID } from '../domain/types';
import { db, type VisionGymDB } from './db';
import { newId, stamp } from './util';

export function createBodyWeightRepo(database: VisionGymDB = db) {
  return {
    async list(): Promise<BodyWeight[]> {
      return (await database.bodyWeights.toArray()).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
    },
    async add(weightKg: number, at = new Date()): Promise<BodyWeight> {
      const row: BodyWeight = stamp({ id: newId(), date: toZurichDate(at), weightKg });
      await database.bodyWeights.add(row);
      return row;
    },
    async remove(id: ID): Promise<void> {
      await database.bodyWeights.delete(id);
    },
  };
}

export const bodyWeightRepo = createBodyWeightRepo();
