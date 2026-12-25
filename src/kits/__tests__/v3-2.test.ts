/**
 * HSR 3.2 content: Castorice (and her memosprite Netherwing), Anaxa, the three 3.2 light cones, and the engine
 * additions they needed (MemospriteDef.diesAtZeroHp, the hpOverflow event, consumeHp ofCurrentHp,
 * DamageRequest.scalingFrom, the enemyActionEnd event, the finalDmgBoost stat, multi-Weakness implants).
 * lee's answers to the 3.2 guesses (2026-12-21) are checked here too.
 */
import { describe, expect, it } from 'vitest';
import { valueAt } from '../../core/scaling';
import type { BattleEvents, CharacterBuild, CharacterKit, DamageLogEntry, EnemyDef, LightConeDef, Path, UnitState } from '../../core/types';
import { Battle } from '../../engine/battle';
import type { TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { DISCLOSURE, E1_DEF, SUBLIMATION, anaxa, hasDisclosure, implantId } from '../characters/anaxa';
import { A4_SPD, ARDENT_WILL, MAX_NEWBUD, NEWBUD, ROAR, TALENT_BUFF, castorice, maxNewbud, netherwingOf, newbud } from '../characters/castorice';
import { gallagher } from '../characters/gallagher';
import { sunday } from '../characters/sunday';
import { theHerta } from '../characters/theherta';
import { tribbie } from '../characters/tribbie';
import { V3_2_CHARACTERS } from '../characters/v3-2';
import { CHARACTERS, PLANAR_SETS, RELIC_SETS } from '../index';
import { ALL_LIGHT_CONES, LIGHT_CONES, lifeShouldBeCastToFlames, makeFarewellsMoreBeautiful, theGreatCosmicEnterprise } from '../lightcones';
import { createKitContext } from '../runtime';
import { hasImplantFrom, weaknessCount } from '../weakness';

const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), technique: false, ...extra });
const bigDummy = (o: Partial<EnemyDef> = {}) => dummyEnemy({ id: 'dummy', rank: 'elite', baseStats: { hp: 1e9, atk: 500, spd: 100 }, ...o });
const sleepy = (o: Partial<EnemyDef> = {}) => bigDummy({ baseStats: { hp: 1e9, atk: 500, spd: 1 }, ...o });
type Internals = { castQueuedUlt(u: UnitState): void; resolveQueue(): void; takeTurn(u: UnitState, extra: boolean): void; performAbility(u: UnitState, slot: string, t: UnitState | undefined, kind: string): void; ultReady(u: UnitState): boolean };
const internals = (b: Battle) => b as unknown as Internals;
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
/** Castorice's Ultimate with a full Newbud bar. */
const castoriceUlt = (b: Battle, c: UnitState) => {
  c.resources[NEWBUD] = MAX_NEWBUD;
  internals(b).castQueuedUlt(c);
  noUlts(b, () => internals(b).resolveQueue());
};
const fillerKit = (id: string, o: { spd?: number; path?: Path; hp?: number } = {}): CharacterKit => ({
  ...simpleKit({ id, spd: o.spd ?? 1, path: o.path, hp: o.hp, basic: { dmg: 1, toughness: 10 } }),
  policy: { chooseAction: () => ({ slot: 'basic' as const }), wantsUlt: () => true },
});
const filler = (id: string, o: Parameters<typeof fillerKit>[1] = {}, extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: fillerKit(id, o), build: build(id, extra) });
const withLc = (m: TeamMemberInput, lc: LightConeDef, s: 1 | 2 | 3 | 4 | 5 = 1): TeamMemberInput => ({ ...m, build: { ...m.build, lightCone: { id: lc.id, superimposition: s } }, lightCone: lc });

function setup(team: TeamMemberInput[], enemies: { def: EnemyDef; id?: string }[]): { b: Battle; units: UnitState[]; foes: UnitState[] } {
  const b = new Battle({ maxAv: 1000 });
  const units = team.map((m) => b.addCharacter(m));
  const foes = enemies.map((e) => b.addEnemy(e));
  b.start(team);
  return { b, units, foes };
}
const line = (n: number, o: Partial<EnemyDef> = {}) => Array.from({ length: n }, (_, i) => ({ def: sleepy(o), id: `e${i}` }));
const cas = (extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: castorice, build: build('castorice', extra) });
const ax = (extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: anaxa, build: build('anaxa', extra) });
const hitsSince = (b: Battle, n: number) => b.log.slice(n).filter((e): e is DamageLogEntry => e.type === 'damage');
const avUntil = (b: Battle, u: UnitState) => (b as unknown as { timeline: { avUntilTurn(id: string): number } }).timeline.avUntilTurn(u.id);
const ctxOf = (b: Battle, u: UnitState, kit: CharacterKit, extra: Partial<CharacterBuild> = {}) =>
  createKitContext(b, u, kit, build(kit.id, extra), () => undefined);

