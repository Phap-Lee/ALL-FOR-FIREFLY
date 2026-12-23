/**
 * HSR 4.7 content: Aeon ★ Aha, the "Faces of Elation" Traces of the 7 other Elation characters, 2 light cones, 2 planar sets, and the engine
 * additions (docs/ENGINE.md 5zf).
 */
import { describe, expect, it } from 'vitest';
import type { BattleEvents, CharacterBuild, CharacterKit, DamageBreakdown, DamageLogEntry, LightConeDef, RelicSetDef, StatBlock, StatKey, UnitState } from '../../core/types';
import { DEPARTED_FLAG } from '../../core/types';
import { Battle, type TeamMemberInput } from '../../engine/battle';
import { valueAt } from '../../core/scaling';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { DEBT, EMANATOR, FULL_MOON, LAUGHTER_CRIT, WISHPOWER, aeonAha, emanator, emanatorPick } from '../characters/aeonaha';
import { ALONE, FERVOR, WITH_AHA, aventurineWaveflair } from '../characters/aventurinewaveflair';
import { ACCUMULATED, NEXT_ULT, OVERFLOW, PARTY_TRICK, evanescia } from '../characters/evanescia';
import { pearl } from '../characters/pearl';
import { MMR, silverWolfLv999 } from '../characters/silverwolf-lv999';
import { sparxie } from '../characters/sparxie';
import { ULT_CRIT, trailblazerElation, ultTarget } from '../characters/trailblazer-elation';
import { V4_7_CHARACTERS } from '../characters/v4-7';
import { GREAT_BOON, yaoGuang } from '../characters/yaoguang';
import { FACES_OF_ELATION, ascension, certifiedBanger, isCertifiedBanger } from '../elation';
import { CHARACTERS } from '../index';
import { LIGHT_CONES } from '../lightcones';
import { IMPROV_TOUR, seeYouAtTheWorldsEnd, uponTheFirstEchoOfAha } from '../lightcones/elation';
import { PLANAR_SETS, RELIC_SETS } from '../relics';
import { godsMomentOfJoy, subspaceAscCenter } from '../relics/planar';
import { defaultPolicy } from '../runtime';

const NO_TRACES = { a2: false, a4: false, a6: false };
const only = (...t: ('a2' | 'a4' | 'a6')[]) => ({ ...NO_TRACES, ...Object.fromEntries(t.map((x) => [x, true])) });
const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), technique: false, traces: NO_TRACES, ...extra });
type Internals = {
  resolveQueue(): void;
  takeTurn(u: UnitState, extra: boolean): void;
  performAbility(u: UnitState, slot: string, t: UnitState | undefined, kind: string): void;
  emit(event: string, payload: unknown): void;
  ahaSpd(): number;
  timeline: { distanceOf(id: string): number };
};
const internals = (b: Battle) => b as unknown as Internals;
const turn = (b: Battle, u: UnitState) => {
  internals(b).takeTurn(u, false);
  internals(b).resolveQueue();
};
const use = (b: Battle, u: UnitState, slot: string, target?: UnitState, kind = slot === 'ult' ? 'ult' : slot === 'elationSkill' ? 'ahaInstant' : 'turn') => {
  internals(b).performAbility(u, slot, target, kind);
  internals(b).resolveQueue();
};
const left = (b: Battle, u: UnitState) => internals(b).timeline.distanceOf(u.id);
/** The kit with an Ultimate that only comes when a test uses it. */
const member = (kit: CharacterKit, extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: { ...kit, policy: { ...(kit.policy ?? defaultPolicy), wantsUlt: () => false } }, build: build(kit.id, extra) });
const withLc = (m: TeamMemberInput, lc: LightConeDef, s: 1 | 2 | 3 | 4 | 5 = 1): TeamMemberInput => ({ ...m, build: { ...m.build, lightCone: { id: lc.id, superimposition: s } }, lightCone: lc });
const withSet = (m: TeamMemberInput, set: RelicSetDef): TeamMemberInput => ({ ...m, build: { ...m.build, relicSets: [{ id: set.id, pieces: 2 }] }, relicSets: [set] });
const ally = (id: string, relicStats: StatBlock = {}): TeamMemberInput => {
  const k = simpleKit({ id, spd: 1, atk: 1000, hp: 10000, maxEnergy: 200, basic: { dmg: 1, toughness: 10 } });
  return { kit: { ...k, policy: { chooseAction: () => ({ slot: 'basic' }), wantsUlt: () => false } }, build: { ...build(id), relicStats } };
};
function setup(team: TeamMemberInput[], enemies = 1, hp = 1e9) {
  const b = new Battle({ maxAv: 1000 });
  const units = team.map((m) => b.addCharacter(m));
  const foes = Array.from({ length: enemies }, (_, i) => b.addEnemy({ id: `e${i}`, def: dummyEnemy({ id: 'dummy', rank: 'elite', weaknesses: ['quantum'], baseStats: { hp, atk: 500, spd: 1 } }) }));
  const actions: BattleEvents['beforeAction'][] = [];
  b.on('beforeAction', (e) => actions.push(e));
  b.start(team);
  return { b, units, self: units[0]!, mate: units[1]!, foes, foe: foes[0]!, actions, aha: b.units.find((u) => u.defId === 'aha')! };
}
type Hit = DamageLogEntry & { breakdown: DamageBreakdown };
const hitsSince = (b: Battle, n: number, text = '') => b.log.slice(n).filter((e): e is Hit => e.type === 'damage' && e.label.includes(text));
const sum = (n: number[]) => n.reduce((a, x) => a + x, 0);
const stat = (b: Battle, u: UnitState, s: StatKey) => b.getStat(u, s);
const LEVEL = 7535.107;
const mult = (h: Hit) => h.breakdown.base / LEVEL;
const wishes = (u: UnitState) => u.resources[WISHPOWER] ?? 0;
const setPunchline = (b: Battle, n: number) => b.gainPunchline(n - b.punchline);
const setBanger = (b: Battle, u: UnitState, n: number) => {
  for (const x of u.buffs.filter(isCertifiedBanger)) b.removeBuff(u, x.def.id);
  if (n > 0) b.gainCertifiedBanger(u, n);
};
/** Puts Faces of Elation up without playing the Ultimate. */
const ascend = (b: Battle, aeon: UnitState, level: 1 | 2 = 1) => b.addBuff(aeon, { id: FACES_OF_ELATION, name: 'Faces of Elation', kind: 'buff', dispellable: false }, { source: aeon, data: { level } });
const descend = (b: Battle, aeon: UnitState) => b.removeBuff(aeon, FACES_OF_ELATION);

