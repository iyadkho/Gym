import { db, type VisionGymDB } from './db';
import { nowIso } from './util';

export const SETTING_KEYS = {
  seedVersion: 'seedVersion',
  lastBackupAt: 'lastBackupAt',
  restTimer: 'restTimer',
  dashboardPeriod: 'dashboardPeriod',
  dashboardExercise: 'dashboardExercise',
  personalCode: 'personalCode',
  courageChallenges: 'courageChallenges',
  scoreDimensions: 'scoreDimensions',
  dismissedHints: 'dismissedHints',
} as const;

export interface RestTimerState {
  workoutId: string;
  startedAtMs: number;
  endsAtMs: number;
  totalSeconds: number;
}

export function createSettingsRepo(database: VisionGymDB = db) {
  return {
    async get<T>(key: string): Promise<T | undefined> {
      const row = await database.settings.get(key);
      return row?.value as T | undefined;
    },
    async set(key: string, value: unknown): Promise<void> {
      const existing = await database.settings.get(key);
      const at = nowIso();
      await database.settings.put({ key, value, createdAt: existing?.createdAt ?? at, updatedAt: at });
    },
    async remove(key: string): Promise<void> {
      await database.settings.delete(key);
    },
  };
}

export const settingsRepo = createSettingsRepo();
