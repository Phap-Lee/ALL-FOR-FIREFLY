/**
 * Small helpers that light cone, relic and character scripts share. They only read UnitState
 * and call BattleApi, so they work in the real engine and in MockBattle alike.
 *
 * Status names follow the game: a target is "Burned" by the Fire Break effect OR by any kit
 * debuff flagged 'burn' (Trend of the Universal Market, Himeko later, ...). Flag your own DoTs
 * and crowd control with these names so every "vs Burned / Shocked / Slowed enemies" effect
 * picks them up.
 */
import type { AttackInfo, BattleApi, BuffDef, BuffInstance, DamageResult, KitContext, UnitState } from '../core/types';

export type StatusName =
  | 'burn'
  | 'bleed'
  | 'shock'
  | 'windShear'
  | 'freeze'
  | 'entanglement'
  | 'imprisonment'
  | 'slow'
  /** Enemies with a Taunt debuff only attack the ally who applied it. */
  | 'taunt';

/** Buff ids the engine gives the Weakness Break debuffs (see docs/kit-format.md section 8). */
const BREAK_IDS: Partial<Record<StatusName, string>> = {
  bleed: 'break.bleed',
  burn: 'break.burn',
  shock: 'break.shock',
  windShear: 'break.windShear',
  freeze: 'break.freeze',
  entanglement: 'break.entanglement',
  imprisonment: 'break.imprisonment',
};

const isDebuff = (b: BuffInstance) => b.def.kind === 'debuff';

/** Number of debuffs on a unit. Each debuff counts once, whatever its stacks. */
export function countDebuffs(u: UnitState): number {
  return u.buffs.filter(isDebuff).length;
}

export function hasDebuff(u: UnitState): boolean {
  return u.buffs.some(isDebuff);
}

/**
 * Is the unit under this status? Break debuffs count, and so does any debuff flagged with the
 * status name. "Slow" also matches any debuff that lowers SPD (Imprisonment does).
 */
export function hasStatus(u: UnitState, status: StatusName): boolean {
  const breakId = BREAK_IDS[status];
  return u.buffs.some((b) => {
    if (!isDebuff(b)) return false;
    if (breakId && b.def.id === breakId) return true;
    if (b.def.flags?.includes(status)) return true;
    if (status === 'slow') {
      const mods = b.modifiers ?? b.def.modifiers ?? [];
      return mods.some((m) => (m.stat === 'spdPct' || m.stat === 'spdFlat') && typeof m.value === 'number' && m.value < 0);
    }
    return false;
  });
}

export function hpPct(api: BattleApi, u: UnitState): number {
  const max = api.maxHp(u);
  return max > 0 ? u.hp / max : 0;
}

/**
 * Try to inflict a debuff with a base chance (the usual HSR roll):
 *   real chance = base x (1 + attacker Effect Hit Rate) x (1 - target Effect RES) x (1 - target debuff RES)
 * Returns true if it landed. Uses the battle's seeded RNG, so a run is repeatable.
 * `fixed: true` is for "fixed chance" effects, which ignore Effect Hit Rate and Effect RES.
 */
export function tryDebuff(
  ctx: KitContext,
  target: UnitState,
  def: BuffDef,
  baseChance: number,
  opts: { fixed?: boolean; duration?: number; stacks?: number; data?: Record<string, number> } = {},
): boolean {
  const { api, self } = ctx;
  const chance = opts.fixed
    ? baseChance
    : baseChance *
      (1 + api.getStat(self, 'effectHitRate')) *
      (1 - api.getStat(target, 'effectRes')) *
      (1 - api.getStat(target, 'debuffRes'));
  if (chance < 1 && api.rng() >= chance) return false;
  api.addBuff(target, def, { source: self, duration: opts.duration, stacks: opts.stacks, data: opts.data });
  return true;
}

/**
 * Did this hit crit? In 'rolled' mode the engine knows. In 'expected' mode crits are averaged,
 * so there is no yes/no; we roll once here with the attacker's CRIT Rate for that hit, so
 * "on CRIT" / "on no CRIT" effects still trigger about as often as in the game
 * (confirmed by lee 2026-12-17).
 *
 * "Once per turn" effects use oncePerTurn() from runtime.ts: it resets on the WEARER's own
 * turn only (confirmed by lee 2026-12-17).
 */
export function didCrit(api: BattleApi, r: DamageResult): boolean {
  if (r.isCrit !== 'expected') return r.isCrit;
  const q = r.request;
  if (q.fixedCrit) return api.rng() < q.fixedCrit.rate;
  const rate = api.getStat(q.source, 'critRate', { attacker: q.source, target: q.target, tags: q.tags, element: q.element, slot: q.slot });
  return api.rng() < rate;
}

/**
 * A buff that is on only while the wearer performs certain abilities ("When the wearer uses
 * their Skill, ATK +24% for this attack"). Added at beforeAction, removed at afterAction, so
 * ATK, Effect Hit Rate or Outgoing Healing read during that action include it.
 */
