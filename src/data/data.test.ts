import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { detectImport, PERSONAL_KIND } from '../domain/backup';
import { buildSteps } from '../domain/session';
import { createBackupRepo } from './backupRepo';
import { VisionGymDB, SCHEMA_VERSION } from './db';
import { createPlanRepo } from './planRepo';
import { ensureSeeded, seedPlan } from './seed';
import { createSettingsRepo, SETTING_KEYS } from './settingsRepo';
import { createWorkoutRepo } from './workoutRepo';

let db: VisionGymDB;
let n = 0;

beforeEach(async () => {
  db = new VisionGymDB(`test-${++n}`);
  await db.open();
});

afterEach(async () => {
  await db.delete();
});

describe('seed/plan.json', () => {
  it('entspricht der Spec: 4 Tage, 24 Übungen, 72 Sätze pro Woche', () => {
    expect(seedPlan.planDays.map((d) => d.weekday)).toEqual([1, 2, 4, 5]);
    expect(seedPlan.exercises).toHaveLength(24);
    const sets = seedPlan.planDays.flatMap((d) => d.items).reduce((s, i) => s + i.sets, 0);
    expect(sets).toBe(72);
  });

  it('jede Planposition verweist auf eine vorhandene Übung', () => {
    const ids = new Set(seedPlan.exercises.map((e) => e.id));
    for (const it of seedPlan.planDays.flatMap((d) => d.items)) expect(ids.has(it.exerciseId)).toBe(true);
  });

  it('unterstützte Übungen sind markiert', () => {
    expect(seedPlan.exercises.filter((e) => e.assisted).map((e) => e.name).sort()).toEqual(['Dips unterstützt', 'Klimmzüge unterstützt']);
  });
});

describe('ensureSeeded', () => {
  it('importiert beim ersten Start und danach nie wieder', async () => {
    expect(await ensureSeeded(db)).toBe(true);
    expect(await db.planDays.count()).toBe(4);
    expect(await db.exercises.count()).toBe(24);
    expect(await db.planItems.count()).toBe(34);
    expect(await ensureSeeded(db)).toBe(false);
    expect(await db.exercises.count()).toBe(24);
  });

  it('seedet nicht über einen vorhandenen Plan (z. B. nach Backup-Import)', async () => {
    await ensureSeeded(db);
    await db.settings.delete(SETTING_KEYS.seedVersion);
    await db.exercises.update('ex-butterfly', { repMax: 15 });
    expect(await ensureSeeded(db)).toBe(false);
    expect((await db.exercises.get('ex-butterfly'))?.repMax).toBe(15);
  });

  it('Montag – Torso A ergibt 17 Sätze, Dienstag hat Supersätze', async () => {
    await ensureSeeded(db);
    const plan = createPlanRepo(db);
    const [mo, di] = await plan.listPlanDays();
    expect(buildSteps(await plan.listItems(mo.id))).toHaveLength(17);
    const diSteps = buildSteps(await plan.listItems(di.id));
    expect(diSteps).toHaveLength(21);
    expect(diSteps.slice(0, 2).map((s) => s.exerciseId)).toEqual(['ex-preacher-curls', 'ex-overhead-triceps-extension']);
  });
});

describe('workoutRepo', () => {
  it('Einheit starten, Sätze loggen, korrigieren, beenden', async () => {
    const repo = createWorkoutRepo(db);
    const w = await repo.start('pd-mo-torso-a', new Date('2026-11-30T17:00:00Z'));
    expect(w.date).toBe('2026-11-30');
    expect((await repo.getActive())?.id).toBe(w.id);

    await repo.logSet({ workoutId: w.id, exerciseId: 'ex-butterfly', setNumber: 1, weightKg: 40, reps: 8, rir: null });
    await repo.logSet({ workoutId: w.id, exerciseId: 'ex-butterfly', setNumber: 1, weightKg: 42.5, reps: 8, rir: 2 });
    const logs = await repo.listSetLogs(w.id);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ weightKg: 42.5, rir: 2 });

    await repo.finish(w.id);
    expect(await repo.getActive()).toBeUndefined();
  });

  it('Werte vom letzten Mal über verschiedene Trainingstage (Mo und Do teilen Butterfly)', async () => {
    const repo = createWorkoutRepo(db);
    const mo = await repo.start('pd-mo-torso-a', new Date('2026-11-30T17:00:00Z'));
    await repo.logSet({ workoutId: mo.id, exerciseId: 'ex-butterfly', setNumber: 1, weightKg: 40, reps: 10, rir: null });
    await repo.finish(mo.id);
    const older = await repo.start('pd-do-torso-b', new Date('2026-11-26T17:00:00Z'));
    await repo.logSet({ workoutId: older.id, exerciseId: 'ex-butterfly', setNumber: 1, weightKg: 35, reps: 10, rir: null });
    await repo.finish(older.id);

    const thu = await repo.start('pd-do-torso-b', new Date('2026-12-03T17:00:00Z'));
    const last = await repo.lastLogsForExercise('ex-butterfly', thu.id);
    expect(last.map((l) => l.weightKg)).toEqual([40]);
  });

  it('discard löscht Einheit samt Sätzen', async () => {
    const repo = createWorkoutRepo(db);
    const w = await repo.start('pd-mo-torso-a');
    await repo.logSet({ workoutId: w.id, exerciseId: 'ex-butterfly', setNumber: 1, weightKg: 40, reps: 8, rir: null });
    await repo.discard(w.id);
    expect(await db.workouts.count()).toBe(0);
    expect(await db.setLogs.count()).toBe(0);
  });
});

