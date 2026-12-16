/**
 * Stacked columns: one column per cycle, one segment per character.
 * Shows how damage is spread over the fight (e.g. a burst in cycle 0 vs. steady).
 * Segments are separated by a 2px gap in the surface colour, not by outlines.
 */
import { useState } from "react";
import { compact } from "../metrics";
import { barPath, Legend, linear, niceTicks, Tooltip, useWidth, type TooltipState } from "./common";

export interface StackSeries {
  key: string;
  label: string;
  color: string;
  /** One value per column. */
  values: number[];
}

export function StackedColumns({ columns, series }: { columns: string[]; series: StackSeries[] }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [tip, setTip] = useState<TooltipState | null>(null);

  const m = { top: 12, right: 12, bottom: 28, left: 52 };
  const height = 240;
  const GAP = 2;
  const totals = columns.map((_, i) => series.reduce((s, se) => s + (se.values[i] ?? 0), 0));
  const yTicks = niceTicks(Math.max(0, ...totals), 4);
  const y = linear(0, yTicks.at(-1)!, height - m.bottom, m.top);
  const band = (width - m.left - m.right) / Math.max(1, columns.length);
  const colW = Math.min(24, band * 0.6);

  return (
    <div ref={ref} className="viz-frame">
      <Legend items={series.map((s) => ({ label: s.label, color: s.color }))} />
      <svg width={width} height={height} role="img" aria-label="Damage per cycle">
        {yTicks.map((t) => (
          <g key={t}>
            <line x1={m.left} x2={width - m.right} y1={y(t)} y2={y(t)} className="viz-grid" />
            <text x={m.left - 8} y={y(t)} dy="0.35em" textAnchor="end" className="viz-tick">
              {compact(t)}
            </text>
          </g>
        ))}
        {columns.map((col, i) => {
          const cx = m.left + band * i + band / 2;
          let acc = 0;
          const visible = series.filter((s) => (s.values[i] ?? 0) > 0);
          return (
            <g key={col}>
              {visible.map((s, j) => {
                const v = s.values[i] ?? 0;
                const y0 = y(acc);
                acc += v;
                const y1 = y(acc);
                const isTop = j === visible.length - 1;
                // leave a 2px gap above every segment except the top one
                const h = Math.max(0, y0 - y1 - (isTop ? 0 : GAP));
                const top = isTop ? y1 : y1 + GAP;
                return isTop ? (
                  <path key={s.key} d={barPath(cx - colW / 2, top, colW, h, false)} fill={s.color} />
                ) : (
                  <rect key={s.key} x={cx - colW / 2} y={top} width={colW} height={h} fill={s.color} />
                );
              })}
              <text x={cx} y={height - 8} textAnchor="middle" className="viz-tick">
                {col}
              </text>
              {/* hit area: the whole band */}
              <rect
                x={cx - band / 2}
                y={m.top}
                width={band}
                height={height - m.top - m.bottom}
                fill="transparent"
                onMouseMove={(e) => {
                  const box = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
                  setTip({
                    x: e.clientX - box.left,
                    y: e.clientY - box.top,
                    content: (
                      <>
                        <div className="viz-tip-title">
                          {col} · {compact(totals[i] ?? 0)}
                        </div>
                        {series.map((s) => (
                          <div key={s.key} className="viz-tip-row">
                            <span className="viz-swatch" style={{ background: s.color }} />
                            <span>{s.label}</span>
                            <span className="viz-tip-num">{compact(s.values[i] ?? 0)}</span>
                          </div>
                        ))}
                      </>
                    ),
                  });
                }}
                onMouseLeave={() => setTip(null)}
              />
            </g>
          );
        })}
        <line x1={m.left} x2={width - m.right} y1={y(0)} y2={y(0)} className="viz-axis" />
      </svg>
      <Tooltip tip={tip} width={width} />
    </div>
  );
}
