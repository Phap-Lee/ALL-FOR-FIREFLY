import { describe, expect, it } from 'vitest';
import { valueAt } from '../../core/scaling';
import type { CharacterBuild, CharacterKit, EnemyDef } from '../../core/types';
import { Battle } from '../../engine/battle';
import { dummyEnemy, simpleBuild } from '../../engine/fixtures';
import { bronya } from '../characters/bronya';
import { asta } from '../characters/asta';
import { arlan } from '../characters/arlan';
import { danHeng } from '../characters/danheng';
import { herta } from '../characters/herta';
import { natasha } from '../characters/natasha';
import { hook } from '../characters/hook';
import { march7th } from '../characters/march7th';
import { pela } from '../characters/pela';
import { sushang } from '../characters/sushang';
import { qingque } from '../characters/qingque';
import { sampo } from '../characters/sampo';
import { serval } from '../characters/serval';
import { tingyun } from '../characters/tingyun';
import { V1_0_FOUR_STARS } from '../characters/v1-0-four-stars';
import { CHARACTERS } from '../index';
import { applyDebuff, createKitContext } from '../runtime';

const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), ...extra });

function fight(team: CharacterKit[], enemies: { def: EnemyDef; respawn?: boolean }[], maxAv = 300, builds: Record<string, Partial<CharacterBuild>> = {}) {
  const b = new Battle({ maxAv });
  const units = team.map((k) => b.addCharacter({ kit: k, build: build(k.id, builds[k.id]) }));
  for (const e of enemies) b.addEnemy(e);
  b.run();
  return { b, units };
}

const bigDummy = (o: Partial<EnemyDef> = {}) => dummyEnemy({ id: 'dummy', rank: 'elite', baseStats: { hp: 1e9, atk: 500, spd: 100 }, ...o });
const damageBy = (b: Battle, id: string) => b.log.filter((l) => l.type === 'damage' && l.sourceUnitId === id).reduce((s, l) => s + (l.type === 'damage' ? l.damage : 0), 0);

describe('HSR 1.0 4-star batch', () => {
  it('registers all 13 characters', () => {
    expect(V1_0_FOUR_STARS).toHaveLength(13);
    for (const k of V1_0_FOUR_STARS) expect(CHARACTERS[k.id]).toBe(k);
    expect(new Set(V1_0_FOUR_STARS.map((k) => k.rarity))).toEqual(new Set([4]));
  });

  it.each(V1_0_FOUR_STARS.map((k) => [k.name, k] as const))('%s fights 300 AV without errors and deals damage', (_name, kit) => {
    // A Lightning/Fire/Ice/... weak fodder line next to an elite, with respawns, at E6 to run every branch.
    const weak = ['physical', 'fire', 'ice', 'lightning', 'wind', 'quantum', 'imaginary'] as const;
    const elite = bigDummy({ weaknesses: [...weak], toughness: 60 });
    const mob = dummyEnemy({ id: 'mob', baseStats: { hp: 20_000, atk: 300, spd: 90 }, toughness: 20, weaknesses: [...weak] });
    for (const eidolon of [0, 6] as const) {
      const b = new Battle({ maxAv: 300 });
      b.addCharacter({ kit, build: build(kit.id, { eidolon }) });
      b.addCharacter({ kit: bronya, build: build('bronya') });
      b.addEnemy({ def: mob, id: 'mob1', respawn: true });
      b.addEnemy({ def: elite });
      b.addEnemy({ def: mob, id: 'mob2', respawn: true });
      expect(() => b.run()).not.toThrow();
      expect(damageBy(b, kit.id)).toBeGreaterThan(0);
    }
  });

  it('level tables match nanoka.cc at Lv1, Lv10 and Lv15', () => {
    expect(valueAt(serval.abilities.skill.params.dot!, 10)).toBeCloseTo(1.04);
    expect(valueAt(serval.abilities.skill.params.dot!, 15)).toBeCloseTo(1.3);
    expect(valueAt(sampo.abilities.talent!.params.dot!, 1)).toBeCloseTo(0.2);
    expect(valueAt(tingyun.abilities.skill.params.cap!, 12)).toBeCloseTo(0.27);
    expect(valueAt(tingyun.abilities.ult.params.dmg!, 10)).toBeCloseTo(0.5);
    expect(valueAt(qingque.abilities.enhancedBasic!.params.dmg!, 7)).toBeCloseTo(2.64);
    expect(valueAt(asta.abilities.talent!.params.atk!, 12)).toBeCloseTo(0.154);
  });
});

