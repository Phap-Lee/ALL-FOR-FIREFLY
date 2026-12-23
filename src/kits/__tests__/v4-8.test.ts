/**
 * HSR 4.8 content: Ellen, Astra Yao, their joint effect Zoned In on Zero, 2 light cones, and the engine additions (docs/ENGINE.md 5zg).
 */
import { describe, expect, it } from 'vitest';
import type { ActionInfo, CharacterBuild, CharacterKit, DamageBreakdown, DamageLogEntry, LightConeDef, StatBlock, UnitState } from '../../core/types';
import { CANNOT_ACT_FLAG } from '../../core/types';
import { valueAt } from '../../core/scaling';
import { Battle, type TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { SONG, SYNCOPATION, ZONE, astraYao, syncopation } from '../characters/astrayao';
import { BITE, E2_CRIT, REVELRY, ellen } from '../characters/ellen';
import { gilgamesh } from '../characters/gilgamesh';
import { robinSummeretto } from '../characters/robinsummeretto';
import { V4_8_CHARACTERS } from '../characters/v4-8';
import { CHARACTERS } from '../index';
import { LIGHT_CONES } from '../lightcones';
import { ICED_DRINK, SNACK, noShiftsOnRainyDays } from '../lightcones/destruction';
import { OUR_MELODY, shineBrightLikeHer } from '../lightcones/harmony';
import { PLANAR_SETS, RELIC_SETS } from '../relics';
import { defaultPolicy } from '../runtime';
import { BITE_MARK, hasBiteMark } from '../zonedInOnZero';

const NO_TRACES = { a2: false, a4: false, a6: false };
const only = (...t: ('a2' | 'a4' | 'a6')[]) => ({ ...NO_TRACES, ...Object.fromEntries(t.map((x) => [x, true])) });
const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), technique: false, traces: NO_TRACES, ...extra });
type Internals = {
  resolveQueue(): void;
  takeTurn(u: UnitState, extra: boolean): void;
  performAbility(u: UnitState, slot: string, t: UnitState | undefined, kind: string): void;
  timeline: { distanceOf(id: string): number };
};
const internals = (b: Battle) => b as unknown as Internals;
const turn = (b: Battle, u: UnitState) => {
  internals(b).takeTurn(u, false);
  internals(b).resolveQueue();
};
const use = (b: Battle, u: UnitState, slot: string, target?: UnitState, kind = slot === 'ult' ? 'ult' : 'turn') => {
  internals(b).performAbility(u, slot, target, kind);
  internals(b).resolveQueue();
};
const left = (b: Battle, u: UnitState) => internals(b).timeline.distanceOf(u.id);
/** The kit with an Ultimate that only comes when a test uses it. */
const member = (kit: CharacterKit, extra: Partial<CharacterBuild> = {}, ults = false): TeamMemberInput => ({
  kit: ults ? kit : { ...kit, policy: { ...(kit.policy ?? defaultPolicy), wantsUlt: () => false } },
  build: build(kit.id, extra),
});
const withLc = (m: TeamMemberInput, lc: LightConeDef, s: 1 | 2 | 3 | 4 | 5 = 1): TeamMemberInput => ({ ...m, build: { ...m.build, lightCone: { id: lc.id, superimposition: s } }, lightCone: lc });
const ally = (id: string, relicStats: StatBlock = {}): TeamMemberInput => {
  const k = simpleKit({ id, spd: 50, atk: 1000, hp: 10000, maxEnergy: 200, basic: { dmg: 1, toughness: 10 } });
  return { kit: { ...k, policy: { chooseAction: () => ({ slot: 'basic' }), wantsUlt: () => false } }, build: { ...build(id), relicStats } };
};
function setup(team: TeamMemberInput[], enemies = 1, hp = 1e9) {
  const b = new Battle({ maxAv: 1000 });
  const units = team.map((m) => b.addCharacter(m));
  const foes = Array.from({ length: enemies }, (_, i) =>
    b.addEnemy({ id: `e${i}`, def: dummyEnemy({ id: 'dummy', rank: 'elite', weaknesses: ['ice', 'quantum'], toughness: 1e6, baseStats: { hp, atk: 500, spd: 1 } }) }),
  );
  const actions: ActionInfo[] = [];
  b.on('beforeAction', (e) => actions.push(e));
  b.start(team);
  return { b, units, self: units[0]!, mate: units[1]!, foes, foe: foes[0]!, actions };
}
type Hit = DamageLogEntry & { breakdown: DamageBreakdown };
const hitsSince = (b: Battle, n: number, text = '') => b.log.slice(n).filter((e): e is Hit => e.type === 'damage' && e.label.includes(text));
const sum = (n: number[]) => n.reduce((a, x) => a + x, 0);
/** ATK multiplier of each target in these hits, all hits of a split added up. */
const mult = (b: Battle, hits: Hit[], u: UnitState, on?: UnitState) => sum(hits.filter((h) => !on || h.targetId === on.id).map((h) => h.breakdown.base)) / b.total(u, 'atk');
const setBite = (u: UnitState, n: number) => { u.resources[BITE] = n; };
const played = (list: ActionInfo[]) => list.map((a) => `${a.unit.id}:${a.label.replace(/^(Ellen|Astra Yao) /, '').replace(' (Zoned In on Zero)', '')}`);