describe('registry', () => {
  it('has Aeon ★ Aha, 2 light cones and 2 planar sets of 4.7', () => {
    expect(V4_7_CHARACTERS).toEqual([aeonAha]);
    expect(CHARACTERS['aeonaha']).toBe(aeonAha);
    expect(LIGHT_CONES[aeonAha.signatureLightCone!]).toBe(uponTheFirstEchoOfAha);
    expect(Object.values(LIGHT_CONES).filter((l) => l.meta?.releasedIn === '4.7')).toEqual([uponTheFirstEchoOfAha, seeYouAtTheWorldsEnd]);
    expect(Object.values({ ...RELIC_SETS, ...PLANAR_SETS }).filter((s) => s.meta?.releasedIn === '4.7')).toEqual([godsMomentOfJoy, subspaceAscCenter]);
  });

  it('no kit says any more that Aeon ★ Aha is missing', () => {
    for (const k of Object.values(CHARACTERS)) for (const n of k.meta.notes ?? []) expect(n).not.toMatch(/Aeon ★ Aha \(4\.8\)/);
  });

  it('the numbers match the tables on nanoka at every level', () => {
    const at = (slot: 'basic' | 'skill' | 'ult' | 'talent' | 'elationSkill', key: string, levels: number[]) => levels.map((l) => valueAt(aeonAha.abilities[slot]!.params[key]!, l));
    const some = [1, 6, 7, 10, 12, 15];
    const same = (got: number[], want: number[]) => got.forEach((g, i) => expect(g).toBeCloseTo(want[i]!, 6));
    same(at('basic', 'dmg', [1, 6, 7, 10]), [0.25, 0.5, 0.55, 0.7]);
    same(at('skill', 'elation', some), [0.1, 0.15, 0.1625, 0.2, 0.22, 0.25]);
    same(at('skill', 'dmg', some), [0.25, 0.375, 0.40625, 0.5, 0.55, 0.625]);
    same(at('ult', 'dmg', some), [1.2, 1.6, 1.7, 2, 2.16, 2.4]);
    same(at('ult', 'bounce', some), [0.36, 0.48, 0.51, 0.6, 0.648, 0.72]);
    same(at('talent', 'critDmg', some), [0.2, 0.3, 0.325, 0.4, 0.44, 0.5]);
    same(at('elationSkill', 'dmg', some), [0.3, 0.45, 0.4875, 0.6, 0.66, 0.75]);
  });
});

describe('engine additions', () => {
  it("Aha's base SPD: 94 with Aeon ★ Aha, 106 with the S1 light cone, 80 without THEM", () => {
    const spd = (team: TeamMemberInput[]) => {
      const { b, units } = setup(team);
      const own = units.filter((u) => u.path === 'elation').map((u) => b.total(u, 'spd')).sort((x, y) => y - x);
      const { b: ref, units: refUnits } = setup([member(yaoGuang)]);
      const share = (internals(ref).ahaSpd() - 80) / ref.total(refUnits[0]!, 'spd');
      return own.length === 1 ? internals(b).ahaSpd() - share * own[0]! : NaN;
    };
    expect(spd([member(yaoGuang)])).toBeCloseTo(80, 6);
    expect(spd([member(aeonAha), ally('x')])).toBeCloseTo(94, 6);
    expect(spd([withLc(member(aeonAha), uponTheFirstEchoOfAha), ally('x')])).toBeCloseTo(106, 6);
  });

  it('Aeon ★ Aha uses the Elation Skill last, although THEIR Participant ID is 0', () => {
    const { b, units, aha, actions } = setup([member(aeonAha), member(silverWolfLv999), member(yaoGuang), member(sparxie)]);
    actions.length = 0;
    turn(b, aha);
    const order = actions.filter((x) => x.slot === 'elationSkill').map((x) => x.unit);
    expect(order).toEqual([units[2], units[3], units[1], units[0]]);
  });

  it('ahaInstantEnd carries the Punchline that was taken', () => {
    const { b, aha } = setup([member(yaoGuang)]);
    const seen: (number | undefined)[] = [];
    b.on('ahaInstantEnd', (i) => seen.push(i.taken));
    setPunchline(b, 33);
    turn(b, aha);
    b.queueAhaExtraTurn(aha, 20);
    internals(b).resolveQueue();
    expect(seen).toEqual([33, 20]);
  });

  it('queueElationSkill: before, a Punchline that is read late, after', () => {
    const { b, self } = setup([member(yaoGuang)]);
    const seen: string[] = [];
    let amount = 1;
    b.on('beforeAction', ({ slot }) => { if (slot === 'elationSkill') seen.push(`skill ${b.fixedPunchline}`); });
    b.queueElationSkill(self, { fixedPunchline: () => amount, before: () => { seen.push('before'); amount = 7; }, after: () => seen.push('after') });
    amount = 5;
    internals(b).resolveQueue();
    expect(seen).toEqual(['before', 'skill 7', 'after']);
  });
});

