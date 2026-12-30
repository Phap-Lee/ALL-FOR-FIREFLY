/**
 * contract.ts — the ONLY shapes the UI depends on.
 *
 * The UI never reaches into engine internals. It needs two things:
 *   1. A catalog to fill the dropdowns (characters, light cones, relic sets).
 *   2. A `simulate()` function that returns a flat list of timestamped events.
 *
 * Everything the charts show (DPAV, per-cycle damage, action counts...) is
 * derived from that event list in metrics.ts. That keeps the UI independent of
 * how the engine works inside: if the engine changes, only adapter.ts changes.
 *
 * Agreed with the engine thread: simulate(input) => SimResult with these fields.
 * When src/core/types.ts lands, these can become re-exports of the shared types.
 */

import type { DamageType } from "../core/damageType";

export type { DamageType };

export type ActionKind =
  | "basic"
  | "skill"
  | "ult"
  | "followup"
  | "dot"
  | "break"
  | "superbreak"
  | "additional"
  /** A memosprite's own action (3.0), credited to its memomaster. */
  | "memosprite"
  /** An Elation Skill, used in an Aha Instant (4.0). */
  | "elation"
  | "enemy"
  | "other";

/** Damage of one type and one ability inside an event (same shape as the engine's DamagePart, sim-types.ts). */
export interface DamagePart {
  type: DamageType;
  label: string;
  /** Ability slot it belongs to, if any, e.g. "enhancedSkill". */
  slot?: string;
  /** DoT only: it comes from a Weakness Break, not from a kit. */
  breakDot?: boolean;
  damage: number;
}

export interface SimEvent {
  /** Action Value timestamp at which this happened (0 = battle start). */
  av: number;
  /** Unit that caused it. For damage, the attacker. */
  actorId: string;
  action: ActionKind;
  targetIds: string[];
  /** Total damage of this event, summed over all targets. 0 for non-damaging actions. */
  damage: number;
  /** `damage` split by damage type. The parts add up to `damage`. Missing = it all counts as "other". */
  parts?: DamagePart[];
  /** Ability name, e.g. "Seele Sheathed Blade". Shown in the timeline. */
  label?: string;
  /** Ability slot used, e.g. "basic", "enhancedBasic", "skill", "ult", "talent", "technique". */
  slot?: string;
  /** Damage tags of the action, e.g. ["followUp"] or ["technique"]. */
  tags?: string[];
  /** True if this happened in an extra turn (Seele's Resurgence, for example). */
  extraTurn?: boolean;
  /** Name of the ally an ability for one ally was aimed at (Bronya's Skill on Seele), the user included. */
  allyTarget?: string;
}

export interface SimUnit {
  id: string;
  name: string;
  kind: "ally" | "enemy";
  // Enemies only, all optional:
  /** Position in the enemy line (0 = leftmost). A respawn keeps the position it replaced. */
  line?: number;
  /** 0 = there from the start, 1 = first respawn, ... */
  generation?: number;
  rank?: "normal" | "elite" | "boss";
  spawnedAt?: number;
  defeatedAt?: number;
  /** Unit that landed the killing blow. */
  killerId?: string;
}

/**
 * One change to an ally's HP or shields (same shape as the engine's HpEvent, sim-types.ts).
 *   hit     enemy hit: amount = DMG after mitigation, effective = HP actually lost
 *   absorb  part of a hit a shield soaked; sourceId = whoever gave the shield
 *   heal    amount = full heal (overheal included), effective = HP actually restored
 *   shield  a shield given; amount = its value
 *   cost    HP the unit paid for its own ability (Blade, Imbibitor Lunae...)
 *   set     "set HP to X" effects; amount can be negative
 */
export interface HpEvent {
  av: number;
  kind: "hit" | "absorb" | "heal" | "shield" | "cost" | "set";
  sourceId: string;
  targetId: string;
  amount: number;
  effective: number;
  hpAfter: number;
  maxHp: number;
  label?: string;
  /** hit only: the share of a teammate's hit sent to this unit (Fu Xuan's Matrix of Prescience). */
  distributed?: boolean;
}

