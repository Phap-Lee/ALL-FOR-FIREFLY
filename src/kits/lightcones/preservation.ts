/**
 * Preservation light cones. Layout explained at the top of hunt.ts.
 *
 * Enemy hits take HP (never below 1, lee 2026-12-17), so DMG reduction, shields and low-HP
 * conditions here all work. Shields are buffs flagged 'shield' with the amount in data.shield;
 * the engine drains them before HP.
 */
import type { LightConeDef, StatModifier, UnitState } from '../../core/types';
import { hasSummon, hpPct, tryDebuff, isTeamUnit } from '../helpers';
import { buffSelf, lcMeta, onAttacked } from './common';

const hasShield = (u: { buffs: { def: { flags?: string[] } }[] }) => u.buffs.some((b) => b.def.flags?.includes('shield'));

// ───────────── 3 stars ─────────────

export const amber: LightConeDef = {
  id: 'amber',
  name: 'Amber',
  rarity: 3,
  path: 'preservation',
  meta: lcMeta(20003, '1.0'),
  baseStats: { hp: 846.72, atk: 264.6, def: 330.75 },
  passive: {
    name: 'Stasis',
    text: "Increases the wearer's DEF by 16%. If the wearer's current HP percentage is lower than 50%, increases their DEF by a further 16%.",
    params: { def: [0.16, 0.2, 0.24, 0.28, 0.32], lowHpDef: [0.16, 0.2, 0.24, 0.28, 0.32] },
    stats: (lc) => [
      { stat: 'defPct', value: lc('def') },
      { stat: 'defPct', value: (q) => (hpPct(q.api, q.holder) < 0.5 ? lc('lowHpDef') : 0) },
    ],
  },
};

export const defense: LightConeDef = {
  id: 'defense',
  name: 'Defense',
  rarity: 3,
  path: 'preservation',
  meta: lcMeta(20010, '1.0'),
  baseStats: { hp: 952.56, atk: 264.6, def: 264.6 },
  passive: {
    name: 'Revitalization',
    text: 'When the wearer unleashes their Ultimate, they restore HP by 18% of their Max HP.',
    params: { heal: [0.18, 0.21, 0.24, 0.27, 0.3] },
    setup(ctx) {
      ctx.on('afterAction', ({ unit, slot }) => {
        if (unit.id === ctx.self.id && slot === 'ult') ctx.api.heal(ctx.self, ctx.self, ctx.api.maxHp(ctx.self) * ctx.lc('heal'), 'Defense');
      });
    },
  },
};

export const pioneering: LightConeDef = {
  id: 'pioneering',
  name: 'Pioneering',
  rarity: 3,
  path: 'preservation',
  meta: lcMeta(20017, '1.0'),
  baseStats: { hp: 952.56, atk: 264.6, def: 264.6 },
  passive: {
    name: 'IPC',
    text: "When the wearer Breaks an enemy's Weakness, the wearer restores HP by 12% of their Max HP.",
    params: { heal: [0.12, 0.14, 0.16, 0.18, 0.2] },
    setup(ctx) {
      ctx.on('weaknessBreak', ({ breaker }) => {
        if (breaker.id === ctx.self.id) ctx.api.heal(ctx.self, ctx.self, ctx.api.maxHp(ctx.self) * ctx.lc('heal'), 'Pioneering');
      });
    },
  },
};

// ───────────── 4 stars ─────────────

export const dayOneOfMyNewLife: LightConeDef = {
  id: 'day-one-of-my-new-life',
  name: 'Day One of My New Life',
  rarity: 4,
  path: 'preservation',
  meta: lcMeta(21002, '1.0', [], ['Confirmed by lee 2026-12-19: Two wearers do not stack (same buff id).']),
  baseStats: { hp: 952.56, atk: 370.44, def: 463.05 },
  passive: {
    name: 'At This Very Moment',
    text: "Increases the wearer's DEF by 16%. After entering battle, increases All-Type RES of all allies by 8%. Abilities of the same type cannot stack.",
    params: { def: [0.16, 0.18, 0.2, 0.22, 0.24], res: [0.08, 0.09, 0.1, 0.11, 0.12] },
    stats: (lc) => [{ stat: 'defPct', value: lc('def') }],
    setup(ctx) {
      ctx.on('battleStart', () => {
        for (const ally of ctx.api.allies(ctx.self)) {
          ctx.api.addBuff(ally, { id: 'lc.dayOne', name: 'At This Very Moment', kind: 'buff', dispellable: false, modifiers: [{ stat: 'allRes', value: ctx.lc('res') }] }, { source: ctx.self });
        }
      });
    },
  },
};

