/**
 * HSR 1.4 content: Jingliu (reworked kit), Topaz & Numby, Guinaifen, the two 1.4 light cones, and the
 * engine piece they needed (the dotDamage event, which Break DoTs fire too).
 */
import { describe, expect, it } from 'vitest';
import { valueAt } from '../../core/scaling';
import type { CharacterBuild, CharacterKit, EnemyDef, UnitState } from '../../core/types';
import { Battle } from '../../engine/battle';
import type { TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { bronya } from '../characters/bronya';
import { guinaifen } from '../characters/guinaifen';
import { jingliu } from '../characters/jingliu';
import { topaz } from '../characters/topaz';
import { countDebuffs } from '../helpers';
import { V1_4_CHARACTERS } from '../characters/v1-4';
import { CHARACTERS, PLANAR_SETS, RELIC_SETS } from '../index';
import { ALL_LIGHT_CONES, LIGHT_CONES } from '../lightcones';

const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), technique: false, ...extra });
const bigDummy = (o: Partial<EnemyDef> = {}) => dummyEnemy({ id: 'dummy', rank: 'elite', baseStats: { hp: 1e9, atk: 500, spd: 100 }, ...o });
const sleepy = (o: Partial<EnemyDef> = {}) => bigDummy({ baseStats: { hp: 1e9, atk: 500, spd: 1 }, ...o });
const damageBy = (b: Battle, id: string) => b.log.reduce((s, l) => s + (l.type === 'damage' && l.sourceUnitId === id ? l.damage : 0), 0);
const hitsLabelled = (b: Battle, text: string) => b.log.filter((l) => l.type === 'damage' && l.label.includes(text));
const emit = (b: Battle, event: 'turnStart' | 'turnEnd', unit: UnitState) => (b as unknown as { emit(e: string, p: unknown): void }).emit(event, { unit });
const summonTurn = (b: Battle, u: UnitState) => (b as unknown as { summonTurn(u: UnitState): void }).summonTurn(u);
type HitFn = (enemy: UnitState, target: UnitState, mult: number, el: 'physical') => { damage: number; hpLost: number };
const enemyHit = (b: Battle): HitFn => (b as unknown as { enemyHitAlly: HitFn }).enemyHitAlly.bind(b);
const withLc = (kit: CharacterKit, id: string, lcId: string, extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({
  kit, build: build(id, { lightCone: { id: lcId, superimposition: 1 }, ...extra }), lightCone: LIGHT_CONES[lcId],
});
/** A do-nothing ally with plain stats to receive hits and pay HP. */
const filler = (id: string, hp = 10_000) => ({ kit: { ...simpleKit({ id, spd: 1, hp }), policy: { chooseAction: () => ({ slot: 'basic' as const }), wantsUlt: () => false } }, build: build(id) });

function setup(team: TeamMemberInput[], enemies: { def: EnemyDef; id?: string }[]): { b: Battle; units: UnitState[]; foes: UnitState[] } {
  const b = new Battle({ maxAv: 1000 });
  const units = team.map((m) => b.addCharacter(m));
  const foes = enemies.map((e) => b.addEnemy(e));
  b.start(team);
  return { b, units, foes };
}

describe('HSR 1.4 catalogue', () => {
  it('registers Jingliu, Topaz & Numby and Guinaifen', () => {
    expect(V1_4_CHARACTERS.map((k) => k.id).sort()).toEqual(['guinaifen', 'jingliu', 'topaz']);
    for (const k of V1_4_CHARACTERS) {
      expect(CHARACTERS[k.id]).toBe(k);
      expect(k.meta.releasedIn).toBe('1.4');
      expect(k.exEidolon).toBeUndefined();
    }
  });

  it('has the two 1.4 light cones, the 5-stars point to them, and there are no 1.4 sets', () => {
    expect(ALL_LIGHT_CONES.filter((l) => l.meta.releasedIn === '1.4').map((l) => l.id).sort()).toEqual(['i-shall-be-my-own-sword', 'worrisome-blissful']);
    expect(LIGHT_CONES[jingliu.signatureLightCone!]?.name).toBe('I Shall Be My Own Sword');
    expect(LIGHT_CONES[topaz.signatureLightCone!]?.name).toBe('Worrisome, Blissful');
    expect([...Object.values(RELIC_SETS), ...Object.values(PLANAR_SETS)].filter((s) => s.meta.releasedIn === '1.4')).toEqual([]);
  });

  it.each(V1_4_CHARACTERS.map((k) => [k.name, k] as const))('%s fights 300 AV without errors (E0, E6, Technique) and deals damage', (_n, kit: CharacterKit) => {
    const weak = ['physical', 'fire', 'ice', 'lightning', 'wind', 'quantum', 'imaginary'] as const;
    for (const [eidolon, technique] of [[0, false], [6, false], [0, true]] as const) {
      const b = new Battle({ maxAv: 300 });
      b.addCharacter({ kit, build: { ...simpleBuild(kit.id), eidolon, technique } });
      b.addCharacter({ kit: bronya, build: simpleBuild('bronya') });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 20_000, atk: 300, spd: 90 }, toughness: 20, weaknesses: ['physical'], attackPattern: { single: 1, aoe: 1 } }), id: 'mob1', respawn: true });
      b.addEnemy({ def: bigDummy({ toughness: 60, weaknesses: [...weak], attackPattern: { single: 1, blast: 1 } }) });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 20_000, atk: 300, spd: 90 }, toughness: 20, weaknesses: ['fire'] }), id: 'mob2', respawn: true });
      expect(() => b.run()).not.toThrow();
      expect(damageBy(b, kit.id)).toBeGreaterThan(0);
    }
  });

  it('level tables match nanoka.cc (checked for every level 1-15 when the kits were written; spot checks here)', () => {
    expect(valueAt(jingliu.abilities.ult.params.dmg!, 12)).toBeCloseTo(1.98);
    expect(valueAt(jingliu.abilities.talent!.params.cr!, 12)).toBeCloseTo(0.52);
    expect(valueAt(jingliu.abilities.talent!.params.cd!, 12)).toBeCloseTo(0.484);
    expect(valueAt(jingliu.abilities.enhancedSkill!.params.adj!, 12)).toBeCloseTo(0.825);
    expect(valueAt(jingliu.abilities.basic.params.dmg!, 7)).toBeCloseTo(0.55);
    expect(valueAt(topaz.abilities.ult.params.cd!, 12)).toBeCloseTo(0.275);
    expect(valueAt(topaz.abilities.talent!.params.dmg!, 12)).toBeCloseTo(1.65);
    expect(valueAt(guinaifen.abilities.skill.params.burn!, 12)).toBeCloseTo(2.400324);
    expect(valueAt(guinaifen.abilities.ult.params.detonate!, 12)).toBeCloseTo(0.96);
    expect(valueAt(guinaifen.abilities.ult.params.dmg!, 12)).toBeCloseTo(1.296);
    expect(valueAt(guinaifen.abilities.talent!.params.vuln!, 12)).toBeCloseTo(0.076);
  });
});

