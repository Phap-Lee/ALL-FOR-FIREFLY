/**
 * The male Trailblazer's three Paths (Destruction, Preservation, Harmony), each its own character,
 * starting at E6 when picked.
 */
import { describe, expect, it } from 'vitest';
import { valueAt } from '../../core/scaling';
import type { BattleEvents, CharacterBuild, CharacterKit, EnemyDef, KitContext, UnitState } from '../../core/types';
import { Battle } from '../../engine/battle';
import type { TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { bronya } from '../characters/bronya';
import { kafka } from '../characters/kafka';
import { TRAILBLAZERS } from '../characters/trailblazer';
import { trailblazerDestruction as tbd } from '../characters/trailblazer-destruction';
import { backupDancerMultiplier, trailblazerHarmony as tbh } from '../characters/trailblazer-harmony';
import { enhancedReady, magmaWill, trailblazerPreservation as tbp } from '../characters/trailblazer-preservation';
import { CHARACTERS } from '../index';
import { emptySlot } from '../../ui/gear';
import { emptyStore, switchCharacter } from '../../ui/presets';
import { realCatalog } from '../../ui/realData';

const NO_TRACES = { a2: false, a4: false, a6: false };
const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), technique: false, ...extra });
const bigDummy = (o: Partial<EnemyDef> = {}) => dummyEnemy({ id: 'dummy', rank: 'elite', baseStats: { hp: 1e9, atk: 500, spd: 1 }, ...o });
const castUlt = (b: Battle, u: UnitState) => {
  u.energy = b.maxEnergy(u);
  (b as unknown as { castQueuedUlt(u: UnitState): void }).castQueuedUlt(u);
};
const ctxOf = (b: Battle, u: UnitState) => (b as unknown as { meta(u: UnitState): { ctx: KitContext } }).meta(u).ctx;
const emit = <E extends keyof BattleEvents>(b: Battle, e: E, p: BattleEvents[E]) => (b as unknown as { emit(e: E, p: BattleEvents[E]): void }).emit(e, p);
const damageLabelled = (b: Battle, label: string) => b.log.filter((l) => l.type === 'damage' && l.label === label) as { damage: number; targetId: string }[];
const filler = (id: string, element: 'quantum' | 'imaginary' = 'quantum'): TeamMemberInput => ({
  kit: { ...simpleKit({ id, spd: 1, element }), policy: { chooseAction: () => ({ slot: 'basic' as const }), wantsUlt: () => false } } as CharacterKit,
  build: build(id),
});

function setup(team: TeamMemberInput[], enemies: { def: EnemyDef; id?: string }[]) {
  const b = new Battle({ maxAv: 1000 });
  const units = team.map((m) => b.addCharacter(m));
  const foes = enemies.map((e) => b.addEnemy(e));
  b.start(team);
  return { b, units, foes };
}
const three = (o: Partial<EnemyDef> = {}) => [{ def: bigDummy(o), id: 'l' }, { def: bigDummy(o), id: 'm' }, { def: bigDummy(o), id: 'r' }];