export const landausChoice: LightConeDef = {
  id: 'landaus-choice',
  name: "Landau's Choice",
  rarity: 4,
  path: 'preservation',
  meta: lcMeta(21009, '1.0', [], ['Wiki gameplay notes: Aggro +200%.']),
  baseStats: { hp: 952.56, atk: 423.36, def: 396.9 },
  passive: {
    name: 'Time Fleets Away',
    text: 'The wearer is more likely to be attacked, and DMG taken is reduced by 16%.',
    params: { aggro: [2, 2, 2, 2, 2], dmgTaken: [0.16, 0.18, 0.2, 0.22, 0.24] },
    stats: (lc) => [
      { stat: 'tauntPct', value: lc('aggro') },
      { stat: 'dmgReduction', value: lc('dmgTaken') },
    ],
  },
};

export const trendOfTheUniversalMarket: LightConeDef = {
  id: 'trend-of-the-universal-market',
  name: 'Trend of the Universal Market',
  rarity: 4,
  path: 'preservation',
  meta: lcMeta(21016, '1.0', [], ['Confirmed by lee 2026-12-19: The Burn is Fire DoT scaling on the wearer\'s DEF when it ticks.']),
  baseStats: { hp: 1058.4, atk: 370.44, def: 396.9 },
  passive: {
    name: 'A New Round of Shuffling',
    text:
      "Increases the wearer's DEF by 16%. When the wearer is attacked, there is a 100% base chance to Burn the enemy. " +
      "For each turn, the wearer deals DoT that is equal to 40% of the wearer's DEF for 2 turn(s).",
    params: { def: [0.16, 0.2, 0.24, 0.28, 0.32], chance: [1, 1.05, 1.1, 1.15, 1.2], dot: [0.4, 0.5, 0.6, 0.7, 0.8] },
    stats: (lc) => [{ stat: 'defPct', value: lc('def') }],
    setup(ctx) {
      onAttacked(ctx, (attacker) => {
        if (!attacker.alive) return;
        tryDebuff(
          ctx,
          attacker,
          {
            id: 'lc.trendBurn',
            name: 'Burn (Trend of the Universal Market)',
            kind: 'debuff',
            duration: 2,
            tick: 'holderTurnStart',
            flags: ['dot', 'burn'],
            dot: { element: 'fire', multiplier: ctx.lc('dot'), scaling: 'def' },
          },
          ctx.lc('chance'),
        );
      });
    },
  },
};

export const weAreWildfire: LightConeDef = {
  id: 'we-are-wildfire',
  name: 'We Are Wildfire',
  rarity: 4,
  path: 'preservation',
  meta: lcMeta(21023, '1.0'),
  baseStats: { hp: 740.88, atk: 476.28, def: 463.05 },
  passive: {
    name: 'Teary-Eyed',
    text:
      'At the start of the battle, the DMG dealt to all allies decreases by 8% for 5 turn(s). At the same time, immediately restores HP to all allies equal to 30% ' +
      "of the respective HP difference between the characters' Max HP and current HP.",
    params: { heal: [0.3, 0.35, 0.4, 0.45, 0.5], dmgTaken: [0.08, 0.1, 0.12, 0.14, 0.16] },
    setup(ctx) {
      const { api, self } = ctx;
      ctx.on('battleStart', () => {
        for (const ally of api.allies(self)) {
          api.addBuff(ally, { id: 'lc.weAreWildfire', name: 'Teary-Eyed', kind: 'buff', duration: 5, modifiers: [{ stat: 'dmgReduction', value: ctx.lc('dmgTaken') }] }, { source: self });
          const missing = api.maxHp(ally) - ally.hp;
          if (missing > 0) api.heal(self, ally, missing * ctx.lc('heal'), 'We Are Wildfire');
        }
      });
    },
  },
};

