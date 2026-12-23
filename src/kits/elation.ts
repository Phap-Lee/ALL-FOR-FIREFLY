/**
 * Helpers for the Path of Elation (4.0). The engine owns Punchline, Aha and the Aha Instant (docs/ENGINE.md 5z); kits use these:
 *
 *   elationCharacters(api, self)      how many Elation characters are on the team
 *   certifiedBanger(unit)             the unit's Certified Banger total (0 = not in that state)
 *   elationSkillPunchline(api)        the Punchline an Elation Skill takes into account right now
 *   dealElation(ctx, target, mult, o) one hit of Elation DMG
 *   hasElationSkill(unit)             can this unit use an Elation Skill?
 *   ascension(api, of)                0, or the level of the "Faces of Elation" Traces (4.7, Aeon ★ Aha): see below
 */
import type { BattleApi, BuffInstance, DamageRequest, DamageResult, KitContext, UnitState } from '../core/types';
import { CERTIFIED_BANGER_FLAG } from '../core/types';

/** Every Elation character on `of`'s team, `of` included. One who is off the field for a while still belongs to the team. */
export function elationCharacters(api: BattleApi, of: UnitState): UnitState[] {
  return api.allies(of, { includeDeparted: true }).filter((u) => u.kind === 'character' && u.path === 'elation');
}

/**
 * "Faces of Elation" (4.7): while Aeon ★ Aha holds this state, "the Path of Elation ascends": Punchline is called Bliss, Certified Banger is
 * called Party Trick (same amounts, gaining them still counts as gaining Punchline / Certified Banger), and the Innate Trace "Faces of
 * Elation ★ ..." of every Elation character works. The Traces have a second level at Aeon ★ Aha's E2.
 *
 *   ascension(api, self)              0 = not ascended, 1 = E0 values, 2 = E2 values
 *   byAscension(api, self, a, b)      0 / a / b for these three
 */
export const FACES_OF_ELATION = 'aeonaha.facesOfElation';
export const AEON_AHA = 'aeonaha';

export function ascension(api: BattleApi, of: UnitState): 0 | 1 | 2 {
  const aeon = api.allies(of, { includeDeparted: true }).find((u) => u.defId === AEON_AHA);
  const faces = aeon?.buffs.find((b) => b.def.id === FACES_OF_ELATION);
  return !faces ? 0 : faces.data.level === 2 ? 2 : 1;
}

export const byAscension = (api: BattleApi, of: UnitState, atE0: number, atE2: number): number => [0, atE0, atE2][ascension(api, of)]!;

/** data key on Aeon ★ Aha: the DMG that the True DMG of the next Elation Skill outside an Aha Instant is based on (Trailblazer (Elation)). */
export const TRUE_DMG_BASE = 'ahaTrueDmgBase';

/** Every character with an Elation Skill has a Participant ID. */
export const hasElationSkill = (u: UnitState): boolean => u.participantId !== undefined;

export const isCertifiedBanger = (b: BuffInstance): boolean => !!b.def.flags?.includes(CERTIFIED_BANGER_FLAG);

/** All Certified Banger instances of the unit added up. */
export function certifiedBanger(u: UnitState): number {
  return u.buffs.filter(isCertifiedBanger).reduce((sum, b) => sum + (b.data.punchline ?? 0), 0);
}

/** For an Elation Skill: the fixed amount (extra turn of Aha, or an Elation Skill used without Aha), else the team's Punchline at this moment. */
export function elationSkillPunchline(api: BattleApi): number {
  return api.fixedPunchline ?? api.punchline;
}

/**
 * One hit of Elation DMG: `multiplier` 0.5 = "50% Elation DMG". Its only tag is 'elation': it is not Basic ATK, Skill or Ultimate
 * DMG, also when one of those abilities deals it. `source` defaults to the kit's own character and gives the Type, CRIT, RES PEN
 * and DEF ignore. `statsFrom` (4.6, Pearl): CRIT, Elation and RES PEN of another unit instead. `element` (4.7, Aeon ★ Aha): another Type than the source's. `followUp` (4.5, Aventurine • Waveflair): this Elation DMG is also Follow-Up ATK DMG.
 */
export function dealElation(
  ctx: Pick<KitContext, 'api' | 'self'>,
  target: UnitState,
  multiplier: number,
  opts: { label: string; punchline: number; followUp?: boolean } & Partial<Pick<DamageRequest, 'source' | 'slot' | 'toughness' | 'elationFrom' | 'statsFrom' | 'notAnAttack' | 'element'>>,
): DamageResult {
  const { followUp, ...request } = opts;
  const source = opts.source ?? ctx.self;
  return ctx.api.dealDamage({ target, multiplier, tags: followUp ? ['elation', 'followUp'] : ['elation'], scaling: 'atk', ...request, source, element: opts.element ?? source.element ?? ctx.self.element ?? 'physical' });
}
