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
  it('entspricht der Spec: 4 Tage, 24 Übungen im Plan (+ Variante Dips Maschine), 72 Sätze pro Woche', () => {
    expect(seedPlan.planDays.map((d) => d.weekday)).toEqual([1, 2, 4, 5]);
    expect(new Set(seedPlan.planDays.flatMap((d) => d.items.map((i) => i.exerciseId))).size).toBe(24);
    expect(seedPlan.exercises).toHaveLength(25);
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
    expect(await db.exercises.count()).toBe(25);
    expect(await db.planItems.count()).toBe(34);
    expect((await db.planDays.toArray()).every((d) => d.active)).toBe(true);
    expect(await ensureSeeded(db)).toBe(false);
    expect(await db.exercises.count()).toBe(25);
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
    expect(await repo.importPersonal(detected.file)).toMatchObject({ added: 2, completed: 0, habits: 1, goals: 1 });
    expect(await repo.importPersonal(detected.file)).toMatchObject({ added: 0, completed: 0 }); // keine Duplikate, nichts geändert
    expect(await db.habits.count()).toBe(1);
    expect(await db.goals.get('goal-einkommen-2030')).toMatchObject({ status: 'active', milestones: [{ year: 2028, value: 2 }], stretchValue: null });
    expect(await db.habits.get('habit-englisch')).toMatchObject({ source: 'manual', active: true });
    expect(await db.workouts.get(w.id)).toBeDefined();
    expect(await db.exercises.count()).toBe(25);
  });
});

describe('Plan-Editor (planRepo)', () => {
  it('Übung anlegen, Tag anlegen, Positionen bearbeiten', async () => {
    await ensureSeeded(db);
    const plan = createPlanRepo(db);
    const ex = await plan.createExercise({ name: 'Wadenheben', muscleGroup: 'Waden', repMin: 10, repMax: 15, restSeconds: 90, assisted: false });
    const day = await plan.createPlanDay({ name: 'Extra', weekday: 6, focus: 'Ganzkörper' });
    expect((await plan.listPlanDays()).map((d) => d.name)).toContain('Extra');

    await plan.addItem(day.id, ex.id, 3);
    await plan.addItem(day.id, 'ex-butterfly');
    const [a, b] = await plan.listItems(day.id);
    expect([a.order, a.sets, b.order, b.sets]).toEqual([1, 3, 2, 2]);

    await plan.linkWithNext(a.id);
    let items = await plan.listItems(day.id);
    expect(items[0].supersetGroup).not.toBeNull();
    expect(items[0].supersetGroup).toBe(items[1].supersetGroup);

    await plan.moveItem(b.id, -1);
    items = await plan.listItems(day.id);
    expect(items.map((i) => i.exerciseId)).toEqual(['ex-butterfly', ex.id]);

    await plan.unlink(items[0].id);
    await plan.setItemSets(items[0].id, 4);
    await plan.removeItem(items[1].id);
    items = await plan.listItems(day.id);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ order: 1, sets: 4, supersetGroup: null });
  });

  it('Tag ohne Verlauf wird gelöscht, Tag mit Verlauf nur ausgeblendet', async () => {
    await ensureSeeded(db);
    const plan = createPlanRepo(db);
    const empty = await plan.createPlanDay({ name: 'Leer', weekday: 3, focus: '' });
    expect(await plan.removePlanDay(empty.id)).toBe('deleted');
    await createWorkoutRepo(db).start('pd-fr-limbs-b');
    expect(await plan.removePlanDay('pd-fr-limbs-b')).toBe('archived');
    expect((await plan.listPlanDays()).map((d) => d.id)).not.toContain('pd-fr-limbs-b');
    expect((await plan.listAllPlanDays()).map((d) => d.id)).toContain('pd-fr-limbs-b');
  });

  it('Übung deaktivieren statt löschen', async () => {
    await ensureSeeded(db);
    const plan = createPlanRepo(db);
    await plan.setExerciseActive('ex-shrugs', false);
    expect((await db.exercises.get('ex-shrugs'))?.active).toBe(false);
  });
});

describe('Variante wechseln (workoutRepo.swapExercise)', () => {
  it('setzt und entfernt eine Variante pro Planposition', async () => {
    const repo = createWorkoutRepo(db);
    const w = await repo.start('pd-fr-limbs-b');
    await repo.swapExercise(w.id, 'pi-fr-1', 'ex-dips-maschine');
    expect((await repo.get(w.id))?.exerciseSwaps).toEqual({ 'pi-fr-1': 'ex-dips-maschine' });
    await repo.swapExercise(w.id, 'pi-fr-1', null);
    expect((await repo.get(w.id))?.exerciseSwaps).toEqual({});
  });
});

