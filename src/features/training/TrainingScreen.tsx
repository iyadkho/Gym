import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { navigate } from '../../app/navigation';
import { planRepo } from '../../data/planRepo';
import { workoutRepo } from '../../data/workoutRepo';
import { planDayLabel } from '../../domain/planning';
import { formatKg, prefillSet } from '../../domain/prefill';
import {
  buildBlocks,
  buildSteps,
  isStepLogged,
  nextOpenStep,
  restSecondsAfter,
  stepKey,
  supersetLabel,
  type SessionStep,
} from '../../domain/session';
import type { Exercise, ID, PlanItem, SetLog, Workout } from '../../domain/types';
import { Button, Card, Screen, SectionTitle } from '../../ui/components';
import { RestTimer, startRestTimer, stopRestTimer } from './RestTimer';
import { SetForm } from './SetForm';
import { unlockAudio } from './sound';

export function TrainingScreen() {
  const active = useLiveQuery(async () => (await workoutRepo.getActive()) ?? null, []);
  if (active === undefined) return <Screen title="Training">{null}</Screen>;
  if (active === null) return <NoActiveWorkout />;
  return <ActiveWorkout workout={active} />;
}

function NoActiveWorkout() {
  const planDays = useLiveQuery(() => planRepo.listPlanDays(), []);
  return (
    <Screen title="Training" subtitle="Keine laufende Einheit">
      <Card>
        <SectionTitle>Einheit starten</SectionTitle>
        <div className="flex flex-col gap-2">
          {planDays?.map((d) => (
            <Button
              key={d.id}
              variant="secondary"
              size="lg"
              className="w-full text-left justify-start"
              onClick={async () => {
                await workoutRepo.start(d.id);
              }}
            >
              {planDayLabel(d)}
            </Button>
          ))}
        </div>
      </Card>
    </Screen>
  );
}

