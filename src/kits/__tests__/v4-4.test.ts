/**
 * HSR 4.4 content: Himeko • Nova (Assist Skill), Rin Tohsaka, Gilgamesh, 3 light cones, Fallen Star Anchorage and Cosmic Life Sciences Institute.
 */
import { describe, expect, it } from 'vitest';
import type { CharacterBuild, CharacterKit, DamageBreakdown, DamageLogEntry, DamageTag, EnemyDef, LightConeDef, RelicSetDef, StatKey, UnitState } from '../../core/types';
import { COUP_DE_MAIN_FLAG } from '../../core/types';
import { Battle, type EnemyInput, type TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { timelineLabel } from '../../ui/actionType';
import { archer } from '../characters/archer';
import { argenti } from '../characters/argenti';
import { arlan } from '../characters/arlan';
import { bronya } from '../characters/bronya';
import { castorice } from '../characters/castorice';
import { firefly } from '../characters/firefly';
import { ACKNOWLEDGEMENT, BURDEN, gilgamesh, GOLDEN_RULE, HAUTEUR, interestOf, isPiqued, SABER_ULT, TALLY } from '../characters/gilgamesh';
import { ASSIST_USES, assistUses, DECIMATION_CHARGE, FREE_USED, himekoNova, protocolNow, SEMAPHORE, SOURCE, sourceEnergy, VERDICT_ULTS, VISIOSCAPE } from '../characters/himekonova';
import { hearthlorn } from '../characters/hearthlorn';
import { mydei, VENDETTA } from '../characters/mydei';
import { phainon } from '../characters/phainon';
import { GEM_CRIT, GEMS, gemsOf, rinTohsaka, SHADOW, shadowOf, ULT_VULN } from '../characters/rintohsaka';
import { saber } from '../characters/saber';
import { sparkle } from '../characters/sparkle';
import { sparxie } from '../characters/sparxie';
import { sunday } from '../characters/sunday';
import { V4_4_CHARACTERS } from '../characters/v4-4';
import { COMPANION_IDS } from '../companions';
import { CHARACTERS, PLANAR_SETS } from '../index';
import { LIGHT_CONES } from '../lightcones';
import { iAmAsYouBehold } from '../lightcones/destruction';
import { aStarThatLightsTheNight, flickeringStars, RADIANT_CROWN, SAIL } from '../lightcones/erudition';
import { ANCHORAGE, cosmicLifeSciencesInstitute, fallenStarAnchorage, LIFE_SCIENCES } from '../relics/planar';
import { defaultPolicy } from '../runtime';

const NO_TRACES = { a2: false, a4: false, a6: false };
const only = (...t: ('a2' | 'a4' | 'a6')[]) => ({ ...NO_TRACES, ...Object.fromEntries(t.map((x) => [x, true])) });
const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), technique: false, traces: NO_TRACES, ...extra });
const sleepy = (o: Partial<EnemyDef> = {}) => dummyEnemy({ id: 'dummy', rank: 'elite', baseStats: { hp: 1e9, atk: 500, spd: 1 }, ...o });
const withHp = (id: string, hp: number, respawn = false): EnemyInput => ({ id, respawn, def: sleepy({ baseStats: { hp, atk: 500, spd: 1 } }) });
type Internals = {
  resolveQueue(): void;
  takeTurn(u: UnitState, extra: boolean): void;
  performAbility(u: UnitState, slot: string, t: UnitState | undefined, kind: string): void;
  castQueuedUlt(u: UnitState): void;
};
const internals = (b: Battle) => b as unknown as Internals;
const use = (b: Battle, u: UnitState, slot: string, target?: UnitState, kind = slot === 'ult' ? 'ult' : 'turn') => {
  internals(b).performAbility(u, slot, target, kind);
  internals(b).resolveQueue();
};
/** A real turn, with the unit's own policy. */
const turn = (b: Battle, u: UnitState) => {
  internals(b).takeTurn(u, false);
  internals(b).resolveQueue();
};
/** The Ultimate paid from a full bar. */
const paidUlt = (b: Battle, u: UnitState) => {
  u.energy = b.maxEnergy(u);
  held.delete(u.defId);
  internals(b).castQueuedUlt(u);
  held.add(u.defId);
  internals(b).resolveQueue();
};
/** Kits whose Ultimate waits for paidUlt. */
const held = new Set<string>();
const member = (kit: CharacterKit, extra: Partial<CharacterBuild> = {}): TeamMemberInput => {
  held.add(kit.id);
  return { kit: { ...kit, policy: { ...(kit.policy ?? defaultPolicy), wantsUlt: () => !held.has(kit.id) } }, build: build(kit.id, extra) };
};
const withLc = (m: TeamMemberInput, lc: LightConeDef, s: 1 | 2 | 3 | 4 | 5 = 1): TeamMemberInput => ({ ...m, build: { ...m.build, lightCone: { id: lc.id, superimposition: s } }, lightCone: lc });
const withSet = (m: TeamMemberInput, set: RelicSetDef): TeamMemberInput => ({ ...m, build: { ...m.build, relicSets: [{ id: set.id, pieces: 2 }] }, relicSets: [set] });
/** A plain teammate. `as` gives it the id of a real character, for "is it Welt" checks. */
const ally = (id: string, path: CharacterKit['path'] = 'hunt'): TeamMemberInput => {
  held.add(id);
  const k = simpleKit({ id, spd: 1, atk: 1000, hp: 5000, maxEnergy: 100, basic: { dmg: 1, toughness: 0 } });
  return { kit: { ...k, path, policy: { chooseAction: () => ({ slot: 'basic' }), wantsUlt: () => !held.has(id) } }, build: build(id) };
};
const line = (n: number): EnemyInput[] => Array.from({ length: n }, (_, i) => withHp(`e${i}`, 1e9));
function setup(team: TeamMemberInput[], foes: EnemyInput[] = line(1)) {
  const b = new Battle({ maxAv: 1000 });
  const units = team.map((m) => b.addCharacter(m));
  const enemies = foes.map((e) => b.addEnemy(e));
  const actions: string[] = [];
  b.on('afterAction', (e) => actions.push(e.label));
  b.start(team);
  return { b, units, self: units[0]!, mate: units[1]!, foes: enemies, foe: enemies[0]!, actions };
}
type Hit = DamageLogEntry & { breakdown: DamageBreakdown };
const hitsSince = (b: Battle, n: number) => b.log.slice(n).filter((e): e is Hit => e.type === 'damage' && !!e.breakdown);
const round = (x: number) => Math.round(x * 1000) / 1000;
const mults = (b: Battle, hits: Hit[], u: UnitState) => hits.map((h) => round(h.breakdown.base / b.total(u, 'atk')));
const sum = (n: number[]) => round(n.reduce((a, x) => a + x, 0));
const stat = (b: Battle, u: UnitState, s: StatKey, tags: DamageTag[] = [], slot?: 'assistSkill') => b.getStat(u, s, { attacker: u, target: u, element: u.element ?? 'fire', tags, slot });
const ASSIST = 'Himeko • Nova Trailblaze, By Your Side';
const assists = (actions: string[]) => actions.filter((l) => l.startsWith(ASSIST));

