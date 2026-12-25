/**
 * Seele — 5★ Hunt, Quantum. Archetype: single-target DPS with extra turns.
 * Kit version: 4.2 "Novaflare" rework (Skill 360%, Ult 720%, auto-Skill, 3-turn Amplification).
 *
 * Shows: extra turns, a buff whose numbers depend on ability level, a
 * stacking trace buff, a reactive trigger on ally attacks, a once-per-turn
 * limit, and eidolon conditions.
 */
import { basic, skill, ult } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, StatModifier, UnitState } from '../../core/types';
import { createAbilityContext, lowestHpEnemy, multiHit, oncePerTurn } from '../runtime';

/**
 * Seele's own attacks also trigger her automatic Skill (confirmed by lee, 2026-12-16).
 * Set to false to exclude her own attacks.
 */
export const SEELE_AUTO_SKILL_FROM_SELF = true;

const AMPLIFICATION_ID = 'seele.amplification';
const AUTO_SKILL = 'Seele Auto-Skill';
const E6_MARK_ID = 'seele.butterflyFlurryMark';

function enterAmplification(ctx: KitContext): void {
  const mods: StatModifier[] = [{ stat: 'dmgBoost', value: ctx.param('talent', 'ampDmg') }];
  if (ctx.traces.a4) mods.push({ stat: 'quantumResPen', value: 0.25 });
  const def: BuffDef = {
    id: AMPLIFICATION_ID,
    name: 'Amplification',
    kind: 'buff',
    dispellable: false, // confirmed by lee
    duration: 3,
    // Counts down at the end of Seele's normal turns only, not her extra turns (confirmed by lee).
    skipExtraTurns: true,
    flags: ['amplification'],
  };
  ctx.api.addBuff(ctx.self, def, { source: ctx.self, modifiers: mods });
}

const HP_RATIO = (ctx: KitContext, u: UnitState) => u.hp / ctx.api.maxHp(u);