describe('Aeon ★ Aha', () => {
  it('Skill: moves the Emanator, gives Elation, then a Follow-Up ATK of its own on all enemies', () => {
    const { b, self, units, actions, foes } = setup([member(aeonAha), ally('x'), ally('y')], 2);
    setBanger(b, self, 50);
    actions.length = 0;
    const n = b.log.length;
    const sp = b.sp;
    use(b, self, 'skill', units[1]);
    expect(emanator({ api: b, self })).toBe(units[1]);
    expect(stat(b, units[1]!, 'elation')).toBeCloseTo(0.2, 6);
    expect(actions.map((x) => [x.kind, x.slot])).toEqual([['turn', 'skill'], ['followUp', undefined]]);
    const hits = hitsSince(b, n);
    expect(hits).toHaveLength(foes.length);
    for (const h of hits) {
      expect(mult(h)).toBeCloseTo(0.5, 6);
      expect(h.tags).toEqual(['elation', 'followUp']);
      expect(h.element).toBe('quantum');
    }
    expect(b.sp).toBe(sp - 1);
    expect(wishes(self)).toBe(1); // for the Skill only, not for its Follow-Up ATK
    use(b, self, 'skill', units[2]);
    expect(b.getBuff(units[1]!, EMANATOR)).toBeUndefined();
    expect(emanator({ api: b, self })).toBe(units[2]);
  });

  it("Emanator: 1 Wishpower at the start of their real turns, never in extra turns", () => {
    const { b, self, mate } = setup([member(aeonAha), ally('x')]);
    use(b, self, 'skill', mate);
    const before = wishes(self);
    turn(b, mate);
    expect(wishes(self)).toBe(before + 1);
    b.queueExtraTurn(mate);
    internals(b).resolveQueue();
    expect(wishes(self)).toBe(before + 1);
  });

  it('A2: 20% of the Emanator\'s Type that is no attack, and the Skill Point comes back', () => {
    const { b, self, mate } = setup([member(aeonAha, { traces: only('a2') }), member(sparxie)]);
    const sp = b.sp;
    const n = b.log.length;
    use(b, self, 'skill', mate);
    const extra = hitsSince(b, n, 'A Prank on Aeons');
    expect(extra).toHaveLength(1);
    expect(extra[0]!.element).toBe('fire');
    expect(mult(extra[0]!)).toBeCloseTo(0.2, 6);
    expect(b.sp).toBe(sp);
  });

  it('Ultimate: costs 8 of up to 10 Wishpower, moves Aha 20%, Faces covers its own hits', () => {
    const { b, self, aha } = setup([member(aeonAha), member(yaoGuang)], 1);
    b.gainResource(self, WISHPOWER, 20);
    expect(wishes(self)).toBe(10);
    const gauge = left(b, aha);
    const n = b.log.length;
    use(b, self, 'ult');
    expect(gauge - left(b, aha)).toBeCloseTo(2000, 3);
    expect(b.getBuff(self, FACES_OF_ELATION)).toMatchObject({ remaining: 3, data: { level: 1 } });
    const hits = hitsSince(b, n, 'Let There Be Laughter');
    expect(hits.map((h) => Math.round(mult(h) * 100))).toEqual([200, 60, 60, 60, 60, 60]);
    // 30% DEF ignore already counts: the DEF factor is better than in a hit without Faces.
    const m = b.log.length;
    descend(b, self);
    use(b, self, 'basic', b.enemies(self)[0]);
    expect(hits[0]!.breakdown.defMult).toBeGreaterThan(hitsSince(b, m, 'Starfrost')[0]!.breakdown.defMult);
  });

  it('the Ultimate really pays 8 and keeps the rest', () => {
    const { b, self } = setup([{ kit: aeonAha, build: build('aeonaha') }, ally('x')]);
    self.resources[WISHPOWER] = 10;
    turn(b, b.units[1]!);
    expect(ascension(b, self)).toBe(1);
    expect(wishes(self)).toBe(2);
  });

  it('Faces of Elation counts down at the start of THEIR turns', () => {
    const { b, self } = setup([member(aeonAha), ally('x')]);
    use(b, self, 'ult');
    turn(b, self);
    turn(b, self);
    expect(b.getBuff(self, FACES_OF_ELATION)?.remaining).toBe(1);
    turn(b, self);
    expect(ascension(b, self)).toBe(0);
  });

  it('Faces of Elation: CRIT Rate and DEF ignore, higher at E2; 10% of the consumed Punchline comes back', () => {
    const { b, self, aha } = setup([member(aeonAha), ally('x')]);
    const cr = stat(b, self, 'critRate');
    ascend(b, self);
    expect(stat(b, self, 'critRate') - cr).toBeCloseTo(0.12, 6);
    expect(stat(b, self, 'defIgnore')).toBeCloseTo(0.3, 6);
    setPunchline(b, 30);
    turn(b, aha);
    expect(b.punchline).toBeCloseTo(1 + 3, 6);
    b.queueAhaExtraTurn(self, 20);
    internals(b).resolveQueue();
    expect(b.punchline).toBeCloseTo(4, 6); // an extra turn consumes nothing, so nothing comes back
    descend(b, self);
    ascend(b, self, 2);
    expect(stat(b, self, 'critRate') - cr).toBeCloseTo(0.2, 6);
    expect(stat(b, self, 'defIgnore')).toBeCloseTo(0.6, 6);
  });

  it('E2 puts the state up at level 2', () => {
    const { b, self } = setup([member(aeonAha, { eidolon: 2 }), ally('x')]);
    use(b, self, 'ult');
    expect(ascension(b, self)).toBe(2);
  });

  it("Talent: 40 Punchline give 1 Wishpower and 40% CRIT DMG, again only after Aha's own turn", () => {
    const { b, self, mate, aha } = setup([member(aeonAha), ally('x')]);
    const cd = stat(b, mate, 'critDmg');
    setPunchline(b, 39);
    expect(wishes(self)).toBe(0);
    b.gainPunchline(1);
    expect(wishes(self)).toBe(1);
    expect(stat(b, mate, 'critDmg') - cd).toBeCloseTo(0.4, 6);
    expect(b.getBuff(self, LAUGHTER_CRIT)?.remaining).toBe(3);
    b.gainPunchline(10);
    b.queueAhaExtraTurn(self, 20);
    internals(b).resolveQueue();
    b.gainPunchline(10);
    expect(wishes(self)).toBe(2); // + the Elation Skill, no second trigger
    turn(b, aha);
    expect(wishes(self)).toBe(3);
    b.gainPunchline(40);
    expect(wishes(self)).toBe(4);
  });

  it('Elation Skill: True DMG = 20% of all non-True DMG of this Aha Instant, split evenly; 25% at E4', () => {
    for (const [eidolon, share] of [[0, 0.2], [4, 0.25]] as const) {
      const { b, aha } = setup([member(aeonAha, { eidolon }), member(yaoGuang), member(sparxie)], 3);
      const n = b.log.length;
      setPunchline(b, 30);
      turn(b, aha);
      const all = b.log.slice(n).filter((e): e is DamageLogEntry => e.type === 'damage');
      const trueHits = all.filter((h) => h.tags.includes('trueDmg'));
      expect(trueHits).toHaveLength(3);
      const last = all.indexOf(trueHits[2]!);
      const normal = sum(all.slice(0, last).filter((h) => !h.tags.includes('trueDmg')).map((h) => h.damage));
      for (const h of trueHits) expect(h.damage / ((share * normal) / 3)).toBeCloseTo(1, 6);
    }
  });

  it('Elation Skill outside an Aha Instant: no True DMG', () => {
    const { b, self, aha } = setup([member(aeonAha), member(yaoGuang)]);
    turn(b, aha);
    const n = b.log.length;
    b.queueElationSkill(self, { fixedPunchline: 20 });
    internals(b).resolveQueue();
    expect(hitsSince(b, n, FULL_MOON)).toHaveLength(1);
  });

  it('A4: one Wishpower per Ultimate for a heal or a Shield of a teammate, not for THEIR own', () => {
    const { b, self, mate } = setup([member(aeonAha, { traces: only('a4') }), ally('x')]);
    b.heal(self, self, 100, 'own');
    expect(wishes(self)).toBe(0);
    b.heal(mate, self, 100, 'heal');
    b.heal(mate, self, 100, 'heal');
    expect(wishes(self)).toBe(1);
    use(b, self, 'ult');
    b.addBuff(self, { id: 's', name: 'S', kind: 'buff', flags: ['shield'] }, { source: mate, data: { shield: 500 } });
    expect(wishes(self)).toBe(2);
  });

  it('A4: only what THEY receive counts, also from the memosprite of a teammate', () => {
    const { b, self, mate, units } = setup([member(aeonAha, { traces: only('a4') }), member(CHARACTERS['hyacine']!), ally('x')]);
    self.resources[WISHPOWER] = 0;
    self.data['ahaA4Used'] = false;
    b.heal(mate, units[2]!, 100, 'heal');
    b.addBuff(units[2]!, { id: 's', name: 'S', kind: 'buff', flags: ['shield'] }, { source: mate, data: { shield: 500 } });
    expect(wishes(self)).toBe(0);
    use(b, mate, 'skill', self); // summons Little Ica
    const ica = b.units.find((u) => u.kind === 'memosprite')!;
    self.resources[WISHPOWER] = 0;
    self.data['ahaA4Used'] = false;
    b.heal(ica, units[2]!, 100, 'heal');
    expect(wishes(self)).toBe(0);
    b.heal(ica, self, 100, 'heal');
    expect(wishes(self)).toBe(1);
  });

  it('A6: Elation at 125 and 150 SPD, and a 30% advance at the start', () => {
    const at = (spdFlat: number) => {
      const s = setup([member(aeonAha, { traces: only('a6'), relicStats: { spdFlat } }), ally('x')]);
      return { elation: stat(s.b, s.self, 'elation'), gauge: left(s.b, s.self), spd: s.b.total(s.self, 'spd') };
    };
    expect(at(25)).toMatchObject({ spd: 124, elation: 0 });
    expect(at(26)).toMatchObject({ spd: 125, elation: 1.2 });
    expect(at(51)).toMatchObject({ spd: 150, elation: 1.5 });
    expect(at(0).gauge).toBeCloseTo(7000, 3);
  });

  it('Technique: an extra turn of Aha with 20 Punchline before the first turn', () => {
    const { b, self, actions } = setup([member(aeonAha, { technique: true }), ally('x')]);
    expect(actions.filter((x) => x.slot === 'elationSkill')).toHaveLength(1);
    expect(certifiedBanger(self)).toBe(40);
    expect(b.punchline).toBe(1);
  });

  it("Evanescia's A2 leaves THEIR Certified Banger alone (Participant ID 0), her A6 takes half when it ends", () => {
    const { b, self, mate, units } = setup([member(aeonAha), member(evanescia, { traces: only('a2', 'a6') }), member(yaoGuang)]);
    for (const u of units) u.buffs.filter(isCertifiedBanger).forEach((x) => b.removeBuff(u, x.def.id));
    setBanger(b, mate, 0);
    const banger = b.gainCertifiedBanger(self, 40)!;
    expect([certifiedBanger(self), certifiedBanger(mate)]).toEqual([40, 0]);
    b.removeBuff(self, banger.def.id);
    expect(certifiedBanger(mate)).toBe(20);
    b.gainCertifiedBanger(units[2]!, 40); // Yao Guang, 116: A2 as before
    expect([certifiedBanger(units[2]!), certifiedBanger(mate)]).toEqual([20, 40]);
  });

  it("Evanescia's E2: nothing from THEIR Certified Banger on gain, 100% of it when it ends, and both parts give Energy", () => {
    const { b, self, mate } = setup([member(aeonAha), member(evanescia, { eidolon: 2, traces: only('a2', 'a6') })]);
    setBanger(b, self, 0);
    setBanger(b, mate, 0);
    mate.energy = 0;
    const banger = b.gainCertifiedBanger(self, 40)!;
    expect([certifiedBanger(self), certifiedBanger(mate), mate.energy]).toEqual([40, 0, 0]);
    b.removeBuff(self, banger.def.id);
    expect(certifiedBanger(mate)).toBeCloseTo(40, 6);
    expect(mate.energy).toBeCloseTo(40, 6);
  });

  it('Elation Debt: 25% of the HP lost, at most 10% of Max HP; no HP goes with one HP bar', () => {
    const { b, self, foe } = setup([member(aeonAha), ally('x')], 1, 1e6);
    const blow = (damage: number) => b.dealDamage({ source: b.units[1]!, target: foe, label: 'x', tags: ['trueDmg'], element: 'quantum', scaling: 'atk', multiplier: 0, fixedDamage: damage });
    blow(100_000);
    expect(foe.data[DEBT]).toBeCloseTo(25_000, 3);
    blow(500_000);
    expect(foe.data[DEBT]).toBeCloseTo(100_000, 3);
    expect(foe.hp).toBeCloseTo(400_000, 3);
    expect(self.alive).toBe(true);
  });

  it('E1: 5 Wishpower and 15% merrymake for everybody', () => {
    const { b, self, mate } = setup([member(aeonAha, { eidolon: 1 }), ally('x')]);
    expect(wishes(self)).toBe(5);
    expect(stat(b, mate, 'merrymake')).toBeCloseTo(0.15, 6);
  });

  it("E4: teammates' Certified Banger counts for every hit of THEIR Elation DMG", () => {
    const factor = (eidolon: 0 | 4) => {
      const { b, self, mate, foe } = setup([member(aeonAha, { eidolon }), member(yaoGuang)]);
      setBanger(b, self, 10);
      setBanger(b, mate, 90);
      const n = b.log.length;
      use(b, self, 'basic', foe);
      return hitsSince(b, n, 'Starfrost')[0]!.breakdown.punchlineMult!;
    };
    const { b, self, foe } = setup([member(aeonAha), member(yaoGuang)]);
    setBanger(b, self, 100);
    const n = b.log.length;
    use(b, self, 'basic', foe);
    expect(factor(4)).toBeCloseTo(hitsSince(b, n, 'Starfrost')[0]!.breakdown.punchlineMult!, 9);
    expect(factor(0)).toBeLessThan(factor(4));
  });

  it('E6: 20% Max HP gone at the start without any DMG; the first Ultimate gives 100 Punchline and moves Aha to the front', () => {
    const { b, self, foe, aha } = setup([member(aeonAha, { eidolon: 6 }), ally('x')], 1, 1e9);
    expect(foe.hp).toBeCloseTo(8e8, 0);
    expect(b.events.reduce((s, e) => s + e.damage, 0)).toBe(0);
    const before = b.punchline;
    use(b, self, 'ult');
    expect(b.punchline).toBe(before + 100);
    expect(left(b, aha)).toBe(0);
    use(b, self, 'ult');
    expect(b.punchline).toBe(before + 100);
  });

  it('E6: the 100 Punchline set off the 40 Punchline Talent, unless it already came in this cycle', () => {
    const run = (first: boolean) => {
      const { b, self, mate } = setup([member(aeonAha, { eidolon: 6 }), ally('x')]);
      if (first) b.gainPunchline(40, self);
      self.resources[WISHPOWER] = 8;
      const cd = stat(b, mate, 'critDmg');
      // Only the Ultimate itself, before Aha takes the turn it was given.
      use(b, self, 'ult');
      return { wish: wishes(self), crit: stat(b, mate, 'critDmg') - cd };
    };
    expect(run(false).wish - run(true).wish).toBe(1);
    expect(run(false).crit).toBeCloseTo(0.44, 6); // Talent Lv. 12 with E5
    expect(run(true).crit).toBeCloseTo(0, 6);
  });

  it('auto-play: Skill on the Elation damage dealer, or on the pick from the team planner', () => {
    const team = [member(aeonAha), member(yaoGuang), member(sparxie), ally('x')];
    const a = setup(team);
    expect(emanatorPick({ api: a.b, self: a.self })).toBe(a.units[2]);
    const c = setup([{ ...team[0]!, buffTarget: 3 }, ...team.slice(1)]);
    turn(c.b, c.self);
    expect(emanator({ api: c.b, self: c.self })).toBe(c.units[3]);
  });
});

