/**
 * HSR 4.3 content: Mortenax Blade, Reforged in Hellfire, As Navigator Isee Sees It and Divine-Querying Master Smith.
 */
import { describe, expect, it } from 'vitest';
import type { CharacterBuild, CharacterKit, DamageBreakdown, DamageLogEntry, DamageTag, EnemyDef, LightConeDef, RelicSetDef, StatKey, UnitState } from '../../core/types';
import { COUP_DE_MAIN_FLAG } from '../../core/types';
import { Battle, type EnemyInput, type TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { aglaea } from '../characters/aglaea';
import { ashveil } from '../characters/ashveil';
import { jade } from '../characters/jade';
import { pela } from '../characters/pela';
import { BALEFIRE, E1_RES, EXTRA_SKILL, FURY, furyCharge, inFury, mortenaxBlade, OVERFLOW } from '../characters/mortenaxblade';
import { V4_3_CHARACTERS } from '../characters/v4-3';
import { CHARACTERS, RELIC_SETS } from '../index';
import { LIGHT_CONES } from '../lightcones';
import { PURGATORY, reforgedInHellfire } from '../lightcones/nihility';
import { asNavigatorIseeSeesIt, COMBURENT, divineQueryingMasterSmith, NAVIGATOR } from '../relics/cavern';
import { defaultPolicy } from '../runtime';

const NO_TRACES = { a2: false, a4: false, a6: false };
const only = (t: 'a2' | 'a4' | 'a6') => ({ ...NO_TRACES, [t]: true });
const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), technique: false, traces: NO_TRACES, ...extra });
const sleepy = (o: Partial<EnemyDef> = {}) => dummyEnemy({ id: 'dummy', rank: 'elite', baseStats: { hp: 1e9, atk: 500, spd: 1 }, ...o });
const withHp = (id: string, hp: number, respawn = false): EnemyInput => ({ id, respawn, def: sleepy({ baseStats: { hp, atk: 500, spd: 1 } }) });
type Internals = {
  resolveQueue(): void;
  takeTurn(u: UnitState, extra: boolean): void;
  performAbility(u: UnitState, slot: string, t: UnitState | undefined, kind: string): void;
  emit(event: string, payload: unknown): void;
};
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
const withSet = (m: TeamMemberInput, set: RelicSetDef): TeamMemberInput => ({ ...m, build: { ...m.build, relicSets: [{ id: set.id, pieces: 4 }] }, relicSets: [set] });
const ally = (id: string, path: CharacterKit['path'] = 'hunt'): TeamMemberInput => {
  const k = simpleKit({ id, spd: 1, atk: 1000, hp: 5000, maxEnergy: 1e6, basic: { dmg: 1, toughness: 0 } });
  return { kit: { ...k, path, policy: { chooseAction: () => ({ slot: 'basic' }), wantsUlt: () => false } }, build: build(id) };
};
const line = (n: number): EnemyInput[] => Array.from({ length: n }, (_, i) => withHp(`e${i}`, 1e9));
function setup(team: TeamMemberInput[], foes: EnemyInput[] = line(1)) {
  const b = new Battle({ maxAv: 1000 });
  const units = team.map((m) => b.addCharacter(m));
  const enemies = foes.map((e) => b.addEnemy(e));
  const actions: string[] = [];
  b.on('afterAction', (e) => actions.push(e.label));
  b.start(team);
  return { b, units, self: units[0]!, mate: units[1]!, foes: enemies, foe: enemies[0]!, actions };
}
type Hit = DamageLogEntry & { breakdown: DamageBreakdown };
const hitsSince = (b: Battle, n: number) => b.log.slice(n).filter((e): e is Hit => e.type === 'damage' && !!e.breakdown);
const sum = (n: number[]) => n.reduce((a, x) => a + x, 0);
const mults = (b: Battle, hits: Hit[], u: UnitState) => hits.map((h) => Math.round((h.breakdown.base / b.maxHp(u)) * 1000) / 1000);
const stat = (b: Battle, u: UnitState, s: StatKey, ...tags: DamageTag[]) => b.getStat(u, s, tags.length ? { attacker: u, target: u, element: 'fire', tags } : undefined);
const countdown = (b: Battle) => b.units.find((u) => u.name === 'Infinite Fury' && u.alive);
const extras = (actions: string[]) => actions.filter((l) => l.startsWith(EXTRA_SKILL)).length;
/** An enemy attack as the engine reports it. */
const hitBy = (b: Battle, attacker: UnitState, target: UnitState, wouldKill = false) => {
  internals(b).emit('attacked', { attacker, target, damage: 10, hpLost: 10, wouldKill });
  internals(b).resolveQueue();
};

