/**
 * HSR 4.1 content: Ashveil, The Finale of a Lie, Elation Brimming With Blessings, Punklorde Stage Zero and City of Converging Stars.
 */
import { describe, expect, it } from 'vitest';
import type { CharacterBuild, CharacterKit, DamageBreakdown, DamageLogEntry, DamageTag, EnemyDef, LightConeDef, RelicSetDef, StatKey, UnitState } from '../../core/types';
import { COUP_DE_MAIN_FLAG, DEPARTED_FLAG } from '../../core/types';
import { Battle, type EnemyInput, type TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { aglaea } from '../characters/aglaea';
import { ashveil, BAIT, BAITED_FIELD, baitOf, CHARGE, chargeOf, E1_VULN, E6_DMG, gluttonyOf, GLUTTONY } from '../characters/ashveil';
import { sparxie } from '../characters/sparxie';
import { V4_1_CHARACTERS } from '../characters/v4-1';
import { CHARACTERS, PLANAR_SETS } from '../index';
import { LIGHT_CONES } from '../lightcones';
import { elationBrimmingWithBlessings, sneering } from '../lightcones/elation';
import { theFinaleOfALie, UMBRA_DEVOURER } from '../lightcones/hunt';
import { cityOfConvergingStars, CONVERGING_STARS, PUNKLORDE, punklordeStageZero } from '../relics/planar';
import { defaultPolicy } from '../runtime';

const NO_TRACES = { a2: false, a4: false, a6: false };
const only = (t: 'a2' | 'a4' | 'a6') => ({ ...NO_TRACES, [t]: true });
const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), technique: false, traces: NO_TRACES, ...extra });
const sleepy = (o: Partial<EnemyDef> = {}) => dummyEnemy({ id: 'dummy', rank: 'elite', baseStats: { hp: 1e9, atk: 500, spd: 1 }, ...o });
const withHp = (id: string, hp: number, respawn = false): EnemyInput => ({ id, respawn, def: sleepy({ baseStats: { hp, atk: 500, spd: 1 } }) });
type Internals = { resolveQueue(): void; takeTurn(u: UnitState, extra: boolean): void; performAbility(u: UnitState, slot: string, t: UnitState | undefined, kind: string): void };
const internals = (b: Battle) => b as unknown as Internals;
const use = (b: Battle, u: UnitState, slot: string, target?: UnitState, kind = slot === 'ult' ? 'ult' : 'turn') => {
  internals(b).performAbility(u, slot, target, kind);
  internals(b).resolveQueue();
};
const turn = (b: Battle, u: UnitState) => {
  internals(b).takeTurn(u, false);
  internals(b).resolveQueue();
};
const member = (kit: CharacterKit, extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: { ...kit, policy: { ...(kit.policy ?? defaultPolicy), wantsUlt: () => false } }, build: build(kit.id, extra) });
const withLc = (m: TeamMemberInput, lc: LightConeDef, s: 1 | 2 | 3 | 4 | 5 = 1): TeamMemberInput => ({ ...m, build: { ...m.build, lightCone: { id: lc.id, superimposition: s } }, lightCone: lc });
const withSet = (m: TeamMemberInput, set: RelicSetDef): TeamMemberInput => ({ ...m, build: { ...m.build, relicSets: [{ id: set.id, pieces: 2 }] }, relicSets: [set] });
const ally = (id: string, path: CharacterKit['path'] = 'hunt'): TeamMemberInput => {
  const k = simpleKit({ id, spd: 1, atk: 1000, maxEnergy: 1e6, basic: { dmg: 1, toughness: 10 } });
  return { kit: { ...k, path, policy: { chooseAction: () => ({ slot: 'basic' }), wantsUlt: () => false } }, build: build(id) };
};
const line = (n: number): EnemyInput[] => Array.from({ length: n }, (_, i) => withHp(`e${i}`, 1e9));
function setup(team: TeamMemberInput[], foes: EnemyInput[] = line(1)) {
  const b = new Battle({ maxAv: 1000 });
  const units = team.map((m) => b.addCharacter(m));
  const enemies = foes.map((e) => b.addEnemy(e));
  const attacks: string[] = [];
  b.on('afterAttack', (e) => attacks.push(e.label));
  for (const u of units) u.energy = 0;
  b.start(team);
  return { b, units, self: units[0]!, mate: units[1]!, foes: enemies, foe: enemies[0]!, attacks };
}
const ctxOf = (b: Battle, self: UnitState) => ({ api: b, self });
type Hit = DamageLogEntry & { breakdown: DamageBreakdown };
const hitsSince = (b: Battle, n: number) => b.log.slice(n).filter((e): e is Hit => e.type === 'damage' && !!e.breakdown);
const sum = (n: number[]) => n.reduce((a, x) => a + x, 0);
/** Total ability multiplier of some hits: base DMG / ATK. */
const multiplier = (hits: Hit[], atk: number) => sum(hits.map((h) => h.breakdown.base)) / atk;
const stat = (b: Battle, u: UnitState, s: StatKey, tag?: DamageTag) => b.getStat(u, s, tag && { attacker: u, target: u, element: 'lightning', tags: [tag] });
const stacks = (b: Battle, u: UnitState, n: number) => b.addBuff(u, { id: GLUTTONY, name: 'Gluttony', kind: 'neutral', maxStacks: 99 }, { source: u, stacks: n });
const bait = (b: Battle, u: UnitState) => baitOf(ctxOf(b, u))?.id;

