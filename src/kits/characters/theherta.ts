/**
 * The Herta — 5★ Erudition, Ice. Archetype: AoE DPS. Every ally attack piles "Interpretation" stacks
 * (up to 42) on enemies; her Ultimate gives "Inspiration", which turns her Skill into "Hear Me Out", whose
 * last AoE hit grows with the Interpretation on its main target. Much stronger with a second Erudition
 * character. 3.0. No rework and no EX Eidolon (nanoka 4.7 live = 4.7.55 beta).
 *
 * Shows:
 *  - A spreading Skill: "deals DMG to the targets hit by this instance of Skill and their adjacent targets,
 *    repeating 2 times" (each repeat reaches one enemy further along the line).
 *  - A debuff that moves between enemies: Interpretation is rearranged by her Ultimate and passed on when its
 *    holder dies, both "prioritizing Elite-level targets and above" (UnitState.rank).
 */
import { basic, flat, table } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, RotationPolicy, StatModifier, UnitState } from '../../core/types';
import { pickRandom } from '../helpers';
import { autoTargetEnemy } from '../runtime';

const NAME = 'The Herta';
export const INTERPRETATION = 'theherta.interpretation';
export const INSPIRATION = 'theherta.inspiration';
const ULT_ATK = 'theherta.ultAtk';
const TECHNIQUE = 'theherta.vibeChecker';
/** self.data keys. */
export const ANSWER = 'thehertaAnswer';
const ERUDITION_TEAM = 'thehertaEruditionTeam';
const MAX_STACKS = 42;

const RANK = { normal: 0, elite: 1, boss: 2 } as const;
const rankOf = (u: UnitState) => RANK[u.rank ?? 'normal'];

export const interpretation = (u: UnitState): number => u.buffs.find((b) => b.def.id === INTERPRETATION)?.stacks ?? 0;
export const inspiration = (u: UnitState): number => u.buffs.find((b) => b.def.id === INSPIRATION)?.stacks ?? 0;
/** Two or more Erudition characters in the team (her Talent doubles, A4 CRIT DMG). */
export const eruditionTeam = (ctx: KitContext): boolean =>
  ctx.api.allies(ctx.self, { includeDeparted: true }).filter((u) => u.kind === 'character' && u.path === 'erudition').length >= 2;

// An "Other Effect" mark, not a debuff (lee 2026-12-20): ignores Effect RES, cannot be dispelled, never counts as a debuff.
const interpretationDef: BuffDef = { id: INTERPRETATION, name: 'Interpretation', kind: 'neutral', dispellable: false, maxStacks: MAX_STACKS };

/**
 * Inflict `n` Interpretation stacks (capped at 42). A6: every stack inflicted gives her 1 "Answer", even on an
 * enemy already at 42 (lee 2026-12-20). Transfers and the Ultimate's rearrangement are not inflicting.
 */
export function addInterpretation(ctx: KitContext, target: UnitState, n: number): void {
  const { api, self } = ctx;
  if (!target.alive || target.side === self.side || n <= 0) return;
  api.addBuff(target, interpretationDef, { source: self, stacks: n });
  if (ctx.traces.a6) self.data[ANSWER] = Math.min(ctx.param('talent', 'answerMax'), Number(self.data[ANSWER] ?? 0) + n);
}

/** Set an enemy's Interpretation to exactly `n` (0 removes it). Not "inflicting": no Answer. */
function setInterpretation(ctx: KitContext, target: UnitState, n: number): void {
  const { api, self } = ctx;
  api.removeBuff(target, INTERPRETATION);
  if (n > 0 && target.alive) api.addBuff(target, interpretationDef, { source: self, stacks: Math.min(MAX_STACKS, n) });
}

/** Living enemies, Elite-level and above first (line order among equals). */
function byRank(ctx: KitContext): UnitState[] {
  return [...ctx.api.enemies(ctx.self)].sort((a, b) => rankOf(b) - rankOf(a));
}

/** A random enemy among the highest-ranked ones ("a random enemy, prioritizing Elite-level and above"). */
function randomTopRank(ctx: KitContext, exclude?: UnitState): UnitState | undefined {
  const foes = ctx.api.enemies(ctx.self).filter((e) => e !== exclude);
  if (foes.length === 0) return undefined;
  const top = Math.max(...foes.map(rankOf));
  return pickRandom(ctx.api, foes.filter((e) => rankOf(e) === top));
}

