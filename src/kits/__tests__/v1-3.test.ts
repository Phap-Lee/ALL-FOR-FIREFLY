/**
 * HSR 1.3 content: Dan Heng • Imbibitor Lunae (with his EX Eidolon), Fu Xuan, Lynx, the three 1.3
 * light cones, and the engine pieces they needed (damage distribution, the hpReduced event).
 */
import { describe, expect, it } from 'vitest';
import { valueAt } from '../../core/scaling';
import type { CharacterBuild, CharacterKit, EnemyDef, UnitState } from '../../core/types';
import { Battle } from '../../engine/battle';
import type { TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { bronya } from '../characters/bronya';
import { fuxuan } from '../characters/fuxuan';
import { danhengil } from '../characters/imbibitorlunae';
import { lynx } from '../characters/lynx';
import { V1_3_CHARACTERS } from '../characters/v1-3';
import { CHARACTERS, PLANAR_SETS, RELIC_SETS } from '../index';
import { ALL_LIGHT_CONES, LIGHT_CONES } from '../lightcones';

const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), technique: false, ...extra });
const bigDummy = (o: Partial<EnemyDef> = {}) => dummyEnemy({ id: 'dummy', rank: 'elite', baseStats: { hp: 1e9, atk: 500, spd: 100 }, ...o });
const sleepy = (o: Partial<EnemyDef> = {}) => bigDummy({ baseStats: { hp: 1e9, atk: 500, spd: 1 }, ...o });
const damageBy = (b: Battle, id: string) => b.log.reduce((s, l) => s + (l.type === 'damage' && l.sourceUnitId === id ? l.damage : 0), 0);
const hitsLabelled = (b: Battle, text: string) => b.log.filter((l) => l.type === 'damage' && l.label.includes(text));
const flushQueue = (b: Battle) => (b as unknown as { resolveQueue(): void }).resolveQueue();
const emit = (b: Battle, event: 'turnStart' | 'turnEnd', unit: UnitState) => (b as unknown as { emit(e: string, p: unknown): void }).emit(event, { unit });
const kitCtx = (b: Battle, u: UnitState) => (b as unknown as { meta(u: UnitState): { ctx: never } }).meta(u).ctx;
type HitFn = (enemy: UnitState, target: UnitState, mult: number, el: 'physical') => { damage: number; hpLost: number; distributed?: { to: UnitState; hpLost: number } };
const enemyHit = (b: Battle): HitFn => (b as unknown as { enemyHitAlly: HitFn }).enemyHitAlly.bind(b);
/** Build + light cone definition (the engine takes the definition itself). */
const withLc = (kit: CharacterKit, id: string, lcId: string, extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({
  kit, build: build(id, { lightCone: { id: lcId, superimposition: 1 }, ...extra }), lightCone: LIGHT_CONES[lcId],
});
/** A do-nothing ally with plain stats (no DEF) to receive hits. */
const filler = (id: string, hp = 10_000) => ({ kit: { ...simpleKit({ id, spd: 1, hp }), policy: { chooseAction: () => ({ slot: 'basic' as const }), wantsUlt: () => false } }, build: build(id) });

function setup(team: TeamMemberInput[], enemies: { def: EnemyDef; id?: string }[]): { b: Battle; units: UnitState[]; foes: UnitState[] } {
  const b = new Battle({ maxAv: 1000 });
  const units = team.map((m) => b.addCharacter(m));
  const foes = enemies.map((e) => b.addEnemy(e));
  b.start(team);
  return { b, units, foes };
}

describe('HSR 1.3 catalogue', () => {
  it('registers Imbibitor Lunae, Fu Xuan and Lynx', () => {
    expect(V1_3_CHARACTERS.map((k) => k.id).sort()).toEqual(['danhengil', 'fuxuan', 'lynx']);
    for (const k of V1_3_CHARACTERS) {
      expect(CHARACTERS[k.id]).toBe(k);
      expect(k.meta.releasedIn).toBe('1.3');
    }
    expect(danhengil.exEidolon?.name).toBe('Moonset Stills the Deep');
  });

  it('has the three 1.3 light cones and no 1.3 sets', () => {
    expect(ALL_LIGHT_CONES.filter((l) => l.meta.releasedIn === '1.3').map((l) => l.id).sort()).toEqual(['brighter-than-the-sun', 'she-already-shut-her-eyes', 'solitary-healing']);
    expect([...Object.values(RELIC_SETS), ...Object.values(PLANAR_SETS)].filter((s) => s.meta.releasedIn === '1.3')).toEqual([]);
  });

  it.each(V1_3_CHARACTERS.map((k) => [k.name, k] as const))('%s fights 300 AV without errors (E0, E6, EX) and deals damage', (_n, kit: CharacterKit) => {
    const weak = ['physical', 'fire', 'ice', 'lightning', 'wind', 'quantum', 'imaginary'] as const;
    for (const [eidolon, exEidolon] of [[0, false], [6, false], [0, true]] as const) {
      const b = new Battle({ maxAv: 300 });
      b.addCharacter({ kit, build: { ...simpleBuild(kit.id), eidolon, exEidolon } });
      b.addCharacter({ kit: bronya, build: simpleBuild('bronya') });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 20_000, atk: 300, spd: 90 }, toughness: 20, weaknesses: ['physical'], attackPattern: { single: 1, aoe: 1 } }), id: 'mob1', respawn: true });
      b.addEnemy({ def: bigDummy({ toughness: 60, weaknesses: [...weak], attackPattern: { single: 1, blast: 1 } }) });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 20_000, atk: 300, spd: 90 }, toughness: 20, weaknesses: ['wind'] }), id: 'mob2', respawn: true });
      expect(() => b.run()).not.toThrow();
      expect(damageBy(b, kit.id)).toBeGreaterThan(0);
    }
  });

  it('level tables match nanoka.cc', () => {
    expect(valueAt(danhengil.abilities.enhancedBasic!.params.fulgurantLeap!, 7)).toBeCloseTo(5.5);
    expect(valueAt(danhengil.abilities.enhancedBasic!.params.fulgurantLeapAdj!, 7)).toBeCloseTo(1.98);
    expect(valueAt(danhengil.abilities.enhancedBasic!.params.divineSpear!, 7)).toBeCloseTo(4.18);
    expect(valueAt(danhengil.abilities.enhancedBasic!.params.transcendence!, 7)).toBeCloseTo(2.86);
    expect(valueAt(danhengil.abilities.skill.params.outroar!, 12)).toBeCloseTo(0.132);
    expect(valueAt(danhengil.abilities.talent!.params.dmg!, 12)).toBeCloseTo(0.11);
    expect(valueAt(danhengil.abilities.ult.params.dmg!, 12)).toBeCloseTo(3.24);
    expect(valueAt(danhengil.abilities.ult.params.adj!, 12)).toBeCloseTo(1.512);
    expect(valueAt(fuxuan.abilities.talent!.params.reduction!, 12)).toBeCloseTo(0.196);
    expect(valueAt(fuxuan.abilities.talent!.params.heal!, 12)).toBeCloseTo(0.92);
    expect(valueAt(fuxuan.abilities.skill.params.hp!, 12)).toBeCloseTo(0.066);
    expect(valueAt(fuxuan.abilities.skill.params.cr!, 12)).toBeCloseTo(0.132);
    expect(valueAt(fuxuan.abilities.ult.params.dmg!, 12)).toBeCloseTo(1.08);
    expect(valueAt(lynx.abilities.skill.params.healFlat!, 12)).toBeCloseTo(356);
    expect(valueAt(lynx.abilities.skill.params.hpPct!, 12)).toBeCloseTo(0.08);
    expect(valueAt(lynx.abilities.ult.params.healPct!, 12)).toBeCloseTo(0.144);
    expect(valueAt(lynx.abilities.talent!.params.responseFlat!, 12)).toBeCloseTo(133.5);
    // Found while checking every kit's multipliers against nanoka (lee 2026-12-17): Feixiao's Ult bonus is on the Skill curve.
    expect(valueAt(CHARACTERS.feixiao!.abilities.ult.params.bonus!, 12)).toBeCloseTo(0.33);
  });
});

