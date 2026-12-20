/**
 * HSR 3.1 content: Tribbie, Mydei, the 3.1 light cones and planar ornaments, and the engine additions they
 * needed (buff flag 'zeroDef', AbilityDef.displayName, attacked.wouldKill).
 */
import { describe, expect, it } from 'vitest';
import { valueAt } from '../../core/scaling';
import type { BattleEvents, CharacterBuild, CharacterKit, DamageLogEntry, EnemyDef, LightConeDef, Path, RelicSetDef, UnitState } from '../../core/types';
import { ZERO_DEF_FLAG } from '../../core/types';
import { Battle } from '../../engine/battle';
import type { TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { aglaea } from '../characters/aglaea';
import { A6_BUFF, CHARGE, TAUNT, VENDETTA, charge, inVendetta, mydei } from '../characters/mydei';
import { sunday } from '../characters/sunday';
import { A2_BUFF, NUMINOSITY, ZONE, tribbie } from '../characters/tribbie';
import { V3_1_CHARACTERS } from '../characters/v3-1';
import { CHARACTERS, PLANAR_SETS, RELIC_SETS } from '../index';
import { ALL_LIGHT_CONES, LIGHT_CONES, flameOfBloodBlazeMyPath, ifTimeWereAFlower, memorysCurtainNeverFalls } from '../lightcones';
import { boneCollectionsSereneDemesne, giantTreeOfRaptBrooding } from '../relics/planar';

const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), technique: false, ...extra });
const bigDummy = (o: Partial<EnemyDef> = {}) => dummyEnemy({ id: 'dummy', rank: 'elite', baseStats: { hp: 1e9, atk: 500, spd: 100 }, ...o });
const sleepy = (o: Partial<EnemyDef> = {}) => bigDummy({ baseStats: { hp: 1e9, atk: 500, spd: 1 }, ...o });
type Internals = { castQueuedUlt(u: UnitState): void; resolveQueue(): void; takeTurn(u: UnitState, extra: boolean): void; performAbility(u: UnitState, slot: string, t: UnitState | undefined, kind: string): void };
const internals = (b: Battle) => b as unknown as Internals;
const noUlts = (b: Battle, fn: () => void) => {
  const allies = b.units.filter((u) => u.side === 'ally' && u.kind === 'character');
  const kept = allies.map((u) => u.energy);
  for (const u of allies) u.energy = 0;
  fn();
  allies.forEach((u, i) => (u.energy = Math.min(b.maxEnergy(u), kept[i]! + u.energy)));
};
const castUlt = (b: Battle, u: UnitState) => {
  u.energy = b.maxEnergy(u);
  internals(b).castQueuedUlt(u);
  noUlts(b, () => internals(b).resolveQueue());
};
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
const fillerKit = (id: string, o: { spd?: number; path?: Path; hp?: number; blast?: boolean } = {}): CharacterKit => ({
  ...simpleKit({ id, spd: o.spd ?? 1, path: o.path, hp: o.hp, basic: { dmg: 1, toughness: 10, ...(o.blast ? { target: 'blast' as const, adj: 1 } : {}) } }),
  // Ultimates only when a test casts one (castUlt fills the Energy; noUlts keeps the bar empty otherwise).
  policy: { chooseAction: () => ({ slot: 'basic' as const }), wantsUlt: () => true },
});
const filler = (id: string, o: Parameters<typeof fillerKit>[1] = {}, extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: fillerKit(id, o), build: build(id, extra) });
const withLc = (m: TeamMemberInput, lc: LightConeDef, s: 1 | 2 | 3 | 4 | 5 = 1): TeamMemberInput => ({ ...m, build: { ...m.build, lightCone: { id: lc.id, superimposition: s } }, lightCone: lc });
const withSet = (m: TeamMemberInput, set: RelicSetDef, pieces: 2 | 4 = 2): TeamMemberInput => ({
  ...m,
  build: { ...m.build, relicSets: [...(m.build.relicSets ?? []), { id: set.id, pieces }] },
  relicSets: [...(m.relicSets ?? []), set],
});

function setup(team: TeamMemberInput[], enemies: { def: EnemyDef; id?: string }[]): { b: Battle; units: UnitState[]; foes: UnitState[] } {
  const b = new Battle({ maxAv: 1000 });
  const units = team.map((m) => b.addCharacter(m));
  const foes = enemies.map((e) => b.addEnemy(e));
  b.start(team);
  return { b, units, foes };
}
const line = (n: number, o: Partial<EnemyDef> = {}) => Array.from({ length: n }, (_, i) => ({ def: sleepy(o), id: `e${i}` }));
const tb = (extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: tribbie, build: build('tribbie', extra) });
const md = (extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: mydei, build: build('mydei', extra) });
const hitsSince = (b: Battle, n: number) => b.log.slice(n).filter((e): e is DamageLogEntry => e.type === 'damage');
const avUntil = (b: Battle, u: UnitState) => (b as unknown as { timeline: { avUntilTurn(id: string): number } }).timeline.avUntilTurn(u.id);

