/**
 * Trailblazer (Destruction) — 5★ Destruction, Physical. The male Trailblazer's first Path (1.0).
 *
 * Shows: one Ultimate with two modes (a single-target strike or a Blast) picked in `run` from the
 * line-up, a stacking ATK buff earned by Weakness Breaks that only lands AFTER the attack that
 * caused it, and a per-stack trace bonus (A4) written into the same buff's modifiers.
 *
 * The Trailblazer's Eidolons come free with the story, so the UI starts this kit at E6
 * (`defaultEidolon: 6`) even though it is a 5★.
 */
import { basic, flat, skill, table } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, UnitState } from '../../core/types';
import { autoTargetEnemy } from '../runtime';
import { attackedEnemies } from '../helpers';

const NAME = 'Trailblazer (Destruction)';
const TALENT = 'tb-destruction.talent';
/** self.data keys: inside his own action, Talent stacks waiting for the action to end, E1 used this attack. */
const ACTING = 'tbdActing';
const PENDING = 'tbdPendingStacks';
const E1_USED = 'tbdE1Used';

/** Ultimate values (nanoka 800108 / 800109): the curve is its own, so the columns are copied. */
const FAREWELL = table([3, 3.15, 3.3, 3.45, 3.6, 3.75, 3.9375, 4.125, 4.3125, 4.5, 4.65, 4.8, 4.95, 5.1, 5.25]);
const HOME_RUN_MAIN = table([1.8, 1.89, 1.98, 2.07, 2.16, 2.25, 2.3625, 2.475, 2.5875, 2.7, 2.79, 2.88, 2.97, 3.06, 3.15]);
const HOME_RUN_ADJ = table([1.08, 1.134, 1.188, 1.242, 1.296, 1.35, 1.4175, 1.485, 1.5525, 1.62, 1.674, 1.728, 1.782, 1.836, 1.89]);

/** Talent: ATK +20% per stack, up to 2 stacks, permanent. A4 adds DEF +10% per stack. */
function talentDef(ctx: KitContext): BuffDef {
  return {
    id: TALENT,
    name: 'Perfect Pickoff',
    kind: 'buff',
    maxStacks: ctx.param('talent', 'stacks'),
    dispellable: false,
    modifiers: [
      { stat: 'atkPct', value: ctx.param('talent', 'atk') },
      ...(ctx.traces.a4 ? [{ stat: 'defPct' as const, value: 0.1 }] : []),
    ],
  };
}

function addTalentStacks(ctx: KitContext, n: number): void {
  if (n <= 0) return;
  ctx.api.addBuff(ctx.self, talentDef(ctx), { source: ctx.self, stacks: n });
}

/** A6 "Fighting Will": +25% DMG to the main target of the Skill and of "Blowout: RIP Home Run". */
const fightingWill = (ctx: KitContext) => (ctx.traces.a6 ? [{ stat: 'dmgBoost' as const, value: 0.25 }] : []);

