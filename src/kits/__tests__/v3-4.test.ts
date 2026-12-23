/**
 * HSR 3.4 content: Phainon, Saber, Archer, the twelve 3.4 light cones and the two planar sets, and the engine
 * additions they needed (departTeammates / returnTeammates, energyOverflow, energyReceived, SummonDef.liveSpd and
 * takesOwnerAdvance, AbilityDef.endsTurn as a function, queueBetween, isAttack, QueuedAction.slot / kind).
 */
import { describe, expect, it } from 'vitest';
import { valueAt } from '../../core/scaling';
import type { BattleEvents, CharacterBuild, CharacterKit, DamageLogEntry, EnemyDef, LightConeDef, Path, RelicSetDef, TargetType, UnitState } from '../../core/types';
import { cannotAct, isDeparted } from '../../core/types';
import { Battle } from '../../engine/battle';
import type { TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { aglaea } from '../characters/aglaea';
import { CHARGE, CIRCUIT, E2_WEAKNESS, FOLLOW_UP, GUARDIAN, archer, chargeOf } from '../characters/archer';
import { bailu } from '../characters/bailu';
import { boothill, pocketTrickshot, standoffFoe } from '../characters/boothill';
import { castorice } from '../characters/castorice';
import { huohuo } from '../characters/huohuo';
import { hyacine } from '../characters/hyacine';
import { sparkle } from '../characters/sparkle';
import { sunday } from '../characters/sunday';
import { jingYuan } from '../characters/jingyuan';
import { moze } from '../characters/moze';
import { A4_DMG, A6_ATK, COREFLAME, COUNTER, FINAL_HIT, KHASLANA, RETURN_SPD, SCOURGE, SOULSCORCH, TALENT_CD, countdownSpd, coreflameOf, isKhaslana, phainon, scourgeOf } from '../characters/phainon';
import { robin } from '../characters/robin';
import { A6_STACK_CD, CORE_RESONANCE, E4_RES_PEN, MANA_BURST, OVERFLOW, TALENT_DMG, saber } from '../characters/saber';
import { tingyun } from '../characters/tingyun';
import { V3_4_CHARACTERS } from '../characters/v3-4';
import { CHARACTERS, PLANAR_SETS, RELIC_SETS } from '../index';
import { ALL_LIGHT_CONES, LIGHT_CONES } from '../lightcones';
import { untoTomorrowsMorrow } from '../lightcones/abundance';
import { BLAZING_SUN, CORONATION_ATK, aThanklessCoronation, aTrailOfBygoneBlood, thusBurnsTheDawn } from '../lightcones/destruction';
import { aDreamScentedInWheat } from '../lightcones/erudition';
import { inPursuitOfTheWind } from '../lightcones/harmony';
import { seeYouAtTheEnd, theHellWhereIdealsBurn } from '../lightcones/hunt';
import { CHILL_OUT, holidayThermaeEscapade } from '../lightcones/nihility';
import { journeyForeverPeaceful } from '../lightcones/preservation';
import { WRITTEN_DOWN, theFlowerRemembers, theStorysNextPage } from '../lightcones/remembrance';
import { arcadiaOfWovenDreams, revelryByTheSea } from '../relics/planar';
import { createKitContext } from '../runtime';

const NO_TRACES = { a2: false, a4: false, a6: false };
const only = (t: 'a2' | 'a4' | 'a6') => ({ ...NO_TRACES, [t]: true });
const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), technique: false, ...extra });
const bigDummy = (o: Partial<EnemyDef> = {}) => dummyEnemy({ id: 'dummy', rank: 'elite', baseStats: { hp: 1e9, atk: 500, spd: 100 }, ...o });
const sleepy = (o: Partial<EnemyDef> = {}) => bigDummy({ baseStats: { hp: 1e9, atk: 500, spd: 1 }, ...o });
type Internals = { castQueuedUlt(u: UnitState): void; resolveQueue(): void; takeTurn(u: UnitState, extra: boolean): void; performAbility(u: UnitState, slot: string, t: UnitState | undefined, kind: string): void };
const internals = (b: Battle) => b as unknown as Internals;
const turn = (b: Battle, u: UnitState) => {
  internals(b).takeTurn(u, false);
  internals(b).resolveQueue();
};
const use = (b: Battle, u: UnitState, slot: string, target?: UnitState, kind = slot === 'ult' ? 'ult' : 'turn') => {
  internals(b).performAbility(u, slot, target, kind);
  internals(b).resolveQueue();
};
const castUlt = (b: Battle, u: UnitState) => {
  u.energy = b.maxEnergy(u);
  internals(b).castQueuedUlt(u);
  internals(b).resolveQueue();
};
/** Plays the timeline up to `av` (every unit, countdown and queue), like Battle.run. */
const playUntil = (b: Battle, av: number) => {
  for (let i = 0; i < 1000; i++) {
    const next = b.timeline.peek();
    if (!next || b.av + next.inAv > av + 1e-9) return;
    b.timeline.elapse(next.inAv);
    turn(b, b.unit(next.id)!);
  }
};
const fillerKit = (id: string, o: { spd?: number; path?: Path; hp?: number; atk?: number; skillTarget?: TargetType } = {}): CharacterKit => {
  const k = simpleKit({ id, spd: o.spd ?? 1, path: o.path, hp: o.hp, atk: o.atk, maxEnergy: 1e6, basic: { dmg: 1, toughness: 10 } });
  if (o.skillTarget) k.abilities.skill = { ...k.abilities.skill, target: o.skillTarget, tags: [], params: {}, run: () => undefined };
  return { ...k, policy: { chooseAction: () => ({ slot: 'basic' as const }), wantsUlt: () => true } };
};
const filler = (id: string, o: Parameters<typeof fillerKit>[1] = {}, extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: fillerKit(id, o), build: build(id, extra) });
const withLc = (m: TeamMemberInput, lc: LightConeDef, s: 1 | 2 | 3 | 4 | 5 = 1): TeamMemberInput => ({ ...m, build: { ...m.build, lightCone: { id: lc.id, superimposition: s } }, lightCone: lc });
const withSet = (m: TeamMemberInput, set: RelicSetDef): TeamMemberInput => ({ ...m, build: { ...m.build, relicSets: [{ id: set.id, pieces: 2 }] }, relicSets: [set] });
const member = (kit: CharacterKit, extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit, build: build(kit.id, extra) });

function setup(team: TeamMemberInput[], enemies: { def: EnemyDef; id?: string; respawn?: boolean }[]): { b: Battle; units: UnitState[]; foes: UnitState[] } {
  const b = new Battle({ maxAv: 1000 });
  const units = team.map((m) => b.addCharacter(m));
  const foes = enemies.map((e) => b.addEnemy(e));
  b.start(team);
  return { b, units, foes };
}
const line = (n: number, o: Partial<EnemyDef> = {}) => Array.from({ length: n }, (_, i) => ({ def: sleepy(o), id: `e${i}` }));
const hitsSince = (b: Battle, n: number) => b.log.slice(n).filter((e): e is DamageLogEntry => e.type === 'damage');
const ctxOf = (b: Battle, u: UnitState, kit: CharacterKit, extra: Partial<CharacterBuild> = {}) => createKitContext(b, u, kit, build(kit.id, extra), () => undefined);
const baseOf = (hits: DamageLogEntry[], u: number) => hits.map((h) => h.breakdown!.base / u);
/** Fill Coreflame and transform. */
const burn = (b: Battle, p: UnitState) => {
  p.resources[COREFLAME] = Math.max(12, coreflameOf(p));
  internals(b).castQueuedUlt(p);
};
const markers = (b: Battle, p: UnitState) => b.turnOrder().filter((u) => u.kind === 'summon' && u.ownerId === p.id);

