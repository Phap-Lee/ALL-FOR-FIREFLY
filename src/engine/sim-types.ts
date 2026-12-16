/**
 * simulate() input and output. The output shape is agreed with the DPAV team-view UI:
 * do not rename or remove fields; adding optional fields is fine.
 */

import type { EnemyInput, TeamMemberInput } from './battle';

export interface SimInput {
  team: TeamMemberInput[];
  enemies: EnemyInput[];
  /** Memory of Chaos cycles: cycle 0 is 150 AV, each later one is 100 AV. */
  cycles: number;
  /** 'expected' (default) averages crits so results are stable; 'rolled' rolls them. */
  critMode?: 'expected' | 'rolled';
  seed?: number;
}

export type SimAction = 'basic' | 'skill' | 'ult' | 'followup' | 'dot' | 'break' | 'superbreak' | 'enemy' | 'other';

export interface SimEvent {
  av: number;
  actorId: string;
  action: SimAction;
  targetIds: string[];
  damage: number;
  label?: string;
  // Optional extras, safe to ignore:
  cycle?: number;
  sp?: number;
  energyAfter?: number;
  toughnessAfter?: Record<string, number>;
  brokeIds?: string[];
}

export interface SimUnitInfo {
  id: string;
  name: string;
  kind: 'ally' | 'enemy';
}

export interface SimResult {
  maxAv: number;
  units: SimUnitInfo[];
  events: SimEvent[];
}
