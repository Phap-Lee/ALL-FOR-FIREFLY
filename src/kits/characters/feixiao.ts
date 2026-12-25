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
import { autoTargetEnemy, multiHit, oncePerTurn } from '../runtime';

const FA = 'flyingAureus';

/** Talent follow-up: 110% ATK Wind, then +60% DMG for 2 turns. */
function talentFollowUp(ctx: KitContext, target: UnitState): void {
  const t = target.alive ? target : autoTargetEnemy(ctx);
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
  signatureLightCone: 'i-venture-forth-to-hunt',
  path: 'hunt',
  element: 'wind',
  meta: {
    gameVersion: '4.2',
    releasedIn: '2.5',
    status: 'live',
    sources: ['https://hsr.nanoka.cc/character/1220', 'https://www.prydwen.gg/star-rail/characters/feixiao'],
    notes: [
      'Confirmed by lee 2026-12-22: Default policy: Skill whenever there is a Skill Point, else Basic ATK; Ultimate as soon as it is ready.',
      'Confirmed by lee: the Talent follow-up triggers on other allies\' attacks only; her Skill adds one that does not use up the once-per-turn Talent trigger.',
      'Confirmed by lee: Ultimate Toughness is 5 per Blitz/Skyward hit (doubled to 10 by the +100% Break Efficiency while the target is not Broken), 0 on the final 160% hit.',
      'Confirmed by lee: Heavenpath, if no ally triggered her Talent follow-up since her last turn, she gets 1 of the 2 attacks needed for a Flying Aureus at the start of her turn.',
      'Checked on nanoka.cc (4.7): Lv80 base stats, traces, every ability level 1-15, Toughness per hit, E1 text.',
      'Confirmed by lee 2026-12-19: E1: "after launching" read as the stack landing after each hit, so hit 1 gets +0%, hit 6 and the final hit +50%.',
    ],
  },
  // Lv80 base stats with the game's hidden decimals (nanoka.cc).
  baseStats: { hp: 1047.816, atk: 601.524, def: 388.08, spd: 112 },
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
        multiHit(a, a.target, a.param('basic', 'dmg'), [0.2, 0.2, 0.6], { toughness: 10 });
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
        multiHit(a, a.target, a.param('skill', 'dmg'), [0.34, 0.33, 0.33], { toughness: 20 });
        if (a.traces.a6) {
          a.api.addBuff(
            a.self,
            { id: 'feixiao.boltcatch', name: 'Boltcatch', kind: 'buff', duration: 3, modifiers: [{ stat: 'atkPct', value: 0.48 }] },
            { source: a.self },
          );
        }
        const target = a.target;
        a.api.queueFollowUp(a.self, { label: 'Feixiao Thunderhunt (from Skill)', tags: ['followUp'], run: () => talentFollowUp(a, target) });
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
      // bonus grows on the Skill curve (nanoka: 30% at Lv10, 33% at Lv12), not the Ultimate one.
      params: { hit: ult(0.6), bonus: skill(0.3), final: ult(1.6) },
      canUse: (ctx) => (ctx.self.resources[FA] ?? 0) >= 6,
      run(a) {
        // Engine already deducted the 6 points (ultResource.cost).
        const tags = a.traces.a4 ? (['ult', 'followUp'] as const) : (['ult'] as const);
        // E1: every Blitz/Skyward adds 10% of the original DMG to the rest of this Ult, up to 5 stacks. It goes
        // in the "X% of the original DMG" bucket (finalMultiplier): her own stacks add up, other effects of that kind multiply (lee 2026-12-25).
        const e1 = (stacks: number) => (a.eidolon >= 1 ? 1 + 0.1 * Math.min(5, stacks) : 1);
        for (let i = 0; i < 6; i++) {
          const t = a.target.alive ? a.target : autoTargetEnemy(a);
          if (!t) return;
          // Boltsunder Blitz is 2 hits (10% + 90%), Waraxe Skyward 1 (wiki).
          multiHit(a, t, a.param('ult', 'hit') + a.param('ult', 'bonus'), t.broken ? [0.1, 0.9] : [1], {
            ...(e1(i) > 1 ? { finalMultiplier: e1(i) } : {}),
            label: t.broken ? 'Feixiao Boltsunder Blitz' : 'Feixiao Waraxe Skyward',
            tags: [...tags],
            toughness: 5,
            ignoreWeakness: true,
            extraModifiers: t.broken ? [] : [{ stat: 'breakEfficiency', value: 1 }],
          });
        }
        const t = a.target.alive ? a.target : autoTargetEnemy(a);
        if (t) a.hit(t, a.param('ult', 'final'), { ...(e1(6) > 1 ? { finalMultiplier: e1(6) } : {}), tags: [...tags], toughness: 0, ignoreWeakness: true });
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
    1: {
      name: 'Skyward I Quell',
      text: 'After each Boltsunder Blitz or Waraxe Skyward, the rest of this Ultimate deals extra DMG equal to 10% of the original DMG, stacking up to 5 times.',
    },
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
      // Technique: +1 Flying Aureus, only if it was used before the fight.
      if (ctx.techniqueUsed) api.gainResource(self, FA, 1);
    });

    ctx.on('waveStart', () => {
      // Technique opener on every wave, only if it was used.
      if (!ctx.techniqueUsed) return;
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
      const target = autoTargetEnemy(ctx);
      return ctx.api.sp > 0 ? { slot: 'skill', target } : { slot: 'basic', target };
    },
    wantsUlt: () => true,
  },
};