describe('Jingliu (reworked kit)', () => {
  const three = [{ def: sleepy(), id: 'l' }, { def: sleepy(), id: 'm' }, { def: sleepy(), id: 'r' }];

  it('two Skills = 2 Syzygy: she enters Spectral Transmigration with 3, CRIT Rate +50% and a 100% Action Advance', () => {
    const { b, units, foes } = setup([{ kit: jingliu, build: build('jingliu') }], [{ def: sleepy() }]);
    const jl = units[0]!;
    const cr = b.getStat(jl, 'critRate');
    b.performAbility(jl, 'skill', foes[0], 'turn');
    expect(b.getBuff(jl, 'jingliu.spectralTransmigration')).toBeUndefined();
    b.timeline.resetGauge(jl.id);
    b.performAbility(jl, 'skill', foes[0], 'turn');
    expect(b.getBuff(jl, 'jingliu.spectralTransmigration')).toBeDefined();
    expect(b.getBuff(jl, 'jingliu.syzygy')?.stacks).toBe(3);
    expect(b.getStat(jl, 'critRate') - cr).toBeCloseTo(0.5);
    expect(b.timeline.avUntilTurn(jl.id)).toBe(0);
  });

  it('Moon On Glacial River: 5 hits on the main target and each adjacent one, no Skill Point, 1 Syzygy, drains 5% Max HP from teammates for Moonlight', () => {
    const { b, units, foes } = setup([{ kit: jingliu, build: build('jingliu', { technique: true }) }, filler('x'), filler('y'), filler('z')], three);
    const [jl, x] = units;
    b.performAbility(jl!, 'skill', foes[1], 'turn'); // technique 1 + 1 = 2 -> state, 3 Syzygy
    const sp = b.sp;
    const hp = x!.hp;
    b.performAbility(jl!, 'enhancedSkill', foes[1], 'turn');
    expect(b.sp).toBe(sp);
    expect(hp - x!.hp).toBeCloseTo(0.05 * b.maxHp(x!));
    expect(hitsLabelled(b, 'Moon On Glacial River').filter((l) => l.type === 'damage' && l.targetId === 'm')).toHaveLength(5);
    expect(hitsLabelled(b, 'Moon On Glacial River').filter((l) => l.type === 'damage' && l.targetId === 'l')).toHaveLength(5);
    expect(b.getBuff(jl!, 'jingliu.syzygy')?.stacks).toBe(2);
    expect(b.getBuff(jl!, 'jingliu.moonlight')?.stacks).toBe(3);
  });

  it('Basic ATK and the Skill are locked in the state; the state ends at the END of her turn when Syzygy is 0, with all Moonlight', () => {
    const { b, units, foes } = setup([{ kit: jingliu, build: build('jingliu', { technique: true }) }, filler('x')], [{ def: sleepy() }]);
    const jl = units[0]!;
    b.performAbility(jl, 'skill', foes[0], 'turn');
    const ctx = (b as unknown as { meta(u: UnitState): { ctx: never } }).meta(jl).ctx;
    expect(jingliu.abilities.basic.canUse!(ctx)).toBe(false);
    expect(jingliu.abilities.skill.canUse!(ctx)).toBe(false);
    for (let i = 0; i < 3; i++) b.performAbility(jl, 'enhancedSkill', foes[0], 'turn');
    expect(b.getBuff(jl, 'jingliu.syzygy')).toBeUndefined();
    expect(b.getBuff(jl, 'jingliu.spectralTransmigration')).toBeDefined();
    emit(b, 'turnEnd', jl);
    expect(b.getBuff(jl, 'jingliu.spectralTransmigration')).toBeUndefined();
    expect(b.getBuff(jl, 'jingliu.moonlight')).toBeUndefined();
  });

  it('every 20 times allies receive DMG or pay HP she gains 1 Syzygy (each ally once per enemy attack)', () => {
    const { b, units, foes } = setup([{ kit: jingliu, build: build('jingliu') }, filler('x')], [{ def: sleepy() }]);
    const [jl, x] = units;
    const emitAttacked = (t: UnitState) => (b as unknown as { emit(e: string, p: unknown): void }).emit('attacked', { attacker: foes[0], target: t, damage: 1, hpLost: 1 });
    for (let i = 0; i < 19; i++) {
      emitAttacked(x!);
      emitAttacked(x!); // same attack, same ally: counted once
      (b.timeline as unknown as { elapse(dt: number): void }).elapse(1);
    }
    expect(b.getBuff(jl!, 'jingliu.syzygy')).toBeUndefined();
    b.consumeHp(x!, 100, 'test');
    expect(b.getBuff(jl!, 'jingliu.syzygy')?.stacks).toBe(1);
  });

  it('A6: Ultimate DMG +20% in the state; the Ultimate gives 1 Syzygy after the attack', () => {
    const { b, units, foes } = setup([{ kit: jingliu, build: build('jingliu') }], [{ def: sleepy() }]);
    const jl = units[0]!;
    b.performAbility(jl, 'ult', foes[0], 'ult');
    expect(b.getBuff(jl, 'jingliu.syzygy')?.stacks).toBe(1);
    const hit = (t: UnitState) => b.getStat(jl, 'dmgBoost', { attacker: jl, target: t, tags: ['ult'], element: 'ice' });
    const out = hit(foes[0]!);
    b.performAbility(jl, 'ult', foes[0], 'ult'); // 2 Syzygy -> state
    expect(hit(foes[0]!) - out).toBeCloseTo(0.2);
  });
});

