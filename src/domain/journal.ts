// Journal und Personal Code (Phase 4). Reine Funktionen.

import { isoWeekday } from './dates';
import type { DateStr } from './types';

/** Daily Performance Score: Durchschnitt der gesetzten Werte (1–10); null wenn keiner gesetzt ist. */
export function performanceAverage(scores: Record<string, number>, dimensions: string[]): number | null {
  const vals = dimensions.map((d) => scores[d]).filter((v): v is number => typeof v === 'number' && v >= 1 && v <= 10);
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
}

/** Vorschlag für die Daily Courage Challenge aus der Liste Mo–So. */
export function courageSuggestion(list: string[], date: DateStr): string | null {
  return list[isoWeekday(date) - 1] ?? null;
}

/** Grundsatz des Tages: reihum nach Tag des Jahres. */
export function principleOfDay(principles: string[], date: DateStr): number {
  if (principles.length === 0) return -1;
  const [y, m, d] = date.split('-').map(Number);
  const dayOfYear = Math.floor((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 86_400_000);
  return dayOfYear % principles.length;
}
