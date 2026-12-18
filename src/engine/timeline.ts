/**
 * The Action Value (AV) timeline.
 *
 * How HSR turn order works, and how this file models it:
 *
 *  - Every unit has an action gauge of 10,000 "distance". It moves toward 0 at SPD per AV.
 *    So a unit with 100 SPD needs 10,000 / 100 = 100 AV to act, and 134 SPD needs 74.6 AV.
 *  - The next unit to act is the one with the smallest remaining distance / SPD.
 *  - When it acts, time (AV) jumps forward by that amount for EVERYONE: every gauge
 *    shrinks by (elapsed AV x its own SPD).
 *  - After acting, the unit's gauge resets to 10,000.
 *  - Action Advance X% removes X% of the FULL gauge (X% x 10,000 distance), not X% of what is
 *    left. Delay X% adds X% x 10,000. A gauge cannot go below 0.
 *  - A SPD change keeps the remaining distance and only changes how fast it is covered, which
 *    is why a SPD buff mid-cycle helps less than you might expect.
 *
 * We store distance instead of AV because distance is what stays fixed when SPD changes.
 */

import { ACTION_GAUGE } from '../core/constants';

const EPS = 1e-9;

interface Entry {
  id: string;
  distance: number;
  speed: number;
  /**
   * Fallback order, lower first, for an exact tie only. Ties are normally settled by the full
   * decimals of SPD and AV, which this class never rounds (that is how the game does it).
   */
  order: number;
}

export class Timeline {
  /** Current battle time in AV. */
  av = 0;
  private entries = new Map<string, Entry>();

  add(id: string, speed: number, order: number, startDistance = ACTION_GAUGE): void {
    if (speed <= 0) throw new Error(`Unit ${id} needs SPD > 0`);
    this.entries.set(id, { id, distance: startDistance, speed, order });
  }

  remove(id: string): void {
    this.entries.delete(id);
  }

  has(id: string): boolean {
    return this.entries.has(id);
  }

  private get(id: string): Entry {
    const e = this.entries.get(id);
    if (!e) throw new Error(`Unit ${id} is not on the timeline`);
    return e;
  }

  speedOf(id: string): number {
    return this.get(id).speed;
  }

  distanceOf(id: string): number {
    return this.get(id).distance;
  }

  /** AV until this unit acts (from now). */
  avUntilTurn(id: string): number {
    const e = this.get(id);
    return e.distance / e.speed;
  }

  /** Change SPD. Remaining distance is kept, so the AV until its turn changes. */
  setSpeed(id: string, speed: number): void {
    if (speed <= 0) throw new Error(`Unit ${id} needs SPD > 0`);
    this.get(id).speed = speed;
  }

  /** Action Advance by a fraction of the full gauge (0.25 = 25%). */
  advance(id: string, fraction: number): void {
    const e = this.get(id);
    e.distance = Math.max(0, e.distance - fraction * ACTION_GAUGE);
  }

  /** Action Delay by a fraction of the full gauge. */
  delay(id: string, fraction: number): void {
    const e = this.get(id);
    e.distance = e.distance + fraction * ACTION_GAUGE;
  }

  /** Put a unit's gauge back to full after it takes its turn. */
  resetGauge(id: string): void {
    this.get(id).distance = ACTION_GAUGE;
  }

  /** Who acts next and how much AV from now. Does not move time. */
  peek(): { id: string; inAv: number } | undefined {
    let best: Entry | undefined;
    let bestAv = Infinity;
    for (const e of this.entries.values()) {
      const t = e.distance / e.speed;
      if (t < bestAv - EPS || (Math.abs(t - bestAv) <= EPS && best && e.order < best.order)) {
        best = e;
        bestAv = t;
      }
    }
    return best ? { id: best.id, inAv: bestAv } : undefined;
  }

  /**
   * Every unit on the timeline, the next to act first (2.4, for "the next ally's or enemy's turn").
   * Same tie-break as peek(): AV until the turn, then the fallback order.
   */
  order(): string[] {
    return [...this.entries.values()]
      .map((e) => ({ id: e.id, t: e.distance / e.speed, order: e.order }))
      .sort((a, b) => (Math.abs(a.t - b.t) <= EPS ? a.order - b.order : a.t - b.t))
      .map((e) => e.id);
  }

  /** Move time forward by `dt` AV: every gauge shrinks by dt x SPD. */
  elapse(dt: number): void {
    if (dt < 0) throw new Error('Time cannot go backward');
    this.av += dt;
    for (const e of this.entries.values()) {
      e.distance = Math.max(0, e.distance - dt * e.speed);
      if (e.distance < EPS) e.distance = 0;
    }
  }

  /** Snapshot for debugging and the UI: AV until each unit's turn. */
  snapshot(): { id: string; inAv: number; speed: number }[] {
    return [...this.entries.values()]
      .map((e) => ({ id: e.id, inAv: e.distance / e.speed, speed: e.speed }))
      .sort((a, b) => a.inAv - b.inAv);
  }
}