describe('Topaz & Numby', () => {
  const two = [{ def: sleepy(), id: 'a' }, { def: sleepy(), id: 'b' }];

  it('Skill: Proof of Debt moves to the new target only, the damage is Skill + Follow-Up ATK DMG in 7 hits, and Numby is Advanced 50%', () => {
    const { b, units, foes } = setup([{ kit: topaz, build: build('topaz') }], two);
    const tz = units[0]!;
    const numby = b.unit(String(tz.data.numbyId))!;
    const before = b.timeline.distanceOf(numby.id);
    b.performAbility(tz, 'skill', foes[1], 'turn');
    expect(b.getBuff(foes[1]!, 'topaz.proofOfDebt')).toBeDefined();
    expect(b.getBuff(foes[0]!, 'topaz.proofOfDebt')).toBeUndefined();
    const hits = hitsLabelled(b, 'Difficulty Paying?');
    expect(hits).toHaveLength(7);
    for (const h of hits) if (h.type === 'damage') expect(h.tags).toEqual(['skill', 'followUp']);
    expect(b.timeline.distanceOf(numby.id)).toBeCloseTo(before - 5000);
  });

  it('Proof of Debt: Follow-Up ATK DMG taken +50%, nothing else', () => {
    const { b, units, foes } = setup([{ kit: topaz, build: build('topaz') }], [{ def: sleepy() }]);
    const tz = units[0]!;
    b.performAbility(tz, 'skill', foes[0], 'turn');
    const vuln = (tags: ('basic' | 'followUp')[]) => b.getStat(foes[0]!, 'vulnerability', { attacker: tz, target: foes[0]!, tags, element: 'fire' });
    expect(vuln(['followUp']) - vuln(['basic'])).toBeCloseTo(0.5);
  });

  it('Numby\'s turn hits the Proof of Debt enemy; Windfall Bonanza! adds 150% in 8 hits and ends after 2 Numby attacks', () => {
    const { b, units, foes } = setup([{ kit: topaz, build: build('topaz') }], two);
    const tz = units[0]!;
    const numby = b.unit(String(tz.data.numbyId))!;
    b.performAbility(tz, 'skill', foes[1], 'turn');
    summonTurn(b, numby);
    const normal = hitsLabelled(b, 'Trotter Market');
    expect(normal).toHaveLength(7);
    for (const h of normal) if (h.type === 'damage') expect(h.targetId).toBe('b');
    const oneNormal = normal.reduce((s, l) => s + (l.type === 'damage' ? l.damage : 0), 0);
    b.performAbility(tz, 'ult', undefined, 'ult');
    b.log.length = 0;
    summonTurn(b, numby);
    const wf = hitsLabelled(b, 'Trotter Market');
    expect(wf).toHaveLength(8);
    // 300% vs 150% multiplier and CRIT DMG +25% (expected crits: 5% + 12% CR traces, 50% CD).
    const total = wf.reduce((s, l) => s + (l.type === 'damage' ? l.damage : 0), 0);
    const cr = b.getStat(tz, 'critRate');
    const cd = b.getStat(tz, 'critDmg');
    expect(total / oneNormal).toBeCloseTo(2 * (1 + cr * (cd + 0.25)) / (1 + cr * cd), 3);
    expect(b.getBuff(tz, 'topaz.windfall')?.stacks).toBe(1);
    summonTurn(b, numby);
    expect(b.getBuff(tz, 'topaz.windfall')).toBeUndefined();
  });

  it('Windfall Bonanza! does not boost her Skill (8 hits, same total, no Windfall use), but A6 gives +10 Energy for it (lee 2026-12-17)', () => {
    const { b, units, foes } = setup([{ kit: topaz, build: build('topaz') }], [{ def: sleepy() }]);
    const tz = units[0]!;
    b.performAbility(tz, 'skill', foes[0], 'turn');
    const plain = hitsLabelled(b, 'Difficulty Paying?').reduce((s, l) => s + (l.type === 'damage' ? l.damage : 0), 0);
    b.performAbility(tz, 'ult', undefined, 'ult');
    b.log.length = 0;
    tz.energy = 0;
    b.performAbility(tz, 'skill', foes[0], 'turn');
    const wf = hitsLabelled(b, 'Difficulty Paying?');
    expect(wf).toHaveLength(8);
    expect(wf.reduce((s, l) => s + (l.type === 'damage' ? l.damage : 0), 0)).toBeCloseTo(plain, 3);
    expect(tz.energy).toBeCloseTo(30 + 10);
    expect(b.getBuff(tz, 'topaz.windfall')?.stacks).toBe(2);
  });

  it('Windfall Bonanza!: her Skill (Skill + Follow-Up ATK) advances Numby only once, 50% (lee 2026-12-19)', () => {
    const { b, units, foes } = setup([{ kit: topaz, build: build('topaz') }], [{ def: sleepy() }]);
    const tz = units[0]!;
    const numby = b.unit(String(tz.data.numbyId))!;
    b.performAbility(tz, 'ult', undefined, 'ult');
    const before = b.timeline.avUntilTurn(numby.id);
    expect(before).toBeGreaterThan(62.5);
    b.performAbility(tz, 'skill', foes[0], 'turn');
    expect(before - b.timeline.avUntilTurn(numby.id)).toBeCloseTo(0.5 * (10000 / b.total(numby, 'spd')));
  });

  it('E1 Debtor: only Follow-Up ATK CRIT DMG on that enemy, a debuff of its own, cleared when Proof of Debt moves (lee 2026-12-19)', () => {
    const ally = simpleKit({ id: 'ally', spd: 1 });
    const { b, units, foes } = setup([{ kit: topaz, build: build('topaz', { eidolon: 1 }) }, { kit: ally, build: simpleBuild('ally') }], two);
    const [tz, al] = units;
    const [a, c] = [foes[0]!, foes[1]!];
    b.performAbility(tz!, 'skill', a, 'turn');
    expect(b.getBuff(a, 'topaz.debtor')?.stacks).toBe(1);
    expect(countDebuffs(a)).toBe(2); // Proof of Debt + Debtor
    const seen: { tags: readonly string[]; cd: number }[] = [];
    b.on('beforeHit', ({ req }) => {
      if (req.target.id !== a.id) return;
      seen.push({ tags: req.tags, cd: (req.extraModifiers ?? []).filter((m) => m.stat === 'critDmg').reduce((s, m) => s + (m.value as number), 0) });
    });
    b.performAbility(al!, 'basic', a, 'turn');
    expect(seen.at(-1)!.cd).toBe(0); // a Basic ATK gets nothing
    b.performAbility(tz!, 'skill', a, 'turn');
    expect(seen.filter((x) => x.tags.includes('followUp')).every((x) => x.cd === 0.25)).toBe(true);
    b.performAbility(tz!, 'skill', c, 'turn'); // Proof of Debt moves -> Debtor clears
    expect(b.getBuff(a, 'topaz.debtor')).toBeUndefined();
  });

  it('no Advance from attacks during Numby\'s own turn; A2 Basic ATK counts as a Follow-Up ATK', () => {
    const { b, units, foes } = setup([{ kit: topaz, build: build('topaz') }], [{ def: sleepy() }]);
    const tz = units[0]!;
    const numby = b.unit(String(tz.data.numbyId))!;
    summonTurn(b, numby);
    expect(b.timeline.distanceOf(numby.id)).toBe(10000);
    b.performAbility(tz, 'basic', foes[0], 'turn'); // still counts as Numby's turn: no Advance
    expect(b.timeline.distanceOf(numby.id)).toBe(10000);
    emit(b, 'turnStart', tz);
    b.performAbility(tz, 'basic', foes[0], 'turn');
    expect(b.timeline.distanceOf(numby.id)).toBe(5000);
    const basics = hitsLabelled(b, 'Deficit');
    for (const h of basics) if (h.type === 'damage') expect(h.tags).toContain('followUp');
  });

  it('a random enemy gets Proof of Debt at battle start when nobody has it', () => {
    const { b, foes } = setup([{ kit: topaz, build: build('topaz') }], two);
    expect(foes.filter((e) => b.getBuff(e, 'topaz.proofOfDebt'))).toHaveLength(1);
  });

  it('A4: +15% DMG only against Fire-weak enemies', () => {
    const { b, units, foes } = setup([{ kit: topaz, build: build('topaz') }], [{ def: sleepy({ weaknesses: ['fire'] }) }, { def: sleepy() }]);
    const tz = units[0]!;
    const boost = (t: UnitState) => b.getStat(tz, 'dmgBoost', { attacker: tz, target: t, tags: ['followUp'], element: 'fire' });
    expect(boost(foes[0]!) - boost(foes[1]!)).toBeCloseTo(0.15);
  });
});

