import { describe, expect, it } from 'vitest';
import type { CharacterKit } from '../core/types';
import { dummyEnemy, simpleBuild, simpleKit } from './fixtures';
import { Battle, type TeamMemberInput } from './battle';
import { simulate } from './index';

const LV80 = 3767.5533;

function member(kit: CharacterKit, stats = {}): TeamMemberInput {
  return { kit, build: simpleBuild(kit.id, stats) };
}

describe('simulate(): turn order, SP, energy, ultimates', () => {
  // One 100 SPD attacker vs an enemy too slow to act. Energy starts at 50% (60 / 120).
  const result = simulate({
    team: [member(simpleKit({ id: 'dps', spd: 100 }))],
    enemies: [{ def: dummyEnemy({ id: 'dummy', baseStats: { hp: 1e12, atk: 1, spd: 1 } }) }],
    cycles: 2, // 150 + 100 = 250 AV
  });
  const ally = result.events.filter((e) => e.actorId === 'dps');

  it('covers 250 AV for 2 cycles', () => {
    expect(result.maxAv).toBe(250);
  });

  it('acts at 100 and 200 AV, using Skill while SP lasts', () => {
    expect(ally.map((e) => [e.action, e.av])).toEqual([
      ['skill', 100],
      ['skill', 200],
      ['ult', 200], // 60 + 30 + 30 = 120 Energy after the 2nd Skill
    ]);
    expect(ally.map((e) => e.sp)).toEqual([2, 1, 1]);
  });

  it('Energy is 5 after the Ultimate (it costs everything, then refunds 5)', () => {
    expect(ally[2]!.energyAfter).toBeCloseTo(5);
  });
});

describe('damage inside the engine', () => {
  it('uses the 0.9 Toughness multiplier until the enemy is Broken', () => {
    const b = new Battle({ maxAv: 100 });
    b.addCharacter(member(simpleKit({ id: 'dps', spd: 100, element: 'fire' })));
    b.addEnemy({ def: dummyEnemy({ id: 'e', weaknesses: ['fire'], baseStats: { hp: 1e12, atk: 1, spd: 1 } }) });
    b.run();
    const skill = b.events.find((e) => e.action === 'skill')!;
    // 200% of 1000 ATK x expected crit (1 + 5% x 50%) x DEF 0.5 x RES 1.0 x unbroken 0.9
    expect(skill.damage).toBeCloseTo(2000 * 1.025 * 0.5 * 1 * 0.9, 6);
  });

  it('Energy Regeneration Rate multiplies energy from actions', () => {
    const b = new Battle({ maxAv: 100 });
    const u = b.addCharacter(member(simpleKit({ id: 'dps', spd: 100 }), { energyRegen: 0.194 }));
    b.addEnemy({ def: dummyEnemy({ id: 'e', baseStats: { hp: 1e12, atk: 1, spd: 1 } }) });
    b.run();
    expect(u.energy).toBeCloseTo(60 + 30 * 1.194, 6);
  });
});

