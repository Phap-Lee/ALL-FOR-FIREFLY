/**
 * Moze — 4★ The Hunt, Lightning. Archetype: off-field Follow-up attacker. 2.5.
 * No rework and no EX Eidolon (nanoka 4.7 live = 4.7.55 beta).
 *
 * Shows (2.5 engine addition: the Departed state, BuffDef flag 'departed'):
 *  - Departed: while his "Prey" mark exists, Moze leaves the Action Order (api.leaveTimeline) and the
 *    battlefield: enemy attacks (single, Blast, AoE) skip him. He can still use his Ultimate.
 *  - A Charge counter spent by the TEAM: every ally attack on Prey makes him deal Additional DMG and
 *    spend 1 Charge; every 3 Charge spent launches his Follow-up on Prey. At 0 Charge, Prey ends and he
 *    comes back to the Action Order as if he had just taken a turn (A4: Advanced by 20%).
 */
import { basic, flat, skill, ult } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, UnitState } from '../../core/types';
import { DEPARTED_FLAG } from '../../core/types';
import { autoTargetEnemy } from '../runtime';

const PREY = 'moze.prey';
const VENGEWISE = 'moze.vengewise';
const DEPARTED = 'moze.departed';
const CHARGE = 'moze.charge';
/** self.data keys */
const PREY_ID = 'mozePreyId';
const TALLY = 'mozeChargeTally';
const A2_USED = 'mozeA2Used';

/** Hit splits (wiki): Skill 15% + 15% + 70%; Talent Follow-up 8% x 5 + 60%. The Ultimate is 1 hit. */
const SPLIT = {
  skill: [0.15, 0.15, 0.7],
  talent: [0.08, 0.08, 0.08, 0.08, 0.08, 0.6],
};

/** The enemy marked as Prey, if any. */
export function preyOf(ctx: KitContext): UnitState | undefined {
  const id = ctx.self.data[PREY_ID];
  const u = typeof id === 'string' ? ctx.api.unit(id) : undefined;
  return u && u.alive && ctx.api.getBuff(u, PREY) ? u : undefined;
}

/** Charge points left (kept on a neutral buff on Moze, so the UI shows it). */
export function mozeCharge(ctx: KitContext): number {
  return ctx.api.getBuff(ctx.self, CHARGE)?.stacks ?? 0;
}

function setCharge(ctx: KitContext, n: number): void {
  const { api, self } = ctx;
  api.removeBuff(self, CHARGE);
  if (n > 0) api.addBuff(self, { id: CHARGE, name: 'Charge', kind: 'neutral', dispellable: false, maxStacks: 99 }, { source: self, stacks: n });
}

/** Mark `target` as Prey (with A6's Follow-up vulnerability), fill Charge and go Departed. */
function markPrey(ctx: KitContext, target: UnitState): void {
  const { api, self } = ctx;
  const prey: BuffDef = { id: PREY, name: 'Prey', kind: 'debuff', dispellable: false };
  api.addBuff(target, prey, { source: self });
  if (ctx.traces.a6) {
    api.addBuff(target, {
      id: VENGEWISE, name: 'Follow-up ATK Vulnerability (Vengewise)', kind: 'debuff', dispellable: false,
      modifiers: [{ stat: 'vulnerability', value: 0.25, when: { tags: ['followUp'] } }],
    }, { source: self });
  }
  self.data[PREY_ID] = target.id;
  self.data[TALLY] = 0;
  setCharge(ctx, ctx.param('skill', 'charge'));
  if (!api.getBuff(self, DEPARTED)) {
    api.addBuff(self, { id: DEPARTED, name: 'Departed', kind: 'neutral', dispellable: false, flags: [DEPARTED_FLAG] }, { source: self });
    api.leaveTimeline(self);
  }
}

/** Prey ends (Charge at 0, or the Prey enemy was defeated): Charge and tally reset, Departed ends. */
function endPrey(ctx: KitContext): void {
  const { api, self } = ctx;
  const id = self.data[PREY_ID];
  const holder = typeof id === 'string' ? api.unit(id) : undefined;
  if (holder) {
    api.removeBuff(holder, PREY);
    api.removeBuff(holder, VENGEWISE);
  }
  self.data[PREY_ID] = undefined;
  self.data[TALLY] = 0;
  setCharge(ctx, 0);
  if (api.getBuff(self, DEPARTED)) {
    api.removeBuff(self, DEPARTED);
    // Back on the Action Order as if he had just taken a turn (KQM), then A4 Daggerhold: Advance 20%.
    api.rejoinTimeline(self, 1);
    if (ctx.traces.a4) api.advanceAction(self, 0.2, self);
  }
}

