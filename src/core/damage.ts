/**
 * Pure damage formulas. No engine state lives here: every function takes plain numbers,
 * so you can unit-test them, call them from kits, or reuse them in a quick calculator.
 *
 * Outgoing hit:
 *   DMG = BaseDMG x CRIT x DMG% x Weaken x DEF x RES x Vulnerability x Mitigation x Broken
 *
 * Break DMG (on Weakness Break):
 *   LevelMult x ElementMult x MaxToughnessMult x (1 + BreakEffect) x DEF x RES x Vuln x Mitigation x Broken
 *
 * Super Break DMG (per hit that reduces Toughness while the enemy is already Broken):
 *   LevelMult x (ToughnessReduced / 10) x (1 + BreakEffect) x SuperBreakMult x DEF x RES x Vuln x Mitigation x Broken
 *
 * Contra-Time DMG (5.0, Finality): a normal hit x (1 + base Contra-Time) x (1 + Contra-Time DMG Boost).
 * Contra-Break DMG (5.0): see contraBreakDamage below.
 *
 * Sources: Prydwen damage formula guide, KQM SRL damage formula page, HSR fandom wiki
 * Toughness page, community Super Break write-ups. See docs/ENGINE.md for links.
 */

import {
  BLEED_CAP_MULT,
  BLEED_HP_RATIO_ELITE,
  BLEED_HP_RATIO_NORMAL,
  BREAK_ELEMENT_MULTIPLIER,
  BROKEN_MULTIPLIER,
  BURN_MULT,
  CONTRA_BREAK_LEVEL_MULTIPLIER,
  ELATION_LEVEL_MULTIPLIER,
  ENTANGLEMENT_MULT_PER_STACK,
  FREEZE_MULT,
  PUNCHLINE_HALF,
  PUNCHLINE_MAX_BONUS,
  RES_MAX,
  RES_MIN,
  SHOCK_MULT,
  TOUGHNESS_UNIT,
  UNBROKEN_MULTIPLIER,
  WIND_SHEAR_MULT_PER_STACK,
  breakLevelMultiplier,
} from './constants';
import type { Element } from './types';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// ---------------------------------------------------------------------------
// The multiplier zones. Each returns a number you multiply into the total.
// ---------------------------------------------------------------------------

/** Base DMG = (skill multiplier + extra multiplier) x scaling stat + flat extra DMG. */
export function baseDamage(
  skillMultiplier: number,
  scalingStat: number,
  extraMultiplier = 0,
  flatExtra = 0,
): number {
  return (skillMultiplier + extraMultiplier) * scalingStat + flatExtra;
}

export type CritMode = 'expected' | 'crit' | 'noCrit';

/**
 * CRIT zone.
 *  - 'expected': 1 + clamp(CR, 0, 1) x CD (the average over many hits, what DPAV uses)
 *  - 'crit':     1 + CD
 *  - 'noCrit':   1
 */
export function critMultiplier(critRate: number, critDmg: number, mode: CritMode = 'expected'): number {
  if (mode === 'crit') return 1 + critDmg;
  if (mode === 'noCrit') return 1;
  return 1 + clamp(critRate, 0, 1) * critDmg;
}

/** DMG% zone: 1 + elemental DMG% + all-type DMG% + ability-type DMG% (basic/skill/ult/FuA/DoT). */
export function dmgBonusMultiplier(totalDmgBonus: number): number {
  return 1 + totalDmgBonus;
}

/** Weaken zone (attacker is Weakened): 1 - weaken%. */
export function weakenMultiplier(weaken: number): number {
  return Math.max(0, 1 - weaken);
}

/** Enemy DEF value: 200 + 10 x level (before DEF% changes). */
export function enemyBaseDef(enemyLevel: number): number {
  return 200 + 10 * enemyLevel;
}

/**
 * DEF zone.
 *   DEF  = BaseDEF x max(0, 1 + DEF% - DEF reduction - DEF ignore) + flat DEF
 *   mult = 1 - DEF / (DEF + 200 + 10 x attacker level)
 *
 * With no DEF changes this simplifies to (Lv_a + 20) / ((Lv_e + 20) + (Lv_a + 20)),
 * which is exactly 0.5 when the attacker and the enemy have the same level.
 */
