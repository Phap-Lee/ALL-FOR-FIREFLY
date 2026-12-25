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
  // An EX Eidolon may also raise ability levels (none does yet).
  const ex = build.exEidolon ? kit.exEidolon?.levelBoosts : undefined;
  for (const [slot, add] of Object.entries(ex ?? {}) as [AbilitySlot, number][]) levels[slot] += add;
  // An Enhanced Basic ATK / Enhanced Skill is the same trace in game, so it has the level of the
  // normal one (E5 "Basic ATK +1" also raises Luka's Sky-Shatter Fist, Qingque's Cherry on Top,
  // Blade's Forest of Swords; E3 "Skill +2" raises Hook's Enhanced Skill), unless a build sets it.
  if (build.abilityLevels?.enhancedBasic === undefined) levels.enhancedBasic = levels.basic;
  if (build.abilityLevels?.enhancedSkill === undefined) levels.enhancedSkill = levels.skill;
  // An Assist Skill (4.4) belongs to the Talent (nanoka lists both under the same trace).
  if (build.abilityLevels?.assistSkill === undefined) levels.assistSkill = levels.talent;
  // A Basic ATK used by another effect (4.8) is a Basic ATK like the others.
  if (build.abilityLevels?.linkBasic === undefined) levels.linkBasic = levels.basic;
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
    exEidolon: !!(build.exEidolon && kit.exEidolon),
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

// ───────────────────────── Multi-hit attacks ─────────────────────────

/** One target of a multi-hit attack. `multiplier` and `toughness` are the totals; every hit gets its share of both. */
export interface SplitTarget {
  target: UnitState;
  multiplier: number;
  toughness?: number;
  /**
   * Share of each hit, in order: [0.3, 0.7]. Hits with the same position land together. 0 = this target is not hit
   * at that step (Kafka's Skill hits adjacent enemies only on its 3rd hit: [0, 0, 1]).
   */
  split: readonly number[];
  opts?: Partial<DamageRequest>;
}

/**
 * Deal a multi-hit attack with its hit splits (from the wiki, checked with lee's table 2026-12-22). DMG, Toughness
 * and flat DMG are divided the same way. A target that dies takes no more hits. "After the attack" effects belong
 * after this call, not inside it: only per-hit effects (Swordplay, Entanglement...) should see each hit.
 */
export function splitHits(targets: readonly SplitTarget[], hit: (t: UnitState, multiplier: number, opts: Partial<DamageRequest>) => DamageResult): DamageResult[] {
  const results: DamageResult[] = [];
  const steps = Math.max(0, ...targets.map((x) => x.split.length));
  for (let i = 0; i < steps; i++) {
    for (const { target, multiplier, toughness = 0, split, opts } of targets) {
      const part = split[i] ?? 0;
      if (part <= 0 || !target.alive) continue;
      results.push(hit(target, multiplier * part, { ...opts, toughness: toughness * part, ...(opts?.flat ? { flat: opts.flat * part } : {}) }));
    }
  }
  return results;
}

/** splitHits for one enemy inside an ability script: `multiHit(a, a.target, dmg, [0.3, 0.7], { toughness: 10 })`. */
export function multiHit(a: AbilityContext, target: UnitState, multiplier: number, split: readonly number[], opts: Partial<DamageRequest> = {}): DamageResult[] {
  return splitHits([{ target, multiplier, toughness: opts.toughness, split, opts }], a.hit);
}

// ───────────────────────── Techniques that start the fight ─────────────────────────

/**
 * Toughness an attack Technique's hits reduce: `amount` for the one character who starts the fight, 0 for
 * everyone else (lee 2026-12-22). Pass it as `toughness` when the Technique's damage hits every enemy.
 */
export function openingToughness(ctx: KitContext, amount = 20): number {
  return ctx.api.startsFight(ctx.self) ? amount : 0;
}

/**
 * The same 20 Toughness on every enemy, without damage. For attack Techniques that deal no damage or do not
 * hit everyone (Clara, March 7th, Serval...). Call it first in the Technique's battleStart handler.
 */
