import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { navigate } from '../../app/navigation';
import { habitRepo } from '../../data/habitRepo';
import { workoutRepo } from '../../data/workoutRepo';
import { amountInPeriod, habitBalance, isDueToday, isScheduledOn, loggedOn, type WO } from '../../domain/habits';
import type { Habit, HabitLog } from '../../domain/types';
import { Card, SectionTitle } from '../../ui/components';
import { IconCheck } from '../../ui/icons';
import { HabitEntryForm } from './HabitEntryForm';
import { balanceClass, balanceText, entryValueText, formatAmount, periodWord } from './habitText';

/** Abschnitt auf 'Heute': fällige Habits abhaken, heute erledigte bleiben sichtbar; Monats-Habits kompakt. */
export function HabitsToday({ today }: { today: string }) {
  const data = useLiveQuery(async () => {
    const [habits, logs, workouts] = await Promise.all([habitRepo.list(), habitRepo.listLogs(), workoutRepo.listAll()]);
    return { habits, logs, workouts };
  }, []);
  if (!data) return null;
  const { habits, logs, workouts } = data;
  const manual = habits.filter((h) => h.active && h.source === 'manual');
  if (manual.length === 0) return null;

  // Nur, was heute eingeplant ist (oder heute schon erledigt wurde). Verpasstes und Habits ohne Tage erscheinen nicht.
  const forToday = (h: Habit) => isDueToday(h, logs, workouts, today) || loggedOn(h, logs, today);
  const weekly = manual.filter((h) => h.period === 'week' && forToday(h));
  const monthly = manual.filter((h) => h.period === 'month' && forToday(h));
  const withoutDays = manual.filter((h) => h.weekdays.length === 0).length;
  const doneForToday = manual.filter((h) => isScheduledOn(h, today) && amountInPeriod(h, logs, workouts, today) >= h.targetCount).length;

  return (
    <Card>
      <div className="flex items-baseline justify-between mb-1">
        <SectionTitle>Habits heute</SectionTitle>
        <button type="button" className="text-sm text-accent min-h-9" onClick={() => navigate('habits')}>
          Alle
        </button>
      </div>
      {weekly.length === 0 && monthly.length === 0 ? (
        <p className="text-muted" data-testid="habits-none">
          Heute ist nichts geplant{doneForToday > 0 ? ' – oder das Wochenziel ist schon erreicht' : ''}.
          {withoutDays > 0 ? ` ${withoutDays} ${withoutDays === 1 ? 'Habit hat' : 'Habits haben'} noch keine Wochentage.` : ''}
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-line" data-testid="habits-today">
          {weekly.map((h) => (
            <HabitTodayRow key={h.id} habit={h} logs={logs} workouts={workouts} today={today} />
          ))}
        </ul>
      )}
      {monthly.length > 0 && (
        <div className="mt-3 rounded-2xl border border-line p-2">
          <p className="text-xs uppercase tracking-[0.12em] text-muted px-1 pt-1">Diesen Monat</p>
          <ul className="flex flex-col divide-y divide-line" data-testid="habits-month">
            {monthly.map((h) => (
              <HabitTodayRow key={h.id} habit={h} logs={logs} workouts={workouts} today={today} compact />
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

function HabitTodayRow({ habit, logs, workouts, today, compact }: { habit: Habit; logs: HabitLog[]; workouts: WO[]; today: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const todayLog = logs.find((l) => l.habitId === habit.id && l.date === today);
  const done = !!todayLog;
  const amount = amountInPeriod(habit, logs, workouts, today);
  const balance = habitBalance(habit, logs, workouts, today);
  const lastValue = [...logs]
    .filter((l) => l.habitId === habit.id && l.value !== null)
    .sort((a, b) => b.date.localeCompare(a.date))[0]?.value ?? null;

  async function tap() {
    if (done) {
      if (todayLog && window.confirm(`Heutigen Eintrag für "${habit.name}" entfernen?`)) await habitRepo.removeLog(todayLog.id);
      return;
    }
    if (habit.inputType === 'check') await habitRepo.logToday(habit.id);
    else setOpen((o) => !o);
  }

  return (
    <li className={compact ? 'py-2 px-1' : 'py-3'}>
      <button type="button" onClick={tap} className="w-full flex items-center gap-3 text-left" aria-label={`${habit.name}${done ? ' (erledigt)' : ''}`}>
        <span
          className={`grid place-items-center h-9 w-9 rounded-full shrink-0 ${done ? 'bg-accent text-canvas' : 'border-2 border-line'}`}
          aria-hidden
        >
          {done && <IconCheck />}
        </span>
        <span className="flex-1 min-w-0">
          <span className={`block font-medium ${done ? 'text-muted' : ''}`}>{habit.name}</span>
          <span className="block text-sm text-muted">
            {formatAmount(habit, amount)} / {formatAmount(habit, habit.targetCount)} {periodWord(habit)}
            {done && todayLog && habit.inputType !== 'check' ? ` · heute ${entryValueText(habit, todayLog.value)}` : ''}
          </span>
        </span>
        <span className={`text-xs rounded-full px-2 py-1 shrink-0 ${balanceClass(balance)}`}>{balanceText(habit, balance)}</span>
      </button>
      {open && !done && (
        <div className="mt-3 pl-12">
          <HabitEntryForm
            habit={habit}
            initialValue={habit.inputType === 'number' ? lastValue : null}
            onSubmit={async (value, note) => {
              await habitRepo.logToday(habit.id, value, note);
              setOpen(false);
            }}
            onCancel={() => setOpen(false)}
          />
        </div>
      )}
    </li>
  );
}
