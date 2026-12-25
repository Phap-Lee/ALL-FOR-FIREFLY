/**
 * Silver Wolf LV.999 — 5★ Elation, Imaginary. Archetype: hypercarry of the Elation Path. She has no Energy: every Punchline the team
 * gains is also "Hidden MMR", which raises her CRIT and pays for her Ultimate. In "Godmode Player" she plays three huge Enhanced Basic
 * ATKs while the team's Skill Points open "Top Loot Boxes". 4.2. No rework and no EX Eidolon (nanoka 4.7 live = 4.7.55 beta).
 *
 * Shows (4.2 engine additions, see docs/ENGINE.md 5za):
 *  - An Ultimate paid with another resource than Energy, which the team fills (`punchlineChanged`).
 *  - A stat that turns into another one when it is full: CRIT Rate past 100% becomes CRIT DMG (`critSplit`).
 *  - An attack that stops when the field is empty and goes on in an extra turn (`playStage`).
 *  - Damage that is no attack: the Loot Boxes (`notAnAttack` hits in a queued action).
 */
import { basic, flat, skill } from '../../core/scaling';
import type { AbilityContext, CharacterKit, KitContext, RotationPolicy, UnitState } from '../../core/types';
import { ELEMENTS } from '../../core/types';
import { ascension, byAscension, certifiedBanger, dealElation, elationSkillPunchline, isCertifiedBanger } from '../elation';
import { extendBuffs, pickRandom } from '../helpers';
import { rolls, totalWithoutConversions } from '../runtime';
import { implantWeaknesses, trackImplants } from '../weakness';

const NAME = 'Silver Wolf LV.999';
const STAGE = `${NAME} Bonus Stage: αWolf Instant`;
export const LOOT_BOX = `${NAME} Top Loot Box`;
/** Buff ids */
export const GODMODE = 'silverwolf-lv999.godmode';
export const ABSOLUTE_WEAKNESS = 'silverwolf-lv999.absoluteWeakness';
/** self.resources key */
export const MMR = 'hiddenMmr';
/** self.data keys */
export const USES = 'sw999Uses';
export const BOX_CHANCE = 'sw999BoxChance';
const EXTRA_USES = 'sw999ExtraUses';
const PROGRESS = 'sw999Progress';
const EXTENDED = 'sw999Extended';
const ON_STAGE = 'sw999OnStage';

/** The 100 bounces come in sets of 34 + 34 + 32 (wiki). A Top Loot Box opens after each set. */
const SET_ENDS = [34, 68, 100] as const;
/** Bounces and Loot Boxes already done of a "Bonus Stage" that stopped because the field was empty. */
interface Progress {
  bounces: number;
  boxes: number;
}

export const isGodmode = (ctx: Pick<KitContext, 'api' | 'self'>): boolean => !!ctx.api.getBuff(ctx.self, GODMODE);
export const hiddenMmr = (u: UnitState): number => u.resources[MMR] ?? 0;
const counter = (u: UnitState, key: string): number => Number(u.data[key] ?? 0);

/** Every way of gaining Hidden MMR goes through here. E2: each 120 points of this Godmode give an extra turn and one more use. */
function gainMmr(ctx: KitContext, amount: number): void {
  ctx.api.gainResource(ctx.self, MMR, amount);
  checkExtraUse(ctx);
}

function checkExtraUse(ctx: KitContext): void {
  const { api, self } = ctx;
  if (ctx.eidolon < 2 || !isGodmode(ctx)) return;
  // Hidden MMR only goes up in Godmode, so the amount held is the initial amount plus everything gained since.
  while (counter(self, EXTRA_USES) < Math.floor(hiddenMmr(self) / 120 + 1e-9)) {
    self.data[EXTRA_USES] = counter(self, EXTRA_USES) + 1;
    self.data[USES] = counter(self, USES) + 1;
    api.queueExtraTurn(self, { label: "It's a Feature, Not a Bug" });
  }
}