export function defMultiplier(opts: {
  attackerLevel: number;
  enemyLevel: number;
  defReduction?: number; // debuffs on the enemy (e.g. Pela, Silver Wolf)
  defIgnore?: number; // attacker-side "ignores X% DEF" from the kit or light cone text
  defBonus?: number; // enemy DEF% buffs
  flatDef?: number;
}): number {
  const { attackerLevel, enemyLevel, defReduction = 0, defIgnore = 0, defBonus = 0, flatDef = 0 } = opts;
  const def = Math.max(0, enemyBaseDef(enemyLevel) * Math.max(0, 1 + defBonus - defReduction - defIgnore) + flatDef);
  return 1 - def / (def + 200 + 10 * attackerLevel);
}

/**
 * RES zone: 1 - clamp(RES - RES PEN, -100%, 90%). Range is [0.1, 2].
 * `res` is the enemy's RES to the attack's element (0 if weak, 0.2 base, 0.4 resisted).
 */
export function resMultiplier(res: number, resPen = 0): number {
  return 1 - clamp(res - resPen, RES_MIN, RES_MAX);
}

/** Vulnerability / DMG Taken zone: 1 + all vulnerability that applies to this hit. */
export function vulnerabilityMultiplier(vulnerability: number): number {
  return 1 + vulnerability;
}

/** DMG Mitigation zone: each source multiplies separately, product of (1 - r). */
export function mitigationMultiplier(reductions: readonly number[] = []): number {
  return reductions.reduce((acc, r) => acc * (1 - r), 1);
}

/** Toughness zone: 0.9 while the enemy has Toughness, 1.0 once it is Broken. */
export function brokenMultiplier(isBroken: boolean): number {
  return isBroken ? BROKEN_MULTIPLIER : UNBROKEN_MULTIPLIER;
}

// ---------------------------------------------------------------------------
// The enemy-side multipliers are shared by normal hits, Break, Super Break and DoTs.
// ---------------------------------------------------------------------------

export interface DefenderZones {
  attackerLevel: number;
  enemyLevel: number;
  defReduction?: number;
  defIgnore?: number;
  defBonus?: number;
  res: number;
  resPen?: number;
  vulnerability?: number;
  mitigation?: readonly number[];
  isBroken: boolean;
}

export interface DefenderBreakdown {
  def: number;
  res: number;
  vulnerability: number;
  mitigation: number;
  broken: number;
  total: number;
}

export function defenderMultipliers(z: DefenderZones): DefenderBreakdown {
  const def = defMultiplier(z);
  const res = resMultiplier(z.res, z.resPen ?? 0);
  const vulnerability = vulnerabilityMultiplier(z.vulnerability ?? 0);
  const mitigation = mitigationMultiplier(z.mitigation ?? []);
  const broken = brokenMultiplier(z.isBroken);
  return { def, res, vulnerability, mitigation, broken, total: def * res * vulnerability * mitigation * broken };
}

// ---------------------------------------------------------------------------
// Normal hit
// ---------------------------------------------------------------------------

export interface HitInput extends DefenderZones {
  /** Skill multiplier, e.g. 1.0 for "100% of ATK". */
  multiplier: number;
  /** The stat the skill scales on (ATK, DEF or Max HP), already including all buffs. */
  scalingStat: number;
  extraMultiplier?: number;
  flatExtra?: number;
  critRate: number;
  critDmg: number;
  critMode?: CritMode;
  /** Sum of every DMG% that applies to this hit (elemental + all-type + ability-type). */
  dmgBonus?: number;
  weaken?: number;
}

export interface HitResult {
  damage: number;
  zones: {
    base: number;
    crit: number;
    dmgBonus: number;
    weaken: number;
  } & DefenderBreakdown;
}

export function computeHit(h: HitInput): HitResult {
  const base = baseDamage(h.multiplier, h.scalingStat, h.extraMultiplier ?? 0, h.flatExtra ?? 0);
  const crit = critMultiplier(h.critRate, h.critDmg, h.critMode ?? 'expected');
  const dmgBonus = dmgBonusMultiplier(h.dmgBonus ?? 0);
  const weaken = weakenMultiplier(h.weaken ?? 0);
  const d = defenderMultipliers(h);
  return {
    damage: base * crit * dmgBonus * weaken * d.total,
    zones: { base, crit, dmgBonus, weaken, ...d },
  };
}

// ---------------------------------------------------------------------------
// Elation DMG (4.0)
// ---------------------------------------------------------------------------

/** 1 + 5P / (P + 240): 20 Punchline = x1.38, 60 = x2, 240 = x3.5, never more than x6. */
export function punchlineMultiplier(punchline: number): number {
  const p = Math.max(0, punchline);
  return 1 + (PUNCHLINE_MAX_BONUS * p) / (p + PUNCHLINE_HALF);
}

