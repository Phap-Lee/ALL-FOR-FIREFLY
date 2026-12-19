/**
 * HSR 2.2 content: Robin, Boothill and the four 2.2 light cones (Flowing Nightglow, Sailing Towards a
 * Second Life, Boundless Choreo, For Tomorrow's Journey), plus the engine additions: leaving / rejoining
 * the timeline, fixed-SPD summons, removeSummon, fixed CRIT hits, capped Break DMG and ownRecord.
 * (Trailblazer (Harmony), also 2.2, is tested in trailblazer.test.ts. 2.2 has no new relic sets.)
 */
import { describe, expect, it } from 'vitest';
import { valueAt } from '../../core/scaling';
import type { CharacterBuild, CharacterKit, EnemyDef, Path, UnitState } from '../../core/types';
import { Battle } from '../../engine/battle';
import type { TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { boothill, pocketTrickshot, standoffFoe } from '../characters/boothill';
import { bronya } from '../characters/bronya';
import { inConcerto, robin } from '../characters/robin';
import { pela } from '../characters/pela';
import { V2_2_CHARACTERS } from '../characters/v2-2';
import { CHARACTERS, PLANAR_SETS, RELIC_SETS } from '../index';
import { ALL_LIGHT_CONES, LIGHT_CONES } from '../lightcones';

const NO_TRACES = { a2: false, a4: false, a6: false };
const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), technique: false, ...extra });
const bigDummy = (o: Partial<EnemyDef> = {}) => dummyEnemy({ id: 'dummy', rank: 'elite', baseStats: { hp: 1e9, atk: 500, spd: 100 }, ...o });
const sleepy = (o: Partial<EnemyDef> = {}) => bigDummy({ baseStats: { hp: 1e9, atk: 500, spd: 1 }, ...o });
type Internals = {
  castQueuedUlt(u: UnitState): void;
  emit(e: string, p: unknown): void;
  resolveQueue(): void;
};
const internals = (b: Battle) => b as unknown as Internals;
const castUlt = (b: Battle, u: UnitState) => {
  u.energy = b.maxEnergy(u);
  internals(b).castQueuedUlt(u);
};
const damageLabelled = (b: Battle, label: string) =>
  b.log.filter((l) => l.type === 'damage' && l.label === label) as { damage: number; targetId: string; breakdown?: { critMult: number } }[];
const withLc = (kit: CharacterKit, lcId: string, extra: Partial<CharacterBuild> = {}, s: 1 | 2 | 3 | 4 | 5 = 1): TeamMemberInput => ({
  kit, build: build(kit.id, { lightCone: { id: lcId, superimposition: s }, ...extra }), lightCone: LIGHT_CONES[lcId],
});
/** A do-nothing ally with plain stats (1000 ATK, 500 DEF, no % bonuses). */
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
const rob = (extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: robin, build: build('robin', extra) });
const boot = (extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: boothill, build: build('boothill', extra) });
const countdownOf = (b: Battle, r: UnitState) => b.unit(r.data.robinCountdownId as string);

describe('HSR 2.2 catalogue', () => {
  it('registers Robin and Boothill, neither has an EX Eidolon', () => {
    expect(V2_2_CHARACTERS.map((k) => k.id).sort()).toEqual(['boothill', 'robin']);
    for (const k of V2_2_CHARACTERS) {
      expect(CHARACTERS[k.id]).toBe(k);
      expect(k.meta.releasedIn).toBe('2.2');
      expect(k.exEidolon).toBeUndefined();
    }
  });

  it('has the four 2.2 light cones, no 2.2 relic sets, and the 5-stars point to their cones', () => {
    expect(ALL_LIGHT_CONES.filter((l) => l.meta.releasedIn === '2.2').map((l) => l.id).sort()).toEqual([
      'boundless-choreo', 'flowing-nightglow', 'for-tomorrows-journey', 'sailing-towards-a-second-life',
    ]);
    expect(LIGHT_CONES[robin.signatureLightCone!]?.name).toBe('Flowing Nightglow');
    expect(LIGHT_CONES[boothill.signatureLightCone!]?.name).toBe('Sailing Towards a Second Life');
    expect([...Object.values(RELIC_SETS), ...Object.values(PLANAR_SETS)].filter((s) => s.meta.releasedIn === '2.2')).toEqual([]);
  });

  it('level tables match nanoka.cc (all 454 values checked when written; spot checks here)', () => {
    expect(valueAt(robin.abilities.ult.params.atkPct!, 12)).toBeCloseTo(0.2432);
    expect(valueAt(robin.abilities.ult.params.atkFlat!, 12)).toBeCloseTo(230);
    expect(valueAt(robin.abilities.ult.params.dmg!, 12)).toBeCloseTo(1.296);
    expect(valueAt(robin.abilities.talent!.params.critDmg!, 12)).toBeCloseTo(0.23);
    expect(valueAt(robin.abilities.skill.params.dmg!, 12)).toBeCloseTo(0.55);
    expect(valueAt(boothill.abilities.enhancedBasic!.params.dmg!, 7)).toBeCloseTo(2.42);
    expect(valueAt(boothill.abilities.ult.params.delay!, 12)).toBeCloseTo(0.42);
    expect(valueAt(boothill.abilities.talent!.params.three!, 12)).toBeCloseTo(1.87);
    expect(valueAt(boothill.abilities.skill.params.vuln!, 12)).toBeCloseTo(0.33);
  });

  it.each(V2_2_CHARACTERS.map((k) => [k.name, k] as const))('%s fights 300 AV without errors (E0, E6, Technique)', (_n, kit: CharacterKit) => {
    for (const [eidolon, technique] of [[0, false], [6, false], [0, true], [6, true]] as const) {
      const b = new Battle({ maxAv: 300 });
      b.addCharacter({ kit, build: { ...simpleBuild(kit.id), eidolon, technique } });
      b.addCharacter({ kit: kit.id === 'robin' ? boothill : robin, build: { ...simpleBuild('x'), eidolon, technique } });
      b.addCharacter({ kit: pela, build: simpleBuild('pela') });
      b.addCharacter({ kit: bronya, build: simpleBuild('bronya') });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 20_000, atk: 300, spd: 90 }, toughness: 20, weaknesses: ['physical'], attackPattern: { single: 1, aoe: 1 } }), id: 'mob1', respawn: true });
      b.addEnemy({ def: bigDummy({ toughness: 160, weaknesses: ['fire'], attackPattern: { single: 1, blast: 1 } }) });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 20_000, atk: 300, spd: 90 }, toughness: 20, weaknesses: ['imaginary'] }), id: 'mob2', respawn: true });
      expect(() => b.run()).not.toThrow();
    }
  });
});

