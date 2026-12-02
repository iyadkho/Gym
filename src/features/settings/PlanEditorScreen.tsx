import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import { navigate } from '../../app/navigation';
import { planRepo, type ExerciseInput, type PlanDayInput } from '../../data/planRepo';
import { workoutRepo } from '../../data/workoutRepo';
import { weekdayName } from '../../domain/dates';
import { planDayLabel } from '../../domain/planning';
import { buildSteps, positionLabel } from '../../domain/session';
import type { Exercise, ID, PlanDay, PlanItem, Weekday } from '../../domain/types';
import { Button, Card, SectionTitle } from '../../ui/components';

const WEEKDAYS: Weekday[] = [1, 2, 3, 4, 5, 6, 7];

const input =
  'min-h-12 w-full rounded-xl bg-canvas border border-line px-3 text-base outline-none focus:border-accent';

export function PlanEditorScreen() {
  const data = useLiveQuery(async () => {
    const [days, exercises, active] = await Promise.all([planRepo.listPlanDays(), planRepo.listExercises(), workoutRepo.getActive()]);
    const items = new Map<ID, PlanItem[]>();
    for (const d of days) items.set(d.id, await planRepo.listItems(d.id));
    return { days, exercises, items, active: active ?? null, muscleGroups: await planRepo.muscleGroups() };
  }, []);
  const [newDayOpen, setNewDayOpen] = useState(false);
  const [newExerciseOpen, setNewExerciseOpen] = useState(false);

  return (
    <div className="px-4 pt-[max(env(safe-area-inset-top),1rem)] pb-28 max-w-xl mx-auto">
      <button type="button" className="text-accent min-h-11 -ml-1 px-1" onClick={() => navigate('einstellungen')} aria-label="Zurück zu Einstellungen">
        ‹ Einstellungen
      </button>
      <h1 className="text-3xl font-semibold tracking-tight mb-1">Trainingsplan</h1>
      <p className="text-muted mb-4">Änderungen gelten für künftige Einheiten. Der Verlauf bleibt unverändert.</p>

      {!data ? null : data.active ? (
        <Card>
          <p className="font-medium">Während eine Einheit läuft, ist der Plan gesperrt.</p>
          <p className="text-sm text-muted mt-1">So verschiebt sich das laufende Training nicht.</p>
          <Button className="w-full mt-4" onClick={() => navigate('training')}>
            Zum Training
          </Button>
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          <SectionTitle>Trainingstage</SectionTitle>
          {data.days.map((d) => (
            <DayEditor key={d.id} day={d} items={data.items.get(d.id) ?? []} exercises={data.exercises} />
          ))}
          {newDayOpen ? (
            <Card>
              <SectionTitle>Neuer Trainingstag</SectionTitle>
              <DayForm
                initial={{ name: '', weekday: 6, focus: '' }}
                submitLabel="Tag anlegen"
                onCancel={() => setNewDayOpen(false)}
                onSubmit={async (v) => {
                  await planRepo.createPlanDay(v);
                  setNewDayOpen(false);
                }}
              />
            </Card>
          ) : (
            <Button variant="secondary" size="lg" onClick={() => setNewDayOpen(true)}>
              + Trainingstag hinzufügen
            </Button>
          )}

          <div className="mt-4">
            <SectionTitle>Übungskatalog</SectionTitle>
          </div>
          {newExerciseOpen ? (
            <Card>
              <SectionTitle>Neue Übung</SectionTitle>
              <ExerciseForm
                initial={{ name: '', muscleGroup: '', repMin: 8, repMax: 12, restSeconds: 120, assisted: false }}
                muscleGroups={data.muscleGroups}
                submitLabel="Übung anlegen"
                onCancel={() => setNewExerciseOpen(false)}
                onSubmit={async (v) => {
                  await planRepo.createExercise(v);
                  setNewExerciseOpen(false);
                }}
              />
            </Card>
          ) : (
            <Button variant="secondary" size="lg" onClick={() => setNewExerciseOpen(true)}>
              + Neue Übung
            </Button>
          )}
          <CatalogCard count={data.exercises.length}>
            <ul className="divide-y divide-line">
              {[...data.exercises]
                .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, 'de'))
                .map((e) => (
                  <ExerciseRow key={e.id} exercise={e} muscleGroups={data.muscleGroups} />
                ))}
            </ul>
          </CatalogCard>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function CatalogCard({ count, children }: { count: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <button type="button" className="w-full text-left font-medium min-h-10" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="text-muted mr-1">{open ? '▾' : '▸'}</span>
        Alle Übungen ({count})
      </button>
      {open && children}
    </Card>
  );
}

function DayEditor({ day, items, exercises }: { day: PlanDay; items: PlanItem[]; exercises: Exercise[] }) {
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState('');
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const steps = buildSteps(items);
  const labelOf = (itemId: ID) => {
    const s = steps.find((x) => x.planItemId === itemId);
    return s ? positionLabel(s) : '';
  };
  const totalSets = items.reduce((s, i) => s + i.sets, 0);
  const inDay = new Set(items.map((i) => i.exerciseId));

  async function remove() {
    if (!window.confirm(`"${planDayLabel(day)}" aus dem Plan entfernen? Bereits geloggte Einheiten bleiben im Verlauf.`)) return;
    await planRepo.removePlanDay(day.id);
  }

  return (
    <Card>
      {editing ? (
        <DayForm
          initial={{ name: day.name, weekday: day.weekday, focus: day.focus }}
          submitLabel="Speichern"
          onCancel={() => setEditing(false)}
          onSubmit={async (v) => {
            await planRepo.updatePlanDay(day.id, v);
            setEditing(false);
          }}
        />
      ) : (
        <div className="flex items-start justify-between gap-2">
          <button type="button" className="text-left flex-1 min-w-0" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={`${planDayLabel(day)} ${open ? 'zuklappen' : 'aufklappen'}`}>
            <h2 className="text-xl font-semibold">
              <span className="text-muted mr-1">{open ? '▾' : '▸'}</span>
              {planDayLabel(day)}
            </h2>
            <p className="text-sm text-muted">
              {weekdayName(day.weekday)}
              {day.focus ? ` · ${day.focus}` : ''} · {items.length} {items.length === 1 ? 'Übung' : 'Übungen'} · {totalSets} {totalSets === 1 ? 'Satz' : 'Sätze'}
            </p>
          </button>
          <div className="flex gap-1 shrink-0">
            <Button variant="secondary" size="sm" onClick={() => setEditing(true)} aria-label={`${day.name} bearbeiten`}>
              Bearbeiten
            </Button>
            <Button variant="danger" size="sm" onClick={remove} aria-label={`${day.name} entfernen`}>
              Entfernen
            </Button>
          </div>
        </div>
      )}

      {open && (
      <>
      <ol className="mt-3 flex flex-col gap-2">
        {items.map((it, idx) => {
          const ex = byId.get(it.exerciseId);
          const next = items[idx + 1];
          const inSuperset = !!it.supersetGroup;
          const linkedToNext = inSuperset && next?.supersetGroup === it.supersetGroup;
          return (
            <li key={it.id} className={`rounded-2xl border p-2.5 ${inSuperset ? 'border-accent/40' : 'border-line'}`}>
              <div className="flex items-baseline gap-2">
                <span className="text-sm text-muted w-7 shrink-0">{labelOf(it.id)}</span>
                <span className={`flex-1 font-medium ${ex?.active === false ? 'text-muted line-through' : ''}`}>{ex?.name ?? 'Unbekannte Übung'}</span>
                <span className="text-xs text-muted">{ex ? `${ex.repMin}–${ex.repMax}` : ''}</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 mt-2 pl-9">
                <div className="flex items-center rounded-xl border border-line">
                  <button type="button" className="min-h-10 w-10" aria-label={`${ex?.name}: Satz weniger`} onClick={() => planRepo.setItemSets(it.id, it.sets - 1)}>
                    −
                  </button>
                  <span className="min-w-14 text-center text-sm tabular-nums">{it.sets} Sätze</span>
                  <button type="button" className="min-h-10 w-10" aria-label={`${ex?.name}: Satz mehr`} onClick={() => planRepo.setItemSets(it.id, it.sets + 1)}>
                    +
                  </button>
                </div>
                <IconBtn label={`${ex?.name} nach oben`} disabled={idx === 0} onClick={() => planRepo.moveItem(it.id, -1)}>
                  ↑
                </IconBtn>
                <IconBtn label={`${ex?.name} nach unten`} disabled={idx === items.length - 1} onClick={() => planRepo.moveItem(it.id, 1)}>
                  ↓
                </IconBtn>
                {inSuperset ? (
                  <IconBtn label={`${ex?.name}: Supersatz lösen`} onClick={() => planRepo.unlink(it.id)} wide>
                    Supersatz lösen
                  </IconBtn>
                ) : null}
                {!linkedToNext && next && (
                  <IconBtn label={`${ex?.name}: mit nächster Übung als Supersatz`} onClick={() => planRepo.linkWithNext(it.id)} wide>
                    + Supersatz mit nächster
                  </IconBtn>
                )}
                <IconBtn
                  label={`${ex?.name} entfernen`}
                  danger
                  onClick={async () => {
                    if (window.confirm(`${ex?.name ?? 'Übung'} aus ${day.name} entfernen?`)) await planRepo.removeItem(it.id);
                  }}
                >
                  ✕
                </IconBtn>
              </div>
            </li>
          );
        })}
      </ol>

      <div className="flex gap-2 mt-3">
        <select
          aria-label={`Übung zu ${day.name} hinzufügen`}
          className={`${input} flex-1 min-w-0`}
          value={adding}
          onChange={(e) => setAdding(e.target.value)}
        >
          <option value="">Übung hinzufügen …</option>
          {exercises
            .filter((e) => e.active && !inDay.has(e.id))
            .map((e) => (
              <option key={e.id} value={e.id}>
                {e.name} ({e.muscleGroup})
              </option>
            ))}
        </select>
        <Button
          size="md"
          disabled={!adding}
          onClick={async () => {
            await planRepo.addItem(day.id, adding);
            setAdding('');
          }}
        >
          Hinzufügen
        </Button>
      </div>
      </>
      )}
    </Card>
  );
}

function IconBtn({
  children,
  label,
  onClick,
  disabled,
  danger,
  wide,
}: {
  children: ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  wide?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`min-h-10 ${wide ? 'px-3 text-sm' : 'w-10'} rounded-xl border disabled:opacity-30 ${danger ? 'border-crit/40 text-crit' : 'border-line'}`}
    >
      {children}
    </button>
  );
}

function DayForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial: PlanDayInput;
  submitLabel: string;
  onSubmit: (v: PlanDayInput) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial.name);
  const [weekday, setWeekday] = useState<Weekday>(initial.weekday);
  const [focus, setFocus] = useState(initial.focus);
  const valid = name.trim().length > 0;
  return (
    <div className="flex flex-col gap-2">
      <label className="text-sm text-muted">
        Name
        <input className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Torso C" aria-label="Name des Trainingstags" />
      </label>
      <label className="text-sm text-muted">
        Wochentag
        <select className={input} value={weekday} onChange={(e) => setWeekday(Number(e.target.value) as Weekday)} aria-label="Wochentag">
          {WEEKDAYS.map((w) => (
            <option key={w} value={w}>
              {weekdayName(w)}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm text-muted">
        Fokus (optional)
        <input className={input} value={focus} onChange={(e) => setFocus(e.target.value)} placeholder="z. B. Torso" aria-label="Fokus" />
      </label>
      <div className="flex gap-2 mt-2">
        <Button className="flex-1" disabled={!valid} onClick={() => onSubmit({ name: name.trim(), weekday, focus: focus.trim() })}>
          {submitLabel}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Abbrechen
        </Button>
      </div>
    </div>
  );
}

function ExerciseRow({ exercise, muscleGroups }: { exercise: Exercise; muscleGroups: string[] }) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <li className="py-3">
        <ExerciseForm
          initial={exercise}
          muscleGroups={muscleGroups}
          submitLabel="Speichern"
          onCancel={() => setEditing(false)}
          onSubmit={async (v) => {
            await planRepo.updateExercise(exercise.id, v);
            setEditing(false);
          }}
        />
        <Button
          variant={exercise.active ? 'danger' : 'secondary'}
          size="sm"
          className="w-full mt-2"
          onClick={async () => {
            await planRepo.setExerciseActive(exercise.id, !exercise.active);
            setEditing(false);
          }}
        >
          {exercise.active ? 'Deaktivieren (Verlauf bleibt)' : 'Wieder aktivieren'}
        </Button>
      </li>
    );
  }
  return (
    <li>
      <button type="button" className="w-full text-left py-3 flex items-baseline gap-2" onClick={() => setEditing(true)} aria-label={`${exercise.name} bearbeiten`}>
        <span className={`flex-1 ${exercise.active ? '' : 'text-muted line-through'}`}>{exercise.name}</span>
        <span className="text-xs text-muted shrink-0">
          {exercise.muscleGroup} · {exercise.repMin}–{exercise.repMax} · {exercise.restSeconds} s{exercise.assisted ? ' · unterstützt' : ''}
        </span>
      </button>
    </li>
  );
}

