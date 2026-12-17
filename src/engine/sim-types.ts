/**
 * simulate() input and output. The output shape is agreed with the DPAV team-view UI:
 * do not rename or remove fields; adding optional fields is fine.
 */

import type { AbilitySlot, DamageTag, TargetPriority } from '../core/types';
import type { EnemyInput, TeamMemberInput } from './battle';

export interface SimInput {
  team: TeamMemberInput[];
  enemies: EnemyInput[];
  /** Memory of Chaos cycles: cycle 0 is 150 AV, each later one is 100 AV. */
  cycles: number;
  /** 'expected' (default) averages crits so results are stable; 'rolled' rolls them. */
  critMode?: 'expected' | 'rolled';
  seed?: number;
  /** How auto-battle picks single-target attacks. Default 'lowestHpPct'. */
  targeting?: TargetPriority;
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
  /**
   * Enemy attacks only: damage each ally took (after shields), by ally id. Kept apart from
   * `damage` so it never counts toward the team's damage per AV.
   */
  damageTaken?: Record<string, number>;
}

export interface SimUnitInfo {
  id: string;
  name: string;
  kind: 'ally' | 'enemy';
  // Enemies only (optional extras):
  /** Position in the enemy line, 0 = leftmost. Respawns keep the position they replace. */
  line?: number;
  /** 0 = there from the start, 1 = first respawn, ... */
  generation?: number;
  /** Enemy rank, so the UI can tell fodder from elites. */
  rank?: 'normal' | 'elite' | 'boss';
  spawnedAt?: number;
  defeatedAt?: number;
  /** Unit that landed the killing blow. */
  killerId?: string;
}

export interface SimResult {
  maxAv: number;
  units: SimUnitInfo[];
  events: SimEvent[];
}
