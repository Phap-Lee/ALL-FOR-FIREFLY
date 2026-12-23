/**
 * Light cones of the Path of Elation (the first ones came with 4.0). Punchline, Aha Instants and Elation Skills are explained in
 * docs/ENGINE.md 5z.
 */
import type { BuffDef, LightConeDef, UnitState } from '../../core/types';
import { isDeparted } from '../../core/types';
import { AEON_AHA, elationCharacters } from '../elation';
import { isTeamUnit, maxSpWhileOnField } from '../helpers';
import { BASIC_SLOTS, SKILL_SLOTS, buffSelf, lcMeta } from './common';

// ───────────── Version 4.0 ─────────────

export const GREAT_FORTUNE = 'lc.whenSheDecidedToSee.greatFortune';

export const whenSheDecidedToSee: LightConeDef = {
  id: 'when-she-decided-to-see',
  name: 'When She Decided to See',
  rarity: 5,
  path: 'elation',
  meta: lcMeta(23054, '4.0', [], [
    'The 15 Energy per wave is fixed (wiki list of Energy that ERR does not boost).',
    'Confirmed by lee 2026-12-23: "Uses Ultimate on an ally target": any Ultimate aimed at one ally or at all allies. Yao Guang\'s counts, Sparxie\'s does not.',
    'Confirmed by lee 2026-12-23: "Great Fortune" comes before the Ultimate does its work. The 3 turns are the wearer\'s own, and a new one restarts them.',
    'Confirmed by lee 2026-12-23: The CRIT Rate and CRIT DMG reach memosprites. Several wearers add up (the text has no "cannot stack" line).',
  ]),
  baseStats: { hp: 1058.4, atk: 529.2, def: 529.2 },
  passive: {
    name: 'Game Changer',
    text:
      'Increases the wearer\'s SPD by 18%. When entering combat or using the Ultimate on an ally target, gains "Great Fortune" for 3 turns: all allies\' CRIT Rate +10% and CRIT DMG +30%, and the wearer\'s Energy Regeneration Rate +12%. ' +
      'Regenerates a fixed 15 Energy at the start of each wave.',
    params: { spd: [0.18, 0.21, 0.24, 0.27, 0.3], cr: [0.1, 0.11, 0.12, 0.13, 0.14], cd: [0.3, 0.375, 0.45, 0.525, 0.6], err: [0.12, 0.14, 0.16, 0.18, 0.2], turns: [3, 3, 3, 3, 3], energy: [15, 15, 15, 15, 15] },
    stats: (lc) => [{ stat: 'spdPct', value: lc('spd') }],
    setup(ctx) {
      const { api, self } = ctx;
      const fortune = () =>
        buffSelf(ctx, { id: GREAT_FORTUNE, name: 'Great Fortune', kind: 'buff', duration: ctx.lc('turns'), modifiers: [{ stat: 'energyRegen', value: ctx.lc('err') }] });
      ctx.on('battleStart', fortune);
      ctx.on('beforeAction', ({ unit, slot, targetType }) => {
        if (unit.id === self.id && slot === 'ult' && (targetType === 'singleAlly' || targetType === 'allAllies')) fortune();
      });
      ctx.on('waveStart', () => api.gainEnergy(self, ctx.lc('energy'), { fixed: true }));
      api.addAura(self, `${GREAT_FORTUNE}.${self.id}`, (u) => u.side === self.side && isTeamUnit(u) && !!api.getBuff(self, GREAT_FORTUNE), [
        { stat: 'critRate', value: ctx.lc('cr') },
        { stat: 'critDmg', value: ctx.lc('cd') },
      ]);
    },
  },
};

export const FLOWERY = 'lc.dazzledByAFloweryWorld';
export const STREAM_PROMO = `${FLOWERY}.streamPromo`;

