/**
 * HSR 4.0 content: the Path of Elation (Punchline, Aha, Certified Banger), Yao Guang, Sparxie, their 6 light cones and 2 cavern sets.
 */
import { describe, expect, it } from 'vitest';
import type { BattleEvents, CharacterBuild, CharacterKit, DamageBreakdown, DamageLogEntry, DamageTag, EnemyDef, LightConeDef, RelicSetDef, StatKey, UnitState } from '../../core/types';
import { CANNOT_ACT_FLAG, COUP_DE_MAIN_FLAG, DEPARTED_FLAG } from '../../core/types';
import { punchlineMultiplier } from '../../core/damage';
import { Battle, type EnemyInput, type TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { E2_CRIT_DMG, FARMED, LIVESTREAM, THRILL, sparxie } from '../characters/sparxie';
import { GREAT_BOON, RES_PEN, WOE, ZONE, yaoGuang } from '../characters/yaoguang';
import { archer } from '../characters/archer';
import { seele } from '../characters/seele';
import { sparkle } from '../characters/sparkle';
import { V4_0_CHARACTERS } from '../characters/v4-0';
import { certifiedBanger, isCertifiedBanger } from '../elation';
import { CHARACTERS, RELIC_SETS } from '../index';
import { LIGHT_CONES } from '../lightcones';
import { dazzledByAFloweryWorld, FLOWERY, GREAT_FORTUNE, lingeringTear, mushyShroomysAdventures, sneering, STREAM_PROMO, todaysGoodLuck, whenSheDecidedToSee } from '../lightcones/elation';
import { divinerOfDistantReach, everGloriousMagicalGirl } from '../relics/cavern';
import { defaultPolicy } from '../runtime';

const NO_TRACES = { a2: false, a4: false, a6: false };
const only = (t: 'a2' | 'a4' | 'a6') => ({ ...NO_TRACES, [t]: true });
const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), technique: false, traces: NO_TRACES, ...extra });
const sleepy = (o: Partial<EnemyDef> = {}) => dummyEnemy({ id: 'dummy', rank: 'elite', baseStats: { hp: 1e9, atk: 500, spd: 1 }, ...o });
type Internals = { resolveQueue(): void; takeTurn(u: UnitState, extra: boolean): void; performAbility(u: UnitState, slot: string, t: UnitState | undefined, kind: string): void };
const internals = (b: Battle) => b as unknown as Internals;
const turn = (b: Battle, u: UnitState) => {
  internals(b).takeTurn(u, false);
  internals(b).resolveQueue();
};
const use = (b: Battle, u: UnitState, slot: string, target?: UnitState, kind = slot === 'ult' ? 'ult' : 'turn') => {
  internals(b).performAbility(u, slot, target, kind);
  internals(b).resolveQueue();
};
const member = (kit: CharacterKit, extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: { ...kit, policy: { ...(kit.policy ?? defaultPolicy), wantsUlt: () => false } }, build: build(kit.id, extra) });
const withLc = (m: TeamMemberInput, lc: LightConeDef, s: 1 | 2 | 3 | 4 | 5 = 1): TeamMemberInput => ({ ...m, build: { ...m.build, lightCone: { id: lc.id, superimposition: s } }, lightCone: lc });
const withSet = (m: TeamMemberInput, set: RelicSetDef): TeamMemberInput => ({ ...m, build: { ...m.build, relicSets: [{ id: set.id, pieces: 4 }] }, relicSets: [set] });
const ally = (id: string, o: { atk?: number; spd?: number } = {}): TeamMemberInput => {
  const k = simpleKit({ id, spd: o.spd ?? 1, atk: o.atk ?? 1000, maxEnergy: 1e6, basic: { dmg: 1, toughness: 10 } });
  return { kit: { ...k, policy: { chooseAction: () => ({ slot: 'basic' }), wantsUlt: () => false } }, build: build(id) };
};
const line = (n: number, o: Partial<EnemyDef> = {}) => Array.from({ length: n }, (_, i) => ({ def: sleepy(o), id: `e${i}` }));
function setup(team: TeamMemberInput[], foes: EnemyInput[] = line(1), opts: { random?: () => number } = {}) {
  const b = new Battle({ maxAv: 1000 });
  if (opts.random) Object.assign(b, opts); // private in TypeScript: the test decides every roll
  const units = team.map((m) => b.addCharacter(m));
  const enemies = foes.map((e) => b.addEnemy(e));
  const actions: BattleEvents['beforeAction'][] = [];
  b.on('beforeAction', (e) => actions.push(e));
  for (const u of units) u.energy = 0;
  b.start(team);
  const aha = b.units.find((u) => u.defId === 'aha')!;
  return { b, units, self: units[0]!, foes: enemies, foe: enemies[0]!, actions, aha };
}
type Hit = DamageLogEntry & { breakdown: DamageBreakdown };
const hitsSince = (b: Battle, n: number) => b.log.slice(n).filter((e): e is Hit => e.type === 'damage' && !!e.breakdown);
const labelled = (b: Battle, n: number, text: string) => hitsSince(b, n).filter((h) => h.label.includes(text));
const sum = (n: number[]) => n.reduce((a, x) => a + x, 0);
/** A stat of `u`; with a tag, as for a hit of that kind on itself. */
const stat = (b: Battle, u: UnitState, s: StatKey | 'atk' | 'spd', tag?: DamageTag) =>
  s === 'atk' || s === 'spd' ? b.total(u, s) : b.getStat(u, s, tag && { attacker: u, target: u, element: 'physical', tags: [tag] });
/** Elation DMG level multiplier at Lv80. */
const LEVEL = 7535.107;

