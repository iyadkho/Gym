// Zahlenformat wie in der Schweiz üblich und in der Spec verwendet: 12'345 und 52,5.

export function fmt(n: number, decimals = 1): string {
  const fixed = Math.abs(n).toFixed(decimals);
  let [int, frac] = fixed.split('.');
  int = int.replace(/\B(?=(\d{3})+(?!\d))/g, "'");
  if (frac) frac = frac.replace(/0+$/, '');
  return `${n < 0 ? '−' : ''}${int}${frac ? `,${frac}` : ''}`;
}

export function fmtSigned(n: number, decimals = 1): string {
  return `${n > 0 ? '+' : ''}${fmt(n, decimals)}`;
}

/** '30.11.' – Montag einer Woche bzw. ein Datum, kurz. */
export function dayMonth(date: string): string {
  const [, m, d] = date.split('-').map(Number);
  return `${d}.${m}.`;
}
