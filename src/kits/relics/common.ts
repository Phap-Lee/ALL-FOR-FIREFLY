import type { KitMeta } from '../../core/types';
import { LIVE } from '../lightcones/common';

/** All set bonuses (text and numbers) are in one nanoka file, keyed by the set's in-game id. */
export const NANOKA_RELICS = `https://static.nanoka.cc/hsr/${LIVE}/relicset.json`;

/** meta for a live relic set or planar ornament. `id` is the in-game set id (101, 302, ...). */
export function relicMeta(id: number, releasedIn: string, guesses?: string[], notes?: string[]): KitMeta {
  return {
    gameVersion: LIVE,
    releasedIn,
    status: 'live',
    sources: [`${NANOKA_RELICS}#${id}`],
    ...(guesses && guesses.length ? { guesses } : {}),
    ...(notes && notes.length ? { notes } : {}),
  };
}
