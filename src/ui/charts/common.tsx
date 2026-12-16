/**
 * Shared chart helpers. The charts are plain SVG drawn by React, no chart library,
 * so every pixel is readable code you can tweak.
 *
 * The idea behind every chart here:
 *   1. a "scale" maps data values to pixels (linear: value → x or y),
 *   2. React renders one SVG element per data mark,
 *   3. mouse events on invisible, larger hit areas drive a tooltip.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";

/** Team slot colors: slot 1–4 always get the same hue, whatever is in them. */
export const SLOT_COLORS = ["var(--series-1)", "var(--series-2)", "var(--series-3)", "var(--series-4)"];

/** Linear scale: maps [d0, d1] (data) to [r0, r1] (pixels). */
export function linear(d0: number, d1: number, r0: number, r1: number) {
  const span = d1 - d0 || 1;
  return (v: number) => r0 + ((v - d0) / span) * (r1 - r0);
}

/** Round axis ticks: picks a step of 1, 2 or 5 × 10^n giving about `count` ticks. */
export function niceTicks(max: number, count = 4): number[] {
  if (max <= 0) return [0];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const ticks: number[] = [];
  let v = 0;
  for (; v <= max + step * 0.001; v += step) ticks.push(v);
  if (v - step < max) ticks.push(v);
  return ticks;
}

/** Measures the width of its container so SVGs can fill it. */
export function useWidth<T extends HTMLElement>(fallback = 600) {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver((entries) => setWidth(Math.max(240, entries[0]?.contentRect.width ?? fallback)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [fallback]);
  return [ref, width] as const;
}

export interface TooltipState {
  x: number;
  y: number;
  content: ReactNode;
}

/** Absolutely-positioned tooltip; flips to the left near the right edge. */
export function Tooltip({ tip, width }: { tip: TooltipState | null; width: number }) {
  if (!tip) return null;
  const flip = tip.x > width - 200;
  return (
    <div
      className="viz-tooltip"
      style={{ top: tip.y, left: flip ? undefined : tip.x + 12, right: flip ? width - tip.x + 12 : undefined }}
    >
      {tip.content}
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <div className="viz-legend">
      {items.map((it) => (
        <span key={it.label} className="viz-legend-item">
          <span className="viz-swatch" style={{ background: it.color }} />
          {it.label}
        </span>
      ))}
    </div>
  );
}

/** Bar path with a 4px rounded data-end and a square baseline end. */
export function barPath(x: number, y: number, w: number, h: number, horizontal: boolean): string {
  const r = Math.min(4, horizontal ? w / 2 : h / 2, horizontal ? h / 2 : w / 2);
  if (w <= 0 || h <= 0) return "";
  if (horizontal) {
    // rounded on the right end
    return `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`;
  }
  // rounded on the top end
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}
