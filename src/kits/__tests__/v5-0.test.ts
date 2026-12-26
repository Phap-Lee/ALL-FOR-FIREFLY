/**
 * HSR 5.0 BETA content (nanoka build 4.8.51): the Path of Finality (docs/ENGINE.md 5zh) and Trailblazer (Finality).
 */
import { describe, expect, it } from 'vitest';
import type { AbilitySlot, BattleEvents, CharacterBuild, CharacterKit, DamageLogEntry, DamageRequest, DamageTag, Element, EnemyDef, StatKey, UnitState } from '../../core/types';
import { BREAK_UPGRADE_FLAG, ELEMENTS } from '../../core/types';
import { valueAt } from '../../core/scaling';
import { Battle, type EnemyInput, type TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { boothill } from '../characters/boothill';
import { fireflyAfterflare } from '../characters/firefly-afterflare';
import { fugue } from '../characters/fugue';
import { CHARGE, E1_VULN, E4_BOOST, HARBINGER, harbingerOf, trailblazerFinality } from '../characters/trailblazer-finality';
import { isCompanion } from '../companions';
import { dealContraBreak, finalityState, setFinalityState, type FinalityState } from '../finality';
import { CHARACTERS } from '../index';
import { createKitContext } from '../runtime';
import { weaknessCount } from '../weakness';

const NO_TRACES = { a2: false, a4: false, a6: false };
const only = (t: 'a2' | 'a4' | 'a6') => ({ ...NO_TRACES, [t]: true });
const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), technique: false, traces: NO_TRACES, ...extra });
const foeDef = (o: Partial<EnemyDef> = {}) => dummyEnemy({ id: 'dummy', rank: 'elite', baseStats: { hp: 1e12, atk: 500, spd: 1 }, toughness: 120, ...o });
const line = (n: number, o: Partial<EnemyDef> = {}): EnemyInput[] => Array.from({ length: n }, (_, i) => ({ id: `e${i}`, def: foeDef(o) }));
type Internals = { resolveQueue(): void; takeTurn(u: UnitState, extra: boolean): void; performAbility(u: UnitState, slot: AbilitySlot, t: UnitState | undefined, kind: string): void };
const internals = (b: Battle) => b as unknown as Internals;
const turn = (b: Battle, u: UnitState) => {
  internals(b).takeTurn(u, false);
  internals(b).resolveQueue();
};
const use = (b: Battle, u: UnitState, slot: AbilitySlot, target?: UnitState) => {
  internals(b).performAbility(u, slot, target, slot === 'ult' ? 'ult' : 'turn');
  internals(b).resolveQueue();
};
/** The Trailblazer without automatic Ultimates, so a test decides what happens. */
const tb = (extra: Partial<CharacterBuild> = {}, kit: Partial<CharacterKit> = {}): TeamMemberInput => ({
  kit: { ...trailblazerFinality, policy: { ...trailblazerFinality.policy!, wantsUlt: () => false }, ...kit },
  build: build('trailblazer-finality', extra),
});
const ally = (id: string, element: Element = 'quantum', atk = 1000, setup?: CharacterKit['setup']): TeamMemberInput => {
  const k = simpleKit({ id, element, spd: 1, atk, maxEnergy: 1e6, basic: { dmg: 1, toughness: 10 } });
  return { kit: { ...k, policy: { chooseAction: () => ({ slot: 'basic' }), wantsUlt: () => false }, ...(setup ? { setup } : {}) }, build: build(id) };
};
/** A teammate that is in this Finality state for the whole fight. */
const inState = (id: string, state: FinalityState, element: Element = 'fire') => ally(id, element, 1000, (ctx) => ctx.on('battleStart', () => setFinalityState(ctx, state)));

function setup(team: TeamMemberInput[], foes: EnemyInput[] = line(1)) {
  const b = new Battle({ maxAv: 1000 });
  const units = team.map((m) => b.addCharacter(m));
  const enemies = foes.map((e) => b.addEnemy(e));
  const actions: BattleEvents['beforeAction'][] = [];
  b.on('beforeAction', (e) => actions.push(e));
  b.start(team);
  const ctx = createKitContext(b, units[0]!, team[0]!.kit, team[0]!.build, (e, h) => b.on(e, h));
  return { b, units, self: units[0]!, mate: units[1]!, foes: enemies, foe: enemies[0]!, actions, ctx };
}
const hitsSince = (b: Battle, n: number, text = '') => b.log.slice(n).filter((e): e is DamageLogEntry => e.type === 'damage' && e.label.includes(text));
const stat = (b: Battle, u: UnitState, s: StatKey, tag?: DamageTag, target = u) => b.getStat(u, s, tag && { attacker: u, target, element: 'physical', tags: [tag] });
const weak = (b: Battle, foe: UnitState, n: number) => {
  foe.weaknesses.splice(0, 7, ...ELEMENTS.slice(0, n));
  return b;
};
/** Fill the bar and let the Leader use the Finality Skill. */
const startChorus = (b: Battle, leader: UnitState) => {
  leader.data.ready = true;
  b.gainFinalityEnergy(leader, 1000, { fixed: true });
  internals(b).resolveQueue();
};
const eager = { policy: { ...trailblazerFinality.policy!, wantsUlt: () => false, wantsFinalitySkill: (c: { self: UnitState }) => !!c.self.data.ready } };