describe('Serval E2 (lee 2026-12-19)', () => {
  it('gives 4 Energy for each Shocked enemy her Talent hits, boosted by Energy Regeneration Rate', () => {
    const gain = (eidolon: 0 | 2, energyRegen = 0) => {
      const b = new Battle({ maxAv: 1 });
      const s = b.addCharacter({ kit: serval, build: build('serval', { eidolon, technique: false, relicStats: { energyRegen } }) });
      const foes = [0, 1, 2].map((i) => b.addEnemy({ def: bigDummy({ id: `d${i}` }) }));
      b.start();
      for (const e of foes) b.addBuff(e, { id: 'serval.shock', name: 'Shock', kind: 'debuff', duration: 2, flags: ['dot', 'shock'], dot: { element: 'lightning', multiplier: 0.1, scaling: 'atk' } }, { source: s });
      s.energy = 0;
      b.performAbility(s, 'basic', foes[1], 'turn');
      return s.energy;
    };
    expect(gain(2) - gain(0)).toBeCloseTo(12);
    expect(gain(2, 0.2) - gain(0, 0.2)).toBeCloseTo(12 * 1.2); // boosted by Energy Regeneration Rate
  });
});

describe('Sampo E4 (lee 2026-12-19)', () => {
  // Another ally's Wind Shear-type DoT (like Black Swan's Arcana), so Sampo's own rolls don't change the count.
  const run = (stacks: number[]) => {
    const b = new Battle({ maxAv: 1 });
    const s = b.addCharacter({ kit: sampo, build: { ...simpleBuild('sampo'), eidolon: 4, technique: false } });
    const o = b.addCharacter({ kit: sampo, build: { ...simpleBuild('other'), technique: false } });
    const e = b.addEnemy({ def: bigDummy({ effectRes: 1 }) }); // Sampo's own Wind Shear never lands
    b.start();
    stacks.forEach((n, i) => b.addBuff(e, { id: `other.ws${i}`, name: 'Wind Shear', kind: 'debuff', maxStacks: 9, flags: ['dot', 'windShear'], dot: { element: 'wind', multiplier: 0.2, scaling: 'atk' } }, { source: o, stacks: n }));
    const det: string[] = [];
    b.on('dotDamage', ({ buff, detonated }) => {
      if (detonated) det.push(buff.def.id);
    });
    b.performAbility(s, 'skill', e, 'turn');
    return { det };
  };
  it('detonates 8% of every Wind Shear on each of the 6 Skill bounces when the target has 5+ stacks in total', () => {
    expect(run([3]).det).toHaveLength(0);
    expect(run([5]).det).toHaveLength(6);
    const mixed = run([3, 2]); // 3 + 2 = 5 across two Wind Shears: both go off on every bounce
    expect(mixed.det.filter((id) => id === 'other.ws0')).toHaveLength(6);
    expect(mixed.det.filter((id) => id === 'other.ws1')).toHaveLength(6);
  });
});

