/**
 * Luocha — 5★ Abundance, Imaginary. Archetype: healer with an automatic heal and a healing Zone. Limited, 1.1.
 *
 * Shows: a heal that fires by itself when an ally drops to 50% HP (with a cooldown counted on
 * Luocha's turns), a stack counter (Abyss Flower) that opens a Zone at 2 stacks, and a Zone that
 * heals whoever attacks an enemy inside it. Heals scale on ATK; the engine adds Outgoing Healing.
 */
import { basic, flat, table, ult } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, UnitState } from '../../core/types';
import { canBeSelected, attackedEnemies, attackerOf, needsHeal } from '../helpers';
import { autoTargetEnemy, hpPct, multiHit } from '../runtime';

const FLOWER = 'luocha.abyssFlower';
const ZONE = 'luocha.zone';
const AUTO_CD = 'luocha.autoCooldown';
const E4_WEAKEN = 'luocha.e4';

const zoneActive = (self: UnitState) => self.alive && self.buffs.some((b) => b.def.id === ZONE);

function lowestHpAlly(ctx: KitContext, only: (u: UnitState) => boolean = () => true): UnitState {
  return ctx.api.allies(ctx.self).filter((u) => canBeSelected(u) && only(u)).reduce((b, u) => (hpPct(ctx, u) < hpPct(ctx, b) ? u : b), ctx.self);
}

/** E4: the Zone makes every enemy Weakened (deal 12% less DMG). A real debuff, it always lands. */
function weaken(ctx: KitContext, e: UnitState): void {
  const def: BuffDef = { id: E4_WEAKEN, name: 'Weakened (Luocha)', kind: 'debuff', flags: ['weaken'], modifiers: [{ stat: 'weaken', value: 0.12 }] };
  ctx.api.addBuff(e, def, { source: ctx.self });
}

/** Talent: open the Zone (Abyss Flower is used up). */
function deployZone(ctx: KitContext): void {
  const { api, self } = ctx;
  api.removeBuff(self, FLOWER);
  // Counts down at the START of his turns (lee 2026-12-19): opened on turn 1, it is gone when turn 3 begins.
  api.addBuff(self, { id: ZONE, name: 'Cycle of Life (Zone)', kind: 'neutral', duration: ctx.param('talent', 'turns'), tick: 'holderTurnStart', dispellable: false }, { source: self });
  if (ctx.eidolon >= 4) for (const e of api.enemies(self)) weaken(ctx, e);
}

/** +1 Abyss Flower (none while the Zone is up); at 2 stacks the Zone opens. */
function gainFlower(ctx: KitContext): void {
  const { api, self } = ctx;
  if (zoneActive(self)) return;
  const inst = api.addBuff(self, { id: FLOWER, name: 'Abyss Flower', kind: 'neutral', maxStacks: 2, dispellable: false }, { source: self });
  if (inst.stacks >= ctx.param('talent', 'stacks')) deployZone(ctx);
}

/**
 * The Skill's effect, used by the Skill itself and by the automatic trigger at 50% HP:
 * heal, E2 (Outgoing Healing or a Shield), and +1 Abyss Flower.
 */
function prayer(ctx: KitContext, target: UnitState): void {
  const { api, self } = ctx;
  if (!target.alive) return;
  let amount = ctx.param('skill', 'atk') * api.total(self, 'atk') + ctx.param('skill', 'flat');
  if (ctx.eidolon >= 2) {
    if (hpPct(ctx, target) < 0.5) {
      // +30% Outgoing Healing for this heal. api.heal adds his normal Outgoing Healing, so scale on top of it.
      const hb = api.getStat(self, 'healBoost');
      amount *= (1 + hb + 0.3) / (1 + hb);
    } else {
      const shield = (0.18 * api.total(self, 'atk') + 240) * (1 + api.getStat(self, 'shieldBoost'));
      api.addBuff(target, { id: 'luocha.e2', name: 'Bestowal From the Pure', kind: 'buff', duration: 2, flags: ['shield'] }, { source: self, data: { shield } });
    }
  }
  api.heal(self, target, amount, 'Luocha Prayer of Abyss Flower');
  // A2 dispels 1 debuff from the target. Enemies here do not debuff allies, so it never matters yet.
  if (ctx.traces.a2) api.dispel(target, 'debuff', 1);
  gainFlower(ctx);
}

