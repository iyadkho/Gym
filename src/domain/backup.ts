// Formate für Export (Backup) und den einmaligen Import von personal.json.
// Reine Prüf-Logik ohne Datenbank.

export const APP_NAME = 'VisionGym';
export const BACKUP_KIND = 'visiongym-backup';
export const PERSONAL_KIND = 'visiongym-personal';

export const TABLE_NAMES = [
  'exercises',
  'planDays',
  'planItems',
  'workouts',
  'setLogs',
  'habits',
  'habitLogs',
  'goals',
  'goalMeasurements',
  'settings',
  'bodyWeights',
] as const;

export type TableName = (typeof TABLE_NAMES)[number];

export type BackupTables = Record<TableName, Record<string, unknown>[]>;

export interface BackupFile {
  kind: typeof BACKUP_KIND;
  app: string;
  schemaVersion: number;
  exportedAt: string;
  tables: BackupTables;
}

export interface PersonalFile {
  kind: typeof PERSONAL_KIND;
  version: number;
  habits: Record<string, unknown>[];
  goals: Record<string, unknown>[];
}

export type ImportDetection =
  | { kind: 'backup'; file: BackupFile }
  | { kind: 'personal'; file: PersonalFile }
  | { kind: 'invalid'; error: string };

/** Pflichtfelder pro Tabelle (Primärschlüssel und Felder, ohne die die App nicht funktioniert). */
const REQUIRED: Record<TableName, string[]> = {
  exercises: ['id', 'name', 'muscleGroup', 'repMin', 'repMax', 'restSeconds'],
  planDays: ['id', 'name', 'weekday'],
  planItems: ['id', 'planDayId', 'exerciseId', 'order', 'sets'],
  workouts: ['id', 'date', 'planDayId', 'startedAt'],
  setLogs: ['id', 'workoutId', 'exerciseId', 'setNumber', 'weightKg', 'reps'],
  habits: ['id', 'name', 'period', 'targetCount'],
  habitLogs: ['id', 'habitId', 'date'],
  goals: ['id', 'title', 'type', 'deadline'],
  goalMeasurements: ['id', 'goalId', 'date', 'value'],
  settings: ['key'],
  bodyWeights: ['id', 'date', 'weightKg'],
};

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function checkRows(table: TableName, rows: unknown): string | null {
  if (!Array.isArray(rows)) return `"${table}" ist keine Liste.`;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!isObject(row)) return `"${table}" Eintrag ${i + 1} ist kein Objekt.`;
    for (const field of REQUIRED[table]) {
      if (row[field] === undefined || row[field] === null || row[field] === '') {
        return `"${table}" Eintrag ${i + 1}: Feld "${field}" fehlt.`;
      }
    }
  }
  return null;
}

/** Erkennt und prüft eine importierte Datei. */
export function detectImport(json: unknown, currentSchemaVersion: number): ImportDetection {
  if (!isObject(json)) return { kind: 'invalid', error: 'Die Datei enthält kein gültiges JSON-Objekt.' };

  if (json.kind === BACKUP_KIND) {
    if (typeof json.schemaVersion !== 'number') return { kind: 'invalid', error: 'Backup ohne Schema-Version.' };
    if (json.schemaVersion > currentSchemaVersion) {
      return { kind: 'invalid', error: 'Das Backup stammt aus einer neueren App-Version. Bitte zuerst die App aktualisieren.' };
    }
    if (!isObject(json.tables)) return { kind: 'invalid', error: 'Backup ohne Tabellen.' };
    const tables = json.tables;
    for (const t of TABLE_NAMES) {
      const err = checkRows(t, tables[t] ?? []);
      if (err) return { kind: 'invalid', error: err };
    }
    const normalized = Object.fromEntries(TABLE_NAMES.map((t) => [t, (tables[t] as unknown[] | undefined) ?? []])) as BackupTables;
    return { kind: 'backup', file: { ...(json as unknown as BackupFile), tables: normalized } };
  }

  if (json.kind === PERSONAL_KIND) {
    const habits = json.habits ?? [];
    const goals = json.goals ?? [];
    const err = checkRows('habits', habits) ?? checkRows('goals', goals);
    if (err) return { kind: 'invalid', error: err };
    for (const h of habits as Record<string, unknown>[]) {
      if (h.period !== 'week' && h.period !== 'month') return { kind: 'invalid', error: `Habit "${String(h.name)}": period muss week oder month sein.` };
    }
    for (const g of goals as Record<string, unknown>[]) {
      if (!['number', 'boolean', 'milestone'].includes(String(g.type))) {
        return { kind: 'invalid', error: `Ziel "${String(g.title)}": unbekannter Typ "${String(g.type)}".` };
      }
    }
    return {
      kind: 'personal',
      file: { kind: PERSONAL_KIND, version: Number(json.version ?? 1), habits: habits as Record<string, unknown>[], goals: goals as Record<string, unknown>[] },
    };
  }

  return { kind: 'invalid', error: 'Unbekanntes Dateiformat. Erwartet wird ein VisionGym-Backup oder personal.json.' };
}

/** Dateiname für den Export, z. B. 'visiongym-backup-2026-12-01.json'. */
export function backupFileName(date: string): string {
  return `visiongym-backup-${date}.json`;
}
