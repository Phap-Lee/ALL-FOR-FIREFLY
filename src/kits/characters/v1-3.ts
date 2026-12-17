/**
 * Characters added in HSR 1.3, with their current live kits (checked on nanoka.cc, game version 4.7):
 *   - Dan Heng • Imbibitor Lunae (5★ Destruction, Imaginary): Enhanced Basic levels, Squama
 *     Sacrosancta, and his EX Eidolon "Moonset Stills the Deep" (4.7) behind the EX checkbox;
 *   - Fu Xuan (5★ Preservation, Quantum): damage distribution (Matrix of Prescience);
 *   - Lynx (4★ Abundance, Quantum): continuous healing and Survival Response.
 * None of them has been reworked. Kept as one list so src/kits/index.ts only needs one line.
 */
import type { CharacterKit } from '../../core/types';
import { fuxuan } from './fuxuan';
import { danhengil } from './imbibitorlunae';
import { lynx } from './lynx';

export const V1_3_CHARACTERS: CharacterKit[] = [danhengil, fuxuan, lynx];
