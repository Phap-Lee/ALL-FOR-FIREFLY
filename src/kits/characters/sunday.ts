/**
 * Sunday — 5★ Harmony, Imaginary. Archetype: single-target buffer who makes his Skill target (and its
 * summon) act at once, and turns his Ultimate target into "The Beatified" (CRIT DMG from his own). 2.7.
 * No rework and no EX Eidolon (nanoka 4.7 live = 4.7.55 beta).
 *
 * Shows (2.7, memosprites 3.0):
 *  - Memosprites (3.0) are "their summon" too, but they are real units with their own stats: the Skill's
 *    DMG Boost, the Talent's CRIT Rate, E1, The Beatified and E6 are put on the memosprite as well (lee
 *    2026-12-20), and the memosprite is advanced right after its memomaster.
 *  - "The target and their summon": the Skill also advances the target's summon (Jing Yuan's
 *    Lightning-Lord, Topaz's Numby, Lingsha's Fuyuan) by 100%, character first. Countdowns (Robin's
 *    Concerto, Firefly's Complete Combustion) are not summons for this.
 *  - "DMG dealt by the summon" (E1: summons ignore 40% DEF instead of 16%): summon hits use the owner as
 *    source and carry `bySummon` (DamageRequest / HitInfo), so the modifier reads `q.hit.bySummon`.
 *  - A buff that counts down on the CASTER's turns ("At the start of Sunday's every turn, the duration of
 *    The Beatified decreases by 1"): `tick: 'sourceTurnStart'`.
 */
import { basic, flat, skill, table } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, RotationPolicy, StatModifier, UnitState } from '../../core/types';
import { autoTargetEnemy } from '../runtime';

const NAME = 'Sunday';
const BENISON = 'sunday.benison';
const TALENT = 'sunday.sorrowingBody';
const BEATIFIED = 'sunday.beatified';
const E1 = 'sunday.millenniumsQuietus';
const TECHNIQUE = 'sunday.gloriousMysteries';
/** self.data keys. */
const TECH_USED = 'sundayTechniqueUsed';
const E2_DONE = 'sundayE2Done';

/**
 * The target's summons that count as "their summon" (no countdowns): summons (Lightning-Lord, Numby, Fuyuan)
 * and, from 3.0, memosprites (Garmentmaker, Mem), which the game also counts as summons.
 */
export function summonsOf(ctx: KitContext, owner: UnitState): UnitState[] {
  return ctx.api.turnOrder().filter((u) => (u.kind === 'summon' || u.kind === 'memosprite') && u.ownerId === owner.id && !u.countdown && u.alive);
}

/**
 * Who holds The Beatified from this Sunday right now: his most recent Ultimate target (the character, not
 * its memosprite, which holds a copy of its own).
 */
export function beatifiedHolder(ctx: KitContext): UnitState | undefined {
  return ctx.api.allies(ctx.self, { includeDeparted: true }).find((u) => u.kind === 'character' && u.buffs.some((b) => b.def.id === BEATIFIED && b.sourceId === ctx.self.id));
}

/** Every unit (character and memosprite) holding this Sunday's Beatified. */
function beatifiedHolders(ctx: KitContext): UnitState[] {
  return ctx.api.allies(ctx.self, { includeDeparted: true }).filter((u) => u.buffs.some((b) => b.def.id === BEATIFIED && b.sourceId === ctx.self.id));
}

/**
 * Skill / Ultimate target: the ally in data.skillTargetId (picked in the team planner), else the teammate with the highest ATK who is not
 * Harmony (his Skill cannot make Harmony characters act), else any teammate, else himself.
 */
export function sundayTarget(ctx: KitContext): UnitState {
  const others = ctx.api.allies(ctx.self).filter((u) => u.id !== ctx.self.id && u.kind === 'character');
  const preferred = ctx.self.data.skillTargetId as string | undefined;
  const best = (list: UnitState[]) =>
    list.reduce<UnitState | undefined>((b, u) => (!b || ctx.api.total(u, 'atk') > ctx.api.total(b, 'atk') ? u : b), undefined);
  return others.find((u) => u.id === preferred) ?? best(others.filter((u) => u.path !== 'harmony')) ?? best(others) ?? ctx.self;
}