export interface ElationInput extends DefenderZones {
  /** The ability's Elation DMG multiplier, e.g. 0.5 for "50% Elation DMG". */
  multiplier: number;
  critRate: number;
  critDmg: number;
  critMode?: CritMode;
  /** The Elation stat, 0.4 = 40%. */
  elation: number;
  /** Punchline (or Certified Banger) taken into account. */
  punchline: number;
  merrymake?: number;
}

export interface ElationResult {
  damage: number;
  zones: { base: number; crit: number; elation: number; punchline: number; merrymake: number } & DefenderBreakdown;
}

/**
 * Elation DMG = level multiplier x ability multiplier x CRIT x (1 + Elation) x Punchline x (1 + merrymake) x the enemy-side zones.
 * No ATK, no DMG Boost, no Weaken.
 */
export function elationDamage(e: ElationInput): ElationResult {
  const level = ELATION_LEVEL_MULTIPLIER[e.attackerLevel];
  if (level === undefined) throw new Error(`No Elation level multiplier for level ${e.attackerLevel}. Add it to ELATION_LEVEL_MULTIPLIER in src/core/constants.ts.`);
  const base = level * e.multiplier;
  const crit = critMultiplier(e.critRate, e.critDmg, e.critMode ?? 'expected');
  const elation = 1 + e.elation;
  const punchline = punchlineMultiplier(e.punchline);
  const merrymake = 1 + (e.merrymake ?? 0);
  const d = defenderMultipliers(e);
  return { damage: base * crit * elation * punchline * merrymake * d.total, zones: { base, crit, elation, punchline, merrymake, ...d } };
}

// ---------------------------------------------------------------------------
// Break, Super Break and Break DoTs
// ---------------------------------------------------------------------------

/** Max Toughness multiplier = 0.5 + MaxToughness / 40 (display units; /120 in old internal units). */
export function maxToughnessMultiplier(maxToughness: number): number {
  return 0.5 + maxToughness / 40;
}

export interface BreakInput extends Omit<DefenderZones, 'isBroken'> {
  element: Element;
  breakEffect: number;
  maxToughness: number;
  /** Extra "Break DMG increase" type bonuses, e.g. from some traces. Multiplies (1 + x). */
  breakDmgBonus?: number;
}

/** Initial Break DMG when Toughness hits 0. The enemy is Broken at this point, so Broken mult = 1. */
export function breakDamage(b: BreakInput): number {
  const d = defenderMultipliers({ ...b, isBroken: true });
  return (
    breakLevelMultiplier(b.attackerLevel) *
    BREAK_ELEMENT_MULTIPLIER[b.element] *
    maxToughnessMultiplier(b.maxToughness) *
    (1 + b.breakEffect) *
    (1 + (b.breakDmgBonus ?? 0)) *
    d.total
  );
}

export interface SuperBreakInput extends DefenderZones {
  breakEffect: number;
  /** Toughness the hit would have reduced (display units), after Break Efficiency. */
  toughnessReduced: number;
  /** Super Break DMG multiplier from the source, e.g. Harmony MC at 1.0-1.6, Ruan Mei, etc. */
  superBreakMultiplier: number;
  breakDmgBonus?: number;
}

/** Super Break DMG. Cannot crit and ignores DMG% bonuses. */
export function superBreakDamage(s: SuperBreakInput): number {
  const d = defenderMultipliers(s);
  return (
    breakLevelMultiplier(s.attackerLevel) *
    (s.toughnessReduced / TOUGHNESS_UNIT) *
    (1 + s.breakEffect) *
    s.superBreakMultiplier *
    (1 + (s.breakDmgBonus ?? 0)) *
    d.total
  );
}

// ---------------------------------------------------------------------------
// Contra-Break DMG (5.0, the Path of Finality)
// ---------------------------------------------------------------------------

export interface ContraBreakInput extends DefenderZones {
  /** 2 = "200% Contra-Break DMG". */
  multiplier: number;
  /**
   * What the DMG grows with:
   *  - `toughnessReduced`: abilities, the Toughness Reduction of the hit after Break Efficiency (display units), like Super Break;
   *  - `maxToughness`: a filled Contra-Toughness bar, and Break DMG that a kit "upgrades to Contra-Break DMG", like a Weakness Break.
   */
  per: { toughnessReduced: number } | { maxToughness: number };
  breakEffect: number;
  breakDmgBonus?: number;
  critRate: number;
  critDmg: number;
  critMode?: CritMode;
  /** Base Contra-Time DMG increase + base Contra-Break DMG increase. */
  baseBonus?: number;
  /** Contra-Time DMG Boost + Contra-Break DMG Boost. */
  boost?: number;
  /** Final Amplification. */
  finalAmp?: number;
}

