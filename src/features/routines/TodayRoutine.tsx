import { useLiveQuery } from 'dexie-react-hooks';
import { navigate } from '../../app/navigation';
import { journalRepo } from '../../data/journalRepo';
import { dayScore } from '../../domain/routines';
import type { TimeOfDay } from '../../domain/types';
import { Button, Card, SectionTitle } from '../../ui/components';
import { PersonalCodeCard } from './JournalScreen';
import { RoutineChecklist } from './RoutineChecklist';
import { RoutineHeader, useRoutineData } from './RoutinesScreen';

/** Routinen einer Tageszeit auf 'Heute' (kompakt: ein Tipp pro Phase). */
export function TodayRoutines({ today, timeOfDay }: { today: string; timeOfDay: Exclude<TimeOfDay, 'day'> }) {
  const data = useRoutineData();
  if (!data) return null;
  const { routines, steps, logs, habitLogs } = data;
  return (
    <>
      {routines
        .filter((r) => r.active && r.timeOfDay === timeOfDay)
        .map((r) => {
          const log = logs.find((l) => l.routineId === r.id && l.date === today);
          const score = dayScore([r], steps, log ? [log] : [], habitLogs, today);
          return (
            <Card key={r.id}>
              <RoutineHeader routine={r} today={today} score={score} />
              <RoutineChecklist routine={r} steps={steps} log={log} habitLogs={habitLogs} date={today} compact />
            </Card>
          );
        })}
    </>
  );
}

/** Morgen: Grundsatz des Tages (Personal Code). */
export function TodayCode({ today }: { today: string }) {
  const code = useLiveQuery(async () => (await journalRepo.personalCode()) ?? null, []);
  if (!code) return null;
  return <PersonalCodeCard code={code} today={today} compact />;
}

/** Hinweis auf das Journal der Tageszeit mit Status. */
export function TodayJournal({ today, kind }: { today: string; kind: 'morning' | 'evening' }) {
  const data = useLiveQuery(async () => {
    const [template, entry, morning] = await Promise.all([journalRepo.getTemplate(kind), journalRepo.entryFor(today, kind), journalRepo.entryFor(today, 'morning')]);
    return { template: template ?? null, entry: entry ?? null, morning: morning ?? null };
  }, [today, kind]);
  if (!data || !data.template) return null;
  const { entry, morning } = data;
  const open = kind === 'evening' && morning ? morning.goals.filter((g) => g.done === null).length + (morning.courage && morning.courage.done === null ? 1 : 0) : 0;
  return (
    <Card>
      <SectionTitle>{data.template.title}</SectionTitle>
      {entry ? (
        <p className="text-muted" data-testid={`journal-status-${kind}`}>
          Erledigt ✓{kind === 'morning' && entry.goals.length ? ` · ${entry.goals.length} Tagesziele${entry.courage ? ' · Courage gesetzt' : ''}` : ''}
        </p>
      ) : (
        <p className="text-muted" data-testid={`journal-status-${kind}`}>
          {kind === 'morning' ? 'Drei Tagesziele und deine Courage Challenge – 5 Minuten.' : open ? `${open} Ziele vom Morgen zum Abhaken, dazu kurze Reflexion.` : 'Kurze Reflexion – 5 Minuten.'}
        </p>
      )}
      <Button variant={entry ? 'secondary' : 'primary'} className="w-full mt-3" onClick={() => navigate('habits', 'journal')}>
        {entry ? 'Ansehen' : 'Ausfüllen'}
      </Button>
    </Card>
  );
}
