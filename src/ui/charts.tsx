// Diagramm-Bausteine (Recharts) im THRIVIN-Design.
// Je eine Serie in der Akzentfarbe, dünne Markierungen, zurückhaltendes Raster,
// Tooltip beim Antippen und eine Tabellenansicht ("Zahlen anzeigen") für jedes Diagramm.

import { useState, type ReactNode } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export const CHART = {
  accent: '#8be8cb',
  grid: '#3d4642',
  axis: '#a9bcbf',
  surface: '#2b312e',
  ink: '#f2fdff',
};

const tick = { fill: CHART.axis, fontSize: 11 };

function TooltipBox({ active, label, payload, format }: { active?: boolean; label?: string | number; payload?: { value?: number | string }[]; format: (v: number) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-line bg-canvas px-3 py-2 text-sm shadow-lg">
      <p className="text-muted">{label}</p>
      <p className="font-semibold text-ink tabular-nums">{format(Number(payload[0].value))}</p>
    </div>
  );
}

export interface Point {
  label: string;
  value: number;
  highlight?: boolean;
}

/** Säulen pro Woche, optional mit Soll-Linie. */
export function WeekBars({
  data,
  format,
  target,
  height = 170,
  ariaLabel,
  tickFormat,
}: {
  data: Point[];
  format: (v: number) => string;
  target?: number;
  height?: number;
  ariaLabel: string;
  tickFormat?: (v: number) => string;
}) {
  return (
    <div role="img" aria-label={ariaLabel} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: -18 }} barCategoryGap={2}>
          <CartesianGrid vertical={false} stroke={CHART.grid} strokeDasharray="3 3" />
          <XAxis dataKey="label" tick={tick} tickLine={false} axisLine={{ stroke: CHART.grid }} interval="preserveStartEnd" minTickGap={12} />
          <YAxis tick={tick} tickLine={false} axisLine={false} allowDecimals={false} width={44} tickFormatter={tickFormat} />
          <Tooltip cursor={{ fill: 'rgba(139,232,203,0.08)' }} content={<TooltipBox format={format} />} />
          {target !== undefined && <ReferenceLine y={target} stroke={CHART.axis} strokeDasharray="4 4" label={{ value: `Soll ${target}`, fill: CHART.axis, fontSize: 11, position: 'insideTopRight' }} />}
          <Bar dataKey="value" fill={CHART.accent} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Linie über die Zeit; Punkte mit highlight (z. B. Bestleistung) werden grösser gezeichnet. */
export function TrendLine({
  data,
  format,
  reversed = false,
  height = 190,
  ariaLabel,
}: {
  data: Point[];
  format: (v: number) => string;
  reversed?: boolean;
  height?: number;
  ariaLabel: string;
}) {
  const values = data.map((d) => d.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = Math.max(1, (max - min) * 0.15);
  return (
    <div role="img" aria-label={ariaLabel} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 10, bottom: 0, left: -18 }}>
          <CartesianGrid vertical={false} stroke={CHART.grid} strokeDasharray="3 3" />
          <XAxis dataKey="label" tick={tick} tickLine={false} axisLine={{ stroke: CHART.grid }} interval="preserveStartEnd" minTickGap={16} />
          <YAxis
            tick={tick}
            tickLine={false}
            axisLine={false}
            width={44}
            reversed={reversed}
            domain={[Math.floor(min - pad), Math.ceil(max + pad)]}
            tickFormatter={(v: number) => String(Math.round(v))}
          />
          <Tooltip cursor={{ stroke: CHART.axis, strokeDasharray: '3 3' }} content={<TooltipBox format={format} />} />
          <Line
            type="monotone"
            dataKey="value"
            stroke={CHART.accent}
            strokeWidth={2}
            isAnimationActive={false}
            dot={(props: { cx?: number; cy?: number; index?: number }) => {
              const p = data[props.index ?? 0];
              const r = p?.highlight ? 6 : 3.5;
              return (
                <circle
                  key={props.index}
                  cx={props.cx}
                  cy={props.cy}
                  r={r}
                  fill={p?.highlight ? CHART.accent : CHART.surface}
                  stroke={p?.highlight ? CHART.surface : CHART.accent}
                  strokeWidth={2}
                />
              );
            }}
            activeDot={{ r: 7, fill: CHART.accent, stroke: CHART.surface, strokeWidth: 2 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Aufklappbare Tabelle unter einem Diagramm. */
export function NumbersToggle({ children, label = 'Zahlen anzeigen' }: { children: ReactNode; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-2">
      <button type="button" className="text-sm text-accent underline underline-offset-4 min-h-10" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {open ? 'Zahlen ausblenden' : label}
      </button>
      {open && <div className="mt-1 overflow-x-auto">{children}</div>}
    </div>
  );
}

export function NumberTable({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <table className="w-full text-sm tabular-nums">
      <thead>
        <tr className="text-muted text-left">
          {head.map((h, i) => (
            <th key={h} className={`py-1.5 font-normal ${i > 0 ? 'text-right' : ''}`}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {rows.map((r, i) => (
          <tr key={i}>
            {r.map((c, j) => (
              <td key={j} className={`py-1.5 ${j > 0 ? 'text-right' : ''}`}>
                {c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
