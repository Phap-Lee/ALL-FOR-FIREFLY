/**
 * HSR 3.3 content: Hyacine (and her memosprite Little Ica), Cipher, the two 3.3 light cones and the two cavern
 * sets, and the engine additions they needed (MemospriteDef.offTimeline, BattleApi.countDownBuffs,
 * DamageResult.hpLost, MemospriteAction.slot).
 */
import { describe, expect, it } from 'vitest';
import { valueAt } from '../../core/scaling';
import type { BattleEvents, CharacterBuild, CharacterKit, DamageLogEntry, EnemyDef, LightConeDef, Path, RelicSetDef, TargetType, UnitState } from '../../core/types';
import { Battle } from '../../engine/battle';
import type { TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { acheron } from '../characters/acheron';
import { bronya } from '../characters/bronya';
import { castorice } from '../characters/castorice';
import { A6_VULN, E1_ATK, E2_VULN, FOLLOW_UP, PATRON, SKILL_ATK, WEAKENED, cipher, damageTally, patronOf } from '../characters/cipher';
import { AFTER_RAIN, E2_SPD, TALENT_BUFF, TECHNIQUE_HP, healTally, hyacine, icaOf, inAfterRain } from '../characters/hyacine';
import { tribbie } from '../characters/tribbie';
import { V3_3_CHARACTERS } from '../characters/v3-3';
import { CHARACTERS, PLANAR_SETS, RELIC_SETS } from '../index';
import { ALL_LIGHT_CONES, LIGHT_CONES } from '../lightcones';
import { liesDanceOnTheBreeze } from '../lightcones/nihility';
import { longMayRainbowsAdornTheSky } from '../lightcones/remembrance';
import { warriorGoddessOfSunAndThunder, wavestriderCaptain } from '../relics/cavern';
import { createKitContext } from '../runtime';

const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), technique: false, ...extra });
const bigDummy = (o: Partial<EnemyDef> = {}) => dummyEnemy({ id: 'dummy', rank: 'elite', baseStats: { hp: 1e9, atk: 500, spd: 100 }, ...o });
const sleepy = (o: Partial<EnemyDef> = {}) => bigDummy({ baseStats: { hp: 1e9, atk: 500, spd: 1 }, ...o });
type Internals = { castQueuedUlt(u: UnitState): void; resolveQueue(): void; takeTurn(u: UnitState, extra: boolean): void; performAbility(u: UnitState, slot: string, t: UnitState | undefined, kind: string): void };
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
    internals(b).performAbility(u, slot, target, slot === 'ult' ? 'ult' : 'turn');
    internals(b).resolveQueue();
  });
/** The real Ultimate path (Energy spent, `ultUsed` fired). */
const castUlt = (b: Battle, u: UnitState) => {
  u.energy = b.maxEnergy(u);
  internals(b).castQueuedUlt(u);
  noUlts(b, () => internals(b).resolveQueue());
};
const NO_TRACES = { a2: false, a4: false, a6: false };
const only = (t: 'a2' | 'a4' | 'a6') => ({ ...NO_TRACES, [t]: true });
const fillerKit = (id: string, o: { spd?: number; path?: Path; hp?: number; skillTarget?: TargetType } = {}): CharacterKit => {
  const k = simpleKit({ id, spd: o.spd ?? 1, path: o.path, hp: o.hp, basic: { dmg: 1, toughness: 10 } });
  if (o.skillTarget) k.abilities.skill = { ...k.abilities.skill, target: o.skillTarget, tags: [], params: {}, run: () => undefined };
  return { ...k, policy: { chooseAction: () => ({ slot: 'basic' as const }), wantsUlt: () => true } };
};
const filler = (id: string, o: Parameters<typeof fillerKit>[1] = {}, extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: fillerKit(id, o), build: build(id, extra) });
const withLc = (m: TeamMemberInput, lc: LightConeDef, s: 1 | 2 | 3 | 4 | 5 = 1): TeamMemberInput => ({ ...m, build: { ...m.build, lightCone: { id: lc.id, superimposition: s } }, lightCone: lc });
const withSet = (m: TeamMemberInput, set: RelicSetDef): TeamMemberInput => ({ ...m, build: { ...m.build, relicSets: [{ id: set.id, pieces: 4 }] }, relicSets: [set] });
const withSpd = (spd: number): Partial<CharacterBuild> => ({ relicStats: { spdFlat: spd } });

function setup(team: TeamMemberInput[], enemies: { def: EnemyDef; id?: string; respawn?: boolean }[]): { b: Battle; units: UnitState[]; foes: UnitState[] } {
  const b = new Battle({ maxAv: 1000 });
  const units = team.map((m) => b.addCharacter(m));
  const foes = enemies.map((e) => b.addEnemy(e));
  b.start(team);
  return { b, units, foes };
}
const line = (n: number, o: Partial<EnemyDef> = {}) => Array.from({ length: n }, (_, i) => ({ def: sleepy(o), id: `e${i}` }));
const hya = (extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: hyacine, build: build('hyacine', extra) });
const cip = (extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: cipher, build: build('cipher', extra) });
const hitsSince = (b: Battle, n: number) => b.log.slice(n).filter((e): e is DamageLogEntry => e.type === 'damage');
const ctxOf = (b: Battle, u: UnitState, kit: CharacterKit, extra: Partial<CharacterBuild> = {}) => createKitContext(b, u, kit, build(kit.id, extra), () => undefined);
const heals = (b: Battle) => {
  const list: BattleEvents['healed'][] = [];
  b.on('healed', (h) => list.push(h));
  return list;
};
const sum = (list: DamageLogEntry[]) => list.reduce((a, h) => a + h.damage, 0);

