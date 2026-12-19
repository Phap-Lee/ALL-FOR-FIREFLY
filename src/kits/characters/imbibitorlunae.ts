/**
 * Dan Heng • Imbibitor Lunae — 5★ Destruction, Imaginary. Archetype: Skill Point hungry
 * Basic ATK carry. 1.3. No rework; EX Eidolon "Moonset Stills the Deep" (4.7).
 *
 * Shows: a Skill that is not a real Skill (Dracore Libre only upgrades the Basic ATK, up to 3
 * times), one Enhanced Basic slot with three versions that cost 1 / 2 / 3 Skill Points, a stock
 * that pays for Skill Points ("Squama Sacrosancta"), multi-hit attacks with a damage split per hit
 * where every hit adds a stack used by the next hit (Righteous Heart, Outroar), and a Follow-Up
 * ATK triggered by Skill Points spent by the whole team (EX Eidolon).
 */
import { basic, flat, skill, ult } from '../../core/scaling';
import type { AbilityContext, BuffDef, CharacterKit, KitContext, StatModifier, UnitState } from '../../core/types';
import { autoTargetEnemy } from '../runtime';

const SQUAMA = 'danhengil.squama';
const RIGHTEOUS = 'danhengil.righteousHeart';
const OUTROAR = 'danhengil.outroar';
const E6 = 'danhengil.e6';
const EX_BUFF = 'danhengil.exDmg';

/** Hit splits from the wiki (each ability page's "hitsplit"). Adjacent hits start at the 4th main hit. */
const SPLIT = {
  basic: [0.3, 0.7],
  transcendence: [0.33, 0.33, 0.34],
  divineSpear: { main: [0.2, 0.2, 0.2, 0.2, 0.2], adj: [0.5, 0.5] },
  fulgurantLeap: { main: [0.142, 0.142, 0.142, 0.142, 0.142, 0.142, 0.148], adj: [0.25, 0.25, 0.25, 0.25] },
  ult: [0.3, 0.3, 0.4],
  ex: [0.16, 0.16, 0.16, 0.16, 0.16, 0.2],
};

/** Numbers of the EX Eidolon (nanoka ex_ranks 121301, params [5, 5, 1, 2.4, 1, 3]). */
const EX = { spPerAttack: 5, dmg: 5, squamaGain: 1, dmgBoost: 2.4, extraSquama: 1, turns: 3, toughness: 10, energy: 10 };

const ENHANCED = [
  { name: 'Transcendence', energy: 30 },
  { name: 'Divine Spear', energy: 35 },
  { name: 'Fulgurant Leap', energy: 40 },
] as const;

const squama = (self: UnitState) => self.buffs.find((b) => b.def.id === SQUAMA)?.stacks ?? 0;
const maxSquama = (ctx: KitContext) => ctx.param('ult', 'squamaMax') + (ctx.exEidolon ? EX.extraSquama : 0);

function gainSquama(ctx: KitContext, n: number): void {
  const max = maxSquama(ctx);
  const def: BuffDef = { id: SQUAMA, name: 'Squama Sacrosancta', kind: 'neutral', maxStacks: max, dispellable: false };
  ctx.api.addBuff(ctx.self, def, { source: ctx.self, stacks: n });
}

/** Skill Points + Squama he can spend right now. */
const budget = (ctx: KitContext) => ctx.api.sp + squama(ctx.self);

/** The Enhanced Basic level he will use: what the policy asked for, lowered to what he can pay. */
function enhanceLevel(ctx: KitContext): number {
  const wanted = (ctx.self.data.dhilEnhance as number | undefined) ?? 3;
  return Math.max(0, Math.min(3, wanted, budget(ctx)));
}

/** Pay `cost` Skill Points, Squama first (consuming Squama counts as consuming Skill Points). */
function paySkillPoints(ctx: KitContext, cost: number): void {
  const { api, self } = ctx;
  const fromSquama = Math.min(squama(self), cost);
  if (fromSquama > 0) {
    const left = squama(self) - fromSquama;
    if (left > 0) api.getBuff(self, SQUAMA)!.stacks = left;
    else api.removeBuff(self, SQUAMA);
    countSpConsumed(ctx, fromSquama);
  }
  // Real Skill Points: the spChanged listener counts them for the EX Eidolon.
  if (cost - fromSquama > 0) api.gainSP(-(cost - fromSquama), self);
}

