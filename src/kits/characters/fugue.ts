/**
 * Fugue — 5★ Nihility, Fire. Archetype: Break support. Her Skill gives one ally "Foxian Prayer" (Break
 * Effect, and Toughness damage against enemies WITHOUT the matching Weakness at 50%) and enters "Torrid
 * Scorch" (Blast Enhanced Basic ATK, DEF Reduction on enemies the Foxian Prayer ally attacks). Her Talent
 * gives every enemy a second Toughness bar ("Cloudflame Luster") and turns ally attacks on Broken enemies
 * into Super Break DMG. 2.7. No rework and no EX Eidolon (nanoka 4.7 live = 4.7.55 beta).
 *
 * Shows (2.7 engine additions):
 *  - Toughness damage against enemies without the Weakness, as a stat (`weaknessIgnoreToughness` 0.5 on
 *    Foxian Prayer): the engine applies it to every hit of the holder that is not already ignoring Weakness.
 *  - A second Toughness bar (`api.setExtraToughness`): reduced only while the enemy is Broken, by any
 *    element; at 0 the enemy is Weakness Broken again (`weaknessBreak`, then `extraToughnessDepleted`).
 *  - Super Break once per attack per Broken enemy (like the Harmony Trailblazer's Backup Dancer).
 */
import { basic, flat, skill, table } from '../../core/scaling';
import type { BuffDef, CharacterKit, DamageResult, KitContext, RotationPolicy, StatModifier, UnitState } from '../../core/types';
import { attackedEnemies, convertsUnbroken, superBreakToughness } from '../helpers';
import { applyDebuff, autoTargetEnemy } from '../runtime';

const NAME = 'Fugue';
const TORRID = 'fugue.torridScorch';
const FOXIAN = 'fugue.foxianPrayer';
const DEF_DOWN = 'fugue.defReduction';
const PHECDA = 'fugue.phecdaPrimordia';
export const CLOUDFLAME = 'fugue.cloudflame';
/** self.data keys. */
const A4_DONE = 'fugueA4Done';

/** Ultimate hit split (wiki): 60% + 10% + 10% + 10% + 10% (Toughness split the same way). */
const ULT_SPLIT = [0.6, 0.1, 0.1, 0.1, 0.1];

export const inTorridScorch = (self: UnitState): boolean => self.buffs.some((b) => b.def.id === TORRID);
export const hasFoxianPrayer = (u: UnitState, fugue: UnitState): boolean => u.buffs.some((b) => b.def.id === FOXIAN && b.sourceId === fugue.id);

/**
 * Skill target: the ally in data.skillTargetId (picked in the team planner), else the teammate with the highest Break Effect (highest ATK on
 * a tie), else Fugue herself.
 */
export function fugueTarget(ctx: KitContext): UnitState {
  const { api, self } = ctx;
  const others = api.allies(self).filter((u) => u.id !== self.id && u.kind === 'character');
  const preferred = self.data.skillTargetId as string | undefined;
  const score = (u: UnitState) => [api.getStat(u, 'breakEffect'), api.total(u, 'atk')] as const;
  const best = others.reduce<UnitState | undefined>((b, u) => {
    if (!b) return u;
    const [be, atk] = score(u);
    const [bbe, batk] = score(b);
    return be > bbe + 1e-9 || (Math.abs(be - bbe) <= 1e-9 && atk > batk) ? u : b;
  }, undefined);
  return others.find((u) => u.id === preferred) ?? best ?? self;
}

/** The DEF Reduction of her Skill (Torrid Scorch and Technique share it). */
function defDown(ctx: KitContext): BuffDef {
  return {
    id: DEF_DOWN, name: 'DEF Reduction (Torrid Scorch)', kind: 'debuff', duration: ctx.param('skill', 'defTurns'),
    modifiers: [{ stat: 'defReduction', value: ctx.param('skill', 'defDown') }],
  };
}

/** Foxian Prayer: Break Effect, 50% Toughness vs enemies without the Weakness, E1 WBE +50%, E4 Break DMG +20%. */
function foxianDef(ctx: KitContext): BuffDef {
  const modifiers: StatModifier[] = [
    { stat: 'breakEffect', value: ctx.param('skill', 'be') },
    { stat: 'weaknessIgnoreToughness', value: ctx.param('skill', 'offWeakness') },
  ];
  if (ctx.eidolon >= 1) modifiers.push({ stat: 'breakEfficiency', value: 0.5 });
  if (ctx.eidolon >= 4) modifiers.push({ stat: 'breakDmgBoost', value: 0.2 });
  return { id: FOXIAN, name: 'Foxian Prayer', kind: 'buff', dispellable: false, modifiers };
}

