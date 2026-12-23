/** Destruction light cones. Layout explained at the top of hunt.ts. */
import type { LightConeDef, UnitState } from '../../core/types';
import { hasStatus, hpPct, ultEnergySpent } from '../helpers';
import { BASIC_SLOTS, SKILL_SLOTS, buffSelf, lcMeta, onAttacked, onKill, teamAuraWhileHeld } from './common';
import { oncePerTurn } from '../runtime';

// ───────────── 3 stars ─────────────

export const collapsingSky: LightConeDef = {
  id: 'collapsing-sky',
  name: 'Collapsing Sky',
  rarity: 3,
  path: 'destruction',
  meta: lcMeta(20002, '1.0'),
  baseStats: { hp: 846.72, atk: 370.44, def: 198.45 },
  passive: {
    name: 'Havoc',
    text: "The wearer's Basic ATK and Skill deal 20% more DMG.",
    params: { dmg: [0.2, 0.25, 0.3, 0.35, 0.4] },
    stats: (lc) => [{ stat: 'dmgBoost', value: lc('dmg'), when: { tags: ['basic', 'skill'] } }],
  },
};

export const shatteredHome: LightConeDef = {
  id: 'shattered-home',
  name: 'Shattered Home',
  rarity: 3,
  path: 'destruction',
  meta: lcMeta(20009, '1.0'),
  baseStats: { hp: 846.72, atk: 370.44, def: 198.45 },
  passive: {
    name: 'Eradication',
    text: 'The wearer deals 20% more DMG to enemy targets whose HP percentage is greater than 50%.',
    params: { dmg: [0.2, 0.25, 0.3, 0.35, 0.4] },
    stats: (lc) => [{ stat: 'dmgBoost', value: lc('dmg'), when: { custom: (q) => !!q.hit && hpPct(q.api, q.hit.target) > 0.5 } }],
  },
};

export const mutualDemise: LightConeDef = {
  id: 'mutual-demise',
  name: 'Mutual Demise',
  rarity: 3,
  path: 'destruction',
  meta: lcMeta(20016, '1.0'),
  baseStats: { hp: 846.72, atk: 370.44, def: 198.45 },
  passive: {
    name: 'Legion',
    text: "If the wearer's current HP percentage is lower than 80%, CRIT Rate increases by 12%.",
    params: { critRate: [0.12, 0.15, 0.18, 0.21, 0.24] },
    stats: (lc) => [{ stat: 'critRate', value: (q) => (hpPct(q.api, q.holder) < 0.8 ? lc('critRate') : 0) }],
  },
};

// ───────────── 4 stars ─────────────

export const theMolesWelcomeYou: LightConeDef = {
  id: 'the-moles-welcome-you',
  name: 'The Moles Welcome You',
  rarity: 4,
  path: 'destruction',
  meta: lcMeta(21005, '1.0', [], ['Wiki gameplay notes: 1 stack per different ability (Basic ATK, Skill, Ultimate), so max 3, lasting all battle.']),
  baseStats: { hp: 1058.4, atk: 476.28, def: 264.6 },
  passive: {
    name: 'Fantastic Adventure',
    text:
      'When the wearer uses Basic ATK, Skill, or Ultimate to attack enemies, the wearer gains one stack of Mischievous. ' +
      "Each stack increases the wearer's ATK by 12%.",
    params: { atk: [0.12, 0.15, 0.18, 0.21, 0.24] },
    setup(ctx) {
      const { self } = ctx;
      const used = new Set<string>();
      ctx.on('afterAttack', ({ unit, slot, kind }) => {
        if (unit.id !== self.id || kind === 'followUp' || !slot) return;
        const type = BASIC_SLOTS.includes(slot) ? 'basic' : SKILL_SLOTS.includes(slot) ? 'skill' : slot === 'ult' ? 'ult' : undefined;
        if (!type || used.has(type)) return;
        used.add(type);
        buffSelf(ctx, { id: 'lc.mischievous', name: 'Mischievous', kind: 'buff', maxStacks: 3, dispellable: false, modifiers: [{ stat: 'atkPct', value: ctx.lc('atk') }] });
      });
    },
  },
};

export const aSecretVow: LightConeDef = {
  id: 'a-secret-vow',
  name: 'A Secret Vow',
  rarity: 4,
  path: 'destruction',
  meta: lcMeta(21012, '1.0'),
  baseStats: { hp: 1058.4, atk: 476.28, def: 264.6 },
  passive: {
    name: 'Spare No Effort',
    text:
      "Increases DMG dealt by the wearer by 20%. The wearer also deals an extra 20% of DMG to enemies whose current HP percentage is equal to or higher than the wearer's current HP percentage.",
    params: { dmg: [0.2, 0.25, 0.3, 0.35, 0.4], extra: [0.2, 0.25, 0.3, 0.35, 0.4] },
    stats: (lc) => [
      { stat: 'dmgBoost', value: lc('dmg') },
      {
        stat: 'dmgBoost',
        value: lc('extra'),
        when: { custom: (q) => !!q.hit && hpPct(q.api, q.hit.target) >= hpPct(q.api, q.holder) - 1e-9 },
      },
    ],
  },
};

export const underTheBlueSky: LightConeDef = {
  id: 'under-the-blue-sky',
  name: 'Under the Blue Sky',
  rarity: 4,
  path: 'destruction',
  meta: lcMeta(21019, '1.0'),
  baseStats: { hp: 952.56, atk: 476.28, def: 330.75 },
  passive: {
    name: 'Rye Under the Sun',
    text: "Increases the wearer's ATK by 16%. When the wearer defeats an enemy, the wearer's CRIT Rate increases by 12% for 3 turn(s).",
    params: { atk: [0.16, 0.2, 0.24, 0.28, 0.32], critRate: [0.12, 0.15, 0.18, 0.21, 0.24] },
    stats: (lc) => [{ stat: 'atkPct', value: lc('atk') }],
    setup(ctx) {
      onKill(ctx, () =>
        buffSelf(ctx, { id: 'lc.underTheBlueSky', name: 'Rye Under the Sun', kind: 'buff', duration: 3, modifiers: [{ stat: 'critRate', value: ctx.lc('critRate') }] }),
      );
    },
  },
};

