/**
 * realData.ts — reads the kit registries (src/kits) and turns them into what the UI needs:
 *   - a Catalog for the dropdowns,
 *   - a CharacterBuild for the engine (core/types.ts),
 *   - out-of-combat stats for the slot summary (using core/stats.ts, so the UI
 *     and the engine always agree on how stats are added up),
 *   - the data notes (live/beta/leak status and guesses) shown under the results.
 */
import { BETA_KITS, CHARACTERS, ENEMIES, LIGHT_CONES, PLANAR_SETS, RELIC_SETS } from "../kits";
import { buildStaticSheet, finalPrimary } from "../core/stats";
import type { CharacterBuild, CharacterKit, KitMeta, LightConeDef, StatBlock, StatKey as CoreStatKey, StatModifier, StatQuery } from "../core/types";
import type { Catalog } from "./contract";
import { characterImage, lightConeImage, setImage } from "./images";
import { relicBonuses, type FinalStats, type SlotConfig, type StatKey } from "./gear";

const PATH_LABEL: Record<string, string> = {
  destruction: "Destruction",
  hunt: "The Hunt",
  erudition: "Erudition",
  harmony: "Harmony",
  nihility: "Nihility",
  preservation: "Preservation",
  abundance: "Abundance",
  remembrance: "Remembrance",
  elation: "Elation",
  finality: "Finality",
};
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The kit a slot plays: the character's live kit, or its beta rework while "Beta changes" is on. */
export function kitOf(slot: SlotConfig): CharacterKit | undefined {
  if (!slot.characterId) return undefined;
  return (slot.beta ? BETA_KITS[slot.characterId] : undefined) ?? CHARACTERS[slot.characterId];
}

export function realCatalog(): Catalog {
  return {
    characters: Object.values(CHARACTERS).map((k) => ({
      id: k.id,
      name: k.name,
      path: PATH_LABEL[k.path] ?? k.path,
      element: cap(k.element),
      rarity: k.rarity,
      // Only pass the signature on if that light cone exists in the sim yet.
      signatureLightCone: k.signatureLightCone && LIGHT_CONES[k.signatureLightCone] ? k.signatureLightCone : undefined,
      defaultEidolon: k.defaultEidolon,
      base: { ...k.baseStats, taunt: k.taunt ?? 0 },
      unreleased: k.meta.status === "beta" || k.meta.status === "leak",
      image: characterImage(k.meta.sources),
      exEidolon: k.exEidolon ? { name: k.exEidolon.name, text: k.exEidolon.text } : undefined,
      betaVersion: BETA_KITS[k.id]?.meta.gameVersion,
      buffTarget: k.buffTarget,
      actsAutomatically: k.actsAutomatically === true,
      ultGivesEnergy: !k.abilities.ult.givesTeamEnergy ? undefined : k.abilities.ult.target === "singleAlly" ? "one" : "team",
    })),
    lightCones: Object.values(LIGHT_CONES).map((l) => ({
      id: l.id,
      name: l.name,
      path: PATH_LABEL[l.path] ?? l.path,
      rarity: l.rarity,
      image: lightConeImage(l.meta.sources),
      base: l.baseStats,
    })),
    relicSets: Object.values(RELIC_SETS).map((s) => ({ id: s.id, name: s.name, kind: "relic" as const, image: setImage(s.meta.sources) })),
    planarSets: Object.values(PLANAR_SETS).map((s) => ({ id: s.id, name: s.name, kind: "planar" as const, image: setImage(s.meta.sources) })),
  };
}

/** The enemy definition behind an enemy slot (its own Weaknesses, RES, HP...). */
export const enemyDef = (id: string) => ENEMIES[id];

export function enemyOptions(): { id: string; name: string; rank: string; hp: number }[] {
  return Object.values(ENEMIES).map((e) => ({ id: e.id, name: e.name, rank: e.rank, hp: e.baseStats.hp }));
}

/** UI stat key → core stat key. Elemental DMG% depends on the character's element. */
function coreKey(key: StatKey, kit: CharacterKit): CoreStatKey {
  switch (key) {
    case "hp_pct": return "hpPct";
    case "atk_pct": return "atkPct";
    case "def_pct": return "defPct";
    case "hp": return "hpFlat";
    case "atk": return "atkFlat";
    case "def": return "defFlat";
    case "spd": return "spdFlat";
    case "crit_rate": return "critRate";
    case "crit_dmg": return "critDmg";
    case "dmg_bonus": return `${kit.element}DmgBoost`;
    case "break_effect": return "breakEffect";
    case "effect_hit": return "effectHitRate";
    case "effect_res": return "effectRes";
    case "energy_regen": return "energyRegen";
    case "outgoing_heal": return "healBoost";
  }
}

