/**
 * HSR 2.5 content: Lingsha, Moze, the 2.5 light cones (Scent Alone Stays True, Shadowed by Night; I Venture
 * Forth to Hunt was already in), the two 2.5 planar ornaments (Lushaka, the Sunken Seas and The Wondrous
 * BananAmusement Park) and the engine addition they needed (the Departed state, summon countdowns).
 * Feixiao (2.5) was one of the first sample kits; only her release version was filled in.
 */
import { describe, expect, it } from 'vitest';
import { valueAt } from '../../core/scaling';
import type { CharacterBuild, CharacterKit, EnemyDef, Path, UnitState } from '../../core/types';
import { isDeparted } from '../../core/types';
import { Battle } from '../../engine/battle';
import type { TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { bronya } from '../characters/bronya';
import { feixiao } from '../characters/feixiao';
import { fuyuanActions, fuyuanOf, lingsha } from '../characters/lingsha';
import { moze, mozeCharge, preyOf } from '../characters/moze';
import { robin } from '../characters/robin';
import { topaz } from '../characters/topaz';
import { V2_5_CHARACTERS } from '../characters/v2-5';
import { CHARACTERS, PLANAR_SETS, RELIC_SETS } from '../index';
import { ALL_LIGHT_CONES, LIGHT_CONES } from '../lightcones';
import { lushakaTheSunkenSeas, wondrousBananAmusementPark } from '../relics/planar';
import { march7thHunt } from '../characters/march7th-hunt';

const NO_TRACES = { a2: false, a4: false, a6: false };
const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), technique: false, ...extra });
const bigDummy = (o: Partial<EnemyDef> = {}) => dummyEnemy({ id: 'dummy', rank: 'elite', baseStats: { hp: 1e9, atk: 500, spd: 100 }, ...o });
const sleepy = (o: Partial<EnemyDef> = {}) => bigDummy({ baseStats: { hp: 1e9, atk: 500, spd: 1 }, ...o });
type Internals = { castQueuedUlt(u: UnitState): void; resolveQueue(): void; takeTurn(u: UnitState, extra: boolean): void; performAbility(u: UnitState, slot: string, t: UnitState | undefined, kind: string): void };
const internals = (b: Battle) => b as unknown as Internals;
const castUlt = (b: Battle, u: UnitState) => {
  u.energy = b.maxEnergy(u);
  internals(b).castQueuedUlt(u);
  internals(b).resolveQueue();
};
/** Run `fn` without any Ultimate being pressed on the way (Energy set aside, then given back). */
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
const ls = (extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: lingsha, build: build('lingsha', extra) });
const mz = (extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: moze, build: build('moze', extra) });
/** The kit context of a character, for the exported state readers (fuyuanOf, preyOf, ...). */
const ctxOf = (b: Battle, u: UnitState) => (b as unknown as { internal: Map<string, { ctx?: never }> }).internal.get(u.id)!.ctx!;
const labels = (b: Battle) => b.events.map((e) => e.label ?? '');

