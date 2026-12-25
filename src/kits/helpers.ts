/**
 * Small helpers that light cone, relic and character scripts share. They only read UnitState
 * and call BattleApi, so they work in the real engine and in MockBattle alike.
 *
 * Status names follow the game: a target is "Burned" by the Fire Break effect OR by any kit
 * debuff flagged 'burn' (Trend of the Universal Market, Himeko later, ...). Flag your own DoTs
 * and crowd control with these names so every "vs Burned / Shocked / Slowed enemies" effect
 * picks them up.
 */
import type { ActionInfo, AttackInfo, BattleApi, BuffDef, BuffInstance, DamageRequest, DamageResult, DamageTag, KitContext, UnitState } from '../core/types';
import { DEPARTED_FLAG, isDeparted, UNBROKEN_SUPER_BREAK_FLAG } from '../core/types';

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
  const rate = api.getStat(q.statsFrom ?? q.source, 'critRate', { attacker: q.source, target: q.target, tags: q.tags, element: q.element, slot: q.slot });
  return api.rng() < rate;
}

/**
 * For "when the attack is over": returns a function that runs `fn` once the action going on right now is over (after its afterAttack and afterAction),
 * whoever's action it is. With no action going on, e.g. DoT DMG at a turn start, it runs at once.
 */
