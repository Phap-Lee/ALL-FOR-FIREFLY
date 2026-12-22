/**
 * Lingsha — 5★ Abundance, Fire. Archetype: Break-scaling healer with a summon that attacks. 2.5.
 * No rework and no EX Eidolon (nanoka 4.7 live = 4.7.55 beta).
 *
 * Shows:
 *  - A summon with an action COUNT (Fuyuan): her Skill summons it with 3 actions, or adds 3 (max 5) when
 *    it is already there, and Advances it by 20%. Each Fuyuan turn uses 1; at 0 it leaves the field.
 *  - A bounce that prefers some enemies ("prioritizes targets with Toughness above 0 and a Fire Weakness").
 *  - An emergency Follow-up from a trace (A6 Ember's Echo): when any ally's HP drops to 60% or lower,
 *    Fuyuan attacks at once without using an action, then the trace waits 2 turns.
 *  - Stat conversion that leaves converted Break Effect out (A2 Vermilion Waft, like Boothill's A2).
 *  - "Break DMG taken +X%" (Befog), the same filter as Gallagher's Besotted.
 */
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, UnitState } from '../../core/types';
import { pickRandom, isTeamUnit } from '../helpers';
import { autoTargetEnemy } from '../runtime';

const BEFOG = 'lingsha.befog';
const FUYUAN_COUNT = 'lingsha.fuyuanActions';
const A6_COOLDOWN = 'lingsha.embersEcho';
/** self.data keys */
const FUYUAN_ID = 'lingshaFuyuanId';

/** Heal tables (nanoka 4.7): the % of ATK and the flat part are not on a standard curve. Skill: */
const SKILL_HEAL_PCT = [0.1, 0.105, 0.11, 0.115, 0.12, 0.124, 0.128, 0.132, 0.136, 0.14, 0.144, 0.148, 0.152, 0.156, 0.16];
const SKILL_HEAL_FLAT = [105, 168, 215.25, 262.5, 294, 325.5, 349.125, 372.75, 396.375, 420, 443.625, 467.25, 490.875, 514.5, 538.125];
/** Ultimate and Fuyuan (same numbers): */
const HEAL_PCT = [0.08, 0.085, 0.09, 0.095, 0.1, 0.104, 0.108, 0.112, 0.116, 0.12, 0.124, 0.128, 0.132, 0.136, 0.14];
const HEAL_FLAT = [90, 144, 184.5, 225, 252, 279, 299.25, 319.5, 339.75, 360, 380.25, 400.5, 420.75, 441, 461.25];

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

/**
 * One Fuyuan attack (its own turn, or the A6 emergency one): AoE + a preferring bounce (E6: 4 more
 * bounces), dispel 1 debuff from every ally, heal every ally (E4: an extra heal for the lowest-HP ally).
 */