/** The Talent's Follow-up (6 hits). E6: multiplier +25%. A2: +1 Skill Point, then waits for his next turn. */
function talentFollowUp(ctx: KitContext, preferred: UnitState | undefined): void {
  const { api, self } = ctx;
  const target = preferred && preferred.alive ? preferred : autoTargetEnemy(ctx);
  if (!target) return;
  const mult = ctx.param('talent', 'fua') + (ctx.eidolon >= 6 ? 0.25 : 0);
  for (const part of SPLIT.talent) {
    if (!target.alive) break;
    api.dealDamage({
      source: self, target, label: 'Moze Cascading Featherblade', slot: 'talent', tags: ['followUp'],
      element: 'lightning', scaling: 'atk', multiplier: mult * part, toughness: 10 * part,
    });
  }
  api.gainEnergy(self, 10);
  if (ctx.traces.a2 && !self.data[A2_USED]) {
    self.data[A2_USED] = true;
    api.gainSP(1, self);
  }
}

function queueTalentFollowUp(ctx: KitContext, target: UnitState | undefined, label = 'Moze Cascading Featherblade'): void {
  ctx.api.queueFollowUp(ctx.self, { label, tags: ['followUp'], run: () => talentFollowUp(ctx, target) });
}

export const moze: CharacterKit = {
  id: 'moze',
  name: 'Moze',
  rarity: 4,
  path: 'hunt',
  element: 'lightning',
  meta: {
    gameVersion: '4.7',
    releasedIn: '2.5',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1223',
      'https://static.nanoka.cc/hsr/4.7/en/character/1223.json',
      'https://honkai-star-rail.fandom.com/wiki/Cascading_Featherblade',
      'https://hsr.keqingmains.com/q/moze-quickguide/',
    ],
    notes: [
      'No rework ("enhanced") kit and no EX Eidolon on nanoka; 4.7 live and the 4.7.55 beta have the same numbers.',
      'Toughness and hit splits (wiki): Basic ATK 10 (1 hit), Skill 20 (15/15/70), Ultimate 30 (1 hit), Talent Follow-up 10 (8 x 5 + 60). Additional DMG reduces no Toughness.',
      'Energy (wiki): Basic 20, Skill 30, Ultimate 5, each Talent Follow-up 10.',
      'Wiki: he can use his Ultimate while Departed. Vengewise\'s Follow-up vulnerability cannot be dispelled.',
      'KQM: any attack on Prey from any character, Moze\'s own Skill, Ultimate and Follow-ups included, triggers the Additional DMG and spends 1 Charge. So a Skill leaves 8 Charge, and the Follow-ups also spend Charge.',
      'KQM: when Prey ends he comes back as if he had taken a turn (a full Action Gauge), then A4 Advances him 20%.',
      'His Additional DMG is logged as Moze\'s own damage even though it happens inside an ally\'s attack.',
      'Not modelled: "cannot use his Skill when no other character can fight" (allies are never downed here).',
      'Confirmed by lee 2026-12-19: The Additional DMG triggers once per attack that hits Prey, however many hits the attack has (Fuyuan, Numby and Lightning-Lord attacks count as ally attacks).',
      'Confirmed by lee 2026-12-19: When the last Charge is spent and it also completes a set of 3, the Follow-up still goes off, on the old Prey enemy, but Prey and Vengewise are already gone for it.',
      'Confirmed by lee 2026-12-19: When the Prey enemy is defeated, Charge and the tally reset and Departed ends at once (same return as at 0 Charge). A queued Follow-up then hits another enemy.',
      'Confirmed by lee 2026-12-19: Prey and Vengewise are debuffs (they count for "debuffed enemy" effects); Prey cannot be dispelled here.',
      'Confirmed by lee 2026-12-19: A2 Nightfeather: after giving 1 Skill Point it waits until the start of his next turn ("after 1 turn"), so usually once per Prey.',
      'Confirmed by lee 2026-12-19: E1 Energy (20 at the start, 2 per Additional DMG) is boosted by Energy Regeneration Rate.',
      'Confirmed by lee 2026-12-19: E2: every ally\'s hits on Prey get CRIT DMG +40% (Moze\'s own included).',
      'Confirmed by lee 2026-12-19: E4: the DMG +30% from the Ultimate already counts for that Ultimate and its Follow-up; it counts down on his own turns, so it lasts while he is Departed.',
      'Confirmed by lee 2026-12-19: Technique: DMG +30% for 2 of his turns from the start of battle; the entry attack itself is not simulated.',
      'Confirmed by lee 2026-12-19: Departed blocks teammates too: their single-target, Blast and AoE heals, shields, buffs and Energy skip him (Aventurine, Huohuo, Robin\'s Ultimate Advance, Bronya\'s Skill...). Buffs he already had stay (and do not tick down), and so do auras and field effects (Ruan Mei, Robin\'s Skill and Concerto, Fu Xuan\'s Matrix, light cone / relic team auras) and his own effects.',
      'Confirmed by lee 2026-12-19: Default policy: Skill when there is a Skill Point (on the auto-battle target), else Basic ATK. Ultimate only while Prey is up, aimed at Prey.',
      'Confirmed by lee 2026-12-19: a single-ally ability a teammate aims at Departed Moze (Bronya\'s Skill, Tingyun\'s Ultimate, ...) goes to the first other ally in lineup order instead; with nobody else it goes to the caster only if the ability may target the caster (Bronya\'s and Sparkle\'s Skills then do not Advance themselves). One that cannot (March 7th (The Hunt)\'s Skill, `excludesSelf`) becomes a Basic ATK.',
      'Confirmed by lee 2026-12-19: Energy that a teammate\'s effect gives (Huohuo\'s and Tingyun\'s Ultimates, Shared Feeling, Quid Pro Quo, whose random pick only sees on-field allies) skips him. Effects of buffs he already had still work: Tingyun\'s E2 (+5 Energy on a kill while holding Benediction) triggers on his Follow-up / Ultimate kills; Bailu\'s E1 Invigoration is paused (no turns) and gives its +8 Energy when it expires after he returns.',
      'Confirmed by lee 2026-12-19: Robin\'s Skill (Aria) and Fu Xuan\'s Matrix are caster-anchored field states: casting or refreshing them while he is Departed updates them on him too (like Ruan Mei and Robin\'s Concerto auras). Direct ally-targeted AoEs (Bronya / Sparkle / Huohuo Ultimates, Messenger and Watchmaker 4pc) skip him.',
    ],
    guesses: [],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 811.44, atk: 599.76, def: 352.8, spd: 111 },
  ultResource: { key: 'energy', label: 'Energy', cost: 120, max: 120 },

  abilities: {
    basic: {
      name: 'Hurlthorn',
      text: "Deals Lightning DMG equal to 100% of Moze's ATK to one designated enemy.",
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
      name: 'Fleetwinged Raid',
      text: "Marks one enemy as Prey and deals Lightning DMG equal to 150% of Moze's ATK to it. Gains 9 Charge.",
      tags: ['skill'],
      target: 'singleEnemy',
      energy: 30,
      toughness: { main: 20 },
      params: { dmg: skill(1.5), charge: flat(9) },
      run(a) {
        markPrey(a, a.target);
        for (const part of SPLIT.skill) {
          if (!a.target.alive) break;
          a.hit(a.target, a.param('skill', 'dmg') * part, { toughness: 20 * part });
        }
      },
    },
    ult: {
      name: 'Dash In, Gash Out',
      text: "Deals Lightning DMG equal to 270% of Moze's ATK to one enemy, then launches the Talent's Follow-up on it (on a random enemy if it was defeated).",
      tags: ['ult'],
      target: 'singleEnemy',
      energy: 5,
      toughness: { main: 30 },
      params: { dmg: ult(2.7) },
      run(a) {
        const { api, self } = a;
        // E4: DMG +30% for 2 turns, from this Ultimate on.
        if (a.eidolon >= 4) api.addBuff(self, { id: 'moze.e4', name: 'Heathprowler', kind: 'buff', duration: 2, modifiers: [{ stat: 'dmgBoost', value: 0.3 }] }, { source: self });
        // A6 Vengewise: the Ultimate counts as a Follow-up ATK.
        a.hit(a.target, a.param('ult', 'dmg'), { toughness: 30, tags: a.traces.a6 ? ['ult', 'followUp'] : ['ult'] });
        queueTalentFollowUp(a, a.target);
      },
    },
    talent: {
      name: 'Cascading Featherblade',
      text:
        'While Prey exists, Moze is Departed. After an ally attacks Prey, Moze deals Lightning Additional DMG equal to 30% of his ATK and spends 1 Charge. ' +
        'Every 3 Charge spent, he launches a Follow-up on Prey for Lightning DMG equal to 160% of his ATK. At 0 Charge, Prey ends. The Talent\'s Follow-up spends no Charge itself.',
      tags: ['followUp'],
      target: 'singleEnemy',
      energy: 10,
      toughness: { main: 10 },
      params: { additional: skill(0.3), every: flat(3), fua: skill(1.6) },
    },
    technique: {
      name: 'Bated Wings',
      text: 'Entering battle from Stealth with an attack: DMG +30% for 2 turns.',
      tags: [],
      target: 'none',
      params: { dmg: flat(0.3), turns: flat(2) },
    },
  },

  traces: {
    minor: { critDmg: 0.373, atkPct: 0.18, hpPct: 0.1 },
    a2: { name: 'Nightfeather', text: 'After the Talent\'s Follow-up, recovers 1 Skill Point. Can trigger again after 1 turn.' },
    a4: { name: 'Daggerhold', text: 'When Departed ends, his action is Advanced by 20%. At the start of each wave, Advanced by 30%.' },
    a6: { name: 'Vengewise', text: 'His Ultimate counts as a Follow-up ATK. Prey takes 25% more Follow-up DMG.' },
  },

  eidolons: {
    1: { name: 'Oathkeeper', text: 'Regenerates 20 Energy when the battle starts, and 2 Energy every time the Talent\'s Additional DMG triggers.' },
    2: { name: 'Wrathbearer', text: 'Allies\' CRIT DMG against Prey +40%.' },
    3: { name: 'Deathchaser', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    4: { name: 'Heathprowler', text: 'Using his Ultimate gives him DMG +30% for 2 turns.' },
    5: { name: 'Truthbender', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    6: { name: 'Faithbinder', text: 'The Talent\'s Follow-up multiplier +25%.' },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const isAlly = (u: UnitState) => u.side === self.side;

    ctx.on('turnStart', ({ unit }) => {
      if (unit.id === self.id) self.data[A2_USED] = false;
    });

    ctx.on('battleStart', () => {
      if (ctx.eidolon >= 1) api.gainEnergy(self, 20);
      if (ctx.techniqueUsed) {
        api.addBuff(self, { id: 'moze.technique', name: 'Bated Wings', kind: 'buff', duration: ctx.param('technique', 'turns'), modifiers: [{ stat: 'dmgBoost', value: ctx.param('technique', 'dmg') }] }, { source: self });
      }
    });
    if (ctx.traces.a4) {
      ctx.on('waveStart', () => {
        if (api.onTimeline(self)) api.advanceAction(self, 0.3, self);
      });
    }

    // Talent: an ally attack on Prey -> Additional DMG, 1 Charge spent, a Follow-up every 3.
    ctx.on('afterAttack', ({ unit, hits }) => {
      if (!isAlly(unit)) return;
      const prey = preyOf(ctx);
      if (!prey || !hits.some((h) => h.request.target.id === prey.id)) return;
      const charge = mozeCharge(ctx);
      if (charge <= 0) return;
      api.dealDamage({
        source: self, target: prey, label: 'Moze Cascading Featherblade (Additional DMG)', tags: ['additional'],
        element: 'lightning', scaling: 'atk', multiplier: ctx.param('talent', 'additional'), ownRecord: true,
      });
      if (ctx.eidolon >= 1) api.gainEnergy(self, 2);
      setCharge(ctx, charge - 1);
      const tally = Number(self.data[TALLY] ?? 0) + 1;
      self.data[TALLY] = tally;
      if (tally % ctx.param('talent', 'every') === 0) queueTalentFollowUp(ctx, prey);
      if (charge - 1 <= 0 || !prey.alive) endPrey(ctx);
    });

    ctx.on('unitDefeated', ({ unit }) => {
      if (unit.id === self.data[PREY_ID]) endPrey(ctx);
    });

    // E2: CRIT DMG +40% for every ally's hits on Prey.
    if (ctx.eidolon >= 2) {
      ctx.on('beforeHit', ({ req }) => {
        if (!isAlly(req.source) || req.target.id !== preyOf(ctx)?.id) return;
        (req.extraModifiers ??= []).push({ stat: 'critDmg', value: 0.4 });
      });
    }
  },

  policy: {
    chooseAction(ctx) {
      if (ctx.api.sp > 0) return { slot: 'skill', target: autoTargetEnemy(ctx) };
      return { slot: 'basic', target: autoTargetEnemy(ctx) };
    },
    wantsUlt: (ctx) => preyOf(ctx) ?? false,
  },
};
