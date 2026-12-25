/**
 * Abundance light cones. Layout explained at the top of hunt.ts.
 *
 * Healing: api.heal(source, target, amount) adds the source's Outgoing Healing (healBoost) and
 * emits a `healed` event. Time Waits for No One counts the full heal, overheal included.
 */
import type { LightConeDef } from '../../core/types';
import { canBeSelected, attackedEnemies, duringOwnAction, hpPct, isTeamUnit, pickRandom } from '../helpers';
import { BASIC_SLOTS, SKILL_SLOTS, lcMeta } from './common';
import { oncePerTurn } from '../runtime';

// ───────────── 3 stars ─────────────

export const cornucopia: LightConeDef = {
  id: 'cornucopia',
  name: 'Cornucopia',
  rarity: 3,
  path: 'abundance',
  meta: lcMeta(20001, '1.0'),
  baseStats: { hp: 952.56, atk: 264.6, def: 264.6 },
  passive: {
    name: 'Prosperity',
    text: 'When the wearer uses their Skill or Ultimate, their Outgoing Healing increases by 12%.',
    params: { heal: [0.12, 0.15, 0.18, 0.21, 0.24] },
    setup(ctx) {
      duringOwnAction(ctx, [...SKILL_SLOTS, 'ult'], { id: 'lc.cornucopia', name: 'Prosperity', kind: 'buff', modifiers: [{ stat: 'healBoost', value: ctx.lc('heal') }] });
    },
  },
};

export const fineFruit: LightConeDef = {
  id: 'fine-fruit',
  name: 'Fine Fruit',
  rarity: 3,
  path: 'abundance',
  meta: lcMeta(20008, '1.0', [], ['The Energy is boosted by each ally\'s Energy Regeneration Rate (confirmed by lee 2026-12-17).']),
  baseStats: { hp: 952.56, atk: 317.52, def: 198.45 },
  passive: {
    name: 'Savor',
    text: 'At the start of the battle, immediately regenerates 6 Energy for all allies.',
    params: { energy: [6, 7.5, 9, 10.5, 12] },
    setup(ctx) {
      ctx.on('battleStart', () => {
        for (const ally of ctx.api.allies(ctx.self)) ctx.api.gainEnergy(ally, ctx.lc('energy'), { by: ctx.self });
      });
    },
  },
};

export const multiplication: LightConeDef = {
  id: 'multiplication',
  name: 'Multiplication',
  rarity: 3,
  path: 'abundance',
  meta: lcMeta(20015, '1.0'),
  baseStats: { hp: 952.56, atk: 317.52, def: 198.45 },
  passive: {
    name: 'Denizens of Abundance',
    text: "After the wearer uses their Basic ATK, their next action will be Advanced Forward by 12%.",
    params: { advance: [0.12, 0.14, 0.16, 0.18, 0.2] },
    setup(ctx) {
      // The gauge resets when a turn begins, so advancing after the Basic ATK moves the NEXT turn.
      ctx.on('afterAction', ({ unit, slot }) => {
        if (unit.id === ctx.self.id && slot && BASIC_SLOTS.includes(slot)) ctx.api.advanceAction(ctx.self, ctx.lc('advance'), ctx.self);
      });
    },
  },
};

// ───────────── 4 stars ─────────────

export const postOpConversation: LightConeDef = {
  id: 'post-op-conversation',
  name: 'Post-Op Conversation',
  rarity: 4,
  path: 'abundance',
  meta: lcMeta(21000, '1.0'),
  baseStats: { hp: 1058.4, atk: 423.36, def: 330.75 },
  passive: {
    name: 'Mutual Healing',
    text: "Increases the wearer's Energy Regeneration Rate by 8% and increases Outgoing Healing when they use their Ultimate by 12%.",
    params: { err: [0.08, 0.1, 0.12, 0.14, 0.16], heal: [0.12, 0.15, 0.18, 0.21, 0.24] },
    stats: (lc) => [{ stat: 'energyRegen', value: lc('err') }],
    setup(ctx) {
      duringOwnAction(ctx, ['ult'], { id: 'lc.postOp', name: 'Mutual Healing', kind: 'buff', modifiers: [{ stat: 'healBoost', value: ctx.lc('heal') }] });
    },
  },
};

