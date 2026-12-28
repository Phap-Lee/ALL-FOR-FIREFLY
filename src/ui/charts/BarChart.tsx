/**
 * Horizontal bar chart: one row per character, value at the bar tip.
 * Used for "damage per AV by character". Horizontal bars keep long names readable.
 * With `segments` the bar is stacked: one piece per damage type, 2px apart, and a legend on top.
 */
import { useState } from "react";
import { barPath, Legend, linear, niceTicks, Tooltip, useWidth, type TooltipState } from "./common";

export interface BarSegment {
  key: string;
  label: string;
  value: number;
  color: string;
}

export interface BarRow {
  key: string;
  label: string;
  value: number;
  color: string;
  /** Extra lines for the tooltip. */
  detail?: string[];
  /** Splits the bar into pieces that add up to `value`. Every row lists the same pieces in the same order (0 = none). */
  segments?: BarSegment[];
}

const GAP = 2; // between two pieces of a stacked bar

export function BarChart({ rows, format }: { rows: BarRow[]; format: (v: number) => string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [tip, setTip] = useState<TooltipState | null>(null);

  const labelW = Math.min(180, width * 0.32);
  const valueW = 64; // room for the tip label
  const rowH = 36;
  const barH = 20; // ≤ 24px thick, the rest of the row is air
  const top = 4;
  const axisH = 22;
  const height = top + rows.length * rowH + axisH;
  const max = Math.max(...rows.map((r) => r.value), 0);
  const ticks = niceTicks(max, 4);
  const x = linear(0, ticks.at(-1)!, labelW, width - valueW);

  return (
    <div ref={ref} className="viz-frame">
      {rows[0]?.segments && <Legend items={rows[0].segments} />}
      <svg width={width} height={height} role="img" aria-label="Bar chart">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={top} y2={height - axisH} className="viz-grid" />
            <text x={x(t)} y={height - 6} textAnchor="middle" className="viz-tick">
              {format(t)}
            </text>
          </g>
        ))}
        <line x1={labelW} x2={labelW} y1={top} y2={height - axisH} className="viz-axis" />
        {rows.map((r, i) => {
          const y = top + i * rowH + (rowH - barH) / 2;
          const w = x(r.value) - labelW;
          const pieces = r.segments?.filter((s) => s.value > 0);
          let done = 0; // value of the pieces already drawn
          return (
            <g
              key={r.key}
              onMouseMove={(e) => {
                const box = ref.current!.getBoundingClientRect();
                setTip({
                  x: e.clientX - box.left,
                  y: e.clientY - box.top,
                  content: (
                    <>
                      <div className="viz-tip-title">
                        {!pieces && <span className="viz-swatch" style={{ background: r.color }} />} {r.label}
                      </div>
                      <div className="viz-tip-value">{format(r.value)}</div>
                      {r.detail?.map((d) => <div key={d} className="viz-tip-sub">{d}</div>)}
                      {pieces?.map((s) => (
                        <div key={s.key} className="viz-tip-row">
                          <span className="viz-swatch" style={{ background: s.color }} />
                          <span>{s.label}</span>
                          <span className="viz-tip-num">
                            {format(s.value)} · {((s.value / r.value) * 100).toFixed(1)}%
                          </span>
                        </div>
                      ))}
                    </>
                  ),
                });
              }}
              onMouseLeave={() => setTip(null)}
            >
              {/* full-row hit area, bigger than the bar */}
              <rect x={0} y={top + i * rowH} width={width} height={rowH} fill="transparent" />
              <text x={labelW - 8} y={y + barH / 2} dy="0.35em" textAnchor="end" className="viz-label">
                {r.label}
              </text>
              {pieces ? (
                pieces.map((s, j) => {
                  const x0 = x(done);
                  done += s.value;
                  const last = j === pieces.length - 1;
                  const pieceW = Math.max(0, x(done) - x0 - (last ? 0 : GAP));
                  // Only the end of the whole bar is round.
                  return last ? (
                    <path key={s.key} d={barPath(x0, y, pieceW, barH, true)} fill={s.color} />
                  ) : (
                    <rect key={s.key} x={x0} y={y} width={pieceW} height={barH} fill={s.color} />
                  );
                })
              ) : (
                <path d={barPath(labelW, y, w, barH, true)} fill={r.color} />
              )}
              <text x={labelW + w + 6} y={y + barH / 2} dy="0.35em" className="viz-value">
                {format(r.value)}
              </text>
            </g>
          );
        })}
      </svg>
      <Tooltip tip={tip} width={width} />
    </div>
  );
}
