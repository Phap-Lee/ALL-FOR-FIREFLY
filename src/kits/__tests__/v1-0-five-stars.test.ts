import { describe, expect, it } from 'vitest';
import { valueAt } from '../../core/scaling';
import type { CharacterBuild, CharacterKit, EnemyDef } from '../../core/types';
import { Battle } from '../../engine/battle';
import { simulate } from '../../engine';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { bailu } from '../characters/bailu';
import { natasha } from '../characters/natasha';
import { bronya } from '../characters/bronya';
import { clara } from '../characters/clara';
import { gepard } from '../characters/gepard';
import { himeko } from '../characters/himeko';
import { jingYuan } from '../characters/jingyuan';
import { seele } from '../characters/seele';
import { welt } from '../characters/welt';
import { yanqing } from '../characters/yanqing';
import { V1_0_FIVE_STARS } from '../characters/v1-0-five-stars';
import { CHARACTERS } from '../index';

const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), ...extra });
const bigDummy = (o: Partial<EnemyDef> = {}) => dummyEnemy({ id: 'dummy', rank: 'elite', baseStats: { hp: 1e9, atk: 500, spd: 100 }, ...o });
/** An enemy that never gets a turn in short fights (SPD 1). */
const sleepyDummy = (o: Partial<EnemyDef> = {}) => bigDummy({ baseStats: { hp: 1e9, atk: 500, spd: 1 }, ...o });
const damageBy = (b: Battle, id: string) => b.log.filter((l) => l.type === 'damage' && l.sourceUnitId === id).reduce((s, l) => s + (l.type === 'damage' ? l.damage : 0), 0);
const labelled = (b: Battle, label: string) => b.log.flatMap((l) => (l.type === 'damage' && l.label === label ? [l] : []));

describe('HSR 1.0 5-star batch + Jing Yuan', () => {
  it('registers the 6 standard 5-stars and Jing Yuan', () => {
    expect(V1_0_FIVE_STARS.map((k) => k.id).sort()).toEqual(['bailu', 'clara', 'gepard', 'himeko', 'jingyuan', 'welt', 'yanqing']);
    for (const k of V1_0_FIVE_STARS) expect(CHARACTERS[k.id]).toBe(k);
    expect(new Set(V1_0_FIVE_STARS.map((k) => k.rarity))).toEqual(new Set([5]));
  });

  it.each(V1_0_FIVE_STARS.map((k) => [k.name, k] as const))('%s fights 300 AV without errors and deals damage', (_name, kit: CharacterKit) => {
    const weak = ['physical', 'fire', 'ice', 'lightning', 'wind', 'quantum', 'imaginary'] as const;
    const elite = bigDummy({ weaknesses: [...weak], toughness: 60 });
    const mob = dummyEnemy({ id: 'mob', baseStats: { hp: 20_000, atk: 300, spd: 90 }, toughness: 20, weaknesses: [...weak] });
    for (const eidolon of [0, 6] as const) {
      for (const exEidolon of [false, true]) {
        const b = new Battle({ maxAv: 300 });
        b.addCharacter({ kit, build: build(kit.id, { eidolon, exEidolon }) });
        b.addCharacter({ kit: bronya, build: build('bronya') });
        b.addEnemy({ def: mob, id: 'mob1', respawn: true });
        b.addEnemy({ def: elite });
        b.addEnemy({ def: mob, id: 'mob2', respawn: true });
        expect(() => b.run()).not.toThrow();
        expect(damageBy(b, kit.id)).toBeGreaterThan(0);
      }
    }
  });

  it('level tables match nanoka.cc', () => {
    expect(valueAt(jingYuan.abilities.talent!.params.dmg!, 1)).toBeCloseTo(0.33);
    expect(valueAt(jingYuan.abilities.talent!.params.dmg!, 15)).toBeCloseTo(0.825);
    expect(valueAt(jingYuan.abilities.ult.params.dmg!, 12)).toBeCloseTo(2.16);
    expect(valueAt(welt.abilities.skill.params.chance!, 12)).toBeCloseTo(0.77);
    expect(valueAt(welt.abilities.ult.params.delay!, 15)).toBeCloseTo(0.15);
    expect(valueAt(gepard.abilities.ult.params.flat!, 12)).toBeCloseTo(667.5);
    expect(valueAt(clara.abilities.ult.params.counterBonus!, 12)).toBeCloseTo(1.728);
    expect(valueAt(yanqing.abilities.talent!.params.cr!, 7)).toBeCloseTo(0.18125);
    expect(valueAt(bailu.abilities.talent!.params.flat!, 15)).toBeCloseTo(184.5);
    expect(valueAt(himeko.abilities.talent!.params.dmg!, 12)).toBeCloseTo(1.54);
  });
});