export function whenActionEnds(ctx: KitContext): (fn: () => void) => void {
  const open: (() => void)[][] = []; // one list for each action, the last one is the innermost
  ctx.on('beforeAction', () => { open.push([]); });
  ctx.on('afterAction', () => { for (const fn of open.pop() ?? []) fn(); });
  return (fn) => {
    const waiting = open[open.length - 1];
    if (waiting) waiting.push(fn);
    else fn();
  };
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

/** What one attack of the team has dealt so far (`tallyAttacks`). */
export interface AttackTally {
  /** The unit whose action it is. */
  unit: UnitState;
  /** Every damage instance dealt to enemies: hits, Break, Super Break, all Additional DMG. No True DMG. */
  total: number;
  /** Who dealt the first hit, once a kit filled it in. */
  attacker?: UnitState;
  /** Enemies the kit marked during the attack, with a count each. */
  struck: Map<UnitState, number>;
}

/**
 * For "X% of this attack's total DMG" (Tribbie's E1, Astra Yao's E1). Additional DMG of other kits comes after the hits, so the total is only
 * known when the action ends: `settle` runs then. A joint attack is two attacks: the memomaster's half is settled when the memosprite's begins
 * (lee 2026-12-22). Returns a function that finds the tally of the attack `unit` is making, for `afterAttack` handlers.
 */
export function tallyAttacks(ctx: KitContext, settle: (tally: AttackTally) => void): (unit: UnitState) => AttackTally | undefined {
  const { self } = ctx;
  const open: AttackTally[] = [];
  ctx.on('beforeAction', ({ unit }) => {
    open.push({ unit, total: 0, struck: new Map() });
  });
  ctx.on('damageDealt', ({ result }) => {
    const top = open[open.length - 1];
    if (!top || top.unit.side !== self.side || result.request.target.side === self.side || result.request.tags.includes('trueDmg')) return;
    top.total += result.damage;
  });
  ctx.on('afterAction', ({ unit }) => {
    const i = open.map((t) => t.unit).lastIndexOf(unit);
    if (i < 0) return;
    const [tally] = open.splice(i, 1);
    if (tally) settle(tally);
  });
  ctx.on('beforeAttack', ({ unit }) => {
    const top = open[open.length - 1];
    if (!top || !isMemospriteOf(unit, top.unit)) return;
    settle(top);
    open[open.length - 1] = { unit: top.unit, total: 0, struck: new Map() };
  });
  return (unit) => [...open].reverse().find((t) => t.unit === unit || isMemospriteOf(unit, t.unit));
}

/** Damage that is no hit of an attack, even when it lands in the middle of one. */
const NO_HIT: readonly DamageTag[] = ['dot', 'additional', 'superBreak', 'trueDmg'];

/**
 * Break DMG that is no hit of its own: a Weakness Break, or a Talent's "X% of Break DMG". An ability that deals Contra-Break DMG (5.0) also has the tag 'break',
 * but it hits like any other ability, so it does not count here.
 */
export function isBareBreakDmg(req: Pick<DamageRequest, 'tags' | 'contraBase'>): boolean {
  return req.tags.includes('break') && !(req.tags.includes('contraBreak') && req.contraBase !== 'maxToughness');
}

/**
 * Is this damage a hit of an attack, and not something that comes with it (DoTs, Break, Super Break, Additional and True DMG)? Technique DMG passes: check
 * its tag when it must not.
 */
export function isAttackDamage(req: Pick<DamageRequest, 'tags' | 'contraBase'>): boolean {
  return !isBareBreakDmg(req) && !req.tags.some((t) => NO_HIT.includes(t));
}

/**
 * "When an ally target attacks" (4.8): `fn` runs once for every attack of the team, before its first hit, so what it gives already counts for that
 * attack (lee 2026-12-23: the same moment for every kind of attack). Queued follow-ups fire no beforeAttack, so for them their first hit is the
 * sign. Characters, memosprites and summons (which act under their owner's name) all come through here.
 */
export function onTeamAttack(ctx: KitContext, fn: (info: ActionInfo) => void): void {
  const { self } = ctx;
  /** Actions going on now, the newest last. `seen`: the units whose attack in it was already reported. */
  const open: { info: ActionInfo; seen: Set<string> }[] = [];
  /** Units whose attack was reported and is not over yet. */
  const started = new Set<string>();
  const report = (info: ActionInfo) => {
    started.add(info.unit.id);
    open[open.length - 1]?.seen.add(info.unit.id);
    fn(info);
  };
  ctx.on('beforeAction', (info) => { open.push({ info, seen: new Set() }); });
  ctx.on('beforeAttack', (info) => { if (info.unit.side === self.side) report(info); });
  ctx.on('beforeHit', ({ req }) => {
    const now = open[open.length - 1];
    // `targetType` is only set for abilities, and those that attack fire beforeAttack.
    if (!now || now.info.targetType || req.source.side !== self.side || req.target.side === self.side) return;
    if (req.notAnAttack || req.tags.includes('technique') || !isAttackDamage(req) || started.has(req.source.id) || now.seen.has(req.source.id)) return;
    report({ ...now.info, unit: req.source });
  });
  ctx.on('afterAttack', (info) => {
    if (info.unit.side === self.side && !started.delete(info.unit.id)) fn(info);
  });
  ctx.on('afterAction', ({ unit }) => {
    started.delete(unit.id);
    const i = open.map((o) => o.info.unit).lastIndexOf(unit);
    if (i >= 0) open.splice(i, 1);
  });
}

/**
 * For a buff made from its giver's own live stat that reaches the giver too (Astra Yao's Skill: "24% of Astra Yao's ATK" for the whole team).
 * Reading that stat would read this very buff again, without end; inside its own reading it is worth 0, so it never counts itself.
 */
export function notCountingItself(read: () => number): () => number {
  let reading = false;
  return () => {
    if (reading) return 0;
    reading = true;
    try {
      return read();
    } finally {
      reading = false;
    }
  };
}

/** "Dispels Crowd Control debuffs" (4.8): every debuff that costs turns or control, whether it can be dispelled otherwise or not. */
export function dispelCrowdControl(api: BattleApi, u: UnitState): void {
  for (const b of [...u.buffs]) if (b.def.kind === 'debuff' && b.def.flags?.some((f) => f === 'cc' || f === 'skipTurn')) api.removeBuff(u, b.def.id);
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
  return u.buffs.some(lowersDef);
}

/** Is this one debuff a "DEF reduction state" (4.3, Divine-Querying Master Smith)? */
export function lowersDef(b: BuffInstance): boolean {
  if (!isDebuff(b)) return false;
  const mods = b.modifiers ?? b.def.modifiers ?? [];
  return mods.some((m) => m.stat === 'defReduction' && (typeof m.value !== 'number' || m.value > 0));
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
    .filter((u) => canBeSelected(u) && (u.kind === 'memosprite' ? hpPct(ctx.api, u) < MEMOSPRITE_HEAL_BELOW : u.kind === 'character' && hpPct(ctx.api, u) <= characterLimit))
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

// ───────────── Summons (3.6) ─────────────

/**
 * "If the target has summons" (Though Worlds Apart): a memosprite or a real summon of its own on the field, not a countdown.
 * Memosprites count as summons, as for Sunday (lee 2026-12-20).
 */
export function hasSummon(api: BattleApi, u: UnitState): boolean {
  return !!api.memospriteOf(u) || api.turnOrder().some((s) => s.kind === 'summon' && s.ownerId === u.id && !s.countdown);
}

// ───────────── Out-of-Bounds (3.7) and Super Break (3.8) ─────────────

/** Can an ally's ability or automatic heal pick this unit? Not an Out-of-Bounds memosprite (Demiurge). */
export function canBeSelected(u: UnitState): boolean {
  return !u.outOfBounds;
}

/**
 * Toughness of one hit that a Super Break effect converts, 0 when it does not count. Call it in `afterHit`, before the enemy's
 * state can change:
 *  - the enemy was already Weakness Broken: the Toughness the hit would have removed;
 *  - it was not, and The Dahlia's Zone is up (UNBROKEN_SUPER_BREAK_FLAG): the Toughness the hit really removed, the hit
 *    that Breaks the enemy included.
 */
export function superBreakToughness(api: BattleApi, r: DamageResult): number {
  const { source, target } = r.request;
  if (r.toughnessDealt <= 0 || target.side === source.side) return 0;
  if (target.broken && !r.causedBreak) return r.toughnessDealt;
  return convertsUnbroken(api, source) ? r.toughnessDealt : 0;
}

/** Can the team turn Toughness of enemies that are not Broken into Super Break DMG right now (The Dahlia's Zone)? */
export function convertsUnbroken(api: BattleApi, ally: UnitState): boolean {
  return api.allies(ally, { includeDeparted: true }).some((u) => u.buffs.some((b) => b.def.flags?.includes(UNBROKEN_SUPER_BREAK_FLAG)));
}

/**
 * "The teammate who triggered combat, else the teammate with the highest Break Effect" (3.8, The Dahlia and Never Forget Her
 * Flame). Who triggers combat is the player's choice in the game, so: the ally picked in the team planner (data.skillTargetId),
 * else the teammate whose attack Technique starts the fight, else the highest Break Effect (higher ATK on a tie).
 */
export function combatStarter(ctx: KitContext, preferred = ctx.self.data.skillTargetId as string | undefined): UnitState | undefined {
  const { api, self } = ctx;
  const others = api.allies(self).filter((u) => u.kind === 'character' && u.id !== self.id);
  return others.find((u) => u.id === preferred) ?? others.find((u) => api.startsFight(u)) ?? highestBreakEffect(api, others);
}

export function highestBreakEffect(api: BattleApi, units: readonly UnitState[]): UnitState | undefined {
  return units.reduce<UnitState | undefined>((best, u) => {
    if (!best) return u;
    const diff = api.getStat(u, 'breakEffect') - api.getStat(best, 'breakEffect');
    return diff > 1e-9 || (Math.abs(diff) <= 1e-9 && api.total(u, 'atk') > api.total(best, 'atk')) ? u : best;
  }, undefined);
}

/**
 * "While X is on the field, the maximum number of Skill Points increases by N" (Sparkle, Archer, Dazzled by a Flowery World; lee
 * 2026-12-23). `amount` is asked again whenever somebody leaves the field, comes back or is defeated, and counts as 0 while the owner is away.
 * Skill Points that no longer fit are gone, and nobody consumed them (BattleApi.addMaxSp).
 */
export function maxSpWhileOnField(ctx: Pick<KitContext, 'api' | 'self' | 'on'>, amount: () => number): void {
  const { api, self } = ctx;
  let given = 0;
  const update = () => {
    const now = self.alive && !isDeparted(self) ? amount() : 0;
    if (now !== given) api.addMaxSp(now - given);
    given = now;
  };
  const moved = ({ buff }: { buff: BuffInstance }) => {
    if (buff.def.flags?.includes(DEPARTED_FLAG)) update();
  };
  ctx.on('buffApplied', moved);
  ctx.on('buffRemoved', moved);
  // Allies cannot be downed yet (their HP stops at 1). The rule is ready for the day they can (lee 2026-12-23).
  ctx.on('unitDefeated', update);
  update();
}

/**
 * "After the 'Bait' / 'Patron' gets attacked", for a mark that moves to another enemy the moment its holder falls (Ashveil, Cipher).
 * The attack that defeats the holder counts too (lee 2026-12-23), but by `afterAttack` the mark is already somewhere else. So every hit is
 * remembered while it lands on the holder. Use the returned function in `afterAttack`: did one of these hits land on the mark (or, with
 * `on`, on that enemy while it was the mark)? It answers once per attack, however many holders the attack went through.
 * DoT, Additional DMG and True DMG are no attack.
 */
export function attacksOnMark(ctx: KitContext, markOf: () => UnitState | undefined): (hits: DamageResult[], on?: UnitState) => boolean {
  const landed = new WeakSet<DamageRequest>();
  ctx.on('beforeHit', ({ req }) => {
    if (!req.tags.some((t) => t === 'dot' || t === 'additional' || t === 'trueDmg') && req.target.id === markOf()?.id) landed.add(req);
  });
  return (hits, on) => hits.some((h) => landed.has(h.request) && (!on || h.request.target.id === on.id));
}

/**
 * "Extends the duration of all buffs on this unit by 1 turn" (4.2, Silver Wolf LV.999): every buff that counts down on the unit's own
 * turns. Buffs without a duration, debuffs, and Zones that count down on somebody else's turns stay as they are.
 */
export function extendBuffs(u: UnitState, turns = 1): void {
  for (const b of u.buffs) {
    const ownTurns = b.def.tick === undefined || b.def.tick === 'holderTurnEnd' || b.def.tick === 'holderTurnStart';
    if (b.def.kind === 'buff' && b.remaining !== undefined && ownTurns) b.remaining += turns;
  }
}

// ───────────── Territories (4.4) ─────────────

/** self.data key: this character's Territory is up for as long as it is on the field (Himeko • Nova). */
export const TERRITORY = 'territoryWhileOnField';

/**
 * "Territory effects are unique in the battle. While it exists, other abilities with Territory effects cannot be used." Is one up that a
 * teammate holds all the time? Netherwing's and Khaslana's come and go and are checked in their own files.
 */
export function permanentTerritory(ctx: KitContext): boolean {
  return ctx.api.allies(ctx.self, { includeDeparted: true }).some((u) => u.id !== ctx.self.id && u.alive && !isDeparted(u) && !!u.data[TERRITORY]);
}

// ───────────── Energy an Ultimate consumed (4.4) ─────────────

/**
 * The Energy the unit's Ultimate has consumed, for "30% of the Energy consumed" (Gilgamesh) and "for every 1 Energy consumed" (I Am As
 * You Behold). Right from `ultUsed` on; what a kit takes on top while the Ultimate plays (Argenti's 180 version) is in it at `afterAction`.
 * 0 for Ultimates that cost something else (Acheron, Feixiao).
 */
export function ultEnergySpent(ctx: Pick<KitContext, 'on'>): (u: UnitState) => number {
  const spent = new Map<string, number>();
  const over = new Set<string>();
  ctx.on('energyChanged', ({ unit, delta }) => {
    if (delta >= 0) return;
    // The first payment after a finished action starts a new count; until then the old one can still be read.
    spent.set(unit.id, (over.delete(unit.id) ? 0 : (spent.get(unit.id) ?? 0)) - delta);
  });
  ctx.on('afterAction', ({ unit }) => { over.add(unit.id); });
  return (u) => spent.get(u.id) ?? 0;
}

/**
 * Auto-play (4.5): `self.data` key of a character whose own turns are worth more than an Assist Skill of Himeko • Nova (Robin • Summeretto needs
 * hers to start Fever). It only changes who uses it without a pick in the team planner.
 */
export const OWN_TURN_FIRST = 'ownTurnFirst';
