/**
 * HSR 1.5 content: Argenti, Huohuo (reworked kit), Hanya, the three 1.5 light cones and the four
 * 1.5 relic sets (The Ashblazing Grand Duke, Prisoner in Deep Confinement, Glamoth, Penacony).
 */
import { describe, expect, it } from 'vitest';
import { valueAt } from '../../core/scaling';
import type { BuffDef, CharacterBuild, CharacterKit, EnemyDef, RelicSetDef, UnitState } from '../../core/types';
import { Battle } from '../../engine/battle';
import type { TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { argenti } from '../characters/argenti';
import { bronya } from '../characters/bronya';
import { hanya } from '../characters/hanya';
import { huohuo } from '../characters/huohuo';
import { topaz } from '../characters/topaz';
import { V1_5_CHARACTERS } from '../characters/v1-5';
import { countDots } from '../helpers';
import { CHARACTERS, PLANAR_SETS, RELIC_SETS } from '../index';
import { ALL_LIGHT_CONES, LIGHT_CONES } from '../lightcones';

const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), technique: false, ...extra });
const bigDummy = (o: Partial<EnemyDef> = {}) => dummyEnemy({ id: 'dummy', rank: 'elite', baseStats: { hp: 1e9, atk: 500, spd: 100 }, ...o });
const sleepy = (o: Partial<EnemyDef> = {}) => bigDummy({ baseStats: { hp: 1e9, atk: 500, spd: 1 }, ...o });
const hitsLabelled = (b: Battle, text: string) => b.log.filter((l) => l.type === 'damage' && l.label.includes(text));
const emit = (b: Battle, event: string, payload: unknown) => (b as unknown as { emit(e: string, p: unknown): void }).emit(event, payload);
const castUlt = (b: Battle, u: UnitState) => (b as unknown as { castQueuedUlt(u: UnitState): void }).castQueuedUlt(u);
const ctxOf = (b: Battle, u: UnitState) => (b as unknown as { meta(u: UnitState): { ctx: never } }).meta(u).ctx;
const withLc = (kit: CharacterKit, id: string, lcId: string, extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({
  kit, build: build(id, { lightCone: { id: lcId, superimposition: 1 }, ...extra }), lightCone: LIGHT_CONES[lcId],
});
const withSet = (kit: CharacterKit, set: RelicSetDef, extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({
  kit, build: build(kit.id, { relicSets: [{ id: set.id, pieces: set.kind === 'planar' ? 2 : 4 }], ...extra }), relicSets: [set],
});
/** A do-nothing ally with plain stats. */
const filler = (id: string, o: { hp?: number; maxEnergy?: number; element?: 'wind' | 'physical' | 'quantum'; spd?: number } = {}) => ({
  kit: { ...simpleKit({ id, spd: o.spd ?? 1, hp: o.hp ?? 10_000, maxEnergy: o.maxEnergy, element: o.element }), policy: { chooseAction: () => ({ slot: 'basic' as const }), wantsUlt: () => false } },
  build: build(id),
});

function setup(team: TeamMemberInput[], enemies: { def: EnemyDef; id?: string }[]): { b: Battle; units: UnitState[]; foes: UnitState[] } {
  const b = new Battle({ maxAv: 1000 });
  const units = team.map((m) => b.addCharacter(m));
  const foes = enemies.map((e) => b.addEnemy(e));
  b.start(team);
  return { b, units, foes };
}
const three = () => [{ def: sleepy(), id: 'l' }, { def: sleepy(), id: 'm' }, { def: sleepy(), id: 'r' }];

describe('HSR 1.5 catalogue', () => {
  it('registers Argenti, Huohuo and Hanya', () => {
    expect(V1_5_CHARACTERS.map((k) => k.id).sort()).toEqual(['argenti', 'hanya', 'huohuo']);
    for (const k of V1_5_CHARACTERS) {
      expect(CHARACTERS[k.id]).toBe(k);
      expect(k.meta.releasedIn).toBe('1.5');
      expect(k.exEidolon).toBeUndefined();
    }
  });

  it('has the three 1.5 light cones and four 1.5 sets; the 5-stars point to their cones', () => {
    expect(ALL_LIGHT_CONES.filter((l) => l.meta.releasedIn === '1.5').map((l) => l.id).sort()).toEqual(['an-instant-before-a-gaze', 'hey-over-here', 'night-of-fright']);
    expect(LIGHT_CONES[argenti.signatureLightCone!]?.name).toBe('An Instant Before A Gaze');
    expect(LIGHT_CONES[huohuo.signatureLightCone!]?.name).toBe('Night of Fright');
    const sets = [...Object.values(RELIC_SETS), ...Object.values(PLANAR_SETS)].filter((s) => s.meta.releasedIn === '1.5').map((s) => s.id).sort();
    expect(sets).toEqual(['firmament-frontline-glamoth', 'penacony-land-of-the-dreams', 'prisoner-in-deep-confinement', 'the-ashblazing-grand-duke']);
  });

  it.each(V1_5_CHARACTERS.map((k) => [k.name, k] as const))('%s fights 300 AV without errors (E0, E6, Technique)', (_n, kit: CharacterKit) => {
    const weak = ['physical', 'fire', 'ice', 'lightning', 'wind', 'quantum', 'imaginary'] as const;
    for (const [eidolon, technique] of [[0, false], [6, false], [0, true]] as const) {
      const b = new Battle({ maxAv: 300 });
      b.addCharacter({ kit, build: { ...simpleBuild(kit.id), eidolon, technique } });
      b.addCharacter({ kit: bronya, build: simpleBuild('bronya') });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 20_000, atk: 300, spd: 90 }, toughness: 20, weaknesses: ['physical'], attackPattern: { single: 1, aoe: 1 } }), id: 'mob1', respawn: true });
      b.addEnemy({ def: bigDummy({ toughness: 60, weaknesses: [...weak], attackPattern: { single: 1, blast: 1 } }) });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 20_000, atk: 300, spd: 90 }, toughness: 20, weaknesses: ['wind'] }), id: 'mob2', respawn: true });
      expect(() => b.run()).not.toThrow();
    }
  });

  it('level tables match nanoka.cc (all levels checked when written; spot checks here)', () => {
    expect(valueAt(argenti.abilities.talent!.params.cr!, 12)).toBeCloseTo(0.028);
    expect(valueAt(argenti.abilities.ult.params.bigDmg!, 12)).toBeCloseTo(3.024);
    expect(valueAt(argenti.abilities.ult.params.bounce!, 12)).toBeCloseTo(1.026);
    expect(valueAt(argenti.abilities.skill.params.dmg!, 12)).toBeCloseTo(1.32);
    expect(valueAt(hanya.abilities.ult.params.spd!, 12)).toBeCloseTo(0.21);
    expect(valueAt(hanya.abilities.ult.params.atk!, 12)).toBeCloseTo(0.648);
    expect(valueAt(hanya.abilities.talent!.params.dmg!, 12)).toBeCloseTo(0.33);
    expect(valueAt(huohuo.abilities.skill.params.heal!, 12)).toBeCloseTo(0.256);
    expect(valueAt(huohuo.abilities.skill.params.adjFlat!, 12)).toBeCloseTo(569.6);
    expect(valueAt(huohuo.abilities.talent!.params.flat!, 12)).toBeCloseTo(133.5);
    expect(valueAt(huohuo.abilities.ult.params.energy!, 12)).toBeCloseTo(0.21);
    expect(valueAt(huohuo.abilities.basic.params.dmg!, 7)).toBeCloseTo(0.55);
  });
});

