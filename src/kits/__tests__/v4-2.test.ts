/**
 * HSR 4.2 content: Silver Wolf LV.999, Evanescia, Trailblazer (Elation) and their 3 light cones, and the engine additions
 * (docs/ENGINE.md 5za).
 */
import { describe, expect, it } from 'vitest';
import type { BattleEvents, CharacterBuild, CharacterKit, DamageBreakdown, DamageLogEntry, DamageTag, EnemyDef, LightConeDef, StatKey, UnitState } from '../../core/types';
import { punchlineMultiplier } from '../../core/damage';
import { Battle, type EnemyInput, type TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { FOX_VULN, MASTER_FOX, evanescia } from '../characters/evanescia';
import { ABSOLUTE_WEAKNESS, BOX_CHANCE, GODMODE, LOOT_BOX, MMR, USES, critSplit, giftWeights, hiddenMmr, silverWolfLv999 } from '../characters/silverwolf-lv999';
import { sparxie } from '../characters/sparxie';
import { E1_STACKS, E2_ELATION, E4_VULN, E6_CRIT, LAUGHTER, NEXT_SKILL, ULT_CRIT, trailblazerElation } from '../characters/trailblazer-elation';
import { V4_2_CHARACTERS } from '../characters/v4-2';
import { yaoGuang } from '../characters/yaoguang';
import { certifiedBanger, isCertifiedBanger } from '../elation';
import { extendBuffs } from '../helpers';
import { CHARACTERS } from '../index';
import { LIGHT_CONES } from '../lightcones';
import { DAYDREAM, elationBrimmingWithBlessings, sneering, tomorrowTogether, untilTheFlowersBloomAgain, welcomeToTheCosmicCity } from '../lightcones/elation';
import { defaultPolicy } from '../runtime';

const NO_TRACES = { a2: false, a4: false, a6: false };
const only = (t: 'a2' | 'a4' | 'a6') => ({ ...NO_TRACES, [t]: true });
const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), technique: false, traces: NO_TRACES, ...extra });
const sleepy = (o: Partial<EnemyDef> = {}) => dummyEnemy({ id: 'dummy', rank: 'elite', baseStats: { hp: 1e9, atk: 500, spd: 1 }, ...o });
const withHp = (id: string, hp: number, respawn = false): EnemyInput => ({ id, respawn, def: sleepy({ baseStats: { hp, atk: 500, spd: 1 } }) });
const line = (n: number): EnemyInput[] => Array.from({ length: n }, (_, i) => withHp(`e${i}`, 1e9));
type Internals = { resolveQueue(): void; takeTurn(u: UnitState, extra: boolean): void; performAbility(u: UnitState, slot: string, t: UnitState | undefined, kind: string): void };
const internals = (b: Battle) => b as unknown as Internals;
const turn = (b: Battle, u: UnitState) => {
  internals(b).takeTurn(u, false);
  internals(b).resolveQueue();
};
const use = (b: Battle, u: UnitState, slot: string, target?: UnitState, kind = slot === 'ult' ? 'ult' : 'turn') => {
  internals(b).performAbility(u, slot, target, kind);
  internals(b).resolveQueue();
};
const member = (kit: CharacterKit, extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: { ...kit, policy: { ...(kit.policy ?? defaultPolicy), wantsUlt: () => false } }, build: build(kit.id, extra) });
const withLc = (m: TeamMemberInput, lc: LightConeDef, s: 1 | 2 | 3 | 4 | 5 = 1): TeamMemberInput => ({ ...m, build: { ...m.build, lightCone: { id: lc.id, superimposition: s } }, lightCone: lc });
const ally = (id: string, atk = 1000): TeamMemberInput => {
  const k = simpleKit({ id, spd: 1, atk, maxEnergy: 1e6, basic: { dmg: 1, toughness: 10 } });
  return { kit: { ...k, policy: { chooseAction: () => ({ slot: 'basic' }), wantsUlt: () => false } }, build: build(id) };
};
/** `random`: decides every roll of the fight. */
function setup(team: TeamMemberInput[], foes: EnemyInput[] = line(1), random?: () => number) {
  const b = new Battle({ maxAv: 1000 });
  if (random) Object.assign(b, { random }); // private in TypeScript
  const units = team.map((m) => b.addCharacter(m));
  const enemies = foes.map((e) => b.addEnemy(e));
  const actions: BattleEvents['beforeAction'][] = [];
  const attacks: string[] = [];
  b.on('beforeAction', (e) => actions.push(e));
  b.on('afterAttack', (e) => attacks.push(e.label));
  b.start(team);
  const aha = b.units.find((u) => u.defId === 'aha')!;
  return { b, units, self: units[0]!, mate: units[1]!, foes: enemies, foe: enemies[0]!, actions, attacks, aha };
}
type Hit = DamageLogEntry & { breakdown: DamageBreakdown };
const entriesSince = (b: Battle, n: number) => b.log.slice(n).filter((e): e is DamageLogEntry => e.type === 'damage');
const hitsSince = (b: Battle, n: number, text = '') => entriesSince(b, n).filter((e): e is Hit => !!e.breakdown && e.label.includes(text));
const sum = (n: number[]) => n.reduce((a, x) => a + x, 0);
const stat = (b: Battle, u: UnitState, s: StatKey | 'atk' | 'spd', tag?: DamageTag) =>
  s === 'atk' || s === 'spd' ? b.total(u, s) : b.getStat(u, s, tag && { attacker: u, target: u, element: 'physical', tags: [tag] });
const LEVEL = 7535.107;
/** Total Elation multiplier of some hits (0.4 = "40% Elation DMG"). */
const elationMult = (hits: Hit[]) => sum(hits.map((h) => h.breakdown.base)) / LEVEL;
const loseBanger = (b: Battle, u: UnitState) => {
  for (const x of u.buffs.filter(isCertifiedBanger)) b.removeBuff(u, x.def.id);
};

describe('registry', () => {
  it('has the 3 characters and 3 light cones of 4.2', () => {
    expect(V4_2_CHARACTERS.map((k) => k.id).sort()).toEqual(['evanescia', 'silverwolf-lv999']);
    for (const k of [...V4_2_CHARACTERS, trailblazerElation]) expect(CHARACTERS[k.id]).toBe(k);
    expect(Object.values(LIGHT_CONES).filter((l) => l.meta?.releasedIn === '4.2').length).toBe(3);
    expect(LIGHT_CONES[silverWolfLv999.signatureLightCone!]).toBe(welcomeToTheCosmicCity);
    expect(LIGHT_CONES[evanescia.signatureLightCone!]).toBe(untilTheFlowersBloomAgain);
    expect(trailblazerElation.defaultEidolon).toBe(6);
  });
});

