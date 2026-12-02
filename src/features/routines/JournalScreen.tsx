import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { journalRepo } from '../../data/journalRepo';
import { routineRepo } from '../../data/routineRepo';
import { formatLongDate, formatShortDate } from '../../domain/dates';
import { courageSuggestion, performanceAverage, principleOfDay } from '../../domain/journal';
import type { JournalEntry, JournalGoal, JournalTemplate, PersonalCode, RoutineLink } from '../../domain/types';
import { Button, Card, Screen, SectionTitle } from '../../ui/components';
import { fmt } from '../../ui/format';
import { SubNav } from '../../ui/SubNav';
import { dayPartAt, useToday } from '../../ui/useToday';

/** Alle Routineschritte mit dieser Verknüpfung für den Tag abhaken (z. B. nach dem Speichern des Journals). */
export async function completeLinkedSteps(link: RoutineLink, date: string): Promise<void> {
  const [routines, steps] = await Promise.all([routineRepo.listRoutines(), routineRepo.listSteps()]);
  for (const r of routines.filter((x) => x.active)) {
    const ids = steps.filter((s) => s.routineId === r.id && s.active && s.link === link).map((s) => s.id);
    if (ids.length === 0) continue;
    const log = await routineRepo.logFor(r.id, date);
    await routineRepo.setDone(r.id, date, [...new Set([...(log?.doneStepIds ?? []), ...ids])]);
  }
}

const area = 'mt-1 w-full rounded-xl bg-canvas border border-line px-3 py-2 text-base text-ink outline-none focus:border-accent';

export function JournalScreen() {
  const today = useToday();
  const [date, setDate] = useState(today);
  const [kind, setKind] = useState<'morning' | 'evening'>(() => (dayPartAt(new Date()) === 'evening' ? 'evening' : 'morning'));
  const data = useLiveQuery(async () => {
    const [morningT, eveningT, entries, code, courage, dims] = await Promise.all([
      journalRepo.getTemplate('morning'),
      journalRepo.getTemplate('evening'),
      journalRepo.listEntries(),
      journalRepo.personalCode(),
      journalRepo.courageChallenges(),
      journalRepo.scoreDimensions(),
    ]);
    return { morningT, eveningT, entries, code, courage, dims };
  }, []);
  if (!data) return <Screen title="Journal">{null}</Screen>;
  const { morningT, eveningT, entries, code, courage, dims } = data;
  const morning = entries.find((e) => e.date === date && e.kind === 'morning');
  const evening = entries.find((e) => e.date === date && e.kind === 'evening');

  return (
    <Screen title="Journal" subtitle={date === today ? formatLongDate(date) : `${formatLongDate(date)} (Nachtrag)`}>
      <SubNav current="journal" />
      {code && <PersonalCodeCard code={code} today={today} />}

      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-surface border border-line p-1" role="tablist" aria-label="Journal">
        {(['morning', 'evening'] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={kind === k}
            onClick={() => setKind(k)}
            className={`min-h-10 rounded-xl text-sm ${kind === k ? 'bg-accent text-canvas font-semibold' : 'text-muted'}`}
          >
            {k === 'morning' ? 'Morgen' : 'Abend'}
            {(k === 'morning' ? morning : evening) ? ' ✓' : ''}
          </button>
        ))}
      </div>

      {kind === 'morning' ? (
        // Schlüssel nur nach Datum: Nach dem Speichern bleibt das Formular stehen (mit 'Gespeichert ✓').
        <MorningForm key={`m-${date}`} template={morningT} entry={morning} date={date} suggestion={courageSuggestion(courage, date)} />
      ) : (
        <EveningForm key={`e-${date}`} template={eveningT} entry={evening} morning={morning} date={date} dims={dims} />
      )}

      <History entries={entries} dims={dims} onPick={(d, k) => {
        setDate(d);
        setKind(k);
        window.scrollTo({ top: 0 });
      }} today={today} current={date} onToday={() => setDate(today)} />

      <ContentEditor morningT={morningT} eveningT={eveningT} code={code} courage={courage} />
    </Screen>
  );
}

// ---------------------------------------------------------------------------