describe('HSR 2.5 catalogue', () => {
  it('registers Lingsha and Moze (no EX Eidolon); Feixiao is marked 2.5', () => {
    expect(V2_5_CHARACTERS.map((k) => k.id).sort()).toEqual(['lingsha', 'moze']);
    for (const k of V2_5_CHARACTERS) {
      expect(CHARACTERS[k.id]).toBe(k);
      expect(k.meta.releasedIn).toBe('2.5');
      expect(k.exEidolon).toBeUndefined();
    }
    expect(feixiao.meta.releasedIn).toBe('2.5');
    expect(moze.rarity).toBe(4);
  });

  it('has the three 2.5 light cones and the two 2.5 planar ornaments; Lingsha points to her cone', () => {
    expect(ALL_LIGHT_CONES.filter((l) => l.meta.releasedIn === '2.5').map((l) => l.id).sort()).toEqual(['i-venture-forth-to-hunt', 'scent-alone-stays-true', 'shadowed-by-night']);
    expect(LIGHT_CONES[lingsha.signatureLightCone!]?.name).toBe('Scent Alone Stays True');
    const sets = [...Object.values(RELIC_SETS), ...Object.values(PLANAR_SETS)].filter((s) => s.meta.releasedIn === '2.5');
    expect(sets.map((s) => s.id).sort()).toEqual(['lushaka-the-sunken-seas', 'the-wondrous-bananamusement-park']);
  });

  it('level tables match nanoka.cc (all 422 values checked when written; spot checks here)', () => {
    expect(valueAt(lingsha.abilities.skill.params.dmg!, 12)).toBeCloseTo(0.88);
    expect(valueAt(lingsha.abilities.skill.params.healFlat!, 12)).toBeCloseTo(467.25);
    expect(valueAt(lingsha.abilities.ult.params.breakVuln!, 12)).toBeCloseTo(0.27);
    expect(valueAt(lingsha.abilities.ult.params.heal!, 15)).toBeCloseTo(0.14);
    expect(valueAt(lingsha.abilities.talent!.params.bounce!, 12)).toBeCloseTo(0.825);
    expect(valueAt(moze.abilities.skill.params.dmg!, 12)).toBeCloseTo(1.65);
    expect(valueAt(moze.abilities.ult.params.dmg!, 12)).toBeCloseTo(2.916);
    expect(valueAt(moze.abilities.talent!.params.additional!, 12)).toBeCloseTo(0.33);
    expect(valueAt(moze.abilities.talent!.params.fua!, 15)).toBeCloseTo(2);
  });

  it.each(V2_5_CHARACTERS.map((k) => [k.name, k] as const))('%s fights 300 AV without errors (E0, E6, Technique)', (_n, kit: CharacterKit) => {
    for (const [eidolon, technique] of [[0, false], [6, false], [0, true], [6, true]] as const) {
      const b = new Battle({ maxAv: 300 });
      b.addCharacter({ kit, build: { ...simpleBuild(kit.id), eidolon, technique } });
      b.addCharacter({ kit: kit.id === 'moze' ? lingsha : moze, build: { ...simpleBuild('x'), eidolon, technique } });
      b.addCharacter({ kit: feixiao, build: { ...simpleBuild('feixiao'), eidolon, technique } });
      b.addCharacter({ kit: bronya, build: simpleBuild('bronya') });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 20_000, atk: 900, spd: 90 }, toughness: 20, weaknesses: ['fire'], attackPattern: { single: 1, aoe: 1 } }), id: 'mob1', respawn: true });
      b.addEnemy({ def: bigDummy({ baseStats: { hp: 1e9, atk: 900, spd: 100 }, toughness: 160, weaknesses: ['lightning'], attackPattern: { single: 1, blast: 1 } }) });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 20_000, atk: 900, spd: 90 }, toughness: 20, weaknesses: ['wind'] }), id: 'mob2', respawn: true });
      expect(() => b.run()).not.toThrow();
    }
  });
});

