/**
 * Rin Tohsaka — 5★ Erudition, Quantum. Archetype: Skill DPS who turns the team's Skill Points into "Gem Energy", 4.4 (Fate collaboration).
 * No rework and no EX Eidolon (nanoka 4.8 live, the same numbers as 4.7).
 *
 * How she works:
 *  - Every Skill Point an ally consumes or recovers is 1 Gem Energy. At 15 Gem Energy (or 7 Skill Points) her Skill becomes the Enhanced
 *    Skill: it costs no Skill Point, turns the team's Skill Points above 2 into Gem Energy, and repeats a hit for every 3 Gem Energy.
 *  - With Archer in the team, a Joint Follow-Up ATK gives 4 Skill Points back in the middle of his chain of Skills.
 *
 * Shows (4.4 engine addition): `QueuedAction.joint`, one follow-up made of two characters' attacks.
 */
import { basic, flat, skill } from '../../core/scaling';
import type { CharacterKit, KitContext, RotationPolicy, StatModifier, UnitState } from '../../core/types';
import { cannotAct, isDeparted } from '../../core/types';
import { isTeamUnit, maxSpWhileOnField } from '../helpers';
import { CIRCUIT_HOLD } from './archer';
import { autoTargetEnemy, multiHit, randomEnemy, splitHits } from '../runtime';

const NAME = 'Rin Tohsaka';
/** Buff ids */
export const GEM_CRIT = 'rintohsaka.gemMagecraft';
export const ULT_VULN = 'rintohsaka.ultVulnerability';
export const A2_BUFF = 'rintohsaka.elegantConduct';
export const A4_SPD = 'rintohsaka.ladylikePoise';
export const JOINT = 'Freeform Tohsaka Style';
/** self.resources keys */
export const GEMS = 'gemEnergy';
export const SHADOW = 'shadowGem';
/** self.data key: the Joint Follow-Up ATK was used since the end of her last turn. */
const JOINT_USED = 'rintohsakaJointUsed';

const A2 = { maxSp: 2, atk: 1.5, resPen: 0.15 };
const A4 = { spd: 0.2, turns: 3 };
const A6_GEMS = 12;
const E1_GEMS = 30;
const E2 = { own: 0.3, team: 0.3 };
const E6 = { resPen: 0.2, gems: 24 };

/** Hit splits (wiki). */
const ENHANCED_SPLIT = [0.25, 0.25, 0.25, 0.25];
const JOINT_ARCHER_SPLIT = [0.25, 0.25, 0.25, 0.25];
const JOINT_RIN_SPLIT = [0.2, 0.2, 0.2, 0.2, 0.2];

export const gemsOf = (self: UnitState): number => self.resources[GEMS] ?? 0;
export const shadowOf = (self: UnitState): number => self.resources[SHADOW] ?? 0;

function gainGems(ctx: KitContext, n: number): void {
  ctx.self.resources[GEMS] = gemsOf(ctx.self) + n;
}

const isEnhanced = (ctx: KitContext): boolean =>
  gemsOf(ctx.self) >= ctx.param('talent', 'enhanceGems') || ctx.api.sp >= ctx.param('talent', 'enhanceSp') || shadowOf(ctx.self) > 0;

const archerOf = (ctx: KitContext): UnitState | undefined => ctx.api.allies(ctx.self, { includeDeparted: true }).find((u) => u.defId === 'archer');

/**
 * Enhanced Skill as soon as she has it, else Basic ATK: a Skill Point kept for the Enhanced Skill is worth more than her normal Skill.
 * Next to Archer she waits until 3 or fewer Skill Points are left (or no more fit), so that she does not eat the ones he needs.
 */
const rinPolicy: RotationPolicy = {
  chooseAction(ctx) {
    const { sp, maxSp } = ctx.api;
    if (isEnhanced(ctx) && (!archerOf(ctx) || sp <= 3 || sp >= maxSp)) return { slot: 'enhancedSkill' };
    return { slot: 'basic', target: autoTargetEnemy(ctx) };
  },
  wantsUlt: () => true,
};

