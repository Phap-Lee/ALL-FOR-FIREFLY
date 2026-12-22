/**
 * Jing Yuan — 5★ Erudition, Lightning. Archetype: summoner (Lightning-Lord) with AoE.
 * Limited 5★ from 1.1 (the second limited banner after Seele). Live 4.7 kit, plus his
 * EX Eidolon (Affinitive Eidolon) "One Quiet Cup of Thunder", switched on with the slot's
 * EX Eidolon checkbox (CharacterBuild.exEidolon).
 *
 * Shows: a SUMMON (api.addSummon): Lightning-Lord has its own place on the Action Value timeline,
 * its SPD grows with its Hits Per Action, and its action is logged under Jing Yuan so the damage
 * counts as his. Also an EX Eidolon read with `ctx.exEidolon`.
 *
 * How Lightning-Lord works here:
 *   - Summoned at battle start: 60 SPD, 3 Hits Per Action (Technique: 6 on its first action).
 *   - Every extra hit: +10 SPD (a spdFlat buff on the summon, re-applied when hits change).
 *   - Skill +2 hits, Ultimate +3 hits, until it acts. Max 10.
 *   - Its action: each hit is a Follow-Up ATK on a random enemy (66% ATK at Talent Lv10, 5 Toughness),
 *     enemies next to that enemy take 25% of it (E1: 50%). Then hits and SPD go back to 3 / 60.
 *   - EX Eidolon: max 30 hits; reaching the max makes it act at once (100% Action Advance);
 *     Skill / Ult add 6 / 12 MORE hits that last 4 of Jing Yuan's turns (or until it acts);
 *     Jing Yuan's DMG +240% while Lightning-Lord is "enhanced" (at battle start and again after
 *     every action, so in practice always).
 */
import { basic, flat, skill, ult } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, StatModifier, UnitState } from '../../core/types';
import { multiHit, randomEnemy, splitHits } from '../runtime';

const LL_SPD = 'jingyuan.llSpd';
const EX_HITS = 'jingyuan.exHits';
const ENHANCED = 'jingyuan.enhancedLightningLord';
const E6_VULN = 'jingyuan.e6Vulnerable';

/** Lightning-Lord's unit, if it has been summoned. */
function lightningLord(ctx: KitContext): UnitState | undefined {
  const id = ctx.self.data.llId;
  return typeof id === 'string' ? ctx.api.unit(id) : undefined;
}

function baseHits(ctx: KitContext): number {
  return ctx.param('talent', 'baseHits');
}

function maxHits(ctx: KitContext): number {
  return ctx.param('talent', 'maxHits') + (ctx.exEidolon ? EX.maxHits : 0);
}

function hits(ctx: KitContext): number {
  return Number(ctx.self.data.llHits ?? baseHits(ctx));
}

/** Set Lightning-Lord's Hits Per Action and its SPD (+10 per hit above the base). */
function setHits(ctx: KitContext, n: number): void {
  const ll = lightningLord(ctx);
  const value = Math.max(baseHits(ctx), Math.min(maxHits(ctx), n));
  ctx.self.data.llHits = value;
  if (!ll) return;
  const bonus = (value - baseHits(ctx)) * ctx.param('talent', 'spdPerHit');
  ctx.api.removeBuff(ll, LL_SPD);
  if (bonus > 0) {
    ctx.api.addBuff(ll, { id: LL_SPD, name: 'Lightning-Lord SPD', kind: 'neutral', dispellable: false }, {
      source: ctx.self,
      modifiers: [{ stat: 'spdFlat', value: bonus }],
    });
  }
}

/**
 * Add hits. Returns how many were really added (the max cuts the rest). EX Eidolon: reaching the
 * max makes Lightning-Lord act right away.
 */
function addHits(ctx: KitContext, n: number): number {
  const before = hits(ctx);
  setHits(ctx, before + n);
  const added = hits(ctx) - before;
  const ll = lightningLord(ctx);
  if (ctx.exEidolon && ll && hits(ctx) >= maxHits(ctx)) ctx.api.advanceAction(ll, 1, ctx.self);
  return added;
}