export interface ContraBreakResult {
  damage: number;
  zones: { base: number; crit: number; breakEffect: number; contraBase: number; contraBoost: number; finalAmp: number } & DefenderBreakdown;
}

/**
 * Contra-Break DMG = level multiplier x ability multiplier x (Toughness Reduction / 10, or 0.5 + Max Toughness / 40) x (1 + Break Effect) x
 * (1 + Break DMG increase) x (1 + base bonus) x (1 + boost) x (1 + Final Amplification) x CRIT x the enemy-side zones. No Type multiplier, no DMG Boost, no Weaken. The Broken
 * zone is the enemy's real one.
 */
export function contraBreakDamage(c: ContraBreakInput): ContraBreakResult {
  const level = CONTRA_BREAK_LEVEL_MULTIPLIER[c.attackerLevel];
  if (level === undefined) throw new Error(`No Contra-Break level multiplier for level ${c.attackerLevel}. Add it to CONTRA_BREAK_LEVEL_MULTIPLIER in src/core/constants.ts.`);
  const toughness = 'maxToughness' in c.per ? maxToughnessMultiplier(c.per.maxToughness) : c.per.toughnessReduced / TOUGHNESS_UNIT;
  const base = level * c.multiplier * toughness;
  const crit = critMultiplier(c.critRate, c.critDmg, c.critMode ?? 'expected');
  const breakEffect = (1 + c.breakEffect) * (1 + (c.breakDmgBonus ?? 0));
  const contraBase = 1 + (c.baseBonus ?? 0);
  const contraBoost = 1 + (c.boost ?? 0);
  const finalAmp = 1 + (c.finalAmp ?? 0);
  const d = defenderMultipliers(c);
  return { damage: base * crit * breakEffect * contraBase * contraBoost * finalAmp * d.total, zones: { base, crit, breakEffect, contraBase, contraBoost, finalAmp, ...d } };
}

export type EnemyRank = 'normal' | 'elite' | 'boss';

export interface BreakDotInput extends DefenderZones {
  element: Element;
  breakEffect: number;
  maxToughness: number;
  enemyMaxHp: number;
  enemyRank: EnemyRank;
  /** Wind Shear or Entanglement stacks. */
  stacks?: number;
  breakDmgBonus?: number;
}

/**
 * Damage of one tick of the element's Break effect (before DEF/RES etc. are applied this
 * returns the "base", then multiplies everything in).
 *  - Physical Bleed:   min(16% Max HP (7% elite/boss), 2 x LvMult x MaxToughMult)
 *  - Fire Burn:        1 x LvMult
 *  - Lightning Shock:  2 x LvMult
 *  - Wind Shear:       1 x LvMult x stacks
 *  - Ice Freeze:       1 x LvMult (dealt once on thaw)
 *  - Quantum Entangle: 0.6 x stacks x LvMult x MaxToughMult (dealt once, at the enemy's turn)
 *  - Imaginary:        no damage, only delay + SPD down
 */
export function breakDotDamage(i: BreakDotInput): number {
  const lv = breakLevelMultiplier(i.attackerLevel);
  const tm = maxToughnessMultiplier(i.maxToughness);
  let base: number;
  switch (i.element) {
    case 'physical': {
      const ratio = i.enemyRank === 'normal' ? BLEED_HP_RATIO_NORMAL : BLEED_HP_RATIO_ELITE;
      base = Math.min(ratio * i.enemyMaxHp, BLEED_CAP_MULT * lv * tm);
      break;
    }
    case 'fire':
      base = BURN_MULT * lv;
      break;
    case 'lightning':
      base = SHOCK_MULT * lv;
      break;
    case 'wind':
      base = WIND_SHEAR_MULT_PER_STACK * lv * (i.stacks ?? 1);
      break;
    case 'ice':
      base = FREEZE_MULT * lv;
      break;
    case 'quantum':
      base = ENTANGLEMENT_MULT_PER_STACK * (i.stacks ?? 1) * lv * tm;
      break;
    case 'imaginary':
      return 0;
  }
  const d = defenderMultipliers(i);
  return base * (1 + i.breakEffect) * (1 + (i.breakDmgBonus ?? 0)) * d.total;
}