describe('Faces of Elation in the other kits', () => {
  it('Sparxie: Elation Skill +50% / +120%, DEF ignore for all, more Punchline from "Straight Fire"', () => {
    const { b, units, self, mate } = setup([member(aeonAha), member(sparxie), ally('x')]);
    const first = () => {
      const n = b.log.length;
      use(b, mate, 'elationSkill');
      return mult(hitsSince(b, n, 'Signal Overflow')[0]!);
    };
    expect(first()).toBeCloseTo(0.5, 6);
    ascend(b, self);
    expect(first()).toBeCloseTo(0.75, 6);
    expect(stat(b, units[2]!, 'defIgnore')).toBeCloseTo(0.15, 6);
    descend(b, self);
    ascend(b, self, 2);
    expect(first()).toBeCloseTo(1.1, 6);
    expect(stat(b, units[2]!, 'defIgnore')).toBeCloseTo(0.2, 6);
  });

  it('Sparxie: a "Straight Fire" gives 1 more Punchline per 10 Party Trick, up to 8 / 12', () => {
    const gains = (banger: number, level?: 1 | 2) => {
      const { b, self, mate } = setup([member(aeonAha), member(sparxie)]);
      if (level) ascend(b, self, level);
      setBanger(b, mate, banger);
      const seen: number[] = [];
      b.on('punchlineChanged', ({ delta }) => seen.push(delta));
      b.gainSP(3);
      use(b, mate, 'skill');
      return Math.max(...seen);
    };
    expect(gains(35)).toBe(2);
    expect(gains(35, 1)).toBe(2 + 3);
    expect(gains(500, 1)).toBe(2 + 8);
    expect(gains(500, 2)).toBe(2 + 12);
  });

  it('Yao Guang: Great Boon +20% / +40%, 12 / 30 Energy and 10 Punchline after the Ultimate', () => {
    const { b, self, mate, foe, units } = setup([member(aeonAha), member(yaoGuang), ally('x')]);
    const boon = () => {
      const n = b.log.length;
      use(b, units[2]!, 'basic', foe);
      return mult(hitsSince(b, n, GREAT_BOON)[0]!);
    };
    const ult = () => {
      mate.energy = 0;
      const p = b.punchline;
      use(b, mate, 'ult');
      return [mate.energy, b.punchline - p];
    };
    expect(boon()).toBeCloseTo(0.2, 6);
    const [energy, punchline] = ult();
    ascend(b, self);
    expect(boon()).toBeCloseTo(0.24, 6);
    expect(ult()).toEqual([energy! + 12, punchline! + 10]);
    descend(b, self);
    ascend(b, self, 2);
    expect(boon()).toBeCloseTo(0.28, 6);
    expect(ult()).toEqual([energy! + 30, punchline! + 10]);
  });

  it('Yao Guang: the 12 / 30 Energy are fixed, Energy Regeneration Rate does not change them', () => {
    const more = (level: 1 | 2) => {
      const energy = (up: boolean) => {
        const { b, self, mate } = setup([member(aeonAha), member(yaoGuang, { relicStats: { energyRegen: 0.5 } })]);
        if (up) ascend(b, self, level);
        mate.energy = 0;
        use(b, mate, 'ult');
        return mate.energy;
      };
      return energy(true) - energy(false);
    };
    expect(more(1)).toBeCloseTo(12, 6);
    expect(more(2)).toBeCloseTo(30, 6);
  });

  it('Pearl: holds up to 75, keeps what she has when the state ends', () => {
    const { b, self, mate } = setup([member(aeonAha), member(pearl)]);
    b.gainCertifiedBanger(mate, 500);
    expect(certifiedBanger(mate)).toBe(50);
    ascend(b, self);
    b.gainCertifiedBanger(mate, 500);
    expect(certifiedBanger(mate)).toBe(75);
    descend(b, self);
    b.gainCertifiedBanger(mate, 5);
    expect(certifiedBanger(mate)).toBe(75);
  });

  it('Pearl: 10% / 20% of the Certified Banger and Punchline for the extra turn stay', () => {
    const after = (level?: 1 | 2) => {
      const { b, self, units } = setup([member(aeonAha), member(pearl), member(yaoGuang), member(sparxie)]);
      if (level) ascend(b, self, level);
      const idle = units[2]!;
      setBanger(b, idle, 0);
      const seen: number[] = [];
      b.on('punchlineChanged', ({ delta }) => { if (Math.abs(delta) > 40) seen.push(delta); });
      use(b, units[1]!, 'ult', idle);
      return [certifiedBanger(idle), ...seen];
    };
    expect(after()).toEqual([0, 60, -60]);
    expect(after(1)).toEqual([3, 60, -54]);
    expect(after(2)).toEqual([6, 60, -48]);
  });

  it("Pearl: the share that stays does not go to Evanescia's A6 at the end of the extra turn", () => {
    const fromA6 = (level?: 1 | 2, eidolon: 0 | 2 = 0) => {
      const { b, self, units } = setup([member(aeonAha), member(pearl, { eidolon }), member(silverWolfLv999), member(evanescia, { traces: only('a6') })]);
      if (level) ascend(b, self, level);
      const [, , idle, eva] = units;
      setBanger(b, idle!, 0);
      const ended: number[] = [];
      b.on('buffRemoved', ({ buff }) => { if (buff.holderId === idle!.id && isCertifiedBanger(buff)) ended.push(buff.data.punchline ?? 0); });
      expect(eva!.defId).toBe('evanescia');
      use(b, units[1]!, 'ult', idle);
      return ended[0]; // what the teammate still has after A6 took the other half
    };
    expect(fromA6()).toBeCloseTo(15, 6);
    expect(fromA6(1)).toBeCloseTo(13.5, 6);
    expect(fromA6(2)).toBeCloseTo(12, 6);
    expect(fromA6(1, 2)).toBeCloseTo(27, 6);
  });

  it('Evanescia: overflow Energy comes back after the Ultimate, without Certified Banger', () => {
    const { b, self, mate } = setup([member(aeonAha), member(evanescia)]);
    ascend(b, self);
    expect(stat(b, mate, 'defIgnore')).toBeCloseTo(0.1, 6);
    mate.energy = 480;
    b.gainEnergy(mate, 100, { fixed: true });
    expect(mate.data[OVERFLOW]).toBe(60);
    mate.energy = 0;
    mate.data[ACCUMULATED] = 0;
    setBanger(b, mate, 0);
    const banger = () => certifiedBanger(mate);
    use(b, mate, 'ult');
    expect(mate.data[OVERFLOW]).toBe(0);
    expect(mate.energy).toBeCloseTo(60 + 5, 6);
    expect(banger()).toBeCloseTo(5, 6); // only for the Ultimate's own 5 Energy
    expect(mate.data[ACCUMULATED]).toBeCloseTo(65, 6);
  });

  it('Evanescia: 480 Party Trick make the next Ultimate 75% / 150% stronger, once', () => {
    for (const [level, factor] of [[1, 1.75], [2, 2.5]] as const) {
      const { b, self, mate } = setup([member(aeonAha), member(evanescia)]);
      const hit = () => {
        const n = b.log.length;
        use(b, mate, 'ult');
        const h = hitsSince(b, n, 'Absolution Denied');
        return [h.find((x) => !x.tags.includes('elation'))!.breakdown.base, h.find((x) => x.tags.includes('elation'))!.breakdown.base];
      };
      const [atk, elation] = hit();
      ascend(b, self, level);
      mate.data[PARTY_TRICK] = 0;
      mate.energy = 480; // full, so the gain below makes no Energy
      b.gainCertifiedBanger(mate, 500);
      expect(mate.data[PARTY_TRICK]).toBeCloseTo(20, 6);
      expect(mate.data[NEXT_ULT]).toBeCloseTo(factor - 1, 6);
      descend(b, self);
      const [atk2, elation2] = hit();
      expect(atk2! / atk!).toBeCloseTo(factor, 6);
      expect(elation2! / elation!).toBeCloseTo(factor, 6);
      expect(hit()[0]! / atk!).toBeCloseTo(1, 6);
    }
  });

  it('Silver Wolf LV.999: up to 360 / 999 Hidden MMR, +40% CRIT DMG, 20% / 40% of every Certified Banger', () => {
    const { b, self, mate } = setup([member(aeonAha), member(silverWolfLv999)]);
    b.gainResource(mate, MMR, 1000);
    expect(mate.resources[MMR]).toBe(300);
    const cd = stat(b, mate, 'critDmg');
    ascend(b, self);
    expect(stat(b, mate, 'critDmg') - cd).toBeCloseTo(0.4, 6);
    mate.resources[MMR] = 100;
    b.gainCertifiedBanger(mate, 50);
    expect(mate.resources[MMR]).toBeCloseTo(110, 6);
    b.gainResource(mate, MMR, 1000);
    expect(mate.resources[MMR]).toBe(360);
    descend(b, self);
    b.gainResource(mate, MMR, 10);
    expect(mate.resources[MMR]).toBe(360); // kept, but it does not grow
    ascend(b, self, 2);
    b.gainResource(mate, MMR, 5000);
    expect(mate.resources[MMR]).toBe(999);
  });

  it('Aventurine • Waveflair: A4 for "the only Elation character" works next to Aeon ★ Aha, with SPD and more', () => {
    const { b, self, mate, foe, units } = setup([member(aeonAha), member(aventurineWaveflair, { traces: only('a4') }), ally('x', { spdFlat: 99 })]);
    expect([mate.data[ALONE], mate.data[WITH_AHA]]).toEqual([false, true]);
    const attack = () => {
      mate.resources[FERVOR] = 0;
      setBanger(b, mate, 0);
      const p = b.punchline;
      use(b, units[2]!, 'basic', foe);
      return [mate.resources[FERVOR], b.punchline - p, certifiedBanger(mate)];
    };
    const spd = b.total(units[2]!, 'spd');
    expect(attack()).toEqual([1, 1, 0]);
    ascend(b, self);
    expect(attack()).toEqual([2, 3, 2]);
    expect(b.total(units[2]!, 'spd') - spd).toBeCloseTo(0.15, 6); // base SPD 1
    expect(stat(b, mate, 'elation')).toBeCloseTo(0.1 + 1, 6); // the other version of A4 stays
    descend(b, self);
    ascend(b, self, 2);
    expect(attack()).toEqual([3, 4, 2]);
  });

  it('Aventurine • Waveflair: nothing of it with a third Elation character', () => {
    const { b, self, mate, foe, units } = setup([member(aeonAha), member(aventurineWaveflair, { traces: only('a4') }), ally('x'), member(pearl)]);
    ascend(b, self);
    const p = b.punchline;
    use(b, units[2]!, 'basic', foe);
    expect(mate.data[WITH_AHA]).toBe(false);
    expect(b.punchline - p).toBe(1);
  });

  it('Trailblazer (Elation): CRIT DMG for the whole team', () => {
    const { b, self, mate, units } = setup([member(aeonAha), member(trailblazerElation), ally('x')]);
    use(b, mate, 'ult', self);
    expect(b.getBuff(units[2]!, ULT_CRIT)).toBeUndefined();
    ascend(b, self);
    const cd = stat(b, units[2]!, 'critDmg');
    use(b, mate, 'ult', self);
    expect(stat(b, units[2]!, 'critDmg') - cd).toBeCloseTo(0.7, 6);
  });

  it('Trailblazer (Elation): the 20% / 30% come on top of the Ultimate at its level (Lv. 12 with E5)', () => {
    const crit = (level?: 1 | 2) => {
      const { b, self, mate } = setup([member(aeonAha), member(trailblazerElation, { eidolon: 5 })]);
      if (level) ascend(b, self, level);
      const cd = stat(b, self, 'critDmg');
      use(b, mate, 'ult', self);
      return stat(b, self, 'critDmg') - cd;
    };
    expect(crit()).toBeCloseTo(0.54, 6);
    expect(crit(1)).toBeCloseTo(0.74, 6);
    expect(crit(2)).toBeCloseTo(0.84, 6);
  });

  it("Trailblazer (Elation): the own Elation Skill first, 3 times as strong, and Aeon ★ Aha's True DMG is 20% of it", () => {
    const { b, self, mate, units, actions } = setup([member(aeonAha), member(trailblazerElation), member(yaoGuang)], 2);
    ascend(b, self);
    setBanger(b, units[2]!, 0); // no Great Boon
    setBanger(b, mate, 0);
    actions.length = 0;
    const n = b.log.length;
    use(b, mate, 'ult', self);
    expect(actions.map((x) => [x.unit.defId, x.slot])).toEqual([['trailblazer-elation', 'ult'], ['trailblazer-elation', 'elationSkill'], ['aeonaha', 'elationSkill']]);
    const own = hitsSince(b, n, 'I Said "Elation,"');
    expect(mult(own[0]!)).toBeCloseTo(0.6, 6);
    const all = b.log.slice(n).filter((e): e is DamageLogEntry => e.type === 'damage' && e.tags.includes('trueDmg'));
    expect(sum(all.map((h) => h.damage)) / sum(own.map((h) => h.damage))).toBeCloseTo(0.2, 6);
    // Used up: the next Elation Skill without Aha has no True DMG, and the Trailblazer's own one is normal again.
    const m = b.log.length;
    b.queueElationSkill(self);
    b.queueElationSkill(mate);
    internals(b).resolveQueue();
    expect(b.log.slice(m).some((e) => e.type === 'damage' && e.tags.includes('trueDmg'))).toBe(false);
    expect(mult(hitsSince(b, m, 'I Said "Elation,"')[0]!)).toBeCloseTo(0.2, 6);
  });

  it('Trailblazer (Elation), auto-play: Aeon ★ Aha while Faces of Elation is up', () => {
    const { b, self, mate, units } = setup([member(aeonAha), member(trailblazerElation), member(sparxie)]);
    const ctx = { api: b, self: mate } as unknown as Parameters<typeof ultTarget>[0];
    expect(ultTarget(ctx)).toBe(units[2]);
    ascend(b, self);
    expect(ultTarget(ctx)).toBe(self);
  });
});