function ActiveWorkout({ workout }: { workout: Workout }) {
  const data = useLiveQuery(async () => {
    const [planDay, items, exercises, logs] = await Promise.all([
      planRepo.getPlanDay(workout.planDayId),
      planRepo.listItems(workout.planDayId),
      planRepo.exercisesById(),
      workoutRepo.listSetLogs(workout.id),
    ]);
    return { planDay, items, exercises, logs };
  }, [workout.id, workout.planDayId]);

  const [added, setAdded] = useState<Record<ID, number>>({});
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<string | null>(null);

  const steps = useMemo(() => {
    if (!data) return [];
    const extra: Record<ID, number> = {};
    for (const it of data.items) {
      const maxLogged = Math.max(0, ...data.logs.filter((l) => l.exerciseId === it.exerciseId).map((l) => l.setNumber));
      extra[it.id] = Math.max(added[it.id] ?? 0, maxLogged - it.sets);
    }
    return buildSteps(data.items, extra);
  }, [data, added]);

  if (!data) return <Screen title="Training">{null}</Screen>;
  const { planDay, items, exercises, logs } = data;

  const current: SessionStep | null =
    (selected ? steps.find((s) => stepKey(s) === selected) : undefined) ?? nextOpenStep(steps, logs, skipped);
  const loggedCount = steps.filter((s) => isStepLogged(s, logs)).length;
  const openCount = steps.length - loggedCount;

  async function save(step: SessionStep, values: { weightKg: number; reps: number; rir: number | null }) {
    unlockAudio();
    const exercise = exercises.get(step.exerciseId)!;
    await workoutRepo.logSet({ workoutId: workout.id, exerciseId: step.exerciseId, setNumber: step.setNumber, ...values });
    await startRestTimer(workout.id, restSecondsAfter(step, exercise));
    setSkipped((prev) => {
      const next = new Set(prev);
      next.delete(stepKey(step));
      return next;
    });
    setSelected(null);
  }

  function skip(step: SessionStep) {
    setSkipped((prev) => new Set(prev).add(stepKey(step)));
    setSelected(null);
  }

  async function remove(log: SetLog) {
    if (!window.confirm('Diesen Satz löschen?')) return;
    await workoutRepo.deleteSet(log.id);
    setSelected(null);
  }

  function addSet(planItemId: ID) {
    const item = items.find((i) => i.id === planItemId)!;
    const existing = steps.filter((s) => s.planItemId === planItemId).length;
    setAdded((prev) => ({ ...prev, [planItemId]: existing - item.sets + 1 }));
    setSelected(stepKey({ exerciseId: item.exerciseId, setNumber: existing + 1 }));
  }

  async function finish() {
    if (openCount > 0 && !window.confirm(`Noch ${openCount} ${openCount === 1 ? 'Satz' : 'Sätze'} offen. Einheit trotzdem beenden?`)) return;
    await workoutRepo.finish(workout.id);
    await stopRestTimer();
    navigate('heute');
  }

  async function discard() {
    if (!window.confirm('Einheit verwerfen? Alle Sätze dieser Einheit werden gelöscht.')) return;
    await workoutRepo.discard(workout.id);
    await stopRestTimer();
    navigate('heute');
  }

  return (
    <div className="px-4 pb-28 max-w-xl mx-auto">
      <RestTimer workoutId={workout.id} />
      <header className="mb-3 mt-3 flex items-baseline justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{planDay ? planDayLabel(planDay) : 'Einheit'}</h1>
        <p className="text-muted shrink-0 tabular-nums" data-testid="set-progress">
          {loggedCount} von {steps.length} Sätzen
        </p>
      </header>

      <div className="flex flex-col gap-4">
        {current ? (
          <CurrentSet
            key={stepKey(current)}
            step={current}
            workoutId={workout.id}
            exercise={exercises.get(current.exerciseId)!}
            logs={logs}
            totalSets={steps.filter((s) => s.planItemId === current.planItemId).length}
            onSave={(v) => save(current, v)}
            onSkip={() => skip(current)}
            onDelete={remove}
          />
        ) : (
          <Card className="border-accent/50">
            <SectionTitle>Geschafft</SectionTitle>
            <p className="text-xl font-semibold">Alle Sätze sind erledigt.</p>
            <Button size="lg" className="w-full mt-4" onClick={finish}>
              Einheit beenden
            </Button>
          </Card>
        )}

        <Card>
          <SectionTitle>Übersicht</SectionTitle>
          <ol className="flex flex-col gap-3">
            {buildBlocks(items).map((block) => (
              <li key={block.items[0].id} className={block.items.length > 1 ? 'rounded-2xl border border-accent/30 p-2 -mx-1' : ''}>
                {block.items.length > 1 && <p className="text-xs uppercase tracking-[0.12em] text-accent mb-1 px-1">Supersatz</p>}
                <div className="flex flex-col gap-2">
                  {block.items.map((it) => {
                    const ex = exercises.get(it.exerciseId);
                    const itemSteps = steps.filter((s) => s.planItemId === it.id);
                    const label = supersetLabel(itemSteps[0]) ?? String(blockIndex(items, it.id));
                    return (
                      <div key={it.id} className="px-1">
                        <div className="flex items-baseline gap-2">
                          <span className="text-muted text-sm w-7 shrink-0">{label}</span>
                          <span className="font-medium flex-1">{ex?.name}</span>
                          <span className="text-xs text-muted">
                            {ex?.repMin}–{ex?.repMax}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5 mt-1.5 pl-9">
                          {itemSteps.map((s) => {
                            const key = stepKey(s);
                            const log = logs.find((l) => l.exerciseId === s.exerciseId && l.setNumber === s.setNumber);
                            const isCurrent = current && stepKey(current) === key;
                            return (
                              <button
                                key={key}
                                type="button"
                                onClick={() => setSelected(key)}
                                aria-label={`${ex?.name} Satz ${s.setNumber}`}
                                className={`min-h-9 px-2.5 rounded-lg text-sm tabular-nums border ${
                                  isCurrent
                                    ? 'border-accent text-accent'
                                    : log
                                      ? 'bg-accent-soft border-transparent text-ink'
                                      : skipped.has(key)
                                        ? 'border-line text-muted line-through'
                                        : 'border-line text-muted'
                                }`}
                              >
                                {log ? `${formatKg(log.weightKg)} × ${log.reps}` : `Satz ${s.setNumber}`}
                              </button>
                            );
                          })}
                          <button
                            type="button"
                            onClick={() => addSet(it.id)}
                            className="min-h-9 px-2.5 rounded-lg text-sm text-muted border border-dashed border-line"
                            aria-label={`${ex?.name}: Satz hinzufügen`}
                          >
                            + Satz
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </li>
            ))}
          </ol>
        </Card>

        {current && (
          <Button variant="secondary" size="lg" className="w-full" onClick={finish}>
            Einheit beenden
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={discard}>
          Einheit verwerfen
        </Button>
      </div>
    </div>
  );
}

/** Nummer des Blocks (wie im Plan), für normale Übungen. */
function blockIndex(items: PlanItem[], itemId: ID): number {
  return buildBlocks(items).findIndex((b) => b.items.some((i) => i.id === itemId)) + 1;
}

function CurrentSet({
  step,
  workoutId,
  exercise,
  logs,
  totalSets,
  onSave,
  onSkip,
  onDelete,
}: {
  step: SessionStep;
  workoutId: ID;
  exercise: Exercise;
  logs: SetLog[];
  totalSets: number;
  onSave: (v: { weightKg: number; reps: number; rir: number | null }) => void;
  onSkip: () => void;
  onDelete: (log: SetLog) => void;
}) {
  const previous = useLiveQuery(() => workoutRepo.lastLogsForExercise(step.exerciseId, workoutId), [step.exerciseId, workoutId]);
  const existing = logs.find((l) => l.exerciseId === step.exerciseId && l.setNumber === step.setNumber);
  const label = supersetLabel(step);
  const previousSame = previous?.find((l) => l.setNumber === step.setNumber);

  return (
    <Card className="border-accent/40">
      <div className="flex items-start justify-between gap-3 mb-1">
        <div className="min-w-0">
          <p className="text-xs uppercase tracking-[0.12em] text-muted">
            {label ? `Supersatz ${label} · ` : ''}
            {exercise.muscleGroup}
          </p>
          <h2 className="text-2xl font-semibold leading-tight mt-0.5" data-testid="current-exercise">
            {exercise.name}
          </h2>
        </div>
        <p className="text-right shrink-0">
          <span className="block text-2xl font-semibold tabular-nums">
            {step.setNumber}/{totalSets}
          </span>
          <span className="text-xs text-muted">Satz</span>
        </p>
      </div>
      <p className="text-sm text-muted mb-3">
        Ziel {exercise.repMin}–{exercise.repMax} Wdh.
        {previousSame
          ? ` · Letztes Mal ${formatKg(previousSame.weightKg)} kg × ${previousSame.reps}`
          : previous && previous.length === 0
            ? ' · Erstes Mal'
            : ''}
      </p>
      {previous === undefined ? null : (
        <SetForm
          initial={
            existing
              ? { weightKg: existing.weightKg, reps: existing.reps, rir: existing.rir }
              : {
                  ...prefillSet(
                    exercise,
                    step.setNumber,
                    previous,
                    logs.filter((l) => l.exerciseId === step.exerciseId),
                  ),
                  rir: null,
                }
          }
          assisted={exercise.assisted}
          isEdit={!!existing}
          onSave={onSave}
          onSkip={onSkip}
          onDelete={existing ? () => onDelete(existing) : undefined}
        />
      )}
    </Card>
  );
}
