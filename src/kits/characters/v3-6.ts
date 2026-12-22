/**
 * Characters added in HSR 3.6 ("Back to Earth in Evernight"), with their current live kit (checked on nanoka.cc, game version
 * 4.7; no rework and no EX Eidolon):
 *   - Evernight (5★ Remembrance, Ice): Memoria fills up from HP losses and abilities; her memosprite Evey spends it all in one attack.
 *   - Dan Heng • Permansor Terrae (5★ Preservation, Physical): stacking team Shields, and a Souldragon that fights for one ally.
 * Kept as one list so src/kits/index.ts only needs one line.
 */
import type { CharacterKit } from '../../core/types';
import { evernight } from './evernight';
import { permansorTerrae } from './permansorterrae';

export const V3_6_CHARACTERS: CharacterKit[] = [evernight, permansorTerrae];
