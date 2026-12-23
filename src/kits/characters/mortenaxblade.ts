/**
 * Mortenax Blade — 5★ Nihility, Fire. Archetype: Max HP-scaling sub-DPS who weakens every enemy and boosts the team, 4.3.
 * No rework and no EX Eidolon (nanoka 4.7 live = 4.7.55 beta).
 *
 * How he works:
 *  - Outside his Zone he only has a Basic ATK. His Ultimate "Fornax Ex Corpore" deals no damage: it puts "Balefire Bind" (less DEF, more
 *    DMG taken) on every enemy and opens the Zone, which lasts until a countdown with a fixed SPD of 70 comes up.
 *  - In the Zone ("Infinite Fury") he has CRIT buffs, an Enhanced Basic ATK, a Skill without Skill Points and a second Ultimate on the same
 *    Energy bar, "Tenax Per Ignem".
 *  - Every attack of any ally in the Zone, and every enemy attack on him, renews Balefire Bind and gives him 1 Charge. At 9 Charge he uses
 *    his Skill once more, as a Follow-Up ATK.
 */
import { basic, flat, skill, table } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, RotationPolicy, StatModifier, UnitState } from '../../core/types';
import { ULT_AS_FOLLOW_UP_FLAG } from '../../core/types';
import { attackedEnemies, isTeamUnit } from '../helpers';
import { multiHit, openingHit, randomEnemy } from '../runtime';

const NAME = 'Mortenax Blade';
export const FURY = 'mortenaxblade.infiniteFury';
export const BALEFIRE = 'mortenaxblade.balefireBind';
export const FURY_CHARGE = 'mortenaxblade.charge';
export const E1_RES = 'mortenaxblade.e1';
export const E2_ULT = 'mortenaxblade.e2';
export const TECH_GUARD = 'mortenaxblade.technique';
const TAUNT = 'mortenaxblade.taunt';
const COUNTDOWN = 'mortenaxblade.countdown';
export const EXTRA_SKILL = `${NAME} A Rain of Blades Seals Fate (All Karma Comes Due)`;
/** self.resources key: Energy past the maximum (A2). */
export const OVERFLOW = 'mortenaxOverflow';
/** self.data keys */
const COUNTDOWN_ID = 'mortenaxCountdownId';
const EXTRA = 'mortenaxExtraSkill';

const A2 = { overflow: 80, floor: 0.75 };
/** +1300% aggro (wiki gameplay note, marked "verify" there): 100 becomes 1,400. */
const A4 = { aggro: 13, reduction: 0.5, healing: 0.5 };
const A6 = { team: 0.5, ult: 0.75, self: 0.75 };
const E1 = { res: 0.2, delay: 0.15 };
const E2 = { followUp: 0.75, charge: 7 };
const E4_TEAM = 0.5;
const E6_TENAX = 1.5;

/** Hit split of the Enhanced Basic ATK (wiki). */
const ENHANCED_BASIC_SPLIT = [0.2, 0.2, 0.2, 0.2, 0.2];

// ───────────── The Zone and Infinite Fury (one state) ─────────────

export const inFury = (u: UnitState): boolean => u.buffs.some((b) => b.def.id === FURY);
export const furyCharge = (u: UnitState): number => u.buffs.find((b) => b.def.id === FURY_CHARGE)?.stacks ?? 0;
/** "While not in the Infinite Fury state or when the current HP is 1 or lower, he cannot use his Skill." */
const canUseSkill = (self: UnitState): boolean => inFury(self) && self.hp > 1 + 1e-9;
const chargeNeeded = (ctx: KitContext): number => (ctx.eidolon >= 2 ? E2.charge : ctx.param('talent', 'charge'));

