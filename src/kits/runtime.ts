/**
 * Glue between kit data and the engine. The engine calls these so that every
 * kit, light cone and relic script gets the same helpers (ctx.param, ctx.hit, ...).
 */
import { DEFAULT_LEVELS, valueAt } from '../core/scaling';
import type {
  AbilityContext,
  AddBuffOptions,
  BuffDef,
  BuffInstance,
  DamageResult,
  Element,
  AbilityDef,
  AbilitySlot,
  BattleApi,
  BattleEventName,
  CharacterBuild,
  CharacterKit,
  DamageRequest,
  EventHandler,
  KitContext,
  LightConeContext,
  LightConeDef,
  RotationPolicy,
  UnitState,
} from '../core/types';

/** How the engine lets a context subscribe to events. */
export type Subscribe = <E extends BattleEventName>(event: E, handler: EventHandler<E>) => void;

/** Ability levels after defaults, the build's overrides and eidolon boosts (E3/E5). */
export function resolveLevels(kit: CharacterKit, build: CharacterBuild): Record<AbilitySlot, number> {
  const levels: Record<AbilitySlot, number> = { ...DEFAULT_LEVELS, ...kit.maxLevels, ...build.abilityLevels };
  for (let e = 1; e <= build.eidolon; e++) {
    const boosts = kit.eidolons[e as 1 | 2 | 3 | 4 | 5 | 6].levelBoosts;
    if (!boosts) continue;
    for (const [slot, add] of Object.entries(boosts) as [AbilitySlot, number][]) {
      levels[slot] += add;
    }
  }
  return levels;
}

export function createKitContext(
  api: BattleApi,
  self: UnitState,
  kit: CharacterKit,
  build: CharacterBuild,
  on: Subscribe,
): KitContext {
  const levels = resolveLevels(kit, build);
  const traces = build.traces ?? { a2: true, a4: true, a6: true };
  return {
    api,
    self,
    eidolon: build.eidolon,
    traces,
    techniqueUsed: build.technique ?? true,
    on,
    level: (slot) => levels[slot],
    param(slot, key) {
      const ability = kit.abilities[slot];
      const s = ability?.params[key];
      if (!s) throw new Error(`${kit.id}: no param "${key}" on ${slot}`);
      return valueAt(s, levels[slot]);
    },
  };
}

export function createAbilityContext(
  ctx: KitContext,
  kit: CharacterKit,
  slot: AbilitySlot,
  target: UnitState,
): AbilityContext {
  const ability = kit.abilities[slot] as AbilityDef;
  return {
    ...ctx,
    target,
    hit(t, multiplier, opts: Partial<DamageRequest> = {}) {
      return ctx.api.dealDamage({
        source: ctx.self,
        target: t,
        label: `${kit.name} ${ability.name}`,
        slot,
        tags: ability.tags,
        element: kit.element,
        scaling: 'atk',
        multiplier,
        ...opts,
      });
    },
  };
}

export function createLightConeContext(
  ctx: KitContext,
  lc: LightConeDef,
  superimposition: 1 | 2 | 3 | 4 | 5,
): LightConeContext {
  return {
    ...ctx,
    superimposition,
    lc(key) {
      const v = lc.passive.params[key];
      if (!v) throw new Error(`${lc.id}: no param "${key}"`);
      return v[superimposition - 1]!;
    },
  };
}

/**
 * Fallback AI: Skill if there is SP, else Basic; Ult as soon as it is ready.
 * No target is given, so the engine's auto-battle rule picks it (Battle.pickTarget):
 * lowest HP % for single target, the Elite-first / most-hits rule for Blast.
 */
export const defaultPolicy: RotationPolicy = {
  chooseAction(ctx) {
    return ctx.api.sp > 0 ? { slot: 'skill' } : { slot: 'basic' };
  },
  wantsUlt: () => true,
};

