/**
 * Enemies. Numbers here are inputs you set to match the content you want to
 * test (Memory of Chaos, Apocalyptic Shadow, ...). DEF defaults to 200 + 10 * level.
 */
import type { EnemyDef } from '../../core/types';

/**
 * Practice target. On its turn it attacks the team at random with a single-target, Blast or AoE
 * attack, aiming by aggro (or at whoever Taunted it). Hits take HP (never below 1), give Energy
 * and set off "when hit" effects. Defaults roughly match a Lv95 endgame elite. Edit freely.
 */
export const trainingDummy: EnemyDef = {
  id: 'training-dummy',
  name: 'Training Dummy (Lv95 elite)',
  rank: 'elite',
  meta: {
    gameVersion: '4.2',
    status: 'custom',
    sources: [],
    notes: ['Custom target, not a real enemy. HP is large so the fight lasts a full cycle count.'],
  },
  level: 95,
  baseStats: { hp: 1_000_000, atk: 1000, spd: 158 },
  toughness: 160,
  weaknesses: ['quantum', 'wind', 'fire'],
  res: {},
  effectRes: 0.3,
  hitEnergy: 10, // Every ally its attack hits gains 10 Energy.
  // Equal chances of single target, Blast and AoE (lee, 2026-12-17). Set a weight to 0 to remove one.
  attackPattern: { single: 1, blast: 1, aoe: 1 },
  // % of its ATK per ally hit. Placeholders, kept as the baseline (lee 2026-12-22); set them to match a real enemy.
  attackMultiplier: { single: 2.5, blast: 1.5, blastAdjacent: 0.75, aoe: 1 },
  attackElement: 'physical',
};

/**
 * Boss preset (lee 2026-12-22): the Training Dummy with boss defences, so the two are easy to compare. Only Effect
 * RES (40%), Toughness and the rank differ. lee gave 160 to 240 Toughness; 200 is the middle, change it here.
 */
export const bossDummy: EnemyDef = {
  ...trainingDummy,
  id: 'boss-dummy',
  name: 'Boss Dummy (Lv95 boss)',
  rank: 'boss',
  meta: {
    gameVersion: '4.7',
    status: 'custom',
    sources: [],
    notes: ['Custom target, not a real enemy. The Training Dummy with 40% Effect RES and 200 Toughness (real bosses: about 160 to 240).'],
  },
  toughness: 200,
  effectRes: 0.4,
};

/** Weak adds for testing kill-based kits like Seele (Resurgence) without changing the dummy. */
export const fodderMob: EnemyDef = {
  id: 'fodder-mob',
  name: 'Fodder Mob (Lv95 normal)',
  rank: 'normal',
  meta: { gameVersion: '4.2', status: 'custom', sources: [], notes: ['Custom low-HP target for kill triggers.'] },
  level: 95,
  baseStats: { hp: 60_000, atk: 600, spd: 132 },
  toughness: 20,
  weaknesses: ['quantum', 'wind'],
  effectRes: 0.2,
  attackPattern: { single: 1, blast: 1, aoe: 1 },
  attackMultiplier: { single: 2.5, blast: 1.5, blastAdjacent: 0.75, aoe: 1 },
  attackElement: 'physical',
};

export const ENEMIES: Record<string, EnemyDef> = Object.fromEntries(
  [trainingDummy, bossDummy, fodderMob].map((e) => [e.id, e]),
);