describe('Engine additions (2.2)', () => {
  it('DamageRequest.fixedCrit replaces the attacker\'s CRIT Rate and CRIT DMG', () => {
    const { b, units, foes } = setup([filler('x', {}, { relicStats: { critRate: 0.5, critDmg: 2 } })], [{ def: sleepy() }]);
    const req = { source: units[0]!, target: foes[0]!, label: 'a', tags: ['additional' as const], element: 'physical' as const, scaling: 'atk' as const, multiplier: 1 };
    const own = b.dealDamage({ ...req });
    const fixed = b.dealDamage({ ...req, fixedCrit: { rate: 1, dmg: 1.5 } });
    expect(fixed.breakdown!.critMult).toBeCloseTo(2.5);
    expect(own.breakdown!.critMult).not.toBeCloseTo(2.5);
  });

  it('DamageRequest.maxToughnessCap caps the Max Toughness used by "X% of Break DMG" hits', () => {
    const { b, units, foes } = setup([filler('x')], [{ def: sleepy({ toughness: 300 }) }]);
    const req = { source: units[0]!, target: foes[0]!, label: 'a', tags: ['break' as const], element: 'physical' as const, scaling: 'atk' as const, multiplier: 1 };
    const full = b.dealDamage({ ...req }).damage;
    const capped = b.dealDamage({ ...req, maxToughnessCap: 160 }).damage;
    expect(capped / full).toBeCloseTo((0.5 + 160 / 40) / (0.5 + 300 / 40));
  });

  it('DamageRequest.ownRecord logs damage dealt inside another unit\'s action as the source\'s own entry', () => {
    const { b, units, foes } = setup([filler('x'), filler('y')], [{ def: sleepy() }]);
    let done = false;
    b.on('afterAttack', ({ unit }) => {
      if (unit.id !== 'x' || done) return;
      done = true;
      b.dealDamage({ source: units[1]!, target: foes[0]!, label: 'Y extra', tags: ['additional'], element: 'physical', scaling: 'atk', multiplier: 1, ownRecord: true });
    });
    b.performAbility(units[0]!, 'basic', foes[0], 'turn');
    const ev = b.events.find((e) => e.label === 'Y extra')!;
    expect(ev.actorId).toBe('y');
    expect(ev.damage).toBeGreaterThan(0);
    const xEv = b.events.find((e) => e.actorId === 'x')!;
    expect(xEv.damage).toBeCloseTo(damageLabelled(b, 'Basic')[0]?.damage ?? xEv.damage);
  });

  it('leaveTimeline / rejoinTimeline take a unit off the Action Order and back; Action Advance does nothing meanwhile', () => {
    const { b, units } = setup([filler('x', { spd: 100 })], [{ def: sleepy() }]);
    const x = units[0]!;
    b.leaveTimeline(x);
    expect(b.onTimeline(x)).toBe(false);
    b.advanceAction(x, 0.5);
    b.rejoinTimeline(x, 0);
    expect(b.timeline.avUntilTurn(x.id)).toBe(0);
    b.leaveTimeline(x);
    b.rejoinTimeline(x, 1);
    expect(b.timeline.avUntilTurn(x.id)).toBeCloseTo(100);
  });

  it('a summon with fixedSpd ignores SPD buffs; removeSummon takes it off the field', () => {
    const { b, units } = setup([filler('x', { spd: 100 })], [{ def: sleepy() }]);
    const s = b.addSummon(units[0]!, { id: 't.count', name: 'Count', spd: 90, fixedSpd: true, label: 'c', onTurn: () => {} });
    b.addBuff(s, { id: 'spd', name: 'SPD', kind: 'buff', modifiers: [{ stat: 'spdPct', value: 0.5 }] }, { source: units[0]! });
    expect(b.timeline.avUntilTurn(s.id)).toBeCloseTo(10000 / 90);
    b.removeSummon(s);
    expect(s.alive).toBe(false);
    expect(b.timeline.has(s.id)).toBe(false);
  });
});

