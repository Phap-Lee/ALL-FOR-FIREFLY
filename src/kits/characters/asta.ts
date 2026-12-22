/**
 * Asta — 4★ Harmony, Fire. Archetype: team ATK and SPD buffer.
 *
 * Shows: a stacking self-buff (Charging) that powers a team-wide aura, stacks that decay at the
 * start of her turns, a Bounce Skill (main hit + random hits), a flat SPD team buff, and a
 * chance-based DoT (A2 Burn).
 */
import { basic, flat, skill, table } from '../../core/scaling';
import type { CharacterKit, KitContext, UnitState } from '../../core/types';
import { applyDebuff, openingToughness, randomEnemy } from '../runtime';

const CHARGING = 'asta.charging';

function chargingStacks(ctx: KitContext): number {
  return ctx.api.getBuff(ctx.self, CHARGING)?.stacks ?? 0;
}

/** Talent: +1 Charging per different enemy hit, +1 more if it is Fire-Weak. Max 5. */
function gainCharging(ctx: KitContext, enemiesHit: UnitState[]): void {
  const unique = [...new Set(enemiesHit)];
  const n = unique.reduce((sum, e) => sum + 1 + (e.weaknesses.includes('fire') ? 1 : 0), 0);
  if (n <= 0) return;
  ctx.api.addBuff(
    ctx.self,
    { id: CHARGING, name: 'Charging', kind: 'buff', maxStacks: ctx.param('talent', 'maxStacks'), dispellable: false },
    { source: ctx.self, stacks: n },
  );
}