describe('HSR 3.2 catalogue', () => {
  it('registers Castorice and Anaxa (no EX Eidolon) with their signature cones', () => {
    expect(V3_2_CHARACTERS.map((k) => k.id)).toEqual(['castorice', 'anaxa']);
    expect(CHARACTERS.castorice).toBe(castorice);
    expect(CHARACTERS.anaxa).toBe(anaxa);
    for (const k of V3_2_CHARACTERS) {
      expect(k.meta.releasedIn).toBe('3.2');
      expect(k.exEidolon).toBeUndefined();
    }
    expect(LIGHT_CONES[castorice.signatureLightCone!]).toBe(makeFarewellsMoreBeautiful);
    expect(LIGHT_CONES[anaxa.signatureLightCone!]).toBe(lifeShouldBeCastToFlames);
  });

  it('has the three 3.2 light cones (no relic sets in 3.2) with nanoka Lv80 stats', () => {
    expect(ALL_LIGHT_CONES.filter((l) => l.meta.releasedIn === '3.2').map((l) => l.id).sort()).toEqual([
      'life-should-be-cast-to-flames', 'make-farewells-more-beautiful', 'the-great-cosmic-enterprise',
    ]);
    const sets = [...Object.values(RELIC_SETS), ...Object.values(PLANAR_SETS)].filter((s) => s.meta.releasedIn === '3.2');
    expect(sets).toEqual([]);
    expect(makeFarewellsMoreBeautiful.baseStats).toEqual({ hp: 1270.08, atk: 529.2, def: 396.9 });
    expect(lifeShouldBeCastToFlames.baseStats).toEqual({ hp: 952.56, atk: 582.12, def: 529.2 });
    expect(theGreatCosmicEnterprise.baseStats).toEqual({ hp: 952.56, atk: 476.28, def: 330.75 });
    expect([makeFarewellsMoreBeautiful.path, lifeShouldBeCastToFlames.path, theGreatCosmicEnterprise.path]).toEqual(['remembrance', 'erudition', 'erudition']);
    expect([makeFarewellsMoreBeautiful.rarity, lifeShouldBeCastToFlames.rarity, theGreatCosmicEnterprise.rarity]).toEqual([5, 5, 4]);
  });

  it('level tables and base stats match nanoka.cc (spot checks)', () => {
    expect(castorice.baseStats).toEqual({ hp: 1629.936, atk: 523.908, def: 485.1, spd: 95 });
    expect(anaxa.baseStats).toEqual({ hp: 970.2, atk: 756.756, def: 557.865, spd: 97 });
    const c = castorice.abilities;
    expect(valueAt(c.basic.params.dmg!, 7)).toBeCloseTo(0.55);
    expect(valueAt(c.skill.params.dmg!, 12)).toBeCloseTo(0.55);
    expect(valueAt(c.skill.params.adj!, 12)).toBeCloseTo(0.33);
    expect(valueAt(c.enhancedSkill!.params.dmg!, 12)).toBeCloseTo(0.33);
    expect(valueAt(c.enhancedSkill!.params.memoDmg!, 12)).toBeCloseTo(0.55);
    expect(valueAt(c.ult.params.res!, 12)).toBeCloseTo(0.22);
    expect(valueAt(c.talent!.params.dmg!, 12)).toBeCloseTo(0.22);
    expect(valueAt(c.memoSkill!.params.claw!, 7)).toBeCloseTo(0.44);
    expect(valueAt(c.memoSkill!.params.breath3!, 7)).toBeCloseTo(0.374);
    expect(valueAt(c.memoTalent!.params.wingsDmg!, 7)).toBeCloseTo(0.44);
    expect(valueAt(c.memoTalent!.params.healFlat!, 7)).toBe(880);
    const a = anaxa.abilities;
    expect(valueAt(a.basic.params.dmg!, 7)).toBeCloseTo(1.1);
    expect(valueAt(a.skill.params.dmg!, 12)).toBeCloseTo(0.77);
    expect(valueAt(a.ult.params.dmg!, 12)).toBeCloseTo(1.76);
    expect(valueAt(a.talent!.params.dmg!, 12)).toBeCloseTo(0.324);
    expect(maxNewbud(80)).toBe(34000);
    expect(maxNewbud(10)).toBe(2000);
  });

  it('the 3.2 kits fight 500 AV without errors (E0, E6, Technique on/off)', () => {
    for (const [eidolon, technique] of [[0, false], [6, false], [0, true], [6, true]] as const) {
      const b = new Battle({ maxAv: 500 });
      b.addCharacter(withLc(cas({ eidolon, technique }), makeFarewellsMoreBeautiful));
      b.addCharacter(withLc(ax({ eidolon, technique }), lifeShouldBeCastToFlames));
      b.addCharacter(withLc({ kit: theHerta, build: build('the-herta', { eidolon, technique }) }, theGreatCosmicEnterprise));
      b.addCharacter({ kit: gallagher, build: build('gallagher', { eidolon, technique }) });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 30_000, atk: 600, spd: 90 }, toughness: 20, weaknesses: ['quantum'], attackPattern: { single: 1, aoe: 1 } }), id: 'mob1', respawn: true });
      b.addEnemy({ def: bigDummy({ baseStats: { hp: 1e9, atk: 600, spd: 100 }, toughness: 160, weaknesses: ['wind'], attackPattern: { single: 1, aoe: 1 } }) });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 30_000, atk: 600, spd: 90 }, toughness: 20, weaknesses: ['ice'] }), id: 'mob2', respawn: true });
      expect(() => b.run()).not.toThrow();
      const labels = b.events.map((e) => e.label ?? '');
      expect(labels.some((l) => l.includes("Silence, Wraithfly's Caress") || l.includes("Boneclaw, Doomdrake's Embrace"))).toBe(true);
      // With the Technique, Netherwing opens the fight.
      if (technique) expect(labels.some((l) => l.startsWith('Netherwing'))).toBe(true);
      expect(labels.some((l) => l.includes('Fractal, Exiles Fallacy'))).toBe(true);
    }
  });
});

