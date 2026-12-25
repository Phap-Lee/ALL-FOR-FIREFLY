/**
 * HSR 4.5 content: Robin • Summeretto, Aventurine • Waveflair and the 4 light cones, and the engine additions (docs/ENGINE.md 5zd).
 */
import { describe, expect, it } from 'vitest';
import type { BattleEvents, CharacterBuild, CharacterKit, DamageBreakdown, DamageLogEntry, EnemyDef, LightConeDef, StatKey, UnitState } from '../../core/types';
import { NO_ALLY_ADVANCE_FLAG } from '../../core/types';
import { Battle, type EnemyInput, type TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { ALONE, A6_CRIT, E4_DEF, FERVOR, NEXT_ALL_IN, ULT_SPD, aventurineWaveflair, fervor } from '../characters/aventurinewaveflair';
import { A2_ATK, A2_CRIT, E4_SPD, FEVER, GROOVE, MEMBERS, SONGBIRDS, SPECIAL_GUEST, TALLY, TECHNIQUE_DMG, VIBES, guestFor, robinSummeretto, vibes } from '../characters/robinsummeretto';
import { GODMODE, silverWolfLv999 } from '../characters/silverwolf-lv999';
import { trailblazerElation } from '../characters/trailblazer-elation';
import { V4_5_CHARACTERS } from '../characters/v4-5';
import { yaoGuang } from '../characters/yaoguang';
import { certifiedBanger, isCertifiedBanger } from '../elation';
import { CHARACTERS } from '../index';
import { LIGHT_CONES } from '../lightcones';
import { UPDRAFT, UPTREND, aLittleGetaway, summerRidesTheSurf } from '../lightcones/elation';
import { OVERTAKE, raceToTheHorizon } from '../lightcones/hunt';
import { NEW_MELODY, riseAndSing } from '../lightcones/remembrance';
import { defaultPolicy } from '../runtime';

const NO_TRACES = { a2: false, a4: false, a6: false };
const only = (t: 'a2' | 'a4' | 'a6') => ({ ...NO_TRACES, [t]: true });
const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), technique: false, traces: NO_TRACES, ...extra });
const sleepy = (o: Partial<EnemyDef> = {}) => dummyEnemy({ id: 'dummy', rank: 'elite', baseStats: { hp: 1e9, atk: 500, spd: 1 }, ...o });
const line = (n: number): EnemyInput[] => Array.from({ length: n }, (_, i) => ({ id: `e${i}`, def: sleepy() }));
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
const ally = (id: string, atk = 1000): TeamMemberInput => {
  const k = simpleKit({ id, spd: 1, atk, maxEnergy: 200, basic: { dmg: 1, toughness: 10 } });
  return { kit: { ...k, policy: { chooseAction: () => ({ slot: 'basic' }), wantsUlt: () => false } }, build: build(id) };
};
function setup(team: TeamMemberInput[], enemies = 1) {
  const b = new Battle({ maxAv: 1000 });
  const units = team.map((m) => b.addCharacter(m));
  const foes = line(enemies).map((e) => b.addEnemy(e));
  const actions: BattleEvents['beforeAction'][] = [];
  const attacks: BattleEvents['afterAttack'][] = [];
  b.on('beforeAction', (e) => actions.push(e));
  b.on('afterAttack', (e) => attacks.push(e));
  b.start(team);
  return { b, units, self: units[0]!, mate: units[1]!, foes, foe: foes[0]!, actions, attacks, aha: b.units.find((u) => u.defId === 'aha')! };
}
type Hit = DamageLogEntry & { breakdown: DamageBreakdown };
const hitsSince = (b: Battle, n: number, text = '') => b.log.slice(n).filter((e): e is Hit => e.type === 'damage' && !!e.breakdown && e.label.includes(text));
const entriesSince = (b: Battle, n: number, text = '') => b.log.slice(n).filter((e): e is DamageLogEntry => e.type === 'damage' && e.label.includes(text));
const sum = (n: number[]) => n.reduce((a, x) => a + x, 0);
const stat = (b: Battle, u: UnitState, s: StatKey) => b.getStat(u, s);
const LEVEL = 7535.107;
const elationMult = (hits: Hit[]) => sum(hits.map((h) => h.breakdown.base)) / LEVEL;
const birdsOf = (b: Battle, u: UnitState) => b.memospriteOf(u)!;
const countdown = (b: Battle) => b.units.find((u) => u.defId === 'robinsummeretto.fever' && u.alive);
const onOrder = (b: Battle, u: UnitState) => b.turnOrder().includes(u);

describe('registry', () => {
  it('has the 2 characters and 4 light cones of 4.5', () => {
    expect(V4_5_CHARACTERS).toEqual([robinSummeretto, aventurineWaveflair]);
    for (const k of V4_5_CHARACTERS) expect(CHARACTERS[k.id]).toBe(k);
    expect(Object.values(LIGHT_CONES).filter((l) => l.meta?.releasedIn === '4.5')).toHaveLength(4);
    expect(V4_5_CHARACTERS.map((k) => LIGHT_CONES[k.signatureLightCone!])).toEqual([riseAndSing, summerRidesTheSurf]);
  });
});

