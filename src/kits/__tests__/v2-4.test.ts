/**
 * HSR 2.4 content: Yunli, Jiaoqiu, March 7th (The Hunt), the three 2.4 light cones (Dance at Sunset,
 * Those Many Springs, Poised to Bloom) and the two engine additions they needed (api.turnOrder,
 * api.usedTechnique). 2.4 added no relic sets.
 */
import { describe, expect, it } from 'vitest';
import { valueAt } from '../../core/scaling';
import type { CharacterBuild, CharacterKit, DamageRequest, EnemyDef, Path, UnitState } from '../../core/types';
import { Battle } from '../../engine/battle';
import type { TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { bronya } from '../characters/bronya';
import { ashenRoast, jiaoqiu, zoneActive } from '../characters/jiaoqiu';
import { m7hCharge, m7hEnhanced, march7thHunt, shifuOf } from '../characters/march7th-hunt';
import { pela } from '../characters/pela';
import { V2_4_CHARACTERS } from '../characters/v2-4';
import { inParry, yunli } from '../characters/yunli';
import { hasStatus } from '../helpers';
import { CHARACTERS, PLANAR_SETS, RELIC_SETS } from '../index';
import { ALL_LIGHT_CONES, LIGHT_CONES } from '../lightcones';

const NO_TRACES = { a2: false, a4: false, a6: false };
const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), technique: false, ...extra });
const bigDummy = (o: Partial<EnemyDef> = {}) => dummyEnemy({ id: 'dummy', rank: 'elite', baseStats: { hp: 1e9, atk: 500, spd: 100 }, ...o });
const sleepy = (o: Partial<EnemyDef> = {}) => bigDummy({ baseStats: { hp: 1e9, atk: 500, spd: 1 }, ...o });
type Internals = { castQueuedUlt(u: UnitState): void; resolveQueue(): void; takeTurn(u: UnitState, extra: boolean): void; performAbility(u: UnitState, slot: string, t: UnitState | undefined, kind: string): void };
const internals = (b: Battle) => b as unknown as Internals;
const castUlt = (b: Battle, u: UnitState) => {
  u.energy = b.maxEnergy(u);
  internals(b).castQueuedUlt(u);
  u.energy = 0;
};
/**
 * Run `fn` without any Ultimate being pressed on the way: every ally's Energy is set aside (0) while it
 * runs, and whatever Energy they gained is added back afterwards.
 */
const noUlts = (b: Battle, fn: () => void) => {
  const allies = b.units.filter((u) => u.side === 'ally' && u.kind === 'character');
  const kept = allies.map((u) => u.energy);
  for (const u of allies) u.energy = 0;
  fn();
  allies.forEach((u, i) => (u.energy = Math.min(b.maxEnergy(u), kept[i]! + u.energy)));
};
/** Give `u` a real turn right now (its own choice of action), then play whatever it queued. */
const turn = (b: Battle, u: UnitState) =>
  noUlts(b, () => {
    internals(b).takeTurn(u, false);
    internals(b).resolveQueue();
  });
const use = (b: Battle, u: UnitState, slot: string, target?: UnitState) =>
  noUlts(b, () => {
    internals(b).performAbility(u, slot, target, 'turn');
    internals(b).resolveQueue();
  });
const fillerKit = (id: string, o: { spd?: number; path?: Path } = {}): CharacterKit => ({
  ...simpleKit({ id, spd: o.spd ?? 1, path: o.path }),
  policy: { chooseAction: () => ({ slot: 'basic' as const }), wantsUlt: () => false },
});
const filler = (id: string, o: { spd?: number; path?: Path } = {}, extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: fillerKit(id, o), build: build(id, extra) });

function setup(team: TeamMemberInput[], enemies: { def: EnemyDef; id?: string }[], seed?: number): { b: Battle; units: UnitState[]; foes: UnitState[] } {
  const b = new Battle({ maxAv: 1000, ...(seed !== undefined ? { seed } : {}) });
  const units = team.map((m) => b.addCharacter(m));
  const foes = enemies.map((e) => b.addEnemy(e));
  b.start(team);
  return { b, units, foes };
}
const three = (o: Partial<EnemyDef> = {}) => [{ def: sleepy(o), id: 'l' }, { def: sleepy(o), id: 'm' }, { def: sleepy(o), id: 'r' }];
/** Yunli starting with 0 Energy, so she does not use her Ultimate when the battle starts. */
const yunli0: CharacterKit = { ...yunli, ultResource: { ...yunli.ultResource, start: 0 } };
const yl = (extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: yunli0, build: build('yunli', extra) });
const jq = (extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: jiaoqiu, build: build('jiaoqiu', extra) });
const m7 = (extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: march7thHunt, build: build('march7th-hunt', extra) });
/** Requests of every hit dealt, in order. */
const recordRequests = (b: Battle) => {
  const reqs: DamageRequest[] = [];
  b.on('afterHit', ({ result }) => reqs.push(result.request));
  return reqs;
};

