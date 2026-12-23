/**
 * HSR 2.6 content: Rappa, the 2.6 light cones (Ninjutsu Inscription: Dazzling Evilbreaker, Ninja Record:
 * Sound Hunt, Dream's Montage), the two 2.6 cavern relic sets (Sacerdos' Relived Ordeal, Scholar Lost in
 * Erudition) and the engine additions they needed (front-of-queue extra turns, Break DMG that reduces
 * Toughness, ActionInfo.targetType).
 */
import { describe, expect, it } from 'vitest';
import { valueAt } from '../../core/scaling';
import type { CharacterBuild, CharacterKit, EnemyDef, Path, UnitState } from '../../core/types';
import { Battle } from '../../engine/battle';
import type { TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { bronya } from '../characters/bronya';
import { gallagher } from '../characters/gallagher';
import { inSealform, rappa, rappaCharge, rappaInk } from '../characters/rappa';
import { V2_6_CHARACTERS } from '../characters/v2-6';
import { CHARACTERS, PLANAR_SETS, RELIC_SETS } from '../index';
import { ALL_LIGHT_CONES, LIGHT_CONES } from '../lightcones';
import { dreamsMontage, ninjaRecordSoundHunt, ninjutsuInscriptionDazzlingEvilbreaker } from '../lightcones';
import { sacerdosRelivedOrdeal, scholarLostInErudition } from '../relics/cavern';

const NO_TRACES = { a2: false, a4: false, a6: false };
const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), technique: false, ...extra });
const bigDummy = (o: Partial<EnemyDef> = {}) => dummyEnemy({ id: 'dummy', rank: 'elite', baseStats: { hp: 1e9, atk: 500, spd: 100 }, ...o });
const sleepy = (o: Partial<EnemyDef> = {}) => bigDummy({ baseStats: { hp: 1e9, atk: 500, spd: 1 }, ...o });
type Internals = { castQueuedUlt(u: UnitState): void; resolveQueue(): void; takeTurn(u: UnitState, extra: boolean): void; performAbility(u: UnitState, slot: string, t: UnitState | undefined, kind: string): void };
const internals = (b: Battle) => b as unknown as Internals;
const castUlt = (b: Battle, u: UnitState) => {
  u.energy = b.maxEnergy(u);
  internals(b).castQueuedUlt(u);
  internals(b).resolveQueue();
};
const noUlts = (b: Battle, fn: () => void) => {
  const allies = b.units.filter((u) => u.side === 'ally' && u.kind === 'character');
  const kept = allies.map((u) => u.energy);
  for (const u of allies) u.energy = 0;
  fn();
  allies.forEach((u, i) => (u.energy = Math.min(b.maxEnergy(u), kept[i]! + u.energy)));
};
const turn = (b: Battle, u: UnitState) =>
  noUlts(b, () => {
    internals(b).takeTurn(u, false);
    internals(b).resolveQueue();
  });
const use = (b: Battle, u: UnitState, slot: string, target?: UnitState) =>
  noUlts(b, () => {
    internals(b).performAbility(u, slot, target, 'turn');
    internals(b).resolveQueue();
  });
const fillerKit = (id: string, o: { spd?: number; path?: Path } = {}): CharacterKit => ({
  ...simpleKit({ id, spd: o.spd ?? 1, path: o.path }),
  policy: { chooseAction: () => ({ slot: 'basic' as const }), wantsUlt: () => false },
});
const filler = (id: string, o: { spd?: number; path?: Path } = {}, extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: fillerKit(id, o), build: build(id, extra) });