describe('Trailblazer catalogue', () => {
  it('registers each Path as separate 5★ characters that start at E6 and have no signature light cone, except for Finality', () => {
    expect(TRAILBLAZERS.map((k) => [k.id, k.path, k.element])).toEqual([
      ['trailblazer-destruction', 'destruction', 'physical'],
      ['trailblazer-preservation', 'preservation', 'fire'],
      ['trailblazer-harmony', 'harmony', 'imaginary'],
      ['trailblazer-remembrance', 'remembrance', 'ice'],
      ['trailblazer-elation', 'elation', 'lightning'],
      ['trailblazer-finality', 'finality', 'wind'],
    ]);
    for (const k of TRAILBLAZERS) {
      expect(CHARACTERS[k.id]).toBe(k);
      expect(k.rarity).toBe(5);
      expect(k.defaultEidolon).toBe(6);
      expect(k.signatureLightCone).toBe(k.path === 'finality' ? 'voyage-begins-where-roads-end' : undefined);
    }
  });

  it('Lv80 base stats and Energy match nanoka.cc (base + add x 79)', () => {
    expect(tbd.baseStats).toEqual({ hp: 1203.048, atk: 620.928, def: 460.845, spd: 100 });
    expect(tbp.baseStats).toEqual({ hp: 1241.856, atk: 601.524, def: 606.375, spd: 95 });
    expect(tbh.baseStats).toEqual({ hp: 1086.624, atk: 446.292, def: 679.14, spd: 105 });
    expect([tbd, tbp, tbh].map((k) => k.ultResource.cost)).toEqual([120, 120, 140]);
  });

  it('level tables match nanoka.cc (spot checks at Lv12 / Lv7)', () => {
    expect(valueAt(tbd.abilities.ult.params.single!, 12)).toBeCloseTo(4.8);
    expect(valueAt(tbd.abilities.ult.params.adj!, 12)).toBeCloseTo(1.728);
    expect(valueAt(tbd.abilities.talent!.params.atk!, 12)).toBeCloseTo(0.22);
    expect(valueAt(tbp.abilities.enhancedBasic!.params.dmg!, 7)).toBeCloseTo(1.4625);
    expect(valueAt(tbp.abilities.skill.params.dr!, 12)).toBeCloseTo(0.52);
    expect(valueAt(tbp.abilities.talent!.params.flat!, 12)).toBeCloseTo(89);
    expect(valueAt(tbp.abilities.ult.params.def!, 12)).toBeCloseTo(1.65);
    expect(valueAt(tbh.abilities.ult.params.be!, 12)).toBeCloseTo(0.33);
    expect(valueAt(tbh.abilities.talent!.params.energy!, 12)).toBeCloseTo(11);
  });

  it('picking one in the UI with no preset sets E6 (other 5★ still start at E0)', () => {
    const entry = realCatalog().characters.find((c) => c.id === 'trailblazer-harmony')!;
    expect(entry.defaultEidolon).toBe(6);
    const slot = switchCharacter(emptySlot(), entry.id, emptyStore(), entry);
    expect(slot.eidolon).toBe(6);
    expect(switchCharacter(slot, 'seele', emptyStore(), { rarity: 5 }).eidolon).toBe(0);
  });

  it.each(TRAILBLAZERS.map((k) => [k.name, k] as const))('%s fights 300 AV without errors (E0, E6, Technique)', (_n, kit: CharacterKit) => {
    for (const [eidolon, technique] of [[0, false], [6, false], [0, true], [6, true]] as const) {
      const b = new Battle({ maxAv: 300 });
      b.addCharacter({ kit, build: { ...simpleBuild(kit.id), eidolon, technique } });
      b.addCharacter({ kit: kafka, build: simpleBuild('kafka') });
      b.addCharacter({ kit: bronya, build: simpleBuild('bronya') });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 20_000, atk: 300, spd: 90 }, toughness: 20, weaknesses: ['physical', 'fire', 'imaginary'], attackPattern: { single: 1, aoe: 1 } }), id: 'mob1', respawn: true });
      b.addEnemy({ def: bigDummy({ baseStats: { hp: 1e9, atk: 500, spd: 100 }, toughness: 60, weaknesses: ['physical', 'fire', 'imaginary'], attackPattern: { single: 1, blast: 1 } }) });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 20_000, atk: 300, spd: 90 }, toughness: 20, weaknesses: ['imaginary'] }), id: 'mob2', respawn: true });
      expect(() => b.run()).not.toThrow();
    }
  });
});

describe('Trailblazer (Destruction)', () => {
  it('Ultimate: "Blowout: Farewell Hit" on a lone enemy, "Blowout: RIP Home Run" when it has neighbours', () => {
    const alone = setup([{ kit: tbd, build: build(tbd.id, { traces: NO_TRACES }) }], [{ def: bigDummy() }]);
    castUlt(alone.b, alone.units[0]!);
    expect(damageLabelled(alone.b, 'Trailblazer (Destruction) Blowout: Farewell Hit')).toHaveLength(1);

    const line = setup([{ kit: tbd, build: build(tbd.id, { traces: NO_TRACES }) }], three());
    castUlt(line.b, line.units[0]!);
    const hits = damageLabelled(line.b, 'Trailblazer (Destruction) Blowout: RIP Home Run');
    expect(hits).toHaveLength(3);
    const main = hits.find((h) => h.targetId === 'm')!.damage;
    const side = hits.find((h) => h.targetId === 'l')!.damage;
    expect(main / side).toBeCloseTo(2.7 / 1.62, 5);
  });

  it('A6: the Skill\'s main target takes 25% more DMG', () => {
    const { b, units, foes } = setup([{ kit: tbd, build: build(tbd.id, { traces: { a2: false, a4: false, a6: true } }) }], three());
    b.performAbility(units[0]!, 'skill', foes[1], 'turn');
    const hits = damageLabelled(b, 'Trailblazer (Destruction) RIP Home Run');
    expect(hits.find((h) => h.targetId === 'm')!.damage / hits.find((h) => h.targetId === 'l')!.damage).toBeCloseTo(1.25, 5);
  });

  it('Talent: a Weakness Break gives ATK +20% only after the attack ends (max 2 stacks); A4 adds DEF +10% per stack', () => {
    const { b, units, foes } = setup([{ kit: tbd, build: build(tbd.id, { traces: { a2: false, a4: true, a6: false } }) }], three({ toughness: 10, weaknesses: ['physical'] }));
    const tb = units[0]!;
    b.performAbility(tb, 'skill', foes[1], 'turn');
    // All three broke; the adjacent hits were equal (no ATK change mid-attack).
    const hits = damageLabelled(b, 'Trailblazer (Destruction) RIP Home Run');
    expect(hits.find((h) => h.targetId === 'l')!.damage).toBeCloseTo(hits.find((h) => h.targetId === 'r')!.damage, 6);
    expect(b.getBuff(tb, 'tb-destruction.talent')?.stacks).toBe(2);
    expect(b.getStat(tb, 'atkPct')).toBeCloseTo(0.28 + 0.4);
    expect(b.getStat(tb, 'defPct')).toBeCloseTo(0.125 + 0.2);
  });

  it('E2: heals 5% of his ATK once for every Physical-weak enemy the attack hits (lee 2026-12-18)', () => {
    const foeDefs = [{ def: bigDummy({ weaknesses: ['physical'] }), id: 'l' }, { def: bigDummy({ weaknesses: ['physical'] }), id: 'm' }, { def: bigDummy({ weaknesses: ['fire'] }), id: 'r' }];
    const { b, units, foes } = setup([{ kit: tbd, build: build(tbd.id, { eidolon: 2, traces: NO_TRACES }) }], foeDefs);
    const heals: string[] = [];
    b.on('healed', ({ label }) => heals.push(label));
    b.performAbility(units[0]!, 'skill', foes[1], 'turn');
    expect(heals.filter((l) => l === 'Trailblazer (Destruction) An Unwilling Host')).toHaveLength(2);
  });
});