export function openingHit(ctx: KitContext, amount = 20): void {
  if (!ctx.api.startsFight(ctx.self)) return;
  for (const e of ctx.api.enemies(ctx.self)) ctx.api.reduceToughness(ctx.self, e, amount);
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

/**
 * Apply a debuff that has a chance to land. Every chance is ROLLED with the battle's seeded RNG
 * (rule from lee, 2026-12-17), so one seed always gives the same fight.
 *  - "Base chance" (default): real chance = base x (1 + EHR) x (1 - Effect RES) x (1 - Debuff RES).
 *  - "Fixed chance" (`fixed: true`): the chance as written.
 * 100% or more never rolls. If it lands it lands in full: an older copy is replaced (so a new DoT
 * multiplier applies), and a stacking debuff (Wind Shear) gains 1 stack. Returns the buff, or
 * undefined if it missed.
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
  const chance = fixed ? baseChance : debuffChance(ctx, target, baseChance);
  if (!rolls(ctx, chance)) return undefined;
  if ((def.maxStacks ?? 1) <= 1) ctx.api.removeBuff(target, def.id);
  return ctx.api.addBuff(target, def, { source: ctx.self, ...rest });
}

/**
 * ATK, HP, DEF or SPD without buffs converted from other stats or units (StatModifier.conversion), e.g. Robin's
 * Concerto ATK. For effects that read a stat "not counting converted bonuses" (Tingyun's Benediction, Rappa's A6).
 */
export function totalWithoutConversions(api: BattleApi, u: UnitState, stat: 'hp' | 'atk' | 'def' | 'spd'): number {
  const read = (part: 'Pct' | 'Flat', excludeConversion: boolean) => api.getStat(u, `${stat}${part}`, undefined, { excludeConversion });
  const base = (api.total(u, stat) - read('Flat', false)) / (1 + read('Pct', false));
  return base * (1 + read('Pct', true)) + read('Flat', true);
}

/** One entry of the list at random, picked with the battle's seeded RNG. Undefined for an empty list. */
export function pickRandom<T>(ctx: KitContext, list: T[]): T | undefined {
  if (list.length === 0) return undefined;
  return list[Math.min(list.length - 1, Math.floor(ctx.api.rng() * list.length))];
}

/** Roll a chance (0..1) with the battle's seeded RNG. 100% or more never uses the RNG. */
export function rolls(ctx: KitContext, chance: number): boolean {
  if (chance >= 1) return true;
  if (chance <= 0) return false;
  return ctx.api.rng() < chance;
}

/** True if the unit has at least one debuff (Pela's Bash and Data Collecting). */
export function isDebuffed(u: UnitState): boolean {
  return u.buffs.some((b) => b.def.kind === 'debuff');
}

/** Frozen by a Weakness Break or by a kit (a debuff flagged 'frozen', e.g. March 7th's Ultimate). */
export function isFrozen(u: UnitState): boolean {
  return u.buffs.some((b) => b.def.id === 'break.freeze' || (b.def.kind === 'debuff' && !!b.def.flags?.includes('frozen')));
}

/** Slowed: any debuff flagged 'slow' (Dan Heng's Skill) counts. */
export function isSlowed(u: UnitState): boolean {
  return u.buffs.some((b) => b.def.kind === 'debuff' && !!b.def.flags?.includes('slow'));
}

/** Burned: any debuff flagged 'burn' (Hook, Asta, Himeko...) counts. */
export function isBurned(u: UnitState): boolean {
  return u.buffs.some((b) => b.def.kind === 'debuff' && !!b.def.flags?.includes('burn'));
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
    ownRecord: true, // counts for `source`, also during a teammate's attack
  });
}

/** HP as a fraction of Max HP (0..1). */
export function hpPct(ctx: KitContext, u: UnitState): number {
  const max = ctx.api.maxHp(u);
  return max > 0 ? u.hp / max : 0;
}

/**
 * "At X% HP or lower, enemies are less likely to attack this unit" (Dan Heng / Sushang A2):
 * tauntPct -cut while the unit's HP % is at or under the threshold, read live on every target pick.
 */
export function lowHpAggroCut(ctx: KitContext, id: string, threshold: number, cut: number): void {
  ctx.api.addAura(ctx.self, id, (u) => u.id === ctx.self.id, [{ stat: 'tauntPct', value: () => (hpPct(ctx, ctx.self) <= threshold ? -cut : 0) }]);
}
