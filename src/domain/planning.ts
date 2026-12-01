import { isInWeek, isoWeekday } from './dates';
import type { DateStr, ID, PlanDay, Workout } from './types';

export type PlanDayReason = 'today' | 'next' | 'catchup';

export interface SuggestedPlanDay {
  planDay: PlanDay;
  reason: PlanDayReason;
}

/** IDs der Trainingstage, die in der Woche von `today` bereits abgeschlossen wurden. */
export function finishedPlanDayIdsInWeek(workouts: Workout[], today: DateStr): Set<ID> {
  return new Set(
    workouts.filter((w) => w.finishedAt && isInWeek(w.date, today)).map((w) => w.planDayId),
  );
}

/**
 * Welche Einheit 'Heute' vorschlägt:
 * 1. Die Einheit des heutigen Wochentags, falls noch offen.
 * 2. Sonst die nächste offene Einheit später in der Woche.
 * 3. Sonst die früheste offene Einheit der Woche (nachholen).
 * 4. Alles erledigt: null.
 */
export function suggestPlanDay(planDays: PlanDay[], today: DateStr, doneIds: Set<ID>): SuggestedPlanDay | null {
  const weekday = isoWeekday(today);
  const open = [...planDays].filter((p) => !doneIds.has(p.id)).sort((a, b) => a.weekday - b.weekday);
  const todays = open.find((p) => p.weekday === weekday);
  if (todays) return { planDay: todays, reason: 'today' };
  const next = open.find((p) => p.weekday > weekday);
  if (next) return { planDay: next, reason: 'next' };
  const catchup = open[0];
  if (catchup) return { planDay: catchup, reason: 'catchup' };
  return null;
}

/** Wochenstand: abgeschlossene Einheiten in der Kalenderwoche gegen geplante Einheiten. */
export function weekProgress(workouts: Workout[], today: DateStr, plannedPerWeek: number): { done: number; planned: number } {
  const done = workouts.filter((w) => w.finishedAt && isInWeek(w.date, today)).length;
  return { done, planned: plannedPerWeek };
}

/** Anzeigename eines Trainingstags, z. B. 'Mo – Torso A'. */
export function planDayLabel(planDay: Pick<PlanDay, 'name' | 'weekday'>): string {
  const short = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'][planDay.weekday - 1];
  return `${short} – ${planDay.name}`;
}
