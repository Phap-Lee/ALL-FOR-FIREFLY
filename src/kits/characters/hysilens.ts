/**
 * Hysilens — 5★ Nihility, Physical. Archetype: DoT enabler. Every ally attack leaves a DoT on the enemies it hits, and in
 * her Zone every DoT an enemy takes is answered with one more. 3.5. No rework and no EX Eidolon (nanoka 4.7 live = 4.7.55 beta).
 *
 * Shows (3.5 engine additions):
 *  - `api.triggerDot`: DoT DMG that is not a debuff's own turn-start tick, a number of times in one go (the Zone).
 *  - The `turnStartDots` event: all DoTs of an enemy's turn start have triggered, so the Zone comes after them.
 * And, with tools that were already there:
 *  - Counting DoT instances of any kind: the `damageDealt` event with the 'dot' tag (Break DoTs, kit DoTs, splashes).
 *  - A debuff "on every enemy while the Zone is up": put on at the deployment and on later arrivals, taken off with the Zone.
 *  - A pick between several debuffs that prefers the ones the enemy does not have yet (Talent, Technique, E1).
 */
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { BuffDef, CharacterKit, DamageTag, KitContext, RotationPolicy, StatModifier, UnitState } from '../../core/types';
import { isTeamUnit } from '../helpers';
import { odeScale, onOde } from '../odes';
import { applyDebuff, autoTargetEnemy, multiHit, pickRandom } from '../runtime';

const NAME = 'Hysilens';
/** Buff ids */
export const ZONE = 'hysilens.zone';
export const ZONE_DEBUFF = 'hysilens.zoneDebuff';
export const VULNERABILITY = 'hysilens.overtoneHum';
/** Ode to Ocean (Cyrene, 3.7): 60 Energy after her next attack. */
export const FLOWING_WARMTH = 'hysilens.flowingWarmth';
/** Label of the Zone's own DoT on the timeline. */
export const ZONE_DOT = 'Hysilens Maelstrom Rhapsody (Zone DoT)';
/** self.data keys: DoT instances taken by each enemy since the Zone last answered, and enemies this attack already rolled for. */
const TAKEN = 'hysilensDotsTaken';
const STRUCK = 'hysilensStruck';

export type SirenState = 'windShear' | 'bleed' | 'burn' | 'shock';
export const STATES: readonly SirenState[] = ['windShear', 'bleed', 'burn', 'shock'];
const STATE_NAMES: Record<SirenState, string> = { windShear: 'Wind Shear', bleed: 'Bleed', burn: 'Burn', shock: 'Shock' };
const STATE_ELEMENTS = { windShear: 'wind', bleed: 'physical', burn: 'fire', shock: 'lightning' } as const;
/** `extra` = E1's second set, which sits next to the normal ones. */
export const stateId = (s: SirenState, extra = false): string => `hysilens.${s}${extra ? '.e1' : ''}`;

export const zoneActive = (ctx: Pick<KitContext, 'api' | 'self'>): boolean => !!ctx.api.getBuff(ctx.self, ZONE);

/** Hits that are not (part of) an attack, so they do not trigger the Talent. */
const NOT_ATTACK: readonly DamageTag[] = ['dot', 'additional', 'break', 'superBreak', 'trueDmg', 'technique'];

/** One of the Talent's DoTs. Bleed: 20% of the enemy's Max HP, at most the same % of her ATK. Wind Shear stacks to 5. */
function stateDef(ctx: KitContext, s: SirenState, extra: boolean): BuffDef {
  return {
    id: stateId(s, extra), name: `${STATE_NAMES[s]} (Hysilens${extra ? ' E1' : ''})`, kind: 'debuff', duration: ctx.param('talent', 'turns'), flags: ['dot', s],
    maxStacks: s === 'windShear' ? ctx.param('talent', 'windShearStacks') : 1,
    dot: { element: STATE_ELEMENTS[s], multiplier: ctx.param('talent', 'dot'), scaling: 'atk', ...(s === 'bleed' ? { maxHpPct: ctx.param('talent', 'bleedHp') } : {}) },
  };
}