describe('registry', () => {
  it('has the character, 2 light cones and 2 planar sets of 4.1', () => {
    expect(V4_1_CHARACTERS).toEqual([ashveil]);
    expect(CHARACTERS['ashveil']).toBe(ashveil);
    expect(Object.values(LIGHT_CONES).filter((l) => l.meta?.releasedIn === '4.1').map((l) => l.id).sort()).toEqual(['elation-brimming-with-blessings', 'the-finale-of-a-lie']);
    expect(Object.values(PLANAR_SETS).filter((s) => s.meta?.releasedIn === '4.1').map((s) => s.id).sort()).toEqual(['city-of-converging-stars', 'punklorde-stage-zero']);
    expect(LIGHT_CONES[ashveil.signatureLightCone!]).toBe(theFinaleOfALie);
  });
});

describe('Ashveil: Bait', () => {
  it('the enemy with the lowest HP is the Bait from the start, and the next lowest once it falls', () => {
    const { b, self, foes } = setup([member(ashveil), ally('a')], [withHp('big', 1e9), withHp('small', 100), withHp('mid', 1e8)]);
    expect(bait(b, self)).toBe('small');
    use(b, self, 'basic', foes[1]);
    expect(foes[1]!.alive).toBe(false);
    expect(bait(b, self)).toBe('mid');
    expect(foes.filter((f) => f.alive && b.getBuff(f, BAIT)).length).toBe(1);
  });

  it('while it exists every enemy has 40% less DEF, enemies that join later included', () => {
    const { b, self, foes } = setup([member(ashveil)], [withHp('small', 100, true), withHp('big', 1e9)]);
    for (const f of foes) expect(stat(b, f, 'defReduction')).toBeCloseTo(0.4, 12);
    use(b, self, 'basic', foes[0]);
    const joined = b.enemies(self).find((e) => e.id !== 'small' && e.id !== 'big')!;
    expect(stat(b, joined, 'defReduction')).toBeCloseTo(0.4, 12);
    expect(joined.buffs.some((x) => x.def.id === BAITED_FIELD && x.def.kind === 'debuff')).toBe(true);
  });

  it('the Skill moves the mark for 200%; on the Bait it deals 300% and gives the Skill Point back', () => {
    const { b, self, foes } = setup([member(ashveil)], line(2));
    const atk = b.total(self, 'atk');
    expect(bait(b, self)).toBe('e0');
    let n = b.log.length;
    let sp = b.sp;
    use(b, self, 'skill', foes[1]);
    expect(multiplier(hitsSince(b, n), atk)).toBeCloseTo(2, 9);
    expect(hitsSince(b, n).length).toBe(2);
    expect(b.sp).toBe(sp - 1);
    expect(bait(b, self)).toBe('e1');
    expect(b.getBuff(foes[0]!, BAIT)).toBeUndefined();
    n = b.log.length;
    sp = b.sp;
    use(b, self, 'skill', foes[1]);
    expect(multiplier(hitsSince(b, n), atk)).toBeCloseTo(3, 9);
    expect(b.sp).toBe(sp);
    expect(self.energy).toBeCloseTo(60, 9);
  });
});

