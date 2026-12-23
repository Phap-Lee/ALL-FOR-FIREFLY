/**
 * Aglaea — 5★ Remembrance, Lightning. Archetype: memosprite DPS. Her Skill summons the memosprite
 * Garmentmaker, who stacks SPD by attacking enemies marked with "Seam Stitch"; her Ultimate enters
 * "Supreme Stance" (she takes Garmentmaker's SPD stacks, Basic ATK becomes a Joint ATK with Garmentmaker)
 * until a SPD 100 countdown makes Garmentmaker self-destruct. 3.0. No rework and no EX Eidolon (nanoka 4.7
 * live = 4.7.55 beta).
 *
 * Shows (3.0 engine additions):
 *  - A memosprite (`api.summonMemosprite`): a unit of its own on the RIGHT of Aglaea, with its own turns, SPD
 *    and HP, that inherits her stats. Its turn runs `MemospriteDef.action`, logged as "Memosprite" damage
 *    under Aglaea.
 *  - A Joint ATK: one action of Aglaea in which Garmentmaker deals its own hits (`source` = the memosprite).
 *    Each attacker's part counts as that unit attacking (Seam Stitch, the SPD stack, E1 Energy).
 *  - "When Garmentmaker disappears": the `memospriteRemoved` event (Energy, A4 stack kept, Stance ends).
 */
import { basic, flat, table } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, MemospriteAction, MemospriteDef, RotationPolicy, StatModifier, UnitState } from '../../core/types';
import { pickRandom } from '../helpers';
import { odeScale, onOde } from '../odes';
import { autoTargetEnemy, multiHit, openingToughness, splitHits } from '../runtime';

const NAME = 'Aglaea';
export const GARMENTMAKER = 'aglaea.garmentmaker';
const COUNTDOWN = 'aglaea.countdown';
export const SEAM_STITCH = 'aglaea.seamStitch';
export const SUPREME_STANCE = 'aglaea.supremeStance';
export const GM_SPEED = 'aglaea.garmentmakerSpd';
const E2_IGNORE = 'aglaea.e2';
/** Ode to Romance (Cyrene, 3.7): "Romance" (70 Energy after the next attack), and the DMG buff until Supreme Stance ends. */
export const ROMANCE = 'aglaea.romance';
export const ROMANCE_DMG = 'aglaea.odeToRomance';
/** self.data keys. */
const COUNTDOWN_ID = 'aglaeaCountdownId';
const KEPT_STACKS = 'aglaeaKeptSpdStacks';

/** Garmentmaker on the field, if any. */
export const garmentmakerOf = (ctx: KitContext): UnitState | undefined => {
  const m = ctx.api.memospriteOf(ctx.self);
  return m && m.defId === GARMENTMAKER ? m : undefined;
};
export const inSupremeStance = (u: UnitState): boolean => u.buffs.some((b) => b.def.id === SUPREME_STANCE);
const hasStitch = (u: UnitState, aglaea: UnitState) => u.buffs.some((b) => b.def.id === SEAM_STITCH && b.sourceId === aglaea.id);
/** The enemy carrying her Seam Stitch (only the most recent target has it). */
export const stitchedEnemy = (ctx: KitContext): UnitState | undefined => ctx.api.enemies(ctx.self).find((e) => hasStitch(e, ctx.self));
/** Garmentmaker's SPD Boost stacks (0 without Garmentmaker). */
export const speedStacks = (ctx: KitContext): number => {
  const gm = garmentmakerOf(ctx);
  return gm ? (ctx.api.getBuff(gm, GM_SPEED)?.stacks ?? 0) : 0;
};
const maxSpeedStacks = (ctx: KitContext) => ctx.param('memoTalent', 'maxStacks') + (ctx.eidolon >= 4 ? 1 : 0);