describe('Dan Heng • Imbibitor Lunae', () => {
  const three = [{ def: sleepy(), id: 'l' }, { def: sleepy(), id: 'm' }, { def: sleepy(), id: 'r' }];

  it('Fulgurant Leap: 3 SP, 7 hits on the main target, 4 on each adjacent one, Outroar 4, Righteous Heart 6', () => {
    const { b, units, foes } = setup([{ kit: danhengil, build: build('danhengil') }], three);
    const il = units[0]!;
    expect(b.sp).toBe(3);
    il.data.dhilEnhance = 3;
    b.performAbility(il, 'enhancedBasic', foes[1], 'turn');
    expect(b.sp).toBe(0);
    expect(hitsLabelled(b, 'Fulgurant Leap').filter((l) => l.type === 'damage' && l.targetId === 'm')).toHaveLength(7);
    expect(hitsLabelled(b, 'Fulgurant Leap').filter((l) => l.type === 'damage' && l.targetId === 'l')).toHaveLength(4);
    expect(b.getBuff(il, 'danhengil.outroar')?.stacks).toBe(4);
    expect(b.getBuff(il, 'danhengil.righteousHeart')?.stacks).toBe(6);
  });

  it('every hit uses the Righteous Heart stacks of the hits before it', () => {
    const { b, units, foes } = setup([{ kit: danhengil, build: build('danhengil') }], [{ def: sleepy() }]);
    const il = units[0]!;
    il.data.dhilEnhance = 1;
    b.performAbility(il, 'enhancedBasic', foes[0], 'turn');
    const hits = hitsLabelled(b, 'Transcendence').map((l) => (l.type === 'damage' ? l.damage : 0));
    expect(hits).toHaveLength(3);
    // 33% at +0%, 33% at +10%, 34% at +20% Righteous Heart (Lv10 = 10% per stack). Other DMG Boost: 22.4% Imaginary traces.
    expect(hits[1]! / hits[0]!).toBeCloseTo(1.324 / 1.224, 4);
    expect(hits[2]! / hits[1]!).toBeCloseTo((0.34 / 0.33) * (1.424 / 1.324), 4);
  });

  it('Squama Sacrosancta is spent before Skill Points; the Ultimate gives 2 (max 3)', () => {
    const { b, units, foes } = setup([{ kit: danhengil, build: build('danhengil') }], [{ def: sleepy() }]);
    const il = units[0]!;
    b.performAbility(il, 'ult', foes[0], 'ult');
    expect(b.getBuff(il, 'danhengil.squama')?.stacks).toBe(2);
    b.performAbility(il, 'ult', foes[0], 'ult');
    expect(b.getBuff(il, 'danhengil.squama')?.stacks).toBe(3);
    il.data.dhilEnhance = 3;
    b.performAbility(il, 'enhancedBasic', foes[0], 'turn');
    expect(b.getBuff(il, 'danhengil.squama')).toBeUndefined();
    expect(b.sp).toBe(3);
  });

  it('the policy uses Fulgurant Leap when he can pay 3, otherwise the plain Basic ATK (lee 2026-12-17)', () => {
    const { b, units } = setup([{ kit: danhengil, build: build('danhengil') }], [{ def: sleepy() }]);
    const il = units[0]!;
    expect(danhengil.policy!.chooseAction(kitCtx(b, il)).slot).toBe('enhancedBasic');
    expect(il.data.dhilEnhance).toBe(3);
    b.gainSP(-1);
    expect(danhengil.policy!.chooseAction(kitCtx(b, il)).slot).toBe('basic');
    b.addBuff(il, { id: 'danhengil.squama', name: 'Squama Sacrosancta', kind: 'neutral', maxStacks: 3 }, { source: il });
    expect(danhengil.policy!.chooseAction(kitCtx(b, il)).slot).toBe('enhancedBasic');
  });

  it('Righteous Heart from an Ultimate between turns stays until the end of his next turn', () => {
    const { b, units, foes } = setup([{ kit: danhengil, build: build('danhengil') }], [{ def: sleepy() }]);
    const il = units[0]!;
    b.performAbility(il, 'ult', foes[0], 'ult');
    expect(b.getBuff(il, 'danhengil.righteousHeart')?.stacks).toBe(3);
    emit(b, 'turnEnd', il);
    expect(b.getBuff(il, 'danhengil.righteousHeart')).toBeUndefined();
  });

  it('EX Eidolon: every 5 Skill Points spent by the team = one 6-hit Follow-Up that counts as Basic ATK DMG', () => {
    const { b, units } = setup(
      [{ kit: danhengil, build: build('danhengil', { exEidolon: true }) }, { kit: bronya, build: build('bronya') }],
      [{ def: sleepy() }, { def: sleepy(), id: 'd2' }],
    );
    const il = units[0]!;
    const br = units[1]!;
    b.gainSP(-3, br); // 3 spent
    il.data.dhilEnhance = 2;
    b.gainSP(2, br);
    b.performAbility(il, 'enhancedBasic', undefined, 'turn'); // 2 more = 5
    flushQueue(b);
    const ex = hitsLabelled(b, 'Moonset');
    expect(ex).toHaveLength(12); // 6 hits x 2 enemies
    expect(ex.every((l) => l.type === 'damage' && l.tags.includes('basic') && l.tags.includes('followUp'))).toBe(true);
    expect(b.getBuff(il, 'danhengil.exDmg')).toBeDefined();
    expect(b.getBuff(il, 'danhengil.squama')?.stacks).toBe(1);
  });

  it('A6: CRIT DMG +24% only against Imaginary-weak enemies', () => {
    const { b, units, foes } = setup([{ kit: danhengil, build: build('danhengil') }], [{ def: sleepy({ weaknesses: ['imaginary'] }) }, { def: sleepy({ weaknesses: ['fire'] }), id: 'f' }]);
    const hit = (t: UnitState) => b.getStat(units[0]!, 'critDmg', { attacker: units[0]!, target: t, tags: ['basic'], element: 'imaginary' });
    expect(hit(foes[0]!) - hit(foes[1]!)).toBeCloseTo(0.24);
  });
});

