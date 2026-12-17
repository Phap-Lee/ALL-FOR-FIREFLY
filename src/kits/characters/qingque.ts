/**
 * Qingque — 4★ Erudition, Quantum. Archetype: SP-hungry gambler with an Enhanced Basic ATK.
 *
 * Shows: a Skill that does NOT end the turn (AbilityDef.endsTurn: false, the engine lets her pick
 * again), a random hidden resource (jade tiles) kept in ctx.self.data, buffs that last "until the
 * end of the current turn" (removed by hand at turnEnd), and an Enhanced Basic ('enhancedBasic').
 */
import { basic, flat, skill, ult } from '../../core/scaling';
import type { CharacterKit, KitContext, UnitState } from '../../core/types';
import { autoTargetEnemy } from '../runtime';

const HIDDEN_HAND = 'qingque.hiddenHand';
const SKILL_DMG = 'qingque.scoopOfMoon';
const SELF_SUFFICER = 'qingque.e4';

/** Tile counts per suit, [suit0, suit1, suit2]. Max 4 tiles in hand. */
function tiles(ctx: KitContext): number[] {
  if (!Array.isArray(ctx.self.data.tiles)) ctx.self.data.tiles = [0, 0, 0];
  return ctx.self.data.tiles as number[];
}

const inHiddenHand = (ctx: KitContext) => !!ctx.api.getBuff(ctx.self, HIDDEN_HAND);

/** Draw 1 random tile. With a full hand, the new tile replaces one from the smallest other suit. */
function drawTile(ctx: KitContext): void {
  const hand = tiles(ctx);
  const suit = Math.min(2, Math.floor(ctx.api.rng() * 3));
  const total = hand[0]! + hand[1]! + hand[2]!;
  if (total >= 4) {
    if (hand[suit] === 4) return;
    let drop = -1;
    for (let s = 0; s < 3; s++) if (s !== suit && hand[s]! > 0 && (drop === -1 || hand[s]! < hand[drop]!)) drop = s;
    if (drop === -1) return;
    hand[drop]! -= 1;
  }
  hand[suit]! += 1;
  // E2: every draw regenerates 1 Energy.
  if (ctx.eidolon >= 2) ctx.api.gainEnergy(ctx.self, 1);
}

/** 4 tiles of one suit: use them all and enter Hidden Hand (ATK +72%, Basic becomes Cherry on Top!). */
function checkHiddenHand(ctx: KitContext): void {
  const hand = tiles(ctx);
  if (inHiddenHand(ctx) || !hand.some((n) => n >= 4)) return;
  ctx.self.data.tiles = [0, 0, 0];
  ctx.api.addBuff(
    ctx.self,
    { id: HIDDEN_HAND, name: 'Hidden Hand', kind: 'buff', dispellable: false, modifiers: [{ stat: 'atkPct', value: ctx.param('talent', 'atk') }] },
    { source: ctx.self },
  );
}

/**
 * E4 "Self-Sufficer": a Basic or Enhanced Basic also launches a follow-up copy of itself on the same
 * target. It is dealt at once, inside the same action, so it keeps this turn's buffs.
 */
function selfSufficer(ctx: KitContext, target: UnitState, copy: (t: UnitState, chance: number) => void): void {
  const chance = ctx.api.getBuff(ctx.self, SELF_SUFFICER)?.data.chance ?? 0;
  if (chance <= 0) return;
  const t = target.alive ? target : autoTargetEnemy(ctx);
  if (t) copy(t, chance);
}

