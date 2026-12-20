/**
 * HSR 2.7 content: Sunday, Fugue, the 2.7 light cones (A Grounded Ascent, Long Road Leads Home; 2.7 has no
 * relic sets) and the engine additions they needed (a second Toughness bar for Cloudflame Luster,
 * Toughness damage against enemies without the Weakness, DamageRequest.bySummon).
 */
import { describe, expect, it } from 'vitest';
import { valueAt } from '../../core/scaling';
import type { CharacterBuild, CharacterKit, DamageLogEntry, EnemyDef, Path, UnitState } from '../../core/types';
import { Battle } from '../../engine/battle';
import type { TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { firefly } from '../characters/firefly';
import { CLOUDFLAME, fugue, hasFoxianPrayer, inTorridScorch } from '../characters/fugue';
import { jingYuan } from '../characters/jingyuan';
import { topaz } from '../characters/topaz';
import { trailblazerHarmony } from '../characters/trailblazer-harmony';
import { beatifiedHolder, sunday, summonsOf } from '../characters/sunday';
import { V2_7_CHARACTERS } from '../characters/v2-7';
import { CHARACTERS, PLANAR_SETS, RELIC_SETS } from '../index';
import { ALL_LIGHT_CONES, LIGHT_CONES, aGroundedAscent, hymnId, longRoadLeadsHome } from '../lightcones';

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
const fillerKit = (id: string, o: { spd?: number; path?: Path; element?: CharacterKit['element'] } = {}): CharacterKit => ({
  ...simpleKit({ id, spd: o.spd ?? 1, path: o.path, element: o.element }),
  policy: { chooseAction: () => ({ slot: 'basic' as const }), wantsUlt: () => false },
});
const filler = (id: string, o: { spd?: number; path?: Path; element?: CharacterKit['element'] } = {}, extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({
  kit: fillerKit(id, o),
  build: build(id, extra),
});

function setup(team: TeamMemberInput[], enemies: { def: EnemyDef; id?: string }[], seed?: number): { b: Battle; units: UnitState[]; foes: UnitState[] } {
  const b = new Battle({ maxAv: 1000, ...(seed !== undefined ? { seed } : {}) });
  const units = team.map((m) => b.addCharacter(m));
  const foes = enemies.map((e) => b.addEnemy(e));
  b.start(team);
  return { b, units, foes };
}
const three = (o: Partial<EnemyDef> = {}) => [{ def: sleepy(o), id: 'l' }, { def: sleepy(o), id: 'm' }, { def: sleepy(o), id: 'r' }];
const fg = (extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: fugue, build: build('fugue', extra) });
const sd = (extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: sunday, build: build('sunday', extra) });
const ctxOf = (b: Battle, u: UnitState) => (b as unknown as { internal: Map<string, { ctx?: never }> }).internal.get(u.id)!.ctx!;
const lost = (u: UnitState) => u.maxToughness - u.toughness;
const avUntil = (b: Battle, u: UnitState) => (b as unknown as { timeline: { avUntilTurn(id: string): number } }).timeline.avUntilTurn(u.id);
const hitReq = (source: UnitState, target: UnitState, o: Record<string, unknown> = {}) => ({
  source, target, label: 'test', tags: ['basic' as const], element: (source.element ?? 'quantum') as 'quantum', scaling: 'atk' as const, multiplier: 1, toughness: 10, ...o,
});

