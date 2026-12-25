/**
 * Cavern relic sets (2-piece and 4-piece).
 * Static bonuses go in `modifiers`; anything conditional is a `setup` script.
 * A 4-piece wearer also has the 2-piece bonus (the engine runs both).
 */
import type { KitContext, RelicSetDef, UnitState } from '../../core/types';
import { buffWithMemosprite, countDebuffs, countDots, hasDebuff, hasStatus, hpPct, isBareBreakDmg, isDefReduced, isMemospriteOf, isTeamUnit, lowersDef, onDebuffInflicted } from '../helpers';
import { oncePerTurn } from '../runtime';
import { certifiedBanger } from '../elation';
import { FINALITY_TRACE } from '../finality';
import { betaRelicMeta, NANOKA_RELICS, relicMeta } from './common';

const isSkill = (slot?: string) => slot === 'skill' || slot === 'enhancedSkill';
const buffSelf = (ctx: KitContext, def: Parameters<KitContext['api']['addBuff']>[1]) => ctx.api.addBuff(ctx.self, def, { source: ctx.self });

// ───────────── Version 1.0 ─────────────

export const passerbyOfWanderingCloud: RelicSetDef = {
  id: 'passerby-of-wandering-cloud',
  name: 'Passerby of Wandering Cloud',
  kind: 'relic',
  meta: relicMeta(101, '1.0'),
  bonuses: {
    2: { text: 'Increases Outgoing Healing by 10%.', modifiers: [{ stat: 'healBoost', value: 0.1 }] },
    4: {
      text: 'At the start of the battle, immediately regenerates 1 Skill Point.',
      setup(ctx) {
        ctx.on('battleStart', () => ctx.api.gainSP(1, ctx.self));
      },
    },
  },
};

export const musketeerOfWildWheat: RelicSetDef = {
  id: 'musketeer-of-wild-wheat',
  name: 'Musketeer of Wild Wheat',
  kind: 'relic',
  meta: relicMeta(102, '1.0'),
  bonuses: {
    2: { text: 'Increases ATK by 12%.', modifiers: [{ stat: 'atkPct', value: 0.12 }] },
    4: {
      text: "The wearer's SPD increases by 6% and DMG dealt by Basic ATK increases by 10%.",
      modifiers: [
        { stat: 'spdPct', value: 0.06 },
        { stat: 'dmgBoost', value: 0.1, when: { tags: ['basic'] } },
      ],
    },
  },
};

export const knightOfPurityPalace: RelicSetDef = {
  id: 'knight-of-purity-palace',
  name: 'Knight of Purity Palace',
  kind: 'relic',
  meta: relicMeta(103, '1.0'),
  bonuses: {
    2: { text: 'Increases DEF by 15%.', modifiers: [{ stat: 'defPct', value: 0.15 }] },
    4: { text: 'Increases the max DMG that can be absorbed by the Shield created by the wearer by 20%.', modifiers: [{ stat: 'shieldBoost', value: 0.2 }] },
  },
};

export const hunterOfGlacialForest: RelicSetDef = {
  id: 'hunter-of-glacial-forest',
  name: 'Hunter of Glacial Forest',
  kind: 'relic',
  meta: relicMeta(104, '1.0', [], ["Wiki gameplay notes: an Ultimate used in the wearer's own turn does not count that turn down."]),
  bonuses: {
    2: { text: 'Increases Ice DMG by 10%.', modifiers: [{ stat: 'iceDmgBoost', value: 0.1 }] },
    4: {
      text: 'After the wearer uses their Ultimate, their CRIT DMG increases by 25% for 2 turn(s).',
      setup(ctx) {
        ctx.on('afterAction', ({ unit, slot }) => {
          if (unit.id !== ctx.self.id || slot !== 'ult') return;
          buffSelf(ctx, { id: 'relic.hunterGlacial', name: 'Hunter of Glacial Forest', kind: 'buff', duration: 2, modifiers: [{ stat: 'critDmg', value: 0.25 }] });
        });
      },
    },
  },
};

export const championOfStreetwiseBoxing: RelicSetDef = {
  id: 'champion-of-streetwise-boxing',
  name: 'Champion of Streetwise Boxing',
  kind: 'relic',
  meta: relicMeta(105, '1.0', [], [
    'Confirmed by lee 2026-12-19: "Is hit" = an enemy attack lands on the wearer (the "attacked" event). Follow-ups count as attacks.',
  ]),
  bonuses: {
    2: { text: 'Increases Physical DMG by 10%.', modifiers: [{ stat: 'physicalDmgBoost', value: 0.1 }] },
    4: {
      text: 'After the wearer attacks or is hit, their ATK increases by 5% for the rest of the battle. This effect can stack up to 5 time(s).',
      setup(ctx) {
        const stack = () =>
          buffSelf(ctx, { id: 'relic.champion', name: 'Champion of Streetwise Boxing', kind: 'buff', maxStacks: 5, dispellable: false, modifiers: [{ stat: 'atkPct', value: 0.05 }] });
        ctx.on('afterAttack', ({ unit }) => {
          if (unit.id === ctx.self.id) stack();
        });
        ctx.on('attacked', ({ target }) => {
          if (target.id === ctx.self.id) stack();
        });
      },
    },
  },
};

export const guardOfWutheringSnow: RelicSetDef = {
  id: 'guard-of-wuthering-snow',
  name: 'Guard of Wuthering Snow',
  kind: 'relic',
  meta: relicMeta(106, '1.0'),
  bonuses: {
    2: { text: 'Reduces DMG taken by 8%.', modifiers: [{ stat: 'dmgReduction', value: 0.08 }] },
    4: {
      text: "At the beginning of the turn, if the wearer's HP percentage is equal to or less than 50%, restores HP equal to 8% of their Max HP and regenerates 5 Energy.",
      setup(ctx) {
        const { api, self } = ctx;
        ctx.on('turnStart', ({ unit }) => {
          if (unit.id !== self.id || hpPct(api, self) > 0.5) return;
          api.heal(self, self, api.maxHp(self) * 0.08, 'Guard of Wuthering Snow');
          api.gainEnergy(self, 5);
        });
      },
    },
  },
};

export const firesmithOfLavaForging: RelicSetDef = {
  id: 'firesmith-of-lava-forging',
  name: 'Firesmith of Lava-Forging',
  kind: 'relic',
  meta: relicMeta(107, '1.0', [], ['Wiki gameplay notes: the Fire DMG buff is removed only by an attack; DoTs before that still get it.']),
  bonuses: {
    2: { text: 'Increases Fire DMG by 10%.', modifiers: [{ stat: 'fireDmgBoost', value: 0.1 }] },
    4: {
      text: "Increases DMG by the wearer's Skill by 12%. After unleashing Ultimate, increases the wearer's Fire DMG by 12% for the next attack.",
      modifiers: [{ stat: 'dmgBoost', value: 0.12, when: { tags: ['skill'] } }],
      setup(ctx) {
        const { api, self } = ctx;
        const id = 'relic.firesmith';
        // afterAttack of the next attack removes it; the Ultimate's own afterAttack fires before
        // its afterAction, so the buff added here is not eaten by the Ultimate itself.
        ctx.on('afterAttack', ({ unit }) => {
          if (unit.id === self.id) api.removeBuff(self, id);
        });
        ctx.on('afterAction', ({ unit, slot }) => {
          if (unit.id !== self.id || slot !== 'ult') return;
          buffSelf(ctx, { id, name: 'Firesmith of Lava-Forging', kind: 'buff', modifiers: [{ stat: 'fireDmgBoost', value: 0.12 }] });
        });
      },
    },
  },
};