describe('registry', () => {
  it('has the 3 characters, 3 light cones and 2 planar sets of 4.4', () => {
    expect(V4_4_CHARACTERS).toEqual([himekoNova, rinTohsaka, gilgamesh]);
    for (const k of V4_4_CHARACTERS) expect(CHARACTERS[k.id]).toBe(k);
    expect(V4_4_CHARACTERS.map((k) => LIGHT_CONES[k.signatureLightCone!])).toEqual([aStarThatLightsTheNight, flickeringStars, iAmAsYouBehold]);
    expect(Object.values(LIGHT_CONES).filter((l) => l.meta?.releasedIn === '4.4')).toHaveLength(3);
    expect(Object.values(PLANAR_SETS).filter((s) => s.meta?.releasedIn === '4.4')).toEqual([fallenStarAnchorage, cosmicLifeSciencesInstitute]);
  });

  it('every Trailblaze Companion is a character of the sim', () => {
    for (const id of COMPANION_IDS) expect(CHARACTERS[id], id).toBeDefined();
  });
});

describe('Himeko • Nova: the Assist Skill', () => {
  it("a Companion's turn: Starblazer attacks with her ATK, then the Companion gets an extra turn; 18 and 4 Energy, 1 use less", () => {
    const { b, self, mate, actions } = setup([member(himekoNova, { traces: only('a4') }), ally('danheng')], line(2));
    expect(assistUses(self)).toBe(1);
    const [e1, e2, n] = [self.energy, mate.energy, b.log.length];
    turn(b, mate);
    expect(actions).toEqual([`${ASSIST} (used by danheng)`, expect.stringContaining('danheng')]);
    const hits = hitsSince(b, n).filter((h) => h.label.startsWith('Himeko'));
    expect(mults(b, hits, self)).toEqual([1.6, 1.6, 0.24, 0.24, 0.24]);
    expect(self.energy - e1).toBeCloseTo(18);
    // 4 from the Assist Skill and what his own Basic ATK gives.
    expect(mate.energy - e2).toBeCloseTo(24);
    expect(assistUses(self)).toBe(0);
    expect(b.events.filter((e) => e.actorId === self.id).map((e) => timelineLabel(e))).toEqual([`${ASSIST} (Assist Skill, Extra Turn, used by danheng)`]);
    // No use left: a normal turn.
    actions.length = 0;
    turn(b, mate);
    expect(assists(actions)).toHaveLength(0);
  });

  it('without A4 the turn is simply gone; in the extra turn of A4 nobody uses it again', () => {
    const plain = setup([member(himekoNova), ally('danheng')]);
    turn(plain.b, plain.mate);
    expect(plain.actions).toHaveLength(1);
    const { b, self, mate, actions } = setup([member(himekoNova, { eidolon: 2, traces: only('a4') }), ally('danheng')]);
    self.resources[ASSIST_USES] = 2;
    turn(b, mate);
    expect(actions).toHaveLength(2);
    expect(assistUses(self)).toBe(1);
  });

  it('the turn ends before the attack: turn end, attack, extra turn', () => {
    const { b, mate } = setup([member(himekoNova, { traces: only('a4') }), ally('danheng')]);
    const seen: string[] = [];
    b.on('turnEnd', () => seen.push('turnEnd'));
    b.on('beforeAction', ({ assist }) => seen.push(assist ? 'attack' : 'own action'));
    b.on('extraTurnStart', () => seen.push('extraTurn'));
    turn(b, mate);
    expect(seen).toEqual(['turnEnd', 'attack', 'extraTurn', 'own action']);
  });

  it("her own hits after her turn ended: Sunday's, Sparkle's and an E6 Bronya's Skill still cover it, an E0 Bronya's does not", () => {
    const covered = (kit: CharacterKit, eidolon: 0 | 6, key: string) => {
      const { b, self, mate } = setup([member(himekoNova, { traces: only('a2') }), member(kit, { eidolon })]);
      use(b, self, 'skill');
      use(b, mate, 'skill', self);
      let on: boolean | undefined;
      b.on('beforeAction', ({ assist }) => { if (assist?.user === self) on = self.buffs.some((x) => x.def.id.startsWith(key) && x.def.kind === 'buff'); });
      internals(b).takeTurn(self, false);
      internals(b).resolveQueue();
      return on;
    };
    expect([covered(bronya, 0, 'bronya'), covered(bronya, 6, 'bronya'), covered(sunday, 0, 'sunday'), covered(sparkle, 0, 'sparkle')]).toEqual([false, true, true, true]);
  });

  it('her own: 200% to all and 4 x 32%, counts as a Skill, is free with A2 and costs a use without it', () => {
    for (const a2 of [true, false]) {
      const { b, self } = setup([member(himekoNova, { traces: a2 ? only('a2') : NO_TRACES })], line(2));
      use(b, self, 'skill');
      const slots: unknown[] = [];
      b.on('afterAction', ({ unit, slot }) => slots.push([unit.id, slot]));
      const n = b.log.length;
      turn(b, self);
      expect(mults(b, hitsSince(b, n), self)).toEqual([2, 2, 0.32, 0.32, 0.32, 0.32]);
      expect(slots).toEqual([[self.id, 'skill']]);
      expect(assistUses(self)).toBe(a2 ? 1 : 0);
    }
  });

  it('RES PEN, CRIT DMG and Weakness ignore from the start of the battle; E4 waits for the first Assist Skill: 20% for the others, 10% more for her', () => {
    for (const eidolon of [0, 4] as const) {
      const { b, self, mate, foe } = setup([member(himekoNova, { eidolon }), ally('danheng')], [{ id: 'e', def: sleepy({ weaknesses: ['ice'], toughness: 60 }) }]);
      const mine = (resPen: number) => {
        expect(stat(b, self, 'resPen')).toBeCloseTo(resPen);
        expect(stat(b, self, 'critDmg')).toBeCloseTo(0.5 + 0.8);
      };
      mine(0.2);
      expect(stat(b, mate, 'resPen')).toBe(0);
      use(b, self, 'basic', foe);
      expect(foe.toughness).toBe(50);
      turn(b, mate);
      expect(foe.toughness).toBe(50 - 10 - 15);
      mine(eidolon >= 4 ? 0.3 : 0.2);
      expect(stat(b, mate, 'resPen')).toBeCloseTo(eidolon >= 4 ? 0.2 : 0);
    }
  });

  it("Skill: refills the uses, all allies' DMG +20%, and 3 of HER turn starts give a use back before it runs out", () => {
    const { b, self, mate } = setup([member(himekoNova, { traces: only('a2') }), ally('x')]);
    self.resources[ASSIST_USES] = 0;
    use(b, self, 'skill');
    expect(assistUses(self)).toBe(1);
    expect(stat(b, mate, 'dmgBoost')).toBeCloseTo(0.2);
    for (const left of [2, 1, undefined]) {
      self.resources[ASSIST_USES] = 0;
      const seen: number[] = [];
      const energy = self.energy;
      b.on('beforeAction', ({ unit }) => { if (unit === self) seen.push(assistUses(self)); });
      turn(b, self);
      expect(seen[0]).toBe(1);
      expect(b.getBuff(self, SEMAPHORE)?.remaining).toBe(left ?? 3);
      // The 4th turn is a new Skill (30); before that the Assist Skill (18). 5 from A2 every time.
      expect(self.energy - energy).toBeCloseTo(5 + (left === undefined ? 30 : 18));
      self.energy = 0;
    }
  });

  /** Himeko • Nova's next turn is far away, so no teammate helps out right before it. */
  const later = (b: Battle, self: UnitState) => (b as unknown as { timeline: { delay(id: string, by: number): void } }).timeline.delay(self.id, 1e6);

  it('auto-play: a picked teammate is the only user; without a Companion everybody helps; at E2 the last use is for a Companion', () => {
    const who = (team: TeamMemberInput[], uses = 1) => {
      const { b, self, units } = setup(team);
      later(b, self);
      return units.slice(1).filter((u) => {
        self.resources[ASSIST_USES] = uses;
        turn(b, u);
        return assistUses(self) < uses;
      }).map((u) => u.id);
    };
    const nova = (eidolon: 0 | 2 = 0, buffTarget?: number) => ({ ...member(himekoNova, { eidolon, traces: only('a4') }), buffTarget });
    expect(who([nova(), ally('danheng'), ally('x')])).toEqual(['danheng']);
    expect(who([nova(0, 2), ally('danheng'), ally('x')])).toEqual(['x']);
    expect(who([nova(), ally('x'), ally('y')])).toEqual(['x', 'y']);
    expect(who([nova(2), ally('danheng'), ally('x')])).toEqual(['danheng']);
    expect(who([nova(2), ally('danheng'), ally('x')], 2)).toEqual(['danheng', 'x']);
  });

  it('two picks (lee 2026-12-25): from E2 on both use it and nobody else does; below E2 only the first one counts', () => {
    const users = (eidolon: 0 | 1 | 2 | 6, buffTarget?: number, secondTarget?: number) => {
      const { b, self, units } = setup([
        { ...member(himekoNova, { eidolon, traces: only('a4') }), buffTarget, secondTarget }, ally('danheng'), ally('x'), ally('y'),
      ]);
      later(b, self);
      return units.slice(1).filter((u) => {
        self.resources[ASSIST_USES] = 1;
        turn(b, u);
        return assistUses(self) < 1;
      }).map((u) => u.id);
    };
    for (const e of [2, 6] as const) expect(users(e, 2, 3)).toEqual(['x', 'y']);
    for (const e of [0, 1] as const) expect(users(e, 2, 3)).toEqual(['x']);
    expect(users(2, 2)).toEqual(['x']);
    expect(users(2, undefined, 3)).toEqual(['y']);
    expect(users(0, undefined, 3)).toEqual(['danheng']);
  });

  it('two picks: 1 use each until she recovers uses; a single pick at E2 may take both', () => {
    const { b, self, units, actions } = setup([{ ...member(himekoNova, { eidolon: 2 }), buffTarget: 1, secondTarget: 2 }, ally('x'), ally('y')]);
    const [x, y] = [units[1]!, units[2]!];
    self.resources[ASSIST_USES] = 2;
    for (const u of [x, x, y]) turn(b, u);
    expect(assists(actions)).toEqual([`${ASSIST} (used by x)`, `${ASSIST} (used by y)`]);
    use(b, self, 'skill');
    turn(b, x);
    expect(assists(actions)).toHaveLength(3);

    const one = setup([{ ...member(himekoNova, { eidolon: 2 }), buffTarget: 1 }, ally('x'), ally('y')]);
    one.self.resources[ASSIST_USES] = 2;
    for (let i = 0; i < 3; i++) turn(one.b, one.mate);
    expect(assists(one.actions)).toHaveLength(2);
  });

  it('a teammate who is not picked takes a use that is left, only right before her turn and only if they keep their own turn (lee 2026-12-25)', () => {
    const helps = (id: string, eidolon: 0 | 1 | 2, before: (b: Battle, self: UnitState) => void = () => {}) => {
      const { b, self, units, actions } = setup([{ ...member(himekoNova, { eidolon, traces: only('a4') }), buffTarget: 1 }, ally('x'), ally(id)]);
      before(b, self);
      turn(b, units[2]!);
      return assists(actions).length === 1;
    };
    // A4 gives the turn back to Companions, from E2 on to everybody.
    for (const eidolon of [0, 1, 2] as const) expect(helps('danheng', eidolon), `E${eidolon}`).toBe(true);
    for (const eidolon of [0, 1, 2] as const) expect(helps('y', eidolon), `E${eidolon}`).toBe(eidolon === 2);
    expect(helps('danheng', 2, later)).toBe(false);
    expect(helps('danheng', 2, (_, self) => { self.resources[ASSIST_USES] = 0; })).toBe(false);
  });

  it('characters who act by themselves never use it: Gilgamesh, Mydei in Vendetta', () => {
    const gil = setup([{ ...member(himekoNova), buffTarget: 1 }, member(gilgamesh), ally('danheng')]);
    turn(gil.b, gil.mate);
    expect(assists(gil.actions)).toHaveLength(0);
    // Picking him counts as no pick: the automatic rule plays.
    turn(gil.b, gil.units[2]!);
    expect(assists(gil.actions)).toHaveLength(1);
    const my = setup([{ ...member(himekoNova), buffTarget: 1 }, member(mydei)]);
    my.b.addBuff(my.mate, { id: VENDETTA, name: 'Vendetta', kind: 'buff' }, { source: my.mate });
    turn(my.b, my.mate);
    expect(assists(my.actions)).toHaveLength(0);
  });

  it('Coup de Main plays the attack twice for one use, one Source Energy (E6) and one gift of Energy to the user', () => {
    const { b, self, mate, actions } = setup([member(himekoNova, { eidolon: 6 }), ally('danheng')]);
    b.addBuff(self, { id: 'coup', name: 'Coup', kind: 'buff', flags: [COUP_DE_MAIN_FLAG] }, { source: self });
    const [e, m] = [self.energy, mate.energy];
    turn(b, mate);
    expect(assists(actions)).toHaveLength(2);
    expect(self.energy - e).toBeCloseTo(36);
    expect(mate.energy - m).toBeCloseTo(4);
    expect([assistUses(self), sourceEnergy(self)]).toEqual([0, 1]);
  });

  it('Phainon and Castorice cannot open a second Territory next to her', () => {
    for (const kit of [phainon, castorice]) {
      const { b, units } = setup([member(himekoNova), member(kit), member(castorice)]);
      const ctx = (b as unknown as { internal: Map<string, { ctx: never }> }).internal.get(units[1]!.id)!.ctx;
      expect(kit.abilities.ult.canUse!(ctx), kit.id).toBe(false);
    }
  });
});

