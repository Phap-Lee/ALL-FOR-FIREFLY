/**
 * Characters added in HSR 4.0, the first ones of the Path of Elation, with their current live kit (checked on nanoka.cc, game version
 * 4.7; no rework and no EX Eidolon):
 *   - Yao Guang (5★ Elation, Physical): shares her Elation, gives Aha an extra turn, adds Elation DMG to every attack of the team.
 *   - Sparxie (5★ Elation, Fire): spends Skill Points in a livestream to charge her Enhanced Basic ATK.
 * What all Elation kits share is in src/kits/elation.ts and docs/ENGINE.md 5z.
 */
import type { CharacterKit } from '../../core/types';
import { sparxie } from './sparxie';
import { yaoGuang } from './yaoguang';

export const V4_0_CHARACTERS: CharacterKit[] = [yaoGuang, sparxie];