describe('Ashveil: Talent', () => {
  it("a teammate's attack on the Bait: 8 fixed Energy, 1 Charge, a 200% Follow-Up ATK of 10 hits, then 2 Gluttony and 5 Energy", () => {
    const { b, self, mate, foe } = setup([member(ashveil, { relicStats: { energyRegen: 1 } }), ally('a')]);
    expect(chargeOf(self)).toBe(2);
    const n = b.log.length;
    use(b, mate, 'basic', foe);
    const own = hitsSince(b, n).filter((h) => h.label.includes('Rancor'));
    expect(own.length).toBe(10);
    expect(multiplier(own, b.total(self, 'atk'))).toBeCloseTo(2, 9);
    expect(chargeOf(self)).toBe(1);
    expect(gluttonyOf(self)).toBe(2);
    expect(self.energy).toBeCloseTo(8 + 5 * (1 + stat(b, self, 'energyRegen')), 9);
  });

  it('without Charge he still gets the 8 Energy, but no Follow-Up ATK', () => {
    const { b, self, mate, foe, attacks } = setup([member(ashveil), ally('a')]);
    for (let i = 0; i < 3; i++) use(b, mate, 'basic', foe);
    expect(attacks.filter((l) => l.includes('Rancor')).length).toBe(2);
    expect(chargeOf(self)).toBe(0);
    expect(b.getBuff(self, CHARGE)).toBeUndefined();
    expect(self.energy).toBeCloseTo(3 * 8 + 2 * 5, 9);
  });

  it('his own attacks and attacks on other enemies do nothing', () => {
    const { b, self, mate, foes } = setup([member(ashveil), ally('a')], line(2));
    use(b, self, 'basic', foes[0]);
    use(b, mate, 'basic', foes[1]);
    expect(chargeOf(self)).toBe(2);
    expect(self.energy).toBeCloseTo(20, 9);
  });

  it('Gluttony stops at 12', () => {
    const { b, self, mate, foe } = setup([member(ashveil), ally('a')]);
    stacks(b, self, 11);
    use(b, mate, 'basic', foe);
    expect(gluttonyOf(self)).toBe(12);
  });

  it('Technique: 100% ATK to all enemies without Toughness, and 1 more Charge', () => {
    const { b, self, foes } = setup([member(ashveil, { technique: true })], line(3));
    expect(chargeOf(self)).toBe(3);
    expect(hitsSince(b, 0).map((h) => h.targetId).sort()).toEqual(['e0', 'e1', 'e2']);
    for (const f of foes) expect(f.toughness).toBe(f.maxToughness);
  });
});