/** A random state the enemy does not have from this set yet; when it has all four, a random one (refresh, Wind Shear +1 stack). */
function inflict(ctx: KitContext, enemy: UnitState, chance: number, extra = false): boolean {
  const missing = STATES.filter((s) => !ctx.api.getBuff(enemy, stateId(s, extra)));
  const pick = pickRandom(ctx, missing.length > 0 ? [...missing] : [...STATES]);
  return !!pick && !!applyDebuff(ctx, enemy, stateDef(ctx, pick, extra), chance);
}

/** The Zone's debuff: ATK and DEF down (E4: All-Type RES down). It cannot be removed and is gone with the Zone. */
function pullIn(ctx: KitContext, enemy: UnitState): void {
  const modifiers: StatModifier[] = [
    { stat: 'atkPct', value: -ctx.param('ult', 'atkDown') },
    { stat: 'defReduction', value: ctx.param('ult', 'defDown') },
    ...(ctx.eidolon >= 4 ? [{ stat: 'resReduction' as const, value: 0.2 }] : []),
  ];
  ctx.api.addBuff(enemy, { id: ZONE_DEBUFF, name: 'Maelstrom Rhapsody', kind: 'debuff', dispellable: false, modifiers }, { source: ctx.self });
}

/** Deploy the Zone, or start its 3 turns over. A2: every deployment recovers 1 Skill Point. */
function deployZone(ctx: KitContext): void {
  const { api, self } = ctx;
  api.addBuff(self, { id: ZONE, name: 'Zone: Maelstrom Rhapsody', kind: 'neutral', dispellable: false, duration: ctx.param('ult', 'turns'), tick: 'holderTurnStart' }, { source: self });
  for (const e of api.enemies(self)) pullIn(ctx, e);
  if (ctx.traces.a2) api.gainSP(1, self);
}

/** "Triggers at the start of each turn or after one attack": 1 Physical DoT for each DoT instance taken, at most 8 (E6: 12) per enemy. */
function answerDots(ctx: KitContext, detonated: boolean): void {
  const { api, self } = ctx;
  const taken = self.data[TAKEN] as Map<string, number>;
  if (taken.size === 0) return;
  const counts = [...taken];
  taken.clear();
  if (!zoneActive(ctx)) return;
  const e6 = ctx.eidolon >= 6;
  const dot = { element: 'physical' as const, scaling: 'atk' as const, multiplier: ctx.param('ult', 'zoneDot') + (e6 ? 0.2 : 0) };
  for (const [id, n] of counts) {
    const enemy = api.unit(id);
    const zone = enemy?.alive ? api.getBuff(enemy, ZONE_DEBUFF) : undefined;
    if (enemy && zone) api.triggerDot(enemy, zone, dot, { label: ZONE_DOT, times: Math.min(n, e6 ? 12 : ctx.param('ult', 'cap')), detonated });
  }
}

/** A6: +15% DMG for each full 10% of Effect Hit Rate above 60%, up to 90%. */
export function pearls(ctx: KitContext): number {
  const steps = Math.floor((ctx.api.getStat(ctx.self, 'effectHitRate') - 0.6) / 0.1 + 1e-9);
  return Math.min(0.9, 0.15 * Math.max(0, steps));
}

/** Does an enemy worth it (the highest rank on the field) lack the Skill's debuff, or is it in its last turn? */
function skillIsDue(ctx: KitContext): boolean {
  const foes = ctx.api.enemies(ctx.self);
  const boss = Math.max(0, ...foes.map((e) => ctx.api.maxHp(e)));
  return foes.filter((e) => ctx.api.maxHp(e) >= 0.5 * boss).some((e) => (ctx.api.getBuff(e, VULNERABILITY)?.remaining ?? 0) <= 1);
}

const hysilensPolicy: RotationPolicy = {
  chooseAction(ctx) {
    if (ctx.api.sp > 0 && skillIsDue(ctx)) return { slot: 'skill' };
    return { slot: 'basic', target: autoTargetEnemy(ctx) };
  },
  wantsUlt: () => true,
};

