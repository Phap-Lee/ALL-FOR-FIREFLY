/** 5.0 beta: the reworked kits of Luocha, Lingsha, Boothill and Rappa, behind the "Beta changes" checkbox. */
import { describe, expect, it } from 'vitest';
import type { AbilitySlot, CharacterBuild, CharacterKit, DamageLogEntry, DamageResult, Element, StatKey, UnitState } from '../../core/types';
import { valueAt } from '../../core/scaling';
import { Battle, type TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { boothill } from '../characters/boothill';
import { boothillRework, HUNTING_GROUNDS, pocketTrickshot, trickshotNailed } from '../characters/boothill-rework';
import { lingsha } from '../characters/lingsha';
import { BREAK_EFFECT, fuyuanOf, lingshaRework } from '../characters/lingsha-rework';
import { luocha } from '../characters/luocha';
import { FLOWER, luochaRework, OVERTURE, ZONE } from '../characters/luocha-rework';
import { rappa } from '../characters/rappa';
import { GAUGE, inSealform, rappaRework, WITHERED_LEAF } from '../characters/rappa-rework';
import { march7thHunt } from '../characters/march7th-hunt';
import { trailblazerFinality } from '../characters/trailblazer-finality';
import { FINALITY_TRACE, finalityState } from '../finality';
import { BETA_KITS, CHARACTERS } from '../index';

const NO_TRACES = { a2: false, a4: false, a6: false };
const only = (...t: ('a2' | 'a4' | 'a6')[]) => ({ ...NO_TRACES, ...Object.fromEntries(t.map((x) => [x, true])) });
const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), technique: false, traces: NO_TRACES, ...extra });
type Internals = { resolveQueue(): void; takeTurn(u: UnitState, extra: boolean): void; performAbility(u: UnitState, slot: AbilitySlot, t: UnitState | undefined, kind: string): void; endChorus(): void; triggerBreak(s: UnitState, t: UnitState, e: Element): void; applyDamage(s: UnitState, t: UnitState, n: number, tags: string[]): void };
const internals = (b: Battle) => b as unknown as Internals;
const use = (b: Battle, u: UnitState, slot: AbilitySlot, target?: UnitState) => internals(b).performAbility(u, slot, target, slot === 'ult' ? 'ult' : 'turn');
const turn = (b: Battle, u: UnitState) => {
  internals(b).takeTurn(u, false);
  internals(b).resolveQueue();
};
/** No Ultimate of its own accord, the Finality Skill only in startChorus. */
const member = (kit: CharacterKit, extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({
  kit: { ...kit, policy: { ...kit.policy!, wantsUlt: () => false, wantsFinalitySkill: (c) => !!c.self.data.ready } }, build: build(kit.id, extra),
});
const ally = (id = 'ally', atk = 1000): TeamMemberInput => ({
  kit: { ...simpleKit({ id, spd: 1, atk, hp: 5000, basic: { dmg: 1, toughness: 10 } }), policy: { chooseAction: () => ({ slot: 'basic' }), wantsUlt: () => false } }, build: build(id),
});
const leader = () => member(trailblazerFinality);

function setup(team: TeamMemberInput[], enemies = 1, def: Partial<Parameters<typeof dummyEnemy>[0]> = {}) {
  const b = new Battle({ maxAv: 1000 });
  const units = team.map((m) => b.addCharacter(m));
  const foes = Array.from({ length: enemies }, (_, i) =>
    b.addEnemy({ id: `e${i}`, def: dummyEnemy({ id: 'dummy', rank: 'normal', weaknesses: ['physical', 'fire', 'imaginary'], toughness: 1e6, baseStats: { hp: 1e12, atk: 500, spd: 1 }, ...def }) }));
  const hits: DamageResult[] = [];
  b.on('afterHit', ({ result }) => hits.push(result));
  b.start(team);
  internals(b).resolveQueue();
  return { b, units, self: units[0]!, foe: foes[0]!, foes, hits };
}
/** Finality Chorus, started by the Trailblazer in the team. */
const startChorus = (b: Battle) => {
  const l = b.finalityLeader!;
  l.data.ready = true;
  b.gainFinalityEnergy(l, 1000, { fixed: true });
  internals(b).resolveQueue();
  l.data.ready = false;
};
const stat = (b: Battle, u: UnitState, s: StatKey) => b.getStat(u, s);
const stacks = (b: Battle, u: UnitState, id: string) => b.getBuff(u, id)?.stacks ?? 0;
const at = (kit: CharacterKit, slot: AbilitySlot, key: string, levels = [1, 7, 10, 12, 15]) => levels.map((l) => +valueAt(kit.abilities[slot]!.params[key]!, l).toFixed(6));
const damageOf = (b: Battle, text: string) => b.log.filter((e): e is DamageLogEntry => e.type === 'damage' && e.label.includes(text));
const breakFoe = (b: Battle, by: UnitState, foe: UnitState) => {
  foe.toughness = 0;
  internals(b).triggerBreak(by, foe, 'physical');
};

describe('5.0 reworks: in place of the live kits', () => {
  it('no characters of their own: same id, name, base stats, Path and light cone as the live kits', () => {
    for (const [now, old] of [[luochaRework, luocha], [lingshaRework, lingsha], [boothillRework, boothill], [rappaRework, rappa]] as const) {
      expect([now.id, now.name]).toEqual([old.id, old.name]);
      expect(CHARACTERS[old.id]).toBe(old);
      expect(BETA_KITS[old.id]).toBe(now);
      expect(now.meta.status).toBe('beta');
      expect(now.baseStats).toEqual(old.baseStats);
      expect(now.traces.minor).toEqual(old.traces.minor);
      expect([now.path, now.element, now.signatureLightCone, now.ultResource]).toEqual([old.path, old.element, old.signatureLightCone, old.ultResource]);
    }
  });

  it('the state follows Finality Chorus, for any Leader', () => {
    const { b, units } = setup([member(luochaRework), member(lingshaRework), member(boothillRework), leader()]);
    expect(units.slice(0, 3).map(finalityState)).toEqual([undefined, undefined, undefined]);
    expect(units.slice(0, 3).every((u) => u.data[FINALITY_TRACE])).toBe(true);
    startChorus(b);
    expect(units.slice(0, 3).map(finalityState)).toEqual(['contraTime', 'contraBreak', 'contraBreak']);
    internals(b).endChorus();
    expect(units.slice(0, 3).map(finalityState)).toEqual([undefined, undefined, undefined]);
  });

  it('level tables of nanoka 4.8.51', () => {
    expect(at(luochaRework, 'ult', 'atk')).toEqual([0.14, 0.2275, 0.28, 0.308, 0.35]);
    expect(at(luochaRework, 'ult', 'flat')).toEqual([120, 204, 240, 264, 300]);
    expect(at(lingshaRework, 'skill', 'healFlat')).toEqual([125, 415.625, 500, 556.25, 640.625]);
    expect(at(lingshaRework, 'skill', 'contraBreak')).toEqual([0.6, 0.975, 1.2, 1.32, 1.5]);
    expect(at(lingshaRework, 'ult', 'contraBreak')).toEqual([1, 1.625, 2, 2.2, 2.5]);
    expect(at(lingshaRework, 'ult', 'breakEffect')).toEqual([0.24, 0.34, 0.4, 0.432, 0.48]);
    expect(at(lingshaRework, 'talent', 'healFlat')).toEqual([120, 399, 480, 534, 615]);
    expect(at(boothillRework, 'ult', 'contraBreak')).toEqual([1.2, 1.7, 2, 2.16, 2.4]);
    expect(at(boothillRework, 'ult', 'breakDmg')).toEqual([0.12, 0.17, 0.2, 0.216, 0.24]);
    expect(at(boothillRework, 'talent', 'dmg')).toEqual([0.9, 1.4625, 1.8, 1.98, 2.25]);
    expect(at(boothillRework, 'talent', 'perStack')).toEqual([0.1, 0.1625, 0.2, 0.22, 0.25]);
    expect(at(boothillRework, 'enhancedBasic', 'contraBreak', [1, 6, 7, 10])).toEqual([1.1, 2.2, 2.42, 3.08]);
    expect(at(rappaRework, 'talent', 'dmg')).toEqual([0.5, 0.8125, 1, 1.1, 1.25]);
    expect(at(rappaRework, 'talent', 'be')).toEqual([0.02, 0.0325, 0.04, 0.044, 0.05]);
    expect(at(rappaRework, 'talent', 'boost')).toEqual([0.01, 0.01625, 0.02, 0.022, 0.025]);
    expect(at(rappaRework, 'enhancedBasic', 'contraBreakAdj', [1, 6, 10])).toEqual([1.2, 1.6, 1.92]);
    expect(at(rappaRework, 'enhancedBasic', 'critDmg', [1, 6, 10])).toEqual([0.3, 0.6, 0.84]);
  });
});

describe('Luocha (5.0)', () => {
  it('Abyss Flower up to 4, also while the Zone is up; the Zone uses 2 and opens again by itself', () => {
    const { b, self } = setup([member(luochaRework)]);
    use(b, self, 'skill', self);
    expect([stacks(b, self, FLOWER), !!b.getBuff(self, ZONE)]).toEqual([1, false]);
    use(b, self, 'skill', self);
    expect([stacks(b, self, FLOWER), !!b.getBuff(self, ZONE)]).toEqual([0, true]);
    for (let i = 0; i < 5; i++) use(b, self, 'skill', self);
    expect(stacks(b, self, FLOWER)).toBe(4);
    b.removeBuff(self, ZONE);
    expect([stacks(b, self, FLOWER), b.getBuff(self, ZONE)?.remaining]).toEqual([2, 2]);
    b.removeBuff(self, ZONE);
    b.removeBuff(self, ZONE);
    expect([stacks(b, self, FLOWER), !!b.getBuff(self, ZONE)]).toEqual([0, false]);
  });

  it('a Zone that ends at the start of his turn is up again for 2 full turns', () => {
    const { b, self, foe } = setup([member({ ...luochaRework, policy: { chooseAction: () => ({ slot: 'basic', target: foe0() }), wantsUlt: () => false } }, { eidolon: 4, technique: true })]);
    function foe0() { return b.enemies(self)[0]; }
    for (let i = 0; i < 2; i++) use(b, self, 'skill', self);
    turn(b, self);
    expect(b.getBuff(self, ZONE)?.remaining).toBe(1);
    turn(b, self);
    expect([stacks(b, self, FLOWER), b.getBuff(self, ZONE)?.remaining]).toEqual([0, 2]);
    expect(stat(b, self, 'weaken') + stat(b, foe, 'weaken')).toBeCloseTo(0.12, 9);
    turn(b, self);
    expect(b.getBuff(self, ZONE)?.remaining).toBe(1);
    turn(b, self);
    expect(b.getBuff(self, ZONE)).toBeUndefined();
    expect(stat(b, foe, 'weaken')).toBe(0);
  });

  it('the Ultimate heals everyone, but only when the Zone was up before it', () => {
    const { b, self, units } = setup([member(luochaRework), ally()]);
    const heals = () => {
      for (const u of units) u.hp = 0.6 * b.maxHp(u);
      const before = units.map((u) => u.hp);
      use(b, self, 'ult', undefined);
      return units.map((u, i) => u.hp - before[i]!);
    };
    expect(heals()[1]).toBe(0); // 1 Abyss Flower, no Zone
    expect([heals()[1], !!b.getBuff(self, ZONE)]).toEqual([0, true]); // the second one opens it, that is too late
    const amount = 0.28 * b.total(self, 'atk') + 240;
    const [mine, theirs] = heals();
    expect(theirs).toBeCloseTo(amount, 6);
    expect(mine).toBeGreaterThanOrEqual(amount); // and the Zone's own heal for the attacker
  });

  it('A4: enemies have 20% less ATK in the Zone, without a debuff', () => {
    const { b, self, foe } = setup([member(luochaRework, { traces: only('a4') })]);
    expect(b.total(foe, 'atk')).toBeCloseTo(500, 9);
    use(b, self, 'skill', self);
    use(b, self, 'skill', self);
    expect(b.total(foe, 'atk')).toBeCloseTo(400, 9);
    expect(foe.buffs).toHaveLength(0);
  });

  it('Contra-Time Overture: SPD and ATK for slot 1, then the Skill effect on the lowest HP percentage', () => {
    const { b, units } = setup([leader(), ally('a'), member(luochaRework), ally('c')]);
    const [tb, , lc, c] = units;
    const [spd, atk, sp] = [b.total(tb!, 'spd'), b.total(tb!, 'atk'), b.sp];
    c!.hp = 0.55 * b.maxHp(c!);
    const hp = c!.hp;
    startChorus(b);
    expect(b.getBuff(tb!, OVERTURE)?.remaining).toBe(1);
    expect(stat(b, tb!, 'atkPct')).toBeGreaterThanOrEqual(0.3);
    expect(b.total(tb!, 'atk')).toBeGreaterThan(atk);
    expect(b.total(tb!, 'spd')).toBeGreaterThan(spd);
    expect(c!.hp - hp).toBeCloseTo(Math.min(b.maxHp(c!) - hp, 0.6 * b.total(lc!, 'atk') + 800), 6);
    expect([stacks(b, lc!, FLOWER), b.sp]).toEqual([1, sp]);
    turn(b, tb!);
    expect(b.getBuff(tb!, OVERTURE)).toBeUndefined();
  });

  it('Contra-Time: his own DMG gets the tag during Finality Chorus', () => {
    const { b, self, foe, hits } = setup([member(luochaRework), leader()]);
    startChorus(b);
    hits.length = 0;
    use(b, self, 'basic', foe);
    expect(hits.filter((h) => h.request.source === self).every((h) => h.request.tags.includes('contraTime') && h.request.tags.includes('basic'))).toBe(true);
  });
});

describe('Lingsha (5.0)', () => {
  it('outside Finality Chorus: Fire DMG of her ATK like the live kit, and E2 gives Break DMG', () => {
    const { b, self, hits } = setup([member(lingshaRework, { eidolon: 2 })], 2);
    use(b, self, 'skill');
    use(b, self, 'ult');
    expect(hits.map((h) => [h.request.multiplier, h.request.tags.includes('contraBreak')])).toEqual([[0.8, false], [0.8, false], [1.5, false], [1.5, false]]);
    expect(stat(b, self, 'breakDmgBoost')).toBeCloseTo(0.2, 9);
    expect(stacks(b, self, BREAK_EFFECT)).toBe(0);
  });

  it('in Finality: Contra-Break the Skill, the Ultimate and Fuyuan deal Contra-Break DMG, the Ultimate gives Break Effect first', () => {
    const { b, self, units, hits } = setup([member(lingshaRework, { eidolon: 6 }), leader()], 2);
    startChorus(b);
    hits.length = 0;
    use(b, self, 'skill');
    const be = stat(b, self, 'breakEffect');
    use(b, self, 'ult');
    for (const u of units) expect(b.getBuff(u, BREAK_EFFECT)?.remaining).toBe(3);
    turn(b, fuyuanOf({ self, api: b } as never)!);
    const mine = hits.filter((h) => h.request.source === self);
    const shape = (h: DamageResult) => [+h.request.multiplier.toFixed(3), h.request.toughness, h.request.tags.includes('contraBreak')];
    expect(mine.map(shape)).toEqual([
      [1.32, 10, true], [1.32, 10, true], [2.2, 20, true], [2.2, 20, true], [1.1, 10, true], [1.1, 10, true], [1.1, 10, true],
      [0.5, 5, false], [0.5, 5, false], [0.5, 5, false], [0.5, 5, false],
    ]);
    expect(mine[2]!.breakdown!.breakEffectMult! / ((1 + be + 0.432) * 1.2)).toBeCloseTo(1, 9);
    expect(mine.slice(4).every((h) => h.request.bySummon)).toBe(true);
    internals(b).endChorus();
    for (const u of units) expect(b.getBuff(u, BREAK_EFFECT)?.remaining).toBe(3); // stays after Finality Chorus
  });

  it('A4 in her state: the attacker and the lowest HP percentage heal, only with Fuyuan', () => {
    const { b, self, units, foe } = setup([member(lingshaRework, { traces: only('a4') }), leader(), ally('a'), ally('c')]);
    const [, , a, c] = units;
    startChorus(b);
    const amount = 0.04 * b.total(self, 'atk') + 120;
    const heal = (x: number, y: number) => {
      for (const u of units) u.hp = b.maxHp(u);
      a!.hp = x * b.maxHp(a!);
      c!.hp = y * b.maxHp(c!);
      const before = [a!.hp, c!.hp];
      use(b, a!, 'basic', foe);
      return [a!.hp - before[0]!, c!.hp - before[1]!].map((n) => +(n / amount).toFixed(6));
    };
    expect(heal(0.5, 0.4)).toEqual([0, 0]);
    use(b, self, 'skill');
    expect(heal(0.5, 0.2)).toEqual([1, 1]);
    expect(heal(0.1, 0.8)).toEqual([2, 0]);
    internals(b).endChorus();
    expect(heal(0.5, 0.2)).toEqual([0, 0]);
  });

  it('A6: CRIT only while Fuyuan is there', () => {
    const { b, self } = setup([member(lingshaRework, { traces: only('a6') })]);
    const crit = () => [stat(b, self, 'critRate'), stat(b, self, 'critDmg')];
    const [r, d] = crit();
    use(b, self, 'skill');
    expect(crit()[0]! - r!).toBeCloseTo(0.5, 9);
    expect(crit()[1]! - d!).toBeCloseTo(1, 9);
  });
});

describe.each([['live', boothill], ['5.0', boothillRework]] as const)('Boothill (%s): the Standoff lasts for the whole attack', (_version, kit) => {
  /** One Enhanced Basic ATK that Breaks with its first hit. `killAt`: the hit that defeats the enemy (1-6, 7-9 = the Talent), 0 = none does. */
  const attack = (killAt: number, exo = false) => {
    const { b, self, foe, hits } = setup([member(kit, { eidolon: 2, traces: only('a6') }), ally()], 1, { toughness: 100 });
    self.buffs.filter((x) => x.def.name === 'Pocket Trickshot').forEach((x) => b.removeBuff(self, x.def.id));
    use(b, self, 'skill', foe);
    foe.toughness = 1;
    if (exo) b.setExtraToughness(foe, { id: 'exo', name: 'Exo-Toughness', amount: 5, max: 5, sourceId: self.id });
    self.energy = 0;
    const sp = b.sp;
    let n = 0;
    let standoffDuring = 0;
    b.on('beforeHit', () => {
      if (self.buffs.some((x) => x.def.name === 'Standoff')) standoffDuring++;
      if (++n === killAt) foe.hp = 1;
    });
    use(b, self, 'enhancedBasic', foe);
    expect(foe.alive).toBe(killAt === 0);
    expect(standoffDuring).toBe(n);
    expect(self.buffs.some((x) => x.def.name === 'Standoff')).toBe(false);
    expect(foe.buffs.some((x) => x.def.name === 'Standoff')).toBe(false);
    return { hits, stacks: self.buffs.find((x) => x.def.name === 'Pocket Trickshot')!.stacks, energy: self.energy, sp: b.sp - sp };
  };

  it('Break only: 1 Pocket Trickshot, and the 30% more DMG for all 6 hits and the Talent', () => {
    const r = attack(0);
    expect([r.stacks, r.energy, r.sp]).toEqual([1, 30 + 10, 1]);
    expect(r.hits).toHaveLength(9); // attack() checks that the Standoff is there for each of them
    expect(r.hits.slice(0, 6).map((h) => +h.breakdown!.vulnMult.toFixed(6))).toEqual(Array(6).fill(1.3));
  });

  it.each([['the hit that Breaks', 1], ['a later hit', 4], ['the Talent', 8]])('Break, then defeated by %s: 2 Pocket Trickshot, A6 twice, E2 once', (_by, killAt) => {
    const r = attack(killAt);
    expect([r.stacks, r.energy, r.sp]).toEqual([2, 30 + 10 + 20, 1]); // 10 for the kill
  });

  it('with a second Toughness bar: 3 from one attack', () => {
    const r = attack(6, true);
    expect([r.stacks, r.energy, r.sp]).toEqual([3, 30 + 10 + 30, 1]);
  });

  it('a teammate\'s attack counts as a whole too, a kill in the next attack does not', () => {
    const { b, self, units, foe } = setup([member(kit, { traces: only('a6') }), ally()], 1, { toughness: 10 });
    foe.weaknesses.push(units[1]!.element!);
    use(b, self, 'skill', foe);
    self.energy = 0;
    use(b, units[1]!, 'basic', foe);
    expect([foe.broken, self.energy]).toEqual([true, 10]);
    foe.hp = 1;
    use(b, units[1]!, 'basic', foe);
    expect([foe.alive, self.energy]).toEqual([false, 10]);
  });
});

describe('Boothill (5.0)', () => {
  const nailedSpd = (b: Battle, u: UnitState) => stat(b, u, 'spdFlat');

  it('any enemy that is Broken or defeated gives a Pocket Trickshot, over 3 a Trickshot Nailed with SPD', () => {
    const { b, self, units, foes } = setup([member(boothillRework), ally()], 3);
    breakFoe(b, units[1]!, foes[0]!);
    expect(pocketTrickshot(self)).toBe(1);
    breakFoe(b, units[1]!, foes[1]!);
    internals(b).applyDamage(units[1]!, foes[0]!, 1e13, ['basic']);
    expect([pocketTrickshot(self), trickshotNailed(self), nailedSpd(b, self)]).toEqual([3, 0, 0]);
    breakFoe(b, units[1]!, foes[2]!);
    internals(b).applyDamage(units[1]!, foes[1]!, 1e13, ['basic']);
    expect([pocketTrickshot(self), trickshotNailed(self), nailedSpd(b, self)]).toEqual([3, 2, 30]);
  });

  it('the dueled enemy gives 1 and ends the Standoff; only that one gives E2 and A6, also over the maximum', () => {
    const { b, self, units, foes } = setup([member(boothillRework, { eidolon: 2, traces: only('a6') }), ally()], 2);
    expect(pocketTrickshot(self)).toBe(3);
    use(b, self, 'skill', foes[0]!);
    const [energy, sp] = [(self.resources.energy ?? self.energy), b.sp];
    breakFoe(b, units[1]!, foes[1]!); // not the dueled one
    expect([trickshotNailed(self), (self.resources.energy ?? self.energy) - energy, b.sp - sp]).toEqual([1, 0, 0]);
    breakFoe(b, units[1]!, foes[0]!);
    expect(trickshotNailed(self)).toBe(2);
    expect((self.resources.energy ?? self.energy) - energy).toBeCloseTo(10, 9);
    expect(b.sp - sp).toBe(1);
    expect(stat(b, self, 'breakEffect')).toBeCloseTo(0.5 + (boothillRework.traces.minor.breakEffect ?? 0), 9);
    internals(b).applyDamage(units[1]!, foes[0]!, 1e13, ['basic']); // defeated later: 1 more, but no Standoff any more
    expect([trickshotNailed(self), (self.resources.energy ?? self.energy) - energy]).toEqual([3, 10]);
  });

  it('the Talent: 180% + 20% per stack, capped at 160 Max Toughness, and uses up the Trickshot Nailed', () => {
    const { b, self, units, foes } = setup([member(boothillRework), ally()], 2);
    use(b, self, 'skill', foes[0]!);
    foes[0]!.broken = true;
    use(b, self, 'enhancedBasic', foes[0]!);
    const parts = () => damageOf(b, 'Five Peas').length;
    expect(parts()).toBe(3);
    const mults: number[] = [];
    b.on('beforeHit', ({ req }) => { if (req.label.includes('Five Peas')) mults.push(req.multiplier); });
    for (let i = 0; i < 5; i++) breakFoe(b, units[1]!, foes[1]!);
    expect([pocketTrickshot(self), trickshotNailed(self)]).toEqual([3, 2]);
    use(b, self, 'enhancedBasic', foes[0]!);
    expect(mults.reduce((x, y) => x + y, 0)).toBeCloseTo(1.8 + 0.2 * 5, 9);
    expect([pocketTrickshot(self), trickshotNailed(self)]).toEqual([3, 0]);
    // The SPD has its own end: the start of his next turn, whatever the Talent used up.
    expect(nailedSpd(b, self)).toBe(30);
    turn(b, self);
    expect(nailedSpd(b, self)).toBe(0);
  });

  it('Trickshot Nailed: the SPD ends with his next turn, the stacks wait for the Talent', () => {
    const { b, self, units, foe } = setup([member({ ...boothillRework, policy: { chooseAction: () => ({ slot: 'basic' }), wantsUlt: () => false } }, { eidolon: 1 }), ally()]);
    breakFoe(b, units[1]!, foe);
    expect([trickshotNailed(self), nailedSpd(b, self)]).toEqual([1, 15]);
    turn(b, self);
    expect([trickshotNailed(self), nailedSpd(b, self)]).toEqual([1, 0]);
  });

  it('Weakness Break Efficiency multiplies the whole Toughness: 75 with 3 Pocket Trickshot and +50%', () => {
    const { b, self, foe, hits } = setup([member(boothillRework, { eidolon: 1, relicStats: { breakEfficiency: 0.5 } }), leader()]);
    startChorus(b);
    use(b, self, 'skill', foe);
    hits.length = 0;
    use(b, self, 'enhancedBasic', foe);
    const basic = hits.filter((h) => h.request.slot === 'enhancedBasic');
    expect(basic.map((h) => +h.toughnessDealt.toFixed(6))).toEqual(Array(6).fill(12.5));
    expect(basic.reduce((n, h) => n + h.breakdown!.base, 0)).toBeCloseTo(1600 * 2.2 * 7.5, 4);
    hits.length = 0;
    use(b, self, 'ult', foe);
    expect(hits.filter((h) => h.request.slot === 'ult').map((h) => +h.toughnessDealt.toFixed(6))).toEqual([9, 36]);
  });

  it('Finality: Contra-Break: 220% with all of the Toughness over 6 hits, and the Talent without a Break', () => {
    const { b, self, foe, hits } = setup([member(boothillRework, { eidolon: 1 }), leader()]);
    startChorus(b);
    use(b, self, 'skill', foe);
    hits.length = 0;
    use(b, self, 'enhancedBasic', foe);
    const basic = hits.filter((h) => h.request.slot === 'enhancedBasic');
    expect(basic).toHaveLength(6);
    // Lv80 base 1600 x 220% x 50 Toughness / 10, before the other zones.
    expect(basic.reduce((n, h) => n + h.breakdown!.base, 0)).toBeCloseTo(1600 * 2.2 * 5, 4);
    const talent = hits.filter((h) => h.request.slot === 'talent');
    expect(foe.broken).toBe(false);
    expect(talent.reduce((n, h) => n + h.breakdown!.base, 0)).toBeCloseTo(1600 * 2.4 * (0.5 + 160 / 40), 4);
  });

  it('Twilight Hunting Grounds: Break DMG +20%, Physical Weakness on all enemies for 2 turns, also on new ones; the Technique enters it', () => {
    const { b, self, foe } = setup([member(boothillRework, { technique: true })], 1, { weaknesses: ['ice'] });
    expect(b.getBuff(self, HUNTING_GROUNDS)?.remaining).toBe(2);
    expect(stat(b, self, 'breakDmgBoost')).toBeCloseTo(0.2, 9);
    expect(foe.weaknesses).toEqual(['ice', 'physical']);
    const late = b.addEnemy({ id: 'late', def: dummyEnemy({ id: 'late', weaknesses: ['fire'], baseStats: { hp: 1e12, atk: 1, spd: 1 } }) });
    (b as unknown as { emit(type: string, e: unknown): void }).emit('unitSpawned', { unit: late });
    expect(late.weaknesses).toEqual(['fire', 'physical']);
    use(b, self, 'ult', foe); // again: no second Weakness
    b.removeBuff(self, HUNTING_GROUNDS);
    expect([foe.weaknesses, late.weaknesses]).toEqual([['ice'], ['fire']]);
  });
});

describe('Rappa (5.0)', () => {
  const charge = (b: Battle, u: UnitState) => stacks(b, u, 'rappa-rework.charge');

  it('Charge: up to 20 (E6: 25), and gains past the maximum still count for Break Effect and the Contra-Break boost, up to 15 times', () => {
    const { b, self, foe } = setup([member(rappaRework, { traces: only('a2') })], 1, { rank: 'elite' });
    const base = stat(b, self, 'breakEffect');
    breakFoe(b, self, foe);
    expect([charge(b, self), stacks(b, self, GAUGE)]).toEqual([3, 3]);
    expect(stat(b, self, 'breakEffect') - base).toBeCloseTo(0.12, 9);
    expect(stat(b, self, 'contraBreakBoost')).toBeCloseTo(0.06, 9);
    for (let i = 0; i < 9; i++) breakFoe(b, self, foe);
    expect([charge(b, self), stacks(b, self, GAUGE)]).toEqual([20, 15]);
    const six = setup([member(rappaRework, { eidolon: 6 })]);
    expect([charge(six.b, six.self), stacks(six.b, six.self, GAUGE)]).toEqual([5, 5]);
    for (let i = 0; i < 30; i++) breakFoe(six.b, six.self, six.foe);
    expect(charge(six.b, six.self)).toBe(25);
  });

  it('outside Finality Chorus: the Talent deals 100% + 100% per Charge', () => {
    const { b, self, foe, hits } = setup([member(rappaRework)]);
    for (let i = 0; i < 4; i++) breakFoe(b, self, foe);
    use(b, self, 'ult', self);
    use(b, self, 'enhancedBasic', foe);
    const t = hits.find((h) => h.request.slot === 'talent')!;
    expect([t.request.multiplier, t.request.toughness, t.request.tags.includes('contraBreak')]).toEqual([5, 6, false]);
  });

  it('Finality: Contra-Break: 200% / 160% / 200%, 3 Charge first, CRIT DMG +60%, and the Talent is upgraded', () => {
    const { b, self, foes, hits } = setup([member(rappaRework, { eidolon: 2, traces: only('a4') }), leader()], 2);
    startChorus(b);
    expect(charge(b, self)).toBe(5); // E2
    use(b, self, 'ult', self);
    expect(inSealform(self)).toBe(true);
    hits.length = 0;
    use(b, self, 'enhancedBasic', foes[0]!);
    const mine = hits.filter((h) => h.request.source === self && h.request.slot === 'enhancedBasic');
    expect(mine.map((h) => [h.request.multiplier, h.request.toughness])).toEqual([[2, 15], [1.6, 5], [2, 15], [1.6, 5], [2, 5], [2, 5]]);
    expect(mine.every((h) => h.request.tags.includes('contraBreak'))).toBe(true);
    // CRIT Rate 5% + 50%, CRIT DMG 50% + 60% (A4) + 60% (the ability).
    expect(mine[0]!.breakdown!.critMult).toBeCloseTo(1 + 0.55 * 1.7, 9);
    const t = hits.find((h) => h.request.slot === 'talent')!;
    expect([t.request.multiplier, t.request.contraBase]).toEqual([9, 'maxToughness']);
    expect(t.breakdown!.critMult).toBeCloseTo(1 + 0.55 * 1.1, 9);
  });

  it('enemies without Imaginary Weakness: full DMG, half of the Toughness', () => {
    const run = (weaknesses: Element[]) => {
      const s = setup([member(rappaRework), leader()], 1, { weaknesses });
      startChorus(s.b);
      // The Trailblazer gives enemies Weaknesses of the team, this test wants none.
      if (!weaknesses.includes('imaginary')) s.foe.weaknesses.splice(0, 9, ...weaknesses);
      use(s.b, s.self, 'ult', s.self);
      s.hits.length = 0;
      use(s.b, s.self, 'enhancedBasic', s.foe);
      const h = s.hits.find((x) => x.request.slot === 'enhancedBasic')!;
      return { base: h.breakdown!.base, taken: h.toughnessDealt };
    };
    const [weak, not] = [run(['imaginary']), run(['ice'])];
    expect(not.base).toBeCloseTo(weak.base, 6);
    expect(weak.base).toBeCloseTo(1600 * 2 * 1.5, 4); // Sealform: Weakness Break Efficiency +50%
    expect([weak.taken, not.taken].map((n) => +n.toFixed(6))).toEqual([15, 7.5]);
  });

  it('auto-play keeps her Ultimate for Finality Chorus, but only with a Finality Leader', () => {
    const wants = (b: Battle, self: UnitState) => rappaRework.policy!.wantsUlt!({ self, api: b } as never);
    const alone = setup([member(rappaRework)]);
    expect(wants(alone.b, alone.self)).toBe(true);
    const { b, self } = setup([member(rappaRework), leader()]);
    expect(wants(b, self)).toBe(false);
    startChorus(b);
    expect(wants(b, self)).toBe(true);
  });

  it('without Imaginary Weakness: the Talent counts in full, Sea Echo takes half of the 3 hits, Basic ATK and Skill reduce nothing', () => {
    const { b, self, foe, hits } = setup([member(rappaRework, { traces: only('a4') })], 1, { weaknesses: ['ice'] });
    use(b, self, 'basic', foe);
    use(b, self, 'skill', foe);
    expect(hits.reduce((n, h) => n + h.toughnessDealt, 0)).toBe(0);
    foe.broken = true;
    use(b, self, 'ult', self);
    hits.length = 0;
    use(b, self, 'enhancedBasic', foe);
    const echo = hits.filter((h) => h.request.tags.includes('superBreak'));
    // 10, 10 and 5 at 50%, then 2 + 0 Charge in full, all with +50% Weakness Break Efficiency.
    expect(echo.map((h) => +h.request.toughness!.toFixed(6))).toEqual([7.5, 7.5, 3.75, 3]);
    expect(echo.every((h) => !h.request.tags.includes('contraBreak'))).toBe(true);
  });

  it('Sea Echo in Finality: Contra-Break is Contra-Break DMG, and Super Break DMG again when Finality Chorus is over', () => {
    const { b, self, foe, hits } = setup([member(rappaRework, { traces: only('a4') }), leader()]);
    const echoes = () => {
      foe.broken = true;
      use(b, self, 'ult', self);
      hits.length = 0;
      use(b, self, 'enhancedBasic', foe);
      return hits.filter((h) => h.request.label.includes('Sea Echo'));
    };
    startChorus(b);
    const inChorus = echoes();
    expect(inChorus).toHaveLength(4);
    expect(inChorus.every((h) => h.request.tags.includes('contraBreak') && h.isCrit === 'expected')).toBe(true);
    // 1600 x 60% x the Toughness the hit took, with Weakness Break Efficiency only once.
    expect(inChorus.map((h) => h.breakdown!.base)).toEqual(inChorus.map((h) => expect.closeTo((1600 * 0.6 * h.request.toughness!) / 10, 6)));
    internals(b).endChorus();
    expect(echoes().every((h) => !h.request.tags.includes('contraBreak') && h.request.tags.includes('superBreak'))).toBe(true);
  });

  it('A6: 10% more Break DMG taken after a Weakness Break and after Contra-Break of Contra-Toughness', () => {
    const { b, self, units, foe } = setup([member(rappaRework, { traces: only('a6') }), leader()], 1, { toughness: 100 });
    breakFoe(b, self, foe);
    expect(b.getBuff(foe, WITHERED_LEAF)?.remaining).toBe(2);
    b.removeBuff(foe, WITHERED_LEAF);
    b.setContraToughness(foe, { stacks: Infinity, sourceId: units[1]!.id });
    foe.broken = true;
    const n = charge(b, self);
    b.reduceToughness(self, foe, 100, { fixed: true });
    expect(b.getBuff(foe, WITHERED_LEAF)?.remaining).toBe(2);
    expect(charge(b, self)).toBe(n);
  });
});

describe('March 7th (The Hunt) with a Finality Shifu', () => {
  it('reduces 100% more Toughness, like with a Harmony Shifu', () => {
    const { b, self, foe, units, hits } = setup([member(march7thHunt), leader()]);
    use(b, self, 'skill', units[1]!);
    hits.length = 0;
    use(b, self, 'basic', foe);
    expect(hits.reduce((n, h) => n + h.toughnessDealt, 0)).toBeCloseTo(20, 9);
  });
});