export function PersonalCodeCard({ code, today, compact = false }: { code: PersonalCode; today: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const idx = principleOfDay(code.principles, today);
  const [read, setRead] = useState(false);
  return (
    <Card>
      <SectionTitle>{code.title || 'Personal Code'}</SectionTitle>
      {code.subtitle && !compact && <p className="text-xs text-muted -mt-1 mb-2">{code.subtitle}</p>}
      {idx >= 0 && (
        <p className="text-lg font-medium leading-snug" data-testid="principle-of-day">
          <span className="text-accent tabular-nums mr-2">{String(idx + 1).padStart(2, '0')}.</span>
          {code.principles[idx]}
        </p>
      )}
      {open && (
        <ol className="mt-3 flex flex-col gap-1.5 text-sm">
          {code.principles.map((p, i) => (
            <li key={i} className={i === idx ? 'text-accent' : ''}>
              <span className="tabular-nums text-muted mr-2">{String(i + 1).padStart(2, '0')}.</span>
              {p}
            </li>
          ))}
          {code.motto && <li className="italic text-muted mt-1">{code.motto}</li>}
        </ol>
      )}
      <div className="flex gap-2 mt-3">
        <Button variant="secondary" size="sm" className="flex-1" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          {open ? 'Weniger' : `Alle ${code.principles.length} lesen`}
        </Button>
        <Button
          size="sm"
          className="flex-1"
          disabled={read}
          onClick={async () => {
            await completeLinkedSteps('code', today);
            setRead(true);
          }}
        >
          {read ? 'Gelesen ✓' : 'Gelesen'}
        </Button>
      </div>
    </Card>
  );
}

function Questions({ template, answers, onChange }: { template: JournalTemplate | undefined; answers: Record<string, string>; onChange: (a: Record<string, string>) => void }) {
  return (
    <>
      {(template?.questions ?? []).map((q) => (
        <label key={q.id} className="text-sm text-muted">
          {q.text}
          <textarea rows={2} className={area} value={answers[q.id] ?? ''} onChange={(e) => onChange({ ...answers, [q.id]: e.target.value })} aria-label={q.text} />
        </label>
      ))}
    </>
  );
}

function MorningForm({ template, entry, date, suggestion }: { template: JournalTemplate | undefined; entry: JournalEntry | undefined; date: string; suggestion: string | null }) {
  const [answers, setAnswers] = useState<Record<string, string>>(entry?.answers ?? {});
  const [goals, setGoals] = useState<string[]>(() => [0, 1, 2].map((i) => entry?.goals[i]?.text ?? ''));
  const [courage, setCourage] = useState(entry?.courage?.text ?? '');
  const [saved, setSaved] = useState(false);
  const labels = ['Wichtigste Aufgabe heute', 'Zweites Tagesziel', 'Drittes Tagesziel'];

  async function save() {
    const prevGoals = entry?.goals ?? [];
    await journalRepo.saveEntry(date, 'morning', {
      answers,
      goals: goals.map((t, i) => ({ text: t.trim(), done: prevGoals[i]?.text === t.trim() ? (prevGoals[i]?.done ?? null) : null })).filter((g) => g.text),
      courage: courage.trim() ? { text: courage.trim(), done: entry?.courage?.text === courage.trim() ? entry.courage.done : null } : null,
    });
    await completeLinkedSteps('journal-morning', date);
    setSaved(true);
  }

  return (
    <Card>
      <SectionTitle>{template?.title ?? 'Morning Journal'}</SectionTitle>
      {template?.subtitle && <p className="text-xs text-muted -mt-1 mb-2">{template.subtitle}</p>}
      <div className="flex flex-col gap-3">
        {labels.map((l, i) => (
          <label key={l} className="text-sm text-muted">
            {l}
            <input className={area} value={goals[i]} onChange={(e) => setGoals((g) => g.map((x, j) => (j === i ? e.target.value : x)))} aria-label={l} />
          </label>
        ))}
        <label className="text-sm text-muted">
          Daily Courage Challenge: Was werde ich trotz Unsicherheit tun?
          <input className={area} value={courage} onChange={(e) => setCourage(e.target.value)} aria-label="Daily Courage Challenge" />
        </label>
        {suggestion && !courage && (
          <button type="button" className="self-start text-sm text-accent underline underline-offset-4 min-h-9" onClick={() => setCourage(suggestion)}>
            Vorschlag übernehmen: {suggestion}
          </button>
        )}
        <Questions template={template} answers={answers} onChange={setAnswers} />
        <Button onClick={save}>{saved ? 'Gespeichert ✓' : 'Morning Journal speichern'}</Button>
      </div>
    </Card>
  );
}

function Tick({ goal, onChange, label }: { goal: JournalGoal; onChange: (done: boolean) => void; label: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="flex-1 text-sm">{goal.text}</span>
      <button type="button" aria-pressed={goal.done === true} aria-label={`${label}: erfüllt`} onClick={() => onChange(true)} className={`min-h-9 px-3 rounded-lg border text-sm ${goal.done === true ? 'bg-accent text-canvas border-accent' : 'border-line text-muted'}`}>
        ✓
      </button>
      <button type="button" aria-pressed={goal.done === false} aria-label={`${label}: nicht erfüllt`} onClick={() => onChange(false)} className={`min-h-9 px-3 rounded-lg border text-sm ${goal.done === false ? 'bg-raised text-ink border-line' : 'border-line text-muted'}`}>
        ✗
      </button>
    </div>
  );
}

function EveningForm({
  template,
  entry,
  morning,
  date,
  dims,
}: {
  template: JournalTemplate | undefined;
  entry: JournalEntry | undefined;
  morning: JournalEntry | undefined;
  date: string;
  dims: string[];
}) {
  const [answers, setAnswers] = useState<Record<string, string>>(entry?.answers ?? {});
  const [scores, setScores] = useState<Record<string, number>>(entry?.scores ?? {});
  const [goals, setGoals] = useState<JournalGoal[]>(morning?.goals ?? []);
  const [courage, setCourage] = useState<JournalGoal | null>(morning?.courage ?? null);
  const [saved, setSaved] = useState(false);
  const avg = performanceAverage(scores, dims);

  async function save() {
    if (morning) await journalRepo.saveEntry(date, 'morning', { goals, courage });
    await journalRepo.saveEntry(date, 'evening', { answers, scores });
    await completeLinkedSteps('journal-evening', date);
    setSaved(true);
  }

  return (
    <Card>
      <SectionTitle>{template?.title ?? 'Evening Journal'}</SectionTitle>
      {template?.subtitle && <p className="text-xs text-muted -mt-1 mb-2">{template.subtitle}</p>}
      <div className="flex flex-col gap-3">
        <div className="rounded-2xl border border-line p-3 flex flex-col gap-2" data-testid="evening-goals">
          <p className="text-sm text-muted">Tagesziele vom Morgen</p>
          {goals.length === 0 && !courage ? (
            <p className="text-sm text-muted">Heute Morgen kein Journal – Ziele lassen sich im Tab „Morgen“ nachtragen.</p>
          ) : (
            <>
              {goals.map((g, i) => (
                <Tick key={i} goal={g} label={`Ziel ${i + 1}`} onChange={(done) => setGoals((gs) => gs.map((x, j) => (j === i ? { ...x, done } : x)))} />
              ))}
              {courage && <Tick goal={{ ...courage, text: `Courage: ${courage.text}` }} label="Courage Challenge" onChange={(done) => setCourage({ ...courage, done })} />}
            </>
          )}
        </div>
        <Questions template={template} answers={answers} onChange={setAnswers} />
        <div>
          <p className="text-sm text-muted mb-1">
            Daily Performance Score (optional){avg !== null && <span className="text-ink font-semibold ml-2" data-testid="performance-avg">Ø {fmt(avg, 1)} / 10</span>}
          </p>
          <ul className="flex flex-col gap-2">
            {dims.map((d) => (
              <li key={d}>
                <p className="text-xs text-muted mb-1">{d}</p>
                <div className="grid grid-cols-10 gap-1" role="radiogroup" aria-label={d}>
                  {Array.from({ length: 10 }, (_, i) => i + 1).map((v) => (
                    <button
                      key={v}
                      type="button"
                      role="radio"
                      aria-checked={scores[d] === v}
                      aria-label={`${d} ${v}`}
                      onClick={() => setScores((s) => (s[d] === v ? Object.fromEntries(Object.entries(s).filter(([k]) => k !== d)) : { ...s, [d]: v }))}
                      className={`min-h-9 rounded-lg border text-xs tabular-nums ${scores[d] === v ? 'bg-accent text-canvas border-accent font-semibold' : 'border-line text-muted'}`}
                    >
                      {v}
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted mt-1">Zur Selbstbeobachtung, nicht zur Bewertung deines Wertes. Interessant ist der Verlauf über Wochen.</p>
        </div>
        <Button onClick={save}>{saved ? 'Gespeichert ✓' : 'Evening Journal speichern'}</Button>
      </div>
    </Card>
  );
}

function History({ entries, dims, onPick, today, current, onToday }: { entries: JournalEntry[]; dims: string[]; onPick: (d: string, k: 'morning' | 'evening') => void; today: string; current: string; onToday: () => void }) {
  const [open, setOpen] = useState(false);
  const recent = entries.slice(0, 40);
  return (
    <Card>
      <div className="flex items-center justify-between">
        <button type="button" className="text-left font-medium min-h-10" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          <span className="text-muted mr-1">{open ? '▾' : '▸'}</span>
          Verlauf ({entries.length})
        </button>
        {current !== today && (
          <Button size="sm" variant="secondary" onClick={onToday}>
            Zu heute
          </Button>
        )}
      </div>
      {open && (
        <ul className="divide-y divide-line mt-1">
          {recent.map((e) => {
            const avg = e.kind === 'evening' ? performanceAverage(e.scores, dims) : null;
            const done = e.goals.filter((g) => g.done).length;
            return (
              <li key={e.id}>
                <button type="button" className="w-full text-left py-2.5" onClick={() => onPick(e.date, e.kind)}>
                  <span className="text-sm">
                    {formatShortDate(e.date)} · {e.kind === 'morning' ? 'Morgen' : 'Abend'}
                  </span>
                  <span className="block text-xs text-muted">
                    {e.kind === 'morning'
                      ? `${e.goals.length} Ziele${e.goals.some((g) => g.done !== null) ? `, ${done} erfüllt` : ''}${e.courage ? ` · Courage: ${e.courage.text}` : ''}`
                      : avg !== null
                        ? `Tagesbewertung Ø ${fmt(avg, 1)}`
                        : 'ohne Bewertung'}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function ContentEditor({ morningT, eveningT, code, courage }: { morningT: JournalTemplate | undefined; eveningT: JournalTemplate | undefined; code: PersonalCode | undefined; courage: string[] }) {
  const [open, setOpen] = useState(false);
  const [mq, setMq] = useState((morningT?.questions ?? []).map((q) => q.text).join('\n'));
  const [eq, setEq] = useState((eveningT?.questions ?? []).map((q) => q.text).join('\n'));
  const [principles, setPrinciples] = useState((code?.principles ?? []).join('\n'));
  const [challenges, setChallenges] = useState<string[]>(() => Array.from({ length: 7 }, (_, i) => courage[i] ?? ''));
  const [saved, setSaved] = useState(false);
  const days = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

  /** Fragen aus Zeilen; vorhandene ids bleiben, damit alte Antworten zugeordnet bleiben. */
  function toQuestions(text: string, prev: JournalTemplate | undefined, prefix: string) {
    return text
      .split('\n')
      .map((t) => t.trim())
      .filter(Boolean)
      .map((t, i) => prev?.questions.find((q) => q.text === t) ?? { id: `${prefix}-${Date.now().toString(36)}-${i}`, text: t });
  }

  async function save() {
    await journalRepo.saveTemplate('morning', { title: morningT?.title ?? 'Morning Journal', questions: toQuestions(mq, morningT, 'm') });
    await journalRepo.saveTemplate('evening', { title: eveningT?.title ?? 'Evening Journal', questions: toQuestions(eq, eveningT, 'e') });
    await journalRepo.savePersonalCode({
      title: code?.title ?? 'Personal Code',
      subtitle: code?.subtitle ?? '',
      motto: code?.motto ?? '',
      principles: principles.split('\n').map((p) => p.trim()).filter(Boolean),
    });
    await journalRepo.saveCourageChallenges(challenges.map((c) => c.trim()));
    setSaved(true);
  }

  return (
    <Card>
      <button type="button" className="w-full text-left font-medium min-h-10" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="text-muted mr-1">{open ? '▾' : '▸'}</span>
        Fragen, Personal Code und Courage-Liste bearbeiten
      </button>
      {open && (
        <div className="flex flex-col gap-3 mt-2">
          <label className="text-sm text-muted">
            Morning-Fragen (eine pro Zeile; Tagesziele und Courage sind fest dabei)
            <textarea rows={4} className={area} value={mq} onChange={(e) => setMq(e.target.value)} aria-label="Morning-Fragen" />
          </label>
          <label className="text-sm text-muted">
            Evening-Fragen (eine pro Zeile)
            <textarea rows={5} className={area} value={eq} onChange={(e) => setEq(e.target.value)} aria-label="Evening-Fragen" />
          </label>
          <label className="text-sm text-muted">
            Personal Code (ein Grundsatz pro Zeile)
            <textarea rows={8} className={area} value={principles} onChange={(e) => setPrinciples(e.target.value)} aria-label="Personal Code" />
          </label>
          <div className="text-sm text-muted">
            Courage-Vorschläge pro Wochentag
            {days.map((d, i) => (
              <label key={d} className="flex items-center gap-2 mt-1">
                <span className="w-7">{d}</span>
                <input className={`${area} mt-0`} value={challenges[i]} onChange={(e) => setChallenges((c) => c.map((x, j) => (j === i ? e.target.value : x)))} aria-label={`Courage ${d}`} />
              </label>
            ))}
          </div>
          <Button onClick={save}>{saved ? 'Gespeichert ✓' : 'Inhalte speichern'}</Button>
        </div>
      )}
    </Card>
  );
}
