/**
 * HSR 3.8 content: The Dahlia and her light cone, plus the engine additions they needed (fixed Toughness Reduction, Super Break on
 * enemies that are not Broken for every source in the team, reacting to added Weaknesses).
 */
import { describe, expect, it } from 'vitest';
import type { BattleEvents, CharacterBuild, CharacterKit, DamageLogEntry, Element, EnemyDef, LightConeDef, UnitState } from '../../core/types';
import { Battle, type TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { firefly } from '../characters/firefly';
import { fugue } from '../characters/fugue';
import { gallagher } from '../characters/gallagher';
import { rappa } from '../characters/rappa';
import { A2_BE, A6_SPD, DANCE_PARTNER, E4_VULN, FOLLOW_UP, WILT, ZONE, partnerOf, theDahlia } from '../characters/thedahlia';
import { trailblazerHarmony } from '../characters/trailblazer-harmony';
import { V3_8_CHARACTERS } from '../characters/v3-8';
import { CHARACTERS, PLANAR_SETS, RELIC_SETS } from '../index';
import { LIGHT_CONES } from '../lightcones';
import { HER_FLAME, neverForgetHerFlame } from '../lightcones/nihility';
import { defaultPolicy } from '../runtime';

const NO_TRACES = { a2: false, a4: false, a6: false };
const only = (t: 'a2' | 'a4' | 'a6') => ({ ...NO_TRACES, [t]: true });
const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), technique: false, ...extra });
const sleepy = (o: Partial<EnemyDef> = {}) => dummyEnemy({ id: 'dummy', rank: 'elite', baseStats: { hp: 1e9, atk: 500, spd: 1 }, ...o });
type Internals = { castQueuedUlt(u: UnitState): void; resolveQueue(): void; takeTurn(u: UnitState, extra: boolean): void; emit(e: 'ultUsed', p: { unit: UnitState }): void; performAbility(u: UnitState, slot: string, t: UnitState | undefined, kind: string): void };
const internals = (b: Battle) => b as unknown as Internals;
const turn = (b: Battle, u: UnitState) => {
  internals(b).takeTurn(u, false);
  internals(b).resolveQueue();
};
const use = (b: Battle, u: UnitState, slot: string, target?: UnitState, kind = slot === 'ult' ? 'ult' : 'turn') => {
  internals(b).performAbility(u, slot, target, kind);
  internals(b).resolveQueue();
};
/** `cast` uses the Ultimate the normal way (costs, the policy's yes and target); nobody uses one by themselves. */
let casting = false;
const cast = (b: Battle, u: UnitState) => {
  casting = true;
  internals(b).castQueuedUlt(u);
  casting = false;
};
/** `kit` with its real policy, but no Ultimate unless the test uses it. */
const member = (kit: CharacterKit, extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: { ...kit, policy: { ...(kit.policy ?? defaultPolicy), wantsUlt: (ctx) => casting && ((kit.policy ?? defaultPolicy).wantsUlt?.(ctx) ?? true) } }, build: build(kit.id, extra) });
const withLc = (m: TeamMemberInput, lc: LightConeDef, s: 1 | 2 | 3 | 4 | 5 = 1): TeamMemberInput => ({ ...m, build: { ...m.build, lightCone: { id: lc.id, superimposition: s } }, lightCone: lc });
const ally = (id: string, o: { atk?: number; spd?: number } = {}): TeamMemberInput => {
  const k = simpleKit({ id, spd: o.spd ?? 1, atk: o.atk ?? 1000, maxEnergy: 1e6, basic: { dmg: 1, toughness: 10 } });
  return { kit: { ...k, policy: { chooseAction: () => ({ slot: 'basic' }), wantsUlt: () => false } }, build: build(id) };
};
function setup(team: TeamMemberInput[], foes: { def: EnemyDef; id?: string }[] = [{ def: sleepy(), id: 'e0' }], opts: Partial<ConstructorParameters<typeof Battle>[0]> = {}) {
  const b = new Battle({ maxAv: 1000, ...opts });
  const units = team.map((m) => b.addCharacter(m));
  const enemies = foes.map((e) => b.addEnemy(e));
  const actions: BattleEvents['beforeAction'][] = [];
  b.on('beforeAction', (e) => actions.push(e));
  for (const u of units) u.energy = 0;
  b.start(team);
  return { b, units, foes: enemies, actions };
}
const line = (n: number, o: Partial<EnemyDef> = {}) => Array.from({ length: n }, (_, i) => ({ def: sleepy(o), id: `e${i}` }));
const hitsSince = (b: Battle, n: number) => b.log.slice(n).filter((e): e is DamageLogEntry => e.type === 'damage');
const sum = (n: number[]) => n.reduce((a, x) => a + x, 0);

