/**
 * Pure stat aggregation. No engine state lives here: the engine collects
 * every modifier that currently applies to a unit (static gear + buffs +
 * auras) and calls `sumStat` to read one stat.
 *
 * How a stat is built in HSR:
 *   ATK = (charBase + lcBase) * (1 + sum(atkPct)) + sum(atkFlat)
 *   CRIT Rate = 5% base + sum(critRate)   (characters)
 *   CRIT DMG  = 50% base + sum(critDmg)
 *   DMG Boost = sum(dmgBoost) + sum(<element>DmgBoost)  (all additive, one bucket)
 */
import type {
  BaseStats,
  CharacterBuild,
  CharacterKit,
  Element,
  HitFilter,
  LightConeDef,
  RelicSetDef,
  StatBlock,
  StatKey,
  StatModifier,
  StatQuery,
} from './types';

/** Stats every character has before gear. */
export const CHARACTER_BASE_EXTRAS: StatBlock = {
  critRate: 0.05,
  critDmg: 0.5,
  energyRegen: 0, // ERR is shown as 100%; we store the bonus part only.
};

/** A labelled group of modifiers, so the UI can explain where a number came from. */
export interface ModifierSource {
  label: string;
  modifiers: StatModifier[];
}

export function statBlockToModifiers(block: StatBlock): StatModifier[] {
  return (Object.entries(block) as [StatKey, number][]).map(([stat, value]) => ({ stat, value }));
}

export function matchesFilter(f: HitFilter | undefined, q: StatQuery): boolean {
  if (!f) return true;
  // Conditional modifiers only count while a hit is being calculated.
  if (!q.hit) return false;
  if (f.tags && !f.tags.some((t) => q.hit!.tags.includes(t))) return false;
  if (f.elements && !f.elements.includes(q.hit.element)) return false;
  if (f.targetBroken !== undefined && q.hit.target.broken !== f.targetBroken) return false;
  if (f.custom && !f.custom(q)) return false;
  return true;
}

/** Add up all modifiers for `stat` that apply to this query (HitFilter honored). DMG reductions and "X% of the original DMG" multiply instead. */
export function sumStat(mods: readonly StatModifier[], stat: StatKey, q: StatQuery): number {
  let total = 0;
  for (const m of mods) {
    if (m.stat !== stat) continue;
    if (!matchesFilter(m.when, q)) continue;
    const value = typeof m.value === 'function' ? m.value(q) : m.value;
    // DMG reductions multiply (wiki, "DMG Mitigation"): 90% and 50% leave 0.1 x 0.5 = 5% of the DMG.
    if (stat === 'dmgReduction') total = 1 - (1 - total) * (1 - Math.min(1, value));
    // "Deals X% of the original DMG" multiplies per source (lee 2026-12-25): 140% and 150% = 210%.
    else if (stat === 'finalDmgBoost') total += value + total * value;
    else total += value;
  }
  return total;
}

/** A buff with N stacks contributes N times its per-stack modifiers. */
export function scaleModifiers(mods: readonly StatModifier[], stacks: number): StatModifier[] {
  if (stacks === 1) return [...mods];
  return mods.map((m) => ({
    ...m,
    value: typeof m.value === 'function' ? (q: StatQuery) => (m.value as (q: StatQuery) => number)(q) * stacks : m.value * stacks,
  }));
}

/** ATK/HP/DEF/SPD from base and summed % and flat. */
export function finalPrimary(base: number, pct: number, flatAdd: number): number {
  return base * (1 + pct) + flatAdd;
}

/** Element-specific keys that also count for a hit of that element. */
export function dmgBoostKeys(e: Element): StatKey[] {
  return ['dmgBoost', `${e}DmgBoost`];
}
export function resPenKeys(e: Element): StatKey[] {
  return ['resPen', `${e}ResPen`];
}

/**
 * Everything that is fixed for the whole battle: character + light cone base
 * stats and the always-on modifiers (minor traces, relic stats, LC passive
 * stats, set bonuses). Scripted parts (LC/set `setup`) are wired by the engine.
 */
export function buildStaticSheet(
  kit: CharacterKit,
  build: CharacterBuild,
  lightCone: LightConeDef | undefined,
  sets: RelicSetDef[],
): { base: BaseStats; sources: ModifierSource[] } {
  const base: BaseStats = { ...kit.baseStats };
  const sources: ModifierSource[] = [
    { label: 'Character base', modifiers: statBlockToModifiers(CHARACTER_BASE_EXTRAS) },
    { label: 'Minor traces', modifiers: statBlockToModifiers(kit.traces.minor) },
    { label: 'Relic stats', modifiers: statBlockToModifiers(build.relicStats) },
  ];

  if (lightCone && build.lightCone) {
    base.hp += lightCone.baseStats.hp;
    base.atk += lightCone.baseStats.atk;
    base.def += lightCone.baseStats.def;
    const s = build.lightCone.superimposition;
    const lc = (key: string): number => {
      const values = lightCone.passive.params[key];
      if (!values) throw new Error(`Light cone ${lightCone.id} has no param "${key}"`);
      return values[s - 1]!;
    };
    // The passive only works when the Path matches.
    if (lightCone.path === kit.path && lightCone.passive.stats) {
      sources.push({ label: `${lightCone.name} (S${s})`, modifiers: lightCone.passive.stats(lc) });
    }
  }

  for (const equipped of build.relicSets) {
    const set = sets.find((x) => x.id === equipped.id);
    if (!set) continue;
    sources.push({ label: `${set.name} 2pc`, modifiers: set.bonuses[2].modifiers ?? [] });
    if (equipped.pieces === 4 && set.bonuses[4]) {
      sources.push({ label: `${set.name} 4pc`, modifiers: set.bonuses[4].modifiers ?? [] });
    }
  }

  return { base, sources };
}

/** Flat list of every always-on modifier (what the engine feeds to sumStat with buffs/auras). */
export function staticModifiers(
  kit: CharacterKit,
  build: CharacterBuild,
  lightCone: LightConeDef | undefined,
  sets: RelicSetDef[],
): { base: BaseStats; modifiers: StatModifier[] } {
  const { base, sources } = buildStaticSheet(kit, build, lightCone, sets);
  return { base, modifiers: sources.flatMap((s) => s.modifiers) };
}