describe('HSR 2.4 catalogue', () => {
  it('registers Yunli, Jiaoqiu and March 7th (The Hunt); none has an EX Eidolon', () => {
    expect(V2_4_CHARACTERS.map((k) => k.id).sort()).toEqual(['jiaoqiu', 'march7th-hunt', 'yunli']);
    for (const k of V2_4_CHARACTERS) {
      expect(CHARACTERS[k.id]).toBe(k);
      expect(k.meta.releasedIn).toBe('2.4');
      expect(k.exEidolon).toBeUndefined();
    }
    // The 1.0 Preservation March 7th is still there and separate.
    expect(CHARACTERS['march7th']?.path).toBe('preservation');
    expect(march7thHunt.rarity).toBe(4);
  });

  it('has the three 2.4 light cones and no 2.4 relic sets; the 5-stars point to their cones', () => {
    expect(ALL_LIGHT_CONES.filter((l) => l.meta.releasedIn === '2.4').map((l) => l.id).sort()).toEqual(['dance-at-sunset', 'poised-to-bloom', 'those-many-springs']);
    expect(LIGHT_CONES[yunli.signatureLightCone!]?.name).toBe('Dance at Sunset');
    expect(LIGHT_CONES[jiaoqiu.signatureLightCone!]?.name).toBe('Those Many Springs');
    const sets = [...Object.values(RELIC_SETS), ...Object.values(PLANAR_SETS)].filter((s) => s.meta.releasedIn === '2.4');
    expect(sets).toEqual([]);
  });

  it('level tables match nanoka.cc (all 595 values checked when written; spot checks here)', () => {
    expect(valueAt(yunli.abilities.ult.params.dmg!, 12)).toBeCloseTo(2.376);
    expect(valueAt(yunli.abilities.ult.params.bounce!, 15)).toBeCloseTo(0.864);
    expect(valueAt(yunli.abilities.skill.params.heal!, 12)).toBeCloseTo(0.32);
    expect(valueAt(yunli.abilities.skill.params.healFlat!, 12)).toBeCloseTo(222.5);
    expect(valueAt(jiaoqiu.abilities.ult.params.chance!, 12)).toBeCloseTo(0.62);
    expect(valueAt(jiaoqiu.abilities.ult.params.ultVuln!, 12)).toBeCloseTo(0.162);
    expect(valueAt(jiaoqiu.abilities.talent!.params.first!, 12)).toBeCloseTo(0.165);
    expect(valueAt(jiaoqiu.abilities.talent!.params.dot!, 12)).toBeCloseTo(1.98);
    expect(valueAt(march7thHunt.abilities.skill.params.spd!, 12)).toBeCloseTo(0.108);
    expect(valueAt(march7thHunt.abilities.enhancedBasic!.params.dmg!, 7)).toBeCloseTo(0.88);
    expect(valueAt(march7thHunt.abilities.talent!.params.dmg!, 12)).toBeCloseTo(0.88);
  });

  it.each(V2_4_CHARACTERS.map((k) => [k.name, k] as const))('%s fights 300 AV without errors (E0, E6, Technique)', (_n, kit: CharacterKit) => {
    for (const [eidolon, technique] of [[0, false], [6, false], [0, true], [6, true]] as const) {
      const b = new Battle({ maxAv: 300 });
      b.addCharacter({ kit, build: { ...simpleBuild(kit.id), eidolon, technique } });
      b.addCharacter({ kit: kit.id === 'jiaoqiu' ? yunli : jiaoqiu, build: { ...simpleBuild('x'), eidolon, technique } });
      b.addCharacter({ kit: kit.id === 'march7th-hunt' ? pela : march7thHunt, build: { ...simpleBuild('m'), eidolon, technique } });
      b.addCharacter({ kit: bronya, build: simpleBuild('bronya') });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 20_000, atk: 300, spd: 90 }, toughness: 20, weaknesses: ['fire'], attackPattern: { single: 1, aoe: 1 } }), id: 'mob1', respawn: true });
      b.addEnemy({ def: bigDummy({ toughness: 160, weaknesses: ['physical'], attackPattern: { single: 1, blast: 1 } }) });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 20_000, atk: 300, spd: 90 }, toughness: 20, weaknesses: ['imaginary'] }), id: 'mob2', respawn: true });
      expect(() => b.run()).not.toThrow();
    }
  });
});

describe('engine additions (2.4)', () => {
  it('turnOrder lists living units on the timeline, next to act first', () => {
    const { b, units, foes } = setup([filler('slow', { spd: 50 }), filler('fast', { spd: 200 })], [{ def: bigDummy() }]);
    expect(b.turnOrder().map((u) => u.id)).toEqual([units[1]!.id, foes[0]!.id, units[0]!.id]);
    b.leaveTimeline(units[1]!);
    expect(b.turnOrder().map((u) => u.id)).toEqual([foes[0]!.id, units[0]!.id]);
  });

  it('usedTechnique reads each character\'s Technique toggle', () => {
    const { b, units, foes } = setup([filler('a', {}, { technique: true }), filler('b', {}, { technique: false })], [{ def: bigDummy() }]);
    expect(b.usedTechnique(units[0]!)).toBe(true);
    expect(b.usedTechnique(units[1]!)).toBe(false);
    expect(b.usedTechnique(foes[0]!)).toBe(false);
  });
});

