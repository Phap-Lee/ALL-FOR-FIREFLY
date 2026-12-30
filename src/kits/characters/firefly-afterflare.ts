/**
 * Firefly • Afterflare — 5★ Finality, Fire (5.0 BETA, nanoka build 4.8.51). Archetype: Break DPS and Leader of the Path of Finality.
 * Outside Finality Chorus she and her team fill the Finality Energy with Toughness Reduction. During it she fights in the state Finality: Contra-Break, every ally's Break
 * DMG becomes Contra-Break DMG, and Broken enemies have a Contra-Toughness bar that triggers Contra-Break again and again.
 *
 * Shows (docs/ENGINE.md 5zh, docs/kit-format.md 3zh):
 *  - A Leader who does something without the lead too: her Innate Trace works for every Leader, her Finality Skill only for herself.
 *  - Contra-Toughness on every enemy, and Dreamward: an enemy that recovers a smaller Toughness bar.
 *  - An Ultimate paid with a resource of its own (Emberglow) that only one state unlocks.
 *  - Resources that grow with `DamageResult.toughnessReduction`.
 *  - A joint attack with one certain teammate (Trailblazer (Finality)).
 */
import { basic, flat, skill } from '../../core/scaling';
import type { BuffDef, CharacterKit, DamageResult, KitContext, RotationPolicy, UnitState } from '../../core/types';
import { BREAK_UPGRADE_FLAG, isDeparted, WEAKNESS_PROTECTED_FLAG } from '../../core/types';
import { dealContraBreak, finalityState, FINALITY_TRACE, JOINT_CHARGE_FLAG, setFinalityState, SUPER_BREAK_NOTES, TRAILBLAZER_FINALITY } from '../finality';
import { isAttackDamage } from '../helpers';
import { autoTargetEnemy, oncePerTurn, openingToughness, randomEnemy } from '../runtime';

const NAME = 'Firefly • Afterflare';
export const EMBERGLOW = 'emberglow';
/** Buff ids */
export const DREAMWARD = 'firefly-afterflare.dreamward';
export const BREAK_UPGRADE = 'firefly-afterflare.breakUpgrade';
/** self.data keys: Starwish, Emberglow from the Talent in this action, Finality Energy from E1 in this Finality Chorus. */
export const STARWISH = 'ffaStarwish';
const TALENT_GAINED = 'ffaTalentGained';
const E1_GAINED = 'ffaE1Gained';

const num = (u: UnitState, key: string): number => Number(u.data[key] ?? 0);
const inState = (u: UnitState): boolean => finalityState(u) === 'contraBreak';
export const isProtected = (u: UnitState): boolean => u.buffs.some((b) => b.def.flags?.includes(WEAKNESS_PROTECTED_FLAG));

/** What an attack's hits have in Toughness Reduction, one number per hit. */
const reductions = (hits: readonly DamageResult[]): { target: UnitState; amount: number }[] =>
  hits.filter((h) => isAttackDamage(h.request) && !h.request.notAnAttack && h.toughnessReduction).map((h) => ({ target: h.request.target, amount: h.toughnessReduction! }));

const highestHpEnemy = (ctx: KitContext): UnitState | undefined =>
  ctx.api.enemies(ctx.self).reduce<UnitState | undefined>((best, e) => (!best || e.hp > best.hp ? e : best), undefined);

/** One attack: `all` to every enemy, `then` in between (E2), after that `count` single hits on whoever `pick` names at that moment. */
function barrage(ctx: KitContext, slot: 'skill' | 'enhancedSkill' | 'ult', toughness: number, pick: () => UnitState | undefined, then?: () => void): void {
  const { api, self } = ctx;
  const label = `${NAME} ${fireflyAfterflare.abilities[slot]!.name}`;
  for (const t of api.enemies(self)) if (t.alive) dealContraBreak(ctx, t, ctx.param(slot, 'all'), { label, slot, toughness });
  then?.();
  for (let i = 0; i < ctx.param(slot, 'count'); i++) {
    const t = pick();
    if (!t) return;
    dealContraBreak(ctx, t, ctx.param(slot, 'single'), { label, slot, toughness: ctx.param(slot, 'singleToughness') });
  }
}