export const trailblazerDestruction: CharacterKit = {
  id: 'trailblazer-destruction',
  name: NAME,
  rarity: 5,
  defaultEidolon: 6,
  path: 'destruction',
  element: 'physical',
  meta: {
    gameVersion: '4.7',
    releasedIn: '1.0',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/8001',
      'https://static.nanoka.cc/hsr/4.7/en/character/8001.json',
      'https://honkai-star-rail.fandom.com/wiki/Trailblazer/Destruction',
    ],
    notes: [
      'Male Trailblazer (nanoka id 8001; the female one, 8002, has the same kit). No rework and no EX Eidolon (nanoka 4.7 live = 4.7.55 beta).',
      'Starts at E6 when picked: the Trailblazer\'s Eidolons come from the story, not from pulls.',
      'Toughness (nanoka show_stance_list / 3): Basic 10, Skill 20 main / 10 adjacent, Blowout: Farewell Hit 30, Blowout: RIP Home Run 20 main / 20 adjacent.',
      'The game only allows one Trailblazer per team; the sim does not stop you from picking two.',
      'Confirmed by lee 2026-12-18: E2 heals once for every Physical-weak enemy the attack hits.',
      'Technique (Immortal Third Strike) heals the team before the fight. Everyone starts the sim at full HP, so it changes nothing here.',
      'Confirmed by lee 2026-12-19: Talent stacks from a Weakness Break land after the whole attack ends, so the other targets of the same Skill or Ultimate do not get the ATK yet.',
      'Confirmed by lee 2026-12-19: E1 Energy (10) and the kill Energy are boosted by Energy Regeneration Rate.',
      'Confirmed by lee 2026-12-19: Default policy: Skill when there is a Skill Point, else Basic ATK. Ultimate as soon as it is ready: "Blowout: RIP Home Run" when the target has a neighbour, "Blowout: Farewell Hit" when it is alone.',
    ],
  },
  baseStats: { hp: 1203.048, atk: 620.928, def: 460.845, spd: 100 },
  ultResource: { key: 'energy', label: 'Energy', cost: 120, max: 120 },

  abilities: {
    basic: {
      name: 'Farewell Hit',
      text: 'Deals Physical DMG equal to 100% of the Trailblazer\'s ATK to one designated enemy.',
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
      name: 'RIP Home Run',
      text: 'Deals Physical DMG equal to 125% of the Trailblazer\'s ATK to one designated enemy and enemies adjacent to it.',
      tags: ['skill'],
      target: 'blast',
      energy: 30,
      toughness: { main: 20, adjacent: 10 },
      params: { dmg: skill(1.25) },
      run(a) {
        const dmg = a.param('skill', 'dmg');
        a.hit(a.target, dmg, { toughness: 20, extraModifiers: fightingWill(a) });
        for (const t of a.api.adjacent(a.target)) a.hit(t, dmg, { toughness: 10 });
      },
    },
    ult: {
      name: 'Stardust Ace',
      text:
        'Choose between two attack modes. "Blowout: Farewell Hit" deals Physical DMG equal to 450% of the Trailblazer\'s ATK to one designated enemy. ' +
        '"Blowout: RIP Home Run" deals Physical DMG equal to 270% of the Trailblazer\'s ATK to one designated enemy and 162% to enemies adjacent to it.',
      tags: ['ult'],
      target: 'blast',
      energy: 5,
      toughness: { main: 30, adjacent: 20 },
      params: { single: FAREWELL, main: HOME_RUN_MAIN, adj: HOME_RUN_ADJ },
      run(a) {
        const adj = a.api.adjacent(a.target);
        if (adj.length === 0) {
          a.hit(a.target, a.param('ult', 'single'), { toughness: 30, label: `${NAME} Blowout: Farewell Hit` });
          return;
        }
        const label = `${NAME} Blowout: RIP Home Run`;
        a.hit(a.target, a.param('ult', 'main'), { toughness: 20, label, extraModifiers: fightingWill(a) });
        for (const t of adj) a.hit(t, a.param('ult', 'adj'), { toughness: 20, label });
      },
    },
    talent: {
      name: 'Perfect Pickoff',
      text: 'Each time after this character inflicts Weakness Break on an enemy, ATK increases by 20%. This effect stacks up to 2 times.',
      tags: [],
      target: 'self',
      params: { atk: skill(0.2), stacks: flat(2) },
    },
    technique: {
      name: 'Immortal Third Strike',
      text: 'Immediately heals all allies for 15% of their respective Max HP after using this Technique.',
      tags: [],
      target: 'none',
      params: { heal: flat(0.15) },
    },
  },

  traces: {
    minor: { atkPct: 0.28, hpPct: 0.18, defPct: 0.125 },
    a2: { name: 'Ready for Battle', text: 'At the start of the battle, immediately regenerates 15 Energy.' },
    a4: { name: 'Tenacity', text: 'Each Talent stack increases the Trailblazer\'s DEF by 10%.' },
    a6: { name: 'Fighting Will', text: 'When using Skill or Ultimate "Blowout: RIP Home Run," DMG dealt to the target enemy is increased by 25%.' },
  },

  eidolons: {
    1: { name: 'A Falling Star', text: 'When enemies are defeated due to the Trailblazer\'s Ultimate, the Trailblazer regenerates 10 extra Energy. Once per attack.' },
    2: { name: 'An Unwilling Host', text: 'Attacking enemies with Physical Weakness restores the Trailblazer\'s HP equal to 5% of the Trailblazer\'s ATK.' },
    3: { name: 'A Leading Whisper', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    4: { name: 'A Destructing Glance', text: 'When attacking an enemy that is Weakness Broken, increases CRIT Rate by 25%.' },
    5: { name: 'A Surviving Hope', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    6: { name: 'A Trailblazing Will', text: 'The Trailblazer\'s Talent is also triggered when they defeat an enemy.' },
  },

  setup(ctx) {
    const { api, self } = ctx;

    if (ctx.traces.a2) ctx.on('battleStart', () => api.gainEnergy(self, 15));

    // E4: CRIT Rate +25% against Weakness Broken enemies.
    if (ctx.eidolon >= 4) api.addAura(self, 'tb-destruction.e4', (u) => u.id === self.id, [{ stat: 'critRate', value: 0.25, when: { targetBroken: true } }]);

    ctx.on('beforeAction', ({ unit }) => {
      if (unit.id !== self.id) return;
      self.data[ACTING] = 1;
      self.data[E1_USED] = 0;
    });
    // Talent stacks earned during his action land when it ends.
    ctx.on('afterAction', ({ unit }) => {
      if (unit.id !== self.id) return;
      self.data[ACTING] = 0;
      addTalentStacks(ctx, Number(self.data[PENDING] ?? 0));
      self.data[PENDING] = 0;
    });
    const earnStack = () => {
      if (self.data[ACTING]) self.data[PENDING] = Number(self.data[PENDING] ?? 0) + 1;
      else addTalentStacks(ctx, 1);
    };
    ctx.on('weaknessBreak', ({ breaker }) => {
      if (breaker.id === self.id) earnStack();
    });
    ctx.on('unitDefeated', ({ unit, killer, slot }) => {
      if (killer?.id !== self.id || unit.side === self.side) return;
      if (ctx.eidolon >= 6) earnStack();
      if (ctx.eidolon >= 1 && slot === 'ult' && !self.data[E1_USED]) {
        self.data[E1_USED] = 1;
        api.gainEnergy(self, 10);
      }
    });

    // E2: heal 5% of his ATK for EACH enemy with a Physical Weakness that the attack hit (lee 2026-12-18).
    if (ctx.eidolon >= 2) {
      ctx.on('afterAttack', ({ unit, hits }) => {
        if (unit.id !== self.id) return;
        const weak = attackedEnemies(self, hits).filter((e: UnitState) => e.weaknesses.includes('physical')).length;
        for (let i = 0; i < weak; i++) api.heal(self, self, 0.05 * api.total(self, 'atk'), `${NAME} An Unwilling Host`);
      });
    }
  },

  policy: {
    chooseAction(ctx) {
      // No target for the Skill: the engine's Blast rule picks the centre (most hits, Elites first).
      return ctx.api.sp > 0 ? { slot: 'skill' } : { slot: 'basic', target: autoTargetEnemy(ctx) };
    },
    wantsUlt: () => true,
  },
};