/** A teammate of a given Type whose Basic ATK takes 10 Toughness. */
const typed = (id: string, element: Element, o: { atk?: number; be?: number } = {}): TeamMemberInput => {
  const m = ally(id, o);
  return { kit: { ...m.kit, element }, build: { ...m.build, relicStats: { breakEffect: o.be ?? 0 } } };
};
const FIRE: Partial<EnemyDef> = { weaknesses: ['fire'], toughness: 300 };
/** Dahlia in slot 1 with `others`; `picked` = position of the Buff target. */
const withDahlia = (others: TeamMemberInput[], extra: Partial<CharacterBuild> = {}, foes = line(1, FIRE), picked?: number) => {
  const s = setup([{ ...member(theDahlia, { traces: NO_TRACES, ...extra }), buffTarget: picked }, ...others], foes);
  return { ...s, self: s.units[0]!, foe: s.foes[0]! };
};
const labelled = (b: Battle, n: number, text: string) => hitsSince(b, n).filter((h) => h.label.includes(text));
const breakNow = (e: UnitState) => {
  e.toughness = 0;
  e.broken = true;
};

describe('HSR 3.8 catalogue', () => {
  it('registers The Dahlia and her light cone; no relic sets in 3.8', () => {
    expect(V3_8_CHARACTERS.map((k) => k.id)).toEqual(['thedahlia']);
    expect(CHARACTERS['thedahlia']).toBe(theDahlia);
    expect(theDahlia.exEidolon).toBeUndefined();
    expect(LIGHT_CONES[theDahlia.signatureLightCone!]).toBe(neverForgetHerFlame);
    expect(Object.values(LIGHT_CONES).filter((l) => l.meta.releasedIn === '3.8').map((l) => l.id)).toEqual(['never-forget-her-flame']);
    expect([...Object.values(PLANAR_SETS), ...Object.values(RELIC_SETS)].filter((x) => x.meta.releasedIn === '3.8')).toEqual([]);
  });
});

