/**
 * HSR 4.6 content: Pearl, Colors for Tomorrow, Dreamlit Actor and The Edacious Heretic, and the engine additions (docs/ENGINE.md 5ze).
 */
import { describe, expect, it } from 'vitest';
import type { BattleEvents, CharacterBuild, CharacterKit, DamageBreakdown, DamageLogEntry, EnemyDef, LightConeDef, RelicSetDef, StatBlock, StatKey, UnitState } from '../../core/types';
import { Battle, type TeamMemberInput } from '../../engine/battle';
import { valueAt } from '../../core/scaling';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { evanescia } from '../characters/evanescia';
import { DEEP_LEARNING, EXTRA_DMG, GREAT_WAVE, NEXT_ATTACK, REPELLENCY, STARRY_NIGHT, archetype, archetypePick, pearl } from '../characters/pearl';
import { silverWolfLv999 } from '../characters/silverwolf-lv999';
import { sparxie } from '../characters/sparxie';
import { trailblazerElation } from '../characters/trailblazer-elation';
import { V4_6_CHARACTERS } from '../characters/v4-6';
import { yaoGuang } from '../characters/yaoguang';
import { certifiedBanger, isCertifiedBanger } from '../elation';
import { CHARACTERS } from '../index';
import { LIGHT_CONES } from '../lightcones';
import { INK_SPLASH, colorsForTomorrow } from '../lightcones/elation';
import { RELIC_SETS } from '../relics';
import { dreamlitActor, theEdaciousHeretic } from '../relics/cavern';
import { defaultPolicy } from '../runtime';

const NO_TRACES = { a2: false, a4: false, a6: false };
const only = (t: 'a2' | 'a4' | 'a6') => ({ ...NO_TRACES, [t]: true });
const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), technique: false, traces: NO_TRACES, ...extra });
const sleepy = (o: Partial<EnemyDef> = {}) => dummyEnemy({ id: 'dummy', rank: 'elite', weaknesses: ['ice'], baseStats: { hp: 1e9, atk: 500, spd: 1 }, ...o });
type Internals = {
  resolveQueue(): void;
  takeTurn(u: UnitState, extra: boolean): void;
  performAbility(u: UnitState, slot: string, t: UnitState | undefined, kind: string): void;
  takeEnemyDamage(e: UnitState, t: UnitState, raw: number, el: string, cause: string): { damage: number; hpLost: number; wouldKill: boolean };
  emit(event: string, payload: unknown): void;
  timeline: { distanceOf(id: string): number };
};
const internals = (b: Battle) => b as unknown as Internals;
const turn = (b: Battle, u: UnitState) => {
  internals(b).takeTurn(u, false);
  internals(b).resolveQueue();
};
const use = (b: Battle, u: UnitState, slot: string, target?: UnitState, kind = slot === 'ult' ? 'ult' : slot === 'elationSkill' ? 'ahaInstant' : 'turn') => {
  internals(b).performAbility(u, slot, target, kind);
  internals(b).resolveQueue();
};
const left = (b: Battle, u: UnitState) => internals(b).timeline.distanceOf(u.id);
const member = (kit: CharacterKit, extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: { ...kit, policy: { ...(kit.policy ?? defaultPolicy), wantsUlt: () => false } }, build: build(kit.id, extra) });
const withLc = (m: TeamMemberInput, lc: LightConeDef, s: 1 | 2 | 3 | 4 | 5 = 1): TeamMemberInput => ({ ...m, build: { ...m.build, lightCone: { id: lc.id, superimposition: s } }, lightCone: lc });
const withSet = (m: TeamMemberInput, set: RelicSetDef): TeamMemberInput => ({ ...m, build: { ...m.build, relicSets: [{ id: set.id, pieces: 4 }] }, relicSets: [set] });
const ally = (id: string, relicStats: StatBlock = {}): TeamMemberInput => {
  const k = simpleKit({ id, spd: 1, atk: 1000, hp: 10000, maxEnergy: 200, basic: { dmg: 1, toughness: 10 } });
  return { kit: { ...k, policy: { chooseAction: () => ({ slot: 'basic' }), wantsUlt: () => false } }, build: { ...build(id), relicStats } };
};
/** An Elation character without an Elation Skill, so it only counts for "Elation characters in the team". */
const fan = (id: string): TeamMemberInput => { const a = ally(id); return { ...a, kit: { ...a.kit, path: 'elation' } }; };
function setup(team: TeamMemberInput[], enemies = 1) {
  const b = new Battle({ maxAv: 1000 });
  const units = team.map((m) => b.addCharacter(m));
  const foes = Array.from({ length: enemies }, (_, i) => b.addEnemy({ id: `e${i}`, def: sleepy() }));
  const actions: BattleEvents['beforeAction'][] = [];
  b.on('beforeAction', (e) => actions.push(e));
  b.start(team);
  return { b, units, self: units[0]!, mate: units[1]!, foes, foe: foes[0]!, actions, aha: b.units.find((u) => u.defId === 'aha')! };
}
type Hit = DamageLogEntry & { breakdown: DamageBreakdown };
const hitsSince = (b: Battle, n: number, text = '') => b.log.slice(n).filter((e): e is Hit => e.type === 'damage' && !!e.breakdown && e.label.includes(text));
const sum = (n: number[]) => n.reduce((a, x) => a + x, 0);
const stat = (b: Battle, u: UnitState, s: StatKey) => b.getStat(u, s);
const LEVEL = 7535.107;
const elationMult = (hits: Hit[]) => sum(hits.map((h) => h.breakdown.base)) / LEVEL;
const charge = (b: Battle, u: UnitState) => b.getBuff(u, DEEP_LEARNING)?.stacks;
/** Sets Pearl's Certified Banger to exactly `n`. */
const setBanger = (b: Battle, u: UnitState, n: number) => {
  for (const x of u.buffs.filter(isCertifiedBanger)) b.removeBuff(u, x.def.id);
  if (n > 0) b.gainCertifiedBanger(u, n);
};
/** One enemy hit that does exactly `damage` before Repellency and Shields (DEF ignored on purpose). */
const strike = (b: Battle, foe: UnitState, target: UnitState, damage: number, cause = 'hit') => {
  const def = b.total(target, 'def');
  const mult = (1 - def / (def + 1000)) * (1 - stat(b, target, 'dmgReduction'));
  return internals(b).takeEnemyDamage(foe, target, damage / mult, 'physical', cause);
};
const absorbs = (b: Battle) => b.hpEvents.filter((e) => e.kind === 'absorb');