function speedBuff(ctx: KitContext): BuffDef {
  return {
    id: GM_SPEED, name: 'A Body Brewed by Tears (SPD)', kind: 'buff', dispellable: false, maxStacks: maxSpeedStacks(ctx),
    modifiers: [{ stat: 'spdFlat', value: ctx.param('memoTalent', 'spd') }],
  };
}
function addSpeedStack(ctx: KitContext, n = 1): void {
  const gm = garmentmakerOf(ctx);
  if (gm && n > 0) ctx.api.addBuff(gm, speedBuff(ctx), { source: ctx.self, stacks: n });
}

/** Mark the most recent target of her attacks (moves the mark from the old target). */
function stitch(ctx: KitContext, target: UnitState): void {
  const { api, self } = ctx;
  if (!target.alive || target.side === self.side) return;
  for (const e of api.enemies(self)) if (e !== target && hasStitch(e, self)) api.removeBuff(e, SEAM_STITCH);
  const modifiers: StatModifier[] = ctx.eidolon >= 1 ? [{ stat: 'vulnerability', value: 0.15 }] : [];
  // An undispellable "Other Effect" mark, not a debuff (lee 2026-12-20).
  api.addBuff(target, { id: SEAM_STITCH, name: 'Seam Stitch', kind: 'neutral', dispellable: false, modifiers }, { source: self });
}

/**
 * Everything that happens after ONE attacker (Aglaea or Garmentmaker) attacked a Seam Stitch target (lee
 * 2026-12-20): the Talent's Additional DMG only after Aglaea's attacks, E1 Energy after either,
 * Garmentmaker's SPD stack after its attacks, E4's stack after Aglaea's (Garmentmaker on the field).
 */
function afterAttackBy(ctx: KitContext, attacker: UnitState, hit: UnitState[]): void {
  const { api, self } = ctx;
  const gm = garmentmakerOf(ctx);
  const marked = hit.filter((e) => e.alive && hasStitch(e, self));
  if (attacker.id === self.id) for (const e of marked) {
    api.dealDamage({ source: self, target: e, label: 'Aglaea Seam Stitch', slot: 'talent', tags: ['additional'], element: 'lightning', scaling: 'atk', multiplier: ctx.param('talent', 'dmg') });
  }
  if (marked.length > 0 && ctx.eidolon >= 1) api.gainEnergy(self, 20);
  if (gm && attacker.id === gm.id && marked.length > 0) addSpeedStack(ctx);
  if (gm && attacker.id === self.id && marked.length > 0 && ctx.eidolon >= 4) addSpeedStack(ctx);
}

function memospriteDef(ctx: KitContext): MemospriteDef {
  const { api, self } = ctx;
  return {
    id: GARMENTMAKER,
    name: 'Garmentmaker',
    // From Aglaea's pre-combat stats (light cone base SPD included), not her in-combat buffs (lee 2026-12-20).
    spd: ctx.param('talent', 'spdPct') * api.sheetTotal(self, 'spd'),
    maxHp: ctx.param('talent', 'hpPct') * api.sheetTotal(self, 'hp') + ctx.param('talent', 'hpFlat'),
    taunt: 125,
    action: (gm): MemospriteAction => ({
      label: 'Garmentmaker Thorned Snare',
      tags: ['memosprite'],
      target: 'blast',
      // "Prioritizing enemies under the Seam Stitch state."
      wanted: stitchedEnemy(ctx),
      energy: 10,
      run(memo, target) {
        const hit = [target, ...api.adjacent(target)];
        // 5 hits on the main target, 3 on adjacent ones (wiki). The adjacent hits land with hits 1, 2 and 5 (lee
        // 2026-12-22).
        splitHits(hit.map((t) => (t === target
          ? { target: t, multiplier: ctx.param('memoSkill', 'dmg'), toughness: 10, split: [0.3, 0.3, 0.1, 0.1, 0.2] }
          : { target: t, multiplier: ctx.param('memoSkill', 'adj'), toughness: 5, split: [0.25, 0.25, 0, 0, 0.5] })),
        (t, multiplier, opts) => api.dealDamage({
          source: memo, target: t, label: 'Garmentmaker Thorned Snare', slot: 'memoSkill', tags: ['memosprite'], element: 'lightning', scaling: 'atk', multiplier, ...opts,
        }));
        afterAttackBy(ctx, gm, hit);
      },
    }),
  };
}

