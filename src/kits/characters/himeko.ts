/**
 * Himeko — 5★ Erudition, Fire. Archetype: AoE / Break-driven follow-up attacker. Standard banner, 1.0.
 *
 * Shows: a charge counter fed by Weakness Breaks (the `weaknessBreak` event), a follow-up that fires
 * after ANY ally's attack once fully charged, a Burn DoT (flag 'burn'), and HP-threshold buffs
 * written as live modifiers.
 */
import { basic, flat, skill, ult } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, StatModifier } from '../../core/types';
import { applyDebuff, hpPct, isBurned, multiHit, randomEnemy, splitHits } from '../runtime';
import { attackedEnemies } from '../helpers';

const VICTORY_RUSH = 'Himeko Victory Rush';

function burnDef(multiplier: number): BuffDef {
  return { id: 'himeko.burn', name: 'Burn (Himeko)', kind: 'debuff', duration: 2, flags: ['dot', 'burn'], dot: { element: 'fire', multiplier, scaling: 'atk' } };
}

function charge(ctx: KitContext): number {
  return Number(ctx.self.data.charge ?? 0);
}

function gainCharge(ctx: KitContext, n: number): void {
  ctx.self.data.charge = Math.min(ctx.param('talent', 'maxCharge'), charge(ctx) + n);
}

/** Talent follow-up: 140% ATK Fire to all enemies, 10 Toughness each, 10 Energy, uses all Charge. */
function victoryRush(ctx: KitContext): void {
  const { api, self } = ctx;
  self.data.rushQueued = false;
  if (charge(ctx) < ctx.param('talent', 'maxCharge')) return;
  self.data.charge = 0;
  splitHits(
    api.enemies(self).map((target) => ({ target, multiplier: ctx.param('talent', 'dmg'), toughness: 10, split: [0.2, 0.2, 0.2, 0.4] })),
    (target, multiplier, opts) => api.dealDamage({
      source: self, target, label: VICTORY_RUSH, slot: 'talent', tags: ['followUp', 'talent'],
      element: 'fire', scaling: 'atk', multiplier, ...opts,
    }),
  );
  api.gainEnergy(self, 10);
  if (ctx.eidolon >= 1) {
    api.addBuff(self, { id: 'himeko.e1', name: 'Childhood', kind: 'buff', duration: 2, modifiers: [{ stat: 'spdPct', value: 0.2 }] }, { source: self });
  }
}