export const geniusOfBrilliantStars: RelicSetDef = {
  id: 'genius-of-brilliant-stars',
  name: 'Genius of Brilliant Stars',
  kind: 'relic',
  meta: { ...relicMeta(108, '1.0'), sources: ['https://honkai-star-rail.fandom.com/wiki/Genius_of_Brilliant_Stars', `${NANOKA_RELICS}#108`] },
  bonuses: {
    2: { text: 'Quantum DMG +10%.', modifiers: [{ stat: 'quantumDmgBoost', value: 0.1 }] },
    4: {
      text: 'Ignores 10% DEF when dealing DMG. Ignores another 10% if the target has Quantum Weakness.',
      modifiers: [
        { stat: 'defIgnore', value: 0.1, when: { custom: (q) => !!q.hit } },
        { stat: 'defIgnore', value: 0.1, when: { custom: (q) => !!q.hit && q.hit.target.weaknesses.includes('quantum') } },
      ],
    },
  },
};

export const bandOfSizzlingThunder: RelicSetDef = {
  id: 'band-of-sizzling-thunder',
  name: 'Band of Sizzling Thunder',
  kind: 'relic',
  meta: relicMeta(109, '1.0', [], [
    'Wiki gameplay notes: the buff does not count down at the end of the turn the Skill was used.',
    'Confirmed by lee 2026-12-19: The ATK is gained as the Skill starts, so the Skill itself is boosted.',
  ]),
  bonuses: {
    2: { text: 'Increases Lightning DMG by 10%.', modifiers: [{ stat: 'lightningDmgBoost', value: 0.1 }] },
    4: {
      text: "When the wearer uses their Skill, increases the wearer's ATK by 20% for 1 turn(s).",
      setup(ctx) {
        ctx.on('beforeAction', ({ unit, slot }) => {
          if (unit.id !== ctx.self.id || !isSkill(slot)) return;
          buffSelf(ctx, { id: 'relic.bandSizzling', name: 'Band of Sizzling Thunder', kind: 'buff', duration: 1, modifiers: [{ stat: 'atkPct', value: 0.2 }] });
        });
      },
    },
  },
};

export const eagleOfTwilightLine: RelicSetDef = {
  id: 'eagle-of-twilight-line',
  name: 'Eagle of Twilight Line',
  kind: 'relic',
  meta: relicMeta(110, '1.0'),
  bonuses: {
    2: { text: 'Increases Wind DMG by 10%.', modifiers: [{ stat: 'windDmgBoost', value: 0.1 }] },
    4: {
      text: 'After the wearer uses their Ultimate, their action is Advanced Forward by 25%.',
      setup(ctx) {
        ctx.on('afterAction', ({ unit, slot }) => {
          if (unit.id === ctx.self.id && slot === 'ult') ctx.api.advanceAction(ctx.self, 0.25, ctx.self);
        });
      },
    },
  },
};

export const thiefOfShootingMeteor: RelicSetDef = {
  id: 'thief-of-shooting-meteor',
  name: 'Thief of Shooting Meteor',
  kind: 'relic',
  meta: relicMeta(111, '1.0'),
  bonuses: {
    2: { text: 'Increases Break Effect by 16%.', modifiers: [{ stat: 'breakEffect', value: 0.16 }] },
    4: {
      text: "Increases the wearer's Break Effect by 16%. After the wearer inflicts Weakness Break on an enemy, regenerates 3 Energy.",
      modifiers: [{ stat: 'breakEffect', value: 0.16 }],
      setup(ctx) {
        ctx.on('weaknessBreak', ({ breaker }) => {
          if (breaker.id === ctx.self.id) ctx.api.gainEnergy(ctx.self, 3);
        });
      },
    },
  },
};

export const wastelanderOfBanditryDesert: RelicSetDef = {
  id: 'wastelander-of-banditry-desert',
  name: 'Wastelander of Banditry Desert',
  kind: 'relic',
  meta: relicMeta(112, '1.0'),
  bonuses: {
    2: { text: 'Increases Imaginary DMG by 10%.', modifiers: [{ stat: 'imaginaryDmgBoost', value: 0.1 }] },
    4: {
      text:
        'When dealing DMG to debuffed enemy targets, the wearer has their CRIT Rate increased by 10%. And when they deal DMG to Imprisoned enemy targets, their CRIT DMG increases by 20%.',
      modifiers: [
        { stat: 'critRate', value: 0.1, when: { custom: (q) => !!q.hit && hasDebuff(q.hit.target) } },
        { stat: 'critDmg', value: 0.2, when: { custom: (q) => !!q.hit && hasStatus(q.hit.target, 'imprisonment') } },
      ],
    },
  },
};

// ───────────── Later versions ─────────────

export const longevousDisciple: RelicSetDef = {
  id: 'longevous-disciple',
  name: 'Longevous Disciple',
  kind: 'relic',
  meta: relicMeta(113, '1.2', [], [
    'Confirmed by lee 2026-12-19: "Is hit" = an enemy attack lands on the wearer (the "attacked" event, one stack per attack). "HP consumed by an ally or themselves" = the "hpConsumed" event, even at 1 HP.',
    'Confirmed by lee 2026-12-19: Each trigger adds 1 stack (max 2) and restarts the 2-turn duration of both stacks.',
  ]),
  bonuses: {
    2: { text: 'Max HP +12%.', modifiers: [{ stat: 'hpPct', value: 0.12 }] },
    4: {
      text: 'When the wearer is hit or has their HP consumed by an ally or themselves, CRIT Rate +8% for 2 turns, up to 2 stacks.',
      setup(ctx) {
        const { api, self } = ctx;
        const gain = () =>
          api.addBuff(
            self,
            { id: 'relic.longevous', name: 'Longevous Disciple', kind: 'buff', duration: 2, maxStacks: 2, modifiers: [{ stat: 'critRate', value: 0.08 }] },
            { source: self },
          );
        ctx.on('attacked', ({ target }) => {
          if (target.id === self.id) gain();
        });
        ctx.on('hpConsumed', ({ unit, by }) => {
          if (unit.id === self.id && by.side === self.side) gain();
        });
      },
    },
  },
};

export const messengerTraversingHackerspace: RelicSetDef = {
  id: 'messenger-traversing-hackerspace',
  name: 'Messenger Traversing Hackerspace',
  kind: 'relic',
  meta: relicMeta(114, '1.2', [], ['Confirmed by lee 2026-12-19: An "all allies" Ultimate counts as "used on an ally".']),
  bonuses: {
    2: { text: 'SPD +6%.', modifiers: [{ stat: 'spdPct', value: 0.06 }] },
    4: {
      text: 'When the wearer uses their Ultimate on an ally, SPD of all allies +12% for 1 turn. Does not stack.',
      setup(ctx) {
        ctx.on('afterAction', ({ unit, slot, targets }) => {
          if (unit.id !== ctx.self.id || slot !== 'ult') return;
          if (!targets.some((t) => t.side === ctx.self.side)) return;
          for (const ally of ctx.api.allies(ctx.self)) {
            ctx.api.addBuff(
              ally,
              { id: 'relic.messenger', name: 'Messenger', kind: 'buff', duration: 1, modifiers: [{ stat: 'spdPct', value: 0.12 }] },
              { source: ctx.self },
            );
          }
        });
      },
    },
  },
};

