/**
 * teamPlan.ts — the two choices that depend on who is in the team, not on one character's gear:
 *   - "Buff target": which teammate a support like Bronya or Tingyun buffs (SlotConfig.buffTarget),
 *   - "Ultimate order": who goes first when several Ultimates are ready (FightSettings.ultOrder).
 *
 * Both are stored as SLOT numbers (0 to 3), not as character ids. So you can swap the damage dealer in
 * slot 1 to compare two of them, and Bronya keeps buffing slot 1.
 *
 * Plain functions with no React, tested in __tests__/teamPlan.test.ts. adapter.ts turns the slot
 * numbers into the engine's team positions.
 */
import type { CatalogCharacter } from "./contract";

/** The character in each slot, in slot order. undefined = empty slot. */
export type Lineup = (CatalogCharacter | undefined)[];

/** The slots with a character in them. */
export const filledSlots = (team: Lineup): number[] => team.flatMap((c, i) => (c ? [i] : []));

/** The slots a support can buff: every other slot with a character in it. */
export function buffTargetSlots(team: Lineup, self: number): number[] {
  return filledSlots(team).filter((i) => i !== self);
}

/** The picked buff target, or undefined (= automatic) when that slot is empty now. */
export function activeBuffTarget(team: Lineup, self: number, picked: number | undefined): number | undefined {
  return picked !== undefined && buffTargetSlots(team, self).includes(picked) ? picked : undefined;
}

/** The engine's automatic order: slot order, but Ultimates that give teammates Energy go last. */
export function automaticUltOrder(team: Lineup): number[] {
  const slots = filledSlots(team);
  return [...slots.filter((i) => !team[i]!.ultGivesEnergy), ...slots.filter((i) => team[i]!.ultGivesEnergy)];
}

/**
 * The custom order the fight uses, or undefined for the automatic rule. `slots` = the slots with a character in them.
 * Plain slot order counts as "no order set", so the Energy rule applies then too (lee 2026-12-22).
 * A character added after you made a custom order goes to the end of it.
 */
export function activeUltOrder(slots: number[], custom: number[] | undefined): number[] | undefined {
  if (!custom) return undefined;
  const order = [...custom.filter((i) => slots.includes(i)), ...slots.filter((i) => !custom.includes(i))];
  return order.every((slot, place) => slot === slots[place]) ? undefined : order;
}

/** The order to show: the custom one, else the automatic one. */
export function ultOrderFor(team: Lineup, custom: number[] | undefined): number[] {
  return activeUltOrder(filledSlots(team), custom) ?? automaticUltOrder(team);
}

/** Move the character at `place` one step up (-1) or down (+1). The result is a custom order. */
export function moveUlt(order: number[], place: number, step: -1 | 1): number[] {
  const to = place + step;
  if (to < 0 || to >= order.length) return order;
  const next = [...order];
  [next[place], next[to]] = [next[to]!, next[place]!];
  return next;
}

/** A saved order, or undefined (= automatic) when it is not a list of different slot numbers. */
export function cleanUltOrder(saved: unknown): number[] | undefined {
  if (!Array.isArray(saved) || saved.length === 0) return undefined;
  const ok = saved.every((i) => Number.isInteger(i) && i >= 0) && new Set(saved).size === saved.length;
  return ok ? (saved as number[]) : undefined;
}
