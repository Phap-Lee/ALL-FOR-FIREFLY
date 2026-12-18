/**
 * Characters added in HSR 2.3 ("Farewell, Penacony"), with their current live kits (checked on nanoka.cc,
 * game version 4.7):
 *   - Firefly (5★ Destruction, Fire): Complete Combustion state with a fixed-SPD countdown, Fire Weakness
 *     implants, Super Break from her own attacks. Live kit = her 4.2 Novaflare upgrade.
 *   - Jade (5★ Erudition, Quantum): Debt Collector (SPD + Additional DMG on an ally), Charge-based AoE
 *     Follow-up ATK, Pawned Asset stacks.
 * Kept as one list so src/kits/index.ts only needs one line.
 */
import type { CharacterKit } from '../../core/types';
import { firefly } from './firefly';
import { jade } from './jade';

export const V2_3_CHARACTERS: CharacterKit[] = [firefly, jade];