describe('HSR 3.3 catalogue', () => {
  it('registers Hyacine and Cipher (no EX Eidolon) with their signature cones', () => {
    expect(V3_3_CHARACTERS.map((k) => k.id)).toEqual(['hyacine', 'cipher']);
    expect(CHARACTERS.hyacine).toBe(hyacine);
    expect(CHARACTERS.cipher).toBe(cipher);
    for (const k of V3_3_CHARACTERS) {
      expect(k.meta.releasedIn).toBe('3.3');
      expect(k.exEidolon).toBeUndefined();
    }
    expect(LIGHT_CONES[hyacine.signatureLightCone!]).toBe(longMayRainbowsAdornTheSky);
    expect(LIGHT_CONES[cipher.signatureLightCone!]).toBe(liesDanceOnTheBreeze);
  });

  it('has the two 3.3 light cones and two cavern sets (no planar sets)', () => {
    expect(ALL_LIGHT_CONES.filter((l) => l.meta.releasedIn === '3.3').map((l) => l.id).sort()).toEqual(['lies-dance-on-the-breeze', 'long-may-rainbows-adorn-the-sky']);
    expect(Object.values(RELIC_SETS).filter((s) => s.meta.releasedIn === '3.3').map((s) => s.id).sort()).toEqual(['warrior-goddess-of-sun-and-thunder', 'wavestrider-captain']);
    expect(Object.values(PLANAR_SETS).filter((s) => s.meta.releasedIn === '3.3')).toEqual([]);
    expect(longMayRainbowsAdornTheSky.baseStats).toEqual({ hp: 1164.24, atk: 476.28, def: 529.2 });
    expect(liesDanceOnTheBreeze.baseStats).toEqual({ hp: 952.56, atk: 582.12, def: 529.2 });
  });

  it('level tables match nanoka.cc (spot checks at E5 levels)', () => {
    const h = hyacine.abilities;
    expect(valueAt(h.basic.params.dmg!, 7)).toBeCloseTo(0.55);
    expect(valueAt(h.skill.params.heal!, 12)).toBeCloseTo(0.088);
    expect(valueAt(h.ult.params.maxHpFlat!, 12)).toBeCloseTo(667.5);
    expect(valueAt(h.talent!.params.dmg!, 12)).toBeCloseTo(0.88);
    expect(valueAt(h.memoSkill!.params.dmg!, 7)).toBeCloseTo(0.22);
    expect(valueAt(h.memoTalent!.params.heal!, 7)).toBeCloseTo(0.022);
    const c = cipher.abilities;
    expect(valueAt(c.skill.params.dmg!, 12)).toBeCloseTo(2.2);
    expect(valueAt(c.ult.params.dmg!, 12)).toBeCloseTo(1.32);
    expect(valueAt(c.ult.params.blast!, 12)).toBeCloseTo(0.44);
    expect(valueAt(c.talent!.params.dmg!, 12)).toBeCloseTo(1.65);
  });

  it('the 3.3 content fights 500 AV without errors (E0, E6, Technique on/off)', () => {
    for (const [eidolon, technique] of [[0, false], [6, false], [0, true], [6, true]] as const) {
      const b = new Battle({ maxAv: 500 });
      b.addCharacter({ kit: castorice, build: build('castorice', { eidolon, technique }) });
      b.addCharacter(withSet(withLc(hya({ eidolon, technique, ...withSpd(100) }), longMayRainbowsAdornTheSky), warriorGoddessOfSunAndThunder));
      b.addCharacter(withSet(withLc(cip({ eidolon, technique }), liesDanceOnTheBreeze), wavestriderCaptain));
      b.addCharacter({ kit: bronya, build: build('bronya', { eidolon, technique }) });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 30_000, atk: 600, spd: 90 }, toughness: 20, weaknesses: ['quantum'], attackPattern: { single: 1, aoe: 1 } }), id: 'mob1', respawn: true });
      b.addEnemy({ def: bigDummy({ baseStats: { hp: 1e9, atk: 600, spd: 100 }, toughness: 160, weaknesses: ['wind'], attackPattern: { single: 1, aoe: 1 } }) });
      expect(() => b.run()).not.toThrow();
      const labels = b.events.map((e) => e.label ?? '');
      expect(labels.some((l) => l.includes('Rainclouds, Time to Go!'))).toBe(true);
      expect(labels.some((l) => l.includes('Kitty Phantom Thief'))).toBe(true);
      expect(labels.some((l) => l === FOLLOW_UP)).toBe(true);
    }
  });
});

