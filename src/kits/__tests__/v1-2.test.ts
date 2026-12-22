/**
 * HSR 1.2 content: Blade and Kafka (reworked kits), Luka, the two 1.2 light cones, Longevous
 * Disciple and Broken Keel, plus the engine pieces they needed (DoT detonation, character Bleed,
 * the hpConsumed event, incoming healing, countsApplyTurn, Enhanced Basic levels).
 */
import { describe, expect, it } from 'vitest';
import { valueAt } from '../../core/scaling';
import type { CharacterBuild, CharacterKit, EnemyDef, UnitState } from '../../core/types';
import { Battle } from '../../engine/battle';
import type { TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { blade } from '../characters/blade';
import { bronya } from '../characters/bronya';
import { kafka } from '../characters/kafka';
import { luka } from '../characters/luka';
import { V1_2_CHARACTERS } from '../characters/v1-2';
import { CHARACTERS, PLANAR_SETS, RELIC_SETS } from '../index';
import { ALL_LIGHT_CONES, patienceIsAllYouNeed, theUnreachableSide } from '../lightcones';
import { longevousDisciple } from '../relics/cavern';
import { brokenKeel } from '../relics/planar';
import { resolveLevels } from '../runtime';

const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), technique: false, ...extra });
const bigDummy = (o: Partial<EnemyDef> = {}) => dummyEnemy({ id: 'dummy', rank: 'elite', baseStats: { hp: 1e9, atk: 500, spd: 100 }, ...o });
const sleepy = (o: Partial<EnemyDef> = {}) => bigDummy({ baseStats: { hp: 1e9, atk: 500, spd: 1 }, ...o });
const damageBy = (b: Battle, id: string) => b.log.reduce((s, l) => s + (l.type === 'damage' && l.sourceUnitId === id ? l.damage : 0), 0);
const hitsLabelled = (b: Battle, text: string) => b.log.filter((l) => l.type === 'damage' && l.label.includes(text));
const flushQueue = (b: Battle) => (b as unknown as { resolveQueue(): void }).resolveQueue();
const ehr = { effectHitRate: 3 }; // every base chance lands

function setup(team: TeamMemberInput[], enemies: { def: EnemyDef; id?: string }[]): { b: Battle; units: UnitState[]; foes: UnitState[] } {
  const b = new Battle({ maxAv: 1000 });
  const units = team.map((m) => b.addCharacter(m));
  const foes = enemies.map((e) => b.addEnemy(e));
  b.start(team);
  return { b, units, foes };
}

