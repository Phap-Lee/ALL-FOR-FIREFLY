/**
 * HSR 2.1 content: Acheron (with her EX Eidolon), Aventurine, Gallagher, the three 2.1 light cones and the
 * two 2.1 planar ornaments (Sigonia, the Unclaimed Desolation; Izumo Gensei and Takama Divine Realm),
 * plus the engine additions (DamageRequest.finalMultiplier, stacking Shield records).
 */
import { describe, expect, it } from 'vitest';
import { valueAt } from '../../core/scaling';
import type { CharacterBuild, CharacterKit, EnemyDef, Path, RelicSetDef, UnitState } from '../../core/types';
import { Battle } from '../../engine/battle';
import type { TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { acheron, knots, qaStacks } from '../characters/acheron';
import { aventurine, blindBet, hasFw } from '../characters/aventurine';
import { bronya } from '../characters/bronya';
import { gallagher, isBesotted } from '../characters/gallagher';
import { kafka } from '../characters/kafka';
import { pela } from '../characters/pela';
import { V2_1_CHARACTERS } from '../characters/v2-1';
import { CHARACTERS, PLANAR_SETS, RELIC_SETS } from '../index';
import { ALL_LIGHT_CONES, LIGHT_CONES } from '../lightcones';

const NO_TRACES = { a2: false, a4: false, a6: false };
const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), technique: false, ...extra });
const bigDummy = (o: Partial<EnemyDef> = {}) => dummyEnemy({ id: 'dummy', rank: 'elite', baseStats: { hp: 1e9, atk: 500, spd: 100 }, ...o });
const sleepy = (o: Partial<EnemyDef> = {}) => bigDummy({ baseStats: { hp: 1e9, atk: 500, spd: 1 }, ...o });
const SD = (u: UnitState) => u.resources.slashedDream ?? 0;
const castUlt = (b: Battle, u: UnitState) => {
  if (u.defId === 'acheron') u.resources.slashedDream = 9;
  else u.energy = b.maxEnergy(u);
  (b as unknown as { castQueuedUlt(u: UnitState): void }).castQueuedUlt(u);
};
/** Pretend an enemy attack landed on `target` (the engine's own enemy turn is random). */
const attacked = (b: Battle, enemy: UnitState, target: UnitState) =>
  (b as unknown as { emit(e: string, p: unknown): void }).emit('attacked', { attacker: enemy, target, damage: 1, hpLost: 0 });