/** Enemies hit after `rounds` spreads from `main` (the main target, then it and its neighbours, ...). */
function spread(ctx: KitContext, main: UnitState, rounds: number): UnitState[][] {
  const waves: UnitState[][] = [[main]];
  let hit = [main];
  for (let i = 0; i < rounds; i++) {
    const next = new Set(hit);
    for (const t of hit) for (const n of ctx.api.adjacent(t)) next.add(n);
    hit = ctx.api.enemies(ctx.self).filter((e) => next.has(e));
    waves.push(hit);
  }
  return waves;
}

/** Enemy with the most Interpretation (the main target of her Skills). */
export function mostInterpretation(ctx: KitContext): UnitState | undefined {
  const foes = byRank(ctx);
  return foes.reduce<UnitState | undefined>((b, e) => (!b || interpretation(e) > interpretation(b) ? e : b), undefined);
}

/** Enhanced Skill whenever she has Inspiration and a Skill Point, else Skill, else Basic ATK; Ultimate when ready. */
const thehertaPolicy: RotationPolicy = {
  chooseAction(ctx) {
    if (ctx.api.sp > 0) return { slot: inspiration(ctx.self) > 0 ? 'enhancedSkill' : 'skill', target: mostInterpretation(ctx) };
    return { slot: 'basic', target: autoTargetEnemy(ctx) };
  },
  wantsUlt: () => true,
};