export const woofWalkTime: LightConeDef = {
  id: 'woof-walk-time',
  name: 'Woof! Walk Time!',
  rarity: 4,
  path: 'destruction',
  meta: lcMeta(21026, '1.0'),
  baseStats: { hp: 952.56, atk: 476.28, def: 330.75 },
  passive: {
    name: 'Run!',
    text: "Increases the wearer's ATK by 10%, and increases their DMG to enemies afflicted with Burn or Bleed by 16%. This also applies to DoT.",
    params: { atk: [0.1, 0.125, 0.15, 0.175, 0.2], dmg: [0.16, 0.2, 0.24, 0.28, 0.32] },
    stats: (lc) => [
      { stat: 'atkPct', value: lc('atk') },
      { stat: 'dmgBoost', value: lc('dmg'), when: { custom: (q) => !!q.hit && (hasStatus(q.hit.target, 'burn') || hasStatus(q.hit.target, 'bleed')) } },
    ],
  },
};

export const nowhereToRun: LightConeDef = {
  id: 'nowhere-to-run',
  name: 'Nowhere to Run',
  rarity: 4,
  path: 'destruction',
  meta: lcMeta(21033, '1.0'),
  baseStats: { hp: 952.56, atk: 529.2, def: 264.6 },
  passive: {
    name: 'Desperate Times',
    text: "Increases the wearer's ATK by 24%. Whenever the wearer defeats an enemy, they restore HP equal to 12% of their ATK.",
    params: { atk: [0.24, 0.3, 0.36, 0.42, 0.48], heal: [0.12, 0.15, 0.18, 0.21, 0.24] },
    stats: (lc) => [{ stat: 'atkPct', value: lc('atk') }],
    setup(ctx) {
      onKill(ctx, () => ctx.api.heal(ctx.self, ctx.self, ctx.api.total(ctx.self, 'atk') * ctx.lc('heal'), 'Nowhere to Run'));
    },
  },
};

// ───────────── 5 stars ─────────────

export const somethingIrreplaceable: LightConeDef = {
  id: 'something-irreplaceable',
  name: 'Something Irreplaceable',
  rarity: 5,
  path: 'destruction',
  meta: lcMeta(
    23002,
    '1.0',
    [],
    [
      '"1 time per turn" = once per the wearer\'s own turn (confirmed by lee 2026-12-17).',
      'Confirmed by lee 2026-12-19: "Is hit" = an enemy attack lands on the wearer (the "attacked" event).',
    ],
  ),
  baseStats: { hp: 1164.24, atk: 582.12, def: 396.9 },
  passive: {
    name: 'Kinship',
    text:
      "Increases the wearer's ATK by 24%. When the wearer defeats an enemy or is hit, immediately restores HP equal to 8% of the wearer's ATK. " +
      "At the same time, the wearer's DMG is increased by 24% until the end of their next turn. This effect cannot stack and can only trigger 1 time per turn.",
    params: { atk: [0.24, 0.28, 0.32, 0.36, 0.4], heal: [0.08, 0.09, 0.1, 0.11, 0.12], dmg: [0.24, 0.28, 0.32, 0.36, 0.4] },
    stats: (lc) => [{ stat: 'atkPct', value: lc('atk') }],
    setup(ctx) {
      const { api, self } = ctx;
      const once = oncePerTurn(ctx, 'somethingIrreplaceable');
      const trigger = () => {
        if (!once()) return;
        api.heal(self, self, api.total(self, 'atk') * ctx.lc('heal'), 'Something Irreplaceable');
        // duration 1: gained on the wearer's own turn it skips that turn's countdown, gained on
        // an enemy turn it ends with the wearer's next turn. Either way: "until the end of their next turn".
        buffSelf(ctx, { id: 'lc.kinship', name: 'Kinship', kind: 'buff', duration: 1, modifiers: [{ stat: 'dmgBoost', value: ctx.lc('dmg') }] });
      };
      onKill(ctx, trigger);
      onAttacked(ctx, trigger);
    },
  },
};

export const onTheFallOfAnAeon: LightConeDef = {
  id: 'on-the-fall-of-an-aeon',
  name: 'On the Fall of an Aeon',
  rarity: 5,
  path: 'destruction',
  meta: lcMeta(24000, '1.0', [], ['Confirmed by lee 2026-12-19: Follow-ups count as attacks for the ATK stacks.']),
  baseStats: { hp: 1058.4, atk: 529.2, def: 396.9 },
  passive: {
    name: 'Moth to Flames',
    text:
      "When the wearer attacks, increases their ATK by 8% in this battle. This effect can stack up to 4 time(s). After the wearer breaks an enemy's Weakness, " +
      'increases DMG dealt by 12%, lasting for 2 turn(s).',
    params: { atk: [0.08, 0.1, 0.12, 0.14, 0.16], dmg: [0.12, 0.15, 0.18, 0.21, 0.24] },
    setup(ctx) {
      const { self } = ctx;
      ctx.on('afterAttack', ({ unit }) => {
        if (unit.id !== self.id) return;
        buffSelf(ctx, { id: 'lc.mothToFlames', name: 'Moth to Flames', kind: 'buff', maxStacks: 4, dispellable: false, modifiers: [{ stat: 'atkPct', value: ctx.lc('atk') }] });
      });
      ctx.on('weaknessBreak', ({ breaker }) => {
        if (breaker.id !== self.id) return;
        buffSelf(ctx, { id: 'lc.fallOfAnAeon', name: 'Moth to Flames (Break)', kind: 'buff', duration: 2, modifiers: [{ stat: 'dmgBoost', value: ctx.lc('dmg') }] });
      });
    },
  },
};