describe('engine additions (3.2)', () => {
  it('hpOverflow: the part of an HP cost or enemy hit stopped by the 1 HP floor', () => {
    const { b, units, foes } = setup([filler('a', { hp: 1000 })], [{ def: bigDummy({ baseStats: { hp: 1e9, atk: 100_000, spd: 100 } }) }]);
    const a = units[0]!;
    const seen: BattleEvents['hpOverflow'][] = [];
    b.on('hpOverflow', (ev) => seen.push(ev));
    b.consumeHp(a, 300, 'test');
    expect(seen).toEqual([]);
    b.consumeHp(a, 1000, 'test');
    expect(a.hp).toBe(1);
    expect(seen[0]!.amount).toBeCloseTo(301);
    expect(seen[0]!.cause).toBe('cost');
    internals(b).takeTurn(foes[0]!, false);
    expect(seen[1]!.cause).toBe('hit');
    expect(seen[1]!.amount).toBeGreaterThan(0);
    // lee 2026-12-21: a cost of X% of CURRENT HP has no unpayable part (0 at 1 HP): no overflow.
    b.consumeHp(a, 0.3 * a.hp, 'test', a, { ofCurrentHp: true });
    expect(seen).toHaveLength(2);
  });

  it('enemyActionEnd fires after every enemy action; finalDmgBoost multiplies normal hits, Break DMG and Super Break', () => {
    const { b, units, foes } = setup([filler('a')], line(1));
    const [a] = units;
    const e = foes[0]!;
    const order: string[] = [];
    b.on('enemyAction', () => order.push('start'));
    b.on('attacked', () => order.push('hit'));
    b.on('enemyActionEnd', () => order.push('end'));
    internals(b).takeTurn(e, false);
    expect(order).toEqual(['start', 'hit', 'end']);
    const req = (tags: ('superBreak' | 'break')[]) => ({ source: a!, target: e, label: 'x', tags, element: 'quantum' as const, scaling: 'atk' as const, multiplier: 1, toughness: 10 });
    const before = [b.dealDamage(req([])).damage, b.dealDamage(req(['break'])).damage, b.dealDamage(req(['superBreak'])).damage];
    b.addBuff(a!, { id: 'test.final', name: 'test', kind: 'buff', modifiers: [{ stat: 'finalDmgBoost', value: 0.5 }] }, { source: a! });
    const after = [b.dealDamage(req([])).damage, b.dealDamage(req(['break'])).damage, b.dealDamage(req(['superBreak'])).damage];
    after.forEach((d, i) => expect(d / before[i]!).toBeCloseTo(1.5));
    // lee 2026-12-25: every "X% of the original DMG" multiplies: 1.4 x 1.5 = 2.1 (was 1.9 before).
    const both = b.dealDamage({ ...req([]), finalMultiplier: 1.4 });
    expect(both.breakdown!.finalMult).toBeCloseTo(2.1);
    b.addBuff(a!, { id: 'test.final2', name: 'test', kind: 'buff', modifiers: [{ stat: 'finalDmgBoost', value: 0.2 }] }, { source: a! });
    expect(b.getStat(a!, 'finalDmgBoost')).toBeCloseTo(1.5 * 1.2 - 1);
  });

  it('HP-loss packets: one per HP cost or enemy attack; asOneHpLoss groups a drain of several allies', () => {
    const { b, units } = setup([filler('a', { hp: 5000 }), filler('b', { hp: 5000 })], line(1, { attackPattern: { aoe: 1 } }));
    const [a, c] = units;
    const packets: number[] = [];
    b.on('hpReduced', ({ packet }) => packets.push(packet));
    b.consumeHp(a!, 100, 'test');
    b.consumeHp(c!, 100, 'test');
    expect(new Set(packets).size).toBe(2);
    packets.length = 0;
    b.asOneHpLoss(() => {
      b.consumeHp(a!, 100, 'test');
      b.consumeHp(c!, 100, 'test');
    });
    expect(packets).toHaveLength(2);
    expect(new Set(packets).size).toBe(1);
  });

  it('diesAtZeroHp: a memosprite that can reach 0 HP leaves the field; others stop at 1', () => {
    const { b, units } = setup([filler('a')], line(1));
    const a = units[0]!;
    const memo = b.summonMemosprite(a, { id: 'test.memo', name: 'Memo', spd: 100, maxHp: 1000, taunt: 100, diesAtZeroHp: true, action: () => undefined });
    const removed: string[] = [];
    b.on('memospriteRemoved', ({ reason }) => removed.push(reason));
    b.consumeHp(memo, 5000, 'test');
    expect(memo.hp).toBe(1);
    expect(memo.alive).toBe(true);
    b.consumeHp(memo, 5000, 'test', memo, { canDeplete: true });
    expect(memo.hp).toBe(0);
    expect(memo.alive).toBe(false);
    expect(removed).toEqual(['HP 0']);
  });

  it('scalingFrom: a hit reads the scaling stat from another unit', () => {
    const { b, units, foes } = setup([filler('a', { hp: 1000 }), filler('b', { hp: 5000 })], line(1));
    const [a, c] = units;
    const r1 = b.dealDamage({ source: a!, target: foes[0]!, label: 'x', tags: [], element: 'quantum', scaling: 'hp', multiplier: 1 });
    const r2 = b.dealDamage({ source: a!, scalingFrom: c!, target: foes[0]!, label: 'x', tags: [], element: 'quantum', scaling: 'hp', multiplier: 1 });
    expect(r2.breakdown!.base / r1.breakdown!.base).toBeCloseTo(5);
  });
});