describe('engine additions', () => {
  it('NO_ALLY_ADVANCE_FLAG: no advance for others, still for oneself', () => {
    const { b, self, mate, foe } = setup([ally('a'), ally('b')]);
    const left = (u: UnitState) => (b as unknown as { timeline: { distanceOf(id: string): number } }).timeline.distanceOf(u.id);
    b.addBuff(self, { id: 'x', name: 'x', kind: 'buff', flags: [NO_ALLY_ADVANCE_FLAG] }, { source: mate });
    b.advanceAction(mate, 0.5, self);
    expect(left(mate)).toBe(10000);
    b.advanceAction(self, 0.5, self);
    expect(left(self)).toBe(5000);
    b.advanceAction(self, 0.1, mate);
    expect(left(self)).toBe(4000);
    b.delayAction(foe, 0.1, self);
    expect(left(foe)).toBe(11000);
    b.removeBuff(self, 'x');
    b.advanceAction(mate, 0.5, self);
    expect(left(mate)).toBe(5000);
  });

  it('addAhaSpd adds up and is gone after the next Aha Instant', () => {
    const { b, aha } = setup([member(yaoGuang)]);
    const speed = () => (b as unknown as { timeline: { get(id: string): { speed: number } } }).timeline.get(aha.id).speed;
    const before = speed();
    b.addAhaSpd(25);
    b.addAhaSpd(25);
    expect(speed()).toBeCloseTo(before + 50, 9);
    turn(b, aha);
    expect(speed()).toBeCloseTo(before, 9);
  });
});

