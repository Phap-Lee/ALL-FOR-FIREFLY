/**
 * Game constants shared by the damage formulas and the engine.
 *
 * A new number that is not confirmed yet gets a GUESS comment.
 */

import type { Element } from './types';

/** Every unit's action gauge is this long. AV to act = remaining gauge / SPD. */
export const ACTION_GAUGE = 10_000;

/** Memory of Chaos style cycles: the first cycle is 150 AV, every later one is 100 AV. */
export const FIRST_CYCLE_AV = 150;
export const CYCLE_AV = 100;

/** AV at which cycle `n` (0-based) ends. Cycle 0 ends at 150, cycle 1 at 250, ... */
export function cycleEndAv(cycleIndex: number): number {
  return FIRST_CYCLE_AV + CYCLE_AV * cycleIndex;
}

/** Which 0-based cycle a given AV falls in. AV 0..150 is cycle 0, (150..250] is cycle 1. */
export function cycleAt(av: number): number {
  if (av <= FIRST_CYCLE_AV) return 0;
  return Math.ceil((av - FIRST_CYCLE_AV) / CYCLE_AV);
}

// ---------------------------------------------------------------------------
// Skill Points and Energy
// ---------------------------------------------------------------------------

export const SP_START = 3;
export const SP_MAX_DEFAULT = 5;

/** Base energy a character gets for its own actions, before Energy Regeneration Rate. */
export const ENERGY_BASIC = 20;
export const ENERGY_SKILL = 30;
export const ENERGY_ULT = 5;
export const ENERGY_KILL = 10;

/** Memory of Chaos and most endgame modes start characters at 50% energy. */
export const DEFAULT_START_ENERGY_RATIO = 0.5;

// ---------------------------------------------------------------------------
// Enemy defaults
// ---------------------------------------------------------------------------

/**
 * Enemy base RES to an element it is not weak to, when the enemy definition gives no number. The app always sends one:
 * 10% unless you type another (lee 2026-12-17, src/ui/enemyRes.ts), so this 20% only counts for enemies built in code.
 */
export const ENEMY_BASE_RES = 0.2;
/** RES when the enemy is weak to the element. */
export const ENEMY_WEAK_RES = 0.0;

/** RES can never go below -100% or above 90%, so the RES multiplier is in [0.1, 2]. */
export const RES_MIN = -1;
export const RES_MAX = 0.9;

/** Damage taken multiplier from Toughness: enemies with Toughness up take 10% less. */
export const UNBROKEN_MULTIPLIER = 0.9;
export const BROKEN_MULTIPLIER = 1.0;

// ---------------------------------------------------------------------------
// Toughness and Break
// ---------------------------------------------------------------------------

/**
 * Toughness values in this project use the in-game DISPLAY units introduced in 2.3
 * (a Basic ATK usually shows "10"). Older community sheets used internal units, which
 * are 3x larger (a Basic ATK = 30). If you copy a number from an old source, divide by 3.
 */
export const TOUGHNESS_UNIT = 10;

/** When Weakness Broken, the enemy's action is delayed by 25%. */
export const BREAK_DELAY = 0.25;

/**
 * Weakness Break Efficiency cap. The wiki says "a cap of 300%" (raised from 200% in 2.7).
 * Confirmed by lee (2026-12-16): the total toughness multiplier (1 + efficiency) caps at 3.0.
 */
export const BREAK_EFFICIENCY_MULT_CAP = 3.0;

/** Element multiplier used by the Break DMG formula. */
export const BREAK_ELEMENT_MULTIPLIER: Record<Element, number> = {
  physical: 2,
  fire: 2,
  ice: 1,
  lightning: 1,
  wind: 1.5,
  quantum: 0.5,
  imaginary: 0.5,
};

/**
 * Break "Level Multiplier" by attacker level. Characters are level 80 in practice.
 * Only the levels confirmed from the wiki are filled in. Levels 81-95 are only used when
 * an enemy-side effect breaks Toughness.
 * TODO: fill in the full table from the wiki "Toughness" page if lower levels are needed.
 */
export const BREAK_LEVEL_MULTIPLIER: Record<number, number> = {
  1: 54.0,
  20: 139.7703,
  50: 774.9041,
  80: 3767.5533,
  95: 7494.3713,
};

export function breakLevelMultiplier(level: number): number {
  const v = BREAK_LEVEL_MULTIPLIER[level];
  if (v === undefined) {
    throw new Error(
      `No Break level multiplier for level ${level}. Add it to BREAK_LEVEL_MULTIPLIER in src/core/constants.ts.`,
    );
  }
  return v;
}