describe('HSR 2.7 catalogue', () => {
  it('registers Sunday and Fugue (no EX Eidolon) with their signature cones', () => {
    expect(V2_7_CHARACTERS.map((k) => k.id)).toEqual(['sunday', 'fugue']);
    expect(CHARACTERS.sunday).toBe(sunday);
    expect(CHARACTERS.fugue).toBe(fugue);
    for (const k of V2_7_CHARACTERS) {
      expect(k.meta.releasedIn).toBe('2.7');
      expect(k.exEidolon).toBeUndefined();
    }
    expect(LIGHT_CONES[sunday.signatureLightCone!]?.name).toBe('A Grounded Ascent');
    expect(LIGHT_CONES[fugue.signatureLightCone!]?.name).toBe('Long Road Leads Home');
  });

  it('has the two 2.7 light cones and no 2.7 relic sets', () => {
    expect(ALL_LIGHT_CONES.filter((l) => l.meta.releasedIn === '2.7').map((l) => l.id).sort()).toEqual(['a-grounded-ascent', 'long-road-leads-home']);
    const sets = [...Object.values(RELIC_SETS), ...Object.values(PLANAR_SETS)].filter((s) => s.meta.releasedIn === '2.7');
    expect(sets).toHaveLength(0);
    expect(aGroundedAscent.path).toBe('harmony');
    expect(longRoadLeadsHome.path).toBe('nihility');
    expect(aGroundedAscent.baseStats).toEqual({ hp: 1164.24, atk: 476.28, def: 529.2 });
    expect(longRoadLeadsHome.baseStats).toEqual({ hp: 952.56, atk: 476.28, def: 661.5 });
  });

  it('level tables match nanoka.cc (all values checked when written; spot checks here)', () => {
    const s = sunday.abilities;
    expect(valueAt(s.skill.params.dmg!, 12)).toBeCloseTo(0.33);
    expect(valueAt(s.skill.params.summonDmg!, 12)).toBeCloseTo(0.55);
    expect(valueAt(s.ult.params.cdPct!, 12)).toBeCloseTo(0.336);
    expect(valueAt(s.ult.params.cdFlat!, 12)).toBeCloseTo(0.128);
    expect(valueAt(s.talent!.params.cr!, 12)).toBeCloseTo(0.22);
    expect(valueAt(s.basic.params.dmg!, 7)).toBeCloseTo(1.1);
    const f = fugue.abilities;
    expect(valueAt(f.skill.params.be!, 12)).toBeCloseTo(0.33);
    expect(valueAt(f.skill.params.defDown!, 12)).toBeCloseTo(0.2);
    expect(valueAt(f.ult.params.dmg!, 12)).toBeCloseTo(2.2);
    expect(valueAt(f.talent!.params.superBreak!, 12)).toBeCloseTo(1.1);
    expect(valueAt(f.enhancedBasic!.params.adj!, 7)).toBeCloseTo(0.55);
    expect(sunday.baseStats).toEqual({ hp: 1241.856, atk: 640.332, def: 533.61, spd: 96 });
    expect(fugue.baseStats).toEqual({ hp: 1125.432, atk: 582.12, def: 557.865, spd: 102 });
  });

  it('Sunday and Fugue fight 300 AV without errors (E0, E6, Technique)', () => {
    for (const [eidolon, technique] of [[0, false], [6, false], [0, true], [6, true]] as const) {
      const b = new Battle({ maxAv: 300 });
      b.addCharacter({ kit: sunday, build: { ...simpleBuild('sunday'), eidolon, technique } });
      b.addCharacter({ kit: fugue, build: { ...simpleBuild('fugue'), eidolon, technique } });
      b.addCharacter({ kit: jingYuan, build: simpleBuild('jingyuan') });
      b.addCharacter({ kit: firefly, build: simpleBuild('firefly') });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 20_000, atk: 900, spd: 90 }, toughness: 20, weaknesses: ['fire'], attackPattern: { single: 1, aoe: 1 } }), id: 'mob1', respawn: true });
      b.addEnemy({ def: bigDummy({ baseStats: { hp: 1e9, atk: 900, spd: 100 }, toughness: 160, weaknesses: ['lightning'], attackPattern: { single: 1, blast: 1 } }) });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 20_000, atk: 900, spd: 90 }, toughness: 20, weaknesses: ['wind'] }), id: 'mob2', respawn: true });
      expect(() => b.run()).not.toThrow();
    }
  });
});