describe('Weakness Break', () => {
  function breakBattle(element: 'physical' | 'ice' | 'quantum', extraStats = {}) {
    const b = new Battle({ maxAv: 300 });
    b.addCharacter(member(simpleKit({ id: 'breaker', spd: 200, element }), extraStats));
    const enemy = b.addEnemy({
      def: dummyEnemy({ id: 'e', toughness: 20, weaknesses: [element], baseStats: { hp: 1e12, atk: 1, spd: 100 } }),
    });
    return { b, enemy };
  }

  it('Physical: Break DMG, 25% delay, Bleed on the enemy turn, Toughness comes back', () => {
    const { b } = breakBattle('physical');
    b.run();
    const brk = b.events.find((e) => e.action === 'break')!;
    // LvMult x Physical 2 x (0.5 + 20/40) x (1 + 0 BE) x DEF 0.5 x RES 1
    expect(brk.av).toBe(50);
    expect(brk.damage).toBeCloseTo(LV80 * 2 * 1 * 0.5, 3);

    // The enemy had 5000 of 10000 gauge left at AV 50; +25% delay = 7500 -> acts at AV 125.
    const enemyTurn = b.events.find((e) => e.actorId === 'e' && e.action === 'enemy')!;
    expect(enemyTurn.av).toBe(125);

    // Bleed ticks at the start of that turn: capped at 2 x LvMult x ToughnessMult, DEF 0.5.
    const bleed = b.events.find((e) => e.action === 'dot')!;
    expect(bleed.av).toBe(125);
    expect(bleed.damage).toBeCloseTo(2 * LV80 * 1 * 0.5, 3);
  });

  it('Toughness is full again after the enemy turn, so it can be broken again', () => {
    const { b } = breakBattle('physical');
    b.run();
    const breaks = b.events.filter((e) => e.action === 'break').map((e) => e.av);
    // Broken at 50; the enemy recovers at the start of its 125 AV turn; the 150 AV Skill breaks it again.
    expect(breaks.slice(0, 2)).toEqual([50, 150]);
  });

  it('Weakness Break Efficiency multiplies Toughness damage', () => {
    const b = new Battle({ maxAv: 50 });
    b.addCharacter(member(simpleKit({ id: 'x', spd: 200, element: 'physical' }), { breakEfficiency: 0.5 }));
    const e = b.addEnemy({ def: dummyEnemy({ id: 'e', toughness: 100, weaknesses: ['physical'], baseStats: { hp: 1e12, atk: 1, spd: 1 } }) });
    b.run();
    expect(e.toughness).toBeCloseTo(100 - 20 * 1.5);
  });

  it('Toughness is not reduced without a matching Weakness', () => {
    const b = new Battle({ maxAv: 50 });
    b.addCharacter(member(simpleKit({ id: 'x', spd: 200, element: 'fire' })));
    const e = b.addEnemy({ def: dummyEnemy({ id: 'e', toughness: 100, weaknesses: ['ice'], baseStats: { hp: 1e12, atk: 1, spd: 1 } }) });
    b.run();
    expect(e.toughness).toBe(100);
  });

  it('Ice: the frozen enemy loses its turn, takes Freeze DMG, then is advanced 50%', () => {
    const b = new Battle({ maxAv: 125 });
    b.addCharacter(member(simpleKit({ id: 'breaker', spd: 200, element: 'ice' })));
    b.addEnemy({ def: dummyEnemy({ id: 'e', toughness: 20, weaknesses: ['ice'], baseStats: { hp: 1e12, atk: 1, spd: 100 } }) });
    b.run();
    // The delayed Freeze DMG is Additional DMG, neither DoT nor Break DMG (lee 2026-12-19).
    const freeze = b.events.find((e) => e.label === 'Frozen')!;
    expect(freeze.action).toBe('other');
    expect(freeze.av).toBe(125);
    expect(freeze.damage).toBeCloseTo(LV80 * 1 * 0.5, 3);
    // No attack at 125: the turn is lost.
    expect(b.events.some((e) => e.actorId === 'e' && e.action === 'enemy')).toBe(false);
    // Gauge reset at 125, then advanced 50%: the next turn is 50 AV away.
    expect(b.timeline.avUntilTurn('e')).toBeCloseTo(50);
  });

  it('a kit Freeze (skipTurn + frozen) also thaws with a 50% advance; other skipTurn effects do not (lee 2026-12-19)', () => {
    const avAfter = (flags: string[]) => {
      const kit = simpleKit({ id: 'cc', spd: 200 });
      kit.abilities.basic.run = (a) => {
        a.hit(a.target, 1);
        a.api.addBuff(a.target, { id: 'test.cc', name: 'Test CC', kind: 'debuff', duration: 1, flags }, { source: a.self });
      };
      kit.abilities.skill.sp = -99;
      const b = new Battle({ maxAv: 100 });
      b.addCharacter(member(kit));
      b.addEnemy({ def: dummyEnemy({ id: 'e', baseStats: { hp: 1e12, atk: 1, spd: 100 } }) });
      b.run();
      expect(b.events.some((e) => e.actorId === 'e' && e.action === 'enemy')).toBe(false);
      return b.timeline.avUntilTurn('e');
    };
    expect(avAfter(['cc', 'frozen', 'skipTurn'])).toBeCloseTo(50);
    expect(avAfter(['cc', 'skipTurn'])).toBeCloseTo(100);
  });

  it('Weaken is its own multiplier: +50% DMG Boost and 30% Weaken give x1.05, not x1.2 (lee 2026-12-19)', () => {
    const hit = (mods: { stat: 'dmgBoost' | 'weaken'; value: number }[]) => {
      const b = new Battle({ maxAv: 1 });
      const ally = b.addCharacter(member(simpleKit({ id: 'a', spd: 1 })));
      const e = b.addEnemy({ def: dummyEnemy({ id: 'e', baseStats: { hp: 1e12, atk: 1000, spd: 1 } }) });
      b.start();
      if (mods.length) b.addBuff(e, { id: 'test.mods', name: 'Test', kind: 'neutral', modifiers: mods }, { source: e });
      const r = (b as unknown as { enemyHitAlly(e: unknown, t: unknown, m: number, el: string): { damage: number } }).enemyHitAlly(e, ally, 1, 'physical');
      return r.damage;
    };
    const plain = hit([]);
    expect(hit([{ stat: 'dmgBoost', value: 0.5 }, { stat: 'weaken', value: 0.3 }]) / plain).toBeCloseTo(1.05);
  });

  it('Quantum: extra delay of 20% x (1 + Break Effect)', () => {
    const { b } = breakBattle('quantum', { breakEffect: 1 });
    b.run();
    // 5000 left at AV 50, +25% +40% = 11500 -> acts at AV 165.
    const turn = b.events.find((e) => e.actorId === 'e')!;
    expect(turn.av).toBeCloseTo(165);
  });
});