export const dazzledByAFloweryWorld: LightConeDef = {
  id: 'dazzled-by-a-flowery-world',
  name: 'Dazzled by a Flowery World',
  rarity: 5,
  path: 'elation',
  meta: lcMeta(23053, '4.0', [], [
    'Confirmed by lee 2026-12-23: When the wearer leaves the field and the maximum drops, Skill Points above it are lost. That does not count as consuming them. Another Elation character leaving changes nothing.',
    'Confirmed by lee 2026-12-23: Maximum Skill Points: the starting Skill Points stay 3. The wearer is an Elation character too. While the wearer is off the field (Phainon\'s Territory) the maximum is lower.',
    'Confirmed by lee 2026-12-23: The DEF ignore stacks and "Stream Promo" stay for the whole battle (the text gives no duration).',
    'Confirmed by lee 2026-12-23: "If 4 or more Skill Points are consumed in the same turn": from one unit\'s turn start to the next, all allies\' Skill Points together, as for Tengoku@Livestream. Thrill counts.',
    'Confirmed by lee 2026-12-23: "Effects of the same type cannot stack": with several wearers the maximum Skill Points and the Elation for all allies count once. The CRIT DMG and DEF ignore are each wearer\'s own.',
    'Confirmed by lee 2026-12-23: "Stream Promo" reaches memosprites.',
  ]),
  baseStats: { hp: 1058.4, atk: 582.12, def: 463.05 },
  passive: {
    name: 'Center of Attention',
    text:
      'Increases the wearer\'s CRIT DMG by 48%. While the wearer is on the field, for every Elation character on the team, the maximum Skill Points +1, up to 3. For every 1 Skill Point the wearer consumes, their Elation DMG ignores 5% of DEF, up to 4 stacks. ' +
      'If 4 or more Skill Points are consumed in the same turn, gains "Stream Promo": all allies\' Elation +20%. Effects of the same type cannot stack.',
    params: { cd: [0.48, 0.56, 0.64, 0.72, 0.8], def: [0.05, 0.06, 0.07, 0.08, 0.09], elation: [0.2, 0.24, 0.28, 0.32, 0.36], stacks: [4, 4, 4, 4, 4], maxSp: [3, 3, 3, 3, 3], spent: [4, 4, 4, 4, 4] },
    stats: (lc) => [{ stat: 'critDmg', value: lc('cd') }],
    setup(ctx) {
      const { api, self } = ctx;
      self.data[FLOWERY] = true;
      const wearers = () => api.allies(self, { includeDeparted: true }).filter((u) => u.data[FLOWERY]);
      // With several wearers the first one on the field gives it. Elation characters who are away still count: they are in the team.
      const leadsMaxSp = () => wearers().find((u) => u.alive && !isDeparted(u))?.id === self.id;
      maxSpWhileOnField(ctx, () => (leadsMaxSp() ? Math.min(ctx.lc('maxSp'), elationCharacters(api, self).length) : 0));

      let spent = 0;
      ctx.on('turnStart', () => { spent = 0; });
      ctx.on('spChanged', ({ delta, by }) => {
        if (delta >= 0) return;
        spent -= delta;
        if (by?.id === self.id) {
          buffSelf(ctx, { id: FLOWERY, name: 'Center of Attention', kind: 'buff', dispellable: false, maxStacks: ctx.lc('stacks'), modifiers: [{ stat: 'defIgnore', value: ctx.lc('def'), when: { tags: ['elation'] } }] }, -delta);
        }
        if (spent >= ctx.lc('spent') && !api.getBuff(self, STREAM_PROMO)) buffSelf(ctx, { id: STREAM_PROMO, name: 'Stream Promo', kind: 'buff', dispellable: false });
      });
      const leads = () => wearers().find((u) => api.getBuff(u, STREAM_PROMO))?.id === self.id;
      api.addAura(self, `${STREAM_PROMO}.${self.id}`, (u) => u.side === self.side && isTeamUnit(u) && leads(), [{ stat: 'elation', value: ctx.lc('elation') }]);
    },
  },
};

export const todaysGoodLuck: LightConeDef = {
  id: 'todays-good-luck',
  name: "Today's Good Luck",
  rarity: 4,
  path: 'elation',
  meta: lcMeta(21065, '4.0', [], [
    'Confirmed by lee 2026-12-23: The Elation comes when the Elation Skill starts, so it already counts for its damage. The stacks stay for the whole battle (the text gives no duration).',
  ]),
  baseStats: { hp: 952.56, atk: 529.2, def: 396.9 },
  passive: {
    name: 'Decision',
    text: "Increases the wearer's CRIT Rate by 12%. When the wearer uses an Elation Skill, their Elation +12%, up to 2 stacks.",
    params: { cr: [0.12, 0.14, 0.16, 0.18, 0.2], elation: [0.12, 0.14, 0.16, 0.18, 0.2], stacks: [2, 2, 2, 2, 2] },
    stats: (lc) => [{ stat: 'critRate', value: lc('cr') }],
    setup(ctx) {
      ctx.on('beforeAction', ({ unit, slot }) => {
        if (unit.id !== ctx.self.id || slot !== 'elationSkill') return;
        buffSelf(ctx, { id: 'lc.todaysGoodLuck', name: 'Decision', kind: 'buff', dispellable: false, maxStacks: ctx.lc('stacks'), modifiers: [{ stat: 'elation', value: ctx.lc('elation') }] });
      });
    },
  },
};

