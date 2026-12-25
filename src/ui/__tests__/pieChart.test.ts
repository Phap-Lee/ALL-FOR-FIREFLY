import { describe, expect, it } from "vitest";
import { onCircle, pieSlices, type PiePart } from "../charts/PieChart";

const part = (key: string, value: number): PiePart => ({ key, label: key, value, color: "red" });

describe("pieSlices", () => {
  it("gives each part its share of the circle, one after the other", () => {
    const [a, b, c] = pieSlices([part("a", 50), part("b", 25), part("c", 25)]);
    expect([a!.share, b!.share, c!.share]).toEqual([0.5, 0.25, 0.25]);
    expect(a!.start).toBe(0);
    expect(a!.end).toBeCloseTo(Math.PI);
    expect(b!.start).toBe(a!.end);
    expect(c!.start).toBe(b!.end);
    expect(c!.end).toBeCloseTo(2 * Math.PI);
  });
  it("keeps a character without damage as an empty slice", () => {
    const [a, b] = pieSlices([part("a", 0), part("b", 10)]);
    expect(a!.share).toBe(0);
    expect(a!.end).toBe(a!.start);
    expect(b!.share).toBe(1);
  });
  it("does not divide by zero when nobody dealt damage", () => {
    expect(pieSlices([part("a", 0), part("b", 0)]).map((s) => s.share)).toEqual([0, 0]);
  });
});

describe("onCircle", () => {
  it("starts at 12 o'clock and goes clockwise", () => {
    const [topX, topY] = onCircle(0, 10);
    expect(topX).toBeCloseTo(0);
    expect(topY).toBeCloseTo(-10); // SVG's y axis points down, so up is negative
    const [rightX, rightY] = onCircle(Math.PI / 2, 10);
    expect(rightX).toBeCloseTo(10);
    expect(rightY).toBeCloseTo(0);
  });
});