const resolveQueue = (b: Battle) => (b as unknown as { resolveQueue(): void }).resolveQueue();
const damageLabelled = (b: Battle, label: string) => b.log.filter((l) => l.type === 'damage' && l.label === label) as { damage: number; targetId: string }[];
const total = (b: Battle, sourceId: string) => (b.log.filter((l) => l.type === 'damage' && l.sourceUnitId === sourceId) as { damage: number }[]).reduce((s, l) => s + l.damage, 0);
const withLc = (kit: CharacterKit, lcId: string, extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({
  kit, build: build(kit.id, { lightCone: { id: lcId, superimposition: 1 }, ...extra }), lightCone: LIGHT_CONES[lcId],
});
const withPlanar = (kit: CharacterKit, set: RelicSetDef, extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({
  kit, build: build(kit.id, { relicSets: [{ id: set.id, pieces: 2 }], ...extra }), relicSets: [set],
});
/** A do-nothing ally with plain stats (1000 ATK, 500 DEF, no % bonuses). */
const fillerKit = (id: string, o: { spd?: number; path?: Path } = {}): CharacterKit => ({
  ...simpleKit({ id, spd: o.spd ?? 1, path: o.path }),
  policy: { chooseAction: () => ({ slot: 'basic' as const }), wantsUlt: () => false },
});
const filler = (id: string, o: { spd?: number; path?: Path } = {}): TeamMemberInput => ({ kit: fillerKit(id, o), build: build(id) });
/** A teammate whose Basic ATK puts two debuffs on its target. */
const debufferKit = (id: string, path: Path = 'hunt'): CharacterKit => {
  const k = fillerKit(id, { path });
  return {
    ...k,
    abilities: {
      ...k.abilities,
      basic: {
        ...k.abilities.basic,
        run(a) {
          a.hit(a.target, 1, { toughness: 0 });
          a.api.addBuff(a.target, { id: `${id}.d1`, name: 'd1', kind: 'debuff', duration: 2 }, { source: a.self });
          a.api.addBuff(a.target, { id: `${id}.d2`, name: 'd2', kind: 'debuff', duration: 2 }, { source: a.self });
        },
      },
    },
  };
};

function setup(team: TeamMemberInput[], enemies: { def: EnemyDef; id?: string }[]): { b: Battle; units: UnitState[]; foes: UnitState[] } {
  const b = new Battle({ maxAv: 1000 });
  const units = team.map((m) => b.addCharacter(m));
  const foes = enemies.map((e) => b.addEnemy(e));
  b.start(team);
  return { b, units, foes };
}
const three = (o: Partial<EnemyDef> = {}) => [{ def: sleepy(o), id: 'l' }, { def: sleepy(o), id: 'm' }, { def: sleepy(o), id: 'r' }];
const ach = (extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: acheron, build: build('acheron', extra) });

describe('HSR 2.1 catalogue', () => {
  it('registers Acheron, Aventurine and Gallagher; only Acheron has an EX Eidolon', () => {
    expect(V2_1_CHARACTERS.map((k) => k.id).sort()).toEqual(['acheron', 'aventurine', 'gallagher']);
    for (const k of V2_1_CHARACTERS) {
      expect(CHARACTERS[k.id]).toBe(k);
      expect(k.meta.releasedIn).toBe('2.1');
    }
    expect(acheron.exEidolon?.name).toBe('A Glance Through Rime to Bone');
    expect(aventurine.exEidolon).toBeUndefined();
    expect(gallagher.exEidolon).toBeUndefined();
  });

  it('has the three 2.1 light cones and the two 2.1 planar ornaments; the 5-stars point to their cones', () => {
    expect(ALL_LIGHT_CONES.filter((l) => l.meta.releasedIn === '2.1').map((l) => l.id).sort()).toEqual([
      'along-the-passing-shore', 'concert-for-two', 'inherently-unjust-destiny',
    ]);
    expect(LIGHT_CONES[acheron.signatureLightCone!]?.name).toBe('Along the Passing Shore');
    expect(LIGHT_CONES[aventurine.signatureLightCone!]?.name).toBe('Inherently Unjust Destiny');
    expect([...Object.values(RELIC_SETS), ...Object.values(PLANAR_SETS)].filter((s) => s.meta.releasedIn === '2.1').map((s) => s.id).sort()).toEqual([
      'izumo-gensei-and-takama-divine-realm', 'sigonia-the-unclaimed-desolation',
    ]);
  });

  it.each(V2_1_CHARACTERS.map((k) => [k.name, k] as const))('%s fights 300 AV without errors (E0, E6, Technique, EX)', (_n, kit: CharacterKit) => {
    const weak = ['physical', 'fire', 'ice', 'lightning', 'wind', 'quantum', 'imaginary'] as const;
    for (const [eidolon, technique, exEidolon] of [[0, false, false], [6, false, true], [0, true, true]] as const) {
      const b = new Battle({ maxAv: 300 });
      b.addCharacter({ kit, build: { ...simpleBuild(kit.id), eidolon, technique, exEidolon } });
      b.addCharacter({ kit: pela, build: simpleBuild('pela') });
      b.addCharacter({ kit: kafka, build: simpleBuild('kafka') });
      b.addCharacter({ kit: bronya, build: simpleBuild('bronya') });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 20_000, atk: 300, spd: 90 }, toughness: 20, weaknesses: ['lightning', 'fire'], attackPattern: { single: 1, aoe: 1 } }), id: 'mob1', respawn: true });
      b.addEnemy({ def: bigDummy({ toughness: 60, weaknesses: [...weak], attackPattern: { single: 1, blast: 1 } }) });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 20_000, atk: 300, spd: 90 }, toughness: 20, weaknesses: ['imaginary'] }), id: 'mob2', respawn: true });
      expect(() => b.run()).not.toThrow();
    }
  });

  it('level tables match nanoka.cc (every value checked when written; spot checks here)', () => {
    expect(valueAt(acheron.abilities.skill.params.dmg!, 12)).toBeCloseTo(1.76);
    expect(valueAt(acheron.abilities.ult.params.rainblade!, 12)).toBeCloseTo(0.2592);
    expect(valueAt(acheron.abilities.ult.params.knotMax!, 15)).toBeCloseTo(0.72);
    expect(valueAt(acheron.abilities.talent!.params.res!, 12)).toBeCloseTo(0.22);
    expect(valueAt(aventurine.abilities.skill.params.def!, 12)).toBeCloseTo(0.256);
    expect(valueAt(aventurine.abilities.skill.params.flat!, 12)).toBeCloseTo(356);
    expect(valueAt(aventurine.abilities.talent!.params.dmg!, 12)).toBeCloseTo(0.275);
    expect(valueAt(aventurine.abilities.ult.params.critDmg!, 12)).toBeCloseTo(0.162);
    expect(valueAt(gallagher.abilities.talent!.params.heal!, 12)).toBeCloseTo(707.2);
    expect(valueAt(gallagher.abilities.skill.params.heal!, 12)).toBeCloseTo(1768);
    expect(valueAt(gallagher.abilities.enhancedBasic!.params.dmg!, 7)).toBeCloseTo(2.75);
    expect(valueAt(gallagher.abilities.enhancedBasic!.params.atkDown!, 7)).toBeCloseTo(0.16);
  });
});