/** Summon Garmentmaker if absent (Skill, Ultimate, Technique). Returns it and whether it is new. */
function summon(ctx: KitContext): { gm: UnitState; fresh: boolean } {
  const { api, self } = ctx;
  const old = garmentmakerOf(ctx);
  if (old) return { gm: old, fresh: false };
  const gm = api.summonMemosprite(self, memospriteDef(ctx));
  // A4: SPD stacks kept from the last Garmentmaker.
  const kept = Number(self.data[KEPT_STACKS] ?? 0);
  self.data[KEPT_STACKS] = 0;
  if (kept > 0) addSpeedStack(ctx, kept);
  // E2 stacks are shared by both units.
  const e2 = api.getBuff(self, E2_IGNORE);
  if (e2) api.addBuff(gm, e2.def, { source: self, stacks: e2.stacks });
  // Memosprite Talent "The Speeding Summer": its action advances by 100% when summoned.
  api.advanceAction(gm, ctx.param('memoTalent', 'advance'), self);
  return { gm, fresh: true };
}

function removeCountdown(ctx: KitContext): void {
  const id = ctx.self.data[COUNTDOWN_ID] as string | undefined;
  const c = id ? ctx.api.unit(id) : undefined;
  if (c) ctx.api.removeSummon(c);
  ctx.self.data[COUNTDOWN_ID] = undefined;
}

/** Supreme Stance: Joint ATK in Stance, Skill to summon Garmentmaker, else Basic ATK. Ultimate whenever ready. */
const aglaeaPolicy: RotationPolicy = {
  chooseAction(ctx) {
    if (inSupremeStance(ctx.self)) return { slot: 'enhancedBasic', target: stitchedEnemy(ctx) };
    if (!garmentmakerOf(ctx) && ctx.api.sp > 0) return { slot: 'skill' };
    return { slot: 'basic', target: stitchedEnemy(ctx) ?? autoTargetEnemy(ctx) };
  },
  wantsUlt: () => true,
};