// ───────────── Version 1.2 ─────────────

export const theUnreachableSide: LightConeDef = {
  id: 'the-unreachable-side',
  name: 'The Unreachable Side',
  rarity: 5,
  path: 'destruction',
  meta: lcMeta(23009, '1.2', [], [
    'Confirmed by lee 2026-12-19: "Is attacked" = an enemy attack lands on the wearer (the "attacked" event). "Consumes their own HP" = the wearer pays HP (the "hpConsumed" event), even at 1 HP.',
    'Confirmed by lee 2026-12-19: The DMG bonus is removed after the wearer\'s next attack ends, so an attack that pays HP before hitting (Blade\'s Forest of Swords) already gets it, then loses it.',
    'Confirmed by lee 2026-12-19: Follow-Up ATKs count as "uses an attack" and remove it too.',
  ]),
  baseStats: { hp: 1270.08, atk: 582.12, def: 330.75 },
  passive: {
    name: 'Unfulfilled Yearning',
    text:
      "Increases the wearer's CRIT Rate by 18% and Max HP by 18%. When the wearer is attacked or consumes their own HP, their DMG increases by 24%. " +
      'This effect is removed after the wearer uses an attack.',
    params: { cr: [0.18, 0.21, 0.24, 0.27, 0.3], hp: [0.18, 0.21, 0.24, 0.27, 0.3], dmg: [0.24, 0.28, 0.32, 0.36, 0.4] },
    stats: (lc) => [
      { stat: 'critRate', value: lc('cr') },
      { stat: 'hpPct', value: lc('hp') },
    ],
    setup(ctx) {
      const { api, self } = ctx;
      const gain = () => buffSelf(ctx, { id: 'lc.unreachableSide', name: 'Unfulfilled Yearning', kind: 'buff', dispellable: false, modifiers: [{ stat: 'dmgBoost', value: ctx.lc('dmg') }] });
      onAttacked(ctx, gain);
      ctx.on('hpConsumed', ({ unit, by }) => {
        if (unit.id === self.id && by.id === self.id) gain();
      });
      ctx.on('afterAttack', ({ unit }) => {
        if (unit.id === self.id) api.removeBuff(self, 'lc.unreachableSide');
      });
    },
  },
};

// ───────────── Version 1.3 ─────────────

export const brighterThanTheSun: LightConeDef = {
  id: 'brighter-than-the-sun',
  name: 'Brighter Than the Sun',
  rarity: 5,
  path: 'destruction',
  meta: lcMeta(23015, '1.3', [], [
    'Confirmed by lee 2026-12-17: the Dragon\'s Call stack is added right after the Basic ATK ends (afterAction), so it helps the NEXT attacks, not the one that gave it, and the Energy of that Basic ATK is not boosted by it.',
    'Confirmed by lee 2026-12-19: Every Basic ATK counts, Enhanced ones included (Imbibitor Lunae\'s Transcendence, Divine Spear, Fulgurant Leap). His EX Follow-Up "counts as Basic ATK DMG" but is not a use of the Basic ATK, so it gives no stack.',
    'Confirmed by lee 2026-12-19: Each new stack refreshes the duration of all stacks (2 of the wearer\'s turns; given in the wearer\'s own turn, that turn does not count).',
  ]),
  baseStats: { hp: 1058.4, atk: 635.04, def: 396.9 },
  passive: {
    name: 'Defiant Till Death',
    text:
      "Increases the wearer's CRIT Rate by 18%. When the wearer uses their Basic ATK, they gain 1 stack of Dragon's Call for 2 turns. Each stack increases " +
      "the wearer's ATK by 18% and Energy Regeneration Rate by 6%. Max 2 stacks.",
    params: {
      cr: [0.18, 0.21, 0.24, 0.27, 0.3],
      turns: [2, 2, 2, 2, 2],
      stacks: [2, 2, 2, 2, 2],
      atk: [0.18, 0.21, 0.24, 0.27, 0.3],
      err: [0.06, 0.07, 0.08, 0.09, 0.1],
    },
    stats: (lc) => [{ stat: 'critRate', value: lc('cr') }],
    setup(ctx) {
      ctx.on('afterAction', ({ unit, slot }) => {
        if (unit.id !== ctx.self.id || !slot || !BASIC_SLOTS.includes(slot)) return;
        buffSelf(ctx, {
          id: 'lc.brighterThanTheSun', name: "Dragon's Call", kind: 'buff', duration: ctx.lc('turns'), maxStacks: ctx.lc('stacks'),
          modifiers: [
            { stat: 'atkPct', value: ctx.lc('atk') },
            { stat: 'energyRegen', value: ctx.lc('err') },
          ],
        });
      });
    },
  },
};

// ───────────── Version 1.4 ─────────────