describe('registry', () => {
  it('has the character, the light cone and the 2 cavern sets of 4.3', () => {
    expect(V4_3_CHARACTERS).toEqual([mortenaxBlade]);
    expect(CHARACTERS['mortenaxblade']).toBe(mortenaxBlade);
    expect(LIGHT_CONES[mortenaxBlade.signatureLightCone!]).toBe(reforgedInHellfire);
    expect(Object.values(LIGHT_CONES).filter((l) => l.meta?.releasedIn === '4.3')).toEqual([reforgedInHellfire]);
    expect(Object.values(RELIC_SETS).filter((s) => s.meta?.releasedIn === '4.3')).toEqual([asNavigatorIseeSeesIt, divineQueryingMasterSmith]);
  });
});

describe('Mortenax Blade: the Zone', () => {
  it('Fornax Ex Corpore: no damage, Balefire Bind on everyone, 20% HP, Infinite Fury and a countdown of 70 SPD', () => {
    const { b, self, foes } = setup([member(mortenaxBlade)], line(3));
    const n = b.log.length;
    use(b, self, 'ult');
    expect(hitsSince(b, n)).toHaveLength(0);
    expect(self.hp).toBeCloseTo(0.8 * b.maxHp(self));
    for (const e of foes) {
      expect(stat(b, e, 'defReduction')).toBeCloseTo(0.3);
      expect(stat(b, e, 'vulnerability')).toBeCloseTo(0.5);
      expect(b.getBuff(e, BALEFIRE)?.remaining).toBe(2);
    }
    expect(inFury(self)).toBe(true);
    expect(stat(b, self, 'critRate')).toBeCloseTo(0.05 + 0.12 + 0.2);
    expect(stat(b, self, 'critDmg')).toBeCloseTo(0.5 + 0.6);
    expect(b.total(countdown(b)!, 'spd')).toBe(70);
    expect(furyCharge(self)).toBe(0);
  });

  it('the countdown ends it: buffs gone, Energy back to 75% with A2, Skill locked again', () => {
    const { b, self } = setup([member(mortenaxBlade, { traces: only('a2') })]);
    expect(self.energy).toBe(120);
    self.energy = 0;
    use(b, self, 'ult');
    expect(self.energy).toBe(5);
    turn(b, countdown(b)!);
    expect(inFury(self)).toBe(false);
    expect(countdown(b)).toBeUndefined();
    expect(self.energy).toBe(120);
    turn(b, self);
    expect(b.log.filter((l) => l.type === 'action').at(-1)).toMatchObject({ slot: 'basic' });
  });

  it('a second Ultimate in the Zone is Tenax Per Ignem: 350%, 20 Toughness, 150% of it at E6; it does not open a new Zone', () => {
    for (const [eidolon, want] of [[0, 3.5], [6, 3.78 * 1.5]] as const) {
      const { b, self } = setup([member(mortenaxBlade, { eidolon })], line(2));
      use(b, self, 'ult');
      const first = countdown(b);
      const n = b.log.length;
      use(b, self, 'ult');
      const hits = hitsSince(b, n).filter((h) => h.label.includes('Tenax'));
      expect(mults(b, hits, self)).toEqual([Math.round(want * 1000) / 1000, Math.round(want * 1000) / 1000]);
      expect(countdown(b)).toBe(first);
    }
  });

  it('Skill: 10% HP, 72% to all, 4 x 24% at random, no Skill Point; Enhanced Basic ATK 5 x 20% gives 1', () => {
    const { b, self, foe } = setup([member(mortenaxBlade)], line(3));
    use(b, self, 'ult');
    const [hp, sp] = [self.hp, b.sp];
    let n = b.log.length;
    use(b, self, 'skill');
    expect(mults(b, hitsSince(b, n), self)).toEqual([0.72, 0.72, 0.72, 0.24, 0.24, 0.24, 0.24]);
    expect(hp - self.hp).toBeCloseTo(0.1 * b.maxHp(self));
    expect(b.sp).toBe(sp);
    n = b.log.length;
    use(b, self, 'enhancedBasic', foe);
    expect(mults(b, hitsSince(b, n), self)).toEqual([0.2, 0.2, 0.2, 0.2, 0.2]);
    expect(b.sp).toBe(sp + 1);
    expect(foe.buffs.some((x) => x.def.flags?.includes('taunt'))).toBe(true);
  });

  it('Toughness: Skill 10 + 5 per random hit, Tenax 20', () => {
    const { b, self, foe } = setup([member(mortenaxBlade)], [{ id: 'e', def: sleepy({ weaknesses: ['fire'], toughness: 500 }) }]);
    use(b, self, 'ult');
    use(b, self, 'skill');
    expect(foe.toughness).toBe(500 - 30);
    use(b, self, 'ult');
    expect(foe.toughness).toBe(500 - 50);
  });

  it('auto-play: Basic ATK outside, Skill in the Zone, Enhanced Basic ATK at 1 HP', () => {
    const { b, self } = setup([member(mortenaxBlade)]);
    const last = () => (b.log.filter((l) => l.type === 'action').at(-1) as { slot?: string }).slot;
    turn(b, self);
    expect(last()).toBe('basic');
    use(b, self, 'ult');
    turn(b, self);
    expect(last()).toBe('skill');
    self.hp = 1;
    turn(b, self);
    expect(last()).toBe('enhancedBasic');
  });
});

