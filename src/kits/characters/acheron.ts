/**
 * Acheron — 5★ Nihility, Lightning. Archetype: debuff-fed Ultimate DPS. 2.1 (no rework on nanoka;
 * EX Eidolon "A Glance Through Rime to Bone" came in 4.7).
 *
 * Shows:
 *  - An Ultimate paid with a custom resource that never comes from Energy (Slashed Dream, 9 points),
 *    and points past the limit turned into stacks of another state (Red Oni -> Quadrivalent Ascendance).
 *  - "When any unit inflicts a debuff while using an ability, once per ability use": an ACTION WINDOW
 *    opened at `beforeAction` and closed at `afterAction`, collecting `buffApplied` debuffs on enemies.
 *  - A field-wide mark with a shared limit (Crimson Knot, 9 stacks in total) that moves to another enemy
 *    when its holder dies.
 *  - A separate final multiplier on her damage (The Abyss: "increases to 160% of the original DMG"),
 *    set in `beforeHit` with `req.finalMultiplier` (engine addition of the 2.1 batch).
 *  - Hits that reduce Toughness regardless of Weakness (`ignoreWeakness`) and count as Ultimate DMG.
 *  - A Follow-Up ATK from her EX Eidolon, once per turn, after teammates attack a Crimson Knot holder.
 */
import { basic, flat, skill, ult } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, UnitState } from '../../core/types';
import { autoTargetEnemy, isDebuffed, openingToughness, pickRandom, randomEnemy, splitHits } from '../runtime';

const SD = 'slashedDream';
const SD_MAX = 9;
const KNOT = 'acheron.crimsonKnot';
const KNOT_TOTAL_MAX = 9;
const QA = 'acheron.quadrivalentAscendance';
const RES_DOWN = 'acheron.resDown';
const THUNDER_CORE = 'acheron.thunderCore';
const E4_VULN = 'acheron.e4';

/** EX Eidolon numbers (nanoka ex_ranks 130801: [3, 1, 1, 0.8]). */
const EX = { aoe: 3, sd: 1, perTurn: 1, bounce: 0.8, bounces: 6, toughness: 10 };

/** Crimson Knot: a mark, not a debuff (her Skill would otherwise feed her own Talent), cannot be removed by enemies. */
const KNOT_DEF: BuffDef = { id: KNOT, name: 'Crimson Knot', kind: 'neutral', dispellable: false, maxStacks: KNOT_TOTAL_MAX };

export const knots = (u: UnitState) => u.buffs.find((b) => b.def.id === KNOT)?.stacks ?? 0;

/** The ability-use window her Talent counts debuffs in. */
interface TalentWindow {
  open: boolean;
  used: boolean;
  foes: UnitState[];
}

const win = (ctx: KitContext) => ctx.self.data.acheronWindow as TalentWindow;
const inUlt = (ctx: KitContext) => ctx.self.data.acheronInUlt === true;

/** The living enemies tied for the most Crimson Knot. */
function topKnots(ctx: KitContext, among?: UnitState[]): UnitState[] {
  const list = (among ?? ctx.api.enemies(ctx.self)).filter((e) => e.alive);
  const top = Math.max(...list.map(knots));
  return list.filter((e) => knots(e) === top);
}

/** Living enemy with the most Crimson Knot. Ties are broken at random, for every effect of hers (lee 2026-12-22). */
const mostKnots = (ctx: KitContext, among?: UnitState[]): UnitState | undefined => pickRandom(ctx, topKnots(ctx, among));

/** Total Crimson Knot on the field. */
const knotTotal = (ctx: KitContext) => ctx.api.enemies(ctx.self).reduce((s, e) => s + knots(e), 0);

/** Inflict `n` Crimson Knot. Never during her Ultimate, never past 9 on the whole field. */
function addKnots(ctx: KitContext, target: UnitState | undefined, n: number): void {
  if (!target?.alive || n <= 0 || inUlt(ctx)) return;
  const room = KNOT_TOTAL_MAX - knotTotal(ctx);
  const add = Math.min(n, room);
  if (add > 0) ctx.api.addBuff(target, KNOT_DEF, { source: ctx.self, stacks: add });
}

