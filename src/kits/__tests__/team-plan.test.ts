/**
 * The kit side of the team planner (lee 2026-12-22): who a support buffs (CharacterKit.buffTarget, TeamMemberInput.buffTarget)
 * and which Ultimates count as "gives teammates Energy" (AbilityDef.givesTeamEnergy).
 */
import { describe, expect, it } from 'vitest';
import { CHARACTERS, ENEMIES } from '..';
import { isDeparted, type CharacterKit, type UnitState } from '../../core/types';
import { Battle, type TeamMemberInput } from '../../engine';
import { simpleBuild } from '../../engine/fixtures';
import { m7hCharge, shifuOf } from '../characters/march7th-hunt';
import { defaultPolicy } from '../runtime';

const TEAMMATES = ['danheng', 'arlan', 'qingque'];
const member = (kit: CharacterKit, buffTarget?: number): TeamMemberInput => ({ kit, build: simpleBuild(kit.id), buffTarget });

/** `kit` in slot 1 with three damage dealers, against a dummy that never dies. */
function battle(kit: CharacterKit, buffTarget?: number): Battle {
  const team = [member(kit, buffTarget), ...TEAMMATES.map((id) => member(CHARACTERS[id]!))];
  const b = new Battle({ maxAv: 550 });
  for (const m of team) b.addCharacter(m);
  const dummy = ENEMIES['training-dummy']!;
  b.addEnemy({ def: { ...dummy, baseStats: { ...dummy.baseStats, hp: 1e12 } } });
  return b;
}

describe('Buff target', () => {
  const pickers = Object.values(CHARACTERS).filter((k) => k.buffTarget);

  it('every kit that reads data.skillTargetId shows the picker, and no other kit does', () => {
    const files = import.meta.glob<string>('../characters/*.ts', { query: '?raw', import: 'default', eager: true });
    const readers = Object.entries(files).filter(([, code]) => /data\.skillTargetId as/.test(code)).map(([path]) => path.split('/').pop()!.replace('.ts', ''));
    expect(readers.sort()).toEqual(pickers.map((k) => k.id).sort());
  });

  // The Dahlia's pick is her Dance Partner, not the target of an ability (tested in v3-8.test.ts). Himeko • Nova's uses her Assist Skill (v4-4.test.ts).
  it.each(pickers.map((k) => k.id).filter((id) => id !== 'thedahlia' && id !== 'himekonova'))('%s buffs the teammate you pick, every time', (id) => {
    for (const at of [1, 2, 3]) {
      const b = battle(CHARACTERS[id]!, at);
      b.run();
      const onOneAlly = b.events.filter((e) => e.actorId === id && e.targetIds.length === 1 && TEAMMATES.includes(e.targetIds[0]!));
      expect(onOneAlly.length, id).toBeGreaterThan(0);
      expect(new Set(onOneAlly.map((e) => e.targetIds[0])), id).toEqual(new Set([TEAMMATES[at - 1]]));
    }
  });

  it('a position with nobody on it, or the support itself, means the automatic pick', () => {
    const targets = (at?: number) => {
      const b = battle(CHARACTERS['bronya']!, at);
      b.run();
      return b.events.filter((e) => e.actorId === 'bronya' && e.slot === 'skill').map((e) => e.targetIds[0]);
    };
    expect(targets(7)).toEqual(targets());
    expect(targets(0)).toEqual(targets());
  });

  describe('Moze as the picked ally: he is Departed (cannot be targeted) most of the time, but keeps the buffs he has', () => {
    const run = (id: string, maxAv = 1050, eidolon: 0 | 1 = 0) => {
      const b = new Battle({ maxAv });
      b.addCharacter({ ...member(CHARACTERS[id]!, 1), build: { ...simpleBuild(id), eidolon } });
      b.addCharacter(member(CHARACTERS['moze']!));
      b.addCharacter(member(CHARACTERS['danheng']!));
      const dummy = ENEMIES['training-dummy']!;
      b.addEnemy({ def: { ...dummy, baseStats: { ...dummy.baseStats, hp: 1e12 } } });
      return b;
    };

    it('March 7th (The Hunt) moves Shifu to him once he is back, and he stays the Shifu after that', () => {
      const b = run('march7th-hunt');
      b.run();
      const shifu = b.events.filter((e) => e.actorId === 'march7th-hunt' && e.slot === 'skill').map((e) => e.targetIds[0]);
      expect(shifu).toEqual(['danheng', 'moze']);
    });

    it('a Departed Shifu still feeds her Charge, but her E1 SPD (Shifu "on the field") waits until he is back', () => {
      const b = run('march7th-hunt', 1050, 1);
      const [march, moze] = b.units as [UnitState, UnitState];
      const gains: number[] = [];
      const spd = { away: new Set<number>(), here: new Set<number>() };
      let before = 0;
      const isShifu = () => shifuOf(b, march) === moze;
      b.on('beforeAction', ({ unit }) => {
        before = m7hCharge(march);
        if (unit === moze && isShifu()) spd[isDeparted(moze) ? 'away' : 'here'].add(Math.round(b.total(march, 'spd') * 10) / 10);
      });
      b.on('afterAction', ({ unit, kind }) => {
        if (unit === moze && kind === 'followUp' && isShifu() && isDeparted(moze)) gains.push(m7hCharge(march) - before);
      });
      b.run();
      expect(gains.length).toBeGreaterThan(0);
      expect(gains.every((g) => g === 1)).toBe(true);
      expect([...spd.away]).toEqual([102]); // her base SPD
      expect([...spd.here]).toEqual([112.2]); // +10%
    });

    it('Jade does not hire a second Debt Collector while he is away', () => {
      const b = run('jade', 2050);
      const [jade, moze] = b.units as [UnitState, UnitState];
      let twice = 0;
      b.on('beforeAction', ({ unit, slot }) => {
        if (unit === jade && slot === 'skill' && moze.buffs.some((x) => x.sourceId === jade.id && x.def.id === 'jade.debtCollector')) twice++;
      });
      b.run();
      expect(twice).toBe(0);
    });
  });
});