/**
 * Somebody's turn begins or ends (same shape as the engine's TurnMark, sim-types.ts). Summons, countdowns and
 * Elation Skills without an Aha Instant have a single mark ("once"). Follow-ups, Ultimates and Assist Skill attacks have none of their own.
 */
export interface TurnMark {
  av: number;
  kind: "turn" | "extraTurn" | "ahaInstant" | "summon" | "countdown" | "chorus" | "soloElation";
  phase: "start" | "end" | "once";
  /** The unit, the memomaster of a memosprite, who a summon acts for, or Aha (not one of the units). */
  actorId: string;
  /** Who has the turn, e.g. "Welt" or "Garmentmaker". */
  name: string;
  /** The mark belongs right before `events[at]`. */
  at: number;
}

export interface SimResult {
  /** The AV the fight was simulated up to (150 + 100 × (cycles − 1) under MoC rules). */
  maxAv: number;
  units: SimUnit[];
  events: SimEvent[];
  /** Every HP and shield change on the ally side, in time order. Missing = none recorded. */
  hpEvents?: HpEvent[];
  /** Starts and ends of the turns on the allies' side, in the order they happened. Missing = none recorded. */
  turnMarks?: TurnMark[];
}

/* ---------- Catalog (what the dropdowns list) ---------- */

/** Display name, e.g. "Quantum". */
export type Element = string;
/** Kept as a plain string so a new Path from a future patch doesn't break the UI. */
export type Path = string;

export interface BaseStats {
  hp: number;
  atk: number;
  def: number;
  spd: number;
}

export interface CatalogCharacter {
  id: string;
  name: string;
  path: Path;
  element: Element;
  rarity: 4 | 5;
  /** Signature light cone id, set only when that light cone is in the catalog (5★ characters). */
  signatureLightCone?: string;
  /** Eidolon to start at when picked, if not the rarity default (the Trailblazer: E6). */
  defaultEidolon?: number;
  /** Level 80 base stats. */
  base: BaseStats & { taunt: number };
  /** True if the kit is from beta/leak data and may change. */
  unreleased?: boolean;
  /** Half-body art URL (images.ts). Missing → the picker shows the first letter. */
  image?: string;
  /** The character's EX Eidolon (Affinitive Eidolon), if it has one. The slot shows a toggle for it. */
  exEidolon?: { name: string; text: string };
  /** The beta version its rework comes from ("5.0 beta (4.8.51)"), if it has one. The slot shows a toggle for it. */
  betaVersion?: string;
  /**
   * This support buffs one teammate you can pick: `uses` = with what ("Skill"), `auto` = who it picks on its own ("highest ATK").
   * `label` replaces "Buff target", `secondFrom` = the Eidolon from which you may pick two, `spendsTurn` = it costs the teammate a turn.
   */
  buffTarget?: { uses: string; auto: string; label?: string; secondFrom?: number; spendsTurn?: boolean };
  /** Always acts by itself (Gilgamesh), so it cannot be picked for something that takes a turn (BuffTargetDef.spendsTurn). */
  actsAutomatically?: boolean;
  /** The Ultimate gives Energy to one teammate or to the whole team, so it waits for them in the automatic Ultimate order. */
  ultGivesEnergy?: "one" | "team";
}

export interface CatalogLightCone {
  id: string;
  name: string;
  path: Path;
  rarity: 3 | 4 | 5;
  /** Card art URL (images.ts). */
  image?: string;
  /** Level 80 base stats (no SPD on light cones). */
  base: Omit<BaseStats, "spd">;
}

export interface CatalogSet {
  id: string;
  name: string;
  kind: "relic" | "planar";
  /** Set picture URL (images.ts). */
  image?: string;
}

export interface Catalog {
  characters: CatalogCharacter[];
  lightCones: CatalogLightCone[];
  relicSets: CatalogSet[];
  planarSets: CatalogSet[];
}