export const iShallBeMyOwnSword: LightConeDef = {
  id: 'i-shall-be-my-own-sword',
  name: 'I Shall Be My Own Sword',
  rarity: 5,
  path: 'destruction',
  meta: lcMeta(23014, '1.4', [], [
    'Confirmed by lee 2026-12-19: "An ally (excluding the wearer) gets attacked or loses HP": +1 Eclipse for each teammate hit by an enemy attack, and for each time a teammate loses HP another way (paying HP, e.g. Jingliu\'s drain, or DMG distributed to Fu Xuan). A hit that also takes HP counts once.',
    'Confirmed by lee 2026-12-19: Eclipse gained during the wearer\'s own attack (Jingliu drains her teammates at its start) already helps that attack; all Eclipse is removed when the attack ends.',
    'Confirmed by lee 2026-12-19: Follow-Up ATKs count as "uses an attack" and remove Eclipse too.',
  ]),
  baseStats: { hp: 1164.24, atk: 582.12, def: 396.9 },
  passive: {
    name: 'With This Evening Jade',
    text:
      "Increases the wearer's CRIT DMG by 20%. When an ally (excluding the wearer) gets attacked or loses HP, the wearer gains 1 stack of Eclipse, max 3. " +
      "Each stack increases the DMG of the wearer's next attack by 14%. At 3 stacks that attack also ignores 12% of the enemy's DEF. Removed after the wearer uses an attack.",
    params: {
      cd: [0.2, 0.23, 0.26, 0.29, 0.32],
      stacks: [3, 3, 3, 3, 3],
      dmg: [0.14, 0.165, 0.19, 0.215, 0.24],
      def: [0.12, 0.14, 0.16, 0.18, 0.2],
    },
    stats: (lc) => [{ stat: 'critDmg', value: lc('cd') }],
    setup(ctx) {
      const { api, self } = ctx;
      const teammate = (u: UnitState) => u.side === self.side && u.id !== self.id && u.kind === 'character';
      const gain = () => {
        const b = api.addBuff(
          self,
          { id: 'lc.eclipse', name: 'Eclipse', kind: 'buff', dispellable: false, maxStacks: ctx.lc('stacks'), modifiers: [{ stat: 'dmgBoost', value: ctx.lc('dmg') }] },
          { source: self, stacks: 1 },
        );
        if (b.stacks >= ctx.lc('stacks') && !api.getBuff(self, 'lc.eclipseFull')) {
          buffSelf(ctx, { id: 'lc.eclipseFull', name: 'Eclipse (3 stacks)', kind: 'buff', dispellable: false, modifiers: [{ stat: 'defIgnore', value: ctx.lc('def') }] });
        }
      };
      ctx.on('attacked', ({ target }) => {
        if (teammate(target)) gain();
      });
      ctx.on('hpReduced', ({ unit, cause }) => {
        if (teammate(unit) && cause !== 'hit') gain();
      });
      ctx.on('afterAttack', ({ unit }) => {
        if (unit.id !== self.id) return;
        api.removeBuff(self, 'lc.eclipse');
        api.removeBuff(self, 'lc.eclipseFull');
      });
    },
  },
};

// ───────────── Version 2.0 ─────────────

export const flamesAfar: LightConeDef = {
  id: 'flames-afar',
  name: 'Flames Afar',
  rarity: 4,
  path: 'destruction',
  meta: lcMeta(21038, '2.0', [], [
    'Confirmed by lee 2026-12-19: "HP loss during one attack" adds up every HP loss from one enemy action (hits and damage shared by Fu Xuan); paying HP counts on its own, one payment at a time.',
    'Confirmed by lee 2026-12-19: "Once every 3 turns": after it triggers it is ready again once 3 of the wearer\'s turns have started.',
    'Confirmed by lee 2026-12-19: The heal comes first, then the DMG buff (2 of the wearer\'s turns).',
  ]),
  baseStats: { hp: 1058.4, atk: 476.28, def: 264.6 },
  passive: {
    name: 'Deflagration',
    text:
      "When the wearer's cumulative HP loss during one attack exceeds 25% of their Max HP, or if the amount of their own HP consumed at one time is greater than 25% of their Max HP, " +
      'immediately heals the wearer for 15% of their Max HP, and at the same time, increases the DMG they deal by 25% for 2 turn(s). This effect can only be triggered once every 3 turn(s).',
    params: {
      threshold: [0.25, 0.25, 0.25, 0.25, 0.25],
      dmg: [0.25, 0.3125, 0.375, 0.4375, 0.5],
      heal: [0.15, 0.15, 0.15, 0.15, 0.15],
      turns: [2, 2, 2, 2, 2],
      cooldown: [3, 3, 3, 3, 3],
    },
    setup(ctx) {
      const { api, self } = ctx;
      let cooldown = 0;
      let attackKey = '';
      let lost = 0;
      const trigger = () => {
        if (cooldown > 0) return;
        cooldown = ctx.lc('cooldown');
        api.heal(self, self, api.maxHp(self) * ctx.lc('heal'), 'Flames Afar');
        buffSelf(ctx, { id: 'lc.flamesAfar', name: 'Deflagration', kind: 'buff', duration: ctx.lc('turns'), modifiers: [{ stat: 'dmgBoost', value: ctx.lc('dmg') }] });
      };
      ctx.on('turnStart', ({ unit }) => {
        if (unit.id === self.id && cooldown > 0) cooldown -= 1;
      });
      ctx.on('hpReduced', ({ unit, amount, cause, by }) => {
        if (unit.id !== self.id) return;
        const limit = api.maxHp(self) * ctx.lc('threshold');
        if (cause === 'cost') {
          if (amount > limit) trigger();
          return;
        }
        const key = `${api.av}|${by?.id ?? ''}`;
        if (key !== attackKey) {
          attackKey = key;
          lost = 0;
        }
        lost += amount;
        if (lost > limit) {
          lost = -Infinity; // once per attack
          trigger();
        }
      });
    },
  },
};

export const indeliblePromise: LightConeDef = {
  id: 'indelible-promise',
  name: 'Indelible Promise',
  rarity: 4,
  path: 'destruction',
  meta: lcMeta(21042, '2.0', [], ['Confirmed by lee 2026-12-19: The CRIT Rate is given as the Ultimate starts, so the Ultimate itself gets it.']),
  baseStats: { hp: 952.56, atk: 476.28, def: 330.75 },
  passive: {
    name: 'Inheritance',
    text: "Increases the wearer's Break Effect by 28%. When the wearer uses their Ultimate, increases CRIT Rate by 15%, lasting for 2 turn(s).",
    params: { be: [0.28, 0.35, 0.42, 0.49, 0.56], cr: [0.15, 0.1875, 0.225, 0.2625, 0.3], turns: [2, 2, 2, 2, 2] },
    stats: (lc) => [{ stat: 'breakEffect', value: lc('be') }],
    setup(ctx) {
      ctx.on('ultUsed', ({ unit }) => {
        if (unit.id !== ctx.self.id) return;
        buffSelf(ctx, { id: 'lc.indeliblePromise', name: 'Inheritance', kind: 'buff', duration: ctx.lc('turns'), modifiers: [{ stat: 'critRate', value: ctx.lc('cr') }] });
      });
    },
  },
};

