/**
 * HSR 2.3 content: Firefly (live kit = 4.2 Novaflare upgrade), Jade, the four 2.3 light cones
 * (Whereabouts Should Dreams Rest, Yet Hope Is Priceless, After the Charmony Fall, Eternal Calculus)
 * and the 2.3 relic sets (Iron Cavalry Against the Scourge, Forge of the Kalpagni Lantern; The
 * Wind-Soaring Valorous and Duran, Dynasty of Running Wolves were already in and are now marked 2.3).
 */
import { describe, expect, it } from 'vitest';
import { valueAt } from '../../core/scaling';
import type { CharacterBuild, CharacterKit, DamageRequest, EnemyDef, Path, UnitState } from '../../core/types';
import { Battle } from '../../engine/battle';
import type { TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { bronya } from '../characters/bronya';
import { firefly, inCombustion } from '../characters/firefly';
import { debtCollector, jade, jadeCharge, pawnedAsset } from '../characters/jade';
import { pela } from '../characters/pela';
import { V2_3_CHARACTERS } from '../characters/v2-3';
import { CHARACTERS, PLANAR_SETS, RELIC_SETS } from '../index';
import { ALL_LIGHT_CONES, LIGHT_CONES } from '../lightcones';

const NO_TRACES = { a2: false, a4: false, a6: false };
const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), technique: false, ...extra });
const bigDummy = (o: Partial<EnemyDef> = {}) => dummyEnemy({ id: 'dummy', rank: 'elite', baseStats: { hp: 1e9, atk: 500, spd: 100 }, ...o });
const sleepy = (o: Partial<EnemyDef> = {}) => bigDummy({ baseStats: { hp: 1e9, atk: 500, spd: 1 }, ...o });
type Internals = { castQueuedUlt(u: UnitState): void; resolveQueue(): void };
const internals = (b: Battle) => b as unknown as Internals;
const castUlt = (b: Battle, u: UnitState) => {
  u.energy = b.maxEnergy(u);
  internals(b).castQueuedUlt(u);
};
const damageLabelled = (b: Battle, label: string) =>
  b.log.filter((l) => l.type === 'damage' && l.label === label) as { damage: number; targetId: string }[];
const fillerKit = (id: string, o: { spd?: number; path?: Path } = {}): CharacterKit => ({
  ...simpleKit({ id, spd: o.spd ?? 1, path: o.path }),
  policy: { chooseAction: () => ({ slot: 'basic' as const }), wantsUlt: () => false },
});
const filler = (id: string, o: { spd?: number; path?: Path } = {}, extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: fillerKit(id, o), build: build(id, extra) });

function setup(team: TeamMemberInput[], enemies: { def: EnemyDef; id?: string }[]): { b: Battle; units: UnitState[]; foes: UnitState[] } {
  const b = new Battle({ maxAv: 1000 });
  const units = team.map((m) => b.addCharacter(m));
  const foes = enemies.map((e) => b.addEnemy(e));
  b.start(team);
  return { b, units, foes };
}
const three = (o: Partial<EnemyDef> = {}) => [{ def: sleepy(o), id: 'l' }, { def: sleepy(o), id: 'm' }, { def: sleepy(o), id: 'r' }];
const ff = (extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: firefly, build: build('firefly', extra) });
const jd = (extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: jade, build: build('jade', extra) });
const countdownOf = (b: Battle, f: UnitState) => b.unit(f.data.fireflyCountdownId as string);
/** Requests of every hit dealt, in order (to read Toughness and tags). */
const recordRequests = (b: Battle) => {
  const reqs: DamageRequest[] = [];
  b.on('afterHit', ({ result }) => reqs.push(result.request));
  return reqs;
};