export const ironCavalryAgainstTheScourge: RelicSetDef = {
  id: 'iron-cavalry-against-the-scourge',
  name: 'Iron Cavalry Against the Scourge',
  kind: 'relic',
  meta: relicMeta(119, '2.3', undefined, [
    'Break Effect is read live at each hit. "Break DMG" covers the Weakness Break hit, Super Break and "X% of Break DMG" hits; Super Break gets both parts (25% at 250% Break Effect).',
    'Confirmed by lee 2026-12-19: Break DoTs (Bleed, Burn, Shock, Wind Shear) are DoT DMG and the delayed Freeze / Entanglement damage is Additional DMG, so neither counts as Break DMG, so they do not get the DEF ignore (they carry no \'break\' tag).',
  ]),
  bonuses: {
    2: { text: 'Break Effect +16%.', modifiers: [{ stat: 'breakEffect', value: 0.16 }] },
    4: {
      text: "If the wearer's Break Effect is 150% or higher, their Break DMG ignores 10% of the target's DEF. If it is 250% or higher, Super Break DMG additionally ignores 15% of the target's DEF.",
      modifiers: [
        { stat: 'defIgnore', value: (q) => (q.api.getStat(q.holder, 'breakEffect') >= 1.5 - 1e-9 ? 0.1 : 0), when: { tags: ['break', 'superBreak'] } },
        { stat: 'defIgnore', value: (q) => (q.api.getStat(q.holder, 'breakEffect') >= 2.5 - 1e-9 ? 0.15 : 0), when: { tags: ['superBreak'] } },
      ],
    },
  },
};

export const windSoaringValorous: RelicSetDef = {
  id: 'the-wind-soaring-valorous',
  name: 'The Wind-Soaring Valorous',
  kind: 'relic',
  meta: relicMeta(120, '2.3'),
  bonuses: {
    2: { text: 'ATK +12%.', modifiers: [{ stat: 'atkPct', value: 0.12 }] },
    4: {
      text: 'CRIT Rate +6%. After a Follow-up attack, Ultimate DMG +36% for 1 turn.',
      modifiers: [{ stat: 'critRate', value: 0.06 }],
      setup(ctx) {
        ctx.on('afterAttack', ({ unit, tags }) => {
          if (unit.id !== ctx.self.id || !tags.includes('followUp')) return;
          ctx.api.addBuff(
            ctx.self,
            {
              id: 'relic.windSoaring',
              name: 'Wind-Soaring Valorous',
              kind: 'buff',
              duration: 1,
              modifiers: [{ stat: 'dmgBoost', value: 0.36, when: { tags: ['ult'] } }],
            },
            { source: ctx.self },
          );
        });
      },
    },
  },
};

// ───────────── Version 1.5 ─────────────

export const ashblazingGrandDuke: RelicSetDef = {
  id: 'the-ashblazing-grand-duke',
  name: 'The Ashblazing Grand Duke',
  kind: 'relic',
  meta: relicMeta(115, '1.5', [], [
    'Confirmed by lee 2026-12-17: every enemy damaged counts, so one hit on 3 enemies gives 3 stacks.',
    'Confirmed by lee 2026-12-19: ATK stacks are gained hit by hit during the Follow-Up ATK, so each hit is boosted by the hits before it. The old stacks go away at the first hit of the next Follow-Up ATK.',
    'Confirmed by lee 2026-12-19: Any attack tagged as a Follow-Up ATK counts, e.g. Topaz\'s Skill and Numby\'s turns.',
  ]),
  bonuses: {
    2: { text: 'Increases the DMG dealt by Follow-Up ATK by 20%.', modifiers: [{ stat: 'dmgBoost', value: 0.2, when: { tags: ['followUp'] } }] },
    4: {
      text: "When the wearer uses a Follow-Up ATK, the wearer's ATK +6% for every time the Follow-Up ATK deals DMG, max 8 stacks, for 3 turns. Removed the next time the wearer uses a Follow-Up ATK.",
      setup(ctx) {
        const { api, self } = ctx;
        const id = 'relic.ashblazing';
        let fresh = true; // no Follow-Up hit yet in the current action
        ctx.on('beforeAction', () => {
          fresh = true;
        });
        // Every enemy damaged counts: a hit on 3 enemies gives 3 stacks (lee 2026-12-17).
        ctx.on('afterHit', ({ result }) => {
          const q = result.request;
          if (q.source.id !== self.id || !q.tags.includes('followUp') || q.tags.includes('additional')) return;
          if (fresh) {
            api.removeBuff(self, id);
            fresh = false;
          }
          api.addBuff(self, { id, name: 'The Ashblazing Grand Duke', kind: 'buff', duration: 3, maxStacks: 8, modifiers: [{ stat: 'atkPct', value: 0.06 }] }, { source: self, stacks: 1 });
        });
      },
    },
  },
};

export const prisonerInDeepConfinement: RelicSetDef = {
  id: 'prisoner-in-deep-confinement',
  name: 'Prisoner in Deep Confinement',
  kind: 'relic',
  meta: relicMeta(116, '1.5', [], [
    'Confirmed by lee 2026-12-19: DoTs counted: kit DoTs from anyone and the Break DoTs (Bleed, Burn, Shock, Wind Shear). Wind Shear counts once however many stacks. Freeze and Entanglement are not DoTs.',
  ]),
  bonuses: {
    2: { text: 'Increases ATK by 12%.', modifiers: [{ stat: 'atkPct', value: 0.12 }] },
    4: {
      text: 'For every DoT the enemy is afflicted with, the wearer ignores 6% of its DEF when dealing DMG to it, for up to 3 DoTs.',
      modifiers: [{ stat: 'defIgnore', value: (q) => (q.hit ? 0.06 * Math.min(3, countDots(q.hit.target)) : 0) }],
    },
  },
};

// ───────────── Version 2.0 ─────────────

