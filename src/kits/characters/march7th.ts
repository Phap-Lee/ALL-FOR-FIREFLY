/**
 * March 7th (Preservation, Ice) — 4★ shielder from 1.0. Not the Hunt / Imaginary March 7th (2.4).
 *
 * Shows: crowd control from a kit (Freeze = a debuff flagged 'skipTurn', so the engine skips the
 * enemy's turn), Additional DMG at the start of the frozen enemy's turn, and a Shield stored as a
 * buff (flag 'shield', amount in data.shield, which the engine drains when enemies hit), a taunt
 * stored as a live tauntPct modifier, and a Counter: a Follow-Up ATK queued from the `attacked` event.
 */
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, StatModifier, UnitState } from '../../core/types';
import { canBeSelected } from '../helpers';
import { applyDebuff, autoTargetEnemy, hpPct, openingHit, randomEnemy, splitHits } from '../runtime';

const FREEZE = 'march7th.freeze';
const SHIELD = 'march7th.shield';

function freezeDef(): BuffDef {
  // Lasts 1 of the enemy's turns: that turn is skipped, then the Freeze ends at its turn end.
  return { id: FREEZE, name: 'Frozen (March 7th)', kind: 'debuff', duration: 1, flags: ['cc', 'frozen', 'skipTurn'] };
}

/**
 * Freeze with a base chance, rolled against Effect Hit Rate and Effect RES (rule from lee).
 * `dmg` = the Ice Additional DMG multiplier at the frozen enemy's turn start. True if it landed.
 */
function tryFreeze(ctx: KitContext, target: UnitState, baseChance: number, dmg: number): boolean {
  return !!applyDebuff(ctx, target, freezeDef(), baseChance, { data: { dmg } });
}

/** Shield value: 57% of her DEF + 760 (A4 adds 1 turn). */
function shieldAmount(ctx: KitContext, pct: number, flatAmount: number): number {
  return (pct * ctx.api.total(ctx.self, 'def') + flatAmount) * (1 + ctx.api.getStat(ctx.self, 'shieldBoost'));
}

function giveShield(
  ctx: KitContext, target: UnitState, amount: number, turns: number,
  id = SHIELD, name = 'The Power of Cuteness', modifiers: StatModifier[] = [],
): void {
  ctx.api.addBuff(target, { id, name, kind: 'buff', duration: turns, flags: ['shield'], modifiers }, { source: ctx.self, data: { shield: amount } });
}

/**
 * Skill taunt: while the holder has 30% HP or more, +500% aggro (tauntPct 5). Enemies pick their
 * target with weight Path aggro x (1 + tauntPct), so a Shielded Hunt ally (aggro 75) goes from
 * 75 to 450. Read live, so dropping under 30% HP turns it off.
 */
function tauntModifier(threshold: number, aggro: number): StatModifier {
  return { stat: 'tauntPct', value: (q) => (q.api.maxHp(q.holder) > 0 && q.holder.hp / q.api.maxHp(q.holder) >= threshold ? aggro : 0) };
}