export const thisIsMe: LightConeDef = {
  id: 'this-is-me',
  name: 'This Is Me!',
  rarity: 4,
  path: 'preservation',
  meta: lcMeta(21030, '1.0', [], [
    'Confirmed by lee 2026-12-19: The bonus is flat DMG added to the first Ultimate hit on each enemy (before DMG Boost, CRIT, DEF and RES).',
  ]),
  baseStats: { hp: 846.72, atk: 370.44, def: 529.2 },
  passive: {
    name: 'New Chapter',
    text:
      "Increases the wearer's DEF by 16%. Increases the DMG of the wearer when they use their Ultimate by 60% of the wearer's DEF. " +
      "This effect only applies 1 time per enemy target during each use of the wearer's Ultimate.",
    params: { def: [0.16, 0.2, 0.24, 0.28, 0.32], dmg: [0.6, 0.75, 0.9, 1.05, 1.2] },
    stats: (lc) => [{ stat: 'defPct', value: lc('def') }],
    setup(ctx) {
      const { api, self } = ctx;
      let boosted = new Set<string>();
      ctx.on('beforeAction', ({ unit, slot }) => {
        if (unit.id === self.id && slot === 'ult') boosted = new Set();
      });
      ctx.on('beforeHit', ({ req }) => {
        if (req.source.id !== self.id || !req.tags.includes('ult') || req.target.side === self.side) return;
        if (boosted.has(req.target.id)) return;
        boosted.add(req.target.id);
        req.flat = (req.flat ?? 0) + api.total(self, 'def') * ctx.lc('dmg');
      });
    },
  },
};

// ───────────── 5 stars ─────────────

export const momentOfVictory: LightConeDef = {
  id: 'moment-of-victory',
  name: 'Moment of Victory',
  rarity: 5,
  path: 'preservation',
  meta: lcMeta(23005, '1.0', [], ['Wiki gameplay notes: Aggro +200%.']),
  baseStats: { hp: 1058.4, atk: 476.28, def: 595.35 },
  passive: {
    name: 'Verdict',
    text:
      "Increases the wearer's DEF by 24% and Effect Hit Rate by 24%. Increases the chance for the wearer to be attacked by enemies. " +
      "When the wearer is attacked, increase their DEF by an extra 24% until the end of the wearer's turn.",
    params: { aggro: [2, 2, 2, 2, 2], def: [0.24, 0.28, 0.32, 0.36, 0.4], extraDef: [0.24, 0.28, 0.32, 0.36, 0.4], ehr: [0.24, 0.28, 0.32, 0.36, 0.4] },
    stats: (lc) => [
      { stat: 'defPct', value: lc('def') },
      { stat: 'effectHitRate', value: lc('ehr') },
      { stat: 'tauntPct', value: lc('aggro') },
    ],
    setup(ctx) {
      onAttacked(ctx, () =>
        buffSelf(ctx, { id: 'lc.verdict', name: 'Verdict', kind: 'buff', duration: 1, modifiers: [{ stat: 'defPct', value: ctx.lc('extraDef') }] }),
      );
    },
  },
};

export const textureOfMemories: LightConeDef = {
  id: 'texture-of-memories',
  name: 'Texture of Memories',
  rarity: 5,
  path: 'preservation',
  meta: lcMeta(24002, '1.0', [], ['Confirmed by lee 2026-12-19: The 3-turn cooldown counts the wearer\'s real turns.']),
  baseStats: { hp: 1058.4, atk: 423.36, def: 529.2 },
  passive: {
    name: 'Treasure',
    text:
      "Increases the wearer's Effect RES by 8%. If the wearer is attacked and has no Shield, they gain a Shield equal to 16% of their Max HP for 2 turn(s). " +
      'This effect can only be triggered once every 3 turn(s). If the wearer has a Shield when attacked, the DMG they receive decreases by 12%.',
    params: { effectRes: [0.08, 0.1, 0.12, 0.14, 0.16], shield: [0.16, 0.2, 0.24, 0.28, 0.32], dmgTaken: [0.12, 0.15, 0.18, 0.21, 0.24] },
    stats: (lc) => [
      { stat: 'effectRes', value: lc('effectRes') },
      { stat: 'dmgReduction', value: (q) => (hasShield(q.holder) ? lc('dmgTaken') : 0) },
    ],
    setup(ctx) {
      const { api, self } = ctx;
      self.data.textureCd = 0;
      ctx.on('turnStart', ({ unit }) => {
        if (unit.id === self.id) self.data.textureCd = Math.max(0, (self.data.textureCd as number) - 1);
      });
      onAttacked(ctx, () => {
        if (hasShield(self) || (self.data.textureCd as number) > 0) return;
        self.data.textureCd = 3;
        const amount = api.maxHp(self) * ctx.lc('shield') * (1 + api.getStat(self, 'shieldBoost'));
        api.addBuff(self, { id: 'lc.textureShield', name: 'Treasure (Shield)', kind: 'buff', duration: 2, flags: ['shield'] }, { source: self, data: { shield: amount } });
      });
    },
  },
};

