/**
 * gear.ts — what the user picks for each team slot, and how it turns into stats.
 *
 * HSR stat formula (the same for every character):
 *   final ATK = (character base ATK + light cone base ATK) × (1 + ATK%) + flat ATK
 *   final SPD = character base SPD × (1 + SPD%) + flat SPD
 * HP and DEF work like ATK. Crit, Break Effect, ER, etc. are plain sums.
 *
 * Relic main stats below are the +15, 5★ values (Max = Base + 15 × Per Lv.),
 * checked against the fandom wiki "Relic/Stats" Main Stat Values table on 2026-12-17.
 */
import type { CatalogCharacter, CatalogLightCone } from "./contract";

export type StatKey =
  | "hp_pct"
  | "atk_pct"
  | "def_pct"
  | "hp"
  | "atk"
  | "def"
  | "spd"
  | "crit_rate"
  | "crit_dmg"
  | "dmg_bonus"
  | "break_effect"
  | "effect_hit"
  | "effect_res"
  | "energy_regen"
  | "outgoing_heal";

export const STAT_LABEL: Record<StatKey, string> = {
  hp_pct: "HP%",
  atk_pct: "ATK%",
  def_pct: "DEF%",
  hp: "HP",
  atk: "ATK",
  def: "DEF",
  spd: "SPD",
  crit_rate: "CRIT Rate",
  crit_dmg: "CRIT DMG",
  dmg_bonus: "Elemental DMG%",
  break_effect: "Break Effect",
  effect_hit: "Effect Hit Rate",
  effect_res: "Effect RES",
  energy_regen: "Energy Regen",
  outgoing_heal: "Outgoing Healing",
};

/** Stats stored as fractions (0.5 = 50%) are shown with a % sign. */
export const PERCENT_STATS = new Set<StatKey>([
  "hp_pct", "atk_pct", "def_pct", "crit_rate", "crit_dmg", "dmg_bonus",
  "break_effect", "effect_hit", "effect_res", "energy_regen", "outgoing_heal",
]);

/** +15 5★ main stat values, from the wiki table (lee sent the same table 2026-12-17). */
export const MAIN_STAT_VALUES: Record<StatKey, number> = {
  hp: 705.6, // head, always
  atk: 352.8, // hands, always
  def: 0,
  hp_pct: 0.432,
  atk_pct: 0.432,
  def_pct: 0.54,
  crit_rate: 0.324,
  crit_dmg: 0.648,
  effect_hit: 0.432,
  outgoing_heal: 0.345606, // was 0.3456 before 2026-12-17
  spd: 25.032,
  dmg_bonus: 0.388803, // every Element; was 0.3888
  break_effect: 0.648,
  energy_regen: 0.194394, // was 0.1944
  effect_res: 0,
};

/** Which main stats each variable relic slot can roll. */
export const MAIN_STAT_OPTIONS = {
  body: ["crit_rate", "crit_dmg", "atk_pct", "hp_pct", "def_pct", "effect_hit", "outgoing_heal"],
  feet: ["spd", "atk_pct", "hp_pct", "def_pct"],
  sphere: ["dmg_bonus", "atk_pct", "hp_pct", "def_pct"],
  rope: ["atk_pct", "energy_regen", "break_effect", "hp_pct", "def_pct"],
} as const satisfies Record<string, readonly StatKey[]>;

export type MainSlot = keyof typeof MAIN_STAT_OPTIONS;

/** Substats, in the order the slot shows them. You enter how many ROLLS each one has. */
export const SUBSTAT_KEYS = [
  "crit_rate", "crit_dmg", "atk_pct", "atk", "spd", "hp_pct", "hp",
  "def_pct", "def", "break_effect", "effect_hit", "effect_res",
] as const satisfies readonly StatKey[];

export type SubstatKey = (typeof SUBSTAT_KEYS)[number];

/**
 * How big one 5★ substat roll is (the first value a substat gets, and every
 * upgrade after). Each roll is Low (80% of High), Mid (90%) or High (100%).
 * Source: fandom wiki "Relic/Stats", Subsidiary Stat Values, 5-Star tab
 * (checked 2026-12-17; same numbers as lee's chart).
 */
export type RollQuality = "low" | "mid" | "high";

