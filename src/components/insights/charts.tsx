// Hand-rolled SVG chart primitives for the Insights panel (no chart library).
// Palette is blue only: a single sea hue for magnitude, and a light-to-dark blue
// ramp wherever more than one colour is needed (party mix, stacked age bands, the
// collected/pending split). Recessive gridlines, thin marks, direct value labels in
// text tokens (identity never rests on colour alone), and a native hover title.
import * as React from "react";
import { cn } from "@/lib/cn";

// Blue ramp (hue 238), light -> dark. 500 is the design token --color-sea.
const BLUE = {
  100: "oklch(90% 0.045 238)",
  200: "oklch(82% 0.070 238)",
  300: "oklch(74% 0.090 238)",
  400: "oklch(64% 0.105 238)",
  500: "var(--color-sea)",
  600: "oklch(42% 0.100 238)",
  700: "oklch(34% 0.085 238)",
};
const SEA = BLUE[500];
const TRACK = "var(--color-paper-3)";
const GRID = "var(--color-rule)";
// Ordered ramp for N categorical/ordinal series (used light -> dark).
const RAMP7 = [BLUE[100], BLUE[200], BLUE[300], BLUE[400], BLUE[500], BLUE[600], BLUE[700]];
const CATEGORICAL = [BLUE[500], BLUE[300], BLUE[700], BLUE[200], BLUE[600]];

