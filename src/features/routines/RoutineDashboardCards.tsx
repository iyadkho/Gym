import { useLiveQuery } from 'dexie-react-hooks';
import { journalRepo } from '../../data/journalRepo';
import { addDays, formatShortDate, weekStart } from '../../domain/dates';
import { performanceAverage } from '../../domain/journal';
import { weekScore } from '../../domain/routines';
import { NumbersToggle, NumberTable, TrendLine, WeekBars } from '../../ui/charts';
import { Card, SectionTitle } from '../../ui/components';
import { dayMonth, fmt } from '../../ui/format';
import { useRoutineData } from './RoutinesScreen';

/** Dashboard: Routinen-Score pro Woche (gegen Ziel) und Verlauf der Tagesbewertung. */
export function RoutineDashboardCards({ weeks, today }: { weeks: string[]; today: string }) {
  const data = useRoutineData();
  const journal = useLiveQuery(async () => {
    const [entries, dims] = await Promise.all([journalRepo.listEntries(), journalRepo.scoreDimensions()]);
    return { entries, dims };
  }, []);
  if (!data || !journal || data.routines.length === 0) return null;
  const { routines, steps, logs, habitLogs } = data;
  const target = routines.find((r) => r.active)?.targetPct ?? 80;

  const perWeek = weeks.map((w) => {
    const end = addDays(w, 6);
    return { week: w, pct: weekScore(routines, steps, logs, habitLogs, w, end < today ? end : today) };
  });
  const tracked = perWeek.filter((w) => w.pct !== null);

  const daily = journal.entries
    .filter((e) => e.kind === 'evening' && e.date >= weeks[0])
    .map((e) => ({ date: e.date, avg: performanceAverage(e.scores, journal.dims) }))
    .filter((e): e is { date: string; avg: number } => e.avg !== null);
  const weeklyPerf = weeks
    .map((w) => {
      const vals = daily.filter((d) => weekStart(d.date) === w).map((d) => d.avg);
      return { week: w, avg: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null, n: vals.length };
    })
    .filter((w): w is { week: string; avg: number; n: number } => w.avg !== null);

  return (
    <>
      {tracked.length > 0 && (
        <Card>
          <SectionTitle>Routinen-Score</SectionTitle>
          <p className="text-sm text-muted mb-2">Ø erledigte Punkte pro Woche · Ziel {target} %</p>
          <WeekBars
            ariaLabel="Routinen-Score pro Woche in Prozent"
            data={perWeek.map((w) => ({ label: dayMonth(w.week), value: w.pct === null ? 0 : Math.round(w.pct * 1000) / 10 }))}
            target={target}
            format={(v) => `${fmt(v, 1)} %`}
          />
          <NumbersToggle>
            <NumberTable head={['Woche ab', 'Score']} rows={[...perWeek].reverse().map((w) => [formatShortDate(w.week), w.pct === null ? '–' : `${fmt(w.pct * 100, 1)} %`])} />
          </NumbersToggle>
        </Card>
      )}
      {weeklyPerf.length > 0 && (
        <Card>
          <SectionTitle>Tagesbewertung (Evening Journal)</SectionTitle>
          <p className="text-sm text-muted mb-2">Ø der {journal.dims.length} Werte, pro Woche gemittelt (1–10)</p>
          {weeklyPerf.length > 1 ? (
            <TrendLine ariaLabel="Tagesbewertung pro Woche" data={weeklyPerf.map((w) => ({ label: dayMonth(w.week), value: Math.round(w.avg * 10) / 10 }))} format={(v) => `${fmt(v, 1)} / 10`} />
          ) : (
            <p className="text-2xl font-semibold tabular-nums">{fmt(weeklyPerf[0].avg, 1)} / 10</p>
          )}
          <NumbersToggle>
            <NumberTable head={['Woche ab', 'Ø', 'Tage']} rows={[...weeklyPerf].reverse().map((w) => [formatShortDate(w.week), fmt(w.avg, 1), w.n])} />
          </NumbersToggle>
        </Card>
      )}
    </>
  );
}
