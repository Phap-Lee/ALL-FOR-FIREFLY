/**
 * HSR 2.0 content: Black Swan, Sparkle, Misha, the ten 2.0 light cones and the two 2.0 relic sets
 * (Pioneer Diver of Dead Waters, Watchmaker, Master of Dream Machinations).
 */
import { describe, expect, it } from 'vitest';
import { valueAt } from '../../core/scaling';
import type { CharacterBuild, CharacterKit, EnemyDef, Path, RelicSetDef, UnitState } from '../../core/types';
import { Battle } from '../../engine/battle';
import type { TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { blackswan } from '../characters/blackswan';
import { kafka } from '../characters/kafka';
import { misha } from '../characters/misha';
import { sparkle } from '../characters/sparkle';
import { V2_0_CHARACTERS } from '../characters/v2-0';
import { bronya } from '../characters/bronya';
import { CHARACTERS, PLANAR_SETS, RELIC_SETS } from '../index';
import { ALL_LIGHT_CONES, LIGHT_CONES } from '../lightcones';

const NO_TRACES = { a2: false, a4: false, a6: false };
const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), technique: false, ...extra });
const bigDummy = (o: Partial<EnemyDef> = {}) => dummyEnemy({ id: 'dummy', rank: 'elite', baseStats: { hp: 1e9, atk: 500, spd: 100 }, ...o });
const sleepy = (o: Partial<EnemyDef> = {}) => bigDummy({ baseStats: { hp: 1e9, atk: 500, spd: 1 }, ...o });
const castUlt = (b: Battle, u: UnitState) => {
  u.energy = b.maxEnergy(u);
  (b as unknown as { castQueuedUlt(u: UnitState): void }).castQueuedUlt(u);
};
const takeTurn = (b: Battle, u: UnitState) => (b as unknown as { takeTurn(u: UnitState, extra: boolean): void }).takeTurn(u, false);
const damageLabelled = (b: Battle, label: string) => b.log.filter((l) => l.type === 'damage' && l.label === label) as { damage: number; targetId: string }[];
const withLc = (kit: CharacterKit, lcId: string, extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({
  kit, build: build(kit.id, { lightCone: { id: lcId, superimposition: 1 }, ...extra }), lightCone: LIGHT_CONES[lcId],
});
const withSet = (kit: CharacterKit, set: RelicSetDef, extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({
  kit, build: build(kit.id, { relicSets: [{ id: set.id, pieces: 4 }], ...extra }), relicSets: [set],
});
/** A do-nothing ally with plain stats (1000 ATK, 500 DEF, no % bonuses). */
const fillerKit = (id: string, o: { spd?: number; path?: Path; element?: 'quantum' | 'ice' | 'wind' } = {}): CharacterKit => ({
  ...simpleKit({ id, spd: o.spd ?? 1, path: o.path, element: o.element }),
  policy: { chooseAction: () => ({ slot: 'basic' as const }), wantsUlt: () => false },
});
const filler = (id: string, o: { spd?: number; path?: Path; element?: 'quantum' | 'ice' | 'wind' } = {}): TeamMemberInput => ({ kit: fillerKit(id, o), build: build(id) });

function setup(team: TeamMemberInput[], enemies: { def: EnemyDef; id?: string }[]): { b: Battle; units: UnitState[]; foes: UnitState[] } {
  const b = new Battle({ maxAv: 1000 });
  const units = team.map((m) => b.addCharacter(m));
  const foes = enemies.map((e) => b.addEnemy(e));
  b.start(team);
  return { b, units, foes };
}
const three = (o: Partial<EnemyDef> = {}) => [{ def: sleepy(o), id: 'l' }, { def: sleepy(o), id: 'm' }, { def: sleepy(o), id: 'r' }];
/** Black Swan with enough Effect Hit Rate that every 65% base chance lands (65% x 1.55 > 100%). */
const sureSwan = (extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: blackswan, build: build('blackswan', { relicStats: { effectHitRate: 0.45 }, ...extra }) });
const arcana = (b: Battle, e: UnitState) => b.getBuff(e, 'blackswan.arcana');

describe('HSR 2.0 catalogue', () => {
  it('registers Black Swan, Sparkle and Misha', () => {
    expect(V2_0_CHARACTERS.map((k) => k.id).sort()).toEqual(['blackswan', 'misha', 'sparkle']);
    for (const k of V2_0_CHARACTERS) {
      expect(CHARACTERS[k.id]).toBe(k);
      expect(k.meta.releasedIn).toBe('2.0');
      expect(k.exEidolon).toBeUndefined();
    }
  });

  it('has the ten 2.0 light cones and the two 2.0 relic sets; the 5-stars point to their cones', () => {
    expect(ALL_LIGHT_CONES.filter((l) => l.meta.releasedIn === '2.0').map((l) => l.id).sort()).toEqual([
      'destinys-threads-forewoven', 'dreamville-adventure', 'earthly-escapade', 'final-victor', 'flames-afar',
      'indelible-promise', 'its-showtime', 'reforged-remembrance', 'the-day-the-cosmos-fell', 'what-is-real',
    ]);
    expect(LIGHT_CONES[blackswan.signatureLightCone!]?.name).toBe('Reforged Remembrance');
    expect(LIGHT_CONES[sparkle.signatureLightCone!]?.name).toBe('Earthly Escapade');
    expect([...Object.values(RELIC_SETS), ...Object.values(PLANAR_SETS)].filter((s) => s.meta.releasedIn === '2.0').map((s) => s.id).sort()).toEqual([
      'pioneer-diver-of-dead-waters', 'watchmaker-master-of-dream-machinations',
    ]);
  });

  it.each(V2_0_CHARACTERS.map((k) => [k.name, k] as const))('%s fights 300 AV without errors (E0, E6, Technique)', (_n, kit: CharacterKit) => {
    const weak = ['physical', 'fire', 'ice', 'lightning', 'wind', 'quantum', 'imaginary'] as const;
    for (const [eidolon, technique] of [[0, false], [6, false], [0, true]] as const) {
      const b = new Battle({ maxAv: 300 });
      b.addCharacter({ kit, build: { ...simpleBuild(kit.id), eidolon, technique } });
      b.addCharacter({ kit: kafka, build: simpleBuild('kafka') });
      b.addCharacter({ kit: bronya, build: simpleBuild('bronya') });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 20_000, atk: 300, spd: 90 }, toughness: 20, weaknesses: ['quantum', 'ice', 'wind'], attackPattern: { single: 1, aoe: 1 } }), id: 'mob1', respawn: true });
      b.addEnemy({ def: bigDummy({ toughness: 60, weaknesses: [...weak], attackPattern: { single: 1, blast: 1 } }) });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 20_000, atk: 300, spd: 90 }, toughness: 20, weaknesses: ['imaginary'] }), id: 'mob2', respawn: true });
      expect(() => b.run()).not.toThrow();
    }
  });

  it('level tables match nanoka.cc (all 575 values checked when written; spot checks here)', () => {
    expect(valueAt(blackswan.abilities.talent!.params.dot!, 12)).toBeCloseTo(2.64);
    expect(valueAt(blackswan.abilities.talent!.params.perStack!, 12)).toBeCloseTo(0.132);
    expect(valueAt(blackswan.abilities.skill.params.def!, 12)).toBeCloseTo(0.22);
    expect(valueAt(blackswan.abilities.ult.params.vuln!, 12)).toBeCloseTo(0.27);
    expect(valueAt(sparkle.abilities.skill.params.cdPct!, 12)).toBeCloseTo(0.264);
    expect(valueAt(sparkle.abilities.skill.params.cdFlat!, 12)).toBeCloseTo(0.486);
    expect(valueAt(sparkle.abilities.talent!.params.vuln!, 12)).toBeCloseTo(0.044);
    expect(valueAt(sparkle.abilities.ult.params.cipherPerStack!, 12)).toBeCloseTo(0.0648);
    expect(valueAt(misha.abilities.ult.params.dmg!, 12)).toBeCloseTo(0.648);
    expect(valueAt(misha.abilities.talent!.params.energy!, 12)).toBeCloseTo(2.2);
  });
});

