/**
 * teamPlan.ts — the two choices that depend on who is in the team, not on one character's gear:
 *   - "Buff target": which teammate a support like Bronya or Tingyun buffs (SlotConfig.buffTarget), or which one or two
 *     teammates use Himeko • Nova's Assist Skill (SlotConfig.secondTarget is the second one),
 *   - "Ultimate order": who goes first when several Ultimates are ready (FightSettings.ultOrder).
 *
 * Both are stored as SLOT numbers (0 to 3), not as character ids. So you can swap the damage dealer in
 * slot 1 to compare two of them, and Bronya keeps buffing slot 1.
 *
 * Plain functions with no React, tested in __tests__/teamPlan.test.ts. adapter.ts turns the slot
 * numbers into the engine's team positions.
 */
import type { CatalogCharacter } from "./contract";
import type { SlotConfig } from "./gear";

/** The character in each slot, in slot order. undefined = empty slot. */
export type Lineup = (CatalogCharacter | undefined)[];

/** The slots with a character in them. */
export const filledSlots = (team: Lineup): number[] => team.flatMap((c, i) => (c ? [i] : []));

/** The slot of the Finality Leader (5.0 beta): the first Finality character in the lineup, as in the engine. */
export function finalityLeaderSlot(team: Lineup): number | undefined {
  return filledSlots(team).find((i) => team[i]!.path === "Finality");
}

/** The slots a support can buff: every other slot with a character in it, but nobody who always acts alone if it costs a turn. */
export function buffTargetSlots(team: Lineup, self: number): number[] {
  const spendsTurn = team[self]?.buffTarget?.spendsTurn;
  return filledSlots(team).filter((i) => i !== self && !(spendsTurn && team[i]!.actsAutomatically));
}

/** The picked buff target, or undefined (= automatic) when that slot is empty now. */
export function activeBuffTarget(team: Lineup, self: number, picked: number | undefined): number | undefined {
  return picked !== undefined && buffTargetSlots(team, self).includes(picked) ? picked : undefined;
}

/** True when this support may have two teammates picked at this Eidolon (BuffTargetDef.secondFrom). */
export function allowsSecondTarget(team: Lineup, self: number, eidolon: number): boolean {
  return eidolon >= (team[self]?.buffTarget?.secondFrom ?? Infinity);
}

/**
 * The picks that count now, at most two; an empty list = automatic. If the first pick's slot is empty, the second one moves up.
 * The engine does the same (Battle.assignBuffTargets), so the dropdowns show what the fight uses.
 */
export function activeTargets(team: Lineup, self: number, slot: Pick<SlotConfig, "buffTarget" | "secondTarget" | "eidolon">): number[] {
  const picks = [slot.buffTarget, allowsSecondTarget(team, self, slot.eidolon) ? slot.secondTarget : undefined];
  return [...new Set(picks.flatMap((p) => activeBuffTarget(team, self, p) ?? []))];
}

/**
 * The engine's automatic order when everyone fills up together: slot order, but Tingyun and Sunday go right behind their
 * buff target and Huohuo goes behind the whole team. `targets` = the picked buff target of each slot. Without a pick the
 * kit chooses during the fight, so the list then shows that support behind everyone it could choose.
 * Same steps as Battle.holdEnergyUlts; a test compares the two for every seating.
 */
export function automaticUltOrder(team: Lineup, targets: (number | undefined)[]): number[] {
  const order = filledSlots(team);
  const gives = (i: number) => team[i]!.ultGivesEnergy;
  const waitsFor = (giver: number, other: number): boolean => {
    if (giver === other) return false;
    if (gives(giver) === "team" || targets[giver] === undefined) return !gives(other);
    return targets[giver] === other && !(gives(other) === "one" && targets[other] === giver); // not if they picked each other
  };
  const givers = order.filter(gives).reverse(); // last one first, so two with the same target keep their slot order
  for (const _round of givers) {
    for (const giver of givers) {
      const last = Math.max(...order.map((other, place) => (waitsFor(giver, other) ? place : -1)));
      const at = order.indexOf(giver);
      if (last > at) {
        order.splice(at, 1);
        order.splice(last, 0, giver); // right behind the last one it waits for
      }
    }
  }
  return order;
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
export function ultOrderFor(team: Lineup, targets: (number | undefined)[], custom: number[] | undefined): number[] {
  return activeUltOrder(filledSlots(team), custom) ?? automaticUltOrder(team, targets);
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