describe('Jing Yuan and Lightning-Lord (summons)', () => {
  /** Damage entries of each Lightning-Lord action, grouped by AV. */
  function llActions(b: Battle): number[][] {
    const byAv = new Map<number, number[]>();
    for (const l of labelled(b, 'Jing Yuan Lightning-Lord')) byAv.set(l.av, [...(byAv.get(l.av) ?? []), l.damage]);
    return [...byAv.values()];
  }

  it('Lightning-Lord acts on its own timeline (60 SPD +10 per hit) and its damage counts for Jing Yuan', () => {
    const b = new Battle({ maxAv: 155 });
    b.addCharacter({ kit: jingYuan, build: build('jingyuan', { technique: false }) });
    b.addEnemy({ def: sleepyDummy() });
    b.run();
    // JY acts at 101.01 AV (99 SPD) with his Skill: +2 hits -> 5 hits, 80 SPD.
    // Lightning-Lord had 10000 - 101.01 x 60 = 3939.4 gauge left -> acts 49.24 AV later, at ~150.25.
    const actions = llActions(b);
    expect(actions).toHaveLength(1);
    expect(actions[0]).toHaveLength(5);
    const ev = b.events.find((e) => e.label === 'Jing Yuan Lightning-Lord')!;
    expect(ev.actorId).toBe('jingyuan');
    expect(ev.av).toBeCloseTo(101.0101 + (10000 - 101.0101 * 60) / 80, 2);
    expect(ev.tags).toContain('followUp');
  });

  it('the summon never shows up as a team member and enemies never target it', () => {
    const res = simulate({
      team: [{ kit: jingYuan, build: build('jingyuan') }],
      enemies: [{ def: bigDummy() }],
      cycles: 3,
    });
    expect(res.units.filter((u) => u.kind === 'ally').map((u) => u.id)).toEqual(['jingyuan']);
    const llDamage = res.events.filter((e) => e.label === 'Jing Yuan Lightning-Lord').reduce((s, e) => s + e.damage, 0);
    expect(llDamage).toBeGreaterThan(0);
    for (const e of res.events) for (const id of Object.keys(e.damageTaken ?? {})) expect(id).toBe('jingyuan');
  });

  it('Technique: 6 hits on the first action', () => {
    const b = new Battle({ maxAv: 160 });
    b.addCharacter({ kit: jingYuan, build: build('jingyuan') });
    b.addEnemy({ def: sleepyDummy() });
    b.run();
    // 3 + 3 (Technique) + 2 (Skill at 101 AV) = 8.
    expect(llActions(b)[0]).toHaveLength(8);
  });

  it('EX Eidolon off by default; on: +240% DMG, Skill adds 2 + 6 hits', () => {
    const run = (exEidolon: boolean) => {
      const b = new Battle({ maxAv: 200 });
      const jy = b.addCharacter({ kit: jingYuan, build: build('jingyuan', { technique: false, exEidolon }) });
      b.addEnemy({ def: sleepyDummy() });
      b.run();
      return { b, jy };
    };
    const off = run(false);
    const on = run(true);
    expect(off.b.getBuff(off.jy, 'jingyuan.enhancedLightningLord')).toBeUndefined();
    expect(on.b.getBuff(on.jy, 'jingyuan.enhancedLightningLord')).toBeDefined();
    // Off: 3 + 2 = 5 hits. On: 3 + 2 + 6 = 11 hits.
    expect(llActions(off.b)[0]).toHaveLength(5);
    expect(llActions(on.b)[0]).toHaveLength(11);
    // Same hit, 240% more DMG Boost.
    const first = (b: Battle) => labelled(b, 'Jing Yuan Glistening Light')[0] ?? labelled(b, 'Jing Yuan Rifting Zenith')[0]!;
    expect(first(on.b).damage / first(off.b).damage).toBeCloseTo(3.4, 1);
  });

  it('EX Eidolon: reaching 30 hits makes Lightning-Lord act at once', () => {
    const b = new Battle({ maxAv: 1000 });
    const jy = b.addCharacter({ kit: jingYuan, build: build('jingyuan', { technique: false, exEidolon: true }) });
    b.addEnemy({ def: sleepyDummy() });
    b.start();
    // Two Ultimates (3 + 12 each) + 3 base = 33 -> capped at 30 -> acts right away.
    jy.energy = 999;
    b.performAbility(jy, 'ult', undefined, 'ult');
    b.performAbility(jy, 'ult', undefined, 'ult');
    const ll = b.units.find((u) => u.kind === 'summon')!;
    expect(b.timeline.avUntilTurn(ll.id)).toBe(0);
    b.run();
    expect(llActions(b)[0]).toHaveLength(30);
  });

  it('a kit without an EX Eidolon ignores the toggle', () => {
    const b = new Battle({ maxAv: 10 });
    b.addCharacter({ kit: seele, build: build('seele', { exEidolon: true }) });
    b.addEnemy({ def: bigDummy() });
    expect(() => b.run()).not.toThrow();
    expect(seele.exEidolon).toBeUndefined();
  });
});

