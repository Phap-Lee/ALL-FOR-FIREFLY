/**
 * adapter.ts — the single seam between the UI and the engine/kit data.
 *
 * Right now it uses the placeholder catalog and engine in ./placeholder.
 * When the real pieces land, only this file changes:
 *   - getCatalog() reads the registries from src/kits/index.ts
 *   - runFight() builds the engine's TeamMemberInput/EnemyInput from src/core/types.ts
 *     and calls simulate() from src/engine/index.ts
 * The components and charts never import the engine directly.
 */
import type { Catalog, SimResult } from "./contract";
import { finalStats, relicBonuses, type FinalStats, type SlotConfig } from "./gear";
import { avForCycles } from "./metrics";
import { PLACEHOLDER_CATALOG } from "./placeholder/catalog";
import { simulatePlaceholder } from "./placeholder/engine";

export const USING_PLACEHOLDER = true;

export interface FightSettings {
  cycles: number;
  enemyCount: number;
  enemyLevel: number;
  /** Enemies weak to the team's elements (0% RES) vs not (20% RES). */
  weakToTeam: boolean;
  enemySpd: number;
}

export const DEFAULT_SETTINGS: FightSettings = {
  cycles: 5,
  enemyCount: 1,
  enemyLevel: 95,
  weakToTeam: true,
  enemySpd: 132,
};

export function getCatalog(): Catalog {
  return PLACEHOLDER_CATALOG;
}

/** Out-of-combat stats for one slot, or null if no character is picked. */
export function statsForSlot(catalog: Catalog, slot: SlotConfig): FinalStats | null {
  const char = catalog.characters.find((c) => c.id === slot.characterId);
  if (!char) return null;
  const cone = catalog.lightCones.find((l) => l.id === slot.lightConeId);
  return finalStats(char, cone, relicBonuses(slot));
}

export function runFight(catalog: Catalog, slots: SlotConfig[], settings: FightSettings): SimResult {
  const team = slots.flatMap((slot, i) => {
    const char = catalog.characters.find((c) => c.id === slot.characterId);
    const stats = statsForSlot(catalog, slot);
    if (!char || !stats) return [];
    // Unit id includes the slot so two copies of a test character stay distinct.
    return [{ id: `slot${i + 1}_${char.id}`, characterId: char.id, name: char.name, stats }];
  });
  return simulatePlaceholder({
    team,
    enemies: {
      count: settings.enemyCount,
      level: settings.enemyLevel,
      weak: settings.weakToTeam,
      spd: settings.enemySpd,
    },
    maxAv: avForCycles(settings.cycles),
  });
}