describe('The Dahlia', () => {
  it('Dance Partner: the picked teammate, else the attack Technique that starts the fight, else the highest Break Effect', () => {
    const a = typed('a', 'ice', { be: 0.1 });
    const c = typed('c', 'ice', { be: 0.5 });
    const partner = (others: TeamMemberInput[], picked?: number) => {
      const { b, self } = withDahlia(others, {}, line(1, FIRE), picked);
      expect(b.getBuff(self, DANCE_PARTNER)).toBeDefined();
      return partnerOf({ api: b, self })!.defId;
    };
    expect(partner([a, c])).toBe('c');
    expect(partner([a, c], 1)).toBe('a');
    expect(partner([c, member(firefly, { technique: true })])).toBe('firefly');
  });

  it('starts with 35 Energy; Zone: +50% Weakness Break Efficiency for all allies for 3 of her turns', () => {
    const { b, self, units, foe } = withDahlia([ally('x')]);
    expect(self.energy).toBeCloseTo(35);
    use(b, self, 'skill', foe);
    expect(b.getBuff(self, ZONE)!.remaining).toBe(3);
    for (const u of units) expect(b.getStat(u, 'breakEfficiency')).toBeCloseTo(0.5);
    for (let i = 0; i < 3; i++) turn(b, self);
    expect(b.getBuff(self, ZONE)?.remaining).toBe(3); // ran out at the start of the 3rd turn and was set up again
  });

  it('Talent: 60% Super Break once per attack; follow-up of 5 hits, each with 200% Super Break, once per Dahlia turn', () => {
    const { b, self, units, foe } = withDahlia([typed('x', 'fire')]);
    breakNow(foe);
    const n = b.log.length;
    use(b, units[1]!, 'basic', foe);
    use(b, units[1]!, 'basic', foe);
    const partnerSb = labelled(b, n, 'Talent Super Break').filter((h) => h.sourceUnitId === units[1]!.id);
    expect(partnerSb).toHaveLength(2);
    expect(labelled(b, n, FOLLOW_UP)).toHaveLength(5);
    const own = labelled(b, n, 'Follow-Up Super Break');
    expect(own).toHaveLength(5);
    // The 5 hits together (15 Toughness) also give the 60% once.
    const total = labelled(b, n, 'Talent Super Break').filter((h) => h.sourceUnitId !== units[1]!.id);
    expect(total).toHaveLength(1);
    expect(sum(own.map((h) => h.damage)) / total[0]!.damage).toBeCloseTo(2 / 0.6, 3);
    turn(b, units[1]!); // a new turn of the partner is not enough
    expect(labelled(b, n, FOLLOW_UP)).toHaveLength(5);
    turn(b, self); // a new turn of The Dahlia
    turn(b, units[1]!);
    expect(labelled(b, n, FOLLOW_UP)).toHaveLength(10);
  });

  it('Super Break needs a Broken enemy, or the Zone and a Weakness; only what the bar really loses counts', () => {
    const run = (o: { zone: boolean; weak: boolean; toughness?: number }) => {
      const { b, self, units, foe } = withDahlia([typed('x', 'fire')], {}, line(1, { weaknesses: o.weak ? ['fire'] : ['ice'], toughness: 300 }));
      if (o.zone) b.addBuff(self, { id: ZONE, name: '', kind: 'buff', flags: ['unbrokenSuperBreak'] }, { source: self });
      if (o.toughness) foe.toughness = o.toughness;
      const n = b.log.length;
      internals(b).performAbility(units[1]!, 'basic', foe, 'turn');
      return labelled(b, n, 'Talent Super Break').filter((h) => h.sourceUnitId === units[1]!.id).map((h) => h.damage);
    };
    expect(run({ zone: false, weak: true })).toEqual([]);
    expect(run({ zone: true, weak: false })).toEqual([]);
    const [full] = run({ zone: true, weak: true });
    const [rest] = run({ zone: true, weak: true, toughness: 5 }); // breaks: 5 of 15
    expect(full).toBeGreaterThan(0);
    // The Broken enemy takes full damage (x1) instead of x0.9.
    expect(rest! / full!).toBeCloseTo((5 / 15) / 0.9, 2);
  });

  it.each([
    ['Trailblazer (Harmony)', trailblazerHarmony, 'ult'],
    ['Fugue', fugue, undefined],
  ] as const)('the Zone also opens unbroken enemies for %s', (_name, kit, slot) => {
    const run = (zone: boolean) => {
      const { b, self, units, foe } = withDahlia([member(kit), typed('x', 'fire')]);
      if (slot) use(b, units[1]!, slot, units[1]!);
      else use(b, units[1]!, 'skill', units[2]!);
      if (zone) b.addBuff(self, { id: ZONE, name: '', kind: 'buff', flags: ['unbrokenSuperBreak'] }, { source: self });
      const n = b.log.length;
      internals(b).performAbility(units[2]!, 'basic', foe, 'turn');
      return hitsSince(b, n).filter((h) => h.tags.includes('superBreak') && !h.label.startsWith('The Dahlia')).length;
    };
    expect(run(false)).toBe(0);
    expect(run(true)).toBe(1);
  });

  it.each([
    ['Firefly', firefly, 'enhancedSkill', { breakEffect: 4 }],
    ['Rappa', rappa, 'enhancedBasic', { breakEffect: 4 }],
  ] as const)('the Zone also opens unbroken enemies for %s', (_name, kit, slot, relicStats) => {
    const run = (zone: boolean) => {
      const { b, self, units, foe } = withDahlia([member(kit, { relicStats })], {}, line(1, { weaknesses: ['fire', 'imaginary'], toughness: 3000 }));
      units[1]!.energy = b.maxEnergy(units[1]!);
      cast(b, units[1]!);
      internals(b).resolveQueue();
      if (zone) b.addBuff(self, { id: ZONE, name: '', kind: 'buff', flags: ['unbrokenSuperBreak'] }, { source: self });
      const n = b.log.length;
      internals(b).performAbility(units[1]!, slot, foe, 'turn');
      return hitsSince(b, n).filter((h) => h.tags.includes('superBreak') && !h.label.startsWith('The Dahlia')).length;
    };
    expect(run(false)).toBe(0);
    expect(run(true)).toBeGreaterThan(0);
  });

  it("Ultimate: Wilt first (DEF -18%, both partners' Types, 4 turns), 300% and 20 Toughness split evenly", () => {
    const { b, self, foes } = withDahlia([typed('x', 'ice')], {}, line(2, { weaknesses: ['wind'], toughness: 300 }));
    self.energy = 130;
    const n = b.log.length;
    cast(b, self);
    for (const e of foes) {
      expect(b.getStat(e, 'defReduction')).toBeCloseTo(0.18);
      expect(e.weaknesses).toEqual(expect.arrayContaining(['wind', 'fire', 'ice']));
      expect(b.getBuff(e, WILT)!.remaining).toBe(4);
      expect(e.toughness).toBeCloseTo(290);
    }
    expect(hitsSince(b, n).map((h) => h.breakdown!.base / b.total(self, 'atk'))).toEqual([expect.closeTo(1.5), expect.closeTo(1.5)]);
    expect(self.energy).toBeCloseTo(5);
    for (const e of foes) b.removeBuff(e, WILT);
    expect(foes[0]!.weaknesses).toEqual(['wind']);
  });

  it('A2: 50% + 24% of her Break Effect for the others, 3 turns when a teammate heals her, once per turn', () => {
    const { b, self, units } = withDahlia([ally('x')], { traces: only('a2'), relicStats: { breakEffect: 1 } });
    const x = units[1]!;
    const own = b.getStat(self, 'breakEffect');
    expect(b.getStat(x, 'breakEffect')).toBeCloseTo(0.5 + 0.24 * own);
    expect(b.getBuff(self, A2_BE)).toBeUndefined();
    expect(b.getBuff(x, A2_BE)!.remaining).toBe(1);
    b.heal(self, self, 10, 'own heal');
    expect(b.getBuff(x, A2_BE)!.remaining).toBe(1);
    b.heal(x, self, 10, 'heal');
    expect(b.getBuff(x, A2_BE)!.remaining).toBe(3);
    b.removeBuff(x, A2_BE);
    b.heal(x, self, 10, 'heal');
    expect(b.getBuff(x, A2_BE)).toBeUndefined();
  });

  it('A4: 1 Skill Point with the 1st and 3rd Follow-Up ATK, none with the 2nd', () => {
    const { b, self, units, foe } = withDahlia([typed('x', 'fire')], { traces: only('a4') });
    b.gainSP(-10);
    const gains = [1, 2, 3].map(() => {
      (b as unknown as { emit(e: 'turnStart', p: { unit: UnitState }): void }).emit('turnStart', { unit: self }); // her once-per-turn limit
      const sp = b.sp;
      turn(b, units[1]!); // Basic ATK: +1
      return b.sp - sp - 1;
    });
    expect(gains).toEqual([1, 0, 1]);
    expect(foe.alive).toBe(true);
  });

  it('A6: SPD +30% for the ally who adds a Weakness; a Fire attacker also takes 20 fixed Toughness and gets 10% Energy up to 50%', () => {
    const { b, self, foes } = withDahlia([typed('x', 'ice')], { traces: only('a6') }, line(2, { weaknesses: ['wind'], toughness: 300 }));
    self.energy = 130;
    const spd = b.total(self, 'spd');
    cast(b, self);
    expect(b.getBuff(self, A6_SPD)!.remaining).toBe(2);
    expect(b.total(self, 'spd')).toBeCloseTo(spd + 0.3 * theDahlia.baseStats.spd);
    for (const e of foes) expect(e.toughness).toBeCloseTo(300 - 10 - 20);
    expect(self.energy).toBeCloseTo(5 + 13);
    self.energy = 130;
    b.gainEnergy(self, 0);
    for (const e of foes) b.removeBuff(e, WILT);
    cast(b, self);
    expect(self.energy).toBeLessThanOrEqual(65);
  });

  it('A6 works for Firefly, and the 50% cap holds', () => {
    const { b, units, foe } = withDahlia([member(firefly)], { traces: only('a6') }, line(1, { weaknesses: ['wind'], toughness: 300 }));
    const ff = units[1]!;
    ff.energy = b.maxEnergy(ff);
    cast(b, ff);
    internals(b).resolveQueue();
    ff.energy = 0.45 * b.maxEnergy(ff);
    const before = foe.toughness;
    internals(b).performAbility(ff, 'enhancedSkill', foe, 'turn');
    expect(b.getBuff(ff, A6_SPD)).toBeDefined();
    expect(before - foe.toughness).toBeGreaterThanOrEqual(20 + 30);
    expect(ff.energy).toBeCloseTo(0.5 * b.maxEnergy(ff));
  });

  it('fixed Toughness Reduction ignores Weakness Break Efficiency and can Break', () => {
    const { b, self, foe } = withDahlia([ally('x')]);
    b.addBuff(self, { id: 'eff', name: '', kind: 'buff', modifiers: [{ stat: 'breakEfficiency', value: 1 }] }, { source: self });
    b.reduceToughness(self, foe, 20, { fixed: true });
    expect(foe.toughness).toBeCloseTo(280);
    b.reduceToughness(self, foe, 20);
    expect(foe.toughness).toBeCloseTo(240);
    b.reduceToughness(self, foe, 240, { fixed: true });
    expect(foe.broken).toBe(true);
  });

  it('E1: 60% for every ally character, 100% for partners; 25% of the Toughness bar once per enemy', () => {
    const { b, units, foe } = withDahlia([typed('p', 'fire', { be: 1 }), typed('q', 'fire', { be: 1 })], { eidolon: 1 }, line(1, FIRE), 1);
    const [, p, q] = units as [UnitState, UnitState, UnitState];
    internals(b).performAbility(p, 'basic', foe, 'turn');
    expect(foe.toughness).toBeCloseTo(300 - 10 - 75);
    internals(b).performAbility(p, 'basic', foe, 'turn');
    expect(foe.toughness).toBeCloseTo(300 - 20 - 75);
    breakNow(foe);
    const n = b.log.length;
    internals(b).performAbility(p, 'basic', foe, 'turn');
    internals(b).performAbility(q, 'basic', foe, 'turn');
    const [a, c] = labelled(b, n, 'Talent Super Break');
    expect(a!.damage / c!.damage).toBeCloseTo(1 / 0.6);
  });

  it('E2: RES -20% and Wilt for 3 turns at the start; E4: 10 hits and 12% more DMG taken; E6: Break Effect +150% and advances', () => {
    const { b, self, units, foe } = withDahlia([typed('x', 'fire', { be: 0.1 }), typed('y', 'fire')], { eidolon: 6 });
    expect(b.getStat(foe, 'resReduction')).toBeCloseTo(0.2);
    expect(b.getBuff(foe, WILT)!.remaining).toBe(3);
    expect(b.getStat(units[1]!, 'breakEffect')).toBeCloseTo(1.6);
    expect(b.getStat(units[2]!, 'breakEffect')).toBeCloseTo(0);
    const n = b.log.length;
    const left = (u: UnitState) => (b as unknown as { timeline: { distanceOf(id: string): number } }).timeline.distanceOf(u.id);
    const before = units.map(left);
    use(b, units[1]!, 'basic', foe);
    expect(labelled(b, n, FOLLOW_UP)).toHaveLength(10);
    expect(b.getStat(foe, 'vulnerability')).toBeCloseTo(0.12);
    expect(b.getBuff(foe, E4_VULN)!.remaining).toBe(2);
    // 20% of a full gauge for the two partners only.
    expect(units.map((u, i) => before[i]! - left(u))).toEqual([expect.closeTo(2000, 0), expect.closeTo(2000, 0), expect.closeTo(0, 0)]);
    expect(b.turnOrder()).toContain(self);
  });

  it("Technique: the opening attack becomes the Technique's 60% plus the Talent's 60% for a Dance Partner, and Fugue's 100%", () => {
    const { b, self } = withDahlia([typed('x', 'fire')], { technique: true });
    expect(b.getBuff(self, ZONE)).toBeDefined();
    expect(b.log.filter((e) => e.type === 'damage' && e.tags.includes('superBreak'))).toHaveLength(0); // nobody has an attack Technique
    const opening = (others: TeamMemberInput[], picked?: number, eidolon: 0 | 1 = 0) => {
      const t = withDahlia(others, { technique: true, eidolon }, line(1, FIRE), picked);
      const hits = hitsSince(t.b, 0).filter((h) => h.tags.includes('superBreak'));
      expect(new Set(hits.map((h) => h.sourceUnitId))).toEqual(new Set([t.units[1]!.id]));
      const first = hits[0]!.damage;
      return hits.map((h) => [h.label, Number((0.6 * (h.damage / first)).toFixed(3))]);
    };
    const ff = member(firefly, { technique: true });
    expect(opening([ff, ally('y')])).toEqual([['The Dahlia Technique Super Break', 0.6], ['The Dahlia Talent Super Break', 0.6]]);
    expect(opening([ff, ally('y')], 2)).toEqual([['The Dahlia Technique Super Break', 0.6]]);
    expect(opening([ff, ally('y')], 1, 1)).toEqual([['The Dahlia Technique Super Break', 0.6], ['The Dahlia Talent Super Break', 1]]);
    expect(opening([ff, member(fugue)]).map(([l]) => l)).toContain('Fugue Talent Super Break');
  });

  it('E1 and other fixed Toughness Reduction do not need the Weakness', () => {
    const { b, units, foe } = withDahlia([typed('p', 'ice')], { eidolon: 1 }, line(1, { weaknesses: ['wind'], toughness: 200 }));
    internals(b).performAbility(units[1]!, 'basic', foe, 'turn');
    expect(foe.toughness).toBeCloseTo(200 - 50);
  });

  it('a defeated Dance Partner is replaced at once, so an Ultimate right after it gives the Type of the new one', () => {
    const { b, self, units, foe } = withDahlia([typed('p', 'ice', { be: 2 }), typed('q', 'wind'), typed('r', 'quantum', { be: 1 })]);
    expect(partnerOf({ api: b, self })).toBe(units[1]);
    (b as unknown as { applyDamage(s: UnitState, t: UnitState, n: number, tags: string[]): void }).applyDamage(foe, units[1]!, 1e9, []);
    expect(units[1]!.alive).toBe(false);
    expect(partnerOf({ api: b, self })).toBe(units[3]); // no turn has started
    self.energy = 130;
    cast(b, self);
    expect(foe.weaknesses).toEqual(['fire', 'quantum']);
  });

  it('a Departed Dance Partner stays the partner, also when another teammate is defeated', () => {
    const { b, self, units, foe } = withDahlia([typed('p', 'ice', { be: 2 }), typed('q', 'wind'), typed('r', 'quantum', { be: 1 })]);
    b.addBuff(units[1]!, { id: 'away', name: 'Departed', kind: 'buff', dispellable: false, flags: ['departed'] }, { source: units[1]! });
    expect(b.allies(self)).not.toContain(units[1]);
    turn(b, units[2]!);
    (b as unknown as { applyDamage(s: UnitState, t: UnitState, n: number, tags: string[]): void }).applyDamage(foe, units[3]!, 1e9, []);
    turn(b, units[2]!);
    expect(units.filter((u) => u !== self && b.getBuff(u, DANCE_PARTNER))).toEqual([units[1]]);
  });

  it('a whole fight runs, also with a healer that heals her', () => {
    const b = new Battle({ maxAv: 600 });
    for (const kit of [theDahlia, firefly, fugue, gallagher]) b.addCharacter({ kit, build: simpleBuild(kit.id) });
    b.addEnemy({ def: sleepy({ ...FIRE, baseStats: { hp: 1e12, atk: 500, spd: 120 } }) });
    b.run();
    expect(b.events.filter((e) => e.actorId === 'thedahlia' && e.slot === 'talent').length).toBeGreaterThan(5);
  });
});

describe('Never Forget Her Flame', () => {
  it('Break Effect +60%; Break DMG +32% for her and the partner; 1 Skill Point per Ultimate for a Weakness', () => {
    const s = setup([withLc(member(theDahlia, { traces: NO_TRACES }), neverForgetHerFlame), typed('x', 'fire', { be: 1 }), ally('y')], line(1, { weaknesses: ['wind'], toughness: 300 }));
    const [self, x, y] = s.units as [UnitState, UnitState, UnitState];
    expect(s.b.getStat(self, 'breakEffect')).toBeCloseTo(0.373 + 0.6); // minor traces + light cone
    expect([self, x, y].map((u) => s.b.getStat(u, 'breakDmgBoost'))).toEqual([expect.closeTo(0.32), expect.closeTo(0.32), 0]);
    expect(s.b.getBuff(x, HER_FLAME)).toBeDefined();
    for (let i = 0; i < 2; i++) {
      self.energy = 130;
      const sp = s.b.sp;
      cast(s.b, self);
      expect(s.b.sp).toBe(sp + 1);
    }
  });
});