describe('registry', () => {
  it('has Pearl, her light cone and the 2 cavern sets of 4.6', () => {
    expect(V4_6_CHARACTERS).toEqual([pearl]);
    expect(CHARACTERS['pearl']).toBe(pearl);
    expect(LIGHT_CONES[pearl.signatureLightCone!]).toBe(colorsForTomorrow);
    expect(Object.values(LIGHT_CONES).filter((l) => l.meta?.releasedIn === '4.6')).toEqual([colorsForTomorrow]);
    expect(Object.values(RELIC_SETS).filter((s) => s.meta?.releasedIn === '4.6')).toEqual([dreamlitActor, theEdaciousHeretic]);
  });

  it('the numbers match the tables on nanoka at every level', () => {
    const at = (slot: 'basic' | 'enhancedBasic' | 'skill' | 'ult' | 'talent' | 'elationSkill', key: string, levels: number[]) => levels.map((l) => valueAt(pearl.abilities[slot]!.params[key]!, l));
    const basicLevels = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const some = [1, 6, 7, 10, 12, 15];
    const same = (got: number[], want: number[]) => got.forEach((g, i) => expect(g).toBeCloseTo(want[i]!, 6));
    same(at('basic', 'dmg', [1, 6, 7, 10]), [0.45, 0.9, 0.99, 1.26]);
    same(at('enhancedBasic', 'dmg', basicLevels), [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4]);
    same(at('enhancedBasic', 'heal', basicLevels), [0.04, 0.048, 0.056, 0.064, 0.072, 0.08, 0.088, 0.096, 0.104, 0.112]);
    same(at('enhancedBasic', 'healFlat', basicLevels), [80, 96, 112, 128, 144, 160, 176, 192, 208, 224]);
    same(at('enhancedBasic', 'elation', basicLevels), [0.1, 0.11, 0.12, 0.13, 0.14, 0.15, 0.1625, 0.175, 0.1875, 0.2]);
    same(at('skill', 'heal', some), [0.06, 0.09, 0.0975, 0.12, 0.132, 0.15]);
    same(at('skill', 'healFlat', some), [120, 180, 195, 240, 264, 300]);
    same(at('ult', 'elation', some), [0.3, 0.45, 0.4875, 0.6, 0.66, 0.75]);
    same(at('talent', 'reduction', some), [0.15, 0.225, 0.24375, 0.3, 0.33, 0.375]);
    same(at('elationSkill', 'dmg1', some), [0.05, 0.075, 0.08125, 0.1, 0.11, 0.125]);
    same(at('elationSkill', 'dmg2', some), [0.075, 0.1125, 0.121875, 0.15, 0.165, 0.1875]);
    same(at('elationSkill', 'dmg3', some), [0.1, 0.15, 0.1625, 0.2, 0.22, 0.25]);
    same(at('elationSkill', 'dmg4', some), [0.2, 0.3, 0.325, 0.4, 0.44, 0.5]);
  });
});