describe('Engine additions (2.0)', () => {
  it('spChanged reports Skill Points that overflow, even when none fit', () => {
    const { b } = setup([filler('x')], [{ def: sleepy() }]);
    const seen: { delta: number; overflow?: number }[] = [];
    b.on('spChanged', ({ delta, overflow }) => seen.push({ delta, overflow }));
    b.gainSP(4); // 3 -> 5, 2 lost
    b.gainSP(1); // full: 1 lost
    expect(seen).toEqual([{ delta: 2, overflow: 2 }, { delta: 0, overflow: 1 }]);
  });

  it('addMaxSp raises the Skill Point maximum and cuts Skill Points when it is lowered', () => {
    const { b } = setup([filler('x')], [{ def: sleepy() }]);
    b.addMaxSp(2);
    b.gainSP(10);
    expect(b.maxSp).toBe(7);
    expect(b.sp).toBe(7);
    b.addMaxSp(-3);
    expect(b.sp).toBe(4);
  });
});

describe('Black Swan', () => {
  it('policy: Skill only with more than 3 Skill Points (lee 2026-12-19)', () => {
    const { b, units } = setup([sureSwan()], [{ def: sleepy() }]);
    const ctx = (b as unknown as { meta(u: UnitState): { ctx: never } }).meta(units[0]!).ctx;
    const pick = (sp: number) => {
      (b as unknown as { _sp: number })._sp = sp;
      return blackswan.policy!.chooseAction(ctx).slot;
    };
    expect(pick(3)).toBe('basic');
    expect(pick(4)).toBe('skill');
  });

  it('A2: every enemy she attacks gets 5 Arcana; Arcana counts as Wind Shear, Bleed, Burn and Shock and cannot be dispelled', () => {
    const { b, units, foes } = setup([sureSwan({ traces: { a2: true, a4: false, a6: false } })], three());
    b.performAbility(units[0]!, 'skill', foes[1], 'turn');
    for (const e of foes) expect(arcana(b, e)?.stacks).toBe(5);
    expect(arcana(b, foes[0]!)!.def.flags).toEqual(expect.arrayContaining(['windShear', 'bleed', 'burn', 'shock', 'dot']));
    expect(arcana(b, foes[0]!)!.def.dispellable).toBe(false);
    // Skill DEF reduction 20.8% on all three.
    for (const e of foes) expect(b.getStat(e, 'defReduction')).toBeCloseTo(0.208);
  });

  it('Arcana ticks for 240% + 12% per stack of her ATK, then halves; the tick\'s own Talent roll adds 1 after', () => {
    const { b, units, foes } = setup([sureSwan({ traces: { a2: true, a4: false, a6: false } })], [{ def: sleepy() }]);
    const [bs] = units as [UnitState];
    const e = foes[0]!;
    b.performAbility(bs, 'basic', e, 'turn');
    arcana(b, e)!.stacks = 10;
    takeTurn(b, e);
    expect(arcana(b, e)!.stacks).toBe(6); // 10 -> 5 -> +1
    arcana(b, e)!.stacks = 40;
    takeTurn(b, e);
    const ticks = damageLabelled(b, 'Arcana');
    expect(ticks).toHaveLength(2);
    expect(ticks[1]!.damage / ticks[0]!.damage).toBeCloseTo((2.4 + 0.12 * 40) / (2.4 + 0.12 * 10));
    expect(arcana(b, e)!.stacks).toBe(21);
  });

  it('stacks over 50 count for the tick, then are cut to 50 before halving; Epiphany only cuts', () => {
    const { b, units, foes } = setup([sureSwan({ traces: { a2: true, a4: false, a6: false } })], [{ def: sleepy() }]);
    const [bs] = units as [UnitState];
    const e = foes[0]!;
    b.performAbility(bs, 'basic', e, 'turn');
    arcana(b, e)!.stacks = 120;
    takeTurn(b, e);
    expect(arcana(b, e)!.stacks).toBe(26); // 120 -> 50 -> 25 -> +1
    castUlt(b, bs);
    expect(b.getBuff(e, 'blackswan.epiphany')).toBeDefined();
    expect(b.getStat(e, 'vulnerability')).toBeCloseTo(0.25);
    const before = arcana(b, e)!.stacks;
    expect(before).toBeGreaterThanOrEqual(26 + 5); // A2 from the Ultimate, Epiphany may add more
    takeTurn(b, e);
    expect(arcana(b, e)!.stacks).toBe(Math.min(before, 50) + 1);
  });

  it('turn-start tick splashes adjacent enemies with 180% Arcana DMG; DMG from Arcana ignores 20% DEF', () => {
    const { b, units, foes } = setup([sureSwan({ traces: NO_TRACES })], three());
    const [bs] = units as [UnitState];
    const [l, m, r] = foes as [UnitState, UnitState, UnitState];
    b.addBuff(m, { ...arcanaDefFor(), id: 'blackswan.arcana' }, { source: bs, stacks: 10 });
    takeTurn(b, m);
    const splash = damageLabelled(b, 'Arcana (adjacent)');
    expect(splash.map((s) => s.targetId).sort()).toEqual([l.id, r.id].sort());
    // Splash DMG / tick DMG = 180% / (240% + 120%), same DEF ignore on both.
    expect(splash[0]!.damage / damageLabelled(b, 'Arcana')[0]!.damage).toBeCloseTo(1.8 / 3.6);
    // The splash is a DoT instance: each neighbour rolled for (and got) 1 Arcana.
    expect(arcana(b, l)?.stacks).toBe(1);
    expect(arcana(b, r)?.stacks).toBe(1);
  });

  it('a detonation cuts Arcana back to 50 but does not halve it (lee 2026-12-18)', () => {
    const { b, units, foes } = setup([sureSwan({ traces: NO_TRACES }), { kit: kafka, build: build('kafka', { traces: NO_TRACES }) }], [{ def: sleepy() }]);
    const [bs, kf] = units as [UnitState, UnitState];
    const e = foes[0]!;
    b.addBuff(e, arcanaDefFor(), { source: bs, stacks: 70 });
    b.performAbility(kf, 'skill', e, 'turn');
    expect(arcana(b, e)!.stacks).toBe(51); // 70 -> cut to 50 -> +1 from the Talent
  });

  it('Talent: another character\'s DoT ticking gives Arcana; Kafka\'s detonation sets Arcana off without halving it', () => {
    const { b, units, foes } = setup([sureSwan({ traces: NO_TRACES }), { kit: kafka, build: build('kafka', { traces: NO_TRACES }) }], [{ def: sleepy() }]);
    const [bs, kf] = units as [UnitState, UnitState];
    const e = foes[0]!;
    b.addBuff(e, { ...arcanaDefFor(), id: 'blackswan.arcana' }, { source: bs, stacks: 20 });
    b.performAbility(kf, 'skill', e, 'turn');
    expect(damageLabelled(b, 'Arcana (Kafka Caressing Moonlight)')).toHaveLength(1);
    // Detonation: no halving, +1 from the Talent (a DoT instance).
    expect(arcana(b, e)!.stacks).toBe(21);
  });

  it('A6: all allies deal more DMG equal to 60% of her Effect Hit Rate, up to 72%', () => {
    const { b, units } = setup([sureSwan({ traces: { a2: false, a4: false, a6: true } }), filler('x')], [{ def: sleepy() }]);
    expect(b.getStat(units[1]!, 'dmgBoost')).toBeCloseTo(0.6 * (0.1 + 0.45));
    const big = setup([{ kit: blackswan, build: build('blackswan', { relicStats: { effectHitRate: 2 } }) }], [{ def: sleepy() }]);
    expect(big.b.getStat(big.units[0]!, 'dmgBoost')).toBeCloseTo(0.72);
  });

  it('A4 and E2: enemies entering combat get Arcana (1, E2 +30) and the Skill\'s DEF reduction', () => {
    const { b, foes } = setup([sureSwan({ eidolon: 2, traces: { a2: false, a4: true, a6: false } })], [{ def: sleepy() }]);
    expect(arcana(b, foes[0]!)!.stacks).toBe(31);
    expect(b.getStat(foes[0]!, 'defReduction')).toBeCloseTo(0.208);
  });

  it('E1: enemies with Arcana have Wind, Physical, Fire and Lightning RES -25%', () => {
    const { b, units, foes } = setup([sureSwan({ eidolon: 1, traces: NO_TRACES })], [{ def: sleepy() }]);
    const e = foes[0]!;
    expect(b.getStat(e, 'windRes')).toBeCloseTo(0);
    b.addBuff(e, { ...arcanaDefFor(), id: 'blackswan.arcana' }, { source: units[0]!, stacks: 1 });
    for (const k of ['windRes', 'physicalRes', 'fireRes', 'lightningRes'] as const) expect(b.getStat(e, k)).toBeCloseTo(-0.25);
  });

  it('E6: every stack she inflicts adds 1 more (E2 on entering: 30 -> 60, then A2: 5 -> 10)', () => {
    const { b, units, foes } = setup([sureSwan({ eidolon: 6, traces: { a2: true, a4: false, a6: false } })], [{ def: sleepy() }]);
    expect(arcana(b, foes[0]!)!.stacks).toBe(60);
    b.performAbility(units[0]!, 'basic', foes[0], 'turn');
    expect(arcana(b, foes[0]!)!.stacks).toBe(70);
  });
});

