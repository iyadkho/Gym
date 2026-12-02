import { useState } from 'react';
import { bodyWeightRepo } from '../../data/bodyWeightRepo';
import { formatShortDate } from '../../domain/dates';
import { formatKg, parseBodyWeight } from '../../domain/prefill';
import type { BodyWeight } from '../../domain/types';
import { Button } from '../../ui/components';

/** Plausibler Bereich für das Körpergewicht in kg. */
export function isValidBodyWeight(kg: number | null): kg is number {
  return kg !== null && kg >= 20 && kg <= 400;
}

/** Eingabefeld + Button; für neue Einträge und zum Korrigieren. */
export function BodyWeightInput({
  initialKg,
  submitLabel,
  ariaLabel,
  onSubmit,
  onCancel,
  big = false,
}: {
  initialKg: number | null;
  submitLabel: string;
  ariaLabel: string;
  onSubmit: (kg: number) => Promise<void> | void;
  onCancel?: () => void;
  big?: boolean;
}) {
  const [text, setText] = useState(initialKg !== null ? formatKg(initialKg) : '');
  const kg = parseBodyWeight(text);
  const valid = isValidBodyWeight(kg);
  return (
    <div>
      <div className="flex gap-2">
        <input
          inputMode="decimal"
          aria-label={ariaLabel}
          placeholder="kg"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onFocus={(e) => e.target.select()}
          className={`flex-1 min-w-0 rounded-2xl bg-canvas border px-4 font-semibold tabular-nums outline-none focus:border-accent ${
            big ? 'min-h-14 text-2xl' : 'min-h-12 text-lg'
          } ${text && !valid ? 'border-crit' : 'border-line'}`}
        />
        <Button size={big ? 'lg' : 'md'} disabled={!valid} onClick={() => valid && onSubmit(kg)}>
          {submitLabel}
        </Button>
      </div>
      {text && !valid && <p className="text-sm text-crit mt-1">Bitte ein Gewicht zwischen 20 und 400 kg eingeben.</p>}
      {onCancel && (
        <button type="button" className="text-sm text-muted mt-2 min-h-9" onClick={onCancel}>
          Abbrechen
        </button>
      )}
    </div>
  );
}

/** Ein Eintrag in der Liste: Wert ändern oder löschen. */
export function BodyWeightEntryRow({ entry }: { entry: BodyWeight }) {
  const [editing, setEditing] = useState(false);
  const date = formatShortDate(entry.date);
  if (editing) {
    return (
      <li className="py-2">
        <p className="text-sm text-muted mb-1">{date}</p>
        <BodyWeightInput
          initialKg={entry.weightKg}
          submitLabel="Speichern"
          ariaLabel={`Körpergewicht vom ${date} ändern`}
          onSubmit={async (kg) => {
            await bodyWeightRepo.update(entry.id, kg);
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
        />
      </li>
    );
  }
  return (
    <li className="flex items-center justify-between py-2 text-sm">
      <span>{date}</span>
      <span className="flex items-center gap-2">
        <span className="tabular-nums mr-1">{formatKg(entry.weightKg)} kg</span>
        <button type="button" className="min-h-9 px-3 rounded-lg border border-line" aria-label={`Eintrag vom ${date} ändern`} onClick={() => setEditing(true)}>
          Ändern
        </button>
        <button
          type="button"
          className="min-h-9 w-9 rounded-lg border border-line text-muted"
          aria-label={`Eintrag vom ${date} löschen`}
          onClick={async () => {
            if (window.confirm('Diesen Eintrag löschen?')) await bodyWeightRepo.remove(entry.id);
          }}
        >
          ✕
        </button>
      </span>
    </li>
  );
}
