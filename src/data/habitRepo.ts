import { toZurichDate } from '../domain/dates';
import type { DateStr, Habit, HabitLog, ID } from '../domain/types';
import { db, type VisionGymDB } from './db';
import { newId, nowIso, stamp } from './util';

export type HabitInput = Pick<Habit, 'name' | 'period' | 'targetCount' | 'unit' | 'measure' | 'inputType' | 'weekdays'> &
  Partial<Pick<Habit, 'identity' | 'cue' | 'timeOfDay' | 'miniVersion'>>;

export function createHabitRepo(database: VisionGymDB = db) {
  /** Höchstens ein Eintrag pro Habit und Tag: vorhandenen Eintrag aktualisieren, sonst neu anlegen. */
  async function upsertLog(habitId: ID, date: DateStr, value: number | null, note: string, mini = false): Promise<HabitLog> {
    return database.transaction('rw', database.habitLogs, async () => {
      const existing = (await database.habitLogs.where('habitId').equals(habitId).toArray()).find((l) => l.date === date);
      if (existing) {
        const row = { ...existing, value, note, mini, updatedAt: nowIso() };
        await database.habitLogs.put(row);
        return row;
      }
      const row: HabitLog = stamp({ id: newId(), habitId, date, value, note, mini });
      await database.habitLogs.add(row);
      return row;
    });
  }

  return {
    /** Aktive zuerst, dann nach Name. */
    async list(): Promise<Habit[]> {
      return (await database.habits.toArray()).sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, 'de'));
    },
    async get(id: ID): Promise<Habit | undefined> {
      return database.habits.get(id);
    },
    async create(input: HabitInput): Promise<Habit> {
      const row: Habit = stamp({
        id: newId(),
        source: 'manual' as const,
        active: true,
        identity: null,
        cue: null,
        timeOfDay: null,
        miniVersion: null,
        ...input,
      });
      await database.habits.add(row);
      return row;
    },
    /** Ändern (auch Name): Verlauf bleibt erhalten, weil die id gleich bleibt. */
    async update(id: ID, patch: Partial<HabitInput>): Promise<void> {
      await database.habits.update(id, { ...patch, updatedAt: nowIso() });
    },
    /** Pausieren bzw. fortsetzen. Habits werden nie gelöscht (Verlauf). */
    async setActive(id: ID, active: boolean): Promise<void> {
      await database.habits.update(id, { active, updatedAt: nowIso() });
    },

    async listLogs(): Promise<HabitLog[]> {
      return database.habitLogs.toArray();
    },
    async logsFor(habitId: ID): Promise<HabitLog[]> {
      return (await database.habitLogs.where('habitId').equals(habitId).toArray()).sort((a, b) => b.date.localeCompare(a.date));
    },
    /** Heute erledigt (Datum in Europe/Zurich). */
    async logToday(habitId: ID, value: number | null = null, note = '', at = new Date()): Promise<HabitLog> {
      return upsertLog(habitId, toZurichDate(at), value, note);
    },
    /** Nur die Mini-Version erledigt (Zwei-Minuten-Regel). */
    async logMiniToday(habitId: ID, at = new Date()): Promise<HabitLog> {
      return upsertLog(habitId, toZurichDate(at), null, '', true);
    },
    /** Für einen vergangenen Tag nachtragen (oder dessen Eintrag ersetzen). */
    async logOn(habitId: ID, date: DateStr, value: number | null = null, note = ''): Promise<HabitLog> {
      return upsertLog(habitId, date, value, note);
    },
    async updateLog(id: ID, patch: Partial<Pick<HabitLog, 'value' | 'note'>>): Promise<void> {
      await database.habitLogs.update(id, { ...patch, updatedAt: nowIso() });
    },
    async removeLog(id: ID): Promise<void> {
      await database.habitLogs.delete(id);
    },
  };
}

export const habitRepo = createHabitRepo();