describe('HSR 3.1 catalogue', () => {
  it('registers Tribbie and Mydei (no EX Eidolon) with their signature cones', () => {
    expect(V3_1_CHARACTERS.map((k) => k.id)).toEqual(['tribbie', 'mydei']);
    expect(CHARACTERS.tribbie).toBe(tribbie);
    expect(CHARACTERS.mydei).toBe(mydei);
    for (const k of V3_1_CHARACTERS) {
      expect(k.meta.releasedIn).toBe('3.1');
      expect(k.exEidolon).toBeUndefined();
    }
    expect(LIGHT_CONES[tribbie.signatureLightCone!]).toBe(ifTimeWereAFlower);
    expect(LIGHT_CONES[mydei.signatureLightCone!]).toBe(flameOfBloodBlazeMyPath);
  });

  it('has the three 3.1 light cones and the two 3.1 planar ornaments (no cavern sets) with nanoka Lv80 stats', () => {
    expect(ALL_LIGHT_CONES.filter((l) => l.meta.releasedIn === '3.1').map((l) => l.id).sort()).toEqual([
      'flame-of-blood-blaze-my-path', 'if-time-were-a-flower', 'memorys-curtain-never-falls',
    ]);
    const sets = [...Object.values(RELIC_SETS), ...Object.values(PLANAR_SETS)].filter((s) => s.meta.releasedIn === '3.1');
    expect(sets.map((s) => s.id).sort()).toEqual(['bone-collections-serene-demesne', 'giant-tree-of-rapt-brooding']);
    for (const s of sets) expect(s.kind).toBe('planar');
    expect(ifTimeWereAFlower.baseStats).toEqual({ hp: 1270.08, atk: 529.2, def: 396.9 });
    expect(flameOfBloodBlazeMyPath.baseStats).toEqual({ hp: 1375.92, atk: 476.28, def: 396.9 });
    expect(memorysCurtainNeverFalls.baseStats).toEqual({ hp: 1058.4, atk: 529.2, def: 396.9 });
    expect([ifTimeWereAFlower.path, flameOfBloodBlazeMyPath.path, memorysCurtainNeverFalls.path]).toEqual(['harmony', 'destruction', 'remembrance']);
    for (const lc of [ifTimeWereAFlower, flameOfBloodBlazeMyPath, memorysCurtainNeverFalls]) expect(lc.rarity).toBe(5);
  });

  it('level tables match nanoka.cc (all values checked when written; spot checks here)', () => {
    expect(tribbie.baseStats).toEqual({ hp: 1047.816, atk: 523.908, def: 727.65, spd: 96 });
    expect(mydei.baseStats).toEqual({ hp: 1552.32, atk: 426.888, def: 194.04, spd: 95 });
    const t = tribbie.abilities;
    expect(valueAt(t.basic.params.dmg!, 7)).toBeCloseTo(0.33);
    expect(valueAt(t.basic.params.adj!, 7)).toBeCloseTo(0.165);
    expect(valueAt(t.skill.params.resPen!, 12)).toBeCloseTo(0.264);
    expect(valueAt(t.skill.params.resPen!, 7)).toBeCloseTo(0.195);
    expect(valueAt(t.ult.params.dmg!, 12)).toBeCloseTo(0.33);
    expect(valueAt(t.ult.params.vuln!, 1)).toBeCloseTo(0.15);
    expect(valueAt(t.ult.params.addl!, 12)).toBeCloseTo(0.132);
    expect(valueAt(t.talent!.params.dmg!, 12)).toBeCloseTo(0.198);
    const m = mydei.abilities;
    expect(valueAt(m.basic.params.dmg!, 7)).toBeCloseTo(0.55);
    expect(valueAt(m.skill.params.dmg!, 12)).toBeCloseTo(0.99);
    expect(valueAt(m.skill.params.adj!, 12)).toBeCloseTo(0.55);
    expect(valueAt(m.enhancedSkill!.params.dmg!, 12)).toBeCloseTo(1.21);
    expect(valueAt(m.enhancedSkill!.params.adj!, 12)).toBeCloseTo(0.726);
    expect(valueAt(m.enhancedSkill!.params.godMain!, 12)).toBeCloseTo(3.08);
    expect(valueAt(m.enhancedSkill!.params.godAdj!, 12)).toBeCloseTo(1.848);
    expect(valueAt(m.ult.params.dmg!, 12)).toBeCloseTo(1.728);
    expect(valueAt(m.ult.params.adj!, 12)).toBeCloseTo(1.08);
    expect(valueAt(m.ult.params.heal!, 12)).toBeCloseTo(0.21);
    expect(valueAt(m.talent!.params.heal!, 12)).toBeCloseTo(0.27);
  });

  it('the 3.1 kits fight 500 AV without errors (E0, E6, Technique on/off)', () => {
    for (const [eidolon, technique] of [[0, false], [6, false], [0, true], [6, true]] as const) {
      const b = new Battle({ maxAv: 500 });
      b.addCharacter(withSet(withLc(md({ eidolon, technique, traces: undefined }), flameOfBloodBlazeMyPath), boneCollectionsSereneDemesne));
      b.addCharacter(withSet(withLc(tb({ eidolon, technique, traces: undefined }), ifTimeWereAFlower), giantTreeOfRaptBrooding));
      b.addCharacter(withLc({ kit: aglaea, build: build('aglaea', { eidolon, technique }) }, memorysCurtainNeverFalls));
      b.addCharacter({ kit: sunday, build: build('sunday', { eidolon, technique }) });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 30_000, atk: 300, spd: 90 }, toughness: 20, weaknesses: ['imaginary'], attackPattern: { single: 1, aoe: 1 } }), id: 'mob1', respawn: true });
      b.addEnemy({ def: bigDummy({ baseStats: { hp: 1e9, atk: 300, spd: 100 }, toughness: 160, weaknesses: ['quantum'], attackPattern: { single: 1, blast: 1 } }) });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 30_000, atk: 300, spd: 90 }, toughness: 20, weaknesses: ['wind'] }), id: 'mob2', respawn: true });
      expect(() => b.run()).not.toThrow();
      const labels = b.events.map((e) => e.label);
      expect(labels.some((l) => l!.includes('Kingslayer Be King'))).toBe(true);
      // With no healer, E0 rarely reaches 150 Charge in 500 AV (killing blows clear it); E6 needs only 100.
      if (eidolon === 6) expect(labels.some((l) => l!.includes('Godslayer Be God'))).toBe(true);
      expect(labels.some((l) => l!.includes('Busy as Tribbie'))).toBe(true);
      expect(b.log.some((e) => e.type === 'damage' && e.label === 'Tribbie Zone')).toBe(true);
    }
  });
});

