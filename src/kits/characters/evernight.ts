/**
 * Evernight — 5★ Remembrance, Ice. Archetype: Max HP scaling memosprite DPS and memosprite support. Every HP loss of hers or of
 * her memosprite Evey, and every ability of hers or of an ally memosprite, fills "Memoria"; at 16 or more Evey acts at once,
 * spends it all in one big attack ("Dream, Dissolving, as Dew") and disappears until her next Skill. 3.6. No rework and no EX
 * Eidolon (nanoka 4.7 live = 4.7.55 beta).
 *
 * Shows:
 *  - One function for every gain of a counter (`gainMemoria`), so a bonus per gain (E2) and a threshold are checked in one place.
 *  - A memosprite that ends itself: `consumeHp(..., { canDeplete: true })` takes it to 0 HP, and the normal HP-loss effects see it.
 *  - Two versions of a Memosprite Skill, chosen at the start of its turn.
 *  - A buff on the caster that switches on a team aura ("ally memosprites' CRIT DMG + X% of hers"), which follows her stats live
 *    and reaches memosprites summoned later.
 *  - Aggro of a memosprite: `taunt` plus an aura with `tauntPct`.
 */
import { flat, table } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, MemospriteAction, MemospriteDef, RotationPolicy, UnitState } from '../../core/types';
import { isDeparted } from '../../core/types';
import { buffWithMemosprite, isMemospriteOf, isTeamUnit } from '../helpers';
import { odeScale } from '../odes';
import { autoTargetEnemy } from '../runtime';

const NAME = 'Evernight';
/** Memosprite id */
export const EVEY = 'evernight.evey';
/** self.resources key */
export const MEMORIA = 'memoria';
/** Buff ids */
export const TALENT_CD = 'evernight.withMeThisNight';
export const A2_CD = 'evernight.darkTheNight';
export const SKILL_CD = 'evernight.dayGentlySlips';
export const RIDDLE = 'evernight.darkestRiddle';
export const PARTING = 'evernight.youParting';
/** self.data keys */
const RIDDLE_CHARGE = 'evernightRiddleCharge';
/** Evey already got its immediate action for this Memoria; again after the next Dew. */
const CALLED = 'evernightCalled';
/** The enemy her last single-target attack hit. */
const LAST_TARGET = 'evernightLastTarget';
/** Dew is being dealt (Ode to Time). */
const IN_DEW = 'evernightInDew';
/** Evey's data key: Memoria its Dew consumed. */
const CONSUMED = 'consumed';

const OWN_ABILITIES = ['basic', 'skill', 'ult'];
const HITS = [0.1, 0.1, 0.1, 0.1, 0.1, 0.5];

export const memoria = (self: UnitState): number => self.resources[MEMORIA] ?? 0;
export const riddleCharge = (self: UnitState): number => Number(self.data[RIDDLE_CHARGE] ?? 0);
export const eveyOf = (ctx: Pick<KitContext, 'api' | 'self'>): UnitState | undefined => {
  const m = ctx.api.memospriteOf(ctx.self);
  return m?.defId === EVEY ? m : undefined;
};
const inRiddle = (ctx: KitContext) => !!ctx.api.getBuff(ctx.self, RIDDLE);

// ───────────── Memoria ─────────────

/** Every gain goes through here: E2 adds 2 to each gain; at 16 or more Evey acts at once (one time until its next Dew). */
function gainMemoria(ctx: KitContext, n: number): void {
  const { self } = ctx;
  if (n <= 0 || !self.alive) return;
  self.resources[MEMORIA] = memoria(self) + n + (ctx.eidolon >= 2 ? 2 : 0);
  callEvey(ctx);
}

function callEvey(ctx: KitContext): void {
  const { api, self } = ctx;
  const evey = eveyOf(ctx);
  if (!evey || self.data[CALLED] || memoria(self) < ctx.param('talent', 'need')) return;
  self.data[CALLED] = true;
  api.advanceAction(evey, 1, self);
}

// ───────────── Evey ─────────────

