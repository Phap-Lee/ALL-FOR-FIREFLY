/**
 * HSR 3.0 content: The Herta, Aglaea, the Remembrance Trailblazer, the 3.0 light cones and relic sets, and
 * the engine additions they needed (memosprites, base SPD, True DMG / damageDealt).
 */
import { describe, expect, it } from 'vitest';
import { valueAt } from '../../core/scaling';
import type { CharacterBuild, CharacterKit, DamageLogEntry, EnemyDef, LightConeDef, MemospriteDef, Path, RelicSetDef, UnitState } from '../../core/types';
import { Battle } from '../../engine/battle';
import type { TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { simulate } from '../../engine';
import { GARMENTMAKER, GM_SPEED, SEAM_STITCH, SUPREME_STANCE, aglaea } from '../characters/aglaea';
import { argenti } from '../characters/argenti';
import { robin } from '../characters/robin';
import { ruanmei as ruanMei } from '../characters/ruanmei';
import { sunday } from '../characters/sunday';
import { ANSWER, INSPIRATION, INTERPRETATION, interpretation, theHerta } from '../characters/theherta';
import { TRAILBLAZERS } from '../characters/trailblazer';
import { CHARGE, EPIC, MEM, MEM_SUPPORT, trailblazerRemembrance } from '../characters/trailblazer-remembrance';
import { V3_0_CHARACTERS } from '../characters/v3-0';
import { countDebuffs } from '../helpers';
import { CHARACTERS, PLANAR_SETS, RELIC_SETS } from '../index';
import {
  ALL_LIGHT_CONES,
  LIGHT_CONES,
  geniusesGreetings,
  intoTheUnreachableVeil,
  pastSelfInMirror,
  reminiscence,
  shadowburn,
  sweatNowCryLess,
  timeWovenIntoGold,
  victoryInABlink,
} from '../lightcones';
import { heroOfTriumphantSong, poetOfMourningCollapse } from '../relics/cavern';

const NO_TRACES = { a2: false, a4: false, a6: false };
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
const fillerKit = (id: string, o: { spd?: number; path?: Path; element?: CharacterKit['element']; energy?: number } = {}): CharacterKit => ({
  ...simpleKit({ id, spd: o.spd ?? 1, path: o.path, element: o.element }),
  ...(o.energy !== undefined ? { ultResource: { key: 'energy' as const, label: 'Energy', cost: o.energy, max: o.energy } } : {}),
  policy: { chooseAction: () => ({ slot: 'basic' as const }), wantsUlt: () => false },
});
const filler = (id: string, o: Parameters<typeof fillerKit>[1] = {}, extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: fillerKit(id, o), build: build(id, extra) });
const withLc = (m: TeamMemberInput, lc: LightConeDef, s: 1 | 2 | 3 | 4 | 5 = 1): TeamMemberInput => ({ ...m, build: { ...m.build, lightCone: { id: lc.id, superimposition: s } }, lightCone: lc });
const withSet = (m: TeamMemberInput, set: RelicSetDef, pieces: 2 | 4 = 4): TeamMemberInput => ({
  ...m,
  build: { ...m.build, relicSets: [...(m.build.relicSets ?? []), { id: set.id, pieces }] },
  relicSets: [...(m.relicSets ?? []), set],
});

function setup(team: TeamMemberInput[], enemies: { def: EnemyDef; id?: string }[], seed?: number): { b: Battle; units: UnitState[]; foes: UnitState[] } {
  const b = new Battle({ maxAv: 1000, ...(seed !== undefined ? { seed } : {}) });
  const units = team.map((m) => b.addCharacter(m));
  const foes = enemies.map((e) => b.addEnemy(e));
  b.start(team);
  return { b, units, foes };
}
const three = (o: Partial<EnemyDef> = {}) => [{ def: sleepy(o), id: 'l' }, { def: sleepy(o), id: 'm' }, { def: sleepy(o), id: 'r' }];
const ag = (extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: aglaea, build: build('aglaea', extra) });
const th = (extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: theHerta, build: build('the-herta', extra) });
const tb = (extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: trailblazerRemembrance, build: build('trailblazer-remembrance', { eidolon: 0, ...extra }) });
const memoOf = (b: Battle, u: UnitState) => b.memospriteOf(u);
const avUntil = (b: Battle, u: UnitState) => (b as unknown as { timeline: { avUntilTurn(id: string): number } }).timeline.avUntilTurn(u.id);
const hitsSince = (b: Battle, n: number) => b.log.slice(n).filter((e): e is DamageLogEntry => e.type === 'damage');
const hpBuff = (b: Battle, u: UnitState, id: string) => b.getBuff(u, id);

/** A bare memosprite for engine tests: hits the first enemy for 100% ATK on its turns. */
const testMemo = (o: Partial<MemospriteDef> = {}): MemospriteDef => ({
  id: 'test.memo',
  name: 'Memo',
  spd: 50,
  maxHp: 1000,
  taunt: 100,
  action: () => ({
    label: 'Memo Hit',
    tags: ['memosprite'],
    target: 'singleEnemy',
    energy: 10,
    run(memo, target) {
      // eslint-disable-next-line @typescript-eslint/no-use-before-define
      memoBattle?.dealDamage({ source: memo, target, label: 'Memo Hit', tags: ['memosprite'], element: 'quantum', scaling: 'atk', multiplier: 1 });
    },
  }),
  ...o,
});
let memoBattle: Battle | undefined;

