/**
 * Odes (3.7). Cyrene's memosprite Demiurge uses "This Ode, to All Lives" on a teammate, and every Chrysos Heir answers with an
 * effect of its own. The game text of all of them sits in Cyrene's kit, but most of them change how the TEAMMATE's kit works, so
 * each one is written in that teammate's file, next to the ability it changes. This file is the meeting point:
 *
 *   cyrene.ts   calls `grantOde(...)`: puts the buff "Ode to X" on the teammate.
 *   phainon.ts  calls `onOde(ctx, (ode) => ...)` in `setup` for what happens at that moment, and `odeScale(ctx)` wherever a
 *               number of its kit depends on it (0 = nobody used the Ode on it yet).
 *
 * Numbers in the kits are the ones of Memosprite Skill Lv6 (its maximum without Eidolons). All Odes grow with that level in the
 * same way, from 50% at Lv1 to 110% at Lv7 (Cyrene's E3), so the kits write `0.36 * odeScale(ctx)`.
 *
 * To add an Ode for a new Chrysos Heir: one line in `ODES` below, then the effect in the character's own file.
 */
import type { BattleApi, KitContext, UnitState } from '../core/types';

/** Memosprite id of Cyrene's Demiurge. */
export const DEMIURGE = 'cyrene.demiurge';
/** Buff on a teammate who got its Ode (whole battle, cannot be dispelled). */
export const ODE = 'cyrene.ode';
/** self.data key on Cyrene: number growth of the Odes at her Memosprite Skill level. */
export const ODE_SCALE = 'cyreneOdeScale';

export interface OdeInfo {
  name: string;
  /**
   * 'battle': one use lasts for the whole battle, a second one changes nothing.
   * 'once': "one-time effect", using it again gives it again.
   * 'passive': most of it comes whenever Demiurge uses any Memosprite Skill; using it on them adds a bit more, every time.
   */
  kind: 'battle' | 'once' | 'passive';
}

/** Kit id → its Ode. Everyone in this list is a Chrysos Heir (Cyrene is one too, her own Ode to Ego is in her kit). */
export const ODES: Readonly<Record<string, OdeInfo>> = {
  'trailblazer-remembrance': { name: 'Ode to Genesis', kind: 'battle' },
  aglaea: { name: 'Ode to Romance', kind: 'once' },
  tribbie: { name: 'Ode to Passage', kind: 'battle' },
  mydei: { name: 'Ode to Strife', kind: 'once' },
  castorice: { name: 'Ode to Life and Death', kind: 'battle' },
  anaxa: { name: 'Ode to Reason', kind: 'once' },
  hyacine: { name: 'Ode to Sky', kind: 'passive' },
  cipher: { name: 'Ode to Trickery', kind: 'battle' },
  phainon: { name: 'Ode to Worldbearing', kind: 'battle' },
  hysilens: { name: 'Ode to Ocean', kind: 'once' },
  cerydra: { name: 'Ode to Law', kind: 'battle' },
  evernight: { name: 'Ode to Time', kind: 'battle' },
  permansorterrae: { name: 'Ode to Earth', kind: 'passive' },
};

export const odeOf = (u: UnitState): OdeInfo | undefined => ODES[u.defId];
export const isChrysosHeir = (u: UnitState): boolean => u.defId === 'cyrene' || !!odeOf(u);

/** Demiurge uses the Ode on `target`. Always (re)applies the buff, so `onOde` handlers run on every use. */
export function grantOde(api: BattleApi, cyrene: UnitState, target: UnitState): void {
  api.addBuff(target, { id: ODE, name: odeOf(target)?.name ?? 'This Ode, to All Lives', kind: 'buff', dispellable: false }, { source: cyrene });
}

/** 0 when the Ode was never used on `ctx.self`, else the growth of its numbers (1 at Memosprite Skill Lv6). */
export function odeScale(ctx: KitContext): number {
  const buff = ctx.api.getBuff(ctx.self, ODE);
  return buff ? scaleFrom(ctx.api, buff.sourceId) : 0;
}

const scaleFrom = (api: BattleApi, cyreneId: string): number => Number(api.unit(cyreneId)?.data[ODE_SCALE] ?? 1);

/** Runs `fn` every time Demiurge uses the Ode on `ctx.self`. */
export function onOde(ctx: KitContext, fn: (ode: { scale: number; cyrene: UnitState }) => void): void {
  ctx.on('buffApplied', ({ buff }) => {
    if (buff.def.id !== ODE || buff.holderId !== ctx.self.id) return;
    const cyrene = ctx.api.unit(buff.sourceId);
    if (cyrene) fn({ scale: scaleFrom(ctx.api, cyrene.id), cyrene });
  });
}

/** Runs `fn` every time the team's Demiurge uses any Memosprite Skill (for the 'passive' Odes). */
export function onDemiurgeSkill(ctx: KitContext, fn: (ode: { scale: number; cyrene: UnitState }) => void): void {
  ctx.on('memospriteSkill', ({ unit }) => {
    if (unit.defId !== DEMIURGE || unit.side !== ctx.self.side) return;
    const cyrene = ctx.api.memomasterOf(unit);
    if (cyrene) fn({ scale: scaleFrom(ctx.api, cyrene.id), cyrene });
  });
}

// ───────────── Demiurge's extra turns ─────────────

/** What an extra turn of Demiurge is for: a free choice, or an automatic Minuet from Ode to Ego / Ode to Genesis. */
export type DemiurgeTurn = 'choice' | 'ego' | 'genesis';
const TURNS = 'demiurgeTurns';
const TURN_NOW = 'demiurgeTurnNow';
const waitingTurns = (demiurge: UnitState): DemiurgeTurn[] => (demiurge.data[TURNS] ??= []) as DemiurgeTurn[];

/** Queues an extra turn. Its turns play in the order they were queued, so the list below stays in step with the action queue. */
export function queueDemiurge(api: BattleApi, demiurge: UnitState, turn: DemiurgeTurn): void {
  waitingTurns(demiurge).push(turn);
  api.queueExtraTurn(demiurge, { label: 'Demiurge' });
}

/** Cyrene's kit calls this when an extra turn of Demiurge starts, also when no enemy is left to act on. */
export function startDemiurgeTurn(demiurge: UnitState): void {
  demiurge.data[TURN_NOW] = waitingTurns(demiurge).shift() ?? 'choice';
}

/** What the extra turn that is running now is for. */
export const currentDemiurgeTurn = (demiurge: UnitState): DemiurgeTurn => (demiurge.data[TURN_NOW] as DemiurgeTurn | undefined) ?? 'choice';
