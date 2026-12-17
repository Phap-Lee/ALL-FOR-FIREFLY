/**
 * enemyRes.ts — the rules for an enemy slot's Weaknesses and elemental RES (lee, 2026-12-17).
 *
 * Each enemy slot in the Fight panel can pick its own Weaknesses and RES, on top of the enemy
 * definition in src/kits/enemies:
 *
 *   - `weaknesses` left out  → the enemy definition's Weaknesses.
 *   - An element it is weak to       → 0% RES   (WEAK_RES)
 *   - An element it is NOT weak to   → 10% RES  (DEFAULT_RES, lee's number; the engine's own
 *                                                fallback is 20%, but the UI always sends a value)
 *   - `res[element]` set             → that number instead (you typed it in the RES box).
 *
 * Ticking or unticking a Weakness clears that element's typed RES, so it snaps back to 0% / 10%.
 *
 * The engine gets a copy of the enemy definition with `weaknesses` and a full `res` table
 * (adapter.ts → toEnemyInputs). That keeps Silver Wolf right: the engine gives 0% RES only to
 * the enemy's own Weaknesses, and an implanted Weakness keeps whatever RES is listed here.
 *
 * All RES numbers are fractions (0.1 = 10%), like everywhere else in the project.
 */
import { ELEMENTS, type Element, type EnemyDef } from "../core/types";

/** RES to an element the enemy is not weak to, unless you type another number. */
export const DEFAULT_RES = 0.1;
/** RES to an element the enemy is weak to. */
export const WEAK_RES = 0;
/** The RES box allows -100% .. 100% (a negative RES means the enemy takes extra damage). */
export const RES_MIN = -1;
export const RES_MAX = 1;

/** The part of an enemy slot these rules read (EnemySlotConfig in adapter.ts has these fields). */
export interface EnemyElementOverrides {
  /** Weaknesses of this slot. Left out = the enemy definition's. */
  weaknesses?: Element[];
  /** RES you typed per element (fractions). Missing elements use 0% (weak) or 10% (not weak). */
  res?: Partial<Record<Element, number>>;
}

/** Display name for an element id: "lightning" → "Lightning". */
export const elementName = (e: Element) => e.charAt(0).toUpperCase() + e.slice(1);

/** The slot's Weaknesses, in the game's element order (Physical, Fire, Ice, ...). */
export function slotWeaknesses(slot: EnemyElementOverrides, def: EnemyDef | undefined): Element[] {
  const list = slot.weaknesses ?? def?.weaknesses ?? [];
  return ELEMENTS.filter((e) => list.includes(e));
}

/** RES before any typed number: 0% if weak, else the definition's listed RES, else 10%. */
export function defaultRes(element: Element, weak: boolean, def: EnemyDef | undefined): number {
  if (weak) return WEAK_RES;
  return def?.res?.[element] ?? DEFAULT_RES;
}

/** The full RES table the engine gets: every element has a number. */
export function slotRes(slot: EnemyElementOverrides, def: EnemyDef | undefined): Record<Element, number> {
  const weak = slotWeaknesses(slot, def);
  const out = {} as Record<Element, number>;
  for (const e of ELEMENTS) out[e] = slot.res?.[e] ?? defaultRes(e, weak.includes(e), def);
  return out;
}

/** Ticks / unticks one Weakness and clears that element's typed RES (so it follows the new default). */
export function toggleWeakness(
  slot: EnemyElementOverrides,
  def: EnemyDef | undefined,
  element: Element,
): EnemyElementOverrides {
  const current = slotWeaknesses(slot, def);
  const weaknesses = current.includes(element) ? current.filter((e) => e !== element) : [...current, element];
  const res = { ...slot.res };
  delete res[element];
  return { weaknesses: ELEMENTS.filter((e) => weaknesses.includes(e)), res };
}

/** Sets the typed RES of one element. `undefined` clears it (back to the 0% / 10% default). */
export function setRes(slot: EnemyElementOverrides, element: Element, value: number | undefined): EnemyElementOverrides {
  const res = { ...slot.res };
  if (value === undefined || !Number.isFinite(value)) delete res[element];
  else res[element] = Math.max(RES_MIN, Math.min(RES_MAX, value));
  return { ...slot, res };
}

/** True when the slot uses the enemy's own Weaknesses and no typed RES (the "Reset" button is then hidden). */
export function isDefault(slot: EnemyElementOverrides): boolean {
  return slot.weaknesses === undefined && Object.keys(slot.res ?? {}).length === 0;
}

/** Cleans saved data: unknown elements and non-numbers are dropped. */
export function cleanOverrides(saved: { weaknesses?: unknown; res?: unknown }): EnemyElementOverrides {
  const out: EnemyElementOverrides = {};
  if (Array.isArray(saved.weaknesses)) {
    out.weaknesses = ELEMENTS.filter((e) => (saved.weaknesses as unknown[]).includes(e));
  }
  if (saved.res && typeof saved.res === "object") {
    const res: Partial<Record<Element, number>> = {};
    for (const e of ELEMENTS) {
      const v = (saved.res as Record<string, unknown>)[e];
      if (typeof v === "number" && Number.isFinite(v)) res[e] = Math.max(RES_MIN, Math.min(RES_MAX, v));
    }
    if (Object.keys(res).length > 0) out.res = res;
  }
  return out;
}
