/**
 * Fu Xuan — 5★ Preservation, Quantum. Archetype: damage-sharing sustain (no shields). 1.3.
 *
 * Shows: damage distribution (BuffDef.distribute: 65% of every enemy hit on a teammate goes to
 * Fu Xuan instead, before DEF and shields), a team buff that snapshots her Max HP (Knowledge),
 * team DMG reduction while she is on the field (an aura), a self-heal with trigger counts that
 * fires when her HP drops to 50% (the `hpReduced` event), and a tally of HP lost by the team (E6).
 */
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { CharacterKit, KitContext, UnitState } from '../../core/types';
import { snapshotMaxHp, isTeamUnit } from '../helpers';
import { autoTargetEnemy } from '../runtime';

const MATRIX = 'fuxuan.matrix';
const KNOWLEDGE = 'fuxuan.knowledge';
const RESTORE = 'fuxuan.hpRestore';

const matrix = (ctx: KitContext) => ctx.api.getBuff(ctx.self, MATRIX);
const restoreCount = (self: UnitState) => self.buffs.find((b) => b.def.id === RESTORE)?.stacks ?? 0;

function gainRestore(ctx: KitContext, n: number): void {
  ctx.api.addBuff(ctx.self, { id: RESTORE, name: 'HP Restore (trigger count)', kind: 'neutral', maxStacks: 2, dispellable: false }, { source: ctx.self, stacks: n });
}

/** Knowledge on one ally unit (memosprites too: "all ally targets"), with the DMG distribution. */
function giveKnowledge(ctx: KitContext, u: UnitState, hpFlat: number): void {
  ctx.api.addBuff(
    u,
    { id: KNOWLEDGE, name: 'Knowledge', kind: 'buff', dispellable: false, distribute: ctx.param('skill', 'distribute') },
    {
      source: ctx.self,
      // A field effect: it also reaches a Departed ally (Moze, lee 2026-12-19).
      field: true,
      data: { hpFlat },
      modifiers: [
        { stat: 'hpFlat', value: hpFlat },
        { stat: 'critRate', value: ctx.param('skill', 'cr') },
        ...(ctx.eidolon >= 1 ? [{ stat: 'critDmg' as const, value: 0.3 }] : []),
      ],
    },
  );
}

/**
 * Activate (or refresh) Matrix of Prescience: a buff on Fu Xuan that counts her turns, and
 * Knowledge on every ally: Max HP + 6% of Fu Xuan's Max HP (snapshot), CRIT Rate +12%, E1 CRIT DMG
 * +30%, and 65% of enemy DMG to them distributed to Fu Xuan.
 */
function activateMatrix(ctx: KitContext, turns: number): void {
  const { api, self } = ctx;
  // Her Max HP without flat HP from buffs (her own Knowledge, Lynx's Survival Response, ...); % buffs count.
  const hpFlat = ctx.param('skill', 'hp') * snapshotMaxHp(api, self);
  api.addBuff(self, { id: MATRIX, name: 'Matrix of Prescience', kind: 'buff', duration: turns, dispellable: false }, { source: self });
  for (const u of api.allies(self, { includeDeparted: true })) if (isTeamUnit(u)) giveKnowledge(ctx, u, hpFlat);
  ctx.self.data.fuxuanMatrixSeen = true;
}

