/**
 * Light cones of the Path of Finality (5.0 BETA, nanoka build 4.8.51). Finality Energy, the Leader and the Finality states are explained in docs/ENGINE.md 5zh.
 */
import type { KitMeta, LightConeContext, LightConeDef, UnitState } from '../../core/types';
import { FIREFLY_AFTERFLARE, finalityState, JOINT_CHARGE_FLAG, TRAILBLAZER_FINALITY } from '../finality';
import { isTeamUnit } from '../helpers';
import { buffSelf, lcMeta } from './common';

const BETA = '4.8.51';
const betaMeta = (id: number, guesses: string[], notes: string[]): KitMeta => ({ ...lcMeta(id, '5.0', guesses, notes, BETA), gameVersion: `5.0 beta (${BETA})`, status: 'beta' });

// ───────────── Version 5.0 (beta) ─────────────

export const voyageBeginsWhereRoadsEnd: LightConeDef = {
  id: 'voyage-begins-where-roads-end',
  name: 'Voyage Begins Where Roads End',
  rarity: 5,
  path: 'finality',
  meta: betaMeta(23070, [], [
    'The special effects are only for Trailblazer (Finality). Anyone else gets the Break Effect.',
    'The 20 Energy is the same at every Superimposition.',
    'Confirmed by lee 2026-12-25: The wearer and the Leader are often the same character: the Contra-Break DMG Boost then counts once.',
    'Confirmed by lee 2026-12-25: Crosslume needs the Trailblazer\'s own state to be Finality: Contra-Break. Firefly • Afterflare gets it only while the Trailblazer is in it.',
    'Confirmed by lee 2026-12-25: Crosslume is a Break DMG increase, so it also raises Super Break DMG and upgraded Weakness Breaks, like every other Break DMG increase here.',
    'Confirmed by lee 2026-12-25: The extra Crosslume for Joint Follow-Up ATKs is only for the two hits of the joint attack, not for Weakness Breaks or Contra-Breaks they cause.',
    'Confirmed by lee 2026-12-25: Doubled charge: every Ultimate that gives Firefly • Afterflare Starwish gives 2 instead of 1, so each one launches the joint attack. It also works outside Finality Chorus.',
    'Confirmed by lee 2026-12-25: Several of these cones: only the Trailblazer can use the special effects, so they never add up.',
  ]),
  baseStats: { hp: 846.72, atk: 635.04, def: 529.2 },
  passive: {
    name: 'Diverge',
    text:
      "The wearer's Break Effect +40%. On Trailblazer (Finality): the Trailblazer and the Finality Leader have a 15% Contra-Break DMG Boost. The Trailblazer regenerates a fixed 20 Energy when entering combat and when Finality Chorus begins. " +
      'In Finality: Contra-Break, the Trailblazer and Firefly • Afterflare gain "Crosslume": Break DMG +20%, and 30% more for Joint Follow-Up ATKs. Firefly • Afterflare gains twice as many Starwish.',
    params: { be: [0.4, 0.5, 0.6, 0.7, 0.8], breakDmg: [0.2, 0.3, 0.4, 0.5, 0.6], energy: [20, 20, 20, 20, 20], joint: [0.3, 0.4, 0.5, 0.6, 0.7], boost: [0.15, 0.225, 0.3, 0.375, 0.45] },
    stats: (lc) => [{ stat: 'breakEffect', value: lc('be') }],
    setup(ctx) {
      const { api, self } = ctx;
      if (self.defId !== TRAILBLAZER_FINALITY) return;
      const me = (u: UnitState) => u.id === self.id;
      const energy = () => api.gainEnergy(self, ctx.lc('energy'), { fixed: true });
      ctx.on('battleStart', () => {
        buffSelf(ctx, { id: 'lc.voyage.jointCharge', name: 'Diverge', kind: 'neutral', dispellable: false, flags: [JOINT_CHARGE_FLAG] });
        energy();
      });
      ctx.on('finalityChorusStart', energy);
      api.addAura(self, `lc.voyage.boost.${self.id}`, (u) => me(u) || u === api.finalityLeader, [{ stat: 'contraBreakBoost', value: ctx.lc('boost') }]);
      const crosslume = (value: number) => () => (finalityState(self) === 'contraBreak' ? value : 0);
      api.addAura(self, `lc.voyage.crosslume.${self.id}`, (u) => me(u) || (u.side === self.side && u.defId === FIREFLY_AFTERFLARE), [
        { stat: 'breakDmgBoost', value: crosslume(ctx.lc('breakDmg')) },
        { stat: 'breakDmgBoost', value: crosslume(ctx.lc('joint')), when: { tags: ['jointFollowUp'] } },
      ]);
    },
  },
};

export const DAWNLIGHT = 'lc.thusDoesLifeShine.dawnlight';