describe('engine additions (2.7)', () => {
  it('weaknessIgnoreToughness: Toughness on enemies without the Weakness at that fraction; not on hits that already ignore Weakness', () => {
    const { b, units, foes } = setup([filler('a', { element: 'quantum' })], [{ def: sleepy({ toughness: 100, weaknesses: ['fire'] }), id: 'x' }]);
    const a = units[0]!;
    const x = foes[0]!;
    b.dealDamage(hitReq(a, x));
    expect(lost(x)).toBe(0);
    b.addBuff(a, { id: 't', name: 't', kind: 'buff', modifiers: [{ stat: 'weaknessIgnoreToughness', value: 0.5 }, { stat: 'breakEfficiency', value: 0.5 }] }, { source: a });
    b.dealDamage(hitReq(a, x));
    expect(lost(x)).toBeCloseTo(10 * 0.5 * 1.5);
    // A hit that ignores Weakness itself keeps its own amount (no stacking).
    b.dealDamage(hitReq(a, x, { ignoreWeakness: true }));
    expect(lost(x)).toBeCloseTo(7.5 + 15);
    // Break DMG never uses it.
    b.dealDamage(hitReq(a, x, { tags: ['break'] }));
    expect(lost(x)).toBeCloseTo(22.5);
  });

  it('extra Toughness bar: reduced only while Broken, by any element at 100%; at 0 a real Weakness Break; refills on recovery', () => {
    const { b, units, foes } = setup([filler('a', { element: 'fire' }), filler('q', { element: 'quantum' })], [{ def: sleepy({ toughness: 20, weaknesses: ['fire'] }), id: 'x' }]);
    const [a, q] = units as [UnitState, UnitState];
    const x = foes[0]!;
    b.setExtraToughness(x, { id: 'test.layer', name: 'Layer', amount: 8, max: 8, sourceId: a.id });
    const breaks: string[] = [];
    const depleted: string[] = [];
    const delays: number[] = [];
    b.on('weaknessBreak', ({ target }) => breaks.push(target.id));
    b.on('extraToughnessDepleted', ({ target, layer }) => depleted.push(`${target.id}:${layer.id}`));
    b.on('actionDelayed', ({ pct }) => delays.push(pct));
    // 15 of 20: the layer is untouched before the Break.
    b.dealDamage(hitReq(a, x, { toughness: 15 }));
    expect(x.extraToughness!.amount).toBe(8);
    // Breaking hit: no leftover goes into the layer.
    b.dealDamage(hitReq(a, x, { toughness: 15 }));
    expect(x.broken).toBe(true);
    expect(x.extraToughness!.amount).toBe(8);
    expect(breaks).toEqual([x.id]);
    x.buffs = x.buffs.filter((bf) => bf.def.id !== 'break.burn');
    // A Quantum hit (no Quantum Weakness) reduces it at 100% and reports its Toughness for Super Break.
    const r = b.dealDamage(hitReq(q, x, { toughness: 5 }));
    expect(r.toughnessDealt).toBeCloseTo(5);
    expect(x.extraToughness!.amount).toBeCloseTo(3);
    const hp = x.hp;
    b.dealDamage(hitReq(q, x, { toughness: 5, multiplier: 0 }));
    expect(x.extraToughness!.amount).toBe(0);
    // A real Weakness Break: Break DMG, the event, 25% (+ Quantum extra) delay and the Quantum Break debuff.
    expect(breaks).toEqual([x.id, x.id]);
    expect(depleted).toEqual([`${x.id}:test.layer`]);
    expect(x.hp).toBeLessThan(hp);
    expect(delays.at(-1)).toBeGreaterThan(0.25);
    expect(x.buffs.some((bf) => bf.def.name === 'Entanglement')).toBe(true);
    // No second trigger once it is at 0.
    b.dealDamage(hitReq(a, x, { toughness: 5 }));
    expect(depleted).toHaveLength(1);
    // The enemy recovers: Toughness and the layer come back full.
    x.buffs = [];
    internals(b).takeTurn(x, false);
    expect(x.broken).toBe(false);
    expect(x.extraToughness!.amount).toBe(8);
  });

  it('the Break debuff of an extra-bar Break is rolled at 150% base chance against Effect RES', () => {
    let landed = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const { b, units, foes } = setup([filler('a', { element: 'fire' })], [{ def: sleepy({ toughness: 10, weaknesses: ['fire'], effectRes: 0.5 }), id: 'x' }], seed);
      const [a] = units as [UnitState];
      const x = foes[0]!;
      b.setExtraToughness(x, { id: 'l', name: 'L', amount: 4, max: 4, sourceId: a.id });
      b.dealDamage(hitReq(a, x, { toughness: 10 }));
      x.buffs = [];
      b.dealDamage(hitReq(a, x, { toughness: 10 }));
      if (x.buffs.some((bf) => bf.def.name === 'Burn')) landed++;
    }
    // 150% x (1 - 50%) = 75%.
    expect(landed).toBeGreaterThan(20);
    expect(landed).toBeLessThan(40);
  });

  it('bySummon: Lightning-Lord hits are marked as summon damage, Jing Yuan\'s own are not', () => {
    const { b, units } = setup([{ kit: jingYuan, build: build('jingyuan') }], [{ def: sleepy() }]);
    const jy = units[0]!;
    const ll = b.units.find((u) => u.kind === 'summon')!;
    const seen: boolean[] = [];
    b.on('afterHit', ({ result }) => seen.push(!!result.request.bySummon));
    turn(b, jy);
    const own = seen.length;
    internals(b).takeTurn(ll, false);
    expect(seen.slice(0, own).every((v) => !v)).toBe(true);
    expect(seen.slice(own).length).toBeGreaterThan(0);
    expect(seen.slice(own).every((v) => v)).toBe(true);
  });
});

