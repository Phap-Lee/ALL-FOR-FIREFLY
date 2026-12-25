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
import { V1_3_CHARACTERS } from './characters/v1-3';
import { V1_4_CHARACTERS } from './characters/v1-4';
import { V1_5_CHARACTERS } from './characters/v1-5';
import { V1_6_CHARACTERS } from './characters/v1-6';
import { V2_0_CHARACTERS } from './characters/v2-0';
import { V2_1_CHARACTERS } from './characters/v2-1';
import { V2_2_CHARACTERS } from './characters/v2-2';
import { V2_3_CHARACTERS } from './characters/v2-3';
import { V2_4_CHARACTERS } from './characters/v2-4';
import { V2_5_CHARACTERS } from './characters/v2-5';
import { V2_6_CHARACTERS } from './characters/v2-6';
import { V2_7_CHARACTERS } from './characters/v2-7';
import { V3_0_CHARACTERS } from './characters/v3-0';
import { V3_1_CHARACTERS } from './characters/v3-1';
import { V3_2_CHARACTERS } from './characters/v3-2';
import { V3_3_CHARACTERS } from './characters/v3-3';
import { V3_4_CHARACTERS } from './characters/v3-4';
import { V3_5_CHARACTERS } from './characters/v3-5';
import { V3_6_CHARACTERS } from './characters/v3-6';
import { V3_7_CHARACTERS } from './characters/v3-7';
import { V3_8_CHARACTERS } from './characters/v3-8';
import { V4_0_CHARACTERS } from './characters/v4-0';
import { V4_1_CHARACTERS } from './characters/v4-1';
import { V4_2_CHARACTERS } from './characters/v4-2';
import { V4_3_CHARACTERS } from './characters/v4-3';
import { V4_4_CHARACTERS } from './characters/v4-4';
import { V4_5_CHARACTERS } from './characters/v4-5';
import { V4_6_CHARACTERS } from './characters/v4-6';
import { V4_7_CHARACTERS } from './characters/v4-7';
import { V4_8_CHARACTERS } from './characters/v4-8';
import { V5_0_CHARACTERS, V5_0_REWORKS } from './characters/v5-0';
import { TRAILBLAZERS } from './characters/trailblazer';

export const CHARACTERS: Record<string, CharacterKit> = Object.fromEntries(
  [seele, bronya, feixiao, ...V1_0_FOUR_STARS, ...V1_0_FIVE_STARS, ...V1_1_CHARACTERS, ...V1_2_CHARACTERS, ...V1_3_CHARACTERS, ...V1_4_CHARACTERS, ...V1_5_CHARACTERS, ...V1_6_CHARACTERS, ...V2_0_CHARACTERS, ...V2_1_CHARACTERS, ...V2_2_CHARACTERS, ...V2_3_CHARACTERS, ...V2_4_CHARACTERS, ...V2_5_CHARACTERS, ...V2_6_CHARACTERS, ...V2_7_CHARACTERS, ...V3_0_CHARACTERS, ...V3_1_CHARACTERS, ...V3_2_CHARACTERS, ...V3_3_CHARACTERS, ...V3_4_CHARACTERS, ...V3_5_CHARACTERS, ...V3_6_CHARACTERS, ...V3_7_CHARACTERS, ...V3_8_CHARACTERS, ...V4_0_CHARACTERS, ...V4_1_CHARACTERS, ...V4_2_CHARACTERS, ...V4_3_CHARACTERS, ...V4_4_CHARACTERS, ...V4_5_CHARACTERS, ...V4_6_CHARACTERS, ...V4_7_CHARACTERS, ...V4_8_CHARACTERS, ...V5_0_CHARACTERS, ...TRAILBLAZERS].map((k) => [k.id, k]),
);

/** Beta reworks by the id of the live kit they replace while the slot's "Beta changes" checkbox is on. */
export const BETA_KITS: Record<string, CharacterKit> = Object.fromEntries(V5_0_REWORKS.map((k) => [k.id, k]));

export { LIGHT_CONES } from './lightcones';
export { RELIC_SETS, PLANAR_SETS } from './relics';
export { ENEMIES } from './enemies';
export * from './runtime';
