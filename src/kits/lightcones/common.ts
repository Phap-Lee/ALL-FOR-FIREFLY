/**
 * Shared bits for light cone files. Each Path has its own file (hunt.ts, erudition.ts, ...);
 * index.ts collects them into the LIGHT_CONES registry.
 */
import type { BuffDef, KitMeta, LightConeContext, UnitState } from '../../core/types';

/** Live data version the numbers were checked against (nanoka.cc `hsr.live`). */
export const LIVE = '4.7';

export const nanokaLightCone = (id: number) => `https://static.nanoka.cc/hsr/${LIVE}/en/lightcone/${id}.json`;

/**
 * meta for a live light cone: nanoka id (also its in-game id), the version it came out in,
 * and any guesses made while reading the text.
 */
export function lcMeta(id: number, releasedIn: string, guesses?: string[], notes?: string[]): KitMeta {
  return {
    gameVersion: LIVE,
    releasedIn,
    status: 'live',
    sources: [nanokaLightCone(id)],
    ...(guesses ? { guesses } : {}),
    ...(notes ? { notes } : {}),
  };
}

/** Add a buff to the wearer. */
export function buffSelf(ctx: LightConeContext, def: BuffDef, stacks?: number): void {
  ctx.api.addBuff(ctx.self, def, { source: ctx.self, stacks });
}

/** Run `fn` whenever the wearer lands a killing blow. */
export function onKill(ctx: LightConeContext, fn: (victim: UnitState) => void): void {
  ctx.on('unitDefeated', ({ unit, killer }) => {
    if (killer?.id === ctx.self.id && unit.side !== ctx.self.side) fn(unit);
  });
}

/** Run `fn` whenever an enemy attack lands on the wearer. */
export function onAttacked(ctx: LightConeContext, fn: (attacker: UnitState) => void): void {
  ctx.on('attacked', ({ attacker, target }) => {
    if (target.id === ctx.self.id && ctx.self.alive) fn(attacker);
  });
}

/** Ability slots that count as the wearer's Basic ATK / Skill (enhanced versions included). */
export const BASIC_SLOTS = ['basic', 'enhancedBasic'];
export const SKILL_SLOTS = ['skill', 'enhancedSkill'];