/** A plain Arcana def for tests that place stacks by hand (same flags and DoT as hers at Lv10). */
function arcanaDefFor() {
  return {
    id: 'blackswan.arcana', name: 'Arcana', kind: 'debuff' as const, dispellable: false, maxStacks: 100_000,
    flags: ['dot', 'windShear', 'bleed', 'burn', 'shock'],
    dot: { element: 'wind' as const, multiplier: 2.4, perStack: 0.12, scaling: 'atk' as const, tickLast: true },
  };
}

describe('Sparkle', () => {
  it('Talent: Max Skill Points +2 (E4 +3)', () => {
    expect(setup([{ kit: sparkle, build: build('sparkle') }], [{ def: sleepy() }]).b.maxSp).toBe(7);
    expect(setup([{ kit: sparkle, build: build('sparkle', { eidolon: 4 }) }], [{ def: sleepy() }]).b.maxSp).toBe(8);
  });

  it('Ultimate: +6 Skill Points; the overflow is recorded and given back at the end of an ally\'s turn', () => {
    const { b, units } = setup([{ kit: sparkle, build: build('sparkle') }, filler('x')], [{ def: sleepy() }]);
    const [sp, x] = units as [UnitState, UnitState];
    expect(b.sp).toBe(3);
    castUlt(b, sp);
    expect(b.sp).toBe(7);
    expect(sp.data.sparkleSpRecord).toBe(2);
    b.gainSP(-4, x); // 3 left
    takeTurn(b, x); // Basic ATK +1 = 4, turn end gives back 2
    expect(b.sp).toBe(6);
    expect(sp.data.sparkleSpRecord).toBe(0);
  });

  it('Talent: every Skill Point an ally spends = 1 Figment stack (max 3): enemies take 4% more DMG per stack, 10% per stack from allies with Cipher', () => {
    const { b, units, foes } = setup([{ kit: sparkle, build: build('sparkle') }, filler('x')], [{ def: sleepy() }]);
    const [sp, x] = units as [UnitState, UnitState];
    const e = foes[0]!;
    const vuln = (from: UnitState) => b.getStat(e, 'vulnerability', { attacker: from, target: e, tags: ['basic'], element: 'quantum' });
    b.gainSP(-2, x);
    expect(b.getBuff(sp, 'sparkle.figment')?.stacks).toBe(2);
    expect(vuln(x)).toBeCloseTo(0.08);
    castUlt(b, sp);
    expect(vuln(x)).toBeCloseTo(2 * (0.04 + 0.06));
    b.gainSP(-3, x);
    expect(b.getBuff(sp, 'sparkle.figment')?.stacks).toBe(3);
  });

  it('Skill: CRIT DMG = 24% of her CRIT DMG + 45% (snapshot, her own converted CRIT DMG left out), Action Advance 50%; A6 RES PEN +10%, team ATK +45%', () => {
    const { b, units } = setup([{ kit: sparkle, build: build('sparkle') }, filler('x')], [{ def: sleepy() }]);
    const [sp, x] = units as [UnitState, UnitState];
    const advanced: number[] = [];
    b.on('actionAdvanced', ({ unit, pct }) => unit.id === x.id && advanced.push(pct));
    b.performAbility(sp, 'skill', sp, 'turn'); // on herself first: no advance
    const own = 0.5 + 0.24;
    expect(b.getStat(sp, 'critDmg')).toBeCloseTo(own + 0.24 * own + 0.45);
    b.performAbility(sp, 'skill', x, 'turn');
    expect(b.getStat(x, 'critDmg') - 0.5).toBeCloseTo(0.24 * own + 0.45);
    expect(b.getStat(x, 'resPen')).toBeCloseTo(0.1);
    expect(b.getStat(x, 'atkPct')).toBeCloseTo(0.45);
    expect(advanced).toEqual([0.5]);
  });

  it('A4: an ally spending 3 Skill Points in one turn makes her next Skill free', () => {
    const { b, units } = setup([{ kit: sparkle, build: build('sparkle') }, filler('x')], [{ def: sleepy() }]);
    const [sp, x] = units as [UnitState, UnitState];
    b.gainSP(-3, x);
    expect(b.sp).toBe(0);
    takeTurn(b, sp); // Skill on x with no Skill Point
    expect(b.getBuff(x, 'sparkle.dreamdiver')).toBeDefined();
    expect(b.sp).toBe(0);
    expect(sp.data.sparkleFreeSkill).toBe(false);
  });
});

