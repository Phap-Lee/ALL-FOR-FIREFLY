/**
 * "Trailblaze Companions" (4.4): the group of characters Himeko • Nova and Fallen Star Anchorage ask for (nanoka's list). A new member =
 * one line here. `protocol` is the Special Effect Himeko • Nova gets when that character uses her Assist Skill; she gets none from herself.
 */
import type { UnitState } from '../core/types';

export type Protocol = 'verdict' | 'decimation';

const COMPANIONS: Readonly<Record<string, Protocol | undefined>> = {
  'trailblazer-destruction': 'verdict',
  'trailblazer-preservation': 'verdict',
  'trailblazer-harmony': 'verdict',
  'trailblazer-remembrance': 'verdict',
  'trailblazer-elation': 'verdict',
  'trailblazer-finality': 'verdict',
  danheng: 'verdict',
  danhengil: 'verdict',
  permansorterrae: 'verdict',
  sunday: 'verdict',
  march7th: 'decimation',
  'march7th-hunt': 'decimation',
  evernight: 'decimation',
  welt: 'decimation',
  himeko: 'decimation',
  // GUESS (5.0 beta): nanoka lists Hearthlorn as a Companion, but not which protocol he gives.
  hearthlorn: 'decimation',
  himekonova: undefined,
};

export const COMPANION_IDS: readonly string[] = Object.keys(COMPANIONS);

export const isCompanion = (u: UnitState): boolean => u.kind === 'character' && u.defId in COMPANIONS;
export const protocolOf = (u: UnitState): Protocol | undefined => (u.kind === 'character' ? COMPANIONS[u.defId] : undefined);