describe('Guinaifen', () => {
  const three = [{ def: sleepy(), id: 'l' }, { def: sleepy(), id: 'm' }, { def: sleepy(), id: 'r' }];

  it('Skill: 120% / 40% Blast and a 100% base chance Burn (218.208% ATK, 2 turns) on all three', () => {
    const { b, units, foes } = setup([{ kit: guinaifen, build: build('guinaifen') }], three);
    b.performAbility(units[0]!, 'skill', foes[1], 'turn');
    for (const e of foes) {
      const burn = b.getBuff(e, 'guinaifen.burn');
      expect(burn?.def.dot?.multiplier).toBeCloseTo(2.18208);
      expect(burn?.remaining).toBe(2);
    }
  });

  it('a Burn dealing damage gives Firekiss (DMG taken +7%, max 3), Break Burn too', () => {
    const { b, units, foes } = setup([{ kit: guinaifen, build: build('guinaifen') }], [{ def: sleepy() }]);
    const g = units[0]!;
    b.performAbility(g, 'skill', foes[0], 'turn');
    emit(b, 'turnStart', foes[0]!);
    b.detonateDots(foes[0]!, 1, { by: g });
    expect(b.getBuff(foes[0]!, 'guinaifen.firekiss')?.stacks).toBe(1);
    b.addBuff(foes[0]!, { id: 'break.burn', name: 'Burn', kind: 'debuff', duration: 2, flags: ['dot', 'breakDot'] }, { source: g });
    b.detonateDots(foes[0]!, 1, { by: g });
    // Her Burn and the Break Burn each went off once more.
    expect(b.getBuff(foes[0]!, 'guinaifen.firekiss')?.stacks).toBe(3);
    expect(b.getStat(foes[0]!, 'vulnerability')).toBeCloseTo(0.21);
  });

  it('Ultimate: hits all enemies, then every Burn on them goes off at 92%', () => {
    const { b, units, foes } = setup([{ kit: guinaifen, build: build('guinaifen') }], three);
    const g = units[0]!;
    b.performAbility(g, 'skill', foes[1], 'turn');
    b.log.length = 0;
    b.performAbility(g, 'ult', foes[1], 'ult');
    expect(hitsLabelled(b, 'Burn (Guinaifen) (Guinaifen Watch This Showstopper)')).toHaveLength(3);
  });

  it('A6: +20% DMG against Burned enemies', () => {
    const { b, units, foes } = setup([{ kit: guinaifen, build: build('guinaifen') }], [{ def: sleepy() }, { def: sleepy() }]);
    const g = units[0]!;
    b.performAbility(g, 'skill', foes[0], 'turn');
    b.removeBuff(foes[1]!, 'guinaifen.burn');
    const boost = (t: UnitState) => b.getStat(g, 'dmgBoost', { attacker: g, target: t, tags: ['basic'], element: 'fire' });
    expect(boost(foes[0]!) - boost(foes[1]!)).toBeCloseTo(0.2);
  });
});