describe('registry', () => {
  it('has the 2 characters, 6 light cones and 2 sets of 4.0', () => {
    for (const k of V4_0_CHARACTERS) expect(CHARACTERS[k.id]).toBe(k);
    expect(V4_0_CHARACTERS.map((k) => k.id).sort()).toEqual(['sparxie', 'yaoguang']);
    expect(Object.values(LIGHT_CONES).filter((l) => l.meta?.releasedIn === '4.0').length).toBe(6);
    expect(Object.values(RELIC_SETS).filter((s) => s.meta?.releasedIn === '4.0').length).toBe(2);
    expect(LIGHT_CONES[yaoGuang.signatureLightCone!]).toBe(whenSheDecidedToSee);
    expect(LIGHT_CONES[sparxie.signatureLightCone!]).toBe(dazzledByAFloweryWorld);
  });
});

describe('Punchline, Aha and Certified Banger (engine)', () => {
  it('a team without Elation characters has no Aha and no Punchline', () => {
    const { b, aha } = setup([ally('a')]);
    expect(aha).toBeUndefined();
    expect(b.punchline).toBe(0);
    b.queueAhaExtraTurn(b.units[0]!, 20);
    internals(b).resolveQueue();
    expect(b.log.some((l) => l.type === 'note' && l.text.includes('Aha'))).toBe(false);
  });

  it('battle start: 1 Punchline and 20 Certified Banger per Elation character', () => {
    const { b, units } = setup([member(yaoGuang), member(sparxie), ally('a')]);
    expect(b.punchline).toBe(2);
    expect(units.map(certifiedBanger)).toEqual([20, 20, 0]);
  });

  it("Aha's SPD follows the Elation characters' SPD: 80 + 1/5 of the fastest + 1/10 of the second", () => {
    const { b, units, aha } = setup([member(yaoGuang), member(sparxie), ally('fast', { spd: 300 })]);
    const [y, s] = [stat(b, units[0]!, 'spd'), stat(b, units[1]!, 'spd')].sort((p, q) => q - p) as [number, number];
    const spd = 80 + y / 5 + s / 10;
    expect(b.timeline.speedOf(aha.id)).toBeCloseTo(spd, 9);
    expect(b.timeline.avUntilTurn(aha.id)).toBeCloseTo(10000 / spd, 9);
  });

  it("Aha's turn: Elation Skills by Participant ID, then Certified Banger, reset and 1 Punchline each", () => {
    const { b, units, aha, actions } = setup([member(sparxie), member(yaoGuang)]);
    const turns: string[] = [];
    b.on('turnStart', ({ unit }) => turns.push(unit.id));
    b.gainPunchline(10);
    turn(b, aha);
    expect(actions.filter((a) => a.slot === 'elationSkill').map((a) => a.unit.id)).toEqual(['yaoguang', 'sparxie']);
    expect(b.punchline).toBe(2);
    expect(units.map(certifiedBanger)).toEqual([20 + 12, 20 + 12]);
    expect(units[0]!.buffs.filter(isCertifiedBanger).length).toBe(2);
    expect(turns).toEqual([]);
  });

  it('each Certified Banger runs out by itself after 2 turns of its holder', () => {
    const { b, self, aha } = setup([member(yaoGuang)]);
    turn(b, self);
    b.gainPunchline(9);
    const taken = b.punchline;
    turn(b, aha);
    expect(certifiedBanger(self)).toBe(20 + taken);
    turn(b, self);
    expect(certifiedBanger(self)).toBe(taken);
    turn(b, self);
    expect(certifiedBanger(self)).toBe(0);
  });

  it("an extra turn of Aha uses its fixed Punchline and leaves the team's alone", () => {
    const { b, self } = setup([member(yaoGuang)]);
    b.gainPunchline(29);
    const n = b.log.length;
    b.queueAhaExtraTurn(self, 60);
    internals(b).resolveQueue();
    const main = labelled(b, n, 'Let Thy Fortune')[0]!;
    expect(main.breakdown.punchlineMult).toBeCloseTo(2, 12);
    expect(b.punchline).toBe(30);
    expect(certifiedBanger(self)).toBe(80);
  });

  it('is what it says: level x multiplier x Elation x Punchline, no ATK and no DMG Boost', () => {
    const { b, self, foe, aha } = setup([member(yaoGuang, { relicStats: { elation: 0.4, dmgBoost: 5, atkPct: 9 } })]);
    b.gainPunchline(59);
    const n = b.log.length;
    turn(b, aha);
    const h = labelled(b, n, 'Let Thy Fortune')[0]!;
    const z = h.breakdown;
    expect(z.base).toBeCloseTo(LEVEL * 1, 6);
    expect(z.dmgBoostMult).toBe(1);
    expect(z.elationMult).toBeCloseTo(1 + stat(b, self, 'elation'), 9);
    expect(z.punchlineMult).toBeCloseTo(punchlineMultiplier(60), 9);
    expect(h.damage).toBeCloseTo(z.base * z.critMult * z.elationMult! * z.punchlineMult! * z.defMult * z.resMult * z.vulnMult * z.brokenMult * z.dmgReductionMult, 4);
    expect(b.getBuff(foe, WOE)).toBeTruthy();
  });

  it('Elation Skills left over when a group dies go on against the enemy that comes in next', () => {
    const { b, aha, actions } = setup([member(yaoGuang), member(sparxie)], [{ def: sleepy({ baseStats: { hp: 1, atk: 1, spd: 1 } }), id: 'e0', respawn: true }]);
    const n = b.log.length;
    turn(b, aha);
    expect(actions.filter((a) => a.slot === 'elationSkill').length).toBe(2);
    expect(labelled(b, n, 'Signal Overflow').length).toBeGreaterThan(0);
  });

  it('no enemy left: the other Elation Skills are skipped, Certified Banger still comes', () => {
    const { b, units, aha, actions } = setup([member(yaoGuang), member(sparxie)], line(1, { baseStats: { hp: 1, atk: 1, spd: 1 } }));
    turn(b, aha);
    expect(actions.filter((a) => a.slot === 'elationSkill').length).toBe(1);
    expect(units.map(certifiedBanger)).toEqual([22, 22]);
  });

  it('a character sent away misses the Elation Skill and its Certified Banger', () => {
    const { b, units, actions } = setup([member(yaoGuang), member(sparxie), ally('p')]);
    b.addBuff(units[1]!, { id: 'x.away', name: 'x', kind: 'neutral', flags: [DEPARTED_FLAG, CANNOT_ACT_FLAG] }, { source: units[2]!, field: true });
    turn(b, b.units.find((u) => u.defId === 'aha')!);
    expect(actions.filter((a) => a.slot === 'elationSkill').map((a) => a.unit.id)).toEqual(['yaoguang']);
    expect(units.map(certifiedBanger)).toEqual([22, 20, 0]);
  });

  it('removes crowd control from the Elation characters first', () => {
    const { b, self, aha, actions } = setup([member(yaoGuang)]);
    b.addBuff(self, { id: 'x.freeze', name: 'Freeze', kind: 'debuff', duration: 5, flags: ['skipTurn'] }, { source: self });
    turn(b, aha);
    expect(b.getBuff(self, 'x.freeze')).toBeUndefined();
    expect(actions.filter((a) => a.slot === 'elationSkill').length).toBe(1);
  });
});