function setup(team: TeamMemberInput[], enemies: { def: EnemyDef; id?: string }[], seed?: number): { b: Battle; units: UnitState[]; foes: UnitState[] } {
  const b = new Battle({ maxAv: 1000, ...(seed !== undefined ? { seed } : {}) });
  const units = team.map((m) => b.addCharacter(m));
  const foes = enemies.map((e) => b.addEnemy(e));
  b.start(team);
  return { b, units, foes };
}
const three = (o: Partial<EnemyDef> = {}) => [{ def: sleepy(o), id: 'l' }, { def: sleepy(o), id: 'm' }, { def: sleepy(o), id: 'r' }];
const rp = (extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: rappa, build: build('rappa', extra) });
/** The kit context of a character, for the exported state readers. */
const ctxOf = (b: Battle, u: UnitState) => (b as unknown as { internal: Map<string, { ctx?: never }> }).internal.get(u.id)!.ctx!;
const lost = (u: UnitState) => u.maxToughness - u.toughness;

describe('HSR 2.6 catalogue', () => {
  it('registers Rappa (no EX Eidolon) with her signature cone', () => {
    expect(V2_6_CHARACTERS.map((k) => k.id)).toEqual(['rappa']);
    expect(CHARACTERS.rappa).toBe(rappa);
    expect(rappa.meta.releasedIn).toBe('2.6');
    expect(rappa.exEidolon).toBeUndefined();
    expect(LIGHT_CONES[rappa.signatureLightCone!]?.name).toBe('Ninjutsu Inscription: Dazzling Evilbreaker');
  });

  it('has the three 2.6 light cones and the two 2.6 cavern sets', () => {
    expect(ALL_LIGHT_CONES.filter((l) => l.meta.releasedIn === '2.6').map((l) => l.id).sort()).toEqual(['dreams-montage', 'ninja-record-sound-hunt', 'ninjutsu-inscription-dazzling-evilbreaker']);
    const sets = [...Object.values(RELIC_SETS), ...Object.values(PLANAR_SETS)].filter((s) => s.meta.releasedIn === '2.6');
    expect(sets.map((s) => s.id).sort()).toEqual(['sacerdos-relived-ordeal', 'scholar-lost-in-erudition']);
    expect(dreamsMontage.path).toBe('abundance');
    expect(ninjaRecordSoundHunt.path).toBe('destruction');
  });

  it('level tables match nanoka.cc (all 302 values checked when written; spot checks here)', () => {
    const ab = rappa.abilities;
    expect(valueAt(ab.skill.params.dmg!, 12)).toBeCloseTo(1.32);
    expect(valueAt(ab.ult.params.be!, 12)).toBeCloseTo(0.34);
    expect(valueAt(ab.enhancedBasic!.params.dmg!, 7)).toBeCloseTo(1.08);
    expect(valueAt(ab.enhancedBasic!.params.adj!, 7)).toBeCloseTo(0.54);
    expect(valueAt(ab.talent!.params.dmg!, 12)).toBeCloseTo(0.66);
    expect(valueAt(ab.talent!.params.perCharge!, 12)).toBeCloseTo(0.55);
    expect(rappa.baseStats.atk).toBeCloseTo(717.948);
  });

  it('Rappa fights 300 AV without errors (E0, E6, Technique)', () => {
    for (const [eidolon, technique] of [[0, false], [6, false], [0, true], [6, true]] as const) {
      const b = new Battle({ maxAv: 300 });
      b.addCharacter({ kit: rappa, build: { ...simpleBuild('rappa'), eidolon, technique } });
      b.addCharacter({ kit: bronya, build: simpleBuild('bronya') });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 20_000, atk: 900, spd: 90 }, toughness: 20, weaknesses: ['fire'], attackPattern: { single: 1, aoe: 1 } }), id: 'mob1', respawn: true });
      b.addEnemy({ def: bigDummy({ baseStats: { hp: 1e9, atk: 900, spd: 100 }, toughness: 160, weaknesses: ['imaginary'], attackPattern: { single: 1, blast: 1 } }) });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 20_000, atk: 900, spd: 90 }, toughness: 20, weaknesses: ['wind'] }), id: 'mob2', respawn: true });
      expect(() => b.run()).not.toThrow();
    }
  });
});