export const SUBSTAT_ROLL: Record<SubstatKey, Record<RollQuality, number>> = {
  crit_rate: { low: 0.02592, mid: 0.02916, high: 0.0324 },
  crit_dmg: { low: 0.05184, mid: 0.05832, high: 0.0648 },
  atk_pct: { low: 0.03456, mid: 0.03888, high: 0.0432 },
  hp_pct: { low: 0.03456, mid: 0.03888, high: 0.0432 },
  def_pct: { low: 0.0432, mid: 0.0486, high: 0.054 },
  break_effect: { low: 0.05184, mid: 0.05832, high: 0.0648 },
  effect_hit: { low: 0.03456, mid: 0.03888, high: 0.0432 },
  effect_res: { low: 0.03456, mid: 0.03888, high: 0.0432 },
  spd: { low: 2.0, mid: 2.3, high: 2.6 },
  atk: { low: 16.935, mid: 19.051877, high: 21.168754 },
  def: { low: 16.935, mid: 19.051877, high: 21.168754 },
  hp: { low: 33.87004, mid: 38.103795, high: 42.33751 },
};

/** Every roll counts as this quality for now (lee 2026-12-17: Avg/Mid for all substats). */
export const ROLL_QUALITY: RollQuality = "mid";

/** Value of `rolls` rolls of a substat, e.g. 5 CRIT Rate rolls at Mid = 0.1458 (14.58%). */
export function substatValue(key: SubstatKey, rolls: number, quality: RollQuality = ROLL_QUALITY): number {
  return SUBSTAT_ROLL[key][quality] * rolls;
}

/**
 * Roll limits of a +15 5★ relic: 4 substats, each with 1 starting roll, then 5
 * upgrades that each add a roll to one of them. So one substat holds at most
 * 1 + 5 = 6 rolls on one relic, and one relic holds at most 4 + 5 = 9 rolls.
 */
export const MAX_ROLLS_PER_RELIC_STAT = 6;
export const MAX_TOTAL_ROLLS = 6 * 9; // 54 across the six relics

/** Main stat of the two fixed pieces. A relic never has a substat equal to its main stat. */
const FIXED_MAIN: StatKey[] = ["hp", "atk"]; // head, hands

/**
 * Most rolls a substat can have across all six relics: 6 per relic it can
 * appear on. It can't appear on a relic whose main stat is the same stat
 * (CRIT Rate body → CRIT Rate fits on only 5 relics → 30).
 */
export function maxRollsFor(key: SubstatKey, mainStats: Record<MainSlot, StatKey>): number {
  const blocked = [...FIXED_MAIN, ...Object.values(mainStats)].filter((m) => m === key).length;
  return MAX_ROLLS_PER_RELIC_STAT * (6 - blocked);
}

export function totalRolls(rolls: Partial<Record<SubstatKey, number>>): number {
  return Object.values(rolls).reduce<number>((sum, n) => sum + (n ?? 0), 0);
}

/** Substat totals (fractions for % stats) from roll counts. */
export function substatTotals(rolls: Partial<Record<SubstatKey, number>>, quality: RollQuality = ROLL_QUALITY): Partial<Record<SubstatKey, number>> {
  const out: Partial<Record<SubstatKey, number>> = {};
  for (const key of SUBSTAT_KEYS) {
    const n = rolls[key] ?? 0;
    if (n) out[key] = substatValue(key, n, quality);
  }
  return out;
}

/**
 * Old saves stored substat TOTALS (e.g. crit_rate 0.15). Turn them into the
 * nearest whole number of Mid rolls (0.15 / 0.02916 = 5.1 → 5 rolls).
 */
export function rollsFromTotals(totals: Partial<Record<string, number>>): Partial<Record<SubstatKey, number>> {
  const out: Partial<Record<SubstatKey, number>> = {};
  for (const key of SUBSTAT_KEYS) {
    const v = totals[key];
    if (v && v > 0) out[key] = Math.round(v / SUBSTAT_ROLL[key].mid);
  }
  return out;
}

/** Saved by an older version: `substats` totals instead of `substatRolls`. */
export interface OldSubstats {
  substatRolls?: Partial<Record<SubstatKey, number>>;
  substats?: Partial<Record<string, number>>;
}

/** Bring a saved slot (or preset build) up to date: old substat totals → roll counts. */
export function upgradeSlot<T extends OldSubstats>(slot: T): Omit<T, "substats" | "substatRolls"> & { substatRolls: Partial<Record<SubstatKey, number>> } {
  const { substats, substatRolls, ...rest } = slot;
  return { ...rest, substatRolls: substatRolls ?? rollsFromTotals(substats ?? {}) };
}