describe('Körpergewicht (bodyWeightRepo)', () => {
  it('eintragen, korrigieren, löschen', async () => {
    const { createBodyWeightRepo } = await import('./bodyWeightRepo');
    const repo = createBodyWeightRepo(db);
    const e = await repo.add(55, new Date('2026-12-02T08:00:00Z'));
    expect(e.date).toBe('2026-12-02');
    await repo.update(e.id, 79);
    expect((await repo.list()).map((x) => x.weightKg)).toEqual([79]);
    expect((await db.bodyWeights.get(e.id))?.date).toBe('2026-12-02');
    await repo.remove(e.id);
    expect(await repo.list()).toEqual([]);
  });
});

describe('Habits (habitRepo)', () => {
  it('anlegen, abhaken (1× pro Tag), nachtragen, umbenennen ohne Verlust, pausieren', async () => {
    const { createHabitRepo } = await import('./habitRepo');
    const repo = createHabitRepo(db);
    const h = await repo.create({ name: 'Arabisch', period: 'week', targetCount: 2, unit: 'Minuten', measure: 'count', inputType: 'number', weekdays: [2, 6] });
    expect(h).toMatchObject({ source: 'manual', active: true });

    await repo.logToday(h.id, 20, '', new Date('2027-01-12T09:00:00Z'));
    await repo.logToday(h.id, 30, 'Lektion 3', new Date('2027-01-12T18:00:00Z')); // gleicher Tag → ersetzt
    await repo.logOn(h.id, '2027-01-09', 25);
    const logs = await repo.logsFor(h.id);
    expect(logs.map((l) => [l.date, l.value, l.note])).toEqual([['2027-01-12', 30, 'Lektion 3'], ['2027-01-09', 25, '']]);

    await repo.update(h.id, { name: 'Französisch' });
    expect((await repo.get(h.id))?.name).toBe('Französisch');
    expect(await repo.logsFor(h.id)).toHaveLength(2);

    await repo.setActive(h.id, false);
    expect((await repo.list())[0].active).toBe(false);
    await repo.removeLog(logs[1].id);
    expect(await repo.logsFor(h.id)).toHaveLength(1);
  });
});

describe('Update-Import (backupRepo.applyUpdate)', () => {
  it('ändert nur die enthaltenen Felder, Einträge bleiben, unbekannte ids werden gemeldet', async () => {
    const { createHabitRepo } = await import('./habitRepo');
    const habits = createHabitRepo(db);
    const h = await habits.create({ name: 'Fokus-Fremdsprache', period: 'week', targetCount: 3, unit: 'Minuten', measure: 'count', inputType: 'number', weekdays: [] });
    await habits.logOn(h.id, '2027-01-05', 25);
    const res = await createBackupRepo(db).applyUpdate({
      kind: 'visiongym-update',
      version: 1,
      habits: [{ id: h.id, name: 'Französisch', targetCount: 2, weekdays: [2, 4] }, { id: 'gibt-es-nicht', weekdays: [1] }],
    });
    expect(res).toEqual({ updated: ['Französisch'], missing: ['gibt-es-nicht'] });
    expect(await habits.get(h.id)).toMatchObject({ name: 'Französisch', targetCount: 2, weekdays: [2, 4], unit: 'Minuten', inputType: 'number' });
    expect(await habits.logsFor(h.id)).toHaveLength(1);
  });
});

describe('personal.json v2: nicht überschreibender Import', () => {
  it('eigene Änderungen bleiben, leere Felder werden ergänzt, neue Inhalte (Routinen, Journal, Adhkar, Code) kommen dazu', async () => {
    const repo = createBackupRepo(db);
    const v1 = detectImport({ kind: PERSONAL_KIND, version: 1, habits: [{ id: 'habit-lesen', name: 'Lesen', period: 'week', targetCount: 70, unit: 'Seiten' }], goals: [] }, SCHEMA_VERSION);
    if (v1.kind !== 'personal') throw new Error('v1');
    await repo.importPersonal(v1.file);
    await db.habits.update('habit-lesen', { name: 'Lesen (Sachbuch)', weekdays: [1, 3] }); // in der App geändert

    const v2 = detectImport({
      kind: PERSONAL_KIND,
      version: 2,
      habits: [{ id: 'habit-lesen', name: 'Lesen', period: 'week', targetCount: 70, unit: 'Seiten', weekdays: [1, 2, 3, 4, 5, 6, 7], identity: 'Ich bin ein Leser', miniVersion: '1 Seite' }],
      goals: [],
      routines: [{ id: 'routine-morgen', name: 'Morgenroutine', timeOfDay: 'morning', startDate: '2026-12-07', stages: [{ fromWeek: 1, start: '06:00', end: '06:45' }],
        steps: [{ id: 'rs-1', phase: 'Aktivierung', label: 'Aufstehen ohne Snooze', order: 1 }] }],
      journalTemplates: [{ id: 'morning', title: 'Morning Journal', questions: [{ id: 'q1', text: 'Wofür bin ich dankbar?' }] }],
      adhkar: [{ id: 'dhikr-1', collection: 'morgen', title: 'Ayat al-Kursi', transliteration: 'Allahu la ilaha …', repeat: 1 }],
      settings: { personalCode: { title: 'MY PERSONAL CODE', subtitle: '', principles: ['Ich halte Versprechen.'], motto: '' } },
    }, SCHEMA_VERSION);
    if (v2.kind !== 'personal') throw new Error(v2.kind === 'invalid' ? v2.error : 'v2');
    const res = await repo.importPersonal(v2.file);
    expect(res).toMatchObject({ added: 5, completed: 1, routines: 1, steps: 1, adhkar: 1, settings: 1 });

    const lesen = await db.habits.get('habit-lesen');
    expect(lesen).toMatchObject({ name: 'Lesen (Sachbuch)', weekdays: [1, 3], identity: 'Ich bin ein Leser', miniVersion: '1 Seite' });
    expect(await db.routineSteps.get('rs-1')).toMatchObject({ routineId: 'routine-morgen', active: true, link: null, habitId: null });
    expect(await db.routines.get('routine-morgen')).toMatchObject({ targetPct: 80, active: true });
    expect((await db.settings.get('personalCode'))?.value).toMatchObject({ principles: ['Ich halte Versprechen.'] });
  });
});