describe('Hyacine', () => {
  const icaFor = (b: Battle, h: UnitState) => icaOf(ctxOf(b, h, hyacine));

  it('Skill: summons Little Ica (50% of her Max HP, no place in the Action Order), +45 Energy the first time, heals 8% + 160 (Ica 10% + 200)', () => {
    const { b, units } = setup([hya({ traces: NO_TRACES }), filler('a')], line(1));
    const [h, a] = units;
    const got = heals(b);
    const max = b.maxHp(h!);
    h!.energy = 0;
    use(b, h!, 'skill');
    const ica = icaFor(b, h!)!;
    expect(ica).toBeDefined();
    expect(b.maxHp(ica)).toBeCloseTo(0.5 * max);
    expect(h!.energy).toBeCloseTo(30 + 15 + 30);
    expect(got.filter((x) => x.target.id === a!.id)[0]!.amount).toBeCloseTo(0.08 * max + 160);
    expect(got.filter((x) => x.target.id === ica.id)[0]!.amount).toBeCloseTo(0.1 * max + 200);
    expect(b.turnOrder().some((x) => (typeof x === 'object' && 'id' in x ? (x as { id: string }).id : x) === ica.id)).toBe(false);
    // Advancing, delaying or speeding it up does nothing and never throws.
    expect(() => {
      b.advanceAction(ica, 1, h!);
      b.addBuff(ica, { id: 'x', name: 'x', kind: 'buff', modifiers: [{ stat: 'spdPct', value: 1 }] }, { source: h! });
      b.removeBuff(ica, 'x');
    }).not.toThrow();
    // Tally = every heal, overheal included. Talent: 1 stack for the whole Skill.
    expect(healTally(h!)).toBeCloseTo(got.reduce((s, x) => s + x.amount, 0));
    expect(b.getBuff(ica, TALENT_BUFF)?.stacks).toBe(1);
    // Second time: no new summon Energy.
    h!.energy = 0;
    use(b, h!, 'skill');
    expect(h!.energy).toBeCloseTo(30);
    expect(b.getBuff(ica, TALENT_BUFF)?.stacks).toBe(2);
    expect(b.getStat(ica, 'dmgBoost')).toBeCloseTo(1.6);
  });

  it('Ultimate: After Rain gives everyone Max HP +30% + 600, and Little Ica attacks right after it with 20% of the tally, then half is cleared', () => {
    const { b, units, foes } = setup([hya({ traces: NO_TRACES }), filler('a', { hp: 2000 })], line(2));
    const [h, a] = units;
    use(b, h!, 'skill');
    const max = b.maxHp(a!);
    const n = b.log.length;
    let before = 0;
    b.on('beforeAttack', () => (before = healTally(h!)));
    castUlt(b, h!);
    expect(inAfterRain(ctxOf(b, h!, hyacine))).toBe(true);
    expect(b.maxHp(a!)).toBeCloseTo(max * 1.3 + 600);
    const hits = hitsSince(b, n);
    expect(hits.map((x) => x.targetId).sort()).toEqual(foes.map((e) => e.id).sort());
    expect(hits.every((x) => x.label.includes('Rainclouds'))).toBe(true);
    expect(hits[0]!.breakdown!.base).toBeCloseTo(0.2 * before);
    expect(hits[1]!.breakdown!.base).toBeCloseTo(0.2 * before);
    expect(healTally(h!)).toBeCloseTo(before / 2);
  });

  it('After Rain lasts for the Ultimate and her next 2 turns (3 attacks); no attack without it', () => {
    const { b, units } = setup([hya({ traces: NO_TRACES })], line(1));
    const h = units[0]!;
    use(b, h, 'skill');
    let attacks = 0;
    b.on('afterAttack', ({ unit }) => { if (unit.kind === 'memosprite') attacks += 1; });
    turn(b, h);
    expect(attacks).toBe(0);
    castUlt(b, h);
    expect(attacks).toBe(1);
    turn(b, h);
    turn(b, h);
    expect(attacks).toBe(3);
    turn(b, h);
    expect(attacks).toBe(3);
    expect(b.getBuff(h, AFTER_RAIN)).toBeUndefined();
  });

  it('Little Ica\'s buffs lose 1 turn per Rainclouds', () => {
    const { b, units } = setup([hya({ traces: NO_TRACES })], line(1));
    const h = units[0]!;
    castUlt(b, h);
    const ica = icaFor(b, h)!;
    expect(b.getBuff(ica, TALENT_BUFF)?.remaining).toBe(1);
  });

  it('only her own kit feeds the tally: a relic heal (Guard of Wuthering Snow) and a teammate\'s heal do not (lee 2026-12-22)', () => {
    const { b, units } = setup([hya({ traces: NO_TRACES }), filler('a')], line(1));
    const [h, a] = units;
    b.heal(h!, h!, 500, 'relic');
    b.heal(a!, h!, 500, 'teammate');
    expect(healTally(h!)).toBe(0);
    use(b, h!, 'skill');
    expect(healTally(h!)).toBeGreaterThan(0);
  });

  it('Take Sky in Hand gives 1 Talent stack, and 2 during After Rain (its team heal is a second heal, lee 2026-12-22)', () => {
    for (const [rain, stacks] of [[false, 1], [true, 2]] as const) {
      const { b, units, foes } = setup([hya({ traces: NO_TRACES }), filler('a', { hp: 5000 }), filler('c', { hp: 5000 })], line(1));
      const [h, a, c] = units;
      if (rain) castUlt(b, h!);
      else use(b, h!, 'skill');
      const ica = icaFor(b, h!)!;
      b.removeBuff(ica, TALENT_BUFF);
      b.consumeHp(a!, 100, 'test');
      b.consumeHp(c!, 100, 'test');
      use(b, a!, 'basic', foes[0]);
      expect(b.getBuff(ica, TALENT_BUFF)?.stacks).toBe(stacks);
    }
  });

  it('Little Ica gets Tempestuous Halt\'s +20% Max HP once, not a second time through her Max HP (lee 2026-12-22)', () => {
    const slow = setup([hya({ traces: NO_TRACES, ...withSpd(150) })], line(1));
    const fast = setup([hya({ traces: only('a6'), ...withSpd(150) })], line(1));
    for (const x of [slow, fast]) use(x.b, x.units[0]!, 'skill');
    const half = 0.5 * slow.b.maxHp(slow.units[0]!);
    expect(slow.b.maxHp(icaFor(slow.b, slow.units[0]!)!)).toBeCloseTo(half);
    expect(fast.b.maxHp(fast.units[0]!)).toBeGreaterThan(slow.b.maxHp(slow.units[0]!));
    expect(fast.b.maxHp(icaFor(fast.b, fast.units[0]!)!)).toBeCloseTo(half * 1.2);
  });

  it('After Rain scales on BASE HP, and its end is not an HP loss (lee 2026-12-22)', () => {
    const { b, units } = setup([hya({ traces: NO_TRACES }), filler('a', { hp: 2000 }, { relicStats: { hpPct: 0.5, hpFlat: 700 } })], line(1));
    const [h, a] = units;
    const before = b.maxHp(a!);
    expect(before).toBeCloseTo(3700);
    castUlt(b, h!);
    expect(b.maxHp(a!)).toBeCloseTo(3700 + 0.3 * 2000 + 600);
    a!.hp = b.maxHp(a!);
    let lost = 0;
    b.on('hpReduced', () => (lost += 1));
    b.removeBuff(h!, AFTER_RAIN);
    expect(a!.hp).toBeCloseTo(3700);
    expect(lost).toBe(0);
  });

  it('Take Sky in Hand: heals allies that lost HP after the action (2% + 20, 4% of its Max HP once); in After Rain everyone gets it too', () => {
    const { b, units, foes } = setup([hya({ traces: NO_TRACES }), filler('a', { hp: 5000 }), filler('c', { hp: 5000 })], line(1));
    const [h, a, c] = units;
    use(b, h!, 'skill');
    const ica = icaFor(b, h!)!;
    const got = heals(b);
    const hp = ica.hp;
    b.consumeHp(a!, 1000, 'test');
    b.consumeHp(a!, 100, 'test');
    b.consumeHp(c!, 500, 'test');
    use(b, a!, 'basic', foes[0]);
    const each = 0.02 * b.maxHp(h!) + 20;
    expect(got.map((x) => x.target.id)).toEqual([a!.id, c!.id]);
    for (const x of got) {
      expect(x.amount).toBeCloseTo(each);
      expect(x.source.id).toBe(ica.id);
    }
    expect(ica.hp).toBeCloseTo(hp - 0.04 * b.maxHp(ica));
    castUlt(b, h!);
    got.length = 0;
    b.consumeHp(a!, 100, 'test');
    use(b, a!, 'basic', foes[0]);
    expect(got.map((x) => x.target.id).sort()).toEqual([a!.id, a!.id, c!.id, h!.id, ica.id].sort());
    // Nothing lost, nothing healed.
    got.length = 0;
    use(b, a!, 'basic', foes[0]);
    expect(got).toEqual([]);
  });

  it('A2: CRIT Rate +100% for both, +25% Outgoing Healing only for allies at 50% HP or lower', () => {
    const { b, units } = setup([hya({ traces: only('a2') }), filler('a', { hp: 5000 }), filler('c', { hp: 5000 })], line(1));
    const [h, a, c] = units;
    a!.hp = 2500;
    const got = heals(b);
    const max = b.maxHp(h!);
    use(b, h!, 'skill');
    const to = (u: UnitState) => got.find((x) => x.target.id === u.id)!.amount;
    expect(to(a!)).toBeCloseTo((0.08 * max + 160) * 1.25);
    expect(to(c!)).toBeCloseTo(0.08 * max + 160);
    expect(b.getStat(h!, 'critRate')).toBeGreaterThanOrEqual(1);
    expect(b.getStat(icaFor(b, h!)!, 'critRate')).toBeGreaterThanOrEqual(1);
  });

  it('A4: Effect RES +50%, Skill dispels 1 debuff from every ally', () => {
    const { b, units } = setup([hya({ traces: only('a4') }), filler('a')], line(1));
    const [h, a] = units;
    for (const id of ['d1', 'd2']) b.addBuff(a!, { id, name: id, kind: 'debuff' }, { source: h! });
    use(b, h!, 'skill');
    expect(a!.buffs.filter((x) => x.def.kind === 'debuff')).toHaveLength(1);
    expect(b.getStat(h!, 'effectRes')).toBeGreaterThanOrEqual(0.5);
  });

  it('A6 + E4: above 200 SPD Max HP +20%, per point +1% Outgoing Healing and (E4) +2% CRIT DMG, at most 200 points', () => {
    const at = (spd: number, eidolon: 0 | 4 = 0) => {
      const plain = setup([hya({ traces: NO_TRACES })], line(1));
      const base = plain.b.total(plain.units[0]!, 'spd');
      const a = setup([hya({ traces: NO_TRACES, eidolon, ...withSpd(spd - base) })], line(1));
      const z = setup([hya({ traces: only('a6'), eidolon, ...withSpd(spd - base) })], line(1));
      const diff = (s: 'hpPct' | 'healBoost' | 'critDmg') => z.b.getStat(z.units[0]!, s) - a.b.getStat(a.units[0]!, s);
      return [diff('hpPct'), diff('healBoost'), diff('critDmg')];
    };
    const close = (got: number[], want: number[]) => got.forEach((x, i) => expect(x).toBeCloseTo(want[i]!));
    close(at(200), [0, 0, 0]);
    close(at(230), [0.2, 0.3, 0]);
    close(at(230, 4), [0.2, 0.3, 0.6]);
    close(at(900, 4), [0.2, 2, 4]);
  });

  it('E1: After Rain Max HP +80% + 600, an attacking ally is healed for 8% of her Max HP. E2: SPD +30% after an HP loss', () => {
    const { b, units, foes } = setup([hya({ traces: NO_TRACES, eidolon: 2 }), filler('a', { hp: 2000 })], line(1));
    const [h, a] = units;
    castUlt(b, h!);
    expect(b.maxHp(a!)).toBeCloseTo(2000 * 1.8 + 600);
    const got = heals(b);
    use(b, a!, 'basic', foes[0]);
    expect(got.filter((x) => x.label.includes('Cradle')).map((x) => [x.target.id, Math.round(x.amount)])).toEqual([[a!.id, Math.round(0.08 * b.maxHp(h!))]]);
    b.consumeHp(a!, 10, 'test');
    expect(b.getBuff(a!, E2_SPD)?.remaining).toBe(2);
    expect(b.getStat(a!, 'spdPct')).toBeCloseTo(0.3);
  });

  it('E6: only 12% of the tally is cleared, all allies RES PEN +20% while Little Ica is out', () => {
    const { b, units } = setup([hya({ traces: NO_TRACES, eidolon: 6 }), filler('a')], line(1));
    const [h, a] = units;
    expect(b.getStat(a!, 'resPen')).toBeCloseTo(0);
    let before = 0;
    b.on('beforeAttack', () => (before = healTally(h!)));
    let after = 0;
    b.on('afterAttack', () => (after = healTally(h!)));
    castUlt(b, h!);
    expect(after / before).toBeGreaterThan(0.87);
    expect(b.getStat(a!, 'resPen')).toBeCloseTo(0.2);
  });

  it('Technique: heals 30% + 600 and Max HP +20% for 2 turns; HP is cut back when it ends', () => {
    const { b, units } = setup([hya({ traces: NO_TRACES, technique: true }), filler('a', { hp: 2000 })], line(1));
    const [h, a] = units;
    expect(b.maxHp(a!)).toBeCloseTo(2400);
    expect(healTally(h!)).toBeGreaterThan(2 * 600);
    a!.hp = 2400;
    b.removeBuff(a!, TECHNIQUE_HP);
    expect(a!.hp).toBeCloseTo(2000);
  });

  it('when Little Ica disappears she advances 30% (the wiki\'s "Fall, Then Take Wing")', () => {
    const { b, units } = setup([hya({ traces: NO_TRACES })], line(1));
    const h = units[0]!;
    use(b, h, 'skill');
    const seen: number[] = [];
    b.on('actionAdvanced', ({ unit, pct }) => { if (unit.id === h.id) seen.push(pct); });
    b.removeMemosprite(icaFor(b, h)!, 'test');
    expect(seen).toEqual([0.3]);
  });
});