describe('engine additions', () => {
  it('damageIncoming: blocks before Shields, never more than is left; the hit itself keeps its full size', () => {
    const { b, self, foe } = setup([ally('a')]);
    const seen: number[] = [];
    b.on('damageIncoming', ({ target, damage, remaining, block }) => {
      seen.push(damage, block(target, 300, 'Block'), remaining(), block(target, 1e9, 'Block'), remaining());
    });
    b.addBuff(self, { id: 's', name: 'S', kind: 'buff', flags: ['shield'] }, { source: self, data: { shield: 500 } });
    const r = strike(b, foe, self, 1000);
    expect(seen.map((x) => Math.round(x))).toEqual([1000, 300, 700, 700, 0]);
    expect(r.damage).toBeCloseTo(1000, 6);
    expect(r.hpLost).toBe(0);
    expect(b.getBuff(self, 's')!.data.shield).toBe(500);
    expect(absorbs(b).map((e) => Math.round(e.amount))).toEqual([300, 700]);
  });

  it('queueExtraTurn onStart / onEnd belong to that one extra turn', () => {
    const { b, self } = setup([ally('a')]);
    const seen: string[] = [];
    b.on('extraTurnStart', () => seen.push('turn'));
    b.queueExtraTurn(self);
    b.queueExtraTurn(self, { onStart: () => seen.push('start'), onEnd: () => seen.push('end') });
    internals(b).resolveQueue();
    expect(seen).toEqual(['turn', 'start', 'turn', 'end']);
  });

  it('statsFrom: CRIT, Elation and RES PEN of the other unit, everything else of the source', () => {
    const { b, self, mate, foe } = setup([ally('a', { critRate: 0.1, elation: 0.5, defIgnore: 0.2, merrymake: 0.3, resPen: 0.4 }), ally('b', { critRate: 0.95, critDmg: 1.5, elation: 1, resPen: 0.1, defIgnore: 0.9, merrymake: 0.9 })]);
    const n = b.log.length;
    b.dealDamage({ source: self, target: foe, label: 'x', tags: ['elation'], element: 'ice', scaling: 'atk', multiplier: 1, punchline: 10, statsFrom: mate });
    const [h] = hitsSince(b, n, 'x');
    expect(h!.breakdown.elationMult).toBeCloseTo(2, 9);
    expect(h!.breakdown.critMult).toBeCloseTo(1 + stat(b, mate, 'critRate') * stat(b, mate, 'critDmg'), 9);
    expect(h!.breakdown.resMult).toBeCloseTo(1.1, 9);
    expect(h!.breakdown.merrymakeMult).toBeCloseTo(1.3, 9);
    expect(h!.breakdown.defMult).toBeCloseTo(1000 / (1000 + 1000 * 0.8), 9);
    expect(h!.sourceUnitId).toBe(self.id);
  });

  it('Certified Banger: gainCertifiedBanger returns the new state; a kit can have a maximum and no duration', () => {
    const { b, self, mate } = setup([member(pearl), ally('b')]);
    expect(certifiedBanger(self)).toBe(20); // every Elation character starts with 20
    expect(self.buffs.filter(isCertifiedBanger).every((x) => x.remaining === undefined)).toBe(true);
    expect(b.gainCertifiedBanger(self, 40)!.data.punchline).toBe(30);
    expect(b.gainCertifiedBanger(self, 5)).toBeUndefined();
    for (let i = 0; i < 4; i++) turn(b, self);
    expect(certifiedBanger(self)).toBe(50);
    expect(b.gainCertifiedBanger(mate, 80)).toMatchObject({ remaining: 2, data: { punchline: 80 } });
  });
});

