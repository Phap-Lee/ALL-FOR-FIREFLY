/**
 * Every 4★ character released in HSR 1.0, with their current live kits (checked on nanoka.cc,
 * game version 4.7). None of them has a rework ("enhanced" kit) in the live game or the 4.7.55 beta.
 * Kept as one list so src/kits/index.ts only needs one line for the whole batch.
 */
import type { CharacterKit } from '../../core/types';
import { arlan } from './arlan';
import { asta } from './asta';
import { danHeng } from './danheng';
import { herta } from './herta';
import { hook } from './hook';
import { march7th } from './march7th';
import { natasha } from './natasha';
import { pela } from './pela';
import { qingque } from './qingque';
import { sampo } from './sampo';
import { serval } from './serval';
import { sushang } from './sushang';
import { tingyun } from './tingyun';

export const V1_0_FOUR_STARS: CharacterKit[] = [
  march7th, danHeng, arlan, asta, herta, serval, natasha, pela, sampo, hook, qingque, tingyun, sushang,
];
