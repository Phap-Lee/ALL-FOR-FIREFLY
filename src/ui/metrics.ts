/**
 * metrics.ts — turns the engine's event list into the numbers the charts show.
 *
 * Damage per Action Value (DPAV) = total damage ÷ AV elapsed.
 * We divide by the AV the fight was simulated to (result.maxAv), not by the AV of
 * the last hit, so a team that front-loads damage isn't rewarded for idle time.
 *
 * Memory of Chaos cycles: cycle 0 lasts 150 AV, every later cycle 100 AV.
 * An event exactly on a boundary (e.g. AV 150) counts in the earlier cycle.
 */
import type { ActionKind, DamagePart, DamageType, SimEvent, SimResult, TurnMark } from "./contract";

export const FIRST_CYCLE_AV = 150;
export const LATER_CYCLE_AV = 100;

/** AV at which the fight ends after `cycles` full cycles. */
export function avForCycles(cycles: number): number {
  if (cycles <= 0) return 0;
  return FIRST_CYCLE_AV + LATER_CYCLE_AV * (cycles - 1);
}

/** Which cycle an AV timestamp falls in (0-based). */
export function cycleOf(av: number): number {
  if (av <= FIRST_CYCLE_AV) return 0;
  return Math.ceil((av - FIRST_CYCLE_AV) / LATER_CYCLE_AV);
}

/** Start AV of every cycle up to maxAv, e.g. [0, 150, 250, 350]. */
export function cycleStarts(maxAv: number): number[] {
  const starts = [0];
  for (let av = FIRST_CYCLE_AV; av < maxAv; av += LATER_CYCLE_AV) starts.push(av);
  return starts;
}

export interface UnitSummary {
  id: string;
  name: string;
  totalDamage: number;
  dpav: number;
  /** Fraction of team damage, 0–1. */
  share: number;
  actions: number;
  /** Damage per damage type (Skill, Break, DoT...). Adds up to totalDamage. */
  damageByType: Partial<Record<DamageType, number>>;
  countByKind: Partial<Record<ActionKind, number>>;
  /** Damage dealt in each cycle, index = cycle number. */
  damageByCycle: number[];
  /** Step series for the cumulative chart: [av, damage so far]. */
  cumulative: [number, number][];
  /** Enemies this unit landed the killing blow on. */
  kills: number;
}

/** One position in the enemy line, counting every copy that stood there (respawns). */
export interface EnemyLineSummary {
  line: number;
  name: string;
  rank?: "normal" | "elite" | "boss";
  /** How many copies appeared there: 1 + respawns. */
  appeared: number;
  defeated: number;
  /** Kills by unit id. */
  killsBy: Record<string, number>;
}

/** One row of the timeline table: an action, or the start / end of a turn. */
export type TimelineRow = { type: "action"; event: SimEvent } | { type: "turn"; mark: TurnMark };

export interface FightSummary {
  maxAv: number;
  cycles: number;
  teamDamage: number;
  teamDpav: number;
  allies: UnitSummary[];
  /** Team damage per cycle. */
  teamByCycle: number[];
  /** Ally events in time order, for the timeline table. */
  timeline: SimEvent[];
  /** The same events with the turn starts and ends in between. */
  timelineRows: TimelineRow[];
  /** Enemy line, left to right. */
  enemies: EnemyLineSummary[];
  /** Total enemies defeated. */
  kills: number;
}

/** Kinds that are "a unit taking a turn" for the action counter. */
// A memosprite's action (3.0) counts as an action of its memomaster, like a summon's follow-up.
const TURN_KINDS = new Set<ActionKind>(["basic", "skill", "ult", "followup", "memosprite", "elation"]);

/** Puts every turn mark back in its place between the events (`at` = its place in the full event list). */
export function timelineRows(result: SimResult, shown: SimEvent[]): TimelineRow[] {
  const isShown = new Set(shown);
  const marks = result.turnMarks ?? [];
  const rows: TimelineRow[] = [];
  let next = 0;
  const addMarks = (upTo: number) => {
    for (; next < marks.length && marks[next]!.at <= upTo; next++) rows.push({ type: "turn", mark: marks[next]! });
  };
  result.events.forEach((event, i) => {
    addMarks(i);
    if (isShown.has(event)) rows.push({ type: "action", event });
  });
  addMarks(Infinity);
  return rows;
}