describe('kit mechanics', () => {
  it('Welt: Ultimate Imprisons (delay) and makes every enemy Weightless; Talent hits Slowed enemies', () => {
    const b = new Battle({ maxAv: 50 });
    const w = b.addCharacter({ kit: welt, build: build('welt', { technique: false }) });
    const e = b.addEnemy({ def: sleepyDummy() });
    b.start();
    const before = b.timeline.avUntilTurn(e.id);
    w.energy = 120;
    b.performAbility(w, 'ult', undefined, 'ult');
    expect(b.getBuff(e, 'welt.weightless')).toBeDefined();
    expect(b.timeline.avUntilTurn(e.id)).toBeGreaterThan(before);
    b.performAbility(w, 'basic', e, 'turn');
    expect(labelled(b, 'Welt Time Distortion').length).toBeGreaterThan(0);
  });

  it('Welt A2: the attack on a Weightless enemy already gets its own Retribution stack (lee 2026-12-19)', () => {
    const b = new Battle({ maxAv: 50 });
    const w = b.addCharacter({ kit: welt, build: build('welt', { technique: false }) });
    const ally = b.addCharacter({ kit: { ...simpleKit({ id: 'x', spd: 1 }), policy: { chooseAction: () => ({ slot: 'basic' as const }), wantsUlt: () => false } }, build: build('x') });
    const e = b.addEnemy({ def: sleepyDummy() });
    b.start();
    w.energy = 120;
    b.performAbility(w, 'ult', undefined, 'ult');
    const boostAtHit: number[] = [];
    b.on('beforeHit', ({ req }) => { if (req.source.id === ally.id) boostAtHit.push(b.getStat(ally, 'dmgBoost')); });
    b.performAbility(ally, 'basic', e, 'turn');
    expect(boostAtHit[0]).toBeCloseTo(0.1);
    b.performAbility(ally, 'basic', e, 'turn');
    expect(boostAtHit.at(-1)).toBeCloseTo(0.2);
  });

  it('Clara: Svarog Counters an enemy that attacks her and marks it', () => {
    const b = new Battle({ maxAv: 150 });
    b.addCharacter({ kit: clara, build: build('clara') });
    const e = b.addEnemy({ def: bigDummy({ baseStats: { hp: 1e9, atk: 500, spd: 150 } }) });
    b.run();
    expect(labelled(b, 'Clara Counter').length + labelled(b, 'Clara Enhanced Counter').length).toBeGreaterThan(0);
    expect(b.getBuff(e, 'clara.markOfCounter') ?? labelled(b, 'Clara Svarog Watches Over You').length).toBeTruthy();
  });

  it('Himeko: three Weakness Breaks fill her Charge and the next ally attack triggers Victory Rush', () => {
    const b = new Battle({ maxAv: 400 });
    b.addCharacter({ kit: himeko, build: build('himeko', { technique: false }) });
    for (let i = 0; i < 3; i++) b.addEnemy({ def: sleepyDummy({ toughness: 10, weaknesses: ['fire'] }), id: `e${i}` });
    b.run();
    expect(labelled(b, 'Himeko Victory Rush').length).toBeGreaterThan(0);
  });

  it('Gepard: Ultimate shields the whole team', () => {
    const b = new Battle({ maxAv: 10 });
    const g = b.addCharacter({ kit: gepard, build: build('gepard', { technique: false }) });
    const s = b.addCharacter({ kit: seele, build: build('seele', { technique: false }) });
    b.addEnemy({ def: bigDummy() });
    b.start();
    g.energy = 100;
    b.performAbility(g, 'ult', undefined, 'ult');
    const shield = b.getBuff(s, 'gepard.shield');
    expect(shield?.data.shield).toBeCloseTo(0.45 * b.total(g, 'def') + 600, 3);
  });

  it('Bailu: an Invigorated ally who gets hit is healed', () => {
    const b = new Battle({ maxAv: 120 });
    b.addCharacter({ kit: bailu, build: build('bailu') }); // Technique: Invigoration for everyone
    b.addEnemy({ def: bigDummy({ baseStats: { hp: 1e9, atk: 800, spd: 150 } }) });
    b.run();
    const notes = b.log.flatMap((l) => (l.type === 'note' ? [l.text] : []));
    expect(notes.some((t) => t.startsWith('Bailu Invigoration: healed'))).toBe(true);
  });

  it.each([['Bailu', bailu], ['Natasha', natasha]] as const)('%s: uses her Ultimate only when at least one ally is below 60% HP (lee 2026-12-19)', (_n, kit) => {
    const ults = (hurt: number) => {
      const b = new Battle({ maxAv: 150 });
      const bai = b.addCharacter({ kit, build: build(kit.id, { technique: false }) });
      const ally = b.addCharacter({ kit: { ...simpleKit({ id: 'x', spd: 1 }), policy: { chooseAction: () => ({ slot: 'basic' as const }), wantsUlt: () => false } }, build: build('x') });
      b.addEnemy({ def: sleepyDummy() });
      b.on('battleStart', () => {
        bai.energy = 100;
        ally.hp = b.total(ally, 'hp') * hurt;
      });
      let n = 0;
      b.on('ultUsed', ({ unit }) => { if (unit.id === bai.id) n++; });
      b.run();
      return n;
    };
    expect(ults(1)).toBe(0);
    expect(ults(0.61)).toBe(0);
    expect(ults(0.5)).toBeGreaterThan(0);
  });

  it('Yanqing: the follow-up fizzles when its target died; it never retargets (lee 2026-12-19)', () => {
    const fuas = (targetHp: number) => {
      let n = 0;
      for (let seed = 1; seed <= 20; seed++) {
        const b = new Battle({ maxAv: 1, seed });
        const y = b.addCharacter({ kit: yanqing, build: build('yanqing', { technique: false }) });
        const weak = b.addEnemy({ def: dummyEnemy({ id: 'weak', baseStats: { hp: targetHp, atk: 1, spd: 1 } }) });
        b.addEnemy({ def: sleepyDummy({ id: 'big' }) });
        b.start();
        b.performAbility(y, 'skill', weak, 'turn');
        (b as unknown as { resolveQueue(): void }).resolveQueue();
        n += b.log.filter((l) => l.type === 'damage' && l.label === 'Yanqing One With the Sword').length;
      }
      return n;
    };
    expect(fuas(1e9)).toBeGreaterThan(0); // alive target: the 60% follow-up shows up
    expect(fuas(1)).toBe(0); // the Skill kills it: nothing follows
  });

  it('Yanqing E6: his kill extends Sync and the Ultimate CRIT Rate, not the Ultimate CRIT DMG (lee 2026-12-19)', () => {
    const b = new Battle({ maxAv: 1 });
    const y = b.addCharacter({ kit: yanqing, build: build('yanqing', { eidolon: 6, technique: false }) });
    const weak = b.addEnemy({ def: dummyEnemy({ id: 'weak', baseStats: { hp: 1, atk: 1, spd: 1 } }) });
    const big = b.addEnemy({ def: sleepyDummy({ id: 'big' }) });
    b.start();
    b.performAbility(y, 'skill', big, 'turn'); // Soulsteel Sync
    const sync = b.getBuff(y, 'yanqing.soulsteelSync')!.remaining!;
    y.energy = 140;
    b.performAbility(y, 'ult', weak, 'ult'); // kills: E6 triggers
    expect(b.getBuff(y, 'yanqing.soulsteelSync')!.remaining).toBe(sync + 1);
    expect(b.getBuff(y, 'yanqing.ult')!.remaining).toBe(2);
    expect(b.getBuff(y, 'yanqing.ultCritDmg')!.remaining).toBe(1);
  });

  it('Yanqing: Soulsteel Sync from his Skill is lost when he loses HP', () => {
    const b = new Battle({ maxAv: 10 });
    const y = b.addCharacter({ kit: yanqing, build: build('yanqing') });
    const e = b.addEnemy({ def: bigDummy() });
    b.start();
    b.performAbility(y, 'skill', e, 'turn');
    expect(b.getBuff(y, 'yanqing.soulsteelSync')).toBeDefined();
    // Simulate an enemy hit through the event the engine fires.
    y.hp -= 100;
    (b as unknown as { emit: (n: string, p: unknown) => void }).emit('attacked', { attacker: e, target: y, damage: 100, hpLost: 100 });
    expect(b.getBuff(y, 'yanqing.soulsteelSync')).toBeUndefined();
  });
});