describe('Fugue', () => {
  it('Skill: Torrid Scorch on her (3 of her turns), Foxian Prayer on the target only; both end together; Enhanced Basic ATK while it lasts', () => {
    const { b, units } = setup([fg({ traces: NO_TRACES }), filler('x'), filler('y')], three({ weaknesses: ['fire'] }));
    const [f, x, y] = units as [UnitState, UnitState, UnitState];
    const ctx = ctxOf(b, f);
    use(b, f, 'skill', x);
    expect(inTorridScorch(f)).toBe(true);
    expect(hasFoxianPrayer(x, f)).toBe(true);
    expect(hasFoxianPrayer(y, f)).toBe(false);
    expect(b.getStat(x, 'breakEffect')).toBeCloseTo(0.3);
    expect(b.getStat(x, 'weaknessIgnoreToughness')).toBeCloseTo(0.5);
    expect(fugue.abilities.enhancedBasic!.canUse!(ctx)).toBe(true);
    expect(fugue.abilities.basic.canUse!(ctx)).toBe(false);
    // New target: Foxian Prayer moves.
    use(b, f, 'skill', y);
    expect(hasFoxianPrayer(x, f)).toBe(false);
    expect(hasFoxianPrayer(y, f)).toBe(true);
    // Counts down at the start of her turns: 2 more turns with the Enhanced Basic ATK, gone at the 3rd.
    const slots: string[] = [];
    b.on('beforeAction', ({ unit, slot }) => unit === f && slots.push(slot!));
    b.addMaxSp(-5);
    turn(b, f);
    turn(b, f);
    expect(inTorridScorch(f)).toBe(true);
    turn(b, f);
    expect(inTorridScorch(f)).toBe(false);
    expect(hasFoxianPrayer(y, f)).toBe(false);
    expect(slots).toEqual(['enhancedBasic', 'enhancedBasic', 'basic']);
  });

  it('Enhanced Basic ATK: Blast 100% / 50%, Toughness 10 / 5, recovers 1 Skill Point', () => {
    const { b, units, foes } = setup([fg({ traces: NO_TRACES })], three({ weaknesses: ['fire'] }));
    const f = units[0]!;
    use(b, f, 'skill', f);
    const sp = b.sp;
    use(b, f, 'enhancedBasic', foes[1]);
    expect(b.sp).toBe(sp + 1);
    expect(lost(foes[1]!)).toBeCloseTo(10);
    expect(lost(foes[0]!)).toBeCloseTo(5);
    expect(lost(foes[2]!)).toBeCloseTo(5);
  });

  it('Foxian Prayer: the holder breaks enemies without the Weakness at 50%; every attack rolls her DEF Reduction on the enemies hit', () => {
    const { b, units, foes } = setup([fg({ traces: NO_TRACES }), filler('x', { element: 'quantum' })], three({ weaknesses: ['ice'] }));
    const [f, x] = units as [UnitState, UnitState];
    use(b, f, 'skill', x);
    use(b, x, 'basic', foes[1]);
    expect(lost(foes[1]!)).toBeCloseTo(5);
    expect(b.getStat(foes[1]!, 'defReduction')).toBeCloseTo(0.18);
    expect(b.getStat(foes[0]!, 'defReduction')).toBe(0);
    // Fugue's own attacks do not shred without Foxian Prayer on her, and she still needs the Weakness.
    use(b, f, 'enhancedBasic', foes[0]);
    expect(lost(foes[0]!)).toBe(0);
    expect(b.getStat(foes[0]!, 'defReduction')).toBe(0);
  });

  it('Ultimate: 200% in 5 hits (60/10/10/10/10), 20 Toughness to every enemy ignoring Weakness; E2 advances all allies 24%', () => {
    const { b, units, foes } = setup([fg({ traces: NO_TRACES, eidolon: 2 }), filler('x', { spd: 100 })], three({ weaknesses: ['quantum'] }));
    const [f, x] = units as [UnitState, UnitState];
    const ultHits: number[] = [];
    b.on('afterHit', ({ result }) => {
      if (result.request.source === f && result.request.target === foes[0]) ultHits.push(result.request.multiplier);
    });
    const before = avUntil(b, x);
    castUlt(b, f);
    for (const foe of foes) expect(lost(foe)).toBeCloseTo(20);
    expect(ultHits.map((m) => Math.round(m * 1000) / 1000)).toEqual([1.2, 0.2, 0.2, 0.2, 0.2]);
    expect(avUntil(b, x)).toBeCloseTo(before - 0.24 * 100);
  });

  it('Talent: every enemy gets Cloudflame Luster (40% of Max Toughness), and new enemies get it too', () => {
    const b = new Battle({ maxAv: 1000 });
    const team = [fg({ traces: NO_TRACES })];
    b.addCharacter(team[0]!);
    const mob = b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 1, atk: 1, spd: 1 }, toughness: 30, weaknesses: ['fire'] }), id: 'mob', respawn: true });
    b.addEnemy({ def: sleepy({ toughness: 100 }), id: 'boss' });
    b.start(team);
    expect(mob.extraToughness).toMatchObject({ id: CLOUDFLAME, amount: 12, max: 12 });
    const f = b.units.find((u) => u.defId === 'fugue')!;
    use(b, f, 'basic', mob);
    const fresh = b.units.find((u) => u.side === 'enemy' && u.alive && u.defId === 'mob')!;
    expect(fresh).not.toBe(mob);
    expect(fresh.extraToughness?.amount).toBeCloseTo(12);
  });

  it('Talent Super Break: one 100% Super Break per attack on each already Broken enemy, in the attacker\'s element', () => {
    const { b, units, foes } = setup([fg({ traces: NO_TRACES }), filler('x', { element: 'quantum' })], three({ weaknesses: ['quantum'], toughness: 10 }));
    const [, x] = units as [UnitState, UnitState];
    use(b, x, 'basic', foes[1]);
    expect(foes[1]!.broken).toBe(true);
    const sb = () => b.log.filter((l): l is DamageLogEntry => l.type === 'damage' && l.tags.includes('superBreak'));
    expect(sb()).toHaveLength(0); // the Breaking hit does not convert
    use(b, x, 'basic', foes[1]);
    expect(sb()).toHaveLength(1);
    expect(sb()[0]!.element).toBe('quantum');
    expect(sb()[0]!.sourceUnitId).toBe(x.id);
  });

  it('A2 extra 15% delay on ally Breaks; A6 teammates Break Effect +6% (+18% at 220% BE), 2 stacks; E2 3 Energy per Break', () => {
    const { b, units, foes } = setup(
      [fg({ eidolon: 2, traces: { a2: true, a4: false, a6: true } }), filler('x', { element: 'fire' })],
      [{ def: sleepy({ weaknesses: ['fire'], toughness: 10, baseStats: { hp: 1e9, atk: 500, spd: 100 } }), id: 'a' }, { def: sleepy({ weaknesses: ['fire'], toughness: 10 }), id: 'b' }],
    );
    const [f, x] = units as [UnitState, UnitState];
    const delays: number[] = [];
    b.on('actionDelayed', ({ pct, source }) => source === f && delays.push(pct));
    f.energy = 0;
    use(b, x, 'basic', foes[0]);
    expect(delays).toEqual([0.15]);
    expect(b.getStat(x, 'breakEffect')).toBeCloseTo(0.06);
    expect(b.getStat(f, 'breakEffect')).toBeCloseTo(0.24); // her minor traces only, no A6 on herself
    expect(f.energy).toBeCloseTo(3);
    b.addBuff(f, { id: 'be', name: 'be', kind: 'buff', modifiers: [{ stat: 'breakEffect', value: 2 }] }, { source: f });
    use(b, x, 'basic', foes[1]);
    expect(b.getStat(x, 'breakEffect')).toBeCloseTo(0.18 * 2);
  });

  it('A4 Break Effect +30% and 1 Skill Point after the first Skill only; E6 Foxian Prayer on every ally and her Break Efficiency +50%', () => {
    const { b, units } = setup([fg({ eidolon: 6, traces: { a2: false, a4: true, a6: false } }), filler('x'), filler('y')], three());
    const [f, x, y] = units as [UnitState, UnitState, UnitState];
    expect(b.getStat(f, 'breakEffect')).toBeCloseTo(0.24 + 0.3);
    const sp = b.sp;
    use(b, f, 'skill', x);
    expect(b.sp).toBe(sp);
    use(b, f, 'skill', x);
    expect(b.sp).toBe(sp - 1);
    expect(hasFoxianPrayer(y, f) && hasFoxianPrayer(f, f) && hasFoxianPrayer(x, f)).toBe(true);
    // E1 (included at E6): Foxian Prayer +50% Break Efficiency; E6 another +50% on Fugue.
    expect(b.getStat(x, 'breakEfficiency')).toBeCloseTo(0.5);
    expect(b.getStat(f, 'breakEfficiency')).toBeCloseTo(1.0);
    expect(b.getStat(x, 'breakDmgBoost')).toBeCloseTo(0.2);
  });

  it('Technique: 40% Action Advance and the Skill\'s DEF Reduction on every enemy for 2 turns', () => {
    const { b, units, foes } = setup([fg({ technique: true, traces: NO_TRACES })], three());
    const f = units[0]!;
    expect(avUntil(b, f)).toBeCloseTo((10000 / 116) * 0.6);
    for (const foe of foes) expect(b.getStat(foe, 'defReduction')).toBeCloseTo(0.18);
  });

  it('default policy: Skill on the teammate with the most Break Effect, then Enhanced Basic ATKs while Torrid Scorch lasts', () => {
    const { b, units } = setup([fg({ traces: NO_TRACES }), filler('x'), filler('y', {}, { relicStats: { breakEffect: 1 } })], three());
    const [f, , y] = units as [UnitState, UnitState, UnitState];
    turn(b, f);
    expect(hasFoxianPrayer(y, f)).toBe(true);
  });
});