describe('Ashveil: Ultimate', () => {
  it('400%, 3 Charge, then one enhanced Follow-Up ATK that eats 4 Gluttony for 200% each', () => {
    const { b, self, foe, attacks } = setup([member(ashveil)]);
    stacks(b, self, 11);
    const n = b.log.length;
    const atk = b.total(self, 'atk');
    use(b, self, 'ult', foe);
    const hits = hitsSince(b, n);
    const [ultHits, fua] = [hits.filter((h) => h.label.includes('Banquet')), hits.filter((h) => h.label.includes('Rancor'))];
    expect(ultHits.length).toBe(20);
    expect(multiplier(ultHits, atk)).toBeCloseTo(4, 9);
    // 200% + 2 x 200% (11 -> 7 -> 3)
    expect(multiplier(fua, atk)).toBeCloseTo(6, 9);
    expect(gluttonyOf(self)).toBe(3 + 2);
    expect(chargeOf(self)).toBe(3);
    // One attack for the Ultimate and one for the whole Follow-Up ATK; 5 Energy each.
    expect(attacks.length).toBe(2);
    expect(self.energy).toBeCloseTo(10, 9);
  });

  it('reduces 30 + 5 Toughness in total, however much Gluttony it eats', () => {
    const { b, self, foe } = setup([member(ashveil)], [{ id: 'e', def: sleepy({ weaknesses: ['lightning'], toughness: 1000 }) }]);
    stacks(b, self, 12);
    use(b, self, 'ult', foe);
    expect(foe.maxToughness - foe.toughness).toBeCloseTo(35, 9);
  });

  it('kills move the rest of the Follow-Up ATK to the new Bait, and with A2 every kill feeds it', () => {
    const { b, self, foes } = setup([member(ashveil, { traces: only('a2') })], [withHp('big', 1e12), withHp('s1', 10), withHp('s2', 11)]);
    stacks(b, self, 2);
    use(b, self, 'ult', foes[0]);
    // Ultimate +2 = 4. First instance on the big one, 4 eaten for one more on it: 0 left, +2 at the end.
    expect(gluttonyOf(self)).toBe(2);
    stacks(b, self, 4);
    use(b, self, 'ult', foes[1]);
    // 6 + 2 = 8. The Ultimate itself kills s1 (no Gluttony: not a Follow-Up ATK), the first instance kills s2 (+1 = 9), then 2 instances on the big one, +2.
    expect(foes.map((f) => f.alive)).toEqual([true, false, false]);
    expect(gluttonyOf(self)).toBe(1 + 2);
  });

  it('ends at once when nobody is left, and keeps the Gluttony', () => {
    const { b, self, foes } = setup([member(ashveil)], [withHp('s1', 10), withHp('s2', 11)]);
    stacks(b, self, 12);
    use(b, self, 'ult', foes[0]);
    expect(foes.some((f) => f.alive)).toBe(false);
    expect(gluttonyOf(self)).toBe(12);
  });

  it('the enhanced Follow-Up ATK plays before a follow-up that was already waiting', () => {
    const { b, self, foe, mate, attacks } = setup([member(ashveil), ally('a')]);
    b.queueFollowUp(mate, { label: 'waiting', tags: ['followUp'], run: () => b.dealDamage({ source: mate, target: foe, label: 'waiting', tags: ['followUp'], element: 'fire', scaling: 'atk', multiplier: 1 }) });
    use(b, self, 'ult', foe);
    expect(attacks.map((l) => (l === 'waiting' ? l : l.includes('Enhanced') ? 'enhanced' : l.includes('Banquet') ? 'ult' : 'talent'))).toEqual(['ult', 'enhanced', 'waiting', 'talent']);
  });
});

