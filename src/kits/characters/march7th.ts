/**
 * March 7th (Preservation, Ice) — 4★ shielder from 1.0. Not the Hunt / Imaginary March 7th (2.4).
 *
 * Shows: crowd control from a kit (Freeze = a debuff flagged 'skipTurn', so the engine skips the
 * enemy's turn), Additional DMG at the start of the frozen enemy's turn, and a Shield stored as a
 * buff (flag 'shield', amount in data.shield). Enemy attacks do not deal damage yet, so the Shield
 * and her Counter (Talent) do nothing in the damage numbers for now.
 */
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, UnitState } from '../../core/types';
import { autoTargetEnemy, debuffChance, hpPct, randomEnemy } from '../runtime';

const FREEZE = 'march7th.freeze';
const SHIELD = 'march7th.shield';

function freezeDef(sure: boolean): BuffDef {
  // Lasts 1 of the enemy's turns: that turn is skipped (only if the Freeze is sure to land), then
  // the Freeze ends at its turn end.
  return { id: FREEZE, name: 'Frozen (March 7th)', kind: 'debuff', duration: 1, flags: sure ? ['cc', 'frozen', 'skipTurn'] : ['cc', 'frozen'] };
}

/**
 * Freeze with a base chance. `dmg` = the Ice Additional DMG multiplier at the frozen enemy's turn
 * start. Chance effects are averaged (rule from lee): with a real chance p below 100%, nobody can
 * half-skip a turn, so the enemy is instead delayed by p of a full turn (the average time a skipped
 * turn costs) and takes p x the Freeze DMG. Returns that chance p.
 */
function tryFreeze(ctx: KitContext, target: UnitState, baseChance: number, dmg: number): number {
  if (!target.alive) return 0;
  const existing = ctx.api.getBuff(target, FREEZE);
  if (existing && (existing.data.potency ?? 1) >= 1) return 0; // already surely frozen
  const p = Math.min(1, Math.max(0, debuffChance(ctx, target, baseChance)));
  if (p <= 0) return 0;
  const oldP = existing?.data.potency ?? 0;
  const newP = 1 - (1 - oldP) * (1 - p);
  ctx.api.removeBuff(target, FREEZE);
  ctx.api.addBuff(target, freezeDef(newP >= 1), { source: ctx.self, data: { dmg, potency: newP } });
  if (newP < 1) ctx.api.delayAction(target, newP - oldP, ctx.self);
  return p;
}

/** Shield value: 57% of her DEF + 760 (A4 adds 1 turn). */
function shieldAmount(ctx: KitContext, pct: number, flatAmount: number): number {
  return (pct * ctx.api.total(ctx.self, 'def') + flatAmount) * (1 + ctx.api.getStat(ctx.self, 'shieldBoost'));
}

function giveShield(ctx: KitContext, target: UnitState, amount: number, turns: number, id = SHIELD, name = 'The Power of Cuteness'): void {
  ctx.api.addBuff(target, { id, name, kind: 'buff', duration: turns, flags: ['shield'] }, { source: ctx.self, data: { shield: amount } });
}