describe('Pearl: abilities', () => {
  it('Basic ATK: 90% DEF, 20 Energy, 10 Toughness', () => {
    const { b, self, foe } = setup([member(pearl)]);
    const [energy, toughness, n] = [self.energy, foe.toughness, b.log.length];
    use(b, self, 'basic', foe);
    expect(sum(hitsSince(b, n).map((h) => h.breakdown.base))).toBeCloseTo(0.9 * b.total(self, 'def'), 6);
    expect(self.energy - energy).toBeCloseTo(20, 9);
    expect(toughness - foe.toughness).toBeCloseTo(10, 9);
  });

  it('Skill: 15 Certified Banger, 30 Energy, heals everybody and the lowest HP % a second time', () => {
    const { b, self, mate, units } = setup([member(pearl), ally('b'), ally('c')]);
    const [energy, sp] = [self.energy, b.sp];
    mate.hp = 5000;
    units[2]!.hp = 6000;
    self.hp = b.maxHp(self) * 0.9;
    const heals: [string, number][] = [];
    b.on('healed', (h) => heals.push([h.target.id, h.amount]));
    use(b, self, 'skill');
    const one = 0.12 * b.total(self, 'def') + 240;
    expect(heals.map((h) => h[0])).toEqual([self.id, mate.id, units[2]!.id, mate.id]);
    for (const [, amount] of heals) expect(amount).toBeCloseTo(one, 6);
    expect([certifiedBanger(self), self.energy - energy, b.sp - sp]).toEqual([35, 30, -1]);
  });

  it('Technique: 20 Certified Banger and Deep Learning with 2 Charge, no advance; never on herself', () => {
    const { b, self, mate } = setup([member(pearl, { technique: true }), ally('b')]);
    expect([certifiedBanger(self), charge(b, mate)]).toEqual([40, 2]);
    expect(left(b, mate)).toBe(10000);
    const alone = setup([member(pearl, { technique: true })]);
    expect([certifiedBanger(alone.self), archetype({ api: alone.b, self: alone.self })]).toEqual([40, undefined]);
  });

  it.each([[1, 0.1], [2, 0.15], [3, 0.3]])('Ultimate with %i Elation characters: 20 Certified Banger, 3 Charge, advance %d', (count, advance) => {
    const { b, self, units } = setup([member(pearl), ...[0, 1, 2].map((i) => (i < count - 1 ? fan(`f${i}`) : ally(`a${i}`)))]);
    const target = units[3]!;
    const energy = (self.energy = 0);
    use(b, self, 'ult', target);
    expect([certifiedBanger(self), charge(b, target), self.energy - energy]).toEqual([40, 3, 5]);
    expect(left(b, target)).toBeCloseTo(10000 * (1 - advance), 6);
    expect(left(b, units[1]!)).toBe(10000);
  });

  it('Ultimate with 4 Elation characters: the advance and an extra turn with 30 Certified Banger and 60 Punchline that go away again', () => {
    const { b, self, units } = setup([member(pearl), fan('x'), fan('y'), fan('z')]);
    const target = units[2]!;
    const before = b.punchline;
    const during: number[][] = [];
    b.on('beforeAction', ({ unit, kind }) => { if (kind === 'extraTurn') during.push([units.indexOf(unit), certifiedBanger(unit), b.punchline]); });
    b.gainCertifiedBanger(target, 7);
    use(b, self, 'ult', target);
    expect(during).toEqual([[2, 57, before + 60]]); // 20 from the start of the battle + 7 + 30
    expect([certifiedBanger(target), b.punchline]).toEqual([27, before]);
    expect(left(b, target)).toBeCloseTo(7000, 6);
  });

  it.each([[false, 0], [true, 0], [true, 2]])('Extra turn next to Evanescia (A6 %s, Pearl E%i): only what is left of the Certified Banger ends', (a6, eidolon) => {
    const { b, self, units } = setup([member(pearl, { eidolon: eidolon as 0 | 2 }), member(evanescia, { traces: { ...NO_TRACES, a2: true, a6 } }), member(sparxie), member(trailblazerElation)]);
    const [eva, aa] = [units[1]!, units[2]!];
    const x = eidolon >= 2 ? 2 : 1;
    const [hers, theirs] = [certifiedBanger(eva), certifiedBanger(aa)];
    const during: number[] = [];
    b.on('extraTurnStart', () => during.push(certifiedBanger(aa) - theirs));
    const ended: number[] = [];
    b.on('buffRemoved', ({ buff }) => { if (buff.holderId === aa.id && isCertifiedBanger(buff)) ended.push(certifiedBanger(eva)); });
    const banger = 0.5 * 20 + 0.5 * 30 * x; // A2: half of Pearl's 20 and of the Archetype's 30
    const gains: number[] = [];
    b.on('buffApplied', ({ buff }) => { if (buff.holderId === eva.id && isCertifiedBanger(buff)) gains.push(buff.data.punchline!); });
    use(b, self, 'ult', aa);
    expect(during).toEqual([15 * x]);
    expect(gains.slice(0, 2)).toEqual([10, 15 * x]);
    expect(gains.includes(7.5 * x)).toBe(a6);
    expect(gains.includes(15 * x) && gains.filter((g) => g === 15 * x).length).toBe(1);
    expect(certifiedBanger(eva) - hers).toBeGreaterThanOrEqual(banger + (a6 ? 7.5 * x : 0));
  });

  it('No Ultimate during the extra turn: a full Archetype waits until it is over', () => {
    const { b, self, units } = setup([member(pearl), fan('x'), fan('y'), fan('z')]);
    const target = units[1]!;
    const seen: string[] = [];
    b.on('extraTurnStart', () => { target.energy = 200; });
    b.on('extraTurnEnd', () => seen.push('end'));
    b.on('ultUsed', ({ unit }) => { if (unit === target) seen.push('ult'); });
    (internals(b) as unknown as { meta(u: UnitState): { policy: { wantsUlt: () => boolean } } }).meta(target).policy.wantsUlt = () => true;
    target.energy = 0;
    use(b, self, 'ult', target);
    expect(seen).toEqual(['end', 'ult']);
  });

  it('A new Ultimate moves Deep Learning and starts again at 3 Charge', () => {
    const { b, self, units } = setup([member(pearl), ally('b'), ally('c')]);
    use(b, self, 'ult', units[1]);
    use(b, self, 'enhancedBasic');
    expect(charge(b, units[1]!)).toBe(2);
    use(b, self, 'ult', units[1]);
    expect(charge(b, units[1]!)).toBe(3);
    use(b, self, 'ult', units[2]);
    expect([charge(b, units[1]!), charge(b, units[2]!)]).toEqual([undefined, 3]);
  });

  it('Enhanced Basic ATK, Archetype not on Elation: "Render the Great Wave", no Elation DMG; the third one ends Deep Learning', () => {
    const { b, self, mate, foes, actions } = setup([member(pearl), ally('b')], 2);
    use(b, self, 'ult', mate);
    const [n, energy] = [b.log.length, self.energy];
    use(b, self, 'enhancedBasic');
    const hits = hitsSince(b, n);
    expect(hits).toHaveLength(foes.length);
    for (const h of hits) expect(h.breakdown.base).toBeCloseTo(b.total(self, 'def'), 6);
    for (const f of foes) expect(f.toughness).toBeCloseTo(970, 9);
    expect(actions.at(-1)!.label).toContain(GREAT_WAVE);
    expect(self.energy - energy).toBeCloseTo(30, 9);
    use(b, self, 'enhancedBasic');
    use(b, self, 'enhancedBasic');
    expect(charge(b, mate)).toBeUndefined();
    expect(pearl.policy!.chooseAction({ api: b, self } as never).slot).toBe('basic');
  });

  it("Enhanced Basic ATK, Archetype on Elation: 15% with her stats, then 60% with the Archetype's", () => {
    const { b, self, mate, foes, actions } = setup([member(pearl), fan('f')], 2);
    b.addBuff(mate, { id: 'x', name: 'x', kind: 'buff', modifiers: [{ stat: 'elation', value: 2 }] }, { source: mate });
    use(b, self, 'ult', mate);
    const n = b.log.length;
    use(b, self, 'enhancedBasic');
    expect(actions.at(-1)!.label).toContain(STARRY_NIGHT);
    const elation = hitsSince(b, n).filter((h) => h.breakdown.elationMult);
    const theirs = elation.filter((h) => h.label.includes('stats'));
    const hers = elation.filter((h) => !h.label.includes('stats'));
    expect(elationMult(hers)).toBeCloseTo(0.15 * foes.length, 6);
    expect(elationMult(theirs)).toBeCloseTo(0.6 * foes.length, 6);
    expect(hers[0]!.breakdown.elationMult).toBeCloseTo(1.1, 9); // minor traces
    expect(theirs[0]!.breakdown.elationMult).toBeCloseTo(3, 9);
    expect(theirs[0]!.breakdown.punchlineMult).toBeCloseTo(hers[0]!.breakdown.punchlineMult!, 9);
    expect(theirs[0]!.sourceUnitId).toBe(self.id);
    setBanger(b, self, 0);
    const m = b.log.length;
    use(b, self, 'enhancedBasic');
    expect(elationMult(hitsSince(b, m).filter((h) => h.breakdown.elationMult))).toBeCloseTo(0.6 * foes.length, 6);
  });
});