describe('Misha', () => {
  it('E6: DMG +30% ends with an off-turn Ultimate, but lasts to the end of his turn when cast during it (lee 2026-12-19)', () => {
    const { b, units, foes } = setup([{ kit: misha, build: build('misha', { eidolon: 6, traces: NO_TRACES }) }], [{ def: sleepy() }]);
    const mi = units[0]!;
    const ev = (e: string) => (b as unknown as { emit(e: string, p: unknown): void }).emit(e, { unit: mi });
    const base = b.getStat(mi, 'dmgBoost');
    const seen: number[] = [];
    b.on('beforeHit', ({ req }) => { if (req.source.id === mi.id) seen.push(b.getStat(mi, 'dmgBoost') - base); });
    b.performAbility(mi, 'ult', foes[0], 'ult'); // off-turn
    expect(seen.every((x) => Math.abs(x - 0.3) < 1e-9)).toBe(true);
    expect(b.getBuff(mi, 'misha.e6')).toBeUndefined();
    ev('turnStart');
    b.performAbility(mi, 'ult', foes[0], 'ult'); // during his turn, before acting
    seen.length = 0;
    b.performAbility(mi, 'basic', foes[0], 'turn');
    expect(seen[0]).toBeCloseTo(0.3);
    ev('turnEnd');
    expect(b.getBuff(mi, 'misha.e6')).toBeUndefined();
  });

  it('Skill Points spent by allies add Ultimate hits (his Skill = 2 hits); the Ultimate has 3 + that, then resets', () => {
    const { b, units, foes } = setup([{ kit: misha, build: build('misha', { traces: NO_TRACES }) }, filler('x')], [{ def: sleepy() }]);
    const [mi, x] = units as [UnitState, UnitState];
    b.performAbility(mi, 'skill', foes[0], 'turn');
    b.gainSP(-1, x);
    castUlt(b, mi);
    expect(damageLabelled(b, 'Misha G—Gonna Be Late!')).toHaveLength(6);
    castUlt(b, mi);
    expect(damageLabelled(b, 'Misha G—Gonna Be Late!')).toHaveLength(9);
  });

  it('never more than 10 hits (E1 adds 1 per enemy on top)', () => {
    const { b, units, foes } = setup([{ kit: misha, build: build('misha', { traces: NO_TRACES }) }, filler('x')], [{ def: sleepy() }]);
    b.gainSP(4);
    b.gainSP(-5, units[1]!);
    b.gainSP(5);
    b.gainSP(-5, units[1]!);
    castUlt(b, units[0]!);
    expect(damageLabelled(b, 'Misha G—Gonna Be Late!')).toHaveLength(10);
    expect(foes[0]!.alive).toBe(true);
    const e1 = setup([{ kit: misha, build: build('misha', { eidolon: 1, traces: NO_TRACES }) }], three());
    castUlt(e1.b, e1.units[0]!);
    expect(damageLabelled(e1.b, 'Misha G—Gonna Be Late!')).toHaveLength(6);
  });

  it('A2: the first hit Freezes (20% + 80%); A6: CRIT DMG +30% against Frozen enemies; the Freeze deals 30% ATK Ice Additional DMG and skips the turn', () => {
    const { b, units, foes } = setup([{ kit: misha, build: build('misha') }], [{ def: sleepy() }]);
    const [mi] = units as [UnitState];
    const e = foes[0]!;
    castUlt(b, mi);
    expect(b.getBuff(e, 'misha.freeze')).toBeDefined();
    expect(b.getStat(mi, 'critDmg', { attacker: mi, target: e, tags: ['ult'], element: 'ice' })).toBeCloseTo(0.5 + 0.3);
    const acted = b.log.filter((l) => l.type === 'action' && l.unitId === e.id).length;
    takeTurn(b, e);
    expect(damageLabelled(b, 'Misha Freeze')).toHaveLength(1);
    expect(b.log.filter((l) => l.type === 'action' && l.unitId === e.id).length).toBe(acted);
  });

  it('Technique: next Ultimate +2 hits', () => {
    const { b, units } = setup([{ kit: misha, build: build('misha', { technique: true, traces: NO_TRACES }) }], [{ def: sleepy() }]);
    castUlt(b, units[0]!);
    expect(damageLabelled(b, 'Misha G—Gonna Be Late!')).toHaveLength(5);
  });
});