describe('Argenti', () => {
  it('starts at 90 Energy + 2 per enemy (A4); E4 starts with 2 Apotheosis', () => {
    const { b, units } = setup([{ kit: argenti, build: build('argenti', { eidolon: 4 }) }], three());
    expect(units[0]!.energy).toBeCloseTo(96);
    expect(b.getBuff(units[0]!, 'argenti.apotheosis')?.stacks).toBe(2);
  });

  it('at 180 Energy uses the big Ultimate: all enemies + 6 bounces, pays 180, then 3 Energy and 1 Apotheosis per DIFFERENT enemy hit (bounces add nothing)', () => {
    const { b, units } = setup([{ kit: argenti, build: build('argenti', { traces: { a2: false, a4: false, a6: false } }) }], [{ def: sleepy() }]);
    const ar = units[0]!;
    ar.energy = 180;
    castUlt(b, ar);
    expect(hitsLabelled(b, 'Merit Bestowed')).toHaveLength(7);
    expect(ar.energy).toBeCloseTo(5 + 3 * 1);
    expect(b.getBuff(ar, 'argenti.apotheosis')?.stacks).toBe(1);
  });

  it('with 90-179 Energy the default policy waits; when told to, he uses the 90 version and keeps the rest', () => {
    const { b, units } = setup([{ kit: argenti, build: build('argenti', { traces: { a2: false, a4: false, a6: false } }) }], three());
    const ar = units[0]!;
    ar.energy = 120;
    expect(argenti.policy!.wantsUlt!(ctxOf(b, ar))).toBe(false);
    ar.data.argentiUseSmallUlt = true;
    castUlt(b, ar);
    expect(hitsLabelled(b, 'For In This Garden')).toHaveLength(3);
    expect(hitsLabelled(b, 'Merit Bestowed')).toHaveLength(0);
    expect(ar.energy).toBeCloseTo(30 + 5 + 9);
  });

  it('Apotheosis: CRIT Rate +2.5% per stack, max 10 (E1 adds CRIT DMG +4% per stack)', () => {
    const { b, units, foes } = setup([{ kit: argenti, build: build('argenti', { eidolon: 1 }) }], three());
    const ar = units[0]!;
    const cr = b.getStat(ar, 'critRate');
    const cd = b.getStat(ar, 'critDmg');
    for (let i = 0; i < 4; i++) b.performAbility(ar, 'skill', foes[1], 'turn'); // 3 enemies each
    expect(b.getBuff(ar, 'argenti.apotheosis')?.stacks).toBe(10);
    expect(b.getStat(ar, 'critRate') - cr).toBeCloseTo(0.25);
    expect(b.getStat(ar, 'critDmg') - cd).toBeCloseTo(0.4);
  });

  it('A6: 15% more DMG against enemies at 50% HP or lower', () => {
    const { b, units, foes } = setup([{ kit: argenti, build: build('argenti') }], [{ def: sleepy() }]);
    const ar = units[0]!;
    const e = foes[0]!;
    const hit = { attacker: ar, target: e, tags: ['basic' as const], element: 'physical' as const };
    const full = b.getStat(ar, 'dmgBoost', hit);
    e.hp = b.maxHp(e) * 0.5;
    expect(b.getStat(ar, 'dmgBoost', hit) - full).toBeCloseTo(0.15);
  });

  it('A4 gives 2 Energy when an enemy joins the fight', () => {
    const { b, units, foes } = setup([{ kit: argenti, build: build('argenti') }], [{ def: sleepy() }]);
    const before = units[0]!.energy;
    emit(b, 'unitSpawned', { unit: foes[0] });
    expect(units[0]!.energy - before).toBeCloseTo(2);
  });
});