describe('Pearl: Talent', () => {
  it('Repellency: 60% of a hit for 1 Certified Banger per 200, before Shields', () => {
    const { b, self, mate, foe } = setup([member(pearl), ally('b')]);
    b.addBuff(mate, { id: 's', name: 'S', kind: 'buff', flags: ['shield'] }, { source: mate, data: { shield: 100 } });
    const r = strike(b, foe, mate, 1000);
    expect(certifiedBanger(self)).toBeCloseTo(17, 6);
    expect(r.hpLost).toBeCloseTo(300, 6);
    const [block] = absorbs(b);
    expect([block!.sourceId, block!.label, Math.round(block!.amount)]).toEqual([self.id, REPELLENCY, 600]);
  });

  it('Repellency: pays the oldest first, covers what it can, then nothing', () => {
    const { b, self, mate, foe } = setup([member(pearl), ally('b')]);
    b.gainCertifiedBanger(self, 5);
    strike(b, foe, mate, 7000); // 4200 = 21 points
    expect(self.buffs.filter(isCertifiedBanger)).toHaveLength(1);
    expect(certifiedBanger(self)).toBeCloseTo(4, 6);
    expect(strike(b, foe, mate, 2000).hpLost).toBeCloseTo(2000 - 800, 5);
    expect(certifiedBanger(self)).toBe(0);
    expect(strike(b, foe, mate, 100).hpLost).toBeCloseTo(100, 6);
  });

  it('Repellency: Pearl herself and distributed DMG too, but no HP costs', () => {
    const { b, self, mate, foe } = setup([member(pearl), ally('b')]);
    expect(strike(b, foe, self, 100).hpLost).toBeCloseTo(40, 6);
    expect(strike(b, foe, mate, 100, 'distributed').hpLost).toBeCloseTo(40, 6);
    const n = certifiedBanger(self);
    b.consumeHp(mate, 500, 'x');
    expect(certifiedBanger(self)).toBe(n);
  });

  it("Fu Xuan's Matrix splits the hit first, so every part of it is offset once", () => {
    const { b, self, mate, foe, units } = setup([member(pearl), ally('b'), ally('matrix')]);
    b.addBuff(mate, { id: 'm', name: 'Matrix', kind: 'buff', distribute: 0.65 }, { source: units[2]! });
    const before = certifiedBanger(self);
    const r = (b as unknown as { enemyHitAlly(e: UnitState, t: UnitState, m: number, el: string): { damage: number; hpLost: number; distributed: { damage: number; hpLost: number } } }).enemyHitAlly(foe, mate, 2, 'physical');
    const total = r.damage + r.distributed.damage;
    expect(r.distributed.damage / total).toBeCloseTo(0.65, 9);
    expect(r.hpLost).toBeCloseTo(0.4 * r.damage, 6);
    expect(r.distributed.hpLost).toBeCloseTo(0.4 * r.distributed.damage, 6);
    expect(200 * (before - certifiedBanger(self))).toBeCloseTo(0.6 * total, 6);
  });

  it('30% less DMG at 50% HP or lower', () => {
    const { b, mate } = setup([member(pearl), ally('b')]);
    expect(stat(b, mate, 'dmgReduction')).toBe(0);
    mate.hp = 5000;
    expect(stat(b, mate, 'dmgReduction')).toBeCloseTo(0.3, 9);
  });

  it("Evanescia takes half of what Pearl really gained", () => {
    const { b, self, mate } = setup([member(pearl), member(evanescia, { traces: only('a2') })]);
    setBanger(b, self, 0);
    setBanger(b, mate, 0);
    b.gainCertifiedBanger(self, 80);
    expect([certifiedBanger(self), certifiedBanger(mate)]).toEqual([25, 25]);
  });
});

