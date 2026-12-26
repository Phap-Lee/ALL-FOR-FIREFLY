/**
 * Boothill as reworked in the 5.0 BETA — 5★ The Hunt, Physical. The live kit is in boothill.ts; the "Beta changes" checkbox in the
 * team slot switches between them (BETA_KITS in src/kits/index.ts).
 *
 * New: every enemy that is Broken or defeated gives a Pocket Trickshot, what is too much becomes "Trickshot Nailed" and SPD. The Talent's Break DMG starts at
 * 180%. The Ultimate gives all enemies Physical Weakness and him Break DMG. During Finality Chorus he is in the state Finality: Contra-Break: the
 * Talent's Break DMG becomes Contra-Break DMG and also hits enemies that are not Broken.
 *
 * Shows (docs/kit-format.md 3zh):
 *  - Break DMG with a cap on Max Toughness that the state upgrades by itself (BREAK_UPGRADE_FLAG): the kit deals the same hit in and outside of it.
 *  - A Contra-Break attack with 6 hits: every hit has the full multiplier and a sixth of the Toughness.
 *  - A state of the character that gives every enemy a Weakness (`addFieldWeakness`), no debuff.
 */
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { CharacterKit, KitContext, RotationPolicy, StatQuery, UnitState } from '../../core/types';
import { dealContraBreak, finalityState, FINALITY_TRACE, setFinalityState, SUPER_BREAK_GUESSES, SUPER_BREAK_NOTE } from '../finality';
import { whenActionEnds } from '../helpers';
import { autoTargetEnemy, multiHit, oncePerTurn } from '../runtime';
import { addFieldWeakness, dropFieldWeakness } from '../weakness';

const NAME = 'Boothill';
const STANDOFF = 'boothill-rework.standoff';
const STANDOFF_FOE = 'boothill-rework.standoffTarget';
const TRICKSHOT = 'boothill-rework.pocketTrickshot';
const NAILED = 'boothill-rework.trickshotNailed';
const NAILED_SPD = 'boothill-rework.trickshotNailedSpd';
export const HUNTING_GROUNDS = 'boothill-rework.huntingGrounds';
const E2_BE = 'boothill-rework.e2';
/** self.data keys */
const FOE_ID = 'boothillStandoffFoe';
const WEAKNESS_ON = 'boothillFieldWeakness';

const inState = (u: UnitState): boolean => finalityState(u) === 'contraBreak';

export const pocketTrickshot = (self: UnitState): number => self.buffs.find((b) => b.def.id === TRICKSHOT)?.stacks ?? 0;
export const trickshotNailed = (self: UnitState): number => self.buffs.find((b) => b.def.id === NAILED)?.stacks ?? 0;
/** The enemy Boothill is dueling, if any. */
export function standoffFoe(api: KitContext['api'], self: UnitState): UnitState | undefined {
  const id = self.data[FOE_ID] as string | undefined;
  if (!id || !self.buffs.some((b) => b.def.id === STANDOFF)) return undefined;
  const u = api.unit(id);
  return u?.alive ? u : undefined;
}

/** Enhanced Basic ATK in a Standoff; otherwise Skill (on an enemy that is not Broken) when SP allows. */
const boothillPolicy: RotationPolicy = {
  chooseAction(ctx) {
    const foe = standoffFoe(ctx.api, ctx.self);
    if (foe) return { slot: 'enhancedBasic', target: foe };
    if (ctx.api.sp > 0) {
      const auto = ctx.api.autoTarget(ctx.self);
      const pick = auto && !auto.broken ? auto : ctx.api.enemies(ctx.self).find((e) => !e.broken);
      return { slot: 'skill', target: pick ?? auto };
    }
    return { slot: 'basic', target: autoTargetEnemy(ctx) };
  },
  wantsUlt(ctx) {
    return standoffFoe(ctx.api, ctx.self) ?? true;
  },
};

/** "Twilight Hunting Grounds" (Ultimate, Technique): Break DMG +20% and Physical Weakness on every enemy. setup() handles the Weakness. */
function enterHuntingGrounds(ctx: KitContext, turns: number): void {
  ctx.api.addBuff(ctx.self, {
    id: HUNTING_GROUNDS, name: 'Twilight Hunting Grounds', kind: 'buff', dispellable: false, duration: turns,
    modifiers: [{ stat: 'breakDmgBoost', value: ctx.param('ult', 'breakDmg') }],
  }, { source: ctx.self });
}