describe('Castorice', () => {
  it('Skill: drains 30% of every ally\'s current HP (herself too), costs no Skill Point; the HP lost fills Newbud; one drain = 1 Talent stack', () => {
    const { b, units, foes } = setup([cas({ traces: { a2: false, a4: false, a6: false } }), filler('f', { hp: 2000 }), filler('g', { hp: 3000 })], line(3));
    const [c, f, g] = units;
    const before = units.map((u) => u.hp);
    const sp = b.sp;
    const n = b.log.length;
    use(b, c!, 'skill', foes[1]);
    expect(b.sp).toBe(sp);
    units.forEach((u, i) => expect(u.hp).toBeCloseTo(before[i]! * 0.7));
    const lost = before.reduce((s, h) => s + h * 0.3, 0);
    expect(newbud(c!)).toBeCloseTo(lost);
    // lee 2026-12-21: the drain is ONE HP-loss event.
    expect(b.getBuff(c!, TALENT_BUFF)?.stacks).toBe(1);
    const hits = hitsSince(b, n).filter((h) => h.sourceUnitId === c!.id);
    const main = hits.find((h) => h.targetId === foes[1]!.id)!;
    const side = hits.find((h) => h.targetId === foes[0]!.id)!;
    // 50% / 30% of her Max HP (HP-scaling).
    expect(main.breakdown!.base).toBeCloseTo(0.5 * b.maxHp(c!));
    expect(side.breakdown!.base).toBeCloseTo(0.3 * b.maxHp(c!));
    expect(f!.hp).toBeCloseTo(1400);
    expect(g!.hp).toBeCloseTo(2100);
  });

  it('Ultimate: Netherwing (SPD 165, 34000 HP) acts next; Lost Netherland -20% All-Type RES; Roar +10% DMG for 3 turns; no second Ultimate while it is out', () => {
    const { b, units, foes } = setup([cas(), filler('f')], line(2));
    const [c, f] = units;
    expect(internals(b).ultReady(c!)).toBe(false);
    c!.resources[NEWBUD] = MAX_NEWBUD;
    internals(b).castQueuedUlt(c!);
    const nw = netherwingOf(ctxOf(b, c!, castorice))!;
    expect(nw).toBeDefined();
    expect(nw.hp).toBe(34000);
    expect(b.maxHp(nw)).toBe(34000);
    expect(b.total(nw, 'spd')).toBeCloseTo(165);
    expect(avUntil(b, nw)).toBe(0);
    expect(newbud(c!)).toBe(0);
    for (const e of foes) expect(b.getStat(e, 'resReduction')).toBeCloseTo(0.2);
    expect(b.getBuff(f!, ROAR)?.remaining).toBe(3);
    expect(b.getBuff(nw, ROAR)).toBeDefined();
    c!.resources[NEWBUD] = MAX_NEWBUD;
    expect(internals(b).ultReady(c!)).toBe(false);
  });

  it('Netherwing out: allies\' HP loss becomes its HP (no Newbud); the Enhanced Skill drains everyone but Netherwing and is a Joint ATK on her Max HP', () => {
    const { b, units, foes } = setup([cas({ traces: { a2: false, a4: false, a6: false } }), filler('f', { hp: 2000 })], line(2));
    const [c, f] = units;
    castoriceUlt(b, c!);
    const nw = netherwingOf(ctxOf(b, c!, castorice))!;
    b.setHp(nw, 10000, 'test');
    const cHp = c!.hp;
    const n = b.log.length;
    use(b, c!, 'enhancedSkill');
    expect(c!.hp).toBeCloseTo(cHp * 0.6);
    expect(f!.hp).toBeCloseTo(1200);
    expect(nw.hp).toBeCloseTo(10000 + cHp * 0.4 + 800);
    expect(newbud(c!)).toBe(0);
    const hits = hitsSince(b, n);
    const mine = hits.filter((h) => h.sourceUnitId === c!.id && h.targetId === foes[0]!.id);
    const its = hits.filter((h) => h.sourceUnitId === nw.id && h.targetId === foes[0]!.id);
    expect(mine).toHaveLength(1);
    expect(its).toHaveLength(1);
    expect(mine[0]!.breakdown!.base).toBeCloseTo(0.3 * b.maxHp(c!));
    // Netherwing's part scales on CASTORICE's Max HP, not its own 34000.
    expect(its[0]!.breakdown!.base).toBeCloseTo(0.5 * b.maxHp(c!));
  });

  it('Netherwing turns: Breath costs 25% of its Max HP and climbs 24% / 28% / 34%; the turn ends with Claw; the 3rd turn breathes until Wings Sweep the Ruins', () => {
    const { b, units, foes } = setup([cas({ traces: { a2: false, a4: false, a6: false } }), filler('f')], line(2));
    const c = units[0]!;
    castoriceUlt(b, c);
    const nw = netherwingOf(ctxOf(b, c, castorice))!;
    // Advanced 100%: it is next. Play its first turn.
    turn(b, nw);
    // Each Breath is 10 hits of a tenth: add them up per Breath.
    const breaths = () => {
      const hits = hitsSince(b, 0).filter((h) => h.label === 'Netherwing Breath Scorches the Shadow' && h.targetId === foes[0]!.id).map((h) => h.breakdown!.base / b.maxHp(c));
      return Array.from({ length: hits.length / 10 }, (_, i) => hits.slice(i * 10, i * 10 + 10).reduce((s, x) => s + x, 0));
    };
    const claws = () => hitsSince(b, 0).filter((h) => h.label === 'Netherwing Claw Splits the Veil' && h.targetId === foes[0]!.id);
    // 34000 -> 25500 -> 17000 -> 8500 (25%: stop), then Claw.
    expect(nw.hp).toBeCloseTo(8500);
    expect(breaths()).toEqual([expect.closeTo(0.24), expect.closeTo(0.28), expect.closeTo(0.34)]);
    expect(claws()).toHaveLength(1);
    expect(claws()[0]!.breakdown!.base / b.maxHp(c)).toBeCloseTo(0.4);
    // 2nd turn at 25% HP: Claw only.
    turn(b, nw);
    expect(claws()).toHaveLength(2);
    expect(breaths()).toHaveLength(3);
    // 3rd turn: back up to 75% HP, breathes twice (75 -> 50 -> 25), then Back to the Black = Wings Sweep the Ruins.
    b.setHp(nw, 25500, 'test');
    const fHp = units[1]!.hp;
    const n = b.log.length;
    turn(b, nw);
    expect(nw.alive).toBe(false);
    const late = hitsSince(b, n);
    // 2 Breaths at 34%, 10 hits each.
    const lateBreaths = late.filter((h) => h.label === 'Netherwing Breath Scorches the Shadow' && h.targetId === foes[0]!.id).map((h) => h.breakdown!.base / b.maxHp(c));
    expect(lateBreaths).toHaveLength(20);
    for (const x of lateBreaths) expect(x).toBeCloseTo(0.034, 5);
    expect(late.filter((h) => h.label === 'Netherwing Wings Sweep the Ruins')).toHaveLength(6);
    expect(late.some((h) => h.label === 'Netherwing Claw Splits the Veil')).toBe(false);
    // Territory gone, team healed (6% of her Max HP + 800).
    expect(b.getStat(foes[0]!, 'resReduction')).toBeCloseTo(0);
    expect(units[1]!.hp).toBeGreaterThanOrEqual(Math.min(b.maxHp(units[1]!), fHp));
  });

  it('Talent stacks: Netherwing copies hers at the summon, then both gain one per HP-loss event (each Breath; one enemy AoE = one)', () => {
    const { b, units, foes } = setup([cas({ traces: { a2: false, a4: false, a6: false } }), filler('f', { hp: 5000 }), filler('g', { hp: 5000 })], line(1));
    const [c] = units;
    use(b, c!, 'skill', foes[0]);
    const mine = b.getBuff(c!, TALENT_BUFF)!;
    mine.remaining = 2;
    castoriceUlt(b, c!);
    const nw = netherwingOf(ctxOf(b, c!, castorice))!;
    const copy = b.getBuff(nw, TALENT_BUFF)!;
    expect(copy.stacks).toBe(1);
    expect(copy.remaining).toBe(2);
    // Netherwing's first turn: 3 Breaths = 3 events (capped at 3 stacks), on both.
    turn(b, nw);
    expect(b.getBuff(c!, TALENT_BUFF)?.stacks).toBe(3);
    expect(b.getBuff(nw, TALENT_BUFF)?.stacks).toBe(3);
    // One enemy attack hitting several allies at once is one packet; two separate HP costs are two.
    const fresh = setup([cas({ traces: { a2: false, a4: false, a6: false } }), filler('f', { hp: 5000 }), filler('g', { hp: 5000 })], line(1, { attackPattern: { aoe: 1 } }));
    internals(fresh.b).takeTurn(fresh.foes[0]!, false);
    expect(fresh.b.getBuff(fresh.units[0]!, TALENT_BUFF)?.stacks).toBe(1);
    fresh.b.consumeHp(fresh.units[1]!, 10, 'test');
    fresh.b.consumeHp(fresh.units[2]!, 10, 'test');
    expect(fresh.b.getBuff(fresh.units[0]!, TALENT_BUFF)?.stacks).toBe(3);
  });

  it('Mooncocoon Shrouds the Form: HP loss past 1 HP is taken by Netherwing at 500%; at 0 HP it leaves with Wings Sweep the Ruins', () => {
    const { b, units } = setup([cas(), filler('f', { hp: 1000 })], line(1));
    const [c, f] = units;
    castoriceUlt(b, c!);
    const nw = netherwingOf(ctxOf(b, c!, castorice))!;
    b.setHp(nw, 20000, 'test');
    f!.hp = 101;
    const stacks = b.getBuff(c!, TALENT_BUFF)?.stacks ?? 0;
    b.consumeHp(f!, 300, 'test');
    // 100 lost (-> Netherwing +100), 200 stopped by the floor (-> Netherwing -1000). One packet: 1 Talent stack.
    expect(f!.hp).toBe(1);
    expect(nw.hp).toBeCloseTo(20000 + 100 - 1000);
    expect(b.getBuff(c!, TALENT_BUFF)?.stacks).toBe(Math.min(3, stacks + 1));
    // Her Skills cost X% of CURRENT HP: at 1 HP nothing overflows (lee 2026-12-21).
    const nwHp = nw.hp;
    use(b, c!, 'enhancedSkill');
    expect(f!.hp).toBe(1);
    expect(nw.hp).toBeGreaterThanOrEqual(nwHp);
    // Emptied outside its own turn: Wings Sweep the Ruins is a memosprite attack of its own (lee 2026-12-21).
    const attacks: string[] = [];
    b.on('afterAttack', ({ unit, label }) => attacks.push(`${unit.id}:${label}`));
    const n = b.log.length;
    b.consumeHp(f!, 10000, 'test');
    expect(nw.alive).toBe(false);
    expect(hitsSince(b, n).filter((h) => h.label === 'Netherwing Wings Sweep the Ruins')).toHaveLength(6);
    expect(attacks).toEqual([`${nw.id}:Netherwing Wings Sweep the Ruins`]);
    expect(b.events.some((e) => e.label === 'Netherwing Wings Sweep the Ruins' && e.actorId === c!.id)).toBe(true);
    // lee 2026-12-22: the Wings heal lands while Netherwing is still there, so Contained Dark Tide makes no Newbud.
    expect(f!.hp).toBeGreaterThan(1);
    expect(newbud(c!)).toBe(0);
  });

  it('A2 Contained Dark Tide: heals (overheal too) become Newbud, capped at 12% of max Newbud per ally until any unit acts', () => {
    const { b, units, foes } = setup([cas({ traces: { a2: true, a4: false, a6: false } }), filler('f', { hp: 100_000 })], line(1));
    const [c, f] = units;
    // lee 2026-12-21: overheal counts (f is only 500 HP short).
    f!.hp = b.maxHp(f!) - 500;
    b.heal(c!, f!, 3000, 'test');
    expect(newbud(c!)).toBeCloseTo(3000);
    b.heal(c!, f!, 5000, 'test');
    expect(newbud(c!)).toBeCloseTo(0.12 * MAX_NEWBUD);
    b.heal(c!, f!, 5000, 'test');
    expect(newbud(c!)).toBeCloseTo(0.12 * MAX_NEWBUD);
    // Reset after any unit's action, an enemy's included.
    internals(b).takeTurn(foes[0]!, false);
    const nb = newbud(c!);
    b.heal(c!, f!, 1000, 'test');
    expect(newbud(c!) - nb).toBeCloseTo(1000);
  });

  it('A4: SPD +40% at 50% HP or more, gone below', () => {
    const { b, units } = setup([cas({ traces: { a2: false, a4: true, a6: false } })], line(1));
    const c = units[0]!;
    expect(b.getBuff(c, A4_SPD)).toBeDefined();
    b.consumeHp(c, 0.6 * c.hp, 'test');
    expect(b.getBuff(c, A4_SPD)).toBeUndefined();
    b.heal(c, c, b.maxHp(c), 'test');
    expect(b.getBuff(c, A4_SPD)).toBeDefined();
  });

  it('E2: 2 Ardent Will pay Breath costs and advance her 100%; the next Enhanced Skill gives 30% Newbud', () => {
    const { b, units } = setup([cas({ eidolon: 2, traces: { a2: false, a4: false, a6: false } }), filler('f')], line(1));
    const c = units[0]!;
    c.resources[NEWBUD] = MAX_NEWBUD;
    internals(b).castQueuedUlt(c);
    expect(b.getBuff(c, ARDENT_WILL)?.stacks).toBe(2);
    const nw = netherwingOf(ctxOf(b, c, castorice))!;
    // lee 2026-12-22: the summon also advances her 100%, and she acts before Netherwing.
    expect(avUntil(b, c)).toBe(0);
    expect(avUntil(b, nw)).toBe(0);
    expect((b as unknown as { timeline: { peek(): { id: string } } }).timeline.peek().id).toBe(c.id);
    noUlts(b, () => internals(b).resolveQueue());
    turn(b, nw);
    // Two free Breaths, then three paid ones (100 -> 75 -> 50 -> 25).
    expect(b.getBuff(c, ARDENT_WILL)).toBeUndefined();
    expect(nw.hp).toBeCloseTo(8500);
    expect(avUntil(b, c)).toBe(0);
    use(b, c, 'enhancedSkill');
    expect(newbud(c)).toBeCloseTo(0.3 * MAX_NEWBUD);
  });

  it('E1: x1.2 / x1.4 vs enemies at 80% / 50% HP or lower; E6: 9 Wings bounces and 20% Quantum RES PEN', () => {
    const { b, units, foes } = setup([cas({ eidolon: 6, traces: { a2: false, a4: false, a6: false } })], line(1));
    const c = units[0]!;
    castoriceUlt(b, c);
    const nw = netherwingOf(ctxOf(b, c, castorice))!;
    expect(b.getStat(nw, 'quantumResPen')).toBeCloseTo(0.2);
    expect(b.getStat(c, 'quantumResPen')).toBeCloseTo(0.2);
    const n = b.log.length;
    foes[0]!.hp = 0.4 * b.maxHp(foes[0]!);
    use(b, c, 'enhancedSkill');
    const its = hitsSince(b, n).find((h) => h.sourceUnitId === nw.id)!;
    expect(its.breakdown!.finalMult).toBeCloseTo(1.4);
    b.setHp(nw, 1, 'test');
    nw.data.turns = 3;
    const m = b.log.length;
    turn(b, nw);
    expect(hitsSince(b, m).filter((h) => h.label === 'Netherwing Wings Sweep the Ruins')).toHaveLength(9);
  });

  it('Technique: Netherwing starts out at 50% of max Newbud; the 40% drain feeds it before its first turn', () => {
    const b = new Battle({ maxAv: 1000 });
    const team = [cas({ technique: true }), filler('f', { hp: 2000 })];
    const [c, f] = team.map((m) => b.addCharacter(m));
    b.addEnemy({ def: sleepy() });
    b.start(team);
    const nw = netherwingOf(ctxOf(b, c!, castorice))!;
    expect(nw).toBeDefined();
    expect(f!.hp).toBeCloseTo(1200);
    expect(nw.hp).toBeCloseTo(17000 + 800 + 0.4 * b.maxHp(c!));
    expect(avUntil(b, nw)).toBe(0);
  });
});