export const march7th: CharacterKit = {
  id: 'march7th',
  name: 'March 7th',
  rarity: 4,
  path: 'preservation',
  element: 'ice',
  meta: {
    gameVersion: '4.7',
    status: 'live',
    sources: ['https://hsr.nanoka.cc/character/1001', 'https://honkai-star-rail.fandom.com/wiki/March_7th'],
    notes: [
      'Checked on nanoka.cc (4.7 live and 4.7.55 beta): no rework, every ability level 1-15, Lv80 base stats, traces and eidolons.',
      'Not modelled until enemies deal damage: Shield absorbing DMG, the Skill\'s taunt, her Talent Counter, E4 and E6 healing.',
    ],
    guesses: [
      'Freeze from her kit skips the enemy\'s turn with no Action Advance afterwards (only Break Freeze advances 50%).',
      'Chance effects are averaged (lee, 2026-12-17). A Freeze with a real chance p below 100% delays the enemy by p of a turn and deals p x the Freeze DMG instead of skipping the turn; at 100% it really skips it.',
      'The frozen enemy takes the Ice Additional DMG at the start of its turn, right before the skipped action.',
      'Default policy: Skill (Shield) the ally with the lowest HP % when no ally has her Skill Shield, otherwise Basic ATK.',
    ],
  },
  baseStats: { hp: 1058.4, atk: 511.56, def: 573.3, spd: 101 },
  ultResource: { key: 'energy', label: 'Energy', cost: 120, max: 120 },

  abilities: {
    basic: {
      name: 'Frigid Cold Arrow',
      text: 'Deals Ice DMG equal to 100% of March 7th\'s ATK to one enemy.',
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
      name: 'The Power of Cuteness',
      text: 'Gives one ally a Shield of 57% of March 7th\'s DEF + 760 for 3 turns (A4: 4). If their HP is 30% or more, enemies are much more likely to attack them.',
      tags: [],
      target: 'singleAlly',
      energy: 30,
      params: {
        def: table([0.38, 0.40375, 0.4275, 0.45125, 0.475, 0.494, 0.513, 0.532, 0.551, 0.57, 0.589, 0.608, 0.627, 0.646, 0.665]),
        turns: flat(3),
        flat: table([190, 304, 389.5, 475, 532, 589, 631.75, 674.5, 717.25, 760, 802.75, 845.5, 888.25, 931, 973.75]),
      },
      run(a) {
        if (a.traces.a2) a.api.dispel(a.target, 'debuff', 1);
        const turns = a.param('skill', 'turns') + (a.traces.a4 ? 1 : 0);
        giveShield(a, a.target, shieldAmount(a, a.param('skill', 'def'), a.param('skill', 'flat')), turns);
      },
    },
    ult: {
      name: 'Glacial Cascade',
      text:
        'Deals Ice DMG equal to 150% of March 7th\'s ATK to all enemies, each with a 50% base chance (A6: 65%) to be Frozen for 1 turn: ' +
        'it cannot act and takes Ice Additional DMG equal to 60% of her ATK at the start of its turn.',
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: { dmg: ult(1.5), chance: flat(0.5), turns: flat(1), freezeDmg: skill(0.6) },
      run(a) {
        const chance = a.param('ult', 'chance') + (a.traces.a6 ? 0.15 : 0);
        for (const e of a.api.enemies(a.self)) {
          a.hit(e, a.param('ult', 'dmg'), { toughness: 20 });
          if (!e.alive) continue;
          const p = tryFreeze(a, e, chance, a.param('ult', 'freezeDmg'));
          if (a.eidolon >= 1 && p > 0) a.api.gainEnergy(a.self, 6 * p);
        }
      },
    },
    talent: {
      name: 'Girl Power',
      text: 'After a Shielded ally is attacked, March 7th Counters for Ice DMG equal to 100% of her ATK. Twice per turn. (Not simulated yet: enemies do not attack.)',
      tags: ['counter'],
      target: 'singleEnemy',
      toughness: { main: 10 },
      params: { dmg: skill(1.0), times: flat(2) },
    },
    technique: {
      name: 'Freezing Beauty',
      text: 'At the start of battle, 100% base chance to Freeze a random enemy for 1 turn (Ice Additional DMG equal to 50% of her ATK at its turn start).',
      tags: ['technique'],
      target: 'singleEnemy',
      params: { chance: flat(1), turns: flat(1), dmg: flat(0.5) },
    },
  },

  traces: {
    minor: { iceDmgBoost: 0.224, defPct: 0.225, effectRes: 0.1 },
    a2: { name: 'Purify', text: 'Skill dispels 1 debuff from the ally.' },
    a4: { name: 'Reinforce', text: 'Skill Shield lasts 1 more turn.' },
    a6: { name: 'Ice Spell', text: 'Ultimate base chance to Freeze +15%.' },
  },

  eidolons: {
    1: { name: 'Memory of You', text: 'Each enemy her Ultimate Freezes gives her 6 Energy.' },
    2: { name: 'Memory of It', text: 'At the start of battle, the ally with the lowest HP % gets a Shield of 24% of her DEF + 320 for 3 turns.' },
    3: { name: 'Memory of Everything', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    4: { name: 'Never Forfeit Again', text: 'Counter can trigger 1 more time per turn and deals extra DMG equal to 30% of her DEF.' },
    5: { name: 'Never Forget Again', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    6: { name: 'Just Like This, Always...', text: 'Allies with her Skill Shield restore 4% Max HP + 106 at the start of each turn.' },
  },

  setup(ctx) {
    const { api, self } = ctx;

    ctx.on('battleStart', () => {
      if (ctx.eidolon >= 2) {
        const low = api.allies(self).reduce((b, u) => (hpPct(ctx, u) < hpPct(ctx, b) ? u : b), self);
        giveShield(ctx, low, shieldAmount(ctx, 0.24, 320), 3, 'march7th.e2', 'Memory of It');
      }
      if (ctx.techniqueUsed) {
        const t = randomEnemy(ctx);
        if (t) tryFreeze(ctx, t, ctx.param('technique', 'chance'), ctx.param('technique', 'dmg'));
      }
    });

    // Freeze: Ice Additional DMG at the start of the frozen enemy's turn (the engine then skips its action).
    ctx.on('turnStart', ({ unit }) => {
      const f = unit.buffs.find((b) => b.def.id === FREEZE && b.sourceId === self.id);
      if (!f || !unit.alive) return;
      api.dealDamage({
        source: self, target: unit, label: 'March 7th Freeze', tags: ['additional'], element: 'ice',
        scaling: 'atk', multiplier: (f.data.dmg ?? 0) * (f.data.potency ?? 1),
      });
    });

    // E6: Skill Shield holders heal at the start of their turn.
    if (ctx.eidolon >= 6) {
      ctx.on('turnStart', ({ unit }) => {
        if (unit.side !== self.side || !unit.buffs.some((b) => b.def.id === SHIELD && b.sourceId === self.id)) return;
        api.heal(self, unit, 0.04 * api.maxHp(unit) + 106, 'March 7th E6');
      });
    }
  },

  policy: {
    chooseAction(ctx) {
      const allies = ctx.api.allies(ctx.self);
      const shielded = allies.some((u) => u.buffs.some((b) => b.def.id === SHIELD && b.sourceId === ctx.self.id));
      if (ctx.api.sp > 0 && !shielded) {
        const target = allies.reduce((b, u) => (hpPct(ctx, u) < hpPct(ctx, b) ? u : b), ctx.self);
        return { slot: 'skill', target };
      }
      return { slot: 'basic', target: autoTargetEnemy(ctx) };
    },
    wantsUlt: () => true,
  },
};
