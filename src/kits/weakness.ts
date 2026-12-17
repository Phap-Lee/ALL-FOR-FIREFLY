/**
 * Weakness implants: an effect that gives an enemy an extra Weakness for a few turns
 * (Silver Wolf's Skill, 1.1). Shared here so later implanters can reuse it.
 *
 * How it works:
 *   - The implant is a debuff on the enemy (so it counts for "number of debuffs" effects and can be
 *     dispelled). Its element is stored in the buff's data as an index into ELEMENTS.
 *   - While the debuff is there, the element is in `target.weaknesses`, so hits of that element
 *     reduce Toughness and can Weakness Break it.
 *   - The enemy's RES to that element does NOT drop to 0%: the engine gives 0% only to the enemy's
 *     native weaknesses (UnitState.nativeWeaknesses). Kits lower the RES with their own modifier.
 *   - When the debuff ends for any reason (expired, dispelled, replaced), `trackImplants` takes the
 *     weakness away again, unless the enemy has it natively or another implant still gives it.
 */
import { ELEMENTS } from '../core/types';
import type { AddBuffOptions, BuffDef, BuffInstance, Element, KitContext, UnitState } from '../core/types';

const COUNTS = 'implantedWeaknessCounts';

function counts(u: UnitState): Record<string, number> {
  const c = (u.data[COUNTS] as Record<string, number> | undefined) ?? {};
  u.data[COUNTS] = c;
  return c;
}

/** Weaknesses the enemy was created with (implants not included). */
export function nativeWeaknesses(u: UnitState): readonly Element[] {
  return u.nativeWeaknesses ?? u.weaknesses;
}

export function isNativeWeakness(u: UnitState, element: Element): boolean {
  return nativeWeaknesses(u).includes(element);
}

/** Element an implant debuff gives (undefined if the buff is not an implant). */
export function implantElement(buff: BuffInstance): Element | undefined {
  const i = buff.data.implantElement;
  return i === undefined ? undefined : ELEMENTS[i];
}

function addWeakness(u: UnitState, element: Element): void {
  const c = counts(u);
  c[element] = (c[element] ?? 0) + 1;
  if (!u.weaknesses.includes(element)) u.weaknesses.push(element);
}

function dropWeakness(u: UnitState, element: Element): void {
  const c = counts(u);
  c[element] = Math.max(0, (c[element] ?? 0) - 1);
  if (c[element] === 0 && !isNativeWeakness(u, element)) {
    const i = u.weaknesses.indexOf(element);
    if (i !== -1) u.weaknesses.splice(i, 1);
  }
}

/**
 * Call once in setup() for each implant debuff id the kit uses. Takes the weakness away again when
 * the debuff ends, however it ends.
 */
export function trackImplants(ctx: KitContext, buffId: string): void {
  ctx.on('buffRemoved', ({ buff }) => {
    if (buff.def.id !== buffId) return;
    const el = implantElement(buff);
    const holder = ctx.api.unit(buff.holderId);
    if (el && holder) dropWeakness(holder, el);
  });
}

/**
 * Give `target` the debuff `def` and the Weakness `element` with it. An older copy of the same
 * debuff is removed first (its weakness goes with it), so each source keeps only its latest implant.
 * Roll any chance BEFORE calling this: the implant itself always lands.
 */
export function implantWeakness(
  ctx: KitContext,
  target: UnitState,
  element: Element,
  def: BuffDef,
  opts: Partial<AddBuffOptions> = {},
): BuffInstance {
  ctx.api.removeBuff(target, def.id);
  addWeakness(target, element);
  return ctx.api.addBuff(target, { ...def, kind: 'debuff' }, {
    source: ctx.self,
    ...opts,
    data: { ...(opts.data ?? {}), implantElement: ELEMENTS.indexOf(element) },
  });
}
