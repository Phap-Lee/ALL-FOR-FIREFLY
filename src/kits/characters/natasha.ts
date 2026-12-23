/**
 * Natasha — 4★ Abundance, Physical. Archetype: healer with heal-over-time.
 *
 * Shows: heals computed from Max HP with Outgoing Healing bonuses, a heal-over-time buff that
 * heals at the start of the holder's turns, and an eidolon that adds HP-scaling damage (E6).
 * Enemy attacks take HP (never below 1), so her heals refill the team between hits.
 */
import { basic, flat, skill, table } from '../../core/scaling';
import type { CharacterKit, KitContext, UnitState } from '../../core/types';
import { canBeSelected } from '../helpers';
import { applyDebuff, autoTargetEnemy, hpPct, openingHit, randomEnemy } from '../runtime';

const HOT = 'natasha.hot';
const E2_HOT = 'natasha.e2';

/**
 * Amount to pass to api.heal: pct x Natasha's Max HP + flat. The engine multiplies every heal by
 * (1 + the healer's Outgoing Healing). Her Talent adds +50% Outgoing Healing on targets at 30% HP
 * or lower, which stacks additively with the rest, so the heal here is scaled by
 * (1 + boost + 50%) / (1 + boost): after the engine's multiplier that gives (1 + boost + 50%).
 */
function healAmount(ctx: KitContext, target: UnitState, pct: number, flatAmount: number): number {
  const base = pct * ctx.api.maxHp(ctx.self) + flatAmount;
  const talent = hpPct(ctx, target) <= ctx.param('talent', 'threshold') ? ctx.param('talent', 'heal') : 0;
  if (talent === 0) return base;
  const boost = ctx.api.getStat(ctx.self, 'healBoost');
  return (base * (1 + boost + talent)) / Math.max(1e-9, 1 + boost);
}

function lowestHpAlly(ctx: KitContext): UnitState {
  return ctx.api.allies(ctx.self).filter(canBeSelected).reduce((b, u) => (hpPct(ctx, u) < hpPct(ctx, b) ? u : b), ctx.self);
}

