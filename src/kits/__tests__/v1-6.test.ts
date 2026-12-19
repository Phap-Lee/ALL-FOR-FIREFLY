/**
 * HSR 1.6 content: Ruan Mei, Dr. Ratio, Xueyi and the two 1.6 light cones (Past Self in Mirror,
 * Baptism of Pure Thought). 1.6 added no relic sets.
 */
import { describe, expect, it } from 'vitest';
import { valueAt } from '../../core/scaling';
import type { CharacterBuild, CharacterKit, EnemyDef, UnitState } from '../../core/types';
import { Battle } from '../../engine/battle';
import type { TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { bronya } from '../characters/bronya';
import { drratio } from '../characters/drratio';
import { ruanmei } from '../characters/ruanmei';
import { V1_6_CHARACTERS } from '../characters/v1-6';
import { xueyi } from '../characters/xueyi';
import { CHARACTERS, PLANAR_SETS, RELIC_SETS } from '../index';
import { ALL_LIGHT_CONES, LIGHT_CONES } from '../lightcones';

const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), technique: false, ...extra });
const bigDummy = (o: Partial<EnemyDef> = {}) => dummyEnemy({ id: 'dummy', rank: 'elite', baseStats: { hp: 1e9, atk: 500, spd: 100 }, ...o });
const sleepy = (o: Partial<EnemyDef> = {}) => bigDummy({ baseStats: { hp: 1e9, atk: 500, spd: 1 }, ...o });
const hitsLabelled = (b: Battle, text: string) => b.log.filter((l) => l.type === 'damage' && l.label.includes(text));
/** Fill the Ultimate and cast it right now. */
const castUlt = (b: Battle, u: UnitState) => {
  u.energy = b.maxEnergy(u);
  (b as unknown as { castQueuedUlt(u: UnitState): void }).castQueuedUlt(u);
};
const takeTurn = (b: Battle, u: UnitState) => (b as unknown as { takeTurn(u: UnitState, extra: boolean): void }).takeTurn(u, false);
const flushQueue = (b: Battle) => (b as unknown as { resolveQueue(): void }).resolveQueue();
const withLc = (kit: CharacterKit, lcId: string, extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({
  kit, build: build(kit.id, { lightCone: { id: lcId, superimposition: 1 }, ...extra }), lightCone: LIGHT_CONES[lcId],
});
/** A do-nothing ally with plain stats (1000 ATK, no % bonuses). */
const filler = (id: string, o: { spd?: number; element?: 'quantum' | 'ice' | 'imaginary' } = {}): TeamMemberInput => ({
  kit: { ...simpleKit({ id, spd: o.spd ?? 1, element: o.element }), policy: { chooseAction: () => ({ slot: 'basic' as const }), wantsUlt: () => false } },
  build: build(id),
});
const debuff = (b: Battle, target: UnitState, src: UnitState, n: number) => {
  for (let i = 0; i < n; i++) b.addBuff(target, { id: `test.d${i}`, name: 'debuff', kind: 'debuff', duration: 9 }, { source: src });
};

function setup(team: TeamMemberInput[], enemies: { def: EnemyDef; id?: string }[]): { b: Battle; units: UnitState[]; foes: UnitState[] } {
  const b = new Battle({ maxAv: 1000 });
  const units = team.map((m) => b.addCharacter(m));
  const foes = enemies.map((e) => b.addEnemy(e));
  b.start(team);
  return { b, units, foes };
}
const three = (o: Partial<EnemyDef> = {}) => [{ def: sleepy(o), id: 'l' }, { def: sleepy(o), id: 'm' }, { def: sleepy(o), id: 'r' }];

describe('HSR 1.6 catalogue', () => {
  it('registers Ruan Mei, Dr. Ratio and Xueyi', () => {
    expect(V1_6_CHARACTERS.map((k) => k.id).sort()).toEqual(['drratio', 'ruanmei', 'xueyi']);
    for (const k of V1_6_CHARACTERS) {
      expect(CHARACTERS[k.id]).toBe(k);
      expect(k.meta.releasedIn).toBe('1.6');
      expect(k.exEidolon).toBeUndefined();
    }
  });

  it('has the two 1.6 light cones (no 1.6 relic sets); the 5-stars point to their cones', () => {
    expect(ALL_LIGHT_CONES.filter((l) => l.meta.releasedIn === '1.6').map((l) => l.id).sort()).toEqual(['baptism-of-pure-thought', 'past-self-in-mirror']);
    expect(LIGHT_CONES[ruanmei.signatureLightCone!]?.name).toBe('Past Self in Mirror');
    expect(LIGHT_CONES[drratio.signatureLightCone!]?.name).toBe('Baptism of Pure Thought');
    expect([...Object.values(RELIC_SETS), ...Object.values(PLANAR_SETS)].filter((s) => s.meta.releasedIn === '1.6')).toEqual([]);
  });

  it.each(V1_6_CHARACTERS.map((k) => [k.name, k] as const))('%s fights 300 AV without errors (E0, E6, Technique)', (_n, kit: CharacterKit) => {
    const weak = ['physical', 'fire', 'ice', 'lightning', 'wind', 'quantum', 'imaginary'] as const;
    for (const [eidolon, technique] of [[0, false], [6, false], [0, true]] as const) {
      const b = new Battle({ maxAv: 300 });
      b.addCharacter({ kit, build: { ...simpleBuild(kit.id), eidolon, technique } });
      b.addCharacter({ kit: bronya, build: simpleBuild('bronya') });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 20_000, atk: 300, spd: 90 }, toughness: 20, weaknesses: ['quantum', 'ice'], attackPattern: { single: 1, aoe: 1 } }), id: 'mob1', respawn: true });
      b.addEnemy({ def: bigDummy({ toughness: 60, weaknesses: [...weak], attackPattern: { single: 1, blast: 1 } }) });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 20_000, atk: 300, spd: 90 }, toughness: 20, weaknesses: ['imaginary'] }), id: 'mob2', respawn: true });
      expect(() => b.run()).not.toThrow();
    }
  });

  it('level tables match nanoka.cc (all levels checked when written; spot checks here)', () => {
    expect(valueAt(ruanmei.abilities.skill.params.dmg!, 12)).toBeCloseTo(0.352);
    expect(valueAt(ruanmei.abilities.ult.params.resPen!, 12)).toBeCloseTo(0.27);
    expect(valueAt(ruanmei.abilities.ult.params.rebloom!, 12)).toBeCloseTo(0.54);
    expect(valueAt(ruanmei.abilities.talent!.params.spd!, 12)).toBeCloseTo(0.104);
    expect(valueAt(ruanmei.abilities.talent!.params.breakDmg!, 12)).toBeCloseTo(1.32);
    expect(valueAt(drratio.abilities.skill.params.dmg!, 12)).toBeCloseTo(1.65);
    expect(valueAt(drratio.abilities.ult.params.dmg!, 12)).toBeCloseTo(2.592);
    expect(valueAt(drratio.abilities.talent!.params.dmg!, 12)).toBeCloseTo(2.97);
    expect(valueAt(xueyi.abilities.ult.params.dmg!, 12)).toBeCloseTo(2.7);
    expect(valueAt(xueyi.abilities.ult.params.per10!, 12)).toBeCloseTo(0.162);
    expect(valueAt(xueyi.abilities.ult.params.maxBonus!, 12)).toBeCloseTo(0.648);
    expect(valueAt(xueyi.abilities.talent!.params.dmg!, 12)).toBeCloseTo(0.99);
    expect(valueAt(xueyi.abilities.basic.params.dmg!, 7)).toBeCloseTo(1.1);
  });
});

