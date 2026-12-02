import plan from '../../seed/plan.json';
import type { Exercise, PlanDay, PlanItem, Weekday } from '../domain/types';
import { db, type VisionGymDB } from './db';
import { createSettingsRepo, SETTING_KEYS } from './settingsRepo';
import { stamp } from './util';

interface SeedPlan {
  version: number;
  exercises: { id: string; name: string; muscleGroup: string; repMin: number; repMax: number; restSeconds: number; assisted: boolean }[];
  planDays: {
    id: string;
    name: string;
    weekday: number;
    focus: string;
    items: { id: string; exerciseId: string; order: number; sets: number; supersetGroup: string | null }[];
  }[];
}

export const seedPlan = plan as SeedPlan;

/**
 * Importiert seed/plan.json beim ersten Start. Läuft nur, wenn noch kein Plan vorhanden ist
 * und noch nie geseedet wurde – vorhandene Daten werden nie überschrieben.
 * Rückgabe: true, wenn importiert wurde.
 */
export async function ensureSeeded(database: VisionGymDB = db, seed: SeedPlan = seedPlan): Promise<boolean> {
  const settings = createSettingsRepo(database);
  return database.transaction('rw', database.exercises, database.planDays, database.planItems, database.settings, async () => {
    const seeded = await settings.get<number>(SETTING_KEYS.seedVersion);
    const hasPlan = (await database.planDays.count()) > 0;
    if (seeded !== undefined || hasPlan) {
      if (seeded === undefined) await settings.set(SETTING_KEYS.seedVersion, seed.version);
      return false;
    }
    const exercises: Exercise[] = seed.exercises.map((e) => stamp({ ...e, active: true }));
    const planDays: PlanDay[] = seed.planDays.map(({ items: _items, ...d }) => stamp({ ...d, weekday: d.weekday as Weekday, active: true }));
    const planItems: PlanItem[] = seed.planDays.flatMap((d) =>
      d.items.map((it) => stamp({ ...it, planDayId: d.id })),
    );
    await database.exercises.bulkAdd(exercises);
    await database.planDays.bulkAdd(planDays);
    await database.planItems.bulkAdd(planItems);
    await settings.set(SETTING_KEYS.seedVersion, seed.version);
    return true;
  });
}
