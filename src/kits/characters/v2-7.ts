/**
 * Characters added in HSR 2.7 ("A New Venture on the Eighth Dawn"), with their current live kit
 * (checked on nanoka.cc, game version 4.7; no rework and no EX Eidolon):
 *   - Sunday (5★ Harmony, Imaginary): makes one ally and their summon act at once with a DMG Boost and
 *     CRIT Rate, and turns his Ultimate target into "The Beatified" (CRIT DMG from his own).
 *   - Fugue (5★ Nihility, Fire): Break support. Foxian Prayer lets one ally break Toughness of any
 *     Weakness Type at 50%; her Talent adds a second Toughness bar (Cloudflame Luster) and Super Break.
 * Kept as one list so src/kits/index.ts only needs one line.
 */
import type { CharacterKit } from '../../core/types';
import { fugue } from './fugue';
import { sunday } from './sunday';

export const V2_7_CHARACTERS: CharacterKit[] = [sunday, fugue];
