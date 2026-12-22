/**
 * Hanya — 4★ Harmony, Physical. Archetype: Skill Point battery and single-target SPD/ATK buffer. 1.5.
 *
 * Shows: a debuff that only one enemy holds and that COUNTS the team's actions on it (Burden: every
 * 2 Basic ATKs / Skills / Ultimates on it give 1 Skill Point, gone after 2 refunds), a DMG buff
 * given to whoever acts on that enemy (Talent), and an ally buff whose SPD is a share of HANYA's
 * SPD (her Ultimate).
 */
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, UnitState } from '../../core/types';
import { autoTargetEnemy, oncePerTurn, openingHit, randomEnemy } from '../runtime';

const BURDEN = 'hanya.burden';
const SANCTION = 'hanya.sanction';
const DECREE = 'hanya.decree';
const A2 = 'hanya.a2';
const E2 = 'hanya.e2';

/** Abilities that count for Burden and the Talent. */
const COUNTED = ['basic', 'enhancedBasic', 'skill', 'enhancedSkill', 'ult'];

/** The ally Hanya buffs: the one in data.skillTargetId (picked in the team planner), else the other character with the highest ATK. */
function supportTarget(ctx: KitContext): UnitState | undefined {
  const others = ctx.api.allies(ctx.self).filter((u) => u.id !== ctx.self.id && u.kind === 'character');
  const preferred = ctx.self.data.skillTargetId as string | undefined;
  return (
    others.find((u) => u.id === preferred) ??
    others.reduce<UnitState | undefined>((b, u) => (!b || ctx.api.total(u, 'atk') > ctx.api.total(b, 'atk') ? u : b), undefined)
  );
}

/** The enemy that holds Burden (only her latest target). */
function burdened(ctx: KitContext): UnitState | undefined {
  return ctx.api.enemies(ctx.self).find((e) => e.buffs.some((b) => b.def.id === BURDEN && b.sourceId === ctx.self.id));
}

/**
 * Put Burden on `target` (taken off any other enemy). `uses` = actions already counted: her Skill
 * counts as the first one (wiki). The counts live on the buff: data.uses, data.triggers.
 */
function applyBurden(ctx: KitContext, target: UnitState, uses: number): void {
  const { api, self } = ctx;
  for (const e of api.enemies(self)) if (api.getBuff(e, BURDEN)?.sourceId === self.id) api.removeBuff(e, BURDEN);
  const def: BuffDef = { id: BURDEN, name: 'Burden', kind: 'debuff', dispellable: true };
  api.addBuff(target, def, { source: self, data: { uses, triggers: 0 } });
}

/** One Basic ATK / Skill / Ultimate by `ally` on the Burden enemy. */
function countUse(ctx: KitContext, holder: UnitState, ally: UnitState): void {
  const { api, self } = ctx;
  const b = api.getBuff(holder, BURDEN);
  if (!b) return;
  b.data.uses = (b.data.uses ?? 0) + 1;
  if (b.data.uses < ctx.param('skill', 'every')) return;
  b.data.uses = 0;
  b.data.triggers = (b.data.triggers ?? 0) + 1;
  api.gainSP(1, self);
  if (ctx.traces.a2) api.addBuff(ally, { id: A2, name: 'Scrivener', kind: 'buff', duration: 1, modifiers: [{ stat: 'atkPct', value: 0.1 }] }, { source: self });
  if (ctx.traces.a6) api.gainEnergy(self, 2);
  if (b.data.triggers >= ctx.param('skill', 'triggers')) api.removeBuff(holder, BURDEN);
}