/** The slot's gear as the engine's CharacterBuild. */
export function toBuild(slot: SlotConfig, kit: CharacterKit): CharacterBuild {
  const relicStats: StatBlock = {};
  for (const [k, v] of Object.entries(relicBonuses(slot)) as [StatKey, number][]) {
    if (!v) continue;
    const ck = coreKey(k, kit);
    relicStats[ck] = (relicStats[ck] ?? 0) + v;
  }
  const relicSets: CharacterBuild["relicSets"] = [];
  if (slot.relicSet) relicSets.push({ id: slot.relicSet, pieces: 4 });
  if (slot.planarSet) relicSets.push({ id: slot.planarSet, pieces: 2 });
  return {
    characterId: kit.id,
    eidolon: Math.max(0, Math.min(6, slot.eidolon)) as CharacterBuild["eidolon"],
    technique: slot.technique ?? true,
    exEidolon: !!(slot.exEidolon && kit.exEidolon),
    lightCone: slot.lightConeId
      ? { id: slot.lightConeId, superimposition: Math.max(1, Math.min(5, slot.superimposition)) as 1 | 2 | 3 | 4 | 5 }
      : undefined,
    relicSets,
    relicStats,
  };
}

const maxEnergyOf = (kit: CharacterKit) => (kit.ultResource.key === "energy" ? kit.ultResource.max : 0);

/**
 * Bonuses to all DMG that are known before the fight: the always-on ones, and the ones that only
 * read the wearer's own stats or Max Energy (Glamoth's SPD, Destiny's Threads Forewoven's DEF).
 * A computed bonus gets a stand-in battle with no enemies, no teammates and no Shields, so
 * whatever needs those is worth 0 here. Bonuses with a `when` (Skill DMG, burning enemies) are left out.
 */
function allDmg(kit: CharacterKit, modifiers: StatModifier[], totals: { hp: number; atk: number; def: number; spd: number }): number {
  const query = {
    api: { total: (_: unknown, stat: keyof typeof totals) => totals[stat], maxEnergy: () => maxEnergyOf(kit), allies: () => [] },
    holder: { buffs: [] },
  } as unknown as StatQuery;
  return modifiers
    .filter((m) => m.stat === "dmgBoost" && !m.when)
    .reduce((t, m) => t + (typeof m.value === "function" ? m.value(query) : m.value), 0);
}

/**
 * The same kind of bonus from gear that hands it out in a script (`setup`) when the fight starts, so it is
 * not in the stat sheet. Only what the wearer always gets themselves. Add new gear like that here.
 */
const SETUP_ALL_DMG: Record<string, (kit: CharacterKit, lc: (param: string) => number) => number> = {
  // Allies of the wearer's own Type, so always the wearer too.
  "planetary-rendezvous": (_, lc) => lc("dmg"),
  // Only on Trailblazer (Remembrance).
  "fly-into-a-pink-tomorrow": (kit, lc) => (kit.id === "trailblazer-remembrance" ? lc("dmg") : 0),
  // 0.2% for every point of Max Energy above 200, up to 32%.
  "cosmic-life-sciences-institute": (kit) => Math.max(0, Math.min(0.32, 0.002 * (maxEnergyOf(kit) - 200))),
};

function setupAllDmg(kit: CharacterKit, build: CharacterBuild, cone: LightConeDef | undefined): number {
  const s = build.lightCone?.superimposition ?? 1;
  const lc = (param: string) => cone?.passive.params[param]?.[s - 1] ?? 0;
  // A light cone's passive only works on its own Path.
  const ids = [...(cone && cone.path === kit.path ? [cone.id] : []), ...build.relicSets.map((r) => r.id)];
  return ids.reduce((t, id) => t + (SETUP_ALL_DMG[id]?.(kit, lc) ?? 0), 0);
}

/**
 * Out-of-combat stats: base + minor traces + relics + light cone passive + set bonuses,
 * counting only always-on, unconditional modifiers (like the in-game character screen).
 */