/** The enemy auto-battle would hit with a single-target attack (follows the fight's target priority). */
export function autoTargetEnemy(ctx: KitContext): UnitState | undefined {
  return ctx.api.autoTarget(ctx.self);
}

/** The enemy with the lowest HP %, ignoring the fight's target priority. */
export function lowestHpEnemy(ctx: KitContext): UnitState | undefined {
  const enemies = ctx.api.enemies(ctx.self);
  return enemies.reduce<UnitState | undefined>(
    (best, e) => (!best || e.hp / ctx.api.maxHp(e) < best.hp / ctx.api.maxHp(best) ? e : best),
    undefined,
  );
}

/** Helper for "once per turn" talents: returns true the first time per turn of `owner`. */
export function oncePerTurn(ctx: KitContext, key: string): () => boolean {
  const flag = `oncePerTurn:${key}`;
  ctx.on('turnStart', ({ unit }) => {
    if (unit.id === ctx.self.id) ctx.self.data[flag] = false;
  });
  return () => {
    if (ctx.self.data[flag]) return false;
    ctx.self.data[flag] = true;
    return true;
  };
}

// ───────────────────────── Debuffs, Additional DMG, small checks ─────────────────────────

/**
 * Real chance for a debuff to land, from its base chance:
 *   base x (1 + attacker Effect Hit Rate) x (1 - target Effect RES) x (1 - target Debuff RES).
 */
export function debuffChance(ctx: KitContext, target: UnitState, baseChance: number): number {
  const ehr = ctx.api.getStat(ctx.self, 'effectHitRate');
  const res = ctx.api.getStat(target, 'effectRes');
  const debuffRes = ctx.api.getStat(target, 'debuffRes');
  return baseChance * (1 + ehr) * (1 - res) * (1 - debuffRes);
}

export interface ApplyDebuffOptions extends Partial<AddBuffOptions> {
  /** "Fixed chance": Effect Hit Rate and Effect RES do not change it. */
  fixed?: boolean;
}

/** How likely a debuff instance is to really be on its holder: 1 unless it is an averaged fixed-chance one. */
export function potencyOf(b: BuffInstance): number {
  return b.data.potency ?? 1;
}

/**
 * Apply a debuff that has a chance to land.
 *
 * "Base chance" (the default) uses the attacker's Effect Hit Rate and the target's Effect RES, and
 * is ROLLED with the battle's seeded RNG (rule from lee, 2026-12-17): real chance =
 * base x (1 + EHR) x (1 - Effect RES) x (1 - Debuff RES). 100% or more never rolls. If it lands it
 * lands in full, replacing an older copy (so a new DoT multiplier applies); a stacking debuff
 * (Wind Shear) gains 1 stack.
 *
 * "Fixed chance" (`fixed: true`) ignores EHR and RES and is AVERAGED instead, like every other
 * plain chance effect (lee, 2026-12-17): the debuff lands scaled by the chance, data.potency
 * records it, and re-applying combines chances as 1 - (1 - old)(1 - p). A stacking debuff gains
 * p stacks. Returns the buff, or undefined if nothing landed.
 */