describe('Yao Guang', () => {
  it('Zone: 20% of her Elation for all allies, 3 Punchline per Basic ATK / Skill, never feeds itself', () => {
    const { b, self, units } = setup([member(yaoGuang, { relicStats: { elation: 0.4 } }), ally('a')]);
    const before = stat(b, self, 'elation');
    use(b, self, 'skill', self);
    expect(b.punchline).toBe(1 + 3);
    expect(stat(b, units[1]!, 'elation')).toBeCloseTo(0.2 * before, 9);
    expect(stat(b, self, 'elation')).toBeCloseTo(1.2 * before, 9);
    use(b, self, 'basic', b.units.find((u) => u.id === 'e0'));
    expect(b.punchline).toBe(7);
  });

  it('Zone lasts until the start of her 3rd turn after the cast', () => {
    const { b, self } = setup([member(yaoGuang)]);
    turn(b, self);
    expect(b.getBuff(self, ZONE)).toBeTruthy();
    turn(b, self);
    turn(b, self);
    expect(b.getBuff(self, ZONE)).toBeTruthy();
    const seen: boolean[] = [];
    b.on('beforeAction', ({ unit }) => { if (unit === self) seen.push(!!b.getBuff(self, ZONE)); });
    turn(b, self);
    expect(seen).toEqual([false]);
  });

  it('Ultimate: 5 Punchline, 20% RES PEN and an extra turn of Aha with 20 Punchline', () => {
    const { b, self, units } = setup([member(yaoGuang), member(sparxie)]);
    const n = b.log.length;
    use(b, self, 'ult', self);
    expect(b.punchline).toBe(2 + 5);
    for (const u of units) expect(b.getBuff(u, RES_PEN)).toBeTruthy();
    expect(labelled(b, n, 'Let Thy Fortune')[0]!.breakdown.punchlineMult).toBeCloseTo(punchlineMultiplier(20), 9);
    expect(units.map(certifiedBanger)).toEqual([40, 40]);
  });

  it("Great Boon: 20% Elation DMG on an ally's attack, of the attacker's own, with the higher Elation; 2 if it cost Skill Points", () => {
    const { b, self, units, foe } = setup([member(yaoGuang, { relicStats: { elation: 0.4 } }), ally('a')]);
    const a = units[1]!;
    let n = b.log.length;
    use(b, a, 'basic', foe);
    const boon = labelled(b, n, GREAT_BOON);
    expect(boon.length).toBe(1);
    expect(boon[0]!.sourceUnitId).toBe('a');
    expect(boon[0]!.breakdown.base).toBeCloseTo(LEVEL * 0.2, 6);
    expect(boon[0]!.breakdown.elationMult).toBeCloseTo(1 + stat(b, self, 'elation'), 9);
    expect(boon[0]!.breakdown.punchlineMult).toBeCloseTo(punchlineMultiplier(20), 9);
    b.on('beforeAction', ({ unit }) => { if (unit === a) b.gainSP(-1, a); });
    n = b.log.length;
    use(b, a, 'basic', foe);
    expect(labelled(b, n, GREAT_BOON).length).toBe(2);
  });

  it("Great Boon: 2 on Sparxie's Enhanced Basic ATK (her livestream paid), none on the livestream itself", () => {
    const { b, units, foe } = setup([member(yaoGuang), member(sparxie)], line(1), { random: () => 0.999 });
    const s = units[1]!;
    b.gainSP(1 - b.sp);
    let n = b.log.length;
    use(b, s, 'skill', s);
    expect(labelled(b, n, GREAT_BOON).length).toBe(0);
    n = b.log.length;
    use(b, s, 'enhancedBasic', foe);
    expect(labelled(b, n, GREAT_BOON).length).toBe(2);
    n = b.log.length;
    use(b, s, 'basic', foe);
    expect(labelled(b, n, GREAT_BOON).length).toBe(1);
  });

  it('Great Boon: of a Coup de Main, 1 on the free copy and 2 on the original', () => {
    const { b, units, foe } = setup([member(yaoGuang), member(seele)]);
    const s = units[1]!;
    const counts: [boolean, number][] = [];
    let n = 0;
    b.on('beforeAction', () => { n = b.log.length; });
    b.on('afterAction', ({ unit, slot, copy }) => { if (unit === s && slot === 'skill') counts.push([!!copy, labelled(b, n, GREAT_BOON).length]); });
    b.addBuff(s, { id: 'x.coup', name: 'x', kind: 'buff', flags: [COUP_DE_MAIN_FLAG] }, { source: units[0]! });
    turn(b, s);
    expect(counts).toEqual([[true, 1], [false, 2]]);
    expect(foe.alive).toBe(true);
  });

  it('no Certified Banger, no Great Boon', () => {
    const { b, self, units, foe } = setup([member(yaoGuang), ally('a')]);
    turn(b, self);
    turn(b, self);
    expect(certifiedBanger(self)).toBe(0);
    const n = b.log.length;
    use(b, units[1]!, 'basic', foe);
    expect(labelled(b, n, GREAT_BOON).length).toBe(0);
  });

  it('Elation Skill: Vulnerability first, 100% to all and 5 bounces of 20%', () => {
    const { b, aha } = setup([member(yaoGuang)], line(3));
    const n = b.log.length;
    turn(b, aha);
    const hits = labelled(b, n, 'Let Thy Fortune');
    expect(hits.length).toBe(3 + 5);
    for (const h of hits) expect(h.breakdown.vulnMult).toBeCloseTo(1.16, 9);
    expect(hits.slice(3).every((h) => Math.abs(h.breakdown.base - LEVEL * 0.2) < 1e-6)).toBe(true);
  });

  it('A2: 30% at 120 SPD, +1% per whole SPD above', () => {
    const at = (spdFlat: number) => {
      const on = setup([member(yaoGuang, { traces: only('a2'), relicStats: { spdFlat } })]);
      const off = setup([member(yaoGuang, { relicStats: { spdFlat } })]);
      return stat(on.b, on.self, 'elation') - stat(off.b, off.self, 'elation');
    };
    const plain = setup([member(yaoGuang)]);
    const spd = stat(plain.b, plain.self, 'spd');
    expect(at(119.5 - spd)).toBeCloseTo(0, 9);
    expect(at(120 - spd)).toBeCloseTo(0.3, 9);
    expect(at(150.9 - spd)).toBeCloseTo(0.6, 9);
    expect(at(320 - spd)).toBeCloseTo(2.3, 9);
    expect(at(400 - spd)).toBeCloseTo(2.3, 9);
  });

  it('A4: 60% CRIT DMG and a Skill Point per Elation Skill; A6: Certified Banger lasts 3 turns', () => {
    const { b, self, aha } = setup([member(yaoGuang, { traces: only('a4') })]);
    const sp = b.sp;
    turn(b, aha);
    expect(b.sp).toBe(sp + 1);
    expect(stat(b, self, 'critDmg')).toBeCloseTo(0.5 + 0.6, 9);
    const six = setup([member(yaoGuang, { traces: only('a6') })]);
    expect(six.self.buffs.find(isCertifiedBanger)!.remaining).toBe(3);
  });

  it('Technique: the Skill at the start of the battle for free', () => {
    const { b, self } = setup([member(yaoGuang, { technique: true })]);
    expect(b.getBuff(self, ZONE)).toBeTruthy();
    expect(b.sp).toBe(3);
    expect(b.punchline).toBe(4);
  });

  it('Eidolons: E1 40 Punchline and DEF ignore, E2 SPD, E4 x1.5 only in her extra turn, E6 merrymake and double multipliers', () => {
    const e1 = setup([member(yaoGuang, { eidolon: 1 })]);
    let n = e1.b.log.length;
    use(e1.b, e1.self, 'ult', e1.self);
    expect(labelled(e1.b, n, 'Let Thy Fortune')[0]!.breakdown.punchlineMult).toBeCloseTo(punchlineMultiplier(40), 9);
    expect(stat(e1.b, e1.self, 'defIgnore', 'elation')).toBeCloseTo(0.2, 9);
    expect(stat(e1.b, e1.self, 'defIgnore', 'basic')).toBe(0);

    const e2 = setup([member(yaoGuang, { eidolon: 2 }), ally('a', { spd: 100 })]);
    use(e2.b, e2.self, 'skill', e2.self);
    expect(stat(e2.b, e2.units[1]!, 'spd')).toBeCloseTo(112, 9);

    const e4 = setup([member(yaoGuang, { eidolon: 4 })]);
    n = e4.b.log.length;
    turn(e4.b, e4.aha);
    expect(labelled(e4.b, n, 'Let Thy Fortune')[0]!.breakdown.finalMult).toBeUndefined();
    n = e4.b.log.length;
    use(e4.b, e4.self, 'ult', e4.self);
    expect(labelled(e4.b, n, 'Let Thy Fortune')[0]!.breakdown.finalMult).toBeCloseTo(1.5, 9);
    for (const h of labelled(e4.b, n, GREAT_BOON)) expect(h.breakdown.finalMult).toBeUndefined();

    const e5 = setup([member(yaoGuang, { eidolon: 5 })]);
    const e6 = setup([member(yaoGuang, { eidolon: 6 })]);
    const first = (s: typeof e6): DamageBreakdown => { const m = s.b.log.length; turn(s.b, s.aha); return labelled(s.b, m, 'Let Thy Fortune')[0]!.breakdown; };
    const five = first(e5);
    const six = first(e6);
    expect(six.base).toBeCloseTo(2 * five.base, 6);
    expect(six.merrymakeMult).toBeCloseTo(1.25, 9);
  });
});

