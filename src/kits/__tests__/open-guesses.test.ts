/**
 * lee's answers to the open-guesses list (2026-12-22): Shields that do not add up, memosprite Energy, Entanglement per
 * hit, lethal Breaks, Technique Toughness, hit splits with once-per-attack effects, and the kit rulings.
 */
import { describe, expect, it } from 'vitest';
import type { CharacterBuild, CharacterKit, DamageLogEntry, DamageResult, EnemyDef, KitContext, KitMeta, UnitState } from '../../core/types';
import { Battle } from '../../engine/battle';
import type { TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { acheron, knots } from '../characters/acheron';
import { aglaea } from '../characters/aglaea';
import { boothill, pocketTrickshot } from '../characters/boothill';
import { clara } from '../characters/clara';
import { danHeng } from '../characters/danheng';
import { herta } from '../characters/herta';
import { ashenRoast, jiaoqiu } from '../characters/jiaoqiu';
import { march7thHunt } from '../characters/march7th-hunt';
import { tribbie } from '../characters/tribbie';
import { welt } from '../characters/welt';
import { yunli } from '../characters/yunli';
import { bailu } from '../characters/bailu';
import { blade } from '../characters/blade';
import { castorice } from '../characters/castorice';
import { fuxuan } from '../characters/fuxuan';
import { hook } from '../characters/hook';
import { AFTER_RAIN, healTally, hyacine, icaOf, TECHNIQUE_HP } from '../characters/hyacine';
import { aventurine } from '../characters/aventurine';
import { gallagher } from '../characters/gallagher';
import { huohuo } from '../characters/huohuo';
import { jingliu } from '../characters/jingliu';
import { lingsha } from '../characters/lingsha';
import { trailblazerRemembrance } from '../characters/trailblazer-remembrance';
import { luocha } from '../characters/luocha';
import { lynx } from '../characters/lynx';
import { kafka } from '../characters/kafka';
import { moze } from '../characters/moze';
import { rappa } from '../characters/rappa';
import { ruanmei } from '../characters/ruanmei';
import { robin } from '../characters/robin';
import { silverWolf } from '../characters/silverwolf';
import { sparkle } from '../characters/sparkle';
import { tingyun } from '../characters/tingyun';
import { yukong } from '../characters/yukong';
import { bossDummy, trainingDummy } from '../enemies';
import { CHARACTERS, ENEMIES, LIGHT_CONES, PLANAR_SETS, RELIC_SETS } from '../index';
import { createKitContext, splitHits, totalWithoutConversions } from '../runtime';

const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), technique: false, ...extra });
const sleepy = (o: Partial<EnemyDef> = {}) => dummyEnemy({ id: 'dummy', rank: 'elite', baseStats: { hp: 1e9, atk: 500, spd: 1 }, ...o });
type Internals = {
  resolveQueue(): void;
  takeTurn(u: UnitState, extra: boolean): void;
  performAbility(u: UnitState, slot: string, t: UnitState | undefined, kind: string): void;
  takeEnemyDamage(e: UnitState, t: UnitState, raw: number, el: string, cause: string): { damage: number; hpLost: number };
  enemyHitAlly(e: UnitState, t: UnitState, mult: number, el: string): { distributed?: { to: UnitState } };
  emit(event: string, payload: unknown): void;
  enemyAct(e: UnitState, extra: boolean): void;
  meta(u: UnitState): { ctx: KitContext };
};
const internals = (b: Battle) => b as unknown as Internals;
const use = (b: Battle, u: UnitState, slot: string, target?: UnitState, kind = slot === 'ult' ? 'ult' : 'turn') => {
  internals(b).performAbility(u, slot, target, kind);
  internals(b).resolveQueue();
};
const member = (kit: CharacterKit, extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit, build: build(kit.id, extra) });
const filler = (id: string, extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({
  kit: { ...simpleKit({ id, spd: 1, maxEnergy: 1e6, basic: { dmg: 1, toughness: 10 } }), policy: { chooseAction: () => ({ slot: 'basic' as const }), wantsUlt: () => false } },
  build: build(id, extra),
});
function setup(team: TeamMemberInput[], enemies: { def: EnemyDef; id?: string; respawn?: boolean }[]) {
  const b = new Battle({ maxAv: 1000 });
  const units = team.map((m) => b.addCharacter(m));
  const foes = enemies.map((e) => b.addEnemy(e));
  b.start(team);
  return { b, units, foes };
}
const line = (n: number, o: Partial<EnemyDef> = {}) => Array.from({ length: n }, (_, i) => ({ def: sleepy(o), id: `e${i}` }));
const damage = (b: Battle, label: string) => b.log.filter((e): e is DamageLogEntry => e.type === 'damage' && e.label.includes(label));
const ERR = { energyRegen: 0.2 };

describe('Engine rulings (2026-12-22)', () => {
  const shield = (b: Battle, u: UnitState, source: UnitState, id: string, value: number) =>
    b.addBuff(u, { id, name: id, kind: 'buff', duration: 3, flags: ['shield'] }, { source, data: { shield: value } });

  it('Shields do not add up: two 500 Shields against 1,106 DMG lose 606 HP, and both Shields are gone', () => {
    const { b, units, foes } = setup([filler('a'), filler('x'), filler('y')], line(1));
    const [a, x, y] = units as [UnitState, UnitState, UnitState];
    a.hp = b.maxHp(a);
    // Find the raw damage that lands as exactly 1,106.
    const perRaw = internals(b).takeEnemyDamage(foes[0]!, a, 1, 'physical', 'hit').damage;
    a.hp = 2000;
    shield(b, a, x, 's1', 500);
    shield(b, a, y, 's2', 500);
    expect(internals(b).takeEnemyDamage(foes[0]!, a, 1106 / perRaw, 'physical', 'hit').hpLost).toBeCloseTo(606);
    expect(a.buffs.some((s) => s.def.flags?.includes('shield'))).toBe(false);
  });

  it('Shields run down side by side: 300 DMG takes 300 from each, no HP lost', () => {
    const { b, units, foes } = setup([filler('a'), filler('x')], line(1));
    const [a, x] = units as [UnitState, UnitState];
    const perRaw = internals(b).takeEnemyDamage(foes[0]!, a, 1, 'physical', 'hit').damage;
    shield(b, a, a, 's1', 500);
    shield(b, a, x, 's2', 800);
    expect(internals(b).takeEnemyDamage(foes[0]!, a, 300 / perRaw, 'physical', 'hit').hpLost).toBe(0);
    expect(a.buffs.filter((s) => s.def.flags?.includes('shield')).map((s) => s.data.shield)).toEqual([expect.closeTo(200), expect.closeTo(500)]);
  });

  it('a hit memosprite gives its memomaster the hit Energy (ERR counts), twice when an AoE hits both', () => {
    const { b, units, foes } = setup([member(aglaea, { relicStats: ERR })], line(1, { hitEnergy: 10, attackPattern: { aoe: 1 } }));
    const u = units[0]!;
    use(b, u, 'skill');
    expect(b.memospriteOf(u)).toBeDefined();
    u.energy = 0;
    internals(b).takeTurn(foes[0]!, false);
    expect(u.energy).toBeCloseTo(2 * 10 * 1.2);
  });

  it('a memosprite kill gives its memomaster the 10 kill Energy', () => {
    const { b, units } = setup([member(aglaea, { relicStats: ERR })], line(1));
    const u = units[0]!;
    use(b, u, 'skill');
    const memo = b.memospriteOf(u)!;
    const weak = b.addEnemy({ def: sleepy({ baseStats: { hp: 1, atk: 1, spd: 1 } }), id: 'weak' });
    u.energy = 0;
    b.dealDamage({ source: memo, target: weak, label: 'x', tags: ['memosprite'], element: 'lightning', scaling: 'atk', multiplier: 5 });
    expect(weak.alive).toBe(false);
    expect(u.energy).toBeCloseTo(12);
  });

  it('Entanglement: 1 stack from the Break, +1 for every later hit, also inside the same attack, at most 5', () => {
    const { b, units, foes } = setup([filler('q')], line(1, { toughness: 10, weaknesses: ['quantum'], effectRes: 0 }));
    const [q, e] = [units[0]!, foes[0]!];
    const hit = (toughness = 0, tags: ('basic' | 'additional')[] = ['basic']) =>
      b.dealDamage({ source: q, target: e, label: 'x', tags, element: 'quantum', scaling: 'atk', multiplier: 1, toughness });
    const stacks = () => b.getBuff(e, 'break.entanglement')?.stacks;
    hit(10);
    expect(stacks()).toBe(1);
    hit();
    expect(stacks()).toBe(2);
    hit(0, ['additional']); // not a hit of an attack
    expect(stacks()).toBe(2);
    for (let i = 0; i < 9; i++) hit();
    expect(stacks()).toBe(5);
  });

  it('a hit that empties the Toughness bar and kills is still a Weakness Break and deals its Break DMG as overkill', () => {
    const { b, units, foes } = setup([filler('q')], line(1, { toughness: 10, weaknesses: ['quantum'], baseStats: { hp: 1, atk: 1, spd: 1 } }));
    let breaks = 0;
    let kills = 0;
    const breakDmg: DamageResult[] = [];
    b.on('weaknessBreak', () => breaks++);
    b.on('unitDefeated', () => kills++);
    b.on('damageDealt', ({ result }) => result.request.tags.includes('break') && breakDmg.push(result));
    b.dealDamage({ source: units[0]!, target: foes[0]!, label: 'x', tags: ['basic'], element: 'quantum', scaling: 'atk', multiplier: 1, toughness: 10 });
    expect(foes[0]!.alive).toBe(false);
    expect(breaks).toBe(1);
    expect(breakDmg).toHaveLength(1);
    expect(breakDmg[0]!.damage).toBeGreaterThan(0);
    expect(breakDmg[0]!.hpLost).toBe(0);
    expect(breakDmg[0]!.killed).toBe(false); // the hit itself made the kill
    expect(foes[0]!.hp).toBe(0);
    expect(kills).toBe(1);
  });

  it('a Freeze from a kit advances the enemy by 50% after every lost turn', () => {
    const { b, units, foes } = setup([filler('a')], line(1));
    const e = foes[0]!;
    b.addBuff(e, { id: 'test.freeze', name: 'Freeze', kind: 'debuff', flags: ['skipTurn', 'frozen'], duration: 2 }, { source: units[0]! });
    const av = () => b.timeline.snapshot().find((x) => x.id === e.id)!.inAv;
    for (let lost = 1; lost <= 2; lost++) {
      b.timeline.elapse(av());
      internals(b).takeTurn(e, false);
      expect(av(), `after lost turn ${lost}`).toBeCloseTo(5000); // 10000 / SPD 1, halved
    }
    expect(b.getBuff(e, 'test.freeze')).toBeUndefined();
  });

  it('enemies that respawn together emit one enemiesEntered event', () => {
    const weak = sleepy({ baseStats: { hp: 1, atk: 1, spd: 1 } });
    const { b, units, foes } = setup([filler('a')], [{ def: weak, id: 'w1', respawn: true }, { def: weak, id: 'w2', respawn: true }]);
    const groups: number[] = [];
    b.on('enemiesEntered', ({ units: u }) => groups.push(u.length));
    for (const e of foes) b.dealDamage({ source: units[0]!, target: e, label: 'x', tags: ['basic'], element: 'physical', scaling: 'atk', multiplier: 9 });
    internals(b).resolveQueue();
    expect(groups).toEqual([2]);
  });
});

describe('Technique Toughness (2026-12-22)', () => {
  const bar = { toughness: 100, weaknesses: ['wind', 'lightning'] as EnemyDef['weaknesses'] };

  it('20 Toughness for the first character in the lineup with an attack Technique, 0 for the others', () => {
    expect(setup([member(blade, { technique: true })], line(1, bar)).foes[0]!.toughness).toBe(80);
    expect(setup([member(blade, { technique: true }), member(kafka, { technique: true })], line(1, bar)).foes[0]!.toughness).toBe(80);
  });

  it('needs the Technique toggle and a matching Weakness', () => {
    expect(setup([member(blade), member(kafka, { technique: true })], line(1, bar)).foes[0]!.toughness).toBe(80);
    expect(setup([member(blade), member(kafka)], line(1, bar)).foes[0]!.toughness).toBe(100);
    expect(setup([member(blade, { technique: true })], line(1, { ...bar, weaknesses: ['ice'] })).foes[0]!.toughness).toBe(100);
  });

  it('Acheron and Rappa ignore Weakness; Rappa reduces 30', () => {
    expect(setup([member(acheron, { technique: true })], line(1, { ...bar, weaknesses: ['ice'] })).foes[0]!.toughness).toBe(80);
    expect(setup([member(rappa, { technique: true })], line(1, { ...bar, weaknesses: ['ice'] })).foes[0]!.toughness).toBe(70);
  });
});

describe('Hit splits (2026-12-22)', () => {
  it('splitHits shares multiplier, flat DMG and Toughness, and leaves out hits with share 0', () => {
    const { foes } = setup([filler('a')], line(2));
    const got: [string, number, number, number | undefined][] = [];
    splitHits(
      [
        { target: foes[0]!, multiplier: 2, toughness: 20, split: [0.5, 0.5], opts: { flat: 100 } },
        { target: foes[1]!, multiplier: 1, toughness: 10, split: [0, 1] },
      ],
      (t, m, o) => {
        got.push([t.id, m, o.toughness!, o.flat]);
        return {} as never;
      },
    );
    expect(got).toEqual([['e0', 1, 10, 50], ['e0', 1, 10, 50], ['e1', 1, 10, undefined]]);
  });

  it('per-attack effects still happen once on a multi-hit attack: Moze\'s Prey Charge and Robin\'s Concerto', () => {
    const { b, units, foes } = setup([member(moze), member(robin), member(kafka)], line(1));
    const [mz, rb, kf] = units as [UnitState, UnitState, UnitState];
    use(b, mz, 'skill', foes[0]);
    use(b, rb, 'ult', undefined);
    const n = b.log.length;
    internals(b).performAbility(kf, 'basic', foes[0], 'turn'); // 2 hits
    const since = b.log.slice(n).filter((e): e is DamageLogEntry => e.type === 'damage');
    expect(since.filter((h) => h.sourceUnitId === kf.id && h.tags.includes('basic'))).toHaveLength(2);
    expect(since.filter((h) => h.sourceUnitId === rb.id)).toHaveLength(1);
    expect(since.filter((h) => h.sourceUnitId === mz.id && h.tags.includes('additional'))).toHaveLength(1);
  });

  it('Castorice\'s Basic ATK hits 20% + 80% with its 10 Toughness split the same way', () => {
    const { b, units, foes } = setup([member(castorice), filler('x')], line(1, { toughness: 100, weaknesses: ['quantum'] }));
    use(b, units[0]!, 'basic', foes[0]);
    const base = damage(b, 'Castorice').map((h) => h.breakdown!.base);
    expect(base).toHaveLength(2);
    expect(base[1]! / base[0]!).toBeCloseTo(4);
    expect(foes[0]!.toughness).toBeCloseTo(90);
  });
});

describe('Corrections, round 2 (2026-12-22)', () => {
  it('a lethal Break still reads the enemy: Boothill 1 Pocket Trickshot, Rappa 2 Charge from an Elite and 1 from a normal enemy', () => {
    const charge = (u: UnitState) => u.buffs.find((x) => x.def.name.startsWith('Charge'))?.stacks ?? 0;
    const lethal = (kit: CharacterKit, rank: EnemyDef['rank'], before?: (b: Battle, u: UnitState, e: UnitState) => void) => {
      const { b, units, foes } = setup([member(kit), filler('q')], [...line(1, { rank, toughness: 10, weaknesses: ['quantum'] }), { def: sleepy(), id: 'other' }]);
      const [u, q] = units as [UnitState, UnitState];
      before?.(b, u, foes[0]!);
      b.dealDamage({ source: q, target: foes[0]!, label: 'x', tags: ['basic'], element: 'quantum', scaling: 'atk', multiplier: 0, fixedDamage: 2e9, toughness: 10 });
      expect(foes[0]!.alive).toBe(false);
      return u;
    };
    expect(pocketTrickshot(lethal(boothill, 'elite', (b, u, e) => internals(b).performAbility(u, 'skill', e, 'turn')))).toBe(1);
    expect(charge(lethal(rappa, 'elite'))).toBe(2);
    expect(charge(lethal(rappa, 'normal'))).toBe(1);
  });

  it('Herta\'s Skill: the 2nd hit loses the "50% HP or higher" bonus when the 1st takes the enemy below 50%', () => {
    const boosts = (start: number) => {
      const { b, units, foes } = setup([member(herta, { traces: { a2: false, a4: false, a6: false } })], line(1, { baseStats: { hp: 1e6, atk: 1, spd: 1 } }));
      b.setHp(foes[0]!, start, 'test');
      internals(b).performAbility(units[0]!, 'skill', foes[0], 'turn');
      const m = damage(b, 'Herta').slice(0, 2).map((h) => h.breakdown!.dmgBoostMult);
      return m[0]! - m[1]!;
    };
    expect(boosts(1e6)).toBeCloseTo(0);
    expect(boosts(5e5)).toBeCloseTo(0.2); // exactly 50% before the first hit
  });

  it('Dan Heng\'s Skill: every hit that CRITs tries the Slow', () => {
    const { b, units, foes } = setup([member(danHeng, { relicStats: { critRate: 2 } })], line(1));
    let tries = 0;
    b.on('buffApplied', ({ buff }) => {
      if (buff.def.id === 'danheng.slow') tries++;
    });
    internals(b).performAbility(units[0]!, 'skill', foes[0], 'turn');
    expect(tries).toBe(4);
    expect(b.getBuff(foes[0]!, 'danheng.slow')!.stacks).toBe(1);
  });

  it('Dan Heng E1: the hit that takes the enemy below 50% HP still has its +12% CRIT Rate for the Slow, the next ones do not', () => {
    const { b, units, foes } = setup([member(danHeng, { eidolon: 1, relicStats: { critRate: -1 } })], line(1, { baseStats: { hp: 1e6, atk: 1, spd: 1 } }));
    b.setHp(foes[0]!, 5e5, 'test');
    const rates: number[] = [];
    const get = b.getStat.bind(b);
    b.getStat = (u, stat, hit, o) => {
      const v = get(u, stat, hit, o);
      // The kit asks with no request running; the engine's own reads happen inside the hit.
      if (u === units[0] && stat === 'critRate' && hit && !(b as unknown as { currentRequest?: unknown }).currentRequest) rates.push(v);
      return v;
    };
    internals(b).performAbility(units[0]!, 'skill', foes[0], 'turn');
    expect(rates).toHaveLength(4);
    expect(rates.map((r) => r - rates[3]!)).toEqual([expect.closeTo(0.12), 0, 0, 0]);
  });

  it('a lethal Break keeps the other effects: Ruan Mei E4, Boothill E2, and Boothill E6 still hits the neighbours', () => {
    const { b, units, foes } = setup(
      [member(boothill, { eidolon: 6 }), member(ruanmei, { eidolon: 4 })],
      line(3, { toughness: 20, weaknesses: ['physical'] }),
    );
    const [bh, rm] = units as [UnitState, UnitState];
    internals(b).performAbility(bh, 'skill', foes[1], 'turn');
    // One HP and one hit's worth of Toughness left: the first of the 6 hits Breaks and kills.
    foes[1]!.hp = 1;
    foes[1]!.toughness = 0.01;
    const [sp, be, rmBe] = [b.sp, b.getStat(bh, 'breakEffect'), b.getStat(rm, 'breakEffect')];
    internals(b).performAbility(bh, 'enhancedBasic', foes[1], 'turn');
    expect(foes[1]!.alive).toBe(false);
    expect(damage(b, 'Boothill Five Peas in a Pod')).toHaveLength(0);
    expect(damage(b, "Boothill Crowbar Hotel's Raccoon").map((h) => h.targetId).sort()).toEqual(['e0', 'e2']);
    expect(b.sp).toBe(sp + 1);
    expect(b.getStat(bh, 'breakEffect') - be).toBeCloseTo(0.3);
    expect(b.getStat(rm, 'breakEffect') - rmBe).toBeCloseTo(1);
  });

  it('March 7th (The Hunt): the Shifu effect is once per Basic ATK but once per hit of the Enhanced Basic ATK', () => {
    const { b, units, foes } = setup([member(march7thHunt), member(blade)], line(1));
    const [m, s] = units as [UnitState, UnitState];
    use(b, m, 'skill', s);
    const extra = () => damage(b, 'Shifu Additional DMG').length;
    internals(b).performAbility(m, 'basic', foes[0], 'turn');
    expect(extra()).toBe(1);
    internals(b).performAbility(m, 'enhancedBasic', foes[0], 'turn');
    expect(extra() - 1).toBe(damage(b, 'Brows Be Smitten').length);
    expect(extra() - 1).toBeGreaterThanOrEqual(3);
  });

  it('Welt: the Talent answers every bounce of the Skill, E1 once per enemy', () => {
    const { b, units, foes } = setup([member(welt, { eidolon: 1, traces: { a2: false, a4: false, a6: false } })], line(1));
    use(b, units[0]!, 'ult', foes[0]);
    const n = [damage(b, 'Time Distortion').length, damage(b, 'Legacy of Honor').length];
    internals(b).performAbility(units[0]!, 'skill', foes[0], 'turn');
    expect(damage(b, 'Time Distortion').length - n[0]!).toBe(5);
    expect(damage(b, 'Legacy of Honor').length - n[1]!).toBe(1);
  });

  it('Yunli\'s Cull: the adjacent hit lands with the last Blast hit, before every bounce', () => {
    const { b } = setup([member(yunli, { technique: true })], line(2));
    internals(b).resolveQueue();
    const cull = damage(b, 'Yunli Intuit: Cull').map((h) => h.breakdown!.base);
    expect(cull).toHaveLength(8 + 1 + 6);
    const atk = cull[0]! / (2.2 * 0.12);
    expect(cull.slice(0, 9).map((x) => x / atk)).toEqual([...Array(7).fill(expect.closeTo(2.2 * 0.12)), expect.closeTo(2.2 * 0.16), expect.closeTo(1.1)]);
    for (const x of cull.slice(9)) expect(x / atk).toBeCloseTo(0.72);
  });

  it('per-attack effects stay out of the hit loop: Tribbie\'s Zone and Jiaoqiu\'s Talent once per multi-hit attack', () => {
    const { b, units, foes } = setup([member(tribbie), member(jiaoqiu), member(kafka)], line(1));
    const [tr, jq, kf] = units as [UnitState, UnitState, UnitState];
    use(b, tr, 'ult', foes[0]);
    const zone = () => b.log.filter((e): e is DamageLogEntry => e.type === 'damage' && e.sourceUnitId === tr.id && e.tags.includes('additional')).length;
    const n = zone();
    internals(b).performAbility(kf, 'skill', foes[0], 'turn'); // 3 hits
    expect(b.log.filter((e) => e.type === 'damage' && e.sourceUnitId === kf.id && e.tags.includes('skill'))).toHaveLength(3);
    expect(zone() - n).toBe(1);
    internals(b).performAbility(jq, 'basic', foes[0], 'turn');
    expect(ashenRoast(foes[0]!)).toBe(1);
  });
});

describe('Kit rulings (2026-12-22)', () => {
  it('Robin\'s wave Energy and Sparkle\'s 20 Technique Energy are raised by ERR; Bailu\'s E1 8 Energy is not', () => {
    const gained = (kit: CharacterKit) => {
      const at = (technique: boolean) => setup([member(kit, { technique, relicStats: ERR })], line(1)).units[0]!.energy;
      return at(true) - at(false);
    };
    expect(gained(robin)).toBeCloseTo(6);
    expect(gained(sparkle)).toBeCloseTo(24);
    const { b, units } = setup([member(bailu, { eidolon: 1 }), filler('a', { relicStats: ERR })], line(1));
    const a = units[1]!;
    use(b, units[0]!, 'ult');
    a.hp = b.maxHp(a);
    a.energy = 0;
    const inv = a.buffs.find((x) => x.def.name === 'Invigoration')!;
    (b as unknown as { dropBuff(u: UnitState, id: string, why: string): void }).dropBuff(a, inv.def.id, 'expired');
    expect(a.energy).toBeCloseTo(8);
  });

  it('Hook: the Technique Burn and the Skill Burn are two debuffs on the same enemy', () => {
    const { b, units, foes } = setup([member(hook, { technique: true, relicStats: { effectHitRate: 5 } })], line(1));
    use(b, units[0]!, 'skill', foes[0]);
    const burns = foes[0]!.buffs.filter((x) => x.def.flags?.includes('burn'));
    expect(burns.map((x) => [x.def.dot!.multiplier, x.remaining])).toEqual([[expect.closeTo(0.5), 3], [expect.closeTo(0.65), 2]]);
  });

  it('Tingyun: the Benediction cap follows her own ATK buffs but not Robin\'s Concerto', () => {
    const { b, units } = setup([member(tingyun), member(robin), filler('a')], line(1));
    const [ty, rb, a] = units as [UnitState, UnitState, UnitState];
    // A very high base ATK, so the 25% cap decides.
    use(b, ty, 'skill', a);
    const own = () => b.getStat(a, 'atkFlat', undefined, { excludeConversion: true });
    b.addBuff(a, { id: 'test.bigBase', name: 'x', kind: 'buff' }, { source: a });
    const ben = a.buffs.find((x) => x.def.name === 'Benediction')!;
    ben.data.baseAtk = 1;
    const before = own();
    const cap = 0.25 * totalWithoutConversions(b, ty, 'atk');
    use(b, rb, 'ult');
    expect(b.total(ty, 'atk')).toBeGreaterThan(4 * cap + 100); // Concerto is on her
    expect(own()).toBeCloseTo(before);
    expect(totalWithoutConversions(b, ty, 'atk')).toBeCloseTo(4 * cap);
  });

  it('Hyacine: Little Ica can fall to 0 HP: from an enemy hit or its own 4% cost, after the heal; Hyacine advances 30%', () => {
    const start = () => {
      const s = setup([member(hyacine), filler('a')], line(1));
      const [h, a] = s.units as [UnitState, UnitState];
      use(s.b, h, 'ult');
      const ica = icaOf(createKitContext(s.b, h, hyacine, build('hyacine'), () => undefined))!;
      const left = () => s.b.timeline.snapshot().find((x) => x.id === h.id)!.inAv;
      return { ...s, h, a, ica, left };
    };
    // Enemy hit.
    const one = start();
    const before = one.left();
    internals(one.b).takeEnemyDamage(one.foes[0]!, one.ica, 1e9, 'physical', 'hit');
    expect(one.ica.alive).toBe(false);
    expect(before - one.left()).toBeCloseTo(0.3 * (10000 / one.b.total(one.h, 'spd')));
    expect(one.b.getBuff(one.h, AFTER_RAIN)).toBeDefined();

    // Its own cost, without After Rain: the ally is healed first, then Little Ica leaves.
    const two = start();
    two.b.removeBuff(two.h, AFTER_RAIN);
    two.ica.hp = 1;
    two.a.hp = 100;
    const tally = healTally(two.h);
    internals(two.b).takeEnemyDamage(two.foes[0]!, two.a, 10, 'physical', 'hit');
    internals(two.b).takeTurn(two.a, false);
    expect(two.a.hp).toBeGreaterThan(100);
    expect(healTally(two.h)).toBeGreaterThan(tally);
    expect(two.ica.alive).toBe(false);
  });

  it('Acheron: Silver Wolf\'s E2 on enemies that join later gives 1 Slashed Dream per group', () => {
    const weak = sleepy({ baseStats: { hp: 1, atk: 1, spd: 1 } });
    const gain = (eidolon: 0 | 2) => {
      const { b, units, foes } = setup([member(acheron), member(silverWolf, { eidolon }), filler('a')], [...line(1), { def: weak, id: 'w1', respawn: true }, { def: weak, id: 'w2', respawn: true }]);
      const ac = units[0]!;
      ac.resources[acheron.ultResource.key] = 0;
      for (const e of foes.slice(1)) b.dealDamage({ source: units[2]!, target: e, label: 'x', tags: ['basic'], element: 'physical', scaling: 'atk', multiplier: 9 });
      internals(b).resolveQueue();
      expect(b.enemies(ac)).toHaveLength(3);
      return ac.resources[acheron.ultResource.key];
    };
    expect(gain(0)).toBe(0);
    expect(gain(2)).toBe(1);
  });

  it('Acheron: E2 breaks Crimson Knot ties at random', () => {
    const picked = new Set<string>();
    const { b, units, foes } = setup([member(acheron, { eidolon: 2, traces: { a2: false, a4: false, a6: false } })], line(3));
    for (let i = 0; i < 30; i++) {
      for (const e of foes) e.buffs = [];
      units[0]!.resources[acheron.ultResource.key] = 0;
      internals(b).emit('turnStart', { unit: units[0]! });
      picked.add(foes.find((e) => knots(e) > 0)!.id);
    }
    expect([...picked].sort()).toEqual(['e0', 'e1', 'e2']);
  });

  it('Yukong A6: a memosprite\'s action gives 2 Energy too', () => {
    const { b, units } = setup([member(yukong), member(aglaea)], line(1));
    const [yk, ag] = units as [UnitState, UnitState];
    use(b, ag, 'skill');
    use(b, yk, 'skill');
    yk.energy = 0;
    internals(b).takeTurn(b.memospriteOf(ag)!, false);
    expect(yk.energy).toBeCloseTo(2);
  });

  it('the Boss Dummy is the Training Dummy with 40% Effect RES and 200 Toughness', () => {
    expect(bossDummy).toMatchObject({ rank: 'boss', level: 95, effectRes: 0.4, toughness: 200 });
    expect(bossDummy.baseStats).toEqual(trainingDummy.baseStats);
  });

  it("Fu Xuan's Matrix reaches memosprites, also one summoned while it is up", () => {
    const { b, units, foes } = setup([member(fuxuan), member(aglaea)], line(1));
    const [fx, ag] = units as [UnitState, UnitState];
    use(b, fx, 'skill');
    expect(b.memospriteOf(ag)).toBeUndefined();
    use(b, ag, 'skill');
    const gm = b.memospriteOf(ag)!;
    const knowledge = (u: UnitState) => u.buffs.find((x) => x.def.id === 'fuxuan.knowledge');
    expect(knowledge(gm)?.data.hpFlat).toBeCloseTo(Number(knowledge(fx)!.data.hpFlat));
    // 65% of a hit on Garmentmaker goes to Fu Xuan.
    const hit = internals(b).enemyHitAlly(foes[0]!, gm, 1, 'physical');
    expect(hit.distributed?.to.id).toBe(fx.id);
    b.removeBuff(fx, 'fuxuan.matrix');
    expect(knowledge(gm)).toBeUndefined();
  });

  it("Fu Xuan's Matrix: a memosprite summoned into it gets CRIT Rate, E1 CRIT DMG and gives her E4 Energy", () => {
    const { b, units, foes } = setup([member(fuxuan, { eidolon: 4 }), member(aglaea)], line(1));
    const [fx, ag] = units as [UnitState, UnitState];
    use(b, fx, 'skill');
    use(b, ag, 'skill');
    const gm = b.memospriteOf(ag)!;
    const stats = () => [b.maxHp(gm), b.getStat(gm, 'critRate'), b.getStat(gm, 'critDmg')] as [number, number, number];
    const [hp, cr, cd] = stats();
    fx.energy = 0;
    internals(b).emit('attacked', { attacker: foes[0]!, target: gm, damage: 1, hpLost: 1, wouldKill: false });
    expect(fx.energy).toBeCloseTo(5);
    b.removeBuff(fx, 'fuxuan.matrix');
    const [hp0, cr0, cd0] = stats();
    expect(hp).toBeGreaterThan(hp0);
    expect(cr - cr0).toBeCloseTo(0.132); // Skill Lv12 with E3
    expect(cd - cd0).toBeCloseTo(0.3);
  });

  it("Fu Xuan's Matrix and Netherwing: enemy DMG is shared, HP costs and Mooncocoon are not, Max HP stays 34,000", () => {
    const { b, units, foes } = setup([member(fuxuan, { eidolon: 1 }), member(castorice), filler('x')], line(1));
    const [fx, ca, x] = units as [UnitState, UnitState, UnitState];
    use(b, fx, 'skill');
    use(b, ca, 'ult');
    const nw = b.memospriteOf(ca)!;
    expect(nw.buffs.some((u) => u.def.id === 'fuxuan.knowledge')).toBe(true);
    expect([b.maxHp(nw), nw.hp]).toEqual([34000, 34000]);
    const critDmg = b.getStat(nw, 'critDmg');
    // A hit: 65% to Fu Xuan.
    expect(internals(b).enemyHitAlly(foes[0]!, nw, 1, 'physical').distributed?.to.id).toBe(fx.id);
    // Its own cost, and what it takes over for an ally at 1 HP: all of it stays on Netherwing.
    nw.hp = 34000;
    const hp = fx.hp;
    b.consumeHp(nw, 8500, 'Breath', nw, { canDeplete: true });
    expect([nw.hp, fx.hp]).toEqual([25500, hp]);
    x.hp = 1;
    b.consumeHp(x, 101, 'cost');
    expect([nw.hp, fx.hp]).toEqual([25500 - 5 * 101, hp]);
    b.removeBuff(fx, 'fuxuan.matrix');
    expect(critDmg - b.getStat(nw, 'critDmg')).toBeCloseTo(0.3);
  });

  it("After Rain does not raise Netherwing's fixed Max HP either, Castorice's it does", () => {
    const { b, units } = setup([member(hyacine), member(castorice)], line(1));
    const [hy, ca] = units as [UnitState, UnitState];
    use(b, ca, 'ult');
    const before = b.maxHp(ca);
    use(b, hy, 'ult');
    expect(b.maxHp(ca)).toBeGreaterThan(before);
    expect(b.maxHp(b.memospriteOf(ca)!)).toBe(34000);
  });

  it("only Netherwing's Max HP is fixed: Garmentmaker, Mem and Little Ica get every Max HP buff", () => {
    /** Max HP a memosprite gains from one buff, given to it while it is on the field at full HP. */
    const gained = (owner: CharacterKit, summon: string, source: CharacterKit, slot: string, buffId: string) => {
      const { b, units } = setup([member(source), ...(owner === source ? [] : [member(owner)])], line(1));
      const from = units[0]!;
      const own = units[units.length - 1]!;
      internals(b).performAbility(own, summon, undefined, 'turn');
      const memo = b.memospriteOf(own)!;
      memo.hp = b.maxHp(memo);
      const before = b.maxHp(memo);
      internals(b).performAbility(from, slot, memo, 'turn');
      // The buff really is there (After Rain is an aura that sits on Hyacine).
      expect(b.getBuff(source === hyacine ? from : memo, buffId), `${memo.name}, ${source.name}`).toBeDefined();
      return b.maxHp(memo) - before;
    };
    const buffs: [CharacterKit, string, string][] = [[fuxuan, 'skill', 'fuxuan.knowledge'], [lynx, 'skill', 'lynx.survivalResponse'], [bailu, 'skill', 'bailu.a2'], [hyacine, 'ult', AFTER_RAIN]];
    for (const [source, slot, id] of buffs) {
      expect(gained(aglaea, 'skill', source, slot, id), `Garmentmaker, ${source.name}`).toBeGreaterThan(0);
      expect(gained(trailblazerRemembrance, 'skill', source, slot, id), `Mem, ${source.name}`).toBeGreaterThan(0);
      expect(gained(hyacine, 'skill', source, slot, id), `Little Ica, ${source.name}`).toBeGreaterThan(0);
      expect(gained(castorice, 'ult', source, slot, id), `Netherwing, ${source.name}`).toBe(0);
    }
  });

  it("Hyacine's Technique raises Garmentmaker's Max HP, not Netherwing's", () => {
    for (const [owner, fixed] of [[aglaea, false], [castorice, true]] as const) {
      const { b, units } = setup([member(owner, { technique: true }), member(hyacine, { technique: true })], line(1));
      const memo = b.memospriteOf(units[0]!)!;
      const buff = memo.buffs.find((x) => x.def.id === TECHNIQUE_HP);
      expect(buff, owner.name).toBeDefined();
      const withBuff = b.maxHp(memo);
      b.removeBuff(memo, buff!.def.id);
      if (fixed) expect([withBuff, b.maxHp(memo)]).toEqual([34000, 34000]);
      else expect(withBuff).toBeGreaterThan(b.maxHp(memo));
    }
  });

  it('She Already Shut Her Eyes gives memosprites their lost HP back at the start of a wave too', () => {
    const kit = member(fuxuan, { lightCone: { id: 'she-already-shut-her-eyes', superimposition: 1 } });
    const { b, units } = setup([{ ...kit, lightCone: LIGHT_CONES['she-already-shut-her-eyes'] }, member(aglaea)], line(1));
    const ag = units[1]!;
    use(b, ag, 'skill');
    const gm = b.memospriteOf(ag)!;
    gm.hp = b.maxHp(gm) - 1000;
    internals(b).emit('waveStart', { wave: 2 });
    expect(b.maxHp(gm) - gm.hp).toBeCloseTo(200); // 80% of the 1,000 lost
  });

  it("Clara's Skill deals the 4 Mark of Counter hits before the base hit, without Toughness", () => {
    const { b, units, foes } = setup([member(clara)], line(1, { weaknesses: ['physical'] }));
    const e = foes[0]!;
    b.addBuff(e, { id: 'clara.markOfCounter', name: 'Mark of Counter', kind: 'debuff' }, { source: units[0]! });
    const before = e.toughness;
    use(b, units[0]!, 'skill', e);
    const hits = damage(b, 'Clara').map((h) => h.damage);
    expect(hits).toHaveLength(5);
    expect(hits[0]).toBeCloseTo(hits[4]! / 4);
    expect(before - e.toughness).toBeCloseTo(10);
  });

  it('every character says how auto-play uses it, in meta.notes or (unconfirmed) in meta.guesses', () => {
    for (const k of Object.values(CHARACTERS)) expect([...(k.meta.notes ?? []), ...(k.meta.guesses ?? [])].some((n) => /polic|auto-?play|re-casts/i.test(n)), k.id).toBe(true);
  });

  it('every "Confirmed by lee" line sits in meta.notes, not in meta.guesses', () => {
    for (const k of [CHARACTERS, LIGHT_CONES, RELIC_SETS, PLANAR_SETS, ENEMIES].flatMap((r): { id: string; meta: KitMeta }[] => Object.values(r))) expect((k.meta.guesses ?? []).filter((g) => /confirmed by lee/i.test(g)), k.id).toEqual([]);
  });
});

describe('Memosprites are ally targets (lee 2026-12-22)', () => {
  /** `kit` (with its options) next to Aglaea with Garmentmaker on the field. `heals` fills up from here on. */
  const withGm = (kit: TeamMemberInput, enemies = line(1)) => {
    const { b, units, foes } = setup([kit, member(aglaea)], enemies);
    const [me, ag] = units as [UnitState, UnitState];
    use(b, ag, 'skill');
    const gm = b.memospriteOf(ag)!;
    const heals: { to: string; amount: number; label: string }[] = [];
    b.on('healed', ({ target, amount, label }) => heals.push({ to: target.id, amount, label }));
    return { b, me, ag, gm, foes, heals };
  };
  const healedBy = (heals: { to: string; label: string }[], label: string) => heals.filter((h) => h.label.includes(label)).map((h) => h.to);

  it("Huohuo: a memosprite's real turn sets off the Talent, dispels, and gives her A6 Energy", () => {
    const { b, me, gm, heals } = withGm(member(huohuo));
    use(b, me, 'skill');
    b.addBuff(gm, { id: 'x', name: 'x', kind: 'debuff', duration: 9 }, { source: gm });
    me.data.huohuoUses = 6;
    me.energy = 0;
    heals.length = 0;
    internals(b).emit('turnStart', { unit: gm });
    const healed = healedBy(heals, 'Ethereal Metaflow');
    expect(healed).toContain(gm.id);
    expect(me.data.huohuoUses).toBe(5);
    expect(me.energy).toBeCloseTo(healed.length);
  });

  it('Huohuo: a memosprite can be the lowest-HP ally of the Talent', () => {
    const { b, me, ag, gm, heals } = withGm(member(huohuo));
    use(b, me, 'skill');
    gm.hp = b.maxHp(gm) * 0.8; // the lowest, but above the 50% line
    heals.length = 0;
    internals(b).emit('turnStart', { unit: ag });
    expect(healedBy(heals, 'Ethereal Metaflow')).toEqual([ag.id, gm.id]);
  });

  it('Night of Fright: heals the lowest-HP memosprite for 10% of its own Max HP and gives it the ATK stack', () => {
    const kit = member(huohuo, { lightCone: { id: 'night-of-fright', superimposition: 1 } });
    const { b, me, gm, heals } = withGm({ ...kit, lightCone: LIGHT_CONES['night-of-fright'] });
    gm.hp = b.maxHp(gm) * 0.3;
    use(b, me, 'ult');
    const heal = heals.find((h) => h.label === 'Night of Fright')!;
    expect(heal.to).toBe(gm.id);
    expect(heal.amount).toBeCloseTo(0.1 * b.maxHp(gm));
    expect(gm.buffs.some((x) => x.def.id === 'lc.nightOfFright')).toBe(true);
  });

  it('Lingsha: E4 can heal a memosprite, A6 looks at characters only', () => {
    const { b, me, ag, gm, heals } = withGm(member(lingsha, { eidolon: 4 }));
    use(b, me, 'skill');
    const echo = () => me.buffs.some((x) => x.def.id === 'lingsha.embersEcho');
    // Garmentmaker drops low and pays HP: nothing. It pays HP while a character is low: still nothing.
    gm.hp = 100;
    b.consumeHp(gm, 10, 'test');
    ag.hp = b.maxHp(ag) * 0.5;
    b.consumeHp(gm, 10, 'test');
    expect(echo()).toBe(false);
    // A healthy character pays HP while only the memosprite is low: nothing either.
    ag.hp = b.maxHp(ag);
    b.consumeHp(ag, 10, 'test');
    expect(echo()).toBe(false);
    ag.hp = b.maxHp(ag) * 0.5;
    gm.hp = 1;
    b.consumeHp(ag, 10, 'test');
    expect(echo()).toBe(true);
    internals(b).resolveQueue();
    expect(healedBy(heals, 'Redolence')).toEqual([gm.id]);
  });

  it('Gallagher: a memosprite heals itself, and each half of a joint attack heals its own unit', () => {
    const { b, me, ag, gm, foes, heals } = withGm(member(gallagher));
    use(b, me, 'ult');
    heals.length = 0;
    internals(b).takeTurn(gm, false);
    expect(healedBy(heals, 'Tipsy Tussle')).toEqual([gm.id]);
    use(b, ag, 'ult');
    heals.length = 0;
    use(b, ag, 'enhancedBasic', foes[0]!);
    expect(healedBy(heals, 'Tipsy Tussle')).toEqual([ag.id, gm.id]);
  });

  it("Gallagher: the Remembrance Trailblazer's Ultimate heals Mem, who is the only attacker", () => {
    const { b, units, heals } = (() => {
      const r = setup([member(gallagher), member(trailblazerRemembrance)], line(1));
      const list: { to: string; label: string }[] = [];
      r.b.on('healed', ({ target, label }) => list.push({ to: target.id, label }));
      return { ...r, heals: list };
    })();
    const [gl, tb] = units as [UnitState, UnitState];
    use(b, tb, 'skill');
    use(b, gl, 'ult');
    heals.length = 0;
    use(b, tb, 'ult');
    expect(healedBy(heals, 'Tipsy Tussle')).toEqual([b.memospriteOf(tb)!.id]);
  });

  it('Aventurine: a hit that breaks a memosprite\'s Fortified Wager gives 1 Blind Bet, and E6 counts it', () => {
    const { b, me, ag, gm } = withGm(member(aventurine, { eidolon: 6 }));
    use(b, me, 'skill');
    const dmg = () => b.getStat(me, 'dmgBoost');
    const both = dmg();
    b.removeBuff(gm, 'aventurine.fortifiedWager');
    expect(both - dmg()).toBeCloseTo(0.5);
    use(b, me, 'skill');
    me.data.aventurineBB = 0;
    const foe = b.enemies(ag)[0]!;
    internals(b).emit('enemyAction', { unit: foe, extra: false });
    b.removeBuff(gm, 'aventurine.fortifiedWager');
    internals(b).emit('attacked', { attacker: foe, target: gm, damage: 1, hpLost: 1, wouldKill: false });
    expect(me.data.aventurineBB).toBe(1);
  });

  it('Aventurine A6: the extra Shield goes to a memosprite that has the lowest one', () => {
    const { b, me, ag, gm } = withGm(member(aventurine));
    const shield = (u: UnitState) => u.buffs.find((x) => x.def.id === 'aventurine.fortifiedWager')?.data.shield ?? 0;
    b.removeBuff(gm, 'aventurine.fortifiedWager');
    const before = shield(ag);
    me.data.aventurineBB = 6;
    const foe = b.enemies(ag)[0]!;
    internals(b).emit('enemyAction', { unit: foe, extra: false });
    internals(b).emit('attacked', { attacker: foe, target: ag, damage: 1, hpLost: 1, wouldKill: false });
    internals(b).resolveQueue();
    expect(shield(ag) - before).toBeGreaterThan(0);
    expect(shield(gm)).toBeCloseTo(2 * (shield(ag) - before));
  });

  it('Jingliu: drains memosprites, and their HP costs and hits count for Moonlight', () => {
    const { b, me, gm, foes } = withGm(member(jingliu));
    use(b, me, 'skill', foes[0]!);
    use(b, me, 'skill', foes[0]!);
    const moon = () => me.buffs.find((x) => x.def.id === 'jingliu.moonlight')?.stacks ?? 0;
    me.energy = 0; // no Ultimate right after, it drains too
    const hp = gm.hp;
    use(b, me, 'enhancedSkill', foes[0]!);
    expect(hp - gm.hp).toBeCloseTo(0.05 * b.maxHp(gm));
    expect(moon()).toBe(2); // Aglaea and Garmentmaker
    internals(b).emit('attacked', { attacker: foes[0]!, target: gm, damage: 1, hpLost: 1, wouldKill: false });
    expect(moon()).toBe(3);
  });

  it("Yukong: a memosprite's real turn uses up a Bowstrings stack, its extra turn does not", () => {
    const { b, me, gm } = withGm(member(yukong));
    use(b, me, 'skill');
    const stacks = () => me.buffs.find((x) => x.def.id === 'yukong.roaringBowstrings')?.stacks ?? 0;
    expect(stacks()).toBe(2);
    internals(b).takeTurn(gm, true);
    expect(stacks()).toBe(2);
    internals(b).takeTurn(gm, false);
    expect(stacks()).toBe(1);
  });

  it("Luocha: a joint attack sets off the Zone twice, the full heal for each attacker and A4 for everyone else", () => {
    const { b, me, ag, gm, foes, heals } = withGm(member(luocha));
    use(b, me, 'skill', ag);
    use(b, me, 'skill', ag); // 2 Abyss Flower: the Zone opens
    use(b, ag, 'ult');
    heals.length = 0;
    use(b, ag, 'enhancedBasic', foes[0]!);
    expect(healedBy(heals, 'Cycle of Life')).toEqual([ag.id, gm.id]);
    expect(healedBy(heals, 'Sanctified')).toEqual([me.id, gm.id, me.id, ag.id]);
  });

  it('Jingliu: HP Netherwing loses for allies at 1 HP counts once per attack, next to the allies that were hit', () => {
    const foe = { hp: 1e9, atk: 1000, spd: 1 };
    const { b, units, foes } = setup([member(jingliu), member(castorice), filler('x')], [
      { def: sleepy({ attackPattern: { aoe: 1 }, baseStats: foe }), id: 'aoe' },
      { def: sleepy({ attackPattern: { single: 1 }, baseStats: foe }), id: 'single' },
    ]);
    const [jl, ca, x] = units as [UnitState, UnitState, UnitState];
    use(b, ca, 'ult');
    const nw = b.memospriteOf(ca)!;
    const count = () => Number(jl.data.jlCount ?? 0);
    /** How much the 20-count moved, and the HP Netherwing lost, while `fn` ran with both allies at 1 HP. */
    const during = (fn: () => void) => {
      for (const u of [ca, x]) u.hp = 1;
      nw.hp = b.maxHp(nw);
      const [n, hp] = [count(), nw.hp];
      fn();
      return { counts: count() - n, lost: hp - nw.hp };
    };
    // An AoE hits all 4 units; Netherwing also covers two allies at 1 HP, which adds nothing more in the same attack.
    expect(during(() => internals(b).enemyAct(foes[0]!, false)).counts).toBe(4);
    // One ally at 1 HP is hit: that ally and Netherwing.
    b.addBuff(foes[1]!, { id: 'taunt', name: 'Taunt', kind: 'debuff', flags: ['taunt'] }, { source: x });
    const single = during(() => internals(b).enemyAct(foes[1]!, false));
    expect(single.counts).toBe(2);
    expect(single.lost).toBeGreaterThan(0);
    // Her own drain: the two allies at 1 HP lose nothing; Netherwing (its own 5% and what it covers) counts once.
    use(b, jl, 'skill', foes[0]!);
    use(b, jl, 'skill', foes[0]!);
    jl.energy = 0;
    const drain = during(() => use(b, jl, 'enhancedSkill', foes[0]!));
    expect(drain.lost).toBeGreaterThan(0.05 * b.maxHp(nw));
    expect(drain.counts).toBe(1);
  });

  it("Yukong: Netherwing leaving during its own turn uses up no Bowstrings stack, a finished turn does", () => {
    const { b, units } = setup([member(yukong), member(castorice)], line(1));
    const [yk, ca] = units as [UnitState, UnitState];
    use(b, ca, 'ult');
    const nw = b.memospriteOf(ca)!;
    use(b, yk, 'skill');
    const stacks = () => yk.buffs.find((x) => x.def.id === 'yukong.roaringBowstrings')?.stacks ?? 0;
    internals(b).takeTurn(nw, false);
    expect([nw.alive, stacks()]).toEqual([true, 1]);
    use(b, yk, 'skill');
    internals(b).takeTurn(nw, false);
    use(b, yk, 'skill');
    internals(b).takeTurn(nw, false); // its 3rd turn ends in Wings Sweep the Ruins
    expect([nw.alive, stacks()]).toEqual([false, 2]);
  });

  it.each([huohuo, gallagher, lynx, luocha])('auto-play: $name heals a memosprite only below 60% HP', (kit) => {
    const { b, me, ag, gm } = withGm(member(kit));
    use(b, me, 'skill', ag);
    if (kit === luocha) use(b, me, 'skill', ag); // Zone up, automatic heal used
    if (kit === luocha) b.addBuff(me, { id: 'luocha.autoCooldown', name: 'cd', kind: 'neutral', duration: 2 }, { source: me });
    b.gainSP(5, me);
    const choose = () => kit.policy!.chooseAction(internals(b).meta(me).ctx);
    gm.hp = b.maxHp(gm) * 0.61;
    expect(choose().slot).toBe('basic');
    gm.hp = b.maxHp(gm) * 0.59;
    expect(choose()).toMatchObject({ slot: 'skill', target: { id: gm.id } });
    // A character at 50% or lower that is worse off goes first.
    ag.hp = b.maxHp(ag) * 0.4;
    expect(choose()).toMatchObject({ slot: 'skill', target: { id: ag.id } });
  });
});