describe('HSR 3.0 catalogue', () => {
  it('registers The Herta, Aglaea and the Remembrance Trailblazer (no EX Eidolon) with their signature cones', () => {
    expect(V3_0_CHARACTERS.map((k) => k.id)).toEqual(['the-herta', 'aglaea']);
    expect(CHARACTERS['the-herta']).toBe(theHerta);
    expect(CHARACTERS.aglaea).toBe(aglaea);
    expect(CHARACTERS['trailblazer-remembrance']).toBe(trailblazerRemembrance);
    expect(TRAILBLAZERS).toContain(trailblazerRemembrance);
    for (const k of [...V3_0_CHARACTERS, trailblazerRemembrance]) {
      expect(k.meta.releasedIn).toBe('3.0');
      expect(k.exEidolon).toBeUndefined();
    }
    expect(trailblazerRemembrance.defaultEidolon).toBe(6);
    expect(LIGHT_CONES[theHerta.signatureLightCone!]?.name).toBe('Into the Unreachable Veil');
    expect(LIGHT_CONES[aglaea.signatureLightCone!]?.name).toBe('Time Woven Into Gold');
  });

  it('has the seven 3.0 light cones and the two 3.0 relic sets (no planars) with nanoka Lv80 stats', () => {
    expect(ALL_LIGHT_CONES.filter((l) => l.meta.releasedIn === '3.0').map((l) => l.id).sort()).toEqual([
      'geniuses-greetings', 'into-the-unreachable-veil', 'reminiscence', 'shadowburn', 'sweat-now-cry-less', 'time-woven-into-gold', 'victory-in-a-blink',
    ]);
    const sets = [...Object.values(RELIC_SETS), ...Object.values(PLANAR_SETS)].filter((s) => s.meta.releasedIn === '3.0').map((s) => s.id).sort();
    expect(sets).toEqual(['hero-of-triumphant-song', 'poet-of-mourning-collapse']);
    expect(timeWovenIntoGold.baseStats).toEqual({ hp: 1058.4, atk: 635.04, def: 396.9 });
    expect(intoTheUnreachableVeil.baseStats).toEqual({ hp: 952.56, atk: 635.04, def: 463.05 });
    expect(victoryInABlink.baseStats).toEqual({ hp: 846.72, atk: 476.28, def: 396.9 });
    expect(geniusesGreetings.baseStats).toEqual({ hp: 952.56, atk: 476.28, def: 330.75 });
    expect(sweatNowCryLess.baseStats).toEqual({ hp: 1058.4, atk: 529.2, def: 198.45 });
    expect(shadowburn.baseStats).toEqual({ hp: 846.72, atk: 317.52, def: 264.6 });
    expect(reminiscence.baseStats).toEqual({ hp: 635.04, atk: 423.36, def: 264.6 });
    for (const lc of [timeWovenIntoGold, victoryInABlink, geniusesGreetings, sweatNowCryLess, shadowburn, reminiscence]) expect(lc.path).toBe('remembrance');
    expect(intoTheUnreachableVeil.path).toBe('erudition');
  });

  it('level tables match nanoka.cc (all values checked when written; spot checks here)', () => {
    expect(theHerta.baseStats).toEqual({ hp: 1164.24, atk: 679.14, def: 485.1, spd: 99 });
    expect(aglaea.baseStats).toEqual({ hp: 1241.856, atk: 698.544, def: 485.1, spd: 102 });
    expect(trailblazerRemembrance.baseStats).toEqual({ hp: 1047.816, atk: 543.312, def: 630.63, spd: 103 });
    const h = theHerta.abilities;
    expect(valueAt(h.skill.params.dmg!, 10)).toBeCloseTo(0.7);
    expect(valueAt(h.skill.params.dmg!, 15)).toBeCloseTo(0.875);
    expect(valueAt(h.enhancedSkill!.params.dmg!, 12)).toBeCloseTo(0.88);
    expect(valueAt(h.enhancedSkill!.params.final!, 12)).toBeCloseTo(0.44);
    expect(valueAt(h.ult.params.dmg!, 12)).toBeCloseTo(2.2);
    expect(valueAt(h.ult.params.atk!, 12)).toBeCloseTo(0.88);
    expect(valueAt(h.talent!.params.mainPerStack!, 12)).toBeCloseTo(0.088);
    expect(valueAt(h.talent!.params.otherPerStack!, 12)).toBeCloseTo(0.044);
    const a = aglaea.abilities;
    expect(valueAt(a.skill.params.heal!, 12)).toBeCloseTo(0.55);
    expect(valueAt(a.ult.params.spdPerStack!, 12)).toBeCloseTo(0.16);
    expect(valueAt(a.talent!.params.dmg!, 12)).toBeCloseTo(0.336);
    expect(valueAt(a.talent!.params.hpPct!, 12)).toBeCloseTo(0.704);
    expect(valueAt(a.talent!.params.hpFlat!, 12)).toBeCloseTo(828);
    expect(valueAt(a.memoSkill!.params.dmg!, 6)).toBeCloseTo(1.1);
    expect(valueAt(a.memoSkill!.params.adj!, 6)).toBeCloseTo(0.66);
    expect(valueAt(a.memoTalent!.params.spd!, 6)).toBeCloseTo(55);
    expect(valueAt(a.enhancedBasic!.params.dmg!, 6)).toBeCloseTo(2);
    expect(valueAt(a.enhancedBasic!.params.adj!, 6)).toBeCloseTo(0.9);
    const t = trailblazerRemembrance.abilities;
    expect(valueAt(t.ult.params.dmg!, 12)).toBeCloseTo(2.64);
    expect(valueAt(t.enhancedBasic!.params.dmg!, 6)).toBeCloseTo(1.2);
    expect(valueAt(t.memoSkill!.params.trueDmg!, 6)).toBeCloseTo(0.28);
    expect(valueAt(t.memoSkill!.params.aoe!, 6)).toBeCloseTo(0.9);
    expect(valueAt(t.memoSkill!.params.bounce!, 6)).toBeCloseTo(0.36);
    expect(valueAt(t.memoTalent!.params.cdPct!, 6)).toBeCloseTo(0.12);
    expect(valueAt(t.memoTalent!.params.cdFlat!, 6)).toBeCloseTo(0.24);
    expect(valueAt(t.talent!.params.hpPct!, 12)).toBeCloseTo(0.86);
    expect(valueAt(t.talent!.params.hpFlat!, 12)).toBeCloseTo(688);
  });

  it('the 3.0 kits fight 300 AV without errors (E0, E6, Technique) and memosprite damage counts for the memomaster', () => {
    for (const [eidolon, technique] of [[0, false], [6, false], [0, true], [6, true]] as const) {
      const b = new Battle({ maxAv: 300 });
      b.addCharacter({ ...withSet(withLc(ag({ eidolon, technique, traces: undefined }), timeWovenIntoGold), heroOfTriumphantSong) });
      b.addCharacter(withLc(th({ eidolon, technique, traces: undefined }), intoTheUnreachableVeil));
      b.addCharacter(withSet(withLc(tb({ eidolon, technique, traces: undefined }), victoryInABlink), poetOfMourningCollapse));
      b.addCharacter({ kit: sunday, build: build('sunday', { eidolon, technique }) });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 20_000, atk: 900, spd: 90 }, toughness: 20, weaknesses: ['ice'], attackPattern: { single: 1, aoe: 1 } }), id: 'mob1', respawn: true });
      b.addEnemy({ def: bigDummy({ baseStats: { hp: 1e9, atk: 900, spd: 100 }, toughness: 160, weaknesses: ['lightning'], attackPattern: { single: 1, blast: 1 } }) });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 20_000, atk: 900, spd: 90 }, toughness: 20, weaknesses: ['wind'] }), id: 'mob2', respawn: true });
      expect(() => b.run()).not.toThrow();
      const memoActions = b.events.filter((e) => e.action === 'memosprite');
      expect(memoActions.length).toBeGreaterThan(0);
      // Logged under the memomaster, never under the memosprite's own id.
      for (const e of memoActions) expect(['aglaea', 'trailblazer-remembrance']).toContain(e.actorId);
      const memoIds = new Set(b.units.filter((u) => u.kind === 'memosprite').map((u) => u.id));
      expect(memoIds.size).toBeGreaterThan(0);
      expect(b.events.some((e) => memoIds.has(e.actorId))).toBe(false);
    }
  });
});

