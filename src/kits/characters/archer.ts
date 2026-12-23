/**
 * Archer — 5★ The Hunt, Quantum. Archetype: Skill Point burner who fires up to 5 Skills in one turn. 3.4 (Fate
 * collaboration). No rework and no EX Eidolon (nanoka 4.7 live = 4.7.55 beta).
 *
 * Shows (3.4 engine additions):
 *  - `AbilityDef.endsTurn` as a FUNCTION: his Skill keeps the turn going while Circuit Connection lasts (up to 5
 *    Skills, as long as there are 2 Skill Points for the next one).
 *  - `AbilityDef.queueBetween`: Ultimates and follow-ups that became ready play between two of those Skills.
 *  - A Skill that costs 2 Skill Points (`sp: -2`) and a trace that raises the team's Skill Point maximum.
 *  - A Follow-Up ATK after a teammate's attack, paid with Charge.
 */
import { basic, flat, skill, ult } from '../../core/scaling';
import type { CharacterKit, KitContext, RotationPolicy, UnitState } from '../../core/types';
import { cannotAct } from '../../core/types';
import { isTeamUnit, maxSpWhileOnField, pickRandom, primaryTarget } from '../helpers';
import { autoTargetEnemy, openingToughness } from '../runtime';
import { implantWeakness, trackImplants } from '../weakness';

const NAME = 'Archer';
/** Buff ids */
export const CIRCUIT = 'archer.circuitConnection';
export const GUARDIAN = 'archer.guardian';
export const E2_WEAKNESS = 'archer.e2QuantumWeakness';
export const FOLLOW_UP = "Archer Mind's Eye (True)";
/** self.resources key */
export const CHARGE = 'charge';
/** self.data key: Skills used this turn. */
const SKILLS = 'archerSkills';
/** self.data key: the same with the free copies of a Coup de Main (E1). */
const PLAYED = 'archerSkillsPlayed';
/** self.data key: something that gives Skill Points is about to play (Rin Tohsaka's Joint Follow-Up ATK), so the next check for enough of them waits. */
export const CIRCUIT_HOLD = 'archerCircuitHold';

/** Hit splits (wiki): Basic 30% + 35% + 35%; Ultimate 4% x 14 + 44%. */
const BASIC_SPLIT = [0.3, 0.35, 0.35];
const ULT_SPLIT = [...Array.from({ length: 14 }, () => 0.04), 0.44];

export const chargeOf = (self: UnitState): number => self.resources[CHARGE] ?? 0;
const skillsUsed = (ctx: KitContext): number => Number(ctx.self.data[SKILLS] ?? 0);

function gainCharge(ctx: KitContext, n: number): void {
  ctx.self.resources[CHARGE] = Math.min(ctx.param('ult', 'maxCharge'), chargeOf(ctx.self) + n);
}

/** Circuit Connection is over: 5 Skills used, no 2 Skill Points left, or no enemy left. */
function circuitOver(ctx: KitContext): boolean {
  const held = ctx.self.data[CIRCUIT_HOLD] === true;
  // Only this one check: the next one, after the action queue has played, counts the Skill Points again.
  ctx.self.data[CIRCUIT_HOLD] = false;
  return skillsUsed(ctx) >= ctx.param('skill', 'maxUses') || (ctx.api.sp < 2 && !held) || ctx.api.enemies(ctx.self).length === 0;
}

/** Skill at 4 or more Skill Points (at least 2 Skills in a row), else Basic ATK. In a chain: go on while he can. */
const archerPolicy: RotationPolicy = {
  chooseAction(ctx) {
    const target = autoTargetEnemy(ctx);
    if (skillsUsed(ctx) > 0 || ctx.api.sp >= 4) return { slot: 'skill', target };
    return { slot: 'basic', target };
  },
  wantsUlt: () => true,
};