function eveyHit(ctx: KitContext, evey: UnitState, target: UnitState, ability: string, slot: 'memoSkill' | 'ult', multiplier: number, toughness: number): void {
  if (!target.alive) return;
  ctx.api.dealDamage({
    source: evey, target, label: `Evey ${ability}`, slot, tags: [slot === 'ult' ? 'ult' : 'memosprite'], element: 'ice', scaling: 'hp', multiplier, toughness,
  });
}

/** The enemy Evernight last attacked with a single-target attack, else the fight's normal target choice. */
function eveyTarget(ctx: KitContext, evey: UnitState): UnitState | undefined {
  const last = ctx.api.unit(String(ctx.self.data[LAST_TARGET] ?? ''));
  return last?.alive ? last : ctx.api.autoTarget(evey);
}

/** All Memoria in one attack. Then the Memoria and Evey's HP are gone, and Evey disappears. */
function dew(ctx: KitContext, evey: UnitState, main: UnitState): void {
  const { api, self } = ctx;
  const points = memoria(self);
  self.data[IN_DEW] = true;
  for (const target of api.enemies(self)) {
    const isMain = target === main;
    eveyHit(ctx, evey, target, 'Dream, Dissolving, as Dew', 'memoSkill', points * ctx.param('memoSkill', isMain ? 'dewMain' : 'dewOther'), isMain ? 30 : 20);
  }
  self.data[IN_DEW] = false;
  self.resources[MEMORIA] = 0;
  evey.data[CONSUMED] = points;
  // Losing its HP is an HP loss like any other (Talent: +2 Memoria), and takes Evey off the field.
  api.consumeHp(evey, evey.hp, 'Evey Dream, Dissolving, as Dew', evey, { canDeplete: true });
  self.data[CALLED] = false;
  self.data[RIDDLE_CHARGE] = Math.max(0, riddleCharge(self) - 1);
  if (ctx.traces.a2) api.gainSP(1, self);
  if (ctx.eidolon >= 6) gainMemoria(ctx, Math.floor(0.3 * points + 1e-9));
}

function eveyAction(ctx: KitContext, evey: UnitState): MemospriteAction {
  const { self } = ctx;
  const wanted = eveyTarget(ctx, evey);
  if (memoria(self) >= ctx.param('talent', 'need')) {
    return { label: 'Evey Dream, Dissolving, as Dew', tags: ['memosprite'], target: 'allEnemies', wanted, energy: 10, run: (memo, target) => dew(ctx, memo, target) };
  }
  return {
    label: 'Evey Remembrance, Whirling, Like Rain',
    tags: ['memosprite'],
    target: 'singleEnemy',
    wanted,
    energy: 20,
    run(memo, target) {
      const multiplier = ctx.param('memoSkill', 'dmg') + Math.floor(memoria(self) / ctx.param('memoSkill', 'step')) * ctx.param('memoSkill', 'extra');
      for (const share of HITS) eveyHit(ctx, memo, target, 'Remembrance, Whirling, Like Rain', 'memoSkill', multiplier * share, 10 * share);
      gainMemoria(ctx, 1);
    },
  };
}

function eveyDef(ctx: KitContext): MemospriteDef {
  return {
    id: EVEY,
    name: 'Evey',
    spd: ctx.param('talent', 'spd'),
    // Her Max HP before the battle: in-battle buffs reach Evey itself (lee 2026-12-22).
    maxHp: ctx.param('talent', 'hpPct') * ctx.api.sheetTotal(ctx.self, 'hp'),
    taunt: 125,
    diesAtZeroHp: true,
    action: (evey) => eveyAction(ctx, evey),
  };
}

/** Puts Evey on the field (acts at once: "Night, Trailing, In Step"). Returns undefined when it was already there. */
function summonEvey(ctx: KitContext): UnitState | undefined {
  const { api, self } = ctx;
  if (eveyOf(ctx)) return undefined;
  const evey = api.summonMemosprite(self, eveyDef(ctx));
  // "Evernight's and Evey's CRIT DMG": a new Evey joins the buffs that are still running.
  for (const def of [talentCd(ctx), A2_DEF]) {
    const running = api.getBuff(self, def.id);
    if (running) api.addBuff(evey, def, { source: self, duration: running.remaining });
  }
  api.advanceAction(evey, 1, self);
  return evey;
}