/** EX Eidolon extra hits from one Skill/Ult: a buff on Jing Yuan lasting 4 of his turns. */
function addExHits(ctx: KitContext, n: number): void {
  const k = Number(ctx.self.data.exGrant ?? 0) + 1;
  ctx.self.data.exGrant = k;
  const added = addHits(ctx, n);
  if (added <= 0) return;
  ctx.api.addBuff(ctx.self, {
    id: `${EX_HITS}.${k}`,
    name: 'One Quiet Cup of Thunder (extra hits)',
    kind: 'neutral',
    dispellable: false,
    duration: EX.duration,
  }, { source: ctx.self, data: { hits: added } });
}

/** EX Eidolon numbers (nanoka 4.7 ex_ranks 120401: param_list [1, 2.4, 6, 12, 4, 20]). */
const EX = { everyActions: 1, dmg: 2.4, skillHits: 6, ultHits: 12, duration: 4, maxHits: 20 } as const;

const enhancedDef: BuffDef = {
  id: ENHANCED,
  name: 'Enhanced Lightning-Lord',
  kind: 'buff',
  dispellable: false,
  modifiers: [{ stat: 'dmgBoost', value: EX.dmg }],
};

/** Lightning-Lord's action: N Follow-Up hits on random enemies, then hits and SPD reset. */
function lightningLordAction(ctx: KitContext): void {
  const { api, self } = ctx;
  const n = hits(ctx);
  const mult = ctx.param('talent', 'dmg');
  const adjRatio = ctx.param('talent', 'adj') + (ctx.eidolon >= 1 ? 0.25 : 0);
  // A2 Battalia Crush: 6+ hits this action -> CRIT DMG +25% for it.
  const extra: StatModifier[] = ctx.traces.a2 && n >= 6 ? [{ stat: 'critDmg', value: 0.25 }] : [];
  for (let i = 0; i < n; i++) {
    const target = randomEnemy(ctx);
    if (!target) break;
    const req = {
      source: self, label: 'Jing Yuan Lightning-Lord', slot: 'talent' as const, tags: ['followUp' as const, 'talent' as const],
      element: 'lightning' as const, scaling: 'atk' as const, extraModifiers: extra, bySummon: true,
    };
    const adjacent = api.adjacent(target);
    api.dealDamage({ ...req, target, multiplier: mult, toughness: 5 });
    // "Adjacent enemies take 25% of the DMG dealt to the primary target": 25% of the multiplier (confirmed by lee).
    for (const a of adjacent) if (a.alive) api.dealDamage({ ...req, target: a, multiplier: mult * adjRatio, toughness: 0 });
    if (ctx.eidolon >= 4) api.gainEnergy(self, 2);
    if (ctx.eidolon >= 6 && target.alive) {
      api.addBuff(target, { id: E6_VULN, name: 'Vulnerable (Jing Yuan E6)', kind: 'debuff', maxStacks: 3, modifiers: [{ stat: 'vulnerability', value: 0.12 }] }, { source: self });
    }
  }
}