describe('engine additions (3.1)', () => {
  it("buff flag 'zeroDef' sets DEF to 0 while it lasts; the pre-combat sheet is unchanged", () => {
    const { b, units } = setup([filler('a', {}, { relicStats: { defPct: 0.5 } })], line(1));
    const a = units[0]!;
    expect(b.total(a, 'def')).toBeCloseTo(750);
    b.addBuff(a, { id: 'z', name: 'Z', kind: 'buff', flags: [ZERO_DEF_FLAG] }, { source: a });
    expect(b.total(a, 'def')).toBe(0);
    expect(b.sheetTotal(a, 'def')).toBeCloseTo(750);
    b.removeBuff(a, 'z');
    expect(b.total(a, 'def')).toBeCloseTo(750);
  });

  it('attacked.wouldKill flags a killing blow, also at 1 HP when no HP is lost', () => {
    const { b, units, foes } = setup([filler('a')], [{ def: bigDummy({ baseStats: { hp: 1e9, atk: 100_000, spd: 100 } }) }]);
    const seen: BattleEvents['attacked'][] = [];
    b.on('attacked', (ev) => seen.push(ev));
    internals(b).takeTurn(foes[0]!, false);
    expect(seen[0]!.wouldKill).toBe(true);
    expect(units[0]!.hp).toBe(1);
    internals(b).takeTurn(foes[0]!, false);
    expect(seen[1]!.hpLost).toBe(0);
    expect(seen[1]!.wouldKill).toBe(true);
    const weak = setup([filler('a')], [{ def: bigDummy({ baseStats: { hp: 1e9, atk: 1, spd: 100 } }) }]);
    const s2: BattleEvents['attacked'][] = [];
    weak.b.on('attacked', (ev) => s2.push(ev));
    internals(weak.b).takeTurn(weak.foes[0]!, false);
    expect(s2[0]!.wouldKill).toBe(false);
  });
});

