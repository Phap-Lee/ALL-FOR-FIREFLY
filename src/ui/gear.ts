/**
 * gear.ts — what the user picks for each team slot, and how it turns into stats.
 *
 * HSR stat formula (the same for every character):
 *   final ATK = (character base ATK + light cone base ATK) × (1 + ATK%) + flat ATK
 *   final SPD = character base SPD × (1 + SPD%) + flat SPD
 * HP and DEF work like ATK. Crit, Break Effect, ER, etc. are plain sums.
 *
 * Relic main stats below are the +15, 5★ values. They are from memory and
 * marked GUESS until checked against the kit thread's data.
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

/** +15 5★ main stat values. GUESS: from memory, verify against game data. */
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
  outgoing_heal: 0.3456,
  spd: 25.032,
  dmg_bonus: 0.3888,
  break_effect: 0.648,
  energy_regen: 0.1944,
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

/** Substats the user types as totals across all six relics. */
export const SUBSTAT_KEYS: StatKey[] = [
  "crit_rate", "crit_dmg", "atk_pct", "atk", "spd", "hp_pct", "hp",
  "def_pct", "def", "break_effect", "effect_hit", "effect_res",
];

export interface SlotConfig {
  characterId: string | null;
  eidolon: number; // 0–6
  /** Technique used before the fight. Optional so teams saved before this field still load; missing = true. */
  technique?: boolean;
  /** EX Eidolon (Affinitive Eidolon) switched on. Works at any Eidolon level. Missing = off. */
  exEidolon?: boolean;
  lightConeId: string | null;
  superimposition: number; // 1–5
  relicSet: string | null; // 4-piece set
  planarSet: string | null;
  mainStats: Record<MainSlot, StatKey>;
  /** Substat totals across all relics. Percent stats as fractions. */
  substats: Partial<Record<StatKey, number>>;
  /** Id of the build preset this slot was loaded from (see presets.ts). Missing = none. */
  presetId?: string;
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
    substats: { crit_rate: 0.15, crit_dmg: 0.3, atk_pct: 0.1, spd: 6 },
  };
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
  for (const [k, v] of Object.entries(slot.substats)) b[k as StatKey] += v ?? 0;
  return b;
}

export interface FinalStats {
  hp: number;
  atk: number;
  def: number;
  spd: number;
  critRate: number;
  critDmg: number;
  dmgBonus: number;
  breakEffect: number;
  effectHit: number;
  effectRes: number;
  energyRegen: number;
  outgoingHeal: number;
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
  };
}

export function formatStat(key: StatKey, value: number): string {
  return PERCENT_STATS.has(key) ? `${(value * 100).toFixed(1)}%` : value.toFixed(key === "spd" ? 1 : 0);
}