describe('1.4 light cones', () => {
  it('I Shall Be My Own Sword: a teammate hit or paying HP = 1 Eclipse; 3 stacks also ignore 12% DEF; gone after her attack', () => {
    const { b, units, foes } = setup([withLc(jingliu, 'jingliu', 'i-shall-be-my-own-sword'), filler('x')], [{ def: sleepy() }]);
    const [jl, x] = units;
    enemyHit(b)(foes[0]!, x!, 1, 'physical');
    (b as unknown as { emit(e: string, p: unknown): void }).emit('attacked', { attacker: foes[0], target: x, damage: 1, hpLost: 1 });
    expect(b.getBuff(jl!, 'lc.eclipse')?.stacks).toBe(1);
    b.consumeHp(x!, 10, 'test');
    b.consumeHp(x!, 10, 'test');
    expect(b.getBuff(jl!, 'lc.eclipse')?.stacks).toBe(3);
    expect(b.getStat(jl!, 'defIgnore')).toBeCloseTo(0.12);
    b.performAbility(jl!, 'basic', foes[0], 'turn');
    expect(b.getBuff(jl!, 'lc.eclipse')).toBeUndefined();
    expect(b.getStat(jl!, 'defIgnore')).toBeCloseTo(0);
  });

  it('Worrisome, Blissful: Tame after the wearer\'s Follow-Up ATK; each stack gives allies CRIT DMG +12% on that enemy', () => {
    const { b, units, foes } = setup([withLc(topaz, 'topaz', 'worrisome-blissful')], [{ def: sleepy() }]);
    const tz = units[0]!;
    b.performAbility(tz, 'skill', foes[0], 'turn');
    expect(b.getBuff(foes[0]!, 'lc.tame')?.stacks).toBe(1);
    emit(b, 'turnStart', tz);
    b.performAbility(tz, 'basic', foes[0], 'turn');
    expect(b.getBuff(foes[0]!, 'lc.tame')?.stacks).toBe(2);
    const req = { source: tz, target: foes[0]!, label: 't', tags: ['basic' as const], element: 'fire' as const, scaling: 'atk' as const, multiplier: 1, extraModifiers: [] as { stat: string; value: number }[] };
    (b as unknown as { emit(e: string, p: unknown): void }).emit('beforeHit', { req });
    expect(req.extraModifiers.find((m) => m.stat === 'critDmg')?.value).toBeCloseTo(0.24);
  });
});
