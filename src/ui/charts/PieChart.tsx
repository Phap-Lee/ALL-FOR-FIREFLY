/**
 * Pie chart: how one whole (the team's damage) splits between a few parts (the characters).
 * The list beside it gives the exact numbers, and also names parts too thin to see.
 *
 * How a slice is drawn: its share of the total becomes a share of the full circle
 * (2π radians). Slices start at 12 o'clock and go clockwise, one after the other.
 */
import { useState } from "react";
import { Tooltip, useWidth, type TooltipState } from "./common";

export interface PiePart {
  key: string;
  label: string;
  value: number;
  color: string;
  /** Extra lines for the tooltip. */
  detail?: string[];
}

export interface PieSlice extends PiePart {
  /** Fraction of the whole, 0–1. */
  share: number;
  /** Angles in radians, clockwise from 12 o'clock. */
  start: number;
  end: number;
}

/** Slices thinner than this get no number on the pie: it would not fit. The list still has it. */
const MIN_LABEL_SHARE = 0.04;
const RADIUS = 92;
const LABEL_GAP = 10; // from the edge of the pie to the number
const WIDTH = 2 * (RADIUS + 52); // room for the numbers left and right
const HEIGHT = 2 * (RADIUS + 20);

/** Turns values into slices, in the order given. A value of 0 or less gets an empty slice. */
export function pieSlices(parts: PiePart[]): PieSlice[] {
  const total = parts.reduce((sum, p) => sum + Math.max(0, p.value), 0);
  let angle = 0;
  return parts.map((p) => {
    const share = total > 0 ? Math.max(0, p.value) / total : 0;
    const start = angle;
    angle += share * 2 * Math.PI;
    return { ...p, share, start, end: angle };
  });
}

/** The point at `angle` (clockwise from 12 o'clock) and distance `r` from the centre (0, 0). */
export function onCircle(angle: number, r: number): [x: number, y: number] {
  return [r * Math.sin(angle), -r * Math.cos(angle)];
}

/** Numbers on the right of the pie start at their point, on the left they end there, so none touches the pie. */
function labelAnchor(x: number): "start" | "middle" | "end" {
  if (Math.abs(x) < RADIUS * 0.3) return "middle"; // straight above or below
  return x > 0 ? "start" : "end";
}

/** Centre → edge → along the edge → back to the centre. */
function slicePath(s: PieSlice): string {
  const [x0, y0] = onCircle(s.start, RADIUS);
  const [x1, y1] = onCircle(s.end, RADIUS);
  const largeArc = s.end - s.start > Math.PI ? 1 : 0; // more than half the circle: go the long way round
  return `M0,0L${x0},${y0}A${RADIUS},${RADIUS} 0 ${largeArc} 1 ${x1},${y1}Z`;
}

const percent = (share: number) => `${(share * 100).toFixed(1)}%`;

export function PieChart({
  parts,
  format,
  label,
  totalLabel,
}: {
  parts: PiePart[];
  format: (v: number) => string;
  /** What the pie shows, for screen readers. */
  label: string;
  /** Name of the last row of the list, e.g. "Team". */
  totalLabel: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [tip, setTip] = useState<TooltipState | null>(null);
  const [active, setActive] = useState<string | null>(null);

  const slices = pieSlices(parts);
  const visible = slices.filter((s) => s.share > 0);
  const total = parts.reduce((sum, p) => sum + Math.max(0, p.value), 0);
  const dimmed = (key: string) => (active !== null && active !== key ? "viz-dimmed" : undefined);
  const leave = () => {
    setActive(null);
    setTip(null);
  };

  return (
    <div ref={ref} className="viz-frame viz-pie">
      <svg
        width={WIDTH}
        height={HEIGHT}
        viewBox={`${-WIDTH / 2} ${-HEIGHT / 2} ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={`${label}: ${visible.map((s) => `${s.label} ${percent(s.share)}`).join(", ") || "none"}`}
      >
        {visible.length === 0 && <circle r={RADIUS} className="viz-pie-empty" />}
        {visible.map((s) => {
          const [tx, ty] = onCircle((s.start + s.end) / 2, RADIUS + LABEL_GAP);
          return (
            <g
              key={s.key}
              className={dimmed(s.key)}
              onMouseMove={(e) => {
                const box = ref.current!.getBoundingClientRect();
                setActive(s.key);
                setTip({
                  x: e.clientX - box.left,
                  y: e.clientY - box.top,
                  content: (
                    <>
                      <div className="viz-tip-title">
                        <span className="viz-swatch" style={{ background: s.color }} /> {s.label}
                      </div>
                      <div className="viz-tip-value">{percent(s.share)}</div>
                      {s.detail?.map((d) => <div key={d} className="viz-tip-sub">{d}</div>)}
                    </>
                  ),
                });
              }}
              onMouseLeave={leave}
            >
              {/* An arc that ends where it starts draws nothing, so a lone slice is a circle. */}
              {visible.length === 1 ? (
                <circle r={RADIUS} fill={s.color} />
              ) : (
                <path d={slicePath(s)} fill={s.color} className="viz-slice" />
              )}
              {s.share >= MIN_LABEL_SHARE && (
                <text x={tx} y={ty} dy="0.35em" textAnchor={labelAnchor(tx)} className="viz-value">
                  {percent(s.share)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <table className="viz-pie-list">
        <tbody>
          {slices.map((s) => (
            <tr key={s.key} className={dimmed(s.key)} onMouseEnter={() => setActive(s.key)} onMouseLeave={leave}>
              <td>
                <span className="viz-swatch" style={{ background: s.color }} /> {s.label}
              </td>
              <td className="num">{percent(s.share)}</td>
              <td className="num">{format(s.value)}</td>
            </tr>
          ))}
          <tr className="total">
            <td>{totalLabel}</td>
            <td className="num">{percent(total > 0 ? 1 : 0)}</td>
            <td className="num">{format(total)}</td>
          </tr>
        </tbody>
      </table>
      <Tooltip tip={tip} width={width} />
    </div>
  );
}