describe('Fu Xuan: Matrix of Prescience', () => {
  it('65% of a hit on a teammate goes to Fu Xuan before DEF; she gets no Energy for it', () => {
    const { b, units, foes } = setup([{ kit: fuxuan, build: build('fuxuan') }, filler('x')], [{ def: sleepy({ baseStats: { hp: 1e9, atk: 1000, spd: 1 } }) }]);
    const [fx, x] = units;
    const hit = enemyHit(b);
    const alone = hit(foes[0]!, x!, 1, 'physical');
    x!.hp = b.maxHp(x!);
    b.performAbility(fx!, 'skill', fx, 'turn');
    expect(b.getBuff(x!, 'fuxuan.knowledge')).toBeDefined();
    const energy = fx!.energy;
    const fxHp = fx!.hp;
    const shared = hit(foes[0]!, x!, 1, 'physical');
    expect(shared.damage).toBeCloseTo(alone.damage * 0.35);
    expect(shared.distributed?.to).toBe(fx);
    expect(fx!.hp).toBeLessThan(fxHp);
    expect(fx!.energy).toBe(energy);
  });

  it('Knowledge: Max HP + 6% of her Max HP (not growing on recast), CRIT Rate +12%, and it ends with the Matrix', () => {
    const { b, units } = setup([{ kit: fuxuan, build: build('fuxuan') }, filler('x')], [{ def: sleepy() }]);
    const [fx, x] = units;
    const fxMax = b.maxHp(fx!);
    const xMax = b.maxHp(x!);
    b.performAbility(fx!, 'skill', fx, 'turn');
    expect(b.maxHp(x!) - xMax).toBeCloseTo(0.06 * fxMax);
    b.performAbility(fx!, 'skill', fx, 'turn');
    expect(b.maxHp(x!) - xMax).toBeCloseTo(0.06 * fxMax);
    expect(b.getStat(x!, 'critRate')).toBeCloseTo(0.05 + 0.12);
    b.removeBuff(fx!, 'fuxuan.matrix');
    expect(b.getBuff(x!, 'fuxuan.knowledge')).toBeUndefined();
  });

  it('Knowledge snapshot: Max HP % buffs from others count, flat HP from other abilities does not (lee 2026-12-17)', () => {
    const { b, units } = setup([{ kit: fuxuan, build: build('fuxuan') }, filler('x')], [{ def: sleepy() }]);
    const [fx, x] = units;
    const plain = b.maxHp(fx!);
    b.addBuff(fx!, { id: 'test.hpPct', name: 'HP%', kind: 'buff', modifiers: [{ stat: 'hpPct', value: 0.5 }] }, { source: x! });
    b.addBuff(fx!, { id: 'test.hpFlat', name: 'Flat HP', kind: 'buff', modifiers: [{ stat: 'hpFlat', value: 5000 }] }, { source: x! });
    const xMax = b.maxHp(x!);
    b.performAbility(fx!, 'skill', fx, 'turn');
    // Her Max HP with the +50% but without the 5000 flat and without her own Knowledge.
    const withPct = b.maxHp(fx!) - 5000 - b.getBuff(fx!, 'fuxuan.knowledge')!.data.hpFlat!;
    expect(b.maxHp(x!) - xMax).toBeCloseTo(0.06 * withPct);
    expect(withPct).toBeGreaterThan(plain);
  });

  it('Misfortune Avoidance: all allies take 18% less DMG', () => {
    const { b, units } = setup([{ kit: fuxuan, build: build('fuxuan') }, filler('x')], [{ def: sleepy() }]);
    expect(b.getStat(units[1]!, 'dmgReduction')).toBeCloseTo(0.18);
  });

  it('HP Restore: at 50% HP or lower she heals 90% of her missing HP, once (Ultimate adds a count)', () => {
    const { b, units, foes } = setup([{ kit: fuxuan, build: build('fuxuan') }], [{ def: sleepy({ baseStats: { hp: 1e9, atk: 1000, spd: 1 } }) }]);
    const fx = units[0]!;
    const max = b.maxHp(fx);
    fx.hp = 0.52 * max;
    enemyHit(b)(foes[0]!, fx, 1, 'physical');
    expect(fx.hp).toBeGreaterThan(0.9 * max);
    expect(b.getBuff(fx, 'fuxuan.hpRestore')).toBeUndefined();
    fx.hp = 0.52 * max;
    enemyHit(b)(foes[0]!, fx, 1, 'physical');
    expect(fx.hp).toBeLessThan(0.5 * max);
  });

  it('HP Restore is an HP reversal, not a heal: Outgoing/Incoming Healing do not change it (lee 2026-12-19)', () => {
    const { b, units, foes } = setup([{ kit: fuxuan, build: build('fuxuan') }], [{ def: sleepy({ baseStats: { hp: 1e9, atk: 1000, spd: 1 } }) }]);
    const fx = units[0]!;
    const max = b.maxHp(fx);
    b.addBuff(fx, { id: 'test.heal', name: 'Heal boosts', kind: 'buff', modifiers: [{ stat: 'healBoost', value: 0.5 }, { stat: 'incomingHealBoost', value: 0.5 }] }, { source: fx });
    let heals = 0;
    b.on('healed', () => heals++);
    fx.hp = 0.52 * max;
    const n0 = b.hpEvents.length;
    enemyHit(b)(foes[0]!, fx, 1, 'physical');
    const events = b.hpEvents.slice(n0);
    const hit = events.find((e) => e.kind === 'hit')!;
    const restore = events.find((e) => e.label === 'Fu Xuan HP Restore')!;
    expect(restore.kind).toBe('set');
    expect(events.some((e) => e.kind === 'heal')).toBe(false);
    expect(fx.hp).toBeCloseTo(hit.hpAfter + 0.9 * (max - hit.hpAfter));
    expect(heals).toBe(0);
  });

  it('E6 tally: keeps counting after the Matrix drops, capped at 120% Max HP, Ultimate adds 200% of it, then resets (lee 2026-12-19)', () => {
    const { b, units, foes } = setup([{ kit: fuxuan, build: build('fuxuan', { eidolon: 6 }) }, filler('x', 1e6)], [{ def: sleepy({ baseStats: { hp: 1e9, atk: 1000, spd: 1 } }) }]);
    const [fx, x] = units;
    expect(fx!.data.fuxuanTally ?? 0).toBe(0);
    b.performAbility(fx!, 'skill', fx, 'turn'); // first Matrix
    b.removeBuff(fx!, 'fuxuan.matrix');
    const hp0 = x!.hp;
    enemyHit(b)(foes[0]!, x!, 1, 'physical');
    expect(fx!.data.fuxuanTally).toBeCloseTo(hp0 - x!.hp); // still tracked with the Matrix down
    const max = b.maxHp(fx!);
    const ultDmg = (tally: number) => {
      fx!.data.fuxuanTally = tally;
      const d0 = damageBy(b, fx!.id);
      b.performAbility(fx!, 'ult', foes[0], 'ult');
      expect(fx!.data.fuxuanTally).toBe(0);
      return damageBy(b, fx!.id) - d0;
    };
    const none = ultDmg(0);
    const half = ultDmg(0.5 * max);
    const over = ultDmg(5 * max);
    expect((over - none) / (half - none)).toBeCloseTo(2.4); // capped at 1.2 x Max HP, x2 each
  });

  it('Technique: the Matrix is up from the start of battle', () => {
    const { b, units } = setup([{ kit: fuxuan, build: build('fuxuan', { technique: true }) }, filler('x')], [{ def: sleepy() }]);
    expect(b.getBuff(units[0]!, 'fuxuan.matrix')?.remaining).toBe(2);
    expect(b.getBuff(units[1]!, 'fuxuan.knowledge')).toBeDefined();
  });
});

