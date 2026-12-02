import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { bodyWeightRepo } from '../../data/bodyWeightRepo';
import { weekStart } from '../../domain/dates';
import { formatKg } from '../../domain/prefill';
import { Card, SectionTitle } from '../../ui/components';
import { BodyWeightInput } from '../bodyweight/BodyWeightInput';

/** Auf 'Heute': Körpergewicht eintragen, solange diese Woche noch kein Wert da ist; danach Wert anzeigen und ändern. */
export function BodyWeightCard({ today }: { today: string }) {
  const entries = useLiveQuery(() => bodyWeightRepo.list(), []);
  const [editing, setEditing] = useState(false);
  if (!entries) return null;
  const last = entries[entries.length - 1];
  const thisWeek = entries.filter((e) => weekStart(e.date) === weekStart(today));
  const current = thisWeek[thisWeek.length - 1];

  if (current && !editing) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-3xl bg-surface border border-line px-4 py-2">
        <span className="text-muted">Körpergewicht diese Woche</span>
        <span className="flex items-center gap-3">
          <span className="font-semibold tabular-nums" data-testid="bodyweight-week">
            {formatKg(current.weightKg)} kg
          </span>
          <button type="button" className="min-h-10 px-3 rounded-xl border border-line text-sm" onClick={() => setEditing(true)} aria-label="Körpergewicht dieser Woche ändern">
            Ändern
          </button>
        </span>
      </div>
    );
  }

  return (
    <Card>
      <SectionTitle>{current ? 'Körpergewicht dieser Woche ändern' : 'Gewicht diese Woche eintragen'}</SectionTitle>
      <BodyWeightInput
        big
        initialKg={current?.weightKg ?? last?.weightKg ?? null}
        submitLabel="Speichern"
        ariaLabel="Körpergewicht in kg"
        onSubmit={async (kg) => {
          if (current) await bodyWeightRepo.update(current.id, kg);
          else await bodyWeightRepo.add(kg);
          setEditing(false);
        }}
        onCancel={current ? () => setEditing(false) : undefined}
      />
      {!current && last && <p className="text-sm text-muted mt-2">Letzter Wert: {formatKg(last.weightKg)} kg</p>}
    </Card>
  );
}
