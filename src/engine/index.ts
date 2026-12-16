/**
 * Public entry point of the engine. The UI calls simulate(); kits never import from here.
 */

import { cycleEndAv } from '../core/constants';
import { Battle } from './battle';
import type { SimInput, SimResult } from './sim-types';

export { Battle } from './battle';
export type { BattleOptions, EnemyInput, TeamMemberInput } from './battle';
export type { SimAction, SimEvent, SimInput, SimResult, SimUnitInfo } from './sim-types';
export { Timeline } from './timeline';

export function simulate(input: SimInput): SimResult {
  const maxAv = cycleEndAv(Math.max(1, input.cycles) - 1);
  const battle = new Battle({ maxAv, critMode: input.critMode, seed: input.seed });
  for (const m of input.team) battle.addCharacter(m);
  for (const e of input.enemies) battle.addEnemy(e);
  battle.start(input.team);
  battle.run();
  return {
    maxAv,
    units: battle.units.map((u) => ({ id: u.id, name: u.name, kind: u.side })),
    events: battle.events,
  };
}