describe('HSR 3.4 catalogue', () => {
  it('registers Phainon, Saber and Archer (no EX Eidolon) with their signature cones', () => {
    expect(V3_4_CHARACTERS.map((k) => k.id)).toEqual(['phainon', 'saber', 'archer']);
    for (const k of V3_4_CHARACTERS) {
      expect(CHARACTERS[k.id]).toBe(k);
      expect(k.meta.releasedIn).toBe('3.4');
      expect(k.exEidolon).toBeUndefined();
    }
    expect(LIGHT_CONES[phainon.signatureLightCone!]).toBe(thusBurnsTheDawn);
    expect(LIGHT_CONES[saber.signatureLightCone!]).toBe(aThanklessCoronation);
    expect(LIGHT_CONES[archer.signatureLightCone!]).toBe(theHellWhereIdealsBurn);
  });

  it('has the twelve 3.4 light cones and two planar sets (no cavern sets)', () => {
    expect(ALL_LIGHT_CONES.filter((l) => l.meta.releasedIn === '3.4').map((l) => l.id).sort()).toEqual([
      'a-dream-scented-in-wheat', 'a-thankless-coronation', 'a-trail-of-bygone-blood', 'holiday-thermae-escapade', 'in-pursuit-of-the-wind', 'journey-forever-peaceful',
      'see-you-at-the-end', 'the-flower-remembers', 'the-hell-where-ideals-burn', 'the-storys-next-page', 'thus-burns-the-dawn', 'unto-tomorrows-morrow',
    ]);
    expect(Object.values(PLANAR_SETS).filter((s) => s.meta.releasedIn === '3.4').map((s) => s.id).sort()).toEqual(['arcadia-of-woven-dreams', 'revelry-by-the-sea']);
    expect(Object.values(RELIC_SETS).filter((s) => s.meta.releasedIn === '3.4')).toEqual([]);
    expect(thusBurnsTheDawn.baseStats).toEqual({ hp: 952.56, atk: 687.96, def: 396.9 });
    expect(aThanklessCoronation.baseStats).toEqual({ hp: 952.56, atk: 582.12, def: 529.2 });
    expect(theHellWhereIdealsBurn.baseStats).toEqual({ hp: 952.56, atk: 582.12, def: 529.2 });
  });

  it('level tables match nanoka.cc (spot checks at Lv1 and at the E3/E5 levels)', () => {
    const p = phainon.abilities;
    expect(valueAt(p.skill.params.dmg!, 12)).toBeCloseTo(3.3);
    expect(valueAt(p.enhancedBasic!.params.adj!, 7)).toBeCloseTo(0.825);
    expect(valueAt(p.enhancedSkill!.params.split!, 12)).toBeCloseTo(4.95);
    expect(valueAt(p.enhancedSkill!.params.bounce!, 1)).toBeCloseTo(0.225);
    expect(valueAt(p.ult.params.finalHit!, 12)).toBeCloseTo(10.56);
    expect(valueAt(p.ult.params.finalHit!, 1)).toBeCloseTo(4.8);
    expect(valueAt(p.talent!.params.maxHp!, 7)).toBeCloseTo(2.19375);
    const s = saber.abilities;
    expect(valueAt(s.skill.params.perPoint!, 7)).toBeCloseTo(0.11375);
    expect(valueAt(s.ult.params.bounce!, 12)).toBeCloseTo(1.21);
    expect(valueAt(s.enhancedBasic!.params.extra1!, 7)).toBeCloseTo(2.42);
    const a = archer.abilities;
    expect(valueAt(a.skill.params.boost!, 1)).toBeCloseTo(0.6);
    expect(valueAt(a.skill.params.boost!, 12)).toBeCloseTo(1.08);
    expect(valueAt(a.ult.params.dmg!, 7)).toBeCloseTo(8.5);
    expect(valueAt(a.talent!.params.dmg!, 12)).toBeCloseTo(2.2);
  });

  it('the 3.4 content fights 500 AV without errors (E0, E6, Technique on/off)', () => {
    const labels: string[] = [];
    for (const [eidolon, technique] of [[0, false], [6, false], [0, true], [6, true]] as const) {
      const b = new Battle({ maxAv: 500 });
      const team = [
        withSet(withLc(member(phainon, { eidolon, technique }), thusBurnsTheDawn), arcadiaOfWovenDreams),
        withLc(member(saber, { eidolon, technique }), aThanklessCoronation),
        withLc(member(archer, { eidolon, technique }), theHellWhereIdealsBurn),
        withLc(member(tingyun, { eidolon, technique }), inPursuitOfTheWind),
      ];
      for (const m of team) b.addCharacter(m);
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 30_000, atk: 600, spd: 90 }, toughness: 20, weaknesses: ['wind'], attackPattern: { single: 1, aoe: 1 } }), id: 'mob1', respawn: true });
      b.addEnemy({ def: bigDummy({ baseStats: { hp: 1e9, atk: 600, spd: 100 }, toughness: 160, weaknesses: ['quantum'], attackPattern: { single: 1, aoe: 1 } }) });
      b.start(team);
      expect(() => b.run()).not.toThrow();
      labels.push(...b.events.map((e) => e.label ?? ''));
    }
    for (const l of ['He Who Bears the World Must Burn', 'Excalibur', 'Caladbolg II', FOLLOW_UP, FINAL_HIT, 'Foundation']) expect(labels.some((x) => x.includes(l)), l).toBe(true);
  });

  it('Phainon can send any other character away and take them back (whole roster)', () => {
    for (const kit of Object.values(CHARACTERS)) {
      // Himeko • Nova's own Territory is always up, so he never transforms next to her (v4-4.test.ts).
      if (kit.id === 'phainon' || kit.id === 'himekonova') continue;
      const b = new Battle({ maxAv: 600 });
      const team = [member(phainon, { eidolon: 6, technique: true }), member(kit, { eidolon: 6, technique: true })];
      for (const m of team) b.addCharacter(m);
      for (let i = 0; i < 2; i++) b.addEnemy({ def: bigDummy({ toughness: 60, weaknesses: ['fire', 'ice'], attackPattern: { single: 1, aoe: 1 } }), id: `e${i}` });
      b.start(team);
      expect(() => b.run(), kit.id).not.toThrow();
      expect(b.events.some((e) => e.label === FINAL_HIT), kit.id).toBe(true);
      expect(b.events.some((e) => e.actorId === kit.id && e.av > 200), kit.id).toBe(true);
    }
  }, 30_000);
});