const isWearer = (self: UnitState) => (u: UnitState) => u.id === self.id;

export const mushyShroomysAdventures: LightConeDef = {
  id: 'mushy-shroomys-adventures',
  name: "Mushy Shroomy's Adventures",
  rarity: 4,
  path: 'elation',
  meta: lcMeta(21064, '4.0', [], [
    'S4 is 18% Elation on nanoka; the wiki shows 20%, which breaks the pattern.',
    'Confirmed by lee 2026-12-23: The debuff lands when the Elation Skill starts, so it already counts for its damage. It always lands (the text names no chance).',
    'Confirmed by lee 2026-12-23: Several wearers add up (the text has no "cannot stack" line).',
  ]),
  baseStats: { hp: 846.72, atk: 476.28, def: 396.9 },
  passive: {
    name: 'Rumble',
    text: "Increases the wearer's Elation by 12%. When the wearer uses an Elation Skill, all enemies take 6% more Elation DMG for 2 turns.",
    params: { elation: [0.12, 0.14, 0.16, 0.18, 0.2], vuln: [0.06, 0.07, 0.08, 0.09, 0.1], turns: [2, 2, 2, 2, 2] },
    stats: (lc) => [{ stat: 'elation', value: lc('elation') }],
    setup(ctx) {
      const { api, self } = ctx;
      ctx.on('beforeAction', ({ unit, slot }) => {
        if (unit.id !== self.id || slot !== 'elationSkill') return;
        for (const e of api.enemies(self)) {
          api.addBuff(e, { id: `lc.mushyShroomysAdventures.${self.id}`, name: 'Rumble', kind: 'debuff', duration: ctx.lc('turns'), modifiers: [{ stat: 'vulnerability', value: ctx.lc('vuln'), when: { tags: ['elation'] } }] }, { source: self });
        }
      });
    },
  },
};

export const lingeringTear: LightConeDef = {
  id: 'lingering-tear',
  name: 'Lingering Tear',
  rarity: 3,
  path: 'elation',
  meta: lcMeta(20024, '4.0', [], [
    'Confirmed by lee 2026-12-23: "The Punchline held" is the team\'s Punchline, checked live on every hit; Certified Banger and Aha\'s fixed amount do not count.',
  ]),
  baseStats: { hp: 846.72, atk: 317.52, def: 264.6 },
  passive: {
    name: 'Mourning',
    text: "While the team holds 10 or more Punchline, the wearer's CRIT DMG +20%.",
    params: { cd: [0.2, 0.25, 0.3, 0.35, 0.4], need: [10, 10, 10, 10, 10] },
    setup(ctx) {
      const { api, self } = ctx;
      api.addAura(self, 'lc.lingeringTear', isWearer(self), [{ stat: 'critDmg', value: () => (api.punchline >= ctx.lc('need') ? ctx.lc('cd') : 0) }]);
    },
  },
};

export const sneering: LightConeDef = {
  id: 'sneering',
  name: 'Sneering',
  rarity: 3,
  path: 'elation',
  meta: lcMeta(20023, '4.0', [], [
    'Confirmed by lee 2026-12-23: Counts in every Aha Instant, extra turns of Aha included, from its start until the last Elation Skill is over.',
  ]),
  baseStats: { hp: 740.88, atk: 370.44, def: 264.6 },
  passive: {
    name: 'Indulgence',
    text: "When Aha Instant starts, the wearer's Elation +16% until it ends.",
    params: { elation: [0.16, 0.2, 0.24, 0.28, 0.32] },
    setup(ctx) {
      const { api, self } = ctx;
      api.addAura(self, 'lc.sneering', isWearer(self), [{ stat: 'elation', value: () => (api.ahaInstant ? ctx.lc('elation') : 0) }]);
    },
  },
};

