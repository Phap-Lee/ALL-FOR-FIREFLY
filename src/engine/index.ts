/**
 * Public entry point of the engine. The UI calls simulate(); kits never import from here.
 */

import { cycleEndAv } from '../core/constants';
import { Battle } from './battle';
import type { SimInput, SimResult, SimUnitInfo } from './sim-types';

export { Battle } from './battle';
export type { BattleOptions, EnemyInput, EnemySpawnInfo, TeamMemberInput } from './battle';
export type { DamagePart, HpEvent, SimAction, SimEvent, SimInput, SimResult, SimUnitInfo, TurnMark } from './sim-types';
export { Timeline } from './timeline';

export function simulate(input: SimInput): SimResult {
  const maxAv = cycleEndAv(Math.max(1, input.cycles) - 1);
  const battle = new Battle({ maxAv, critMode: input.critMode, seed: input.seed, targeting: input.targeting, ultOrder: input.ultOrder });
  for (const m of input.team) battle.addCharacter(m);
  for (const e of input.enemies) battle.addEnemy(e);
  battle.start(input.team);
  battle.run();
  return {
    maxAv,
    // Summons (Lightning-Lord) and memosprites (Garmentmaker, Mem) are left out: their actions are logged
    // under their owner.
    units: battle.units.filter((u) => u.kind !== 'summon' && u.kind !== 'memosprite').map((u) => {
      const info: SimUnitInfo = { id: u.id, name: u.name, kind: u.side };
      const spawn = battle.spawnInfo(u);
      if (spawn) {
        info.line = spawn.line;
        info.generation = spawn.generation;
        info.rank = battle.enemyRank(u);
        info.spawnedAt = spawn.spawnedAt;
        if (spawn.defeatedAt !== undefined) info.defeatedAt = spawn.defeatedAt;
        if (spawn.killerId !== undefined) info.killerId = spawn.killerId;
      }
      return info;
    }),
    events: battle.events,
    hpEvents: battle.hpEvents,
    turnMarks: battle.turnMarks,
  };
}