describe('registry', () => {
  it('has the 2 characters and 2 light cones of 4.8, and no relic set', () => {
    expect(V4_8_CHARACTERS).toEqual([ellen, astraYao]);
    for (const k of V4_8_CHARACTERS) expect(CHARACTERS[k.id]).toBe(k);
    expect(LIGHT_CONES[ellen.signatureLightCone!]).toBe(noShiftsOnRainyDays);
    expect(LIGHT_CONES[astraYao.signatureLightCone!]).toBe(shineBrightLikeHer);
    expect(Object.values(LIGHT_CONES).filter((l) => l.meta?.releasedIn === '4.8')).toHaveLength(2);
    expect(Object.values({ ...RELIC_SETS, ...PLANAR_SETS }).filter((s) => s.meta?.releasedIn === '4.8')).toEqual([]);
  });

  it('the numbers match the tables on nanoka', () => {
    const at = (kit: CharacterKit, slot: keyof CharacterKit['abilities'], key: string, level: number) => valueAt(kit.abilities[slot]!.params[key]!, level);
    const same = (kit: CharacterKit, slot: keyof CharacterKit['abilities'], key: string, levels: number[], want: number[]) =>
      levels.forEach((l, i) => expect(at(kit, slot, key, l), `${kit.id} ${slot} ${key} Lv${l}`).toBeCloseTo(want[i]!, 5));
    same(ellen, 'enhancedBasic', 'dmg', [1, 6, 10], [2, 4, 5.6]);
    same(ellen, 'enhancedBasic', 'adj', [1, 6, 10], [1.2, 2.4, 3.36]);
    same(ellen, 'enhancedBasic', 'bounce', [1, 6, 10], [1, 2, 2.8]);
    same(ellen, 'skill', 'dmg', [1, 10, 15], [2, 4, 5]);
    same(ellen, 'skill', 'basicVuln', [1, 10, 15], [0.1, 0.2, 0.25]);
    same(ellen, 'ult', 'marked', [1, 10, 15], [1.2, 2.4, 3]);
    same(ellen, 'talent', 'dmg', [1, 10, 15], [3, 6, 7.5]);
    same(ellen, 'talent', 'linkBounce', [1, 10, 15], [1, 2, 2.5]);
    same(astraYao, 'skill', 'atkPct', [1, 10, 15], [0.12, 0.24, 0.3]);
    same(astraYao, 'skill', 'atkFlat', [1, 10, 15], [150, 300, 375]);
    same(astraYao, 'ult', 'dmg', [1, 10, 15], [1.6, 3.2, 4]);
    same(astraYao, 'ult', 'vuln', [1, 10, 15], [0.16, 0.32, 0.4]);
    same(astraYao, 'talent', 'perStack', [1, 10, 15], [0.025, 0.05, 0.0625]);
    same(astraYao, 'linkBasic', 'dmg', [1, 6, 10], [0.9, 1.8, 2.52]);
  });
});

describe('engine additions', () => {
  it('queueAbilities: normal uses with Energy, no Skill Points, one after the other', () => {
    const { b, self, mate, actions } = setup([ally('a'), ally('c')]);
    const sp = b.sp;
    const energy = [self.energy, mate.energy];
    const order: string[] = [];
    b.queueAbilities([
      { unit: self, slot: 'basic', cause: 'Test', before: () => order.push('before'), after: () => { order.push('after'); b.queueFollowUp(mate, { label: 'between', run: () => order.push('between') }, { front: true }); } },
      { unit: mate, slot: 'skill', after: () => order.push('last') },
    ]);
    internals(b).resolveQueue();
    expect(order).toEqual(['before', 'after', 'between', 'last']);
    expect(b.sp).toBe(sp);
    expect([self.energy - energy[0]!, mate.energy - energy[1]!]).toEqual([20, 30]);
    const steps = actions.filter((x) => x.kind === 'linked');
    expect(steps.map((x) => x.slot)).toEqual(['basic', 'skill']);
    expect(steps[0]!.label).toContain('(Test)');
  });

  it('ultFirst: a ready Ultimate goes before the extra turn, else nothing changes', () => {
    for (const ultFirst of [true, false]) {
      const kit = { ...ally('a').kit, policy: { chooseAction: () => ({ slot: 'basic' as const }), wantsUlt: () => true } };
      const { b, self, actions } = setup([{ kit, build: build('a') }]);
      actions.length = 0;
      b.queueExtraTurn(self, { front: true, ultFirst });
      self.energy = 200;
      internals(b).resolveQueue();
      expect(actions.map((x) => x.kind)).toEqual(ultFirst ? ['ult', 'extraTurn'] : ['extraTurn', 'ult']);
      expect(self.energy).toBeLessThan(200);
    }
  });

  it('buffProviders: buffs and active auras of other allies, each ally once', () => {
    const { b, self, units } = setup([ally('a'), ally('c'), ally('d')]);
    const [, c, d] = units;
    expect(b.buffProviders(self)).toEqual([]);
    b.addBuff(self, { id: 'own', name: 'own', kind: 'buff' }, { source: self });
    b.addBuff(self, { id: 'x', name: 'x', kind: 'buff' }, { source: c! });
    b.addBuff(self, { id: 'y', name: 'y', kind: 'neutral' }, { source: d! });
    b.addAura(c!, 'z', () => true, [{ stat: 'atkPct', value: 0.1 }]);
    expect(b.buffProviders(self)).toEqual([c]);
    let on = false;
    b.addAura(d!, 'w', (u) => u === self, [{ stat: 'atkPct', value: () => (on ? 0.1 : 0) }]);
    expect(b.buffProviders(self)).toEqual([c]);
    on = true;
    expect(b.buffProviders(self)).toEqual([c, d]);
  });
});

