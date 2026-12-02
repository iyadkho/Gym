import { averageQuota, habitBalance, overallWeeklyQuota, type WO } from '../../domain/habits';
import type { Habit, HabitLog } from '../../domain/types';
import { NumbersToggle, NumberTable, WeekBars } from '../../ui/charts';
import { Card, SectionTitle } from '../../ui/components';
import { dayMonth, fmt } from '../../ui/format';
import { formatShortDate } from '../../domain/dates';
import { balanceText } from './habitText';

/** Dashboard: Gesamtquote der Wochen-Habits pro Woche + Quote und Bilanz je Habit im Zeitraum. */
export function HabitQuotaCard({ habits, logs, workouts, weeks, today }: { habits: Habit[]; logs: HabitLog[]; workouts: WO[]; weeks: string[]; today: string }) {
  const active = habits.filter((h) => h.active);
  if (active.length === 0) return null;
  const perWeek = overallWeeklyQuota(active, logs, workouts, weeks);
  const tracked = perWeek.filter((w) => w.quota !== null);
  const avg = tracked.length ? tracked.reduce((s, w) => s + (w.quota ?? 0), 0) / tracked.length : null;
  const rows = active.map((h) => ({ habit: h, quota: averageQuota(h, logs, workouts, weeks[0], today), balance: habitBalance(h, logs, workouts, today) }));

  return (
    <Card>
      <SectionTitle>Habit-Quote</SectionTitle>
      <p className="text-4xl font-semibold tabular-nums" data-testid="habit-quota-avg">
        {avg === null ? '–' : `${fmt(avg * 100, 0)} %`}
      </p>
      <p className="text-sm text-muted mb-2">Ø aller Wochen-Habits im Zeitraum (je Habit höchstens 100 %)</p>
      <WeekBars
        ariaLabel="Habit-Quote pro Woche in Prozent"
        data={perWeek.map((w) => ({ label: dayMonth(w.week), value: w.quota === null ? 0 : Math.round(w.quota * 1000) / 10 }))}
        format={(v) => `${fmt(v, 1)} %`}
        target={100}
        tickFormat={(v) => `${v}`}
      />
      <NumbersToggle>
        <NumberTable
          head={['Woche ab', 'Quote']}
          rows={[...perWeek].reverse().map((w) => [formatShortDate(w.week), w.quota === null ? '–' : `${fmt(w.quota * 100, 1)} %`])}
        />
      </NumbersToggle>
      <ul className="mt-3 divide-y divide-line" data-testid="habit-quota-rows">
        {rows.map(({ habit, quota, balance }) => (
          <li key={habit.id} className="flex items-center justify-between gap-3 py-2 text-sm">
            <span className="min-w-0 truncate">{habit.name}</span>
            <span className="flex items-center gap-3 shrink-0 tabular-nums">
              <span className="text-muted">{balanceText(habit, balance)}</span>
              <span className="w-12 text-right">{quota === null ? '–' : `${fmt(quota * 100, 0)} %`}</span>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