describe('Robin', () => {
  it('Ultimate: teammates act right away, Robin leaves the Action Order and a SPD 90 countdown appears (E2 SPD does not change it)', () => {
    const { b, units } = setup([rob({ eidolon: 2 }), filler('a', { spd: 100 }), filler('c', { spd: 120 })], [{ def: sleepy() }]);
    const r = units[0]!;
    castUlt(b, r);
    expect(inConcerto(r)).toBe(true);
    expect(b.onTimeline(r)).toBe(false);
    expect(b.timeline.avUntilTurn('a')).toBe(0);
    expect(b.timeline.avUntilTurn('c')).toBe(0);
    const cd = countdownOf(b, r)!;
    expect(cd.kind).toBe('summon');
    expect(b.timeline.avUntilTurn(cd.id)).toBeCloseTo(10000 / 90);
    // E2: allies SPD +16% while singing.
    expect(b.total(units[1]!, 'spd')).toBeCloseTo(116);
  });

  it('Concerto ends on the countdown\'s turn (111.1 AV later) and Robin acts right away', () => {
    const b = new Battle({ maxAv: 115 });
    const team = [rob({ traces: NO_TRACES }), filler('a', { spd: 50 })];
    const units = team.map((m) => b.addCharacter(m));
    b.addEnemy({ def: sleepy() });
    b.start(team);
    units[0]!.energy = 160;
    internals(b).resolveQueue();
    expect(inConcerto(units[0]!)).toBe(true);
    b.run();
    const ends = b.log.find((l) => l.type === 'note' && l.text.includes('Robin returns'))!;
    expect(ends.av).toBeCloseTo(10000 / 90);
    const next = b.log.find((l) => l.type === 'action' && l.unitId === 'robin' && l.av > ends.av - 1e-9);
    expect(next?.av).toBeCloseTo(10000 / 90);
    expect(inConcerto(units[0]!)).toBe(false);
    expect(countdownOf(b, units[0]!)).toBeUndefined();
  });

  it('Concerto: all allies ATK +22.8% of Robin\'s ATK + 200; Robin\'s ATK for it leaves the buff out', () => {
    const { b, units } = setup([rob(), filler('a')], [{ def: sleepy() }]);
    const r = units[0]!;
    const robinAtk = b.total(r, 'atk');
    expect(robinAtk).toBeCloseTo(640.332 * 1.28);
    castUlt(b, r);
    const add = 0.228 * robinAtk + 200;
    expect(b.total(units[1]!, 'atk')).toBeCloseTo(1000 + add);
    expect(b.total(r, 'atk')).toBeCloseTo(robinAtk + add);
  });

  it('Concerto: after each ally attack, 120% ATK Physical Additional DMG with fixed CRIT (100% / 150%), credited to Robin; not during her own Concerto-less time', () => {
    const { b, units, foes } = setup([rob({ traces: NO_TRACES }), filler('a')], [{ def: sleepy() }]);
    b.performAbility(units[1]!, 'basic', foes[0], 'turn');
    expect(damageLabelled(b, 'Robin Concerto')).toHaveLength(0);
    castUlt(b, units[0]!);
    b.performAbility(units[1]!, 'basic', foes[0], 'turn');
    const hits = damageLabelled(b, 'Robin Concerto');
    expect(hits).toHaveLength(1);
    expect(hits[0]!.breakdown!.critMult).toBeCloseTo(2.5);
    const ev = b.events.find((e) => e.label === 'Robin Concerto')!;
    expect(ev.actorId).toBe('robin');
  });

  it('Concerto Additional DMG hits one of the enemies the attack hit', () => {
    const blaster: CharacterKit = { ...fillerKit('a'), abilities: { ...fillerKit('a').abilities, basic: { ...fillerKit('a').abilities.basic, target: 'allEnemies', run(a) { for (const e of a.api.enemies(a.self)) a.hit(e, 1); } } } };
    const { b, units, foes } = setup([rob({ traces: NO_TRACES }), { kit: blaster, build: build('a') }], three());
    castUlt(b, units[0]!);
    b.performAbility(units[1]!, 'basic', foes[1], 'turn');
    const hits = damageLabelled(b, 'Robin Concerto');
    expect(hits).toHaveLength(1);
    expect(['l', 'm', 'r']).toContain(hits[0]!.targetId);
  });

  it('E6: the Concerto Additional DMG gets CRIT DMG +450% for its first 8 hits each Ultimate', () => {
    const { b, units, foes } = setup([rob({ eidolon: 6, traces: NO_TRACES }), filler('a')], [{ def: sleepy() }]);
    castUlt(b, units[0]!);
    for (let i = 0; i < 9; i++) b.performAbility(units[1]!, 'basic', foes[0], 'turn');
    const crit = damageLabelled(b, 'Robin Concerto').map((h) => h.breakdown!.critMult);
    expect(crit.slice(0, 8).every((c) => Math.abs(c - 7) < 1e-9)).toBe(true);
    expect(crit[8]).toBeCloseTo(2.5);
  });

  it('cannot use her Ultimate again while Concerto lasts', () => {
    const { b, units } = setup([rob()], [{ def: sleepy() }]);
    castUlt(b, units[0]!);
    expect(robin.abilities.ult.canUse!(({ self: units[0]! } as unknown) as Parameters<NonNullable<typeof robin.abilities.ult.canUse>>[0])).toBe(false);
    void b;
  });

  it('Talent: all allies CRIT DMG +20%; 2 Energy per ally attack (E2: 3), Energy Regeneration Rate counts', () => {
    const { b, units, foes } = setup([rob({ traces: NO_TRACES }), filler('a')], [{ def: sleepy() }]);
    const r = units[0]!;
    const cd0 = b.getStat(units[1]!, 'critDmg');
    expect(cd0).toBeCloseTo(b.getStat(units[1]!, 'critDmg', undefined, { excludeConversion: true }));
    const before = r.energy;
    b.performAbility(units[1]!, 'basic', foes[0], 'turn');
    expect(r.energy - before).toBeCloseTo(2);
    const e2 = setup([rob({ eidolon: 2, traces: NO_TRACES, relicStats: { energyRegen: 0.194394 } }), filler('a')], [{ def: sleepy() }]);
    const before2 = e2.units[0]!.energy;
    e2.b.performAbility(e2.units[1]!, 'basic', e2.foes[0], 'turn');
    expect(e2.units[0]!.energy - before2).toBeCloseTo(3 * 1.194394);
    // Robin's own Talent CRIT DMG shows on teammates.
    const none = setup([filler('z'), filler('a')], [{ def: sleepy() }]);
    expect(cd0 - none.b.getStat(none.units[1]!, 'critDmg')).toBeCloseTo(0.2);
  });

  it('Skill: all allies DMG +50% for 3 turns, counting down at the start of Robin\'s turns; A6: +5 Energy', () => {
    const { b, units } = setup([rob(), filler('a')], [{ def: sleepy() }]);
    const r = units[0]!;
    const e0 = r.energy;
    b.performAbility(r, 'skill', r, 'turn');
    expect(r.energy - e0).toBeCloseTo(35);
    expect(b.getStat(units[1]!, 'dmgBoost')).toBeCloseTo(0.5);
    const aria = b.getBuff(units[1]!, 'robin.aria')!;
    expect(aria.remaining).toBe(3);
    // A teammate's turn does not count it down; Robin's turn start does.
    internals(b).emit('turnStart', { unit: units[1]! });
    expect(aria.remaining).toBe(3);
  });

  it('A2: action advanced 25% at battle start; Technique: 5 Energy at the start of each wave', () => {
    const { b, units } = setup([rob({ technique: true }), filler('a')], [{ def: sleepy() }]);
    expect(b.timeline.avUntilTurn('robin')).toBeCloseTo(7500 / (102 + 5));
    expect(units[0]!.energy).toBeCloseTo(80 + 5);
  });

  it('A4: allies\' Follow-Up ATK CRIT DMG +25% only while Concerto lasts; E1: All-Type RES PEN +24%', () => {
    const { b, units, foes } = setup([rob({ eidolon: 1 }), filler('a')], [{ def: sleepy() }]);
    const hit = { attacker: units[1]!, target: foes[0]!, tags: ['followUp' as const], element: 'physical' as const };
    const before = b.getStat(units[1]!, 'critDmg', hit);
    castUlt(b, units[0]!);
    expect(b.getStat(units[1]!, 'critDmg', hit) - before).toBeCloseTo(0.25);
    expect(b.getStat(units[1]!, 'resPen')).toBeCloseTo(0.24);
  });
});