describe('Mortenax Blade: Charge', () => {
  it('1 per attack of any ally, his own included, however many enemies it hits; none outside the Zone', () => {
    const { b, self, mate, foe } = setup([member(mortenaxBlade), ally('a')], line(3));
    use(b, mate, 'basic', foe);
    expect(furyCharge(self)).toBe(0);
    use(b, self, 'ult');
    b.removeBuff(foe, BALEFIRE);
    use(b, mate, 'basic', foe);
    expect(furyCharge(self)).toBe(1);
    expect(b.getBuff(foe, BALEFIRE)).toBeDefined();
    use(b, self, 'skill');
    expect(furyCharge(self)).toBe(2);
    use(b, self, 'ult');
    expect(furyCharge(self)).toBe(3);
  });

  it('a joint attack is two attacks: 2 Charge', () => {
    const { b, self, mate, foe } = setup([member(mortenaxBlade), member(aglaea)]);
    use(b, self, 'ult');
    use(b, mate, 'skill', mate);
    use(b, mate, 'ult');
    const before = furyCharge(self);
    use(b, mate, 'enhancedBasic', foe);
    expect(furyCharge(self) - before).toBe(2);
  });

  it('at 9: consumes 9, 25 + 30 Energy, the Skill as a Follow-Up ATK, which gives 1 back', () => {
    const { b, self, mate, foe, actions } = setup([member(mortenaxBlade), ally('a')], line(2));
    use(b, self, 'ult');
    self.energy = 0;
    const attacks: { slot?: string; tags: DamageTag[] }[] = [];
    b.on('afterAttack', (e) => { if (e.unit === self) attacks.push(e); });
    for (let i = 0; i < 8; i++) use(b, mate, 'basic', foe);
    expect(extras(actions)).toBe(0);
    use(b, mate, 'basic', foe);
    expect(extras(actions)).toBe(1);
    expect(furyCharge(self)).toBe(1);
    expect(self.energy).toBeCloseTo(55);
    expect(attacks[0]).toMatchObject({ slot: 'skill' });
    expect([...attacks[0]!.tags].sort()).toEqual(['followUp', 'skill']);
  });

  it('Charge gained while the extra Skill waits is kept', () => {
    const { b, self, foe, actions } = setup([member(mortenaxBlade, { traces: only('a4') })]);
    use(b, self, 'ult');
    for (let i = 0; i < 12; i++) internals(b).emit('attacked', { attacker: foe, target: self, damage: 1, hpLost: 1 });
    internals(b).resolveQueue();
    expect(extras(actions)).toBe(1);
    expect(furyCharge(self)).toBe(12 - 9 + 1);
  });

  it('at 1 HP it waits for a heal', () => {
    const { b, self, mate, foe, actions } = setup([member(mortenaxBlade), ally('a')]);
    use(b, self, 'ult');
    self.hp = 1;
    for (let i = 0; i < 10; i++) use(b, mate, 'basic', foe);
    expect(extras(actions)).toBe(0);
    b.heal(mate, self, 500, 'test');
    internals(b).resolveQueue();
    expect(extras(actions)).toBe(1);
    // The 10th attack was past the limit of 9: only the extra Skill's own Charge is left.
    expect(furyCharge(self)).toBe(1);
  });

  it('9 is a hard limit, 7 at E2', () => {
    for (const [eidolon, max] of [[0, 9], [2, 7]] as const) {
      const { b, self, mate, foe } = setup([member(mortenaxBlade, { eidolon }), ally('a')]);
      use(b, self, 'ult');
      self.hp = 1;
      for (let i = 0; i < 12; i++) use(b, mate, 'basic', foe);
      expect(furyCharge(self)).toBe(max);
    }
  });

  it('at 1 HP nothing is queued and nothing consumed: the bar stays full until a heal', () => {
    const { b, self, mate, foe, actions } = setup([member(mortenaxBlade), ally('a')]);
    use(b, self, 'ult');
    self.hp = 1;
    for (let i = 0; i < 9; i++) use(b, mate, 'basic', foe);
    expect([extras(actions), furyCharge(self)]).toEqual([0, 9]);
    b.heal(mate, self, 500, 'test');
    expect(furyCharge(self)).toBe(0); // queued and paid at once
    internals(b).resolveQueue();
    expect(extras(actions)).toBe(1);
  });

  it('killing blow with an extra Skill waiting: Zone over, Charge back, then the heal, and the next Zone needs no new Charge', () => {
    const { b, self, foe, actions } = setup([member(mortenaxBlade, { traces: only('a4') })]);
    use(b, self, 'ult');
    for (let i = 0; i < 11; i++) internals(b).emit('attacked', { attacker: foe, target: self, damage: 1, hpLost: 1 });
    expect(furyCharge(self)).toBe(2);
    const seen: [boolean, number][] = [];
    b.on('healed', ({ target }) => { if (target === self) seen.push([inFury(self), furyCharge(self)]); });
    self.hp = 1;
    // No resolveQueue yet: the refund does not wait for the queue.
    internals(b).emit('attacked', { attacker: foe, target: self, damage: 1, hpLost: 0, wouldKill: true });
    expect(seen).toEqual([[false, 9]]);
    // The next Zone opens while the old entry is still in line: it must not play for free.
    use(b, self, 'ult');
    expect(extras(actions)).toBe(1);
    expect(furyCharge(self)).toBe(1);
  });

  it('while the extra Skill waits: its 9 are gone already, up to 9 new ones build up, and those start the next one after it', () => {
    const { b, self, foe, actions } = setup([member(mortenaxBlade, { traces: only('a4') })]);
    use(b, self, 'ult');
    self.energy = 0;
    const hits = (n: number) => { for (let i = 0; i < n; i++) internals(b).emit('attacked', { attacker: foe, target: self, damage: 1, hpLost: 1 }); };
    hits(9);
    expect([furyCharge(self), self.energy]).toEqual([0, 0]);
    hits(12);
    expect(furyCharge(self)).toBe(9);
    internals(b).resolveQueue();
    // The first one's own Charge finds the bar full; the second one's own is the 1 that is left.
    expect(extras(actions)).toBe(2);
    expect(furyCharge(self)).toBe(1);
    expect(self.energy).toBeCloseTo(110);
  });

  it('leftover Charge stays for the next Zone, also when the Zone ends before the extra Skill plays', () => {
    const { b, self, foe, actions } = setup([member(mortenaxBlade, { traces: only('a4') })]);
    use(b, self, 'ult');
    for (let i = 0; i < 9; i++) internals(b).emit('attacked', { attacker: foe, target: self, damage: 1, hpLost: 1 });
    internals(b).emit('attacked', { attacker: foe, target: self, damage: 1, hpLost: 1, wouldKill: true });
    internals(b).resolveQueue();
    expect(extras(actions)).toBe(0);
    expect(furyCharge(self)).toBe(9);
    use(b, self, 'ult');
    expect(extras(actions)).toBe(1);
  });

  it('a Coup de Main plays the extra Skill twice for one payment', () => {
    const { b, self, mate, foe, actions } = setup([member(mortenaxBlade, { eidolon: 1 }), ally('a')]);
    use(b, self, 'ult');
    for (let i = 0; i < 8; i++) use(b, mate, 'basic', foe);
    b.addBuff(self, { id: 'coup', name: 'coup', kind: 'buff', flags: [COUP_DE_MAIN_FLAG] }, { source: mate });
    let delays = 0;
    b.on('actionDelayed', ({ pct }) => { if (pct === 0.15) delays++; });
    use(b, mate, 'basic', foe);
    expect(extras(actions)).toBe(2);
    expect(furyCharge(self)).toBe(2);
    expect(delays).toBe(1);
  });
});