describe('Himeko • Nova: Companion Protocols', () => {
  const team = (id: string, eidolon: 0 | 1 = 0) => setup([member(himekoNova, { eidolon }), ally(id), ally('x')], line(3));

  it('Verdict: DMG +100%, Ultimate DMG +200%, a free Assist Skill (the 160% version) after 2 Ultimates of teammates, 2 per Ultimate of hers', () => {
    const { b, self, mate, units, actions } = team('sunday');
    turn(b, mate);
    expect(protocolNow(self)).toBe('verdict');
    expect(stat(b, self, 'dmgBoost', ['basic'])).toBeCloseTo(1);
    expect(stat(b, self, 'dmgBoost', ['ult'])).toBeCloseTo(2);
    actions.length = 0;
    paidUlt(b, mate);
    expect(assists(actions)).toHaveLength(0);
    const n = b.log.length;
    paidUlt(b, units[2]!);
    expect(assists(actions)).toEqual([`${ASSIST} (free)`]);
    expect(mults(b, hitsSince(b, n).filter((h) => h.label.startsWith('Himeko')), self)).toEqual([1.6, 1.6, 1.6, 0.24, 0.24, 0.24]);
    for (let i = 0; i < 6; i++) paidUlt(b, mate);
    expect(assists(actions)).toHaveLength(2);
    expect(self.data[VERDICT_ULTS]).toBe(2);
    // Her Ultimate allows 2 new ones; the full counter starts one at once.
    paidUlt(b, self);
    expect(assists(actions)).toHaveLength(3);
    expect(self.data[FREE_USED]).toBe(1);
  });

  it('Verdict at E1: every Ultimate launches one, 3 in total, with 4 random hits', () => {
    const { b, self, mate, actions } = team('sunday', 1);
    turn(b, mate);
    actions.length = 0;
    const n = b.log.length;
    for (let i = 0; i < 5; i++) paidUlt(b, mate);
    expect(assists(actions)).toHaveLength(3);
    expect(hitsSince(b, n).filter((h) => h.label.startsWith('Himeko'))).toHaveLength(3 * 7);
    // The counter stops at 2 on every Eidolon (lee 2026-12-24), so her Ultimate launches two.
    expect(self.data[VERDICT_ULTS]).toBe(2);
    actions.length = 0;
    paidUlt(b, self);
    expect(actions.slice(1)).toEqual([`${ASSIST} (free)`, `${ASSIST} (free)`]);
    expect(self.data[VERDICT_ULTS]).toBe(0);
    expect(self.data[FREE_USED]).toBe(2);
  });

  it("E1's extra random hit has the size of the version it belongs to: 4 x 24% free, 5 x 32% her own, none for a teammate's", () => {
    const { b, self, mate } = setup([member(himekoNova, { eidolon: 1, traces: only('a2') }), ally('sunday')]);
    const hitsOf = (play: () => void) => {
      const n = b.log.length;
      play();
      return mults(b, hitsSince(b, n).filter((h) => h.label.startsWith(ASSIST)), self);
    };
    expect(hitsOf(() => turn(b, mate))).toEqual([1.6, 0.24, 0.24, 0.24]);
    expect(hitsOf(() => paidUlt(b, mate))).toEqual([1.6, 0.24, 0.24, 0.24, 0.24]);
    use(b, self, 'skill');
    expect(hitsOf(() => turn(b, self))).toEqual([2, 0.32, 0.32, 0.32, 0.32, 0.32]);
  });

  it("Decimation: CRIT DMG +100% (Skill +200%) for all allies; 9 enemies hit = a free one, which gives no Charge", () => {
    const { b, self, mate, units, foe, actions } = team('welt');
    turn(b, mate); // 3 enemies hit
    const x = units[2]!;
    expect(protocolNow(self)).toBe('decimation');
    expect(self.data[DECIMATION_CHARGE]).toBe(3);
    expect(stat(b, x, 'critDmg', ['basic'])).toBeCloseTo(1.5);
    expect(stat(b, x, 'critDmg', ['skill'])).toBeCloseTo(2.5);
    actions.length = 0;
    for (let i = 0; i < 5; i++) use(b, x, 'basic', foe);
    expect(assists(actions)).toHaveLength(0);
    use(b, x, 'basic', foe);
    expect(assists(actions)).toEqual([`${ASSIST} (free)`]);
    expect(self.data[DECIMATION_CHARGE]).toBe(0);
  });

  it('leftover Charge stays and stops at 9: at E2, 5 + 5 enemies hit = 9, a free one, 3 left (lee 2026-12-24)', () => {
    const { b, self, mate, units, foe, actions } = setup([member(himekoNova, { eidolon: 2 }), ally('welt'), ally('x')], line(5));
    turn(b, mate); // 5 enemies hit
    expect(self.data[DECIMATION_CHARGE]).toBe(5);
    actions.length = 0;
    const hitAll = () => {
      b.queueFollowUp(mate, { label: 'five', tags: ['followUp'], run: () => b.enemies(mate).forEach((target) => b.dealDamage({ source: mate, target, label: 'five', tags: ['followUp'], element: 'fire', scaling: 'atk', multiplier: 1 })) });
      internals(b).resolveQueue();
    };
    hitAll();
    expect(actions).toEqual(['five', `${ASSIST} (free)`]);
    expect(self.data[DECIMATION_CHARGE]).toBe(3);
    // 3 + 3 = exactly 6: nothing is left.
    for (let i = 0; i < 3; i++) use(b, units[2]!, 'basic', foe);
    expect(assists(actions)).toHaveLength(2);
    expect(self.data[DECIMATION_CHARGE]).toBe(0);
    // All free ones used up: Charge waits at 9, her Ultimate launches one and leaves 3.
    self.data[FREE_USED] = 3;
    for (let i = 0; i < 3; i++) hitAll();
    expect(self.data[DECIMATION_CHARGE]).toBe(9);
    paidUlt(b, self);
    expect(assists(actions)).toHaveLength(3);
    expect(self.data[DECIMATION_CHARGE]).toBe(3);
  });

  it('the newest protocol replaces the other, and the counter of the old one waits', () => {
    const { b, self, units, foe } = setup([member(himekoNova), ally('welt'), ally('sunday')], line(3));
    turn(b, units[1]!);
    self.resources[ASSIST_USES] = 1;
    turn(b, units[2]!);
    expect(protocolNow(self)).toBe('verdict');
    expect(stat(b, units[1]!, 'critDmg')).toBeCloseTo(0.5);
    use(b, units[1]!, 'basic', foe);
    expect(self.data[DECIMATION_CHARGE]).toBe(3);
  });
});