describe('Yunli', () => {
  it('has a 240 Energy bar, a 120 Energy Ultimate, and starts at 120', () => {
    const { b, units } = setup([{ kit: yunli, build: build('yunli') }], [{ def: sleepy() }]);
    expect(b.maxEnergy(units[0]!)).toBe(240);
    expect(yunli.ultResource.cost).toBe(120);
    expect(units[0]!.energy).toBe(120);
  });

  it('Talent: being attacked gives 15 more Energy and a Blast Counter (Follow-up, Counter)', () => {
    const { b, units, foes } = setup([yl({ traces: NO_TRACES })], three({ baseStats: { hp: 1e9, atk: 500, spd: 100 } }));
    const y = units[0]!;
    y.energy = 0;
    const reqs = recordRequests(b);
    turn(b, foes[1]!);
    const counter = reqs.filter((r) => r.label === 'Yunli Flashforge');
    expect(counter.map((r) => r.target.id)).toEqual(['m', 'l', 'r']);
    expect(counter[0]!.tags).toEqual(expect.arrayContaining(['followUp', 'counter', 'talent']));
    expect(counter[0]!.multiplier).toBeCloseTo(1.2);
    expect(counter[1]!.multiplier).toBeCloseTo(0.6);
    // 10 from the enemy hit + 15 Talent + 10 Counter.
    expect(y.energy).toBeCloseTo(35);
  });

  it('Ultimate: Parry + Taunt on every enemy; an attack on her launches Intuit: Cull (Ultimate + Follow-up DMG) instead of the Counter', () => {
    const { b, units, foes } = setup([yl({ traces: NO_TRACES }), filler('a', { spd: 100 })], three({ baseStats: { hp: 1e9, atk: 500, spd: 100 } }));
    const y = units[0]!;
    castUlt(b, y);
    expect(inParry(y)).toBe(true);
    for (const e of foes) expect(e.buffs.some((x) => x.def.flags?.includes('taunt'))).toBe(true);
    const reqs = recordRequests(b);
    turn(b, foes[0]!);
    expect(inParry(y)).toBe(false);
    for (const e of foes) expect(e.buffs.some((x) => x.def.flags?.includes('taunt'))).toBe(false);
    expect(reqs.some((r) => r.label === 'Yunli Flashforge')).toBe(false);
    const cull = reqs.filter((r) => r.label === 'Yunli Intuit: Cull');
    // 8 hits on the main target + 1 on the adjacent one (left end of the line) + 6 bounces.
    expect(cull.length).toBe(8 + 1 + 6);
    expect(cull[0]!.target.id).toBe('l');
    expect(cull[0]!.tags).toEqual(expect.arrayContaining(['ult', 'followUp', 'counter']));
    const main = cull.slice(0, 8);
    expect(main.reduce((s, r) => s + r.multiplier!, 0)).toBeCloseTo(2.2);
    expect(main.reduce((s, r) => s + r.toughness!, 0)).toBeCloseTo(20);
    expect(cull[9]!.multiplier).toBeCloseTo(0.72);
    // The Ultimate's +100% CRIT DMG is on every hit of that Counter, and is then used up.
    expect(cull.every((r) => r.extraModifiers?.some((m) => m.stat === 'critDmg' && m.value === 1))).toBe(true);
    expect(y.data.yunliUltCritDmg).toBe(0);
  });

  it('no attack while in Parry: Intuit: Slash on a random enemy when the next turn ends; A2 makes every second one a Cull', () => {
    const { b, units } = setup([yl(), filler('a', { spd: 100 })], three());
    const [y, a] = units as [UnitState, UnitState];
    const reqs = recordRequests(b);
    castUlt(b, y);
    turn(b, a);
    expect(inParry(y)).toBe(false);
    expect(reqs.filter((r) => r.label === 'Yunli Intuit: Slash').length).toBeGreaterThanOrEqual(2);
    expect(reqs.some((r) => r.label === 'Yunli Intuit: Cull')).toBe(false);
    reqs.length = 0;
    castUlt(b, y);
    turn(b, a);
    expect(reqs.some((r) => r.label === 'Yunli Intuit: Slash')).toBe(false);
    expect(reqs.filter((r) => r.label === 'Yunli Intuit: Cull').length).toBeGreaterThanOrEqual(8);
    reqs.length = 0;
    castUlt(b, y);
    turn(b, a);
    expect(reqs.some((r) => r.label === 'Yunli Intuit: Slash')).toBe(true);
  });

  it('A6: a Counter gives ATK +30%; A4: DMG taken -20% in Parry', () => {
    const { b, units, foes } = setup([yl()], [{ def: bigDummy() }]);
    const y = units[0]!;
    castUlt(b, y);
    expect(b.getStat(y, 'dmgReduction')).toBeCloseTo(0.2);
    const atk = b.total(y, 'atk');
    turn(b, foes[0]!);
    expect(b.total(y, 'atk')).toBeGreaterThan(atk);
    expect(b.getBuff(y, 'yunli.a6')).toBeDefined();
  });

  it('policy: holds the Ultimate until an enemy acts next, or until the bar is full', () => {
    const ctx = (y: UnitState, b: Battle) => ({ api: b, self: y }) as never;
    const enemyNext = setup([yl()], [{ def: bigDummy({ baseStats: { hp: 1e9, atk: 500, spd: 500 } }) }]);
    enemyNext.units[0]!.energy = 120;
    expect(yunli.policy!.wantsUlt!(ctx(enemyNext.units[0]!, enemyNext.b))).toBe(true);
    const allyNext = setup([yl(), filler('fast', { spd: 500 })], [{ def: sleepy() }]);
    const y = allyNext.units[0]!;
    y.energy = 120;
    expect(yunli.policy!.wantsUlt!(ctx(y, allyNext.b))).toBe(false);
    y.energy = 240;
    expect(yunli.policy!.wantsUlt!(ctx(y, allyNext.b))).toBe(true);
  });

  it('E6: an enemy attacking another ally during Parry also launches Cull; Intuit gets +15% CRIT Rate and +20% Physical RES PEN', () => {
    const { b, units, foes } = setup([yl({ eidolon: 6 }), filler('a')], [{ def: bigDummy() }]);
    const [y, a] = units as [UnitState, UnitState];
    castUlt(b, y);
    // Force the enemy onto the other ally: remove the Taunt.
    b.removeBuff(foes[0]!, 'yunli.taunt');
    const reqs = recordRequests(b);
    // Hit the other ally directly, the way the engine reports an enemy attack.
    (b as unknown as { emit(e: string, p: unknown): void }).emit('attacked', { attacker: foes[0]!, target: a, damage: 1, hpLost: 1 });
    internals(b).resolveQueue();
    expect(inParry(y)).toBe(false);
    const cull = reqs.filter((r) => r.label === 'Yunli Intuit: Cull');
    expect(cull.length).toBe(8 + 9); // E1: 3 more bounces
    expect(cull[0]!.extraModifiers).toEqual(expect.arrayContaining([{ stat: 'critRate', value: 0.15 }, { stat: 'physicalResPen', value: 0.2 }]));
  });

  it('E6: an enemy using a non-attacking ability during Parry also launches Cull; a skipped turn does not (lee 2026-12-19)', () => {
    let used = 0;
    const buffer = sleepy({
      abilities: { buff: { name: 'Rally', targetType: 'self', run: () => { used++; } } as never },
      policy: { chooseAction: () => ({ slot: 'buff' as never }), wantsUlt: () => false },
    });
    const { b, units, foes } = setup([yl({ eidolon: 6 }), filler('a')], [{ def: buffer }]);
    const y = units[0]!;
    castUlt(b, y);
    const reqs = recordRequests(b);
    internals(b).takeTurn(foes[0]!, false);
    internals(b).resolveQueue();
    expect(used).toBe(1);
    expect(inParry(y)).toBe(false);
    expect(reqs.filter((r) => r.label === 'Yunli Intuit: Cull').length).toBe(8 + 9);
    expect(reqs.some((r) => r.label === 'Yunli Intuit: Slash')).toBe(false);

    // Same enemy, but its turn is skipped: no Cull, Parry ends with Slash at the end of that turn.
    const s = setup([yl({ eidolon: 6 }), filler('a')], [{ def: buffer }]);
    castUlt(s.b, s.units[0]!);
    s.b.addBuff(s.foes[0]!, { id: 'test.freeze', name: 'Freeze', kind: 'debuff', flags: ['skipTurn'] }, { source: s.units[1]!, duration: 1 });
    const r2 = recordRequests(s.b);
    used = 0;
    internals(s.b).takeTurn(s.foes[0]!, false);
    internals(s.b).resolveQueue();
    expect(used).toBe(0);
    expect(r2.some((r) => r.label === 'Yunli Intuit: Cull')).toBe(false);
    expect(r2.filter((r) => r.label === 'Yunli Intuit: Slash').length).toBeGreaterThan(0);
  });

  it('Technique: Intuit: Cull with +80% DMG when the battle starts, no Energy (lee 2026-12-19)', () => {
    const b = new Battle({ maxAv: 1 });
    const y = b.addCharacter(yl({ technique: true }));
    b.addEnemy({ def: sleepy() });
    const reqs = recordRequests(b);
    b.start([yl({ technique: true })]);
    const cull = reqs.filter((r) => r.label === 'Yunli Intuit: Cull');
    expect(cull.length).toBe(8 + 6);
    expect(cull[0]!.extraModifiers).toEqual(expect.arrayContaining([{ stat: 'dmgBoost', value: 0.8 }]));
    expect(y.energy).toBe(0);
  });
  it('Technique Cull ignores and keeps the Ultimate\'s +100% CRIT DMG; still counts as Ultimate + Counter with full Toughness (lee 2026-12-19)', () => {
    const b = new Battle({ maxAv: 1 });
    const y = b.addCharacter(yl({ technique: true, eidolon: 2 }));
    b.addEnemy({ def: sleepy() });
    // Pretend an Ultimate's CRIT DMG is already waiting when the Technique Cull plays.
    b.on('beforeAction', ({ unit, label }) => {
      if (unit === y && label === 'Yunli Intuit: Cull') y.data['yunliUltCritDmg'] = 1;
    });
    const reqs = recordRequests(b);
    b.start([yl({ technique: true, eidolon: 2 })]);
    const cull = reqs.filter((r) => r.label === 'Yunli Intuit: Cull');
    expect(cull.length).toBe(8 + 9); // E1: 3 more bounces
    expect(cull[0]!.extraModifiers!.some((m) => m.stat === 'critDmg')).toBe(false);
    expect(cull[0]!.extraModifiers).toEqual(expect.arrayContaining([{ stat: 'defIgnore', value: 0.2 }]));
    expect(cull[0]!.tags).toEqual(expect.arrayContaining(['ult', 'followUp', 'counter']));
    expect(cull.slice(0, 8).reduce((s, r) => s + r.toughness!, 0)).toBeCloseTo(20);
    expect(y.data['yunliUltCritDmg']).toBe(1);
  });
});

