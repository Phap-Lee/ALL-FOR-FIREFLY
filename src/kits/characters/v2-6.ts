/**
 * Characters added in HSR 2.6 ("Annals of Pinecany's Mappou Age"), with their current live kit
 * (checked on nanoka.cc, game version 4.7; no rework and no EX Eidolon):
 *   - Rappa (5★ Erudition, Imaginary): Break DPS whose Ultimate enters Sealform (extra turn, 3 Enhanced
 *     Basic ATKs that reduce Toughness of any Weakness Type) and whose Talent turns every Weakness Break
 *     in the fight into Charge for a big Break DMG hit.
 * Kept as one list so src/kits/index.ts only needs one line.
 */
import type { CharacterKit } from '../../core/types';
import { rappa } from './rappa';

export const V2_6_CHARACTERS: CharacterKit[] = [rappa];