describe('engine: memosprites (3.0)', () => {
  const memoSetup = (o: Partial<MemospriteDef> = {}, owner: TeamMemberInput = filler('owner', { spd: 100 }, { relicStats: { critRate: 0.3, spdFlat: 20, hpFlat: 500 } })) => {
    const r = setup([owner, filler('other', { spd: 90 })], three());
    memoBattle = r.b;
    const memo = r.b.summonMemosprite(r.units[0]!, testMemo(o));
    return { ...r, memo };
  };

  it('stands on the right of its memomaster, takes its stats except HP and SPD, and is an ally unit with its own timeline', () => {
    const { b, units, memo } = memoSetup();
    const [owner, other] = units as [UnitState, UnitState];
    expect(memo.kind).toBe('memosprite');
    expect(b.units.indexOf(memo)).toBe(b.units.indexOf(owner) + 1);
    expect(b.memospriteOf(owner)).toBe(memo);
    expect(b.memomasterOf(memo)).toBe(owner);
    expect(b.total(memo, 'atk')).toBeCloseTo(b.total(owner, 'atk'));
    expect(b.getStat(memo, 'critRate')).toBeCloseTo(b.getStat(owner, 'critRate'));
    expect(b.total(memo, 'spd')).toBeCloseTo(50);
    expect(b.maxHp(memo)).toBeCloseTo(1000);
    expect(b.allies(other)).toContain(memo);
    expect(b.adjacent(owner)).toContain(memo);
    expect(b.turnOrder()).toContain(memo);
    // Summoning the same memosprite again returns it unchanged.
    expect(b.summonMemosprite(owner, testMemo())).toBe(memo);
  });

  it('takes real turns (turn events, buff countdowns), logs its action under the memomaster and gives it the Energy', () => {
    const { b, units, memo, foes } = memoSetup();
    const owner = units[0]!;
    const starts: string[] = [];
    b.on('turnStart', ({ unit }) => starts.push(unit.id));
    b.addBuff(memo, { id: 'x', name: 'x', kind: 'buff', duration: 1 }, { source: memo });
    const e0 = owner.energy;
    turn(b, memo);
    expect(starts).toEqual([memo.id]);
    expect(b.getBuff(memo, 'x')).toBeUndefined();
    expect(owner.energy).toBeCloseTo(e0 + 10);
    const ev = b.events.at(-1)!;
    expect(ev.action).toBe('memosprite');
    expect(ev.actorId).toBe(owner.id);
    expect(ev.damage).toBeGreaterThan(0);
    expect(foes[0]!.hp).toBeLessThan(1e9);
    expect(simulate).toBeTypeOf('function');
  });

  it('removeMemosprite takes it off the field and fires memospriteRemoved', () => {
    const { b, units, memo } = memoSetup();
    const seen: string[] = [];
    b.on('memospriteRemoved', ({ unit, reason }) => seen.push(`${unit.id}:${reason}`));
    b.addBuff(memo, { id: 'x', name: 'x', kind: 'buff' }, { source: memo });
    b.removeMemosprite(memo, 'test');
    expect(seen).toEqual([`${memo.id}:test`]);
    expect(b.memospriteOf(units[0]!)).toBeUndefined();
    expect(b.turnOrder()).not.toContain(memo);
    expect(memo.buffs).toHaveLength(0);
    expect(b.allies(units[0]!)).not.toContain(memo);
  });

  it('relic sets: only unconditional set bonuses are inherited; light cone stats are', () => {
    const owner = withSet(withSet(withLc(filler('owner', { path: 'remembrance' }), sweatNowCryLess), RELIC_SETS['musketeer-of-wild-wheat']!, 4), RELIC_SETS['hunter-of-glacial-forest']!, 2);
    const { b, units, memo } = memoSetup({}, owner);
    // Musketeer 2pc ATK +12% (static) yes, its 4pc SPD no (SPD is the memosprite's own), Basic ATK DMG (conditional) no.
    expect(b.getStat(memo, 'atkPct')).toBeCloseTo(b.getStat(units[0]!, 'atkPct'));
    expect(b.getStat(memo, 'iceDmgBoost')).toBeCloseTo(0.1);
    expect(b.getStat(memo, 'critRate')).toBeCloseTo(b.getStat(units[0]!, 'critRate'));
    const foe = b.units.find((u) => u.side === 'enemy')!;
    const basicHit = (attacker: UnitState) => ({ attacker, target: foe, tags: ['basic' as const], element: 'ice' as const });
    expect(b.getStat(units[0]!, 'dmgBoost', basicHit(units[0]!)) - b.getStat(units[0]!, 'dmgBoost')).toBeCloseTo(0.1);
    expect(b.getStat(memo, 'dmgBoost', basicHit(memo)) - b.getStat(memo, 'dmgBoost')).toBeCloseTo(0);
    expect(b.total(memo, 'spd')).toBeCloseTo(50);
  });

  it('enemies can attack memosprites; their HP stays out of the survival results', () => {
    const { b, memo } = memoSetup({ taunt: 1e6 });
    const foe = b.units.find((u) => u.side === 'enemy')!;
    foe.alive && turn(b, foe);
    expect(memo.hp).toBeLessThan(1000);
    expect(memo.hp).toBeGreaterThanOrEqual(1);
    expect(b.hpEvents.some((e) => e.targetId === memo.id)).toBe(false);
  });

  it('spdBase adds to base SPD before SPD%', () => {
    const { b, units } = setup([filler('a', { spd: 100 })], [{ def: sleepy() }]);
    const a = units[0]!;
    b.addBuff(a, { id: 's', name: 's', kind: 'buff', modifiers: [{ stat: 'spdBase', value: 12 }, { stat: 'spdPct', value: 0.1 }, { stat: 'spdFlat', value: 5 }] }, { source: a });
    expect(b.total(a, 'spd')).toBeCloseTo(112 * 1.1 + 5);
  });

  it('True DMG (tag trueDmg) deals exactly its amount, fires damageDealt, and no on-hit effects', () => {
    const { b, units, foes } = setup([filler('a')], [{ def: sleepy() }]);
    const seen: string[] = [];
    let afterHits = 0;
    b.on('damageDealt', ({ result }) => seen.push(result.request.label));
    b.on('afterHit', () => afterHits++);
    const hp = foes[0]!.hp;
    b.dealDamage({ source: units[0]!, target: foes[0]!, label: 'true', tags: ['trueDmg'], element: 'quantum', scaling: 'atk', multiplier: 0, fixedDamage: 1234 });
    expect(hp - foes[0]!.hp).toBeCloseTo(1234);
    expect(seen).toEqual(['true']);
    expect(afterHits).toBe(0);
  });
});

