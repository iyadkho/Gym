import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { bodyWeightRepo } from '../../data/bodyWeightRepo';
import { planRepo } from '../../data/planRepo';
import { settingsRepo, SETTING_KEYS } from '../../data/settingsRepo';
import { workoutRepo } from '../../data/workoutRepo';
import { formatShortDate, weekStart } from '../../domain/dates';
import { formatKg, parseKg } from '../../domain/prefill';
import {
  allRecords,
  bodyWeightWeekly,
  exerciseHistory,
  overallProgress,
  periodWeeks,
  PERIODS,
  plannedSetsByMuscle,
  tonnagePerWeek,
  weeklyVolume,
  workoutsPerWeek,
  type PeriodKey,
} from '../../domain/progress';
import type { Exercise, ID } from '../../domain/types';
import { NumbersToggle, NumberTable, TrendLine, WeekBars } from '../../ui/charts';
import { Button, Card, Screen, SectionTitle } from '../../ui/components';
import { dayMonth, fmt, fmtSigned } from '../../ui/format';
import { IconStar } from '../../ui/icons';
import { useToday } from '../../ui/useToday';

export function DashboardScreen() {
  const today = useToday();
  const data = useLiveQuery(async () => {
    const [workouts, logs, exercises, activeItems, planDays, bodyWeights, period, chosenExercise] = await Promise.all([
      workoutRepo.listAll(),
      workoutRepo.listAllSetLogs(),
      planRepo.listExercises(),
      planRepo.listActiveItems(),
      planRepo.listPlanDays(),
      bodyWeightRepo.list(),
      settingsRepo.get<PeriodKey>(SETTING_KEYS.dashboardPeriod),
      settingsRepo.get<ID>(SETTING_KEYS.dashboardExercise),
    ]);
    return { workouts, logs, exercises, activeItems, planDays, bodyWeights, period: period ?? '12w', chosenExercise: chosenExercise ?? null };
  }, []);

  const computed = useMemo(() => {
    if (!data) return null;
    const { workouts, logs, exercises, activeItems, bodyWeights, period } = data;
    const exMap = new Map(exercises.map((e) => [e.id, e]));
    const firstDate = [...workouts.map((w) => w.date), ...bodyWeights.map((b) => b.date)].sort()[0] ?? null;
    const weeks = periodWeeks(period, today, firstDate);
    const from = weeks[0];
    const finishedInPeriod = workouts.filter((w) => w.finishedAt && w.date >= from);
    const records = allRecords(exercises, logs, workouts).filter((r) => r.date >= from);
    const planned = plannedSetsByMuscle(activeItems, exMap);
    const progress = overallProgress(exercises, logs, workouts, from);
    const bwInPeriod = bodyWeights.filter((b) => b.date >= from);
    // Für den Schnitt nur Wochen ab dem ersten Eintrag zählen (sonst drücken leere Wochen vor dem Start den Wert).
    const trackedWeeks = firstDate ? weeks.filter((w) => w >= weekStart(firstDate)).length : weeks.length;
    return {
      trackedWeeks: Math.max(1, trackedWeeks),
      exMap,
      weeks,
      from,
      finishedInPeriod,
      records,
      planned,
      progress,
      perWeek: workoutsPerWeek(workouts, weeks),
      tonnage: tonnagePerWeek(logs, workouts, exMap, weeks),
      bwWeekly: bodyWeightWeekly(bodyWeights, weeks),
      bwInPeriod,
      trainedExercises: exercises.filter((e) => logs.some((l) => l.exerciseId === e.id)),
    };
  }, [data, today]);

  if (!data || !computed) return <Screen title="Dashboard">{null}</Screen>;
  const { workouts, logs, planDays, bodyWeights, period } = data;
  const c = computed;
  const hasTraining = logs.length > 0;
  const latestBw = bodyWeights[bodyWeights.length - 1];
  const bwDelta = c.bwInPeriod.length >= 2 ? c.bwInPeriod[c.bwInPeriod.length - 1].weightKg - c.bwInPeriod[0].weightKg : null;

  return (
    <Screen title="Dashboard">
      <PeriodPicker value={period} onChange={(p) => settingsRepo.set(SETTING_KEYS.dashboardPeriod, p)} />

      <div className="grid grid-cols-2 gap-3">
        <Kpi label="Einheiten" value={String(c.finishedInPeriod.length)} testId="kpi-workouts" />
        <Kpi label="Ø pro Woche" value={fmt(c.finishedInPeriod.length / c.trackedWeeks, 1)} sub={`Soll ${planDays.length} · ${c.trackedWeeks} ${c.trackedWeeks === 1 ? 'Woche' : 'Wochen'}`} testId="kpi-average" />
        <Kpi label="Bestleistungen" value={String(c.records.length)} testId="kpi-records" />
        <Kpi
          label="Körpergewicht"
          value={latestBw ? `${formatKg(latestBw.weightKg)} kg` : '–'}
          sub={bwDelta !== null ? `${fmtSigned(bwDelta)} kg im Zeitraum` : undefined}
        />
      </div>

      {!hasTraining && (
        <Card>
          <p className="font-medium">Noch keine Trainingsdaten.</p>
          <p className="text-sm text-muted mt-1">Nach der ersten geloggten Einheit erscheinen hier die Auswertungen.</p>
        </Card>
      )}

      <Card>
        <SectionTitle>Einheiten pro Woche</SectionTitle>
        <WeekBars
          ariaLabel="Abgeschlossene Einheiten pro Woche"
          data={c.perWeek.map((w) => ({ label: dayMonth(w.week), value: w.count }))}
          target={planDays.length}
          format={(v) => `${v} ${v === 1 ? 'Einheit' : 'Einheiten'}`}
        />
        <NumbersToggle>
          <NumberTable head={['Woche ab', 'Einheiten', 'Soll']} rows={[...c.perWeek].reverse().map((w) => [formatShortDate(w.week), w.count, planDays.length])} />
        </NumbersToggle>
      </Card>

      <VolumeCard weeks={c.weeks} logs={logs} workouts={workouts} exMap={c.exMap} planned={c.planned} />

      {hasTraining && (
        <Card>
          <SectionTitle>Gesamtentwicklung</SectionTitle>
          {c.progress.averagePct === null ? (
            <p className="text-muted">Noch zu wenig Daten: Jede Übung braucht mindestens zwei Einheiten im gewählten Zeitraum.</p>
          ) : (
            <>
              <p className="text-4xl font-semibold tabular-nums" data-testid="overall-progress">
                {fmtSigned(c.progress.averagePct)} %
              </p>
              <p className="text-sm text-muted mt-1">
                Durchschnittliche Steigerung über {c.progress.rows.length} {c.progress.rows.length === 1 ? 'Übung' : 'Übungen'} (geschätztes Maximum; bei
                unterstützten Übungen: weniger Unterstützung)
              </p>
              <ul className="mt-3 divide-y divide-line">
                {c.progress.rows.slice(0, 5).map((r) => (
                  <li key={r.exerciseId} className="flex justify-between gap-3 py-2 text-sm">
                    <span>{c.exMap.get(r.exerciseId)?.name}</span>
                    <span className={`tabular-nums ${r.changePct >= 0 ? 'text-accent' : 'text-muted'}`}>{fmtSigned(r.changePct)} %</span>
                  </li>
                ))}
              </ul>
              <NumbersToggle label="Alle Übungen anzeigen">
                <NumberTable
                  head={['Übung', 'Erste', 'Letzte', 'Δ %']}
                  rows={c.progress.rows.map((r) => [c.exMap.get(r.exerciseId)?.name ?? '', fmt(r.first), fmt(r.last), fmtSigned(r.changePct)])}
                />
              </NumbersToggle>
            </>
          )}
          <div className="mt-4">
            <SectionTitle>Trainingsvolumen (kg × Wdh.)</SectionTitle>
            <WeekBars
              ariaLabel="Trainingsvolumen pro Woche in Kilogramm"
              data={c.tonnage.map((w) => ({ label: dayMonth(w.week), value: w.kg }))}
              format={(v) => `${fmt(v, 0)} kg`}
              tickFormat={(v) => (v >= 1000 ? `${fmt(v / 1000, 1)}k` : String(v))}
            />
            <NumbersToggle>
              <NumberTable head={['Woche ab', 'kg']} rows={[...c.tonnage].reverse().map((w) => [formatShortDate(w.week), fmt(w.kg)])} />
            </NumbersToggle>
          </div>
        </Card>
      )}

      {hasTraining && (
        <ProgressionCard
          exercises={c.trainedExercises}
          chosen={data.chosenExercise}
          logs={logs}
          workouts={workouts}
          from={c.from}
        />
      )}

      {hasTraining && (
        <Card>
          <SectionTitle>Bestleistungen im Zeitraum</SectionTitle>
          {c.records.length === 0 ? (
            <p className="text-muted text-sm">Noch keine. Die erste Einheit einer Übung setzt den Ausgangswert, danach zählt jede Verbesserung.</p>
          ) : (
            <ul className="divide-y divide-line" data-testid="records-list">
              {c.records.slice(0, 10).map((r) => {
                const ex = c.exMap.get(r.exerciseId);
                return (
                  <li key={`${r.exerciseId}-${r.workoutId}`} className="flex items-center gap-3 py-2.5">
                    <span className="text-accent">
                      <IconStar size={16} />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block font-medium truncate">{ex?.name}</span>
                      <span className="text-sm text-muted">
                        {formatShortDate(r.date)} · {formatKg(r.best.weightKg)} kg × {r.best.reps}
                      </span>
                    </span>
                    <span className="text-sm tabular-nums text-muted">{ex?.assisted ? `${fmt(r.value)} kg` : `≈ ${fmt(r.value)} kg`}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      )}

      <BodyWeightSection entries={bodyWeights} weekly={c.bwWeekly} />
    </Screen>
  );
}

// ---------------------------------------------------------------------------

function PeriodPicker({ value, onChange }: { value: PeriodKey; onChange: (p: PeriodKey) => void }) {
  return (
    <div className="grid grid-cols-6 gap-1 rounded-2xl bg-surface border border-line p-1" role="radiogroup" aria-label="Zeitraum">
      {PERIODS.map((p) => (
        <button
          key={p.key}
          type="button"
          role="radio"
          aria-checked={value === p.key}
          onClick={() => onChange(p.key)}
          className={`min-h-10 rounded-xl text-sm ${value === p.key ? 'bg-accent text-canvas font-semibold' : 'text-muted'}`}
        >
          {p.label}
        </button>
      ))}
    </div>
  );
}

function Kpi({ label, value, sub, testId }: { label: string; value: string; sub?: string; testId?: string }) {
  return (
    <div className="rounded-3xl bg-surface border border-line p-4">
      <p className="text-xs uppercase tracking-[0.12em] text-muted">{label}</p>
      <p className="text-3xl font-semibold tabular-nums mt-1" data-testid={testId}>
        {value}
      </p>
      {sub && <p className="text-xs text-muted mt-0.5">{sub}</p>}
    </div>
  );
}

function VolumeCard({
  weeks,
  logs,
  workouts,
  exMap,
  planned,
}: {
  weeks: string[];
  logs: Parameters<typeof weeklyVolume>[1];
  workouts: Parameters<typeof weeklyVolume>[2];
  exMap: Map<ID, Exercise>;
  planned: Map<string, number>;
}) {
  const [offset, setOffset] = useState(0); // 0 = aktuelle Woche, 1 = Vorwoche …
  const idx = Math.max(0, weeks.length - 1 - offset);
  const week = weeks[idx];
  const rows = weeklyVolume(week, logs, workouts, exMap, planned);
  const max = Math.max(1, ...rows.map((r) => Math.max(r.done, r.planned)));
  const done = rows.reduce((s, r) => s + r.done, 0);
  const soll = rows.reduce((s, r) => s + r.planned, 0);

  return (
    <Card>
      <div className="flex items-center justify-between gap-2 mb-2">
        <SectionTitle>Wochenvolumen pro Muskelgruppe</SectionTitle>
      </div>
      <div className="flex items-center justify-between mb-3">
        <button type="button" className="min-h-10 w-10 rounded-xl border border-line disabled:opacity-30" disabled={idx === 0} onClick={() => setOffset((o) => o + 1)} aria-label="Vorherige Woche">
          ‹
        </button>
        <p className="text-sm">
          Woche ab <span className="font-semibold">{formatShortDate(week)}</span> · <span className="tabular-nums" data-testid="volume-total">{done} / {soll} Sätze</span>
        </p>
        <button type="button" className="min-h-10 w-10 rounded-xl border border-line disabled:opacity-30" disabled={offset === 0} onClick={() => setOffset((o) => Math.max(0, o - 1))} aria-label="Nächste Woche">
          ›
        </button>
      </div>
      <ul className="flex flex-col gap-2.5" data-testid="volume-rows">
        {rows.map((r) => (
          <li key={r.muscleGroup}>
            <div className="flex justify-between text-sm mb-1">
              <span>{r.muscleGroup}</span>
              <span className={`tabular-nums ${r.planned > 0 && r.done >= r.planned ? 'text-accent' : 'text-muted'}`}>
                {r.done} / {r.planned}
              </span>
            </div>
            <div className="relative h-2.5 rounded-full bg-line overflow-hidden" aria-hidden>
              <div className="absolute inset-y-0 left-0 rounded-full bg-accent" style={{ width: `${(Math.min(r.done, max) / max) * 100}%` }} />
              {r.planned > 0 && <div className="absolute inset-y-[-2px] w-0.5 bg-ink/70" style={{ left: `calc(${(r.planned / max) * 100}% - 1px)` }} />}
            </div>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted mt-3">Balken = geloggte Sätze, Strich = Soll laut Plan.</p>
    </Card>
  );
}

function ProgressionCard({
  exercises,
  chosen,
  logs,
  workouts,
  from,
}: {
  exercises: Exercise[];
  chosen: ID | null;
  logs: Parameters<typeof exerciseHistory>[1];
  workouts: Parameters<typeof exerciseHistory>[2];
  from: string;
}) {
  const sorted = [...exercises].sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const ex = sorted.find((e) => e.id === chosen) ?? sorted[0];
  if (!ex) return null;
  const points = exerciseHistory(ex, logs, workouts).filter((p) => p.date >= from);
  const best = points.reduce<(typeof points)[number] | null>((b, p) => (!b ? p : ex.assisted ? (p.value < b.value ? p : b) : p.value > b.value ? p : b), null);

  return (
    <Card>
      <SectionTitle>Progression pro Übung</SectionTitle>
      <select
        aria-label="Übung für die Progression"
        className="min-h-12 w-full rounded-xl bg-canvas border border-line px-3 text-base outline-none focus:border-accent mb-3"
        value={ex.id}
        onChange={(e) => settingsRepo.set(SETTING_KEYS.dashboardExercise, e.target.value)}
      >
        {sorted.map((e) => (
          <option key={e.id} value={e.id}>
            {e.name}
          </option>
        ))}
      </select>
      {points.length === 0 ? (
        <p className="text-muted text-sm">Keine Einheit mit dieser Übung im gewählten Zeitraum.</p>
      ) : (
        <>
          <p className="text-sm text-muted mb-2">
            {ex.assisted ? 'Unterstützung in kg – weniger ist besser (Achse umgedreht: oben = besser).' : 'Geschätztes Maximum in kg, bester Satz pro Einheit.'}
            {' '}Grosse Punkte = Bestleistung.
          </p>
          {points.length > 1 ? (
            <TrendLine
              ariaLabel={`Verlauf ${ex.name}`}
              reversed={ex.assisted}
              data={points.map((p) => ({ label: dayMonth(p.date), value: Math.round(p.value * 10) / 10, highlight: p.isRecord }))}
              format={(v) => `${fmt(v)} kg`}
            />
          ) : (
            <p className="text-sm text-muted">Erst eine Einheit – ab der zweiten entsteht ein Verlauf.</p>
          )}
          {best && (
            <p className="mt-2 text-sm">
              Bestwert im Zeitraum: <span className="font-semibold">{formatKg(best.best.weightKg)} kg × {best.best.reps}</span>
              {!ex.assisted && <span className="text-muted"> (≈ {fmt(best.value)} kg)</span>}
            </p>
          )}
          <NumbersToggle>
            <NumberTable
              head={['Datum', 'Bester Satz', ex.assisted ? 'Unterst.' : 'Max. ≈', '']}
              rows={[...points].reverse().map((p) => [formatShortDate(p.date), `${formatKg(p.best.weightKg)} × ${p.best.reps}`, fmt(p.value), p.isRecord ? '★' : ''])}
            />
          </NumbersToggle>
        </>
      )}
    </Card>
  );
}

function BodyWeightSection({ entries, weekly }: { entries: { id: ID; date: string; weightKg: number }[]; weekly: { week: string; kg: number; count: number }[] }) {
  const [text, setText] = useState('');
  const kg = parseKg(text);
  const valid = kg !== null && kg >= 20 && kg <= 400;
  return (
    <Card>
      <SectionTitle>Körpergewicht</SectionTitle>
      <div className="flex gap-2 mb-3">
        <input
          inputMode="decimal"
          aria-label="Körpergewicht heute in kg"
          placeholder="Heute, kg"
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="min-h-12 flex-1 min-w-0 rounded-xl bg-canvas border border-line px-3 text-lg tabular-nums outline-none focus:border-accent"
        />
        <Button
          disabled={!valid}
          onClick={async () => {
            if (!valid) return;
            await bodyWeightRepo.add(kg!);
            setText('');
          }}
        >
          Eintragen
        </Button>
      </div>
      {weekly.length > 1 ? (
        <TrendLine ariaLabel="Körpergewicht, Wochenschnitt" data={weekly.map((w) => ({ label: dayMonth(w.week), value: w.kg }))} format={(v) => `${fmt(v)} kg`} />
      ) : (
        <p className="text-sm text-muted">{entries.length === 0 ? 'Noch kein Eintrag.' : 'Ab der zweiten Woche entsteht ein Verlauf (Wochenschnitt).'}</p>
      )}
      {entries.length > 0 && (
        <NumbersToggle label="Einträge anzeigen">
          <ul className="divide-y divide-line">
            {[...entries]
              .reverse()
              .slice(0, 20)
              .map((e) => (
                <li key={e.id} className="flex items-center justify-between py-2 text-sm">
                  <span>{formatShortDate(e.date)}</span>
                  <span className="flex items-center gap-3">
                    <span className="tabular-nums">{formatKg(e.weightKg)} kg</span>
                    <button
                      type="button"
                      className="min-h-9 w-9 rounded-lg border border-line text-muted"
                      aria-label={`Eintrag vom ${formatShortDate(e.date)} löschen`}
                      onClick={async () => {
                        if (window.confirm('Diesen Eintrag löschen?')) await bodyWeightRepo.remove(e.id);
                      }}
                    >
                      ✕
                    </button>
                  </span>
                </li>
              ))}
          </ul>
        </NumbersToggle>
      )}
    </Card>
  );
}