describe('registry and numbers', () => {
  it('is a 5.0 beta kit, a Trailblaze Companion, and starts at E6', () => {
    expect(CHARACTERS['trailblazer-finality']).toBe(trailblazerFinality);
    expect(trailblazerFinality.meta).toMatchObject({ status: 'beta', releasedIn: '5.0' });
    expect(trailblazerFinality.defaultEidolon).toBe(6);
    const { self } = setup([tb()]);
    expect(isCompanion(self)).toBe(true);
  });

  it('base stats and level tables match nanoka 4.8.51', () => {
    expect(trailblazerFinality.baseStats.atk).toBeCloseTo(251.328 + 3.696 * 79, 9);
    expect(trailblazerFinality.baseStats.def).toBeCloseTo(269.28 + 3.96 * 79, 9);
    expect(trailblazerFinality.baseStats.hp).toBeCloseTo(466.752 + 6.864 * 79, 9);
    const at = (slot: AbilitySlot, key: string, ...levels: number[]) => levels.map((l) => valueAt(trailblazerFinality.abilities[slot]!.params[key]!, l));
    expect(at('basic', 'dmg', 1, 6, 7)).toEqual([0.5, 1, 1.1]);
    expect(at('basic', 'contraBreak', 1, 6, 7)).toEqual([1, 2, 2.2]);
    expect(at('skill', 'critRate', 1, 10, 12)).toEqual([0.1, 0.2, 0.22]);
    expect(at('skill', 'breakEffect', 1, 10, 12)).toEqual([0.2, 0.4, 0.44]);
    expect(at('skill', 'dmgBoost', 1, 10, 12)).toEqual([0.2, 0.4, 0.44]);
    expect(at('ult', 'dmg', 1, 10, 12)).toEqual([1.2, 2, 2.16]);
    expect(at('ult', 'contraBreak', 1, 10, 12)).toEqual([1.2, 2, 2.16]);
    expect(at('talent', 'dmg', 1, 10, 12)).toEqual([1, 2, 2.2]);
    expect(at('talent', 'contraBreak', 1, 10, 12)).toEqual([1.5, 3, 3.3]);
    expect(at('talent', 'extra', 1, 10, 12)).toEqual([0.5, 1, 1.1]);
    expect(at('finalitySkill', 'vuln3', 1, 10, 12)).toEqual([0.05, 0.1, 0.11]);
    expect(at('finalitySkill', 'vuln5', 1, 10, 12)).toEqual([0.075, 0.15, 0.165]);
    expect(at('finalitySkill', 'vuln7', 1, 10, 12)).toEqual([0.125, 0.25, 0.275]);
  });
});