describe('Aglaea', () => {
  const agSetup = (extra: Partial<CharacterBuild> = {}) => setup([ag({ traces: NO_TRACES, ...extra }), filler('x')], three({ weaknesses: ['lightning'], toughness: 1000 }));

  it('Skill summons Garmentmaker (35% of her SPD, 66% HP + 720), which acts at once; she also acts again', () => {
    const { b, units } = agSetup();
    const a = units[0]!;
    use(b, a, 'skill');
    const gm = memoOf(b, a)!;
    expect(gm.defId).toBe(GARMENTMAKER);
    expect(b.total(gm, 'spd')).toBeCloseTo(0.35 * b.total(a, 'spd'));
    expect(b.maxHp(gm)).toBeCloseTo(0.66 * b.maxHp(a) + 720);
    // Both act right away: Garmentmaker (The Speeding Summer, 100% advance) and Aglaea (immediate action).
    expect(avUntil(b, gm)).toBeCloseTo(0);
    expect(avUntil(b, a)).toBeCloseTo(0);
  });

  it('Basic ATK puts Seam Stitch on its target (only one enemy holds it) and attacks on it add 30% Additional DMG', () => {
    const { b, units, foes } = agSetup();
    const a = units[0]!;
    use(b, a, 'skill');
    for (const f of foes) f.buffs = f.buffs.filter((x) => x.def.id !== SEAM_STITCH);
    use(b, a, 'basic', foes[0]);
    expect(b.getBuff(foes[0]!, SEAM_STITCH)).toBeDefined();
    use(b, a, 'basic', foes[2]);
    expect(b.getBuff(foes[0]!, SEAM_STITCH)).toBeUndefined();
    expect(b.getBuff(foes[2]!, SEAM_STITCH)).toBeDefined();
    const before = b.log.length;
    use(b, a, 'basic', foes[2]);
    const labels = hitsSince(b, before).map((h) => h.label);
    expect(labels.filter((l) => l === 'Aglaea Seam Stitch')).toHaveLength(1);
  });

  it('Garmentmaker attacking the Seam Stitch target gains +55 SPD stacks (max 6)', () => {
    const { b, units, foes } = agSetup();
    const a = units[0]!;
    use(b, a, 'skill');
    use(b, a, 'basic', foes[1]);
    const gm = memoOf(b, a)!;
    const spd0 = b.total(gm, 'spd');
    const stacks0 = b.getBuff(gm, GM_SPEED)?.stacks ?? 0;
    turn(b, gm);
    expect(b.getBuff(gm, GM_SPEED)?.stacks).toBe(stacks0 + 1);
    expect(b.total(gm, 'spd')).toBeCloseTo(spd0 + 55);
    for (let i = 0; i < 10; i++) turn(b, gm);
    expect(b.getBuff(gm, GM_SPEED)?.stacks).toBe(6);
  });

  it('Ultimate: Supreme Stance (+15% SPD per GM stack at Lv10), Joint ATK by both, countdown removes GM, +20 Energy, stance ends', () => {
    const { b, units, foes } = agSetup();
    const a = units[0]!;
    use(b, a, 'skill');
    use(b, a, 'basic', foes[1]);
    const gm = memoOf(b, a)!;
    turn(b, gm);
    turn(b, gm);
    const base = b.total(a, 'spd');
    castUlt(b, a);
    expect(b.getBuff(a, SUPREME_STANCE)).toBeDefined();
    expect(b.total(a, 'spd')).toBeCloseTo(base * (1 + 0.15 * 2) / 1, 0);
    const before = b.log.length;
    use(b, a, 'enhancedBasic', foes[1]);
    const sources = new Set(hitsSince(b, before).map((h) => h.label));
    expect(sources.has('Aglaea Slash by a Thousandfold Kiss')).toBe(true);
    expect(sources.has('Garmentmaker Slash by a Thousandfold Kiss')).toBe(true);
    // Countdown (SPD 100) turn: Garmentmaker self-destructs.
    const countdown = b.turnOrder().find((u) => u.kind === 'summon' && u.ownerId === a.id)!;
    expect(countdown).toBeDefined();
    const e0 = a.energy;
    turn(b, countdown);
    expect(memoOf(b, a)).toBeUndefined();
    expect(b.getBuff(a, SUPREME_STANCE)).toBeUndefined();
    expect(a.energy).toBeCloseTo(e0 + 20 * (1 + b.getStat(a, 'energyRegen')));
  });

  it('A4 keeps 1 SPD stack for the next Garmentmaker; A6 tops Energy up to 50% at battle start', () => {
    const { b, units, foes } = setup([ag({ traces: { a2: false, a4: true, a6: true } }), filler('x')], three());
    const a = units[0]!;
    expect(a.energy).toBeCloseTo(175);
    use(b, a, 'skill');
    use(b, a, 'basic', foes[1]);
    const gm = memoOf(b, a)!;
    turn(b, gm);
    turn(b, gm);
    turn(b, gm);
    b.removeMemosprite(gm, 'test');
    use(b, a, 'skill');
    expect(b.getBuff(memoOf(b, a)!, GM_SPEED)?.stacks).toBe(1);
  });

  it('A2: in Supreme Stance both get ATK + 720% of her SPD + 360% of Garmentmaker SPD', () => {
    const { b, units, foes } = setup([ag({ traces: { a2: true, a4: false, a6: false } }), filler('x')], three());
    const a = units[0]!;
    use(b, a, 'skill');
    use(b, a, 'basic', foes[1]);
    const gm = memoOf(b, a)!;
    const atk0 = b.total(a, 'atk');
    castUlt(b, a);
    expect(b.total(a, 'atk') - atk0).toBeCloseTo(7.2 * b.total(a, 'spd') + 3.6 * b.total(gm, 'spd'));
    expect(b.total(gm, 'atk') - atk0).toBeCloseTo(7.2 * b.total(a, 'spd') + 3.6 * b.total(gm, 'spd'));
  });
});

