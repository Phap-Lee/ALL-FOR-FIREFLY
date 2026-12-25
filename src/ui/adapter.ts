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
import { ENEMIES, LIGHT_CONES, PLANAR_SETS, RELIC_SETS } from "../kits";
import type { Catalog, SimResult } from "./contract";
import type { FinalStats, SlotConfig } from "./gear";
import { kitOf, realCatalog, realStats, toBuild, traceBonuses, type TraceBonus } from "./realData";
import type { TargetPriority } from "../core/types";
import { activeUltOrder, cleanUltOrder } from "./teamPlan";
import { cleanOverrides, slotRes, slotWeaknesses, type EnemyElementOverrides } from "./enemyRes";

/**
 * One position in the enemy line (the game allows up to 5).
 * `weaknesses` and `res` (from EnemyElementOverrides, rules in enemyRes.ts) override the enemy
 * definition: left out = its own Weaknesses, 0% RES to those and 10% RES to every other element.
 */
export interface EnemySlotConfig extends EnemyElementOverrides {
  /** Enemy definition from src/kits/enemies (e.g. "training-dummy", "fodder-mob"). */
  enemyId: string;
  /** Comes back (fresh, full HP and Toughness) every time it dies, in the same position. */
  respawn: boolean;
  /** Max HP override. Leave out to use the HP written in the enemy definition. */
  hp?: number;
}

export interface FightSettings {
  cycles: number;
  /** The enemy line from left to right, 1 to MAX_ENEMIES entries. */
  enemies: EnemySlotConfig[];
  /** 'expected' averages crits (stable numbers); 'rolled' rolls them with a seed. */
  critMode: "expected" | "rolled";
  /**
   * Who single-target attacks go for: lowest HP % (default), least HP left (kills fodder
   * first, for on-kill testing) or the biggest enemy (Boss/Elite first).
   */
  targeting: TargetPriority;
  /** Who uses their Ultimate first when several are ready: slot numbers, first = highest priority. Left out, or plain slot order = automatic (teamPlan.ts). */
  ultOrder?: number[];
}

export const MAX_ENEMIES = 5;

export const DEFAULT_SETTINGS: FightSettings = {
  cycles: 5,
  enemies: [{ enemyId: "training-dummy", respawn: false }],
  critMode: "expected",
  targeting: "lowestHpPct",
};

/** What a newly added enemy slot starts as: a respawning fodder mob, for on-kill testing. */
export function newEnemySlot(): EnemySlotConfig {
  return { enemyId: "fodder-mob", respawn: true };
}

/**
 * Makes settings loaded from localStorage safe to use. Saves from before the enemy-line
 * editor had `enemyId` + `enemyCount` (N copies of one enemy); those become N slots.
 */
export function normalizeSettings(saved: unknown): FightSettings {
  const s = (saved ?? {}) as Partial<FightSettings> & { enemyId?: string; enemyCount?: number };
  let enemies = Array.isArray(s.enemies) ? s.enemies.filter((e) => e && typeof e.enemyId === "string") : [];
  if (enemies.length === 0 && typeof s.enemyId === "string") {
    const n = Math.max(1, Math.min(MAX_ENEMIES, s.enemyCount ?? 1));
    enemies = Array.from({ length: n }, () => ({ enemyId: s.enemyId!, respawn: false }));
  }
  if (enemies.length === 0) enemies = DEFAULT_SETTINGS.enemies;
  return {
    cycles: typeof s.cycles === "number" ? s.cycles : DEFAULT_SETTINGS.cycles,
    critMode: s.critMode === "rolled" ? "rolled" : "expected",
    targeting: s.targeting === "lowestHp" || s.targeting === "highestRank" ? s.targeting : "lowestHpPct",
    ultOrder: cleanUltOrder(s.ultOrder),
    enemies: enemies.slice(0, MAX_ENEMIES).map((e) => ({ enemyId: e.enemyId, respawn: !!e.respawn, hp: e.hp, ...cleanOverrides(e) })),
  };
}

/**
 * The enemy line as engine input. Each slot gets its own id ("fodder-mob-2" = slot 2) and its own
 * copy of the enemy definition with the slot's HP, Weaknesses and a full RES table (all 7 elements),
 * so the engine never falls back to its 20% default. Respawns reuse the same copy.
 */
export function toEnemyInputs(slots: EnemySlotConfig[]): EnemyInput[] {
  const fallback = Object.values(ENEMIES)[0];
  return slots.flatMap((slot, i) => {
    const base = ENEMIES[slot.enemyId] ?? fallback;
    if (!base) return [];
    const def = {
      ...base,
      baseStats: slot.hp && slot.hp > 0 ? { ...base.baseStats, hp: slot.hp } : base.baseStats,
      weaknesses: slotWeaknesses(slot, base),
      res: slotRes(slot, base),
    };
    return [{ def, id: `${base.id}-${i + 1}`, respawn: slot.respawn }];
  });
}

export function getCatalog(): Catalog {
  return realCatalog();
}

/** Out-of-combat stats for one slot, or null if no character is picked. */
export function statsForSlot(_catalog: Catalog, slot: SlotConfig): FinalStats | null {
  return realStats(slot);
}

/** The part of those stats that comes from the character's stat Traces. */
export function traceBonusesForSlot(slot: SlotConfig): TraceBonus[] {
  return traceBonuses(slot);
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
    const kit = kitOf(slot);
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

  // Slot numbers → positions in the engine's team, which has no empty slots. An empty slot is left out.
  const teamPosition = (slotNumber: number): number[] => {
    const at = slotIndices.indexOf(slotNumber);
    return at >= 0 ? [at] : [];
  };
  team.forEach((member, i) => {
    const { buffTarget, secondTarget } = slots[slotIndices[i]!]!;
    if (buffTarget !== undefined) member.buffTarget = teamPosition(buffTarget)[0];
    if (secondTarget !== undefined) member.secondTarget = teamPosition(secondTarget)[0];
  });
  const ultOrder = activeUltOrder(slotIndices, settings.ultOrder)?.flatMap(teamPosition);

  const enemies = toEnemyInputs(settings.enemies);

  if (team.length === 0) return { result: { maxAv: 0, units: [], events: [] }, slotOf: {} };

  const result = simulate({ team, enemies, cycles: settings.cycles, critMode: settings.critMode, targeting: settings.targeting, ultOrder, seed: 1 });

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
