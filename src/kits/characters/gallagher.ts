/**
 * Gallagher — 4★ Abundance, Fire. Archetype: Break-team sustain (heals from hitting Besotted enemies).
 * 2.1 (no rework on nanoka, no EX Eidolon).
 *
 * Shows:
 *  - "Takes X% more Break DMG": a `vulnerability` modifier with `when: { tags: ['break', 'superBreak'] }`.
 *    Break DoTs carry only the 'dot' tag (lee 2026-12-19), so they do not get it.
 *  - A heal on the ATTACKER whenever an ally attacks a Besotted enemy (`afterAttack` + `attackedEnemies`).
 *  - An Enhanced Basic ATK given by the Ultimate (Nectar Blitz, slot 'enhancedBasic' with `canUse`), and
 *    an Action Advance of 100% right after the Ultimate (A4).
 *  - Outgoing Healing from Break Effect, read live (A2).
 */
import { basic, flat, skill, table } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, UnitState } from '../../core/types';
import { attackHalves, isTeamUnit } from '../helpers';
import { autoTargetEnemy, hpPct, openingToughness } from '../runtime';

const BESOTTED = 'gallagher.besotted';
const NECTAR = 'gallagherNectar';

export const isBesotted = (u: UnitState) => u.buffs.some((b) => b.def.id === BESOTTED);

function besottedDef(ctx: KitContext): BuffDef {
  return {
    id: BESOTTED,
    name: 'Besotted',
    kind: 'debuff',
    flags: ['besotted'],
    modifiers: [{ stat: 'vulnerability', value: ctx.param('talent', 'breakVuln'), when: { tags: ['break', 'superBreak'] } }],
  };
}

/** Besotted on every enemy (always lands: no base chance in the text). A newer one replaces the old. */
function besotAll(ctx: KitContext, turns: number): void {
  for (const e of ctx.api.enemies(ctx.self)) {
    ctx.api.removeBuff(e, BESOTTED);
    ctx.api.addBuff(e, besottedDef(ctx), { source: ctx.self, duration: turns });
  }
}

function lowestHpAlly(ctx: KitContext): UnitState {
  return ctx.api.allies(ctx.self).filter((u) => u.kind === 'character').reduce((lo, u) => (hpPct(ctx, u) < hpPct(ctx, lo) ? u : lo), ctx.self);
}