// ───────────── Version 2.3 ─────────────

const ROUTED = 'lc.routed';

export const whereaboutsShouldDreamsRest: LightConeDef = {
  id: 'whereabouts-should-dreams-rest',
  name: 'Whereabouts Should Dreams Rest',
  rarity: 5,
  path: 'destruction',
  meta: lcMeta(
    23025,
    '2.3',
    undefined,
    [
      'Confirmed by lee 2026-12-18: Routed always lands (no Effect Hit Rate / Effect RES roll), like the Break debuffs.',
      'Confirmed by lee 2026-12-18: Routed is applied right after the Break DMG that caused it, so the first Weakness Break hit does not get its own bonus; later Break DMG (Super Break, kit Break DMG) does.',
      'Confirmed by lee 2026-12-19 (replaces part of the 2026-12-18 ruling): "Break DMG" is the Weakness Break hit, Super Break and kit Break DMG (Boothill\'s Talent, Ruan Mei\'s Rebloom). Break DoTs (Bleed, Burn, Shock, Wind Shear) are DoT DMG and the delayed Freeze / Entanglement damage is Additional DMG, so neither counts as Break DMG: they neither trigger / refresh Routed nor get its bonus.',
      'Only the wearer\'s Break DMG gets the bonus. Another wearer\'s Routed does not stack with it.',
    ],
  ),
  baseStats: { hp: 1164.24, atk: 476.28, def: 529.2 },
  passive: {
    name: 'Metamorphosis',
    text:
      "Increases the wearer's Break Effect by 60%. When the wearer deals Break DMG to an enemy, inflicts Routed for 2 turns: it takes 24% more Break DMG from the wearer and its SPD is lowered by 20%. " +
      'Effects of the same type cannot be stacked.',
    params: { be: [0.6, 0.7, 0.8, 0.9, 1], vuln: [0.24, 0.28, 0.32, 0.36, 0.4], slow: [0.2, 0.2, 0.2, 0.2, 0.2], turns: [2, 2, 2, 2, 2] },
    stats: (lc) => [{ stat: 'breakEffect', value: lc('be') }],
    setup(ctx) {
      const { api, self } = ctx;
      const routedByMe = (u: UnitState) => u.buffs.some((b) => b.def.id === ROUTED && b.sourceId === self.id);
      api.addAura(self, 'lc.whereabouts', (u) => u.id === self.id, [
        { stat: 'breakDmgBoost', value: (q) => (q.hit && routedByMe(q.hit.target) ? ctx.lc('vuln') : 0) },
      ]);
      const rout = (target: UnitState) => {
        if (!target.alive || target.side === self.side) return;
        // Same type does not stack: one Routed per enemy; adding it again refreshes it (and takes it over).
        api.addBuff(target, { id: ROUTED, name: 'Routed', kind: 'debuff', duration: ctx.lc('turns'), modifiers: [{ stat: 'spdPct', value: -ctx.lc('slow') }] }, { source: self });
      };
      ctx.on('weaknessBreak', ({ target, breaker }) => {
        if (breaker.id === self.id) rout(target);
      });
      ctx.on('afterHit', ({ result }) => {
        if (result.request.source.id === self.id && result.request.tags.some((t) => t === 'break' || t === 'superBreak')) rout(result.request.target);
      });
    },
  },
};

// ───────────── 2.4 ─────────────

const FIREDANCE = 'lc.danceAtSunset.firedance';

export const danceAtSunset: LightConeDef = {
  id: 'dance-at-sunset',
  name: 'Dance at Sunset',
  rarity: 5,
  path: 'destruction',
  meta: lcMeta(
    23030,
    '2.4',
    [],
    [
      'Confirmed by lee 2026-12-19: "Greatly increases the chance of getting attacked" = +500% aggro (tauntPct +5, the hidden 4th value on nanoka), like Clara\'s Ultimate and Technique.',
      'Firedance boosts every Follow-up ATK DMG of the wearer, so Yunli\'s Talent Counters and her Intuit: Slash / Cull (Ultimate DMG that is also Follow-up ATK DMG) all get it.',
      'Each Ultimate adds 1 stack and refreshes the 2-turn duration of both stacks.',
    ],
  ),
  baseStats: { hp: 1058.4, atk: 582.12, def: 463.05 },
  passive: {
    name: 'Deeply Engrossed',
    text:
      "Greatly increases the wearer's chance of getting attacked and increases CRIT DMG by 36%. After the wearer uses Ultimate, they gain 1 stack of Firedance for 2 turns, up to 2 stacks. " +
      "Each stack increases the DMG dealt by the wearer's Follow-Up ATK by 36%.",
    params: { cd: [0.36, 0.42, 0.48, 0.54, 0.6], maxStacks: [2, 2, 2, 2, 2], fua: [0.36, 0.42, 0.48, 0.54, 0.6], aggro: [5, 5, 5, 5, 5] },
    stats: (lc) => [
      { stat: 'critDmg', value: lc('cd') },
      { stat: 'tauntPct', value: lc('aggro') },
    ],
    setup(ctx) {
      ctx.on('ultUsed', ({ unit }) => {
        if (unit.id !== ctx.self.id) return;
        buffSelf(ctx, {
          id: FIREDANCE, name: 'Firedance', kind: 'buff', duration: 2, maxStacks: ctx.lc('maxStacks'),
          modifiers: [{ stat: 'dmgBoost', value: ctx.lc('fua'), when: { tags: ['followUp'] } }],
        });
      });
    },
  },
};