describe('Engine additions (2.1)', () => {
  it('DamageRequest.finalMultiplier multiplies the final damage of a normal hit', () => {
    const { b, units, foes } = setup([filler('x')], [{ def: sleepy() }]);
    const base = b.dealDamage({ source: units[0]!, target: foes[0]!, label: 'a', tags: ['basic'], element: 'quantum', scaling: 'atk', multiplier: 1 }).damage;
    const more = b.dealDamage({ source: units[0]!, target: foes[0]!, label: 'b', tags: ['basic'], element: 'quantum', scaling: 'atk', multiplier: 1, finalMultiplier: 1.6 });
    expect(more.damage).toBeCloseTo(base * 1.6);
    expect(more.breakdown?.finalMult).toBe(1.6);
  });

  it('a stacking Shield only records the amount that was added', () => {
    const { b, units } = setup([filler('x')], [{ def: sleepy() }]);
    const def = { id: 's', name: 'S', kind: 'buff' as const, flags: ['shield', 'stackingShield'] };
    b.addBuff(units[0]!, def, { source: units[0]!, data: { shield: 100 } });
    b.addBuff(units[0]!, def, { source: units[0]!, data: { shield: 150 } });
    const given = b.hpEvents.filter((e) => e.kind === 'shield').map((e) => e.amount);
    expect(given).toEqual([100, 50]);
  });
});

