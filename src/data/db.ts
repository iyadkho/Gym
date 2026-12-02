import Dexie, { type EntityTable } from 'dexie';
import type {
  BodyWeight,
  Dhikr,
  DhikrCount,
  Exercise,
  JournalEntry,
  JournalTemplate,
  Routine,
  RoutineLog,
  RoutineStep,
  Goal,
  GoalMeasurement,
  Habit,
  HabitLog,
  PlanDay,
  PlanItem,
  SetLog,
  Setting,
  Workout,
} from '../domain/types';
import { upgradeHabitLogV4, upgradeHabitV3, upgradeHabitV4, upgradePlanDayV2, upgradeWorkoutV2, withDipsMaschine } from './migrations';

/**
 * Aktuelle Schema-Version. Spätere Phasen erhöhen sie und hängen unten eine
 * weitere `this.version(n)` mit Migration an; bestehende Daten bleiben erhalten.
 */
export const SCHEMA_VERSION = 4;

export const DB_NAME = 'visiongym';

export class VisionGymDB extends Dexie {
  exercises!: EntityTable<Exercise, 'id'>;
  planDays!: EntityTable<PlanDay, 'id'>;
  planItems!: EntityTable<PlanItem, 'id'>;
  workouts!: EntityTable<Workout, 'id'>;
  setLogs!: EntityTable<SetLog, 'id'>;
  habits!: EntityTable<Habit, 'id'>;
  habitLogs!: EntityTable<HabitLog, 'id'>;
  goals!: EntityTable<Goal, 'id'>;
  goalMeasurements!: EntityTable<GoalMeasurement, 'id'>;
  settings!: EntityTable<Setting, 'key'>;
  bodyWeights!: EntityTable<BodyWeight, 'id'>;
  routines!: EntityTable<Routine, 'id'>;
  routineSteps!: EntityTable<RoutineStep, 'id'>;
  routineLogs!: EntityTable<RoutineLog, 'id'>;
  journalTemplates!: EntityTable<JournalTemplate, 'id'>;
  journalEntries!: EntityTable<JournalEntry, 'id'>;
  adhkar!: EntityTable<Dhikr, 'id'>;
  adhkarCounts!: EntityTable<DhikrCount, 'id'>;

  constructor(name = DB_NAME) {
    super(name);
    // Nur indizierte Felder stehen hier; alle anderen Felder werden trotzdem gespeichert.
    this.version(1).stores({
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

    // v2 (Phase 2): Körpergewicht, Varianten pro Einheit, entfernbare Trainingstage, 'Dips Maschine'.
    this.version(2)
      .stores({ bodyWeights: 'id, date' })
      .upgrade(async (tx) => {
        await tx.table('planDays').toCollection().modify((d: Record<string, unknown>) => {
          Object.assign(d, upgradePlanDayV2(d));
        });
        await tx.table('workouts').toCollection().modify((w: Record<string, unknown>) => {
          Object.assign(w, upgradeWorkoutV2(w));
        });
        const exercises = tx.table('exercises');
        const all = (await exercises.toArray()) as Record<string, unknown>[];
        const upgraded = withDipsMaschine(all);
        if (upgraded.length > all.length) await exercises.add(upgraded[upgraded.length - 1]);
      });

    // v3 (Phase 3): Habits mit Wochentagen, Eingabeart und Messgrösse.
    this.version(3)
      .stores({})
      .upgrade(async (tx) => {
        await tx.table('habits').toCollection().modify((h: Record<string, unknown>) => {
          Object.assign(h, upgradeHabitV3(h));
        });
      });

    // v4 (Phase 4): 1%-Methode bei Habits, Routinen, Journal, Adhkar.
    this.version(4)
      .stores({
        routines: 'id',
        routineSteps: 'id, routineId',
        routineLogs: 'id, routineId, date',
        journalTemplates: 'id',
        journalEntries: 'id, date, kind',
        adhkar: 'id, collection',
        adhkarCounts: 'id, date, dhikrId',
      })
      .upgrade(async (tx) => {
        await tx.table('habits').toCollection().modify((h: Record<string, unknown>) => {
          Object.assign(h, upgradeHabitV4(h));
        });
        await tx.table('habitLogs').toCollection().modify((l: Record<string, unknown>) => {
          Object.assign(l, upgradeHabitLogV4(l));
        });
      });
  }
}

export const db = new VisionGymDB();
