/**
 * Misha — 4★ Destruction, Ice. Archetype: Skill Point-fed bouncing Ultimate with Freeze. 2.0.
 *
 * Shows: an Ultimate whose number of hits is a counter that the whole team fills by spending
 * Skill Points (the spChanged event), a bounce that first hits the chosen enemy then random ones,
 * and a Freeze rolled just BEFORE each hit (so the frozen hit already gets "vs Frozen" bonuses).
 */
import { basic, flat, skill, ult } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, UnitState } from '../../core/types';
import { duringOwnAction } from '../helpers';
import { applyDebuff, autoTargetEnemy, isFrozen, randomEnemy } from '../runtime';

const FREEZE = 'misha.freeze';
const DEF_DOWN = 'misha.e2';
/** self.data keys: hits added to the next Ultimate, E6 Skill Point refund ready. */
const BONUS = 'mishaBonusHits';
const E6_SP = 'mishaE6Sp';
const E6_DMG = 'misha.e6';

/** Frozen 1 turn (the turn is skipped); Ice Additional DMG at the start of that turn. */
function freezeDef(): BuffDef {
  return { id: FREEZE, name: 'Frozen (Misha)', kind: 'debuff', duration: 1, flags: ['cc', 'frozen', 'freeze', 'skipTurn'] };
}

const bonusHits = (self: UnitState) => Number(self.data[BONUS] ?? 0);

/** Hits for the next Ultimate: 3 by default, up to 10 (E1 adds more on top for that Ultimate). */
export function mishaUltHits(ctx: KitContext): number {
  const base = ctx.param('ult', 'hits');
  return Math.min(ctx.param('ult', 'maxHits'), base + bonusHits(ctx.self));
}

function addHits(ctx: KitContext, n: number): void {
  const max = ctx.param('ult', 'maxHits') - ctx.param('ult', 'hits');
  ctx.self.data[BONUS] = Math.min(max, bonusHits(ctx.self) + n);
}

