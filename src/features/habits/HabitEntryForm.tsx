import { useState } from 'react';
import { formatKg } from '../../domain/prefill';
import type { Habit } from '../../domain/types';
import { Button } from '../../ui/components';

/** Liest '25', '2,5' oder '2.5'; ungültig oder ≤ 0: null. */
export function parseAmount(input: string): number | null {
  const t = input.trim().replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

/** Eingabe für Habits mit Wert (Zahl + Einheit) oder Check-in (Wohlbefinden 1–10 + Erkenntnis). */
export function HabitEntryForm({
  habit,
  initialValue,
  initialNote = '',
  submitLabel = 'Speichern',
  onSubmit,
  onCancel,
}: {
  habit: Pick<Habit, 'name' | 'inputType' | 'unit'>;
  initialValue: number | null;
  initialNote?: string;
  submitLabel?: string;
  onSubmit: (value: number | null, note: string) => void;
  onCancel?: () => void;
}) {
  const [text, setText] = useState(initialValue !== null && habit.inputType === 'number' ? formatKg(initialValue) : '');
  const [rating, setRating] = useState<number | null>(habit.inputType === 'checkin' ? initialValue : null);
  const [note, setNote] = useState(initialNote);

  if (habit.inputType === 'checkin') {
    return (
      <div className="flex flex-col gap-3">
        <div>
          <p className="text-sm text-muted mb-1.5">Wohlbefinden diese Woche (1–10)</p>
          <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="Wohlbefinden">
            {Array.from({ length: 10 }, (_, i) => i + 1).map((v) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={rating === v}
                aria-label={`Wohlbefinden ${v}`}
                onClick={() => setRating(v)}
                className={`min-h-11 rounded-xl border tabular-nums ${rating === v ? 'bg-accent text-canvas border-accent font-semibold' : 'border-line'}`}
              >
                {v}
              </button>
            ))}
          </div>
        </div>
        <label className="text-sm text-muted">
          Wichtigste Erkenntnis
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            aria-label="Wichtigste Erkenntnis"
            className="mt-1 w-full rounded-xl bg-canvas border border-line px-3 py-2 text-base text-ink outline-none focus:border-accent"
          />
        </label>
        <div className="flex gap-2">
          <Button className="flex-1" disabled={rating === null} onClick={() => rating !== null && onSubmit(rating, note.trim())}>
            {submitLabel}
          </Button>
          {onCancel && (
            <Button variant="ghost" onClick={onCancel}>
              Abbrechen
            </Button>
          )}
        </div>
      </div>
    );
  }

  const value = parseAmount(text);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2 items-center">
        <input
          inputMode="decimal"
          autoFocus
          aria-label={`${habit.name}: Wert${habit.unit ? ` in ${habit.unit}` : ''}`}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onFocus={(e) => e.target.select()}
          className="min-h-12 w-28 rounded-xl bg-canvas border border-line px-3 text-xl font-semibold tabular-nums outline-none focus:border-accent"
        />
        {habit.unit && <span className="text-muted">{habit.unit}</span>}
        <Button className="ml-auto" disabled={value === null} onClick={() => value !== null && onSubmit(value, note.trim())}>
          {submitLabel}
        </Button>
      </div>
      {onCancel && (
        <button type="button" className="text-sm text-muted self-start min-h-9" onClick={onCancel}>
          Abbrechen
        </button>
      )}
    </div>
  );
}