describe('Trailblazer (Preservation)', () => {
  it('Basic ATK gains Magma Will and Shields every ally; at 4 stacks the Enhanced Basic ATK uses them and recovers 1 Skill Point', () => {
    const { b, units, foes } = setup([{ kit: tbp, build: build(tbp.id, { traces: NO_TRACES }) }, filler('x')], three());
    const [tb, ally] = units as [UnitState, UnitState];
    b.performAbility(tb, 'basic', foes[1], 'turn');
    expect(magmaWill(tb)).toBe(1);
    const shield = b.getBuff(ally, 'tb-preservation.shield')!;
    expect(shield.data.shield).toBeCloseTo(0.06 * b.total(tb, 'def') + 80, 4);
    tb.data.tbpMagma = 4;
    expect(enhancedReady(tb)).toBe(true);
    expect(tbp.policy!.chooseAction(ctxOf(b, tb)).slot).toBe('enhancedBasic');
    const sp = b.sp;
    b.performAbility(tb, 'enhancedBasic', foes[1], 'turn');
    expect(magmaWill(tb)).toBe(0);
    expect(b.sp).toBe(sp + 1);
    expect(damageLabelled(b, 'Trailblazer (Preservation) Ice-Breaking Light (Enhanced)')).toHaveLength(2 + 1 + 1); // 2 hits on the main target, 1 on each adjacent
  });

  it('Ultimate deals ATK + DEF damage to all and makes the next Basic ATK enhanced for free', () => {
    const { b, units, foes } = setup([{ kit: tbp, build: build(tbp.id, { traces: NO_TRACES }) }], three());
    const tb = units[0]!;
    castUlt(b, tb);
    expect(damageLabelled(b, 'Trailblazer (Preservation) War-Flaming Lance')).toHaveLength(3);
    expect(magmaWill(tb)).toBe(0);
    expect(enhancedReady(tb)).toBe(true);
    b.performAbility(tb, 'enhancedBasic', foes[1], 'turn');
    expect(enhancedReady(tb)).toBe(false);
  });

  it('Skill: 50% DMG Reduction, 1 Magma Will, Taunts every enemy; being hit adds Magma Will', () => {
    const { b, units, foes } = setup([{ kit: tbp, build: build(tbp.id, { traces: NO_TRACES }) }], three());
    const tb = units[0]!;
    b.performAbility(tb, 'skill', tb, 'turn');
    expect(b.getStat(tb, 'dmgReduction')).toBeCloseTo(0.5);
    expect(magmaWill(tb)).toBe(1);
    for (const e of foes) expect(e.buffs.some((x) => x.def.flags?.includes('taunt') && x.sourceId === tb.id)).toBe(true);
    emit(b, 'attacked', { attacker: foes[0]!, target: tb, damage: 1, hpLost: 0 });
    expect(magmaWill(tb)).toBe(2);
  });

  it('E4 starts with 4 Magma Will', () => {
    const { units } = setup([{ kit: tbp, build: build(tbp.id, { eidolon: 4 }) }], [{ def: bigDummy() }]);
    expect(magmaWill(units[0]!)).toBe(4);
  });
});

