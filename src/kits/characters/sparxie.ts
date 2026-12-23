/**
 * Sparxie — 5★ Elation, Fire. Archetype: Skill Point hungry main DPS. Her Skill starts a livestream in which she spends Skill Points on
 * "Engagement Farming"; each one makes her Enhanced Basic ATK stronger. 4.0. No rework and no EX Eidolon (nanoka 4.7 live =
 * 4.7.55 beta).
 *
 * Shows:
 *  - A Skill that "is not considered as using a Skill" (`notCounted`) and does not end the turn (`endsTurn: false`).
 *  - Paying with a second currency that counts as Skill Points: Thrill (`api.countAsSpSpent`).
 *  - A gift pool with pity inside an ability (`farm`).
 *  - ATK hits and Elation DMG in the same attack: the Elation part uses her Certified Banger, the Elation Skill the team's Punchline.
 */
import { basic, flat, skill, ult } from '../../core/scaling';
import type { AbilityContext, CharacterKit, KitContext, RotationPolicy, UnitState } from '../../core/types';
import { byAscension, certifiedBanger, dealElation, elationCharacters, elationSkillPunchline } from '../elation';
import { isTeamUnit, pickRandom } from '../helpers';
import { rolls, totalWithoutConversions } from '../runtime';

const NAME = 'Sparxie';
/** Buff ids */
export const LIVESTREAM = 'sparxie.livestream';
export const E2_CRIT_DMG = 'sparxie.e2';
export const E4_ELATION = 'sparxie.e4';
/** self.resources key */
export const THRILL = 'thrill';
/** self.data keys: Engagement Farmings of this livestream, and those since the last "Straight Fire" (kept between livestreams). */
export const FARMED = 'sparxieFarmed';
const MISSES = 'sparxieMisses';
const HAD_STRAIGHT_FIRE = 'sparxieHadStraightFire';

/**
 * The gifts of one livestream are drawn from a pool without putting them back: 3 "Straight Fires" and 25 "Unreal Bangers"
 * (lee 2026-12-23, datamined; 28 is also in nanoka's Skill numbers). So the chance starts at 3 / 28 and changes with every draw.
 */
export const GIFT_POOL = 28;
export const STRAIGHT_FIRES_IN_POOL = 3;
/** "Straight Fire" comes at the latest with this many uses: the first one of the battle, and every later one (wiki). */
const FIRST_PITY = 3;
const PITY = 7;

const thrill = (u: UnitState): number => u.resources[THRILL] ?? 0;
const canPay = (ctx: Pick<KitContext, 'api' | 'self'>): boolean => thrill(ctx.self) >= 1 || ctx.api.sp >= 1;
const isLive = (ctx: Pick<KitContext, 'api' | 'self'>): boolean => !!ctx.api.getBuff(ctx.self, LIVESTREAM);

function gainThrill(ctx: KitContext, n: number): void {
  ctx.self.resources[THRILL] = thrill(ctx.self) + n;
}

/** Pay 1 Skill Point, with Thrill first. */
function pay(ctx: KitContext): void {
  const { api, self } = ctx;
  if (thrill(self) < 1) return api.gainSP(-1, self);
  self.resources[THRILL] = thrill(self) - 1;
  if (ctx.eidolon >= 2) {
    api.addBuff(self, { id: E2_CRIT_DMG, name: '#AudienceKnows', kind: 'buff', duration: 2, maxStacks: 4, modifiers: [{ stat: 'critDmg', value: 0.1 }] }, { source: self });
  }
  api.countAsSpSpent(self, 1);
}

