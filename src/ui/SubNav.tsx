import { navigate, type Sub } from '../app/navigation';

const ITEMS: { sub: Sub; label: string }[] = [
  { sub: null, label: 'Habits' },
  { sub: 'routinen', label: 'Routinen' },
  { sub: 'journal', label: 'Journal' },
];

/** Umschaltung im Habits-Tab: Habits · Routinen · Journal. */
export function SubNav({ current }: { current: Sub }) {
  return (
    <div className="grid grid-cols-3 gap-1 rounded-2xl bg-surface border border-line p-1 mb-4" role="tablist" aria-label="Bereich">
      {ITEMS.map((it) => (
        <button
          key={it.label}
          type="button"
          role="tab"
          aria-selected={current === it.sub}
          onClick={() => navigate('habits', it.sub)}
          className={`min-h-10 rounded-xl text-sm ${current === it.sub ? 'bg-accent text-canvas font-semibold' : 'text-muted'}`}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}