/** Her CRIT from Hidden MMR: points go into CRIT Rate until it is 100%, the rest into CRIT DMG. `rate` = her CRIT Rate without them. */
export function critSplit(mmr: number, rate: number, perRate: number, perDmg: number): { critRate: number; critDmg: number } {
  const forRate = Math.min(mmr, Math.max(0, 1 - rate) / perRate);
  return { critRate: forRate * perRate, critDmg: (mmr - forRate) * perDmg };
}

/** A2: +50% Elation at 160 SPD, +2% for every SPD above it (at most 100 points). */
function elationFromSpd(ctx: KitContext): number {
  const spd = totalWithoutConversions(ctx.api, ctx.self, 'spd');
  if (spd < 160 - 1e-9) return 0;
  return 0.5 + 0.02 * Math.min(100, Math.floor(spd - 160 + 1e-9));
}

type Gift = 'sword' | 'eggs' | 'bean';
/**
 * Weights of the three Loot Box effects. The game says only that the Eggsplosion gets likelier with few Skill Points and the Munch Bean
 * with little Hidden MMR; no numbers are published. Here each of those two weighs 2 at empty, 1 at half and 0 at full, the Sword always
 * 1. Change the numbers here if they get known.
 */
export function giftWeights(sp: number, maxSp: number, mmr: number, maxMmr: number): Record<Gift, number> {
  return { sword: 1, eggs: 2 * (1 - Math.min(1, sp / maxSp)), bean: 2 * (1 - Math.min(1, mmr / maxMmr)) };
}

function drawGift(ctx: KitContext): Gift {
  const w = giftWeights(ctx.api.sp, ctx.api.maxSp, hiddenMmr(ctx.self), MAX_MMR);
  let roll = ctx.api.rng() * (w.sword + w.eggs + w.bean);
  for (const gift of ['eggs', 'bean'] as const) {
    if (roll < w[gift]) return gift;
    roll -= w[gift];
  }
  return 'sword';
}

const MAX_MMR = 300;

/** Open one Top Loot Box: Elation DMG split over all enemies, then one of the three effects. Not an attack. */
function openLootBox(ctx: KitContext, punchline: number): void {
  const { api, self } = ctx;
  const foes = api.enemies(self);
  if (foes.length === 0) return;
  const gift = drawGift(ctx);
  // Wiki: during the Enhanced Basic ATK the Big Flipping Sword's box lands in 5 hits of 20%.
  const hits = gift === 'sword' && self.data[ON_STAGE] ? 5 : 1;
  let dealt = 0;
  for (let i = 0; i < hits; i++) {
    for (const t of foes) {
      if (!t.alive) continue;
      dealt += dealElation(ctx, t, ctx.param('ult', 'box') / foes.length / hits, { label: LOOT_BOX, punchline, toughness: 10 / foes.length / hits, notAnAttack: true }).damage;
    }
  }
  if (gift === 'eggs') api.gainSP(ctx.param('ult', 'boxSp'), self);
  else if (gift === 'bean') api.gainPunchline(ctx.param('ult', 'boxPunchline'), self);
  else {
    const top = api.enemies(self).reduce<UnitState | undefined>((best, e) => (!best || e.hp > best.hp ? e : best), undefined);
    if (top) {
      api.dealDamage({ source: self, target: top, label: `${NAME} Big Flipping Sword (True DMG)`, tags: ['trueDmg'], element: 'imaginary', scaling: 'atk', multiplier: 0, fixedDamage: ctx.param('ult', 'boxTrue') * dealt, notAnAttack: true });
    }
  }
}

/** A Loot Box after the current action. It waits in the queue while no enemy is on the field. */
function queueLootBox(ctx: KitContext, punchline: () => number): void {
  // `kind` and `slot`: shown as Elation DMG on the timeline, because it is no Follow-Up ATK.
  ctx.api.queueFollowUp(ctx.self, { label: LOOT_BOX, slot: 'elationSkill', kind: 'ahaInstant', run: () => openLootBox(ctx, punchline()) });
}