/** A titled card that holds one chart. `action` sits at the header's top-right. */
export function Panel({ title, hint, action, children, className }: {
  title: string; hint?: string; action?: React.ReactNode; children: React.ReactNode; className?: string;
}) {
  return (
    <section className={cn("flex flex-col gap-4 rounded-md border border-rule bg-surface p-5 shadow-card", className)}>
      <header className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h3 className="text-md font-medium text-ink">{title}</h3>
          {hint ? <p className="text-sm text-muted">{hint}</p> : null}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

/** Horizontal magnitude bars (single hue). Best for a ranked list of categories. */
export function HBars({ data, max, fmt = (n) => String(n), color = SEA }: {
  data: { label: string; value: number; sub?: string }[];
  max?: number; fmt?: (n: number) => string; color?: string;
}) {
  const top = max ?? Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="flex flex-col gap-2.5">
      {data.map((d) => {
        const pct = Math.max(0, Math.min(100, (d.value / top) * 100));
        return (
          <div key={d.label} className="grid grid-cols-[9rem_1fr_auto] items-center gap-3">
            <span className="truncate text-sm text-ink-2" title={d.label}>{d.label}</span>
            <svg width="100%" height="16" role="img" aria-label={`${d.label}: ${fmt(d.value)}`} className="overflow-visible">
              <rect x="0" y="2" width="100%" height="12" rx="4" fill={TRACK} />
              <rect x="0" y="2" width={`${pct}%`} height="12" rx="4" style={{ fill: color }}>
                <title>{`${d.label}: ${fmt(d.value)}`}</title>
              </rect>
            </svg>
            <span className="min-w-10 text-right text-sm font-medium text-ink tabular-nums">{d.sub ?? fmt(d.value)}</span>
          </div>
        );
      })}
    </div>
  );
}

/** Vertical column chart. Use `histogram` for adjacent (gap-free) bins. */
export function Columns({ data, max, fmt = (n) => String(n), color = SEA, histogram = false }: {
  data: { label: string; value: number; full?: string }[];
  max?: number; fmt?: (n: number) => string; color?: string; histogram?: boolean;
}) {
  const PLOT = 176;
  const top = max ?? Math.max(1, ...data.map((d) => d.value));
  return (
    <div>
      <div className={cn("flex items-end", histogram ? "gap-px" : "gap-2")} style={{ height: PLOT }}>
        {data.map((d) => {
          const h = Math.max(2, Math.round((d.value / top) * (PLOT - 22)));
          return (
            <div key={d.label} className="flex flex-1 flex-col items-center justify-end">
              <span className="mb-1 text-xs font-medium text-ink-2 tabular-nums">{d.value ? fmt(d.value) : ""}</span>
              <svg width="100%" height={h} viewBox={`0 0 24 ${h}`} preserveAspectRatio="none" className="block">
                <rect x={histogram ? 0.5 : 2} y="0" width={histogram ? 23 : 20} height={h} rx={histogram ? 2 : 3} style={{ fill: color }}>
                  <title>{`${d.full ?? d.label}: ${fmt(d.value)}`}</title>
                </rect>
              </svg>
            </div>
          );
        })}
      </div>
      <div className={cn("mt-2 flex", histogram ? "gap-px" : "gap-2")}>
        {data.map((d) => (
          <span key={d.label} className="flex-1 truncate text-center text-xs text-muted" title={d.full ?? d.label}>{d.label}</span>
        ))}
      </div>
    </div>
  );
}

/** Stacked column chart: each column is split into `series` segments. */
export function StackedColumns({ data, series, colors = RAMP7 }: {
  data: { label: string; full?: string; segments: number[] }[];
  series: string[]; colors?: string[];
}) {
  const PLOT = 200;
  const totals = data.map((d) => d.segments.reduce((a, b) => a + b, 0));
  const top = Math.max(1, ...totals);
  return (
    <div>
      <div className="flex items-end gap-1.5" style={{ height: PLOT }}>
        {data.map((d, ci) => {
          const tot = totals[ci] || 0;
          const hpx = Math.max(2, Math.round((tot / top) * (PLOT - 18)));
          return (
            <div key={d.label} className="flex flex-1 flex-col items-center justify-end">
              <span className="mb-1 text-xs font-medium text-ink-2 tabular-nums">{tot || ""}</span>
              <div className="flex w-full flex-col overflow-hidden rounded-t-[3px]" style={{ height: hpx }}>
                {d.segments.map((v, si) =>
                  v > 0 ? (
                    <div key={si} className="w-full [&+&]:mt-px" style={{ height: `${(v / tot) * 100}%`, background: colors[si % colors.length] }}
                      title={`${d.full ?? d.label} · ${series[si]}: ${v}`} />
                  ) : null,
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex gap-1.5">
        {data.map((d) => (
          <span key={d.label} className="flex-1 truncate text-center text-xs text-muted" title={d.full ?? d.label}>{d.label}</span>
        ))}
      </div>
      <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5">
        {series.map((s, i) => (
          <li key={s} className="flex items-center gap-1.5 text-xs text-ink-2">
            <span className="size-2.5 shrink-0 rounded-xs" style={{ background: colors[i % colors.length] }} />
            {s}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Smooth (Catmull-Rom) path through points in a 0..100 by 0..100 space. */
function smoothPath(pts: { x: number; y: number }[]): string {
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M${pts[0].x},${pts[0].y}`;
  let d = `M${pts[0].x.toFixed(2)},${pts[0].y.toFixed(2)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C${c1x.toFixed(2)},${c1y.toFixed(2)} ${c2x.toFixed(2)},${c2y.toFixed(2)} ${p2.x.toFixed(2)},${p2.y.toFixed(2)}`;
  }
  return d;
}

/** Area + smooth line chart for a value over time. */
export function AreaLine({ data, fmt = (n) => String(n), color = SEA }: {
  data: { label: string; value: number }[];
  fmt?: (n: number) => string; color?: string;
}) {
  const PLOT = 190;
  const TOPPAD = 12; // headroom so the smoothed curve/top dot are not clipped at y=0
  const n = data.length;
  const top = Math.max(1, ...data.map((d) => d.value));
  const yOf = (v: number) => TOPPAD + (1 - v / top) * (100 - TOPPAD);
  const pts = data.map((d, i) => ({
    x: n <= 1 ? 50 : (i / (n - 1)) * 100,
    y: yOf(d.value),
    d,
  }));
  const line = smoothPath(pts);
  const area = `${line} L100,100 L0,100 Z`;
  const gridVals = [top, top / 2, 0];
  return (
    <div>
      <div className="flex gap-2">
        <div className="relative w-12 shrink-0 text-right text-xs text-muted tabular-nums" style={{ height: PLOT }}>
          {gridVals.map((v) => (
            <span key={v} className="absolute right-0 -translate-y-1/2" style={{ top: `${yOf(v)}%` }}>{fmt(v)}</span>
          ))}
        </div>
        <div className="relative flex-1" style={{ height: PLOT }}>
          <svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0">
            {gridVals.map((v) => (
              <line key={v} x1="0" y1={yOf(v)} x2="100" y2={yOf(v)} stroke={GRID} strokeWidth="1" vectorEffect="non-scaling-stroke" />
            ))}
            <path d={area} style={{ fill: color }} opacity="0.12" />
            <path d={line} fill="none" style={{ stroke: color }} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>
          {pts.map((p) => (
            <span key={p.d.label} title={`${p.d.label}: ${fmt(p.d.value)}`}
              className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface"
              style={{ left: `${p.x}%`, top: `${p.y}%`, background: color }} />
          ))}
        </div>
      </div>
      <div className="mt-2 flex pl-[calc(3rem+0.5rem)]">
        {data.map((d) => (
          <span key={d.label} className="flex-1 text-center text-xs text-muted">{d.label}</span>
        ))}
      </div>
    </div>
  );
}

/** Donut for a part-to-whole split. Spreads to fill its card; blue by default. */
export function Donut({ data, centerLabel, colors = CATEGORICAL, size = 156 }: {
  data: { label: string; value: number; sub?: string }[];
  centerLabel?: string; colors?: string[]; size?: number;
}) {
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  const r = 52, c = 2 * Math.PI * r, gap = 6;
  let offset = 0;
  return (
    <div className="flex w-full items-center justify-between gap-8 py-2">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg viewBox="0 0 120 120" width={size} height={size} className="-rotate-90">
          <circle cx="60" cy="60" r={r} fill="none" stroke={TRACK} strokeWidth="16" />
          {data.map((d, i) => {
            const frac = d.value / total;
            const len = Math.max(0, frac * c - gap);
            const seg = (
              <circle key={d.label} cx="60" cy="60" r={r} fill="none"
                stroke={colors[i % colors.length]} strokeWidth="16" strokeLinecap="round"
                strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-offset}>
                <title>{`${d.label}: ${d.value} (${Math.round(frac * 100)}%)`}</title>
              </circle>
            );
            offset += frac * c;
            return seg;
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-medium text-ink tabular-nums">{total}</span>
          <span className="text-xs text-muted">{centerLabel ?? "total"}</span>
        </div>
      </div>
      <ul className="flex flex-1 flex-col gap-3">
        {data.map((d, i) => (
          <li key={d.label} className="flex items-center gap-3 border-b border-rule pb-3 last:border-0 last:pb-0">
            <span className="size-3 shrink-0 rounded-xs" style={{ background: colors[i % colors.length] }} />
            <span className="text-sm text-ink-2">{d.label}</span>
            <span className="ml-auto text-right">
              <span className="block font-medium text-ink tabular-nums">{d.value}</span>
              {d.sub ? <span className="block text-xs text-muted tabular-nums">{d.sub}</span> : null}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A single stacked bar splitting a whole into parts, with a legend. */
export function SplitBar({ parts }: { parts: { label: string; value: number; color: string; fmt: string }[] }) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  return (
    <div className="flex flex-col gap-3">
      <svg width="100%" height="18" role="img" aria-label="Split" className="overflow-visible">
        {(() => {
          let x = 0;
          return parts.map((p) => {
            const w = (p.value / total) * 100;
            const rect = (
              <rect key={p.label} x={`${x}%`} y="0" width={`calc(${w}% - 2px)`} height="18" rx="4" style={{ fill: p.color }}>
                <title>{`${p.label}: ${p.fmt}`}</title>
              </rect>
            );
            x += w;
            return rect;
          });
        })()}
      </svg>
      <ul className="flex flex-wrap gap-x-6 gap-y-1.5">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center gap-2 text-sm">
            <span className="size-2.5 shrink-0 rounded-xs" style={{ background: p.color }} />
            <span className="text-ink-2">{p.label}</span>
            <span className="font-medium text-ink tabular-nums">{p.fmt}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export const CHART_COLORS = { SEA, BLUE, TRACK, RAMP7 };
