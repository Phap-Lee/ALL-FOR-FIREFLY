/**
 * Hook — 4★ Destruction, Fire. Archetype: Burn (DoT) attacker with an Enhanced Skill.
 *
 * Shows: an Enhanced Skill unlocked by the Ultimate (a second ability slot, 'enhancedSkill',
 * picked by the policy), Additional DMG against Burned targets, and self Action Advance.
 */
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, UnitState } from '../../core/types';
import { additionalDamage, applyDebuff, autoTargetEnemy, isBurned, multiHit, openingHit, randomEnemy } from '../runtime';

/** Two separate Burns: they stay on an enemy side by side and tick on their own (lee 2026-12-22). */
const SKILL_BURN = 'hook.burn';
const TECHNIQUE_BURN = 'hook.techniqueBurn';
const BURN_DOT = table([0.25, 0.275, 0.3, 0.325, 0.35, 0.3875, 0.4375, 0.5, 0.575, 0.65, 0.6825, 0.715, 0.7475, 0.78, 0.8125]);

function burnDef(id: string, name: string, multiplier: number, turns: number): BuffDef {
  return { id, name, kind: 'debuff', duration: turns, flags: ['dot', 'burn'], dot: { element: 'fire', multiplier, scaling: 'atk' } };
}


/** The Skill's Burn: 100% base chance, 2 turns (+1 at E2), DoT 65% ATK. */
function skillBurn(ctx: KitContext, target: UnitState, slot: 'skill' | 'enhancedSkill'): void {
  const turns = ctx.param(slot, 'turns') + (ctx.eidolon >= 2 ? 1 : 0);
  applyDebuff(ctx, target, burnDef(SKILL_BURN, 'Burn (Hook)', ctx.param(slot, 'dot'), turns), ctx.param(slot, 'chance'));
}