/** Remove up to `n` Crimson Knot from one enemy; returns how many were removed. */
function removeKnots(ctx: KitContext, target: UnitState, n: number): number {
  const b = target.buffs.find((x) => x.def.id === KNOT);
  if (!b) return 0;
  const removed = Math.min(n, b.stacks);
  b.stacks -= removed;
  if (b.stacks <= 0) ctx.api.removeBuff(target, KNOT);
  return removed;
}

export const qaStacks = (u: UnitState) => u.buffs.find((b) => b.def.id === QA)?.stacks ?? 0;

/** Quadrivalent Ascendance: 1 stack max, 3 with Red Oni (A2). */
function addQa(ctx: KitContext, n: number): void {
  if (n <= 0) return;
  const max = ctx.traces.a2 ? 3 : 1;
  ctx.api.addBuff(ctx.self, { id: QA, name: 'Quadrivalent Ascendance', kind: 'neutral', dispellable: false, maxStacks: max }, { source: ctx.self, stacks: n });
}

/** Gain Slashed Dream. Red Oni (A2): every point past 9 becomes 1 Quadrivalent Ascendance. */
export function gainSlashedDream(ctx: KitContext, n: number): void {
  if (n <= 0) return;
  const cur = ctx.self.resources[SD] ?? 0;
  const add = Math.min(n, Math.max(0, SD_MAX - cur));
  if (add > 0) ctx.api.gainResource(ctx.self, SD, add);
  const over = n - add;
  if (over > 0 && ctx.traces.a2) addQa(ctx, over);
}

/** Talent: 1 Slashed Dream + 1 Crimson Knot on the debuffed enemy with the most Crimson Knot. */
function talentTrigger(ctx: KitContext, foes: UnitState[]): void {
  // No Slashed Dream and no Crimson Knot from her Talent during her own Ultimate (lee 2026-12-18).
  if (inUlt(ctx)) return;
  gainSlashedDream(ctx, 1);
  addKnots(ctx, mostKnots(ctx, foes) ?? mostKnots(ctx), 1);
}

/** Close a window: if any debuff landed on an enemy in it, the Talent triggers once. */
function resolveWindow(ctx: KitContext): void {
  const w = win(ctx);
  if (!w.open || w.used || w.foes.length === 0) return;
  w.used = true;
  talentTrigger(ctx, w.foes);
}

/** The Abyss: 1 or 2 other Nihility characters (E2: one fewer needed). */
function abyssMultiplier(ctx: KitContext): number {
  if (!ctx.traces.a4) return 1;
  let n = ctx.api.allies(ctx.self).filter((u) => u.kind === 'character' && u.id !== ctx.self.id && u.path === 'nihility').length;
  if (ctx.eidolon >= 2) n += 1;
  if (n >= 2) return 1.6;
  if (n >= 1) return 1.15;
  return 1;
}

/** E6: Basic ATK and Skill DMG count as Ultimate DMG and ignore Weakness for Toughness. */
const e6Opts = (ctx: KitContext, tags: ('basic' | 'skill')[]) =>
  ctx.eidolon >= 6 ? { tags: [...tags, 'ult' as const], ignoreWeakness: true } : {};

/** EX Eidolon Follow-Up ATK: 300% to all, 6 x 80% to random enemies (no Toughness), +1 Slashed Dream, +1 Crimson Knot. */
function exFollowUp(ctx: KitContext): void {
  const { api, self } = ctx;
  const label = 'Acheron A Glance Through Rime to Bone';
  const tags = ['followUp' as const, 'ult' as const];
  for (const e of api.enemies(self)) {
    api.dealDamage({ source: self, target: e, label, tags, element: 'lightning', scaling: 'atk', multiplier: EX.aoe, toughness: EX.toughness });
  }
  for (let i = 0; i < EX.bounces; i++) {
    const t = randomEnemy(ctx);
    if (!t) break;
    api.dealDamage({ source: self, target: t, label: `${label} (bounce)`, tags, element: 'lightning', scaling: 'atk', multiplier: EX.bounce });
  }
  gainSlashedDream(ctx, EX.sd);
  addKnots(ctx, mostKnots(ctx), EX.sd);
}