// ───────────── Version 1.3 ─────────────

export const sheAlreadyShutHerEyes: LightConeDef = {
  id: 'she-already-shut-her-eyes',
  name: 'She Already Shut Her Eyes',
  rarity: 5,
  path: 'preservation',
  meta: lcMeta(23011, '1.3', [], [
    'Confirmed by lee 2026-12-19: the wave-start "restores HP equal to 80% of their lost HP" is an HP restoration, not a heal (like Fu Xuan\'s Talent): Outgoing/Incoming Healing do not change it and it triggers no heal effects. Only wave 1 exists in the simulator and everyone starts at full HP, so it does nothing yet.',
    'Confirmed by lee 2026-12-22: that HP restoration reaches memosprites too.',
    'Confirmed by lee 2026-12-19: "The wearer\'s HP is reduced" = any HP loss (the hpReduced event): enemy hits, DMG distributed to the wearer (Fu Xuan) and paying HP. A hit fully absorbed by a Shield does not count.',
    'Confirmed by lee 2026-12-19: The DMG bonus is a buff on each ally that lasts 2 of THAT ally\'s turns, refreshed by every new HP loss.',
  ]),
  baseStats: { hp: 1270.08, atk: 423.36, def: 529.2 },
  passive: {
    name: 'Visioscape',
    text:
      "Increases the wearer's Max HP by 24% and Energy Regeneration Rate by 12%. When the wearer's HP is reduced, all allies' DMG dealt increases by 9% for 2 turns. " +
      'At the start of every wave, restores HP to all allies by 80% of their lost HP.',
    params: {
      hp: [0.24, 0.28, 0.32, 0.36, 0.4],
      dmg: [0.09, 0.105, 0.12, 0.135, 0.15],
      heal: [0.8, 0.85, 0.9, 0.95, 1],
      err: [0.12, 0.14, 0.16, 0.18, 0.2],
      turns: [2, 2, 2, 2, 2],
    },
    stats: (lc) => [
      { stat: 'hpPct', value: lc('hp') },
      { stat: 'energyRegen', value: lc('err') },
    ],
    setup(ctx) {
      const { api, self } = ctx;
      ctx.on('hpReduced', ({ unit }) => {
        if (unit.id !== self.id) return;
        for (const u of api.allies(self)) {
          if (!isTeamUnit(u)) continue;
          api.addBuff(u, { id: 'lc.sheAlreadyShutHerEyes', name: 'Visioscape', kind: 'buff', duration: ctx.lc('turns'), modifiers: [{ stat: 'dmgBoost', value: ctx.lc('dmg') }] }, { source: self });
        }
      });
      ctx.on('waveStart', () => {
        for (const u of api.allies(self)) {
          const lost = api.maxHp(u) - u.hp;
          // An HP restoration, not a heal (lee 2026-12-19): no Outgoing/Incoming Healing, no `healed` event.
          if (isTeamUnit(u) && lost > 0) api.setHp(u, u.hp + ctx.lc('heal') * lost, 'She Already Shut Her Eyes');
        }
      });
    },
  },
};

// ───────────── Version 2.0 ─────────────

export const destinysThreadsForewoven: LightConeDef = {
  id: 'destinys-threads-forewoven',
  name: "Destiny's Threads Forewoven",
  rarity: 4,
  path: 'preservation',
  meta: lcMeta(21039, '2.0', [], ['Confirmed by lee 2026-12-19: "For every 100 DEF" counts whole 100s of the wearer\'s total DEF, read live.']),
  baseStats: { hp: 952.56, atk: 370.44, def: 463.05 },
  passive: {
    name: 'Insight',
    text: "Increases the wearer's Effect RES by 12%. For every 100 of DEF the wearer has, increases the wearer's DMG dealt by 0.8%, up to a maximum DMG increase of 32%.",
    params: { res: [0.12, 0.14, 0.16, 0.18, 0.2], per: [100, 100, 100, 100, 100], dmg: [0.008, 0.009, 0.01, 0.011, 0.012], max: [0.32, 0.36, 0.4, 0.44, 0.48] },
    stats: (lc) => [
      { stat: 'effectRes', value: lc('res') },
      { stat: 'dmgBoost', value: (q) => Math.min(lc('max'), Math.floor(q.api.total(q.holder, 'def') / lc('per') + 1e-9) * lc('dmg')) },
    ],
  },
};