describe('Acheron', () => {
  it('Red Oni: 5 Slashed Dream and 5 Crimson Knot at battle start; Technique: 200% to all and 1 Quadrivalent Ascendance', () => {
    const { units, foes } = setup([ach({ technique: true })], [{ def: sleepy() }]);
    expect(SD(units[0]!)).toBe(5);
    expect(knots(foes[0]!)).toBe(5);
    expect(qaStacks(units[0]!)).toBe(1);
  });

  it('Skill: +1 Slashed Dream and +1 Crimson Knot on the target; Crimson Knot is a mark, not a debuff', () => {
    const { b, units, foes } = setup([ach({ traces: NO_TRACES })], three());
    b.performAbility(units[0]!, 'skill', foes[1], 'turn');
    expect(SD(units[0]!)).toBe(1);
    expect(knots(foes[1]!)).toBe(1);
    expect(b.getBuff(foes[1]!, 'acheron.crimsonKnot')!.def.kind).toBe('neutral');
  });

  it('Talent: a teammate ability that inflicts two debuffs gives 1 Slashed Dream and 1 Crimson Knot (once per ability use)', () => {
    const t: TeamMemberInput = { kit: debufferKit('deb'), build: build('deb') };
    const { b, units, foes } = setup([ach({ traces: NO_TRACES }), t], three());
    b.performAbility(units[1]!, 'basic', foes[2], 'turn');
    expect(SD(units[0]!)).toBe(1);
    expect(knots(foes[2]!)).toBe(1);
    b.performAbility(units[1]!, 'basic', foes[0], 'turn');
    expect(SD(units[0]!)).toBe(2);
    expect(knots(foes[0]!)).toBe(1);
  });

  it('Talent: debuffs on several enemies with equal Crimson Knot -> the Knot goes to a random one of them (lee 2026-12-19)', () => {
    const base = fillerKit('aoe');
    const aoe: CharacterKit = {
      ...base,
      abilities: {
        ...base.abilities,
        basic: {
          ...base.abilities.basic,
          run(a) {
            for (const e of a.api.enemies(a.self)) a.api.addBuff(e, { id: 'aoe.d', name: 'd', kind: 'debuff', duration: 2 }, { source: a.self });
          },
        },
      },
    };
    const picked = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) {
      const b = new Battle({ maxAv: 1000, seed });
      const team: TeamMemberInput[] = [ach({ traces: NO_TRACES }), { kit: aoe, build: build('aoe') }];
      const units = team.map((m) => b.addCharacter(m));
      const foes = three().map((e) => b.addEnemy(e));
      b.start(team);
      b.performAbility(units[1]!, 'basic', foes[1], 'turn');
      const hit = foes.filter((e) => knots(e) === 1);
      expect(hit).toHaveLength(1);
      picked.add(hit[0]!.id);
    }
    expect(picked.size).toBeGreaterThan(1); // not always the main target
  });

  it('Red Oni: Slashed Dream past 9 becomes Quadrivalent Ascendance (max 3), turned back after her Ultimate', () => {
    const t: TeamMemberInput = { kit: debufferKit('deb'), build: build('deb') };
    const { b, units, foes } = setup([ach(), t], [{ def: sleepy() }]);
    const a = units[0]!;
    // 5 at battle start, +4 from teammate abilities = 9, then 4 more past the limit.
    for (let i = 0; i < 8; i++) b.performAbility(units[1]!, 'basic', foes[0], 'turn');
    expect(SD(a)).toBe(9);
    expect(qaStacks(a)).toBe(3);
    (b as unknown as { castQueuedUlt(u: UnitState): void }).castQueuedUlt(a);
    // Nothing from her Talent during her Ultimate (lee 2026-12-18), then 3 from Quadrivalent Ascendance.
    expect(qaStacks(a)).toBe(0);
    expect(SD(a)).toBe(3);
    expect(knots(foes[0]!)).toBe(3);
    expect(b.getBuff(foes[0]!, 'acheron.resDown')).toBeUndefined();
  });

  it('An enemy debuffing itself during its turn gives 1 Slashed Dream and 1 Crimson Knot (once per enemy turn)', () => {
    const { b, units, foes } = setup([ach({ traces: NO_TRACES })], three());
    const e = foes[1]!;
    (b as unknown as { emit(n: string, p: unknown): void }).emit('turnStart', { unit: e });
    b.addBuff(e, { id: 'self.defDown', name: 'DEF down', kind: 'debuff', duration: 1 }, { source: e });
    b.addBuff(e, { id: 'self.vuln', name: 'Vuln', kind: 'debuff', duration: 1 }, { source: e });
    expect(SD(units[0]!)).toBe(1);
    expect(knots(e)).toBe(1);
    // An ally effect outside an ally ability (e.g. a DoT tick) does not count.
    b.addBuff(foes[0]!, { id: 'x.dot', name: 'dot', kind: 'debuff', duration: 1 }, { source: units[0]! });
    expect(SD(units[0]!)).toBe(1);
  });

  it('Ultimate: Rainblades remove up to 3 Crimson Knot each; the removal hits all enemies for 15% + 15% per stack (max 60%)', () => {
    const { b, units, foes } = setup([ach({ traces: NO_TRACES })], three());
    const a = units[0]!;
    b.addBuff(foes[1]!, { id: 'acheron.crimsonKnot', name: 'Crimson Knot', kind: 'neutral', maxStacks: 9 }, { source: a, stacks: 4 });
    castUlt(b, a);
    expect(knots(foes[1]!)).toBe(0);
    const knotHits = damageLabelled(b, 'Acheron Crimson Knot');
    expect(knotHits).toHaveLength(6); // two Rainblades removed knots (3 then 1), 3 enemies each
    const rain = damageLabelled(b, 'Acheron Rainblade');
    expect(rain).toHaveLength(3);
    // 3 removed -> 60%, 1 removed -> 30% (vs 24% Rainblade on the same target, same RES-down state).
    expect(knotHits[0]!.damage / rain[0]!.damage).toBeCloseTo(0.6 / 0.24);
    expect(knotHits[3]!.damage / rain[0]!.damage).toBeCloseTo(0.3 / 0.24);
  });

  it('Ultimate hits reduce Toughness regardless of Weakness and break with Lightning', () => {
    const { b, units, foes } = setup([ach({ traces: NO_TRACES })], [{ def: sleepy({ toughness: 20, weaknesses: ['ice'] }) }]);
    castUlt(b, units[0]!);
    expect(foes[0]!.broken).toBe(true);
    expect(b.getBuff(foes[0]!, 'break.shock')).toBeDefined();
  });

  it('The Abyss: x1.6 with two other Nihility characters, x1.15 with one (separate multiplier)', () => {
    const dmg = (team: TeamMemberInput[]) => {
      const { b, units, foes } = setup([ach({ traces: { a2: false, a4: true, a6: false } }), ...team], [{ def: sleepy() }]);
      b.performAbility(units[0]!, 'basic', foes[0], 'turn');
      return total(b, units[0]!.id);
    };
    const none = dmg([filler('h1'), filler('h2')]);
    expect(dmg([filler('n1', { path: 'nihility' }), filler('h2')]) / none).toBeCloseTo(1.15);
    expect(dmg([filler('n1', { path: 'nihility' }), filler('n2', { path: 'nihility' })]) / none).toBeCloseTo(1.6);
  });

  it('Crimson Knot moves to the enemy with the most when its holder dies', () => {
    const { b, units, foes } = setup([ach({ traces: NO_TRACES })], three());
    const a = units[0]!;
    b.addBuff(foes[0]!, { id: 'acheron.crimsonKnot', name: 'Crimson Knot', kind: 'neutral', maxStacks: 9 }, { source: a, stacks: 3 });
    b.addBuff(foes[2]!, { id: 'acheron.crimsonKnot', name: 'Crimson Knot', kind: 'neutral', maxStacks: 9 }, { source: a, stacks: 1 });
    b.dealDamage({ source: a, target: foes[0]!, label: 'kill', tags: [], element: 'lightning', scaling: 'atk', multiplier: 0, fixedDamage: 1e10 });
    expect(knots(foes[2]!)).toBe(4);
    expect(knots(foes[1]!)).toBe(0);
  });

  it('EX Eidolon: a teammate attacking a Crimson Knot holder triggers her Follow-Up ATK once per her turn (+1 Slashed Dream)', () => {
    const { b, units, foes } = setup([ach({ traces: NO_TRACES, exEidolon: true }), filler('x')], [{ def: sleepy() }]);
    const a = units[0]!;
    b.addBuff(foes[0]!, { id: 'acheron.crimsonKnot', name: 'Crimson Knot', kind: 'neutral', maxStacks: 9 }, { source: a, stacks: 1 });
    b.performAbility(units[1]!, 'basic', foes[0], 'turn');
    resolveQueue(b);
    b.performAbility(units[1]!, 'basic', foes[0], 'turn');
    resolveQueue(b);
    expect(damageLabelled(b, 'Acheron A Glance Through Rime to Bone')).toHaveLength(1);
    expect(damageLabelled(b, 'Acheron A Glance Through Rime to Bone (bounce)')).toHaveLength(6);
    expect(SD(a)).toBe(1);
    expect(knots(foes[0]!)).toBe(2);
  });
});