describe('Robin • Summeretto', () => {
  const HP = robinSummeretto.baseStats.hp;
  /** Bessie on the field, without Fever. */
  const start = (team: TeamMemberInput[], enemies = 1) => {
    const s = setup(team, enemies);
    use(s.b, s.self, 'skill');
    return s;
  };
  /** In Fever with exactly `n` Vibes. */
  const fever = (team: TeamMemberInput[], n = 20, enemies = 1) => {
    const s = setup(team, enemies);
    s.self.resources[VIBES] = 12;
    use(s.b, s.self, 'skill');
    s.self.resources[VIBES] = n;
    return { ...s, birds: birdsOf(s.b, s.self) };
  };

  it('Skill: Bessie, no Vibes, 20 + 30 Energy; the Songbirds take no turns yet', () => {
    const { b, self, foe } = setup([member(robinSummeretto, { relicStats: { spdFlat: 10 } })]);
    const energy = self.energy;
    use(b, self, 'skill');
    expect([vibes(self), self.data[MEMBERS]]).toEqual([0, 1]);
    expect(stat(b, foe, 'vulnerability')).toBeCloseTo(0.08, 9);
    const birds = birdsOf(b, self);
    expect(birds.defId).toBe(SONGBIRDS);
    expect(self.energy - energy).toBeCloseTo(50, 9);
    expect(b.total(birds, 'spd')).toBeCloseTo(1.8 * 95 + 1.8 * (b.sheetTotal(self, 'spd') - 95), 6);
    expect(b.maxHp(birds)).toBeCloseTo(0.7 * b.sheetTotal(self, 'hp'), 6);
    expect(onOrder(b, birds)).toBe(false);
  });

  it('Technique 6 + first Skill: Bessie and Drummie, Fever only with 6 more Vibes from the team or a second Skill', () => {
    const { b, self, mate, foe } = setup([member(robinSummeretto, { technique: true }), ally('a')]);
    use(b, self, 'skill');
    expect([vibes(self), self.data[MEMBERS]]).toEqual([6, 2]);
    expect(stat(b, foe, 'vulnerability')).toBeCloseTo(0.12, 9);
    for (let i = 0; i < 5; i++) use(b, mate, 'basic', foe);
    expect(b.getBuff(self, FEVER)).toBeUndefined();
    use(b, mate, 'basic', foe);
    expect(b.getBuff(self, FEVER)).toBeTruthy();

    const again = setup([member(robinSummeretto, { technique: true })]);
    use(again.b, again.self, 'skill');
    use(again.b, again.self, 'skill');
    expect(again.b.getBuff(again.self, FEVER)).toBeTruthy();
  });

  it('Energy Regeneration Rate boosts the 20 Energy for the Songbirds', () => {
    const { b, self } = setup([member(robinSummeretto, { relicStats: { energyRegen: 0.2 } })]);
    const energy = self.energy;
    use(b, self, 'skill');
    expect(self.energy - energy).toBeCloseTo(50 * 1.2, 9);
  });

  it('SPD buffs on her do not reach the Songbirds, before or after the summon', () => {
    const spd = (before: boolean, after: boolean) => {
      const { b, self } = setup([member(robinSummeretto)]);
      const buff = () => b.addBuff(self, { id: 'x', name: 'x', kind: 'buff', modifiers: [{ stat: 'spdPct', value: 0.5 }] }, { source: self });
      if (before) buff();
      use(b, self, 'skill');
      if (after) buff();
      return b.total(birdsOf(b, self), 'spd');
    };
    expect(spd(true, false)).toBeCloseTo(1.8 * 109, 9);
    expect(spd(false, true)).toBeCloseTo(1.8 * 109, 9);
  });

  it("SPD% buffs count on the Songbirds' base SPD only", () => {
    const { b, self } = start([member(robinSummeretto, { relicStats: { spdFlat: 10 } })]);
    const birds = birdsOf(b, self);
    const before = b.total(birds, 'spd');
    b.addBuff(birds, { id: 'x', name: 'x', kind: 'buff', modifiers: [{ stat: 'spdPct', value: 0.1 }] }, { source: self });
    expect(b.total(birds, 'spd') - before).toBeCloseTo(17.1, 9);
  });

  it('a second Skill heals the Songbirds instead', () => {
    const { b, self } = start([member(robinSummeretto)]);
    const birds = birdsOf(b, self);
    self.resources[VIBES] = 0;
    birds.hp = 1;
    use(b, self, 'skill');
    expect(birds.hp).toBeCloseTo(b.maxHp(birds), 6);
    expect(vibes(self)).toBe(6); // healing before the first turn of the battle gives none
  });

  it('12 Vibes: Fever, she leaves the Action Order, the Songbirds and a countdown join it', () => {
    const { b, self, foe, birds } = fever([member(robinSummeretto), ally('a')], 20);
    expect(b.getBuff(self, FEVER)).toBeTruthy();
    expect(onOrder(b, self)).toBe(false);
    expect(onOrder(b, birds)).toBe(true);
    expect(b.total(countdown(b)!, 'spd')).toBe(140);
    expect(stat(b, foe, 'vulnerability')).toBeCloseTo(0.16, 9);
    for (const u of b.allies(self).filter((x) => x.kind !== 'summon')) expect(stat(b, u, 'defIgnore')).toBeCloseTo(0.15 + 0.005 * 20, 9);
    for (const u of [self, birds]) expect(stat(b, u, 'dmgBoost')).toBeCloseTo(0.6 + 0.02 * 20, 9);
  });

  it('the countdown takes half of the Vibes, rounded up and at least 12; at 0 Fever ends and she advances by 50%', () => {
    const { b, self, foe } = fever([member(robinSummeretto)], 45);
    const seen = [];
    for (let i = 0; i < 3; i++) {
      internals(b).takeTurn(countdown(b)!, false);
      seen.push(vibes(self));
    }
    expect(seen).toEqual([22, 10, 0]);
    expect(b.getBuff(self, FEVER)).toBeUndefined();
    expect(b.memospriteOf(self)).toBeUndefined();
    expect(countdown(b)).toBeUndefined();
    expect((b as unknown as { timeline: { distanceOf(id: string): number } }).timeline.distanceOf(self.id)).toBe(5000);
    expect(stat(b, foe, 'vulnerability')).toBe(0);
    use(b, self, 'skill');
    expect(b.memospriteOf(self)).toBeTruthy();
  });

  it("Memosprite Skill: 150% of the Songbirds' Max HP to all, 10 Toughness, 20 Energy, 1 Vibe", () => {
    const { b, self, birds, foes } = fever([member(robinSummeretto)], 20, 2);
    const n = b.log.length;
    const energy = self.energy;
    for (const f of foes) f.weaknesses = ['wind'];
    const toughness = foes.map((f) => f.toughness);
    turn(b, birds);
    const hits = hitsSince(b, n, 'Chirrup Quartet');
    expect(hits).toHaveLength(2);
    expect(hits[0]!.breakdown.base).toBeCloseTo(1.5 * b.maxHp(birds), 3);
    expect(self.energy - energy).toBeCloseTo(20, 9);
    expect(vibes(self)).toBe(21);
    expect(foes.map((f, i) => toughness[i]! - f.toughness)).toEqual([10, 10]);
  });

  it('Vibes: every attack, only the first heal or Shield of each ally per turn, at most 50', () => {
    const { b, self, mate, units, foe } = setup([member(robinSummeretto), ally('a'), ally('c')]);
    use(b, mate, 'basic', foe);
    use(b, mate, 'basic', foe);
    expect(vibes(self)).toBe(2);
    turn(b, foe);
    const at = vibes(self);
    b.heal(mate, units[2]!, 10, 'x');
    b.heal(mate, self, 10, 'x');
    b.addBuff(self, { id: 's', name: 's', kind: 'buff', flags: ['shield'] }, { source: mate, data: { shield: 10 } });
    expect(vibes(self)).toBe(at + 1);
    b.addBuff(self, { id: 's', name: 's', kind: 'buff', flags: ['shield'] }, { source: units[2]!, data: { shield: 10 } });
    expect(vibes(self)).toBe(at + 2);
    self.resources[VIBES] = 50;
    use(b, mate, 'basic', foe);
    expect(vibes(self)).toBe(50);
  });

  it('Ultimate: 100% advance, fixed 20% of Max Energy, Special Guest gives 3 Vibes per attack and cannot advance others', () => {
    const { b, self, mate, units, foe } = setup([member(robinSummeretto), ally('a'), ally('c')]);
    mate.energy = 0;
    use(b, self, 'ult', mate);
    expect(b.turnOrder()[0]).toBe(mate);
    expect(mate.energy).toBeCloseTo(0.2 * 200, 9);
    use(b, mate, 'basic', foe);
    expect(vibes(self)).toBe(3);
    const order = b.turnOrder().indexOf(units[2]!);
    b.advanceAction(units[2]!, 1, mate);
    expect(b.turnOrder().indexOf(units[2]!)).toBe(order);
    // 2 turns, counted at the start of the guest's turn: it is gone when the second one starts.
    turn(b, mate);
    expect(b.getBuff(mate, SPECIAL_GUEST)?.remaining).toBe(1);
    const before = vibes(self);
    turn(b, mate);
    expect(b.getBuff(mate, SPECIAL_GUEST)).toBeUndefined();
    expect(vibes(self)).toBe(before + 1);
  });

  it('A2: ATK for an ally with more ATK than her, CRIT DMG for the others and herself', () => {
    const { b, self, mate, units, foe } = setup([member(robinSummeretto, { traces: only('a2') }), ally('a', 3000), ally('c', 100)]);
    self.resources[VIBES] = 9;
    use(b, mate, 'basic', foe);
    expect(b.total(mate, 'atk')).toBeCloseTo(3000 + (0.16 + 0.004 * 10) * b.maxHp(self), 6);
    use(b, units[2]!, 'basic', foe);
    expect(b.getBuff(units[2]!, A2_ATK)).toBeUndefined();
    expect(stat(b, units[2]!, 'critDmg') - 0.5).toBeCloseTo(0.4 + 0.015 * 11, 9);
    use(b, self, 'basic', foe);
    expect(b.getBuff(self, A2_CRIT)?.remaining).toBe(2);
    // Fixed at the moment of the gain.
    self.resources[VIBES] = 50;
    expect(b.total(mate, 'atk')).toBeCloseTo(3000 + 0.2 * b.maxHp(self), 6);
  });

  it('A2: every new gain replaces the value with the one of that moment, higher or lower', () => {
    const { b, self, mate, units, foe } = setup([member(robinSummeretto, { traces: only('a2') }), ally('a', 3000), ally('c', 100)]);
    const atkAt = (n: number) => 3000 + (0.16 + 0.004 * n) * b.maxHp(self);
    const critAt = (n: number) => 0.4 + 0.015 * n;
    // Each attack gives 1 Vibe before the buff.
    for (const before of [7, 29, 12]) {
      self.resources[VIBES] = before;
      use(b, mate, 'basic', foe);
      expect(b.total(mate, 'atk')).toBeCloseTo(atkAt(before + 1), 6);
      self.resources[VIBES] = before;
      use(b, units[2]!, 'basic', foe);
      expect(stat(b, units[2]!, 'critDmg') - 0.5).toBeCloseTo(critAt(before + 1), 9);
    }
    expect(mate.buffs.filter((x) => x.def.id === A2_ATK)).toHaveLength(1);
  });

  it('A4: a heal from a teammate gives 12 Groove, the first Vibes in a turn turn 1 into a fixed 3 Energy', () => {
    const { b, self, mate, foe } = setup([member(robinSummeretto, { traces: only('a4'), relicStats: { energyRegen: 1 } }), ally('a')]);
    turn(b, foe);
    b.heal(self, self, 10, 'own');
    expect(self.resources[GROOVE]).toBe(0);
    turn(b, foe);
    const energy = self.energy;
    b.heal(mate, self, 10, 'x');
    expect(self.resources[GROOVE]).toBe(11);
    use(b, mate, 'basic', foe);
    expect(self.resources[GROOVE]).toBe(11);
    expect(self.energy - energy).toBeCloseTo(3, 9);
  });

  it('A6 and Technique', () => {
    const { b, self, mate } = setup([member(robinSummeretto, { traces: only('a6'), technique: true }), ally('a')]);
    expect(vibes(self)).toBe(6);
    expect(stat(b, mate, 'dmgBoost')).toBeCloseTo(0.3, 9);
    expect(b.getBuff(mate, TECHNIQUE_DMG)?.remaining).toBe(2);
    const cr = stat(b, self, 'critRate');
    // 100% - 20% of the way to her first turn.
    expect((b as unknown as { timeline: { distanceOf(id: string): number } }).timeline.distanceOf(self.id)).toBeCloseTo(8000, 6);
    use(b, self, 'skill');
    expect(stat(b, birdsOf(b, self), 'critRate')).toBeCloseTo(cr, 9);
    expect(cr).toBeCloseTo(0.05 + 0.067 + 0.5, 9);
  });

  it('E1: True DMG from the tally to the enemy with the highest HP, then half of the tally is gone', () => {
    const { b, self, mate, foes, birds } = fever([member(robinSummeretto, { eidolon: 1 }), ally('a')], 20, 2);
    use(b, mate, 'basic', foes[0]);
    const tally = Number(self.data[TALLY]);
    expect(tally).toBeGreaterThan(0);
    const v = vibes(self);
    const n = b.log.length;
    turn(b, birds);
    const own = sum(hitsSince(b, n, 'Chirrup Quartet').filter((h) => !h.tags.includes('trueDmg')).map((h) => h.damage));
    const [trueHit] = entriesSince(b, n, '(True DMG)');
    expect(trueHit!.damage).toBeCloseTo((0.11 + 0.001 * v) * (tally + own), 3);
    expect(trueHit!.targetId).toBe(foes[1]!.id);
    expect(Number(self.data[TALLY])).toBeCloseTo((tally + own) / 2, 3);
  });

  it('E2: RES PEN, 70 Vibes, 2 more once per turn', () => {
    const { b, self, mate, foe } = setup([member(robinSummeretto, { eidolon: 2 }), ally('a')]);
    turn(b, foe);
    use(b, mate, 'basic', foe);
    use(b, mate, 'basic', foe);
    expect(vibes(self)).toBe(4);
    expect(stat(b, mate, 'resPen')).toBeCloseTo(0.18, 9);
    self.resources[VIBES] = 69;
    use(b, mate, 'basic', foe);
    use(b, mate, 'basic', foe);
    expect(vibes(self)).toBe(70);
  });

  it('E4: 12 Vibes and SPD for the Songbirds when Fever starts', () => {
    const { b, self } = setup([member(robinSummeretto, { eidolon: 4 })]);
    self.resources[VIBES] = 12;
    use(b, self, 'skill');
    expect(vibes(self)).toBe(24);
    const birds = birdsOf(b, self);
    expect(stat(b, birds, 'spdPct')).toBeCloseTo(0.2 + 0.005 * 24, 9);
    self.resources[VIBES] = 50;
    expect(b.getBuff(birds, E4_SPD)).toBeTruthy();
    expect(stat(b, birds, 'spdPct')).toBeCloseTo(0.32, 9);
  });

  it('E6: twice the multiplier, 280 Energy in Fever, 140 on the first Fever and every countdown turn', () => {
    const { b, self, birds } = fever([member(robinSummeretto, { eidolon: 6 })], 45);
    expect(b.maxEnergy(self)).toBe(280);
    // 70 + 30 (Skill) + 20 (Songbirds) + 140
    expect(self.energy).toBeCloseTo(260, 9);
    const n = b.log.length;
    turn(b, birds);
    expect(hitsSince(b, n, 'Chirrup Quartet')[0]!.breakdown.base).toBeCloseTo(3.3 * b.maxHp(birds), 3); // Lv7: 165% x 2
    expect(self.energy).toBe(280);
    self.resources[VIBES] = 5;
    internals(b).takeTurn(countdown(b)!, false);
    expect(b.maxEnergy(self)).toBe(140);
    b.gainEnergy(self, 50);
    expect(self.energy).toBe(280); // kept, but it does not grow
  });

  it('auto-play: the Ultimate waits while its target acts next, and supports are the last choice', () => {
    const kit = robinSummeretto;
    const { b, self, mate, units } = setup([{ kit, build: build(kit.id) }, ally('a', 5000), ally('c', 100)]);
    const ctx = { api: b, self } as never;
    expect(guestFor(ctx)).toBe(mate);
    Object.assign(mate, { path: 'harmony' }); // read-only in TypeScript
    expect(guestFor(ctx)).toBe(units[2]);
    b.advanceAction(units[2]!, 1);
    expect(kit.policy!.wantsUlt!(ctx)).toBe(false);
    b.delayAction(units[2]!, 1);
    expect(kit.policy!.wantsUlt!(ctx)).toBe(units[2]);
  });

  it('auto-play: next to Himeko • Nova without Companions she uses her own Skill first, unless she is the pick in the team planner', () => {
    const first = (buffTarget?: number) => {
      const { b, self, actions } = setup([member(robinSummeretto), { ...member(CHARACTERS['himekonova']!), buffTarget }]);
      actions.length = 0;
      turn(b, self);
      return actions[0]!.label;
    };
    expect(first()).toContain('Summer Strums the Soul');
    expect(first(0)).toContain('Himeko');
  });

  it('base stats', () => {
    const { b, self } = setup([member(robinSummeretto)]);
    expect(b.maxHp(self)).toBeCloseTo(HP * 1.18, 6);
    expect(b.total(self, 'spd')).toBe(109);
  });
});

