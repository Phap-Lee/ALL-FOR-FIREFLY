/**
 * A joint attack is two attacks inside ONE action (lee 2026-12-22): the memomaster's, then the memosprite's.
 * "After an ally attacks" effects fire twice; single-unit buffs, "uses a Basic ATK / Skill / Ultimate" effects and
 * "takes action" effects fire once. Tested with Aglaea's Enhanced Basic ATK (Aglaea, then Garmentmaker).
 */
import { describe, expect, it } from 'vitest';
import type { AttackInfo, BattleEvents, CharacterBuild, CharacterKit, DamageLogEntry, EnemyDef, UnitState } from '../../core/types';
import { Battle } from '../../engine/battle';
import type { TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild } from '../../engine/fixtures';
import { acheron } from '../characters/acheron';
import { aglaea } from '../characters/aglaea';
import { archer, chargeOf, FOLLOW_UP as ARCHER_FUA } from '../characters/archer';
import { blackswan } from '../characters/blackswan';
import { castorice } from '../characters/castorice';
import { cipher, FOLLOW_UP as CIPHER_FUA } from '../characters/cipher';
import { drratio } from '../characters/drratio';
import { feixiao } from '../characters/feixiao';
import { fugue } from '../characters/fugue';
import { hanya } from '../characters/hanya';
import { hyacine } from '../characters/hyacine';
import { jade, jadeCharge } from '../characters/jade';
import { kafka } from '../characters/kafka';
import { march7thHunt } from '../characters/march7th-hunt';
import { moze } from '../characters/moze';
import { robin } from '../characters/robin';
import { seele } from '../characters/seele';
import { silverWolf } from '../characters/silverwolf';
import { interpretation, theHerta } from '../characters/theherta';
import { tingyun } from '../characters/tingyun';
import { topaz } from '../characters/topaz';
import { trailblazerRemembrance } from '../characters/trailblazer-remembrance';
import { tribbie } from '../characters/tribbie';
import { welt } from '../characters/welt';
import { xueyi } from '../characters/xueyi';
import { yukong } from '../characters/yukong';

const member = (kit: CharacterKit, extra: Partial<CharacterBuild> = {}): TeamMemberInput => ({
  kit: { ...kit, policy: { chooseAction: () => ({ slot: 'basic' }), wantsUlt: () => false } },
  build: { ...simpleBuild(kit.id), technique: false, ...extra },
});
const sleepy = (o: Partial<EnemyDef> = {}) => dummyEnemy({ id: 'dummy', rank: 'elite', baseStats: { hp: 1e9, atk: 500, spd: 1 }, ...o });
type Internals = {
  resolveQueue(): void;
  performAbility(u: UnitState, slot: string, t: UnitState | undefined, kind: string): void;
};
const internals = (b: Battle) => b as unknown as Internals;
const use = (b: Battle, u: UnitState, slot: string, target?: UnitState, kind = slot === 'ult' ? 'ult' : 'turn') => {
  internals(b).performAbility(u, slot, target, kind);
  internals(b).resolveQueue();
};
const damage = (b: Battle, label: string) => b.log.filter((e): e is DamageLogEntry => e.type === 'damage' && e.label.includes(label));
/** How much `read` grows while `fn` runs. */
const change = (read: () => number, fn: () => void) => {
  const before = read();
  fn();
  return read() - before;
};

/** `kit` + Aglaea in Supreme Stance with Garmentmaker; `joint` = her joint attack on the first enemy. */
function stance(kit: CharacterKit, o: { extra?: Partial<CharacterBuild>; aglaeaBuild?: Partial<CharacterBuild>; enemies?: number; def?: Partial<EnemyDef> } = {}) {
  const team = [member(kit, o.extra), member(aglaea, o.aglaeaBuild)];
  const b = new Battle({ maxAv: 1000 });
  const [me, ag] = team.map((m) => b.addCharacter(m)) as [UnitState, UnitState];
  const foes = Array.from({ length: o.enemies ?? 1 }, (_, i) => b.addEnemy({ def: sleepy(o.def), id: `e${i}` }));
  b.start(team);
  use(b, ag, 'skill');
  use(b, ag, 'ult');
  const gm = b.memospriteOf(ag)!;
  me.energy = 0;
  ag.energy = 0;
  return { b, me, ag, gm, foes, joint: () => use(b, ag, 'enhancedBasic', foes[0]!) };
}

