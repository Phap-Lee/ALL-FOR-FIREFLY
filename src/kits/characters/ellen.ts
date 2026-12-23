/**
 * Ellen — 5★ Destruction, Ice. Archetype: Basic ATK damage dealer. She collects "Shark's Gotta Bite" from every attack of the team and spends it on
 * her Enhanced Basic ATK Ice Sea Diving, which costs no Skill Points. Her "Sharkboo" is a summon with its own turns. Together with Astra Yao both
 * Ultimates start a chain of extra Basic ATKs ("Zoned In on Zero", src/kits/zonedInOnZero.ts). 4.8. No rework and no EX Eidolon.
 *
 * Shows (4.8 engine additions, see docs/ENGINE.md 5zg):
 *  - Abilities used outside a turn as a chain (`api.queueAbilities`) and an extra turn that lets the Ultimate go first (`ultFirst`).
 *  - "Every ally that provides her with a buff" (`api.buffProviders`).
 * And, with tools that were already there:
 *  - A mark that is always on some enemy (Bite Mark, like Topaz's Proof of Debt).
 *  - A counter that turns what does not fit into Action Advance (`gainBite`).
 */
import { basic, flat, skill } from '../../core/scaling';
import type { AbilityContext, CharacterKit, DamageRequest, HitInfo, KitContext, RotationPolicy, StatModifier, UnitState } from '../../core/types';
import { onTeamAttack, pickRandom } from '../helpers';
import { BASIC_SLOTS, SKILL_SLOTS } from '../lightcones/common';
import { openingToughness, splitHits } from '../runtime';
import { ASTRA_YAO, BITE_MARK, LINKED_DIVE, LINK_BITE, LINK_ENDED, hasBiteMark, linkAfterEllen, linkPartner, markedTarget } from '../zonedInOnZero';

/** self.resources key: "Shark's Gotta Bite". */
export const BITE = 'sharksGottaBite';
/** self.resources key: "Revelry Instant" (E6). */
export const REVELRY = 'revelryInstant';
/** Buff id: E2's CRIT DMG for the next Ice Sea Diving. */
export const E2_CRIT = 'ellen.e2';
/** self.data keys: how often A4 advanced her since her last turn ended, what the Ice Sea Diving going on consumed. */
const ADVANCES = 'ellenAdvances';
const CONSUMED = 'ellenConsumed';

const DIVE_NEEDS = 3;
const SHARKBOO = 'Ellen Sharkboo';
/** Hit splits (wiki). */
const SKILL_SPLIT = [0.1, 0.1, 0.1, 0.1, 0.6];
const DIVE_SPLIT = [0.3, 0.7];
const SHARKBOO_SPLIT = [0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0.6];

const bite = (u: UnitState): number => u.resources[BITE] ?? 0;

/** Gain "Shark's Gotta Bite". A4: every point that does not fit advances her action by 10%, 2 times until her turn ends. */
function gainBite(ctx: KitContext, n: number): void {
  const { api, self } = ctx;
  const cap = ctx.param('talent', 'cap');
  for (let i = 0; i < n; i++) {
    if (bite(self) < cap) {
      self.resources[BITE] = bite(self) + 1;
      continue;
    }
    const used = Number(self.data[ADVANCES] ?? 0);
    if (!ctx.traces.a4 || used >= 2) continue;
    self.data[ADVANCES] = used + 1;
    api.advanceAction(self, 0.1, self);
  }
}

function mark(ctx: KitContext, target: UnitState): void {
  if (!target.alive) return;
  ctx.api.addBuff(
    target,
    {
      id: BITE_MARK, name: 'Bite Mark', kind: 'debuff', dispellable: false,
      modifiers: [{ stat: 'vulnerability', value: ctx.param('skill', 'basicVuln'), when: { tags: ['basic'] } }],
    },
    { source: ctx.self },
  );
}

/** "If there are no enemy targets in the Bite Mark state": the one with the highest current HP gets it. */
function ensureMark(ctx: KitContext): void {
  const foes = ctx.api.enemies(ctx.self);
  if (!ctx.self.alive || foes.length === 0 || foes.some(hasBiteMark)) return;
  mark(ctx, foes.reduce((best, u) => (u.hp > best.hp ? u : best)));
}

