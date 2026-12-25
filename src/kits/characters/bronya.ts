/**
 * Bronya — 5★ Harmony, Wind. Archetype: buffer with 100% Action Advance.
 *
 * Shows: ally-targeted skill, action advance, a snapshot buff (Ult CRIT DMG
 * computed from Bronya's own CRIT DMG when cast), an always-on aura (A6),
 * battle-start team buffs (A4 + technique), per-hit modifiers (A2), a
 * chance-based eidolon (E1) and an eidolon follow-up attack (E4).
 */
import { basic, flat, skill, ult } from '../../core/scaling';
import type { CharacterKit, RotationPolicy, UnitState } from '../../core/types';
import { autoTargetEnemy, oncePerTurn } from '../runtime';

/** Bronya's policy: Skill the picked buff target, else the strongest other ally (by ATK); Ult whenever ready. */
const bronyaPolicy: RotationPolicy = {
  chooseAction(ctx) {
    const others = ctx.api.allies(ctx.self).filter((u) => u.id !== ctx.self.id && u.kind === 'character');
    const preferred = ctx.self.data.skillTargetId as string | undefined; // picked in the team planner
    const target =
      others.find((u) => u.id === preferred) ??
      others.reduce<UnitState | undefined>((b, u) => (!b || ctx.api.total(u, 'atk') > ctx.api.total(b, 'atk') ? u : b), undefined);
    if (ctx.api.sp > 0 && target) return { slot: 'skill', target };
    return { slot: 'basic', target: autoTargetEnemy(ctx) };
  },
  wantsUlt: () => true,
};