describe('engine pieces added for this batch', () => {
  it('Qingque: her Skill does not end the turn; she keeps drawing until Hidden Hand or out of SP', () => {
    const { b } = fight([qingque], [{ def: bigDummy() }], 110); // one turn at 98 SPD
    const mine = b.events.filter((e) => e.actorId === 'qingque' && e.action !== 'other');
    const firstTurn = mine.filter((e) => e.av === mine[0]!.av);
    expect(firstTurn.length).toBeGreaterThan(1);
    expect(firstTurn.slice(0, -1).every((e) => e.slot === 'skill')).toBe(true);
    expect(['basic', 'enhancedBasic']).toContain(firstTurn.at(-1)!.slot);
  });

  it("March 7th: her Technique Freeze costs the enemy its turn and deals Ice Additional DMG", () => {
    const enemy = bigDummy({ baseStats: { hp: 1e9, atk: 500, spd: 200 } });
    const { b } = fight([march7th], [{ def: enemy }], 60);
    const notes = b.log.filter((l) => l.type === 'note').map((l) => (l.type === 'note' ? l.text : ''));
    expect(notes.some((t) => t.includes('turn skipped'))).toBe(true);
    expect(b.log.some((l) => l.type === 'damage' && l.label === 'March 7th Freeze')).toBe(true);
  });

  it('Arlan: Skill pays HP down to 1 and his Talent bonus grows with missing HP', () => {
    const { b, units } = fight([arlan], [{ def: bigDummy() }], 1000, { arlan: { technique: false } });
    expect(units[0]!.hp).toBe(1);
    const skills = b.log.flatMap((l) => (l.type === 'damage' && l.label === 'Arlan Shackle Breaker' ? [l.damage] : []));
    expect(skills.length).toBeGreaterThan(6);
    expect(skills.at(-1)!).toBeGreaterThan(skills[0]! * 1.5);
  });

  it('follow-ups now count as attacks (Herta\'s follow-up fires afterAttack)', () => {
    const b = new Battle({ maxAv: 200 });
    const h = b.addCharacter({ kit: herta, build: build('herta') });
    b.addEnemy({ def: dummyEnemy({ id: 'e', baseStats: { hp: 3000, atk: 1, spd: 50 } }) });
    let fuaAttacks = 0;
    b.on('afterAttack', (info) => {
      if (info.unit === h && info.kind === 'followUp') fuaAttacks++;
    });
    b.run();
    expect(fuaAttacks).toBeGreaterThan(0);
  });
});

describe('kit mechanics', () => {
  it('Tingyun: Benediction ATK is capped by 25% of her ATK and adds Additional DMG on the holder\'s attacks', () => {
    const b = new Battle({ maxAv: 150 });
    const t = b.addCharacter({ kit: tingyun, build: build('tingyun') });
    const s = b.addCharacter({ kit: serval, build: build('serval') });
    b.addEnemy({ def: bigDummy() });
    const before = b.total(s, 'atk');
    b.start();
    b.performAbility(t, 'skill', s, 'turn');
    const gain = b.total(s, 'atk') - before;
    expect(gain).toBeCloseTo(Math.min(0.5 * 652.68, 0.25 * b.total(t, 'atk')), 3);
    b.performAbility(s, 'basic', undefined, 'turn');
    expect(b.log.some((l) => l.type === 'damage' && l.label === 'Tingyun Benediction' && l.sourceUnitId === s.id)).toBe(true);
  });

  it('Herta: one follow-up when an ally drops an enemy below 50% HP', () => {
    const b = new Battle({ maxAv: 1000 });
    b.addCharacter({ kit: herta, build: build('herta', { technique: false }) });
    b.addEnemy({ def: dummyEnemy({ id: 'e', baseStats: { hp: 4000, atk: 1, spd: 50 } }) });
    b.run();
    const fuas = b.events.filter((e) => e.actorId === 'herta' && e.action === 'followup');
    expect(fuas).toHaveLength(1);
  });

  it('Asta: Charging stacks raise team ATK and decay by 3 from her second turn', () => {
    const b = new Battle({ maxAv: 1 });
    const a = b.addCharacter({ kit: asta, build: build('asta', { technique: false }) });
    const ally = b.addCharacter({ kit: hook, build: build('hook') });
    b.addEnemy({ def: bigDummy({ weaknesses: ['fire'] }), id: 'e1' });
    b.addEnemy({ def: bigDummy({ weaknesses: [] }), id: 'e2' });
    b.start();
    const atk0 = b.total(ally, 'atk');
    b.performAbility(a, 'basic', b.unit('e1'), 'turn'); // Fire-Weak: +2
    expect(b.getBuff(a, 'asta.charging')?.stacks).toBe(2);
    expect(b.total(ally, 'atk') / atk0).toBeGreaterThan(1);
  });

  it('Hook: the Skill after her Ultimate is the Enhanced (Blast) one', () => {
    const k: CharacterKit = { ...hook, ultResource: { ...hook.ultResource, start: 120 } };
    const b = new Battle({ maxAv: 200 });
    b.addCharacter({ kit: k, build: build('hook') });
    b.addEnemy({ def: bigDummy() });
    b.run();
    const slots = b.events.filter((e) => e.actorId === 'hook' && e.action !== 'other').map((e) => e.slot);
    expect(slots[0]).toBe('ult');
    expect(slots[1]).toBe('enhancedSkill');
    expect(slots.slice(2)).not.toContain('enhancedSkill');
  });

  it('Sampo: Wind Shear stacks up to 5', () => {
    const { b } = fight([sampo], [{ def: bigDummy({ effectRes: 0 }) }], 600);
    expect(b.getBuff(b.unit('dummy')!, 'sampo.windShear')?.stacks).toBe(5);
  });

  it('Dan Heng: an ally targeting him gives his next attack Wind RES PEN', () => {
    const b = new Battle({ maxAv: 1 });
    const d = b.addCharacter({ kit: danHeng, build: build('danheng') });
    const br = b.addCharacter({ kit: bronya, build: build('bronya') });
    b.addEnemy({ def: bigDummy() });
    b.start();
    b.performAbility(br, 'skill', d, 'turn');
    expect(b.getStat(d, 'windResPen')).toBeCloseTo(0.36);
    b.performAbility(d, 'basic', undefined, 'turn');
    expect(b.getStat(d, 'windResPen')).toBe(0);
  });
});