describe('Himeko • Nova: a free Assist Skill goes first (lee 2026-12-24)', () => {
  const FREE = `${ASSIST} (free)`;

  it('plays before an Ultimate, a follow-up and an extra turn that were already waiting, and before one put at the front later', () => {
    const { b, self, mate, units, foe, actions } = setup([member(himekoNova), ally('welt'), ally('x')], line(3));
    const x = units[2]!;
    turn(b, mate);
    self.data[DECIMATION_CHARGE] = 8;
    actions.length = 0;
    x.energy = b.maxEnergy(x);
    held.delete('x');
    b.queueFollowUp(mate, { label: 'follow-up', tags: ['followUp'], run: () => {} });
    b.queueExtraTurn(mate, {});
    // Queued after the free one, in the same action, at the front.
    b.on('afterAction', (e) => { if (e.label.includes('trigger')) b.queueFollowUp(mate, { label: 'front', tags: ['followUp'], run: () => {} }, { front: true }); });
    b.queueFollowUp(x, { label: 'trigger', tags: ['followUp'], run: () => b.dealDamage({ source: x, target: foe, label: 'trigger', tags: ['followUp'], element: 'fire', scaling: 'atk', multiplier: 1 }) }, { front: true });
    internals(b).resolveQueue();
    held.add('x');
    expect(actions.slice(0, 4)).toEqual(['trigger', FREE, 'front', 'x Ult']);
    expect(actions.indexOf('follow-up')).toBeGreaterThan(3);
    expect(assists(actions)).toEqual([FREE]);
  });

  it("a teammate's Assist Skill that fills the counter: the free one, then the extra turn of A4", () => {
    const { b, self, mate, actions } = setup([member(himekoNova, { traces: only('a4') }), ally('welt')], line(3));
    turn(b, mate);
    self.resources[ASSIST_USES] = 1;
    self.data[DECIMATION_CHARGE] = 6;
    actions.length = 0;
    turn(b, mate);
    expect(actions.slice(0, 2)).toEqual([`${ASSIST} (used by ${mate.name})`, FREE]);
    expect(actions).toHaveLength(3);
  });

  it('beams of her Ultimate that wait for the next enemies still come before it', () => {
    const { b, self, mate, actions } = setup([member(himekoNova), ally('welt')], [withHp('mob', 1e9, true)]);
    turn(b, mate);
    self.data[DECIMATION_CHARGE] = 8;
    self.data[FREE_USED] = 1;
    b.enemies(self)[0]!.hp = 1;
    actions.length = 0;
    paidUlt(b, self);
    expect(actions[0]).toBe('Himeko • Nova We, Too, Stride the Stars');
    expect(actions[1]).toMatch(/beams left/);
    expect(actions.slice(2)).toEqual([FREE]);
    expect(self.data[FREE_USED]).toBe(1);
  });
});

