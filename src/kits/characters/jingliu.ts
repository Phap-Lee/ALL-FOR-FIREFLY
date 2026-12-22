/**
 * Jingliu — 5★ Destruction, Ice. Archetype: Max HP scaling carry that drains her teammates' HP. 1.4.
 * Live kit = her REWORK (nanoka `enhanced["1"]`, the wiki's "Enhanced" tab): every ability scales with
 * Max HP, HP lost by the team gives "Moonlight" (CRIT DMG) and "Syzygy", and the Syzygy limit is 4.
 *
 * Shows: a stance entered by stacks (Spectral Transmigration at 2 Syzygy, +1 extra stack and a 100%
 * Action Advance), a Skill swapped for an Enhanced Skill that costs no Skill Points while in it,
 * a state that only ends at the END of her turn (wiki gameplay note), HP drained from teammates on
 * each attack (consumeHp with Jingliu as the cause), and a team-wide counter of "allies received DMG
 * or consumed HP" (20 = 1 Syzygy), counted once per attack per ally.
 */
import { basic, flat, skill, table } from '../../core/scaling';
import type { AbilityContext, BuffDef, CharacterKit, KitContext, StatModifier, UnitState } from '../../core/types';
import { applyDebuff, autoTargetEnemy } from '../runtime';
import { isTeamUnit } from '../helpers';

const SYZYGY = 'jingliu.syzygy';
const STATE = 'jingliu.spectralTransmigration';
const MOONLIGHT = 'jingliu.moonlight';
const E1 = 'jingliu.e1';
const E2 = 'jingliu.e2';
const FREEZE = 'jingliu.freeze';

/** Hit splits from the wiki ability pages (hitsplit). Moon On Glacial River's adjacent hits use the same split (confirmed by lee). */
const SPLIT = {
  basic: [0.3, 0.7],
  enhanced: [0.1, 0.1, 0.1, 0.2, 0.5],
};

const inState = (self: UnitState) => self.buffs.some((b) => b.def.id === STATE);
const syzygy = (self: UnitState) => Number(self.data.jlSyzygy ?? 0);
/** Syzygy limit: 4, E6 +1 while in Spectral Transmigration. */
const syzygyMax = (ctx: KitContext) => 4 + (ctx.eidolon >= 6 && inState(ctx.self) ? 1 : 0);

/** Set the Syzygy count (kept in self.data, shown as a neutral buff with stacks). */
function setSyzygy(ctx: KitContext, n: number): void {
  const { api, self } = ctx;
  const value = Math.max(0, Math.min(syzygyMax(ctx), n));
  self.data.jlSyzygy = value;
  if (value <= 0) {
    api.removeBuff(self, SYZYGY);
    return;
  }
  const b = api.getBuff(self, SYZYGY) ?? api.addBuff(self, { id: SYZYGY, name: 'Syzygy', kind: 'neutral', maxStacks: 5, dispellable: false }, { source: self });
  b.stacks = value;
}

/** Gain Syzygy. Reaching 2 outside the state enters Spectral Transmigration. */
function gainSyzygy(ctx: KitContext, n: number): void {
  setSyzygy(ctx, syzygy(ctx.self) + n);
  if (!inState(ctx.self) && syzygy(ctx.self) >= ctx.param('talent', 'need')) enterState(ctx);
}

/**
 * Enter Spectral Transmigration: +1 extra Syzygy (E6: limit +1 and 2 more), Action Advance 100%,
 * CRIT Rate +50%, A2 Effect RES +35%, A6 Ultimate DMG +20%, E6 Ice RES PEN +30%.
 */
function enterState(ctx: KitContext): void {
  const { api, self } = ctx;
  const mods: StatModifier[] = [{ stat: 'critRate', value: ctx.param('talent', 'cr') }];
  if (ctx.traces.a2) mods.push({ stat: 'effectRes', value: 0.35 });
  if (ctx.traces.a6) mods.push({ stat: 'dmgBoost', value: 0.2, when: { tags: ['ult'] } });
  if (ctx.eidolon >= 6) mods.push({ stat: 'iceResPen', value: 0.3 });
  api.addBuff(self, { id: STATE, name: 'Spectral Transmigration', kind: 'buff', dispellable: false }, { source: self, modifiers: mods });
  setSyzygy(ctx, syzygy(self) + 1 + (ctx.eidolon >= 6 ? 2 : 0));
  api.advanceAction(self, ctx.param('talent', 'advance'), self);
}