describe('engine additions', () => {
  it('queueElationSkill: one Elation Skill with a fixed Punchline and no Aha Instant around it', () => {
    const { b, self, actions } = setup([member(yaoGuang), member(sparxie)]);
    const instants: string[] = [];
    b.on('ahaInstantStart', () => instants.push('start'));
    b.on('ahaInstantEnd', () => instants.push('end'));
    b.gainPunchline(10);
    const banger = certifiedBanger(self);
    const n = b.log.length;
    actions.length = 0;
    b.queueElationSkill(self, { fixedPunchline: 60 });
    internals(b).resolveQueue();
    expect(actions.map((a) => [a.unit.id, a.slot])).toEqual([['yaoguang', 'elationSkill']]);
    expect(hitsSince(b, n, 'Let Thy Fortune')[0]!.breakdown.punchlineMult).toBeCloseTo(2, 12);
    expect(b.punchline).toBe(12);
    expect(certifiedBanger(self)).toBe(banger);
    expect(instants).toEqual([]);
    expect(b.fixedPunchline).toBeUndefined();
  });

  it('without a fixed amount it takes the Punchline of the team, and leaves it there', () => {
    const { b, self } = setup([member(yaoGuang)]);
    b.gainPunchline(59);
    const n = b.log.length;
    b.queueElationSkill(self);
    internals(b).resolveQueue();
    expect(hitsSince(b, n, 'Let Thy Fortune')[0]!.breakdown.punchlineMult).toBeCloseTo(2, 12);
    expect(b.punchline).toBe(60);
  });

  it('it waits for new enemies, a unit without Elation Skill queues nothing, and Sneering does not react', () => {
    const { b, self, mate, actions } = setup([withLc(member(yaoGuang), sneering), ally('a')], [withHp('e', 100)]);
    b.dealDamage({ source: mate, target: b.enemies(self)[0]!, label: 'kill', tags: ['basic'], element: 'fire', scaling: 'atk', multiplier: 100 });
    actions.length = 0;
    b.queueElationSkill(self, { fixedPunchline: 20 });
    b.queueElationSkill(mate);
    internals(b).resolveQueue();
    expect(actions).toEqual([]);
    b.addEnemy(withHp('new', 1e9));
    const n = b.log.length;
    internals(b).resolveQueue();
    expect(actions.map((a) => a.slot)).toEqual(['elationSkill']);
    expect(hitsSince(b, n, 'Let Thy Fortune')[0]!.breakdown.elationMult).toBeCloseTo(1 + 0.1, 9);
  });

  it('endless respawns cannot pay for Ultimates forever: E6 Evanescia against 5 weak mobs that come back', () => {
    const b = new Battle({ maxAv: 100 });
    b.addCharacter({ kit: evanescia, build: build('evanescia', { eidolon: 6, traces: { a2: true, a4: true, a6: true }, relicStats: { energyRegen: 0.3 } }) });
    for (let i = 0; i < 5; i++) b.addEnemy(withHp(`mob${i}`, 1000, true));
    b.run();
    const actions = b.log.filter((l) => l.type === 'action').length;
    expect(actions).toBeGreaterThan(40); // it did chain
    expect(actions).toBeLessThan(400);
    expect(b.timeline.av).toBeGreaterThan(50); // and the fight went on
  });

  it('extendBuffs: only buffs that count down on their own holder', () => {
    const { b, self, mate } = setup([ally('a'), ally('b')]);
    b.addBuff(self, { id: 'own', name: '', kind: 'buff', duration: 2 }, { source: mate });
    b.addBuff(self, { id: 'start', name: '', kind: 'buff', duration: 2, tick: 'holderTurnStart' }, { source: mate });
    b.addBuff(self, { id: 'zone', name: '', kind: 'buff', duration: 2, tick: 'sourceTurnStart' }, { source: mate });
    b.addBuff(self, { id: 'bad', name: '', kind: 'debuff', duration: 2 }, { source: mate });
    b.addBuff(self, { id: 'ever', name: '', kind: 'buff' }, { source: mate });
    extendBuffs(self);
    expect(self.buffs.map((x) => x.remaining)).toEqual([3, 3, 2, 2, undefined]);
  });
});