// ───────────── Version 2.1 ─────────────

const shieldAmount = (u: UnitState) => u.buffs.reduce((n, b) => n + (b.def.flags?.includes('shield') ? (b.data.shield ?? 0) : 0), 0);

export const inherentlyUnjustDestiny: LightConeDef = {
  id: 'inherently-unjust-destiny',
  name: 'Inherently Unjust Destiny',
  rarity: 5,
  path: 'preservation',
  meta: lcMeta(23023, '2.1', [], [
    'Confirmed by lee 2026-12-19: "Provides a Shield to an ally" counts every Shield the wearer gives, to themself too, and a top-up of a stacking Shield (Fortified Wager).',
    'Confirmed by lee 2026-12-19: Every Follow-Up ATK hit rolls the 100% base chance (Effect Hit Rate and Effect RES apply) and refreshes the vulnerability.',
  ]),
  baseStats: { hp: 1058.4, atk: 423.36, def: 661.5 },
  passive: {
    name: 'All-In',
    text:
      "Increases the wearer's DEF by 40%. When the wearer provides a Shield to an ally, the wearer's CRIT DMG increases by 40%, lasting for 2 turn(s). When the wearer's Follow-Up ATK " +
      'hits an enemy target, there is a 100% base chance to increase the DMG taken by the attacked enemy target by 10%, lasting for 2 turn(s).',
    params: { def: [0.4, 0.46, 0.52, 0.58, 0.64], critDmg: [0.4, 0.46, 0.52, 0.58, 0.64], turns: [2, 2, 2, 2, 2], chance: [1, 1.15, 1.3, 1.45, 1.6], vuln: [0.1, 0.115, 0.13, 0.145, 0.16] },
    stats: (lc) => [{ stat: 'defPct', value: lc('def') }],
    setup(ctx) {
      const { api, self } = ctx;
      ctx.on('buffApplied', ({ buff }) => {
        if (buff.sourceId !== self.id || !buff.def.flags?.includes('shield')) return;
        const holder = api.unit(buff.holderId);
        if (!holder || holder.side !== self.side) return;
        buffSelf(ctx, { id: 'lc.inherentlyUnjustDestiny', name: 'All-In', kind: 'buff', duration: ctx.lc('turns'), modifiers: [{ stat: 'critDmg', value: ctx.lc('critDmg') }] });
      });
      ctx.on('afterHit', ({ result }) => {
        const r = result.request;
        if (r.source.id !== self.id || r.target.side === self.side || !r.target.alive || !r.tags.includes('followUp')) return;
        const def = { id: 'lc.inherentlyUnjustDestiny.vuln', name: 'All-In (DMG taken)', kind: 'debuff' as const, duration: ctx.lc('turns'), modifiers: [{ stat: 'vulnerability' as const, value: ctx.lc('vuln') }] };
        tryDebuff(ctx, r.target, def, ctx.lc('chance'));
      });
    },
  },
};

export const concertForTwo: LightConeDef = {
  id: 'concert-for-two',
  name: 'Concert for Two',
  rarity: 4,
  path: 'preservation',
  meta: lcMeta(21043, '2.1', [], [
    'Confirmed by lee 2026-12-19: "On-field characters" = every character of the team, the wearer included (not summons, not enemies), counted live.',
  ]),
  baseStats: { hp: 952.56, atk: 370.44, def: 463.05 },
  passive: {
    name: 'Inspire',
    text: "Increases the wearer's DEF by 16%. For every on-field character that has a Shield, the DMG dealt by the wearer increases by 4%.",
    params: { def: [0.16, 0.2, 0.24, 0.28, 0.32], dmg: [0.04, 0.05, 0.06, 0.07, 0.08] },
    stats: (lc) => [
      { stat: 'defPct', value: lc('def') },
      { stat: 'dmgBoost', value: (q) => lc('dmg') * q.api.allies(q.holder).filter((u) => u.kind === 'character' && shieldAmount(u) > 0).length },
    ],
  },
};

// ───────────── Version 3.4 ─────────────