describe('light cones', () => {
  it('Upon the First Echo of "Aha": base SPD, 10 Punchline every other turn, DEF ignore for all that does not add up', () => {
    const { b, self, mate } = setup([withLc(member(aeonAha), uponTheFirstEchoOfAha), withLc(member(yaoGuang), uponTheFirstEchoOfAha, 5)]);
    expect(b.total(self, 'spd')).toBeCloseTo(94 + 12 + 5, 6);
    const p = b.punchline;
    const n = b.log.length;
    use(b, self, 'skill', mate);
    expect(b.punchline - p).toBe(10);
    expect(stat(b, mate, 'defIgnore')).toBeCloseTo(0.16, 6);
    // The Follow-Up ATK comes after it, so it already ignores the DEF.
    const plain = setup([member(aeonAha), member(yaoGuang)]);
    const m = plain.b.log.length;
    use(plain.b, plain.self, 'skill', plain.mate);
    expect(hitsSince(b, n, 'Certified')[0]!.breakdown.defMult).toBeGreaterThan(hitsSince(plain.b, m, 'Certified')[0]!.breakdown.defMult);
    use(b, self, 'skill', mate);
    expect(b.punchline - p).toBe(10);
    b.gainSP(5, self);
    internals(b).takeTurn(self, true); // an extra turn does not count for the gap
    internals(b).resolveQueue();
    expect(b.punchline - p).toBe(10);
    turn(b, self);
    expect(b.punchline - p).toBe(10); // the gap
    turn(b, self);
    expect(b.punchline - p).toBe(20);
    turn(b, self);
    expect(b.punchline - p).toBe(20);
    expect(b.getBuff(mate, IMPROV_TOUR)?.stacks).toBe(1);
    expect(stat(b, mate, 'defIgnore')).toBeCloseTo(0.16, 6);
  });

  it("See You at the World's End!: 6% per Elation character, 12% more with Aeon ★ Aha", () => {
    const cd = (team: TeamMemberInput[]) => {
      const { b, self } = setup(team);
      return stat(b, self, 'critDmg');
    };
    const base = cd([member(yaoGuang), ally('x')]);
    const wearer = withLc(member(yaoGuang), seeYouAtTheWorldsEnd);
    expect(cd([wearer, ally('x')]) - base).toBeCloseTo(0.06, 6);
    expect(cd([wearer, member(aeonAha)]) - base).toBeCloseTo(0.12 + 0.12, 6);
    expect(cd([withLc(member(yaoGuang), seeYouAtTheWorldsEnd, 5), member(aeonAha)]) - base).toBeCloseTo(0.2 + 0.2, 6);
  });
});