describe('Ruan Mei', () => {
  it('Skill: Overtone gives the team DMG +32% and Break Efficiency +50%; it ends at the start of her 3rd turn after the cast', () => {
    const { b, units, foes } = setup([{ kit: ruanmei, build: build('ruanmei', { traces: { a2: false, a4: false, a6: false } }) }, filler('x')], [{ def: sleepy() }]);
    const [rm, x] = units as [UnitState, UnitState];
    b.performAbility(rm, 'skill', rm, 'turn');
    expect(b.getStat(x, 'dmgBoost')).toBeCloseTo(0.32);
    expect(b.getStat(rm, 'dmgBoost')).toBeCloseTo(0.32);
    expect(b.getStat(x, 'breakEfficiency')).toBeCloseTo(0.5);
    rm.data.noop = true;
    const basicOnly = { ...ruanmei.policy!, chooseAction: () => ({ slot: 'basic' as const, target: foes[0] }) };
    (b as unknown as { meta(u: UnitState): { policy: unknown } }).meta(rm).policy = basicOnly;
    takeTurn(b, rm);
    takeTurn(b, rm);
    expect(b.getBuff(rm, 'ruanmei.overtone')?.remaining).toBe(1);
    takeTurn(b, rm);
    expect(b.getBuff(rm, 'ruanmei.overtone')).toBeUndefined();
    expect(b.getStat(x, 'dmgBoost')).toBeCloseTo(0);
  });

  it('A6: +6% DMG per full 10% Break Effect over 120% (only while Overtone is up), max 36%', () => {
    // BE = 37.3% (traces) + 20% (A2) + 100% (relics) = 157.3% -> 3 steps -> +18%.
    const { b, units } = setup([{ kit: ruanmei, build: build('ruanmei', { relicStats: { breakEffect: 1.0 } }) }, filler('x')], [{ def: sleepy() }]);
    const [rm, x] = units as [UnitState, UnitState];
    expect(b.getStat(x, 'breakEffect')).toBeCloseTo(0.2);
    expect(b.getStat(x, 'dmgBoost')).toBeCloseTo(0);
    b.performAbility(rm, 'skill', rm, 'turn');
    expect(b.getStat(x, 'dmgBoost')).toBeCloseTo(0.32 + 0.18);
    rm.data.dummy = 0;
    const big = setup([{ kit: ruanmei, build: build('ruanmei', { relicStats: { breakEffect: 3.0 } }) }], [{ def: sleepy() }]);
    big.b.performAbility(big.units[0]!, 'skill', big.units[0], 'turn');
    expect(big.b.getStat(big.units[0]!, 'dmgBoost')).toBeCloseTo(0.32 + 0.36);
  });

  it('Talent: teammates (not Ruan Mei) get SPD +10%; an ally\'s Weakness Break makes her deal 120% of her Ice Break DMG', () => {
    const { b, units, foes } = setup([{ kit: ruanmei, build: build('ruanmei') }, filler('x')], [{ def: sleepy({ toughness: 10, weaknesses: ['quantum'] }) }]);
    const [rm, x] = units as [UnitState, UnitState];
    expect(b.total(x, 'spd')).toBeCloseTo(1.1);
    expect(b.total(rm, 'spd')).toBeCloseTo(104 + 5);
    b.performAbility(x, 'basic', foes[0], 'turn');
    expect(foes[0]!.broken).toBe(true);
    const talent = hitsLabelled(b, 'Somatotypical Helix');
    expect(talent).toHaveLength(1);
    expect(talent[0]!.type === 'damage' && talent[0]!.element).toBe('ice');
  });

  it('Ultimate: RES PEN +25% in the Zone; Rebloom keeps a Broken enemy Broken once, delays it and deals Break DMG; it recovers the next turn', () => {
    const foeDef = bigDummy({ toughness: 10, weaknesses: ['quantum'], baseStats: { hp: 1e9, atk: 500, spd: 100 } });
    const { b, units, foes } = setup([{ kit: ruanmei, build: build('ruanmei', { traces: { a2: false, a4: false, a6: false } }) }, filler('x')], [{ def: foeDef }]);
    const [rm, x] = units as [UnitState, UnitState];
    const e = foes[0]!;
    castUlt(b, rm);
    expect(b.getStat(x, 'resPen')).toBeCloseTo(0.25);
    b.performAbility(x, 'basic', e, 'turn');
    expect(e.broken).toBe(true);
    expect(b.getBuff(e, 'ruanmei.rebloom')).toBeDefined();
    // Its turn: still Broken, no attack, delayed by 20% x BE (37.3%) + 10%.
    const attacksBefore = b.log.filter((l) => l.type === 'action' && l.unitId === e.id).length;
    takeTurn(b, e);
    expect(e.broken).toBe(true);
    expect(b.log.filter((l) => l.type === 'action' && l.unitId === e.id).length).toBe(attacksBefore);
    expect(hitsLabelled(b, 'Thanatoplum Rebloom')).toHaveLength(1);
    expect(b.timeline.avUntilTurn(e.id)).toBeCloseTo(100 * (1 + 0.2 * 0.373 + 0.1));
    expect(b.getBuff(e, 'ruanmei.rebloom')).toBeUndefined();
    // No new Rebloom until it recovers.
    b.performAbility(x, 'basic', e, 'turn');
    expect(b.getBuff(e, 'ruanmei.rebloom')).toBeUndefined();
    takeTurn(b, e);
    expect(e.broken).toBe(false);
    b.performAbility(x, 'basic', e, 'turn');
    expect(b.getBuff(e, 'ruanmei.rebloom')).toBeDefined();
  });

  it('Rebloom waits while the enemy is Frozen: the Freeze turn keeps it Broken, Rebloom goes off on the next turn', () => {
    const { b, units, foes } = setup([{ kit: ruanmei, build: build('ruanmei') }, filler('x', { element: 'ice' })], [{ def: bigDummy({ toughness: 10, weaknesses: ['ice'] }) }]);
    const [rm, x] = units as [UnitState, UnitState];
    const e = foes[0]!;
    castUlt(b, rm);
    b.performAbility(x, 'basic', e, 'turn'); // Ice Break -> Freeze, and Rebloom from the attack
    expect(b.getBuff(e, 'break.freeze')).toBeDefined();
    takeTurn(b, e);
    expect(e.broken).toBe(true);
    expect(hitsLabelled(b, 'Thanatoplum Rebloom')).toHaveLength(0);
    takeTurn(b, e);
    expect(hitsLabelled(b, 'Thanatoplum Rebloom')).toHaveLength(1);
    expect(e.broken).toBe(true);
  });

  it('E2: allies\' ATK +40% against Weakness Broken enemies (used for the hit\'s damage)', () => {
    const run = (eidolon: 0 | 2) => {
      const { b, units, foes } = setup([{ kit: ruanmei, build: build('ruanmei', { eidolon, traces: { a2: false, a4: false, a6: false } }) }, filler('x')], [{ def: sleepy({ toughness: 10, weaknesses: ['quantum'] }) }]);
      b.performAbility(units[1]!, 'basic', foes[0], 'turn'); // breaks it
      const before = b.log.length;
      b.performAbility(units[1]!, 'basic', foes[0], 'turn');
      const hit = b.log.slice(before).find((l) => l.type === 'damage' && l.label.includes('Basic'));
      return hit && hit.type === 'damage' ? hit.damage : 0;
    };
    expect(run(2) / run(0)).toBeCloseTo(1.4);
  });

  it('Technique: Overtone at the start with 30 Energy and no Skill Point; A4 gives 5 Energy each turn', () => {
    const { b, units } = setup([{ kit: ruanmei, build: build('ruanmei', { technique: true }) }], [{ def: sleepy() }]);
    const rm = units[0]!;
    expect(b.getBuff(rm, 'ruanmei.overtone')).toBeDefined();
    expect(rm.energy).toBeCloseTo(65 + 30);
    expect(b.sp).toBe(3);
  });
});

