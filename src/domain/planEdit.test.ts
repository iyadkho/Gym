import { describe, expect, it } from 'vitest';
import { linkWithNext, moveItem, nextOrder, normalizeItems, removeItem, unlink } from './planEdit';

const it_ = (id: string, order: number, supersetGroup: string | null = null) => ({ id, order, supersetGroup });
const view = (items: { id: string; supersetGroup: string | null }[]) =>
  items.map((i) => (i.supersetGroup ? `${i.id}*${i.supersetGroup}` : i.id)).join(' ');

describe('normalizeItems', () => {
  it('vergibt 1..n und behält gültige Supersätze', () => {
    const res = normalizeItems([it_('b', 5, 'g'), it_('a', 2, 'g'), it_('c', 9)]);
    expect(res.map((i) => i.order)).toEqual([1, 2, 3]);
    expect(view(res)).toBe('a*g b*g c');
  });

  it('löst Gruppen mit nur einem Mitglied auf', () => {
    expect(view(normalizeItems([it_('a', 1, 'g'), it_('b', 2)]))).toBe('a b');
  });

  it('löst nicht zusammenhängende Gruppen auf', () => {
    expect(view(normalizeItems([it_('a', 1, 'g'), it_('b', 2), it_('c', 3, 'g')]))).toBe('a b c');
  });
});

describe('moveItem', () => {
  const base = [it_('a', 1), it_('b', 2), it_('c', 3)];
  it('nach oben und unten', () => {
    expect(view(moveItem(base, 'c', -1))).toBe('a c b');
    expect(view(moveItem(base, 'a', 1))).toBe('b a c');
  });
  it('am Rand passiert nichts', () => {
    expect(view(moveItem(base, 'a', -1))).toBe('a b c');
    expect(view(moveItem(base, 'c', 1))).toBe('a b c');
  });
  it('innerhalb eines Supersatzes bleibt er bestehen', () => {
    expect(view(moveItem([it_('a', 1, 'g'), it_('b', 2, 'g'), it_('c', 3)], 'b', -1))).toBe('b*g a*g c');
  });
  it('aus dem Supersatz herausschieben löst ihn auf', () => {
    expect(view(moveItem([it_('a', 1), it_('b', 2, 'g'), it_('c', 3, 'g')], 'b', -1))).toBe('b a c');
  });
});

describe('Supersätze verbinden und lösen', () => {
  it('linkWithNext verbindet zwei Übungen', () => {
    expect(view(linkWithNext([it_('a', 1), it_('b', 2), it_('c', 3)], 'b'))).toBe('a b*b c*b');
  });
  it('linkWithNext erweitert einen bestehenden Supersatz', () => {
    expect(view(linkWithNext([it_('a', 1, 'g'), it_('b', 2, 'g'), it_('c', 3)], 'b'))).toBe('a*g b*g c*g');
  });
  it('linkWithNext an letzter Position tut nichts', () => {
    expect(view(linkWithNext([it_('a', 1), it_('b', 2)], 'b'))).toBe('a b');
  });
  it('unlink löst die ganze Gruppe', () => {
    expect(view(unlink([it_('a', 1, 'g'), it_('b', 2, 'g'), it_('c', 3)], 'a'))).toBe('a b c');
  });
  it('removeItem aus einem Paar löst den Rest auf', () => {
    expect(view(removeItem([it_('a', 1, 'g'), it_('b', 2, 'g'), it_('c', 3)], 'a'))).toBe('b c');
  });
  it('nextOrder', () => {
    expect(nextOrder([it_('a', 3), it_('b', 7)])).toBe(8);
    expect(nextOrder([])).toBe(1);
  });
});
