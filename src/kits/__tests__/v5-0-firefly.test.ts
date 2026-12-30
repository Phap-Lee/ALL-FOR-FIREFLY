/**
 * HSR 5.0 BETA (nanoka build 4.8.51): Firefly • Afterflare. The Path of Finality itself is tested in v5-0.test.ts.
 */
import { describe, expect, it } from 'vitest';
import type { AbilitySlot, CharacterBuild, CharacterKit, DamageLogEntry, DamageTag, Element, EnemyDef, StatKey, UnitState } from '../../core/types';
import { WEAKNESS_PROTECTED_FLAG } from '../../core/types';
import { valueAt } from '../../core/scaling';
import { Battle, type EnemyInput, type TeamMemberInput } from '../../engine/battle';
import { LIGHT_CONES } from '../lightcones';
import { DAWNLIGHT } from '../lightcones/finality';
import { RELIC_SETS, PLANAR_SETS } from '../relics';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { DREAMWARD, EMBERGLOW, fireflyAfterflare, STARWISH } from '../characters/firefly-afterflare';
import { fugue } from '../characters/fugue';
import { A6_SPD, theDahlia } from '../characters/thedahlia';
import { CHARGE, trailblazerFinality } from '../characters/trailblazer-finality';
import { finalityState } from '../finality';
import { CHARACTERS } from '../index';

const NO_TRACES = { a2: false, a4: false, a6: false };
const only = (t: 'a2' | 'a4' | 'a6') => ({ ...NO_TRACES, [t]: true });
const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), technique: false, traces: NO_TRACES, ...extra });
const line = (n: number, o: Partial<EnemyDef> = {}): EnemyInput[] =>
  Array.from({ length: n }, (_, i) => ({ id: `e${i}`, def: dummyEnemy({ id: 'dummy', rank: 'elite', baseStats: { hp: 1e12, atk: 500, spd: 100 }, toughness: 120, weaknesses: ['fire'], ...o }) }));
