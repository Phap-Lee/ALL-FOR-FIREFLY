/**
 * simulate() input and output. The output shape is agreed with the DPAV team-view UI:
 * do not rename or remove fields; adding optional fields is fine.
 */

import type { DamageType } from '../core/damageType';
import type { AbilitySlot, DamageTag, TargetPriority } from '../core/types';
import type { EnemyInput, TeamMemberInput } from './battle';

export interface SimInput {
  team: TeamMemberInput[];
  enemies: EnemyInput[];
  /** Memory of Chaos cycles: cycle 0 is 150 AV, each later one is 100 AV. */
  cycles: number;
  /** 'expected' (default) averages crits so results are stable; 'rolled' rolls them. */
  critMode?: 'expected' | 'rolled';
  seed?: number;
  /** How auto-battle picks single-target attacks. Default 'lowestHpPct'. */
  targeting?: TargetPriority;
  /**
   * Who uses their Ultimate first when several are ready: positions in `team`, highest priority first.
   * Left out = automatic (first ready, first used; Ultimates that give Energy wait for the allies who get it).
   */
  ultOrder?: number[];
}

/**
 * 'memosprite' (3.0): a memosprite's own action, logged under its memomaster (actorId = the memomaster).
 * 'elation' (4.0): an Elation Skill. Elation DMG inside another ability counts for that ability.
 */
export type SimAction = 'basic' | 'skill' | 'ult' | 'followup' | 'dot' | 'break' | 'superbreak' | 'memosprite' | 'elation' | 'enemy' | 'other';

/** Damage of one type and one ability inside an event, e.g. the Super Break DMG that came with a Skill. */
export interface DamagePart {
  type: DamageType;
  /** What dealt it, e.g. "Firefly Fyrefly Type-IV: Deathstar Overload" or "Fire Weakness Break". */
  label: string;
  /** The ability slot it belongs to, if any: tells a Contra-Break Skill from a Contra-Break Ultimate. */
  slot?: AbilitySlot;
  /** DoT only: it comes from a Weakness Break (Burn, Bleed, Shock, Wind Shear), not from a kit. */
  breakDot?: boolean;
  damage: number;
}

export interface SimEvent {
  av: number;
  actorId: string;
  action: SimAction;
  targetIds: string[];
  damage: number;
  label?: string;
  // Optional extras, safe to ignore:
  /** `damage` split by damage type (core/damageType.ts). The parts add up to `damage`. Missing = no damage. */
  parts?: DamagePart[];
  cycle?: number;
  sp?: number;
  energyAfter?: number;
  toughnessAfter?: Record<string, number>;
  brokeIds?: string[];
  /** Which ability slot was used ('basic', 'enhancedBasic', 'skill', 'ult', 'talent', ...). */
  slot?: AbilitySlot;
  /** Damage tags of the action ('followUp', 'technique', ...). Lets the UI name the action type. */
  tags?: DamageTag[];
  /** True when the action was taken in an extra turn (e.g. Seele's Resurgence). */
  extraTurn?: boolean;
  /** Name of the ally an ability for one ally was aimed at (Bronya's Skill on Seele), the user included. */
  allyTarget?: string;
  /**
   * Enemy attacks only: HP each ally lost (the part that got past shields), by ally id. Kept apart from
   * `damage` so it never counts toward the team's damage per AV. The survival results do not use this: they
   * count the full hit, shields included, from `hpEvents`.
   */
  damageTaken?: Record<string, number>;
}

/**
 * Somebody's turn begins or ends (for the timeline). Kept apart from `events`, so nothing that counts actions or damage can
 * trip over it. Everything between a 'start' and its 'end' happened inside that turn; follow-ups, Ultimates and Assist Skill
 * attacks get no marks of their own.
 *
 *   turn, extraTurn      a character or memosprite: 'start' and 'end'
 *   ahaInstant           Aha's turn or extra turn with all its Elation Skills: 'start' and 'end'
 *   summon, countdown    Lightning-Lord, Complete Combustion...: only 'once', right before what it does
 *   chorus               Finality Chorus (5.0): 'start' right after the Finality Skill, 'end' when the Finality Countdown takes action
 *   soloElation          an Elation Skill without an Aha Instant (Evanescia's E1): only 'once', right before it
 */
export interface TurnMark {
  av: number;
  kind: 'turn' | 'extraTurn' | 'ahaInstant' | 'summon' | 'countdown' | 'chorus' | 'soloElation';
  phase: 'start' | 'end' | 'once';
  /** Whose results it belongs to: the unit itself, the memomaster of a memosprite, or who a summon acts for. */
  actorId: string;
  /** Who has the turn, e.g. "Welt" or "Garmentmaker". */
  name: string;
  /** How many `events` were there already: this mark belongs right before `events[at]`. */
  at: number;
}

/**
 * One change to an ally's HP or shields. The UI builds the "Damage taken" and
 * "Healing and shields" results from these. Summons are credited to their owner.
 *
 *   kind      sourceId        amount                                   effective
 *   hit       the enemy       DMG after DEF, RES, DMG reduction        HP actually lost
 *   absorb    the shielder    DMG a shield soaked from a hit           same as amount
 *   heal      the healer      full heal after Outgoing Healing         HP actually restored (no overheal)
 *   shield    the shielder    shield value given                       same as amount
 *   cost      who made it     HP consumed (Blade, Imbibitor Lunae...)  same as amount
 *   set       who set it      HP change from "set HP to X" effects     same as amount (can be negative)
 *
 * One enemy hit can make several records: an `absorb` for each shield it ate into, then the `hit`.
 */
export interface HpEvent {
  av: number;
  kind: 'hit' | 'absorb' | 'heal' | 'shield' | 'cost' | 'set';
  sourceId: string;
  targetId: string;
  amount: number;
  effective: number;
  /** The target's HP and Max HP right after this. */
  hpAfter: number;
  maxHp: number;
  label?: string;
  /** `hit` only: this is the share of a teammate's hit sent to this unit (Fu Xuan's Matrix). */
  distributed?: boolean;
}

export interface SimUnitInfo {
  id: string;
  name: string;
  kind: 'ally' | 'enemy';
  // Enemies only (optional extras):
  /** Position in the enemy line, 0 = leftmost. Respawns keep the position they replace. */
  line?: number;
  /** 0 = there from the start, 1 = first respawn, ... */
  generation?: number;
  /** Enemy rank, so the UI can tell fodder from elites. */
  rank?: 'normal' | 'elite' | 'boss';
  spawnedAt?: number;
  defeatedAt?: number;
  /** Unit that landed the killing blow. */
  killerId?: string;
}

export interface SimResult {
  maxAv: number;
  units: SimUnitInfo[];
  events: SimEvent[];
  /** Every HP and shield change on the ally side, in time order (optional extra). */
  hpEvents?: HpEvent[];
  /** Starts and ends of the turns on the allies' side, in the order they happened (optional extra). */
  turnMarks?: TurnMark[];
}