describe('Sparxie', () => {
  /** Never "Straight Fire" by luck (only by pity). */
  const unlucky = { random: () => 0.999 };
  const live = (extra: Partial<CharacterBuild> = {}, sp = 5, foes = line(3), more: TeamMemberInput[] = [], opts: Parameters<typeof setup>[2] = unlucky) => {
    const s = setup([member(sparxie, extra), ...more], foes, opts);
    s.b.gainSP(sp - s.b.sp);
    return s;
  };

  it('Engagement Farming: 1 Skill Point each, pity on the 3rd, 2 Skill Points and 2 Punchline for a "Straight Fire"', () => {
    const { b, self } = live();
    const p = b.punchline;
    use(b, self, 'skill', self);
    // 5 SP: 2 bangers, the 3rd is Straight Fire (+2 SP), then 4 more bangers.
    expect(self.data[FARMED]).toBe(7);
    expect(b.sp).toBe(0);
    expect(b.punchline - p).toBe(6 * 1 + 2);
    expect(b.getBuff(self, LIVESTREAM)).toBeTruthy();
  });

  it('later pity comes with the 7th use since the last one, counted across livestreams', () => {
    const { b, self, foe } = live({}, 5);
    use(b, self, 'skill', self);
    use(b, self, 'enhancedBasic', foe);
    b.gainSP(3 - b.sp);
    const p = b.punchline;
    use(b, self, 'skill', self);
    // 4 misses are left from before: 2 more, then Straight Fire, then 2 with its Skill Points.
    expect(self.data[FARMED]).toBe(5);
    expect(b.punchline - p).toBe(4 + 2);
  });

  it('3 per livestream beats pity, and the pity it saved up comes first in the next livestream and starts over', () => {
    const s = { random: () => 0 };
    const { b, self, foe } = live({}, 5, line(1), [], s);
    self.resources[THRILL] = 30;
    use(b, self, 'skill', self);
    // Draws 4 to 20 are 17 Unreal Bangers in a row, far past the pity of 7.
    use(b, self, 'enhancedBasic', foe);
    Object.assign(b, { random: () => 0.999 });
    self.resources[THRILL] = 0;
    b.gainSP(1 - b.sp);
    const p = b.punchline;
    use(b, self, 'skill', self);
    // Straight Fire by pity at once, then its 2 Skill Points buy 2 misses: the counter started over.
    expect(b.punchline - p).toBe(2 + 1 + 1);
  });

  it('at most 3 "Straight Fires" and 20 uses per livestream', () => {
    const { b, self } = live({}, 5, line(1), [], { random: () => 0 });
    self.resources[THRILL] = 30;
    const p = b.punchline;
    use(b, self, 'skill', self);
    expect(self.data[FARMED]).toBe(20);
    expect(b.punchline - p).toBe(3 * 2 + 17);
  });

  it('the Skill does not count as using a Skill and does not end the turn', () => {
    const { b, self, actions } = live();
    turn(b, self);
    const mine = actions.filter((a) => a.unit === self);
    expect(mine.map((a) => a.slot)).toEqual([undefined, 'enhancedBasic']);
    expect(b.getBuff(self, LIVESTREAM)).toBeUndefined();
    // The Enhanced Basic ATK gives 1 Skill Point (nanoka, lee 2026-12-23).
    expect(b.sp).toBe(1);
  });

  it('gifts come from a pool of 28 without putting them back: 3/28 at first, then 3/27', () => {
    const gained = (roll: number) => {
      // Misses its first draw only when the roll is above the chance.
      const s = live({}, 1, line(1), [], { random: () => roll });
      const p = s.b.punchline;
      use(s.b, s.self, 'skill', s.self);
      return s.b.punchline - p;
    };
    expect(gained(3 / 28 + 0.0005)).toBe(1);
    // Straight Fire at once: 2 Punchline, 2 Skill Points for 2 more draws at 2/27 and 2/26, both miss.
    expect(gained(3 / 28 - 0.0005)).toBe(2 + 1 + 1);
    // 2 Skill Points: the second draw has 3/27.
    const two = live({}, 2, line(1), [], { random: () => 3 / 27 - 0.0005 });
    use(two.b, two.self, 'skill', two.self);
    expect(two.self.data[FARMED]).toBe(4);
  });

  it("Aha's extra turn: her Elation Skill reads the fixed 20, while A6 and E1 read the team's own Punchline", () => {
    const { b, self, units } = live({ eidolon: 1, traces: only('a6') }, 3, line(1), [member(yaoGuang)]);
    b.gainPunchline(3);
    const n = b.log.length;
    let during: number[] = [];
    b.on('beforeAction', ({ unit, slot }) => { if (unit === self && slot === 'elationSkill') during = [b.punchline, stat(b, self, 'resPen'), stat(b, self, 'critDmg')]; });
    use(b, units[1]!, 'ult', units[1]);
    for (const h of labelled(b, n, 'Signal Overflow')) expect(h.breakdown.punchlineMult).toBeCloseTo(punchlineMultiplier(20), 9);
    expect(during[0]).toBe(10);
    expect(during[1]).toBeCloseTo(0.2 + 0.15, 9);
    expect(during[2]).toBeCloseTo(0.5 + 0.133 + 0.8, 9);
  });

  it('A2 leaves converted ATK out and counts ATK%', () => {
    const { b, self } = live({ traces: only('a2') });
    const base = stat(b, self, 'elation');
    b.addBuff(self, { id: 'x.converted', name: 'x', kind: 'buff', modifiers: [{ stat: 'atkFlat', value: 5000, conversion: true }] }, { source: self });
    expect(stat(b, self, 'elation')).toBeCloseTo(base, 9);
    b.addBuff(self, { id: 'x.pct', name: 'x', kind: 'buff', modifiers: [{ stat: 'atkPct', value: 9 }] }, { source: self });
    expect(stat(b, self, 'elation')).toBeCloseTo(base + 0.8, 9);
  });

  it('Enhanced Basic: +20% / +10% per use, and Elation DMG with one more instance per use', () => {
    const { b, self, foes } = live();
    use(b, self, 'skill', self);
    const n = b.log.length;
    use(b, self, 'enhancedBasic', foes[1]);
    const atk = stat(b, self, 'atk');
    const main = labelled(b, n, 'Bloom!').filter((h) => h.targetId === 'e1');
    expect(sum(main.map((h) => h.breakdown.base))).toBeCloseTo(atk * (1 + 7 * 0.2), 4);
    const side = labelled(b, n, 'Bloom!').filter((h) => h.targetId === 'e0');
    expect(sum(side.map((h) => h.breakdown.base))).toBeCloseTo(atk * (0.5 + 7 * 0.1), 4);
    const elation = labelled(b, n, 'Sleight of Sparx Hand');
    expect(elation.map((h) => +(h.breakdown.base / LEVEL).toFixed(6)).slice(0, 3).sort()).toEqual([0.2, 0.2, 0.4]);
    expect(elation.length).toBe(3 + 7);
    expect(elation[0]!.breakdown.punchlineMult).toBeCloseTo(punchlineMultiplier(20), 9);
  });

  it('Thrill pays before Skill Points and counts as consuming them', () => {
    const { b, self } = live({}, 1);
    self.resources[THRILL] = 2;
    const spent: [number, boolean][] = [];
    b.on('spChanged', ({ delta, by, offset }) => { if (delta < 0 && by === self) spent.push([delta, !!offset]); });
    use(b, self, 'skill', self);
    expect(spent.slice(0, 3)).toEqual([[-1, true], [-1, true], [-1, false]]);
    expect(self.resources[THRILL]).toBe(0);
  });

  it('Ultimate: (0.6 x Elation + 50%) ATK and 48% Elation DMG; A4 gives Punchline and Thrill', () => {
    const { b, self } = live({ traces: only('a4') }, 3, line(2), [member(yaoGuang)]);
    const p = b.punchline;
    const n = b.log.length;
    use(b, self, 'ult', undefined);
    expect(b.punchline - p).toBe(2 + 4);
    expect(self.resources[THRILL]).toBe(1);
    const hit = labelled(b, n, "Party's Wildin'")[0]!;
    expect(hit.breakdown.base).toBeCloseTo(stat(b, self, 'atk') * (0.6 * stat(b, self, 'elation') + 0.5), 4);
    expect(labelled(b, n, 'Sleight of Sparx Hand').map((h) => +(h.breakdown.base / LEVEL).toFixed(6))).toEqual([0.48, 0.48]);
  });

  it('Elation Skill: 50% to all, 20 bounces of 25%, 2 Thrill; E6 adds the Punchline taken into account', () => {
    const { b, self, aha } = live({}, 3, line(2));
    let n = b.log.length;
    turn(b, aha);
    expect(labelled(b, n, 'Signal Overflow').length).toBe(2 + 20);
    expect(self.resources[THRILL]).toBe(2);
    const six = live({ eidolon: 6 }, 3, line(2));
    six.b.gainPunchline(11);
    const taken = six.b.punchline;
    n = six.b.log.length;
    turn(six.b, six.aha);
    expect(labelled(six.b, n, 'Signal Overflow').length).toBe(2 + 20 + taken);
  });

  it('A2: 5% Elation per 100 ATK above 2000, up to 80%; A6: 8% CRIT DMG per Punchline, up to 80%', () => {
    const base = live({});
    const without = stat(base.b, base.self, 'elation');
    const at = (atk: number) => {
      const s = live({ traces: only('a2'), relicStats: { atkFlat: atk - stat(base.b, base.self, 'atk') } });
      return stat(s.b, s.self, 'elation') - without;
    };
    expect(at(1999)).toBeCloseTo(0, 9);
    expect(at(2199)).toBeCloseTo(0.05, 9);
    expect(at(9000)).toBeCloseTo(0.8, 9);
    const a6 = live({ traces: only('a6') }, 3, line(1), [ally('a')]);
    const p = a6.b.punchline;
    expect(stat(a6.b, a6.units[1]!, 'critDmg')).toBeCloseTo(0.5 + 0.08 * p, 9);
    a6.b.gainPunchline(50);
    expect(stat(a6.b, a6.units[1]!, 'critDmg')).toBeCloseTo(1.3, 9);
  });

  it('E1: 5 Punchline after an Aha Instant; E2: 2 Thrill, an extra turn and CRIT DMG per Thrill', () => {
    const e1 = live({ eidolon: 1 });
    turn(e1.b, e1.aha);
    expect(e1.b.punchline).toBe(1 + 5);
    expect(stat(e1.b, e1.self, 'resPen')).toBeCloseTo(0.09, 9);
    const e2 = live({ eidolon: 2 });
    let extra = 0;
    e2.b.on('extraTurnStart', ({ unit }) => { if (unit === e2.self) extra++; });
    turn(e2.b, e2.aha);
    expect(extra).toBe(1);
    expect(e2.b.getBuff(e2.self, E2_CRIT_DMG)!.stacks).toBe(4);
  });

  it('Technique: 50% ATK to all and 2 Skill Points', () => {
    const { b } = setup([member(sparxie, { technique: true })], line(2));
    expect(labelled(b, 0, 'Content Monetization').length).toBe(2);
    expect(b.sp).toBe(5);
  });
});