/** The Enhanced Basic ATK from where it stopped. False = the field is empty and it has to go on later. */
function playStage(a: AbilityContext, done: Progress): boolean {
  const { api, self } = a;
  const bounces = SET_ENDS[2];
  const hit = (target: UnitState, multiplier: number, toughness: number) => {
    const punchline = certifiedBanger(self);
    if (punchline > 0) dealElation(a, target, multiplier, { label: STAGE, slot: 'enhancedBasic', punchline, toughness });
    else a.hit(target, multiplier, { toughness });
  };
  for (;;) {
    const foes = api.enemies(self);
    if (foes.length === 0) return false;
    const setEnd = SET_ENDS[done.boxes];
    if (setEnd === undefined) break;
    if (done.bounces >= setEnd) {
      done.boxes++;
      openLootBox(a, certifiedBanger(self));
    } else {
      done.bounces++;
      hit(pickRandom(api, foes)!, a.param('enhancedBasic', 'dmg') / bounces, 10 / bounces);
    }
  }
  const foes = api.enemies(self);
  for (const t of foes) hit(t, a.param('enhancedBasic', 'final') / foes.length, 10 / foes.length);
  return true;
}

function enterGodmode(ctx: KitContext): void {
  const { api, self } = ctx;
  api.addBuff(self, { id: GODMODE, name: 'Godmode Player', kind: 'buff', dispellable: false }, { source: self });
  Object.assign(self.data, { [USES]: ctx.param('talent', 'uses'), [EXTRA_USES]: 0, [BOX_CHANCE]: 1 });
  api.advanceAction(self, 1, self);
  if (ctx.eidolon >= 2) extendBuffs(self);
  if (ctx.traces.a6) gainMmr(ctx, 20);
  else checkExtraUse(ctx);
}

function leaveGodmode(ctx: KitContext): void {
  const { api, self } = ctx;
  api.removeBuff(self, GODMODE);
  self.resources[MMR] = ctx.eidolon >= 1 ? 0.2 * hiddenMmr(self) : 0;
  api.note(self, 'Leaves Godmode Player');
}

/** Godmode: the Enhanced Basic ATK. Otherwise the Skill (5 Punchline = 5 Hidden MMR) whenever there is a Skill Point. */
const silverWolfPolicy: RotationPolicy = {
  chooseAction: (ctx) => ({ slot: isGodmode(ctx) ? 'enhancedBasic' : ctx.api.sp > 0 ? 'skill' : 'basic' }),
  wantsUlt: () => true,
};