describe('Phainon', () => {
  it('Coreflame: battle start +1, Skill +2, enemy attacks and teammate abilities aimed at him +1; max 15', () => {
    const { b, units, foes } = setup([member(phainon), filler('one', { skillTarget: 'singleAlly' }), filler('all', { skillTarget: 'allAllies' }), filler('self', { skillTarget: 'self' })], line(1));
    const [p, one, all, own] = units as [UnitState, UnitState, UnitState, UnitState];
    expect(coreflameOf(p)).toBe(1);
    use(b, p, 'skill', foes[0]);
    expect(coreflameOf(p)).toBe(3);
    use(b, one, 'skill', p);
    expect(coreflameOf(p)).toBe(4);
    expect(b.getBuff(p, TALENT_CD)?.remaining).toBe(3);
    expect(b.getStat(p, 'critDmg')).toBeCloseTo(0.5 + 0.373 + 0.3);
    use(b, all, 'skill', all);
    expect(coreflameOf(p)).toBe(5);
    // Not aimed at him: another ally, a self ability, an attack.
    use(b, one, 'skill', all);
    use(b, own, 'skill', own);
    use(b, own, 'basic', foes[0]);
    expect(coreflameOf(p)).toBe(5);
    const before = coreflameOf(p);
    b.on('attacked', ({ target }) => { if (target === p) expect(coreflameOf(p)).toBe(before + 1); });
    p.resources[COREFLAME] = 11;
    use(b, p, 'skill', foes[0]);
    expect(isKhaslana(p)).toBe(true);
    expect(coreflameOf(p)).toBe(1);
  });

  it('A4: a teammate heal gives DMG +45% for 4 turns, his own heals do not; Energy from a teammate gives 1 Coreflame', () => {
    const { b, units } = setup([member(phainon, { traces: only('a4') }), member(tingyun)], line(1));
    const [p, t] = units as [UnitState, UnitState];
    b.heal(p, p, 100, 'own');
    expect(b.getBuff(p, A4_DMG)).toBeUndefined();
    b.heal(t, p, 100, 'x');
    expect(b.getBuff(p, A4_DMG)?.remaining).toBe(4);
    const c = coreflameOf(p);
    b.gainEnergy(p, 10);
    expect(coreflameOf(p)).toBe(c);
    // Tingyun's Ultimate: targeted + Energy = 2.
    use(b, t, 'ult', p);
    expect(coreflameOf(p)).toBe(c + 2);
  });

  it('Ultimate: team departs, 8 countdowns over 10000 / (60% base SPD) AV, 7 extra turns then the final hit, everyone back', () => {
    const { b, units, foes } = setup([member(phainon), filler('mate', { spd: 100 })], line(2));
    const [p, mate] = units as [UnitState, UnitState];
    b.timeline.elapse(50);
    const hp = p.hp;
    const maxHp = b.maxHp(p);
    burn(b, p);
    expect(isDeparted(mate) && cannotAct(mate)).toBe(true);
    expect(b.onTimeline(mate)).toBe(false);
    expect(b.onTimeline(p)).toBe(false);
    expect(markers(b, p)).toHaveLength(8);
    expect(foes.every((e) => e.weaknesses.includes('physical'))).toBe(true);
    expect(scourgeOf(p)).toBe(4);
    expect(p.hp).toBe(hp);
    expect(b.maxHp(p)).toBeCloseTo(maxHp + 2.7 * phainon.baseStats.hp);
    // ATK: +80% (Talent) + 50% (A6).
    expect(b.total(p, 'atk')).toBeCloseTo(582.12 * 2.3);
    const step = 10000 / (0.6 * 94) / 8;
    const n = b.events.length;
    playUntil(b, 50 + step * 7 + 0.01);
    const turns = b.events.slice(n).filter((e) => e.actorId === p.id && e.extraTurn);
    expect(turns).toHaveLength(7);
    expect(turns[0]!.av).toBeCloseTo(50 + step);
    expect(turns[6]!.av).toBeCloseTo(50 + 7 * step);
    expect(isKhaslana(p)).toBe(true);
    expect(b.events.slice(n).some((e) => e.actorId === mate.id)).toBe(false);
    const c = coreflameOf(p);
    const m = b.log.length;
    playUntil(b, 50 + step * 8 + 0.01);
    const last = hitsSince(b, m).filter((h) => h.label === FINAL_HIT);
    const atk = 582.12 * 2.3;
    expect(last).toHaveLength(2);
    expect(last[0]!.breakdown!.base).toBeCloseTo(atk * 4.8);
    expect(last[0]!.tags).toEqual(['ult']);
    // Back: Territory over, SPD +15%, +3 Coreflame, 2nd ATK stack, gauges where they were (half a turn left).
    expect(isKhaslana(p) || isDeparted(mate)).toBe(false);
    expect(foes.some((e) => e.weaknesses.includes('physical'))).toBe(false);
    expect(b.getBuff(mate, RETURN_SPD)?.remaining).toBe(1);
    expect(coreflameOf(p)).toBe(c + 3);
    expect(b.getBuff(p, A6_ATK)?.stacks).toBe(2);
    expect(b.timeline.distanceOf(mate.id)).toBeCloseTo(5000);
    expect(b.timeline.distanceOf(p.id)).toBeCloseTo(10000 - 50 * 99);
    expect(markers(b, p)).toHaveLength(0);
    expect(p.hp).toBeLessThanOrEqual(b.maxHp(p) + 1e-6);
  });

  it('the light cone\'s base SPD shortens the transformation; SPD % and flat SPD do not; Action Advance moves only the next countdown', () => {
    const { b, units } = setup([withLc(member(phainon, { relicStats: { spdFlat: 25 } }), thusBurnsTheDawn), filler('mate')], line(1));
    const [p, mate] = units as [UnitState, UnitState];
    b.addBuff(p, { id: 'x', name: 'x', kind: 'buff', modifiers: [{ stat: 'spdPct', value: 0.5 }] }, { source: mate });
    expect(countdownSpd(ctxOf(b, p, phainon))).toBeCloseTo(0.6 * 106);
    burn(b, p);
    const av = () => markers(b, p).map((m) => b.timeline.avUntilTurn(m.id));
    const total = 10000 / (0.6 * 106);
    expect(av()[7]).toBeCloseTo(total);
    b.advanceAction(p, 0.05, mate);
    expect(av()[0]).toBeCloseTo(total * 0.075);
    expect(av()[1]).toBeCloseTo(total * 0.25);
    b.advanceAction(p, 1, mate);
    expect(av()[0]).toBe(0);
    expect(av()[1]).toBeCloseTo(total * 0.25);
  });

  it('Foundation at 4 Scourge: 16 random hits of 45% and 450% split, then heals 20% Max HP', () => {
    const { b, units, foes } = setup([member(phainon, { traces: NO_TRACES })], line(3));
    const p = units[0]!;
    burn(b, p);
    p.hp = 1000;
    b.addBuff(p, { id: 'bad', name: 'bad', kind: 'debuff' }, { source: foes[0]! });
    const n = b.log.length;
    use(b, p, 'enhancedSkill', undefined, 'extraTurn');
    const hits = hitsSince(b, n);
    const base = baseOf(hits, b.total(p, 'atk'));
    expect(base.slice(0, 16).every((x) => Math.abs(x - 0.45) < 1e-9)).toBe(true);
    expect(base.slice(16)).toHaveLength(3);
    for (const x of base.slice(16)) expect(x).toBeCloseTo(1.5);
    expect(scourgeOf(p)).toBe(0);
    expect(b.getBuff(p, 'bad')).toBeUndefined();
    expect(p.hp).toBeCloseTo(1000 + 0.2 * b.maxHp(p));
  });

  it('Calamity: all enemies act at once, DMG taken -75%, the Counter counts every Soulscorch stack', () => {
    const { b, units } = setup([member(phainon, { traces: NO_TRACES })], line(3));
    const p = units[0]!;
    burn(b, p);
    p.resources[SCOURGE] = 0;
    const attackers: string[] = [];
    b.on('attacked', ({ attacker }) => {
      attackers.push(attacker.id);
      expect(b.getStat(p, 'dmgReduction')).toBeCloseTo(0.75);
    });
    let heals = 0;
    b.on('healed', () => heals++);
    // Pushed back past a full turn (a Break delay right after its own turn): it still acts now.
    b.delayAction(b.unit('e0')!, 0.5, p);
    expect(b.timeline.distanceOf('e0')).toBeGreaterThan(10000);
    use(b, p, 'enhancedSkill', undefined, 'extraTurn');
    // Not an attack itself: no heal yet.
    expect(heals).toBe(0);
    expect(scourgeOf(p)).toBe(3);
    const n = b.log.length;
    playUntil(b, b.av + 0.01);
    expect(attackers.sort()).toEqual(['e0', 'e1', 'e2']);
    const hits = hitsSince(b, n).filter((h) => h.label === COUNTER);
    expect(hits).toHaveLength(7);
    expect(hits[0]!.tags).toEqual(['skill', 'followUp', 'counter']);
    const base = baseOf(hits, b.total(p, 'atk'));
    expect(base[0]).toBeCloseTo(0.4 * 1.8);
    expect(base[6]).toBeCloseTo(0.3 * 1.8);
    expect(b.getBuff(p, SOULSCORCH)).toBeUndefined();
    expect(heals).toBe(1);
  });

  it('Calamity: an enemy that loses its turn does not hold up the Counter and gives no stack; the Counter always comes before his next action', () => {
    const { b, units, foes } = setup([member(phainon, { traces: NO_TRACES })], line(2));
    const p = units[0]!;
    burn(b, p);
    p.resources[SCOURGE] = 0;
    b.addBuff(foes[0]!, { id: 'cc', name: 'cc', kind: 'debuff', duration: 1, flags: ['skipTurn'] }, { source: p });
    use(b, p, 'enhancedSkill', undefined, 'extraTurn');
    const n = b.log.length;
    playUntil(b, b.av + 0.01);
    expect(baseOf(hitsSince(b, n).filter((h) => h.label === COUNTER), b.total(p, 'atk'))[0]).toBeCloseTo(0.4 * 1.4);
  });

  it('a killing blow: heals 25% Max HP and plays the final hit at once, 12.5% weaker per remaining extra turn', () => {
    const { b, units, foes } = setup([member(phainon, { traces: NO_TRACES })], [{ def: bigDummy({ baseStats: { hp: 1e9, atk: 1e6, spd: 100 } }), id: 'e0' }]);
    const p = units[0]!;
    burn(b, p);
    // 3 of 8 countdowns gone.
    for (const m of markers(b, p).slice(0, 3)) b.removeSummon(m);
    const atk = b.total(p, 'atk');
    const n = b.log.length;
    turn(b, foes[0]!);
    const final = hitsSince(b, n).filter((h) => h.label === FINAL_HIT);
    expect(final).toHaveLength(1);
    expect(final[0]!.breakdown!.base).toBeCloseTo(atk * 9.6 * (1 - 5 * 0.125));
    expect(isKhaslana(p)).toBe(false);
    expect(markers(b, p)).toHaveLength(0);
    expect(p.hp).toBeGreaterThan(1);
  });

  it('E1 countdown SPD 66% + 1.5% per kill (max 84%); E2 extra turn after a 4-Scourge Foundation; E4 +4 Soulscorch; E6 overflow and True DMG', () => {
    const { b, units, foes } = setup([member(phainon, { eidolon: 6, traces: NO_TRACES })], [...line(2), { def: sleepy({ baseStats: { hp: 1, atk: 1, spd: 1 } }), id: 'weak' }]);
    const p = units[0]!;
    expect(coreflameOf(p)).toBe(6);
    p.resources[COREFLAME] = 40;
    internals(b).castQueuedUlt(p);
    expect(coreflameOf(p)).toBe(28);
    const ctx = ctxOf(b, p, phainon, { eidolon: 6 });
    expect(countdownSpd(ctx)).toBeCloseTo(0.66 * 94);
    const before = b.timeline.avUntilTurn(markers(b, p)[7]!.id);
    b.dealDamage({ source: p, target: foes[2]!, label: 'x', tags: ['additional'], element: 'physical', scaling: 'atk', multiplier: 0, fixedDamage: 5 });
    expect(countdownSpd(ctx)).toBeCloseTo(0.675 * 94);
    expect(b.timeline.avUntilTurn(markers(b, p)[7]!.id)).toBeCloseTo((before * 0.66) / 0.675);
    p.data.phainonKills = 50;
    expect(countdownSpd(ctx)).toBeCloseTo(0.84 * 94);
    // E6 True DMG = 36% of the attack; E2 extra turn right after (here: Enhanced Basic ATK or Calamity).
    const n = b.log.length;
    let extra = 0;
    b.on('extraTurnStart', () => extra++);
    internals(b).performAbility(p, 'enhancedSkill', undefined, 'extraTurn');
    const hits = hitsSince(b, n);
    const trueHit = hits.find((h) => h.tags.includes('trueDmg'))!;
    expect(trueHit.damage).toBeCloseTo(0.36 * hits.filter((h) => h !== trueHit).reduce((s, h) => s + h.damage, 0));
    internals(b).resolveQueue();
    expect(extra).toBe(1);
    expect(b.getBuff(p, SOULSCORCH)?.stacks).toBe(5);
    expect(b.getStat(p, 'physicalResPen')).toBeCloseTo(0.2);
  });

  it('Territory: no Ultimate while Netherwing is on the field', () => {
    const { b, units } = setup([member(phainon), member(castorice, { technique: true })], line(1));
    const p = units[0]!;
    p.resources[COREFLAME] = 12;
    internals(b).castQueuedUlt(p);
    expect(isKhaslana(p)).toBe(false);
    b.removeMemosprite(b.units.find((u) => u.kind === 'memosprite')!, 'test');
    internals(b).castQueuedUlt(p);
    expect(isKhaslana(p)).toBe(true);
  });
});