describe('The Herta', () => {
  it('Interpretation: 1 stack on every enemy at battle start, 25 on a random top-rank enemy each wave; the Skill adds stacks', () => {
    const { b, units, foes } = setup([th({ traces: NO_TRACES }), filler('x')], [{ def: sleepy({ rank: 'normal' }), id: 'l' }, { def: sleepy({ rank: 'elite' }), id: 'm' }, { def: sleepy({ rank: 'normal' }), id: 'r' }]);
    expect(foes.map(interpretation)).toEqual([1, 26, 1]);
    use(b, units[0]!, 'skill', foes[1]);
    expect(interpretation(foes[1]!)).toBe(27);
  });

  it('Ultimate: moves the most stacks to the Elite, gives Inspiration and advances her; Enhanced Skill uses Inspiration and resets the main target to 1', () => {
    const { b, units, foes } = setup([th({ traces: NO_TRACES }), filler('x')], [{ def: sleepy({ rank: 'normal' }), id: 'l' }, { def: sleepy({ rank: 'elite' }), id: 'm' }, { def: sleepy({ rank: 'normal' }), id: 'r' }]);
    const h = units[0]!;
    // Put the most stacks on a normal enemy, then let the Ultimate rearrange them.
    b.removeBuff(foes[1]!, 'theherta.interpretation');
    b.addBuff(foes[0]!, { id: 'theherta.interpretation', name: 'Interpretation', kind: 'debuff', dispellable: false, maxStacks: 42 }, { source: h, stacks: 30 });
    castUlt(b, h);
    expect(interpretation(foes[1]!)).toBeGreaterThanOrEqual(30);
    expect(b.getBuff(h, INSPIRATION)?.stacks).toBe(1);
    use(b, h, 'enhancedSkill', foes[1]);
    expect(b.getBuff(h, INSPIRATION)).toBeUndefined();
    expect(interpretation(foes[1]!)).toBe(1);
  });

  it('A6: every Interpretation stack inflicted gives 1 Answer (max 99), +1% Ultimate multiplier each', () => {
    const { b, units, foes } = setup([th({ traces: { a2: false, a4: false, a6: true } }), filler('x')], three());
    const h = units[0]!;
    expect(Number(h.data[ANSWER])).toBe(3 + 25);
    use(b, h, 'skill', foes[0]);
    expect(Number(h.data[ANSWER])).toBe(29);
  });

  it('A4: +80% CRIT DMG for all allies (memosprites too) with 2+ Erudition characters', () => {
    const { b, units } = setup([th({ traces: { a2: false, a4: true, a6: false } }), filler('e', { path: 'erudition' })], three());
    expect(b.getStat(units[1]!, 'critDmg') - 0.5).toBeCloseTo(0.8);
  });
});

describe('Trailblazer (Remembrance)', () => {
  const tbSetup = (extra: Partial<CharacterBuild> = {}, mates: TeamMemberInput[] = [filler('dps', { energy: 120 }, { relicStats: { atkFlat: 3000 } })]) =>
    setup([tb({ traces: NO_TRACES, ...extra }), ...mates], three({ weaknesses: ['ice'] }));

  it('Skill summons Mem (SPD 130, HP 80% + 640 at Lv10) with 50% Charge; team Energy adds 1% per 10', () => {
    const { b, units } = tbSetup();
    const [t, dps] = units as [UnitState, UnitState];
    use(b, t, 'skill');
    const mem = memoOf(b, t)!;
    expect(mem.defId).toBe(MEM);
    expect(b.total(mem, 'spd')).toBeCloseTo(130);
    expect(b.maxHp(mem)).toBeCloseTo(0.8 * b.maxHp(t) + 640);
    const charge0 = Number(mem.data[CHARGE]);
    // The Skill's own 10% Charge and its 30 Energy are in already; 20 more Energy from a teammate = +2%.
    b.gainEnergy(dps, 20, { fixed: true });
    expect(Number(mem.data[CHARGE])).toBeCloseTo(charge0 + 0.02);
  });

  it('at 100% Charge Mem acts at once with Lemme! Help You!: advances the ally and gives Mem\'s Support (28% True DMG of every hit)', () => {
    const { b, units, foes } = tbSetup();
    const [t, dps] = units as [UnitState, UnitState];
    use(b, t, 'skill');
    const mem = memoOf(b, t)!;
    mem.data[CHARGE] = 0.99;
    b.gainEnergy(dps, 100, { fixed: true });
    // 100% Charge: Mem's action is advanced to now, and it uses Lemme! Help You!.
    expect(avUntil(b, mem)).toBeCloseTo(0);
    turn(b, mem);
    expect(b.getBuff(dps, MEM_SUPPORT)).toBeDefined();
    // Charge spent; the 10 Energy the action gives the Trailblazer is worth 1% again.
    expect(Number(mem.data[CHARGE])).toBeCloseTo(0.01);
    const before = b.log.length;
    const hp = foes[1]!.hp;
    use(b, dps, 'basic', foes[1]);
    const hits = hitsSince(b, before);
    const normal = hits.filter((h) => !h.label.includes('True DMG')).reduce((s, h) => s + h.damage, 0);
    const trueDmg = hits.filter((h) => h.label.includes('True DMG')).reduce((s, h) => s + h.damage, 0);
    expect(trueDmg).toBeCloseTo(0.28 * normal);
    expect(hp - foes[1]!.hp).toBeCloseTo(normal + trueDmg);
  });

  it('Ultimate: Mem deals the AoE (Mem is the attacker), +40% Charge, Epic enables the Enhanced Basic ATK (TB then Mem)', () => {
    const { b, units, foes } = tbSetup();
    const t = units[0]!;
    use(b, t, 'skill');
    const mem = memoOf(b, t)!;
    mem.data[CHARGE] = 0;
    const u0 = b.log.length;
    castUlt(b, t);
    expect(Number(mem.data[CHARGE])).toBeCloseTo(0.4, 1);
    expect(b.getBuff(t, EPIC)?.stacks).toBe(1);
    const ultHits = hitsSince(b, u0).filter((h) => h.label.includes('Together, Mem!'));
    expect(ultHits).toHaveLength(3);
    expect(ultHits.every((h) => h.sourceUnitId === mem.id)).toBe(true);
    const before = b.log.length;
    use(b, t, 'enhancedBasic', foes[1]);
    const eb = hitsSince(b, before);
    expect(eb.some((h) => h.sourceUnitId === t.id)).toBe(true);
    expect(eb.some((h) => h.sourceUnitId === mem.id)).toBe(true);
  });

  it('Friends! Together!: all allies get CRIT DMG = 12% of Mem\'s CRIT DMG + 24% (Lv6) while Mem is out', () => {
    const { b, units } = tbSetup();
    const [t, dps] = units as [UnitState, UnitState];
    const cd0 = b.getStat(dps, 'critDmg');
    use(b, t, 'skill');
    const mem = memoOf(b, t)!;
    const memCd = b.getStat(mem, 'critDmg', undefined, { excludeConversion: true });
    expect(b.getStat(dps, 'critDmg') - cd0).toBeCloseTo(0.12 * memCd + 0.24);
  });
});

