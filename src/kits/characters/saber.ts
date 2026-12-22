/**
 * Saber — 5★ Destruction, Wind. Archetype: Energy-hungry AoE Ultimate DPS (Max Energy 360). 3.4 (Fate collaboration).
 * No rework and no EX Eidolon (nanoka 4.7 live = 4.7.55 beta).
 *
 * Shows (3.4 engine addition: the `energyOverflow` event):
 *  - A stored resource, Core Resonance: every ally Ultimate gives 3 points, and one empowered Skill turns ALL of them
 *    into Energy when that fills her bar.
 *  - Overflow Energy: what does not fit under 360 is stored (up to 120) and paid back after her Ultimate.
 *  - Mana Burst: a one-time "act immediately" that fires by itself as soon as the empowered Skill is possible.
 *  - An Ultimate that replaces the next Basic ATK and locks the Skill until it is used.
 */
import { basic, flat, skill } from '../../core/scaling';
import type { CharacterKit, KitContext, RotationPolicy } from '../../core/types';
import { cannotAct } from '../../core/types';
import { pickRandom } from '../helpers';
import { autoTargetEnemy } from '../runtime';

const NAME = 'Saber';
/** Buff ids */
export const TALENT_DMG = 'saber.dragonReactorCore';
export const A6_SKILL_CD = 'saber.crownOfTheStar';
export const A6_STACK_CD = 'saber.crownOfTheStarStacks';
export const MANA_BURST = 'saber.manaBurst';
export const E2_DEF_IGNORE = 'saber.e2';
export const E4_RES_PEN = 'saber.e4';
const TECHNIQUE_ATK = 'saber.technique';
/** self.resources keys */
export const CORE_RESONANCE = 'coreResonance';
export const OVERFLOW = 'overflowEnergy';
/** self.data keys */
const SCEPTER = 'saberScepter';
const ULTS = 'saberUlts';

/** Hit splits (wiki): Skill 10% x 3 + 70%; Release, the Golden Scepter 50% x 2. */
const SKILL_SPLIT = [0.1, 0.1, 0.1, 0.7];
const SCEPTER_SPLIT = [0.5, 0.5];

export const resonanceOf = (ctx: KitContext): number => ctx.self.resources[CORE_RESONANCE] ?? 0;
/** After her Ultimate only "Release, the Golden Scepter" can be used. */
export const mustRelease = (ctx: KitContext): boolean => !!ctx.self.data[SCEPTER];

/** Gain Core Resonance (max 99). A6: CRIT DMG +4% per point (max 8). E2: DEF ignore 1% per point (max 15). */
function gainResonance(ctx: KitContext, n: number): void {
  const { api, self } = ctx;
  self.resources[CORE_RESONANCE] = Math.min(ctx.param('talent', 'maxResonance'), resonanceOf(ctx) + n);
  if (ctx.traces.a6) {
    api.addBuff(self, { id: A6_STACK_CD, name: 'Crown of the Star (Core Resonance)', kind: 'buff', dispellable: false, maxStacks: 8, modifiers: [{ stat: 'critDmg', value: 0.04 }] }, { source: self, stacks: n });
  }
  if (ctx.eidolon >= 2) {
    api.addBuff(self, { id: E2_DEF_IGNORE, name: 'The Lost Oath of the Round Table', kind: 'buff', dispellable: false, maxStacks: 15, modifiers: [{ stat: 'defIgnore', value: 0.01 }] }, { source: self, stacks: n });
  }
}

/** Would one Skill plus all her Core Resonance fill the Energy bar? The Skill's own 30 Energy (with ERR) counts. */
export function resonanceFills(ctx: KitContext): boolean {
  const { api, self } = ctx;
  const points = resonanceOf(ctx);
  if (points <= 0) return false;
  const fromSkill = ctx.param('skill', 'energy') * (1 + api.getStat(self, 'energyRegen'));
  return self.energy + fromSkill + points * ctx.param('talent', 'energyPerPoint') >= api.maxEnergy(self) - 1e-9;
}

/** A2 Mana Burst: as soon as the empowered Skill is possible, +1 Skill Point and she acts right away. */
function checkManaBurst(ctx: KitContext): void {
  const { api, self } = ctx;
  if (!self.alive || !api.getBuff(self, MANA_BURST) || cannotAct(self) || mustRelease(ctx)) return;
  // With a full bar her Ultimate comes next (and then the Golden Scepter), so the effect waits.
  if (self.energy >= api.maxEnergy(self) - 1e-9 || !resonanceFills(ctx)) return;
  api.removeBuff(self, MANA_BURST);
  api.gainSP(1, self);
  api.advanceAction(self, 1, self);
}

