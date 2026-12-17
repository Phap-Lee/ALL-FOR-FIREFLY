/**
 * Registries the engine and UI read. To add content: write the file, import it
 * here, and add it to the list. Nothing else needs to change.
 */
import type { CharacterKit } from '../core/types';
import { bronya } from './characters/bronya';
import { feixiao } from './characters/feixiao';
import { seele } from './characters/seele';
import { V1_0_FOUR_STARS } from './characters/v1-0-four-stars';
import { V1_0_FIVE_STARS } from './characters/v1-0-five-stars';
import { V1_1_CHARACTERS } from './characters/v1-1';
import { V1_2_CHARACTERS } from './characters/v1-2';

export const CHARACTERS: Record<string, CharacterKit> = Object.fromEntries(
  [seele, bronya, feixiao, ...V1_0_FOUR_STARS, ...V1_0_FIVE_STARS, ...V1_1_CHARACTERS, ...V1_2_CHARACTERS].map((k) => [k.id, k]),
);

export { LIGHT_CONES } from './lightcones';
export { RELIC_SETS, PLANAR_SETS } from './relics';
export { ENEMIES } from './enemies';
export * from './runtime';