/** Talent: CRIT Rate +X% for 3 turns (E6: stacks to 3, 4 turns). */
function giveTalent(ctx: KitContext, target: UnitState): void {
  const e6 = ctx.eidolon >= 6;
  const def: BuffDef = {
    id: TALENT,
    name: 'The Sorrowing Body',
    kind: 'buff',
    duration: ctx.param('talent', 'turns') + (e6 ? 1 : 0),
    maxStacks: e6 ? 3 : 1,
    modifiers: [{ stat: 'critRate', value: ctx.param('talent', 'cr') }],
  };
  ctx.api.addBuff(target, def, { source: ctx.self, stacks: 1 });
}

/** Technique: the first ability he uses on an ally this battle gives that ally DMG +50% for 2 turns. */
function techniqueBuff(ctx: KitContext, target: UnitState): void {
  const { api, self } = ctx;
  if (!ctx.techniqueUsed || self.data[TECH_USED]) return;
  self.data[TECH_USED] = true;
  const def: BuffDef = {
    id: TECHNIQUE, name: 'The Glorious Mysteries', kind: 'buff', duration: ctx.param('technique', 'turns'),
    modifiers: [{ stat: 'dmgBoost', value: ctx.param('technique', 'dmg') }],
  };
  api.addBuff(target, def, { source: self });
  // Also the target's memosprite on the field (lee 2026-12-20).
  for (const m of summonsOf(ctx, target)) if (m.kind === 'memosprite') api.addBuff(m, def, { source: self });
}

/** Skill the chosen ally every turn there is a Skill Point; Ultimate on the same ally whenever ready. */
const sundayPolicy: RotationPolicy = {
  chooseAction(ctx) {
    if (ctx.api.sp > 0) return { slot: 'skill', target: sundayTarget(ctx) };
    return { slot: 'basic', target: autoTargetEnemy(ctx) };
  },
  wantsUlt: (ctx) => sundayTarget(ctx),
};