export const pioneerDiverOfDeadWaters: RelicSetDef = {
  id: 'pioneer-diver-of-dead-waters',
  name: 'Pioneer Diver of Dead Waters',
  kind: 'relic',
  meta: relicMeta(117, '2.0', [], [
    'Confirmed by lee 2026-12-19: "After the wearer inflicts a debuff": any debuff she puts on an enemy (a refresh, one more stack, a Weakness Break debuff) doubles the 4-piece effects for 1 turn (counted down at the end of her turn; gained during her own turn it lasts through her next one).',
    'Confirmed by lee 2026-12-19: Debuffs are counted on the enemy being hit; each debuff counts once whatever its stacks (Arcana = 1).',
  ]),
  bonuses: {
    2: {
      text: 'Increases DMG dealt to enemies with debuffs by 12%.',
      modifiers: [{ stat: 'dmgBoost', value: 0.12, when: { custom: (q) => !!q.hit && hasDebuff(q.hit.target) } }],
    },
    4: {
      text:
        'Increases CRIT Rate by 4%. The wearer deals 8%/12% increased CRIT DMG to enemies with at least 2/3 debuffs. After the wearer inflicts a debuff on enemy targets, ' +
        'the aforementioned effects increase by 100%, lasting for 1 turn(s).',
      setup(ctx) {
        const { api, self } = ctx;
        const BOOST = 'relic.pioneer.boost';
        const mult = () => (api.getBuff(self, BOOST) ? 2 : 1);
        api.addAura(self, 'relic.pioneer', (u) => u.id === self.id, [
          { stat: 'critRate', value: () => 0.04 * mult() },
          {
            stat: 'critDmg',
            value: (q) => {
              if (!q.hit) return 0;
              const n = countDebuffs(q.hit.target);
              return (n >= 3 ? 0.12 : n >= 2 ? 0.08 : 0) * mult();
            },
          },
        ]);
        onDebuffInflicted(ctx, () => {
          api.addBuff(self, { id: BOOST, name: 'Pioneer Diver', kind: 'buff', dispellable: false, duration: 1 }, { source: self });
        });
      },
    },
  },
};

export const watchmakerMasterOfDreamMachinations: RelicSetDef = {
  id: 'watchmaker-master-of-dream-machinations',
  name: 'Watchmaker, Master of Dream Machinations',
  kind: 'relic',
  meta: relicMeta(118, '2.0', [], [
    'Confirmed by lee 2026-12-19: An "all allies" Ultimate counts as "used on an ally" (as Messenger).',
    'Confirmed by lee 2026-12-19: Two wearers share one buff (same id): the newest Ultimate refreshes it.',
  ]),
  bonuses: {
    2: { text: 'Increases Break Effect by 16%.', modifiers: [{ stat: 'breakEffect', value: 0.16 }] },
    4: {
      text: "When the wearer uses their Ultimate on an ally, all allies' Break Effect increases by 30% for 2 turn(s). This effect cannot be stacked.",
      setup(ctx) {
        ctx.on('afterAction', ({ unit, slot, targets }) => {
          if (unit.id !== ctx.self.id || slot !== 'ult') return;
          if (!targets.some((t) => t.side === ctx.self.side)) return;
          for (const ally of ctx.api.allies(ctx.self)) {
            ctx.api.addBuff(
              ally,
              { id: 'relic.watchmaker', name: 'Watchmaker', kind: 'buff', duration: 2, modifiers: [{ stat: 'breakEffect', value: 0.3 }] },
              { source: ctx.self },
            );
          }
        });
      },
    },
  },
};

// ───────────── Version 2.6 ─────────────

export const sacerdosRelivedOrdeal: RelicSetDef = {
  id: 'sacerdos-relived-ordeal',
  name: "Sacerdos' Relived Ordeal",
  kind: 'relic',
  meta: relicMeta(121, '2.6', [], [
    'Confirmed by lee 2026-12-20: "On one ally target" = an ability whose target type is a single ally (Skill, Enhanced Skill or Ultimate); self-only, all-ally, Blast and enemy abilities do not count. Casting it on the wearer themselves counts.',
    'Confirmed by lee 2026-12-20: no "cannot be stacked" clause: each wearer puts their OWN 2-stack buff on the target (buff id per wearer), so two wearers can give up to 4 stacks (+72% CRIT DMG); each trigger adds 1 stack to that wearer\'s buff and refreshes its 2 turns, counted on the buffed ally\'s turns.',
  ]),
  bonuses: {
    2: { text: 'Increases SPD by 6%.', modifiers: [{ stat: 'spdPct', value: 0.06 }] },
    4: {
      text: "When using Skill or Ultimate on one ally target, increases the ability target's CRIT DMG by 18%, lasting for 2 turn(s). This effect can stack up to 2 time(s).",
      setup(ctx) {
        ctx.on('afterAction', ({ unit, slot, targets, targetType }) => {
          if (unit.id !== ctx.self.id || (!isSkill(slot) && slot !== 'ult') || targetType !== 'singleAlly') return;
          const target = targets[0];
          if (!target || !target.alive || target.side !== ctx.self.side) return;
          ctx.api.addBuff(
            target,
            // One buff per wearer (lee 2026-12-20): two wearers stack up to 4.
            { id: `relic.sacerdos.${ctx.self.id}`, name: "Sacerdos' Relived Ordeal", kind: 'buff', duration: 2, maxStacks: 2, modifiers: [{ stat: 'critDmg', value: 0.18 }] },
            { source: ctx.self, stacks: 1 },
          );
        });
      },
    },
  },
};

export const scholarLostInErudition: RelicSetDef = {
  id: 'scholar-lost-in-erudition',
  name: 'Scholar Lost in Erudition',
  kind: 'relic',
  meta: relicMeta(122, '2.6', [], [
    'Confirmed by lee 2026-12-20: the extra +25% goes to every hit of the next Skill or Enhanced Skill after the Ultimate and is used up when that Skill ends, even a Skill that deals no DMG; a second Ultimate before it does not stack it.',
  ]),
  bonuses: {
    2: { text: 'Increases CRIT Rate by 8%.', modifiers: [{ stat: 'critRate', value: 0.08 }] },
    4: {
      text: 'Increases DMG dealt by Skill and Ultimate by 20%. After using Ultimate, additionally increases the DMG dealt by the next Skill by 25%.',
      modifiers: [{ stat: 'dmgBoost', value: 0.2, when: { tags: ['skill', 'ult'] } }],
      setup(ctx) {
        const NEXT = 'relic.scholarNextSkill';
        ctx.on('ultUsed', ({ unit }) => {
          if (unit.id !== ctx.self.id) return;
          buffSelf(ctx, { id: NEXT, name: 'Scholar Lost in Erudition (next Skill)', kind: 'buff', dispellable: false, modifiers: [{ stat: 'dmgBoost', value: 0.25, when: { tags: ['skill'] } }] });
        });
        ctx.on('afterAction', ({ unit, slot }) => {
          if (unit.id === ctx.self.id && isSkill(slot)) ctx.api.removeBuff(ctx.self, NEXT);
        });
      },
    },
  },
};

// ───────────── Version 3.0 ─────────────