export function duringOwnAction(ctx: KitContext, slots: string[], def: BuffDef): void {
  ctx.on('beforeAction', ({ unit, slot }) => {
    if (unit.id !== ctx.self.id || !slot || !slots.includes(slot)) return;
    ctx.api.addBuff(ctx.self, { dispellable: false, ...def }, { source: ctx.self });
  });
  ctx.on('afterAction', ({ unit, slot }) => {
    if (unit.id !== ctx.self.id || !slot || !slots.includes(slot)) return;
    ctx.api.removeBuff(ctx.self, def.id);
  });
}

/** Random element of a list using the battle's seeded RNG. */
export function pickRandom<T>(api: BattleApi, list: readonly T[]): T | undefined {
  if (list.length === 0) return undefined;
  return list[Math.min(list.length - 1, Math.floor(api.rng() * list.length))];
}

/** Enemies hit by an attack, without repeats (for "a random attacked enemy"). */
export function attackedEnemies(self: UnitState, hits: readonly DamageResult[]): UnitState[] {
  return [...new Set(hits.map((h) => h.request.target))].filter((t) => t.side !== self.side);
}

/**
 * The main enemy of an ally's attack, for "deals DMG to the primary target of that attack" (Archer's Follow-Up ATK, Cerydra's
 * Additional DMG): the chosen target of a single-target or Blast attack. AoE, bounce and follow-up attacks have none, so
 * it is the enemy auto-battle aims at if it was hit, else the first one hit (lee 2026-12-22, for Archer).
 */
export function primaryTarget(ctx: KitContext, info: AttackInfo): UnitState | undefined {
  const foes = attackedEnemies(info.unit, info.hits);
  if (info.targetType === 'singleEnemy' || info.targetType === 'blast') return info.targets.find((t) => t.side !== ctx.self.side) ?? foes[0];
  const aim = ctx.api.autoTarget(ctx.self);
  return aim && foes.includes(aim) ? aim : foes[0];
}

/**
 * "DEF-reduced": the unit has a debuff that lowers its DEF (a `defReduction` modifier), e.g. Pela's
 * Exposed, Silver Wolf's DEF Bug or her Ultimate. Added with the 1.1 batch (Before the Tutorial
 * Mission Starts).
 */
export function isDefReduced(u: UnitState): boolean {
  return u.buffs.some((b) => {
    if (!isDebuff(b)) return false;
    const mods = b.modifiers ?? b.def.modifiers ?? [];
    return mods.some((m) => m.stat === 'defReduction' && (typeof m.value !== 'number' || m.value > 0));
  });
}

/**
 * Does the unit have a DoT that `sourceId` put on it? Kit DoTs (BuffDef.dot or the 'dot' flag)
 * and the Break DoTs (Bleed, Burn, Shock, Wind Shear) count. Added with the 1.3 batch
 * (Solitary Healing: "an enemy suffering from DoT imposed by the wearer").
 */
export function hasDotFrom(u: UnitState, sourceId: string): boolean {
  return u.buffs.some((b) => isDebuff(b) && b.sourceId === sourceId && (!!b.def.dot || !!b.def.flags?.includes('dot')));
}

/**
 * Max HP used for "X% of <unit>'s Max HP" snapshots (Fu Xuan's Knowledge, Lynx's Survival Response):
 * the normal Max HP, minus flat Max HP that comes from buffs (other characters' abilities, such as
 * Knowledge or Survival Response itself). Max HP % buffs from others still count, so buffing her
 * Max HP % before the cast raises the snapshot. Rule from lee, 2026-12-17.
 */
export function snapshotMaxHp(api: BattleApi, u: UnitState): number {
  let buffFlat = 0;
  for (const b of u.buffs) {
    for (const m of b.modifiers ?? b.def.modifiers ?? []) {
      if (m.stat === 'hpFlat' && typeof m.value === 'number') buffFlat += m.value * b.stacks;
    }
  }
  return api.maxHp(u) - buffFlat;
}

/** Break DoT debuff ids (Bleed, Burn, Shock, Wind Shear). Freeze and Entanglement are not DoTs. */
const BREAK_DOT_IDS = ['break.bleed', 'break.burn', 'break.shock', 'break.windShear'];

/**
 * Number of different DoTs on a unit (Prisoner in Deep Confinement, 1.5): kit DoTs (BuffDef.dot or
 * the 'dot' flag) and the Break DoTs. A stacking DoT (Wind Shear) counts once.
 */
export function countDots(u: UnitState): number {
  return u.buffs.filter((b) => isDebuff(b) && (!!b.def.dot || !!b.def.flags?.includes('dot') || BREAK_DOT_IDS.includes(b.def.id))).length;
}

/**
 * Run `fn` every time `ctx.self` inflicts a debuff on an enemy ("after the wearer inflicts a debuff",
 * It's Showtime, Pioneer Diver of Dead Waters 4pc; added with the 2.0 batch). A refreshed debuff and
 * one more stack both count, and so do Weakness Break debuffs the wearer caused.
 */