describe('Jiaoqiu', () => {
  it('Skill: 2 Ashen Roast stacks on the main target, 1 next to it; 15% + 5% per extra stack; counts as Burned', () => {
    const { b, units, foes } = setup([jq({ traces: NO_TRACES })], three());
    use(b, units[0]!, 'skill', foes[1]);
    expect(foes.map(ashenRoast)).toEqual([1, 2, 1]);
    expect(b.getStat(foes[1]!, 'vulnerability')).toBeCloseTo(0.2);
    expect(b.getStat(foes[0]!, 'vulnerability')).toBeCloseTo(0.15);
    expect(hasStatus(foes[1]!, 'burn')).toBe(true);
  });

  it('Ashen Roast caps at 5 stacks (E6: 9) and its Fire DoT does not grow with stacks (E2: +300%)', () => {
    const { b, units, foes } = setup([jq({ traces: NO_TRACES })], [{ def: sleepy() }]);
    for (let i = 0; i < 4; i++) use(b, units[0]!, 'skill', foes[0]);
    expect(ashenRoast(foes[0]!)).toBe(5);
    expect(b.getStat(foes[0]!, 'vulnerability')).toBeCloseTo(0.35);
    const roast = foes[0]!.buffs.find((x) => x.def.id === 'jiaoqiu.ashenRoast')!;
    expect(roast.def.dot).toMatchObject({ multiplier: 1.8, perStack: 0, element: 'fire' });
    const e6 = setup([jq({ traces: NO_TRACES, eidolon: 6 })], [{ def: sleepy() }]);
    for (let i = 0; i < 4; i++) use(e6.b, e6.units[0]!, 'skill', e6.foes[0]);
    // E1 adds 1 per Talent trigger: 3 per Skill.
    expect(ashenRoast(e6.foes[0]!)).toBe(9);
    expect(e6.b.getStat(e6.foes[0]!, 'resReduction')).toBeCloseTo(0.27);
    // E5 raises the Talent to Lv12 (198%), E2 adds 300%.
    expect(e6.foes[0]!.buffs.find((x) => x.def.id === 'jiaoqiu.ashenRoast')!.def.dot!.multiplier).toBeCloseTo(4.98);
  });

  it('Ultimate: every enemy gets the highest stack count, then +1 from the hit; Zone: Ultimate DMG taken +15%, 3 of his turns', () => {
    const { b, units, foes } = setup([jq({ traces: NO_TRACES })], three());
    const j = units[0]!;
    use(b, j, 'skill', foes[0]);
    use(b, j, 'skill', foes[0]); // left: 4, middle: 2, right: 0
    expect(foes.map(ashenRoast)).toEqual([4, 2, 0]);
    castUlt(b, j);
    expect(foes.map(ashenRoast)).toEqual([5, 5, 5]);
    expect(zoneActive(j)).toBe(true);
    const ultHit = { attacker: j, target: foes[2]!, tags: ['ult' as const], element: 'fire' as const };
    expect(b.getStat(foes[2]!, 'vulnerability', ultHit) - b.getStat(foes[2]!, 'vulnerability')).toBeCloseTo(0.15);
    turn(b, j);
    turn(b, j);
    expect(zoneActive(j)).toBe(true);
    turn(b, j);
    expect(zoneActive(j)).toBe(false);
  });

  it('Zone: an enemy taking its turn gets 1 more stack (sure at high Effect Hit Rate), 6 times per Zone', () => {
    const team = [{ kit: jiaoqiu, build: { ...build('jiaoqiu', { traces: NO_TRACES }), relicStats: { effectHitRate: 3 } } }, filler('tank', { path: 'preservation' })];
    const { b, units, foes } = setup(team, [{ def: bigDummy({ effectRes: 0 }) }]);
    const j = units[0]!;
    castUlt(b, j); // 1 stack from the hit
    expect(ashenRoast(foes[0]!)).toBe(1);
    for (let i = 0; i < 4; i++) turn(b, foes[0]!);
    expect(ashenRoast(foes[0]!)).toBe(5);
    expect(j.data.jiaoqiuZoneLeft).toBe(2);
    for (let i = 0; i < 4; i++) turn(b, foes[0]!);
    expect(j.data.jiaoqiuZoneLeft).toBe(0);
  });

  it('Zone rolls when the enemy acts, after its DoTs ticked: the new stack misses that tick (lee 2026-12-19)', () => {
    const team = [{ kit: jiaoqiu, build: { ...build('jiaoqiu', { traces: NO_TRACES }), relicStats: { effectHitRate: 3 } } }, filler('tank', { path: 'preservation' })];
    const { b, units, foes } = setup(team, [{ def: bigDummy({ effectRes: 0 }) }]);
    const j = units[0]!;
    castUlt(b, j);
    expect(ashenRoast(foes[0]!)).toBe(1);
    const atTick: number[] = [];
    b.on('dotDamage', ({ holder }) => atTick.push(ashenRoast(holder)));
    turn(b, foes[0]!);
    expect(atTick).toEqual([1]);
    expect(ashenRoast(foes[0]!)).toBe(2);
  });

  it('Zone: once per enemy per turn, a 2nd action in the same turn does not roll again (lee 2026-12-19)', () => {
    const team = [{ kit: jiaoqiu, build: { ...build('jiaoqiu', { traces: NO_TRACES }), relicStats: { effectHitRate: 3 } } }, filler('tank', { path: 'preservation' })];
    const { b, units, foes } = setup(team, [{ def: bigDummy({ effectRes: 0 }) }]);
    castUlt(b, units[0]!);
    const e = foes[0]!;
    turn(b, e); // real turn: rolls
    expect(ashenRoast(e)).toBe(2);
    (b as unknown as { takeTurn(u: UnitState, extra: boolean): void }).takeTurn(e, true); // extra action, same turn
    expect(ashenRoast(e)).toBe(2);
    turn(b, e); // next turn rolls again
    expect(ashenRoast(e)).toBe(3);
  });

  it('Zone: refreshing an enemy already at max stacks uses a trigger; a new Ultimate resets the count to 6 (lee 2026-12-19)', () => {
    const team = [{ kit: jiaoqiu, build: { ...build('jiaoqiu', { traces: NO_TRACES }), relicStats: { effectHitRate: 3 } } }, filler('tank', { path: 'preservation' })];
    const { b, units, foes } = setup(team, [{ def: bigDummy({ effectRes: 0 }) }]);
    const j = units[0]!;
    const e = foes[0]!;
    castUlt(b, j);
    b.getBuff(e, 'jiaoqiu.ashenRoast')!.stacks = 5;
    turn(b, e);
    expect(ashenRoast(e)).toBe(5);
    expect(j.data.jiaoqiuZoneLeft).toBe(5);
    castUlt(b, j);
    expect(j.data.jiaoqiuZoneLeft).toBe(6);
  });

  it('Zone: a roll that misses or is resisted keeps its trigger (lee 2026-12-19)', () => {
    const team = [{ kit: jiaoqiu, build: build('jiaoqiu', { traces: NO_TRACES }) }, filler('tank', { path: 'preservation' })];
    const { b, units, foes } = setup(team, [{ def: bigDummy({ effectRes: 1 }) }]);
    const j = units[0]!;
    castUlt(b, j);
    expect(ashenRoast(foes[0]!)).toBe(0);
    for (let i = 0; i < 3; i++) turn(b, foes[0]!);
    expect(ashenRoast(foes[0]!)).toBe(0);
    expect(j.data.jiaoqiuZoneLeft).toBe(6);
  });

  it('A4: 94.9% Effect Hit Rate gives no ATK yet (lee 2026-12-19)', () => {
    const { b, units } = setup([{ kit: jiaoqiu, build: { ...build('jiaoqiu'), relicStats: { effectHitRate: 0.949 - 0.28 } } }], [{ def: sleepy() }]);
    expect(b.getStat(units[0]!, 'atkPct')).toBeCloseTo(0);
  });

  it('A4: every 15% Effect Hit Rate above 80% gives ATK +60%, up to +240%', () => {
    const atkAt = (ehr: number) => {
      const { b, units } = setup([{ kit: jiaoqiu, build: { ...build('jiaoqiu'), relicStats: { effectHitRate: ehr - 0.28 } } }], [{ def: sleepy() }]);
      return b.getStat(units[0]!, 'atkPct');
    };
    expect(atkAt(0.8)).toBeCloseTo(0);
    expect(atkAt(0.95)).toBeCloseTo(0.6);
    expect(atkAt(1.1)).toBeCloseTo(1.2);
    expect(atkAt(2.0)).toBeCloseTo(2.4);
  });

  it('A6: an enemy joining while the Zone is up gets the highest stack count on the field', () => {
    const b = new Battle({ maxAv: 1000 });
    const team = [jq()];
    const j = b.addCharacter(team[0]!);
    const big = b.addEnemy({ def: sleepy(), id: 'big' });
    b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 1, atk: 1, spd: 1 } }), id: 'mob', respawn: true, maxRespawns: 1 });
    b.start(team);
    use(b, j, 'basic', big);
    use(b, j, 'basic', big);
    noUlts(b, () => {
      castUlt(b, j); // every enemy set to 2, the hit adds 1 to big; the mob dies
      internals(b).resolveQueue(); // the mob comes back
    });
    const fresh = b.enemies(j).find((u) => u.id !== big.id)!;
    expect(fresh).toBeDefined();
    expect(ashenRoast(big)).toBe(3);
    expect(ashenRoast(fresh)).toBe(3);
  });

  it('E6: a defeated enemy\'s stacks move to the enemy with the fewest', () => {
    const { b, units, foes } = setup([jq({ eidolon: 6, traces: NO_TRACES })], [{ def: sleepy(), id: 'big' }, { def: sleepy(), id: 'mob' }]);
    const [big, mob] = foes as [UnitState, UnitState];
    use(b, units[0]!, 'basic', mob);
    use(b, units[0]!, 'basic', mob); // E1: 2 stacks per hit
    expect(ashenRoast(mob)).toBe(4);
    mob.hp = 1;
    use(b, units[0]!, 'basic', mob);
    expect(mob.alive).toBe(false);
    expect(ashenRoast(big)).toBe(4);
  });

  it('E1: allies deal 40% more DMG to enemies with Ashen Roast', () => {
    const { b, units, foes } = setup([jq({ eidolon: 1, traces: NO_TRACES }), filler('a')], [{ def: sleepy(), id: 'x' }, { def: sleepy(), id: 'y' }]);
    use(b, units[0]!, 'basic', foes[0]);
    const hit = (t: UnitState) => ({ attacker: units[1]!, target: t, tags: ['basic' as const], element: 'physical' as const });
    expect(b.getStat(units[1]!, 'dmgBoost', hit(foes[0]!))).toBeCloseTo(0.4);
    expect(b.getStat(units[1]!, 'dmgBoost', hit(foes[1]!))).toBeCloseTo(0);
  });
});