export const hysilens: CharacterKit = {
  id: 'hysilens',
  name: NAME,
  rarity: 5,
  signatureLightCone: 'why-does-the-ocean-sing',
  path: 'nihility',
  element: 'physical',
  meta: {
    gameVersion: '4.7',
    releasedIn: '3.5',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1410',
      'https://static.nanoka.cc/hsr/4.7/en/character/1410.json',
      'https://honkai-star-rail.fandom.com/wiki/Maelstrom_Rhapsody',
      'https://honkai-star-rail.fandom.com/wiki/Sirenic_Serenade',
    ],
    notes: [
      'No rework ("enhanced") kit and no EX Eidolon on nanoka; 4.7 live and the 4.7.55 beta have the same numbers.',
      'Energy (nanoka sp_base): Basic 20, Skill 30, Ultimate 5. Toughness (nanoka show_stance_list / 3): Basic 10, Skill 10 to all, Ultimate 20 to all.',
      'Wiki: the Zone\'s ATK and DEF reduction is a debuff that cannot be removed; the Zone\'s DoT comes after all other DoTs of that moment; Wind Shear stacks up to 5 times; E1\'s 116% leaves out Weakness Break DoTs.',
      'Her Technique starts no fight by hitting (nanoka: a Special Dimension), so it reduces no Toughness.',
      'Knock-downs are not simulated, so "when Hysilens gets knocked down, the Zone is dispelled" never happens.',
      'Confirmed by lee 2026-12-22: Policy: Skill when there is a Skill Point and an important enemy (at least half the Max HP of the biggest one) lacks the "DMG taken +20%" debuff or has 1 turn of it left; else Basic ATK. Ultimate as soon as it is ready.',
      'Confirmed by lee 2026-12-22: Talent, who triggers it: every attack by any ally target: characters (herself too), memosprites, summons, follow-ups and Ultimates. DoTs, Additional DMG, Break and Super Break DMG, True DMG and Technique DMG are not attacks.',
      'Confirmed by lee 2026-12-22: Talent, how often: once per attack for each enemy hit, at the first hit on that enemy, so a Kafka Skill detonates the DoT it just caused.',
      'Flagged by lee and checked 2026-12-22 (wiki: "Wind Shear can stack up to 5 times"): Talent, which state: a random one of the four that this enemy does not have FROM HYSILENS yet (another character\'s Shock does not count). With all four on it, a random one is refreshed; Wind Shear then also gains 1 stack.',
      'Confirmed by lee 2026-12-22: Talent: her four DoTs have their own ids, so they sit next to Kafka\'s Shock, Black Swan\'s Arcana and the Break DoTs. Her ATK is read when a DoT triggers, not when it was applied (the sim\'s DoT rule).',
      'Confirmed by lee 2026-12-22: Zone DoT, what is counted: every DoT damage instance: Break DoTs, kit DoTs, detonations and Arcana\'s splash on adjacent enemies, from any ally. 5 stacks of Wind Shear are 1 instance. Her Zone DoT itself is not counted.',
      'Confirmed by lee 2026-12-22: Zone DoT, when: after the DoTs at the start of an enemy\'s turn (before it recovers from Weakness Break) and after each attack by an ally target, for every enemy that took DoTs in that moment. The limit of 8 (E6: 12) is per enemy and per moment.',
      'Confirmed by lee 2026-12-22: Zone DoT: it is DoT DMG from Hysilens (DoT bonuses, her A6 and E1 count, no CRIT), and it can cause Arcana like any other DoT. Black Swan\'s limit of 3 stacks per attack was in her old kit; the rework the sim uses has none.',
      'Confirmed by lee 2026-12-22: The Zone\'s debuff has no Effect RES roll, reaches enemies that arrive later, and counts as a debuff Hysilens applied (for her light cone too). For Acheron it is part of the one Slashed Dream per action or per group of arrivals.',
      'Confirmed by lee 2026-12-22: The Zone lasts until the start of her 3rd turn after the deployment. A new Ultimate starts the 3 turns over; it does not add up.',
      'Confirmed by lee 2026-12-22: The Gladius of Conquest (A2): the Zone at the start of combat uses the Ultimate\'s level and also recovers 1 Skill Point.',
      'Confirmed by lee 2026-12-22: Ultimate order: Zone first (its DEF cut already counts for the hits), then the 200% hits with the Talent\'s DoTs, then all DoTs at 150% (A4), then the Zone DoTs for those.',
      'Confirmed by lee 2026-12-22: The Bubble of Banquets (A4) detonates every DoT on every enemy, other allies\' and Break DoTs too.',
      'Confirmed by lee 2026-12-22: The Fiddle of Pearls (A6): only full 10% steps count (89% Effect Hit Rate = 2 steps), read live, for all her DMG. E2 gives allies the same number, read from HER Effect Hit Rate; memosprites get it too.',
      'Confirmed by lee 2026-12-22: Skill: the "DMG taken +20%" roll comes before the damage, so the Skill already profits. It works for DMG from everyone.',
      'Confirmed by lee 2026-12-22: Skill and Ultimate are one hit each (a placeholder: neither the wiki nor nanoka lists a hit split); Basic ATK is 50% + 50%.',
      'Confirmed by lee 2026-12-22: Technique on: each enemy gets 2 different states, each with its own 100% base chance roll. Enemies of later waves and replacements get none.',
      'Confirmed by lee 2026-12-22: E1: 116% sits in the "X% of the original DMG" bucket and counts for DoTs of all allies, not for Break DoTs (wiki). The extra state is a second set of the same four with the same "missing one first" rule, rolled only when the Talent\'s first roll landed; not for the Technique.',
      'Confirmed by lee 2026-12-22: E4 (All-Type RES -20%) is part of the Zone\'s debuff. E6: the multiplier goes from 80% to 100% of ATK (added, not x1.2).',
      'Confirmed by lee 2026-12-22: Talent on a multi-hit attack: the state lands right after the first hit, so that first hit does not profit from it yet ("vs debuffed enemies" bonuses), the later hits do.',
      'Ode to Ocean (3.7) works only with Cyrene in the team. Its text is in her Memosprite Skill, its rules are in the notes of cyrene.ts.',
    ],
    guesses: [],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 1203.048, atk: 601.524, def: 485.1, spd: 102 },
  ultResource: { key: 'energy', label: 'Energy', cost: 110, max: 110 },

  abilities: {
    basic: {
      name: 'Aeolian Mode: Echoes in Still Waters',
      text: "Deals Physical DMG equal to 100% of Hysilens's ATK to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1) },
      run(a) {
        multiHit(a, a.target, a.param('basic', 'dmg'), [0.5, 0.5], { toughness: 10 });
      },
    },
    skill: {
      name: 'Overtone Hum: Chorus After Dark Tides',
      text: "100% base chance to increase the DMG taken by all enemies by 20% for 3 turns, and deals Physical DMG equal to 140% of Hysilens's ATK to all enemies.",
      tags: ['skill'],
      target: 'allEnemies',
      energy: 30,
      toughness: { main: 10, all: 10 },
      params: {
        dmg: skill(1.4),
        vuln: table([0.1, 0.11, 0.12, 0.13, 0.14, 0.15, 0.1625, 0.175, 0.1875, 0.2, 0.21, 0.22, 0.23, 0.24, 0.25]),
        chance: flat(1),
        turns: flat(3),
      },
      run(a) {
        const foes = a.api.enemies(a.self);
        for (const t of foes) {
          applyDebuff(a, t, { id: VULNERABILITY, name: 'Overtone Hum', kind: 'debuff', duration: a.param('skill', 'turns'), modifiers: [{ stat: 'vulnerability', value: a.param('skill', 'vuln') }] }, a.param('skill', 'chance'));
        }
        for (const t of foes) a.hit(t, a.param('skill', 'dmg'), { toughness: 10 });
      },
    },
    ult: {
      name: 'Maelstrom Rhapsody',
      text:
        "Deploys a Zone for 3 turns that reduces enemies' ATK by 15% and DEF by 25%, and deals Physical DMG equal to 200% of Hysilens's ATK to all enemies. For every DoT an enemy in the Zone takes, " +
        "she deals Physical DoT equal to 80% of her ATK to it, at the start of each turn or after an ally target's attack, up to 8 times.",
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: {
        dmg: ult(2),
        atkDown: flat(0.15),
        defDown: table([0.15, 0.16, 0.17, 0.18, 0.19, 0.2, 0.2125, 0.225, 0.2375, 0.25, 0.26, 0.27, 0.28, 0.29, 0.3]),
        zoneDot: table([0.32, 0.3728, 0.4256, 0.4784, 0.5312, 0.584, 0.632, 0.68, 0.74, 0.8, 0.84, 0.88, 0.92, 0.96, 1]),
        cap: flat(8),
        turns: flat(3),
      },
      run(a) {
        const { api, self } = a;
        deployZone(a);
        const foes = api.enemies(self);
        for (const t of foes) a.hit(t, a.param('ult', 'dmg'), { toughness: 20 });
        if (a.traces.a4) for (const t of foes) if (t.alive) api.detonateDots(t, 1.5, { by: self, label: 'Hysilens The Bubble of Banquets' });
      },
    },
    talent: {
      name: 'Sirenic Serenade',
      text:
        "When an ally target attacks, 100% base chance to inflict the hit enemy with Wind Shear, Bleed, Burn or Shock (a different state first) for 2 turns: DoT equal to 25% of Hysilens's ATK " +
        "at the start of each turn. Bleed: 20% of the enemy's Max HP, up to 25% of her ATK.",
      tags: [],
      target: 'none',
      params: {
        dot: table([0.1, 0.1165, 0.133, 0.1495, 0.166, 0.1825, 0.1975, 0.2125, 0.23125, 0.25, 0.2625, 0.275, 0.2875, 0.3, 0.3125]),
        bleedHp: flat(0.2),
        chance: flat(1),
        turns: flat(2),
        windShearStacks: flat(5),
      },
    },
    technique: {
      name: "At Ocean's Abode",
      text: 'After entering combat, 100% base chance to inflict each enemy with 2 of Wind Shear, Bleed, Burn and Shock, the same as those of the Talent.',
      tags: [],
      target: 'allEnemies',
      params: { chance: flat(1), states: flat(2) },
    },
  },

  traces: {
    minor: { spdFlat: 14, atkPct: 0.18, effectHitRate: 0.1 },
    a2: { name: 'The Gladius of Conquest', text: 'At the start of combat, deploys the Zone of her Ultimate for 3 turns. Whenever she deploys a Zone, recovers 1 Skill Point.' },
    a4: { name: 'The Bubble of Banquets', text: 'When using the Ultimate, all DoTs on the enemies immediately produce DMG equal to 150% of their original DMG.' },
    a6: { name: 'The Fiddle of Pearls', text: 'For every 10% of Effect Hit Rate above 60%, DMG dealt +15%, up to +90%.' },
  },

  eidolons: {
    1: {
      name: 'You Ask Why Hearts Cry',
      text: 'While Hysilens is on the field, the DoT dealt by ally targets is 116% of the original. When her Talent inflicts a state, 100% base chance to inflict 1 more, which can coexist with the ones already there.',
    },
    2: { name: 'Tell Me Why Waves Roar High', text: 'While the Zone is active, the DMG Boost of "The Fiddle of Pearls" applies to all allies.' },
    3: { name: 'Why Do Lights Bid Goodbye', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    4: { name: 'Lo, How Time Flows By', text: 'While the Zone is active, All-Type RES of all enemies -20%.' },
    5: { name: 'In Ablution, I Hum and Sigh', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    6: { name: 'When to Return From Where You Lie', text: "The Zone's Physical DoT can trigger up to 12 times, and its multiplier increases by 20%." },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const taken = new Map<string, number>();
    const struck = new Set<string>();
    self.data[TAKEN] = taken;
    self.data[STRUCK] = struck;
    const isFoe = (u: UnitState) => u.side !== self.side;

    // A6, and E2: for every ally while the Zone is up.
    if (ctx.traces.a6) {
      api.addAura(self, 'hysilens.pearls', (u) => u.side === self.side && (u.id === self.id || (ctx.eidolon >= 2 && isTeamUnit(u))), [
        { stat: 'dmgBoost', value: (q) => (q.holder.id === self.id || zoneActive(ctx) ? pearls(ctx) : 0) },
      ]);
    }

    ctx.on('battleStart', () => {
      if (ctx.traces.a2) deployZone(ctx);
      if (!ctx.techniqueUsed) return;
      for (const e of api.enemies(self)) for (let i = 0; i < ctx.param('technique', 'states'); i++) inflict(ctx, e, ctx.param('technique', 'chance'));
    });

    // The Zone: late arrivals get the debuff, and everyone loses it when the Zone ends.
    ctx.on('unitSpawned', ({ unit }) => {
      if (isFoe(unit) && zoneActive(ctx)) pullIn(ctx, unit);
    });
    ctx.on('buffRemoved', ({ buff }) => {
      if (buff.def.id !== ZONE || buff.holderId !== self.id) return;
      for (const e of api.enemies(self)) api.removeBuff(e, ZONE_DEBUFF);
      taken.clear();
    });

    // Talent: once per attack for each enemy, at its first hit.
    const newAttack = () => struck.clear();
    ctx.on('beforeAction', newAttack);
    ctx.on('beforeAttack', newAttack);
    ctx.on('summonTurnStart', newAttack);
    ctx.on('afterHit', ({ result }) => {
      const { source, target, tags } = result.request;
      if (isFoe(source) || !isFoe(target) || !target.alive || struck.has(target.id) || tags.some((t) => NOT_ATTACK.includes(t))) return;
      struck.add(target.id);
      if (inflict(ctx, target, ctx.param('talent', 'chance')) && ctx.eidolon >= 1) inflict(ctx, target, 1, true);
    });

    // E1: 116% of the original DMG for kit DoTs (Weakness Break DoTs fire no beforeHit, and do not get it).
    if (ctx.eidolon >= 1) {
      ctx.on('beforeHit', ({ req }) => {
        if (!isFoe(req.source) && req.tags.includes('dot')) req.finalMultiplier = (req.finalMultiplier ?? 1) + 0.16;
      });
    }

    // Ode to Ocean (Cyrene, 3.7). Before the Zone's own afterAttack below, so the Zone also answers these DoTs.
    onOde(ctx, () => api.addBuff(self, { id: FLOWING_WARMTH, name: 'Flowing Warmth', kind: 'buff', dispellable: false }, { source: self }));
    api.addAura(self, 'hysilens.ode', (u) => u.id === self.id && odeScale(ctx) > 0, [{ stat: 'dmgBoost', value: () => 1.2 * odeScale(ctx) }]);
    ctx.on('afterAttack', ({ unit, slot, targets }) => {
      if (unit.id !== self.id || odeScale(ctx) <= 0) return;
      if (api.getBuff(self, FLOWING_WARMTH)) {
        api.removeBuff(self, FLOWING_WARMTH);
        api.gainEnergy(self, 60);
      }
      const share = slot === 'basic' ? 0.6 : slot === 'skill' ? 0.8 : 0;
      if (share > 0) for (const t of targets) if (isFoe(t) && t.alive) api.detonateDots(t, share * odeScale(ctx), { by: self, label: 'Ode to Ocean' });
    });

    // The Zone counts every DoT an enemy takes (not its own) and answers at the turn start or after the attack.
    ctx.on('damageDealt', ({ result }) => {
      const { target, tags, dotId } = result.request;
      if (!tags.includes('dot') || dotId === ZONE_DEBUFF || !isFoe(target) || !zoneActive(ctx)) return;
      taken.set(target.id, (taken.get(target.id) ?? 0) + 1);
    });
    ctx.on('turnStartDots', () => answerDots(ctx, false));
    ctx.on('afterAttack', ({ unit }) => {
      newAttack();
      if (!isFoe(unit)) answerDots(ctx, true);
    });
  },

  policy: hysilensPolicy,
};