describe('Pearl: Elation Skill', () => {
  const cast = (count: number, e: 0 | 4 = 0) => {
    const s = setup([member(pearl, { eidolon: e }), ...[0, 1, 2].map((i) => (i < count - 1 ? fan(`f${i}`) : ally(`a${i}`)))], 2);
    use(s.b, s.self, 'elationSkill');
    return s;
  };
  it.each([[1, 0.1], [2, 0.15], [3, 0.2], [4, 0.4]])('%i Elation characters: %d Elation DMG after the next attack, once', (count, mult) => {
    const { b, units, foe } = cast(count);
    const attacker = units[1]!;
    b.gainCertifiedBanger(attacker, 33);
    const n = b.log.length;
    use(b, attacker, 'basic', foe);
    use(b, attacker, 'basic', foe);
    const hits = hitsSince(b, n, EXTRA_DMG);
    expect(hits).toHaveLength(1);
    expect(elationMult(hits)).toBeCloseTo(mult, 6);
    const own = certifiedBanger(attacker);
    expect(hits[0]!.breakdown.punchlineMult).toBeCloseTo(1 + (5 * own) / (own + 240), 6);
    expect([hits[0]!.sourceUnitId, hits[0]!.element]).toEqual([attacker.id, 'quantum']);
    expect(b.getBuff(units[2]!, NEXT_ATTACK)).toBeDefined();
  });

  it("hits every enemy the attack hit, also from Pearl's own Enhanced Basic ATK; E4 doubles it", () => {
    const { b, self, mate, foes } = cast(1, 4);
    use(b, self, 'ult', mate);
    const n = b.log.length;
    use(b, self, 'enhancedBasic');
    expect(elationMult(hitsSince(b, n, EXTRA_DMG))).toBeCloseTo(2 * 0.105 * foes.length, 6); // 10.5% at Lv11 (E3)
  });

  it('in an Aha Instant she goes first, so the Elation Skills after hers already use it', () => {
    const { b, aha, actions } = setup([member(yaoGuang), member(pearl), member(trailblazerElation)]);
    const [n, from] = [b.log.length, actions.length];
    turn(b, aha);
    expect(actions.slice(from).map((a) => a.unit.defId)).toEqual(['pearl', 'yaoguang', 'trailblazer-elation']);
    expect(hitsSince(b, n, EXTRA_DMG).map((h) => h.sourceUnitId)).toEqual(['yaoguang', 'trailblazer-elation']);
  });
});

describe('Pearl: Traces', () => {
  const withDef = (def: number) => {
    const s = setup([member(pearl, { traces: only('a2') })]);
    s.b.addBuff(s.self, { id: 'd', name: 'd', kind: 'buff', modifiers: [{ stat: 'defFlat', value: def - s.b.total(s.self, 'def') }] }, { source: s.self });
    return s;
  };
  it.each([[2399, 0], [2400, 0.32], [2499, 0.32], [2500, 0.35], [6000, 1.4], [9000, 1.4]])('A2: %i DEF = %d Elation, 20%% of all her Elation as Outgoing Healing', (def, elation) => {
    const { b, self } = withDef(def);
    expect(stat(b, self, 'elation')).toBeCloseTo(0.1 + elation, 9);
    expect(stat(b, self, 'healBoost')).toBeCloseTo(0.2 * (0.1 + elation), 9);
  });

  it('A4: Effect RES while she holds Certified Banger, a dispel, 5 points per ally turn and at most 50 until her next turn', () => {
    const { b, self, mate, foe } = setup([member(pearl, { traces: only('a4') }), ally('b')]);
    expect(stat(b, mate, 'effectRes')).toBeCloseTo(0.5, 9);
    setBanger(b, self, 0);
    expect(stat(b, mate, 'effectRes')).toBe(0);
    turn(b, mate);
    expect(certifiedBanger(self)).toBe(5);
    b.queueExtraTurn(mate);
    internals(b).resolveQueue();
    turn(b, foe);
    const afterFoe = certifiedBanger(self);
    expect(afterFoe).toBeLessThanOrEqual(5); // nothing from extra turns and enemies; the enemy's hit may cost some
    for (let i = 0; i < 12; i++) { setBanger(b, self, 0); turn(b, mate); }
    expect(certifiedBanger(self)).toBe(0); // 10 x 5 were used up
    turn(b, self);
    expect(certifiedBanger(self)).toBe(5);
    b.addBuff(mate, { id: 'bad', name: 'bad', kind: 'debuff', duration: 3 }, { source: foe });
    use(b, self, 'skill');
    expect(b.getBuff(mate, 'bad')).toBeUndefined();
    // "When using": a DEF debuff on Pearl is gone before her Ice DMG.
    use(b, self, 'ult', mate);
    const def = b.total(self, 'def');
    b.addBuff(self, { id: 'defDown', name: 'defDown', kind: 'debuff', duration: 3, modifiers: [{ stat: 'defPct', value: -0.5 }] }, { source: foe });
    const n = b.log.length;
    use(b, self, 'enhancedBasic');
    expect(hitsSince(b, n)[0]!.breakdown.base).toBeCloseTo(def, 6);
  });

  it("A6: the Elation Archetype's next Ultimate gives 90 fixed Energy, once; also from the Technique", () => {
    const { b, self, units } = setup([member(pearl, { traces: only('a6'), technique: true, relicStats: { energyRegen: 0.5 } }), member(sparxie), ally('c')]);
    const cast = (u: UnitState) => { const before = (self.energy = 0); internals(b).emit('ultUsed', { unit: u }); return self.energy - before; };
    expect(archetype({ api: b, self })).toBe(units[1]);
    expect([cast(units[2]!), cast(units[1]!), cast(units[1]!)]).toEqual([0, 90, 0]);
    use(b, self, 'ult', units[1]);
    use(b, self, 'ult', units[1]);
    expect([cast(units[1]!), cast(units[1]!)]).toEqual([90, 0]);
    use(b, self, 'ult', units[2]);
    expect(cast(units[2]!)).toBe(0);
  });
});