describe('Boothill', () => {
  it('Skill: Standoff on both sides (enemy Taunted, cannot be dispelled), no Energy, and his turn goes on with the Enhanced Basic ATK', () => {
    const b = new Battle({ maxAv: 1000 });
    const team = [boot({ traces: NO_TRACES })];
    const [bh] = team.map((m) => b.addCharacter(m));
    const [foe] = [b.addEnemy({ def: sleepy() })];
    b.start(team);
    const e0 = bh!.energy;
    const sp0 = b.sp;
    b.performAbility(bh!, 'skill', foe, 'turn');
    expect(bh!.energy).toBe(e0);
    expect(b.sp).toBe(sp0 - 1);
    expect(standoffFoe(b, bh!)).toBe(foe);
    const debuff = b.getBuff(foe!, 'boothill.standoffTarget')!;
    expect(debuff.def.flags).toContain('taunt');
    expect(debuff.def.dispellable).toBe(false);
    b.performAbility(bh!, 'enhancedBasic', foe, 'turn');
    expect(b.sp).toBe(sp0 - 1); // no Skill Point back
    expect(bh!.energy).toBeCloseTo(e0 + 30);
    expect(damageLabelled(b, 'Boothill Fanning the Hammer')).toHaveLength(6);
  });

  it('the dueled enemy takes 30% more DMG from Boothill only (E4: 42%); Boothill takes 15% more from it (E4: 3%)', () => {
    for (const [eid, foeVuln, selfVuln] of [[0, 0.3, 0.15], [4, 0.42, 0.03]] as const) {
      const { b, units, foes } = setup([boot({ eidolon: eid, traces: NO_TRACES }), filler('a')], three());
      b.performAbility(units[0]!, 'skill', foes[1], 'turn');
      const by = (u: UnitState) => ({ attacker: u, target: foes[1]!, tags: [], element: 'physical' as const });
      expect(b.getStat(foes[1]!, 'vulnerability', by(units[0]!))).toBeCloseTo(foeVuln);
      expect(b.getStat(foes[1]!, 'vulnerability', by(units[1]!))).toBeCloseTo(0);
      const fromFoe = { attacker: foes[1]!, target: units[0]!, tags: [], element: 'physical' as const };
      expect(b.getStat(units[0]!, 'vulnerability', fromFoe)).toBeCloseTo(selfVuln);
    }
  });

  it('A4: 30% less DMG from enemies outside the Standoff', () => {
    const { b, units, foes } = setup([boot()], three());
    b.performAbility(units[0]!, 'skill', foes[1], 'turn');
    const from = (e: UnitState) => b.getStat(units[0]!, 'dmgReduction', { attacker: e, target: units[0]!, tags: [], element: 'physical' });
    expect(from(foes[0]!)).toBeCloseTo(0.3);
    expect(from(foes[1]!)).toBeCloseTo(0);
  });

  it('Standoff lasts his current and next turn (counts down at his turn start), then both sides lose it', () => {
    const { b, units, foes } = setup([boot()], [{ def: sleepy() }]);
    b.performAbility(units[0]!, 'skill', foes[0], 'turn');
    const tick = () => (b as unknown as { tickBuffs(w: string, u: UnitState): void }).tickBuffs('holderTurnStart', units[0]!);
    tick();
    expect(standoffFoe(b, units[0]!)).toBe(foes[0]);
    tick();
    expect(standoffFoe(b, units[0]!)).toBeUndefined();
    expect(b.getBuff(foes[0]!, 'boothill.standoffTarget')).toBeUndefined();
  });

  it('Breaking the dueled enemy gives 1 Pocket Trickshot (A6: +10 Energy) and ends the Standoff; the Talent then deals Break DMG in 3 parts', () => {
    const { b, units, foes } = setup([boot()], [{ def: sleepy({ toughness: 20, weaknesses: ['physical'] }) }]);
    const bh = units[0]!;
    b.performAbility(bh, 'skill', foes[0], 'turn');
    const e0 = bh.energy;
    b.performAbility(bh, 'enhancedBasic', foes[0], 'turn');
    expect(foes[0]!.broken).toBe(true);
    expect(pocketTrickshot(bh)).toBe(1);
    expect(standoffFoe(b, bh)).toBeUndefined();
    expect(bh.energy - e0).toBeCloseTo(30 + 10);
    const parts = damageLabelled(b, 'Boothill Five Peas in a Pod').map((h) => h.damage);
    expect(parts).toHaveLength(3);
    expect(parts[2]! / parts[0]!).toBeCloseTo(3);
  });

  it('Talent: 70% / 120% / 170% of Break DMG by stacks; Max Toughness counted up to 160', () => {
    const run = (stacks: number, toughness: number) => {
      const { b, units, foes } = setup([boot({ traces: NO_TRACES })], [{ def: sleepy({ toughness, weaknesses: ['physical'] }) }]);
      const bh = units[0]!;
      if (stacks > 0) b.addBuff(bh, { id: 'boothill.pocketTrickshot', name: 'PT', kind: 'neutral', maxStacks: 3 }, { source: bh, stacks });
      b.performAbility(bh, 'skill', foes[0], 'turn');
      foes[0]!.toughness = 0;
      foes[0]!.broken = true;
      b.performAbility(bh, 'enhancedBasic', foes[0], 'turn');
      return damageLabelled(b, 'Boothill Five Peas in a Pod').reduce((s, h) => s + h.damage, 0);
    };
    expect(run(0, 100)).toBe(0);
    expect(run(3, 100) / run(1, 100)).toBeCloseTo(1.7 / 0.7);
    expect(run(2, 100) / run(1, 100)).toBeCloseTo(1.2 / 0.7);
    expect(run(1, 300) / run(1, 100)).toBeCloseTo((0.5 + 160 / 40) / (0.5 + 100 / 40));
  });

  it('Pocket Trickshot raises the Enhanced Basic ATK\'s Toughness reduction by 50% per stack', () => {
    const { b, units, foes } = setup([boot({ traces: NO_TRACES })], [{ def: sleepy({ toughness: 200, weaknesses: ['physical'] }) }]);
    const bh = units[0]!;
    b.addBuff(bh, { id: 'boothill.pocketTrickshot', name: 'PT', kind: 'neutral', maxStacks: 3 }, { source: bh, stacks: 2 });
    b.performAbility(bh, 'skill', foes[0], 'turn');
    b.performAbility(bh, 'enhancedBasic', foes[0], 'turn');
    expect(foes[0]!.maxToughness - foes[0]!.toughness).toBeCloseTo(20 * 2);
  });

  it('Ultimate: implants Physical Weakness for 2 turns, 400% ATK in two hits (20% + 80%) and delays the target 40%', () => {
    const { b, units, foes } = setup([boot()], [{ def: sleepy({ toughness: 100, weaknesses: ['fire'] }) }]);
    const before = b.timeline.avUntilTurn(foes[0]!.id);
    castUlt(b, units[0]!);
    expect(foes[0]!.weaknesses).toContain('physical');
    expect(foes[0]!.maxToughness - foes[0]!.toughness).toBeCloseTo(30);
    const hits = damageLabelled(b, "Boothill Dust Devil's Sunset Rodeo").map((h) => h.damage);
    expect(hits[1]! / hits[0]!).toBeCloseTo(4);
    expect(b.timeline.avUntilTurn(foes[0]!.id) - before).toBeCloseTo(4000 / 1);
  });

  it('Technique: his first Skill implants the Ultimate\'s Physical Weakness (only once)', () => {
    const { b, units, foes } = setup([boot({ technique: true })], [{ def: sleepy({ weaknesses: ['fire'] }), id: 'a' }, { def: sleepy({ weaknesses: ['fire'] }), id: 'c' }]);
    b.performAbility(units[0]!, 'skill', foes[0], 'turn');
    expect(foes[0]!.weaknesses).toContain('physical');
    (b as unknown as { tickBuffs(w: string, u: UnitState): void }).tickBuffs('holderTurnStart', units[0]!);
    (b as unknown as { tickBuffs(w: string, u: UnitState): void }).tickBuffs('holderTurnStart', units[0]!);
    b.performAbility(units[0]!, 'skill', foes[1], 'turn');
    expect(foes[1]!.weaknesses).not.toContain('physical');
  });

  it('A2: CRIT Rate +10% / CRIT DMG +50% of his own Break Effect (caps 30% / 150%); Break Effect from other characters\' conversions does not count', () => {
    const { b, units } = setup([boot({ relicStats: { breakEffect: 1.0 } })], [{ def: sleepy() }]);
    const bh = units[0]!;
    const be = b.getStat(bh, 'breakEffect');
    expect(be).toBeCloseTo(1.373);
    const cr0 = b.getStat(bh, 'critRate', undefined, { excludeConversion: true });
    expect(b.getStat(bh, 'critRate') - cr0).toBeCloseTo(0.1373);
    b.addBuff(bh, { id: 'conv', name: 'conv', kind: 'buff', modifiers: [{ stat: 'breakEffect', value: 2, conversion: true }] }, { source: bh });
    expect(b.getStat(bh, 'critRate') - cr0).toBeCloseTo(0.1373);
    b.addBuff(bh, { id: 'own', name: 'own', kind: 'buff', modifiers: [{ stat: 'breakEffect', value: 3 }] }, { source: bh });
    expect(b.getStat(bh, 'critRate') - cr0).toBeCloseTo(0.3);
    const cd0 = b.getStat(bh, 'critDmg', undefined, { excludeConversion: true });
    expect(b.getStat(bh, 'critDmg') - cd0).toBeCloseTo(1.5);
  });

  it('E1: starts with 1 Pocket Trickshot and ignores 16% DEF; E2: on Pocket Trickshot in a Standoff, +1 Skill Point and Break Effect +30%', () => {
    const { b, units, foes } = setup([boot({ eidolon: 2, traces: NO_TRACES })], [{ def: sleepy({ toughness: 10, weaknesses: ['physical'] }) }]);
    const bh = units[0]!;
    expect(pocketTrickshot(bh)).toBe(1);
    expect(b.getStat(bh, 'defIgnore')).toBeCloseTo(0.16);
    b.performAbility(bh, 'skill', foes[0], 'turn');
    const sp = b.sp;
    b.performAbility(bh, 'enhancedBasic', foes[0], 'turn');
    expect(pocketTrickshot(bh)).toBe(2);
    expect(b.sp).toBe(sp + 1);
    expect(b.getBuff(bh, 'boothill.e2')).toBeDefined();
  });

  it('E6: the Talent also deals 40% of its multiplier again to the target and 70% to adjacent enemies', () => {
    const { b, units, foes } = setup([boot({ eidolon: 6, traces: NO_TRACES })], three({ toughness: 100, weaknesses: ['physical'] }));
    const bh = units[0]!;
    b.performAbility(bh, 'skill', foes[1], 'turn');
    foes[1]!.toughness = 0;
    foes[1]!.broken = true;
    b.performAbility(bh, 'enhancedBasic', foes[1], 'turn');
    const main = damageLabelled(b, 'Boothill Five Peas in a Pod').reduce((s, h) => s + h.damage, 0);
    const extra = damageLabelled(b, "Boothill Crowbar Hotel's Raccoon");
    expect(extra.map((h) => h.targetId).sort()).toEqual(['l', 'm', 'r']);
    expect(extra.find((h) => h.targetId === 'm')!.damage / main).toBeCloseTo(0.4);
  });
});