describe('Ellen', () => {
  it('Skill: 2 points, Bite Mark first, 400% and 240%', () => {
    const { b, self, foes } = setup([member(ellen)], 3);
    b.removeBuff(foes[0]!, BITE_MARK);
    const n = b.log.length;
    use(b, self, 'skill', foes[1]);
    expect(self.resources[BITE]).toBe(2);
    expect(hasBiteMark(foes[1]!)).toBe(true);
    const h = hitsSince(b, n, 'Blizzard');
    expect(foes.map((f) => mult(b, h, self, f))).toEqual([expect.closeTo(2.4, 6), expect.closeTo(4, 6), expect.closeTo(2.4, 6)]);
    expect(h).toHaveLength(15);
    // Only Basic ATK DMG is raised.
    expect(h.every((x) => x.breakdown.vulnMult === 1)).toBe(true);
    const m = b.log.length;
    use(b, self, 'basic', foes[1]);
    expect(hitsSince(b, m, 'Saw')[0]!.breakdown.vulnMult).toBeCloseTo(1.2, 6);
  });

  it('Bite Mark goes to the enemy with the highest HP when nobody has it', () => {
    const { b, self, foes } = setup([member(ellen)], 3);
    expect(foes.filter(hasBiteMark)).toEqual([foes[0]]);
    b.removeBuff(foes[0]!, BITE_MARK);
    foes[0]!.hp -= 1000;
    foes[1]!.hp -= 2000;
    turn(b, self);
    expect(hasBiteMark(foes[2]!)).toBe(true);
  });

  it('Ice Sea Diving: consumes everything, 1 more hit per point above 3, no Skill Point, no point for itself', () => {
    for (const [points, extra] of [[3, 0], [4, 1], [6, 3]] as const) {
      const { b, self, foes } = setup([member(ellen)], 3);
      setBite(self, points);
      const sp = b.sp;
      const n = b.log.length;
      use(b, self, 'enhancedBasic', foes[1]);
      expect(self.resources[BITE]).toBe(0);
      expect(b.sp).toBe(sp);
      const h = hitsSince(b, n, 'Ice Sea Diving');
      expect(h).toHaveLength(6 + extra);
      expect(mult(b, h.slice(0, 6), self, foes[1])).toBeCloseTo(4, 6);
      expect(mult(b, h.slice(0, 6), self, foes[0])).toBeCloseTo(2.4, 6);
      for (const x of h.slice(6)) expect(x.breakdown.base / b.total(self, 'atk')).toBeCloseTo(2, 6);
    }
  });

  it('cannot use Ice Sea Diving below 3 points, and auto-play then uses Skill or Basic ATK', () => {
    const { b, self, actions } = setup([member(ellen)]);
    setBite(self, 2);
    actions.length = 0;
    turn(b, self);
    setBite(self, 3);
    turn(b, self);
    b.gainSP(-10);
    setBite(self, 0);
    turn(b, self);
    expect(actions.map((x) => x.slot)).toEqual(['skill', 'enhancedBasic', 'basic']);
  });

  it('gains 1 point from Basic ATK, Skill and Ultimate of ally characters, max 6', () => {
    const { b, self, mate, foe } = setup([member(ellen), ally('x')]);
    setBite(self, 0);
    use(b, mate, 'basic', foe);
    use(b, mate, 'skill', foe);
    use(b, mate, 'ult', foe);
    expect(self.resources[BITE]).toBe(3);
    b.queueFollowUp(mate, { label: 'fua', tags: ['followUp'], run: () => b.dealDamage({ source: mate, target: foe, label: 'fua', tags: ['followUp'], element: 'ice', scaling: 'atk', multiplier: 1 }) });
    internals(b).resolveQueue();
    expect(self.resources[BITE]).toBe(3);
    // A Skill used as a follow-up (Seele) is still a Skill.
    b.queueFollowUp(mate, { label: 'auto', tags: ['skill'], uses: 'skill', run: () => b.dealDamage({ source: mate, target: foe, label: 'auto', tags: ['skill'], element: 'ice', scaling: 'atk', multiplier: 1 }) });
    internals(b).resolveQueue();
    expect(self.resources[BITE]).toBe(4);
    for (let i = 0; i < 5; i++) use(b, mate, 'basic', foe);
    expect(self.resources[BITE]).toBe(6);
  });

  it('Ultimate: 400% to all, 240% more to enemies with Bite Mark', () => {
    const { b, self, foes } = setup([member(ellen)], 3);
    const n = b.log.length;
    use(b, self, 'ult');
    const h = hitsSince(b, n, 'Ice Age');
    expect(mult(b, h, self, foes[0])).toBeCloseTo(6.4, 6);
    expect(mult(b, h, self, foes[2])).toBeCloseTo(4, 6);
  });

  it('Sharkboo: SPD 200, 600% on the marked enemy, 5 Energy, A6 1 point', () => {
    const { b, self, foes } = setup([member(ellen, { traces: only('a6') })], 3);
    const shark = b.units.find((u) => u.defId === 'ellen.sharkboo')!;
    expect(b.total(shark, 'spd')).toBe(200);
    b.removeBuff(foes[0]!, BITE_MARK);
    use(b, self, 'skill', foes[2]);
    setBite(self, 0);
    const energy = self.energy;
    const n = b.log.length;
    turn(b, shark);
    const h = hitsSince(b, n, 'Sharkboo');
    expect(mult(b, h, self)).toBeCloseTo(6, 6);
    expect(new Set(h.map((x) => x.targetId))).toEqual(new Set([foes[2]!.id]));
    expect(self.energy - energy).toBeCloseTo(5, 6);
    expect(self.resources[BITE]).toBe(1);
  });

  it('A2: CRIT DMG 64% per ally who buffs her, DMG 48% with two', () => {
    const { b, self, units } = setup([member(ellen, { traces: only('a2') }), ally('x'), ally('y'), ally('z')]);
    const cd = b.getStat(self, 'critDmg');
    const dmg = b.getStat(self, 'dmgBoost');
    const give = (from: UnitState) => b.addBuff(self, { id: `buff.${from.id}`, name: 'buff', kind: 'buff' }, { source: from });
    give(units[1]!);
    expect(b.getStat(self, 'critDmg') - cd).toBeCloseTo(0.64, 6);
    expect(b.getStat(self, 'dmgBoost')).toBeCloseTo(dmg, 6);
    give(units[2]!);
    give(units[3]!);
    expect(b.getStat(self, 'critDmg') - cd).toBeCloseTo(1.28, 6);
    expect(b.getStat(self, 'dmgBoost') - dmg).toBeCloseTo(0.48, 6);
  });

  it('A4: 3 points at the start; points above 6 advance her 10%, twice until her turn ends', () => {
    const { b, self, mate, foe } = setup([member(ellen, { traces: only('a4') }), ally('x')]);
    expect(self.resources[BITE]).toBe(3);
    setBite(self, 6);
    const before = left(b, self);
    for (let i = 0; i < 3; i++) use(b, mate, 'basic', foe);
    expect(before - left(b, self)).toBeCloseTo(2000, 4);
    turn(b, self);
    setBite(self, 6);
    const again = left(b, self);
    use(b, mate, 'basic', foe);
    expect(again - left(b, self)).toBeCloseTo(1000, 4);
  });

  it('Technique: 3 points, 10 Energy, 50% to all', () => {
    const { b, self } = setup([member(ellen, { technique: true })], 2);
    expect(self.resources[BITE]).toBe(3);
    expect(self.energy).toBeCloseTo(130, 6);
    const h = hitsSince(b, 0, 'Technique');
    expect(h).toHaveLength(2);
    expect(h[0]!.breakdown.base / b.total(self, 'atk')).toBeCloseTo(0.5, 6);
    expect(h[0]!.targetId).not.toBe(h[1]!.targetId);
  });

  it('Technique: nothing of it happens when a teammate starts the fight', () => {
    const attacker = (): TeamMemberInput => {
      const m = ally('x');
      return { kit: { ...m.kit, attackTechnique: true }, build: { ...m.build, technique: true } };
    };
    const late = setup([attacker(), member(ellen, { technique: true })], 2);
    expect(late.mate.resources[BITE] ?? 0).toBe(0);
    expect(late.mate.energy).toBeCloseTo(120, 6);
    expect(hitsSince(late.b, 0, 'Technique')).toHaveLength(0);
    // In front of the other attacker she starts it, and a support Technique (Astra Yao's, Robin • Summeretto's, Gilgamesh's) never takes that from her.
    expect(setup([member(ellen, { technique: true }), attacker()]).self.resources[BITE]).toBe(3);
    for (const support of [astraYao, robinSummeretto, gilgamesh]) {
      expect(setup([member(support, { technique: true }), member(ellen, { technique: true })]).mate.resources[BITE], support.id).toBe(3);
    }
  });

  it('E1: 4 points at the start of a turn, RES PEN, 25% advance after 6 points', () => {
    const { b, self, foe } = setup([member(ellen, { eidolon: 1 })]);
    setBite(self, 0);
    const n = b.log.length;
    turn(b, self);
    expect(hitsSince(b, n, 'Ice Sea Diving')).toHaveLength(3);
    expect(hitsSince(b, n, 'Ice Sea Diving')[0]!.breakdown.resMult).toBeCloseTo(1.2, 6);
    expect(left(b, self)).toBeCloseTo(10000, 4);
    setBite(self, 6);
    use(b, self, 'enhancedBasic', foe);
    expect(left(b, self)).toBeCloseTo(7500, 4);
  });

  it('E2: Sharkboo attacks after Ice Sea Diving, 1 more point, and the next one has 40% CRIT DMG', () => {
    const { b, self, foe } = setup([member(ellen, { eidolon: 2 })]);
    setBite(self, 3);
    const n = b.log.length;
    use(b, self, 'enhancedBasic', foe);
    expect(hitsSince(b, n, 'Sharkboo')).toHaveLength(9);
    expect(self.resources[BITE]).toBe(1);
    expect(b.getBuff(self, E2_CRIT)).toBeDefined();
    const first = hitsSince(b, n, 'Ice Sea Diving')[0]!.breakdown.critMult;
    setBite(self, 3);
    const m = b.log.length;
    use(b, self, 'enhancedBasic', foe);
    expect(hitsSince(b, m, 'Ice Sea Diving')[0]!.breakdown.critMult - first).toBeCloseTo(0.4 * b.getStat(self, 'critRate'), 6);
  });

  it('E4 and E6: DEF ignore and RES PEN of Ice Sea Diving; the Ultimate gives an extra turn with 6 points', () => {
    const { b, self, foe, actions } = setup([member(ellen, { eidolon: 6 })]);
    setBite(self, 3);
    const n = b.log.length;
    use(b, self, 'enhancedBasic', foe);
    expect(hitsSince(b, n, 'Ice Sea Diving')[0]!.breakdown.resMult).toBeCloseTo(1.4, 6);
    const e0 = setup([member(ellen)]);
    setBite(e0.self, 3);
    const m = e0.b.log.length;
    use(e0.b, e0.self, 'enhancedBasic', e0.foe);
    expect(hitsSince(b, n, 'Ice Sea Diving')[0]!.breakdown.defMult).toBeGreaterThan(hitsSince(e0.b, m, 'Ice Sea Diving')[0]!.breakdown.defMult);

    use(b, self, 'ult');
    use(b, self, 'ult');
    use(b, self, 'ult');
    expect(self.resources[REVELRY]).toBe(2);
    setBite(self, 0);
    actions.length = 0;
    turn(b, self);
    // Her turn, Sharkboo from E2, the extra turn with 6 points, Sharkboo again.
    expect(actions.filter((x) => x.slot).map((x) => x.kind)).toEqual(['turn', 'extraTurn']);
    expect(self.resources[REVELRY]).toBe(1);
  });
});