export const thusDoesLifeShine: LightConeDef = {
  id: 'thus-does-life-shine',
  name: 'Thus Does Life Shine',
  rarity: 5,
  path: 'finality',
  meta: betaMeta(23068, [], [
    'The DEF ignore is for all DMG of the wearer. A triggered Contra-Break has it when the wearer is the Leader.',
    'Confirmed by lee 2026-12-25: Dawnlight: only while the wearer is in Finality: Contra-Break, but the wearer does not have to be the Leader for it.',
    'Confirmed by lee 2026-12-25: Dawnlight comes after the first Contra-Break DMG of any ally, the wearer included, so this first hit itself does not have it. Upgraded Weakness Breaks and full Contra-Toughness bars count.',
    'Confirmed by lee 2026-12-25: "All allies" for the Weakness Break Efficiency = characters and memosprites, with the wearer (once, not twice).',
    'Confirmed by lee 2026-12-25: Several wearers: each one\'s effects count for themselves. Only the Leader\'s cone gives Weakness Break Efficiency.',
  ]),
  baseStats: { hp: 1164.24, atk: 529.2, def: 463.05 },
  passive: {
    name: 'Hatching',
    text:
      "The wearer's CRIT DMG +30%. While the wearer is the Finality Leader, their Weakness Break Efficiency +50%. In Finality: Contra-Break this Weakness Break Efficiency goes to all allies, and after an ally deals Contra-Break DMG the wearer gains " +
      '"Dawnlight" until the state ends: ignores 12% of the target\'s DEF.',
    params: { cd: [0.3, 0.35, 0.4, 0.45, 0.5], wbe: [0.5, 0.625, 0.75, 0.875, 1], def: [0.12, 0.14, 0.16, 0.18, 0.2] },
    stats: (lc) => [{ stat: 'critDmg', value: lc('cd') }],
    setup(ctx: LightConeContext) {
      const { api, self } = ctx;
      const inState = () => finalityState(self) === 'contraBreak';
      api.addAura(self, `lc.thusDoesLifeShine.${self.id}`, (u) => u.id === self.id || (u.side === self.side && isTeamUnit(u) && inState()), [
        { stat: 'breakEfficiency', value: () => (api.finalityLeader === self ? ctx.lc('wbe') : 0) },
      ]);
      ctx.on('damageDealt', ({ result: { request } }) => {
        if (request.source.side !== self.side || !request.tags.includes('contraBreak') || !inState() || api.getBuff(self, DAWNLIGHT)) return;
        buffSelf(ctx, { id: DAWNLIGHT, name: 'Dawnlight', kind: 'buff', dispellable: false, modifiers: [{ stat: 'defIgnore', value: ctx.lc('def') }] });
      });
      ctx.on('buffRemoved', ({ buff }) => {
        if (buff.holderId === self.id && !inState()) api.removeBuff(self, DAWNLIGHT);
      });
    },
  },
};

export const aBorrowedRestForTheWeary: LightConeDef = {
  id: 'a-borrowed-rest-for-the-weary',
  name: 'A Borrowed Rest for the Weary',
  rarity: 4,
  path: 'finality',
  meta: betaMeta(21063, [], [
    'Confirmed by lee 2026-12-25: Contra-Break DMG counts as Contra-Time DMG here too, so it also gets the CRIT DMG.',
    'Confirmed by lee 2026-12-25: Several wearers add up (the text has no "cannot stack" line). "All allies" includes memosprites and the wearer.',
    'Works for every wearer on the Path of Finality, the Leader or not.',
  ]),
  baseStats: { hp: 1058.4, atk: 476.28, def: 396.9 },
  passive: {
    name: 'Refreshing',
    text: "The wearer's CRIT Rate +12%. During Finality Chorus, the CRIT DMG of all allies' Contra-Time DMG +16%.",
    params: { cr: [0.12, 0.14, 0.16, 0.18, 0.2], cd: [0.16, 0.2, 0.24, 0.28, 0.32] },
    stats: (lc) => [{ stat: 'critRate', value: lc('cr') }],
    setup(ctx) {
      const { api, self } = ctx;
      api.addAura(self, `lc.aBorrowedRest.${self.id}`, (u) => u.side === self.side && isTeamUnit(u), [
        { stat: 'critDmg', value: () => (api.finalityChorus ? ctx.lc('cd') : 0), when: { tags: ['contraTime'] } },
      ]);
    },
  },
};

export const candyColoredScheme: LightConeDef = {
  id: 'candy-colored-scheme',
  name: 'Candy-Colored Scheme',
  rarity: 4,
  path: 'finality',
  meta: betaMeta(21067, [], [
    'Confirmed by lee 2026-12-25: The CRIT DMG is for all DMG of the wearer, and is gone as soon as Finality Chorus ends.',
    'The Leader never changes during a battle, so "when this Chorus begins" makes no difference so far.',
  ]),
  baseStats: { hp: 952.56, atk: 423.36, def: 396.9 },
  passive: {
    name: 'Candy-Coated Cannonball',
    text: "During Finality Chorus, the wearer's CRIT DMG +20%, and 8% more if the wearer is the Finality Leader.",
    params: { cd: [0.2, 0.25, 0.3, 0.35, 0.4], leader: [0.08, 0.1, 0.12, 0.14, 0.16] },
    setup(ctx) {
      const { api, self } = ctx;
      api.addAura(self, `lc.candyColoredScheme.${self.id}`, (u) => u.id === self.id, [
        { stat: 'critDmg', value: () => (api.finalityChorus ? ctx.lc('cd') + (api.finalityLeader === self ? ctx.lc('leader') : 0) : 0) },
      ]);
    },
  },
};

export const FINALITY_LIGHT_CONES: LightConeDef[] = [voyageBeginsWhereRoadsEnd, thusDoesLifeShine, aBorrowedRestForTheWeary, candyColoredScheme];