describe('Hanya', () => {
  it('Skill puts Burden on (1 use counted); one more ally Basic ATK on it gives 1 SP, A2 ATK +10% and A6 2 Energy', () => {
    const { b, units, foes } = setup([{ kit: hanya, build: build('hanya') }, filler('x')], three());
    const [hy, x] = units;
    b.performAbility(hy!, 'skill', foes[1], 'turn');
    expect(b.getBuff(foes[1]!, 'hanya.burden')?.data.uses).toBe(1);
    const sp = b.sp;
    const en = hy!.energy;
    b.performAbility(x!, 'basic', foes[1], 'turn');
    expect(b.sp).toBe(sp + 1 + 1); // Basic ATK +1, Burden +1
    expect(hy!.energy - en).toBeCloseTo(2);
    expect(b.getBuff(x!, 'hanya.a2')).toBeDefined();
    expect(b.getBuff(x!, 'hanya.sanction')).toBeDefined();
  });

  it('Burden goes after 2 Skill Points and only the latest target keeps it', () => {
    const { b, units, foes } = setup([{ kit: hanya, build: build('hanya') }, filler('x')], three());
    const [hy, x] = units;
    b.performAbility(hy!, 'skill', foes[0], 'turn');
    b.performAbility(hy!, 'skill', foes[1], 'turn');
    expect(b.getBuff(foes[0]!, 'hanya.burden')).toBeUndefined();
    for (let i = 0; i < 3; i++) b.performAbility(x!, 'basic', foes[1], 'turn');
    expect(b.getBuff(foes[1]!, 'hanya.burden')).toBeUndefined();
  });

  it('a Skill recast on the Burden enemy adds 1 to its counter instead of resetting it (lee 2026-12-19)', () => {
    const { b, units, foes } = setup([{ kit: hanya, build: build('hanya') }, filler('x')], three());
    const hy = units[0]!;
    b.performAbility(hy, 'skill', foes[1], 'turn');
    expect(b.getBuff(foes[1]!, 'hanya.burden')?.data.uses).toBe(1);
    const sp = b.sp;
    b.performAbility(hy, 'skill', foes[1], 'turn'); // 2nd use -> Skill Point
    expect(b.sp).toBe(sp - 1 + 1);
    const burden = b.getBuff(foes[1]!, 'hanya.burden')!;
    expect(burden.data.uses).toBe(0);
    expect(burden.data.triggers).toBe(1);
    b.performAbility(hy, 'skill', foes[0], 'turn'); // a different enemy: fresh counter at 1
    expect(b.getBuff(foes[1]!, 'hanya.burden')).toBeUndefined();
    expect(b.getBuff(foes[0]!, 'hanya.burden')?.data).toMatchObject({ uses: 1, triggers: 0 });
  });

  it('Talent: DMG +30% for the ally acting on the Burden enemy, given before that attack', () => {
    const { b, units, foes } = setup([{ kit: hanya, build: build('hanya') }, filler('x')], three());
    const [hy, x] = units;
    b.performAbility(hy!, 'skill', foes[1], 'turn');
    let seen = 0;
    b.on('beforeHit', ({ req }) => {
      if (req.source.id === x!.id) seen = b.getStat(x!, 'dmgBoost');
    });
    b.performAbility(x!, 'basic', foes[1], 'turn');
    expect(seen).toBeCloseTo(0.3);
  });

  it('Ultimate: SPD + 20% of Hanya\'s SPD and ATK +60% on one ally', () => {
    const { b, units } = setup([{ kit: hanya, build: build('hanya') }, filler('x', { spd: 100 })], [{ def: sleepy() }]);
    const [hy, x] = units;
    const spd = b.total(x!, 'spd');
    b.performAbility(hy!, 'ult', x, 'ult');
    expect(b.total(x!, 'spd') - spd).toBeCloseTo(0.2 * b.total(hy!, 'spd'));
    expect(b.getBuff(x!, 'hanya.decree')).toBeDefined();
  });

  it('A4: the Burden enemy dies with 1 or fewer refunds -> 1 more Skill Point', () => {
    const { b, units, foes } = setup([{ kit: hanya, build: build('hanya') }], [{ def: sleepy() }, { def: sleepy(), id: 'b' }]);
    b.performAbility(units[0]!, 'skill', foes[0], 'turn');
    const sp = b.sp;
    foes[0]!.hp = 1;
    b.performAbility(units[0]!, 'basic', foes[0], 'turn');
    expect(foes[0]!.alive).toBe(false);
    expect(b.sp).toBe(sp + 1 + 1);
  });
});