describe('HSR 2.3 catalogue', () => {
  it('registers Firefly and Jade, neither has an EX Eidolon', () => {
    expect(V2_3_CHARACTERS.map((k) => k.id).sort()).toEqual(['firefly', 'jade']);
    for (const k of V2_3_CHARACTERS) {
      expect(CHARACTERS[k.id]).toBe(k);
      expect(k.meta.releasedIn).toBe('2.3');
      expect(k.exEidolon).toBeUndefined();
    }
  });

  it('has the four 2.3 light cones and the four 2.3 relic sets; the 5-stars point to their cones', () => {
    expect(ALL_LIGHT_CONES.filter((l) => l.meta.releasedIn === '2.3').map((l) => l.id).sort()).toEqual([
      'after-the-charmony-fall', 'eternal-calculus', 'whereabouts-should-dreams-rest', 'yet-hope-is-priceless',
    ]);
    expect(LIGHT_CONES[firefly.signatureLightCone!]?.name).toBe('Whereabouts Should Dreams Rest');
    expect(LIGHT_CONES[jade.signatureLightCone!]?.name).toBe('Yet Hope Is Priceless');
    const sets = [...Object.values(RELIC_SETS), ...Object.values(PLANAR_SETS)].filter((s) => s.meta.releasedIn === '2.3').map((s) => s.id).sort();
    expect(sets).toEqual(['duran-dynasty-of-running-wolves', 'forge-of-the-kalpagni-lantern', 'iron-cavalry-against-the-scourge', 'the-wind-soaring-valorous']);
  });

  it('level tables match nanoka.cc (all 604 values checked when written; spot checks here)', () => {
    expect(valueAt(firefly.abilities.enhancedSkill!.params.dmg!, 12)).toBeCloseTo(2.2);
    expect(valueAt(firefly.abilities.enhancedBasic!.params.dmg!, 7)).toBeCloseTo(2.2);
    expect(valueAt(firefly.abilities.skill.params.energy!, 12)).toBeCloseTo(0.62);
    expect(valueAt(firefly.abilities.ult.params.spd!, 12)).toBeCloseTo(66);
    expect(valueAt(firefly.abilities.ult.params.breakDmg!, 12)).toBeCloseTo(0.22);
    expect(valueAt(firefly.abilities.talent!.params.effectRes!, 12)).toBeCloseTo(0.34);
    expect(valueAt(jade.abilities.skill.params.dmg!, 12)).toBeCloseTo(0.27);
    expect(valueAt(jade.abilities.talent!.params.cd!, 12)).toBeCloseTo(0.0264);
    expect(valueAt(jade.abilities.talent!.params.dmg!, 12)).toBeCloseTo(1.32);
    expect(valueAt(jade.abilities.ult.params.dmg!, 12)).toBeCloseTo(2.64);
    expect(valueAt(jade.abilities.ult.params.fuaBonus!, 12)).toBeCloseTo(0.88);
  });

  it.each(V2_3_CHARACTERS.map((k) => [k.name, k] as const))('%s fights 300 AV without errors (E0, E6, Technique)', (_n, kit: CharacterKit) => {
    for (const [eidolon, technique] of [[0, false], [6, false], [0, true], [6, true]] as const) {
      const b = new Battle({ maxAv: 300 });
      b.addCharacter({ kit, build: { ...simpleBuild(kit.id, { breakEffect: 2.5 }), eidolon, technique } });
      b.addCharacter({ kit: kit.id === 'jade' ? firefly : jade, build: { ...simpleBuild('x', { breakEffect: 2.5 }), eidolon, technique } });
      b.addCharacter({ kit: pela, build: simpleBuild('pela') });
      b.addCharacter({ kit: bronya, build: simpleBuild('bronya') });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 20_000, atk: 300, spd: 90 }, toughness: 20, weaknesses: ['fire'], attackPattern: { single: 1, aoe: 1 } }), id: 'mob1', respawn: true });
      b.addEnemy({ def: bigDummy({ toughness: 160, weaknesses: ['quantum'], attackPattern: { single: 1, blast: 1 } }) });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 20_000, atk: 300, spd: 90 }, toughness: 20, weaknesses: ['imaginary'] }), id: 'mob2', respawn: true });
      expect(() => b.run()).not.toThrow();
    }
  });
});

