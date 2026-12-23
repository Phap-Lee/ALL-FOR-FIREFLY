/**
 * Gilgamesh — 5★ Destruction, Lightning. Archetype: DPS whose SPD grows with every action of the team, and who buffs teammates with a big
 * Energy bar, 4.4 (Fate collaboration). No rework and no EX Eidolon (nanoka 4.8 live, the same numbers as 4.7).
 *
 * How he works:
 *  - He is never controlled: Basic ATK by himself until "Interest" reaches 10 for the first time, from then on only his Skill.
 *  - Every action of another ally is 1 Interest = SPD +10%. Using the Skill clears it, so he races through the action order between Skills.
 *  - His Ultimate costs 360 Energy; teammates' Ultimates pay a part of theirs into it.
 *  - With Saber in the team, every 8 attacks of the two launch a Joint Follow-Up ATK that sets up her next Ultimate.
 */
import { basic, flat, skill, ult } from '../../core/scaling';
import type { CharacterKit, KitContext, RotationPolicy, StatModifier, UnitState } from '../../core/types';
import { cannotAct, isDeparted } from '../../core/types';
import { isTeamUnit, ultEnergySpent } from '../helpers';
import { autoTargetEnemy, multiHit, randomEnemy, splitHits } from '../runtime';

const NAME = 'Gilgamesh';
/** Buff ids */
export const ACKNOWLEDGEMENT = 'gilgamesh.kingsAcknowledgement';
export const BURDEN = 'gilgamesh.kingsBurden';
export const INTEREST = 'gilgamesh.interest';
export const PIQUED = 'gilgamesh.interestPiqued';
export const HAUTEUR = 'gilgamesh.herosHauteur';
export const GOLDEN_RULE = 'gilgamesh.goldenRule';
export const SABER_ULT = 'gilgamesh.saberNextUlt';
export const JOINT = 'I Grant You Permission To Strike';
/** self.data keys */
export const TALLY = 'gilgameshAttackTally';
const JOINT_WAITS = 'gilgameshJointWaits';

const A2 = { interest: 2, energy: 0.3 };
const A4 = { critDmg: 0.25, stacks: 6 };
const A6 = { base: 0.2, from: 140, per: 0.01, max: 1 };
const E1 = { atk: 0.6, energy: 40 };
const E2 = { interest: 5, main: 1, adjacent: 0.5 };
const E4_ERR = 0.2;
const E6 = { bounce: 0.8, resPen: 0.2, stacks: 3, critDmg: 1 };

/** Hit splits (wiki). */
const BASIC_SPLIT = [0.3, 0.3, 0.4];
const SKILL_SPLIT = [0.1, 0.1, 0.2, 0.2, 0.4];
const JOINT_SPLIT = [0.18, 0.18, 0.18, 0.46];

const stacksOf = (u: UnitState, id: string): number => u.buffs.find((b) => b.def.id === id)?.stacks ?? 0;
export const interestOf = (u: UnitState): number => stacksOf(u, INTEREST);
export const isPiqued = (u: UnitState): boolean => stacksOf(u, PIQUED) > 0;

function gainInterest(ctx: KitContext, n: number): void {
  const { api, self } = ctx;
  if (n <= 0 || !self.alive) return;
  api.addBuff(self, { id: INTEREST, name: 'Interest', kind: 'buff', dispellable: false, maxStacks: Infinity, modifiers: [{ stat: 'spdPct', value: ctx.param('talent', 'spd') }] }, { source: self, stacks: n });
  if (ctx.traces.a4) {
    api.addBuff(self, { id: HAUTEUR, name: "Hero's Hauteur", kind: 'buff', dispellable: false, maxStacks: A4.stacks, modifiers: [{ stat: 'critDmg', value: A4.critDmg }] }, { source: self, stacks: n });
  }
  if (!isPiqued(self) && interestOf(self) >= ctx.param('talent', 'piquedAt')) {
    api.addBuff(self, { id: PIQUED, name: 'Interest Piqued!', kind: 'neutral', dispellable: false }, { source: self });
  }
}