describe('Sunday', () => {
  it('Skill: the target acts at once (and its summon, character first) with DMG +30% (+50% with a summon) and CRIT Rate +20%; Harmony targets are not advanced', () => {
    const { b, units } = setup([sd({ traces: NO_TRACES }), { kit: jingYuan, build: build('jingyuan') }, filler('h', { path: 'harmony', spd: 50 })], [{ def: sleepy() }]);
    const [s, jy, h] = units as [UnitState, UnitState, UnitState];
    const ll = summonsOf(ctxOf(b, s), jy)[0]!;
    expect(ll.kind).toBe('summon');
    const crBefore = b.getStat(jy, 'critRate');
    use(b, s, 'skill', jy);
    expect(avUntil(b, jy)).toBeCloseTo(0);
    expect(avUntil(b, ll)).toBeCloseTo(0);
    expect(b.turnOrder().slice(0, 2).map((u) => u.id)).toEqual([jy.id, ll.id]);
    expect(b.getStat(jy, 'dmgBoost')).toBeCloseTo(0.3 + 0.5);
    expect(b.getStat(jy, 'critRate') - crBefore).toBeCloseTo(0.2);
    const hBefore = avUntil(b, h);
    use(b, s, 'skill', h);
    expect(avUntil(b, h)).toBeCloseTo(hBefore);
    expect(b.getStat(h, 'dmgBoost')).toBeCloseTo(0.3);
  });

  it('Ultimate: 20% of Max Energy (A2: at least 40); The Beatified = 30% of his CRIT DMG + 12%, counts down at the start of his turns, only on his latest target', () => {
    const { b, units } = setup([sd({ traces: { a2: true, a4: false, a6: false } }), filler('x', { spd: 100 }), filler('y')], [{ def: sleepy() }]);
    const [s, x, y] = units as [UnitState, UnitState, UnitState];
    const ctx = ctxOf(b, s);
    x.energy = 0;
    const cdBefore = b.getStat(x, 'critDmg');
    const sundayCd = b.getStat(s, 'critDmg');
    castUlt(b, s);
    expect(x.energy).toBeCloseTo(40);
    expect(beatifiedHolder(ctx)).toBe(x);
    expect(b.getStat(x, 'critDmg') - cdBefore).toBeCloseTo(0.3 * sundayCd + 0.12);
    // Live: a CRIT DMG buff on Sunday raises it; a converted one (another Beatified-style buff) does not.
    b.addBuff(s, { id: 'cd', name: 'cd', kind: 'buff', modifiers: [{ stat: 'critDmg', value: 1 }] }, { source: s });
    b.addBuff(s, { id: 'conv', name: 'conv', kind: 'buff', modifiers: [{ stat: 'critDmg', value: 1, conversion: true }] }, { source: s });
    expect(b.getStat(x, 'critDmg') - cdBefore).toBeCloseTo(0.3 * (sundayCd + 1) + 0.12);
    s.buffs = s.buffs.filter((bf) => bf.def.id !== 'cd' && bf.def.id !== 'conv');
    turn(b, s);
    turn(b, s);
    expect(beatifiedHolder(ctx)).toBe(x);
    turn(b, s);
    expect(beatifiedHolder(ctx)).toBeUndefined();
    castUlt(b, s);
    s.data.skillTargetId = y.id;
    castUlt(b, s);
    expect(beatifiedHolder(ctx)).toBe(y);
    expect(x.buffs.some((bf) => bf.def.id === 'sunday.beatified')).toBe(false);
  });

  it('Skill on The Beatified recovers 1 Skill Point; E2: 2 Skill Points after the first Ultimate only, Beatified DMG +30%', () => {
    const { b, units } = setup([sd({ eidolon: 2, traces: NO_TRACES }), filler('x')], [{ def: sleepy() }]);
    const [s, x] = units as [UnitState, UnitState];
    b.gainSP(-5);
    castUlt(b, s);
    expect(b.sp).toBe(2);
    castUlt(b, s);
    expect(b.sp).toBe(2);
    expect(b.getStat(x, 'dmgBoost')).toBeCloseTo(0.3);
    use(b, s, 'skill', x);
    expect(b.sp).toBe(2);
  });

  it('E1: the target ignores 16% DEF on its own hits, 40% on its summon\'s hits (and Topaz\'s Skill)', () => {
    const { b, units, foes } = setup([sd({ eidolon: 1, traces: NO_TRACES }), { kit: jingYuan, build: build('jingyuan') }, { kit: topaz, build: build('topaz') }], [{ def: sleepy() }]);
    const [s, jy, tp] = units as [UnitState, UnitState, UnitState];
    use(b, s, 'skill', jy);
    use(b, s, 'skill', tp);
    const hit = { attacker: jy, target: foes[0]!, tags: ['basic' as const], element: 'lightning' as const };
    expect(b.getStat(jy, 'defIgnore', hit)).toBeCloseTo(0.16);
    expect(b.getStat(jy, 'defIgnore', { ...hit, bySummon: true })).toBeCloseTo(0.4);
    const seen: number[] = [];
    b.on('afterHit', ({ result }) => {
      const { source, target, tags, element, slot, bySummon } = result.request;
      if (source === tp) seen.push(b.getStat(tp, 'defIgnore', { attacker: tp, target, tags, element, slot, bySummon }));
    });
    use(b, tp, 'skill', foes[0]);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((v) => Math.abs(v - 0.4) < 1e-9)).toBe(true);
    seen.length = 0;
    use(b, tp, 'basic', foes[0]);
    expect(seen.every((v) => Math.abs(v - 0.16) < 1e-9)).toBe(true);
  });

  it('E6: Talent stacks to 3 and lasts 4 turns, the Ultimate adds a stack, CRIT Rate above 100% becomes CRIT DMG (x2)', () => {
    const { b, units } = setup([sd({ eidolon: 6, traces: NO_TRACES }), filler('x', {}, { relicStats: { critRate: 0.7 } })], [{ def: sleepy() }]);
    const [s, x] = units as [UnitState, UnitState];
    use(b, s, 'skill', x);
    castUlt(b, s);
    use(b, s, 'skill', x);
    const talent = x.buffs.find((bf) => bf.def.id === 'sunday.sorrowingBody')!;
    expect(talent.stacks).toBe(3);
    expect(talent.def.duration).toBe(4);
    const cr = b.getStat(x, 'critRate');
    expect(cr).toBeCloseTo(0.05 + 0.7 + 3 * 0.22); // Talent Lv12 at E5+
    const beat = valueAt(sunday.abilities.ult.params.cdPct!, 12) * b.getStat(s, 'critDmg') + valueAt(sunday.abilities.ult.params.cdFlat!, 12);
    expect(b.getStat(x, 'critDmg')).toBeCloseTo(0.5 + beat + 2 * (cr - 1));
  });

  it('Technique: the first ally ability (Skill or Ultimate) gives +50% DMG for 2 turns, once', () => {
    const { b, units } = setup([sd({ technique: true, traces: NO_TRACES }), filler('x'), filler('y')], [{ def: sleepy() }]);
    const [s, x, y] = units as [UnitState, UnitState, UnitState];
    use(b, s, 'skill', x);
    expect(b.getStat(x, 'dmgBoost')).toBeCloseTo(0.3 + 0.5);
    use(b, s, 'skill', y);
    expect(b.getStat(y, 'dmgBoost')).toBeCloseTo(0.3);
  });

  it('A4 25 Energy at battle start; E4 8 Energy at turn start (both boosted by ERR)', () => {
    const { b, units } = setup([sd({ eidolon: 4, traces: { a2: false, a4: true, a6: false } })], [{ def: sleepy() }]);
    const s = units[0]!;
    expect(s.energy).toBeCloseTo(65 + 25);
    const before = s.energy;
    turn(b, s);
    expect(s.energy).toBeCloseTo(before + 8 + (b.sp > 0 ? 30 : 20));
  });
});