/** Talent: +1 Righteous Heart per hit (E1: +2, max 10). */
function gainRighteousHeart(ctx: KitContext): void {
  const max = ctx.eidolon >= 1 ? 10 : 6;
  ctx.api.addBuff(
    ctx.self,
    { id: RIGHTEOUS, name: 'Righteous Heart', kind: 'buff', maxStacks: max, dispellable: false, modifiers: [{ stat: 'dmgBoost', value: ctx.param('talent', 'dmg') }] },
    { source: ctx.self, stacks: ctx.eidolon >= 1 ? 2 : 1 },
  );
}

/** Dracore Libre: +1 Outroar (CRIT DMG) before a hit. Until the end of his turn (E4: his next turn). */
function gainOutroar(ctx: KitContext): void {
  ctx.api.addBuff(
    ctx.self,
    {
      id: OUTROAR, name: 'Outroar', kind: 'buff', maxStacks: ctx.param('skill', 'outroarMax'), dispellable: false,
      // Gained in his own turn: duration 1 + countsApplyTurn = gone at the end of THIS turn.
      // E4: duration 1 without countsApplyTurn = the own-turn rule skips this turn, gone at the end of the next.
      duration: 1, countsApplyTurn: ctx.eidolon < 4,
      modifiers: [{ stat: 'critDmg', value: ctx.param('skill', 'outroar') }],
    },
    { source: ctx.self },
  );
}

/**
 * One multi-hit attack. Each step hits the main target with mainSplit[i] of `main`, and from step
 * `adjFrom` on also every adjacent enemy with the next part of `adj`. Toughness is split the same
 * way. After each step: 1 Righteous Heart. `beforeStep` runs just before a step (Outroar).
 */
function multiHit(
  a: AbilityContext,
  o: {
    label: string;
    main: number;
    mainSplit: number[];
    mainToughness: number;
    adj?: number;
    adjSplit?: number[];
    adjToughness?: number;
    beforeStep?: (i: number) => void;
    extraModifiers?: StatModifier[];
  },
): void {
  const adjTargets = o.adj !== undefined ? a.api.adjacent(a.target) : [];
  const adjSplit = o.adjSplit ?? [];
  const adjFrom = o.mainSplit.length - adjSplit.length;
  for (let i = 0; i < o.mainSplit.length; i++) {
    const living = [a.target, ...adjTargets].filter((t) => t.alive);
    if (living.length === 0) return;
    o.beforeStep?.(i);
    if (a.target.alive) {
      a.hit(a.target, o.main * o.mainSplit[i]!, { toughness: o.mainToughness * o.mainSplit[i]!, label: o.label, extraModifiers: o.extraModifiers });
    }
    if (i >= adjFrom) {
      const part = adjSplit[i - adjFrom]!;
      for (const t of adjTargets) {
        if (t.alive) a.hit(t, (o.adj ?? 0) * part, { toughness: (o.adjToughness ?? 0) * part, label: o.label, extraModifiers: o.extraModifiers });
      }
    }
    gainRighteousHeart(a);
  }
}

/** Running count for the EX Eidolon: every 5 Skill Points consumed by allies = 1 Follow-Up ATK. */
function countSpConsumed(ctx: KitContext, n: number): void {
  if (!ctx.exEidolon || n <= 0) return;
  let count = ((ctx.self.data.dhilSpCount as number | undefined) ?? 0) + n;
  while (count >= EX.spPerAttack) {
    count -= EX.spPerAttack;
    ctx.api.queueFollowUp(ctx.self, { label: 'Dan Heng • Imbibitor Lunae Moonset Stills the Deep', tags: ['followUp', 'basic'], run: () => exFollowUp(ctx) });
  }
  ctx.self.data.dhilSpCount = count;
}

function exFollowUp(ctx: KitContext): void {
  const { api, self } = ctx;
  api.addBuff(self, { id: EX_BUFF, name: 'Moonset Stills the Deep', kind: 'buff', duration: EX.turns, dispellable: false, modifiers: [{ stat: 'dmgBoost', value: EX.dmgBoost }] }, { source: self });
  for (const part of SPLIT.ex) {
    const foes = api.enemies(self);
    if (foes.length === 0) break;
    for (const e of foes) {
      api.dealDamage({
        source: self, target: e, label: 'Dan Heng • Imbibitor Lunae Moonset Stills the Deep', tags: ['followUp', 'basic'],
        element: 'imaginary', scaling: 'atk', multiplier: EX.dmg * part, toughness: EX.toughness * part,
      });
    }
    gainRighteousHeart(ctx);
  }
  gainSquama(ctx, EX.squamaGain);
  api.gainEnergy(self, EX.energy);
}