/** Emberglow only exists for her Ultimate, and nothing gives any while she uses it. */
function gainEmberglow(ctx: KitContext, amount: number): void {
  if (amount > 0 && inState(ctx.self) && !ctx.self.data['ffaInUlt']) ctx.api.gainResource(ctx.self, EMBERGLOW, amount);
}

/** Talent: 2 Starwish = the Joint Follow-Up ATK. Without the Trailblazer on the field there is nobody to join, so the Starwish stays. */
function useStarwish(ctx: KitContext): void {
  const { api, self } = ctx;
  const cost = ctx.param('talent', 'starwish');
  while (inState(self) && num(self, STARWISH) >= cost) {
    const trailblazer = api.allies(self).find((u) => u.defId === TRAILBLAZER_FINALITY);
    if (!trailblazer) return;
    const part = (unit: UnitState, element: 'fire' | 'wind', key: string) => {
      const label = `${unit.name} A Vow That Never Fades`;
      return {
        unit, label,
        run: () => {
          for (const t of api.enemies(self)) if (t.alive) dealContraBreak(ctx, t, ctx.param('talent', key), { source: unit, element, label, slot: 'talent', tags: ['jointFollowUp'], toughness: 20 });
        },
      };
    };
    const queued = api.queueFollowUp(self, {
      label: `${NAME} A Vow That Never Fades`, tags: ['followUp'], run: () => {},
      joint: { parts: [part(self, 'fire', 'joint'), part(trailblazer, 'wind', 'jointTrailblazer')] },
      // An Ultimate inserted into E2's extra turn: the joint attack comes before her Enhanced Skill (lee 2026-12-25).
    }, { beforeExtraTurnsOf: self });
    if (!queued) return;
    self.data[STARWISH] = num(self, STARWISH) - cost;
  }
}

/** Skill whenever there is a Skill Point, the Enhanced Skill during Finality Chorus. Ultimate and Finality Skill as soon as they are ready. */
const fireflyPolicy: RotationPolicy = {
  chooseAction(ctx) {
    const target = autoTargetEnemy(ctx);
    if (inState(ctx.self)) return { slot: 'enhancedSkill', target };
    return { slot: ctx.api.sp > 0 ? 'skill' : 'basic', target };
  },
  wantsUlt: () => true,
};