describe('Lynx', () => {
  it('policy: Ultimate only when at least one ally is below 60% HP, like Bailu and Natasha (lee 2026-12-19)', () => {
    const { b, units } = setup([{ kit: lynx, build: build('lynx') }, filler('x')], [{ def: sleepy() }]);
    const [lx, x] = units;
    const ctx = kitCtx(b, lx!);
    x!.hp = 0.61 * b.maxHp(x!);
    expect(lynx.policy!.wantsUlt!(ctx)).toBe(false);
    x!.hp = 0.59 * b.maxHp(x!);
    expect(lynx.policy!.wantsUlt!(ctx)).toBe(true);
  });

  it('Skill: Survival Response (Max HP, +500% Aggro on Destruction), heal, and continuous healing at the ally\'s turn starts', () => {
    const { b, units } = setup([{ kit: lynx, build: build('lynx', { traces: { a2: true, a4: true, a6: false } }) }, { kit: danhengil, build: build('danhengil') }], [{ def: sleepy() }]);
    const [lx, il] = units;
    const before = b.maxHp(il!);
    b.performAbility(lx!, 'skill', il, 'turn');
    expect(b.maxHp(il!) - before).toBeCloseTo(0.075 * b.maxHp(lx!) + 200);
    expect(b.getStat(il!, 'tauntPct')).toBeCloseTo(5);
    il!.hp = 1;
    emit(b, 'turnStart', il!);
    expect(il!.hp).toBeCloseTo(1 + (0.036 + 0.045) * b.maxHp(lx!) + 96 + 120);
  });

  it('A6: continuous healing lasts 3 turns', () => {
    const { b, units } = setup([{ kit: lynx, build: build('lynx') }, filler('x')], [{ def: sleepy() }]);
    const [lx, x] = units;
    b.performAbility(lx!, 'skill', x, 'turn');
    expect(b.getBuff(x!, 'lynx.continuousHealing')?.remaining).toBe(3);
  });
});