export const sharedFeeling: LightConeDef = {
  id: 'shared-feeling',
  name: 'Shared Feeling',
  rarity: 4,
  path: 'abundance',
  meta: lcMeta(21007, '1.0', [], ['The Energy is boosted by each ally\'s Energy Regeneration Rate (confirmed by lee 2026-12-17).']),
  baseStats: { hp: 952.56, atk: 423.36, def: 396.9 },
  passive: {
    name: 'Cure and Repair',
    text: "Increases the wearer's Outgoing Healing by 10%. When using Skill, regenerates 2.0 Energy for all allies.",
    params: { heal: [0.1, 0.125, 0.15, 0.175, 0.2], energy: [2, 2.5, 3, 3.5, 4] },
    stats: (lc) => [{ stat: 'healBoost', value: lc('heal') }],
    setup(ctx) {
      ctx.on('afterAction', ({ unit, slot }) => {
        if (unit.id !== ctx.self.id || !slot || !SKILL_SLOTS.includes(slot)) return;
        for (const ally of ctx.api.allies(ctx.self)) ctx.api.gainEnergy(ally, ctx.lc('energy'), { by: ctx.self });
      });
    },
  },
};

export const perfectTiming: LightConeDef = {
  id: 'perfect-timing',
  name: 'Perfect Timing',
  rarity: 4,
  path: 'abundance',
  meta: lcMeta(21014, '1.0'),
  baseStats: { hp: 952.56, atk: 423.36, def: 396.9 },
  passive: {
    name: 'Refraction of Sightline',
    text:
      "Increases the wearer's Effect RES by 16% and increases Outgoing Healing by an amount that is equal to 33% of Effect RES. Outgoing Healing can be increased this way by up to 15%.",
    params: { effectRes: [0.16, 0.2, 0.24, 0.28, 0.32], ratio: [0.33, 0.36, 0.39, 0.42, 0.45], cap: [0.15, 0.18, 0.21, 0.24, 0.27] },
    stats: (lc) => [
      { stat: 'effectRes', value: lc('effectRes') },
      { stat: 'healBoost', value: (q) => Math.min(lc('cap'), q.api.getStat(q.holder, 'effectRes') * lc('ratio')) },
    ],
  },
};

export const quidProQuo: LightConeDef = {
  id: 'quid-pro-quo',
  name: 'Quid Pro Quo',
  rarity: 4,
  path: 'abundance',
  meta: lcMeta(21021, '1.0', [], [
    'Confirmed by lee 2026-12-19: Only allies that use Energy can be picked (the wiki says the game may pick a no-Energy ally and waste it; we skip them).',
  ]),
  baseStats: { hp: 952.56, atk: 423.36, def: 396.9 },
  passive: {
    name: 'Enjoy With Rapture',
    text: "At the start of the wearer's turn, regenerates 8 Energy for a randomly chosen ally (excluding the wearer) whose current Energy is lower than 50%.",
    params: { energy: [8, 10, 12, 14, 16] },
    setup(ctx) {
      const { api, self } = ctx;
      ctx.on('turnStart', ({ unit }) => {
        if (unit.id !== self.id) return;
        const low = api.allies(self).filter((a) => a.id !== self.id && api.maxEnergy(a) > 0 && a.energy < api.maxEnergy(a) * 0.5);
        const pick = pickRandom(api, low);
        if (pick) api.gainEnergy(pick, ctx.lc('energy'), { by: self });
      });
    },
  },
};

export const warmthShortensColdNights: LightConeDef = {
  id: 'warmth-shortens-cold-nights',
  name: 'Warmth Shortens Cold Nights',
  rarity: 4,
  path: 'abundance',
  meta: lcMeta(21028, '1.0'),
  baseStats: { hp: 1058.4, atk: 370.44, def: 396.9 },
  passive: {
    name: 'Tiny Light',
    text: "Increases the wearer's Max HP by 16%. When using Basic ATK or Skill, restores all allies' HP by an amount equal to 2.0% of their respective Max HP.",
    params: { hp: [0.16, 0.2, 0.24, 0.28, 0.32], heal: [0.02, 0.025, 0.03, 0.035, 0.04] },
    stats: (lc) => [{ stat: 'hpPct', value: lc('hp') }],
    setup(ctx) {
      const { api, self } = ctx;
      ctx.on('afterAction', ({ unit, slot }) => {
        if (unit.id !== self.id || !slot || ![...BASIC_SLOTS, ...SKILL_SLOTS].includes(slot)) return;
        for (const ally of api.allies(self)) api.heal(self, ally, api.maxHp(ally) * ctx.lc('heal'), 'Warmth Shortens Cold Nights');
      });
    },
  },
};

