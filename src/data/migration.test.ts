import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { BACKUP_KIND, detectImport, TABLE_NAMES } from '../domain/backup';
import { createBackupRepo } from './backupRepo';
import { SCHEMA_VERSION, VisionGymDB } from './db';
import { DIPS_MASCHINE } from './migrations';

const ts = { createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z' };

/** Legt eine Datenbank im Zustand von Phase 1 (Schema v1) an. */
async function createV1(name: string) {
  const v1 = new Dexie(name);
  v1.version(1).stores({
    exercises: 'id, name, muscleGroup',
    planDays: 'id, weekday',
    planItems: 'id, planDayId, exerciseId',
    workouts: 'id, date, planDayId, startedAt',
    setLogs: 'id, workoutId, exerciseId',
    habits: 'id',
    habitLogs: 'id, habitId, date',
    goals: 'id, deadline, status',
    goalMeasurements: 'id, goalId, date',
    settings: 'key',
  });
  await v1.open();
  await v1.table('exercises').add({ id: 'ex-butterfly', name: 'Butterfly', muscleGroup: 'Brust', repMin: 6, repMax: 10, restSeconds: 120, active: true, assisted: false, ...ts });
  await v1.table('planDays').add({ id: 'pd-mo', name: 'Torso A', weekday: 1, focus: 'Torso', ...ts });
  await v1.table('workouts').add({ id: 'w1', date: '2026-11-30', planDayId: 'pd-mo', startedAt: '2026-11-30T17:00:00Z', finishedAt: '2026-11-30T18:00:00Z', note: '', ...ts });
  await v1.table('setLogs').add({ id: 's1', workoutId: 'w1', exerciseId: 'ex-butterfly', setNumber: 1, weightKg: 40, reps: 8, rir: null, ...ts });
  v1.close();
}

describe('Migration Schema v1 → v2 (Phase 1 → Phase 2)', () => {
  it('bestehende Daten bleiben, neue Felder und Dips Maschine kommen dazu', async () => {
    await createV1('mig-1');
    const db = new VisionGymDB('mig-1');
    await db.open();
    try {
      expect(db.verno).toBe(SCHEMA_VERSION);
      expect(await db.setLogs.get('s1')).toMatchObject({ weightKg: 40, reps: 8 });
      expect(await db.planDays.get('pd-mo')).toMatchObject({ active: true, name: 'Torso A' });
      expect(await db.workouts.get('w1')).toMatchObject({ exerciseSwaps: {} });
      expect(await db.exercises.get(DIPS_MASCHINE.id)).toMatchObject({ name: 'Dips Maschine', assisted: false, active: true });
      expect(await db.bodyWeights.count()).toBe(0);
    } finally {
      await db.delete();
    }
  });

  it('eine leere v1-Datenbank bekommt keine einzelne Übung (Startplan kommt vollständig per Seed)', async () => {
    const v1 = new Dexie('mig-2');
    v1.version(1).stores({ exercises: 'id', planDays: 'id', workouts: 'id' });
    await v1.open();
    v1.close();
    const db = new VisionGymDB('mig-2');
    await db.open();
    try {
      expect(await db.exercises.count()).toBe(0);
    } finally {
      await db.delete();
    }
  });

  it('ein Backup aus Phase 1 (schemaVersion 1) lässt sich einspielen und wird angehoben', async () => {
    const tables = Object.fromEntries(TABLE_NAMES.filter((t) => t !== 'bodyWeights').map((t) => [t, [] as unknown[]]));
    tables.exercises = [{ id: 'ex-butterfly', name: 'Butterfly', muscleGroup: 'Brust', repMin: 6, repMax: 10, restSeconds: 120, active: true, assisted: false, ...ts }];
    tables.planDays = [{ id: 'pd-mo', name: 'Torso A', weekday: 1, focus: 'Torso', ...ts }];
    tables.workouts = [{ id: 'w1', date: '2026-11-30', planDayId: 'pd-mo', startedAt: 'x', finishedAt: 'y', note: '', ...ts }];
    const detected = detectImport({ kind: BACKUP_KIND, app: 'VisionGym', schemaVersion: 1, exportedAt: 'x', tables }, SCHEMA_VERSION);
    if (detected.kind !== 'backup') throw new Error(detected.kind === 'invalid' ? detected.error : 'falsch erkannt');
    const db = new VisionGymDB('mig-3');
    await db.open();
    try {
      await createBackupRepo(db).replaceWithBackup(detected.file);
      expect(await db.planDays.get('pd-mo')).toMatchObject({ active: true });
      expect(await db.workouts.get('w1')).toMatchObject({ exerciseSwaps: {} });
      expect(await db.exercises.get(DIPS_MASCHINE.id)).toBeDefined();
    } finally {
      await db.delete();
    }
  });
});

describe('Migration auf Schema v3 (Habits)', () => {
  it('importierte Habits aus Phase 1/2 bekommen Wochentage, Eingabeart und Messgrösse', async () => {
    const v1 = new Dexie('mig-v3');
    v1.version(1).stores({ habits: 'id', exercises: 'id', planDays: 'id', workouts: 'id' });
    await v1.open();
    const h = (id: string, name: string, unit: string | null, source = 'manual') => ({ id, name, period: 'week', targetCount: 2, unit, source, active: true, ...ts });
    await v1.table('habits').bulkAdd([
      h('habit-krafttraining', 'Krafttraining', null, 'workouts'),
      h('habit-lauftraining', 'Lauftraining', 'km'),
      h('habit-thrivin-deep-work', 'THRIVIN-Deep-Work', null),
      h('habit-wochen-check-in', 'Wochen-Check-in', 'Wohlbefinden 1–10'),
    ]);
    v1.close();
    const db = new VisionGymDB('mig-v3');
    await db.open();
    try {
      const byId = Object.fromEntries((await db.habits.toArray()).map((x) => [x.id, [x.inputType, x.measure, x.weekdays]]));
      expect(byId).toEqual({
        'habit-krafttraining': ['check', 'count', []],
        'habit-lauftraining': ['number', 'count', []],
        'habit-thrivin-deep-work': ['check', 'count', []],
        'habit-wochen-check-in': ['checkin', 'count', []],
      });
    } finally {
      await db.delete();
    }
  });
});

describe('Migration auf Schema v4 (1%-Methode, Routinen)', () => {
  it('Habits bekommen leere 1%-Felder, Einträge sind keine Mini-Versionen, neue Tabellen existieren', async () => {
    const v1 = new Dexie('mig-v4');
    v1.version(1).stores({ habits: 'id', habitLogs: 'id, habitId, date', exercises: 'id', planDays: 'id', workouts: 'id' });
    await v1.open();
    await v1.table('habits').add({ id: 'h', name: 'Englisch', period: 'week', targetCount: 1, unit: 'Minuten', source: 'manual', active: true, ...ts });
    await v1.table('habitLogs').add({ id: 'l', habitId: 'h', date: '2026-12-01', value: 20, note: '', ...ts });
    v1.close();
    const db = new VisionGymDB('mig-v4');
    await db.open();
    try {
      expect(await db.habits.get('h')).toMatchObject({ identity: null, cue: null, timeOfDay: null, miniVersion: null, inputType: 'number', weekdays: [] });
      expect(await db.habitLogs.get('l')).toMatchObject({ mini: false, value: 20 });
      expect(await db.routines.count()).toBe(0);
      expect(await db.journalEntries.count()).toBe(0);
      expect(await db.adhkarCounts.count()).toBe(0);
    } finally {
      await db.delete();
    }
  });
});
