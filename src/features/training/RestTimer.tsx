import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { settingsRepo, SETTING_KEYS, type RestTimerState } from '../../data/settingsRepo';
import { formatSeconds, remainingSeconds } from '../../domain/session';
import { playBeep } from './sound';

/** Pausentimer oben im Training. Läuft über eine Endzeit, damit er auch nach Hintergrund/Neuladen stimmt. */
export function RestTimer({ workoutId }: { workoutId: string }) {
  const timer = useLiveQuery(() => settingsRepo.get<RestTimerState>(SETTING_KEYS.restTimer), []);
  const [now, setNow] = useState(() => Date.now());
  const beepedFor = useRef<number | null>(null);

  const relevant = timer && timer.workoutId === workoutId ? timer : null;

  useEffect(() => {
    if (!relevant) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [relevant]);

  // `now` kann vom letzten Tick stammen; nie vor dem Timerstart rechnen (sonst kurz mehr als die volle Pause).
  const left = relevant ? remainingSeconds(relevant.endsAtMs, Math.max(now, relevant.startedAtMs)) : 0;
  const finished = !!relevant && left === 0;

  useEffect(() => {
    if (!relevant || !finished) return;
    // Nur einmal piepen – und nicht, wenn die Pause schon lange vorbei war (z. B. nach dem Neuladen).
    if (beepedFor.current !== relevant.endsAtMs && now - relevant.endsAtMs < 5_000) playBeep();
    beepedFor.current = relevant.endsAtMs;
  }, [finished, relevant, now]);

  if (!relevant) return null;

  const pct = relevant.totalSeconds > 0 ? Math.min(100, (left / relevant.totalSeconds) * 100) : 0;

  return (
    <div
      className={`sticky top-0 z-10 -mx-4 px-4 pt-[max(env(safe-area-inset-top),0.5rem)] pb-2 border-b ${finished ? 'bg-accent text-canvas border-accent' : 'bg-canvas/95 backdrop-blur border-line'}`}
      role="timer"
      aria-live="polite"
    >
      <div className="flex items-center gap-3">
        <div className="flex-1 flex items-baseline gap-3">
          <p className={`text-xs uppercase tracking-[0.12em] ${finished ? '' : 'text-muted'}`}>{finished ? 'Pause vorbei' : 'Pause'}</p>
          <p className="text-3xl font-semibold tabular-nums" data-testid="rest-timer">{formatSeconds(left)}</p>
        </div>
        <button
          type="button"
          onClick={() => settingsRepo.remove(SETTING_KEYS.restTimer)}
          className={`min-h-11 px-4 rounded-2xl ${finished ? 'bg-canvas text-accent' : 'bg-raised border border-line'}`}
        >
          {finished ? 'Weiter' : 'Überspringen'}
        </button>
      </div>
      {!finished && (
        <div className="mt-2 h-1.5 rounded-full bg-line overflow-hidden">
          <div className="h-full bg-accent transition-[width] duration-200" style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  );
}

export async function startRestTimer(workoutId: string, seconds: number): Promise<void> {
  if (seconds <= 0) {
    await settingsRepo.remove(SETTING_KEYS.restTimer);
    return;
  }
  const startedAtMs = Date.now();
  const state: RestTimerState = { workoutId, startedAtMs, endsAtMs: startedAtMs + seconds * 1000, totalSeconds: seconds };
  await settingsRepo.set(SETTING_KEYS.restTimer, state);
}

export async function stopRestTimer(): Promise<void> {
  await settingsRepo.remove(SETTING_KEYS.restTimer);
}