// ───────────── Version 2.6 ─────────────

export const ninjaRecordSoundHunt: LightConeDef = {
  id: 'ninja-record-sound-hunt',
  name: 'Ninja Record: Sound Hunt',
  rarity: 4,
  path: 'destruction',
  meta: lcMeta(22003, '2.6', [], [
    'Confirmed by lee 2026-12-20: "losing HP" = any real HP loss of the wearer (the hpReduced event: enemy hits, HP costs, distributed DMG, DoT ticks); a hit a Shield fully absorbs does not count.',
    'Confirmed by lee 2026-12-20: "restoring HP" = any heal the wearer receives (the healed event), even at full HP; HP changes that are not heals (Fu Xuan\'s Talent) do not count.',
    'Confirmed by lee 2026-12-20: "once per turn" = once per the wearer\'s own turn, reset at the start of their real turn; triggered during their own turn, that turn does not tick the buff down.',
  ]),
  baseStats: { hp: 1058.4, atk: 476.28, def: 264.6 },
  passive: {
    name: 'Curtains Up!',
    text: "Increases the wearer's Max HP by 12%. When losing or restoring this unit's HP, increases CRIT DMG by 18% for 2 turns. Can only trigger once per turn.",
    params: { hp: [0.12, 0.15, 0.18, 0.21, 0.24], cd: [0.18, 0.225, 0.27, 0.315, 0.36], turns: [2, 2, 2, 2, 2] },
    stats: (lc) => [{ stat: 'hpPct', value: lc('hp') }],
    setup(ctx) {
      const { self } = ctx;
      const once = oncePerTurn(ctx, 'lc.ninjaRecord');
      const trigger = () => {
        if (!once()) return;
        buffSelf(ctx, { id: 'lc.ninjaRecord', name: 'Curtains Up!', kind: 'buff', duration: ctx.lc('turns'), modifiers: [{ stat: 'critDmg', value: ctx.lc('cd') }] });
      };
      ctx.on('hpReduced', ({ unit }) => {
        if (unit.id === self.id) trigger();
      });
      ctx.on('healed', ({ target }) => {
        if (target.id === self.id) trigger();
      });
    },
  },
};

// ───────────── Version 3.1 ─────────────

export const flameOfBloodBlazeMyPath: LightConeDef = {
  id: 'flame-of-blood-blaze-my-path',
  name: 'Flame of Blood, Blaze My Path',
  rarity: 5,
  path: 'destruction',
  meta: lcMeta(23039, '3.1', [], [
    'Confirmed by lee 2026-12-20: "When using Skill or Ultimate": every Skill-type ability (Enhanced Skills too, e.g. Mydei\'s Kingslayer and Godslayer) and the Ultimate. The HP is paid when the ability starts (before its own HP cost), and the DMG bonus lasts for that one ability.',
    'Confirmed by lee 2026-12-20: "If this effect\'s consumed HP is greater than 500": the HP actually lost (at 1 HP nothing is lost, so only the first +30%).',
  ]),
  baseStats: { hp: 1375.92, atk: 476.28, def: 396.9 },
  passive: {
    name: 'Vista',
    text:
      "Increases the wearer's Max HP by 18% and Incoming Healing by 20%. When using Skill or Ultimate, consumes HP equal to 6% of the wearer's Max HP and increases the DMG dealt by this attack by 30%. " +
      "If this effect's consumed HP is greater than 500, the DMG additionally increases by 30%. If the current HP is not sufficient, this effect reduces the wearer's current HP down to 1.",
    params: {
      hp: [0.18, 0.21, 0.24, 0.27, 0.3],
      hpCost: [0.06, 0.065, 0.07, 0.075, 0.08],
      dmg: [0.3, 0.35, 0.4, 0.45, 0.5],
      threshold: [500, 500, 500, 500, 500],
      extra: [0.3, 0.35, 0.4, 0.45, 0.5],
      heal: [0.2, 0.25, 0.3, 0.35, 0.4],
    },
    stats: (lc) => [
      { stat: 'hpPct', value: lc('hp') },
      { stat: 'incomingHealBoost', value: lc('heal') },
    ],
    setup(ctx) {
      const { api, self } = ctx;
      const ID = 'lc.flameOfBlood';
      const counts = (slot?: string) => !!slot && (SKILL_SLOTS.includes(slot) || slot === 'ult');
      ctx.on('beforeAction', ({ unit, slot }) => {
        if (unit.id !== self.id || !counts(slot)) return;
        const lost = api.consumeHp(self, ctx.lc('hpCost') * api.maxHp(self), 'Flame of Blood, Blaze My Path');
        const dmg = ctx.lc('dmg') + (lost > ctx.lc('threshold') ? ctx.lc('extra') : 0);
        api.addBuff(self, { id: ID, name: 'Vista', kind: 'buff', dispellable: false, modifiers: [{ stat: 'dmgBoost', value: dmg }] }, { source: self });
      });
      ctx.on('afterAction', ({ unit, slot }) => {
        if (unit.id !== self.id || !counts(slot)) return;
        api.removeBuff(self, ID);
      });
    },
  },
};

// ───────────── Version 3.4 ─────────────

export const BLAZING_SUN = 'lc.thusBurnsTheDawn';

