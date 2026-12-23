/**
 * Jade — 5★ Erudition, Quantum. Archetype: AoE Follow-up DPS who also buffs one ally ("Debt
 * Collector") with SPD. 2.3 (no rework; same kit in 4.7 live and 4.7.55 beta).
 *
 * Shows:
 *  - A buff on an ally whose duration counts down on the CASTER's turns (tick 'sourceTurnStart'),
 *    that makes the ally's attacks deal Jade's Additional DMG and cost the ally HP (api.consumeHp).
 *  - A Charge counter fed by enemies hit, that fires an AoE Follow-up ATK every 8 points. Charge above
 *    8 is kept (up to 40), so one big attack can line up several Follow-ups back to back.
 *  - Stacks (Pawned Asset) that give CRIT DMG and, with A6, ATK per stack.
 *  - A limited-use enhancement of the Follow-up from the Ultimate (2 uses).
 */
import { basic, flat, skill, table } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, RotationPolicy, TargetType, UnitState } from '../../core/types';
import { attackedEnemies } from '../helpers';
import { additionalDamage } from '../runtime';

const COLLECTOR = 'jade.debtCollector';
const PAWNED = 'jade.pawnedAsset';
const E4 = 'jade.e4';
/** self.data keys */
const CHARGE = 'jadeCharge';
const ENHANCED_LEFT = 'jadeEnhancedFua';
const FUA_QUEUED = 'jadeFuaQueued';

const CHARGE_CAP = 40;
/** Follow-up hit split (wiki): normal 15/15/15/15/40, enhanced by the Ultimate 10/10/10/10/60. */
const FUA_SPLIT = [0.15, 0.15, 0.15, 0.15, 0.4];
const FUA_SPLIT_ENHANCED = [0.1, 0.1, 0.1, 0.1, 0.6];

export const jadeCharge = (self: UnitState): number => Number(self.data[CHARGE] ?? 0);
export const pawnedAsset = (self: UnitState): number => self.buffs.find((b) => b.def.id === PAWNED)?.stacks ?? 0;
/** The ally Jade made her Debt Collector (from her Skill), if one is up. */
export function debtCollector(api: KitContext['api'], self: UnitState): UnitState | undefined {
  // Moze keeps the buffs he had when he went Departed (lee 2026-12-19), so he can be the Debt Collector then too.
  for (const u of api.allies(self, { includeDeparted: true })) if (u.buffs.some((b) => b.def.id === COLLECTOR && b.sourceId === self.id)) return u;
  return undefined;
}

/** Skill on the ally in data.skillTargetId (picked in the team planner), else the other character with the highest ATK. */
const jadePolicy: RotationPolicy = {
  chooseAction(ctx) {
    const { api, self } = ctx;
    if (api.sp > 0 && !debtCollector(api, self)) {
      const others = api.allies(self).filter((u) => u.id !== self.id && u.kind === 'character');
      const preferred = self.data.skillTargetId as string | undefined;
      // A teammate with AoE attacks first, else one with Blast attacks, else anyone (lee 2026-12-19);
      // the highest ATK among them.
      const hasType = (u: UnitState, t: TargetType) => api.abilityTargets(u).includes(t);
      const aoe = others.filter((u) => hasType(u, 'allEnemies'));
      const blast = others.filter((u) => hasType(u, 'blast'));
      const pool = aoe.length > 0 ? aoe : blast.length > 0 ? blast : others;
      const target =
        api.allies(self).find((u) => u.id === preferred) ??
        pool.reduce<UnitState | undefined>((b, u) => (!b || api.total(u, 'atk') > api.total(b, 'atk') ? u : b), undefined) ??
        self;
      return { slot: 'skill', target };
    }
    // Basic ATK is a Blast: leave the target to the engine's Blast rule.
    return { slot: 'basic' };
  },
  wantsUlt: () => true,
};

function gainPawned(ctx: KitContext, n: number): void {
  const { api, self } = ctx;
  if (n <= 0) return;
  const modifiers: BuffDef['modifiers'] = [{ stat: 'critDmg', value: ctx.param('talent', 'cd') }];
  if (ctx.traces.a6) modifiers.push({ stat: 'atkPct', value: 0.005 });
  api.addBuff(self, { id: PAWNED, name: 'Pawned Asset', kind: 'buff', dispellable: false, maxStacks: ctx.param('talent', 'maxStacks'), modifiers }, { source: self, stacks: n });
}