describe('1.3 light cones', () => {
  it('She Already Shut Her Eyes: the wearer losing HP (also distributed DMG) gives all allies DMG +9%', () => {
    const { b, units, foes } = setup(
      [withLc(fuxuan, 'fuxuan', 'she-already-shut-her-eyes'), filler('x')],
      [{ def: sleepy({ baseStats: { hp: 1e9, atk: 1000, spd: 1 } }) }],
    );
    const [fx, x] = units;
    b.performAbility(fx!, 'skill', fx, 'turn');
    enemyHit(b)(foes[0]!, x!, 1, 'physical');
    expect(b.getBuff(x!, 'lc.sheAlreadyShutHerEyes')).toBeDefined();
    expect(b.getBuff(fx!, 'lc.sheAlreadyShutHerEyes')).toBeDefined();
  });

  it('She Already Shut Her Eyes: the wave-start restore is not a heal, healing boosts do not change it (lee 2026-12-19)', () => {
    const { b, units } = setup([withLc(fuxuan, 'fuxuan', 'she-already-shut-her-eyes'), filler('x')], [{ def: sleepy() }]);
    const x = units[1]!;
    b.addBuff(units[0]!, { id: 'test.ob', name: 'OHB', kind: 'buff', modifiers: [{ stat: 'healBoost', value: 0.5 }] }, { source: units[0]! });
    b.addBuff(x, { id: 'test.ib', name: 'IHB', kind: 'buff', modifiers: [{ stat: 'incomingHealBoost', value: 0.5 }] }, { source: x });
    let heals = 0;
    b.on('healed', () => heals++);
    const max = b.maxHp(x);
    x.hp = 0.5 * max;
    (b as unknown as { emit(e: string, p: unknown): void }).emit('waveStart', { wave: 2 });
    expect(x.hp).toBeCloseTo(0.5 * max + 0.8 * 0.5 * max);
    expect(heals).toBe(0);
  });

  it('Brighter Than the Sun: a stack of Dragon\'s Call after each Basic ATK (enhanced too), max 2', () => {
    const { b, units, foes } = setup([withLc(danhengil, 'danhengil', 'brighter-than-the-sun')], [{ def: sleepy() }]);
    const il = units[0]!;
    b.performAbility(il, 'basic', foes[0], 'turn');
    expect(b.getBuff(il, 'lc.brighterThanTheSun')?.stacks).toBe(1);
    il.data.dhilEnhance = 1;
    b.performAbility(il, 'enhancedBasic', foes[0], 'turn');
    b.performAbility(il, 'basic', foes[0], 'turn');
    expect(b.getBuff(il, 'lc.brighterThanTheSun')?.stacks).toBe(2);
  });

  it('Solitary Healing: Energy when an enemy with the wearer\'s DoT is defeated', () => {
    const wearer = { ...simpleKit({ id: 'n', spd: 1 }), path: 'nihility' as const };
    const energyFromKill = (withDot: boolean) => {
      const { b, units, foes } = setup([withLc(wearer, 'n', 'solitary-healing')], [{ def: sleepy({ baseStats: { hp: 10, atk: 1, spd: 1 } }) }]);
      const n = units[0]!;
      if (withDot) b.addBuff(foes[0]!, { id: 'test.dot', name: 'Test DoT', kind: 'debuff', flags: ['dot'] }, { source: n });
      const before = n.energy;
      b.dealDamage({ source: n, target: foes[0]!, label: 'kill', tags: ['basic'], element: 'physical', scaling: 'atk', multiplier: 100 });
      expect(foes[0]!.alive).toBe(false);
      return n.energy - before;
    };
    expect(energyFromKill(true) - energyFromKill(false)).toBeCloseTo(4);
  });
});
