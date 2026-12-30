/**
 * damageTypes.ts: the "Damage type" view of the results. How much of a character's (or the team's) damage is Skill, Ultimate, Break,
 * Contra-Break, DoT... and which abilities it came from.
 *
 * Which type a hit belongs to is decided in the engine (src/core/damageType.ts). This file only adds up and names.
 */
import type { DamagePart, DamageType, SimEvent } from "./contract";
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

/** One piece of a bar in the damage summary: a damage type, split further by the kind of ability it came from. */
export interface DamagePiece {
  key: string;
  label: string;
  damage: number;
  color: string;
}

/**
 * Order of the pieces inside one type, and how strong their colour is (100 = the type's own colour, less = mixed with the background).
 * Neighbours differ clearly, so that two pieces next to each other can be told apart. "" = no ability slot. A slot that is not listed looks like "".
 */
const SLOT_SHADE: [slot: string, strength: number][] = [
  ["", 100],
  ["basic", 45],
  ["enhancedBasic", 75],
  ["skill", 50],
  ["enhancedSkill", 85],
  ["assistSkill", 40],
  ["ult", 70],
  ["elationSkill", 45],
  ["memoSkill", 80],
  ["memoTalent", 55],
  ["talent", 45],
  ["technique", 75],
];

/** Types that say only half of it: a Contra-Break Skill and a Contra-Break Ultimate get their own pieces. */
const SPLIT_BY_ABILITY = new Set<DamageType>(["elation", "break", "contraTime", "contraBreak"]);
/** Types named after an ability. Only these slots of theirs get their own piece. */
const OWN_SLOTS: Partial<Record<DamageType, string[]>> = {
  basic: ["enhancedBasic"],
  skill: ["enhancedSkill", "assistSkill"],
  memosprite: ["memoSkill", "memoTalent"],
};

function pieceOf(p: DamagePart): { slot: string; label: string } {
  const name = TYPE_LABEL[p.type];
  if (p.breakDot) return { slot: "skill", label: "Break DoT" }; // "skill" only for its paler shade
  const slotName = p.slot && SLOT_NAMES[p.slot];
  if (!p.slot || !slotName) return { slot: "", label: name };
  if (OWN_SLOTS[p.type]?.includes(p.slot)) return { slot: p.slot, label: slotName };
  // "Elation Skill" says it all, "Contra-Break: Enhanced Skill" needs both halves.
  if (SPLIT_BY_ABILITY.has(p.type)) return { slot: p.slot === "linkBasic" ? "basic" : p.slot, label: p.slot === "elationSkill" ? slotName : `${name}: ${slotName}` };
  return { slot: "", label: name };
}

/** The pieces of one character's bar in the damage summary, in the order of TYPE_ORDER and SLOT_SHADE. Pieces without damage are left out. */
export function damagePieces(events: SimEvent[]): DamagePiece[] {
  const found = new Map<string, DamagePiece & { order: number }>();
  for (const e of events) {
    for (const p of partsOf(e)) {
      const { slot, label } = pieceOf(p);
      let piece = found.get(label);
      if (!piece) {
        const at = Math.max(0, SLOT_SHADE.findIndex(([s]) => s === slot));
        const strength = SLOT_SHADE[at]![1];
        piece = {
          key: label,
          label,
          damage: 0,
          color: strength === 100 ? typeColor(p.type) : `color-mix(in oklab, ${typeColor(p.type)} ${strength}%, var(--surface-1))`,
          order: TYPE_ORDER.indexOf(p.type) * 100 + at,
        };
        found.set(label, piece);
      }
      piece.damage += p.damage;
    }
  }
  return [...found.values()].sort((a, b) => a.order - b.order).map(({ order: _order, ...piece }) => piece);
}

export const percent = (share: number) => `${(share * 100).toFixed(1)}%`;
