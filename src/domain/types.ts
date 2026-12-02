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

export type HabitInputType = 'check' | 'number' | 'checkin';
export type HabitMeasure = 'count' | 'sum';

export interface Habit extends Timestamps {
  id: ID;
  name: string;
  period: 'week' | 'month';
  /** Ziel pro Periode: Anzahl Einträge (measure 'count') oder Summe der Werte (measure 'sum'). */
  targetCount: number;
  unit: string | null;
  source: 'manual' | 'workouts';
  active: boolean;
  /** Freigegebene Abweichung (Schema v3): ISO-Wochentage, an denen der Habit fällig ist; leer = jeden Tag. */
  weekdays: Weekday[];
  /** Freigegebene Abweichung (Schema v3): nur abhaken, Wert eingeben oder Check-in (1–10 + Erkenntnis). */
  inputType: HabitInputType;
  /** Freigegebene Abweichung (Schema v3): Ziel und Bilanz zählen Einträge oder summieren Werte. */
  measure: HabitMeasure;
  // --- 1%-Methode (Schema v4) ---
  /** Identität: 'Ich bin jemand, der …' – jeder Eintrag ist eine Stimme dafür. */
  identity: string | null;
  /** Auslöser: wann, wo oder nach welcher Gewohnheit. */
  cue: string | null;
  /** Tageszeit für die Reihenfolge auf 'Heute'. */
  timeOfDay: TimeOfDay | null;
  /** Zwei-Minuten-Version für schwache Tage. */
  miniVersion: string | null;
}

export type TimeOfDay = 'morning' | 'day' | 'evening';

export interface HabitLog extends Timestamps {
  id: ID;
  habitId: ID;
  date: DateStr;
  value: number | null;
  note: string;
  /** Schema v4: nur die Mini-Version erledigt – zählt als Stimme und gegen 'zweimal aussetzen', nicht für Quote und Bilanz. */
  mini: boolean;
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

// ---------------------------------------------------------------------------
// Routinen, Journal, Adhkar (Schema v4)
// ---------------------------------------------------------------------------

/** Einführungsstufe: ab Woche `fromWeek` (1 = erste Woche ab Startdatum) gilt dieses Zeitfenster. */
export interface RoutineStage {
  fromWeek: number;
  start: string; // 'HH:MM'
  end: string; // 'HH:MM'
}

export interface Routine extends Timestamps {
  id: ID;
  name: string;
  timeOfDay: Exclude<TimeOfDay, 'day'>;
  order: number;
  /** Ziel für den Wochenschnitt des Scores, in Prozent (z. B. 80). */
  targetPct: number;
  /** Beginn der Einführung (Woche 1). */
  startDate: DateStr;
  stages: RoutineStage[];
  active: boolean;
}

/** Verknüpfung eines Schritts mit einer anderen Seite der App. */
export type RoutineLink = 'adhkar-morgen' | 'adhkar-schlaf' | 'code' | 'journal-morning' | 'journal-evening';

export interface RoutineStep extends Timestamps {
  id: ID;
  routineId: ID;
  phase: string;
  label: string;
  details: string | null;
  order: number;
  active: boolean;
  link: RoutineLink | null;
  /** Gilt automatisch als erledigt, wenn dieser Habit am Tag eingetragen ist (z. B. Lesen). */
  habitId: ID | null;
}

export interface RoutineLog extends Timestamps {
  id: ID;
  routineId: ID;
  date: DateStr;
  doneStepIds: ID[];
  /** Tatsächliche Aufstehzeit 'HH:MM' (optional, Morgenroutine). */
  wakeTime: string | null;
}

export interface JournalQuestion {
  id: string;
  text: string;
}

export interface JournalTemplate extends Timestamps {
  id: 'morning' | 'evening';
  title: string;
  subtitle: string;
  questions: JournalQuestion[];
}

export interface JournalGoal {
  text: string;
  done: boolean | null;
}

export interface JournalEntry extends Timestamps {
  id: ID;
  date: DateStr;
  kind: 'morning' | 'evening';
  answers: Record<string, string>;
  /** Morgen: drei Tagesziele; abends abgehakt. */
  goals: JournalGoal[];
  /** Morgen: Daily Courage Challenge; abends abgehakt. */
  courage: JournalGoal | null;
  /** Abend: Daily Performance Score, je 1–10 (optional). */
  scores: Record<string, number>;
}

export interface Dhikr extends Timestamps {
  id: ID;
  collection: 'morgen' | 'schlaf';
  order: number;
  title: string;
  transliteration: string;
  translation: string | null;
  repeat: number;
  link: string | null;
}

export interface DhikrCount extends Timestamps {
  id: ID;
  date: DateStr;
  dhikrId: ID;
  count: number;
}

/** Inhalte, die in den Einstellungen (key/value) liegen. */
export interface PersonalCode {
  title: string;
  subtitle: string;
  principles: string[];
  motto: string;
}