describe('Tribbie', () => {
  it('Skill: Numinosity (3 of her turns, counting at her turn start) gives all allies +24% RES PEN; recast when it runs out', () => {
    const { b, units } = setup([tb(), filler('f')], line(1));
    const [t, f] = units;
    use(b, t!, 'skill', t);
    expect(b.getBuff(t!, NUMINOSITY)?.remaining).toBe(3);
    expect(b.getStat(f!, 'resPen')).toBeCloseTo(0.24);
    turn(b, t!);
    expect(b.getBuff(t!, NUMINOSITY)?.remaining).toBe(2);
    turn(b, t!);
    expect(b.getBuff(t!, NUMINOSITY)?.remaining).toBe(1);
    const sp = b.sp;
    turn(b, t!);
    // Ran out at her turn start, so the policy cast the Skill again.
    expect(b.getBuff(t!, NUMINOSITY)?.remaining).toBe(3);
    expect(b.sp).toBe(sp - 1);
  });

  it('Ultimate Zone: enemies take +30% DMG; after an ally attack, 1 Additional DMG per enemy hit on the highest-HP hit enemy, logged as Tribbie\'s', () => {
    const { b, units, foes } = setup([tb({ traces: { a2: false, a4: false, a6: false } }), filler('f', { blast: true })], line(3));
    const [t, f] = units;
    foes[0]!.hp = 5e8;
    foes[2]!.hp = 6e8;
    castUlt(b, t!);
    expect(b.getBuff(t!, ZONE)?.remaining).toBe(2);
    expect(b.getStat(foes[1]!, 'vulnerability')).toBeCloseTo(0.3);
    const n = b.log.length;
    use(b, f!, 'basic', foes[1]);
    const zone = hitsSince(b, n).filter((h) => h.label === 'Tribbie Zone');
    expect(zone).toHaveLength(3);
    for (const z of zone) {
      expect(z.sourceUnitId).toBe('tribbie');
      expect(z.targetId).toBe(foes[1]!.id); // 1e9 HP beats 5e8 / 6e8
      expect(z.tags).toEqual(['additional']);
    }
    // 12% of her Max HP, x1.3 Vulnerability.
    expect(zone[0]!.damage / zone[0]!.breakdown!.base).toBeCloseTo(zone[0]!.breakdown!.dmgBoostMult * zone[0]!.breakdown!.critMult * zone[0]!.breakdown!.defMult * zone[0]!.breakdown!.resMult * 1.3 * zone[0]!.breakdown!.dmgReductionMult * zone[0]!.breakdown!.brokenMult);
    expect(zone[0]!.breakdown!.base).toBeCloseTo(0.12 * b.maxHp(t!));
  });

  it('Zone lasts 2 of her turns; her own attacks trigger it too', () => {
    const { b, units, foes } = setup([tb({ traces: { a2: false, a4: false, a6: false } })], line(1));
    const t = units[0]!;
    const n = b.log.length;
    castUlt(b, t);
    // The Ultimate hit itself (1 enemy) gets 1 instance.
    expect(hitsSince(b, n).filter((h) => h.label === 'Tribbie Zone')).toHaveLength(1);
    turn(b, t);
    expect(b.getBuff(t, ZONE)?.remaining).toBe(1);
    turn(b, t);
    expect(b.getBuff(t, ZONE)).toBeUndefined();
    expect(foes[0]!.alive).toBe(true);
  });

  it('Talent: Follow-Up ATK after another character\'s Ultimate, once per character until her own Ultimate', () => {
    const { b, units } = setup([tb({ traces: { a2: false, a4: false, a6: false } }), filler('f'), filler('g')], line(2));
    const [t, f, g] = units;
    const fuas = () => b.events.filter((e) => e.label === 'Tribbie Busy as Tribbie').length;
    castUlt(b, f!);
    expect(fuas()).toBe(1);
    castUlt(b, f!);
    expect(fuas()).toBe(1);
    castUlt(b, g!);
    expect(fuas()).toBe(2);
    const e = t!.energy;
    castUlt(b, t!);
    expect(fuas()).toBe(2); // her own Ultimate does not trigger it (E0)
    castUlt(b, f!);
    expect(fuas()).toBe(3);
    expect(e).toBeGreaterThan(0);
  });

  it('A2: +72% DMG per Talent Follow-Up (3 stacks); A6: 30 Energy at start, 1.5 per enemy hit by other allies', () => {
    const { b, units, foes } = setup([tb(), filler('f', { blast: true })], line(3));
    const [t, f] = units;
    expect(t!.energy).toBeCloseTo(60 + 30); // 50% start + A6
    const e0 = t!.energy;
    use(b, f!, 'basic', foes[1]);
    expect(t!.energy - e0).toBeCloseTo(4.5);
    for (let i = 0; i < 4; i++) castUlt(b, f!), castUlt(b, t!);
    expect(b.getBuff(t!, A2_BUFF)?.stacks).toBe(3);
    expect(b.getStat(t!, 'dmgBoost')).toBeCloseTo(3 * 0.72);
  });

  it('A4: while the Zone lasts, Max HP + 9% of every ally character\'s Max HP (her own without the bonus)', () => {
    const { b, units } = setup([tb({ traces: { a2: false, a4: true, a6: false } }), filler('f', { hp: 2000 }), filler('g', { hp: 3000 })], line(1));
    const t = units[0]!;
    const before = b.maxHp(t);
    castUlt(b, t);
    expect(b.maxHp(t)).toBeCloseTo(before + 0.09 * (before + 2000 + 3000));
  });

  it('E1: when the attack ends, the attacker deals True DMG = 24% of ALL its DMG (Zone Additional DMG included); E2: +1 instance, x1.2 final multiplier', () => {
    const { b, units, foes } = setup([tb({ eidolon: 2, traces: { a2: false, a4: false, a6: false } }), filler('f', { blast: true })], line(3));
    const [t, f] = units;
    foes[0]!.hp = 5e8;
    foes[2]!.hp = 6e8;
    castUlt(b, t!);
    const n = b.log.length;
    use(b, f!, 'basic', foes[1]);
    const hits = hitsSince(b, n);
    const zone = hits.filter((h) => h.label === 'Tribbie Zone');
    expect(zone).toHaveLength(4);
    for (const z of zone) expect(z.targetId).toBe(foes[1]!.id);
    expect(zone[0]!.breakdown!.base).toBeCloseTo(0.12 * b.maxHp(t!));
    expect(zone[0]!.breakdown!.finalMult).toBeCloseTo(1.2);
    const own = hits.filter((h) => h.sourceUnitId === 'f' && h.tags.includes('basic')).reduce((s, h) => s + h.damage, 0);
    const zoneDmg = zone.reduce((s, h) => s + h.damage, 0);
    const trueDmg = hits.filter((h) => h.tags.includes('trueDmg'));
    expect(trueDmg).toHaveLength(1);
    expect(trueDmg[0]!.sourceUnitId).toBe('f');
    expect(trueDmg[0]!.damage).toBeCloseTo(0.24 * (own + zoneDmg));
    // The True DMG counts toward the attacker's action in the results.
    const fAction = b.events.filter((e) => e.actorId === 'f').at(-1)!;
    expect(fAction.damage).toBeCloseTo(own + trueDmg[0]!.damage);
  });

  it('Zone instances resolve one by one on the highest CURRENT HP; E1 splits its 24% between the Zone\'s targets by their instances', () => {
    const { b, units, foes } = setup([tb({ eidolon: 1, traces: { a2: false, a4: false, a6: false } }), filler('f', { blast: true })], line(2));
    const [t, f] = units;
    castUlt(b, t!);
    foes[0]!.hp = 1e8;
    foes[1]!.hp = 1e8 + 1;
    const n = b.log.length;
    use(b, f!, 'basic', foes[0]);
    const hits = hitsSince(b, n);
    const zone = hits.filter((h) => h.label === 'Tribbie Zone');
    // f's hits leave e1 one HP ahead; the 1st instance goes there, which puts e0 ahead for the 2nd.
    expect(zone.map((z) => z.targetId)).toEqual([foes[1]!.id, foes[0]!.id]);
    const all = hits.filter((h) => !h.tags.includes('trueDmg')).reduce((s, h) => s + h.damage, 0);
    const trueDmg = hits.filter((h) => h.tags.includes('trueDmg'));
    expect(trueDmg).toHaveLength(2);
    expect(trueDmg.reduce((s, h) => s + h.damage, 0)).toBeCloseTo(0.24 * all);
    expect(trueDmg[0]!.damage).toBeCloseTo(0.12 * all);
  });

  it('E4: all allies ignore 18% DEF with Numinosity; E6: her Ultimate is followed by the Follow-Up, which deals +729% DMG', () => {
    const { b, units } = setup([tb({ eidolon: 6, traces: { a2: false, a4: false, a6: false } }), filler('f')], line(1));
    const [t, f] = units;
    use(b, t!, 'skill', t);
    expect(b.getStat(f!, 'defIgnore')).toBeCloseTo(0.18);
    const n = b.log.length;
    castUlt(b, t!);
    expect(b.events.filter((e) => e.label === 'Tribbie Busy as Tribbie')).toHaveLength(1);
    const fua = hitsSince(b, n).find((h) => h.label === 'Tribbie Busy as Tribbie')!;
    expect(fua.breakdown!.dmgBoostMult).toBeCloseTo(1 + 7.29);
  });

  it('Technique: Numinosity for 3 turns at battle start', () => {
    const { b, units } = setup([tb({ technique: true })], line(1));
    expect(b.getBuff(units[0]!, NUMINOSITY)?.remaining).toBe(3);
  });
});

