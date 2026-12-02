import type { DateStr, Dhikr, DhikrCount, ID } from '../domain/types';
import { db, type VisionGymDB } from './db';
import { newId, nowIso, stamp } from './util';

export function createAdhkarRepo(database: VisionGymDB = db) {
  return {
    async list(collection: Dhikr['collection']): Promise<Dhikr[]> {
      return (await database.adhkar.where('collection').equals(collection).toArray()).sort((a, b) => a.order - b.order);
    },
    async countsFor(date: DateStr): Promise<Map<ID, number>> {
      return new Map((await database.adhkarCounts.where('date').equals(date).toArray()).map((c) => [c.dhikrId, c.count]));
    },
    /** Zähler eines Tages erhöhen (nie unter 0). */
    async add(dhikrId: ID, date: DateStr, delta = 1): Promise<number> {
      return database.transaction('rw', database.adhkarCounts, async () => {
        const existing = (await database.adhkarCounts.where('date').equals(date).toArray()).find((c) => c.dhikrId === dhikrId);
        const count = Math.max(0, (existing?.count ?? 0) + delta);
        if (existing) await database.adhkarCounts.update(existing.id, { count, updatedAt: nowIso() });
        else {
          const row: DhikrCount = stamp({ id: newId(), date, dhikrId, count });
          await database.adhkarCounts.add(row);
        }
        return count;
      });
    },
    /** Alle Zähler einer Sammlung für den Tag zurücksetzen. */
    async reset(collection: Dhikr['collection'], date: DateStr): Promise<void> {
      const ids = new Set((await database.adhkar.where('collection').equals(collection).toArray()).map((d) => d.id));
      await database.adhkarCounts.where('date').equals(date).filter((c) => ids.has(c.dhikrId)).delete();
    },
  };
}

export const adhkarRepo = createAdhkarRepo();