describe('Ashveil: edge cases', () => {
  it('an attack that defeats the Bait still gives 8 Energy, and the Follow-Up ATK goes to the new Bait', () => {
    const { b, self, mate, foes } = setup([member(ashveil), ally('a')], [withHp('small', 10), withHp('big', 1e9)]);
    const n = b.log.length;
    use(b, mate, 'basic', foes[0]);
    expect([self.energy, chargeOf(self)]).toEqual([8 + 5, 1]);
    expect(hitsSince(b, n).filter((h) => h.label.includes('Rancor')).map((h) => h.targetId)).toEqual(Array(10).fill('big'));
  });

  it('an attack that defeats the last enemy gives the 8 Energy but spends no Charge, also when another one enters', () => {
    for (const respawn of [false, true]) {
      const { b, self, mate, foe, attacks } = setup([member(ashveil), ally('a')], [withHp('small', 10, respawn)]);
      use(b, mate, 'basic', foe);
      expect([self.energy, chargeOf(self)]).toEqual([8, 2]);
      expect(attacks.some((l) => l.includes('Rancor'))).toBe(false);
    }
  });

  it('one attack that defeats the Bait and then hits the new one counts once', () => {
    const { b, self, mate, foes, attacks } = setup([member(ashveil), ally('a')], [withHp('small', 10), withHp('big', 1e9)]);
    b.queueFollowUp(mate, { label: 'x', tags: ['followUp'], run: () => { for (const t of [foes[0]!, foes[1]!, foes[1]!]) b.dealDamage({ source: mate, target: t, label: 'x', tags: ['followUp'], element: 'fire', scaling: 'atk', multiplier: 1 }); } });
    internals(b).resolveQueue();
    expect(foes[0]!.alive).toBe(false);
    expect([self.energy, chargeOf(self)]).toEqual([8 + 5, 1]);
    expect(attacks.filter((l) => l.includes('Rancor')).length).toBe(1);
  });

  it('a waiting Follow-Up ATK with nobody left to hit gives its Charge back', () => {
    const { b, self, mate, foe } = setup([member(ashveil), ally('a')]);
    internals(b).performAbility(mate, 'basic', foe, 'turn');
    expect(chargeOf(self)).toBe(1);
    const waiting = (b as unknown as { actionQueue: { action: { run(): void } }[] }).actionQueue[0]!;
    foe.alive = false;
    waiting.action.run();
    expect([self.energy, chargeOf(self), gluttonyOf(self)]).toEqual([8, 2, 0]);
    // Never more than 3, e.g. when his Ultimate filled the Charge in the meantime.
    for (let i = 0; i < 3; i++) waiting.action.run();
    expect(chargeOf(self)).toBe(3);
  });

  it('A2: the Gluttony of a kill during the enhanced Follow-Up ATK pays for one more instance at once', () => {
    const { b, self, foes } = setup([member(ashveil, { traces: only('a2') })], [withHp('big', 1e12), withHp('s1', 10), withHp('s2', 11)]);
    stacks(b, self, 1);
    const n = b.log.length;
    use(b, self, 'ult', foes[1]);
    // 1 + 2 = 3 is not enough; the first instance defeats s2 (+1 = 4), so one more goes to the big one. Then +2.
    const extra = hitsSince(b, n).filter((h) => h.label.includes('Gluttony'));
    expect(extra.map((h) => h.targetId)).toEqual(Array(10).fill('big'));
    expect(gluttonyOf(self)).toBe(2);
  });

  it('Additional DMG alone is not an attack on the Bait', () => {
    const { b, self, mate, foe } = setup([member(ashveil), ally('a')]);
    b.queueFollowUp(mate, { label: 'x', run: () => b.dealDamage({ source: mate, target: foe, label: 'x', tags: ['additional'], element: 'fire', scaling: 'atk', multiplier: 1 }) });
    internals(b).resolveQueue();
    expect([self.energy, chargeOf(self)]).toEqual([0, 2]);
  });

  it('off the field: the Energy of every attack, one waiting Follow-Up ATK for one Charge', () => {
    const { b, self, mate, foe, attacks } = setup([member(ashveil), ally('a')]);
    b.departTeammates(mate);
    use(b, mate, 'basic', foe);
    use(b, mate, 'basic', foe);
    expect([self.energy, chargeOf(self)]).toEqual([16, 1]);
    expect(attacks.some((l) => l.includes('Rancor'))).toBe(false);
    b.returnTeammates(mate);
    internals(b).resolveQueue();
    expect(attacks.filter((l) => l.includes('Rancor')).length).toBe(1);
  });

  it('a joint attack gives 8 Energy twice but one Follow-Up ATK', () => {
    const { b, self, foe, units, attacks } = setup([member(ashveil), member(aglaea)]);
    use(b, units[1]!, 'skill');
    use(b, units[1]!, 'enhancedBasic', foe);
    expect(attacks.filter((l) => l.includes('Rancor')).length).toBe(1);
    expect(chargeOf(self)).toBe(1);
    expect(self.energy).toBeCloseTo(2 * 8 + 5, 9);
  });

  it('Coup de Main: the copy marks the enemy, so the real Skill is on the Bait', () => {
    const { b, self, foes } = setup([member(ashveil, { traces: only('a2') })], line(2));
    b.addBuff(self, { id: 'x.coup', name: 'x', kind: 'buff', flags: [COUP_DE_MAIN_FLAG] }, { source: self });
    foes[1]!.hp *= 0.5; // auto-play's target; the Bait is still the other one
    const [n, sp] = [b.log.length, b.sp];
    turn(b, self);
    expect(multiplier(hitsSince(b, n), b.total(self, 'atk'))).toBeCloseTo(2 + 3, 9);
    expect(gluttonyOf(self)).toBe(2);
    expect(b.sp).toBe(sp);
  });

  it('the Ultimate defeats the last enemy: the enhanced Follow-Up ATK hits the one that enters', () => {
    const { b, self, foe } = setup([member(ashveil)], [withHp('small', 10, true)]);
    stacks(b, self, 3);
    const n = b.log.length;
    use(b, self, 'ult', foe);
    expect(new Set(hitsSince(b, n).filter((h) => h.label.includes('Rancor')).map((h) => h.targetId)).size).toBe(1);
    expect(hitsSince(b, n).find((h) => h.label.includes('Rancor'))!.targetId).not.toBe('small');
    expect(gluttonyOf(self)).toBe(3 + 2);
  });

  it('auto-play: Skill on the enemy the team focuses while there are Skill Points, Ultimate when ready', () => {
    const { b, self, foes } = setup([{ kit: ashveil, build: build('ashveil') }], line(2));
    foes[1]!.hp *= 0.5;
    const p = ashveil.policy!;
    const ctx = ctxOf(b, self) as unknown as Parameters<typeof p.chooseAction>[0];
    expect(p.chooseAction(ctx)).toEqual({ slot: 'skill', target: foes[1] });
    b.gainSP(-b.sp);
    expect(p.chooseAction(ctx).slot).toBe('basic');
    expect(p.wantsUlt!(ctx)).toBe(true);
  });
});