describe('engine additions (2.6)', () => {
  it('queueExtraTurn front: the extra turn plays before entries already waiting', () => {
    const { b, units } = setup([filler('a'), filler('c')], [{ def: sleepy() }]);
    const order: string[] = [];
    b.on('extraTurnStart', ({ unit }) => order.push(`extra:${unit.id}`));
    b.on('beforeAction', ({ kind, unit }) => {
      if (kind === 'followUp') order.push(`fua:${unit.id}`);
    });
    b.queueFollowUp(units[0]!, { label: 'FUA', tags: [], run: () => {} });
    b.queueExtraTurn(units[1]!, { label: 'ET', front: true });
    internals(b).resolveQueue();
    expect(order).toEqual([`extra:${units[1]!.id}`, `fua:${units[0]!.id}`]);
  });

  it('Break DMG with reduceToughness reduces Toughness (and can Break); without it, none', () => {
    const { b, units, foes } = setup([filler('a')], [{ def: sleepy({ toughness: 15 }), id: 'x' }, { def: sleepy({ toughness: 15 }), id: 'y' }]);
    const req = { source: units[0]!, label: 'test', tags: ['break' as const], element: 'imaginary' as const, scaling: 'atk' as const, multiplier: 1, toughness: 10, ignoreWeakness: true };
    b.dealDamage({ ...req, target: foes[0]! });
    expect(lost(foes[0]!)).toBe(0);
    b.dealDamage({ ...req, target: foes[1]!, reduceToughness: true });
    expect(lost(foes[1]!)).toBeCloseTo(10);
    const r = b.dealDamage({ ...req, target: foes[1]!, reduceToughness: true });
    expect(r.causedBreak).toBe(true);
    expect(foes[1]!.broken).toBe(true);
  });

  it('ActionInfo.targetType tells which kind of target the ability had', () => {
    const { b, units } = setup([{ kit: bronya, build: build('bronya') }, filler('x')], [{ def: sleepy() }]);
    const seen: (string | undefined)[] = [];
    b.on('afterAction', ({ targetType }) => seen.push(targetType));
    use(b, units[0]!, 'skill', units[1]!);
    use(b, units[0]!, 'basic', b.units.find((u) => u.side === 'enemy'));
    expect(seen).toEqual(['singleAlly', 'singleEnemy']);
  });
});

