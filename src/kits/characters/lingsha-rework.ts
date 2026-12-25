/**
 * Lingsha as reworked in the 5.0 BETA — 5★ Abundance, Fire. The live kit is in lingsha.ts; the "Beta changes" checkbox in the
 * team slot switches between them (BETA_KITS in src/kits/index.ts).
 *
 * New: during Finality Chorus she is in the state Finality: Contra-Break and her Skill, Ultimate and Fuyuan deal Contra-Break DMG, her Ultimate gives the
 * team Break Effect and Fuyuan heals after every attack. Fuyuan also gives her CRIT, which only Contra-Break DMG can use.
 *
 * Shows (docs/kit-format.md 3zh): one function (`strike`) that asks the state and deals either ATK DMG or Contra-Break DMG.
 */
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, StatModifier, UnitState } from '../../core/types';
import { dealContraBreak, finalityState, FINALITY_TRACE, setFinalityState } from '../finality';
import { attackedEnemies, attackerOf, isTeamUnit, pickRandom } from '../helpers';
import { autoTargetEnemy, hpPct } from '../runtime';

const NAME = 'Lingsha';
const BEFOG = 'lingsha-rework.befog';
/** The Break Effect of her Ultimate goes away with Finality Chorus, like every other Contra-Break effect of her kit. false = it always lasts its 3 turns. */
const BREAK_EFFECT_ENDS_WITH_CHORUS = true;
export const BREAK_EFFECT = 'lingsha-rework.breakEffect';
const FUYUAN_COUNT = 'lingsha-rework.fuyuanActions';
const A6_COOLDOWN = 'lingsha-rework.embersEcho';
/** self.data keys */
const FUYUAN_ID = 'lingshaFuyuanId';

const inState = (u: UnitState): boolean => finalityState(u) === 'contraBreak';

/** Heal tables (nanoka 4.8.51): the % of ATK and the flat part are not on a standard curve. Skill: */
const SKILL_HEAL_PCT = [0.1, 0.105, 0.11, 0.115, 0.12, 0.124, 0.128, 0.132, 0.136, 0.14, 0.144, 0.148, 0.152, 0.156, 0.16];
const SKILL_HEAL_FLAT = [125, 200, 256.25, 312.5, 350, 387.5, 415.625, 443.75, 471.875, 500, 528.125, 556.25, 584.375, 612.5, 640.625];
/** Ultimate and Fuyuan (same numbers): */
const HEAL_PCT = [0.08, 0.085, 0.09, 0.095, 0.1, 0.104, 0.108, 0.112, 0.116, 0.12, 0.124, 0.128, 0.132, 0.136, 0.14];
const HEAL_FLAT = [120, 192, 246, 300, 336, 372, 399, 426, 453, 480, 507, 534, 561, 588, 615];

/** Fuyuan, when it is on the field. */
export function fuyuanOf(ctx: KitContext): UnitState | undefined {
  const id = ctx.self.data[FUYUAN_ID];
  const u = typeof id === 'string' ? ctx.api.unit(id) : undefined;
  return u && u.alive ? u : undefined;
}

/** Fuyuan's actions left (0 when it is not on the field). */
export function fuyuanActions(ctx: KitContext): number {
  if (!fuyuanOf(ctx)) return 0;
  return ctx.api.getBuff(ctx.self, FUYUAN_COUNT)?.stacks ?? 0;
}

/** The action count lives on a neutral buff on Lingsha (stacks), so the UI shows it. */
function setActions(ctx: KitContext, n: number): void {
  const { api, self } = ctx;
  api.removeBuff(self, FUYUAN_COUNT);
  if (n <= 0) return;
  const max = ctx.param('talent', 'maxActions');
  api.addBuff(self, { id: FUYUAN_COUNT, name: 'Fuyuan actions', kind: 'neutral', dispellable: false, maxStacks: max }, { source: self, stacks: Math.min(n, max) });
}

/** "Restores HP equal to X% of Lingsha's ATK plus Y" for every ally character. */
function healAll(ctx: KitContext, slot: 'skill' | 'ult' | 'talent', label: string): void {
  const { api, self } = ctx;
  const amount = ctx.param(slot, 'heal') * api.total(self, 'atk') + ctx.param(slot, 'healFlat');
  for (const u of api.allies(self)) if (isTeamUnit(u)) api.heal(self, u, amount, label);
}