export function applyDebuff(
  ctx: KitContext,
  target: UnitState,
  def: BuffDef,
  baseChance: number,
  opts: ApplyDebuffOptions = {},
): BuffInstance | undefined {
  if (!target.alive) return undefined;
  const { fixed, ...rest } = opts;
  const addOpts: AddBuffOptions = { source: ctx.self, ...rest };
  const stacking = (def.maxStacks ?? 1) > 1;

  if (!fixed) {
    const chance = debuffChance(ctx, target, baseChance);
    if (chance <= 0 || (chance < 1 && ctx.api.rng() >= chance)) return undefined;
    if (stacking) return ctx.api.addBuff(target, def, addOpts);
    ctx.api.removeBuff(target, def.id);
    return ctx.api.addBuff(target, def, addOpts);
  }

  const p = Math.min(1, Math.max(0, baseChance));
  if (p <= 0) return undefined;
  if (stacking) return ctx.api.addBuff(target, def, { ...addOpts, stacks: (opts.stacks ?? 1) * p });
  const existing = ctx.api.getBuff(target, def.id);
  const oldP = existing ? potencyOf(existing) : 0;
  const newP = 1 - (1 - oldP) * (1 - p);
  // Expected DoT: the new one with chance p, otherwise whatever (already averaged) DoT was there.
  const oldDot = existing?.def.dot?.multiplier ?? 0;
  const scaledDef: BuffDef = def.dot ? { ...def, dot: { ...def.dot, multiplier: p * def.dot.multiplier + (1 - p) * oldDot } } : def;
  const mods = (opts.modifiers ?? def.modifiers)?.map((m) => ({
    ...m,
    value: typeof m.value === 'function' ? (q: Parameters<typeof m.value>[0]) => (m.value as (x: typeof q) => number)(q) * newP : m.value * newP,
  }));
  if (existing) ctx.api.removeBuff(target, def.id);
  return ctx.api.addBuff(target, scaledDef, {
    ...addOpts,
    ...(mods ? { modifiers: mods } : {}),
    data: { ...(opts.data ?? {}), potency: newP },
  });
}

/** Chance that at least one of the unit's debuffs (matching `pick`) is really on it, 0..1. */
export function debuffPotency(u: UnitState, pick: (b: BuffInstance) => boolean = () => true): number {
  let none = 1;
  for (const b of u.buffs) if (b.def.kind === 'debuff' && pick(b)) none *= 1 - potencyOf(b);
  return 1 - none;
}

/** Chance the unit has at least one debuff (Pela's Bash and Data Collecting), 0..1. */
export function debuffedChance(u: UnitState): number {
  return debuffPotency(u);
}

/** Chance the unit is Frozen, by a Weakness Break or by a kit (debuff flagged 'frozen'), 0..1. */
export function frozenChance(u: UnitState): number {
  return debuffPotency(u, (b) => b.def.id === 'break.freeze' || !!b.def.flags?.includes('frozen'));
}

/** Chance the unit is Slowed (any debuff flagged 'slow', e.g. Dan Heng's Skill), 0..1. */
export function slowedChance(u: UnitState): number {
  return debuffPotency(u, (b) => !!b.def.flags?.includes('slow'));
}

/** Chance the unit is Burned (any debuff flagged 'burn'), 0..1. */
export function burnedChance(u: UnitState): number {
  return debuffPotency(u, (b) => !!b.def.flags?.includes('burn'));
}

/** A random living enemy ("deals DMG to a random enemy"), picked with the battle's seeded RNG. */
export function randomEnemy(ctx: KitContext): UnitState | undefined {
  const foes = ctx.api.enemies(ctx.self);
  if (foes.length === 0) return undefined;
  return foes[Math.min(foes.length - 1, Math.floor(ctx.api.rng() * foes.length))];
}

/**
 * Additional DMG: extra damage that is not an attack (Serval's Talent, Tingyun's Benediction,
 * Sushang's Sword Stance...). It can CRIT and reduces no Toughness. `source` defaults to ctx.self;
 * Benediction passes the ally holding it, because that ally's stats are used.
 */
export function additionalDamage(
  ctx: KitContext,
  target: UnitState,
  multiplier: number,
  label: string,
  opts: { element?: Element; source?: UnitState; scaling?: 'atk' | 'hp' | 'def' } = {},
): DamageResult {
  const source = opts.source ?? ctx.self;
  return ctx.api.dealDamage({
    source,
    target,
    label,
    tags: ['additional'],
    element: opts.element ?? source.element ?? 'physical',
    scaling: opts.scaling ?? 'atk',
    multiplier,
  });
}

/** HP as a fraction of Max HP (0..1). */
export function hpPct(ctx: KitContext, u: UnitState): number {
  const max = ctx.api.maxHp(u);
  return max > 0 ? u.hp / max : 0;
}