// ───────────── 5 stars ─────────────

export const timeWaitsForNoOne: LightConeDef = {
  id: 'time-waits-for-no-one',
  name: 'Time Waits for No One',
  rarity: 5,
  path: 'abundance',
  meta: lcMeta(
    23013,
    '1.0',
    [],
    [
      '"1 time per turn" = once per the wearer\'s own turn (confirmed by lee 2026-12-17).',
      'Confirmed by lee 2026-12-19: The record adds up every heal (overheal included) and is emptied each time it deals its Additional DMG.',
      'Confirmed by lee 2026-12-19: "Not affected by other buffs": no DMG Boost, CRIT, DEF ignore or RES PEN; enemy DEF, RES, Vulnerability and Broken still apply.',
    ],
  ),
  baseStats: { hp: 1270.08, atk: 476.28, def: 463.05 },
  passive: {
    name: 'Morn, Noon, Dusk, and Night',
    text:
      "Increases the wearer's Max HP by 18% and Outgoing Healing by 12%. When the wearer heals allies, record the amount of Outgoing Healing. When any ally launches an attack, " +
      "a random attacked enemy takes Additional DMG equal to 36% of the recorded Outgoing Healing value. The type of this Additional DMG is of the same Type as the wearer's. " +
      'This Additional DMG is not affected by other buffs, and can only occur 1 time per turn.',
    params: { hp: [0.18, 0.21, 0.24, 0.27, 0.3], heal: [0.12, 0.14, 0.16, 0.18, 0.2], dmg: [0.36, 0.42, 0.48, 0.54, 0.6] },
    stats: (lc) => [
      { stat: 'hpPct', value: lc('hp') },
      { stat: 'healBoost', value: lc('heal') },
    ],
    setup(ctx) {
      const { api, self } = ctx;
      self.data.twfnoRecord = 0;
      const once = oncePerTurn(ctx, 'twfno');
      ctx.on('healed', ({ source, target, amount }) => {
        if (source.id === self.id && target.side === self.side) self.data.twfnoRecord = (self.data.twfnoRecord as number) + amount;
      });
      ctx.on('afterAttack', ({ unit, hits }) => {
        if (unit.side !== self.side || !self.element) return;
        const record = self.data.twfnoRecord as number;
        if (record <= 0) return;
        const target = pickRandom(api, attackedEnemies(unit, hits).filter((t) => t.alive));
        if (!target || !once()) return;
        self.data.twfnoRecord = 0;
        api.dealDamage({
          source: self,
          target,
          label: 'Time Waits for No One',
          tags: ['additional'],
          element: self.element,
          scaling: 'hp',
          multiplier: 0,
          flat: record * ctx.lc('dmg'),
          noAttackerBuffs: true,
          ownRecord: true,
        });
      });
    },
  },
};

// ───────────── 1.1 ─────────────

export const echoesOfTheCoffin: LightConeDef = {
  id: 'echoes-of-the-coffin',
  name: 'Echoes of the Coffin',
  rarity: 5,
  path: 'abundance',
  meta: lcMeta(23008, '1.1', [], [
    'Confirmed by lee 2026-12-19: Energy: once per attack, 3 for every different enemy the attack hit (at most 3 enemies), boosted by Energy Regeneration Rate. Follow-ups and summon attacks count (the wiki notes Lingsha\'s Fuyuan does).',
    'Confirmed by lee 2026-12-19: SPD +12 lasts for each ally\'s next turn (counts down at the end of that ally\'s turn).',
  ]),
  baseStats: { hp: 1164.24, atk: 582.12, def: 396.9 },
  passive: {
    name: 'Thorns',
    text:
      "Increases the wearer's ATK by 24%. After the wearer uses an attack, for each different enemy target the wearer hits, regenerates 3 Energy, up to 3 times per attack. " +
      'After the wearer uses their Ultimate, all allies gain 12 SPD for 1 turn.',
    params: { atk: [0.24, 0.28, 0.32, 0.36, 0.4], spd: [12, 14, 16, 18, 20], energy: [3, 3.5, 4, 4.5, 5], max: [3, 3, 3, 3, 3] },
    stats: (lc) => [{ stat: 'atkPct', value: lc('atk') }],
    setup(ctx) {
      const { api, self } = ctx;
      ctx.on('afterAttack', ({ unit, hits }) => {
        if (unit.id !== self.id) return;
        const n = Math.min(ctx.lc('max'), attackedEnemies(self, hits).length);
        if (n > 0) api.gainEnergy(self, ctx.lc('energy') * n);
      });
      ctx.on('afterAction', ({ unit, slot }) => {
        if (unit.id !== self.id || slot !== 'ult') return;
        for (const u of api.allies(self)) {
          api.addBuff(u, { id: 'lc.echoesOfTheCoffin', name: 'Thorns (SPD)', kind: 'buff', duration: 1, modifiers: [{ stat: 'spdFlat', value: ctx.lc('spd') }] }, { source: self });
        }
      });
    },
  },
};