export const gallagher: CharacterKit = {
  id: 'gallagher',
  name: 'Gallagher',
  rarity: 4,
  path: 'abundance',
  element: 'fire',
  meta: {
    gameVersion: '4.7',
    releasedIn: '2.1',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1301',
      'https://static.nanoka.cc/hsr/4.7/en/character/1301.json',
      'https://honkai-star-rail.fandom.com/wiki/Gallagher',
      'https://honkai-star-rail.fandom.com/wiki/Nectar_Blitz',
    ],
    guesses: [
      'Auto-play only: the Skill picks its target among characters, never a memosprite (asked lee 2026-12-22).',
    ],
    notes: [
      'No rework ("enhanced") kit on nanoka; same numbers in 4.7 live and the 4.7.55 beta. No EX Eidolon.',
      'Hit splits from the wiki: Basic ATK 50% + 50% (5 + 5 Toughness), Nectar Blitz 25% + 15% + 60% (30 Toughness split the same way).',
      'Confirmed by lee 2026-12-19: Besotted\'s +12% Break DMG taken counts for the Weakness Break hit, Super Break and kit Break DMG (Boothill\'s Talent, Ruan Mei\'s Rebloom). Break DoTs (Bleed, Burn, Shock, Wind Shear) are DoT DMG and the delayed Freeze / Entanglement damage is Additional DMG, so neither counts as Break DMG.',
      'Confirmed by lee 2026-12-18: the Talent heals the attacker once per Besotted enemy the attack hit (an AoE on 3 Besotted enemies heals 3 times).',
      'Confirmed by lee 2026-12-19: Besotted and Nectar Blitz\'s ATK reduction always land (no base chance in the text).',
      'Confirmed by lee 2026-12-19: E1 Energy (20) is boosted by Energy Regeneration Rate, like other "regenerates Energy" effects.',
      'Confirmed by lee 2026-12-19: Default policy: Nectar Blitz whenever he has it; Skill on the lowest-HP ally when one is at 50% HP or lower and there is a Skill Point; else Basic ATK. Ultimate whenever it is ready.',
      'Confirmed by lee 2026-12-22: a memosprite that attacks a Besotted enemy heals itself (not its memomaster). In a joint attack each half heals its own unit; the Trailblazer\'s Ultimate, where only Mem attacks, heals Mem.',
    ],
  },
  baseStats: { hp: 1305.36, atk: 529.2, def: 441, spd: 98 },
  ultResource: { key: 'energy', label: 'Energy', cost: 110, max: 110 },

  abilities: {
    basic: {
      name: 'Corkage Fee',
      text: "Deals Fire DMG equal to 100% of Gallagher's ATK to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        for (const part of [0.5, 0.5]) a.hit(a.target, a.param('basic', 'dmg') * part, { toughness: 10 * part });
      },
    },
    enhancedBasic: {
      name: 'Nectar Blitz',
      text: "Deals Fire DMG equal to 250% of Gallagher's ATK to one designated enemy and reduces its ATK by 15% for 2 turns.",
      tags: ['basic'],
      target: 'singleEnemy',
      sp: 1,
      energy: 20,
      toughness: { main: 30 },
      params: {
        dmg: basic(2.5),
        atkDown: table([0.1, 0.11, 0.12, 0.13, 0.14, 0.15, 0.16, 0.17, 0.18, 0.19]),
        turns: flat(2),
      },
      canUse: (ctx) => !!ctx.self.data[NECTAR],
      run(a) {
        const { api, self } = a;
        self.data[NECTAR] = false;
        for (const part of [0.25, 0.15, 0.6]) a.hit(a.target, a.param('enhancedBasic', 'dmg') * part, { toughness: 30 * part });
        if (a.target.alive) {
          api.addBuff(a.target, {
            id: 'gallagher.nectarBlitz', name: 'ATK Reduction (Nectar Blitz)', kind: 'debuff', duration: a.param('enhancedBasic', 'turns'),
            modifiers: [{ stat: 'atkPct', value: -a.param('enhancedBasic', 'atkDown') }],
          }, { source: self });
        }
      },
    },
    skill: {
      name: 'Special Brew',
      text: 'Immediately heals one ally for 1,600 HP.',
      tags: [],
      target: 'singleAlly',
      energy: 30,
      params: { heal: table([200, 340, 480, 676, 830, 984, 1138, 1292, 1446, 1600, 1684, 1768, 1852, 1936, 2020]) },
      run(a) {
        const { api, self } = a;
        const t = a.target.side === self.side ? a.target : lowestHpAlly(a);
        api.heal(self, t, a.param('skill', 'heal'), 'Gallagher Special Brew');
        // E2: dispel 1 debuff, Effect RES +30% for 2 turns.
        if (a.eidolon >= 2) {
          api.dispel(t, 'debuff', 1);
          api.addBuff(t, { id: 'gallagher.e2', name: "Lion's Tail", kind: 'buff', duration: 2, modifiers: [{ stat: 'effectRes', value: 0.3 }] }, { source: self });
        }
      },
    },
    ult: {
      name: 'Champagne Etiquette',
      text:
        "Inflicts Besotted on all enemies for 2 turns and deals Fire DMG equal to 150% of Gallagher's ATK to all enemies. His next Basic ATK becomes Nectar Blitz.",
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: { dmg: skill(1.5), turns: flat(2) },
      run(a) {
        const { api, self } = a;
        besotAll(a, a.param('ult', 'turns') + (a.eidolon >= 4 ? 1 : 0));
        for (const e of api.enemies(self)) a.hit(e, a.param('ult', 'dmg'), { toughness: 20 });
        self.data[NECTAR] = true;
        // A4 Organic Yeast: acts again right away.
        if (a.traces.a4) api.advanceAction(self, 1, self);
      },
    },
    talent: {
      name: 'Tipsy Tussle',
      text: "Besotted enemies take 12% more Break DMG. Every time a Besotted enemy is attacked by an ally, the attacker restores 640 HP.",
      tags: [],
      target: 'none',
      params: {
        breakVuln: skill(0.12),
        heal: table([80, 136, 192, 270.4, 332, 393.6, 455.2, 516.8, 578.4, 640, 673.6, 707.2, 740.8, 774.4, 808]),
      },
    },
    technique: {
      name: 'Artisan Elixir',
      text: "At the start of battle, inflicts Besotted on all enemies for 2 turns and deals Fire DMG equal to 50% of Gallagher's ATK to all enemies.",
      tags: ['technique'],
      target: 'allEnemies',
      toughness: { main: 20, all: 20 },
      params: { turns: flat(2), dmg: flat(0.5) },
    },
  },

  attackTechnique: true,

  traces: {
    minor: { effectRes: 0.28, breakEffect: 0.133, hpPct: 0.18 },
    a2: { name: 'Novel Concoction', text: 'Outgoing Healing + 50% of his Break Effect, up to +75%.' },
    a4: { name: 'Organic Yeast', text: 'After his Ultimate, he takes action again right away (100% Action Advance).' },
    a6: { name: 'Bottoms Up', text: "When Nectar Blitz hits a Besotted enemy, his Talent's heal also restores his teammates' HP that time." },
  },

  eidolons: {
    1: { name: 'Salty Dog', text: 'When entering battle, regenerates 20 Energy and Effect RES +50%.' },
    2: { name: "Lion's Tail", text: 'His Skill also dispels 1 debuff from the ally and gives them Effect RES +30% for 2 turns.' },
    3: { name: 'Corpse Reviver', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    4: { name: 'Last Word', text: 'Besotted from his Ultimate lasts 1 more turn.' },
    5: { name: 'Death in the Afternoon', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    6: { name: 'Blood and Sand', text: 'Break Effect +20% and Weakness Break Efficiency +20%.' },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const isAlly = (u: UnitState) => u.side === self.side;

    // A2: Outgoing Healing from Break Effect, read live.
    if (ctx.traces.a2) {
      api.addAura(self, 'gallagher.a2', (u) => u.id === self.id, [{ stat: 'healBoost', value: () => Math.min(0.75, 0.5 * Math.max(0, api.getStat(self, 'breakEffect'))) }]);
    }

    ctx.on('battleStart', () => {
      if (ctx.eidolon >= 1) {
        api.gainEnergy(self, 20);
        api.addBuff(self, { id: 'gallagher.e1', name: 'Salty Dog', kind: 'buff', dispellable: false, modifiers: [{ stat: 'effectRes', value: 0.5 }] }, { source: self });
      }
      if (ctx.eidolon >= 6) {
        api.addBuff(self, {
          id: 'gallagher.e6', name: 'Blood and Sand', kind: 'buff', dispellable: false,
          modifiers: [{ stat: 'breakEffect', value: 0.2 }, { stat: 'breakEfficiency', value: 0.2 }],
        }, { source: self });
      }
      if (ctx.techniqueUsed) {
        besotAll(ctx, ctx.param('technique', 'turns'));
        for (const e of api.enemies(self)) {
          api.dealDamage({ source: self, target: e, label: 'Gallagher Artisan Elixir', tags: ['technique'], element: 'fire', scaling: 'atk', multiplier: ctx.param('technique', 'dmg'), toughness: openingToughness(ctx) });
        }
      }
    });

    // Talent: the attacker heals for every Besotted enemy it attacked. A6: Nectar Blitz heals the teammates too.
    // A memosprite heals itself; in a joint attack each half heals its own unit (lee 2026-12-22).
    ctx.on('afterAttack', ({ unit, slot, hits }) => {
      if (!isAlly(unit) || !isTeamUnit(unit) || !self.alive) return;
      const amount = ctx.param('talent', 'heal');
      for (const { attacker, enemies } of attackHalves(unit, hits)) {
        for (let i = enemies.filter(isBesotted).length; i > 0; i--) {
          api.heal(self, attacker, amount, 'Gallagher Tipsy Tussle');
          if (ctx.traces.a6 && unit.id === self.id && slot === 'enhancedBasic') {
            for (const u of api.allies(self)) if (isTeamUnit(u) && u.id !== self.id) api.heal(self, u, amount, 'Gallagher Bottoms Up');
          }
        }
      }
    });
  },

  policy: {
    chooseAction(ctx) {
      if (ctx.self.data[NECTAR]) return { slot: 'enhancedBasic', target: autoTargetEnemy(ctx) };
      const low = lowestHpAlly(ctx);
      if (ctx.api.sp > 0 && hpPct(ctx, low) <= 0.5) return { slot: 'skill', target: low };
      return { slot: 'basic', target: autoTargetEnemy(ctx) };
    },
    wantsUlt: () => true,
  },
};
