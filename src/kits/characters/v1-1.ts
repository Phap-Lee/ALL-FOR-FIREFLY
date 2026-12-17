/**
 * Characters added in HSR 1.1, with their current live kits (checked on nanoka.cc, game version 4.7):
 *   - Silver Wolf (5★ Nihility, Quantum): her 3.4 Novaflare rework, the live kit;
 *   - Luocha (5★ Abundance, Imaginary);
 *   - Yukong (4★ Harmony, Imaginary).
 * Jing Yuan also came out in 1.1 but was added with the 1.0 5★ batch (jingyuan.ts).
 * Kept as one list so src/kits/index.ts only needs one line for the whole batch.
 */
import type { CharacterKit } from '../../core/types';
import { luocha } from './luocha';
import { silverWolf } from './silverwolf';
import { yukong } from './yukong';

export const V1_1_CHARACTERS: CharacterKit[] = [silverWolf, luocha, yukong];