export const archer: CharacterKit = {
  id: 'archer',
  name: NAME,
  rarity: 5,
  signatureLightCone: 'the-hell-where-ideals-burn',
  path: 'hunt',
  element: 'quantum',
  meta: {
    gameVersion: '4.7',
    releasedIn: '3.4',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1015',
      'https://static.nanoka.cc/hsr/4.7/en/character/1015.json',
      'https://honkai-star-rail.fandom.com/wiki/Caladbolg_II:_Fake_Spiral_Sword',
      'https://honkai-star-rail.fandom.com/wiki/Unlimited_Blade_Works',
      "https://honkai-star-rail.fandom.com/wiki/Mind's_Eye_(True)",
    ],
    notes: [
      'Confirmed by lee 2026-12-22: Two separate actions each queue their own Follow-Up, e.g. a teammate\'s Ultimate that cuts in before the first copy plays: they then play back to back and spend a second Charge. The cap of 1 is per action only.',
      'No rework ("enhanced") kit and no EX Eidolon on nanoka; 4.7 live and the 4.7.55 beta have the same numbers.',
      'Energy (nanoka sp_base): Basic 20, each Skill 30, Ultimate 5, Follow-Up ATK 5.',
      'Toughness (nanoka show_stance_list / 3, wiki): Basic 10, each Skill 20, Ultimate 30, Follow-Up ATK 10, Technique 20 to all.',
      'Hit splits (wiki): Basic 30% + 35% + 35%; Ultimate 14 x 4% + 44%. Skill and Follow-Up ATK are one hit.',
      'His extra Skill "End" (leave Circuit Connection by hand) is not simulated: the policy never stops a chain early.',
      'Confirmed by lee 2026-12-22: Policy: he starts a Skill chain at 4 or more Skill Points and then keeps going until it ends (5 Skills or fewer than 2 Skill Points), so he takes every Skill Point the team has. Below 4 he uses Basic ATK. Ultimate as soon as it is ready.',
      'Confirmed by lee 2026-12-22: Circuit Connection: all the Skills are ONE turn ("the current turn does not end"): turn-end effects and buff countdowns come once, after the last Skill. The wiki instead calls each further Skill an Extra Turn, which is how Boothill\'s Skill works here; then 1-turn buffs such as Guardian would already run out after the first Skill.',
      'Confirmed by lee 2026-12-22: Between two Skills of a chain, Ultimates (his own and teammates\') and waiting follow-ups play first, then the chain goes on. If they leave fewer than 2 Skill Points or no enemy, the chain ends.',
      'Confirmed by lee 2026-12-22: Skill DMG +100% comes AFTER each Skill: 1st Skill +0%, 2nd +100%, 3rd to 5th +200% (E6: 4th and 5th +300%). It is a normal DMG bonus, for Skill DMG only, and is gone when the chain ends.',
      'Confirmed by lee 2026-12-22: All enemies defeated by a Skill ends the chain, also when reinforcements arrive right after it.',
      'Confirmed by lee 2026-12-22: Guardian (A6): checks the Skill Points after every gain by any ally, also when the gain was lost to the maximum (7 of 7). CRIT DMG +120% for 1 turn on his own turns, so gained before his turn it covers the whole chain; it refreshes and never stacks.',
      'Confirmed by lee 2026-12-22: Mind\'s Eye (True): a teammate\'s attack = any attack by another character or a memosprite, their Ultimates and follow-ups and summons\' attacks included. One Charge and one Follow-Up ATK per attack; the Charge is spent when it is queued.',
      'Confirmed by lee 2026-12-22: A joint attack (Aglaea + Garmentmaker) queues only 1: both halves end before the first copy can play, and a follow-up holds one place in the queue per action. The unused Charge stays.',
      'Confirmed by lee 2026-12-22: Its target: the main target of a single-target or Blast attack; for AoE and random-hit attacks the enemy auto-battle aims at. If that enemy is gone when he shoots, a random enemy.',
      'Confirmed by lee 2026-12-22: While he is off the field (Phainon\'s Territory) he does not react and spends no Charge.',
      'Confirmed by lee 2026-12-22: Projection Magecraft (A2) raises the limit to 7 from the start of the fight; the starting Skill Points stay 3. It adds up with Sparkle (9, with her E4 10).',
      'Confirmed by lee 2026-12-22: E1: the 2 Skill Points come right after the 3rd Skill of a turn (before the check for a 4th), once per turn.',
      'Confirmed by lee 2026-12-22: E2: Quantum Weakness and Quantum RES -20% land before the Ultimate\'s hits, with no chance roll, as one debuff for 2 of the enemy\'s turns. The implanted Weakness itself does not lower RES further (the sim\'s implant rule).',
      'Confirmed by lee 2026-12-22: E6: the Skill Point comes at the start of his real turn. The 20% DEF ignore is for his Skill only.',
      'Confirmed by lee 2026-12-22: Technique on: 200% to all enemies when the battle starts and 1 Charge (2 in total with Hero of Justice).',
    ],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 1164.24, atk: 620.928, def: 485.1, spd: 105 },
  ultResource: { key: 'energy', label: 'Energy', cost: 220, max: 220 },

  abilities: {
    basic: {
      name: 'Kanshou and Bakuya',
      text: "Deals Quantum DMG equal to 100% of Archer's ATK to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1) },
      run(a) {
        for (const part of BASIC_SPLIT) if (a.target.alive) a.hit(a.target, a.param('basic', 'dmg') * part, { toughness: 10 * part });
      },
    },
    skill: {
      name: 'Caladbolg II: Fake Spiral Sword',
      text:
        "Costs 2 Skill Points. Enters Circuit Connection and deals Quantum DMG equal to 360% of Archer's ATK to one designated enemy. In Circuit Connection the turn does not end after a Skill, " +
        'and Skill DMG +100%, up to 2 stacks. It ends after 5 Skills, when there are not enough Skill Points for another one, or when all enemies are defeated.',
      tags: ['skill'],
      target: 'singleEnemy',
      sp: -2,
      energy: 30,
      toughness: { main: 20 },
      params: { dmg: skill(3.6), boost: ult(1), stacks: flat(2), maxUses: flat(5) },
      endsTurn: circuitOver,
      queueBetween: true,
      run(a) {
        const { api, self } = a;
        // The free copy of a Coup de Main (Cerydra, 3.5) is not one of the 5 Skills, but it counts for E1's 3 (lee 2026-12-22).
        if (!api.isCopy(self)) self.data[SKILLS] = skillsUsed(a) + 1;
        const played = Number(self.data[PLAYED] ?? 0) + 1;
        self.data[PLAYED] = played;
        a.hit(a.target, a.param('skill', 'dmg'), { toughness: 20 });
        api.addBuff(
          self,
          {
            id: CIRCUIT, name: 'Circuit Connection', kind: 'buff', dispellable: false, maxStacks: a.param('skill', 'stacks') + (a.eidolon >= 6 ? 1 : 0),
            modifiers: [{ stat: 'dmgBoost', value: a.param('skill', 'boost'), when: { tags: ['skill'] } }],
          },
          { source: self },
        );
        if (a.eidolon >= 1 && played === 3) api.gainSP(2, self);
      },
    },
    ult: {
      name: 'Unlimited Blade Works',
      text: "Deals Quantum DMG equal to 1000% of Archer's ATK to one designated enemy and gains 2 Charge (max 4).",
      tags: ['ult'],
      target: 'singleEnemy',
      energy: 5,
      toughness: { main: 30 },
      params: { dmg: ult(10), charge: flat(2), maxCharge: flat(4) },
      run(a) {
        // E2: Quantum Weakness and Quantum RES -20% for 2 turns, before the hits.
        if (a.eidolon >= 2) {
          implantWeakness(a, a.target, 'quantum', { id: E2_WEAKNESS, name: 'Quantum Weakness (Archer E2)', kind: 'debuff', duration: 2, modifiers: [{ stat: 'quantumRes', value: -0.2 }] });
        }
        for (const part of ULT_SPLIT) if (a.target.alive) a.hit(a.target, a.param('ult', 'dmg') * part, { toughness: 30 * part });
        gainCharge(a, a.param('ult', 'charge'));
      },
    },
    talent: {
      name: "Mind's Eye (True)",
      text:
        "After a teammate attacks an enemy, consumes 1 Charge and launches a Follow-Up ATK on the primary target: Quantum DMG equal to 200% of Archer's ATK, and recovers 1 Skill Point. " +
        'If the target is already defeated, it hits a random enemy.',
      tags: ['followUp'],
      target: 'singleEnemy',
      energy: 5,
      toughness: { main: 10 },
      params: { dmg: skill(2), sp: flat(1) },
    },
    technique: {
      name: 'Clairvoyance',
      text: "After entering combat, deals Quantum DMG equal to 200% of Archer's ATK to all enemies and gains 1 Charge.",
      tags: ['technique'],
      target: 'allEnemies',
      toughness: { main: 20, all: 20 },
      params: { dmg: flat(2), charge: flat(1) },
    },
  },

  attackTechnique: true,

  traces: {
    minor: { quantumDmgBoost: 0.224, atkPct: 0.18, critRate: 0.067 },
    a2: { name: 'Projection Magecraft', text: 'While Archer is on the field, the maximum number of Skill Points is increased by 2.' },
    a4: { name: 'Hero of Justice', text: 'Gains 1 Charge when entering combat.' },
    a6: { name: 'Guardian', text: "After allies gain Skill Points, if there are 4 or more, Archer's CRIT DMG +120% for 1 turn." },
  },

  eidolons: {
    1: { name: 'The Unreached Dream', text: 'After using the Skill 3 times in one turn, recovers 2 Skill Points.' },
    2: { name: 'The Unfulfilled Happiness', text: "The Ultimate reduces the target's Quantum RES by 20% and applies Quantum Weakness for 2 turns." },
    3: { name: 'The Untamed Will', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    4: { name: 'The Unsung Life', text: 'Ultimate DMG +150%.' },
    5: { name: 'The Nameless Watch', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    6: { name: 'The Endless Pilgrimage', text: "Recovers 1 Skill Point when his turn starts. The Skill's DMG boost can stack 1 more time, and Skill DMG ignores 20% of DEF." },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const me = (u: UnitState) => u.id === self.id;
    self.resources[CHARGE] = 0;
    self.data[SKILLS] = 0;
    self.data[PLAYED] = 0;
    trackImplants(ctx, E2_WEAKNESS);
    if (ctx.traces.a2) maxSpWhileOnField(ctx, () => 2);
    const passives = [
      ...(ctx.eidolon >= 4 ? [{ stat: 'dmgBoost' as const, value: 1.5, when: { tags: ['ult' as const] } }] : []),
      ...(ctx.eidolon >= 6 ? [{ stat: 'defIgnore' as const, value: 0.2, when: { tags: ['skill' as const] } }] : []),
    ];
    if (passives.length > 0) api.addAura(self, 'archer.passives', me, passives);

    ctx.on('battleStart', () => {
      if (ctx.traces.a4) gainCharge(ctx, 1);
      if (!ctx.techniqueUsed) return;
      for (const t of api.enemies(self)) {
        api.dealDamage({ source: self, target: t, label: `${NAME} Clairvoyance`, tags: ['technique'], element: 'quantum', scaling: 'atk', multiplier: ctx.param('technique', 'dmg'), toughness: openingToughness(ctx) });
      }
      gainCharge(ctx, ctx.param('technique', 'charge'));
    });

    // Circuit Connection ends with the turn.
    const endCircuit = () => {
      self.data[SKILLS] = 0;
      self.data[PLAYED] = 0;
      api.removeBuff(self, CIRCUIT);
    };
    ctx.on('turnStart', ({ unit }) => {
      if (me(unit) && ctx.eidolon >= 6) api.gainSP(1, self);
    });
    ctx.on('turnEnd', ({ unit }) => { if (me(unit)) endCircuit(); });
    ctx.on('extraTurnEnd', ({ unit }) => { if (me(unit)) endCircuit(); });

    // A6 Guardian.
    if (ctx.traces.a6) {
      ctx.on('spChanged', ({ delta, sp, overflow }) => {
        if ((delta <= 0 && !overflow) || sp < 4) return;
        api.addBuff(self, { id: GUARDIAN, name: 'Guardian', kind: 'buff', duration: 1, modifiers: [{ stat: 'critDmg', value: 1.2 }] }, { source: self });
      });
    }

    // Talent: Follow-Up ATK after a teammate's attack.
    ctx.on('afterAttack', (info) => {
      if (me(info.unit) || info.unit.side !== self.side || !isTeamUnit(info.unit) || !self.alive || cannotAct(self) || chargeOf(self) < 1) return;
      const primary = primaryTarget(ctx, info);
      if (!primary) return;
      const queued = api.queueFollowUp(self, {
        label: FOLLOW_UP, tags: ['followUp'],
        run: () => {
          const target = primary.alive ? primary : pickRandom(api, api.enemies(self));
          if (!target) return;
          api.dealDamage({ source: self, target, label: FOLLOW_UP, slot: 'talent', tags: ['followUp'], element: 'quantum', scaling: 'atk', multiplier: ctx.param('talent', 'dmg'), toughness: 10 });
          api.gainEnergy(self, 5);
          api.gainSP(ctx.param('talent', 'sp'), self);
        },
      }, { oncePerAction: true });
      if (queued) self.resources[CHARGE] = chargeOf(self) - 1;
    });
  },

  policy: archerPolicy,
};
