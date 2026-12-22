/**
 * Serval — 4★ Erudition, Lightning. Archetype: Shock (DoT) applier with AoE.
 *
 * Shows: a kit DoT (BuffDef.dot), extending a debuff's duration, Additional DMG after every
 * attack on each Shocked enemy, and a Blast Skill.
 */
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, UnitState } from '../../core/types';
import { additionalDamage, applyDebuff, openingHit, randomEnemy } from '../runtime';

const SHOCK = 'serval.shock';

function shockDef(multiplier: number, turns: number): BuffDef {
  return {
    id: SHOCK,
    name: 'Shock (Serval)',
    kind: 'debuff',
    duration: turns,
    flags: ['dot', 'shock'],
    dot: { element: 'lightning', multiplier, scaling: 'atk' },
  };
}

const isShocked = (u: UnitState) => u.buffs.some((b) => b.def.id === SHOCK);

/** The Skill's Shock (also used by E4). */
function skillShock(ctx: KitContext, target: UnitState, baseChance: number): void {
  applyDebuff(ctx, target, shockDef(ctx.param('skill', 'dot'), ctx.param('skill', 'turns')), baseChance);
}

export const serval: CharacterKit = {
  id: 'serval',
  name: 'Serval',
  rarity: 4,
  path: 'erudition',
  element: 'lightning',
  meta: {
    gameVersion: '4.7',
    status: 'live',
    sources: ['https://hsr.nanoka.cc/character/1103', 'https://honkai-star-rail.fandom.com/wiki/Serval'],
    notes: [
      'Confirmed by lee 2026-12-22: Default policy: Skill whenever there is a Skill Point, else Basic ATK; Ultimate as soon as it is ready.',
      'Confirmed by lee 2026-12-19: E2 gives 4 Energy for EACH Shocked enemy that takes the Talent\'s Additional DMG (3 Shocked enemies = 12), not 4 once per attack. Energy Regeneration Rate boosts it.',
      'Checked on nanoka.cc (4.7 live and 4.7.55 beta): no rework, every ability level 1-15, Lv80 base stats, traces and eidolons.',
      'Base-chance debuffs are rolled against Effect Hit Rate and Effect RES with the seeded RNG (lee, 2026-12-17).',
      'Confirmed by lee 2026-12-19: Skill and Technique Shock are the same status: a new one replaces the old one (with its own DoT multiplier and duration).',
      'Confirmed by lee 2026-12-19: E1 ("60% of Basic ATK DMG" to a random adjacent enemy) is modelled as a hit of 60% x the Basic ATK multiplier.',
    ],
  },
  baseStats: { hp: 917.28, atk: 652.68, def: 374.85, spd: 104 },
  ultResource: { key: 'energy', label: 'Energy', cost: 100, max: 100 },

  abilities: {
    basic: {
      name: 'Roaring Thunderclap',
      text: 'Deals Lightning DMG equal to 100% of Serval\'s ATK to one enemy.',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10 });
        if (a.eidolon >= 1) {
          const adj = a.api.adjacent(a.target);
          const t = adj.length ? adj[Math.min(adj.length - 1, Math.floor(a.api.rng() * adj.length))]! : undefined;
          if (t) a.hit(t, 0.6 * a.param('basic', 'dmg'), { label: 'Serval Echo Chamber' });
        }
      },
    },
    skill: {
      name: 'Lightning Flash',
      text:
        'Deals Lightning DMG equal to 140% of Serval\'s ATK to one enemy and 60% to adjacent enemies, with an 80% base chance ' +
        '(A2: 100%) to Shock them for 2 turns: Lightning DoT equal to 104% of her ATK at the start of each turn.',
      tags: ['skill'],
      target: 'blast',
      energy: 30,
      toughness: { main: 20, adjacent: 10 },
      params: {
        dmg: skill(1.4),
        adj: skill(0.6),
        chance: flat(0.8),
        turns: flat(2),
        dot: table([0.4, 0.44, 0.48, 0.52, 0.56, 0.62, 0.7, 0.8, 0.92, 1.04, 1.092, 1.144, 1.196, 1.248, 1.3]),
      },
      run(a) {
        const chance = a.param('skill', 'chance') + (a.traces.a2 ? 0.2 : 0);
        const targets = [a.target, ...a.api.adjacent(a.target)];
        targets.forEach((t, i) => {
          a.hit(t, a.param('skill', i === 0 ? 'dmg' : 'adj'), { toughness: i === 0 ? 20 : 10 });
          skillShock(a, t, chance);
        });
      },
    },
    ult: {
      name: 'Here Comes the Mechanical Fever',
      text: 'Deals Lightning DMG equal to 180% of Serval\'s ATK to all enemies. Shocked enemies have their Shock extended by 2 turns.',
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: { dmg: ult(1.8), extend: flat(2) },
      run(a) {
        for (const e of a.api.enemies(a.self)) {
          const wasShocked = isShocked(e);
          a.hit(e, a.param('ult', 'dmg'), { toughness: 20 });
          const shock = a.api.getBuff(e, SHOCK);
          if (shock && wasShocked) {
            // Re-applying the same Shock with a longer duration extends it (the DoT stays the same).
            a.api.addBuff(e, shock.def, { source: a.self, duration: (shock.remaining ?? 0) + a.param('ult', 'extend') });
          }
          else if (!shock && a.eidolon >= 4) skillShock(a, e, 1);
        }
      },
    },
    talent: {
      name: 'Galvanic Chords',
      text: 'After Serval attacks, deals Lightning Additional DMG equal to 72% of her ATK to every Shocked enemy.',
      tags: [],
      target: 'self',
      params: { dmg: skill(0.72) },
    },
    technique: {
      name: 'Good Night, Belobog',
      text:
        'At the start of battle, deals Lightning DMG equal to 50% of Serval\'s ATK to a random enemy, with a 100% base chance ' +
        'to Shock all enemies for 3 turns (Lightning DoT equal to 50% of her ATK).',
      tags: ['technique'],
      target: 'allEnemies',
      params: { chance: flat(1), dot: flat(0.5), turns: flat(3), dmg: flat(0.5) },
    },
  },

  attackTechnique: true,

  traces: {
    minor: { critRate: 0.187, effectHitRate: 0.18, effectRes: 0.1 },
    a2: { name: 'Rock \'n\' Roll', text: 'Skill: base chance to Shock +20%.' },
    a4: { name: 'String Vibration', text: 'Regenerates 15 Energy at the start of battle.' },
    a6: { name: 'Mania', text: 'After defeating an enemy, ATK +20% for 2 turns.' },
  },

  eidolons: {
    1: { name: 'Echo Chamber', text: 'Basic ATK also deals Lightning DMG equal to 60% of the Basic ATK DMG to a random adjacent enemy.' },
    2: { name: 'Encore!', text: 'Every time her Talent deals Additional DMG, she regenerates 4 Energy (once for each Shocked enemy it hits).' },
    3: { name: 'Listen, the Heartbeat of the Gears', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    4: { name: 'Make Some Noise!', text: 'Ultimate: 100% base chance to Shock enemies that are not Shocked (same as the Skill\'s Shock).' },
    5: { name: 'Belobog\'s Loudest Roar!', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    6: { name: 'This Song Rocks to Heaven!', text: 'Serval deals 30% more DMG to Shocked enemies.' },
  },

  setup(ctx) {
    const { api, self } = ctx;

    if (ctx.eidolon >= 6) {
      api.addAura(self, 'serval.e6', (u) => u.id === self.id, [
        { stat: 'dmgBoost', value: 0.3, when: { custom: (q) => !!q.hit && isShocked(q.hit.target) } },
      ]);
    }

    ctx.on('battleStart', () => {
      if (ctx.traces.a4) api.gainEnergy(self, 15);
      if (!ctx.techniqueUsed) return;
      openingHit(ctx);
      const t = randomEnemy(ctx);
      if (t) {
        api.dealDamage({ source: self, target: t, label: 'Serval Good Night, Belobog', tags: ['technique'], element: 'lightning', scaling: 'atk', multiplier: ctx.param('technique', 'dmg') });
      }
      for (const e of api.enemies(self)) {
        applyDebuff(ctx, e, shockDef(ctx.param('technique', 'dot'), ctx.param('technique', 'turns')), ctx.param('technique', 'chance'));
      }
    });

    // Talent: Additional DMG on every Shocked enemy after each of her attacks.
    ctx.on('afterAttack', (info) => {
      if (info.unit.id !== self.id) return;
      const shocked = api.enemies(self).filter(isShocked);
      for (const e of shocked) additionalDamage(ctx, e, ctx.param('talent', 'dmg'), 'Serval Galvanic Chords', { element: 'lightning' });
      // E2: 4 Energy for EACH Shocked enemy hit by the Talent's Additional DMG (lee 2026-12-19).
      if (shocked.length && ctx.eidolon >= 2) api.gainEnergy(self, 4 * shocked.length);
    });

    // A6: ATK +20% for 2 turns after a kill.
    if (ctx.traces.a6) {
      ctx.on('unitDefeated', ({ killer }) => {
        if (killer?.id !== self.id) return;
        api.addBuff(self, { id: 'serval.mania', name: 'Mania', kind: 'buff', duration: 2, modifiers: [{ stat: 'atkPct', value: 0.2 }] }, { source: self });
      });
    }
  },
};