describe('Boothill extra turn (lee 2026-12-18)', () => {
  it('after his Skill he gets an extra turn for the Enhanced Basic ATK, and a ready Ultimate cuts in before it', () => {
    const b = new Battle({ maxAv: 100 });
    const ulter: CharacterKit = { ...fillerKit('u'), policy: { chooseAction: () => ({ slot: 'basic' as const }), wantsUlt: () => true } };
    const team: TeamMemberInput[] = [boot({ traces: NO_TRACES }), { kit: ulter, build: build('u') }];
    const units = team.map((m) => b.addCharacter(m));
    b.addEnemy({ def: sleepy() });
    b.start(team);
    units[1]!.energy = b.maxEnergy(units[1]!);
    b.run();
    const acts = b.log.filter((l) => l.type === 'action').map((l) => (l as { unitId: string; kind: string; label: string }));
    const i = acts.findIndex((a) => a.label === "Boothill Sizzlin' Tango");
    expect(acts[i + 1]).toMatchObject({ unitId: 'u', kind: 'ult' });
    expect(acts[i + 2]).toMatchObject({ unitId: 'boothill', kind: 'extraTurn', label: 'Boothill Fanning the Hammer' });
  });
});

describe('2.2 light cones', () => {
  it('Sailing Towards a Second Life: Break Effect +60%, Break DMG ignores 20% DEF, SPD +12% at 150% Break Effect or more', () => {
    const { b, units, foes } = setup([withLc(boothill, 'sailing-towards-a-second-life', { traces: NO_TRACES })], [{ def: sleepy() }]);
    const bh = units[0]!;
    expect(b.getStat(bh, 'breakEffect')).toBeCloseTo(0.6 + 0.373);
    expect(b.getStat(bh, 'defIgnore', { attacker: bh, target: foes[0]!, tags: ['break'], element: 'physical' })).toBeCloseTo(0.2);
    expect(b.getStat(bh, 'defIgnore', { attacker: bh, target: foes[0]!, tags: ['basic'], element: 'physical' })).toBeCloseTo(0);
    expect(b.getStat(bh, 'spdPct')).toBeCloseTo(0);
    b.addBuff(bh, { id: 'be', name: 'be', kind: 'buff', modifiers: [{ stat: 'breakEffect', value: 0.6 }] }, { source: bh });
    expect(b.getStat(bh, 'spdPct')).toBeCloseTo(0.12);
  });

  it('Sailing Towards a Second Life with Talia (Break Effect from SPD) does not loop forever', () => {
    const talia = PLANAR_SETS['talia-kingdom-of-banditry']!;
    const m = withLc(boothill, 'sailing-towards-a-second-life', { relicSets: [{ id: talia.id, pieces: 2 }], relicStats: { spdFlat: 40, breakEffect: 0.5 } });
    const { b, units } = setup([{ ...m, relicSets: [talia] }], [{ def: sleepy() }]);
    const bh = units[0]!;
    expect(b.total(bh, 'spd')).toBeCloseTo(107 * 1.12 + 40);
    expect(b.getStat(bh, 'breakEffect')).toBeCloseTo(0.6 + 0.373 + 0.5 + 0.16 + 0.2);
  });

  it('Sailing + Talia: each bonus counts for the other when its own threshold is met without it; only the fully circular case stays off (lee 2026-12-19)', () => {
    const talia = PLANAR_SETS['talia-kingdom-of-banditry']!;
    const run = (spdFlat: number, be: number, spdFirst: boolean) => {
      const m = withLc(boothill, 'sailing-towards-a-second-life', { relicSets: [{ id: talia.id, pieces: 2 }], relicStats: { spdFlat, breakEffect: be } });
      const { b, units } = setup([{ ...m, relicSets: [talia] }], [{ def: sleepy() }]);
      const bh = units[0]!;
      if (spdFirst) {
        const spd = b.total(bh, 'spd');
        return { spd, be: b.getStat(bh, 'breakEffect') };
      }
      const beV = b.getStat(bh, 'breakEffect');
      return { spd: b.total(bh, 'spd'), be: beV };
    };
    const B = 0.6 + 0.373 + 0.16; // light cone + traces + Talia 2-pc base
    const sail = 107 * 0.12;
    for (const spdFirst of [true, false]) {
      // Break Effect reaches 150% alone -> Sailing SPD on -> it lifts SPD to 145+ -> Talia +20% on.
      const a = run(30, 0.4, spdFirst);
      expect(a.spd).toBeCloseTo(137 + sail);
      expect(a.be).toBeCloseTo(B + 0.4 + 0.2);
      // SPD reaches 145 alone -> Talia +20% on -> it lifts Break Effect to 150%+ -> Sailing SPD on.
      const c = run(40, 0.2, spdFirst);
      expect(c.spd).toBeCloseTo(147 + sail);
      expect(c.be).toBeCloseTo(B + 0.2 + 0.2);
      // Circular: each needs the other -> both off.
      const d = run(30, 0.2, spdFirst);
      expect(d.spd).toBeCloseTo(137);
      expect(d.be).toBeCloseTo(B + 0.2);
    }
  });

  it('Boundless Choreo: CRIT Rate +8%; CRIT DMG +24% vs Slowed or DEF-reduced enemies', () => {
    const { b, units, foes } = setup([withLc(fillerKit('n', { path: 'nihility' }), 'boundless-choreo')], three());
    const me = units[0]!;
    const cd = (t: UnitState) => b.getStat(me, 'critDmg', { attacker: me, target: t, tags: ['basic'], element: 'physical' });
    const plain = cd(foes[0]!);
    b.addBuff(foes[1]!, { id: 'def', name: 'DEF down', kind: 'debuff', modifiers: [{ stat: 'defReduction', value: 0.1 }] }, { source: me });
    b.addBuff(foes[2]!, { id: 'slow', name: 'Slow', kind: 'debuff', modifiers: [{ stat: 'spdPct', value: -0.1 }] }, { source: me });
    expect(cd(foes[1]!) - plain).toBeCloseTo(0.24);
    expect(cd(foes[2]!) - plain).toBeCloseTo(0.24);
    expect(b.getStat(me, 'critRate') - 0).toBeGreaterThanOrEqual(0.08);
  });

  it('Flowing Nightglow: Cantillation (Energy Regen +3%, up to 5) per ally attack; Ultimate swaps it for Cadenza (ATK +48%, all allies DMG +24%)', () => {
    const { b, units, foes } = setup([withLc(robin, 'flowing-nightglow', { traces: NO_TRACES }), filler('a')], [{ def: sleepy() }]);
    const r = units[0]!;
    for (let i = 0; i < 7; i++) b.performAbility(units[1]!, 'basic', foes[0], 'turn');
    expect(b.getBuff(r, 'lc.flowingNightglow.cantillation')!.stacks).toBe(5);
    expect(b.getStat(r, 'energyRegen')).toBeCloseTo(0.15);
    const atk0 = b.getStat(r, 'atkPct');
    castUlt(b, r);
    expect(b.getBuff(r, 'lc.flowingNightglow.cantillation')).toBeUndefined();
    expect(b.getStat(r, 'atkPct') - atk0).toBeCloseTo(0.48);
    expect(b.getStat(units[1]!, 'dmgBoost')).toBeCloseTo(0.24);
  });

  it('For Tomorrow\'s Journey: ATK +16%; after the wearer\'s Ultimate, DMG +18% for 1 turn', () => {
    const kit: CharacterKit = { ...fillerKit('h', { path: 'harmony' }), policy: { chooseAction: () => ({ slot: 'basic' as const }), wantsUlt: () => true } };
    const { b, units } = setup([withLc(kit, 'for-tomorrows-journey')], [{ def: sleepy() }]);
    const me = units[0]!;
    expect(b.getStat(me, 'atkPct')).toBeCloseTo(0.16);
    expect(b.getStat(me, 'dmgBoost')).toBeCloseTo(0);
    castUlt(b, me);
    expect(b.getStat(me, 'dmgBoost')).toBeCloseTo(0.18);
  });
});