describe('Finality Energy, Leader and Finality Chorus', () => {
  it('the Leader is the first Finality character in the lineup; a team without one has no bar', () => {
    const { b, units } = setup([ally('a'), tb()]);
    expect(b.finalityLeader).toBe(units[1]);
    const none = setup([ally('a')]).b;
    none.gainFinalityEnergy(none.units[0]!, 500, { fixed: true });
    expect([none.finalityLeader, none.finalityEnergy]).toEqual([undefined, 0]);
  });

  it('the bar stops at 1000; only amounts that are not fixed use the Acquisition Rate', () => {
    const { b, self } = setup([tb({}, eager)]);
    b.addBuff(self, { id: 'rate', name: 'rate', kind: 'buff', modifiers: [{ stat: 'finalityEnergyRate', value: 1 }] }, { source: self });
    b.gainFinalityEnergy(self, 100);
    expect(b.finalityEnergy).toBe(200);
    b.gainFinalityEnergy(self, 100, { fixed: true });
    expect(b.finalityEnergy).toBe(300);
    b.gainFinalityEnergy(self, 5000);
    expect(b.finalityEnergy).toBe(1000);
  });

  it('Technique: 500 fixed for the Leader, 250 for anyone else', () => {
    expect(setup([tb({ technique: true })]).b.finalityEnergy).toBe(500);
    const other: TeamMemberInput = { ...ally('lead'), kit: { ...ally('lead').kit, path: 'finality', finality: { countdownSpd: 70 } } };
    expect(setup([other, tb({ technique: true })]).b.finalityEnergy).toBe(250);
  });

  it('a full bar: the Finality Skill at once, outside every turn, and the countdown ends Finality Chorus after 10000 / 80 = 125 AV', () => {
    const { b, self, actions } = setup([tb({}, eager), ally('a')]);
    const seen: string[] = [];
    b.on('finalityChorusStart', () => seen.push(`start ${b.finalityChorus}`));
    b.on('finalityChorusEnd', () => seen.push(`end ${b.finalityChorus}`));
    startChorus(b, self);
    expect(actions.map((a) => [a.unit.id, a.slot, a.kind])).toEqual([['trailblazer-finality', 'finalitySkill', 'finality']]);
    expect([b.finalityEnergy, b.finalityChorus]).toEqual([0, true]);
    const countdown = b.units.find((u) => u.defId === 'finalityCountdown')!;
    expect(b.timeline.avUntilTurn(countdown.id)).toBeCloseTo(125, 9);
    // A second full bar waits.
    b.gainFinalityEnergy(self, 1000, { fixed: true });
    internals(b).resolveQueue();
    expect(b.finalityEnergy).toBe(1000);
    self.data.ready = false;
    b.run();
    expect(seen).toEqual(['start true', 'end false']);
    const marks = b.turnMarks.filter((m) => m.kind === 'chorus');
    expect(marks.map((m) => [m.phase, m.actorId])).toEqual([['start', self.id], ['end', self.id]]);
    expect(marks[1]!.av - marks[0]!.av).toBeCloseTo(125, 9);
    expect(b.allies(self)).not.toContain(countdown);
  });

  it('the countdown goes on while a Territory sends the team away (Phainon)', () => {
    const { b, self, mate, foe } = setup([tb({}, eager), ally('a')]);
    startChorus(b, self);
    b.departTeammates(mate);
    const countdown = b.units.find((u) => u.defId === 'finalityCountdown')!;
    expect([b.timeline.has(countdown.id), b.timeline.has(self.id)]).toEqual([true, false]);
    internals(b).takeTurn(countdown, false);
    expect([b.finalityChorus, finalityState(self)]).toEqual([false, undefined]);
    b.returnTeammates(mate);
    expect([b.timeline.has(countdown.id), b.timeline.has(self.id)]).toEqual([false, true]);
    expect(foe.alive).toBe(true);
  });

  it('SPD buffs for the whole team do not touch the countdown', () => {
    const { b, self } = setup([tb({}, eager)]);
    b.addAura(self, 'fast', (u) => u.side === 'ally', [{ stat: 'spdPct', value: 1 }]);
    startChorus(b, self);
    expect(b.timeline.avUntilTurn(b.units.find((u) => u.defId === 'finalityCountdown')!.id)).toBeCloseTo(125, 9);
  });

  it("the Trailblazer's rule: 100 for an attack that hits a Weakness, 5 times until the next turn, not during Finality Chorus", () => {
    const { b, self, mate, foe } = setup([tb({}, eager), ally('a', 'fire'), ally('b', 'ice')], line(2, { weaknesses: ['fire'] }));
    use(b, b.units[2]!, 'basic', foe);
    expect(b.finalityEnergy).toBe(0);
    for (let i = 0; i < 7; i++) use(b, mate, 'basic', foe);
    expect(b.finalityEnergy).toBe(500);
    turn(b, self); // resets the count, and this is a Skill: no attack
    expect(b.finalityEnergy).toBe(500);
    use(b, mate, 'basic', foe);
    expect(b.finalityEnergy).toBe(600);
    startChorus(b, self);
    use(b, mate, 'basic', foe);
    expect(b.finalityEnergy).toBe(0);
  });
});