export const natasha: CharacterKit = {
  id: 'natasha',
  name: 'Natasha',
  rarity: 4,
  path: 'abundance',
  element: 'physical',
  meta: {
    gameVersion: '4.7',
    status: 'live',
    sources: ['https://hsr.nanoka.cc/character/1105', 'https://honkai-star-rail.fandom.com/wiki/Natasha'],
    notes: [
      'Confirmed by lee 2026-12-19: Weaken is its own multiplier (1 - 30%), not a -30% in the enemy\'s DMG Boost: +50% DMG Boost and 30% Weaken give 1.5 x 0.7 = 1.05.',
      'Default policy (lee 2026-12-19): Skill the lowest-HP ally when someone is below 60% HP and has no heal-over-time, otherwise Basic ATK; Ultimate only when at least one ally is below 60% HP (same as Bailu).',
      'Checked on nanoka.cc (4.7 live and 4.7.55 beta): no rework, every ability level 1-15, Lv80 base stats, traces and eidolons.',
      'Base-chance debuffs are rolled against Effect Hit Rate and Effect RES with the seeded RNG (lee, 2026-12-17).',
      'E1 and E4 react to enemy attacks (the attacked event). The Technique\'s Weaken lowers the enemy\'s DMG by 30% (the weaken stat on the debuff).',
      'Confirmed by lee 2026-12-19: Heal-over-time heals at the start of the holder\'s real turns (extra turns are not turns).',
      'Confirmed by lee 2026-12-19: E1 heal gets her Outgoing Healing and her Talent bonus (she is at 30% HP or lower when it fires).',
      'Confirmed by lee 2026-12-22: Two Weaken sources on one enemy (her Technique and Luocha\'s E4) add up: 30% + 12% = 42% less DMG (x 0.58).',
    ],
  },
  baseStats: { hp: 1164.24, atk: 476.28, def: 507.15, spd: 98 },
  ultResource: { key: 'energy', label: 'Energy', cost: 90, max: 90 },

  abilities: {
    basic: {
      name: 'Behind the Kindness',
      text: 'Deals Physical DMG equal to 100% of Natasha\'s ATK to one enemy. (E6: plus 40% of her Max HP.)',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10 });
        if (a.eidolon >= 6 && a.target.alive) a.hit(a.target, 0.4, { scaling: 'hp', label: 'Natasha Doctor\'s Grace' });
      },
    },
    skill: {
      name: 'Love, Heal, and Choose',
      text: 'Heals one ally for 10.5% of Natasha\'s Max HP + 280, then 7.2% + 192 at the start of each of their turns for 2 turns (A6: 3).',
      tags: [],
      target: 'singleAlly',
      energy: 30,
      params: {
        pct: table([0.07, 0.074375, 0.07875, 0.083125, 0.0875, 0.091, 0.0945, 0.098, 0.1015, 0.105, 0.1085, 0.112, 0.1155, 0.119, 0.1225]),
        hotPct: table([0.048, 0.051, 0.054, 0.057, 0.06, 0.0624, 0.0648, 0.0672, 0.0696, 0.072, 0.0744, 0.0768, 0.0792, 0.0816, 0.084]),
        turns: flat(2),
        flat: table([70, 112, 143.5, 175, 196, 217, 232.75, 248.5, 264.25, 280, 295.75, 311.5, 327.25, 343, 358.75]),
        hotFlat: table([48, 76.8, 98.4, 120, 134.4, 148.8, 159.6, 170.4, 181.2, 192, 202.8, 213.6, 224.4, 235.2, 246]),
      },
      run(a) {
        const t = a.target;
        if (a.traces.a2) a.api.dispel(t, 'debuff', 1);
        a.api.heal(a.self, t, healAmount(a, t, a.param('skill', 'pct'), a.param('skill', 'flat')), 'Natasha Skill');
        a.api.addBuff(
          t,
          { id: HOT, name: 'Love, Heal, and Choose', kind: 'buff', duration: a.param('skill', 'turns') + (a.traces.a6 ? 1 : 0), flags: ['healOverTime'] },
          { source: a.self, data: { pct: a.param('skill', 'hotPct'), flat: a.param('skill', 'hotFlat') } },
        );
      },
    },
    ult: {
      name: 'Gift of Rebirth',
      text: 'Heals all allies for 13.8% of Natasha\'s Max HP + 368.',
      tags: [],
      target: 'allAllies',
      energy: 5,
      params: {
        pct: table([0.092, 0.09775, 0.1035, 0.10925, 0.115, 0.1196, 0.1242, 0.1288, 0.1334, 0.138, 0.1426, 0.1472, 0.1518, 0.1564, 0.161]),
        flat: table([92, 147.2, 188.6, 230, 257.6, 285.2, 305.9, 326.6, 347.3, 368, 388.7, 409.4, 430.1, 450.8, 471.5]),
      },
      run(a) {
        for (const u of a.api.allies(a.self)) {
          // E2: allies at 30% HP or lower also get 1 turn of healing over time.
          if (a.eidolon >= 2 && hpPct(a, u) <= 0.3) {
            a.api.addBuff(u, { id: E2_HOT, name: 'Clinical Research', kind: 'buff', duration: 1, flags: ['healOverTime'] }, { source: a.self, data: { pct: 0.06, flat: 160 } });
          }
          a.api.heal(a.self, u, healAmount(a, u, a.param('ult', 'pct'), a.param('ult', 'flat')), 'Natasha Ultimate');
        }
      },
    },
    talent: {
      name: 'Innervation',
      text: 'Outgoing Healing +50% when healing allies at 30% HP or lower (heal-over-time too).',
      tags: [],
      target: 'self',
      params: { threshold: flat(0.3), heal: skill(0.5) },
    },
    technique: {
      name: 'Hypnosis Research',
      text: 'At the start of battle, deals Physical DMG equal to 80% of Natasha\'s ATK to a random enemy, with a 100% base chance to Weaken all enemies (30% less DMG dealt) for 1 turn.',
      tags: ['technique'],
      target: 'allEnemies',
      params: { chance: flat(1), weaken: flat(0.3), turns: flat(1), dmg: flat(0.8) },
    },
  },

  attackTechnique: true,

  traces: {
    minor: { hpPct: 0.28, effectRes: 0.18, defPct: 0.125 },
    a2: { name: 'Soothe', text: 'Skill dispels 1 debuff from the ally.' },
    a4: { name: 'Healer', text: 'Outgoing Healing +10%.' },
    a6: { name: 'Recuperation', text: 'Skill heal-over-time lasts 1 more turn.' },
  },

  eidolons: {
    1: { name: 'Pharmacology Expertise', text: 'After being attacked at 30% HP or lower, heals herself for 15% Max HP + 400. Once per battle.' },
    2: { name: 'Clinical Research', text: 'Ultimate: allies at 30% HP or lower also heal 6% of her Max HP + 160 at the start of their next turn.' },
    3: { name: 'The Right Cure', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    4: { name: 'Miracle Cure', text: 'After being attacked, regenerates 5 extra Energy.' },
    5: { name: 'Preventive Treatment', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    6: { name: 'Doctor\'s Grace', text: 'Basic ATK also deals Physical DMG equal to 40% of her Max HP.' },
  },

  setup(ctx) {
    const { api, self } = ctx;
    if (ctx.traces.a4) api.addAura(self, 'natasha.healer', (u) => u.id === self.id, [{ stat: 'healBoost', value: 0.1 }]);

    ctx.on('battleStart', () => {
      if (!ctx.techniqueUsed) return;
      openingHit(ctx);
      const t = randomEnemy(ctx);
      if (t) api.dealDamage({ source: self, target: t, label: 'Natasha Hypnosis Research', tags: ['technique'], element: 'physical', scaling: 'atk', multiplier: ctx.param('technique', 'dmg') });
      for (const e of api.enemies(self)) {
        applyDebuff(
          ctx, e,
          { id: 'natasha.weaken', name: 'Weaken', kind: 'debuff', duration: ctx.param('technique', 'turns'), flags: ['weaken'], modifiers: [{ stat: 'weaken', value: ctx.param('technique', 'weaken') }] },
          ctx.param('technique', 'chance'),
        );
      }
    });

    // E1: once per battle, after being attacked at 30% HP or lower, heal herself 15% Max HP + 400.
    // E4: 5 extra Energy every time she is attacked.
    ctx.on('attacked', ({ target }) => {
      if (target.id !== self.id || !self.alive) return;
      if (ctx.eidolon >= 4) api.gainEnergy(self, 5);
      if (ctx.eidolon >= 1 && !self.data.e1Used && hpPct(ctx, self) <= 0.3) {
        self.data.e1Used = true;
        api.heal(self, self, healAmount(ctx, self, 0.15, 400), 'Natasha E1');
      }
    });

    // Heal-over-time from her Skill and E2.
    ctx.on('turnStart', ({ unit }) => {
      for (const b of unit.buffs) {
        if ((b.def.id !== HOT && b.def.id !== E2_HOT) || b.sourceId !== self.id) continue;
        api.heal(self, unit, healAmount(ctx, unit, b.data.pct ?? 0, b.data.flat ?? 0), b.def.name);
      }
    });
  },

  policy: {
    chooseAction(ctx) {
      const low = lowestHpAlly(ctx);
      if (ctx.api.sp > 0 && hpPct(ctx, low) < 0.6 && !ctx.api.getBuff(low, HOT)) return { slot: 'skill', target: low };
      return { slot: 'basic', target: autoTargetEnemy(ctx) };
    },
    // Ultimate when at least one ally is below 60% HP, like Bailu (lee 2026-12-19).
    wantsUlt: (ctx) => ctx.api.allies(ctx.self).some((u) => u.kind !== 'summon' && hpPct(ctx, u) < 0.6),
  },
};