export const thusBurnsTheDawn: LightConeDef = {
  id: 'thus-burns-the-dawn',
  name: 'Thus Burns the Dawn',
  rarity: 5,
  path: 'destruction',
  meta: lcMeta(23044, '3.4', [], [
    'Confirmed by lee 2026-12-22: Blazing Sun "is removed at the start of the turn" = the start of the wearer\'s own next REAL turn. Khaslana\'s extra turns are not real turns, so Phainon keeps it through the whole transformation.',
    'Confirmed by lee 2026-12-22: Blazing Sun comes the moment the Ultimate is used, so an Ultimate that deals DMG itself already gets it.',
    'The base SPD is real base SPD: SPD % bonuses and the countdowns of Khaslana (60% of base SPD) count it.',
  ]),
  baseStats: { hp: 952.56, atk: 687.96, def: 396.9 },
  passive: {
    name: 'Dispossession',
    text:
      "The wearer's base SPD increases by 12. When dealing DMG, ignores 18% of the target's DEF. After the wearer uses Ultimate, gains \"Blazing Sun,\" which is removed at the start of the turn. " +
      "While holding \"Blazing Sun,\" increases the wearer's DMG dealt by 60%.",
    params: { spd: [12, 14, 16, 18, 20], def: [0.18, 0.225, 0.27, 0.315, 0.36], dmg: [0.6, 0.78, 0.96, 1.14, 1.32] },
    stats: (lc) => [
      { stat: 'spdBase', value: lc('spd') },
      { stat: 'defIgnore', value: lc('def') },
    ],
    setup(ctx) {
      ctx.on('ultUsed', ({ unit }) => {
        if (unit.id === ctx.self.id) buffSelf(ctx, { id: BLAZING_SUN, name: 'Blazing Sun', kind: 'buff', modifiers: [{ stat: 'dmgBoost', value: ctx.lc('dmg') }] });
      });
      ctx.on('turnStart', ({ unit }) => {
        if (unit.id === ctx.self.id) ctx.api.removeBuff(ctx.self, BLAZING_SUN);
      });
    },
  },
};

export const CORONATION_ATK = 'lc.aThanklessCoronation';

export const aThanklessCoronation: LightConeDef = {
  id: 'a-thankless-coronation',
  name: 'A Thankless Coronation',
  rarity: 5,
  path: 'destruction',
  meta: lcMeta(23045, '3.4', [], [
    'Confirmed by lee 2026-12-22: Both ATK bonuses last 2 of the wearer\'s turns and come the moment the Ultimate is used, so that Ultimate already gets them. A new Ultimate refreshes them; they do not stack.',
    'Confirmed by lee 2026-12-22: The Energy (10% of Max Energy, fixed) comes right after the Ultimate\'s cost is paid, before its hits.',
  ]),
  baseStats: { hp: 952.56, atk: 582.12, def: 529.2 },
  passive: {
    name: 'King of Knights',
    text:
      "Increases the wearer's CRIT DMG by 36%. When using Ultimate, increases the wearer's ATK by 40%, and if the wearer's Max Energy is greater than or equal to 300, " +
      "regenerates a fixed amount of Energy equal to 10% of the wearer's Max Energy and once again increases the wearer's ATK by 40%, lasting for 2 turns.",
    params: { cd: [0.36, 0.45, 0.54, 0.63, 0.72], atk: [0.4, 0.5, 0.6, 0.7, 0.8], atk2: [0.4, 0.5, 0.6, 0.7, 0.8], threshold: [300, 300, 300, 300, 300], energy: [0.1, 0.1, 0.1, 0.1, 0.1], turns: [2, 2, 2, 2, 2] },
    stats: (lc) => [{ stat: 'critDmg', value: lc('cd') }],
    setup(ctx) {
      const { api, self } = ctx;
      ctx.on('ultUsed', ({ unit }) => {
        if (unit.id !== self.id) return;
        const big = api.maxEnergy(self) >= ctx.lc('threshold');
        const value = ctx.lc('atk') + (big ? ctx.lc('atk2') : 0);
        buffSelf(ctx, { id: CORONATION_ATK, name: 'King of Knights', kind: 'buff', duration: ctx.lc('turns'), modifiers: [{ stat: 'atkPct', value }] });
        if (big) api.gainEnergy(self, ctx.lc('energy') * api.maxEnergy(self), { fixed: true });
      });
    },
  },
};

export const aTrailOfBygoneBlood: LightConeDef = {
  id: 'a-trail-of-bygone-blood',
  name: 'A Trail of Bygone Blood',
  rarity: 4,
  path: 'destruction',
  meta: lcMeta(21058, '3.4', undefined, ['Skill DMG and Ultimate DMG are read from the hit\'s DMG type, so Khaslana\'s Counter (Skill DMG) and final hit (Ultimate DMG) count.']),
  baseStats: { hp: 1058.4, atk: 529.2, def: 330.75 },
  passive: {
    name: 'Massacre',
    text: "Increases the wearer's CRIT Rate by 12%. The Skill DMG and Ultimate DMG dealt by the wearer increase by 24%.",
    params: { cr: [0.12, 0.14, 0.16, 0.18, 0.2], dmg: [0.24, 0.28, 0.32, 0.36, 0.4] },
    stats: (lc) => [
      { stat: 'critRate', value: lc('cr') },
      { stat: 'dmgBoost', value: lc('dmg'), when: { tags: ['skill', 'ult'] } },
    ],
  },
};

// ───────────── Version 4.4 ─────────────

export const KINGS_ENTERTAINMENT = 'lc.iAmAsYouBehold';
export const AT_WILL = `${KINGS_ENTERTAINMENT}.ult`;