function openZone(ctx: KitContext): void {
  const { api, self } = ctx;
  api.addBuff(self, {
    id: FURY, name: 'Infinite Fury', kind: 'buff', dispellable: false,
    modifiers: [{ stat: 'critRate', value: ctx.param('ult', 'critRate') }, { stat: 'critDmg', value: ctx.param('ult', 'critDmg') }],
  }, { source: self });
  const countdown = api.addSummon(self, {
    id: COUNTDOWN,
    name: 'Infinite Fury',
    spd: ctx.param('ult', 'countdownSpd'),
    fixedSpd: true,
    countdown: true,
    label: `${NAME} Infinite Fury ends`,
    canAct: () => false,
    onTurn: () => {},
  });
  self.data[COUNTDOWN_ID] = countdown.id;
  if (ctx.eidolon >= 1) for (const e of api.enemies(self)) scorch(ctx, e);
}

function closeZone(ctx: KitContext): void {
  const { api, self } = ctx;
  const countdown = countdownOf(ctx);
  self.data[COUNTDOWN_ID] = undefined;
  if (countdown) api.removeSummon(countdown);
  api.removeBuff(self, FURY);
  // Before any heal, so a waiting extra Skill never plays in a Zone that is over, nor in the next one.
  refundExtraSkill(ctx);
  for (const e of api.enemies(self)) api.removeBuff(e, E1_RES);
  if (ctx.traces.a2) fillToFloor(ctx);
}

function countdownOf(ctx: KitContext): UnitState | undefined {
  const id = ctx.self.data[COUNTDOWN_ID];
  return typeof id === 'string' ? ctx.api.unit(id) : undefined;
}

/** A2: "if Energy is below 75%, it is immediately regenerated to 75%". */
function fillToFloor(ctx: KitContext): void {
  const { api, self } = ctx;
  const missing = A2.floor * api.maxEnergy(self) - self.energy;
  if (missing > 0) api.gainEnergy(self, missing, { fixed: true });
}

// ───────────── Debuffs ─────────────

function balefire(ctx: KitContext, target: UnitState): void {
  if (!target.alive) return;
  const modifiers: StatModifier[] = [
    { stat: 'defReduction', value: ctx.param('ult', 'def') },
    { stat: 'vulnerability', value: ctx.param('ult', 'vuln') },
  ];
  ctx.api.addBuff(target, { id: BALEFIRE, name: 'Balefire Bind', kind: 'debuff', duration: ctx.param('ult', 'turns'), modifiers }, { source: ctx.self });
}

/** E1: All-Type RES down while the Zone is active. A debuff that cannot be dispelled. */
function scorch(ctx: KitContext, target: UnitState): void {
  ctx.api.addBuff(target, { id: E1_RES, name: 'Ere My Death, I Stood Unmade', kind: 'debuff', dispellable: false, modifiers: [{ stat: 'resReduction', value: E1.res }] }, { source: ctx.self });
}

function taunt(ctx: KitContext, target: UnitState, turns: number): void {
  if (!target.alive) return;
  const def: BuffDef = { id: TAUNT, name: 'Taunt', kind: 'debuff', duration: turns, flags: ['taunt'] };
  ctx.api.addBuff(target, def, { source: ctx.self });
}

// ───────────── Charge and the extra Skill ─────────────

/** 9 (E2: 7) is both what an extra Skill costs and "the upper limit of Charge" (E2's text): Charge past it is lost. */
function changeCharge(ctx: KitContext, delta: number): void {
  const max = chargeNeeded(ctx);
  const n = Math.min(max, furyCharge(ctx.self) + delta);
  ctx.api.removeBuff(ctx.self, FURY_CHARGE);
  if (n > 0) ctx.api.addBuff(ctx.self, { id: FURY_CHARGE, name: 'Charge', kind: 'neutral', dispellable: false, maxStacks: max }, { source: ctx.self, stacks: n });
}

/** The one extra Skill that is paid for: it waits in the queue, or it is playing (`started`). */
interface ExtraSkill { started: boolean }
const extraSkill = (self: UnitState): ExtraSkill | undefined => self.data[EXTRA] as ExtraSkill | undefined;

/**
 * Full Charge: it is consumed right away and the extra Skill joins the queue, so new Charge can build up while it waits. At 1 HP nothing
 * is queued and nothing consumed. There is one extra Skill at a time: a bar that is full again waits until this one is over (`afterAction`
 * in setup).
 */