describe('HSR 1.2 catalogue', () => {
  it('registers Blade, Kafka and Luka', () => {
    expect(V1_2_CHARACTERS.map((k) => k.id).sort()).toEqual(['blade', 'kafka', 'luka']);
    for (const k of V1_2_CHARACTERS) {
      expect(CHARACTERS[k.id]).toBe(k);
      expect(k.meta.releasedIn).toBe('1.2');
    }
  });

  it('has the two 1.2 light cones and the four 1.2 sets', () => {
    expect(ALL_LIGHT_CONES.filter((l) => l.meta.releasedIn === '1.2').map((l) => l.id).sort()).toEqual(['patience-is-all-you-need', 'the-unreachable-side']);
    const sets = [...Object.values(RELIC_SETS), ...Object.values(PLANAR_SETS)].filter((s) => s.meta.releasedIn === '1.2').map((s) => s.id).sort();
    expect(sets).toEqual(['broken-keel', 'longevous-disciple', 'messenger-traversing-hackerspace', 'rutilant-arena']);
  });

  it.each(V1_2_CHARACTERS.map((k) => [k.name, k] as const))('%s fights 300 AV without errors and deals damage', (_n, kit: CharacterKit) => {
    const weak = ['physical', 'fire', 'ice', 'lightning', 'wind', 'quantum', 'imaginary'] as const;
    for (const eidolon of [0, 6] as const) {
      const b = new Battle({ maxAv: 300 });
      b.addCharacter({ kit, build: { ...simpleBuild(kit.id), eidolon } });
      b.addCharacter({ kit: bronya, build: simpleBuild('bronya') });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 20_000, atk: 300, spd: 90 }, toughness: 20, weaknesses: ['physical'] }), id: 'mob1', respawn: true });
      b.addEnemy({ def: bigDummy({ toughness: 60, weaknesses: [...weak] }) });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 20_000, atk: 300, spd: 90 }, toughness: 20, weaknesses: ['wind'] }), id: 'mob2', respawn: true });
      expect(() => b.run()).not.toThrow();
      expect(damageBy(b, kit.id)).toBeGreaterThan(0);
    }
  });

  it('level tables match nanoka.cc', () => {
    expect(valueAt(kafka.abilities.ult.params.dot!, 12)).toBeCloseTo(3.18275);
    expect(valueAt(kafka.abilities.ult.params.detonate!, 12)).toBeCloseTo(1.24);
    expect(valueAt(kafka.abilities.skill.params.detonateMain!, 12)).toBeCloseTo(0.78);
    expect(valueAt(kafka.abilities.skill.params.dmg!, 12)).toBeCloseTo(1.76);
    expect(valueAt(kafka.abilities.talent!.params.dmg!, 12)).toBeCloseTo(1.596);
    expect(valueAt(blade.abilities.skill.params.dmg!, 12)).toBeCloseTo(0.456);
    expect(valueAt(blade.abilities.ult.params.dmg!, 12)).toBeCloseTo(1.62);
    expect(valueAt(blade.abilities.ult.params.tallyMain!, 12)).toBeCloseTo(1.296);
    expect(valueAt(blade.abilities.talent!.params.dmg!, 12)).toBeCloseTo(1.43);
    expect(valueAt(blade.abilities.enhancedBasic!.params.dmg!, 7)).toBeCloseTo(1.43);
    expect(valueAt(luka.abilities.skill.params.cap!, 12)).toBeCloseTo(3.718);
    expect(valueAt(luka.abilities.talent!.params.detonate!, 12)).toBeCloseTo(0.884);
    expect(valueAt(luka.abilities.ult.params.vuln!, 12)).toBeCloseTo(0.216);
    expect(valueAt(luka.abilities.enhancedBasic!.params.uppercut!, 7)).toBeCloseTo(0.88);
  });
});

describe('Engine additions for 1.2', () => {
  it('an Enhanced Basic ATK has the Basic ATK level (E5 raises both)', () => {
    expect(resolveLevels(luka, { ...simpleBuild('luka'), eidolon: 5 }).enhancedBasic).toBe(7);
    expect(resolveLevels(luka, { ...simpleBuild('luka'), eidolon: 4 }).enhancedBasic).toBe(6);
  });

  it('a character Bleed is 24% of the enemy\'s Max HP, capped at 338% of Luka\'s ATK', () => {
    const tick = (hp: number) => {
      const { b, units, foes } = setup([{ kit: luka, build: build('luka', { relicStats: ehr }) }], [{ def: sleepy({ baseStats: { hp, atk: 1, spd: 1 } }) }]);
      b.performAbility(units[0]!, 'skill', foes[0], 'turn');
      expect(b.getBuff(foes[0]!, 'luka.bleed')).toBeDefined();
      return { dmg: b.detonateDots(foes[0]!, 1, { by: units[0]! }), atk: b.total(units[0]!, 'atk') };
    };
    const small = tick(10_000);
    const big = tick(1e9);
    expect(big.dmg / small.dmg).toBeCloseTo((3.38 * big.atk) / (0.24 * 10_000), 3);
  });

  it('DoT detonation: each DoT deals X% of a normal tick, credited to the DoT\'s owner', () => {
    const { b, units, foes } = setup(
      [{ kit: luka, build: build('luka', { relicStats: ehr }) }, { kit: kafka, build: build('kafka', { relicStats: ehr }) }],
      [{ def: sleepy() }],
    );
    const [lk, kf] = units;
    b.performAbility(lk!, 'skill', foes[0], 'turn');
    const full = b.detonateDots(foes[0]!, 1, { by: kf! });
    const before = b.log.length;
    b.performAbility(kf!, 'skill', foes[0], 'turn');
    const det = b.log.slice(before).filter((l) => l.type === 'damage' && l.label.includes('Bleed (Luka) (Kafka'));
    expect(det).toHaveLength(1);
    expect(det[0]!.type === 'damage' && det[0]!.sourceUnitId).toBe('luka');
    expect(det[0]!.type === 'damage' && det[0]!.damage).toBeCloseTo(full * 0.75);
  });

  it('countsApplyTurn: Hellscape covers the Skill turn, so Blade does Skill + 3 Forest of Swords, then Skill again', () => {
    const b = new Battle({ maxAv: 450 });
    b.addCharacter({ kit: blade, build: build('blade') });
    b.addEnemy({ def: sleepy() });
    b.run();
    const slots = b.log.filter((l) => l.type === 'action' && l.unitId === 'blade' && l.kind === 'turn').map((l) => (l.type === 'action' ? l.slot : ''));
    expect(slots.slice(0, 5)).toEqual(['skill', 'enhancedBasic', 'enhancedBasic', 'enhancedBasic', 'skill']);
  });

  it('incoming healing (Blade A4) multiplies heals he receives', () => {
    const { b, units } = setup([{ kit: blade, build: build('blade') }], [{ def: sleepy() }]);
    const bl = units[0]!;
    bl.hp = 1;
    b.heal(bl, bl, 100, 'test');
    expect(bl.hp).toBeCloseTo(1 + 125);
  });
});