export const danhengil: CharacterKit = {
  id: 'danhengil',
  name: 'Dan Heng • Imbibitor Lunae',
  rarity: 5,
  signatureLightCone: 'brighter-than-the-sun',
  path: 'destruction',
  element: 'imaginary',
  meta: {
    gameVersion: '4.7',
    releasedIn: '1.3',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1213',
      'https://honkai-star-rail.fandom.com/wiki/Dan_Heng_%E2%80%A2_Imbibitor_Lunae',
      'https://honkai-star-rail.fandom.com/wiki/Moonset_Stills_the_Deep',
    ],
    notes: [
      'No rework (nanoka has no "enhanced" kit, same numbers in 4.7 live and 4.7.55 beta). EX Eidolon "Moonset Stills the Deep" came in 4.7: use the EX Eidolon checkbox.',
      'Dracore Libre is not a Skill: nothing that reacts to "uses a Skill" sees it. His Basic ATK slot becomes Transcendence (1 SP), Divine Spear (2 SP) or Fulgurant Leap (3 SP).',
      'Squama Sacrosancta is spent before Skill Points, and spending it counts as spending Skill Points.',
      'Hit splits from the wiki: Beneficent Lotus 30/70, Transcendence 33/33/34, Divine Spear 5 x 20% (adjacent 50/50 on hits 4-5), Fulgurant Leap 6 x 14.2% + 14.8% (adjacent 4 x 25% on hits 4-7), Ultimate 30/30/40, EX Follow-Up 5 x 16% + 20%.',
      'Confirmed by lee 2026-12-17: Toughness is split across the hits the same way as the damage, so a Break can happen in the middle of an attack.',
      'Confirmed by lee 2026-12-17: a step where the main target and the adjacent enemies are hit at the same time counts as ONE hit for Righteous Heart (1 stack, E1: 2).',
      'Confirmed by lee 2026-12-17: the Ultimate deals 300% ATK to the main target and 140% to adjacent ones (Lv10), each in 3 hits split 30/30/40.',
      'Confirmed by lee 2026-12-17: default policy = Fulgurant Leap whenever he can pay 3 (Skill Points + Squama), otherwise the plain Beneficent Lotus (gives a Skill Point). Transcendence and Divine Spear are only used if you set self.data.dhilEnhance yourself. Ultimate whenever it is ready.',
      'Confirmed by lee 2026-12-17: EX Eidolon: every Skill Point spent by any ally counts, Squama included, and the leftover carries over (7 spent = 1 attack + 2 toward the next). The DMG +240% lasts 3 of HIS turns and is refreshed by the next trigger. The Follow-Up gives 10 Energy and 10 Toughness to each enemy (wiki), split like its damage, and adds Righteous Heart stacks (it is an attack).',
      'Righteous Heart stacks gained in his Ultimate (cast between turns) stay until the end of his next turn, so they help his next Basic ATK.',
      'Confirmed by lee 2026-12-19: E6 stacks are spent by the next Fulgurant Leap even if no stack was used by a Transcendence or Divine Spear in between.',
      'Confirmed by lee 2026-12-19: Technique damage deals no Toughness and gives no Righteous Heart.',
    ],
  },
  baseStats: { hp: 1241.856, atk: 698.544, def: 363.825, spd: 102 },
  ultResource: { key: 'energy', label: 'Energy', cost: 140, max: 140 },

  abilities: {
    basic: {
      name: 'Beneficent Lotus',
      text: 'Uses a 2-hit attack and deals Imaginary DMG equal to 100% of his ATK to one enemy.',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        multiHit(a, { label: 'Dan Heng • Imbibitor Lunae Beneficent Lotus', main: a.param('basic', 'dmg'), mainSplit: SPLIT.basic, mainToughness: 10 });
      },
    },
    enhancedBasic: {
      name: 'Transcendence / Divine Spear / Fulgurant Leap',
      text:
        'Dracore Libre enhances the Basic ATK 1-3 times (1 Skill Point each, Squama first). Transcendence: 3 hits, 260% ATK to one enemy. ' +
        'Divine Spear: 5 hits, 380% ATK to one enemy and from the 4th hit 60% to adjacent enemies. Fulgurant Leap: 7 hits, 500% ATK to one enemy and from the 4th hit 180% ' +
        'to adjacent enemies. Divine Spear and Fulgurant Leap give 1 Outroar (CRIT DMG +12%, max 4) before every hit from the 4th on. Gives no Skill Point.',
      tags: ['basic'],
      target: 'blast',
      sp: 0, // paid in run(): 1 / 2 / 3 Skill Points, Squama first
      energy: 0, // given in run(): 30 / 35 / 40
      toughness: { main: 40, adjacent: 20 },
      params: {
        transcendence: basic(2.6),
        divineSpear: basic(3.8),
        divineSpearAdj: basic(0.6),
        fulgurantLeap: basic(5.0),
        fulgurantLeapAdj: basic(1.8),
      },
      canUse: (ctx) => enhanceLevel(ctx) >= 1,
      run(a) {
        const { api, self } = a;
        const level = enhanceLevel(a);
        paySkillPoints(a, level);
        const label = `Dan Heng • Imbibitor Lunae ${ENHANCED[level - 1]!.name}`;
        const outroarFrom4th = (i: number) => {
          if (i >= 3) gainOutroar(a);
        };
        if (level === 1) {
          multiHit(a, { label, main: a.param('enhancedBasic', 'transcendence'), mainSplit: SPLIT.transcendence, mainToughness: 20 });
        } else if (level === 2) {
          multiHit(a, {
            label, main: a.param('enhancedBasic', 'divineSpear'), mainSplit: SPLIT.divineSpear.main, mainToughness: 30,
            adj: a.param('enhancedBasic', 'divineSpearAdj'), adjSplit: SPLIT.divineSpear.adj, adjToughness: 10, beforeStep: outroarFrom4th,
          });
        } else {
          const e6 = api.getBuff(self, E6)?.stacks ?? 0;
          multiHit(a, {
            label, main: a.param('enhancedBasic', 'fulgurantLeap'), mainSplit: SPLIT.fulgurantLeap.main, mainToughness: 40,
            adj: a.param('enhancedBasic', 'fulgurantLeapAdj'), adjSplit: SPLIT.fulgurantLeap.adj, adjToughness: 20, beforeStep: outroarFrom4th,
            extraModifiers: e6 > 0 ? [{ stat: 'imaginaryResPen', value: 0.2 * e6 }] : undefined,
          });
          if (e6 > 0) api.removeBuff(self, E6);
        }
        api.gainEnergy(self, ENHANCED[level - 1]!.energy);
      },
    },
    skill: {
      name: 'Dracore Libre',
      text:
        'Enhances the Basic ATK, up to 3 times in a row. Does not cost Skill Points by itself and is not considered as using a Skill. ' +
        '(In the simulator the Enhanced Basic slot picks the level and pays 1 Skill Point per enhancement.)',
      tags: [],
      target: 'self',
      sp: 0,
      energy: 0,
      endsTurn: false,
      params: { outroar: skill(0.12), outroarMax: flat(4) },
      canUse: () => false,
    },
    ult: {
      name: 'Azure\'s Aqua Ablutes All',
      text:
        'Uses a 3-hit attack and deals Imaginary DMG equal to 300% of his ATK to one enemy and 140% to adjacent enemies. Then gains 2 Squama Sacrosancta ' +
        '(max 3), which are spent before Skill Points.',
      tags: ['ult'],
      target: 'blast',
      energy: 5,
      toughness: { main: 20, adjacent: 20 },
      params: { dmg: ult(3.0), adj: ult(1.4), squama: flat(2), squamaMax: flat(3) },
      run(a) {
        multiHit(a, {
          label: 'Dan Heng • Imbibitor Lunae Azure\'s Aqua Ablutes All', main: a.param('ult', 'dmg'), mainSplit: SPLIT.ult, mainToughness: 20,
          adj: a.param('ult', 'adj'), adjSplit: SPLIT.ult, adjToughness: 20,
        });
        gainSquama(a, a.param('ult', 'squama') + (a.eidolon >= 2 ? 1 : 0));
        if (a.eidolon >= 2) a.api.advanceAction(a.self, 1, a.self);
      },
    },
    talent: {
      name: 'Righteous Heart',
      text: 'After each hit of an attack, he gains 1 Righteous Heart: DMG +10%, max 6 stacks, lasting until the end of his turn.',
      tags: [],
      target: 'self',
      params: { dmg: skill(0.1) },
    },
    technique: {
      name: 'Heaven-Quelling Prismadrakon',
      text: 'At the start of battle, deals Imaginary DMG equal to 120% of his ATK to all enemies and gains 1 Squama Sacrosancta.',
      tags: ['technique'],
      target: 'allEnemies',
      params: { dmg: flat(1.2), squama: flat(1) },
    },
  },

  traces: {
    minor: { imaginaryDmgBoost: 0.224, critRate: 0.12, hpPct: 0.1 },
    a2: { name: 'Star Veil', text: 'At the start of battle, regenerates 15 Energy.' },
    a4: { name: 'Aqua Reign', text: 'Chance to resist Crowd Control debuffs +35%. (No effect here: enemies do not inflict debuffs yet.)' },
    a6: { name: 'Jolt Anew', text: 'CRIT DMG +24% against enemies with an Imaginary Weakness.' },
  },

  eidolons: {
    1: { name: 'Tethered to Sky', text: 'Righteous Heart max stacks +4, and he gains 1 extra stack per hit.' },
    2: { name: 'Imperium On Cloud Nine', text: 'After his Ultimate, his action is advanced by 100% and he gains 1 extra Squama Sacrosancta.' },
    3: { name: 'Clothed in Clouds', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    4: { name: 'Zephyr\'s Bliss', text: 'Outroar lasts until the end of his next turn.' },
    5: { name: 'Fall is the Pride', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    6: { name: 'Reign, Returned', text: 'After another ally uses their Ultimate, the Imaginary RES PEN of his next Fulgurant Leap +20% (max 3 stacks).' },
  },

  exEidolon: {
    name: 'Moonset Stills the Deep',
    releasedIn: '4.7',
    text:
      'Squama Sacrosancta max +1. For every 5 Skill Points consumed by allies, he launches a Follow-Up ATK and gains DMG +240% for 3 turns, then deals Imaginary DMG ' +
      'equal to 500% of his ATK to all enemies in 6 hits and gains 1 Squama Sacrosancta. That Follow-Up ATK\'s damage counts as Basic ATK DMG.',
  },

  setup(ctx) {
    const { api, self } = ctx;

    // Righteous Heart lasts until the end of his turn (stacks from an Ultimate between turns carry into the next turn).
    ctx.on('turnEnd', ({ unit }) => {
      if (unit.id === self.id) api.removeBuff(self, RIGHTEOUS);
    });

    if (ctx.traces.a6) {
      api.addAura(self, 'danhengil.a6', (u) => u.id === self.id, [
        { stat: 'critDmg', value: 0.24, when: { custom: (q) => !!q.hit?.target.weaknesses.includes('imaginary') } },
      ]);
    }

    if (ctx.eidolon >= 6) {
      ctx.on('ultUsed', ({ unit }) => {
        if (unit.id === self.id || unit.side !== self.side || unit.kind !== 'character') return;
        api.addBuff(self, { id: E6, name: 'Reign, Returned', kind: 'buff', maxStacks: 3, dispellable: false }, { source: self });
      });
    }

    if (ctx.exEidolon) {
      ctx.on('spChanged', ({ delta, by }) => {
        if (delta < 0 && (!by || by.side === self.side)) countSpConsumed(ctx, -delta);
      });
    }

    ctx.on('battleStart', () => {
      if (ctx.traces.a2) api.gainEnergy(self, 15);
      if (!ctx.techniqueUsed) return;
      for (const e of api.enemies(self)) {
        api.dealDamage({ source: self, target: e, label: 'Dan Heng • Imbibitor Lunae Heaven-Quelling Prismadrakon', tags: ['technique'], element: 'imaginary', scaling: 'atk', multiplier: ctx.param('technique', 'dmg') });
      }
      gainSquama(ctx, ctx.param('technique', 'squama'));
    });
  },

  policy: {
    chooseAction(ctx) {
      // lee 2026-12-17: Fulgurant Leap (3 Skill Points / Squama) whenever he can pay for it, otherwise
      // the plain Basic ATK that gives a Skill Point. Transcendence and Divine Spear are never chosen.
      ctx.self.data.dhilEnhance = 3;
      if (budget(ctx) >= 3) return { slot: 'enhancedBasic' };
      return { slot: 'basic', target: autoTargetEnemy(ctx) };
    },
    wantsUlt: () => true,
  },
};
