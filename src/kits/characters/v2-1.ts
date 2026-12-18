/**
 * Characters added in HSR 2.1 (the first anniversary patch), with their current live kits (checked on
 * nanoka.cc, game version 4.7):
 *   - Acheron (5★ Nihility, Lightning): Slashed Dream Ultimate fed by everyone's debuffs. Has an EX Eidolon (4.7).
 *   - Aventurine (5★ Preservation, Imaginary): stacking DEF Shields, Blind Bet Follow-Up ATK.
 *   - Gallagher (4★ Abundance, Fire): Besotted (Break DMG taken), heals on hits, Enhanced Basic ATK.
 * None of them has a rework. Kept as one list so src/kits/index.ts only needs one line.
 */
import type { CharacterKit } from '../../core/types';
import { acheron } from './acheron';
import { aventurine } from './aventurine';
import { gallagher } from './gallagher';

export const V2_1_CHARACTERS: CharacterKit[] = [acheron, aventurine, gallagher];
