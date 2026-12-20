/**
 * Topaz & Numby — 5★ The Hunt, Fire. Archetype: Follow-Up ATK carry with a summon. 1.4.
 *
 * Shows: a Skill whose damage counts as BOTH Skill DMG and a Follow-Up ATK (tags ['skill', 'followUp'])
 * and a Basic ATK that also counts as one (A2), a summon (Numby, 80 SPD) that is pushed forward by
 * the team's Follow-Up ATKs on the "Proof of Debt" enemy (not during its own turn, wiki note), a
 * debuff that only one enemy can hold and that moves to a random enemy when nobody has it,
 * per-hit CRIT DMG read off a debuff on the TARGET (E1 Debtor, through beforeHit), and an
 * Ultimate state with a number of uses (Windfall Bonanza!).
 */
import { basic, flat, skill } from '../../core/scaling';
import type { AbilityContext, BuffDef, CharacterKit, KitContext, StatModifier, UnitState } from '../../core/types';
import { autoTargetEnemy, randomEnemy } from '../runtime';

const POD = 'topaz.proofOfDebt';
const WINDFALL = 'topaz.windfall';
const DEBTOR = 'topaz.debtor';

/** Hit splits (wiki): 7 equal hits; in Windfall Bonanza! 8 hits, 10% x 7 + 30%. */
const SPLIT = {
  normal: [1, 1, 1, 1, 1, 1, 1].map((x) => x / 7),
  windfall: [0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.3],
};

function numby(ctx: KitContext): UnitState | undefined {
  const id = ctx.self.data.numbyId;
  return typeof id === 'string' ? ctx.api.unit(id) : undefined;
}

/** The enemy that holds Proof of Debt (only one at a time). */
function debtor(ctx: KitContext): UnitState | undefined {
  return ctx.api.enemies(ctx.self).find((e) => e.buffs.some((b) => b.def.id === POD && b.sourceId === ctx.self.id));
}

/** Proof of Debt: Follow-Up ATK DMG taken +50%. Cannot be removed. */
function applyProof(ctx: KitContext, target: UnitState): void {
  const { api, self } = ctx;
  for (const e of api.enemies(self)) if (e.id !== target.id && e.buffs.some((b) => b.def.id === POD && b.sourceId === self.id)) api.removeBuff(e, POD);
  if (api.getBuff(target, POD)) return;
  const def: BuffDef = {
    id: POD, name: 'Proof of Debt', kind: 'debuff', dispellable: false,
    modifiers: [{ stat: 'vulnerability', value: ctx.param('skill', 'vuln'), when: { tags: ['followUp'] } }],
  };
  api.addBuff(target, def, { source: self });
}

/** "If no enemy has Proof of Debt when an ally's turn starts or an ally acts, a random enemy gets it." */
function ensureProof(ctx: KitContext): UnitState | undefined {
  const has = debtor(ctx);
  if (has) return has;
  const t = randomEnemy(ctx);
  if (t) applyProof(ctx, t);
  return t;
}

const windfall = (ctx: KitContext) => ctx.api.getBuff(ctx.self, WINDFALL);

/**
 * One Numby attack on the Proof of Debt enemy: the Skill or Numby's own turn. In Windfall Bonanza!
 * both are dealt in 8 hits, but only Numby's own turns (`boosted`) get the +150% multiplier and
 * CRIT DMG +25% (lee 2026-12-17). E6: Fire RES PEN +10% for Numby's attacks.
 */
function numbyAttack(ctx: KitContext, target: UnitState, mult: number, tags: ('skill' | 'talent' | 'followUp')[], slot: 'skill' | 'talent', label: string, boosted: boolean): void {
  const { api, self } = ctx;
  const wf = windfall(ctx);
  const boost = !!wf && boosted;
  const extra: StatModifier[] = [];
  if (boost) extra.push({ stat: 'critDmg', value: ctx.param('ult', 'cd') });
  if (ctx.eidolon >= 6) extra.push({ stat: 'fireResPen', value: 0.1 });
  const total = mult + (boost ? ctx.param('ult', 'mult') : 0);
  for (const part of wf ? SPLIT.windfall : SPLIT.normal) {
    if (!target.alive) break;
    api.dealDamage({
      source: self, target, label, slot, tags, element: 'fire', scaling: 'atk',
      multiplier: total * part, toughness: 20 * part, extraModifiers: extra, bySummon: true,
    });
  }
  // Technique: 60 Energy after Numby's first attack of the battle.
  if (ctx.techniqueUsed && !self.data.topazTechDone) {
    self.data.topazTechDone = true;
    api.gainEnergy(self, ctx.param('technique', 'energy'));
  }
}