describe('Contra-Time and Contra-Break DMG in the engine', () => {
  const NEUTRAL = 0.5 * 0.8; // same level, 20% RES

  it('Contra-Time DMG: a normal hit x (1 + base) x (1 + boost), other DMG does not see them', () => {
    const { b, self, foe } = setup([ally('a')]);
    b.addAura(self, 'x', (u) => u === self, [{ stat: 'contraTimeBase', value: 0.3 }, { stat: 'contraTimeBoost', value: 0.5 }, { stat: 'contraBreakBase', value: 9 }]);
    const req = (tags: DamageTag[]): DamageRequest => ({ source: self, target: foe, label: 'x', tags, element: 'quantum', scaling: 'atk', multiplier: 1 });
    const [normal, contra] = [b.dealDamage(req(['basic'])).damage, b.dealDamage(req(['basic', 'contraTime'])).damage];
    expect(normal).toBeCloseTo(1000 * 1.025 * NEUTRAL * 0.9, 9);
    expect(contra).toBeCloseTo(normal * 1.3 * 1.5, 9);
  });

  it("an ability's Contra-Break DMG: Break Efficiency raises it, DMG Boost does not; full DMG without the Weakness, x0.9 while not Broken", () => {
    const { b, self, foe, ctx } = setup([ally('a')]);
    b.addAura(self, 'x', (u) => u === self, [{ stat: 'breakEffect', value: 1 }, { stat: 'breakEfficiency', value: 0.5 }, { stat: 'dmgBoost', value: 3 }, { stat: 'critRate', value: 1 }, { stat: 'contraTimeBase', value: 0.15 }, { stat: 'contraBreakBase', value: 0.15 }]);
    const r = dealContraBreak(ctx, foe, 2, { label: 'x', toughness: 10 });
    expect(r.damage).toBeCloseTo(1600 * 2 * 1.5 * 2 * 1.5 * 1.3 * NEUTRAL * 0.9, 6);
    expect([r.toughnessDealt, foe.toughness]).toEqual([0, 120]);
    foe.weaknesses.push('quantum');
    expect(dealContraBreak(ctx, foe, 2, { label: 'x', toughness: 10 }).toughnessDealt).toBe(15);
    foe.broken = true;
    expect(dealContraBreak(ctx, foe, 2, { label: 'x', toughness: 10 }).damage).toBeCloseTo(r.damage / 0.9, 6);
  });

  it('counts as Break DMG and Contra-Time DMG for debuffs, and Super Break adds to it', () => {
    const { b, self, foe, ctx } = setup([ally('a')]);
    const plain = dealContraBreak(ctx, foe, 1, { label: 'x', toughness: 10 }).damage;
    b.addBuff(foe, { id: 'v', name: 'v', kind: 'debuff', modifiers: [{ stat: 'vulnerability', value: 0.2, when: { tags: ['break', 'superBreak'] } }, { stat: 'vulnerability', value: 0.3, when: { tags: ['contraTime'] } }] }, { source: self });
    expect(dealContraBreak(ctx, foe, 1, { label: 'x', toughness: 10 }).damage).toBeCloseTo(plain * 1.5, 6);
  });

  const upgrade = (b: Battle, u: UnitState) => b.addBuff(u, { id: 'up', name: 'up', kind: 'neutral', flags: [BREAK_UPGRADE_FLAG] }, { source: u });

  it('an upgraded Weakness Break: Max Toughness formula without the Type, with CRIT; delay and Break debuff stay', () => {
    const { b, self, foe } = setup([ally('a', 'fire')], line(1, { weaknesses: ['fire'], toughness: 10 }));
    upgrade(b, self);
    let hit: DamageRequest | undefined;
    b.on('damageDealt', ({ result }) => { if (result.request.tags.includes('break')) hit = result.request; });
    const av = b.timeline.avUntilTurn(foe.id);
    use(b, self, 'basic', foe);
    const e = b.events.find((x) => x.action === 'break')!;
    expect(e.damage).toBeCloseTo(1600 * 0.75 * 1.025 * 0.5, 6);
    expect(hit!.tags).toEqual(['break', 'contraTime', 'contraBreak']);
    expect(b.timeline.avUntilTurn(foe.id)).toBeGreaterThan(av);
    expect(b.getBuff(foe, 'break.burn')).toBeDefined();
  });

  it("upgraded \"X% of Break DMG\" keeps its percentage and its Max Toughness cap (Boothill's Talent); the upgrade alone leaves Super Break as it is", () => {
    const { b, self, foe } = setup([ally('a', 'physical')], line(1, { toughness: 400 }));
    foe.broken = true;
    const deal = (tags: DamageTag[]) => b.dealDamage({ source: self, target: foe, label: 'x', tags, element: 'physical', scaling: 'atk', multiplier: 1.7, maxToughnessCap: 160, toughness: 10 }).damage;
    const [brk, sup] = [deal(['break']), deal(['superBreak'])];
    expect(brk).toBeCloseTo(3767.5533 * 2 * 4.5 * 1.7 * NEUTRAL, 3);
    upgrade(b, self);
    expect(deal(['break'])).toBeCloseTo(1600 * 4.5 * 1.7 * 1.025 * NEUTRAL, 6);
    expect(deal(['superBreak'])).toBeCloseTo(sup, 9);
    expect(boothill.path).toBe('hunt'); // the kit this rule is for
  });

  it('Super Break of a character in Finality: Contra-Break is Contra-Break DMG with the same Toughness, without the Super Break multiplier', () => {
    const { b, self, foe, ctx } = setup([ally('a', 'physical')]);
    foe.broken = true;
    b.addBuff(self, { id: 'eff', name: 'eff', kind: 'buff', modifiers: [{ stat: 'breakEfficiency', value: 0.5 }, { stat: 'breakEffect', value: 1 }] }, { source: self });
    const seen: DamageRequest[] = [];
    b.on('damageDealt', ({ result }) => { seen.push(result.request); });
    const tags: DamageTag[] = ['superBreak'];
    const deal = () => b.dealDamage({ source: self, target: foe, label: 'x', tags, element: 'physical', scaling: 'atk', multiplier: 1.6, toughness: 15 });
    const before = deal();
    expect(before.damage).toBeCloseTo(3767.5533 * 1.5 * 2 * 1.6 * NEUTRAL, 2);
    setFinalityState(ctx, 'contraBreak');
    const after = deal();
    // 15 already has the Break Efficiency in it, so it is not multiplied by 1.5 again.
    expect(after.damage).toBeCloseTo(1600 * 1.5 * 2 * 1.025 * NEUTRAL, 6);
    expect(after).toMatchObject({ toughnessDealt: 0, causedBreak: false, isCrit: 'expected' });
    expect(seen[1]!.tags).toEqual(['superBreak', 'break', 'contraTime', 'contraBreak']);
    expect(tags).toEqual(['superBreak']); // the kit's own array stays as it is
    setFinalityState(ctx, 'contraTime');
    expect(deal().damage).toBeCloseTo(before.damage, 9);
    setFinalityState(ctx, undefined);
    expect(deal().damage).toBeCloseTo(before.damage, 9);
  });

  it('converted Super Break gets bonuses for Contra-Break and Break DMG, not those for Super Break DMG alone', () => {
    const { b, self, foe, ctx } = setup([ally('a', 'physical')]);
    foe.broken = true;
    setFinalityState(ctx, 'contraBreak');
    const deal = () => b.dealDamage({ source: self, target: foe, label: 'x', tags: ['superBreak'], element: 'physical', scaling: 'atk', multiplier: 1, toughness: 10 }).damage;
    const plain = deal();
    const bonus = (value: number, ...tags: DamageTag[]) => b.addBuff(foe, { id: tags.join(), name: 'v', kind: 'debuff', modifiers: [{ stat: 'vulnerability', value, when: { tags } }] }, { source: self });
    bonus(0.5, 'superBreak');
    expect(deal()).toBeCloseTo(plain, 6);
    bonus(0.2, 'break', 'superBreak');
    bonus(0.3, 'contraTime');
    expect(deal()).toBeCloseTo(plain * 1.5, 6);
  });

  it('works with a real Super Break support: Fugue adds Super Break to Contra-Break hits', () => {
    const { b, self, foe, ctx } = setup([ally('a', 'fire'), { kit: { ...fugue, policy: { chooseAction: () => ({ slot: 'basic' }), wantsUlt: () => false } }, build: build('fugue') }], line(1, { weaknesses: ['fire'] }));
    foe.broken = true;
    foe.toughness = 0;
    internals(b).performAbility(self, 'basic', foe, 'turn');
    const usual = b.log.filter((e) => e.type === 'damage' && e.tags.includes('superBreak')).length;
    b.queueFollowUp(self, { label: 'contra', tags: ['followUp'], run: () => void dealContraBreak(ctx, foe, 1, { label: 'contra', toughness: 10 }) });
    internals(b).resolveQueue();
    expect(usual).toBeGreaterThan(0);
    expect(b.log.filter((e) => e.type === 'damage' && e.tags.includes('superBreak')).length).toBe(2 * usual);
  });
});