export interface SlotConfig {
  characterId: string | null;
  eidolon: number; // 0–6
  /** Technique used before the fight. Optional so teams saved before this field still load; missing = true. */
  technique?: boolean;
  /** EX Eidolon (Affinitive Eidolon) switched on. Works at any Eidolon level. Missing = off. */
  exEidolon?: boolean;
  /** Use the character's beta rework (BETA_KITS in src/kits) instead of the live kit. Missing = off. */
  beta?: boolean;
  lightConeId: string | null;
  superimposition: number; // 1–5
  relicSet: string | null; // 4-piece set
  planarSet: string | null;
  mainStats: Record<MainSlot, StatKey>;
  /** How many rolls each substat has across all six relics (see SUBSTAT_ROLL for the size of a roll). */
  substatRolls: Partial<Record<SubstatKey, number>>;
  /** Id of the build preset this slot was loaded from (see presets.ts). Missing = none. */
  presetId?: string;
  /** Slot number (0 to 3) of the teammate this support buffs (see teamPlan.ts). Missing = automatic. Not part of presets. */
  buffTarget?: number;
  /** A second teammate, for supports that allow two (Himeko • Nova from E2 on). Stored and handled like buffTarget. */
  secondTarget?: number;
}

export function emptySlot(): SlotConfig {
  return {
    characterId: null,
    eidolon: 0,
    technique: true,
    lightConeId: null,
    superimposition: 1,
    relicSet: null,
    planarSet: null,
    mainStats: { body: "crit_rate", feet: "spd", sphere: "dmg_bonus", rope: "atk_pct" },
    // 5 CR + 5 CD + 3 ATK% + 3 SPD rolls ≈ 14.6% / 29.2% / 11.7% / 6.9 at Mid rolls.
    substatRolls: { crit_rate: 5, crit_dmg: 5, atk_pct: 3, spd: 3 },
  };
}

/**
 * Change one main stat. A relic can't have its main stat as a substat, so a
 * substat that now fits on fewer relics is cut down to its new maximum.
 */
export function withMainStat(slot: SlotConfig, piece: MainSlot, stat: StatKey): SlotConfig {
  const mainStats = { ...slot.mainStats, [piece]: stat };
  const substatRolls = { ...slot.substatRolls };
  for (const k of SUBSTAT_KEYS) {
    const n = substatRolls[k];
    if (n !== undefined) substatRolls[k] = Math.min(n, maxRollsFor(k, mainStats));
  }
  return { ...slot, mainStats, substatRolls };
}

export type StatBlock = Record<StatKey, number>;

function zeroStats(): StatBlock {
  return Object.fromEntries(Object.keys(STAT_LABEL).map((k) => [k, 0])) as StatBlock;
}

/** Sum relic main stats + substats into one bonus block (head/hands always HP/ATK). */
export function relicBonuses(slot: SlotConfig): StatBlock {
  const b = zeroStats();
  b.hp += MAIN_STAT_VALUES.hp;
  b.atk += MAIN_STAT_VALUES.atk;
  for (const key of Object.values(slot.mainStats)) b[key] += MAIN_STAT_VALUES[key];
  for (const [k, v] of Object.entries(substatTotals(slot.substatRolls))) b[k as StatKey] += v ?? 0;
  return b;
}

export interface FinalStats {
  hp: number;
  atk: number;
  def: number;
  spd: number;
  critRate: number;
  critDmg: number;
  /** DMG bonus for the character's own element (sphere, stat Traces, sets like Hunter of Glacial Forest). */
  dmgBonus: number;
  breakEffect: number;
  effectHit: number;
  effectRes: number;
  energyRegen: number;
  outgoingHeal: number;
  /** Elation (4.0): only from traces, light cones and sets, no relic stat gives it. */
  elation: number;
}

/**
 * Out-of-combat stats, like the character screen in game.
 * Characters start with 5% CRIT Rate and 50% CRIT DMG. Set effects and light cone
 * passives are NOT applied here; the engine owns those.
 */
export function finalStats(
  char: CatalogCharacter,
  cone: CatalogLightCone | undefined,
  bonus: StatBlock,
): FinalStats {
  const baseHp = char.base.hp + (cone?.base.hp ?? 0);
  const baseAtk = char.base.atk + (cone?.base.atk ?? 0);
  const baseDef = char.base.def + (cone?.base.def ?? 0);
  return {
    hp: baseHp * (1 + bonus.hp_pct) + bonus.hp,
    atk: baseAtk * (1 + bonus.atk_pct) + bonus.atk,
    def: baseDef * (1 + bonus.def_pct) + bonus.def,
    spd: char.base.spd + bonus.spd, // SPD% only comes from buffs, so flat only here
    critRate: 0.05 + bonus.crit_rate,
    critDmg: 0.5 + bonus.crit_dmg,
    dmgBonus: bonus.dmg_bonus,
    breakEffect: bonus.break_effect,
    effectHit: bonus.effect_hit,
    effectRes: bonus.effect_res,
    energyRegen: 1 + bonus.energy_regen,
    outgoingHeal: bonus.outgoing_heal,
    elation: 0,
  };
}

export function formatStat(key: StatKey, value: number): string {
  return PERCENT_STATS.has(key) ? `${(value * 100).toFixed(1)}%` : value.toFixed(key === "spd" ? 1 : 0);
}