describe('Mortenax Blade: Traces', () => {
  it('A2: stores up to 80 overflow Energy, gives it back after an Ultimate and cleanses at full Energy', () => {
    const { b, self, foe } = setup([member(mortenaxBlade, { traces: only('a2') })]);
    b.addBuff(self, { id: 'd', name: 'd', kind: 'debuff' }, { source: foe });
    b.gainEnergy(self, 100, { fixed: true });
    expect(self.energy).toBe(160);
    expect(self.resources[OVERFLOW]).toBe(60);
    expect(b.getBuff(self, 'd')).toBeUndefined();
    b.gainEnergy(self, 100, { fixed: true });
    expect(self.resources[OVERFLOW]).toBe(80);
    self.energy = 0;
    use(b, self, 'ult');
    expect(self.energy).toBe(85);
    expect(self.resources[OVERFLOW]).toBe(0);
  });

  it('A4: only in the Zone: more aggro, less DMG, more healing, Balefire Bind and Charge when attacked', () => {
    const { b, self, foe } = setup([member(mortenaxBlade, { traces: only('a4') })]);
    hitBy(b, foe, self);
    expect([stat(b, self, 'tauntPct'), stat(b, self, 'dmgReduction'), stat(b, self, 'incomingHealBoost'), furyCharge(self)]).toEqual([0, 0, 0, 0]);
    use(b, self, 'ult');
    b.removeBuff(foe, BALEFIRE);
    hitBy(b, foe, self);
    expect([stat(b, self, 'tauntPct'), stat(b, self, 'dmgReduction'), stat(b, self, 'incomingHealBoost'), furyCharge(self)]).toEqual([13, 0.5, 0.5, 1]);
    expect(b.getBuff(foe, BALEFIRE)).toBeDefined();
  });

  it('a killing blow ends the Zone, heals 50% and gives no Charge', () => {
    const { b, self, foe } = setup([member(mortenaxBlade, { traces: only('a4'), eidolon: 6 })]);
    use(b, self, 'ult');
    self.hp = 1;
    hitBy(b, foe, self, true);
    expect(inFury(self)).toBe(false);
    expect(countdown(b)).toBeUndefined();
    expect(self.hp).toBeCloseTo(1 + 0.5 * b.maxHp(self));
    expect(furyCharge(self)).toBe(0);
    expect(b.getBuff(foe, E1_RES)).toBeUndefined();
  });

  it('A6: +50% for allies (E4: 100%), then +75% for himself alone or for all Ultimates with another Nihility character', () => {
    for (const [path, eidolon] of [['hunt', 0], ['nihility', 0], ['hunt', 4]] as const) {
      const { b, self, mate } = setup([member(mortenaxBlade, { traces: only('a6'), eidolon }), ally('a', path)]);
      expect(stat(b, mate, 'dmgBoost', 'ult')).toBe(0);
      use(b, self, 'ult');
      const all = eidolon >= 4 ? 1 : 0.5;
      const other = path === 'nihility';
      expect(stat(b, mate, 'dmgBoost', 'basic')).toBeCloseTo(all);
      expect(stat(b, mate, 'dmgBoost', 'ult')).toBeCloseTo(all + (other ? 0.75 : 0));
      expect(stat(b, self, 'dmgBoost', 'skill')).toBeCloseTo(all + (other ? 0 : 0.75));
      expect(stat(b, self, 'dmgBoost', 'ult')).toBeCloseTo(all + 0.75);
    }
  });

  it('Technique: 20 Toughness, Taunt for 1 turn, 90% less DMG taken for 2 turns', () => {
    const { b, self, foes } = setup([member(mortenaxBlade, { technique: true })], [1, 2].map((i) => ({ id: `e${i}`, def: sleepy({ weaknesses: ['fire'] }) })));
    expect(foes.map((e) => e.maxToughness - e.toughness)).toEqual([20, 20]);
    expect(foes.every((e) => e.buffs.some((x) => x.def.flags?.includes('taunt') && x.remaining === 1))).toBe(true);
    expect(stat(b, self, 'dmgReduction')).toBeCloseTo(0.9);
  });

  it('DMG reductions multiply: 90% and 50% leave 5% of the DMG', () => {
    const { b, self } = setup([member(mortenaxBlade, { technique: true, traces: only('a4') })]);
    use(b, self, 'ult');
    expect(stat(b, self, 'dmgReduction')).toBeCloseTo(0.95);
  });
});

