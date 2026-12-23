/**
 * Aventurine — 5★ Preservation, Imaginary. Archetype: DEF-scaling shielder with a Follow-Up ATK. 2.1
 * (no rework on nanoka, no EX Eidolon).
 *
 * Shows:
 *  - A STACKING team Shield (Fortified Wager): every new one adds to the old amount, capped at 200% of
 *    the Skill's Shield. The buff is flagged 'stackingShield' so the results only count what was added.
 *  - A charge counter (Blind Bet) filled when Shielded allies are attacked, spent on a 7-hit Follow-Up
 *    ATK. "Shielded when attacked" is read from a snapshot taken at the start of each enemy attack, since
 *    the `attacked` event comes after the hit (a Shield the hit broke is already gone).
 *  - DEF scaling hits (`scaling: 'def'`), a CRIT Rate that grows with DEF, and a debuff that raises the
 *    CRIT DMG of allies who hit it (Unnerved, read in `beforeHit`).
 */
import { canBeSelected, biggestShield, isTeamUnit } from '../helpers';
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, UnitState } from '../../core/types';
import { autoTargetEnemy, randomEnemy } from '../runtime';

const FW = 'aventurine.fortifiedWager';
const BB = 'aventurine.blindBet';
const UNNERVED = 'aventurine.unnerved';
const BB_MAX = 10;
const BB_COST = 7;

const FW_DEF: BuffDef = { id: FW, name: 'Fortified Wager', kind: 'buff', duration: 3, flags: ['shield', 'stackingShield'] };

export const hasFw = (u: UnitState) => u.buffs.some((b) => b.def.id === FW && (b.data.shield ?? 0) > 0);
export const blindBet = (u: UnitState) => Number(u.data.aventurineBB ?? 0);

/** pct x his DEF + flat, times (1 + his Shield bonus). */
function shieldValue(ctx: KitContext, pct: number, flatAmount: number): number {
  return (pct * ctx.api.total(ctx.self, 'def') + flatAmount) * (1 + ctx.api.getStat(ctx.self, 'shieldBoost'));
}

/** The Skill's Shield right now (every "X% of the Skill's Shield" and the stacking cap read this). */
const skillShield = (ctx: KitContext) => shieldValue(ctx, ctx.param('skill', 'def'), ctx.param('skill', 'flat'));

/** Give Fortified Wager: adds to the old one, up to 200% of the Skill's Shield; duration back to 3 turns. */
function giveFw(ctx: KitContext, u: UnitState, amount: number): void {
  if (!u.alive || amount <= 0) return;
  const old = ctx.api.getBuff(u, FW)?.data.shield ?? 0;
  const cap = ctx.param('skill', 'cap') * skillShield(ctx);
  const next = Math.max(old, Math.min(cap, old + amount));
  ctx.api.addBuff(u, FW_DEF, { source: ctx.self, duration: ctx.param('skill', 'turns'), data: { shield: next } });
}

/** Characters and memosprites (lee 2026-12-22). */
const team = (ctx: KitContext) => ctx.api.allies(ctx.self).filter(isTeamUnit);

function fwTeam(ctx: KitContext, amount: number): void {
  for (const u of team(ctx)) giveFw(ctx, u, amount);
}

/** Blind Bet: kept in self.data, mirrored on a neutral buff for the UI. 7 or more launches the Follow-Up ATK. */
function gainBlindBet(ctx: KitContext, n: number): void {
  const { self } = ctx;
  if (n <= 0 || !self.alive) return;
  self.data.aventurineBB = Math.min(BB_MAX, blindBet(self) + n);
  mirrorBlindBet(ctx);
  queueTalentIfReady(ctx);
}

function mirrorBlindBet(ctx: KitContext): void {
  const { api, self } = ctx;
  const bb = blindBet(self);
  api.removeBuff(self, BB);
  if (bb > 0) api.addBuff(self, { id: BB, name: 'Blind Bet', kind: 'neutral', dispellable: false, maxStacks: BB_MAX }, { source: self, stacks: bb });
}

/** One Follow-Up ATK waits in the queue at a time; Blind Bet keeps building (up to 10) while it waits. */
function queueTalentIfReady(ctx: KitContext): void {
  const { api, self } = ctx;
  if (self.data.aventurinePending || blindBet(self) < BB_COST) return;
  self.data.aventurinePending = true;
  api.queueFollowUp(self, { label: 'Aventurine Shot Loaded Right', tags: ['followUp'], run: () => talentFollowUp(ctx) });
}

