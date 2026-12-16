/**
 * Light cones. Each one is:
 *   - baseStats (Lv80), added to the character's base before % bonuses
 *   - passive.params: values for S1..S5
 *   - passive.stats: always-on modifiers (only when the Path matches)
 *   - passive.setup: event scripts for conditional effects
 */
import type { LightConeDef, StatQuery } from '../../core/types';

/** Stacks of "for every 10 SPD over 100", max 6. */
const spdStacks = (q: StatQuery) => Math.min(6, Math.max(0, Math.floor((q.api.total(q.holder, 'spd') - 100) / 10)));

export const inTheNight: LightConeDef = {
  id: 'in-the-night',
  name: 'In the Night',
  rarity: 5,
  path: 'hunt',
  meta: {
    gameVersion: '4.2',
    status: 'live',
    sources: ['https://honkai-star-rail.fandom.com/wiki/In_the_Night'],
    guesses: ['S2-S4 values set evenly between S1 and S5 (the source only gives the S1~S5 range); check on nanoka.cc.'],
  },
  baseStats: { hp: 1058, atk: 582, def: 463 },
  passive: {
    name: 'Flowers and Butterflies',
    text:
      'CRIT Rate +18%. For every 10 SPD over 100, Basic ATK and Skill DMG +6% and Ultimate CRIT DMG +12%, up to 6 stacks.',
    params: {
      critRate: [0.18, 0.21, 0.24, 0.27, 0.3],
      basicSkillDmg: [0.06, 0.07, 0.08, 0.09, 0.1],
      ultCritDmg: [0.12, 0.14, 0.16, 0.18, 0.2],
    },
    stats: (lc) => [
      { stat: 'critRate', value: lc('critRate') },
      { stat: 'dmgBoost', value: (q) => spdStacks(q) * lc('basicSkillDmg'), when: { tags: ['basic', 'skill'] } },
      { stat: 'critDmg', value: (q) => spdStacks(q) * lc('ultCritDmg'), when: { tags: ['ult'] } },
    ],
  },
};

export const butTheBattleIsntOver: LightConeDef = {
  id: 'but-the-battle-isnt-over',
  name: "But the Battle Isn't Over",
  rarity: 5,
  path: 'harmony',
  meta: {
    gameVersion: '4.2',
    status: 'live',
    sources: ['https://theriagames.com/honkai-star-rail/guides/but-the-battle-isnt-over'],
    notes: [
      'S1-S5 values checked against the source\'s per-Superimposition table.',
      'Confirmed by lee: "next ally to act" counts any action (turn, extra turn), not follow-ups or Ultimates.',
    ],
  },
  baseStats: { hp: 1164, atk: 529, def: 463 },
  passive: {
    name: 'Heir',
    text:
      'Energy Regeneration Rate +10%. Using the Ultimate on an ally regenerates 1 Skill Point, once every 2 Ultimates. ' +
      'After using Skill, the next ally to act (not the wearer) deals 30% more DMG for 1 turn.',
    params: {
      err: [0.1, 0.12, 0.14, 0.16, 0.18],
      dmg: [0.3, 0.35, 0.4, 0.45, 0.5],
    },
    stats: (lc) => [{ stat: 'energyRegen', value: lc('err') }],
    setup(ctx) {
      const { api, self } = ctx;
      let ults = 0;
      ctx.on('ultUsed', ({ unit }) => {
        if (unit.id !== self.id) return;
        ults++;
        if (ults % 2 === 1) api.gainSP(1, self); // 1st, 3rd, 5th ... Ultimate
      });
      ctx.on('afterAction', ({ unit, slot }) => {
        if (unit.id === self.id && slot === 'skill') self.data.btbioPending = true;
      });
      ctx.on('beforeAction', ({ unit, kind }) => {
        if (!self.data.btbioPending || unit.id === self.id || unit.side !== self.side) return;
        if (kind !== 'turn' && kind !== 'extraTurn') return;
        self.data.btbioPending = false;
        api.addBuff(
          unit,
          { id: 'lc.btbio', name: 'Heir', kind: 'buff', duration: 1, modifiers: [{ stat: 'dmgBoost', value: ctx.lc('dmg') }] },
          { source: self },
        );
      });
    },
  },
};

export const iVentureForthToHunt: LightConeDef = {
  id: 'i-venture-forth-to-hunt',
  name: 'I Venture Forth to Hunt',
  rarity: 5,
  path: 'hunt',
  meta: {
    gameVersion: '4.2',
    status: 'live',
    sources: ['https://theriagames.com/honkai-star-rail/guides/i-venture-forth-to-hunt'],
    notes: ['S1-S5 values checked against the source\'s per-Superimposition table.'],
  },
  baseStats: { hp: 952, atk: 635, def: 463 },
  passive: {
    name: 'Intimidation',
    text:
      'CRIT Rate +15%. When the wearer launches a Follow-up attack, gain 1 Luminflux (max 2). Each stack makes the ' +
      'wearer\'s Ultimate DMG ignore 27% of the target\'s DEF. 1 stack is removed at the end of the wearer\'s turn.',
    params: {
      critRate: [0.15, 0.175, 0.2, 0.225, 0.25],
      defIgnore: [0.27, 0.3, 0.33, 0.36, 0.39],
    },
    stats: (lc) => [{ stat: 'critRate', value: lc('critRate') }],
    setup(ctx) {
      const { api, self } = ctx;
      const id = 'lc.luminflux';
      ctx.on('afterAttack', ({ unit, tags }) => {
        if (unit.id !== self.id || !tags.includes('followUp')) return;
        api.addBuff(
          self,
          {
            id,
            name: 'Luminflux',
            kind: 'buff',
            maxStacks: 2,
            modifiers: [{ stat: 'defIgnore', value: ctx.lc('defIgnore'), when: { tags: ['ult'] } }],
          },
          { source: self },
        );
      });
      ctx.on('turnEnd', ({ unit }) => {
        if (unit.id !== self.id) return;
        const b = api.getBuff(self, id);
        if (!b) return;
        b.stacks -= 1;
        if (b.stacks <= 0) api.removeBuff(self, id);
      });
    },
  },
};

export const LIGHT_CONES: Record<string, LightConeDef> = Object.fromEntries(
  [inTheNight, butTheBattleIsntOver, iVentureForthToHunt].map((lc) => [lc.id, lc]),
);
