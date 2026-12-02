import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { habitRepo, type HabitInput } from '../../data/habitRepo';
import { workoutRepo } from '../../data/workoutRepo';
import { addDays, formatShortDate, weekdayShort } from '../../domain/dates';
import {
  amountInPeriod,
  goldilocks,
  habitBalance,
  identityVotes,
  isScheduledOn,
  habitQuota,
  habitStartDate,
  habitStreak,
  periodStart,
  previousPeriodStart,
  type WO,
} from '../../domain/habits';
import type { Habit, HabitLog, TimeOfDay, Weekday } from '../../domain/types';
import { settingsRepo, SETTING_KEYS } from '../../data/settingsRepo';
import { Button, Card, Screen, SectionTitle } from '../../ui/components';
import { fmt } from '../../ui/format';
import { SubNav } from '../../ui/SubNav';
import { useToday } from '../../ui/useToday';
import { HabitEntryForm, parseAmount } from './HabitEntryForm';
import { balanceClass, balanceText, entryValueText, formatAmount, periodWord, streakText, targetText } from './habitText';

const WEEKDAYS: Weekday[] = [1, 2, 3, 4, 5, 6, 7];

export function HabitsScreen() {
  const today = useToday();
  const data = useLiveQuery(async () => {
    const [habits, logs, workouts] = await Promise.all([habitRepo.list(), habitRepo.listLogs(), workoutRepo.listAll()]);
    return { habits, logs, workouts };
  }, []);
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [showPaused, setShowPaused] = useState(false);

  if (!data) return <Screen title="Habits">{null}</Screen>;
  const { habits, logs, workouts } = data;

  const habit = habits.find((h) => h.id === selected);
  if (habit) return <HabitDetail habit={habit} logs={logs} workouts={workouts} today={today} onBack={() => setSelected(null)} />;

  if (creating) {
    return (
      <Screen title="Neuer Habit" back={{ label: 'Habits', onClick: () => setCreating(false) }}>
        <Card>
          <HabitForm
            initial={{ name: '', period: 'week', targetCount: 1, unit: null, measure: 'count', inputType: 'check', weekdays: [], identity: null, cue: null, miniVersion: null, timeOfDay: null }}
            submitLabel="Habit anlegen"
            onSubmit={async (v) => {
              await habitRepo.create(v);
              setCreating(false);
            }}
            onCancel={() => setCreating(false)}
          />
        </Card>
      </Screen>
    );
  }

  const active = habits.filter((h) => h.active);
  const paused = habits.filter((h) => !h.active);

  return (
    <Screen
      title="Habits"
      subtitle={`${active.length} aktiv${paused.length ? ` · ${paused.length} pausiert` : ''}`}
      action={
        <Button size="sm" onClick={() => setCreating(true)}>
          + Neu
        </Button>
      }
    >
      <SubNav current={null} />
      {habits.length === 0 && (
        <Card>
          <p className="font-medium">Noch keine Habits.</p>
          <p className="text-sm text-muted mt-1">Lege einen an oder importiere personal.json unter Einstellungen.</p>
        </Card>
      )}
      {active.map((h) => (
        <HabitCard key={h.id} habit={h} logs={logs} workouts={workouts} today={today} onOpen={() => setSelected(h.id)} />
      ))}
      {paused.length > 0 && (
        <Card>
          <button type="button" className="w-full text-left font-medium min-h-10" onClick={() => setShowPaused((o) => !o)} aria-expanded={showPaused}>
            <span className="text-muted mr-1">{showPaused ? '▾' : '▸'}</span>
            Pausiert ({paused.length})
          </button>
          {showPaused && (
            <ul className="divide-y divide-line">
              {paused.map((h) => (
                <li key={h.id}>
                  <button type="button" className="w-full text-left py-3 flex justify-between" onClick={() => setSelected(h.id)}>
                    <span className="text-muted">{h.name}</span>
                    <span className="text-sm text-muted">{targetText(h)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </Screen>
  );
}

// ---------------------------------------------------------------------------

/** Letzte 8 Perioden als Punkte (gefüllt = Ziel erreicht, Ring = nicht erreicht, umrandet = laufend). */
function PeriodDots({ habit, logs, workouts, today }: { habit: Habit; logs: HabitLog[]; workouts: WO[]; today: string }) {
  const first = periodStart(habitStartDate(habit, logs), habit.period);
  const periods: string[] = [];
  let p = periodStart(today, habit.period);
  for (let i = 0; i < 8; i++) {
    periods.unshift(p);
    p = previousPeriodStart(p, habit.period);
  }
  return (
    <div className="flex gap-1.5 items-center" aria-hidden>
      {periods.map((start, i) => {
        const before = start < first;
        const q = habitQuota(amountInPeriod(habit, logs, workouts, start), habit.targetCount);
        const current = i === periods.length - 1;
        return (
          <span
            key={start}
            className={`h-3 w-3 rounded-full ${before ? 'bg-transparent' : q >= 1 ? 'bg-accent' : q > 0 ? 'bg-accent/40' : 'bg-line'} ${current ? 'ring-2 ring-offset-2 ring-offset-surface ring-accent/50' : ''}`}
          />
        );
      })}
    </div>
  );
}

function HabitCard({ habit, logs, workouts, today, onOpen }: { habit: Habit; logs: HabitLog[]; workouts: WO[]; today: string; onOpen: () => void }) {
  const amount = amountInPeriod(habit, logs, workouts, today);
  const quota = habitQuota(amount, habit.targetCount);
  const streak = habitStreak(habit, logs, workouts, today);
  const balance = habitBalance(habit, logs, workouts, today);
  return (
    <button type="button" onClick={onOpen} className="text-left rounded-3xl bg-surface border border-line p-4" aria-label={`${habit.name} öffnen`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-lg font-semibold">{habit.name}</p>
          <p className="text-sm text-muted">
            {targetText(habit)}
            {habit.source === 'workouts'
              ? ' · automatisch'
              : habit.weekdays.length
                ? ` · ${habit.weekdays.map(weekdayShort).join(', ')}`
                : ' · keine Tage (nicht auf „Heute“)'}
          </p>
        </div>
        <span className={`text-xs rounded-full px-2 py-1 shrink-0 ${balanceClass(balance)}`} data-testid={`balance-${habit.name}`}>
          {balanceText(habit, balance)}
        </span>
      </div>
      <div className="flex items-end justify-between gap-3 mt-3">
        <div>
          <p className="text-2xl font-semibold tabular-nums">
            {formatAmount(habit, amount)} / {formatAmount(habit, habit.targetCount)}
            <span className="text-sm text-muted font-normal ml-2">{Math.round(quota * 100)} % {periodWord(habit)}</span>
          </p>
          <p className="text-sm text-muted">Serie: {streakText(habit, streak)}</p>
        </div>
        <PeriodDots habit={habit} logs={logs} workouts={workouts} today={today} />
      </div>
      {habit.identity && (
        <p className="text-sm mt-2" data-testid={`votes-${habit.name}`}>
          <span className="text-accent font-semibold tabular-nums">{identityVotes(habit, logs, workouts, `${today.slice(0, 4)}-01-01`)}</span>
          <span className="text-muted"> Stimmen dieses Jahr: </span>
          {habit.identity}
        </p>
      )}
    </button>
  );
}

function HabitDetail({ habit, logs, workouts, today, onBack }: { habit: Habit; logs: HabitLog[]; workouts: WO[]; today: string; onBack: () => void }) {
  const [editing, setEditing] = useState(false);
  const own = logs.filter((l) => l.habitId === habit.id).sort((a, b) => b.date.localeCompare(a.date));
  const amount = amountInPeriod(habit, logs, workouts, today);
  const balance = habitBalance(habit, logs, workouts, today);
  const streak = habitStreak(habit, logs, workouts, today);
  const auto = habit.source === 'workouts';

  return (
    <Screen title={habit.name} subtitle={`${targetText(habit)}${habit.active ? '' : ' · pausiert'}`} back={{ label: 'Habits', onClick: onBack }}>
      <Card>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <p className="text-xs uppercase tracking-[0.12em] text-muted">{periodWord(habit)}</p>
            <p className="text-2xl font-semibold tabular-nums">
              {formatAmount(habit, amount)} / {formatAmount(habit, habit.targetCount)}
            </p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-[0.12em] text-muted">Serie</p>
            <p className="text-2xl font-semibold tabular-nums">{streakText(habit, streak)}</p>
          </div>
        </div>
        <div className="mt-4 rounded-2xl bg-canvas border border-line p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs uppercase tracking-[0.12em] text-muted">Bilanz {balance.from.slice(0, 4)}</p>
            <span className={`text-xs rounded-full px-2 py-1 ${balanceClass(balance)}`}>{balanceText(habit, balance)}</span>
          </div>
          <p className="mt-2 tabular-nums" data-testid="balance-detail">
            <span className="text-xl font-semibold">{formatAmount(habit, balance.actual)}</span>
            <span className="text-muted"> von {formatAmount(habit, balance.yearTarget)} im Jahr</span>
          </p>
          <p className="text-sm text-muted">
            Soll bis gestern: {habit.measure === 'sum' ? formatAmount(habit, balance.expected) : fmt(balance.expected, 1)}
            {balance.from > `${balance.from.slice(0, 4)}-01-01` ? ` (ab ${formatShortDate(balance.from)})` : ''}
          </p>
          <p className="text-xs text-muted mt-1">Ein starker Monat gleicht einen schwachen aus. Was du heute machst, zählt sofort. Das Jahr startet am 1.1. bei 0.</p>
        </div>
      </Card>

      <GoldilocksHint habit={habit} logs={logs} workouts={workouts} today={today} />

      {(habit.identity || habit.cue || habit.miniVersion) && (
        <Card>
          {habit.identity && (
            <p>
              <span className="text-accent font-semibold tabular-nums">{identityVotes(habit, logs, workouts)}</span>
              <span className="text-muted"> Stimmen für: </span>
              <span className="font-medium">{habit.identity}</span>
            </p>
          )}
          {habit.cue && <p className="text-sm text-muted mt-2">Auslöser: {habit.cue}</p>}
          {habit.miniVersion && <p className="text-sm text-muted mt-1">Mini-Version (2 Minuten): {habit.miniVersion}</p>}
        </Card>
      )}

      {auto && (
        <Card>
          <p className="text-sm text-muted">Dieser Habit zählt abgeschlossene Trainingseinheiten automatisch. Einträge sind nicht nötig.</p>
        </Card>
      )}

      {!auto && <MonthCalendar habit={habit} logs={logs} today={today} />}

      {!auto && habit.active && <Backfill habit={habit} today={today} />}

      <Card>
        {editing ? (
          <HabitForm
            initial={habit}
            restricted={auto}
            submitLabel="Speichern"
            onSubmit={async (v) => {
              await habitRepo.update(habit.id, v);
              setEditing(false);
            }}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <div className="flex flex-col gap-2">
            <Button variant="secondary" onClick={() => setEditing(true)}>
              Bearbeiten
            </Button>
            <Button variant={habit.active ? 'danger' : 'primary'} onClick={() => habitRepo.setActive(habit.id, !habit.active)}>
              {habit.active ? 'Pausieren' : 'Fortsetzen'}
            </Button>
            <p className="text-xs text-muted">Umbenennen behält den Verlauf. Für einen echten Wechsel (z. B. andere Sprache) diesen Habit pausieren und einen neuen anlegen.</p>
          </div>
        )}
      </Card>

      {!auto && (
        <Card>
          <SectionTitle>Verlauf</SectionTitle>
          {own.length === 0 ? (
            <p className="text-sm text-muted">Noch keine Einträge.</p>
          ) : (
            <ul className="divide-y divide-line" data-testid="habit-history">
              {own.slice(0, 60).map((l) => (
                <LogRow key={l.id} habit={habit} log={l} />
              ))}
            </ul>
          )}
        </Card>
      )}
    </Screen>
  );
}

function Backfill({ habit, today }: { habit: Habit; today: string }) {
  const [date, setDate] = useState(addDays(today, -1));
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Für einen anderen Tag nachtragen
      </Button>
    );
  }
  return (
    <Card>
      <SectionTitle>Nachtragen</SectionTitle>
      <label className="text-sm text-muted">
        Datum
        <input
          type="date"
          value={date}
          max={today}
          onChange={(e) => setDate(e.target.value)}
          aria-label="Datum zum Nachtragen"
          className="mt-1 mb-3 min-h-12 w-full rounded-xl bg-canvas border border-line px-3 text-base text-ink outline-none focus:border-accent"
        />
      </label>
      {habit.inputType === 'check' ? (
        <div className="flex gap-2">
          <Button
            className="flex-1"
            disabled={!date || date > today}
            onClick={async () => {
              await habitRepo.logOn(habit.id, date);
              setOpen(false);
            }}
          >
            Als erledigt eintragen
          </Button>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Abbrechen
          </Button>
        </div>
      ) : (
        <HabitEntryForm
          habit={habit}
          initialValue={null}
          submitLabel="Eintragen"
          onSubmit={async (value, note) => {
            if (!date || date > today) return;
            await habitRepo.logOn(habit.id, date, value, note);
            setOpen(false);
          }}
          onCancel={() => setOpen(false)}
        />
      )}
    </Card>
  );
}

function LogRow({ habit, log }: { habit: Habit; log: HabitLog }) {
  const [editing, setEditing] = useState(false);
  const date = formatShortDate(log.date);
  if (editing && habit.inputType !== 'check') {
    return (
      <li className="py-3">
        <p className="text-sm text-muted mb-2">{date}</p>
        <HabitEntryForm
          habit={habit}
          initialValue={log.value}
          initialNote={log.note}
          onSubmit={async (value, note) => {
            await habitRepo.updateLog(log.id, { value, note });
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
        />
      </li>
    );
  }
  return (
    <li className="py-2.5 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm">
          {date} · <span className="tabular-nums">{entryValueText(habit, log.value)}</span>
        </p>
        {log.note && <p className="text-sm text-muted break-words">{log.note}</p>}
      </div>
      <span className="flex gap-1.5 shrink-0">
        {habit.inputType !== 'check' && (
          <button type="button" className="min-h-9 px-3 rounded-lg border border-line text-sm" onClick={() => setEditing(true)} aria-label={`Eintrag vom ${date} ändern`}>
            Ändern
          </button>
        )}
        <button
          type="button"
          className="min-h-9 w-9 rounded-lg border border-line text-muted"
          aria-label={`Eintrag vom ${date} löschen`}
          onClick={async () => {
            if (window.confirm(`Eintrag vom ${date} löschen?`)) await habitRepo.removeLog(log.id);
          }}
        >
          ✕
        </button>
      </span>
    </li>
  );
}

// ---------------------------------------------------------------------------

const fieldClass = 'mt-1 min-h-12 w-full rounded-xl bg-canvas border border-line px-3 text-base text-ink outline-none focus:border-accent';

function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string; disabled?: boolean }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="mt-1 grid gap-1 rounded-xl bg-canvas border border-line p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
          className={`min-h-10 rounded-lg text-sm disabled:opacity-30 ${value === o.value ? 'bg-accent text-canvas font-semibold' : 'text-muted'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function HabitForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
  restricted = false,
}: {
  initial: HabitInput;
  submitLabel: string;
  onSubmit: (v: HabitInput) => void;
  onCancel: () => void;
  /** Krafttraining (automatisch): nur Name und Ziel änderbar. */
  restricted?: boolean;
}) {
  const [name, setName] = useState(initial.name);
  const [period, setPeriod] = useState(initial.period);
  const [measure, setMeasure] = useState(initial.measure);
  const [target, setTarget] = useState(fmt(initial.targetCount, 2));
  const [unit, setUnit] = useState(initial.unit ?? '');
  const [inputType, setInputType] = useState(initial.inputType);
  const [weekdays, setWeekdays] = useState<Weekday[]>(initial.weekdays);
  const [identity, setIdentity] = useState(initial.identity ?? '');
  const [cue, setCue] = useState(initial.cue ?? '');
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay | ''>(initial.timeOfDay ?? '');
  const [miniVersion, setMiniVersion] = useState(initial.miniVersion ?? '');

  const targetValue = parseAmount(target.replace(/'/g, ''));
  const effectiveInput = measure === 'sum' ? 'number' : inputType;
  const error = !name.trim()
    ? 'Name fehlt.'
    : targetValue === null
      ? 'Ziel muss grösser als 0 sein.'
      : measure === 'count' && !Number.isInteger(targetValue)
        ? 'Bei "Anzahl" ist das Ziel eine ganze Zahl.'
        : null;

  function toggleDay(d: Weekday) {
    setWeekdays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d].sort((a, b) => a - b)));
  }

  return (
    <div className="flex flex-col gap-3">
      <label className="text-sm text-muted">
        Name
        <input className={fieldClass} value={name} onChange={(e) => setName(e.target.value)} aria-label="Name des Habits" placeholder="z. B. Französisch" />
      </label>
      {!restricted && (
        <>
          <div className="text-sm text-muted">
            Periode
            <Segmented label="Periode" value={period} onChange={setPeriod} options={[{ value: 'week', label: 'Woche' }, { value: 'month', label: 'Monat' }]} />
          </div>
          <div className="text-sm text-muted">
            Ziel zählt
            <Segmented
              label="Ziel zählt"
              value={measure}
              onChange={setMeasure}
              options={[
                { value: 'count', label: 'Anzahl (z. B. 3×)' },
                { value: 'sum', label: 'Summe (z. B. 20 km)' },
              ]}
            />
          </div>
        </>
      )}
      <div className="grid grid-cols-2 gap-2">
        <label className="text-sm text-muted">
          Ziel pro {period === 'week' ? 'Woche' : 'Monat'}
          <input className={fieldClass} inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Ziel pro Periode" />
        </label>
        {!restricted && (
          <label className="text-sm text-muted">
            Einheit (optional)
            <input className={fieldClass} value={unit} onChange={(e) => setUnit(e.target.value)} aria-label="Einheit" placeholder="km, Minuten, CHF …" />
          </label>
        )}
      </div>
      {!restricted && (
        <>
          <div className="text-sm text-muted">
            Beim Abhaken
            <Segmented
              label="Beim Abhaken"
              value={effectiveInput}
              onChange={setInputType}
              options={[
                { value: 'check', label: 'Nur abhaken', disabled: measure === 'sum' },
                { value: 'number', label: 'Wert eingeben' },
                { value: 'checkin', label: 'Check-in', disabled: measure === 'sum' },
              ]}
            />
          </div>
          <div className="text-sm text-muted">
            Wochentage (an diesen Tagen erscheint der Habit auf „Heute“; ohne Tage nur hier im Habits-Tab)
            <div className="mt-1 grid grid-cols-7 gap-1" role="group" aria-label="Wochentage">
              {WEEKDAYS.map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={weekdays.includes(d)}
                  aria-label={`Wochentag ${weekdayShort(d)}`}
                  onClick={() => toggleDay(d)}
                  className={`min-h-10 rounded-lg border text-sm ${weekdays.includes(d) ? 'bg-accent-soft border-accent text-accent' : 'border-line text-muted'}`}
                >
                  {weekdayShort(d)}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
      <div className="rounded-2xl border border-line p-3 flex flex-col gap-3">
        <p className="text-xs uppercase tracking-[0.12em] text-muted">1%-Methode (optional)</p>
        <label className="text-sm text-muted">
          Identität: Ich bin jemand, der …
          <input className={fieldClass} value={identity} onChange={(e) => setIdentity(e.target.value)} aria-label="Identität" placeholder="z. B. Ich bin ein Läufer" />
        </label>
        <label className="text-sm text-muted">
          Auslöser: wann, wo oder nach was
          <input className={fieldClass} value={cue} onChange={(e) => setCue(e.target.value)} aria-label="Auslöser" placeholder="z. B. Nach dem Abendessen am Schreibtisch" />
        </label>
        <label className="text-sm text-muted">
          Mini-Version (höchstens 2 Minuten)
          <input className={fieldClass} value={miniVersion} onChange={(e) => setMiniVersion(e.target.value)} aria-label="Mini-Version" placeholder="z. B. 1 Seite lesen" />
        </label>
        <div className="text-sm text-muted">
          Tageszeit auf „Heute“
          <Segmented
            label="Tageszeit"
            value={timeOfDay || 'none'}
            onChange={(v) => setTimeOfDay(v === 'none' ? '' : (v as TimeOfDay))}
            options={[
              { value: 'morning', label: 'Morgen' },
              { value: 'day', label: 'Tag' },
              { value: 'evening', label: 'Abend' },
              { value: 'none', label: 'Offen' },
            ]}
          />
        </div>
      </div>
      {error && <p className="text-sm text-crit">{error}</p>}
      <div className="flex gap-2">
        <Button
          className="flex-1"
          disabled={!!error}
          onClick={() =>
            targetValue !== null &&
            onSubmit({
              name: name.trim(),
              period,
              targetCount: targetValue,
              unit: unit.trim() || null,
              measure,
              inputType: effectiveInput,
              weekdays,
              identity: identity.trim() || null,
              cue: cue.trim() || null,
              miniVersion: miniVersion.trim() || null,
              timeOfDay: timeOfDay || null,
            })
          }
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

// ---------------------------------------------------------------------------
// 1%-Methode: Goldlöckchen-Hinweis und Monatskalender
// ---------------------------------------------------------------------------

function GoldilocksHint({ habit, logs, workouts, today }: { habit: Habit; logs: HabitLog[]; workouts: WO[]; today: string }) {
  const dismissed = useLiveQuery(() => settingsRepo.get<Record<string, string>>(SETTING_KEYS.dismissedHints), []);
  const hint = goldilocks(habit, logs, workouts, today);
  const key = `goldilocks:${habit.id}`;
  if (!hint || dismissed === undefined) return null;
  // Weggetippt: 4 Wochen Ruhe.
  if (dismissed?.[key] && dismissed[key] > addDays(today, -28)) return null;
  return (
    <Card className="border-warn/40">
      <p className="font-medium" data-testid="goldilocks">
        {hint === 'raise' ? 'Vier Perioden in Folge 100 % – Ziel leicht erhöhen?' : 'Drei Perioden in Folge unter 50 % – Mini-Version nutzen oder Ziel senken?'}
      </p>
      <p className="text-sm text-muted mt-1">
        Goldlöckchen-Regel: Am motivierendsten sind Aufgaben knapp am Rand deiner Fähigkeiten – nicht zu leicht, nicht zu schwer. Ändern kannst du das Ziel unter „Bearbeiten“.
      </p>
      <Button
        variant="ghost"
        size="sm"
        className="mt-2"
        onClick={() => settingsRepo.set(SETTING_KEYS.dismissedHints, { ...(dismissed ?? {}), [key]: today })}
      >
        Nicht jetzt
      </Button>
    </Card>
  );
}

/** Monatsraster zum "Ankreuzen" (Gewohnheitstracker, Kap. 16). */
function MonthCalendar({ habit, logs, today }: { habit: Habit; logs: HabitLog[]; today: string }) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const [y, m] = month.split('-').map(Number);
  const first = `${month}-01`;
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const offset = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // Montag = 0
  const own = logs.filter((l) => l.habitId === habit.id);
  const start = habitStartDate(habit, logs);
  const shift = (delta: number) => {
    const d = new Date(Date.UTC(y, m - 1 + delta, 1));
    setMonth(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  };
  const monthName = new Intl.DateTimeFormat('de-CH', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1)));
  return (
    <Card>
      <div className="flex items-center justify-between mb-2">
        <button type="button" className="min-h-10 w-10 rounded-xl border border-line" onClick={() => shift(-1)} aria-label="Vorheriger Monat">
          ‹
        </button>
        <p className="font-medium">{monthName}</p>
        <button type="button" className="min-h-10 w-10 rounded-xl border border-line disabled:opacity-30" disabled={month >= today.slice(0, 7)} onClick={() => shift(1)} aria-label="Nächster Monat">
          ›
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted mb-1">
        {['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1" data-testid="habit-calendar">
        {Array.from({ length: offset }, (_, i) => (
          <span key={`x${i}`} />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const date = addDays(first, i);
          const log = own.find((l) => l.date === date);
          // Tage vor dem Beginn des Habits sind weder geplant noch verpasst.
          const planned = date >= start && isScheduledOn(habit, date);
          const future = date > today;
          const cls = log
            ? log.mini
              ? 'bg-accent/40 text-ink'
              : 'bg-accent text-canvas font-semibold'
            : planned && !future
              ? 'border border-warn/50 text-muted'
              : planned
                ? 'border border-line text-muted'
                : 'text-muted/60';
          return (
            <span key={date} className={`aspect-square grid place-items-center rounded-lg text-xs tabular-nums ${cls} ${date === today ? 'ring-2 ring-accent/60' : ''}`} title={log ? (log.mini ? 'Mini-Version' : 'erledigt') : planned ? 'geplant' : ''}>
              {i + 1}
            </span>
          );
        })}
      </div>
      <p className="text-xs text-muted mt-2">Voll = erledigt · hell = Mini-Version · orange = verpasst · Rahmen = geplant</p>
    </Card>
  );
}