type Internals = { resolveQueue(): void; takeTurn(u: UnitState, extra: boolean): void; performAbility(u: UnitState, slot: AbilitySlot, t: UnitState | undefined, kind: string): void };
const internals = (b: Battle) => b as unknown as Internals;
const use = (b: Battle, u: UnitState, slot: AbilitySlot, target?: UnitState) => {
  internals(b).performAbility(u, slot, target, slot === 'ult' ? 'ult' : 'turn');
  internals(b).resolveQueue();
};
const turn = (b: Battle, u: UnitState) => {
  internals(b).takeTurn(u, false);
  internals(b).resolveQueue();
};
/** Ultimates and the Finality Skill only when a test wants them. */
const member = (kit: CharacterKit, extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({
  kit: { ...kit, policy: { ...kit.policy!, wantsUlt: (c) => !!c.self.data.wantsUlt, wantsFinalitySkill: (c) => !!c.self.data.ready } },
  build: build(kit.id, extra),
});
const ff = (extra: Partial<CharacterBuild> = {}) => member(fireflyAfterflare, extra);
const tb = (extra: Partial<CharacterBuild> = {}) => member(trailblazerFinality, extra);
const ally = (id: string, element: Element = 'fire', toughness = 10): TeamMemberInput => {
  const k = simpleKit({ id, element, spd: 1, atk: 1000, maxEnergy: 1e6, basic: { dmg: 1, toughness } });
  return { kit: { ...k, policy: { chooseAction: () => ({ slot: 'basic' }), wantsUlt: () => false } }, build: build(id) };
};
function setup(team: TeamMemberInput[], foes: EnemyInput[] = line(1)) {
  const b = new Battle({ maxAv: 1000 });
  const units = team.map((m) => b.addCharacter(m));
  const enemies = foes.map((e) => b.addEnemy(e));
  b.start(team);
  return { b, units, self: units[0]!, mate: units[1]!, foes: enemies, foe: enemies[0]! };
}
const startChorus = (b: Battle) => {
  const leader = b.finalityLeader!;
  leader.data.ready = true;
  b.gainFinalityEnergy(leader, 1000, { fixed: true });
  internals(b).resolveQueue();
  leader.data.ready = false;
};
const hitsSince = (b: Battle, n: number, text = '') => b.log.slice(n).filter((e): e is DamageLogEntry => e.type === 'damage' && e.label.includes(text));
const glow = (u: UnitState) => u.resources[EMBERGLOW] ?? 0;
const stat = (b: Battle, u: UnitState, s: StatKey, ...tags: DamageTag[]) => b.getStat(u, s, tags.length ? { attacker: u, target: u, element: 'fire', tags } : undefined);

describe('Firefly • Afterflare: numbers', () => {
  it('is a 5.0 beta kit with the base stats and level tables of nanoka', () => {
    expect(CHARACTERS['firefly-afterflare']).toBe(fireflyAfterflare);
    expect(fireflyAfterflare.meta).toMatchObject({ status: 'beta', releasedIn: '5.0' });
    expect(fireflyAfterflare.baseStats.hp).toBeCloseTo(466.752 + 6.864 * 79, 9);
    expect(fireflyAfterflare.baseStats.atk).toBeCloseTo(242.352 + 3.564 * 79, 9);
    expect(fireflyAfterflare.baseStats.def).toBeCloseTo(291.72 + 4.29 * 79, 9);
    const at = (slot: AbilitySlot, key: string) => [1, 10, 12, 15].map((l) => valueAt(fireflyAfterflare.abilities[slot]!.params[key]!, l));
    expect(at('skill', 'all')).toEqual([0.25, 0.5, 0.55, 0.625]);
    expect(at('enhancedSkill', 'single')).toEqual([0.8, 1.6, 1.76, 2]);
    expect(at('ult', 'all')).toEqual([1.6, 3.2, 3.52, 4]);
    expect(at('talent', 'joint')).toEqual([1.75, 3.5, 3.85, 4.375]);
    expect(at('talent', 'spd')).toEqual([30, 60, 66, 75]);
    expect(at('finalitySkill', 'breakEffect')).toEqual([0.15, 0.3, 0.33, 0.375]);
  });
});

describe('Firefly • Afterflare: attacks', () => {
  it('Skill: 50% with 20 Toughness to all, then 5 hits with 5 on random enemies', () => {
    const { b, self, foe } = setup([ff()], line(3));
    const n = b.log.length;
    use(b, self, 'skill', foe);
    const hits = hitsSince(b, n);
    expect(hits).toHaveLength(8);
    expect(new Set(hits.slice(0, 3).map((h) => h.targetId)).size).toBe(3);
    expect(hits[3]!.damage).toBeCloseTo(hits[0]!.damage / 4, 6);
    expect(hits[0]!.breakdown!.base).toBeCloseTo(1600 * 0.5 * 2, 9);
  });

  it('Enhanced Skill: only in her state, free, and the single hits follow the highest current HP', () => {
    const { b, self, foes } = setup([ff()], line(2, { toughness: 1e6 }));
    startChorus(b);
    expect(finalityState(self)).toBe('contraBreak');
    foes[0]!.hp = 1e9 + 10;
    foes[1]!.hp = 1e9;
    const sp = b.sp;
    const n = b.log.length;
    turn(b, self);
    expect(b.sp).toBe(sp);
    const hits = hitsSince(b, n, 'Until I Become Light');
    expect(hits).toHaveLength(7);
    expect(hits.slice(2, 5).map((h) => h.targetId)).toEqual(['e0', 'e1', 'e0']);
    expect(hits[0]!.breakdown!.base).toBeCloseTo(1600 * 1.6 * 2, 9);
  });

  it('her state: SPD +60 and CRIT Rate +20%, A6 brings her to the front, all of it ends with Finality Chorus', () => {
    const { b, self } = setup([ff({ traces: only('a6') })]);
    const before = [b.total(self, 'spd'), stat(b, self, 'critRate')];
    startChorus(b);
    expect([b.total(self, 'spd') - before[0]!, stat(b, self, 'critRate') - before[1]!]).toEqual([expect.closeTo(60, 9), expect.closeTo(0.2, 9)]);
    expect(b.turnOrder()[0]).toBe(self);
    let ended = 0;
    b.on('finalityChorusEnd', () => (ended = b.av));
    b.run();
    expect(ended).toBeCloseTo(10000 / 70, 6);
    expect([finalityState(self), b.total(self, 'spd')]).toEqual([undefined, before[0]]);
  });
});

describe('Firefly • Afterflare: Finality Energy and Emberglow', () => {
  it('Leader: 40 Finality Energy per 10 Toughness Reduction outside Finality Chorus, 20 during it, whatever the Weakness', () => {
    const { b, self, mate, foe } = setup([ff(), ally('a', 'ice', 20)]);
    use(b, self, 'basic', foe);
    expect(b.finalityEnergy).toBeCloseTo(40, 9);
    use(b, mate, 'basic', foe);
    expect(b.finalityEnergy).toBeCloseTo(120, 9);
    // The same amount from a Broken enemy and from one whose Toughness is locked.
    foe.broken = true;
    use(b, mate, 'basic', foe);
    expect(b.finalityEnergy).toBeCloseTo(200, 9);
    foe.broken = false;
    b.addBuff(foe, { id: 'lock', name: 'lock', kind: 'neutral', flags: [WEAKNESS_PROTECTED_FLAG] }, { source: foe });
    use(b, mate, 'basic', foe);
    expect(b.finalityEnergy).toBeCloseTo(280, 9);
    startChorus(b);
    use(b, mate, 'basic', foe);
    expect(b.finalityEnergy).toBeCloseTo(40, 9);
  });

  it('one attack never fills the bar by two rules: only the Leader\'s own one works', () => {
    const lead = setup([ff(), tb()]);
    use(lead.b, lead.self, 'basic', lead.foe);
    expect(lead.b.finalityEnergy).toBeCloseTo(40, 9);
    const second = setup([tb(), ff()]);
    use(second.b, second.mate, 'basic', second.foe);
    expect(second.b.finalityEnergy).toBe(100);
    expect(second.b.getStat(second.mate, 'finalityEnergyRate')).toBe(0);
  });

  it('Emberglow: 8% of the Toughness Reduction of ally attacks in her state only, at most 20 per action', () => {
    const { b, self, mate, foe } = setup([ff(), ally('a', 'fire', 100), ally('c', 'fire', 1000)]);
    use(b, mate, 'basic', foe);
    expect(glow(self)).toBe(0);
    startChorus(b);
    use(b, mate, 'basic', foe);
    expect(glow(self)).toBeCloseTo(8, 9);
    use(b, b.units[2]!, 'basic', foe);
    expect(glow(self)).toBeCloseTo(28, 9);
  });

  it('A2: 5 Emberglow for a Break or Contra-Break on an elite, 1 on a normal enemy', () => {
    for (const [rank, gain] of [['elite', 5], ['normal', 1]] as const) {
      const { b, self, mate, foe } = setup([ff({ traces: only('a2') }), ally('a', 'fire', 120)], line(1, { rank }));
      startChorus(b);
      use(b, mate, 'basic', foe);
      expect(foe.broken).toBe(true);
      expect(glow(self)).toBeCloseTo(9.6 + gain, 9);
      use(b, mate, 'basic', foe);
      expect(glow(self)).toBeCloseTo(2 * (9.6 + gain), 9);
    }
  });

  it('Ultimate: 100 Emberglow, only in her state, 320% to all + 6 x 160%, and no Emberglow while she uses it', () => {
    const { b, self, foe } = setup([ff({ traces: only('a2') })], line(1, { toughness: 40 }));
    self.data.wantsUlt = true;
    b.gainResource(self, EMBERGLOW, 100);
    internals(b).resolveQueue();
    expect(glow(self)).toBe(100);
    const n = b.log.length;
    startChorus(b);
    const hits = hitsSince(b, n, 'Brave Souls');
    expect(hits).toHaveLength(7);
    expect(hits.map((h) => h.breakdown!.base)).toEqual([1600 * 3.2 * 3, ...Array(6).fill(1600 * 1.6 * 0.5)].map((x) => expect.closeTo(x, 6)));
    expect(foe.broken).toBe(true);
    expect(glow(self)).toBe(0);
  });
});

describe('Firefly • Afterflare: Finality Chorus', () => {
  it('+30% Break Effect for the team, endless Contra-Toughness, and an ally\'s Break is Contra-Break DMG', () => {
    const { b, mate, foe } = setup([ff(), ally('a', 'fire', 120)]);
    const be = stat(b, mate, 'breakEffect');
    startChorus(b);
    expect(stat(b, mate, 'breakEffect') - be).toBeCloseTo(0.3, 9);
    expect(foe.contraToughness).toMatchObject({ stacks: Infinity, amount: 0 });
    let last: DamageTag[] = [];
    b.on('damageDealt', ({ result }) => { if (result.causedBreak && result.request.label.includes('Break')) last = result.request.tags; });
    use(b, mate, 'basic', foe);
    expect(last).toContain('contraBreak');
  });

  it('Dreamward: a Broken enemy is 20% slower and recovers half of its Toughness; it goes away with Finality Chorus', () => {
    const { b, mate, foe } = setup([ff(), ally('a', 'fire', 120)]);
    const spd = b.total(foe, 'spd');
    startChorus(b);
    use(b, mate, 'basic', foe);
    expect(b.getBuff(foe, DREAMWARD)).toBeDefined();
    expect(b.total(foe, 'spd')).toBeCloseTo(0.8 * spd, 9);
    turn(b, foe);
    expect([foe.broken, foe.toughness, foe.maxToughness]).toEqual([false, 60, 120]);
    (b as unknown as { endChorus(): void }).endChorus();
    expect([b.getBuff(foe, DREAMWARD), foe.contraToughness]).toEqual([undefined, undefined]);
  });

  it('E6: 70% smaller together with Dreamward', () => {
    const { b, mate, foe } = setup([ff({ eidolon: 6 }), ally('a', 'fire', 120)]);
    startChorus(b);
    use(b, mate, 'basic', foe);
    turn(b, foe);
    expect(foe.toughness).toBeCloseTo(36, 9);
  });

  it('with the Trailblazer in the lead: her state, the upgraded Break DMG and Contra-Toughness, but no Dreamward and no Break Effect', () => {
    const { b, self, mate, foe } = setup([tb(), ff(), ally('a', 'fire', 120)]);
    const be = stat(b, mate, 'breakEffect');
    startChorus(b);
    expect([finalityState(mate), b.finalityLeader]).toEqual(['contraBreak', self]);
    use(b, b.units[2]!, 'basic', foe);
    expect(foe.contraToughness).toBeDefined();
    expect(b.getBuff(foe, DREAMWARD)).toBeUndefined();
    expect(stat(b, mate, 'breakEffect')).toBeCloseTo(be, 9);
  });

  it('enemies that arrive later have Contra-Toughness too', () => {
    const { b, self } = setup([ff(), ally('a')], [{ ...line(1)[0]!, respawn: true }]);
    startChorus(b);
    const first = b.enemies(self)[0]!;
    first.hp = 1;
    use(b, self, 'enhancedSkill', first);
    const next = b.enemies(self)[0]!;
    expect(next.id).not.toBe(first.id);
    expect(next.contraToughness).toMatchObject({ stacks: Infinity });
  });
});

describe('Firefly • Afterflare: Starwish and the joint attack', () => {
  it('an Ultimate of either gives 1; 2 of them launch both halves, 350% Fire and 250% Wind', () => {
    const { b, self, mate, foe } = setup([ff(), tb()], line(1, { toughness: 1e6 }));
    startChorus(b);
    const n = b.log.length;
    use(b, mate, 'ult', foe);
    expect(self.data[STARWISH]).toBe(1);
    const charge = Number(mate.data[CHARGE]);
    foe.weaknesses.splice(0, 7, 'fire');
    use(b, self, 'ult', foe);
    const joint = hitsSince(b, n, 'A Vow That Never Fades');
    expect(joint.map((h) => [h.sourceUnitId, h.element, h.breakdown!.base])).toEqual([
      [self.id, 'fire', expect.closeTo(1600 * 3.5 * 2, 6)],
      [mate.id, 'wind', expect.closeTo(1600 * 2.5 * 2, 6)],
    ]);
    expect(self.data[STARWISH]).toBe(0);
    expect(mate.data[CHARGE]).toBe(charge);
    expect(foe.weaknesses).toEqual(['fire', 'wind']);
  });

  it('Starwish saved up before Finality Chorus launch it when her state begins; without the Trailblazer they stay', () => {
    const { b, self, mate, foe } = setup([ff(), tb()]);
    use(b, mate, 'ult', foe);
    use(b, mate, 'ult', foe);
    expect(self.data[STARWISH]).toBe(2);
    const n = b.log.length;
    startChorus(b);
    expect(hitsSince(b, n, 'A Vow That Never Fades')).toHaveLength(2);
    const alone = setup([ff()]);
    alone.self.data[STARWISH] = 2;
    startChorus(alone.b);
    expect(alone.self.data[STARWISH]).toBe(2);
  });
});

describe('Firefly • Afterflare: Technique, Weakness Protected and Eidolons', () => {
  it('Technique: 20% Contra-Break DMG; the same DMG without Toughness when a teammate starts the fight', () => {
    const first = setup([ff({ technique: true })]);
    const hit = hitsSince(first.b, 0, 'Night Drapes')[0]!;
    expect(hit.breakdown!.base).toBeCloseTo(1600 * 0.2, 9);
    expect(first.foe.toughness).toBe(110);
    const starter = ally('a');
    const second = setup([{ kit: { ...starter.kit, attackTechnique: true }, build: { ...starter.build, technique: true } }, ff({ technique: true })]);
    expect(hitsSince(second.b, 0, 'Night Drapes')[0]!.damage).toBeCloseTo(hit.damage, 6);
    expect(second.foe.toughness).toBe(120);
  });

  it('A4: 250% multiplier and double Emberglow against a Weakness Protected enemy, whose Toughness does not move', () => {
    const { b, self, foe } = setup([ff({ traces: only('a4') })]);
    startChorus(b);
    let n = b.log.length;
    use(b, self, 'enhancedSkill', foe);
    const normal = hitsSince(b, n)[0]!.breakdown!.base;
    const gained = glow(self);
    const left = foe.toughness;
    b.addBuff(foe, { id: 'lock', name: 'lock', kind: 'neutral', flags: [WEAKNESS_PROTECTED_FLAG] }, { source: foe });
    n = b.log.length;
    use(b, self, 'enhancedSkill', foe);
    expect(hitsSince(b, n)[0]!.breakdown!.base).toBeCloseTo(2.5 * normal, 6);
    expect(glow(self) - gained).toBeCloseTo(2 * gained, 9);
    expect(foe.toughness).toBe(left);
  });

  it('E1: 300 at the start, 50 per action up to 800, and triggered Contra-Breaks have a 150% multiplier', () => {
    const { b, self, foe } = setup([ff({ eidolon: 1 })]);
    expect(b.finalityEnergy).toBe(300);
    startChorus(b);
    // The Finality Skill itself gives none (lee 2026-12-25).
    expect(b.finalityEnergy).toBe(0);
    expect(foe.contraToughness).toMatchObject({ multiplierBonus: 0.5 });
    let sum = 0;
    b.on('finalityEnergyChanged', ({ delta }) => { if (delta === 50) sum += delta; });
    for (let i = 0; i < 20; i++) use(b, self, 'enhancedSkill', foe);
    expect(sum).toBeLessThanOrEqual(800);
    expect(self.data['ffaE1Gained']).toBe(800);
  });

  it('the Finality Skill is marked as no action, everything else is one', () => {
    const { b, self, foe } = setup([ff()]);
    const marks: [string | undefined, boolean][] = [];
    b.on('afterAction', ({ slot, notAnAction }) => marks.push([slot, !!notAnAction]));
    startChorus(b);
    use(b, self, 'enhancedSkill', foe);
    expect(marks).toEqual([['finalitySkill', true], ['enhancedSkill', false]]);
  });

  it('E2: the Ultimate takes a fixed 20% of Max Toughness more, from the Contra-Toughness side too', () => {
    const { b, self, foe } = setup([ff({ eidolon: 2 })], line(1, { toughness: 1000, weaknesses: [] }));
    startChorus(b);
    use(b, self, 'ult', foe);
    expect(foe.toughness).toBeCloseTo(800, 9);
    foe.toughness = 0;
    foe.broken = true;
    use(b, self, 'ult', foe);
    expect(foe.contraToughness!.amount).toBeCloseTo(200, 9);
  });

  it('E2: one extra turn per turn when the Enhanced Skill Breaks or triggers Contra-Break', () => {
    const { b, self } = setup([ff({ eidolon: 2 })], line(1, { toughness: 20 }));
    startChorus(b);
    let extra = 0;
    b.on('extraTurnStart', ({ unit }) => { if (unit === self) extra++; });
    turn(b, self);
    expect(extra).toBe(1);
    turn(b, self);
    expect(extra).toBe(2);
  });

  it('E2: an inserted Ultimate that fills Starwish plays the joint attack before the Enhanced Skill of the extra turn', () => {
    const { b, self } = setup([ff({ eidolon: 2 }), tb()], line(1, { toughness: 20 }));
    startChorus(b);
    self.data[STARWISH] = 1;
    b.gainResource(self, EMBERGLOW, 100);
    const order: string[] = [];
    b.on('beforeAction', ({ unit, slot, kind }) => { if (unit === self) order.push(slot ?? kind); });
    b.on('extraTurnStart', () => order.push('extra turn'));
    internals(b).takeTurn(self, false);
    self.data.wantsUlt = true;
    internals(b).resolveQueue();
    expect(order).toEqual(['enhancedSkill', 'ult', 'followUp', 'extra turn', 'enhancedSkill']);
  });

  it('E4: the team takes 10% less DMG and has 10% more RES PEN, only in her state', () => {
    const { b, mate } = setup([ff({ eidolon: 4 }), ally('a')]);
    expect(stat(b, mate, 'resPen')).toBe(0);
    startChorus(b);
    expect([stat(b, mate, 'resPen'), stat(b, mate, 'dmgReduction')]).toEqual([expect.closeTo(0.1, 9), expect.closeTo(0.1, 9)]);
  });

  it('E6: 25% Final Amplification and True DMG of 20% of the Contra-Break DMG of the attack, triggered ones included', () => {
    const { b, self, foe } = setup([ff({ eidolon: 6 })], line(1, { toughness: 40 }));
    startChorus(b);
    let sum = 0;
    let real = 0;
    b.on('damageDealt', ({ result: { request: r, damage } }) => {
      if (r.tags.includes('trueDmg')) real += damage;
      else if (r.source === self && r.tags.includes('contraBreak')) sum += damage;
    });
    let triggers = 0;
    b.on('contraBreak', () => triggers++);
    const n = b.log.length;
    use(b, self, 'enhancedSkill', foe);
    use(b, self, 'enhancedSkill', foe);
    expect(triggers).toBeGreaterThan(0);
    expect(real).toBeCloseTo(0.2 * sum, 4);
    expect(hitsSince(b, n, 'Until I Become Light')[0]!.breakdown!.finalAmpMult).toBeCloseTo(1.25, 9);
  });

  it.each([['before', 0], ['after', 1]])('E6 and Fugue %s her in the lineup: converted Super Break counts for the True DMG, Fugue keeps normal Super Break', (_, at) => {
    const team = [ff({ eidolon: 6 })];
    team.splice(at, 0, member(fugue));
    const { b, units, foe } = setup(team);
    const [self, other] = at ? [units[0]!, units[1]!] : [units[1]!, units[0]!];
    startChorus(b);
    foe.toughness = 0;
    foe.broken = true;
    let sum = 0;
    let real = 0;
    const supers: { by: UnitState; contra: boolean }[] = [];
    b.on('damageDealt', ({ result: { request: r, damage } }) => {
      if (r.tags.includes('superBreak')) supers.push({ by: r.source, contra: r.tags.includes('contraBreak') });
      if (r.tags.includes('trueDmg')) real += damage;
      else if (r.source === self && r.tags.includes('contraBreak')) sum += damage;
    });
    use(b, self, 'enhancedSkill', foe);
    expect(real).toBeCloseTo(0.2 * sum, 4);
    use(b, other, 'basic', foe);
    expect(supers).toEqual([{ by: self, contra: true }, { by: other, contra: false }]);
  });

  it('E6: when the Trailblazer leads, full bars are not hers, and their half of the joint attack never counts', () => {
    const { b, self, mate, foe } = setup([tb(), ff({ eidolon: 6 })], line(1, { toughness: 40 }));
    startChorus(b);
    let hers = 0;
    let real = 0;
    const poppers = new Set<UnitState>();
    b.on('contraBreak', ({ result }) => poppers.add(result.request.source));
    b.on('damageDealt', ({ result: { request: r, damage } }) => {
      if (r.tags.includes('trueDmg')) real += damage;
      else if (r.source === mate) hers += damage;
    });
    mate.data[STARWISH] = 1;
    use(b, mate, 'ult', foe);
    expect([...poppers]).toEqual([self]);
    expect(real).toBeCloseTo(0.2 * hers, 4);
  });

  it('E6: a bar that fills up in the Trailblazer\'s half of the joint attack has her 25%, but gives no True DMG', () => {
    const { b, self, mate, foe } = setup([ff({ eidolon: 6 }), tb()], line(1, { toughness: 40 }));
    startChorus(b);
    foe.toughness = 0;
    foe.broken = true;
    const filledBy: UnitState[] = [];
    // The bar starts empty before her half, and is 10 short of full before the Trailblazer's (20 Toughness each).
    b.on('beforeAction', ({ unit, kind }) => {
      if (unit !== self || kind !== 'followUp') return;
      foe.contraToughness!.amount = 0;
      filledBy.length = 0; // the Ultimate before the joint attack does not matter here
    });
    b.on('afterAttack', ({ unit, kind }) => { if (unit === self && kind === 'followUp') foe.contraToughness!.amount = 30; });
    let amp: number | undefined;
    b.on('contraBreak', ({ by, leader, result }) => {
      expect(leader).toBe(self);
      amp = result.breakdown!.finalAmpMult;
      filledBy.push(by);
    });
    let hers = 0;
    let real = 0;
    b.on('damageDealt', ({ result: { request: r, damage } }) => {
      if (r.tags.includes('trueDmg')) real += damage;
      else if (r.source === self && r.slot === 'talent') hers += damage;
    });
    self.data[STARWISH] = 1;
    use(b, mate, 'ult', foe);
    expect(filledBy).toEqual([mate]);
    expect(amp).toBeCloseTo(1.25, 9);
    expect(real).toBeCloseTo(0.2 * hers, 4);
  });

  it('Final Amplification multiplies with "X% of the original DMG", for Contra-Break and Contra-Time DMG', () => {
    const { b, self, foe } = setup([ff()]);
    const hit = (tags: DamageTag[]) => b.dealDamage({ source: self, target: foe, label: 'x', tags, element: 'fire', scaling: 'atk', multiplier: 1, toughness: 10 }).damage;
    const kinds: DamageTag[][] = [['basic', 'contraTime'], ['break', 'contraTime', 'contraBreak'], ['basic']];
    const before = kinds.map(hit);
    const when = { tags: ['contraTime' as const] };
    b.addBuff(self, { id: 'amp', name: 'amp', kind: 'buff', modifiers: [{ stat: 'finalAmplification', value: 0.25, when }] }, { source: self });
    b.addBuff(self, { id: 'amp2', name: 'amp2', kind: 'buff', modifiers: [{ stat: 'finalAmplification', value: 0.15, when }, { stat: 'finalDmgBoost', value: 0.5 }] }, { source: self });
    expect(kinds.map(hit).map((d, i) => d / before[i]!)).toEqual([1.4 * 1.5, 1.4 * 1.5, 1.5].map((x) => expect.closeTo(x, 9)));
  });

  it('auto-play: fills the bar, uses the Finality Skill, then Enhanced Skills and Ultimates', () => {
    const team: TeamMemberInput[] = [fireflyAfterflare, trailblazerFinality].map((kit) => ({ kit, build: build(kit.id, { technique: true, traces: { a2: true, a4: true, a6: true } }) }));
    const { b, self } = setup(team, line(3, { toughness: 60 }));
    const used: Record<string, number> = {};
    b.on('afterAction', ({ unit, slot, kind }) => { if (unit === self) used[slot ?? kind] = (used[slot ?? kind] ?? 0) + 1; });
    b.run();
    for (const key of ['skill', 'finalitySkill', 'enhancedSkill', 'ult', 'followUp']) expect(used[key], key).toBeGreaterThan(0);
  });
});

describe('light cones of the Path of Finality', () => {
  const cone = (id: string, m: TeamMemberInput, superimposition: 1 | 5 = 1): TeamMemberInput => ({ ...m, lightCone: LIGHT_CONES[id]!, build: { ...m.build, lightCone: { id, superimposition } } });
  const VOYAGE = 'voyage-begins-where-roads-end';
  const SHINE = 'thus-does-life-shine';

  it('Voyage: 40% Break Effect for anyone, the rest only on Trailblazer (Finality)', () => {
    const plain = setup([ff(), ally('a')]);
    const other = setup([cone(VOYAGE, ff()), ally('a')]);
    expect(stat(other.b, other.self, 'breakEffect') - stat(plain.b, plain.self, 'breakEffect')).toBeCloseTo(0.4, 9);
    expect(stat(other.b, other.self, 'contraBreakBoost', 'contraBreak')).toBe(0);
    const { b, self, mate, units } = setup([ff(), cone(VOYAGE, tb()), ally('a')]);
    expect(units.map((u) => stat(b, u, 'contraBreakBoost', 'contraBreak'))).toEqual([0.15, 0.15, 0]);
    expect([self, mate].map((u) => stat(b, u, 'breakDmgBoost', 'break'))).toEqual([0, 0]);
  });

  it('Voyage: 20 fixed Energy at the start and for Finality Chorus, Crosslume in the Trailblazer\'s Contra-Break state', () => {
    const plain = setup([ff(), tb()]);
    const { b, self, mate, foe } = setup([ff(), cone(VOYAGE, tb()), ally('a')]);
    expect(mate.energy - plain.mate.energy).toBeCloseTo(20, 9);
    use(b, mate, 'skill', self);
    mate.energy = 0;
    startChorus(b);
    expect(finalityState(mate)).toBe('contraBreak');
    expect(mate.energy).toBeCloseTo(20, 9);
    for (const u of [self, mate]) expect([stat(b, u, 'breakDmgBoost', 'break'), stat(b, u, 'breakDmgBoost', 'break', 'jointFollowUp')]).toEqual([0.2, 0.5]);
    expect(stat(b, b.units[2]!, 'breakDmgBoost', 'break')).toBe(0);
    const n = b.log.length;
    use(b, mate, 'ult', foe);
    expect(hitsSince(b, n, 'A Vow That Never Fades')).toHaveLength(2);
    expect(self.data[STARWISH]).toBe(0);
  });

  it('Thus Does Life Shine: Weakness Break Efficiency of the Leader, for the team in the state; Dawnlight after the first Contra-Break DMG', () => {
    const { b, self, mate, foe } = setup([cone(SHINE, ff()), ally('a')]);
    const wbe = () => [self, mate].map((u) => stat(b, u, 'breakEfficiency'));
    expect(wbe()).toEqual([0.5, 0]);
    startChorus(b);
    expect(wbe()).toEqual([0.5, 0.5]);
    expect(b.getBuff(self, DAWNLIGHT)).toBeUndefined();
    use(b, self, 'enhancedSkill', foe);
    expect(stat(b, self, 'defIgnore')).toBeCloseTo(0.12, 9);
    (b as unknown as { endChorus(): void }).endChorus();
    expect(b.getBuff(self, DAWNLIGHT)).toBeUndefined();
    expect(wbe()).toEqual([0.5, 0]);
    const second = setup([tb(), cone(SHINE, ff())]);
    startChorus(second.b);
    expect(stat(second.b, second.mate, 'breakEfficiency')).toBe(0);
  });
});

describe('4-star light cones and sets of 5.0', () => {
  const cone = (id: string, m: TeamMemberInput): TeamMemberInput => ({ ...m, lightCone: LIGHT_CONES[id]!, build: { ...m.build, lightCone: { id, superimposition: 1 } } });
  const wear = (id: string, m: TeamMemberInput, relicStats: CharacterBuild['relicStats'] = {}): TeamMemberInput => {
    const set = (RELIC_SETS[id] ?? PLANAR_SETS[id])!;
    return { ...m, relicSets: [set], build: { ...m.build, relicStats: { ...m.build.relicStats, ...relicStats }, relicSets: [{ id, pieces: set.kind === 'relic' ? 4 : 2 }] } };
  };
  const endChorus = (b: Battle) => (b as unknown as { endChorus(): void }).endChorus();

  it('A Borrowed Rest for the Weary: CRIT DMG of Contra-Time and Contra-Break DMG for the team, only in Finality Chorus', () => {
    const { b, self, mate } = setup([cone('a-borrowed-rest-for-the-weary', ff()), ally('a')]);
    const extra = () => [self, mate].map((u) => stat(b, u, 'critDmg', 'contraTime') - stat(b, u, 'critDmg', 'basic'));
    expect(extra()).toEqual([0, 0]);
    startChorus(b);
    expect(extra()).toEqual([expect.closeTo(0.16, 9), expect.closeTo(0.16, 9)]);
    endChorus(b);
    expect(extra()).toEqual([0, 0]);
  });

  it('Candy-Colored Scheme: 20% CRIT DMG in Finality Chorus, 28% for the Leader', () => {
    const gain = (team: TeamMemberInput[], i: number) => {
      const { b, units } = setup(team);
      const before = stat(b, units[i]!, 'critDmg');
      startChorus(b);
      return stat(b, units[i]!, 'critDmg') - before;
    };
    const id = 'candy-colored-scheme';
    expect(gain([cone(id, ff()), ally('a')], 0) - gain([ff(), ally('a')], 0)).toBeCloseTo(0.28, 9);
    expect(gain([tb(), cone(id, ff())], 1) - gain([tb(), ff()], 1)).toBeCloseTo(0.2, 9);
  });

  it('Loyal Dreamward Empressguard: 15% DEF ignore for Contra-Break DMG, 45% Break Effect once per turn', () => {
    const { b, self, foe } = setup([wear('loyal-dreamward-empressguard', ff()), ally('a')]);
    expect([stat(b, self, 'defIgnore', 'break', 'contraBreak'), stat(b, self, 'defIgnore', 'basic')]).toEqual([0.15, 0]);
    startChorus(b);
    const be = stat(b, self, 'breakEffect');
    let given = 0;
    b.on('buffApplied', ({ buff }) => { if (buff.def.id === 'relic.loyalDreamwardEmpressguard') given++; });
    use(b, self, 'enhancedSkill', foe);
    use(b, self, 'enhancedSkill', foe);
    expect(stat(b, self, 'breakEffect') - be).toBeCloseTo(0.45, 9);
    expect(given).toBe(1);
    turn(b, self);
    expect(given).toBe(2);
  });

  it('Devil Hunter Who Kisses Sin: needs a Finality-type Innate Trace, 10% CRIT DMG for the team, 18% in Finality Chorus', () => {
    const { b, self, mate } = setup([wear('devil-hunter-who-kisses-sin', ff()), ally('a')]);
    const plain = setup([ff(), ally('a')]);
    const more = () => [stat(b, self, 'critDmg') - stat(plain.b, plain.self, 'critDmg'), stat(b, mate, 'critDmg') - stat(plain.b, plain.mate, 'critDmg')];
    expect(stat(b, self, 'spdPct') - stat(plain.b, plain.self, 'spdPct')).toBeCloseTo(0.08, 9);
    expect(more()).toEqual([expect.closeTo(0.1, 9), expect.closeTo(0.1, 9)]);
    startChorus(b);
    startChorus(plain.b);
    expect(more()).toEqual([expect.closeTo(0.18, 9), expect.closeTo(0.18, 9)]);
    const other = setup([ff(), wear('devil-hunter-who-kisses-sin', ally('a'))]);
    expect(stat(other.b, other.mate, 'spdPct')).toBe(0);
    expect(stat(other.b, other.mate, 'critDmg')).toBeCloseTo(stat(plain.b, plain.mate, 'critDmg'), 9);
  });

  it('the two planar sets switch at 100% / 160% Break Effect and at 2000 / 3000 ATK', () => {
    const { b, self } = setup([wear('test-planar-ornament-1', ff()), ally('a')]);
    const base = stat(b, self, 'breakEffect');
    const crit = (be: number) => {
      b.removeBuff(self, 'be');
      b.addBuff(self, { id: 'be', name: 'be', kind: 'buff', modifiers: [{ stat: 'breakEffect', value: be - base }] }, { source: self });
      return stat(b, self, 'critRate');
    };
    const none = crit(0.99);
    expect([crit(1), crit(1.59), crit(1.6)].map((c) => c - none)).toEqual([0.08, 0.08, 0.12].map((x) => expect.closeTo(x, 9)));
    const two = setup([wear('test-planar-ornament-2', ally('a')), ff()]);
    const atk = two.b.total(two.self, 'atk');
    const cd = (n: number) => {
      two.b.removeBuff(two.self, 'atk');
      two.b.addBuff(two.self, { id: 'atk', name: 'atk', kind: 'buff', modifiers: [{ stat: 'atkFlat', value: n - atk }] }, { source: two.self });
      return stat(two.b, two.self, 'critDmg', 'contraTime') - stat(two.b, two.self, 'critDmg', 'basic');
    };
    expect([1999, 2000, 2999, 3000].map(cd)).toEqual([0, 0.24, 0.24, 0.4].map((x) => expect.closeTo(x, 9)));
  });
});

describe("Firefly • Afterflare: The Dahlia's A6 (leak of 2026-12-30)", () => {
  const dahlia = (extra: Partial<CharacterBuild> = {}) => member(theDahlia, { traces: only('a6'), ...extra });
  const buffOf = (b: Battle, u: UnitState) => b.getBuff(u, A6_SPD);

  it.each([['before', true], ['behind', false]])('SPD +30% for 2 turns when Finality Chorus starts, The Dahlia %s her in the lineup', (_, first) => {
    const { b, units, foe } = setup(first ? [dahlia(), ff()] : [ff(), dahlia()]);
    const [self, support] = first ? [units[1]!, units[0]!] : [units[0]!, units[1]!];
    expect(buffOf(b, self)).toBeUndefined();
    const [energy, toughness, weaknesses] = [support.energy, foe.toughness, [...foe.weaknesses]];
    const spd = b.total(self, 'spd');
    startChorus(b);
    expect(buffOf(b, self)!.remaining).toBe(2);
    expect(b.total(self, 'spd')).toBeCloseTo(spd + 60 + 0.3 * 105, 6);
    // Only the SPD, only for her: no attack, no real Weakness.
    expect(buffOf(b, support)).toBeUndefined();
    expect([support.energy, foe.toughness, foe.weaknesses]).toEqual([energy, toughness, weaknesses]);
    turn(b, self);
    expect(buffOf(b, self)!.remaining).toBe(1);
    turn(b, self);
    expect(buffOf(b, self)).toBeUndefined();
  });

  it('is there before the 100% advance of her own A6', () => {
    const { b, self } = setup([ff({ traces: only('a6') }), dahlia()]);
    const seen: boolean[] = [];
    b.on('actionAdvanced', ({ unit }) => { if (unit === self) seen.push(!!buffOf(b, self)); });
    startChorus(b);
    expect(seen).toEqual([true]);
  });

  it('comes again with the next Finality Chorus, and not without the Trace', () => {
    const { b, self } = setup([ff(), dahlia()]);
    startChorus(b);
    turn(b, self);
    (b as unknown as { endChorus(): void }).endChorus();
    expect(buffOf(b, self)!.remaining).toBe(1); // it does not end with Finality Chorus
    startChorus(b);
    expect(buffOf(b, self)!.remaining).toBe(2);
    const without = setup([ff(), dahlia({ traces: NO_TRACES })]);
    startChorus(without.b);
    expect(buffOf(without.b, without.self)).toBeUndefined();
  });

  it('enemies that arrive during Finality Chorus do not renew it', () => {
    const { b, self } = setup([ff(), dahlia()]);
    startChorus(b);
    turn(b, self);
    const late = b.addEnemy(line(1).map((e) => ({ ...e, id: 'late' }))[0]!);
    (b as unknown as { emit(e: 'unitSpawned', p: { unit: UnitState }): void }).emit('unitSpawned', { unit: late });
    expect(late.contraToughness).toBeDefined();
    expect(buffOf(b, self)!.remaining).toBe(1);
  });

  it('needs an enemy on the field, but not a living Dahlia', () => {
    const down = setup([ff(), dahlia()]);
    down.mate.alive = false;
    startChorus(down.b);
    expect(buffOf(down.b, down.self)).toBeDefined();
    const empty = setup([ff(), dahlia()]);
    empty.foe.alive = false;
    startChorus(empty.b);
    expect(buffOf(empty.b, empty.self)).toBeUndefined();
  });

  it('only when she is the Leader: with the Trailblazer in the lead nobody gets it', () => {
    const { b, units, foe } = setup([tb(), ff(), dahlia()]);
    startChorus(b);
    expect(foe.contraToughness).toBeDefined();
    expect(units.map((u) => !!buffOf(b, u))).toEqual([false, false, false]);
  });
});
