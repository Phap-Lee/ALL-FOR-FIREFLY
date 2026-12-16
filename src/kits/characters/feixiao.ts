/**
 * Feixiao — 5★ Hunt, Wind. Archetype: follow-up attacker without Energy.
 *
 * Shows: a custom Ultimate resource (Flying Aureus) instead of Energy,
 * follow-ups triggered by teammates' attacks, an Ultimate whose hits change
 * with the target's Break state, tag re-labelling (A4: Ult counts as
 * Follow-up), and a conditional CRIT DMG bonus with a HitFilter.
 */
import { basic, flat, skill, ult } from '../../core/scaling';
import type { CharacterKit, KitContext, StatModifier, UnitState } from '../../core/types';
import { lowestHpEnemy, oncePerTurn } from '../runtime';

const FA = 'flyingAureus';

/** Talent follow-up: 110% ATK Wind, then +60% DMG for 2 turns. */
function talentFollowUp(ctx: KitContext, target: UnitState): void {
  const t = target.alive ? target : lowestHpEnemy(ctx);
  if (!t) return;
  ctx.api.addBuff(
    ctx.self,
    {
      id: 'feixiao.thunderhunt',
      name: 'Thunderhunt',
      kind: 'buff',
      duration: 2,
      modifiers: [{ stat: 'dmgBoost', value: ctx.param('talent', 'dmgBuff') }],
    },
    { source: ctx.self },
  );
  const e6 = ctx.eidolon >= 6;
  ctx.api.dealDamage({
    source: ctx.self,
    target: t,
    label: 'Feixiao Thunderhunt',
    slot: 'talent',
    tags: e6 ? ['followUp', 'ult'] : ['followUp'],
    element: 'wind',
    scaling: 'atk',
    multiplier: ctx.param('talent', 'dmg') + (e6 ? 1.4 : 0),
    toughness: ctx.eidolon >= 4 ? 10 : 5,
  });
  if (ctx.eidolon >= 4) {
    ctx.api.addBuff(
      ctx.self,
      { id: 'feixiao.e4', name: 'Stormborn SPD', kind: 'buff', duration: 2, modifiers: [{ stat: 'spdPct', value: 0.08 }] },
      { source: ctx.self },
    );
  }
}