// ───────────── Version 4.1 ─────────────

export const elationBrimmingWithBlessings: LightConeDef = {
  id: 'elation-brimming-with-blessings',
  name: 'Elation Brimming With Blessings',
  rarity: 5,
  path: 'elation',
  meta: lcMeta(24006, '4.1', [], [
    'The Ultimates of Trailblazer (Elation) (4.2) and Pearl (4.6) aim at one ally and give the Elation. The other Elation characters so far get only the ATK from it.',
    'Confirmed by lee 2026-12-23: The Elation comes after the Skill or Ultimate has done its work, so it does not count for that ability itself.',
    'Confirmed by lee 2026-12-23: "One ally character": the ability has to aim at a single ally. Abilities for the whole team and memosprites as the target do not count; the wearer as the target does.',
    'Confirmed by lee 2026-12-23: The 2 turns are the target\'s own. Several wearers add up (the text has no "cannot stack" line).',
  ]),
  baseStats: { hp: 952.56, atk: 529.2, def: 463.05 },
  passive: {
    name: 'Opening',
    text: "Increases the wearer's ATK by 20%. After the wearer uses their Skill or Ultimate on one ally character, that ally's Elation +12% for 2 turns.",
    params: { atk: [0.2, 0.25, 0.3, 0.35, 0.4], elation: [0.12, 0.15, 0.18, 0.21, 0.24], turns: [2, 2, 2, 2, 2] },
    stats: (lc) => [{ stat: 'atkPct', value: lc('atk') }],
    setup(ctx) {
      const { api, self } = ctx;
      ctx.on('afterAction', ({ unit, slot, targetType, targets }) => {
        const target = targets[0];
        if (unit.id !== self.id || targetType !== 'singleAlly' || target?.kind !== 'character' || !slot || ![...SKILL_SLOTS, 'ult'].includes(slot)) return;
        api.addBuff(target, { id: `lc.elationBrimmingWithBlessings.${self.id}`, name: 'Opening', kind: 'buff', duration: ctx.lc('turns'), modifiers: [{ stat: 'elation', value: ctx.lc('elation') }] }, { source: self });
      });
    },
  },
};

// ───────────── Version 4.2 ─────────────

export const welcomeToTheCosmicCity: LightConeDef = {
  id: 'welcome-to-the-cosmic-city',
  name: 'Welcome to the Cosmic City',
  rarity: 5,
  path: 'elation',
  meta: lcMeta(23057, '4.2', [], [
    'Confirmed by lee 2026-12-23: The Punchline comes when the Ultimate starts, after its cost is paid and before it does its work (so near the maximum of 300 Hidden MMR nothing is lost; Silver Wolf LV.999: the Hidden MMR counts as part of what she enters Godmode with).',
    'Confirmed by lee 2026-12-23: "Uses Ultimate on themselves": an Ultimate whose target is the user. Of the Elation characters only Silver Wolf LV.999\'s is one.',
    'Confirmed by lee 2026-12-23: The 3 Basic ATK uses are counted from the trigger on. Enhanced Basic ATKs count.',
    'Confirmed by lee 2026-12-23: The DEF ignore counts for every Elation DMG the wearer deals, the Top Loot Boxes too.',
  ]),
  baseStats: { hp: 1164.24, atk: 476.28, def: 529.2 },
  passive: {
    name: 'Guaranteed Victory',
    text:
      "Increases the wearer's SPD by 18%. Their Elation DMG ignores 20% of the target's DEF. When the wearer uses their Ultimate on themselves, the team gains 20 Punchline. This can trigger 1 time and is ready again after the wearer used Basic ATK 3 times.",
    params: { spd: [0.18, 0.21, 0.24, 0.27, 0.3], def: [0.2, 0.24, 0.28, 0.32, 0.36], punchline: [20, 25, 30, 35, 40], uses: [3, 3, 3, 3, 3] },
    stats: (lc) => [{ stat: 'spdPct', value: lc('spd') }, { stat: 'defIgnore', value: lc('def'), when: { tags: ['elation'] } }],
    setup(ctx) {
      const { api, self } = ctx;
      /** Basic ATKs still needed before it can trigger again. */
      let wait = 0;
      ctx.on('beforeAction', ({ unit, slot, targetType }) => {
        if (unit.id !== self.id || slot !== 'ult' || targetType !== 'self' || wait > 0) return;
        wait = ctx.lc('uses');
        api.gainPunchline(ctx.lc('punchline'), self);
      });
      ctx.on('afterAction', ({ unit, slot }) => {
        if (unit.id === self.id && slot && BASIC_SLOTS.includes(slot) && wait > 0) wait--;
      });
    },
  },
};