/** The event's damage split by type. An event that has no split counts as "other". */
export function partsOf(e: SimEvent): DamagePart[] {
  if (e.parts) return e.parts;
  return e.damage > 0 ? [{ type: "other", label: e.label ?? e.action, damage: e.damage }] : [];
}

export function summarize(result: SimResult): FightSummary {
  const maxAv = result.maxAv;
  const cycles = cycleOf(maxAv) + 1;
  const allies = result.units.filter((u) => u.kind === "ally");
  const allyIds = new Set(allies.map((a) => a.id));
  const events = result.events
    .filter((e) => allyIds.has(e.actorId) && e.av <= maxAv)
    .sort((a, b) => a.av - b.av);

  const byId = new Map<string, UnitSummary>();
  for (const a of allies) {
    byId.set(a.id, {
      id: a.id,
      name: a.name,
      totalDamage: 0,
      dpav: 0,
      share: 0,
      actions: 0,
      damageByType: {},
      countByKind: {},
      damageByCycle: new Array(cycles).fill(0),
      cumulative: [[0, 0]],
      kills: 0,
    });
  }

  const lines = new Map<number, EnemyLineSummary>();
  result.units.forEach((u, i) => {
    if (u.kind !== "enemy") return;
    const line = u.line ?? i;
    const s = lines.get(line) ?? { line, name: u.name, rank: u.rank, appeared: 0, defeated: 0, killsBy: {} };
    s.appeared += 1;
    if (u.defeatedAt !== undefined && u.defeatedAt <= maxAv) {
      s.defeated += 1;
      if (u.killerId) {
        s.killsBy[u.killerId] = (s.killsBy[u.killerId] ?? 0) + 1;
        const killer = byId.get(u.killerId);
        if (killer) killer.kills += 1;
      }
    }
    lines.set(line, s);
  });
  const enemies = [...lines.values()].sort((a, b) => a.line - b.line);

  for (const e of events) {
    const u = byId.get(e.actorId)!;
    u.totalDamage += e.damage;
    for (const p of partsOf(e)) u.damageByType[p.type] = (u.damageByType[p.type] ?? 0) + p.damage;
    u.countByKind[e.action] = (u.countByKind[e.action] ?? 0) + 1;
    if (TURN_KINDS.has(e.action)) u.actions += 1;
    const c = cycleOf(e.av);
    u.damageByCycle[c] = (u.damageByCycle[c] ?? 0) + e.damage;
    if (e.damage > 0) u.cumulative.push([e.av, u.totalDamage]);
  }

  const teamDamage = [...byId.values()].reduce((s, u) => s + u.totalDamage, 0);
  for (const u of byId.values()) {
    u.dpav = maxAv > 0 ? u.totalDamage / maxAv : 0;
    u.share = teamDamage > 0 ? u.totalDamage / teamDamage : 0;
    u.cumulative.push([maxAv, u.totalDamage]); // extend the line to the end of the fight
  }

  const teamByCycle = new Array(cycles).fill(0);
  for (const u of byId.values()) u.damageByCycle.forEach((d, i) => (teamByCycle[i] = (teamByCycle[i] ?? 0) + d));

  return {
    maxAv,
    cycles,
    teamDamage,
    teamDpav: maxAv > 0 ? teamDamage / maxAv : 0,
    allies: allies.map((a) => byId.get(a.id)!),
    teamByCycle,
    timeline: events,
    timelineRows: timelineRows(result, events),
    enemies,
    kills: enemies.reduce((t, e) => t + e.defeated, 0),
  };
}

/** 66297240.07 → "66,297,240". */
export const full = (n: number): string => Math.round(n).toLocaleString("en-US");

/** 1284 → "1,284"; 12_900 → "12.9K"; 4_200_000 → "4.2M". */
export function compact(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1e6) return `${(n / 1e6).toFixed(abs >= 1e7 ? 1 : 2)}M`;
  if (abs >= 1e4) return `${(n / 1e3).toFixed(1)}K`;
  return Math.round(n).toLocaleString("en-US");
}
