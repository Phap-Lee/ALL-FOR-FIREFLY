/**
 * Glue between kit data and the engine. The engine calls these so that every
 * kit, light cone and relic script gets the same helpers (ctx.param, ctx.hit, ...).
 */
import { DEFAULT_LEVELS, valueAt } from '../core/scaling';
import type {
  AbilityContext,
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