describe('Himeko • Nova: the Ultimate', () => {
  it("A6: Pulse, 3 beams, Pulse, 3 beams, Pulse, Final Hit; 762% + A6's 270% on one enemy, 48 Toughness", () => {
    const { b, self, foe } = setup([member(himekoNova, { traces: only('a6') })], [{ id: 'e', def: sleepy({ weaknesses: ['fire'], toughness: 1000 }) }]);
    const n = b.log.length;
    use(b, self, 'ult');
    const m = mults(b, hitsSince(b, n), self);
    const beams = [0.32, 0.08, 0.08, 0.08, 0.08, 0.32];
    const pulse = [0.6, 0.6, 0.6, 0.2];
    expect(m).toEqual([...pulse, ...beams, ...pulse, ...beams, ...pulse, 0.8, 0.8, 0.8]);
    expect(sum(m)).toBeCloseTo(7.62 + 9 * 0.3);
    expect(1000 - foe.toughness).toBeCloseTo(48);
    expect(sourceEnergy(self)).toBe(0);
  });

  it('without A6 it starts empty: 3 beams, Pulse, 3 beams, Pulse, Final Hit', () => {
    const { b, self } = setup([member(himekoNova)]);
    const n = b.log.length;
    use(b, self, 'ult');
    expect(sum(mults(b, hitsSince(b, n), self))).toBeCloseTo(6 * 0.32 + 2 * (0.2 + 0.9) + 2.4);
  });

  it('E6: 6 Source Energy per Pulse, 160% more; E2: 130% of the original DMG', () => {
    const { b, self, foe } = setup([member(himekoNova, { eidolon: 6, traces: only('a6') })], [{ id: 'e', def: sleepy({ weaknesses: ['fire'], toughness: 1000 }) }]);
    self.resources[SOURCE] = 3;
    const n = b.log.length;
    use(b, self, 'ult');
    const hits = hitsSince(b, n);
    // Lv12 Ultimate: x 1.1. A6's bonus and E6's 160% do not grow.
    const pulse = 6 * (0.33 + 0.3) + 0.22 + 1.6;
    expect(sum(mults(b, hits, self))).toBeCloseTo(6 * 0.352 + 3 * pulse + 3 * 0.88, 2);
    expect(hits.every((h) => Math.abs(h.breakdown.finalMult! - 1.3) < 1e-9)).toBe(true);
    expect(1000 - foe.toughness).toBeCloseTo(66);
    expect(stat(b, self, 'fireResPen')).toBeCloseTo(0.2);
    expect(stat(b, self, 'dmgBoost', ['skill'], 'assistSkill')).toBeCloseTo(0.75);
  });

  it('beams that are left when everyone is dead go to the next enemies', () => {
    const { b, self } = setup([member(himekoNova)], [withHp('e', 1, true)]);
    const n = b.log.length;
    use(b, self, 'ult');
    // One enemy per beam, and one for the Pulse at 3 Source Energy. The 2nd and 5th beam would land in 4 hits; the first one kills.
    const m = mults(b, hitsSince(b, n), self);
    expect(m).toEqual([0.32, 0.08, 0.32, 0.3, 0.32, 0.08, 0.32]);
    expect(b.events.filter((e) => e.actorId === self.id && e.action === 'ult')).toHaveLength(7);
  });

  it('one Ultimate never has two Final Hits, however often the field is cleared', () => {
    // The Pulses and beams of a full Ultimate do about 3.5 x ATK to everyone: with this HP the field is cleared in the middle of it.
    for (const share of [0.3, 0.6, 1, 1.5, 2.5, 4]) {
      const probe = setup([member(himekoNova, { traces: only('a6') })]);
      const n0 = probe.b.log.length;
      use(probe.b, probe.self, 'ult');
      const perAtk = hitsSince(probe.b, n0)[0]!.damage / 0.6;
      const { b, self } = setup([member(himekoNova, { traces: only('a6') })], [withHp('e', perAtk * share, true)]);
      const n = b.log.length;
      use(b, self, 'ult');
      const m = mults(b, hitsSince(b, n), self);
      expect(m.filter((x) => x === 0.8).length, String(share)).toBeLessThanOrEqual(3);
      expect(sum(m.filter((x) => x === 0.32 || x === 0.08))).toBeLessThanOrEqual(6 * 0.32);
    }
  });

  it('Technique: her Skill at the start of every wave: 3 turns of Semaphore, all uses, 30 Energy', () => {
    const { b, self } = setup([member(himekoNova, { technique: true, eidolon: 2 })]);
    self.resources[ASSIST_USES] = 0;
    turn(b, self);
    self.resources[ASSIST_USES] = 0;
    self.energy = 0;
    const [sp, energy] = [b.sp, self.energy];
    // The sim has no second wave yet, so the event is sent by hand.
    (b as unknown as { emit(e: string, p: unknown): void }).emit('waveOpening', { wave: 2 });
    expect(b.getBuff(self, SEMAPHORE)?.remaining).toBe(3);
    expect([assistUses(self), b.sp - sp, self.energy - energy]).toEqual([2, 0, 30]);
  });

  it('Technique: her Skill at the start, without a Skill Point', () => {
    const { b, self } = setup([member(himekoNova, { technique: true })]);
    expect(b.getBuff(self, SEMAPHORE)?.remaining).toBe(3);
    expect([b.sp, self.energy]).toEqual([3, 105]);
  });

  it('Technique: her Skill is the very first thing of the battle, also from the last place in the team', () => {
    // Arlan attacks at battleStart, Firefly at waveStart, and Sparxie brings Aha.
    const opening = (technique: boolean) => {
      const mates = [arlan, firefly, sparxie].map((k) => member(k, { technique: true }));
      return setup([...mates, member(himekoNova, { technique })]).b;
    };
    const [b, without] = [opening(true), opening(false)];
    expect(b.log[0]).toMatchObject({ type: 'action', unitId: 'himekonova', slot: 'skill', kind: 'technique' });
    expect(b.events[0]).toMatchObject({ actorId: 'himekonova', action: 'skill' });
    for (const id of ['arlan', 'firefly', 'sparxie']) {
      const dmg = (x: Battle) => sum(x.log.flatMap((l) => (l.type === 'damage' && l.sourceUnitId === id ? [l.damage] : [])));
      expect(dmg(without), id).toBeGreaterThan(0);
      expect(dmg(b) / dmg(without), id).toBeCloseTo(1.2);
    }
  });

  it('Technique: before Hearthlorn picks his First Mate, so it does not use up The Course Through Fog', () => {
    const { b } = setup([member(himekoNova, { technique: true }), member(hearthlorn, { technique: true, traces: only('a2') })]);
    expect(b.log.filter((l) => l.type === 'action').map((l) => l.unitId)).toEqual(['himekonova', 'hearthlorn']);
  });

  it("Her Assist Skill counts as a Skill: whoever uses it, it triggers Hearthlorn's The Course Through Fog", () => {
    for (const own of [true, false]) {
      const { b, self, mate } = setup([member(himekoNova, { technique: true, traces: only('a2') }), member(hearthlorn, { technique: true, traces: only('a2') })]);
      const n = b.log.length;
      b.queueAssistSkill(self, { user: own ? self : mate });
      internals(b).resolveQueue();
      const played = b.log.slice(n).filter((l) => l.type === 'action');
      expect(played.map((l) => [l.unitId, l.label.includes('The Course Through Fog')]), String(own)).toEqual([['himekonova', false], ['hearthlorn', true]]);
    }
  });
});