/** Sharkboo's attack: on its own turn, or right after an Ice Sea Diving (E2). */
function sharkbooAttack(ctx: KitContext): void {
  const { api, self } = ctx;
  const target = markedTarget(api, self) ?? api.autoTarget(self);
  if (!target) return;
  splitHits([{ target, multiplier: ctx.param('talent', 'dmg'), toughness: 10, split: SHARKBOO_SPLIT }], (t, multiplier, opts) =>
    api.dealDamage({ source: self, target: t, label: SHARKBOO, slot: 'talent', tags: ['followUp'], element: 'ice', scaling: 'atk', multiplier, bySummon: true, ...opts }),
  );
  api.gainEnergy(self, 5);
  if (ctx.traces.a6) gainBite(ctx, 1);
  if (ctx.eidolon >= 2) {
    gainBite(ctx, 1);
    api.addBuff(self, { id: E2_CRIT, name: 'Pinch a Smile at the Mirror', kind: 'buff', dispellable: false }, { source: self });
  }
}

/** Bonuses that belong to one Ice Sea Diving: E1, E2, E4, E6. */
function diveModifiers(ctx: KitContext): StatModifier[] {
  const { api, self, eidolon } = ctx;
  const mods: StatModifier[] = [];
  const pen = (eidolon >= 1 ? 0.2 : 0) + (eidolon >= 6 ? 0.2 : 0);
  if (pen) mods.push({ stat: 'iceResPen', value: pen });
  if (eidolon >= 4) mods.push({ stat: 'defIgnore', value: 0.24 });
  if (api.getBuff(self, E2_CRIT)) {
    mods.push({ stat: 'critDmg', value: 0.4 });
    api.removeBuff(self, E2_CRIT);
  }
  return mods;
}

function iceSeaDiving(a: AbilityContext): void {
  const { api, self, target } = a;
  const linked = self.data[LINKED_DIVE] === true;
  const consumed = linked ? 0 : bite(self);
  self.resources[BITE] = bite(self) - consumed;
  self.data[CONSUMED] = consumed;
  const extraModifiers = diveModifiers(a);
  const near = [target, ...api.adjacent(target)];
  mark(a, target);
  splitHits(
    near.map((t, i) => ({
      target: t,
      multiplier: a.param('enhancedBasic', i === 0 ? 'dmg' : 'adj'),
      toughness: i === 0 ? 20 : 10,
      split: DIVE_SPLIT,
    })),
    (t, multiplier, opts) => a.hit(t, multiplier, { ...opts, extraModifiers }),
  );
  const bounces = linked ? 3 : Math.max(0, consumed - DIVE_NEEDS);
  const multiplier = linked ? a.param('talent', 'linkBounce') : a.param('enhancedBasic', 'bounce');
  for (let i = 0; i < bounces; i++) {
    const living = near.filter((t) => t.alive);
    const t = pickRandom(api, living.length > 0 ? living : api.enemies(self));
    if (!t) return;
    const opts: Partial<DamageRequest> = { toughness: 5, extraModifiers };
    a.hit(t, multiplier, opts);
  }
}

/** E6: 1 "Revelry Instant" becomes an extra turn, in which her Ultimate may go first, and 6 "Shark's Gotta Bite". */
function revel(ctx: KitContext): void {
  const { api, self } = ctx;
  if ((self.resources[REVELRY] ?? 0) < 1) return;
  self.resources[REVELRY]! -= 1;
  gainBite(ctx, 6);
  api.queueExtraTurn(self, { label: 'Revelry Instant', front: true, ultFirst: true });
}

/** Ice Sea Diving whenever there are 3 "Shark's Gotta Bite", else Skill, else Basic ATK. Ultimate as soon as it is ready. */
const ellenPolicy: RotationPolicy = {
  chooseAction({ api, self }) {
    if (bite(self) >= DIVE_NEEDS) return { slot: 'enhancedBasic' };
    return api.sp > 0 ? { slot: 'skill' } : { slot: 'basic', target: markedTarget(api, self) };
  },
  wantsUlt: () => true,
};

