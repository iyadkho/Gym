// Routinen (Phase 4): Einführungsstufen, Schritte abhaken, Daily Habit Score, Kalenderdatei (.ics).
// Reine Funktionen ohne React und ohne Datenbank.

import { addDays, weekStart } from './dates';
import type { DateStr, HabitLog, Routine, RoutineLog, RoutineStage, RoutineStep } from './types';

type R = Pick<Routine, 'id' | 'name' | 'startDate' | 'stages' | 'active'>;
type S = Pick<RoutineStep, 'id' | 'routineId' | 'active' | 'habitId' | 'phase' | 'label' | 'order'>;
type L = Pick<RoutineLog, 'routineId' | 'date' | 'doneStepIds'>;
type HLog = Pick<HabitLog, 'habitId' | 'date'>;

function daysBetween(from: DateStr, to: DateStr): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** Woche seit Beginn der Einführung: 1 = erste Woche ab Startdatum; vor dem Start 0. */
export function weekSinceStart(startDate: DateStr, date: DateStr): number {
  const d = daysBetween(startDate, date);
  return d < 0 ? 0 : Math.floor(d / 7) + 1;
}

/** Gültige Stufe am Datum (vor dem Start: die erste Stufe). */
export function currentStage(routine: Pick<Routine, 'startDate' | 'stages'>, date: DateStr): RoutineStage | null {
  const stages = [...routine.stages].sort((a, b) => a.fromWeek - b.fromWeek);
  if (stages.length === 0) return null;
  const week = Math.max(1, weekSinceStart(routine.startDate, date));
  return stages.filter((s) => s.fromWeek <= week).pop() ?? stages[0];
}

/** Erster Tag einer Stufe. */
export function stageStartDate(startDate: DateStr, stage: Pick<RoutineStage, 'fromWeek'>): DateStr {
  return addDays(startDate, (stage.fromWeek - 1) * 7);
}

/** Erledigt: abgehakt – oder über den verknüpften Habit am selben Tag eingetragen (z. B. Lesen). */
export function isStepDone(step: Pick<S, 'id' | 'habitId'>, log: Pick<L, 'doneStepIds'> | undefined, habitLogs: HLog[], date: DateStr): boolean {
  if (log?.doneStepIds.includes(step.id)) return true;
  return !!step.habitId && habitLogs.some((l) => l.habitId === step.habitId && l.date === date);
}

/** Ein Tipp auf eine Phase: sind schon alle erledigt → alle abwählen, sonst alle abhaken. */
export function togglePhase(doneStepIds: string[], phaseStepIds: string[]): string[] {
  const allDone = phaseStepIds.every((id) => doneStepIds.includes(id));
  if (allDone) return doneStepIds.filter((id) => !phaseStepIds.includes(id));
  return [...new Set([...doneStepIds, ...phaseStepIds])];
}

export function toggleStep(doneStepIds: string[], stepId: string): string[] {
  return doneStepIds.includes(stepId) ? doneStepIds.filter((id) => id !== stepId) : [...doneStepIds, stepId];
}

/** Schritte einer Routine nach Phasen gruppiert (Reihenfolge nach order). */
export function groupByPhase<T extends Pick<S, 'phase' | 'order'>>(steps: T[]): { phase: string; steps: T[] }[] {
  const groups: { phase: string; steps: T[] }[] = [];
  for (const st of [...steps].sort((a, b) => a.order - b.order)) {
    const last = groups[groups.length - 1];
    if (last && last.phase === st.phase) last.steps.push(st);
    else groups.push({ phase: st.phase, steps: [st] });
  }
  return groups;
}

export interface Score {
  done: number;
  total: number;
  /** Anteil 0..1, oder null wenn es nichts zu zählen gibt. */
  pct: number | null;
}