describe('Ashveil: traces and Eidolons', () => {
  it('A2: Skill +1, Ultimate +2 Gluttony before their damage', () => {
    const { b, self, foe } = setup([member(ashveil, { traces: only('a2') })]);
    use(b, self, 'skill', foe);
    expect(gluttonyOf(self)).toBe(1);
    use(b, self, 'ult', foe);
    expect(gluttonyOf(self)).toBe(3 + 2);
  });

  it('A4: +80% and +10% per Gluttony he still has: each extra instance is weaker than the one before', () => {
    const { b, self, foe } = setup([member(ashveil, { traces: only('a4') })]);
    stacks(b, self, 9);
    const n = b.log.length;
    use(b, self, 'ult', foe);
    const hits = hitsSince(b, n);
    const minor = 0.144;
    expect(hits[0]!.breakdown.dmgBoostMult).toBeCloseTo(1 + minor, 9);
    const perInstance = [0, 1, 2].map((i) => hits[20 + 10 * i]!.breakdown.dmgBoostMult);
    expect(perInstance[0]).toBeCloseTo(1 + minor + 0.8 + 0.9, 9);
    expect(perInstance[1]).toBeCloseTo(1 + minor + 0.8 + 0.5, 9);
    expect(perInstance[2]).toBeCloseTo(1 + minor + 0.8 + 0.1, 9);
  });

  it('A6: all allies CRIT DMG +40%, Follow-Up ATKs +120%, only while he is on the field', () => {
    const { b, self, mate } = setup([member(ashveil, { traces: only('a6') }), ally('a')]);
    const base = 0.5;
    expect(stat(b, mate, 'critDmg', 'basic')).toBeCloseTo(base + 0.4, 9);
    expect(stat(b, mate, 'critDmg', 'followUp')).toBeCloseTo(base + 1.2, 9);
    b.addBuff(self, { id: 'away', name: 'away', kind: 'neutral', flags: [DEPARTED_FLAG] }, { source: self });
    expect(stat(b, mate, 'critDmg', 'followUp')).toBeCloseTo(base, 9);
  });

  it('E1: enemies take 24% more DMG, 36% (not 60%) at half HP or lower', () => {
    const { b, foe } = setup([member(ashveil, { eidolon: 1 })]);
    // An unremovable debuff, next to the mark and the DEF reduction.
    expect(foe.buffs.filter((x) => x.def.kind === 'debuff' && x.def.dispellable === false).map((x) => x.def.id).sort()).toEqual([BAIT, BAITED_FIELD, E1_VULN].sort());
    expect(stat(b, foe, 'vulnerability')).toBeCloseTo(0.24, 12);
    foe.hp = 0.5 * b.maxHp(foe);
    expect(stat(b, foe, 'vulnerability')).toBeCloseTo(0.36, 12);
  });

  it('E2: up to 18 Gluttony, and 35% of the eaten stacks come back, rounded down', () => {
    const { b, self, foe } = setup([member(ashveil, { eidolon: 2, traces: only('a2') })]);
    stacks(b, self, 17);
    use(b, self, 'ult', foe);
    // 18 (cap) -> 16 eaten, 2 left, +2 from the Talent, +5 (35% of 16 = 5.6)
    expect(gluttonyOf(self)).toBe(2 + 2 + 5);
  });

  it('E4: the ATK already counts for the Ultimate', () => {
    const { b, self, foe } = setup([member(ashveil, { eidolon: 4 })]);
    const before = b.total(self, 'atk');
    use(b, self, 'ult', foe);
    expect(b.total(self, 'atk')).toBeCloseTo(before + 0.4 * 776.16, 6);
  });

  it('E6: RES -20%, and +4% DMG for every Gluttony really gained, up to 30', () => {
    const { b, self, mate, foe } = setup([member(ashveil, { eidolon: 6, traces: only('a2') }), ally('a')]);
    expect(stat(b, foe, 'resReduction')).toBeCloseTo(0.2, 12);
    use(b, mate, 'basic', foe);
    use(b, self, 'skill', foe);
    expect(b.getBuff(self, E6_DMG)!.stacks).toBe(3);
    stacks(b, self, 15);
    use(b, self, 'skill', foe);
    expect(gluttonyOf(self)).toBe(18);
    expect(b.getBuff(self, E6_DMG)!.stacks).toBe(3);
    for (let i = 0; i < 8; i++) use(b, self, 'ult', foe);
    expect(b.getBuff(self, E6_DMG)!.stacks).toBe(30);
  });
});

