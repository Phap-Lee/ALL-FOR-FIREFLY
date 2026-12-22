/**
 * Characters added in HSR 3.3 ("The Fall at Dawn's Rise"), with their current live kit
 * (checked on nanoka.cc, game version 4.7; no rework and no EX Eidolon):
 *   - Hyacine (5★ Remembrance, Wind): healer whose memosprite Little Ica turns all her healing into damage. It is
 *     never in the Action Order and attacks right after her own abilities.
 *   - Cipher (5★ Nihility, Quantum): records part of the damage the team deals to her "Patron" and pays it out as
 *     True DMG with her Ultimate.
 * Kept as one list so src/kits/index.ts only needs one line.
 */
import type { CharacterKit } from '../../core/types';
import { cipher } from './cipher';
import { hyacine } from './hyacine';

export const V3_3_CHARACTERS: CharacterKit[] = [hyacine, cipher];