describe('Rin Tohsaka', () => {
  it('Gem Energy: 20 at the start (Technique +10), 1 per Skill Point that moves, and CRIT DMG +70% for who moved it', () => {
    expect(gemsOf(setup([member(rinTohsaka, { technique: true })]).self)).toBe(30);
    const { b, self, mate, foe } = setup([member(rinTohsaka), ally('x')]);
    expect(gemsOf(self)).toBe(20);
    use(b, mate, 'basic', foe);
    expect(gemsOf(self)).toBe(21);
    expect(b.getBuff(mate, GEM_CRIT)?.remaining).toBe(2);
    expect(stat(b, mate, 'critDmg')).toBeCloseTo(1.2);
    b.gainSP(9, mate); // 4 -> 5, 8 lost
    expect(gemsOf(self)).toBe(22);
  });

  it('E4: the CRIT DMG stacks twice on her, not on others', () => {
    const { b, self, mate } = setup([member(rinTohsaka, { eidolon: 4 }), ally('x')]);
    for (const u of [self, mate]) for (let i = 0; i < 3; i++) b.gainSP(i % 2 ? 1 : -1, u);
    expect([b.getBuff(self, GEM_CRIT)?.stacks, b.getBuff(mate, GEM_CRIT)?.stacks]).toEqual([2, 1]);
  });

  it('Enhanced Skill: Skill Points above 2 are 3 Gem Energy each, then a hit per 3 Gem Energy; SPD +20% (A4)', () => {
    const { b, self, foe } = setup([member(rinTohsaka, { traces: only('a2', 'a4') })], [{ id: 'e', def: sleepy({ weaknesses: ['quantum'], toughness: 1000 }) }]);
    expect(b.maxSp).toBe(7);
    b.gainSP(3, self); // 6 Skill Points, 23 Gem Energy
    const n = b.log.length;
    turn(b, self);
    // 23 + 4 x 3 = 35 -> 11 hits, 2 left
    const m = mults(b, hitsSince(b, n), self);
    expect(m).toEqual([0.225, 0.225, 0.225, 0.225, ...Array.from({ length: 11 }, () => 0.9)]);
    expect([gemsOf(self), b.sp]).toEqual([2, 2]);
    expect(1000 - foe.toughness).toBeCloseTo(20 + 22);
    expect(b.getStat(self, 'spdPct')).toBeCloseTo(0.2);
    turn(b, self);
    expect(b.log.filter((l) => l.type === 'action').at(-1)).toMatchObject({ slot: 'basic' });
  });

  it('at most 33 hits; all enemies dead stops it and keeps the rest', () => {
    const { b, self } = setup([member(rinTohsaka)]);
    self.resources[GEMS] = 150;
    use(b, self, 'enhancedSkill');
    expect(gemsOf(self)).toBe(150 + 3 - 99);
    const kill = setup([member(rinTohsaka)], [withHp('e', 1)]);
    use(kill.b, kill.self, 'enhancedSkill');
    expect(gemsOf(kill.self)).toBe(23);
  });

  it('E1: 30 or more consumed gives Shadow Gem, which pays for the next one alone', () => {
    const { b, self } = setup([member(rinTohsaka, { eidolon: 1 })]);
    self.resources[GEMS] = 30;
    b.gainSP(-1, undefined); // 31, 2 Skill Points
    use(b, self, 'enhancedSkill');
    expect([gemsOf(self), shadowOf(self)]).toEqual([1, 30]);
    b.gainSP(2, undefined);
    const n = b.log.length;
    turn(b, self);
    expect(hitsSince(b, n)).toHaveLength(4 + 10);
    expect([gemsOf(self), self.resources[SHADOW], b.sp]).toEqual([3, 0, 4]);
  });

  it('Coup de Main: the copy consumes no Gem Energy, the Skill Points convert once', () => {
    const { b, self, foe } = setup([member(rinTohsaka)]);
    b.addBuff(self, { id: 'coup', name: 'Coup', kind: 'buff', flags: [COUP_DE_MAIN_FLAG] }, { source: self });
    const n = b.log.length;
    turn(b, self); // 3 Skill Points, 20 -> 23
    expect(foe.alive).toBe(true);
    expect(hitsSince(b, n)).toHaveLength(2 * (4 + 7));
    expect([gemsOf(self), b.sp]).toEqual([2, 2]);
  });

  it('Ultimate: 1 Skill Point and +20% DMG taken before the hits, 600% / 200%, A6 12 Gem Energy; E6 24 more and an extra turn', () => {
    const { b, self, foes } = setup([member(rinTohsaka, { traces: only('a6') })], line(3));
    const n = b.log.length;
    use(b, self, 'ult', foes[1]);
    const hits = hitsSince(b, n);
    expect(mults(b, hits, self)).toEqual([6, 2, 2]);
    expect(hits[0]!.breakdown.vulnMult).toBeCloseTo(1.2);
    expect(b.getBuff(foes[0]!, ULT_VULN)?.remaining).toBe(3);
    expect([gemsOf(self), b.sp]).toEqual([20 + 1 + 12, 4]);
    const e6 = setup([member(rinTohsaka, { eidolon: 6, traces: only('a6') })]);
    use(e6.b, e6.self, 'ult');
    expect(e6.actions).toHaveLength(2);
    expect(stat(e6.b, e6.self, 'resPen')).toBeCloseTo(0.2);
  });

  it('A2: +2 Skill Points, ATK +150% and Quantum RES PEN +15%, for Archer too', () => {
    const { b, self, mate } = setup([member(rinTohsaka, { traces: only('a2') }), member(archer, { traces: only('a2') }), ally('x')]);
    expect(b.maxSp).toBe(9);
    for (const u of [self, mate]) expect([round(b.getStat(u, 'atkPct')), round(b.getStat(u, 'quantumResPen'))]).toEqual([1.68, 0.15]);
    expect(b.getStat(b.units[2]!, 'atkPct')).toBe(0);
  });

  it('E2: Skill DMG of all allies is 130% of the original, hers +30% more', () => {
    const { b, self, mate } = setup([member(rinTohsaka, { eidolon: 2 }), ally('x')]);
    expect([stat(b, mate, 'finalDmgBoost', ['skill']), stat(b, mate, 'finalDmgBoost', ['ult'])]).toEqual([0.3, 0]);
    expect(stat(b, self, 'dmgBoost', ['skill']) - stat(b, self, 'dmgBoost')).toBeCloseTo(0.3);
  });

  it('Freeform Tohsaka Style: once until her turn ends, Archer first, 4 Skill Points in the middle of his chain', () => {
    const { b, self, mate, actions } = setup([member(rinTohsaka), member(archer)], line(2));
    b.gainSP(2, undefined); // 5
    const attacks: string[] = [];
    b.on('afterAttack', ({ unit, label }) => { if (label.includes('Freeform')) attacks.push(unit.id); });
    const energy = self.energy;
    turn(b, mate);
    // 5 -> 3 (joint: 7, capped at 5) -> 3 -> 1: three Skills instead of two.
    expect(actions.map((l) => l.replace(/ .*(Caladbolg|Freeform).*/, ' $1'))).toEqual(['Archer Caladbolg', 'Rin Freeform', 'Archer Caladbolg', 'Archer Caladbolg']);
    expect(attacks).toEqual(['archer', 'rintohsaka']);
    expect(self.energy - energy).toBeCloseTo(10);
    const [a, r] = ['archer', 'rintohsaka'].map((id) => b.events.filter((e) => e.actorId === id && e.label!.includes('Freeform')));
    expect([a!.length, r!.length]).toEqual([1, 1]);
    expect(a![0]!.damage).toBeGreaterThan(0);
    // Not again before the end of her turn.
    b.gainSP(9, undefined);
    actions.length = 0;
    turn(b, mate);
    expect(actions.some((l) => l.includes('Freeform'))).toBe(false);
    turn(b, self);
    b.gainSP(9, undefined);
    actions.length = 0;
    turn(b, mate);
    expect(actions.filter((l) => l.includes('Freeform'))).toHaveLength(1);
  });

  it("it plays before Archer's chain is checked for Skill Points, so it saves a chain that is down to 1 or 0", () => {
    const eager: CharacterKit = { ...archer, policy: { chooseAction: () => ({ slot: 'skill' }), wantsUlt: () => false } };
    for (const [sp, left] of [[3, [1, 5, 3, 1]], [2, [0, 4, 2, 0]]] as const) {
      const { b, self, mate } = setup([member(rinTohsaka), member(eager)]);
      b.gainSP(sp - 3, undefined);
      const seen: number[] = [];
      b.on('afterAttack', ({ unit, slot }) => { if (unit === mate && slot === 'skill') seen.push(b.sp); });
      turn(b, mate);
      // With the trigger used up the same turn is one Skill long.
      expect(seen).toEqual([left[0], left[2], left[3]]);
      expect(self.data.rintohsakaJointUsed).toBe(true);
      b.gainSP(sp - b.sp, undefined);
      seen.length = 0;
      turn(b, mate);
      expect(seen).toEqual([left[0]]);
    }
  });

  it('300% of the ATK of each', () => {
    const { b, self, mate } = setup([member(rinTohsaka), member(archer)]);
    b.gainSP(1, undefined);
    const n = b.log.length;
    turn(b, mate);
    const hits = hitsSince(b, n).filter((h) => h.label.includes('Freeform'));
    expect(hits).toHaveLength(9);
    expect(sum(mults(b, hits.slice(0, 4), mate))).toBeCloseTo(3);
    expect(sum(mults(b, hits.slice(4), self))).toBeCloseTo(3);
  });

  it('auto-play next to Archer: she leaves him the Skill Points until 3 are left or no more fit', () => {
    const slot = (sp: number) => {
      const { b, self } = setup([member(rinTohsaka), member(archer)]);
      b.gainSP(sp - 3, undefined);
      turn(b, self);
      return (b.log.filter((l) => l.type === 'action').at(-1) as { slot?: string }).slot;
    };
    expect([3, 4, 5].map(slot)).toEqual(['enhancedSkill', 'basic', 'enhancedSkill']);
  });
});