export const fuxuan: CharacterKit = {
  id: 'fuxuan',
  name: 'Fu Xuan',
  rarity: 5,
  signatureLightCone: 'she-already-shut-her-eyes',
  path: 'preservation',
  element: 'quantum',
  meta: {
    gameVersion: '4.7',
    releasedIn: '1.3',
    status: 'live',
    sources: ['https://hsr.nanoka.cc/character/1208', 'https://honkai-star-rail.fandom.com/wiki/Fu_Xuan'],
    notes: [
      'No rework and no EX Eidolon (same numbers in 4.7 live and 4.7.55 beta).',
      'Damage distribution happens before DEF, DMG reduction and shields; the share Fu Xuan takes gives her no Energy and no "attacked" effects (wiki gameplay notes). The ally who was hit still gains Energy and triggers "attacked".',
      'Matrix of Prescience counts Fu Xuan\'s turns (wiki). Cast in her own turn, that turn does not count (own-turn rule), so it covers her next 3 turns.',
      'Confirmed by lee 2026-12-22: the Matrix is a live field, so it covers memosprites too, also one summoned while it is up: Knowledge (Max HP, CRIT Rate, E1 CRIT DMG), the 65% DMG distribution and E4\'s 5 Energy. Netherwing gets all of it except the Max HP, which is fixed at 34,000.',
      'Confirmed by lee 2026-12-22: only enemy DMG is distributed, never HP costs or drains (Netherwing\'s Breath, Little Ica\'s 4%, what Netherwing takes over for an ally at 1 HP).',
      'A6 (resist Crowd Control) does nothing here: enemies do not inflict debuffs yet.',
      'Confirmed by lee 2026-12-17: Knowledge\'s Max HP bonus is a snapshot of Fu Xuan\'s Max HP when the Matrix is activated, refreshed on each recast. Max HP % buffs from others count (buff her before the Skill to raise it); flat HP from other abilities (Knowledge, Survival Response) does not.',
      'Confirmed by lee 2026-12-17: A2 gives +20 Energy on every Skill, because the Skill itself activates the Matrix.',
      'Confirmed by lee 2026-12-19: E6 tally = HP lost by every team member (hits, distributed DMG, DoTs, HP costs) from the first time the Matrix is active, and it keeps counting even if the Matrix drops later. Capped at 120% of her Max HP; her Ultimate adds 200% of it to its base DMG on each enemy (up to 240% of her Max HP, before DMG Boost, CRIT, DEF and RES), then it resets. (Enemies here do not put DoTs on allies yet.)',
      'Confirmed by lee 2026-12-19: HP Restore (90% of missing HP) is an HP reversal, not a heal: Outgoing Healing, Incoming Healing and healing-reduction effects do not change it, and it triggers nothing that reacts to heals. Her A4 Ultimate team heal (5% Max HP + 133) IS a real heal.',
      'Confirmed by lee 2026-12-17: HP Restore checks after every HP loss (hits, distributed DMG), but not on a hit that would have downed her (killing blow); she stays at 1 HP until healed.',
      'E2 "struck by a killing blow" = an enemy hit that would have taken the ally\'s last HP (HP stops at 1 in this simulator).',
      'Confirmed by lee 2026-12-19: E4: +5 Energy each time an enemy attack lands on another ally who has Knowledge.',
      'Confirmed by lee 2026-12-19: Default policy: Skill when the Matrix is down or in its last turn, otherwise Basic ATK. Ultimate whenever it is ready.',
    ],
  },
  baseStats: { hp: 1474.704, atk: 465.696, def: 606.375, spd: 100 },
  ultResource: { key: 'energy', label: 'Energy', cost: 135, max: 135 },

  abilities: {
    basic: {
      name: 'Novaburst',
      text: 'Deals Quantum DMG equal to 50% of Fu Xuan\'s Max HP to one enemy.',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(0.5) },
      run(a) {
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10, scaling: 'hp' });
      },
    },
    skill: {
      name: 'Known by Stars, Shown by Hearts',
      text:
        'Activates Matrix of Prescience for 3 turns: teammates Distribute 65% of the DMG they receive (before shields) to Fu Xuan. All allies gain Knowledge: ' +
        'Max HP + 6% of Fu Xuan\'s Max HP and CRIT Rate +12%.',
      tags: [],
      target: 'self',
      energy: 30,
      params: { distribute: flat(0.65), turns: flat(3), hp: skill(0.06), cr: skill(0.12) },
      run(a) {
        activateMatrix(a, a.param('skill', 'turns'));
        if (a.traces.a2) a.api.gainEnergy(a.self, 20);
      },
    },
    ult: {
      name: 'Woes of Many Morphed to One',
      text: 'Deals Quantum DMG equal to 100% of Fu Xuan\'s Max HP to all enemies and gains 1 HP Restore trigger count.',
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: { dmg: ult(1.0) },
      run(a) {
        const { api, self } = a;
        const tally = a.eidolon >= 6 ? 2 * Math.min(1.2 * api.maxHp(self), (self.data.fuxuanTally as number | undefined) ?? 0) : 0;
        for (const e of api.enemies(self)) a.hit(e, a.param('ult', 'dmg'), { toughness: 20, scaling: 'hp', flat: tally });
        if (a.eidolon >= 6) self.data.fuxuanTally = 0;
        gainRestore(a, 1);
        if (a.traces.a4) {
          for (const u of api.allies(self)) {
            if (u.id !== self.id && isTeamUnit(u)) api.heal(self, u, 0.05 * api.maxHp(self) + 133, 'Fu Xuan Dunjia, the Metamystic');
          }
        }
      },
    },
    talent: {
      name: 'Bleak Breeds Bliss',
      text:
        'While Fu Xuan is on the field, all allies take 18% less DMG (Misfortune Avoidance). When her HP drops to 50% or lower, HP Restore heals 90% of her missing HP ' +
        '(1 trigger count at the start, max 2; not on a killing blow).',
      tags: [],
      target: 'self',
      params: {
        reduction: table([0.1, 0.108, 0.116, 0.124, 0.132, 0.14, 0.15, 0.16, 0.17, 0.18, 0.188, 0.196, 0.204, 0.212, 0.22]),
        threshold: flat(0.5),
        heal: table([0.8, 0.81, 0.82, 0.83, 0.84, 0.85, 0.8625, 0.875, 0.8875, 0.9, 0.91, 0.92, 0.93, 0.94, 0.95]),
      },
    },
    technique: {
      name: 'Of Fortune Comes Fate',
      text: 'At the start of battle, Fu Xuan activates Matrix of Prescience for 2 turns.',
      tags: [],
      target: 'self',
      params: { turns: flat(2) },
    },
  },

  traces: {
    minor: { critRate: 0.187, hpPct: 0.18, effectRes: 0.1 },
    a2: { name: 'Taiyi, the Macrocosmic', text: 'While Matrix of Prescience is active, her Skill regenerates 20 extra Energy.' },
    a4: { name: 'Dunjia, the Metamystic', text: 'Her Ultimate heals all other allies by 5% of her Max HP plus 133.' },
    a6: { name: 'Liuren, the Sexagenary', text: 'Allies resist Crowd Control from an enemy once per Matrix. (No effect here: enemies do not inflict debuffs yet.)' },
  },

  eidolons: {
    1: { name: 'Dominus Pacis', text: 'Knowledge also gives CRIT DMG +30%.' },
    2: { name: 'Optimus Felix', text: 'Once per battle, allies struck by a killing blow under the Matrix are not downed and restore 70% of their Max HP.' },
    3: { name: 'Apex Nexus', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    4: { name: 'Fortuna Stellaris', text: 'When another ally under the Matrix is attacked, Fu Xuan regenerates 5 Energy.' },
    5: { name: 'Arbiter Primus', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    6: { name: 'Omnia Vita', text: 'Her Ultimate deals extra DMG equal to 200% of the HP the team lost since the Matrix was first activated (max 120% of her Max HP), then the tally resets.' },
  },

  setup(ctx) {
    const { api, self } = ctx;
    gainRestore(ctx, 1);

    // Misfortune Avoidance: the whole team takes less DMG while she is alive.
    api.addAura(self, 'fuxuan.talent', (u) => u.side === self.side, [{ stat: 'dmgReduction', value: ctx.param('talent', 'reduction') }]);

    // Matrix ends: Knowledge (and the distribution) ends with it.
    ctx.on('buffRemoved', ({ buff }) => {
      if (buff.def.id !== MATRIX || buff.holderId !== self.id) return;
      for (const u of api.allies(self, { includeDeparted: true })) {
        const k = api.getBuff(u, KNOWLEDGE);
        if (k && k.sourceId === self.id) api.removeBuff(u, KNOWLEDGE);
      }
    });

    // A memosprite summoned while the Matrix is up steps into it, with the snapshot of the running Matrix.
    ctx.on('memospriteSummoned', ({ unit }) => {
      const own = api.getBuff(self, KNOWLEDGE);
      if (unit.side === self.side && matrix(ctx) && own) giveKnowledge(ctx, unit, Number(own.data.hpFlat));
    });

    let e2Used: string | undefined; // "av|attacker" of the action E2 triggered in
    ctx.on('hpReduced', ({ unit, amount, cause, by, wouldKill }) => {
      if (unit.side !== self.side) return;
      // E6 tally of HP lost by the team.
      if (ctx.eidolon >= 6 && self.data.fuxuanMatrixSeen) self.data.fuxuanTally = ((self.data.fuxuanTally as number | undefined) ?? 0) + amount;
      // E2: a killing blow while the Matrix is up. Once per battle (all allies hit in that one action).
      if (ctx.eidolon >= 2 && wouldKill && cause !== 'cost' && matrix(ctx)) {
        const key = `${api.av}|${by?.id ?? ''}`;
        if (e2Used === undefined || e2Used === key) {
          e2Used = key;
          api.heal(self, unit, 0.7 * api.maxHp(unit), 'Fu Xuan Optimus Felix');
          return;
        }
      }
      // Talent: HP Restore at 50% HP or lower.
      if (unit.id !== self.id || wouldKill || restoreCount(self) <= 0) return;
      if (self.hp / api.maxHp(self) > ctx.param('talent', 'threshold')) return;
      const left = restoreCount(self) - 1;
      if (left > 0) api.getBuff(self, RESTORE)!.stacks = left;
      else api.removeBuff(self, RESTORE);
      // An HP reversal, not a heal (lee 2026-12-19): no Outgoing/Incoming Healing, no `healed` event.
      api.setHp(self, self.hp + ctx.param('talent', 'heal') * (api.maxHp(self) - self.hp), 'Fu Xuan HP Restore');
    });

    if (ctx.eidolon >= 4) {
      ctx.on('attacked', ({ target }) => {
        if (target.id === self.id || !matrix(ctx)) return;
        if (api.getBuff(target, KNOWLEDGE)?.sourceId === self.id) api.gainEnergy(self, 5);
      });
    }

    ctx.on('battleStart', () => {
      if (ctx.techniqueUsed) activateMatrix(ctx, ctx.param('technique', 'turns'));
    });
  },

  policy: {
    chooseAction(ctx) {
      const m = matrix(ctx);
      if (ctx.api.sp > 0 && (!m || (m.remaining ?? 0) <= 1)) return { slot: 'skill' };
      return { slot: 'basic', target: autoTargetEnemy(ctx) };
    },
    wantsUlt: () => true,
  },
};
