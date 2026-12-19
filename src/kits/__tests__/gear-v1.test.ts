/**
 * Version 1.0 light cones, relic sets and planar ornaments.
 *
 * Two kinds of test:
 *   1. Smoke tests: every item runs through a real 3-cycle fight (enemies that attack, a kill,
 *      Weakness Breaks) without throwing. Catches typos in scripts that type-checking misses.
 *   2. Mechanic tests for the effects with tricky timing.
 *
 * Tests may use the real engine; kit files never import it.
 */
import { describe, expect, it } from 'vitest';
import type { CharacterKit, DamageLogEntry, LightConeDef, Path, RelicSetDef } from '../../core/types';
import { Battle } from '../../engine';
import type { TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import {
  ALL_LIGHT_CONES,
  LIGHT_CONES,
  carveTheMoonWeaveTheClouds,
  nightOnTheMilkyWay,
  pastAndFuture,
  sagacity,
  swordplay,
  theMolesWelcomeYou,
  thisIsMe,
  timeWaitsForNoOne,
} from '../lightcones';
import { CAVERN_RELICS, PLANAR_ORNAMENTS, celestialDifferentiator, inertSalsotto, sprightlyVonwacq } from '../relics';

const PATHS: Path[] = ['destruction', 'hunt', 'erudition', 'harmony', 'nihility', 'preservation', 'abundance'];

/** A fight with three enemies: a tough one that attacks, a fragile one that dies, and a respawning mob. */
function fight(
  team: { kit: CharacterKit; lightCone?: LightConeDef; sets?: RelicSetDef[]; pieces?: 2 | 4; relicStats?: Record<string, number> }[],
  opts: { maxAv?: number; enemies?: 'mixed' | 'dummy' } = {},
): Battle {
  const b = new Battle({ maxAv: opts.maxAv ?? 350 });
  for (const m of team) {
    const build = simpleBuild(m.kit.id, m.relicStats ?? {});
    if (m.lightCone) build.lightCone = { id: m.lightCone.id, superimposition: 1 };
    build.relicSets = (m.sets ?? []).map((s) => ({ id: s.id, pieces: s.kind === 'planar' ? 2 : (m.pieces ?? 4) }));
    b.addCharacter({ kit: m.kit, build, lightCone: m.lightCone, relicSets: m.sets });
  }
  if (opts.enemies === 'dummy') {
    b.addEnemy({ def: dummyEnemy({ id: 'dummy', baseStats: { hp: 1e12, atk: 1, spd: 1 } }) });
  } else {
    b.addEnemy({ def: dummyEnemy({ id: 'boss', rank: 'elite', toughness: 30, weaknesses: ['quantum'], baseStats: { hp: 1e9, atk: 500, spd: 110 } }) });
    b.addEnemy({ def: dummyEnemy({ id: 'mob', toughness: 10, weaknesses: ['quantum'], baseStats: { hp: 3000, atk: 300, spd: 90 } }), respawn: true, maxRespawns: 3 });
  }
  b.start(team.map((m) => ({ kit: m.kit, build: simpleBuild(m.kit.id), lightCone: m.lightCone, relicSets: m.sets })));
  b.run();
  return b;
}

const damageBy = (b: Battle, label: string) =>
  b.log.filter((e): e is DamageLogEntry => e.type === 'damage' && e.label === label).reduce((s, e) => s + e.damage, 0);

describe('1.0 catalogue', () => {
  it('has every light cone, relic set and planar ornament from 1.0', () => {
    expect(ALL_LIGHT_CONES.filter((l) => l.meta.releasedIn === '1.0')).toHaveLength(68);
    expect(CAVERN_RELICS.filter((s) => s.meta.releasedIn === '1.0')).toHaveLength(12);
    expect(PLANAR_ORNAMENTS.filter((s) => s.meta.releasedIn === '1.0')).toHaveLength(8);
  });

  it('ids are unique and every passive has S1-S5 values', () => {
    expect(new Set(ALL_LIGHT_CONES.map((l) => l.id)).size).toBe(ALL_LIGHT_CONES.length);
    for (const lc of ALL_LIGHT_CONES) {
      for (const [key, values] of Object.entries(lc.passive.params)) {
        expect(values, `${lc.id}.${key}`).toHaveLength(5);
        expect(values.every((v) => Number.isFinite(v)), `${lc.id}.${key}`).toBe(true);
      }
      expect(lc.baseStats.atk).toBeGreaterThan(0);
    }
  });
});

describe('smoke: every item survives a real fight', () => {
  for (const lc of ALL_LIGHT_CONES) {
    it(`light cone: ${lc.name}`, () => {
      const wearer = simpleKit({ id: 'wearer', path: lc.path, spd: 120 });
      const friend = simpleKit({ id: 'friend', path: 'hunt', spd: 105, element: 'fire' });
      const b = fight([{ kit: wearer, lightCone: lc }, { kit: friend }]);
      expect(b.events.length).toBeGreaterThan(5);
    });
  }
  for (const set of [...CAVERN_RELICS, ...PLANAR_ORNAMENTS]) {
    it(`set: ${set.name}`, () => {
      const wearer = simpleKit({ id: 'wearer', spd: 125 });
      const b = fight([{ kit: wearer, sets: [set], relicStats: { critDmg: 1, critRate: 0.6, effectHitRate: 0.6 } }]);
      expect(b.events.length).toBeGreaterThan(5);
    });
  }
});

describe('light cone mechanics', () => {
  it('Swordplay: stacks on the same target, resets when the target changes', () => {
    const kit = simpleKit({ id: 'sushang', spd: 100 });
    const b = new Battle({ maxAv: 1000 });
    const build = { ...simpleBuild('sushang'), lightCone: { id: swordplay.id, superimposition: 1 as const } };
    const me = b.addCharacter({ kit, build, lightCone: swordplay });
    const a = b.addEnemy({ def: dummyEnemy({ id: 'a', baseStats: { hp: 1e12, atk: 1, spd: 1 } }) });
    const c = b.addEnemy({ def: dummyEnemy({ id: 'c', baseStats: { hp: 1e12, atk: 1, spd: 1 } }) });
    b.start([{ kit, build, lightCone: swordplay }]);
    const hit = (t: typeof a) => b.performAbility(me, 'basic', t, 'turn');
    hit(a);
    hit(a);
    hit(a);
    expect(b.getBuff(me, 'lc.swordplay')?.stacks).toBe(3);
    hit(c);
    expect(b.getBuff(me, 'lc.swordplay')?.stacks).toBe(1);
  });

  it('Swordplay: a 3-hit attack gives 3 stacks', () => {
    const base = simpleKit({ id: 'sushang', spd: 100 });
    const kit: CharacterKit = {
      ...base,
      abilities: { ...base.abilities, skill: { ...base.abilities.skill, run: (a) => [1, 2, 3].forEach(() => a.hit(a.target, 0.5)) } },
    };
    const b = new Battle({ maxAv: 1000 });
    const build = { ...simpleBuild('sushang'), lightCone: { id: swordplay.id, superimposition: 1 as const } };
    const me = b.addCharacter({ kit, build, lightCone: swordplay });
    const e = b.addEnemy({ def: dummyEnemy({ id: 'e', baseStats: { hp: 1e12, atk: 1, spd: 1 } }) });
    b.start([{ kit, build, lightCone: swordplay }]);
    const boost: number[] = [];
    // Runs after the cone's own beforeHit handler (registered first), right before the damage.
    b.on('beforeHit', ({ req }) => { if (req.source.id === me.id) boost.push(b.getStat(me, 'dmgBoost')); });
    b.performAbility(me, 'skill', e, 'turn');
    expect(b.getBuff(me, 'lc.swordplay')?.stacks).toBe(3);
    // The stack lands before each hit's damage: hits at 1, 2, 3 stacks (lee 2026-12-19).
    expect(boost.map((x) => +x.toFixed(4))).toEqual([0.08, 0.16, 0.24]);
  });

  it('The Moles Welcome You: one stack per kind of ability, max 3', () => {
    const kit = simpleKit({ id: 'hook', path: 'destruction', spd: 100 });
    const b = new Battle({ maxAv: 1000 });
    const build = { ...simpleBuild('hook'), lightCone: { id: theMolesWelcomeYou.id, superimposition: 1 as const } };
    const me = b.addCharacter({ kit, build, lightCone: theMolesWelcomeYou });
    const e = b.addEnemy({ def: dummyEnemy({ id: 'e', baseStats: { hp: 1e12, atk: 1, spd: 1 } }) });
    b.start([{ kit, build, lightCone: theMolesWelcomeYou }]);
    b.performAbility(me, 'basic', e, 'turn');
    b.performAbility(me, 'basic', e, 'turn');
    expect(b.getBuff(me, 'lc.mischievous')?.stacks).toBe(1);
    b.performAbility(me, 'skill', e, 'turn');
    b.performAbility(me, 'ult', e, 'ult');
    expect(b.getBuff(me, 'lc.mischievous')?.stacks).toBe(3);
  });

  it('Night on the Milky Way: ATK grows with the number of enemies', () => {
    const kit = simpleKit({ id: 'himeko', path: 'erudition', spd: 100, atk: 1000 });
    const build = { ...simpleBuild('himeko'), lightCone: { id: nightOnTheMilkyWay.id, superimposition: 1 as const } };
    const atkWith = (n: number) => {
      const b = new Battle({ maxAv: 10 });
      const me = b.addCharacter({ kit, build, lightCone: nightOnTheMilkyWay });
      for (let i = 0; i < n; i++) b.addEnemy({ def: dummyEnemy({ id: `e${i}` }) });
      return b.total(me, 'atk') / (1000 + nightOnTheMilkyWay.baseStats.atk);
    };
    expect(atkWith(1)).toBeCloseTo(1.09);
    expect(atkWith(3)).toBeCloseTo(1.27);
    expect(atkWith(5)).toBeCloseTo(1.45);
  });

  it('Sagacity: the ATK buff already boosts the Ultimate that triggered it', () => {
    const kit = simpleKit({ id: 'herta', path: 'erudition', spd: 100 });
    const withLc = fight([{ kit, lightCone: sagacity }], { enemies: 'dummy', maxAv: 10 });
    const without = fight([{ kit }], { enemies: 'dummy', maxAv: 10 });
    const me = withLc.units[0]!;
    withLc.gainEnergy(me, 999, { fixed: true });
    const e = withLc.units.find((u) => u.side === 'enemy')!;
    const before = withLc.log.length;
    withLc.performAbility(me, 'ult', e, 'ult');
    const ultDmg = withLc.log.slice(before).filter((x): x is DamageLogEntry => x.type === 'damage').reduce((s, x) => s + x.damage, 0);
    const me2 = without.units[0]!;
    const e2 = without.units.find((u) => u.side === 'enemy')!;
    const before2 = without.log.length;
    without.performAbility(me2, 'ult', e2, 'ult');
    const plain = without.log.slice(before2).filter((x): x is DamageLogEntry => x.type === 'damage').reduce((s, x) => s + x.damage, 0);
    // Same base ATK (1000) + Sagacity's own 370.44 base ATK, then +24%.
    expect(ultDmg / plain).toBeCloseTo(((1000 + 370.44) * 1.24) / 1000, 3);
  });

  it('Past and Future: the next ally gets +16% DMG for that one turn only', () => {
    // Tingyun uses her Skill once (first turn), then only Basic ATKs.
    const base = simpleKit({ id: 'tingyun', path: 'harmony', spd: 120 });
    const tingyun: CharacterKit = {
      ...base,
      policy: {
        chooseAction(ctx) {
          if (ctx.self.data.usedSkill) return { slot: 'basic' };
          ctx.self.data.usedSkill = true;
          return { slot: 'skill' };
        },
        wantsUlt: () => false,
      },
    };
    const dps = simpleKit({ id: 'dps', spd: 100 });
    const b = new Battle({ maxAv: 250 });
    const build = { ...simpleBuild('tingyun'), lightCone: { id: pastAndFuture.id, superimposition: 1 as const } };
    b.addCharacter({ kit: tingyun, build, lightCone: pastAndFuture });
    const d = b.addCharacter({ kit: dps, build: simpleBuild('dps') });
    b.addEnemy({ def: dummyEnemy({ id: 'e', baseStats: { hp: 1e12, atk: 1, spd: 1 } }) });
    b.start([{ kit: tingyun, build, lightCone: pastAndFuture }]);
    const during: boolean[] = [];
    b.on('afterAction', ({ unit }) => {
      if (unit.id === 'dps') during.push(!!b.getBuff(d, 'lc.pastAndFuture'));
    });
    b.run();
    // Buffed during the first dps action (AV 100), gone for every later one.
    expect(during[0]).toBe(true);
    expect(during.length).toBeGreaterThan(1);
    expect(during.slice(1).every((x) => !x)).toBe(true);
  });

  it('This Is Me!: flat DMG from DEF once per enemy per Ultimate', () => {
    const kit = simpleKit({ id: 'march', path: 'preservation', spd: 100, ult: { dmg: 0, target: 'allEnemies' } });
    const b = new Battle({ maxAv: 10 });
    const build = { ...simpleBuild('march'), lightCone: { id: thisIsMe.id, superimposition: 1 as const } };
    const me = b.addCharacter({ kit, build, lightCone: thisIsMe });
    b.addEnemy({ def: dummyEnemy({ id: 'a' }) });
    b.addEnemy({ def: dummyEnemy({ id: 'c' }) });
    b.start([{ kit, build, lightCone: thisIsMe }]);
    const flats: number[] = [];
    b.on('afterHit', ({ result }) => flats.push(result.request.flat ?? 0));
    b.performAbility(me, 'ult', undefined, 'ult');
    b.performAbility(me, 'ult', undefined, 'ult');
    const def = (500 + 529.2) * 1.16;
    expect(b.total(me, 'def')).toBeCloseTo(def);
    // Two enemies x two Ultimates: each enemy gets 60% DEF once per Ultimate.
    expect(flats).toHaveLength(4);
    for (const f of flats) expect(f).toBeCloseTo(def * 0.6);
  });

  it('Time Waits for No One: heals are recorded and come back as Additional DMG', () => {
    // A healer whose Skill heals the team for 1000 (before Outgoing Healing).
    const base = simpleKit({ id: 'bailu', path: 'abundance', spd: 130, element: 'lightning' });
    const healer: CharacterKit = {
      ...base,
      abilities: {
        ...base.abilities,
        skill: { ...base.abilities.skill, tags: [], target: 'allAllies', run: (a) => a.api.heal(a.self, a.self, 1000, 'test heal') },
      },
    };
    const dps = simpleKit({ id: 'dps', spd: 100 });
    const b = fight([{ kit: healer, lightCone: timeWaitsForNoOne }, { kit: dps }], { enemies: 'dummy', maxAv: 100 });
    const dmg = damageBy(b, 'Time Waits for No One');
    expect(dmg).toBeGreaterThan(0);
    // Outgoing Healing +12% -> 1120 recorded per heal, 36% of it as DMG before DEF/RES.
    const entry = b.log.find((e): e is DamageLogEntry => e.type === 'damage' && e.label === 'Time Waits for No One')!;
    expect(entry.breakdown?.base).toBeCloseTo(1120 * 0.36);
    expect(entry.breakdown?.dmgBoostMult).toBeCloseTo(1);
    expect(entry.breakdown?.critMult).toBeCloseTo(1);
  });

  it('Carve the Moon: never rolls the same effect twice in a row', () => {
    const kit = simpleKit({ id: 'tingyun', path: 'harmony', spd: 140 });
    const b = new Battle({ maxAv: 1500, seed: 7 });
    const build = { ...simpleBuild('tingyun'), lightCone: { id: carveTheMoonWeaveTheClouds.id, superimposition: 1 as const } };
    const me = b.addCharacter({ kit, build, lightCone: carveTheMoonWeaveTheClouds });
    b.addEnemy({ def: dummyEnemy({ id: 'e', baseStats: { hp: 1e12, atk: 1, spd: 1 } }) });
    const picks: string[] = [];
    b.on('buffApplied', ({ buff }) => {
      if (buff.def.id === `lc.carveTheMoon:${me.id}` && buff.holderId === me.id) picks.push(buff.def.name);
    });
    b.start([{ kit, build, lightCone: carveTheMoonWeaveTheClouds }]);
    b.run();
    expect(picks.length).toBeGreaterThan(5);
    for (let i = 1; i < picks.length; i++) expect(picks[i]).not.toBe(picks[i - 1]);
  });

  it('Carve the Moon with two wearers: one effect each; the same stat counts once, different stats both count (lee 2026-12-19)', () => {
    let same = 0;
    let different = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const b = new Battle({ maxAv: 1, seed });
      const members: TeamMemberInput[] = [];
      const wearer = (id: string, si: 1 | 5) => {
        const build = { ...simpleBuild(id), lightCone: { id: carveTheMoonWeaveTheClouds.id, superimposition: si } };
        const m = { kit: simpleKit({ id, path: 'harmony', spd: 100 }), build, lightCone: carveTheMoonWeaveTheClouds };
        members.push(m);
        return b.addCharacter(m);
      };
      const a = wearer('a', 1);
      wearer('c', 5);
      b.addEnemy({ def: dummyEnemy({ id: 'e', baseStats: { hp: 1e12, atk: 1, spd: 1 } }) });
      b.start(members);
      const mine = a.buffs.filter((x) => x.def.id.startsWith('lc.carveTheMoon:'));
      expect(mine).toHaveLength(2);
      const stats = mine.map((x) => x.def.modifiers![0]!.stat);
      const base: Record<string, number> = { atkPct: 0, critDmg: 0.5, energyRegen: 0 };
      for (const stat of ['atkPct', 'critDmg', 'energyRegen'] as const) {
        const best = Math.max(0, ...mine.filter((x) => x.def.modifiers![0]!.stat === stat).map((x) => Number(x.data.value)));
        expect(b.getStat(a, stat) - base[stat]!).toBeCloseTo(best);
      }
      if (stats[0] === stats[1]) same++;
      else different++;
    }
    expect(same).toBeGreaterThan(0);
    expect(different).toBeGreaterThan(0);
  });

  // A Hunt wearer whose Basic ATK is 5 hits on one enemy, critMode 'rolled'.
  const hunter = (b: Battle, lc: LightConeDef, critRate: number) => {
    const kit = simpleKit({ id: 'h', path: 'hunt', spd: 100 });
    kit.abilities.basic.run = (a) => {
      for (let i = 0; i < 5; i++) a.hit(a.target, 0.2, { toughness: 2 });
    };
    const m: TeamMemberInput = { kit, build: { ...simpleBuild('h'), relicStats: { critRate: critRate - 0.05 }, lightCone: { id: lc.id, superimposition: 1 } }, lightCone: lc };
    const u = b.addCharacter(m);
    return { u, m };
  };

  it('Return to Darkness: every CRIT hit rolls until one buff is dispelled, then stops (lee 2026-12-19)', () => {
    const lc = LIGHT_CONES['return-to-darkness']!;
    let attacksWithDispel = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const b = new Battle({ maxAv: 1, seed, critMode: 'rolled' });
      const { u, m } = hunter(b, lc, 1 - 0.12); // 100% CRIT Rate with the cone's +12%
      const e = b.addEnemy({ def: dummyEnemy({ id: 'e', baseStats: { hp: 1e12, atk: 1, spd: 1 } }) });
      b.start([m]);
      for (let i = 0; i < 3; i++) b.addBuff(e, { id: `test.buff${i}`, name: 'Buff', kind: 'buff', dispellable: true }, { source: e });
      b.performAbility(u, 'basic', e, 'turn');
      const removed = 3 - e.buffs.filter((x) => x.def.id.startsWith('test.buff')).length;
      expect(removed).toBeLessThanOrEqual(1);
      attacksWithDispel += removed;
    }
    // 5 CRIT hits at 16% each: about 58% of attacks dispel (one roll per attack would give about 16%).
    expect(attacksWithDispel).toBeGreaterThan(20);
  });

  it('Sleep Like the Dead: the first non-CRIT hit turns it on, and the rest of that attack gets the CRIT Rate (lee 2026-12-19)', () => {
    const lc = LIGHT_CONES['sleep-like-the-dead']!;
    const b = new Battle({ maxAv: 1, seed: 1, critMode: 'rolled' });
    const { u, m } = hunter(b, lc, 0);
    const e = b.addEnemy({ def: dummyEnemy({ id: 'e', baseStats: { hp: 1e12, atk: 1, spd: 1 } }) });
    b.start([m]);
    const rates: number[] = [];
    b.on('beforeHit', ({ req }) => { if (req.source.id === u.id) rates.push(b.getStat(u, 'critRate')); });
    b.performAbility(u, 'basic', e, 'turn');
    expect(rates[0]).toBeCloseTo(0);
    for (const r of rates.slice(1)) expect(r).toBeCloseTo(0.36);
  });

  it('every Path has 1.0 light cones registered', () => {
    for (const p of PATHS) expect(Object.values(LIGHT_CONES).some((l) => l.path === p && l.meta.releasedIn === '1.0')).toBe(true);
  });
});

