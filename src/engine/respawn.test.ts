import { describe, expect, it } from 'vitest';
import type { CharacterKit } from '../core/types';
import { dummyEnemy, simpleBuild, simpleKit } from './fixtures';
import { Battle, type TeamMemberInput } from './battle';
import { simulate } from './index';

function member(kit: CharacterKit): TeamMemberInput {
  return { kit, build: simpleBuild(kit.id) };
}

// One 100 SPD attacker. Its Basic/Skill always kill a 1 HP mob, so it kills once per turn.
const killer = () => member(simpleKit({ id: 'dps', spd: 100 }));
const mob = (o: { id: string; spd?: number; rank?: 'normal' | 'elite' }) =>
  dummyEnemy({ id: o.id, rank: o.rank ?? 'normal', baseStats: { hp: 1, atk: 1, spd: o.spd ?? 1 } });
const elite = (id: string) => dummyEnemy({ id, rank: 'elite', baseStats: { hp: 1e12, atk: 1, spd: 1 } });

describe('respawning enemies', () => {
  it('a respawning mob comes back after every kill, so the fight runs to the AV limit', () => {
    const result = simulate({
      team: [killer()],
      enemies: [{ def: mob({ id: 'fodder' }), respawn: true }],
      cycles: 3, // 350 AV: turns at 100, 200, 300
    });
    const fodder = result.units.filter((u) => u.kind === 'enemy');
    expect(fodder.map((u) => u.generation)).toEqual([0, 1, 2, 3, 4]);
    // The AV 200 Skill brings Energy to 120, so the Ultimate right after kills the next copy too.
    expect(fodder.map((u) => u.defeatedAt)).toEqual([100, 200, 200, 300, undefined]);
    expect(fodder.map((u) => u.spawnedAt)).toEqual([0, 100, 200, 200, 300]);
    expect(fodder.every((u) => u.line === 0 && u.rank === 'normal')).toBe(true);
    expect(fodder.slice(0, 4).every((u) => u.killerId === 'dps')).toBe(true);
    const attacks = result.events.filter((e) => e.actorId === 'dps');
    expect(attacks.map((e) => [e.action, e.targetIds[0]])).toEqual([
      ['skill', 'fodder'],
      ['skill', 'fodder#2'],
      ['ult', 'fodder#3'],
      ['skill', 'fodder#4'],
    ]);
    // Kill Energy (10) is counted on every kill: 60 + 30 + 10 = 100 after the first Skill.
    expect(attacks[0]!.energyAfter).toBeCloseTo(100);
  });

  it('without respawn the fight ends at the first kill', () => {
    const result = simulate({ team: [killer()], enemies: [{ def: mob({ id: 'fodder' }) }], cycles: 3 });
    expect(result.units.filter((u) => u.kind === 'enemy')).toHaveLength(1);
    expect(result.events.filter((e) => e.actorId === 'dps')).toHaveLength(1);
  });

  it('maxRespawns limits how often it comes back', () => {
    const result = simulate({
      team: [killer()],
      enemies: [{ def: mob({ id: 'fodder' }), respawn: true, maxRespawns: 1 }],
      cycles: 5,
    });
    expect(result.units.filter((u) => u.kind === 'enemy').map((u) => u.defeatedAt)).toEqual([100, 200]);
  });

  it('the respawn takes the same place in the line (adjacency and Blast keep working)', () => {
    const b = new Battle({ maxAv: 150 });
    // Blast Skill: auto-battle centres it on an Elite, and the splash kills the 1 HP mob next to it.
    b.addCharacter(member(simpleKit({ id: 'dps', spd: 100, skill: { dmg: 2, target: 'blast', adj: 1 } })));
    b.addEnemy({ def: elite('left') });
    b.addEnemy({ def: mob({ id: 'mid' }), respawn: true });
    b.addEnemy({ def: elite('right') });
    b.run();
    expect(b.unit('mid')!.alive).toBe(false);
    const line = b.units.filter((u) => u.side === 'enemy' && u.alive).map((u) => u.id);
    expect(line).toEqual(['left', 'mid#2', 'right']);
    expect(b.adjacent(b.unit('left')!).map((u) => u.id)).toEqual(['mid#2']);
    expect(b.spawnInfo(b.unit('mid#2')!)).toMatchObject({ line: 1, generation: 1, spawnedAt: 100 });
  });

  it('the respawn enters with a full Action Gauge: first turn 10000 / SPD AV after it appears', () => {
    const b = new Battle({ maxAv: 180 });
    b.addCharacter(killer()); // acts at 100 and kills the mob
    b.addEnemy({ def: mob({ id: 'fodder', spd: 200 }), respawn: true });
    b.run();
    const turns = b.events.filter((e) => e.action === 'enemy').map((e) => [e.actorId, e.av]);
    // Spawned at AV 100 with SPD 200 -> 50 AV later.
    expect(turns).toEqual([
      ['fodder', 50],
      ['fodder#2', 150],
    ]);
  });

  it('kits hear about the new enemy through the unitSpawned event', () => {
    const b = new Battle({ maxAv: 250 });
    b.addCharacter(killer());
    b.addEnemy({ def: mob({ id: 'fodder' }), respawn: true });
    const seen: string[] = [];
    b.on('unitSpawned', ({ unit, replaces }) => seen.push(`${replaces?.id}->${unit.id}`));
    b.run();
    expect(seen).toEqual(['fodder->fodder#2', 'fodder#2->fodder#3', 'fodder#3->fodder#4']);
  });
});

describe('extra turns that lock the Ultimate (optional allowUlt: false)', () => {
  // A kit that gets one extra turn after its first action. Energy starts at 80, so the kill
  // (+10) and the Skill (+30) have filled it to 120 by the time the extra turn is granted.
  // The Ult is already full before the trigger, so without a lock it goes in front of it.
  function run(allowUlt: boolean) {
    const base = simpleKit({ id: 'dps', spd: 100 });
    const kit: CharacterKit = {
      ...base,
      ultResource: { ...base.ultResource, start: 80 },
      setup(ctx) {
        ctx.on('afterAction', ({ unit }) => {
          if (unit.id === ctx.self.id && !ctx.self.data.granted) {
            ctx.self.data.granted = true;
            ctx.api.queueExtraTurn(ctx.self, { label: 'Extra', allowUlt });
          }
        });
      },
    };
    const b = new Battle({ maxAv: 150 });
    b.addCharacter(member(kit));
    b.addEnemy({ def: mob({ id: 'fodder' }), respawn: true });
    b.run();
    return b.events.filter((e) => e.actorId === 'dps').map((e) => (e.extraTurn ? `${e.action}*` : e.action));
  }

  it('allowUlt: false holds the Ultimate until the extra turn is over', () => {
    expect(run(false)).toEqual(['skill', 'skill*', 'ult']);
  });

  it('allowUlt: true lets an Ult that was already full cast before the extra turn', () => {
    expect(run(true)).toEqual(['skill', 'ult', 'skill*']);
  });
});