describe('Sunday with memosprites (3.0)', () => {
  it('Skill: +80% DMG (memosprite counts as a summon) and CRIT Rate on Aglaea AND Garmentmaker, both advanced; Ultimate makes both The Beatified', () => {
    const { b, units, foes } = setup([ag({ traces: NO_TRACES }), { kit: sunday, build: build('sunday', { traces: NO_TRACES }) }, filler('x')], three());
    const [a, s, x] = units as [UnitState, UnitState, UnitState];
    use(b, a, 'skill');
    use(b, a, 'basic', foes[1]);
    const gm = memoOf(b, a)!;
    const d0 = b.getStat(gm, 'dmgBoost');
    use(b, s, 'skill', a);
    for (const u of [a, gm]) expect(b.getBuff(u, 'sunday.sorrowingBody')).toBeDefined();
    expect(b.getStat(gm, 'dmgBoost') - d0).toBeCloseTo(0.8);
    expect(avUntil(b, a)).toBeCloseTo(0);
    expect(avUntil(b, gm)).toBeCloseTo(0);
    s.data.skillTargetId = a.id;
    castUlt(b, s);
    expect(b.getBuff(a, 'sunday.beatified')).toBeDefined();
    expect(b.getBuff(gm, 'sunday.beatified')).toBeDefined();
    // A new Ultimate on another ally takes both old copies away.
    s.data.skillTargetId = x.id;
    castUlt(b, s);
    expect(b.getBuff(x, 'sunday.beatified')).toBeDefined();
    expect(b.getBuff(a, 'sunday.beatified')).toBeUndefined();
    expect(b.getBuff(gm, 'sunday.beatified')).toBeUndefined();
  });
});

describe('older kits reach memosprites (3.0)', () => {
  it('Ruan Mei\'s SPD and Past Self in Mirror\'s DMG buff reach memosprites', () => {
    const { b, units, foes } = setup(
      [ag({ traces: NO_TRACES }), withLc({ kit: ruanMei, build: build('ruanmei', { traces: NO_TRACES }) }, pastSelfInMirror)],
      three(),
    );
    const [a, rm] = units as [UnitState, UnitState];
    use(b, a, 'skill');
    use(b, a, 'basic', foes[1]);
    const gm = memoOf(b, a)!;
    // Garmentmaker's SPD comes from Aglaea's pre-combat SPD; Ruan Mei adds 10% of its own base.
    expect(b.total(gm, 'spd')).toBeCloseTo(0.35 * b.sheetTotal(a, 'spd') * 1.1);
    castUlt(b, rm);
    expect(b.getBuff(gm, 'lc.pastSelfInMirror')).toBeDefined();
  });
});