function checkCharge(ctx: KitContext): void {
  const { api, self } = ctx;
  if (extraSkill(self) || !canUseSkill(self) || furyCharge(self) < chargeNeeded(ctx)) return;
  const extra: ExtraSkill = { started: false };
  self.data[EXTRA] = extra;
  changeCharge(ctx, -chargeNeeded(ctx));
  api.queueFollowUp(self, {
    label: EXTRA_SKILL,
    tags: ['skill', 'followUp'],
    uses: 'skill',
    cancelled: () => {
      if (extraSkill(self) !== extra) return true; // the Zone it belonged to is over (closeZone)
      if (canUseSkill(self)) return false;
      refundExtraSkill(ctx);
      return true;
    },
    run: () => {
      // A Coup de Main (Cerydra) plays this twice for one payment.
      const first = !extra.started;
      extra.started = true;
      if (first) api.gainEnergy(self, ctx.param('talent', 'energy'));
      rainOfBlades(ctx, ['skill', 'followUp'], EXTRA_SKILL);
      api.gainEnergy(self, 30);
      const countdown = countdownOf(ctx);
      if (first && ctx.eidolon >= 1 && countdown) api.delayAction(countdown, E1.delay, self);
    },
  });
}

/** An extra Skill that never played is cancelled: its Charge comes back, up to the limit, for a heal or the next Zone. */
function refundExtraSkill(ctx: KitContext): void {
  const extra = extraSkill(ctx.self);
  if (!extra || extra.started) return;
  ctx.self.data[EXTRA] = undefined;
  changeCharge(ctx, chargeNeeded(ctx));
}

/** The Skill: HP cost, one hit on everyone, then 4 hits on random enemies. */
function rainOfBlades(ctx: KitContext, tags: ('skill' | 'followUp')[], label: string): void {
  const { api, self } = ctx;
  api.consumeHp(self, ctx.param('skill', 'hpCost') * api.maxHp(self), label, self);
  const strike = (target: UnitState, multiplier: number, toughness: number) =>
    api.dealDamage({ source: self, target, label, slot: 'skill', tags, element: 'fire', scaling: 'hp', multiplier, toughness });
  for (const e of api.enemies(self)) strike(e, ctx.param('skill', 'dmg'), 10);
  for (let i = 0; i < ctx.param('skill', 'bounces'); i++) {
    const target = randomEnemy(ctx);
    if (!target) break;
    strike(target, ctx.param('skill', 'bounce'), 5);
  }
}

/** In the Zone: Skill (it costs no Skill Points), Enhanced Basic ATK only at 1 HP. Outside: Basic ATK. Both Ultimates as soon as they are ready. */
const mortenaxPolicy: RotationPolicy = {
  chooseAction(ctx) {
    const target = ctx.api.autoTarget(ctx.self);
    if (canUseSkill(ctx.self)) return { slot: 'skill', target };
    return { slot: inFury(ctx.self) ? 'enhancedBasic' : 'basic', target };
  },
  wantsUlt: () => true,
};