describe('Blade', () => {
  it('paying HP builds Charge and the tally; 5 Charges fire the Follow-Up ATK and clear them', () => {
    const { b, units, foes } = setup([{ kit: blade, build: build('blade') }], [{ def: sleepy() }]);
    const bl = units[0]!;
    b.performAbility(bl, 'skill', bl, 'turn');
    expect(b.getBuff(bl, 'blade.charge')?.stacks).toBe(1);
    expect(bl.data.bladeTally).toBeCloseTo(0.3 * b.maxHp(bl));
    for (let i = 0; i < 4; i++) b.performAbility(bl, 'enhancedBasic', foes[0], 'turn');
    flushQueue(b);
    expect(hitsLabelled(b, 'Shuhu')).toHaveLength(3); // one Follow-Up, 3 hits
    expect(b.getBuff(bl, 'blade.charge')).toBeUndefined();
  });

  it('Ultimate: HP set to 50%, the tally adds damage, then A2 halves it', () => {
    const { b, units, foes } = setup([{ kit: blade, build: build('blade') }], [{ def: sleepy() }]);
    const bl = units[0]!;
    bl.data.bladeTally = 1000;
    const before = b.log.length;
    b.performAbility(bl, 'ult', foes[0], 'ult');
    expect(bl.hp).toBeCloseTo(0.5 * b.maxHp(bl));
    // The HP paid (50% of Max HP) went into the tally before the hit, then A2 halved it.
    const t = Math.min(0.9 * b.maxHp(bl), 1000 + 0.5 * b.maxHp(bl));
    expect(bl.data.bladeTally).toBeCloseTo(t / 2);
    const hit = b.log.slice(before).find((l) => l.type === 'damage');
    expect(hit?.type === 'damage' && hit.breakdown?.base).toBeCloseTo(1.5 * b.maxHp(bl) + 1.2 * t);
  });

  it('no Charge when no HP is actually lost (at 1 HP) (lee 2026-12-17)', () => {
    const { b, units } = setup([{ kit: blade, build: build('blade') }], [{ def: sleepy() }]);
    const bl = units[0]!;
    bl.hp = 1;
    b.consumeHp(bl, 100, 'test');
    expect(b.getBuff(bl, 'blade.charge')).toBeUndefined();
    bl.hp = 500;
    b.consumeHp(bl, 100, 'test');
    expect(b.getBuff(bl, 'blade.charge')?.stacks).toBe(1);
  });

  it('Hellscape makes enemies go for Blade (+1000% Aggro)', () => {
    const { b, units } = setup([{ kit: blade, build: build('blade') }], [{ def: sleepy() }]);
    b.performAbility(units[0]!, 'skill', units[0], 'turn');
    expect(b.getStat(units[0]!, 'tauntPct')).toBeCloseTo(10);
  });
});

