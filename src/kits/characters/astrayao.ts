/**
 * Astra Yao — 5★ Harmony, Quantum. Archetype: buffer for Basic ATK teams who also deals damage. Her Skill gives the team ATK and turns her Basic
 * ATK into the AoE Cadenza Cascade, every attack of the team builds "Syncopation" (Basic ATK DMG), and her Ultimate is a Zone that makes enemies
 * take more DMG. With Ellen both Ultimates start "Zoned In on Zero" (src/kits/zonedInOnZero.ts). 4.8. No rework and no EX Eidolon.
 *
 * Shows (4.8 engine additions, see docs/ENGINE.md 5zg):
 *  - A Basic ATK that is only ever used by a chain (slot `linkBasic`, Minuet Pianissimo).
 * And, with tools that were already there:
 *  - Buffs that live on her and reach the team through auras, so allies summoned later get them too.
 *  - ATK that follows her own ATK live, without converted ATK (`totalWithoutConversions`, `notCountingItself`).
 *  - True DMG made from one whole attack (E1, `tallyAttacks`, like Tribbie's E1).
 */
import { basic, flat, skill } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, RotationPolicy, StatModifier, UnitState } from '../../core/types';
import { attackedEnemies, isTeamUnit, notCountingItself, onTeamAttack, tallyAttacks } from '../helpers';
import { BASIC_SLOTS } from '../lightcones/common';
import { autoTargetEnemy, multiHit, totalWithoutConversions } from '../runtime';
import { ELLEN, hasPartner, linkAfterAstra, linkPartner } from '../zonedInOnZero';

/** Buff ids, all on Astra Yao herself. */
export const SONG = 'astrayao.skill';
export const ZONE = 'astrayao.zone';
export const SYNCOPATION = 'astrayao.syncopation';
/** self.data key: Ultimates used (E6). */
const ULTS = 'astrayaoUlts';

const CADENZA_SPLIT = [0.3, 0.3, 0.4];

const has = (u: UnitState, id: string): boolean => u.buffs.some((b) => b.def.id === id);
export const syncopation = (u: UnitState): number => u.buffs.find((b) => b.def.id === SYNCOPATION)?.stacks ?? 0;

/** Every duration of hers "decreases by 1 at the start of this unit's every turn". */
const ownBuff = (id: string, name: string, duration: number, maxStacks = 1): BuffDef => ({ id, name, kind: 'buff', dispellable: false, duration, maxStacks, tick: 'holderTurnStart' });

function gainSyncopation(ctx: KitContext, n: number): void {
  if (!ctx.self.alive) return;
  ctx.api.addBuff(ctx.self, ownBuff(SYNCOPATION, 'Syncopation', ctx.param('talent', 'turns'), ctx.param('talent', 'max')), { source: ctx.self, stacks: n });
}

/** Skill when its buff has run out, else the Enhanced Basic ATK. Ultimate as soon as it is ready. */
const astraPolicy: RotationPolicy = {
  chooseAction(ctx) {
    if (has(ctx.self, SONG)) return { slot: 'enhancedBasic' };
    return ctx.api.sp > 0 ? { slot: 'skill', target: ctx.self } : { slot: 'basic', target: autoTargetEnemy(ctx) };
  },
  wantsUlt: () => true,
};