describe('engine additions (2.5)', () => {
  it('Departed allies are skipped by enemy attacks, single target and AoE', () => {
    const { b, units, foes } = setup([filler('a'), filler('gone'), filler('c')], [{ def: bigDummy({ attackPattern: { aoe: 1 } }) }]);
    b.addBuff(units[1]!, { id: 'x.departed', name: 'Departed', kind: 'neutral', flags: ['departed'] }, { source: units[1]! });
    expect(isDeparted(units[1]!)).toBe(true);
    const hit: string[] = [];
    b.on('attacked', ({ target }) => hit.push(target.id));
    internals(b).takeTurn(foes[0]!, false);
    expect(hit.sort()).toEqual([units[0]!.id, units[2]!.id].sort());
  });

  it('a Departed ally in the middle makes its two neighbours adjacent for Blast attacks', () => {
    const { b, units, foes } = setup([filler('a'), filler('gone'), filler('c')], [{ def: bigDummy({ attackPattern: { blast: 1 } }) }]);
    b.addBuff(units[1]!, { id: 'x.departed', name: 'Departed', kind: 'neutral', flags: ['departed'] }, { source: units[1]! });
    const hit: string[] = [];
    b.on('attacked', ({ target }) => hit.push(target.id));
    for (let i = 0; i < 5; i++) {
      hit.length = 0;
      internals(b).takeTurn(foes[0]!, false);
      expect(hit).not.toContain(units[1]!.id);
      expect(hit.length).toBe(2);
    }
  });

  it('Departed: teammates\' heals, shields, buffs and Energy skip the unit; field effects, old buffs and its own effects stay (lee 2026-12-19)', () => {
    const { b, units } = setup([filler('healer'), filler('gone'), filler('c')], [{ def: sleepy() }]);
    const [h, g] = units as [UnitState, UnitState];
    b.addBuff(g, { id: 'x.old', name: 'Old buff', kind: 'buff', modifiers: [{ stat: 'atkPct', value: 0.1 }] }, { source: h });
    b.addBuff(g, { id: 'x.departed', name: 'Departed', kind: 'neutral', flags: ['departed'] }, { source: g });
    expect(b.allies(h).map((u) => u.id)).not.toContain(g.id);
    expect(b.allies(h, { includeDeparted: true }).map((u) => u.id)).toContain(g.id);
    expect(b.allies(g).map((u) => u.id)).toContain(g.id);
    g.hp = 1;
    b.heal(h, g, 1000, 'test heal');
    expect(g.hp).toBe(1);
    b.heal(g, g, 1000, 'own heal');
    expect(g.hp).toBeGreaterThan(1);
    b.addBuff(g, { id: 'x.shield', name: 'Shield', kind: 'buff', flags: ['shield'] }, { source: h, data: { shield: 500 } });
    expect(b.getBuff(g, 'x.shield')).toBeUndefined();
    b.addBuff(g, { id: 'x.field', name: 'Field', kind: 'buff' }, { source: h, field: true });
    expect(b.getBuff(g, 'x.field')).toBeDefined();
    expect(b.getBuff(g, 'x.old')).toBeDefined();
    g.energy = 0;
    b.gainEnergy(g, 30, { by: h });
    expect(g.energy).toBe(0);
    b.gainEnergy(g, 30);
    expect(g.energy).toBeGreaterThan(0);
  });

  it('Departed: a single-ally ability aimed at the unit goes to the first other ally instead', () => {
    const { b, units, foes } = setup([{ kit: bronya, build: build('bronya') }, filler('gone'), filler('c')], [{ def: sleepy() }]);
    const [br, g, c] = units as [UnitState, UnitState, UnitState];
    b.addBuff(g, { id: 'x.departed', name: 'Departed', kind: 'neutral', flags: ['departed'] }, { source: g });
    use(b, br, 'skill', g);
    expect(b.getBuff(g, 'bronya.skillDmg')).toBeUndefined();
    expect(b.getBuff(c, 'bronya.skillDmg')).toBeDefined();
    expect(c.buffs.some((x) => x.sourceId === br.id)).toBe(true);
    void foes;
  });

  it('Departed: an ability that cannot target the caster (March 7th (The Hunt)\'s Skill) becomes a Basic ATK when only the Departed ally is left', () => {
    const { b, units, foes } = setup([{ kit: march7thHunt, build: build('march7th-hunt') }, filler('gone')], [{ def: sleepy() }]);
    const [m7, g] = units as [UnitState, UnitState];
    b.addBuff(g, { id: 'x.departed', name: 'Departed', kind: 'neutral', flags: ['departed'] }, { source: g });
    const sp = b.sp;
    use(b, m7, 'skill', g);
    expect(b.sp).toBe(Math.min(b.maxSp, sp + 1));
    expect(labels(b).at(-1)).toContain('March 7th');
    expect(b.events.at(-1)?.slot).toBe('basic');
    void foes;
  });

  it('Robin\'s Skill (Aria) is a field effect: it still reaches a Departed Moze', () => {
    const { b, units, foes } = setup([mz(), { kit: robin, build: build('robin') }, filler('x')], [{ def: sleepy() }]);
    const [m, r] = units as [UnitState, UnitState];
    use(b, m, 'skill', foes[0]);
    expect(isDeparted(m)).toBe(true);
    use(b, r, 'skill', r);
    expect(b.getBuff(m, 'robin.aria')).toBeDefined();
  });

  it('countdowns are flagged (Robin\'s Concerto) so they do not count as summoned targets', () => {
    const { b, units } = setup([{ kit: robin, build: build('robin') }], [{ def: sleepy() }]);
    castUlt(b, units[0]!);
    const cd = b.units.find((u) => u.kind === 'summon' && u.ownerId === units[0]!.id);
    expect(cd?.countdown).toBe(true);
  });
});