describe('Silver Wolf LV.999', () => {
  const sw = (extra: Partial<CharacterBuild> = {}) => member(silverWolfLv999, extra);
  /** Puts her into Godmode with `mmr` Hidden MMR held before the Ultimate (it is not paid here). */
  const godmode = (b: Battle, self: UnitState, mmr = 0) => {
    self.resources[MMR] = mmr;
    internals(b).performAbility(self, 'ult', self, 'ult');
  };

  it('Hidden MMR: as much as the Punchline the team gains, at most 300, and never less when Punchline is used up', () => {
    const { b, self, aha } = setup([sw(), member(yaoGuang)]);
    expect(hiddenMmr(self)).toBe(2);
    b.gainPunchline(30, b.units[1]);
    expect(hiddenMmr(self)).toBe(32);
    turn(b, aha); // Pro-Gamer Move +15, then 1 Punchline per Elation character again
    expect(hiddenMmr(self)).toBe(32 + 15 + 2);
    b.gainPunchline(1000);
    expect(hiddenMmr(self)).toBe(300);
  });

  it('critSplit: CRIT Rate up to 100%, the rest is CRIT DMG', () => {
    expect(critSplit(100, 0.5, 0.004, 0.008)).toEqual({ critRate: 0.4, critDmg: 0 });
    const over = critSplit(200, 0.5, 0.004, 0.008);
    expect(over.critRate).toBeCloseTo(0.5, 12);
    expect(over.critDmg).toBeCloseTo(75 * 0.008, 12);
    expect(critSplit(50, 1.2, 0.004, 0.008)).toEqual({ critRate: 0, critDmg: 0.4 });
  });

  it('her CRIT stats follow the Hidden MMR she holds', () => {
    const { b, self } = setup([sw()]);
    self.resources[MMR] = 0;
    const [rate, dmg] = [stat(b, self, 'critRate'), stat(b, self, 'critDmg')];
    self.resources[MMR] = 300;
    expect(stat(b, self, 'critRate')).toBeCloseTo(1, 9);
    expect(stat(b, self, 'critDmg')).toBeCloseTo(dmg + (300 - (1 - rate) / 0.004) * 0.008, 9);
  });

  it('Basic ATK and Skill: ATK damage, and 40% Elation DMG while she holds Certified Banger', () => {
    const { b, self } = setup([sw()], line(2));
    let n = b.log.length;
    use(b, self, 'skill');
    expect(hitsSince(b, n, '(Elation)').length).toBe(2);
    expect(elationMult(hitsSince(b, n, '(Elation)'))).toBeCloseTo(0.8, 6);
    expect(sum(hitsSince(b, n).filter((h) => !h.label.includes('(Elation)')).map((h) => h.breakdown.base)) / stat(b, self, 'atk')).toBeCloseTo(3.2, 9);
    expect(b.punchline).toBe(6);
    loseBanger(b, self);
    n = b.log.length;
    use(b, self, 'basic', b.enemies(self)[0]);
    expect(hitsSince(b, n).length).toBe(1);
  });

  it('the Ultimate costs 60, enters Godmode and advances her; A6 gives 20 back', () => {
    const kit = { ...silverWolfLv999, policy: { ...silverWolfLv999.policy!, chooseAction: () => ({ slot: 'basic' as const }) } };
    const { b, self } = setup([{ kit, build: build(kit.id, { traces: only('a6') }) }]);
    expect(b.getBuff(self, GODMODE)).toBeUndefined();
    b.gainPunchline(69);
    expect(hiddenMmr(self)).toBe(70);
    internals(b).resolveQueue();
    expect(b.getBuff(self, GODMODE)).toBeDefined();
    expect(hiddenMmr(self)).toBe(70 - 60 + 20);
    expect(b.timeline.avUntilTurn(self.id)).toBeCloseTo(0, 9);
    // No second Ultimate inside Godmode.
    b.gainPunchline(200);
    internals(b).resolveQueue();
    expect(hiddenMmr(self)).toBe(230);
  });

  it('Enhanced Basic ATK: 100 bounces of 240% ATK, 3 Loot Boxes and a Final Hit; no Skill Point', () => {
    const { b, self } = setup([sw()], line(2), () => 0.99);
    godmode(b, self);
    loseBanger(b, self);
    const [n, sp] = [b.log.length, b.sp];
    use(b, self, 'enhancedBasic');
    const stage = hitsSince(b, n, 'Bonus Stage');
    expect(stage.length).toBe(102);
    expect(sum(stage.map((h) => h.breakdown.base)) / stat(b, self, 'atk')).toBeCloseTo(3.4, 9);
    const order = entriesSince(b, n).filter((e) => !e.label.includes('True DMG'));
    // rng 0.99 = the Big Flipping Sword every time: 5 hits on each of the 2 enemies.
    expect(order.findIndex((e) => e.label === LOOT_BOX)).toBe(34);
    expect(order.slice(44, 78).every((e) => e.label.includes('Bonus Stage'))).toBe(true);
    expect(order[78]!.label).toBe(LOOT_BOX);
    expect(entriesSince(b, n).filter((e) => e.label.includes('True DMG')).length).toBe(3);
    expect(elationMult(hitsSince(b, n, 'Loot Box'))).toBeCloseTo(3 * 0.9, 6);
    expect(b.sp).toBe(sp);
    expect(self.data[USES]).toBe(2);
  });

  it('with Certified Banger the Enhanced Basic ATK is Elation DMG at the same multiplier, +15% per 60 Hidden MMR (at most 2)', () => {
    const { b, self } = setup([sw()], line(1), () => 0.99);
    godmode(b, self, 60);
    let n = b.log.length;
    use(b, self, 'enhancedBasic');
    expect(elationMult(hitsSince(b, n, 'Bonus Stage'))).toBeCloseTo(3.4, 6);
    expect(hitsSince(b, n).every((h) => Math.abs(h.breakdown.finalMult! - 1.15) < 1e-9)).toBe(true);
    self.resources[MMR] = 290;
    n = b.log.length;
    use(b, self, 'enhancedBasic');
    expect(hitsSince(b, n)[0]!.breakdown.finalMult).toBeCloseTo(1.3, 9);
  });

  it('after 3 uses Godmode ends and Hidden MMR is gone; E1 keeps 20% and the Zone gives +20% DMG taken', () => {
    for (const eidolon of [0, 1] as const) {
      const { b, self, foe } = setup([sw({ eidolon })], line(1), () => 0.99);
      godmode(b, self, 100);
      expect(stat(b, foe, 'vulnerability')).toBeCloseTo(eidolon ? 0.2 : 0, 12);
      for (let i = 0; i < 2; i++) turn(b, self);
      expect(b.getBuff(self, GODMODE)).toBeDefined();
      turn(b, self);
      expect(b.getBuff(self, GODMODE)).toBeUndefined();
      expect(hiddenMmr(self)).toBeCloseTo(eidolon ? 20 : 0, 9);
      expect(stat(b, foe, 'vulnerability')).toBe(0);
    }
  });

  it('Loot Box effects: 2 Skill Points, 3 Punchline or True DMG of 20% on the enemy with the most HP', () => {
    expect(giftWeights(0, 5, 0, 300)).toEqual({ sword: 1, eggs: 2, bean: 2 });
    expect(giftWeights(5, 5, 300, 300)).toEqual({ sword: 1, eggs: 0, bean: 0 });
    const { b, self, mate, foes, attacks } = setup([sw(), ally('a')], [withHp('small', 1e8), withHp('big', 1e9)], () => 0.99);
    godmode(b, self);
    const n = b.log.length;
    attacks.length = 0;
    b.gainSP(-1, mate);
    internals(b).resolveQueue();
    const box = hitsSince(b, n, 'Loot Box');
    const sword = entriesSince(b, n).find((e) => e.label.includes('True DMG'))!;
    expect(box.length).toBe(2);
    expect(elationMult(box)).toBeCloseTo(0.9, 6);
    expect(sword.targetId).toBe(foes[1]!.id);
    expect(sword.damage).toBeCloseTo(0.2 * sum(box.map((h) => h.damage)), 6);
    expect(attacks).toEqual([]); // not an attack

    const eggs = setup([sw(), ally('a')], line(1), () => 0);
    godmode(eggs.b, eggs.self);
    eggs.b.gainSP(-1, eggs.mate);
    const sp = eggs.b.sp;
    internals(eggs.b).resolveQueue();
    expect(eggs.b.sp).toBe(sp + 2);

    const bean = setup([sw(), ally('a')], line(1), () => 0.6);
    godmode(bean.b, bean.self);
    bean.b.gainSP(-1, bean.mate);
    const p = bean.b.punchline;
    internals(bean.b).resolveQueue();
    expect(bean.b.punchline).toBe(p + 3);
  });

  it('Loot Boxes need Godmode and Certified Banger; the chance falls to 20% of itself and Honkai-DMG Demo resets it', () => {
    let roll = 0.5;
    const { b, self, mate, aha } = setup([sw(), ally('a')], line(1), () => roll);
    const boxes = (sp: number) => {
      const n = b.log.length;
      b.gainSP(-sp, mate);
      internals(b).resolveQueue();
      return hitsSince(b, n, 'Loot Box').length;
    };
    b.gainSP(5);
    expect(boxes(1)).toBe(0);
    godmode(b, self);
    expect(boxes(2)).toBe(1); // 100%, then 20%: 0.5 misses
    expect(self.data[BOX_CHANCE]).toBeCloseTo(0.2, 12);
    roll = 0.1;
    expect(boxes(1)).toBe(1);
    expect(self.data[BOX_CHANCE]).toBeCloseTo(0.04, 12);
    const n = b.log.length;
    turn(b, aha);
    expect(elationMult(hitsSince(b, n, 'Honkai-DMG Demo'))).toBeCloseTo(6 * 0.9, 6);
    expect(self.data[BOX_CHANCE]).toBe(1);
    loseBanger(b, self);
    b.gainSP(5);
    expect(boxes(1)).toBe(0);
  });

  it('an empty field stops the Bonus Stage: the rest comes in an extra turn against the next enemy, as the same use', () => {
    const { b, self, actions } = setup([sw()], [withHp('mob', 4_000, true)], () => 0.99);
    godmode(b, self);
    const n = b.log.length;
    actions.length = 0;
    const duration = self.buffs.find(isCertifiedBanger)!.remaining!;
    use(b, self, 'enhancedBasic');
    expect(actions.length).toBeGreaterThan(1);
    expect(actions.map((a) => a.slot)).toEqual(['enhancedBasic', ...actions.slice(1).map(() => undefined)]);
    // Overkill hits count too: nothing of the 100 bounces and the Final Hit is lost or played twice.
    const bounces = entriesSince(b, n).filter((e) => e.label.includes('Bonus Stage'));
    expect(bounces.length).toBe(101);
    expect(self.data[USES]).toBe(2);
    // All buffs on her last 1 turn longer, once until her next real turn.
    expect(self.buffs.find(isCertifiedBanger)!.remaining).toBe(duration + 1);
  });

  it('the extra turn of a stopped Bonus Stage: a full Ultimate of a teammate waits until it is over', () => {
    let ready = false;
    const m = ally('mate');
    const waiting = { ...m, kit: { ...m.kit, policy: { ...defaultPolicy, wantsUlt: () => ready } } };
    const { b, self, mate, actions } = setup([sw(), waiting], [withHp('mob', 4_000, true)], () => 0.99);
    godmode(b, self);
    actions.length = 0;
    b.on('extraTurnStart', () => {
      ready = true;
      mate.energy = 1e6;
    });
    use(b, self, 'enhancedBasic');
    // Every part of the stage comes first; the Ultimate has to wait for the last extra turn.
    const order = actions.filter((a) => a.unit.id === self.id || a.slot === 'ult').map((a) => (a.slot === 'ult' ? 'ult' : 'stage'));
    expect(order.length).toBeGreaterThan(2);
    expect(order.indexOf('ult')).toBe(order.length - 1);
  });

  it('A2: Elation from SPD, whole points above 160', () => {
    const at = (spd: number) => {
      const { b, self } = setup([sw({ traces: only('a2'), relicStats: { spdFlat: spd - 119 } })]);
      expect(stat(b, self, 'spd')).toBeCloseTo(spd, 9);
      return stat(b, self, 'elation') - 0.1;
    };
    expect(at(159)).toBeCloseTo(0, 9);
    expect(at(160)).toBeCloseTo(0.5, 9);
    expect(at(170.9)).toBeCloseTo(0.7, 9);
    expect(at(300)).toBeCloseTo(2.5, 9);
  });

  it('A4: 20 / 40 more Hidden MMR at 20 / 40 Punchline taken into account, also with a fixed amount', () => {
    for (const [punchline, more] of [[19, 0], [20, 20], [40, 40]] as const) {
      const { b, self } = setup([sw({ traces: only('a4') })]);
      const before = hiddenMmr(self);
      b.queueElationSkill(self, { fixedPunchline: punchline });
      internals(b).resolveQueue();
      expect(hiddenMmr(self) - before).toBe(15 + more);
    }
  });

  it('E2: an extra turn and another use at 120 and 240 Hidden MMR of the same Godmode', () => {
    const { b, self, actions } = setup([sw({ eidolon: 2 })], line(1), () => 0.99);
    actions.length = 0;
    godmode(b, self, 130);
    expect(self.data[USES]).toBe(4);
    internals(b).resolveQueue();
    expect(actions.map((a) => [a.slot, a.kind])).toEqual([['ult', 'ult'], ['enhancedBasic', 'extraTurn']]);
    b.gainPunchline(500);
    expect(self.data[USES]).toBe(4); // 4 - 1 used + 1: 240 reached, 300 is the maximum
    internals(b).resolveQueue();
    expect(self.data[USES]).toBe(3);
  });

  it('E4: 6 times the Punchline, only for Honkai-DMG Demo', () => {
    const { b, self } = setup([sw({ eidolon: 4 })]);
    godmode(b, self);
    const n = b.log.length;
    b.queueElationSkill(self, { fixedPunchline: 20 });
    internals(b).resolveQueue();
    expect(hitsSince(b, n, 'Demo')[0]!.breakdown.punchlineMult).toBeCloseTo(punchlineMultiplier(120), 12);
  });

  it('E6: every Weakness, Base RES 0 (or -20%), and 50% merrymake during the Enhanced Basic ATK only', () => {
    const { b, self, foe, mate } = setup([sw({ eidolon: 6 }), ally('a')], [{ id: 'mob', respawn: true, def: sleepy({ weaknesses: ['imaginary'], baseStats: { hp: 1e7, atk: 500, spd: 1 } }) }], () => 0.99);
    expect(foe.weaknesses.length).toBe(7);
    expect(b.baseRes(foe, 'fire')).toBeCloseTo(0.2, 12);
    const res = (e: UnitState, element: 'fire' | 'imaginary') => {
      const n = b.log.length;
      b.dealDamage({ source: mate, target: e, label: 'x', tags: ['basic'], element, scaling: 'atk', multiplier: 1 });
      return hitsSince(b, n)[0]!.breakdown.resMult;
    };
    expect(res(foe, 'fire')).toBeCloseTo(1, 12);
    expect(res(foe, 'imaginary')).toBeCloseTo(1.2, 12);
    b.dealDamage({ source: mate, target: foe, label: 'kill', tags: ['basic'], element: 'fire', scaling: 'atk', multiplier: 1e9 });
    internals(b).resolveQueue();
    const next = b.enemies(self)[0]!;
    expect(next).not.toBe(foe);
    expect(b.getBuff(next, ABSOLUTE_WEAKNESS)).toBeDefined();
    godmode(b, self);
    let n = b.log.length;
    use(b, self, 'enhancedBasic');
    expect(hitsSince(b, n, 'Bonus Stage')[0]!.breakdown.merrymakeMult).toBeCloseTo(1.5, 12);
    n = b.log.length;
    b.queueElationSkill(self, { fixedPunchline: 20 });
    internals(b).resolveQueue();
    expect(hitsSince(b, n, 'Demo')[0]!.breakdown.merrymakeMult).toBeCloseTo(1, 12);
  });

  it('Technique: one Loot Box with 99 Certified Banger at the start', () => {
    const { b } = setup([sw({ technique: true })], line(1), () => 0.99);
    const box = hitsSince(b, 0, 'Loot Box');
    expect(box.length).toBe(1);
    expect(box[0]!.breakdown.punchlineMult).toBeCloseTo(punchlineMultiplier(99), 12);
  });
});