describe('Aventurine', () => {
  const av = (extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: aventurine, build: build('aventurine', { traces: NO_TRACES, ...extra }) });

  it('Skill: Fortified Wager = 24% DEF + 320 on every ally; it stacks up to 200% of the Skill\'s Shield', () => {
    const { b, units } = setup([av(), filler('x')], [{ def: sleepy() }]);
    const a = units[0]!;
    const one = 0.24 * b.total(a, 'def') + 320;
    b.performAbility(a, 'skill', undefined, 'turn');
    for (const u of units) expect(b.getBuff(u, 'aventurine.fortifiedWager')!.data.shield).toBeCloseTo(one);
    b.performAbility(a, 'skill', undefined, 'turn');
    b.performAbility(a, 'skill', undefined, 'turn');
    expect(b.getBuff(units[1]!, 'aventurine.fortifiedWager')!.data.shield).toBeCloseTo(2 * one);
  });

  it('Talent: Shielded allies being attacked give Blind Bet (+1 more for him); 7 launch a 7-hit Follow-Up ATK', () => {
    const { b, units, foes } = setup([av(), filler('x')], [{ def: sleepy() }]);
    const [a, x] = units as [UnitState, UnitState];
    b.performAbility(a, 'skill', undefined, 'turn');
    expect(hasFw(x)).toBe(true);
    attacked(b, foes[0]!, a); // +2
    attacked(b, foes[0]!, x); // +1
    expect(blindBet(a)).toBe(3);
    for (let i = 0; i < 4; i++) attacked(b, foes[0]!, x);
    resolveQueue(b);
    expect(damageLabelled(b, 'Aventurine Shot Loaded Right')).toHaveLength(7);
    expect(blindBet(a)).toBe(0);
  });

  it('Talent: Shielded = had Fortified Wager when that enemy attack began; a 2nd action on the unshielded ally gives nothing (lee 2026-12-19)', () => {
    const { b, units, foes } = setup([av({ traces: NO_TRACES }), filler('x')], [{ def: sleepy() }]);
    const [a, x] = units as [UnitState, UnitState];
    const e = foes[0]!;
    const ev = (name: string, p: unknown) => (b as unknown as { emit(n: string, p: unknown): void }).emit(name, p);
    b.performAbility(a, 'skill', undefined, 'turn');
    ev('enemyAction', { unit: e, extra: false }); // 1st action: x shielded at its start
    b.removeBuff(x, 'aventurine.fortifiedWager'); // the hit breaks the Shield
    attacked(b, e, x);
    expect(blindBet(a)).toBe(1);
    ev('enemyAction', { unit: e, extra: true }); // 2nd action in the same turn
    attacked(b, e, x);
    expect(blindBet(a)).toBe(1);
  });

  it('A2 Leverage: CRIT Rate +2% per whole 100 DEF over 1600, up to 48%', () => {
    const { b, units } = setup([av({ traces: { a2: true, a4: false, a6: false }, relicStats: { defFlat: 2000 } })], [{ def: sleepy() }]);
    const a = units[0]!;
    const def = b.total(a, 'def');
    expect(b.getStat(a, 'critRate')).toBeCloseTo(0.05 + Math.min(0.48, Math.floor((def - 1600) / 100) * 0.02));
  });

  it('A4 Hot Hand: everyone starts with a Skill-sized Fortified Wager', () => {
    const { units } = setup([av({ traces: { a2: false, a4: true, a6: false } }), filler('x')], [{ def: sleepy() }]);
    for (const u of units) expect(hasFw(u)).toBe(true);
  });

  it('Ultimate: Unnerved makes allies deal more CRIT DMG to it', () => {
    const { b, units, foes } = setup([av(), filler('x')], [{ def: sleepy() }]);
    castUlt(b, units[0]!);
    expect(b.getBuff(foes[0]!, 'aventurine.unnerved')).toBeDefined();
    const seen: number[] = [];
    b.on('beforeHit', ({ req }) => seen.push(...(req.extraModifiers ?? []).filter((m) => m.stat === 'critDmg').map((m) => Number(m.value))));
    b.performAbility(units[1]!, 'basic', foes[0], 'turn');
    expect(seen).toContain(0.15);
  });
});