describe('Kafka', () => {
  it('Talent: a teammate attack queues a Follow-Up (2 uses, 1 back at her turn end), Shocks and detonates (A6)', () => {
    const ally = simpleKit({ id: 'ally', spd: 100 });
    const { b, units, foes } = setup(
      [{ kit: kafka, build: build('kafka', { relicStats: ehr }) }, { kit: ally, build: simpleBuild('ally') }],
      [{ def: sleepy() }],
    );
    const [kf, al] = units;
    const fuas = () => hitsLabelled(b, 'Gentle but Cruel').length / 6; // 6 hits each
    for (let i = 0; i < 3; i++) {
      b.performAbility(al!, 'basic', foes[0], 'turn');
      flushQueue(b);
    }
    expect(fuas()).toBe(2);
    expect(b.getBuff(foes[0]!, 'kafka.shock')).toBeDefined();
    expect(hitsLabelled(b, 'Kafka Thorns').length).toBeGreaterThan(0);
    // Her own attacks do not trigger it.
    kf!.data.kafkaFuaLeft = 2;
    b.performAbility(kf!, 'basic', foes[0], 'turn');
    flushQueue(b);
    expect(fuas()).toBe(2);
  });

  it('Ultimate: Shock on everyone, then every DoT goes off at 120%', () => {
    const { b, units, foes } = setup([{ kit: kafka, build: build('kafka', { relicStats: ehr }) }], [{ def: sleepy() }, { def: sleepy({ id: 'd2' }) }]);
    b.performAbility(units[0]!, 'ult', foes[0], 'ult');
    for (const f of foes) expect(b.getBuff(f, 'kafka.shock')?.remaining).toBe(2);
    expect(hitsLabelled(b, 'Shock (Kafka) (Kafka Twilight Trill)')).toHaveLength(2);
  });

  it('A2: allies with 75%+ Effect Hit Rate get ATK +100%', () => {
    const ally = simpleKit({ id: 'ally', spd: 100 });
    const { b, units } = setup(
      [{ kit: kafka, build: build('kafka') }, { kit: ally, build: { ...simpleBuild('ally'), relicStats: { effectHitRate: 0.75 } } }],
      [{ def: sleepy() }],
    );
    expect(b.getStat(units[1]!, 'atkPct')).toBeCloseTo(1);
    expect(b.getStat(units[0]!, 'atkPct')).toBeCloseTo(0.28); // her own 18% EHR is below 75%
  });
});

describe('Luka', () => {
  it('Enhanced Basic: needs and spends 2 Fighting Will; Rising Uppercut detonates Bleed at 85%', () => {
    const { b, units, foes } = setup([{ kit: luka, build: build('luka', { relicStats: ehr }) }], [{ def: sleepy() }]);
    const lk = units[0]!;
    expect(b.getBuff(lk, 'luka.fightingWill')?.stacks).toBe(1); // starts with 1
    b.performAbility(lk, 'skill', foes[0], 'turn');
    expect(b.getBuff(lk, 'luka.fightingWill')?.stacks).toBe(2);
    const full = b.detonateDots(foes[0]!, 1, { by: lk });
    b.performAbility(lk, 'enhancedBasic', foes[0], 'turn');
    expect(b.getBuff(lk, 'luka.fightingWill')).toBeUndefined();
    const det = hitsLabelled(b, 'Bleed (Luka) (Luka Rising Uppercut)');
    expect(det).toHaveLength(1);
    expect(det[0]!.type === 'damage' && det[0]!.damage).toBeCloseTo(full * 0.85);
    expect(hitsLabelled(b, 'Luka Direct Punch').length).toBeGreaterThanOrEqual(3);
  });

  it('Sky-Shatter Fist: 10 Toughness from the 3 punches together, 10 from the Uppercut, 0 from A6 extras (lee 2026-12-17)', () => {
    const { b, units, foes } = setup([{ kit: luka, build: build('luka') }], [{ def: sleepy({ weaknesses: ['physical'], toughness: 100 }) }]);
    const lk = units[0]!;
    b.addBuff(lk, { id: 'luka.fightingWill', name: 'Fighting Will', kind: 'neutral', maxStacks: 4 }, { source: lk, stacks: 1 });
    const before = foes[0]!.toughness;
    b.performAbility(lk, 'enhancedBasic', foes[0], 'turn');
    expect(before - foes[0]!.toughness).toBeCloseTo(20);
  });

  it('Kafka E1 also lands before her Follow-Up hits', () => {
    const ally = simpleKit({ id: 'ally', spd: 100 });
    const { b, units, foes } = setup(
      [{ kit: kafka, build: build('kafka', { eidolon: 1, relicStats: ehr }) }, { kit: ally, build: simpleBuild('ally') }],
      [{ def: sleepy() }],
    );
    b.performAbility(units[1]!, 'basic', foes[0], 'turn');
    expect(b.getBuff(foes[0]!, 'kafka.e1')).toBeUndefined();
    flushQueue(b);
    expect(b.getBuff(foes[0]!, 'kafka.e1')).toBeDefined();
  });

  it('Ultimate gives 2 Fighting Will and A4 Energy for each stack gained', () => {
    const { b, units, foes } = setup([{ kit: luka, build: build('luka', { relicStats: ehr }) }], [{ def: sleepy() }]);
    const lk = units[0]!;
    lk.energy = 0;
    b.performAbility(lk, 'ult', foes[0], 'ult');
    expect(b.getBuff(lk, 'luka.fightingWill')?.stacks).toBe(3);
    expect(lk.energy).toBeCloseTo(5 + 2 * 3); // Ult 5 + A4 3 per stack
    expect(b.getStat(foes[0]!, 'vulnerability')).toBeCloseTo(0.2);
  });
});