export const heroOfTriumphantSong: RelicSetDef = {
  id: 'hero-of-triumphant-song',
  name: 'Hero of Triumphant Song',
  kind: 'relic',
  meta: relicMeta(123, '3.0', [], [
    'Confirmed by lee 2026-12-20: the CRIT DMG is given when the memosprite\'s attack begins, before its first hit, also inside a Joint ATK (Aglaea\'s half resolves without it if it was not already up, Garmentmaker\'s half gets it) and Mem\'s part of the Trailblazer\'s Ultimate.',
    'Confirmed by lee 2026-12-20: only the memosprite\'s attack hits count (its attacking Memosprite Skill or its half of a Joint ATK), once per action; DoTs, Break DMG, Additional DMG and non-attacking Memosprite Skills (Mem\'s Lemme! Help You!) do not.',
    'Confirmed by lee 2026-12-20: each copy counts down on its holder\'s own turns; a memosprite summoned later does not get a copy already running; re-triggering refreshes it (no stacking).',
  ]),
  bonuses: {
    2: { text: 'Increases ATK by 12%.', modifiers: [{ stat: 'atkPct', value: 0.12 }] },
    4: {
      text: "While the wearer's memosprite is on the field, increases the wearer's SPD by 6%. When the wearer's memosprite attacks, increases the wearer's and memosprite's CRIT DMG by 30%, lasting for 2 turn(s).",
      setup(ctx) {
        const { api, self } = ctx;
        const cd = () => buffWithMemosprite(api, self, { id: 'relic.heroTriumphant', name: 'Hero of Triumphant Song', kind: 'buff', duration: 2, modifiers: [{ stat: 'critDmg', value: 0.3 }] });
        ctx.on('battleStart', () => {
          api.addAura(self, 'relic.heroTriumphant.spd', (u) => u.id === self.id && api.memospriteOf(self) !== undefined, [{ stat: 'spdPct', value: 0.06 }]);
        });
        // Once per action, right before the memosprite's first attack hit (its own turn or its half of a Joint ATK).
        let given = false;
        ctx.on('beforeAction', () => {
          given = false;
        });
        ctx.on('beforeHit', ({ req }) => {
          if (given || !isMemospriteOf(req.source, self) || req.target.side === self.side) return;
          if (isBareBreakDmg(req) || req.tags.some((t) => t === 'dot' || t === 'superBreak' || t === 'additional')) return;
          given = true;
          cd();
        });
      },
    },
  },
};

export const poetOfMourningCollapse: RelicSetDef = {
  id: 'poet-of-mourning-collapse',
  name: 'Poet of Mourning Collapse',
  kind: 'relic',
  meta: relicMeta(124, '3.0', [], [
    'Confirmed by lee 2026-12-20: "before entering battle" = the wearer\'s pre-combat SPD (stat sheet, the -8% included); the CRIT Rate then stays for the whole battle even if SPD changes, and also applies to the memosprite, including one summoned mid-battle. Below 95 SPD gives +32% (not +20% +32%).',
  ]),
  bonuses: {
    2: { text: 'Increases Quantum DMG by 10%.', modifiers: [{ stat: 'quantumDmgBoost', value: 0.1 }] },
    4: {
      text:
        "Decreases the wearer's SPD by 8%. Before entering battle, if the wearer's SPD is lower than 110/95, increases the wearer's CRIT Rate by 20%/32%. " +
        "This effect applies to the wearer's memosprite at the same time.",
      modifiers: [{ stat: 'spdPct', value: -0.08 }],
      setup(ctx) {
        const { api, self } = ctx;
        // "Before entering battle": read while the scripts are set up, before any battle-start effect.
        const spd = api.sheetTotal(self, 'spd');
        const cr = spd < 95 ? 0.32 : spd < 110 ? 0.2 : 0;
        if (cr > 0) api.addAura(self, 'relic.poetMourning', (u) => u.id === self.id || isMemospriteOf(u, self), [{ stat: 'critRate', value: cr }]);
      },
    },
  },
};

// ───────────── Version 3.3 ─────────────

export const warriorGoddessOfSunAndThunder: RelicSetDef = {
  id: 'warrior-goddess-of-sun-and-thunder',
  name: 'Warrior Goddess of Sun and Thunder',
  kind: 'relic',
  meta: relicMeta(125, '3.3', [], [
    'Confirmed by lee 2026-12-22: "Ally targets other than themselves" = any character or memosprite except the wearer and the wearer\'s own memosprite. Any heal counts (a full-HP ally too).',
    'Confirmed by lee 2026-12-22: Once per turn = once per turn of the wearer; Gentle Rain lasts 2 of the wearer\'s turns and each new trigger refreshes it.',
    'Confirmed by lee 2026-12-22: The +15% CRIT DMG reaches memosprites (team buff). "Cannot stack": with several wearers the team gets it once; each wearer keeps their own SPD +6%.',
  ]),
  bonuses: {
    2: { text: 'Increases SPD by 6%.', modifiers: [{ stat: 'spdPct', value: 0.06 }] },
    4: {
      text:
        'When the wearer or their memosprite heals an ally other than themselves, the wearer gains "Gentle Rain" for 2 turn(s), once per turn. While the wearer has "Gentle Rain", SPD +6% and all allies\' CRIT DMG +15%. This effect cannot stack.',
      setup(ctx) {
        const { api, self } = ctx;
        const ID = 'relic.gentleRain';
        const ready = oncePerTurn(ctx, ID);
        const mine = (u: UnitState) => u.id === self.id || isMemospriteOf(u, self);
        ctx.on('healed', ({ source, target }) => {
          if (!mine(source) || mine(target) || target.side !== self.side || !isTeamUnit(target) || !ready()) return;
          buffSelf(ctx, { id: ID, name: 'Gentle Rain', kind: 'buff', duration: 2, modifiers: [{ stat: 'spdPct', value: 0.06 }] });
        });
        // No stacking: only the first ally with Gentle Rain gives the team its CRIT DMG.
        const leads = () => api.allies(self).find((u) => u.buffs.some((b) => b.def.id === ID))?.id === self.id;
        api.addAura(self, `${ID}.team`, (u) => u.side === self.side && isTeamUnit(u) && leads(), [{ stat: 'critDmg', value: 0.15 }]);
      },
    },
  },
};

export const wavestriderCaptain: RelicSetDef = {
  id: 'wavestrider-captain',
  name: 'Wavestrider Captain',
  kind: 'relic',
  meta: relicMeta(126, '3.3', [], [
    'Confirmed by lee 2026-12-22: Help: +1 whenever another ally (memosprites included) uses an ability aimed at one ally (the wearer) or at all allies. Ultimates the game marks as self-targeted (Robin) and passive effects do not count.',
    'Confirmed by lee 2026-12-22: Help is counted when that ability starts and never expires. With 2 Help the Ultimate uses both up before its damage, so that Ultimate already has ATK +48%.',
    'Confirmed by lee 2026-12-22: The ATK +48% lasts until the end of the wearer\'s next turn (an Ultimate used outside the wearer\'s own turn: that next turn is the 1 turn; inside it: the turn after, lee\'s own-turn rule).',
  ]),
  bonuses: {
    2: { text: 'Increases CRIT DMG by 16%.', modifiers: [{ stat: 'critDmg', value: 0.16 }] },
    4: {
      text:
        'When the wearer becomes the target of another ally\'s ability, gains 1 stack of "Help", up to 2. Using the Ultimate with 2 stacks consumes them all: ATK +48% for 1 turn(s).',
      setup(ctx) {
        const { api, self } = ctx;
        const HELP = 'relic.wavestriderHelp';
        ctx.on('beforeAction', ({ unit, targets, targetType }) => {
          if (unit.side !== self.side || unit.id === self.id || (targetType !== 'singleAlly' && targetType !== 'allAllies')) return;
          if (!targets.some((t) => t.id === self.id)) return;
          buffSelf(ctx, { id: HELP, name: 'Help', kind: 'buff', dispellable: false, maxStacks: 2 });
        });
        ctx.on('ultUsed', ({ unit }) => {
          if (unit.id !== self.id || (api.getBuff(self, HELP)?.stacks ?? 0) < 2) return;
          api.removeBuff(self, HELP);
          buffSelf(ctx, { id: 'relic.wavestrider', name: 'Wavestrider Captain', kind: 'buff', duration: 1, modifiers: [{ stat: 'atkPct', value: 0.48 }] });
        });
      },
    },
  },
};

