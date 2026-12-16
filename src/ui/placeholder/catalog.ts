/**
 * PLACEHOLDER CATALOG — not game data.
 *
 * Generic archetypes so the UI can be built and tested before the kit thread's
 * registries (src/kits/index.ts) exist. Every number here is invented.
 * adapter.ts swaps this for the real catalog; delete this folder once it does.
 */
import type { Catalog } from "../contract";

export const PLACEHOLDER_CATALOG: Catalog = {
  characters: [
    { id: "ph_hunt", name: "Test Hunt DPS", path: "The Hunt", element: "Quantum", rarity: 5, base: { hp: 1050, atk: 650, def: 480, spd: 105, taunt: 75 } },
    { id: "ph_erudition", name: "Test Erudition DPS", path: "Erudition", element: "Fire", rarity: 5, base: { hp: 1000, atk: 620, def: 460, spd: 97, taunt: 75 } },
    { id: "ph_harmony", name: "Test Harmony Buffer", path: "Harmony", element: "Wind", rarity: 5, base: { hp: 1100, atk: 530, def: 500, spd: 101, taunt: 100 } },
    { id: "ph_nihility", name: "Test Nihility Debuffer", path: "Nihility", element: "Lightning", rarity: 4, base: { hp: 1000, atk: 560, def: 450, spd: 100, taunt: 100 } },
    { id: "ph_abundance", name: "Test Abundance Healer", path: "Abundance", element: "Imaginary", rarity: 5, base: { hp: 1250, atk: 500, def: 450, spd: 105, taunt: 100 } },
    { id: "ph_preservation", name: "Test Preservation Shielder", path: "Preservation", element: "Ice", rarity: 4, base: { hp: 1200, atk: 450, def: 620, spd: 95, taunt: 150 } },
  ],
  lightCones: [
    { id: "ph_lc_dps", name: "Test DPS Light Cone", path: "The Hunt", rarity: 5, base: { hp: 950, atk: 640, def: 460 } },
    { id: "ph_lc_eru", name: "Test Erudition Light Cone", path: "Erudition", rarity: 5, base: { hp: 950, atk: 640, def: 460 } },
    { id: "ph_lc_support", name: "Test Support Light Cone", path: "Harmony", rarity: 4, base: { hp: 950, atk: 480, def: 330 } },
    { id: "ph_lc_nihility", name: "Test Nihility Light Cone", path: "Nihility", rarity: 4, base: { hp: 950, atk: 480, def: 330 } },
    { id: "ph_lc_sustain", name: "Test Sustain Light Cone", path: "Abundance", rarity: 4, base: { hp: 1060, atk: 420, def: 400 } },
  ],
  relicSets: [
    { id: "ph_set_dps", name: "Test 4pc: DMG set (no effect yet)", kind: "relic" },
    { id: "ph_set_spd", name: "Test 4pc: SPD set (no effect yet)", kind: "relic" },
  ],
  planarSets: [
    { id: "ph_planar_crit", name: "Test 2pc: CRIT planar (no effect yet)", kind: "planar" },
    { id: "ph_planar_er", name: "Test 2pc: Energy planar (no effect yet)", kind: "planar" },
  ],
};