describe('Lingsha', () => {
  it('Skill: AoE + heal, summons Fuyuan with 3 actions and Advances it by 20%; a second Skill adds 3, max 5', () => {
    const { b, units, foes } = setup([ls(), filler('x')], three());
    const l = units[0]!;
    units[1]!.hp = 1;
    use(b, l, 'skill', foes[1]);
    const ctx = ctxOf(b, l);
    const f = fuyuanOf(ctx)!;
    expect(f).toBeDefined();
    expect(fuyuanActions(ctx)).toBe(3);
    expect(units[1]!.hp).toBeGreaterThan(1);
    // 90 SPD, 10000 gauge, Advanced 20% -> 8000 left -> 88.9 AV.
    expect(b.turnOrder().find((u) => u.id === f.id)).toBeDefined();
    use(b, l, 'skill', foes[1]);
    expect(fuyuanActions(ctx)).toBe(5);
    expect(b.units.filter((u) => u.kind === 'summon' && u.alive).length).toBe(1);
  });

  it('Fuyuan: AoE + a bounce that prefers unbroken Fire-weak enemies; uses 1 action per turn and leaves at 0', () => {
    const { b, units, foes } = setup([ls({ traces: NO_TRACES })], [{ def: sleepy(), id: 'l' }, { def: sleepy({ weaknesses: ['fire'], toughness: 100 }), id: 'm' }, { def: sleepy(), id: 'r' }]);
    const l = units[0]!;
    use(b, l, 'skill', foes[1]);
    const ctx = ctxOf(b, l);
    const f = fuyuanOf(ctx)!;
    const hits: string[] = [];
    b.on('afterHit', ({ result }) => hits.push(result.request.target.id));
    for (let i = 0; i < 3; i++) internals(b).takeTurn(f, false);
    // Each turn: 3 AoE hits + 1 bounce, always on the Fire-weak enemy.
    expect(hits.length).toBe(12);
    expect(hits.filter((id) => id === foes[1]!.id).length).toBe(6);
    expect(fuyuanOf(ctx)).toBeUndefined();
    expect(fuyuanActions(ctx)).toBe(0);
  });

  it('Ultimate: Befog (Break DMG taken +25%, not dispellable) on every enemy and Fuyuan acts next', () => {
    const { b, units, foes } = setup([ls(), filler('x', { spd: 300 })], three());
    const l = units[0]!;
    use(b, l, 'skill', foes[1]);
    castUlt(b, l);
    for (const e of foes) {
      const bf = b.getBuff(e, 'lingsha.befog');
      expect(bf?.def.dispellable).toBe(false);
      expect(b.getStat(e, 'vulnerability', { attacker: l, target: e, tags: ['break'], element: 'fire' })).toBeCloseTo(0.25);
      expect(b.getStat(e, 'vulnerability', { attacker: l, target: e, tags: ['skill'], element: 'fire' })).toBeCloseTo(0);
    }
    expect(b.turnOrder()[0]?.id).toBe(fuyuanOf(ctxOf(b, l))!.id);
  });

  it('A2: ATK +25% of her Break Effect (max 50%), Outgoing Healing +10% (max 20%)', () => {
    const { b, units } = setup([ls({ relicStats: { breakEffect: 0.627 } })], [{ def: sleepy() }]);
    // 0.373 minor + 0.627 = 100% Break Effect.
    expect(b.getStat(units[0]!, 'healBoost')).toBeCloseTo(0.1);
    expect(b.getStat(units[0]!, 'atkPct')).toBeCloseTo(0.1 + 0.25);
    const { b: b2, units: u2 } = setup([ls({ relicStats: { breakEffect: 3 } })], [{ def: sleepy() }]);
    expect(b2.getStat(u2[0]!, 'healBoost')).toBeCloseTo(0.2);
    expect(b2.getStat(u2[0]!, 'atkPct')).toBeCloseTo(0.1 + 0.5);
  });

  it('A6: an ally dropping to 60% HP or lower makes Fuyuan attack at once without using an action; then a 2-turn cooldown', () => {
    const { b, units, foes } = setup([ls(), filler('x')], [{ def: bigDummy({ baseStats: { hp: 1e9, atk: 50, spd: 100 } }) }]);
    const l = units[0]!;
    use(b, l, 'skill', foes[0]);
    const ctx = ctxOf(b, l);
    for (const u of units) u.hp = 0.5 * b.maxHp(u);
    internals(b).takeTurn(foes[0]!, false);
    internals(b).resolveQueue();
    expect(labels(b)).toContain("Lingsha Fuyuan (Ember's Echo)");
    expect(fuyuanActions(ctx)).toBe(3);
    expect(b.getBuff(l, 'lingsha.embersEcho')).toBeDefined();
    const before = labels(b).filter((x) => x.includes("Ember's Echo")).length;
    for (const u of units) u.hp = 0.5 * b.maxHp(u);
    internals(b).takeTurn(foes[0]!, false);
    internals(b).resolveQueue();
    expect(labels(b).filter((x) => x.includes("Ember's Echo")).length).toBe(before);
  });

  it('E1 Break Efficiency +50% and Broken enemies DEF -20%; E6 RES -20% while Fuyuan is out, 4 more hits per attack', () => {
    const { b, units, foes } = setup([ls({ eidolon: 6 })], three());
    const l = units[0]!;
    expect(b.getStat(l, 'breakEfficiency')).toBeCloseTo(0.5);
    foes[0]!.broken = true;
    expect(b.getStat(foes[0]!, 'defReduction')).toBeCloseTo(0.2);
    expect(b.getStat(foes[1]!, 'defReduction')).toBeCloseTo(0);
    expect(b.getStat(foes[1]!, 'resReduction')).toBeCloseTo(0);
    use(b, l, 'skill', foes[1]);
    expect(b.getStat(foes[1]!, 'resReduction')).toBeCloseTo(0.2);
    let n = 0;
    b.on('afterHit', () => n++);
    internals(b).takeTurn(fuyuanOf(ctxOf(b, l))!, false);
    expect(n).toBe(3 + 1 + 4);
  });

  it('Technique: Fuyuan is out with 3 actions and every enemy has Befog when the battle starts', () => {
    const { b, units, foes } = setup([ls({ technique: true })], three());
    expect(fuyuanActions(ctxOf(b, units[0]!))).toBe(3);
    for (const e of foes) expect(b.getBuff(e, 'lingsha.befog')).toBeDefined();
  });

  it('policy: no Skill while Fuyuan has 3+ actions; no Ultimate when Fuyuan acts next', () => {
    const { b, units, foes } = setup([ls()], three());
    const l = units[0]!;
    const ctx = ctxOf(b, l);
    expect(lingsha.policy!.chooseAction(ctx).slot).toBe('skill');
    use(b, l, 'skill', foes[1]);
    expect(lingsha.policy!.chooseAction(ctx).slot).toBe('basic');
    b.advanceAction(fuyuanOf(ctx)!, 1);
    expect(lingsha.policy!.wantsUlt!(ctx)).toBe(false);
  });
});