function exitState(ctx: KitContext): void {
  ctx.api.removeBuff(ctx.self, STATE);
  ctx.api.removeBuff(ctx.self, MOONLIGHT);
}

/** Moonlight: CRIT DMG +44% per stack (E4 +20% more), max 5, only while in the state. */
function gainMoonlight(ctx: KitContext): void {
  if (!inState(ctx.self)) return;
  const def: BuffDef = {
    id: MOONLIGHT, name: 'Moonlight', kind: 'buff', dispellable: false, maxStacks: ctx.param('talent', 'moonMax'),
    modifiers: [{ stat: 'critDmg', value: ctx.param('talent', 'cd') + (ctx.eidolon >= 4 ? 0.2 : 0) }],
  };
  ctx.api.addBuff(ctx.self, def, { source: ctx.self, stacks: 1 });
}

/**
 * An ally received DMG or consumed HP. `key` makes each attack count once per ally. Gives
 * 1 Moonlight in the state, and every 20 counts (state or not) 1 Syzygy.
 */
function allyHurt(ctx: KitContext, key: string): void {
  const seen = (ctx.self.data.jlSeen as Set<string> | undefined) ?? new Set<string>();
  ctx.self.data.jlSeen = seen;
  if (seen.has(key)) return;
  seen.add(key);
  gainMoonlight(ctx);
  const count = Number(ctx.self.data.jlCount ?? 0) + 1;
  ctx.self.data.jlCount = count;
  if (count % ctx.param('talent', 'every') === 0) gainSyzygy(ctx, 1);
}

/**
 * In the state, each attack drains 5% Max HP from every teammate, memosprites too (never below 1). One drain of the whole team =
 * one HP-loss packet (3.2, lee 2026-12-22: "when allies lose HP" effects such as Castorice's Talent count it once).
 */
function drainTeam(a: AbilityContext): void {
  if (!inState(a.self)) return;
  a.api.asOneHpLoss(() => {
    for (const u of a.api.allies(a.self)) {
      if (u.id === a.self.id || !isTeamUnit(u)) continue;
      a.api.consumeHp(u, a.param('talent', 'hpCost') * a.api.maxHp(u), 'Jingliu Crescent Transmigration', a.self);
    }
  });
}

/** E1: CRIT DMG +36% for 1 turn when using the Ultimate or Enhanced Skill (helps that attack too). */
function e1Buff(a: AbilityContext): void {
  if (a.eidolon < 1) return;
  a.api.addBuff(a.self, { id: E1, name: 'Moon Crashes Tianguan Gate', kind: 'buff', duration: 1, modifiers: [{ stat: 'critDmg', value: 0.36 }] }, { source: a.self });
}

/** E1: one extra Ice hit of 80% Max HP on the main target, after the attack's own hits. */
function e1Hit(a: AbilityContext, target: UnitState): void {
  if (a.eidolon >= 1 && target.alive) a.hit(target, 0.8, { scaling: 'hp', toughness: 0 });
}

/** Blast with a hit split: hit i lands on the main target, then on each adjacent enemy. */
function blastSplit(a: AbilityContext, split: number[], main: number, adj: number, tMain: number, tAdj: number): void {
  const adjacent = a.api.adjacent(a.target);
  for (const part of split) {
    if (a.target.alive) a.hit(a.target, main * part, { scaling: 'hp', toughness: tMain * part });
    for (const e of adjacent) if (e.alive) a.hit(e, adj * part, { scaling: 'hp', toughness: tAdj * part });
  }
}