describe('3.0 light cones', () => {
  it('Time Woven Into Gold: base SPD +12; 1 Brocade per attacker (Joint ATK = 2) for both, max 6, then Basic ATK DMG +54%', () => {
    const { b, units, foes } = setup([withLc(ag({ traces: NO_TRACES }), timeWovenIntoGold), filler('x')], three());
    const a = units[0]!;
    expect(b.total(a, 'spd')).toBeCloseTo(102 + 12);
    use(b, a, 'skill');
    const gm = memoOf(b, a)!;
    const id = `lc.brocade.${a.id}`;
    expect(b.getBuff(a, id)).toBeUndefined();
    use(b, a, 'basic', foes[1]);
    expect(b.getBuff(a, id)?.stacks).toBe(1);
    turn(b, gm);
    expect(b.getBuff(a, id)?.stacks).toBe(2);
    expect(b.getStat(gm, 'critDmg') - b.getStat(a, 'critDmg')).toBeCloseTo(0, 5);
    castUlt(b, a);
    use(b, a, 'enhancedBasic', foes[1]);
    expect(b.getBuff(a, id)?.stacks).toBe(4);
    for (let i = 0; i < 2; i++) use(b, a, 'enhancedBasic', foes[1]);
    expect(b.getBuff(a, id)?.stacks).toBe(6);
    const hit = { attacker: gm, target: foes[1]!, tags: ['basic' as const], element: 'lightning' as const };
    expect(b.getStat(gm, 'dmgBoost', hit) - b.getStat(gm, 'dmgBoost')).toBeCloseTo(0.54);
  });

  it('Into the Unreachable Veil: Skill/Ult DMG +60% from the Ultimate on, +1 SP when Max Energy >= 140', () => {
    const { b, units } = setup([withLc(th({ traces: NO_TRACES }), intoTheUnreachableVeil), filler('x')], three());
    const h = units[0]!;
    const sp = b.sp;
    castUlt(b, h);
    expect(b.getBuff(h, 'lc.unreachableVeil')).toBeDefined();
    expect(b.sp).toBe(Math.min(sp + 1, 5));
  });

  it('Victory In a Blink: Mem\'s Lemme! Help You! gives all allies (memosprites too) +8% DMG for 3 turns', () => {
    const { b, units } = setup([withLc(tb({ traces: NO_TRACES }), victoryInABlink), filler('dps', { energy: 120 })], three());
    const [t, dps] = units as [UnitState, UnitState];
    use(b, t, 'skill');
    const mem = memoOf(b, t)!;
    mem.data[CHARGE] = 0.99;
    b.gainEnergy(dps, 100, { fixed: true });
    turn(b, mem);
    for (const u of [t, dps, mem]) expect(hpBuff(b, u, 'lc.victoryInABlink')).toBeDefined();
  });

  it('Geniuses\' Greetings: after the Ultimate, Basic ATK DMG +20% for the wearer and the memosprite', () => {
    const { b, units, foes } = setup([withLc(ag({ traces: NO_TRACES }), geniusesGreetings), filler('x')], three());
    const a = units[0]!;
    use(b, a, 'skill');
    use(b, a, 'basic', foes[1]);
    castUlt(b, a);
    expect(b.getBuff(a, 'lc.geniusesGreetings')).toBeDefined();
    expect(b.getBuff(memoOf(b, a)!, 'lc.geniusesGreetings')).toBeDefined();
  });

  it('Sweat Now, Cry Less: +24% DMG for the wearer and memosprite only while the memosprite is out', () => {
    const { b, units } = setup([withLc(ag({ traces: NO_TRACES }), sweatNowCryLess), filler('x')], three());
    const a = units[0]!;
    const d0 = b.getStat(a, 'dmgBoost');
    use(b, a, 'skill');
    const gm = memoOf(b, a)!;
    expect(b.getStat(a, 'dmgBoost') - d0).toBeCloseTo(0.24);
    expect(b.getStat(gm, 'dmgBoost')).toBeCloseTo(b.getStat(a, 'dmgBoost'));
    b.removeMemosprite(gm, 'test');
    expect(b.getStat(a, 'dmgBoost')).toBeCloseTo(d0);
  });

  it('Shadowburn: first summon only: +1 SP and 12 Energy', () => {
    const { b, units } = setup([withLc(ag({ traces: NO_TRACES }), shadowburn), filler('x')], three());
    const a = units[0]!;
    const sp = b.sp;
    const e0 = a.energy;
    use(b, a, 'skill');
    // Skill costs 1 SP and gives 20 Energy; Shadowburn gives the SP back and 12 Energy.
    expect(b.sp).toBe(sp);
    expect(a.energy).toBeCloseTo(e0 + 20 + 12);
    b.removeMemosprite(memoOf(b, a)!, 'test');
    const sp2 = b.sp;
    use(b, a, 'skill');
    expect(b.sp).toBe(sp2 - 1);
  });

  it('Reminiscence: a stack on both at each memosprite turn start (max 4), removed when it leaves', () => {
    const { b, units, foes } = setup([withLc(ag({ traces: NO_TRACES }), reminiscence), filler('x')], three());
    const a = units[0]!;
    use(b, a, 'skill');
    use(b, a, 'basic', foes[1]);
    const gm = memoOf(b, a)!;
    const id = `lc.reminiscence.${a.id}`;
    for (let i = 0; i < 6; i++) turn(b, gm);
    expect(b.getBuff(a, id)?.stacks).toBe(4);
    expect(b.getBuff(gm, id)?.stacks).toBe(4);
    b.removeMemosprite(gm, 'test');
    expect(b.getBuff(a, id)).toBeUndefined();
  });
});

describe('3.0 relic sets', () => {
  it('Hero of Triumphant Song: SPD +6% while the memosprite is out; its attack gives both +30% CRIT DMG for 2 turns', () => {
    const { b, units, foes } = setup([withSet(ag({ traces: NO_TRACES }), heroOfTriumphantSong), filler('x')], three());
    const a = units[0]!;
    const spd0 = b.total(a, 'spd');
    use(b, a, 'skill');
    expect(b.total(a, 'spd')).toBeCloseTo(spd0 * 1.06 / 1, 0);
    use(b, a, 'basic', foes[1]);
    const gm = memoOf(b, a)!;
    // Aglaea's own Basic ATK does not count; Garmentmaker's attack does.
    expect(b.getBuff(a, 'relic.heroTriumphant')).toBeUndefined();
    turn(b, gm);
    expect(b.getBuff(a, 'relic.heroTriumphant')).toBeDefined();
    expect(b.getBuff(gm, 'relic.heroTriumphant')).toBeDefined();
  });

  it('Poet of Mourning Collapse: SPD -8%; below 110 / 95 SPD before battle, CRIT Rate +20% / +32% for the wearer and memosprite', () => {
    const poet = (spdFlat: number) => {
      const m = withSet(ag({ traces: NO_TRACES, relicStats: { spdFlat } }), poetOfMourningCollapse);
      return setup([m, filler('x')], three());
    };
    const base = setup([ag({ traces: NO_TRACES }), filler('x')], three());
    const cr0 = base.b.getStat(base.units[0]!, 'critRate');
    const slow = poet(0);
    const a = slow.units[0]!;
    expect(slow.b.total(a, 'spd')).toBeCloseTo(102 * 0.92);
    expect(slow.b.getStat(a, 'critRate') - cr0).toBeCloseTo(0.32);
    use(slow.b, a, 'skill');
    expect(slow.b.getStat(memoOf(slow.b, a)!, 'critRate') - cr0).toBeCloseTo(0.32);
    // 102 x 0.92 + 10 = 103.8: below 110 only.
    const mid = poet(10);
    expect(mid.b.getStat(mid.units[0]!, 'critRate') - cr0).toBeCloseTo(0.2);
    const fast = poet(30);
    expect(fast.b.getStat(fast.units[0]!, 'critRate') - cr0).toBeCloseTo(0);
  });
});