describe('Gallagher', () => {
  const gal = (extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: gallagher, build: build('gallagher', extra) });

  it('Ultimate: Besotted on all enemies, next Basic ATK becomes Nectar Blitz, A4 acts again at once', () => {
    const { b, units, foes } = setup([gal(), filler('x')], three());
    const g = units[0]!;
    castUlt(b, g);
    for (const e of foes) expect(isBesotted(e)).toBe(true);
    expect(g.data.gallagherNectar).toBe(true);
    expect(gallagher.policy!.chooseAction({ api: b, self: g } as never).slot).toBe('enhancedBasic');
    b.performAbility(g, 'enhancedBasic', foes[0], 'turn');
    expect(g.data.gallagherNectar).toBe(false);
    expect(b.getStat(foes[0]!, 'atkPct')).toBeCloseTo(-0.15);
  });

  it('Besotted: enemies take 12% more Break DMG, and allies attacking them heal 640 (x Outgoing Healing)', () => {
    const { b, units, foes } = setup([gal({ traces: NO_TRACES }), filler('x')], [{ def: sleepy() }]);
    castUlt(b, units[0]!);
    const e = foes[0]!;
    expect(b.getStat(e, 'vulnerability', { attacker: units[1]!, target: e, tags: ['break'], element: 'fire' })).toBeCloseTo(0.12);
    expect(b.getStat(e, 'vulnerability', { attacker: units[1]!, target: e, tags: ['basic'], element: 'fire' })).toBeCloseTo(0);
    const heals: number[] = [];
    b.on('healed', ({ target, amount }) => { if (target === units[1]) heals.push(amount); });
    b.performAbility(units[1]!, 'basic', e, 'turn');
    expect(heals).toEqual([640]);
  });
});