export function realStats(slot: SlotConfig): FinalStats | null {
  const kit = kitOf(slot);
  if (!kit) return null;
  const build = toBuild(slot, kit);
  const cone = build.lightCone ? LIGHT_CONES[build.lightCone.id] : undefined;
  const sets = [...Object.values(RELIC_SETS), ...Object.values(PLANAR_SETS)];
  const { base, sources } = buildStaticSheet(kit, build, cone, sets);
  const sum = (stat: CoreStatKey) =>
    sources
      .flatMap((s) => s.modifiers)
      .filter((m) => m.stat === stat && !m.when && typeof m.value === "number")
      .reduce((t, m) => t + (m.value as number), 0);
  const totals = {
    hp: finalPrimary(base.hp, sum("hpPct"), sum("hpFlat")),
    atk: finalPrimary(base.atk, sum("atkPct"), sum("atkFlat")),
    def: finalPrimary(base.def, sum("defPct"), sum("defFlat")),
    spd: finalPrimary(base.spd, sum("spdPct"), sum("spdFlat")),
  };
  return {
    ...totals,
    critRate: sum("critRate"),
    critDmg: sum("critDmg"),
    // The character's own element plus bonuses to all DMG, which count for every element (lee 2026-12-25).
    dmgBonus: sum(`${kit.element}DmgBoost`) + allDmg(kit, sources.flatMap((s) => s.modifiers), totals) + setupAllDmg(kit, build, cone),
    breakEffect: sum("breakEffect"),
    effectHit: sum("effectHitRate"),
    effectRes: sum("effectRes"),
    energyRegen: 1 + sum("energyRegen"),
    outgoingHeal: sum("healBoost"),
    elation: sum("elation"),
  };
}

/**
 * Every stat a stat Trace (minor Trace) can give, in the order the panel lists them, with its label.
 * A stat missing here would not show; realData.test.ts checks that every kit is covered.
 */
const TRACE_LABEL: [CoreStatKey, string][] = [
  ["hpPct", "HP"],
  ["atkPct", "ATK"],
  ["defPct", "DEF"],
  ["spdFlat", "SPD"],
  ["critRate", "CR"],
  ["critDmg", "CD"],
  ["breakEffect", "Break Effect"],
  ["effectHitRate", "Effect Hit Rate"],
  ["effectRes", "Effect RES"],
  ["elation", "Elation"],
  ...["physical", "fire", "ice", "lightning", "wind", "quantum", "imaginary"].map(
    (e): [CoreStatKey, string] => [`${e}DmgBoost` as CoreStatKey, `${cap(e)} DMG`],
  ),
];

export interface TraceBonus {
  label: string;
  /** A fraction (0.28 = 28%), or plain SPD when `flat`. */
  value: number;
  flat: boolean;
}

/** What the character's stat Traces add up to. realStats() already counts these. */
export function traceBonuses(slot: SlotConfig): TraceBonus[] {
  const minor = kitOf(slot)?.traces.minor ?? {};
  return TRACE_LABEL.flatMap(([stat, label]) => {
    const value = minor[stat];
    return value ? [{ label, value, flat: stat === "spdFlat" }] : [];
  });
}

export interface DataNote {
  name: string;
  status: KitMeta["status"];
  gameVersion: string;
  guesses: string[];
  notes: string[];
}

/** Status and guesses for everything in the current fight, for the "Data notes" panel. */
export function dataNotes(slots: SlotConfig[], enemyIds: string[]): DataNote[] {
  const seen = new Set<unknown>();
  const out: DataNote[] = [];
  const add = (def: { id: string; name: string; meta: KitMeta } | undefined) => {
    if (!def || seen.has(def)) return;
    seen.add(def);
    out.push({
      name: def.name,
      status: def.meta.status,
      gameVersion: def.meta.gameVersion,
      guesses: def.meta.guesses ?? [],
      notes: def.meta.notes ?? [],
    });
  };
  for (const s of slots) {
    add(kitOf(s));
    add(s.lightConeId ? LIGHT_CONES[s.lightConeId] : undefined);
    add(s.relicSet ? RELIC_SETS[s.relicSet] : undefined);
    add(s.planarSet ? PLANAR_SETS[s.planarSet] : undefined);
  }
  for (const id of enemyIds) add(ENEMIES[id]);
  return out;
}
