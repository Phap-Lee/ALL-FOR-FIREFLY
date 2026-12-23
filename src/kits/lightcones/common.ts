/**
 * Shared bits for light cone files. Each Path has its own file (hunt.ts, erudition.ts, ...);
 * index.ts collects them into the LIGHT_CONES registry.
 */
import type { BuffDef, KitMeta, LightConeContext, StatModifier, UnitState } from '../../core/types';
import { isTeamUnit } from '../helpers';

/** Live data version the numbers were checked against (nanoka.cc `hsr.live`). */
export const LIVE = '4.7';

export const nanokaLightCone = (id: number, version = LIVE) => `https://static.nanoka.cc/hsr/${version}/en/lightcone/${id}.json`;

/**
 * meta for a live light cone: nanoka id (also its in-game id), the version it came out in,
 * and any guesses made while reading the text. `version`: the data version its numbers come from, when that is not LIVE.
 */
export function lcMeta(id: number, releasedIn: string, guesses?: string[], notes?: string[], version = LIVE): KitMeta {
  return {
    gameVersion: version,
    releasedIn,
    status: 'live',
    sources: [nanokaLightCone(id, version)],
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

/**
 * "While the wearer holds X, all allies ... Effects of the same type cannot stack" (4.4): an aura for the whole team as long as the wearer has the
 * buff `buffId`. With several wearers who hold it only the one with the highest `value` gives it (lee 2026-12-23), the first one on a tie.
 */
export function teamAuraWhileHeld(ctx: LightConeContext, buffId: string, value: number, modifiers: StatModifier[]): void {
  const { api, self } = ctx;
  self.data[buffId] = value;
  const leads = () => {
    const holders = api.allies(self, { includeDeparted: true }).filter((u) => api.getBuff(u, buffId));
    const best = Math.max(...holders.map((u) => Number(u.data[buffId] ?? 0)));
    return holders.find((u) => u.data[buffId] === best)?.id === self.id;
  };
  api.addAura(self, `${buffId}.${self.id}`, (u) => u.side === self.side && isTeamUnit(u) && leads(), modifiers);
}