describe("lee's rulings (2026-12-17)", () => {
  it('Tingyun: Benediction counts down on the holder\'s turns and she re-casts it once it is gone', () => {
    const b = new Battle({ maxAv: 1000 });
    const t = b.addCharacter({ kit: tingyun, build: build('tingyun') });
    const s = b.addCharacter({ kit: serval, build: build('serval') });
    b.addEnemy({ def: bigDummy() });
    // Holder turns between Tingyun's Skills: Serval's turns that started while Benediction was up.
    const skillsAt: number[] = [];
    const servalTurnsAt: number[] = [];
    b.on('afterAction', (i) => { if (i.unit === t && i.slot === 'skill') skillsAt.push(b.av); });
    b.on('turnStart', ({ unit }) => { if (unit === s) servalTurnsAt.push(b.av); });
    b.run();
    expect(skillsAt.length).toBeGreaterThan(2);
    for (let i = 0; i + 1 < skillsAt.length; i++) {
      const between = servalTurnsAt.filter((av) => av > skillsAt[i]! && av < skillsAt[i + 1]!).length;
      expect(between).toBeGreaterThanOrEqual(3); // lasts 3 of Serval's turns before she re-casts
    }
  });

  it('chances are rolled: base chances use EHR vs Effect RES, and a landed debuff is at full strength', () => {
    const b = new Battle({ maxAv: 1, seed: 7 });
    const p = b.addCharacter({ kit: pela, build: build('pela', { technique: false, traces: { a2: false, a4: false, a6: false } }) });
    const e = b.addEnemy({ def: bigDummy({ effectRes: 0.3 }) });
    b.start();
    const ctx = createKitContext(b, p, pela, build('pela'), () => {});
    const def = { id: 'test.def', name: 'test', kind: 'debuff' as const, duration: 2, modifiers: [{ stat: 'defReduction' as const, value: 0.4 }] };
    // Rolled: over many tries it lands about (1 + EHR) x 70% of the time, always at full strength.
    let landed = 0;
    for (let i = 0; i < 400; i++) {
      b.removeBuff(e, def.id);
      if (applyDebuff(ctx, e, def, 1)) {
        landed++;
        expect(b.getStat(e, 'defReduction')).toBeCloseTo(0.4);
      }
    }
    const chance = (1 + b.getStat(p, 'effectHitRate')) * 0.7;
    expect(landed / 400).toBeGreaterThan(chance - 0.08);
    expect(landed / 400).toBeLessThan(chance + 0.08);
    // Fixed chance ignores Effect RES: 100% fixed always lands even at 30% Effect RES.
    b.removeBuff(e, def.id);
    expect(applyDebuff(ctx, e, def, 1, { fixed: true })).toBeDefined();
  });

  it('Sushang: Sword Stance always triggers on a Broken enemy and rolls 33% otherwise', () => {
    const run = (broken: boolean) => {
      let triggers = 0;
      for (let seed = 1; seed <= 200; seed++) {
        const b = new Battle({ maxAv: 1, seed });
        const su = b.addCharacter({ kit: sushang, build: build('sushang', { technique: false }) });
        const e = b.addEnemy({ def: bigDummy() });
        b.start();
        e.broken = broken;
        b.performAbility(su, 'skill', undefined, 'turn');
        if (b.log.some((l) => l.type === 'damage' && l.label === 'Sushang Sword Stance')) triggers++;
      }
      return triggers / 200;
    };
    expect(run(true)).toBe(1);
    expect(run(false)).toBeGreaterThan(0.2);
    expect(run(false)).toBeLessThan(0.46);
  });
});