/** Befog on every enemy: Break DMG taken +X% (Super Break and Break DoTs included). Cannot be dispelled. */
function befogAll(ctx: KitContext, turns: number): void {
  const { api, self } = ctx;
  const def: BuffDef = {
    id: BEFOG,
    name: 'Befog',
    kind: 'debuff',
    dispellable: false,
    duration: turns,
    modifiers: [{ stat: 'vulnerability', value: ctx.param('ult', 'breakVuln'), when: { tags: ['break', 'superBreak'] } }],
  };
  for (const e of api.enemies(self)) api.addBuff(e, def, { source: self });
}

/** One random enemy, preferring enemies with Toughness above 0 and a Fire Weakness. */
function bounceTarget(ctx: KitContext): UnitState | undefined {
  const foes = ctx.api.enemies(ctx.self);
  const preferred = foes.filter((e) => !e.broken && e.toughness > 0 && e.weaknesses.includes('fire'));
  return pickRandom(ctx.api, preferred.length > 0 ? preferred : foes);
}

/** One hit of the Skill, the Ultimate or Fuyuan: `dmg` = X% of her ATK, or in Finality: Contra-Break `contraBreak` = X% Contra-Break DMG instead. */
function strike(ctx: KitContext, target: UnitState, slot: 'skill' | 'ult' | 'talent', dmg: number, contraBreak: number, toughness: number): void {
  const { api, self } = ctx;
  const fuyuan = slot === 'talent';
  const opts = { label: fuyuan ? `${NAME} Fuyuan` : `${NAME} ${lingshaRework.abilities[slot]!.name}`, slot, toughness, ...(fuyuan ? { bySummon: true } : {}) };
  if (inState(self)) dealContraBreak(ctx, target, contraBreak, opts);
  else api.dealDamage({ source: self, target, tags: lingshaRework.abilities[slot]!.tags, element: 'fire', scaling: 'atk', multiplier: dmg, ...opts });
}

/**
 * One Fuyuan attack (its own turn, or the A6 emergency one): AoE + a preferring bounce (E6: 4 more
 * bounces), dispel 1 debuff from every ally, heal every ally (E4: an extra heal for the lowest-HP ally).
 */
function fuyuanAttack(ctx: KitContext): void {
  const { api, self } = ctx;
  for (const e of api.enemies(self)) strike(ctx, e, 'talent', ctx.param('talent', 'dmg'), ctx.param('talent', 'contraBreak'), 10);
  const t = bounceTarget(ctx);
  if (t) strike(ctx, t, 'talent', ctx.param('talent', 'bounce'), ctx.param('talent', 'contraBreakBounce'), 10);
  if (ctx.eidolon >= 6) {
    for (let i = 0; i < 4; i++) {
      const b = bounceTarget(ctx);
      // E6 names no Contra-Break DMG: these stay Fire DMG in every state.
      if (b) api.dealDamage({ source: self, target: b, label: `${NAME} Fuyuan`, slot: 'talent', tags: ['followUp', 'talent'], element: 'fire', scaling: 'atk', multiplier: 0.5, toughness: 5, bySummon: true });
    }
  }
  for (const u of api.allies(self)) if (isTeamUnit(u)) api.dispel(u, 'debuff', 1);
  healAll(ctx, 'talent', `${NAME} Fuyuan`);
  if (ctx.eidolon >= 4) {
    const team = api.allies(self).filter(isTeamUnit);
    const low = team.reduce((lo, u) => (u.hp < lo.hp ? u : lo), team[0] ?? self);
    api.heal(self, low, 0.4 * api.total(self, 'atk'), `${NAME} Redolence from Canopied Banquet`);
  }
}

/** Summon Fuyuan with `actions`, or add them to the one already there (max 5). */
function summonOrAdd(ctx: KitContext, actions: number): UnitState {
  const { api, self } = ctx;
  const existing = fuyuanOf(ctx);
  if (existing) {
    setActions(ctx, fuyuanActions(ctx) + actions);
    return existing;
  }
  const f = api.addSummon(self, {
    id: 'lingsha-rework.fuyuan',
    name: 'Fuyuan',
    spd: ctx.param('talent', 'spd'),
    label: `${NAME} Fuyuan`,
    tags: ['followUp', 'talent'],
    slot: 'talent',
    onTurn: () => {
      fuyuanAttack(ctx);
      const left = fuyuanActions(ctx) - 1;
      setActions(ctx, left);
      if (left <= 0) {
        const me = fuyuanOf(ctx);
        if (me) api.removeSummon(me);
      }
    },
  });
  self.data[FUYUAN_ID] = f.id;
  setActions(ctx, actions);
  return f;
}