export const silverWolfLv999: CharacterKit = {
  id: 'silverwolf-lv999',
  name: NAME,
  rarity: 5,
  signatureLightCone: 'welcome-to-the-cosmic-city',
  path: 'elation',
  element: 'imaginary',
  participantId: 999,
  meta: {
    gameVersion: '4.7',
    releasedIn: '4.2',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1506',
      'https://static.nanoka.cc/hsr/4.7/en/character/1506.json',
      'https://honkai-star-rail.fandom.com/wiki/Silver_Wolf_LV.999',
      'https://honkai-star-rail.fandom.com/wiki/Bonus_Stage:_αWolf_Instant',
      'https://honkai-star-rail.fandom.com/wiki/Aha_Instant',
      'https://www.hoyolab.com/article/44742449',
    ],
    notes: [
      'No rework ("enhanced") kit and no EX Eidolon on nanoka; 4.7 live and the 4.7.55 beta have the same numbers.',
      'She does not use Energy (wiki), so no ability gives her any.',
      'Toughness: Basic 10, Skill 10 to all, Enhanced Basic 0.1 per bounce and 10 split over all with the Final Hit, Top Loot Box 10 split over all, "Honkai-DMG Demo" 10 per hit.',
      'Hit split (wiki): the 100 bounces come as 34 + 34 + 32, with a Top Loot Box after each set. A box with the Big Flipping Sword lands in 5 x 20% during the Enhanced Basic ATK.',
      'Enhanced Basic ATK (wiki): if every enemy dies during it, the rest waits until new enemies arrive.',
      'Participant ID 999 (wiki): she goes last in an Aha Instant.',
      'Her Innate Trace "Faces of Elation ★ Holographic Mirage" works while Aeon ★ Aha (4.7) holds "Faces of Elation", with higher numbers from Aeon ★ Aha\'s E2 on.',
      'Her immunity to Crowd Control does nothing here, because enemies in the sim use none. Same for her "McAwolfee 999" extra.',
      'Confirmed by lee 2026-12-23: Ultimate: it uses up 60 Hidden MMR. nanoka only says "can activate Ultimate after reaching 60"; the HoYoLAB in-depth guide says entering clears 60, of which A6 gives 20 back (40 net, 20 with her light cone).',
      'Confirmed by lee 2026-12-23: Hidden MMR: every Punchline gained counts, whoever gives it: the 1 per Elation character at the start of the battle and after every Aha Instant too.',
      'Confirmed by lee 2026-12-23: Hidden MMR and CRIT: the split between CRIT Rate and CRIT DMG is worked out live. CRIT Rate that only counts against certain targets or kinds of hits does not change it.',
      'Confirmed by lee 2026-12-23: Top Loot Box odds: the game publishes no numbers. The Sword always weighs 1; Eggsplosion and Munch Bean weigh 2 with no Skill Points / no Hidden MMR, 1 at half, 0 at the maximum (giftWeights).',
      'Confirmed by lee 2026-12-23: Top Loot Box: each Skill Point consumed is one roll at that moment (2 Skill Points = 2 rolls). Skill Points paid with something that counts as Skill Points (Sparxie\'s Thrill) roll too, and so do her own.',
      'Confirmed by lee 2026-12-23: Top Loot Box: it needs Certified Banger when the Skill Point is consumed. It opens after the action is over, at the back of the action queue, with the Certified Banger she holds then.',
      'Confirmed by lee 2026-12-23: Top Loot Box: the chance starts at 100% every time she enters Godmode, not only after "Honkai-DMG Demo".',
      'Confirmed by lee 2026-12-23: Top Loot Box: it is no attack in any form, so nothing that reacts to "after an ally attacks" (Great Boon) sees it. Its damage still counts as hits for Toughness and kills.',
      'Confirmed by lee 2026-12-23: Top Loot Box, Big Flipping Sword: 20% of the damage the box really dealt to all enemies together, on the enemy with the most HP left afterwards.',
      'Confirmed by lee 2026-12-23: Top Loot Box in the Enhanced Basic ATK: opens without a roll, does not lower the chance, and also without Certified Banger (it then counts 0 Punchline).',
      'Confirmed by lee 2026-12-23: Enhanced Basic ATK: +15% original DMG per 60 Hidden MMR and E6\'s merrymake also count for the Loot Boxes inside it. The 60 / 120 steps are read live on every hit.',
      'Confirmed by lee 2026-12-23: Enhanced Basic ATK: it turns into Elation DMG hit by hit while she holds Certified Banger, and is not Basic ATK DMG then. It still counts as using a Basic ATK.',
      'Confirmed by lee 2026-12-23: Enhanced Basic ATK, stopped by an empty field: the extra turn comes before everything else that waits. Both parts together count as one of the 3 uses, and as one use of a Basic ATK. No Ultimate can be used during that extra turn.',
      'Confirmed by lee 2026-12-23: Buffs extended by 1 turn (E2, and the first stopped Enhanced Basic ATK between two of her real turns): every buff on her that counts down on her own turns, Certified Banger included. Buffs that count down on a teammate\'s turns do not.',
      'Confirmed by lee 2026-12-23: Godmode: her Skill cannot be used (the text only names the Enhanced Basic ATK and the Elation Skill).',
      'Confirmed by lee 2026-12-23: Talent, 40% Elation DMG: comes after the ATK damage of the Basic ATK or Skill, on the enemies it hit that are still alive, and is only Elation DMG.',
      'Confirmed by lee 2026-12-23: A2: +50% at 160 SPD, then whole SPD points above 160 count. SPD that a teammate converts from another stat does not (as the wiki says for Yao Guang\'s Trace).',
      'Confirmed by lee 2026-12-23: A4: checks the Punchline before E4 multiplies it. It also counts in an extra turn of Aha and for Trailblazer (Elation)\'s Ultimate (fixed 20 = +20). The Hidden MMR comes after the Elation Skill\'s damage.',
      'Confirmed by lee 2026-12-23: E1: the 20% DMG is a field effect of the Zone (nothing to dispel, no debuff). The retained 20% is not rounded.',
      'Confirmed by lee 2026-12-23: E2: 120 and 240 Hidden MMR give one extra turn each, so at most 2 per Godmode because the maximum is 300. Points above the maximum do not count.',
      'Confirmed by lee 2026-12-23: E4: "additionally takes into account Punchline equal to the original x 5" = 6 times the Punchline in total.',
      'Confirmed by lee 2026-12-23: E6: "Absolute Weakness" also lands on the enemies of the first wave, always lands, lasts for the whole fight and cannot be dispelled. Decided per Type by the Base RES alone: at 0 or below it gets RES -20%, otherwise it goes to 0%.',
      'Confirmed by lee 2026-12-23: Technique: the Loot Box at the start of the wave opens before the first turn of every wave (fights in the sim have one wave so far; a respawned enemy is no new wave), needs no Godmode and always counts 99 Certified Banger.',
      'Confirmed by lee 2026-12-23: Auto-play: Ultimate as soon as she has 60 Hidden MMR. Outside Godmode Skill whenever there is a Skill Point, else Basic ATK.',
      'Confirmed by lee 2026-12-23: Faces of Elation ★ Holographic Mirage: when the state ends while she holds more than 300 Hidden MMR, she keeps it, but gains no more until she is below 300.',
      'Confirmed by lee 2026-12-23: Faces of Elation ★ Holographic Mirage: every Certified Banger she gets during the state counts, from an Aha Instant or from a teammate.',
      'Confirmed by lee 2026-12-23: Faces of Elation ★ Holographic Mirage: her E2 goes on past 240, one extra turn and one more use for every 120 Hidden MMR (up to 8 with 999). The odds of the Top Loot Box still look at 300 as full.',
    ],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 1047.816, atk: 388.08, def: 654.885, spd: 110 },
  ultResource: { key: MMR, label: 'Hidden MMR', cost: 60, max: MAX_MMR, maxNow: (ctx) => (ascension(ctx.api, ctx.self) > 0 ? byAscension(ctx.api, ctx.self, 360, 999) : MAX_MMR) },

  abilities: {
    basic: {
      name: 'One Punch!',
      text: "Deals Imaginary DMG equal to 100% of Silver Wolf LV.999's ATK to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 0,
      toughness: { main: 10 },
      params: { dmg: basic(1) },
      run(a) {
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10 });
        talentHit(a, [a.target], 'One Punch!');
      },
    },
    skill: {
      name: 'Trigger Happy',
      text: "The team gains 5 Punchline. Deals Imaginary DMG equal to 160% of Silver Wolf LV.999's ATK to all enemies.",
      tags: ['skill'],
      target: 'allEnemies',
      energy: 0,
      toughness: { main: 10, all: 10 },
      params: { dmg: skill(1.6), punchline: flat(5) },
      canUse: (ctx) => !isGodmode(ctx),
      run(a) {
        a.api.gainPunchline(a.param('skill', 'punchline'), a.self);
        const foes = a.api.enemies(a.self);
        for (const t of foes) a.hit(t, a.param('skill', 'dmg'), { toughness: 10 });
        talentHit(a, foes, 'Trigger Happy');
      },
    },
    enhancedBasic: {
      name: 'Bonus Stage: αWolf Instant',
      text:
        "Deals Imaginary DMG equal to 240% of Silver Wolf LV.999's ATK in total, split evenly into 100 hits on random enemies, with 3 \"Top Loot Boxes\" in between. Then a Final Hit deals 100% of her ATK, split evenly among all enemies. " +
        'If no enemy is left, the rest is played in an extra turn when new ones arrive; the first time in each turn, all buffs on her last 1 turn longer. Every 60 "Hidden MMR" raises the DMG by 15% of the original, up to 2 times.',
      tags: ['basic'],
      target: 'allEnemies',
      sp: 0,
      energy: 0,
      toughness: { main: 0.1, all: 10 },
      params: { dmg: basic(2.4), final: basic(1), perMmr: flat(60), bonus: flat(0.15), maxStacks: flat(2) },
      canUse: isGodmode,
      // The second part of a stage that stopped is the same use of the ability.
      notCounted: (ctx) => ctx.self.data[PROGRESS] !== undefined,
      run(a) {
        const { api, self } = a;
        const done = (self.data[PROGRESS] as Progress | undefined) ?? { bounces: 0, boxes: 0 };
        self.data[ON_STAGE] = true;
        const complete = playStage(a, done);
        self.data[ON_STAGE] = false;
        if (complete) {
          self.data[PROGRESS] = undefined;
          self.data[USES] = counter(self, USES) - 1;
          return;
        }
        self.data[PROGRESS] = done;
        api.queueExtraTurn(self, { label: 'Bonus Stage goes on', front: true, allowUlt: false });
        if (self.data[EXTENDED]) return;
        self.data[EXTENDED] = true;
        extendBuffs(self);
      },
    },
    ult: {
      name: 'God Mode: ON!',
      text:
        'Enters "Godmode Player", advances her action by 100% and deploys a Zone. While she holds "Certified Banger", every Skill Point an ally consumes has a chance to open a "Top Loot Box": 90% Imaginary Elation DMG split evenly among all enemies and 1 random effect: ' +
        'True DMG equal to 20% of the DMG dealt to the enemy with the highest HP, 2 Skill Points, or 3 Punchline. The fixed chance starts at 100% and falls to 20% of itself after every success.',
      tags: [],
      target: 'self',
      energy: 0,
      params: { box: skill(0.9), chanceDrop: flat(0.2), boxTrue: flat(0.2), boxSp: flat(2), boxPunchline: flat(3) },
      canUse: (ctx) => !isGodmode(ctx),
      run: enterGodmode,
    },
    talent: {
      name: 'I Carry, We Win',
      text:
        'With 60 "Hidden MMR" she can use her Ultimate; up to 240 more can overflow. Gaining Punchline gives as much "Hidden MMR". Each point gives 0.4% CRIT Rate, and once that is 100%, 0.8% CRIT DMG instead. In "Godmode Player" she cannot use her Ultimate and has an Enhanced Basic ATK and Elation Skill. ' +
        'After 3 full Enhanced Basic ATKs the state ends and "Hidden MMR" is cleared. While she holds "Certified Banger", her Basic ATK and Skill also deal 40% Imaginary Elation DMG to the enemies hit, and the Enhanced Basic ATK deals Elation DMG at the same multiplier.',
      tags: ['elation'],
      target: 'none',
      params: { elation: skill(0.4), critRate: skill(0.004), critDmg: skill(0.008), uses: flat(3) },
    },
    elationSkill: {
      name: 'Pro-Gamer Move',
      text: 'Gains 15 "Hidden MMR". In "Godmode Player" it is "Honkai-DMG Demo" instead: 6 instances of 90% Imaginary Elation DMG to random enemies, then the chance to open a "Top Loot Box" is back to 100%.',
      displayName: (ctx) => (isGodmode(ctx) ? 'Honkai-DMG Demo' : undefined),
      tags: ['elation'],
      target: 'allEnemies',
      isAttack: isGodmode,
      energy: 0,
      toughness: { main: 10 },
      params: { mmr: flat(15), dmg: skill(0.9), hits: flat(6) },
      run(a) {
        const { api, self } = a;
        const taken = elationSkillPunchline(api);
        if (isGodmode(a)) {
          for (let i = 0; i < a.param('elationSkill', 'hits'); i++) {
            const target = pickRandom(api, api.enemies(self));
            if (!target) break;
            const punchline = elationSkillPunchline(api) * (a.eidolon >= 4 ? 6 : 1);
            dealElation(a, target, a.param('elationSkill', 'dmg'), { label: `${NAME} Honkai-DMG Demo`, slot: 'elationSkill', punchline, toughness: 10 });
          }
          self.data[BOX_CHANCE] = 1;
        } else {
          gainMmr(a, a.param('elationSkill', 'mmr'));
        }
        if (a.traces.a4) gainMmr(a, taken >= 40 ? 40 : taken >= 20 ? 20 : 0);
      },
    },
    technique: {
      name: 'This? Absolute Meta!',
      text: 'At the start of each wave, 1 "Top Loot Box" opens that takes a fixed 99 "Certified Banger" into account.',
      tags: [],
      target: 'none',
      params: { banger: flat(99) },
    },
  },

  traces: {
    minor: { critRate: 0.187, spdFlat: 9, elation: 0.1 },
    a2: { name: 'False Ending Speedrun', text: 'When SPD is 160 or higher, her Elation +50%, and +2% more for every 1 SPD above it (up to 100 SPD).' },
    a4: { name: 'True Ending Unlocked', text: 'If her Elation Skill takes 20 or more Punchline into account, she gains 20 more "Hidden MMR", and another 20 at 40 or more.' },
    a6: { name: 'Secret Level Maxed', text: 'After entering "Godmode Player", gains 20 "Hidden MMR".' },
  },

  eidolons: {
    1: { name: 'Aether Editing: Eidolon +1', text: 'Enemies in the Zone take 20% more DMG. When "Godmode Player" ends, 20% of "Hidden MMR" is kept.' },
    2: { name: "It's a Feature, Not a Bug", text: 'After entering "Godmode Player", all buffs on her last 1 turn longer. In each "Godmode Player", every 120 "Hidden MMR" (the initial amount included) gives 1 extra turn and 1 more Enhanced Basic ATK.' },
    3: { name: 'Max Lv. 15? Says who?', text: 'Skill +2, Basic ATK +1, Elation Skill +1.', levelBoosts: { skill: 2, basic: 1, elationSkill: 1 } },
    4: { name: 'I Came. I Saw. I One-Shot.', text: '"Honkai-DMG Demo" also takes 5 times the original Punchline into account.' },
    5: { name: 'Basic ATK Is the New Ultimate', text: 'Ultimate +2, Talent +2, Elation Skill +1.', levelBoosts: { ult: 2, talent: 2, elationSkill: 1 } },
    6: { name: 'Solo Maxxing!', text: 'Elation DMG during the Enhanced Basic ATK merrymakes by 50%. Enemies entering combat get "Absolute Weakness": every Weakness, and Base RES 0 (a Type that is already at 0 gets RES -20%).' },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const me = (u: UnitState) => u.id === self.id;
    const foe = (u: UnitState) => u.side !== self.side;

    ctx.on('punchlineChanged', ({ delta }) => {
      if (delta > 0) gainMmr(ctx, delta);
    });

    // Faces of Elation ★ Holographic Mirage (4.7).
    api.addAura(self, 'silverwolf-lv999.faces', me, [{ stat: 'critDmg', value: () => byAscension(api, self, 0.4, 0.4) }]);
    ctx.on('buffApplied', ({ buff }) => {
      const share = buff.holderId === self.id && isCertifiedBanger(buff) ? byAscension(api, self, 0.2, 0.4) : 0;
      if (share > 0) gainMmr(ctx, share * (buff.data.punchline ?? 0));
    });

    // CRIT from Hidden MMR. `reading` stops the aura from counting itself while it looks up her other CRIT Rate.
    let reading = false;
    const split = () => {
      if (reading) return { critRate: 0, critDmg: 0 };
      reading = true;
      const rate = api.getStat(self, 'critRate');
      reading = false;
      return critSplit(hiddenMmr(self), rate, ctx.param('talent', 'critRate'), ctx.param('talent', 'critDmg'));
    };
    api.addAura(self, 'silverwolf-lv999.mmr', me, [
      { stat: 'critRate', value: () => split().critRate },
      { stat: 'critDmg', value: () => split().critDmg },
    ]);

    // The Zone: Skill Points open Loot Boxes.
    ctx.on('spChanged', ({ delta, by }) => {
      if (delta >= 0 || by?.side !== self.side || !isGodmode(ctx)) return;
      for (let i = 0; i < -delta; i++) {
        const chance = Number(self.data[BOX_CHANCE] ?? 1);
        if (certifiedBanger(self) <= 0 || !rolls(ctx, chance)) continue;
        self.data[BOX_CHANCE] = chance * ctx.param('ult', 'chanceDrop');
        queueLootBox(ctx, () => certifiedBanger(self));
      }
    });

    // Enhanced Basic ATK: "+15% of the original DMG" per 60 Hidden MMR, for everything she deals during it.
    ctx.on('beforeHit', ({ req }) => {
      if (!self.data[ON_STAGE] || !me(req.source)) return;
      const steps = Math.min(ctx.param('enhancedBasic', 'maxStacks'), Math.floor(hiddenMmr(self) / ctx.param('enhancedBasic', 'perMmr') + 1e-9));
      if (steps > 0) req.finalMultiplier = (req.finalMultiplier ?? 1) * (1 + steps * ctx.param('enhancedBasic', 'bonus'));
    });
    ctx.on('turnStart', ({ unit }) => {
      if (me(unit)) self.data[EXTENDED] = false;
    });
    ctx.on('afterAction', ({ unit }) => {
      if (me(unit) && isGodmode(ctx) && counter(self, USES) <= 0) leaveGodmode(ctx);
    });

    if (ctx.traces.a2) api.addAura(self, 'silverwolf-lv999.a2', me, [{ stat: 'elation', value: () => elationFromSpd(ctx) }]);
    if (ctx.eidolon >= 1) api.addAura(self, 'silverwolf-lv999.e1', (u) => foe(u) && isGodmode(ctx), [{ stat: 'vulnerability', value: 0.2 }]);
    if (ctx.eidolon >= 6) {
      api.addAura(self, 'silverwolf-lv999.e6', (u) => me(u) && !!self.data[ON_STAGE], [{ stat: 'merrymake', value: 0.5 }]);
      trackImplants(ctx, ABSOLUTE_WEAKNESS);
      const implant = (e: UnitState) =>
        implantWeaknesses(ctx, e, ELEMENTS, {
          id: ABSOLUTE_WEAKNESS, name: 'Absolute Weakness', kind: 'debuff', dispellable: false,
          modifiers: ELEMENTS.map((el) => ({ stat: `${el}Res` as const, value: api.baseRes(e, el) > 0 ? -api.baseRes(e, el) : -0.2 })),
        });
      ctx.on('battleStart', () => api.enemies(self).forEach(implant));
      ctx.on('unitSpawned', ({ unit }) => {
        if (foe(unit)) implant(unit);
      });
    }

    ctx.on('waveStart', () => {
      if (ctx.techniqueUsed) queueLootBox(ctx, () => ctx.param('technique', 'banger'));
    });
  },

  policy: silverWolfPolicy,
};

/** Talent: the extra Elation DMG of her Basic ATK and Skill while she holds Certified Banger. */
function talentHit(a: AbilityContext, targets: readonly UnitState[], ability: string): void {
  const punchline = certifiedBanger(a.self);
  if (punchline <= 0) return;
  for (const t of targets) if (t.alive) dealElation(a, t, a.param('talent', 'elation'), { label: `${NAME} ${ability} (Elation)`, punchline });
}
