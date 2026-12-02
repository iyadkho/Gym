import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { habitRepo } from '../../data/habitRepo';
import { routineRepo } from '../../data/routineRepo';
import { formatShortDate } from '../../domain/dates';
import { currentStage, dayScore, groupByPhase, routinesToIcs, weekScore, weekSinceStart } from '../../domain/routines';
import type { Habit, HabitLog, Routine, RoutineLink, RoutineLog, RoutineStage, RoutineStep } from '../../domain/types';
import { Button, Card, Screen, SectionTitle } from '../../ui/components';
import { shareOrDownload } from '../../ui/download';
import { fmt } from '../../ui/format';
import { SubNav } from '../../ui/SubNav';
import { useToday } from '../../ui/useToday';
import { RoutineChecklist } from './RoutineChecklist';

export function useRoutineData() {
  return useLiveQuery(async () => {
    const [routines, steps, logs, habitLogs, habits] = await Promise.all([
      routineRepo.listRoutines(),
      routineRepo.listSteps(),
      routineRepo.listLogs(),
      habitRepo.listLogs(),
      habitRepo.list(),
    ]);
    return { routines, steps, logs, habitLogs, habits };
  }, []);
}

const pct = (v: number | null) => (v === null ? '–' : `${fmt(v * 100, 0)} %`);

export function RoutinesScreen() {
  const today = useToday();
  const data = useRoutineData();
  const [editing, setEditing] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  if (!data) return <Screen title="Routinen">{null}</Screen>;
  const { routines, steps, logs, habitLogs, habits } = data;
  const active = routines.filter((r) => r.active);
  const score = dayScore(routines, steps, logs, habitLogs, today);
  const week = weekScore(routines, steps, logs, habitLogs, today, today);
  const target = active[0]?.targetPct ?? 80;

  async function exportIcs() {
    const now = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    const res = await shareOrDownload(routinesToIcs(routines, steps, now), 'visiongym-routinen.ics', 'text/calendar', 'Routinen');
    setMessage(res === 'aborted' ? 'Abgebrochen.' : 'Kalenderdatei erstellt. Auf dem iPhone mit „Kalender“ öffnen und die Termine hinzufügen.');
  }

  return (
    <Screen title="Routinen" subtitle={formatShortDate(today)}>
      <SubNav current="routinen" />
      {routines.length === 0 ? (
        <Card>
          <p className="font-medium">Noch keine Routinen.</p>
          <p className="text-sm text-muted mt-1">Importiere personal.json (Version 2) unter ⚙️ Einstellungen.</p>
        </Card>
      ) : (
        <>
          <Card>
            <SectionTitle>Daily Habit Score</SectionTitle>
            <p className="text-4xl font-semibold tabular-nums" data-testid="routine-score">
              {score.done} / {score.total}
              <span className="text-lg text-muted font-normal ml-2">{pct(score.pct)}</span>
            </p>
            <p className="text-sm text-muted mt-1" data-testid="routine-week">
              Woche Ø {pct(week)} · Ziel {target} %
            </p>
          </Card>

          {routines.map((r) =>
            editing === r.id ? (
              <RoutineEditor key={r.id} routine={r} steps={steps.filter((s) => s.routineId === r.id)} habits={habits} onClose={() => setEditing(null)} />
            ) : (
              <RoutineCard
                key={r.id}
                routine={r}
                steps={steps}
                log={logs.find((l) => l.routineId === r.id && l.date === today)}
                habitLogs={habitLogs}
                today={today}
                onEdit={() => setEditing(r.id)}
              />
            ),
          )}

          <Card>
            <SectionTitle>Kalender</SectionTitle>
            <p className="text-sm text-muted">
              Termine für beide Routinen mit den Zeiten jeder Einführungsstufe – einmalig importieren, kein Sync.
            </p>
            <Button variant="secondary" className="w-full mt-3" onClick={exportIcs}>
              Kalenderdatei (.ics) erstellen
            </Button>
            {message && (
              <p role="status" className="text-sm text-accent mt-2">
                {message}
              </p>
            )}
          </Card>
        </>
      )}
    </Screen>
  );
}