export const qingque: CharacterKit = {
  id: 'qingque',
  name: 'Qingque',
  rarity: 4,
  path: 'erudition',
  element: 'quantum',
  meta: {
    gameVersion: '4.7',
    status: 'live',
    sources: ['https://hsr.nanoka.cc/character/1201', 'https://www.prydwen.gg/star-rail/characters/qingque'],
    notes: [
      'Checked on nanoka.cc (4.7 live and 4.7.55 beta): no rework, every ability level 1-15, Lv80 base stats, traces and eidolons.',
      'Extra turns are not turns (lee\'s rule), so allies\' extra turns do not draw tiles.',
      'Default policy: Cherry on Top! when in Hidden Hand, otherwise Skill while there is SP, otherwise Basic. Set data.keepSp to keep some SP for teammates.',
    ],
    guesses: [
      'Chance effects are averaged (lee, 2026-12-17): E4 Self-Sufficer\'s follow-up deals (chance of having it) x the attack. Tile draws stay random (seeded), since tiles cannot be averaged.',
      'Confirmed by lee: Hidden Hand also starts right after a Skill draws the 4th matching tile (as in game, the Basic turns into Cherry on Top! at once), not only at turn start.',
      'Confirmed by lee: drawing with a full hand, the new tile replaces one from the suit with the fewest tiles (never its own suit).',
      'The Ultimate\'s 4 tiles make Hidden Hand start at her next turn start (or her next Skill).',
      'Skill DMG stacks and E4 Self-Sufficer end with her turn. The Self-Sufficer follow-up (tagged Follow-up only) is dealt inside the same action, right after the Basic, so it keeps Hidden Hand and the Skill stacks.',
    ],
  },
  baseStats: { hp: 1023.12, atk: 652.68, def: 441, spd: 98 },
  ultResource: { key: 'energy', label: 'Energy', cost: 140, max: 140 },

  abilities: {
    basic: {
      name: 'Flower Pick',
      text: 'Tosses 1 tile from the suit with the fewest tiles and deals Quantum DMG equal to 100% of Qingque\'s ATK to one enemy.',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        const hand = tiles(a);
        let fewest = -1;
        for (let s = 0; s < 3; s++) if (hand[s]! > 0 && (fewest === -1 || hand[s]! < hand[fewest]!)) fewest = s;
        if (fewest !== -1) hand[fewest]! -= 1;
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10 });
        // Averaged: the copy deals (chance of Self-Sufficer) x the Basic ATK multiplier.
        selfSufficer(a, a.target, (t, c) =>
          a.hit(t, a.param('basic', 'dmg') * c, { label: 'Qingque Self-Sufficer', tags: ['followUp'], toughness: 10 * c }),
        );
      },
    },
    enhancedBasic: {
      name: 'Cherry on Top!',
      text: 'Deals Quantum DMG equal to 240% of Qingque\'s ATK to one enemy and 100% to adjacent enemies. Does not recover Skill Points. Ends Hidden Hand.',
      tags: ['basic'],
      target: 'blast',
      sp: 0,
      energy: 20,
      toughness: { main: 20, adjacent: 10 },
      params: { dmg: basic(2.4), adj: basic(1.0) },
      run(a) {
        // `c` = 1 for the real attack, the chance of Self-Sufficer for its averaged follow-up copy.
        const blast = (main: UnitState, c = 1, fua = false) => {
          const opts = fua ? { label: 'Qingque Self-Sufficer', tags: ['followUp' as const] } : {};
          a.hit(main, a.param('enhancedBasic', 'dmg') * c, { toughness: 20 * c, ...opts });
          for (const t of a.api.adjacent(main)) a.hit(t, a.param('enhancedBasic', 'adj') * c, { toughness: 10 * c, ...opts });
        };
        blast(a.target);
        selfSufficer(a, a.target, (t, c) => blast(t, c, true));
        a.api.removeBuff(a.self, HIDDEN_HAND);
        if (a.traces.a6) {
          a.api.addBuff(a.self, { id: 'qingque.a6', name: 'Winning Hand', kind: 'buff', duration: 1, modifiers: [{ stat: 'spdPct', value: 0.1 }] }, { source: a.self });
        }
        if (a.eidolon >= 6) a.api.gainSP(1, a.self);
      },
    },
    skill: {
      name: 'A Scoop of Moon',
      text: 'Draws 2 tiles and increases DMG by 28% (A4: 38%) until the end of the turn, stacking up to 4 times. The turn does not end.',
      tags: [],
      target: 'self',
      energy: 0,
      endsTurn: false,
      params: { draws: flat(2), dmg: skill(0.28), maxStacks: flat(4) },
      canUse: (ctx) => !inHiddenHand(ctx),
      run(a) {
        const { api, self } = a;
        for (let i = 0; i < a.param('skill', 'draws'); i++) drawTile(a);
        const per = a.param('skill', 'dmg') + (a.traces.a4 ? 0.1 : 0);
        api.addBuff(
          self,
          { id: SKILL_DMG, name: 'A Scoop of Moon', kind: 'buff', maxStacks: a.param('skill', 'maxStacks'), modifiers: [{ stat: 'dmgBoost', value: per }] },
          { source: self },
        );
        // A2: the first Skill of the battle refunds its Skill Point.
        if (a.traces.a2 && !self.data.a2Used) {
          self.data.a2Used = true;
          api.gainSP(1, self);
        }
        // E4: 24% fixed chance of Self-Sufficer until the end of the turn. Averaged (rule from lee):
        // after n Skills this turn the chance of having it is 1 - 0.76^n.
        if (a.eidolon >= 4) {
          const old = api.getBuff(self, SELF_SUFFICER)?.data.chance ?? 0;
          api.addBuff(self, { id: SELF_SUFFICER, name: 'Self-Sufficer', kind: 'buff' }, { source: self, data: { chance: 1 - (1 - old) * 0.76 } });
        }
        checkHiddenHand(a);
      },
    },
    ult: {
      name: 'A Quartet? Woo-hoo!',
      text: 'Deals Quantum DMG equal to 200% of Qingque\'s ATK to all enemies and gets 4 tiles of the same suit. (E1: +10% DMG.)',
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: { dmg: ult(2.0) },
      run(a) {
        const e1 = a.eidolon >= 1 ? [{ stat: 'dmgBoost' as const, value: 0.1 }] : [];
        for (const e of a.api.enemies(a.self)) a.hit(e, a.param('ult', 'dmg'), { toughness: 20, extraModifiers: e1 });
        if (!inHiddenHand(a)) a.self.data.tiles = [4, 0, 0];
      },
    },
    talent: {
      name: 'Celestial Jade',
      text:
        'At the start of every ally\'s turn, Qingque draws 1 random tile (3 suits, up to 4 in hand). Starting her turn with 4 of one suit, ' +
        'she uses them to enter Hidden Hand: ATK +72%, no Skill, and her Basic ATK becomes Cherry on Top! until she uses it.',
      tags: [],
      target: 'self',
      params: { atk: skill(0.72) },
    },
    technique: {
      name: 'Game Solitaire',
      text: 'Draws 2 tiles at the start of battle.',
      tags: ['technique'],
      target: 'self',
      params: { draws: flat(2) },
    },
  },

  traces: {
    minor: { atkPct: 0.28, quantumDmgBoost: 0.144, defPct: 0.125 },
    a2: { name: 'Tile Battle', text: 'The first Skill of the battle restores 1 Skill Point.' },
    a4: { name: 'Bide Time', text: 'Each Skill stack gives 10% more DMG.' },
    a6: { name: 'Winning Hand', text: 'SPD +10% for 1 turn after Cherry on Top!.' },
  },

  eidolons: {
    1: { name: 'Rise Through the Tiles', text: 'Ultimate DMG +10%.' },
    2: { name: 'Sleep on the Tiles', text: 'Every tile drawn regenerates 1 Energy.' },
    3: { name: 'Read Between the Tiles', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    4: {
      name: 'Right on the Tiles',
      text: 'After her Skill, 24% fixed chance of Self-Sufficer until the end of the turn: her Basic or Cherry on Top! also launches a follow-up copy of itself.',
    },
    5: { name: 'Gambit for the Tiles', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    6: { name: 'Prevail Beyond the Tiles', text: 'Cherry on Top! recovers 1 Skill Point.' },
  },

  setup(ctx) {
    const { api, self } = ctx;
    tiles(ctx);

    ctx.on('battleStart', () => {
      if (!ctx.techniqueUsed) return;
      for (let i = 0; i < ctx.param('technique', 'draws'); i++) drawTile(ctx);
    });

    // Talent: every ally's real turn start draws a tile; her own turn start may enter Hidden Hand.
    ctx.on('turnStart', ({ unit }) => {
      if (unit.side !== self.side || !self.alive) return;
      drawTile(ctx);
      if (unit.id === self.id) checkHiddenHand(ctx);
    });

    // "Until the end of the current turn" effects.
    ctx.on('turnEnd', ({ unit }) => {
      if (unit.id !== self.id) return;
      api.removeBuff(self, SKILL_DMG);
      api.removeBuff(self, SELF_SUFFICER);
    });
  },

  policy: {
    chooseAction(ctx) {
      const target = autoTargetEnemy(ctx);
      if (inHiddenHand(ctx)) return { slot: 'enhancedBasic', target };
      const keep = (ctx.self.data.keepSp as number | undefined) ?? 0;
      if (ctx.api.sp > keep) return { slot: 'skill' };
      return { slot: 'basic', target };
    },
    wantsUlt: () => true,
  },
};