describe('1.2 light cones and relic sets', () => {
  it('The Unreachable Side: DMG +24% after paying HP, gone after the next attack', () => {
    const { b, units, foes } = setup([{ kit: blade, build: build('blade', { lightCone: { id: 'the-unreachable-side', superimposition: 1 } }), lightCone: theUnreachableSide }], [{ def: sleepy() }]);
    const bl = units[0]!;
    b.performAbility(bl, 'skill', bl, 'turn');
    expect(b.getBuff(bl, 'lc.unreachableSide')).toBeDefined();
    b.performAbility(bl, 'basic', foes[0], 'turn');
    expect(b.getBuff(bl, 'lc.unreachableSide')).toBeUndefined();
  });

  it('Patience Is All You Need: hits inflict Erode (counts as Shocked) and attacks stack SPD', () => {
    const { b, units, foes } = setup([{ kit: kafka, build: build('kafka', { lightCone: { id: 'patience-is-all-you-need', superimposition: 1 } }), lightCone: patienceIsAllYouNeed }], [{ def: sleepy() }]);
    b.performAbility(units[0]!, 'basic', foes[0], 'turn');
    expect(b.getBuff(foes[0]!, 'lc.patience.erode')?.def.flags).toContain('shock');
    expect(b.getBuff(units[0]!, 'lc.patience.spd')?.stacks).toBe(1);
  });

  it('Longevous Disciple 4pc: paying HP gives CRIT Rate +8% (2 stacks max)', () => {
    const relics = { id: 'longevous-disciple', pieces: 4 as const };
    const { b, units } = setup([{ kit: blade, build: build('blade', { relicSets: [relics] }), relicSets: [longevousDisciple] }], [{ def: sleepy() }]);
    const bl = units[0]!;
    for (let i = 0; i < 3; i++) b.consumeHp(bl, 10, 'test');
    expect(b.getBuff(bl, 'relic.longevous')?.stacks).toBe(2);
  });

  it('Broken Keel: wearer at 30%+ Effect RES gives all allies CRIT DMG +10%', () => {
    const ally = simpleKit({ id: 'ally', spd: 100 });
    const keel = (res: number) => {
      const { b, units } = setup(
        [{ kit: blade, build: build('blade', { relicSets: [{ id: 'broken-keel', pieces: 2 as const }], relicStats: { effectRes: res } }), relicSets: [brokenKeel] }, { kit: ally, build: simpleBuild('ally') }],
        [{ def: sleepy() }],
      );
      return b.getStat(units[1]!, 'critDmg') - 0.5;
    };
    expect(keel(0)).toBeCloseTo(0); // 10% trace + 10% set = 20%
    expect(keel(0.1)).toBeCloseTo(0.1); // 30%
  });
});
