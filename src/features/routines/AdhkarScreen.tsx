import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { navigate } from '../../app/navigation';
import { adhkarRepo } from '../../data/adhkarRepo';
import type { Dhikr } from '../../domain/types';
import { Button, Card, Screen } from '../../ui/components';
import { dayPartAt, useToday } from '../../ui/useToday';
import { completeLinkedSteps } from './JournalScreen';

function initialCollection(): Dhikr['collection'] {
  try {
    const v = sessionStorage.getItem('vg-adhkar');
    if (v === 'morgen' || v === 'schlaf') return v;
  } catch {
    // ohne Speicher: nach Tageszeit
  }
  return dayPartAt(new Date()) === 'evening' ? 'schlaf' : 'morgen';
}

/** Morgen- und Schlaf-Adhkar mit grossen Zählern; funktioniert offline. */
export function AdhkarScreen() {
  const today = useToday();
  const [collection, setCollection] = useState<Dhikr['collection']>(initialCollection);
  const data = useLiveQuery(async () => {
    const [items, counts] = await Promise.all([adhkarRepo.list(collection), adhkarRepo.countsFor(today)]);
    return { items, counts };
  }, [collection, today]);

  async function count(d: Dhikr, delta: number, items: Dhikr[], counts: Map<string, number>) {
    const value = await adhkarRepo.add(d.id, today, delta);
    // Alle Zähler der Sammlung erreicht → Routineschritt 'Morgen-/Schlaf-Adhkar' automatisch abhaken.
    const next = new Map(counts).set(d.id, value);
    if (items.every((x) => (next.get(x.id) ?? 0) >= x.repeat)) await completeLinkedSteps(collection === 'morgen' ? 'adhkar-morgen' : 'adhkar-schlaf', today);
  }

  return (
    <Screen title="Adhkar" back={{ label: 'Routinen', onClick: () => navigate('habits', 'routinen') }}>
      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-surface border border-line p-1" role="tablist" aria-label="Sammlung">
        {(['morgen', 'schlaf'] as const).map((c) => (
          <button
            key={c}
            type="button"
            role="tab"
            aria-selected={collection === c}
            onClick={() => setCollection(c)}
            className={`min-h-10 rounded-xl text-sm ${collection === c ? 'bg-accent text-canvas font-semibold' : 'text-muted'}`}
          >
            {c === 'morgen' ? 'Morgen-Adhkar' : 'Schlaf-Adhkar'}
          </button>
        ))}
      </div>
      {!data ? null : data.items.length === 0 ? (
        <Card>
          <p className="text-muted">Keine Einträge. Importiere personal.json (Version 2) unter ⚙️ Einstellungen.</p>
        </Card>
      ) : (
        <>
          {data.items.map((d) => {
            const n = data.counts.get(d.id) ?? 0;
            const done = n >= d.repeat;
            return (
              <Card key={d.id} className={done ? 'border-accent/50' : ''}>
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="text-lg font-semibold">{d.title}</h2>
                  <span className="text-sm text-muted shrink-0">{d.repeat}×</span>
                </div>
                <p className="mt-2 italic whitespace-pre-line leading-relaxed">{d.transliteration}</p>
                {d.translation && <p className="mt-2 text-sm text-muted">{d.translation}</p>}
                {d.link && (
                  <a href={d.link} target="_blank" rel="noreferrer" className="inline-block mt-2 text-sm text-accent underline underline-offset-4">
                    Anhören (online)
                  </a>
                )}
                <div className="flex gap-2 mt-3">
                  <button
                    type="button"
                    onClick={() => count(d, 1, data.items, data.counts)}
                    aria-label={`${d.title} zählen`}
                    data-testid={`dhikr-${d.id}`}
                    className={`flex-1 min-h-16 rounded-2xl text-2xl font-semibold tabular-nums ${done ? 'bg-accent text-canvas' : 'bg-raised border border-line'}`}
                  >
                    {n} / {d.repeat}
                  </button>
                  <button type="button" onClick={() => count(d, -1, data.items, data.counts)} aria-label={`${d.title} minus 1`} className="min-h-16 w-14 rounded-2xl border border-line text-muted">
                    −1
                  </button>
                </div>
              </Card>
            );
          })}
          <Button
            variant="ghost"
            onClick={async () => {
              if (window.confirm('Alle Zähler dieser Sammlung für heute zurücksetzen?')) await adhkarRepo.reset(collection, today);
            }}
          >
            Zähler zurücksetzen
          </Button>
        </>
      )}
    </Screen>
  );
}