export const DAYDREAM = 'lc.untilTheFlowersBloomAgain';

export const untilTheFlowersBloomAgain: LightConeDef = {
  id: 'until-the-flowers-bloom-again',
  name: 'Until the Flowers Bloom Again',
  rarity: 5,
  path: 'elation',
  meta: lcMeta(23058, '4.2', [], [
    'Confirmed by lee 2026-12-23: The debuff lands when the Elation Skill starts, so it already counts for its damage. It always lands (the text names no chance) and raises all DMG taken.',
    'Confirmed by lee 2026-12-23: "Effects of the same type cannot stack": several wearers share one debuff. The highest DMG taken stays, and every use starts its 2 turns again.',
    'Confirmed by lee 2026-12-23: Max Energy above 120 counts in full steps of 10. Evanescia (480) gets the maximum of 36 steps.',
  ]),
  baseStats: { hp: 952.56, atk: 635.04, def: 463.05 },
  passive: {
    name: 'Daydream',
    text:
      "Increases the wearer's CRIT DMG by 60% and Energy Regeneration Rate by 10%. For every 10 Max Energy above 120, Energy Regeneration Rate +0.3% more (up to 360 above). When the wearer uses an Elation Skill, all enemies take 15% more DMG for 2 turns. Effects of the same type cannot stack.",
    params: { cd: [0.6, 0.75, 0.9, 1.05, 1.2], vuln: [0.15, 0.1875, 0.225, 0.2625, 0.3], turns: [2, 2, 2, 2, 2], err: [0.1, 0.115, 0.13, 0.145, 0.16], from: [120, 120, 120, 120, 120], per10: [0.003, 0.003, 0.003, 0.003, 0.003], max: [360, 360, 360, 360, 360] },
    stats: (lc) => [{ stat: 'critDmg', value: lc('cd') }, { stat: 'energyRegen', value: lc('err') }],
    setup(ctx) {
      const { api, self } = ctx;
      const over = Math.min(ctx.lc('max'), Math.max(0, api.maxEnergy(self) - ctx.lc('from')));
      api.addAura(self, `${DAYDREAM}.energy`, isWearer(self), [{ stat: 'energyRegen', value: ctx.lc('per10') * Math.floor(over / 10) }]);
      ctx.on('beforeAction', ({ unit, slot }) => {
        if (unit.id !== self.id || slot !== 'elationSkill') return;
        for (const e of api.enemies(self)) {
          // A wearer with a lower Superimposition starts the turns again but does not lower the value.
          const value = Math.max(ctx.lc('vuln'), Number(api.getBuff(e, DAYDREAM)?.data.vuln ?? 0));
          api.addBuff(e, { id: DAYDREAM, name: 'Daydream', kind: 'debuff', duration: ctx.lc('turns') }, { source: self, data: { vuln: value }, modifiers: [{ stat: 'vulnerability', value }] });
        }
      });
    },
  },
};