describe('Mydei', () => {
  const noTraces = { a2: false, a4: false, a6: false };

  it('Skill costs no Skill Point, consumes 50% of current HP and gives 1 Charge per 1% of Max HP lost', () => {
    const { b, units } = setup([md({ traces: noTraces })], line(3));
    const m = units[0]!;
    const sp = b.sp;
    turn(b, m);
    expect(b.sp).toBe(sp);
    expect(m.hp).toBeCloseTo(0.5 * b.maxHp(m));
    expect(charge(m)).toBeCloseTo(50);
    expect(b.events.at(-1)!.label).toBe('Mydei Deaths are Legion, Regrets are None');
  });

  it('at 100 Charge: Vendetta (Max HP +50%, DEF 0), heals 25%, acts again at once; leftover Charge stays', () => {
    const { b, units } = setup([md({ traces: noTraces })], line(3));
    const m = units[0]!;
    const max0 = b.maxHp(m);
    m.data[CHARGE] = 60;
    turn(b, m);
    expect(inVendetta(m)).toBe(true);
    expect(charge(m)).toBeCloseTo(10);
    expect(b.maxHp(m)).toBeCloseTo(1.5 * max0);
    expect(b.total(m, 'def')).toBe(0);
    expect(m.hp).toBeCloseTo(0.5 * max0 + 0.25 * 1.5 * max0);
    expect(avUntil(b, m)).toBeCloseTo(0);
  });

  it('in Vendetta he auto-casts Kingslayer (35% current HP); at 150 Charge an extra turn of Godslayer Be God uses 150', () => {
    const { b, units } = setup([md({ traces: noTraces })], line(3));
    const m = units[0]!;
    m.data[CHARGE] = 100;
    turn(b, m); // Skill: +50 -> Vendetta with 50 left
    expect(inVendetta(m)).toBe(true);
    b.setHp(m, b.maxHp(m), 'test');
    m.data[CHARGE] = 140;
    const sp = b.sp;
    const e = m.energy;
    turn(b, m);
    const labels = b.events.slice(-2).map((x) => x.label);
    expect(labels).toEqual(['Mydei Kingslayer Be King', 'Mydei Godslayer Be God']);
    expect(b.events.at(-1)!.extraTurn).toBe(true);
    expect(charge(m)).toBeCloseTo(140 + 35 - 150);
    expect(b.sp).toBe(sp);
    expect(m.energy - e).toBeCloseTo(30 + 10);
  });

  it('Godslayer: 2 hits of 280% / 168% (main 30 + adjacent 20 Toughness); E1: main +30% and the same multiplier on every enemy', () => {
    for (const e1 of [false, true]) {
      const { b, units, foes } = setup([md({ traces: noTraces, eidolon: e1 ? 1 : 0 })], line(5));
      const m = units[0]!;
      m.data[CHARGE] = 100;
      turn(b, m);
      m.data[CHARGE] = 150;
      const n = b.log.length;
      // Godslayer from the queue (Charge checked on the next gain).
      noUlts(b, () => {
        (m.data as Record<string, unknown>).mydeiGodslayerPending = true;
        b.queueExtraTurn(m, { label: 'Mydei Godslayer Be God' });
        internals(b).resolveQueue();
      });
      const hits = hitsSince(b, n);
      const main = foes[2]!;
      const onMain = hits.filter((h) => h.targetId === main.id);
      expect(onMain).toHaveLength(2);
      expect(onMain[0]!.breakdown!.base).toBeCloseTo(0.5 * (e1 ? 3.1 : 2.8) * b.maxHp(m));
      expect(hits.filter((h) => h.targetId === foes[1]!.id)[0]!.breakdown!.base).toBeCloseTo(0.5 * (e1 ? 3.1 : 1.68) * b.maxHp(m));
      expect(hits.filter((h) => h.targetId === foes[0]!.id)).toHaveLength(e1 ? 2 : 0);
      expect(hits.filter((h) => h.targetId === foes[4]!.id)).toHaveLength(e1 ? 2 : 0);
      expect(charge(m)).toBeCloseTo(0);
    }
  });

  it('Ultimate: heals 20%, +20 Charge, hits, Taunts target and adjacent for 2 turns; the next Godslayer aims at that target', () => {
    const { b, units, foes } = setup([md({ traces: noTraces })], line(3));
    const m = units[0]!;
    m.data[CHARGE] = 100;
    turn(b, m); // Vendetta, 50 left
    b.consumeHp(m, 0.5 * m.hp, 'test');
    const hp = m.hp;
    m.data[CHARGE] = 0;
    castUlt(b, m);
    expect(charge(m)).toBeCloseTo(20);
    expect(m.hp).toBeCloseTo(hp + 0.2 * b.maxHp(m));
    for (const f of foes) expect(b.getBuff(f, TAUNT)?.remaining).toBe(2);
    expect(m.data.mydeiUltTarget).toBe(foes[1]!.id);
  });

  it('killing blow in Vendetta: Charge cleared, Vendetta ends, heals 50%; A2 keeps Vendetta (3 times)', () => {
    for (const a2 of [false, true]) {
      const { b, units, foes } = setup([md({ traces: { a2, a4: false, a6: false } })], [{ def: bigDummy({ baseStats: { hp: 1e9, atk: 1e7, spd: 100 } }) }]);
      const m = units[0]!;
      m.data[CHARGE] = 100;
      turn(b, m);
      expect(inVendetta(m)).toBe(true);
      m.data[CHARGE] = 80;
      internals(b).takeTurn(foes[0]!, false);
      expect(charge(m)).toBe(0);
      expect(inVendetta(m)).toBe(a2);
      expect(m.hp).toBeCloseTo(1 + 0.5 * b.maxHp(m));
      expect(m.data.mydeiA2Left).toBe(a2 ? 2 : 3);
    }
  });

  it('A6: above 4,000 Max HP at battle start, each 100 HP gives +1.2% CRIT Rate, +2.5% Charge from enemy DMG, +0.75% healing received', () => {
    const { b, units, foes } = setup([md({ traces: { a2: false, a4: false, a6: true }, relicStats: { hpFlat: 6000 } })], [{ def: bigDummy({ baseStats: { hp: 1e9, atk: 1000, spd: 100 } }) }]);
    const m = units[0]!;
    const steps = Math.floor((b.maxHp(m) - 4000) / 100);
    expect(b.getBuff(m, A6_BUFF)).toBeDefined();
    expect(b.getStat(m, 'critRate') - 0.05).toBeCloseTo(0.012 * steps);
    expect(b.getStat(m, 'incomingHealBoost')).toBeCloseTo(0.0075 * steps);
    const hp = m.hp;
    internals(b).takeTurn(foes[0]!, false);
    expect(charge(m)).toBeCloseTo(((100 * (hp - m.hp)) / b.maxHp(m)) * (1 + 0.025 * steps));
  });

  it('E2: in Vendetta ignores 15% DEF; 40% of healing (in % of Max HP) becomes Charge, at most 40 between actions', () => {
    const { b, units } = setup([md({ traces: noTraces, eidolon: 2 })], line(1));
    const m = units[0]!;
    m.data[CHARGE] = 100;
    turn(b, m);
    expect(b.getStat(m, 'defIgnore')).toBeCloseTo(0.15);
    b.consumeHp(m, 0.9 * m.hp, 'test');
    m.data[CHARGE] = 0;
    m.data.mydeiE2Tally = 0;
    b.heal(m, m, 0.25 * b.maxHp(m), 'test');
    expect(charge(m)).toBeCloseTo(10);
    b.heal(m, m, 1.0 * b.maxHp(m), 'test');
    expect(charge(m)).toBeCloseTo(40);
  });

  it('E6: enters Vendetta at battle start (no heal, no advance) and Godslayer needs only 100 Charge; Technique: +50 Charge, Taunt 1 turn', () => {
    const { b, units, foes } = setup([md({ traces: noTraces, eidolon: 6, technique: true })], line(3));
    const m = units[0]!;
    expect(inVendetta(m)).toBe(true);
    expect(b.getBuff(m, VENDETTA)).toBeDefined();
    expect(charge(m)).toBeCloseTo(50);
    for (const f of foes) expect(b.getBuff(f, TAUNT)?.remaining).toBe(1);
    expect(m.hp).toBeCloseTo(b.maxHp(m) / 1.5);
    m.data[CHARGE] = 80;
    b.setHp(m, b.maxHp(m), 'test');
    turn(b, m); // Kingslayer: +35 -> 115 >= 100
    expect(b.events.at(-1)!.label).toBe('Mydei Godslayer Be God');
    expect(charge(m)).toBeCloseTo(15);
  });
});