export function onDebuffInflicted(ctx: KitContext, fn: (enemy: UnitState, buff: BuffInstance) => void): void {
  ctx.on('buffApplied', ({ buff }) => {
    if (buff.sourceId !== ctx.self.id || buff.def.kind !== 'debuff') return;
    const holder = ctx.api.unit(buff.holderId);
    if (holder && holder.side !== ctx.self.side) fn(holder, buff);
  });
}

// ───────────── Memosprites (3.0) ─────────────

/** `u` is `owner`'s memosprite (on the field or not). */
export function isMemospriteOf(u: UnitState, owner: UnitState): boolean {
  return u.kind === 'memosprite' && u.ownerId === owner.id;
}

/**
 * `owner`'s memosprite took part in this attack: its own action, its half of a joint attack, or its hits inside
 * the memomaster's action (Mem's in the Remembrance Trailblazer's Ultimate). Used by "after the wearer's memosprite
 * attacks" light cones and relics.
 */
export function memospriteAttacked(owner: UnitState, info: AttackInfo): boolean {
  if (isMemospriteOf(info.unit, owner)) return true;
  return info.hits.some((h) => isMemospriteOf(h.request.source, owner));
}

/**
 * Who made this attack: `unit`, or its memosprite when only the memosprite hits (the Remembrance Trailblazer's
 * Ultimate, where Mem does all the hitting). For "the attacking ally ..." effects. A joint attack needs nothing
 * special: it is two attacks, each with its own `unit` (api.memospriteHalf).
 */
export function attackerOf(unit: UnitState, hits: readonly DamageResult[]): UnitState {
  if (hits.some((h) => h.request.source.id === unit.id)) return unit;
  return hits.find((h) => isMemospriteOf(h.request.source, unit))?.request.source ?? unit;
}

/** Auto-play: a memosprite below this HP % is worth a healing Skill (lee 2026-12-22). */
export const MEMOSPRITE_HEAL_BELOW = 0.6;

/**
 * Auto-play: the ally who most needs a healing Skill (lowest HP %), or undefined when nobody does. A character needs one
 * at `characterLimit` HP or lower, a memosprite below 60% of its own Max HP.
 */
export function needsHeal(ctx: KitContext, characterLimit: number): UnitState | undefined {
  return ctx.api
    .allies(ctx.self)
    .filter((u) => (u.kind === 'memosprite' ? hpPct(ctx.api, u) < MEMOSPRITE_HEAL_BELOW : u.kind === 'character' && hpPct(ctx.api, u) <= characterLimit))
    .reduce<UnitState | undefined>((low, u) => (!low || hpPct(ctx.api, u) < hpPct(ctx.api, low) ? u : low), undefined);
}

/** Add a buff to `owner` and to their memosprite if it is on the field ("the wearer and their memosprite"). */
export function buffWithMemosprite(api: BattleApi, owner: UnitState, def: BuffDef, stacks?: number): void {
  api.addBuff(owner, def, { source: owner, stacks });
  const memo = api.memospriteOf(owner);
  if (memo) api.addBuff(memo, def, { source: owner, stacks });
}

/**
 * A unit that "all allies" effects reach (3.0): characters and memosprites, not summons or countdowns.
 * Energy and "ally characters" effects (Robin's Ultimate advance) stay character-only (lee 2026-12-20).
 */
export function isTeamUnit(u: UnitState): boolean {
  return u.kind === 'character' || u.kind === 'memosprite';
}

/**
 * The biggest Shield on a unit. Shields do not add up (lee 2026-12-22), so this is what really protects it. For "the ally with the
 * lowest Shield Effect" (Aventurine's A6, Dan Heng • Permansor Terrae's A6).
 */
export function biggestShield(u: UnitState): number {
  return Math.max(0, ...u.buffs.map((b) => (b.def.flags?.includes('shield') ? (b.data.shield ?? 0) : 0)));
}

// ───────────── Summons and memosprite Max HP (3.6) ─────────────

/**
 * "If the target has summons" (Though Worlds Apart): a memosprite or a real summon of its own on the field, not a countdown.
 * Memosprites count as summons, as for Sunday (lee 2026-12-20).
 */
export function hasSummon(api: BattleApi, u: UnitState): boolean {
  return !!api.memospriteOf(u) || api.turnOrder().some((s) => s.kind === 'summon' && s.ownerId === u.id && !s.countdown);
}

/** data key: while true, bonuses that already go to the memosprite itself are left out of the memomaster's Max HP. */
const MEMO_MAX_HP_READ = 'memoMaxHpRead';
export const readingMemoMaxHp = (u: UnitState): boolean => !!u.data[MEMO_MAX_HP_READ];

/**
 * The memomaster's Max HP for "its Max HP equals X% of the memomaster's Max HP", without a Max HP bonus that the wearer AND
 * the memosprite both get (World-Remaking Deliverer's +24%): the memosprite gets its own, so it must not count twice.
 */
export function maxHpForMemosprite(api: BattleApi, owner: UnitState): number {
  owner.data[MEMO_MAX_HP_READ] = true;
  try {
    return api.maxHp(owner);
  } finally {
    owner.data[MEMO_MAX_HP_READ] = false;
  }
}
