/** 5.0 beta: Hearthlorn and his light cone. The Path of Finality itself is tested in v5-0.test.ts. */
import { describe, expect, it } from 'vitest';
import type { AbilitySlot, ActionInfo, CharacterBuild, CharacterKit, DamageLogEntry, DamageTag, StatBlock, StatKey, UnitState } from '../../core/types';
import { valueAt } from '../../core/scaling';
import { Battle, type TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { fireflyAfterflare } from '../characters/firefly-afterflare';
import { COURSE, DEF_DOWN, FIRST_MATE, firstMateOf, firstMateTarget, hearthlorn, OVERTURE, VOYAGE } from '../characters/hearthlorn';
import { trailblazerFinality } from '../characters/trailblazer-finality';
import { finalityState } from '../finality';
import { CHARACTERS } from '../index';
import { LIGHT_CONES } from '../lightcones';
import { RELIC_SETS } from '../relics';
import { VORTEX } from '../lightcones/harmony';

const NO_TRACES = { a2: false, a4: false, a6: false };
const only = (...t: ('a2' | 'a4' | 'a6')[]) => ({ ...NO_TRACES, ...Object.fromEntries(t.map((x) => [x, true])) });
const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), technique: false, traces: NO_TRACES, ...extra });
type Internals = { resolveQueue(): void; takeTurn(u: UnitState, extra: boolean): void; performAbility(u: UnitState, slot: AbilitySlot, t: UnitState | undefined, kind: string): void; endChorus(): void; timeline: { distanceOf(id: string): number } };
const internals = (b: Battle) => b as unknown as Internals;
const use = (b: Battle, u: UnitState, slot: AbilitySlot, target?: UnitState) => {
  internals(b).performAbility(u, slot, target, slot === 'ult' ? 'ult' : 'turn');
  internals(b).resolveQueue();
};
const turn = (b: Battle, u: UnitState) => {
  internals(b).takeTurn(u, false);
  internals(b).resolveQueue();
};
const member = (kit: CharacterKit, extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({
  kit: { ...kit, policy: { ...kit.policy!, wantsUlt: () => false, wantsFinalitySkill: (c) => !!c.self.data.ready } }, build: build(kit.id, extra),
});
const hl = (extra: Partial<CharacterBuild> = {}) => member(hearthlorn, extra);
/** A teammate with a Skill and an Ultimate that both deal DMG. */
const ally = (id: string, relicStats: StatBlock = {}): TeamMemberInput => {
  const k = simpleKit({ id, spd: 1, atk: 1000, maxEnergy: 100, basic: { dmg: 1, toughness: 10 }, skill: { dmg: 1, toughness: 10 }, ult: { dmg: 1, toughness: 10 } });
  return { kit: { ...k, policy: { chooseAction: () => ({ slot: 'basic' }), wantsUlt: () => false } }, build: build(id, { relicStats }) };
};
function setup(team: TeamMemberInput[], enemies = 1) {
  const b = new Battle({ maxAv: 1000 });
  const units = team.map((m) => b.addCharacter(m));
  const foes = Array.from({ length: enemies }, (_, i) => b.addEnemy({ id: `e${i}`, def: dummyEnemy({ id: 'dummy', rank: 'elite', weaknesses: ['physical'], toughness: 1e6, baseStats: { hp: 1e12, atk: 500, spd: 1 } }) }));
  const actions: ActionInfo[] = [];
  b.on('afterAction', (i) => actions.push(i));
  b.start(team);
  internals(b).resolveQueue();
  const followUps = () => actions.filter((a) => a.unit === units[0] && a.kind === 'followUp').length;
  return { b, units, self: units[0]!, mate: units[1]!, foe: foes[0]!, foes, actions, followUps };
}
const startChorus = (b: Battle) => {
  const leader = b.finalityLeader!;
  leader.data.ready = true;
  b.gainFinalityEnergy(leader, 1000, { fixed: true });
  internals(b).resolveQueue();
  leader.data.ready = false;
};
const stat = (b: Battle, u: UnitState, s: StatKey, ...tags: DamageTag[]) => b.getStat(u, s, tags.length ? { attacker: u, target: u, element: 'fire', tags } : undefined);
const hitsSince = (b: Battle, n: number, text = '') => b.log.slice(n).filter((e): e is DamageLogEntry => e.type === 'damage' && e.label.includes(text));
const course = (u: UnitState) => Number(u.data[COURSE] ?? 0);

describe('Hearthlorn: numbers and Voyage', () => {
  it('is a 5.0 beta kit with the base stats and level tables of nanoka', () => {
    expect(CHARACTERS.hearthlorn).toBe(hearthlorn);
    expect(hearthlorn.meta).toMatchObject({ status: 'beta', releasedIn: '5.0' });
    expect(hearthlorn.baseStats.hp).toBeCloseTo(538.56 + 7.92 * 79, 9);
    expect(hearthlorn.baseStats.atk).toBeCloseTo(287.232 + 4.224 * 79, 9);
    expect(hearthlorn.baseStats.def).toBeCloseTo(224.4 + 3.3 * 79, 9);
    const at = (slot: AbilitySlot, key: string) => [1, 7, 10, 12, 15].map((l) => valueAt(hearthlorn.abilities[slot]!.params[key]!, l));
    expect(at('skill', 'critDmg')).toEqual([0.1, 0.1625, 0.2, 0.22, 0.25]);
    expect(at('skill', 'perCourse')).toEqual([0.01, 0.0225, 0.03, 0.034, 0.04]);
    expect(at('enhancedSkill', 'dmg')).toEqual([1, 1.625, 2, 2.2, 2.5]);
    expect(at('ult', 'dmg')).toEqual([1.5, 2.4375, 3, 3.3, 3.75]);
    expect(at('ult', 'resPen')).toEqual([0.15, 0.2125, 0.25, 0.27, 0.3]);
    expect(at('talent', 'skillDmg')).toEqual([0.4, 0.525, 0.6, 0.64, 0.7]);
    expect(at('talent', 'boost')).toEqual([0.15, 0.2125, 0.25, 0.27, 0.3]);
  });

  it('Voyage: Skill, two Enhanced Skills, then the Skill again, and 75% of Course is gone', () => {
    const { b, self, mate, actions } = setup([hl(), ally('a')]);
    const slots = () => actions.filter((a) => a.unit === self).map((a) => a.slot);
    turn(b, self);
    expect(firstMateOf({ api: b, self })).toBe(mate);
    self.data[COURSE] = 18;
    turn(b, self);
    turn(b, self);
    expect(course(self)).toBe(20);
    turn(b, self);
    expect(slots()).toEqual(['skill', 'enhancedSkill', 'enhancedSkill', 'skill']);
    expect(course(self)).toBe(5);
  });

  it('Voyage: only his own effects advance him, no teammate; delays still work', () => {
    const { b, self, mate } = setup([hl(), ally('a')]);
    const left = () => internals(b).timeline.distanceOf(self.id);
    use(b, self, 'skill', mate);
    const before = left();
    b.advanceAction(self, 0.5, mate);
    expect(left()).toBe(before);
    b.advanceAction(self, 0.5, self);
    const own = left();
    expect(own).toBeLessThan(before);
    b.delayAction(self, 0.1, mate);
    expect(left()).toBeGreaterThan(own);
    b.removeBuff(self, VOYAGE);
    const free = left();
    b.advanceAction(self, 0.2, mate);
    expect(left()).toBeLessThan(free);
  });

  it("Voyage: his own Dance! Dance! Dance! and Eagle of Twilight Line work, a teammate's Dance! Dance! Dance! does not", () => {
    const DDD = LIGHT_CONES['dance-dance-dance']!;
    /** How much of a full gauge (10000) `user`'s Ultimate advances him and his teammate. */
    const advanced = (him: Partial<TeamMemberInput>, other: Partial<TeamMemberInput>, user: 0 | 1) => {
      const { b, units, self, mate } = setup([{ ...hl(), ...him }, { ...ally('a'), ...other }]);
      use(b, self, 'skill', mate);
      expect(b.getBuff(self, VOYAGE)).toBeDefined();
      const left = () => units.map((u) => internals(b).timeline.distanceOf(u.id));
      const before = left();
      use(b, units[user]!, 'ult');
      return left().map((x, i) => (before[i]! - x) / 10000);
    };
    const near = (...xs: number[]) => xs.map((x) => expect.closeTo(x, 6));
    const cone = { lightCone: DDD };
    const wearer = { ...cone, build: build('hearthlorn', { lightCone: { id: DDD.id, superimposition: 5 } }) };
    const mateWears = { ...cone, build: build('a', { lightCone: { id: DDD.id, superimposition: 5 } }) };
    expect(advanced(wearer, {}, 0)).toEqual(near(0.24, 0.24));
    const mateKit = { ...ally('a').kit, path: 'harmony' as const };
    expect(advanced({}, { ...mateWears, kit: mateKit }, 1)).toEqual(near(0, 0.24));
    const eagle = { relicSets: [RELIC_SETS['eagle-of-twilight-line']!], build: build('hearthlorn', { relicSets: [{ id: 'eagle-of-twilight-line', pieces: 4 }] }) };
    expect(advanced(eagle, {}, 0)).toEqual(near(0.25, 0));
  });

  it('First Mate: only the newest, Course for each of their attacks, CRIT DMG for both', () => {
    const { b, self, units, foe } = setup([hl(), ally('a'), ally('c')]);
    const [, a, c] = units as [UnitState, UnitState, UnitState];
    use(b, self, 'skill', a);
    b.removeBuff(self, VOYAGE);
    use(b, self, 'skill', c);
    expect([a, c].map((u) => !!b.getBuff(u, FIRST_MATE))).toEqual([false, true]);
    use(b, a, 'basic', foe);
    expect(course(self)).toBe(0);
    const n = b.log.length;
    use(b, c, 'basic', foe);
    expect(course(self)).toBe(1);
    // The team has 35% from the Trailblaze Filmset, both have 20% + 3% here. The attack already has its own Course.
    expect([self, a, c].map((u) => stat(b, u, 'critDmg') - 0.5)).toEqual([0.58, 0.35, 0.58].map((x) => expect.closeTo(x, 9)));
    expect(hitsSince(b, n)).toHaveLength(1);
  });

  it('Ultimate: 3 Course and 25% RES PEN for the team before its DMG, 1 Skill Point with A4', () => {
    const { b, self, mate } = setup([hl({ traces: only('a4') }), ally('a')]);
    use(b, self, 'skill', mate);
    expect(stat(b, self, 'critRate')).toBeCloseTo(1.05, 9);
    const sp = b.sp;
    use(b, self, 'ult');
    expect([course(self), b.sp - sp]).toEqual([3, 1]);
    expect([self, mate].map((u) => stat(b, u, 'resPen'))).toEqual([0.25, 0.25]);
  });
});

describe('Hearthlorn: Trailblaze Filmset', () => {
  it('20 fixed Energy, Skill DMG +60% and 30% more outside their turn', () => {
    const { b, self, mate } = setup([hl(), ally('a', { energyRegen: 1 })]);
    const energy = mate.energy;
    use(b, self, 'skill', mate);
    expect(mate.energy - energy).toBe(20);
    expect([stat(b, mate, 'dmgBoost', 'skill'), stat(b, mate, 'dmgBoost', 'basic')]).toEqual([expect.closeTo(0.9, 9), 0]);
    let mine = 0;
    b.on('afterAction', ({ unit }) => { if (unit === mate) mine = stat(b, mate, 'dmgBoost', 'skill'); });
    turn(b, mate);
    expect(mine).toBeCloseTo(0.6, 9);
    expect(stat(b, mate, 'dmgBoost', 'skill')).toBeCloseTo(0.9, 9);
    expect(finalityState(self)).toBeUndefined();
  });

  it('the First Mate\'s Ultimate launches the Enhanced Skill once per turn of his, their Skill once per Voyage (A2)', () => {
    const { b, self, mate, foe, followUps } = setup([hl({ traces: only('a2') }), ally('a')]);
    use(b, self, 'skill', mate);
    use(b, mate, 'ult', foe);
    use(b, mate, 'ult', foe);
    expect(followUps()).toBe(1);
    use(b, mate, 'skill', foe);
    use(b, mate, 'skill', foe);
    expect(followUps()).toBe(2);
    turn(b, self);
    use(b, mate, 'ult', foe);
    use(b, mate, 'skill', foe);
    expect(followUps()).toBe(3);
    b.removeBuff(self, VOYAGE);
    use(b, mate, 'skill', foe);
    expect(followUps()).toBe(4);
  });

  it('the Follow-Up ATK is Skill and Follow-Up ATK DMG and gives 30 Energy', () => {
    const { b, self, mate, foe } = setup([hl(), ally('a')], 2);
    use(b, self, 'skill', mate);
    const energy = self.energy;
    const n = b.log.length;
    use(b, mate, 'ult', foe);
    const hits = hitsSince(b, n, 'Join My Voyage');
    expect(hits.map((h) => h.tags)).toEqual([['skill', 'followUp'], ['skill', 'followUp']]);
    expect(self.energy - energy).toBeCloseTo(30, 9);
  });
});

describe('Hearthlorn: Finality Filmset', () => {
  const ff = (extra: Partial<CharacterBuild> = {}) => member(fireflyAfterflare, extra);
  const tb = (extra: Partial<CharacterBuild> = {}) => member(trailblazerFinality, extra);

  it('350 fixed Finality Energy instead of Energy, 15% base Contra-Time DMG for all, 25% boost for the First Mate', () => {
    const { b, self, units } = setup([hl(), ff(), ally('a')]);
    const [, mate, a] = units as [UnitState, UnitState, UnitState];
    expect(firstMateTarget({ api: b, self } as never)).toBe(mate);
    use(b, self, 'skill', mate);
    expect(b.finalityEnergy).toBe(350);
    expect(units.map((u) => stat(b, u, 'contraTimeBase', 'contraTime'))).toEqual([0.15, 0.15, 0.15]);
    expect([mate, a].map((u) => stat(b, u, 'contraTimeBoost', 'contraTime'))).toEqual([0.25, 0]);
    expect(stat(b, mate, 'dmgBoost', 'skill')).toBe(0);
    expect(stat(b, a, 'critDmg')).toBeCloseTo(0.5, 9);
  });

  it('the automatic First Mate: Firefly before the Trailblazer, the Trailblazer before others', () => {
    const pick = (team: TeamMemberInput[]) => {
      const { b, self } = setup(team);
      return firstMateTarget({ api: b, self } as never)!.defId;
    };
    expect(pick([hl(), tb(), ff(), ally('a')])).toBe('firefly-afterflare');
    expect(pick([hl(), ally('a'), tb()])).toBe('trailblazer-finality');
  });

  it('Overture: his state, a Follow-Up ATK and 15% more; the First Mate\'s Direct DMG becomes Contra-Time DMG until the end', () => {
    const { b, self, units, foe, followUps } = setup([hl(), ally('a'), ff()]);
    const mate = units[1]!;
    use(b, self, 'skill', mate);
    const tags = () => {
      const n = b.log.length;
      use(b, mate, 'basic', foe);
      return hitsSince(b, n)[0]!.tags;
    };
    expect(tags()).not.toContain('contraTime');
    startChorus(b);
    expect(finalityState(self)).toBe('contraTime');
    expect(followUps()).toBe(1);
    expect(b.getBuff(mate, OVERTURE)!.remaining).toBe(3);
    expect(stat(b, mate, 'contraTimeBoost', 'contraTime')).toBeCloseTo(0.4, 9);
    expect(tags()).toContain('contraTime');
    internals(b).endChorus();
    expect(finalityState(self)).toBeUndefined();
    expect(tags()).not.toContain('contraTime');
  });

  it('a new First Mate in Finality Chorus takes over the upgrade', () => {
    const { b, self, units, foe } = setup([hl(), ally('a'), ff(), ally('c')]);
    use(b, self, 'skill', units[1]);
    startChorus(b);
    b.removeBuff(self, VOYAGE);
    use(b, self, 'skill', units[3]);
    const upgraded = [units[1]!, units[3]!].map((u) => {
      const n = b.log.length;
      use(b, u, 'basic', foe);
      return hitsSince(b, n)[0]!.tags.includes('contraTime');
    });
    expect(upgraded).toEqual([false, true]);
  });
});

describe('Hearthlorn: Traces, Eidolons, Technique', () => {
  it('A6 and E4: 30% at 120 SPD, 1% for each whole point above, up to 200, doubled by E4', () => {
    const dream = (spd: number, eidolon: 0 | 4) => {
      const { b, self } = setup([hl({ traces: only('a6'), eidolon, relicStats: { spdFlat: spd - 107 - (eidolon ? 20.4 : 0) } }), ally('a')]);
      expect(b.total(self, 'spd')).toBeCloseTo(spd, 9);
      return stat(b, self, 'dmgBoost');
    };
    expect([119.5, 120, 125.9, 400].map((s) => dream(s, 0))).toEqual([0, 0.3, 0.35, 2.3].map((x) => expect.closeTo(x, 9)));
    expect(dream(130, 4)).toBeCloseTo(0.8, 9);
  });

  it('E1: a Follow-Up ATK behind the Skill, a shorter Voyage, Course stays, 15% less DEF before the hit', () => {
    const { b, self, mate, foe, actions, followUps } = setup([hl({ eidolon: 1 }), ally('a')]);
    turn(b, self);
    expect(followUps()).toBe(1);
    expect(b.getBuff(foe, DEF_DOWN)!.remaining).toBe(3);
    expect(hitsSince(b, 0, 'Join My Voyage')[0]!.breakdown!.defMult).toBeGreaterThan(0.5);
    self.data[COURSE] = 10;
    turn(b, self);
    turn(b, self);
    expect(actions.filter((a) => a.unit === self && a.kind === 'turn').map((a) => a.slot)).toEqual(['skill', 'enhancedSkill', 'skill']);
    expect(course(self)).toBe(12);
    expect(b.getBuff(mate, FIRST_MATE)).toBeDefined();
  });

  it('E2: 20% SPD, 10 Course at the start, at most 30, and 2% Skill DMG for each', () => {
    const { b, self, mate } = setup([hl({ eidolon: 2 }), ally('a')]);
    expect([stat(b, self, 'spdPct'), course(self)]).toEqual([0.2, 10]);
    use(b, self, 'skill', mate); // E1's Follow-Up ATK: 11
    expect(stat(b, mate, 'dmgBoost', 'skill')).toBeCloseTo(0.9 + 0.02 * 11, 9);
    for (let i = 0; i < 40; i++) use(b, self, 'enhancedSkill');
    expect(course(self)).toBe(30);
  });

  it('E6: 120% of the original Skill DMG for both, 3 random hits more, the Talent for himself', () => {
    const { b, self, mate, foe } = setup([hl({ eidolon: 6 }), ally('a')]);
    use(b, self, 'skill', mate);
    const n = b.log.length;
    use(b, self, 'enhancedSkill');
    const hits = hitsSince(b, n, 'Join My Voyage');
    expect(hits).toHaveLength(4);
    expect(hits.map((h) => h.breakdown!.finalMult)).toEqual([1.2, 1.2, 1.2, 1.2].map((x) => expect.closeTo(x, 9)));
    expect(stat(b, self, 'dmgBoost', 'skill')).toBeGreaterThan(0.9);
    const m = b.log.length;
    use(b, mate, 'basic', foe);
    expect(hitsSince(b, m)[0]!.breakdown!.finalMult ?? 1).toBe(1);
  });

  it('E6 in the Finality Filmset: 15% Final Amplification for the First Mate and himself', () => {
    const { b, self, units } = setup([hl({ eidolon: 6 }), ally('a'), member(fireflyAfterflare)]);
    use(b, self, 'skill', units[1]);
    expect(units.map((u) => stat(b, u, 'finalAmplification', 'contraTime'))).toEqual([0.15, 0.15, 0]);
  });

  it('Technique: 5 Course and the Skill on the ally who starts the fight, without a Skill Point', () => {
    const plain = setup([hl(), ally('a')]);
    const { b, self, mate } = setup([hl({ technique: true }), ally('a')]);
    expect(course(self)).toBe(5);
    expect(b.getBuff(mate, FIRST_MATE)).toBeDefined();
    expect(b.sp).toBe(plain.b.sp);
  });
});

describe('Into the Next Storm', () => {
  const withCone = (m: TeamMemberInput): TeamMemberInput => ({ ...m, lightCone: LIGHT_CONES['into-the-next-storm']!, build: { ...m.build, lightCone: { id: 'into-the-next-storm', superimposition: 1 } } });

  it('Vortex before the Enhanced Skill hits, not for the Skill that attacks nobody; Skill DMG without a Finality character', () => {
    const { b, self, mate, foe } = setup([withCone(hl()), ally('a')], 2);
    expect(stat(b, mate, 'dmgBoost', 'skill')).toBeCloseTo(0.3, 9);
    use(b, self, 'skill', mate);
    expect(b.getBuff(foe, VORTEX)).toBeUndefined();
    const n = b.log.length;
    use(b, self, 'enhancedSkill');
    expect(hitsSince(b, n).map((h) => h.breakdown!.vulnMult)).toEqual([1.2, 1.2].map((x) => expect.closeTo(x, 9)));
  });

  it('Vortex also from the Enhanced Skill as a Follow-Up ATK', () => {
    const { b, self, mate, foe } = setup([withCone(hl()), ally('a')]);
    use(b, self, 'skill', mate);
    use(b, mate, 'ult', foe);
    expect(b.getBuff(foe, VORTEX)).toBeDefined();
  });

  it('with a Finality character: 20% Finality Energy Acquisition Rate for everyone, no Skill DMG', () => {
    const { b, units } = setup([withCone(hl()), member(fireflyAfterflare)]);
    expect(units.map((u) => stat(b, u, 'dmgBoost', 'skill'))).toEqual([0, 0]);
    const plain = setup([hl(), member(fireflyAfterflare)]);
    expect(stat(b, units[1]!, 'finalityEnergyRate') - stat(plain.b, plain.mate, 'finalityEnergyRate')).toBeCloseTo(0.2, 9);
  });
});
