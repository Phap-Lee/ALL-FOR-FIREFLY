/**
 * Characters added in HSR 3.2 ("Through the Petals in the Land of Repose"), with their current live kit
 * (checked on nanoka.cc, game version 4.7; no rework and no EX Eidolon):
 *   - Castorice (5★ Remembrance, Quantum): HP-scaling memosprite DPS. The team losing HP fills "Newbud"; her
 *     Ultimate summons Netherwing, who breathes fire with its own HP and soaks HP losses past 1 HP.
 *   - Anaxa (5★ Erudition, Wind): every hit implants a Weakness; at 5+ Weakness Types his Basic ATK / Skill
 *     earns a free extra Skill. His Ultimate gives all seven Weaknesses at once.
 * Kept as one list so src/kits/index.ts only needs one line.
 */
import type { CharacterKit } from '../../core/types';
import { anaxa } from './anaxa';
import { castorice } from './castorice';

export const V3_2_CHARACTERS: CharacterKit[] = [castorice, anaxa];
