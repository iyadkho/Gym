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
import { db, SCHEMA_VERSION, type VisionGymDB } from './db';
import { upgradeBackupTables, upgradeHabitV3, upgradeHabitV4 } from './migrations';
import { createSettingsRepo, SETTING_KEYS } from './settingsRepo';
import { nowIso } from './util';

type Row = Record<string, unknown>;
type Table = { get: (key: string) => Promise<unknown>; put: (row: unknown) => Promise<unknown> };

export interface PersonalImportResult {
  /** Neu angelegte Datensätze. */
  added: number;
  /** Bestehende Datensätze, bei denen leere Felder ergänzt wurden. */
  completed: number;
  habits: number;
  goals: number;
  routines: number;
  steps: number;
  journalTemplates: number;
  adhkar: number;
  settings: number;
}

function isEmpty(v: unknown): boolean {
  return v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
}

/** Ergänzt bei einem bestehenden Datensatz nur Felder, die noch leer sind. */
export function mergeMissing(existing: Row, incoming: Row): [Row, boolean] {
  const out: Row = { ...existing };
  let changed = false;
  for (const [k, v] of Object.entries(incoming)) {
    if (k === 'createdAt' || k === 'updatedAt') continue;
    if (isEmpty(existing[k]) && !isEmpty(v)) {
      out[k] = v;
      changed = true;
    }
  }
  return [out, changed];
}

function normalizeHabit(raw: Row): Row {
  const h = upgradeHabitV4(upgradeHabitV3(raw));
  return { source: 'manual', active: true, unit: null, ...h, id: String(h.id), targetCount: Number(h.targetCount) };
}

function normalizeGoal(g: Row): Row {
  return {
    area: '',
    unit: null,
    startValue: null,
    targetValue: null,
    stretchValue: null,
    status: 'active',
    milestones: [],
    ...g,
    id: String(g.id),
  };
}

function normalizeRoutine(r: Row): Row {
  return { order: 1, targetPct: 80, stages: [], active: true, ...r, id: String(r.id) };
}

function normalizeStep(s: Row, routineId: string): Row {
  return { details: null, link: null, habitId: null, active: true, order: 1, ...s, routineId, id: String(s.id) };
}

function normalizeDhikr(d: Row): Row {
  return { translation: null, repeat: 1, link: null, order: 1, ...d, id: String(d.id) };
}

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
     * personal.json einspielen (nicht überschreibend):
     * - neue Einträge (unbekannte id) werden angelegt,
     * - bestehende Einträge werden nur dort ergänzt, wo ein Feld noch leer ist.
     * Was du in der App geändert hast, bleibt also erhalten. Trainingsdaten bleiben unberührt.
     */
    async importPersonal(file: PersonalFile): Promise<PersonalImportResult> {
      const at = nowIso();
      const result: PersonalImportResult = { added: 0, completed: 0, habits: 0, goals: 0, routines: 0, steps: 0, journalTemplates: 0, adhkar: 0, settings: 0 };
      const tables = [
        database.habits,
        database.goals,
        database.routines,
        database.routineSteps,
        database.journalTemplates,
        database.adhkar,
        database.settings,
      ];
      return database.transaction('rw', tables, async () => {
        async function upsert(table: Table, row: Row, key = 'id'): Promise<void> {
          const existing = (await table.get(String(row[key]))) as Row | undefined;
          if (!existing) {
            await table.put({ ...row, createdAt: at, updatedAt: at });
            result.added++;
            return;
          }
          const [merged, changed] = mergeMissing(existing, row);
          if (changed) {
            await table.put({ ...merged, updatedAt: at });
            result.completed++;
          }
        }

        for (const raw of file.habits) {
          await upsert(database.habits as unknown as Table, normalizeHabit(raw));
          result.habits++;
        }
        for (const raw of file.goals) {
          await upsert(database.goals as unknown as Table, normalizeGoal(raw));
          result.goals++;
        }
        for (const raw of file.routines ?? []) {
          const { steps, ...routine } = raw as Row & { steps?: Row[] };
          await upsert(database.routines as unknown as Table, normalizeRoutine(routine));
          result.routines++;
          for (const step of steps ?? []) {
            await upsert(database.routineSteps as unknown as Table, normalizeStep(step, String(routine.id)));
            result.steps++;
          }
        }
        for (const raw of file.journalTemplates ?? []) {
          await upsert(database.journalTemplates as unknown as Table, { subtitle: '', questions: [], ...raw });
          result.journalTemplates++;
        }
        for (const raw of file.adhkar ?? []) {
          await upsert(database.adhkar as unknown as Table, normalizeDhikr(raw));
          result.adhkar++;
        }
        for (const [key, value] of Object.entries(file.settings ?? {})) {
          await upsert(database.settings as unknown as Table, { key, value }, 'key');
          result.settings++;
        }
        return result;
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