export const jingliu: CharacterKit = {
  id: 'jingliu',
  name: 'Jingliu',
  rarity: 5,
  signatureLightCone: 'i-shall-be-my-own-sword',
  path: 'destruction',
  element: 'ice',
  meta: {
    gameVersion: '4.7',
    releasedIn: '1.4',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1212',
      'https://static.nanoka.cc/hsr/4.7/en/character/1212.json',
      'https://honkai-star-rail.fandom.com/wiki/Jingliu',
    ],
    notes: [
      'Reworked kit (nanoka enhanced["1"], wiki "Enhanced" tab): Max HP scaling, Moonlight from HP lost by the team, Syzygy limit 4, +1 extra Syzygy on entering Spectral Transmigration. Base stats and minor traces did not change.',
      'Ultimate and Moonlight CRIT DMG grow on the Skill curve (Ult 90% at Lv1, 180% at Lv10, 198% at Lv12); the state\'s CRIT Rate has its own table (40% .. 50% .. 55%). Checked level by level against nanoka.',
      'Wiki gameplay notes: she can use her Ultimate in the state, and the state only ends at the end of her turn when Syzygy is 0 (an Ultimate before that keeps her in).',
      'Hit splits from the wiki: Basic ATK 30/70, Moon On Glacial River 10/10/10/20/50. Transcendent Flash and the Ultimate are single hits. Toughness is split per hit like the damage.',
      'Teammates never drop below 1 HP from her drain (consumeHp), and it is a cost, not damage.',
      'Confirmed by lee 2026-12-17: Moon On Glacial River\'s adjacent hits use the same 5-hit split as the main target (the wiki gives one split).',
      'Confirmed by lee 2026-12-17: The team drain happens at the START of each attack in the state (Enhanced Skill and Ultimate), so its Moonlight already helps that attack.',
      'Confirmed by lee 2026-12-17: Moonlight and the 20-count both count each ally once per attack: an enemy hit (also a Fu Xuan distribution, which counts for Fu Xuan) or a drain that actually took HP. Jingliu herself counts as an ally. A drain on an ally already at 1 HP takes nothing and counts nothing.',
      'Confirmed by lee 2026-12-17: E1\'s extra hit (80% Max HP, Ice) lands once after the attack\'s own hits, deals no Toughness, and counts as part of that attack (Skill or Ultimate DMG).',
      'Confirmed by lee 2026-12-17: Default policy: Enhanced Skill in the state; otherwise Skill if there is a Skill Point, else Basic ATK. Ultimate whenever it is ready.',
      'Confirmed by lee 2026-12-17: The 20-count runs all fight, in the state or not.',
      'Confirmed by lee 2026-12-17: E2 (+80% DMG to the next Enhanced Skill) is used up by that Enhanced Skill.',
      'Confirmed by lee 2026-12-17: Technique: the Freeze is tried on every enemy at battle start (100% base chance, so Effect RES can stop it); a frozen enemy takes 80% of her Max HP as Ice Additional DMG at its turn start and loses that turn.',
      'Confirmed by lee 2026-12-22: her drain also takes 5% Max HP from every memosprite, and a memosprite\'s HP costs and enemy hits count for Moonlight and the 20-count like any ally\'s.',
      'Confirmed by lee 2026-12-22: HP Netherwing loses in place of an ally (Mooncocoon, 500%) counts for Moonlight and the 20-count, once per attack: an enemy hit on an ally at 1 HP gives 2 (the ally and Netherwing), her own drain on one gives 1 (only Netherwing lost HP).',
    ],
  },
  baseStats: { hp: 1435.896, atk: 679.14, def: 485.1, spd: 96 },
  ultResource: { key: 'energy', label: 'Energy', cost: 140, max: 140 },

  abilities: {
    basic: {
      name: 'Lucent Moonglow',
      text: 'Deals Ice DMG equal to 50% of Jingliu\'s Max HP to one enemy (2 hits, 30% + 70%).',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(0.5) },
      canUse: (ctx) => !inState(ctx.self),
      run(a) {
        const m = a.param('basic', 'dmg');
        for (const part of SPLIT.basic) if (a.target.alive) a.hit(a.target, m * part, { scaling: 'hp', toughness: 10 * part });
      },
    },
    skill: {
      name: 'Transcendent Flash',
      text: 'Deals Ice DMG equal to 150% of Jingliu\'s Max HP to one enemy and gains 1 Syzygy.',
      tags: ['skill'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 20 },
      params: { dmg: skill(1.5), syzygy: flat(1) },
      canUse: (ctx) => !inState(ctx.self),
      run(a) {
        a.hit(a.target, a.param('skill', 'dmg'), { scaling: 'hp', toughness: 20 });
        gainSyzygy(a, a.param('skill', 'syzygy'));
        // A4 Sword Champion: her next action comes 10% sooner.
        if (a.traces.a4) a.api.advanceAction(a.self, 0.1, a.self);
      },
    },
    enhancedSkill: {
      name: 'Moon On Glacial River',
      text:
        'Deals Ice DMG equal to 150% of Jingliu\'s Max HP to one enemy and 75% to adjacent enemies (5 hits: 10/10/10/20/50%). Consumes 1 Syzygy. ' +
        'Does not consume Skill Points. Only usable in Spectral Transmigration.',
      tags: ['skill'],
      target: 'blast',
      sp: 0,
      energy: 30,
      toughness: { main: 20, adjacent: 10 },
      params: { dmg: skill(1.5), adj: skill(0.75) },
      canUse: (ctx) => inState(ctx.self) && syzygy(ctx.self) > 0,
      run(a) {
        drainTeam(a);
        e1Buff(a);
        if (!a.api.isCopy(a.self)) setSyzygy(a, syzygy(a.self) - 1); // a Coup de Main copy (Cerydra, 3.5) is free
        const e2 = a.api.getBuff(a.self, E2) ? [{ stat: 'dmgBoost' as const, value: 0.8 }] : [];
        const main = a.param('enhancedSkill', 'dmg');
        const adj = a.param('enhancedSkill', 'adj');
        const adjacent = a.api.adjacent(a.target);
        for (const part of SPLIT.enhanced) {
          if (a.target.alive) a.hit(a.target, main * part, { scaling: 'hp', toughness: 20 * part, extraModifiers: e2 });
          for (const e of adjacent) if (e.alive) a.hit(e, adj * part, { scaling: 'hp', toughness: 10 * part, extraModifiers: e2 });
        }
        a.api.removeBuff(a.self, E2);
        e1Hit(a, a.target);
      },
    },
    ult: {
      name: 'Florephemeral Dreamflux',
      text:
        'Deals Ice DMG equal to 180% of Jingliu\'s Max HP to one enemy and 90% to adjacent enemies. Gains 1 Syzygy after the attack ends.',
      tags: ['ult'],
      target: 'blast',
      energy: 5,
      toughness: { main: 20, adjacent: 20 },
      params: { dmg: skill(1.8), adj: skill(0.9), syzygy: flat(1) },
      run(a) {
        drainTeam(a);
        e1Buff(a);
        blastSplit(a, [1], a.param('ult', 'dmg'), a.param('ult', 'adj'), 20, 20);
        e1Hit(a, a.target);
        gainSyzygy(a, a.param('ult', 'syzygy'));
        if (a.eidolon >= 2) a.api.addBuff(a.self, { id: E2, name: 'Crescent Shadows Qixing Dipper', kind: 'buff', dispellable: false }, { source: a.self });
      },
    },
    talent: {
      name: 'Crescent Transmigration',
      text:
        'At 2 Syzygy, Jingliu enters Spectral Transmigration: +1 extra Syzygy, Action Advanced 100%, CRIT Rate +50%, and only Moon On Glacial River can be used. ' +
        'Each of her attacks in it consumes 5% Max HP from every teammate. In it, each time an ally receives DMG or consumes HP she gains 1 Moonlight (CRIT DMG +44%, max 5). ' +
        'Syzygy max 4. At 0 Syzygy she leaves the state (at the end of her turn) and loses all Moonlight. Every 20 times allies receive DMG or consume HP, she gains 1 Syzygy.',
      tags: [],
      target: 'self',
      params: {
        hpCost: flat(0.05),
        cd: skill(0.44),
        moonMax: flat(5),
        need: flat(2),
        advance: flat(1),
        cr: table([0.4, 0.41, 0.42, 0.43, 0.44, 0.45, 0.4625, 0.475, 0.4875, 0.5, 0.51, 0.52, 0.53, 0.54, 0.55]),
        every: flat(20),
      },
    },
    technique: {
      name: 'Shine of Truth',
      text:
        'At the start of battle, Jingliu regenerates 15 Energy and gains 1 Syzygy, with a 100% base chance to Freeze enemies for 1 turn. Frozen enemies cannot act and take ' +
        'Ice Additional DMG equal to 80% of Jingliu\'s Max HP at the start of each turn.',
      tags: [],
      target: 'none',
      params: { energy: flat(15), syzygy: flat(1), chance: flat(1), turns: flat(1), dmg: flat(0.8) },
    },
  },

  traces: {
    minor: { critDmg: 0.373, spdFlat: 9, hpPct: 0.1 },
    a2: { name: 'Deathrealm', text: 'In Spectral Transmigration, Effect RES +35%.' },
    a4: { name: 'Sword Champion', text: 'After using Transcendent Flash, her next action is Advanced Forward by 10%.' },
    a6: { name: 'Frost Wraith', text: 'In Spectral Transmigration, Ultimate DMG +20%.' },
  },

  eidolons: {
    1: { name: 'Moon Crashes Tianguan Gate', text: 'Using the Ultimate or Enhanced Skill: CRIT DMG +36% for 1 turn, and 1 extra Ice hit of 80% of her Max HP on the main target.' },
    2: { name: 'Crescent Shadows Qixing Dipper', text: 'After using the Ultimate, the next Enhanced Skill deals 80% more DMG.' },
    3: { name: 'Halfmoon Gapes Mercurial Haze', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    4: { name: 'Lunarlance Shines Skyward Dome', text: 'In Spectral Transmigration, each Moonlight gives 20% more CRIT DMG.' },
    5: { name: 'Night Shades Astral Radiance', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    6: { name: 'Eclipse Hollows Corporeal Husk', text: 'Entering Spectral Transmigration: Syzygy limit +1 and 2 more Syzygy. In it, Ice RES PEN +30%.' },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const ally = (u: UnitState) => u.side === self.side && isTeamUnit(u);

    // Allies receiving DMG: an enemy hit (once per attack per ally), and Fu Xuan's distributed share.
    // One enemy attack is one HP-loss packet, so the packet number is the attack.
    ctx.on('attacked', ({ attacker, target, packet }) => {
      if (ally(target)) allyHurt(ctx, `${packet ?? `${api.av}|${attacker.id}`}|${target.id}`);
    });
    // Allies losing HP: the distributed share, and HP they consume (her own drain included). Each separate cost is its
    // own packet. What Netherwing takes over from an ally at 1 HP is in the packet that caused it, so Netherwing counts
    // once per attack however many allies it covers (lee 2026-12-22). A drain at 1 HP takes nothing and fires nothing.
    ctx.on('hpReduced', ({ unit, cause, packet }) => {
      if (ally(unit) && cause !== 'hit') allyHurt(ctx, `${packet}|${unit.id}`);
    });

    // The state ends at the end of her turn if Syzygy is 0 (wiki gameplay note).
    ctx.on('turnEnd', ({ unit }) => {
      if (unit.id === self.id && inState(self) && syzygy(self) <= 0) exitState(ctx);
    });

    // Technique: Freeze (frozen enemy takes Ice Additional DMG of 80% of her Max HP at its turn start).
    ctx.on('turnStart', ({ unit }) => {
      const f = unit.buffs.find((b) => b.def.id === FREEZE && b.sourceId === self.id);
      if (!f || !unit.alive) return;
      api.dealDamage({ source: self, target: unit, label: 'Jingliu Shine of Truth (Freeze)', tags: ['additional'], element: 'ice', scaling: 'hp', multiplier: ctx.param('technique', 'dmg') });
    });

    ctx.on('battleStart', () => {
      if (!ctx.techniqueUsed) return;
      api.gainEnergy(self, ctx.param('technique', 'energy'));
      gainSyzygy(ctx, ctx.param('technique', 'syzygy'));
      const freeze: BuffDef = { id: FREEZE, name: 'Frozen (Jingliu)', kind: 'debuff', duration: ctx.param('technique', 'turns'), flags: ['cc', 'frozen', 'skipTurn'] };
      for (const e of api.enemies(self)) applyDebuff(ctx, e, freeze, ctx.param('technique', 'chance'));
    });
  },

  policy: {
    chooseAction(ctx) {
      if (inState(ctx.self)) return { slot: 'enhancedSkill' };
      if (ctx.api.sp > 0) return { slot: 'skill', target: autoTargetEnemy(ctx) };
      return { slot: 'basic', target: autoTargetEnemy(ctx) };
    },
    wantsUlt: () => true,
  },
};