export const theHerta: CharacterKit = {
  id: 'the-herta',
  name: NAME,
  rarity: 5,
  signatureLightCone: 'into-the-unreachable-veil',
  path: 'erudition',
  element: 'ice',
  meta: {
    gameVersion: '4.7',
    releasedIn: '3.0',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1401',
      'https://static.nanoka.cc/hsr/4.7/en/character/1401.json',
      'https://honkai-star-rail.fandom.com/wiki/Hear_Me_Out',
      'https://honkai-star-rail.fandom.com/wiki/Hand_Them_Over',
      'https://honkai-star-rail.fandom.com/wiki/Told_Ya!_Magic_Happens',
    ],
    notes: [
      'Confirmed by lee 2026-12-20: Default policy: Enhanced Skill on the enemy with the most Interpretation whenever she has Inspiration and a Skill Point, else Skill there, else Basic ATK; Ultimate whenever ready.',
      'Confirmed by lee 2026-12-20: Interpretation is an undispellable "Other Effect" (mark), not a debuff: it ignores Effect RES and does not count for Acheron, Dr. Ratio, Pioneer 4pc or Genius of Brilliant Stars.',
      'Confirmed by lee 2026-12-20: Hear Me Out adds its +1 stack before any damage; A2\'s +50% Ice DMG is checked once at the start (after the +1, E1-boosted count included, so 28 stacks are enough at E1) for all four waves. The Talent multiplier (8%/4% per stack, x2 with 2+ Erudition) is only on the final AoE hit, then the main target resets to 1 (E1: 15, even from fewer).',
      'Confirmed by lee 2026-12-20: E1 adds 50% of the highest stacks among the main target and its neighbours on top, with no 42 cap (up to 63), fractional.',
      'Confirmed by lee 2026-12-20: Toughness 5 per spreading wave + 5 on the final AoE hit (20 main / 15 adjacent / 10 outer / 5 others).',
      'Confirmed by lee 2026-12-20: the Talent checks "2+ Erudition" live, A4 once when entering battle (kept if the other one falls); characters only.',
      'Confirmed by lee 2026-12-20: A2 gives 3 fixed Energy per enemy hit (max 5 targets, A4: at least 3 = 9) after EVERY ally attack (teammates, follow-ups, summons, memosprites), not only hers.',
      'Confirmed by lee 2026-12-20: Answer: +1 per stack inflicted even on an enemy already at 42 (max 99, never used up); transfers on defeat and the Ultimate\'s rearrangement add none.',
      'Confirmed by lee 2026-12-20: on defeat the stacks go to a random highest-rank enemy and add to its stacks (max 42); entering enemies get 1. The Ultimate gives the most stacks to the highest ranks before its damage; line order among equals (the game is random there).',
      'No rework ("enhanced") kit and no EX Eidolon on nanoka; 4.7 live and the 4.7.55 beta have the same numbers.',
      'Toughness (wiki): Skill and Enhanced Skill 5 per hit (main target 15 / 20, neighbours 10), Basic ATK 10, Ultimate 20.',
      'Energy (nanoka): Basic ATK 20, Skill 30, Enhanced Skill 30, Ultimate 5. Max Energy 220.',
      'Wiki: the Talent\'s per-stack bonus goes on the FINAL AoE hit of Hear Me Out (main target +8% per stack, others +4%, doubled with 2+ Erudition characters).',
      'Wiki: A4 stacks skip an enemy already at 42 and go to the next highest. E1: 28 stacks on the main target count as the full 42.',
      'Technique True DMG only works in Simulated / Divergent Universe: not simulated.',
    ],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 1164.24, atk: 679.14, def: 485.1, spd: 99 },
  ultResource: { key: 'energy', label: 'Energy', cost: 220, max: 220 },

  abilities: {
    basic: {
      name: 'Did You Get It',
      text: "Deals Ice DMG equal to 100% of The Herta's ATK to one designated enemy.",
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
      name: 'Big Brain Energy',
      text:
        "Deals Ice DMG equal to 70% of The Herta's ATK to one designated enemy and inflicts 1 Interpretation. Deals Ice DMG equal to 70% of her ATK to the targets hit by this Skill and their adjacent targets, repeating 2 times.",
      tags: ['skill'],
      target: 'blast',
      energy: 30,
      toughness: { main: 15, adjacent: 10 },
      params: { dmg: table([0.35, 0.385, 0.42, 0.455, 0.49, 0.525, 0.56875, 0.6125, 0.65625, 0.7, 0.735, 0.77, 0.805, 0.84, 0.875]), stacks: flat(1) },
      canUse: (ctx) => inspiration(ctx.self) === 0,
      run(a) {
        const dmg = a.param('skill', 'dmg');
        addInterpretation(a, a.target, a.param('skill', 'stacks'));
        for (const wave of spread(a, a.target, 2)) for (const t of wave) a.hit(t, dmg, { toughness: 5 });
      },
    },
    enhancedSkill: {
      name: 'Hear Me Out',
      text:
        "Consumes 1 Inspiration. Deals Ice DMG equal to 80% of The Herta's ATK to one designated enemy and inflicts 1 Interpretation, then to the targets hit and their adjacent targets, repeating 2 times. " +
        "At the end, deals Ice DMG equal to 40% of her ATK to all enemies, +8% (main target) / +4% (others) per Interpretation stack on the main target (doubled with 2+ Erudition characters). Then the main target's Interpretation resets to 1.",
      tags: ['skill'],
      target: 'blast',
      sp: -1,
      energy: 30,
      toughness: { main: 20, adjacent: 15, all: 5 },
      params: {
        dmg: table([0.4, 0.44, 0.48, 0.52, 0.56, 0.6, 0.65, 0.7, 0.75, 0.8, 0.84, 0.88, 0.92, 0.96, 1]),
        stacks: flat(1),
        final: table([0.2, 0.22, 0.24, 0.26, 0.28, 0.3, 0.325, 0.35, 0.375, 0.4, 0.42, 0.44, 0.46, 0.48, 0.5]),
      },
      canUse: (ctx) => inspiration(ctx.self) > 0,
      run(a) {
        const { api, self } = a;
        const main = a.target;
        const insp = api.getBuff(self, INSPIRATION);
        // A Coup de Main copy (Cerydra, 3.5) uses no Inspiration, or the real one could not be used after it.
        if (insp && !api.isCopy(self)) {
          insp.stacks -= 1;
          if (insp.stacks <= 0) api.removeBuff(self, INSPIRATION);
        }
        addInterpretation(a, main, a.param('enhancedSkill', 'stacks'));
        // Stacks counted (E1: + 50% of the most stacks among the main target and its neighbours, no 42 cap: up to 63,
        // fractional; lee 2026-12-20).
        const counted = (): number => {
          let n = interpretation(main);
          if (a.eidolon >= 1) n += 0.5 * Math.max(interpretation(main), ...api.adjacent(main).map(interpretation));
          return n;
        };
        // A2 is checked once at the start (after the +1), E1-boosted count included, for every hit of the Skill.
        const extra: StatModifier[] = a.traces.a2 && counted() >= MAX_STACKS - 1e-9 ? [{ stat: 'iceDmgBoost', value: 0.5 }] : [];
        const dmg = a.param('enhancedSkill', 'dmg');
        for (const wave of spread(a, main, 2)) for (const t of wave) a.hit(t, dmg, { toughness: 5, extraModifiers: extra });
        const stacks = counted();
        const mult = eruditionTeam(a) ? 2 : 1;
        for (const t of api.enemies(self)) {
          const per = a.param('talent', t === main ? 'mainPerStack' : 'otherPerStack') * mult;
          a.hit(t, a.param('enhancedSkill', 'final') + per * stacks, { toughness: 5, extraModifiers: extra });
        }
        if (main.alive) setInterpretation(a, main, a.eidolon >= 1 ? 15 : 1);
        if (a.eidolon >= 2) api.advanceAction(self, 0.35, self);
      },
    },
    ult: {
      name: 'Told Ya! Magic Happens',
      text:
        "Rearranges Interpretation on all enemies (highest stacks to Elite-level targets and above), then deals Ice DMG equal to 200% of The Herta's ATK to all enemies. " +
        'ATK +80% for 3 turns. Afterwards she immediately takes action and gains 1 Inspiration (max 4), which enhances her Skill to "Hear Me Out".',
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: {
        dmg: table([1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.625, 1.75, 1.875, 2, 2.1, 2.2, 2.3, 2.4, 2.5]),
        atk: table([0.4, 0.44, 0.48, 0.52, 0.56, 0.6, 0.65, 0.7, 0.75, 0.8, 0.84, 0.88, 0.92, 0.96, 1]),
        turns: flat(3),
        maxInspiration: flat(4),
      },
      run(a) {
        const { api, self } = a;
        // Rearrange: highest stacks to the highest-ranked enemies.
        const foes = byRank(a);
        const stacks = foes.map(interpretation).sort((x, y) => y - x);
        foes.forEach((e, i) => setInterpretation(a, e, stacks[i] ?? 0));
        api.addBuff(self, { id: ULT_ATK, name: 'Told Ya! Magic Happens', kind: 'buff', duration: a.param('ult', 'turns'), modifiers: [{ stat: 'atkPct', value: a.param('ult', 'atk') }] }, { source: self });
        let mult = a.param('ult', 'dmg') + (a.traces.a6 ? 0.01 * Number(self.data[ANSWER] ?? 0) : 0);
        if (a.eidolon >= 6) {
          const n = api.enemies(self).length;
          mult += n >= 3 ? 1.4 : n === 2 ? 2.5 : 4;
        }
        for (const t of api.enemies(self)) a.hit(t, mult, { toughness: 20 });
        gainInspiration(a, a.eidolon >= 2 ? 2 : 1);
        api.advanceAction(self, 1, self);
      },
    },
    talent: {
      name: 'Hand Them Over',
      text:
        'Enemies entering combat get 1 Interpretation. At the start of each wave, a random enemy (Elite-level and above first) gets 25. Interpretation stacks up to 42 and is passed on (Elite-level first) when its holder leaves or dies. ' +
        'Hear Me Out\'s final hit: +8% (main) / +4% (others) multiplier per stack on the main target, doubled with 2+ Erudition characters.',
      tags: [],
      target: 'none',
      params: {
        mainPerStack: table([0.04, 0.044, 0.048, 0.052, 0.056, 0.06, 0.065, 0.07, 0.075, 0.08, 0.084, 0.088, 0.092, 0.096, 0.1]),
        otherPerStack: table([0.02, 0.022, 0.024, 0.026, 0.028, 0.03, 0.0325, 0.035, 0.0375, 0.04, 0.042, 0.044, 0.046, 0.048, 0.05]),
        enterStacks: flat(1),
        waveStacks: flat(25),
        answerMax: flat(99),
      },
    },
    technique: {
      name: 'Vibe Checker',
      text: "At the start of the next battle, The Herta's ATK increases by 60% for 2 turns.",
      tags: [],
      target: 'self',
      params: { atk: flat(0.6), turns: flat(2) },
    },
  },

  traces: {
    minor: { iceDmgBoost: 0.224, atkPct: 0.18, spdFlat: 5 },
    a2: {
      name: 'Aloofly Honest',
      text:
        'When allies attack, each enemy hit gets 1 Interpretation and she regenerates 3 fixed Energy per enemy hit (max 5). Hear Me Out on a main target at 42 stacks: Ice DMG +50% for that attack.',
    },
    a4: {
      name: 'Message From Beyond the Veil',
      text:
        'With 2+ Erudition characters at battle start, all allies\' CRIT DMG +80%. A2 counts at least 3 targets. After any ally attacks, the hit enemy with the most Interpretation gets 1 more (3 if the attacker is Erudition).',
    },
    a6: { name: 'Starved Landscape of Vacua', text: 'Every Interpretation stack inflicted gives 1 "Answer" (max 99). Each Answer increases the Ultimate\'s DMG multiplier by 1%.' },
  },

  eidolons: {
    1: {
      name: 'Night at Shorefall',
      text: 'Hear Me Out also counts 50% of the stacks of the target with the most among the main target and its neighbours. Its reset sets the main target to 15 stacks instead of 1.',
    },
    2: { name: 'Wind Through Keyhole', text: 'Entering battle or using the Ultimate gives 1 more Inspiration. After Hear Me Out, her next action is advanced by 35%.' },
    3: { name: 'Door into Summer', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    4: { name: 'The Sixteenth Key', text: 'Erudition characters in the team get SPD +12%.' },
    5: { name: 'Bitter Pill of Truth', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    6: { name: 'Sweet Lure of Answer', text: 'Ice RES PEN +20%. With 3+/2/1 enemies on the field, the Ultimate\'s DMG multiplier increases by 140%/250%/400%.' },
  },

  setup(ctx) {
    const { api, self } = ctx;

    ctx.on('battleStart', () => {
      for (const e of api.enemies(self)) addInterpretation(ctx, e, ctx.param('talent', 'enterStacks'));
      if (ctx.techniqueUsed) {
        api.addBuff(self, { id: TECHNIQUE, name: 'Vibe Checker', kind: 'buff', duration: ctx.param('technique', 'turns'), modifiers: [{ stat: 'atkPct', value: ctx.param('technique', 'atk') }] }, { source: self });
      }
      if (ctx.eidolon >= 2) gainInspiration(ctx, 1);
      self.data[ERUDITION_TEAM] = eruditionTeam(ctx);
      if (ctx.traces.a4 && self.data[ERUDITION_TEAM]) {
        api.addAura(self, 'theherta.a4', (u) => u.side === self.side, [{ stat: 'critDmg', value: 0.8 }]);
      }
    });
    ctx.on('waveStart', () => {
      const t = randomTopRank(ctx);
      if (t) addInterpretation(ctx, t, ctx.param('talent', 'waveStacks'));
    });
    ctx.on('unitSpawned', ({ unit }) => {
      if (unit.side !== self.side) addInterpretation(ctx, unit, ctx.param('talent', 'enterStacks'));
    });
    // Passed on when its holder dies.
    ctx.on('unitDefeated', ({ unit }) => {
      if (unit.side === self.side) return;
      const n = interpretation(unit);
      if (n <= 0) return;
      const to = randomTopRank(ctx, unit);
      if (to) setInterpretation(ctx, to, interpretation(to) + n);
    });

    // A2 / A4 after every ally attack (teammates, follow-ups, summons and memosprites included, lee 2026-12-20).
    ctx.on('afterAttack', ({ unit, hits }) => {
      if (unit.side !== self.side) return;
      const hit = [...new Set(hits.map((h) => h.request.target))].filter((t) => t.side !== self.side && t.alive);
      const all = [...new Set(hits.map((h) => h.request.target))].filter((t) => t.side !== self.side);
      if (ctx.traces.a2) {
        for (const t of hit) addInterpretation(ctx, t, 1);
        if (all.length > 0) {
          const counted = Math.min(5, Math.max(all.length, ctx.traces.a4 ? 3 : 0));
          api.gainEnergy(self, 3 * counted, { fixed: true });
        }
      }
      if (ctx.traces.a4 && hit.length > 0) {
        const open = hit.filter((t) => interpretation(t) < MAX_STACKS);
        const best = open.reduce<UnitState | undefined>((b, t) => (!b || interpretation(t) > interpretation(b) ? t : b), undefined);
        if (best) addInterpretation(ctx, best, 1 + (unit.kind === 'character' && unit.path === 'erudition' ? 2 : 0));
      }
    });

    if (ctx.eidolon >= 4) {
      api.addAura(self, 'theherta.e4', (u) => u.side === self.side && u.kind === 'character' && u.path === 'erudition', [{ stat: 'spdPct', value: 0.12 }]);
    }
    if (ctx.eidolon >= 6) api.addAura(self, 'theherta.e6', (u) => u.id === self.id, [{ stat: 'iceResPen', value: 0.2 }]);
  },

  policy: thehertaPolicy,
};

function gainInspiration(ctx: KitContext, n: number): void {
  ctx.api.addBuff(
    ctx.self,
    { id: INSPIRATION, name: 'Inspiration', kind: 'buff', dispellable: false, maxStacks: ctx.param('ult', 'maxInspiration') },
    { source: ctx.self, stacks: n },
  );
}