describe('Astra Yao', () => {
  it('Skill: ATK for the whole team from her own ATK, without counting itself', () => {
    const { b, self, mate } = setup([member(astraYao), ally('x')]);
    const own = b.total(self, 'atk');
    const his = b.total(mate, 'atk');
    use(b, self, 'skill', self);
    const gain = 0.24 * own + 300;
    expect(b.total(mate, 'atk') - his).toBeCloseTo(gain, 3);
    expect(b.total(self, 'atk') - own).toBeCloseTo(gain, 3);
    // 3 turns, counted at the start of hers.
    turn(b, self);
    turn(b, self);
    expect(b.getBuff(self, SONG)).toBeDefined();
    b.gainSP(-10);
    turn(b, self);
    expect(b.getBuff(self, SONG)).toBeUndefined();
    expect(b.total(mate, 'atk')).toBeCloseTo(his, 3);
  });

  it('Skill and A2 leave out converted ATK: what a teammate converts for her, and what her own Skill gives', () => {
    const { b, self, mate } = setup([member(astraYao, { traces: only('a2') }), ally('x')]);
    const base = b.getStat(self, 'critDmg');
    const his = b.total(mate, 'atk');
    const gain = () => b.total(mate, 'atk') - his;
    const flatAtk = (id: string, value: number, conversion?: boolean) =>
      b.addBuff(self, { id, name: id, kind: 'buff', modifiers: [{ stat: 'atkFlat', value, ...(conversion ? { conversion } : {}) }] }, { source: mate });
    flatAtk('fill', 2400 - b.total(self, 'atk'));
    use(b, self, 'skill', self);
    expect(gain()).toBeCloseTo(0.24 * 2400 + 300, 3);
    expect(b.total(self, 'atk')).toBeCloseTo(2400 + 0.24 * 2400 + 300, 3);
    expect(b.getStat(self, 'critDmg') - base).toBeCloseTo(0.4, 6);
    flatAtk('concerto', 1000, true);
    expect(gain()).toBeCloseTo(0.24 * 2400 + 300, 3);
    expect(b.getStat(self, 'critDmg') - base).toBeCloseTo(0.4, 6);
    flatAtk('plain', 200);
    expect(gain()).toBeCloseTo(0.24 * 2600 + 300, 3);
    expect(b.getStat(self, 'critDmg') - base).toBeCloseTo(0.6, 6);
  });

  it('Cadenza Cascade: 160% to all, 1 Skill Point, 30 Energy and 10 from A4 (20 with E1), E4 x1.6', () => {
    for (const [eidolon, energy, dmg] of [[0, 40, 1.6], [1, 50, 1.6], [4, 50, 2.56]] as const) {
      const { b, self, foes } = setup([member(astraYao, { traces: only('a4'), eidolon })], 3);
      use(b, self, 'skill', self);
      const sp = b.sp;
      const e = self.energy;
      const n = b.log.length;
      use(b, self, 'enhancedBasic');
      expect(b.sp).toBe(sp + 1);
      expect(self.energy - e).toBeCloseTo(energy, 6);
      expect(mult(b, hitsSince(b, n, 'Cadenza'), self, foes[2])).toBeCloseTo(dmg, 6);
    }
  });

  it('Syncopation: 1 per ally attack, 1 more per Basic ATK with A6, max 10; 5% Basic ATK DMG each and 40% DMG', () => {
    const { b, self, mate, foe } = setup([member(astraYao, { traces: only('a6') }), ally('x')]);
    use(b, mate, 'skill', foe);
    expect(syncopation(self)).toBe(1);
    const n = b.log.length;
    use(b, mate, 'basic', foe);
    expect(syncopation(self)).toBe(3);
    expect(hitsSince(b, n)[0]!.breakdown.dmgBoostMult).toBeCloseTo(1 + 0.4 + 0.15, 6);
    const m = b.log.length;
    use(b, mate, 'skill', foe);
    expect(hitsSince(b, m)[0]!.breakdown.dmgBoostMult).toBeCloseTo(1.4, 6);
    for (let i = 0; i < 6; i++) use(b, mate, 'basic', foe);
    expect(syncopation(self)).toBe(10);
    expect(b.getBuff(self, SYNCOPATION)!.remaining).toBe(3);
  });

  it('Syncopation: a follow-up counts once, before its first hit', () => {
    const { b, self, mate, foe } = setup([member(astraYao, { traces: only('a6') }), ally('x')]);
    const hit = (source: UnitState, tag: 'followUp' | 'additional') =>
      b.dealDamage({ source, target: foe, label: tag, tags: [tag], element: 'ice', scaling: 'atk', multiplier: 1 });
    b.queueFollowUp(mate, { label: 'extra', run: () => hit(mate, 'additional') });
    b.queueFollowUp(mate, { label: 'buff', run: () => undefined });
    internals(b).resolveQueue();
    // Additional DMG with no hit before it: one attack at its end, as every other "after an attack" effect sees it.
    expect(syncopation(self)).toBe(1);
    b.removeBuff(self, SYNCOPATION);
    const n = b.log.length;
    b.queueFollowUp(mate, { label: 'fua', tags: ['followUp'], run: () => { hit(mate, 'followUp'); hit(mate, 'additional'); hit(mate, 'followUp'); } });
    internals(b).resolveQueue();
    expect(syncopation(self)).toBe(1);
    expect(hitsSince(b, n).map((h) => +h.breakdown.dmgBoostMult.toFixed(6))).toEqual([1.4, 1.4, 1.4]);
    // Two characters in one joint follow-up: two attacks.
    const part = (unit: UnitState) => ({ unit, label: 'joint', run: () => { hit(unit, 'followUp'); hit(unit, 'followUp'); } });
    b.queueFollowUp(mate, { label: 'joint', tags: ['followUp'], run: () => undefined, joint: { parts: [part(mate), part(self)] } });
    internals(b).resolveQueue();
    expect(syncopation(self)).toBe(3);
  });

  it('Zone: 32% more DMG for 4 of her turns, Additional DMG after Basic ATKs of characters', () => {
    const { b, self, mate, foes } = setup([member(astraYao), ally('x')], 3);
    const n = b.log.length;
    use(b, self, 'ult');
    expect(mult(b, hitsSince(b, n, 'Encore'), self, foes[0])).toBeCloseTo(3.2, 6);
    expect(hitsSince(b, n, 'Encore')[0]!.breakdown.vulnMult).toBeCloseTo(1.32, 6);
    let at = b.log.length;
    use(b, mate, 'skill', foes[0]);
    expect(hitsSince(b, at, 'Zone')).toHaveLength(0);
    at = b.log.length;
    use(b, mate, 'basic', foes[0]);
    const z = hitsSince(b, at, 'Zone');
    expect(z).toHaveLength(1);
    expect(z[0]!.sourceUnitId).toBe(self.id);
    expect(z[0]!.breakdown.base / b.total(self, 'atk')).toBeCloseTo(0.4, 6);
    at = b.log.length;
    use(b, self, 'enhancedBasic');
    expect(hitsSince(b, at, 'Zone')).toHaveLength(3);
    for (let i = 0; i < 3; i++) turn(b, self);
    expect(b.getBuff(self, ZONE)).toBeDefined();
    turn(b, self);
    expect(b.getBuff(self, ZONE)).toBeUndefined();
  });

  it('A2: 50% CRIT Rate, 20% CRIT DMG per full 200 ATK above 2000, max 200%', () => {
    const cd = (atk: number) => {
      const { b, self } = setup([member(astraYao, { traces: only('a2') })]);
      const base = b.getStat(self, 'critDmg');
      expect(b.getStat(self, 'critRate')).toBeCloseTo(0.55, 6);
      b.addBuff(self, { id: 'atk', name: 'atk', kind: 'buff', modifiers: [{ stat: 'atkFlat', value: atk - b.total(self, 'atk') }] }, { source: self });
      return b.getStat(self, 'critDmg') - base;
    };
    expect(cd(1999)).toBeCloseTo(0, 6);
    expect(cd(2399)).toBeCloseTo(0.2, 6);
    expect(cd(2400)).toBeCloseTo(0.4, 6);
    expect(cd(9000)).toBeCloseTo(2, 6);
  });

  it('without Ellen her Ultimate gives 45 Energy in all; E6 adds 240 after the 1st and the 5th', () => {
    const { b, self } = setup([member(astraYao)]);
    self.energy = 0;
    use(b, self, 'ult');
    expect(self.energy).toBeCloseTo(45, 6);
    const e6 = setup([member(astraYao, { eidolon: 6 })]);
    expect(syncopation(e6.self)).toBe(10);
    const got = [1, 2, 3, 4, 5].map(() => {
      e6.self.energy = 0;
      use(e6.b, e6.self, 'ult');
      return e6.self.energy;
    });
    expect(got.map((x) => x > 200)).toEqual([true, false, false, false, true]);
    expect(e6.b.getStat(e6.self, 'resPen')).toBeCloseTo(0.2, 6);
  });

  it('E1: 24% of the whole attack as True DMG of the attacker, on the hit enemy with the highest HP, only in the Zone and for Basic ATK DMG', () => {
    const { b, self, mate, foes } = setup([member(astraYao, { eidolon: 1 }), ally('x')], 3);
    let n = b.log.length;
    use(b, mate, 'basic', foes[1]);
    expect(hitsSince(b, n, 'True DMG')).toHaveLength(0);
    use(b, self, 'ult');
    n = b.log.length;
    use(b, mate, 'skill', foes[1]);
    expect(hitsSince(b, n, 'True DMG')).toHaveLength(0);
    n = b.log.length;
    use(b, mate, 'basic', foes[1]);
    const all = hitsSince(b, n);
    const t = all.filter((h) => h.label.includes('True DMG'));
    expect(t).toHaveLength(1);
    expect(t[0]!.sourceUnitId).toBe(mate.id);
    expect(t[0]!.targetId).toBe(foes[1]!.id);
    expect(t[0]!.damage).toBeCloseTo(0.24 * sum(all.filter((h) => h !== t[0]).map((h) => h.damage)), 3);
    foes[2]!.hp -= 1;
    foes[0]!.hp = foes[2]!.hp - 1;
    foes[1]!.hp = foes[0]!.hp - 1;
    n = b.log.length;
    use(b, self, 'enhancedBasic');
    expect(hitsSince(b, n, 'True DMG').map((h) => h.targetId)).toEqual([foes[2]!.id]);
  });

  it('E2: 12% more ATK and 4% CRIT DMG per Syncopation', () => {
    const { b, self, mate, foe } = setup([member(astraYao, { eidolon: 2 }), ally('x')]);
    const own = b.total(self, 'atk');
    use(b, self, 'skill', self);
    expect(b.total(mate, 'atk') - 1000).toBeCloseTo(0.36 * own + 300, 3);
    const cd = b.getStat(mate, 'critDmg');
    use(b, mate, 'skill', foe);
    expect(b.getStat(mate, 'critDmg') - cd).toBeCloseTo(0.04, 6);
  });

  it('Technique: the Skill at the start, without a Skill Point', () => {
    const { b, self } = setup([member(astraYao, { technique: true })]);
    expect(b.getBuff(self, SONG)).toBeDefined();
    expect(b.sp).toBe(3);
  });
});

