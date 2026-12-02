import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-canvas font-semibold active:brightness-90 disabled:opacity-40',
  secondary: 'bg-raised text-ink border border-line active:bg-line disabled:opacity-40',
  ghost: 'bg-transparent text-muted active:text-ink disabled:opacity-40',
  danger: 'bg-transparent text-crit border border-crit/40 active:bg-crit/10',
};

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg' }) {
  const sizes = { sm: 'min-h-10 px-3 text-sm rounded-xl', md: 'min-h-12 px-4 text-base rounded-2xl', lg: 'min-h-16 px-5 text-lg rounded-2xl' };
  return <button type="button" className={`${VARIANTS[variant]} ${sizes[size]} transition ${className}`} {...rest} />;
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-3xl bg-surface border border-line p-4 ${className}`}>{children}</section>;
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted mb-2">{children}</h2>;
}

/** Fortschritt als Segmente, z. B. 2 von 4 Einheiten. */
export function Segments({ done, total, label }: { done: number; total: number; label?: string }) {
  return (
    <div className="flex gap-1.5" role="img" aria-label={label ?? `${done} von ${total}`}>
      {Array.from({ length: Math.max(total, done) }, (_, i) => (
        <div key={i} className={`h-2 flex-1 rounded-full ${i < done ? 'bg-accent' : 'bg-line'}`} />
      ))}
    </div>
  );
}

export function Screen({
  title,
  subtitle,
  children,
  action,
  back,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  /** Element oben rechts, z. B. Zahnrad oder '+ Neu'. */
  action?: ReactNode;
  /** Zurück-Link oberhalb des Titels. */
  back?: { label: string; onClick: () => void };
}) {
  return (
    <div className="px-4 pt-[max(env(safe-area-inset-top),1rem)] pb-28 max-w-xl mx-auto">
      {back && (
        <button type="button" className="text-accent min-h-11 -ml-1 px-1" onClick={back.onClick} aria-label={`Zurück zu ${back.label}`}>
          ‹ {back.label}
        </button>
      )}
      <header className={`mb-4 ${back ? '' : 'mt-2'} flex items-start justify-between gap-3`}>
        <div className="min-w-0">
          <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
          {subtitle && <p className="text-muted mt-1">{subtitle}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </header>
      <div className="flex flex-col gap-4">{children}</div>
    </div>
  );
}