export const jingYuan: CharacterKit = {
  id: 'jingyuan',
  name: 'Jing Yuan',
  rarity: 5,
  signatureLightCone: 'before-dawn',
  path: 'erudition',
  element: 'lightning',
  meta: {
    gameVersion: '4.7',
    releasedIn: '1.1',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1204',
      'https://honkai-star-rail.fandom.com/wiki/Jing_Yuan',
      'https://honkai-star-rail.fandom.com/wiki/One_Quiet_Cup_of_Thunder',
      'https://www.prydwen.gg/star-rail/characters/jing-yuan',
    ],
    notes: [
      'Confirmed by lee 2026-12-22: Default policy: Skill whenever there is a Skill Point, else Basic ATK; Ultimate as soon as it is ready.',
      'Checked on nanoka.cc (4.7 live and 4.7.55 beta): same kit in both, no rework ("enhanced") version. Every ability level 1-15, Lv80 base stats, traces, eidolons and the EX Eidolon.',
      'Lightning-Lord is a summon on the timeline. Its action is logged under Jing Yuan as "Jing Yuan Lightning-Lord (Follow-up)".',
      'Allies are never downed and never get crowd control here, so "Lightning-Lord disappears when Jing Yuan is knocked down / cannot act while he is CC\'d" never comes up.',
      'Confirmed by lee 2026-12-19: Adjacent Lightning-Lord damage ("25% of the DMG dealt to the primary target") is a separate hit with 25% of the multiplier (E1: 50%) and 0 Toughness, so it uses that enemy\'s own DEF/RES.',
      'Confirmed by lee 2026-12-19: Lightning-Lord hits do 5 Toughness each to the main target only (nanoka stance 15 / 3).',
      'Confirmed by lee 2026-12-19: Lightning-Lord ties with Jing Yuan go to Jing Yuan first.',
      'Confirmed by lee 2026-12-19: E6 Vulnerability goes on each hit\'s main target after the hit, so it helps the next hits; it is removed when Lightning-Lord\'s turn ends.',
      'Confirmed by lee 2026-12-19: E2 "+20% DMG for 2 turns" counts down at the end of Jing Yuan\'s turns.',
      'Confirmed by lee 2026-12-19: EX Eidolon: reaching 30 hits gives Lightning-Lord 100% Action Advance, so it acts right after the current action (and any queued follow-ups).',
      'EX Eidolon (confirmed by lee 2026-12-17): Lightning-Lord is enhanced at battle start and after every 1 action; while enhanced, Jing Yuan\'s DMG dealt +240% (DMG Boost). The enhancement is used up by each action and comes straight back, so it is on all fight. Change EX.everyActions to test a different count.',
      'EX Eidolon (confirmed by lee 2026-12-17): the extra 6 / 12 hits from each Skill / Ult are separate from the normal +2 / +3. Each grant leaves after 4 of Jing Yuan\'s turns if Lightning-Lord has not acted yet; Lightning-Lord acting uses them all.',
    ],
  },
  baseStats: { hp: 1164.24, atk: 698.544, def: 485.1, spd: 99 },
  ultResource: { key: 'energy', label: 'Energy', cost: 130, max: 130 },

  abilities: {
    basic: {
      name: 'Glistening Light',
      text: 'Deals Lightning DMG equal to 100% of Jing Yuan\'s ATK to one enemy.',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        multiHit(a, a.target, a.param('basic', 'dmg'), [0.45, 0.55], { toughness: 10 });
      },
    },
    skill: {
      name: 'Rifting Zenith',
      text: 'Deals Lightning DMG equal to 100% of Jing Yuan\'s ATK to all enemies and increases Lightning-Lord\'s Hits Per Action by 2 for its next action.',
      tags: ['skill'],
      target: 'allEnemies',
      energy: 30,
      toughness: { main: 10, all: 10 },
      params: { dmg: skill(1.0), hits: flat(2) },
      run(a) {
        splitHits(a.api.enemies(a.self).map((target) => ({ target, multiplier: a.param('skill', 'dmg'), toughness: 10, split: [0.4, 0.3, 0.3] })), a.hit);
        addHits(a, a.param('skill', 'hits'));
        if (a.exEidolon) addExHits(a, EX.skillHits);
        // A6 War Marshal: CRIT Rate +10% for 2 turns after using the Skill.
        if (a.traces.a6) {
          a.api.addBuff(a.self, { id: 'jingyuan.a6', name: 'War Marshal', kind: 'buff', duration: 2, modifiers: [{ stat: 'critRate', value: 0.1 }] }, { source: a.self });
        }
      },
    },
    ult: {
      name: 'Lightbringer',
      text: 'Deals Lightning DMG equal to 200% of Jing Yuan\'s ATK to all enemies and increases Lightning-Lord\'s Hits Per Action by 3 for its next action.',
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: { dmg: ult(2.0), hits: flat(3) },
      run(a) {
        for (const e of a.api.enemies(a.self)) a.hit(e, a.param('ult', 'dmg'), { toughness: 20 });
        addHits(a, a.param('ult', 'hits'));
        if (a.exEidolon) addExHits(a, EX.ultHits);
      },
    },
    talent: {
      name: 'Prana Extirpated',
      text:
        'Summons Lightning-Lord at the start of battle: 60 base SPD, 3 base Hits Per Action. Its hits are Follow-Up ATKs, each dealing Lightning DMG equal to 66% of Jing Yuan\'s ATK to a random enemy, ' +
        'and 25% of that to the enemies next to it. Max 10 Hits Per Action; each extra hit gives +10 SPD. After it acts, SPD and hits go back to base.',
      tags: ['followUp', 'talent'],
      target: 'bounce',
      toughness: { main: 5 },
      params: { spd: flat(60), dmg: skill(0.66), spdPerHit: flat(10), baseHits: flat(3), adj: flat(0.25), maxHits: flat(10) },
    },
    technique: {
      name: 'Spiritus Invocation',
      text: 'Lightning-Lord\'s Hits Per Action on its first action of the next battle +3.',
      tags: [],
      target: 'none',
      params: { hits: flat(3) },
    },
  },

  traces: {
    minor: { atkPct: 0.28, critRate: 0.12, defPct: 0.125 },
    a2: { name: 'Battalia Crush', text: 'If Lightning-Lord has 6 or more Hits Per Action on its action, its CRIT DMG +25% for that action.' },
    a4: { name: 'Savant Providence', text: 'At the start of battle, Jing Yuan regenerates 15 Energy.' },
    a6: { name: 'War Marshal', text: 'After using his Skill, CRIT Rate +10% for 2 turns.' },
  },

  eidolons: {
    1: { name: 'Slash, Seas Split', text: 'Lightning-Lord\'s damage to enemies next to its target +25% of the main multiplier (50% in total).' },
    2: { name: 'Swing, Skies Squashed', text: 'After Lightning-Lord acts, Jing Yuan\'s Basic ATK, Skill and Ultimate DMG +20% for 2 turns.' },
    3: { name: 'Strike, Suns Subdued', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    4: { name: 'Spin, Stars Sieged', text: 'Each Lightning-Lord hit gives Jing Yuan 2 Energy.' },
    5: { name: 'Stride, Spoils Seized', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    6: { name: 'Sweep, Souls Slain', text: 'Each Lightning-Lord hit makes its target Vulnerable: +12% DMG taken until the end of Lightning-Lord\'s turn, up to 3 stacks.' },
  },

  exEidolon: {
    name: 'One Quiet Cup of Thunder',
    releasedIn: '4.7',
    text:
      'Lightning-Lord\'s max Hits Per Action +20. When its Hits Per Action reach the max, it acts at once. At the start of combat and after every action, Lightning-Lord is enhanced and ' +
      'Jing Yuan\'s DMG dealt +240%. Skill / Ultimate add 6 / 12 more Hits Per Action, lasting 4 turns.',
  },

  setup(ctx) {
    const { api, self } = ctx;

    ctx.on('battleStart', () => {
      const ll = api.addSummon(self, {
        id: 'jingyuan.lightningLord',
        name: 'Lightning-Lord',
        spd: ctx.param('talent', 'spd'),
        label: 'Jing Yuan Lightning-Lord',
        tags: ['followUp', 'talent'],
        slot: 'talent',
        onTurn: () => lightningLordAction(ctx),
      });
      self.data.llId = ll.id;
      setHits(ctx, baseHits(ctx) + (ctx.techniqueUsed ? ctx.param('technique', 'hits') : 0));
      if (ctx.traces.a4) api.gainEnergy(self, 15);
      if (ctx.exEidolon) api.addBuff(self, enhancedDef, { source: self });
    });

    // After Lightning-Lord's action: reset hits and SPD, drop the EX extra-hit grants, E2, E6, EX re-enhance.
    ctx.on('summonTurnEnd', ({ owner }) => {
      if (owner.id !== self.id) return;
      for (const b of [...self.buffs]) if (b.def.id.startsWith(`${EX_HITS}.`)) api.removeBuff(self, b.def.id);
      setHits(ctx, baseHits(ctx));
      for (const e of api.enemies(self)) api.removeBuff(e, E6_VULN);
      if (ctx.eidolon >= 2) {
        api.addBuff(self, {
          id: 'jingyuan.e2', name: 'Swing, Skies Squashed', kind: 'buff', duration: 2,
          modifiers: [{ stat: 'dmgBoost', value: 0.2, when: { tags: ['basic', 'skill', 'ult'] } }],
        }, { source: self });
      }
      // EX Eidolon, as the game text says: the enhancement (and its +240% DMG) is used up by the action,
      // and Lightning-Lord is enhanced again after every EX.everyActions actions (1 in 4.7 = always back on).
      if (ctx.exEidolon) {
        api.removeBuff(self, ENHANCED);
        const actions = Number(self.data.llActions ?? 0) + 1;
        self.data.llActions = actions;
        if (actions % EX.everyActions === 0) api.addBuff(self, enhancedDef, { source: self });
      }
    });

    // EX Eidolon: a grant of extra hits that runs out before Lightning-Lord acts takes its hits back.
    ctx.on('buffRemoved', ({ buff, reason }) => {
      if (buff.holderId !== self.id || reason !== 'expired' || !buff.def.id.startsWith(`${EX_HITS}.`)) return;
      setHits(ctx, hits(ctx) - (buff.data.hits ?? 0));
    });
  },
};
