/**
 * Characters added in HSR 3.8, with their current live kit (checked on nanoka.cc, game version 4.7; no rework and no EX Eidolon):
 *   - The Dahlia (5★ Nihility, Fire): Super Break support who also makes Super Break work on enemies that are not Broken yet.
 * Kept as one list so src/kits/index.ts only needs one line.
 */
import type { CharacterKit } from '../../core/types';
import { theDahlia } from './thedahlia';

export const V3_8_CHARACTERS: CharacterKit[] = [theDahlia];