export const fireflyAfterflare: CharacterKit = {
  id: 'firefly-afterflare',
  name: NAME,
  rarity: 5,
  signatureLightCone: 'thus-does-life-shine',
  path: 'finality',
  element: 'fire',
  finality: { countdownSpd: 70 },
  attackTechnique: true,
  meta: {
    gameVersion: '5.0 beta (4.8.51)',
    releasedIn: '5.0',
    status: 'beta',
    sources: [
      'https://hsr.nanoka.cc/character/1601',
      'https://static.nanoka.cc/hsr/4.8.51/en/character/1601.json',
    ],
    guesses: [
      'Emberglow and Finality Energy count the Toughness Reduction of an attack in full when the enemy has no matching Weakness. For Super Break DMG it would be 0. No test yet (lee 2026-12-25: to be checked).',
      'E2: the fixed Toughness Reduction comes right after the Ultimate\'s hit on all enemies and before the single hits. It gives no Finality Energy. To be checked with a clip.',
    ],
    notes: [
      ...SUPER_BREAK_NOTES,
      'Confirmed by lee 2026-12-30: The Dahlia\'s A6: applying Contra-Toughness at the start of Finality Chorus counts as adding a Weakness, so Firefly • Afterflare gets SPD +30% for 2 turns. From a leak with a screenshot (Ty Leaks, Hamz, 2026-12-30); nanoka 4.8.52 does not mention it.',
      'Confirmed by lee 2026-12-30: The Dahlia\'s A6: enemies that arrive later in the same Finality Chorus get Contra-Toughness too, but do not give or renew the SPD buff.',
      'Confirmed by lee 2026-12-30: The Dahlia\'s A6: the SPD buff only comes when Firefly • Afterflare is the Finality Leader herself, although she applies Contra-Toughness under another Leader too.',
      'Confirmed by lee 2026-12-30: The Dahlia\'s A6: the SPD buff comes before the 100% advance of her own A6, so the turn she gets at once uses up 1 of its 2 turns. It stays when Finality Chorus ends, and a new Finality Chorus sets it back to 2 turns instead of adding a second one.',
      'Confirmed by lee 2026-12-30: The Dahlia\'s A6: the SPD buff comes even if The Dahlia is defeated, like for every other added Weakness in the simulator, and it does not come if no enemy is on the field when Finality Chorus starts.',
      'Confirmed by lee 2026-12-26: E6: converted Super Break DMG of her attack counts for the 20% True DMG, also when it lands after the attack\'s last hit.',
      'BETA: numbers from nanoka build 4.8.51 (2026-12-25), they can change until release. Build 4.8.52 (read 2026-12-30) has the same numbers and only small text edits. The damage formulas come from a leak lee found (SeeleLeaks).',
      'She has no Energy. Her Ultimate costs 100 Emberglow.',
      'Toughness (nanoka): Basic 10, Skill 20 to all and 5 per single hit, Ultimate 30 to all and 5 per single hit.',
      'A4 and the "Weakness Protected" parts do nothing in the simulator yet: none of its enemies can lock their Toughness.',
      'E4: Crowd Control immunity does nothing here, enemies use no Crowd Control.',
      'Dreamward is also removed when the enemy changes phases. Enemies here have one phase.',
      'Confirmed by lee 2026-12-25: +100% Finality Energy rate doubles the 20 per 10 Toughness Reduction. At SPD 70 Finality Chorus lasts 143 AV.',
      'Confirmed by lee 2026-12-25: only the Leader\'s own Finality Energy rule works. With the Trailblazer in the lead, Toughness Reduction gives none and her +100% rate is off.',
      'Confirmed by lee 2026-12-25: Final Amplification (E6) is a multiplier of its own.',
      'Confirmed by lee 2026-12-25: Dreamward makes the bar that the enemy recovers 50% smaller, 70% with E6. Damage formulas keep the full Max Toughness.',
      'Confirmed by lee 2026-12-25: "Weakness Protected" = the Toughness is locked. A4 multiplies the ability multiplier of all allies by 2.5.',
      'Confirmed by lee 2026-12-25: E1\'s +50% is only for the Contra-Break that a full Contra-Toughness bar triggers.',
      'Confirmed by lee 2026-12-25: "The attack\'s Toughness Reduction" (Finality Energy and Emberglow) = the number the Contra-Break formula uses: with Weakness Break Efficiency, summed over every enemy and every hit, however little Toughness is left. Also from Broken and Weakness Protected enemies.',
      'Confirmed by lee 2026-12-25: Emberglow counts Toughness in the same units as the kit texts (Basic ATK 10, Skill 20). So the Enhanced Skill on one enemy (45) gives 3.6.',
      'Confirmed by lee 2026-12-25: The maximum of 20 Emberglow per action is only for the 8% rule, not for A2. Every ally action counts for itself, a Follow-Up ATK too.',
      'Confirmed by lee 2026-12-25: Emberglow starts at 0, has a maximum of 100 and stays after Finality Chorus. Energy effects (Energy Regeneration Rate, Tingyun) do not touch it.',
      'Confirmed by lee 2026-12-25: As the Leader she also gains Finality Energy during Finality Chorus, at the normal rate: only the +100% is limited to "outside". Trailblazer (Finality)\'s rule says "outside" for all of it, hers does not.',
      'Confirmed by lee 2026-12-25: The +100% doubles everything from her Finality Energy rule, whoever attacks. Fixed amounts (E1) stay the same.',
      'Confirmed by lee 2026-12-25: When somebody else is the Leader she still enters her state, upgrades the team\'s Break DMG and applies Contra-Toughness. The +30% Break Effect and Dreamward only come from her own Finality Skill.',
      'Confirmed by lee 2026-12-25: Contra-Toughness is gone when Finality Chorus ends, with what was in it. Enemies that arrive later get it too.',
      'Confirmed by lee 2026-12-25: Dreamward: enemies that were Broken before Finality Chorus only enter it when Contra-Break triggers on them. It is a debuff, cannot be resisted, and does not stack.',
      'Confirmed by lee 2026-12-25: The Break of Fugue\'s second Toughness bar counts like any other Break: Contra-Break DMG, Emberglow, Dreamward. While that bar is there, hits fill Contra-Toughness too.',
      'Confirmed by lee 2026-12-25: "Break DMG dealt by all allies" includes memosprites. Break DoTs stay normal DoTs.',
      'Confirmed by lee 2026-12-25: The Enhanced Skill costs no Skill Point and recovers none (nanoka lists neither).',
      'Confirmed by lee 2026-12-25: Hits on "the enemy with the highest current HP" choose again before every hit. If all are the same, the first in line.',
      'Confirmed by lee 2026-12-25: Starwish: also gained outside Finality Chorus and kept without a maximum. With 2 of them at the start of her state the joint attack comes at once.',
      'Confirmed by lee 2026-12-25: The joint attack needs Trailblazer (Finality) in the team and on the field. Without them her own Starwish does nothing.',
      'Confirmed by lee 2026-12-25: Joint attack: Firefly hits first, then the Trailblazer, each with 20 Toughness to all (nanoka lists 20 once). The Trailblazer\'s part is Contra-Break DMG whatever their state is.',
      'Confirmed by lee 2026-12-25: Joint attack: one action of Firefly. The Trailblazer gets no Charge for it, but their part is an attack: it gives a Weakness, and their A4 counts it.',
      'Confirmed by lee 2026-12-25: A6 comes after the SPD bonus of the state. It counts as her own Action Advance.',
      'Confirmed by lee 2026-12-25: Technique: 20% Contra-Break DMG with Toughness 10. When a teammate starts the fight it deals the same DMG but takes no Toughness, like other attack Techniques.',
      'Confirmed by lee 2026-12-25: E1: 50 after the Enhanced Skill (extra turns too), the Ultimate and the joint attack, not after the Finality Skill itself. This part does not need her to be the Leader. The 800 start again with every Finality Chorus.',
      'Confirmed by lee 2026-12-25: E2: the fixed Toughness Reduction ignores Weaknesses and Weakness Break Efficiency, is a part of the original Max Toughness, and also fills Contra-Toughness.',
      'Confirmed by lee 2026-12-25: E2: the extra turn is only for the Enhanced Skill, also for Contra-Break and Weakness Protected. An Ultimate that is ready goes first, then a joint attack it launches, then the extra turn. It does not reset the limit of 1 per turn.',
      'Confirmed by lee 2026-12-25: E4: the DMG taken and RES PEN parts only work while she is in her state, for all allies.',
      'Confirmed by lee 2026-12-25: E6: the 25% counts for everything she deals as Contra-Break DMG. Full Contra-Toughness bars belong to the Leader, so they only count (for the 25% and the True DMG) when she is it. Of the joint attack only her half counts.',
      'Confirmed by lee 2026-12-25: Hit split: the beta names none for the hits on all enemies, so they are one hit per enemy.',
      'Confirmed by lee 2026-12-25: Auto-play: Skill whenever there is a Skill Point, else Basic ATK. Enhanced Skill in her state. Ultimate and Finality Skill as soon as they are ready.',
    ],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 1009.008, atk: 523.908, def: 630.63, spd: 105 },
  ultResource: { key: EMBERGLOW, label: 'Emberglow', cost: 100, max: 100, start: 0 },

  abilities: {
    basic: {
      name: 'A Cloudburst of Blades',
      text: 'Deals 100% Fire Contra-Break DMG to one enemy.',
      tags: ['basic', 'contraTime', 'contraBreak'],
      target: 'singleEnemy',
      energy: 0,
      toughness: { main: 10 },
      params: { contraBreak: basic(1) },
      canUse: (ctx) => !inState(ctx.self),
      run(a) {
        dealContraBreak(a, a.target, a.param('basic', 'contraBreak'), { label: `${NAME} A Cloudburst of Blades`, slot: 'basic', toughness: 10 });
      },
    },
    skill: {
      name: 'Galaxy Lit at Fingertips',
      text: 'Deals 50% Fire Contra-Break DMG to all enemies, then 5 hits of 50% Fire Contra-Break DMG on random enemies, each with 5 Toughness.',
      tags: ['skill', 'contraTime', 'contraBreak'],
      target: 'allEnemies',
      energy: 0,
      toughness: { main: 20, all: 20 },
      params: { all: skill(0.5), single: skill(0.5), count: flat(5), singleToughness: flat(5) },
      canUse: (ctx) => !inState(ctx.self),
      run: (a) => barrage(a, 'skill', 20, () => randomEnemy(a)),
    },
    enhancedSkill: {
      name: 'Until I Become Light',
      text: 'Finality: Contra-Break. Deals 160% Fire Contra-Break DMG to all enemies, then 5 hits of 160% Fire Contra-Break DMG on the enemy with the highest current HP, each with 5 Toughness.',
      tags: ['skill', 'contraTime', 'contraBreak'],
      target: 'allEnemies',
      energy: 0,
      sp: 0,
      toughness: { main: 20, all: 20 },
      params: { all: skill(1.6), single: skill(1.6), count: flat(5), singleToughness: flat(5) },
      canUse: (ctx) => inState(ctx.self),
      run: (a) => barrage(a, 'enhancedSkill', 20, () => highestHpEnemy(a)),
    },
    ult: {
      name: 'Brave Souls, Soar With Me',
      text: 'Finality: Contra-Break. Deals 320% Fire Contra-Break DMG to all enemies, then 6 hits of 160% Fire Contra-Break DMG on the enemy with the highest current HP, each with 5 Toughness.',
      tags: ['ult', 'contraTime', 'contraBreak'],
      target: 'allEnemies',
      energy: 0,
      toughness: { main: 30, all: 30 },
      // nanoka: these grow like a Skill (50% at Lv1), not like most Ultimates.
      params: { all: skill(3.2), single: skill(1.6), count: flat(6), singleToughness: flat(5) },
      canUse: (ctx) => inState(ctx.self),
      run(a) {
        const { api, self } = a;
        const fixed = () => {
          for (const t of api.enemies(self)) api.reduceToughness(self, t, Math.min(300, Math.max(10, 0.2 * t.maxToughness)), { fixed: true });
        };
        barrage(a, 'ult', 30, () => highestHpEnemy(a), a.eidolon >= 2 ? fixed : undefined);
      },
    },
    talent: {
      name: 'Even Flame Fears This Ardor',
      text:
        'In Finality: Contra-Break her Skill is enhanced, she cannot use her Basic ATK, SPD +60 and CRIT Rate +20%, and she gains Emberglow equal to 8% of the Toughness Reduction of allies\' attacks, up to 20 per action. ' +
        'None during her Ultimate. A Vow That Never Fades: she or Trailblazer (Finality) using their Ultimate gives 1 Starwish. In Finality: Contra-Break, 2 Starwish launch a Joint Follow-Up ATK on all enemies: ' +
        '350% Fire Contra-Break DMG of Firefly and 250% Wind Contra-Break DMG of the Trailblazer.',
      tags: ['followUp', 'contraTime', 'contraBreak'],
      target: 'none',
      params: { spd: skill(60), critRate: skill(0.2), emberglow: flat(0.08), maxPerAction: flat(20), starwish: flat(2), joint: skill(3.5), jointTrailblazer: skill(2.5) },
    },
    finalitySkill: {
      name: 'Glow Across Dusk and Dawn',
      text:
        'Activates Finality Chorus. During it, all allies\' Break Effect +30% and all enemies have endless Contra-Toughness. Enemies that are Weakness Broken or trigger Contra-Break enter Dreamward: they recover 50% less Max Toughness, ' +
        'SPD -20%. As the Leader: every 10 Toughness Reduction of allies\' attacks gives 20 Finality Energy, +100% outside Finality Chorus. Max 1000. The countdown has 70 base SPD.',
      tags: [],
      target: 'none',
      energy: 0,
      params: { breakEffect: skill(0.3), maxToughness: flat(0.5), spd: flat(0.2), per: flat(10), finalityEnergy: flat(20), rate: flat(1) },
    },
    technique: {
      name: 'Night Drapes Her Cool on Me',
      text: 'Entering battle in the "Revive" state deals 20% Fire Contra-Break DMG to all enemies at the start of each wave.',
      tags: ['technique'],
      target: 'allEnemies',
      params: { contraBreak: flat(0.2) },
    },
  },

  traces: {
    minor: { critRate: 0.187, breakEffect: 0.24, spdFlat: 5 },
    a2: { name: 'Selfhood Silhouette', text: 'In Finality: Contra-Break, whenever an ally Breaks an enemy or triggers Contra-Break: 1 Emberglow, and 4 more if the enemy is Elite or higher.' },
    a4: { name: 'Gossamer Dream', text: 'Contra-Break DMG multipliers of allies are 250% as high against Weakness Protected enemies, and the Talent gives 100% more Emberglow from them.' },
    a6: { name: 'Limpid Heart', text: 'Entering Finality: Contra-Break advances her action by 100%.' },
  },

  eidolons: {
    1: {
      name: 'Wings Wet and Heavy',
      text: 'As the Finality Leader, a fixed 300 Finality Energy at the start of the battle. During Finality Chorus a fixed 50 after each of her actions, up to 800. Contra-Breaks triggered by her Contra-Toughness have a 50% higher multiplier.',
    },
    2: {
      name: 'Tremor in a Stilled Cocoon',
      text:
        'The Ultimate also reduces a fixed 20% of the original Max Toughness of all enemies (10 to 300). When her Enhanced Skill Breaks an enemy, triggers Contra-Break or hits a Weakness Protected enemy, 1 extra turn in which her Ultimate can be used. Once per turn.',
    },
    3: { name: 'Flare across a Forsaken Land', text: 'Skill +2, Talent +2, Finality Skill +1.', levelBoosts: { skill: 2, talent: 2, finalitySkill: 1 } },
    4: { name: 'Blaze through a Bygone Dream', text: 'In Finality: Contra-Break: immune to Crowd Control, all allies take 10% less DMG and have 10% more All-Type RES PEN.' },
    5: { name: 'Eclosion at a Kindled Dawn', text: 'Ultimate +2, Basic ATK +1, Finality Skill +1.', levelBoosts: { ult: 2, basic: 1, finalitySkill: 1 } },
    6: {
      name: 'The Fervent Wish, Once More',
      text:
        'While she is on the field, enemies recover 20% less Max Toughness. In Finality: Contra-Break her Contra-Time DMG has 25% Final Amplification, and after her attack every enemy hit takes True DMG equal to 20% of the Contra-Break DMG she dealt to it in this attack.',
    },
  },

  setup(ctx) {
    const { api, self } = ctx;
    self.data[FINALITY_TRACE] = true;
    const me = (u: UnitState) => u.id === self.id;
    const ally = (u: UnitState) => u.side === self.side;
    const foe = (u: UnitState) => u.side !== self.side;
    const leads = () => api.finalityLeader === self;
    const onField = () => self.alive && !isDeparted(self);
    const whileIn = (value: number | (() => number)) => () => (inState(self) ? (typeof value === 'number' ? value : value()) : 0);

    // Innate Trace: the state, the team's Break DMG and Contra-Toughness, for as long as Finality Chorus lasts, whoever leads it.
    const upgrade: BuffDef = { id: BREAK_UPGRADE, name: "Finality's Chronocosm: Noctilucence", kind: 'neutral', dispellable: false, flags: [BREAK_UPGRADE_FLAG] };
    const reach = (u: UnitState, atStart = false) => {
      if (ally(u)) api.addBuff(u, upgrade, { source: self });
      // At the start of her own Finality Chorus (as the Leader, lee 2026-12-30) it counts as adding a Weakness: The Dahlia's A6 gives her SPD +30%.
      else api.setContraToughness(u, { stacks: Infinity, sourceId: self.id, countsAsWeakness: atStart && leads(), ...(ctx.eidolon >= 1 ? { multiplierBonus: 0.5 } : {}) });
    };
    const everyone = () => [...api.allies(self, { includeDeparted: true }), ...api.enemies(self)];
    ctx.on('finalityChorusStart', () => {
      self.data[E1_GAINED] = 0;
      for (const u of everyone()) reach(u, true);
      setFinalityState(ctx, 'contraBreak');
      if (ctx.traces.a6) api.advanceAction(self, 1, self);
      useStarwish(ctx);
    });
    ctx.on('unitSpawned', ({ unit }) => { if (api.finalityChorus) reach(unit); });
    ctx.on('memospriteSummoned', ({ unit }) => { if (api.finalityChorus && ally(unit)) reach(unit); });
    ctx.on('finalityChorusEnd', () => {
      setFinalityState(ctx, undefined);
      for (const u of everyone()) {
        api.removeBuff(u, BREAK_UPGRADE);
        api.removeBuff(u, DREAMWARD);
        if (foe(u)) api.setContraToughness(u, undefined);
      }
    });
    api.addAura(self, 'firefly-afterflare.innate', ally, [{ stat: 'contraBreakBase', value: () => (onField() ? 0.15 : 0) }]);

    // Talent: the state.
    api.addAura(self, 'firefly-afterflare.talent', me, [
      { stat: 'spdFlat', value: whileIn(() => ctx.param('talent', 'spd')) },
      { stat: 'critRate', value: whileIn(() => ctx.param('talent', 'critRate')) },
    ]);
    ctx.on('beforeAction', ({ unit, slot }) => {
      if (!ally(unit)) return;
      self.data[TALENT_GAINED] = 0;
      if (me(unit) && slot === 'ult') self.data['ffaInUlt'] = true;
    });

    // Finality Skill: what lasts for the whole Finality Chorus, and the Leader's Finality Energy rule.
    const chorus = () => api.finalityChorus && leads();
    api.addAura(self, 'firefly-afterflare.chorus', ally, [{ stat: 'breakEffect', value: () => (chorus() ? ctx.param('finalitySkill', 'breakEffect') : 0) }]);
    api.addAura(self, 'firefly-afterflare.rate', me, [{ stat: 'finalityEnergyRate', value: () => (leads() && !api.finalityChorus ? ctx.param('finalitySkill', 'rate') : 0) }]);
    const dreamward = (enemy: UnitState) => {
      if (!chorus() || !foe(enemy) || !enemy.alive) return;
      api.addBuff(enemy, {
        id: DREAMWARD, name: 'Dreamward', kind: 'debuff', dispellable: false,
        modifiers: [{ stat: 'recoveredToughness', value: -ctx.param('finalitySkill', 'maxToughness') }, { stat: 'spdPct', value: -ctx.param('finalitySkill', 'spd') }],
      }, { source: self });
    };
    ctx.on('afterAttack', ({ unit, hits }) => {
      if (!ally(unit)) return;
      const all = reductions(hits);
      const total = all.reduce((sum, r) => sum + r.amount, 0);
      if (leads() && total > 0) api.gainFinalityEnergy(self, (total / ctx.param('finalitySkill', 'per')) * ctx.param('finalitySkill', 'finalityEnergy'));
      if (!inState(self)) return;
      const weighted = all.reduce((sum, r) => sum + r.amount * (ctx.traces.a4 && isProtected(r.target) ? 2 : 1), 0);
      const gain = Math.min(ctx.param('talent', 'maxPerAction') - num(self, TALENT_GAINED), ctx.param('talent', 'emberglow') * weighted);
      if (self.data['ffaInUlt'] || gain <= 0) return;
      self.data[TALENT_GAINED] = num(self, TALENT_GAINED) + gain;
      gainEmberglow(ctx, gain);
    });

    // E2: once per turn, by the Enhanced Skill.
    let enhanced = false;
    const extraTurnReady = oncePerTurn(ctx, 'ffaE2');
    const tryExtraTurn = () => {
      if (ctx.eidolon >= 2 && enhanced && extraTurnReady()) api.queueExtraTurn(self, { label: `${NAME} Tremor in a Stilled Cocoon`, ultFirst: true });
    };
    ctx.on('beforeAction', ({ unit, slot }) => { if (me(unit)) enhanced = slot === 'enhancedSkill'; });
    ctx.on('afterHit', ({ result }) => { if (me(result.request.source) && isProtected(result.request.target)) tryExtraTurn(); });

    // An enemy is Broken, or its Contra-Toughness is full.
    const onBreak = (enemy: UnitState, by: UnitState) => {
      dreamward(enemy);
      if (!ally(by) || !foe(enemy)) return;
      if (ctx.traces.a2) gainEmberglow(ctx, enemy.rank === 'elite' || enemy.rank === 'boss' ? 5 : 1);
      if (me(by)) tryExtraTurn();
    };
    ctx.on('weaknessBreak', ({ target, breaker }) => onBreak(target, breaker));
    ctx.on('contraBreak', ({ target, by }) => onBreak(target, by));

    if (ctx.traces.a4) {
      ctx.on('beforeHit', ({ req }) => {
        if (ally(req.source) && req.tags.includes('contraBreak') && req.contraBase !== 'maxToughness' && isProtected(req.target)) req.multiplier *= 2.5;
      });
    }

    // Talent: Starwish. E1: Finality Energy after her actions.
    ctx.on('afterAction', ({ unit, slot, notAnAction }) => {
      if (me(unit)) {
        enhanced = false;
        self.data['ffaInUlt'] = false;
        if (ctx.eidolon >= 1 && !notAnAction && api.finalityChorus && num(self, E1_GAINED) < 800) {
          self.data[E1_GAINED] = num(self, E1_GAINED) + 50;
          api.gainFinalityEnergy(self, 50, { fixed: true });
        }
      }
      if (slot === 'ult' && (me(unit) || (ally(unit) && unit.defId === TRAILBLAZER_FINALITY))) {
        const doubled = api.allies(self, { includeDeparted: true }).some((u) => u.buffs.some((b) => b.def.flags?.includes(JOINT_CHARGE_FLAG)));
        self.data[STARWISH] = num(self, STARWISH) + (doubled ? 2 : 1);
        useStarwish(ctx);
      }
    });

    if (ctx.eidolon >= 4) {
      api.addAura(self, 'firefly-afterflare.e4', ally, [{ stat: 'dmgReduction', value: whileIn(0.1) }, { stat: 'resPen', value: whileIn(0.1) }]);
    }
    if (ctx.eidolon >= 6) {
      api.addAura(self, 'firefly-afterflare.e6', foe, [{ stat: 'recoveredToughness', value: () => (onField() ? -0.2 : 0) }]);
      api.addAura(self, 'firefly-afterflare.e6amp', me, [{ stat: 'finalAmplification', value: whileIn(0.25), when: { tags: ['contraTime'] } }]);
      const dealt = new Map<UnitState, number>();
      /** The enemies of her last attack, once their True DMG is dealt. Converted Super Break DMG can still come after that, so it gets its 20% at once. */
      const paid = new Set<UnitState>();
      const trueDmg = (target: UnitState, total: number) => {
        if (!target.alive) return;
        api.dealDamage({ source: self, target, label: `${NAME} The Fervent Wish, Once More (True DMG)`, tags: ['trueDmg'], element: 'fire', scaling: 'atk', multiplier: 0, fixedDamage: 0.2 * total });
      };
      ctx.on('beforeAction', () => { dealt.clear(); paid.clear(); });
      ctx.on('damageDealt', ({ result: { request: r, damage } }) => {
        if (!me(r.source) || !r.tags.includes('contraBreak')) return;
        if (r.tags.includes('superBreak') && paid.has(r.target)) trueDmg(r.target, damage);
        else dealt.set(r.target, (dealt.get(r.target) ?? 0) + damage);
      });
      ctx.on('afterAttack', ({ unit, targets }) => {
        const totals = new Map(dealt);
        dealt.clear();
        if (!me(unit) || !inState(self)) return;
        for (const target of targets) {
          const total = totals.get(target);
          if (total) trueDmg(target, total);
          paid.add(target);
        }
      });
    }

    ctx.on('battleStart', () => {
      if (ctx.eidolon >= 1 && leads()) api.gainFinalityEnergy(self, 300, { fixed: true });
    });
    ctx.on('waveStart', () => {
      if (!ctx.techniqueUsed) return;
      const label = `${NAME} Night Drapes Her Cool on Me`;
      for (const t of api.enemies(self)) {
        dealContraBreak(ctx, t, ctx.param('technique', 'contraBreak'), { label, slot: 'technique', tags: ['technique'], toughness: 10, reduceToughness: openingToughness(ctx, 10) > 0 });
      }
    });
  },

  policy: fireflyPolicy,
};
