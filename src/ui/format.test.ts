import { describe, expect, it } from 'vitest';
import { dayMonth, fmt, fmtSigned } from './format';

describe('Zahlenformat', () => {
  it("Tausender mit ' und Dezimalkomma", () => {
    expect(fmt(70560, 0)).toBe("70'560");
    expect(fmt(2147.5)).toBe("2'147,5");
    expect(fmt(52.5)).toBe('52,5');
    expect(fmt(53, 1)).toBe('53');
  });
  it('Vorzeichen', () => {
    expect(fmtSigned(8.72)).toBe('+8,7');
    expect(fmtSigned(-1.25, 2)).toBe('−1,25');
    expect(fmtSigned(0)).toBe('0');
  });
  it('dayMonth', () => {
    expect(dayMonth('2026-11-30')).toBe('30.11.');
  });
});