function addCharge(ctx: KitContext, n: number): void {
  const { self } = ctx;
  self.data[CHARGE] = Math.min(CHARGE_CAP, jadeCharge(self) + n);
  queueFuaIfReady(ctx);
}

/** 8 Charge or more and no Follow-up already waiting: queue one. The next one is checked after it. */
function queueFuaIfReady(ctx: KitContext): void {
  const { api, self } = ctx;
  if (!self.alive || self.data[FUA_QUEUED] || jadeCharge(self) < ctx.param('talent', 'charge')) return;
  self.data[FUA_QUEUED] = true;
  api.queueFollowUp(self, { label: 'Jade Fang of Flare Flaying', tags: ['followUp'], run: () => talentFollowUp(ctx) });
}

function talentFollowUp(ctx: KitContext): void {
  const { api, self } = ctx;
  self.data[FUA_QUEUED] = false;
  const need = ctx.param('talent', 'charge');
  if (jadeCharge(self) < need) return;
  self.data[CHARGE] = jadeCharge(self) - need;
  gainPawned(ctx, ctx.param('talent', 'stacksPerFua'));
  const left = Number(self.data[ENHANCED_LEFT] ?? 0);
  const enhanced = left > 0;
  if (enhanced) self.data[ENHANCED_LEFT] = left - 1;
  const mult = ctx.param('talent', 'dmg') + (enhanced ? ctx.param('ult', 'fuaBonus') : 0);
  const split = enhanced ? FUA_SPLIT_ENHANCED : FUA_SPLIT;
  const foes = api.enemies(self);
  for (const part of split) {
    for (const e of foes) {
      if (!e.alive) continue;
      api.dealDamage({
        source: self, target: e, label: 'Jade Fang of Flare Flaying', slot: 'talent', tags: ['followUp'], element: 'quantum',
        scaling: 'atk', multiplier: mult * part, toughness: 10 * part,
      });
    }
  }
  api.gainEnergy(self, 10);
}