export const himeko: CharacterKit = {
  id: 'himeko',
  name: 'Himeko',
  rarity: 5,
  signatureLightCone: 'night-on-the-milky-way',
  path: 'erudition',
  element: 'fire',
  meta: {
    gameVersion: '4.7',
    releasedIn: '1.0',
    status: 'live',
    sources: ['https://hsr.nanoka.cc/character/1003', 'https://honkai-star-rail.fandom.com/wiki/Himeko'],
    notes: [
      'Confirmed by lee 2026-12-22: Default policy: Skill whenever there is a Skill Point, else Basic ATK; Ultimate as soon as it is ready.',
      'Checked on nanoka.cc (4.7 live and 4.7.55 beta): no rework ("enhanced") version, same numbers in both. Every ability level 1-15, Lv80 base stats, traces and eidolons.',
      'Himeko \u2022 Nova (id 1510, 4.x) is a separate character and is not part of this batch.',
      'Base-chance debuffs (A2 Burn, Technique) are rolled against Effect Hit Rate and Effect RES with the seeded RNG (lee, 2026-12-17).',
      'Confirmed by lee 2026-12-19: Victory Rush fires after the attack that fills the last Charge too, and after any ally attack including Follow-Up ATKs (not after Victory Rush itself).',
      'Confirmed by lee 2026-12-19: Victory Rush gives 10 Energy (nanoka sp_base) and deals 10 Toughness to each enemy.',
      'Confirmed by lee 2026-12-19: A2 Burn: one roll for each enemy hit by the attack; a new Burn replaces the old one.',
      'Confirmed by lee 2026-12-19: E6 extra instances: 40% of the Ultimate multiplier on a random enemy each, no Toughness.',
      'Confirmed by lee 2026-12-19: E4: "Skill inflicts Weakness Break" counts each enemy the Skill breaks (+1 Charge each).',
    ],
  },
  baseStats: { hp: 1047.816, atk: 756.756, def: 436.59, spd: 96 },
  ultResource: { key: 'energy', label: 'Energy', cost: 120, max: 120 },

  abilities: {
    basic: {
      name: 'Sawblade Tuning',
      text: 'Deals Fire DMG equal to 100% of Himeko\'s ATK to one enemy.',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        multiHit(a, a.target, a.param('basic', 'dmg'), [0.4, 0.6], { toughness: 10 });
      },
    },
    skill: {
      name: 'Molten Detonation',
      text: 'Deals Fire DMG equal to 200% of Himeko\'s ATK to one enemy and 80% to the enemies next to it. (A4: +20% DMG to Burned enemies.)',
      tags: ['skill'],
      target: 'blast',
      energy: 30,
      toughness: { main: 20, adjacent: 10 },
      params: { dmg: skill(2.0), adj: skill(0.8) },
      run(a) {
        const targets = [a.target, ...a.api.adjacent(a.target)];
        // 7 hits on the main target, 3 on adjacent ones. The adjacent hits land with hits 1, 2 and 7 (lee 2026-12-22).
        const hits = splitHits(targets.map((t) => {
          const main = t === a.target;
          const bonus = a.traces.a4 && isBurned(t) ? [{ stat: 'dmgBoost' as const, value: 0.2 }] : [];
          return {
            target: t, multiplier: a.param('skill', main ? 'dmg' : 'adj'), toughness: main ? 20 : 10,
            split: main ? [0.2, 0.2, 0.05, 0.05, 0.05, 0.05, 0.4] : [0.2, 0.2, 0, 0, 0, 0, 0.6], opts: { extraModifiers: bonus },
          };
        }), a.hit);
        const breaks = hits.filter((r) => r.causedBreak).length;
        if (a.eidolon >= 4 && breaks > 0) gainCharge(a, breaks);
      },
    },
    ult: {
      name: 'Heavenly Flare',
      text: 'Deals Fire DMG equal to 230% of Himeko\'s ATK to all enemies. Himeko regenerates 5 extra Energy for each enemy defeated.',
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: { dmg: ult(2.3), killEnergy: flat(5) },
      run(a) {
        let kills = 0;
        for (const e of a.api.enemies(a.self)) if (a.hit(e, a.param('ult', 'dmg'), { toughness: 20 }).killed) kills++;
        if (a.eidolon >= 6) {
          for (let i = 0; i < 2; i++) {
            const t = randomEnemy(a);
            if (t && a.hit(t, 0.4 * a.param('ult', 'dmg'), { toughness: 0 }).killed) kills++;
          }
        }
        if (kills > 0) a.api.gainEnergy(a.self, kills * a.param('ult', 'killEnergy'));
      },
    },
    talent: {
      name: 'Victory Rush',
      text:
        'When an enemy is Weakness Broken, Himeko gains 1 Charge (max 3). If she is fully Charged when an ally attacks, she performs a Follow-Up ATK dealing Fire DMG equal to 140% of her ATK ' +
        'to all enemies, using all Charge. She starts the battle with 1 Charge.',
      tags: ['followUp', 'talent'],
      target: 'allEnemies',
      energy: 10,
      toughness: { main: 10, all: 10 },
      params: { dmg: skill(1.4), maxCharge: flat(3) },
    },
    technique: {
      name: 'Incomplete Combustion',
      text: 'At the start of battle, 100% base chance for each enemy to take 10% more Fire DMG for 2 turns.',
      tags: [],
      target: 'allEnemies',
      params: { chance: flat(1), vuln: flat(0.1), turns: flat(2) },
    },
  },

  traces: {
    minor: { fireDmgBoost: 0.224, atkPct: 0.18, effectRes: 0.1 },
    a2: { name: 'Starfire', text: 'After an attack, 50% base chance to Burn each enemy hit for 2 turns (Fire DoT equal to 30% of her ATK at the start of their turns).' },
    a4: { name: 'Magma', text: 'Skill deals 20% more DMG to Burned enemies.' },
    a6: { name: 'Benchmark', text: 'While her HP is 80% or more, CRIT Rate +15%.' },
  },

  eidolons: {
    1: { name: 'Childhood', text: 'After Victory Rush, SPD +20% for 2 turns.' },
    2: { name: 'Convergence', text: 'Deals 15% more DMG to enemies at 50% HP or lower.' },
    3: { name: 'Poised', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    4: { name: 'Dedication', text: 'When her Skill Weakness Breaks an enemy, she gains 1 extra Charge.' },
    5: { name: 'Aspiration', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    6: { name: 'Trailblaze!', text: 'Ultimate deals 2 extra instances of Fire DMG, each 40% of the original DMG, to a random enemy.' },
  },

  setup(ctx) {
    const { api, self } = ctx;

    // A6 and E2 as always-on buffs with live conditions.
    const mods: StatModifier[] = [];
    if (ctx.traces.a6) mods.push({ stat: 'critRate', value: (q) => (hpPct(ctx, q.holder) >= 0.8 ? 0.15 : 0) });
    if (ctx.eidolon >= 2) mods.push({ stat: 'dmgBoost', value: 0.15, when: { custom: (q) => !!q.hit && hpPct(ctx, q.hit.target) <= 0.5 } });

    ctx.on('battleStart', () => {
      gainCharge(ctx, 1);
      if (mods.length > 0) api.addBuff(self, { id: 'himeko.passives', name: 'Benchmark / Convergence', kind: 'buff', dispellable: false, modifiers: mods }, { source: self });
      if (ctx.techniqueUsed) {
        for (const e of api.enemies(self)) {
          applyDebuff(ctx, e, {
            id: 'himeko.technique', name: 'Incomplete Combustion', kind: 'debuff', duration: ctx.param('technique', 'turns'),
            modifiers: [{ stat: 'vulnerability', value: ctx.param('technique', 'vuln'), when: { elements: ['fire'] } }],
          }, ctx.param('technique', 'chance'));
        }
      }
    });

    // Talent: a Charge for every Weakness Break, by anyone.
    ctx.on('weaknessBreak', ({ target }) => {
      if (target.side !== self.side) gainCharge(ctx, 1);
    });

    ctx.on('afterAttack', ({ unit, label, hits }) => {
      if (unit.side !== self.side) return;
      // A2: Burn each enemy Himeko's own attack hit (Victory Rush too).
      if (unit.id === self.id && ctx.traces.a2) {
        for (const e of attackedEnemies(self, hits)) if (e.alive) applyDebuff(ctx, e, burnDef(0.3), 0.5);
      }
      // Talent: fully Charged when an ally attacks -> Victory Rush (not from Victory Rush itself).
      if (label === VICTORY_RUSH || self.data.rushQueued) return;
      if (charge(ctx) >= ctx.param('talent', 'maxCharge')) {
        self.data.rushQueued = true;
        api.queueFollowUp(self, { label: VICTORY_RUSH, tags: ['followUp'], run: () => victoryRush(ctx) });
      }
    });
  },
};