export const lingshaRework: CharacterKit = {
  id: 'lingsha',
  name: NAME,
  rarity: 5,
  signatureLightCone: 'scent-alone-stays-true',
  path: 'abundance',
  element: 'fire',
  meta: {
    gameVersion: '5.0 beta (4.8.51)',
    releasedIn: '2.5',
    status: 'beta',
    sources: ['https://hsr.nanoka.cc/character/1222', 'https://static.nanoka.cc/hsr/4.8.51/en/character/1222.json'],
    guesses: [
      'The Break Effect of her Ultimate is a Contra-Break effect, so it is gone when Finality Chorus ends, although the text says 3 turns. The switch is BREAK_EFFECT_ENDS_WITH_CHORUS.',
    ],
    notes: [
      'BETA: the 5.0 rework ("enhanced" kit on nanoka, build 4.8.51 of 2026-12-25). Everything the rework does not change follows the live kit and its confirmed rules.',
      'Befog raises Break DMG taken, so it works for Contra-Break DMG too.',
      'Confirmed by lee 2026-12-25: In Finality: Contra-Break her Basic ATK and the 4 extra hits of E6 stay normal Fire DMG, because no text changes them.',
      'Confirmed by lee 2026-12-25: Ultimate: Befog, Break Effect +40% (in her state) and E2 come before its DMG, so they count for it.',
      'Confirmed by lee 2026-12-25: Every Contra-Break effect of her kit only works during Finality Chorus. The Break Effect of her Ultimate reaches every ally and memosprite for 3 of their own turns.',
      'Confirmed by lee 2026-12-25: E2: Break DMG +20% is the Break DMG increase of the formula, so it works for Weakness Break, Super Break and Contra-Break DMG.',
      'Confirmed by lee 2026-12-25: A4: every attack of an ally counts, also follow-ups and Fuyuan\'s own (it heals Lingsha). The attacker is healed first, then the ally with the lowest HP percentage at that moment. If that is the same ally, they are healed twice.',
      'Confirmed by lee 2026-12-25: A6: the CRIT Rate and CRIT DMG work whenever Fuyuan is on the field, in and outside of Finality Chorus.',
      'Confirmed by lee 2026-12-25: Auto-play: like the live kit (Skill with 2 or fewer Fuyuan actions, Ultimate when ready unless Fuyuan acts next), but in her state the Skill whenever there is a Skill Point.',
    ],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 1358.28, atk: 679.14, def: 436.59, spd: 98 },
  ultResource: { key: 'energy', label: 'Energy', cost: 110, max: 110 },

  abilities: {
    basic: {
      name: 'Votive Incense',
      text: "Deals Fire DMG equal to 100% of Lingsha's ATK to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10 });
        // A4 Sylvan Smoke: +10 Energy on Basic ATK.
        if (a.traces.a4) a.api.gainEnergy(a.self, 10);
      },
    },
    skill: {
      name: 'Smoke and Splendor',
      text:
        "Deals Fire DMG equal to 80% of Lingsha's ATK to all enemies and restores HP equal to 14% of her ATK plus 500 for all allies. " +
        'Summons Fuyuan (3 actions) or gives it 3 more (max 5), and Advances Fuyuan by 20%. Finality: Contra-Break: deals 120% Fire Contra-Break DMG instead.',
      tags: ['skill'],
      target: 'allEnemies',
      energy: 30,
      toughness: { main: 10, all: 10 },
      params: { dmg: skill(0.8), contraBreak: skill(1.2), heal: table(SKILL_HEAL_PCT), healFlat: table(SKILL_HEAL_FLAT), advance: flat(0.2) },
      run(a) {
        const { api, self } = a;
        for (const e of api.enemies(self)) strike(a, e, 'skill', a.param('skill', 'dmg'), a.param('skill', 'contraBreak'), 10);
        healAll(a, 'skill', `${NAME} Smoke and Splendor`);
        const f = summonOrAdd(a, a.param('talent', 'skillActions'));
        api.advanceAction(f, a.param('skill', 'advance'), self);
      },
    },
    ult: {
      name: 'Dripping Mistscape',
      text:
        'Inflicts Befog on all enemies for 2 turns (Break DMG taken +25%), deals Fire DMG equal to 150% of her ATK to all enemies and restores HP equal to ' +
        '12% of her ATK plus 480 for all allies. Fuyuan\'s action is Advanced by 100%. ' +
        'Finality: Contra-Break: first all allies gain Break Effect +40% for 3 turns (at most until Finality Chorus ends), and the DMG is 200% Fire Contra-Break DMG instead.',
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: { dmg: ult(1.5), heal: table(HEAL_PCT), healFlat: table(HEAL_FLAT), breakVuln: ult(0.25), turns: flat(2), advance: flat(1), contraBreak: skill(2), breakEffect: ult(0.4), beTurns: flat(3) },
      run(a) {
        const { api, self } = a;
        befogAll(a, a.param('ult', 'turns'));
        // "When using Ultimate": both team buffs come before the DMG.
        const team = (id: string, name: string, duration: number, modifier: StatModifier) => {
          for (const u of api.allies(self)) if (isTeamUnit(u)) api.addBuff(u, { id, name, kind: 'buff', duration, modifiers: [modifier] }, { source: self });
        };
        if (inState(self)) team(BREAK_EFFECT, 'Dripping Mistscape', a.param('ult', 'beTurns'), { stat: 'breakEffect', value: a.param('ult', 'breakEffect') });
        if (a.eidolon >= 2) team('lingsha-rework.e2', 'Leisure in Carmine Smokeveil', 3, { stat: 'breakDmgBoost', value: 0.2 });
        for (const e of api.enemies(self)) strike(a, e, 'ult', a.param('ult', 'dmg'), a.param('ult', 'contraBreak'), 20);
        healAll(a, 'ult', `${NAME} Dripping Mistscape`);
        const f = fuyuanOf(a);
        if (f) api.advanceAction(f, a.param('ult', 'advance'), self);
      },
    },
    talent: {
      name: 'Mistdance Manifest',
      text:
        'Fuyuan (SPD 90) launches a Follow-up ATK on its turn: Fire DMG equal to 75% of Lingsha\'s ATK to all enemies, plus 75% to one random enemy ' +
        '(prefers enemies with Toughness and a Fire Weakness). It dispels 1 debuff from all allies and restores HP equal to 12% of her ATK plus 480. ' +
        'Up to 5 actions; it leaves when they run out. Finality: Contra-Break: both hits deal 100% Fire Contra-Break DMG instead.',
      tags: ['followUp', 'talent'],
      target: 'allEnemies',
      energy: 0,
      toughness: { main: 10, all: 10 },
      params: {
        spd: flat(90),
        dmg: skill(0.75),
        bounce: skill(0.75),
        contraBreak: skill(1),
        contraBreakBounce: skill(1),
        heal: table(HEAL_PCT),
        healFlat: table(HEAL_FLAT),
        maxActions: flat(5),
        skillActions: flat(3),
      },
    },
    technique: {
      name: 'Wisps of Aurora',
      text: 'At the start of the next battle, Fuyuan is summoned and all enemies get Befog for 2 turns.',
      tags: [],
      target: 'none',
      params: { turns: flat(2) },
    },
  },

  traces: {
    minor: { breakEffect: 0.373, hpPct: 0.18, atkPct: 0.1 },
    a2: { name: 'Vermilion Waft', text: 'ATK + 25% of her Break Effect (max +50%) and Outgoing Healing + 10% of her Break Effect (max +20%).' },
    a4: { name: 'Sylvan Smoke', text: 'Basic ATK regenerates 10 more Energy. In Finality: Contra-Break, while Fuyuan is on the field, an ally who attacked and the ally with the lowest HP percentage heal for 4% of her ATK + 120.' },
    a6: {
      name: "Ember's Echo",
      text: 'While Fuyuan is on the field, CRIT Rate +50% and CRIT DMG +100%, and when an ally takes DMG or consumes HP and any character is at 60% HP or lower, Fuyuan attacks at once without using an action. Then 2 turns of cooldown.',
    },
  },

  eidolons: {
    1: { name: 'Bloom on Vileward Bouquet', text: 'Weakness Break Efficiency +50%. Weakness Broken enemies have 20% less DEF.' },
    2: { name: 'Leisure in Carmine Smokeveil', text: 'Her Ultimate gives all allies Break DMG +20% for 3 turns.' },
    3: { name: 'Shine of Floral Wick', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    4: { name: 'Redolence from Canopied Banquet', text: 'When Fuyuan acts, the ally with the lowest HP recovers HP equal to 40% of Lingsha\'s ATK.' },
    5: { name: 'Poise Atop Twists and Turns', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    6: {
      name: 'Arcadia Under Deep Seclusion',
      text: 'While Fuyuan is on the field, all enemies\' All-Type RES -20%. Each Fuyuan attack adds 4 hits of 50% of her ATK as Fire DMG (5 Toughness each) on random enemies, preferring ones with Toughness and a Fire Weakness.',
    },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const isAlly = (u: UnitState) => u.side === self.side;
    self.data[FINALITY_TRACE] = true;

    // Innate Trace.
    ctx.on('finalityChorusStart', () => { if (self.alive) setFinalityState(ctx, 'contraBreak'); });
    ctx.on('finalityChorusEnd', () => {
      setFinalityState(ctx, undefined);
      if (BREAK_EFFECT_ENDS_WITH_CHORUS) for (const u of api.allies(self, { includeDeparted: true })) api.removeBuff(u, BREAK_EFFECT);
    });

    // A2: ATK and Outgoing Healing from her own (unconverted) Break Effect, read live.
    if (ctx.traces.a2) {
      const ownBe = () => Math.max(0, api.getStat(self, 'breakEffect', undefined, { excludeConversion: true }));
      api.addAura(self, 'lingsha-rework.a2', (u) => u.id === self.id, [
        { stat: 'atkPct', value: () => Math.min(0.5, 0.25 * ownBe()), conversion: true },
        { stat: 'healBoost', value: () => Math.min(0.2, 0.1 * ownBe()), conversion: true },
      ]);
    }

    if (ctx.eidolon >= 1) {
      api.addAura(self, 'lingsha-rework.e1', (u) => u.id === self.id, [{ stat: 'breakEfficiency', value: 0.5 }]);
      api.addAura(self, 'lingsha-rework.e1.def', (u) => !isAlly(u), [{ stat: 'defReduction', value: (q) => (q.holder.broken ? 0.2 : 0) }]);
    }
    if (ctx.eidolon >= 6) {
      api.addAura(self, 'lingsha-rework.e6', (u) => !isAlly(u), [{ stat: 'resReduction', value: () => (fuyuanOf(ctx) ? 0.2 : 0) }]);
    }

    ctx.on('battleStart', () => {
      if (!ctx.techniqueUsed) return;
      summonOrAdd(ctx, ctx.param('talent', 'skillActions'));
      befogAll(ctx, ctx.param('technique', 'turns'));
    });

    // A4 in Finality: Contra-Break: the attacker, then the ally with the lowest HP percentage (possibly the same one).
    if (ctx.traces.a4) {
      ctx.on('afterAttack', ({ unit, hits }) => {
        if (!isAlly(unit) || !inState(self) || !fuyuanOf(ctx) || attackedEnemies(unit, hits).length === 0) return;
        const heal = (u: UnitState) => api.heal(self, u, 0.04 * api.total(self, 'atk') + 120, `${NAME} Sylvan Smoke`);
        heal(attackerOf(unit, hits));
        heal(api.allies(self).filter(isTeamUnit).reduce((low, u) => (hpPct(ctx, u) < hpPct(ctx, low) ? u : low), self));
      });
    }

    // A6: CRIT with Fuyuan.
    if (ctx.traces.a6) {
      api.addAura(self, 'lingsha-rework.a6', (u) => u.id === self.id, [
        { stat: 'critRate', value: () => (fuyuanOf(ctx) ? 0.5 : 0) },
        { stat: 'critDmg', value: () => (fuyuanOf(ctx) ? 1 : 0) },
      ]);
    }

    // A6 Ember's Echo: any ally CHARACTER's HP going down while a character is at 60% HP or lower (lee 2026-12-22:
    // memosprites never count, neither for the HP loss nor for the 60%).
    if (ctx.traces.a6) {
      let queued = false;
      ctx.on('hpReduced', ({ unit }) => {
        if (!isAlly(unit) || unit.kind !== 'character' || queued || !fuyuanOf(ctx) || api.getBuff(self, A6_COOLDOWN)) return;
        const low = api.allies(self).some((u) => u.kind === 'character' && u.hp / api.maxHp(u) <= 0.6 + 1e-9);
        if (!low) return;
        queued = true;
        api.addBuff(self, { id: A6_COOLDOWN, name: "Ember's Echo (cooldown)", kind: 'neutral', dispellable: false, duration: 2 }, { source: self });
        api.queueFollowUp(self, {
          label: `${NAME} Fuyuan (Ember's Echo)`,
          tags: ['followUp', 'talent'],
          run: () => {
            queued = false;
            if (fuyuanOf(ctx)) fuyuanAttack(ctx);
          },
        });
      });
    }
  },

  policy: {
    chooseAction(ctx) {
      // During Finality Chorus only her Skill deals Contra-Break DMG, her Basic ATK does not.
      if (ctx.api.sp > 0 && (fuyuanActions(ctx) <= 2 || inState(ctx.self))) return { slot: 'skill', target: autoTargetEnemy(ctx) };
      return { slot: 'basic', target: autoTargetEnemy(ctx) };
    },
    wantsUlt(ctx) {
      const f = fuyuanOf(ctx);
      return !f || ctx.api.turnOrder()[0]?.id !== f.id;
    },
  },
};