describe('Zoned In on Zero', () => {
  const pair = (e: Partial<CharacterBuild> = {}, a: Partial<CharacterBuild> = {}, enemies = 3) => {
    const s = setup([member(ellen, e), member(astraYao, a)], enemies);
    s.actions.length = 0;
    return s;
  };

  it("after Ellen's Ultimate: Ice Sea Diving, Minuet Pianissimo, an extra turn for Astra Yao", () => {
    const { b, self, mate, foes, actions } = pair();
    setBite(self, 2);
    const [e, a] = [self.energy, mate.energy];
    const sp = b.sp;
    const n = b.log.length;
    internals(b).performAbility(self, 'ult', undefined, 'ult');
    b.gainSP(-10); // so her extra turn is a plain Basic ATK
    internals(b).resolveQueue();
    expect(played(actions)).toEqual(['ellen:Welcome to the Ice Age', 'ellen:Ice Sea Diving', 'astrayao:Minuet Pianissimo', 'astrayao:Pirouette Pianissimo']);
    expect(actions.map((x) => x.kind)).toEqual(['ult', 'linked', 'linked', 'extraTurn']);
    // Ultimate 1, Minuet 1, Astra Yao's Basic ATK 1; Ice Sea Diving consumed none and gave none.
    expect(self.resources[BITE]).toBe(5);
    expect(sp - 3).toBe(0);
    expect(b.sp).toBe(1);
    expect(self.energy - e).toBeCloseTo(25, 6);
    expect(mate.energy - a).toBeCloseTo(30, 6);
    const dive = hitsSince(b, n, 'Ice Sea Diving');
    // The marked enemy stands at the end of the line: 2 targets x 2 hits, then 3 fixed ones.
    expect(foes.filter(hasBiteMark)).toEqual([foes[0]]);
    expect(dive).toHaveLength(4 + 3);
    expect(dive.slice(4).every((h) => Math.abs(h.breakdown.base / b.total(self, 'atk') - 2) < 1e-6)).toBe(true);
    const minuet = hitsSince(b, n, 'Minuet');
    expect(mult(b, minuet, mate, foes[0])).toBeCloseTo(1.8, 6);
    expect(mult(b, minuet, mate, foes[1])).toBeCloseTo(0.9, 6);
  });

  it("after Astra Yao's Ultimate: Cadenza Cascade, Saw Teeth Trimming, Ice Sea Diving; Ellen gets 4 points", () => {
    const { b, self, mate, actions } = pair();
    setBite(self, 0);
    const sp = b.sp;
    const e = mate.energy;
    use(b, mate, 'ult');
    expect(played(actions)).toEqual(['astrayao:Astral Encore', 'astrayao:Cadenza Cascade', 'ellen:Saw Teeth Trimming', 'ellen:Ice Sea Diving']);
    expect(self.resources[BITE]).toBe(4);
    expect(b.sp).toBe(sp);
    // No 40 Energy with Ellen in the team.
    expect(mate.energy - e).toBeCloseTo(35, 6);
  });

  it('Saw Teeth Trimming of the chain gives 2 points, and no Basic ATK of either chain moves a Skill Point', () => {
    const { b, self, mate } = pair({}, { traces: only('a4') });
    const sp: number[] = [];
    b.on('spChanged', ({ delta }) => sp.push(delta));
    setBite(self, 0);
    const seen: [string, number][] = [];
    b.on('afterAction', ({ label }) => seen.push([label, self.resources[BITE]!]));
    use(b, mate, 'ult');
    // Ultimate 1, Cadenza Cascade 1, Saw Teeth Trimming 2, Ice Sea Diving 0.
    expect(seen.map(([, n]) => n)).toEqual([1, 2, 4, 4]);
    expect(seen[2]![0]).toContain('Saw Teeth Trimming');
    expect(sp).toEqual([]);
  });

  it('comes right after the Ultimate, ahead of what was already waiting', () => {
    const { b, self, mate, actions } = pair();
    b.queueFollowUp(mate, { label: 'waiting', run: () => undefined });
    use(b, self, 'ult');
    expect(actions.map((x) => x.label).indexOf('waiting')).toBe(4);
  });

  it("Astra Yao's Ultimate goes first in the extra turn, with its own chain", () => {
    const { b, self, mate, actions } = setup([member(ellen), member(astraYao, {}, true)]);
    mate.energy = 0;
    actions.length = 0;
    internals(b).performAbility(self, 'ult', undefined, 'ult');
    b.on('afterAction', ({ label }) => { if (label.includes('Minuet')) mate.energy = 240; });
    internals(b).resolveQueue();
    expect(played(actions).slice(2, 8)).toEqual([
      'astrayao:Minuet Pianissimo', 'astrayao:Astral Encore', 'astrayao:Cadenza Cascade', 'ellen:Saw Teeth Trimming', 'ellen:Ice Sea Diving', 'astrayao:Shine for You in Every Hue',
    ]);
    expect(actions[7]!.kind).toBe('extraTurn');
  });

  it("clears Crowd Control of the partner, and needs a partner who can act", () => {
    const { b, self, mate, actions } = pair();
    b.addBuff(mate, { id: 'freeze', name: 'Freeze', kind: 'debuff', flags: ['cc', 'skipTurn'] }, { source: self });
    use(b, self, 'ult');
    expect(b.getBuff(mate, 'freeze')).toBeUndefined();
    actions.length = 0;
    b.addBuff(mate, { id: 'away', name: 'away', kind: 'neutral', flags: [CANNOT_ACT_FLAG] }, { source: mate });
    use(b, self, 'ult');
    expect(actions).toHaveLength(1);
  });

  it("E2 plays between the steps, E6 comes after Astra Yao's extra turn, E1 gives no advance", () => {
    const { b, self, actions } = pair({ eidolon: 6 });
    const before = left(b, self);
    use(b, self, 'ult');
    expect(played(actions).slice(0, 6)).toEqual([
      'ellen:Welcome to the Ice Age', 'ellen:Ice Sea Diving', 'ellen:Ellen Sharkboo'.replace('Ellen ', ''), 'astrayao:Minuet Pianissimo', 'astrayao:Shine for You in Every Hue', 'ellen:Ice Sea Diving',
    ]);
    expect(actions[5]!.kind).toBe('extraTurn');
    expect(self.resources[REVELRY]).toBe(0);
    // The extra turn's Ice Sea Diving consumed 6, so only that one advanced her.
    expect(before - left(b, self)).toBeCloseTo(2500, 4);
  });

  it('a real fight with both runs to the end', () => {
    const { b } = setup([member(ellen, { eidolon: 6, traces: only('a2', 'a4', 'a6') }, true), member(astraYao, { eidolon: 6, traces: only('a2', 'a4', 'a6') }, true), ally('x')], 3, 1e12);
    expect(() => b.run()).not.toThrow();
    expect(b.events.filter((e) => e.label?.includes('Zoned In on Zero')).length).toBeGreaterThan(10);
  });
});