export const rinTohsaka: CharacterKit = {
  id: 'rintohsaka',
  name: NAME,
  rarity: 5,
  signatureLightCone: 'flickering-stars',
  path: 'erudition',
  element: 'quantum',
  meta: {
    gameVersion: '4.8',
    releasedIn: '4.4',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1508',
      'https://static.nanoka.cc/hsr/4.8/en/character/1508.json',
      'https://honkai-star-rail.fandom.com/wiki/Second_Magic_Experiment',
      'https://honkai-star-rail.fandom.com/wiki/Gem_Magecraft',
      'https://honkai-star-rail.fandom.com/wiki/Freeform_Tohsaka_Style',
    ],
    notes: [
      "Confirmed by lee 2026-12-23: Gem Energy: every Skill Point that really moves counts, whoever does it. Points lost because the bar is full do not. Sparxie's Thrill counts as consumed. Gem Energy has no maximum.",
      "Confirmed by lee 2026-12-23: The Talent's CRIT DMG lands when the Skill Points move, so a Skill that costs Skill Points already has it. Memosprites can get it too.",
      "Confirmed by lee 2026-12-23: The Enhanced Skill's own conversion counts as consuming Skill Points: every point above 2 is worth 3 Gem Energy (2 + 1 from the Talent), and light cones see it.",
      "Confirmed by lee 2026-12-23: Joint Follow-Up ATK: checked after each of Archer's Skill attacks and played before his chain (Circuit Connection) is checked for enough Skill Points. So its 4 Skill Points save a chain that is down to 0 or 1 and make it longer. A teammate's Ultimate cannot save it any more at that point. After his 5th Skill the chain is over anyway, and the 4 Skill Points stay for the team.",
      "Confirmed by lee 2026-12-23: The Joint Follow-Up ATK is one action of Rin with two attacks, Archer first. Each one's damage is his or her own. The 10 Energy and the 4 recovered Skill Points are Rin's. Her half is a teammate's attack for Archer, so it can trigger his own Follow-Up ATK.",
      "Confirmed by lee 2026-12-23: \"Once until Rin's turn ends\": her real turn. E6's extra turn does not reset it.",
      "Confirmed by lee 2026-12-23: \"Actively used 5 times\": the free copy of Cerydra's Coup de Main is not counted as one of the 5, but it can trigger the attack at 3 or fewer Skill Points.",
      "Confirmed by lee 2026-12-23: Cerydra's Coup de Main on the Enhanced Skill: the Skill Points are converted once, before the copy. The copy consumes no Gem Energy, so both attacks repeat with the full amount. That is how 4.4 to 4.7 play it. The 4.8 update notes fix an \"abnormal\" launch of her Enhanced Skill with Coup de Main \"in certain situations\" without saying what changed: check it when somebody has tested it.",
      "Confirmed by lee 2026-12-23: E1: Shadow Gem replaces the Gem Energy cost completely. All of it is gone after that Enhanced Skill, also a rest that was not enough for a hit, and that Skill gives no new Shadow Gem.",
      "Confirmed by lee 2026-12-23: Ultimate: the Skill Point and the +20% DMG taken come before the hits, so they already count. The debuff always lands and can be dispelled; its 3 turns are the enemy's.",
      "Confirmed by lee 2026-12-23: A2: ATK +150% and Quantum RES PEN +15% last the whole battle. The +2 maximum Skill Points add up with Archer's own +2 (9 in total), only while she is on the field. The battle still starts with 3.",
      "Confirmed by lee 2026-12-23: E2's 130% and the DMG bonuses reach every hit that is Skill DMG, memosprites' too. E6's extra turn waits at the back of the action queue.",
      "Confirmed by lee 2026-12-23: Auto-play: Enhanced Skill as soon as she has it, else Basic ATK. She never uses her normal Skill: in test fights a saved Skill Point was worth more in the Enhanced Skill. Ultimate as soon as it is ready.",
      "Confirmed by lee 2026-12-23: Auto-play next to Archer: she uses the Enhanced Skill only at 3 or fewer Skill Points or when no more fit, else Basic ATK, so that she does not eat the Skill Points for his chain (about 5 to 35% more team damage in test fights).",
      "Confirmed by lee 2026-12-23: Technique: only the 10 Gem Energy, no attack.",
      'No rework ("enhanced") kit and no EX Eidolon on nanoka; 4.7 and 4.8 have the same numbers.',
      'Energy (nanoka sp_base): Basic ATK 20, both Skills 30, Ultimate 5, Joint Follow-Up ATK 10 (for her).',
      'Toughness (nanoka show_stance_list / 3, wiki): Basic ATK 10, Skill 20, Enhanced Skill 20 to all + 2 per repeated hit, Ultimate 30 + 20 to the others, Joint Follow-Up ATK 10 per character.',
      "Hit splits (wiki): Enhanced Skill 4 x 25% on everyone, Joint Follow-Up ATK 4 x 25% (Archer) and 5 x 20% (Rin).",
    ],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 1047.816, atk: 698.544, def: 460.845, spd: 102 },
  ultResource: { key: 'energy', label: 'Energy', cost: 160, max: 160 },

  abilities: {
    basic: {
      name: 'Bajiquan',
      text: "Deals Quantum DMG equal to 100% of Rin Tohsaka's ATK to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1) },
    },
    skill: {
      name: 'Jeweled Sword Zelretch',
      text: "Deals Quantum DMG equal to 180% of Rin Tohsaka's ATK to one designated enemy.",
      tags: ['skill'],
      target: 'singleEnemy',
      energy: 30,
      toughness: { main: 20 },
      params: { dmg: skill(1.8) },
    },
    enhancedSkill: {
      name: 'Second Magic Experiment',
      text:
        "Replaces the Skill at 15 Gem Energy or at 7 Skill Points. Costs no Skill Point. Deals Quantum DMG equal to 90% of Rin Tohsaka's ATK to all enemies, then consumes 3 Gem Energy at a time for 90% to one random enemy, " +
        'until less than 3 are left or no enemy is (at most 33 times). When used with more than 2 Skill Points, it consumes them down to 2 and gains 2 Gem Energy for each.',
      tags: ['skill'],
      target: 'allEnemies',
      sp: 0,
      energy: 30,
      toughness: { main: 20, all: 20 },
      params: { dmg: skill(0.9), repeat: skill(0.9), cost: flat(3), keepSp: flat(2), gemsPerSp: flat(2), maxRepeats: flat(33) },
      canUse: isEnhanced,
      run(a) {
        const { api, self } = a;
        // The free copy of a Coup de Main consumes neither Gem Energy nor Shadow Gem: the original does.
        const copy = api.isCopy(self);
        // E1: Shadow Gem pays instead of Gem Energy, and the Skill Points stay.
        const shadow = shadowOf(self);
        if (shadow <= 0) {
          const extra = api.sp - a.param('enhancedSkill', 'keepSp');
          if (extra > 0) {
            api.gainSP(-extra, self);
            gainGems(a, extra * a.param('enhancedSkill', 'gemsPerSp'));
          }
        }
        splitHits(
          api.enemies(self).map((target) => ({ target, multiplier: a.param('enhancedSkill', 'dmg'), toughness: 20, split: ENHANCED_SPLIT })),
          a.hit,
        );
        const cost = a.param('enhancedSkill', 'cost');
        const fuel = shadow > 0 ? shadow : gemsOf(self);
        const repeats = Math.min(a.param('enhancedSkill', 'maxRepeats'), Math.floor(fuel / cost));
        let used = 0;
        for (; used < repeats; used++) {
          const target = randomEnemy(a);
          if (!target) break;
          a.hit(target, a.param('enhancedSkill', 'repeat'), { toughness: 2 });
        }
        if (!copy) {
          if (shadow > 0) self.resources[SHADOW] = 0;
          else {
            gainGems(a, -used * cost);
            if (a.eidolon >= 1 && used * cost >= E1_GEMS) self.resources[SHADOW] = used * cost;
          }
        }
        if (a.traces.a4) ladylikePoise(a);
      },
    },
    ult: {
      name: 'An Gal Ta Ki Gal Šè',
      text:
        "Recovers 1 Skill Point and makes all enemies take 20% more DMG for 3 turns. Deals Quantum DMG equal to 600% of Rin Tohsaka's ATK to one designated enemy and 200% to the others.",
      tags: ['ult'],
      target: 'singleEnemy',
      energy: 5,
      toughness: { main: 30, all: 20 },
      params: { dmg: skill(6), others: skill(2), sp: flat(1), vuln: skill(0.2), turns: flat(3) },
      run(a) {
        const { api, self } = a;
        api.gainSP(a.param('ult', 'sp'), self);
        const foes = api.enemies(self);
        for (const e of foes) {
          api.addBuff(e, { id: ULT_VULN, name: NAME, kind: 'debuff', duration: a.param('ult', 'turns'), modifiers: [{ stat: 'vulnerability', value: a.param('ult', 'vuln') }] }, { source: self });
        }
        a.hit(a.target, a.param('ult', 'dmg'), { toughness: 30 });
        for (const e of foes) if (e !== a.target) a.hit(e, a.param('ult', 'others'), { toughness: 20 });
        gainGems(a, (a.traces.a6 ? A6_GEMS : 0) + (a.eidolon >= 6 ? E6.gems : 0));
        if (a.eidolon >= 6) api.queueExtraTurn(self, { allowUlt: false });
      },
    },
    talent: {
      name: 'Gem Magecraft / Freeform Tohsaka Style',
      text:
        "Gains 20 Gem Energy when entering combat. An ally who consumes or recovers Skill Points gets CRIT DMG +70% for 2 turns, and every point gives Rin 1 Gem Energy. After Archer attacks with his Skill, with 3 or fewer Skill Points left or as the 5th Skill of his Circuit Connection, " +
        'both launch a Joint Follow-Up ATK on all enemies: Quantum DMG equal to 300% of Archer\'s ATK and 300% of Rin\'s ATK. It recovers 4 Skill Points. Once until the end of her turn.',
      tags: ['followUp'],
      target: 'allEnemies',
      energy: 10,
      toughness: { main: 10, all: 10 },
      params: {
        start: flat(20), critDmg: skill(0.7), turns: flat(2), enhanceGems: flat(15), enhanceSp: flat(7),
        joint: skill(3), jointArcher: skill(3), jointSp: flat(4), maxSpLeft: flat(3), uses: flat(5),
      },
    },
    technique: {
      name: 'Conversion Charge',
      text: 'Gains 10 Gem Energy at the start of the next battle.',
      tags: ['technique'],
      target: 'none',
      params: { gems: flat(10) },
    },
  },

  traces: {
    minor: { critDmg: 0.373, atkPct: 0.18, quantumDmgBoost: 0.08 },
    a2: { name: 'Elegant Conduct', text: 'While she is on the field, the maximum number of Skill Points +2. When entering combat ATK +150% and Quantum RES PEN +15%, for Archer too if he is in the team.' },
    a4: { name: 'Ladylike Poise', text: 'When entering combat and after the Enhanced Skill, SPD +20% for 3 turns.' },
    a6: { name: 'Inbound Prosperity', text: 'Her Ultimate gives 12 Gem Energy.' },
  },

  eidolons: {
    1: { name: "Zelretch's Apprentice", text: 'An Enhanced Skill that consumes 30 or more Gem Energy gives as much "Shadow Gem". While she has it, the Skill is enhanced, and that Enhanced Skill consumes all Shadow Gem instead of Gem Energy and leaves the Skill Points alone.' },
    2: { name: 'Dimensional Traveler', text: "Her Skill DMG +30%. While she is on the field, all allies' Skill DMG is 130% of the original DMG." },
    3: { name: 'Holy Grail War: Victory Memorial', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    4: { name: 'Red Devil: Triple Speed', text: "The Talent's CRIT DMG stacks up to 2 times on her." },
    5: { name: "Goddess of Venus's Favor", text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    6: { name: 'Nailed It This Time!', text: 'All-Type RES PEN +20%. Her Ultimate gives 24 Gem Energy and 1 extra turn, in which no Ultimate can be used.' },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const me = (u: UnitState) => u.id === self.id;
    const onField = () => self.alive && !isDeparted(self);
    self.resources[GEMS] = 0;
    self.resources[SHADOW] = 0;
    self.data[JOINT_USED] = false;
    if (ctx.traces.a2) maxSpWhileOnField(ctx, () => A2.maxSp);
    const own: StatModifier[] = [
      ...(ctx.eidolon >= 2 ? [{ stat: 'dmgBoost' as const, value: E2.own, when: { tags: ['skill' as const] } }] : []),
      ...(ctx.eidolon >= 6 ? [{ stat: 'resPen' as const, value: E6.resPen }] : []),
    ];
    if (own.length > 0) api.addAura(self, 'rintohsaka.eidolons', me, own);
    if (ctx.eidolon >= 2) {
      api.addAura(self, 'rintohsaka.e2', (u) => u.side === self.side && isTeamUnit(u) && onField(), [{ stat: 'finalDmgBoost', value: E2.team, when: { tags: ['skill'] } }]);
    }

    ctx.on('battleStart', () => {
      gainGems(ctx, ctx.param('talent', 'start') + (ctx.techniqueUsed ? ctx.param('technique', 'gems') : 0));
      if (ctx.traces.a2) {
        const archer = archerOf(ctx);
        for (const u of archer ? [self, archer] : [self]) {
          api.addBuff(u, { id: A2_BUFF, name: 'Elegant Conduct', kind: 'buff', dispellable: false, modifiers: [{ stat: 'atkPct', value: A2.atk }, { stat: 'quantumResPen', value: A2.resPen }] }, { source: self });
        }
      }
      if (ctx.traces.a4) ladylikePoise(ctx);
    });

    // Talent: every Skill Point that moves.
    ctx.on('spChanged', ({ delta, by }) => {
      if (delta === 0 || !self.alive) return;
      gainGems(ctx, Math.abs(delta));
      if (!by || by.side !== self.side || !isTeamUnit(by)) return;
      api.addBuff(by, {
        id: GEM_CRIT, name: 'Gem Magecraft', kind: 'buff', duration: ctx.param('talent', 'turns'), maxStacks: me(by) && ctx.eidolon >= 4 ? 2 : 1,
        modifiers: [{ stat: 'critDmg', value: ctx.param('talent', 'critDmg') }],
      }, { source: self });
    });

    // Freeform Tohsaka Style.
    ctx.on('turnEnd', ({ unit }) => { if (me(unit)) self.data[JOINT_USED] = false; });
    let skills = 0;
    const newCircuit = ({ unit }: { unit: UnitState }) => { if (unit.defId === 'archer') skills = 0; };
    ctx.on('turnStart', newCircuit);
    ctx.on('extraTurnStart', newCircuit);
    ctx.on('afterAttack', (info) => {
      const archer = info.unit;
      if (archer.defId !== 'archer' || info.slot !== 'skill') return;
      if (!info.copy) skills++;
      if (self.data[JOINT_USED] || !self.alive || cannotAct(self)) return;
      if (api.sp > ctx.param('talent', 'maxSpLeft') && skills < ctx.param('talent', 'uses')) return;
      self.data[JOINT_USED] = true;
      // Its Skill Points come before his chain is checked for enough of them (lee 2026-12-23).
      archer.data[CIRCUIT_HOLD] = true;
      queueJoint(ctx, archer);
    });
  },

  policy: rinPolicy,
};

function ladylikePoise(ctx: KitContext): void {
  ctx.api.addBuff(ctx.self, { id: A4_SPD, name: 'Ladylike Poise', kind: 'buff', duration: A4.turns, modifiers: [{ stat: 'spdPct', value: A4.spd }] }, { source: ctx.self });
}

/** Archer hits first, then Rin (wiki). */
function queueJoint(ctx: KitContext, archer: UnitState): void {
  const { api, self } = ctx;
  const part = (unit: UnitState, multiplier: number, split: number[]) => {
    const label = `${unit.name} ${JOINT}`;
    return {
      unit,
      label,
      run: () => {
        splitHits(api.enemies(self).map((target) => ({ target, multiplier, toughness: 10, split })), (target, m, opts) =>
          api.dealDamage({ source: unit, target, label, slot: 'talent', tags: ['followUp'], element: 'quantum', scaling: 'atk', multiplier: m, ...opts }));
      },
    };
  };
  api.queueFollowUp(self, {
    label: `${NAME} ${JOINT}`,
    tags: ['followUp'],
    run: () => {},
    joint: {
      parts: [part(archer, ctx.param('talent', 'jointArcher'), JOINT_ARCHER_SPLIT), part(self, ctx.param('talent', 'joint'), JOINT_RIN_SPLIT)],
      after: () => {
        api.gainSP(ctx.param('talent', 'jointSp'), self);
        api.gainEnergy(self, 10);
      },
    },
  });
}
