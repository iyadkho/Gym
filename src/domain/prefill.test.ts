import { describe, expect, it } from 'vitest';
import { formatKg, parseBodyWeight, parseKg, prefillSet, stepReps, stepWeight, WEIGHT_STEP_KG } from './prefill';

const ex = { repMin: 6 };
const log = (setNumber: number, weightKg: number, reps: number) => ({ setNumber, weightKg, reps });

describe('prefillSet – Werte vom letzten Mal', () => {
  it('gleicher Satz aus der letzten Einheit', () => {
    const prev = [log(1, 50, 8), log(2, 47.5, 9)];
    expect(prefillSet(ex, 2, prev, [])).toEqual({ weightKg: 47.5, reps: 9 });
  });

  it('mehr Sätze als letztes Mal: letzter Satz der letzten Einheit', () => {
    const prev = [log(1, 50, 8), log(2, 47.5, 9)];
    expect(prefillSet(ex, 3, prev, [])).toEqual({ weightKg: 47.5, reps: 9 });
  });

  it('erstes Mal: voriger Satz der laufenden Einheit', () => {
    expect(prefillSet(ex, 2, [], [log(1, 40, 10)])).toEqual({ weightKg: 40, reps: 10 });
  });

  it('erstes Mal, erster Satz: 0 kg und repMin', () => {
    expect(prefillSet(ex, 1, [], [])).toEqual({ weightKg: 0, reps: 6 });
  });
});

describe('Gewichtstasten', () => {
  it('±2,5 kg', () => {
    expect(WEIGHT_STEP_KG).toBe(2.5);
    expect(stepWeight(50, WEIGHT_STEP_KG)).toBe(52.5);
    expect(stepWeight(50, -WEIGHT_STEP_KG)).toBe(47.5);
  });

  it('nie unter 0', () => {
    expect(stepWeight(1, -WEIGHT_STEP_KG)).toBe(0);
  });

  it('keine Gleitkomma-Reste', () => {
    let w = 0;
    for (let i = 0; i < 7; i++) w = stepWeight(w, 2.5);
    expect(w).toBe(17.5);
  });

  it('Wiederholungen nie negativ', () => {
    expect(stepReps(0, -1)).toBe(0);
    expect(stepReps(8, 1)).toBe(9);
  });
});

describe('kg formatieren und lesen', () => {
  it('formatKg mit Komma', () => {
    expect(formatKg(52.5)).toBe('52,5');
    expect(formatKg(50)).toBe('50');
    expect(formatKg(31.25)).toBe('31,25');
  });

  it('parseKg', () => {
    expect(parseKg('52,5')).toBe(52.5);
    expect(parseKg('52.5')).toBe(52.5);
    expect(parseKg('abc')).toBeNull();
    expect(parseKg('-5')).toBeNull();
    expect(parseKg('')).toBeNull();
  });

  it('Trainingsgewicht auf 0,25 kg, Körpergewicht auf 0,1 kg genau', () => {
    expect(parseKg('31,3')).toBe(31.25);
    expect(parseBodyWeight('78,6')).toBe(78.6);
    expect(parseBodyWeight('79,3')).toBe(79.3);
    expect(parseBodyWeight('80')).toBe(80);
    expect(parseBodyWeight('79,34')).toBe(79.3);
    expect(formatKg(parseBodyWeight('78,6')!)).toBe('78,6');
  });
});