describe('Evanescia', () => {
  const eva = (extra: Partial<CharacterBuild> = {}) => member(evanescia, extra);
  const reset = (b: Battle, self: UnitState) => {
    loseBanger(b, self);
    self.energy = 0;
    self.data.evanesciaAccumulated = 0;
  };

  it('starts with half the bar, and the 20 Certified Banger of the start give 20 Energy', () => {
    const { self } = setup([eva()]);
    expect(self.energy).toBe(260);
    expect(certifiedBanger(self)).toBe(20);
  });

  it('E5 does not raise the 20% of CRIT DMG she gains as Elation (the same at every level, nanoka)', () => {
    for (const eidolon of [4, 5] as const) {
      const low = setup([eva({ eidolon })]);
      const high = setup([eva({ eidolon, relicStats: { critDmg: 1 } })]);
      expect(stat(high.b, high.self, 'elation') - stat(low.b, low.self, 'elation')).toBeCloseTo(0.2, 9);
    }
  });

  it('Energy gives as much Certified Banger, Certified Banger as much Energy (at most 100, with ERR), and nothing loops', () => {
    const { b, self } = setup([eva({ relicStats: { energyRegen: 0.2 } })]);
    reset(b, self);
    b.gainEnergy(self, 50);
    expect(self.energy).toBeCloseTo(60, 9);
    expect(certifiedBanger(self)).toBeCloseTo(60, 9);
    b.gainCertifiedBanger(self, 150);
    expect(self.energy).toBeCloseTo(60 + 120, 9);
    expect(certifiedBanger(self)).toBeCloseTo(60 + 150, 9);
  });

  it('Master Fox attacks once per 240 Energy gained; the rest carries over', () => {
    const { b, self, attacks } = setup([eva()], line(2));
    reset(b, self);
    attacks.length = 0;
    b.gainEnergy(self, 239);
    internals(b).resolveQueue();
    expect(attacks).toEqual([]);
    const n = b.log.length;
    b.gainEnergy(self, 11);
    internals(b).resolveQueue();
    expect(attacks).toEqual([MASTER_FOX]);
    expect(hitsSince(b, n, '(Elation)').length).toBe(2);
    expect(elationMult(hitsSince(b, n, '(Elation)'))).toBeCloseTo(0.5, 6);
    expect(self.energy).toBeCloseTo(260, 9);
    expect(self.data.evanesciaAccumulated).toBeCloseTo(20, 9);
  });

  it('the Ultimate costs 240 of 480 Energy', () => {
    const { b, self } = setup([{ kit: evanescia, build: build('evanescia') }]);
    // 240 + 20 at the start: one Ultimate right away.
    expect(self.energy).toBe(260 - 240 + 5);
    expect(b.log.filter((l) => l.type === 'action' && l.kind === 'ult').length).toBe(1);
  });

  it('Elation = 20% of her CRIT DMG, without converted CRIT DMG', () => {
    const { b, self } = setup([eva()]);
    const cd = stat(b, self, 'critDmg');
    expect(stat(b, self, 'elation')).toBeCloseTo(0.18 + 0.2 * cd, 9);
    b.addBuff(self, { id: 'x', name: '', kind: 'buff', modifiers: [{ stat: 'critDmg', value: 1, conversion: true }] }, { source: self });
    expect(stat(b, self, 'elation')).toBeCloseTo(0.18 + 0.2 * cd, 9);
    b.addBuff(self, { id: 'y', name: '', kind: 'buff', modifiers: [{ stat: 'critDmg', value: 1 }] }, { source: self });
    expect(stat(b, self, 'elation')).toBeCloseTo(0.38 + 0.2 * cd, 9);
  });

  it('Skill: Blast, 16% Elation DMG on the enemies hit, 10 Punchline', () => {
    const { b, self, foes } = setup([eva()], line(3));
    const n = b.log.length;
    use(b, self, 'skill', foes[0]);
    const atk = hitsSince(b, n).filter((h) => !h.label.includes('(Elation)'));
    expect(atk.length).toBe(5);
    expect(sum(atk.map((h) => h.breakdown.base)) / stat(b, self, 'atk')).toBeCloseTo(4.5, 9);
    expect(elationMult(hitsSince(b, n, '(Elation)'))).toBeCloseTo(0.32, 6);
    expect(b.punchline).toBe(11);
  });

  it('Ultimate: 5 bounces (A2: 1 / 2 / 4 more with 3 / 2 / 1 enemies) and at least 480 Certified Banger for its Elation DMG', () => {
    for (const [n, bounces, a2] of [[1, 5, false], [1, 9, true], [2, 7, true], [4, 6, true]] as const) {
      const { b, self } = setup([eva({ traces: a2 ? only('a2') : NO_TRACES })], line(n));
      const from = b.log.length;
      internals(b).performAbility(self, 'ult', undefined, 'ult');
      const elation = hitsSince(b, from, '(Elation)');
      expect(elation.length).toBe(n + bounces);
      expect(elationMult(elation)).toBeCloseTo(0.24 * n + 0.28 * bounces, 6);
      expect(elation[0]!.breakdown.punchlineMult).toBeCloseTo(punchlineMultiplier(480), 12);
      expect(sum(hitsSince(b, from).filter((h) => !h.label.includes('(Elation)')).map((h) => h.breakdown.base)) / stat(b, self, 'atk')).toBeCloseTo(1.6 * n + 1.2 * bounces, 6);
    }
    const none = setup([eva()]);
    loseBanger(none.b, none.self);
    const from = none.b.log.length;
    internals(none.b).performAbility(none.self, 'ult', undefined, 'ult');
    expect(hitsSince(none.b, from, '(Elation)')).toEqual([]);
  });

  it('A2: takes half of the Certified Banger a teammate with a lower Participant ID gains (E2: another quarter on top)', () => {
    for (const [eidolon, share] of [[0, 0.5], [2, 0.75]] as const) {
      const { b, units } = setup([eva({ traces: only('a2'), eidolon }), member(yaoGuang), member(silverWolfLv999)]);
      const self = units[0]!;
      expect(certifiedBanger(self)).toBeCloseTo(20 + 20 * share, 9);
      reset(b, self);
      b.gainCertifiedBanger(units[2]!, 40); // 999 is higher
      expect(certifiedBanger(self)).toBe(0);
      b.gainCertifiedBanger(units[1]!, 40);
      expect(certifiedBanger(self)).toBeCloseTo(40 * share, 9);
      expect(self.energy).toBeCloseTo(40 * share, 9);
      expect(certifiedBanger(units[1]!)).toBe(10 + 20); // half of the 20 from the start and of the 40
      expect(certifiedBanger(units[2]!)).toBe(20 + 40);
    }
  });

  it("A6: half of a teammate's Certified Banger when it ends (E2: as much again)", () => {
    for (const [eidolon, gained] of [[0, 20], [2, 40]] as const) {
      const { b, units } = setup([eva({ traces: only('a6'), eidolon }), member(silverWolfLv999)]);
      const [self, mate] = [units[0]!, units[1]!];
      loseBanger(b, mate);
      reset(b, self);
      b.gainCertifiedBanger(mate, 40);
      turn(b, mate);
      expect(certifiedBanger(self)).toBe(0);
      turn(b, mate);
      expect(certifiedBanger(self)).toBeCloseTo(gained, 9);
      // Her own ending gives nothing.
      loseBanger(b, self);
      expect(certifiedBanger(self)).toBe(0);
    }
  });

  it('A2 and A6 together: 75% of a lower Participant ID (E2: 125%), 50% of a higher one (E2: 100%)', () => {
    for (const [eidolon, kit, onGain, total] of [[0, yaoGuang, 20, 30], [2, yaoGuang, 30, 50], [0, silverWolfLv999, 0, 20], [2, silverWolfLv999, 0, 40]] as const) {
      const { b, units } = setup([eva({ traces: { a2: true, a4: false, a6: true }, eidolon }), member(kit)]);
      const [self, mate] = [units[0]!, units[1]!];
      loseBanger(b, mate);
      reset(b, self);
      b.gainCertifiedBanger(mate, 40);
      expect(certifiedBanger(self)).toBeCloseTo(onGain, 9);
      loseBanger(b, mate);
      expect(certifiedBanger(self)).toBeCloseTo(total, 9);
      expect(self.energy).toBeCloseTo(total, 9);
    }
  });

  it("A2 looks at who gets the Certified Banger, not at who gives it: Trailblazer (Elation)'s Ultimate", () => {
    const team = () => setup([eva({ traces: only('a2') }), member(trailblazerElation, { eidolon: 1 }), member(sparxie), member(silverWolfLv999)]);
    // [slot of the target, what the target gets, what she takes]
    for (const [at, given, taken] of [[1, 5, 5], [2, 5, 5], [3, 10, 0], [0, 10, 0]] as const) {
      const { b, units } = team();
      units.forEach((u) => loseBanger(b, u));
      units[0]!.energy = 480; // full: no Energy gain, so no Certified Banger from Energy
      internals(b).performAbility(units[1]!, 'ult', units[at], 'ult');
      expect(certifiedBanger(units[at]!)).toBe(given);
      if (at !== 0) expect(certifiedBanger(units[0]!)).toBe(taken);
    }
    const { b, units, self } = setup([eva({ traces: only('a2') }), member(trailblazerElation), ally('nobody')]);
    reset(b, self);
    internals(b).performAbility(units[1]!, 'ult', units[2], 'ult');
    expect(certifiedBanger(self)).toBe(0);
  });

  it('A2: what she takes has her own turns: 2, or 3 at E6, the E2 part too', () => {
    for (const [eidolon, turns, parts] of [[0, 2, 1], [2, 2, 2], [6, 3, 2]] as const) {
      const { b, self, mate } = setup([eva({ traces: only('a2'), eidolon }), member(yaoGuang, { traces: only('a6') })]);
      loseBanger(b, self);
      self.energy = 480;
      b.gainCertifiedBanger(mate, 40);
      expect(self.buffs.filter(isCertifiedBanger).map((x) => x.remaining)).toEqual(Array(parts).fill(turns));
    }
  });

  it("Trailblazer's Skill: she takes her half first, then the Talent counts the highest total", () => {
    const { b, units, self } = setup([eva({ traces: only('a2') }), member(trailblazerElation)]);
    units.forEach((u) => loseBanger(b, u));
    self.energy = 480;
    b.gainCertifiedBanger(self, 100);
    const n = b.log.length;
    use(b, units[1]!, 'skill');
    expect(certifiedBanger(units[1]!)).toBe(10);
    expect(hitsSince(b, n, 'That Smile')[0]!.breakdown.punchlineMult).toBeCloseTo(punchlineMultiplier(110), 12);
  });

  it('E1: her Elation Skill gives 15 Certified Banger in an Aha Instant too', () => {
    for (const [eidolon, own] of [[0, 5], [1, 15]] as const) {
      const { b, self, aha } = setup([eva({ eidolon })]);
      reset(b, self);
      turn(b, aha);
      expect(self.buffs.filter(isCertifiedBanger).some((x) => x.data.punchline === own)).toBe(true);
    }
  });

  it("A4 and E1: Master Fox's targets take 12% more DMG, then one more Elation Skill with the Punchline of the team", () => {
    const { b, self, foe, actions } = setup([eva({ eidolon: 1, traces: only('a4') })]);
    reset(b, self);
    b.gainPunchline(59);
    actions.length = 0;
    const n = b.log.length;
    b.gainEnergy(self, 240);
    internals(b).resolveQueue();
    expect(b.getBuff(foe, FOX_VULN)!.remaining).toBe(3);
    expect(hitsSince(b, n, MASTER_FOX)[0]!.breakdown.vulnMult).toBeCloseTo(1.12, 12);
    expect(actions.map((a) => a.slot ?? a.label)).toEqual([MASTER_FOX, 'elationSkill']);
    expect(hitsSince(b, n, 'Scarlet')[0]!.breakdown.punchlineMult).toBeCloseTo(2, 12);
    expect(b.punchline).toBe(60);
    expect(self.buffs.filter(isCertifiedBanger).some((x) => x.data.punchline === 15)).toBe(true);
  });

  it('E6: her Certified Banger lasts 3 turns, merrymake grows per 100 held, 120 Energy after the 1st and 5th Ultimate', () => {
    const { b, self } = setup([eva({ eidolon: 6 })]);
    expect(self.buffs.find(isCertifiedBanger)!.remaining).toBe(3);
    reset(b, self);
    expect(stat(b, self, 'merrymake')).toBeCloseTo(0.15, 12);
    b.gainCertifiedBanger(self, 250);
    expect(stat(b, self, 'merrymake')).toBeCloseTo(0.19, 12);
    b.gainCertifiedBanger(self, 5000);
    expect(stat(b, self, 'merrymake')).toBeCloseTo(0.35, 12);
    const energy = [1, 2, 3, 4, 5].map(() => {
      self.energy = 0;
      self.data.evanesciaAccumulated = 0;
      internals(b).performAbility(self, 'ult', undefined, 'ult');
      return self.energy;
    });
    expect(energy).toEqual([125, 5, 5, 5, 125]);
  });
});