export const ellen: CharacterKit = {
  id: 'ellen',
  name: 'Ellen',
  rarity: 5,
  signatureLightCone: 'no-shifts-on-rainy-days',
  path: 'destruction',
  element: 'ice',
  meta: {
    gameVersion: '4.8',
    releasedIn: '4.8',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1514',
      'https://static.nanoka.cc/hsr/4.8/en/character/1514.json',
      'https://honkai-star-rail.fandom.com/wiki/Ellen',
    ],
    notes: [
      'No Rework and no EX Eidolon. Numbers from nanoka 4.8; the wiki has the same.',
      'Zoned In on Zero is in src/kits/zonedInOnZero.ts, because both characters have it.',
      'Confirmed by lee 2026-12-23: Hidden table on nanoka: one internal version of Ice Sea Diving has 300% on the primary target at Lv. 6 instead of 400%, without any text. The sim uses the 400% of the text everywhere, in Zoned In on Zero too.',
      'Confirmed by lee 2026-12-23: Bite Mark is a debuff that always lands, stays until the enemy is gone and cannot be dispelled. Several enemies can have it at once; it does not stack. The first one comes at the start of the battle.',
      'Confirmed by lee 2026-12-23: Bite Mark: the enemy "with the highest current HP" is checked at the start of every turn of the team and before every action of the team (Sharkboo and memosprites too); on a tie the first in line gets it.',
      "Confirmed by lee 2026-12-23: Shark's Gotta Bite from the team's attacks comes when the attack starts: characters only (no memosprites, no summons), also for attacks outside a turn (Cadenza Cascade and Minuet Pianissimo of Zoned In on Zero). Ellen's own Basic ATK, Skill and Ultimate count, so her Skill gives 2 in total.",
      "Confirmed by lee 2026-12-23: Ice Sea Diving's random hits: each one goes to a random living enemy among the primary target and its neighbours; only when none of them is left it takes any other enemy. 5 Toughness each. They count as Basic ATK DMG.",
      'Confirmed by lee 2026-12-23: Ultimate: the 240% for enemies with Bite Mark is a hit of its own after the 400%, without Toughness reduction. No hit split is known for the Ultimate.',
      'Confirmed by lee 2026-12-23: Sharkboo: every attack gives Ellen 5 Energy (nanoka), the extra one from E2 too. Its SPD is 200 and Action Advance of the team does not reach it. Its DMG is Follow-Up ATK DMG of Ellen.',
      'Confirmed by lee 2026-12-23: Zoned In on Zero needs both on the field and able to act when the Ultimate ends. The chain comes right after the Ultimate, ahead of everything that waits. Its attacks aim at an enemy with Bite Mark; with several, the one with the most neighbours for a Blast.',
      'Confirmed by lee 2026-12-23: Zoned In on Zero: every Basic ATK of the chain is a normal use of it: it gives its own Energy and no Skill Point (nanoka says so) (Ice Sea Diving 20, Saw Teeth Trimming 20, Cadenza Cascade 30 and the Energy of Filigree Aria, Minuet Pianissimo 10) and sets off everything that reacts to a Basic ATK.',
      "Confirmed by lee 2026-12-23: Zoned In on Zero: Ice Sea Diving in the chain consumes nothing, so it never gives E1's Action Advance. E1's RES PEN, E2, E4 and E6 do work for it.",
      'Confirmed by lee 2026-12-23: Zoned In on Zero, order after Ellen\'s Ultimate: Ice Sea Diving, Sharkboo (E2), Minuet Pianissimo, Astra Yao\'s extra turn (her Ultimate first if it is ready, with its own chain), then Ellen\'s extra turn from E6.',
      'Confirmed by lee 2026-12-23: A2: a buff counts when it is on Ellen or reaches her as a team effect: light cones, relic sets and Traces of teammates too. Memosprites count as an ally target of their own when the buff is theirs. Debuffs on enemies do not count. It is checked for every hit.',
      'Confirmed by lee 2026-12-23: A4: the Action Advance also comes from points she gains outside her turn. The 2 times reset at the end of her real turns only, not after extra turns.',
      'Confirmed by lee 2026-12-23: A6 works for the extra Sharkboo attack from E2 too ("once per Sharkboo action").',
      'Confirmed by lee 2026-12-23: E2: the CRIT DMG is for the next Ice Sea Diving, a chain one too, all its hits. A second one while she still has it is lost.',
      'Confirmed by lee 2026-12-23: E6: the stack is used at the end of her real turn or when Zoned In on Zero is over, whichever comes first, 1 at a time. An extra turn does not use one at its end. The extra turn comes ahead of everything that waits.',
      'Confirmed by lee 2026-12-23: Technique: "after actively attacking an enemy to enter combat": the 3 points, the 10 Energy (boosted by Energy Regeneration Rate) and the DMG all need Ellen to start the fight. After a teammate\'s attack Technique nothing of it happens; support Techniques do not get in the way.',
      'Confirmed by lee 2026-12-23: Auto-play: Ice Sea Diving as soon as she has 3 Shark\'s Gotta Bite, else Skill when there is a Skill Point, else Basic ATK. Waiting for 4, 5 or 6 points was sometimes better, sometimes worse (-14% to +16%), and never better in every test fight.',
      'Confirmed by lee 2026-12-23: Auto-play: Ultimate as soon as it is ready. Waiting until Astra Yao\'s Zone is up changed almost nothing (+3% to -10%).',
      'Confirmed by lee 2026-12-23: Technique: as everywhere in the sim, the first character in lineup order with an attack Technique starts the fight, so Ellen has to stand in front of the others who have one.',
    ],
  },
  baseStats: { hp: 1203.048, atk: 756.756, def: 533.61, spd: 96 },
  ultResource: { key: 'energy', label: 'Energy', cost: 240, max: 240 },

  abilities: {
    basic: {
      name: 'Saw Teeth Trimming',
      text: "Deals Ice DMG equal to 100% of Ellen's ATK to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1) },
    },
    enhancedBasic: {
      name: 'Ice Sea Diving',
      text:
        "Needs 3 or more \"Shark's Gotta Bite\" and consumes all of it. Inflicts \"Bite Mark\" on the primary target, deals Ice DMG equal to 400% of Ellen's ATK to it and " +
        '240% to adjacent targets. For every point consumed beyond 3, deals 1 instance of Ice DMG equal to 200% of her ATK to one random enemy, prioritizing the primary target ' +
        'and its adjacent targets. Does not recover Skill Points.',
      tags: ['basic'],
      target: 'blast',
      sp: 0,
      energy: 20,
      toughness: { main: 20, adjacent: 10 },
      params: { dmg: basic(4), adj: basic(2.4), bounce: basic(2) },
      canUse: ({ self }) => bite(self) >= DIVE_NEEDS,
      run: iceSeaDiving,
    },
    skill: {
      name: 'Blizzard du Jour',
      text:
        "Gains 1 \"Shark's Gotta Bite\". Inflicts \"Bite Mark\" on one designated enemy: Basic ATK DMG taken +20%. Then deals Ice DMG equal to 400% of Ellen's ATK to it and 240% to " +
        'adjacent targets. At the start of an ally target\'s turn or when they take action, if no enemy has "Bite Mark", the enemy with the highest current HP gets it.',
      tags: ['skill'],
      target: 'blast',
      energy: 30,
      toughness: { main: 20, adjacent: 10 },
      params: { dmg: skill(4), adj: skill(2.4), bite: flat(1), basicVuln: skill(0.2) },
      run(a) {
        gainBite(a, a.param('skill', 'bite'));
        mark(a, a.target);
        const adj = a.api.adjacent(a.target);
        splitHits(
          [a.target, ...adj].map((t, i) => ({ target: t, multiplier: a.param('skill', i === 0 ? 'dmg' : 'adj'), toughness: i === 0 ? 20 : 10, split: SKILL_SPLIT })),
          a.hit,
        );
      },
    },
    ult: {
      name: 'Welcome to the Ice Age',
      text: 'Deals Ice DMG equal to 400% of Ellen\'s ATK to all enemies, and additionally 240% of her ATK to enemies in the "Bite Mark" state.',
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: { dmg: skill(4), marked: skill(2.4) },
      run(a) {
        for (const t of a.api.enemies(a.self)) a.hit(t, a.param('ult', 'dmg'), { toughness: 20 });
        for (const t of a.api.enemies(a.self).filter(hasBiteMark)) a.hit(t, a.param('ult', 'marked'));
      },
    },
    talent: {
      name: 'Better Call Bangboo / Zoned In on Zero',
      text:
        'Summons "Sharkboo" (SPD 200) when combat starts. On its turn it launches a Follow-Up ATK: Ice DMG equal to 600% of Ellen\'s ATK to one enemy, "Bite Mark" first. When an ally ' +
        "character uses a Basic ATK, Skill or Ultimate to attack, Ellen gains 1 \"Shark's Gotta Bite\" (max 6), not from Ice Sea Diving. With Astra Yao in the team: after Ellen's " +
        "Ultimate, dispels Crowd Control debuffs on Astra Yao, then Ice Sea Diving, Astra Yao's Minuet Pianissimo and 1 extra turn for her in which she can use her Ultimate. After Astra " +
        "Yao's Ultimate, dispels Crowd Control debuffs on Ellen, then Cadenza Cascade, Ellen's Saw Teeth Trimming (1 more \"Shark's Gotta Bite\") and Ice Sea Diving. This Ice Sea Diving " +
        "consumes no \"Shark's Gotta Bite\" and has 3 extra hits of 200%. Basic ATKs of the chain recover no Skill Points.",
      tags: ['followUp'],
      target: 'singleEnemy',
      toughness: { main: 10 },
      params: { spd: flat(200), dmg: skill(6), cap: flat(6), linkBounce: skill(2) },
    },
    technique: {
      name: 'Roaming Hunt',
      text: "After actively attacking an enemy to enter combat, gains 3 \"Shark's Gotta Bite\", regenerates 10 Energy and deals Ice DMG equal to 50% of Ellen's ATK to all enemies.",
      tags: ['technique'],
      target: 'allEnemies',
      toughness: { main: 20, all: 20 },
      params: { dmg: flat(0.5), bite: flat(3), energy: flat(10) },
    },
  },

  traces: {
    minor: { critRate: 0.187, iceDmgBoost: 0.144, spdFlat: 5 },
    a2: {
      name: 'Roaming Mode',
      text: 'For every ally target (excluding Ellen) that provides Ellen with at least 1 active buff, CRIT DMG +64%, up to 2 ally targets. With 2 of them, her DMG also increases by 48%.',
    },
    a4: {
      name: 'Diving Status',
      text: "When combat starts, gains 3 \"Shark's Gotta Bite\". For every point gained beyond the maximum her action advances by 10%, up to 2 times until her turn ends.",
    },
    a6: { name: 'Dining Etiquette', text: "After Sharkboo attacks, gains 1 \"Shark's Gotta Bite\", once per Sharkboo action." },
  },

  eidolons: {
    1: {
      name: 'Moods Packed and Ready',
      text: "When Ellen's turn starts, gains 4 \"Shark's Gotta Bite\". Ice Sea Diving's Ice RES PEN +20%. If it consumes 6 \"Shark's Gotta Bite\", her action advances by 25% after the attack.",
    },
    2: {
      name: 'Pinch a Smile at the Mirror',
      text: "After Ice Sea Diving, Sharkboo launches its Follow-Up ATK once. Every Sharkboo attack gives 1 more \"Shark's Gotta Bite\" and her next Ice Sea Diving CRIT DMG +40% (does not stack).",
    },
    3: { name: 'The Morning Melts Sweet', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    4: { name: 'A Heart Served All the Same', text: "Ice Sea Diving ignores 24% of the targets' DEF." },
    5: { name: 'The Ocean Swims Her Home', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    6: {
      name: 'Fed, Rested, and Left Alone',
      text:
        "Ice Sea Diving's Ice RES PEN +20%. After her Ultimate, gains 1 \"Revelry Instant\" (max 2). When Ellen's turn or Zoned In on Zero ends, consumes 1 to gain 1 extra turn in which she can " +
        "use her Ultimate, and 6 \"Shark's Gotta Bite\".",
    },
  },

  attackTechnique: true,

  setup(ctx) {
    const { api, self } = ctx;
    const me = (u: UnitState) => u.id === self.id;
    self.data[LINK_BITE] = () => gainBite(ctx, 1);
    self.data[LINK_ENDED] = () => revel(ctx);

    ctx.on('battleStart', () => {
      api.addSummon(self, {
        id: 'ellen.sharkboo', name: 'Sharkboo', spd: ctx.param('talent', 'spd'), label: SHARKBOO, tags: ['followUp'], slot: 'talent', onTurn: () => sharkbooAttack(ctx),
      });
      ensureMark(ctx);
      if (ctx.traces.a4) gainBite(ctx, 3);
      // Only when Ellen herself attacks to start the fight (lee 2026-12-23): after a teammate's attack Technique nothing of it happens.
      if (!ctx.techniqueUsed || !api.startsFight(self)) return;
      gainBite(ctx, ctx.param('technique', 'bite'));
      api.gainEnergy(self, ctx.param('technique', 'energy'));
      for (const target of api.enemies(self)) {
        api.dealDamage({
          source: self, target, label: 'Ellen Technique', slot: 'technique', tags: ['technique'], element: 'ice', scaling: 'atk',
          multiplier: ctx.param('technique', 'dmg'), toughness: openingToughness(ctx),
        });
      }
    });

    // Bite Mark is always somewhere.
    ctx.on('turnStart', ({ unit }) => { if (unit.side === self.side) ensureMark(ctx); });
    ctx.on('beforeAction', ({ unit }) => { if (unit.side === self.side) ensureMark(ctx); });

    // Talent: 1 point for every Basic ATK, Skill or Ultimate an ally character attacks with. Ice Sea Diving gives none.
    onTeamAttack(ctx, ({ unit, slot }) => {
      if (unit.kind !== 'character' || !slot || (me(unit) && slot === 'enhancedBasic')) return;
      if (BASIC_SLOTS.includes(slot) || SKILL_SLOTS.includes(slot) || slot === 'ult') gainBite(ctx, 1);
    });

    ctx.on('turnStart', ({ unit }) => { if (me(unit) && ctx.eidolon >= 1) gainBite(ctx, 4); });
    ctx.on('turnEnd', ({ unit }) => {
      if (!me(unit)) return;
      self.data[ADVANCES] = 0;
      revel(ctx);
    });

    ctx.on('afterAction', ({ unit, slot, kind }) => {
      if (!me(unit)) return;
      if (slot === 'enhancedBasic') {
        if (ctx.eidolon >= 1 && self.data[CONSUMED] === ctx.param('talent', 'cap')) api.advanceAction(self, 0.25, self);
        if (ctx.eidolon >= 2) api.queueFollowUp(self, { label: SHARKBOO, tags: ['followUp'], slot: 'talent', run: () => sharkbooAttack(ctx) }, { front: true });
      }
      if (slot !== 'ult' || kind !== 'ult') return;
      if (ctx.eidolon >= 6) self.resources[REVELRY] = Math.min(2, (self.resources[REVELRY] ?? 0) + 1);
      const astra = linkPartner(ctx, ASTRA_YAO);
      if (astra) linkAfterEllen(api, self, astra);
    });

    if (ctx.traces.a2) {
      const givers = (hit?: HitInfo) => Math.min(2, api.buffProviders(self, hit).length);
      api.addAura(self, 'ellen.a2', me, [
        { stat: 'critDmg', value: (q) => 0.64 * givers(q.hit) },
        { stat: 'dmgBoost', value: (q) => (givers(q.hit) >= 2 ? 0.48 : 0) },
      ]);
    }
  },

  policy: ellenPolicy,
};
