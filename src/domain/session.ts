import type { Exercise, ID, PlanItem, SetLog } from './types';

/** Pause nach einem Satz im Supersatz, wenn das Paar durch ist (Spec: 75 Sekunden). */
export const SUPERSET_REST_SECONDS = 75;

/** Ein abzuarbeitender Satz in der Trainingsreihenfolge. */
export interface SessionStep {
  planItemId: ID;
  exerciseId: ID;
  setNumber: number;
  supersetGroup: string | null;
  /** Position im Supersatz (0 = A, 1 = B, …); bei normalen Übungen 0. */
  supersetIndex: number;
  /** Anzahl Übungen im Supersatz; bei normalen Übungen 1. */
  supersetSize: number;
  /** Nummer des Blocks im Plan (1, 2, 3 …) – wie die Spalte 'Nr.' im Trainingsplan. */
  blockNumber: number;
}

/** Ein Block ist entweder eine einzelne Übung oder ein Supersatz-Paar. */
export interface SessionBlock {
  supersetGroup: string | null;
  items: PlanItem[];
}

/** Gruppiert die Planpositionen (nach order) in Blöcke; aufeinanderfolgende Positionen mit gleicher supersetGroup bilden einen Supersatz. */
export function buildBlocks(items: PlanItem[]): SessionBlock[] {
  const sorted = [...items].sort((a, b) => a.order - b.order);
  const blocks: SessionBlock[] = [];
  for (const item of sorted) {
    const last = blocks[blocks.length - 1];
    if (item.supersetGroup && last && last.supersetGroup === item.supersetGroup) {
      last.items.push(item);
    } else {
      blocks.push({ supersetGroup: item.supersetGroup, items: [item] });
    }
  }
  return blocks;
}

/**
 * Reihenfolge aller Sätze einer Einheit.
 * Normale Übung: Satz 1, 2, … Supersatz: A1, B1, A2, B2, …
 * extraSets: zusätzlich angehängte Sätze pro planItemId.
 */
export function buildSteps(items: PlanItem[], extraSets: Record<ID, number> = {}): SessionStep[] {
  const steps: SessionStep[] = [];
  buildBlocks(items).forEach((block, blockIdx) => {
    const size = block.items.length;
    const setsOf = (it: PlanItem) => it.sets + (extraSets[it.id] ?? 0);
    const maxSets = Math.max(...block.items.map(setsOf));
    for (let set = 1; set <= maxSets; set++) {
      block.items.forEach((it, idx) => {
        if (set <= setsOf(it)) {
          steps.push({
            planItemId: it.id,
            exerciseId: it.exerciseId,
            setNumber: set,
            supersetGroup: block.supersetGroup,
            supersetIndex: size > 1 ? idx : 0,
            supersetSize: size,
            blockNumber: blockIdx + 1,
          });
        }
      });
    }
  });
  return steps;
}

/**
 * Pausentimer nach einem gespeicherten Satz (Spec: Logik/Pausentimer).
 * - Normale Übung: restSeconds der Übung.
 * - Supersatz: nach A keine Pause (direkt weiter zu B), nach dem letzten Satz des Paars 75 Sekunden.
 * Rückgabe 0 = kein Timer.
 */
export function restSecondsAfter(step: SessionStep, exercise: Pick<Exercise, 'restSeconds'>): number {
  if (step.supersetSize > 1) {
    return step.supersetIndex === step.supersetSize - 1 ? SUPERSET_REST_SECONDS : 0;
  }
  return exercise.restSeconds;
}

export function isStepLogged(step: SessionStep, logs: Pick<SetLog, 'exerciseId' | 'setNumber'>[]): boolean {
  return logs.some((l) => l.exerciseId === step.exerciseId && l.setNumber === step.setNumber);
}

/** Erster noch nicht geloggter und nicht übersprungener Satz, oder null wenn alles erledigt ist. */
export function nextOpenStep(
  steps: SessionStep[],
  logs: Pick<SetLog, 'exerciseId' | 'setNumber'>[],
  skipped: Set<string> = new Set(),
): SessionStep | null {
  return steps.find((s) => !isStepLogged(s, logs) && !skipped.has(stepKey(s))) ?? null;
}

export function stepKey(step: Pick<SessionStep, 'exerciseId' | 'setNumber'>): string {
  return `${step.exerciseId}#${step.setNumber}`;
}

/** Verbleibende ganze Sekunden bis endsAt (ms), nie negativ. */
export function remainingSeconds(endsAtMs: number, nowMs: number): number {
  return Math.max(0, Math.ceil((endsAtMs - nowMs) / 1000));
}

/** '2:05' */
export function formatSeconds(total: number): string {
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/** Superset-Bezeichnung wie im Plan: '1A', '1B' (Blocknummer + Buchstabe). */
export function supersetLabel(step: Pick<SessionStep, 'supersetIndex' | 'supersetSize' | 'blockNumber'>): string | null {
  if (step.supersetSize < 2) return null;
  return `${step.blockNumber}${String.fromCharCode(65 + step.supersetIndex)}`;
}

/** Bezeichnung einer Position: '1A' im Supersatz, sonst die Blocknummer ('2'). */
export function positionLabel(step: Pick<SessionStep, 'supersetIndex' | 'supersetSize' | 'blockNumber'>): string {
  return supersetLabel(step) ?? String(step.blockNumber);
}