describe('Cipher', () => {
  const patron = (b: Battle, c: UnitState) => patronOf(ctxOf(b, c, cipher));

  it('Patron: highest Max HP at the start; her Skill moves it; a dead Patron is replaced', () => {
    const { b, units, foes } = setup([cip({ traces: NO_TRACES })], [
      { def: sleepy({ baseStats: { hp: 500, atk: 1, spd: 1 } }), id: 'small' },
      { def: sleepy({ baseStats: { hp: 5e6, atk: 1, spd: 1 } }), id: 'big' },
      { def: sleepy({ baseStats: { hp: 1e6, atk: 1, spd: 1 } }), id: 'mid' },
    ]);
    const c = units[0]!;
    expect(patron(b, c)?.id).toBe(foes[1]!.id);
    use(b, c, 'skill', foes[2]);
    expect(patron(b, c)?.id).toBe(foes[2]!.id);
    expect(foes.filter((e) => e.buffs.some((x) => x.def.id === PATRON))).toHaveLength(1);
    use(b, c, 'skill', foes[0]);
    // The small one died to that Skill: the biggest one left takes over.
    expect(foes[0]!.alive).toBe(false);
    expect(patron(b, c)?.id).toBe(foes[1]!.id);
  });

  it('Skill: Weaken 10%, ATK +30% before the damage, 200% / 100% ATK, Toughness 20 / 10', () => {
    const { b, units, foes } = setup([cip({ traces: NO_TRACES })], line(2, { weaknesses: ['quantum'], toughness: 300 }));
    const c = units[0]!;
    const atk = b.total(c, 'atk');
    const n = b.log.length;
    use(b, c, 'skill', foes[0]);
    expect(b.getBuff(c, SKILL_ATK)).toBeDefined();
    const hits = hitsSince(b, n);
    const base = (id: string) => hits.filter((x) => x.targetId === id).reduce((s, x) => s + x.breakdown!.base, 0);
    expect(base(foes[0]!.id)).toBeCloseTo(2 * (atk + 0.3 * cipher.baseStats.atk));
    expect(base(foes[1]!.id)).toBeCloseTo(1 * (atk + 0.3 * cipher.baseStats.atk));
    expect(foes[0]!.toughness).toBeCloseTo(280);
    expect(foes[1]!.toughness).toBeCloseTo(290);
    for (const e of foes) if (b.getBuff(e, WEAKENED)) expect(b.getStat(e, 'weaken')).toBeCloseTo(0.1);
  });

  it('tally: 12% of damage on the Patron, 8% elsewhere (A4), no overkill, no True DMG', () => {
    const { b, units, foes } = setup([cip({ traces: only('a4') }), filler('a')], [
      { def: sleepy(), id: 'big' },
      { def: sleepy({ baseStats: { hp: 1e8, atk: 1, spd: 1 } }), id: 'other' },
      { def: sleepy({ baseStats: { hp: 10, atk: 1, spd: 1 } }), id: 'tiny' },
    ]);
    const [c, a] = units;
    let n = b.log.length;
    use(b, a!, 'basic', foes[1]);
    expect(damageTally(c!)).toBeCloseTo(0.08 * sum(hitsSince(b, n)));
    let t = damageTally(c!);
    use(b, a!, 'basic', foes[2]);
    expect(damageTally(c!) - t).toBeCloseTo(0.08 * 10);
    t = damageTally(c!);
    n = b.log.length;
    use(b, a!, 'basic', foes[0]);
    // The ally's hit and Cipher's Follow-up.
    expect(hitsSince(b, n).some((x) => x.label === FOLLOW_UP)).toBe(true);
    expect(damageTally(c!) - t).toBeCloseTo(0.12 * sum(hitsSince(b, n)));
    t = damageTally(c!);
    b.dealDamage({ source: a!, target: foes[0]!, label: 'true', tags: ['trueDmg'], element: 'quantum', scaling: 'atk', multiplier: 0, fixedDamage: 5000 });
    expect(damageTally(c!)).toBeCloseTo(t);
  });

  it('Follow-up: once per her turn after another ally attacks the Patron, 150% ATK, 20 Toughness, 5 Energy; never from her own attacks', () => {
    const { b, units, foes } = setup([cip({ traces: NO_TRACES }), filler('a')], line(2, { weaknesses: ['quantum'], toughness: 3000 }));
    const [c, a] = units;
    const fua = (n: number) => hitsSince(b, n).filter((x) => x.label === FOLLOW_UP);
    let n = b.log.length;
    use(b, c!, 'basic', foes[0]);
    use(b, a!, 'basic', foes[1]);
    expect(fua(n)).toHaveLength(0);
    const tough = foes[0]!.toughness;
    c!.energy = 0;
    use(b, a!, 'basic', foes[0]);
    expect(fua(n)).toHaveLength(4);
    expect(fua(n).reduce((s, x) => s + x.breakdown!.base, 0)).toBeCloseTo(1.5 * b.total(c!, 'atk'));
    expect(tough - foes[0]!.toughness).toBeCloseTo(10 + 20);
    expect(c!.energy).toBeCloseTo(5);
    n = b.log.length;
    use(b, a!, 'basic', foes[0]);
    expect(fua(n)).toHaveLength(0);
    turn(b, c!);
    n = b.log.length;
    use(b, a!, 'basic', foes[0]);
    expect(fua(n)).toHaveLength(4);
  });

  it('Ultimate: 25% of the tally to the main target, 75% split between all targets, then it is cleared (E6: 20% back)', () => {
    for (const eidolon of [0, 6] as const) {
      const { b, units, foes } = setup([cip({ traces: NO_TRACES, eidolon })], line(3));
      const c = units[0]!;
      c.data.cipherTally = 1e7;
      const n = b.log.length;
      let last = 0;
      b.on('damageDealt', ({ result }) => { if (result.request.slot === 'ult') last = damageTally(c); });
      use(b, c, 'ult', foes[1]);
      const trues = hitsSince(b, n).filter((x) => x.label.includes('True DMG'));
      expect(trues.map((x) => x.targetId)).toEqual([foes[1]!.id, foes[1]!.id, foes[0]!.id, foes[2]!.id]);
      expect(trues[1]!.damage).toBeCloseTo((0.75 * last) / 3, 0);
      expect(trues[2]!.damage).toBeCloseTo(trues[1]!.damage);
      expect(trues[0]!.damage).toBeGreaterThan(0.25e7);
      expect(trues[0]!.damage).toBeLessThan(0.2501e7);
      // E4's Additional DMG after the Ultimate starts the next tally, hence the wide margin at E6.
      expect(Math.abs(damageTally(c) - (eidolon >= 6 ? 0.2 * last : 0))).toBeLessThan(eidolon >= 6 ? 1000 : 0.5);
      expect(patron(b, c)?.id).toBe(foes[1]!.id);
    }
  });

  it('A2: 140 / 170 SPD gives CRIT Rate +25% / +50% and tally +50% / +100%; A6: enemies take +40% DMG', () => {
    const at = (spd: number, traces: { a2: boolean; a4: boolean; a6: boolean }) => {
      const base = setup([cip({ traces: NO_TRACES })], line(1));
      const add = spd - base.b.total(base.units[0]!, 'spd');
      const { b, units, foes } = setup([cip({ traces, ...withSpd(add) }), filler('a')], line(1));
      const n = b.log.length;
      b.dealDamage({ source: units[1]!, target: foes[0]!, label: 'x', tags: ['additional'], element: 'quantum', scaling: 'atk', multiplier: 1 });
      return { cr: b.getStat(units[0]!, 'critRate'), rate: damageTally(units[0]!) / sum(hitsSince(b, n)), vuln: b.getStat(foes[0]!, 'vulnerability') };
    };
    const zero = at(139, only('a2'));
    expect(zero.rate).toBeCloseTo(0.12);
    expect(at(140, only('a2')).cr - zero.cr).toBeCloseTo(0.25);
    expect(at(140, only('a2')).rate).toBeCloseTo(0.18);
    expect(at(170, only('a2')).cr - zero.cr).toBeCloseTo(0.5);
    expect(at(170, only('a2')).rate).toBeCloseTo(0.24);
    expect(at(110, only('a6')).vuln).toBeCloseTo(0.4);
  });

  it('A6 marks enemies that join later too, and counts as a debuff Cipher inflicted (Acheron)', () => {
    const { b, units } = setup([cip({ traces: undefined }), { kit: acheron, build: build('acheron') }], [{ def: sleepy({ baseStats: { hp: 1000, atk: 1, spd: 1 } }), id: 'mob', respawn: true }]);
    use(b, units[0]!, 'skill', b.enemies(units[0]!)[0]);
    const now = b.enemies(units[0]!)[0]!;
    expect(b.getBuff(now, A6_VULN)).toBeDefined();
    expect(b.getBuff(now, PATRON)).toBeDefined();
  });

  it('E1: tally x1.5, Follow-up gives ATK +80%. E2: +30% DMG taken. E4: 50% ATK Additional DMG after any attack on the Patron', () => {
    const { b, units, foes } = setup([cip({ traces: NO_TRACES, eidolon: 4, relicStats: { effectHitRate: 2 } }), filler('a')], line(1));
    const [c, a] = units;
    let n = b.log.length;
    use(b, a!, 'basic', foes[0]);
    const hits = hitsSince(b, n);
    expect(damageTally(c!)).toBeCloseTo(0.18 * sum(hits), 3);
    expect(b.getBuff(c!, E1_ATK)?.remaining).toBe(2);
    expect(b.getBuff(foes[0]!, E2_VULN)).toBeDefined();
    // One after the ally's attack, one after her own Follow-up.
    expect(hits.filter((x) => x.label.includes('The Jig Is Up'))).toHaveLength(2);
    n = b.log.length;
    use(b, c!, 'basic', foes[0]);
    expect(hitsSince(b, n).filter((x) => x.label.includes('The Jig Is Up'))).toHaveLength(1);
  });

  it('E2: the hit that lands it does not get the +30%, the next hits of the same attack do (lee 2026-12-22)', () => {
    const { b, units, foes } = setup([cip({ traces: NO_TRACES, eidolon: 2, relicStats: { effectHitRate: 2 } })], line(1));
    const n = b.log.length;
    use(b, units[0]!, 'skill', foes[0]);
    const vuln = hitsSince(b, n).map((x) => x.breakdown!.vulnMult);
    expect(vuln).toHaveLength(6);
    expect(vuln[0]).toBeCloseTo(1);
    for (const v of vuln.slice(1)) expect(v).toBeCloseTo(1.3);
  });

  it('an ally defeats the Patron: the Follow-up goes to the new one, E4 only when that one was hit as the Patron too (lee 2026-12-23)', () => {
    // hp: the first enemy has the highest Max HP, so it is the Patron, but almost no HP left.
    const fight = (targets: number[]) => {
      const { b, units, foes } = setup([cip({ traces: NO_TRACES, eidolon: 4 }), filler('a')], [
        { def: sleepy({ baseStats: { hp: 1e10, atk: 1, spd: 1 } }), id: 'old' },
        { def: sleepy(), id: 'new' },
      ]);
      const [c, a] = units;
      foes[0]!.hp = 10;
      expect(patron(b, c!)?.id).toBe('old');
      b.queueFollowUp(a!, { label: 'x', tags: ['followUp'], run: () => { for (const t of targets.map((i) => foes[i]!)) b.dealDamage({ source: a!, target: t, label: 'x', tags: ['followUp'], element: 'fire', scaling: 'atk', multiplier: 1 }); } });
      const from = b.log.length;
      internals(b).resolveQueue();
      expect(foes[0]!.alive).toBe(false);
      const hits = hitsSince(b, from);
      return { fua: hits.filter((x) => x.label === FOLLOW_UP).map((x) => x.targetId), e4: hits.filter((x) => x.label.includes('The Jig Is Up')).length };
    };
    // Her own Follow-up on the new Patron always adds one E4 hit.
    expect(fight([0])).toEqual({ fua: Array(4).fill('new'), e4: 1 });
    expect(fight([1, 0])).toEqual({ fua: Array(4).fill('new'), e4: 1 });
    expect(fight([0, 1])).toEqual({ fua: Array(4).fill('new'), e4: 2 });
  });

  it('an ally defeats the last enemy: no Follow-up, and it is not used up', () => {
    const { b, units, foes } = setup([cip({ traces: NO_TRACES }), filler('a')], [{ def: sleepy({ baseStats: { hp: 10, atk: 1, spd: 1 } }), id: 'e', respawn: true }]);
    const n = b.log.length;
    use(b, units[1]!, 'basic', foes[0]);
    expect(hitsSince(b, n).some((x) => x.label === FOLLOW_UP)).toBe(false);
    const next = b.enemies(units[0]!)[0]!;
    next.hp = 1e9;
    use(b, units[1]!, 'basic', next);
    expect(hitsSince(b, n).filter((x) => x.label === FOLLOW_UP)).toHaveLength(4);
  });

  it('a Follow-up with no enemy left is cancelled: no Energy, no E1 ATK (lee 2026-12-22)', () => {
    const { b, units, foes } = setup([cip({ traces: NO_TRACES, eidolon: 1 }), filler('a')], line(1));
    const [c, a] = units;
    c!.energy = 0;
    // The Patron dies after the attack that queued the Follow-up, before it plays.
    b.on('afterAction', ({ unit }) => { if (unit.id === a!.id) b.dealDamage({ source: a!, target: foes[0]!, label: 'kill', tags: ['trueDmg'], element: 'quantum', scaling: 'atk', multiplier: 0, fixedDamage: 2e9 }); });
    use(b, a!, 'basic', foes[0]);
    expect(foes[0]!.alive).toBe(false);
    expect(c!.energy).toBe(0);
    expect(b.getBuff(c!, E1_ATK)).toBeUndefined();
  });

  it('E6: teammates and her own Basic ATK stay at 12% (18% with E1)', () => {
    const { b, units, foes } = setup([cip({ traces: NO_TRACES, eidolon: 6 }), filler('a')], line(1));
    const c = units[0]!;
    const seen: Record<string, number> = {};
    let t = 0;
    b.on('damageDealt', ({ result }) => {
      seen[result.request.label] = (damageTally(c) - t) / result.damage;
      t = damageTally(c);
    });
    use(b, c, 'basic', foes[0]);
    use(b, units[1]!, 'basic', foes[0]);
    expect(Object.keys(seen)).toHaveLength(4);
    for (const [label, rate] of Object.entries(seen)) expect(rate).toBeCloseTo((label === FOLLOW_UP ? 0.28 : 0.12) * 1.5);
  });

  it('E6: the Follow-up deals +350% DMG and is tallied at 28%', () => {
    const { b, units, foes } = setup([cip({ traces: NO_TRACES, eidolon: 6 }), filler('a')], line(1));
    const c = units[0]!;
    const rates: number[] = [];
    let t = 0;
    b.on('damageDealt', ({ result }) => {
      if (result.request.label === FOLLOW_UP) {
        rates.push((damageTally(c) - t) / result.damage);
        expect(result.breakdown!.dmgBoostMult).toBeGreaterThanOrEqual(4.5);
      }
      t = damageTally(c);
    });
    use(b, units[1]!, 'basic', foes[0]);
    expect(rates).toHaveLength(4);
    for (const r of rates) expect(r).toBeCloseTo(0.28 * 1.5);
  });

  it('Technique: 100% ATK to all at battle start, tallied at +200%', () => {
    const { b, units } = setup([cip({ traces: only('a4'), technique: true })], line(2));
    const hits = b.log.filter((e): e is DamageLogEntry => e.type === 'damage');
    expect(hits).toHaveLength(2);
    expect(damageTally(units[0]!)).toBeCloseTo(3 * (0.12 + 0.08) * hits[0]!.damage);
  });

  it('counts damage from memosprites, and Tribbie\'s True DMG stays out', () => {
    const { b, units, foes } = setup([cip({ traces: NO_TRACES }), hya({ traces: NO_TRACES }), { kit: tribbie, build: build('tribbie', { eidolon: 1 }) }], line(1));
    const [c, h] = units;
    use(b, units[2]!, 'ult', foes[0]);
    const n = b.log.length;
    const t = damageTally(c!);
    castUlt(b, h!);
    const hits = hitsSince(b, n);
    expect(hits.some((x) => x.label.includes('Rainclouds'))).toBe(true);
    expect(damageTally(c!) - t).toBeCloseTo(0.12 * sum(hits.filter((x) => !x.label.includes('True DMG'))), 2);
  });
});

