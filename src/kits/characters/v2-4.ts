/**
 * Characters added in HSR 2.4 ("Finest Duel Under the Pristine Blue"), with their current live kits
 * (checked on nanoka.cc, game version 4.7; none of them has a rework or an EX Eidolon):
 *   - Yunli (5★ Destruction, Physical): Counter DPS. Her Ultimate gives Parry + Taunt; being attacked
 *     then launches "Intuit: Cull", otherwise "Intuit: Slash" goes off when the next turn ends.
 *   - Jiaoqiu (5★ Nihility, Fire): Ashen Roast stacks (Vulnerability + counts as Burn + Fire DoT) and an
 *     Ultimate Zone (Ultimate DMG taken, more stacks when enemies act).
 *   - March 7th (The Hunt) (4★ Hunt, Imaginary): follows a "Shifu" ally, Charge -> Enhanced Basic ATK.
 * Kept as one list so src/kits/index.ts only needs one line.
 */
import type { CharacterKit } from '../../core/types';
import { jiaoqiu } from './jiaoqiu';
import { march7thHunt } from './march7th-hunt';
import { yunli } from './yunli';

export const V2_4_CHARACTERS: CharacterKit[] = [yunli, jiaoqiu, march7thHunt];
