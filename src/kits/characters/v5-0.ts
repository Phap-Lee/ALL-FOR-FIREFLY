/** Characters of the 5.0 BETA. Trailblazer (Finality) is in trailblazer.ts with the other Trailblazers. */
import type { CharacterKit } from '../../core/types';
import { fireflyAfterflare } from './firefly-afterflare';
import { hearthlorn } from './hearthlorn';
import { boothillRework } from './boothill-rework';
import { lingshaRework } from './lingsha-rework';
import { luochaRework } from './luocha-rework';
import { rappaRework } from './rappa-rework';

/** The reworked kits stand next to the live ones (luocha.ts, ...). When 5.0 is live, they take the place of the live kits. */
const V5_0_REWORKS: CharacterKit[] = [luochaRework, lingshaRework, boothillRework, rappaRework];

export const V5_0_CHARACTERS: CharacterKit[] = [fireflyAfterflare, hearthlorn, ...V5_0_REWORKS];
