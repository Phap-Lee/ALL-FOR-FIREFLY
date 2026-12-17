/**
 * Characters added in HSR 1.4, with their current live kits (checked on nanoka.cc, game version 4.7):
 *   - Jingliu (5★ Destruction, Ice): her REWORK (Max HP scaling, Moonlight, Syzygy limit 4);
 *   - Topaz & Numby (5★ The Hunt, Fire): Follow-Up ATKs, the summon Numby, Proof of Debt;
 *   - Guinaifen (4★ Nihility, Fire): Burn, Burn detonation, Firekiss.
 * None of them has an EX Eidolon. Kept as one list so src/kits/index.ts only needs one line.
 */
import type { CharacterKit } from '../../core/types';
import { guinaifen } from './guinaifen';
import { jingliu } from './jingliu';
import { topaz } from './topaz';

export const V1_4_CHARACTERS: CharacterKit[] = [jingliu, topaz, guinaifen];