describe('Trailblazer (Elation)', () => {
  const tb = (extra: Partial<CharacterBuild> = {}) => member(trailblazerElation, extra);

  it('Skill: 60% ATK, 20 Certified Banger, then 30% Elation DMG with the highest Certified Banger of the team', () => {
    const { b, self, mate } = setup([tb(), member(yaoGuang)], line(2));
    b.gainCertifiedBanger(mate, 100);
    let n = b.log.length;
    use(b, self, 'skill');
    const elation = hitsSince(b, n, 'That Smile');
    expect(elationMult(elation)).toBeCloseTo(0.6, 6);
    expect(elation[0]!.breakdown.punchlineMult).toBeCloseTo(punchlineMultiplier(120), 12);
    expect(certifiedBanger(self)).toBe(40);
    loseBanger(b, mate);
    n = b.log.length;
    use(b, self, 'skill');
    expect(hitsSince(b, n, 'That Smile')[0]!.breakdown.punchlineMult).toBeCloseTo(punchlineMultiplier(60), 12);
  });

  it('every attack gives a fixed 10 Energy and 3 Punchline', () => {
    const { b, self } = setup([tb({ relicStats: { energyRegen: 1 } })]);
    self.energy = 0;
    const p = b.punchline;
    use(b, self, 'basic', b.enemies(self)[0]);
    expect(self.energy).toBe(20 * 2 + 10);
    expect(b.punchline).toBe(p + 3);
  });

  it('Ultimate on an ally with an Elation Skill: CRIT DMG, 10 Certified Banger, their Elation Skill with a fixed 20 Punchline', () => {
    const { b, self, mate, actions } = setup([tb({ traces: only('a4') }), member(yaoGuang)]);
    const [p, sp, banger] = [b.punchline, b.sp, certifiedBanger(mate)];
    const n = b.log.length;
    actions.length = 0;
    use(b, self, 'ult', mate);
    expect(actions.map((a) => [a.unit.id, a.slot])).toEqual([['trailblazer-elation', 'ult'], ['yaoguang', 'elationSkill']]);
    expect(hitsSince(b, n, 'Let Thy Fortune')[0]!.breakdown.punchlineMult).toBeCloseTo(punchlineMultiplier(20), 12);
    expect(b.getBuff(mate, ULT_CRIT)!.remaining).toBe(3);
    expect(stat(b, mate, 'critDmg')).toBeCloseTo(0.5 + 0.5, 9);
    expect(certifiedBanger(mate)).toBe(banger + 10);
    expect(b.punchline).toBe(p + 5);
    expect(b.sp).toBe(sp + 1);
  });

  it('Ultimate on anyone else: 50% Action Advance', () => {
    const { b, self, mate } = setup([tb(), ally('a')]);
    const av = b.timeline.avUntilTurn(mate.id);
    use(b, self, 'ult', mate);
    expect(b.timeline.avUntilTurn(mate.id)).toBeCloseTo(av / 2, 6);
    expect(certifiedBanger(mate)).toBe(0);
  });

  it('auto-play aims at the picked ally, else the highest Participant ID, else the highest ATK', () => {
    const pick = (team: TeamMemberInput[], chosen?: string) => {
      const { units } = setup([{ kit: trailblazerElation, build: build('trailblazer-elation') }, ...team]);
      if (chosen) units[0]!.data.skillTargetId = chosen;
      const b = setup([{ kit: trailblazerElation, build: build('trailblazer-elation') }, ...team]);
      if (chosen) b.self.data.skillTargetId = chosen;
      b.b.gainEnergy(b.self, 1000, { fixed: true });
      internals(b.b).resolveQueue();
      return b.units.find((u) => b.b.getBuff(u, ULT_CRIT))!.id;
    };
    expect(pick([member(yaoGuang), member(evanescia), member(sparxie)])).toBe('evanescia');
    expect(pick([member(yaoGuang), member(evanescia), member(sparxie)], 'sparxie')).toBe('sparxie');
    expect(pick([ally('a', 1000), ally('b', 2000)])).toBe('b');
  });

  it('A6: every Elation Skill used gives the next Skill 2 more; E1: 2 more for the Ultimate per Skill, at most 3 times', () => {
    const { b, self, mate, aha } = setup([tb({ eidolon: 1, traces: only('a6') }), member(yaoGuang)]);
    turn(b, aha);
    expect(self.data[NEXT_SKILL]).toBe(4);
    const before = certifiedBanger(self);
    use(b, self, 'skill');
    expect(certifiedBanger(self)).toBe(before + 24);
    expect(self.data[NEXT_SKILL]).toBe(0);
    for (let i = 0; i < 4; i++) use(b, self, 'skill');
    expect(self.data[E1_STACKS]).toBe(3);
    const banger = certifiedBanger(mate);
    use(b, self, 'ult', mate);
    expect(certifiedBanger(mate)).toBe(banger + 16);
    expect(self.data[E1_STACKS]).toBe(0);
  });

  it('A2: +10% Elation per 200 ATK above 1000, at most 60%', () => {
    const at = (atk: number) => {
      const { b, self } = setup([tb({ traces: only('a2') })]);
      b.addBuff(self, { id: 'x', name: '', kind: 'buff', modifiers: [{ stat: 'atkFlat', value: atk - stat(b, self, 'atk') }] }, { source: self });
      return stat(b, self, 'elation');
    };
    expect(at(1199)).toBe(0);
    expect(at(1399)).toBeCloseTo(0.1, 9);
    expect(at(9999)).toBeCloseTo(0.6, 9);
  });

  it('Elation Skill: 8 x 20% + 60% split; E4 and E6 count for it already', () => {
    const { b, self, foe } = setup([tb({ eidolon: 6 })], line(2));
    const cd = stat(b, self, 'critDmg');
    const n = b.log.length;
    b.queueElationSkill(self, { fixedPunchline: 20 });
    internals(b).resolveQueue();
    const hits = hitsSince(b, n);
    expect(hits.length).toBe(10);
    expect(elationMult(hits)).toBeCloseTo(8 * 0.22 + 0.66, 6); // E3 + E5: Lv12
    expect(hits[0]!.breakdown.vulnMult).toBeCloseTo(1.1, 12);
    expect(b.getBuff(foe, E4_VULN)!.remaining).toBe(2);
    expect(b.getBuff(self, E6_CRIT)!.remaining).toBe(3);
    expect(stat(b, self, 'critDmg')).toBeCloseTo(cd + 1, 9);
  });

  it('E2: 12% Elation from the Ultimate. Technique: 30% or 20% Elation for all allies', () => {
    const { b, self, mate } = setup([tb({ eidolon: 2 }), member(yaoGuang)]);
    use(b, self, 'ult', mate);
    expect(b.getBuff(mate, E2_ELATION)!.remaining).toBe(2);
    for (const [roll, value] of [[0.1, 0.3], [0.5, 0.2]] as const) {
      const t = setup([tb({ technique: true }), ally('a')], line(1), () => roll);
      for (const u of t.units) expect(t.b.getBuff(u, LAUGHTER)!.remaining).toBe(3);
      expect(stat(t.b, t.mate, 'elation')).toBeCloseTo(value, 12);
    }
  });
});