// ───────────── Version 3.6 ─────────────

export const DELIVERER = 'relic.worldRemakingDeliverer';

export const worldRemakingDeliverer: RelicSetDef = {
  id: 'world-remaking-deliverer',
  name: 'World-Remaking Deliverer',
  kind: 'relic',
  meta: relicMeta(127, '3.6', [], [
    'Confirmed by lee 2026-12-22: Checked after every Basic ATK or Skill of the wearer (enhanced ones and extra turns included): memosprite on the field = the effect starts or stays, not on the field = it ends. If the memosprite leaves in between, the effect goes on until that next check, and a newly summoned memosprite gets it at once.',
    'Confirmed by lee 2026-12-22: The +15% DMG reaches every character and memosprite. The text has no "cannot stack", so two wearers give +30%.',
    'Confirmed by lee 2026-12-22: When Max HP goes up current HP stays the same number (a memosprite summoned while the effect is on starts at full HP); when it ends, current HP is cut to the new maximum (your After Rain rule).',
    'Confirmed by lee 2026-12-22: The memosprite gets the +24% on its own base Max HP. That base comes from the wearer\'s Max HP before the battle, so the +24% never counts twice. Netherwing\'s fixed 34,000 does not change.',
  ]),
  bonuses: {
    2: { text: 'Increases CRIT Rate by 8%.', modifiers: [{ stat: 'critRate', value: 0.08 }] },
    4: {
      text:
        "After the wearer uses Basic ATK or Skill, if the wearer's memosprite is on the field, increases Max HP of the wearer and their memosprite by 24%, and increases all allies' DMG dealt by 15%, " +
        "lasting until after the wearer's next use of Basic ATK or Skill.",
      setup(ctx) {
        const { api, self } = ctx;
        const active = () => !!api.getBuff(self, DELIVERER);
        ctx.on('afterAction', ({ unit, slot }) => {
          if (unit.id !== self.id || !(isSkill(slot) || slot === 'basic' || slot === 'enhancedBasic')) return;
          const memo = api.memospriteOf(self);
          if (memo) return void buffSelf(ctx, { id: DELIVERER, name: 'World-Remaking Deliverer', kind: 'buff', dispellable: false });
          api.removeBuff(self, DELIVERER);
        });
        api.addAura(self, `${DELIVERER}.hp`, (u) => (u.id === self.id || isMemospriteOf(u, self)) && active(), [{ stat: 'hpPct', value: 0.24 }]);
        api.addAura(self, `${DELIVERER}.dmg`, (u) => u.side === self.side && isTeamUnit(u) && active(), [{ stat: 'dmgBoost', value: 0.15 }]);
      },
    },
  },
};

export const selfEnshroudedRecluse: RelicSetDef = {
  id: 'self-enshrouded-recluse',
  name: 'Self-Enshrouded Recluse',
  kind: 'relic',
  meta: relicMeta(128, '3.6', [], [
    'Confirmed by lee 2026-12-22: CRIT DMG +15% is checked live on every hit: the ally (character or memosprite, the wearer too) holds a Shield from the wearer that still has something left. Two wearers whose Shields are both up add up to +30% (no "cannot stack" in the text).',
  ]),
  bonuses: {
    2: { text: 'The provided Shield Effect increases by 10%.', modifiers: [{ stat: 'shieldBoost', value: 0.1 }] },
    4: {
      text: "Increases the Shield Effect provided by the wearer by 12%. When an ally target holds a Shield provided by the wearer, the ally target's CRIT DMG increases by 15%.",
      modifiers: [{ stat: 'shieldBoost', value: 0.12 }],
      setup(ctx) {
        const { api, self } = ctx;
        const shielded = (u: UnitState) => u.buffs.some((b) => b.sourceId === self.id && b.def.flags?.includes('shield') && (b.data.shield ?? 0) > 0);
        api.addAura(self, 'relic.selfEnshroudedRecluse', (u) => u.side === self.side && isTeamUnit(u) && shielded(u), [{ stat: 'critDmg', value: 0.15 }]);
      },
    },
  },
};

// ───────────── Version 4.0 ─────────────

export const DIVINER = 'relic.divinerOfDistantReach';

export const everGloriousMagicalGirl: RelicSetDef = {
  id: 'ever-glorious-magical-girl',
  name: 'Ever-Glorious Magical Girl',
  kind: 'relic',
  meta: relicMeta(129, '4.0', [], [
    'Confirmed by lee 2026-12-23: Accumulated Punchline: everything the team has gained since the start of the battle, the first ones for having Elation characters included. Spending it in an Aha Instant takes no stack away, and the new Punchline right after it (1 per Elation character) counts too.',
    'Confirmed by lee 2026-12-23: Aha\'s fixed 20 or 40 Punchline is not Punchline the team gained, and an extra turn of Aha gives no new 1 per Elation character. The 5 from Sparxie\'s E1 after it do count.',
    'Confirmed by lee 2026-12-23: The DEF ignore counts for every Elation DMG the wearer deals, Great Boon on the wearer\'s attacks included.',
  ]),
  bonuses: {
    2: { text: 'Increases CRIT DMG by 16%.', modifiers: [{ stat: 'critDmg', value: 0.16 }] },
    4: {
      text:
        "The Elation DMG dealt by the wearer and their memosprites ignores 10% of the targets' DEF. For every 5 accumulated Punchline allies gain, it ignores 1% more, up to 10 stacks.",
      setup(ctx) {
        const { api, self } = ctx;
        let gained = 0;
        ctx.on('punchlineChanged', ({ delta }) => { if (delta > 0) gained += delta; });
        api.addAura(self, 'relic.everGloriousMagicalGirl', (u) => u.id === self.id || isMemospriteOf(u, self), [
          { stat: 'defIgnore', value: () => 0.1 + 0.01 * Math.min(10, Math.floor(gained / 5 + 1e-9)), when: { tags: ['elation'] } },
        ]);
      },
    },
  },
};

export const divinerOfDistantReach: RelicSetDef = {
  id: 'diviner-of-distant-reach',
  name: 'Diviner of Distant Reach',
  kind: 'relic',
  meta: relicMeta(130, '4.0', [], [
    'Confirmed by lee 2026-12-23: SPD "before entering combat" is the stat sheet with this set\'s own 6% (as for Poet of Mourning Collapse). 160 SPD gives +18% CRIT Rate, not +10% and +18%. It stays for the whole battle.',
    'Confirmed by lee 2026-12-23: The Elation for all allies comes when the first Elation Skill starts, so it already counts for its damage, and stays for the whole battle. It reaches memosprites. Several wearers give it once.',
  ]),
  bonuses: {
    2: { text: 'Increases SPD by 6%.', modifiers: [{ stat: 'spdPct', value: 0.06 }] },
    4: {
      text:
        "Before entering combat, if the wearer's SPD is 120/160 or higher, their CRIT Rate +10%/18%. When the wearer uses their Elation Skill for the first time in a battle, all allies' Elation +10%. This effect cannot stack.",
      setup(ctx) {
        const { api, self } = ctx;
        const spd = api.sheetTotal(self, 'spd') + 1e-9;
        const cr = spd >= 160 ? 0.18 : spd >= 120 ? 0.1 : 0;
        if (cr > 0) api.addAura(self, `${DIVINER}.crit`, (u) => u.id === self.id, [{ stat: 'critRate', value: cr }]);
        ctx.on('beforeAction', ({ unit, slot }) => { if (unit.id === self.id && slot === 'elationSkill') self.data[DIVINER] = true; });
        const leads = () => api.allies(self, { includeDeparted: true }).find((u) => u.data[DIVINER])?.id === self.id;
        api.addAura(self, `${DIVINER}.${self.id}`, (u) => u.side === self.side && isTeamUnit(u) && leads(), [{ stat: 'elation', value: 0.1 }]);
      },
    },
  },
};