/** One Engagement Farming (already paid). `straightFires` = those of this livestream so far. Returns true for "Straight Fire", false for "Unreal Banger". */
function farm(ctx: KitContext, straightFires: number): boolean {
  const { api, self } = ctx;
  const drawn = Number(self.data[FARMED] ?? 0);
  self.data[FARMED] = drawn + 1;
  const misses = Number(self.data[MISSES] ?? 0);
  const pity = self.data[HAD_STRAIGHT_FIRE] ? PITY : FIRST_PITY;
  const left = STRAIGHT_FIRES_IN_POOL - straightFires;
  const straight = left > 0 && (misses >= pity - 1 || rolls(ctx, left / (GIFT_POOL - drawn)));
  if (straight) {
    self.data[MISSES] = 0;
    self.data[HAD_STRAIGHT_FIRE] = true;
    // Faces of Elation ★ Hat Trick (4.7): 1 more for every 10 Party Trick she holds.
    const more = Math.min(byAscension(api, self, 8, 12), Math.floor(certifiedBanger(self) / 10 + 1e-9));
    api.gainPunchline(ctx.param('skill', 'firePunchline') + more, self);
    api.gainSP(ctx.param('skill', 'fireSp'), self);
  } else {
    self.data[MISSES] = misses + 1;
    api.gainPunchline(ctx.param('skill', 'bangerPunchline'), self);
  }
  return straight;
}

/**
 * Auto-play: go on farming? Now: as long as she can pay. To keep Skill Points for teammates, ask for more here, e.g.
 * `thrill(ctx.self) >= 1 || ctx.api.sp >= 3`.
 */
const farmsOn = (ctx: KitContext): boolean => canPay(ctx);

/** A2: +5% Elation for every full 100 ATK above 2000, at most 80%. */
function elationFromAtk(ctx: KitContext): number {
  const over = totalWithoutConversions(ctx.api, ctx.self, 'atk') - 2000;
  return Math.min(0.8, 0.05 * Math.max(0, Math.floor(over / 100 + 1e-9)));
}

/** Livestream whenever she can pay for it, then the Enhanced Basic ATK. */
const sparxiePolicy: RotationPolicy = {
  chooseAction: (ctx) => ({ slot: isLive(ctx) ? 'enhancedBasic' : canPay(ctx) ? 'skill' : 'basic' }),
  wantsUlt: () => true,
};

const hitFrom = (a: AbilityContext, label: string, punchline: () => number) => (target: UnitState, multiplier: number, toughness = 0) =>
  dealElation(a, target, multiplier, { label: `${NAME} ${label}`, punchline: punchline(), toughness });

