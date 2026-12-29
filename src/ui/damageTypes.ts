/**
 * damageTypes.ts: the "Damage type" view of the results. How much of a character's (or the team's) damage is Skill, Ultimate, Break,
 * Contra-Break, DoT... and which abilities it came from.
 *
 * Which type a hit belongs to is decided in the engine (src/core/damageType.ts). This file only adds up and names.
 */
import type { DamageType, SimEvent } from "./contract";
import { SLOT_NAMES } from "./actionType";
import { cycleOf, partsOf } from "./metrics";

/** Name of every type, in the order the charts and tables show them. The colours are --type-<id> in styles.css. */
export const TYPE_LABEL: Record<DamageType, string> = {
  basic: "Basic ATK",
  skill: "Skill",
  ult: "Ultimate",
  followUp: "Follow-up",
  counter: "Counter",
  summon: "Summon",
  memosprite: "Memosprite",
  elation: "Elation DMG",
  technique: "Technique",
  dot: "DoT",
  break: "Break",
  superBreak: "Super Break",
  contraTime: "Contra-Time",
  contraBreak: "Contra-Break",
  additional: "Additional DMG",
  trueDmg: "True DMG",
  other: "Other",
};
export const TYPE_ORDER = Object.keys(TYPE_LABEL) as DamageType[];

export const typeColor = (t: DamageType) => `var(--type-${t})`;

/** One ability's part of a damage type. */
export interface DamageSource {
  actorId: string;
  label: string;
  slot?: string;
  damage: number;
}

export interface TypeSummary {
  type: DamageType;
  damage: number;
  /** Fraction of all damage in this breakdown, 0–1. */
  share: number;
  /** Damage in each cycle, index = cycle number. */
  byCycle: number[];
  /** Step series for the cumulative chart: [av, damage so far]. */
  cumulative: [number, number][];
  /** The abilities it came from, most damage first. */
  sources: DamageSource[];
}

/** Splits the damage of `events` by type, in TYPE_ORDER. Types without damage are left out. For one character, pass only that character's events. */
export function byDamageType(events: SimEvent[], maxAv: number): TypeSummary[] {
  const cycles = cycleOf(maxAv) + 1;
  const found = new Map<DamageType, TypeSummary>();
  let total = 0;
  for (const e of events) {
    for (const p of partsOf(e)) {
      let t = found.get(p.type);
      if (!t) found.set(p.type, (t = { type: p.type, damage: 0, share: 0, byCycle: new Array(cycles).fill(0), cumulative: [[0, 0]], sources: [] }));
      total += p.damage;
      t.damage += p.damage;
      const c = cycleOf(e.av);
      t.byCycle[c] = (t.byCycle[c] ?? 0) + p.damage;
      t.cumulative.push([e.av, t.damage]);
      const source = t.sources.find((s) => s.actorId === e.actorId && s.label === p.label && s.slot === p.slot);
      if (source) source.damage += p.damage;
      else t.sources.push({ actorId: e.actorId, label: p.label, slot: p.slot, damage: p.damage });
    }
  }
  return TYPE_ORDER.flatMap((type) => {
    const t = found.get(type);
    if (!t) return [];
    t.share = total > 0 ? t.damage / total : 0;
    t.cumulative.push([maxAv, t.damage]); // extend the line to the end of the fight
    t.sources.sort((a, b) => b.damage - a.damage);
    return [t];
  });
}

/**
 * How an ability is written in the list: without the character's own name in front (names of memosprites and teammates stay), and with
 * its ability slot when the type does not say it already: "Until I Become Light (Enhanced Skill)" under Contra-Break.
 */
export function sourceName(source: Pick<DamageSource, "label" | "slot">, type: DamageType, characterName: string): string {
  const { label, slot } = source;
  const name = label.startsWith(`${characterName} `) ? label.slice(characterName.length + 1) : label;
  const slotName = slot && SLOT_NAMES[slot];
  return slotName && slotName !== TYPE_LABEL[type] && slotName !== name ? `${name} (${slotName})` : name;
}

export const percent = (share: number) => `${(share * 100).toFixed(1)}%`;