function clearFoxian(ctx: KitContext): void {
  for (const u of ctx.api.allies(ctx.self, { includeDeparted: true })) {
    if (hasFoxianPrayer(u, ctx.self)) ctx.api.removeBuff(u, FOXIAN);
  }
}

/** Skill when Torrid Scorch is down (and there is a Skill Point); Enhanced Basic ATK while it is up. */
const fuguePolicy: RotationPolicy = {
  chooseAction(ctx) {
    const target = autoTargetEnemy(ctx);
    if (inTorridScorch(ctx.self)) return { slot: 'enhancedBasic', target };
    if (ctx.api.sp > 0) return { slot: 'skill', target: fugueTarget(ctx) };
    return { slot: 'basic', target };
  },
  wantsUlt: () => true,
};

export const fugue: CharacterKit = {
  id: 'fugue',
  name: NAME,
  rarity: 5,
  signatureLightCone: 'long-road-leads-home',
  path: 'nihility',
  element: 'fire',
  meta: {
    gameVersion: '4.7',
    releasedIn: '2.7',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1225',
      'https://static.nanoka.cc/hsr/4.7/en/character/1225.json',
      'https://honkai-star-rail.fandom.com/wiki/Virtue_Beckons_Bliss',
      'https://honkai-star-rail.fandom.com/wiki/Solar_Splendor_Shines_Upon_All',
      'https://honkai-star-rail.fandom.com/wiki/Fortune_Follows_Where_Virtue_Spreads',
      'https://honkai-star-rail.fandom.com/wiki/Percipient_Shine',
    ],
    notes: [
      'No rework ("enhanced") kit and no EX Eidolon on nanoka; 4.7 live and the 4.7.55 beta have the same numbers.',
      'Toughness (nanoka show_stance_list / 3): Basic ATK 10; Enhanced Basic ATK 10 main / 5 adjacent; Ultimate 20 to every enemy, ignoring Weakness Type. Skill none.',
      'Energy (nanoka): Basic ATK and Enhanced Basic ATK 20, Skill 30, Ultimate 5. Max Energy 130. The Enhanced Basic ATK recovers 1 Skill Point like a Basic ATK.',
      'Wiki: the Ultimate is 5 hits, 60% + 10% + 10% + 10% + 10%.',
      'Wiki: Torrid Scorch and Foxian Prayer go together: when one is removed, so is the other.',
      'Wiki: if Fugue is knocked down, Cloudflame Luster disappears from every enemy (knock-downs are not simulated: HP never drops below 1).',
      'The Ultimate ignores Weakness Type at full value, so Foxian Prayer\'s 50% never applies to it (they do not stack).',
      'Weakness Break Efficiency is capped at a total x3 (the 2.7 patch raised the cap; lee confirmed x3 in 2026-12-16).',
      'Confirmed by lee 2026-12-20: Basic ATK 1 hit; Enhanced Basic ATK 1 hit on the main target + 1 on each adjacent target.',
      'Confirmed by lee 2026-12-20: Cloudflame Luster (Exo-Toughness) goes on every enemy at battle start, new waves and respawns (40% of Max Toughness). It only takes Toughness damage while the enemy is Broken, from hits of ANY element at 100% (no Weakness or Foxian Prayer needed), and those hits also give Super Break. The Breaking hit carries no leftover into it; later hits of the same attack reduce it. It refills when the enemy recovers.',
      'Confirmed by lee 2026-12-20: emptying Cloudflame Luster is a REAL Weakness Break: Break DMG of the hit\'s element from that attacker (full Max Toughness), 25% delay, the attacker\'s Break debuff (150% base chance x (1 + EHR) vs Effect RES and Debuff RES, like every Break debuff), and every "on Weakness Break" effect (her A2/A6/E2, Rappa, Long Road Leads Home, the Harmony Trailblazer, Boothill, Firefly E2, Himeko, Thief of Shooting Meteor). The hit that empties it also converts into Super Break.',
      'Confirmed by lee 2026-12-20: Talent Super Break: once per attack per Broken enemy, attacker\'s element (all Super Break uses the attacker\'s element), every ally attack incl. hers and summons\'. Rappa\'s Talent hit (it reduces Toughness) converts too.',
      'Confirmed by lee 2026-12-20: Foxian Prayer\'s 50% does not stack with other Weakness-ignoring Toughness (the higher rate is used: 100% for Rappa Talent/Technique, her Ultimate; 50% for Rappa\'s Enhanced Basic ATK). Its DEF Reduction rolls once per enemy hit per attack with her live EHR, 2 turns, refreshed.',
      'Confirmed by lee 2026-12-20: Torrid Scorch lasts 3 of her turns (Skill, EBA, EBA, Skill), Foxian Prayer moves with the newest target and ends with it, neither dispellable; the Skill can target herself; A4 refunds 1 SP after her first Skill.',
      'Confirmed by lee 2026-12-20: A6 on any Break (Cloudflame Breaks too), excludes Fugue and summons, 220% check on her live Break Effect when each stack is added, both stacks refresh at the newest tier. A2 fixed 15%, ally Breaks only (Cloudflame Breaks too). E2 3 Energy per Break (ERR-boosted), 24% advance for all ally characters incl. her. E6 Foxian Prayer on every ally character incl. her (her own +50% WBE stacks with E1\'s).',
      'Confirmed by lee 2026-12-20: Technique 40% advance + the Skill\'s DEF Reduction on all enemies (100% base chance, 2 turns). Default policy: Skill when Torrid Scorch is down (highest Break Effect teammate or data.skillTargetId, picked in the team planner), Enhanced Basic ATK while it is up, Ultimate when ready.',
    ],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 1125.432, atk: 582.12, def: 557.865, spd: 102 },
  ultResource: { key: 'energy', label: 'Energy', cost: 130, max: 130 },
  buffTarget: { uses: 'Skill', auto: 'highest Break Effect' },

  abilities: {
    basic: {
      name: 'Radiant Streak',
      text: "Deals Fire DMG equal to 100% of Fugue's ATK to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      canUse: (ctx) => !inTorridScorch(ctx.self),
      run(a) {
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10 });
      },
    },
    enhancedBasic: {
      name: 'Fiery Caress',
      text: "Deals Fire DMG equal to 100% of Fugue's ATK to one designated enemy and Fire DMG equal to 50% of Fugue's ATK to adjacent targets.",
      tags: ['basic'],
      target: 'blast',
      energy: 20,
      sp: 1,
      toughness: { main: 10, adjacent: 5 },
      params: { dmg: basic(1.0), adj: basic(0.5) },
      canUse: (ctx) => inTorridScorch(ctx.self),
      run(a) {
        const { api, self } = a;
        const main = a.target.side !== self.side ? a.target : autoTargetEnemy(a);
        if (!main) return;
        const adjacent = api.adjacent(main);
        a.hit(main, a.param('enhancedBasic', 'dmg'), { toughness: 10 });
        for (const adj of adjacent) if (adj.alive) a.hit(adj, a.param('enhancedBasic', 'adj'), { toughness: 5 });
      },
    },
    skill: {
      name: 'Virtue Beckons Bliss',
      text:
        'Grants one designated ally "Foxian Prayer" and enters "Torrid Scorch" for 3 turns (counting down at the start of her turns). Foxian Prayer: Break Effect +30%, and Toughness ' +
        'reduction against enemies without the matching Weakness at 50% of the normal amount (does not stack with other Weakness-ignoring effects). In Torrid Scorch her Basic ATK is ' +
        'enhanced, and every time the Foxian Prayer ally attacks, the attacked enemies have a 100% base chance to get DEF -18% for 2 turns.',
      tags: [],
      target: 'singleAlly',
      energy: 30,
      params: {
        turns: flat(3),
        be: skill(0.3),
        defChance: flat(1),
        defDown: table([0.08, 0.09, 0.1, 0.11, 0.12, 0.13, 0.1425, 0.155, 0.1675, 0.18, 0.19, 0.2, 0.21, 0.22, 0.23]),
        defTurns: flat(2),
        offWeakness: flat(0.5),
      },
      run(a) {
        const { api, self } = a;
        const target = a.target.side === self.side ? a.target : self;
        // Only the newest target keeps Foxian Prayer (E6: every ally while Torrid Scorch is up).
        clearFoxian(a);
        api.addBuff(self, { id: TORRID, name: 'Torrid Scorch', kind: 'buff', dispellable: false, duration: a.param('skill', 'turns'), tick: 'holderTurnStart' }, { source: self });
        const def = foxianDef(a);
        const holders = a.eidolon >= 6 ? api.allies(self).filter((u) => u.kind === 'character' || u.kind === 'memosprite') : [target];
        if (!holders.includes(target)) holders.push(target);
        for (const u of holders) api.addBuff(u, def, { source: self });
        // A4: the first Skill of the battle recovers 1 Skill Point.
        if (a.traces.a4 && !self.data[A4_DONE]) {
          self.data[A4_DONE] = true;
          api.gainSP(1, self);
        }
      },
    },
    ult: {
      name: 'Solar Splendor Shines Upon All',
      text:
        "Deals Fire DMG equal to 200% of Fugue's ATK to all enemies. This attack ignores Weakness Type to reduce all enemies' Toughness, and Breaking a Weakness triggers the Fire Weakness Break effect.",
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: { dmg: skill(2.0) },
      run(a) {
        const { api, self } = a;
        for (const part of ULT_SPLIT) {
          for (const e of api.enemies(self)) {
            if (e.alive) a.hit(e, a.param('ult', 'dmg') * part, { toughness: 20 * part, ignoreWeakness: true });
          }
        }
        // E2: all allies advance 24%.
        if (a.eidolon >= 2) for (const u of api.allies(self)) if (u.kind === 'character' || u.kind === 'memosprite') api.advanceAction(u, 0.24, self);
      },
    },
    talent: {
      name: 'Fortune Follows Where Virtue Spreads',
      text:
        'While Fugue is on the field, enemies get "Cloudflame Luster" equal to 40% of their Max Toughness: once their Toughness is 0 it can keep being reduced, and at 0 the enemy takes ' +
        'Weakness Break DMG again. After allies attack Weakness Broken enemies, converts the Toughness reduction of the attack into 1 instance of 100% Super Break DMG.',
      tags: ['superBreak'],
      target: 'allEnemies',
      params: { superBreak: skill(1.0), cloudflame: flat(0.4) },
    },
    technique: {
      name: 'Percipient Shine',
      text: "Entering battle: Fugue's action advances by 40%, and every enemy has a 100% base chance to get the Skill's DEF Reduction for 2 turns.",
      tags: [],
      target: 'allEnemies',
      params: { chance: flat(1), turns: flat(2), advance: flat(0.4) },
    },
  },

  traces: {
    minor: { spdFlat: 14, breakEffect: 0.24, hpPct: 0.1 },
    a2: { name: 'Verdantia Renaissance', text: 'After ally targets break weakness, additionally delays the action of the enemy target by 15%.' },
    a4: { name: 'Sylvan Enigma', text: "Increases this unit's Break Effect by 30%. After using Skill for the first time, immediately recovers 1 Skill Point." },
    a6: {
      name: 'Phecda Primordia',
      text:
        "When an enemy target's Weakness gets broken, increases teammates' (excluding Fugue) Break Effect by 6%. If Fugue's Break Effect is 220% or higher, the increase is boosted by an " +
        'additional 12%, lasting for 2 turns. Stacks up to 2 times.',
    },
  },

  eidolons: {
    1: { name: 'Earthbound I Was, Cloudward I Be', text: 'Ally target with "Foxian Prayer" increases their Weakness Break Efficiency by 50%.' },
    2: { name: 'Beatitude Dawns for the Worthy', text: "When an enemy target's Weakness gets broken, Fugue regenerates 3 Energy. After using Ultimate, advances the action of all allies by 24%." },
    3: { name: 'Verity Weaves Thoughts to Blade', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    4: { name: 'Bereft of Form, Which Name to Bear', text: 'Ally target with "Foxian Prayer" increases their Break DMG dealt by 20%.' },
    5: { name: 'Colored Cloud Rains Fortune', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    6: { name: 'Clairvoyance of Boom and Doom', text: 'Increases Fugue\'s Weakness Break Efficiency by 50%. While Fugue is in the "Torrid Scorch" state, "Foxian Prayer" takes effect on all allies.' },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const ally = (u: UnitState) => u.side === self.side;

    if (ctx.traces.a4) api.addAura(self, 'fugue.a4', (u) => u.id === self.id, [{ stat: 'breakEffect', value: 0.3 }]);
    if (ctx.eidolon >= 6) api.addAura(self, 'fugue.e6', (u) => u.id === self.id, [{ stat: 'breakEfficiency', value: 0.5 }]);

    // Talent: Cloudflame Luster on every enemy (40% of Max Toughness), and on enemies that join later.
    const cloudflame = (e: UnitState) => {
      const max = ctx.param('talent', 'cloudflame') * e.maxToughness;
      if (max > 0) api.setExtraToughness(e, { id: CLOUDFLAME, name: 'Cloudflame Luster', amount: max, max, sourceId: self.id });
    };
    ctx.on('battleStart', () => {
      for (const e of api.enemies(self)) cloudflame(e);
      if (!ctx.techniqueUsed) return;
      api.advanceAction(self, ctx.param('technique', 'advance'), self);
      const def = defDown(ctx);
      for (const e of api.enemies(self)) applyDebuff(ctx, e, { ...def, duration: ctx.param('technique', 'turns') }, ctx.param('technique', 'chance'));
    });
    // New waves and respawns get it too (lee 2026-12-20).
    ctx.on('waveStart', () => {
      for (const e of api.enemies(self)) if (!e.extraToughness) cloudflame(e);
    });
    ctx.on('unitSpawned', ({ unit }) => {
      if (!ally(unit)) cloudflame(unit);
    });

    // Torrid Scorch and Foxian Prayer end together.
    ctx.on('buffRemoved', ({ buff }) => {
      if (buff.def.id === TORRID && buff.holderId === self.id) clearFoxian(ctx);
    });

    // Torrid Scorch: every attack of a Foxian Prayer ally -> DEF Reduction roll on each enemy it hit.
    ctx.on('afterAttack', ({ unit, hits }) => {
      if (!ally(unit) || !inTorridScorch(self) || !hasFoxianPrayer(unit, self)) return;
      const def = defDown(ctx);
      for (const e of attackedEnemies(unit, hits)) applyDebuff(ctx, e, def, ctx.param('skill', 'defChance'));
    });

    // Talent Super Break: hits that landed on an ALREADY Broken enemy (the engine reports the Toughness such
    // a hit would have removed), added up per enemy when the attack ends, one 100% Super Break each, in the
    // attacker's element. Hits that empty Cloudflame Luster count (the enemy was already Broken), and so do
    // Break DMG hits that reduce Toughness (Rappa's Talent), lee 2026-12-20.
    const onBroken = new WeakSet<DamageResult>();
    ctx.on('afterHit', ({ result }) => {
      const { source, target, tags, reduceToughness } = result.request;
      if (!self.alive || !ally(source) || ally(target)) return;
      if (tags.some((t) => t === 'dot' || t === 'superBreak' || (t === 'break' && !reduceToughness))) return;
      if (superBreakToughness(api, result) <= 0) return;
      onBroken.add(result);
    });
    ctx.on('afterAttack', ({ unit, hits }) => {
      if (!ally(unit)) return;
      const totals = new Map<UnitState, { source: UnitState; toughness: number }>();
      for (const h of hits) {
        if (!onBroken.has(h)) continue;
        const t = h.request.target;
        const cur = totals.get(t) ?? { source: h.request.source, toughness: 0 };
        cur.toughness += h.toughnessDealt;
        totals.set(t, cur);
      }
      for (const [target, { source, toughness }] of totals) {
        if (!target.alive) continue;
        api.dealDamage({
          source, target, label: `${NAME} Talent Super Break`, tags: ['superBreak'], element: source.element ?? 'fire',
          scaling: 'atk', multiplier: ctx.param('talent', 'superBreak'), toughness,
        });
      }
    });

    // The attack that starts the fight counts too when The Dahlia's Zone is already up (3.8, lee 2026-12-23).
    ctx.on('openingAttack', ({ unit, hits }) => {
      if (!ally(unit) || !convertsUnbroken(api, unit)) return;
      for (const { target, toughness } of hits) {
        if (!target.alive) continue;
        api.dealDamage({
          source: unit, target, label: `${NAME} Talent Super Break`, tags: ['superBreak'], element: unit.element ?? 'fire',
          scaling: 'atk', multiplier: ctx.param('talent', 'superBreak'), toughness,
        });
      }
    });

    // Weakness Breaks: A2 extra delay (ally Breaks), A6 team Break Effect, E2 Energy.
    ctx.on('weaknessBreak', ({ target, breaker }) => {
      if (ally(target)) return;
      if (ctx.traces.a2 && ally(breaker) && target.alive) api.delayAction(target, 0.15, self);
      if (ctx.traces.a6) {
        const value = 0.06 + (api.getStat(self, 'breakEffect') >= 2.2 - 1e-9 ? 0.12 : 0);
        const def: BuffDef = { id: PHECDA, name: 'Phecda Primordia', kind: 'buff', duration: 2, maxStacks: 2 };
        for (const u of api.allies(self)) {
          if (u.id === self.id || u.kind !== 'character') continue;
          api.addBuff(u, def, { source: self, stacks: 1, modifiers: [{ stat: 'breakEffect', value }] });
        }
      }
      if (ctx.eidolon >= 2) api.gainEnergy(self, 3);
    });
  },

  policy: fuguePolicy,
};