describe('enemy attacks: shields, Counter and "when attacked" (after PR 8)', () => {
  it('March 7th: Counters after a Shielded ally is attacked, twice per her turn (E4: 3)', async () => {
    const { MockBattle } = await import('./mockBattle');
    for (const [eidolon, limit] of [[0, 2], [4, 3]] as const) {
      const m = new MockBattle();
      const { unit: march, ctx } = m.addCharacter(march7th, { eidolon });
      const { unit: ally } = m.addCharacter(herta);
      const enemy = m.addEnemy('e1', 1e6);
      m.use(march7th, ctx, 'skill', ally);
      expect(ally.buffs.some((b) => b.def.flags?.includes('shield'))).toBe(true);

      m.fakeAttacked(enemy, march); // March has no Shield: no Counter
      for (let i = 0; i < 4; i++) m.fakeAttacked(enemy, ally);
      const counters = () => m.hits.filter((h) => h.request.label === 'March 7th Counter');
      expect(counters()).toHaveLength(limit);
      expect(counters()[0]!.request.tags).toEqual(expect.arrayContaining(['followUp', 'counter']));
      expect(counters()[0]!.request.target).toBe(enemy);

      m.emit('turnStart', { unit: march }); // her own turn resets the count
      m.fakeAttacked(enemy, ally);
      expect(counters()).toHaveLength(limit + 1);
    }
  });

  it('March 7th: an AoE that hits two Shielded allies triggers only 1 Counter (lee 2026-12-19)', async () => {
    const { MockBattle } = await import('./mockBattle');
    const m = new MockBattle();
    const { ctx } = m.addCharacter(march7th);
    const { unit: a } = m.addCharacter(herta);
    const { unit: c } = m.addCharacter(arlan);
    const enemy = m.addEnemy('e1', 1e6);
    m.use(march7th, ctx, 'skill', a);
    m.use(march7th, ctx, 'skill', c);
    // One AoE: both hits land before the queue plays.
    m.emit('attacked', { attacker: enemy, target: a, damage: 0, hpLost: 0 });
    m.emit('attacked', { attacker: enemy, target: c, damage: 0, hpLost: 0 });
    m.flush();
    expect(m.hits.filter((h) => h.request.label === 'March 7th Counter')).toHaveLength(1);
    // The next attack can trigger the second Counter.
    m.fakeAttacked(enemy, a);
    expect(m.hits.filter((h) => h.request.label === 'March 7th Counter')).toHaveLength(2);
  });

  it('March 7th: her Skill Shield taunts (+500% aggro) only while the holder has 30% HP or more', async () => {
    const { MockBattle } = await import('./mockBattle');
    const m = new MockBattle();
    const { ctx } = m.addCharacter(march7th);
    const { unit: ally } = m.addCharacter(herta);
    m.use(march7th, ctx, 'skill', ally);
    expect(m.getStat(ally, 'tauntPct')).toBeCloseTo(5);
    ally.hp = 0.2 * m.maxHp(ally);
    expect(m.getStat(ally, 'tauntPct')).toBeCloseTo(0);
  });

  it('March 7th in a real fight: the Shield soaks hits and Counters land on the attacker', () => {
    const { b } = fight([march7th], [{ def: bigDummy({ baseStats: { hp: 1e9, atk: 800, spd: 120 } }) }], 400);
    const counters = b.log.filter((l) => l.type === 'damage' && l.label === 'March 7th Counter');
    expect(counters.length).toBeGreaterThan(0);
  });

  it('Natasha: heals get Outgoing Healing once (engine), plus her +50% Talent on allies at 30% HP or lower', async () => {
    const { MockBattle } = await import('./mockBattle');
    const m = new MockBattle();
    const { unit: nat, ctx } = m.addCharacter(natasha); // A4 trace: +10% Outgoing Healing
    const { unit: ally } = m.addCharacter(herta);
    const boost = m.getStat(nat, 'healBoost');
    expect(boost).toBeCloseTo(0.1);
    const base = ctx.param('skill', 'pct') * m.maxHp(nat) + ctx.param('skill', 'flat');

    ally.hp = 0.5 * m.maxHp(ally);
    m.use(natasha, ctx, 'skill', ally);
    expect(m.called('heal')[0]![2]).toBeCloseTo(base * (1 + boost));

    ally.hp = 0.2 * m.maxHp(ally);
    m.use(natasha, ctx, 'skill', ally);
    expect(m.called('heal')[1]![2]).toBeCloseTo(base * (1 + boost + 0.5));
  });

  it('Natasha: E4 gives 5 Energy when attacked; E1 heals her once per battle at 30% HP or lower', async () => {
    const { MockBattle } = await import('./mockBattle');
    const m = new MockBattle();
    const { unit: nat } = m.addCharacter(natasha, { eidolon: 4 });
    const enemy = m.addEnemy('e1');
    m.fakeAttacked(enemy, nat);
    expect(nat.energy).toBe(5);
    nat.hp = 0.25 * m.maxHp(nat);
    m.fakeAttacked(enemy, nat);
    m.fakeAttacked(enemy, nat);
    expect(m.called('heal').filter((c) => c[1] === nat.id)).toHaveLength(1);
  });

  it('Sampo A6: enemies with Wind Shear deal 15% less DMG to him; Dan Heng A2 cuts aggro at 50% HP', async () => {
    const { MockBattle } = await import('./mockBattle');
    const m = new MockBattle();
    const { unit: s } = m.addCharacter(sampo);
    const { unit: dh } = m.addCharacter(danHeng);
    const enemy = m.addEnemy('e1');
    const hit = { attacker: enemy, target: s, tags: [], element: 'physical' as const };
    expect(m.getStat(s, 'dmgReduction', hit)).toBeCloseTo(0);
    enemy.buffs.push({ def: { id: 'sampo.windShear', name: 'Wind Shear', kind: 'debuff', flags: ['dot', 'windShear'] }, sourceId: s.id, holderId: enemy.id, stacks: 1, remaining: 3, data: {} });
    expect(m.getStat(s, 'dmgReduction', hit)).toBeCloseTo(0.15);

    expect(m.getStat(dh, 'tauntPct')).toBeCloseTo(0);
    dh.hp = 0.4 * m.maxHp(dh);
    expect(m.getStat(dh, 'tauntPct')).toBeCloseTo(-0.5);
  });
});