describe('Ultimates that give teammates Energy', () => {
  it('givesTeamEnergy is set on exactly the kits whose Ultimate does it', () => {
    const found = Object.values(CHARACTERS).filter((kit) => {
      // Press the Ultimate whenever it is full, so healers that save theirs show it too.
      const policy = { ...(kit.policy ?? defaultPolicy) };
      const wants = policy.wantsUlt;
      policy.wantsUlt = (ctx) => wants?.(ctx) || true;
      const b = battle({ ...kit, policy });
      let inUlt = false;
      let gave = false;
      b.on('ultUsed', ({ unit }) => (inUlt = unit.id === kit.id));
      b.on('afterAction', () => (inUlt = false));
      b.on('energyReceived', ({ unit, by, amount }) => (gave ||= inUlt && by.id === kit.id && unit.id !== kit.id && amount > 0));
      b.run();
      return gave;
    });
    expect(found.map((k) => k.id).sort()).toEqual(['huohuo', 'robinsummeretto', 'sunday', 'tingyun']);
    expect(Object.values(CHARACTERS).filter((k) => k.abilities.ult.givesTeamEnergy).map((k) => k.id).sort()).toEqual(found.map((k) => k.id).sort());
  });
});

/** Use an ability right now, then play everything it queued. */
interface Internals {
  performAbility(u: UnitState, slot: string, target: UnitState | undefined, kind: string): void;
  resolveQueue(): void;
}
const use = (b: Battle, u: UnitState, slot: string, target?: UnitState) => {
  const i = b as unknown as Internals;
  i.performAbility(u, slot, target, slot === 'ult' ? 'ult' : 'turn');
  i.resolveQueue();
};
/** A started battle that only does what the test tells it to: Ultimates start empty. */
function manual(...team: TeamMemberInput[]) {
  const b = new Battle({ maxAv: 1000 });
  const units = team.map((m) => b.addCharacter({ ...m, build: { ...m.build, technique: false } }));
  const dummy = ENEMIES['training-dummy']!;
  const foe = b.addEnemy({ def: { ...dummy, toughness: 1e9, baseStats: { ...dummy.baseStats, hp: 1e12 } } });
  b.start(team);
  for (const u of units) u.energy = 0;
  return { b, units, foe };
}
const at = (id: string, eidolon: 0 | 2 | 6 = 0, buffTarget?: number): TeamMemberInput => ({ kit: CHARACTERS[id]!, build: { ...simpleBuild(id), eidolon }, buffTarget });
const has = (u: UnitState, id: string) => u.buffs.some((x) => x.def.id === id);