describe('March 7th (The Hunt)', () => {
  const m7Team = (shifuPath: Path, extra: Partial<CharacterBuild> = {}) =>
    setup([m7({ traces: NO_TRACES, ...extra }), filler('shifu', { spd: 100, path: shifuPath })], [{ def: sleepy({ weaknesses: ['imaginary'], toughness: 1000 }) }]);

  it('Skill makes an ally her Shifu with SPD +10%; only the latest target counts', () => {
    const { b, units } = setup([m7(), filler('a', { spd: 100 }), filler('c', { spd: 100 })], [{ def: sleepy() }]);
    const [m, a, c] = units as [UnitState, UnitState, UnitState];
    use(b, m, 'skill', a);
    expect(shifuOf(b, m)?.id).toBe(a.id);
    expect(b.total(a, 'spd')).toBeCloseTo(110);
    use(b, m, 'skill', c);
    expect(shifuOf(b, m)?.id).toBe(c.id);
    expect(b.total(a, 'spd')).toBeCloseTo(100);
  });

  it('Charge: 1 per Shifu attack and 1 per own Basic ATK; at 7 she acts right away with the Enhanced Basic ATK and +80% DMG', () => {
    const { b, units } = m7Team('destruction');
    const [m, s] = units as [UnitState, UnitState];
    use(b, m, 'skill', s);
    for (let i = 0; i < 6; i++) use(b, s, 'basic');
    expect(m7hCharge(m)).toBe(6);
    expect(m7hEnhanced(m)).toBe(false);
    use(b, m, 'basic');
    expect(m7hCharge(m)).toBe(7);
    expect(m7hEnhanced(m)).toBe(true);
    expect(b.timeline.avUntilTurn(m.id)).toBe(0);
    expect(b.getStat(m, 'dmgBoost')).toBeCloseTo(0.8);
    expect(march7thHunt.policy!.chooseAction({ api: b, self: m } as never).slot).toBe('enhancedBasic');
    expect(march7thHunt.abilities.skill.canUse!({ self: m } as never)).toBe(false);
  });

  it('Enhanced Basic ATK: 3 hits, 60% chance chain for up to 3 more; uses 7 Charge; DPS-Path Shifu adds Additional DMG of its element per hit', () => {
    const { b, units, foes } = m7Team('destruction');
    const [m, s] = units as [UnitState, UnitState];
    use(b, m, 'skill', s);
    m.data.m7hCharge = 9;
    m.data.m7hEnhanced = true;
    const reqs = recordRequests(b);
    const sp = b.sp;
    use(b, m, 'enhancedBasic', foes[0]);
    const main = reqs.filter((r) => r.label === 'March 7th (The Hunt) Brows Be Smitten, Heart Be Bitten');
    const add = reqs.filter((r) => r.label === 'March 7th (The Hunt) Shifu Additional DMG');
    expect(main.length).toBeGreaterThanOrEqual(3);
    expect(main.length).toBeLessThanOrEqual(6);
    expect(add.length).toBe(main.length);
    expect(add[0]!.element).toBe(s.element);
    expect(add[0]!.multiplier).toBeCloseTo(0.2);
    expect(main[0]!.multiplier).toBeCloseTo(0.8);
    expect(main[0]!.toughness).toBe(5);
    expect(m7hCharge(m)).toBe(2);
    expect(m7hEnhanced(m)).toBe(false);
    expect(b.sp).toBe(sp);
  });

  it('Ultimate: the next Enhanced Basic ATK starts with 5 hits; support-Path Shifu doubles the Toughness of each hit', () => {
    const { b, units, foes } = m7Team('harmony');
    const [m, s] = units as [UnitState, UnitState];
    use(b, m, 'skill', s);
    castUlt(b, m);
    m.data.m7hCharge = 7;
    m.data.m7hEnhanced = true;
    const reqs = recordRequests(b);
    use(b, m, 'enhancedBasic', foes[0]);
    const main = reqs.filter((r) => r.label === 'March 7th (The Hunt) Brows Be Smitten, Heart Be Bitten');
    expect(main.length).toBeGreaterThanOrEqual(5);
    expect(main.every((r) => r.toughness === 10)).toBe(true);
    expect(reqs.some((r) => r.tags.includes('additional'))).toBe(false);
  });

  it('A4: reduces Toughness of enemies weak to the Shifu\'s element; A6: Shifu CRIT DMG +60% and Break Effect +36% after the Enhanced Basic ATK', () => {
    const { b, units, foes } = setup([m7(), { kit: fillerKit('shifu', { spd: 100 }), build: build('shifu') }], [{ def: sleepy({ weaknesses: ['quantum'], toughness: 1000 }) }]);
    const [m, s] = units as [UnitState, UnitState];
    use(b, m, 'skill', s);
    const reqs = recordRequests(b);
    use(b, m, 'basic', foes[0]);
    expect(reqs[0]!.ignoreWeakness).toBe(true);
    expect(foes[0]!.toughness).toBeLessThan(foes[0]!.maxToughness);
    m.data.m7hCharge = 7;
    m.data.m7hEnhanced = true;
    use(b, m, 'enhancedBasic', foes[0]);
    expect(b.getBuff(s, 'march7thHunt.a6')).toBeDefined();
  });

  it('Technique passive: 1 Charge per teammate whose Technique was used (max 3), 30 Energy from her own', () => {
    const team = [m7({ technique: false }), filler('a', {}, { technique: true }), filler('b', {}, { technique: true }), filler('c', {}, { technique: false })];
    const { units } = setup(team, [{ def: sleepy() }]);
    expect(m7hCharge(units[0]!)).toBe(2);
    const own = setup([m7({ technique: true }), filler('a')], [{ def: sleepy() }]);
    expect(own.units[0]!.energy).toBeCloseTo(55 + 30);
  });

  it('E2: after the Shifu\'s Basic ATK or Skill, a 60% Follow-up on its target and 1 Charge, once per turn', () => {
    const { b, units } = m7Team('destruction', { eidolon: 2 });
    const [m, s] = units as [UnitState, UnitState];
    use(b, m, 'skill', s);
    const reqs = recordRequests(b);
    use(b, s, 'basic');
    use(b, s, 'basic');
    const fua = reqs.filter((r) => r.label === "March 7th (The Hunt) Blade Dances on Waves' Fight");
    expect(fua.map((r) => r.multiplier)).toEqual([expect.closeTo(0.6 * 0.4), expect.closeTo(0.6 * 0.6)]); // one Follow-up, 40/60
    expect(m7hCharge(m)).toBe(3); // 2 Shifu attacks + 1 from the Follow-up
  });
});

