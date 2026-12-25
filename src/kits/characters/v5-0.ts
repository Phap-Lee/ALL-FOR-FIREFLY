/** Characters of the 5.0 BETA. Trailblazer (Finality) is in trailblazer.ts with the other Trailblazers. */
import type { CharacterKit } from '../../core/types';
import { fireflyAfterflare } from './firefly-afterflare';
import { hearthlorn } from './hearthlorn';
import { boothillRework } from './boothill-rework';
import { lingshaRework } from './lingsha-rework';
import { luochaRework } from './luocha-rework';
import { rappaRework } from './rappa-rework';

/**
 * Reworks that are not live yet. They have the id and the name of the live kit (luocha.ts, ...) and are no characters of their own: the "Beta changes"
 * checkbox in the team slot puts them in its place. When 5.0 is live, the rework becomes the live kit and leaves this list.
 */
export const V5_0_REWORKS: CharacterKit[] = [luochaRework, lingshaRework, boothillRework, rappaRework];

export const V5_0_CHARACTERS: CharacterKit[] = [fireflyAfterflare, hearthlorn];