export const sunday: CharacterKit = {
  id: 'sunday',
  name: NAME,
  rarity: 5,
  signatureLightCone: 'a-grounded-ascent',
  path: 'harmony',
  element: 'imaginary',
  meta: {
    gameVersion: '4.7',
    releasedIn: '2.7',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1313',
      'https://static.nanoka.cc/hsr/4.7/en/character/1313.json',
      'https://honkai-star-rail.fandom.com/wiki/Benison_of_Paper_and_Rites',
      'https://honkai-star-rail.fandom.com/wiki/Ode_to_Caress_and_Cicatrix',
      'https://honkai-star-rail.fandom.com/wiki/The_Sorrowing_Body',
    ],
    notes: [
      'No rework ("enhanced") kit and no EX Eidolon on nanoka; 4.7 live and the 4.7.55 beta have the same numbers.',
      'Toughness (nanoka show_stance_list / 3): Basic ATK 10. Skill and Ultimate none.',
      'Energy (nanoka): Basic ATK 20, Skill 30, Ultimate 5. Max Energy 130.',
      'Wiki: the Skill\'s "immediate action" always makes the character act before their summon.',
      'Wiki: the Skill and Ultimate also land on the target\'s memosprite. Summon damage here is dealt with the owner as source, so the owner\'s buffs already cover it; memosprites (3.0) deal DMG with their own stats, so the Skill DMG Boost, Talent CRIT Rate, E1, The Beatified and E6 are copied onto them (lee 2026-12-20: Skill/Ultimate/Talent apply to both directly).',
      'Knock-downs are not simulated (HP never drops below 1), so "When Sunday is knocked down, The Beatified is dispelled" never happens.',
      'Confirmed by lee 2026-12-20: The Beatified counts down at the start of his real turns (ends at the start of his 3rd turn after the cast) and only his latest Ultimate target holds it; a self-Ultimate gives Energy and light cone / relic procs but no Beatified.',
      'Confirmed by lee 2026-12-20: "their summon" = Lightning-Lord, Numby, Fuyuan (memosprites later), only if it is on the field when he uses the Skill (else no +50%). Robin\'s Concerto and Firefly\'s countdown do not count.',
      'Confirmed by lee 2026-12-20: Harmony targets get no immediate action (nor their summon) but get everything else (DMG Boost, CRIT Rate, A6, E1, the Beatified Skill Point). Skill and Talent buffs sit on the character; summon hits use them through the owner\'s stats.',
      'Confirmed by lee 2026-12-20: E1 = 40% DEF ignore on summon hits (Lightning-Lord, Fuyuan incl. Lingsha\'s A6 attack, and Topaz\'s Skill, which the game codes as a Numby attack), 16% on the character\'s other hits (not 56%), 2 turns.',
      'Confirmed by lee 2026-12-20: the Skill can target himself (no Action Advance). Technique +50% goes to the target of his first Skill or Ultimate. E2 +2 SP once per battle (+30% Beatified DMG always). E4 and A4 Energy are ERR-boosted; the Ultimate\'s 20% (A2 at least 40) is fixed.',
      'Confirmed by lee 2026-12-20: E6: Talent stacks to 3, lasts 4 turns, the Ultimate adds a stack; excess CRIT Rate over 100% -> 2x CRIT DMG, read live from in-combat CRIT Rate without target-conditional CRIT Rate (Acheron E1, Seele E1). A6 dispels 1 debuff.',
      'Confirmed by lee 2026-12-20: The Beatified\'s CRIT DMG is a SNAPSHOT of Sunday\'s CRIT DMG at cast (without converted CRIT DMG on him), like Bronya\'s Ultimate and Sparkle\'s Skill; later changes to his CRIT DMG do not move it.',
      'Confirmed by lee 2026-12-20 (3.0): a memosprite counts as "their summon" (+50%) and is advanced right after its memomaster. Skill, Talent, E1 (40% on all the memosprite\'s hits, Joint ATK halves too), The Beatified, E6 and the Technique +50% are copied onto it; the A6 dispel and the Beatified Skill Point stay with the character. A memosprite summoned later gets none of them; its copies count down on its own turns (The Beatified on Sunday\'s).',
      'Confirmed by lee 2026-12-20: Default policy: Skill every turn there is a Skill Point on the highest-ATK non-Harmony teammate (or data.skillTargetId, picked in the team planner), Ultimate on the same ally whenever ready.',
    ],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 1241.856, atk: 640.332, def: 533.61, spd: 96 },
  ultResource: { key: 'energy', label: 'Energy', cost: 130, max: 130 },
  buffTarget: { uses: 'Skill and Ultimate', auto: 'highest ATK, Harmony last' },

  abilities: {
    basic: {
      name: 'Gleaming Admonition',
      text: "Deals Imaginary DMG equal to 100% of Sunday's ATK to one designated enemy.",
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
      name: 'Benison of Paper and Rites',
      text:
        'Enables one designated ally character and their summon to immediately take action, and increases their DMG dealt by 30% (50% more if the target has a summon) for 2 turns. ' +
        'Using it on The Beatified recovers 1 Skill Point. No immediate action for Harmony characters.',
      tags: [],
      target: 'singleAlly',
      energy: 30,
      params: { advance: flat(1), dmg: skill(0.3), turns: flat(2), summonDmg: skill(0.5) },
      run(a) {
        const { api, self } = a;
        const target = a.target.side === self.side ? a.target : self;
        const summons = summonsOf(a, target);
        const memos = summons.filter((u) => u.kind === 'memosprite');
        const modifiers: StatModifier[] = [{ stat: 'dmgBoost', value: a.param('skill', 'dmg') + (summons.length > 0 ? a.param('skill', 'summonDmg') : 0) }];
        const benison: BuffDef = { id: BENISON, name: 'Benison of Paper and Rites', kind: 'buff', duration: a.param('skill', 'turns'), modifiers };
        api.addBuff(target, benison, { source: self });
        giveTalent(a, target);
        // Memosprites deal DMG with their own stats, so they get their own copies (lee 2026-12-20).
        for (const m of memos) {
          api.addBuff(m, benison, { source: self });
          giveTalent(a, m);
        }
        if (a.eidolon >= 1) {
          // 16% for the character's own hits, 40% for its summon's (not 56%). A memosprite is a summon: 40% on all its hits.
          const ignore: StatModifier = { stat: 'defIgnore', value: (q) => (q.hit?.bySummon || q.holder.kind === 'memosprite' ? 0.4 : 0.16) };
          api.addBuff(target, { id: E1, name: "Millennium's Quietus", kind: 'buff', duration: 2, modifiers: [ignore] }, { source: self });
          for (const m of memos) api.addBuff(m, { id: E1, name: "Millennium's Quietus", kind: 'buff', duration: 2, modifiers: [ignore] }, { source: self });
        }
        if (a.traces.a6) api.dispel(target, 'debuff', 1);
        techniqueBuff(a, target);
        if (target.buffs.some((b) => b.def.id === BEATIFIED && b.sourceId === self.id)) api.gainSP(1, self);
        // Immediate action: the character first, then its summon (wiki). None for Harmony characters.
        if (target.path !== 'harmony') {
          api.advanceAction(target, a.param('skill', 'advance'), self);
          for (const s of summons) api.advanceAction(s, a.param('skill', 'advance'), self);
        }
      },
    },
    ult: {
      name: 'Ode to Caress and Cicatrix',
      text:
        "Regenerates Energy equal to 20% of Max Energy for one designated ally character and turns them (and their summon) into \"The Beatified\": CRIT DMG increased by 30% of Sunday's CRIT DMG plus 12%. " +
        'Lasts 3 of Sunday\'s turns (counting down at the start of his turns) and only on his latest Ultimate target (not himself).',
      tags: [],
      target: 'singleAlly',
      energy: 5,
      givesTeamEnergy: true,
      params: {
        energyPct: flat(0.2),
        cdPct: table([0.12, 0.138, 0.156, 0.174, 0.192, 0.21, 0.2325, 0.255, 0.2775, 0.3, 0.318, 0.336, 0.354, 0.372, 0.39]),
        turns: flat(3),
        cdFlat: table([0.08, 0.084, 0.088, 0.092, 0.096, 0.1, 0.105, 0.11, 0.115, 0.12, 0.124, 0.128, 0.132, 0.136, 0.14]),
      },
      run(a) {
        const { api, self } = a;
        const target = a.target.side === self.side ? a.target : sundayTarget(a);
        // Energy: 20% of the target's Max Energy (A2: at least 40), fixed.
        let energy = a.param('ult', 'energyPct') * api.maxEnergy(target);
        if (a.traces.a2) energy = Math.max(energy, 40);
        api.gainEnergy(target, energy, { fixed: true, by: self });
        if (target.id !== self.id) {
          for (const old of beatifiedHolders(a)) api.removeBuff(old, BEATIFIED);
          // Snapshot at cast of his CRIT DMG without converted CRIT DMG on him (Bronya's Ultimate, Sparkle's
          // Skill), like Bronya and Sparkle (lee 2026-12-20: safer default until verified in-game).
          const own = api.getStat(self, 'critDmg', undefined, { excludeConversion: true });
          const critDmg = a.param('ult', 'cdPct') * own + a.param('ult', 'cdFlat');
          const modifiers: StatModifier[] = [{ stat: 'critDmg', value: critDmg, conversion: true }];
          if (a.eidolon >= 2) modifiers.push({ stat: 'dmgBoost', value: 0.3 });
          // "Turns them and their summon into The Beatified": a memosprite gets the same snapshot.
          for (const u of [target, ...summonsOf(a, target).filter((m) => m.kind === 'memosprite')]) {
            api.addBuff(
              u,
              { id: BEATIFIED, name: 'The Beatified', kind: 'buff', dispellable: false, duration: a.param('ult', 'turns'), tick: 'sourceTurnStart' },
              { source: self, modifiers, data: { critDmg } },
            );
            if (a.eidolon >= 6) giveTalent(a, u);
          }
        }
        techniqueBuff(a, target);
        if (a.eidolon >= 2 && !self.data[E2_DONE]) {
          self.data[E2_DONE] = true;
          api.gainSP(2, self);
        }
      },
    },
    talent: {
      name: 'The Sorrowing Body',
      text: "When using Skill, increases the target's CRIT Rate by 20%, lasting for 3 turn(s).",
      tags: [],
      target: 'singleAlly',
      params: { cr: skill(0.2), turns: flat(3) },
    },
    technique: {
      name: 'The Glorious Mysteries',
      text: 'The first time Sunday uses an ability on an ally target in the next battle, the target\'s DMG dealt increases by 50% for 2 turns.',
      tags: [],
      target: 'singleAlly',
      params: { dmg: flat(0.5), turns: flat(2) },
    },
  },

  traces: {
    minor: { critDmg: 0.373, effectRes: 0.18, defPct: 0.125 },
    a2: { name: "Rest Day's Longing", text: 'When using Ultimate, if the Energy regenerated for the target is less than 40, increases the regenerated Energy to 40.' },
    a4: { name: 'Exalted Sweep', text: 'When battle starts, Sunday regenerates 25 Energy.' },
    a6: { name: 'Haven in Palm', text: 'When using Skill, dispels 1 debuff from the target.' },
  },

  eidolons: {
    1: {
      name: "Millennium's Quietus",
      text: "When Sunday uses Skill, the target character can ignore 16% of the enemy's DEF and their summon can ignore 40% of the enemy's DEF, lasting for 2 turns.",
    },
    2: { name: 'Faith Outstrips Frailty', text: 'After the first use of Ultimate, recovers 2 Skill Points. The DMG dealt by "The Beatified" increases by 30%.' },
    3: { name: 'Hermitage of Thorns', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    4: { name: "Sculpture's Preamble", text: 'When the turn starts, regenerates 8 Energy.' },
    5: { name: 'Paper Raft in Silver Bay', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    6: {
      name: 'Dawn of Sidereal Cacophony',
      text:
        "The Talent's CRIT Rate boost becomes stackable up to 3 times and lasts 1 more turn. The Ultimate also applies the Talent's CRIT Rate boost to its target. " +
        "While the Talent's CRIT Rate boost is on and the target's CRIT Rate exceeds 100%, every 1% of excess CRIT Rate increases CRIT DMG by 2%.",
    },
  },

  setup(ctx) {
    const { api, self } = ctx;

    ctx.on('battleStart', () => {
      if (ctx.traces.a4) api.gainEnergy(self, 25);
    });

    if (ctx.eidolon >= 4) {
      ctx.on('turnStart', ({ unit }) => {
        if (unit.id === self.id) api.gainEnergy(self, 8);
      });
    }

    // E6: CRIT Rate above 100% -> CRIT DMG (2% per 1%) while the holder has his Talent buff.
    if (ctx.eidolon >= 6) {
      api.addAura(self, 'sunday.e6', (u) => u.side === self.side && u.buffs.some((b) => b.def.id === TALENT && b.sourceId === self.id), [
        // CRIT Rate read without the hit: target-conditional CRIT Rate (Acheron E1, Seele E1) does not count.
        { stat: 'critDmg', value: (q) => 2 * Math.max(0, q.api.getStat(q.holder, 'critRate') - 1) },
      ]);
    }
  },

  policy: sundayPolicy,
};