/** Talent Follow-Up ATK: 7 hits (E4: 10) of 25% DEF on random enemies, 10/3 Toughness each, 1 Energy each. */
function talentFollowUp(ctx: KitContext): void {
  const { api, self } = ctx;
  self.data.aventurinePending = false;
  if (blindBet(self) < BB_COST) return;
  self.data.aventurineBB = blindBet(self) - BB_COST;
  mirrorBlindBet(ctx);
  if (ctx.eidolon >= 4) {
    api.addBuff(self, { id: 'aventurine.e4', name: 'Unexpected Hanging Paradox', kind: 'buff', duration: 2, modifiers: [{ stat: 'defPct', value: 0.4 }] }, { source: self });
  }
  const hits = ctx.param('talent', 'hits') + (ctx.eidolon >= 4 ? 3 : 0);
  for (let i = 0; i < hits; i++) {
    const t = randomEnemy(ctx);
    if (!t) break;
    api.dealDamage({
      source: self, target: t, label: 'Aventurine Shot Loaded Right', slot: 'talent', tags: ['followUp'], element: 'imaginary', scaling: 'def',
      multiplier: ctx.param('talent', 'dmg'), toughness: 10 / 3,
    });
    api.gainEnergy(self, 1);
  }
  // A6 Bingo!: all allies get 7.2% DEF + 96, the ally with the least Shield gets it once more.
  if (ctx.traces.a6) {
    const amount = shieldValue(ctx, 0.072, 96);
    fwTeam(ctx, amount);
    const lowest = team(ctx).filter(canBeSelected).reduce<UnitState | undefined>((lo, u) => (!lo || biggestShield(u) < biggestShield(lo) ? u : lo), undefined);
    if (lowest) giveFw(ctx, lowest, amount);
  }
  queueTalentIfReady(ctx);
}