describe('Rappa', () => {
  it('Ultimate: Sealform, extra turn right away (Enhanced Basic ATK), 3 Chroma Ink; Skill and Ultimate locked; ends after 3', () => {
    const { b, units, foes } = setup([rp({ traces: NO_TRACES }), filler('f')], three({ weaknesses: ['imaginary'] }));
    const r = units[0]!;
    const ctx = ctxOf(b, r);
    const labels: string[] = [];
    b.on('beforeAction', ({ unit, label }) => unit === r && labels.push(label));
    castUlt(b, r);
    expect(labels).toEqual(['Rappa Nindō Supreme: Aishiteru', 'Rappa Ningu: Demonbane Petalblade']);
    expect(inSealform(r)).toBe(true);
    expect(rappaInk(ctx)).toBe(2);
    expect(rappa.abilities.skill.canUse!(ctx)).toBe(false);
    expect(rappa.abilities.ult.canUse!(ctx)).toBe(false);
    expect(rappa.abilities.basic.canUse!(ctx)).toBe(false);
    expect(b.getStat(r, 'breakEfficiency')).toBeCloseTo(0.5);
    const sp = b.sp;
    turn(b, r);
    expect(b.sp).toBe(sp); // Enhanced Basic ATK recovers no Skill Point
    turn(b, r);
    expect(inSealform(r)).toBe(false);
    expect(rappaInk(ctx)).toBe(0);
    expect(labels.filter((l) => l.includes('Petalblade'))).toHaveLength(3);
    expect(foes.every((f) => f.alive)).toBe(true);
  });

  it('the Ultimate extra turn cuts ahead of a follow-up already waiting', () => {
    const { b, units } = setup([rp({ traces: NO_TRACES }), filler('f')], three({ weaknesses: ['imaginary'] }));
    const r = units[0]!;
    const order: string[] = [];
    b.on('beforeAction', ({ unit, kind, slot }) => order.push(`${unit.id}:${kind}:${slot ?? ''}`));
    b.queueFollowUp(units[1]!, { label: 'FUA', tags: [], run: () => {} });
    castUlt(b, r);
    expect(order).toEqual([`${r.id}:ult:ult`, `${r.id}:extraTurn:enhancedBasic`, `${units[1]!.id}:followUp:`]);
  });

  it('Enhanced Basic ATK Toughness: 10/10/5 main, 5/5/5 adjacent, x0.5 without Imaginary Weakness; Talent 2 (+1 per Charge); Sealform Break Efficiency +50%', () => {
    const weak = setup([rp({ traces: NO_TRACES })], three({ weaknesses: ['imaginary'] }));
    castUlt(weak.b, weak.units[0]!);
    // The extra turn aims at the auto-battle target, the left enemy: the middle one is its only neighbour.
    const [l, m, r] = weak.foes;
    expect(lost(l!)).toBeCloseTo((10 + 10 + 5 + 2) * 1.5);
    expect(lost(m!)).toBeCloseTo((5 + 5 + 5 + 2) * 1.5);
    expect(lost(r!)).toBeCloseTo((5 + 2) * 1.5);
    const resist = setup([rp({ traces: NO_TRACES })], three({ weaknesses: ['fire'] }));
    castUlt(resist.b, resist.units[0]!);
    expect(lost(resist.foes[0]!)).toBeCloseTo((25 * 0.5 + 2) * 1.5);
    expect(lost(resist.foes[1]!)).toBeCloseTo((15 * 0.5 + 2) * 1.5);
    // E2: +50% on the main target for hits 1 and 2.
    const e2 = setup([rp({ traces: NO_TRACES, eidolon: 2 })], three({ weaknesses: ['imaginary'] }));
    castUlt(e2.b, e2.units[0]!);
    expect(lost(e2.foes[0]!)).toBeCloseTo((15 + 15 + 5 + 2) * 1.5);
    expect(lost(e2.foes[1]!)).toBeCloseTo((5 + 5 + 5 + 2) * 1.5);
  });

  it('Talent: +1 Charge per Weakness Break by anyone; A2 +1 more and 10 Energy on elites; the 3rd hit spends all Charge for a bigger Break DMG hit', () => {
    const { b, units, foes } = setup([rp({ traces: { a2: true, a4: false, a6: false } }), filler('f', {}, {})], [
      { def: dummyEnemy({ id: 'n1', baseStats: { hp: 1e9, atk: 1, spd: 1 }, toughness: 10, weaknesses: ['quantum'] }) },
      { def: sleepy({ toughness: 10, weaknesses: ['quantum'] }), id: 'e1' },
      { def: dummyEnemy({ id: 'n2', baseStats: { hp: 1e9, atk: 1, spd: 1 }, toughness: 10, weaknesses: ['quantum'] }) },
    ]);
    const r = units[0]!;
    const ctx = ctxOf(b, r);
    const energy = r.energy;
    use(b, units[1]!, 'basic', foes[0]); // a teammate breaks a normal enemy: +1
    expect(rappaCharge(ctx)).toBe(1);
    use(b, units[1]!, 'basic', foes[1]); // an elite: +2 and 10 Energy
    expect(rappaCharge(ctx)).toBe(3);
    expect(r.energy - energy).toBeCloseTo(10);
    const breaks: { mult: number; tough: number }[] = [];
    b.on('afterHit', ({ result }) => {
      if (result.request.label === 'Rappa Ninja Tech: Endurance Gauge') breaks.push({ mult: result.request.multiplier, tough: result.request.toughness ?? 0 });
    });
    castUlt(b, r);
    expect(breaks).toHaveLength(3);
    expect(breaks[0]!.mult).toBeCloseTo(0.6 + 0.5 * 3);
    expect(breaks[0]!.tough).toBeCloseTo(2 + 3);
    // Charge was spent before the Talent hit; the right enemy, Broken by that hit, already gave 1 back.
    expect(foes[2]!.broken).toBe(true);
    expect(rappaCharge(ctx)).toBe(1);
  });

  it('A4 Sea Echo: every Enhanced Basic ATK hit and the Talent hit on a Broken enemy deals its own 60% Super Break', () => {
    const { b, units, foes } = setup([rp({ traces: { a2: false, a4: true, a6: false } })], three({ weaknesses: ['imaginary'], toughness: 10 }));
    const r = units[0]!;
    use(b, r, 'skill'); // breaks all three (10 Toughness each)
    expect(foes.every((f) => f.broken)).toBe(true);
    const supers: { target: string; tough: number; mult: number }[] = [];
    b.on('afterHit', ({ result }) => {
      if (result.request.tags.includes('superBreak')) supers.push({ target: result.request.target.id, tough: result.request.toughness ?? 0, mult: result.request.multiplier });
    });
    castUlt(b, r);
    // Main (left): hits 1-3 + Talent; its neighbour (middle): same; right: hit 3 + Talent.
    expect(supers.filter((s) => s.target === foes[0]!.id)).toHaveLength(4);
    expect(supers.filter((s) => s.target === foes[1]!.id)).toHaveLength(4);
    expect(supers.filter((s) => s.target === foes[2]!.id)).toHaveLength(2);
    expect(supers).toHaveLength(10);
    expect(supers[0]!.mult).toBeCloseTo(0.6);
    expect(supers[0]!.tough).toBeCloseTo(15); // 10 x 1.5 Break Efficiency
  });

  it('A4 Sea Echo: nothing outside Sealform or on unbroken enemies', () => {
    const { b, units } = setup([rp({ traces: { a2: false, a4: true, a6: false } })], three({ weaknesses: ['imaginary'] }));
    let n = 0;
    b.on('afterHit', ({ result }) => {
      if (result.request.tags.includes('superBreak')) n++;
    });
    castUlt(b, units[0]!);
    use(b, units[0]!, 'enhancedBasic');
    expect(n).toBe(0);
  });

  it('A6 Withered Leaf: Break DMG taken +2%, +1% per full 100 ATK above 2400 (max +8%), conversion ATK left out', () => {
    const mk = (atkFlat: number) => setup([rp({ traces: { a2: false, a4: false, a6: true }, relicStats: { atkFlat } })], [{ def: sleepy({ toughness: 10, weaknesses: ['imaginary'] }) }]);
    const leaf = (b: Battle, f: UnitState) => b.getBuff(f, 'rappa.witheredLeaf')!.def.modifiers![0]!.value as number;
    const low = mk(0);
    use(low.b, low.units[0]!, 'skill');
    expect(leaf(low.b, low.foes[0]!)).toBeCloseTo(0.02);
    const own = 717.948 * 1.28;
    const mid = mk(2400 - own + 530); // 530 above 2400 -> +5%
    mid.b.addBuff(mid.units[0]!, { id: 'x.robin', name: 'conv', kind: 'buff', modifiers: [{ stat: 'atkFlat', value: 1000, conversion: true }] }, { source: mid.units[0]! });
    use(mid.b, mid.units[0]!, 'skill');
    expect(leaf(mid.b, mid.foes[0]!)).toBeCloseTo(0.07);
    const high = mk(5000);
    use(high.b, high.units[0]!, 'skill');
    expect(leaf(high.b, high.foes[0]!)).toBeCloseTo(0.1);
    expect(high.b.getBuff(high.foes[0]!, 'rappa.witheredLeaf')!.def.dispellable).toBe(false);
  });

  it('E1 +20 Energy when Sealform ends and DEF ignore inside it; E4 team SPD +12% in Sealform; E6 starts with 5 Charge (max 15) and +5 after hit 3', () => {
    const { b, units } = setup([rp({ traces: NO_TRACES, eidolon: 6 }), filler('f', { spd: 100 })], three({ weaknesses: ['imaginary'] }));
    const r = units[0]!;
    const ctx = ctxOf(b, r);
    expect(rappaCharge(ctx)).toBe(5);
    const spd = b.total(units[1]!, 'spd');
    castUlt(b, r);
    expect(b.total(units[1]!, 'spd')).toBeCloseTo(spd * 1.12);
    expect(b.getStat(r, 'defIgnore')).toBeCloseTo(0.15);
    expect(rappaCharge(ctx)).toBe(5); // spent 5 on the Talent hit, then +5
    turn(b, r);
    const before = r.energy;
    turn(b, r);
    expect(inSealform(r)).toBe(false);
    expect(r.energy - before).toBeCloseTo(20 + 20); // Enhanced Basic ATK 20 + E1 20
    expect(b.total(units[1]!, 'spd')).toBeCloseTo(spd);
  });

  it('Technique (lee 2026-12-20): every enemy takes 30 Toughness regardless of Weakness + 200% Break DMG and splashes 180% Break DMG on its neighbours; 10 Energy', () => {
    const hits: { target: string; mult: number }[] = [];
    const run = (technique: boolean) => {
      const b = new Battle({ maxAv: 1000 });
      const team = [{ kit: rappa, build: { ...build('rappa', { traces: NO_TRACES }), technique } }];
      const r = b.addCharacter(team[0]!);
      const foes = three({ toughness: 40, weaknesses: ['fire'] }).map((e) => b.addEnemy(e));
      if (technique) {
        b.on('afterHit', ({ result }) => {
          if (result.request.tags.includes('technique')) hits.push({ target: result.request.target.id, mult: result.request.multiplier });
        });
      }
      b.start(team);
      return { r, foes };
    };
    const off = run(false);
    const on = run(true);
    expect(on.foes.every((f) => lost(f) === 30)).toBe(true);
    const of = (id: string, mult: number) => hits.filter((h) => h.target === id && h.mult === mult).length;
    expect([of('l', 2), of('m', 2), of('r', 2)]).toEqual([1, 1, 1]);
    expect([of('l', 1.8), of('m', 1.8), of('r', 1.8)]).toEqual([1, 2, 1]);
    expect(hits).toHaveLength(7);
    expect(on.r.energy - off.r.energy).toBeCloseTo(10);
  });

  it('Technique (lee 2026-12-23): nothing of it happens when a teammate starts the fight', () => {
    const run = (technique: boolean) => {
      const b = new Battle({ maxAv: 1000 });
      const opener = { kit: { ...gallagher, setup: () => undefined }, build: { ...build('gallagher', { traces: NO_TRACES }), technique: true } };
      const team = [opener, { kit: rappa, build: { ...build('rappa', { traces: NO_TRACES }), technique } }];
      const [, r] = team.map((m) => b.addCharacter(m));
      const foes = three({ toughness: 40, weaknesses: ['ice'] }).map((e) => b.addEnemy(e));
      b.start(team);
      return { energy: r!.energy, toughness: foes.map((f) => f.toughness), hits: b.log.filter((e) => e.type === 'damage' && e.label.includes('Ninja Dash')).length };
    };
    expect(run(true)).toEqual(run(false));
  });

  it('default policy: Skill with Skill Points, Basic ATK without; Enhanced Basic ATK in Sealform; Ultimate only outside it', () => {
    const { b, units } = setup([rp()], three({ weaknesses: ['imaginary'] }));
    const r = units[0]!;
    const ctx = ctxOf(b, r);
    expect(rappa.policy!.chooseAction(ctx).slot).toBe(b.sp > 0 ? 'skill' : 'basic');
    castUlt(b, r);
    expect(rappa.policy!.chooseAction(ctx).slot).toBe('enhancedBasic');
    expect(rappa.policy!.wantsUlt!(ctx)).toBe(false);
  });
});