describe('lee\'s 3.0 rulings (2026-12-20)', () => {
  it('Interpretation and Seam Stitch are marks, not debuffs', () => {
    const { b, units, foes } = setup([th({ traces: NO_TRACES }), ag({ traces: NO_TRACES })], three());
    use(b, units[1]!, 'skill');
    use(b, units[1]!, 'basic', foes[1]);
    expect(b.getBuff(foes[1]!, INTERPRETATION)).toBeDefined();
    expect(b.getBuff(foes[1]!, SEAM_STITCH)).toBeDefined();
    expect(countDebuffs(foes[1]!)).toBe(0);
  });

  it('The Herta A2: 3 fixed Energy per enemy hit after ANY ally attack (A4: at least 3 targets); Answer counts stacks inflicted at 42 too', () => {
    const { b, units, foes } = setup([th({ traces: { a2: true, a4: false, a6: true } }), filler('x')], three());
    const [h, x] = units as [UnitState, UnitState];
    const e0 = h.energy;
    use(b, x, 'basic', foes[1]);
    expect(h.energy - e0).toBeCloseTo(3);
    b.addBuff(foes[0]!, { id: INTERPRETATION, name: 'Interpretation', kind: 'neutral', dispellable: false, maxStacks: 42 }, { source: h, stacks: 42 });
    const ans = Number(h.data[ANSWER]);
    use(b, x, 'basic', foes[0]);
    expect(Number(h.data[ANSWER])).toBe(ans + 1);
  });

  it('The Herta E1: counted stacks go past 42 (main 42 + half of 42 = 63)', () => {
    const { b, units, foes } = setup([th({ traces: NO_TRACES, eidolon: 1 }), filler('x')], three());
    const h = units[0]!;
    for (const f of foes) b.removeBuff(f, INTERPRETATION);
    b.addBuff(foes[1]!, { id: INTERPRETATION, name: 'Interpretation', kind: 'neutral', dispellable: false, maxStacks: 42 }, { source: h, stacks: 41 });
    b.addBuff(h, { id: INSPIRATION, name: 'Inspiration', kind: 'buff', dispellable: false, maxStacks: 4 }, { source: h, stacks: 1 });
    const n = b.log.length;
    use(b, h, 'enhancedSkill', foes[1]);
    const finalHit = hitsSince(b, n).filter((e) => e.targetId === foes[1]!.id).at(-1)!;
    const firstHit = hitsSince(b, n).find((e) => e.targetId === foes[1]!.id)!;
    // Final hit multiplier 40% + 8% x 63 (Lv10) vs first wave 80%: ratio (0.4 + 0.08 x 63) / 0.8.
    expect(finalHit.damage / firstHit.damage).toBeCloseTo((0.4 + 0.08 * 63) / 0.8, 1);
  });

  it('Aglaea: Garmentmaker\'s own attack gives no Seam Stitch DMG; a Joint ATK gives 1', () => {
    const { b, units, foes } = setup([ag({ traces: NO_TRACES }), filler('x')], three());
    const a = units[0]!;
    use(b, a, 'skill');
    use(b, a, 'basic', foes[1]);
    const gm = memoOf(b, a)!;
    let n = b.log.length;
    turn(b, gm);
    expect(hitsSince(b, n).filter((h) => h.label === 'Aglaea Seam Stitch')).toHaveLength(0);
    castUlt(b, a);
    n = b.log.length;
    use(b, a, 'enhancedBasic', foes[1]);
    expect(hitsSince(b, n).filter((h) => h.label === 'Aglaea Seam Stitch')).toHaveLength(1);
  });

  it('Aglaea: Garmentmaker\'s SPD and HP ignore her in-combat buffs', () => {
    const { b, units } = setup([ag({ traces: NO_TRACES }), filler('x')], three());
    const a = units[0]!;
    b.addBuff(a, { id: 'fast', name: 'fast', kind: 'buff', modifiers: [{ stat: 'spdFlat', value: 50 }, { stat: 'hpPct', value: 1 }] }, { source: a });
    use(b, a, 'skill');
    const gm = memoOf(b, a)!;
    expect(b.total(gm, 'spd')).toBeCloseTo(0.35 * b.sheetTotal(a, 'spd'));
    expect(b.maxHp(gm)).toBeCloseTo(0.66 * b.sheetTotal(a, 'hp') + 720);
  });

  it('Into the Unreachable Veil: Skill Point only when the Ultimate took 140+ Energy (Argenti 90 no, 180 yes)', () => {
    const arg = (): TeamMemberInput => withLc({ kit: argenti, build: build('argenti', { traces: NO_TRACES }) }, intoTheUnreachableVeil);
    const { b, units } = setup([arg(), filler('x')], three());
    const g = units[0]!;
    g.data.argentiUseSmallUlt = true;
    b.gainSP(-5);
    g.energy = 90;
    internals(b).castQueuedUlt(g);
    internals(b).resolveQueue();
    expect(b.sp).toBe(0);
    g.data.argentiUseSmallUlt = false;
    g.energy = 180;
    internals(b).castQueuedUlt(g);
    internals(b).resolveQueue();
    expect(b.sp).toBe(1);
  });

  it('Hero of Triumphant Song: inside a Joint ATK, Garmentmaker\'s half already gets the CRIT DMG', () => {
    const { b, units, foes } = setup([withSet(ag({ traces: NO_TRACES }), heroOfTriumphantSong), filler('x')], three());
    const a = units[0]!;
    use(b, a, 'skill');
    use(b, a, 'basic', foes[1]);
    castUlt(b, a);
    const gm = memoOf(b, a)!;
    let cdAtGmHit = 0;
    b.on('afterHit', ({ result }) => {
      if (result.request.source === gm) cdAtGmHit = b.getStat(gm, 'critDmg');
    });
    expect(b.getBuff(gm, 'relic.heroTriumphant')).toBeUndefined();
    use(b, a, 'enhancedBasic', foes[1]);
    expect(b.getBuff(gm, 'relic.heroTriumphant')).toBeDefined();
    expect(cdAtGmHit).toBeCloseTo(b.getStat(gm, 'critDmg'));
  });

  it('Robin\'s Ultimate advances ally characters only, not memosprites', () => {
    const { b, units, foes } = setup([ag({ traces: NO_TRACES }), { kit: robin, build: build('robin', { traces: NO_TRACES }) }], three());
    const [a, r] = units as [UnitState, UnitState];
    use(b, a, 'skill');
    use(b, a, 'basic', foes[1]);
    const gm = memoOf(b, a)!;
    const before = avUntil(b, gm);
    castUlt(b, r);
    expect(avUntil(b, gm)).toBeCloseTo(before);
    expect(avUntil(b, a)).toBeCloseTo(0);
  });

  it('Sunday\'s Technique +50% reaches the target\'s memosprite', () => {
    const { b, units, foes } = setup([ag({ traces: NO_TRACES }), { kit: sunday, build: build('sunday', { traces: NO_TRACES, technique: true }) }], three());
    const [a, s] = units as [UnitState, UnitState];
    use(b, a, 'skill');
    use(b, a, 'basic', foes[1]);
    const gm = memoOf(b, a)!;
    use(b, s, 'skill', a);
    expect(b.getBuff(gm, 'sunday.gloriousMysteries')).toBeDefined();
  });
});