export const topaz: CharacterKit = {
  id: 'topaz',
  name: 'Topaz & Numby',
  rarity: 5,
  signatureLightCone: 'worrisome-blissful',
  path: 'hunt',
  element: 'fire',
  meta: {
    gameVersion: '4.7',
    releasedIn: '1.4',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1112',
      'https://static.nanoka.cc/hsr/4.7/en/character/1112.json',
      'https://honkai-star-rail.fandom.com/wiki/Topaz_%26_Numby',
    ],
    notes: [
      'No rework and no EX Eidolon (nanoka 4.7 live = 4.7.55 beta).',
      'Wiki: the Skill counts as both Skill DMG and Follow-Up ATK DMG; with A2 the Basic ATK also counts as a Follow-Up ATK.',
      'Numby is a summon on the timeline (80 SPD). Its attacks are logged under Topaz as "Topaz & Numby Trotter Market!? (Follow-up)" and count as her damage.',
      'Wiki: attacks queued between Numby\'s turn and the next unit\'s turn count as Numby\'s turn, so they cannot Advance Numby.',
      'Hit splits (wiki): 7 equal hits, 8 hits (10% x 7 + 30%) in Windfall Bonanza!, for both the Skill and Numby. Toughness 20 split the same way. Basic ATK is 1 hit.',
      'Confirmed by lee 2026-12-17: Windfall Bonanza!\'s +150% multiplier and CRIT DMG +25% boost only Numby\'s own turns, not her Skill (the Skill still uses the 8-hit split). Only Numby\'s turns use up its 2 attacks.',
      'Confirmed by lee 2026-12-17: A6 Stonks Market (+10 Energy) triggers on Numby\'s turns AND on her Skill in Windfall Bonanza!; E2 (+5 Energy) only on Numby\'s turns.',
      'Confirmed by lee 2026-12-19: E1 Debtor gets +1 stack after a Follow-Up ATK on the Proof of Debt enemy (once per attack), so it helps the next attacks. It raises only Follow-Up ATK CRIT DMG against that enemy (+25% per stack, max 2) and clears as soon as Proof of Debt is removed or moves. Worrisome, Blissful\'s Tame raises ALL CRIT DMG against that enemy (any attack, any ally). Both are separate debuffs and count toward the enemy\'s debuff count.',
      'Confirmed by lee 2026-12-19 (replaces the 2026-12-17 ruling that the two add up): a Follow-Up ATK on the Proof of Debt enemy advances Numby 50% (Talent), and in Windfall Bonanza! a Basic ATK / Skill / Ultimate on it does too, but one attack advances Numby only ONCE (50%), even her Skill and A2 Basic ATK that count as both. Once per attack whatever its number of hits, after the attack, never from Numby\'s own attack.',
      'Confirmed by lee 2026-12-17: Technique Energy comes after Numby\'s first attack, Skill or turn. Default policy: Skill when there is a Skill Point (on the Proof of Debt enemy when there is one), else Basic ATK; Ultimate when ready and not already in Windfall Bonanza!.',
      'Confirmed by lee 2026-12-17: E6 Fire RES PEN +10% applies to all of Numby\'s attacks (Skill and turns).',
      'Confirmed by lee 2026-12-19: Proof of Debt is a debuff (counts for "debuffed enemy" effects) that cannot be dispelled.',
    ],
  },
  baseStats: { hp: 931.392, atk: 620.928, def: 412.335, spd: 110 },
  ultResource: { key: 'energy', label: 'Energy', cost: 130, max: 130 },

  abilities: {
    basic: {
      name: 'Deficit...',
      text: 'Deals Fire DMG equal to 100% of Topaz\'s ATK to one enemy. (A2: counts as a Follow-Up ATK.)',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10, tags: a.traces.a2 ? ['basic', 'followUp'] : ['basic'] });
      },
    },
    skill: {
      name: 'Difficulty Paying?',
      text:
        'Puts Proof of Debt on one enemy (only the latest target keeps it): Follow-Up ATK DMG taken +50%. Numby deals Fire DMG equal to 150% of Topaz\'s ATK to it. ' +
        'This counts as a Follow-Up ATK.',
      tags: ['skill', 'followUp'],
      target: 'singleEnemy',
      energy: 30,
      toughness: { main: 20 },
      params: { dmg: skill(1.5), vuln: skill(0.5) },
      run(a: AbilityContext) {
        applyProof(a, a.target);
        numbyAttack(a, a.target, a.param('skill', 'dmg'), ['skill', 'followUp'], 'skill', 'Topaz & Numby Difficulty Paying?', false);
        // A6 Stonks Market also triggers on her Skill in Windfall Bonanza! (lee 2026-12-17); it uses no Windfall attack.
        if (a.traces.a6 && windfall(a)) a.api.gainEnergy(a.self, 10);
      },
    },
    ult: {
      name: 'Turn a Profit!',
      text:
        'Numby enters Windfall Bonanza!: its DMG multiplier +150% and CRIT DMG +25%, and an ally\'s Basic ATK, Skill or Ultimate on the Proof of Debt enemy Advances Numby by 50%. ' +
        'Ends after Numby attacks 2 times.',
      tags: [],
      target: 'self',
      energy: 5,
      params: { mult: skill(1.5), cd: skill(0.25), advance: flat(0.5), uses: flat(2) },
      run(a) {
        const uses = a.param('ult', 'uses') + (a.eidolon >= 6 ? 1 : 0);
        a.api.removeBuff(a.self, WINDFALL);
        a.api.addBuff(a.self, { id: WINDFALL, name: 'Windfall Bonanza!', kind: 'buff', dispellable: false, maxStacks: uses }, { source: a.self, stacks: uses });
      },
    },
    talent: {
      name: 'Trotter Market!?',
      text:
        'Summons Numby (80 SPD) at the start of battle. On its turn Numby makes a Follow-Up ATK on the Proof of Debt enemy for Fire DMG equal to 150% of Topaz\'s ATK. ' +
        'When the Proof of Debt enemy receives an ally\'s Follow-Up ATK, Numby is Advanced by 50% (not during Numby\'s own turn).',
      tags: ['followUp', 'talent'],
      target: 'singleEnemy',
      toughness: { main: 20 },
      params: { spd: flat(80), dmg: skill(1.5), advance: flat(0.5) },
    },
    technique: {
      name: 'Explicit Subsidy',
      text: 'Topaz regenerates 60 Energy after Numby\'s first attack in the next battle.',
      tags: [],
      target: 'none',
      params: { energy: flat(60) },
    },
  },

  traces: {
    minor: { fireDmgBoost: 0.224, critRate: 0.12, hpPct: 0.1 },
    a2: { name: 'Overdraft', text: 'Topaz\'s Basic ATK counts as a Follow-Up ATK.' },
    a4: { name: 'Financial Turmoil', text: 'Topaz & Numby deal 15% more DMG to enemies with a Fire Weakness.' },
    a6: { name: 'Stonks Market', text: 'After Numby attacks in Windfall Bonanza! (her Skill included), Topaz regenerates 10 Energy.' },
  },

  eidolons: {
    1: { name: 'Future Market', text: 'A Follow-Up ATK on the Proof of Debt enemy puts it in Debtor (once per attack): CRIT DMG of Follow-Up ATKs against it +25% per stack, max 2. Removed with Proof of Debt.' },
    2: { name: 'Bona Fide Acquisition', text: 'After Numby acts and attacks, Topaz regenerates 5 Energy.' },
    3: { name: 'Seize the Big and Free the Small', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    4: { name: 'Agile Operation', text: 'After Numby\'s turn begins, Topaz\'s action is Advanced by 20%.' },
    5: { name: 'Inflationary Demand', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    6: { name: 'Incentive Mechanism', text: 'Windfall Bonanza! lasts 1 more Numby attack, and Numby\'s attacks get Fire RES PEN +10%.' },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const ally = (u: UnitState) => u.side === self.side;
    // Numby's own turn lasts from its turn start until the next unit's turn starts (wiki note).
    let numbyTurn = false;

    ctx.on('battleStart', () => {
      const n = api.addSummon(self, {
        id: 'topaz.numby',
        name: 'Numby',
        spd: ctx.param('talent', 'spd'),
        label: 'Topaz & Numby Trotter Market!?',
        tags: ['followUp', 'talent'],
        slot: 'talent',
        onTurn: () => {
          const t = ensureProof(ctx);
          if (!t) return;
          numbyAttack(ctx, t, ctx.param('talent', 'dmg'), ['followUp', 'talent'], 'talent', 'Topaz & Numby Trotter Market!?', true);
          const wf = windfall(ctx);
          if (wf) {
            if (ctx.traces.a6) api.gainEnergy(self, 10);
            if (wf.stacks > 1) wf.stacks -= 1;
            else api.removeBuff(self, WINDFALL);
          }
          if (ctx.eidolon >= 2) api.gainEnergy(self, 5);
        },
      });
      self.data.numbyId = n.id;
      ensureProof(ctx);
    });

    ctx.on('summonTurnStart', ({ unit }) => {
      numbyTurn = unit.id === numby(ctx)?.id;
      if (numbyTurn && ctx.eidolon >= 4) api.advanceAction(self, 0.2, self);
    });
    ctx.on('turnStart', ({ unit }) => {
      numbyTurn = false;
      if (ally(unit)) ensureProof(ctx);
    });
    ctx.on('extraTurnStart', () => {
      numbyTurn = false;
    });
    ctx.on('beforeAction', ({ unit }) => {
      if (ally(unit)) ensureProof(ctx);
    });

    // A4: +15% DMG vs Fire-weak enemies (Topaz and Numby: all of her damage).
    if (ctx.traces.a4) {
      api.addAura(self, 'topaz.a4', (u) => u.id === self.id, [
        { stat: 'dmgBoost', value: 0.15, when: { custom: (q) => !!q.hit && q.hit.target.weaknesses.includes('fire') } },
      ]);
    }

    // Numby advances, E1 Debtor: read after each attack, from the hits on the Proof of Debt enemy.
    ctx.on('afterAttack', ({ unit, hits }) => {
      if (!ally(unit)) return;
      const n = numby(ctx);
      const pod = debtor(ctx);
      if (!pod) return;
      const onPod = hits.filter((h) => h.request.target.id === pod.id);
      if (onPod.length === 0) return;
      const fua = onPod.some((h) => h.request.tags.includes('followUp'));
      const bsu = onPod.some((h) => h.request.tags.some((t) => t === 'basic' || t === 'skill' || t === 'ult'));
      // One attack advances Numby once (50%), even when both the Talent and Windfall apply (lee 2026-12-19).
      if (n && !numbyTurn) {
        if (fua) api.advanceAction(n, ctx.param('talent', 'advance'), self);
        else if (bsu && windfall(ctx)) api.advanceAction(n, ctx.param('ult', 'advance'), self);
      }
      if (fua && ctx.eidolon >= 1) {
        api.addBuff(pod, { id: DEBTOR, name: 'Debtor', kind: 'debuff', dispellable: false, maxStacks: 2 }, { source: self, stacks: 1 });
      }
    });

    // E1 Debtor: Follow-Up ATK CRIT DMG +25% per stack against that enemy (any ally's).
    if (ctx.eidolon >= 1) {
      ctx.on('beforeHit', ({ req }) => {
        if (req.source.side !== self.side || !req.tags.includes('followUp')) return;
        const d = req.target.buffs.find((b) => b.def.id === DEBTOR && b.sourceId === self.id);
        if (d) (req.extraModifiers ??= []).push({ stat: 'critDmg', value: 0.25 * d.stacks });
      });
      ctx.on('buffRemoved', ({ buff }) => {
        if (buff.def.id !== POD || buff.sourceId !== self.id) return;
        const holder = api.unit(buff.holderId);
        if (holder) api.removeBuff(holder, DEBTOR);
      });
    }
  },

  policy: {
    chooseAction(ctx) {
      if (ctx.api.sp > 0) return { slot: 'skill', target: debtor(ctx) ?? autoTargetEnemy(ctx) };
      return { slot: 'basic', target: debtor(ctx) ?? autoTargetEnemy(ctx) };
    },
    wantsUlt: (ctx) => !windfall(ctx),
  },
};
