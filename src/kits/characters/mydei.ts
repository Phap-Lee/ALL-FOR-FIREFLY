/**
 * Mydei — 5★ Destruction, Imaginary. Archetype: HP-scaling self-damage attacker. Losing HP fills "Charge";
 * at 100 Charge he enters "Vendetta" (bigger Max HP, DEF 0) and then auto-casts "Kingslayer Be King" every
 * turn, and at 150 Charge he takes an extra turn for "Godslayer Be God". None of his abilities cost Skill
 * Points (wiki). 3.1. No rework and no EX Eidolon (nanoka 4.7 live = 4.7.55 beta).
 *
 * Shows:
 *  - A resource fed by every HP loss (`hpReduced`: enemy hits, HP costs, Fu Xuan's distributed DMG).
 *  - A state that forces his action (the policy returns the Enhanced Skill) and sets DEF to 0 (buff flag
 *    'zeroDef', 3.1 engine addition) with a Max HP bonus that is "50% of the current Max HP" (guarded read).
 *  - One ability slot that plays two abilities: Kingslayer on his turns, Godslayer in his extra turn
 *    (AbilityDef.displayName names the one used on the timeline).
 *  - A "killing blow" reaction (`attacked.wouldKill`, 3.1): HP never drops below 1 in the sim, so the engine
 *    flags hits that would have downed him.
 *  - Taunt: a debuff flagged 'taunt' makes enemies attack him.
 */
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, RotationPolicy, UnitState } from '../../core/types';
import { ZERO_DEF_FLAG } from '../../core/types';
import { odeScale, onOde } from '../odes';

export const VENDETTA = 'mydei.vendetta';
export const TAUNT = 'mydei.taunt';
export const A6_BUFF = 'mydei.bloodiedChiton';
/** self.data keys. */
export const CHARGE = 'mydeiCharge';
const GODSLAYER_PENDING = 'mydeiGodslayerPending';
const GODSLAYER_NOW = 'mydeiGodslayerNow';
/** What his queued extra turns are for, in order: a Godslayer paid with Charge, or a free one from Ode to Strife (Cyrene, 3.7). */
const GODSLAYER_QUEUE = 'mydeiGodslayerQueue';
/** The Godslayer running now is the free one. */
const GODSLAYER_FREE = 'mydeiGodslayerFree';
const ULT_TARGET = 'mydeiUltTarget';
const A2_LEFT = 'mydeiA2Left';
const A6_RATIO = 'mydeiChargeRatio';
const E2_TALLY = 'mydeiE2Tally';
const MAX_CHARGE = 200;

export const inVendetta = (u: UnitState): boolean => u.buffs.some((b) => b.def.id === VENDETTA);
export const charge = (u: UnitState): number => Number(u.data[CHARGE] ?? 0);
const godslayerNow = (u: UnitState): boolean => !!u.data[GODSLAYER_NOW];
const godslayerCost = (ctx: KitContext): number => (ctx.eidolon >= 6 ? 100 : ctx.param('talent', 'godslayerCharge'));

/** Godslayer's target: the latest Ultimate target if it is still alive. */
function ultTarget(ctx: KitContext): UnitState | undefined {
  const id = ctx.self.data[ULT_TARGET] as string | undefined;
  const u = id ? ctx.api.unit(id) : undefined;
  return u && u.alive ? u : undefined;
}

/**
 * Skill outside Vendetta (it costs no Skill Point), the automatic Kingslayer in Vendetta, Godslayer in its
 * extra turn. Ultimate whenever ready.
 */
const mydeiPolicy: RotationPolicy = {
  chooseAction(ctx) {
    if (godslayerNow(ctx.self)) return { slot: 'enhancedSkill', target: ultTarget(ctx) };
    if (inVendetta(ctx.self)) return { slot: 'enhancedSkill' };
    return { slot: 'skill' };
  },
  wantsUlt: () => true,
};

function vendettaDef(ctx: KitContext): BuffDef {
  const { api, self } = ctx;
  // "Max HP increases by 50% of the current Max HP": read live without this bonus (the guard).
  let reading = false;
  const bonus = (): number => {
    if (reading) return 0;
    reading = true;
    try {
      return ctx.param('talent', 'vendettaHp') * api.maxHp(self);
    } finally {
      reading = false;
    }
  };
  return {
    id: VENDETTA,
    name: 'Vendetta',
    kind: 'buff',
    dispellable: false,
    flags: [ZERO_DEF_FLAG],
    modifiers: [
      { stat: 'hpFlat', value: bonus, conversion: true },
      ...(ctx.eidolon >= 2 ? [{ stat: 'defIgnore' as const, value: 0.15 }] : []),
      ...(ctx.eidolon >= 4 ? [{ stat: 'critDmg' as const, value: 0.3 }] : []),
    ],
  };
}

