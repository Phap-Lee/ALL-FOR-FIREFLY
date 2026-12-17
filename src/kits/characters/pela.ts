/**
 * Pela — 4★ Nihility, Ice. Archetype: DEF shred debuffer.
 *
 * Shows: debuffs with a base chance (applyDebuff: Effect Hit Rate vs Effect RES), dispelling enemy
 * buffs, a "next attack" buff that is used up, and conditions on "the target is debuffed".
 */
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { BuffDef, CharacterKit } from '../../core/types';
import { additionalDamage, applyDebuff, debuffedChance, randomEnemy } from '../runtime';

function exposed(defDown: number, turns: number, id = 'pela.exposed', name = 'Exposed'): BuffDef {
  return { id, name, kind: 'debuff', duration: turns, modifiers: [{ stat: 'defReduction', value: defDown }] };
}

export const pela: CharacterKit = {
  id: 'pela',
  name: 'Pela',
  rarity: 4,
  path: 'nihility',
  element: 'ice',
  meta: {
    gameVersion: '4.7',
    status: 'live',
    sources: ['https://hsr.nanoka.cc/character/1106', 'https://honkai-star-rail.fandom.com/wiki/Pela'],
    notes: [
      'Checked on nanoka.cc (4.7 live and 4.7.55 beta): no rework, every ability level 1-15, Lv80 base stats, traces and eidolons.',
      'Base-chance debuffs are rolled against Effect Hit Rate and Effect RES with the seeded RNG (lee, 2026-12-17).',
    ],
    guesses: [
      'Talent Energy and E6 check every enemy the attack hit: if any is debuffed, she gets the Energy once (E6 adds its hit on each debuffed target). ',
      'The Technique\'s DEF -20% is a different debuff from the Ultimate\'s Exposed, so both can be up at once.',
      'A6 "next attack" DMG +20% is for the attack AFTER the Skill that dispelled (the Skill itself does not get it), and is used up by her next attack of any kind.',
    ],
  },
  baseStats: { hp: 987.84, atk: 546.84, def: 463.05, spd: 105 },
  ultResource: { key: 'energy', label: 'Energy', cost: 110, max: 110 },

  abilities: {
    basic: {
      name: 'Frost Shot',
      text: 'Deals Ice DMG equal to 100% of Pela\'s ATK to one enemy.',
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
      name: 'Frostbite',
      text: 'Removes 1 buff from one enemy and deals Ice DMG equal to 210% of Pela\'s ATK to it.',
      tags: ['skill'],
      target: 'singleEnemy',
      energy: 30,
      toughness: { main: 20 },
      params: { dmg: skill(2.1), dispel: flat(1) },
      run(a) {
        const { api, self, target } = a;
        const hadBuff = target.buffs.some((b) => b.def.kind === 'buff' && (b.def.dispellable ?? true));
        api.dispel(target, 'buff', a.param('skill', 'dispel'));
        a.hit(target, a.param('skill', 'dmg'), { toughness: 20 });
        if (hadBuff) {
          // A6: her NEXT attack (not this Skill) deals 20% more DMG. E2: SPD +10% for 2 turns.
          if (a.traces.a6) {
            api.addBuff(self, { id: 'pela.wipeOut', name: 'Wipe Out', kind: 'buff', modifiers: [{ stat: 'dmgBoost', value: 0.2 }] }, { source: self });
            self.data.wipeOutJustSet = true;
          }
          if (a.eidolon >= 2) {
            api.addBuff(self, { id: 'pela.e2', name: 'Adamant Charge', kind: 'buff', duration: 2, modifiers: [{ stat: 'spdPct', value: 0.1 }] }, { source: self });
          }
        }
        // E4: 100% base chance, Ice RES -12% for 2 turns.
        if (a.eidolon >= 4) {
          applyDebuff(a, target, { id: 'pela.e4', name: 'Full Analysis', kind: 'debuff', duration: 2, modifiers: [{ stat: 'iceRes', value: -0.12 }] }, 1);
        }
      },
    },
    ult: {
      name: 'Zone Suppression',
      text: 'Deals Ice DMG equal to 100% of Pela\'s ATK to all enemies, with a 100% base chance to inflict Exposed: DEF -40% for 2 turns.',
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: {
        chance: flat(1),
        def: table([0.3, 0.31, 0.32, 0.33, 0.34, 0.35, 0.3625, 0.375, 0.3875, 0.4, 0.41, 0.42, 0.43, 0.44, 0.45]),
        turns: flat(2),
        dmg: ult(1.0),
      },
      run(a) {
        for (const e of a.api.enemies(a.self)) {
          a.hit(e, a.param('ult', 'dmg'), { toughness: 20 });
          applyDebuff(a, e, exposed(a.param('ult', 'def'), a.param('ult', 'turns')), a.param('ult', 'chance'));
        }
      },
    },
    talent: {
      name: 'Data Collecting',
      text: 'If an enemy is debuffed after Pela\'s attack, she restores 10 extra Energy. Once per attack.',
      tags: [],
      target: 'self',
      params: { energy: skill(10) },
    },
    technique: {
      name: 'Preemptive Strike',
      text: 'At the start of battle, deals Ice DMG equal to 80% of Pela\'s ATK to a random enemy, with a 100% base chance to lower every enemy\'s DEF by 20% for 2 turns.',
      tags: ['technique'],
      target: 'allEnemies',
      params: { dmg: flat(0.8), def: flat(0.2), turns: flat(2) },
    },
  },

  traces: {
    minor: { iceDmgBoost: 0.224, atkPct: 0.18, effectHitRate: 0.1 },
    a2: { name: 'Bash', text: 'Deals 20% more DMG to debuffed enemies.' },
    a4: { name: 'The Secret Strategy', text: 'While Pela is on the field, all allies\' Effect Hit Rate +10%.' },
    a6: { name: 'Wipe Out', text: 'When her Skill dispels a buff, her next attack deals 20% more DMG.' },
  },

  eidolons: {
    1: { name: 'Victory Report', text: 'When an enemy is defeated, Pela regenerates 5 Energy.' },
    2: { name: 'Adamant Charge', text: 'When her Skill dispels a buff, SPD +10% for 2 turns.' },
    3: { name: 'Suppressive Force', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    4: { name: 'Full Analysis', text: 'Skill: 100% base chance to lower the target\'s Ice RES by 12% for 2 turns.' },
    5: { name: 'Absolute Jeopardy', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    6: { name: 'Feeble Pursuit', text: 'After Pela attacks, a debuffed target takes Ice Additional DMG equal to 40% of her ATK.' },
  },

  setup(ctx) {
    const { api, self } = ctx;

    // A2: +20% DMG vs debuffed enemies. A4: all allies' Effect Hit Rate +10%.
    if (ctx.traces.a2) {
      api.addAura(self, 'pela.bash', (u) => u.id === self.id, [
        // +20% x the chance it is debuffed (1 for rolled debuffs; less only for averaged fixed-chance ones).
        { stat: 'dmgBoost', value: (q) => (q.hit ? 0.2 * debuffedChance(q.hit.target) : 0) },
      ]);
    }
    if (ctx.traces.a4) api.addAura(self, 'pela.secretStrategy', (u) => u.side === self.side, [{ stat: 'effectHitRate', value: 0.1 }]);

    ctx.on('battleStart', () => {
      if (!ctx.techniqueUsed) return;
      const t = randomEnemy(ctx);
      if (t) {
        api.dealDamage({ source: self, target: t, label: 'Pela Preemptive Strike', tags: ['technique'], element: 'ice', scaling: 'atk', multiplier: ctx.param('technique', 'dmg') });
      }
      for (const e of api.enemies(self)) {
        applyDebuff(ctx, e, exposed(ctx.param('technique', 'def'), ctx.param('technique', 'turns'), 'pela.technique', 'Preemptive Strike'), 1);
      }
    });

    ctx.on('afterAttack', (info) => {
      if (info.unit.id !== self.id) return;
      const foes = info.targets.filter((t) => t.side !== self.side);
      // Talent: once per attack, if any enemy is debuffed afterwards (Energy x the chance
      // that at least one of them really is: 1 with rolled debuffs).
      const none = foes.reduce((n, t) => n * (1 - debuffedChance(t)), 1);
      if (none < 1) api.gainEnergy(self, ctx.param('talent', 'energy') * (1 - none));
      // E6: Additional DMG on each debuffed target, x the chance it is debuffed.
      if (ctx.eidolon >= 6) {
        for (const t of foes) {
          const c = debuffedChance(t);
          if (t.alive && c > 0) additionalDamage(ctx, t, 0.4 * c, 'Pela Feeble Pursuit', { element: 'ice' });
        }
      }
      // A6: the bonus is used up by the attack after the Skill that set it.
      if (self.data.wipeOutJustSet) self.data.wipeOutJustSet = false;
      else api.removeBuff(self, 'pela.wipeOut');
    });

    if (ctx.eidolon >= 1) {
      ctx.on('unitDefeated', ({ unit }) => {
        if (unit.side !== self.side) api.gainEnergy(self, 5);
      });
    }
  },
};