describe('Moze', () => {
  it('Skill: Prey on the target, 9 Charge (8 after his own Skill hit), Departed and off the Action Order', () => {
    const { b, units, foes } = setup([mz(), filler('x')], [{ def: sleepy() }]);
    const m = units[0]!;
    const hitLabels: string[] = [];
    b.on('afterHit', ({ result }) => hitLabels.push(result.request.label ?? ''));
    use(b, m, 'skill', foes[0]);
    const ctx = ctxOf(b, m);
    expect(preyOf(ctx)?.id).toBe(foes[0]!.id);
    expect(mozeCharge(ctx)).toBe(8);
    expect(isDeparted(m)).toBe(true);
    expect(b.onTimeline(m)).toBe(false);
    expect(hitLabels).toEqual(['Moze Fleetwinged Raid', 'Moze Fleetwinged Raid', 'Moze Fleetwinged Raid', 'Moze Cascading Featherblade (Additional DMG)']);
  });

  it('Talent: each ally attack on Prey = Additional DMG + 1 Charge; a Follow-up every 3 Charge (its hit spends Charge too)', () => {
    const { b, units, foes } = setup([mz({ traces: NO_TRACES }), filler('x')], [{ def: sleepy() }, { def: sleepy(), id: 'other' }]);
    const [m, x] = units as [UnitState, UnitState];
    use(b, m, 'skill', foes[0]); // 9 -> 8 (tally 1)
    const ctx = ctxOf(b, m);
    use(b, x, 'basic', foes[1]); // not Prey: nothing
    expect(mozeCharge(ctx)).toBe(8);
    use(b, x, 'basic', foes[0]); // 7 (2)
    use(b, x, 'basic', foes[0]); // 6 (3) -> Follow-up -> its hit: 5 (4)
    expect(labels(b).filter((l) => l === 'Moze Cascading Featherblade').length).toBe(1);
    expect(mozeCharge(ctx)).toBe(5);
  });

  it('at 0 Charge Prey ends and he comes back with a full Action Gauge minus A4\'s 20%; the last set of 3 still fires', () => {
    const { b, units, foes } = setup([mz(), filler('x')], [{ def: sleepy() }]);
    const [m, x] = units as [UnitState, UnitState];
    use(b, m, 'skill', foes[0]);
    const ctx = ctxOf(b, m);
    let guard = 0;
    while (preyOf(ctx) && guard++ < 20) use(b, x, 'basic', foes[0]);
    expect(preyOf(ctx)).toBeUndefined();
    expect(b.getBuff(foes[0]!, 'moze.vengewise')).toBeUndefined();
    expect(isDeparted(m)).toBe(false);
    expect(b.onTimeline(m)).toBe(true);
    expect(labels(b).filter((l) => l === 'Moze Cascading Featherblade').length).toBe(3);
    // 80% of a full gauge left at his SPD.
    const order = (b as unknown as { timeline: { get(id: string): { distance: number } } }).timeline.get(m.id);
    expect(order.distance).toBeCloseTo(8000);
  });

  it('the Prey enemy being defeated ends Prey and Departed at once', () => {
    const { b, units, foes } = setup([mz(), filler('x')], [{ def: sleepy() }, { def: sleepy(), id: 'b' }]);
    const [m, x] = units as [UnitState, UnitState];
    use(b, m, 'skill', foes[0]);
    foes[0]!.hp = 1;
    use(b, x, 'basic', foes[0]);
    expect(preyOf(ctxOf(b, m))).toBeUndefined();
    expect(mozeCharge(ctxOf(b, m))).toBe(0);
    expect(b.onTimeline(m)).toBe(true);
  });

  it('Ultimate works while Departed; with A6 it counts as a Follow-up, then the Talent Follow-up; Prey takes +25% Follow-up DMG', () => {
    const { b, units, foes } = setup([mz(), filler('x')], [{ def: sleepy() }]);
    const m = units[0]!;
    use(b, m, 'skill', foes[0]);
    const tags: string[][] = [];
    b.on('afterHit', ({ result }) => {
      if (result.request.source.id === m.id) tags.push(result.request.tags);
    });
    castUlt(b, m);
    expect(tags[0]).toEqual(['ult', 'followUp']);
    // Skill hit (tally 1), Ult hit (2), the Ult's Follow-up (3) -> a second Follow-up from the tally.
    expect(labels(b).filter((l) => l === 'Moze Cascading Featherblade').length).toBe(2);
    expect(b.getStat(foes[0]!, 'vulnerability', { attacker: m, target: foes[0]!, tags: ['followUp'], element: 'lightning' })).toBeCloseTo(0.25);
    // Ult hit and both Follow-ups each spent 1 Charge: 8 -> 5.
    expect(mozeCharge(ctxOf(b, m))).toBe(5);
  });

  it('A2: +1 Skill Point after the Talent Follow-up, then not again until his next turn', () => {
    const { b, units, foes } = setup([mz(), filler('x')], [{ def: sleepy() }]);
    const m = units[0]!;
    use(b, m, 'skill', foes[0]);
    const sp = b.sp;
    castUlt(b, m);
    expect(b.sp).toBe(Math.min(b.maxSp, sp + 1));
    castUlt(b, m);
    expect(b.sp).toBe(Math.min(b.maxSp, sp + 1));
  });

  it('E2: allies get CRIT DMG +40% against Prey', () => {
    const { b, units, foes } = setup([mz({ eidolon: 2 }), filler('x')], [{ def: sleepy() }, { def: sleepy(), id: 'b' }]);
    const [m, x] = units as [UnitState, UnitState];
    use(b, m, 'skill', foes[0]);
    const cd: Record<string, number> = {};
    b.on('beforeHit', ({ req }) => {
      if (req.source.id === x.id) cd[req.target.id] = (req.extraModifiers ?? []).filter((q) => q.stat === 'critDmg').reduce((s, q) => s + (q.value as number), 0);
    });
    use(b, x, 'basic', foes[0]);
    use(b, x, 'basic', foes[1]);
    expect(cd[foes[0]!.id]).toBeCloseTo(0.4);
    expect(cd[foes[1]!.id]).toBeCloseTo(0);
  });

  it('policy: Ultimate only while Prey is up, aimed at Prey', () => {
    const { b, units, foes } = setup([mz(), filler('x')], [{ def: sleepy() }]);
    const ctx = ctxOf(b, units[0]!);
    expect(moze.policy!.wantsUlt!(ctx)).toBe(false);
    use(b, units[0]!, 'skill', foes[0]);
    expect(moze.policy!.wantsUlt!(ctx)).toBe(foes[0]);
  });
});