function ExerciseForm({
  initial,
  muscleGroups,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial: ExerciseInput;
  muscleGroups: string[];
  submitLabel: string;
  onSubmit: (v: ExerciseInput) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial.name);
  const [muscleGroup, setMuscleGroup] = useState(initial.muscleGroup);
  const [repMin, setRepMin] = useState(String(initial.repMin));
  const [repMax, setRepMax] = useState(String(initial.repMax));
  const [rest, setRest] = useState(String(initial.restSeconds));
  const [assisted, setAssisted] = useState(initial.assisted);
  const rMin = Number(repMin);
  const rMax = Number(repMax);
  const r = Number(rest);
  const error = !name.trim()
    ? 'Name fehlt.'
    : !muscleGroup.trim()
      ? 'Muskelgruppe fehlt.'
      : !(Number.isInteger(rMin) && rMin >= 1 && Number.isInteger(rMax) && rMax >= rMin)
        ? 'Wiederholungen: von ≥ 1 und bis ≥ von.'
        : !(Number.isInteger(r) && r >= 0 && r <= 900)
          ? 'Pause: 0 bis 900 Sekunden.'
          : null;
  return (
    <div className="flex flex-col gap-2">
      <label className="text-sm text-muted">
        Name
        <input className={input} value={name} onChange={(e) => setName(e.target.value)} aria-label="Name der Übung" />
      </label>
      <label className="text-sm text-muted">
        Muskelgruppe
        <input className={input} value={muscleGroup} onChange={(e) => setMuscleGroup(e.target.value)} list="muscle-groups" aria-label="Muskelgruppe" />
        <datalist id="muscle-groups">
          {muscleGroups.map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
      </label>
      <div className="grid grid-cols-3 gap-2">
        <label className="text-sm text-muted">
          Wdh. von
          <input className={input} inputMode="numeric" value={repMin} onChange={(e) => setRepMin(e.target.value.replace(/\D/g, ''))} aria-label="Wiederholungen von" />
        </label>
        <label className="text-sm text-muted">
          bis
          <input className={input} inputMode="numeric" value={repMax} onChange={(e) => setRepMax(e.target.value.replace(/\D/g, ''))} aria-label="Wiederholungen bis" />
        </label>
        <label className="text-sm text-muted">
          Pause (s)
          <input className={input} inputMode="numeric" value={rest} onChange={(e) => setRest(e.target.value.replace(/\D/g, ''))} aria-label="Pause in Sekunden" />
        </label>
      </div>
      <label className="flex items-center gap-3 min-h-12 text-base">
        <input type="checkbox" className="h-5 w-5 accent-[#8be8cb]" checked={assisted} onChange={(e) => setAssisted(e.target.checked)} />
        Unterstützt (Gewicht = Unterstützung, weniger ist besser)
      </label>
      {error && <p className="text-sm text-crit">{error}</p>}
      <div className="flex gap-2 mt-1">
        <Button
          className="flex-1"
          disabled={!!error}
          onClick={() => onSubmit({ name: name.trim(), muscleGroup: muscleGroup.trim(), repMin: rMin, repMax: rMax, restSeconds: r, assisted })}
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