/** Kopf einer Routine: Zeitfenster der aktuellen Stufe und Einführungswoche. */
export function RoutineHeader({ routine, today, score }: { routine: Routine; today: string; score?: { done: number; total: number } }) {
  const stage = currentStage(routine, today);
  const week = weekSinceStart(routine.startDate, today);
  return (
    <div className="flex items-start justify-between gap-3 mb-1">
      <div className="min-w-0">
        <h2 className="text-xl font-semibold">{routine.name}</h2>
        <p className="text-sm text-muted">
          {stage ? `${stage.start}–${stage.end}` : ''}
          {week === 0 ? ` · Start am ${formatShortDate(routine.startDate)}` : ` · Woche ${week} der Einführung`}
        </p>
      </div>
      {score && (
        <p className="text-lg font-semibold tabular-nums shrink-0">
          {score.done}/{score.total}
        </p>
      )}
    </div>
  );
}

function RoutineCard({
  routine,
  steps,
  log,
  habitLogs,
  today,
  onEdit,
}: {
  routine: Routine;
  steps: RoutineStep[];
  log: RoutineLog | undefined;
  habitLogs: HabitLog[];
  today: string;
  onEdit: () => void;
}) {
  const own = steps.filter((s) => s.routineId === routine.id);
  const score = dayScore([routine], own, log ? [log] : [], habitLogs, today);
  return (
    <Card className={routine.active ? '' : 'opacity-60'}>
      <RoutineHeader routine={routine} today={today} score={score} />
      {routine.timeOfDay === 'morning' && routine.active && <WakeTime routine={routine} log={log} today={today} />}
      {routine.active ? (
        <RoutineChecklist routine={routine} steps={steps} log={log} habitLogs={habitLogs} date={today} />
      ) : (
        <p className="text-sm text-muted">Pausiert.</p>
      )}
      <Button variant="ghost" size="sm" className="mt-2" onClick={onEdit}>
        Routine bearbeiten
      </Button>
    </Card>
  );
}

function WakeTime({ routine, log, today }: { routine: Routine; log: RoutineLog | undefined; today: string }) {
  return (
    <label className="flex items-center justify-between gap-3 text-sm text-muted my-2">
      Aufgestanden um (optional)
      <input
        type="time"
        aria-label="Aufstehzeit"
        value={log?.wakeTime ?? ''}
        onChange={(e) => routineRepo.setWakeTime(routine.id, today, e.target.value || null)}
        className="min-h-10 rounded-xl bg-canvas border border-line px-3 text-ink tabular-nums"
      />
    </label>
  );
}

// ---------------------------------------------------------------------------
// Bearbeiten: Startdatum, Stufen, Schritte (ohne Code-Änderung)
// ---------------------------------------------------------------------------

const field = 'mt-1 min-h-11 w-full rounded-xl bg-canvas border border-line px-3 text-base text-ink outline-none focus:border-accent';

const LINKS: { value: RoutineLink | ''; label: string }[] = [
  { value: '', label: 'Keine Verknüpfung' },
  { value: 'adhkar-morgen', label: 'Morgen-Adhkar' },
  { value: 'adhkar-schlaf', label: 'Schlaf-Adhkar' },
  { value: 'code', label: 'Personal Code' },
  { value: 'journal-morning', label: 'Morning Journal' },
  { value: 'journal-evening', label: 'Evening Journal' },
];

