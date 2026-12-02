import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { navigate } from '../../app/navigation';
import { bodyWeightRepo } from '../../data/bodyWeightRepo';
import { formatKg, parseKg } from '../../domain/prefill';
import { hasBodyWeightThisWeek } from '../../domain/progress';
import { Button, Card, SectionTitle } from '../../ui/components';

/** Auf 'Heute': Körpergewicht eintragen, solange diese Woche noch kein Wert da ist. */
export function BodyWeightCard({ today }: { today: string }) {
  const entries = useLiveQuery(() => bodyWeightRepo.list(), []);
  if (!entries) return null;
  const last = entries[entries.length - 1];

  if (hasBodyWeightThisWeek(entries, today)) {
    return (
      <button
        type="button"
        onClick={() => navigate('dashboard')}
        className="flex items-center justify-between rounded-3xl bg-surface border border-line px-4 py-3 text-left"
      >
        <span className="text-muted">Körpergewicht diese Woche</span>
        <span className="font-semibold tabular-nums" data-testid="bodyweight-week">{formatKg(last.weightKg)} kg</span>
      </button>
    );
  }
  return <BodyWeightForm lastKg={last?.weightKg ?? null} />;
}

function BodyWeightForm({ lastKg }: { lastKg: number | null }) {
  const [text, setText] = useState(lastKg !== null ? formatKg(lastKg) : '');
  const kg = parseKg(text);
  const valid = kg !== null && kg >= 20 && kg <= 400;
  return (
    <Card>
      <SectionTitle>Gewicht diese Woche eintragen</SectionTitle>
      <div className="flex gap-2">
        <input
          inputMode="decimal"
          aria-label="Körpergewicht in kg"
          placeholder="kg"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onFocus={(e) => e.target.select()}
          className="min-h-14 flex-1 min-w-0 rounded-2xl bg-canvas border border-line px-4 text-2xl font-semibold tabular-nums outline-none focus:border-accent"
        />
        <Button size="lg" disabled={!valid} onClick={() => valid && bodyWeightRepo.add(kg!)}>
          Speichern
        </Button>
      </div>
      {lastKg !== null && <p className="text-sm text-muted mt-2">Letzter Wert: {formatKg(lastKg)} kg</p>}
    </Card>
  );
}
