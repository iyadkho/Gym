import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { navigate } from '../../app/navigation';
import { habitRepo } from '../../data/habitRepo';
import { workoutRepo } from '../../data/workoutRepo';
import { amountInPeriod, habitBalance, isDueToday, isScheduledOn, loggedOn, missedLastTime, type WO } from '../../domain/habits';
import type { Habit, HabitLog, TimeOfDay } from '../../domain/types';
import { Card, SectionTitle } from '../../ui/components';
import { IconCheck } from '../../ui/icons';
import { HabitEntryForm } from './HabitEntryForm';
import { balanceClass, balanceText, entryValueText, formatAmount, periodWord } from './habitText';

const PART_LABEL: Record<TimeOfDay, string> = { morning: 'Morgen', day: 'Tagsüber', evening: 'Abend' };

/** Reihenfolge der Tageszeiten: die aktuelle zuerst. */
export function partOrder(current: TimeOfDay): TimeOfDay[] {
  return current === 'morning' ? ['morning', 'day', 'evening'] : current === 'day' ? ['day', 'evening', 'morning'] : ['evening', 'morning', 'day'];
}

/**
 * Abschnitt auf 'Heute': nur Habits, die heute eingeplant sind (oder heute schon erledigt wurden),
 * gruppiert nach Tageszeit – die aktuelle Tageszeit zuerst.
 */
export function HabitsToday({ today, part }: { today: string; part: TimeOfDay }) {
  const data = useLiveQuery(async () => {
    const [habits, logs, workouts] = await Promise.all([habitRepo.list(), habitRepo.listLogs(), workoutRepo.listAll()]);
    return { habits, logs, workouts };
  }, []);
  if (!data) return null;
  const { habits, logs, workouts } = data;
  const manual = habits.filter((h) => h.active && h.source === 'manual');
  if (manual.length === 0) return null;

  const forToday = (h: Habit) => isDueToday(h, logs, workouts, today) || loggedOn(h, logs, today);
  const weekly = manual.filter((h) => h.period === 'week' && forToday(h));
  const monthly = manual.filter((h) => h.period === 'month' && forToday(h));
  const withoutDays = manual.filter((h) => h.weekdays.length === 0).length;
  const doneForToday = manual.filter((h) => isScheduledOn(h, today) && amountInPeriod(h, logs, workouts, today) >= h.targetCount).length;
  const groups = partOrder(part)
    .map((p) => ({ part: p, habits: weekly.filter((h) => (h.timeOfDay ?? 'day') === p) }))
    .filter((g) => g.habits.length > 0);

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
        <div data-testid="habits-today">
          {groups.map((g) => (
            <div key={g.part}>
              {groups.length > 1 && <p className="text-xs uppercase tracking-[0.12em] text-muted mt-3 mb-0.5">{PART_LABEL[g.part]}</p>}
              <ul className="flex flex-col divide-y divide-line">
                {g.habits.map((h) => (
                  <HabitTodayRow key={h.id} habit={h} logs={logs} workouts={workouts} today={today} />
                ))}
              </ul>
            </div>
          ))}
        </div>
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
  const missed = !done && missedLastTime(habit, logs, workouts, today);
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
          key={String(done)}
          className={`grid place-items-center h-9 w-9 rounded-full shrink-0 ${done ? 'bg-accent text-canvas vg-pop' : 'border-2 border-line'}`}
          aria-hidden
        >
          {done && <IconCheck />}
        </span>
        <span className="flex-1 min-w-0">
          <span className={`block font-medium ${done ? 'text-muted' : ''}`}>{habit.name}</span>
          <span className="block text-sm text-muted">
            {formatAmount(habit, amount)} / {formatAmount(habit, habit.targetCount)} {periodWord(habit)}
            {done && todayLog ? (todayLog.mini ? ' · heute Mini-Version' : habit.inputType !== 'check' ? ` · heute ${entryValueText(habit, todayLog.value)}` : '') : ''}
          </span>
          {!done && habit.cue && <span className="block text-xs text-muted mt-0.5">{habit.cue}</span>}
          {missed && (
            <span className="block text-xs text-warn mt-0.5" data-testid="never-twice">
              Letztes Mal ausgelassen – heute nicht nochmal.
            </span>
          )}
        </span>
        <span className={`text-xs rounded-full px-2 py-1 shrink-0 ${balanceClass(balance)}`}>{balanceText(habit, balance)}</span>
      </button>
      {!done && habit.miniVersion && !open && (
        <button
          type="button"
          onClick={() => habitRepo.logMiniToday(habit.id)}
          className="ml-12 mt-1.5 min-h-9 px-3 rounded-xl border border-dashed border-line text-sm text-muted"
          aria-label={`${habit.name}: nur Mini-Version`}
        >
          Mini: {habit.miniVersion}
        </button>
      )}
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
