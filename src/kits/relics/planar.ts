/**
 * Planar ornaments (2-piece only).
 * "When SPD reaches 120" style conditions are written as live values, so they switch on and off
 * as SPD buffs come and go during the fight.
 */
import type { RelicSetDef, StatQuery } from '../../core/types';
import { isCompanion } from '../companions';
import { isBareBreakDmg, isMemospriteOf, isTeamUnit } from '../helpers';
import { betaRelicMeta, relicMeta } from './common';

const spdAtLeast = (q: StatQuery, n: number) => q.api.total(q.holder, 'spd') >= n - 1e-9;

// ───────────── Version 1.0 ─────────────

export const spaceSealingStation: RelicSetDef = {
  id: 'space-sealing-station',
  name: 'Space Sealing Station',
  kind: 'planar',
  meta: relicMeta(301, '1.0'),
  bonuses: {
    2: {
      text: "Increases the wearer's ATK by 12%. When the wearer's SPD reaches 120 or higher, the wearer's ATK increases by an extra 12%.",
      modifiers: [
        { stat: 'atkPct', value: 0.12 },
        { stat: 'atkPct', value: (q) => (spdAtLeast(q, 120) ? 0.12 : 0) },
      ],
    },
  },
};

export const fleetOfTheAgeless: RelicSetDef = {
  id: 'fleet-of-the-ageless',
  name: 'Fleet of the Ageless',
  kind: 'planar',
  meta: { ...relicMeta(302, '1.0'), sources: ['https://honkai-star-rail.fandom.com/wiki/Fleet_of_the_Ageless', 'https://static.nanoka.cc/hsr/4.7/relicset.json#302'] },
  bonuses: {
    2: {
      text: "Max HP +12%. When SPD is 120 or higher, all allies' ATK +8%. Does not stack.",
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

export const panCosmicCommercialEnterprise: RelicSetDef = {
  id: 'pan-cosmic-commercial-enterprise',
  name: 'Pan-Cosmic Commercial Enterprise',
  kind: 'planar',
  meta: relicMeta(303, '1.0', [], ['Called "Pan-Galactic Commercial Enterprise" at launch.']),
  bonuses: {
    2: {
      text:
        "Increases the wearer's Effect Hit Rate by 10%. Meanwhile, the wearer's ATK increases by an amount that is equal to 25% of the current Effect Hit Rate, up to a maximum increase of 25%.",
      modifiers: [
        { stat: 'effectHitRate', value: 0.1 },
        { stat: 'atkPct', value: (q) => Math.min(0.25, Math.max(0, q.api.getStat(q.holder, 'effectHitRate')) * 0.25) },
      ],
    },
  },
};

export const belobogOfTheArchitects: RelicSetDef = {
  id: 'belobog-of-the-architects',
  name: 'Belobog of the Architects',
  kind: 'planar',
  meta: relicMeta(304, '1.0'),
  bonuses: {
    2: {
      text: "Increases the wearer's DEF by 15%. When the wearer's Effect Hit Rate is 50% or higher, the wearer gains an extra 15% DEF.",
      modifiers: [
        { stat: 'defPct', value: 0.15 },
        { stat: 'defPct', value: (q) => (q.api.getStat(q.holder, 'effectHitRate') >= 0.5 - 1e-9 ? 0.15 : 0) },
      ],
    },
  },
};

export const celestialDifferentiator: RelicSetDef = {
  id: 'celestial-differentiator',
  name: 'Celestial Differentiator',
  kind: 'planar',
  meta: relicMeta(305, '1.0', [], ['Confirmed by lee 2026-12-19: CRIT DMG is checked once, when the battle starts.']),
  bonuses: {
    2: {
      text:
        "Increases the wearer's CRIT DMG by 16%. When the wearer's current CRIT DMG reaches 120% or higher, after entering battle, the wearer's CRIT Rate increases by 60% until the end of their first attack.",
      modifiers: [{ stat: 'critDmg', value: 0.16 }],
      setup(ctx) {
        const { api, self } = ctx;
        const id = 'planar.celestial';
        ctx.on('battleStart', () => {
          if (api.getStat(self, 'critDmg') < 1.2 - 1e-9) return;
          api.addBuff(self, { id, name: 'Celestial Differentiator', kind: 'buff', dispellable: false, modifiers: [{ stat: 'critRate', value: 0.6 }] }, { source: self });
        });
        ctx.on('afterAttack', ({ unit }) => {
          if (unit.id === self.id) api.removeBuff(self, id);
        });
      },
    },
  },
};

export const inertSalsotto: RelicSetDef = {
  id: 'inert-salsotto',
  name: 'Inert Salsotto',
  kind: 'planar',
  meta: relicMeta(306, '1.0', [], ['Wiki gameplay notes: a hit that is both Ultimate and Follow-up DMG gets +15% once, not twice.']),
  bonuses: {
    2: {
      text:
        "Increases the wearer's CRIT Rate by 8%. When the wearer's current CRIT Rate reaches 50% or higher, the DMG dealt by the wearer's Ultimate and Follow-Up ATK increases by 15%.",
      modifiers: [
        { stat: 'critRate', value: 0.08 },
        // One modifier with both tags: a hit tagged ult AND followUp still gets +15% once.
        { stat: 'dmgBoost', value: 0.15, when: { tags: ['ult', 'followUp'], custom: (q) => q.api.getStat(q.holder, 'critRate') >= 0.5 - 1e-9 } },
      ],
    },
  },
};

export const taliaKingdomOfBanditry: RelicSetDef = {
  id: 'talia-kingdom-of-banditry',
  name: 'Talia: Kingdom of Banditry',
  kind: 'planar',
  meta: relicMeta(307, '1.0'),
  bonuses: {
    2: {
      text: "Increases the wearer's Break Effect by 16%. When the wearer's SPD reaches 145 or higher, the wearer's Break Effect increases by an extra 20%.",
      modifiers: [
        { stat: 'breakEffect', value: 0.16 },
        { stat: 'breakEffect', value: (q) => (spdAtLeast(q, 145) ? 0.2 : 0) },
      ],
    },
  },
};

export const sprightlyVonwacq: RelicSetDef = {
  id: 'sprightly-vonwacq',
  name: 'Sprightly Vonwacq',
  kind: 'planar',
  meta: relicMeta(308, '1.0', [], ['Confirmed by lee 2026-12-19: SPD is checked once, when the battle starts.']),
  bonuses: {
    2: {
      text:
        "Increases the wearer's Energy Regeneration Rate by 5%. When the wearer's SPD reaches 120 or higher, the wearer's action is Advanced Forward by 40% immediately upon entering battle.",
      modifiers: [{ stat: 'energyRegen', value: 0.05 }],
      setup(ctx) {
        ctx.on('battleStart', () => {
          if (ctx.api.total(ctx.self, 'spd') >= 120 - 1e-9) ctx.api.advanceAction(ctx.self, 0.4, ctx.self);
        });
      },
    },
  },
};

// ───────────── Later versions ─────────────

export const rutilantArena: RelicSetDef = {
  id: 'rutilant-arena',
  name: 'Rutilant Arena',
  kind: 'planar',
  meta: relicMeta(309, '1.2'),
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

export const brokenKeel: RelicSetDef = {
  id: 'broken-keel',
  name: 'Broken Keel',
  kind: 'planar',
  meta: relicMeta(310, '1.2', undefined, [
    'Two wearers who both have 30%+ Effect RES each add +10% CRIT DMG (confirmed by lee 2026-12-17, same as Fleet of the Ageless).',
  ]),
  bonuses: {
    2: {
      text: "Increases the wearer's Effect RES by 10%. When the wearer's Effect RES is 30% or higher, all allies' CRIT DMG increases by 10%.",
      modifiers: [{ stat: 'effectRes', value: 0.1 }],
      setup(ctx) {
        ctx.api.addAura(ctx.self, 'planar.brokenKeel', (u) => u.side === ctx.self.side, [
          { stat: 'critDmg', value: () => (ctx.api.getStat(ctx.self, 'effectRes') >= 0.3 - 1e-9 ? 0.1 : 0) },
        ]);
      },
    },
  },
};

export const duranDynasty: RelicSetDef = {
  id: 'duran-dynasty-of-running-wolves',
  name: 'Duran, Dynasty of Running Wolves',
  kind: 'planar',
  meta: relicMeta(315, '2.3'),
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

// ───────────── Version 1.5 ─────────────

export const firmamentFrontlineGlamoth: RelicSetDef = {
  id: 'firmament-frontline-glamoth',
  name: 'Firmament Frontline: Glamoth',
  kind: 'planar',
  meta: relicMeta(311, '1.5'),
  bonuses: {
    2: {
      text: "Increases the wearer's ATK by 12%. When the wearer's SPD is 135/160 or higher, the wearer deals 12%/18% more DMG.",
      modifiers: [
        { stat: 'atkPct', value: 0.12 },
        { stat: 'dmgBoost', value: (q) => (spdAtLeast(q, 160) ? 0.18 : spdAtLeast(q, 135) ? 0.12 : 0) },
      ],
    },
  },
};

export const penaconyLandOfTheDreams: RelicSetDef = {
  id: 'penacony-land-of-the-dreams',
  name: 'Penacony, Land of the Dreams',
  kind: 'planar',
  meta: relicMeta(312, '1.5', undefined, [
    'Confirmed by lee 2026-12-17: two wearers of the same Type each add +10% to their same-Type teammates. The wearer never buffs themself.',
  ]),
  bonuses: {
    2: {
      text: "Increases the wearer's Energy Regeneration Rate by 5%. All other allies of the same Type as the wearer deal 10% more DMG.",
      modifiers: [{ stat: 'energyRegen', value: 0.05 }],
      setup(ctx) {
        const { self } = ctx;
        ctx.api.addAura(self, 'planar.penacony', (u) => u.side === self.side && u.id !== self.id && u.element === self.element, [{ stat: 'dmgBoost', value: 0.1 }]);
      },
    },
  },
};

// ───────────── Version 2.1 ─────────────

export const sigoniaTheUnclaimedDesolation: RelicSetDef = {
  id: 'sigonia-the-unclaimed-desolation',
  name: 'Sigonia, the Unclaimed Desolation',
  kind: 'planar',
  meta: relicMeta(313, '2.1', [], [
    'Wiki: kills that are not by a player unit (e.g. Pure Fiction\'s Whimsicality) give no stack.',
    'Confirmed by lee 2026-12-19: A stack for every enemy defeated by any ally (not only by the wearer). Stacks last the whole battle.',
  ]),
  bonuses: {
    2: {
      text: "Increases the wearer's CRIT Rate by 4%. When an enemy target gets defeated, the wearer's CRIT DMG increases by 4%, stacking up to 10 time(s).",
      modifiers: [{ stat: 'critRate', value: 0.04 }],
      setup(ctx) {
        const { api, self } = ctx;
        ctx.on('unitDefeated', ({ unit, killer }) => {
          if (unit.side === self.side || !killer || killer.side !== self.side) return;
          api.addBuff(self, { id: 'planar.sigonia', name: 'Sigonia, the Unclaimed Desolation', kind: 'buff', dispellable: false, maxStacks: 10, modifiers: [{ stat: 'critDmg', value: 0.04 }] }, { source: self });
        });
      },
    },
  },
};

export const izumoGenseiAndTakamaDivineRealm: RelicSetDef = {
  id: 'izumo-gensei-and-takama-divine-realm',
  name: 'Izumo Gensei and Takama Divine Realm',
  kind: 'planar',
  meta: relicMeta(314, '2.1', undefined, ['The CRIT Rate is checked once when the battle starts (a teammate other than the wearer on the same Path).']),
  bonuses: {
    2: {
      text: "Increases the wearer's ATK by 12%. When entering battle, if at least one teammate follows the same Path as the wearer, then the wearer's CRIT Rate increases by 12%.",
      modifiers: [{ stat: 'atkPct', value: 0.12 }],
      setup(ctx) {
        const { api, self } = ctx;
        ctx.on('battleStart', () => {
          const samePath = api.allies(self).some((u) => u.id !== self.id && u.kind === 'character' && u.path === self.path);
          if (samePath) api.addBuff(self, { id: 'planar.izumo', name: 'Izumo Gensei and Takama Divine Realm', kind: 'buff', dispellable: false, modifiers: [{ stat: 'critRate', value: 0.12 }] }, { source: self });
        });
      },
    },
  },
};

// ───────────── Version 2.3 ─────────────

export const forgeOfTheKalpagniLantern: RelicSetDef = {
  id: 'forge-of-the-kalpagni-lantern',
  name: 'Forge of the Kalpagni Lantern',
  kind: 'planar',
  meta: relicMeta(316, '2.3', undefined, [
    'Confirmed by lee 2026-12-18: The Break Effect is given on the first hit on a Fire-weak enemy, so it counts from the next hit of the same attack on.',
    'Implanted Fire Weaknesses (Firefly\'s Enhanced Skill and Technique) count. Break DMG, Super Break and DoTs are not hits.']),
  bonuses: {
    2: {
      text: "Increases the wearer's SPD by 6%. When the wearer hits an enemy with Fire Weakness, the wearer's Break Effect increases by 40% for 1 turn.",
      modifiers: [{ stat: 'spdPct', value: 0.06 }],
      setup(ctx) {
        const { api, self } = ctx;
        ctx.on('afterHit', ({ result }) => {
          const { source, target, tags } = result.request;
          if (source.id !== self.id || target.side === self.side || !target.weaknesses.includes('fire')) return;
          if (isBareBreakDmg(result.request) || tags.some((t) => t === 'dot' || t === 'superBreak')) return;
          api.addBuff(self, { id: 'planar.kalpagni', name: 'Forge of the Kalpagni Lantern', kind: 'buff', duration: 1, modifiers: [{ stat: 'breakEffect', value: 0.4 }] }, { source: self });
        });
      },
    },
  },
};

// ───────────── Version 2.5 ─────────────

export const lushakaTheSunkenSeas: RelicSetDef = {
  id: 'lushaka-the-sunken-seas',
  name: 'Lushaka, the Sunken Seas',
  kind: 'planar',
  meta: relicMeta(317, '2.5', undefined, [
    'Confirmed by lee 2026-12-19: it stacks across wearers (no "does not stack" clause, like Fleet of the Ageless): 2 wearers = +24% ATK for the first character, 3 = +36%.',
    'Confirmed by lee 2026-12-19: the first character is the one in lineup slot 1, for the whole battle.',
  ]),
  bonuses: {
    2: {
      text: "Increases the wearer's Energy Regeneration Rate by 5%. If the wearer is not the first character in the team lineup, increases the ATK of the first character in the lineup by 12%.",
      modifiers: [{ stat: 'energyRegen', value: 0.05 }],
      setup(ctx) {
        const { api, self } = ctx;
        ctx.on('battleStart', () => {
          const first = api.allies(self).find((u) => u.kind === 'character');
          if (!first || first.id === self.id) return;
          // One buff per wearer (its own id), so several wearers add up.
          api.addBuff(first, { id: `planar.lushaka.${self.id}`, name: 'Lushaka, the Sunken Seas', kind: 'buff', dispellable: false, modifiers: [{ stat: 'atkPct', value: 0.12 }] }, { source: self });
        });
      },
    },
  },
};

export const wondrousBananAmusementPark: RelicSetDef = {
  id: 'the-wondrous-bananamusement-park',
  name: 'The Wondrous BananAmusement Park',
  kind: 'planar',
  meta: relicMeta(318, '2.5', undefined, [
    'Confirmed by lee 2026-12-19: "A target summoned by the wearer" counts real summons (Numby, Lightning-Lord, Fuyuan, ...) but not countdowns (Robin\'s Concerto, Firefly\'s Complete Combustion).',
  ]),
  bonuses: {
    2: {
      text: "Increases the wearer's CRIT DMG by 16%. When a target summoned by the wearer is on the field, CRIT DMG increases by an extra 32%.",
      modifiers: [
        { stat: 'critDmg', value: 0.16 },
        { stat: 'critDmg', value: (q) => (q.api.turnOrder().some((u) => u.kind === 'summon' && u.ownerId === q.holder.id && !u.countdown) ? 0.32 : 0) },
      ],
    },
  },
};

// ───────────── Version 3.1 ─────────────

export const boneCollectionsSereneDemesne: RelicSetDef = {
  id: 'bone-collections-serene-demesne',
  name: "Bone Collection's Serene Demesne",
  kind: 'planar',
  meta: relicMeta(319, '3.1', [], [
    'Confirmed by lee 2026-12-20: The 5,000 Max HP check is live: the CRIT DMG switches on and off as the wearer\'s Max HP changes during the fight. The memosprite gets the CRIT DMG while the WEARER has 5,000 Max HP or more.',
  ]),
  bonuses: {
    2: {
      text: "Increases the wearer's Max HP by 12%. When the wearer's Max HP is 5000 or higher, increases the wearer's and their memosprite's CRIT DMG by 28%.",
      modifiers: [{ stat: 'hpPct', value: 0.12 }],
      setup(ctx) {
        const { api, self } = ctx;
        api.addAura(self, `planar.boneCollection.${self.id}`, (u) => u.id === self.id || isMemospriteOf(u, self), [
          { stat: 'critDmg', value: () => (api.maxHp(self) >= 5000 - 1e-9 ? 0.28 : 0) },
        ]);
      },
    },
  },
};

export const giantTreeOfRaptBrooding: RelicSetDef = {
  id: 'giant-tree-of-rapt-brooding',
  name: 'Giant Tree of Rapt Brooding',
  kind: 'planar',
  meta: relicMeta(320, '3.1', [], [
    'Confirmed by lee 2026-12-20: The SPD checks are live, and the two tiers do not add up: 135 SPD gives +12% Outgoing Healing, 180 SPD gives +20% (not +32%). The memosprite gets it from the WEARER\'s SPD.',
  ]),
  bonuses: {
    2: {
      text:
        "Increases the wearer's SPD by 6%. When the wearer's SPD is 135/180 or higher, the wearer and their memosprite's Outgoing Healing increases by 12%/20%.",
      modifiers: [{ stat: 'spdPct', value: 0.06 }],
      setup(ctx) {
        const { api, self } = ctx;
        api.addAura(self, `planar.giantTree.${self.id}`, (u) => u.id === self.id || isMemospriteOf(u, self), [
          {
            stat: 'healBoost',
            value: () => {
              const spd = api.total(self, 'spd');
              return spd >= 180 - 1e-9 ? 0.2 : spd >= 135 - 1e-9 ? 0.12 : 0;
            },
          },
        ]);
      },
    },
  },
};

// ───────────── Version 3.4 ─────────────

export const arcadiaOfWovenDreams: RelicSetDef = {
  id: 'arcadia-of-woven-dreams',
  name: 'Arcadia of Woven Dreams',
  kind: 'planar',
  meta: relicMeta(321, '3.4', [], [
    'Confirmed by lee 2026-12-22: "Ally targets on the field" = characters and memosprites, the wearer included; not summons or countdowns, and not Departed units. So Khaslana fighting alone gets +36% (3 missing), and a team of 4 with one memosprite +9%.',
    'Confirmed by lee 2026-12-22: The number is read live on every hit.',
  ]),
  bonuses: {
    2: {
      text:
        'When the number of ally targets on the field is not equal to 4, for every 1 additional/missing ally target, increases the DMG dealt by the wearer and their memosprite by 9%/12%, stacking up to 4/3 time(s).',
      setup(ctx) {
        const { api, self } = ctx;
        api.addAura(self, `planar.arcadia.${self.id}`, (u) => u.id === self.id || isMemospriteOf(u, self), [
          {
            stat: 'dmgBoost',
            value: () => {
              const diff = api.allies(self).filter(isTeamUnit).length - 4;
              return diff > 0 ? 0.09 * Math.min(4, diff) : 0.12 * Math.min(3, -diff);
            },
          },
        ]);
      },
    },
  },
};

export const revelryByTheSea: RelicSetDef = {
  id: 'revelry-by-the-sea',
  name: 'Revelry by the Sea',
  kind: 'planar',
  meta: relicMeta(322, '3.4', [], [
    'Confirmed by lee 2026-12-22: The ATK check is live, and the two tiers do not add up: 2400 ATK gives +12% DoT DMG, 3600 gives +24% (not +36%).',
    'Confirmed by lee 2026-12-22: It is a DMG bonus, so it boosts kit DoTs (Kafka, Black Swan ...) but not Break DoTs, whose formula has no DMG bonus.',
  ]),
  bonuses: {
    2: {
      text: "Increases the wearer's ATK by 12%. When the wearer's ATK is higher than or equal to 2400/3600, increases the DoT DMG dealt by 12%/24% respectively.",
      modifiers: [
        { stat: 'atkPct', value: 0.12 },
        {
          stat: 'dmgBoost',
          value: (q) => {
            const atk = q.api.total(q.holder, 'atk');
            return atk >= 3600 - 1e-9 ? 0.24 : atk >= 2400 - 1e-9 ? 0.12 : 0;
          },
          when: { tags: ['dot'] },
        },
      ],
    },
  },
};

// ───────────── Version 3.7 ─────────────

export const AMPHOREUS = 'planar.amphoreus';

export const amphoreusTheEternalLand: RelicSetDef = {
  id: 'amphoreus-the-eternal-land',
  name: 'Amphoreus, The Eternal Land',
  kind: 'planar',
  meta: relicMeta(323, '3.7', [], [
    'Confirmed by lee 2026-12-23: SPD changes at the moment the memosprite appears or disappears. It is a percentage of base SPD and also reaches the memosprites.',
    'Confirmed by lee 2026-12-23: Several wearers give the 8% once.',
  ]),
  bonuses: {
    2: {
      text: "Increases the wearer's CRIT Rate by 8%. While the wearer's memosprite is on the field, increases all allies' SPD by 8%. This effect cannot be stacked.",
      modifiers: [{ stat: 'critRate', value: 0.08 }],
      setup(ctx) {
        const { api, self } = ctx;
        // Marked on the wearer, so that only the first one with a memosprite on the field gives the SPD.
        self.data[AMPHOREUS] = true;
        const leads = () => api.allies(self, { includeDeparted: true }).find((u) => u.data[AMPHOREUS] && api.memospriteOf(u))?.id === self.id;
        api.addAura(self, `${AMPHOREUS}.${self.id}`, (u) => u.side === self.side && (u.kind === 'character' || u.kind === 'memosprite') && leads(), [{ stat: 'spdPct', value: 0.08 }]);
      },
    },
  },
};

export const TENGOKU = 'planar.tengoku';

export const tengokuLivestream: RelicSetDef = {
  id: 'tengoku-livestream',
  name: 'Tengoku@Livestream',
  kind: 'planar',
  meta: relicMeta(324, '3.7', [], [
    'Confirmed by lee 2026-12-23: "In the same turn" = from one unit\'s turn start to the next one\'s. The text does not say who has to use them, so the Skill Points of all allies in that time count.',
    'Confirmed by lee 2026-12-23: The buff counts down on the wearer\'s turns and is refreshed when it triggers again.',
  ]),
  bonuses: {
    2: {
      text: "Increases the wearer's CRIT DMG by 16%. If 3 or more Skill Points are used in the same turn, the wearer's CRIT DMG +32% for 3 turns.",
      modifiers: [{ stat: 'critDmg', value: 0.16 }],
      setup(ctx) {
        const { api, self } = ctx;
        let spent = 0;
        ctx.on('turnStart', () => { spent = 0; });
        ctx.on('spChanged', ({ delta }) => {
          if (delta >= 0) return;
          spent -= delta;
          if (spent >= 3) api.addBuff(self, { id: TENGOKU, name: 'Tengoku@Livestream', kind: 'buff', duration: 3, modifiers: [{ stat: 'critDmg', value: 0.32 }] }, { source: self });
        });
      },
    },
  },
};

// ───────────── Version 4.1 ─────────────

export const PUNKLORDE = 'planar.punklorde';

export const punklordeStageZero: RelicSetDef = {
  id: 'punklorde-stage-zero',
  name: 'Punklorde Stage Zero',
  kind: 'planar',
  meta: relicMeta(325, '4.1', [], [
    'Confirmed by lee 2026-12-23: The two steps do not add up: 40% Elation gives 20% CRIT DMG, 80% makes it 32% (not 52%).',
    'Confirmed by lee 2026-12-23: Once reached, the CRIT DMG stays for the whole battle, also when the Elation drops again.',
    'Confirmed by lee 2026-12-23: Every source of Elation counts, temporary ones included (Yao Guang\'s Zone, Sneering during an Aha Instant). Elation from before the battle counts at the start.',
  ]),
  bonuses: {
    2: {
      text: "Increases the wearer's Elation by 8%. When their Elation reaches 40%/80% for the first time in battle, increases their CRIT DMG by 20%/32%.",
      modifiers: [{ stat: 'elation', value: 0.08 }],
      setup(ctx) {
        const { api, self } = ctx;
        let reached = 0;
        const check = () => {
          const elation = api.getStat(self, 'elation') + 1e-9;
          const now = elation >= 0.8 ? 0.32 : elation >= 0.4 ? 0.2 : 0;
          if (now <= reached) return;
          reached = now;
          api.removeBuff(self, PUNKLORDE);
          api.addBuff(self, { id: PUNKLORDE, name: 'Punklorde Stage Zero', kind: 'buff', dispellable: false, modifiers: [{ stat: 'critDmg', value: now }] }, { source: self });
        };
        // Elation can rise through a buff, an aura or the start of an Aha Instant: look at each of these and right before the wearer's hits.
        ctx.on('battleStart', check);
        ctx.on('waveStart', check);
        ctx.on('turnStart', check);
        ctx.on('ahaInstantStart', check);
        ctx.on('buffApplied', check);
        ctx.on('beforeHit', ({ req }) => {
          if (req.source.id === self.id) check();
        });
      },
    },
  },
};

export const CONVERGING_STARS = 'planar.convergingStars';

export const cityOfConvergingStars: RelicSetDef = {
  id: 'city-of-converging-stars',
  name: 'City of Converging Stars',
  kind: 'planar',
  meta: relicMeta(326, '4.1', [], [
    'Confirmed by lee 2026-12-23: The ATK comes when the Follow-Up ATK starts, so it already counts for that attack. The 2 turns are the wearer\'s own, and every Follow-Up ATK restarts them.',
    'Confirmed by lee 2026-12-23: Every attack that is a Follow-Up ATK counts, e.g. Topaz\'s Skill and Numby\'s turns.',
    'Confirmed by lee 2026-12-23: "When an enemy is defeated": by anyone, the wearer does not have to do it. The CRIT DMG counts from the next hit on.',
    'Confirmed by lee 2026-12-23: The CRIT DMG reaches memosprites. "Cannot stack": 12% once, however many enemies fall and however many wearers there are. The ATK is each wearer\'s own.',
  ]),
  bonuses: {
    2: {
      text: "When the wearer uses a Follow-Up ATK, their ATK +24% for 2 turns. When an enemy is defeated, all allies' CRIT DMG +12% for the rest of the battle. This effect cannot stack.",
      setup(ctx) {
        const { api, self } = ctx;
        // Given before the first hit of the Follow-Up ATK. A hit is where every kind of Follow-Up ATK can be told apart
        // (queued ones, Skills that count as one, summons such as Numby).
        let given = false;
        ctx.on('beforeAction', () => { given = false; });
        ctx.on('beforeHit', ({ req }) => {
          if (given || req.source.id !== self.id || !req.tags.includes('followUp') || req.tags.includes('additional')) return;
          given = true;
          api.addBuff(self, { id: CONVERGING_STARS, name: 'City of Converging Stars', kind: 'buff', duration: 2, modifiers: [{ stat: 'atkPct', value: 0.24 }] }, { source: self });
        });
        // Marked on the wearer, so that with several wearers only the first one gives the CRIT DMG.
        ctx.on('unitDefeated', ({ unit }) => {
          if (unit.side !== self.side) self.data[CONVERGING_STARS] = true;
        });
        const leads = () => api.allies(self, { includeDeparted: true }).find((u) => u.data[CONVERGING_STARS])?.id === self.id;
        api.addAura(self, `${CONVERGING_STARS}.${self.id}`, (u) => u.side === self.side && isTeamUnit(u) && leads(), [{ stat: 'critDmg', value: 0.12 }]);
      },
    },
  },
};

// ───────────── Version 4.4 ─────────────

export const ANCHORAGE = 'planar.fallenStarAnchorage';

export const fallenStarAnchorage: RelicSetDef = {
  id: 'fallen-star-anchorage',
  name: 'Fallen Star Anchorage',
  kind: 'planar',
  meta: relicMeta(327, '4.4', [], [
    "Confirmed by lee 2026-12-23: Checked once when the battle starts. The CRIT DMG stays for the whole battle, for the wearer only.",
  ]),
  bonuses: {
    2: {
      text: "Increases the wearer's CRIT Rate by 8%. When entering combat, if the wearer and another teammate are both Trailblaze Companions, the wearer's CRIT DMG +32%.",
      modifiers: [{ stat: 'critRate', value: 0.08 }],
      setup(ctx) {
        const { api, self } = ctx;
        ctx.on('battleStart', () => {
          if (!isCompanion(self) || !api.allies(self, { includeDeparted: true }).some((u) => u.id !== self.id && isCompanion(u))) return;
          api.addBuff(self, { id: ANCHORAGE, name: 'Fallen Star Anchorage', kind: 'buff', dispellable: false, modifiers: [{ stat: 'critDmg', value: 0.32 }] }, { source: self });
        });
      },
    },
  },
};

export const LIFE_SCIENCES = 'planar.cosmicLifeSciencesInstitute';

export const cosmicLifeSciencesInstitute: RelicSetDef = {
  id: 'cosmic-life-sciences-institute',
  name: 'Cosmic Life Sciences Institute',
  kind: 'planar',
  meta: relicMeta(328, '4.4', [], [
    "Confirmed by lee 2026-12-23: Checked once when the battle starts. Characters without an Energy bar get nothing.",
  ]),
  bonuses: {
    2: {
      text: "When entering combat, if the wearer's Max Energy is 200 or higher, every point above it increases the wearer's DMG by 0.2%, up to 32%.",
      setup(ctx) {
        const { api, self } = ctx;
        ctx.on('battleStart', () => {
          const value = Math.min(0.32, 0.002 * (api.maxEnergy(self) - 200));
          if (value > 0) api.addBuff(self, { id: LIFE_SCIENCES, name: 'Cosmic Life Sciences Institute', kind: 'buff', dispellable: false, modifiers: [{ stat: 'dmgBoost', value }] }, { source: self });
        });
      },
    },
  },
};

// ───────────── Version 4.7 ─────────────

export const godsMomentOfJoy: RelicSetDef = {
  id: 'gods-moment-of-joy',
  name: "God's Moment of Joy",
  kind: 'planar',
  meta: relicMeta(329, '4.7', [], [
    'Confirmed by lee 2026-12-23: Checked once when the battle starts, with Elation from Traces and from teammates that is there from the start.',
  ]),
  bonuses: {
    2: {
      text: "Increases the wearer's SPD by 6%. If the wearer's Elation is 40% or higher, their action advances by 40% when entering combat.",
      modifiers: [{ stat: 'spdPct', value: 0.06 }],
      setup(ctx) {
        const { api, self } = ctx;
        ctx.on('battleStart', () => {
          if (api.getStat(self, 'elation') >= 0.4 - 1e-9) api.advanceAction(self, 0.4, self);
        });
      },
    },
  },
};

export const ASC_CENTER = 'planar.subspaceAscCenter';

export const subspaceAscCenter: RelicSetDef = {
  id: 'subspace-asc-center',
  name: 'Subspace ASC Center',
  kind: 'planar',
  meta: relicMeta(330, '4.7', [], [
    'Confirmed by lee 2026-12-23: The 145 SPD is checked live, like Fleet of the Ageless: the Break Effect comes and goes with the wearer\'s SPD. It reaches memosprites, and one fast enough wearer is enough for the 18%, which counts once. Off when the wearer dies; a Departed wearer keeps it up, like the other planar auras.',
  ]),
  bonuses: {
    2: {
      text: "Increases the wearer's SPD by 6%. While the wearer's SPD is 145 or higher, all allies' Break Effect +18% after entering combat. This effect cannot stack.",
      modifiers: [{ stat: 'spdPct', value: 0.06 }],
      setup(ctx) {
        const { api, self } = ctx;
        self.data[ASC_CENTER] = true;
        // "Cannot stack": only the first wearer who is fast enough gives it.
        const leads = () => api.allies(self, { includeDeparted: true }).find((u) => u.data[ASC_CENTER] && api.total(u, 'spd') >= 145 - 1e-9)?.id === self.id;
        api.addAura(self, `${ASC_CENTER}.${self.id}`, (u) => u.side === self.side && isTeamUnit(u), [{ stat: 'breakEffect', value: () => (leads() ? 0.18 : 0) }]);
      },
    },
  },
};

// ───────────── Version 5.0 (beta) ─────────────

const NO_NAME = 'nanoka has no real name and picture for it yet: "Test Planar Ornament" and the picture are placeholders of the beta.';

export const testPlanarOrnament1: RelicSetDef = {
  id: 'test-planar-ornament-1',
  name: 'Test Planar Ornament 1',
  kind: 'planar',
  meta: betaRelicMeta(331, '5.0', '4.8.51', [], [
    'Confirmed by lee 2026-12-25: The 12% replace the 8%, they do not add up to 20%. Checked live: the CRIT Rate comes and goes with the wearer\'s Break Effect, buffs of the fight included.',
    NO_NAME,
  ]),
  bonuses: {
    2: {
      text: "Increases the wearer's Break Effect by 40%. While the wearer's Break Effect is at least 100% / 160%, their CRIT Rate +8% / 12%.",
      modifiers: [
        { stat: 'breakEffect', value: 0.4 },
        {
          stat: 'critRate',
          value: (q) => {
            const be = q.api.getStat(q.holder, 'breakEffect') + 1e-9;
            return be >= 1.6 ? 0.12 : be >= 1 ? 0.08 : 0;
          },
        },
      ],
    },
  },
};

export const testPlanarOrnament2: RelicSetDef = {
  id: 'test-planar-ornament-2',
  name: 'Test Planar Ornament 2',
  kind: 'planar',
  meta: betaRelicMeta(332, '5.0', '4.8.51', [], [
    'Confirmed by lee 2026-12-25: The 40% replace the 24%, they do not add up to 64%. Checked live with the whole ATK of the wearer, buffs and converted ATK included.',
    'Confirmed by lee 2026-12-25: Contra-Break DMG counts as Contra-Time DMG here too, so it also gets the CRIT DMG.',
    NO_NAME,
  ]),
  bonuses: {
    2: {
      text: "Increases the wearer's ATK by 12%. While the wearer's ATK is at least 2000 / 3000, the CRIT DMG of their Contra-Time DMG +24% / 40%.",
      modifiers: [
        { stat: 'atkPct', value: 0.12 },
        {
          stat: 'critDmg',
          when: { tags: ['contraTime'] },
          value: (q) => {
            const atk = q.api.total(q.holder, 'atk') + 1e-9;
            return atk >= 3000 ? 0.4 : atk >= 2000 ? 0.24 : 0;
          },
        },
      ],
    },
  },
};

export const PLANAR_ORNAMENTS: RelicSetDef[] = [
  spaceSealingStation,
  fleetOfTheAgeless,
  panCosmicCommercialEnterprise,
  belobogOfTheArchitects,
  celestialDifferentiator,
  inertSalsotto,
  taliaKingdomOfBanditry,
  sprightlyVonwacq,
  rutilantArena,
  brokenKeel,
  duranDynasty,
  firmamentFrontlineGlamoth,
  penaconyLandOfTheDreams,
  sigoniaTheUnclaimedDesolation,
  izumoGenseiAndTakamaDivineRealm,
  forgeOfTheKalpagniLantern,
  lushakaTheSunkenSeas,
  wondrousBananAmusementPark,
  boneCollectionsSereneDemesne,
  giantTreeOfRaptBrooding,
  arcadiaOfWovenDreams,
  revelryByTheSea,
  amphoreusTheEternalLand,
  tengokuLivestream,
  punklordeStageZero,
  cityOfConvergingStars,
  fallenStarAnchorage,
  cosmicLifeSciencesInstitute,
  godsMomentOfJoy,
  subspaceAscCenter,
  testPlanarOrnament1,
  testPlanarOrnament2,
];