describe('2.0 light cones', () => {
  it('Earthly Escapade: Mask at the start (teammates CR +10%, CD +28%); every 4 Skill Points she recovers (overflow too) renews Mask for 4 turns', () => {
    const { b, units } = setup([withLc(sparkle, 'earthly-escapade'), filler('x')], [{ def: sleepy() }]);
    const [sp, x] = units as [UnitState, UnitState];
    expect(b.getStat(x, 'critRate')).toBeCloseTo(0.05 + 0.1);
    expect(b.getStat(x, 'critDmg')).toBeCloseTo(0.5 + 0.28);
    expect(b.getStat(sp, 'critRate')).toBeCloseTo(0.05);
    expect(b.getBuff(sp, 'lc.earthlyEscapade.mask')?.remaining).toBe(3);
    castUlt(b, sp); // 6 points: Mask (4 turns) at the 4th, then 2 stacks
    expect(b.getBuff(sp, 'lc.earthlyEscapade.mask')?.remaining).toBe(4);
    expect(b.getBuff(sp, 'lc.earthlyEscapade.flame')?.stacks).toBe(2);
  });

  it('Dreamville Adventure: allies deal +12% DMG with the type of ability the wearer used last', () => {
    const { b, units, foes } = setup([withLc(fillerKit('w', { path: 'harmony' }), 'dreamville-adventure'), filler('x')], [{ def: sleepy() }]);
    const [w, x] = units as [UnitState, UnitState];
    const e = foes[0]!;
    const boost = (tag: 'basic' | 'skill') => b.getStat(x, 'dmgBoost', { attacker: x, target: e, tags: [tag], element: 'quantum' });
    b.performAbility(w, 'skill', e, 'turn');
    expect(boost('skill')).toBeCloseTo(0.12);
    expect(boost('basic')).toBeCloseTo(0);
    b.performAbility(w, 'basic', e, 'turn');
    expect(boost('skill')).toBeCloseTo(0);
    expect(boost('basic')).toBeCloseTo(0.12);
  });

  it('Dreamville Adventure: two wearers share one Childishness, the latest to act overwrites it (lee 2026-12-19)', () => {
    const { b, units, foes } = setup(
      [withLc(fillerKit('w', { path: 'harmony' }), 'dreamville-adventure'), withLc(fillerKit('v', { path: 'harmony' }), 'dreamville-adventure'), filler('x')],
      [{ def: sleepy() }],
    );
    const [w, v, x] = units as [UnitState, UnitState, UnitState];
    const e = foes[0]!;
    const boost = (tag: 'basic' | 'skill') => b.getStat(x, 'dmgBoost', { attacker: x, target: e, tags: [tag], element: 'quantum' });
    b.performAbility(w, 'skill', e, 'turn');
    b.performAbility(v, 'basic', e, 'turn');
    expect(boost('skill')).toBeCloseTo(0); // w's Skill Childishness was overwritten
    expect(boost('basic')).toBeCloseTo(0.12); // counted once, not twice
    b.performAbility(w, 'skill', e, 'turn');
    expect(boost('skill')).toBeCloseTo(0.12);
    expect(boost('basic')).toBeCloseTo(0);
  });

  it('Final Victor: each CRIT hit = 1 Good Fortune (CD +8%, max 4), removed at the end of the wearer\'s turn', () => {
    const { b, units } = setup([withLc(fillerKit('w', { path: 'hunt' }), 'final-victor', { relicStats: { critRate: 1 } })], [{ def: sleepy() }]);
    const [w] = units as [UnitState];
    b.performAbility(w, 'basic', undefined, 'turn');
    expect(b.getBuff(w, 'lc.finalVictor')?.stacks).toBe(1);
    expect(b.getStat(w, 'atkPct')).toBeCloseTo(0.12);
    takeTurn(b, w);
    expect(b.getBuff(w, 'lc.finalVictor')).toBeUndefined();
  });

  it('Flames Afar: paying more than 25% Max HP at once heals 15% and gives DMG +25%, then waits 3 turns', () => {
    const { b, units } = setup([withLc(fillerKit('w', { path: 'destruction' }), 'flames-afar')], [{ def: sleepy() }]);
    const [w] = units as [UnitState];
    const max = b.maxHp(w);
    b.consumeHp(w, max * 0.3, 'test');
    expect(w.hp).toBeCloseTo(max * 0.85);
    expect(b.getStat(w, 'dmgBoost')).toBeCloseTo(0.25);
    b.consumeHp(w, max * 0.3, 'test');
    expect(w.hp).toBeCloseTo(max * 0.55);
  });

  it('Indelible Promise: Ultimate gives CRIT Rate +15% (the Ultimate itself too); Break Effect +28%', () => {
    const ulter = { ...fillerKit('w', { path: 'destruction' }), policy: { chooseAction: () => ({ slot: 'basic' as const }), wantsUlt: () => true } };
    const { b, units } = setup([withLc(ulter, 'indelible-promise')], [{ def: sleepy() }]);
    const [w] = units as [UnitState];
    expect(b.getStat(w, 'breakEffect')).toBeCloseTo(0.28);
    castUlt(b, w);
    expect(b.getStat(w, 'critRate')).toBeCloseTo(0.05 + 0.15);
  });

  it('Destiny\'s Threads Forewoven: +0.8% DMG per full 100 DEF, Effect RES +12%', () => {
    const { b, units } = setup([withLc(fillerKit('w', { path: 'preservation' }), 'destinys-threads-forewoven')], [{ def: sleepy() }]);
    // DEF 500 + 463.05 = 963.05 -> 9 x 0.8%.
    expect(b.getStat(units[0]!, 'dmgBoost')).toBeCloseTo(0.072);
    expect(b.getStat(units[0]!, 'effectRes')).toBeCloseTo(0.12);
  });

  it('The Day The Cosmos Fell: an attack hitting 2+ enemies weak to her Type gives CRIT DMG +20%', () => {
    const blastKit = { ...fillerKit('w', { path: 'erudition' }) };
    blastKit.abilities = { ...blastKit.abilities, skill: { ...blastKit.abilities.skill, target: 'blast', params: { dmg: blastKit.abilities.skill.params.dmg!, adj: blastKit.abilities.skill.params.dmg! } } };
    const { b, units, foes } = setup([withLc(blastKit, 'the-day-the-cosmos-fell')], three({ weaknesses: ['quantum'] }));
    const [w] = units as [UnitState];
    b.performAbility(w, 'basic', foes[1], 'turn');
    expect(b.getBuff(w, 'lc.cosmosFell')).toBeUndefined();
    const seen: number[] = [];
    b.on('beforeHit', ({ req }) => { if (req.source.id === w.id) seen.push(b.getStat(w, 'critDmg')); });
    b.performAbility(w, 'skill', foes[1], 'turn');
    expect(b.getBuff(w, 'lc.cosmosFell')).toBeDefined();
    expect(b.getStat(w, 'critDmg')).toBeCloseTo(0.5 + 0.2);
    // Read from the target list before the hits: the triggering Skill is already boosted (lee 2026-12-19).
    expect(seen.length).toBeGreaterThan(1);
    for (const cd of seen) expect(cd).toBeCloseTo(0.7);
  });

  it('It\'s Showtime: every debuff the wearer inflicts = 1 Trick (+6% DMG, max 3); ATK +20% at 80%+ Effect Hit Rate', () => {
    const { b, units, foes } = setup([withLc(fillerKit('w', { path: 'nihility' }), 'its-showtime', { relicStats: { effectHitRate: 0.8 } })], [{ def: sleepy() }]);
    const [w] = units as [UnitState];
    for (let i = 0; i < 4; i++) b.addBuff(foes[0]!, { id: `t${i}`, name: 'd', kind: 'debuff', duration: 2 }, { source: w });
    expect(b.getBuff(w, 'lc.itsShowtime')?.stacks).toBe(3);
    expect(b.getStat(w, 'dmgBoost')).toBeCloseTo(0.18);
    expect(b.getStat(w, 'atkPct')).toBeCloseTo(0.2);
  });

  it('Reforged Remembrance: hitting an enemy with Arcana gives all 4 Prophet stacks (ATK +20%, DoT DEF ignore 28.8%)', () => {
    const { b, units, foes } = setup([withLc(blackswan, 'reforged-remembrance', { traces: NO_TRACES })], [{ def: sleepy() }]);
    const [bs] = units as [UnitState];
    b.addBuff(foes[0]!, arcanaDefFor(), { source: bs, stacks: 1 });
    b.performAbility(bs, 'basic', foes[0], 'turn');
    expect(b.getBuff(bs, 'lc.reforgedRemembrance')?.stacks).toBe(4);
    expect(b.getStat(bs, 'defIgnore', { attacker: bs, target: foes[0]!, tags: ['dot'], element: 'wind' })).toBeCloseTo(0.288);
    expect(b.getStat(bs, 'effectHitRate')).toBeCloseTo(0.1 + 0.4);
  });

  it('What Is Real?: after a Basic ATK, heals the wearer 2% Max HP + 800', () => {
    const { b, units } = setup([withLc(fillerKit('w', { path: 'abundance' }), 'what-is-real')], [{ def: sleepy() }]);
    const [w] = units as [UnitState];
    const heals: number[] = [];
    b.on('healed', ({ target, amount }) => target.id === w.id && heals.push(amount));
    b.performAbility(w, 'basic', undefined, 'turn');
    expect(heals).toHaveLength(1);
    expect(heals[0]).toBeCloseTo(b.maxHp(w) * 0.02 + 800);
  });
});

