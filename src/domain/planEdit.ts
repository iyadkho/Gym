// Reine Funktionen für den Plan-Editor. Sie liefern die neue, vollständige Liste der
// Planpositionen eines Tages; die Datenschicht speichert nur die geänderten Zeilen.

import type { ID, PlanItem } from './types';

type Item = Pick<PlanItem, 'id' | 'order' | 'supersetGroup'>;

/**
 * Reihenfolge 1..n vergeben und kaputte Supersätze auflösen:
 * Eine Gruppe gilt nur, wenn ihre Mitglieder direkt aufeinander folgen und es mindestens zwei sind.
 */
export function normalizeItems<T extends Item>(items: T[]): T[] {
  const sorted = [...items].sort((a, b) => a.order - b.order).map((it, i) => ({ ...it, order: i + 1 }));
  const valid = new Set<string>();
  let i = 0;
  while (i < sorted.length) {
    const g = sorted[i].supersetGroup;
    let j = i + 1;
    if (g) {
      while (j < sorted.length && sorted[j].supersetGroup === g) j++;
      // Gleiche Gruppe weiter hinten noch einmal? Dann ist sie nicht zusammenhängend.
      const elsewhere = sorted.slice(j).some((x) => x.supersetGroup === g);
      if (j - i >= 2 && !elsewhere && !valid.has(g)) valid.add(g);
    }
    i = j;
  }
  return sorted.map((it) => (it.supersetGroup && !valid.has(it.supersetGroup) ? { ...it, supersetGroup: null } : it));
}

/** Eine Position nach oben (-1) oder unten (+1) verschieben. */
export function moveItem<T extends Item>(items: T[], id: ID, direction: -1 | 1): T[] {
  const sorted = normalizeItems(items);
  const idx = sorted.findIndex((it) => it.id === id);
  const target = idx + direction;
  if (idx < 0 || target < 0 || target >= sorted.length) return sorted;
  const swapped = [...sorted];
  [swapped[idx], swapped[target]] = [swapped[target], swapped[idx]];
  return normalizeItems(swapped.map((it, i) => ({ ...it, order: i + 1 })));
}

/** Mit der nächsten Position zum Supersatz verbinden (oder einen bestehenden Supersatz um sie erweitern). */
export function linkWithNext<T extends Item>(items: T[], id: ID): T[] {
  const sorted = normalizeItems(items);
  const idx = sorted.findIndex((it) => it.id === id);
  if (idx < 0 || idx >= sorted.length - 1) return sorted;
  const group = sorted[idx].supersetGroup ?? sorted[idx].id;
  const next = sorted[idx + 1];
  const nextGroup = next.supersetGroup;
  return normalizeItems(
    sorted.map((it, i) => {
      if (i === idx) return { ...it, supersetGroup: group };
      // Die nächste Position (und ihr bisheriger Supersatz) kommen in diese Gruppe.
      if (it.id === next.id || (nextGroup && it.supersetGroup === nextGroup)) return { ...it, supersetGroup: group };
      return it;
    }),
  );
}

/** Supersatz auflösen, zu dem die Position gehört. */
export function unlink<T extends Item>(items: T[], id: ID): T[] {
  const group = items.find((it) => it.id === id)?.supersetGroup;
  if (!group) return normalizeItems(items);
  return normalizeItems(items.map((it) => (it.supersetGroup === group ? { ...it, supersetGroup: null } : it)));
}

export function removeItem<T extends Item>(items: T[], id: ID): T[] {
  return normalizeItems(items.filter((it) => it.id !== id));
}

/** Nächste freie Reihenfolge-Nummer für eine neue Position. */
export function nextOrder(items: Item[]): number {
  return items.reduce((m, it) => Math.max(m, it.order), 0) + 1;
}
