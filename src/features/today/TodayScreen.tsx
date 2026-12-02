import { useLiveQuery } from 'dexie-react-hooks';
import { navigate } from '../../app/navigation';
import { planRepo } from '../../data/planRepo';
import { workoutRepo } from '../../data/workoutRepo';
import { formatLongDate, isoWeekday } from '../../domain/dates';
import { finishedPlanDayIdsInWeek, planDayLabel, suggestPlanDay, weekProgress } from '../../domain/planning';
import type { PlanDay } from '../../domain/types';
import { Button, Card, Screen, SectionTitle, Segments } from '../../ui/components';
import { IconCheck, IconSettings } from '../../ui/icons';
import { useDayPart, useToday } from '../../ui/useToday';
import { partOrder } from '../habits/HabitsToday';
import { TodayCode, TodayJournal, TodayRoutines } from '../routines/TodayRoutine';
import type { ReactNode } from 'react';
import { BodyWeightCard } from './BodyWeightCard';
import { HabitsToday } from '../habits/HabitsToday';

const REASON_TITLE = {
  today: 'Training heute',
  next: 'Nächste Einheit',
  catchup: 'Einheit nachholen',
} as const;

export function TodayScreen() {
  const today = useToday();
  const part = useDayPart();
  const data = useLiveQuery(async () => {
    const [planDays, workouts, setsPerDay, active] = await Promise.all([
      planRepo.listPlanDays(),
      workoutRepo.listAll(),
      planRepo.setsPerPlanDay(),
      workoutRepo.getActive(),
    ]);
    const activeLogs = active ? (await workoutRepo.listSetLogs(active.id)).length : 0;
    const itemsPerDay = new Map<string, number>();
    for (const d of planDays) itemsPerDay.set(d.id, (await planRepo.listItems(d.id)).length);
    return { planDays, workouts, setsPerDay, itemsPerDay, active, activeLogs };
  }, []);

  if (!data) return <Screen title="Heute" subtitle={formatLongDate(today)}>{null}</Screen>;


  const { planDays, workouts, setsPerDay, itemsPerDay, active, activeLogs } = data;
  const doneIds = finishedPlanDayIdsInWeek(workouts, today);
  const suggestion = suggestPlanDay(planDays, today, doneIds);
  const progress = weekProgress(workouts, today, planDays.length);
  const activeDay = active ? planDays.find((d) => d.id === active.planDayId) : undefined;

  async function start(planDay: PlanDay) {
    await workoutRepo.start(planDay.id);
    navigate('training');
  }

  const gear = (
    <button
      type="button"
      onClick={() => navigate('einstellungen')}
      aria-label="Einstellungen"
      className="grid place-items-center h-11 w-11 rounded-2xl border border-line text-muted active:text-ink"
    >
      <IconSettings />
    </button>
  );

  // Blöcke nach Tageszeit; die aktuelle Tageszeit steht oben (1%-Methode: Gewohnheiten an Zeit und Ort knüpfen).
  const trainingBlock = (
    <>
      {active && activeDay ? (
        <Card className="border-accent/50">
          <SectionTitle>Laufende Einheit</SectionTitle>
          <p className="text-2xl font-semibold">{planDayLabel(activeDay)}</p>
          <p className="text-muted mt-1">
            {activeLogs} von {setsPerDay.get(activeDay.id) ?? 0} Sätzen geloggt
          </p>
          <Button size="lg" className="w-full mt-4" onClick={() => navigate('training')}>
            Fortsetzen
          </Button>
        </Card>
      ) : suggestion ? (
        <Card>
          <SectionTitle>
            {suggestion.reason === 'next' && isoWeekday(today) !== suggestion.planDay.weekday
              ? `Ruhetag · ${REASON_TITLE.next}`
              : REASON_TITLE[suggestion.reason]}
          </SectionTitle>
          <p className="text-2xl font-semibold">{planDayLabel(suggestion.planDay)}</p>
          <p className="text-muted mt-1">
            {itemsPerDay.get(suggestion.planDay.id) ?? 0} Übungen · {setsPerDay.get(suggestion.planDay.id) ?? 0} Sätze
          </p>
          <Button size="lg" className="w-full mt-4" onClick={() => start(suggestion.planDay)}>
            Training starten
          </Button>
        </Card>
      ) : (
        <Card>
          <SectionTitle>Training</SectionTitle>
          <p className="text-xl font-semibold">Alle Einheiten dieser Woche erledigt.</p>
          <p className="text-muted mt-1">Stark. Nächste Woche geht es weiter.</p>
        </Card>
      )}

      <Card>
        <div className="flex items-baseline justify-between mb-3">
          <SectionTitle>Wochenstand</SectionTitle>
          <p className="text-lg font-semibold" data-testid="week-progress">
            {progress.done} von {progress.planned} Einheiten
          </p>
        </div>
        <Segments done={progress.done} total={progress.planned} label={`${progress.done} von ${progress.planned} Einheiten`} />
      </Card>

    </>
  );
  const blocks: Record<'morning' | 'day' | 'evening', ReactNode> = {
    morning: (
      <>
        <TodayRoutines today={today} timeOfDay="morning" />
        <TodayCode today={today} />
        <TodayJournal today={today} kind="morning" />
      </>
    ),
    day: trainingBlock,
    evening: (
      <>
        <TodayRoutines today={today} timeOfDay="evening" />
        <TodayJournal today={today} kind="evening" />
      </>
    ),
  };
  const order = partOrder(part);

  return (
    <Screen title="Heute" subtitle={formatLongDate(today)} action={gear}>
      {blocks[order[0]]}
      <HabitsToday today={today} part={part} />
      {blocks[order[1]]}
      {blocks[order[2]]}

      <BodyWeightCard today={today} />

      <Card>
        <SectionTitle>Diese Woche</SectionTitle>
        <ul className="flex flex-col divide-y divide-line">
          {planDays.map((d) => {
            const done = doneIds.has(d.id);
            return (
              <li key={d.id} className="flex items-center gap-3 py-3">
                <span
                  className={`grid place-items-center h-8 w-8 rounded-full shrink-0 ${done ? 'bg-accent text-canvas' : 'border border-line text-muted'}`}
                >
                  {done ? <IconCheck /> : null}
                </span>
                <div className="flex-1 min-w-0">
                  <p className={`font-medium ${done ? 'text-muted' : ''}`}>{planDayLabel(d)}</p>
                  <p className="text-sm text-muted">{setsPerDay.get(d.id) ?? 0} Sätze</p>
                </div>
                {!active && (
                  <Button variant="secondary" size="sm" onClick={() => start(d)} aria-label={`${planDayLabel(d)} starten`}>
                    Starten
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      </Card>
    </Screen>
  );
}