describe('Tingyun waits for her buff target (lee 2026-12-22)', () => {
  /** Tingyun and `dps` fill up at the same moment. Who uses the Ultimate? */
  const filledTogether = (dps: string, before?: (b: Battle, u: UnitState, foe: UnitState) => void): string[] => {
    const { b, units, foe } = manual(at('tingyun', 0, 1), at(dps));
    const [tingyun, target] = units as [UnitState, UnitState];
    before?.(b, target, foe);
    const from = b.events.length;
    for (const u of [tingyun, target]) b.gainEnergy(u, 1000, { fixed: true });
    expect(target.energy).toBe(b.maxEnergy(target));
    (b as unknown as Internals).resolveQueue();
    return b.events.slice(from).filter((e) => e.slot === 'ult').map((e) => e.actorId);
  };

  it.each(['firefly', 'rappa'])('%s goes first when both are full', (id) => {
    expect(filledTogether(id).slice(0, 2)).toEqual([id, 'tingyun']);
  });

  it.each([['tingyun', 1], ['sunday', 2]] as const)('%s waits for the picked ally only, not for the other damage dealers', (id, pick) => {
    const dps = ['danheng', 'arlan', 'qingque'];
    const { b, units } = manual(at(id, 0, pick), ...dps.map((x) => at(x)));
    for (const u of units) b.gainEnergy(u, 1000, { fixed: true });
    const from = b.events.length;
    (b as unknown as Internals).resolveQueue();
    const expected = [...dps];
    expected.splice(pick, 0, id); // right behind the picked ally
    expect(b.events.slice(from).filter((e) => e.slot === 'ult').map((e) => e.actorId).slice(0, 4)).toEqual(expected);
  });

  it.each(['tingyun', 'sunday'])('%s does not wait for an ally who is almost full, even 1 Energy short (lee 2026-12-22)', (id) => {
    const { b, units } = manual(at(id, 0, 1), at('danheng'), at('arlan'));
    const [support, target] = units as [UnitState, UnitState];
    target.energy = b.maxEnergy(target) - 1;
    b.gainEnergy(support, 1000, { fixed: true });
    const from = b.events.length;
    (b as unknown as Internals).resolveQueue();
    // The support goes first; its Energy then fills the ally, who follows.
    expect(b.events.slice(from).filter((e) => e.slot === 'ult').map((e) => e.actorId)).toEqual([id, 'danheng']);
  });

  it.each(['firefly', 'rappa'])('%s has a full bar but cannot use the Ultimate in the transformed state: Tingyun does not wait', (id) => {
    expect(filledTogether(id, (b, u) => use(b, u, 'ult'))).toEqual(['tingyun']);
  });
});