describe('kit scripts through BattleApi', () => {
  it('a kit can add Super Break on hits against Broken enemies', () => {
    const kit = simpleKit({ id: 'sb', spd: 200, element: 'physical' });
    kit.setup = (ctx) => {
      ctx.on('afterHit', ({ result }) => {
        const r = result;
        if (r.request.source !== ctx.self || r.request.tags.includes('superBreak')) return;
        if (!r.request.target.broken || r.causedBreak || r.toughnessDealt <= 0) return;
        ctx.api.dealDamage({
          source: ctx.self,
          target: r.request.target,
          label: 'Super Break',
          tags: ['superBreak'],
          element: r.request.element,
          scaling: 'atk',
          multiplier: 1,
          toughness: r.toughnessDealt,
        });
      });
    };
    const b = new Battle({ maxAv: 100 });
    b.addCharacter(member(kit));
    b.addEnemy({ def: dummyEnemy({ id: 'e', toughness: 20, weaknesses: ['physical'], baseStats: { hp: 1e12, atk: 1, spd: 1 } }) });
    b.start();
    b.run();
    // AV 50 Skill breaks; AV 100 Skill (20 Toughness) on the Broken enemy adds Super Break:
    // LvMult x (20 / 10) x (1 + 0) x 1 x DEF 0.5 x RES 1 x Broken 1
    const skillAt100 = b.events.find((e) => e.action === 'skill' && e.av === 100)!;
    const sb = LV80 * 2 * 0.5;
    const skillHit = 2000 * 1.025 * 0.5;
    expect(skillAt100.damage).toBeCloseTo(skillHit + sb, 3);
  });

  it('advanceAction from a kit moves the next turn earlier', () => {
    const kit = simpleKit({ id: 'adv', spd: 100 });
    kit.abilities.basic.run = (a) => {
      a.hit(a.target, 1);
      a.api.advanceAction(a.self, 0.2, a.self);
    };
    kit.abilities.skill.sp = -99; // costs 99 SP, never affordable -> always Basic
    const b = new Battle({ maxAv: 300 });
    b.addCharacter(member(kit));
    b.addEnemy({ def: dummyEnemy({ id: 'e', baseStats: { hp: 1e12, atk: 1, spd: 1 } }) });
    b.run();
    const avs = b.events.filter((e) => e.actorId === 'adv' && e.action === 'basic').map((e) => e.av);
    // Each turn: gauge resets to 100 AV, then 20% advance -> next turn 80 AV later.
    expect(avs).toEqual([100, 180, 260]);
  });
});