export const tomorrowTogether: LightConeDef = {
  id: 'tomorrow-together',
  name: 'Tomorrow, Together',
  rarity: 4,
  path: 'elation',
  meta: lcMeta(22007, '4.2', [], [
    'Confirmed by lee 2026-12-23: The Elation comes after the Ultimate has done its work, so it does not count for the Ultimate\'s own damage. It does count for the Elation Skill that Trailblazer (Elation)\'s Ultimate lets an ally use.',
    'Confirmed by lee 2026-12-23: The turn is each ally\'s own (for the wearer: it survives a turn the Ultimate was used in). It reaches memosprites.',
    'Confirmed by lee 2026-12-23: Several wearers add up (the text has no "cannot stack" line).',
  ]),
  baseStats: { hp: 952.56, atk: 476.28, def: 330.75 },
  passive: {
    name: 'Companion',
    text: "Increases the wearer's CRIT DMG by 12%. After the wearer uses their Ultimate, all allies' Elation +8% for 1 turn.",
    params: { cd: [0.12, 0.15, 0.18, 0.21, 0.24], elation: [0.08, 0.09, 0.1, 0.11, 0.12], turns: [1, 1, 1, 1, 1] },
    stats: (lc) => [{ stat: 'critDmg', value: lc('cd') }],
    setup(ctx) {
      const { api, self } = ctx;
      ctx.on('afterAction', ({ unit, slot }) => {
        if (unit.id !== self.id || slot !== 'ult') return;
        for (const u of api.allies(self)) {
          if (isTeamUnit(u)) api.addBuff(u, { id: `lc.tomorrowTogether.${self.id}`, name: 'Companion', kind: 'buff', duration: ctx.lc('turns'), modifiers: [{ stat: 'elation', value: ctx.lc('elation') }] }, { source: self });
        }
      });
    },
  },
};

// ───────────── Version 4.5 ─────────────

/** Buff ids on the wearer of Summer Rides the Surf */
export const UPDRAFT = 'lc.summerRidesTheSurf.updraft';
export const UPTREND = 'lc.summerRidesTheSurf.uptrend';

export const summerRidesTheSurf: LightConeDef = {
  id: 'summer-rides-the-surf',
  name: 'Summer Rides the Surf',
  rarity: 5,
  path: 'elation',
  meta: lcMeta(23064, '4.5', [], [
    'Confirmed by lee 2026-12-23: "Updraft" and "Uptrend" stay for the whole battle once they are there (the text gives no duration), and neither adds up.',
    'Confirmed by lee 2026-12-23: They come when the Elation Skill starts, so they count for its own DMG.',
    'Confirmed by lee 2026-12-23: The first Elation Skill of the battle is not "different from the last one". Among the characters built so far Aventurine • Waveflair ("Cheers!", "All In!") and Silver Wolf LV.999 (the normal one, Honkai-DMG Demo) have two different ones, so only they get "Uptrend".',
    'Confirmed by lee 2026-12-23: Every Elation Skill counts for the Skill Point (in an Aha Instant or not). The count goes on for the whole battle.',
  ]),
  baseStats: { hp: 952.56, atk: 582.12, def: 529.2 },
  passive: {
    name: 'Waveriding',
    text:
      "Increases the wearer's CRIT Rate by 18%. When the wearer uses their Elation Skill, gains \"Updraft\": SPD +24%. If it is another Elation Skill than the one used last time, also gains \"Uptrend\": Elation +40%. " +
      'Recovers 1 Skill Point at the start of each wave and after every 3 Elation Skills used.',
    params: { cr: [0.18, 0.21, 0.24, 0.27, 0.3], spd: [0.24, 0.28, 0.32, 0.36, 0.4], elation: [0.4, 0.55, 0.7, 0.85, 1], every: [3, 3, 3, 3, 3], sp: [1, 1, 1, 1, 1] },
    stats: (lc) => [{ stat: 'critRate', value: lc('cr') }],
    setup(ctx) {
      const { api, self } = ctx;
      let last: string | undefined;
      let used = 0;
      // Before the Elation Skill does its work, so both buffs count for its damage.
      ctx.on('beforeAction', ({ unit, slot, label }) => {
        if (unit.id !== self.id || slot !== 'elationSkill') return;
        buffSelf(ctx, { id: UPDRAFT, name: 'Updraft', kind: 'buff', modifiers: [{ stat: 'spdPct', value: ctx.lc('spd') }] });
        if (last !== undefined && last !== label) buffSelf(ctx, { id: UPTREND, name: 'Uptrend', kind: 'buff', modifiers: [{ stat: 'elation', value: ctx.lc('elation') }] });
        last = label;
      });
      ctx.on('afterAction', ({ unit, slot }) => {
        if (unit.id !== self.id || slot !== 'elationSkill') return;
        used += 1;
        if (used % ctx.lc('every') === 0) api.gainSP(ctx.lc('sp'), self);
      });
      ctx.on('waveStart', () => api.gainSP(ctx.lc('sp'), self));
    },
  },
};

