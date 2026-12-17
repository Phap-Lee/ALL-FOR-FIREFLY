/**
 * The 5★ characters of HSR 1.0 that were not in the project yet, with their current live kits
 * (checked on nanoka.cc, game version 4.7; Welt uses his 4.2 rework, the live kit):
 *   - the standard banner 5★s: Himeko, Welt, Gepard, Clara, Yanqing, Bailu (Bronya was added earlier);
 *   - Jing Yuan, the second limited 5★ (1.1), after Seele (added earlier).
 * Kept as one list so src/kits/index.ts only needs one line for the whole batch.
 */
import type { CharacterKit } from '../../core/types';
import { bailu } from './bailu';
import { clara } from './clara';
import { gepard } from './gepard';
import { himeko } from './himeko';
import { jingYuan } from './jingyuan';
import { welt } from './welt';
import { yanqing } from './yanqing';

export const V1_0_STANDARD_FIVE_STARS: CharacterKit[] = [himeko, welt, clara, gepard, yanqing, bailu];

export const V1_0_FIVE_STARS: CharacterKit[] = [...V1_0_STANDARD_FIVE_STARS, jingYuan];