// ───────────── Version 4.3 ─────────────

export const NAVIGATOR = 'relic.asNavigatorIseeSeesIt';
export const COMBURENT = 'relic.comburent';

export const asNavigatorIseeSeesIt: RelicSetDef = {
  id: 'as-navigator-isee-sees-it',
  name: 'As Navigator Isee Sees It',
  kind: 'relic',
  meta: relicMeta(131, '4.3', [], [
    "Confirmed by lee 2026-12-23: The stack comes the moment a Skill starts, so that Skill already gets it. Extra and copied Skills (Mortenax Blade's Follow-Up, Coup de Main) give one each.",
    'Confirmed by lee 2026-12-23: A stack goes away at the start of real turns only, not of extra turns. After an Ultimate it goes away once the damage is dealt, so the Ultimate still gets the full bonus. An Ultimate without damage (Fornax Ex Corpore) takes one too.',
    'Confirmed by lee 2026-12-23: "Enters combat" is 1 stack at the start of the battle, not one per wave. It is gone again when the wearer\'s first turn starts, unless something came before.',
  ]),
  bonuses: {
    2: { text: 'Increases ATK by 12%.', modifiers: [{ stat: 'atkPct', value: 0.12 }] },
    4: {
      text: "When the wearer enters combat or uses Skill, the DMG dealt by their Skill and Ultimate increases by 18%, stacking up to 3 time(s). At the start of the wearer's turn or after using Ultimate, removes 1 stack.",
      setup(ctx) {
        const { api, self } = ctx;
        const gain = () => buffSelf(ctx, { id: NAVIGATOR, name: 'As Navigator Isee Sees It', kind: 'buff', dispellable: false, maxStacks: 3, modifiers: [{ stat: 'dmgBoost', value: 0.18, when: { tags: ['skill', 'ult'] } }] });
        const lose = () => {
          const buff = api.getBuff(self, NAVIGATOR);
          if (buff && buff.stacks > 1) buff.stacks -= 1;
          else if (buff) api.removeBuff(self, NAVIGATOR);
        };
        ctx.on('battleStart', gain);
        ctx.on('beforeAction', ({ unit, slot }) => { if (unit.id === self.id && isSkill(slot)) gain(); });
        ctx.on('turnStart', ({ unit }) => { if (unit.id === self.id) lose(); });
        ctx.on('afterAction', ({ unit, slot }) => { if (unit.id === self.id && slot === 'ult') lose(); });
      },
    },
  },
};

export const divineQueryingMasterSmith: RelicSetDef = {
  id: 'divine-querying-master-smith',
  name: 'Divine-Querying Master Smith',
  kind: 'relic',
  meta: relicMeta(132, '4.3', [], [
    'Confirmed by lee 2026-12-23: Every debuff that lowers DEF counts as the DEF reduction state, and refreshing one counts as inflicting it.',
    "Confirmed by lee 2026-12-23: Comburent reaches memosprites, lasts 2 of each holder's own turns and does not add up between two wearers.",
    'Confirmed by lee 2026-12-23: It is ready at the start of the battle and gets ready again after every attack of the wearer. So a wearer who lowers DEF inside their own attacks (Pela, Silver Wolf, Ashveil putting the Bait on again) refreshes it with every one of them. For Mortenax Blade it is his next Balefire Bind after an attack of his own.',
    "Confirmed by lee 2026-12-23: The 28% CRIT DMG counts for every hit of the wearer while the enemy has the debuff at that moment, not for the wearer's memosprite.",
  ]),
  bonuses: {
    2: { text: 'Increases Max HP by 12%.', modifiers: [{ stat: 'hpPct', value: 0.12 }] },
    4: {
      text:
        'Increases the wearer\'s CRIT DMG dealt to enemies in the DEF reduction state by 28%. After the wearer inflicts the DEF reduction state on an enemy, all allies gain "Comburent" for 2 turn(s): DMG dealt +15%. ' +
        'This effect cannot stack and can trigger again after the wearer uses an attack.',
      setup(ctx) {
        const { api, self } = ctx;
        api.addAura(self, 'relic.masterSmith', (u) => u.id === self.id, [{ stat: 'critDmg', value: 0.28, when: { custom: (q) => !!q.hit && isDefReduced(q.hit.target) } }]);
        let ready = true;
        onDebuffInflicted(ctx, (_enemy, buff) => {
          if (!ready || !lowersDef(buff)) return;
          ready = false;
          for (const u of api.allies(self)) {
            if (isTeamUnit(u)) api.addBuff(u, { id: COMBURENT, name: 'Comburent', kind: 'buff', duration: 2, modifiers: [{ stat: 'dmgBoost', value: 0.15 }] }, { source: self });
          }
        });
        ctx.on('afterAttack', ({ unit }) => { if (unit.id === self.id) ready = true; });
      },
    },
  },
};

// ───────────── Version 4.6 ─────────────

export const dreamlitActor: RelicSetDef = {
  id: 'dreamlit-actor',
  name: 'Dreamlit Actor',
  kind: 'relic',
  meta: relicMeta(133, '4.6', [], [
    'Confirmed by lee 2026-12-23: Both buffs come after the Skill or Ultimate has done its work, so Certified Banger from that ability already counts for the 10 points (Pearl\'s Ultimate gives 20).',
    'Confirmed by lee 2026-12-23: "One other ally target": an ability aimed at a single ally who is not the wearer; a memosprite counts. Abilities for the whole team do not, so of Pearl\'s abilities only the Ultimate works.',
    'Confirmed by lee 2026-12-23: The CRIT DMG reaches the wearer and memosprites, also when the target is somebody without Certified Banger. Several wearers add up (the text has no "cannot stack" line). The 3 turns are each ally\'s own.',
  ]),
  bonuses: {
    2: { text: 'Increases SPD by 6%.', modifiers: [{ stat: 'spdPct', value: 0.06 }] },
    4: {
      text:
        "When the wearer uses their Skill or Ultimate on one other ally target, increases the ability target's Elation by 16%, lasting for 3 turn(s). If the wearer has 10 or more points of Certified Banger, additionally increases all ally targets' CRIT DMG by 12%, lasting for 3 turn(s).",
      setup(ctx) {
        const { api, self } = ctx;
        ctx.on('afterAction', ({ unit, slot, targets, targetType }) => {
          const target = targets[0];
          if (unit.id !== self.id || (!isSkill(slot) && slot !== 'ult') || targetType !== 'singleAlly' || !target || target.id === self.id) return;
          // One buff per wearer, as for Sacerdos' Relived Ordeal: two wearers add up.
          api.addBuff(target, { id: `relic.dreamlitActor.elation.${self.id}`, name: 'Dreamlit Actor', kind: 'buff', duration: 3, modifiers: [{ stat: 'elation', value: 0.16 }] }, { source: self });
          if (certifiedBanger(self) < 10) return;
          for (const u of api.allies(self)) {
            if (isTeamUnit(u)) api.addBuff(u, { id: `relic.dreamlitActor.critDmg.${self.id}`, name: 'Dreamlit Actor (Certified Banger)', kind: 'buff', duration: 3, modifiers: [{ stat: 'critDmg', value: 0.12 }] }, { source: self });
          }
        });
      },
    },
  },
};

