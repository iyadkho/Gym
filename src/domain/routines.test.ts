import { describe, expect, it } from 'vitest';
import { courageSuggestion, performanceAverage, principleOfDay } from './journal';
import {
  currentStage,
  dayScore,
  groupByPhase,
  isStepDone,
  routinesToIcs,
  stageStartDate,
  togglePhase,
  toggleStep,
  weekScore,
  weekSinceStart,
} from './routines';

// Einführung ab Montag, 7.12.2026
const STAGES = [
  { fromWeek: 1, start: '06:00', end: '06:45' },
  { fromWeek: 3, start: '05:45', end: '06:30' },
  { fromWeek: 5, start: '05:30', end: '06:15' },
];
const MORNING = { id: 'm', name: 'Morgenroutine', startDate: '2026-12-07', stages: STAGES, active: true };
const EVENING = { id: 'e', name: 'Abendroutine', startDate: '2026-12-07', stages: [{ fromWeek: 1, start: '20:55', end: '22:00' }], active: true };
const step = (id: string, routineId: string, phase: string, order: number, habitId: string | null = null) => ({
  id, routineId, phase, label: id, order, active: true, habitId,
});
// Morgen: 3 Schritte in 2 Phasen; Abend: 2 Schritte, einer mit Habit 'Lesen' verknüpft → 5 Punkte
const STEPS = [
  step('m1', 'm', 'Aktivierung', 1), step('m2', 'm', 'Aktivierung', 2), step('m3', 'm', 'Mindset', 3),
  step('e1', 'e', 'Organisation', 1), step('e2', 'e', 'Lesen', 2, 'habit-lesen'),
];

describe('Einführung in Stufen', () => {
  it('Woche seit Start', () => {
    expect(weekSinceStart('2026-12-07', '2026-12-06')).toBe(0);
    expect(weekSinceStart('2026-12-07', '2026-12-07')).toBe(1);
    expect(weekSinceStart('2026-12-07', '2026-12-20')).toBe(2);
    expect(weekSinceStart('2026-12-07', '2026-12-21')).toBe(3);
  });

  it('Woche 1–2: 06:00, Woche 3–4: 05:45, ab Woche 5: 05:30; vor dem Start die erste Stufe', () => {
    expect(currentStage(MORNING, '2026-12-01')?.start).toBe('06:00');
    expect(currentStage(MORNING, '2026-12-20')?.start).toBe('06:00');
    expect(currentStage(MORNING, '2026-12-21')?.start).toBe('05:45');
    expect(currentStage(MORNING, '2027-01-04')?.start).toBe('05:30');
    expect(currentStage(MORNING, '2027-06-01')?.start).toBe('05:30');
    expect(stageStartDate('2026-12-07', { fromWeek: 3 })).toBe('2026-12-21');
  });
});

describe('Abhaken', () => {
  it('Phase mit einem Tipp: alles an, nochmal: alles aus; teilweise → alles an', () => {
    expect(togglePhase([], ['m1', 'm2']).sort()).toEqual(['m1', 'm2']);
    expect(togglePhase(['m1', 'm2', 'm3'], ['m1', 'm2'])).toEqual(['m3']);
    expect(togglePhase(['m1'], ['m1', 'm2']).sort()).toEqual(['m1', 'm2']);
    expect(toggleStep(['m1', 'm2'], 'm2')).toEqual(['m1']);
  });

  it('verknüpfter Schritt ist erledigt, sobald der Habit am Tag eingetragen ist', () => {
    expect(isStepDone(STEPS[4], undefined, [{ habitId: 'habit-lesen', date: '2026-12-07' }], '2026-12-07')).toBe(true);
    expect(isStepDone(STEPS[4], undefined, [{ habitId: 'habit-lesen', date: '2026-12-06' }], '2026-12-07')).toBe(false);
  });

  it('groupByPhase', () => {
    expect(groupByPhase(STEPS.filter((s) => s.routineId === 'm')).map((g) => [g.phase, g.steps.length])).toEqual([['Aktivierung', 2], ['Mindset', 1]]);
  });
});