// ───────────── 1.5 ─────────────

export const heyOverHere: LightConeDef = {
  id: 'hey-over-here',
  name: 'Hey, Over Here',
  rarity: 4,
  path: 'abundance',
  meta: lcMeta(22001, '1.5', [], [
    'Confirmed by lee 2026-12-19: The Outgoing Healing buff is given when the Skill starts, so it boosts that Skill\'s own heal. It lasts 2 of the wearer\'s turns after that one (engine rule).',
  ]),
  baseStats: { hp: 952.56, atk: 423.36, def: 396.9 },
  passive: {
    name: "I'm Not Afraid!",
    text: "Increases the wearer's Max HP by 8%. When the wearer uses their Skill, their Outgoing Healing increases by 16% for 2 turns.",
    params: { hp: [0.08, 0.09, 0.1, 0.11, 0.12], heal: [0.16, 0.19, 0.22, 0.25, 0.28], turns: [2, 2, 2, 2, 2] },
    stats: (lc) => [{ stat: 'hpPct', value: lc('hp') }],
    setup(ctx) {
      const { api, self } = ctx;
      ctx.on('beforeAction', ({ unit, slot }) => {
        if (unit.id !== self.id || !slot || !SKILL_SLOTS.includes(slot)) return;
        api.addBuff(self, { id: 'lc.heyOverHere', name: "I'm Not Afraid!", kind: 'buff', duration: ctx.lc('turns'), modifiers: [{ stat: 'healBoost', value: ctx.lc('heal') }] }, { source: self });
      });
    },
  },
};

export const nightOfFright: LightConeDef = {
  id: 'night-of-fright',
  name: 'Night of Fright',
  rarity: 5,
  path: 'abundance',
  meta: lcMeta(23017, '1.5', [], [
    'Confirmed by lee 2026-12-22: memosprites are ally targets: the heal can pick one (10% of its own Max HP), and a heal from the wearer gives it the ATK stacks.',
    'Confirmed by lee 2026-12-19: the heal comes AFTER the ally\'s Ultimate resolves, so it picks the lowest-HP % character after any heals or HP changes from that Ultimate. 10% of THAT ally\'s Max HP, boosted by the wearer\'s Outgoing Healing and the target\'s Incoming Healing; ties go to the earlier lineup slot.',
    'Confirmed by lee 2026-12-19: ATK stacks are tracked on each healed ally: +1 for each heal the wearer gives that ally (any heal, this cone\'s included), max 5, and each new stack refreshes that ally\'s 2 turns.',
  ]),
  baseStats: { hp: 1164.24, atk: 476.28, def: 529.2 },
  passive: {
    name: 'Deep, Deep Breaths',
    text:
      "Increases the wearer's Energy Regeneration Rate by 12%. When any ally uses their Ultimate, the wearer heals the ally with the lowest HP % for 10% of that ally's Max HP. " +
      "When the wearer heals an ally, that ally's ATK +2.4% for 2 turns, stacking up to 5 times.",
    params: { err: [0.12, 0.14, 0.16, 0.18, 0.2], heal: [0.1, 0.11, 0.12, 0.13, 0.14], atk: [0.024, 0.028, 0.032, 0.036, 0.04], stacks: [5, 5, 5, 5, 5], turns: [2, 2, 2, 2, 2] },
    stats: (lc) => [{ stat: 'energyRegen', value: lc('err') }],
    setup(ctx) {
      const { api, self } = ctx;
      // After the Ultimate resolves (lee 2026-12-19), so the lowest-HP ally is picked after its effects.
      ctx.on('afterAction', ({ unit, kind }) => {
        if (kind !== 'ult' || unit.side !== self.side || !self.alive) return;
        const team = api.allies(self).filter((u) => isTeamUnit(u) && canBeSelected(u));
        const low = team.reduce((b, u) => (u.hp / api.maxHp(u) < b.hp / api.maxHp(b) ? u : b), team[0] ?? self);
        api.heal(self, low, ctx.lc('heal') * api.maxHp(low), 'Night of Fright');
      });
      ctx.on('healed', ({ source, target }) => {
        if (source.id !== self.id || target.side !== self.side) return;
        api.addBuff(
          target,
          { id: 'lc.nightOfFright', name: 'Deep, Deep Breaths', kind: 'buff', duration: ctx.lc('turns'), maxStacks: ctx.lc('stacks'), modifiers: [{ stat: 'atkPct', value: ctx.lc('atk') }] },
          { source: self, stacks: 1 },
        );
      });
    },
  },
};