describe('Huohuo (reworked kit)', () => {
  it('starts with Divine Provision for 2 turns and 30 more Energy (A2)', () => {
    const { b, units } = setup([{ kit: huohuo, build: build('huohuo') }], [{ def: sleepy() }]);
    expect(b.getBuff(units[0]!, 'huohuo.divineProvision')?.stacks).toBe(2);
    expect(units[0]!.energy).toBeCloseTo(100);
  });

  it('Skill heals the target for 24% of her Max HP + 640, allies next to it for 19.2% + 512, and gives Divine Provision for 3 turns', () => {
    const { b, units } = setup([{ kit: huohuo, build: build('huohuo', { traces: { a2: false, a4: false, a6: false } }) }, filler('x', { hp: 1e6 }), filler('y', { hp: 1e6 })], [{ def: sleepy() }]);
    const [hh, x, y] = units;
    x!.hp = 1;
    y!.hp = 1;
    hh!.hp = 1;
    b.performAbility(hh!, 'skill', x, 'turn');
    const max = b.maxHp(hh!);
    expect(x!.hp - 1).toBeCloseTo(0.24 * max + 640);
    expect(y!.hp - 1).toBeCloseTo(0.192 * max + 512);
    expect(hh!.hp - 1).toBeCloseTo(0.192 * max + 512);
    expect(b.getBuff(hh!, 'huohuo.divineProvision')?.stacks).toBe(3);
  });

  it('Talent: an ally turn start heals that ally and the lowest-HP ally (then everyone at 50% or lower), with no limit; her turn start heals then counts down', () => {
    const { b, units } = setup([{ kit: huohuo, build: build('huohuo', { traces: { a2: false, a4: false, a6: true } }) }, filler('x', { hp: 1e6 }), filler('y', { hp: 1e6 })], [{ def: sleepy() }]);
    const [hh, x, y] = units;
    b.performAbility(hh!, 'skill', hh, 'turn');
    x!.hp = 900_000;
    y!.hp = 100_000;
    const heal = 0.045 * b.maxHp(hh!) + 120;
    const en = hh!.energy;
    emit(b, 'turnStart', { unit: x });
    expect(x!.hp - 900_000).toBeCloseTo(heal);
    expect(y!.hp - 100_000).toBeCloseTo(2 * heal); // lowest HP, then again for being at 50% or lower
    expect(hh!.energy - en).toBeCloseTo(3 * (1 + b.getStat(hh!, 'energyRegen'))); // A6: 1 per heal instance (lee 2026-12-19)
    for (let i = 0; i < 9; i++) emit(b, 'turnStart', { unit: x });
    expect(x!.hp - 900_000).toBeCloseTo(10 * heal);
    emit(b, 'turnStart', { unit: hh });
    expect(b.getBuff(hh!, 'huohuo.divineProvision')?.stacks).toBe(2);
  });

  it('Talent dispels: 6 per Divine Provision, used up only when a debuff is really removed', () => {
    const { b, units, foes } = setup([{ kit: huohuo, build: build('huohuo', { traces: { a2: false, a4: false, a6: false } }) }, filler('x')], [{ def: sleepy() }]);
    const [hh, x] = units;
    b.performAbility(hh!, 'skill', hh, 'turn');
    for (let i = 0; i < 3; i++) emit(b, 'turnStart', { unit: x }); // nothing to dispel
    expect(hh!.data.huohuoUses).toBe(6);
    for (let i = 0; i < 8; i++) {
      b.addBuff(x!, { id: `d${i}`, name: 'debuff', kind: 'debuff', duration: 5 }, { source: foes[0]! });
      emit(b, 'turnStart', { unit: x });
    }
    expect(hh!.data.huohuoUses).toBe(0);
    expect(x!.buffs.filter((d) => d.def.kind === 'debuff')).toHaveLength(2);
  });

  it('Ultimate: teammates get 20% of their Max Energy and ATK +40% (+24% with 160+ Max Energy, A4); she gains Divine Provision', () => {
    const { b, units } = setup([{ kit: huohuo, build: build('huohuo', { traces: { a2: false, a4: true, a6: false } }) }, filler('x', { maxEnergy: 120 }), filler('y', { maxEnergy: 160 })], [{ def: sleepy() }]);
    const [hh, x, y] = units;
    const [ex, ey] = [x!.energy, y!.energy];
    const [ax, ay] = [b.getStat(x!, 'atkPct'), b.getStat(y!, 'atkPct')];
    b.performAbility(hh!, 'ult', undefined, 'ult');
    expect(x!.energy - ex).toBeCloseTo(24);
    expect(y!.energy - ey).toBeCloseTo(32);
    expect(b.getStat(x!, 'atkPct') - ax).toBeCloseTo(0.4);
    expect(b.getStat(y!, 'atkPct') - ay).toBeCloseTo(0.64);
    expect(b.getBuff(hh!, 'huohuo.divineProvision')?.stacks).toBe(3);
  });

  it('E2: a killing blow while she has Divine Provision heals the ally for 50% of their Max HP and costs 1 turn of it', () => {
    const { b, units, foes } = setup([{ kit: huohuo, build: build('huohuo', { eidolon: 2 }) }, filler('x', { hp: 1000 })], [{ def: sleepy() }]);
    const [hh, x] = units;
    const turns = b.getBuff(hh!, 'huohuo.divineProvision')!.stacks;
    emit(b, 'hpReduced', { unit: x, amount: 999, cause: 'hit', by: foes[0], wouldKill: true });
    expect(x!.hp).toBeGreaterThan(0.5 * b.maxHp(x!) - 1);
    expect(b.getBuff(hh!, 'huohuo.divineProvision')?.stacks ?? 0).toBe(turns - 1);
  });

  it('E6: real heals give DMG +50% (a Talent heal at an ally\'s turn start survives that turn\'s end); the E2 save does not (lee 2026-12-19)', () => {
    const { b, units, foes } = setup([{ kit: huohuo, build: build('huohuo', { eidolon: 6, traces: { a2: false, a4: false, a6: false } }) }, filler('x', { spd: 200 })], [{ def: sleepy() }]);
    const [hh, x] = units;
    b.performAbility(hh!, 'skill', hh, 'turn'); // Divine Provision
    b.removeBuff(x!, 'huohuo.e6');
    x!.hp = 1;
    emit(b, 'hpReduced', { unit: x, amount: 999, cause: 'hit', by: foes[0], wouldKill: true });
    expect(b.getBuff(x!, 'huohuo.e6')).toBeUndefined();
    (b as unknown as { takeTurn(u: UnitState, extra: boolean): void }).takeTurn(x!, false);
    expect(b.getBuff(x!, 'huohuo.e6')?.remaining).toBe(2);
  });

  it('E2: the 50% restore is flat, Outgoing/Incoming Healing do not change it (lee 2026-12-19)', () => {
    const { b, units, foes } = setup([{ kit: huohuo, build: build('huohuo', { eidolon: 2 }) }, filler('x', { hp: 1000 })], [{ def: sleepy() }]);
    const [hh, x] = units;
    b.addBuff(hh!, { id: 'test.ob', name: 'OHB', kind: 'buff', modifiers: [{ stat: 'healBoost', value: 0.5 }] }, { source: hh! });
    b.addBuff(x!, { id: 'test.ib', name: 'IHB', kind: 'buff', modifiers: [{ stat: 'incomingHealBoost', value: 0.5 }] }, { source: x! });
    x!.hp = 1;
    emit(b, 'hpReduced', { unit: x, amount: 999, cause: 'hit', by: foes[0], wouldKill: true });
    expect(x!.hp).toBeCloseTo(1 + 0.5 * b.maxHp(x!));
  });

  it('Technique: enemies lose 25% ATK for 2 turns', () => {
    const { b, foes } = setup([{ kit: huohuo, build: build('huohuo', { technique: true }) }], [{ def: sleepy({ effectRes: 0 }) }]);
    expect(b.getStat(foes[0]!, 'atkPct')).toBeCloseTo(-0.25);
  });
});