function giveManaBurst(ctx: KitContext): void {
  if (ctx.traces.a2) ctx.api.addBuff(ctx.self, { id: MANA_BURST, name: 'Mana Burst', kind: 'neutral', dispellable: false }, { source: ctx.self });
}

/** The Golden Scepter when it is due, else Skill with a Skill Point, else Basic ATK. */
const saberPolicy: RotationPolicy = {
  chooseAction(ctx) {
    if (mustRelease(ctx)) return { slot: 'enhancedBasic' };
    if (ctx.api.sp > 0) return { slot: 'skill' };
    return { slot: 'basic', target: autoTargetEnemy(ctx) };
  },
  wantsUlt: () => true,
};

export const saber: CharacterKit = {
  id: 'saber',
  name: NAME,
  rarity: 5,
  signatureLightCone: 'a-thankless-coronation',
  path: 'destruction',
  element: 'wind',
  meta: {
    gameVersion: '4.7',
    releasedIn: '3.4',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1014',
      'https://static.nanoka.cc/hsr/4.7/en/character/1014.json',
      'https://honkai-star-rail.fandom.com/wiki/Strike_Air:_Hammer_of_the_Wind_King',
      'https://honkai-star-rail.fandom.com/wiki/Excalibur',
      'https://honkai-star-rail.fandom.com/wiki/Knight_of_the_Dragon',
      'https://honkai-star-rail.fandom.com/wiki/Blessing_of_the_Lake',
    ],
    notes: [
      'No rework ("enhanced") kit and no EX Eidolon on nanoka; 4.7 live and the 4.7.55 beta have the same numbers.',
      'Energy (nanoka sp_base): Basic 20, Skill 30, Ultimate 5, Release, the Golden Scepter 30. Core Resonance gives a fixed 8 per point.',
      'Toughness (nanoka show_stance_list / 3, wiki): Basic 10; Skill 20 + 10 adjacent; Ultimate 40 to all + 2 per bounce; Release, the Golden Scepter 20 to all.',
      'Hit splits (wiki): Skill 10% + 10% + 10% + 70%; Release, the Golden Scepter 50% + 50%. The wiki gives none for the Ultimate, so the AoE part is one hit.',
      'Release, the Golden Scepter is her Basic ATK: it recovers 1 Skill Point and is Basic ATK DMG.',
      'Confirmed by lee 2026-12-22: Policy: Release, the Golden Scepter when it is due, else Skill whenever there is a Skill Point, else Basic ATK; Ultimate as soon as it is ready. She does not save Core Resonance on purpose.',
      'Confirmed by lee 2026-12-22: "Her Energy can be fully regenerated by consuming Core Resonance after this instance of Skill attack": current Energy + the Skill\'s own 30 (with Energy Regeneration Rate) + 8 (fixed) per Core Resonance point must reach 360, with at least 1 point. The same check is used for Mana Burst.',
      'Confirmed by lee 2026-12-22: The empowered Skill adds +14% per Core Resonance point to the main target\'s AND to the adjacent targets\' multiplier (150% and 75%).',
      'Confirmed by lee 2026-12-22: The empowered Skill gives no new Core Resonance (the +3 is the "otherwise" case). Without it, the +3 comes before the hits, so its Crown of the Star stacks already count for that Skill.',
      'Confirmed by lee 2026-12-22: Dragon Reactor Core: "any ally target uses Ultimate" includes Saber herself and applies the moment the Ultimate is used, so her own Ultimate already gets DMG +60%. The 2 turns count on her turns and every new Ultimate refreshes them.',
      'Confirmed by lee 2026-12-22: Mana Burst (A2) fires by itself after any ally\'s or enemy\'s action, and when the battle starts, as soon as the condition is met. It is an Action Advance of 100% (not an extra turn). Not while she still has to use Release, the Golden Scepter, and not when her bar is already full. It gives 1 Skill Point, does not stack, does not expire, and comes back after Release, the Golden Scepter.',
      'Confirmed by lee 2026-12-22: Blessing of the Lake (A4): the overflow (at most 120, E6: 200) is Energy after Energy Regeneration Rate, also what Core Resonance and enemy hits would have given past 360. After her Ultimate (and the Ultimate\'s own 5 Energy) all of it comes back as fixed Energy.',
      'Confirmed by lee 2026-12-22: Blessing of the Lake: "if Energy is below 60%" is checked at battle start: she normally starts at 50% (180) and goes to 216.',
      'Confirmed by lee 2026-12-22: Crown of the Star (A6): using the Skill gives CRIT DMG +50% before its hits, for 2 turns; that turn does not count down (standing rule). The +4% stacks count points GAINED in the battle (max 8), are never lost, and points past the 99 cap still count.',
      'Confirmed by lee 2026-12-22: Release, the Golden Scepter: the extra hit (150% with 2 enemies, 220% with 1) looks at the number of enemies when the ability is used, and comes after the first two hits. It reduces no Toughness.',
      'Confirmed by lee 2026-12-22: "Only Release, the Golden Scepter can be used" lasts until she uses it, on her next turn. Her Ultimate is not blocked by it.',
      'Confirmed by lee 2026-12-22: Excalibur: the 280% hits all enemies first, then 10 separate random hits of 110%.',
      'Confirmed by lee 2026-12-22: E1: +1 Core Resonance after every Basic ATK (Release, the Golden Scepter included) and Skill, after the attack; after an empowered Skill she so starts again with 1.',
      'Confirmed by lee 2026-12-22: E2: the DEF ignore counts points gained (max 15) and applies to all her damage. The +7% per point makes the empowered Skill +21% per point.',
      'Confirmed by lee 2026-12-22: E4: the +4% Wind RES PEN comes after the Ultimate, so the first Ultimate only has +8%. The stacks never expire.',
      'Confirmed by lee 2026-12-22: E6: the 300 fixed Energy comes after her 1st, 4th, 7th ... Ultimate, after the stored overflow is paid back; what does not fit is stored again (up to 200).',
      'Confirmed by lee 2026-12-22: Technique on: ATK +35% for 2 turns and +2 Core Resonance at battle start (3 in total with the Talent).',
    ],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 1241.856, atk: 601.524, def: 654.885, spd: 101 },
  ultResource: { key: 'energy', label: 'Energy', cost: 360, max: 360 },

  abilities: {
    basic: {
      name: 'Invisible Air: Barrier of the Wind King',
      text: "Deals Wind DMG equal to 100% of Saber's ATK to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1) },
      canUse: (ctx) => !mustRelease(ctx),
      run(a) {
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10 });
      },
    },
    enhancedBasic: {
      name: 'Release, the Golden Scepter',
      text:
        "Replaces the next Basic ATK after the Ultimate. Gains 2 Core Resonance and deals Wind DMG equal to 150% of Saber's ATK to all enemies. " +
        'With 2 / 1 enemies on the field, deals another 150% / 220% to all of them.',
      tags: ['basic'],
      target: 'allEnemies',
      sp: 1,
      energy: 30,
      toughness: { main: 20, all: 20 },
      params: { dmg: basic(1.5), extra2: basic(1.5), extra1: basic(2.2), resonance: flat(2) },
      canUse: (ctx) => mustRelease(ctx),
      run(a) {
        const { api, self } = a;
        self.data[SCEPTER] = false;
        giveManaBurst(a);
        gainResonance(a, a.param('enhancedBasic', 'resonance'));
        const foes = api.enemies(self);
        for (const part of SCEPTER_SPLIT) for (const t of foes) if (t.alive) a.hit(t, a.param('enhancedBasic', 'dmg') * part, { toughness: 20 * part });
        const extra = foes.length === 1 ? a.param('enhancedBasic', 'extra1') : foes.length === 2 ? a.param('enhancedBasic', 'extra2') : 0;
        if (extra > 0) for (const t of foes) if (t.alive) a.hit(t, extra);
      },
    },
    skill: {
      name: 'Strike Air: Hammer of the Wind King',
      text:
        "Deals Wind DMG equal to 150% of Saber's ATK to one designated enemy and 75% to adjacent targets. If consuming her Core Resonance after this Skill can fill her Energy, " +
        'the multiplier goes up by 14% per point and all Core Resonance is consumed for Energy after the attack. Otherwise gains 3 Core Resonance.',
      tags: ['skill'],
      target: 'blast',
      energy: 30,
      toughness: { main: 20, adjacent: 10 },
      params: { dmg: skill(1.5), adj: skill(0.75), perPoint: skill(0.14), resonance: flat(3), energy: flat(30) },
      canUse: (ctx) => !mustRelease(ctx),
      run(a) {
        const { api, self } = a;
        if (a.traces.a6) api.addBuff(self, { id: A6_SKILL_CD, name: 'Crown of the Star', kind: 'buff', duration: 2, modifiers: [{ stat: 'critDmg', value: 0.5 }] }, { source: self });
        const empowered = resonanceFills(a);
        const points = empowered ? resonanceOf(a) : 0;
        if (!empowered) gainResonance(a, a.param('skill', 'resonance'));
        const bonus = points * (a.param('skill', 'perPoint') + (a.eidolon >= 2 ? 0.07 : 0));
        const adjacent = api.adjacent(a.target);
        for (const part of SKILL_SPLIT) {
          if (a.target.alive) a.hit(a.target, (a.param('skill', 'dmg') + bonus) * part, { toughness: 20 * part });
          for (const t of adjacent) if (t.alive) a.hit(t, (a.param('skill', 'adj') + bonus) * part, { toughness: 10 * part });
        }
        // The free copy of a Coup de Main (Cerydra, 3.5) keeps the points for the real Skill, so it gives no Energy for them.
        if (!empowered || api.isCopy(self)) return;
        self.resources[CORE_RESONANCE] = 0;
        api.gainEnergy(self, points * a.param('talent', 'energyPerPoint'), { fixed: true });
      },
    },
    ult: {
      name: 'Excalibur',
      text:
        "Deals Wind DMG equal to 280% of Saber's ATK to all enemies, then 10 hits of 110% to random enemies. " +
        'The next Basic ATK becomes "Release, the Golden Scepter", and only that ability can be used.',
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 40, all: 40 },
      params: { dmg: skill(2.8), bounce: skill(1.1), bounces: flat(10) },
      run(a) {
        const { api, self } = a;
        for (const t of api.enemies(self)) a.hit(t, a.param('ult', 'dmg'), { toughness: 40 });
        for (let i = 0; i < a.param('ult', 'bounces'); i++) {
          const t = pickRandom(api, api.enemies(self));
          if (t) a.hit(t, a.param('ult', 'bounce'), { toughness: 2 });
        }
        self.data[SCEPTER] = true;
      },
    },
    talent: {
      name: 'Dragon Reactor Core',
      text:
        "Gains 1 Core Resonance when entering combat. When any ally uses their Ultimate, Saber's DMG +60% for 2 turns and she gains 3 Core Resonance. " +
        'Every Core Resonance point consumed regenerates a fixed 8 Energy.',
      tags: [],
      target: 'none',
      params: { dmg: skill(0.6), turns: flat(2), start: flat(1), perUlt: flat(3), energyPerPoint: flat(8), maxResonance: flat(99) },
    },
    technique: {
      name: 'Behold, the King of Knights',
      text: 'At the start of the next battle, ATK +35% for 2 turns and gains 2 Core Resonance.',
      tags: ['technique'],
      target: 'none',
      params: { atk: flat(0.35), turns: flat(2), resonance: flat(2) },
    },
  },

  traces: {
    minor: { windDmgBoost: 0.224, critRate: 0.12, hpPct: 0.1 },
    a2: {
      name: 'Knight of the Dragon',
      text:
        'CRIT Rate +20%. When entering combat or using the Enhanced Basic ATK, gains Mana Burst: as soon as her Skill and her Core Resonance can fill her Energy, ' +
        'it is consumed to recover 1 Skill Point and make Saber act immediately.',
    },
    a4: {
      name: 'Blessing of the Lake',
      text: 'Stores up to 120 overflow Energy, regenerated after her Ultimate. If Energy is below 60% when the battle starts, it goes up to 60%.',
    },
    a6: {
      name: 'Crown of the Star',
      text: 'Using the Skill gives CRIT DMG +50% for 2 turns. Each Core Resonance point gained in the battle gives CRIT DMG +4%, up to 8 stacks.',
    },
  },

  eidolons: {
    1: { name: 'The Lost White Walls', text: 'Ultimate DMG +60%. After using Basic ATK or Skill, gains 1 Core Resonance.' },
    2: {
      name: 'The Lost Oath of the Round Table',
      text: "Each Core Resonance point gained makes Saber's DMG ignore 1% of the target's DEF, up to 15 stacks. The empowered Skill gains another 7% per Core Resonance point.",
    },
    3: { name: 'A Wish Across Fifteen Centuries', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    4: { name: 'The Saga of Sixteen Winter Days', text: 'Wind RES PEN +8%. After each Ultimate another +4%, up to 3 stacks.' },
    5: { name: 'The Dreamed Utopian Dawn', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    6: {
      name: 'The Long Fated Night',
      text: "The Ultimate's Wind RES PEN +20%. Stores up to 200 overflow Energy. The first Ultimate regenerates a fixed 300 Energy, and again after every 3 Ultimates.",
    },
  },

  setup(ctx) {
    const { api, self } = ctx;
    self.resources[CORE_RESONANCE] = 0;
    self.resources[OVERFLOW] = 0;
    self.data[ULTS] = 0;

    api.addAura(self, 'saber.passives', (u) => u.id === self.id, [
      ...(ctx.traces.a2 ? [{ stat: 'critRate' as const, value: 0.2 }] : []),
      ...(ctx.eidolon >= 1 ? [{ stat: 'dmgBoost' as const, value: 0.6, when: { tags: ['ult' as const] } }] : []),
      ...(ctx.eidolon >= 4 ? [{ stat: 'windResPen' as const, value: 0.08 }] : []),
      ...(ctx.eidolon >= 6 ? [{ stat: 'windResPen' as const, value: 0.2, when: { tags: ['ult' as const] } }] : []),
    ]);

    ctx.on('battleStart', () => {
      if (ctx.traces.a4) {
        const floor = 0.6 * api.maxEnergy(self);
        if (self.energy < floor) api.gainEnergy(self, floor - self.energy, { fixed: true });
      }
      gainResonance(ctx, ctx.param('talent', 'start'));
      if (ctx.techniqueUsed) {
        gainResonance(ctx, ctx.param('technique', 'resonance'));
        api.addBuff(self, { id: TECHNIQUE_ATK, name: 'Behold, the King of Knights', kind: 'buff', duration: ctx.param('technique', 'turns'), modifiers: [{ stat: 'atkPct', value: ctx.param('technique', 'atk') }] }, { source: self });
      }
      giveManaBurst(ctx);
    });
    // After every battle-start effect of the team.
    ctx.on('waveStart', () => checkManaBurst(ctx));

    // Talent: any ally's Ultimate.
    ctx.on('ultUsed', ({ unit }) => {
      if (unit.side !== self.side || !self.alive) return;
      api.addBuff(self, { id: TALENT_DMG, name: 'Dragon Reactor Core', kind: 'buff', duration: ctx.param('talent', 'turns'), modifiers: [{ stat: 'dmgBoost', value: ctx.param('talent', 'dmg') }] }, { source: self });
      gainResonance(ctx, ctx.param('talent', 'perUlt'));
    });

    // A4: store what does not fit under Max Energy.
    if (ctx.traces.a4) {
      const cap = ctx.eidolon >= 6 ? 200 : 120;
      ctx.on('energyOverflow', ({ unit, amount }) => {
        if (unit.id === self.id) self.resources[OVERFLOW] = Math.min(cap, (self.resources[OVERFLOW] ?? 0) + amount);
      });
    }

    ctx.on('afterAction', ({ unit, slot, kind }) => {
      if (unit.id === self.id) {
        if (slot === 'ult' && kind === 'ult') {
          const n = Number(self.data[ULTS]) + 1;
          self.data[ULTS] = n;
          if (ctx.eidolon >= 4) api.addBuff(self, { id: E4_RES_PEN, name: 'The Saga of Sixteen Winter Days', kind: 'buff', dispellable: false, maxStacks: 3, modifiers: [{ stat: 'windResPen', value: 0.04 }] }, { source: self });
          const stored = self.resources[OVERFLOW] ?? 0;
          self.resources[OVERFLOW] = 0;
          if (stored > 0) api.gainEnergy(self, stored, { fixed: true });
          if (ctx.eidolon >= 6 && (n - 1) % 3 === 0) api.gainEnergy(self, 300, { fixed: true });
        } else if (ctx.eidolon >= 1 && (slot === 'basic' || slot === 'enhancedBasic' || slot === 'skill')) {
          gainResonance(ctx, 1);
        }
      }
      checkManaBurst(ctx);
    });
    ctx.on('enemyActionEnd', () => checkManaBurst(ctx));
  },

  policy: saberPolicy,
};