describe('Gilgamesh', () => {
  it('Interest: 1 per action of another ally, SPD +10% and CRIT DMG +25% (max 6); at 10 only the Skill, which clears it', () => {
    const { b, self, mate, foe } = setup([member(gilgamesh, { traces: only('a4') }), ally('x')]);
    const cd = b.getStat(self, 'critDmg');
    turn(b, self);
    expect(interestOf(self)).toBe(0);
    for (let i = 0; i < 9; i++) use(b, mate, 'basic', foe);
    expect([interestOf(self), isPiqued(self), b.getBuff(self, HAUTEUR)?.stacks]).toEqual([9, false, 6]);
    expect(b.total(self, 'spd')).toBeCloseTo(97 * 1.9);
    expect(b.getStat(self, 'critDmg') - cd).toBeCloseTo(1.5);
    use(b, mate, 'basic', foe);
    expect(isPiqued(self)).toBe(true);
    const sp = b.sp;
    turn(b, self);
    expect(b.log.filter((l) => l.type === 'action').at(-1)).toMatchObject({ slot: 'skill' });
    expect([interestOf(self), b.sp, isPiqued(self)]).toEqual([0, sp, true]);
    turn(b, self);
    expect(b.log.filter((l) => l.type === 'action').at(-1)).toMatchObject({ slot: 'skill' });
  });

  it("Skill: 280% / 140%, 30% DEF ignore for 3 turns; E1 also for teammates, ATK +60%, 40 more Energy; E2 +100% / +50%", () => {
    const { b, self, mate, foes } = setup([member(gilgamesh), ally('x')], line(3));
    let n = b.log.length;
    use(b, self, 'skill', foes[1]);
    expect(sum(mults(b, hitsSince(b, n), self))).toBeCloseTo(5.6);
    expect([b.getBuff(self, ACKNOWLEDGEMENT)?.remaining, stat(b, self, 'defIgnore'), stat(b, mate, 'defIgnore')]).toEqual([3, 0.3, 0]);
    const e = setup([member(gilgamesh, { eidolon: 2 }), ally('x')], line(3));
    n = e.b.log.length;
    const energy = e.self.energy;
    use(e.b, e.self, 'skill', e.foes[1]);
    expect(sum(mults(e.b, hitsSince(e.b, n), e.self))).toBeCloseTo(3.8 + 2 * 1.9);
    expect([stat(e.b, e.mate, 'defIgnore'), round(e.b.getStat(e.self, 'atkPct'))]).toEqual([0.3, 0.78]);
    expect(e.self.energy - energy).toBeCloseTo(70);
  });

  it("a teammate's Ultimate: King's Burden, 3 Interest with A2 and 30% of its Energy", () => {
    const { b, self, mate } = setup([member(gilgamesh, { traces: only('a2') }), ally('x')]);
    const energy = self.energy;
    paidUlt(b, mate);
    expect(interestOf(self)).toBe(3);
    expect(self.energy - energy).toBeCloseTo(30);
    expect(b.getBuff(self, BURDEN)?.remaining).toBe(3);
    paidUlt(b, mate);
    expect(self.energy - energy).toBeCloseTo(60);
    expect(stat(b, self, 'dmgBoost', ['ult'])).toBeCloseTo(0.4);
  });

  it("Argenti's big Ultimate gives 30% of 180", () => {
    const { b, self, mate } = setup([member(gilgamesh, { traces: only('a2') }), member(argenti)]);
    const energy = self.energy;
    paidUlt(b, mate);
    expect(self.energy - energy).toBeCloseTo(54);
  });

  it('Ultimate: 400% to all, 10 x 100%, 2 Interest (E2: 7); E6: 180% per random hit and Golden Rule used up', () => {
    const { b, self } = setup([member(gilgamesh, { traces: only('a2') })], line(2));
    const n = b.log.length;
    paidUlt(b, self);
    expect(sum(mults(b, hitsSince(b, n), self))).toBeCloseTo(18);
    expect(interestOf(self)).toBe(2);
    const e = setup([member(gilgamesh, { eidolon: 6, traces: only('a2') }), ally('x')]);
    expect(interestOf(e.self)).toBe(5);
    for (let i = 0; i < 4; i++) paidUlt(e.b, e.mate);
    expect(e.b.getBuff(e.self, GOLDEN_RULE)?.stacks).toBe(3);
    expect(stat(e.b, e.self, 'critDmg', ['ult']) - stat(e.b, e.self, 'critDmg')).toBeCloseTo(3);
    expect(stat(e.b, e.mate, 'resPen')).toBeCloseTo(0.2);
    const m = e.b.log.length;
    paidUlt(e.b, e.self);
    // Lv12: 440% + 10 x (110% + 80%).
    expect(sum(mults(e.b, hitsSince(e.b, m), e.self))).toBeCloseTo(4.4 + 19);
    expect(e.b.getBuff(e.self, GOLDEN_RULE)).toBeUndefined();
  });

  it('A6: ATK and CRIT DMG +20%, and 1% per point of Max Energy above 140, up to 100%', () => {
    const { b, self, mate } = setup([member(gilgamesh, { traces: only('a6') }), ally('x'), member(rinTohsaka)]);
    expect(b.getStat(mate, 'atkPct')).toBeCloseTo(0.2);
    expect(b.getStat(b.units[2]!, 'atkPct')).toBeCloseTo(0.18 + 0.4);
    expect(b.getStat(self, 'critDmg')).toBeCloseTo(0.5 + 1.2);
  });

  it('with Saber: the 8th attack launches both, then 3 Interest, 120 Energy and one Ultimate at 200% for her', () => {
    const { b, self, mate, foe, actions } = setup([member(gilgamesh), member(saber)], line(2));
    for (let i = 0; i < 7; i++) use(b, i % 2 ? self : mate, 'basic', foe);
    expect(self.data[TALLY]).toBe(7);
    mate.energy = 0;
    const [interest, energy, n] = [interestOf(self), self.energy, b.log.length];
    actions.length = 0;
    use(b, self, 'basic', foe);
    expect(actions).toHaveLength(2);
    const joint = hitsSince(b, n).filter((h) => h.label.includes('Permission'));
    expect(sum(mults(b, joint.slice(0, 2), mate))).toBeCloseTo(12);
    expect(sum(mults(b, joint.slice(2), self))).toBeCloseTo(8);
    expect([self.data[TALLY], interestOf(self) - interest, mate.energy]).toEqual([0, 3, 120]);
    expect(self.energy - energy).toBeCloseTo(30);
    const m = b.log.length;
    use(b, mate, 'ult');
    expect(hitsSince(b, m).every((h) => Math.abs((h.breakdown.finalMult ?? 1) - 2) < 1e-9)).toBe(true);
    expect(b.getBuff(mate, SABER_ULT)).toBeUndefined();
  });

  it('without Saber nothing is launched; Technique: 200% to all, 3 Interest, no Toughness', () => {
    const { b, self, foe, actions } = setup([member(gilgamesh, { technique: true })], [{ id: 'e', def: sleepy({ weaknesses: ['lightning'], toughness: 60 }) }]);
    expect(interestOf(self)).toBe(3);
    expect(foe.toughness).toBe(60);
    expect(mults(b, hitsSince(b, 0), self)).toEqual([2]);
    for (let i = 0; i < 9; i++) use(b, self, 'basic', foe);
    expect(actions).toHaveLength(9);
  });
});