describe('2.0 relic sets', () => {
  const pioneer = RELIC_SETS['pioneer-diver-of-dead-waters']!;
  const watchmaker = RELIC_SETS['watchmaker-master-of-dream-machinations']!;

  it('Pioneer Diver 4pc: CR +4%, CD +8%/12% vs 2/3 debuffs; doubled for 1 turn after the wearer inflicts a debuff. 2pc: +12% DMG vs debuffed', () => {
    const { b, units, foes } = setup([withSet(fillerKit('w'), pioneer), filler('x')], [{ def: sleepy() }]);
    const [w, x] = units as [UnitState, UnitState];
    const e = foes[0]!;
    const q = { attacker: w, target: e, tags: ['basic' as const], element: 'quantum' as const };
    expect(b.getStat(w, 'critRate')).toBeCloseTo(0.05 + 0.04);
    b.addBuff(e, { id: 'd1', name: 'd', kind: 'debuff', duration: 3 }, { source: x });
    b.addBuff(e, { id: 'd2', name: 'd', kind: 'debuff', duration: 3 }, { source: x });
    expect(b.getStat(w, 'critDmg', q)).toBeCloseTo(0.5 + 0.08);
    expect(b.getStat(w, 'dmgBoost', q)).toBeCloseTo(0.12);
    b.addBuff(e, { id: 'd3', name: 'd', kind: 'debuff', duration: 3 }, { source: w });
    expect(b.getStat(w, 'critDmg', q)).toBeCloseTo(0.5 + 0.24);
    expect(b.getStat(w, 'critRate')).toBeCloseTo(0.05 + 0.08);
  });

  it('Watchmaker 4pc: an Ultimate on allies gives all allies Break Effect +30% for 2 turns; 2pc Break Effect +16%', () => {
    const { b, units } = setup([withSet(sparkle, watchmaker), filler('x')], [{ def: sleepy() }]);
    const [sp, x] = units as [UnitState, UnitState];
    expect(b.getStat(sp, 'breakEffect')).toBeCloseTo(0.16);
    castUlt(b, sp);
    expect(b.getStat(x, 'breakEffect')).toBeCloseTo(0.3);
    expect(b.getBuff(x, 'relic.watchmaker')?.remaining).toBe(2);
  });
});
