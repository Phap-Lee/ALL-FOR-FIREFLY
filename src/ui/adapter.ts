/**
 * adapter.ts — the single seam between the UI and the engine/kit data.
 *
 *   UI state (SlotConfig[], FightSettings)
 *     → TeamMemberInput[] / EnemyInput[]   (engine/battle.ts, built from src/kits registries)
 *     → simulate()                         (engine/index.ts)
 *     → SimResult                          (the shape in contract.ts)
 *
 * The components and charts never import the engine directly.
 */
import { simulate, type EnemyInput, type TeamMemberInput } from "../engine";
import { CHARACTERS, ENEMIES, LIGHT_CONES, PLANAR_SETS, RELIC_SETS } from "../kits";
import type { Catalog, SimResult } from "./contract";
import type { FinalStats, SlotConfig } from "./gear";
import { realCatalog, realStats, toBuild } from "./realData";

export interface FightSettings {
  cycles: number;
  /** Enemy definition from src/kits/enemies. */
  enemyId: string;
  enemyCount: number;
  /** 'expected' averages crits (stable numbers); 'rolled' rolls them with a seed. */
  critMode: "expected" | "rolled";
}

export const DEFAULT_SETTINGS: FightSettings = {
  cycles: 5,
  enemyId: "training-dummy",
  enemyCount: 1,
  critMode: "expected",
};

export function getCatalog(): Catalog {
  return realCatalog();
}

/** Out-of-combat stats for one slot, or null if no character is picked. */
export function statsForSlot(_catalog: Catalog, slot: SlotConfig): FinalStats | null {
  return realStats(slot);
}

export interface FightRun {
  result: SimResult;
  /** Which team slot (0–3) each ally unit id came from, so colours follow the slot. */
  slotOf: Record<string, number>;
}

export function runFight(slots: SlotConfig[], settings: FightSettings): FightRun {
  const team: TeamMemberInput[] = [];
  const slotIndices: number[] = [];
  slots.forEach((slot, i) => {
    const kit = slot.characterId ? CHARACTERS[slot.characterId] : undefined;
    if (!kit) return;
    const build = toBuild(slot, kit);
    team.push({
      kit,
      build,
      lightCone: build.lightCone ? LIGHT_CONES[build.lightCone.id] : undefined,
      relicSets: build.relicSets.flatMap((s) => RELIC_SETS[s.id] ?? PLANAR_SETS[s.id] ?? []),
    });
    slotIndices.push(i);
  });

  const def = ENEMIES[settings.enemyId] ?? Object.values(ENEMIES)[0];
  const enemies: EnemyInput[] = def
    ? Array.from({ length: settings.enemyCount }, (_, i) => ({ def, id: `${def.id}-${i + 1}` }))
    : [];

  if (team.length === 0) return { result: { maxAv: 0, units: [], events: [] }, slotOf: {} };

  const result = simulate({ team, enemies, cycles: settings.cycles, critMode: settings.critMode, seed: 1 });

  // The engine names each character's unit after its kit id ("seele", or "seele-2" for a
  // second copy) and adds them in the order we passed. Match them up in that order.
  // Anything else on the ally side (a summon, say) takes the colour of the slot it came after.
  const slotOf: Record<string, number> = {};
  let next = 0;
  let lastSlot = 0;
  for (const u of result.units.filter((x) => x.kind === "ally")) {
    const member = team[next];
    if (member && (u.id === member.kit.id || u.id.startsWith(`${member.kit.id}-`))) {
      lastSlot = slotIndices[next] ?? 0;
      next++;
    }
    slotOf[u.id] = lastSlot;
  }
  return { result, slotOf };
}