describe('2.1 light cones and planar ornaments', () => {
  it('Along the Passing Shore: Mirage Fizzle on hit (a debuff, so Acheron gains Slashed Dream), +24% DMG and +24% Ultimate DMG vs it', () => {
    const { b, units, foes } = setup([withLc(acheron, 'along-the-passing-shore', { traces: NO_TRACES })], [{ def: sleepy() }]);
    const a = units[0]!;
    b.performAbility(a, 'basic', foes[0], 'turn');
    expect(b.getBuff(foes[0]!, 'lc.mirageFizzle')?.def.kind).toBe('debuff');
    expect(SD(a)).toBe(1);
    const hit = (tags: ('basic' | 'ult')[]) => b.getStat(a, 'dmgBoost', { attacker: a, target: foes[0]!, tags, element: 'lightning' });
    expect(hit(['basic'])).toBeCloseTo(0.24);
    expect(hit(['ult'])).toBeCloseTo(0.48);
    expect(b.getStat(a, 'critDmg')).toBeCloseTo(0.5 + 0.24 + 0.36); // base + minor traces + cone
  });

  it('Inherently Unjust Destiny: CRIT DMG +40% after giving a Shield; Follow-Up hits raise DMG taken by 10%', () => {
    const { b, units, foes } = setup([withLc(aventurine, 'inherently-unjust-destiny', { traces: NO_TRACES, relicStats: { effectHitRate: 1 } }), filler('x')], [{ def: sleepy() }]);
    const a = units[0]!;
    b.performAbility(a, 'skill', undefined, 'turn');
    expect(b.getBuff(a, 'lc.inherentlyUnjustDestiny')).toBeDefined();
    a.data.aventurineBB = 6;
    attacked(b, foes[0]!, a);
    resolveQueue(b);
    expect(b.getStat(foes[0]!, 'vulnerability')).toBeCloseTo(0.1);
  });

  it('Concert for Two: +4% DMG for every Shielded character', () => {
    const { b, units } = setup([withLc(aventurine, 'concert-for-two', { traces: NO_TRACES }), filler('x'), filler('y')], [{ def: sleepy() }]);
    const a = units[0]!;
    expect(b.getStat(a, 'dmgBoost')).toBeCloseTo(0);
    b.performAbility(a, 'skill', undefined, 'turn');
    expect(b.getStat(a, 'dmgBoost')).toBeCloseTo(0.12);
  });

  it('Sigonia: CRIT Rate +4%, CRIT DMG +4% per enemy defeated by the team (max 10)', () => {
    const { b, units, foes } = setup([withPlanar(fillerKit('w'), PLANAR_SETS['sigonia-the-unclaimed-desolation']!), filler('x')], three());
    expect(b.getStat(units[0]!, 'critRate')).toBeCloseTo(0.09);
    b.dealDamage({ source: units[1]!, target: foes[0]!, label: 'kill', tags: [], element: 'quantum', scaling: 'atk', multiplier: 0, fixedDamage: 1e10 });
    b.dealDamage({ source: units[1]!, target: foes[1]!, label: 'kill', tags: [], element: 'quantum', scaling: 'atk', multiplier: 0, fixedDamage: 1e10 });
    expect(b.getStat(units[0]!, 'critDmg')).toBeCloseTo(0.5 + 0.08);
  });

  it('Izumo: ATK +12%; CRIT Rate +12% only with a teammate on the same Path', () => {
    const izumo = PLANAR_SETS['izumo-gensei-and-takama-divine-realm']!;
    const same = setup([withPlanar(fillerKit('w', { path: 'nihility' }), izumo), filler('x', { path: 'nihility' })], [{ def: sleepy() }]);
    expect(same.b.getStat(same.units[0]!, 'critRate')).toBeCloseTo(0.17);
    expect(same.b.getStat(same.units[0]!, 'atkPct')).toBeCloseTo(0.12);
    const other = setup([withPlanar(fillerKit('w', { path: 'nihility' }), izumo), filler('x', { path: 'hunt' })], [{ def: sleepy() }]);
    expect(other.b.getStat(other.units[0]!, 'critRate')).toBeCloseTo(0.05);
  });
});