/** Daily Habit Score: erledigte von allen aktiven Schritten aller aktiven Routinen. */
export function dayScore(routines: R[], steps: S[], logs: L[], habitLogs: HLog[], date: DateStr): Score {
  const active = new Set(routines.filter((r) => r.active).map((r) => r.id));
  const relevant = steps.filter((s) => s.active && active.has(s.routineId));
  const done = relevant.filter((s) =>
    isStepDone(s, logs.find((l) => l.routineId === s.routineId && l.date === date), habitLogs, date),
  ).length;
  return { done, total: relevant.length, pct: relevant.length ? done / relevant.length : null };
}

/**
 * Wochenschnitt des Scores: Durchschnitt der Tagesscores von Montag bis `upTo` (höchstens Sonntag),
 * gezählt ab dem frühesten Start einer aktiven Routine. null, wenn noch kein Tag zählt.
 */
export function weekScore(routines: R[], steps: S[], logs: L[], habitLogs: HLog[], anyDayOfWeek: DateStr, upTo: DateStr): number | null {
  const starts = routines.filter((r) => r.active).map((r) => r.startDate).sort();
  if (starts.length === 0) return null;
  const monday = weekStart(anyDayOfWeek);
  const sunday = addDays(monday, 6);
  const last = upTo < sunday ? upTo : sunday;
  const pcts: number[] = [];
  for (let d = monday > starts[0] ? monday : starts[0]; d <= last; d = addDays(d, 1)) {
    const s = dayScore(routines, steps, logs, habitLogs, d);
    if (s.pct !== null) pcts.push(s.pct);
  }
  return pcts.length ? pcts.reduce((a, b) => a + b, 0) / pcts.length : null;
}

// ---------------------------------------------------------------------------
// Kalenderdatei (.ics) – einmaliger Import, kein Sync
// ---------------------------------------------------------------------------

function icsEscape(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

/** Zeilen nach RFC 5545 auf höchstens 75 Zeichen falten. */
function fold(line: string): string {
  const out: string[] = [];
  let rest = line;
  while (rest.length > 75) {
    out.push(rest.slice(0, 75));
    rest = ` ${rest.slice(75)}`;
  }
  out.push(rest);
  return out.join('\r\n');
}

const compact = (date: DateStr, time: string) => `${date.replace(/-/g, '')}T${time.replace(':', '')}00`;

/**
 * Tägliche Termine pro Routine und Einführungsstufe (lokale Zeit, ohne Zeitzone → nimmt die Zeit des Geräts).
 * Jede Stufe endet am Tag vor der nächsten; die letzte läuft weiter. Beschreibung: Phasen mit Schritten.
 */
export function routinesToIcs(routines: R[], steps: S[], nowStamp: string): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//VisionGym//Routinen//DE', 'CALSCALE:GREGORIAN'];
  for (const r of routines.filter((x) => x.active)) {
    const groups = groupByPhase(steps.filter((s) => s.routineId === r.id && s.active));
    const description = groups.map((g) => `${g.phase}: ${g.steps.map((s) => s.label).join(' · ')}`).join('\n');
    const stages = [...r.stages].sort((a, b) => a.fromWeek - b.fromWeek);
    stages.forEach((stage, i) => {
      const from = stageStartDate(r.startDate, stage);
      const next = stages[i + 1];
      const rrule = next ? `RRULE:FREQ=DAILY;UNTIL=${compact(addDays(stageStartDate(r.startDate, next), -1), '23:59')}` : 'RRULE:FREQ=DAILY';
      lines.push(
        'BEGIN:VEVENT',
        `UID:${r.id}-stufe-${stage.fromWeek}@visiongym`,
        `DTSTAMP:${nowStamp}`,
        `DTSTART:${compact(from, stage.start)}`,
        `DTEND:${compact(from, stage.end)}`,
        rrule,
        fold(`SUMMARY:${icsEscape(r.name)}`),
        fold(`DESCRIPTION:${icsEscape(description)}`),
        'END:VEVENT',
      );
    });
  }
  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}