describe('1.5 light cones', () => {
  it('An Instant Before A Gaze: CRIT DMG +36%, Ultimate DMG +0.36% per Max Energy (180 for Argenti)', () => {
    const { b, units, foes } = setup([withLc(argenti, 'argenti', 'an-instant-before-a-gaze')], [{ def: sleepy() }]);
    const ar = units[0]!;
    const ult = b.getStat(ar, 'dmgBoost', { attacker: ar, target: foes[0]!, tags: ['ult'], element: 'physical' });
    const basicHit = b.getStat(ar, 'dmgBoost', { attacker: ar, target: foes[0]!, tags: ['basic'], element: 'physical' });
    expect(ult - basicHit).toBeCloseTo(0.648);
  });

  it('Night of Fright: an ally Ultimate heals the lowest-HP ally for 10% of their Max HP and gives ATK stacks', () => {
    const { b, units } = setup([withLc(huohuo, 'huohuo', 'night-of-fright', { traces: { a2: false, a4: false, a6: false } }), filler('x', { hp: 10_000 })], [{ def: sleepy() }]);
    const [, x] = units;
    x!.hp = 1000;
    emit(b, 'afterAction', { unit: x, kind: 'ult', slot: 'ult', targets: [] });
    expect(x!.hp).toBeCloseTo(2000);
    expect(b.getBuff(x!, 'lc.nightOfFright')?.stacks).toBe(1);
  });

  it('Night of Fright: heals after the Ultimate resolves, picking the lowest-HP ally at that point; stacks are per ally (lee 2026-12-19)', () => {
    const { b, units } = setup([withLc(huohuo, 'huohuo', 'night-of-fright', { traces: { a2: false, a4: false, a6: false } }), filler('x'), filler('y')], [{ def: sleepy() }]);
    const [, x, y] = units;
    x!.hp = 1000;
    y!.hp = 3000;
    emit(b, 'ultUsed', { unit: x }); // pressed: nothing yet
    expect(x!.hp).toBe(1000);
    x!.hp = 10_000; // the Ultimate healed x
    emit(b, 'afterAction', { unit: x, kind: 'ult', slot: 'ult', targets: [] });
    expect(y!.hp).toBeCloseTo(4000);
    expect(b.getBuff(y!, 'lc.nightOfFright')?.stacks).toBe(1);
    expect(b.getBuff(x!, 'lc.nightOfFright')).toBeUndefined();
  });

  it('Hey, Over Here: Outgoing Healing +16% from the Skill on', () => {
    const { b, units } = setup([withLc(huohuo, 'huohuo', 'hey-over-here')], [{ def: sleepy() }]);
    const hh = units[0]!;
    const hb = b.getStat(hh, 'healBoost');
    b.performAbility(hh, 'skill', hh, 'turn');
    expect(b.getStat(hh, 'healBoost') - hb).toBeCloseTo(0.16);
  });
});