describe('relic mechanics', () => {
  it('Celestial Differentiator: +60% CRIT Rate until the end of the first attack', () => {
    const kit = simpleKit({ id: 'x', spd: 100 });
    const b = new Battle({ maxAv: 1000 });
    const build = { ...simpleBuild('x', { critDmg: 0.6 }), relicSets: [{ id: celestialDifferentiator.id, pieces: 2 as const }] };
    const me = b.addCharacter({ kit, build, relicSets: [celestialDifferentiator] });
    const e = b.addEnemy({ def: dummyEnemy({ id: 'e', baseStats: { hp: 1e12, atk: 1, spd: 1 } }) });
    b.start([{ kit, build, relicSets: [celestialDifferentiator] }]);
    // Base CRIT DMG 50% + 60% relics + 16% set = 126% >= 120%.
    expect(b.getBuff(me, 'planar.celestial')).toBeDefined();
    b.performAbility(me, 'basic', e, 'turn');
    expect(b.getBuff(me, 'planar.celestial')).toBeUndefined();
  });

  it('Sprightly Vonwacq: 120 SPD wearer acts 40% sooner', () => {
    const kit = simpleKit({ id: 'x', spd: 120 });
    const b = new Battle({ maxAv: 100 });
    const build = { ...simpleBuild('x'), relicSets: [{ id: sprightlyVonwacq.id, pieces: 2 as const }] };
    b.addCharacter({ kit, build, relicSets: [sprightlyVonwacq] });
    b.addEnemy({ def: dummyEnemy({ id: 'e', baseStats: { hp: 1e12, atk: 1, spd: 1 } }) });
    b.start([{ kit, build, relicSets: [sprightlyVonwacq] }]);
    b.run();
    // 10000 / 120 = 83.33 AV normally; 60% of that with the advance.
    expect(b.events.find((e) => e.actorId === 'x')!.av).toBeCloseTo((10000 / 120) * 0.6);
  });

  it('Inert Salsotto: a hit that is both Ultimate and Follow-up gets +15% once', () => {
    const kit = simpleKit({ id: 'x', spd: 100 });
    const b = new Battle({ maxAv: 10 });
    const build = { ...simpleBuild('x', { critRate: 0.5 }), relicSets: [{ id: inertSalsotto.id, pieces: 2 as const }] };
    const me = b.addCharacter({ kit, build, relicSets: [inertSalsotto] });
    const e = b.addEnemy({ def: dummyEnemy({ id: 'e' }) });
    const hit = { attacker: me, target: e, element: 'quantum' as const, tags: ['ult', 'followUp'] as ('ult' | 'followUp')[] };
    expect(b.getStat(me, 'dmgBoost', hit)).toBeCloseTo(0.15);
  });
});

