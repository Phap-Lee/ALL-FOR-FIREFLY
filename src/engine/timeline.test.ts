import { describe, expect, it } from 'vitest';
import { Timeline } from './timeline';

/** Run the timeline and return [id, av] for each turn until `until` AV. */
function turns(t: Timeline, until: number): [string, number][] {
  const out: [string, number][] = [];
  for (;;) {
    const next = t.peek()!;
    if (t.av + next.inAv > until + 1e-9) return out;
    t.elapse(next.inAv);
    out.push([next.id, Math.round(t.av * 100) / 100]);
    t.resetGauge(next.id);
  }
}

describe('Action Value timeline', () => {
  it('AV to act is 10000 / SPD', () => {
    const t = new Timeline();
    t.add('a', 100, 0);
    t.add('b', 134, 1);
    expect(t.avUntilTurn('a')).toBe(100);
    expect(t.avUntilTurn('b')).toBeCloseTo(74.63, 2);
  });

  it('a 160 SPD unit gets 4 turns in the first 250 AV, a 100 SPD unit gets 2', () => {
    const t = new Timeline();
    t.add('fast', 160, 0);
    t.add('slow', 100, 1);
    const log = turns(t, 250);
    expect(log.filter(([id]) => id === 'fast').map(([, av]) => av)).toEqual([62.5, 125, 187.5, 250]);
    expect(log.filter(([id]) => id === 'slow').map(([, av]) => av)).toEqual([100, 200]);
  });

  it('Action Advance removes a share of the FULL gauge', () => {
    const t = new Timeline();
    t.add('a', 100, 0);
    t.elapse(50); // half way: 50 AV left
    t.advance('a', 0.25); // removes 2500 distance = 25 AV at 100 SPD
    expect(t.avUntilTurn('a')).toBeCloseTo(25);
    t.advance('a', 1); // 100% advance = act now
    expect(t.avUntilTurn('a')).toBe(0);
  });

  it('Action Delay adds a share of the full gauge', () => {
    const t = new Timeline();
    t.add('e', 100, 0);
    t.delay('e', 0.25);
    expect(t.avUntilTurn('e')).toBeCloseTo(125);
  });

  it('a SPD change keeps the remaining distance', () => {
    const t = new Timeline();
    t.add('a', 100, 0);
    t.elapse(50); // 5000 distance left
    t.setSpeed('a', 200);
    expect(t.avUntilTurn('a')).toBeCloseTo(25); // 5000 / 200
  });

  it('ties go to the lower order value', () => {
    const t = new Timeline();
    t.add('enemy', 100, 100);
    t.add('ally', 100, 0);
    expect(t.peek()!.id).toBe('ally');
  });
});