describe('Engine: departTeammates / returnTeammates', () => {
  it('freezes memosprites, summons and countdowns with their owners, and leaves units alone that were already off the timeline', () => {
    const { b, units } = setup([member(phainon), member(jingYuan), member(aglaea), member(robin)], line(1));
    const [p, jy, ag, ro] = units as [UnitState, UnitState, UnitState, UnitState];
    use(b, ag, 'skill');
    castUlt(b, ro);
    expect(b.onTimeline(ro)).toBe(false);
    const names = () => b.turnOrder().map((u) => u.id).sort();
    const before = names();
    const gauges = Object.fromEntries(before.map((id) => [id, b.timeline.distanceOf(id)]));
    b.departTeammates(p);
    expect(names()).toEqual(['e0']);
    expect(b.allies(p)).toEqual([p]);
    // Advancing them does nothing; enemies can only hit him.
    b.advanceAction(jy, 1, p);
    b.timeline.elapse(30);
    b.returnTeammates(p);
    expect(names()).toEqual(before);
    for (const id of before) if (id !== 'e0') expect(b.timeline.distanceOf(id)).toBeCloseTo(gauges[id]!);
    expect(b.onTimeline(ro)).toBe(false);
  });

  it('Ultimates and follow-ups of absent teammates wait; a repeated trigger of the same follow-up counts once', () => {
    const { b, units, foes } = setup([member(phainon), member(saber)], line(1));
    const [p, s] = units as [UnitState, UnitState];
    const played: string[] = [];
    b.departTeammates(p);
    s.energy = 360;
    for (const l of ['one', 'one', 'two']) b.queueFollowUp(s, { label: l, run: () => { played.push(l); } });
    internals(b).resolveQueue();
    expect(played).toEqual([]);
    expect(s.energy).toBe(360);
    b.returnTeammates(p);
    internals(b).resolveQueue();
    expect(played).toEqual(['one', 'two']);
    expect(s.energy).toBeLessThan(360);
    expect(foes[0]!.hp).toBeLessThan(1e9);
  });

  it('Moze whose Prey dies while he is away comes back to the Action Order with the team, not before', () => {
    const { b, units, foes } = setup([member(phainon), member(moze)], [...line(1), { def: sleepy(), id: 'prey' }]);
    const [p, m] = units as [UnitState, UnitState];
    use(b, m, 'skill', foes[1]);
    b.departTeammates(p);
    b.dealDamage({ source: p, target: foes[1]!, label: 'x', tags: ['additional'], element: 'physical', scaling: 'atk', multiplier: 0, fixedDamage: 2e9 });
    expect(b.onTimeline(m)).toBe(false);
    b.returnTeammates(p);
    expect(b.onTimeline(m)).toBe(true);
    expect(isDeparted(m)).toBe(false);
  });
});