describe('2.7 light cones', () => {
  it('A Grounded Ascent: 6 Energy and a Hymn stack (DMG +15%, max 3) per Skill or Ultimate on one ally; 1 Skill Point every 2nd use', () => {
    const { b, units } = setup([{ ...sd({ traces: NO_TRACES, lightCone: { id: 'a-grounded-ascent', superimposition: 1 } }), lightCone: aGroundedAscent }, filler('x')], [{ def: sleepy() }]);
    const [s, x] = units as [UnitState, UnitState];
    s.energy = 0;
    const sp = b.sp;
    use(b, s, 'skill', x);
    expect(s.energy).toBeCloseTo(30 + 6);
    expect(b.getStat(x, 'dmgBoost')).toBeCloseTo(0.3 + 0.15);
    use(b, s, 'skill', x);
    expect(b.sp).toBe(sp - 2 + 1);
    use(b, s, 'skill', x);
    use(b, s, 'skill', x);
    expect(x.buffs.find((bf) => bf.def.id === hymnId(s))!.stacks).toBe(3);
    expect(b.sp).toBe(sp - 4 + 2);
    // Basic ATK does not count.
    use(b, s, 'basic', b.units.find((u) => u.side === 'enemy'));
    expect(b.sp).toBe(sp - 4 + 2 + 1);
  });

  it('Long Road Leads Home: BE +60%; every Weakness Break inflicts Charring (Break DMG taken +18%, 2 stacks)', () => {
    const { b, units, foes } = setup(
      [{ ...fg({ traces: NO_TRACES, lightCone: { id: 'long-road-leads-home', superimposition: 1 } }), lightCone: longRoadLeadsHome }, filler('x', { element: 'fire' })],
      [{ def: sleepy({ weaknesses: ['fire'], toughness: 10 }), id: 'a' }],
    );
    const [f, x] = units as [UnitState, UnitState];
    expect(b.getStat(f, 'breakEffect')).toBeCloseTo(0.24 + 0.6);
    use(b, x, 'basic', foes[0]);
    const charring = foes[0]!.buffs.find((bf) => bf.def.id === 'lc.charring')!;
    expect(charring.stacks).toBe(1);
    const breakHit = { attacker: x, target: foes[0]!, tags: ['break' as const], element: 'fire' as const };
    expect(b.getStat(foes[0]!, 'vulnerability', breakHit)).toBeCloseTo(0.18);
    expect(b.getStat(foes[0]!, 'vulnerability', { ...breakHit, tags: ['dot'] })).toBe(0);
  });

  it('A Grounded Ascent: two wearers each keep their own Hymn on the target', () => {
    const gaa = (id: string): TeamMemberInput => ({ kit: fillerKit(id, { path: 'harmony' }), build: { ...build(id), lightCone: { id: 'a-grounded-ascent', superimposition: 1 } }, lightCone: aGroundedAscent });
    const sk = (id: string): TeamMemberInput => ({ ...gaa(id), kit: { ...fillerKit(id, { path: 'harmony' }), abilities: { ...fillerKit(id).abilities, skill: { ...fillerKit(id).abilities.skill, target: 'singleAlly', run: () => {} } } } });
    const { b, units } = setup([sk('h1'), sk('h2'), filler('x')], [{ def: sleepy() }]);
    const [h1, h2, x] = units as [UnitState, UnitState, UnitState];
    for (let i = 0; i < 3; i++) {
      use(b, h1, 'skill', x);
      use(b, h2, 'skill', x);
    }
    expect(x.buffs.find((bf) => bf.def.id === hymnId(h1))!.stacks).toBe(3);
    expect(x.buffs.find((bf) => bf.def.id === hymnId(h2))!.stacks).toBe(3);
    expect(b.getStat(x, 'dmgBoost')).toBeCloseTo(0.9);
  });

  it('Long Road Leads Home: a Cloudflame Luster Break adds the 2nd Charring stack', () => {
    const { b, units, foes } = setup(
      [{ ...fg({ traces: NO_TRACES, lightCone: { id: 'long-road-leads-home', superimposition: 1 } }), lightCone: longRoadLeadsHome }, filler('x', { element: 'fire' })],
      [{ def: sleepy({ weaknesses: ['fire'], toughness: 10 }), id: 'a' }],
    );
    const [, x] = units as [UnitState, UnitState];
    // Read after the light cone's own weaknessBreak handler (registered first).
    const vulnAtBreak: number[] = [];
    b.on('weaknessBreak', ({ target }) => vulnAtBreak.push(target.buffs.find((bf) => bf.def.id === 'lc.charring')?.stacks ?? 0));
    use(b, x, 'basic', foes[0]); // Breaks (10 Toughness)
    use(b, x, 'basic', foes[0]); // 10 more empties Cloudflame (4)
    expect(vulnAtBreak).toEqual([1, 2]);
    expect(foes[0]!.buffs.find((bf) => bf.def.id === 'lc.charring')!.stacks).toBe(2);
  });
});