describe('Joint attack: two attacks inside one action', () => {
  it('events: one action, two attacks with their own attacker and hits', () => {
    const { b, ag, gm, joint } = stance(robin, { enemies: 3 });
    const seen: string[] = [];
    const attacks: AttackInfo[] = [];
    for (const name of ['beforeAction', 'beforeAttack', 'afterAttack', 'afterAction'] as const) {
      b.on(name, (info: BattleEvents[typeof name]) => seen.push(`${name}:${info.unit.name}`));
    }
    b.on('afterAttack', (info) => attacks.push(info));
    const records = b.events.length;
    joint();
    expect(seen).toEqual(['beforeAction:Aglaea', 'beforeAttack:Aglaea', 'afterAttack:Aglaea', 'beforeAttack:Garmentmaker', 'afterAttack:Garmentmaker', 'afterAction:Aglaea']);
    const [first, second] = attacks as [AttackInfo, AttackInfo];
    expect(new Set(first.hits.map((h) => h.request.source))).toEqual(new Set([ag]));
    expect(new Set(second.hits.map((h) => h.request.source))).toEqual(new Set([gm]));
    expect([first.slot, second.slot]).toEqual(['enhancedBasic', undefined]);
    expect(second.tags).toContain('basic');
    // Still one entry on the timeline, with the damage of both.
    expect(b.events.length).toBe(records + 1);
    const total = [...first.hits, ...second.hits].reduce((s, h) => s + h.damage, 0);
    expect(b.events.at(-1)!.damage).toBeCloseTo(total);
  });

  it('no second attack when the first half leaves nobody to hit', () => {
    const { b, ag, foes, joint } = stance(robin);
    foes[0]!.hp = 1;
    const attackers: UnitState[] = [];
    b.on('afterAttack', ({ unit }) => attackers.push(unit));
    joint();
    expect(attackers).toEqual([ag]);
  });

  it.each([
    ['Castorice + Netherwing', castorice, 'ult', 'enhancedSkill'],
    ['Trailblazer + Mem', trailblazerRemembrance, 'skill', 'enhancedBasic'],
  ] as const)('%s: their joint attacks work the same way', (_name, kit, summon, slot) => {
    const { b, me, foes } = stance(kit, { enemies: 2 });
    use(b, me, summon);
    b.addBuff(me, { id: 'tb-remembrance.epic', name: 'Epic', kind: 'buff' }, { source: me });
    const attackers: UnitState[] = [];
    b.on('afterAttack', ({ unit }) => attackers.push(unit));
    use(b, me, slot, foes[0]);
    expect(attackers).toEqual([me, b.memospriteOf(me)]);
  });
});