export const mortenaxBlade: CharacterKit = {
  id: 'mortenaxblade',
  name: NAME,
  rarity: 5,
  signatureLightCone: 'reforged-in-hellfire',
  path: 'nihility',
  element: 'fire',
  meta: {
    gameVersion: '4.7',
    releasedIn: '4.3',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1507',
      'https://static.nanoka.cc/hsr/4.7/en/character/1507.json',
      'https://honkai-star-rail.fandom.com/wiki/Fornax_Ex_Corpore',
      'https://honkai-star-rail.fandom.com/wiki/All_Karma_Comes_Due',
      'https://honkai-star-rail.fandom.com/wiki/Soul,_Tempered_ad_Mortem',
    ],
    guesses: [],
    notes: [
      'No rework ("enhanced") kit and no EX Eidolon on nanoka; 4.7 live and the 4.7.55 beta have the same numbers.',
      'Toughness (nanoka show_stance_list / 3, wiki): both Basic ATKs 10, Skill 10 to all + 5 per random hit, Tenax Per Ignem 20, Technique 20.',
      'Energy (nanoka sp_base): both Basic ATKs 20, Skill 30, both Ultimates 5. The Skill uses and gives no Skill Point; both Basic ATKs give 1.',
      'Hit split (wiki): Enhanced Basic ATK 5 x 20%.',
      'Confirmed by lee 2026-12-23: Auto-play: in the Zone he uses his Skill every turn (it is free) and the Enhanced Basic ATK only at 1 HP. Outside the Zone he uses his Basic ATK. Both Ultimates go off as soon as they are ready: no saving for low HP, no holding.',
      "Confirmed by lee 2026-12-23: Targets: both Basic ATKs hit the team's focus target. Each of the Skill's 4 extra hits picks a random living enemy of its own; if nobody is left, the remaining hits are lost.",
      "Confirmed by lee 2026-12-23: Balefire Bind and Taunt always land, without a chance roll. Balefire Bind is a normal debuff that can be dispelled. Its 2 turns are the enemy's own turns, every new one restarts them, and the numbers always come from his Ultimate level, whoever triggers it.",
      'Confirmed by lee 2026-12-23: Charge, "after an ally target attacks": every attack counts, his own included (Basic ATK, Skill, extra Skill, Tenax Per Ignem), and so do attacks of memosprites and summons. One attack is 1 Charge however many enemies it hits, a joint attack is 2, and an attack that kills still counts. DoTs and Additional DMG alone are no attack.',
      'Confirmed by lee 2026-12-23: Balefire Bind from the Talent lands after the attack is over, so it does not help that attack itself.',
      'Confirmed by lee 2026-12-23: 9 Charge (7 at E2) is a hard limit, as E2 calls it "the upper limit": Charge past it is lost, for example while he sits at 1 HP. Only one extra Skill waits at a time, at the back of the action queue.',
      'Confirmed by lee 2026-12-23: The 9 Charge are consumed the moment the extra Skill joins the queue, the 25 Energy come when it plays. At 1 HP nothing is queued and the Charge stays at the limit until a heal. If the bar is full again while one extra Skill waits, it stays full and the next one is queued right after the first is over.',
      'Confirmed by lee 2026-12-23: If a waiting extra Skill is cancelled (1 HP, or the Zone is over), its Charge comes back, up to the limit. Killing blow: the Zone closes, the extra Skill is cancelled, then he heals.',
      'Confirmed by lee 2026-12-23: E6: "any target\'s turn" means characters, memosprites and enemies. Summons that cannot be targeted (Numby, the Lightning-Lord, Fuyuan, Souldragon), countdowns, Aha and extra turns do not count. Little Ica only acts in extra turns, so it never does either.',
      'Confirmed by lee 2026-12-23: Charge left when the Zone ends stays for the next Zone, and can start an extra Skill the moment that one opens.',
      'Confirmed by lee 2026-12-23: If the Zone is over or he is at 1 HP when the waiting extra Skill comes up, it is cancelled and the Charge is kept. At 1 HP he starts it again as soon as he is healed.',
      "Confirmed by lee 2026-12-23: The extra Skill also gives the Skill's normal 30 Energy on top of the 25, both raised by Energy Regeneration Rate. It costs 10% HP, counts as using a Skill (light cones, relics, Coup de Main), and its damage is Skill DMG and Follow-Up ATK DMG at the same time.",
      "Confirmed by lee 2026-12-23: With Cerydra's Coup de Main the Skill plays twice: HP cost and 30 Energy twice, and each copy gives 1 Charge. Cerydra's own Charge does not go up. The 9 Charge, the 25 Energy and E1's delay count only once.",
      'Confirmed by lee 2026-12-23: HP costs are a share of his Max HP, are paid before the damage, and never take him below 1 HP.',
      'Confirmed by lee 2026-12-23: Hit splits: the wiki only lists the Enhanced Basic ATK (5 x 20%). The Skill is 1 hit on everyone plus 4 random hits, Tenax Per Ignem and the Basic ATK are 1 hit each.',
      'Confirmed by lee 2026-12-23: Fornax Ex Corpore: first Balefire Bind, then the 20% HP cost, then the Zone opens. It counts as using an Ultimate but is no attack, so it gives no Charge.',
      "Confirmed by lee 2026-12-23: Killing blow: only an enemy's hit counts. The Zone closes first, then he heals 50% of his Max HP, so without A4's +50% healing, and that hit gives no Charge and no Balefire Bind. Outside the Zone his HP simply stops at 1, like everybody's in this simulator.",
      'Confirmed by lee 2026-12-23: A2: overflow Energy is stored after Energy Regeneration Rate and comes back as fixed Energy after either Ultimate. The raise to 75% (120 Energy) is fixed too, and also happens when a killing blow ends the Zone. At full Energy all his debuffs are dispelled.',
      'Confirmed by lee 2026-12-23: A4: the aggro bonus is +1300% (the wiki lists it but marks it as not verified). The attacker gets Balefire Bind after its attack.',
      'Confirmed by lee 2026-12-23: A6: both parts only work while the Zone is active and reach memosprites. "Another Nihility character" also counts one who is off the field. Both are normal DMG Boost, so they do nothing for Elation DMG.',
      "Confirmed by lee 2026-12-23: While he is off the field (Phainon's Territory) the Zone stays and its countdown is frozen. Attacks of teammates still give Charge, and one extra Skill waits for his return.",
      "Confirmed by lee 2026-12-23: E1: the RES reduction is a debuff that cannot be dispelled, on every enemy while the Zone is active, new ones included (as you ruled for Ashveil's E1). The 15% delay comes once per extra Skill.",
      "Confirmed by lee 2026-12-23: E2: always on, no Zone needed, and only for damage of the Ultimate itself (hits of a memosprite during its owner's Ultimate included). That damage is Ultimate DMG and Follow-Up ATK DMG at the same time, so Topaz, Aventurine, relic sets and so on react to it. The +75% Follow-Up ATK DMG reaches memosprites. The Charge limit goes down to 7 with it. Jade's Ultimate still gives her Charge.",
      'Confirmed by lee 2026-12-23: E4: the extra 50% goes to all allies and only while the Zone is active (100% in total).',
      'Confirmed by lee 2026-12-23: E6: "DMG taken" needs HP really lost (shared damage of Fu Xuan included). A hit that a Shield soaks up completely gives none, but A4 still gives its Charge for it. The 1 Charge comes once until the turn of a character, memosprite or enemy ends (not a countdown\'s, not an extra turn), on top of A4\'s Charge. The HP cost of Fornax Ex Corpore gives none, because the Zone is not open yet. "150%" multiplies the multiplier of Tenax Per Ignem (350% becomes 525%).',
      'Confirmed by lee 2026-12-23: Technique: 20 Toughness on every enemy if he starts the fight, no damage. The Taunt lasts 1 turn of the enemy, the 90% DMG reduction 2 of his own turns.',
    ],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 1358.28, atk: 543.312, def: 485.1, spd: 107 },
  ultResource: { key: 'energy', label: 'Energy', cost: 160, max: 160 },

  abilities: {
    basic: {
      name: 'A Broken Blade Still Slays',
      text: "Deals Fire DMG equal to 50% of Mortenax Blade's Max HP to one designated enemy and Taunts it for 1 turn.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(0.5), taunt: flat(1) },
      canUse: (ctx) => !inFury(ctx.self),
      run(a) {
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10, scaling: 'hp' });
        taunt(a, a.target, a.param('basic', 'taunt'));
      },
    },
    enhancedBasic: {
      name: 'A Tempered Blade Severs Souls',
      text: "Infinite Fury only. Deals Fire DMG equal to 100% of Mortenax Blade's Max HP to one designated enemy and Taunts it for 1 turn.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      sp: 1,
      toughness: { main: 10 },
      params: { dmg: basic(1), taunt: flat(1) },
      canUse: (ctx) => inFury(ctx.self),
      run(a) {
        multiHit(a, a.target, a.param('enhancedBasic', 'dmg'), ENHANCED_BASIC_SPLIT, { toughness: 10, scaling: 'hp' });
        taunt(a, a.target, a.param('enhancedBasic', 'taunt'));
      },
    },
    skill: {
      name: 'A Rain of Blades Seals Fate',
      text:
        'Infinite Fury only, and not at 1 HP. Consumes HP equal to 10% of Mortenax Blade\'s Max HP (down to 1 HP at the lowest) and deals Fire DMG equal to 72% of his Max HP to all enemies, ' +
        'then 4 more times 24% to one random enemy. Does not consume Skill Points.',
      tags: ['skill'],
      target: 'allEnemies',
      sp: 0,
      energy: 30,
      toughness: { main: 5, all: 10 },
      params: { dmg: skill(0.72), bounce: skill(0.24), bounces: flat(4), hpCost: flat(0.1) },
      canUse: (ctx) => canUseSkill(ctx.self),
      run(a) {
        rainOfBlades(a, ['skill'], `${NAME} A Rain of Blades Seals Fate`);
      },
    },
    ult: {
      name: 'Fornax Ex Corpore',
      text:
        'Fornax Ex Corpore: puts "Balefire Bind" on all enemies for 2 turns (DEF -30%, DMG taken +50%), then consumes HP equal to 20% of Mortenax Blade\'s Max HP to open a Zone in which he is in "Infinite Fury": ' +
        'CRIT Rate +20%, CRIT DMG +60%, Enhanced Basic ATK, Skill and a new Ultimate. A killing blow does not down him but ends the Zone and restores 50% of his Max HP. A countdown with a fixed SPD of 70 ends the Zone when its turn starts. ' +
        'Tenax Per Ignem (in Infinite Fury): deals Fire DMG equal to 350% of his Max HP to all enemies.',
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: {
        def: table([0.2, 0.21, 0.22, 0.23, 0.24, 0.25, 0.2625, 0.275, 0.2875, 0.3, 0.31, 0.32, 0.33, 0.34, 0.35]),
        vuln: table([0.3, 0.32, 0.34, 0.36, 0.38, 0.4, 0.425, 0.45, 0.475, 0.5, 0.52, 0.54, 0.56, 0.58, 0.6]),
        turns: flat(2),
        hpCost: flat(0.2),
        critRate: flat(0.2),
        critDmg: table([0.3, 0.33, 0.36, 0.39, 0.42, 0.45, 0.4875, 0.525, 0.5625, 0.6, 0.63, 0.66, 0.69, 0.72, 0.75]),
        killHeal: flat(0.5),
        countdownSpd: flat(70),
        tenax: table([2.1, 2.24, 2.38, 2.52, 2.66, 2.8, 2.975, 3.15, 3.325, 3.5, 3.64, 3.78, 3.92, 4.06, 4.2]),
      },
      // One Energy bar, two Ultimates: the state decides which one it is.
      isAttack: (ctx) => inFury(ctx.self),
      displayName: (ctx) => (inFury(ctx.self) ? 'Tenax Per Ignem' : undefined),
      run(a) {
        const { api, self } = a;
        if (inFury(self)) {
          const dmg = a.param('ult', 'tenax') * (a.eidolon >= 6 ? E6_TENAX : 1);
          for (const e of api.enemies(self)) a.hit(e, dmg, { toughness: 20, scaling: 'hp', label: `${NAME} Tenax Per Ignem` });
          return;
        }
        for (const e of api.enemies(self)) balefire(a, e);
        api.consumeHp(self, a.param('ult', 'hpCost') * api.maxHp(self), `${NAME} Fornax Ex Corpore`, self);
        openZone(a);
        // Charge left over from an earlier Zone may already be enough.
        checkCharge(a);
      },
    },
    talent: {
      name: 'All Karma Comes Due',
      text:
        'While the Zone is active, every attack of an ally puts "Balefire Bind" on the enemies it hit and gives Mortenax Blade 1 Charge. At 9 Charge and more than 1 HP, he consumes 9 Charge, regenerates 25 Energy ' +
        'and uses his Skill 1 extra time. That Skill counts as a Follow-Up ATK.',
      tags: ['followUp'],
      target: 'none',
      params: { charge: flat(9), energy: table([15, 16, 17, 18, 19, 20, 21.25, 22.5, 23.75, 25, 26, 27, 28, 29, 30]) },
    },
    technique: {
      name: "Blade's Reach Spares None",
      text: 'Attacks the enemies nearby. When the fight starts, Taunts all enemies for 1 turn and lowers the DMG Mortenax Blade takes by 90% for 2 turns.',
      tags: [],
      target: 'none',
      params: { taunt: flat(1), reduction: flat(0.9), turns: flat(2) },
    },
  },

  attackTechnique: true,

  traces: {
    minor: { fireDmgBoost: 0.224, critRate: 0.12, hpPct: 0.1 },
    a2: {
      name: 'Bone, Hardened ad Nauseam',
      text:
        'Stores up to 80 overflow Energy and gets it back after using an Ultimate. When the battle starts or the Zone ends, Energy below 75% is raised to 75%. When Energy reaches its maximum, dispels all debuffs on this unit.',
    },
    a4: {
      name: 'Soul, Tempered ad Mortem',
      text:
        'While the Zone is active, he is attacked more often, takes 50% less DMG and gets 50% more healing. After he is attacked, the attacker gets "Balefire Bind" and he gains 1 Charge.',
    },
    a6: {
      name: 'Heart, Refined ad Infinitum',
      text:
        "While the Zone is active, allies' DMG +50%. With another Nihility character in the team, allies' Ultimate DMG +75%. Without one, Mortenax Blade's own DMG +75%.",
    },
  },

  eidolons: {
    1: { name: 'Ere My Death, I Stood Unmade', text: "While the Zone is active, all enemies' All-Type RES -20%. After the Talent's extra Skill, the Infinite Fury countdown is delayed by 15%." },
    2: { name: 'Ash Was My Heart, Yet the Flame Stayed', text: "Ally characters' Ultimates that deal DMG also count as Follow-Up ATKs. Allies' Follow-Up ATK DMG +75%. The Charge limit becomes 7, and the extra Skill needs only 7." },
    3: { name: 'Across the Shore, Wrath Laid Bare', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    4: { name: "Odium I've Smitten, Thence Came the Blade", text: '"Heart, Refined ad Infinitum" gives allies 50% more DMG.' },
    5: { name: 'I Severed My Woes, Knowing Death Begets Life', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    6: {
      name: 'If Immortality Could Die, I Swore THEM Slain',
      text: 'While the Zone is active, taking DMG or consuming HP gives 1 Charge, once until any target\'s turn ends. The multiplier of Tenax Per Ignem becomes 150% of the original.',
    },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const me = (u: UnitState) => u.id === self.id;
    const team = (u: UnitState) => u.side === self.side && isTeamUnit(u);
    const zone = () => inFury(self);
    const gainCharge = () => {
      changeCharge(ctx, 1);
      checkCharge(ctx);
    };

    self.resources[OVERFLOW] = 0;

    ctx.on('battleStart', () => {
      if (ctx.traces.a2) fillToFloor(ctx);
      if (ctx.eidolon >= 2) {
        for (const u of api.allies(self)) {
          if (u.kind === 'character') api.addBuff(u, { id: E2_ULT, name: 'Ash Was My Heart, Yet the Flame Stayed', kind: 'neutral', dispellable: false, flags: [ULT_AS_FOLLOW_UP_FLAG] }, { source: self, field: true });
        }
      }
      if (!ctx.techniqueUsed) return;
      openingHit(ctx);
      for (const e of api.enemies(self)) taunt(ctx, e, ctx.param('technique', 'taunt'));
      api.addBuff(self, {
        id: TECH_GUARD, name: "Blade's Reach Spares None", kind: 'buff', duration: ctx.param('technique', 'turns'),
        modifiers: [{ stat: 'dmgReduction', value: ctx.param('technique', 'reduction') }],
      }, { source: self });
    });

    // The countdown's turn: the Zone ends.
    ctx.on('summonTurnStart', ({ unit }) => {
      if (unit.id === self.data[COUNTDOWN_ID]) closeZone(ctx);
    });
    ctx.on('unitSpawned', ({ unit }) => {
      if (ctx.eidolon >= 1 && unit.side !== self.side && zone()) scorch(ctx, unit);
    });

    // Talent: every attack of an ally in the Zone, his own included.
    ctx.on('afterAttack', ({ unit, hits }) => {
      if (unit.side !== self.side || !zone()) return;
      const foes = attackedEnemies(self, hits);
      if (foes.length === 0) return;
      for (const e of foes) balefire(ctx, e);
      gainCharge();
    });

    // An enemy attack on him: a killing blow ends the Zone, else A4.
    ctx.on('attacked', ({ attacker, target, wouldKill }) => {
      if (!me(target) || !zone()) return;
      if (wouldKill) {
        closeZone(ctx);
        api.heal(self, self, ctx.param('ult', 'killHeal') * api.maxHp(self), `${NAME} Infinite Fury`);
        return;
      }
      if (ctx.traces.a4) {
        balefire(ctx, attacker);
        gainCharge();
      }
    });
    // The extra Skill is over (after its own Charge came in): a full bar may start the next one.
    ctx.on('afterAction', ({ unit }) => {
      if (!me(unit) || !extraSkill(self)?.started) return;
      self.data[EXTRA] = undefined;
      checkCharge(ctx);
    });
    // At 1 HP the extra Skill has to wait for a heal.
    ctx.on('healed', ({ target }) => {
      if (me(target)) checkCharge(ctx);
    });

    if (ctx.traces.a2) {
      ctx.on('energyOverflow', ({ unit, amount }) => {
        if (me(unit)) self.resources[OVERFLOW] = Math.min(A2.overflow, (self.resources[OVERFLOW] ?? 0) + amount);
      });
      ctx.on('afterAction', ({ unit, slot }) => {
        if (!me(unit) || slot !== 'ult') return;
        const stored = self.resources[OVERFLOW] ?? 0;
        self.resources[OVERFLOW] = 0;
        if (stored > 0) api.gainEnergy(self, stored, { fixed: true });
      });
      ctx.on('energyChanged', ({ unit, delta }) => {
        if (me(unit) && delta > 0 && unit.energy >= api.maxEnergy(self) - 1e-9) api.dispel(self, 'debuff', 99);
      });
    }

    if (ctx.traces.a4) {
      api.addAura(self, 'mortenaxblade.a4', me, [
        { stat: 'tauntPct', value: () => (zone() ? A4.aggro : 0) },
        { stat: 'dmgReduction', value: () => (zone() ? A4.reduction : 0) },
        { stat: 'incomingHealBoost', value: () => (zone() ? A4.healing : 0) },
      ]);
    }

    if (ctx.traces.a6) {
      const otherNihility = () => api.allies(self, { includeDeparted: true }).some((u) => u.kind === 'character' && !me(u) && u.path === 'nihility');
      api.addAura(self, 'mortenaxblade.a6', team, [
        { stat: 'dmgBoost', value: () => (zone() ? A6.team + (ctx.eidolon >= 4 ? E4_TEAM : 0) : 0) },
        { stat: 'dmgBoost', value: () => (zone() && otherNihility() ? A6.ult : 0), when: { tags: ['ult'] } },
      ]);
      api.addAura(self, 'mortenaxblade.a6Self', me, [{ stat: 'dmgBoost', value: () => (zone() && !otherNihility() ? A6.self : 0) }]);
    }

    if (ctx.eidolon >= 2) api.addAura(self, 'mortenaxblade.e2', team, [{ stat: 'dmgBoost', value: E2.followUp, when: { tags: ['followUp'] } }]);

    // E6: 1 Charge for HP lost to DMG or consumed, then not again until the turn of some character, memosprite or enemy ends.
    if (ctx.eidolon >= 6) {
      let ready = true;
      const hurt = () => {
        if (!ready || !zone()) return;
        ready = false;
        gainCharge();
      };
      ctx.on('turnEnd', () => { ready = true; });
      ctx.on('attacked', ({ target, hpLost }) => { if (me(target) && hpLost > 0) hurt(); });
      ctx.on('hpReduced', ({ unit, cause }) => { if (me(unit) && cause === 'distributed') hurt(); });
      ctx.on('hpConsumed', ({ unit, amount }) => { if (me(unit) && amount > 0) hurt(); });
    }
  },

  policy: mortenaxPolicy,
};
