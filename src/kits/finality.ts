/**
 * Helpers for the Path of Finality (5.0 beta). The engine owns Finality Energy, the Leader, the Finality Skill, Finality Chorus and Contra-Toughness
 * (docs/ENGINE.md 5zh); kits use these:
 *
 *   finalityState(unit)                     'contraBreak', 'contraTime' or undefined. "Any Finality state" = not undefined
 *   setFinalityState(ctx, state)            put the kit's own character in a state, or out of it with undefined
 *   dealContraBreak(ctx, target, mult, o)   one hit of "X% Contra-Break DMG" of an ability
 *
 * Contra-Time DMG needs no helper: it is a normal hit with the tag 'contraTime' next to its other tags.
 */
import type { BattleApi, BuffInstance, DamageRequest, DamageResult, DamageTag, KitContext, UnitState } from '../core/types';
import { BREAK_UPGRADE_FLAG, CONTRA_BREAK_STATE_FLAG, CONTRA_TIME_STATE_FLAG, DIRECT_UPGRADE_FLAG } from '../core/types';

/** Kit ids that other kits and light cones ask for. */
export const TRAILBLAZER_FINALITY = 'trailblazer-finality';
export const FIREFLY_AFTERFLARE = 'firefly-afterflare';
/** A buff with this flag on an ally doubles the Starwish of Firefly • Afterflare (Trailblazer's light cone). */
export const JOINT_CHARGE_FLAG = 'finality.jointCharge';

/** On `unit.data` of every character with a Finality-type Innate Trace ("Finality's Chronocosm"): their kits set it in setup, so it is there at battleStart. */
export const FINALITY_TRACE = 'finality.innateTrace';

/** "There are Finality characters in the team": anyone on the Path of Finality, also while Departed. */
export const hasFinalityCharacter = (api: BattleApi, of: UnitState): boolean =>
  api.allies(of, { includeDeparted: true }).some((u) => u.kind === 'character' && u.path === 'finality');

export type FinalityState = 'contraBreak' | 'contraTime';

/** What a state is called, its own flag, and the damage it upgrades. */
const STATES = {
  contraBreak: { name: 'Finality: Contra-Break', flags: [CONTRA_BREAK_STATE_FLAG, BREAK_UPGRADE_FLAG] },
  contraTime: { name: 'Finality: Contra-Time', flags: [CONTRA_TIME_STATE_FLAG, DIRECT_UPGRADE_FLAG] },
} as const satisfies Record<FinalityState, { name: string; flags: string[] }>;

const stateId = (state: FinalityState) => `finality.state.${state}`;

export const isFinalityStateBuff = (b: BuffInstance): boolean => !!b.def.flags?.some((f) => f === CONTRA_BREAK_STATE_FLAG || f === CONTRA_TIME_STATE_FLAG);

export function finalityState(u: UnitState): FinalityState | undefined {
  const has = (flag: string) => u.buffs.some((b) => b.def.flags?.includes(flag));
  return has(CONTRA_BREAK_STATE_FLAG) ? 'contraBreak' : has(CONTRA_TIME_STATE_FLAG) ? 'contraTime' : undefined;
}

/** A character is in one state at a time, so the old one goes. Nothing happens when it is in that state already. */
export function setFinalityState(ctx: Pick<KitContext, 'api' | 'self'>, state: FinalityState | undefined): void {
  const { api, self } = ctx;
  const now = finalityState(self);
  if (now === state) return;
  if (now) api.removeBuff(self, stateId(now));
  if (state) api.addBuff(self, { id: stateId(state), name: STATES[state].name, kind: 'neutral', dispellable: false, flags: [...STATES[state].flags] }, { source: self });
}

/** For `meta` of every kit that can be in Finality: Contra-Break: what happens to its Super Break DMG. The engine does it (`upgradeToContra` in battle.ts). */
export const SUPER_BREAK_NOTES = [
  'Confirmed by lee 2026-12-26: in Finality: Contra-Break all Super Break DMG this character deals is converted to Contra-Break DMG, also when the Super Break comes from a teammate (Fugue, The Dahlia, Trailblazer (Harmony)). It is 1600 x Toughness Reduction / 10, without the Super Break multiplier and with Weakness Break Efficiency counted once.',
  'Confirmed by lee 2026-12-26: only a character in Finality: Contra-Break converts, at the moment the Super Break lands. A teammate whose Break DMG is upgraded by Firefly • Afterflare still deals normal Super Break DMG.',
  'Confirmed by lee 2026-12-26: converted Super Break DMG can CRIT, gets every bonus for Contra-Break, Contra-Time and Break DMG and triggers "after dealing Contra-Break DMG" effects. Bonuses only for Super Break DMG do not count (the extra 15% DEF ignore of Iron Cavalry).',
  'Confirmed by lee 2026-12-26: it is no hit of its own: it takes no Toughness and gives no Contra-Toughness, Emberglow or Finality Energy.',
];

const CONTRA_BREAK_TAGS: DamageTag[] = ['break', 'contraTime', 'contraBreak'];

/**
 * One hit of an ability's Contra-Break DMG: `multiplier` 2 = "200% Contra-Break DMG". The DMG grows with `toughness`, the Toughness Reduction of this very hit,
 * so a hit without any deals nothing. It is no Basic ATK, Skill, Ultimate or Follow-Up ATK DMG, also when one of those abilities deals it (the attack
 * itself still is one). `source` defaults to the kit's own character, `tags` come on top (a Technique's hit). With `reduceToughness: false` the bar stays as it
 * is and the DMG does not change.
 */
export function dealContraBreak(
  ctx: Pick<KitContext, 'api' | 'self'>,
  target: UnitState,
  multiplier: number,
  opts: { label: string; toughness: number } & Partial<Pick<DamageRequest, 'source' | 'slot' | 'element' | 'finalMultiplier' | 'extraModifiers' | 'tags' | 'reduceToughness' | 'bySummon'>>,
): DamageResult {
  const source = opts.source ?? ctx.self;
  return ctx.api.dealDamage({
    target, multiplier, scaling: 'atk', ...opts, source, tags: [...CONTRA_BREAK_TAGS, ...(opts.tags ?? [])], element: opts.element ?? source.element ?? 'physical',
    // Break DMG usually takes no Toughness, this one does. Super Break effects look at the same field.
    reduceToughness: opts.reduceToughness ?? true,
  });
}
