// Formate für Export (Backup) und den einmaligen Import von personal.json.
// Reine Prüf-Logik ohne Datenbank.

export const APP_NAME = 'VisionGym';
export const BACKUP_KIND = 'visiongym-backup';
export const PERSONAL_KIND = 'visiongym-personal';
/** Teil-Update bestehender Einträge: nur die enthaltenen Felder werden geändert. */
export const UPDATE_KIND = 'visiongym-update';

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
  'routines',
  'routineSteps',
  'routineLogs',
  'journalTemplates',
  'journalEntries',
  'adhkar',
  'adhkarCounts',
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
  /** Ab Version 2: Routinen (mit Schritten), Journal-Vorlagen, Adhkar und Einstellungen (Personal Code …). */
  routines?: Record<string, unknown>[];
  journalTemplates?: Record<string, unknown>[];
  adhkar?: Record<string, unknown>[];
  settings?: Record<string, unknown>;
}

/** Erlaubte Felder in einem Habit-Update. */
export const HABIT_UPDATE_FIELDS = ['name', 'period', 'targetCount', 'unit', 'measure', 'inputType', 'weekdays', 'active', 'identity', 'cue', 'timeOfDay', 'miniVersion'] as const;
export type HabitPatch = { id: string } & Partial<Record<(typeof HABIT_UPDATE_FIELDS)[number], unknown>>;

export interface UpdateFile {
  kind: typeof UPDATE_KIND;
  version: number;
  habits: HabitPatch[];
}

export type ImportDetection =
  | { kind: 'backup'; file: BackupFile }
  | { kind: 'personal'; file: PersonalFile }
  | { kind: 'update'; file: UpdateFile }
  | { kind: 'invalid'; error: string };

/** Prüft ein Habit-Update; Rückgabe: Fehlertext oder null. */
function checkHabitPatch(p: unknown, i: number): string | null {
  if (!isObject(p) || typeof p.id !== 'string' || !p.id) return `Update Eintrag ${i + 1}: id fehlt.`;
  for (const key of Object.keys(p)) {
    if (key !== 'id' && !(HABIT_UPDATE_FIELDS as readonly string[]).includes(key)) return `Update "${p.id}": unbekanntes Feld "${key}".`;
  }
  if (p.weekdays !== undefined && !(Array.isArray(p.weekdays) && p.weekdays.every((d) => Number.isInteger(d) && d >= 1 && d <= 7))) {
    return `Update "${p.id}": weekdays muss eine Liste von 1 (Mo) bis 7 (So) sein.`;
  }
  if (p.targetCount !== undefined && !(typeof p.targetCount === 'number' && p.targetCount > 0)) return `Update "${p.id}": targetCount muss grösser als 0 sein.`;
  if (p.period !== undefined && p.period !== 'week' && p.period !== 'month') return `Update "${p.id}": period muss week oder month sein.`;
  if (p.measure !== undefined && p.measure !== 'count' && p.measure !== 'sum') return `Update "${p.id}": measure muss count oder sum sein.`;
  if (p.inputType !== undefined && !['check', 'number', 'checkin'].includes(String(p.inputType))) return `Update "${p.id}": unbekannte Eingabeart.`;
  if (p.name !== undefined && !(typeof p.name === 'string' && p.name.trim())) return `Update "${p.id}": name ist leer.`;
  return null;
}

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
  routines: ['id', 'name', 'timeOfDay'],
  routineSteps: ['id', 'routineId', 'label'],
  routineLogs: ['id', 'routineId', 'date'],
  journalTemplates: ['id', 'title'],
  journalEntries: ['id', 'date', 'kind'],
  adhkar: ['id', 'collection', 'title'],
  adhkarCounts: ['id', 'date', 'dhikrId'],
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
    const list = (v: unknown, name: string, fields: string[]): string | null => {
      if (v === undefined) return null;
      if (!Array.isArray(v)) return `"${name}" ist keine Liste.`;
      for (let i = 0; i < v.length; i++) {
        const row = v[i];
        if (!isObject(row)) return `"${name}" Eintrag ${i + 1} ist kein Objekt.`;
        for (const f of fields) if (row[f] === undefined || row[f] === null || row[f] === '') return `"${name}" Eintrag ${i + 1}: Feld "${f}" fehlt.`;
      }
      return null;
    };
    const errors: (string | null)[] = [
      list(json.routines, 'routines', ['id', 'name', 'timeOfDay', 'startDate']),
      list(json.journalTemplates, 'journalTemplates', ['id', 'title']),
      list(json.adhkar, 'adhkar', ['id', 'collection', 'title']),
    ];
    if (Array.isArray(json.routines)) {
      for (const r of json.routines) errors.push(list((r as Record<string, unknown>).steps, 'steps', ['id', 'label', 'phase']));
    }
    const extraErr = errors.find((e) => e !== null);
    if (extraErr) return { kind: 'invalid', error: extraErr };
    if (json.settings !== undefined && !isObject(json.settings)) return { kind: 'invalid', error: '"settings" ist kein Objekt.' };
    return {
      kind: 'personal',
      file: {
        kind: PERSONAL_KIND,
        version: Number(json.version ?? 1),
        habits: habits as Record<string, unknown>[],
        goals: goals as Record<string, unknown>[],
        routines: json.routines as Record<string, unknown>[] | undefined,
        journalTemplates: json.journalTemplates as Record<string, unknown>[] | undefined,
        adhkar: json.adhkar as Record<string, unknown>[] | undefined,
        settings: json.settings as Record<string, unknown> | undefined,
      },
    };
  }

  if (json.kind === UPDATE_KIND) {
    const habits = json.habits ?? [];
    if (!Array.isArray(habits)) return { kind: 'invalid', error: '"habits" ist keine Liste.' };
    for (let i = 0; i < habits.length; i++) {
      const err = checkHabitPatch(habits[i], i);
      if (err) return { kind: 'invalid', error: err };
    }
    return { kind: 'update', file: { kind: UPDATE_KIND, version: Number(json.version ?? 1), habits: habits as HabitPatch[] } };
  }

  return { kind: 'invalid', error: 'Unbekanntes Dateiformat. Erwartet wird ein VisionGym-Backup, personal.json oder eine Update-Datei.' };
}

/** Dateiname für den Export, z. B. 'visiongym-backup-2026-12-01.json'. */
export function backupFileName(date: string): string {
  return `visiongym-backup-${date}.json`;
}
