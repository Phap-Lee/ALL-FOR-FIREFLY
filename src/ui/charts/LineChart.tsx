/**
 * Step line chart: cumulative damage (y) against Action Value (x), one line per character.
 * Each hit makes the line jump up, so a steeper line = more damage per AV.
 * Dashed vertical lines mark where each Memory of Chaos cycle starts.
 */
import { useState } from "react";
import { compact } from "../metrics";
import { Legend, linear, niceTicks, Tooltip, useWidth, type TooltipState } from "./common";

export interface LineSeries {
  key: string;
  label: string;
  color: string;
  /** [x, y] points, x ascending. Drawn as steps. */
  points: [number, number][];
}

/** Value of a step series at x: the last point at or before x. */
function valueAt(points: [number, number][], x: number): number {
  let v = 0;
  for (const [px, py] of points) {
    if (px > x) break;
    v = py;
  }
  return v;
}

export function LineChart({
  series,
  maxX,
  markers,
  format = compact,
  maxY: fixedMaxY,
  label = "Cumulative damage over Action Value",
}: {
  series: LineSeries[];
  maxX: number;
  /** Vertical reference lines, e.g. cycle starts. */
  markers: { x: number; label: string }[];
  /** How y values are written on the axis and in the tooltip. Default: compact numbers. */
  format?: (v: number) => string;
  /** Fixed top of the y axis (e.g. 1 for 100% HP). Default: fits the data. */
  maxY?: number;
  /** Screen-reader name of the chart. */
  label?: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hoverX, setHoverX] = useState<number | null>(null);
  const [tip, setTip] = useState<TooltipState | null>(null);

  const m = { top: 20, right: 16, bottom: 28, left: 52 };
  const height = 280;
  const maxY = fixedMaxY ?? Math.max(0, ...series.flatMap((s) => s.points.map((p) => p[1])));
  const yTicks = niceTicks(maxY, 4);
  const x = linear(0, maxX, m.left, width - m.right);
  const y = linear(0, yTicks.at(-1)!, height - m.bottom, m.top);
  const xTicks = niceTicks(maxX, Math.max(3, Math.floor(width / 110)));

  const stepPath = (pts: [number, number][]) =>
    pts.map(([px, py], i) => (i === 0 ? `M${x(px)},${y(py)}` : `H${x(px)}V${y(py)}`)).join("");

  function onMove(e: React.MouseEvent<SVGRectElement>) {
    const box = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
    const px = e.clientX - box.left;
    const av = Math.max(0, Math.min(maxX, ((px - m.left) / (width - m.left - m.right)) * maxX));
    setHoverX(av);
    const rows = series
      .map((s) => ({ s, v: valueAt(s.points, av) }))
      .sort((a, b) => b.v - a.v);
    setTip({
      x: px,
      y: e.clientY - box.top,
      content: (
        <>
          <div className="viz-tip-title">AV {av.toFixed(1)}</div>
          {rows.map(({ s, v }) => (
            <div key={s.key} className="viz-tip-row">
              <span className="viz-swatch" style={{ background: s.color }} />
              <span>{s.label}</span>
              <span className="viz-tip-num">{format(v)}</span>
            </div>
          ))}
        </>
      ),
    });
  }

  return (
    <div ref={ref} className="viz-frame">
      <Legend items={series.map((s) => ({ label: s.label, color: s.color }))} />
      <svg width={width} height={height} role="img" aria-label={label}>
        {yTicks.map((t) => (
          <g key={t}>
            <line x1={m.left} x2={width - m.right} y1={y(t)} y2={y(t)} className="viz-grid" />
            <text x={m.left - 8} y={y(t)} dy="0.35em" textAnchor="end" className="viz-tick">
              {format(t)}
            </text>
          </g>
        ))}
        {xTicks.filter((t) => t <= maxX).map((t) => (
          <text key={t} x={x(t)} y={height - 8} textAnchor="middle" className="viz-tick">
            {t}
          </text>
        ))}
        {/* reference lines: over the grid, under the data */}
        {markers.map((mk) => (
          <g key={mk.x}>
            <line x1={x(mk.x)} x2={x(mk.x)} y1={m.top} y2={height - m.bottom} className="viz-ref" />
            <text x={x(mk.x) + 4} y={m.top - 6} className="viz-tick">
              {mk.label}
            </text>
          </g>
        ))}
        <line x1={m.left} x2={width - m.right} y1={y(0)} y2={y(0)} className="viz-axis" />
        {series.map((s) => (
          <path key={s.key} d={stepPath(s.points)} fill="none" stroke={s.color} className="viz-line" />
        ))}
        {series.map((s) => {
          const last = s.points.at(-1);
          if (!last) return null;
          return <circle key={s.key} cx={x(last[0])} cy={y(last[1])} r={4} fill={s.color} className="viz-dot" />;
        })}
        {hoverX !== null && (
          <>
            <line x1={x(hoverX)} x2={x(hoverX)} y1={m.top} y2={height - m.bottom} className="viz-crosshair" />
            {series.map((s) => (
              <circle key={s.key} cx={x(hoverX)} cy={y(valueAt(s.points, hoverX))} r={4} fill={s.color} className="viz-dot" />
            ))}
          </>
        )}
        <rect
          x={m.left}
          y={m.top}
          width={Math.max(0, width - m.left - m.right)}
          height={height - m.top - m.bottom}
          fill="transparent"
          onMouseMove={onMove}
          onMouseLeave={() => {
            setHoverX(null);
            setTip(null);
          }}
        />
      </svg>
      <Tooltip tip={tip} width={width} />
    </div>
  );
}
