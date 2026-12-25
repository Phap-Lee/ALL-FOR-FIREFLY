import type { KitMeta } from '../../core/types';
import { LIVE } from '../lightcones/common';

/** All set bonuses (text and numbers) are in one nanoka file, keyed by the set's in-game id. */
const nanokaRelics = (version: string) => `https://static.nanoka.cc/hsr/${version}/relicset.json`;
export const NANOKA_RELICS = nanokaRelics(LIVE);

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

/** meta for a set from a beta: `build` is the nanoka build its numbers come from, e.g. '4.8.51'. */
export function betaRelicMeta(id: number, releasedIn: string, build: string, guesses?: string[], notes?: string[]): KitMeta {
  return { ...relicMeta(id, releasedIn, guesses, notes), gameVersion: `${releasedIn} beta (${build})`, status: 'beta', sources: [`${nanokaRelics(build)}#${id}`] };
}
