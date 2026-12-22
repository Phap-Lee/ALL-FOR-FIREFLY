/**
 * HSR 3.5 content: Hysilens, Cerydra and the three 3.5 light cones, and the engine additions they needed (Coup de Main:
 * COUP_DE_MAIN_FLAG, the coupDeMain event, isCopy; useAbility; triggerDot; the turnStartDots event).
 */
import { describe, expect, it } from 'vitest';
import { valueAt } from '../../core/scaling';
import type { BattleEvents, CharacterBuild, CharacterKit, DamageLogEntry, EnemyDef, LightConeDef, RelicSetDef, TargetType, UnitState } from '../../core/types';
import { Battle, type TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { acheron } from '../characters/acheron';
import { aglaea } from '../characters/aglaea';
import { anaxa } from '../characters/anaxa';
import { archer } from '../characters/archer';
import { ARCANA, blackswan } from '../characters/blackswan';
import { boothill, standoffFoe } from '../characters/boothill';
import { CHARGE, MERIT, PEERAGE, VICI, cerydra, chargeOf, meritHolder } from '../characters/cerydra';
import { STATES, VULNERABILITY, ZONE, ZONE_DEBUFF, ZONE_DOT, hysilens, pearls, stateId } from '../characters/hysilens';
import { jingliu } from '../characters/jingliu';
import { kafka } from '../characters/kafka';
import { SCOURGE, isKhaslana, phainon, COREFLAME } from '../characters/phainon';
import { CORE_RESONANCE, saber } from '../characters/saber';
import { seele } from '../characters/seele';
import { V3_5_CHARACTERS } from '../characters/v3-5';
import { CHARACTERS, PLANAR_SETS, RELIC_SETS } from '../index';
import { ALL_LIGHT_CONES, LIGHT_CONES } from '../lightcones';
import { epochEtchedInGoldenBlood, theForeverVictual } from '../lightcones/harmony';
import { ENTHRALLMENT, whyDoesTheOceanSing } from '../lightcones/nihility';
import { bandOfSizzlingThunder, scholarLostInErudition } from '../relics/cavern';
import { createKitContext, defaultPolicy } from '../runtime';

const NO_TRACES = { a2: false, a4: false, a6: false };
const only = (t: 'a2' | 'a4' | 'a6') => ({ ...NO_TRACES, [t]: true });
const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), technique: false, ...extra });
const sleepy = (o: Partial<EnemyDef> = {}) => dummyEnemy({ id: 'dummy', rank: 'elite', baseStats: { hp: 1e9, atk: 500, spd: 1 }, ...o });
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
/** `kit` with its real policy, but no Ultimate unless the test uses it (Khaslana's needs the policy's yes). */
const member = (kit: CharacterKit, extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: kit === phainon ? kit : { ...kit, policy: { ...kit.policy!, wantsUlt: () => false } }, build: build(kit.id, extra) });
const withLc = (m: TeamMemberInput, lc: LightConeDef, s: 1 | 2 | 3 | 4 | 5 = 1): TeamMemberInput => ({ ...m, build: { ...m.build, lightCone: { id: lc.id, superimposition: s } }, lightCone: lc });
/** An ally that uses `slot` on every turn. */
const ally = (id: string, slot: 'basic' | 'skill' = 'skill', o: { atk?: number; target?: TargetType; isAttack?: () => boolean } = {}): TeamMemberInput => {
  const k = simpleKit({ id, spd: 1, atk: o.atk ?? 1000, maxEnergy: 1e6, basic: { dmg: 1, toughness: 10 } });
  k.abilities.skill = { ...k.abilities.skill, target: o.target ?? 'singleEnemy', ...(o.isAttack ? { isAttack: o.isAttack } : {}) };
  return { kit: { ...k, policy: { chooseAction: () => ({ slot }), wantsUlt: () => false } }, build: build(id) };
};
function setup(team: TeamMemberInput[], foes: { def: EnemyDef; id?: string; respawn?: boolean }[] = [{ def: sleepy(), id: 'e0' }], opts: Partial<ConstructorParameters<typeof Battle>[0]> = {}) {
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
const mults = (b: Battle, hits: DamageLogEntry[], u: UnitState) => hits.map((h) => h.breakdown!.base / b.total(u, 'atk'));
const statesOn = (u: UnitState) => u.buffs.filter((x) => STATES.some((s) => x.def.id === stateId(s))).map((x) => x.def.id);
const zoneDots = (hits: DamageLogEntry[]) => hits.filter((h) => h.label === ZONE_DOT);

describe('HSR 3.5 catalogue', () => {
  it('registers Hysilens and Cerydra (no EX Eidolon) with their signature cones', () => {
    expect(V3_5_CHARACTERS.map((k) => k.id)).toEqual(['hysilens', 'cerydra']);
    for (const k of V3_5_CHARACTERS) {
      expect(CHARACTERS[k.id]).toBe(k);
      expect(k.meta.releasedIn).toBe('3.5');
      expect(k.exEidolon).toBeUndefined();
    }
    expect(LIGHT_CONES[hysilens.signatureLightCone!]).toBe(whyDoesTheOceanSing);
    expect(LIGHT_CONES[cerydra.signatureLightCone!]).toBe(epochEtchedInGoldenBlood);
  });

  it('has the three 3.5 light cones and no relic sets', () => {
    expect(ALL_LIGHT_CONES.filter((l) => l.meta.releasedIn === '3.5').map((l) => l.id).sort()).toEqual(['epoch-etched-in-golden-blood', 'the-forever-victual', 'why-does-the-ocean-sing']);
    expect([...Object.values(PLANAR_SETS), ...Object.values(RELIC_SETS)].filter((s) => s.meta.releasedIn === '3.5')).toEqual([]);
  });

  it('uses the nanoka numbers above Lv10', () => {
    expect(valueAt(hysilens.abilities.ult.params.zoneDot!, 12)).toBe(0.88);
    expect(valueAt(hysilens.abilities.talent!.params.dot!, 12)).toBe(0.275);
    expect(valueAt(hysilens.abilities.skill.params.dmg!, 12)).toBeCloseTo(1.54);
    expect(valueAt(cerydra.abilities.skill.params.critDmg!, 12)).toBe(0.792);
    expect(valueAt(cerydra.abilities.talent!.params.atk!, 12)).toBe(0.252);
    expect(valueAt(cerydra.abilities.ult.params.dmg!, 12)).toBeCloseTo(2.592);
  });
});

describe('Hysilens', () => {
  it('A2: the Zone is up at the start for 3 of her turns, on every enemy, and gives 1 Skill Point', () => {
    const { b, units: [h], foes } = setup([member(hysilens, { traces: only('a2') })], line(2));
    expect(b.sp).toBe(4);
    for (const e of foes) {
      expect(b.getStat(e, 'defReduction')).toBeCloseTo(0.25);
      expect(b.total(e, 'atk')).toBeCloseTo(500 * 0.85);
    }
    turn(b, h!);
    turn(b, h!);
    expect(b.getBuff(h!, ZONE)?.remaining).toBe(1);
    turn(b, h!);
    expect(b.getBuff(h!, ZONE)).toBeUndefined();
    for (const e of foes) expect(b.getBuff(e, ZONE_DEBUFF)).toBeUndefined();
  });

  it('a replacement enemy walks into the Zone', () => {
    const { b, units: [h], foes } = setup([member(hysilens, { traces: only('a2') })], [{ def: sleepy({ baseStats: { hp: 1, atk: 1, spd: 1 } }), id: 'e0', respawn: true }]);
    use(b, h!, 'basic', foes[0]);
    const fresh = b.enemies(h!)[0]!;
    expect(fresh).not.toBe(foes[0]);
    expect(b.getBuff(fresh, ZONE_DEBUFF)).toBeDefined();
  });

  it('Talent: one state per enemy per attack of any ally, a new one first; the 5th attack refreshes', () => {
    const { b, units: [, a], foes: [e, other] } = setup([member(hysilens, { traces: NO_TRACES }), ally('a', 'basic')], line(2));
    for (let i = 1; i <= 4; i++) {
      use(b, a!, 'basic', e);
      expect(new Set(statesOn(e!)).size).toBe(i);
    }
    const stacks = () => e!.buffs.reduce((n, x) => n + x.stacks, 0);
    const before = stacks();
    for (let i = 0; i < 30; i++) use(b, a!, 'basic', e);
    expect(statesOn(e!).length).toBe(4);
    expect(stacks()).toBeGreaterThan(before);
    expect(b.getBuff(e!, stateId('windShear'))!.stacks).toBe(5);
    expect(statesOn(other!)).toEqual([]);
  });

  it('Talent: DoTs of 25% ATK, Bleed 20% of Max HP capped at the same', () => {
    const { b, units: [h, a], foes: [e] } = setup([member(hysilens, { traces: NO_TRACES }), ally('a', 'basic')]);
    for (let i = 0; i < 4; i++) use(b, a!, 'basic', e);
    const n = b.log.length;
    turn(b, e!);
    const dots = hitsSince(b, n).filter((x) => x.tags.includes('dot'));
    expect(dots.length).toBe(4);
    for (const m of mults(b, dots, h!)) expect(m).toBeCloseTo(0.25);
  });

  it('the Zone answers each DoT of the turn start with 80% ATK, after all of them, and not its own', () => {
    const { b, units: [h, a], foes: [e] } = setup([member(hysilens, { traces: only('a2') }), ally('a', 'basic')]);
    for (let i = 0; i < 4; i++) use(b, a!, 'basic', e);
    const n = b.log.length;
    turn(b, e!);
    const dots = hitsSince(b, n).filter((x) => x.tags.includes('dot'));
    expect(dots.map((d) => d.label === ZONE_DOT)).toEqual([false, false, false, false, true, true, true, true]);
    for (const m of mults(b, zoneDots(dots), h!)) expect(m).toBeCloseTo(0.8);
  });

  it('after an attack: Kafka detonates the DoT she just caused, and the Zone answers, at most 8 (E6: 12, 100%)', () => {
    for (const eidolon of [0, 6] as const) {
      const { b, units: [h, k], foes: [e] } = setup([member(hysilens, { traces: only('a2'), eidolon }), member(kafka, { traces: NO_TRACES })]);
      let n = b.log.length;
      use(b, k!, 'skill', e);
      const own = eidolon ? 2 : 1; // E1 adds a second state
      expect(zoneDots(hitsSince(b, n)).length).toBe(own);
      // Pile up DoTs: 20 separate ones.
      for (let i = 0; i < 20; i++) b.addBuff(e!, { id: `x${i}`, name: 'x', kind: 'debuff', flags: ['dot'], dot: { element: 'fire', multiplier: 0.1, scaling: 'atk' } }, { source: k! });
      n = b.log.length;
      use(b, k!, 'skill', e);
      const z = zoneDots(hitsSince(b, n));
      expect(z.length).toBe(eidolon ? 12 : 8);
      expect(mults(b, z, h!)[0]).toBeCloseTo(eidolon ? 0.88 + 0.2 : 0.8); // E3: Ult Lv12
    }
  });

  it('Ultimate: Zone first, 200% to all, then A4 sets off every DoT at 150%', () => {
    const { b, units: [h], foes } = setup([member(hysilens, { traces: only('a4') })], line(2));
    const n = b.log.length;
    use(b, h!, 'ult');
    const hits = hitsSince(b, n);
    const m = mults(b, hits, h!);
    expect(hits.map((x) => x.targetId)).toEqual(['e0', 'e1', 'e0', 'e1', 'e0', 'e1']);
    [2, 2, 0.375, 0.375, 0.8, 0.8].forEach((v, i) => expect(m[i]).toBeCloseTo(v));
    expect(hits[0]!.breakdown!.defMult).toBeGreaterThan(0.5);
    expect(b.getBuff(h!, ZONE)?.remaining).toBe(3);
    expect(b.sp).toBe(3); // no A2, no Skill Point
    expect(foes[0]!.toughness).toBe(foes[0]!.maxToughness - (foes[0]!.weaknesses.includes('physical') ? 20 : 0));
  });

  it('Skill: +20% DMG taken lands before its damage; her policy renews it, else Basic ATK', () => {
    const { b, units: [h], foes: [e], actions } = setup([member(hysilens, { traces: NO_TRACES })]);
    const n = b.log.length;
    turn(b, h!);
    expect(hitsSince(b, n)[0]!.breakdown!.vulnMult).toBeCloseTo(1.2);
    turn(b, h!);
    expect(actions.map((a) => a.slot)).toEqual(['skill', 'basic']);
    b.getBuff(e!, VULNERABILITY)!.remaining = 1;
    turn(b, h!);
    expect(actions.at(-1)!.slot).toBe('skill');
  });

  it('A6: full 10% steps of Effect Hit Rate above 60%, max 90%; E2 shares it while the Zone is up', () => {
    const at = (ehr: number) => {
      const m = member(hysilens, { relicStats: { effectHitRate: ehr - 0.1 } });
      const { b, units: [h] } = setup([m]);
      return pearls(createKitContext(b, h!, hysilens, m.build, () => undefined));
    };
    expect([at(0.6), at(0.89), at(1.2), at(2)].map((x) => Math.round(x * 100))).toEqual([0, 30, 90, 90]);
    const { b, units: [h, a] } = setup([member(hysilens, { eidolon: 2, relicStats: { effectHitRate: 1.1 } }), ally('a')]);
    expect(b.getStat(a!, 'dmgBoost')).toBeCloseTo(0.9);
    b.removeBuff(h!, ZONE);
    expect(b.getStat(a!, 'dmgBoost')).toBe(0);
    expect(b.getStat(h!, 'dmgBoost')).toBeCloseTo(0.9);
  });

  it('Technique: 2 different states on each enemy; E1: a second set and x1.16 on DoTs; E4: RES -20%', () => {
    const { foes } = setup([member(hysilens, { technique: true, traces: NO_TRACES })], line(3));
    for (const e of foes) expect(new Set(statesOn(e)).size).toBe(2);
    const { b, units: [, a], foes: [e] } = setup([member(hysilens, { eidolon: 4, traces: only('a2') }), ally('a', 'basic')]);
    use(b, a!, 'basic', e);
    expect(e!.buffs.filter((x) => x.def.dot).length).toBe(2);
    expect(b.getStat(e!, 'resReduction')).toBeCloseTo(0.2);
    const n = b.log.length;
    turn(b, e!);
    for (const x of hitsSince(b, n).filter((y) => y.tags.includes('dot'))) expect(x.breakdown!.finalMult).toBeCloseTo(1.16);
  });

  it('the Zone DoT can cause Black Swan\'s Arcana', () => {
    const { b, units: [, , a], foes: [e] } = setup([member(hysilens, { traces: only('a2') }), member(blackswan), ally('a', 'basic')], undefined, { seed: 3 });
    const zone = b.getBuff(e!, ZONE_DEBUFF)!;
    const arcana = () => b.getBuff(e!, ARCANA)?.stacks ?? 0;
    const before = arcana();
    const heard: boolean[] = [];
    b.on('dotDamage', ({ buff, detonated }) => { if (buff === zone) heard.push(detonated); });
    b.triggerDot(e!, zone, { element: 'physical', multiplier: 0.8, scaling: 'atk' }, { label: ZONE_DOT, times: 20 });
    expect(heard).toEqual(Array(20).fill(false));
    expect(arcana()).toBeGreaterThan(before);
    use(b, a!, 'basic', e);
  });
});

describe('Cerydra', () => {
  const pair = (slot: 'basic' | 'skill' = 'skill', extra: Partial<CharacterBuild> = {}, o: Parameters<typeof ally>[2] = {}, foes = line(1)) => setup([member(cerydra, { traces: NO_TRACES, ...extra }), ally('a', slot, o)], foes);
  const fill = (c: UnitState, n: number) => { c.resources[CHARGE] = n; };

  it('Skill: Military Merit = 24% of her ATK, 1 Charge; the ally adds 1 per Basic ATK or Skill', () => {
    const { b, units: [c, a] } = pair('skill');
    use(b, c!, 'skill', a);
    expect(b.total(a!, 'atk')).toBeCloseTo(1000 + 0.24 * b.total(c!, 'atk'));
    expect(chargeOf(c!)).toBe(1);
    use(b, a!, 'basic');
    use(b, a!, 'skill');
    use(b, c!, 'basic');
    expect(chargeOf(c!)).toBe(3);
  });

  it('a new target resets Charge, and only the latest one has Military Merit', () => {
    const { b, units: [c, a, d] } = setup([member(cerydra, { traces: NO_TRACES }), ally('a'), ally('d')]);
    use(b, c!, 'skill', a);
    fill(c!, 5);
    use(b, c!, 'skill', a);
    expect(b.getBuff(a!, PEERAGE)).toBeDefined();
    use(b, c!, 'skill', d);
    expect([chargeOf(c!), !!b.getBuff(a!, MERIT), !!b.getBuff(a!, PEERAGE), !!b.getBuff(d!, MERIT)]).toEqual([1, false, false, true]);
  });

  it('at 6 Charge: Coup de Main plays the Skill twice for 1 Skill Point, no Charge in between, then 6 are spent', () => {
    const { b, units: [c, a], actions } = pair('skill');
    use(b, c!, 'skill', a);
    fill(c!, 6);
    use(b, c!, 'skill', a);
    expect(chargeOf(c!)).toBe(7);
    const critDmg = b.getStat(a!, 'critDmg', { attacker: a!, target: b.enemies(a!)[0]!, tags: ['skill'], element: 'physical' });
    expect(critDmg - b.getStat(a!, 'critDmg')).toBeCloseTo(0.72);
    expect(b.getStat(a!, 'resPen')).toBeCloseTo(0.1);
    b.gainSP(5);
    const sp = b.sp;
    const energy = a!.energy;
    actions.length = 0;
    turn(b, a!);
    expect(actions.filter((x) => x.unit === a).map((x) => [x.slot, !!x.copy])).toEqual([['skill', true], ['skill', false]]);
    expect(actions[0]!.label).toContain('(Coup de Main)');
    expect(sp - b.sp).toBe(1);
    expect(a!.energy - energy).toBe(60);
    expect(chargeOf(c!)).toBe(1);
    expect(b.getBuff(a!, PEERAGE)).toBeUndefined();
    turn(b, a!);
    expect(chargeOf(c!)).toBe(2);
  });

  it('Basic ATKs, ally-target Skills and uses that are no attack start no Coup de Main', () => {
    for (const [slot, o] of [['basic', {}], ['skill', { target: 'self' }], ['skill', { isAttack: () => false }]] as const) {
      const { b, units: [c, a], actions } = pair(slot, {}, o);
      use(b, c!, 'skill', a);
      fill(c!, 6);
      use(b, c!, 'skill', a);
      actions.length = 0;
      turn(b, a!);
      expect(actions.length).toBe(1);
      expect(chargeOf(c!)).toBe(8);
    }
  });

  it('the original goes on to a replacement enemy, and is lost when nobody is left', () => {
    for (const respawn of [true, false]) {
      const { b, units: [c, a], actions } = pair('skill', {}, {}, [{ def: sleepy({ baseStats: { hp: 1, atk: 1, spd: 1 } }), id: 'e0', respawn }] as never);
      use(b, c!, 'skill', a);
      fill(c!, 6);
      use(b, c!, 'skill', a);
      actions.length = 0;
      turn(b, a!);
      expect(actions.filter((x) => x.unit === a).length).toBe(respawn ? 2 : 1);
      expect(chargeOf(c!)).toBe(1);
    }
  });

  it('Talent: 60% Additional DMG credited to her after each attack of the ally, at most 20 until her Ultimate', () => {
    const { b, units: [c, a] } = pair('basic');
    use(b, c!, 'skill', a);
    const n = b.log.length;
    for (let i = 0; i < 25; i++) use(b, a!, 'basic');
    const extra = hitsSince(b, n).filter((h) => h.sourceUnitId === c!.id);
    expect(extra.length).toBe(20);
    expect(mults(b, extra, c!)[0]).toBeCloseTo(0.6);
    use(b, c!, 'ult');
    const m = b.log.length;
    use(b, a!, 'basic');
    expect(hitsSince(b, m).some((h) => h.sourceUnitId === c!.id)).toBe(true);
    use(b, c!, 'basic');
    expect(b.events.filter((e) => e.actorId === c!.id && e.label === 'Cerydra Ave Imperator').length).toBe(21);
  });

  it('Ultimate: +2 Charge, 240% (E4: 480%), and Military Merit for the first character when nobody has it', () => {
    const { b, units: [a, c] } = setup([ally('a'), member(cerydra, { traces: NO_TRACES, eidolon: 4 })]);
    const n = b.log.length;
    use(b, c!, 'ult');
    expect(b.getBuff(a!, MERIT)).toBeDefined();
    expect(chargeOf(c!)).toBe(2);
    expect(mults(b, hitsSince(b, n), c!)[0]).toBeCloseTo(2.4 + 2.4);
  });

  it('she can hold Military Merit herself without an endless loop', () => {
    const { b, units: [c] } = setup([member(cerydra, { traces: NO_TRACES })]);
    const atk = b.total(c!, 'atk');
    use(b, c!, 'ult');
    expect(b.total(c!, 'atk')).toBeCloseTo(1.24 * atk);
    use(b, c!, 'skill', c);
    expect(chargeOf(c!)).toBe(4);
  });

  it('A2 full steps, A4 Charge once per battle, A6 SPD and Energy', () => {
    const base = (atkFlat: number) => {
      const { b, units: [c] } = setup([member(cerydra, { traces: only('a2'), relicStats: { atkFlat } })]);
      return [b.total(c!, 'atk'), b.getStat(c!, 'critDmg')] as const;
    };
    const [atk0, cd0] = base(0);
    const at = (atk: number) => base(atk - atk0)[1] - cd0;
    expect(at(2099)).toBeCloseTo(0);
    expect(at(2101)).toBeCloseTo(0.18);
    expect(at(9000)).toBeCloseTo(3.6);
    const { b, units: [c, a] } = pair('skill', { traces: { a2: false, a4: true, a6: true } });
    const spd = [b.total(c!, 'spd'), b.total(a!, 'spd')];
    use(b, c!, 'skill', a);
    expect(b.getStat(c!, 'critRate')).toBeCloseTo(1.05);
    expect([b.total(c!, 'spd'), b.total(a!, 'spd')]).toEqual(spd.map((x) => x + 20));
    expect(b.getBuff(a!, VICI)?.remaining).toBe(3);
    use(b, a!, 'ult');
    use(b, a!, 'ult');
    expect(chargeOf(c!)).toBe(2);
    const e = c!.energy;
    use(b, a!, 'basic');
    expect(c!.energy - e).toBeCloseTo(5);
  });

  it('Eidolons 1, 2 and 6', () => {
    const { b, units: [c, a], foes: [e] } = pair('skill', { eidolon: 6 });
    const hit = { attacker: a!, target: e!, tags: ['skill' as const], element: 'physical' as const };
    const before = b.getStat(c!, 'dmgBoost');
    const energy = a!.energy;
    use(b, c!, 'skill', a);
    expect(a!.energy - energy).toBeCloseTo(2);
    expect(b.getStat(a!, 'defIgnore', hit)).toBeCloseTo(0.16);
    expect([b.getStat(a!, 'dmgBoost'), b.getStat(a!, 'resPen'), b.getStat(c!, 'dmgBoost') - before, b.getStat(c!, 'resPen')].map((x) => +x.toFixed(4))).toEqual([0.4, 0.2, 1.6, 0.2]);
    fill(c!, 5);
    use(b, c!, 'skill', a);
    expect(b.getStat(a!, 'defIgnore', hit)).toBeCloseTo(0.36);
    const n = b.log.length;
    use(b, a!, 'basic');
    expect(mults(b, hitsSince(b, n).filter((h) => h.sourceUnitId === c!.id), c!)[0]).toBeCloseTo(0.66 + 3); // E5: Talent Lv12
  });

  it('Technique: one free Skill on her ally at the start; the policy stays with that ally', () => {
    const { b, units: [c, a, d] } = setup([member(cerydra, { technique: true }), ally('a', 'basic', { atk: 900 }), ally('d', 'basic', { atk: 1000 })]);
    expect(meritHolder({ api: b, self: c! })).toBe(d);
    expect([b.sp, c!.energy, chargeOf(c!)]).toEqual([3, 30, 1]);
    b.addBuff(a!, { id: 'big', name: 'big', kind: 'buff', modifiers: [{ stat: 'atkFlat', value: 1e4 }] }, { source: a! });
    for (let i = 0; i < 6; i++) turn(b, c!);
    expect(meritHolder({ api: b, self: c! })).toBe(d);
  });

  it('policy: Skill to finish the 6th Charge, Ultimate held at 7 or more once the ally has used a Coup de Main', () => {
    const { b, units: [c, a], actions } = pair('skill');
    const last = () => actions.filter((x) => x.unit === c).at(-1)!.slot;
    turn(b, c!);
    expect(last()).toBe('skill');
    turn(b, c!);
    expect(last()).toBe('basic');
    fill(c!, 5);
    turn(b, c!);
    expect(last()).toBe('skill');
    turn(b, a!);
    const wants = () => cerydra.policy!.wantsUlt!(createKitContext(b, c!, cerydra, build('cerydra'), () => undefined));
    expect(wants()).toBe(true);
    fill(c!, 7);
    expect(wants()).toBe(false);
  });
});

describe('Coup de Main with other kits', () => {
  /** The ally (slot 2) gets Peerage, then takes one turn. */
  const coup = (m: TeamMemberInput, prep: (b: Battle, u: UnitState, e: UnitState) => void = () => undefined, foes = line(1)) => {
    const s = setup([member(cerydra, { traces: NO_TRACES }), m], foes);
    const [c, u] = s.units as [UnitState, UnitState];
    use(s.b, c, 'skill', u);
    c.resources[CHARGE] = 5;
    use(s.b, c, 'skill', u);
    prep(s.b, u, s.foes[0]!);
    s.actions.length = 0;
    const n = s.b.log.length;
    turn(s.b, u);
    return { ...s, c, u, mine: s.actions.filter((x) => x.unit === u), hits: hitsSince(s.b, n).filter((h) => h.sourceUnitId === u.id) };
  };

  it('Archer: the copy is not one of his 5 Skills (6 arrows), and the later ones give Charge', () => {
    const { b, c, mine } = coup(member(archer, { traces: NO_TRACES }), (x) => { x.addMaxSp(10); x.gainSP(20); });
    expect(mine.filter((x) => x.slot === 'skill').length).toBe(6);
    expect(b.sp).toBe(15 - 10);
    expect(chargeOf(c)).toBe(4);
  });

  it('Archer E1: the copy counts for the 3 Skills, and the 2 Skill Points come once per turn', () => {
    const gains = (sp: number) => {
      const got: [number, number][] = [];
      let skills = 0;
      const { mine } = coup(member(archer, { traces: NO_TRACES, eidolon: 1 }), (x, u) => {
        x.addMaxSp(10);
        x.gainSP(sp - x.sp);
        x.on('beforeAction', (i) => { if (i.unit === u && i.slot === 'skill' && !i.copy) skills += 1; });
        x.on('spChanged', ({ delta }) => { if (delta > 0) got.push([skills, delta]); });
      });
      return { got, skills: mine.filter((x) => x.slot === 'skill').length };
    };
    // 4 Skill Points: copy + 2 paid Skills, then the refund pays a 3rd.
    expect(gains(4)).toEqual({ got: [[2, 2]], skills: 4 });
    // Plenty: all 6 arrows, still one refund.
    expect(gains(12)).toEqual({ got: [[2, 2]], skills: 6 });
  });

  it('Boothill: the copy starts his Standoff, so the original is lost', () => {
    const { b, c, u, mine } = coup(member(boothill), (x) => x.gainSP(3));
    expect(mine.map((x) => [x.slot, !!x.copy])).toEqual([['skill', true], ['enhancedBasic', false]]);
    expect(standoffFoe(b, u)).toBeDefined();
    expect(b.sp).toBe(3); // paid when the Skill was pressed, although only the copy played
    expect(chargeOf(c)).toBe(1);
  });

  it('Khaslana: two full Foundations for 4 Scourge; Calamity starts none', () => {
    for (const [scourge, n] of [[4, 2], [0, 1]] as const) {
      const s = setup([member(cerydra, { traces: NO_TRACES }), member(phainon, { traces: NO_TRACES })], line(3));
      const [c, p] = s.units as [UnitState, UnitState];
      use(s.b, c, 'skill', p);
      c.resources[CHARGE] = 6;
      use(s.b, c, 'skill', p);
      p.resources[COREFLAME] = 12;
      internals(s.b).castQueuedUlt(p);
      expect(isKhaslana(p)).toBe(true);
      p.resources[SCOURGE] = scourge;
      s.actions.length = 0;
      internals(s.b).takeTurn(p, true);
      expect(s.actions.filter((x) => x.slot === 'enhancedSkill').length).toBe(n);
      if (n === 2) expect(p.resources[SCOURGE]).toBe(0);
      expect(chargeOf(c)).toBe(n === 2 ? 1 : 8);
    }
  });

  it('Saber keeps Core Resonance for the original, Jingliu pays 1 Syzygy for both', () => {
    const s = coup(member(saber, { traces: NO_TRACES }), (b, u) => { b.gainSP(3); u.energy = 200; u.resources[CORE_RESONANCE] = 20; });
    expect(s.mine.map((x) => x.slot)).toEqual(['skill', 'skill']);
    // 8 hits: 4 splits each, the same multiplier in both.
    const m = mults(s.b, s.hits, s.u);
    expect(m.slice(0, 4).reduce((x, y) => x + y)).toBeCloseTo(1.5 + 20 * 0.14);
    expect(m.slice(4, 8).reduce((x, y) => x + y)).toBeCloseTo(1.5 + 20 * 0.14);
    expect(s.u.resources[CORE_RESONANCE]).toBe(0);
    expect(s.u.energy).toBeCloseTo(360);
    let before = 0;
    const j = coup(member(jingliu, { traces: NO_TRACES }), (b, u) => {
      for (let i = 0; i < 3; i++) use(b, u, 'ult');
      before = Number(u.data.jlSyzygy);
    });
    expect(j.mine.filter((x) => x.slot === 'enhancedSkill').length).toBe(2);
    expect(before - Number(j.u.data.jlSyzygy)).toBe(1);
  });
});

describe('3.5 light cones', () => {
  it('Why Does the Ocean Sing: Enthrallment counts the wearer\'s debuffs for DoT taken and speeds up attackers', () => {
    const { b, units: [h, a], foes: [e] } = setup([withLc(member(hysilens, { traces: only('a2') }), whyDoesTheOceanSing), ally('a', 'basic')]);
    expect(b.getStat(h!, 'effectHitRate')).toBeCloseTo(0.5);
    expect(b.getBuff(e!, ENTHRALLMENT)).toBeDefined(); // the Zone's debuff caused it (120% real chance)
    const vuln = () => b.getStat(e!, 'vulnerability', { attacker: h!, target: e!, tags: ['dot'], element: 'physical' });
    expect(vuln()).toBeCloseTo(0.1); // Zone + Enthrallment
    const spd = b.total(a!, 'spd');
    for (let i = 0; i < 12; i++) use(b, a!, 'basic', e);
    expect(vuln()).toBeCloseTo(0.3);
    expect(b.getStat(e!, 'vulnerability', { attacker: h!, target: e!, tags: ['basic'], element: 'physical' })).toBe(0);
    expect(b.total(a!, 'spd')).toBeCloseTo(spd * 1.1);
  });

  it('Epoch Etched in Golden Blood: Skill DMG for the ally of a Skill, 1 Skill Point after an attacking Ultimate', () => {
    const { b, units: [c, a], foes: [e] } = setup([withLc(member(cerydra, { traces: NO_TRACES }), epochEtchedInGoldenBlood, 5), ally('a')]);
    const boost = (tag: 'skill' | 'basic') => b.getStat(a!, 'dmgBoost', { attacker: a!, target: e!, tags: [tag], element: 'physical' });
    use(b, c!, 'skill', a);
    expect([boost('skill'), boost('basic')]).toEqual([1.08, 0]);
    expect(b.sp).toBe(2);
    use(b, c!, 'ult');
    expect(b.sp).toBe(3);
  });

  it('The Forever Victual: ATK +8% per Skill, up to 3', () => {
    const { b, units: [c, a] } = setup([withLc(member(cerydra, { traces: NO_TRACES }), theForeverVictual), ally('a')]);
    const pct = () => b.getStat(c!, 'atkPct');
    const start = pct();
    for (let i = 0; i < 4; i++) use(b, c!, 'skill', a);
    expect(pct() - start).toBeCloseTo(0.24);
  });
});

describe('the points lee asked to guard (2026-12-22)', () => {
  /** Slot 1 = Cerydra, slot 2 = the ally with Military Merit; Charge set by hand (6 = Peerage). */
  const backed = (m: TeamMemberInput, charge: number, foes = line(1), cer: Partial<CharacterBuild> = { traces: NO_TRACES }) => {
    const s = setup([member(cerydra, cer), m], foes);
    const [c, u] = s.units as [UnitState, UnitState];
    s.b.gainSP(3);
    use(s.b, c, 'skill', u);
    if (charge > 0) {
      c.resources[CHARGE] = charge - 1;
      use(s.b, c, 'skill', u);
    }
    s.actions.length = 0;
    return { ...s, c, u };
  };

  it('A2: a battle starts with 4 Skill Points instead of 3', () => {
    expect(setup([member(hysilens, { traces: only('a2') })]).b.sp).toBe(4);
    expect(setup([member(hysilens, { traces: NO_TRACES })]).b.sp).toBe(3);
  });

  it('Anaxa: copy and original each earn an extra Skill (4 in a row); only the extra ones give Charge', () => {
    const { b, c, u, actions } = backed(member(anaxa, { traces: NO_TRACES }), 6);
    internals(b).castQueuedUlt(u); // all seven Weaknesses, so Qualitative Disclosure is up
    actions.length = 0;
    turn(b, u);
    expect(actions.filter((x) => x.unit === u).map((x) => [x.slot, !!x.copy])).toEqual([['skill', true], ['skill', false], ['skill', false], ['skill', false]]);
    expect(chargeOf(c)).toBe(2);
    expect(b.getBuff(u, PEERAGE)).toBeUndefined();
  });

  it('Seele: Skills in Resurgence and her automatic Skill (4.2 rework) start Coup de Main; else the automatic one gives 1 Charge', () => {
    const { b, c, u, foes: [e], actions } = backed(member({ ...seele, policy: defaultPolicy }, { traces: NO_TRACES }), 6);
    internals(b).takeTurn(u, true);
    expect(actions.filter((x) => x.unit === u && x.slot === 'skill').length).toBe(2);
    expect(chargeOf(c)).toBe(0);
    // An ally attacks an enemy below 50% HP: once per Seele turn.
    const auto = (charge: number) => {
      c.resources[CHARGE] = charge - 1;
      use(b, c, 'skill', u);
      e!.hp = b.maxHp(e!) * 0.4;
      const [sp, energy] = [b.sp, u.energy];
      actions.length = 0;
      use(b, c, 'basic', e, 'followUp');
      expect([b.sp, u.energy]).toEqual([sp, energy]);
      return actions.filter((x) => x.unit === u).map((x) => [x.label, !!x.copy]);
    };
    expect(auto(6)).toEqual([['Seele Auto-Skill (Coup de Main)', true], ['Seele Auto-Skill', false]]);
    expect(chargeOf(c)).toBe(0);
    expect(b.getBuff(u, PEERAGE)).toBeUndefined();
    e!.hp = b.maxHp(e!);
    turn(b, u); // her next real turn: the automatic Skill is ready again
    expect(auto(2)).toEqual([['Seele Auto-Skill', false]]);
    expect(chargeOf(c)).toBe(3);
  });

  it('Joint ATK: only the memomaster\'s half gives Additional DMG, but each half rolls Hysilens\' Talent', () => {
    const fight = (first: CharacterKit) => {
      const s = setup([member(first, { traces: NO_TRACES }), member(aglaea, { traces: NO_TRACES })], line(1));
      const [h, a] = s.units as [UnitState, UnitState];
      if (first === cerydra) use(s.b, h, 'skill', a);
      else use(s.b, h, 'ult');
      use(s.b, a, 'skill');
      use(s.b, a, 'ult');
      return { ...s, h, a };
    };
    const x = fight(cerydra);
    const n = x.b.log.length;
    use(x.b, x.a, 'enhancedBasic', x.foes[0]);
    expect(hitsSince(x.b, n).filter((h) => h.label === 'Cerydra Ave Imperator').length).toBe(1);
    expect(hitsSince(x.b, n).some((h) => h.sourceUnitId !== x.a.id && h.label.startsWith('Garmentmaker'))).toBe(true);
    // Two attacks, so 2 new states.
    const y = fight(hysilens);
    for (const s of STATES) y.b.removeBuff(y.foes[0]!, stateId(s));
    use(y.b, y.a, 'enhancedBasic', y.foes[0]);
    expect(statesOn(y.foes[0]!).length).toBe(2);
  });

  it('Acheron: Hysilens\' Ultimate (Zone and Talent states on 3 enemies) is 1 Slashed Dream', () => {
    const { b, units: [h, a] } = setup([member(hysilens, { traces: NO_TRACES }), member(acheron, { traces: NO_TRACES })], line(3));
    const before = a!.resources.slashedDream ?? 0;
    use(b, h!, 'ult');
    expect((a!.resources.slashedDream ?? 0) - before).toBe(1);
  });

  it('Phainon with E1: each of her Skills is 2 Coreflame; Khaslana still feeds her Charge, Energy and Additional DMG', () => {
    const s = setup([member(cerydra, { traces: only('a6'), eidolon: 1 }), member(phainon, { traces: only('a4') })], line(1));
    const [c, p] = s.units as [UnitState, UnitState];
    use(s.b, c, 'skill', p);
    expect(p.resources[COREFLAME]).toBe(2);
    p.resources[COREFLAME] = 12;
    internals(s.b).castQueuedUlt(p);
    expect(isKhaslana(p)).toBe(true);
    const [charge, energy, n] = [chargeOf(c), c.energy, s.b.log.length];
    use(s.b, p, 'enhancedBasic', s.foes[0]);
    expect(chargeOf(c) - charge).toBe(1);
    expect(c.energy - energy).toBeCloseTo(5);
    expect(hitsSince(s.b, n).filter((h) => h.label === 'Cerydra Ave Imperator').length).toBe(1);
  });

  it('Why Does the Ocean Sing on two wearers: the count follows the latest wearer only', () => {
    const { b, units: [h, k], foes: [e] } = setup([withLc(member(hysilens, { traces: only('a2') }), whyDoesTheOceanSing), withLc(member(kafka, { traces: NO_TRACES }), whyDoesTheOceanSing, 5)]);
    for (let i = 0; i < 12; i++) use(b, h!, 'basic', e);
    for (let i = 0; i < 12 && b.getBuff(e!, ENTHRALLMENT)!.sourceId !== k!.id; i++) use(b, k!, 'ult');
    const on = b.getBuff(e!, ENTHRALLMENT)!;
    expect(on.sourceId).toBe(k!.id);
    const mine = e!.buffs.filter((x) => x.def.kind === 'debuff' && x.sourceId === k!.id).length;
    expect(mine).toBeLessThan(6);
    expect(b.getStat(e!, 'vulnerability', { attacker: k!, target: e!, tags: ['dot'], element: 'lightning' })).toBeCloseTo(0.1 * mine);
  });

  it('The Forever Victual at S5: ATK +80% in all', () => {
    const { b, units: [c, a] } = setup([withLc(member(cerydra, { traces: NO_TRACES }), theForeverVictual, 5), ally('a')]);
    const bare = setup([member(cerydra, { traces: NO_TRACES })]);
    for (let i = 0; i < 4; i++) use(b, c!, 'skill', a);
    expect(b.getStat(c!, 'atkPct') - bare.b.getStat(bare.units[0]!, 'atkPct')).toBeCloseTo(0.8);
  });
});

describe('Seele and Archer with Coup de Main: lee\'s edge cases (2026-12-22)', () => {
  const quick = (kit: CharacterKit) => ({ ...kit, policy: { chooseAction: (ctx: { api: { sp: number } }) => ({ slot: ctx.api.sp > 0 ? 'skill' as const : 'basic' as const }), wantsUlt: (ctx: { self: UnitState }) => !!ctx.self.data.wantsUlt } });
  /** Cerydra, Seele and (optional) a relic set on Seele; `charge` as wanted. */
  const seeleTeam = (o: { relic?: RelicSetDef; charge?: number; foes?: ReturnType<typeof line>; eidolon?: CharacterBuild['eidolon']; targeting?: 'highestRank' } = {}) => {
    const m: TeamMemberInput = { kit: quick(seele), build: build('seele', { traces: NO_TRACES, eidolon: o.eidolon ?? 0, ...(o.relic ? { relicSets: [{ id: o.relic.id, pieces: 4 as const }] } : {}) }), ...(o.relic ? { relicSets: [o.relic] } : {}) };
    const s = setup([member(cerydra, { traces: only('a6') }), m, ally('x', 'basic')], o.foes ?? line(1), o.targeting ? { targeting: o.targeting } : {});
    const [c, u, x] = s.units as [UnitState, UnitState, UnitState];
    use(s.b, c, 'skill', u);
    if (o.charge) {
      c.resources[CHARGE] = o.charge - 1;
      use(s.b, c, 'skill', u);
    }
    s.actions.length = 0;
    const low = (e: UnitState, pct: number) => { e.hp = s.b.maxHp(e) * pct; };
    const played = () => s.actions.filter((i) => i.unit === u).map((i) => `${i.label}${i.kind === 'extraTurn' ? ' [extra turn]' : ''}`);
    return { ...s, c, u, x, low, played };
  };
  const AUTO = 'Seele Auto-Skill';
  const COPY = 'Seele Auto-Skill (Coup de Main)';

  it('automatic Skill: no SP, no Energy, SPD buff on; +5 Energy for Cerydra, +10 with Coup de Main; once per real turn', () => {
    for (const [charge, energy, charges] of [[0, 5, 2], [6, 10, 0]] as const) {
      const { b, c, u, x, foes: [e], low, played } = seeleTeam({ charge, eidolon: 2 });
      low(e!, 0.4);
      const [sp, own, hers, spd] = [b.sp, u.energy, c.energy, b.getStat(u, 'spdPct')];
      use(b, x, 'basic', e, 'followUp');
      expect(played()).toEqual(charge ? [COPY, AUTO] : [AUTO]);
      expect([b.sp, u.energy]).toEqual([sp, own]);
      expect(c.energy - hers).toBeCloseTo(energy);
      expect(chargeOf(c)).toBe(charges);
      expect(b.getStat(u, 'spdPct') - spd).toBeCloseTo(charge ? 0.5 : 0.25); // E2: 2 stacks
      // Not again this turn, and an extra turn (Resurgence) does not reset it.
      const count = () => played().filter((l) => l.startsWith(AUTO)).length;
      const before = count();
      use(b, x, 'basic', e, 'followUp');
      internals(b).takeTurn(u, true);
      internals(b).resolveQueue();
      use(b, x, 'basic', e, 'followUp');
      expect(count()).toBe(before);
      turn(b, u);
      use(b, x, 'basic', e, 'followUp');
      expect(count()).toBeGreaterThan(before);
    }
  });

  it('Band of Sizzling Thunder: an off-turn automatic Skill keeps the ATK until the end of her next real turn', () => {
    const { b, u, x, foes: [e], low } = seeleTeam({ relic: bandOfSizzlingThunder });
    const on = () => !!b.getBuff(u, 'relic.bandSizzling');
    low(e!, 0.4);
    use(b, x, 'basic', e);
    expect(on()).toBe(true);
    turn(b, x);
    expect(on()).toBe(true);
    b.gainSP(-10);
    low(e!, 1); // so her own attack sets off no new automatic Skill
    turn(b, u); // Basic ATK
    expect(on()).toBe(false);
  });

  it('Scholar Lost in Erudition: the automatic Skill uses up the "next Skill" bonus', () => {
    const { b, u, x, foes: [e], low } = seeleTeam({ relic: scholarLostInErudition });
    u.energy = 120;
    u.data.wantsUlt = true;
    internals(b).castQueuedUlt(u);
    u.data.wantsUlt = false;
    expect(b.getBuff(u, 'relic.scholarNextSkill')).toBeDefined();
    low(e!, 0.4);
    use(b, x, 'basic', e);
    expect(b.getBuff(u, 'relic.scholarNextSkill')).toBeUndefined();
  });

  it('her own Coup de Main kills: the automatic Skill plays after both, on the lowest HP %, before Resurgence, for 1 Charge', () => {
    // e2 has the lowest HP %, although this fight aims at the highest rank (the first one).
    const { b, c, u, foes, low, played } = seeleTeam({ charge: 8, foes: line(3), targeting: 'highestRank' });
    b.gainSP(3);
    const n = b.log.length;
    low(foes[0]!, 1e-7); // 100 HP
    low(foes[2]!, 0.7);
    const hers = c.energy;
    internals(b).takeTurn(u, false);
    expect(chargeOf(c)).toBe(2);
    internals(b).resolveQueue();
    const list = played();
    expect(list.slice(0, 3)).toEqual(['Seele Sheathed Blade (Coup de Main)', 'Seele Sheathed Blade', AUTO]);
    expect(list[3]).toContain('[extra turn]');
    expect(hitsSince(b, n).filter((h) => h.label.includes('Auto-Skill') || h.sourceUnitId === u.id)[2]!.targetId).toBe('e2');
    // 2 left + 1 (automatic Skill) + 1 (Resurgence); Energy: 5 for each of the 4 Skills.
    expect(chargeOf(c)).toBe(4);
    expect(c.energy - hers).toBeCloseTo(20);
  });

  it('Archer: Peerage in mid-chain makes the copy his 3rd Skill; paid first, so its 2 Skill Points do not overflow', () => {
    const run = (sp: number, refill: number) => {
      const s = setup([member(cerydra, { traces: NO_TRACES }), member(archer, { traces: NO_TRACES, eidolon: 1 })]);
      const [c, a] = s.units as [UnitState, UnitState];
      use(s.b, c, 'skill', a);
      c.resources[CHARGE] = 4;
      s.b.gainSP(sp - s.b.sp);
      const seen: string[] = [];
      let skills = 0;
      s.b.on('beforeAction', (i) => {
        if (i.unit === a && i.slot === 'skill') { skills += 1; seen.push(i.copy ? 'copy' : 'skill'); }
      });
      s.b.on('afterAction', (i) => { if (i.unit === a && skills === 2 && refill) s.b.gainSP(refill); }); // Sparkle's Ultimate
      s.b.on('spChanged', ({ delta, overflow }) => { if (skills === 3 && delta + (overflow ?? 0) > 0) seen.push(`+${delta}${overflow ? ` lost ${overflow}` : ''}`); });
      turn(s.b, a);
      return seen;
    };
    // 5 Skill Points: 5 -> 3 -> 1, too few to start the 3rd.
    expect(run(5, 0)).toEqual(['skill', 'skill']);
    // Filled up to the maximum of 5 between Skill 2 and 3: 5 -> 3, copy +2 -> 5, original free, then 2 more.
    expect(run(5, 4)).toEqual(['skill', 'skill', 'copy', '+2', 'skill', 'skill', 'skill']);
  });

  it('Anaxa with his last Skill Point: the original is paid for too', () => {
    const s = setup([member(cerydra, { traces: NO_TRACES }), member(anaxa, { traces: NO_TRACES })]);
    const [c, a] = s.units as [UnitState, UnitState];
    use(s.b, c, 'skill', a);
    c.resources[CHARGE] = 5;
    use(s.b, c, 'skill', a);
    s.b.gainSP(1 - s.b.sp);
    s.actions.length = 0;
    turn(s.b, a);
    expect(s.actions.filter((x) => x.unit === a).slice(0, 2).map((x) => [x.slot, !!x.copy])).toEqual([['skill', true], ['skill', false]]);
    expect(s.b.sp).toBe(0);
  });
});