function fuyuanAttack(ctx: KitContext): void {
  const { api, self } = ctx;
  const tags = ['followUp', 'talent'] as const;
  const hit = (target: UnitState, multiplier: number, toughness: number) =>
    api.dealDamage({ source: self, target, label: 'Lingsha Fuyuan', slot: 'talent', tags: [...tags], element: 'fire', scaling: 'atk', multiplier, toughness, bySummon: true });
  for (const e of api.enemies(self)) hit(e, ctx.param('talent', 'dmg'), 10);
  const t = bounceTarget(ctx);
  if (t) hit(t, ctx.param('talent', 'bounce'), 10);
  if (ctx.eidolon >= 6) {
    for (let i = 0; i < 4; i++) {
      const b = bounceTarget(ctx);
      if (b) hit(b, 0.5, 5);
    }
  }
  for (const u of api.allies(self)) if (isTeamUnit(u)) api.dispel(u, 'debuff', 1);
  healAll(ctx, 'talent', 'Lingsha Fuyuan');
  if (ctx.eidolon >= 4) {
    const team = api.allies(self).filter(isTeamUnit);
    const low = team.reduce((lo, u) => (u.hp < lo.hp ? u : lo), team[0] ?? self);
    api.heal(self, low, 0.4 * api.total(self, 'atk'), 'Lingsha Redolence from Canopied Banquet');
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
    id: 'lingsha.fuyuan',
    name: 'Fuyuan',
    spd: ctx.param('talent', 'spd'),
    label: 'Lingsha Fuyuan',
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

export const lingsha: CharacterKit = {
  id: 'lingsha',
  name: 'Lingsha',
  rarity: 5,
  signatureLightCone: 'scent-alone-stays-true',
  path: 'abundance',
  element: 'fire',
  meta: {
    gameVersion: '4.7',
    releasedIn: '2.5',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1222',
      'https://static.nanoka.cc/hsr/4.7/en/character/1222.json',
      'https://honkai-star-rail.fandom.com/wiki/Lingsha',
      'https://honkai-star-rail.fandom.com/wiki/Mistdance_Manifest',
    ],
    notes: [
      'No rework ("enhanced") kit and no EX Eidolon on nanoka; 4.7 live and the 4.7.55 beta have the same numbers.',
      'Toughness (wiki): Basic ATK 10, Skill 10 to every enemy, Ultimate 20 to every enemy, Fuyuan 10 to every enemy + 10 on the bounce, E6 bounces 5 each. Every ability is 1 hit.',
      'Wiki: Befog cannot be dispelled. Fuyuan starts at SPD 90 with 3 actions, max 5; the Ultimate Advances it by 100% and the Skill by 20%.',
      'Wiki: A2 does not count Break Effect that comes from converting other stats (e.g. Trailblazer (Harmony) E4), so it reads Break Effect without conversion buffs.',
      'nanoka: E6 bounces deal 50% of her ATK each (an older wiki note says 40%; nanoka 4.7 is used).',
      'Fuyuan\'s damage, heals and dispels are logged as Lingsha\'s ("Lingsha Fuyuan"), like Numby for Topaz.',
      'Enemies here never put debuffs on allies, so Fuyuan\'s dispel does nothing in practice; it is still called.',
      'Confirmed by lee 2026-12-19: Fuyuan\'s bounce (and each E6 bounce) picks a random enemy among those that are not Broken, have Toughness above 0 and a Fire Weakness; if none, a random enemy.',
      'Confirmed by lee 2026-12-19: A Skill that summons a new Fuyuan also Advances it by 20% (the text gives the advance on every Skill).',
      'Confirmed by lee 2026-12-19: A6 Ember\'s Echo: checked whenever an ally\'s HP goes down (enemy hit, Fu Xuan\'s shared DMG, or paying HP); it triggers if ANY character is at 60% HP or lower right then. HP soaked fully by a Shield does not count.',
      'Confirmed by lee 2026-12-19: A6 Ember\'s Echo cooldown: "after 2 turns" counts Lingsha\'s own turns (a 2-turn cooldown buff on her).',
      'Confirmed by lee 2026-12-19: A6 emergency attack is queued like a Follow-up (it waits for the current action to end) and does everything a Fuyuan turn does except use an action.',
      'Confirmed by lee 2026-12-19: E1 DEF -20% applies to an enemy only while it is Weakness Broken (not a debuff that outlives the Break).',
      'Confirmed by lee 2026-12-19: E4 heal (40% ATK to the ally with the lowest current HP, not HP %) also comes with the A6 emergency attack.',
      'Confirmed by lee 2026-12-19: E2 Break Effect +40% for 3 turns counts down on each ally\'s own turns.',
      'Confirmed by lee 2026-12-19: Technique: Fuyuan starts with 3 actions (the normal Skill amount) and no 20% Advance.',
      'Confirmed by lee 2026-12-19: Default policy: Skill when there is a Skill Point and Fuyuan is gone or has 2 actions or fewer (so +3 is not lost to the cap of 5), else Basic ATK. Ultimate when ready, unless Fuyuan is the next unit to act (the 100% Advance would be wasted).',
      'Confirmed by lee 2026-12-22: the E4 heal can pick a memosprite (the ally target whose current HP is the lowest).',
      'Confirmed by lee 2026-12-22: A6 Ember\'s Echo looks at characters only: a memosprite losing HP or sitting at 60% HP or lower neither triggers it nor starts its cooldown.',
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
        "Deals Fire DMG equal to 80% of Lingsha's ATK to all enemies and restores HP equal to 14% of her ATK plus 420 for all allies. " +
        'Summons Fuyuan (3 actions) or gives it 3 more (max 5), and Advances Fuyuan by 20%.',
      tags: ['skill'],
      target: 'allEnemies',
      energy: 30,
      toughness: { main: 10, all: 10 },
      params: { dmg: skill(0.8), heal: table(SKILL_HEAL_PCT), healFlat: table(SKILL_HEAL_FLAT), advance: flat(0.2) },
      run(a) {
        const { api, self } = a;
        for (const e of api.enemies(self)) a.hit(e, a.param('skill', 'dmg'), { toughness: 10 });
        healAll(a, 'skill', 'Lingsha Smoke and Splendor');
        const f = summonOrAdd(a, a.param('talent', 'skillActions'));
        api.advanceAction(f, a.param('skill', 'advance'), self);
      },
    },
    ult: {
      name: 'Dripping Mistscape',
      text:
        'Inflicts Befog on all enemies for 2 turns (Break DMG taken +25%), deals Fire DMG equal to 150% of her ATK to all enemies and restores HP equal to ' +
        '12% of her ATK plus 360 for all allies. Fuyuan\'s action is Advanced by 100%.',
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: { dmg: ult(1.5), heal: table(HEAL_PCT), healFlat: table(HEAL_FLAT), breakVuln: ult(0.25), turns: flat(2), advance: flat(1) },
      run(a) {
        const { api, self } = a;
        befogAll(a, a.param('ult', 'turns'));
        for (const e of api.enemies(self)) a.hit(e, a.param('ult', 'dmg'), { toughness: 20 });
        healAll(a, 'ult', 'Lingsha Dripping Mistscape');
        const f = fuyuanOf(a);
        if (f) api.advanceAction(f, a.param('ult', 'advance'), self);
        // E2: all allies' Break Effect +40% for 3 turns.
        if (a.eidolon >= 2) {
          for (const u of api.allies(self)) {
            if (!isTeamUnit(u)) continue;
            api.addBuff(u, { id: 'lingsha.e2', name: 'Leisure in Carmine Smokeveil', kind: 'buff', duration: 3, modifiers: [{ stat: 'breakEffect', value: 0.4 }] }, { source: self });
          }
        }
      },
    },
    talent: {
      name: 'Mistdance Manifest',
      text:
        'Fuyuan (SPD 90) launches a Follow-up ATK on its turn: Fire DMG equal to 75% of Lingsha\'s ATK to all enemies, plus 75% to one random enemy ' +
        '(prefers enemies with Toughness and a Fire Weakness). It dispels 1 debuff from all allies and restores HP equal to 12% of her ATK plus 360. ' +
        'Up to 5 actions; it leaves when they run out.',
      tags: ['followUp', 'talent'],
      target: 'allEnemies',
      energy: 0,
      toughness: { main: 10, all: 10 },
      params: {
        spd: flat(90),
        dmg: skill(0.75),
        bounce: skill(0.75),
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
    a4: { name: 'Sylvan Smoke', text: 'Basic ATK regenerates 10 more Energy.' },
    a6: {
      name: "Ember's Echo",
      text: 'While Fuyuan is on the field, when an ally takes DMG or consumes HP and any character is at 60% HP or lower, Fuyuan attacks at once without using an action. Then 2 turns of cooldown.',
    },
  },

  eidolons: {
    1: { name: 'Bloom on Vileward Bouquet', text: 'Weakness Break Efficiency +50%. Weakness Broken enemies have 20% less DEF.' },
    2: { name: 'Leisure in Carmine Smokeveil', text: 'Her Ultimate gives all allies Break Effect +40% for 3 turns.' },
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

    // A2: ATK and Outgoing Healing from her own (unconverted) Break Effect, read live.
    if (ctx.traces.a2) {
      const ownBe = () => Math.max(0, api.getStat(self, 'breakEffect', undefined, { excludeConversion: true }));
      api.addAura(self, 'lingsha.a2', (u) => u.id === self.id, [
        { stat: 'atkPct', value: () => Math.min(0.5, 0.25 * ownBe()), conversion: true },
        { stat: 'healBoost', value: () => Math.min(0.2, 0.1 * ownBe()), conversion: true },
      ]);
    }

    if (ctx.eidolon >= 1) {
      api.addAura(self, 'lingsha.e1', (u) => u.id === self.id, [{ stat: 'breakEfficiency', value: 0.5 }]);
      api.addAura(self, 'lingsha.e1.def', (u) => !isAlly(u), [{ stat: 'defReduction', value: (q) => (q.holder.broken ? 0.2 : 0) }]);
    }
    if (ctx.eidolon >= 6) {
      api.addAura(self, 'lingsha.e6', (u) => !isAlly(u), [{ stat: 'resReduction', value: () => (fuyuanOf(ctx) ? 0.2 : 0) }]);
    }

    ctx.on('battleStart', () => {
      if (!ctx.techniqueUsed) return;
      summonOrAdd(ctx, ctx.param('talent', 'skillActions'));
      befogAll(ctx, ctx.param('technique', 'turns'));
    });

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
          label: "Lingsha Fuyuan (Ember's Echo)",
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
      if (ctx.api.sp > 0 && fuyuanActions(ctx) <= 2) return { slot: 'skill', target: autoTargetEnemy(ctx) };
      return { slot: 'basic', target: autoTargetEnemy(ctx) };
    },
    wantsUlt(ctx) {
      const f = fuyuanOf(ctx);
      return !f || ctx.api.turnOrder()[0]?.id !== f.id;
    },
  },
};
