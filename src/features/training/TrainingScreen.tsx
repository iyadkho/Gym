import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { navigate } from '../../app/navigation';
import { planRepo } from '../../data/planRepo';
import { workoutRepo } from '../../data/workoutRepo';
import { planDayLabel } from '../../domain/planning';
import { formatKg, prefillSet } from '../../domain/prefill';
import { increaseHintText, isNewRecord, shouldIncrease } from '../../domain/progress';
import {
  buildBlocks,
  buildSteps,
  isStepLogged,
  nextOpenStep,
  positionLabel,
  restSecondsAfter,
  stepKey,
  supersetLabel,
  type SessionStep,
} from '../../domain/session';
import type { Exercise, ID, PlanItem, SetLog, Workout } from '../../domain/types';
import { Button, Card, Screen, SectionTitle } from '../../ui/components';
import { IconStar } from '../../ui/icons';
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
            <Button key={d.id} variant="secondary" size="lg" className="w-full text-left" onClick={() => workoutRepo.start(d.id)}>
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
    const [planDay, rawItems, exercises, logs] = await Promise.all([
      planRepo.getPlanDay(workout.planDayId),
      planRepo.listItems(workout.planDayId),
      planRepo.exercisesById(),
      workoutRepo.listSetLogs(workout.id),
    ]);
    // Varianten dieser Einheit anwenden (z. B. Dips unterstützt → Dips Maschine).
    const swaps = workout.exerciseSwaps ?? {};
    const items = rawItems.map((it) => (swaps[it.id] ? { ...it, exerciseId: swaps[it.id] } : it));
    const history = await workoutRepo.logsForExercises([...new Set(items.map((i) => i.exerciseId))], workout.id);
    return { planDay, rawItems, items, exercises, logs, history };
  }, [workout.id, workout.planDayId, workout.exerciseSwaps]);

  const [added, setAdded] = useState<Record<ID, number>>({});
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(id);
  }, [toast]);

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
  const { planDay, rawItems, items, exercises, logs, history } = data;

  const current: SessionStep | null =
    (selected ? steps.find((s) => stepKey(s) === selected) : undefined) ?? nextOpenStep(steps, logs, skipped);
  const loggedCount = steps.filter((s) => isStepLogged(s, logs)).length;
  const openCount = steps.length - loggedCount;

  const historyOf = (exerciseId: ID) => history.filter((l) => l.exerciseId === exerciseId);

  /** Ist dieser geloggte Satz eine neue Bestleistung (gegenüber früheren Einheiten und früheren Sätzen dieser Einheit)? */
  function isRecordLog(log: SetLog): boolean {
    const ex = exercises.get(log.exerciseId);
    if (!ex) return false;
    const earlier = logs.filter((l) => l.exerciseId === log.exerciseId && l.setNumber < log.setNumber);
    return isNewRecord(log, ex, historyOf(log.exerciseId), earlier);
  }

  async function save(step: SessionStep, values: { weightKg: number; reps: number; rir: number | null }) {
    unlockAudio();
    const exercise = exercises.get(step.exerciseId)!;
    const others = logs.filter((l) => l.exerciseId === step.exerciseId && l.setNumber !== step.setNumber);
    const record = isNewRecord(values, exercise, historyOf(step.exerciseId), others);
    await workoutRepo.logSet({ workoutId: workout.id, exerciseId: step.exerciseId, setNumber: step.setNumber, ...values });
    await startRestTimer(workout.id, restSecondsAfter(step, exercise));
    if (record) setToast(`Neue Bestleistung: ${exercise.name} ${formatKg(values.weightKg)} kg × ${values.reps}`);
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

  async function swap(step: SessionStep, exerciseId: ID | null) {
    await workoutRepo.swapExercise(workout.id, step.planItemId, exerciseId);
    // Auf derselben Position bleiben – jetzt mit der neuen (bzw. ursprünglichen) Übung.
    const target = exerciseId ?? rawItems.find((i) => i.id === step.planItemId)?.exerciseId ?? step.exerciseId;
    setSelected(stepKey({ exerciseId: target, setNumber: step.setNumber }));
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

  const currentItem = current ? items.find((i) => i.id === current.planItemId) : undefined;
  const currentItemHasLogs = current ? steps.some((s) => s.planItemId === current.planItemId && isStepLogged(s, logs)) : false;

  return (
    <div className="px-4 pb-28 max-w-xl mx-auto">
      <RestTimer workoutId={workout.id} />
      <header className="mb-3 mt-3 flex items-baseline justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{planDay ? planDayLabel(planDay) : 'Einheit'}</h1>
        <p className="text-muted shrink-0 tabular-nums" data-testid="set-progress">
          {loggedCount} von {steps.length} Sätzen
        </p>
      </header>

      {toast && (
        <div role="status" className="mb-3 rounded-2xl bg-accent text-canvas px-4 py-3 font-semibold flex items-center gap-2" data-testid="record-toast">
          <IconStar size={18} /> {toast}
        </div>
      )}

      <div className="flex flex-col gap-4">
        {current && currentItem ? (
          <CurrentSet
            key={stepKey(current)}
            step={current}
            item={currentItem}
            originalExerciseId={rawItems.find((i) => i.id === current.planItemId)?.exerciseId ?? currentItem.exerciseId}
            workoutId={workout.id}
            exercise={exercises.get(current.exerciseId)!}
            exercises={exercises}
            usedExerciseIds={new Set(items.map((i) => i.exerciseId))}
            canSwap={!currentItemHasLogs}
            logs={logs}
            totalSets={steps.filter((s) => s.planItemId === current.planItemId).length}
            onSave={(v) => save(current, v)}
            onSkip={() => skip(current)}
            onDelete={remove}
            onSwap={(exId) => swap(current, exId)}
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
                    const swapped = workout.exerciseSwaps?.[it.id];
                    return (
                      <div key={it.id} className="px-1">
                        <div className="flex items-baseline gap-2">
                          <span className="text-muted text-sm w-7 shrink-0">{itemSteps[0] ? positionLabel(itemSteps[0]) : ''}</span>
                          <span className="font-medium flex-1">
                            {ex?.name}
                            {swapped && <span className="ml-2 text-xs text-accent">Variante</span>}
                          </span>
                          <span className="text-xs text-muted">
                            {ex?.repMin}–{ex?.repMax}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5 mt-1.5 pl-9">
                          {itemSteps.map((s) => {
                            const key = stepKey(s);
                            const log = logs.find((l) => l.exerciseId === s.exerciseId && l.setNumber === s.setNumber);
                            const isCurrent = current && stepKey(current) === key;
                            const record = log ? isRecordLog(log) : false;
                            return (
                              <button
                                key={key}
                                type="button"
                                onClick={() => setSelected(key)}
                                aria-label={`${ex?.name} Satz ${s.setNumber}${record ? ' (Bestleistung)' : ''}`}
                                className={`min-h-9 px-2.5 rounded-lg text-sm tabular-nums border inline-flex items-center gap-1 ${
                                  isCurrent
                                    ? 'border-accent text-accent'
                                    : log
                                      ? 'bg-accent-soft border-transparent text-ink'
                                      : skipped.has(key)
                                        ? 'border-line text-muted line-through'
                                        : 'border-line text-muted'
                                }`}
                              >
                                {record && <span className="text-accent"><IconStar size={12} /></span>}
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

function CurrentSet({
  step,
  item,
  originalExerciseId,
  workoutId,
  exercise,
  exercises,
  usedExerciseIds,
  canSwap,
  logs,
  totalSets,
  onSave,
  onSkip,
  onDelete,
  onSwap,
}: {
  step: SessionStep;
  item: PlanItem;
  originalExerciseId: ID;
  workoutId: ID;
  exercise: Exercise;
  exercises: Map<ID, Exercise>;
  usedExerciseIds: Set<ID>;
  canSwap: boolean;
  logs: SetLog[];
  totalSets: number;
  onSave: (v: { weightKg: number; reps: number; rir: number | null }) => void;
  onSkip: () => void;
  onDelete: (log: SetLog) => void;
  onSwap: (exerciseId: ID | null) => void;
}) {
  const previous = useLiveQuery(() => workoutRepo.lastLogsForExercise(step.exerciseId, workoutId), [step.exerciseId, workoutId]);
  const [swapOpen, setSwapOpen] = useState(false);
  const existing = logs.find((l) => l.exerciseId === step.exerciseId && l.setNumber === step.setNumber);
  const label = supersetLabel(step);
  const previousSame = previous?.find((l) => l.setNumber === step.setNumber);
  const increase = previous ? shouldIncrease(previous, item.sets, exercise) : false;
  const isSwapped = originalExerciseId !== exercise.id;

  return (
    <Card className="border-accent/40">
      <div className="flex items-start justify-between gap-3 mb-1">
        <div className="min-w-0">
          <p className="text-xs uppercase tracking-[0.12em] text-muted">
            {label ? `Supersatz ${label} · ` : ''}
            {exercise.muscleGroup}
            {canSwap && (
              <button
                type="button"
                className="ml-2 normal-case tracking-normal text-accent underline underline-offset-4 min-h-8"
                onClick={() => setSwapOpen((o) => !o)}
                aria-expanded={swapOpen}
              >
                {swapOpen ? 'Abbrechen' : isSwapped ? 'Variante ↻' : 'Variante wechseln'}
              </button>
            )}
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

      {increase && (
        <p
          className="mb-3 inline-block rounded-full bg-accent-soft text-accent px-3 py-1 text-sm font-medium"
          data-testid="increase-hint"
          title={`Letztes Mal in allen ${item.sets} Sätzen ${exercise.repMax}+ Wiederholungen`}
        >
          ↑ {increaseHintText(exercise)} · alle Sätze {exercise.repMax}+
        </p>
      )}

      {canSwap && swapOpen && (
        <div className="mb-3">
          {(
            <SwapList
              current={exercise}
              originalId={originalExerciseId}
              isSwapped={isSwapped}
              exercises={exercises}
              usedExerciseIds={usedExerciseIds}
              onPick={(id) => {
                setSwapOpen(false);
                onSwap(id);
              }}
            />
          )}
        </div>
      )}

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

/** Auswahl einer Variante: gleiche Muskelgruppe zuerst; Übungen, die schon in der Einheit sind, fehlen. */
function SwapList({
  current,
  originalId,
  isSwapped,
  exercises,
  usedExerciseIds,
  onPick,
}: {
  current: Exercise;
  originalId: ID;
  isSwapped: boolean;
  exercises: Map<ID, Exercise>;
  usedExerciseIds: Set<ID>;
  onPick: (exerciseId: ID | null) => void;
}) {
  const original = exercises.get(originalId);
  const candidates = [...exercises.values()]
    .filter((e) => e.active && !usedExerciseIds.has(e.id) && e.id !== originalId)
    .sort((a, b) => {
      const sa = a.muscleGroup === current.muscleGroup ? 0 : 1;
      const sb = b.muscleGroup === current.muscleGroup ? 0 : 1;
      return sa - sb || a.muscleGroup.localeCompare(b.muscleGroup, 'de') || a.name.localeCompare(b.name, 'de');
    });
  return (
    <ul className="mt-2 max-h-72 overflow-y-auto rounded-2xl border border-line divide-y divide-line" data-testid="swap-list">
      {isSwapped && original && (
        <li>
          <button type="button" className="w-full text-left px-3 py-3 text-accent" onClick={() => onPick(null)}>
            Zurück zu {original.name}
          </button>
        </li>
      )}
      {candidates.map((e) => (
        <li key={e.id}>
          <button type="button" className="w-full text-left px-3 py-3 flex justify-between gap-3" onClick={() => onPick(e.id)}>
            <span>{e.name}</span>
            <span className="text-xs text-muted shrink-0">{e.muscleGroup}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