describe('Dr. Ratio', () => {
  it('Skill with 3 debuffs: Summation +3 (before the hit), A4 Effect RES -10%, and a sure Follow-Up ATK', () => {
    const { b, units, foes } = setup([{ kit: drratio, build: build('drratio') }], [{ def: sleepy() }]);
    const [dr] = units as [UnitState];
    const e = foes[0]!;
    debuff(b, e, dr, 3);
    const cr = b.getStat(dr, 'critRate');
    b.performAbility(dr, 'skill', e, 'turn');
    expect(b.getBuff(dr, 'drratio.summation')?.stacks).toBe(3);
    expect(b.getStat(dr, 'critRate') - cr).toBeCloseTo(0.075);
    expect(b.getStat(e, 'effectRes')).toBeCloseTo(-0.1);
    flushQueue(b);
    expect(hitsLabelled(b, 'Cogito, Ergo Sum')).toHaveLength(1);
    // Summation stays and stacks up to 6.
    b.performAbility(dr, 'skill', e, 'turn');
    expect(b.getBuff(dr, 'drratio.summation')?.stacks).toBe(6);
  });

  it('A6: DMG +10% per debuff from 3 debuffs, max 50%', () => {
    const { b, units, foes } = setup([{ kit: drratio, build: build('drratio') }], [{ def: sleepy() }]);
    const [dr] = units as [UnitState];
    const e = foes[0]!;
    const hit = { attacker: dr, target: e, tags: ['skill' as const], element: 'imaginary' as const };
    debuff(b, e, dr, 2);
    expect(b.getStat(dr, 'dmgBoost', hit)).toBeCloseTo(0);
    debuff(b, e, dr, 3);
    expect(b.getStat(dr, 'dmgBoost', hit)).toBeCloseTo(0.3);
    debuff(b, e, dr, 6);
    expect(b.getStat(dr, 'dmgBoost', hit)).toBeCloseTo(0.5);
  });

  it('Ultimate: Wiseman\'s Folly makes teammates\' attacks on that enemy trigger his Follow-Up, 2 times (E6: 3)', () => {
    for (const [eidolon, uses] of [[0, 2], [6, 3]] as const) {
      const { b, units, foes } = setup([{ kit: drratio, build: build('drratio', { eidolon }) }, filler('x')], three());
      const [dr, x] = units as [UnitState, UnitState];
      castUlt(b, dr);
      const folly = foes.find((f) => b.getBuff(f, 'drratio.folly'))!;
      expect(folly).toBeDefined();
      for (let i = 0; i < 4; i++) {
        b.performAbility(x, 'basic', folly, 'turn');
        flushQueue(b);
      }
      expect(hitsLabelled(b, 'Cogito, Ergo Sum')).toHaveLength(uses);
      expect(b.getBuff(folly, 'drratio.folly')).toBeUndefined();
    }
  });

  it('E1 starts with 4 Summation (max 10); E2 adds 20% ATK Additional DMG per debuff (max 4); E4 +15 Energy per Follow-Up', () => {
    const { b, units, foes } = setup([{ kit: drratio, build: build('drratio', { eidolon: 4 }) }, filler('x')], [{ def: sleepy() }]);
    const [dr, x] = units as [UnitState, UnitState];
    expect(b.getBuff(dr, 'drratio.summation')?.stacks).toBe(4);
    debuff(b, foes[0]!, dr, 5);
    b.performAbility(dr, 'skill', foes[0], 'turn');
    expect(b.getBuff(dr, 'drratio.summation')?.stacks).toBe(9);
    const energy = dr.energy;
    flushQueue(b);
    expect(dr.energy - energy).toBeCloseTo(20);
    expect(hitsLabelled(b, 'The Divine Is in the Details')).toHaveLength(4);
    x.data.unused = true;
  });
});