describe('Joint attack: "after an ally attacks" fires twice', () => {
  it('Robin: Energy twice and Concerto DMG twice', () => {
    const { b, me, joint } = stance(robin);
    expect(change(() => me.energy, joint)).toBeCloseTo(4);
    use(b, me, 'ult');
    expect(change(() => damage(b, 'Concerto').length, joint)).toBe(2);
  });

  it('The Herta: A2 Energy (3 per enemy hit) and Interpretation twice, A4 stack twice', () => {
    const { me, foes, joint } = stance(theHerta, { enemies: 3 });
    for (const f of foes) f.buffs.find((x) => x.def.id === 'theherta.interpretation')!.stacks = 1;
    expect(change(() => me.energy, joint)).toBeCloseTo(18);
    // The Blast on the first enemy hits 2 of the 3: +1 on both and A4's +1, per half.
    expect(foes.reduce((s, f) => s + interpretation(f), 0)).toBe(3 + 2 * (2 + 1));
  });

  it('Feixiao: two attacks, so one full Flying Aureus', () => {
    const { me, joint } = stance(feixiao);
    expect(change(() => (me.resources['flyingAureus'] ?? 0) + Number(me.data.attackCount ?? 0) / 2, joint)).toBeCloseTo(1);
  });

  it('Topaz: in her Ultimate Numby advances twice', () => {
    const { b, me, joint } = stance(topaz);
    use(b, me, 'ult');
    let advances = 0;
    const real = b.advanceAction.bind(b);
    b.advanceAction = (u, amount, source) => {
      if (u.kind === 'summon' && u.name === 'Numby') advances += 1;
      real(u, amount, source);
    };
    joint();
    expect(advances).toBe(2);
  });

  it('Moze: Prey takes 2 Additional DMG and loses 2 Charge', () => {
    const { b, me, foes, joint } = stance(moze);
    use(b, me, 'skill', foes[0]);
    me.data.mozeChargeTally = 0; // no Follow-up of his own in between
    expect(change(() => damage(b, 'Cascading Featherblade (Additional DMG)').length, joint)).toBe(2);
  });

  it('Tribbie: Zone DMG and A6 Energy on both halves; E1 deals 24% of each half', () => {
    const { b, me, ag, gm, joint } = stance(tribbie, { extra: { eidolon: 1 }, enemies: 3 });
    use(b, me, 'ult');
    me.energy = 0;
    const from = b.log.length;
    joint();
    expect(me.energy).toBeCloseTo(2 * 1.5 * 2);
    const hits = b.log.slice(from).filter((e): e is DamageLogEntry => e.type === 'damage');
    expect(hits.filter((h) => h.label.includes('Tribbie Zone'))).toHaveLength(4);
    const isTrue = (h: DamageLogEntry) => h.label.includes('Rite of Sugar Scoop');
    const firstTrue = hits.findIndex(isTrue);
    const secondHalf = hits.findIndex((h) => h.label.startsWith('Garmentmaker'));
    expect(firstTrue).toBeGreaterThan(-1);
    expect(firstTrue).toBeLessThan(secondHalf); // the first half is settled before Garmentmaker attacks
    const sum = (list: DamageLogEntry[]) => list.reduce((s, h) => s + h.damage, 0);
    for (const [half, attacker] of [[hits.slice(0, secondHalf), ag], [hits.slice(secondHalf), gm]] as const) {
      expect(sum(half.filter(isTrue))).toBeCloseTo(0.24 * sum(half.filter((h) => !isTrue(h))));
      expect(half.filter(isTrue).every((h) => h.sourceUnitId === attacker.id)).toBe(true);
    }
  });

  it('Hyacine E1: each half heals its own attacker', () => {
    const { b, me, ag, gm, joint } = stance(hyacine, { extra: { eidolon: 1 } });
    use(b, me, 'ult');
    const healed: UnitState[] = [];
    b.on('healed', ({ target, label }) => { if (label.includes('Cradle')) healed.push(target); });
    joint();
    expect(healed).toEqual([ag, gm]);
  });

  it('Cipher: E4 twice, her once-per-turn Follow-up once', () => {
    const { b, joint } = stance(cipher, { extra: { eidolon: 4 } });
    const e4 = () => damage(b, 'The Jig Is Up').length;
    const fua = () => b.events.filter((e) => e.label === CIPHER_FUA).length;
    const before = fua();
    const own = change(e4, joint);
    expect(fua() - before).toBe(1);
    expect(own).toBe(2 + 1); // both halves, and her own Follow-up
  });

  it("Archer: Mind's Eye queues once per half with 2 Charge, once with 1", () => {
    const { b, me, joint } = stance(archer);
    const fua = () => b.events.filter((e) => e.label === ARCHER_FUA).length;
    me.resources['charge'] = 3;
    expect(change(fua, joint)).toBe(2);
    expect(chargeOf(me)).toBe(1);
    expect(change(fua, joint)).toBe(1);
  });

  it('Kafka and Dr. Ratio: a Follow-up per half', () => {
    const k = stance(kafka);
    expect(change(() => k.b.events.filter((e) => e.label === 'Kafka Gentle but Cruel').length, k.joint)).toBe(2);
    const r = stance(drratio);
    use(r.b, r.me, 'ult', r.foes[0]);
    expect(change(() => r.b.events.filter((e) => e.actorId === r.me.id && e.action === 'followup').length, r.joint)).toBe(2);
  });

  it('Silver Wolf E2, Black Swan E6 and Xueyi also count both halves', () => {
    const sw = stance(silverWolf, { extra: { eidolon: 2 } });
    let bugs = 0;
    sw.b.on('buffApplied', ({ buff }) => { if (buff.sourceId === sw.me.id && buff.def.kind === 'debuff') bugs += 1; });
    sw.joint();
    expect(bugs).toBe(2);
    const bs = stance(blackswan, { extra: { eidolon: 6, relicStats: { effectHitRate: 5 } } });
    const arcana = () => bs.foes[0]!.buffs.find((x) => x.def.id.includes('arcana'))?.stacks ?? 0;
    expect(change(arcana, bs.joint)).toBeGreaterThanOrEqual(2);
    const xy = stance(xueyi, { def: { weaknesses: ['lightning'], toughness: 1000 } });
    expect(change(() => xy.me.buffs.find((x) => x.def.id === 'xueyi.karma')?.stacks ?? 0, xy.joint)).toBe(2);
  });

  it('Welt A2: Aglaea and Garmentmaker each get their own stack', () => {
    const { b, me, ag, gm, joint } = stance(welt);
    use(b, me, 'ult');
    joint();
    const stacks = (u: UnitState) => u.buffs.find((x) => x.def.id === 'welt.a2')?.stacks ?? 0;
    expect([stacks(ag), stacks(gm)]).toEqual([1, 1]);
  });

  it('Super Break: one per half, each from its own attacker', () => {
    const { b, ag, gm, foes, joint } = stance(fugue, { def: { weaknesses: ['lightning'], toughness: 10 } });
    foes[0]!.toughness = 0;
    foes[0]!.broken = true;
    foes[0]!.extraToughness = undefined;
    const from = b.log.length;
    joint();
    const sb = b.log.slice(from).filter((e): e is DamageLogEntry => e.type === 'damage' && e.label.includes('Talent Super Break'));
    expect(sb.map((h) => h.sourceUnitId)).toEqual([ag.id, gm.id]);
  });

  it('Seele E6: the mark deals its True DMG after each half', () => {
    const { b, me, foes, joint } = stance(seele, { extra: { eidolon: 6 } });
    use(b, me, 'ult', foes[0]);
    expect(change(() => damage(b, 'Seele E6 True DMG').length, joint)).toBe(2);
  });
});