describe('3.3 light cones', () => {
  it('Long May Rainbows Adorn the Sky: 1% of everyone\'s current HP per ability, paid out as 250% Additional DMG after the memosprite attacks; Memosprite Skill = enemies +18% DMG taken', () => {
    const { b, units, foes } = setup([withLc(hya({ traces: NO_TRACES }), longMayRainbowsAdornTheSky), filler('a', { hp: 10_000 })], line(2));
    const [h, a] = units;
    expect(b.getStat(h!, 'spdPct')).toBeCloseTo(0.18);
    let lost = 0;
    const packets = new Set<number>();
    b.on('hpConsumed', ({ amount, label }) => { if (label.includes('Rainbows')) lost += amount; });
    b.on('hpReduced', ({ packet, by, unit }) => { if (by?.id === h!.id && unit.kind === 'character') packets.add(packet); });
    use(b, h!, 'skill');
    expect(lost).toBeCloseTo(0.01 * (b.maxHp(h!) + b.maxHp(a!)));
    expect(packets.size).toBe(1);
    const n = b.log.length;
    castUlt(b, h!);
    const extra = hitsSince(b, n).filter((x) => x.label.includes('Rainbows'));
    expect(extra.map((x) => x.targetId).sort()).toEqual(foes.map((e) => e.id).sort());
    expect(extra[0]!.breakdown!.base).toBeCloseTo(2.5 * lost);
    for (const e of foes) expect(b.getStat(e, 'vulnerability')).toBeCloseTo(0.18);
  });

  it('Lies Dance on the Breeze: after an attack every enemy DEF -16%, and -8% more at 170 SPD', () => {
    for (const [spd, want] of [[0, 0.16], [100, 0.24]] as const) {
      const { b, units, foes } = setup([withLc(cip({ traces: NO_TRACES, relicStats: { effectHitRate: 2, spdFlat: spd } }), liesDanceOnTheBreeze)], line(2));
      use(b, units[0]!, 'basic', foes[0]);
      for (const e of foes) expect(b.getStat(e, 'defReduction')).toBeCloseTo(want);
      use(b, units[0]!, 'basic', foes[0]);
      for (const e of foes) expect(b.getStat(e, 'defReduction')).toBeCloseTo(want);
    }
  });
});