describe('Saber', () => {
  it('starts at 60% Energy with 1 Core Resonance (Technique +2 and ATK +35%); ally Ultimates give 3 and DMG +60%', () => {
    const { b, units } = setup([member(saber, { technique: true, traces: only('a4') }), filler('x')], line(1));
    const [s, x] = units as [UnitState, UnitState];
    expect(s.energy).toBeCloseTo(216);
    expect(s.resources[CORE_RESONANCE]).toBe(3);
    expect(b.total(s, 'atk')).toBeCloseTo(601.524 * 1.35);
    castUlt(b, x);
    expect(s.resources[CORE_RESONANCE]).toBe(6);
    expect(b.getBuff(s, TALENT_DMG)?.remaining).toBe(2);
    expect(b.getStat(s, 'dmgBoost')).toBeCloseTo(0.6);
  });

  it('Skill: +3 Core Resonance normally; when Energy + 30 + 8 per point reaches 360 it is empowered and uses all of it', () => {
    const { b, units, foes } = setup([member(saber, { traces: NO_TRACES })], line(3));
    const s = units[0]!;
    const atk = b.total(s, 'atk');
    s.resources[CORE_RESONANCE] = 10;
    s.energy = 249;
    let n = b.log.length;
    internals(b).performAbility(s, 'skill', foes[1], 'turn');
    expect(s.resources[CORE_RESONANCE]).toBe(13);
    expect(s.energy).toBe(279);
    expect(baseOf(hitsSince(b, n), atk).reduce((x, y) => x + y)).toBeCloseTo(3);
    s.resources[CORE_RESONANCE] = 10;
    s.energy = 250;
    n = b.log.length;
    internals(b).performAbility(s, 'skill', foes[1], 'turn');
    expect(s.resources[CORE_RESONANCE]).toBe(0);
    expect(s.energy).toBe(360);
    expect(baseOf(hitsSince(b, n), atk).reduce((x, y) => x + y)).toBeCloseTo(1.5 + 1.4 + 2 * (0.75 + 1.4));
  });

  it('Mana Burst: once the empowered Skill is possible she recovers 1 Skill Point and acts at once, only once', () => {
    const { b, units } = setup([member(saber, { traces: only('a2') }), filler('x')], line(1));
    const [s, x] = units as [UnitState, UnitState];
    expect(b.getBuff(s, MANA_BURST)).toBeDefined();
    s.energy = 300;
    s.resources[CORE_RESONANCE] = 3;
    const sp = b.sp;
    use(b, x, 'ult');
    expect(b.getBuff(s, MANA_BURST)).toBeDefined();
    s.resources[CORE_RESONANCE] = 4;
    use(b, x, 'ult');
    expect(b.getBuff(s, MANA_BURST)).toBeUndefined();
    expect(b.sp).toBe(sp + 1);
    expect(b.timeline.distanceOf(s.id)).toBe(0);
  });

  it('A4: overflow Energy is stored up to 120 and paid back after the Ultimate', () => {
    const { b, units } = setup([member(saber, { traces: only('a4') })], line(1));
    const s = units[0]!;
    s.energy = 350;
    b.gainEnergy(s, 100, { fixed: true });
    expect(s.energy).toBe(360);
    expect(s.resources[OVERFLOW]).toBe(90);
    b.gainEnergy(s, 100, { fixed: true });
    expect(s.resources[OVERFLOW]).toBe(120);
    castUlt(b, s);
    expect(s.energy).toBeCloseTo(125);
    expect(s.resources[OVERFLOW]).toBe(0);
  });

  it('Ultimate: 280% to all + 10 x 110%, then only Release, the Golden Scepter (150% to all, +220% with one enemy, +2 Core Resonance, +1 SP)', () => {
    const { b, units } = setup([member(saber, { traces: NO_TRACES })], line(1));
    const s = units[0]!;
    const atk = b.total(s, 'atk');
    let n = b.log.length;
    castUlt(b, s);
    expect(baseOf(hitsSince(b, n), atk)).toHaveLength(11);
    expect(baseOf(hitsSince(b, n), atk).reduce((x, y) => x + y)).toBeCloseTo(2.8 + 11);
    const cr = s.resources[CORE_RESONANCE]!;
    const sp = b.sp;
    n = b.log.length;
    turn(b, s);
    expect(b.events[b.events.length - 1]!.label).toContain('Release, the Golden Scepter');
    expect(baseOf(hitsSince(b, n), atk).reduce((x, y) => x + y)).toBeCloseTo(1.5 + 2.2);
    expect(s.resources[CORE_RESONANCE]).toBe(cr + 2);
    expect(b.sp).toBe(sp + 1);
    turn(b, s);
    expect(b.events[b.events.length - 1]!.label).toContain('Strike Air');
  });

  it('A6 and Eidolons: CRIT DMG per point gained (max 8), E1 +1 after a Skill, E2 DEF ignore (max 15) and +21% per point, E4 / E6 Wind RES PEN and 300 Energy on Ultimates 1, 4', () => {
    const { b, units, foes } = setup([member(saber, { eidolon: 6, traces: only('a6') })], line(1));
    const s = units[0]!;
    const cr = s.resources[CORE_RESONANCE]!;
    s.energy = 0;
    internals(b).performAbility(s, 'skill', foes[0], 'turn');
    expect(s.resources[CORE_RESONANCE]).toBe(cr + 3 + 1);
    expect(b.getBuff(s, A6_STACK_CD)?.stacks).toBe(5);
    expect(b.getStat(s, 'defIgnore')).toBeCloseTo(0.05);
    const energies: number[] = [];
    for (let i = 0; i < 4; i++) {
      s.energy = 360;
      internals(b).castQueuedUlt(s);
      energies.push(Math.round(s.energy));
    }
    expect(energies).toEqual([305, 5, 5, 305]);
    expect(b.getBuff(s, A6_STACK_CD)?.stacks).toBe(8);
    expect(b.getStat(s, 'defIgnore')).toBeCloseTo(0.15);
    expect(b.getBuff(s, E4_RES_PEN)?.stacks).toBe(3);
    expect(b.getStat(s, 'windResPen')).toBeCloseTo(0.2);
    expect(b.getStat(s, 'windResPen', { attacker: s, target: foes[0]!, tags: ['ult'], element: 'wind' })).toBeCloseTo(0.4);
    s.data.saberScepter = false;
    s.energy = 300;
    s.resources[CORE_RESONANCE] = 10;
    const n = b.log.length;
    internals(b).performAbility(s, 'skill', foes[0], 'turn');
    const levelled = valueAt(saber.abilities.skill.params.dmg!, 12) + 10 * (valueAt(saber.abilities.skill.params.perPoint!, 12) + 0.07);
    expect(baseOf(hitsSince(b, n), b.total(s, 'atk')).reduce((x, y) => x + y)).toBeCloseTo(levelled);
  });
});

