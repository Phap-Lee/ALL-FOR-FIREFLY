import { describe, expect, it } from "vitest";
import { emptySlot, type SlotConfig } from "../gear";
import { DEFAULT_SETTINGS, runFight } from "../adapter";
import { summarizeSurvival } from "../survival";
import type { SimResult } from "../contract";

describe("summarizeSurvival (hand-made records)", () => {
  const result: SimResult = {
    maxAv: 250,
    units: [
      { id: "tank", name: "Tank", kind: "ally" },
      { id: "dps", name: "DPS", kind: "ally" },
      { id: "e1", name: "Mob", kind: "enemy", line: 0 },
    ],
    events: [],
    hpEvents: [
      { av: 10, kind: "shield", sourceId: "tank", targetId: "dps", amount: 500, effective: 500, hpAfter: 1000, maxHp: 1000 },
      { av: 60, kind: "absorb", sourceId: "tank", targetId: "dps", amount: 500, effective: 500, hpAfter: 1000, maxHp: 1000 },
      { av: 60, kind: "hit", sourceId: "e1", targetId: "dps", amount: 800, effective: 300, hpAfter: 700, maxHp: 1000 },
      { av: 200, kind: "heal", sourceId: "tank", targetId: "dps", amount: 400, effective: 300, hpAfter: 1000, maxHp: 1000 },
      { av: 220, kind: "cost", sourceId: "dps", targetId: "dps", amount: 100, effective: 100, hpAfter: 900, maxHp: 1000 },
      { av: 300, kind: "hit", sourceId: "e1", targetId: "dps", amount: 999, effective: 999, hpAfter: 1, maxHp: 1000 }, // after the fight
    ],
  };
  const s = summarizeSurvival(result);
  const dps = s.allies.find((a) => a.id === "dps")!;
  const tank = s.allies.find((a) => a.id === "tank")!;

  it("splits damage taken into shield soak and HP lost", () => {
    expect(dps.hitsTaken).toBe(1);
    expect(dps.damageTaken).toBe(800);
    expect(dps.absorbed).toBe(500);
    expect(dps.hpLost).toBe(300);
    expect(dps.takenByCycle).toEqual([800, 0]);
    expect(s.takenFromLine[0]).toBe(800);
  });

  it("credits heals and shield soak to the giver, overheal apart", () => {
    expect(tank.effectiveHealing).toBe(300);
    expect(tank.overheal).toBe(100);
    expect(tank.shieldsGiven).toBe(500);
    expect(tank.shieldAbsorbed).toBe(500);
    expect(tank.support).toBe(800);
    expect(tank.supportByCycle).toEqual([500, 300]);
    expect(s.supportPerAv).toBeCloseTo(800 / 250);
  });

  it("keeps HP cost out of damage taken and tracks the HP curve", () => {
    expect(dps.hpConsumed).toBe(100);
    expect(dps.lowestHpPct).toBeCloseTo(0.7);
    expect(dps.hpPct.at(-1)).toEqual([250, 0.9]);
  });
});

describe("real fight: Gepard shields, Luocha heals", () => {
  const slots: SlotConfig[] = [
    { ...emptySlot(), characterId: "gepard" },
    { ...emptySlot(), characterId: "luocha" },
    { ...emptySlot(), characterId: "seele" },
    emptySlot(),
  ];
  const { result } = runFight(slots, { ...DEFAULT_SETTINGS, cycles: 6 });
  const s = summarizeSurvival(result);

  it("records hits, shields, shield soak and heals", () => {
    const kinds = new Set((result.hpEvents ?? []).map((e) => e.kind));
    for (const k of ["hit", "shield", "absorb", "heal"]) expect(kinds).toContain(k);
    expect(s.teamTaken).toBeGreaterThan(0);
    expect(s.allies.find((a) => a.id === "gepard")!.shieldAbsorbed).toBeGreaterThan(0);
    expect(s.allies.find((a) => a.id === "luocha")!.effectiveHealing).toBeGreaterThan(0);
  });

  it("damage taken = shield soak + HP lost (no ally was near 1 HP)", () => {
    expect(s.teamAbsorbed + s.teamHpLost).toBeCloseTo(s.teamTaken, 0);
  });

  it("matches the per-ally damage on enemy attack events", () => {
    const fromEvents = result.events.reduce((t, e) => t + Object.values((e as { damageTaken?: Record<string, number> }).damageTaken ?? {}).reduce((a, b) => a + b, 0), 0);
    expect(s.teamHpLost).toBeCloseTo(fromEvents, 0);
  });
});