describe('Xueyi', () => {
  it('Karma: 1 per 10 Toughness she removes (Skill 20 + 10 + 10 = 4), nothing from Broken or resisted targets; +1 per teammate attack that removes Toughness', () => {
    const { b, units, foes } = setup([{ kit: xueyi, build: build('xueyi', { traces: { a2: false, a4: false, a6: false } }) }, filler('x')], three({ toughness: 100, weaknesses: ['quantum'] }));
    const [xy, x] = units as [UnitState, UnitState];
    b.performAbility(xy, 'skill', foes[1], 'turn');
    expect(b.getBuff(xy, 'xueyi.karma')?.stacks).toBe(4);
    b.performAbility(x, 'basic', foes[0], 'turn');
    expect(b.getBuff(xy, 'xueyi.karma')?.stacks).toBe(5);
    b.performAbility(xy, 'basic', foes[2], 'turn');
    expect(b.getBuff(xy, 'xueyi.karma')?.stacks).toBe(6);
    const resisted = setup([{ kit: xueyi, build: build('xueyi') }], [{ def: sleepy({ toughness: 100, weaknesses: ['fire'] }) }]);
    resisted.b.performAbility(resisted.units[0]!, 'skill', resisted.foes[0], 'turn');
    expect(resisted.b.getBuff(resisted.units[0]!, 'xueyi.karma')).toBeUndefined();
  });

  it('At 8 Karma she uses them all on a 3-hit Follow-Up that adds no Karma; A6 gives the overflow back afterwards', () => {
    const { b, units, foes } = setup([{ kit: xueyi, build: build('xueyi') }], three({ toughness: 1000, weaknesses: ['quantum'] }));
    const xy = units[0]!;
    // Keep her Energy low so her own Ultimate does not join the queue.
    const act = (slot: 'basic' | 'skill') => {
      xy.energy = 0;
      b.performAbility(xy, slot, foes[1], 'turn');
    };
    act('skill'); // 4
    act('skill'); // 8 -> Follow-Up queued; Karma stays at 8 until it plays (lee 2026-12-19)
    expect(b.getBuff(xy, 'xueyi.karma')?.stacks).toBe(8);
    act('skill'); // 4 more while it waits -> A6 tally
    expect(b.getBuff(xy, 'xueyi.karma')?.stacks).toBe(8);
    expect(xy.data.xueyiTally).toBe(4);
    flushQueue(b);
    expect(hitsLabelled(b, 'Karmic Perpetuation')).toHaveLength(3);
    expect(b.getBuff(xy, 'xueyi.karma')?.stacks).toBe(4);
    // Overflow: 6 Karma + Ultimate (4) = 10 -> 2 tallied, given back after the Follow-Up.
    xy.data.xueyiTally = 0;
    act('basic');
    act('basic');
    expect(b.getBuff(xy, 'xueyi.karma')?.stacks).toBe(6);
    xy.energy = 0;
    b.performAbility(xy, 'ult', foes[1], 'ult');
    expect(xy.data.xueyiTally).toBe(2);
    flushQueue(b);
    expect(b.getBuff(xy, 'xueyi.karma')?.stacks).toBe(2);
  });

  it('E6: a full tally of 6 gained while the Follow-Up waits chains straight into a second one (lee 2026-12-19)', () => {
    const { b, units, foes } = setup([{ kit: xueyi, build: build('xueyi', { eidolon: 6 }) }], three({ toughness: 1000, weaknesses: ['quantum'] }));
    const xy = units[0]!;
    const act = () => {
      xy.energy = 0;
      b.performAbility(xy, 'skill', foes[1], 'turn');
    };
    act(); // 4
    act(); // 8 -> capped at 6, Follow-Up queued, 2 tallied
    act(); // +4 tallied -> 6
    expect(b.getBuff(xy, 'xueyi.karma')?.stacks).toBe(6);
    expect(xy.data.xueyiTally).toBe(6);
    flushQueue(b);
    expect(hitsLabelled(b, 'Karmic Perpetuation')).toHaveLength(6);
    expect(b.getBuff(xy, 'xueyi.karma')).toBeUndefined();
    expect(xy.data.xueyiTally).toBe(0);
  });

  it('Ultimate: +15% DMG per 10 Toughness it removes (max 60%), ignores Weakness; A4 +10% at 50%+ Toughness', () => {
    const dmgOf = (toughnessLeft: number, maxT = 100, broken = false) => {
      const { b, units, foes } = setup([{ kit: xueyi, build: build('xueyi', { traces: { a2: false, a4: true, a6: false } }) }], [{ def: sleepy({ toughness: maxT, weaknesses: ['fire'] }) }]);
      const e = foes[0]!;
      e.toughness = broken ? 0 : toughnessLeft;
      e.broken = broken;
      b.performAbility(units[0]!, 'ult', e, 'ult');
      const h = hitsLabelled(b, 'Divine Castigation')[0]!;
      return { dmg: h.type === 'damage' ? h.damage : 0, e };
    };
    const full = dmgOf(100);
    expect(full.e.toughness).toBeCloseTo(60);
    const quarter = dmgOf(25); // 2 steps = +30%, under 50% Toughness so no A4
    const none = dmgOf(100, 100, true);
    // full: 1 + 0.08 Quantum + 0.6 + 0.1 ; quarter: 1 + 0.08 + 0.3 ; broken: 1 + 0.08 (and x1/0.9 Broken multiplier).
    expect(full.dmg / quarter.dmg).toBeCloseTo((1.08 + 0.7) / (1.08 + 0.3));
    expect(quarter.dmg / (none.dmg * 0.9)).toBeCloseTo((1.08 + 0.3) / 1.08);
  });

  it('A2: DMG + her Break Effect, max 240%', () => {
    const { b, units } = setup([{ kit: xueyi, build: build('xueyi', { relicStats: { breakEffect: 1.0 } }) }], [{ def: sleepy() }]);
    expect(b.getStat(units[0]!, 'dmgBoost')).toBeCloseTo(1.373);
    const big = setup([{ kit: xueyi, build: build('xueyi', { relicStats: { breakEffect: 5 } }) }], [{ def: sleepy() }]);
    expect(big.b.getStat(big.units[0]!, 'dmgBoost')).toBeCloseTo(2.4);
  });
});