describe('light cones', () => {
  it('Welcome to the Cosmic City: 20 Punchline before the Ultimate, ready again after 3 Basic ATKs', () => {
    const { b, self } = setup([withLc(member(silverWolfLv999), welcomeToTheCosmicCity)], line(1), () => 0.99);
    expect(stat(b, self, 'defIgnore', 'elation')).toBeCloseTo(0.2, 12);
    expect(stat(b, self, 'defIgnore', 'basic')).toBe(0);
    const ult = () => {
      const p = b.punchline;
      internals(b).performAbility(self, 'ult', self, 'ult');
      return b.punchline - p;
    };
    expect(ult()).toBe(20);
    expect(ult()).toBe(0);
    use(b, self, 'enhancedBasic');
    use(b, self, 'enhancedBasic');
    expect(ult()).toBe(0);
    use(b, self, 'enhancedBasic');
    expect(ult()).toBe(20);
  });

  it('Welcome to the Cosmic City: the 60 are paid first, so 290 Hidden MMR lose nothing', () => {
    const m = withLc(member(silverWolfLv999, { traces: only('a6') }), welcomeToTheCosmicCity);
    const team = [{ ...m, kit: silverWolfLv999 }];
    for (const [before, after] of [[60, 40], [290, 270]] as const) {
      const { b, self } = setup(team, line(1), () => 0.99);
      self.resources[MMR] = before;
      (b as unknown as { castQueuedUlt(u: UnitState): void }).castQueuedUlt(self);
      expect(hiddenMmr(self)).toBe(after);
    }
  });

  it('Until the Flowers Bloom Again: a lower Superimposition starts the turns again but keeps the higher value', () => {
    const { b, self, mate, foe } = setup([withLc(member(evanescia), untilTheFlowersBloomAgain, 5), withLc(member(sparxie), untilTheFlowersBloomAgain, 1)]);
    b.queueElationSkill(self);
    internals(b).resolveQueue();
    b.getBuff(foe, DAYDREAM)!.remaining = 1;
    b.queueElationSkill(mate);
    internals(b).resolveQueue();
    expect(stat(b, foe, 'vulnerability')).toBeCloseTo(0.3, 12);
    expect(b.getBuff(foe, DAYDREAM)!.remaining).toBe(2);
  });

  it('Until the Flowers Bloom Again: ERR from Max Energy, and 15% DMG taken that already counts for the Elation Skill', () => {
    const err = (kit: CharacterKit) => {
      const { b, self } = setup([withLc(member(kit), untilTheFlowersBloomAgain)]);
      return stat(b, self, 'energyRegen');
    };
    expect(err(evanescia)).toBeCloseTo(0.1 + 36 * 0.003, 12);
    expect(err(yaoGuang)).toBeCloseTo(0.1 + 6 * 0.003, 12);
    expect(err(silverWolfLv999)).toBeCloseTo(0.1, 12);
    const { b, self, foe } = setup([withLc(member(evanescia), untilTheFlowersBloomAgain, 5)]);
    const n = b.log.length;
    b.queueElationSkill(self);
    internals(b).resolveQueue();
    expect(hitsSince(b, n, 'Scarlet')[0]!.breakdown.vulnMult).toBeCloseTo(1.3, 12);
    expect(b.getBuff(foe, DAYDREAM)!.remaining).toBe(2);
  });

  it('Tomorrow, Together: 8% Elation for all allies after the Ultimate, for 1 turn', () => {
    const { b, self, mate } = setup([withLc(member(trailblazerElation), tomorrowTogether), member(yaoGuang)]);
    const before = stat(b, mate, 'elation');
    const n = b.log.length;
    use(b, self, 'ult', mate);
    expect(stat(b, mate, 'elation')).toBeCloseTo(before + 0.08, 12);
    expect(hitsSince(b, n, 'Let Thy Fortune')[0]!.breakdown.elationMult).toBeCloseTo(1 + before + 0.08, 9);
    turn(b, mate);
    expect(b.getBuff(mate, `lc.tomorrowTogether.${self.id}`)).toBeUndefined();
  });

  it("Elation Brimming With Blessings works with Trailblazer (Elation)'s Ultimate", () => {
    const { b, self, mate } = setup([withLc(member(trailblazerElation), elationBrimmingWithBlessings), member(yaoGuang)]);
    const before = stat(b, mate, 'elation');
    use(b, self, 'ult', mate);
    expect(stat(b, mate, 'elation')).toBeCloseTo(before + 0.12, 12);
  });
});