describe('Departed Moze and the buffs of his teammates (lee 2026-12-22)', () => {
  it('March 7th: his Follow-up and Ultimate give 1 Charge each, the Additional DMG on Prey gives none, E2 stays quiet', () => {
    const { b, units, foe } = manual(at('march7th-hunt', 2), at('moze'), at('danheng'));
    const [march, moze, danheng] = units as [UnitState, UnitState, UnitState];
    use(b, march, 'skill', moze);
    use(b, moze, 'skill', foe); // Prey: he is Departed now, and his Skill spent the first of 9 Charge
    expect(isDeparted(moze)).toBe(true);
    const e2 = () => b.events.filter((e) => e.actorId === march.id && e.tags?.includes('followUp')).length;
    const additional = () => b.log.filter((e) => e.type === 'damage' && e.label.includes('Cascading Featherblade (Additional DMG)')).length;
    const followUps = () => b.events.filter((e) => e.actorId === moze.id && e.action === 'followup' && e.slot !== 'ult' && !e.label?.includes('Additional')).length;
    const [charge, quiet] = [m7hCharge(march), e2()];

    while (followUps() === 0) {
      const [c, a] = [m7hCharge(march), additional()];
      use(b, danheng, 'basic', foe);
      expect(additional()).toBeGreaterThan(a);
      expect(m7hCharge(march) - c).toBe(followUps()); // only the Follow-up counts
    }
    expect(m7hCharge(march)).toBe(charge + 1);
    const [c, f] = [m7hCharge(march), followUps()];
    expect(isDeparted(moze)).toBe(true);
    use(b, moze, 'ult', foe);
    expect(m7hCharge(march) - c).toBe(1 + followUps() - f); // the Ultimate, and the Follow-up it may complete
    expect(e2()).toBe(quiet);
  });

  it('March 7th A6: an Enhanced Basic ATK while he is Departed misses him for good', () => {
    const { b, units, foe } = manual(at('march7th-hunt'), at('moze'), at('danheng'));
    const [march, moze, danheng] = units as [UnitState, UnitState, UnitState];
    const enhancedBasic = () => {
      Object.assign(march.data, { m7hCharge: 7, m7hEnhanced: true });
      use(b, march, 'enhancedBasic', foe);
    };
    use(b, march, 'skill', moze);
    use(b, moze, 'skill', foe);
    enhancedBasic();
    expect(has(moze, 'march7thHunt.a6')).toBe(false);
    while (isDeparted(moze)) use(b, danheng, 'basic', foe);
    expect(has(moze, 'march7thHunt.a6')).toBe(false); // nothing was kept for his return
    // On the field it lands, and he keeps it when he leaves again.
    enhancedBasic();
    use(b, moze, 'skill', foe);
    expect(isDeparted(moze)).toBe(true);
    expect(moze.buffs.find((x) => x.def.id === 'march7thHunt.a6')?.remaining).toBe(2);
  });

  it('Sparkle E6: her Ultimate copies her Skill buff from him, but nothing new reaches him', () => {
    const { b, units, foe } = manual(at('sparkle', 6), at('moze'), at('danheng'), at('arlan'));
    const [sparkle, moze, danheng, arlan] = units as [UnitState, UnitState, UnitState, UnitState];
    use(b, sparkle, 'skill', moze);
    use(b, moze, 'skill', foe);
    expect(isDeparted(moze) && has(moze, 'sparkle.dreamdiver')).toBe(true);
    use(b, sparkle, 'ult');
    for (const u of [danheng, arlan]) expect([has(u, 'sparkle.dreamdiver'), has(u, 'sparkle.cipher')]).toEqual([true, true]);
    expect(has(moze, 'sparkle.cipher')).toBe(false);
  });

  it('Sparkle E6: with him Departed and without her buff, the copies skip him', () => {
    const { b, units, foe } = manual(at('sparkle', 6), at('moze'), at('danheng'), at('arlan'));
    const [sparkle, moze, danheng, arlan] = units as [UnitState, UnitState, UnitState, UnitState];
    use(b, moze, 'skill', foe);
    use(b, sparkle, 'skill', danheng);
    use(b, sparkle, 'ult');
    expect(has(arlan, 'sparkle.dreamdiver')).toBe(true);
    expect([has(moze, 'sparkle.dreamdiver'), has(moze, 'sparkle.cipher')]).toEqual([false, false]);
  });
});