describe('planar sets', () => {
  it("God's Moment of Joy: 40% advance with 40% Elation", () => {
    const gauge = (spdFlat: number) => {
      const { b, self } = setup([withSet(member(aeonAha, { traces: only('a6'), relicStats: { spdFlat } }), godsMomentOfJoy), ally('x')]);
      return left(b, self);
    };
    expect(gauge(0)).toBeCloseTo(7000, 3); // no Elation: only A6
    expect(gauge(40)).toBeCloseTo(3000, 3);
  });

  it('Subspace ASC Center: 18% Break Effect for all at 145 SPD, once', () => {
    const be = (spdFlat: number) => {
      const wearer = withSet(member(aeonAha, { relicStats: { spdFlat } }), subspaceAscCenter);
      const { b, mate } = setup([wearer, withSet(member(yaoGuang, { relicStats: { spdFlat } }), subspaceAscCenter)]);
      return stat(b, mate, 'breakEffect');
    };
    expect(be(0)).toBe(0);
    expect(be(60)).toBeCloseTo(0.18, 6);
  });

  it('Subspace ASC Center: off when the wearer dies, stays while the wearer is Departed, another wearer takes over', () => {
    const fast = (kit: CharacterKit) => withSet(member(kit, { relicStats: { spdFlat: 60 } }), subspaceAscCenter);
    const one = setup([fast(aeonAha), ally('x')]);
    one.b.addBuff(one.self, { id: 'away', name: 'away', kind: 'buff', flags: [DEPARTED_FLAG] }, { source: one.self });
    expect(stat(one.b, one.mate, 'breakEffect')).toBeCloseTo(0.18, 6);
    one.b.removeBuff(one.self, 'away');
    one.self.alive = false;
    expect(stat(one.b, one.mate, 'breakEffect')).toBe(0);
    const two = setup([fast(aeonAha), fast(yaoGuang), ally('x')]);
    expect(stat(two.b, two.units[2]!, 'breakEffect')).toBeCloseTo(0.18, 6);
    two.self.alive = false;
    expect(stat(two.b, two.units[2]!, 'breakEffect')).toBeCloseTo(0.18, 6);
  });

  it('Subspace ASC Center: follows the SPD during the battle', () => {
    const { b, self, mate } = setup([withSet(member(aeonAha), subspaceAscCenter), ally('x')]);
    expect(stat(b, mate, 'breakEffect')).toBe(0);
    b.addBuff(self, { id: 'fast', name: 'fast', kind: 'buff', modifiers: [{ stat: 'spdFlat', value: 60 }] }, { source: self });
    expect(stat(b, mate, 'breakEffect')).toBeCloseTo(0.18, 6);
    b.removeBuff(self, 'fast');
    expect(stat(b, mate, 'breakEffect')).toBe(0);
  });
});