describe('Export und Import', () => {
  it('ein Export lässt sich in einer leeren App wieder einspielen (Abnahme Phase 1)', async () => {
    await ensureSeeded(db);
    const repo = createWorkoutRepo(db);
    const w = await repo.start('pd-mo-torso-a');
    await repo.logSet({ workoutId: w.id, exerciseId: 'ex-butterfly', setNumber: 1, weightKg: 40, reps: 8, rir: null });
    await repo.finish(w.id);
    await createSettingsRepo(db).set(SETTING_KEYS.restTimer, { endsAtMs: 1 });

    const file = await createBackupRepo(db).exportAll();
    const json = JSON.parse(JSON.stringify(file));

    const empty = new VisionGymDB(`test-empty-${n}`);
    await empty.open();
    try {
      const detected = detectImport(json, SCHEMA_VERSION);
      expect(detected.kind).toBe('backup');
      if (detected.kind !== 'backup') return;
      await createBackupRepo(empty).replaceWithBackup(detected.file);
      expect(await createBackupRepo(empty).counts()).toEqual({
        ...(await createBackupRepo(db).counts()),
        settings: (await db.settings.count()) - 1, // restTimer gehört nicht ins Backup
      });
      expect((await empty.setLogs.toArray())[0]).toMatchObject({ weightKg: 40, reps: 8 });
      expect(await ensureSeeded(empty)).toBe(false); // Plan kommt aus dem Backup, nicht doppelt
    } finally {
      await empty.delete();
    }
  });

  it('Backup-Import ersetzt vorhandene Daten vollständig', async () => {
    const backup = createBackupRepo(db);
    const emptyFile = await backup.exportAll();
    await ensureSeeded(db);
    await backup.replaceWithBackup(emptyFile);
    expect(await db.exercises.count()).toBe(0);
  });

  it('personal.json fügt Habits und Ziele hinzu, lässt Trainings unberührt, keine Duplikate', async () => {
    await ensureSeeded(db);
    const w = await createWorkoutRepo(db).start('pd-mo-torso-a');
    const personal = {
      kind: PERSONAL_KIND,
      version: 1,
      habits: [{ id: 'habit-englisch', name: 'Englisch', period: 'week', targetCount: 2, unit: 'Minuten' }],
      goals: [{
        id: 'goal-einkommen-2030', title: 'Einkommen', type: 'number', deadline: '2030-12-31',
        startValue: 1, targetValue: 3, milestones: [{ year: 2028, value: 2 }],
      }],
    };
    const detected = detectImport(personal, SCHEMA_VERSION);
    if (detected.kind !== 'personal') throw new Error('nicht erkannt');
    const repo = createBackupRepo(db);
    expect(await repo.importPersonal(detected.file)).toEqual({ habits: 1, goals: 1, updated: 0 });
    expect(await repo.importPersonal(detected.file)).toEqual({ habits: 1, goals: 1, updated: 2 });
    expect(await db.habits.count()).toBe(1);
    expect(await db.goals.get('goal-einkommen-2030')).toMatchObject({ status: 'active', milestones: [{ year: 2028, value: 2 }], stretchValue: null });
    expect(await db.habits.get('habit-englisch')).toMatchObject({ source: 'manual', active: true });
    expect(await db.workouts.get(w.id)).toBeDefined();
    expect(await db.exercises.count()).toBe(24);
  });
});
