/**
 * Registries the engine and UI read. To add content: write the file, import it
 * here, and add it to the list. Nothing else needs to change.
 */
import type { CharacterKit } from '../core/types';
import { bronya } from './characters/bronya';
import { feixiao } from './characters/feixiao';
import { seele } from './characters/seele';

export const CHARACTERS: Record<string, CharacterKit> = Object.fromEntries(
  [seele, bronya, feixiao].map((k) => [k.id, k]),
);

export { LIGHT_CONES } from './lightcones';
export { RELIC_SETS, PLANAR_SETS } from './relics';
export { ENEMIES } from './enemies';
export * from './runtime';