export const aLittleGetaway: LightConeDef = {
  id: 'a-little-getaway',
  name: 'A Little Getaway',
  rarity: 4,
  path: 'elation',
  meta: lcMeta(21066, '4.5', [], [
    'Confirmed by lee 2026-12-23: The DEF ignore is only for the DMG of the wearer\'s Elation Skill itself.',
  ]),
  baseStats: { hp: 952.56, atk: 423.36, def: 396.9 },
  passive: {
    name: 'Whisper',
    text: "Increases the wearer's Elation by 20%. When the wearer uses their Elation Skill, ignores 8% of the target's DEF.",
    params: { elation: [0.2, 0.25, 0.3, 0.35, 0.4], def: [0.08, 0.1, 0.12, 0.14, 0.16] },
    stats: (lc) => [{ stat: 'elation', value: lc('elation') }],
    setup(ctx) {
      const { api, self } = ctx;
      api.addAura(self, `lc.aLittleGetaway.${self.id}`, (u) => u.id === self.id, [{ stat: 'defIgnore', value: ctx.lc('def'), when: { custom: (q) => q.hit?.slot === 'elationSkill' } }]);
    },
  },
};

// ───────────── Version 4.6 ─────────────

export const INK_SPLASH = 'lc.colorsForTomorrow';

export const colorsForTomorrow: LightConeDef = {
  id: 'colors-for-tomorrow',
  name: 'Colors for Tomorrow',
  rarity: 5,
  path: 'elation',
  meta: lcMeta(23055, '4.6', [], [
    'Confirmed by lee 2026-12-23: Only an Elation Skill aimed at all allies counts, so among the characters built so far only Pearl gets more than the DEF from it.',
    'Confirmed by lee 2026-12-23: All three effects come right after the wearer\'s Elation Skill, so the Elation Skills that follow in the same Aha Instant already profit. The debuff always lands (the text names no chance) and raises every kind of DMG.',
    'Confirmed by lee 2026-12-23: Several wearers add up (the text has no "cannot stack" line). The heal uses the wearer\'s Outgoing Healing and reaches the wearer and memosprites.',
  ]),
  baseStats: { hp: 1058.4, atk: 476.28, def: 595.35 },
  passive: {
    name: 'Ink Splash',
    text:
      "Increases the wearer's DEF by 48%. When the wearer uses an Elation Skill on all allies, all enemies take 22% more DMG for 3 turns, the wearer regenerates a fixed 10 Energy, and all allies are healed for 10% of the wearer's DEF.",
    params: { def: [0.48, 0.6, 0.72, 0.84, 0.96], vuln: [0.22, 0.275, 0.33, 0.385, 0.44], heal: [0.1, 0.125, 0.15, 0.175, 0.2], turns: [3, 3, 3, 3, 3], energy: [10, 10, 10, 10, 10] },
    stats: (lc) => [{ stat: 'defPct', value: lc('def') }],
    setup(ctx) {
      const { api, self } = ctx;
      ctx.on('afterAction', ({ unit, slot, targetType }) => {
        if (unit.id !== self.id || slot !== 'elationSkill' || targetType !== 'allAllies') return;
        for (const e of api.enemies(self)) {
          api.addBuff(e, { id: `${INK_SPLASH}.${self.id}`, name: 'Ink Splash', kind: 'debuff', duration: ctx.lc('turns'), modifiers: [{ stat: 'vulnerability', value: ctx.lc('vuln') }] }, { source: self });
        }
        api.gainEnergy(self, ctx.lc('energy'), { fixed: true });
        for (const u of api.allies(self)) if (isTeamUnit(u)) api.heal(self, u, ctx.lc('heal') * api.total(self, 'def'), 'Colors for Tomorrow');
      });
    },
  },
};

// ───────────── Version 4.7 ─────────────

export const IMPROV_TOUR = 'lc.uponTheFirstEchoOfAha';