function RoutineEditor({ routine, steps, habits, onClose }: { routine: Routine; steps: RoutineStep[]; habits: Habit[]; onClose: () => void }) {
  const [startDate, setStartDate] = useState(routine.startDate);
  const [stages, setStages] = useState<RoutineStage[]>([...routine.stages].sort((a, b) => a.fromWeek - b.fromWeek));
  const [adding, setAdding] = useState(false);
  const phases = groupByPhase(steps).map((g) => g.phase);
  const sorted = [...steps].sort((a, b) => a.order - b.order);

  async function saveSettings() {
    await routineRepo.updateRoutine(routine.id, { startDate, stages });
    onClose();
  }

  return (
    <Card>
      <h2 className="text-xl font-semibold mb-3">{routine.name} bearbeiten</h2>
      <label className="text-sm text-muted">
        Beginn der Einführung (Woche 1)
        <input type="date" className={field} value={startDate} onChange={(e) => setStartDate(e.target.value)} aria-label="Beginn der Einführung" />
      </label>
      <div className="mt-3">
        <p className="text-sm text-muted mb-1">Einführungsstufen</p>
        <ul className="flex flex-col gap-2">
          {stages.map((st, i) => (
            <li key={i} className="grid grid-cols-[1fr_1fr_1fr] gap-2 items-end">
              <label className="text-xs text-muted">
                ab Woche
                <input
                  className={field}
                  inputMode="numeric"
                  value={st.fromWeek}
                  onChange={(e) => setStages((s) => s.map((x, j) => (j === i ? { ...x, fromWeek: Math.max(1, Number(e.target.value.replace(/\D/g, '')) || 1) } : x)))}
                  aria-label={`Stufe ${i + 1}: ab Woche`}
                />
              </label>
              <label className="text-xs text-muted">
                von
                <input type="time" className={field} value={st.start} onChange={(e) => setStages((s) => s.map((x, j) => (j === i ? { ...x, start: e.target.value } : x)))} aria-label={`Stufe ${i + 1}: von`} />
              </label>
              <label className="text-xs text-muted">
                bis
                <input type="time" className={field} value={st.end} onChange={(e) => setStages((s) => s.map((x, j) => (j === i ? { ...x, end: e.target.value } : x)))} aria-label={`Stufe ${i + 1}: bis`} />
              </label>
            </li>
          ))}
        </ul>
        <div className="flex gap-2 mt-2">
          <Button variant="secondary" size="sm" onClick={() => setStages((s) => [...s, { fromWeek: (s[s.length - 1]?.fromWeek ?? 0) + 2, start: s[s.length - 1]?.start ?? '06:00', end: s[s.length - 1]?.end ?? '06:45' }])}>
            + Stufe
          </Button>
          {stages.length > 1 && (
            <Button variant="ghost" size="sm" onClick={() => setStages((s) => s.slice(0, -1))}>
              Letzte Stufe entfernen
            </Button>
          )}
        </div>
      </div>
      <div className="flex gap-2 mt-3">
        <Button className="flex-1" onClick={saveSettings}>
          Speichern
        </Button>
        <Button variant="ghost" onClick={onClose}>
          Schliessen
        </Button>
      </div>
      <Button variant={routine.active ? 'danger' : 'secondary'} size="sm" className="w-full mt-2" onClick={() => routineRepo.updateRoutine(routine.id, { active: !routine.active })}>
        {routine.active ? 'Routine pausieren' : 'Routine fortsetzen'}
      </Button>

      <div className="mt-5">
        <SectionTitle>Punkte</SectionTitle>
        <ul className="flex flex-col divide-y divide-line">
          {sorted.map((s, i) => (
            <StepRow key={s.id} step={s} first={i === 0} last={i === sorted.length - 1} phases={phases} habits={habits} />
          ))}
        </ul>
        {adding ? (
          <StepForm
            initial={{ phase: phases[phases.length - 1] ?? '', label: '', details: null, link: null, habitId: null }}
            phases={phases}
            habits={habits}
            submitLabel="Punkt anlegen"
            onSubmit={async (v) => {
              await routineRepo.createStep(routine.id, v);
              setAdding(false);
            }}
            onCancel={() => setAdding(false)}
          />
        ) : (
          <Button variant="secondary" className="w-full mt-3" onClick={() => setAdding(true)}>
            + Neuer Punkt
          </Button>
        )}
      </div>
    </Card>
  );
}

