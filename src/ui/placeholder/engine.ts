/**
 * PLACEHOLDER ENGINE — a stand-in until src/engine/index.ts exists.
 *
 * It is deliberately small, but the core turn loop is the real HSR model,
 * so it is a useful study aid:
 *
 *   Each unit's "action gauge" starts at 10,000. A unit with SPD S needs
 *   10000 / S Action Value to reach its turn. The unit with the lowest
 *   remaining AV acts next; then its gauge resets to 10000 / S again.
 *   Example: SPD 134 → acts every 74.6 AV → 2 turns in the 150-AV first cycle.
 *
 * What is SIMPLIFIED or GUESSED here (the real engine will do these properly):
 *   - Kits are generic archetypes with invented multipliers.
 *   - Crit is the expected value: 1 + min(CR, 100%) × CD.
 *   - Buff durations are converted to a fixed AV window instead of counting turns.
 *   - No toughness/break, no set effects, no light cone passives, no DoT.
 *   - Everyone starts with 50% energy (GUESS).
 */
import type { SimEvent, SimResult, SimUnit, ActionKind } from "../contract";
import type { FinalStats } from "../gear";

export interface PlaceholderMember {
  id: string;
  characterId: string;
  name: string;
  stats: FinalStats;
}

export interface PlaceholderEnemies {
  count: number;
  level: number;
  /** True = weak to the attacker's element (0% RES), false = 20% RES. */
  weak: boolean;
  spd: number;
}

type Shape = "single" | "blast" | "aoe";
interface Hit { mult: number; shape: Shape }
interface Archetype {
  energy: number;
  basic: Hit;
  skill?: Hit;
  ult?: Hit;
  /** What the skill/ult does besides damage. */
  skillBuff?: Buff;
  ultBuff?: Buff;
  /** Use skill when skill points ≥ this. Infinity = always basic. */
  skillAtSp: number;
}
interface Buff { stat: "atkPct" | "dmgPct" | "vuln" | "defShred"; value: number; turns: number }

const ARCHETYPES: Record<string, Archetype> = {
  ph_hunt: { energy: 120, basic: { mult: 1, shape: "single" }, skill: { mult: 2.5, shape: "single" }, ult: { mult: 4.25, shape: "single" }, skillAtSp: 1 },
  ph_erudition: { energy: 140, basic: { mult: 1, shape: "single" }, skill: { mult: 1.5, shape: "blast" }, ult: { mult: 2.2, shape: "aoe" }, skillAtSp: 1 },
  ph_harmony: { energy: 110, basic: { mult: 1, shape: "single" }, skillBuff: { stat: "atkPct", value: 0.4, turns: 3 }, ultBuff: { stat: "dmgPct", value: 0.25, turns: 2 }, skillAtSp: 1 },
  ph_nihility: { energy: 120, basic: { mult: 1, shape: "single" }, skill: { mult: 1.2, shape: "single" }, skillBuff: { stat: "vuln", value: 0.2, turns: 2 }, ult: { mult: 1.2, shape: "aoe" }, ultBuff: { stat: "defShred", value: 0.2, turns: 2 }, skillAtSp: 2 },
  ph_abundance: { energy: 100, basic: { mult: 1, shape: "single" }, skillAtSp: Infinity },
  ph_preservation: { energy: 120, basic: { mult: 1, shape: "single" }, ult: { mult: 1.5, shape: "aoe" }, skillAtSp: Infinity },
};
const FALLBACK: Archetype = { energy: 120, basic: { mult: 1, shape: "single" }, skill: { mult: 2, shape: "single" }, ult: { mult: 3, shape: "single" }, skillAtSp: 1 };

interface ActiveBuff { stat: Buff["stat"]; value: number; expiresAv: number }

