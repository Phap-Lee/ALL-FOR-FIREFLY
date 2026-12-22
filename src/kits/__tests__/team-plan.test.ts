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

  it.each(pickers.map((k) => k.id))('%s buffs the teammate you pick, every time', (id) => {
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
    expect(found.map((k) => k.id).sort()).toEqual(['huohuo', 'sunday', 'tingyun']);
    expect(Object.values(CHARACTERS).filter((k) => k.abilities.ult.givesTeamEnergy).map((k) => k.id).sort()).toEqual(found.map((k) => k.id).sort());
  });
});