describe('Archer', () => {
  const skillHits = (b: Battle, n: number) => hitsSince(b, n).filter((h) => h.label.includes('Caladbolg'));

  it('Max Skill Points +2; 5 Skills in one turn at 2 SP each: DMG +0% / +100% / +200%', () => {
    const { b, units } = setup([member(archer, { eidolon: 0, traces: only('a2') })], line(1));
    const a = units[0]!;
    expect(b.maxSp).toBe(7);
    b.addMaxSp(5);
    b.gainSP(12);
    let ends = 0;
    b.on('turnEnd', ({ unit }) => { if (unit === a) ends++; });
    const n = b.log.length;
    turn(b, a);
    const hits = skillHits(b, n);
    expect(hits).toHaveLength(5);
    const boosts = hits.map((h) => h.breakdown!.dmgBoostMult);
    [1.224, 2.224, 3.224, 3.224, 3.224].forEach((x, i) => expect(boosts[i]).toBeCloseTo(x));
    expect(b.sp).toBe(2);
    expect(ends).toBe(1);
    expect(b.getBuff(a, CIRCUIT)).toBeUndefined();
    // 5 x 30 Energy on top of the starting 110: full, so the Ultimate was pressed.
    expect(b.events.some((e) => e.label?.includes('Unlimited Blade Works'))).toBe(true);
  });

  it('the chain stops below 2 Skill Points; a teammate Ultimate can play between two Skills; Guardian lasts through the chain', () => {
    const mate = fillerKit('mate');
    mate.policy = { chooseAction: () => ({ slot: 'basic' }), wantsUlt: () => true };
    const { b, units } = setup([member(archer, { traces: only('a6') }), { kit: mate, build: build('mate') }], line(1));
    const [a, m] = units as [UnitState, UnitState];
    b.gainSP(2);
    expect(b.sp).toBe(5);
    expect(b.getBuff(a, GUARDIAN)).toBeDefined();
    b.on('afterAction', ({ unit, slot }) => { if (unit === a && slot === 'skill' && b.sp === 3) m.energy = b.maxEnergy(m); });
    const n = b.events.length;
    const during: boolean[] = [];
    b.on('beforeHit', ({ req }) => { if (req.source === a) during.push(!!b.getBuff(a, GUARDIAN)); });
    turn(b, a);
    const order = b.events.slice(n).filter((e) => e.action === 'skill' || e.action === 'ult').map((e) => e.actorId);
    expect(order).toEqual(['archer', 'mate', 'archer']);
    expect(during).toEqual([true, true]);
    expect(b.getBuff(a, GUARDIAN)).toBeUndefined();
  });

  it('Phainon taking the field in the middle of the chain ends the turn and keeps his buffs one turn longer', () => {
    const { b, units } = setup([member(archer, { traces: NO_TRACES }), member(phainon)], line(1));
    const [a, p] = units as [UnitState, UnitState];
    b.gainSP(2);
    b.addBuff(a, { id: 'x', name: 'x', kind: 'buff', duration: 1 }, { source: p });
    b.on('afterAction', ({ unit, slot }) => { if (unit === a && slot === 'skill') p.resources[COREFLAME] = 12; });
    const n = b.log.length;
    turn(b, a);
    expect(skillHits(b, n)).toHaveLength(1);
    expect(b.getBuff(p, KHASLANA)).toBeDefined();
    expect(b.getBuff(a, 'x')?.remaining).toBe(1);
    expect(b.getBuff(a, CIRCUIT)).toBeUndefined();
  });

  it('Talent: a teammate attack spends 1 Charge for a 200% Follow-Up on the main target (+1 SP, +5 Energy); random enemy if it died', () => {
    const { b, units, foes } = setup([member(archer, { technique: true }), filler('mate')], line(3));
    const [a, m] = units as [UnitState, UnitState];
    expect(chargeOf(a)).toBe(2);
    const sp = b.sp;
    const e = a.energy;
    let n = b.log.length;
    use(b, m, 'basic', foes[2]);
    let fua = hitsSince(b, n).filter((h) => h.label === FOLLOW_UP);
    expect(fua.map((h) => h.targetId)).toEqual(['e2']);
    expect(fua[0]!.breakdown!.base).toBeCloseTo(2 * b.total(a, 'atk'));
    expect(chargeOf(a)).toBe(1);
    // +1 from the Basic ATK, +1 from the Follow-Up.
    expect(b.sp).toBe(sp + 2);
    expect(a.energy).toBeCloseTo(e + 5);
    foes[2]!.hp = 1;
    n = b.log.length;
    use(b, m, 'basic', foes[2]);
    fua = hitsSince(b, n).filter((h) => h.label === FOLLOW_UP);
    expect(fua).toHaveLength(1);
    expect(['e0', 'e1']).toContain(fua[0]!.targetId);
    n = b.log.length;
    use(b, m, 'basic', foes[0]);
    expect(hitsSince(b, n).filter((h) => h.label === FOLLOW_UP)).toHaveLength(0);
  });

  it('Eidolons: E1 +2 SP after the 3rd Skill, E2 Quantum Weakness and RES -20%, E4 Ultimate DMG, E6 3 stacks, +1 SP and 20% DEF ignore; Charge max 4', () => {
    const { b, units, foes } = setup([member(archer, { eidolon: 6, traces: NO_TRACES })], line(1));
    const a = units[0]!;
    a.energy = 0;
    b.gainSP(2);
    const n = b.log.length;
    turn(b, a);
    // 5 (max) at turn start: 3 Skills leave... 5 -> 3 -> 1, so only 2 Skills without E1's help.
    expect(skillHits(b, n)).toHaveLength(2);
    b.addMaxSp(2);
    b.gainSP(7);
    a.energy = 0;
    const m = b.log.length;
    turn(b, a);
    const hits = skillHits(b, m);
    // 7 -> 5 -> 3 -> 1 (+2) -> 1: 4 Skills, the 4th with 3 stacks.
    expect(hits).toHaveLength(4);
    expect(hits[3]!.breakdown!.dmgBoostMult).toBeCloseTo(1 + 0.224 + 3 * 1.08);
    expect(b.getStat(a, 'defIgnore', { attacker: a, target: foes[0]!, tags: ['skill'], element: 'quantum' })).toBeCloseTo(0.2);
    a.resources[CHARGE] = 3;
    castUlt(b, a);
    expect(chargeOf(a)).toBe(4);
    expect(foes[0]!.weaknesses).toContain('quantum');
    expect(b.getBuff(foes[0]!, E2_WEAKNESS)?.remaining).toBe(2);
    expect(b.getStat(foes[0]!, 'quantumRes')).toBeCloseTo(-0.2);
    expect(b.getStat(a, 'dmgBoost', { attacker: a, target: foes[0]!, tags: ['ult'], element: 'quantum' })).toBeCloseTo(1.5);
  });
});

describe('3.4 light cones', () => {
  const kitOn = (path: Path, o: Parameters<typeof fillerKit>[1] = {}) => filler('w', { path, ...o });

  it('Thus Burns the Dawn: base SPD, DEF ignore, Blazing Sun until his next real turn', () => {
    const { b, units } = setup([withLc(kitOn('destruction', { spd: 100 }), thusBurnsTheDawn, 5)], line(1));
    const w = units[0]!;
    expect(b.total(w, 'spd')).toBeCloseTo(120);
    expect(b.getStat(w, 'defIgnore')).toBeCloseTo(0.36);
    castUlt(b, w);
    expect(b.getStat(w, 'dmgBoost')).toBeCloseTo(1.32);
    internals(b).takeTurn(w, true);
    expect(b.getBuff(w, BLAZING_SUN)).toBeDefined();
    turn(b, w);
    expect(b.getBuff(w, BLAZING_SUN)).toBeUndefined();
  });

  it('A Thankless Coronation: ATK twice and 10% Energy only with 300+ Max Energy', () => {
    const { b, units } = setup([withLc(member(saber, { traces: NO_TRACES }), aThanklessCoronation)], line(1));
    const s = units[0]!;
    castUlt(b, s);
    expect(s.energy).toBeCloseTo(36 + 5);
    expect(b.getStat(s, 'atkPct')).toBeCloseTo(0.8);
    expect(b.getBuff(s, CORONATION_ATK)?.remaining).toBe(2);
    const small = simpleKit({ id: 'small', spd: 1, path: 'destruction' });
    const t = setup([withLc({ kit: small, build: build('small') }, aThanklessCoronation)], line(1));
    castUlt(t.b, t.units[0]!);
    expect(t.b.getStat(t.units[0]!, 'atkPct')).toBeCloseTo(0.4);
    expect(t.units[0]!.energy).toBe(5);
  });

  it('The Hell Where Ideals Burn: ATK +40% with a limit of 6+ Skill Points, +10% per Skill (max 4)', () => {
    const { b, units, foes } = setup([withLc(member(archer, { traces: only('a2') }), theHellWhereIdealsBurn)], line(1));
    const a = units[0]!;
    expect(b.getStat(a, 'atkPct')).toBeCloseTo(0.18 + 0.4);
    for (let i = 0; i < 5; i++) internals(b).performAbility(a, 'skill', foes[0], 'turn');
    expect(b.getStat(a, 'atkPct')).toBeCloseTo(0.18 + 0.4 + 0.4);
    const t = setup([withLc(member(archer, { traces: NO_TRACES }), theHellWhereIdealsBurn)], line(1));
    expect(t.b.getStat(t.units[0]!, 'atkPct')).toBeCloseTo(0.18);
  });

  it('CRIT + DMG type cones: A Trail of Bygone Blood, A Dream Scented in Wheat, See You at the End', () => {
    for (const [lc, path, yes, no, crit] of [
      [aTrailOfBygoneBlood, 'destruction', ['skill', 'ult'], ['basic', 'followUp'], 'critRate'],
      [aDreamScentedInWheat, 'erudition', ['ult', 'followUp'], ['basic', 'skill'], 'critRate'],
      [seeYouAtTheEnd, 'hunt', ['skill', 'followUp'], ['basic', 'ult'], 'critDmg'],
    ] as const) {
      const { b, units, foes } = setup([withLc(kitOn(path), lc)], line(1));
      const w = units[0]!;
      const boost = (tag: 'basic' | 'skill' | 'ult' | 'followUp') => b.getStat(w, 'dmgBoost', { attacker: w, target: foes[0]!, tags: [tag], element: 'quantum' });
      for (const t of yes) expect(boost(t)).toBeCloseTo(0.24);
      for (const t of no) expect(boost(t)).toBe(0);
      expect(b.getStat(w, crit)).toBeCloseTo(crit === 'critRate' ? 0.05 + 0.12 : 0.5 + 0.24);
    }
  });

  it('Journey, Forever Peaceful and Unto Tomorrow\'s Morrow: live team DMG checks', () => {
    const { b, units } = setup([withLc(kitOn('preservation'), journeyForeverPeaceful), withLc(filler('h', { path: 'abundance' }), untoTomorrowsMorrow), filler('x')], line(1));
    const [w, h, x] = units as [UnitState, UnitState, UnitState];
    expect(b.getStat(w, 'shieldBoost')).toBeCloseTo(0.12);
    expect(b.getStat(h, 'healBoost')).toBeCloseTo(0.12);
    expect(b.getStat(x, 'dmgBoost')).toBeCloseTo(0.12);
    b.addBuff(x, { id: 's', name: 's', kind: 'buff', flags: ['shield'] }, { source: w, data: { shield: 100 } });
    expect(b.getStat(x, 'dmgBoost')).toBeCloseTo(0.24);
    x.hp = 0.49 * b.maxHp(x);
    expect(b.getStat(x, 'dmgBoost')).toBeCloseTo(0.12);
  });

  it('In Pursuit of the Wind: Break DMG +16% for the team, only the strongest of two wearers', () => {
    const { b, units } = setup([withLc(kitOn('harmony'), inPursuitOfTheWind), withLc(filler('v', { path: 'harmony' }), inPursuitOfTheWind, 5), filler('x')], line(1));
    for (const u of units) expect(b.getStat(u, 'breakDmgBoost')).toBeCloseTo(0.24);
  });

  it('Holiday Thermae Escapade: Vulnerability after the attack, one copy, the bigger one wins', () => {
    const { b, units, foes } = setup([withLc(kitOn('nihility'), holidayThermaeEscapade, 5), withLc(filler('v', { path: 'nihility' }), holidayThermaeEscapade)], line(1));
    const [w, v] = units as [UnitState, UnitState];
    use(b, v, 'basic', foes[0]);
    expect(b.getStat(foes[0]!, 'vulnerability')).toBeCloseTo(0.1);
    use(b, w, 'basic', foes[0]);
    expect(b.getStat(foes[0]!, 'vulnerability')).toBeCloseTo(0.16);
    use(b, v, 'basic', foes[0]);
    expect(b.getStat(foes[0]!, 'vulnerability')).toBeCloseTo(0.16);
    expect(b.getBuff(foes[0]!, CHILL_OUT)?.remaining).toBe(2);
  });

  it('memosprite cones: The Flower Remembers (24% inherited + 24%) and The Story\'s Next Page (both get Outgoing Healing)', () => {
    const { b, units } = setup([withLc(member(aglaea, { traces: NO_TRACES }), theFlowerRemembers)], line(1));
    use(b, units[0]!, 'skill');
    const memo = b.memospriteOf(units[0]!)!;
    expect(b.getStat(memo, 'critDmg') - b.getStat(units[0]!, 'critDmg')).toBeCloseTo(0.24);
    const t = setup([withLc(member(aglaea, { traces: NO_TRACES }), theStorysNextPage)], line(1));
    const ag = t.units[0]!;
    use(t.b, ag, 'skill');
    const gm = t.b.memospriteOf(ag)!;
    expect(t.b.getBuff(ag, WRITTEN_DOWN)).toBeUndefined();
    turn(t.b, gm);
    expect(t.b.getStat(ag, 'healBoost')).toBeCloseTo(0.12);
    expect(t.b.getStat(gm, 'healBoost')).toBeCloseTo(0.12);
  });
});