describe('Aventurine • Waveflair', () => {
  const CHEERS = 'Cheers!';
  const ALL_IN = 'All In!';
  const aw = (extra: Partial<CharacterBuild> = {}) => member(aventurineWaveflair, extra);
  const loseBanger = (b: Battle, u: UnitState) => {
    for (const x of u.buffs.filter(isCertifiedBanger)) b.removeBuff(u, x.def.id);
  };

  it('Skill: 240% to all, 4 Punchline, 4 Fervor, and 40% Elation DMG only with Certified Banger', () => {
    const { b, self } = setup([aw()], 2);
    expect(self.buffs.find(isCertifiedBanger)!.remaining).toBe(3); // 1 turn longer
    let n = b.log.length;
    const p = b.punchline;
    use(b, self, 'skill');
    const elation = hitsSince(b, n, '(Elation)');
    expect(elationMult(elation)).toBeCloseTo(2 * 0.4, 6);
    expect(elation[0]!.breakdown.punchlineMult).toBeCloseTo(1 + (5 * 20) / 260, 9);
    expect(hitsSince(b, n, 'Kill Shot').filter((h) => h.tags.includes('skill'))[0]!.breakdown.base).toBeCloseTo(2.4 * b.total(self, 'atk'), 3);
    expect(b.punchline - p).toBe(4);
    expect(fervor(self)).toBe(4);
    loseBanger(b, self);
    n = b.log.length;
    use(b, self, 'skill');
    expect(hitsSince(b, n, '(Elation)')).toHaveLength(0);
  });

  it('Ultimate: 400%, 72% Elation DMG, 6 Punchline, 8 Fervor, SPD +30% for 4 turns', () => {
    const { b, self } = setup([aw()]);
    const n = b.log.length;
    const p = b.punchline;
    use(b, self, 'ult');
    expect(elationMult(hitsSince(b, n, '(Elation)'))).toBeCloseTo(0.72, 6);
    expect(hitsSince(b, n, 'Grand Slam').find((h) => h.tags.includes('ult'))!.breakdown.base).toBeCloseTo(4 * b.total(self, 'atk'), 3);
    expect([b.punchline - p, fervor(self)]).toEqual([6, 8]);
    expect(b.getBuff(self, ULT_SPD)?.remaining).toBe(4);
    expect(stat(b, self, 'spdPct')).toBeCloseTo(0.3, 9);
  });

  it('10 Fervor: one "Cheers!" with 20 Punchline, then "All In!" in the next Aha Instant eats all Fervor', () => {
    const { b, self, mate, foe, aha, actions } = setup([aw(), ally('a')]);
    self.resources[FERVOR] = 9;
    let n = b.log.length;
    use(b, mate, 'basic', foe);
    let hits = hitsSince(b, n, CHEERS);
    expect(hits).toHaveLength(11);
    expect(elationMult(hits)).toBeCloseTo(0.6 + 10 * 0.18, 6);
    expect(hits[0]!.breakdown.punchlineMult).toBeCloseTo(1 + 100 / 260, 9);
    expect(self.data[NEXT_ALL_IN]).toBe(true);
    // Above 10 nothing more happens at E0.
    actions.length = 0;
    for (let i = 0; i < 25; i++) use(b, mate, 'basic', foe);
    expect(actions.filter((a) => a.slot === 'elationSkill')).toHaveLength(0);
    expect(fervor(self)).toBe(30);
    n = b.log.length;
    turn(b, aha);
    hits = hitsSince(b, n, ALL_IN);
    expect(hits).toHaveLength(11 + 30);
    expect(elationMult(hits)).toBeCloseTo(2.4 + 30 * 0.21, 6);
    expect(fervor(self)).toBe(0);
    n = b.log.length;
    turn(b, aha);
    expect(hitsSince(b, n, CHEERS)).toHaveLength(11);
    expect(hitsSince(b, n, ALL_IN)).toHaveLength(0);
  });

  it('an Elation Skill from Trailblazer (Elation) does not prepare "All In!"', () => {
    const { b, self, mate, actions } = setup([aw(), member(trailblazerElation)]);
    use(b, mate, 'ult', self);
    expect(actions.some((a) => a.unit === self && a.slot === 'elationSkill')).toBe(true);
    expect(self.data[NEXT_ALL_IN]).toBeFalsy();
  });

  it('A2: 30% Elation at 140 SPD, 1% per whole point above, at most 200', () => {
    const at = (spdFlat: number) => {
      const { b, self } = setup([aw({ traces: only('a2'), relicStats: { spdFlat } })]);
      return stat(b, self, 'elation') - 0.1;
    };
    // 107 + 9 = 116
    expect(at(23.9)).toBeCloseTo(0, 9);
    expect(at(24)).toBeCloseTo(0.3, 9);
    expect(at(30.5)).toBeCloseTo(0.36, 9);
    expect(at(500)).toBeCloseTo(2.3, 9);
  });

  it('A4 with another Elation character: 20% for all, 80% more for him, no Follow-Up ATK', () => {
    const { b, self, mate, units, attacks } = setup([aw({ traces: only('a4') }), ally('a'), member(yaoGuang)]);
    expect(self.data[ALONE]).toBe(false);
    expect(stat(b, self, 'elation')).toBeCloseTo(1.1, 9);
    expect(stat(b, mate, 'elation')).toBeCloseTo(0.2, 9);
    expect(stat(b, units[2]!, 'elation')).toBeGreaterThanOrEqual(0.2);
    attacks.length = 0;
    use(b, self, 'elationSkill', undefined, 'ahaInstant');
    expect(attacks[0]!.tags).not.toContain('followUp');
  });

  it('A4 alone: Follow-Up ATK, 2 Certified Banger, 2 Punchline and 25 SPD for Aha per teammate attack', () => {
    const { b, self, mate, foe, aha, attacks } = setup([aw({ traces: only('a4') }), ally('a')]);
    const speed = () => (b as unknown as { timeline: { get(id: string): { speed: number } } }).timeline.get(aha.id).speed;
    const [spd, p, banger] = [speed(), b.punchline, certifiedBanger(self)];
    use(b, mate, 'basic', foe);
    use(b, mate, 'basic', foe);
    expect(speed() - spd).toBeCloseTo(50, 9);
    expect(b.punchline - p).toBe(4);
    expect(certifiedBanger(self) - banger).toBe(4);
    expect(stat(b, self, 'elation')).toBeCloseTo(0.1, 9);
    attacks.length = 0;
    turn(b, aha);
    expect(attacks.find((a) => a.unit === self)!.tags).toEqual(expect.arrayContaining(['elation', 'followUp']));
    expect(speed()).toBeCloseTo(spd, 9);
  });

  it('A6: 48% CRIT DMG for all and 2 Fervor, 6 times until his next Skill', () => {
    const { b, self, mate, foe } = setup([aw({ traces: only('a6') }), ally('a')]);
    for (let i = 0; i < 8; i++) use(b, mate, 'basic', foe);
    expect(fervor(self)).toBe(8 + 12);
    expect(stat(b, self, 'critDmg') - 0.5).toBeCloseTo(0.96, 9);
    expect(stat(b, mate, 'critDmg') - 0.5).toBeCloseTo(0.48, 9);
    expect(b.getBuff(mate, A6_CRIT)?.remaining).toBe(3);
    use(b, self, 'skill');
    const f = fervor(self);
    use(b, mate, 'skill', foe);
    expect(fervor(self) - f).toBe(3);
  });

  it('A6: a Follow-Up ATK of a teammate counts once', () => {
    const { b, self, mate, foe } = setup([aw({ traces: only('a6') }), ally('a')]);
    b.queueFollowUp(mate, { label: 'fua', tags: ['followUp'], run: () => void b.dealDamage({ source: mate, target: foe, label: 'fua', tags: ['followUp'], element: 'fire', scaling: 'atk', multiplier: 1 }) });
    internals(b).resolveQueue();
    expect(fervor(self)).toBe(3);
  });

  it('Technique: 100% ATK to all, 2 Fervor, 20 Certified Banger', () => {
    const { b, self } = setup([aw({ technique: true })], 2);
    expect(hitsSince(b, 0, 'Make Waves')).toHaveLength(2);
    expect(fervor(self)).toBe(2);
    expect(certifiedBanger(self)).toBe(40);
  });

  it('E1 and E2: more thresholds, 50 Fervor, 4 back after every Elation Skill', () => {
    const uses = (eidolon: 1 | 2) => {
      const { b, self, mate, foe, actions } = setup([aw({ eidolon }), ally('a')]);
      for (let i = 0; i < 60; i++) use(b, mate, 'basic', foe);
      return [actions.filter((a) => a.unit === self && a.slot === 'elationSkill').length, fervor(self)];
    };
    expect(uses(1)).toEqual([3, 30]);
    expect(uses(2)).toEqual([5, 50]);
  });

  it('E2: the 4 Fervor after an Elation Skill can cross the next number, and that "Cheers!" comes after the current one', () => {
    const { b, self, mate, foe, actions } = setup([aw({ eidolon: 2 }), ally('a')]);
    actions.length = 0;
    self.resources[FERVOR] = 9;
    use(b, mate, 'basic', foe); // 10: Cheers!, then 14
    self.resources[FERVOR] = 17;
    b.queueElationSkill(self, { fixedPunchline: 20 }); // 21: one more, then 25
    internals(b).resolveQueue();
    expect(actions.filter((a) => a.unit === self).map((a) => a.slot)).toEqual(['elationSkill', 'elationSkill', 'elationSkill']);
    expect(fervor(self)).toBe(25);
  });

  it('E4: all allies ignore 18% DEF after his Skill, his own hits included', () => {
    const { b, self, mate } = setup([aw({ eidolon: 4 }), ally('a')]);
    const n = b.log.length;
    use(b, self, 'skill');
    expect(stat(b, mate, 'defIgnore')).toBeCloseTo(0.18, 9);
    expect(b.getBuff(mate, E4_DEF)?.remaining).toBe(3);
    const def = 1150 * (1 - 0.18);
    expect(hitsSince(b, n, 'Kill Shot')[0]!.breakdown.defMult).toBeGreaterThan(1000 / (1000 + def + 200));
  });

  it('E5: the Ultimate gives 33.6% SPD instead of 30% (Lv12, nanoka)', () => {
    for (const [eidolon, spd] of [[4, 0.3], [5, 0.336]] as const) {
      const { b, self } = setup([aw({ eidolon })]);
      const before = stat(b, self, 'spdPct');
      use(b, self, 'ult');
      expect(stat(b, self, 'spdPct') - before).toBeCloseTo(spd, 9);
    }
  });

  it('E6: after 2 Elation Skills only "All In!", which keeps the Fervor outside an Aha Instant', () => {
    const { b, self, mate, foe, aha } = setup([aw({ eidolon: 6 }), ally('a')]);
    expect(stat(b, self, 'merrymake')).toBeCloseTo(0.25, 9);
    self.resources[FERVOR] = 9;
    use(b, mate, 'basic', foe); // Cheers!, 10 + 4
    self.resources[FERVOR] = 19;
    use(b, mate, 'basic', foe); // Cheers!, 20 + 4
    self.resources[FERVOR] = 29;
    const n = b.log.length;
    use(b, mate, 'basic', foe);
    expect(hitsSince(b, n, ALL_IN)).toHaveLength(11 + 30);
    expect(fervor(self)).toBe(34);
    turn(b, aha);
    expect(fervor(self)).toBe(4);
  });
});

