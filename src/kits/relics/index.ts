/**
 * Relic sets (4-piece) and planar ornaments (2-piece).
 * Static bonuses go in `modifiers`; anything conditional is a `setup` script.
 */
import type { RelicSetDef, StatQuery } from '../../core/types';

const live = (sources: string[], guesses?: string[]) => ({ gameVersion: '4.2', status: 'live' as const, sources, guesses });

// ───────────── Relic sets ─────────────

export const geniusOfBrilliantStars: RelicSetDef = {
  id: 'genius-of-brilliant-stars',
  name: 'Genius of Brilliant Stars',
  kind: 'relic',
  meta: live(['https://honkai-star-rail.fandom.com/wiki/Genius_of_Brilliant_Stars']),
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

export const windSoaringValorous: RelicSetDef = {
  id: 'the-wind-soaring-valorous',
  name: 'The Wind-Soaring Valorous',
  kind: 'relic',
  meta: live(['https://honkai-star-rail.fandom.com/wiki/The_Wind-Soaring_Valorous']),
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

export const messengerTraversingHackerspace: RelicSetDef = {
  id: 'messenger-traversing-hackerspace',
  name: 'Messenger Traversing Hackerspace',
  kind: 'relic',
  meta: live(['https://honkai-star-rail.fandom.com/wiki/Messenger_Traversing_Hackerspace'], [
    'An "all allies" Ultimate counts as "used on an ally".',
  ]),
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

// ───────────── Planar ornaments ─────────────

export const rutilantArena: RelicSetDef = {
  id: 'rutilant-arena',
  name: 'Rutilant Arena',
  kind: 'planar',
  meta: live(['https://honkai-star-rail.fandom.com/wiki/Rutilant_Arena']),
  bonuses: {
    2: {
      text: 'CRIT Rate +8%. When CRIT Rate is 70% or higher, Basic ATK and Skill DMG +20%.',
      modifiers: [
        { stat: 'critRate', value: 0.08 },
        {
          stat: 'dmgBoost',
          value: 0.2,
          when: { tags: ['basic', 'skill'], custom: (q: StatQuery) => q.api.getStat(q.holder, 'critRate') >= 0.7 },
        },
      ],
    },
  },
};

export const duranDynasty: RelicSetDef = {
  id: 'duran-dynasty-of-running-wolves',
  name: 'Duran, Dynasty of Running Wolves',
  kind: 'planar',
  meta: live(['https://honkai-star-rail.fandom.com/wiki/Duran,_Dynasty_of_Running_Wolves']),
  bonuses: {
    2: {
      text: 'When an ally uses a Follow-up attack, gain 1 Merit (max 5). Each Merit: Follow-up DMG +5%. At 5 Merit, CRIT DMG +25%.',
      setup(ctx) {
        ctx.on('afterAttack', ({ unit, tags }) => {
          if (unit.side !== ctx.self.side || !tags.includes('followUp')) return;
          ctx.api.addBuff(
            ctx.self,
            {
              id: 'planar.duranMerit',
              name: 'Merit',
              kind: 'buff',
              maxStacks: 5,
              dispellable: false,
              modifiers: [{ stat: 'dmgBoost', value: 0.05, when: { tags: ['followUp'] } }],
            },
            { source: ctx.self },
          );
          const merit = ctx.api.getBuff(ctx.self, 'planar.duranMerit');
          if (merit && merit.stacks >= 5 && !ctx.api.getBuff(ctx.self, 'planar.duranFull')) {
            ctx.api.addBuff(
              ctx.self,
              { id: 'planar.duranFull', name: 'Merit (max)', kind: 'buff', dispellable: false, modifiers: [{ stat: 'critDmg', value: 0.25 }] },
              { source: ctx.self },
            );
          }
        });
      },
    },
  },
};

export const fleetOfTheAgeless: RelicSetDef = {
  id: 'fleet-of-the-ageless',
  name: 'Fleet of the Ageless',
  kind: 'planar',
  meta: live(['https://honkai-star-rail.fandom.com/wiki/Fleet_of_the_Ageless']),
  bonuses: {
    2: {
      text: 'Max HP +12%. When SPD is 120 or higher, all allies\' ATK +8%. Does not stack.',
      modifiers: [{ stat: 'hpPct', value: 0.12 }],
      setup(ctx) {
        ctx.api.addAura(ctx.self, 'planar.fleet', (u) => u.side === ctx.self.side, [
          // Two wearers who both meet the SPD condition each add +8% (confirmed by lee), so no
          // "does not stack" check here.
          { stat: 'atkPct', value: () => (ctx.api.total(ctx.self, 'spd') >= 120 ? 0.08 : 0) },
        ]);
      },
    },
  },
};

export const RELIC_SETS: Record<string, RelicSetDef> = Object.fromEntries(
  [geniusOfBrilliantStars, windSoaringValorous, messengerTraversingHackerspace].map((s) => [s.id, s]),
);
export const PLANAR_SETS: Record<string, RelicSetDef> = Object.fromEntries(
  [rutilantArena, duranDynasty, fleetOfTheAgeless].map((s) => [s.id, s]),
);
