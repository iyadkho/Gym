// Reine Typen des Datenmodells (siehe docs/spec.md, Abschnitt Datenmodell).
// Keine Abhängigkeit zu React oder Dexie.

export type ID = string;

/** Datum als 'JJJJ-MM-TT' in der Zeitzone Europe/Zurich. */
export type DateStr = string;

/** Zeitpunkt als ISO-8601-String (UTC). */
export type IsoTime = string;

export interface Timestamps {
  createdAt: IsoTime;
  updatedAt: IsoTime;
}

export interface Exercise extends Timestamps {
  id: ID;
  name: string;
  muscleGroup: string;
  repMin: number;
  repMax: number;
  restSeconds: number;
  active: boolean;
  /** Freigegebene Abweichung: Gewicht ist Unterstützung (weniger ist besser). */
  assisted: boolean;
}

/** ISO-Wochentag: 1 = Montag … 7 = Sonntag. */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export interface PlanDay extends Timestamps {
  id: ID;
  name: string;
  weekday: Weekday;
  focus: string;
  /** Freigegebene Abweichung (Schema v2): entfernte Tage bleiben für den Verlauf erhalten. */
  active: boolean;
}

export interface PlanItem extends Timestamps {
  id: ID;
  planDayId: ID;
  exerciseId: ID;
  order: number;
  sets: number;
  /** Gleicher Wert = gleicher Supersatz (z. B. '1' für 1A/1B). null = kein Supersatz. */
  supersetGroup: string | null;
}

export interface Workout extends Timestamps {
  id: ID;
  date: DateStr;
  planDayId: ID;
  startedAt: IsoTime;
  finishedAt: IsoTime | null;
  note: string;
  /** Freigegebene Abweichung (Schema v2): Variante pro Planposition, z. B. { planItemId: 'ex-dips-maschine' }. */
  exerciseSwaps: Record<ID, ID>;
}

export interface SetLog extends Timestamps {
  id: ID;
  workoutId: ID;
  exerciseId: ID;
  setNumber: number;
  weightKg: number;
  reps: number;
  rir: number | null;
}

export interface Habit extends Timestamps {
  id: ID;
  name: string;
  period: 'week' | 'month';
  targetCount: number;
  unit: string | null;
  source: 'manual' | 'workouts';
  active: boolean;
}

export interface HabitLog extends Timestamps {
  id: ID;
  habitId: ID;
  date: DateStr;
  value: number | null;
  note: string;
}

export interface GoalMilestone {
  year: number;
  value: number;
}

export interface Goal extends Timestamps {
  id: ID;
  title: string;
  area: string;
  type: 'number' | 'boolean' | 'milestone';
  unit: string | null;
  startValue: number | null;
  targetValue: number | null;
  stretchValue: number | null;
  deadline: DateStr;
  status: 'active' | 'achieved' | 'archived';
  /** Freigegebene Abweichung: Zwischenziele am selben Ziel (z. B. Einkommen 2028/2029). */
  milestones: GoalMilestone[];
}

export interface GoalMeasurement extends Timestamps {
  id: ID;
  goalId: ID;
  date: DateStr;
  value: number;
}

/** Freigegebene Ergänzung (Schema v2): Körpergewicht. */
export interface BodyWeight extends Timestamps {
  id: ID;
  date: DateStr;
  weightKg: number;
}

export interface Setting extends Timestamps {
  key: string;
  value: unknown;
}