describe('3.4 planar sets', () => {
  it('Arcadia of Woven Dreams: +12% per missing ally (max 3), +9% per extra one, Departed allies do not count', () => {
    const dmg = (n: number) => {
      const { b, units } = setup([withSet(filler('w'), arcadiaOfWovenDreams), ...Array.from({ length: n - 1 }, (_, i) => filler(`f${i}`))], line(1));
      return b.getStat(units[0]!, 'dmgBoost');
    };
    expect([1, 2, 3, 4].map((n) => Math.round(dmg(n) * 100))).toEqual([36, 24, 12, 0]);
    const { b, units } = setup([withSet(member(aglaea, { traces: NO_TRACES }), arcadiaOfWovenDreams), filler('a'), filler('b'), filler('c')], line(1));
    const before = b.getStat(units[0]!, 'dmgBoost');
    use(b, units[0]!, 'skill');
    expect(b.getStat(units[0]!, 'dmgBoost') - before).toBeCloseTo(0.09);
    expect(b.getStat(b.memospriteOf(units[0]!)!, 'dmgBoost')).toBeCloseTo(b.getStat(units[0]!, 'dmgBoost'));
    const k = setup([withSet(member(phainon, { traces: NO_TRACES }), arcadiaOfWovenDreams), filler('a'), filler('b'), filler('c')], line(1));
    expect(k.b.getStat(k.units[0]!, 'dmgBoost')).toBe(0);
    burn(k.b, k.units[0]!);
    expect(k.b.getStat(k.units[0]!, 'dmgBoost')).toBeCloseTo(0.36);
  });

  it('Revelry by the Sea: ATK +12%, DoT DMG +12% / +24% at 2400 / 3600 ATK', () => {
    for (const [atk, want] of [[2000, 0], [2200, 0.12], [3300, 0.24]] as const) {
      const { b, units, foes } = setup([withSet(filler('w', { atk }), revelryByTheSea)], line(1));
      const w = units[0]!;
      expect(b.total(w, 'atk')).toBeCloseTo(atk * 1.12);
      expect(b.getStat(w, 'dmgBoost', { attacker: w, target: foes[0]!, tags: ['dot'], element: 'fire' })).toBeCloseTo(want);
      expect(b.getStat(w, 'dmgBoost', { attacker: w, target: foes[0]!, tags: ['skill'], element: 'fire' })).toBe(0);
    }
  });
});