export const uponTheFirstEchoOfAha: LightConeDef = {
  id: 'upon-the-first-echo-of-aha',
  name: 'Upon the First Echo of "Aha"',
  rarity: 5,
  path: 'elation',
  meta: lcMeta(23065, '4.7', [], [
    'Confirmed by lee 2026-12-23: "At most once after a gap of every 1 turn": after it triggers, the wearer\'s next turn gives no Punchline, the one after that does again. So every other turn (the Japanese text says it outright, and "once per turn" light cones are worded differently). Extra turns do not count for the gap, and the DEF ignore does not wait for it.',
    'Confirmed by lee 2026-12-23: The Punchline comes when the Skill is over, then the DEF ignore. Aeon ★ Aha\'s Follow-Up ATK already has both.',
    'Confirmed by lee 2026-12-23: The DEF ignore reaches the wearer and memosprites and stays for the whole battle. With two wearers the higher value counts once.',
    'Confirmed by lee 2026-12-23: Any Skill on one ally other than the wearer counts, whoever wears it.',
  ]),
  baseStats: { hp: 952.56, atk: 582.12, def: 529.2 },
  passive: {
    name: 'Improv Tour',
    text:
      "Increases the wearer's base SPD by 12. When the wearer uses a Skill on one other ally, the team gains 10 Punchline (at most once after a gap of every 1 turn), and then all allies' DMG ignores 16% of the target's DEF for the rest of the battle. This effect cannot stack.",
    params: { spd: [12, 14, 16, 18, 20], punchline: [10, 12, 14, 16, 18], gap: [1, 1, 1, 1, 1], def: [0.16, 0.18, 0.2, 0.22, 0.24] },
    stats: (lc) => [{ stat: 'spdBase', value: lc('spd') }],
    setup(ctx) {
      const { api, self } = ctx;
      // "After a gap of every 1 turn": the turn after the one that triggered it is skipped.
      let wait = 0;
      ctx.on('turnStart', ({ unit }) => {
        if (unit.id === self.id && wait > 0) wait -= 1;
      });
      ctx.on('afterAction', ({ unit, slot, targetType, targets }) => {
        if (unit.id !== self.id || !slot || !SKILL_SLOTS.includes(slot) || targetType !== 'singleAlly' || targets.every((t) => t.id === self.id)) return;
        if (wait === 0) {
          wait = ctx.lc('gap') + 1;
          api.gainPunchline(ctx.lc('punchline'), self);
        }
        // One id for every wearer: it does not add up.
        const value = Math.max(ctx.lc('def'), ...api.allies(self).map((u) => api.getBuff(u, IMPROV_TOUR)?.modifiers?.[0]?.value as number | undefined ?? 0));
        const def: BuffDef = { id: IMPROV_TOUR, name: 'Improv Tour', kind: 'buff', dispellable: false };
        for (const u of api.allies(self)) if (isTeamUnit(u)) api.addBuff(u, def, { source: self, modifiers: [{ stat: 'defIgnore', value }] });
      });
    },
  },
};

export const seeYouAtTheWorldsEnd: LightConeDef = {
  id: 'see-you-at-the-worlds-end',
  name: "See You at the World's End!",
  rarity: 4,
  path: 'elation',
  meta: lcMeta(22009, '4.7', [], [
    'Confirmed by lee 2026-12-23: "In the team" includes the wearer and characters who are off the field for a while. The bonus for Aeon ★ Aha needs THEM on the field, and pauses while THEY are away.',
  ]),
  baseStats: { hp: 846.72, atk: 476.28, def: 396.9 },
  passive: {
    name: 'Conspirator',
    text: "For every Elation character in the team, the wearer's CRIT DMG +6%. While Aeon ★ Aha is on the field, it increases by another 12%.",
    params: { each: [0.06, 0.07, 0.08, 0.09, 0.1], aha: [0.12, 0.14, 0.16, 0.18, 0.2] },
    setup(ctx) {
      const { api, self } = ctx;
      const value = () =>
        ctx.lc('each') * elationCharacters(api, self).length + (api.allies(self).some((u) => u.defId === AEON_AHA && !isDeparted(u)) ? ctx.lc('aha') : 0);
      api.addAura(self, `lc.seeYouAtTheWorldsEnd.${self.id}`, (u) => u.id === self.id, [{ stat: 'critDmg', value }]);
    },
  },
};

export const ELATION_LIGHT_CONES: LightConeDef[] = [whenSheDecidedToSee, dazzledByAFloweryWorld, todaysGoodLuck, mushyShroomysAdventures, lingeringTear, sneering, elationBrimmingWithBlessings, welcomeToTheCosmicCity, untilTheFlowersBloomAgain, tomorrowTogether, summerRidesTheSurf, aLittleGetaway, colorsForTomorrow, uponTheFirstEchoOfAha, seeYouAtTheWorldsEnd];