describe('Anaxa', () => {
  it('Talent: each hit implants a missing Weakness Type; at 5 Types the enemy gets Qualitative Disclosure (+30% DMG from him)', () => {
    const { b, units, foes } = setup([ax({ traces: { a2: false, a4: false, a6: false } })], line(1, { weaknesses: ['wind'] }));
    const a = units[0]!;
    const e = foes[0]!;
    expect(weaknessCount(e)).toBe(1);
    use(b, a, 'basic', e);
    expect(weaknessCount(e)).toBe(2);
    expect(hasImplantFrom(e, a.id)).toBe(true);
    expect(hasDisclosure(e, a)).toBe(false);
    // A Skill on one enemy: 5 hits -> 5 new Types (7 total), Disclosure from the 4th Weakness... at 5 Types.
    use(b, a, 'skill', e);
    expect(weaknessCount(e)).toBe(7);
    expect(hasDisclosure(e, a)).toBe(true);
    expect(e.buffs.find((x) => x.def.id === DISCLOSURE)?.def.kind).toBe('debuff');
    expect(b.getStat(a, 'dmgBoost', { attacker: a, target: e, tags: ['skill'], element: 'wind' })).toBeCloseTo(0.3);
    // Implants last 3 of the enemy's turns.
    for (let i = 0; i < 3; i++) internals(b).takeTurn(e, false);
    expect(weaknessCount(e)).toBe(1);
    expect(hasDisclosure(e, a)).toBe(false);
  });

  it('Talent: the main target in Disclosure when his Skill ENDS earns one extra Skill, also when that Skill implanted the 5th Weakness', () => {
    const { b, units, foes } = setup([ax({ traces: { a2: false, a4: false, a6: false } })], line(1, { weaknesses: ['wind', 'fire'] }));
    const a = units[0]!;
    const e = foes[0]!;
    expect(hasDisclosure(e, a)).toBe(false);
    use(b, a, 'skill', e);
    expect(b.events.filter((x) => x.label?.includes('Fractal, Exiles Fallacy'))).toHaveLength(2);
    // A Basic ATK on an enemy that does not reach 5 Types earns nothing.
    const other = setup([ax({ traces: { a2: false, a4: false, a6: false } })], line(1));
    use(other.b, other.units[0]!, 'basic', other.foes[0]);
    expect(other.b.events.filter((x) => x.label?.includes('Fractal, Exiles Fallacy'))).toHaveLength(0);
  });

  it('Talent: Basic ATK / Skill on a Disclosure target earns one free extra Skill (no Skill Point, no chain)', () => {
    const { b, units, foes } = setup([ax({ traces: { a2: false, a4: false, a6: false } })], line(1, { weaknesses: ['wind', 'fire', 'ice', 'quantum', 'imaginary'] }));
    const a = units[0]!;
    const e = foes[0]!;
    expect(hasDisclosure(e, a)).toBe(true);
    const sp = b.sp;
    use(b, a, 'skill', e);
    const skills = b.events.filter((x) => x.label?.includes('Fractal, Exiles Fallacy'));
    expect(skills).toHaveLength(2);
    expect(b.sp).toBe(sp - 1);
  });

  it('Skill: 5 instances, +20% DMG per enemy on the field, bounces prefer enemies not hit yet', () => {
    const { b, units, foes } = setup([ax({ traces: { a2: false, a4: false, a6: false } })], line(3));
    const a = units[0]!;
    const n = b.log.length;
    use(b, a, 'skill', foes[1]);
    const hits = hitsSince(b, n).filter((h) => h.sourceUnitId === a.id);
    expect(hits).toHaveLength(5);
    expect(new Set(hits.slice(0, 3).map((h) => h.targetId)).size).toBe(3);
    expect(hits[0]!.targetId).toBe(foes[1]!.id);
    expect(hits[0]!.breakdown!.dmgBoostMult).toBeCloseTo(1 + 0.6 + 0.224);
  });

  it('Ultimate: Sublimation gives all 7 Weaknesses until the enemy\'s turn; Normal enemies lose that turn, Elites do not', () => {
    const b = new Battle({ maxAv: 1000 });
    const team = [ax({ traces: { a2: false, a4: false, a6: false } })];
    const [a] = team.map((m) => b.addCharacter(m));
    const normal = b.addEnemy({ def: dummyEnemy({ id: 'n', rank: 'normal', baseStats: { hp: 1e9, atk: 100, spd: 1 } }) });
    const elite = b.addEnemy({ def: bigDummy() });
    b.start(team);
    a!.energy = 140;
    internals(b).castQueuedUlt(a!);
    for (const e of [normal, elite]) {
      expect(weaknessCount(e)).toBe(7);
      expect(hasDisclosure(e, a!)).toBe(true);
      expect(b.getBuff(e, SUBLIMATION)).toBeDefined();
    }
    const acted: string[] = [];
    b.on('enemyAction', ({ unit }) => acted.push(unit.id));
    internals(b).takeTurn(normal, false);
    internals(b).takeTurn(elite, false);
    expect(acted).toEqual([elite.id]);
    expect(b.getBuff(normal, SUBLIMATION)).toBeUndefined();
    expect(b.getBuff(elite, SUBLIMATION)).toBeUndefined();
    // Each enemy keeps the 1 Talent Weakness from the Ultimate's hit.
    expect(weaknessCount(normal)).toBe(1);
  });

  it('A4: one Erudition character = CRIT DMG +140%; two = all allies +50% DMG. A6: 4% DEF ignore per Weakness Type', () => {
    const solo = setup([ax(), filler('f')], line(1, { weaknesses: ['wind', 'fire'] }));
    const [a, f] = solo.units;
    expect(solo.b.getStat(a!, 'critDmg')).toBeCloseTo(0.5 + 1.4);
    expect(solo.b.getStat(f!, 'dmgBoost')).toBeCloseTo(0);
    expect(solo.b.getStat(a!, 'defIgnore', { attacker: a!, target: solo.foes[0]!, tags: ['basic'], element: 'wind' })).toBeCloseTo(0.08);
    const duo = setup([ax(), filler('g', { path: 'erudition' })], line(1));
    expect(duo.b.getStat(duo.units[0]!, 'critDmg')).toBeCloseTo(0.5);
    expect(duo.b.getStat(duo.units[1]!, 'dmgBoost')).toBeCloseTo(0.5);
  });

  it('E1: +1 Skill Point after his first Skill, Skill hits -16% DEF; E2: entering enemies get a Weakness and -20% RES; E6: x1.3 on all his damage', () => {
    const { b, units, foes } = setup([ax({ eidolon: 6, traces: { a2: false, a4: false, a6: false } })], line(1));
    const [a] = units;
    const e = foes[0]!;
    // E2 at battle start.
    expect(weaknessCount(e)).toBe(1);
    expect(b.getStat(e, 'resReduction')).toBeCloseTo(0.2);
    const sp = b.sp;
    const n = b.log.length;
    use(b, a!, 'skill', e);
    expect(b.sp).toBe(sp);
    expect(b.getBuff(e, E1_DEF)).toBeDefined();
    expect(hitsSince(b, n)[0]!.breakdown!.finalMult).toBeCloseTo(1.3);
    // lee 2026-12-21: Break DMG and Super Break too (the finalDmgBoost stat).
    expect(b.getStat(a!, 'finalDmgBoost')).toBeCloseTo(0.3);
    use(b, a!, 'skill', e);
    expect(b.sp).toBe(sp - 1 - (hitsSince(b, n).length > 10 ? 0 : 0));
  });

  it('Technique: every enemy starts with a Wind Weakness from Anaxa', () => {
    const b = new Battle({ maxAv: 1000 });
    const team = [ax({ technique: true })];
    const [a] = team.map((m) => b.addCharacter(m));
    const e = b.addEnemy({ def: sleepy() });
    b.start(team);
    expect(e.weaknesses).toContain('wind');
    expect(b.getBuff(e, implantId('wind'))?.sourceId).toBe(a!.id);
  });
});

