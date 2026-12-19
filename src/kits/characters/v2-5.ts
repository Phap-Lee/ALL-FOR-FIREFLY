/**
 * Characters added in HSR 2.5 ("Flying Aureus Shot to Lupine Rue"), with their current live kits
 * (checked on nanoka.cc, game version 4.7; none of them has a rework or an EX Eidolon):
 *   - Feixiao (5★ Hunt, Wind): already in the project as one of the first sample kits (feixiao.ts),
 *     registered on its own in src/kits/index.ts.
 *   - Lingsha (5★ Abundance, Fire): Break-scaling healer whose summon Fuyuan attacks with a set number
 *     of actions; Befog raises Break DMG taken.
 *   - Moze (4★ Hunt, Lightning): marks Prey, goes Departed (off the field and the Action Order) and
 *     follows up on the team's attacks on Prey.
 * Kept as one list so src/kits/index.ts only needs one line.
 */
import type { CharacterKit } from '../../core/types';
import { lingsha } from './lingsha';
import { moze } from './moze';

export const V2_5_CHARACTERS: CharacterKit[] = [lingsha, moze];