/** Counter: Ice DMG of her ATK x Talent multiplier (E4: + 30% of her DEF), 10 Toughness, 10 Energy. */
function counter(ctx: KitContext, attacker: UnitState): void {
  if (!attacker.alive || !ctx.self.alive) return;
  const flatDef = ctx.eidolon >= 4 ? 0.3 * ctx.api.total(ctx.self, 'def') : 0;
  ctx.api.dealDamage({
    source: ctx.self, target: attacker, label: 'March 7th Counter', slot: 'talent', tags: ['followUp', 'counter', 'talent'],
    element: 'ice', scaling: 'atk', multiplier: ctx.param('talent', 'dmg'), flat: flatDef, toughness: 10,
  });
  ctx.api.gainEnergy(ctx.self, 10);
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
      'Confirmed by lee 2026-12-19: default policy is Skill (Shield) on the ally with the lowest HP % when no ally has her Skill Shield, otherwise Basic ATK; Ultimate as soon as it is ready.',
      'Confirmed by lee 2026-12-19: an AoE that hits more than one Shielded ally triggers only 1 Counter (one per enemy attack). The Counter limit (2, E4: 3) resets at the start of March 7th\'s own real turn.',
      'Confirmed by lee 2026-12-19: her Freeze skips the enemy\'s turn, then the enemy is advanced 50% (every Freeze thaws like a Break Freeze).',
      'Checked on nanoka.cc (4.7 live and 4.7.55 beta): no rework, every ability level 1-15, Lv80 base stats, traces and eidolons.',
      'Enemy hits drain her Shield before HP. Shields do not add up: each one loses the full hit and only the biggest one reduces it (lee 2026-12-22). The Skill taunt is +500% aggro on the holder while at 30% HP or more (nanoka param 5).',
      'Counter: after any Shielded ally (any Shield, not only hers) is attacked, she Counters the attacker. It is a Follow-Up ATK (game text), joins the action queue and plays right after the enemy\'s attack.',
      'Confirmed by lee 2026-12-19: Base-chance debuffs are rolled against Effect Hit Rate and Effect RES with the seeded RNG (lee, 2026-12-17): a Freeze either lands (turn skipped) or it does not.',
      'Confirmed by lee 2026-12-19: The frozen enemy takes the Ice Additional DMG at the start of its turn, right before the skipped action.',
      'Confirmed by lee 2026-12-19: Counter gives 10 Energy (nanoka sp_base) and deals 10 Toughness to the attacker.',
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
        threshold: flat(0.3),
        aggro: flat(5),
      },
      run(a) {
        if (a.traces.a2) a.api.dispel(a.target, 'debuff', 1);
        const turns = a.param('skill', 'turns') + (a.traces.a4 ? 1 : 0);
        giveShield(a, a.target, shieldAmount(a, a.param('skill', 'def'), a.param('skill', 'flat')), turns, SHIELD, 'The Power of Cuteness',
          [tauntModifier(a.param('skill', 'threshold'), a.param('skill', 'aggro'))]);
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
        const foes = a.api.enemies(a.self);
        splitHits(foes.map((target) => ({ target, multiplier: a.param('ult', 'dmg'), toughness: 20, split: [0.25, 0.25, 0.25, 0.25] })), a.hit);
        for (const e of foes) {
          if (e.alive && tryFreeze(a, e, chance, a.param('ult', 'freezeDmg')) && a.eidolon >= 1) a.api.gainEnergy(a.self, 6);
        }
      },
    },
    talent: {
      name: 'Girl Power',
      text: 'After a Shielded ally is attacked by an enemy, March 7th immediately Counters, dealing Ice DMG equal to 100% of her ATK. Twice per turn. Counter is a Follow-Up ATK.',
      tags: ['counter', 'followUp'],
      energy: 10,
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

  attackTechnique: true,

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
        const low = api.allies(self).filter(canBeSelected).reduce((b, u) => (hpPct(ctx, u) < hpPct(ctx, b) ? u : b), self);
        giveShield(ctx, low, shieldAmount(ctx, 0.24, 320), 3, 'march7th.e2', 'Memory of It');
      }
      if (ctx.techniqueUsed) {
        openingHit(ctx);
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
        scaling: 'atk', multiplier: f.data.dmg ?? 0,
      });
    });

    // Talent: Counter after a Shielded ally is attacked. Uses reset at the start of her own real turn.
    // The hit that triggers the Counter can break the Shield, so "Shielded" is read when the enemy's
    // turn starts (nothing gives Shields between that and the attack).
    const hasShield = (u: UnitState) => u.buffs.some((b) => b.def.flags?.includes('shield'));
    let shieldedAtEnemyTurn = new Set<string>();
    const snapshot = ({ unit }: { unit: UnitState }) => {
      if (unit.side !== self.side) shieldedAtEnemyTurn = new Set(api.allies(self).filter(hasShield).map((u) => u.id));
    };
    ctx.on('turnStart', snapshot);
    ctx.on('extraTurnStart', snapshot);
    ctx.on('turnStart', ({ unit }) => {
      if (unit.id === self.id) self.data.countersUsed = 0;
    });
    ctx.on('attacked', ({ attacker, target }) => {
      if (!self.alive || target.side !== self.side || attacker.side === self.side) return;
      if (!hasShield(target) && !shieldedAtEnemyTurn.has(target.id)) return;
      // One Counter per enemy attack: an AoE that hits several Shielded allies triggers it once
      // (lee 2026-12-19). The flag clears when the queued Counter plays.
      const pendingKey = `counterPending:${attacker.id}`;
      if (self.data[pendingKey]) return;
      const used = Number(self.data.countersUsed ?? 0);
      const limit = ctx.param('talent', 'times') + (ctx.eidolon >= 4 ? 1 : 0);
      if (used >= limit) return;
      self.data.countersUsed = used + 1;
      self.data[pendingKey] = true;
      api.queueFollowUp(self, {
        label: 'March 7th Counter',
        tags: ['followUp', 'counter'],
        run: () => {
          self.data[pendingKey] = false;
          counter(ctx, attacker);
        },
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
      const allies = ctx.api.allies(ctx.self).filter(canBeSelected);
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
