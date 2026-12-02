import { describeTarget, type Balance } from '../../domain/habits';
import type { Habit } from '../../domain/types';
import { fmt } from '../../ui/format';

/** Wert einer Menge: Anzahl ganzzahlig gerundet, Summe mit einer Nachkommastelle und Einheit. */
export function formatAmount(habit: Pick<Habit, 'measure' | 'unit'>, n: number): string {
  if (habit.measure === 'sum') return `${fmt(n, 1)}${habit.unit ? ` ${habit.unit}` : ''}`;
  return fmt(Math.round(n), 0);
}

export function targetText(habit: Habit): string {
  return describeTarget(habit, (n) => fmt(n, 1));
}

export function periodWord(habit: Pick<Habit, 'period'>): string {
  return habit.period === 'week' ? 'diese Woche' : 'diesen Monat';
}

export function streakText(habit: Pick<Habit, 'period'>, n: number): string {
  if (habit.period === 'week') return `${n} ${n === 1 ? 'Woche' : 'Wochen'}`;
  return `${n} ${n === 1 ? 'Monat' : 'Monate'}`;
}

/** '+2 voraus', 'im Plan', '−4 km im Rückstand'. */
export function balanceText(habit: Pick<Habit, 'measure' | 'unit'>, b: Balance): string {
  if (b.status === 'onPlan') return 'im Plan';
  const abs = formatAmount(habit, Math.abs(b.diff));
  return b.status === 'ahead' ? `+${abs} voraus` : `−${abs} im Rückstand`;
}

export function balanceClass(b: Balance): string {
  return b.status === 'ahead' ? 'bg-accent-soft text-accent' : b.status === 'behind' ? 'bg-warn/15 text-warn' : 'bg-raised text-muted';
}

/** Wert eines Eintrags zur Anzeige, z. B. '25 Minuten' oder 'Wohlbefinden 7/10'. */
export function entryValueText(habit: Pick<Habit, 'inputType' | 'unit'>, value: number | null): string {
  if (value === null) return 'erledigt';
  if (habit.inputType === 'checkin') return `Wohlbefinden ${fmt(value, 0)}/10`;
  return `${fmt(value, 2)}${habit.unit ? ` ${habit.unit}` : ''}`;
}