/** Enter Vendetta. `fromCharge`: the normal way (heal 25% + 100% Action Advance); E6's battle start is the bare state. */
function enterVendetta(ctx: KitContext, fromCharge: boolean): void {
  const { api, self } = ctx;
  api.addBuff(self, vendettaDef(ctx), { source: self });
  api.note(self, 'Mydei enters Vendetta');
  if (!fromCharge) return;
  api.heal(self, self, ctx.param('talent', 'heal') * api.maxHp(self), 'Mydei Vendetta');
  api.advanceAction(self, 1, self);
}

function leaveVendetta(ctx: KitContext): void {
  const { api, self } = ctx;
  api.removeBuff(self, VENDETTA);
  // The Max HP bonus is gone: current HP cannot stay above the new Max HP.
  if (self.hp > api.maxHp(self)) api.setHp(self, api.maxHp(self), 'Mydei leaves Vendetta');
  api.note(self, 'Mydei leaves Vendetta');
}

/** Vendetta at 100 Charge, Godslayer's extra turn at 150 (E6: 100). */
function checkCharge(ctx: KitContext): void {
  const { api, self } = ctx;
  if (!inVendetta(self) && charge(self) >= 100 - 1e-9) {
    self.data[CHARGE] = charge(self) - 100;
    enterVendetta(ctx, true);
  }
  if (inVendetta(self) && !self.data[GODSLAYER_PENDING] && charge(self) >= godslayerCost(ctx) - 1e-9) {
    self.data[GODSLAYER_PENDING] = true;
    queueGodslayer(ctx, 'charge');
  }
}

function queueGodslayer(ctx: KitContext, kind: 'charge' | 'ode'): void {
  ((ctx.self.data[GODSLAYER_QUEUE] ??= []) as string[]).push(kind);
  ctx.api.queueExtraTurn(ctx.self, { label: 'Mydei Godslayer Be God' });
}

function addCharge(ctx: KitContext, amount: number): void {
  const { self } = ctx;
  // "While this ability [Godslayer] is in use, Charge cannot be accumulated."
  if (amount <= 0 || godslayerNow(self) || !self.alive) return;
  self.data[CHARGE] = Math.min(MAX_CHARGE, charge(self) + amount);
  checkCharge(ctx);
}

/** Charge from HP: 1 point per 1% of Max HP lost. */
const pctOfMaxHp = (ctx: KitContext, hp: number): number => (100 * hp) / ctx.api.maxHp(ctx.self);