function acknowledge(ctx: KitContext): void {
  // The DEF ignore is an aura (setup), because E1 gives it to the teammates too.
  ctx.api.addBuff(ctx.self, {
    id: ACKNOWLEDGEMENT, name: "King's Acknowledgement", kind: 'buff', duration: ctx.param('skill', 'turns'),
    modifiers: ctx.eidolon >= 1 ? [{ stat: 'atkPct', value: E1.atk }] : [],
  }, { source: ctx.self });
}

/** There is nothing to choose in his turns: Basic ATK, and only the Skill once his Interest was at 10. */
const gilgameshPolicy: RotationPolicy = {
  chooseAction: (ctx) => (isPiqued(ctx.self) ? { slot: 'skill' } : { slot: 'basic', target: autoTargetEnemy(ctx) }),
  wantsUlt: () => true,
};

export const gilgamesh: CharacterKit = {
  id: 'gilgamesh',
  name: NAME,
  rarity: 5,
  signatureLightCone: 'i-am-as-you-behold',
  path: 'destruction',
  element: 'lightning',
  meta: {
    gameVersion: '4.8',
    releasedIn: '4.4',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1509',
      'https://static.nanoka.cc/hsr/4.8/en/character/1509.json',
      'https://honkai-star-rail.fandom.com/wiki/Gate_of_Babylon',
      'https://honkai-star-rail.fandom.com/wiki/Enuma_Elish',
      'https://honkai-star-rail.fandom.com/wiki/Energy_Regeneration_Rate',
    ],
    notes: [
      "Confirmed by lee 2026-12-23: \"When another ally target takes action\" (1 Interest): every action of another character or memosprite, as for Yukong's A6: turns, extra turns, Ultimates, Follow-Up ATKs and Counters. Summons that cannot be targeted (Numby, the Lightning-Lord, Fuyuan, Souldragon) and Techniques do not count. It comes when the action is over.",
      "Confirmed by lee 2026-12-23: A teammate's Ultimate is 3 Interest: 1 for the action and 2 more from A2 (\"additionally\").",
      "Confirmed by lee 2026-12-23: Interest has no maximum, and each point is SPD +10% of his base SPD, at once. Hero's Hauteur (CRIT DMG) stops at 6 points and stays for the whole battle.",
      "Confirmed by lee 2026-12-23: The Skill clears the Interest when it is over. In the Basic ATK phase nothing clears it. Reaching 10 does not advance him by itself.",
      "Confirmed by lee 2026-12-23: King's Burden does not stack: every teammate's Ultimate starts its 3 turns again.",
      "Confirmed by lee 2026-12-23: A2's Energy is 30% of what the teammate's Ultimate really consumed (Argenti's big one: 180), not raised by Energy Regeneration Rate. An Ultimate without Energy (Acheron, Feixiao) gives him 2 Interest and no Energy.",
      "Confirmed by lee 2026-12-23: A6 reaches memosprites with the basic 20%, because they have no Max Energy. He gets it himself: +120% ATK and CRIT DMG with his 360.",
      "Confirmed by lee 2026-12-23: With Saber: every attack of either counts 1, a Follow-Up ATK too. The Joint Follow-Up ATK waits at the back of the action queue, needs both on the field, and sets the tally to 0 at the end, so its own two attacks and any while it waits are lost.",
      "Confirmed by lee 2026-12-23: The Joint Follow-Up ATK is one action of Gilgamesh with two attacks, Saber first (the wiki's gameplay notes; the text only names Gilgamesh first). Each one's damage is his or her own.",
      "Confirmed by lee 2026-12-23: Saber's 200%: for all DMG of her next Ultimate. It waits without a time limit and does not stack.",
      "Confirmed by lee 2026-12-23: E1's DEF ignore reaches memosprites. E6's RES PEN is only for characters, as its text says.",
      "Confirmed by lee 2026-12-23: E6: Golden Rule counts teammates' Ultimates from the start of each one and is used up after his own.",
      "Confirmed by lee 2026-12-23: Technique: 200% to everyone without Toughness Reduction (neither nanoka nor the wiki lists any). It does not count as the attack that starts the fight, so a teammate's attack Technique can.",
      "Confirmed by lee 2026-12-23: Auto-play: his turns cannot be chosen. The Basic ATK goes at the team's focus target, the Skill follows the usual Blast rule (biggest enemy, then most targets). Ultimate as soon as it is ready.",
      'No rework ("enhanced") kit and no EX Eidolon on nanoka; 4.7 and 4.8 have the same numbers.',
      'Energy (nanoka sp_base): Basic ATK 20, Skill 30, Ultimate 5, Joint Follow-Up ATK 10 (for him).',
      'Toughness (nanoka show_stance_list / 3, wiki): Basic ATK 10, Skill 20 + 10 adjacent, Ultimate 40 to all + 2 per random hit, Joint Follow-Up ATK 10 per character. The Technique has none.',
      'Hit splits (wiki): Basic ATK 30% + 30% + 40%, Skill 10% + 10% + 20% + 20% + 40%, Joint Follow-Up ATK 18% + 18% + 18% + 46% (Gilgamesh) and 1 hit (Saber).',
      "His Skill uses no Skill Point (nanoka). The wiki's list of Energy that Energy Regeneration Rate does not raise names Epic's Opening, He Who Saw the Deep and Saber's 120.",
    ],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 1125.432, atk: 717.948, def: 509.355, spd: 97 },
  ultResource: { key: 'energy', label: 'Energy', cost: 360, max: 360 },

  abilities: {
    basic: {
      name: 'Halfhearted Blow',
      text: "Deals Lightning DMG equal to 100% of Gilgamesh's ATK to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1) },
      run(a) {
        multiHit(a, a.target, a.param('basic', 'dmg'), BASIC_SPLIT, { toughness: 10 });
      },
    },
    skill: {
      name: 'Gate of Babylon',
      text:
        'Costs no Skill Point. Gains "King\'s Acknowledgement" for 3 turns: his DMG ignores 30% of the target\'s DEF. Then deals Lightning DMG equal to 280% of Gilgamesh\'s ATK to one designated enemy and 140% to adjacent targets.',
      tags: ['skill'],
      target: 'blast',
      sp: 0,
      energy: 30,
      toughness: { main: 20, adjacent: 10 },
      params: { dmg: skill(2.8), adj: skill(1.4), def: skill(0.3), turns: flat(3) },
      run(a) {
        acknowledge(a);
        const e2 = a.eidolon >= 2;
        splitHits([
          { target: a.target, multiplier: a.param('skill', 'dmg') + (e2 ? E2.main : 0), toughness: 20, split: SKILL_SPLIT },
          ...a.api.adjacent(a.target).map((target) => ({ target, multiplier: a.param('skill', 'adj') + (e2 ? E2.adjacent : 0), toughness: 10, split: SKILL_SPLIT })),
        ], a.hit);
        if (a.eidolon >= 1) a.api.gainEnergy(a.self, E1.energy, { fixed: true });
      },
    },
    ult: {
      name: 'Enuma Elish',
      text: "Deals Lightning DMG equal to 400% of Gilgamesh's ATK to all enemies, and 10 more hits of 100% on random enemies.",
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 40, all: 40 },
      params: { dmg: skill(4), bounce: skill(1), bounces: flat(10) },
      run(a) {
        for (const e of a.api.enemies(a.self)) a.hit(e, a.param('ult', 'dmg'), { toughness: 40 });
        for (let i = 0; i < a.param('ult', 'bounces'); i++) {
          const target = randomEnemy(a);
          if (!target) break;
          a.hit(target, a.param('ult', 'bounce') + (a.eidolon >= 6 ? E6.bounce : 0), { toughness: 2 });
        }
      },
    },
    talent: {
      name: 'Amuse Me to the Fullest / I Grant You Permission To Strike',
      text:
        'When a teammate uses their Ultimate, his Ultimate DMG +40% for 3 turns. Uses his Basic ATK by himself at the start of his turn. When another ally target takes action, gains 1 "Interest", each SPD +10%. When it first reaches 10, he can only use his Skill for the rest of the battle; using it clears the Interest. ' +
        "With Saber: every attack of either adds 1 to a tally. At 8 both launch a Joint Follow-Up ATK on all enemies, Wind DMG equal to 600% of Saber's ATK and Lightning DMG equal to 400% of Gilgamesh's ATK. He gains 3 Interest, Saber a fixed 120 Energy, and her next Ultimate deals 200% of the original DMG.",
      tags: ['followUp'],
      target: 'allEnemies',
      energy: 10,
      toughness: { main: 10, all: 10 },
      params: {
        ultDmg: skill(0.4), turns: flat(3), spd: flat(0.1), piquedAt: flat(10),
        tally: flat(8), joint: skill(4), jointSaber: skill(6), interest: flat(3), saberEnergy: flat(120), saberUlt: ult(2),
      },
    },
    technique: {
      name: 'Enkidu',
      text: "After entering combat, deals Lightning DMG equal to 200% of Gilgamesh's ATK to all enemies and gains 3 Interest.",
      tags: ['technique'],
      target: 'allEnemies',
      params: { dmg: flat(2), interest: flat(3) },
    },
  },

  actsAutomatically: () => true,

  traces: {
    minor: { critRate: 0.187, atkPct: 0.18, lightningDmgBoost: 0.08 },
    a2: { name: "Epic's Opening", text: 'His Ultimate gives 2 Interest. When another ally character uses their Ultimate, he gains 2 Interest and fixed Energy equal to 30% of the Energy it consumed.' },
    a4: { name: "Hero's Hauteur", text: 'Every point of Interest gained in the battle gives CRIT DMG +25%, up to 6 times.' },
    a6: { name: "Hegemon's Strife", text: "While he is on the field, all allies' ATK +20% and CRIT DMG +20%. Max Energy above 140 adds 1% to both per point, at most 100%." },
  },

  eidolons: {
    1: { name: 'He Who Saw the Deep', text: "King's Acknowledgement's DEF ignore also applies to teammates and gives him ATK +60%. His Skill regenerates a fixed 40 Energy more." },
    2: { name: 'Wisdom That Encompassed All', text: '5 Interest when entering combat and 5 more from his Ultimate. Skill multiplier +100% on the main target, +50% on adjacent ones.' },
    3: { name: 'Journey That Spanned Far', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    4: { name: 'King Who Bowed to None', text: 'Energy Regeneration Rate +20%.' },
    5: { name: 'Sword That Parted Gods from Man', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    6: { name: 'Soul That Bore Friendship', text: "The random hits of his Ultimate deal 80% more of his ATK. While he is on the field, ally characters' All-Type RES PEN +20%. A teammate's Ultimate gives 1 \"Golden Rule\" (max 3); his Ultimate consumes them, each CRIT DMG +100% for that Ultimate." },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const me = (u: UnitState) => u.id === self.id;
    const onField = () => self.alive && !isDeparted(self);
    const team = (u: UnitState) => u.side === self.side && isTeamUnit(u);
    self.data[TALLY] = 0;
    self.data[JOINT_WAITS] = false;

    api.addAura(self, ACKNOWLEDGEMENT, (u) => (ctx.eidolon >= 1 ? team(u) : me(u)) && !!api.getBuff(self, ACKNOWLEDGEMENT), [{ stat: 'defIgnore', value: ctx.param('skill', 'def') }]);
    if (ctx.traces.a6) {
      const share: StatModifier['value'] = ({ holder }) => A6.base + Math.min(A6.max, Math.max(0, api.maxEnergy(holder) - A6.from) * A6.per);
      api.addAura(self, 'gilgamesh.a6', (u) => team(u) && onField(), [{ stat: 'atkPct', value: share }, { stat: 'critDmg', value: share }]);
    }
    if (ctx.eidolon >= 4) api.addAura(self, 'gilgamesh.e4', me, [{ stat: 'energyRegen', value: E4_ERR }]);
    if (ctx.eidolon >= 6) api.addAura(self, 'gilgamesh.e6', (u) => u.side === self.side && u.kind === 'character' && onField(), [{ stat: 'resPen', value: E6.resPen }]);

    ctx.on('battleStart', () => {
      if (ctx.eidolon >= 2) gainInterest(ctx, E2.interest);
      if (!ctx.techniqueUsed) return;
      for (const t of api.enemies(self)) {
        api.dealDamage({ source: self, target: t, label: `${NAME} Enkidu`, tags: ['technique'], element: 'lightning', scaling: 'atk', multiplier: ctx.param('technique', 'dmg'), toughness: 0 });
      }
      gainInterest(ctx, ctx.param('technique', 'interest'));
    });

    // Ultimates: his own and the teammates'.
    const spentOnUlt = ultEnergySpent(ctx);
    ctx.on('beforeAction', ({ unit, slot, kind }) => {
      if (slot !== 'ult' || kind !== 'ult' || unit.side !== self.side || unit.kind !== 'character' || !self.alive) return;
      if (me(unit)) {
        gainInterest(ctx, (ctx.traces.a2 ? A2.interest : 0) + (ctx.eidolon >= 2 ? E2.interest : 0));
        return;
      }
      api.addBuff(self, { id: BURDEN, name: "King's Burden", kind: 'buff', duration: ctx.param('talent', 'turns'), modifiers: [{ stat: 'dmgBoost', value: ctx.param('talent', 'ultDmg'), when: { tags: ['ult'] } }] }, { source: self });
      if (ctx.eidolon >= 6) {
        api.addBuff(self, { id: GOLDEN_RULE, name: 'Golden Rule', kind: 'buff', dispellable: false, maxStacks: E6.stacks, modifiers: [{ stat: 'critDmg', value: E6.critDmg, when: { tags: ['ult'] } }] }, { source: self });
      }
    });

    // The Lightning-Lord, Numby and the like act under their owner's name, but they are no ally target.
    let summonActs = false;
    ctx.on('summonTurnStart', () => { summonActs = true; });
    ctx.on('summonTurnEnd', () => { summonActs = false; });
    ctx.on('afterAction', ({ unit, slot, kind }) => {
      if (me(unit)) {
        if (slot === 'skill' && !api.isCopy(self)) api.removeBuff(self, INTEREST);
        if (slot === 'ult') api.removeBuff(self, GOLDEN_RULE);
        return;
      }
      if (unit.defId === 'saber' && slot === 'ult') api.removeBuff(unit, SABER_ULT);
      if (!team(unit) || kind === 'technique' || summonActs) return;
      gainInterest(ctx, 1);
      if (ctx.traces.a2 && slot === 'ult' && kind === 'ult' && unit.kind === 'character') {
        gainInterest(ctx, A2.interest);
        api.gainEnergy(self, A2.energy * spentOnUlt(unit), { fixed: true });
      }
    });

    // I Grant You Permission To Strike.
    ctx.on('afterAttack', ({ unit }) => {
      const saber = api.allies(self, { includeDeparted: true }).find((u) => u.defId === 'saber');
      if (!saber) return;
      if (me(unit) || unit.id === saber.id) self.data[TALLY] = Number(self.data[TALLY]) + 1;
      if (self.data[JOINT_WAITS] || Number(self.data[TALLY]) < ctx.param('talent', 'tally')) return;
      if (!self.alive || !saber.alive || cannotAct(self) || cannotAct(saber)) return;
      self.data[JOINT_WAITS] = true;
      queueJoint(ctx, saber);
    });
  },

  policy: gilgameshPolicy,
};

/** Saber hits first, then Gilgamesh (wiki). */
function queueJoint(ctx: KitContext, saber: UnitState): void {
  const { api, self } = ctx;
  const part = (unit: UnitState, element: 'wind' | 'lightning', multiplier: number, split: number[]) => {
    const label = `${unit.name} ${JOINT}`;
    return {
      unit,
      label,
      run: () => {
        splitHits(api.enemies(self).map((target) => ({ target, multiplier, toughness: 10, split })), (target, m, opts) =>
          api.dealDamage({ source: unit, target, label, slot: 'talent', tags: ['followUp'], element, scaling: 'atk', multiplier: m, ...opts }));
      },
    };
  };
  api.queueFollowUp(self, {
    label: `${NAME} ${JOINT}`,
    tags: ['followUp'],
    run: () => {},
    joint: {
      parts: [part(saber, 'wind', ctx.param('talent', 'jointSaber'), [1]), part(self, 'lightning', ctx.param('talent', 'joint'), JOINT_SPLIT)],
      after: () => {
        gainInterest(ctx, ctx.param('talent', 'interest'));
        api.gainEnergy(self, 10);
        if (saber.alive) {
          api.gainEnergy(saber, ctx.param('talent', 'saberEnergy'), { fixed: true, by: self });
          api.addBuff(saber, { id: SABER_ULT, name: JOINT, kind: 'buff', dispellable: false, modifiers: [{ stat: 'finalDmgBoost', value: ctx.param('talent', 'saberUlt') - 1, when: { tags: ['ult'] } }] }, { source: self });
        }
        self.data[TALLY] = 0;
        self.data[JOINT_WAITS] = false;
      },
    },
  });
}
