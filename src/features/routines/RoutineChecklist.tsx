import { useState } from 'react';
import { navigate } from '../../app/navigation';
import { routineRepo } from '../../data/routineRepo';
import { groupByPhase, isStepDone, togglePhase, toggleStep } from '../../domain/routines';
import type { HabitLog, Routine, RoutineLink, RoutineLog, RoutineStep } from '../../domain/types';
import { IconCheck } from '../../ui/icons';

const LINK_LABEL: Record<RoutineLink, string> = {
  'adhkar-morgen': 'Adhkar öffnen',
  'adhkar-schlaf': 'Adhkar öffnen',
  code: 'Personal Code',
  'journal-morning': 'Journal öffnen',
  'journal-evening': 'Journal öffnen',
};

export function openLink(link: RoutineLink) {
  if (link === 'adhkar-morgen' || link === 'adhkar-schlaf') {
    try {
      sessionStorage.setItem('vg-adhkar', link === 'adhkar-morgen' ? 'morgen' : 'schlaf');
    } catch {
      // ohne Speicher: die Seite wählt nach Tageszeit
    }
    navigate('habits', 'adhkar');
  } else navigate('habits', 'journal');
}

function Circle({ done, small }: { done: boolean; small?: boolean }) {
  const size = small ? 'h-7 w-7' : 'h-9 w-9';
  return (
    <span key={String(done)} className={`grid place-items-center ${size} rounded-full shrink-0 ${done ? 'bg-accent text-canvas vg-pop' : 'border-2 border-line'}`} aria-hidden>
      {done && <IconCheck size={small ? 14 : 18} />}
    </span>
  );
}

/**
 * Checkliste einer Routine für einen Tag. Ein Tipp auf die Phase hakt alle Punkte ab (bzw. ab);
 * einzelne Punkte lassen sich aufklappen und einzeln abwählen.
 */
export function RoutineChecklist({
  routine,
  steps,
  log,
  habitLogs,
  date,
  compact = false,
}: {
  routine: Routine;
  steps: RoutineStep[];
  log: RoutineLog | undefined;
  habitLogs: HabitLog[];
  date: string;
  compact?: boolean;
}) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const doneIds = log?.doneStepIds ?? [];
  const active = steps.filter((s) => s.active && s.routineId === routine.id);
  const isDone = (s: RoutineStep) => isStepDone(s, log, habitLogs, date);
  const save = (ids: string[]) => routineRepo.setDone(routine.id, date, ids);

  return (
    <ul className="flex flex-col divide-y divide-line" data-testid={`routine-${routine.id}`}>
      {groupByPhase(active).map((g) => {
        const done = g.steps.filter(isDone).length;
        const all = done === g.steps.length;
        const expanded = open[g.phase] ?? !compact;
        return (
          <li key={g.phase} className="py-2.5">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => save(togglePhase(doneIds, g.steps.map((s) => s.id)))}
                className="flex items-center gap-3 flex-1 min-w-0 text-left"
                aria-label={`Phase ${g.phase}${all ? ' (erledigt)' : ''}`}
              >
                <Circle done={all} />
                <span className="min-w-0">
                  <span className={`block font-medium ${all ? 'text-muted' : ''}`}>{g.phase}</span>
                  <span className="block text-sm text-muted tabular-nums">
                    {done} / {g.steps.length}
                  </span>
                </span>
              </button>
              <button
                type="button"
                className="min-h-10 px-3 rounded-xl text-sm text-muted border border-line"
                onClick={() => setOpen((o) => ({ ...o, [g.phase]: !expanded }))}
                aria-expanded={expanded}
                aria-label={`${g.phase}: Punkte ${expanded ? 'zuklappen' : 'aufklappen'}`}
              >
                {expanded ? '▾' : '▸'}
              </button>
            </div>
            {expanded && (
              <ul className="mt-2 ml-12 flex flex-col gap-1.5">
                {g.steps.map((s) => {
                  const d = isDone(s);
                  return (
                    <li key={s.id}>
                      <div className="flex items-start gap-2.5">
                        <button type="button" onClick={() => save(toggleStep(doneIds, s.id))} className="flex items-start gap-2.5 flex-1 min-w-0 text-left" aria-label={`${s.label}${d ? ' (erledigt)' : ''}`}>
                          <Circle done={d} small />
                          <span className="min-w-0 pt-0.5">
                            <span className={`block text-sm ${d ? 'text-muted' : ''}`}>{s.label}</span>
                            {s.details && !compact && <span className="block text-xs text-muted mt-0.5">{s.details}</span>}
                          </span>
                        </button>
                        {s.link && (
                          <button type="button" onClick={() => openLink(s.link!)} className="text-xs text-accent underline underline-offset-4 shrink-0 min-h-8">
                            {LINK_LABEL[s.link]}
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}