export const luocha: CharacterKit = {
  id: 'luocha',
  name: 'Luocha',
  rarity: 5,
  signatureLightCone: 'echoes-of-the-coffin',
  path: 'abundance',
  element: 'imaginary',
  meta: {
    gameVersion: '4.7',
    releasedIn: '1.1',
    status: 'live',
    sources: ['https://hsr.nanoka.cc/character/1203', 'https://honkai-star-rail.fandom.com/wiki/Luocha'],
    notes: [
      'Checked on nanoka.cc (4.7 live and 4.7.55 beta): no rework ("enhanced") version and no EX Eidolon, same numbers in both.',
      'The automatic heal needs allies to lose HP, so pick enemies that attack to see it work. A6 (resist Crowd Control) does nothing here.',
      'Confirmed by lee 2026-12-19: the Zone counts down at the START of Luocha\'s turns. Opened on his turn 1, it goes 2 -> 1 at the start of turn 2 and ends at the start of turn 3, so he can gain Abyss Flower again on turn 3.',
      'Confirmed by lee 2026-12-19 (default policy): save the Ultimate while the Zone is up and use it when the Zone is down, so it gives an Abyss Flower.',
      'Confirmed by lee 2026-12-19: the automatic Skill fires when an enemy hit (or anything during an action) leaves an ally at 50% HP or lower, and heals that ally. Its 2-turn cooldown counts down at the START of Luocha\'s turns, so after an off-turn trigger it is ready again at the start of his 2nd turn. It counts as a Skill cast: 0 SP, but 30 Energy (boosted by Energy Regeneration Rate), 1 Abyss Flower (if the Zone is down), the A2 cleanse and the E2 effect. It cannot trigger while Luocha is Crowd Controlled, and it cannot save an ally from a lethal hit (a downed ally gets nothing).',
      'Confirmed by lee 2026-12-19: Luocha cannot gain Abyss Flower while his Zone is up (the community rule; the current text does not say it).',
      'Confirmed by lee 2026-12-19: Zone heal: once per attack that hits an enemy, for the attacker (A4 heals everyone else; a joint attack is two attacks, see below). Follow-ups and summon attacks count, healing the summon\'s owner.',
      'Confirmed by lee 2026-12-19: E4 Weakened is a debuff on every enemy while the Zone is up (enemies that join later get it too).',
      'Confirmed by lee 2026-12-19: E2 Shield = 18% ATK + 240 for 2 turns, boosted by Shield Bonus.',
      'Confirmed by lee 2026-12-22: The automatic Skill cannot trigger while Luocha himself is crowd-controlled (Frozen, or any buff flagged \'skipTurn\' / \'cc\'), and never on a downed ally.',
      'Confirmed by lee 2026-12-22: If the Technique opens the Zone at the start of battle, the start of his first turn already counts (2 -> 1), so it is gone when his 2nd turn begins. Same for a Zone opened off-turn by the automatic Skill.',
      'Confirmed by lee 2026-12-22: Default policy: Skill the lowest-HP ally when the Zone is down (to build Abyss Flower), or when an ally is at 50% HP or lower and the automatic heal is on cooldown; otherwise Basic ATK.',
      'Confirmed by lee 2026-12-22: a joint attack (Aglaea + Garmentmaker, Castorice + Netherwing) is two attacks, memomaster first: each half gives its attacker the full Zone heal, and A4 heals everyone else both times. The rest of the team so gets A4 twice; lee flagged that the game could have a hidden once-per-action limit on A4.',
      'Confirmed by lee 2026-12-22: Auto-play: the Skill can pick a memosprite, but only below 60% of its own HP.',
    ],
  },
  baseStats: { hp: 1280.664, atk: 756.756, def: 363.825, spd: 101 },
  ultResource: { key: 'energy', label: 'Energy', cost: 100, max: 100 },

  abilities: {
    basic: {
      name: 'Thorns of the Abyss',
      text: 'Deals Imaginary DMG equal to 100% of Luocha\'s ATK to one enemy.',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        multiHit(a, a.target, a.param('basic', 'dmg'), [0.3, 0.3, 0.4], { toughness: 10 });
      },
    },
    skill: {
      name: 'Prayer of Abyss Flower',
      text:
        'Heals one ally for 60% of Luocha\'s ATK + 800 and gives Luocha 1 Abyss Flower. ' +
        'When any ally drops to 50% HP or lower, this effect triggers on them by itself (no Skill Point); it can trigger again after 2 turns.',
      tags: [],
      target: 'singleAlly',
      energy: 30,
      params: {
        atk: table([0.4, 0.425, 0.45, 0.475, 0.5, 0.52, 0.54, 0.56, 0.58, 0.6, 0.62, 0.64, 0.66, 0.68, 0.7]),
        flat: table([200, 320, 410, 500, 560, 620, 665, 710, 755, 800, 845, 890, 935, 980, 1025]),
        threshold: flat(0.5),
        cooldown: flat(2),
      },
      run(a) {
        prayer(a, a.target);
      },
    },
    ult: {
      name: 'Death Wish',
      text: 'Removes 1 buff from every enemy, deals Imaginary DMG equal to 200% of Luocha\'s ATK to all enemies, and gives Luocha 1 Abyss Flower.',
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: { dmg: ult(2.0), dispel: flat(1) },
      run(a) {
        const foes = a.api.enemies(a.self);
        for (const e of foes) a.api.dispel(e, 'buff', a.param('ult', 'dispel'));
        for (const e of foes) if (e.alive) a.hit(e, a.param('ult', 'dmg'), { toughness: 20 });
        // E6: fixed 100% chance, All-Type RES -20% for 2 turns.
        if (a.eidolon >= 6) {
          for (const e of a.api.enemies(a.self)) {
            a.api.addBuff(e, { id: 'luocha.e6', name: 'Reunion With the Dust', kind: 'debuff', duration: 2, modifiers: [{ stat: 'resReduction', value: 0.2 }] }, { source: a.self });
          }
        }
        gainFlower(a);
      },
    },
    talent: {
      name: 'Cycle of Life',
      text:
        'At 2 Abyss Flower, Luocha uses them all to open a Zone for 2 turns. When an ally attacks an enemy in the Zone, ' +
        'the attacker heals for 18% of Luocha\'s ATK + 240.',
      tags: [],
      target: 'none',
      params: {
        stacks: flat(2),
        atk: table([0.12, 0.1275, 0.135, 0.1425, 0.15, 0.156, 0.162, 0.168, 0.174, 0.18, 0.186, 0.192, 0.198, 0.204, 0.21]),
        flat: table([60, 96, 123, 150, 168, 186, 199.5, 213, 226.5, 240, 253.5, 267, 280.5, 294, 307.5]),
        turns: flat(2),
      },
    },
    technique: {
      name: 'Mercy of a Fool',
      text: 'At the start of battle, the Talent triggers right away (the Zone opens).',
      tags: [],
      target: 'none',
      params: {},
    },
  },

  traces: {
    minor: { atkPct: 0.28, hpPct: 0.18, defPct: 0.125 },
    a2: { name: 'Cleansing Revival', text: 'When the Skill\'s effect triggers, dispels 1 debuff from that ally.' },
    a4: { name: 'Sanctified', text: 'When an ally attacks an enemy in the Zone, all other allies heal for 7% of Luocha\'s ATK + 93.' },
    a6: { name: 'Through the Valley', text: 'Chance to resist Crowd Control debuffs +70%. (No effect here.)' },
  },

  eidolons: {
    1: { name: 'Ablution of the Quick', text: 'While the Zone is up, all allies\' ATK +20%.' },
    2: { name: 'Bestowal From the Pure', text: 'Skill effect on an ally under 50% HP: Outgoing Healing +30%. At 50% HP or more: a Shield of 18% of his ATK + 240 for 2 turns.' },
    3: { name: 'Surveyal by the Fool', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    4: { name: 'Heavy Lies the Crown', text: 'While the Zone is up, enemies are Weakened and deal 12% less DMG.' },
    5: { name: 'Cicatrix \'Neath the Pain', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    6: { name: 'Reunion With the Dust', text: 'Ultimate: fixed 100% chance to lower all enemies\' All-Type RES by 20% for 2 turns.' },
  },

  setup(ctx) {
    const { api, self } = ctx;

    if (ctx.eidolon >= 1) api.addAura(self, 'luocha.e1', (u) => u.side === self.side, [{ stat: 'atkPct', value: () => (zoneActive(self) ? 0.2 : 0) }]);

    ctx.on('battleStart', () => {
      if (ctx.techniqueUsed) deployZone(ctx);
    });

    // Zone closes: E4 Weakened goes with it. Enemies that join while it is up get Weakened too.
    ctx.on('buffRemoved', ({ buff }) => {
      if (buff.def.id !== ZONE || buff.holderId !== self.id) return;
      for (const e of api.enemies(self)) if (e.buffs.some((b) => b.def.id === E4_WEAKEN && b.sourceId === self.id)) api.removeBuff(e, E4_WEAKEN);
    });
    if (ctx.eidolon >= 4) {
      ctx.on('unitSpawned', ({ unit }) => {
        if (unit.side !== self.side && zoneActive(self)) weaken(ctx, unit);
      });
    }

    // Talent Zone: an ally attacking an enemy heals (A4: the others heal a little too).
    // A joint attack is two attacks (memomaster, then memosprite), so it sets this off twice (lee 2026-12-22).
    ctx.on('afterAttack', ({ unit, hits }) => {
      if (unit.side !== self.side || !zoneActive(self) || attackedEnemies(unit, hits).length === 0) return;
      const attacker = attackerOf(unit, hits);
      const atk = api.total(self, 'atk');
      api.heal(self, attacker, ctx.param('talent', 'atk') * atk + ctx.param('talent', 'flat'), 'Luocha Cycle of Life');
      if (ctx.traces.a4) {
        for (const u of api.allies(self)) if (u.id !== attacker.id) api.heal(self, u, 0.07 * atk + 93, 'Luocha Sanctified');
      }
    });

    // Skill auto-trigger: an ally at 50% HP or lower gets the Skill effect, then a 2-turn cooldown.
    // A downed ally is skipped (the trigger never saves anyone from a lethal hit).
    const tryAuto = (target: UnitState) => {
      if (!self.alive || !target.alive || target.side !== self.side) return;
      if (api.getBuff(self, AUTO_CD)) return;
      if (hpPct(ctx, target) > ctx.param('skill', 'threshold') + 1e-9) return;
      // Crowd Controlled (a turn-skipping debuff such as Freeze or Entanglement): no trigger.
      if (self.buffs.some((b) => b.def.flags?.includes('skipTurn') || b.def.flags?.includes('cc'))) return;
      // The cooldown counts down at the start of his turns (lee 2026-12-19).
      api.addBuff(self, { id: AUTO_CD, name: 'Prayer of Abyss Flower (cooldown)', kind: 'neutral', duration: ctx.param('skill', 'cooldown'), tick: 'holderTurnStart', dispellable: false }, { source: self });
      // Counts as a Skill cast: no SP, but the Skill's 30 Energy (ERR applies).
      api.gainEnergy(self, luocha.abilities.skill.energy ?? 30);
      prayer(ctx, target);
    };
    ctx.on('attacked', ({ target }) => tryAuto(target));
    // HP costs (Arlan) are not enemy hits: check the team after every action too.
    ctx.on('afterAction', () => {
      const low = lowestHpAlly(ctx);
      tryAuto(low);
    });
  },

  policy: {
    chooseAction(ctx) {
      const { api, self } = ctx;
      const hurt = needsHeal(ctx, 0.5);
      const autoReady = !api.getBuff(self, AUTO_CD);
      if (api.sp > 0 && !zoneActive(self)) return { slot: 'skill', target: hurt ?? lowestHpAlly(ctx, (u) => u.kind === 'character') };
      if (api.sp > 0 && !autoReady && hurt) return { slot: 'skill', target: hurt };
      return { slot: 'basic', target: autoTargetEnemy(ctx) };
    },
    // Save the Ultimate for when the Zone is down, so its Abyss Flower counts (lee 2026-12-19).
    wantsUlt: (ctx) => !zoneActive(ctx.self),
  },
};