describe('2.6 light cones', () => {
  it('Ninjutsu Inscription: Break Effect +60%, 30 Energy at the start, Advance 50% after 2 Basic ATKs following the Ultimate', () => {
    const lc = ninjutsuInscriptionDazzlingEvilbreaker;
    const wear = (on: boolean): TeamMemberInput => ({ kit: rappa, build: { ...build('rappa', { traces: NO_TRACES }), ...(on ? { lightCone: { id: lc.id, superimposition: 1 } } : {}) }, ...(on ? { lightCone: lc } : {}) });
    const off = setup([wear(false)], three({ weaknesses: ['imaginary'] }));
    const on = setup([wear(true)], three({ weaknesses: ['imaginary'] }));
    expect(on.units[0]!.energy - off.units[0]!.energy).toBeCloseTo(30);
    expect(on.b.getStat(on.units[0]!, 'breakEffect') - off.b.getStat(off.units[0]!, 'breakEffect')).toBeCloseTo(0.6);
    const r = on.units[0]!;
    const adv: number[] = [];
    on.b.on('actionAdvanced', ({ unit, pct }) => unit === r && adv.push(pct));
    use(on.b, r, 'basic'); // no Raiton yet
    expect(adv).toEqual([]);
    castUlt(on.b, r); // Ultimate + extra-turn Enhanced Basic ATK (1)
    expect(adv).toEqual([]);
    turn(on.b, r); // 2nd Basic ATK -> Advance 50%
    expect(adv).toEqual([0.5]);
    expect(on.b.getBuff(r, 'lc.raiton')).toBeUndefined();
  });

  it("Ninja Record: Sound Hunt: Max HP +12%; losing or restoring HP gives CRIT DMG +18% for 2 turns, once per the wearer's turn", () => {
    const lc = ninjaRecordSoundHunt;
    const m: TeamMemberInput = { kit: fillerKit('d', { path: 'destruction' }), build: { ...build('d'), lightCone: { id: lc.id, superimposition: 1 } }, lightCone: lc };
    const { b, units } = setup([m, filler('h')], [{ def: sleepy() }]);
    const d = units[0]!;
    expect(b.getStat(d, 'hpPct')).toBeCloseTo(0.12);
    b.consumeHp(d, 10, 'cost', d);
    expect(b.getBuff(d, 'lc.ninjaRecord')).toBeDefined();
    b.removeBuff(d, 'lc.ninjaRecord');
    b.heal(units[1]!, d, 100, 'heal');
    expect(b.getBuff(d, 'lc.ninjaRecord')).toBeUndefined(); // already used this turn
    turn(b, d);
    b.heal(units[1]!, d, 100, 'heal');
    expect(b.getStat(d, 'critDmg') - 0.5).toBeCloseTo(0.18);
  });

  it("Dream's Montage: SPD +8%; 3 Energy after attacking a Broken enemy, up to 2 times per the wearer's turn", () => {
    const lc = dreamsMontage;
    const m: TeamMemberInput = { kit: fillerKit('a', { path: 'abundance' }), build: { ...build('a'), lightCone: { id: lc.id, superimposition: 1 } }, lightCone: lc };
    const { b, units, foes } = setup([m], [{ def: sleepy() }]);
    const a = units[0]!;
    expect(b.getStat(a, 'spdPct')).toBeCloseTo(0.08);
    const gain = () => {
      a.energy = 0;
      const e = a.energy;
      use(b, a, 'basic', foes[0]);
      return a.energy - e;
    };
    expect(gain()).toBeCloseTo(20); // not Broken
    foes[0]!.broken = true;
    expect(gain()).toBeCloseTo(23);
    expect(gain()).toBeCloseTo(23);
    expect(gain()).toBeCloseTo(20); // 2 per turn used
    a.energy = 0;
    turn(b, a);
    expect(a.energy).toBeCloseTo(23);
  });
});