describe('Firefly', () => {
  it('Ultimate: Complete Combustion, acts right away, SPD +60, and a fixed SPD 70 countdown appears; no Ultimate while in it', () => {
    const { b, units } = setup([ff({ traces: NO_TRACES }), filler('a', { spd: 100 })], [{ def: sleepy() }]);
    const f = units[0]!;
    const spd0 = b.total(f, 'spd');
    castUlt(b, f);
    expect(inCombustion(f)).toBe(true);
    expect(b.timeline.avUntilTurn(f.id)).toBe(0);
    expect(b.total(f, 'spd')).toBeCloseTo(spd0 + 60);
    const cd = countdownOf(b, f)!;
    expect(cd.kind).toBe('summon');
    expect(b.timeline.avUntilTurn(cd.id)).toBeCloseTo(10000 / 70);
    expect(firefly.abilities.ult.canUse!({ self: f } as never)).toBe(false);
  });

  it('Complete Combustion ends on the countdown\'s turn, 142.9 AV later', () => {
    const b = new Battle({ maxAv: 150 });
    const team = [ff({ traces: NO_TRACES }), filler('a', { spd: 50 })];
    const units = team.map((m) => b.addCharacter(m));
    b.addEnemy({ def: sleepy({ weaknesses: ['fire'] }) });
    b.start(team);
    units[0]!.energy = 240;
    internals(b).resolveQueue();
    expect(inCombustion(units[0]!)).toBe(true);
    let endedAt = -1;
    b.on('buffRemoved', ({ buff }) => {
      if (buff.def.id === 'firefly.completeCombustion') endedAt = b.av;
    });
    b.run();
    expect(endedAt).toBeCloseTo(10000 / 70);
    expect(inCombustion(units[0]!)).toBe(false);
    expect(countdownOf(b, units[0]!)).toBeUndefined();
  });

  it('Skill: pays 40% Max HP, fixed 60% of Max Energy (Energy Regen Rate ignored), 200% ATK in 2 hits, 25% Action Advance', () => {
    const { b, units, foes } = setup([ff({ traces: NO_TRACES, relicStats: { energyRegen: 0.194 } })], [{ def: sleepy() }]);
    const f = units[0]!;
    f.energy = 0;
    const hp0 = f.hp;
    let advanced = 0;
    b.on('actionAdvanced', ({ unit, pct }) => {
      if (unit.id === f.id) advanced = pct;
    });
    b.performAbility(f, 'skill', foes[0], 'turn');
    expect(hp0 - f.hp).toBeCloseTo(0.4 * b.maxHp(f));
    expect(f.energy).toBeCloseTo(0.6 * 240);
    expect(damageLabelled(b, 'Firefly Order: Aerial Bombardment')).toHaveLength(2);
    expect(advanced).toBeCloseTo(0.25);
  });

  it('Enhanced Skill: Fire Weakness on the target and both neighbours for 2 turns, 1 Skill Point (free at E1), heals 25%', () => {
    for (const eid of [0, 1] as const) {
      const { b, units, foes } = setup([ff({ eidolon: eid, traces: NO_TRACES })], three({ weaknesses: ['ice'] }));
      const f = units[0]!;
      castUlt(b, f);
      f.hp = 1;
      const sp0 = b.sp;
      b.performAbility(f, 'enhancedSkill', foes[1], 'turn');
      for (const e of foes) expect(e.weaknesses).toContain('fire');
      expect(b.sp).toBe(eid >= 1 ? sp0 : sp0 - 1);
      expect(f.hp).toBeCloseTo(1 + 0.25 * b.maxHp(f));
      // 5 hits on each of the 3 enemies; the main target takes 30 Toughness x 1.5 Break Efficiency.
      expect(foes[1]!.maxToughness - foes[1]!.toughness).toBeCloseTo(45);
      expect(foes[0]!.maxToughness - foes[0]!.toughness).toBeCloseTo(22.5);
    }
  });

  it('Enhanced Skill DMG = (0.2 x Break Effect + 200%) ATK, Break Effect capped at 360%', () => {
    const mults: number[] = [];
    for (const be of [1, 5]) {
      const { b, units, foes } = setup([ff({ traces: NO_TRACES, relicStats: { breakEffect: be } })], [{ def: sleepy() }]);
      castUlt(b, units[0]!);
      const reqs = recordRequests(b);
      b.performAbility(units[0]!, 'enhancedSkill', foes[0], 'turn');
      mults.push(reqs.filter((r) => r.label === 'Firefly Fyrefly Type-IV: Deathstar Overload').reduce((s, r) => s + r.multiplier, 0));
    }
    expect(mults[0]).toBeCloseTo(0.2 * 1.373 + 2);
    expect(mults[1]).toBeCloseTo(0.2 * 3.6 + 2);
  });

  it('A4: on a Broken enemy the attack\'s Toughness becomes one Super Break hit, 100% at 150% Break Effect and 150% at 300%', () => {
    for (const [be, mult] of [[0.5, 0], [1.0, 1], [2.5, 1.5]] as const) {
      const { b, units, foes } = setup([ff({ relicStats: { breakEffect: be } })], [{ def: sleepy({ weaknesses: ['fire'] }) }]);
      castUlt(b, units[0]!);
      foes[0]!.broken = true;
      foes[0]!.toughness = 0;
      const reqs = recordRequests(b);
      b.performAbility(units[0]!, 'enhancedBasic', foes[0], 'turn');
      const sb = reqs.filter((r) => r.tags.includes('superBreak'));
      if (mult === 0) {
        expect(sb).toHaveLength(0);
        continue;
      }
      expect(sb).toHaveLength(1);
      expect(sb[0]!.multiplier).toBe(mult);
      expect(sb[0]!.toughness).toBeCloseTo(15 * 1.5);
    }
  });

  it('A2: Break Effect +25% in Complete Combustion; a Break by an enhanced attack delays the countdown by 10% (3 times)', () => {
    const { b, units, foes } = setup([ff({ traces: { a2: true, a4: false, a6: false } })], three({ weaknesses: ['fire'], toughness: 1 }));
    const f = units[0]!;
    const be0 = b.getStat(f, 'breakEffect');
    castUlt(b, f);
    expect(b.getStat(f, 'breakEffect')).toBeCloseTo(be0 + 0.25);
    const cd = countdownOf(b, f)!;
    const before = b.timeline.avUntilTurn(cd.id);
    let delays = 0;
    b.on('actionDelayed', ({ unit }) => {
      if (unit.id === cd.id) delays++;
    });
    b.performAbility(f, 'enhancedSkill', foes[1], 'turn'); // Breaks all 3
    expect(delays).toBe(3);
    expect(b.timeline.avUntilTurn(cd.id)).toBeCloseTo(before + 3 * 0.1 * (10000 / 70));
  });

  it('A6: +0.8% Break Effect for every full 10 ATK above 1800', () => {
    const { b, units } = setup([ff({ traces: { a2: false, a4: false, a6: true }, relicStats: { atkFlat: 5000 } })], [{ def: sleepy() }]);
    const f = units[0]!;
    const atk = b.total(f, 'atk');
    expect(b.getStat(f, 'breakEffect')).toBeCloseTo(0.373 + Math.floor((atk - 1800) / 10) * 0.008);
  });

  it('Talent: DMG Reduction grows as HP drops (max 40% at 20% HP), always max in Complete Combustion', () => {
    const { b, units, foes } = setup([ff({ traces: NO_TRACES })], [{ def: sleepy() }]);
    const f = units[0]!;
    const red = () => b.getStat(f, 'dmgReduction', { attacker: foes[0]!, target: f, tags: [], element: 'fire' });
    f.hp = b.maxHp(f);
    expect(red()).toBeCloseTo(0);
    f.hp = 0.6 * b.maxHp(f);
    expect(red()).toBeCloseTo(0.2);
    f.hp = 0.1 * b.maxHp(f);
    expect(red()).toBeCloseTo(0.4);
    f.hp = b.maxHp(f);
    castUlt(b, f);
    expect(red()).toBeCloseTo(0.4);
  });

  it('E2: an enhanced attack that Breaks gives an extra turn, once per turn', () => {
    const { b, units, foes } = setup([ff({ eidolon: 2, traces: NO_TRACES })], three({ weaknesses: ['fire'], toughness: 1 }));
    const f = units[0]!;
    castUlt(b, f);
    let extra = 0;
    b.on('extraTurnStart', ({ unit }) => {
      if (unit.id === f.id) extra++;
    });
    b.performAbility(f, 'enhancedSkill', foes[1], 'turn');
    internals(b).resolveQueue();
    expect(extra).toBe(1);
  });

  it('Technique: Fire Weakness on all enemies, then 200% ATK Fire DMG to each', () => {
    const b = new Battle({ maxAv: 1 });
    const team = [ff({ technique: true })];
    team.forEach((m) => b.addCharacter(m));
    const foes = three({ weaknesses: ['ice'] }).map((e) => b.addEnemy(e));
    b.start(team);
    for (const e of foes) expect(e.weaknesses).toContain('fire');
    expect(damageLabelled(b, 'Firefly Meteoric Incineration')).toHaveLength(3);
    expect(foes[0]!.maxToughness - foes[0]!.toughness).toBeCloseTo(20);
  });
});