export const theEdaciousHeretic: RelicSetDef = {
  id: 'the-edacious-heretic',
  name: 'The Edacious Heretic',
  kind: 'relic',
  meta: relicMeta(134, '4.6', [], [
    'Confirmed by lee 2026-12-23: The ATK comes the moment a Basic ATK starts, so that Basic ATK already gets it. Enhanced Basic ATKs count too.',
    'Confirmed by lee 2026-12-23: The 36% is for DMG that counts as Basic ATK DMG, not for Elation DMG that comes with a Basic ATK.',
  ]),
  bonuses: {
    2: { text: 'Increases CRIT DMG by 16%.', modifiers: [{ stat: 'critDmg', value: 0.16 }] },
    4: {
      text: "Increases DMG dealt by the wearer's Basic ATK by 36%. When the wearer uses Basic ATK, increases the wearer's ATK by 20%, lasting for 2 turn(s).",
      modifiers: [{ stat: 'dmgBoost', value: 0.36, when: { tags: ['basic'] } }],
      setup(ctx) {
        ctx.on('beforeAction', ({ unit, slot }) => {
          if (unit.id !== ctx.self.id || (slot !== 'basic' && slot !== 'enhancedBasic')) return;
          buffSelf(ctx, { id: 'relic.theEdaciousHeretic', name: 'The Edacious Heretic', kind: 'buff', duration: 2, modifiers: [{ stat: 'atkPct', value: 0.2 }] });
        });
      },
    },
  },
};

// ───────────── Version 5.0 (beta) ─────────────

const EMPRESSGUARD = 'relic.loyalDreamwardEmpressguard';

export const loyalDreamwardEmpressguard: RelicSetDef = {
  id: 'loyal-dreamward-empressguard',
  name: 'Loyal Dreamward Empressguard',
  kind: 'relic',
  meta: betaRelicMeta(135, '5.0', '4.8.51', [], [
    'Confirmed by lee 2026-12-25: The Break Effect comes right after the first Contra-Break DMG, so the later hits of the same attack already have it.',
    'Confirmed by lee 2026-12-25: Once per turn = once per turn of the wearer. The 2 turns are the wearer\'s own, and each new trigger refreshes them (no stacking).',
    'Confirmed by lee 2026-12-25: All Contra-Break DMG with the wearer as its source counts: abilities, upgraded Weakness Breaks, and full Contra-Toughness bars when the wearer is the Leader. For the DEF ignore too.',
  ]),
  bonuses: {
    2: { text: 'Increases SPD by 6%.', modifiers: [{ stat: 'spdPct', value: 0.06 }] },
    4: {
      text: "The wearer's Contra-Break DMG ignores 15% of the target's DEF. After the wearer deals Contra-Break DMG, their Break Effect +45% for 2 turn(s), at most once per turn.",
      modifiers: [{ stat: 'defIgnore', value: 0.15, when: { tags: ['contraBreak'] } }],
      setup(ctx) {
        const first = oncePerTurn(ctx, EMPRESSGUARD);
        ctx.on('damageDealt', ({ result: { request } }) => {
          if (request.source.id !== ctx.self.id || !request.tags.includes('contraBreak') || !first()) return;
          buffSelf(ctx, { id: EMPRESSGUARD, name: 'Loyal Dreamward Empressguard', kind: 'buff', duration: 2, modifiers: [{ stat: 'breakEffect', value: 0.45 }] });
        });
      },
    },
  },
};

export const devilHunterWhoKissesSin: RelicSetDef = {
  id: 'devil-hunter-who-kisses-sin',
  name: 'Devil Hunter Who Kisses Sin',
  kind: 'relic',
  meta: betaRelicMeta(136, '5.0', '4.8.51', [], [
    'Confirmed by lee 2026-12-25: Several wearers add up (the text has no "cannot stack" line).',
    'Confirmed by lee 2026-12-25: "All allies" includes memosprites. The bonus is gone when the wearer is defeated, and stays while they are Departed.',
    'A "Finality-type Innate Trace" is "Finality\'s Chronocosm": Trailblazer (Finality) and Firefly • Afterflare have it. The set also works for Hearthlorn and the 4 reworked characters (lee 2026-12-25).',
  ]),
  bonuses: {
    2: { text: 'Increases CRIT Rate by 8%.', modifiers: [{ stat: 'critRate', value: 0.08 }] },
    4: {
      text:
        "When entering combat, if the wearer has a Finality-type Innate Trace, the wearer's SPD +8% and all allies' CRIT DMG +10%. During Finality Chorus the CRIT DMG is 18% instead.",
      setup(ctx) {
        const { api, self } = ctx;
        ctx.on('battleStart', () => {
          if (!self.data[FINALITY_TRACE]) return;
          buffSelf(ctx, { id: 'relic.devilHunter.spd', name: 'Devil Hunter Who Kisses Sin', kind: 'buff', dispellable: false, modifiers: [{ stat: 'spdPct', value: 0.08 }] });
          api.addAura(self, `relic.devilHunter.${self.id}`, (u) => u.side === self.side && isTeamUnit(u), [{ stat: 'critDmg', value: () => (api.finalityChorus ? 0.18 : 0.1) }]);
        });
      },
    },
  },
};

export const CAVERN_RELICS: RelicSetDef[] = [
  passerbyOfWanderingCloud,
  musketeerOfWildWheat,
  knightOfPurityPalace,
  hunterOfGlacialForest,
  championOfStreetwiseBoxing,
  guardOfWutheringSnow,
  firesmithOfLavaForging,
  geniusOfBrilliantStars,
  bandOfSizzlingThunder,
  eagleOfTwilightLine,
  thiefOfShootingMeteor,
  wastelanderOfBanditryDesert,
  longevousDisciple,
  messengerTraversingHackerspace,
  ironCavalryAgainstTheScourge,
  windSoaringValorous,
  ashblazingGrandDuke,
  prisonerInDeepConfinement,
  pioneerDiverOfDeadWaters,
  watchmakerMasterOfDreamMachinations,
  sacerdosRelivedOrdeal,
  scholarLostInErudition,
  heroOfTriumphantSong,
  poetOfMourningCollapse,
  warriorGoddessOfSunAndThunder,
  wavestriderCaptain,
  worldRemakingDeliverer,
  selfEnshroudedRecluse,
  everGloriousMagicalGirl,
  divinerOfDistantReach,
  asNavigatorIseeSeesIt,
  divineQueryingMasterSmith,
  dreamlitActor,
  theEdaciousHeretic,
  loyalDreamwardEmpressguard,
  devilHunterWhoKissesSin,
];
