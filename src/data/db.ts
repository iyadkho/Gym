import Dexie, { type EntityTable } from 'dexie';
import type {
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

/**
 * Aktuelle Schema-Version. Spätere Phasen erhöhen sie und hängen unten eine
 * weitere `this.version(n)` mit Migration an; bestehende Daten bleiben erhalten.
 */
export const SCHEMA_VERSION = 1;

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
  }
}

export const db = new VisionGymDB();