describe('Contra-Toughness and the smaller Toughness bar', () => {
  const team = () => [tb({}, eager), ally('a', 'fire')];
  const broken = (toughness = 40) => {
    const s = setup(team(), line(1, { weaknesses: ['fire'], toughness }));
    const triggers: BattleEvents['contraBreak'][] = [];
    s.b.on('contraBreak', (e) => triggers.push(e));
    s.b.setContraToughness(s.foe, { stacks: Infinity, sourceId: s.self.id });
    return { ...s, triggers };
  };

  it('fills only while the enemy is Broken, not with the breaking hit, and triggers again and again', () => {
    const { b, mate, foe, triggers, self } = broken();
    for (let i = 0; i < 4; i++) use(b, mate, 'basic', foe);
    expect([foe.broken, foe.contraToughness!.amount]).toEqual([true, 0]);
    const av = b.timeline.avUntilTurn(foe.id);
    const debuffs = foe.buffs.length;
    for (let i = 0; i < 8; i++) use(b, mate, 'basic', foe);
    expect(triggers.length).toBe(2);
    expect(triggers[0]).toMatchObject({ target: foe, by: mate, leader: self });
    // The Leader's DMG: 1600 x (0.5 + 40 / 40) x CRIT x the Trailblazer's own 15% base bonus.
    const crit = 1 + (0.05 + 0.187) * (0.5 + 0.133);
    expect(triggers[0]!.result.damage).toBeCloseTo(1600 * 1.5 * crit * 1.15 * 0.5 * 0.8, 6);
    // No delay, no Break debuff, no second Weakness Break.
    expect(b.timeline.avUntilTurn(foe.id)).toBeCloseTo(av, 9);
    expect(foe.buffs.length).toBe(debuffs);
    expect(b.events.filter((e) => e.label === 'Contra-Break' && e.actorId === self.id).length).toBe(2);
  });

  it('stacks run out, and the multiplier bonus only counts for the trigger', () => {
    const { b, mate, foe, triggers, self } = broken();
    b.setContraToughness(foe, { stacks: 1, sourceId: self.id, multiplierBonus: 0.5 });
    for (let i = 0; i < 12; i++) use(b, mate, 'basic', foe);
    expect(triggers.length).toBe(1);
    expect(triggers[0]!.result.breakdown!.base).toBeCloseTo(1600 * 1.5 * 1.5, 9);
  });

  it('"recoverable Max Toughness -50%": the bar is smaller after the recovery and fills faster, the formulas keep the full value', () => {
    const { b, self, mate, foe, triggers } = broken();
    b.addBuff(foe, { id: 'dream', name: 'dream', kind: 'debuff', modifiers: [{ stat: 'recoveredToughness', value: -0.5 }] }, { source: self });
    for (let i = 0; i < 4 + 4; i++) use(b, mate, 'basic', foe);
    expect(triggers.length).toBe(1); // still against the full 40 in the first Break
    use(b, mate, 'basic', foe);
    expect(foe.contraToughness!.amount).toBe(10);
    turn(b, foe);
    expect([foe.broken, foe.toughness, foe.toughnessBar, foe.maxToughness, foe.contraToughness!.amount]).toEqual([false, 20, 20, 40, 0]);
    for (let i = 0; i < 2 + 2; i++) use(b, mate, 'basic', foe);
    expect(triggers.length).toBe(2);
    expect(triggers[1]!.result.breakdown!.base).toBeCloseTo(1600 * 1.5, 9);
  });
});