export const aventurine: CharacterKit = {
  id: 'aventurine',
  name: 'Aventurine',
  rarity: 5,
  signatureLightCone: 'inherently-unjust-destiny',
  path: 'preservation',
  element: 'imaginary',
  meta: {
    gameVersion: '4.7',
    releasedIn: '2.1',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1304',
      'https://static.nanoka.cc/hsr/4.7/en/character/1304.json',
      'https://honkai-star-rail.fandom.com/wiki/Aventurine',
      'https://honkai-star-rail.fandom.com/wiki/Shot_Loaded_Right',
      'https://honkai-star-rail.fandom.com/wiki/The_Red_or_the_Black',
    ],
    notes: [
      'Confirmed by lee 2026-12-22: A6, "the ally with the lowest Shield": each ally counts with their biggest Shield, whoever gave it, because Shields do not add up.',
      'Confirmed by lee 2026-12-22: Auto-play: the Skill is cast again when a character\'s Fortified Wager runs low, not when a memosprite\'s does.',
      'No rework ("enhanced") kit on nanoka; same numbers in 4.7 live and the 4.7.55 beta. No EX Eidolon.',
      'Fortified Wager from every source (Skill, A4, A6, E1) is one Shield per ally: a new one adds to it, up to 200% of the Skill\'s current Shield, and resets the duration to 3 turns.',
      'Talent Follow-Up ATK: 10/3 Toughness per hit (wiki: the menu shows 3), 1 Energy per hit.',
      'Enemies never inflict Crowd Control here, so the Talent\'s CC resistance does nothing.',
      'Confirmed by lee 2026-12-19: an ally counts as Shielded for the Talent if they had Fortified Wager at the start of that enemy ATTACK (before its damage breaks the Shield), not the start of the enemy\'s turn: a second action in the same turn against the now-unshielded ally gives nothing. Aventurine himself gets +2 when hit with Fortified Wager, so an AoE on 4 shielded allies gives 5.',
      'Confirmed by lee 2026-12-18: the Technique counts as DEF +60% (you can reroll it, and 60% is guaranteed within 5 uses per the wiki).',
      'Confirmed by lee 2026-12-19: "Every 100 DEF over 1600" counts whole 100s (1699 DEF = +0%, 1700 = +2%).',
      'Confirmed by lee 2026-12-19: A2 Bingo! counts any attack with Follow-Up ATK DMG by a Fortified Wager teammate (3 per Aventurine turn).',
      'Confirmed by lee 2026-12-19: Unnerved and E2\'s RES reduction always land (no base chance in the text).',
      'Confirmed by lee 2026-12-19: Default policy: Skill when an ally has no Fortified Wager or less than one Skill\'s worth, else Basic ATK. Ultimate whenever it is ready.',
      'Confirmed by lee 2026-12-22: memosprites are allies for all of his kit: they can get the extra A6 Shield (also one just summoned with no Shield), they count for E6 (still +150% at most), and a hit on a memosprite with Fortified Wager gives 1 Blind Bet even when that hit breaks the Shield.',
    ],
  },
  baseStats: { hp: 1203.048, atk: 446.292, def: 654.885, spd: 106 },
  ultResource: { key: 'energy', label: 'Energy', cost: 110, max: 110 },

  abilities: {
    basic: {
      name: 'Straight Bet',
      text: "Deals Imaginary DMG equal to 100% of Aventurine's DEF to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10, scaling: 'def' });
        // E2: All-Type RES -12% for 3 turns.
        if (a.eidolon >= 2 && a.target.alive) {
          a.api.addBuff(a.target, { id: 'aventurine.e2', name: 'Bounded Rationality', kind: 'debuff', duration: 3, modifiers: [{ stat: 'resReduction', value: 0.12 }] }, { source: a.self });
        }
      },
    },
    skill: {
      name: 'Cornerstone Deluxe',
      text:
        "Gives all allies a Fortified Wager Shield of 24% of Aventurine's DEF + 320 for 3 turns. Gaining Fortified Wager again adds to it, up to 200% of the Skill's Shield.",
      tags: [],
      target: 'allAllies',
      energy: 30,
      params: {
        def: table([0.16, 0.17, 0.18, 0.19, 0.2, 0.208, 0.216, 0.224, 0.232, 0.24, 0.248, 0.256, 0.264, 0.272, 0.28]),
        flat: table([80, 128, 164, 200, 224, 248, 266, 284, 302, 320, 338, 356, 374, 392, 410]),
        turns: flat(3),
        cap: flat(2),
      },
      run(a) {
        fwTeam(a, skillShield(a));
      },
    },
    ult: {
      name: 'Roulette Shark',
      text:
        "Gains 1 to 7 Blind Bet at random. Inflicts Unnerved on one enemy for 3 turns and deals Imaginary DMG equal to 270% of Aventurine's DEF to it. " +
        'Allies hitting an Unnerved enemy deal 15% more CRIT DMG.',
      tags: ['ult'],
      target: 'singleEnemy',
      energy: 5,
      toughness: { main: 30 },
      params: { maxBet: flat(7), dmg: ult(2.7), critDmg: ult(0.15), turns: flat(3) },
      run(a) {
        const { api, self } = a;
        gainBlindBet(a, 1 + Math.min(a.param('ult', 'maxBet') - 1, Math.floor(api.rng() * a.param('ult', 'maxBet'))));
        if (a.target.alive) {
          api.removeBuff(a.target, UNNERVED);
          api.addBuff(a.target, { id: UNNERVED, name: 'Unnerved', kind: 'debuff', duration: a.param('ult', 'turns') }, { source: self, data: { critDmg: a.param('ult', 'critDmg') } });
        }
        a.hit(a.target, a.param('ult', 'dmg'), { toughness: 30, scaling: 'def' });
        // E1: a Fortified Wager equal to the Skill's after the Ultimate.
        if (a.eidolon >= 1) fwTeam(a, skillShield(a));
      },
    },
    talent: {
      name: 'Shot Loaded Right',
      text:
        'Allies with Fortified Wager: Effect RES +50%, and when they are attacked Aventurine gains 1 Blind Bet. Aventurine gains 1 more when he is attacked. At 7 Blind Bet, he spends 7 ' +
        "on a 7-hit Follow-Up ATK, each hit dealing Imaginary DMG equal to 25% of his DEF to a random enemy. Blind Bet is capped at 10.",
      tags: ['followUp'],
      target: 'none',
      params: { selfBet: flat(1), hits: flat(7), dmg: skill(0.25), effectRes: skill(0.5) },
    },
    technique: {
      name: 'The Red or the Black',
      text: "At the start of the next battle, all allies' DEF increases by 24%, 36% or 60% (kept: the highest you rolled) for 3 turns.",
      tags: [],
      target: 'allAllies',
      params: { def: flat(0.6), turns: flat(3) },
    },
  },

  traces: {
    minor: { defPct: 0.35, imaginaryDmgBoost: 0.144, effectRes: 0.1 },
    a2: { name: 'Leverage', text: 'For every 100 DEF over 1600, CRIT Rate +2%, up to +48%.' },
    a4: { name: 'Hot Hand', text: 'When battle starts, all allies get a Fortified Wager equal to 100% of the Skill\'s Shield for 3 turns.' },
    a6: {
      name: 'Bingo!',
      text:
        'After a teammate with Fortified Wager launches a Follow-Up ATK, he gains 1 Blind Bet (3 times per his turn). After his Talent\'s Follow-Up ATK, all allies get a Fortified ' +
        'Wager of 7.2% of his DEF + 96, and the ally with the lowest Shield gets one more.',
    },
  },

  eidolons: {
    1: { name: "Prisoner's Dilemma", text: 'Allies with Fortified Wager: CRIT DMG +20%. After his Ultimate, all allies get a Fortified Wager equal to the Skill\'s for 3 turns.' },
    2: { name: 'Bounded Rationality', text: "His Basic ATK reduces the target's All-Type RES by 12% for 3 turns." },
    3: { name: 'Droprate Maxing', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    4: { name: 'Unexpected Hanging Paradox', text: 'Before his Talent\'s Follow-Up ATK: DEF +40% for 2 turns, and 3 more hits.' },
    5: { name: 'Ambiguity Aversion', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    6: { name: 'Stag Hunt Game', text: 'For every teammate with a Shield, his DMG +50%, up to +150%.' },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const isAlly = (u: UnitState) => u.side === self.side;
    self.data.aventurineBB = 0;

    // Talent: Effect RES for Fortified Wager holders. E1: CRIT DMG for them.
    api.addAura(self, 'aventurine.talent', isAlly, [{ stat: 'effectRes', value: (q) => (hasFw(q.holder) ? ctx.param('talent', 'effectRes') : 0) }]);
    if (ctx.eidolon >= 1) api.addAura(self, 'aventurine.e1', isAlly, [{ stat: 'critDmg', value: (q) => (hasFw(q.holder) ? 0.2 : 0) }]);
    // A2 Leverage: CRIT Rate from DEF over 1600, read live.
    if (ctx.traces.a2) {
      api.addAura(self, 'aventurine.a2', (u) => u.id === self.id, [
        { stat: 'critRate', value: () => Math.min(0.48, Math.floor(Math.max(0, api.total(self, 'def') - 1600) / 100 + 1e-9) * 0.02) },
      ]);
    }
    // E6: DMG +50% per teammate with any Shield.
    if (ctx.eidolon >= 6) {
      api.addAura(self, 'aventurine.e6', (u) => u.id === self.id, [
        { stat: 'dmgBoost', value: () => Math.min(1.5, 0.5 * team(ctx).filter((u) => u.id !== self.id && biggestShield(u) > 0).length) },
      ]);
    }
    // Unnerved: allies hitting it deal more CRIT DMG.
    ctx.on('beforeHit', ({ req }) => {
      if (!isAlly(req.source)) return;
      const u = req.target.buffs.find((b) => b.def.id === UNNERVED && b.sourceId === self.id);
      if (u) req.extraModifiers?.push({ stat: 'critDmg', value: u.data.critDmg ?? 0 });
    });

    ctx.on('battleStart', () => {
      if (ctx.techniqueUsed) {
        for (const u of team(ctx)) {
          api.addBuff(u, { id: 'aventurine.technique', name: 'The Red or the Black', kind: 'buff', duration: ctx.param('technique', 'turns'), modifiers: [{ stat: 'defPct', value: ctx.param('technique', 'def') }] }, { source: self });
        }
      }
      if (ctx.traces.a4) fwTeam(ctx, skillShield(ctx));
    });

    ctx.on('turnStart', ({ unit }) => {
      if (unit.id === self.id) self.data.aventurineBingo = 0;
    });
    // Who had Fortified Wager when each enemy attack began (lee 2026-12-19): a Shield the attack breaks
    // still counts for it, but a second action in the same turn sees the ally unshielded.
    ctx.on('enemyAction', () => {
      self.data.aventurineFwAtEnemyTurn = team(ctx).filter(hasFw).map((u) => u.id);
    });
    ctx.on('attacked', ({ target }) => {
      if (!isAlly(target)) return;
      const before = (self.data.aventurineFwAtEnemyTurn as string[] | undefined) ?? [];
      let n = before.includes(target.id) || hasFw(target) ? 1 : 0;
      if (target.id === self.id) n += ctx.param('talent', 'selfBet');
      gainBlindBet(ctx, n);
    });

    // A6 Bingo!: a Fortified Wager teammate's Follow-Up ATK, 3 times per his turn.
    if (ctx.traces.a6) {
      ctx.on('afterAttack', ({ unit, tags }) => {
        if (!isAlly(unit) || unit.id === self.id || !tags.includes('followUp') || !hasFw(unit)) return;
        const used = Number(self.data.aventurineBingo ?? 0);
        if (used >= 3) return;
        self.data.aventurineBingo = used + 1;
        gainBlindBet(ctx, 1);
      });
    }
  },

  policy: {
    chooseAction(ctx) {
      const low = team(ctx).some((u) => u.kind === 'character' && (ctx.api.getBuff(u, FW)?.data.shield ?? 0) < skillShield(ctx));
      if (ctx.api.sp > 0 && low) return { slot: 'skill' };
      return { slot: 'basic', target: autoTargetEnemy(ctx) };
    },
    wantsUlt: () => true,
  },
};
