/**
 * Lynx — 4★ Abundance, Quantum. Archetype: single-target healer with heal-over-time and a
 * Max HP / Aggro buff for Destruction and Preservation allies. 1.3.
 *
 * Shows: continuous healing (a heal-over-time buff that heals at the start of the HOLDER's turns,
 * so extra turns never trigger it), a Max HP buff that snapshots the healer's Max HP, Aggro raised
 * only for some Paths, cleansing debuffs, and an Outgoing Healing bonus that depends on the
 * target's HP (E1).
 */
import { basic, flat, table } from '../../core/scaling';
import type { CharacterKit, KitContext, UnitState } from '../../core/types';
import { snapshotMaxHp, isTeamUnit, needsHeal } from '../helpers';
import { autoTargetEnemy, hpPct } from '../runtime';

const RESPONSE = 'lynx.survivalResponse';
const HOT = 'lynx.continuousHealing';
const E4 = 'lynx.e4';

const hasResponse = (u: UnitState) => u.buffs.some((b) => b.def.id === RESPONSE);

/** Heal pct x Lynx's Max HP + flat. E1: Outgoing Healing +20% on allies at 50% HP or lower. */
function lynxHeal(ctx: KitContext, target: UnitState, pct: number, flatAmount: number, label: string): void {
  const { api, self } = ctx;
  if (!target.alive) return;
  let amount = pct * api.maxHp(self) + flatAmount;
  if (ctx.eidolon >= 1 && hpPct(ctx, target) <= 0.5) {
    // api.heal multiplies by (1 + Outgoing Healing); this makes it (1 + Outgoing Healing + 20%).
    const hb = api.getStat(self, 'healBoost');
    amount *= (1 + hb + 0.2) / (1 + hb);
  }
  api.heal(self, target, amount, label);
}

/** Talent: continuous healing on `target` for 2 turns (A6: 3). */
function giveHot(ctx: KitContext, target: UnitState, turns?: number): void {
  const t = turns ?? ctx.param('talent', 'turns') + (ctx.traces.a6 ? 1 : 0);
  ctx.api.addBuff(target, { id: HOT, name: 'Outdoor Survival Experience', kind: 'buff', duration: t, tick: 'holderTurnStart' }, { source: ctx.self });
}

function giveResponse(ctx: KitContext, target: UnitState): void {
  const { api, self } = ctx;
  // Snapshot like Fu Xuan's Knowledge (lee 2026-12-17): flat HP from other abilities is left out.
  const max = snapshotMaxHp(api, self);
  const hpFlat = (ctx.param('skill', 'hpPct') + (ctx.eidolon >= 6 ? 0.06 : 0)) * max + ctx.param('skill', 'hpFlat');
  const tank = target.path === 'destruction' || target.path === 'preservation';
  api.addBuff(
    target,
    { id: RESPONSE, name: 'Survival Response', kind: 'buff', duration: ctx.param('skill', 'turns') },
    {
      source: self,
      modifiers: [
        { stat: 'hpFlat', value: hpFlat },
        ...(tank ? [{ stat: 'tauntPct' as const, value: ctx.param('skill', 'aggro') }] : []),
        ...(ctx.eidolon >= 6 ? [{ stat: 'effectRes' as const, value: 0.3 }] : []),
      ],
    },
  );
  if (ctx.eidolon >= 4) {
    api.addBuff(target, { id: E4, name: 'Dusk of Warm Campfire', kind: 'buff', duration: 1 }, { source: self, modifiers: [{ stat: 'atkFlat', value: 0.03 * max }] });
  }
}

/** Skill target when nobody needs a heal: a Destruction/Preservation character, else the one with the lowest HP %. */
function responseTarget(ctx: KitContext): UnitState {
  const team = ctx.api.allies(ctx.self).filter((u) => u.kind === 'character');
  const lowest = team.reduce((b, u) => (hpPct(ctx, u) < hpPct(ctx, b) ? u : b), ctx.self);
  return team.find((u) => u.path === 'destruction' || u.path === 'preservation') ?? lowest;
}

