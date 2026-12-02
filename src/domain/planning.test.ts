import { describe, expect, it } from 'vitest';
import { finishedPlanDayIdsInWeek, planDayLabel, suggestPlanDay, weekProgress } from './planning';
import type { PlanDay, Weekday, Workout } from './types';

const ts = { createdAt: '', updatedAt: '' };
const day = (id: string, weekday: Weekday, name: string): PlanDay => ({ id, weekday, name, focus: '', active: true, ...ts });
const plan = [day('mo', 1, 'Torso A'), day('di', 2, 'Limbs A'), day('do', 4, 'Torso B'), day('fr', 5, 'Limbs B')];

const workout = (planDayId: string, date: string, finished = true): Workout => ({
  id: `${planDayId}-${date}`, planDayId, date, startedAt: `${date}T08:00:00Z`,
  finishedAt: finished ? `${date}T09:00:00Z` : null, note: '', exerciseSwaps: {}, ...ts,
});

// Woche vom 30.11.2026 (Mo) bis 6.12.2026 (So)
describe('suggestPlanDay', () => {
  it('am Plan-Tag dessen Einheit', () => {
    expect(suggestPlanDay(plan, '2026-11-30', new Set())).toEqual({ planDay: plan[0], reason: 'today' });
    expect(suggestPlanDay(plan, '2026-12-01', new Set())?.planDay.id).toBe('di');
  });

  it('am Ruhetag (Mittwoch) die nächste offene Einheit', () => {
    expect(suggestPlanDay(plan, '2026-12-02', new Set())).toEqual({ planDay: plan[2], reason: 'next' });
  });

  it('heutige Einheit schon erledigt: nächste offene', () => {
    expect(suggestPlanDay(plan, '2026-12-03', new Set(['do']))?.planDay.id).toBe('fr');
  });

  it('am Wochenende: verpasste Einheit nachholen', () => {
    expect(suggestPlanDay(plan, '2026-12-05', new Set(['mo', 'di', 'do']))).toEqual({ planDay: plan[3], reason: 'catchup' });
  });

  it('alles erledigt: null', () => {
    expect(suggestPlanDay(plan, '2026-12-05', new Set(['mo', 'di', 'do', 'fr']))).toBeNull();
  });
});

describe('Wochenstand', () => {
  const workouts = [
    workout('mo', '2026-11-30'),
    workout('di', '2026-12-01'),
    workout('do', '2026-12-03', false), // läuft noch, zählt nicht
    workout('fr', '2026-11-27'), // Vorwoche
  ];

  it('zählt nur abgeschlossene Einheiten der aktuellen Kalenderwoche', () => {
    expect(weekProgress(workouts, '2026-12-03', 4)).toEqual({ done: 2, planned: 4 });
  });

  it('am Sonntag zählt die Woche ab Montag', () => {
    expect(weekProgress(workouts, '2026-12-06', 4).done).toBe(2);
  });

  it('neue Woche beginnt bei 0', () => {
    expect(weekProgress(workouts, '2026-12-07', 4).done).toBe(0);
  });

  it('finishedPlanDayIdsInWeek', () => {
    expect([...finishedPlanDayIdsInWeek(workouts, '2026-12-03')].sort()).toEqual(['di', 'mo']);
  });
});

describe('planDayLabel', () => {
  it('Wochentag-Kürzel und Name', () => {
    expect(planDayLabel(plan[0])).toBe('Mo – Torso A');
  });
});