describe('Jade', () => {
  it('policy: Skill on a teammate with AoE attacks, else Blast, else the highest ATK (lee 2026-12-19)', () => {
    const withTarget = (id: string, target: 'allEnemies' | 'blast' | 'singleEnemy'): CharacterKit => {
      const k = fillerKit(id);
      return { ...k, abilities: { ...k.abilities, ult: { ...k.abilities.ult, target } } };
    };
    const pick = (team: TeamMemberInput[]) => {
      const { b, units } = setup([jd(), ...team], [{ def: sleepy() }]);
      const ctx = (b as unknown as { meta(u: UnitState): { ctx: never } }).meta(units[0]!).ctx;
      const choice = jade.policy!.chooseAction(ctx);
      return choice.target?.id;
    };
    const strong = { kit: withTarget('strong', 'singleEnemy'), build: build('strong', { relicStats: { atkFlat: 3000 } }) };
    const blaster = { kit: withTarget('blaster', 'blast'), build: build('blaster') };
    const aoe = { kit: withTarget('aoe', 'allEnemies'), build: build('aoe') };
    expect(pick([strong, blaster, aoe])).toBe('aoe');
    expect(pick([strong, blaster])).toBe('blaster');
    expect(pick([strong])).toBe('strong');
  });

  it('Skill: the ally becomes the Debt Collector (SPD +30, 3 of Jade\'s turns); its attacks deal Jade\'s Additional DMG to each enemy hit and cost it 2% Max HP', () => {
    const { b, units, foes } = setup([jd({ traces: NO_TRACES }), filler('a', { spd: 100 })], three());
    const [j, a] = units as [UnitState, UnitState];
    b.performAbility(j, 'skill', a, 'turn');
    expect(debtCollector(b, j)).toBe(a);
    expect(b.total(a, 'spd')).toBeCloseTo(130);
    const hp0 = a.hp;
    b.performAbility(a, 'basic', foes[1], 'turn');
    expect(damageLabelled(b, 'Jade Acquisition Surety')).toHaveLength(1);
    expect(hp0 - a.hp).toBeCloseTo(0.02 * b.maxHp(a));
    expect(jadeCharge(j)).toBe(1);
    // No second Skill while the Debt Collector is up.
    expect(jade.abilities.skill.canUse!({ api: b, self: j } as never)).toBe(false);
  });

  it('On herself: no SPD and no HP cost, still the Additional DMG', () => {
    const { b, units, foes } = setup([jd({ traces: NO_TRACES })], three());
    const j = units[0]!;
    const spd0 = b.total(j, 'spd');
    b.performAbility(j, 'skill', j, 'turn');
    expect(b.total(j, 'spd')).toBeCloseTo(spd0);
    const hp0 = j.hp;
    b.performAbility(j, 'basic', foes[1], 'turn');
    expect(j.hp).toBe(hp0);
    expect(damageLabelled(b, 'Jade Acquisition Surety')).toHaveLength(3);
  });

  it('Talent: 8 Charge launches the AoE Follow-up (5 hits), +5 Pawned Asset, gives no Charge itself; leftover Charge is kept', () => {
    const { b, units, foes } = setup([jd({ traces: NO_TRACES })], three());
    const j = units[0]!;
    j.data.jadeCharge = 6;
    b.performAbility(j, 'basic', foes[1], 'turn'); // +3 -> 9
    internals(b).resolveQueue();
    expect(damageLabelled(b, 'Jade Fang of Flare Flaying')).toHaveLength(15);
    expect(jadeCharge(j)).toBe(1);
    expect(pawnedAsset(j)).toBe(5);
    expect(b.getStat(j, 'critDmg')).toBeCloseTo(0.5 + 5 * 0.024);
  });

  it('Charge of 16 lines up two Follow-ups back to back', () => {
    const { b, units, foes } = setup([jd({ traces: NO_TRACES })], three());
    const j = units[0]!;
    j.data.jadeCharge = 13;
    b.performAbility(j, 'basic', foes[1], 'turn'); // 16
    internals(b).resolveQueue();
    expect(b.log.filter((l) => l.type === 'action' && l.kind === 'followUp' && l.unitId === 'jade')).toHaveLength(2);
    expect(jadeCharge(j)).toBe(0);
  });

  it('Ultimate: 240% AoE and the next 2 Follow-ups get +80% multiplier (10/10/10/10/60 split)', () => {
    const { b, units, foes } = setup([jd({ traces: NO_TRACES })], [{ def: sleepy() }]);
    const j = units[0]!;
    castUlt(b, j);
    const reqs = recordRequests(b);
    for (let i = 0; i < 3; i++) {
      j.data.jadeCharge = 7;
      b.performAbility(j, 'basic', foes[0], 'turn');
      internals(b).resolveQueue();
    }
    const fua = reqs.filter((r) => r.label === 'Jade Fang of Flare Flaying');
    expect(fua).toHaveLength(15);
    const total = (k: number) => fua.slice(5 * k, 5 * k + 5).reduce((s, r) => s + r.multiplier, 0);
    expect(total(0)).toBeCloseTo(2.0);
    expect(fua[4]!.multiplier).toBeCloseTo(1.2);
    expect(total(1)).toBeCloseTo(2.0);
    expect(total(2)).toBeCloseTo(1.2);
  });

  it('A2 + Technique + A4: 1 stack per enemy and 15 from the Technique at battle start, 50% Action Advance; A6 ATK per stack', () => {
    const b = new Battle({ maxAv: 1 });
    const team = [jd({ technique: true })];
    const [j] = team.map((m) => b.addCharacter(m));
    three().forEach((e) => b.addEnemy(e));
    let advanced = 0;
    b.on('actionAdvanced', ({ unit, pct }) => {
      if (unit.id === 'jade') advanced = pct;
    });
    b.start(team);
    expect(pawnedAsset(j!)).toBe(18);
    expect(advanced).toBeCloseTo(0.5);
    expect(b.getStat(j!, 'atkPct')).toBeCloseTo(0.18 + 18 * 0.005);
  });

  it('A2: +3 Pawned Asset when the Debt Collector\'s turn starts', () => {
    const b = new Battle({ maxAv: 60 });
    const team = [jd({ traces: { a2: true, a4: false, a6: false } }), filler('a', { spd: 200 })];
    const [j, a] = team.map((m) => b.addCharacter(m));
    b.addEnemy({ def: sleepy() });
    b.start(team);
    b.performAbility(j!, 'skill', a, 'turn');
    const before = pawnedAsset(j!);
    b.run();
    expect(pawnedAsset(j!)).toBeGreaterThanOrEqual(before + 3);
  });

  it('E1: Debt Collector hitting 1 enemy gives 1 + 2 Charge; E6: Quantum RES PEN +20% with a Debt Collector up', () => {
    const { b, units, foes } = setup([jd({ eidolon: 6, traces: NO_TRACES }), filler('a')], [{ def: sleepy() }]);
    const [j, a] = units as [UnitState, UnitState];
    expect(b.getStat(j, 'quantumResPen')).toBeCloseTo(0);
    b.performAbility(j, 'skill', a, 'turn');
    expect(b.getStat(j, 'quantumResPen')).toBeCloseTo(0.2);
    b.performAbility(a, 'basic', foes[0], 'turn');
    expect(jadeCharge(j)).toBe(3);
    // E6: Jade's own attacks deal the Additional DMG too.
    b.performAbility(j, 'basic', foes[0], 'turn');
    expect(damageLabelled(b, 'Jade Acquisition Surety')).toHaveLength(2);
  });
});