describe('Mortenax Blade: Eidolons', () => {
  it('E1: RES -20% on every enemy in the Zone, new ones too; the extra Skill delays the countdown by 15%', () => {
    const { b, self, mate, foe } = setup([member(mortenaxBlade, { eidolon: 1 }), ally('a')], [withHp('weak', 1, true), withHp('big', 1e9)]);
    use(b, self, 'ult');
    use(b, mate, 'basic', foe);
    const alive = b.enemies(self);
    expect(alive).toHaveLength(2);
    expect(alive.map((e) => stat(b, e, 'resReduction'))).toEqual([0.2, 0.2]);
    const delays: number[] = [];
    b.on('actionDelayed', ({ unit, pct }) => { if (unit === countdown(b)) delays.push(pct); });
    for (let i = 0; i < 8; i++) use(b, mate, 'basic', b.enemies(self).find((e) => e.hp > 1e6));
    expect(delays).toEqual([0.15]);
    turn(b, countdown(b)!);
    expect(b.enemies(self).map((e) => stat(b, e, 'resReduction'))).toEqual([0, 0]);
  });

  it('E2: an Ultimate of any ally counts as a Follow-Up ATK, whoever comes first in the team; 7 Charge', () => {
    const { b, units, foe, actions } = setup([ally('a'), member(mortenaxBlade, { eidolon: 2 })]);
    const [mate, self] = units as [UnitState, UnitState];
    const seen: DamageTag[][] = [];
    b.on('afterAttack', ({ tags }) => seen.push([...tags].sort()));
    const n = b.log.length;
    use(b, mate, 'ult', foe);
    use(b, mate, 'basic', foe);
    expect(seen).toEqual([['followUp', 'ult'], ['basic']]);
    expect(hitsSince(b, n).map((h) => h.breakdown.dmgBoostMult)).toEqual([1.75, 1]);
    use(b, self, 'ult');
    for (let i = 0; i < 7; i++) use(b, mate, 'basic', foe);
    expect(extras(actions)).toBe(1);
  });

  it("E2: Jade's Ultimate still gives her Charge", () => {
    const run = (eidolon: 0 | 2) => {
      const { b, mate } = setup([member(mortenaxBlade, { eidolon }), member(jade)], line(3));
      let hits = 0;
      b.on('afterAttack', ({ unit, kind }) => { if (unit === mate && kind === 'followUp') hits++; });
      for (let i = 0; i < 3; i++) use(b, mate, 'ult');
      return hits;
    };
    expect(run(2)).toBe(run(0));
    expect(run(0)).toBeGreaterThan(0);
  });

  it('E6: 1 Charge for DMG taken or HP consumed, once until a turn ends', () => {
    const { b, self, foe } = setup([member(mortenaxBlade, { eidolon: 6 })]);
    use(b, self, 'ult');
    expect(furyCharge(self)).toBe(0);
    use(b, self, 'skill');
    expect(furyCharge(self)).toBe(2);
    hitBy(b, foe, self);
    expect(furyCharge(self)).toBe(2);
    internals(b).emit('summonTurnEnd', { unit: countdown(b)! });
    internals(b).emit('extraTurnEnd', { unit: self });
    hitBy(b, foe, self);
    expect(furyCharge(self)).toBe(2);
    internals(b).emit('turnEnd', { unit: foe });
    hitBy(b, foe, self);
    expect(furyCharge(self)).toBe(3);
  });

  it('E6: a hit that a Shield soaks up completely gives none, A4 still gives its own', () => {
    for (const [traces, want] of [[NO_TRACES, 0], [only('a4'), 1]] as const) {
      const { b, self, foe } = setup([member(mortenaxBlade, { eidolon: 6, traces })]);
      use(b, self, 'ult');
      internals(b).emit('attacked', { attacker: foe, target: self, damage: 500, hpLost: 0, wouldKill: false });
      internals(b).resolveQueue();
      expect(furyCharge(self)).toBe(want);
    }
  });
});