describe('3.3 relic sets', () => {
  it('Warrior Goddess: healing another ally gives SPD +6% and team CRIT DMG +15%, only once with two wearers', () => {
    const { b, units } = setup([withSet(hya({ traces: NO_TRACES }), warriorGoddessOfSunAndThunder), withSet(filler('a'), warriorGoddessOfSunAndThunder), filler('c')], line(1));
    const [h, a, c] = units;
    const cd = b.getStat(c!, 'critDmg');
    expect(b.getStat(h!, 'spdPct')).toBeCloseTo(0.06);
    b.heal(h!, h!, 100, 'self');
    expect(b.getStat(h!, 'spdPct')).toBeCloseTo(0.06);
    b.heal(h!, c!, 100, 'ally');
    expect(b.getStat(h!, 'spdPct')).toBeCloseTo(0.12);
    expect(b.getStat(c!, 'critDmg') - cd).toBeCloseTo(0.15);
    b.heal(a!, c!, 100, 'ally');
    expect(b.getStat(a!, 'spdPct')).toBeCloseTo(0.12);
    expect(b.getStat(c!, 'critDmg') - cd).toBeCloseTo(0.15);
  });

  it('Wavestrider Captain: 2 Help from allies\' abilities, spent by the Ultimate for ATK +48%', () => {
    const { b, units } = setup([withSet(cip({ traces: NO_TRACES }), wavestriderCaptain), filler('s', { skillTarget: 'singleAlly' }), filler('t', { skillTarget: 'allAllies' })], line(1));
    const [c, s, t] = units;
    expect(b.getStat(c!, 'critDmg')).toBeCloseTo(b.getStat(s!, 'critDmg') + 0.16);
    use(b, s!, 'skill', c);
    use(b, s!, 'skill', t);
    expect(b.getBuff(c!, 'relic.wavestriderHelp')?.stacks).toBe(1);
    castUlt(b, c!);
    expect(b.getStat(c!, 'atkPct')).toBeCloseTo(0);
    use(b, t!, 'skill', c);
    use(b, t!, 'skill', c);
    expect(b.getBuff(c!, 'relic.wavestriderHelp')?.stacks).toBe(2);
    castUlt(b, c!);
    expect(b.getStat(c!, 'atkPct')).toBeCloseTo(0.48);
    expect(b.getBuff(c!, 'relic.wavestriderHelp')).toBeUndefined();
  });
});