export const acheron: CharacterKit = {
  id: 'acheron',
  name: 'Acheron',
  rarity: 5,
  signatureLightCone: 'along-the-passing-shore',
  path: 'nihility',
  element: 'lightning',
  meta: {
    gameVersion: '4.7',
    releasedIn: '2.1',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1308',
      'https://static.nanoka.cc/hsr/4.7/en/character/1308.json',
      'https://honkai-star-rail.fandom.com/wiki/Acheron',
      'https://honkai-star-rail.fandom.com/wiki/Slashed_Dream_Cries_in_Red',
      'https://honkai-star-rail.fandom.com/wiki/Atop_Rainleaf_Hangs_Oneness',
    ],
    notes: [
      'No rework ("enhanced") kit on nanoka; same numbers in 4.7 live and the 4.7.55 beta. EX Eidolon (Affinitive Eidolon) A Glance Through Rime to Bone added in 4.7: switch it on with the EX Eidolon checkbox.',
      'Her Ultimate costs 9 Slashed Dream, not Energy. Slashed Dream comes from her Skill (1), her Talent (1 per ability use that inflicts a debuff on an enemy, by anyone), Red Oni (5 at battle start), E2 (1 per turn) and her EX Eidolon (1).',
      'Crimson Knot is a mark (not a debuff): at most 9 on the whole field, none can be added during her Ultimate. When an enemy dies its Crimson Knot moves to the enemy with the most; if none has any, Elite/Boss enemies first (wiki).',
      'Ultimate (wiki): 3 Rainblades on the target (5 Toughness each); each removes up to 3 Crimson Knot and, if any were removed, deals 15% + 15% per stack (max 60%) to all enemies (5 Toughness each); then Stygian Resurge hits all for 120% (5 Toughness) and clears every Crimson Knot. Every Ultimate hit reduces Toughness regardless of Weakness. All-Type RES -20% for the Ultimate.',
      'Quadrivalent Ascendance (Technique, and A2 overflow): after her Ultimate, each stack becomes 1 Slashed Dream and 1 Crimson Knot on a random enemy.',
      'The Abyss is a separate multiplier (x1.15 / x1.6), not DMG Boost, on her Basic ATK, Skill and Ultimate DMG (EX Follow-Up included).',
      'Debuffs inflicted while the battle starts (Techniques, "when an enemy enters combat" effects) count as one ability use for her Talent (wiki: they count when that character starts the fight with their overworld attack).',
      'EX Eidolon toughness: 10 per enemy from the 300% hit, the 6 bounces reduce none (wiki).',
      'Confirmed by lee 2026-12-19: Talent: when one ability inflicts debuffs on several enemies, the 1 Crimson Knot goes on the one of them with the most stacks, ties broken at random among the tied debuffed enemies. It lands after the attack\'s last hit, before "after the attack" effects (so her EX Eidolon sees it). Never during her Ultimate. Her Skill plus a light cone debuff (Along the Passing Shore) = the Skill\'s own stack on the main target + the Talent\'s stack on the debuffed enemy with the most = 2 Slashed Dream.',
      'Confirmed by lee 2026-12-18: no Slashed Dream and no Crimson Knot from her Talent during her own Ultimate (debuffs it inflicts, like its RES reduction or Mirage Fizzle, give nothing); Quadrivalent Ascendance still pays out right after it. Thunder Core\'s stack comes after the Rainblade hit that earns it. Stygian Resurge clearing Crimson Knot deals no Crimson Knot removal DMG.',
      'Confirmed by lee 2026-12-18: a debuff an enemy inflicts on itself or another enemy (DEF reduction, DMG taken, ...) during its turn counts as one ability use for her Talent (once per enemy turn). Other debuffs outside ally abilities (DoT ticks at an enemy\'s turn start, ally effects during an enemy\'s attack) do not.',
      'Confirmed by lee 2026-12-22: debuffs that land on enemies as they join the fight (Silver Wolf\'s E2 on respawned enemies, ...) count as one ability use per group that enters together: 1 Slashed Dream and 1 Crimson Knot.',
      'Confirmed by lee 2026-12-22: every "enemy with the most Crimson Knot" pick (Talent, E2, EX Eidolon Follow-Up, Knot moves, the Ultimate\'s new target) breaks ties at random with the seeded RNG. Only the default policy\'s Ultimate target takes the first in line.',
      'Confirmed by lee 2026-12-19: E1 counts Crimson Knot as a debuff: no (it is a mark here).',
      'Confirmed by lee 2026-12-19: EX Eidolon Follow-Up ATK reduces Toughness only on Weakness (only her Ultimate and E6 say "regardless of Weakness Types").',
      'Confirmed by lee 2026-12-19: Default policy: Skill when there is a Skill Point, else Basic ATK. Ultimate whenever it is ready, aimed at the enemy with the most Crimson Knot.',
    ],
  },
  baseStats: { hp: 1125.432, atk: 698.544, def: 436.59, spd: 101 },
  ultResource: { key: SD, label: 'Slashed Dream', cost: SD_MAX, max: SD_MAX, start: 0 },

  abilities: {
    basic: {
      name: 'Trilateral Wiltcross',
      text: "Deals Lightning DMG equal to 100% of Acheron's ATK to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 0,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10, ...e6Opts(a, ['basic']) });
      },
    },
    skill: {
      name: 'Octobolt Flash',
      text:
        "Gains 1 point of Slashed Dream. Inflicts 1 stack of Crimson Knot on one designated enemy, dealing Lightning DMG equal to 160% of Acheron's ATK to it, " +
        'and 60% of her ATK to adjacent targets.',
      tags: ['skill'],
      target: 'blast',
      energy: 0,
      toughness: { main: 20, adjacent: 10 },
      params: { dmg: skill(1.6), adj: skill(0.6), sd: flat(1) },
      run(a) {
        const n = a.param('skill', 'sd');
        gainSlashedDream(a, n);
        addKnots(a, a.target, n);
        const adj = a.api.adjacent(a.target);
        // 4 hits; adjacent enemies are hit once, by the last one (lee 2026-12-22).
        splitHits([
          { target: a.target, multiplier: a.param('skill', 'dmg'), toughness: 20, split: [0.1, 0.1, 0.1, 0.7], opts: e6Opts(a, ['skill']) },
          ...adj.map((target) => ({ target, multiplier: a.param('skill', 'adj'), toughness: 10, split: [0, 0, 0, 1], opts: e6Opts(a, ['skill']) })),
        ], a.hit);
      },
    },
    ult: {
      name: 'Slashed Dream Cries in Red',
      text:
        'Unleashes Rainblade 3 times and Stygian Resurge once. Rainblade: Lightning DMG equal to 24% of her ATK to the target and removes up to 3 Crimson Knot from it; ' +
        'when Crimson Knot is removed, deals Lightning DMG equal to 15% of her ATK to all enemies, +15% per stack removed, up to 60%. Stygian Resurge: 120% of her ATK to all enemies ' +
        'and removes all Crimson Knot. Crimson Knot cannot be applied during the Ultimate.',
      tags: ['ult'],
      target: 'singleEnemy',
      energy: 0,
      toughness: { main: 35, all: 20 },
      params: { rainblade: ult(0.24), knotDmg: ult(0.15), knotMax: ult(0.6), stygian: ult(1.2), blades: flat(3), removePerBlade: flat(3) },
      run(a) {
        const { api, self } = a;
        // Talent: All-Type RES reduced for the whole Ultimate.
        for (const e of api.enemies(self)) {
          api.addBuff(e, { id: RES_DOWN, name: 'All-Type RES Reduction (Acheron)', kind: 'debuff', dispellable: false, modifiers: [{ stat: 'resReduction', value: a.param('talent', 'res') }] }, { source: self });
        }
        const opts = { ignoreWeakness: true };
        let target = a.target;
        for (let i = 0; i < a.param('ult', 'blades'); i++) {
          if (!target.alive) {
            const next = mostKnots(a) ?? autoTargetEnemy(a);
            if (!next) break;
            target = next;
          }
          const hadKnot = knots(target) > 0;
          a.hit(target, a.param('ult', 'rainblade'), { ...opts, toughness: 5, label: 'Acheron Rainblade' });
          if (hadKnot && a.traces.a6) {
            api.addBuff(self, { id: THUNDER_CORE, name: 'Thunder Core', kind: 'buff', duration: 3, maxStacks: 3, modifiers: [{ stat: 'dmgBoost', value: 0.3 }] }, { source: self });
          }
          const removed = removeKnots(a, target, a.param('ult', 'removePerBlade'));
          if (removed > 0) {
            const mult = Math.min(a.param('ult', 'knotDmg') * (1 + removed), a.param('ult', 'knotMax'));
            for (const e of api.enemies(self)) a.hit(e, mult, { ...opts, toughness: 5, label: 'Acheron Crimson Knot' });
          }
        }
        for (const e of api.enemies(self)) a.hit(e, a.param('ult', 'stygian'), { ...opts, toughness: 5, label: 'Acheron Stygian Resurge' });
        for (const e of api.enemies(self)) removeKnots(a, e, KNOT_TOTAL_MAX);
        // A6 Thunder Core: 6 more hits of 25% ATK on random enemies (Ultimate DMG).
        if (a.traces.a6) {
          for (let i = 0; i < 6; i++) {
            const t = randomEnemy(a);
            if (!t) break;
            a.hit(t, 0.25, { label: 'Acheron Thunder Core' });
          }
        }
      },
    },
    talent: {
      name: 'Atop Rainleaf Hangs Oneness',
      text:
        'When Slashed Dream reaches 9 points, the Ultimate can be used. During the Ultimate, reduces Toughness regardless of Weakness Types and reduces all enemies\' All-Type RES by 20%. ' +
        'When any unit inflicts debuffs on an enemy while using their ability, Acheron gains 1 Slashed Dream and inflicts 1 Crimson Knot on a target (the debuffed enemy with the most ' +
        'Crimson Knot), once per ability use. When an enemy is defeated, its Crimson Knot moves to the enemy with the most Crimson Knot.',
      tags: [],
      target: 'none',
      params: { res: skill(0.2) },
    },
    technique: {
      name: 'Quadrivalent Ascendance',
      text:
        'At the start of the battle, deals Lightning DMG equal to 200% of her ATK to all enemies, reducing Toughness regardless of Weakness, and gains Quadrivalent Ascendance: ' +
        'after her Ultimate, gains 1 Slashed Dream and inflicts 1 Crimson Knot on a random enemy.',
      tags: ['technique'],
      target: 'allEnemies',
      toughness: { main: 20, all: 20 },
      params: { dmg: flat(2), qa: flat(1) },
    },
  },

  attackTechnique: true,

  traces: {
    minor: { atkPct: 0.28, critDmg: 0.24, lightningDmgBoost: 0.08 },
    a2: {
      name: 'Red Oni',
      text:
        'When battle starts, gains 5 Slashed Dream and inflicts 5 Crimson Knot on a random enemy. Every Slashed Dream point past the limit becomes 1 stack of Quadrivalent Ascendance, up to 3.',
    },
    a4: {
      name: 'The Abyss',
      text: 'With 1 or 2 Nihility characters other than Acheron in the team, the DMG of her Basic ATK, Skill and Ultimate increases to 115% or 160% of the original DMG.',
    },
    a6: {
      name: 'Thunder Core',
      text:
        "When Rainblade hits an enemy with Crimson Knot, Acheron's DMG +30%, stacking 3 times, for 3 turns. Stygian Resurge also deals 6 hits of 25% of her ATK to random enemies (Ultimate DMG).",
    },
  },

  eidolons: {
    1: { name: 'Silenced Sky Spake Sooth', text: 'CRIT Rate +18% when dealing DMG to debuffed enemies.' },
    2: {
      name: 'Mute Thunder in Still Tempest',
      text: 'The Abyss needs one fewer Nihility character. At the start of her turn, gains 1 Slashed Dream and inflicts 1 Crimson Knot on the enemy with the most Crimson Knot.',
    },
    3: { name: 'Frost Bites in Death', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    4: { name: 'Shrined Fire for Mirrored Soul', text: 'When enemies enter combat, they take 8% more Ultimate DMG.' },
    5: { name: 'Strewn Souls on Erased Earths', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    6: {
      name: 'Apocalypse, the Emancipator',
      text: 'Ultimate DMG All-Type RES PEN +20%. Basic ATK and Skill DMG count as Ultimate DMG and reduce Toughness regardless of Weakness Types.',
    },
  },

  exEidolon: {
    name: 'A Glance Through Rime to Bone',
    releasedIn: '4.7',
    text:
      'After a teammate attacks an enemy with Crimson Knot, Acheron launches a Follow-Up ATK: Lightning DMG equal to 300% of her ATK to all enemies, then 6 hits of 80% of her ATK to ' +
      'random enemies. Gains 1 Slashed Dream and inflicts 1 Crimson Knot on the enemy with the most. Counts as Ultimate DMG, The Abyss applies. Once per turn, resets at the start of her turn.',
  },

  setup(ctx) {
    const { api, self } = ctx;
    const isFoe = (u: UnitState) => u.side !== self.side;
    ctx.self.data.acheronWindow = { open: false, used: false, foes: [] } satisfies TalentWindow;
    ctx.self.data.acheronBattleStart = true;
    const startFoes: UnitState[] = [];

    // ── Talent: one window per ability use (any ally's action, follow-ups and Ultimates included). ──
    ctx.on('beforeAction', ({ unit }) => {
      if (unit.side !== self.side) return;
      ctx.self.data.acheronWindow = { open: true, used: false, foes: [] } satisfies TalentWindow;
      if (unit.id === self.id && ctx.self.data.acheronCasting === 'ult') ctx.self.data.acheronInUlt = true;
    });
    ctx.on('buffApplied', ({ buff }) => {
      if (buff.def.kind !== 'debuff') return;
      const holder = api.unit(buff.holderId);
      if (!holder || !isFoe(holder)) return;
      const w = win(ctx);
      if (w.open) {
        if (!w.used && !w.foes.includes(holder)) w.foes.push(holder);
      } else if (ctx.self.data.acheronBattleStart && !startFoes.includes(holder)) {
        startFoes.push(holder);
      }
    });
    // Enemy turns (lee 2026-12-18): a debuff an enemy puts on itself or another enemy counts, once per enemy turn.
    const enemyTurnStart = ({ unit }: { unit: UnitState }) => {
      if (isFoe(unit)) ctx.self.data.acheronEnemyTurn = { id: unit.id, used: false };
    };
    ctx.on('turnStart', enemyTurnStart);
    ctx.on('extraTurnStart', enemyTurnStart);
    ctx.on('buffApplied', ({ buff }) => {
      if (buff.def.kind !== 'debuff' || win(ctx).open || ctx.self.data.acheronBattleStart) return;
      const holder = api.unit(buff.holderId);
      const source = api.unit(buff.sourceId);
      const turn = ctx.self.data.acheronEnemyTurn as { id: string; used: boolean } | undefined;
      if (!holder || !source || !isFoe(holder) || !isFoe(source) || !turn || turn.used) return;
      turn.used = true;
      talentTrigger(ctx, [holder]);
    });
    // Resolve after the attack (before other "after attack" effects registered later) and after any action.
    ctx.on('afterAttack', ({ unit }) => {
      if (unit.side === self.side) resolveWindow(ctx);
    });

    // ── EX Eidolon: after a teammate attacks a Crimson Knot holder (once per her turn). ──
    if (ctx.exEidolon) {
      ctx.on('afterAttack', ({ unit, hits }) => {
        if (unit.side !== self.side || unit.id === self.id || !self.alive) return;
        const hitKnot = hits.some((h) => isFoe(h.request.target) && knots(h.request.target) > 0);
        if (!hitKnot || Number(self.data.acheronExUsed ?? 0) >= EX.perTurn) return;
        self.data.acheronExUsed = Number(self.data.acheronExUsed ?? 0) + 1;
        api.queueFollowUp(self, { label: 'Acheron A Glance Through Rime to Bone', tags: ['followUp', 'ult'], run: () => exFollowUp(ctx) });
      });
    }

    ctx.on('afterAction', ({ unit }) => {
      if (unit.side !== self.side) return;
      resolveWindow(ctx);
      win(ctx).open = false;
      if (unit.id !== self.id || !ctx.self.data.acheronInUlt) return;
      // End of her Ultimate: RES reduction ends, then Quadrivalent Ascendance turns into Slashed Dream + Crimson Knot.
      ctx.self.data.acheronInUlt = false;
      ctx.self.data.acheronCasting = undefined;
      for (const e of api.enemies(self)) api.removeBuff(e, RES_DOWN);
      const qa = qaStacks(self);
      if (qa > 0) {
        api.removeBuff(self, QA);
        gainSlashedDream(ctx, qa);
        addKnots(ctx, randomEnemy(ctx), qa);
      }
    });
    // Mark that the next action of hers is the Ultimate (ultUsed fires right before it).
    ctx.on('ultUsed', ({ unit }) => {
      if (unit.id === self.id) ctx.self.data.acheronCasting = 'ult';
    });

    // ── Crimson Knot moves when its holder dies. ──
    ctx.on('unitDefeated', ({ unit }) => {
      if (!isFoe(unit) || !self.alive) return;
      const n = knots(unit);
      if (n <= 0) return;
      unit.buffs = unit.buffs.filter((b) => b.def.id !== KNOT);
      const living = api.enemies(self).filter((e) => e.alive && e !== unit);
      if (living.length === 0) return;
      let to: UnitState | undefined;
      if (living.some((e) => knots(e) > 0)) to = mostKnots(ctx, living);
      else {
        const big = living.filter((e) => e.rank === 'elite' || e.rank === 'boss');
        const pool = big.length > 0 ? big : living;
        to = pool[Math.min(pool.length - 1, Math.floor(api.rng() * pool.length))];
      }
      // A transfer is not a new Crimson Knot: it may happen during her Ultimate too.
      if (to) api.addBuff(to, KNOT_DEF, { source: self, stacks: n });
    });

    // ── The Abyss, E1, E6: per-hit modifiers on her own damage. ──
    const abyss = abyssMultiplier(ctx);
    ctx.on('beforeHit', ({ req }) => {
      if (req.source.id !== self.id) return;
      const t = req.tags;
      if (abyss !== 1 && (t.includes('basic') || t.includes('skill') || t.includes('ult'))) req.finalMultiplier = (req.finalMultiplier ?? 1) + (abyss - 1);
      if (ctx.eidolon >= 1 && isDebuffed(req.target)) req.extraModifiers?.push({ stat: 'critRate', value: 0.18 });
      if (ctx.eidolon >= 6 && t.includes('ult')) req.extraModifiers?.push({ stat: 'resPen', value: 0.2 });
    });

    // ── Battle start: Red Oni, Technique, E4. ──
    const e4 = (e: UnitState) => {
      if (ctx.eidolon >= 4 && e.alive && isFoe(e)) {
        api.addBuff(e, { id: E4_VULN, name: 'Ultimate DMG Vulnerability (Acheron)', kind: 'debuff', modifiers: [{ stat: 'vulnerability', value: 0.08, when: { tags: ['ult'] } }] }, { source: self });
      }
    };
    ctx.on('battleStart', () => {
      if (ctx.techniqueUsed) {
        for (const e of api.enemies(self)) {
          api.dealDamage({
            source: self, target: e, label: 'Acheron Quadrivalent Ascendance', tags: ['technique'], element: 'lightning', scaling: 'atk',
            multiplier: ctx.param('technique', 'dmg'), toughness: openingToughness(ctx), ignoreWeakness: true,
          });
        }
        addQa(ctx, ctx.param('technique', 'qa'));
      }
      if (ctx.traces.a2) {
        gainSlashedDream(ctx, 5);
        addKnots(ctx, randomEnemy(ctx), 5);
      }
      for (const e of api.enemies(self)) e4(e);
    });
    ctx.on('unitSpawned', ({ unit }) => e4(unit));
    // Enemies that join later with a debuff from an ally on them (Silver Wolf's E2, ...): one Talent trigger per
    // group that enters together (lee 2026-12-22).
    ctx.on('enemiesEntered', ({ units }) => {
      const debuffed = units.filter((e) => isFoe(e) && e.alive && e.buffs.some((b) => b.def.kind === 'debuff' && api.unit(b.sourceId)?.side === self.side));
      if (debuffed.length > 0) talentTrigger(ctx, debuffed);
    });
    // Debuffs inflicted while the battle starts count as one ability use (resolved once every battleStart handler ran).
    ctx.on('waveStart', () => {
      if (!ctx.self.data.acheronBattleStart) return;
      ctx.self.data.acheronBattleStart = false;
      if (startFoes.length > 0) talentTrigger(ctx, startFoes.filter((e) => e.alive));
    });

    // ── Her turn start: EX Eidolon count resets; E2. ──
    ctx.on('turnStart', ({ unit }) => {
      if (unit.id !== self.id) return;
      self.data.acheronExUsed = 0;
      if (ctx.eidolon >= 2) {
        gainSlashedDream(ctx, 1);
        addKnots(ctx, mostKnots(ctx), 1);
      }
    });
  },

  policy: {
    chooseAction: (ctx) => (ctx.api.sp > 0 ? { slot: 'skill', target: autoTargetEnemy(ctx) } : { slot: 'basic', target: autoTargetEnemy(ctx) }),
    wantsUlt: (ctx) => {
      // A player's pick, not a game effect: the first in line on a tie, no RNG.
      const t = topKnots(ctx)[0];
      return t && knots(t) > 0 ? t : true;
    },
  },
};