export const misha: CharacterKit = {
  id: 'misha',
  name: 'Misha',
  rarity: 4,
  path: 'destruction',
  element: 'ice',
  meta: {
    gameVersion: '4.7',
    releasedIn: '2.0',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1312',
      'https://static.nanoka.cc/hsr/4.7/en/character/1312.json',
      'https://honkai-star-rail.fandom.com/wiki/Misha',
      'https://honkai-star-rail.fandom.com/wiki/G%E2%80%94Gonna_Be_Late!',
    ],
    notes: [
      'Confirmed by lee 2026-12-19: his Freeze skips the enemy\'s turn, then the enemy is advanced 50% (every Freeze thaws like a Break Freeze); the frozen enemy takes Ice Additional DMG equal to 30% of his ATK at the start of that turn.',
      'No rework and no EX Eidolon (nanoka 4.7 live = 4.7.55 beta).',
      'Every Skill Point any ally spends adds 1 hit to his next Ultimate and gives him 2 Energy, his own Skill included, so his Skill adds 2 hits in total.',
      'Confirmed by lee 2026-12-19: E6 DMG +30% "until the end of the turn": cast off-turn it ends right after the Ultimate; cast during his own turn (before acting) it lasts until that turn ends, so his Skill/Basic ATK gets it too. (A4\'s +60% Effect Hit Rate always ends right after the Ultimate\'s action.)',
      'Confirmed by lee 2026-12-18: E1\'s extra hits (1 per enemy, up to 5) go on top of the 10-hit limit, up to 15 in total.',
      'Toughness (wiki): Basic 10, Skill 20 main / 10 adjacent, Ultimate 10 on the first hit and 5 on each later hit.',
      'Confirmed by lee 2026-12-19: The Freeze roll and E2\'s DEF reduction roll come just before each hit; a hit on an enemy that is already Frozen rolls again and refreshes it.',
      'Confirmed by lee 2026-12-19: The Talent Energy (2 per Skill Point) is boosted by Energy Regeneration Rate.',
      'Confirmed by lee 2026-12-19: Default policy: Skill when there is a Skill Point, else Basic ATK. Ultimate whenever it is ready (it does not wait for more hits).',
      'Confirmed by lee 2026-12-22: E6 in this simulator: Ultimates are pressed between turns, so one played right before his turn starts counts as off-turn (the +30% ends with the Ultimate). The in-turn case only happens if he gets his Ultimate during his own turn.',
    ],
  },
  baseStats: { hp: 1270.08, atk: 599.76, def: 396.9, spd: 96 },
  ultResource: { key: 'energy', label: 'Energy', cost: 100, max: 100 },

  abilities: {
    basic: {
      name: 'E—Excuse Me, Please!',
      text: "Deals Ice DMG equal to 100% of Misha's ATK to one designated enemy.",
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
      name: 'R—Room Service!',
      text: "His next Ultimate gets 1 more hit. Deals Ice DMG equal to 200% of Misha's ATK to one designated enemy and 80% to adjacent enemies.",
      tags: ['skill'],
      target: 'blast',
      energy: 30,
      toughness: { main: 20, adjacent: 10 },
      params: { dmg: skill(2), adj: skill(0.8), hits: flat(1) },
      run(a) {
        addHits(a, a.param('skill', 'hits'));
        const adj = a.api.adjacent(a.target);
        a.hit(a.target, a.param('skill', 'dmg'), { toughness: 20 });
        for (const t of adj) a.hit(t, a.param('skill', 'adj'), { toughness: 10 });
        if (a.eidolon >= 6 && a.self.data[E6_SP]) {
          a.self.data[E6_SP] = false;
          a.api.gainSP(1, a.self);
        }
      },
    },
    ult: {
      name: 'G—Gonna Be Late!',
      text:
        "Has 3 hits by default (up to 10). The first hit deals Ice DMG equal to 60% of Misha's ATK to the chosen enemy, every other hit 60% to a random enemy. " +
        'Just before each hit, 20% base chance to Freeze the target for 1 turn (Ice Additional DMG equal to 30% of his ATK at the start of its turn). The hit count then resets.',
      tags: ['ult'],
      target: 'bounce',
      energy: 5,
      toughness: { main: 10 },
      params: { hits: flat(3), dmg: ult(0.6), freeze: ult(0.2), freezeDmg: ult(0.3), maxHits: flat(10) },
      run(a) {
        const { api, self } = a;
        let hits = mishaUltHits(a);
        if (a.eidolon >= 1) hits += Math.min(5, api.enemies(self).length);
        self.data[BONUS] = 0;
        const mult = a.param('ult', 'dmg') + (a.eidolon >= 4 ? 0.06 : 0);
        // E6: DMG +30% until the end of the turn. Cast off-turn it ends with this action; cast during his
        // own turn it lasts until that turn ends, boosting his Skill/Basic ATK too (lee 2026-12-19).
        if (a.eidolon >= 6) api.addBuff(self, { id: E6_DMG, name: 'Estrangement of Dream', kind: 'buff', dispellable: false, modifiers: [{ stat: 'dmgBoost', value: 0.3 }] }, { source: self });
        for (let i = 0; i < hits; i++) {
          const t = i === 0 && a.target.alive ? a.target : randomEnemy(a);
          if (!t) break;
          const chance = a.param('ult', 'freeze') + (i === 0 && a.traces.a2 ? 0.8 : 0);
          applyDebuff(a, t, freezeDef(), chance, { data: { dmg: a.param('ult', 'freezeDmg') } });
          if (a.eidolon >= 2) {
            applyDebuff(a, t, { id: DEF_DOWN, name: 'Yearning of Youth', kind: 'debuff', duration: 3, modifiers: [{ stat: 'defReduction', value: 0.16 }] }, 0.24);
          }
          a.hit(t, mult, { toughness: i === 0 ? 10 : 5 });
        }
        if (a.eidolon >= 6) self.data[E6_SP] = true;
      },
    },
    talent: {
      name: 'Horological Escapement',
      text: 'For every Skill Point allies spend, his next Ultimate gets 1 more hit and Misha regenerates 2 Energy.',
      tags: [],
      target: 'none',
      params: { energy: skill(2), hits: flat(1) },
    },
    technique: {
      name: 'Wait, You Are So Beautiful!',
      text: 'Entering battle against enemies caught in its dimension gives his next Ultimate 2 more hits.',
      tags: [],
      target: 'none',
      params: { hits: flat(2) },
    },
  },

  traces: {
    minor: { iceDmgBoost: 0.224, defPct: 0.225, critRate: 0.067 },
    a2: { name: 'Release', text: "The Ultimate's first hit has +80% base chance to Freeze." },
    a4: { name: 'Interlock', text: 'Effect Hit Rate +60% while using his Ultimate.' },
    a6: { name: 'Transmission', text: 'CRIT DMG +30% against Frozen enemies.' },
  },

  eidolons: {
    1: { name: 'Whimsicality of Fancy', text: 'When using his Ultimate, 1 more hit for every enemy on the field, up to 5.' },
    2: { name: 'Yearning of Youth', text: 'Before each Ultimate hit, 24% base chance to lower the target\'s DEF by 16% for 3 turns.' },
    3: { name: 'Vestige of Happiness', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    4: { name: 'Visage of Kinship', text: 'Each Ultimate hit\'s multiplier +6%.' },
    5: { name: 'Genesis of First Love', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    6: { name: 'Estrangement of Dream', text: 'His Ultimate deals 30% more DMG, and his next Skill recovers 1 Skill Point.' },
  },

  setup(ctx) {
    const { api, self } = ctx;

    if (ctx.techniqueUsed) addHits(ctx, ctx.param('technique', 'hits'));

    // E6 DMG buff: gone at the end of his turn, or right after the Ultimate when it was cast off-turn.
    if (ctx.eidolon >= 6) {
      ctx.on('turnStart', ({ unit }) => {
        if (unit.id === self.id) self.data.mishaInTurn = true;
      });
      ctx.on('turnEnd', ({ unit }) => {
        if (unit.id !== self.id) return;
        self.data.mishaInTurn = false;
        api.removeBuff(self, E6_DMG);
      });
      ctx.on('afterAction', ({ unit, kind }) => {
        if (unit.id === self.id && kind === 'ult' && !self.data.mishaInTurn) api.removeBuff(self, E6_DMG);
      });
    }

    // Talent: every Skill Point an ally spends.
    ctx.on('spChanged', ({ delta, by }) => {
      if (delta >= 0 || !by || by.side !== self.side) return;
      const n = -delta;
      addHits(ctx, n * ctx.param('talent', 'hits'));
      api.gainEnergy(self, n * ctx.param('talent', 'energy'));
    });

    // A4: Effect Hit Rate +60% during the Ultimate.
    if (ctx.traces.a4) duringOwnAction(ctx, ['ult'], { id: 'misha.a4', name: 'Interlock', kind: 'buff', modifiers: [{ stat: 'effectHitRate', value: 0.6 }] });

    // A6: CRIT DMG +30% vs Frozen enemies (Break Freeze included).
    if (ctx.traces.a6) {
      api.addAura(self, 'misha.a6', (u) => u.id === self.id, [{ stat: 'critDmg', value: 0.3, when: { custom: (q) => !!q.hit && isFrozen(q.hit.target) } }]);
    }

    // His Freeze: Ice Additional DMG at the start of the frozen enemy's turn (the engine then skips it).
    ctx.on('turnStart', ({ unit }) => {
      const f = unit.buffs.find((b) => b.def.id === FREEZE && b.sourceId === self.id);
      if (!f || !unit.alive) return;
      api.dealDamage({ source: self, target: unit, label: 'Misha Freeze', tags: ['additional'], element: 'ice', scaling: 'atk', multiplier: f.data.dmg ?? 0 });
    });
  },

  policy: {
    chooseAction: (ctx) => (ctx.api.sp > 0 ? { slot: 'skill' } : { slot: 'basic', target: autoTargetEnemy(ctx) }),
    wantsUlt: () => true,
  },
};