describe('engine hooks used by gear', () => {
  it('follow-ups now count as attacks (afterAttack fires)', () => {
    const base = simpleKit({ id: 'x', spd: 100 });
    const kit: CharacterKit = {
      ...base,
      abilities: {
        ...base.abilities,
        basic: {
          ...base.abilities.basic,
          run: (a) => {
            a.hit(a.target, 1);
            a.api.queueFollowUp(a.self, { label: 'fua', tags: ['followUp'], run: () => void a.hit(a.target, 1, { tags: ['followUp'] }) });
          },
        },
      },
    };
    const b = new Battle({ maxAv: 100 });
    b.addCharacter({ kit: { ...kit, policy: { chooseAction: () => ({ slot: 'basic' }), wantsUlt: () => false } }, build: simpleBuild('x') });
    b.addEnemy({ def: dummyEnemy({ id: 'e', baseStats: { hp: 1e12, atk: 1, spd: 1 } }) });
    const tags: string[][] = [];
    b.on('afterAttack', (info) => tags.push(info.tags));
    b.start([]);
    b.run();
    expect(tags.some((t) => t.includes('followUp'))).toBe(true);
  });

  /** One enemy attacking a 4-ally team every 100 AV; returns who got hit in each attack. */
  function enemyHits(pattern: { single?: number; blast?: number; aoe?: number }, setup?: (b: Battle) => void, attacks = 200, seed = 3) {
    const b = new Battle({ maxAv: 100 * attacks, seed });
    for (const id of ['a', 'b', 'c', 'd']) {
      const kit = simpleKit({ id, spd: 1, path: id === 'd' ? 'preservation' : 'hunt' });
      b.addCharacter({ kit: { ...kit, policy: { chooseAction: () => ({ slot: 'basic' }), wantsUlt: () => false } }, build: simpleBuild(id) });
    }
    b.addEnemy({ def: dummyEnemy({ id: 'e', baseStats: { hp: 1e12, atk: 1, spd: 100 }, attackPattern: pattern }) });
    const hits: string[][] = [];
    b.on('turnStart', ({ unit }) => {
      if (unit.id === 'e') hits.push([]);
    });
    b.on('attacked', ({ target }) => hits[hits.length - 1]!.push(target.id));
    setup?.(b);
    b.start([]);
    b.run();
    return hits.filter((h) => h.length > 0);
  }

  it('enemy single-target attacks aim by aggro (Preservation 150 vs Hunt 75)', () => {
    const hits = enemyHits({ single: 1 }, undefined, 3000);
    expect(hits.every((h) => h.length === 1)).toBe(true);
    const share = hits.filter((h) => h[0] === 'd').length / hits.length;
    // 150 / (75 * 3 + 150) = 40%
    expect(share).toBeGreaterThan(0.36);
    expect(share).toBeLessThan(0.44);
  });

  it('enemy Blast hits the main target and its neighbours, AoE hits everyone', () => {
    for (const h of enemyHits({ blast: 1 })) {
      const order = ['a', 'b', 'c', 'd'];
      const idx = h.map((id) => order.indexOf(id)).sort();
      expect(idx.length).toBeGreaterThanOrEqual(2);
      expect(idx[idx.length - 1]! - idx[0]!).toBe(idx.length - 1); // next to each other
    }
    for (const h of enemyHits({ aoe: 1 }, undefined, 20)) expect([...h].sort()).toEqual(['a', 'b', 'c', 'd']);
    const mixed = enemyHits({ single: 1, blast: 1, aoe: 1 }, undefined, 300);
    const sizes = new Set(mixed.map((h) => (h.length === 4 ? 'aoe' : h.length === 1 ? 'single' : 'blast')));
    expect(sizes).toEqual(new Set(['single', 'blast', 'aoe']));
  });

  it('a Taunt debuff makes the enemy attack only the ally who applied it', () => {
    const hits = enemyHits(
      { single: 1 },
      (b) =>
        b.on('battleStart', () => {
          const e = b.units.find((u) => u.id === 'e')!;
          b.addBuff(e, { id: 'taunt', name: 'Taunt', kind: 'debuff', flags: ['taunt'] }, { source: b.units.find((u) => u.id === 'b')! });
        }),
      50,
    );
    expect(hits.every((h) => h.length === 1 && h[0] === 'b')).toBe(true);
  });

  it('every ally hit gains the enemy hit Energy', () => {
    const b = new Battle({ maxAv: 100 });
    const kit = (id: string) => ({ ...simpleKit({ id, spd: 1 }), ultResource: { key: 'energy', label: 'Energy', cost: 120, max: 120, start: 0 } });
    const x = b.addCharacter({ kit: kit('x'), build: simpleBuild('x') });
    const y = b.addCharacter({ kit: kit('y'), build: simpleBuild('y') });
    b.addEnemy({ def: dummyEnemy({ id: 'e', hitEnergy: 10, baseStats: { hp: 1e12, atk: 1, spd: 100 }, attackPattern: { aoe: 1 } }) });
    b.start([]);
    b.run();
    expect(x.energy).toBeCloseTo(10);
    expect(y.energy).toBeCloseTo(10);
  });

  it('enemy hit damage: ATK x multiplier x DEF x DMG reduction, shields first, HP stops at 1', () => {
    // Ally: 1000 HP, 500 DEF. Enemy: Lv80, 1000 ATK, single target 250%.
    // DEF multiplier = 1 - 500 / (500 + 200 + 800) = 2/3 -> 1666.67 per hit.
    const kit = { ...simpleKit({ id: 'x', spd: 1, hp: 1000 }), policy: { chooseAction: () => ({ slot: 'basic' as const }), wantsUlt: () => false } };
    const b = new Battle({ maxAv: 100 });
    const me = b.addCharacter({ kit, build: simpleBuild('x') });
    b.addEnemy({ def: dummyEnemy({ id: 'e', level: 80, baseStats: { hp: 1e12, atk: 1000, spd: 100 }, attackPattern: { single: 1 } }) });
    const seen: { damage: number; hpLost: number }[] = [];
    b.on('attacked', ({ damage, hpLost }) => seen.push({ damage, hpLost }));
    b.on('battleStart', () => {
      b.addBuff(me, { id: 'sh', name: 'Shield', kind: 'buff', flags: ['shield'] }, { source: me, data: { shield: 600 } });
      b.addBuff(me, { id: 'dr', name: 'DR', kind: 'buff', modifiers: [{ stat: 'dmgReduction', value: 0.1 }] }, { source: me });
    });
    b.start([]);
    b.run();
    expect(seen).toHaveLength(1);
    expect(seen[0]!.damage).toBeCloseTo(1000 * 2.5 * (2 / 3) * 0.9);
    // 1500 DMG: 600 into the shield (now gone), 900 of the remaining 999 HP.
    expect(seen[0]!.hpLost).toBeCloseTo(900);
    expect(b.getBuff(me, 'sh')).toBeUndefined();
    expect(me.hp).toBeCloseTo(100);
    expect(b.events.find((e) => e.actorId === 'e')!.damageTaken).toEqual({ x: seen[0]!.hpLost });
  });

  it('HP never drops below 1', () => {
    const kit = { ...simpleKit({ id: 'x', spd: 1, hp: 100 }), policy: { chooseAction: () => ({ slot: 'basic' as const }), wantsUlt: () => false } };
    const b = new Battle({ maxAv: 1000 });
    const me = b.addCharacter({ kit, build: simpleBuild('x') });
    b.addEnemy({ def: dummyEnemy({ id: 'e', baseStats: { hp: 1e12, atk: 1e6, spd: 100 } }) });
    b.start([]);
    b.run();
    expect(me.alive).toBe(true);
    expect(me.hp).toBe(1);
  });

  it('heals add the healer\'s Outgoing Healing', () => {
    const kit = simpleKit({ id: 'x', spd: 1 });
    const b = new Battle({ maxAv: 1 });
    const me = b.addCharacter({ kit, build: simpleBuild('x', { healBoost: 0.5 }) });
    let healed = 0;
    b.on('healed', ({ amount }) => (healed = amount));
    b.heal(me, me, 100, 'test');
    expect(healed).toBeCloseTo(150);
  });
});