export const astraYao: CharacterKit = {
  id: 'astrayao',
  name: 'Astra Yao',
  rarity: 5,
  signatureLightCone: 'shine-bright-like-her',
  path: 'harmony',
  element: 'quantum',
  meta: {
    gameVersion: '4.8',
    releasedIn: '4.8',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1515',
      'https://static.nanoka.cc/hsr/4.8/en/character/1515.json',
      'https://honkai-star-rail.fandom.com/wiki/Astra_Yao',
    ],
    notes: [
      'No Rework and no EX Eidolon. Numbers from nanoka 4.8; the wiki has the same.',
      'Zoned In on Zero is in src/kits/zonedInOnZero.ts, because both characters have it.',
      "Confirmed by lee 2026-12-23: Skill: the ATK follows her own ATK live, normal ATK buffs of teammates included. Converted ATK is left out: her own Skill, Robin's Ultimate, Robin • Summeretto's and Dan Heng • Permansor Terrae's A2, Cerydra's Military Merit. It reaches memosprites, also ones summoned later. Two Astra Yao cannot be in one team, so stacking does not matter.",
      'Confirmed by lee 2026-12-23: A2: the ATK above 2000 leaves out converted ATK too, the ATK of her own Skill included, like Sparxie\'s and Trailblazer (Elation)\'s A2. No test in the game was found; if one shows that her Skill counts, use `api.total(self, "atk")` in A2. It counts full steps of 200.',
      'Confirmed by lee 2026-12-23: Every duration of hers (Skill, Zone, Syncopation) counts down at the start of her real turns only. An extra turn changes nothing. Using the Skill or Ultimate again starts the duration anew.',
      'Confirmed by lee 2026-12-23: Syncopation: 1 for every attack of an ally (characters, summons, memosprites, both halves of a joint attack), when the attack starts, so it already counts for that attack. The same moment for every kind of attack, Follow-Up ATKs too.',
      'Confirmed by lee 2026-12-23: Syncopation: all points share one duration of 3 turns, and every new one starts it anew. In practice they never run out while the team attacks.',
      'Confirmed by lee 2026-12-23: A6: the additional Syncopation comes for every use of a Basic ATK, right before it, those of Zoned In on Zero too. Memosprites that use no Basic ATK give none. The 40% DMG is for all DMG of all allies.',
      'Confirmed by lee 2026-12-23: Zone: it is up before the Ultimate deals its DMG, so that DMG already gets the 32%.',
      'Confirmed by lee 2026-12-23: Zone: 1 instance of Additional DMG on every enemy the Basic ATK hit (the text has no "random"; Prydwen says all of them), after the attack, her own Basic ATKs included. Only characters. It needs the use of a Basic ATK: an attack that only counts as Basic ATK DMG does not start it.',
      'Confirmed by lee 2026-12-23: Zone Additional DMG is no Basic ATK DMG, so Syncopation (5% each) and Bite Mark do not raise it; the 40% DMG of A6 does.',
      'Confirmed by lee 2026-12-23: Zoned In on Zero: Cadenza Cascade is used even when her Skill has run out. A4 (10 Energy) works for it, and both come without a Skill Point.',
      'Confirmed by lee 2026-12-23: Zoned In on Zero: the extra turn after Minuet Pianissimo is an extra turn like all others (no duration counts down). If her Ultimate is ready she uses it first and takes her extra turn after its chain.',
      'Confirmed by lee 2026-12-23: The 40 Energy without Ellen is boosted by Energy Regeneration Rate. With Ellen in the team but unable to act she gets neither the 40 Energy nor the chain.',
      "Confirmed by lee 2026-12-23: E1: the total is everything the attack caused (hits, Weakness Break, all Additional DMG, not True DMG), counted when the action ends, like Tribbie's E1. It is the DMG of the character who attacked. Memosprites do not start it.",
      'Confirmed by lee 2026-12-23: E4: "increases by 60% / 100% of the original multiplier" = x1.6 for Cadenza Cascade and x2 for the Ultimate. Minuet Pianissimo stays as it is.',
      'Confirmed by lee 2026-12-23: E6: the 240 Energy come after the 1st, 5th, 9th ... Ultimate. The RES PEN reaches memosprites.',
      'Confirmed by lee 2026-12-23: Technique: this Skill gives its 30 Energy and counts as using a Skill, like Cerydra\'s.',
      'Confirmed by lee 2026-12-23: Auto-play: Skill when its buff has run out and there is a Skill Point, else Cadenza Cascade, Basic ATK only without the buff and without a Skill Point. Never using the Skill was up to 54% worse.',
      'Confirmed by lee 2026-12-23: Auto-play: Ultimate as soon as it is ready. Waiting until the Zone runs out was 5% to 57% worse in every test fight, because each Ultimate also starts Zoned In on Zero.',
      'Confirmed by lee 2026-12-23: The app starts her with a Quantum DMG Sphere like everyone else. ATK% on the Sphere was about 4% better for the team with Ellen, but then supports that buff the highest ATK (Sparkle, Trailblazer (Remembrance), Bronya) pick Astra Yao even more often.',
      'Confirmed by lee 2026-12-23: The fixed 300 ATK of her Skill counts as converted ATK as well, so it does not feed her A2 either (like the fixed part of Robin\'s Concerto).',
      'Confirmed by lee 2026-12-23: Tingyun\'s Benediction counts as a normal ATK buff for her Skill and A2, because it is a share of the holder\'s own ATK (tested live, the same as for Firefly\'s Trace).',
    ],
  },
  baseStats: { hp: 1241.856, atk: 659.736, def: 460.845, spd: 99 },
  ultResource: { key: 'energy', label: 'Energy', cost: 240, max: 240 },

  abilities: {
    basic: {
      name: 'Pirouette Pianissimo',
      text: "Deals Quantum DMG equal to 100% of Astra Yao's ATK to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1) },
    },
    enhancedBasic: {
      name: 'Cadenza Cascade',
      text: "Deals Quantum DMG equal to 160% of Astra Yao's ATK to all enemies.",
      tags: ['basic'],
      target: 'allEnemies',
      sp: 1,
      energy: 30,
      toughness: { main: 20, all: 20 },
      params: { dmg: basic(1.6) },
      canUse: ({ self }) => has(self, SONG),
      run(a) {
        const dmg = a.param('enhancedBasic', 'dmg') * (a.eidolon >= 4 ? 1.6 : 1);
        for (const t of a.api.enemies(a.self)) multiHit(a, t, dmg, CADENZA_SPLIT, { toughness: 20 });
        if (a.traces.a4) a.api.gainEnergy(a.self, a.eidolon >= 1 ? 20 : 10);
      },
    },
    linkBasic: {
      name: 'Minuet Pianissimo',
      text: "Only in Zoned In on Zero. Deals Quantum DMG equal to 180% of Astra Yao's ATK to one enemy and 90% to adjacent targets.",
      tags: ['basic'],
      target: 'blast',
      countsAs: 'enhancedBasic',
      energy: 10,
      toughness: { main: 20, adjacent: 10 },
      params: { dmg: basic(1.8), adj: basic(0.9) },
    },
    skill: {
      name: 'Shine for You in Every Hue',
      text:
        "Increases all ally targets' ATK by 24% of Astra Yao's ATK + 300 and enhances her Basic ATK into Cadenza Cascade for 3 turns (counts down at the start of her turns).",
      tags: [],
      target: 'allAllies',
      energy: 30,
      params: { atkPct: skill(0.24), atkFlat: skill(300), turns: flat(3) },
      run(a) {
        a.api.addBuff(a.self, ownBuff(SONG, 'Shine for You in Every Hue', a.param('skill', 'turns')), { source: a.self });
      },
    },
    ult: {
      name: 'Astral Encore',
      text:
        "Deploys a Zone and deals Quantum DMG equal to 320% of Astra Yao's ATK to all enemies. While the Zone is active (4 turns, counts down at the start of her turns), enemies take 32% more " +
        'DMG, and after an ally character uses a Basic ATK to attack enemies, Astra Yao deals Quantum Additional DMG equal to 40% of her ATK to every target it hit.',
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: { dmg: skill(3.2), vuln: skill(0.32), addl: skill(0.4), turns: flat(4) },
      run(a) {
        a.api.addBuff(a.self, ownBuff(ZONE, 'Astral Encore', a.param('ult', 'turns')), { source: a.self });
        const dmg = a.param('ult', 'dmg') * (a.eidolon >= 4 ? 2 : 1);
        for (const t of a.api.enemies(a.self)) a.hit(t, dmg, { toughness: 20 });
      },
    },
    talent: {
      name: "Play the Galaxy's Message / Zoned In on Zero",
      text:
        'When an ally target attacks an enemy, Astra Yao gains 1 "Syncopation" (max 10, 3 turns, counts down at the start of her turns). Each one increases the Basic ATK DMG of all ally targets ' +
        'by 5%. With Ellen in the team both Ultimates start Zoned In on Zero (see Ellen). Without her, Astra Yao\'s Ultimate regenerates 40 more Energy.',
      tags: [],
      target: 'none',
      params: { perStack: skill(0.05), turns: flat(3), max: flat(10), energy: flat(40) },
    },
    technique: {
      name: 'An Overture in Reverie',
      text: 'Uses the Skill once at the start of the battle, without Skill Points.',
      tags: [],
      target: 'none',
      params: {},
    },
  },

  traces: {
    minor: { quantumDmgBoost: 0.224, atkPct: 0.18, spdFlat: 5 },
    a2: { name: 'Fantasia Scale', text: 'CRIT Rate +50%. For every 200 ATK above 2000, CRIT DMG +20%, up to +200%.' },
    a4: { name: 'Filigree Aria', text: 'Cadenza Cascade regenerates 10 more Energy.' },
    a6: { name: 'Nevernight Tour', text: 'When an ally target uses a Basic ATK, gains 1 more "Syncopation". While she holds "Syncopation", all ally targets\' DMG +40%.' },
  },

  eidolons: {
    1: {
      name: 'Her Drumbeat Moves the Stars',
      text:
        "While the Zone is active, after an ally character's attack that deals Basic ATK DMG, they deal True DMG equal to 24% of its total DMG to the hit target with the highest current HP. " +
        'Filigree Aria regenerates 20 Energy.',
    },
    2: {
      name: 'The Sun Sets in Her Eyes',
      text: "The Skill gives 12% more of Astra Yao's ATK. Each \"Syncopation\" also increases all ally targets' CRIT DMG by 4%, up to 40%.",
    },
    3: { name: 'Shh, the Wind Has Ears', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    4: { name: 'Toasted Alone on Both Sides', text: "Cadenza Cascade's DMG multiplier +60% and the Ultimate's DMG multiplier +100% of the original." },
    5: { name: 'The Stylus Scripts Her Soul', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    6: {
      name: 'Until the Footlights Flare',
      text:
        "While the Zone is active, all ally targets' All-Type RES PEN +20%. After her Ultimate, regenerates a fixed 240 Energy, again after every 4 Ultimates. Starts combat with 10 \"Syncopation\".",
    },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const me = (u: UnitState) => u.id === self.id;
    const team = (u: UnitState) => u.side === self.side && isTeamUnit(u);
    const foe = (u: UnitState) => u.side !== self.side;
    const zone = () => has(self, ZONE);

    // Her ATK without converted ATK: not what her own Skill gives, not what Robin's Ultimate gives her (lee 2026-12-23). Skill and A2 read this.
    const ownAtk = () => totalWithoutConversions(api, self, 'atk');

    // Skill: ATK for the whole team, live from her own ATK. Working out her total passes this very buff, so it needs notCountingItself.
    const share = ctx.param('skill', 'atkPct') + (ctx.eidolon >= 2 ? 0.12 : 0);
    const songAtk = notCountingItself(() => share * ownAtk() + ctx.param('skill', 'atkFlat'));
    api.addAura(self, 'astrayao.skill', team, [{ stat: 'atkFlat', conversion: true, value: () => (has(self, SONG) ? songAtk() : 0) }]);

    // Talent, A6 and E2: everything "Syncopation" does.
    const beat: StatModifier[] = [{ stat: 'dmgBoost', value: () => ctx.param('talent', 'perStack') * syncopation(self), when: { tags: ['basic'] } }];
    if (ctx.traces.a6) beat.push({ stat: 'dmgBoost', value: () => (syncopation(self) > 0 ? 0.4 : 0) });
    if (ctx.eidolon >= 2) beat.push({ stat: 'critDmg', value: () => Math.min(0.4, 0.04 * syncopation(self)) });
    api.addAura(self, 'astrayao.syncopation', team, beat);

    // Zone.
    api.addAura(self, 'astrayao.zone', foe, [{ stat: 'vulnerability', value: () => (zone() ? ctx.param('ult', 'vuln') : 0) }]);
    if (ctx.eidolon >= 6) api.addAura(self, 'astrayao.e6', team, [{ stat: 'resPen', value: () => (zone() ? 0.2 : 0) }]);

    if (ctx.traces.a2) {
      api.addAura(self, 'astrayao.a2', me, [
        { stat: 'critRate', value: 0.5 },
        { stat: 'critDmg', conversion: true, value: () => Math.min(2, 0.2 * Math.max(0, Math.floor((ownAtk() - 2000) / 200 + 1e-9))) },
      ]);
    }

    ctx.on('battleStart', () => {
      if (ctx.eidolon >= 6) gainSyncopation(ctx, 10);
      if (ctx.techniqueUsed) api.useAbility(self, 'skill', self);
    });

    onTeamAttack(ctx, () => gainSyncopation(ctx, 1));
    if (ctx.traces.a6) {
      ctx.on('beforeAction', ({ unit, slot }) => {
        if (unit.side === self.side && slot && BASIC_SLOTS.includes(slot)) gainSyncopation(ctx, 1);
      });
    }

    // E1: the attacker's True DMG, once everything the attack caused is known.
    const tallyOf = tallyAttacks(ctx, ({ total, attacker, struck }) => {
      const target = api.enemies(self).filter((f) => struck.has(f)).reduce<UnitState | undefined>((b, u) => (!b || u.hp > b.hp ? u : b), undefined);
      if (!target || !attacker || total <= 0) return;
      api.dealDamage({
        source: attacker, target, label: 'Her Drumbeat Moves the Stars (True DMG)', tags: ['trueDmg'], element: 'quantum', scaling: 'atk', multiplier: 0, fixedDamage: 0.24 * total,
      });
    });

    ctx.on('afterAttack', ({ unit, slot, hits, tags }) => {
      if (unit.side !== self.side || unit.kind !== 'character' || !self.alive || !zone()) return;
      const foes = attackedEnemies(self, hits);
      if (ctx.eidolon >= 1 && tags.includes('basic')) {
        const tally = tallyOf(unit);
        if (tally) {
          tally.attacker = unit;
          for (const f of foes) tally.struck.set(f, 1);
        }
      }
      if (!slot || !BASIC_SLOTS.includes(slot)) return;
      for (const target of foes) {
        api.dealDamage({ source: self, target, label: 'Astra Yao Zone', tags: ['additional'], element: 'quantum', scaling: 'atk', multiplier: ctx.param('ult', 'addl'), ownRecord: true });
      }
    });

    ctx.on('afterAction', ({ unit, slot, kind }) => {
      if (!me(unit) || slot !== 'ult' || kind !== 'ult') return;
      const n = Number(self.data[ULTS] ?? 0);
      self.data[ULTS] = n + 1;
      if (ctx.eidolon >= 6 && n % 4 === 0) api.gainEnergy(self, 240, { fixed: true });
      if (!hasPartner(ctx, ELLEN)) {
        api.gainEnergy(self, ctx.param('talent', 'energy'));
        return;
      }
      const ellen = linkPartner(ctx, ELLEN);
      if (ellen) linkAfterAstra(api, self, ellen);
    });
  },

  policy: astraPolicy,
};