describe('Reforged in Hellfire', () => {
  it('Max HP, 20 fixed Energy at his first turn of a wave', () => {
    const { b, self } = setup([withLc(member(mortenaxBlade), reforgedInHellfire)]);
    expect(stat(b, self, 'hpPct')).toBeCloseTo(0.1 + 0.3);
    self.energy = 0;
    turn(b, self);
    expect(self.energy).toBe(40);
    turn(b, self);
    expect(self.energy).toBe(60);
  });

  it('Purgatory after a Skill attack (the extra one too): +30% CRIT DMG for allies, +60% for the wearer', () => {
    const { b, self, mate, foe } = setup([withLc(member(mortenaxBlade), reforgedInHellfire), ally('a')]);
    const cd = (u: UnitState, slot: string) => {
      const n = b.log.length;
      use(b, u, slot, foe);
      return Math.max(...hitsSince(b, n).map((h) => h.breakdown.critMult));
    };
    use(b, self, 'ult');
    const before = [cd(mate, 'basic'), cd(self, 'enhancedBasic')];
    expect(b.getBuff(foe, PURGATORY)).toBeUndefined();
    use(b, self, 'skill');
    expect(b.getBuff(foe, PURGATORY)).toMatchObject({ remaining: 2, def: { kind: 'debuff' } });
    expect(cd(mate, 'basic') - before[0]!).toBeCloseTo(0.05 * 0.3);
    expect(cd(self, 'enhancedBasic') - before[1]!).toBeCloseTo(0.37 * 0.6);
  });
});

