/**
 * A tiny fake BattleApi for unit-testing kit scripts without the real engine.
 * Damage = multiplier * ATK (no formula), queued actions run when flush() is called.
 * It records every call so tests can assert "Bronya advanced X by 100%".
 */
import { scaleModifiers, staticModifiers, sumStat } from '../../core/stats';
import type {
  AhaInstant,
  AttackInfo,
  BattleApi,
  BattleEventName,
  BattleEvents,
  CharacterBuild,
  CharacterKit,
  DamageRequest,
  DamageResult,
  Element,
  EventHandler,
  KitContext,
  MemospriteAction,
  MemospriteDef,
  QueuedAction,
  StatModifier,
  SummonDef,
  TargetType,
  UnitState,
} from '../../core/types';
import { createAbilityContext, createKitContext } from '../runtime';

export function makeUnit(p: Partial<UnitState> & { id: string; side: 'ally' | 'enemy' }): UnitState {
  return {
    defId: p.id,
    name: p.id,
    kind: p.side === 'ally' ? 'character' : 'enemy',
    hp: 1000,
    energy: 0,
    resources: {},
    toughness: 100,
    maxToughness: 100,
    broken: false,
    weaknesses: [],
    alive: true,
    buffs: [],
    data: {},
    ...p,
  };
}

export class MockBattle implements BattleApi {
  av = 0;
  sp = 3;
  maxSp = 5;
  units: UnitState[] = [];
  maxHps = new Map<string, number>();
  static = new Map<string, { base: { hp: number; atk: number; def: number; spd: number }; mods: StatModifier[] }>();
  auras: { source: UnitState; applies: (u: UnitState) => boolean; mods: StatModifier[] }[] = [];
  handlers: { [E in BattleEventName]?: EventHandler<E>[] } = {};
  queue: { unit: UnitState; action: QueuedAction }[] = [];
  calls: { fn: string; args: unknown[] }[] = [];
  hits: DamageResult[] = [];
  rngValue = 0.25;

  // ── setup helpers ──
  addCharacter(kit: CharacterKit, build: Partial<CharacterBuild> = {}): { unit: UnitState; ctx: KitContext } {
    const full: CharacterBuild = { characterId: kit.id, eidolon: 0, relicSets: [], relicStats: {}, ...build };
    const unit = makeUnit({ id: kit.id, side: 'ally', element: kit.element, path: kit.path });
    const { base, modifiers } = staticModifiers(kit, full, undefined, []);
    this.static.set(unit.id, { base, mods: modifiers });
    this.units.push(unit);
    const ctx = createKitContext(this, unit, kit, full, (e, h) => this.on(e, h));
    kit.setup?.(ctx);
    return { unit, ctx };
  }
  addEnemy(id: string, hp = 1000, extra: Partial<UnitState> = {}): UnitState {
    const u = makeUnit({ id, side: 'enemy', hp, ...extra });
    this.maxHps.set(id, hp);
    this.units.push(u);
    return u;
  }
  use(kit: CharacterKit, ctx: KitContext, slot: 'basic' | 'skill' | 'ult', target: UnitState): void {
    const info = { unit: ctx.self, kind: 'turn' as const, slot, label: `${kit.name} ${slot}`, targets: [target] };
    this.emit('beforeAction', info);
    const before = this.hits.length;
    kit.abilities[slot].run!(createAbilityContext(ctx, kit, slot, target));
    this.finishAction(info, before);
    this.flush();
  }
  on<E extends BattleEventName>(e: E, h: EventHandler<E>): void {
    ((this.handlers[e] ??= []) as EventHandler<E>[]).push(h);
  }
  emit<E extends BattleEventName>(e: E, payload: BattleEvents[E]): void {
    for (const h of (this.handlers[e] ?? []) as EventHandler<E>[]) h(payload);
  }
  /** Pretend `unit` attacked `targets` (for triggers that watch ally attacks). */
  fakeAttack(unit: UnitState, targets: UnitState[], slot: 'basic' | 'skill' | 'ult' = 'basic', tags = [slot]): void {
    const info: AttackInfo = { unit, kind: 'turn', slot, label: `${unit.id} ${slot}`, targets, tags: tags as AttackInfo['tags'], hits: [] };
    this.emit('afterAttack', info);
    this.flush();
  }
  flush(): void {
    while (this.queue.length) {
      const { unit, action } = this.queue.shift()!;
      const info = { unit, kind: 'followUp' as const, label: action.label, targets: [] as UnitState[] };
      this.emit('beforeAction', info);
      const before = this.hits.length;
      action.run();
      this.finishAction(info, before, action.tags);
    }
  }
  private finishAction(info: Omit<AttackInfo, 'tags' | 'hits'>, before: number, extraTags: AttackInfo['tags'] = []): void {
    const hits = this.hits.slice(before);
    const targets = info.targets.length ? info.targets : [...new Set(hits.map((h) => h.request.target))];
    if (hits.length) {
      const tags = [...new Set([...extraTags, ...hits.flatMap((h) => h.request.tags)])];
      this.emit('afterAttack', { ...info, targets, tags, hits });
    }
    this.emit('afterAction', { ...info, targets });
  }