// ───────────── Buffs ─────────────

const talentCd = (ctx: KitContext): BuffDef => ({
  id: TALENT_CD, name: 'With Me, This Night', kind: 'buff', duration: 2, modifiers: [{ stat: 'critDmg', value: ctx.param('talent', 'critDmg') }],
});
const A2_DEF: BuffDef = { id: A2_CD, name: 'Dark the Night, Still the Moon', kind: 'buff', duration: 2, modifiers: [{ stat: 'critDmg', value: 0.15 }] };

/** While she holds this, all ally memosprites have a share of her CRIT DMG (the aura in `setup`). */
function startSkillBuff(ctx: KitContext): void {
  const { api, self } = ctx;
  api.addBuff(self, { id: SKILL_CD, name: 'Day Gently Slips', kind: 'buff', dispellable: false, tick: 'holderTurnStart' }, { source: self, duration: ctx.param('skill', 'turns') });
}

/** Never the Basic ATK: the Skill costs no Skill Points and brings Evey back. */
const evernightPolicy: RotationPolicy = {
  chooseAction: () => ({ slot: 'skill' }),
  wantsUlt: () => true,
};

export const evernight: CharacterKit = {
  id: 'evernight',
  name: NAME,
  rarity: 5,
  signatureLightCone: 'to-evernights-stars',
  path: 'remembrance',
  element: 'ice',
  meta: {
    gameVersion: '4.7',
    releasedIn: '3.6',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1413',
      'https://static.nanoka.cc/hsr/4.7/en/character/1413.json',
      'https://honkai-star-rail.fandom.com/wiki/Evernight',
      'https://hsr.keqingmains.com/evernight/',
      'https://www.icy-veins.com/honkai-star-rail/evernight-profile',
    ],
    notes: [
      'No rework ("enhanced") kit and no EX Eidolon on nanoka; 4.7 live and the 4.7.55 beta have the same numbers.',
      'The Skill costs no Skill Point (nanoka bp_need: none) and takes 10% of her current HP also when Evey is already there (KQM).',
      'Energy (nanoka sp_base): Basic 20, Skill 30, Ultimate 5; Evey gives her 20 (Whirling, Like Rain) or 10 (Dew). Toughness (show_stance_list / 3): Basic 10, Ultimate 30 to all, Whirling 10, Dew 30 main and 20 others.',
      'Memoria and Darkest Riddle Charge have no maximum (KQM). Using the Ultimate again adds 2 more Charge (4 at E2) to what is left (confirmed by lee 2026-12-22).',
      'Evey (nanoka): SPD 160, Max HP 50% of Evernight\'s, aggro 125 with +300% from its Memosprite Talent. Memosprite Skill and Talent max Lv6 (E3 / E5 +1).',
      'Dew counts the 3 Memoria it gives itself at its start (2 from the A2 HP cost, 1 from A4), and losing all of its HP gives 2 more after the Memoria was spent (KQM).',
      'Remembrance, Whirling, Like Rain is 6 hits: 5 x 10% and 50% (KQM).',
      'Crowd Control immunity does nothing here: enemies use no Crowd Control.',
      'Confirmed by lee 2026-12-22: Policy: always her Skill (it is free and keeps Evey, its CRIT DMG and Memoria going), never Basic ATK. Ultimate as soon as it is ready, also while Darkest Riddle is still active.',
      'Confirmed by lee 2026-12-22: Evey picks its action when its turn starts: 16 or more Memoria = Dew, else Whirling, Like Rain. The Memoria it gains at the start of that action no longer changes the choice.',
      'Confirmed by lee 2026-12-22: Whirling, Like Rain counts the Memoria she has right before its damage (A2 and A4 gains of that action included). Only full steps of 4 count.',
      'Confirmed by lee 2026-12-22: Target of Evey (both abilities): the enemy Evernight last hit with a single-target attack. Since auto-play never uses her Basic ATK, that is the fight\'s normal target choice ("Focus" setting).',
      'Confirmed by lee 2026-12-22: Order when Evernight or Evey uses an ability: 5% HP cost and CRIT DMG +15% (A2), then +5 Energy and +1 Memoria (A4), then the ability itself. The 5% and the Skill\'s 10% are two separate HP losses, so her Skill gives 4 Memoria through the Talent.',
      'Confirmed by lee 2026-12-22: "Uses an ability" for an ally memosprite (A4) = each Memosprite Skill of any ally\'s memosprite, support Skills and Little Ica\'s included. Not its half of a joint attack, and not attacks from a Memosprite Talent (Netherwing\'s Wings). Each of Netherwing\'s Breaths, and its Claw, counts on its own.',
      'Confirmed by lee 2026-12-22: "Uses an ability" for Evernight = Basic ATK, Skill or Ultimate.',
      'Confirmed by lee 2026-12-22: Talent: every separate HP loss counts: each HP cost (also from teammates: Castorice, Hyacine, Jingliu), and each enemy attack once per unit it hits. Evernight and Evey hit by the same attack = 2 triggers. A hit fully blocked by a Shield is no HP loss.',
      'Confirmed by lee 2026-12-22: Talent and A2 CRIT DMG do not stack; each trigger refreshes the 2 turns, which Evernight and Evey count on their own turns. A newly summoned Evey gets the ones still running, with the turns that are left.',
      'Confirmed by lee 2026-12-22: Immediate action at 16 Memoria: a 100% Action Advance, one time until the next Dew. If Evey is not there at 16, a new Evey acts at once anyway because of its own talent.',
      'Confirmed by lee 2026-12-22: Skill: CRIT DMG for ally memosprites follows her current CRIT DMG while it lasts (her Talent and A2 bonuses going up or down count at once), without CRIT DMG that is itself converted from someone (Sunday, Bronya). It also reaches memosprites summoned later, and is not converted again.',
      'Confirmed by lee 2026-12-22: Skill: in Darkest Riddle the 2 + 12 Memoria are ONE gain (matters for E2: +2, not +4).',
      'Confirmed by lee 2026-12-22: Skill: Evey\'s 50% heal is a normal heal from Evernight (healing bonuses count).',
      'Confirmed by lee 2026-12-22: Evey\'s base Max HP = 50% of Evernight\'s Max HP before the battle, fixed for the fight. In-battle Max HP buffs (After Rain, World-Remaking Deliverer, Knowledge) count once, when they reach Evey itself. Current HP stays the same number when Max HP goes up and is cut when it goes down.',
      'Confirmed by lee 2026-12-22: Ultimate: Evey is the attacker, with its own stats, and it is Ultimate DMG. It is also memosprite DMG for E1, A6, the Skill\'s CRIT DMG and To Evernight\'s Stars. The hit comes before Darkest Riddle starts, so the first Ultimate does not profit from it; one used during Darkest Riddle does.',
      'Confirmed by lee 2026-12-22: Darkest Riddle ends only at the start of her own turn (extra turns do not count) with 0 Charge. Until then her Skill still gives the extra 12 Memoria.',
      'Confirmed by lee 2026-12-22: Darkest Riddle\'s DMG taken on enemies is a field effect, not a debuff on them, so it also reaches enemies that arrive later.',
      'Confirmed by lee 2026-12-22: Evey can reach 0 HP from enemy hits and then disappears (like Netherwing and Little Ica): she gets SPD +10%, and the next Skill or Ultimate brings a new Evey. HP costs of a share of current HP never do that.',
      'Confirmed by lee 2026-12-22: SPD bonus after Evey disappears: 10%, after a Dew +1% more per Memoria consumed (40 at most, so +50%). A new one replaces the old one.',
      'Confirmed by lee 2026-12-22: After Dew, in this order: Memoria to 0, Evey\'s HP to 0 (+2 Memoria, CRIT DMG refreshed), SPD bonus, 1 Charge used, 1 Skill Point (A2), then E6.',
      'Confirmed by lee 2026-12-22: A4: the 70 Energy at the start and the 5 per ability are boosted by her Energy Regeneration Rate.',
      'Confirmed by lee 2026-12-22: A6: Remembrance characters are counted live, Evernight included, also ones that are off the field.',
      'Confirmed by lee 2026-12-22: Technique on: the Skill\'s CRIT DMG (with A6) starts with its normal 2 turns, plus 1 Memoria. She does not pay HP for it, and nothing else of the Skill happens.',
      'Confirmed by lee 2026-12-22: "While Evernight is on the field" (E1, E4, E6): off in Phainon\'s Territory. Darkest Riddle and the Skill\'s CRIT DMG stay.',
      'Confirmed by lee 2026-12-22: E1: enemies are counted live before every hit. "X% of the original DMG" effects of other sources multiply with it (lee 2026-12-25): with Castorice\'s E1, 140% x 150% = 210%.',
      'Confirmed by lee 2026-12-22: E2: +2 for every single gain (each HP loss, each ability, the Skill, the Technique, E6).',
      'Confirmed by lee 2026-12-22: E6: 30% of the Memoria consumed, rounded down.',
      'Confirmed by lee 2026-12-22: Basic ATK, Ultimate and Dew are one hit per enemy (placeholder: no hit split listed for them).',
      'Confirmed by lee 2026-12-22: nanoka lists a second "Day Gently Slips" with an empty text and higher CRIT DMG numbers (40% at Lv10): a leftover from an early beta. The sim uses the live one with the full text (24%, 26.4% at Lv12).',
      'Ode to Time (3.7) works only with Cyrene in the team. Its text is in her Memosprite Skill, its rules are in the notes of cyrene.ts.',
    ],
    guesses: [],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 1319.472, atk: 543.312, def: 582.12, spd: 99 },
  ultResource: { key: 'energy', label: 'Energy', cost: 240, max: 240 },
  maxLevels: { memoSkill: 6, memoTalent: 6 },

  abilities: {
    basic: {
      name: 'Time Thence Blurs',
      text: "Deals Ice DMG equal to 50% of Evernight's Max HP to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: table([0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7]) },
      run(a) {
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10, scaling: 'hp' });
      },
    },
    skill: {
      name: 'Day Gently Slips',
      text:
        "Consumes 10% of Evernight's current HP to summon the memosprite Evey, or restores 50% of Evey's Max HP if it is already on the field. All ally memosprites' CRIT DMG increases by 24% of Evernight's CRIT DMG for 2 turns, " +
        'counted at the start of her turns. Gains 2 "Memoria", and 12 more in the "Darkest Riddle" state. Costs no Skill Points.',
      tags: [],
      target: 'self',
      sp: 0,
      energy: 30,
      params: {
        cost: flat(0.1),
        critDmg: table([0.12, 0.132, 0.144, 0.156, 0.168, 0.18, 0.195, 0.21, 0.225, 0.24, 0.252, 0.264, 0.276, 0.288, 0.3]),
        turns: flat(2),
        heal: flat(0.5),
        memoria: flat(2),
        riddleMemoria: flat(12),
      },
      run(a) {
        const { api, self } = a;
        api.consumeHp(self, a.param('skill', 'cost') * self.hp, `${NAME} Day Gently Slips`, self, { ofCurrentHp: true });
        const evey = eveyOf(a);
        if (evey) api.heal(self, evey, a.param('skill', 'heal') * api.maxHp(evey), `${NAME} Day Gently Slips`);
        else summonEvey(a);
        startSkillBuff(a);
        gainMemoria(a, a.param('skill', 'memoria') + (inRiddle(a) ? a.param('skill', 'riddleMemoria') : 0));
      },
    },
    ult: {
      name: 'O Wakeful World, Goodnight',
      text:
        'Summons Evey, and Evey deals Ice DMG equal to 200% of its Max HP to all enemies. Then Evernight enters "Darkest Riddle": all enemies take 30% more DMG, Evernight and Evey deal 60% more DMG. Gains 2 Charge for it; Evey uses 1 up ' +
        'with each "Dream, Dissolving, as Dew". With no Charge left, the state ends at the start of her turn.',
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 30, all: 30 },
      params: {
        dmg: table([1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.625, 1.75, 1.875, 2, 2.1, 2.2, 2.3, 2.4, 2.5]),
        charge: flat(2),
        dmgBoost: table([0.3, 0.33, 0.36, 0.39, 0.42, 0.45, 0.4875, 0.525, 0.5625, 0.6, 0.63, 0.66, 0.69, 0.72, 0.75]),
        vulnerability: table([0.15, 0.165, 0.18, 0.195, 0.21, 0.225, 0.24375, 0.2625, 0.28125, 0.3, 0.315, 0.33, 0.345, 0.36, 0.375]),
      },
      run(a) {
        const { api, self } = a;
        summonEvey(a);
        const evey = eveyOf(a);
        if (evey) for (const t of api.enemies(self)) eveyHit(a, evey, t, 'O Wakeful World, Goodnight', 'ult', a.param('ult', 'dmg'), 30);
        self.data[RIDDLE_CHARGE] = riddleCharge(self) + a.param('ult', 'charge') + (a.eidolon >= 2 ? 2 : 0);
        api.addBuff(self, { id: RIDDLE, name: 'Darkest Riddle', kind: 'buff', dispellable: false }, { source: self });
      },
    },
    talent: {
      name: 'With Me, This Night',
      text:
        "Summons Evey (SPD 160, Max HP 50% of Evernight's) when entering combat. Each time Evernight or Evey loses HP, both gain CRIT DMG +60% for 2 turns and Evernight gains 2 \"Memoria\" (once per target for each attack). " +
        'At 16 or more "Memoria", Evey immediately takes action; again only after it used "Dream, Dissolving, as Dew".',
      tags: [],
      target: 'none',
      params: {
        critDmg: table([0.3, 0.33, 0.36, 0.39, 0.42, 0.45, 0.4875, 0.525, 0.5625, 0.6, 0.63, 0.66, 0.69, 0.72, 0.75]),
        memoria: flat(2),
        need: flat(16),
        spd: flat(160),
        hpPct: flat(0.5),
      },
    },
    memoSkill: {
      name: 'Remembrance, Whirling, Like Rain / Dream, Dissolving, as Dew',
      text:
        "Below 16 Memoria: Ice DMG equal to 50% of Evey's Max HP to one enemy, +10% for every 4 Memoria, then gains 1 Memoria. At 16 or more: for every 1 Memoria, Ice DMG equal to 12% of Evey's Max HP to the main target and 6% to the " +
        'others; then consumes all Memoria and HP, and Evey disappears.',
      tags: ['memosprite'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: {
        dmg: table([0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7]),
        extra: table([0.05, 0.06, 0.07, 0.08, 0.09, 0.1, 0.11, 0.12, 0.13, 0.14]),
        step: flat(4),
        dewMain: table([0.06, 0.072, 0.084, 0.096, 0.108, 0.12, 0.132, 0.144, 0.156, 0.168]),
        dewOther: table([0.03, 0.036, 0.042, 0.048, 0.054, 0.06, 0.066, 0.072, 0.078, 0.084]),
      },
    },
    memoTalent: {
      name: 'Solitude, Drifting, In Murk / You, Parting, Beyond Reach',
      text:
        'While Evey is on the field, Evernight and Evey deal 50% more DMG, and Evey is attacked more often. Evey acts immediately when summoned. When it disappears, Evernight\'s SPD +10%, and 1% more per Memoria its "Dream, Dissolving, as Dew" ' +
        'consumed (up to 40), until the start of her next turn.',
      tags: [],
      target: 'none',
      params: {
        dmgBoost: table([0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7]),
        aggro: flat(3),
        spd: flat(0.1),
        spdPerMemoria: flat(0.01),
        maxMemoria: flat(40),
      },
    },
    technique: {
      name: 'Let it Rain Cold On Thee',
      text: "At the start of the next battle, all ally memosprites get the Skill's CRIT DMG increase, and Evernight gains 1 Memoria.",
      tags: [],
      target: 'none',
      params: { memoria: flat(1) },
    },
  },

  traces: {
    minor: { critRate: 0.187, critDmg: 0.133, hpPct: 0.18 },
    a2: {
      name: 'Dark the Night, Still the Moon',
      text: "Evernight's and Evey's CRIT Rate +35%. When either uses an ability, it consumes 5% of its own current HP and both gain CRIT DMG +15% for 2 turns. \"Dream, Dissolving, as Dew\" recovers 1 Skill Point.",
    },
    a4: { name: 'Rouse the Flame, Lull the Light', text: 'When combat starts, regenerates 70 Energy and gains 1 Memoria. When Evernight or an ally memosprite uses an ability, regenerates 5 Energy and gains 1 Memoria.' },
    a6: { name: 'Kindle the Morn, Drop the Rain', text: "With 1/2/3/4 or more Remembrance characters in the team, ally memosprites' CRIT DMG +5%/15%/50%/65% while the Skill's effect lasts." },
  },

  eidolons: {
    1: { name: 'Sleep Tight, the Night Dreams Long', text: 'While Evernight is on the field, ally memosprites deal 120%/125%/130%/150% of the original DMG with 4 or more/3/2/1 enemies on the field.' },
    2: { name: 'Listen Up, the Slumber Speaks Soft', text: "Evernight's and Evey's CRIT DMG +40%. Each gain of Memoria is increased by 2. The Ultimate gives 2 more Charge." },
    3: { name: 'Fear Not, the Nightmare Lies Past', text: 'Skill +2, Basic ATK +1, Memosprite Talent +1.', levelBoosts: { skill: 2, basic: 1, memoTalent: 1 } },
    4: { name: 'Wake Up, the Tomorrow is Yours', text: "While Evernight is on the field, ally memosprites' Weakness Break Efficiency +25%, and Evey's 25% more." },
    5: { name: 'Let Go, the "Me" in Memories', text: 'Ultimate +2, Talent +2, Memosprite Skill +1.', levelBoosts: { ult: 2, talent: 2, memoSkill: 1 } },
    6: { name: 'Like This, Always', text: 'While Evernight is on the field, all allies\' All-Type RES PEN +20%. After "Dream, Dissolving, as Dew", Evernight gains 30% of the Memoria it consumed.' },
  },

  setup(ctx) {
    const { api, self } = ctx;
    self.resources[MEMORIA] = 0;
    self.data[RIDDLE_CHARGE] = 0;
    const isEvey = (u: UnitState) => isMemospriteOf(u, self);
    const both = (u: UnitState) => u.id === self.id || isEvey(u);
    const allyMemo = (u: UnitState) => u.side === self.side && u.kind === 'memosprite';
    const onField = () => !isDeparted(self);

    // Talent: CRIT DMG and Memoria once per HP loss of each of the two.
    const lastPacket = new Map<string, number>();
    ctx.on('hpReduced', ({ unit, packet }) => {
      if (!both(unit) || !self.alive || lastPacket.get(unit.id) === packet) return;
      lastPacket.set(unit.id, packet);
      buffWithMemosprite(api, self, talentCd(ctx));
      gainMemoria(ctx, ctx.param('talent', 'memoria'));
    });

    // A2 and A4: "when using an ability".
    const usesAbility = (unit: UnitState): void => {
      if (ctx.traces.a2 && both(unit)) {
        api.consumeHp(unit, 0.05 * unit.hp, 'Evernight Dark the Night, Still the Moon', unit, { ofCurrentHp: true });
        buffWithMemosprite(api, self, A2_DEF);
      }
      if (ctx.traces.a4) {
        api.gainEnergy(self, 5);
        gainMemoria(ctx, 1);
      }
    };
    ctx.on('beforeAction', ({ unit, slot }) => {
      if (unit.id === self.id && slot && OWN_ABILITIES.includes(slot)) usesAbility(unit);
    });
    ctx.on('memospriteSkill', ({ unit }) => {
      if (allyMemo(unit)) usesAbility(unit);
    });
    ctx.on('afterAttack', ({ unit, targetType, targets }) => {
      if (unit.id === self.id && targetType === 'singleEnemy') self.data[LAST_TARGET] = targets[0]?.id;
    });

    if (ctx.traces.a2) api.addAura(self, 'evernight.a2', both, [{ stat: 'critRate', value: 0.35 }]);

    // Skill: CRIT DMG of all ally memosprites, live and without converted CRIT DMG (A6: more, by the number of Remembrance characters).
    const a6 = () => [0, 0.05, 0.15, 0.5, 0.65][Math.min(4, api.allies(self, { includeDeparted: true }).filter((u) => u.kind === 'character' && u.path === 'remembrance').length)]!;
    api.addAura(self, `${SKILL_CD}.team`, (u) => allyMemo(u) && !!api.getBuff(self, SKILL_CD), [
      { stat: 'critDmg', conversion: true, value: () => (ctx.param('skill', 'critDmg') + 0.12 * odeScale(ctx)) * api.getStat(self, 'critDmg', undefined, { excludeConversion: true }) },
      ...(ctx.traces.a6 ? [{ stat: 'critDmg' as const, value: a6 }] : []),
    ]);

    // Ode to Time (Cyrene, 3.7): the Skill's bigger share is above; more DMG for Dew, and 1 Memoria after her Skill and Ultimate.
    api.addAura(self, 'evernight.ode', (u) => isEvey(u) && odeScale(ctx) > 0, [
      { stat: 'dmgBoost', value: () => 0.18 * odeScale(ctx), when: { custom: (q) => q.hit?.slot === 'memoSkill' && !!self.data[IN_DEW] } },
    ]);
    ctx.on('afterAction', ({ unit, slot }) => {
      if (unit.id === self.id && (slot === 'skill' || slot === 'ult') && odeScale(ctx) > 0) gainMemoria(ctx, 1);
    });

    // Memosprite Talents.
    api.addAura(self, 'evernight.solitude', (u) => both(u) && !!eveyOf(ctx), [{ stat: 'dmgBoost', value: ctx.param('memoTalent', 'dmgBoost') }]);
    api.addAura(self, 'evernight.solitude.aggro', isEvey, [{ stat: 'tauntPct', value: ctx.param('memoTalent', 'aggro') }]);
    ctx.on('memospriteRemoved', ({ unit, owner }) => {
      if (owner.id !== self.id) return;
      const points = Math.min(ctx.param('memoTalent', 'maxMemoria'), Number(unit.data[CONSUMED] ?? 0));
      api.addBuff(self, { id: PARTING, name: 'You, Parting, Beyond Reach', kind: 'buff', duration: 1, tick: 'holderTurnStart' }, {
        source: self,
        modifiers: [{ stat: 'spdPct', value: ctx.param('memoTalent', 'spd') + points * ctx.param('memoTalent', 'spdPerMemoria') }],
      });
    });

    // Darkest Riddle.
    api.addAura(self, `${RIDDLE}.dmg`, (u) => both(u) && inRiddle(ctx), [{ stat: 'dmgBoost', value: ctx.param('ult', 'dmgBoost') }]);
    api.addAura(self, `${RIDDLE}.enemies`, (u) => u.side !== self.side && inRiddle(ctx), [{ stat: 'vulnerability', value: ctx.param('ult', 'vulnerability') }]);
    ctx.on('turnStart', ({ unit }) => {
      if (unit.id === self.id && inRiddle(ctx) && riddleCharge(self) <= 0) api.removeBuff(self, RIDDLE);
    });

    if (ctx.eidolon >= 1) {
      api.addAura(self, 'evernight.e1', (u) => allyMemo(u) && onField(), [{ stat: 'finalDmgBoost', value: () => [0, 0.5, 0.3, 0.25, 0.2][Math.min(4, api.enemies(self).length)]! }]);
    }
    if (ctx.eidolon >= 2) api.addAura(self, 'evernight.e2', both, [{ stat: 'critDmg', value: 0.4 }]);
    if (ctx.eidolon >= 4) api.addAura(self, 'evernight.e4', (u) => allyMemo(u) && onField(), [{ stat: 'breakEfficiency', value: (q) => (isEvey(q.holder) ? 0.5 : 0.25) }]);
    if (ctx.eidolon >= 6) api.addAura(self, 'evernight.e6', (u) => u.side === self.side && isTeamUnit(u) && onField(), [{ stat: 'resPen', value: 0.2 }]);

    ctx.on('battleStart', () => {
      summonEvey(ctx);
      if (ctx.traces.a4) {
        api.gainEnergy(self, 70);
        gainMemoria(ctx, 1);
      }
      if (ctx.techniqueUsed) {
        startSkillBuff(ctx);
        gainMemoria(ctx, ctx.param('technique', 'memoria'));
      }
    });
  },

  policy: evernightPolicy,
};