// ---------------------------------------------------------------------------
// Elation DMG and Aha (4.0, wiki "Elation DMG", "Punchline", "Aha Instant", "Certified Banger")
// ---------------------------------------------------------------------------

/** Elation DMG level multiplier by attacker level (about twice the Break one). Characters are level 80 in practice. */
export const ELATION_LEVEL_MULTIPLIER: Record<number, number> = { 1: 108, 20: 279.54068, 50: 1549.8082, 80: 7535.107 };

/** Punchline multiplier = 1 + 5 x Punchline / (Punchline + 240). */
export const PUNCHLINE_MAX_BONUS = 5;
export const PUNCHLINE_HALF = 240;

/** Aha's SPD = 80 + 1/5 of the fastest Elation character's SPD + 1/10 of the 2nd, 1/20 of the 3rd and 1/40 of the 4th. */
export const AHA_BASE_SPD = 80;
export const AHA_SPD_SHARES = [1 / 5, 1 / 10, 1 / 20, 1 / 40] as const;

// ---------------------------------------------------------------------------
// The Path of Finality (5.0 beta): Contra-Break DMG and Finality Energy
// ---------------------------------------------------------------------------

/**
 * Contra-Break DMG level multiplier by attacker level. Level 80 from the 4.8.51 beta formulas lee found (SeeleLeaks, 2026-12-25). No other level
 * is known.
 */
export const CONTRA_BREAK_LEVEL_MULTIPLIER: Record<number, number> = { 80: 1600 };

/**
 * Which of the two Contra-Break formulas a converted Super Break uses (lee 2026-12-26: the normal formula, without the Super Break multiplier):
 *  - 'toughness': the one of abilities with a multiplier of 100%, so 1600 x Toughness Reduction / 10;
 *  - 'maxToughness': the one of a triggered Contra-Break, so 1600 x (0.5 + Max Toughness / 40), like an upgraded Weakness Break.
 */
export const CONVERTED_SUPER_BREAK_BASE: 'toughness' | 'maxToughness' = 'toughness';

/** Finality Energy the team can hold. A full bar pays for one Finality Skill. */
export const FINALITY_ENERGY_MAX = 1000;

/** Certified Banger every Elation character has when the battle starts, and how long each instance lasts. */
export const CERTIFIED_BANGER_START = 20;
export const CERTIFIED_BANGER_TURNS = 2;

/** Break effect durations, in the enemy's own turns. */
/**
 * Base chance of the Break debuff (Bleed, Burn, Freeze, ...). lee 2026-12-20 (replaces the 2026-12-16 "always
 * lands" rule): rolled like any base-chance debuff, 150% x (1 + attacker EHR) x (1 - Effect RES) x (1 - Debuff
 * RES). That is the ~11.2% EHR breakpoint against 40% Effect RES (1.5 x 1.112 x 0.6 = 100.08%).
 */
export const BREAK_DEBUFF_BASE_CHANCE = 1.5;

export const BREAK_EFFECT_DURATION: Record<Element, number> = {
  physical: 2, // Bleed
  fire: 2, // Burn
  ice: 1, // Freeze
  lightning: 2, // Shock
  wind: 2, // Wind Shear
  quantum: 1, // Entanglement
  imaginary: 1, // Imprisonment
};

/** Bleed: % of enemy Max HP, capped by 2 x LevelMult x MaxToughnessMult. */
export const BLEED_HP_RATIO_NORMAL = 0.16;
export const BLEED_HP_RATIO_ELITE = 0.07;
export const BLEED_CAP_MULT = 2;

export const BURN_MULT = 1;
export const SHOCK_MULT = 2;
export const WIND_SHEAR_MULT_PER_STACK = 1;
export const WIND_SHEAR_STACKS_NORMAL = 1;
export const WIND_SHEAR_STACKS_ELITE = 3;
export const WIND_SHEAR_MAX_STACKS = 5;

export const FREEZE_MULT = 1;
/** After thawing, a frozen enemy's action is advanced by 50%. */
export const FREEZE_THAW_ADVANCE = 0.5;

export const ENTANGLEMENT_MULT_PER_STACK = 0.6;
export const ENTANGLEMENT_MAX_STACKS = 5;
/** Entanglement delays the enemy by 20% x (1 + Break Effect). */
export const ENTANGLEMENT_DELAY = 0.2;

/** Imprisonment delays the enemy by 30% x (1 + Break Effect) and lowers SPD by 10%. */
export const IMPRISONMENT_DELAY = 0.3;
export const IMPRISONMENT_SPD_DOWN = 0.1;
