/**
 * Gepard — 5★ Preservation, Ice. Archetype: team shielder with a Freeze Skill. Standard banner, 1.0.
 *
 * Shows: a team Shield scaled on DEF (buff flag 'shield', amount in data.shield), a Freeze from a kit
 * (debuff flagged 'skipTurn', Ice Additional DMG when the frozen turn starts), ATK converted from DEF
 * and refreshed at the start of each turn (a snapshot buff), and an aura for the whole team (E4).
 */
import { basic, flat, skill, table } from '../../core/scaling';
import type { CharacterKit, KitContext, UnitState } from '../../core/types';
import { applyDebuff, autoTargetEnemy, multiHit } from '../runtime';

const FREEZE = 'gepard.freeze';
const SHIELD = 'gepard.shield';

/** Shield amount: pct x Gepard's DEF + flat, times (1 + his Shield bonus). */
function shieldAmount(ctx: KitContext, pct: number, flatAmount: number): number {
  return (pct * ctx.api.total(ctx.self, 'def') + flatAmount) * (1 + ctx.api.getStat(ctx.self, 'shieldBoost'));
}

function shieldTeam(ctx: KitContext, pct: number, flatAmount: number, turns: number, id: string, name: string): void {
  const amount = shieldAmount(ctx, pct, flatAmount);
  for (const u of ctx.api.allies(ctx.self)) {
    ctx.api.addBuff(u, { id, name, kind: 'buff', duration: turns, flags: ['shield'] }, { source: ctx.self, data: { shield: amount } });
  }
}

/** A6 Grit: ATK + 35% of his current DEF, as a snapshot refreshed at the start of each of his turns. */
function refreshGrit(ctx: KitContext): void {
  const value = 0.35 * ctx.api.total(ctx.self, 'def');
  ctx.api.addBuff(ctx.self, { id: 'gepard.a6', name: 'Grit', kind: 'buff', dispellable: false }, {
    source: ctx.self, modifiers: [{ stat: 'atkFlat', value }],
  });
}

