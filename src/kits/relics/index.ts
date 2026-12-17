/**
 * Relic registry: cavern relic sets (cavern.ts) and planar ornaments (planar.ts).
 * To add a set: write it in the right file and put it in that file's list.
 */
import type { RelicSetDef } from '../../core/types';
import { CAVERN_RELICS } from './cavern';
import { PLANAR_ORNAMENTS } from './planar';

export * from './cavern';
export * from './planar';

export const RELIC_SETS: Record<string, RelicSetDef> = Object.fromEntries(CAVERN_RELICS.map((s) => [s.id, s]));
export const PLANAR_SETS: Record<string, RelicSetDef> = Object.fromEntries(PLANAR_ORNAMENTS.map((s) => [s.id, s]));