export function simulatePlaceholder(input: {
  team: PlaceholderMember[];
  enemies: PlaceholderEnemies;
  maxAv: number;
}): SimResult {
  const { team, enemies, maxAv } = input;
  const enemyIds = Array.from({ length: enemies.count }, (_, i) => `enemy_${i + 1}`);
  const units: SimUnit[] = [
    ...team.map((m) => ({ id: m.id, name: m.name, kind: "ally" as const })),
    ...enemyIds.map((id, i) => ({ id, name: `Enemy ${i + 1}`, kind: "enemy" as const })),
  ];

  // Turn order state: AV at which each unit next acts.
  const actors = [
    ...team.map((m) => ({ id: m.id, spd: m.stats.spd, nextAv: 10000 / m.stats.spd })),
    ...enemyIds.map((id) => ({ id, spd: enemies.spd, nextAv: 10000 / enemies.spd })),
  ];
  const energy = new Map(team.map((m) => [m.id, kit(m).energy * 0.5]));
  let sp = 3;
  const buffs: ActiveBuff[] = [];
  const events: SimEvent[] = [];

  const buffTotal = (stat: Buff["stat"], av: number) =>
    buffs.filter((b) => b.stat === stat && b.expiresAv >= av).reduce((s, b) => s + b.value, 0);

  function targetsFor(shape: Shape): { id: string; mult: number }[] {
    if (shape === "aoe") return enemyIds.map((id) => ({ id, mult: 1 }));
    if (shape === "blast") return enemyIds.slice(0, 3).map((id, i) => ({ id, mult: i === 0 ? 1 : 0.5 }));
    return enemyIds.slice(0, 1).map((id) => ({ id, mult: 1 }));
  }

  function damage(m: PlaceholderMember, hit: Hit, av: number): { total: number; targets: string[] } {
    const s = m.stats;
    const atk = s.atk + baseAtkBuff(m, av);
    const dmgBonus = 1 + s.dmgBonus + buffTotal("dmgPct", av);
    const crit = 1 + Math.min(Math.max(s.critRate, 0), 1) * s.critDmg;
    const defMult = (80 + 20) / ((enemies.level + 20) * (1 - buffTotal("defShred", av)) + (80 + 20));
    const resMult = enemies.weak ? 1 : 0.8;
    const vuln = 1 + buffTotal("vuln", av);
    const toughness = 0.9; // enemies are never broken in the placeholder
    const perTarget = atk * dmgBonus * crit * defMult * resMult * vuln * toughness;
    const targets = targetsFor(hit.shape);
    return { total: targets.reduce((sum, t) => sum + perTarget * hit.mult * t.mult, 0), targets: targets.map((t) => t.id) };
  }

  // ATK% buffs apply to the character's base ATK; we approximate base as 60% of final ATK.
  function baseAtkBuff(m: PlaceholderMember, av: number): number {
    return m.stats.atk * 0.6 * buffTotal("atkPct", av);
  }

  function gainEnergy(m: PlaceholderMember, amount: number) {
    const k = kit(m);
    energy.set(m.id, Math.min(k.energy, energy.get(m.id)! + amount * m.stats.energyRegen));
  }

  function applyBuff(buff: Buff | undefined, m: PlaceholderMember, av: number) {
    if (buff) buffs.push({ stat: buff.stat, value: buff.value, expiresAv: av + buff.turns * (10000 / m.stats.spd) });
  }

  function act(m: PlaceholderMember, kind: ActionKind, hit: Hit | undefined, av: number, label: string) {
    const d = hit ? damage(m, hit, av) : { total: 0, targets: [] };
    events.push({ av, actorId: m.id, action: kind, targetIds: d.targets, damage: d.total, label });
  }

  function checkUlts(av: number) {
    for (const m of team) {
      const k = kit(m);
      if (energy.get(m.id)! >= k.energy) {
        energy.set(m.id, 0);
        applyBuff(k.ultBuff, m, av);
        act(m, "ult", k.ult, av, "Ultimate");
        gainEnergy(m, 5);
      }
    }
  }

  // Main loop: pick the unit with the lowest next-action AV until the fight ends.
  for (let guard = 0; guard < 10000; guard++) {
    actors.sort((a, b) => a.nextAv - b.nextAv);
    const next = actors[0];
    if (!next || next.nextAv > maxAv) break;
    const av = next.nextAv;
    const member = team.find((m) => m.id === next.id);

    if (member) {
      const k = kit(member);
      if (sp >= k.skillAtSp) {
        sp -= 1;
        applyBuff(k.skillBuff, member, av);
        act(member, "skill", k.skill, av, "Skill");
        gainEnergy(member, 30);
      } else {
        sp = Math.min(5, sp + 1);
        act(member, "basic", k.basic, av, "Basic ATK");
        gainEnergy(member, 20);
      }
    } else {
      events.push({ av, actorId: next.id, action: "enemy", targetIds: [], damage: 0, label: "Enemy turn" });
    }
    checkUlts(av);
    next.nextAv += 10000 / next.spd;
  }

  return { maxAv, units, events };
}

function kit(m: PlaceholderMember): Archetype {
  return ARCHETYPES[m.characterId] ?? FALLBACK;
}