export const seele: CharacterKit = {
  id: 'seele',
  name: 'Seele',
  rarity: 5,
  signatureLightCone: 'in-the-night',
  path: 'hunt',
  element: 'quantum',
  meta: {
    gameVersion: '4.2',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1102',
      'https://www.prydwen.gg/star-rail/characters/seele',
      'https://www.icy-veins.com/honkai-star-rail/seele-profile',
      'https://esports.gg/news/honkai-star-rail/seele-novaflare-honkai-star-rail-4-2',
    ],
    notes: [
      'Confirmed by lee 2026-12-22: Default policy: Skill whenever there is a Skill Point, else Basic ATK; Ultimate as soon as it is ready.',
      'Confirmed by lee: Seele\'s own attacks trigger her auto-Skill.',
      'Confirmed by lee: the auto-Skill counts as Skill DMG (not Follow-up), grants the Skill SPD buff, and its kills trigger Resurgence.',
      'Confirmed by lee 2026-12-22: the auto-Skill counts as using her Skill, without Skill Points or Energy: it gives Cerydra 1 Charge, starts a Coup de Main when Peerage is active, and triggers every other "after using a Skill" effect. A Coup de Main uses up one automatic Skill for both halves; it resets only at her next real turn.',
      'Confirmed by lee (2026-12-17): Resurgence uses the shared action queue. Resurgence is queued at the moment of the kill. Her auto-Skill cuts in front of any Resurgence still waiting, and its kill queues another Resurgence (Skill kill -> Ult kill -> auto-Skill kill plays as Skill, Ult, auto-Skill, then their three Resurgences in that order). An Ultimate pressed during Resurgence waits until the extra turn is over. An Ultimate kill always triggers Resurgence.',
      'Confirmed by lee: Amplification counts down at the end of Seele\'s normal turns (not extra turns) and cannot be dispelled.',
      'Confirmed by lee: E6 True DMG uses the last Ultimate hit\'s damage and triggers on every attack on the marked enemy.',
      'Checked on nanoka.cc (4.7, enhanced kit): Lv80 base stats, traces, every ability level 1-15. Her Ultimate grows on the Skill curve (720% at Lv10, 792% at Lv12).',
    ],
  },
  // Lv80 base stats with the game's hidden decimals (nanoka.cc).
  baseStats: { hp: 931.392, atk: 640.332, def: 363.825, spd: 115 },
  ultResource: { key: 'energy', label: 'Energy', cost: 120, max: 120 },

  abilities: {
    basic: {
      name: 'Thwack',
      text: 'Deals Quantum DMG equal to 100% of Seele\'s ATK to one enemy.',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        multiHit(a, a.target, a.param('basic', 'dmg'), [0.3, 0.7], { toughness: 10 });
        if (a.traces.a6) a.api.advanceAction(a.self, 0.2, a.self);
      },
    },
    skill: {
      name: 'Sheathed Blade',
      text:
        'SPD +25% for 3 turns and deals Quantum DMG equal to 360% ATK to one enemy. ' +
        'After an ally attacks an enemy at 50% HP or lower, Seele automatically uses her Skill on it once per turn ' +
        '(no SP cost, no Energy; if the target died, the enemy with the lowest HP%).',
      tags: ['skill'],
      target: 'singleEnemy',
      energy: 30,
      toughness: { main: 20 },
      params: { dmg: skill(3.6), spd: { at: 0.25, curve: 'flat' } },
      run(a) {
        const stacks = a.eidolon >= 2 ? 2 : 1;
        a.api.addBuff(
          a.self,
          {
            id: 'seele.skillSpd',
            name: 'Sheathed Blade SPD',
            kind: 'buff',
            duration: 3,
            maxStacks: stacks,
            modifiers: [{ stat: 'spdPct', value: a.param('skill', 'spd') }],
          },
          { source: a.self },
        );
        multiHit(a, a.target, a.param('skill', 'dmg'), [0.2, 0.1, 0.1, 0.6], { toughness: 20 });
      },
    },
    ult: {
      name: 'Butterfly Flurry',
      text: 'Enters Amplification and deals Quantum DMG equal to 720% ATK to one enemy.',
      tags: ['ult'],
      target: 'singleEnemy',
      energy: 5,
      toughness: { main: 30 },
      // The enhanced Ult grows like a Skill (50% at Lv1 ... 110% at Lv12 of the Lv10 value), per nanoka.cc.
      params: { dmg: skill(7.2) },
      run(a) {
        enterAmplification(a);
        const r = a.hit(a.target, a.param('ult', 'dmg'), { toughness: 30 });
        if (a.eidolon >= 6 && !r.killed) {
          a.api.addBuff(
            a.target,
            { id: E6_MARK_ID, name: 'Butterfly Flurry', kind: 'debuff', duration: 3, tick: 'sourceTurnEnd' },
            { source: a.self, data: { ultDamage: r.damage } },
          );
        }
      },
    },
    talent: {
      name: 'Resurgence',
      text:
        'Defeating an enemy with Basic ATK, Skill or Ultimate grants an extra turn and Amplification ' +
        '(DMG +80% for 3 turns). Enemies defeated by Basic ATK or Skill during the extra turn do not trigger ' +
        'Resurgence again; Ultimate kills always do.',
      tags: [],
      target: 'self',
      params: { ampDmg: skill(0.8) },
    },
    technique: {
      name: 'Phantom Illusion',
      text:
        'Stealth. Entering battle by attacking puts Seele in Amplification and deals one guaranteed-CRIT ' +
        'Quantum hit to a random enemy using her Skill multiplier.',
      tags: ['technique'],
      target: 'none',
      params: {},
    },
  },

  traces: {
    minor: { atkPct: 0.28, critDmg: 0.24, defPct: 0.125 },
    a2: { name: 'Nightshade', text: 'After defeating an enemy, DMG +50%, stacking up to 3 times, for 3 turns.' },
    a4: { name: 'Lacerate', text: 'While in Amplification, Quantum RES PEN +25%.' },
    a6: { name: 'Rippling Waves', text: 'After a Basic ATK, the next action is Advanced Forward by 20%.' },
  },

  eidolons: {
    1: { name: 'Extirpating Slash', text: 'vs enemies at 80% HP or lower: CRIT Rate +15% and ignore 20% DEF.' },
    2: { name: 'Dancing Butterfly', text: 'Skill SPD boost stacks up to 2 times.' },
    3: { name: 'Dazzling Tumult', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    4: { name: 'Flitting Phantasm', text: 'Regenerates 15 Energy when an enemy is defeated.' },
    5: { name: 'Piercing Shards', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    6: {
      name: 'Shattering Shambles',
      text:
        'After Ultimate, the target gets Butterfly Flurry for 3 turns. Attacks on it deal extra True DMG equal to 30% ' +
        'of the Ultimate DMG. Defeating it (by any unit) triggers the Talent. Removed if Seele is downed.',
    },
  },

  /** Event wiring for Talent, traces, eidolons and technique. */
  setup(ctx) {
    const { api, self } = ctx;
    const autoSkillAvailable = oncePerTurn(ctx, 'seele.autoSkill');

    // Track whether we are inside the Resurgence extra turn. Extra turns are not real turns, so
    // her once-per-turn auto-Skill does not reset in them (only at her next real turn start).
    ctx.on('extraTurnStart', ({ unit }) => {
      if (unit.id === self.id) self.data.inExtraTurn = true;
    });
    ctx.on('extraTurnEnd', ({ unit }) => {
      if (unit.id === self.id) self.data.inExtraTurn = false;
    });
    ctx.on('beforeAction', ({ unit }) => {
      if (unit.id === self.id) self.data.resurgenceThisAction = false;
    });

    // Talent: Resurgence. A6/E4/A2 also listen to kills.
    ctx.on('unitDefeated', ({ unit: dead, killer, slot }) => {
      if (dead.side === self.side) return;
      const killedBySeele = killer?.id === self.id;
      const markedKill = ctx.eidolon >= 6 && dead.buffs.some((b) => b.def.id === E6_MARK_ID);

      if (killedBySeele) {
        if (ctx.traces.a2) {
          api.addBuff(
            self,
            {
              id: 'seele.nightshade',
              name: 'Nightshade',
              kind: 'buff',
              duration: 3,
              maxStacks: 3,
              modifiers: [{ stat: 'dmgBoost', value: 0.5 }],
            },
            { source: self },
          );
        }
        if (ctx.eidolon >= 4) api.gainEnergy(self, 15);
      }

      const validSlot = slot === 'basic' || slot === 'skill' || slot === 'ult';
      const triggers = (killedBySeele && validSlot) || markedKill;
      if (!triggers || self.data.resurgenceThisAction) return;
      // Kills inside the extra turn do not chain, except Ultimate kills (confirmed by lee).
      if (self.data.inExtraTurn && slot !== 'ult') return;
      self.data.resurgenceThisAction = true;
      enterAmplification(ctx);
      // The extra turn joins the back of the shared action queue at the moment of the kill
      // (confirmed by lee, 2026-12-17). An Ult pressed during Resurgence waits for it to end.
      api.queueExtraTurn(self, { label: 'Resurgence' });
    });

    // Skill: automatic Skill after an ally hits an enemy at <=50% HP.
    ctx.on('afterAttack', (info) => {
      if (info.unit.side !== self.side || !self.alive) return;
      if (!SEELE_AUTO_SKILL_FROM_SELF && info.unit.id === self.id) return;
      if (info.label.startsWith(AUTO_SKILL)) return; // never chain on itself (nor on its Coup de Main copy)
      const lowTarget = info.targets.find((t) => t.side !== self.side && t.alive && HP_RATIO(ctx, t) <= 0.5);
      const anyLowHit = info.targets.some((t) => t.side !== self.side && (!t.alive || HP_RATIO(ctx, t) <= 0.5));
      if (!anyLowHit || !autoSkillAvailable()) return;
      // It cuts in front of any Resurgence still waiting (confirmed by lee, 2026-12-17), so
      // Skill kill -> Ult kill -> auto-Skill kill plays all three before the Resurgences.
      api.queueFollowUp(self, {
        label: AUTO_SKILL,
        tags: ['skill'],
        uses: 'skill', // it counts as using her Skill (lee 2026-12-22)
        run: () => {
          // "If there are no valid targets, she attacks the enemy with the lowest HP percentage" (whatever the fight's target priority).
          const target = lowTarget?.alive ? lowTarget : lowestHpEnemy(ctx);
          if (!target) return;
          const a = createAbilityContext(ctx, seele, 'skill', target);
          // Same effect as the Skill, without SP or Energy (the engine skips both for queued actions).
          seele.abilities.skill.run!(a);
        },
      }, { beforeExtraTurnsOf: self });
    });

    // E1: CRIT Rate +15% and DEF ignore 20% vs targets at <=80% HP.
    if (ctx.eidolon >= 1) {
      const lowHp = { custom: (q: { hit?: { target: UnitState } }) => !!q.hit && HP_RATIO(ctx, q.hit.target) <= 0.8 };
      api.addAura(self, 'seele.e1', (u) => u.id === self.id, [
        { stat: 'critRate', value: 0.15, when: lowHp },
        { stat: 'defIgnore', value: 0.2, when: lowHp },
      ]);
    }

    // E6: attacks on a marked enemy add True DMG = 30% of the Ult DMG that applied the mark.
    if (ctx.eidolon >= 6) {
      ctx.on('afterAttack', (info) => {
        if (info.unit.side !== self.side || !self.alive) return;
        for (const t of info.targets) {
          const mark = api.getBuff(t, E6_MARK_ID);
          if (!mark || !t.alive) continue;
          api.dealDamage({
            source: self,
            target: t,
            label: 'Seele E6 True DMG',
            tags: ['trueDmg', 'additional'],
            element: 'quantum',
            scaling: 'atk',
            multiplier: 0,
            fixedDamage: 0.3 * (mark.data.ultDamage ?? 0),
            ownRecord: true,
          });
        }
      });
      ctx.on('unitDefeated', ({ unit }) => {
        if (unit.id !== self.id) return;
        for (const e of api.enemies(self)) api.removeBuff(e, E6_MARK_ID);
      });
    }

    // Technique: Amplification + one guaranteed CRIT hit at battle start, if it was used.
    ctx.on('battleStart', () => {
      if (!ctx.techniqueUsed) return;
      enterAmplification(ctx);
      const enemies = api.enemies(self);
      const target = enemies[Math.floor(api.rng() * enemies.length)];
      if (!target) return;
      api.dealDamage({
        source: self,
        target,
        label: 'Seele Phantom Illusion',
        tags: ['technique'],
        element: 'quantum',
        scaling: 'atk',
        multiplier: ctx.param('skill', 'dmg'),
        extraModifiers: [{ stat: 'critRate', value: 1 }],
      });
    });
  },
};