describe('light cones', () => {
  it('When She Decided to See: Great Fortune at the start and with an Ultimate on allies, 15 fixed Energy per wave', () => {
    const { b, self, units } = setup([withLc(member(yaoGuang), whenSheDecidedToSee), ally('a')]);
    expect(self.energy).toBeCloseTo(15, 9);
    expect(b.getBuff(self, GREAT_FORTUNE)!.remaining).toBe(3);
    expect(stat(b, units[1]!, 'critDmg')).toBeCloseTo(0.5 + 0.3, 9);
    expect(stat(b, units[1]!, 'critRate')).toBeCloseTo(0.05 + 0.1, 9);
    expect(stat(b, self, 'energyRegen')).toBeCloseTo(0.12, 9);
    for (let i = 0; i < 3; i++) turn(b, self);
    expect(stat(b, units[1]!, 'critDmg')).toBeCloseTo(0.5, 9);
    use(b, self, 'ult', self);
    expect(stat(b, units[1]!, 'critDmg')).toBeCloseTo(0.8, 9);
  });

  it('When She Decided to See: an Ultimate on enemies gives nothing', () => {
    const { b, self } = setup([withLc(member(sparxie), whenSheDecidedToSee)]);
    for (let i = 0; i < 3; i++) turn(b, self);
    expect(b.getBuff(self, GREAT_FORTUNE)).toBeUndefined();
    use(b, self, 'ult', undefined);
    expect(b.getBuff(self, GREAT_FORTUNE)).toBeUndefined();
  });

  it('Dazzled by a Flowery World: Max SP per Elation character once, DEF ignore per Skill Point, Stream Promo at 4', () => {
    const { b, self, units } = setup([withLc(member(sparxie), dazzledByAFloweryWorld), withLc(member(yaoGuang), dazzledByAFloweryWorld), ally('a')], line(1), { random: () => 0.999 });
    expect(b.maxSp).toBe(5 + 2);
    b.gainSP(-1, self);
    b.gainSP(-1, units[2]!);
    expect(b.getBuff(self, FLOWERY)!.stacks).toBe(1);
    expect(stat(b, self, 'defIgnore', 'elation')).toBeCloseTo(0.05, 9);
    expect(b.getBuff(self, STREAM_PROMO)).toBeUndefined();
    b.countAsSpSpent(self, 2);
    expect(b.getBuff(self, FLOWERY)!.stacks).toBe(3);
    expect(stat(b, units[2]!, 'elation')).toBeCloseTo(0.2, 9);
    b.countAsSpSpent(self, 9);
    expect(b.getBuff(self, FLOWERY)!.stacks).toBe(4);
  });

  it('Dazzled by a Flowery World: the maximum follows the wearer off the field and back', () => {
    const { b, units } = setup([withLc(member(sparxie), dazzledByAFloweryWorld), withLc(member(yaoGuang), dazzledByAFloweryWorld), ally('p')]);
    const spent: number[] = [];
    b.on('spChanged', ({ delta }) => { if (delta < 0) spent.push(delta); });
    b.gainSP(9);
    expect([b.sp, b.maxSp]).toEqual([7, 7]);
    b.departTeammates(units[2]!);
    expect([b.sp, b.maxSp]).toEqual([5, 5]);
    b.returnTeammates(units[2]!);
    expect([b.sp, b.maxSp]).toEqual([5, 7]);
    expect(spent).toEqual([]);
  });

  it('Dazzled by a Flowery World: another Elation character leaving changes nothing', () => {
    const { b, units } = setup([withLc(member(sparxie), dazzledByAFloweryWorld), member(yaoGuang), ally('p')]);
    b.gainSP(9);
    b.addBuff(units[1]!, { id: 'x.away', name: 'x', kind: 'neutral', flags: [DEPARTED_FLAG, CANNOT_ACT_FLAG] }, { source: units[2]!, field: true });
    expect([b.sp, b.maxSp]).toEqual([7, 7]);
  });

  it('Sparkle and Archer follow the same rule: Skill Points above 5 are lost while they are away, and nobody consumed them', () => {
    const { b, units } = setup([member(sparkle, { eidolon: 4 }), member(archer, { traces: only('a2') }), withLc(member(sparxie), dazzledByAFloweryWorld), ally('p')]);
    const spent: number[] = [];
    b.on('spChanged', ({ delta }) => { if (delta < 0) spent.push(delta); });
    b.gainSP(20);
    expect([b.sp, b.maxSp]).toEqual([11, 11]);
    b.departTeammates(units[3]!);
    expect([b.sp, b.maxSp]).toEqual([5, 5]);
    b.returnTeammates(units[3]!);
    expect([b.sp, b.maxSp]).toEqual([5, 11]);
    expect(spent).toEqual([]);
    expect(b.getBuff(units[0]!, 'sparkle.figment')).toBeUndefined();
    expect(b.getBuff(units[2]!, FLOWERY)).toBeUndefined();
  });

  it('the on-field Skill Point maximum ends when its holder is defeated', () => {
    const { b, units } = setup([member(sparkle), ally('p')]);
    b.gainSP(9);
    units[0]!.alive = false;
    (b as unknown as { emit(e: 'unitDefeated', p: BattleEvents['unitDefeated']): void }).emit('unitDefeated', { unit: units[0]!, tags: [] });
    expect([b.sp, b.maxSp]).toEqual([5, 5]);
  });

  it('Dazzled by a Flowery World: Skill Points of different turns do not add up', () => {
    const { b, self, units } = setup([withLc(member(yaoGuang), dazzledByAFloweryWorld), ally('a')]);
    b.gainSP(-2, units[1]!);
    turn(b, units[1]!);
    b.gainSP(-2, units[1]!);
    expect(b.getBuff(self, STREAM_PROMO)).toBeUndefined();
  });

  it("Today's Good Luck: 12% Elation per Elation Skill, already for its damage, 2 stacks", () => {
    const { b, self, aha } = setup([withLc(member(yaoGuang), todaysGoodLuck)]);
    const base = stat(b, self, 'elation');
    const n = b.log.length;
    turn(b, aha);
    expect(labelled(b, n, 'Let Thy Fortune')[0]!.breakdown.elationMult).toBeCloseTo(1 + base + 0.12, 9);
    turn(b, aha);
    turn(b, aha);
    expect(stat(b, self, 'elation')).toBeCloseTo(base + 0.24, 9);
  });

  it("Mushy Shroomy's Adventures: enemies take 6% more Elation DMG, nothing else", () => {
    const { b, foe, aha } = setup([withLc(member(yaoGuang), mushyShroomysAdventures)]);
    const n = b.log.length;
    turn(b, aha);
    expect(labelled(b, n, 'Let Thy Fortune')[0]!.breakdown.vulnMult).toBeCloseTo(1 + 0.16 + 0.06, 9);
    expect(stat(b, foe, 'vulnerability', 'basic')).toBeCloseTo(0.16, 9);
  });

  it('Lingering Tear: 20% CRIT DMG from 10 Punchline on; Sneering: Elation only during an Aha Instant', () => {
    const tear = setup([withLc(member(yaoGuang), lingeringTear)]);
    const cd = stat(tear.b, tear.self, 'critDmg');
    tear.b.gainPunchline(8);
    expect(stat(tear.b, tear.self, 'critDmg')).toBeCloseTo(cd, 9);
    tear.b.gainPunchline(1);
    expect(stat(tear.b, tear.self, 'critDmg')).toBeCloseTo(cd + 0.2, 9);
    const sneer = setup([withLc(member(yaoGuang), sneering)]);
    const base = stat(sneer.b, sneer.self, 'elation');
    const n = sneer.b.log.length;
    turn(sneer.b, sneer.aha);
    expect(labelled(sneer.b, n, 'Let Thy Fortune')[0]!.breakdown.elationMult).toBeCloseTo(1 + base + 0.16, 9);
    expect(stat(sneer.b, sneer.self, 'elation')).toBeCloseTo(base, 9);
  });
});