describe('Pearl: Eidolons', () => {
  it.each([[1, 0], [2, 0.1], [3, 0.2], [4, 0.6]])('E1 with %i Elation characters: Elation +%d', (count, value) => {
    const { b, units } = setup([member(pearl, { eidolon: 1 }), ...[0, 1, 2].map((i) => (i < count - 1 ? fan(`f${i}`) : ally(`a${i}`)))]);
    expect(stat(b, units[1]!, 'elation')).toBeCloseTo(value, 9);
  });

  it('E1: a killing blow leaves 50% HP, 2 times per battle, also at 1 HP', () => {
    const { b, self, mate, foe } = setup([member(pearl, { eidolon: 1 }), ally('b')]);
    setBanger(b, self, 0);
    strike(b, foe, mate, 1e6);
    expect(mate.hp).toBeCloseTo(5001, 6);
    mate.hp = 1;
    internals(b).emit('attacked', { attacker: foe, target: mate, damage: 1e6, hpLost: 0, wouldKill: true });
    expect(mate.hp).toBeCloseTo(5001, 6);
    strike(b, foe, mate, 1e6);
    expect(mate.hp).toBe(1);
  });

  it('E2: merrymake, the advance for the other Elation characters, twice the Certified Banger and Punchline', () => {
    const { b, self, units } = setup([member(pearl, { eidolon: 2 }), fan('x'), fan('y'), fan('z')]);
    expect(stat(b, units[1]!, 'merrymake')).toBeCloseTo(0.15, 9);
    const before = b.punchline;
    const during: number[] = [];
    b.on('beforeAction', ({ unit, kind }) => { if (kind === 'extraTurn') during.push(certifiedBanger(unit), b.punchline - before); });
    use(b, self, 'ult', units[1]);
    expect(during).toEqual([80, 120]);
    expect(units.map((u) => Math.round(left(b, u)))).toEqual([10000, 7000, 7000, 7000]);
    expect(b.punchline).toBe(before);
  });

  it('E3 and E5: ability levels', () => {
    const { b, self, mate } = setup([member(pearl, { eidolon: 5 }), ally('b')]);
    const heals: number[] = [];
    b.on('healed', (h) => heals.push(h.amount));
    use(b, self, 'skill');
    expect(heals[0]).toBeCloseTo(0.132 * b.total(self, 'def') + 264, 6);
    use(b, self, 'ult', mate);
    const n = b.log.length;
    use(b, self, 'enhancedBasic');
    expect(hitsSince(b, n)[0]!.breakdown.base).toBeCloseTo(1.1 * b.total(self, 'def'), 6);
  });

  it("E6: 20% RES PEN for everybody during Deep Learning, the last Enhanced Basic ATK included, and 240% with the Archetype's stats", () => {
    const { b, self, mate } = setup([member(pearl, { eidolon: 6 }), ally('b')]);
    expect(stat(b, self, 'resPen')).toBe(0);
    use(b, self, 'ult', mate);
    expect([stat(b, self, 'resPen'), stat(b, mate, 'resPen')]).toEqual([0.2, 0.2]);
    use(b, self, 'enhancedBasic');
    use(b, self, 'enhancedBasic');
    const n = b.log.length;
    use(b, self, 'enhancedBasic');
    const hits = hitsSince(b, n);
    expect(hits[0]!.breakdown.resMult).toBeCloseTo(1.2, 9);
    expect(elationMult(hits.filter((h) => h.breakdown.elationMult))).toBeCloseTo(2.4, 6);
    expect(stat(b, mate, 'resPen')).toBe(0);
  });
});