describe('light cones', () => {
  it('Rise and Sing: advance, team SPD for 2 turns, 1 Skill Point after the Ultimate', () => {
    const { b, self, mate } = setup([withLc(member(robinSummeretto), riseAndSing), ally('a')]);
    expect(b.maxHp(self)).toBeCloseTo((robinSummeretto.baseStats.hp + riseAndSing.baseStats.hp) * (1 + 0.18 + 0.3), 6);
    expect(stat(b, mate, 'spdPct')).toBeCloseTo(0.2, 9);
    expect((b as unknown as { timeline: { distanceOf(id: string): number } }).timeline.distanceOf(self.id)).toBeCloseTo(7000, 6);
    const sp = b.sp;
    use(b, self, 'ult', mate);
    expect(b.sp).toBe(sp + 1);
    b.removeBuff(self, NEW_MELODY);
    expect(stat(b, mate, 'spdPct')).toBe(0);
  });

  it('Summer Rides the Surf: Updraft with the first Elation Skill, Uptrend with a different one, Skill Points', () => {
    const { b, self, aha } = setup([withLc(member(aventurineWaveflair), summerRidesTheSurf)]);
    expect(b.sp).toBe(4); // 3 + 1 at the start of the wave
    turn(b, aha);
    expect(b.getBuff(self, UPDRAFT)).toBeTruthy();
    expect(b.getBuff(self, UPTREND)).toBeUndefined();
    turn(b, aha);
    expect(b.getBuff(self, UPTREND)).toBeUndefined();
    self.data[NEXT_ALL_IN] = true;
    const n = b.log.length;
    turn(b, aha);
    expect(hitsSince(b, n, 'All In!')[0]!.breakdown.elationMult).toBeCloseTo(1 + 0.1 + 0.4, 9);
    expect(b.sp).toBe(5);
  });

  it('Summer Rides the Surf: the two Elation Skills of Silver Wolf LV.999 count as different', () => {
    const { b, self, aha } = setup([withLc(member(silverWolfLv999), summerRidesTheSurf)]);
    turn(b, aha);
    expect(b.getBuff(self, UPTREND)).toBeUndefined();
    b.addBuff(self, { id: GODMODE, name: 'Godmode Player', kind: 'buff' }, { source: self });
    turn(b, aha);
    expect(b.getBuff(self, UPTREND)).toBeTruthy();
  });

  it('A Little Getaway: DEF ignore only for the Elation Skill', () => {
    const { b, self, aha } = setup([withLc(member(aventurineWaveflair), aLittleGetaway, 5)]);
    let n = b.log.length;
    use(b, self, 'skill');
    const normal = hitsSince(b, n, '(Elation)')[0]!;
    expect(normal.breakdown.elationMult).toBeCloseTo(1 + 0.1 + 0.4, 9);
    n = b.log.length;
    turn(b, aha);
    expect(hitsSince(b, n, 'Cheers!')[0]!.breakdown.defMult).toBeGreaterThan(normal.breakdown.defMult);
  });

  it('Race to the Horizon: CRIT DMG per Follow-Up ATK, up to 10', () => {
    const { b, self, foe } = setup([withLc(ally('a'), raceToTheHorizon)]);
    for (let i = 0; i < 12; i++) {
      b.queueFollowUp(self, { label: 'fua', tags: ['followUp'], run: () => void b.dealDamage({ source: self, target: foe, label: 'fua', tags: ['followUp'], element: 'fire', scaling: 'atk', multiplier: 1 }) });
      internals(b).resolveQueue();
    }
    use(b, self, 'basic', foe);
    expect(b.getBuff(self, OVERTAKE)?.stacks).toBe(10);
    expect(stat(b, self, 'critDmg') - 0.5).toBeCloseTo(0.3, 9);
  });
});

describe('whole fights', () => {
  it('a team with both keeps Fever up and ends', () => {
    const b = new Battle({ maxAv: 600 });
    const team = [
      { kit: robinSummeretto, build: simpleBuild('robinsummeretto') },
      { kit: aventurineWaveflair, build: simpleBuild('aventurinewaveflair') },
      { kit: CHARACTERS['hyacine']!, build: simpleBuild('hyacine') },
      { kit: CHARACTERS['mortenaxblade']!, build: simpleBuild('mortenaxblade') },
    ];
    for (const m of team) b.addCharacter(m);
    for (const e of line(3)) b.addEnemy(e);
    b.run();
    const uses = (text: string) => b.log.filter((l) => l.type === 'action' && l.label.includes(text)).length;
    expect(uses('Summer Strums the Soul')).toBeLessThan(4);
    expect(uses('Chirrup Quartet')).toBeGreaterThan(5);
    expect(uses('All In!')).toBeGreaterThan(5);
  });
});