describe('2.4 light cones', () => {
  it('Dance at Sunset: CRIT DMG +36%, much higher aggro, Firedance (max 2) after each Ultimate boosts Follow-up DMG', () => {
    const lc = LIGHT_CONES['dance-at-sunset']!;
    const team: TeamMemberInput[] = [{ kit: yunli, build: { ...build('yunli', { traces: NO_TRACES }), lightCone: { id: lc.id, superimposition: 1 } }, lightCone: lc }];
    const { b, units } = setup(team, [{ def: sleepy() }]);
    const y = units[0]!;
    expect(b.getStat(y, 'tauntPct')).toBeCloseTo(5);
    for (let i = 0; i < 3; i++) {
      castUlt(b, y);
      b.removeBuff(y, 'yunli.parry'); // so the policy lets her use it again
    }
    const fua = { attacker: y, target: y, tags: ['followUp' as const], element: 'physical' as const };
    expect(b.getBuff(y, 'lc.danceAtSunset.firedance')?.stacks).toBe(2);
    expect(b.getStat(y, 'dmgBoost', fua)).toBeCloseTo(0.72);
  });

  it('Those Many Springs: Unarmored (+10%), upgraded to Cornered (+24% in total) on enemies with the wearer\'s DoT', () => {
    const lc = LIGHT_CONES['those-many-springs']!;
    const team: TeamMemberInput[] = [{ kit: jiaoqiu, build: { ...build('jiaoqiu', { traces: NO_TRACES }), lightCone: { id: lc.id, superimposition: 1 }, relicStats: { effectHitRate: 2 } }, lightCone: lc }];
    const { b, units, foes } = setup(team, [{ def: sleepy({ effectRes: 0 }) }]);
    use(b, units[0]!, 'basic', foes[0]);
    // Ashen Roast (a DoT from the wearer) lands first, then Unarmored, then the upgrade: all certain at this Effect Hit Rate.
    expect(foes[0]!.buffs.some((x) => x.def.name === 'Unarmored')).toBe(false);
    const cornered = foes[0]!.buffs.find((x) => x.def.name === 'Cornered');
    expect(cornered).toBeDefined();
    expect(b.getStat(foes[0]!, 'vulnerability')).toBeCloseTo(0.15 + 0.24);
    // While Cornered is up, the wearer cannot inflict Unarmored on it (lee 2026-12-19).
    use(b, units[0]!, 'basic', foes[0]);
    expect(foes[0]!.buffs.some((x) => x.def.name === 'Unarmored')).toBe(false);
  });

  it('Poised to Bloom: ATK +16%; characters sharing a Path get CRIT DMG +16% once, even with two wearers', () => {
    const lc = LIGHT_CONES['poised-to-bloom']!;
    const wearer = (id: string, path: Path): TeamMemberInput => ({
      kit: fillerKit(id, { path }), build: { ...build(id), lightCone: { id: lc.id, superimposition: 1 } }, lightCone: lc,
    });
    const { b, units } = setup([wearer('h1', 'harmony'), wearer('h2', 'harmony'), filler('d', { path: 'destruction' })], [{ def: sleepy() }]);
    expect(b.getStat(units[0]!, 'critDmg') - 0.5).toBeCloseTo(0.16);
    expect(b.getStat(units[1]!, 'critDmg') - 0.5).toBeCloseTo(0.16);
    expect(b.getStat(units[2]!, 'critDmg') - 0.5).toBeCloseTo(0);
    expect(b.getStat(units[0]!, 'atkPct')).toBeCloseTo(0.16);
  });
});
