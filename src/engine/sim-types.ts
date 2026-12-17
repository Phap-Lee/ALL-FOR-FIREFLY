/**
 * simulate() input and output. The output shape is agreed with the DPAV team-view UI:
 * do not rename or remove fields; adding optional fields is fine.
 */

import type { AbilitySlot, DamageTag } from '../core/types';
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
  /** Which ability slot was used ('basic', 'enhancedBasic', 'skill', 'ult', 'talent', ...). */
  slot?: AbilitySlot;
  /** Damage tags of the action ('followUp', 'technique', ...). Lets the UI name the action type. */
  tags?: DamageTag[];
  /** True when the action was taken in an extra turn (e.g. Seele's Resurgence). */
  extraTurn?: boolean;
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