describe('Routinen, Journal, Adhkar (Repositories)', () => {
  it('Routine: Schritte abhaken, Aufstehzeit, neuer Schritt ohne Code, verschieben', async () => {
    const { createRoutineRepo } = await import('./routineRepo');
    const repo = createRoutineRepo(db);
    await db.routines.add({ id: 'm', name: 'Morgenroutine', timeOfDay: 'morning', order: 1, targetPct: 80, startDate: '2026-12-07', stages: [], active: true, createdAt: '', updatedAt: '' });
    const a = await repo.createStep('m', { phase: 'Aktivierung', label: 'Aufstehen', details: null, link: null, habitId: null });
    const b = await repo.createStep('m', { phase: 'Aktivierung', label: 'Wasser', details: null, link: null, habitId: null });
    expect([a.order, b.order]).toEqual([1, 2]);
    await repo.setDone('m', '2026-12-07', [a.id]);
    await repo.setDone('m', '2026-12-07', [a.id, b.id]);
    await repo.setWakeTime('m', '2026-12-07', '06:05');
    expect(await repo.logFor('m', '2026-12-07')).toMatchObject({ doneStepIds: [a.id, b.id], wakeTime: '06:05' });
    expect(await db.routineLogs.count()).toBe(1);
    await repo.moveStep(b.id, -1);
    expect((await repo.stepsOf('m')).map((s) => s.label)).toEqual(['Wasser', 'Aufstehen']);
  });

  it('Journal: Eintrag pro Tag und Art ergänzen; Vorlage speichern', async () => {
    const { createJournalRepo } = await import('./journalRepo');
    const repo = createJournalRepo(db);
    await repo.saveEntry('2026-12-07', 'morning', { goals: [{ text: 'Offerte', done: null }], courage: { text: 'Meinung sagen', done: null } });
    await repo.saveEntry('2026-12-07', 'morning', { goals: [{ text: 'Offerte', done: true }] });
    expect(await repo.entryFor('2026-12-07', 'morning')).toMatchObject({ goals: [{ text: 'Offerte', done: true }], courage: { text: 'Meinung sagen' } });
    await repo.saveTemplate('evening', { title: 'Evening Journal', questions: [{ id: 'q1', text: 'Was habe ich gelernt?' }] });
    expect((await repo.getTemplate('evening'))?.questions).toHaveLength(1);
    expect(await repo.scoreDimensions()).toHaveLength(5);
  });

  it('Adhkar: Zähler pro Tag, nie negativ, zurücksetzen', async () => {
    const { createAdhkarRepo } = await import('./adhkarRepo');
    const repo = createAdhkarRepo(db);
    await db.adhkar.add({ id: 'd1', collection: 'schlaf', order: 1, title: 'Subhanallah', transliteration: 'Subhanallah', translation: null, repeat: 33, link: null, createdAt: '', updatedAt: '' });
    for (let i = 0; i < 3; i++) await repo.add('d1', '2026-12-07');
    expect(await repo.add('d1', '2026-12-07', -5)).toBe(0);
    await repo.add('d1', '2026-12-07');
    expect((await repo.countsFor('2026-12-07')).get('d1')).toBe(1);
    expect((await repo.countsFor('2026-12-08')).get('d1')).toBeUndefined();
    await repo.reset('schlaf', '2026-12-07');
    expect((await repo.countsFor('2026-12-07')).size).toBe(0);
  });
});