describe('3.1 light cones and planar ornaments', () => {
  it('If Time Were a Flower: CRIT DMG +36%; 21 Energy + Presage at battle start; Follow-Up ATK: +12 Energy, Presage (all allies CRIT DMG +48%, 2 turns)', () => {
    const { b, units } = setup([withLc(tb({ traces: { a2: false, a4: false, a6: false } }), ifTimeWereAFlower), filler('f', { path: 'harmony' })], line(1));
    const [t, f] = units;
    expect(t!.energy).toBeCloseTo(60 + 21);
    expect(b.getStat(f!, 'critDmg') - 0.5).toBeCloseTo(0.48);
    turn(b, t!);
    turn(b, t!);
    expect(b.getStat(f!, 'critDmg') - 0.5).toBeCloseTo(0);
    t!.energy = 0;
    const e = t!.energy;
    castUlt(b, f!); // Tribbie's Follow-Up
    expect(b.getStat(f!, 'critDmg') - 0.5).toBeCloseTo(0.48);
    expect(t!.energy - e).toBeCloseTo(12 + 5);
  });

  it('Flame of Blood, Blaze My Path: Max HP +18%, healing received +20%; Skill/Ult pay 6% Max HP for +30% DMG (+30% more above 500 HP)', () => {
    for (const big of [false, true]) {
      const { b, units } = setup([withLc(filler('f', { path: 'destruction' }, { relicStats: big ? { hpFlat: 20000 } : {} }), flameOfBloodBlazeMyPath)], line(1));
      const f = units[0]!;
      expect(b.getStat(f, 'incomingHealBoost')).toBeCloseTo(0.2);
      const max = b.maxHp(f);
      const n = b.log.length;
      use(b, f, 'skill');
      expect(f.hp).toBeCloseTo(max - 0.06 * max);
      const hit = hitsSince(b, n)[0]!;
      expect(hit.breakdown!.dmgBoostMult).toBeCloseTo(big ? 1.6 : 1.3);
      expect(b.getStat(f, 'dmgBoost')).toBeCloseTo(0);
    }
  });

  it('Flame of Blood on Mydei: its HP cost gives Charge too', () => {
    const { b, units } = setup([withLc(md({ traces: { a2: false, a4: false, a6: false } }), flameOfBloodBlazeMyPath)], line(1));
    const m = units[0]!;
    turn(b, m);
    expect(charge(m)).toBeCloseTo(6 + 47);
  });

  it("Memory's Curtain Never Falls: SPD +6%; after the wearer's Skill, all allies (memosprites too) deal +8% DMG for 3 turns", () => {
    const { b, units } = setup([withLc({ kit: aglaea, build: build('aglaea') }, memorysCurtainNeverFalls), filler('f')], line(1));
    const [a, f] = units;
    expect(b.total(a!, 'spd')).toBeCloseTo(102 * 1.06);
    use(b, a!, 'skill');
    const memo = b.memospriteOf(a!)!;
    for (const u of [a!, f!, memo]) expect(b.getBuff(u, 'lc.memorysCurtain')?.remaining).toBe(3);
  });

  it("Bone Collection's Serene Demesne: Max HP +12%; CRIT DMG +28% for the wearer and memosprite at 5,000 Max HP", () => {
    const low = setup([withSet(filler('f'), boneCollectionsSereneDemesne)], line(1));
    expect(low.b.maxHp(low.units[0]!)).toBeCloseTo(1120);
    expect(low.b.getStat(low.units[0]!, 'critDmg')).toBeCloseTo(0.5);
    const hi = setup([withSet({ kit: aglaea, build: build('aglaea', { relicStats: { hpFlat: 4000 } }) }, boneCollectionsSereneDemesne)], line(1));
    const a = hi.units[0]!;
    expect(hi.b.maxHp(a)).toBeGreaterThanOrEqual(5000);
    use(hi.b, a, 'skill');
    const memo = hi.b.memospriteOf(a)!;
    expect(hi.b.getStat(a, 'critDmg') - hi.b.getStat(a, 'critDmg', undefined, { sheetOnly: true })).toBeCloseTo(0.28);
    expect(hi.b.getStat(memo, 'critDmg') - hi.b.getStat(memo, 'critDmg', undefined, { sheetOnly: true })).toBeCloseTo(0.28);
  });

  it('Giant Tree of Rapt Brooding: SPD +6%; Outgoing Healing +12% at 135 SPD, +20% at 180 (not both)', () => {
    for (const [spd, heal] of [[20, 0], [40, 0.12], [90, 0.2]] as const) {
      const { b, units } = setup([withSet(filler('f', { spd: 100 }, { relicStats: { spdFlat: spd } }), giantTreeOfRaptBrooding)], line(1));
      expect(b.getStat(units[0]!, 'healBoost')).toBeCloseTo(heal);
    }
  });
});