// ───────────── Version 2.0 ─────────────

export const whatIsReal: LightConeDef = {
  id: 'what-is-real',
  name: 'What Is Real?',
  rarity: 4,
  path: 'abundance',
  meta: lcMeta(21035, '2.0', [], ['Confirmed by lee 2026-12-19: The heal comes after the Basic ATK ends (enhanced Basic ATKs count).']),
  baseStats: { hp: 1058.4, atk: 423.36, def: 330.75 },
  passive: {
    name: 'Hypothesis',
    text: "Increases the wearer's Break Effect by 24%. After using Basic ATK, restores HP for the wearer by an amount equal to 2% of Max HP plus 800.",
    params: { be: [0.24, 0.3, 0.36, 0.42, 0.48], heal: [0.02, 0.025, 0.03, 0.035, 0.04], flat: [800, 800, 800, 800, 800] },
    stats: (lc) => [{ stat: 'breakEffect', value: lc('be') }],
    setup(ctx) {
      const { api, self } = ctx;
      ctx.on('afterAction', ({ unit, slot }) => {
        if (unit.id !== self.id || !slot || !BASIC_SLOTS.includes(slot)) return;
        api.heal(self, self, api.maxHp(self) * ctx.lc('heal') + ctx.lc('flat'), 'What Is Real?');
      });
    },
  },
};

// ───────────── Version 2.5 ─────────────

export const scentAloneStaysTrue: LightConeDef = {
  id: 'scent-alone-stays-true',
  name: 'Scent Alone Stays True',
  rarity: 5,
  path: 'abundance',
  meta: lcMeta(23032, '2.5', undefined, [
    'Confirmed by lee 2026-12-19: Woefree goes on every enemy the Ultimate hit, after the Ultimate (so that Ultimate does not get it).',
    'Confirmed by lee 2026-12-19: The extra +8% is checked once, when Woefree is applied: the wearer\'s Break Effect at 150% or more at that moment.',
    'Confirmed by lee 2026-12-19: Woefree from two wearers does not stack: a new one replaces the old one on that enemy.',
  ]),
  baseStats: { hp: 1058.4, atk: 529.2, def: 529.2 },
  passive: {
    name: 'Contentment',
    text:
      "Increases the wearer's Break Effect by 60%. After the wearer uses Ultimate to attack enemies, inflicts Woefree on them for 2 turns: they take 10% more DMG, " +
      "or 18% if the wearer's Break Effect is 150% or higher.",
    params: { be: [0.6, 0.7, 0.8, 0.9, 1], vuln: [0.1, 0.12, 0.14, 0.16, 0.18], threshold: [1.5, 1.5, 1.5, 1.5, 1.5], extra: [0.08, 0.1, 0.12, 0.14, 0.16], turns: [2, 2, 2, 2, 2] },
    stats: (lc) => [{ stat: 'breakEffect', value: lc('be') }],
    setup(ctx) {
      const { api, self } = ctx;
      ctx.on('afterAttack', ({ unit, kind, hits }) => {
        if (unit.id !== self.id || kind !== 'ult') return;
        const high = api.getStat(self, 'breakEffect') >= ctx.lc('threshold') - 1e-9;
        const vuln = ctx.lc('vuln') + (high ? ctx.lc('extra') : 0);
        for (const e of attackedEnemies(self, hits)) {
          if (!e.alive) continue;
          api.addBuff(e, { id: 'lc.woefree', name: 'Woefree', kind: 'debuff', duration: ctx.lc('turns'), modifiers: [{ stat: 'vulnerability', value: vuln }] }, { source: self });
        }
      });
    },
  },
};