describe('light cones and planar sets', () => {
  it('A Star That Lights the Night: 6 Energy and a Sail per Assist Skill, teammates\' too; Ultimate DMG only at 3', () => {
    const { b, self, mate } = setup([withLc(member(himekoNova), aStarThatLightsTheNight), ally('welt')]);
    expect(stat(b, self, 'defIgnore')).toBeCloseTo(0.32);
    const energy = self.energy;
    for (const n of [1, 2, 3]) {
      self.resources[ASSIST_USES] = 1;
      turn(b, mate);
      expect(b.getBuff(self, SAIL)?.stacks).toBe(n);
      expect(stat(b, self, 'dmgBoost', ['skill'], 'assistSkill')).toBeCloseTo(0.2 * n);
      expect(stat(b, self, 'dmgBoost', ['skill'])).toBeCloseTo(0);
      expect(stat(b, self, 'dmgBoost', ['ult'])).toBeCloseTo(n === 3 ? 0.6 : 0);
    }
    expect(self.energy - energy).toBeCloseTo(Math.min(75, 3 * 24));
  });

  it('Flickering Stars: 4 Skill Points in one turn of one character; the highest DEF ignore counts once', () => {
    const { b, self, mate, units } = setup([withLc(member(rinTohsaka, { traces: only('a2') }), flickeringStars), withLc({ ...ally('x', 'erudition') }, flickeringStars, 5), member(archer)]);
    b.gainSP(9, undefined); // 7
    b.gainSP(-4, mate); // nobody's turn
    expect(b.getBuff(self, RADIANT_CROWN)).toBeUndefined();
    b.gainSP(9, undefined);
    const n = b.log.length;
    turn(b, self); // converts 5
    expect(b.getBuff(self, RADIANT_CROWN)?.remaining).toBe(3);
    expect(stat(b, self, 'dmgBoost', ['skill']) - stat(b, self, 'dmgBoost')).toBeCloseTo(0.72);
    for (const u of units) expect(stat(b, u, 'defIgnore')).toBeCloseTo(0.36);
    expect(hitsSince(b, n)[0]!.breakdown.dmgBoostMult).toBeGreaterThan(1.7);
  });

  it('I Am As You Behold: +72% Ultimate DMG for 360 Energy, CRIT DMG +24% for all from the start', () => {
    const { b, self, mate } = setup([withLc(member(gilgamesh), iAmAsYouBehold), ally('x')]);
    expect(b.getStat(mate, 'critDmg')).toBeCloseTo(0.74);
    expect(b.getStat(self, 'energyRegen')).toBeCloseTo(0.1);
    const n = b.log.length;
    paidUlt(b, self);
    expect(hitsSince(b, n)[0]!.breakdown.dmgBoostMult).toBeCloseTo(1 + 0.08 + 0.72);
    expect(stat(b, self, 'dmgBoost', ['ult'])).toBeCloseTo(0);
  });

  it('Fallen Star Anchorage needs a second Trailblaze Companion, Cosmic Life Sciences Institute more than 200 Max Energy', () => {
    const nova = () => withSet(member(himekoNova), fallenStarAnchorage);
    expect(setup([nova(), ally('welt')]).self.buffs.some((x) => x.def.id === ANCHORAGE)).toBe(true);
    expect(setup([nova(), ally('x')]).self.buffs.some((x) => x.def.id === ANCHORAGE)).toBe(false);
    const gil = setup([withSet(member(gilgamesh), cosmicLifeSciencesInstitute)]);
    expect(stat(gil.b, gil.self, 'dmgBoost')).toBeCloseTo(0.32);
    expect(setup([withSet(member(rinTohsaka), cosmicLifeSciencesInstitute)]).self.buffs.some((x) => x.def.id === LIFE_SCIENCES)).toBe(false);
  });
});
