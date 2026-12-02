import Dexie, { type EntityTable } from 'dexie';
import type {
  BodyWeight,
  Exercise,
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
import { upgradeHabitV3, upgradePlanDayV2, upgradeWorkoutV2, withDipsMaschine } from './migrations';

/**
 * Aktuelle Schema-Version. Spätere Phasen erhöhen sie und hängen unten eine
 * weitere `this.version(n)` mit Migration an; bestehende Daten bleiben erhalten.
 */
export const SCHEMA_VERSION = 3;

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
  }
}

export const db = new VisionGymDB();