function StepRow({ step, first, last, phases, habits }: { step: RoutineStep; first: boolean; last: boolean; phases: string[]; habits: Habit[] }) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <li className="py-3">
        <StepForm
          initial={step}
          phases={phases}
          habits={habits}
          submitLabel="Speichern"
          onSubmit={async (v) => {
            await routineRepo.updateStep(step.id, v);
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
        />
      </li>
    );
  }
  return (
    <li className="py-2.5 flex items-center gap-2">
      <button type="button" className="flex-1 min-w-0 text-left" onClick={() => setEditing(true)} aria-label={`${step.label} bearbeiten`}>
        <span className={`block text-sm ${step.active ? '' : 'text-muted line-through'}`}>{step.label}</span>
        <span className="block text-xs text-muted">{step.phase}</span>
      </button>
      <button type="button" className="min-h-9 w-9 rounded-lg border border-line disabled:opacity-30" disabled={first} onClick={() => routineRepo.moveStep(step.id, -1)} aria-label={`${step.label} nach oben`}>
        ↑
      </button>
      <button type="button" className="min-h-9 w-9 rounded-lg border border-line disabled:opacity-30" disabled={last} onClick={() => routineRepo.moveStep(step.id, 1)} aria-label={`${step.label} nach unten`}>
        ↓
      </button>
      <button type="button" className="min-h-9 px-2 rounded-lg border border-line text-xs" onClick={() => routineRepo.setStepActive(step.id, !step.active)}>
        {step.active ? 'Aus' : 'An'}
      </button>
    </li>
  );
}

function StepForm({
  initial,
  phases,
  habits,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial: Pick<RoutineStep, 'phase' | 'label' | 'details' | 'link' | 'habitId'>;
  phases: string[];
  habits: Habit[];
  submitLabel: string;
  onSubmit: (v: Pick<RoutineStep, 'phase' | 'label' | 'details' | 'link' | 'habitId'>) => void;
  onCancel: () => void;
}) {
  const [phase, setPhase] = useState(initial.phase);
  const [label, setLabel] = useState(initial.label);
  const [details, setDetails] = useState(initial.details ?? '');
  const [link, setLink] = useState<RoutineLink | ''>(initial.link ?? '');
  const [habitId, setHabitId] = useState(initial.habitId ?? '');
  const valid = label.trim() && phase.trim();
  return (
    <div className="flex flex-col gap-2 mt-2">
      <label className="text-sm text-muted">
        Punkt
        <input className={field} value={label} onChange={(e) => setLabel(e.target.value)} aria-label="Name des Punkts" />
      </label>
      <label className="text-sm text-muted">
        Phase
        <input className={field} value={phase} onChange={(e) => setPhase(e.target.value)} list="routine-phases" aria-label="Phase" />
        <datalist id="routine-phases">
          {phases.map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>
      </label>
      <label className="text-sm text-muted">
        Details (optional)
        <textarea className={`${field} py-2`} rows={2} value={details} onChange={(e) => setDetails(e.target.value)} aria-label="Details" />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-sm text-muted">
          Verknüpfung
          <select className={field} value={link} onChange={(e) => setLink(e.target.value as RoutineLink | '')} aria-label="Verknüpfung">
            {LINKS.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-muted">
          Automatisch durch Habit
          <select className={field} value={habitId} onChange={(e) => setHabitId(e.target.value)} aria-label="Automatisch durch Habit">
            <option value="">Keiner</option>
            {habits.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex gap-2">
        <Button
          className="flex-1"
          disabled={!valid}
          onClick={() => onSubmit({ phase: phase.trim(), label: label.trim(), details: details.trim() || null, link: link || null, habitId: habitId || null })}
        >
          {submitLabel}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Abbrechen
        </Button>
      </div>
    </div>
  );
}