// ───────────── Version 2.6 ─────────────

export const dreamsMontage: LightConeDef = {
  id: 'dreams-montage',
  name: "Dream's Montage",
  rarity: 4,
  path: 'abundance',
  meta: lcMeta(21048, '2.6', [], [
    'Confirmed by lee 2026-12-20: one trigger per attack that hit at least one Weakness Broken enemy (not one per enemy); "after attacking" is checked after DMG and Toughness, so an enemy Broken by that attack counts.',
    'Confirmed by lee 2026-12-20: "2 times per turn" resets at the start of the wearer\'s own turn; Follow-up ATKs count (Lingsha\'s Fuyuan included). The 3 Energy is boosted by Energy Regeneration Rate.',
  ]),
  baseStats: { hp: 952.56, atk: 423.36, def: 396.9 },
  passive: {
    name: 'Academy-Style Edit',
    text: "Increases the wearer's SPD by 8%. After attacking enemy targets that are Weakness Broken, regenerates 3 Energy. Can trigger up to 2 times per turn.",
    params: { spd: [0.08, 0.09, 0.1, 0.11, 0.12], energy: [3, 3.5, 4, 4.5, 5], times: [2, 2, 2, 2, 2] },
    stats: (lc) => [{ stat: 'spdPct', value: lc('spd') }],
    setup(ctx) {
      const { api, self } = ctx;
      const USED = 'lcDreamsMontageUsed';
      ctx.on('turnStart', ({ unit }) => {
        if (unit.id === self.id) self.data[USED] = 0;
      });
      ctx.on('afterAttack', ({ unit, hits }) => {
        if (unit.id !== self.id) return;
        const used = Number(self.data[USED] ?? 0);
        if (used >= ctx.lc('times')) return;
        if (!attackedEnemies(self, hits).some((e) => e.broken)) return;
        self.data[USED] = used + 1;
        api.gainEnergy(self, ctx.lc('energy'));
      });
    },
  },
};

// ───────────── Version 3.4 ─────────────

export const untoTomorrowsMorrow: LightConeDef = {
  id: 'unto-tomorrows-morrow',
  name: "Unto Tomorrow's Morrow",
  rarity: 4,
  path: 'abundance',
  meta: lcMeta(21055, '3.4', [], [
    'Confirmed by lee 2026-12-22: The 50% HP check is live on every hit, for characters and memosprites. Two wearers add up (the text does not say it cannot stack).',
  ]),
  baseStats: { hp: 1058.4, atk: 476.28, def: 396.9 },
  passive: {
    name: 'Farewell',
    text: "Increases the wearer's Outgoing Healing by 12%. When an ally target's current HP percentage is greater than or equal to 50%, increases the DMG dealt by 12%.",
    params: { heal: [0.12, 0.15, 0.18, 0.21, 0.24], hp: [0.5, 0.5, 0.5, 0.5, 0.5], dmg: [0.12, 0.14, 0.16, 0.18, 0.2] },
    stats: (lc) => [{ stat: 'healBoost', value: lc('heal') }],
    setup(ctx) {
      ctx.api.addAura(ctx.self, 'lc.untoTomorrowsMorrow', (u) => u.side === ctx.self.side && isTeamUnit(u), [
        { stat: 'dmgBoost', value: (q) => (hpPct(q.api, q.holder) >= ctx.lc('hp') - 1e-9 ? ctx.lc('dmg') : 0) },
      ]);
    },
  },
};

export const ABUNDANCE_LIGHT_CONES: LightConeDef[] = [
  cornucopia,
  fineFruit,
  multiplication,
  postOpConversation,
  sharedFeeling,
  perfectTiming,
  quidProQuo,
  warmthShortensColdNights,
  timeWaitsForNoOne,
  echoesOfTheCoffin,
  heyOverHere,
  nightOfFright,
  whatIsReal,
  scentAloneStaysTrue,
  dreamsMontage,
  untoTomorrowsMorrow,
];