export const iAmAsYouBehold: LightConeDef = {
  id: 'i-am-as-you-behold',
  name: 'I Am As You Behold',
  rarity: 5,
  path: 'destruction',
  meta: lcMeta(23062, '4.4', [], [
    "Confirmed by lee 2026-12-23: King's Entertainment comes before the Ultimate's hits, so it already counts for them, and it reaches memosprites. With several wearers the highest CRIT DMG counts once.",
    "Confirmed by lee 2026-12-23: The Energy consumed is the cost of the Ultimate. Gilgamesh's 360 is exactly the maximum (72% at S1, 144% at S5). Ultimates that cost no Energy get no bonus.",
  ]),
  baseStats: { hp: 952.56, atk: 635.04, def: 463.05 },
  passive: {
    name: 'At Will',
    text:
      "Increases the wearer's ATK by 18% and Energy Regeneration Rate by 10%. When the wearer uses their Ultimate, its DMG +0.2% for every 1 Energy consumed, up to 72%. When entering combat or using the Ultimate, gains \"King's Entertainment\" for 3 turns: all allies' CRIT DMG +24%. Effects of the same type cannot stack.",
    params: { atk: [0.18, 0.21, 0.24, 0.27, 0.3], err: [0.1, 0.125, 0.15, 0.175, 0.2], perEnergy: [0.002, 0.0025, 0.003, 0.0035, 0.004], max: [0.72, 0.9, 1.08, 1.26, 1.44], turns: [3, 3, 3, 3, 3], cd: [0.24, 0.3, 0.36, 0.42, 0.48] },
    stats: (lc) => [{ stat: 'atkPct', value: lc('atk') }, { stat: 'energyRegen', value: lc('err') }],
    setup(ctx) {
      const { api, self } = ctx;
      const entertain = () => buffSelf(ctx, { id: KINGS_ENTERTAINMENT, name: "King's Entertainment", kind: 'buff', duration: ctx.lc('turns') });
      ctx.on('battleStart', entertain);
      const spent = ultEnergySpent(ctx);
      ctx.on('ultUsed', ({ unit }) => {
        if (unit.id !== self.id) return;
        entertain();
        buffSelf(ctx, { id: AT_WILL, name: 'At Will', kind: 'buff', dispellable: false, modifiers: [{ stat: 'dmgBoost', value: Math.min(ctx.lc('max'), ctx.lc('perEnergy') * spent(self)), when: { tags: ['ult'] } }] });
      });
      ctx.on('afterAction', ({ unit, kind }) => {
        if (unit.id === self.id && kind === 'ult') api.removeBuff(self, AT_WILL);
      });
      teamAuraWhileHeld(ctx, KINGS_ENTERTAINMENT, ctx.lc('cd'), [{ stat: 'critDmg', value: ctx.lc('cd') }]);
    },
  },
};

// ───────────── Version 4.8 ─────────────

export const SNACK = 'lc.noShifts.snack';
export const ICED_DRINK = 'lc.noShifts.icedDrink';

export const noShiftsOnRainyDays: LightConeDef = {
  id: 'no-shifts-on-rainy-days',
  name: 'No Shifts on Rainy Days',
  rarity: 5,
  path: 'destruction',
  meta: lcMeta(23066, '4.8', undefined, [
    'Confirmed by lee 2026-12-23: Snack comes right before the Basic ATK and Iced Drink when the Ultimate is used, so the attack that gives them already has them. Both refresh and do not stack.',
    'Confirmed by lee 2026-12-23: Any Basic ATK of the wearer counts, Enhanced ones and those of Zoned In on Zero too. Both durations count down at the end of the wearer\'s turns; the turn that gives them does not count.',
    'Confirmed by lee 2026-12-23: Good Mood is no buff of its own: the second DEF ignore is there exactly as long as both others are.',
  ], '4.8'),
  baseStats: { hp: 952.56, atk: 582.12, def: 529.2 },
  passive: {
    name: 'Slack Off',
    text:
      'Increases the wearer\'s CRIT DMG by 24% and Energy Regeneration Rate by 12%. When the wearer uses Basic ATK, gains "Snack" for 2 turns: ATK +20%. When combat starts or when the wearer uses their ' +
      'Ultimate, gains "Iced Drink" for 3 turns: Basic ATK DMG and Ultimate DMG ignore 12% of the target\'s DEF. With both at once, gains "Good Mood": they ignore another 12%.',
    params: { cd: [0.24, 0.28, 0.32, 0.36, 0.4], err: [0.12, 0.14, 0.16, 0.18, 0.2], atk: [0.2, 0.23, 0.26, 0.29, 0.32], def: [0.12, 0.14, 0.16, 0.18, 0.2], mood: [0.12, 0.14, 0.16, 0.18, 0.2] },
    stats: (lc) => [{ stat: 'critDmg', value: lc('cd') }, { stat: 'energyRegen', value: lc('err') }],
    setup(ctx) {
      const { api, self } = ctx;
      const drink = () =>
        buffSelf(ctx, {
          id: ICED_DRINK, name: 'Iced Drink', kind: 'buff', duration: 3,
          modifiers: [{ stat: 'defIgnore', value: () => ctx.lc('def') + (api.getBuff(self, SNACK) ? ctx.lc('mood') : 0), when: { tags: ['basic', 'ult'] } }],
        });
      ctx.on('battleStart', drink);
      ctx.on('ultUsed', ({ unit }) => { if (unit.id === self.id) drink(); });
      ctx.on('beforeAction', ({ unit, slot }) => {
        if (unit.id !== self.id || !slot || !BASIC_SLOTS.includes(slot)) return;
        buffSelf(ctx, { id: SNACK, name: 'Snack', kind: 'buff', duration: 2, modifiers: [{ stat: 'atkPct', value: ctx.lc('atk') }] });
      });
    },
  },
};

export const DESTRUCTION_LIGHT_CONES: LightConeDef[] = [
  collapsingSky,
  shatteredHome,
  mutualDemise,
  theMolesWelcomeYou,
  aSecretVow,
  underTheBlueSky,
  woofWalkTime,
  nowhereToRun,
  somethingIrreplaceable,
  onTheFallOfAnAeon,
  theUnreachableSide,
  brighterThanTheSun,
  iShallBeMyOwnSword,
  flamesAfar,
  indeliblePromise,
  whereaboutsShouldDreamsRest,
  danceAtSunset,
  ninjaRecordSoundHunt,
  flameOfBloodBlazeMyPath,
  thusBurnsTheDawn,
  aThanklessCoronation,
  aTrailOfBygoneBlood,
  iAmAsYouBehold,
  noShiftsOnRainyDays,
];