export const sparxie: CharacterKit = {
  id: 'sparxie',
  name: NAME,
  rarity: 5,
  signatureLightCone: 'dazzled-by-a-flowery-world',
  path: 'elation',
  element: 'fire',
  participantId: 144,
  meta: {
    gameVersion: '4.7',
    releasedIn: '4.0',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1501',
      'https://static.nanoka.cc/hsr/4.7/en/character/1501.json',
      'https://honkai-star-rail.fandom.com/wiki/Sparxie',
      'https://honkai-star-rail.fandom.com/wiki/Engagement_Farming',
      'https://honkai-star-rail.fandom.com/wiki/Aha_Instant',
      'https://honkai-star-rail.fandom.com/wiki/Elation_DMG',
      'https://www.prydwen.gg/star-rail/characters/sparxie',
    ],
    notes: [
      'No rework ("enhanced") kit and no EX Eidolon on nanoka; 4.7 live and the 4.7.55 beta have the same numbers.',
      'Energy (nanoka sp_base): Basic 20, Enhanced Basic 40, Ultimate 5, Elation Skill 5. The Skill and Engagement Farming give none. Max Energy 160.',
      'Toughness: Basic 10, Enhanced Basic 10 / 5, Ultimate 20 to all, Elation Skill 6.67 to all and 1.67 per bounce, each extra Talent instance 5.',
      'Skill Points (nanoka): starting the livestream costs 1 and already includes one Engagement Farming, every further one costs 1. The Enhanced Basic ATK recovers 1 (nanoka bp_add, confirmed by lee 2026-12-23).',
      'Straight Fire (wiki): at most 3 per livestream; it comes at the latest with the 3rd Engagement Farming of the battle, later with the 7th since the last one, counted across livestreams.',
      'Participant ID 144 (wiki): she goes after Yao Guang (116) in an Aha Instant.',
      'A2 (wiki): ATK that a teammate converts from another stat (Robin\'s Concerto) does not count for the Elation.',
      'Technique: nanoka lists 0 Toughness for it, so it is not an attack Technique here (someone else can still start the fight).',
      'Her Innate Trace "Faces of Elation ★ Hat Trick" works while Aeon ★ Aha (4.7) holds "Faces of Elation", with higher numbers from Aeon ★ Aha\'s E2 on.',
      'Confirmed by lee 2026-12-23: Engagement Farming draws from a pool of 28 gifts (3 "Straight Fire", 25 "Unreal Banger") without putting them back: 3/28 = 10.7% at first.',
      'Confirmed by lee 2026-12-23: Engagement Farming: once the 3 "Straight Fires" of a livestream are used up, the rest are "Unreal Bangers" and still count toward pity.',
      'Confirmed by lee 2026-12-23: The whole livestream plays as one timeline entry: nothing can cut in between two Engagement Farmings or before the Enhanced Basic ATK. An Ultimate that is ready waits for the end of the turn.',
      'Confirmed by lee 2026-12-23: Thrill: used up before Skill Points, never expires and has no maximum. It counts as consuming Skill Points for every effect that looks for it (Sparkle\'s Talent and Traces, Tengoku@Livestream, her light cone).',
      'Confirmed by lee 2026-12-23: Enhanced Basic ATK: the Engagement Farming bonus is added to its multiplier (100% + 20% each, adjacent 50% + 10% each).',
      'Confirmed by lee 2026-12-23: Talent: with Certified Banger the Elation DMG comes after the ATK hits of the Enhanced Basic ATK and Ultimate, in the same attack. The extra instances go to random enemies among those the attack hit that are still alive.',
      'Confirmed by lee 2026-12-23: Talent: this Elation DMG is only Elation DMG, not Basic ATK or Ultimate DMG.',
      'Confirmed by lee 2026-12-23: Ultimate: Punchline, Thrill and E4 come first, so its damage already profits.',
      'Confirmed by lee 2026-12-23: Ultimate: (0.6 x Elation + 50%) uses her live Elation with all buffs.',
      'Confirmed by lee 2026-12-23: Elation Skill: the Punchline is read again for every hit, so Punchline gained in between counts.',
      'Confirmed by lee 2026-12-23: A2: full steps of 100 ATK count (2,199 ATK = 1 step).',
      'Confirmed by lee 2026-12-23: A4: characters of the Elation Path on the team, Sparxie included.',
      'Confirmed by lee 2026-12-23: A6 and E1: "Punchline owned" is the team\'s Punchline at that moment, also during an extra turn of Aha with a fixed amount. They reach memosprites.',
      'Confirmed by lee 2026-12-23: E1 and E2: after every Aha Instant, extra turns of Aha included. E1\'s 5 Punchline come after the reset. E2\'s extra turn joins the back of the action queue.',
      'Confirmed by lee 2026-12-23: E2: one CRIT DMG stack per Thrill; a new stack restarts the 2 turns.',
      'Confirmed by lee 2026-12-23: E6: extra bounces = the Punchline taken into account when the Elation Skill starts (the fixed 20 or 40 in an extra turn of Aha).',
      'Confirmed by lee 2026-12-23: Technique on: 50% ATK Fire DMG to all enemies and 2 Skill Points at the start of the battle, no Toughness.',
      'Confirmed by lee 2026-12-23: Auto-play: livestream whenever she has a Skill Point or Thrill, and farm until both are gone (at most 20), so she takes every Skill Point. Ultimate as soon as it is ready.',
      'Confirmed by lee 2026-12-23: Engagement Farming: every livestream starts with a full pool. A "Straight Fire" from pity is taken out of the pool too and resets the pity; with all 3 gone, pity gives an "Unreal Banger".',
      'Confirmed by lee 2026-12-23: Faces of Elation ★ Hat Trick: +50% of the original for every hit of her Elation Skill. The DEF ignore is for all DMG of all allies, memosprites too.',
      'Confirmed by lee 2026-12-23: Faces of Elation ★ Hat Trick: full steps of 10 Party Trick, those Sparxie herself holds when the "Straight Fire" comes.',
    ],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 1047.816, atk: 640.332, def: 460.845, spd: 107 },
  ultResource: { key: 'energy', label: 'Energy', cost: 160, max: 160 },

  abilities: {
    basic: {
      name: 'Cat Got Your Flametongue?',
      text: "Deals Fire DMG equal to 100% of Sparxie's ATK to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1) },
      run(a) {
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10 });
      },
    },
    skill: {
      name: "Boom! Sparxicle's Poppin'",
      text:
        'Starts a livestream: Basic ATK becomes "Bloom! Winner Takes All", and "Engagement Farming" triggers once. It can be repeated for 1 Skill Point each, up to 20 in total. Each one raises the multiplier of "Bloom! Winner Takes All" by 20% ' +
        '(adjacent targets 10%) and gives a random gift: "Straight Fire" (2 Punchline and 2 Skill Points) or "Unreal Banger" (1 Punchline). Not considered as using a Skill.',
      tags: [],
      target: 'self',
      // Paid in `run`, because Thrill may pay instead.
      sp: 0,
      energy: 0,
      params: { max: flat(20), main: skill(0.2), adjacent: skill(0.1), firePunchline: flat(2), fireSp: flat(2), bangerPunchline: flat(1) },
      endsTurn: false,
      notCounted: true,
      canUse: (ctx) => canPay(ctx) && !isLive(ctx),
      run(a) {
        const { api, self } = a;
        api.addBuff(self, { id: LIVESTREAM, name: 'Livestream', kind: 'buff', dispellable: false }, { source: self });
        self.data[FARMED] = 0;
        let straightFires = 0;
        for (let i = 0; i < a.param('skill', 'max') && (i === 0 || farmsOn(a)); i++) {
          pay(a);
          if (farm(a, straightFires)) straightFires++;
        }
        api.note(self, `Engagement Farming x${Number(self.data[FARMED])} (${straightFires} Straight Fire)`);
      },
    },
    enhancedBasic: {
      name: 'Bloom! Winner Takes All',
      text: "Ends the livestream. Deals Fire DMG equal to 100% of Sparxie's ATK to one designated enemy and 50% to adjacent targets. Recovers 1 Skill Point and regenerates 40 Energy.",
      tags: ['basic'],
      target: 'blast',
      sp: 1,
      energy: 40,
      spentSpBefore: (ctx) => Number(ctx.self.data[FARMED] ?? 0) > 0,
      toughness: { main: 10, adjacent: 5 },
      params: { dmg: basic(1), adj: basic(0.5) },
      canUse: isLive,
      run(a) {
        const { api, self } = a;
        const farmed = Number(self.data[FARMED] ?? 0);
        self.data[FARMED] = 0;
        api.removeBuff(self, LIVESTREAM);
        const adjacent = api.adjacent(a.target);
        const struck = [a.target, ...adjacent];
        a.hit(a.target, a.param('enhancedBasic', 'dmg') + farmed * a.param('skill', 'main'), { toughness: 10 });
        for (const t of adjacent) a.hit(t, a.param('enhancedBasic', 'adj') + farmed * a.param('skill', 'adjacent'), { toughness: 5 });
        if (certifiedBanger(self) <= 0) return;
        const elation = hitFrom(a, 'Sleight of Sparx Hand', () => certifiedBanger(self));
        for (const t of struck) if (t.alive) elation(t, a.param('talent', t === a.target ? 'main' : 'adjacent'));
        for (let i = 0; i < farmed; i++) {
          const target = pickRandom(api, struck.filter((t) => t.alive));
          if (!target) break;
          elation(target, a.param('talent', 'extra'), 5);
        }
      },
    },
    ult: {
      name: "Party's Wildin' and Camera's Rollin'",
      text: "The team gains 2 Punchline. Deals Fire DMG equal to (0.6 x Elation + 50%) of Sparxie's ATK to all enemies.",
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: { dmg: ult(0.5), perElation: flat(0.6), punchline: flat(2) },
      run(a) {
        const { api, self } = a;
        api.gainPunchline(a.param('ult', 'punchline') + (a.eidolon >= 4 ? 5 : 0), self);
        if (a.traces.a4) {
          const tier = Math.min(3, elationCharacters(api, self).length) - 1;
          api.gainPunchline([2, 4, 8][tier] ?? 0, self);
          gainThrill(a, [1, 1, 4][tier] ?? 0);
        }
        if (a.eidolon >= 4) {
          api.addBuff(self, { id: E4_ELATION, name: '#LockedIn #FaceCard', kind: 'buff', duration: 3, modifiers: [{ stat: 'elation', value: 0.36 }] }, { source: self });
        }
        const foes = api.enemies(self);
        const multiplier = a.param('ult', 'perElation') * api.getStat(self, 'elation') + a.param('ult', 'dmg');
        for (const t of foes) a.hit(t, multiplier, { toughness: 20 });
        if (certifiedBanger(self) <= 0) return;
        const elation = hitFrom(a, 'Sleight of Sparx Hand', () => certifiedBanger(self));
        for (const t of foes) if (t.alive) elation(t, a.param('talent', 'ult'));
      },
    },
    talent: {
      name: 'Sleight of Sparx Hand',
      text:
        'While Sparxie holds "Certified Banger": the Enhanced Basic ATK also deals 40% Fire Elation DMG to the main target and 20% to adjacent ones, plus 1 instance of 20% to a random target hit for every "Engagement Farming". ' +
        'The Ultimate also deals 48% Fire Elation DMG to all enemies.',
      tags: ['elation'],
      target: 'none',
      toughness: { main: 5 },
      params: { main: skill(0.4), adjacent: skill(0.2), extra: skill(0.2), ult: skill(0.48) },
    },
    elationSkill: {
      name: 'Signal Overflow: The Great Encore!',
      text: 'Deals 50% Fire Elation DMG to all enemies, then 20 instances of 25% Fire Elation DMG to random enemies. Gains 2 "Thrill", which can pay for Skill Points.',
      tags: ['elation'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20 / 3, all: 20 / 3 },
      params: { dmg: skill(0.5), bounce: skill(0.25), hits: flat(20), thrill: flat(2) },
      run(a) {
        const { api, self } = a;
        const ascended = 1 + byAscension(api, self, 0.5, 1.2);
        const hit = (target: UnitState, multiplier: number, toughness: number) =>
          dealElation(a, target, multiplier * ascended, { label: `${NAME} Signal Overflow: The Great Encore!`, slot: 'elationSkill', punchline: elationSkillPunchline(api), toughness });
        const bounces = a.param('elationSkill', 'hits') + (a.eidolon >= 6 ? Math.min(40, elationSkillPunchline(api)) : 0);
        for (const e of api.enemies(self)) hit(e, a.param('elationSkill', 'dmg'), 20 / 3);
        for (let i = 0; i < bounces; i++) {
          const target = pickRandom(api, api.enemies(self));
          if (!target) break;
          hit(target, a.param('elationSkill', 'bounce'), 5 / 3);
        }
        gainThrill(a, a.param('elationSkill', 'thrill'));
      },
    },
    technique: {
      name: 'Content Monetization',
      text: "After entering combat, deals Fire DMG equal to 50% of Sparxie's ATK to all enemies and recovers 2 Skill Points.",
      tags: ['technique'],
      target: 'allEnemies',
      params: { dmg: flat(0.5), sp: flat(2) },
    },
  },

  traces: {
    minor: { elation: 0.28, critRate: 0.12, critDmg: 0.133 },
    a2: { name: 'Sweet! Punchline Signing', text: "For every 100 of Sparxie's ATK above 2000, her Elation +5%, up to +80%." },
    a4: { name: 'Dazzling! Persona Kaleidoscope', text: 'With 1 / 2 / 3 or more Elation characters on the team, the Ultimate gives 2 / 4 / 8 more Punchline and 1 / 1 / 4 "Thrill".' },
    a6: { name: 'Frenzy! Palette of Truth and Lies', text: "For every 1 Punchline the team owns, all allies' CRIT DMG +8%, up to +80%." },
  },

  eidolons: {
    1: { name: '#GoingViral #WhoIsShe', text: "When Aha Instant ends, the team gains 5 Punchline. For every 1 Punchline owned, all allies' All-Type RES PEN +1.5%, up to +15%." },
    2: { name: '#AudienceKnows', text: 'When Aha Instant ends, Sparxie gains 1 extra turn and 2 "Thrill". Every "Thrill" consumed gives her CRIT DMG +10% for 2 turns, up to 4 stacks.' },
    3: { name: '#LinkUp #HeartSkip', text: 'Skill +2, Basic ATK +1, Elation Skill +1.', levelBoosts: { skill: 2, basic: 1, elationSkill: 1 } },
    4: { name: '#LockedIn #FaceCard', text: 'The Ultimate gives 5 more Punchline and her Elation +36% for 3 turns.' },
    5: { name: '#HealingTheWorld #GoodVibesOnly', text: 'Ultimate +2, Talent +2, Elation Skill +1.', levelBoosts: { ult: 2, talent: 2, elationSkill: 1 } },
    6: { name: '#BuiltDifferent #GoingExtinct', text: 'All-Type RES PEN +20%. The Elation Skill deals 1 more instance for every 1 Punchline taken into account, up to 40.' },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const me = (u: UnitState) => u.id === self.id;
    const team = (u: UnitState) => u.side === self.side && isTeamUnit(u);
    self.resources[THRILL] = 0;

    if (ctx.traces.a2) api.addAura(self, 'sparxie.a2', me, [{ stat: 'elation', value: () => elationFromAtk(ctx) }]);
    if (ctx.traces.a6) api.addAura(self, 'sparxie.a6', team, [{ stat: 'critDmg', value: () => Math.min(0.8, 0.08 * api.punchline) }]);
    api.addAura(self, 'sparxie.faces', team, [{ stat: 'defIgnore', value: () => byAscension(api, self, 0.15, 0.2) }]);
    if (ctx.eidolon >= 1) api.addAura(self, 'sparxie.e1', team, [{ stat: 'resPen', value: () => Math.min(0.15, 0.015 * api.punchline) }]);
    if (ctx.eidolon >= 6) api.addAura(self, 'sparxie.e6', me, [{ stat: 'resPen', value: 0.2 }]);

    ctx.on('ahaInstantEnd', () => {
      if (ctx.eidolon >= 1) api.gainPunchline(5, self);
      if (ctx.eidolon >= 2) {
        gainThrill(ctx, 2);
        api.queueExtraTurn(self, { label: '#AudienceKnows' });
      }
    });

    ctx.on('battleStart', () => {
      if (!ctx.techniqueUsed) return;
      for (const target of api.enemies(self)) {
        api.dealDamage({ source: self, target, label: `${NAME} Content Monetization`, tags: ['technique'], element: 'fire', scaling: 'atk', multiplier: ctx.param('technique', 'dmg') });
      }
      api.gainSP(ctx.param('technique', 'sp'), self);
    });
  },

  policy: sparxiePolicy,
};
