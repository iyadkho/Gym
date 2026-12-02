import { describe, expect, it } from 'vitest';
import {
  buildSteps,
  formatSeconds,
  nextOpenStep,
  remainingSeconds,
  restSecondsAfter,
  stepKey,
  positionLabel,
  supersetLabel,
  SUPERSET_REST_SECONDS,
} from './session';
import type { PlanItem } from './types';

const ts = { createdAt: '', updatedAt: '' };
const item = (id: string, exerciseId: string, order: number, sets: number, supersetGroup: string | null = null): PlanItem => ({
  id, planDayId: 'd', exerciseId, order, sets, supersetGroup, ...ts,
});

// Ausschnitt Di – Limbs A: 1A/1B Supersatz, 2 Beinpresse, 3A/3B Supersatz
const limbsA = [
  item('i1', 'preacher', 1, 2, '1'),
  item('i2', 'ohte', 2, 2, '1'),
  item('i3', 'beinpresse', 3, 2),
  item('i4', 'hammer', 4, 2, '3'),
  item('i5', 'pushdown', 5, 2, '3'),
];

describe('buildSteps', () => {
  it('Supersätze abwechselnd A1, B1, A2, B2, normale Übungen der Reihe nach', () => {
    const order = buildSteps(limbsA).map((s) => `${s.exerciseId}${s.setNumber}`);
    expect(order).toEqual([
      'preacher1', 'ohte1', 'preacher2', 'ohte2',
      'beinpresse1', 'beinpresse2',
      'hammer1', 'pushdown1', 'hammer2', 'pushdown2',
    ]);
  });

  it('hält sich an order, auch wenn die Liste unsortiert ist', () => {
    const shuffled = [limbsA[2], limbsA[0], limbsA[4], limbsA[1], limbsA[3]];
    expect(buildSteps(shuffled).map((s) => s.exerciseId)[0]).toBe('preacher');
  });

  it('Zusatzsätze werden angehängt', () => {
    const steps = buildSteps([item('a', 'x', 1, 2)], { a: 1 });
    expect(steps.map((s) => s.setNumber)).toEqual([1, 2, 3]);
  });

  it('Montag – Torso A hat 17 Sätze', () => {
    const torsoA = [2, 2, 2, 2, 2, 2, 3, 2].map((sets, i) => item(`m${i}`, `e${i}`, i + 1, sets));
    expect(buildSteps(torsoA)).toHaveLength(17);
  });
});

describe('Pausentimer (restSecondsAfter)', () => {
  const steps = buildSteps(limbsA);
  const find = (ex: string, set: number) => steps.find((s) => s.exerciseId === ex && s.setNumber === set)!;

  it('normale Übung: restSeconds der Übung', () => {
    expect(restSecondsAfter(find('beinpresse', 1), { restSeconds: 180 })).toBe(180);
    expect(restSecondsAfter(find('beinpresse', 2), { restSeconds: 120 })).toBe(120);
  });

  it('Supersatz: nach A keine Pause, nach B 75 Sekunden', () => {
    expect(restSecondsAfter(find('preacher', 1), { restSeconds: 120 })).toBe(0);
    expect(restSecondsAfter(find('ohte', 1), { restSeconds: 120 })).toBe(SUPERSET_REST_SECONDS);
    expect(SUPERSET_REST_SECONDS).toBe(75);
  });

  it('Supersatz ignoriert restSeconds der Übung', () => {
    expect(restSecondsAfter(find('pushdown', 2), { restSeconds: 999 })).toBe(75);
  });
});

describe('nextOpenStep', () => {
  const steps = buildSteps(limbsA);

  it('erster offener Satz', () => {
    const logs = [{ exerciseId: 'preacher', setNumber: 1 }];
    expect(stepKey(nextOpenStep(steps, logs)!)).toBe('ohte#1');
  });

  it('überspringt übersprungene Sätze', () => {
    const skipped = new Set(['preacher#1', 'ohte#1']);
    expect(stepKey(nextOpenStep(steps, [], skipped)!)).toBe('preacher#2');
  });

  it('null, wenn alles erledigt ist', () => {
    const logs = steps.map((s) => ({ exerciseId: s.exerciseId, setNumber: s.setNumber }));
    expect(nextOpenStep(steps, logs)).toBeNull();
  });
});

describe('Timer-Anzeige', () => {
  it('remainingSeconds rundet auf und wird nie negativ', () => {
    expect(remainingSeconds(10_000, 0)).toBe(10);
    expect(remainingSeconds(10_000, 9_001)).toBe(1);
    expect(remainingSeconds(10_000, 12_000)).toBe(0);
  });

  it('formatSeconds', () => {
    expect(formatSeconds(180)).toBe('3:00');
    expect(formatSeconds(75)).toBe('1:15');
    expect(formatSeconds(5)).toBe('0:05');
  });

  it('supersetLabel', () => {
    const steps = buildSteps(limbsA);
    expect(supersetLabel(steps[0])).toBe('1A');
    expect(supersetLabel(steps[1])).toBe('1B');
    expect(supersetLabel(steps[4])).toBeNull();
    expect(positionLabel(steps[4])).toBe('2');
    expect(positionLabel(steps[6])).toBe('3A'); // Hammercurls
  });

  it('Bezeichnung folgt der Position, nicht dem gespeicherten Gruppennamen', () => {
    const items = [item('x', 'a', 1, 1), item('y', 'b', 2, 1, 'irgendwas'), item('z', 'c', 3, 1, 'irgendwas')];
    expect(buildSteps(items).map(positionLabel)).toEqual(['1', '2A', '2B']);
  });
});