describe('Rulings from lee (2026-12-22)', () => {
  it('his Ultimate is pressed inside the turn that fills it: his own buffs and a teammate\'s keep that turn', () => {
    const { b, units } = setup([member(phainon)], line(1));
    const p = units[0]!;
    const mark = (u: UnitState) => b.addBuff(u, { id: 'x', name: 'x', kind: 'buff', duration: 1 }, { source: b.unit('e0')! });
    // Below 12 Coreflame: an ordinary turn, the buff runs out.
    p.resources[COREFLAME] = 5;
    mark(p);
    turn(b, p);
    expect(b.getBuff(p, 'x')).toBeUndefined();
    // His Skill reaches 12: Khaslana before the turn-end countdowns.
    p.resources[COREFLAME] = 10;
    mark(p);
    turn(b, p);
    expect(isKhaslana(p)).toBe(true);
    expect(b.getBuff(p, 'x')?.remaining).toBe(1);
    expect(b.timeline.has(p.id)).toBe(false);
    expect(coreflameOf(p)).toBe(0);
  });

  it('the same inside a teammate\'s turn (its ability on him gives the 12th Coreflame) and a memosprite\'s', () => {
    const giver = fillerKit('giver', { skillTarget: 'allAllies' });
    giver.policy = { chooseAction: () => ({ slot: 'skill' }), wantsUlt: () => false };
    const { b, units } = setup([member(phainon), { kit: giver, build: build('giver') }], line(1));
    const [p, g] = units as [UnitState, UnitState];
    p.resources[COREFLAME] = 11;
    b.addBuff(g, { id: 'x', name: 'x', kind: 'buff', duration: 1 }, { source: p });
    turn(b, g);
    expect(isKhaslana(p)).toBe(true);
    expect(b.getBuff(g, 'x')?.remaining).toBe(1);
    const t = setup([member(phainon), member(aglaea, { traces: NO_TRACES })], line(1));
    const [q, ag] = t.units as [UnitState, UnitState];
    use(t.b, ag, 'skill');
    const gm = t.b.memospriteOf(ag)!;
    t.b.addBuff(gm, { id: 'x', name: 'x', kind: 'buff', duration: 1 }, { source: q });
    t.b.on('afterAction', ({ unit }) => { if (unit === gm) q.resources[COREFLAME] = 12; });
    turn(t.b, gm);
    expect(isKhaslana(q)).toBe(true);
    expect(t.b.getBuff(gm, 'x')?.remaining).toBe(1);
  });

  it('Boothill between Skill and Enhanced Basic ATK: the turn ends, he plays the Enhanced Basic ATK on his next turn', () => {
    const { b, units } = setup([member(phainon), member(boothill)], line(1));
    const [p, bh] = units as [UnitState, UnitState];
    let off = false;
    // Coreflame fills while the Skill is being used, so his Ultimate stands in front of the rest of the turn.
    b.on('beforeAction', ({ unit, slot }) => { if (unit === bh && slot === 'skill' && !off) { off = true; p.resources[COREFLAME] = 12; } });
    let n = b.events.length;
    turn(b, bh);
    expect(isKhaslana(p)).toBe(true);
    const mine = () => b.events.slice(n).filter((e) => e.actorId === bh.id && (e.action === 'basic' || e.action === 'skill')).map((e) => e.slot);
    expect(mine()).toEqual(['skill']);
    playUntil(b, 180);
    expect(isKhaslana(p)).toBe(false);
    expect(mine()).toEqual(['skill']);
    n = b.events.length;
    turn(b, bh);
    expect(mine()).toEqual(['enhancedBasic']);
  });

  it('a cut-off turn extends only buffs that count the ally\'s own turns', () => {
    const { b, units } = setup([member(phainon), filler('mate')], line(1));
    const [p, m] = units as [UnitState, UnitState];
    for (const tick of ['holderTurnEnd', 'holderTurnStart', 'sourceTurnStart', 'sourceTurnEnd'] as const) b.addBuff(p, { id: tick, name: tick, kind: 'buff', duration: 5, tick }, { source: m });
    p.resources[COREFLAME] = 10;
    turn(b, p);
    expect(isKhaslana(p)).toBe(true);
    // Turn end: +1 - 1. Turn start: -1 + 1. The caster's buffs: untouched.
    for (const id of ['holderTurnEnd', 'holderTurnStart', 'sourceTurnStart', 'sourceTurnEnd']) expect(b.getBuff(p, id)?.remaining, id).toBe(5);
  });

  it('Boothill\'s Standoff ends with a Pocket Trickshot when its target is Broken or defeated while he is away (lee 2026-12-22)', () => {
    for (const how of ['defeat', 'break'] as const) {
      const { b, units, foes } = setup([member(phainon), member(boothill)], line(2, { toughness: 10 }));
      const [p, bh] = units as [UnitState, UnitState];
      internals(b).performAbility(bh, 'skill', foes[0], 'turn');
      expect(standoffFoe(b, bh)).toBe(foes[0]);
      const stacks = pocketTrickshot(bh);
      burn(b, p);
      b.dealDamage({ source: p, target: foes[0]!, label: 'x', tags: ['skill'], element: 'physical', scaling: 'atk', multiplier: 0, ...(how === 'defeat' ? { fixedDamage: 2e9 } : { toughness: 20 }) });
      expect(how === 'defeat' ? !foes[0]!.alive : foes[0]!.broken).toBe(true);
      expect(standoffFoe(b, bh)).toBeUndefined();
      expect(bh.buffs.some((x) => x.def.id === 'boothill.standoff')).toBe(false);
      expect(pocketTrickshot(bh)).toBe(stacks + 1);
    }
  });

  it('Bailu\'s Skill: 1 Coreflame only when he is the chosen target, but a bounce on him still triggers Bide in Flames', () => {
    const { b, units } = setup([member(phainon), member(bailu)], line(1));
    const [p, bl] = units as [UnitState, UnitState];
    let healed = 0;
    b.on('healed', ({ target }) => { if (target === p) healed++; });
    const cast = (target: UnitState) => {
      p.resources[COREFLAME] = 0;
      b.removeBuff(p, A4_DMG);
      p.data.phainonA4Used = false;
      healed = 0;
      internals(b).performAbility(bl, 'skill', target, 'turn');
      expect(!!b.getBuff(p, A4_DMG)).toBe(healed > 0);
      return { gained: coreflameOf(p), healed };
    };
    for (let i = 0; i < 4; i++) expect(cast(p).gained).toBe(1);
    const other = Array.from({ length: 8 }, () => cast(bl));
    expect(other.every((x) => x.gained === 0)).toBe(true);
    expect(other.some((x) => x.healed > 0)).toBe(true);
  });

  it('Coreflame: Huohuo\'s Skill splashes, her and Sunday\'s Ultimate give 2, Robin\'s Skill and Ultimate none', () => {
    const gain = (kit: CharacterKit, slot: string, target: 0 | 1 | 2) => {
      const { b, units } = setup([member(phainon), member(kit, { traces: { a2: true, a4: true, a6: true } }), filler('far')], line(1));
      const p = units[0]!;
      const c = coreflameOf(p);
      internals(b).performAbility(units[1]!, slot, units[target], slot === 'ult' ? 'ult' : 'turn');
      return coreflameOf(p) - c;
    };
    expect(gain(huohuo, 'skill', 0)).toBe(1);
    expect(gain(huohuo, 'skill', 1)).toBe(1);
    expect(gain(huohuo, 'skill', 2)).toBe(0);
    expect(gain(huohuo, 'ult', 0)).toBe(2);
    expect(gain(sunday, 'ult', 0)).toBe(2);
    expect(gain(tingyun, 'ult', 0)).toBe(2);
    expect(gain(robin, 'skill', 0)).toBe(0);
    expect(gain(robin, 'ult', 0)).toBe(0);
  });

  it('Phainon\'s Technique: 25 Energy raised by each ally\'s ERR, no Coreflame for himself, 20 Toughness because he starts the fight', () => {
    const { b, units, foes } = setup([member(phainon, { technique: true }), member(archer, { relicStats: { energyRegen: 0.2 } })], line(1, { toughness: 60, weaknesses: ['physical'] }));
    const [p, a] = units as [UnitState, UnitState];
    expect(a.energy).toBeCloseTo(110 + 25 * 1.2);
    expect(coreflameOf(p)).toBe(1);
    expect(foes[0]!.toughness).toBe(40);
  });

  it('Mana Burst needs at least 1 Core Resonance and comes back after the Golden Scepter', () => {
    const { b, units } = setup([member(saber, { traces: only('a2') }), filler('x')], line(1));
    const [s, x] = units as [UnitState, UnitState];
    s.energy = 340;
    s.resources[CORE_RESONANCE] = 0;
    use(b, x, 'basic');
    expect(b.getBuff(s, MANA_BURST)).toBeDefined();
    b.removeBuff(s, MANA_BURST);
    castUlt(b, s);
    s.resources[CORE_RESONANCE] = 0;
    s.energy = 0;
    turn(b, s);
    expect(b.getBuff(s, MANA_BURST)).toBeDefined();
  });

  it('Archer\'s A2 adds up with Sparkle: 9 Skill Points, 10 with her E4', () => {
    for (const [eidolon, max] of [[0, 9], [4, 10]] as const) expect(setup([member(archer), member(sparkle, { eidolon })], line(1)).b.maxSp).toBe(max);
  });

  it('Little Ica keeps The Story\'s Next Page after its own countdown', () => {
    const { b, units } = setup([withLc(member(hyacine), theStorysNextPage)], line(1));
    const h = units[0]!;
    use(b, h, 'skill');
    castUlt(b, h);
    const ica = b.memospriteOf(h)!;
    use(b, h, 'skill');
    expect(b.getBuff(ica, WRITTEN_DOWN)?.remaining).toBe(1);
    b.addBuff(ica, { id: 'x', name: 'x', kind: 'buff', duration: 1 }, { source: h });
    use(b, h, 'skill');
    expect(b.getBuff(ica, 'x')).toBeUndefined();
    expect(b.getBuff(ica, WRITTEN_DOWN)?.remaining).toBe(1);
  });
});

describe('Engine events for Energy', () => {
  it('energyOverflow reports what was lost; energyReceived fires only for Energy from a teammate', () => {
    const { b, units } = setup([filler('a'), filler('x')], line(1));
    const [a, x] = units as [UnitState, UnitState];
    const lost: number[] = [];
    const got: BattleEvents['energyReceived'][] = [];
    b.on('energyOverflow', ({ amount }) => lost.push(amount));
    b.on('energyReceived', (e) => got.push(e));
    a.energy = b.maxEnergy(a) - 5;
    b.gainEnergy(a, 20);
    b.gainEnergy(a, 10, { by: x });
    expect(lost).toEqual([15, 10]);
    expect(got).toHaveLength(1);
    expect(got[0]!.by).toBe(x);
  });
});