describe('light cones', () => {
  it('The Finale of a Lie: at the start and after every 4th Follow-Up ATK, 3 turns', () => {
    const { b, self, foe } = setup([withLc(member(ashveil), theFinaleOfALie), ally('a')]);
    expect(stat(b, self, 'critRate')).toBeCloseTo(0.05 + 0.18, 9);
    expect(stat(b, self, 'atkPct')).toBeCloseTo(0.1 + 0.4, 9);
    expect(stat(b, foe, 'vulnerability')).toBeCloseTo(0.2, 9);
    for (let i = 0; i < 3; i++) turn(b, self);
    expect(b.getBuff(self, UMBRA_DEVOURER)).toBeUndefined();
    expect(stat(b, foe, 'vulnerability')).toBe(0);
    for (let i = 0; i < 3; i++) use(b, self, 'ult', foe);
    expect(b.getBuff(self, UMBRA_DEVOURER)).toBeUndefined();
    use(b, self, 'ult', foe);
    expect(b.getBuff(self, UMBRA_DEVOURER)?.remaining).toBe(3);
  });

  it('The Finale of a Lie: with two wearers the bigger DMG taken counts once, each has their own ATK', () => {
    const { b, units, foe } = setup([withLc(member(ashveil), theFinaleOfALie), withLc(ally('a'), theFinaleOfALie, 5)]);
    expect(stat(b, foe, 'vulnerability')).toBeCloseTo(0.3, 9);
    expect(stat(b, units[1]!, 'atkPct')).toBeCloseTo(0.8, 9);
  });

  it('Elation Brimming With Blessings: ATK, and Elation for the one ally character the Skill or Ultimate aims at', () => {
    const k = simpleKit({ id: 'giver', spd: 1, atk: 1000, maxEnergy: 100, basic: { dmg: 1, toughness: 10 } });
    const giver: CharacterKit = { ...k, path: 'elation', abilities: { ...k.abilities, skill: { ...k.abilities.skill, tags: [], target: 'singleAlly', run: () => {} } } };
    const { b, self, mate } = setup([withLc(member(giver), elationBrimmingWithBlessings), ally('a')]);
    expect(stat(b, self, 'atkPct')).toBeCloseTo(0.2, 9);
    use(b, self, 'skill', mate);
    expect(stat(b, mate, 'elation')).toBeCloseTo(0.12, 9);
    expect(stat(b, self, 'elation')).toBe(0);
    turn(b, mate);
    expect(stat(b, mate, 'elation')).toBeCloseTo(0.12, 9);
    turn(b, mate);
    expect(stat(b, mate, 'elation')).toBe(0);
  });
});