describe('relic sets', () => {
  it('Ever-Glorious Magical Girl: 10% DEF ignore for Elation DMG, 1% more per 5 Punchline gained, up to 10', () => {
    const { b, self, aha } = setup([withSet(member(yaoGuang), everGloriousMagicalGirl)]);
    const ignore = () => stat(b, self, 'defIgnore', 'elation');
    expect(b.punchline).toBe(1);
    expect(ignore()).toBeCloseTo(0.1, 9);
    b.gainPunchline(4);
    expect(ignore()).toBeCloseTo(0.11, 9);
    turn(b, aha);
    // The reset takes nothing away, the new 1 Punchline counts: 6.
    b.gainPunchline(4);
    expect(ignore()).toBeCloseTo(0.12, 9);
    b.gainPunchline(500);
    expect(ignore()).toBeCloseTo(0.2, 9);
    expect(stat(b, self, 'defIgnore', 'basic')).toBe(0);
  });

  it('Ever-Glorious Magical Girl: the Punchline after an Aha Instant counts as gained, off-field characters included', () => {
    const { b, self, units, aha } = setup([withSet(member(yaoGuang), everGloriousMagicalGirl), member(sparxie), ally('p')]);
    b.addBuff(units[1]!, { id: 'x.away', name: 'x', kind: 'neutral', flags: [DEPARTED_FLAG, CANNOT_ACT_FLAG] }, { source: units[2]!, field: true });
    b.gainPunchline(1);
    turn(b, aha);
    expect(b.punchline).toBe(2);
    // 2 + 1 + 2 gained = 5: one stack.
    expect(stat(b, self, 'defIgnore', 'elation')).toBeCloseTo(0.11, 9);
  });

  it("Ever-Glorious Magical Girl: after Aha's extra turn only Sparxie's E1 gives Punchline, and it counts", () => {
    const { b, units } = setup([withSet(member(yaoGuang), everGloriousMagicalGirl), member(sparxie, { eidolon: 1 })]);
    const gained: number[] = [];
    b.on('punchlineChanged', ({ delta }) => gained.push(delta));
    b.queueAhaExtraTurn(units[0]!, 20);
    internals(b).resolveQueue();
    expect(gained).toEqual([5]);
    expect(b.punchline).toBe(7);
    expect(stat(b, units[0]!, 'defIgnore', 'elation')).toBeCloseTo(0.11, 9);
  });

  it('Diviner of Distant Reach: CRIT Rate from pre-battle SPD, 10% Elation for the team once', () => {
    const own = setup([member(yaoGuang)]);
    const base = stat(own.b, own.self, 'spd');
    const cr = (spd: number) => {
      const s = setup([withSet(member(yaoGuang, { relicStats: { spdFlat: spd - base - 0.06 * yaoGuang.baseStats.spd } }), divinerOfDistantReach)]);
      return stat(s.b, s.self, 'critRate') - stat(own.b, own.self, 'critRate');
    };
    expect(cr(119)).toBeCloseTo(0, 9);
    expect(cr(120)).toBeCloseTo(0.1, 9);
    expect(cr(160)).toBeCloseTo(0.18, 9);
    const { b, units, aha } = setup([withSet(member(yaoGuang), divinerOfDistantReach), withSet(member(sparxie), divinerOfDistantReach), ally('a')]);
    expect(stat(b, units[2]!, 'elation')).toBe(0);
    turn(b, aha);
    turn(b, aha);
    expect(stat(b, units[2]!, 'elation')).toBeCloseTo(0.1, 9);
  });
});