describe('1.5 relic sets', () => {
  it('The Ashblazing Grand Duke: +6% ATK per Follow-Up ATK hit (Topaz Skill = 7 hits), reset by the next one', () => {
    const set = RELIC_SETS['the-ashblazing-grand-duke']!;
    const { b, units, foes } = setup([withSet(topaz, set)], [{ def: sleepy() }]);
    const tz = units[0]!;
    b.performAbility(tz, 'skill', foes[0], 'turn');
    expect(b.getBuff(tz, 'relic.ashblazing')?.stacks).toBe(7);
    b.performAbility(tz, 'skill', foes[0], 'turn');
    expect(b.getBuff(tz, 'relic.ashblazing')?.stacks).toBe(7);
    expect(b.getStat(tz, 'dmgBoost', { attacker: tz, target: foes[0]!, tags: ['followUp'], element: 'fire' }) - b.getStat(tz, 'dmgBoost', { attacker: tz, target: foes[0]!, tags: ['basic'], element: 'fire' })).toBeCloseTo(0.2);
  });

  it('The Ashblazing Grand Duke: a hit on 3 enemies gives 3 stacks', () => {
    const set = RELIC_SETS['the-ashblazing-grand-duke']!;
    const { b, units, foes } = setup([withSet(argenti, set)], three());
    const ar = units[0]!;
    // A made-up AoE Follow-Up ATK: one hit on every enemy, twice.
    b.performAbility(ar, 'basic', foes[1], 'turn');
    const fua = () => {
      for (let i = 0; i < 2; i++) for (const e of foes) b.dealDamage({ source: ar, target: e, label: 'FUA', tags: ['followUp'], element: 'physical', scaling: 'atk', multiplier: 0.1 });
    };
    emit(b, 'beforeAction', { unit: ar, kind: 'followUp', label: 'FUA', targets: foes });
    fua();
    expect(b.getBuff(ar, 'relic.ashblazing')?.stacks).toBe(6);
  });

  it('Prisoner in Deep Confinement: ignores 6% DEF per DoT on the target, up to 3', () => {
    const set = RELIC_SETS['prisoner-in-deep-confinement']!;
    const { b, units, foes } = setup([withSet(argenti, set)], [{ def: sleepy() }]);
    const ar = units[0]!;
    const e = foes[0]!;
    const hit = { attacker: ar, target: e, tags: ['basic' as const], element: 'physical' as const };
    const dot = (id: string): BuffDef => ({ id, name: id, kind: 'debuff', duration: 2, flags: ['dot'], dot: { element: 'fire', multiplier: 0.1, scaling: 'atk' } });
    expect(b.getStat(ar, 'defIgnore', hit)).toBeCloseTo(0);
    for (const id of ['a', 'b', 'c', 'd']) b.addBuff(e, dot(id), { source: ar });
    expect(countDots(e)).toBe(4);
    expect(b.getStat(ar, 'defIgnore', hit)).toBeCloseTo(0.18);
  });

  it('Firmament Frontline: Glamoth: DMG +12% at 135 SPD, +18% at 160', () => {
    const set = PLANAR_SETS['firmament-frontline-glamoth']!;
    const { b, units } = setup([withSet(hanya, set, { relicStats: { spdFlat: 10 } })], [{ def: sleepy() }]);
    const hy = units[0]!;
    const base = b.getStat(hy, 'dmgBoost');
    b.addBuff(hy, { id: 's', name: 's', kind: 'buff', modifiers: [{ stat: 'spdFlat', value: 6 }] }, { source: hy }); // 110 + 9 + 10 + 6 = 135
    expect(b.getStat(hy, 'dmgBoost') - base).toBeCloseTo(0.12);
    b.addBuff(hy, { id: 's2', name: 's2', kind: 'buff', modifiers: [{ stat: 'spdFlat', value: 25 }] }, { source: hy });
    expect(b.getStat(hy, 'dmgBoost') - base).toBeCloseTo(0.18);
  });

  it('Penacony: +10% DMG for other allies of the wearer\'s Type only', () => {
    const set = PLANAR_SETS['penacony-land-of-the-dreams']!;
    const { b, units } = setup([withSet(huohuo, set), filler('w', { element: 'wind' }), filler('p', { element: 'physical' })], [{ def: sleepy() }]);
    const [hh, w, p] = units;
    expect(b.getStat(w!, 'dmgBoost')).toBeCloseTo(0.1);
    expect(b.getStat(p!, 'dmgBoost')).toBeCloseTo(0);
    expect(b.getStat(hh!, 'dmgBoost')).toBeCloseTo(0);
    expect(b.getStat(hh!, 'energyRegen')).toBeCloseTo(0.05);
  });
});