export const lynx: CharacterKit = {
  id: 'lynx',
  name: 'Lynx',
  rarity: 4,
  path: 'abundance',
  element: 'quantum',
  meta: {
    gameVersion: '4.7',
    releasedIn: '1.3',
    status: 'live',
    sources: ['https://hsr.nanoka.cc/character/1110', 'https://honkai-star-rail.fandom.com/wiki/Lynx'],
    notes: [
      'Confirmed by lee 2026-12-19 (default policy): Ultimate only when at least one ally is below 60% HP, same as Bailu and Natasha.',
      'No rework and no EX Eidolon (same numbers in 4.7 live and 4.7.55 beta).',
      'Survival Response raises Aggro by 500% on Destruction and Preservation allies (wiki gameplay note, nanoka param #6 = 5).',
      'Continuous healing heals at the start of the holder\'s real turns (extra turns are not turns).',
      'Confirmed by lee 2026-12-17: Survival Response\'s Max HP bonus (and the E4 ATK) is a snapshot of Lynx\'s Max HP when it is applied, taken like Fu Xuan\'s (flat HP from other abilities left out). It lasts 2 of the HOLDER\'s turns.',
      'A4 (resist Crowd Control) and E2 (resist 1 debuff) do nothing here: enemies do not inflict debuffs yet.',
      'Confirmed by lee 2026-12-19: E4: the ATK bonus lasts 1 of the holder\'s turns and is a snapshot of 3% of Lynx\'s Max HP.',
      'Confirmed by lee 2026-12-19: A2: +2 Energy for every enemy attack that lands on an ally who has Survival Response (AoE = 1 per ally hit).',
      'Confirmed by lee 2026-12-22: Default policy: Skill (when there is a Skill Point) on an ally at 50% HP or lower, or to put Survival Response on a Destruction/Preservation ally (else the lowest HP % ally) when nobody has it. Otherwise Basic ATK.',
      'Confirmed by lee 2026-12-22: Auto-play: the Skill can also go to a memosprite, once it is below 60% of its own HP. That does not count as keeping Survival Response up on a character.',
    ],
  },
  baseStats: { hp: 1058.4, atk: 493.92, def: 551.25, spd: 100 },
  ultResource: { key: 'energy', label: 'Energy', cost: 100, max: 100 },

  abilities: {
    basic: {
      name: 'Ice Crampon Technique',
      text: 'Deals Quantum DMG equal to 50% of Lynx\'s Max HP to one enemy.',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(0.5) },
      run(a) {
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10, scaling: 'hp' });
      },
    },
    skill: {
      name: 'Salted Camping Cans',
      text:
        'Gives one ally Survival Response for 2 turns: Max HP + 7.5% of Lynx\'s Max HP + 200, and much higher Aggro if they are Destruction or Preservation. ' +
        'Heals them by 12% of Lynx\'s Max HP + 320 and gives them continuous healing (Talent).',
      tags: [],
      target: 'singleAlly',
      energy: 30,
      params: {
        hpPct: table([0.05, 0.0525, 0.055, 0.0575, 0.06, 0.0625, 0.065625, 0.06875, 0.071875, 0.075, 0.0775, 0.08, 0.0825, 0.085, 0.0875]),
        hpFlat: table([50, 80, 102.5, 125, 140, 155, 166.25, 177.5, 188.75, 200, 211.25, 222.5, 233.75, 245, 256.25]),
        turns: flat(2),
        healPct: table([0.08, 0.085, 0.09, 0.095, 0.1, 0.104, 0.108, 0.112, 0.116, 0.12, 0.124, 0.128, 0.132, 0.136, 0.14]),
        healFlat: table([80, 128, 164, 200, 224, 248, 266, 284, 302, 320, 338, 356, 374, 392, 410]),
        aggro: flat(5),
      },
      run(a) {
        const t = a.target.side === a.self.side ? a.target : a.self;
        giveResponse(a, t);
        lynxHeal(a, t, a.param('skill', 'healPct'), a.param('skill', 'healFlat'), 'Lynx Salted Camping Cans');
        giveHot(a, t);
      },
    },
    ult: {
      name: 'Snowfield First Aid',
      text: 'Removes 1 debuff from every ally and heals each of them by 13.5% of Lynx\'s Max HP + 360, then gives them continuous healing (Talent).',
      tags: [],
      target: 'allAllies',
      energy: 5,
      params: {
        dispel: flat(1),
        healPct: table([0.09, 0.095625, 0.10125, 0.106875, 0.1125, 0.117, 0.1215, 0.126, 0.1305, 0.135, 0.1395, 0.144, 0.1485, 0.153, 0.1575]),
        healFlat: table([90, 144, 184.5, 225, 252, 279, 299.25, 319.5, 339.75, 360, 380.25, 400.5, 420.75, 441, 461.25]),
      },
      run(a) {
        for (const u of a.api.allies(a.self)) {
          if (!isTeamUnit(u)) continue;
          a.api.dispel(u, 'debuff', a.param('ult', 'dispel'));
          lynxHeal(a, u, a.param('ult', 'healPct'), a.param('ult', 'healFlat'), 'Lynx Snowfield First Aid');
          giveHot(a, u);
        }
      },
    },
    talent: {
      name: 'Outdoor Survival Experience',
      text:
        'Her Skill and Ultimate give continuous healing for 2 turns: at the start of each of the ally\'s turns, heals 3.6% of Lynx\'s Max HP + 96, plus 4.5% + 120 more ' +
        'if the ally has Survival Response.',
      tags: [],
      target: 'self',
      params: {
        turns: flat(2),
        pct: table([0.024, 0.0255, 0.027, 0.0285, 0.03, 0.0312, 0.0324, 0.0336, 0.0348, 0.036, 0.0372, 0.0384, 0.0396, 0.0408, 0.042]),
        flat: table([24, 38.4, 49.2, 60, 67.2, 74.4, 79.8, 85.2, 90.6, 96, 101.4, 106.8, 112.2, 117.6, 123]),
        responsePct: table([0.03, 0.031875, 0.03375, 0.035625, 0.0375, 0.039, 0.0405, 0.042, 0.0435, 0.045, 0.0465, 0.048, 0.0495, 0.051, 0.0525]),
        responseFlat: table([30, 48, 61.5, 75, 84, 93, 99.75, 106.5, 113.25, 120, 126.75, 133.5, 140.25, 147, 153.75]),
      },
    },
    technique: {
      name: 'Chocolate Energy Bar',
      text: 'At the start of battle, all allies get her Talent\'s continuous healing for 2 turns.',
      tags: [],
      target: 'allAllies',
      params: { turns: flat(2) },
    },
  },

  traces: {
    minor: { hpPct: 0.28, defPct: 0.225, effectRes: 0.1 },
    a2: { name: 'Advance Surveying', text: 'After an ally with Survival Response is hit, Lynx regenerates 2 Energy.' },
    a4: { name: 'Exploration Techniques', text: 'Chance to resist Crowd Control debuffs +35%. (No effect here.)' },
    a6: { name: 'Survival in the Extreme', text: 'Continuous healing lasts 1 more turn.' },
  },

  eidolons: {
    1: { name: 'Morning of Snow Hike', text: 'Outgoing Healing +20% on allies at 50% HP or lower, continuous healing included.' },
    2: { name: 'Noon of Portable Furnace', text: 'An ally with Survival Response resists 1 debuff. (No effect here.)' },
    3: { name: 'Afternoon of Avalanche Beacon', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    4: { name: 'Dusk of Warm Campfire', text: 'When an ally gains Survival Response, their ATK + 3% of Lynx\'s Max HP for 1 turn.' },
    5: { name: 'Night of Aurora Tea', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    6: { name: 'Dawn of Explorers\' Chart', text: 'Survival Response also gives Max HP + 6% of Lynx\'s Max HP and Effect RES +30%.' },
  },

  setup(ctx) {
    const { api, self } = ctx;

    // Continuous healing: at the start of the holder's turn (before its duration counts down).
    ctx.on('turnStart', ({ unit }) => {
      const hot = api.getBuff(unit, HOT);
      if (!hot || hot.sourceId !== self.id) return;
      let pct = ctx.param('talent', 'pct');
      let fl = ctx.param('talent', 'flat');
      if (hasResponse(unit)) {
        pct += ctx.param('talent', 'responsePct');
        fl += ctx.param('talent', 'responseFlat');
      }
      lynxHeal(ctx, unit, pct, fl, 'Lynx continuous healing');
    });

    if (ctx.traces.a2) {
      ctx.on('attacked', ({ target }) => {
        if (target.side === self.side && hasResponse(target)) api.gainEnergy(self, 2);
      });
    }

    ctx.on('battleStart', () => {
      if (!ctx.techniqueUsed) return;
      for (const u of api.allies(self)) if (isTeamUnit(u)) giveHot(ctx, u, ctx.param('technique', 'turns'));
    });
  },

  policy: {
    chooseAction(ctx) {
      const { api, self } = ctx;
      if (api.sp > 0) {
        const hurt = needsHeal(ctx, 0.5);
        const nobodyHasIt = !api.allies(self).some((u) => u.kind === 'character' && hasResponse(u));
        if (hurt || nobodyHasIt) return { slot: 'skill', target: hurt ?? responseTarget(ctx) };
      }
      return { slot: 'basic', target: autoTargetEnemy(ctx) };
    },
    // Ultimate when at least one ally is below 60% HP, same rule as Bailu and Natasha (lee 2026-12-19).
    wantsUlt: (ctx) => ctx.api.allies(ctx.self).some((u) => u.kind !== 'summon' && hpPct(ctx, u) < 0.6),
  },
};