describe('Handrechnung Daily Habit Score', () => {
  const logs = [
    { routineId: 'm', date: '2026-12-07', doneStepIds: ['m1', 'm2', 'm3'] }, // Mo: 3 + e1 = 4 von 5
    { routineId: 'e', date: '2026-12-07', doneStepIds: ['e1'] },
    { routineId: 'm', date: '2026-12-08', doneStepIds: ['m1'] }, // Di: 1 + Lesen = 2 von 5
  ];
  const habitLogs = [{ habitId: 'habit-lesen', date: '2026-12-08' }];

  it('Mo 4/5 = 80 %, Di 2/5 = 40 %, Mi 0/5', () => {
    expect(dayScore([MORNING, EVENING], STEPS, logs, habitLogs, '2026-12-07')).toEqual({ done: 4, total: 5, pct: 0.8 });
    expect(dayScore([MORNING, EVENING], STEPS, logs, habitLogs, '2026-12-08')).toEqual({ done: 2, total: 5, pct: 0.4 });
    expect(dayScore([MORNING, EVENING], STEPS, logs, habitLogs, '2026-12-09').pct).toBe(0);
  });

  it('Wochenschnitt bis Dienstag (80 + 40) / 2 = 60 %, bis Mittwoch (80 + 40 + 0) / 3 = 40 %', () => {
    expect(weekScore([MORNING, EVENING], STEPS, logs, habitLogs, '2026-12-07', '2026-12-08')).toBeCloseTo(0.6, 10);
    expect(weekScore([MORNING, EVENING], STEPS, logs, habitLogs, '2026-12-07', '2026-12-09')).toBeCloseTo(0.4, 10);
  });

  it('vor dem Start zählt nichts; pausierte Routine zählt nicht', () => {
    expect(weekScore([MORNING, EVENING], STEPS, logs, habitLogs, '2026-11-30', '2026-12-06')).toBeNull();
    expect(dayScore([MORNING, { ...EVENING, active: false }], STEPS, logs, habitLogs, '2026-12-07')).toEqual({ done: 3, total: 3, pct: 1 });
  });
});

describe('Kalenderdatei (.ics)', () => {
  const ics = routinesToIcs([MORNING], STEPS, '20261202T120000Z');
  it('eine Serie pro Stufe, mit Ende vor der nächsten Stufe', () => {
    expect(ics).toContain('DTSTART:20261207T060000');
    expect(ics).toContain('RRULE:FREQ=DAILY;UNTIL=20261220T235900');
    expect(ics).toContain('DTSTART:20261221T054500');
    expect(ics).toContain('DTSTART:20270104T053000');
    expect((ics.match(/BEGIN:VEVENT/g) ?? []).length).toBe(3);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });
  it('Beschreibung mit Phasen; Sonderzeichen maskiert; Zeilen höchstens 75 Zeichen', () => {
    expect(ics).toContain('Aktivierung: m1 · m2\\nMindset: m3');
    expect(ics.split('\r\n').every((l) => l.length <= 75)).toBe(true);
  });
});

describe('Journal', () => {
  const DIMS = ['Disziplin', 'Produktivität', 'Emotionale Kontrolle', 'Gesundheit & Pflege', 'Spiritualität'];
  it('Tagesbewertung: Durchschnitt der gesetzten Werte (7 + 6 + 8) / 3 = 7', () => {
    expect(performanceAverage({ Disziplin: 7, Produktivität: 6, Spiritualität: 8 }, DIMS)).toBe(7);
    expect(performanceAverage({}, DIMS)).toBeNull();
    expect(performanceAverage({ Disziplin: 11 }, DIMS)).toBeNull();
  });
  it('Courage-Vorschlag nach Wochentag, Grundsatz des Tages reihum', () => {
    const list = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
    expect(courageSuggestion(list, '2026-12-09')).toBe('Mi');
    expect(principleOfDay(['a', 'b', 'c'], '2026-01-01')).toBe(0);
    expect(principleOfDay(['a', 'b', 'c'], '2026-01-05')).toBe(1);
    expect(principleOfDay([], '2026-01-05')).toBe(-1);
  });
});