describe('2.6 relic sets', () => {
  it("Sacerdos' Relived Ordeal: SPD +6%; Skill / Ultimate on ONE ally gives that ally CRIT DMG +18% for 2 turns, up to 2 stacks per wearer", () => {
    const set = { relicSets: [{ id: sacerdosRelivedOrdeal.id, pieces: 4 as const }] };
    const { b, units } = setup([{ kit: bronya, build: build('bronya', set), relicSets: [sacerdosRelivedOrdeal] }, filler('x'), filler('y')], [{ def: sleepy() }]);
    const [br, x, y] = units;
    const sac = (u: UnitState) => b.getBuff(u, `relic.sacerdos.${br!.id}`);
    expect(b.getStat(br!, 'spdPct')).toBeCloseTo(0.06);
    use(b, br!, 'skill', x);
    expect(sac(x!)?.stacks).toBe(1);
    use(b, br!, 'skill', x);
    use(b, br!, 'skill', x);
    expect(sac(x!)?.stacks).toBe(2);
    castUlt(b, br!); // Bronya's Ultimate hits all allies: not "one ally"
    expect(sac(y!)).toBeUndefined();
    use(b, br!, 'basic', b.units.find((u) => u.side === 'enemy'));
    expect(sac(br!)).toBeUndefined();
  });

  it("Sacerdos' Relived Ordeal: two wearers stack up to 4 on the same ally (lee 2026-12-20)", () => {
    const set = { relicSets: [{ id: sacerdosRelivedOrdeal.id, pieces: 4 as const }] };
    const wearer = (id: string): TeamMemberInput => ({ kit: { ...bronya, id }, build: build(id, set), relicSets: [sacerdosRelivedOrdeal] });
    const { b, units } = setup([wearer('b1'), wearer('b2'), filler('x')], [{ def: sleepy() }]);
    const [b1, b2, x] = units;
    const cd = b.getStat(x!, 'critDmg');
    for (let i = 0; i < 3; i++) {
      use(b, b1!, 'skill', x);
      use(b, b2!, 'skill', x);
    }
    expect(b.getStat(x!, 'critDmg') - cd).toBeCloseTo(0.72);
  });

  it('Scholar Lost in Erudition: CRIT Rate +8%; Skill and Ultimate DMG +20%; the next Skill after an Ultimate +25% more', () => {
    const set = { relicSets: [{ id: scholarLostInErudition.id, pieces: 4 as const }] };
    const kit: CharacterKit = { ...simpleKit({ id: 's', spd: 1, path: 'erudition' }), policy: { chooseAction: () => ({ slot: 'basic' as const }), wantsUlt: () => true } };
    const { b, units, foes } = setup([{ kit, build: build('s', set), relicSets: [scholarLostInErudition] }], [{ def: sleepy() }]);
    const s = units[0]!;
    const boost = (tags: ('skill' | 'ult' | 'basic')[]) => b.getStat(s, 'dmgBoost', { attacker: s, target: foes[0]!, tags, element: 'quantum' });
    expect(b.getStat(s, 'critRate') - 0.05).toBeCloseTo(0.08);
    expect(boost(['skill'])).toBeCloseTo(0.2);
    expect(boost(['ult'])).toBeCloseTo(0.2);
    expect(boost(['basic'])).toBeCloseTo(0);
    castUlt(b, s);
    expect(boost(['skill'])).toBeCloseTo(0.45);
    use(b, s, 'basic', foes[0]);
    expect(boost(['skill'])).toBeCloseTo(0.45);
    use(b, s, 'skill', foes[0]);
    expect(boost(['skill'])).toBeCloseTo(0.2);
  });
});