describe('Pearl: auto-play', () => {
  it('Archetype: the pick, else the Elation teammate with the highest Participant ID, else the highest ATK', () => {
    const { b, self, units } = setup([member(pearl), member(silverWolfLv999), member(sparxie), ally('c')]);
    const pick = () => archetypePick({ api: b, self } as never);
    expect(pick()).toBe(units[1]);
    self.data.skillTargetId = units[3]!.id;
    expect(pick()).toBe(units[3]);
    const plain = setup([member(pearl), ally('b'), ally('c', { atkFlat: 500 })]);
    expect(archetypePick({ api: plain.b, self: plain.self } as never)).toBe(plain.units[2]);
  });

  it('Enhanced Basic ATK during Deep Learning, Skill only when an ally is at 50% HP or lower, else Basic ATK', () => {
    const { b, self, mate } = setup([member(pearl), ally('b')]);
    const next = () => pearl.policy!.chooseAction({ api: b, self } as never).slot;
    expect(next()).toBe('basic');
    mate.hp = 5000;
    expect(next()).toBe('skill');
    use(b, self, 'ult', mate);
    expect(next()).toBe('enhancedBasic');
  });

  it('a whole fight with 4 Elation characters runs and gives the Archetype extra turns', () => {
    const team = [pearl, yaoGuang, sparxie, silverWolfLv999].map((kit) => ({ kit, build: { ...simpleBuild(kit.id), relicStats: { energyRegen: 0.2 } } }));
    const b = new Battle({ maxAv: 600 });
    const units = team.map((m) => b.addCharacter(m));
    b.addEnemy({ id: 'e', def: sleepy({ baseStats: { hp: 1e12, atk: 700, spd: 120 } }) });
    let extra = 0;
    b.on('extraTurnStart', ({ unit }) => { if (unit === units[3]) extra += 1; });
    b.start(team);
    b.run();
    expect(extra).toBeGreaterThan(0);
    expect(absorbs(b).some((e) => e.label === REPELLENCY)).toBe(true);
    expect(certifiedBanger(units[0]!)).toBeLessThanOrEqual(50);
  });
});

describe('light cone and relic sets', () => {
  it.each([[1, 0.48, 0.22, 0.1], [5, 0.96, 0.44, 0.2]])('Colors for Tomorrow S%i: DEF %d, enemies take %d more DMG, 10 fixed Energy, a heal of %d DEF', (s, def, vuln, heal) => {
    const { b, self, mate, foe } = setup([withLc(member(pearl, { relicStats: { energyRegen: 1 } }), colorsForTomorrow, s as 1 | 5), ally('b')]);
    expect(stat(b, self, 'defPct')).toBeCloseTo(0.225 + def, 9);
    const energy = (self.energy = 0);
    const heals: number[] = [];
    b.on('healed', (h) => heals.push(h.amount));
    use(b, self, 'elationSkill');
    expect(stat(b, foe, 'vulnerability')).toBeCloseTo(vuln, 9);
    expect(b.getBuff(foe, `${INK_SPLASH}.${self.id}`)!.remaining).toBe(3);
    expect(self.energy - energy).toBeCloseTo(5 * 2 + 10, 9); // ERR doubles only the Elation Skill's own 5
    expect(heals).toHaveLength(2);
    expect(heals[0]).toBeCloseTo(heal * b.total(self, 'def'), 6);
    expect(stat(b, mate, 'vulnerability')).toBe(0);
  });

  it('Colors for Tomorrow: nothing from an Elation Skill that attacks', () => {
    const { b, self, foe } = setup([withLc(member(yaoGuang), colorsForTomorrow)]);
    const others = () => foe.buffs.filter((x) => x.def.id.startsWith(INK_SPLASH));
    use(b, self, 'elationSkill');
    expect(others()).toHaveLength(0);
  });

  it('Dreamlit Actor: Elation for one other ally, CRIT DMG for all with 10 Certified Banger', () => {
    const { b, self, units } = setup([withSet(member(pearl), dreamlitActor), ally('b'), ally('c')]);
    expect(b.sheetTotal(self, 'spd')).toBeCloseTo(99 * 1.06 + 9, 6);
    const cd = stat(b, units[2]!, 'critDmg');
    use(b, self, 'skill'); // on all allies
    expect(stat(b, units[1]!, 'elation')).toBe(0);
    use(b, self, 'ult', units[1]);
    expect([stat(b, units[1]!, 'elation'), stat(b, units[2]!, 'elation')]).toEqual([0.16, 0]);
    expect(stat(b, units[2]!, 'critDmg') - cd).toBeCloseTo(0.12, 9);
    const plain = setup([withSet(ally('a'), dreamlitActor), ally('b')]);
    internals(plain.b).emit('afterAction', { unit: plain.self, kind: 'ult', slot: 'ult', label: '', targets: [plain.self], targetType: 'singleAlly' });
    expect(stat(plain.b, plain.self, 'elation')).toBe(0);
    internals(plain.b).emit('afterAction', { unit: plain.self, kind: 'ult', slot: 'ult', label: '', targets: [plain.mate], targetType: 'singleAlly' });
    expect([stat(plain.b, plain.mate, 'elation'), stat(plain.b, plain.mate, 'critDmg')]).toEqual([0.16, stat(plain.b, plain.self, 'critDmg')]);
  });

  it('The Edacious Heretic: 36% for Basic ATK DMG, the 20% ATK already count for that Basic ATK', () => {
    const { b, self, foe } = setup([withSet(ally('a'), theEdaciousHeretic)]);
    expect(stat(b, self, 'critDmg')).toBeCloseTo(0.66, 9);
    const n = b.log.length;
    use(b, self, 'basic', foe);
    use(b, self, 'skill', foe);
    const [basicHit, skillHit] = hitsSince(b, n);
    expect(basicHit!.breakdown.base).toBeCloseTo(1200, 6);
    expect(basicHit!.breakdown.dmgBoostMult).toBeCloseTo(1.36, 9);
    expect(skillHit!.breakdown.dmgBoostMult).toBeCloseTo(1, 9);
    expect(b.getBuff(self, 'relic.theEdaciousHeretic')!.remaining).toBe(2);
  });
});