describe('Trailblazer (Finality)', () => {
  const TBASIC = 'Splitting of a Second';
  const TALENT = 'Frozen Time';

  it('Basic ATK: Contra-Time DMG with the 15% base bonus, before Finality Chorus too', () => {
    const { b, self, foe } = setup([tb()]);
    const n = b.log.length;
    use(b, self, 'basic', foe);
    const [hit] = hitsSince(b, n, TBASIC);
    expect(hit!.tags).toEqual(['basic', 'contraTime']);
    const crit = 1 + (0.05 + 0.187) * (0.5 + 0.133);
    expect(hit!.damage).toBeCloseTo(trailblazerFinality.baseStats.atk * crit * 1.15 * 0.5 * 0.8 * 0.9, 6);
  });

  it('Talent: 1 Weakness per attack, the Types of the team first, before the hit lands, each for 3 turns', () => {
    const { b, self, foe } = setup([tb(), ally('a', 'fire'), ally('b', 'ice')]);
    for (let i = 0; i < 3; i++) use(b, self, 'basic', foe);
    expect([...foe.weaknesses].sort()).toEqual(['fire', 'ice', 'wind']);
    use(b, self, 'basic', foe);
    expect(weaknessCount(foe)).toBe(4);
    expect(foe.buffs.filter((x) => x.def.id.startsWith('trailblazer-finality.weakness')).every((x) => x.remaining === 3)).toBe(true);
    for (let i = 0; i < 3; i++) turn(b, foe);
    expect(weaknessCount(foe)).toBe(0);
  });

  it('Talent: with all 7 Weaknesses the attack still works and refreshes one', () => {
    const { b, self, foe } = setup([tb()]);
    for (let i = 0; i < 9; i++) use(b, self, 'basic', foe);
    expect(weaknessCount(foe)).toBe(7);
  });

  it('Charge: 1 per action, 1 more for a Basic ATK with A6, and it waits for a Finality state', () => {
    const { b, self, mate, foe, actions } = setup([tb({ traces: only('a6') }, eager), ally('a')]);
    use(b, self, 'skill', mate);
    expect(self.data[CHARGE]).toBe(1);
    for (let i = 0; i < 5; i++) use(b, self, 'basic', foe);
    expect(self.data[CHARGE]).toBe(11);
    expect(actions.some((a) => a.kind === 'followUp')).toBe(false);
    startChorus(b, self); // the Finality Skill is no action: still 11 (lee 2026-12-25)
    expect(actions.filter((a) => a.kind === 'followUp').length).toBe(1);
    use(b, self, 'skill', mate);
    expect(actions.filter((a) => a.kind === 'followUp').length).toBe(2);
    expect(self.data[CHARGE]).toBe(0); // the Follow-Up ATKs give none (lee 2026-12-25)
  });

  it('state: Contra-Time in Finality Chorus, Contra-Break as soon as the Harbinger is in it, nothing outside', () => {
    const { b, self, units } = setup([tb({}, eager), ally('a'), inState('c', 'contraBreak')]);
    use(b, self, 'skill', units[2]);
    expect(finalityState(self)).toBeUndefined();
    startChorus(b, self);
    expect(finalityState(self)).toBe('contraBreak');
    use(b, self, 'skill', units[1]);
    expect(finalityState(self)).toBe('contraTime');
    use(b, self, 'skill', units[2]);
    expect(finalityState(self)).toBe('contraBreak');
    self.data.ready = false;
    b.run();
    expect(finalityState(self)).toBeUndefined();
  });

  it('Skill: only the newest target is the Harbinger; +40% DMG or Break Effect by the state of the Trailblazer', () => {
    const { b, self, units, ctx } = setup([tb({}, eager), ally('a'), inState('c', 'contraBreak')]);
    const [, a, c] = units as [UnitState, UnitState, UnitState];
    use(b, self, 'skill', a);
    expect([stat(b, a, 'critRate'), stat(b, a, 'dmgBoost'), stat(b, a, 'breakEffect')]).toEqual([expect.closeTo(0.25, 9), 0, 0]);
    startChorus(b, self);
    expect([stat(b, a, 'dmgBoost'), stat(b, a, 'breakEffect')]).toEqual([0.4, 0]);
    use(b, self, 'skill', c);
    expect(harbingerOf(ctx)).toBe(c);
    expect(b.getBuff(a, HARBINGER)).toBeUndefined();
    expect([stat(b, c, 'dmgBoost'), stat(b, c, 'breakEffect')]).toEqual([0, 0.4]);
  });

  it('Follow-Up ATK in Contra-Time: 200% to all, 100% more with 3 Weaknesses; A2 +100% DMG only while it lasts', () => {
    const { b, self, foes } = setup([tb({ traces: only('a2') }, eager), ally('a', 'wind')], line(2));
    weak(b, foes[0]!, 3);
    startChorus(b, self);
    self.data[CHARGE] = 5;
    const n = b.log.length;
    use(b, self, 'skill', self);
    const hits = hitsSince(b, n, TALENT);
    expect(hits.map((h) => h.targetId)).toEqual(['e0', 'e1', 'e0']);
    expect(hits.map((h) => h.breakdown!.base / trailblazerFinality.baseStats.atk)).toEqual([expect.closeTo(2, 9), expect.closeTo(2, 9), expect.closeTo(1, 9)]);
    // A2's 100% and the 40% of being the own Harbinger.
    expect(hits[0]!.breakdown!.dmgBoostMult).toBeCloseTo(2.4, 9);
    expect(hits[0]!.tags).toEqual(['followUp', 'contraTime']);
    expect(stat(b, self, 'dmgBoost')).toBeCloseTo(0.4, 9);
  });

  it('Follow-Up ATK and Ultimate in Contra-Break: 300% / 100% / 200% by Toughness, A2 is Break Effect', () => {
    const { b, self, foe, units } = setup([tb({ traces: only('a2') }, eager), inState('c', 'contraBreak')]);
    weak(b, foe, 3);
    use(b, self, 'skill', units[1]);
    startChorus(b, self);
    self.data[CHARGE] = 5;
    const n = b.log.length;
    use(b, self, 'ult');
    const [u, first, extra] = hitsSince(b, n, NAME);
    expect(u!.breakdown).toMatchObject({ base: 1600 * 2 * 2, breakEffectMult: 1, dmgBoostMult: 1 });
    expect(first!.breakdown).toMatchObject({ base: expect.closeTo(1600 * 3 * 2, 6), breakEffectMult: 2 });
    expect(extra!.breakdown!.base).toBeCloseTo(1600 * 0.5, 6);
    expect(b.events.filter((e) => e.action === 'followup').length).toBe(1);
  });

  it('Ultimate: 100 fixed Finality Energy; E1: 10% more Contra-Time DMG taken for 3 turns, for this Ultimate too', () => {
    const { b, self, foe } = setup([tb({ eidolon: 1 }, eager)]);
    const n = b.log.length;
    use(b, self, 'ult');
    // The rule adds 100 more: the new Wind Weakness is hit.
    expect(b.finalityEnergy).toBe(200);
    expect(b.getBuff(foe, E1_VULN)!.remaining).toBe(3);
    expect(hitsSince(b, n, 'Blaze')[0]!.breakdown!.vulnMult).toBeCloseTo(1.1, 9);
    expect(stat(b, foe, 'vulnerability', 'basic')).toBe(0);
  });

  it('Finality Skill: +10% SPD for the Trailblazer and the Harbinger, 10 / 15 / 25% more Contra-Time DMG taken by Weakness count', () => {
    const { b, self, mate, foe, units } = setup([tb({}, eager), ally('a'), ally('b')]);
    use(b, self, 'skill', mate);
    const before = units.map((u) => b.total(u, 'spd'));
    const taken = () => stat(b, foe, 'vulnerability', 'contraTime');
    weak(b, foe, 7);
    expect(taken()).toBe(0);
    startChorus(b, self);
    expect(units.map((u, i) => b.total(u, 'spd') - before[i]!)).toEqual([expect.closeTo(10.6, 9), expect.closeTo(0.1, 9), 0]);
    expect([2, 3, 4, 5, 6, 7].map((n) => (weak(b, foe, n), taken()))).toEqual([0, 0.1, 0.1, 0.15, 0.15, 0.25]);
    expect(stat(b, foe, 'vulnerability', 'basic')).toBe(0);
  });

  it('A4: 25 fixed Finality Energy per attack in a Finality state, 4 times per Finality Chorus', () => {
    const { b, self, foe } = setup([tb({ traces: only('a4') }, eager)]);
    startChorus(b, self);
    for (let i = 0; i < 4; i++) use(b, self, 'basic', foe);
    self.data[CHARGE] = 0;
    use(b, self, 'basic', foe);
    expect(b.finalityEnergy).toBe(100);
  });

  it('E2: CRIT Rate +20% and CRIT DMG +50% in a Finality state; E4: 15% Contra-Time DMG Boost for hitting 2 Weaknesses', () => {
    const { b, self, foe } = setup([tb({ eidolon: 4 }, eager)]);
    const crit = () => [stat(b, self, 'critRate'), stat(b, self, 'critDmg')];
    const [cr, cd] = crit() as [number, number];
    use(b, self, 'basic', foe);
    expect(b.getBuff(self, E4_BOOST)).toBeUndefined();
    use(b, self, 'basic', foe);
    expect(b.getBuff(self, E4_BOOST)!.remaining).toBe(3);
    startChorus(b, self);
    expect(crit()).toEqual([expect.closeTo(cr + 0.2, 9), expect.closeTo(cd + 0.5, 9)]);
  });

  it('E6: enemies with 3 Weaknesses receive 100% more CRIT DMG during the Follow-Up ATK only', () => {
    const { b, self, foes } = setup([tb({ eidolon: 6 }, eager)], line(2));
    weak(b, foes[0]!, 3);
    startChorus(b, self);
    self.data[CHARGE] = 5;
    const n = b.log.length;
    use(b, self, 'skill', self);
    const hits = hitsSince(b, n, TALENT);
    const [cr, cd] = [stat(b, self, 'critRate'), stat(b, self, 'critDmg')];
    expect(hits[0]!.breakdown!.critMult).toBeCloseTo(1 + cr * (cd + 1), 9);
    expect(hits[1]!.breakdown!.critMult).toBeCloseTo(1 + cr * cd, 9);
    expect(foes.every((f) => stat(b, f, 'critDmgTaken') === 0)).toBe(true);
  });

  it('auto-play: one Skill for the Harbinger, then Basic ATKs; the Finality Skill waits for the Harbinger', () => {
    const { b, self, units, actions } = setup([tb({ technique: true }, { policy: trailblazerFinality.policy }), ally('weaker'), ally('stronger', 'fire', 2000)], line(1, { weaknesses: ['fire'] }));
    b.gainFinalityEnergy(self, 1000, { fixed: true });
    internals(b).resolveQueue();
    expect(b.finalityChorus).toBe(false);
    b.run();
    const mine = actions.filter((a) => a.unit === self);
    expect(mine.slice(0, 2).map((a) => a.slot)).toEqual(['skill', 'finalitySkill']);
    expect(mine.filter((a) => a.slot === 'skill').map((a) => a.targets[0])).toEqual([units[2]]);
    expect(mine.filter((a) => a.slot === 'basic').length).toBeGreaterThan(5);
    expect(mine.filter((a) => a.kind === 'followUp').length).toBeGreaterThan(0);
  });

  it('auto-play next to Firefly • Afterflare: the Skill whenever there is a Skill Point', () => {
    const { self, actions, b } = setup([tb({}, { policy: trailblazerFinality.policy }), { kit: fireflyAfterflare, build: build('firefly-afterflare') }]);
    b.run();
    const mine = actions.filter((a) => a.unit === self && a.kind === 'turn').map((a) => a.slot);
    expect(mine.filter((s) => s === 'skill').length).toBeGreaterThan(2);
  });

  it('E4 already counts for the attack that gives it', () => {
    const { b, self, foe } = setup([tb({ eidolon: 4 })]);
    weak(b, foe, 1);
    const n = b.log.length;
    use(b, self, 'basic', foe);
    expect(hitsSince(b, n)[0]!.breakdown!.contraBoostMult).toBeCloseTo(1.15, 9);
  });

  const NAME = 'Trailblazer (Finality)';
});