describe('Trailblazer (Harmony)', () => {
  it('Skill hits 5 times (7 at E6, +12 Energy); A4 doubles the first hit\'s Toughness', () => {
    for (const [eidolon, count] of [[0, 5], [6, 7]] as const) {
      const { b, units, foes } = setup([{ kit: tbh, build: build(tbh.id, { eidolon, traces: { a2: false, a4: true, a6: false } }) }], [{ def: bigDummy({ toughness: 1000, weaknesses: ['imaginary'] }) }]);
      const before = foes[0]!.toughness;
      b.performAbility(units[0]!, 'skill', foes[0], 'turn');
      expect(damageLabelled(b, 'Trailblazer (Harmony) Halftime to Make It Rain')).toHaveLength(count);
      expect(before - foes[0]!.toughness).toBeCloseTo(20 + 5 * (count - 1));
    }
  });

  it('Backup Dancer: an ally attack on a Broken enemy deals ONE Super Break made from its Toughness; none without it', () => {
    const { b, units, foes } = setup([{ kit: tbh, build: build(tbh.id, { traces: NO_TRACES }) }, filler('x')], [{ def: bigDummy({ toughness: 10, weaknesses: ['quantum'] }) }]);
    const [tb, ally] = units as [UnitState, UnitState];
    b.performAbility(ally, 'basic', foes[0], 'turn'); // breaks it: no Super Break on the breaking hit
    expect(foes[0]!.broken).toBe(true);
    b.performAbility(ally, 'basic', foes[0], 'turn');
    expect(damageLabelled(b, 'Trailblazer (Harmony) Backup Dancer Super Break')).toHaveLength(0);
    castUlt(b, tb);
    expect(b.getStat(ally, 'breakEffect')).toBeCloseTo(0.3);
    b.performAbility(ally, 'skill', foes[0], 'turn');
    const sb = b.log.filter((l) => l.type === 'damage' && l.label === 'Trailblazer (Harmony) Backup Dancer Super Break') as { sourceUnitId: string }[];
    expect(sb).toHaveLength(1);
    expect(sb[0]!.sourceUnitId).toBe(ally.id);
  });

  it('Super Break sums the Toughness of every hit of the attack on that enemy', () => {
    const run = (hitsWanted: 'basic' | 'skill') => {
      const { b, units, foes } = setup([{ kit: tbh, build: build(tbh.id, { traces: NO_TRACES }) }], [{ def: bigDummy({ toughness: 10, weaknesses: ['imaginary'] }) }]);
      const e = foes[0]!;
      e.toughness = 0;
      e.broken = true;
      castUlt(b, units[0]!);
      b.performAbility(units[0]!, hitsWanted, e, 'turn');
      return damageLabelled(b, 'Trailblazer (Harmony) Backup Dancer Super Break');
    };
    const one = run('basic'); // 10 Toughness
    const five = run('skill'); // 10 + 4 x 5 = 30 Toughness, still ONE instance
    expect(one).toHaveLength(1);
    expect(five).toHaveLength(1);
    expect(five[0]!.damage / one[0]!.damage).toBeCloseTo(3, 5);
  });

  it('A2 Super Break bonus goes by enemy count: 1 enemy +60%, 5 or more +20%', () => {
    const solo = setup([{ kit: tbh, build: build(tbh.id) }], [{ def: bigDummy() }]);
    expect(backupDancerMultiplier(ctxOf(solo.b, solo.units[0]!))).toBeCloseTo(1.6);
    const crowd = setup([{ kit: tbh, build: build(tbh.id) }], [...three(), { def: bigDummy(), id: 'a' }, { def: bigDummy(), id: 'b' }]);
    expect(backupDancerMultiplier(ctxOf(crowd.b, crowd.units[0]!))).toBeCloseTo(1.2);
  });

  it('Talent gives 10 Energy on any Weakness Break; A6 delays the Broken enemy 30% more', () => {
    const { b, units, foes } = setup([{ kit: tbh, build: build(tbh.id, { traces: { a2: false, a4: false, a6: true } }) }, filler('x')], [{ def: bigDummy({ toughness: 10, weaknesses: ['quantum'] }) }]);
    const [tb, ally] = units as [UnitState, UnitState];
    const energy = tb.energy;
    const delays: number[] = [];
    b.on('actionDelayed', ({ pct, source }) => { if (source?.id === tb.id) delays.push(pct); });
    b.performAbility(ally, 'basic', foes[0], 'turn');
    expect(tb.energy - energy).toBeCloseTo(10);
    expect(delays).toEqual([0.3]);
  });

  it('E4: teammates get 15% of her Break Effect', () => {
    const { b, units } = setup([{ kit: tbh, build: build(tbh.id, { eidolon: 4 }) }, filler('x')], [{ def: bigDummy() }]);
    const [tb, ally] = units as [UnitState, UnitState];
    expect(b.getStat(ally, 'breakEffect')).toBeCloseTo(0.15 * b.getStat(tb, 'breakEffect'));
  });
});