/** Standoff ends (duration over, or the attack that Broke or defeated the target is over): both sides lose it. */
function endStandoff(ctx: KitContext): void {
  const { api, self } = ctx;
  const id = self.data[FOE_ID] as string | undefined;
  self.data[FOE_ID] = undefined;
  const foe = id ? api.unit(id) : undefined;
  if (foe) api.removeBuff(foe, STANDOFF_FOE);
  api.removeBuff(self, STANDOFF);
}

export const boothillRework: CharacterKit = {
  id: 'boothill',
  name: NAME,
  rarity: 5,
  signatureLightCone: 'sailing-towards-a-second-life',
  path: 'hunt',
  element: 'physical',
  meta: {
    gameVersion: '5.0 beta (4.8.51)',
    releasedIn: '2.2',
    status: 'beta',
    sources: ['https://hsr.nanoka.cc/character/1315', 'https://static.nanoka.cc/hsr/4.8.51/en/character/1315.json'],
    guesses: [...SUPER_BREAK_GUESSES],
    notes: [
      SUPER_BREAK_NOTE,
      'Confirmed by lee 2026-12-25: the Standoff ends when the whole attack is over, not at the Break. One attack that Breaks and defeats the enemy gives 2 Pocket Trickshot with A6 for both (3 with Fugue\'s second bar), also when a later hit or the Talent defeats it, and E2 once. The 30% more DMG (E4: 42%) counts for all of its hits and the Talent.',
      'Confirmed by lee 2026-12-25: the stack of a Break counts at once for the Talent and E6 of the same attack, the stack of a defeat arrives after the attack and is kept for the next one.',
      'Confirmed by lee 2026-12-25: an attack of a teammate works the same way. Super Break and Additional DMG still belong to the attack. A defeat outside any attack (DoT at a turn start) ends the Standoff at once.',
      'BETA: the 5.0 rework ("enhanced" kit on nanoka, build 4.8.51 of 2026-12-25). Everything the rework does not change follows the live kit and its confirmed rules.',
      'Confirmed by lee 2026-12-25: every enemy that is Broken or defeated, by anyone, gives a Pocket Trickshot.',
      'Confirmed by lee 2026-12-25: the Talent\'s Break DMG is 180% also with 0 stacks.',
      'Confirmed by lee 2026-12-25: Break DMG that is upgraded to Contra-Break DMG uses the Max Toughness formula.',
      'The limit of 160 Max Toughness is in the Talent\'s text, so the upgraded Contra-Break DMG has it too.',
      'Pocket Trickshot is kept between battles in the game. Here each fight starts with 0 (E1: 3).',
      'Confirmed by lee 2026-12-25: The enemy in the Standoff gives 1 Pocket Trickshot when it is Broken and 1 when it is defeated, like every other enemy. The Skill and the Talent do not add up.',
      'Confirmed by lee 2026-12-25: Breaking and defeating are two events: an enemy that is Broken and dies later (or from the same attack) gives 1 for each.',
      'Confirmed by lee 2026-12-25: E2 and A6 only work for the enemy in the Standoff. A Pocket Trickshot over the maximum gives them too. A6 gives 10 Energy for each, E2 works once per turn.',
      'Confirmed by lee 2026-12-25: Trickshot Nailed has no maximum. The SPD goes away at the start of his next turn, extra turns do not count. The stacks for the DMG stay until the Talent uses them.',
      'Confirmed by lee 2026-12-25: Trickshot Nailed that he gains from the Talent\'s own DMG (it defeats an enemy) is kept for the next one.',
      'Confirmed by lee 2026-12-25: Fanning the Hammer in Finality: Contra-Break: the 6 hits together deal 220% with all of the Toughness Reduction, so 50 Toughness at 3 Pocket Trickshot. Every hit has a sixth of it. The Ultimate splits its Toughness 20/80 the same way.',
      'Confirmed by lee 2026-12-25: E6 in Finality: Contra-Break: the extra DMG is Contra-Break DMG too, and hits adjacent enemies whether or not they are Broken (as in the live kit).',
      'Confirmed by lee 2026-12-25: Twilight Hunting Grounds: the Physical Weakness is no debuff and does not lower RES. Enemies that arrive later have it too. The 2 turns are his own turns, and the turn he is in does not count.',
      'Confirmed by lee 2026-12-25: Break DMG +20% is the Break DMG increase of the formula. The Ultimate enters the state first, so it already counts for its own Contra-Break DMG.',
      'Confirmed by lee 2026-12-25: Auto-play: like the live kit. Skill on an enemy that is not Broken, Enhanced Basic ATK in the Standoff, Ultimate as soon as it is ready.',
    ],
  },
  baseStats: { hp: 1203.048, atk: 620.928, def: 436.59, spd: 107 },
  ultResource: { key: 'energy', label: 'Energy', cost: 115, max: 115 },

  abilities: {
    basic: {
      name: 'Skullcrush Spurs',
      text: "Deals Physical DMG equal to 100% of Boothill's ATK to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        multiHit(a, a.target, a.param('basic', 'dmg'), [0.3, 0.7], { toughness: 10 });
      },
    },
    enhancedBasic: {
      name: 'Fanning the Hammer',
      text:
        "Deals Physical DMG equal to 220% of Boothill's ATK to the enemy in the Standoff (6 hits). Cannot recover Skill Points. " +
        'Each Pocket Trickshot stack raises its Toughness reduction by 50%. If the target is Weakness Broken, also deals the Talent\'s Break DMG. ' +
        'Finality: Contra-Break: deals 220% Physical Contra-Break DMG instead.',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 30,
      sp: 0,
      toughness: { main: 20 },
      params: { dmg: basic(2.2), contraBreak: basic(2.2) },
      canUse: (ctx) => !!standoffFoe(ctx.api, ctx.self),
      run(a) {
        const { api, self } = a;
        const target = standoffFoe(api, self) ?? a.target;
        const tough = 20 * (1 + a.param('talent', 'toughPerStack') * pocketTrickshot(self));
        const dmg = a.param('enhancedBasic', 'dmg');
        const adj = api.adjacent(target); // read now: a defeated target has no neighbours any more
        for (let i = 0; i < 6; i++) {
          if (!target.alive) break;
          // Contra-Break DMG grows with the Toughness of the hit, so only that is split: together the 6 hits are 220% with all of the Toughness.
          if (inState(self)) dealContraBreak(a, target, a.param('enhancedBasic', 'contraBreak'), { label: `${NAME} Fanning the Hammer`, slot: 'enhancedBasic', toughness: tough / 6 });
          else a.hit(target, dmg / 6, { toughness: tough / 6 });
        }
        // Also when the hits Broke and defeated the target: E6 still reaches its neighbours (lee 2026-12-22).
        if (target.broken || inState(self)) talentBreak(a, target, adj);
      },
    },
    skill: {
      name: "Sizzlin' Tango",
      text:
        'Forces Boothill and one enemy into a Standoff for 2 turns (counts down at the start of his turns): his Basic ATK is Enhanced and he cannot use his Skill. ' +
        'The enemy is Taunted and takes 30% more DMG from Boothill; Boothill takes 15% more DMG from it. When the enemy is defeated or Weakness Broken, ' +
        'Boothill gains 1 Pocket Trickshot and the Standoff ends after the attack. No Energy; grants an extra turn (an Ultimate can go before it).',
      tags: [],
      target: 'singleEnemy',
      energy: 0,
      params: { vuln: skill(0.3), selfVuln: flat(0.15), turns: flat(2) },
      canUse: (ctx) => !standoffFoe(ctx.api, ctx.self),
      run(a) {
        const { api, self } = a;
        const foe = a.target.side !== self.side ? a.target : autoTargetEnemy(a);
        if (!foe) return;
        endStandoff(a);
        const e4 = a.eidolon >= 4 ? 0.12 : 0;
        const byBoothill = (q: StatQuery) => q.hit?.attacker.id === self.id;
        api.addBuff(foe, {
          id: STANDOFF_FOE, name: 'Standoff', kind: 'debuff', dispellable: false, flags: ['taunt'],
          modifiers: [{ stat: 'vulnerability', value: a.param('skill', 'vuln') + e4, when: { custom: byBoothill } }],
        }, { source: self });
        const fromFoe = (q: StatQuery) => q.hit?.attacker.id === foe.id;
        const notFoe = (q: StatQuery) => !!q.hit && q.hit.attacker.side !== self.side && q.hit.attacker.id !== foe.id;
        api.addBuff(self, {
          id: STANDOFF, name: 'Standoff', kind: 'neutral', dispellable: false, duration: a.param('skill', 'turns'), tick: 'holderTurnStart',
          modifiers: [
            { stat: 'vulnerability', value: Math.max(0, a.param('skill', 'selfVuln') - e4), when: { custom: fromFoe } },
            // A4 Above Snakes: -30% DMG taken from enemies outside the Standoff.
            ...(a.traces.a4 ? [{ stat: 'dmgReduction' as const, value: 0.3, when: { custom: notFoe } }] : []),
          ],
        }, { source: self });
        self.data[FOE_ID] = foe.id;
        // "The current turn does not end": an extra turn for the Enhanced Basic ATK. A ready Ultimate goes first.
        api.queueExtraTurn(self, { label: `${NAME} Sizzlin' Tango`, sameTurn: true });
      },
    },
    ult: {
      name: "Dust Devil's Sunset Rodeo",
      text:
        'Enters "Twilight Hunting Grounds" for 2 turns: his Break DMG +20% and all enemies have Physical Weakness. Deals Physical DMG equal to 400% of Boothill\'s ATK to one enemy ' +
        'and delays its action by 40%. Finality: Contra-Break: deals 200% Physical Contra-Break DMG instead.',
      tags: ['ult'],
      target: 'singleEnemy',
      energy: 5,
      toughness: { main: 30 },
      params: {
        dmg: ult(4),
        contraBreak: ult(2),
        breakDmg: ult(0.2),
        delay: table([0.3, 0.31, 0.32, 0.33, 0.34, 0.35, 0.3625, 0.375, 0.3875, 0.4, 0.41, 0.42, 0.43, 0.44, 0.45]),
        turns: flat(2),
      },
      run(a) {
        const { api, self } = a;
        const target = standoffFoe(api, self) ?? a.target;
        enterHuntingGrounds(a, a.param('ult', 'turns'));
        for (const part of [0.2, 0.8]) {
          if (!target.alive) break;
          if (inState(self)) dealContraBreak(a, target, a.param('ult', 'contraBreak'), { label: `${NAME} Dust Devil's Sunset Rodeo`, slot: 'ult', toughness: 30 * part });
          else a.hit(target, a.param('ult', 'dmg') * part, { toughness: 30 * part });
        }
        if (target.alive) api.delayAction(target, a.param('ult', 'delay'), self);
      },
    },
    talent: {
      name: 'Five Peas in a Pod',
      text:
        'Each Pocket Trickshot stack (up to 3) raises the Enhanced Basic ATK\'s Toughness reduction by 50%. When any enemy is defeated or Weakness Broken, gains 1. With 3 already, gains 1 ' +
        'Trickshot Nailed instead and SPD +15 until the start of his next turn (stackable). If the target is Weakness Broken while the Enhanced Basic ATK is used, deals Break DMG equal to 180% ' +
        'of his Physical Break DMG, 20% more for each Pocket Trickshot and Trickshot Nailed (Max Toughness counted: 160). The Trickshot Nailed that counted are gone after it. ' +
        'Finality: Contra-Break: this DMG also hits a target that is not Weakness Broken.',
      tags: [],
      target: 'none',
      params: { dmg: skill(1.8), perStack: skill(0.2), spd: flat(15), toughPerStack: flat(0.5), stacks: flat(3), toughCap: flat(160) },
    },
    technique: {
      name: '3-9× Smile',
      text: 'At the start of the next battle, enters the Ultimate\'s "Twilight Hunting Grounds" for 2 turns.',
      tags: [],
      target: 'none',
      params: { turns: flat(2) },
    },
  },

  traces: {
    minor: { breakEffect: 0.373, atkPct: 0.18, hpPct: 0.1 },
    a2: { name: 'Ghost Load', text: 'CRIT Rate +10% of Break Effect (up to 30%) and CRIT DMG +50% of Break Effect (up to 150%).' },
    a4: { name: 'Above Snakes', text: 'While in a Standoff, Boothill takes 30% less DMG from enemies that are not in the Standoff.' },
    a6: { name: 'Point Blank', text: 'When in a Standoff and gaining Pocket Trickshot, regenerates 10 Energy (also when already at max stacks).' },
  },

  eidolons: {
    1: { name: "Dusty Trail's Lone Star", text: 'When the battle starts, gains 3 Pocket Trickshot. Boothill\'s DMG ignores 20% of the target\'s DEF.' },
    2: {
      name: 'Milestonemonger',
      text: 'When in a Standoff and gaining Pocket Trickshot (also past the max), recovers 1 Skill Point and gains Break Effect +50% for 2 turns. Once per turn.',
    },
    3: { name: "Marble Orchard's Guard", text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    4: {
      name: 'Cold Cuts Chef',
      text: 'The enemy in the Standoff takes 12% more DMG from Boothill; the DMG Boothill takes from it is 12% lower.',
    },
    5: { name: 'Stump Speech', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    6: {
      name: "Crowbar Hotel's Raccoon",
      text: 'The Talent\'s Break DMG also deals 40% of its multiplier to the target again and 70% of its multiplier to adjacent enemies, as Break DMG.',
    },
  },

  setup(ctx) {
    const { api, self } = ctx;
    self.data[FINALITY_TRACE] = true;

    // Innate Trace.
    ctx.on('finalityChorusStart', () => { if (self.alive) setFinalityState(ctx, 'contraBreak'); });
    ctx.on('finalityChorusEnd', () => setFinalityState(ctx, undefined));

    // Twilight Hunting Grounds: Physical Weakness on every enemy while it lasts, also on those that arrive later.
    const hunting = () => self.buffs.some((b) => b.def.id === HUNTING_GROUNDS);
    const syncWeakness = () => {
      if (hunting() === !!self.data[WEAKNESS_ON]) return;
      self.data[WEAKNESS_ON] = hunting();
      for (const e of api.enemies(self)) (hunting() ? addFieldWeakness : dropFieldWeakness)(e, 'physical');
    };
    ctx.on('buffApplied', syncWeakness);
    ctx.on('buffRemoved', syncWeakness);
    ctx.on('unitSpawned', ({ unit }) => { if (unit.side !== self.side && self.data[WEAKNESS_ON]) addFieldWeakness(unit, 'physical'); });

    if (ctx.eidolon >= 1) api.addAura(self, 'boothill-rework.e1', (u) => u.id === self.id, [{ stat: 'defIgnore', value: 0.2 }]);
    if (ctx.traces.a2) {
      const ownBe = () => Math.max(0, api.getStat(self, 'breakEffect', undefined, { excludeConversion: true }));
      api.addAura(self, 'boothill-rework.a2', (u) => u.id === self.id, [
        { stat: 'critRate', value: () => Math.min(0.3, 0.1 * ownBe()), conversion: true },
        { stat: 'critDmg', value: () => Math.min(1.5, 0.5 * ownBe()), conversion: true },
      ]);
    }

    ctx.on('battleStart', () => {
      if (ctx.techniqueUsed) enterHuntingGrounds(ctx, ctx.param('technique', 'turns'));
      for (let i = 0; ctx.eidolon >= 1 && i < 3; i++) gainTrickshot(ctx, false);
    });

    // Standoff over by duration: the enemy loses it too.
    ctx.on('buffRemoved', ({ buff }) => {
      if (buff.def.id === STANDOFF && buff.holderId === self.id && self.data[FOE_ID]) endStandoff(ctx);
    });

    // Talent: any enemy Broken or defeated by anyone gives a Pocket Trickshot. With the dueled one the Standoff ends (Skill), and only that one
    // gives E2 and A6 (lee 2026-12-25).
    // Also while he is off the field (Phainon's Territory), confirmed by lee 2026-12-22.
    const e2Once = oncePerTurn(ctx, 'boothillE2');
    const atEnd = whenActionEnds(ctx);
    const inDuel = (enemy: UnitState) => enemy.id === self.data[FOE_ID] && self.buffs.some((b) => b.def.id === STANDOFF);
    const enemyDown = (enemy: UnitState, dueled: boolean) => {
      if (self.alive) gainTrickshot(ctx, dueled, e2Once);
      if (dueled) atEnd(() => { if (self.data[FOE_ID] === enemy.id) endStandoff(ctx); });
    };
    // The Standoff stays until the whole attack is over, so one attack can Break and defeat the enemy for 2 (3 with Fugue's second bar). A defeat
    // only counts at the end of the attack, so the Talent does not count its stack yet (lee 2026-12-25).
    ctx.on('weaknessBreak', ({ target }) => { if (target.side !== self.side) enemyDown(target, inDuel(target)); });
    ctx.on('unitDefeated', ({ unit }) => {
      if (unit.side === self.side) return;
      const dueled = inDuel(unit);
      atEnd(() => enemyDown(unit, dueled));
    });
  },

  policy: boothillPolicy,
};

function setNailed(ctx: KitContext, n: number): void {
  const { api, self } = ctx;
  api.removeBuff(self, NAILED);
  if (n > 0) api.addBuff(self, { id: NAILED, name: 'Trickshot Nailed', kind: 'neutral', dispellable: false, maxStacks: 999 }, { source: self, stacks: n });
}

/** +1 Pocket Trickshot, or with 3 of them +1 Trickshot Nailed and SPD (two buffs with their own ends). From the dueled enemy also A6 Energy and E2 (once per turn). */
function gainTrickshot(ctx: KitContext, inStandoff: boolean, e2Once?: () => boolean): void {
  const { api, self } = ctx;
  if (pocketTrickshot(self) < ctx.param('talent', 'stacks')) {
    api.addBuff(self, { id: TRICKSHOT, name: 'Pocket Trickshot', kind: 'neutral', dispellable: false, maxStacks: ctx.param('talent', 'stacks') }, { source: self });
  } else {
    setNailed(ctx, trickshotNailed(self) + 1);
    api.addBuff(self, {
      id: NAILED_SPD, name: 'Trickshot Nailed (SPD)', kind: 'buff', duration: 1, tick: 'holderTurnStart', maxStacks: 999,
      modifiers: [{ stat: 'spdFlat', value: ctx.param('talent', 'spd') }],
    }, { source: self });
  }
  if (!inStandoff) return;
  if (ctx.traces.a6) api.gainEnergy(self, 10);
  if (ctx.eidolon >= 2 && e2Once?.()) {
    api.gainSP(1, self);
    api.addBuff(self, { id: E2_BE, name: 'Milestonemonger', kind: 'buff', duration: 2, modifiers: [{ stat: 'breakEffect', value: 0.5 }] }, { source: self });
  }
}

/**
 * Talent: Physical Break DMG on the target, in 3 parts (20/20/60). In Finality: Contra-Break the engine turns it into Contra-Break DMG. E6: +40% on it, 70% on adjacent enemies.
 * If the target is already defeated its own parts are skipped (they would only be overkill), the adjacent ones are not.
 */
function talentBreak(ctx: KitContext, target: UnitState, adjacent: UnitState[]): void {
  const { api, self } = ctx;
  const nailed = trickshotNailed(self);
  const mult = ctx.param('talent', 'dmg') + ctx.param('talent', 'perStack') * (pocketTrickshot(self) + nailed);
  const cap = ctx.param('talent', 'toughCap');
  let dealt = false;
  const hit = (t: UnitState, m: number, label: string) => {
    dealt = true;
    api.dealDamage({ source: self, target: t, label, slot: 'talent', tags: ['break'], element: 'physical', scaling: 'atk', multiplier: m, maxToughnessCap: cap });
  };
  for (const part of [0.2, 0.2, 0.6]) {
    if (!target.alive) break;
    hit(target, mult * part, `${NAME} Five Peas in a Pod`);
  }
  if (ctx.eidolon >= 6) {
    if (target.alive) hit(target, mult * 0.4, `${NAME} Crowbar Hotel's Raccoon`);
    for (const adj of adjacent) if (adj.alive) hit(adj, mult * 0.7, `${NAME} Crowbar Hotel's Raccoon`);
  }
  // Only the ones that counted: this DMG can defeat enemies and so give new ones.
  if (dealt) setNailed(ctx, trickshotNailed(self) - nailed);
}