describe('Joint attack: once per action', () => {
  it('Jade, Tingyun and March 7th (The Hunt): a buff on Aglaea follows only her half', () => {
    const j = stance(jade);
    use(j.b, j.me, 'skill', j.ag);
    const charge = jadeCharge(j.me);
    expect(change(() => damage(j.b, 'Acquisition Surety').length, j.joint)).toBe(1);
    expect(jadeCharge(j.me) - charge).toBe(1);
    const t = stance(tingyun);
    use(t.b, t.me, 'skill', t.ag);
    expect(change(() => damage(t.b, 'Benediction').length, t.joint)).toBe(1);
    const m = stance(march7thHunt);
    use(m.b, m.me, 'skill', m.ag);
    expect(change(() => Number(m.me.data.m7hCharge), m.joint)).toBe(1);
  });

  it("Fugue: Foxian Prayer's DEF Reduction rolls for Aglaea's half only, for both at E6", () => {
    for (const [eidolon, times] of [[0, 1], [6, 2]] as const) {
      const { b, me, ag, joint } = stance(fugue, { extra: { eidolon, relicStats: { effectHitRate: 5 } } });
      use(b, me, 'skill', ag);
      let rolls = 0;
      b.on('buffApplied', ({ buff }) => { if (buff.def.name.startsWith('DEF Reduction')) rolls += 1; });
      joint();
      expect(rolls).toBe(times);
    }
  });

  it('Hanya: Burden counts one Basic ATK', () => {
    const { b, me, foes, joint } = stance(hanya);
    use(b, me, 'skill', foes[0]);
    const burden = () => foes[0]!.buffs.find((x) => x.def.id.toLowerCase().includes('burden'))!.data;
    burden().uses = 0;
    joint();
    expect(burden().uses).toBe(1);
  });

  it('Aglaea: the action gives its 20 Energy once and no Skill Point, E1 pays 20 per half', () => {
    const e0 = stance(robin);
    const sp = e0.b.sp;
    expect(change(() => e0.ag.energy, e0.joint)).toBeCloseTo(20);
    expect(e0.b.sp).toBe(sp);
    const e1 = stance(robin, { aglaeaBuild: { eidolon: 1 } });
    expect(change(() => e1.ag.energy, e1.joint)).toBeCloseTo(60);
  });

  it('Yukong A6 pays 2 Energy for the action, and the memosprite ticks no buff', () => {
    const { b, me, gm, joint } = stance(yukong);
    use(b, me, 'skill');
    b.addBuff(gm, { id: 'mark', name: 'mark', kind: 'buff', duration: 2 }, { source: gm });
    expect(change(() => me.energy, joint)).toBeCloseTo(2);
    expect(gm.buffs.find((x) => x.def.id === 'mark')!.remaining).toBe(2);
  });

  it('Acheron: debuffs in both halves give 1 Slashed Dream', () => {
    const { b, me, foes, joint } = stance(acheron);
    b.on('beforeAttack', ({ unit }) => b.addBuff(foes[0]!, { id: `d.${unit.id}`, name: 'd', kind: 'debuff', duration: 3 }, { source: unit }));
    const dream = () => me.energy + (me.resources['slashedDream'] ?? 0);
    expect(change(dream, joint)).toBe(1);
  });
});