  // ── BattleApi ──
  unit(id: string) { return this.units.find((u) => u.id === id); }
  allies(of: UnitState) { return this.units.filter((u) => u.side === of.side && u.alive && u.kind !== 'summon'); }
  enemies(of: UnitState) { return this.units.filter((u) => u.side !== of.side && u.alive && u.kind !== 'summon'); }
  autoTarget(of: UnitState) { return this.enemies(of)[0]; }
  adjacent() { return []; }
  private mods(u: UnitState): StatModifier[] {
    return [
      ...(this.static.get(u.id)?.mods ?? []),
      ...u.buffs.flatMap((b) => scaleModifiers(b.modifiers ?? b.def.modifiers ?? [], b.stacks)),
      ...this.auras.filter((a) => a.source.alive && a.applies(u)).flatMap((a) => a.mods),
    ];
  }
  getStat(
    u: UnitState,
    stat: Parameters<BattleApi['getStat']>[1],
    hit?: Parameters<BattleApi['getStat']>[2],
    opts?: Parameters<BattleApi['getStat']>[3],
  ): number {
    const mods = opts?.excludeConversion ? this.mods(u).filter((m) => !m.conversion) : this.mods(u);
    return sumStat(mods, stat, { api: this, holder: u, hit });
  }
  total(u: UnitState, s: 'hp' | 'atk' | 'def' | 'spd'): number {
    const base = this.static.get(u.id)?.base[s] ?? 100;
    return base * (1 + this.getStat(u, `${s}Pct`)) + this.getStat(u, `${s}Flat`);
  }
  sheetTotal(u: UnitState, s: 'hp' | 'atk' | 'def' | 'spd'): number { return this.total(u, s); }
  maxHp(u: UnitState) { return this.maxHps.get(u.id) ?? this.total(u, 'hp'); }
  maxEnergy(u: UnitState) { return u.side === 'ally' ? 120 : 0; }
  abilityTargets(): TargetType[] { return []; }
  buffProviders(unit: UnitState) { const ids = new Set(unit.buffs.map((b) => b.sourceId)); return this.units.filter((u) => u !== unit && ids.has(u.id)); }
  dealDamage(req: DamageRequest): DamageResult {
    this.calls.push({ fn: 'dealDamage', args: [req] });
    this.emit('beforeHit', { req });
    const damage = req.fixedDamage ?? req.multiplier * this.total(req.source, 'atk') * (req.finalMultiplier ?? 1);
    req.target.hp -= damage;
    const killed = req.target.alive && req.target.hp <= 0;
    const result: DamageResult = { request: req, damage, isCrit: 'expected', toughnessDealt: req.toughness ?? 0, causedBreak: false, killed };
    this.hits.push(result);
    this.emit('afterHit', { result });
    if (killed) {
      req.target.alive = false;
      this.emit('unitDefeated', { unit: req.target, killer: req.source, tags: req.tags, slot: req.slot });
    }
    return result;
  }
  heal(source: UnitState, target: UnitState, amount: number, label: string) {
    const full = amount * (1 + this.getStat(source, 'healBoost'));
    this.calls.push({ fn: 'heal', args: [source.id, target.id, full] });
    this.emit('healed', { source, target, amount: full, label });
  }
  /** Pretend an enemy attack landed on `target`. */
  fakeAttacked(attacker: UnitState, target: UnitState, hpLost = 0): void {
    target.hp = Math.max(1, target.hp - hpLost);
    this.emit('attacked', { attacker, target, damage: hpLost, hpLost });
    this.flush();
  }
  countDownBuffs(holder: UnitState): void {
    for (const b of [...holder.buffs]) {
      if (b.remaining !== undefined && --b.remaining <= 0) this.removeBuff(holder, b.def.id);
    }
  }
  asOneHpLoss<T>(fn: () => T): T {
    return fn();
  }
  consumeHp(u: UnitState, n: number, label = 'HP cost', by: UnitState = u) {
    const before = u.hp;
    u.hp = Math.max(Math.min(1, before), before - n);
    this.emit('hpConsumed', { unit: u, amount: before - u.hp, by, label });
    return before - u.hp;
  }
  setHp(u: UnitState, hp: number) { u.hp = Math.max(1, Math.min(this.maxHp(u), hp)); }
  detonateDots(target: UnitState, fraction: number, opts: { by: UnitState; label?: string }) {
    this.calls.push({ fn: 'detonateDots', args: [target.id, fraction, opts.by.id] });
    return 0;
  }
  triggerDot(holder: UnitState, buff: Parameters<BattleApi['triggerDot']>[1], _dot: Parameters<BattleApi['triggerDot']>[2], opts: Parameters<BattleApi['triggerDot']>[3]) {
    this.calls.push({ fn: 'triggerDot', args: [holder.id, buff.def.id, opts] });
    return 0;
  }
  useAbility(unit: UnitState, slot: string, target?: UnitState) { this.calls.push({ fn: 'useAbility', args: [unit.id, slot, target?.id] }); }
  isCopy() { return false; }
  addBuff(target: UnitState, def: Parameters<BattleApi['addBuff']>[1], opts: Parameters<BattleApi['addBuff']>[2]) {
    this.calls.push({ fn: 'addBuff', args: [target.id, def.id, opts] });
    const existing = target.buffs.find((b) => b.def.id === def.id);
    if (existing) {
      existing.stacks = Math.min(def.maxStacks ?? 1, existing.stacks + (opts.stacks ?? 1));
      existing.remaining = opts.duration ?? def.duration;
      if (opts.modifiers) existing.modifiers = opts.modifiers;
      return existing;
    }
    const b = { def, sourceId: opts.source.id, holderId: target.id, stacks: opts.stacks ?? 1, remaining: opts.duration ?? def.duration, data: opts.data ?? {}, modifiers: opts.modifiers };
    target.buffs.push(b);
    return b;
  }
  removeBuff(t: UnitState, id: string) { t.buffs = t.buffs.filter((b) => b.def.id !== id); }
  getBuff(t: UnitState, id: string) { return t.buffs.find((b) => b.def.id === id); }
  dispel(t: UnitState, kind: 'buff' | 'debuff', count: number) { this.calls.push({ fn: 'dispel', args: [t.id, kind, count] }); }
  addAura(source: UnitState, _id: string, applies: (u: UnitState) => boolean, mods: StatModifier[]) { this.auras.push({ source, applies, mods }); }
  advanceAction(u: UnitState, pct: number) { this.calls.push({ fn: 'advanceAction', args: [u.id, pct] }); }
  delayAction(u: UnitState, pct: number) { this.calls.push({ fn: 'delayAction', args: [u.id, pct] }); }
  gainEnergy(u: UnitState, n: number) { u.energy += n; this.calls.push({ fn: 'gainEnergy', args: [u.id, n] }); }
  gainResource(u: UnitState, key: string, n: number) { u.resources[key] = Math.min(12, (u.resources[key] ?? 0) + n); }
  activateUlt(u: UnitState) { this.calls.push({ fn: 'activateUlt', args: [u.id] }); }
  gainSP(n: number) { this.sp = Math.min(this.maxSp, this.sp + n); this.calls.push({ fn: 'gainSP', args: [n] }); }
  addMaxSp(n: number) { this.maxSp += n; this.sp = Math.min(this.sp, this.maxSp); }
  countAsSpSpent(by: UnitState, n: number) { this.emit('spChanged', { delta: -n, sp: this.sp, by, offset: true }); }
  punchline = 0;
  gainPunchline(n: number, by?: UnitState) { this.punchline += n; this.emit('punchlineChanged', { delta: n, punchline: this.punchline, by }); }
  ahaInstant: AhaInstant | undefined = undefined;
  queueAhaExtraTurn(by: UnitState, fixed: number) { this.calls.push({ fn: 'queueAhaExtraTurn', args: [by.id, fixed] }); }
  advanceAha(pct: number, source: UnitState) { this.calls.push({ fn: 'advanceAha', args: [source.id, pct] }); }
  get fixedPunchline() { return this.ahaInstant?.fixedPunchline; }
  queueElationSkill(unit: UnitState, opts?: { fixedPunchline?: number | (() => number) }) { this.calls.push({ fn: 'queueElationSkill', args: [unit.id, opts?.fixedPunchline] }); }
  baseRes(u: UnitState, element: Element) { return u.weaknesses.includes(element) ? 0 : 0.2; }
  offerAssistSkill(owner: UnitState) { this.calls.push({ fn: 'offerAssistSkill', args: [owner.id] }); }
  queueAssistSkill(owner: UnitState) { this.calls.push({ fn: 'queueAssistSkill', args: [owner.id] }); }
  readonly assistSkill = undefined;
  addAhaSpd(n: number) { this.calls.push({ fn: 'addAhaSpd', args: [n] }); }
  gainCertifiedBanger(unit: UnitState, amount: number) { this.calls.push({ fn: 'gainCertifiedBanger', args: [unit.id, amount] }); return undefined; }
  queueFollowUp(unit: UnitState, action: QueuedAction) { this.calls.push({ fn: 'queueFollowUp', args: [unit.id, action.label] }); this.queue.push({ unit, action }); return true; }
  queueExtraTurn(unit: UnitState, opts?: { label?: string }) { this.calls.push({ fn: 'queueExtraTurn', args: [unit.id, opts?.label] }); }
  queueAbilities(steps: { unit: UnitState; slot: string }[]) { this.calls.push({ fn: 'queueAbilities', args: steps.map((s) => [s.unit.id, s.slot]) }); }
  addSummon(owner: UnitState, def: SummonDef): UnitState {
    const u = makeUnit({ id: `${owner.id}.${def.id}`, side: owner.side, kind: 'summon', ownerId: owner.id });
    this.static.set(u.id, { base: { hp: 1, atk: 0, def: 0, spd: def.spd }, mods: [] });
    this.units.push(u);
    this.calls.push({ fn: 'addSummon', args: [owner.id, def.id] });
    return u;
  }
  removeSummon(u: UnitState) { u.alive = false; this.calls.push({ fn: 'removeSummon', args: [u.id] }); }
  offTimeline = new Set<string>();
  leaveTimeline(u: UnitState) { this.offTimeline.add(u.id); this.calls.push({ fn: 'leaveTimeline', args: [u.id] }); }
  rejoinTimeline(u: UnitState, gauge = 0) { this.offTimeline.delete(u.id); this.calls.push({ fn: 'rejoinTimeline', args: [u.id, gauge] }); }
  departTeammates(by: UnitState) { this.calls.push({ fn: 'departTeammates', args: [by.id] }); }
  returnTeammates(by: UnitState) { this.calls.push({ fn: 'returnTeammates', args: [by.id] }); }
  onTimeline(u: UnitState) { return u.alive && !this.offTimeline.has(u.id); }
  turnOrder() { return this.units.filter((u) => u.alive && !this.offTimeline.has(u.id)); }
  techniqueUsedBy = new Set<string>();
  usedTechnique(u: UnitState) { return this.techniqueUsedBy.has(u.id); }
  startsFight() { return true; }
  reduceToughness(source: UnitState, target: UnitState, amount: number) { this.calls.push({ fn: 'reduceToughness', args: [source.id, target.id, amount] }); }
  rng() { return this.rngValue; }
  setExtraToughness(target: UnitState, layer: UnitState['extraToughness']) { this.calls.push({ fn: 'setExtraToughness', args: [target, layer] }); if (layer) target.extraToughness = { ...layer }; else delete target.extraToughness; }
  /** 5.0, the Path of Finality: only what kit scripts read. */
  finalityLeader: UnitState | undefined = undefined;
  finalityEnergy = 0;
  finalityChorus = false;
  gainFinalityEnergy(by: UnitState, n: number, opts?: { fixed?: boolean }) { this.finalityEnergy += n; this.calls.push({ fn: 'gainFinalityEnergy', args: [by, n, opts] }); }
  setContraToughness(target: UnitState, layer: Omit<NonNullable<UnitState['contraToughness']>, 'amount'> | undefined) { if (layer) target.contraToughness = { ...layer, amount: 0 }; else delete target.contraToughness; }
  summonMemosprite(owner: UnitState, def: MemospriteDef): UnitState {
    const old = this.memospriteOf(owner);
    if (old) return old;
    const u = makeUnit({ id: `${owner.id}.${def.id}`, side: owner.side, kind: 'memosprite', ownerId: owner.id });
    this.static.set(u.id, { base: { hp: def.maxHp, atk: 0, def: 0, spd: def.spd }, mods: [] });
    this.units.push(u);
    this.calls.push({ fn: 'summonMemosprite', args: [owner.id, def.id] });
    return u;
  }
  memospriteOf(owner: UnitState): UnitState | undefined { return this.units.find((u) => u.kind === 'memosprite' && u.ownerId === owner.id && u.alive); }
  memomasterOf(memo: UnitState): UnitState | undefined { return memo.ownerId ? this.unit(memo.ownerId) : undefined; }
  removeMemosprite(memo: UnitState, reason: string) { memo.alive = false; this.calls.push({ fn: 'removeMemosprite', args: [memo.id, reason] }); }
  memospriteAct(memo: UnitState, action: MemospriteAction) { this.calls.push({ fn: 'memospriteAct', args: [memo.id, action.label] }); }
  anotherMemospriteSkill(memo: UnitState) { this.calls.push({ fn: 'anotherMemospriteSkill', args: [memo.id] }); }
  memospriteHalf(_memo: UnitState, pickTargets: () => UnitState[], hit: (targets: UnitState[]) => void) { hit(pickTargets()); }
  note() {}

  called(fn: string) { return this.calls.filter((c) => c.fn === fn).map((c) => c.args); }
}
