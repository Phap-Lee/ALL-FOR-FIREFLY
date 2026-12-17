/**
 * Characters added in HSR 1.2, with their current live kits (checked on nanoka.cc, game version 4.7):
 *   - Blade (5★ Destruction, Wind): his reworked kit (nanoka "enhanced"), all damage on Max HP;
 *   - Kafka (5★ Nihility, Lightning): her reworked kit (nanoka "enhanced"), DoT detonation;
 *   - Luka (4★ Nihility, Physical): Bleed and Bleed detonation.
 * Kept as one list so src/kits/index.ts only needs one line for the whole batch.
 */
import type { CharacterKit } from '../../core/types';
import { blade } from './blade';
import { kafka } from './kafka';
import { luka } from './luka';

export const V1_2_CHARACTERS: CharacterKit[] = [blade, kafka, luka];