describe('2.5 light cones and planar ornaments', () => {
  it('Scent Alone Stays True: Break Effect +60%; Woefree after the Ultimate, 10% or 18% at 150% Break Effect', () => {
    const lc = LIGHT_CONES['scent-alone-stays-true']!;
    const wear = (be: number): TeamMemberInput => ({ kit: lingsha, build: { ...build('lingsha', { traces: NO_TRACES, relicStats: { breakEffect: be } }), lightCone: { id: lc.id, superimposition: 1 } }, lightCone: lc });
    const low = setup([wear(0)], three());
    expect(low.b.getStat(low.units[0]!, 'breakEffect')).toBeCloseTo(0.373 + 0.6);
    castUlt(low.b, low.units[0]!);
    for (const e of low.foes) expect(low.b.getStat(e, 'vulnerability', { attacker: low.units[0]!, target: e, tags: ['skill'], element: 'fire' })).toBeCloseTo(0.1);
    const high = setup([wear(0.6)], three());
    castUlt(high.b, high.units[0]!);
    for (const e of high.foes) expect(high.b.getStat(e, 'vulnerability', { attacker: high.units[0]!, target: e, tags: ['skill'], element: 'fire' })).toBeCloseTo(0.18);
  });

  it('Shadowed by Night: Break Effect +28%; SPD +8% at battle start and after Break DMG, once per turn', () => {
    const lc = LIGHT_CONES['shadowed-by-night']!;
    const team: TeamMemberInput[] = [{ kit: fillerKit('h', { path: 'hunt' }), build: { ...build('h'), lightCone: { id: lc.id, superimposition: 1 } }, lightCone: lc }];
    const { b, units, foes } = setup(team, [{ def: sleepy({ toughness: 1, weaknesses: ['quantum'] }) }]);
    const h = units[0]!;
    expect(b.getStat(h, 'breakEffect')).toBeCloseTo(0.28);
    expect(b.getBuff(h, 'lc.shadowedByNight')).toBeDefined();
    b.removeBuff(h, 'lc.shadowedByNight');
    turn(b, h); // new turn: the trigger is back; the Basic ATK breaks the 1-Toughness enemy
    expect(foes[0]!.broken).toBe(true);
    expect(b.getBuff(h, 'lc.shadowedByNight')).toBeDefined();
  });

  it('Shadowed by Night: Break DoTs are DoT DMG and do not trigger it (lee 2026-12-19)', () => {
    const lc = LIGHT_CONES['shadowed-by-night']!;
    const team: TeamMemberInput[] = [{ kit: { ...fillerKit('h', { path: 'hunt' }), element: 'physical' }, build: { ...build('h'), lightCone: { id: lc.id, superimposition: 1 } }, lightCone: lc }];
    const { b, units, foes } = setup(team, [{ def: bigDummy({ toughness: 1, weaknesses: ['physical'], baseStats: { hp: 1e9, atk: 1, spd: 100 } }) }]);
    const h = units[0]!;
    use(b, h, 'basic', foes[0]); // Physical Weakness Break: Break Bleed, which ticks on the enemy's turn
    expect(foes[0]!.broken).toBe(true);
    b.removeBuff(h, 'lc.shadowedByNight');
    h.data['oncePerTurn:lc.shadowedByNight'] = false;
    let dots = 0;
    b.on('dotDamage', ({ result }) => {
      if (result.request.source.id === h.id) dots++;
    });
    internals(b).takeTurn(foes[0]!, false);
    expect(dots).toBeGreaterThan(0);
    expect(b.getBuff(h, 'lc.shadowedByNight')).toBeUndefined();
  });

  it('Iron Cavalry 4pc: the 10% DEF ignore skips Break DoTs (lee 2026-12-19)', () => {
    const set = RELIC_SETS['iron-cavalry-against-the-scourge']!;
    const team: TeamMemberInput[] = [{ kit: fillerKit('h'), build: build('h', { relicSets: [{ id: set.id, pieces: 4 }], relicStats: { breakEffect: 1.5 } }), relicSets: [set] }];
    const { b, units, foes } = setup(team, [{ def: sleepy() }]);
    const h = units[0]!;
    const q = (tags: ('break' | 'dot' | 'superBreak')[]) => b.getStat(h, 'defIgnore', { attacker: h, target: foes[0]!, tags, element: 'quantum' });
    expect(q(['break'])).toBeCloseTo(0.1);
    expect(q(['dot'])).toBeCloseTo(0);
  });

  it('tag table (lee 2026-12-19): Break DoTs are tagged DoT only, Freeze / Entanglement damage is Additional DMG, and Break DMG bonuses skip both', () => {
    const tagsOf = (element: 'physical' | 'ice', vuln: boolean) => {
      const kit = { ...fillerKit('h'), element };
      const { b, units, foes } = setup([{ kit, build: build('h') }], [{ def: bigDummy({ toughness: 1, weaknesses: [element], baseStats: { hp: 1e9, atk: 1, spd: 100 } }) }]);
      const ticks: { tags: string[]; damage: number }[] = [];
      b.on('dotDamage', ({ result }) => ticks.push({ tags: result.request.tags, damage: result.damage }));
      use(b, units[0]!, 'basic', foes[0]);
      if (vuln) b.addBuff(foes[0]!, { id: 'x.besotted', name: 'Break DMG taken', kind: 'debuff', modifiers: [{ stat: 'vulnerability', value: 1, when: { tags: ['break', 'superBreak'] } }] }, { source: units[0]! });
      internals(b).takeTurn(foes[0]!, false);
      const ev = b.events.filter((e) => e.label === 'Bleed' || e.label === 'Frozen');
      return { ticks, damage: ev.reduce((s, e) => s + e.damage, 0), ev };
    };
    const bleed = tagsOf('physical', false);
    expect(bleed.ticks[0]?.tags).toEqual(['dot']);
    expect(tagsOf('physical', true).damage).toBeCloseTo(bleed.damage);
    const ice = tagsOf('ice', false);
    expect(ice.ticks).toEqual([]); // not a DoT
    expect(ice.ev[0]?.action).toBe('break');
    expect(tagsOf('ice', true).damage).toBeCloseTo(ice.damage);
  });

  it('Lushaka: wearer Energy Regen +5%; the first character gets ATK +12% per wearer not in slot 1 (stacks, lee 2026-12-19)', () => {
    const lush = { relicSets: [{ id: lushakaTheSunkenSeas.id, pieces: 2 as const }] };
    const m = (id: string, wear: boolean): TeamMemberInput => ({ kit: fillerKit(id), build: build(id, wear ? lush : {}), relicSets: wear ? [lushakaTheSunkenSeas] : [] });
    const { b, units } = setup([m('a', false), m('b', true), m('c', true)], [{ def: sleepy() }]);
    expect(b.getStat(units[0]!, 'atkPct')).toBeCloseTo(0.24);
    expect(b.getStat(units[1]!, 'atkPct')).toBeCloseTo(0);
    expect(b.getStat(units[1]!, 'energyRegen')).toBeCloseTo(0.05);
    const solo = setup([m('a', true), m('b', false)], [{ def: sleepy() }]);
    expect(solo.b.getStat(solo.units[0]!, 'atkPct')).toBeCloseTo(0);
  });

  it('BananAmusement Park: CRIT DMG +16%, +32% more while the wearer\'s summon is out (Numby yes, Robin\'s countdown no)', () => {
    const park = { relicSets: [{ id: wondrousBananAmusementPark.id, pieces: 2 as const }] };
    const tp = setup([{ kit: topaz, build: build('topaz', park), relicSets: [wondrousBananAmusementPark] }], [{ def: sleepy() }]);
    expect(tp.b.getStat(tp.units[0]!, 'critDmg') - 0.5).toBeCloseTo(0.16 + 0.32);
    const rb = setup([{ kit: robin, build: build('robin', park), relicSets: [wondrousBananAmusementPark] }], [{ def: sleepy() }]);
    const r = rb.units[0]!;
    const before = rb.b.getStat(r, 'critDmg');
    castUlt(rb.b, r);
    expect(rb.b.units.some((u) => u.kind === 'summon' && u.ownerId === r.id && u.alive)).toBe(true);
    expect(rb.b.getStat(r, 'critDmg')).toBeCloseTo(before);
  });
});