describe('rules confirmed by lee (2026-12-16)', () => {
  it('the Break debuff is a 150% base-chance roll (lee 2026-12-20): 100% Effect RES resists it, 40% is beaten with 11.2% EHR', () => {
    const run = (effectRes: number, ehr: number) => {
      const b = new Battle({ maxAv: 130 });
      b.addCharacter(member(simpleKit({ id: 'breaker', spd: 200, element: 'physical' }), { effectHitRate: ehr }));
      b.addEnemy({
        def: dummyEnemy({ id: 'e', toughness: 20, weaknesses: ['physical'], effectRes, baseStats: { hp: 1e12, atk: 1, spd: 100 } }),
      });
      b.run();
      return b.events.some((e) => e.action === 'dot');
    };
    expect(run(1, 0)).toBe(false);
    expect(run(0, 0)).toBe(true);
    expect(run(0.4, 0.112)).toBe(true); // 1.5 x 1.112 x 0.6 = 100.08%
  });

  it('Imaginary: 25% + 30% delay, then Imprisonment slows the enemy by 10%', () => {
    const b = new Battle({ maxAv: 300 });
    b.addCharacter(member(simpleKit({ id: 'breaker', spd: 200, element: 'imaginary' })));
    b.addEnemy({ def: dummyEnemy({ id: 'e', toughness: 20, weaknesses: ['imaginary'], baseStats: { hp: 1e12, atk: 1, spd: 100 } }) });
    b.run();
    // 5000 gauge left at AV 50, +2500 +3000 = 10500, covered at 90 SPD.
    const turn = b.events.find((e) => e.actorId === 'e')!;
    expect(turn.av).toBeCloseTo(50 + 10500 / 90);
  });

  it('Blast aims at an Elite on the edge over the middle of two Normals', () => {
    const blast = simpleKit({ id: 'b', spd: 100, skill: { dmg: 1, target: 'blast', adj: 0.5 } });
    const run = (ranks: ('normal' | 'elite')[]) => {
      const b = new Battle({ maxAv: 100 });
      b.addCharacter(member(blast));
      ranks.forEach((rank, i) => b.addEnemy({ def: dummyEnemy({ id: `e${i}`, rank, baseStats: { hp: 1e12, atk: 1, spd: 1 } }) }));
      b.run();
      return b.events.find((e) => e.action === 'skill')!.targetIds[0];
    };
    expect(run(['normal', 'normal', 'normal'])).toBe('e1'); // all the same: middle, hits 3
    expect(run(['elite', 'normal', 'normal'])).toBe('e0'); // the Elite, even though it hits 2
    expect(run(['normal', 'elite', 'normal'])).toBe('e1');
  });

  it('enemy hitEnergy sets the Energy an ally gets when hit', () => {
    const b = new Battle({ maxAv: 150 });
    const ally = b.addCharacter(member(simpleKit({ id: 'a', spd: 50 })));
    b.addEnemy({ def: dummyEnemy({ id: 'e', hitEnergy: 25, baseStats: { hp: 1e12, atk: 1, spd: 100 } }) });
    b.run();
    expect(ally.energy).toBeCloseTo(60 + 25); // starts at 50% of 120
  });

  it('extra turns never count down a buff (they are not real turns, rule from lee)', () => {
    const remainingAfterFirstTurn = (skipExtraTurns: boolean) => {
      const kit = simpleKit({ id: 'x', spd: 100 });
      kit.abilities.skill.run = (a) => {
        a.hit(a.target, 1);
        if (a.self.data.gotExtra) return;
        a.self.data.gotExtra = true;
        a.api.addBuff(a.self, { id: 'test.buff', name: 'Test', kind: 'buff', duration: 2, skipExtraTurns }, { source: a.self });
        a.api.queueExtraTurn(a.self);
      };
      const b = new Battle({ maxAv: 100 });
      const u = b.addCharacter(member(kit));
      b.addEnemy({ def: dummyEnemy({ id: 'e', baseStats: { hp: 1e12, atk: 1, spd: 1 } }) });
      b.run();
      return u.buffs.find((x) => x.def.id === 'test.buff')?.remaining;
    };
    // Applied in its own turn: no countdown that turn. The extra turn does not count either,
    // with or without the (now unused) skipExtraTurns flag.
    expect(remainingAfterFirstTurn(false)).toBe(2);
    expect(remainingAfterFirstTurn(true)).toBe(2);
  });
});