export const aglaea: CharacterKit = {
  id: 'aglaea',
  name: NAME,
  rarity: 5,
  signatureLightCone: 'time-woven-into-gold',
  path: 'remembrance',
  element: 'lightning',
  meta: {
    gameVersion: '4.7',
    releasedIn: '3.0',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1402',
      'https://static.nanoka.cc/hsr/4.7/en/character/1402.json',
      'https://honkai-star-rail.fandom.com/wiki/Slash_by_a_Thousandfold_Kiss',
      'https://honkai-star-rail.fandom.com/wiki/Rise,_Exalted_Renown',
      'https://honkai-star-rail.fandom.com/wiki/Memosprite',
    ],
    notes: [
      'Confirmed by lee 2026-12-22: the Joint ATK locks its Blast targets when it is cast, so Garmentmaker never moves on to an enemy outside it. If Aglaea\'s half defeats all of them, there is no second attack. Known difference: in the live game defeated enemies stay until the action ends, so the second half still "hits" them for 0 and its on-attack effects fire (E1\'s second 20 Energy, a second Brocade, Robin\'s 2 Energy, Feixiao\'s half stack); the sim counts a little less there.',
      'Confirmed by lee 2026-12-22: when only the main target dies in Aglaea\'s half, Garmentmaker still hits the living neighbours. When nobody is left there is no second attack, so no second E1 Energy or Brocade.',
      'Confirmed by lee 2026-12-22: a Joint ATK is 2 attacks inside 1 action, Aglaea first, then Garmentmaker. "After an ally attacks" effects fire twice (Robin, Tribbie, The Herta, Moze, Feixiao, Super Break, ...); buffs on only one of the two, "uses a Basic ATK / Skill / Ultimate" effects and "takes action" effects count it once.',
      'Confirmed by lee 2026-12-20: Default policy: Skill only when Garmentmaker is absent (the heal is wasted otherwise), Basic ATK on the Seam Stitch target, Joint ATK in Stance, Ultimate whenever ready (also inside Stance, which resets the countdown before it runs out).',
      'Confirmed by lee 2026-12-20: the Talent\'s Seam Stitch Additional DMG follows only Aglaea\'s attacks (not Garmentmaker\'s Thorned Snare); E1\'s 20 Energy follows both. A Joint ATK on the marked enemy = 1 Additional DMG and 40 Energy (ERR-boosted) at E1.',
      'Confirmed by lee 2026-12-20: the attack that applies Seam Stitch already triggers it. Seam Stitch is an undispellable "Other Effect" (mark), not a debuff, on the main target only, and stays when Garmentmaker leaves.',
      'Confirmed by lee 2026-12-20: Garmentmaker\'s SPD (35%) and Max HP (66% + 720) come from Aglaea\'s pre-combat stats (light cone base SPD included) when it is summoned; in-combat buffs on her do not count.',
      'Confirmed by lee 2026-12-20: E4 gives a SPD stack after Aglaea attacks the Seam Stitch target while Garmentmaker is out, and the cap is 7; a Joint ATK on the mark gives 2 stacks (one per half).',
      'Confirmed by lee 2026-12-20: E2 adds a stack whenever Aglaea or Garmentmaker acts (Skill and Ultimate too) and resets when any other unit (ally or enemy) actively uses a Basic ATK, Skill, Ultimate or Memosprite Skill; follow-ups, Counters and summons do not reset it.',
      'Confirmed by lee 2026-12-20: E6 reads the HIGHER of Aglaea\'s and Garmentmaker\'s SPD for both halves of the Joint ATK. A2 ATK is live.',
      'Confirmed by lee 2026-12-20: the Skill advances Aglaea 100% and Garmentmaker\'s The Speeding Summer advances it 100% (Aglaea first on the tie). Technique: summons Garmentmaker, 100% ATK to all (20 Toughness), 30 Energy (after the A6 50% floor), Seam Stitch on a random enemy. A4 keeps 1 stack.',
      'No rework ("enhanced") kit and no EX Eidolon on nanoka; 4.7 live and the 4.7.55 beta have the same numbers.',
      'Toughness (nanoka show_stance_list / 3): Basic ATK 10. Joint ATK 10 + 5 adjacent from Aglaea and again from Garmentmaker (wiki). Thorned Snare 10 + 5 adjacent. Technique 20 to all.',
      'Energy (nanoka): Basic ATK 20, Skill 20, Joint ATK 20 (no Skill Point), Ultimate 5, Thorned Snare 10 for Aglaea. Max Energy 350.',
      'Garmentmaker: aggro 125, SPD 35% of Aglaea\'s when summoned, Max HP 66% of hers + 720. Memosprite Skill and Talent max Lv6 (E3/E5 +1).',
      'Wiki: summoned by the Skill, Aglaea acts first, then Garmentmaker (its Talent advances it 100%).',
      'Knock-downs are not simulated (HP never drops below 1, memosprites too), so Garmentmaker only leaves when the countdown ends; its Skill heal and the Ultimate HP refill only show in the log.',
      'Multi-hit splits (Basic 20/20/60, Joint ATK 4 hits, Thorned Snare 5 + 3 hits) are dealt hit by hit (lee 2026-12-22). The 3 adjacent hits of Thorned Snare land with its hits 1, 2 and 5.',
      'Ode to Romance (3.7) works only with Cyrene in the team. Its text is in her Memosprite Skill, its rules are in the notes of cyrene.ts.',
    ],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 1241.856, atk: 698.544, def: 485.1, spd: 102 },
  ultResource: { key: 'energy', label: 'Energy', cost: 350, max: 350 },
  maxLevels: { memoSkill: 6, memoTalent: 6 },

  abilities: {
    basic: {
      name: 'Thorned Nectar',
      text: "Deals Lightning DMG equal to 100% of Aglaea's ATK to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        multiHit(a, a.target, a.param('basic', 'dmg'), [0.2, 0.2, 0.6], { toughness: 10 });
      },
    },
    enhancedBasic: {
      name: 'Slash by a Thousandfold Kiss',
      text:
        "Aglaea and Garmentmaker launch a Joint ATK on the target, each dealing Lightning DMG equal to 200% of their ATK to the target and 90% to adjacent targets. Cannot recover Skill Points.",
      tags: ['basic'],
      target: 'blast',
      sp: 0,
      energy: 20,
      toughness: { main: 20, adjacent: 10 },
      params: { dmg: basic(2.0), adj: basic(0.9), gmDmg: basic(2.0), gmAdj: basic(0.9) },
      canUse: (ctx) => inSupremeStance(ctx.self),
      run(a) {
        const { api, self } = a;
        const hit = [a.target, ...api.adjacent(a.target)];
        // Aglaea first, then Garmentmaker (wiki).
        // Aglaea's half is 4 equal hits on everyone, Garmentmaker's is 1 (lee 2026-12-22).
        splitHits(hit.map((t) => ({ target: t, multiplier: a.param('enhancedBasic', t === a.target ? 'dmg' : 'adj'), toughness: t === a.target ? 10 : 5, split: [0.25, 0.25, 0.25, 0.25] })), a.hit);
        if (garmentmakerOf(a)) stitch(a, a.target);
        afterAttackBy(a, self, hit);
        const gm = garmentmakerOf(a);
        if (!gm) return;
        api.memospriteHalf(gm, () => hit.filter((t) => t.alive), (live) => {
          for (const t of live) {
            api.dealDamage({
              source: gm, target: t, label: 'Garmentmaker Slash by a Thousandfold Kiss', slot: 'enhancedBasic', tags: ['basic'], element: 'lightning', scaling: 'atk',
              multiplier: a.param('enhancedBasic', t === a.target ? 'gmDmg' : 'gmAdj'), toughness: t === a.target ? 10 : 5,
            });
          }
          afterAttackBy(a, gm, live);
        });
      },
    },
    skill: {
      name: 'Rise, Exalted Renown',
      text: 'Restores HP to Garmentmaker by 50% of its Max HP. If Garmentmaker is absent, summons it and Aglaea immediately takes action.',
      tags: [],
      target: 'self',
      energy: 20,
      params: { heal: table([0.25, 0.275, 0.3, 0.325, 0.35, 0.375, 0.40625, 0.4375, 0.46875, 0.5, 0.525, 0.55, 0.575, 0.6, 0.625]) },
      canUse: (ctx) => !inSupremeStance(ctx.self),
      run(a) {
        const { api, self } = a;
        const old = garmentmakerOf(a);
        if (old) {
          api.heal(self, old, a.param('skill', 'heal') * api.maxHp(old), 'Aglaea Rise, Exalted Renown');
          return;
        }
        summon(a);
        api.advanceAction(self, 1, self);
      },
    },
    ult: {
      name: 'Dance, Destined Weaveress',
      text:
        'Summons Garmentmaker (or restores its HP to max). Aglaea enters "Supreme Stance" and immediately takes action: she gains Garmentmaker\'s SPD Boost stacks, each +15% SPD, ' +
        'her Basic ATK becomes the Joint ATK "Slash by a Thousandfold Kiss" and she cannot use her Skill. A countdown with SPD 100 makes Garmentmaker self-destruct; using the Ultimate again resets it. ' +
        'When Garmentmaker disappears, Supreme Stance ends.',
      tags: [],
      target: 'self',
      energy: 5,
      params: {
        spdPerStack: table([0.1, 0.105, 0.11, 0.115, 0.12, 0.125, 0.13125, 0.1375, 0.14375, 0.15, 0.155, 0.16, 0.165, 0.17, 0.175]),
        countdownSpd: flat(100),
      },
      run(a) {
        const { api, self } = a;
        const { gm, fresh } = summon(a);
        if (!fresh) api.setHp(gm, api.maxHp(gm), 'Aglaea Dance, Destined Weaveress');
        const perStack = a.param('ult', 'spdPerStack');
        const stance: StatModifier[] = [{ stat: 'spdPct', value: () => perStack * speedStacks(a) }];
        if (a.eidolon >= 6) stance.push({ stat: 'lightningResPen', value: 0.2 });
        api.addBuff(self, { id: SUPREME_STANCE, name: 'Supreme Stance', kind: 'buff', dispellable: false }, { source: self, modifiers: stance });
        removeCountdown(a);
        const countdown = api.addSummon(self, {
          id: COUNTDOWN,
          name: 'Supreme Stance',
          spd: a.param('ult', 'countdownSpd'),
          fixedSpd: true,
          countdown: true,
          label: 'Aglaea Supreme Stance ends',
          canAct: () => false,
          onTurn: () => {},
        });
        self.data[COUNTDOWN_ID] = countdown.id;
        api.advanceAction(self, 1, self);
      },
    },
    talent: {
      name: 'Rosy-Fingered',
      text:
        "Garmentmaker has an initial SPD equal to 35% of Aglaea's SPD and a Max HP equal to 66% of Aglaea's Max HP plus 720. While Garmentmaker is on the field, Aglaea's attacks inflict \"Seam Stitch\" on the target. " +
        'After attacking enemies in Seam Stitch, further deals Lightning Additional DMG equal to 30% of Aglaea\'s ATK. Seam Stitch only stays on the most recent target.',
      tags: [],
      target: 'none',
      params: {
        dmg: table([0.12, 0.138, 0.156, 0.174, 0.192, 0.21, 0.2325, 0.255, 0.2775, 0.3, 0.318, 0.336, 0.354, 0.372, 0.39]),
        spdPct: flat(0.35),
        hpPct: table([0.44, 0.4675, 0.495, 0.5225, 0.55, 0.572, 0.594, 0.616, 0.638, 0.66, 0.682, 0.704, 0.726, 0.748, 0.77]),
        hpFlat: table([180, 247.5, 315, 382.5, 450, 504, 558, 612, 666, 720, 774, 828, 882, 936, 990]),
      },
    },
    memoSkill: {
      name: 'Thorned Snare',
      text: "Garmentmaker deals Lightning DMG equal to 110% of its ATK to one enemy and 66% to adjacent targets, prioritizing the Seam Stitch target.",
      tags: ['memosprite'],
      target: 'blast',
      energy: 10,
      toughness: { main: 10, adjacent: 5 },
      params: { dmg: basic(1.1), adj: basic(0.66) },
    },
    memoTalent: {
      name: 'A Body Brewed by Tears',
      text:
        "After attacking an enemy in Seam Stitch, Garmentmaker's SPD +55, stacking up to 6 times. When it acts, it uses Thorned Snare. " +
        'When summoned, its action advances by 100% (The Speeding Summer). When it disappears, Aglaea regenerates 20 Energy (Bloom of Drying Grass).',
      tags: [],
      target: 'none',
      params: {
        spd: table([44, 46.2, 48.4, 50.6, 52.8, 55, 57.2, 59.4, 61.6, 63.8]),
        maxStacks: flat(6),
        advance: flat(1),
        energyOnLeave: flat(20),
      },
    },
    technique: {
      name: 'Meteoric Sunder',
      text:
        "Summons Garmentmaker. After entering battle, regenerates 30 Energy and deals Lightning DMG equal to 100% of Aglaea's ATK to all enemies, then inflicts Seam Stitch on a random enemy.",
      tags: ['technique'],
      target: 'allEnemies',
      toughness: { main: 20, all: 20 },
      params: { dmg: flat(1), energy: flat(30) },
    },
  },

  attackTechnique: true,

  traces: {
    minor: { lightningDmgBoost: 0.224, critRate: 0.12, defPct: 0.125 },
    a2: { name: "The Myopic's Doom", text: "While in Supreme Stance, Aglaea's and Garmentmaker's ATK increases by 720% of Aglaea's SPD plus 360% of Garmentmaker's SPD." },
    a4: { name: 'Last Thread of Fate', text: 'When Garmentmaker disappears, up to 1 stack of its SPD Boost is kept and given back when it is summoned again.' },
    a6: { name: 'The Speeding Sol', text: 'At the start of battle, if Energy is lower than 50%, regenerates Energy to 50%.' },
  },

  eidolons: {
    1: { name: 'Drift at the Whim of Venus', text: 'The enemy in Seam Stitch takes 15% more DMG. After Aglaea or Garmentmaker attacks it, additionally regenerates 20 Energy.' },
    2: {
      name: 'Sail on the Raft of Eyelids',
      text: 'When Aglaea or Garmentmaker takes action, their DMG ignores 14% of the target\'s DEF, stacking up to 3 times, until any other unit actively uses an ability.',
    },
    3: { name: 'Bequeath in the Coalescence of Dew', text: 'Skill +2, Basic ATK +1, Memosprite Talent +1.', levelBoosts: { skill: 2, basic: 1, memoTalent: 1 } },
    4: { name: 'Flicker Below the Surface of Marble', text: 'The SPD Boost max stacks +1. After Aglaea uses an attack, Garmentmaker also gains the SPD Boost.' },
    5: { name: 'Weave Under the Shroud of Woe', text: 'Ultimate +2, Talent +2, Memosprite Skill +1.', levelBoosts: { ult: 2, talent: 2, memoSkill: 1 } },
    6: {
      name: 'Fluctuate in the Tapestry of Fates',
      text: "In Supreme Stance, Aglaea's and Garmentmaker's Lightning RES PEN +20%. When Aglaea's or Garmentmaker's SPD is above 160/240/320, their Joint ATK DMG increases by 10%/30%/60%.",
    },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const gmOf = () => garmentmakerOf(ctx);
    const isGm = (u: UnitState) => u.kind === 'memosprite' && u.ownerId === self.id && u.defId === GARMENTMAKER;

    ctx.on('battleStart', () => {
      if (ctx.traces.a6 && self.energy < 0.5 * api.maxEnergy(self)) api.gainEnergy(self, 0.5 * api.maxEnergy(self) - self.energy, { fixed: true });
      if (!ctx.techniqueUsed) return;
      summon(ctx);
      api.gainEnergy(self, ctx.param('technique', 'energy'));
      for (const e of api.enemies(self)) {
        api.dealDamage({ source: self, target: e, label: 'Aglaea Meteoric Sunder', slot: 'technique', tags: ['technique'], element: 'lightning', scaling: 'atk', multiplier: ctx.param('technique', 'dmg'), toughness: openingToughness(ctx) });
      }
      const target = pickRandom(api, api.enemies(self));
      if (target) stitch(ctx, target);
    });

    // Her own attacks outside the Joint ATK (which handles both attackers itself): Basic ATK marks its target.
    ctx.on('afterAttack', ({ unit, slot, targets, hits }) => {
      if (unit.id !== self.id || slot === 'enhancedBasic') return;
      const hit = [...new Set(hits.map((h) => h.request.target))].filter((t) => t.side !== self.side);
      if (hit.length === 0) return;
      if (gmOf() && targets[0] && hit.includes(targets[0])) stitch(ctx, targets[0]);
      afterAttackBy(ctx, self, hit);
    });

    // The countdown's turn: Garmentmaker self-destructs.
    ctx.on('summonTurnStart', ({ unit }) => {
      if (unit.id !== self.data[COUNTDOWN_ID]) return;
      const gm = gmOf();
      if (gm) api.removeMemosprite(gm, 'Supreme Stance countdown');
      else removeCountdown(ctx);
    });

    // Ode to Romance (Cyrene, 3.7).
    onOde(ctx, () => {
      addSpeedStack(ctx, maxSpeedStacks(ctx));
      api.addBuff(self, { id: ROMANCE, name: 'Romance', kind: 'buff', dispellable: false }, { source: self });
      api.addBuff(self, { id: ROMANCE_DMG, name: 'Ode to Romance', kind: 'buff', dispellable: false }, { source: self });
    });
    api.addAura(self, `${ROMANCE_DMG}.both`, (u) => (u.id === self.id || isGm(u)) && !!api.getBuff(self, ROMANCE_DMG), [
      { stat: 'dmgBoost', value: () => 0.72 * odeScale(ctx) },
      { stat: 'defIgnore', value: () => 0.36 * odeScale(ctx) },
    ]);
    ctx.on('afterAttack', ({ unit }) => {
      if ((unit.id !== self.id && !isGm(unit)) || !api.getBuff(self, ROMANCE)) return;
      api.removeBuff(self, ROMANCE);
      api.gainEnergy(self, 70);
    });

    // Garmentmaker disappears: Supreme Stance ends, 20 Energy, A4 keeps 1 SPD stack.
    ctx.on('memospriteRemoved', ({ unit, owner }) => {
      if (owner.id !== self.id || unit.defId !== GARMENTMAKER) return;
      removeCountdown(ctx);
      if (inSupremeStance(self)) api.removeBuff(self, ROMANCE_DMG);
      api.removeBuff(self, SUPREME_STANCE);
      api.gainEnergy(self, ctx.param('memoTalent', 'energyOnLeave'));
      if (ctx.traces.a4) self.data[KEPT_STACKS] = Math.min(1, Number(unit.data.lastSpeedStacks ?? 0));
    });
    // Buffs are removed before memospriteRemoved fires, so remember the stacks while they exist.
    ctx.on('buffApplied', ({ buff }) => {
      if (buff.def.id === GM_SPEED) {
        const gm = api.unit(buff.holderId);
        if (gm) gm.data.lastSpeedStacks = buff.stacks;
      }
    });

    // A2: ATK + 720% of Aglaea's SPD + 360% of Garmentmaker's SPD for both, in Supreme Stance.
    if (ctx.traces.a2) {
      api.addAura(self, 'aglaea.a2', (u) => (u.id === self.id || isGm(u)) && inSupremeStance(self), [
        {
          stat: 'atkFlat',
          value: () => {
            const gm = gmOf();
            return 7.2 * api.total(self, 'spd') + (gm ? 3.6 * api.total(gm, 'spd') : 0);
          },
        },
      ]);
    }

    // E6: RES PEN for Garmentmaker in Stance (Aglaea's is on the Stance buff); Joint ATK DMG by SPD.
    if (ctx.eidolon >= 6) {
      api.addAura(self, 'aglaea.e6.pen', (u) => isGm(u) && inSupremeStance(self), [{ stat: 'lightningResPen', value: 0.2 }]);
      api.addAura(self, 'aglaea.e6.joint', (u) => u.id === self.id || isGm(u), [
        {
          stat: 'dmgBoost',
          when: { custom: (q) => q.hit?.slot === 'enhancedBasic' },
          // The higher of the two SPDs counts for both halves (lee 2026-12-20).
          value: (q) => {
            const gm = gmOf();
            const spd = Math.max(q.api.total(self, 'spd'), gm ? q.api.total(gm, 'spd') : 0);
            return spd > 320 ? 0.6 : spd > 240 ? 0.3 : spd > 160 ? 0.1 : 0;
          },
        },
      ]);
    }

    // E2: DEF ignore stacks on both, while nobody else acts.
    if (ctx.eidolon >= 2) {
      const def: BuffDef = { id: E2_IGNORE, name: 'Sail on the Raft of Eyelids', kind: 'buff', dispellable: false, maxStacks: 3, modifiers: [{ stat: 'defIgnore', value: 0.14 }] };
      const clear = () => {
        api.removeBuff(self, E2_IGNORE);
        const gm = gmOf();
        if (gm) api.removeBuff(gm, E2_IGNORE);
      };
      ctx.on('beforeAction', ({ unit, kind }) => {
        if (unit.id === self.id || isGm(unit)) {
          api.addBuff(self, def, { source: self });
          const gm = gmOf();
          if (gm) api.addBuff(gm, def, { source: self });
        } else if (kind === 'turn' || kind === 'extraTurn' || kind === 'linked' || kind === 'ult') {
          clear();
        }
      });
      ctx.on('enemyAction', () => clear());
    }
  },

  policy: aglaeaPolicy,
};