describe('3.2 light cones', () => {
  it('Make Farewells More Beautiful: Max HP +30%; HP lost on her own turn gives Death Flower (30% DEF ignore, memosprite too); memosprite leaving advances her 12% once per Ultimate', () => {
    const { b, units } = setup([withLc(cas(), makeFarewellsMoreBeautiful), filler('f')], line(1));
    const c = units[0]!;
    expect(b.getStat(c, 'hpPct')).toBeCloseTo(0.3);
    expect(b.getStat(c, 'defIgnore')).toBeCloseTo(0);
    turn(b, c);
    expect(b.getStat(c, 'defIgnore')).toBeCloseTo(0.3);
    castoriceUlt(b, c);
    const nw = netherwingOf(ctxOf(b, c, castorice));
    if (nw) {
      expect(b.getStat(nw, 'defIgnore')).toBeCloseTo(0.3);
      const advanced: number[] = [];
      b.on('actionAdvanced', ({ unit, pct }) => unit.id === c.id && advanced.push(pct));
      b.removeMemosprite(nw, 'test');
      expect(advanced).toEqual([0.12]);
    }
  });

  it('Life Should Be Cast to Flames: 10 Energy at turn start, +60% DMG vs his implanted Weakness, DEF -12% on attacked enemies (one copy)', () => {
    const { b, units, foes } = setup([withLc(ax({ traces: { a2: false, a4: false, a6: false } }), lifeShouldBeCastToFlames)], line(1));
    const a = units[0]!;
    const e = foes[0]!;
    const hit = { attacker: a, target: e, tags: ['basic' as const], element: 'wind' as const };
    expect(b.getStat(a, 'dmgBoost', hit)).toBeCloseTo(0);
    use(b, a, 'basic', e);
    expect(b.getStat(a, 'dmgBoost', hit)).toBeCloseTo(0.6);
    expect(b.getStat(e, 'defReduction')).toBeCloseTo(0.12);
    const energy = a.energy;
    b.on('turnStart', () => undefined);
    noUlts(b, () => internals(b).takeTurn(a, false));
    // 10 (turn start) + 20 (Basic ATK) - no SP left? Either way, at least the 10.
    expect(a.energy).toBeGreaterThanOrEqual(Math.min(140, energy + 10));
  });

  it('The Great Cosmic Enterprise: ATK +8%, +4% DMG per Weakness Type on the target (max 7)', () => {
    const { b, units, foes } = setup([withLc(filler('f', { path: 'erudition' }), theGreatCosmicEnterprise)], line(1, { weaknesses: ['wind', 'fire', 'ice'] }));
    const f = units[0]!;
    expect(b.getStat(f, 'atkPct')).toBeCloseTo(0.08);
    expect(b.getStat(f, 'dmgBoost', { attacker: f, target: foes[0]!, tags: ['basic'], element: 'quantum' })).toBeCloseTo(0.12);
  });
});