export const mydei: CharacterKit = {
  id: 'mydei',
  name: 'Mydei',
  rarity: 5,
  signatureLightCone: 'flame-of-blood-blaze-my-path',
  path: 'destruction',
  element: 'imaginary',
  meta: {
    gameVersion: '4.7',
    releasedIn: '3.1',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1404',
      'https://static.nanoka.cc/hsr/4.7/en/character/1404.json',
      'https://honkai-star-rail.fandom.com/wiki/Blood_for_Blood',
      'https://honkai-star-rail.fandom.com/wiki/Godslayer_Be_God',
    ],
    notes: [
      'No rework and no EX Eidolon: 4.7 live and 4.7.55 beta have the same kit.',
      'Wiki: none of his Skills (Deaths are Legion, Kingslayer Be King, Godslayer Be God) consume Skill Points. Godslayer is dealt in 2 hits, 50% + 50% (Toughness split the same way).',
      'A4 (immune to Crowd Control in Vendetta) does nothing here: enemies in the sim never inflict Crowd Control. Wiki: if Crowd Control cancels the Godslayer extra turn, he uses it on his next turn; that cannot happen here either.',
      'Enemy hits take HP but never below 1 (lee\'s rule), so the engine marks a hit that would have downed him as a killing blow.',
      'Confirmed by lee 2026-12-20: Charge = 1 point per 1% of his CURRENT Max HP lost (fractions kept, no rounding), from every HP loss: enemy hits, HP costs (his own, Flame of Blood\'s), distributed DMG. Capped at 200.',
      'Confirmed by lee 2026-12-20: A6 "Charge ratio from enemy targets\' DMG" multiplies only the Charge from enemy hits (and Fu Xuan\'s distributed DMG), not from HP costs.',
      'Confirmed by lee 2026-12-20: Vendetta Max HP "+50% of the current Max HP" is live: it follows later Max HP changes (and counts teammates\' Max HP buffs), never counting itself. Current HP stays the same number when it lands.',
      'Confirmed by lee 2026-12-20: Entering Vendetta from Charge: the bonus Max HP lands first, then he heals 25% of the NEW Max HP, then the 100% Action Advance. Leftover Charge above 100 stays.',
      'Confirmed by lee 2026-12-20: E6 "immediately enters Vendetta when entering battle": the bare state only, no heal, no Action Advance, no Charge used.',
      'Confirmed by lee 2026-12-20: Godslayer\'s extra turn is queued at the back of the shared action queue (like Seele\'s Resurgence), not in front of it. Charge gained while it waits still adds up (to 200); Godslayer then uses 150 (E6: 100). If 150 (E6: 100) is still left after it, another extra turn is queued.',
      'Confirmed by lee 2026-12-20: Killing blow in Vendetta (hits only; a hit at 1 HP counts): Charge cleared, Vendetta ends, heals 50% Max HP; the hit itself gives no Charge. With A2 (3 times per battle) he keeps Vendetta but still loses his Charge and still heals 50%. An extra turn already queued still plays Godslayer.',
      'Confirmed by lee 2026-12-20: E2 heal-to-Charge: 40% of the full heal (overheal included, like Blade A4) measured in % of his Max HP (heal 25% Max HP = 10 Charge). The 40-point tally resets after every action of any unit. His own heals count too.',
      'Confirmed by lee 2026-12-20: A6 is read once at battle start from his Max HP at that moment (before E6\'s Vendetta), in whole 100-HP steps (like Jiaoqiu A4): 4,000 to 8,000 HP gives up to +48% CRIT Rate, +100% Charge from enemy DMG, +30% healing received.',
      'Confirmed by lee 2026-12-20: Ultimate and Technique Taunt land without a chance roll (the text gives none). Ultimate order: heal 20%, +20 Charge, hits, then Taunt.',
      'Confirmed by lee 2026-12-20: E1: every enemy takes the main-target multiplier (310% at Lv10); enemies not next to the main target take 20 Toughness (like the adjacent ones).',
      'Confirmed by lee 2026-12-20: E4 heal: after each enemy attack that hits him while in Vendetta (after the killing-blow check).',
      'Confirmed by lee 2026-12-20: Technique: 80% Max HP to all enemies (no Toughness), Taunt for 1 turn, +50 Charge, at battle start (after E6\'s Vendetta).',
      'Confirmed by lee 2026-12-20: Default policy: Skill outside Vendetta, Kingslayer in Vendetta, Godslayer in its extra turn; Ultimate whenever ready.',
      'Ode to Strife (3.7) works only with Cyrene in the team. Its text is in her Memosprite Skill, its rules are in the notes of cyrene.ts.',
    ],
  },
  baseStats: { hp: 1552.32, atk: 426.888, def: 194.04, spd: 95 },
  ultResource: { key: 'energy', label: 'Energy', cost: 160, max: 160 },

  abilities: {
    basic: {
      name: 'Vow of Voyage',
      text: "Deals Imaginary DMG equal to 50% of Mydei's Max HP to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(0.5) },
      run(a) {
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10, scaling: 'hp' });
      },
    },
    skill: {
      name: 'Deaths are Legion, Regrets are None',
      text:
        "Consumes 50% of Mydei's current HP. Deals Imaginary DMG equal to 90% of his Max HP to one designated enemy and 50% to adjacent targets. Does not consume Skill Points.",
      tags: ['skill'],
      target: 'blast',
      sp: 0,
      energy: 30,
      toughness: { main: 20, adjacent: 10 },
      params: { dmg: skill(0.9), adj: skill(0.5), hpCost: flat(0.5) },
      run(a) {
        const { api, self } = a;
        api.consumeHp(self, a.param('skill', 'hpCost') * self.hp, 'Mydei Deaths are Legion', self, { ofCurrentHp: true });
        const adj = api.adjacent(a.target);
        a.hit(a.target, a.param('skill', 'dmg'), { toughness: 20, scaling: 'hp' });
        for (const t of adj) if (t.alive) a.hit(t, a.param('skill', 'adj'), { toughness: 10, scaling: 'hp' });
      },
    },
    enhancedSkill: {
      name: 'Kingslayer Be King',
      text:
        'Kingslayer Be King (automatic at the start of his turns in Vendetta): consumes 35% of current HP and deals Imaginary DMG equal to 110% of his Max HP to one enemy and 66% to adjacent targets. ' +
        'Godslayer Be God (automatic in the extra turn at 150 Charge): consumes 150 Charge and deals Imaginary DMG equal to 280% of his Max HP to one enemy and 168% to adjacent targets (2 hits). ' +
        'Neither consumes Skill Points.',
      tags: ['skill'],
      target: 'blast',
      sp: 0,
      // Kingslayer 30 Energy, Godslayer 10 (nanoka sp_base): given in run().
      energy: 0,
      toughness: { main: 20, adjacent: 10 },
      params: {
        kingEnergy: flat(30),
        godEnergy: flat(10),
        dmg: skill(1.1),
        adj: skill(0.66),
        hpCost: flat(0.35),
        godMain: skill(2.8),
        godAdj: skill(1.68),
      },
      canUse: (ctx) => inVendetta(ctx.self) || godslayerNow(ctx.self),
      displayName: (ctx) => (godslayerNow(ctx.self) ? 'Godslayer Be God' : undefined),
      run(a) {
        const { api, self } = a;
        if (!godslayerNow(self)) {
          // Kingslayer Be King.
          api.consumeHp(self, a.param('enhancedSkill', 'hpCost') * self.hp, 'Mydei Kingslayer Be King', self, { ofCurrentHp: true });
          const adj = api.adjacent(a.target);
          a.hit(a.target, a.param('enhancedSkill', 'dmg'), { toughness: 20, scaling: 'hp' });
          for (const t of adj) if (t.alive) a.hit(t, a.param('enhancedSkill', 'adj'), { toughness: 10, scaling: 'hp' });
          api.gainEnergy(self, a.param('enhancedSkill', 'kingEnergy'));
          return;
        }
        // Godslayer Be God: 150 Charge (E6: 100), 2 hits of 50%.
        // The free copy of a Coup de Main (Cerydra, 3.5) keeps the Charge for the real one.
        if (!api.isCopy(self)) {
          if (!self.data[GODSLAYER_FREE]) self.data[CHARGE] = Math.max(0, charge(self) - godslayerCost(a));
          self.data[ULT_TARGET] = undefined;
        }
        const main = a.target;
        const e1 = a.eidolon >= 1;
        const mainMult = a.param('enhancedSkill', 'godMain') + (e1 ? 0.3 : 0);
        const adj = api.adjacent(main);
        const others = e1 ? api.enemies(self).filter((e) => e !== main && !adj.includes(e)) : [];
        for (let i = 0; i < 2; i++) {
          if (main.alive) a.hit(main, 0.5 * mainMult, { toughness: 15, scaling: 'hp' });
          for (const t of adj) if (t.alive) a.hit(t, 0.5 * (e1 ? mainMult : a.param('enhancedSkill', 'godAdj')), { toughness: 10, scaling: 'hp' });
          for (const t of others) if (t.alive) a.hit(t, 0.5 * mainMult, { toughness: 10, scaling: 'hp' });
        }
        api.gainEnergy(self, a.param('enhancedSkill', 'godEnergy'));
      },
    },
    ult: {
      name: 'Throne of Bones',
      text:
        "Restores 20% of Mydei's Max HP and gains 20 Charge. Deals Imaginary DMG equal to 160% of his Max HP to one designated enemy and 100% to adjacent targets, " +
        'and Taunts them for 2 turns. His next Godslayer Be God attacks the latest Ultimate target first.',
      tags: ['ult'],
      target: 'blast',
      energy: 5,
      toughness: { main: 20, adjacent: 20 },
      params: {
        dmg: ult(1.6),
        adj: ult(1.0),
        heal: table([0.15, 0.155, 0.16, 0.165, 0.17, 0.175, 0.18125, 0.1875, 0.19375, 0.2, 0.205, 0.21, 0.215, 0.22, 0.225]),
        taunt: flat(2),
        charge: flat(20),
      },
      run(a) {
        const { api, self } = a;
        api.heal(self, self, a.param('ult', 'heal') * api.maxHp(self), 'Mydei Throne of Bones');
        addCharge(a, a.param('ult', 'charge'));
        const adj = api.adjacent(a.target);
        a.hit(a.target, a.param('ult', 'dmg'), { toughness: 20, scaling: 'hp' });
        for (const t of adj) if (t.alive) a.hit(t, a.param('ult', 'adj'), { toughness: 20, scaling: 'hp' });
        const taunt: BuffDef = { id: TAUNT, name: 'Taunt', kind: 'debuff', duration: a.param('ult', 'taunt'), flags: ['taunt'] };
        for (const t of [a.target, ...adj]) if (t.alive) api.addBuff(t, taunt, { source: self });
        self.data[ULT_TARGET] = a.target.id;
      },
    },
    talent: {
      name: 'Blood for Blood',
      text:
        'For each 1% of HP lost, gains 1 Charge (up to 200). At 100 Charge, uses 100 to enter "Vendetta": restores 25% of Max HP and advances action by 100%. ' +
        'In Vendetta, Max HP +50% of the current Max HP, DEF stays at 0, and he uses Kingslayer Be King at the start of his turns. At 150 Charge in Vendetta he gains 1 extra turn and uses Godslayer Be God. ' +
        'A killing blow in Vendetta does not down him: he loses all Charge, leaves Vendetta and restores 50% of Max HP.',
      tags: [],
      target: 'none',
      params: {
        heal: table([0.15, 0.16, 0.17, 0.18, 0.19, 0.2, 0.2125, 0.225, 0.2375, 0.25, 0.26, 0.27, 0.28, 0.29, 0.3]),
        godslayerCharge: flat(150),
        killHeal: flat(0.5),
        vendettaHp: flat(0.5),
      },
    },
    technique: {
      name: 'Cage of Broken Lance',
      text: "Entering battle by attacking Dazed enemies deals Imaginary DMG equal to 80% of Mydei's Max HP to all enemies, Taunts them for 1 turn, and gains 50 Charge.",
      tags: ['technique'],
      target: 'allEnemies',
      params: { dmg: flat(0.8), taunt: flat(1), charge: flat(50) },
    },
  },

  traces: {
    minor: { critDmg: 0.373, hpPct: 0.18, spdFlat: 5 },
    a2: { name: 'Earth and Water', text: 'In Vendetta, a killing blow does not end Vendetta. Up to 3 times per battle.' },
    a4: { name: 'Thirty Tyrants', text: 'In Vendetta, Mydei is immune to Crowd Control debuffs.' },
    a6: {
      name: 'Bloodied Chiton',
      text:
        'When battle starts, if his Max HP is above 4,000, every 100 excess HP gives +1.2% CRIT Rate, +2.5% Charge from enemy DMG and +0.75% healing received (up to 4,000 excess HP).',
    },
  },

  eidolons: {
    1: { name: 'Frost Hones Spine of Steel', text: 'Godslayer Be God multiplier on the main target +30%, and it deals that multiplier to ALL enemies.' },
    2: { name: 'Strife Beholds Cry of Dead', text: 'In Vendetta, ignores 15% DEF. 40% of healing received becomes Charge (up to 40 Charge, the tally resets after any unit acts).' },
    3: { name: 'Honor Exalts Feast of Faith', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    4: { name: 'Siren Jolts the Laconic Lion', text: 'In Vendetta, CRIT DMG +30% and restores 10% Max HP after being attacked.' },
    5: { name: 'War Chisels Flesh of Flame', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    6: { name: 'Legacy Scales Mound of Blood', text: 'Enters Vendetta when battle starts. Godslayer Be God needs only 100 Charge.' },
  },

  setup(ctx) {
    const { api, self } = ctx;

    ctx.on('battleStart', () => {
      self.data[CHARGE] = 0;
      self.data[GODSLAYER_PENDING] = false;
      self.data[GODSLAYER_NOW] = false;
      self.data[A2_LEFT] = 3;
      self.data[E2_TALLY] = 0;
      self.data[A6_RATIO] = 0;
      // A6, read once from his Max HP right now (before E6's Vendetta).
      if (ctx.traces.a6) {
        const steps = Math.floor(Math.min(4000, Math.max(0, api.maxHp(self) - 4000)) / 100 + 1e-9);
        if (steps > 0) {
          self.data[A6_RATIO] = 0.025 * steps;
          api.addBuff(
            self,
            {
              id: A6_BUFF, name: 'Bloodied Chiton', kind: 'buff', dispellable: false,
              modifiers: [{ stat: 'critRate', value: 0.012 * steps }, { stat: 'incomingHealBoost', value: 0.0075 * steps }],
            },
            { source: self },
          );
        }
      }
      if (ctx.eidolon >= 6) enterVendetta(ctx, false);
      if (ctx.techniqueUsed) {
        const taunt: BuffDef = { id: TAUNT, name: 'Taunt', kind: 'debuff', duration: ctx.param('technique', 'taunt'), flags: ['taunt'] };
        for (const e of api.enemies(self)) {
          api.dealDamage({ source: self, target: e, label: 'Mydei Cage of Broken Lance', tags: ['technique'], element: 'imaginary', scaling: 'hp', multiplier: ctx.param('technique', 'dmg') });
          if (e.alive) api.addBuff(e, taunt, { source: self });
        }
        addCharge(ctx, ctx.param('technique', 'charge'));
      }
    });

    // Charge from every HP loss. A killing blow in Vendetta gives none (its Charge is cleared right after).
    ctx.on('hpReduced', ({ unit, amount, cause, wouldKill }) => {
      if (unit.id !== self.id) return;
      if (wouldKill && inVendetta(self)) return;
      const ratio = cause === 'cost' ? 1 : 1 + Number(self.data[A6_RATIO] ?? 0);
      addCharge(ctx, pctOfMaxHp(ctx, amount) * ratio);
    });

    ctx.on('attacked', ({ target, wouldKill }) => {
      if (target.id !== self.id || !inVendetta(self)) return;
      if (wouldKill) {
        self.data[CHARGE] = 0;
        const left = Number(self.data[A2_LEFT] ?? 0);
        if (ctx.traces.a2 && left > 0) {
          self.data[A2_LEFT] = left - 1;
          api.note(self, 'Earth and Water: Vendetta kept');
        } else {
          leaveVendetta(ctx);
        }
        api.heal(self, self, ctx.param('talent', 'killHeal') * api.maxHp(self), 'Mydei Blood for Blood');
      }
      if (ctx.eidolon >= 4 && inVendetta(self)) api.heal(self, self, 0.1 * api.maxHp(self), 'Siren Jolts the Laconic Lion');
    });

    // Godslayer's extra turn: it starts, it ends.
    ctx.on('extraTurnStart', ({ unit }) => {
      const queue = (self.data[GODSLAYER_QUEUE] ?? []) as string[];
      if (unit.id !== self.id || (queue.length === 0 && !self.data[GODSLAYER_PENDING])) return;
      if (queue.shift() === 'ode') self.data[GODSLAYER_FREE] = true;
      else self.data[GODSLAYER_PENDING] = false;
      self.data[GODSLAYER_NOW] = true;
    });
    ctx.on('extraTurnEnd', ({ unit }) => {
      if (unit.id !== self.id || !godslayerNow(self)) return;
      self.data[GODSLAYER_NOW] = false;
      self.data[GODSLAYER_FREE] = false;
      checkCharge(ctx);
    });

    // Ode to Strife (Cyrene, 3.7): a free Godslayer in Vendetta, else he acts at once.
    onOde(ctx, () => {
      if (inVendetta(self)) queueGodslayer(ctx, 'ode');
      else api.advanceAction(self, 1, self);
    });
    api.addAura(self, 'mydei.ode', (u) => u.id === self.id && !!self.data[GODSLAYER_FREE], [
      { stat: 'critDmg', value: () => 2 * odeScale(ctx), when: { custom: (q) => q.hit?.slot === 'enhancedSkill' } },
    ]);

    // E2: healing received becomes Charge (tally of 40, reset after any action).
    if (ctx.eidolon >= 2) {
      ctx.on('healed', ({ target, amount }) => {
        if (target.id !== self.id) return;
        const tally = Number(self.data[E2_TALLY] ?? 0);
        const gain = Math.min(40 - tally, 0.4 * pctOfMaxHp(ctx, amount));
        if (gain <= 0) return;
        self.data[E2_TALLY] = tally + gain;
        addCharge(ctx, gain);
      });
      ctx.on('afterAction', () => {
        self.data[E2_TALLY] = 0;
      });
    }
  },

  policy: mydeiPolicy,
  // Vendetta uses Kingslayer Be King by itself, so there is no turn to give away for an Assist Skill (4.4).
  actsAutomatically: (ctx) => inVendetta(ctx.self),
};
