/**
 * survival.ts — damage taken, healing and shields, built from SimResult.hpEvents.
 *
 * Two sides of the same records (see HpEvent in contract.ts):
 *   - what happened TO each ally (targetId): hits, shield soak, HP lost, heals received, HP curve
 *   - what each ally did FOR the team (sourceId): healing done, shields given, shield soak
 *
 * "Damage taken" is the damage after DEF, RES and DMG reduction, INCLUDING what shields soaked (confirmed
 * by lee 2026-12-22): the full hit. It then splits into what shields soaked and the HP lost.
 * (HP never drops below 1 here, so a hit bigger than the HP left loses less than it deals.)
 *
 * "Support" = effective healing (overheal left out) + damage the ally's shields actually soaked (confirmed by lee 2026-12-22).
 * Shield value GIVEN is shown too, but a shield nobody hits protects nothing, so it is not counted.
 */
import type { HpEvent, SimResult } from "./contract";
import { cycleOf } from "./metrics";

export interface AllySurvival {
  id: string;
  name: string;

  // ---- What happened to this ally ----
  /** Enemy hits that landed on it (shares sent to it by Fu Xuan's Matrix count too). */
  hitsTaken: number;
  /** DMG after mitigation, the part that shields soaked included. */
  damageTaken: number;
  /** Part of damageTaken that shields soaked (anyone's shields). */
  absorbed: number;
  /** HP actually lost to enemy hits. */
  hpLost: number;
  /** Part of damageTaken that was a teammate's hit sent to this ally (Fu Xuan). */
  distributedIn: number;
  /** HP this ally paid for its own abilities (Blade, Imbibitor Lunae...). Not damage taken. */
  hpConsumed: number;
  /** HP restored to this ally (overheal left out), from anyone. */
  healed: number;
  /** Lowest HP reached, as a fraction of Max HP. */
  lowestHpPct: number;
  /** damageTaken per cycle, index = cycle number. */
  takenByCycle: number[];
  /** Step series for the HP chart: [av, HP / Max HP]. */
  hpPct: [number, number][];

  // ---- What this ally did for the team ----
  /** Full healing, overheal included (the number some effects count). */
  healingDone: number;
  /** Healing that restored missing HP. */
  effectiveHealing: number;
  overheal: number;
  /** Total value of the shields it gave. */
  shieldsGiven: number;
  /** Damage its shields soaked. */
  shieldAbsorbed: number;
  /** effectiveHealing + shieldAbsorbed. */
  support: number;
  /** support per cycle. */
  supportByCycle: number[];
}

export interface SurvivalSummary {
  allies: AllySurvival[];
  teamTaken: number;
  teamHpLost: number;
  teamAbsorbed: number;
  teamHealing: number;
  teamShieldsGiven: number;
  teamSupport: number;
  /** Damage taken per AV of fight. */
  takenPerAv: number;
  /** Support (effective healing + shield soak) per AV of fight. */
  supportPerAv: number;
  /** Damage each enemy line position dealt to the team (after mitigation), by line index. */
  takenFromLine: Record<number, number>;
  /** True if anyone in the team healed or gave a shield. */
  anySupport: boolean;
}

export function summarizeSurvival(result: SimResult): SurvivalSummary {
  const maxAv = result.maxAv;
  const cycles = cycleOf(maxAv) + 1;
  const allyUnits = result.units.filter((u) => u.kind === "ally");
  const lineOf = new Map(result.units.filter((u) => u.kind === "enemy").map((u, i) => [u.id, u.line ?? i]));
  const records: HpEvent[] = (result.hpEvents ?? []).filter((e) => e.av <= maxAv).sort((a, b) => a.av - b.av);

  const byId = new Map<string, AllySurvival>();
  for (const a of allyUnits) {
    byId.set(a.id, {
      id: a.id,
      name: a.name,
      hitsTaken: 0,
      damageTaken: 0,
      absorbed: 0,
      hpLost: 0,
      distributedIn: 0,
      hpConsumed: 0,
      healed: 0,
      lowestHpPct: 1,
      takenByCycle: new Array(cycles).fill(0),
      hpPct: [[0, 1]],
      healingDone: 0,
      effectiveHealing: 0,
      overheal: 0,
      shieldsGiven: 0,
      shieldAbsorbed: 0,
      support: 0,
      supportByCycle: new Array(cycles).fill(0),
    });
  }

  const takenFromLine: Record<number, number> = {};
  for (const e of records) {
    const target = byId.get(e.targetId);
    const source = byId.get(e.sourceId);
    const c = cycleOf(e.av);
    if (target) {
      const pct = e.maxHp > 0 ? Math.max(0, Math.min(1, e.hpAfter / e.maxHp)) : 1;
      target.hpPct.push([e.av, pct]);
      target.lowestHpPct = Math.min(target.lowestHpPct, pct);
    }
    switch (e.kind) {
      case "hit": {
        if (target) {
          target.hitsTaken += 1;
          target.damageTaken += e.amount;
          target.hpLost += e.effective;
          if (e.distributed) target.distributedIn += e.amount;
          target.takenByCycle[c] = (target.takenByCycle[c] ?? 0) + e.amount;
        }
        const line = lineOf.get(e.sourceId);
        if (line !== undefined) takenFromLine[line] = (takenFromLine[line] ?? 0) + e.amount;
        break;
      }
      case "absorb":
        if (target) target.absorbed += e.amount;
        if (source) {
          source.shieldAbsorbed += e.amount;
          source.supportByCycle[c] = (source.supportByCycle[c] ?? 0) + e.amount;
        }
        break;
      case "heal":
        if (target) target.healed += e.effective;
        if (source) {
          source.healingDone += e.amount;
          source.effectiveHealing += e.effective;
          source.supportByCycle[c] = (source.supportByCycle[c] ?? 0) + e.effective;
        }
        break;
      case "shield":
        if (source) source.shieldsGiven += e.amount;
        break;
      case "cost":
        if (target) target.hpConsumed += e.amount;
        break;
      case "set":
        break;
    }
  }

  const allies = allyUnits.map((a) => byId.get(a.id)!);
  for (const a of allies) {
    a.overheal = a.healingDone - a.effectiveHealing;
    a.support = a.effectiveHealing + a.shieldAbsorbed;
    a.hpPct.push([maxAv, a.hpPct.at(-1)![1]]); // carry the line to the end of the fight
  }
  const sum = (f: (a: AllySurvival) => number) => allies.reduce((t, a) => t + f(a), 0);
  const teamTaken = sum((a) => a.damageTaken);
  const teamSupport = sum((a) => a.support);
  return {
    allies,
    teamTaken,
    teamHpLost: sum((a) => a.hpLost),
    teamAbsorbed: sum((a) => a.absorbed),
    teamHealing: sum((a) => a.effectiveHealing),
    teamShieldsGiven: sum((a) => a.shieldsGiven),
    teamSupport,
    takenPerAv: maxAv > 0 ? teamTaken / maxAv : 0,
    supportPerAv: maxAv > 0 ? teamSupport / maxAv : 0,
    takenFromLine,
    anySupport: allies.some((a) => a.healingDone > 0 || a.shieldsGiven > 0),
  };
}