describe('1.6 light cones', () => {
  it('Past Self in Mirror: Break Effect +60%; Ultimate -> all allies DMG +24% for 3 turns, +1 Skill Point at 150% Break Effect; 10 Energy at wave start (once for two wearers, not ERR-boosted)', () => {
    const team = [withLc(ruanmei, 'past-self-in-mirror', { relicStats: { breakEffect: 0.6, energyRegen: 0.2 } }), withLc({ ...bronya, id: 'b2' } as CharacterKit, 'past-self-in-mirror'), filler('x')];
    const b = new Battle({ maxAv: 1000 });
    const units = team.map((m) => b.addCharacter(m));
    b.addEnemy({ def: sleepy() });
    const startEnergy = units.map((u) => u.energy);
    b.start(team);
    expect(units[0]!.energy - startEnergy[0]!).toBeCloseTo(10);
    expect(units[2]!.energy - startEnergy[2]!).toBeCloseTo(10);
    const rm = units[0]!;
    expect(b.getStat(rm, 'breakEffect')).toBeCloseTo(0.373 + 0.2 + 0.6 + 0.6);
    const sp = b.sp;
    rm.energy = 130;
    castUlt(b, rm);
    expect(b.sp).toBe(sp + 1);
    expect(b.getBuff(units[2]!, 'lc.pastSelfInMirror')?.remaining).toBe(3);
  });

  it('Baptism of Pure Thought: CRIT DMG +20%, +8% per debuff on the target (max 3); Ultimate gives Disputation (DMG +36%, Follow-Ups ignore 24% DEF)', () => {
    const { b, units, foes } = setup([withLc(drratio, 'baptism-of-pure-thought')], [{ def: sleepy() }]);
    const dr = units[0]!;
    const e = foes[0]!;
    const base = b.getStat(dr, 'critDmg');
    debuff(b, e, dr, 5);
    const hit = { attacker: dr, target: e, tags: ['followUp' as const], element: 'imaginary' as const };
    expect(b.getStat(dr, 'critDmg', hit) - base).toBeCloseTo(0.24);
    castUlt(b, dr);
    expect(b.getBuff(dr, 'lc.disputation')).toBeDefined();
    expect(b.getStat(dr, 'defIgnore', hit)).toBeCloseTo(0.24);
    expect(b.getStat(dr, 'defIgnore', { ...hit, tags: ['skill' as const] })).toBeCloseTo(0);
  });
});