export const journeyForeverPeaceful: LightConeDef = {
  id: 'journey-forever-peaceful',
  name: 'Journey, Forever Peaceful',
  rarity: 4,
  path: 'preservation',
  meta: lcMeta(21053, '3.4', [], [
    'Confirmed by lee 2026-12-22: Any Shield counts, from whoever gave it, on characters and memosprites, checked live on every hit. Two wearers add up (the text does not say it cannot stack).',
  ]),
  baseStats: { hp: 1058.4, atk: 370.44, def: 529.2 },
  passive: {
    name: 'Sweet Dream',
    text: "Increases the wearer's provided Shield Effect by 12%. While an ally target has a Shield, their DMG dealt increases by 12%.",
    params: { shield: [0.12, 0.15, 0.18, 0.21, 0.24], dmg: [0.12, 0.14, 0.16, 0.18, 0.2] },
    stats: (lc) => [{ stat: 'shieldBoost', value: lc('shield') }],
    setup(ctx) {
      ctx.api.addAura(ctx.self, 'lc.journeyForeverPeaceful', (u) => u.side === ctx.self.side && isTeamUnit(u), [
        { stat: 'dmgBoost', value: (q) => (hasShield(q.holder) ? ctx.lc('dmg') : 0) },
      ]);
    },
  },
};

// ───────────── Version 3.6 ─────────────

export const REDOUBT = 'lc.thoughWorldsApart';

export const thoughWorldsApart: LightConeDef = {
  id: 'though-worlds-apart',
  name: 'Though Worlds Apart',
  rarity: 5,
  path: 'preservation',
  meta: lcMeta(23051, '3.6', [], [
    'Confirmed by lee 2026-12-22: The heals and Redoubt come before the Ultimate\'s damage, so that Ultimate already profits. Heals and Redoubt reach memosprites too; the extra heal goes to a character only, the one with the lowest HP % after the team heal.',
    'Confirmed by lee 2026-12-22: "Has summons" is checked live on every hit: a memosprite or a real summon (Souldragon, Lightning-Lord, Numby, ...) of its own, not countdowns. A memosprite itself has no summons, so it gets only the +24%.',
    'Confirmed by lee 2026-12-22: Redoubt from a second wearer refreshes the first one instead of adding up, and counts down on each holder\'s own turns.',
  ]),
  baseStats: { hp: 1058.4, atk: 582.12, def: 463.05 },
  passive: {
    name: 'New Scale',
    text:
      "Increases the wearer's ATK by 64%. When the wearer uses Ultimate, restores HP equal to 10% of the wearer's ATK for all allies, and additionally 10% of the wearer's ATK for the character with the lowest " +
      'current HP, and grants "Redoubt" to all allies for 3 turn(s). Targets with "Redoubt" deal 24% increased DMG, which further increases by 12% if the targets have summons.',
    params: { atk: [0.64, 0.8, 0.96, 1.12, 1.28], dmg: [0.24, 0.3, 0.36, 0.42, 0.48], summonDmg: [0.12, 0.15, 0.18, 0.21, 0.24], turns: [3, 3, 3, 3, 3], heal: [0.1, 0.125, 0.15, 0.175, 0.2] },
    stats: (lc) => [{ stat: 'atkPct', value: lc('atk') }],
    setup(ctx) {
      const { api, self } = ctx;
      ctx.on('ultUsed', ({ unit }) => {
        if (unit.id !== self.id) return;
        const team = api.allies(self).filter(isTeamUnit);
        const amount = ctx.lc('heal') * api.total(self, 'atk');
        for (const u of team) api.heal(self, u, amount, 'Though Worlds Apart');
        const lowest = team.filter((u) => u.kind === 'character').reduce((low, u) => (hpPct(api, u) < hpPct(api, low) ? u : low), self);
        api.heal(self, lowest, amount, 'Though Worlds Apart');
        const [dmg, summonDmg] = [ctx.lc('dmg'), ctx.lc('summonDmg')];
        const modifiers: StatModifier[] = [{ stat: 'dmgBoost', value: (q) => dmg + (hasSummon(q.api, q.holder) ? summonDmg : 0) }];
        for (const u of team) api.addBuff(u, { id: REDOUBT, name: 'Redoubt', kind: 'buff', duration: ctx.lc('turns') }, { source: self, modifiers });
      });
    },
  },
};

export const PRESERVATION_LIGHT_CONES: LightConeDef[] = [
  amber,
  defense,
  pioneering,
  dayOneOfMyNewLife,
  landausChoice,
  trendOfTheUniversalMarket,
  weAreWildfire,
  thisIsMe,
  momentOfVictory,
  textureOfMemories,
  sheAlreadyShutHerEyes,
  destinysThreadsForewoven,
  inherentlyUnjustDestiny,
  concertForTwo,
  journeyForeverPeaceful,
  thoughWorldsApart,
];
