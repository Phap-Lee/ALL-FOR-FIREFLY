/**
 * Characters added in HSR 3.0 ("Paean of Era Nova"), with their current live kit (checked on nanoka.cc,
 * game version 4.7; no rework and no EX Eidolon):
 *   - The Herta (5★ Erudition, Ice): stacks "Interpretation" on enemies and spends it with her Enhanced
 *     Skill; her Ultimate moves stacks to the strongest enemy. Better with a second Erudition ally.
 *   - Aglaea (5★ Remembrance, Lightning): the first memosprite user. Garmentmaker attacks on its own
 *     turns and gains SPD; in Supreme Stance both make a joint Enhanced Basic ATK.
 * The Remembrance Trailblazer (also 3.0) is in trailblazer.ts with the other Paths.
 * Kept as one list so src/kits/index.ts only needs one line.
 */
import type { CharacterKit } from '../../core/types';
import { aglaea } from './aglaea';
import { theHerta } from './theherta';

export const V3_0_CHARACTERS: CharacterKit[] = [theHerta, aglaea];