export const hanya: CharacterKit = {
  id: 'hanya',
  name: 'Hanya',
  rarity: 4,
  path: 'harmony',
  element: 'physical',
  meta: {
    gameVersion: '4.7',
    releasedIn: '1.5',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1215',
      'https://static.nanoka.cc/hsr/4.7/en/character/1215.json',
      'https://honkai-star-rail.fandom.com/wiki/Hanya',
    ],
    notes: [
      'No rework and no EX Eidolon (nanoka 4.7 live = 4.7.55 beta).',
      'Wiki: applying Burden with her Skill counts as the first of the 2 uses, so 1 more Basic ATK / Skill / Ultimate on it gives the first Skill Point.',
      'Confirmed by lee 2026-12-17: the Talent DMG +30% is given when the action starts, so it boosts the attack that triggers it (it lasts 2 turns of that ally; the turn it is given in does not count, engine rule).',
      'Confirmed by lee 2026-12-17: Ultimate SPD = 20% of Hanya\'s SPD when she casts it (snapshot).',
      'Confirmed by lee 2026-12-19: her own Skill on a new target does not get the Talent buff (Burden is put on after the hit), and applying Burden counts as 1 use, so the very next ally attack on it recovers the first Skill Point. On the enemy that already has Burden it gets the Talent buff, and the recast does NOT reset the counter: it adds 1 to it (it can recover a Skill Point itself). Only a Skill on a different enemy moves Burden and starts a fresh counter at 1.',
      'Confirmed by lee 2026-12-17: a killing hit on the Burden enemy does not count as a use; A4 gives 1 more Skill Point when the Burden enemy dies after 1 or fewer refunds.',
      'Toughness: Basic 10, Skill 20. Single hits (no split on the wiki).',
      'Confirmed by lee 2026-12-19: An attack "on" the Burden enemy = any Basic ATK, Skill or Ultimate that hits it, Blast and AoE included. Each attack counts once.',
      'Confirmed by lee 2026-12-19: E1 "once per turn" = once per Hanya turn. Kills by any attack of the buffed ally count, follow-ups included.',
      'Confirmed by lee 2026-12-19: Technique: Burden on a random enemy at the start, with 0 uses counted (no Skill was used). The technique hit\'s DMG is not simulated; if she starts the fight it reduces 20 Toughness (lee 2026-12-22).',
      'Confirmed by lee 2026-12-19: Default policy: Skill when there is a Skill Point (on the Burden enemy if any), else Basic ATK; Ultimate on the highest-ATK teammate (or self.data.skillTargetId) when it does not already have it.',
    ],
  },
  baseStats: { hp: 917.28, atk: 564.48, def: 352.8, spd: 110 },
  ultResource: { key: 'energy', label: 'Energy', cost: 140, max: 140 },
  buffTarget: { uses: 'Ultimate', auto: 'highest ATK' },

  abilities: {
    basic: {
      name: 'Oracle Brush',
      text: 'Deals Physical DMG equal to 100% of Hanya\'s ATK to one enemy.',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10 });
      },
    },
    skill: {
      name: 'Samsara, Locked',
      text:
        'Deals Physical DMG equal to 240% of Hanya\'s ATK to one enemy, then puts Burden on it. For every 2 Basic ATKs, Skills or Ultimates allies use on the Burden enemy, ' +
        'the team recovers 1 Skill Point. Only her latest target keeps Burden; it is removed after 2 Skill Points.',
      tags: ['skill'],
      target: 'singleEnemy',
      energy: 30,
      toughness: { main: 20 },
      params: { dmg: skill(2.4), every: flat(2), triggers: flat(2) },
      run(a) {
        a.hit(a.target, a.param('skill', 'dmg'), { toughness: 20 });
        // Recast on the enemy that already has Burden: +1 to its counter, no reset. A new target gets a
        // fresh Burden whose counter starts at 1 (the Skill counts as the first use) (lee 2026-12-19).
        const held = a.target.buffs.some((b) => b.def.id === BURDEN && b.sourceId === a.self.id);
        if (a.target.alive) {
          if (held) countUse(a, a.target, a.self);
          else applyBurden(a, a.target, 1);
        }
        if (a.eidolon >= 2) a.api.addBuff(a.self, { id: E2, name: 'Two Views', kind: 'buff', duration: 1, modifiers: [{ stat: 'spdPct', value: 0.2 }] }, { source: a.self });
      },
    },
    ult: {
      name: "Ten-Lords' Decree, All Shall Obey",
      text: 'One ally gains SPD equal to 20% of Hanya\'s SPD and ATK +60% for 2 turns.',
      tags: [],
      target: 'singleAlly',
      energy: 5,
      params: {
        atk: ult(0.6),
        turns: flat(2),
        spd: table([0.15, 0.155, 0.16, 0.165, 0.17, 0.175, 0.18125, 0.1875, 0.19375, 0.2, 0.205, 0.21, 0.215, 0.22, 0.225]),
      },
      run(a) {
        const spd = a.param('ult', 'spd') * a.api.total(a.self, 'spd');
        a.api.addBuff(
          a.target,
          { id: DECREE, name: "Ten-Lords' Decree", kind: 'buff', duration: a.param('ult', 'turns') + (a.eidolon >= 4 ? 1 : 0) },
          { source: a.self, modifiers: [{ stat: 'spdFlat', value: spd }, { stat: 'atkPct', value: a.param('ult', 'atk') }] },
        );
      },
    },
    talent: {
      name: 'Sanction',
      text: 'When an ally uses a Basic ATK, Skill or Ultimate on the Burden enemy, that ally\'s DMG +30% for 2 turns.',
      tags: [],
      target: 'none',
      params: { dmg: skill(0.3), turns: flat(2) },
    },
    technique: {
      name: 'Netherworld Judgment',
      text: 'At the start of the fight, a random enemy gets Burden, the same as from her Skill.',
      tags: [],
      target: 'none',
      params: {},
    },
  },

  attackTechnique: true,

  traces: {
    minor: { atkPct: 0.28, spdFlat: 9, hpPct: 0.1 },
    a2: { name: 'Scrivener', text: 'The ally who triggers Burden\'s Skill Point gets ATK +10% for 1 turn.' },
    a4: { name: 'Netherworld', text: 'If the Burden enemy is defeated after 1 or fewer Skill Points, the team recovers 1 more Skill Point.' },
    a6: { name: 'Reanimated', text: 'When Burden gives a Skill Point, Hanya regenerates 2 Energy.' },
  },

  eidolons: {
    1: { name: 'One Heart', text: 'When an ally with her Ultimate defeats an enemy, Hanya is Advanced by 15%. Once per turn.' },
    2: { name: 'Two Views', text: 'After using her Skill, Hanya\'s SPD +20% for 1 turn.' },
    3: { name: 'Three Temptations', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    4: { name: 'Four Truths', text: 'Her Ultimate lasts 1 more turn.' },
    5: { name: 'Five Skandhas', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    6: { name: 'Six Reverences', text: 'The Talent\'s DMG bonus is 10% higher.' },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const counted = (slot?: string) => !!slot && COUNTED.includes(slot);

    // Talent: an ally acting on the Burden enemy gets DMG +30% before the hits.
    ctx.on('beforeAttack', ({ unit, slot, targets }) => {
      if (unit.side !== self.side || !counted(slot)) return;
      const holder = burdened(ctx);
      if (!holder || !targets.some((t) => t.id === holder.id)) return;
      const dmg = ctx.param('talent', 'dmg') + (ctx.eidolon >= 6 ? 0.1 : 0);
      api.addBuff(unit, { id: SANCTION, name: 'Sanction', kind: 'buff', duration: ctx.param('talent', 'turns'), modifiers: [{ stat: 'dmgBoost', value: dmg }] }, { source: self });
    });

    // Burden count: after each counted attack that hit the Burden enemy. Her own Skill sets the count itself.
    ctx.on('afterAttack', ({ unit, slot, hits }) => {
      if (unit.side !== self.side || !counted(slot)) return;
      if (unit.id === self.id && slot === 'skill') return;
      const holder = burdened(ctx);
      if (!holder || !hits.some((h) => h.request.target.id === holder.id)) return;
      countUse(ctx, holder, unit);
    });

    // A4: the Burden enemy dies after 0 or 1 Skill Point refunds -> 1 more Skill Point.
    ctx.on('unitDefeated', ({ unit }) => {
      const b = unit.buffs.find((x) => x.def.id === BURDEN && x.sourceId === self.id);
      if (!b) return;
      if (ctx.traces.a4 && (b.data.triggers ?? 0) <= 1) api.gainSP(1, self);
    });

    // E1: a kill by the ally with her Ultimate advances Hanya by 15%, once per Hanya turn.
    if (ctx.eidolon >= 1) {
      const once = oncePerTurn(ctx, 'hanya.e1');
      ctx.on('unitDefeated', ({ unit, killer }) => {
        if (!killer || unit.side === self.side || !api.getBuff(killer, DECREE)) return;
        if (once()) api.advanceAction(self, 0.15, self);
      });
    }

    ctx.on('battleStart', () => {
      if (!ctx.techniqueUsed) return;
      openingHit(ctx);
      const t = randomEnemy(ctx);
      if (t) applyBurden(ctx, t, 0);
    });
  },

  policy: {
    chooseAction(ctx) {
      const target = burdened(ctx) ?? autoTargetEnemy(ctx);
      return ctx.api.sp > 0 ? { slot: 'skill', target } : { slot: 'basic', target };
    },
    wantsUlt(ctx) {
      const t = supportTarget(ctx);
      if (!t) return false;
      return ctx.api.getBuff(t, DECREE) ? false : t;
    },
  },
};