export const jade: CharacterKit = {
  id: 'jade',
  name: 'Jade',
  rarity: 5,
  signatureLightCone: 'yet-hope-is-priceless',
  path: 'erudition',
  element: 'quantum',
  meta: {
    gameVersion: '4.7',
    releasedIn: '2.3',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1314',
      'https://static.nanoka.cc/hsr/4.7/en/character/1314.json',
      'https://honkai-star-rail.fandom.com/wiki/Fang_of_Flare_Flaying',
    ],
    notes: [
      'Confirmed by lee 2026-12-19 (default policy): Skill (when there is no Debt Collector and a Skill Point) on a teammate with AoE attacks, else one with Blast attacks, else any teammate; the highest ATK among them (self.data.skillTargetId overrides). Else Basic ATK. Ultimate whenever ready.',
      'No rework and no EX Eidolon: 4.7 live and 4.7.55 beta have the same kit.',
      'Wiki: Charge is capped at 40. Follow-up hit split 15/15/15/15/40, enhanced by the Ultimate 10/10/10/10/60.',
      'The Follow-up ATK gives no Charge. The Debt Collector\'s Additional DMG is not an attack, so it gives no Charge either.',
      'Confirmed by lee 2026-12-22: When Jade is her own Debt Collector she gets no SPD and pays no HP; her attacks still deal the Additional DMG.',
      'E6: while an ally is the Debt Collector, Jade has the Debt Collector state too (Additional DMG after her own attacks, no SPD, no HP cost).',
      'Confirmed by lee 2026-12-18: Charge of 16 or more fires Follow-ups one after another (each takes 8) until less than 8 is left.',
      'Confirmed by lee 2026-12-18: Jade\'s Ultimate gives Charge like her other attacks ("after Jade attacks"); her own Follow-up gives none.',
      'Confirmed by lee 2026-12-19: A2: +1 Pawned Asset for every enemy at battle start and for every enemy that joins later (respawns).',
      'Confirmed by lee 2026-12-19: E2 counts from 15 stacks up ("when there are 15 stacks").',
    ],
  },
  baseStats: { hp: 1086.624, atk: 659.736, def: 509.355, spd: 103 },
  ultResource: { key: 'energy', label: 'Energy', cost: 140, max: 140 },
  buffTarget: { uses: 'Skill', auto: 'AoE attacker first, then highest ATK' },

  abilities: {
    basic: {
      name: 'Lash of Riches',
      text: "Deals Quantum DMG equal to 90% of Jade's ATK to one designated enemy and 30% of Jade's ATK to adjacent enemies.",
      tags: ['basic'],
      target: 'blast',
      energy: 20,
      toughness: { main: 10, adjacent: 5 },
      params: { dmg: basic(0.9), adj: basic(0.3) },
      run(a) {
        const { api } = a;
        const adj = api.adjacent(a.target);
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10 });
        for (const t of adj) if (t.alive) a.hit(t, a.param('basic', 'adj'), { toughness: 5 });
      },
    },
    skill: {
      name: 'Acquisition Surety',
      text:
        'Makes one ally the Debt Collector and increases their SPD by 30 for 3 turns (counts down at the start of Jade\'s turns). After the Debt Collector attacks, deals Quantum Additional DMG ' +
        "equal to 25% of Jade's ATK to each enemy hit and consumes 2% of the Debt Collector's Max HP. On herself: no SPD and no HP cost. No Skill while a Debt Collector is up.",
      tags: [],
      target: 'singleAlly',
      energy: 30,
      params: {
        spd: flat(30),
        hpCost: flat(0.02),
        dmg: table([0.15, 0.16, 0.17, 0.18, 0.19, 0.2, 0.2125, 0.225, 0.2375, 0.25, 0.26, 0.27, 0.28, 0.29, 0.3]),
        turns: flat(3),
      },
      canUse: (ctx) => !debtCollector(ctx.api, ctx.self),
      run(a) {
        const { api, self } = a;
        const target = a.target.side === self.side ? a.target : self;
        const modifiers: BuffDef['modifiers'] = target.id === self.id ? [] : [{ stat: 'spdFlat', value: a.param('skill', 'spd') }];
        api.addBuff(target, {
          id: COLLECTOR, name: 'Debt Collector', kind: 'buff', duration: a.param('skill', 'turns'), tick: 'sourceTurnStart', modifiers,
        }, { source: self });
      },
    },
    ult: {
      name: 'Vow of the Deep',
      text: "Deals Quantum DMG equal to 240% of Jade's ATK to all enemies. Enhances the Talent's Follow-up ATK: +80% DMG multiplier, for 2 Follow-ups.",
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: { dmg: skill(2.4), fuaBonus: skill(0.8), uses: flat(2) },
      run(a) {
        const { api, self } = a;
        self.data[ENHANCED_LEFT] = a.param('ult', 'uses');
        if (a.eidolon >= 4) {
          api.addBuff(self, { id: E4, name: 'Sincerity? Put Option Only', kind: 'buff', duration: 3, modifiers: [{ stat: 'defIgnore', value: 0.12 }] }, { source: self });
        }
        for (const e of api.enemies(self)) a.hit(e, a.param('ult', 'dmg'), { toughness: 20 });
      },
    },
    talent: {
      name: 'Fang of Flare Flaying',
      text:
        'After Jade or the Debt Collector attacks, gains 1 Charge per enemy hit. At 8 Charge, consumes 8 to launch a Follow-up ATK dealing Quantum DMG equal to 120% of Jade\'s ATK to all enemies ' +
        '(gives no Charge). On launch, gains 5 Pawned Asset: CRIT DMG +2.4% each, up to 50 stacks.',
      tags: ['followUp'],
      target: 'allEnemies',
      energy: 10,
      toughness: { main: 10, all: 10 },
      params: { cd: skill(0.024), maxStacks: flat(50), charge: flat(8), stacksPerFua: flat(5), dmg: skill(1.2) },
    },
    technique: {
      name: 'Visionary Predation',
      text: "After entering battle, deals Quantum DMG equal to 50% of Jade's ATK to all enemies and gains 15 Pawned Asset.",
      tags: ['technique'],
      target: 'allEnemies',
      params: { dmg: flat(0.5), stacks: flat(15) },
    },
  },

  traces: {
    minor: { quantumDmgBoost: 0.224, atkPct: 0.18, effectRes: 0.1 },
    a2: { name: 'Reverse Repo', text: "When an enemy enters combat, Jade gains 1 Pawned Asset. When the Debt Collector's turn starts, gains 3 more." },
    a4: { name: 'Collateral Ticket', text: 'When the battle starts, advances Jade\'s action by 50%.' },
    a6: { name: 'Asset Forfeiture', text: 'Each Pawned Asset stack also increases Jade\'s ATK by 0.5%.' },
  },

  eidolons: {
    1: {
      name: 'Altruism? Nevertheless Tradable',
      text: 'The Talent\'s Follow-up ATK DMG +32%. When the Debt Collector attacks and hits 2 or 1 enemies, Jade gains 1 or 2 more Charge.',
    },
    2: { name: 'Morality? Herein Authenticated', text: 'With 15 Pawned Asset stacks, CRIT Rate +18%.' },
    3: { name: 'Honesty? Soon Mortgaged', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    4: { name: 'Sincerity? Put Option Only', text: 'Using the Ultimate makes Jade\'s DMG ignore 12% of enemy DEF for 3 turns.' },
    5: { name: 'Hope? Hitherto Forfeited', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    6: {
      name: 'Equity? Pending Sponsorship',
      text: 'While the Debt Collector is on the field, Quantum RES PEN +20% and Jade also has the Debt Collector state.',
    },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const me = (u: UnitState) => u.id === self.id;
    const collector = () => debtCollector(api, self);
    /** Units whose attacks deal the Debt Collector Additional DMG (E6 adds Jade). */
    const isCollector = (u: UnitState) => {
      const dc = collector();
      if (!dc) return false;
      return u.id === dc.id || (ctx.eidolon >= 6 && me(u));
    };

    if (ctx.eidolon >= 1) api.addAura(self, 'jade.e1', me, [{ stat: 'dmgBoost', value: 0.32, when: { tags: ['followUp'] } }]);
    if (ctx.eidolon >= 2) api.addAura(self, 'jade.e2', me, [{ stat: 'critRate', value: () => (pawnedAsset(self) >= 15 ? 0.18 : 0) }]);
    if (ctx.eidolon >= 6) api.addAura(self, 'jade.e6', me, [{ stat: 'quantumResPen', value: () => (collector() ? 0.2 : 0) }]);

    ctx.on('battleStart', () => {
      self.data[CHARGE] = 0;
      if (ctx.traces.a2) gainPawned(ctx, api.enemies(self).length);
      if (ctx.traces.a4) api.advanceAction(self, 0.5, self);
      if (ctx.techniqueUsed) {
        for (const e of api.enemies(self)) {
          api.dealDamage({ source: self, target: e, label: 'Jade Visionary Predation', tags: ['technique'], element: 'quantum', scaling: 'atk', multiplier: ctx.param('technique', 'dmg') });
        }
        gainPawned(ctx, ctx.param('technique', 'stacks'));
      }
    });
    ctx.on('unitSpawned', ({ unit }) => {
      if (ctx.traces.a2 && unit.side !== self.side) gainPawned(ctx, 1);
    });
    // A2: +3 Pawned Asset when the Debt Collector's (real) turn starts.
    ctx.on('turnStart', ({ unit }) => {
      if (ctx.traces.a2 && collector()?.id === unit.id) gainPawned(ctx, 3);
    });

    ctx.on('afterAttack', ({ unit, hits, kind }) => {
      if (!self.alive) return;
      const dc = collector();
      const fromJade = me(unit);
      const fromCollector = !!dc && unit.id === dc.id;
      if (!fromJade && !fromCollector) return;
      const foes = attackedEnemies(unit, hits);
      if (foes.length === 0) return;
      // Debt Collector: Additional DMG to each enemy hit, then the HP cost (not on Jade).
      if (isCollector(unit)) {
        for (const e of foes) if (e.alive) additionalDamage(ctx, e, ctx.param('skill', 'dmg'), 'Jade Acquisition Surety', { element: 'quantum' });
        if (!fromJade) api.consumeHp(unit, ctx.param('skill', 'hpCost') * api.maxHp(unit), 'Jade Debt Collector', self);
      }
      // Talent Charge (her own Follow-up ATK gives none; an Ultimate that only counts as one, Mortenax Blade E2, still does).
      if (fromJade && kind === 'followUp') return;
      let charge = foes.length;
      if (ctx.eidolon >= 1 && fromCollector && !fromJade) charge += foes.length === 1 ? 2 : foes.length === 2 ? 1 : 0;
      addCharge(ctx, charge);
    });
    // Line up the next Follow-up after one ends, if Charge is still 8 or more.
    ctx.on('afterAction', ({ unit, kind }) => {
      if (me(unit) && kind === 'followUp') queueFuaIfReady(ctx);
    });
  },

  policy: jadePolicy,
};