export const hook: CharacterKit = {
  id: 'hook',
  name: 'Hook',
  rarity: 4,
  path: 'destruction',
  element: 'fire',
  meta: {
    gameVersion: '4.7',
    status: 'live',
    sources: ['https://hsr.nanoka.cc/character/1109', 'https://honkai-star-rail.fandom.com/wiki/Hook'],
    notes: [
      'Confirmed by lee 2026-12-22: Default policy: Skill whenever there is a Skill Point, else Basic ATK; Ultimate as soon as it is ready.',
      'Checked on nanoka.cc (4.7 live and 4.7.55 beta): no rework, every ability level 1-15, Lv80 base stats, traces and eidolons.',
      'Confirmed by lee 2026-12-22: the Burn from the Technique (50% ATK, 3 turns) and the Burn from the Skill (65% ATK, 2 turns) are two separate debuffs: they stay side by side and tick on their own.',
      'Base-chance debuffs are rolled against Effect Hit Rate and Effect RES with the seeded RNG (lee, 2026-12-17).',
      'Confirmed by lee: the Talent checks only the main target, before the hit lands.',
      'Confirmed by lee 2026-12-19: E4 Burns the adjacent enemies right after the Talent triggers.',
    ],
  },
  baseStats: { hp: 1340.64, atk: 617.4, def: 352.8, spd: 94 },
  ultResource: { key: 'energy', label: 'Energy', cost: 120, max: 120 },

  abilities: {
    basic: {
      name: 'Hehe! Don\'t Get Burned!',
      text: 'Deals Fire DMG equal to 100% of Hook\'s ATK to one enemy.',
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
      name: 'Hey! Remember Hook?',
      text: 'Deals Fire DMG equal to 240% of Hook\'s ATK to one enemy, with a 100% base chance to Burn it for 2 turns: Fire DoT equal to 65% of her ATK.',
      tags: ['skill'],
      target: 'singleEnemy',
      energy: 30,
      toughness: { main: 20 },
      params: { dmg: skill(2.4), chance: flat(1), turns: flat(2), dot: BURN_DOT },
      run(a) {
        a.hit(a.target, a.param('skill', 'dmg'), { toughness: 20 });
        skillBurn(a, a.target, 'skill');
      },
    },
    enhancedSkill: {
      name: 'Hey! Remember Hook? (Enhanced)',
      text:
        'After her Ultimate: deals Fire DMG equal to 280% of Hook\'s ATK to one enemy (100% base chance to Burn it for 2 turns) ' +
        'and 80% to adjacent enemies. (E1: +20% DMG.)',
      tags: ['skill'],
      target: 'blast',
      sp: -1,
      energy: 30,
      toughness: { main: 20, adjacent: 10 },
      params: { dmg: skill(2.8), chance: flat(1), turns: flat(2), dot: BURN_DOT, adj: skill(0.8) },
      run(a) {
        a.self.data.enhanced = false;
        const e1 = a.eidolon >= 1 ? [{ stat: 'dmgBoost' as const, value: 0.2 }] : [];
        a.hit(a.target, a.param('enhancedSkill', 'dmg'), { toughness: 20, extraModifiers: e1 });
        skillBurn(a, a.target, 'enhancedSkill');
        for (const t of a.api.adjacent(a.target)) a.hit(t, a.param('enhancedSkill', 'adj'), { toughness: 10, extraModifiers: e1 });
      },
    },
    ult: {
      name: 'Boom! Here Comes the Fire!',
      text: 'Deals Fire DMG equal to 400% of Hook\'s ATK to one enemy. Her next Skill is Enhanced. (A6: then Action Advance 20% and +5 Energy.)',
      tags: ['ult'],
      target: 'singleEnemy',
      energy: 5,
      toughness: { main: 30 },
      params: { dmg: ult(4.0) },
      run(a) {
        multiHit(a, a.target, a.param('ult', 'dmg'), [0.3, 0.7], { toughness: 30 });
        a.self.data.enhanced = true;
        if (a.traces.a6) {
          a.api.gainEnergy(a.self, 5);
          a.api.advanceAction(a.self, 0.2, a.self);
        }
      },
    },
    talent: {
      name: 'Ha! Oil to the Flames!',
      text: 'When attacking a Burned enemy, deals Fire Additional DMG equal to 100% of Hook\'s ATK and regenerates 5 extra Energy.',
      tags: [],
      target: 'self',
      params: { dmg: skill(1.0), energy: flat(5) },
    },
    technique: {
      name: 'Ack! Look at This Mess!',
      text: 'At the start of battle, deals Fire DMG equal to 50% of Hook\'s ATK to a random enemy, with a 100% base chance to Burn every enemy for 3 turns (50% ATK DoT).',
      tags: ['technique'],
      target: 'allEnemies',
      params: { chance: flat(1), dot: flat(0.5), turns: flat(3), dmg: flat(0.5) },
    },
  },

  attackTechnique: true,

  traces: {
    minor: { atkPct: 0.28, hpPct: 0.18, critDmg: 0.133 },
    a2: { name: 'Innocence', text: 'Restores HP equal to 5% of her Max HP whenever her Talent triggers.' },
    a4: { name: 'Naivete', text: 'Chance to resist Crowd Control debuffs +35%.' },
    a6: { name: 'Playing With Fire', text: 'After her Ultimate, Action Advance 20% and +5 Energy.' },
  },

  eidolons: {
    1: { name: 'Early to Bed, Early to Rise', text: 'Enhanced Skill deals 20% more DMG.' },
    2: { name: 'Happy Tummy, Happy Body', text: 'Skill Burn lasts 1 more turn.' },
    3: { name: 'Don\'t Be Picky, Nothing\'s Icky', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    4: { name: 'It\'s Okay to Not Know', text: 'When her Talent triggers, 100% base chance to Burn the enemies adjacent to the target (same as the Skill\'s Burn).' },
    5: { name: 'Let the Moles\' Deeds Be Known', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    6: { name: 'Always Ready to Punch and Kick', text: 'Hook deals 20% more DMG to Burned enemies.' },
  },

  setup(ctx) {
    const { api, self } = ctx;
    self.data.enhanced = false;

    if (ctx.eidolon >= 6) {
      api.addAura(self, 'hook.e6', (u) => u.id === self.id, [
        { stat: 'dmgBoost', value: 0.2, when: { custom: (q) => !!q.hit && isBurned(q.hit.target) } },
      ]);
    }

    ctx.on('battleStart', () => {
      if (!ctx.techniqueUsed) return;
      openingHit(ctx);
      const t = randomEnemy(ctx);
      if (t) api.dealDamage({ source: self, target: t, label: 'Hook Ack! Look at This Mess!', tags: ['technique'], element: 'fire', scaling: 'atk', multiplier: ctx.param('technique', 'dmg') });
      for (const e of api.enemies(self)) {
        applyDebuff(ctx, e, burnDef(TECHNIQUE_BURN, 'Burn (Hook Technique)', ctx.param('technique', 'dot'), ctx.param('technique', 'turns')), ctx.param('technique', 'chance'));
      }
    });

    // Talent: checked BEFORE the attack lands, so the Skill's own new Burn does not count for that Skill.
    ctx.on('beforeAttack', (info) => {
      if (info.unit.id !== self.id) return;
      const main = info.targets[0];
      self.data.talentTarget = main && main.side !== self.side && isBurned(main) ? main.id : undefined;
    });
    ctx.on('afterAttack', (info) => {
      if (info.unit.id !== self.id || !self.data.talentTarget) return;
      const main = api.unit(self.data.talentTarget as string);
      self.data.talentTarget = undefined;
      if (!main) return;
      if (main.alive) additionalDamage(ctx, main, ctx.param('talent', 'dmg'), 'Hook Oil to the Flames', { element: 'fire' });
      api.gainEnergy(self, ctx.param('talent', 'energy'));
      if (ctx.traces.a2) api.heal(self, self, 0.05 * api.maxHp(self), 'Hook Innocence');
      if (ctx.eidolon >= 4) for (const t of api.adjacent(main)) skillBurn(ctx, t, 'skill');
    });
  },

  policy: {
    chooseAction(ctx) {
      const target = autoTargetEnemy(ctx);
      if (ctx.api.sp > 0) return { slot: ctx.self.data.enhanced ? 'enhancedSkill' : 'skill', target };
      return { slot: 'basic', target };
    },
    wantsUlt: () => true,
  },
};
