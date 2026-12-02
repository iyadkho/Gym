import {
  APP_NAME,
  BACKUP_KIND,
  TABLE_NAMES,
  type BackupFile,
  HABIT_UPDATE_FIELDS,
  type BackupTables,
  type PersonalFile,
  type UpdateFile,
} from '../domain/backup';
import type { Goal, Habit } from '../domain/types';
import { db, SCHEMA_VERSION, type VisionGymDB } from './db';
import { upgradeBackupTables, upgradeHabitV3 } from './migrations';
import { createSettingsRepo, SETTING_KEYS } from './settingsRepo';
import { nowIso } from './util';

/** Einstellungen, die nur den Moment betreffen und nicht ins Backup gehören. */
const TRANSIENT_SETTINGS = new Set<string>([SETTING_KEYS.restTimer]);

export function createBackupRepo(database: VisionGymDB = db) {
  const settings = createSettingsRepo(database);
  const tableOf = (name: (typeof TABLE_NAMES)[number]) => database.table(name);

  return {
    /** Vollständiges Backup aller Tabellen. */
    async exportAll(at = new Date()): Promise<BackupFile> {
      const tables = {} as BackupTables;
      await database.transaction('r', TABLE_NAMES.map(tableOf), async () => {
        for (const name of TABLE_NAMES) {
          const rows = (await tableOf(name).toArray()) as Record<string, unknown>[];
          tables[name] = name === 'settings' ? rows.filter((r) => !TRANSIENT_SETTINGS.has(String(r.key))) : rows;
        }
      });
      return { kind: BACKUP_KIND, app: APP_NAME, schemaVersion: SCHEMA_VERSION, exportedAt: at.toISOString(), tables };
    },

    async markBackupDone(at = new Date()): Promise<void> {
      await settings.set(SETTING_KEYS.lastBackupAt, at.toISOString());
    },

    /** Ersetzt ALLE Daten durch das Backup (in einer Transaktion: ganz oder gar nicht). */
    async replaceWithBackup(file: BackupFile): Promise<void> {
      // Ältere Backups (z. B. aus Phase 1) zuerst auf das aktuelle Schema heben.
      const tables = upgradeBackupTables(file.tables, file.schemaVersion);
      await database.transaction('rw', TABLE_NAMES.map(tableOf), async () => {
        for (const name of TABLE_NAMES) {
          await tableOf(name).clear();
          const rows = tables[name] ?? [];
          if (rows.length) await tableOf(name).bulkPut(rows);
        }
      });
    },

    /**
     * Fügt Habits und Ziele aus personal.json hinzu. Trainingsdaten bleiben unberührt.
     * Einträge mit gleicher id werden aktualisiert (mehrfaches Importieren erzeugt keine Duplikate).
     */
    async importPersonal(file: PersonalFile): Promise<{ habits: number; goals: number; updated: number }> {
      const at = nowIso();
      return database.transaction('rw', database.habits, database.goals, async () => {
        let updated = 0;
        const habits: Habit[] = [];
        for (const raw of file.habits) {
          const h = upgradeHabitV3(raw);
          const existing = await database.habits.get(String(h.id));
          if (existing) updated++;
          habits.push({
            ...(h as object),
            weekdays: h.weekdays as Habit['weekdays'],
            inputType: h.inputType as Habit['inputType'],
            measure: h.measure as Habit['measure'],
            id: String(h.id),
            name: String(h.name),
            period: h.period as Habit['period'],
            targetCount: Number(h.targetCount),
            unit: (h.unit as string | null | undefined) ?? null,
            source: (h.source as Habit['source'] | undefined) ?? 'manual',
            active: (h.active as boolean | undefined) ?? true,
            createdAt: existing?.createdAt ?? at,
            updatedAt: at,
          });
        }
        const goals: Goal[] = [];
        for (const g of file.goals) {
          const existing = await database.goals.get(String(g.id));
          if (existing) updated++;
          goals.push({
            ...(g as object),
            id: String(g.id),
            title: String(g.title),
            area: (g.area as string | undefined) ?? '',
            type: g.type as Goal['type'],
            unit: (g.unit as string | null | undefined) ?? null,
            startValue: (g.startValue as number | null | undefined) ?? null,
            targetValue: (g.targetValue as number | null | undefined) ?? null,
            stretchValue: (g.stretchValue as number | null | undefined) ?? null,
            deadline: String(g.deadline),
            status: (g.status as Goal['status'] | undefined) ?? 'active',
            milestones: (g.milestones as Goal['milestones'] | undefined) ?? [],
            createdAt: existing?.createdAt ?? at,
            updatedAt: at,
          });
        }
        await database.habits.bulkPut(habits);
        await database.goals.bulkPut(goals);
        return { habits: habits.length, goals: goals.length, updated };
      });
    },

    /**
     * Teil-Update: ändert nur die enthaltenen Felder bestehender Habits (z. B. Wochentage).
     * Unbekannte ids werden übersprungen und gemeldet; Einträge und übrige Einstellungen bleiben unverändert.
     */
    async applyUpdate(file: UpdateFile): Promise<{ updated: string[]; missing: string[] }> {
      const at = nowIso();
      return database.transaction('rw', database.habits, async () => {
        const updated: string[] = [];
        const missing: string[] = [];
        for (const patch of file.habits) {
          const existing = await database.habits.get(patch.id);
          if (!existing) {
            missing.push(patch.id);
            continue;
          }
          const changes: Record<string, unknown> = {};
          for (const key of HABIT_UPDATE_FIELDS) if (patch[key] !== undefined) changes[key] = patch[key];
          await database.habits.update(patch.id, { ...changes, updatedAt: at });
          updated.push(String(changes.name ?? existing.name));
        }
        return { updated, missing };
      });
    },

    async counts(): Promise<Record<string, number>> {
      const out: Record<string, number> = {};
      for (const name of TABLE_NAMES) out[name] = await tableOf(name).count();
      return out;
    },
  };
}

export const backupRepo = createBackupRepo();