export const gepard: CharacterKit = {
  id: 'gepard',
  name: 'Gepard',
  rarity: 5,
  signatureLightCone: 'moment-of-victory',
  path: 'preservation',
  element: 'ice',
  meta: {
    gameVersion: '4.7',
    releasedIn: '1.0',
    status: 'live',
    sources: ['https://hsr.nanoka.cc/character/1104', 'https://honkai-star-rail.fandom.com/wiki/Gepard'],
    notes: [
      'Confirmed by lee 2026-12-19: his Skill Freeze skips the enemy\'s next turn, then the enemy is advanced 50% (every Freeze thaws like a Break Freeze).',
      'Checked on nanoka.cc (4.7 live and 4.7.55 beta): no rework ("enhanced") version, same numbers in both. Every ability level 1-15, Lv80 base stats, traces and eidolons.',
      'Allies are never downed here (HP stops at 1, lee 2026-12-17), so his Talent (revive at 50% HP), A4 (Energy refill on revive) and E6 never trigger.',
      'Base-chance debuffs are rolled against Effect Hit Rate and Effect RES with the seeded RNG (lee, 2026-12-17).',
      'Confirmed by lee 2026-12-19: A2 Integrity ("higher chance to be attacked", hidden value 3 on nanoka) is +300% aggro (tauntPct +3), on the same scale as March 7th\'s Skill taunt.',
      'Confirmed by lee 2026-12-19: E2 SPD -20% is applied when his Freeze ends at the frozen enemy\'s turn end, and lasts that enemy\'s next turn.',
      'Confirmed by lee 2026-12-19: Default policy: Basic ATK, Skill only when SP is 4 or more (so SP is not wasted); Ultimate as soon as it is ready.',
    ],
  },
  baseStats: { hp: 1397.088, atk: 543.312, def: 654.885, spd: 92 },
  ultResource: { key: 'energy', label: 'Energy', cost: 100, max: 100 },

  abilities: {
    basic: {
      name: 'Fist of Conviction',
      text: 'Deals Ice DMG equal to 100% of Gepard\'s ATK to one enemy.',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        multiHit(a, a.target, a.param('basic', 'dmg'), [0.5, 0.5], { toughness: 10 });
      },
    },
    skill: {
      name: 'Daunting Smite',
      text: 'Deals Ice DMG equal to 200% of Gepard\'s ATK to one enemy, with a 65% base chance to Freeze it for 1 turn (it cannot act and takes Ice Additional DMG equal to 60% of his ATK at the start of its turn).',
      tags: ['skill'],
      target: 'singleEnemy',
      energy: 30,
      toughness: { main: 20 },
      params: { dmg: skill(2.0), chance: flat(0.65), turns: flat(1), freezeDmg: skill(0.6) },
      run(a) {
        multiHit(a, a.target, a.param('skill', 'dmg'), [0.15, 0.35, 0.5], { toughness: 20 });
        if (!a.target.alive) return;
        const chance = a.param('skill', 'chance') + (a.eidolon >= 1 ? 0.35 : 0);
        applyDebuff(a, a.target, {
          id: FREEZE, name: 'Frozen (Gepard)', kind: 'debuff', duration: a.param('skill', 'turns'), flags: ['cc', 'frozen', 'freeze', 'skipTurn'],
        }, chance, { data: { dmg: a.param('skill', 'freezeDmg') } });
      },
    },
    ult: {
      name: 'Enduring Bulwark',
      text: 'Gives all allies a Shield of 45% of Gepard\'s DEF + 600 for 3 turns.',
      tags: [],
      target: 'allAllies',
      energy: 5,
      params: {
        def: table([0.3, 0.31875, 0.3375, 0.35625, 0.375, 0.39, 0.405, 0.42, 0.435, 0.45, 0.465, 0.48, 0.495, 0.51, 0.525]),
        turns: flat(3),
        flat: table([150, 240, 307.5, 375, 420, 465, 498.75, 532.5, 566.25, 600, 633.75, 667.5, 701.25, 735, 768.75]),
      },
      run(a) {
        shieldTeam(a, a.param('ult', 'def'), a.param('ult', 'flat'), a.param('ult', 'turns'), SHIELD, 'Enduring Bulwark');
      },
    },
    talent: {
      name: 'Unyielding Will',
      text: 'When struck with a killing blow, Gepard is not knocked down and restores 50% of his Max HP instead. Once per battle. (Never triggers here: allies are never downed.)',
      tags: [],
      target: 'self',
      params: { heal: skill(0.5) },
    },
    technique: {
      name: 'Comradery',
      text: 'At the start of battle, all allies get a Shield of 24% of Gepard\'s DEF + 150 for 2 turns.',
      tags: [],
      target: 'allAllies',
      params: { def: flat(0.24), turns: flat(2), flat: flat(150) },
    },
  },

  traces: {
    minor: { iceDmgBoost: 0.224, effectRes: 0.18, defPct: 0.125 },
    a2: { name: 'Integrity', text: 'Gepard is more likely to be attacked by enemies.' },
    a4: { name: 'Commander', text: 'When Unyielding Will triggers, his Energy is restored to 100%.' },
    a6: { name: 'Grit', text: 'ATK + 35% of his current DEF, refreshed at the start of each turn.' },
  },

  eidolons: {
    1: { name: 'Due Diligence', text: 'Skill base chance to Freeze +35%.' },
    2: { name: 'Lingering Cold', text: 'After an enemy Frozen by his Skill is unfrozen, its SPD -20% for 1 turn.' },
    3: { name: 'Never Surrender', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    4: { name: 'Faith Moves Mountains', text: 'While Gepard is in battle, all allies\' Effect RES +20%.' },
    5: { name: 'Cold Iron Fist', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    6: { name: 'Unyielding Resolve', text: 'When his Talent triggers, Gepard acts at once and restores 50% more Max HP. (Never triggers here.)' },
  },

  setup(ctx) {
    const { api, self } = ctx;

    ctx.on('battleStart', () => {
      if (ctx.traces.a2) {
        api.addBuff(self, { id: 'gepard.a2', name: 'Integrity', kind: 'buff', dispellable: false, modifiers: [{ stat: 'tauntPct', value: 3 }] }, { source: self });
      }
      if (ctx.traces.a6) refreshGrit(ctx);
      if (ctx.eidolon >= 4) api.addAura(self, 'gepard.e4', (u: UnitState) => u.side === self.side, [{ stat: 'effectRes', value: 0.2 }]);
      if (ctx.techniqueUsed) {
        shieldTeam(ctx, ctx.param('technique', 'def'), ctx.param('technique', 'flat'), ctx.param('technique', 'turns'), 'gepard.technique', 'Comradery');
      }
    });

    ctx.on('turnStart', ({ unit }) => {
      if (unit.id === self.id && ctx.traces.a6) refreshGrit(ctx);
      // Freeze: Ice Additional DMG at the start of the frozen enemy's turn (the engine then skips its action).
      const f = unit.buffs.find((b) => b.def.id === FREEZE && b.sourceId === self.id);
      if (f && unit.alive) {
        api.dealDamage({ source: self, target: unit, label: 'Gepard Freeze', tags: ['additional'], element: 'ice', scaling: 'atk', multiplier: f.data.dmg ?? 0 });
      }
    });

    // E2: when his Freeze wears off, SPD -20% for 1 turn.
    if (ctx.eidolon >= 2) {
      ctx.on('buffRemoved', ({ buff, reason }) => {
        if (buff.def.id !== FREEZE || buff.sourceId !== self.id || reason !== 'expired') return;
        const enemy = api.unit(buff.holderId);
        if (enemy?.alive) api.addBuff(enemy, { id: 'gepard.e2', name: 'Lingering Cold', kind: 'debuff', duration: 1, flags: ['slow'], modifiers: [{ stat: 'spdPct', value: -0.2 }] }, { source: self });
      });
    }
  },

  policy: {
    chooseAction(ctx) {
      return ctx.api.sp >= 4 ? { slot: 'skill', target: autoTargetEnemy(ctx) } : { slot: 'basic', target: autoTargetEnemy(ctx) };
    },
    wantsUlt: () => true,
  },
};