export const asta: CharacterKit = {
  id: 'asta',
  name: 'Asta',
  rarity: 4,
  path: 'harmony',
  element: 'fire',
  meta: {
    gameVersion: '4.7',
    status: 'live',
    sources: ['https://hsr.nanoka.cc/character/1009', 'https://honkai-star-rail.fandom.com/wiki/Asta'],
    guesses: ['Default policy: Skill whenever there is a Skill Point, else Basic ATK; Ultimate as soon as it is ready. She takes Skill Points from the damage dealers this way; saving them (Skill only at 4 or more, like Gepard) did better in quick tests.'],
    notes: [
      'Checked on nanoka.cc (4.7 live and 4.7.55 beta): no rework, every ability level 1-15, Lv80 base stats, traces and eidolons.',
      'Base-chance debuffs are rolled against Effect Hit Rate and Effect RES with the seeded RNG (lee, 2026-12-17). Skill bounce targets are picked at random (seeded).',
      'Confirmed by lee 2026-12-19: Her Technique damage counts as hitting enemies, so it gives Charging stacks at battle start.',
      'Confirmed by lee 2026-12-19: A2 Burn ("50% of the DMG dealt by Basic ATK") is modelled as a DoT of 50% x the Basic ATK multiplier of her ATK, worked out at each tick.',
      'Confirmed by lee 2026-12-19: Skill bounces pick random living enemies with the seeded RNG; the first hit is the chosen target.',
      'Confirmed by lee 2026-12-19: Charging decay "starting from her second turn" counts real turns only (extra turns are not turns).',
    ],
  },
  baseStats: { hp: 1023.12, atk: 511.56, def: 463.05, spd: 106 },
  ultResource: { key: 'energy', label: 'Energy', cost: 120, max: 120 },

  abilities: {
    basic: {
      name: 'Spectrum Beam',
      text: 'Deals Fire DMG equal to 100% of Asta\'s ATK to one enemy. (A2: 80% base chance to Burn for 3 turns.)',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10 });
        if (a.traces.a2) {
          applyDebuff(
            a,
            a.target,
            {
              id: 'asta.burn',
              name: 'Burn (Asta)',
              kind: 'debuff',
              duration: 3,
              flags: ['dot', 'burn'],
              dot: { element: 'fire', multiplier: 0.5 * a.param('basic', 'dmg'), scaling: 'atk' },
            },
            0.8,
          );
        }
        gainCharging(a, [a.target]);
      },
    },
    skill: {
      name: 'Meteor Storm',
      text: 'Deals Fire DMG equal to 50% of Asta\'s ATK to one enemy, then 4 more times to random enemies (E1: 5 more).',
      tags: ['skill'],
      target: 'bounce',
      energy: 6,
      toughness: { main: 10 },
      params: { dmg: skill(0.5) },
      run(a) {
        const hit: UnitState[] = [];
        const bounces = 4 + (a.eidolon >= 1 ? 1 : 0);
        for (let i = 0; i <= bounces; i++) {
          const t = i === 0 && a.target.alive ? a.target : randomEnemy(a);
          if (!t) break;
          a.hit(t, a.param('skill', 'dmg'), { toughness: 10 });
          hit.push(t);
        }
        gainCharging(a, hit);
      },
    },
    ult: {
      name: 'Astral Blessing',
      text: 'All allies\' SPD +50 for 2 turns.',
      tags: [],
      target: 'allAllies',
      energy: 5,
      params: {
        spd: table([36, 37.4, 38.8, 40.2, 41.6, 43, 44.75, 46.5, 48.25, 50, 51.4, 52.8, 54.2, 55.6, 57]),
        turns: flat(2),
      },
      run(a) {
        for (const ally of a.api.allies(a.self)) {
          a.api.addBuff(
            ally,
            { id: 'asta.ult', name: 'Astral Blessing', kind: 'buff', duration: a.param('ult', 'turns') },
            { source: a.self, modifiers: [{ stat: 'spdFlat', value: a.param('ult', 'spd') }] },
          );
        }
        // E2: no Charging decay at the start of her next turn.
        if (a.eidolon >= 2) a.self.data.skipNextDecay = true;
      },
    },
    talent: {
      name: 'Astrometry',
      text:
        '+1 Charging for every different enemy Asta hits, +1 more if it is Fire-Weak (max 5). Each stack: all allies\' ATK +14%. ' +
        'From her second turn, loses 3 Charging at the start of each of her turns.',
      tags: [],
      target: 'self',
      params: { atk: skill(0.14), maxStacks: flat(5), decay: flat(3) },
    },
    technique: {
      name: 'Miracle Flash',
      text: 'At the start of battle, deals Fire DMG equal to 50% of Asta\'s ATK to all enemies.',
      tags: ['technique'],
      target: 'allEnemies',
      params: { dmg: flat(0.5) },
    },
  },

  attackTechnique: true,

  traces: {
    minor: { fireDmgBoost: 0.224, defPct: 0.225, critRate: 0.067 },
    a2: { name: 'Sparks', text: 'Basic ATK has an 80% base chance to Burn for 3 turns: Fire DoT equal to 50% of the Basic ATK DMG.' },
    a4: { name: 'Ignite', text: 'While Asta is on the field, all allies\' Fire DMG +18%.' },
    a6: { name: 'Constellation', text: 'DEF +6% per Charging stack.' },
  },

  eidolons: {
    1: { name: 'Star Sings Sans Verses or Vocals', text: 'Skill deals DMG 1 extra time to a random enemy.' },
    2: { name: 'Moon Speaks in Wax and Wane', text: 'After her Ultimate, Charging is not reduced at the start of her next turn.' },
    3: { name: 'Meteor Showers for Wish and Want', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    4: { name: 'Aurora Basks in Beauty and Bliss', text: 'Energy Regeneration Rate +15% while she has 2 or more Charging stacks.' },
    5: { name: 'Nebula Secludes in Runes and Riddles', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    6: { name: 'Cosmos Dreams in Calm and Comfort', text: 'Loses 1 fewer Charging stack each turn.' },
  },

  setup(ctx) {
    const { api, self } = ctx;
    self.data.turnsTaken = 0;

    // Talent: every ally's ATK +14% per Charging stack, while Asta is alive.
    api.addAura(self, 'asta.astrometry', (u) => u.side === self.side, [
      { stat: 'atkPct', value: () => chargingStacks(ctx) * ctx.param('talent', 'atk') },
    ]);
    // A4: all allies' Fire DMG +18% while she is on the field.
    if (ctx.traces.a4) api.addAura(self, 'asta.ignite', (u) => u.side === self.side, [{ stat: 'fireDmgBoost', value: 0.18 }]);
    // A6: her DEF +6% per stack. E4: ERR +15% at 2+ stacks.
    const selfMods = [];
    if (ctx.traces.a6) selfMods.push({ stat: 'defPct' as const, value: () => chargingStacks(ctx) * 0.06 });
    if (ctx.eidolon >= 4) selfMods.push({ stat: 'energyRegen' as const, value: () => (chargingStacks(ctx) >= 2 ? 0.15 : 0) });
    if (selfMods.length) api.addAura(self, 'asta.self', (u) => u.id === self.id, selfMods);

    ctx.on('battleStart', () => {
      if (!ctx.techniqueUsed) return;
      const foes = api.enemies(self);
      for (const e of foes) {
        api.dealDamage({
          source: self, target: e, label: 'Asta Miracle Flash', tags: ['technique'],
          element: 'fire', scaling: 'atk', multiplier: ctx.param('technique', 'dmg'), toughness: openingToughness(ctx),
        });
      }
      gainCharging(ctx, foes);
    });

    // Charging decay at the start of her 2nd, 3rd, ... real turn.
    ctx.on('turnStart', ({ unit }) => {
      if (unit.id !== self.id) return;
      self.data.turnsTaken = (self.data.turnsTaken as number) + 1;
      if ((self.data.turnsTaken as number) < 2) return;
      if (self.data.skipNextDecay) {
        self.data.skipNextDecay = false;
        return;
      }
      const b = api.getBuff(self, CHARGING);
      if (!b) return;
      const left = b.stacks - (ctx.param('talent', 'decay') - (ctx.eidolon >= 6 ? 1 : 0));
      api.removeBuff(self, CHARGING);
      if (left > 0) {
        api.addBuff(self, b.def, { source: self, stacks: left });
      }
    });
  },
};