describe('light cones', () => {
  it('No Shifts on Rainy Days: Snack, Iced Drink, and both together', () => {
    const { b, self, foe } = setup([withLc(member(ellen), noShiftsOnRainyDays)]);
    expect(b.getStat(self, 'energyRegen')).toBeCloseTo(0.12, 6);
    expect(b.getStat(self, 'critDmg')).toBeCloseTo(0.74, 6);
    const ignore = (tag: 'basic' | 'ult' | 'skill') => b.getStat(self, 'defIgnore', { attacker: self, target: foe, tags: [tag], element: 'ice' });
    expect(b.getBuff(self, ICED_DRINK)!.remaining).toBe(3);
    expect([ignore('basic'), ignore('ult'), ignore('skill')]).toEqual([0.12, 0.12, 0]);
    const atk = b.getStat(self, 'atkPct');
    use(b, self, 'basic', foe);
    expect(b.getStat(self, 'atkPct') - atk).toBeCloseTo(0.2, 6);
    expect(b.getBuff(self, SNACK)!.remaining).toBe(2);
    expect(ignore('basic')).toBeCloseTo(0.24, 6);
    expect(ignore('skill')).toBe(0);
    b.removeBuff(self, ICED_DRINK);
    expect(ignore('basic')).toBe(0);
  });

  it('Shine Bright Like Her: 24% advance for all allies and CRIT DMG after the Ultimate', () => {
    const { b, self, mate } = setup([withLc(member(astraYao), shineBrightLikeHer, 5), ally('x')]);
    const cd = b.getStat(mate, 'critDmg');
    const before = [left(b, self), left(b, mate)];
    use(b, self, 'ult');
    expect(before[0]! - left(b, self)).toBeCloseTo(2400, 4);
    expect(before[1]! - left(b, mate)).toBeCloseTo(2400, 4);
    expect(b.getStat(mate, 'critDmg') - cd).toBeCloseTo(0.8, 6);
    expect(b.getBuff(self, OUR_MELODY)!.remaining).toBe(4);
  });
});