describe('2.3 light cones', () => {
  const wear = (kit: CharacterKit, lcId: string, extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({
    kit, build: build(kit.id, { lightCone: { id: lcId, superimposition: 1 }, traces: NO_TRACES, ...extra }), lightCone: LIGHT_CONES[lcId],
  });

  it('Whereabouts Should Dreams Rest: Break DMG inflicts Routed (SPD -20%, +24% Break DMG from the wearer only)', () => {
    const { b, units, foes } = setup([wear(firefly, 'whereabouts-should-dreams-rest'), filler('a')], [{ def: bigDummy({ weaknesses: ['fire'], toughness: 10 }) }]);
    const [f, a] = units as [UnitState, UnitState];
    expect(b.getStat(f, 'breakEffect')).toBeCloseTo(0.373 + 0.6);
    const spd0 = b.total(foes[0]!, 'spd');
    b.performAbility(f, 'skill', foes[0], 'turn'); // 20 Toughness: Breaks
    expect(b.getBuff(foes[0]!, 'lc.routed')).toBeDefined();
    expect(b.total(foes[0]!, 'spd')).toBeCloseTo(spd0 * 0.8);
    const q = (u: UnitState) => b.getStat(u, 'breakDmgBoost', { attacker: u, target: foes[0]!, tags: ['break'], element: 'fire' });
    expect(q(f)).toBeCloseTo(0.24);
    expect(q(a)).toBeCloseTo(0);
  });

  it('Yet Hope Is Priceless: CRIT Rate +16%, Follow-up DMG +12% per 20% CRIT DMG above 120% (max 4), Ult/FUA DEF ignore at battle start', () => {
    const { b, units, foes } = setup([wear(jade, 'yet-hope-is-priceless', { relicStats: { critDmg: 0.75 } })], [{ def: sleepy() }]);
    const j = units[0]!;
    expect(b.getStat(j, 'critRate')).toBeCloseTo(0.05 + 0.16);
    const hit = (tags: ('followUp' | 'ult' | 'basic')[]) => ({ attacker: j, target: foes[0]!, tags, element: 'quantum' as const });
    // CRIT DMG 125%: 0 steps; push to 165% -> 2 steps.
    expect(b.getStat(j, 'dmgBoost', hit(['followUp'])) - b.getStat(j, 'dmgBoost', hit(['basic']))).toBeCloseTo(0);
    b.addBuff(j, { id: 'cd', name: 'cd', kind: 'buff', modifiers: [{ stat: 'critDmg', value: 0.4 }] }, { source: j });
    expect(b.getStat(j, 'dmgBoost', hit(['followUp'])) - b.getStat(j, 'dmgBoost', hit(['basic']))).toBeCloseTo(0.24);
    expect(b.getStat(j, 'defIgnore', hit(['ult']))).toBeCloseTo(0.2);
    expect(b.getStat(j, 'defIgnore', hit(['basic']))).toBeCloseTo(0);
  });

  it('After the Charmony Fall: Break Effect +28%, SPD +8% after the Ultimate', () => {
    const { b, units } = setup([wear(jade, 'after-the-charmony-fall')], [{ def: sleepy() }]);
    const j = units[0]!;
    expect(b.getStat(j, 'breakEffect')).toBeCloseTo(0.28);
    const spd0 = b.total(j, 'spd');
    castUlt(b, j);
    expect(b.total(j, 'spd')).toBeCloseTo(spd0 + 103 * 0.08);
  });

  it('Eternal Calculus: ATK +8%, +4% per enemy hit (max 5) until the next attack, SPD +8% when 3+ enemies are hit', () => {
    const { b, units, foes } = setup([wear(jade, 'eternal-calculus')], three());
    const j = units[0]!;
    const minor = 0.18; // Jade's minor traces
    expect(b.getStat(j, 'atkPct')).toBeCloseTo(minor + 0.08);
    b.performAbility(j, 'basic', foes[1], 'turn');
    expect(b.getStat(j, 'atkPct')).toBeCloseTo(minor + 0.08 + 3 * 0.04);
    expect(b.getStat(j, 'spdPct')).toBeCloseTo(0.08);
    b.performAbility(j, 'basic', foes[0], 'turn');
    expect(b.getStat(j, 'atkPct')).toBeCloseTo(minor + 0.08 + 2 * 0.04);
  });
});

describe('2.3 relic sets', () => {
  it('Iron Cavalry: Break DMG ignores 10% DEF from 150% Break Effect; Super Break another 15% from 250%', () => {
    for (const [be, brk, sb] of [[1.0, 0, 0], [1.6, 0.1, 0.1], [2.6, 0.1, 0.25]] as const) {
      const { b, units, foes } = setup([{ ...filler('a', {}, { relicSets: [{ id: 'iron-cavalry-against-the-scourge', pieces: 4 }], relicStats: { breakEffect: be - 0.16 } }), relicSets: [RELIC_SETS['iron-cavalry-against-the-scourge']!] }], [{ def: sleepy() }]);
      const q = (tags: ('break' | 'superBreak' | 'basic')[]) => b.getStat(units[0]!, 'defIgnore', { attacker: units[0]!, target: foes[0]!, tags, element: 'fire' });
      expect(q(['break'])).toBeCloseTo(brk);
      expect(q(['superBreak'])).toBeCloseTo(sb);
      expect(q(['basic'])).toBeCloseTo(0);
    }
  });

  it('Forge of the Kalpagni Lantern: SPD +6%; hitting a Fire-weak enemy gives Break Effect +40% for 1 turn', () => {
    const { b, units, foes } = setup(
      [{ ...filler('a', { spd: 100 }, { relicSets: [{ id: 'forge-of-the-kalpagni-lantern', pieces: 2 }] }), relicSets: [PLANAR_SETS['forge-of-the-kalpagni-lantern']!] }],
      [{ def: sleepy({ weaknesses: ['ice'] }), id: 'ice' }, { def: sleepy({ weaknesses: ['fire'] }), id: 'fire' }],
    );
    const a = units[0]!;
    expect(b.total(a, 'spd')).toBeCloseTo(106);
    b.performAbility(a, 'basic', foes[0], 'turn');
    expect(b.getStat(a, 'breakEffect')).toBeCloseTo(0);
    b.performAbility(a, 'basic', foes[1], 'turn');
    expect(b.getStat(a, 'breakEffect')).toBeCloseTo(0.4);
  });
});