it('Purgatory lands on every enemy the Skill hit', () => {
  const { b, self, foes } = setup([withLc(member(mortenaxBlade), reforgedInHellfire)], line(5));
  use(b, self, 'ult');
  use(b, self, 'skill');
  expect(foes.every((e) => !!b.getBuff(e, PURGATORY))).toBe(true);
});

describe('As Navigator Isee Sees It', () => {
  it('an Ultimate without damage takes a stack too', () => {
    const { b, self } = setup([withSet(member(mortenaxBlade), asNavigatorIseeSeesIt)]);
    expect(b.getBuff(self, NAVIGATOR)?.stacks).toBe(1);
    use(b, self, 'ult');
    expect(b.getBuff(self, NAVIGATOR)).toBeUndefined();
  });

  it('1 stack at the start, 1 per Skill before its damage, max 3; 1 less at the turn start and after an Ultimate', () => {
    const { b, mate, foe } = setup([ally('x'), withSet(ally('a'), asNavigatorIseeSeesIt)]);
    const stacks = () => b.getBuff(mate, NAVIGATOR)?.stacks ?? 0;
    expect(stat(b, mate, 'atkPct')).toBeCloseTo(0.12);
    expect(stacks()).toBe(1);
    const n = b.log.length;
    use(b, mate, 'skill', foe);
    expect(hitsSince(b, n)[0]!.breakdown.dmgBoostMult).toBeCloseTo(1.36);
    use(b, mate, 'skill', foe);
    use(b, mate, 'skill', foe);
    expect(stacks()).toBe(3);
    expect(stat(b, mate, 'dmgBoost', 'basic')).toBe(0);
    const m = b.log.length;
    use(b, mate, 'ult', foe);
    expect(hitsSince(b, m)[0]!.breakdown.dmgBoostMult).toBeCloseTo(1.54);
    expect(stacks()).toBe(2);
    turn(b, mate);
    turn(b, mate);
    expect(stacks()).toBe(0);
  });
});