describe('planar sets', () => {
  const cd = (b: Battle, u: UnitState) => b.getBuff(u, PUNKLORDE)?.modifiers?.[0]?.value ?? b.getBuff(u, PUNKLORDE)?.def.modifiers?.[0]?.value;
  it('Punklorde Stage Zero: 40% gives 20% CRIT DMG, 80% makes it 32%, and it stays when the Elation drops', () => {
    const { b, self } = setup([withSet(ally('a', 'elation'), punklordeStageZero)]);
    expect(stat(b, self, 'elation')).toBeCloseTo(0.08, 9);
    const more = (value: number) => b.addBuff(self, { id: 'more', name: 'more', kind: 'buff', modifiers: [{ stat: 'elation', value }] }, { source: self });
    more(0.31);
    expect(cd(b, self)).toBeUndefined();
    b.removeBuff(self, 'more');
    more(0.32);
    expect(cd(b, self)).toBe(0.2);
    b.removeBuff(self, 'more');
    expect(cd(b, self)).toBe(0.2);
    more(0.72);
    expect(cd(b, self)).toBe(0.32);
    expect(stat(b, self, 'critDmg')).toBeCloseTo(0.5 + 0.32, 9);
  });

  it('Punklorde Stage Zero: Elation that only lasts during an Aha Instant is enough', () => {
    const { b, self } = setup([withSet(withLc(member(sparxie), sneering), punklordeStageZero)]);
    expect(cd(b, self)).toBeUndefined();
    expect(stat(b, self, 'elation')).toBeLessThan(0.4);
    expect(stat(b, self, 'elation') + 0.16).toBeGreaterThan(0.4);
    b.queueAhaExtraTurn(self, 20);
    internals(b).resolveQueue();
    expect(cd(b, self)).toBe(0.2);
  });

  it('City of Converging Stars: ATK from the first hit of a Follow-Up ATK on, CRIT DMG for the team after a kill, once', () => {
    const { b, self, mate, foes } = setup([withSet(member(ashveil), cityOfConvergingStars), withSet(ally('a'), cityOfConvergingStars)], [withHp('big', 1e12), withHp('small', 10)]);
    const base = b.total(self, 'atk');
    use(b, self, 'basic', foes[0]);
    expect(b.getBuff(self, CONVERGING_STARS)).toBeUndefined();
    const crit = stat(b, mate, 'critDmg');
    use(b, self, 'basic', foes[1]);
    expect(stat(b, mate, 'critDmg')).toBeCloseTo(crit + 0.12, 9);
    const n = b.log.length;
    use(b, mate, 'basic', foes[0]);
    const own = hitsSince(b, n).filter((h) => h.label.includes('Rancor'));
    expect(multiplier(own, base + 0.24 * 776.16)).toBeCloseTo(2, 9);
    expect(b.getBuff(self, CONVERGING_STARS)?.remaining).toBe(2);
    expect(b.getBuff(mate, CONVERGING_STARS)).toBeUndefined();
  });
});
