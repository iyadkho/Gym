import { useState } from 'react';
import { formatKg, parseKg, stepReps, stepWeight, WEIGHT_STEP_KG, type SetValues } from '../../domain/prefill';
import { Button } from '../../ui/components';

interface Props {
  initial: SetValues & { rir: number | null };
  assisted: boolean;
  isEdit: boolean;
  onSave: (values: SetValues & { rir: number | null }) => void;
  onSkip: () => void;
  onDelete?: () => void;
}

const RIR_OPTIONS = [0, 1, 2, 3, 4];

/** Eingabe eines Satzes: Gewicht (±2,5 kg) und Wiederholungen, vorbelegt; RIR optional. */
export function SetForm({ initial, assisted, isEdit, onSave, onSkip, onDelete }: Props) {
  const [weightText, setWeightText] = useState(formatKg(initial.weightKg));
  const [reps, setReps] = useState(initial.reps);
  const [rir, setRir] = useState<number | null>(initial.rir);

  const weight = parseKg(weightText);

  function changeWeight(delta: number) {
    setWeightText(formatKg(stepWeight(weight ?? initial.weightKg, delta)));
  }

  return (
    <div className="flex flex-col gap-3">
      <div>
        <p className="text-sm text-muted mb-1.5">{assisted ? 'Unterstützung (kg)' : 'Gewicht (kg)'}</p>
        <div className="grid grid-cols-[4.5rem_1fr_4.5rem] gap-2 items-stretch">
          <Button variant="secondary" size="lg" onClick={() => changeWeight(-WEIGHT_STEP_KG)} aria-label="Gewicht minus 2,5 kg">
            −2,5
          </Button>
          <input
            inputMode="decimal"
            aria-label="Gewicht in kg"
            value={weightText}
            onChange={(e) => setWeightText(e.target.value)}
            onFocus={(e) => e.target.select()}
            className={`min-h-16 w-full rounded-2xl bg-canvas border text-center text-3xl font-semibold tabular-nums outline-none focus:border-accent ${weight === null ? 'border-crit' : 'border-line'}`}
          />
          <Button variant="secondary" size="lg" onClick={() => changeWeight(WEIGHT_STEP_KG)} aria-label="Gewicht plus 2,5 kg">
            +2,5
          </Button>
        </div>
      </div>

      <div>
        <p className="text-sm text-muted mb-1.5">Wiederholungen</p>
        <div className="grid grid-cols-[4.5rem_1fr_4.5rem] gap-2 items-stretch">
          <Button variant="secondary" size="lg" onClick={() => setReps((r) => stepReps(r, -1))} aria-label="Wiederholungen minus 1">
            −1
          </Button>
          <input
            inputMode="numeric"
            aria-label="Wiederholungen"
            value={String(reps)}
            onChange={(e) => {
              const n = Number(e.target.value.replace(/\D/g, ''));
              setReps(Number.isFinite(n) ? n : 0);
            }}
            onFocus={(e) => e.target.select()}
            className="min-h-16 w-full rounded-2xl bg-canvas border border-line text-center text-3xl font-semibold tabular-nums outline-none focus:border-accent"
          />
          <Button variant="secondary" size="lg" onClick={() => setReps((r) => stepReps(r, 1))} aria-label="Wiederholungen plus 1">
            +1
          </Button>
        </div>
      </div>

      <div>
        <p className="text-sm text-muted mb-1.5">RIR (optional)</p>
        <div className="flex gap-2">
          {RIR_OPTIONS.map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setRir(rir === v ? null : v)}
              aria-pressed={rir === v}
              className={`flex-1 min-h-10 rounded-xl border text-sm ${rir === v ? 'bg-accent-soft border-accent text-accent' : 'border-line text-muted'}`}
            >
              {v === 4 ? '4+' : v}
            </button>
          ))}
        </div>
      </div>

      <Button size="lg" className="w-full" disabled={weight === null || reps <= 0} onClick={() => weight !== null && onSave({ weightKg: weight, reps, rir })}>
        {isEdit ? 'Satz aktualisieren' : 'Satz speichern'}
      </Button>
      <div className="flex gap-2">
        {isEdit && onDelete ? (
          <Button variant="danger" size="sm" className="flex-1" onClick={onDelete}>
            Satz löschen
          </Button>
        ) : (
          <Button variant="ghost" size="sm" className="flex-1" onClick={onSkip}>
            Satz überspringen
          </Button>
        )}
      </div>
    </div>
  );
}
