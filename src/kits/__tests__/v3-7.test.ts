/**
 * HSR 3.7 content: Cyrene with Demiurge, her 13 Odes in the teammates' kits, two light cones and two planar sets, and the engine
 * additions they needed (Out-of-Bounds memosprite, api.activateUlt, UltResource.maxNow).
 */
import { describe, expect, it } from 'vitest';
import type { BattleEvents, CharacterBuild, CharacterKit, DamageLogEntry, EnemyDef, LightConeDef, RelicSetDef, UnitState } from '../../core/types';
import { Battle, type TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { ROMANCE, ROMANCE_DMG, SUPREME_STANCE, aglaea, garmentmakerOf, speedStacks } from '../characters/aglaea';
import { REASON, TRUE_KNOWLEDGE, anaxa } from '../characters/anaxa';
import { MAX_NEWBUD, NEWBUD, castorice, newbud } from '../characters/castorice';
import { chargeOf, cerydra } from '../characters/cerydra';
import { cipher, patronOf } from '../characters/cipher';
import { ALL_LIVES, FUTURE, RECOLLECTION, RIPPLES, STORY, ZONE, cyrene, demiurgeOf, egoBounces, odeTarget, recollection } from '../characters/cyrene';
import { evernight, eveyOf, memoria } from '../characters/evernight';
import { ODE_TO_SKY, healTally, hyacine } from '../characters/hyacine';
import { FLOWING_WARMTH, hysilens } from '../characters/hysilens';
import { CHARGE as MYDEI_CHARGE, mydei } from '../characters/mydei';
import { ODE_TO_EARTH, bondmateOf, permansorTerrae, shieldOf, souldragonOf } from '../characters/permansorterrae';
import { COREFLAME, IGNITION, SCOURGE, countdownsOf, isKhaslana, phainon } from '../characters/phainon';
import { memOf, trailblazerRemembrance } from '../characters/trailblazer-remembrance';
import { tribbie } from '../characters/tribbie';
import { V3_7_CHARACTERS } from '../characters/v3-7';
import { CHARACTERS, PLANAR_SETS, RELIC_SETS } from '../index';
import { LIGHT_CONES } from '../lightcones';
import { BLANK, VERSE, flyIntoAPinkTomorrow, thisLoveForever } from '../lightcones/remembrance';
import { ODE, ODES, grantOde } from '../odes';
import { TENGOKU, amphoreusTheEternalLand, tengokuLivestream } from '../relics/planar';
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

type Setup = ReturnType<typeof setup>;
const ctxOf = (s: Pick<Setup, 'b'>, kit: CharacterKit, u: UnitState, extra: Partial<CharacterBuild> = {}) => createKitContext(s.b, u, kit, build(kit.id, extra), () => undefined);
/** Cyrene in slot 1 with `others`. */
const withCyrene = (others: TeamMemberInput[], extra: Partial<CharacterBuild> = {}, foes = line(3), opts = {}) => {
  const s = setup([member(cyrene, { traces: NO_TRACES, ...extra }), ...others], foes, opts);
  const self = s.units[0]!;
  return { ...s, self, demiurge: () => demiurgeOf({ api: s.b, self })! };
};
/** Uses the Ode on a teammate, without any turn. */
const ode = (s: { b: Battle; self: UnitState }, u: UnitState) => {
  grantOde(s.b, s.self, u);
  internals(s.b).resolveQueue();
};
const castFirst = (s: { b: Battle; self: UnitState }) => {
  s.self.resources[RECOLLECTION] = 24;
  cast(s.b, s.self);
};

describe('HSR 3.7 catalogue', () => {
  it('registers Cyrene, both light cones and both planar sets', () => {
    expect(V3_7_CHARACTERS.map((k) => k.id)).toEqual(['cyrene']);
    expect(CHARACTERS['cyrene']).toBe(cyrene);
    expect(cyrene.exEidolon).toBeUndefined();
    expect(LIGHT_CONES[cyrene.signatureLightCone!]).toBe(thisLoveForever);
    expect(Object.values(LIGHT_CONES).filter((l) => l.meta.releasedIn === '3.7').map((l) => l.id)).toEqual(['this-love-forever', 'fly-into-a-pink-tomorrow']);
    expect(Object.values(PLANAR_SETS).filter((x) => x.meta.releasedIn === '3.7').map((x) => x.id)).toEqual(['amphoreus-the-eternal-land', 'tengoku-livestream']);
    expect(Object.values(RELIC_SETS).filter((x) => x.meta.releasedIn === '3.7')).toEqual([]);
  });

  it('every Ode belongs to a character in the sim', () => {
    expect(Object.keys(ODES)).toHaveLength(13);
    for (const id of Object.keys(ODES)) expect(CHARACTERS[id], id).toBeDefined();
  });
});

describe('Cyrene', () => {
  it('collects Recollection: Basic 1, Skill 3, one for each teammate who acts, at most 27', () => {
    const { b, self, units } = withCyrene([ally('x'), ally('y')]);
    expect(recollection(self)).toBe(0);
    use(b, self, 'basic', b.enemies(self)[0]);
    expect(recollection(self)).toBe(1);
    use(b, self, 'skill', self);
    expect(recollection(self)).toBe(4);
    use(b, units[1]!, 'basic', b.enemies(self)[0]);
    use(b, units[1]!, 'basic', b.enemies(self)[0]); // Future is used up
    expect(recollection(self)).toBe(5);
    use(b, units[2]!, 'basic', b.enemies(self)[0]);
    expect(recollection(self)).toBe(6);
    expect(egoBounces(self)).toBe(2);
    use(b, self, 'basic', b.enemies(self)[0]); // Future is back
    expect(b.getBuff(units[1]!, FUTURE)).toBeDefined();
    b.gainResource(self, RECOLLECTION, 99);
    expect(recollection(self)).toBe(27);
  });

  it("A2: a teammate's memosprite keeps its Future; without the trace it is used up", () => {
    for (const a2 of [true, false]) {
      const { b, self, units } = withCyrene([member(evernight)], { traces: { ...NO_TRACES, a2 } });
      const evey = eveyOf({ api: b, self: units[1]! })!;
      expect(!!b.getBuff(evey, FUTURE)).toBe(true);
      const start = recollection(self);
      turn(b, evey);
      if (b.memospriteOf(units[1]!)) turn(b, evey);
      expect(recollection(self) - start).toBe(a2 ? 2 : 1);
    }
  });

  it('A4: 2 / 3 / 6 Recollection for 1 / 2 / 3 other Heirs or Remembrance characters; E2: 12 more', () => {
    const start = (others: TeamMemberInput[], eidolon: 0 | 2 = 0) => recollection(withCyrene(others, { traces: only('a4'), eidolon }).self);
    expect(start([ally('x')])).toBe(0);
    expect(start([member(tribbie)])).toBe(2);
    expect(start([member(tribbie), member(anaxa)])).toBe(3);
    expect(start([member(tribbie), member(anaxa), member(aglaea)])).toBe(6);
    expect(start([member(tribbie), member(anaxa), member(aglaea)], 2)).toBe(18);
  });

  it('Zone: 24% True DMG after every instance an ally deals, for 2 of her turns', () => {
    const { b, self, units } = withCyrene([ally('x')], {}, line(1));
    use(b, self, 'skill', self);
    const n = b.log.length;
    use(b, units[1]!, 'basic', b.enemies(self)[0]);
    const [hit, extra] = hitsSince(b, n);
    expect(extra!.label).toBe("Cyrene's Zone (True DMG)");
    expect(extra!.damage).toBeCloseTo(0.24 * hit!.damage);
    self.resources[RECOLLECTION] = 0;
    b.addBuff(self, { id: 'x', name: 'x', kind: 'buff' }, { source: self });
    expect(b.getBuff(self, ZONE)!.remaining).toBe(2);
    internals(b).takeTurn(self, false); // -1 at the start, then the policy's Skill sets it back to 2
    expect(b.getBuff(self, ZONE)!.remaining).toBe(2);
  });

  it('first Ultimate: needs 24, uses 12, summons Demiurge, fills every teammate, permanent Zone, enhanced Basic ATK only', () => {
    const s = setup([member(cyrene, { traces: NO_TRACES }), member(castorice), member(tribbie)], line(3));
    const [self, cas, trib] = s.units as [UnitState, UnitState, UnitState];
    self.resources[RECOLLECTION] = 23;
    cast(s.b, self);
    expect(demiurgeOf({ api: s.b, self })).toBeUndefined();
    s.b.start();
    const cr = s.b.getStat(self, 'critRate');
    const hp = s.b.maxHp(self);
    castFirst({ b: s.b, self });
    const d = demiurgeOf({ api: s.b, self })!;
    expect(recollection(self)).toBe(12);
    expect(newbud(cas)).toBe(MAX_NEWBUD);
    expect(trib.energy).toBe(s.b.maxEnergy(trib));
    expect(s.b.getBuff(self, RIPPLES)).toBeDefined();
    expect(s.b.getBuff(self, ZONE)!.remaining).toBeUndefined();
    expect(s.b.getStat(self, 'critRate') - cr).toBeCloseTo(0.5);
    // Both get +24% Max HP; Demiurge starts from her Max HP before the battle.
    expect(s.b.maxHp(self) - hp).toBeCloseTo(0.24 * cyrene.baseStats.hp, 0);
    expect(s.b.maxHp(d)).toBeCloseTo(1.24 * s.b.sheetTotal(self, 'hp'), 0);
    expect(cyrene.policy!.chooseAction(ctxOf(s, cyrene, self)).slot).toBe('enhancedBasic');
  });

  it('Enhanced Basic ATK: 3 Recollection, 30% to one enemy then 30% to all, 5 + 5 Toughness, no Skill Point', () => {
    const s = withCyrene([], {}, line(2, { toughness: 100, weaknesses: ['ice'] }));
    castFirst(s);
    s.self.resources[RECOLLECTION] = 0;
    const sp = s.b.sp;
    const n = s.b.log.length;
    const before = s.foes.map((e) => e.toughness);
    internals(s.b).performAbility(s.self, 'enhancedBasic', s.foes[0], 'turn');
    const hits = hitsSince(s.b, n).filter((h) => h.label.includes('To Love'));
    const max = s.b.maxHp(s.self);
    expect(sum(base(hits.filter((h) => h.targetId === 'e0'))) / max).toBeCloseTo(0.6);
    expect(sum(base(hits.filter((h) => h.targetId === 'e1'))) / max).toBeCloseTo(0.3);
    expect(s.foes.map((e, i) => before[i]! - e.toughness)).toEqual([10, 5]);
    expect(recollection(s.self)).toBe(3);
    expect(s.b.sp).toBe(sp);
  });

  it('Demiurge is Out-of-Bounds: enemies never hit it, heals and HP costs skip it, its HP % follows hers', () => {
    const s = withCyrene([ally('x')], {}, line(1));
    castFirst(s);
    internals(s.b).resolveQueue();
    const d = s.demiurge();
    expect(d.outOfBounds).toBe(true);
    expect(s.b.turnOrder()).not.toContain(d);
    expect(s.b.adjacent(s.self)).toEqual([s.units[1]]);
    expect(s.b.consumeHp(d, 100, 'cost')).toBe(0);
    s.b.setHp(s.self, 0.5 * s.b.maxHp(s.self), 'test');
    s.b.consumeHp(s.self, 1, 'cost');
    expect(d.hp / s.b.maxHp(d)).toBeCloseTo(s.self.hp / s.b.maxHp(s.self));
    const hp = d.hp;
    s.b.heal(s.units[1]!, d, 500, 'heal');
    expect(d.hp).toBe(hp);
    const hit: string[] = [];
    s.b.on('attacked', ({ target }) => hit.push(target.id));
    for (let i = 0; i < 20; i++) internals(s.b).takeTurn(s.foes[0]!, false);
    expect(hit.length).toBeGreaterThan(10);
    expect(hit).not.toContain(d.id);
  });

  it('Minuet: 60% of its Max HP to all, one bounce per teammate; automatic after the 2nd Ultimate (3 Story)', () => {
    const s = withCyrene([ally('x'), ally('y')], { traces: NO_TRACES }, line(2));
    use(s.b, s.units[1]!, 'basic', s.foes[0]);
    use(s.b, s.units[2]!, 'basic', s.foes[0]);
    castFirst(s);
    expect(s.self.resources[STORY]).toBe(2);
    s.actions.length = 0;
    internals(s.b).resolveQueue();
    expect(s.actions.map((a) => a.label)).toEqual(['Demiurge This Ode, to All Lives']);
    const n = s.b.log.length;
    s.actions.length = 0;
    cast(s.b, s.self);
    expect(s.self.resources[STORY]).toBe(0);
    internals(s.b).resolveQueue();
    expect(s.actions.map((a) => a.label)).toEqual(['Cyrene Reunion at First Sight', 'Demiurge Minuet of Blooms and Plumes', 'Demiurge Minuet of Blooms and Plumes']);
    const hits = hitsSince(s.b, n);
    const max = s.b.maxHp(s.demiurge());
    const minuet = hits.filter((h) => h.label === 'Demiurge Minuet of Blooms and Plumes');
    const ego = hits.filter((h) => h.label === 'Demiurge Ode to Ego');
    expect(minuet).toHaveLength(4);
    expect(ego).toHaveLength(4);
    for (const h of [...minuet, ...ego]) expect(h.breakdown!.base / max).toBeCloseTo(0.6);
  });

  it('E1: the automatic Minuet gives 6 Recollection and 12 more bounces; E4: +6% per Minuet; E6: DEF -20%, then advances', () => {
    const s = withCyrene([ally('x')], { eidolon: 6 }, line(1));
    use(s.b, s.units[1]!, 'basic', s.foes[0]);
    castFirst(s);
    internals(s.b).resolveQueue(); // the DMG buff for x
    s.self.resources[RECOLLECTION] = 12;
    cast(s.b, s.self);
    let n = s.b.log.length;
    internals(s.b).resolveQueue(); // chosen Minuet, then the automatic one
    const ego = hitsSince(s.b, n).filter((h) => h.label === 'Demiurge Ode to Ego');
    const max = s.b.maxHp(s.demiurge());
    expect(ego).toHaveLength(1 + 13);
    // Memosprite Skill Lv7 at E6: 66%, then 72%.
    expect(ego[0]!.breakdown!.base / max).toBeCloseTo(0.66);
    expect(ego[13]!.breakdown!.base / max).toBeCloseTo(0.72);
    expect(recollection(s.self)).toBe(6);
    expect(s.b.getStat(s.foes[0]!, 'defReduction')).toBeCloseTo(0.2);
  });

  it('A6: from 180 SPD all allies +20% DMG, then 2% Ice RES PEN per SPD for her and Demiurge, at most 120%', () => {
    const at = (spdFlat: number) => {
      const s = withCyrene([ally('x')], { traces: only('a6'), relicStats: { spdFlat } });
      const hit = { attacker: s.self, target: s.foes[0]!, tags: [], element: 'ice' as const };
      return [s.b.getStat(s.units[1]!, 'dmgBoost'), s.b.getStat(s.self, 'resPen', hit), s.b.getStat(s.units[1]!, 'resPen', { ...hit, attacker: s.units[1]! })];
    };
    // 101 + 9 from traces.
    expect(at(69)[0]).toBeCloseTo(0.2); // only the Talent
    expect(at(70)[0]).toBeCloseTo(0.4);
    expect(at(80)[1]).toBeCloseTo(0.2);
    expect(at(80)[2]).toBe(0);
    expect(at(200)[1]).toBeCloseTo(1.2);
  });

  it("auto-play of the Ode: Heirs who have none first, then the one-time ones again; the Buff target leads", () => {
    const s = withCyrene([member(castorice), member(mydei), member(hyacine)]);
    const ctx = ctxOf(s, cyrene, s.self);
    expect(odeTarget(ctx)).toBe(s.units[1]);
    s.self.data.skillTargetId = s.units[2]!.id;
    expect(odeTarget(ctx)).toBe(s.units[2]);
    ode(s, s.units[2]!);
    expect(odeTarget(ctx)).toBe(s.units[1]);
    ode(s, s.units[1]!);
    expect(odeTarget(ctx)).toBe(s.units[2]);
    s.self.data.skillTargetId = undefined;
    expect(odeTarget(ctx)).toBe(s.units[2]);
    const t = withCyrene([ally('weak', { atk: 500 }), ally('strong', { atk: 3000 })]);
    const c2 = ctxOf(t, cyrene, t.self);
    expect(odeTarget(c2)).toBe(t.units[2]);
    t.b.addBuff(t.units[2]!, { id: ALL_LIVES, name: '', kind: 'buff' }, { source: t.self });
    expect(odeTarget(c2)).toBeUndefined();
  });
});

describe('Odes', () => {
  it('Genesis: ATK and CRIT Rate for the Trailblazer and Mem; Demiurge plays Minuet after the Enhanced Basic ATK', () => {
    const s = withCyrene([member(trailblazerRemembrance)], {}, line(1));
    castFirst(s);
    s.self.data.demiurgeTurns = [];
    const tb = s.units[1]!;
    use(s.b, tb, 'skill', tb); // summons Mem
    const mem = memOf(ctxOf(s, trailblazerRemembrance, tb))!;
    s.b.removeBuff(tb, ODE);
    const before = [tb, mem].map((u) => [s.b.total(u, 'atk'), s.b.getStat(u, 'critRate')]);
    ode(s, tb);
    const d = s.demiurge();
    [tb, mem].forEach((u, i) => {
      expect(s.b.total(u, 'atk') - before[i]![0]!).toBeCloseTo(0.16 * s.b.maxHp(d));
      expect(s.b.getStat(u, 'critRate') - before[i]![1]!).toBeCloseTo(0.72 * s.b.getStat(d, 'critRate'));
    });
    s.actions.length = 0;
    use(s.b, tb, 'enhancedBasic', s.foes[0]);
    expect(s.actions.map((a) => a.label)).toContain('Demiurge Minuet of Blooms and Plumes');
  });

  it('Romance: full SPD stacks, 70 Energy after the next attack, DMG and DEF ignore until Supreme Stance ends', () => {
    const s = withCyrene([member(aglaea, { traces: NO_TRACES })], {}, line(1));
    const ag = s.units[1]!;
    const ctx = ctxOf(s, aglaea, ag, { traces: NO_TRACES });
    use(s.b, ag, 'ult', ag);
    const dmg = s.b.getStat(ag, 'dmgBoost');
    ode(s, ag);
    expect(speedStacks(ctx)).toBe(6);
    for (const u of [ag, garmentmakerOf(ctx)!]) expect(s.b.getStat(u, 'defIgnore')).toBeCloseTo(0.36);
    expect(s.b.getStat(ag, 'dmgBoost') - dmg).toBeCloseTo(0.72);
    ag.energy = 0;
    use(s.b, ag, 'enhancedBasic', s.foes[0]);
    expect(ag.energy).toBeCloseTo(20 + 70);
    expect(s.b.getBuff(ag, ROMANCE)).toBeUndefined();
    s.b.removeMemosprite(garmentmakerOf(ctx)!, 'test');
    expect(s.b.getBuff(ag, SUPREME_STANCE)).toBeUndefined();
    expect(s.b.getBuff(ag, ROMANCE_DMG)).toBeUndefined();
  });

  it('Passage: 12% DEF ignore, and 1 more Zone hit for her Follow-Up ATK only', () => {
    const zoneHits = (withOde: boolean) => {
      const s = withCyrene([member(tribbie), ally('x')], {}, line(2));
      const t = s.units[1]!;
      use(s.b, t, 'ult', t);
      if (withOde) ode(s, t);
      const count = (fn: () => void) => { const n = s.b.log.length; fn(); return hitsSince(s.b, n).filter((h) => h.label === 'Tribbie Zone').length; };
      const basic = count(() => use(s.b, t, 'basic', s.foes[0]));
      const followUp = count(() => { internals(s.b).emit('ultUsed', { unit: s.units[2]! }); internals(s.b).resolveQueue(); });
      return [basic, followUp, s.b.getStat(t, 'defIgnore')];
    };
    const [b0, f0, d0] = zoneHits(false);
    const [b1, f1, d1] = zoneHits(true);
    expect([b1! - b0!, f1! - f0!]).toEqual([0, 1]);
    expect(d1! - d0!).toBeCloseTo(0.12);
  });

  it('Strife: a free Godslayer with CRIT DMG +200% in Vendetta, else he acts at once', () => {
    const s = withCyrene([member(mydei, { traces: NO_TRACES })], {}, line(1));
    const m = s.units[1]!;
    ode(s, m);
    expect(s.b.turnOrder()[0]).toBe(m);
    m.data[MYDEI_CHARGE] = 100;
    turn(s.b, m); // enters Vendetta
    if (!s.b.getBuff(m, 'mydei.vendetta')) s.b.consumeHp(m, 0.05 * s.b.maxHp(m), 'test');
    expect(s.b.getBuff(m, 'mydei.vendetta')).toBeDefined();
    m.data[MYDEI_CHARGE] = 30;
    let cd = 0;
    s.b.on('beforeHit', ({ req }) => { if (req.source === m) cd = s.b.getStat(m, 'critDmg', { attacker: m, target: req.target, tags: req.tags, slot: req.slot, element: 'imaginary' }); });
    s.actions.length = 0;
    ode(s, m);
    expect(s.actions.map((a) => a.label)).toEqual(['Mydei Godslayer Be God']);
    expect(m.data[MYDEI_CHARGE]).toBe(30);
    expect(cd - s.b.getStat(m, 'critDmg')).toBeCloseTo(2);
  });

  it('Life and Death: Newbud up to 200%, the overflow makes Wings stronger (twice as much more with 2 or fewer enemies)', () => {
    const wings = (foes: number) => {
      const s = withCyrene([member(castorice, { traces: NO_TRACES })], {}, line(foes));
      const cas = s.units[1]!;
      s.b.gainResource(cas, NEWBUD, 1e6);
      expect(newbud(cas)).toBe(MAX_NEWBUD);
      grantOde(s.b, s.self, cas);
      s.b.gainResource(cas, NEWBUD, 1e6);
      expect(newbud(cas)).toBe(2 * MAX_NEWBUD);
      cast(s.b, cas);
      expect(newbud(cas)).toBe(0);
      const nw = s.b.memospriteOf(cas)!;
      const n = s.b.log.length;
      s.b.consumeHp(nw, nw.hp, 'test', nw, { canDeplete: true });
      for (let i = 0; i < 3 && nw.alive; i++) turn(s.b, nw);
      const hits = hitsSince(s.b, n).filter((h) => h.label.includes('Wings'));
      return hits[0]!.breakdown!.base / s.b.maxHp(cas);
    };
    // 40% + 100 x 0.24% (and + 100 x 0.48%).
    const [three, two] = [wings(3), wings(2)];
    expect(three).toBeCloseTo(0.4 + 0.24, 2);
    expect(two).toBeCloseTo(0.4 + 0.72, 2);
  });

  it('Reason: 1 Skill Point, acts at once, 3 more Skill hits, True Knowledge for Erudition characters', () => {
    const s = withCyrene([member(anaxa, { traces: NO_TRACES })], {}, line(1));
    const ax = s.units[1]!;
    s.b.gainSP(-10);
    grantOde(s.b, s.self, ax);
    expect(s.b.sp).toBe(1);
    expect(s.b.turnOrder()[0]).toBe(ax);
    expect(s.b.getBuff(ax, REASON)).toBeDefined();
    const atk = s.b.total(ax, 'atk');
    const n = s.b.log.length;
    internals(s.b).performAbility(ax, 'skill', s.foes[0], 'turn');
    expect(hitsSince(s.b, n).filter((h) => h.label.includes('Fractal'))).toHaveLength(8);
    expect(s.b.getBuff(ax, TRUE_KNOWLEDGE)).toBeDefined();
    expect(s.b.total(ax, 'atk') - atk).toBeCloseTo(0.6 * (anaxa.baseStats.atk), 0);
    expect(s.b.getStat(s.self, 'atkPct')).toBe(0); // not an Erudition character
  });

  it('Sky: 2 stacks with every Memosprite Skill of Demiurge, 72% more tally, 1 stack per Skill or Ultimate, 24 fixed Energy', () => {
    const s = withCyrene([member(hyacine, { relicStats: { energyRegen: 0.5 } })], {}, line(1));
    const hy = s.units[1]!;
    castFirst(s);
    internals(s.b).resolveQueue(); // nobody waits for an Ode: Minuet
    expect(s.b.getBuff(hy, ODE_TO_SKY)!.stacks).toBe(2);
    hy.energy = 0;
    ode(s, hy);
    expect(hy.energy).toBeCloseTo(24); // 50% more ERR changes nothing
    let healed = 0;
    s.b.on('healed', ({ amount }) => { healed += amount; });
    const tally = healTally(hy);
    use(s.b, hy, 'skill', hy);
    expect(healTally(hy) - tally).toBeCloseTo(1.72 * healed, 0);
    expect(s.b.getBuff(hy, ODE_TO_SKY)!.stacks).toBe(1);
  });

  it('Trickery: DMG +36%, Patron DEF -20%, others -12%', () => {
    const s = withCyrene([member(cipher, { traces: NO_TRACES })], {}, line(2));
    const c = s.units[1]!;
    const dmg = s.b.getStat(c, 'dmgBoost');
    ode(s, c);
    const patron = patronOf(ctxOf(s, cipher, c))!;
    expect(s.b.getStat(c, 'dmgBoost') - dmg).toBeCloseTo(0.36);
    expect(s.b.getStat(patron, 'defReduction')).toBeCloseTo(0.2);
    expect(s.b.getStat(s.foes.find((e) => e !== patron)!, 'defReduction')).toBeCloseTo(0.12);
  });

  it('Worldbearing: 6 Coreflame, CRIT from the excess, the 8 extra turns come back and only a killing blow ends it', () => {
    const s = withCyrene([member(phainon, { traces: NO_TRACES })], {}, line(1));
    const ph = s.units[1]!;
    const ctx = ctxOf(s, phainon, ph, { traces: NO_TRACES });
    ph.resources[COREFLAME] = 9;
    grantOde(s.b, s.self, ph);
    expect(ph.resources[COREFLAME]).toBe(15);
    const [cr, cd] = [s.b.getStat(ph, 'critRate'), s.b.getStat(ph, 'critDmg')];
    cast(s.b, ph);
    expect(isKhaslana(ph)).toBe(true);
    expect(s.b.getBuff(ph, IGNITION)).toBeDefined();
    expect(s.b.getStat(ph, 'critRate') - cr).toBeCloseTo(0.16);
    expect(s.b.getStat(ph, 'critDmg') - cd).toBeCloseTo(0.36);
    const nextTurn = () => { internals(s.b).takeTurn(countdownsOf(ctx)[0]!, false); internals(s.b).resolveQueue(); };
    const n = s.b.log.length;
    nextTurn();
    expect(hitsSince(s.b, n).filter((h) => h.label === 'Khaslana Eternal Ignition')).toHaveLength(5);
    for (let i = 0; i < 6; i++) nextTurn();
    expect(countdownsOf(ctx)).toHaveLength(1);
    ph.resources[SCOURGE] = 0;
    nextTurn(); // the final hit
    expect(isKhaslana(ph)).toBe(true);
    expect(countdownsOf(ctx)).toHaveLength(8);
    expect(ph.resources[SCOURGE]).toBe(4);
    // A killing blow ends it as usual.
    ph.hp = 1;
    internals(s.b).emit('attacked' as never, { attacker: s.foes[0], target: ph, damage: 1, hpLost: 0, wouldKill: true } as never);
    internals(s.b).resolveQueue();
    expect(isKhaslana(ph)).toBe(false);
    expect(s.b.getBuff(ph, IGNITION)).toBeUndefined();
  });

  it('Phainon waits for his Ode before the first transformation, but only when Cyrene is in the team', () => {
    const s = withCyrene([member(phainon, { traces: NO_TRACES })], {}, line(1));
    const ph = s.units[1]!;
    ph.resources[COREFLAME] = 12;
    cast(s.b, ph);
    expect(isKhaslana(ph)).toBe(false);
    ode(s, ph);
    cast(s.b, ph);
    expect(isKhaslana(ph)).toBe(true);
    const alone = setup([member(phainon, { traces: NO_TRACES })], line(1));
    alone.units[0]!.resources[COREFLAME] = 12;
    cast(alone.b, alone.units[0]!);
    expect(isKhaslana(alone.units[0]!)).toBe(true);
  });

  it('Ocean: DMG +120%, 60 Energy once, DoTs go off after her Basic ATK (60%) and Skill (80%)', () => {
    const s = withCyrene([member(hysilens, { traces: NO_TRACES })], {}, line(1));
    const hy = s.units[1]!;
    const dmg = s.b.getStat(hy, 'dmgBoost');
    ode(s, hy);
    expect(s.b.getStat(hy, 'dmgBoost') - dmg).toBeCloseTo(1.2);
    expect(s.b.getBuff(hy, FLOWING_WARMTH)).toBeDefined();
    hy.energy = 0;
    const dots: { detonated: boolean }[] = [];
    s.b.on('dotDamage', (e) => dots.push(e));
    use(s.b, hy, 'basic', s.foes[0]);
    expect(hy.energy).toBeCloseTo(20 + 60);
    expect(dots.filter((d) => d.detonated).length).toBeGreaterThan(0);
    hy.energy = 0;
    use(s.b, hy, 'basic', s.foes[0]);
    expect(hy.energy).toBeCloseTo(20);
  });

  it('Law: CRIT DMG +30% for the Military Merit holder, 1 Charge after Coup de Main', () => {
    const s = withCyrene([member(cerydra, { traces: NO_TRACES }), ally('x')], {}, line(1));
    const [, c, x] = s.units as [UnitState, UnitState, UnitState];
    use(s.b, c, 'skill', x);
    const cd = s.b.getStat(x, 'critDmg');
    ode(s, c);
    expect(s.b.getStat(x, 'critDmg') - cd).toBeCloseTo(0.3);
    internals(s.b).emit('coupDeMain' as never, { unit: x, phase: 'start' } as never);
    c.resources.charge = 6;
    internals(s.b).emit('coupDeMain' as never, { unit: x, phase: 'end' } as never);
    expect(chargeOf(c)).toBe(1);
  });

  it('Time: Dew +18% DMG, 1 more Memoria after her Skill, 12% more of her CRIT DMG', () => {
    const run = (withOde: boolean) => {
      const s = withCyrene([member(evernight, { traces: NO_TRACES })], {}, line(1));
      const ev = s.units[1]!;
      if (withOde) ode(s, ev);
      ev.resources.memoria = 0;
      internals(s.b).performAbility(ev, 'skill', ev, 'turn');
      const m = memoria(ev);
      const evey = eveyOf({ api: s.b, self: ev })!;
      ev.resources.memoria = 20;
      let boost = 0;
      s.b.on('beforeHit', ({ req }) => { if (req.source === evey) boost = s.b.getStat(evey, 'dmgBoost', { attacker: evey, target: req.target, tags: req.tags, slot: req.slot, element: 'ice' }); });
      const cd = s.b.getStat(evey, 'critDmg');
      turn(s.b, evey);
      return [m, cd, boost, s.b.getStat(ev, 'critDmg')];
    };
    const [m0, cd0, b0, own] = run(false);
    const [m1, cd1, b1] = run(true);
    expect(m1! - m0!).toBe(1);
    expect(cd1! - cd0!).toBeCloseTo(0.12 * own!, 1);
    expect(b1! - b0!).toBeCloseTo(0.18);
  });

  it("Earth: 3 Souldragon attacks with 80% of the Bondmate's Shield, Bondmate DMG +24%; used on him: a free enhanced action, Shield 150%", () => {
    const s = withCyrene([member(permansorTerrae, { traces: NO_TRACES }), ally('x')], {}, line(1));
    const [, dh, x] = s.units as [UnitState, UnitState, UnitState];
    const ctx = { api: s.b, self: dh };
    use(s.b, dh, 'skill', x);
    expect(bondmateOf(ctx)).toBe(x);
    const dmg = s.b.getStat(x, 'dmgBoost');
    castFirst(s);
    internals(s.b).resolveQueue();
    expect(s.b.getBuff(dh, ODE_TO_EARTH)!.stacks).toBe(3);
    expect(s.b.getStat(x, 'dmgBoost') - dmg).toBeCloseTo(0.24);
    const dragon = souldragonOf(ctx)!;
    let before = shieldOf(x);
    internals(s.b).takeTurn(dragon, false);
    const normal = shieldOf(x) - before;
    expect(s.b.getBuff(dh, ODE_TO_EARTH)!.stacks).toBe(3); // a normal action is no attack
    ode(s, dh);
    expect(s.b.turnOrder()[0]).toBe(dragon);
    before = shieldOf(x);
    const n = s.b.log.length;
    internals(s.b).takeTurn(dragon, false);
    expect(shieldOf(x) - before).toBeCloseTo(1.5 * normal);
    const extra = hitsSince(s.b, n).filter((h) => h.label.includes('Ode to Earth'));
    expect(extra).toHaveLength(1);
    expect(extra[0]!.sourceUnitId).toBe(x.id);
    expect(extra[0]!.breakdown!.base).toBeCloseTo(0.8 * shieldOf(x));
    expect(s.b.getBuff(dh, ODE_TO_EARTH)!.stacks).toBe(2);
  });

  it('Memosprite Skill Lv7 (E3) raises every number by 10%', () => {
    const s = withCyrene([member(cipher, { traces: NO_TRACES })], { eidolon: 3 }, line(1));
    ode(s, s.units[1]!);
    expect(s.b.getStat(s.foes[0]!, 'defReduction')).toBeCloseTo(0.22);
  });
});

describe("lee's answers (2026-12-23), 3.7", () => {
  it('Zone True DMG: none after a killing blow, but it can deal the killing blow itself', () => {
    const run = (share: number) => {
      const s = withCyrene([ally('x')], {}, line(1));
      use(s.b, s.self, 'skill', s.self);
      let n = s.b.log.length;
      use(s.b, s.units[1]!, 'basic', s.foes[0]);
      const hit = hitsSince(s.b, n)[0]!.damage;
      s.foes[0]!.hp = share * hit;
      n = s.b.log.length;
      use(s.b, s.units[1]!, 'basic', s.foes[0]);
      return [hitsSince(s.b, n).length, s.foes[0]!.alive];
    };
    expect(run(0.9)).toEqual([1, false]);
    expect(run(1.1)).toEqual([2, false]);
    expect(run(1.5)).toEqual([2, true]);
  });

  it('activating an Ultimate never lowers a bar that is already above the cost', () => {
    const s = withCyrene([member(castorice)], {}, line(1));
    const cas = s.units[1]!;
    cas.resources[NEWBUD] = 1.7 * MAX_NEWBUD;
    s.b.activateUlt(cas);
    expect(newbud(cas)).toBe(1.7 * MAX_NEWBUD);
  });

  it("Demiurge's HP follows Cyrene's without counting as an HP loss", () => {
    const s = withCyrene([], {}, line(1));
    castFirst(s);
    const lost: string[] = [];
    s.b.on('hpReduced', ({ unit }) => lost.push(unit.id));
    s.b.consumeHp(s.self, 0.4 * s.b.maxHp(s.self), 'cost');
    expect(s.demiurge().hp / s.b.maxHp(s.demiurge())).toBeCloseTo(s.self.hp / s.b.maxHp(s.self));
    expect(lost).toEqual([s.self.id]);
  });

  it('Genesis: its automatic Minuet stacks E4, gives no Story and no E1', () => {
    const s = withCyrene([member(trailblazerRemembrance)], { eidolon: 4 }, line(1));
    castFirst(s);
    s.self.data.demiurgeTurns = [];
    internals(s.b).resolveQueue();
    const tb = s.units[1]!;
    ode(s, tb);
    // His action gives Recollection once, so there is a bounce to measure.
    const ego = () => {
      const n = s.b.log.length;
      s.b.addBuff(tb, { id: FUTURE, name: 'Future', kind: 'buff' }, { source: s.self });
      use(s.b, tb, 'enhancedBasic', s.foes[0]);
      return hitsSince(s.b, n).filter((h) => h.label === 'Demiurge Ode to Ego');
    };
    const [story, first] = [s.self.resources[STORY], ego()];
    const second = ego();
    expect(s.self.resources[STORY]).toBe(story);
    expect(first.length).toBeLessThan(12);
    expect((second[0]!.breakdown!.base - first[0]!.breakdown!.base) / s.b.maxHp(s.demiurge())).toBeCloseTo(0.06);
  });

  it('Reason: the free Talent Skill earned in that turn also gets the 3 more hits, the next one does not', () => {
    const s = withCyrene([member(anaxa, { traces: NO_TRACES })], {}, line(1, { weaknesses: ['fire', 'ice', 'wind', 'quantum', 'imaginary', 'physical', 'lightning'] }));
    const ax = s.units[1]!;
    ode(s, ax);
    const skills = () => {
      s.b.gainSP(1);
      const n = s.b.log.length;
      turn(s.b, ax);
      return hitsSince(s.b, n).filter((h) => h.sourceUnitId === ax.id && h.label.includes('Fractal')).length;
    };
    expect(skills()).toBe(8 + 8);
    expect(s.b.getBuff(ax, REASON)).toBeUndefined();
    expect(skills()).toBe(5 + 5);
  });

  it('Reason with Coup de Main: the copy and the original both earn a free Skill with the 3 more hits', () => {
    const all: Partial<EnemyDef> = { weaknesses: ['fire', 'ice', 'wind', 'quantum', 'imaginary', 'physical', 'lightning'] };
    const s = withCyrene([member(anaxa, { traces: NO_TRACES }), member(cerydra, { traces: NO_TRACES })], {}, line(1, all));
    const [, ax, c] = s.units as [UnitState, UnitState, UnitState];
    use(s.b, c, 'skill', ax);
    c.resources.charge = 5;
    use(s.b, c, 'skill', ax);
    ode(s, ax);
    s.b.gainSP(3);
    const n = s.b.log.length;
    s.actions.length = 0;
    turn(s.b, ax);
    expect(s.actions.filter((x) => x.unit === ax).map((x) => [x.slot, !!x.copy])).toEqual([['skill', true], ['skill', false], ['skill', false], ['skill', false]]);
    expect(hitsSince(s.b, n).filter((h) => h.sourceUnitId === ax.id && h.label.includes('Fractal'))).toHaveLength(4 * 8);
  });

  it('This Love, Forever: the 60% needs Blank and Verse on ONE wearer', () => {
    const s = setup([withLc(member(cyrene, { traces: NO_TRACES }), thisLoveForever), withLc(member(evernight, { traces: NO_TRACES }), thisLoveForever), ally('x')], line(1));
    const [self, ev, x] = s.units as [UnitState, UnitState, UnitState];
    const read = () => [s.b.getStat(s.foes[0]!, 'vulnerability'), s.b.getStat(x, 'critDmg')];
    const [v0, c0] = read();
    s.b.addBuff(self, { id: BLANK, name: '', kind: 'buff' }, { source: self });
    s.b.addBuff(ev, { id: VERSE, name: '', kind: 'buff' }, { source: ev });
    expect(read()[0]! - v0!).toBeCloseTo(0.1);
    expect(read()[1]! - c0!).toBeCloseTo(0.16);
    s.b.addBuff(self, { id: VERSE, name: '', kind: 'buff' }, { source: self });
    expect(read()[0]! - v0!).toBeCloseTo(0.16);
    expect(read()[1]! - c0!).toBeCloseTo(0.256 + 0.16); // the other wearer's Verse stays at 16%
  });

  it('This Love, Forever: two wearers add up, each with its own 60%', () => {
    const s = setup([withLc(member(cyrene, { traces: NO_TRACES }), thisLoveForever), withLc(member(evernight, { traces: NO_TRACES }), thisLoveForever, 5), ally('x')], line(1));
    const [self, ev, x] = s.units as [UnitState, UnitState, UnitState];
    const read = () => [s.b.getStat(s.foes[0]!, 'vulnerability'), s.b.getStat(x, 'critDmg')];
    const [v0, c0] = read();
    const give = (u: UnitState, id: string) => s.b.addBuff(u, { id, name: '', kind: 'buff' }, { source: u });
    give(self, BLANK);
    give(self, VERSE);
    expect(read()[0]! - v0!).toBeCloseTo(0.16);
    give(ev, BLANK); // S5
    expect(read()[0]! - v0!).toBeCloseTo(0.16 + 0.18);
    expect(read()[1]! - c0!).toBeCloseTo(0.256);
    give(ev, VERSE);
    expect(read()[0]! - v0!).toBeCloseTo(0.16 + 0.18 * 1.8);
    expect(read()[1]! - c0!).toBeCloseTo(0.256 + 0.28 * 1.8);
  });
});

describe('3.7 light cones and planar sets', () => {
  it('This Love, Forever: Blank from an ally skill, Verse from an attack, both 60% stronger together', () => {
    const s = setup([withLc(member(cyrene, { traces: NO_TRACES }), thisLoveForever), ally('x')], line(1));
    const self = s.units[0]!;
    expect(s.b.total(self, 'spd')).toBeCloseTo(101 * 1.18 + 9);
    const read = () => [s.b.getStat(s.foes[0]!, 'vulnerability'), s.b.getStat(s.units[1]!, 'critDmg')];
    const [v0, c0] = read();
    castFirst({ b: s.b, self });
    internals(s.b).resolveQueue(); // the DMG buff for x
    expect(read()[0]! - v0!).toBeCloseTo(0.1);
    cast(s.b, self);
    internals(s.b).resolveQueue(); // Minuet
    expect(read()[0]! - v0!).toBeCloseTo(0.16);
    expect(read()[1]! - c0!).toBeCloseTo(0.256);
  });

  it('Fly Into a Pink Tomorrow: team DMG and Enhanced Basic ATK only for Trailblazer (Remembrance)', () => {
    for (const kit of [trailblazerRemembrance, evernight]) {
      const s = setup([withLc(member(kit, { traces: NO_TRACES }), flyIntoAPinkTomorrow), ally('x')], line(1));
      const tb = kit === trailblazerRemembrance;
      expect(s.b.getStat(s.units[1]!, 'dmgBoost')).toBeCloseTo(tb ? 0.08 : 0);
      const u = s.units[0]!;
      const hit = { attacker: u, target: s.foes[0]!, tags: [], slot: 'enhancedBasic' as const, element: 'ice' as const };
      expect(s.b.getStat(u, 'dmgBoost', hit) - s.b.getStat(u, 'dmgBoost')).toBeCloseTo(tb ? 0.6 : 0);
    }
  });

  it('Amphoreus, The Eternal Land: SPD +8% for all allies while the memosprite is there, once', () => {
    const s = setup([withSet(member(cyrene, { traces: NO_TRACES }), amphoreusTheEternalLand, 2), withSet(member(evernight, { traces: NO_TRACES }), amphoreusTheEternalLand, 2), ally('x', { spd: 100 })], line(1));
    const x = s.units[2]!;
    expect(s.b.total(x, 'spd')).toBeCloseTo(108);
    castFirst({ b: s.b, self: s.units[0]! });
    expect(s.b.total(x, 'spd')).toBeCloseTo(108);
    const evey = eveyOf({ api: s.b, self: s.units[1]! })!;
    s.b.removeMemosprite(evey, 'test');
    expect(s.b.total(x, 'spd')).toBeCloseTo(108); // Demiurge
  });

  it('Tengoku@Livestream: CRIT DMG +32% for 3 turns once 3 Skill Points went in one turn', () => {
    const s = setup([withSet(ally('x'), tengokuLivestream, 2), ally('y')], line(1));
    const x = s.units[0]!;
    s.b.gainSP(5);
    internals(s.b).emit('turnStart' as never, { unit: x } as never);
    s.b.gainSP(-1, x);
    s.b.gainSP(-1, s.units[1]!);
    expect(s.b.getBuff(x, TENGOKU)).toBeUndefined();
    s.b.gainSP(-1, x);
    expect(s.b.getBuff(x, TENGOKU)!.remaining).toBe(3);
    s.b.removeBuff(x, TENGOKU);
    internals(s.b).emit('turnStart' as never, { unit: x } as never);
    s.b.gainSP(-2, x);
    expect(s.b.getBuff(x, TENGOKU)).toBeUndefined();
  });
});