export const feixiao: CharacterKit = {
  id: 'feixiao',
  name: 'Feixiao',
  rarity: 5,
  path: 'hunt',
  element: 'wind',
  meta: {
    gameVersion: '4.2',
    status: 'live',
    sources: ['https://www.prydwen.gg/star-rail/characters/feixiao'],
    guesses: [
      'Talent follow-up triggers on OTHER allies\' attacks only (Skill forces one); from memory of the in-game text, verify.',
      'Skill\'s extra Talent follow-up does not use up the once-per-turn Talent trigger.',
      'Ultimate Toughness: 5 per Blitz/Skyward hit (30 total), 0 on the final 160% hit.',
      'Heavenpath: a turn with no Talent follow-up counts as 1 attack toward the next Flying Aureus.',
      'E1 (extra Ult DMG per hit) not modelled yet.',
    ],
  },
  baseStats: { hp: 1047, atk: 601, def: 388, spd: 112 },
  ultResource: { key: FA, label: 'Flying Aureus', cost: 6, max: 12, start: 0 },

  abilities: {
    basic: {
      name: 'Boltsunder',
      text: 'Deals Wind DMG equal to 100% of Feixiao\'s ATK to one enemy.',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 0,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10 });
      },
    },
    skill: {
      name: 'Waraxe',
      text: 'Deals Wind DMG equal to 200% ATK to one enemy, then launches 1 Talent follow-up on it.',
      tags: ['skill'],
      target: 'singleEnemy',
      energy: 0,
      toughness: { main: 20 },
      params: { dmg: skill(2.0) },
      run(a) {
        a.hit(a.target, a.param('skill', 'dmg'), { toughness: 20 });
        if (a.traces.a6) {
          a.api.addBuff(
            a.self,
            { id: 'feixiao.boltcatch', name: 'Boltcatch', kind: 'buff', duration: 3, modifiers: [{ stat: 'atkPct', value: 0.48 }] },
            { source: a.self },
          );
        }
        const target = a.target;
        a.api.queueFollowUp(a.self, { label: 'Feixiao Thunderhunt (Skill)', tags: ['followUp'], run: () => talentFollowUp(a, target) });
      },
    },
    ult: {
      name: 'Terrasplit',
      text:
        'Uses 6 Flying Aureus. 6 hits of 60% ATK (+30% as Boltsunder Blitz if the target is Broken, +30% as Waraxe Skyward if not), ' +
        'then a final 160% ATK hit. Reduces Toughness ignoring Weakness; Break Efficiency +100% vs unbroken targets.',
      tags: ['ult'],
      target: 'singleEnemy',
      energy: 0,
      toughness: { main: 30 },
      params: { hit: ult(0.6), bonus: ult(0.3), final: ult(1.6) },
      canUse: (ctx) => (ctx.self.resources[FA] ?? 0) >= 6,
      run(a) {
        // Engine already deducted the 6 points (ultResource.cost).
        const tags = a.traces.a4 ? (['ult', 'followUp'] as const) : (['ult'] as const);
        for (let i = 0; i < 6; i++) {
          const t = a.target.alive ? a.target : lowestHpEnemy(a);
          if (!t) return;
          a.hit(t, a.param('ult', 'hit') + a.param('ult', 'bonus'), {
            label: t.broken ? 'Feixiao Boltsunder Blitz' : 'Feixiao Waraxe Skyward',
            tags: [...tags],
            toughness: 5,
            ignoreWeakness: true,
            extraModifiers: t.broken ? [] : [{ stat: 'breakEfficiency', value: 1 }],
          });
        }
        const t = a.target.alive ? a.target : lowestHpEnemy(a);
        if (t) a.hit(t, a.param('ult', 'final'), { tags: [...tags], toughness: 0, ignoreWeakness: true });
      },
    },
    talent: {
      name: 'Thunderhunt',
      text:
        'Gains 1 Flying Aureus for every 2 attacks by allies (Ult excluded), max 12; Ult needs 6. ' +
        'After another ally attacks, launches a follow-up for 110% ATK Wind DMG on the target (once per turn, resets on her turn) ' +
        'and gains DMG +60% for 2 turns.',
      tags: ['followUp'],
      target: 'singleEnemy',
      params: { dmg: skill(1.1), dmgBuff: skill(0.6) },
    },
    technique: {
      name: 'Stormborn',
      text: 'Gain 1 Flying Aureus on entering battle. At the start of each wave, deal guaranteed-CRIT Wind DMG of 200% ATK to all enemies.',
      tags: ['technique'],
      target: 'allEnemies',
      params: { dmg: flat(2.0) },
    },
  },

  traces: {
    minor: { atkPct: 0.28, critRate: 0.12, defPct: 0.125 },
    a2: { name: 'Heavenpath', text: 'Gain 3 Flying Aureus at battle start. A turn without a Talent follow-up counts toward the next point.' },
    a4: { name: 'Formshift', text: 'Ultimate DMG counts as Follow-up DMG. Follow-up CRIT DMG +36%.' },
    a6: { name: 'Boltcatch', text: 'After using Skill, ATK +48% for 3 turns.' },
  },

  eidolons: {
    1: { name: 'Skyward I Quell', text: 'Each Blitz/Skyward adds Ult DMG equal to 10% of its DMG, up to 5 stacks. (not modelled yet)' },
    2: { name: 'Moonward I Wish', text: 'Each ally Follow-up gives 1 Flying Aureus, up to 6 per turn.' },
    3: { name: 'Starward I Bode', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    4: { name: 'Stormward I Hear', text: 'Talent follow-up Toughness +100%; SPD +8% for 2 turns when it launches.' },
    5: { name: 'Heavenward I Leap', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    6: { name: 'Homeward I Near', text: 'Ult All-Type RES PEN +20%. Talent follow-up counts as Ult DMG, multiplier +140%.' },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const talentAvailable = oncePerTurn(ctx, 'feixiao.talent');
    self.data.attackCounter = 0;

    const countAttack = () => {
      self.data.attackCounter = (self.data.attackCounter as number) + 1;
      if ((self.data.attackCounter as number) >= 2) {
        self.data.attackCounter = 0;
        api.gainResource(self, FA, 1);
      }
    };

    ctx.on('battleStart', () => {
      if (ctx.traces.a2) api.gainResource(self, FA, 3);
      // GUESS: assumes technique was used before battle.
      api.gainResource(self, FA, 1);
    });

    ctx.on('waveStart', () => {
      // Technique opener on every wave. GUESS: always used.
      for (const e of api.enemies(self)) {
        api.dealDamage({
          source: self,
          target: e,
          label: 'Feixiao Stormborn',
          tags: ['technique'],
          element: 'wind',
          scaling: 'atk',
          multiplier: ctx.param('technique', 'dmg'),
          extraModifiers: [{ stat: 'critRate', value: 1 }],
        });
      }
    });

    // A4: Follow-up CRIT DMG +36%. E6: Ult RES PEN +20%.
    const mods: StatModifier[] = [];
    if (ctx.traces.a4) mods.push({ stat: 'critDmg', value: 0.36, when: { tags: ['followUp'] } });
    if (ctx.eidolon >= 6) mods.push({ stat: 'resPen', value: 0.2, when: { tags: ['ult'] } });
    if (mods.length) api.addAura(self, 'feixiao.passives', (u) => u.id === self.id, mods);

    // Flying Aureus: every ally attack except Feixiao's Ult counts.
    ctx.on('afterAttack', (info) => {
      if (info.unit.side !== self.side) return;
      const isFeixiaoUlt = info.unit.id === self.id && info.slot === 'ult';
      if (!isFeixiaoUlt) countAttack();

      // E2: each ally follow-up gives 1 point, up to 6 per turn.
      if (ctx.eidolon >= 2 && info.tags.includes('followUp') && !isFeixiaoUlt) {
        const used = (self.data.e2Count as number | undefined) ?? 0;
        if (used < 6) {
          self.data.e2Count = used + 1;
          api.gainResource(self, FA, 1);
        }
      }

      // Talent: follow-up after a teammate attacks.
      if (info.unit.id === self.id || !self.alive) return;
      const target = info.targets.find((t) => t.side !== self.side);
      if (!target || !talentAvailable()) return;
      self.data.talentFiredThisTurn = true;
      api.queueFollowUp(self, { label: 'Feixiao Thunderhunt', tags: ['followUp'], run: () => talentFollowUp(ctx, target) });
    });

    ctx.on('turnStart', ({ unit }) => {
      if (unit.id !== self.id) return;
      self.data.e2Count = 0;
      if (ctx.traces.a2 && !self.data.talentFiredThisTurn) countAttack();
      self.data.talentFiredThisTurn = false;
    });
  },

  policy: {
    chooseAction(ctx) {
      const target = lowestHpEnemy(ctx);
      return ctx.api.sp > 0 ? { slot: 'skill', target } : { slot: 'basic', target };
    },
    wantsUlt: () => true,
  },
};