describe('Divine-Querying Master Smith', () => {
  it('CRIT DMG against DEF-reduced enemies only for the wearer', () => {
    const { b, self, mate, foe } = setup([withSet(member(mortenaxBlade), divineQueryingMasterSmith), ally('a')]);
    const cd = (u: UnitState) => b.getStat(u, 'critDmg', { attacker: u, target: foe, element: 'fire', tags: ['basic'] });
    expect([cd(self), cd(mate)]).toEqual([0.5, 0.5]);
    use(b, self, 'ult');
    expect(cd(self)).toBeCloseTo(0.5 + 0.6 + 0.28);
    expect(cd(mate)).toBeCloseTo(0.5);
  });

  it('Comburent for all allies, again only after the wearer attacked', () => {
    const { b, self, mate, foe } = setup([withSet(member(mortenaxBlade), divineQueryingMasterSmith), ally('a')]);
    use(b, self, 'ult');
    expect([self, mate].map((u) => stat(b, u, 'dmgBoost'))).toEqual([0.15, 0.15]);
    b.removeBuff(mate, COMBURENT);
    use(b, mate, 'basic', foe);
    expect(b.getBuff(mate, COMBURENT)).toBeUndefined();
    use(b, self, 'skill');
    expect(b.getBuff(mate, COMBURENT)).toBeUndefined();
    use(b, mate, 'basic', foe);
    expect(b.getBuff(mate, COMBURENT)?.remaining).toBe(2);
  });

  it.each([['Pela', pela, 'ult'], ['Ashveil', ashveil, 'skill']] as const)('%s lowers DEF inside their own attacks: every one refreshes it, back to back', (_name, kit, slot) => {
    const { b, self, mate, foe } = setup([withSet(member(kit), divineQueryingMasterSmith), ally('a')]);
    for (let i = 0; i < 3; i++) {
      use(b, self, slot, foe);
      expect(b.getBuff(mate, COMBURENT)?.remaining).toBe(2);
      b.removeBuff(mate, COMBURENT);
    }
  });

  it('other debuffs do not count; two wearers give it once', () => {
    const { b, self, mate, foe } = setup([withSet(ally('w'), divineQueryingMasterSmith), withSet(member(pela), divineQueryingMasterSmith)]);
    b.addBuff(foe, { id: 'x', name: 'x', kind: 'debuff' }, { source: self });
    expect(b.getBuff(self, COMBURENT)).toBeUndefined();
    b.addBuff(foe, { id: 'y', name: 'y', kind: 'debuff', modifiers: [{ stat: 'defReduction', value: 0.1 }] }, { source: self });
    b.addBuff(foe, { id: 'z', name: 'z', kind: 'debuff', modifiers: [{ stat: 'defReduction', value: 0.1 }] }, { source: mate });
    expect(stat(b, self, 'dmgBoost')).toBeCloseTo(0.15);
  });
});

it('the buffs of the Zone are all gone after a whole fight without errors, and FURY is on for part of it', () => {
  const b = new Battle({ maxAv: 1500 });
  const team: TeamMemberInput[] = [{ kit: mortenaxBlade, build: { ...simpleBuild('mortenaxblade'), eidolon: 6 } }, ally('a', 'nihility'), member(pela)];
  for (const m of team) b.addCharacter(m);
  for (const e of [withHp('x', 5000, true), withHp('y', 1e9)]) b.addEnemy({ ...e, def: { ...e.def, baseStats: { ...e.def.baseStats, spd: 120 } } });
  let zones = 0;
  b.on('buffApplied', ({ buff }) => { if (buff.def.id === FURY) zones++; });
  b.start(team);
  b.run();
  expect(zones).toBeGreaterThan(2);
  expect(sum(b.events.map((e) => (Number.isFinite(e.damage) ? 0 : 1)))).toBe(0);
});
