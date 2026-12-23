/**
 * HSR 3.6 content: Evernight, Dan Heng • Permansor Terrae, the two 3.6 light cones and the two cavern sets, and the engine
 * addition they needed (SummonDef.actor / isAttack).
 */
import { describe, expect, it } from 'vitest';
import type { BattleEvents, CharacterBuild, CharacterKit, DamageLogEntry, EnemyDef, KitContext, LightConeDef, RelicSetDef, UnitState } from '../../core/types';
import { Battle, type TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { aglaea } from '../characters/aglaea';
import { aventurine } from '../characters/aventurine';
import { blade } from '../characters/blade';
import { castorice, netherwingOf } from '../characters/castorice';
import { A2_CD, MEMORIA, PARTING, RIDDLE, SKILL_CD, TALENT_CD, evernight, eveyOf, memoria, riddleCharge } from '../characters/evernight';
import { AFTER_RAIN, TECHNIQUE_HP, hyacine } from '../characters/hyacine';
import { BONDMATE, SOULDRAGON, bondmateOf, enhancedActions, permansorTerrae, shieldOf, skillShield, souldragonOf } from '../characters/permansorterrae';
import { jingliu } from '../characters/jingliu';
import { mydei } from '../characters/mydei';
import { isKhaslana, phainon, COREFLAME } from '../characters/phainon';
import { trailblazerRemembrance } from '../characters/trailblazer-remembrance';
import { V3_6_CHARACTERS } from '../characters/v3-6';
import { hasSummon } from '../helpers';
import { CHARACTERS, PLANAR_SETS, RELIC_SETS } from '../index';
import { LIGHT_CONES } from '../lightcones';
import { REDOUBT, thoughWorldsApart } from '../lightcones/preservation';
import { NOCTIS, makeFarewellsMoreBeautiful, toEvernightsStars } from '../lightcones/remembrance';
import { DELIVERER, longevousDisciple, selfEnshroudedRecluse, worldRemakingDeliverer } from '../relics/cavern';
import { boneCollectionsSereneDemesne, fleetOfTheAgeless, wondrousBananAmusementPark } from '../relics/planar';
import { createKitContext, defaultPolicy } from '../runtime';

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
/** `kit` with its real policy, but no Ultimate unless the test uses it (Khaslana's needs the policy's yes). */
const member = (kit: CharacterKit, extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({ kit: kit === phainon ? kit : { ...kit, policy: { ...(kit.policy ?? defaultPolicy), wantsUlt: () => false } }, build: build(kit.id, extra) });
const withLc = (m: TeamMemberInput, lc: LightConeDef, s: 1 | 2 | 3 | 4 | 5 = 1): TeamMemberInput => ({ ...m, build: { ...m.build, lightCone: { id: lc.id, superimposition: s } }, lightCone: lc });
const withSet = (m: TeamMemberInput, set: RelicSetDef, pieces: 2 | 4 = 4): TeamMemberInput => ({ ...m, build: { ...m.build, relicSets: [{ id: set.id, pieces }] }, relicSets: [set] });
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
const base = (hits: DamageLogEntry[]) => hits.map((h) => h.breakdown!.base);
const sum = (n: number[]) => n.reduce((a, x) => a + x, 0);

describe('HSR 3.6 catalogue', () => {
  it('registers both characters (no EX Eidolon) with their signature cones', () => {
    expect(V3_6_CHARACTERS.map((k) => k.id)).toEqual(['evernight', 'permansorterrae']);
    for (const k of V3_6_CHARACTERS) {
      expect(CHARACTERS[k.id]).toBe(k);
      expect(k.meta.releasedIn).toBe('3.6');
      expect(k.exEidolon).toBeUndefined();
      expect(LIGHT_CONES[k.signatureLightCone!]!.path).toBe(k.path);
      expect(LIGHT_CONES[k.signatureLightCone!]!.meta.releasedIn).toBe('3.6');
    }
  });

  it('adds two cavern sets and no planar ornaments', () => {
    expect(Object.values(RELIC_SETS).filter((s) => s.meta.releasedIn === '3.6').map((s) => s.id)).toEqual(['world-remaking-deliverer', 'self-enshrouded-recluse']);
    expect(Object.values(PLANAR_SETS).filter((s) => s.meta.releasedIn === '3.6')).toEqual([]);
  });
});

describe('Evernight', () => {
  const evernightTeam = (extra: Partial<CharacterBuild> = {}, more: TeamMemberInput[] = [], foes = line(1)) => {
    const s = setup([member(evernight, extra), ...more], foes);
    const self = s.units[0]!;
    const evey = () => eveyOf({ api: s.b, self })!;
    return { ...s, self, evey };
  };

  it('starts with Evey (SPD 160, 50% of her Max HP), 70 Energy and 1 Memoria', () => {
    const { b, self, evey } = evernightTeam();
    expect(b.total(evey(), 'spd')).toBeCloseTo(160);
    expect(b.maxHp(evey())).toBeCloseTo(0.5 * b.maxHp(self));
    expect(self.energy).toBeCloseTo(70);
    expect(memoria(self)).toBe(1);
    // "When summoned, this unit immediately takes action."
    expect(b.turnOrder()[0]).toBe(evey());
  });

  it('Skill: no Skill Point, 5% + 10% HP, 1 + 2 + 2 + 2 Memoria, heals Evey', () => {
    const { b, self, evey } = evernightTeam();
    const sp = b.sp;
    const memo = evey();
    memo.hp = 1;
    self.resources[MEMORIA] = 0;
    self.energy = 0;
    use(b, self, 'skill', self);
    expect(b.sp).toBe(sp);
    expect(self.hp).toBeCloseTo(b.maxHp(self) * 0.95 * 0.9);
    // A2 HP cost (+2), A4 (+1), Skill HP cost (+2), the Skill itself (+2).
    expect(memoria(self)).toBe(7);
    expect(self.energy).toBeCloseTo(35);
    expect(evey()).toBe(memo);
    expect(memo.hp).toBeCloseTo(1 + 0.5 * b.maxHp(memo));
  });

  it('an HP loss gives both CRIT DMG +60% for 2 turns and 2 Memoria, once per attack and unit', () => {
    const { b, self, evey } = evernightTeam({ traces: NO_TRACES });
    const [cd, memoCd] = [b.getStat(self, 'critDmg'), b.getStat(evey(), 'critDmg')];
    b.asOneHpLoss(() => {
      b.consumeHp(self, 100, 'x');
      b.consumeHp(self, 100, 'x');
      b.consumeHp(evey(), 10, 'x');
    });
    expect(memoria(self)).toBe(4);
    expect(b.getStat(self, 'critDmg')).toBeCloseTo(cd + 0.6);
    expect(b.getStat(evey(), 'critDmg')).toBeCloseTo(memoCd + 0.6);
    expect(b.getBuff(self, TALENT_CD)!.remaining).toBe(2);
    b.consumeHp(self, 100, 'x');
    expect(memoria(self)).toBe(6);
    expect(b.getStat(self, 'critDmg')).toBeCloseTo(cd + 0.6);
  });

  it('A2: CRIT Rate +35% for both, and 5% of the user\'s own HP for CRIT DMG +15%', () => {
    const { b, self, evey } = evernightTeam({ traces: only('a2') });
    const off = evernightTeam({ traces: NO_TRACES });
    expect(b.getStat(self, 'critRate') - off.b.getStat(off.self, 'critRate')).toBeCloseTo(0.35);
    expect(b.getStat(evey(), 'critRate') - off.b.getStat(off.evey(), 'critRate')).toBeCloseTo(0.35);
    turn(b, evey());
    expect(self.hp).toBeCloseTo(b.maxHp(self));
    expect(evey().hp).toBeCloseTo(0.95 * b.maxHp(evey()));
    expect(b.getBuff(self, A2_CD)).toBeDefined();
    expect(b.getBuff(evey(), A2_CD)).toBeDefined();
  });

  it('Whirling, Like Rain: 6 hits of 50% + 10% per 4 Memoria of Evey\'s Max HP, 20 Energy, +1 Memoria', () => {
    const { b, self, evey, foes } = evernightTeam({ traces: NO_TRACES });
    self.resources[MEMORIA] = 11;
    const n = b.log.length;
    const toughness = foes[0]!.toughness;
    turn(b, evey());
    const hits = hitsSince(b, n);
    expect(base(hits).map((x) => x / b.maxHp(evey()))).toEqual([0.07, 0.07, 0.07, 0.07, 0.07, 0.35].map((x) => expect.closeTo(x)));
    expect(toughness - foes[0]!.toughness).toBeCloseTo(foes[0]!.weaknesses.includes('ice') ? 10 : 0);
    expect(self.energy).toBeCloseTo(20);
    expect(memoria(self)).toBe(12);
  });

  it('at 16 Memoria Evey acts at once, one time, and uses Dew', () => {
    const { b, self, evey, foes } = evernightTeam({ traces: NO_TRACES }, [], line(3));
    turn(b, evey());
    const called: number[] = [];
    b.on('actionAdvanced', (e) => called.push(e.unit === evey() ? e.pct : NaN));
    self.resources[MEMORIA] = 13;
    b.consumeHp(self, 10, 'x');
    expect(called).toEqual([]);
    self.resources[MEMORIA] = 14;
    b.consumeHp(self, 10, 'x');
    expect(called).toEqual([1]);
    b.consumeHp(self, 10, 'x');
    expect(memoria(self)).toBe(18);
    // Already called for this Memoria.
    expect(called).toEqual([1]);
    const memo = evey();
    const max = b.maxHp(memo);
    const n = b.log.length;
    self.energy = 0;
    turn(b, memo);
    const hits = hitsSince(b, n);
    const aim = hits.find((h) => h.breakdown!.base > 0.1 * 18 * max)!.targetId;
    expect(foes.map((f) => f.id)).toContain(aim);
    expect(hits).toHaveLength(3);
    for (const h of hits) expect(h.breakdown!.base).toBeCloseTo((h.targetId === aim ? 0.12 : 0.06) * 18 * max);
    expect(memo.alive).toBe(false);
    expect(eveyOf({ api: b, self })).toBeUndefined();
    // Losing its HP is one more HP loss.
    expect(memoria(self)).toBe(2);
    expect(self.energy).toBeCloseTo(10);
  });

  it('Dew counts the Memoria its own start gives (KQM: 3) and returns 1 Skill Point', () => {
    const { b, self, evey } = evernightTeam();
    self.resources[MEMORIA] = 16;
    const memo = evey();
    const max = b.maxHp(memo);
    const sp = b.sp;
    const n = b.log.length;
    turn(b, memo);
    expect(base(hitsSince(b, n))[0]! / max).toBeCloseTo(0.12 * 19);
    expect(b.sp).toBe(sp + 1);
  });

  it('when Evey disappears her SPD goes up by 10% + 1% per Memoria (40 at most) until her next turn', () => {
    const spdAfter = (points: number) => {
      const { b, self, evey } = evernightTeam({ traces: NO_TRACES });
      const spd = b.total(self, 'spd');
      self.resources[MEMORIA] = points;
      turn(b, evey());
      const ratio = b.total(self, 'spd') / spd;
      turn(b, self);
      expect(b.getBuff(self, PARTING)).toBeUndefined();
      return ratio;
    };
    expect(spdAfter(20)).toBeCloseTo(1.3);
    expect(spdAfter(60)).toBeCloseTo(1.5);

    // Gone when her turn starts, before she acts.
    const { b, self, evey, actions } = evernightTeam({ traces: NO_TRACES });
    self.resources[MEMORIA] = 20;
    turn(b, evey());
    expect(b.getBuff(self, PARTING)).toBeDefined();
    const during: boolean[] = [];
    b.on('beforeAction', ({ unit }) => {
      if (unit === self) during.push(!!b.getBuff(self, PARTING));
    });
    turn(b, self);
    expect(actions.length).toBeGreaterThan(0);
    expect(during[0]).toBe(false);
  });

  it('enemy hits can take Evey off the field: SPD +10%, and the next Skill brings a new Evey with the running buffs', () => {
    const { b, self, evey } = evernightTeam({ traces: NO_TRACES });
    const spd = b.total(self, 'spd');
    const old = evey();
    b.consumeHp(old, 1e9, 'x', old, { canDeplete: true });
    expect(old.alive).toBe(false);
    expect(b.total(self, 'spd') / spd).toBeCloseTo(1.1);
    use(b, self, 'skill', self);
    expect(evey()).not.toBe(old);
    expect(evey().hp).toBeCloseTo(b.maxHp(evey()));
    expect(b.getBuff(evey(), TALENT_CD)).toBeDefined();
    expect(b.turnOrder()[0]).toBe(evey());
  });

  it('Skill: ally memosprites get 24% of her CRIT DMG, for 2 of her turns, also ones summoned later', () => {
    const { b, self, evey, units } = evernightTeam({ traces: NO_TRACES }, [member(trailblazerRemembrance)]);
    const tb = units[1]!;
    b.consumeHp(self, 1, 'x');
    const before = b.getStat(evey(), 'critDmg');
    use(b, self, 'skill', self);
    const share = 0.24 * b.getStat(self, 'critDmg');
    expect(b.getStat(evey(), 'critDmg')).toBeCloseTo(before + share);
    use(b, tb, 'skill', tb);
    const mem = b.memospriteOf(tb)!;
    const withBuff = b.getStat(mem, 'critDmg');
    // Counts at the start of her turns.
    expect(b.getBuff(self, SKILL_CD)!.remaining).toBe(2);
    b.removeBuff(self, SKILL_CD);
    // Friends! Together! ignores converted CRIT DMG, so Mem loses exactly the share.
    expect(withBuff - b.getStat(mem, 'critDmg')).toBeCloseTo(share);
    use(b, self, 'skill', self);
    turn(b, self);
    expect(b.getBuff(self, SKILL_CD)!.remaining).toBe(2);
  });

  it('Skill: the share follows her CRIT DMG while it lasts, without converted CRIT DMG', () => {
    const { b, self, units } = evernightTeam({ traces: NO_TRACES }, [member(trailblazerRemembrance)]);
    const tb = units[1]!;
    use(b, self, 'skill', self);
    use(b, tb, 'skill', tb);
    const mem = b.memospriteOf(tb)!;
    const [hers, mems] = [b.getStat(self, 'critDmg'), b.getStat(mem, 'critDmg')];
    const plus = (id: string, conversion: boolean) => b.addBuff(self, { id, name: id, kind: 'buff', modifiers: [{ stat: 'critDmg', value: 0.5, conversion }] }, { source: self });
    plus('plain', false);
    expect(b.getStat(self, 'critDmg')).toBeCloseTo(hers + 0.5);
    expect(b.getStat(mem, 'critDmg')).toBeCloseTo(mems + 0.12);
    plus('converted', true);
    expect(b.getStat(mem, 'critDmg')).toBeCloseTo(mems + 0.12);
    b.removeBuff(self, 'plain');
    expect(b.getStat(mem, 'critDmg')).toBeCloseTo(mems);
  });

  it('Evey\'s base Max HP is 50% of hers before the battle; a buff counts only on Evey itself, and its HP is cut when that ends', () => {
    const { b, self, evey } = evernightTeam({ traces: NO_TRACES });
    const [memo, hp] = [evey(), b.sheetTotal(self, 'hp')];
    const plus = (u: UnitState, id: string) => b.addBuff(u, { id, name: id, kind: 'buff', modifiers: [{ stat: 'hpFlat', value: 1000 }] }, { source: self });
    plus(self, 'hers');
    expect(b.maxHp(memo)).toBeCloseTo(0.5 * hp);
    plus(memo, 'its');
    expect(b.maxHp(memo)).toBeCloseTo(0.5 * hp + 1000);
    expect(memo.hp).toBeCloseTo(0.5 * hp);
    memo.hp = b.maxHp(memo);
    const losses: string[] = [];
    b.on('hpReduced', ({ unit }) => losses.push(unit.id));
    b.removeBuff(memo, 'its');
    expect(memo.hp).toBeCloseTo(0.5 * hp);
    expect(losses).toEqual([]);
    // A new Evey while hers is up: the same number.
    b.removeMemosprite(memo, 'test');
    use(b, self, 'skill', self);
    expect(b.maxHp(evey())).toBeCloseTo(0.5 * hp);
  });

  it('Evey pays 5% of its HP for its own Memosprite Skill, and that gives 2 Memoria and CRIT DMG', () => {
    const { b, self, evey } = evernightTeam({ traces: only('a2') });
    const memo = evey();
    memo.hp = b.maxHp(memo);
    self.resources[MEMORIA] = 0;
    const cd = b.getStat(memo, 'critDmg');
    turn(b, memo);
    expect(memo.hp).toBeCloseTo(0.95 * b.maxHp(memo));
    // HP cost +2, the attack itself +1.
    expect(memoria(self)).toBe(3);
    expect(b.getStat(memo, 'critDmg') - cd).toBeCloseTo(0.6 + 0.15);
  });

  it('A6: 5 / 15 / 50 / 65% more CRIT DMG with 1 / 2 / 3 / 4 Remembrance characters', () => {
    const bonus = (n: number) => {
      const others = [trailblazerRemembrance, castorice, hyacine].slice(0, n - 1).map((k) => member(k));
      const cd = (traces: CharacterBuild['traces']) => {
        const { b, self, evey } = evernightTeam({ traces }, others);
        const before = b.getStat(evey(), 'critDmg');
        use(b, self, 'skill', self);
        return b.getStat(evey(), 'critDmg') - before;
      };
      return cd(only('a6')) - cd(NO_TRACES);
    };
    expect([1, 2, 3, 4].map(bonus)).toEqual([0.05, 0.15, 0.5, 0.65].map((x) => expect.closeTo(x)));
  });

  it('A4: every ally memosprite\'s ability gives 5 Energy and 1 Memoria', () => {
    const { b, self, units } = evernightTeam({ traces: only('a4') }, [member(trailblazerRemembrance)]);
    const tb = units[1]!;
    use(b, tb, 'skill', tb);
    const [energy, points] = [self.energy, memoria(self)];
    turn(b, b.memospriteOf(tb)!);
    expect(self.energy - energy).toBeCloseTo(5);
    expect(memoria(self) - points).toBe(1);
    use(b, tb, 'basic');
    expect(memoria(self) - points).toBe(1);
  });

  it('A4: each Breath of Netherwing and its Claw counts on its own, Wings do not', () => {
    const { b, self, units } = evernightTeam({ traces: only('a4') }, [member(castorice)]);
    const cas = units[1]!;
    cas.resources.newbud = 34000;
    use(b, cas, 'ult');
    const nw = netherwingOf({ api: b, self: cas } as unknown as KitContext)!;
    const gained = (hp: number) => {
      nw.hp = hp;
      self.resources[MEMORIA] = 0;
      self.energy = 0;
      const n = b.log.length;
      turn(b, nw);
      const labels = new Set(hitsSince(b, n).map((h) => h.label));
      return { energy: self.energy, points: memoria(self), labels };
    };
    // 100% HP: 3 Breaths (25% each), then the Claw.
    expect(gained(34000)).toMatchObject({ energy: expect.closeTo(20), points: 4 });
    // 40%: 1 Breath and the Claw.
    expect(gained(0.4 * 34000)).toMatchObject({ energy: expect.closeTo(10), points: 2 });
    // Third turn from 60%: 2 Breaths, then the one that ends it. Wings Sweep the Ruins is its Talent.
    expect(gained(0.6 * 34000)).toMatchObject({ energy: expect.closeTo(15), points: 3 });
    expect(nw.alive).toBe(false);
  });

  it('Ultimate: Evey hits everyone for 200% of its Max HP, then Darkest Riddle with 2 Charge', () => {
    const { b, self, evey, foes } = evernightTeam({ traces: NO_TRACES }, [], line(3));
    const boost = b.getStat(evey(), 'dmgBoost');
    const n = b.log.length;
    use(b, self, 'ult');
    const hits = hitsSince(b, n).slice(0, 3);
    for (const h of hits) {
      expect(h.breakdown!.base).toBeCloseTo(2 * b.maxHp(evey()));
      expect(h.breakdown!.dmgBoostMult).toBeCloseTo(1 + boost);
      expect(h.breakdown!.vulnMult).toBeCloseTo(1);
    }
    expect(riddleCharge(self)).toBe(2);
    expect(b.getStat(evey(), 'dmgBoost')).toBeCloseTo(boost + 0.6);
    expect(b.getStat(self, 'dmgBoost')).toBeCloseTo(0.5 + 0.6);
    for (const f of foes) expect(b.getStat(f, 'vulnerability')).toBeCloseTo(0.3);
    // In the state the Skill gives 14 Memoria (+2 for its HP cost).
    self.resources[MEMORIA] = 0;
    use(b, self, 'skill', self);
    expect(memoria(self)).toBe(16);
  });

  it('the Ultimate used again during Darkest Riddle adds 2 Charge (4 at E2) to what is left', () => {
    for (const [eidolon, each] of [[0, 2], [2, 4]] as const) {
      const { b, self } = evernightTeam({ traces: NO_TRACES, eidolon });
      use(b, self, 'ult');
      expect(riddleCharge(self)).toBe(each);
      use(b, self, 'ult');
      expect(riddleCharge(self)).toBe(2 * each);
    }
  });

  it('Evey\'s Ultimate hit is memosprite DMG: E1 and the Skill\'s CRIT DMG (with A6) count for it', () => {
    const ult = (eidolon: 0 | 1, traces: CharacterBuild['traces'], skill: boolean) => {
      const { b, self } = evernightTeam({ traces, eidolon });
      if (skill) use(b, self, 'skill', self);
      b.removeBuff(self, TALENT_CD);
      b.removeBuff(eveyOf({ api: b, self })!, TALENT_CD);
      const n = b.log.length;
      use(b, self, 'ult');
      const h = hitsSince(b, n)[0]!;
      return { dmg: h.damage / h.breakdown!.base / h.breakdown!.critMult, crit: h.breakdown!.critMult };
    };
    // Against 1 enemy E1 is 150%.
    expect(ult(1, NO_TRACES, false).dmg / ult(0, NO_TRACES, false).dmg).toBeCloseTo(1.5);
    const [none, skill, a6] = [ult(0, NO_TRACES, false).crit, ult(0, NO_TRACES, true).crit, ult(0, only('a6'), true).crit];
    expect(skill).toBeGreaterThan(none);
    expect(a6).toBeGreaterThan(skill);
  });

  it('Darkest Riddle ends at the start of her turn once 2 Dews used the Charge', () => {
    const { b, self, evey } = evernightTeam({ traces: NO_TRACES });
    use(b, self, 'ult');
    for (const left of [1, 0]) {
      if (!eveyOf({ api: b, self })) use(b, self, 'skill', self);
      self.resources[MEMORIA] = 20;
      turn(b, evey());
      expect(riddleCharge(self)).toBe(left);
      expect(b.getBuff(self, RIDDLE)).toBeDefined();
    }
    turn(b, self);
    expect(b.getBuff(self, RIDDLE)).toBeUndefined();
  });

  it('Evey is attacked more often: aggro 125 x 4', () => {
    const { b, evey } = evernightTeam();
    expect(b.getStat(evey(), 'tauntPct')).toBeCloseTo(3);
  });

  it('Technique: the Skill\'s CRIT DMG and 1 more Memoria at the start, no HP cost', () => {
    const { b, self } = evernightTeam({ technique: true });
    expect(b.getBuff(self, SKILL_CD)).toBeDefined();
    expect(memoria(self)).toBe(2);
    expect(self.hp).toBeCloseTo(b.maxHp(self));
    // E2: the Technique's 1 Memoria becomes 3.
    const start = (technique: boolean) => memoria(evernightTeam({ technique, eidolon: 2 }).self);
    expect(start(true) - start(false)).toBe(3);
  });

  it('E1: memosprites deal 150 / 130 / 125 / 120% with 1 / 2 / 3 / 4+ enemies', () => {
    const mult = (n: number) => {
      const { b, evey } = evernightTeam({ eidolon: 1 }, [], line(n));
      const from = b.log.length;
      turn(b, evey());
      return hitsSince(b, from)[0]!.breakdown!.finalMult ?? 1;
    };
    expect([1, 2, 3, 4, 5].map(mult)).toEqual([1.5, 1.3, 1.25, 1.2, 1.2].map((x) => expect.closeTo(x)));
  });

  it('E2: every gain +2 (the Skill in Darkest Riddle is one gain), 4 Charge, CRIT DMG +40%', () => {
    const { b, self, evey } = evernightTeam({ eidolon: 2, traces: NO_TRACES });
    const plain = evernightTeam({ traces: NO_TRACES });
    expect(b.getStat(self, 'critDmg') - plain.b.getStat(plain.self, 'critDmg')).toBeCloseTo(0.4);
    expect(b.getStat(evey(), 'critDmg') - plain.b.getStat(plain.evey(), 'critDmg')).toBeCloseTo(0.4);
    use(b, self, 'ult');
    expect(riddleCharge(self)).toBe(4);
    self.resources[MEMORIA] = 0;
    use(b, self, 'skill', self);
    expect(memoria(self)).toBe(2 + 2 + 14 + 2);
  });

  it('E4 and E6: Break Efficiency, RES PEN for everyone, 30% of the Memoria back', () => {
    const { b, self, evey, units } = evernightTeam({ eidolon: 6, traces: NO_TRACES }, [ally('a')]);
    expect(b.getStat(evey(), 'breakEfficiency')).toBeCloseTo(0.5);
    for (const u of [self, evey(), units[1]!]) expect(b.getStat(u, 'resPen')).toBeCloseTo(0.2);
    self.resources[MEMORIA] = 25;
    turn(b, evey());
    // HP loss 2 + 2, then 7 (30% of 25, rounded down) + 2.
    expect(memoria(self)).toBe(4 + 9);
  });

  it('auto-play never uses the Basic ATK', () => {
    const { b, self, actions } = evernightTeam();
    b.run();
    const slots = new Set(actions.filter((a) => a.unit === self).map((a) => a.slot));
    expect(slots).toEqual(new Set(['skill']));
    expect(actions.some((a) => a.label.endsWith('as Dew'))).toBe(true);
    expect(actions.some((a) => a.label.endsWith('Like Rain'))).toBe(true);
  });
});

describe('Dan Heng • Permansor Terrae', () => {
  const pt = (extra: Partial<CharacterBuild> = {}, more: TeamMemberInput[] = [ally('a'), ally('b', { atk: 500 })], foes = line(1)) => {
    const s = setup([member(permansorTerrae, extra), ...more], foes);
    const self = s.units[0]!;
    const ctx = createKitContext(s.b, self, permansorTerrae, build('permansorterrae', extra), () => {});
    return { ...s, self, ctx, dragon: () => souldragonOf(ctx)! };
  };

  it('Skill: Bondmate, Souldragon (SPD 165) and a 20% ATK + 400 Shield that stacks to 300%', () => {
    const { b, self, units, ctx, dragon } = pt({ traces: NO_TRACES });
    const [, a] = units as [UnitState, UnitState, UnitState];
    use(b, self, 'skill', a);
    const one = 0.2 * b.total(self, 'atk') + 400;
    expect(skillShield(ctx)).toBeCloseTo(one);
    expect(bondmateOf(ctx)).toBe(a);
    expect(dragon().ownerId).toBe(a.id);
    expect(b.total(dragon(), 'spd')).toBeCloseTo(165);
    for (const u of units) expect(shieldOf(u)).toBeCloseTo(one);
    use(b, self, 'skill', a);
    expect(shieldOf(a)).toBeCloseTo(2 * one);
    for (let i = 0; i < 3; i++) use(b, self, 'skill', a);
    expect(shieldOf(a)).toBeCloseTo(3 * one);
  });

  it('only the latest target is the Bondmate; the same one again keeps the Souldragon', () => {
    const { b, self, units, ctx, dragon } = pt();
    const [, a, c] = units as [UnitState, UnitState, UnitState];
    use(b, self, 'skill', a);
    const first = dragon();
    use(b, self, 'skill', a);
    expect(dragon()).toBe(first);
    use(b, self, 'skill', c);
    expect(first.alive).toBe(false);
    expect(dragon().ownerId).toBe(c.id);
    expect(b.getBuff(a, BONDMATE)).toBeUndefined();
    expect(bondmateOf(ctx)).toBe(c);
    expect(b.turnOrder().filter((u) => u.defId === SOULDRAGON)).toHaveLength(1);
  });

  it('A2: the Bondmate has 15% of his ATK, also when he is his own Bondmate', () => {
    const { b, self, units } = pt({ traces: only('a2') });
    const a = units[1]!;
    const atk = b.total(a, 'atk');
    use(b, self, 'skill', a);
    expect(b.total(a, 'atk')).toBeCloseTo(atk + 0.15 * b.total(self, 'atk'));
    expect(b.total(a, 'atk')).toBeGreaterThan(atk);
    const own = b.total(self, 'atk');
    use(b, self, 'skill', self);
    expect(b.total(self, 'atk')).toBeCloseTo(1.15 * own);
    expect(b.total(a, 'atk')).toBeCloseTo(atk);
  });

  it('Souldragon: dispels 1 debuff and Shields everyone for half a Skill; not an attack, and logged as his', () => {
    const { b, self, units, foes, actions, dragon } = pt({ traces: NO_TRACES });
    const [, a] = units as [UnitState, UnitState, UnitState];
    use(b, self, 'skill', a);
    const before = shieldOf(a);
    b.addBuff(a, { id: 'bad1', name: 'bad1', kind: 'debuff', duration: 3 }, { source: foes[0]! });
    b.addBuff(a, { id: 'bad2', name: 'bad2', kind: 'debuff', duration: 3 }, { source: foes[0]! });
    const attacks: string[] = [];
    b.on('beforeAttack', (e) => attacks.push(e.unit.id));
    b.on('afterAttack', (e) => attacks.push(e.unit.id));
    const n = b.log.length;
    turn(b, dragon());
    expect(shieldOf(a)).toBeCloseTo(1.5 * before);
    expect(a.buffs.filter((x) => x.def.kind === 'debuff')).toHaveLength(1);
    expect(hitsSince(b, n)).toEqual([]);
    expect(attacks).toEqual([]);
    expect(actions.at(-1)!.unit).toBe(self);
  });

  it('A6: the ally with the lowest Shield gets 5% ATK + 100 more', () => {
    const { b, self, units, dragon } = pt({ traces: only('a6') });
    const [, a, c] = units as [UnitState, UnitState, UnitState];
    use(b, self, 'skill', a);
    b.getBuff(c, 'permansorterrae.shield')!.data.shield = 10;
    const other = shieldOf(a);
    turn(b, dragon());
    const talent = 0.1 * b.total(self, 'atk') + 200;
    expect(shieldOf(a) - other).toBeCloseTo(talent);
    expect(shieldOf(c) - 10).toBeCloseTo(talent + 0.05 * b.total(self, 'atk') + 100);
  });

  it('A6 (and Aventurine\'s): Shields do not add up, each ally counts with the biggest one', () => {
    const give = (b: Battle, u: UnitState, id: string, shield: number) => b.addBuff(u, { id, name: id, kind: 'buff', flags: ['shield'] }, { source: u, data: { shield } });
    const { b, self, units, dragon } = pt({ traces: only('a6') });
    const [, a, c] = units as [UnitState, UnitState, UnitState];
    use(b, self, 'skill', a);
    for (const u of units) b.getBuff(u, 'permansorterrae.shield')!.data.shield = 700;
    // a: 700 + 600 = 1300 in all, but 700 protects. c: 900 alone. He: 700 + 800.
    b.getBuff(a, 'permansorterrae.shield')!.data.shield = 700;
    give(b, a, 'x', 600);
    b.getBuff(c, 'permansorterrae.shield')!.data.shield = 900;
    give(b, self, 'x', 800);
    // The Talent's Shield comes first and is the same for everyone.
    const before = units.map((u) => shieldOf(u));
    turn(b, dragon());
    const talent = 0.1 * b.total(self, 'atk') + 200;
    const extra = 0.05 * b.total(self, 'atk') + 100;
    const got = units.map((u, i) => shieldOf(u) - before[i]! - talent);
    expect(sum(got)).toBeCloseTo(extra);
    expect(got[2]).toBeCloseTo(0);

    // Aventurine's Bingo!: x has 700 + 600, y has 900. x gets the second one.
    const t = setup([member(aventurine, { traces: only('a6') }), ally('x'), ally('y')]);
    const [av, x, y] = t.units as [UnitState, UnitState, UnitState];
    give(t.b, av, 'x', 5000);
    give(t.b, x, 'x1', 700);
    give(t.b, x, 'x2', 600);
    give(t.b, y, 'y1', 900);
    av.data.aventurineBB = 9;
    use(t.b, av, 'ult');
    const wager = (u: UnitState) => t.b.getBuff(u, 'aventurine.fortifiedWager')?.data.shield ?? 0;
    expect(wager(y)).toBeGreaterThan(0);
    expect(wager(x) / wager(y)).toBeCloseTo(2);
  });

  it('Ultimate: 300% to all, the Shield, and 2 enhanced Souldragon actions (used again: 2 more)', () => {
    const { b, self, units, foes, actions, dragon } = pt({}, undefined, line(2));
    const a = units[1]!;
    use(b, self, 'skill', a);
    const n = b.log.length;
    use(b, self, 'ult');
    expect(base(hitsSince(b, n)).map((x) => x / b.total(self, 'atk'))).toEqual([3, 3].map((x) => expect.closeTo(x)));
    expect(enhancedActions(self)).toBe(2);
    use(b, self, 'ult');
    expect(enhancedActions(self)).toBe(4);

    const from = b.log.length;
    foes[1]!.hp += 5;
    const attackers: string[] = [];
    b.on('afterAttack', (e) => attackers.push(e.unit.id));
    turn(b, dragon());
    const hits = hitsSince(b, from);
    const his = hits.filter((h) => h.sourceUnitId === self.id);
    const theirs = hits.filter((h) => h.sourceUnitId === a.id);
    expect(sum(base(his.filter((h) => h.targetId === foes[0]!.id)))).toBeCloseTo(0.8 * b.total(self, 'atk'));
    expect(his).toHaveLength(8);
    // 80% on both, then A6: 40% on the enemy with the most HP.
    expect(base(theirs).map((x) => x / b.total(a, 'atk'))).toEqual([0.8, 0.8, 0.4].map((x) => expect.closeTo(x)));
    expect(theirs[2]!.targetId).toBe(foes[1]!.id);
    expect(theirs.every((h) => h.element === a.element)).toBe(true);
    expect(attackers).toEqual([self.id]);
    expect(actions.at(-1)!.unit).toBe(self);
    expect(enhancedActions(self)).toBe(3);
  });

  it('A4: he starts 40% earlier; each Bondmate attack gives 6 Energy and moves the Souldragon 15%', () => {
    const { b, self, units, dragon } = pt({ traces: only('a4') });
    const [, a, c] = units as [UnitState, UnitState, UnitState];
    use(b, self, 'skill', a);
    self.energy = 0;
    const advanced: number[] = [];
    b.on('actionAdvanced', (e) => {
      if (e.unit === dragon()) advanced.push(e.pct);
    });
    use(b, a, 'basic');
    expect(self.energy).toBeCloseTo(6);
    use(b, c, 'basic');
    expect(self.energy).toBeCloseTo(6);
    expect(advanced).toEqual([0.15]);
  });

  it('A4: a joint attack (Aglaea) counts once, for the Bondmate\'s own half', () => {
    const { b, units } = setup([member(permansorTerrae, { traces: only('a4') }), member(aglaea)]);
    const [self, ag] = units as [UnitState, UnitState];
    use(b, ag, 'skill', ag);
    use(b, ag, 'ult');
    use(b, self, 'skill', ag);
    self.energy = 0;
    const before: string[] = [];
    b.on('beforeAttack', (e) => before.push((e as { unit: UnitState }).unit.id));
    use(b, ag, 'enhancedBasic');
    expect(before).toContain(ag.id);
    expect(self.energy).toBeCloseTo(6);
  });

  it('a new Souldragon waits a full turn at 165 SPD', () => {
    const { b, self, units, dragon } = pt({ traces: NO_TRACES });
    use(b, self, 'skill', units[1]!);
    expect(b.timeline.snapshot().find((e) => e.id === dragon().id)!.inAv).toBeCloseTo(10000 / 165);
  });

  it('Technique: a free Skill on the highest-ATK ally before the first turn, or on the picked one', () => {
    const s = pt({ technique: true });
    expect(bondmateOf(s.ctx)).toBe(s.units[1]);
    expect(s.b.sp).toBe(3);
    const picked = setup([{ ...member(permansorTerrae, { technique: true }), buffTarget: 2 }, ally('a'), ally('b', { atk: 500 })]);
    expect(bondmateOf({ api: picked.b, self: picked.units[0]! })).toBe(picked.units[2]);
  });

  it('auto-play: Skill for the Bondmate and to refill Shields, else Basic ATK', () => {
    const { b, self, units, actions } = pt();
    turn(b, self);
    turn(b, self);
    expect(actions.map((a) => a.slot)).toEqual(['skill', 'basic']);
    b.removeBuff(units[2]!, 'permansorterrae.shield');
    turn(b, self);
    expect(actions.at(-1)!.slot).toBe('skill');
    expect(actions.at(-1)!.targets[0]).toBe(units[1]);
  });

  it('E1, E2, E4, E6', () => {
    const { b, self, units, foes, dragon } = pt({ eidolon: 6 });
    const a = units[1]!;
    use(b, self, 'skill', a);
    expect(b.getStat(a, 'dmgReduction')).toBeCloseTo(0.2);
    expect(b.getStat(a, 'defIgnore')).toBeCloseTo(0.12);
    expect(b.getStat(foes[0]!, 'vulnerability')).toBeCloseTo(0.2);
    const sp = b.sp;
    const n = b.log.length;
    use(b, self, 'ult');
    expect(b.sp).toBe(sp + 1);
    expect(b.getStat(a, 'resPen')).toBeCloseTo(0.18);
    const theirs = hitsSince(b, n).filter((h) => h.sourceUnitId === a.id);
    expect(base(theirs)[0]! / b.total(a, 'atk')).toBeCloseTo(3.3);
    expect(enhancedActions(self)).toBe(4);
    expect(b.turnOrder()[0]).toBe(dragon());
    for (const u of units) b.removeBuff(u, 'permansorterrae.shield');
    const from = b.log.length;
    turn(b, dragon());
    // E5: Talent Lv12. E2: 200%. All Shields are 0 before, so the first ally gets the A6 one on top.
    expect(shieldOf(a)).toBeCloseTo(2 * (0.106 * b.total(self, 'atk') + 222.5));
    expect(hitsSince(b, from).filter((h) => h.sourceUnitId === a.id).map((h) => h.breakdown!.finalMult)).toEqual([2, 2].map((x) => expect.closeTo(x)));
  });

  it('E3: the Ultimate deals 330%, and the enhanced Souldragon and the Bondmate 88% each (Lv12, nanoka)', () => {
    const at = (eidolon: 2 | 3) => {
      const { b, self, units, dragon } = pt({ traces: NO_TRACES, eidolon });
      const a = units[1]!;
      use(b, self, 'skill', a);
      const n = b.log.length;
      use(b, self, 'ult');
      const ult = sum(base(hitsSince(b, n))) / b.total(self, 'atk');
      const from = b.log.length;
      turn(b, dragon());
      const hits = hitsSince(b, from);
      const share = (u: UnitState) => sum(base(hits.filter((h) => h.sourceUnitId === u.id))) / b.total(u, 'atk');
      return [ult, share(self), share(a)].map((x) => expect.closeTo(x, 6));
    };
    expect([3, 0.8, 0.8]).toEqual(at(2));
    expect([3.3, 0.88, 0.88]).toEqual(at(3));
  });

  it('the Souldragon is the Bondmate\'s summon: The Wondrous BananAmusement Park works for the Bondmate', () => {
    const banana = withSet(ally('a'), wondrousBananAmusementPark, 2);
    const { b, self, units } = pt({ traces: NO_TRACES }, [banana]);
    const a = units[1]!;
    const cd = b.getStat(a, 'critDmg');
    expect(hasSummon(b, a)).toBe(false);
    use(b, self, 'skill', a);
    expect(b.getStat(a, 'critDmg') - cd).toBeCloseTo(0.32);
    expect(hasSummon(b, a)).toBe(true);
    expect(hasSummon(b, self)).toBe(false);
  });

  it('in Phainon\'s Territory his Souldragon stays, Shields only Phainon and keeps attacking', () => {
    const { b, self, units, dragon } = pt({}, [member(phainon), ally('b')], line(2));
    const p = units[1]!;
    use(b, self, 'skill', p);
    self.data.permansorEnhanced = 1;
    p.resources[COREFLAME] = 12;
    internals(b).castQueuedUlt(p);
    expect(isKhaslana(p)).toBe(true);
    expect(b.onTimeline(dragon())).toBe(true);
    b.removeBuff(p, 'permansorterrae.shield');
    const other = shieldOf(units[2]!);
    const n = b.log.length;
    turn(b, dragon());
    expect(shieldOf(p)).toBeGreaterThan(0);
    expect(shieldOf(units[2]!)).toBeCloseTo(other);
    expect(hitsSince(b, n).some((h) => h.sourceUnitId === p.id && h.element === 'physical')).toBe(true);
  });
});

describe('To Evernight\'s Stars', () => {
  it('Noctis comes with the memosprite\'s first ability: DEF ignore for all memosprites, DMG for the pair, Energy when it leaves', () => {
    const { b, units } = setup([withLc(member(evernight, { traces: NO_TRACES }), toEvernightsStars), member(trailblazerRemembrance)]);
    const [self, tb] = units as [UnitState, UnitState];
    const evey = eveyOf({ api: b, self })!;
    use(b, tb, 'skill', tb);
    const mem = b.memospriteOf(tb)!;
    const [own, memo] = [b.getStat(self, 'dmgBoost'), b.getStat(evey, 'dmgBoost')];
    expect(b.getStat(evey, 'defIgnore')).toBe(0);
    turn(b, evey);
    expect(b.getBuff(self, NOCTIS)).toBeDefined();
    expect(b.getStat(self, 'dmgBoost') - own).toBeCloseTo(0.3);
    expect(b.getStat(evey, 'dmgBoost') - memo).toBeCloseTo(0.3);
    expect(b.getStat(evey, 'defIgnore')).toBeCloseTo(0.2);
    expect(b.getStat(mem, 'defIgnore')).toBeCloseTo(0.2);
    expect(b.getStat(self, 'defIgnore')).toBe(0);
    self.energy = 0;
    b.removeMemosprite(evey, 'test');
    expect(self.energy).toBeCloseTo(8);
  });

  it('two wearers: the higher DEF ignore counts once', () => {
    const { b, units } = setup([withLc(member(evernight, { traces: NO_TRACES }), toEvernightsStars), withLc(member(trailblazerRemembrance), toEvernightsStars, 5)]);
    const [self, tb] = units as [UnitState, UnitState];
    const evey = eveyOf({ api: b, self })!;
    turn(b, evey);
    use(b, tb, 'skill', tb);
    turn(b, b.memospriteOf(tb)!);
    expect(b.getStat(evey, 'defIgnore')).toBeCloseTo(0.3);
  });
});

describe('Though Worlds Apart', () => {
  it('Ultimate: heals 10% ATK (twice for the lowest character), Redoubt +24%, +12% more with a summon', () => {
    const { b, units } = setup([withLc(member(permansorTerrae, { traces: NO_TRACES }), thoughWorldsApart), ally('a'), ally('b')]);
    const [self, a, c] = units as [UnitState, UnitState, UnitState];
    use(b, self, 'skill', a);
    for (const u of units) u.hp = 500;
    c.hp = 100;
    self.energy = 135;
    // The policy of member() holds the Ultimate, so fire its two steps by hand.
    internals(b).emit('ultUsed', { unit: self });
    const heal = 0.1 * b.total(self, 'atk');
    expect(a.hp).toBeCloseTo(500 + heal);
    expect(c.hp).toBeCloseTo(100 + 2 * heal);
    expect(b.getBuff(a, REDOUBT)!.remaining).toBe(3);
    expect(b.getStat(a, 'dmgBoost')).toBeCloseTo(0.36);
    expect(b.getStat(c, 'dmgBoost')).toBeCloseTo(0.24);
  });
});

describe('World-Remaking Deliverer', () => {
  it('after her Skill: Max HP +24% for her and Evey, DMG +15% for all; ends at the next Skill or Basic ATK without a memosprite', () => {
    const { b, units } = setup([withSet(member(trailblazerRemembrance), worldRemakingDeliverer), ally('a')]);
    const [tb, a] = units as [UnitState, UnitState];
    const [hp, dmg] = [b.maxHp(tb), b.getStat(a, 'dmgBoost')];
    use(b, tb, 'basic');
    expect(b.getBuff(tb, DELIVERER)).toBeUndefined();
    use(b, tb, 'skill', tb);
    const mem = b.memospriteOf(tb)!;
    const memHp = 0.8 * hp + 640;
    expect(b.maxHp(tb)).toBeGreaterThan(hp * 1.15);
    expect(b.maxHp(mem)).toBeCloseTo(1.24 * memHp);
    expect(b.getStat(a, 'dmgBoost') - dmg).toBeCloseTo(0.15);
    expect(tb.hp).toBeCloseTo(hp);
    b.removeMemosprite(mem, 'test');
    expect(b.getStat(a, 'dmgBoost') - dmg).toBeCloseTo(0.15);
    tb.hp = b.maxHp(tb);
    // A new Mem while the effect is on: its Max HP does not count the +24% twice.
    use(b, tb, 'skill', tb);
    expect(b.maxHp(b.memospriteOf(tb)!)).toBeCloseTo(1.24 * memHp);
    b.removeMemosprite(b.memospriteOf(tb)!, 'test');
    use(b, tb, 'basic');
    expect(b.maxHp(tb)).toBeCloseTo(hp);
    expect(tb.hp).toBeCloseTo(hp);
    expect(b.getStat(a, 'dmgBoost')).toBeCloseTo(dmg);
  });
});

describe('memosprite Max HP: one rule for Evey, Mem, Little Ica and Garmentmaker (lee 2026-12-22)', () => {
  const RULE: [CharacterKit, number, number][] = [[evernight, 0.5, 0], [trailblazerRemembrance, 0.8, 640], [hyacine, 0.5, 0], [aglaea, 0.66, 720]];

  it('the same base before and after After Rain, which then counts once', () => {
    for (const [kit, share, flat] of RULE) {
      for (const early of [true, false]) {
        const own = kit === hyacine;
        const { b, units } = setup([member(hyacine, { traces: NO_TRACES }), ...(own ? [] : [member(kit, { traces: NO_TRACES })])]);
        const hya = units[0]!;
        const master = own ? hya : units[1]!;
        const summon = () => use(b, master, 'skill', master);
        const memo = () => b.memospriteOf(master);
        if (memo()) b.removeMemosprite(memo()!, 'test');
        const want = share * b.sheetTotal(master, 'hp') + flat;
        if (early) {
          summon();
          expect(b.maxHp(memo()!), kit.name).toBeCloseTo(want);
        }
        use(b, hya, 'ult');
        if (!early && !own) summon();
        expect(b.maxHp(memo()!), `${kit.name}, summoned ${early ? 'before' : 'after'}`).toBeCloseTo(1.3 * want + 600);
        const m = memo()!;
        m.hp = b.maxHp(m);
        b.removeBuff(hya, AFTER_RAIN);
        expect(b.maxHp(m), kit.name).toBeCloseTo(want);
        expect(m.hp, kit.name).toBeCloseTo(want);
      }
    }
  });

  it('Hyacine\'s Technique reaches a memosprite summoned at the start, whoever comes first in the lineup', () => {
    for (const first of [true, false]) {
      const both = [member(evernight), member(hyacine, { technique: true })];
      const { b, units } = setup(first ? both : both.reverse());
      const ev = units[first ? 0 : 1]!;
      const evey = b.memospriteOf(ev)!;
      expect(b.getBuff(evey, TECHNIQUE_HP)).toBeDefined();
      expect(b.maxHp(evey)).toBeCloseTo(1.2 * 0.5 * b.sheetTotal(ev, 'hp'));
    }
  });

  it('World-Remaking Deliverer adds 24% of the base to each of them, and nothing to Netherwing', () => {
    for (const [kit, share, flat] of RULE) {
      const { b, units } = setup([withSet(member(kit, { traces: NO_TRACES }), worldRemakingDeliverer)]);
      const u = units[0]!;
      const want = share * b.sheetTotal(u, 'hp') + flat;
      use(b, u, 'skill', u);
      expect(b.maxHp(b.memospriteOf(u)!), kit.name).toBeCloseTo(1.24 * want);
      b.removeMemosprite(b.memospriteOf(u)!, 'test');
      use(b, u, 'skill', u);
      expect(b.maxHp(b.memospriteOf(u)!), kit.name).toBeCloseTo(1.24 * want);
    }
    const { b, units } = setup([withSet(member(castorice), worldRemakingDeliverer)]);
    const cas = units[0]!;
    cas.resources.newbud = 34000;
    use(b, cas, 'ult');
    use(b, cas, 'enhancedSkill');
    expect(b.getBuff(cas, DELIVERER)).toBeDefined();
    expect(b.maxHp(b.memospriteOf(cas)!)).toBe(34000);
  });

  it('the pre-battle base has unconditional light cone, 2-piece and planar Max HP, and nothing conditional', () => {
    const base = (m: TeamMemberInput) => {
      const { b, units } = setup([m]);
      const memo = b.memospriteOf(units[0]!)!;
      const pct = b.getStat(units[0]!, 'hpPct', undefined, { sheetOnly: true });
      return { memo: b.maxHp(memo), sheet: b.sheetTotal(units[0]!, 'hp'), pct };
    };
    const plain = member(evernight, { traces: NO_TRACES });
    const bare = base(plain);
    expect(bare.memo).toBeCloseTo(0.5 * bare.sheet);
    // Her own HP at Lv80; her HP% traces are the rest.
    const own = bare.sheet / (1 + bare.pct);
    // Light cone: its base HP and its +30%.
    for (const lc of [toEvernightsStars, makeFarewellsMoreBeautiful]) {
      const got = base(withLc(plain, lc));
      expect(got.sheet, lc.name).toBeCloseTo((own + lc.baseStats.hp) * (1 + bare.pct + 0.3));
      expect(got.memo, lc.name).toBeCloseTo(0.5 * got.sheet);
    }
    for (const set of [longevousDisciple, boneCollectionsSereneDemesne, fleetOfTheAgeless]) {
      expect(base(withSet(plain, set, 2)).memo, set.name).toBeCloseTo(0.5 * own * (1 + bare.pct + 0.12));
    }
    expect(base(withSet(plain, worldRemakingDeliverer)).memo).toBeCloseTo(bare.memo);
  });

  it('HP cut by a lost Max HP bonus is no HP loss: no event, and no Talent reacts', () => {
    const { b, units } = setup([evernight, jingliu, castorice, mydei].map((k) => member(k)));
    const second = setup([blade, hyacine].map((k) => member(k)));
    const watch = (x: Battle) => {
      const fired: string[] = [];
      for (const e of ['hpReduced', 'hpConsumed', 'hpOverflow'] as const) x.on(e, () => fired.push(e));
      return fired;
    };
    /** Everything a Talent could change: resources, kit counters, Energy and buffs of the whole team. */
    const state = (x: Battle, us: UnitState[]) => JSON.stringify(us.map((u) => [u.id, u.energy, u.resources, Object.entries(u.data).filter(([, v]) => typeof v !== 'object'), u.buffs.map((f) => [f.def.id, f.stacks, f.remaining])]));
    for (const [x, us] of [[b, units], [second.b, second.units]] as const) {
      const fired = watch(x);
      const everyone = x.allies(us[0]!).filter((u) => u.kind !== 'summon');
      expect(everyone.length).toBeGreaterThan(us.length - 1);
      for (const u of everyone) {
        const before = state(x, everyone);
        const max = x.maxHp(u);
        x.addBuff(u, { id: 'test.hp', name: 'Max HP', kind: 'buff', modifiers: [{ stat: 'hpFlat', value: 5000 }] }, { source: us[0]! });
        u.hp = x.maxHp(u);
        x.removeBuff(u, 'test.hp');
        expect(u.hp, u.name).toBeCloseTo(x.maxHp(u));
        expect(x.maxHp(u), u.name).toBeCloseTo(max);
        expect(state(x, everyone), u.name).toBe(before);
      }
      expect(fired).toEqual([]);
    }
    // After Rain is an aura: the same for the whole team.
    const [bl, hya] = second.units as [UnitState, UnitState];
    use(second.b, hya, 'ult');
    const team = second.b.allies(hya).filter((u) => u.kind !== 'summon');
    for (const u of team) u.hp = second.b.maxHp(u);
    const charge = bl.buffs.find((f) => f.def.id === 'blade.charge')?.stacks;
    const fired = watch(second.b);
    second.b.removeBuff(hya, AFTER_RAIN);
    for (const u of team) expect(u.hp, u.name).toBeCloseTo(second.b.maxHp(u));
    expect(bl.buffs.find((f) => f.def.id === 'blade.charge')?.stacks).toBe(charge);
    expect(fired).toEqual([]);
  });

  it('Tempestuous Halt ends when Hyacine drops to 200 SPD: both lose 20% Max HP and the HP above it', () => {
    const { b, units } = setup([member(hyacine, { traces: only('a6'), eidolon: 4 })]);
    const hya = units[0]!;
    use(b, hya, 'skill');
    const ica = b.memospriteOf(hya)!;
    const pair = [hya, ica];
    const plain = pair.map((u) => b.sheetTotal(u, 'hp'));
    const bonus = pair.map((u, i) => (0.2 * plain[i]!) / (1 + b.getStat(u, 'hpPct', undefined, { sheetOnly: true })));
    const spd = (more: number) => b.addBuff(hya, { id: 'test.spd', name: 'SPD', kind: 'buff', modifiers: [{ stat: 'spdFlat', value: more }] }, { source: hya });
    const own = b.total(hya, 'spd');
    b.addBuff(hya, { id: 'test.to200', name: 'SPD', kind: 'buff', modifiers: [{ stat: 'spdFlat', value: 200 - own }] }, { source: hya });
    expect(b.total(hya, 'spd')).toBeCloseTo(200);
    pair.forEach((u, i) => expect(b.maxHp(u)).toBeCloseTo(plain[i]!));
    const stats = () => pair.flatMap((u) => [b.getStat(u, 'healBoost'), b.getStat(u, 'critDmg')]);
    const at200 = stats();
    spd(10);
    pair.forEach((u, i) => expect(b.maxHp(u)).toBeCloseTo(plain[i]! + bonus[i]!));
    stats().forEach((v, i) => expect(v - at200[i]!).toBeCloseTo(i % 2 ? 0.2 : 0.1));
    for (const u of pair) u.hp = b.maxHp(u);
    b.removeBuff(hya, 'test.spd');
    pair.forEach((u, i) => expect(u.hp).toBeCloseTo(plain[i]!));
    expect(stats()).toEqual(at200.map((v) => expect.closeTo(v)));
  });
});

describe('Self-Enshrouded Recluse', () => {
  it('Shields +22%, and CRIT DMG +15% while an ally holds one of them', () => {
    const plain = setup([member(permansorTerrae, { traces: NO_TRACES }), ally('a')]);
    const { b, units } = setup([withSet(member(permansorTerrae, { traces: NO_TRACES }), selfEnshroudedRecluse), ally('a')]);
    const [self, a] = units as [UnitState, UnitState];
    const cd = b.getStat(a, 'critDmg');
    use(b, self, 'skill', a);
    use(plain.b, plain.units[0]!, 'skill', plain.units[1]);
    expect(shieldOf(a) / shieldOf(plain.units[1]!)).toBeCloseTo(1.22);
    expect(b.getStat(a, 'critDmg') - cd).toBeCloseTo(0.15);
    b.getBuff(a, 'permansorterrae.shield')!.data.shield = 0;
    expect(b.getStat(a, 'critDmg')).toBeCloseTo(cd);
  });
});