export const bronya: CharacterKit = {
  id: 'bronya',
  name: 'Bronya',
  rarity: 5,
  signatureLightCone: 'but-the-battle-isnt-over',
  path: 'harmony',
  element: 'wind',
  meta: {
    gameVersion: '4.2',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1101',
      'https://www.prydwen.gg/star-rail/characters/bronya',
      'https://honkai-star-rail.fandom.com/wiki/Bronya',
    ],
    notes: [
      'Confirmed by lee 2026-12-22: Default policy: Skill on the teammate with the highest ATK (or data.skillTargetId, picked in the team planner) whenever there is a Skill Point, else Basic ATK; Ultimate as soon as it is ready.',
      'Confirmed by lee: Ult CRIT DMG is a snapshot of Bronya\'s CRIT DMG when she casts, not counting other stat-conversion buffs on her (e.g. Sunday\'s Ult). It counts down on each ally\'s own turns like any buff.',
      'Confirmed by lee: the Skill DMG buff is applied before the target acts, so it lasts until the end of the target\'s next turn.',
      'Confirmed by lee: the E4 follow-up deals 10 Toughness.',
      'Checked on nanoka.cc (4.7): Lv80 base stats, every ability level 1-15 (Ult CRIT DMG share uses its own table), E4 = 80% of Basic ATK DMG.',
    ],
  },
  // Lv80 base stats with the game's hidden decimals (nanoka.cc).
  baseStats: { hp: 1241.856, atk: 582.12, def: 533.61, spd: 99 },
  ultResource: { key: 'energy', label: 'Energy', cost: 120, max: 120 },
  buffTarget: { uses: 'Skill', auto: 'highest ATK' },

  abilities: {
    basic: {
      name: 'Windrider Bullet',
      text: 'Deals Wind DMG equal to 100% of Bronya\'s ATK to one enemy. (A2: this always CRITs.)',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        a.hit(a.target, a.param('basic', 'dmg'), {
          toughness: 10,
          extraModifiers: a.traces.a2 ? [{ stat: 'critRate', value: 1 }] : [],
        });
        // Talent: next action advanced after a Basic ATK.
        a.api.advanceAction(a.self, a.param('talent', 'advance'), a.self);
      },
    },
    skill: {
      name: 'Combat Redeployment',
      text:
        'Dispels 1 debuff from one ally, lets them take action immediately, and increases their DMG by 66% for 1 turn. ' +
        'Used on herself, she does not act again immediately.',
      tags: [],
      target: 'singleAlly',
      energy: 30,
      params: { dmg: skill(0.66) },
      run(a) {
        const t = a.target;
        a.api.dispel(t, 'debuff', 1);
        a.api.addBuff(
          t,
          {
            id: 'bronya.skillDmg',
            name: 'Combat Redeployment',
            kind: 'buff',
            duration: a.eidolon >= 6 ? 2 : 1,
            modifiers: [{ stat: 'dmgBoost', value: a.param('skill', 'dmg') }],
          },
          { source: a.self },
        );
        if (t.id !== a.self.id) a.api.advanceAction(t, 1, a.self);

        // E2: the target gets SPD +30% for 1 turn after it acts. Handled in setup via a marker.
        if (a.eidolon >= 2) a.self.data.e2TargetId = t.id;

        // E1: 50% chance to refund 1 SP, 1 turn cooldown.
        if (a.eidolon >= 1 && !a.self.data.e1OnCooldown && a.api.rng() < 0.5) {
          a.api.gainSP(1, a.self);
          a.self.data.e1OnCooldown = true;
        }
      },
    },
    ult: {
      name: 'The Belobog March',
      text: 'All allies: ATK +55% and CRIT DMG + (16% of Bronya\'s CRIT DMG + 20%) for 2 turns.',
      tags: [],
      target: 'allAllies',
      energy: 5,
      params: {
        atk: ult(0.55),
        // The share of Bronya's CRIT DMG grows slower than the usual Ult curve, so it has its own
        // table (Lv1-15, from nanoka.cc). The flat part follows the Ult curve.
        cdScale: { at: 0.16, curve: 'ult', table: [0.12, 0.124, 0.128, 0.132, 0.136, 0.14, 0.145, 0.15, 0.155, 0.16, 0.164, 0.168, 0.172, 0.176, 0.18] },
        cdFlat: ult(0.2),
      },
      run(a) {
        // Snapshot: computed once, now. Bronya's CRIT DMG here leaves out other conversion buffs
        // on her (e.g. Sunday's Ult, a % of his CRIT DMG), so those cannot pump it up beforehand.
        // CRIT DMG starts at 50% for every character; 'critDmg' modifiers include that base.
        const bronyaCd = a.api.getStat(a.self, 'critDmg', undefined, { excludeConversion: true });
        const cd = a.param('ult', 'cdScale') * bronyaCd + a.param('ult', 'cdFlat');
        for (const ally of a.api.allies(a.self)) {
          a.api.addBuff(
            ally,
            { id: 'bronya.belobogMarch', name: 'The Belobog March', kind: 'buff', duration: 2 },
            {
              source: a.self,
              modifiers: [
                { stat: 'atkPct', value: a.param('ult', 'atk') },
                // conversion: true, so other snapshot effects do not count this buff either.
                { stat: 'critDmg', value: cd, conversion: true },
              ],
              data: { critDmgSnapshot: cd },
            },
          );
        }
      },
    },
    talent: {
      name: 'Leading the Way',
      text: 'After using Basic ATK, Bronya\'s next action is Advanced Forward by 30%.',
      tags: [],
      target: 'self',
      params: { advance: skill(0.3) },
    },
    technique: {
      name: 'Banner of Command',
      text: 'At the start of the next battle, all allies\' ATK +15% for 2 turns.',
      tags: ['technique'],
      target: 'none',
      params: { atk: flat(0.15) },
    },
  },

  traces: {
    minor: { windDmgBoost: 0.224, critDmg: 0.24, effectRes: 0.1 },
    a2: { name: 'Command', text: 'Basic ATK CRIT Rate is 100%.' },
    a4: { name: 'Battlefield', text: 'At the start of battle, all allies\' DEF +20% for 2 turns.' },
    a6: { name: 'Military Might', text: 'While Bronya is on the field, all allies deal 10% more DMG.' },
  },

  eidolons: {
    1: { name: 'Hone Your Strength', text: 'Skill: 50% chance to recover 1 Skill Point. 1 turn cooldown.' },
    2: { name: 'Quick March', text: 'After the Skill target acts, its SPD +30% for 1 turn.' },
    3: { name: 'Bombardment', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    4: {
      name: 'Take by Surprise',
      text: 'After another ally\'s Basic ATK on a Wind-Weak enemy, Bronya follows up for 80% of her Basic ATK DMG. Once per turn.',
    },
    5: { name: 'Unstoppable', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    6: { name: 'Piercing Rainbow', text: 'Skill DMG buff lasts 1 more turn.' },
  },

  setup(ctx) {
    const { api, self } = ctx;

    // A6: aura while Bronya is alive.
    if (ctx.traces.a6) {
      api.addAura(self, 'bronya.militaryMight', (u) => u.side === self.side, [{ stat: 'dmgBoost', value: 0.1 }]);
    }

    ctx.on('battleStart', () => {
      for (const ally of api.allies(self)) {
        if (ctx.traces.a4) {
          api.addBuff(
            ally,
            { id: 'bronya.battlefield', name: 'Battlefield', kind: 'buff', duration: 2, modifiers: [{ stat: 'defPct', value: 0.2 }] },
            { source: self },
          );
        }
        // Technique: only if it was used before the fight (the slot's Technique checkbox).
        if (ctx.techniqueUsed) api.addBuff(
          ally,
          { id: 'bronya.banner', name: 'Banner of Command', kind: 'buff', duration: 2, modifiers: [{ stat: 'atkPct', value: 0.15 }] },
          { source: self },
        );
      }
    });

    // E1 cooldown: clear at the end of Bronya's turn after it was set.
    ctx.on('turnEnd', ({ unit }) => {
      if (unit.id !== self.id) return;
      if (self.data.e1CooldownArmed) {
        self.data.e1OnCooldown = false;
        self.data.e1CooldownArmed = false;
      } else if (self.data.e1OnCooldown) {
        self.data.e1CooldownArmed = true;
      }
    });

    // E2: SPD +30% for the Skill target after it acts.
    if (ctx.eidolon >= 2) {
      ctx.on('afterAction', ({ unit, notAnAction }) => {
        if (unit.id !== self.data.e2TargetId || notAnAction) return;
        self.data.e2TargetId = undefined;
        api.addBuff(
          unit,
          { id: 'bronya.quickMarch', name: 'Quick March', kind: 'buff', duration: 1, modifiers: [{ stat: 'spdPct', value: 0.3 }] },
          { source: self },
        );
      });
    }

    // E4: follow-up after another ally's Basic ATK on a Wind-Weak enemy.
    if (ctx.eidolon >= 4) {
      const available = oncePerTurn(ctx, 'bronya.e4');
      ctx.on('afterAttack', (info) => {
        if (info.unit.side !== self.side || info.unit.id === self.id || info.slot !== 'basic') return;
        const target = info.targets.find((t) => t.alive && t.weaknesses.includes('wind'));
        if (!target || !available()) return;
        api.queueFollowUp(self, {
          label: 'Bronya E4 Take by Surprise',
          tags: ['followUp'],
          run: () => {
            if (!target.alive) return;
            api.dealDamage({
              source: self,
              target,
              label: 'Bronya E4 Take by Surprise',
              slot: 'eidolon',
              tags: ['followUp'],
              element: 'wind',
              scaling: 'atk',
              multiplier: 0.8 * ctx.param('basic', 'dmg'),
              toughness: 10,
            });
          },
        });
      });
    }
  },

  policy: bronyaPolicy,
};