describe('Super Break details (lee 2026-12-20)', () => {
  it('Fugue\'s Talent converts the hit that empties Cloudflame Luster; Backup Dancer uses the attacker\'s element', () => {
    const { b, units, foes } = setup(
      [fg({ traces: NO_TRACES }), { kit: trailblazerHarmony, build: build('trailblazer-harmony', { traces: NO_TRACES }) }, filler('x', { element: 'quantum' })],
      [{ def: sleepy({ weaknesses: ['quantum'], toughness: 10 }), id: 'a' }],
    );
    const [, hmc, x] = units as [UnitState, UnitState, UnitState];
    castUlt(b, hmc);
    use(b, x, 'basic', foes[0]); // Breaks
    const sb = () => b.log.filter((l): l is DamageLogEntry => l.type === 'damage' && l.tags.includes('superBreak'));
    expect(sb()).toHaveLength(0);
    use(b, x, 'basic', foes[0]); // empties Cloudflame (4 of 10): converts for both
    expect(foes[0]!.extraToughness!.amount).toBe(0);
    expect(sb().map((l) => l.label).sort()).toEqual(['Fugue Talent Super Break', 'Trailblazer (Harmony) Backup Dancer Super Break']);
    expect(sb().every((l) => l.element === 'quantum' && l.sourceUnitId === x.id)).toBe(true);
  });

  it('Break DMG that reduces Toughness (Rappa\'s Talent style) converts into Fugue\'s Super Break', () => {
    const { b, units, foes } = setup([fg({ traces: NO_TRACES }), filler('x', { element: 'imaginary' })], [{ def: sleepy({ weaknesses: ['imaginary'], toughness: 10 }), id: 'a' }]);
    const [, x] = units as [UnitState, UnitState];
    use(b, x, 'basic', foes[0]);
    // An attack whose hit is Break DMG with reduceToughness, on the already Broken enemy.
    const fired: string[] = [];
    b.on('afterHit', ({ result }) => result.request.tags.includes('superBreak') && fired.push(result.request.label));
    const before = fired.length;
    b.queueFollowUp(x, { label: 'Talent-like', tags: [], run: () => { b.dealDamage(hitReq(x, foes[0]!, { tags: ['break'], reduceToughness: true, ignoreWeakness: true, toughness: 3 })); } });
    internals(b).resolveQueue();
    expect(fired.length).toBe(before + 1);
  });
});

