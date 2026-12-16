import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, runFight } from "../adapter";
import { emptySlot } from "../gear";
import { summarize } from "../metrics";

describe("runFight with the real engine", () => {
  const slots = [
    { ...emptySlot(), characterId: "seele", lightConeId: "in-the-night" },
    emptySlot(),
    { ...emptySlot(), characterId: "bronya" },
    emptySlot(),
  ];
  const run = runFight(slots, DEFAULT_SETTINGS);
  const s = summarize(run.result);

  it("simulates the configured number of cycles", () => {
    expect(run.result.maxAv).toBe(550);
  });
  it("colours follow the slot even with empty slots in between", () => {
    expect(run.slotOf["seele"]).toBe(0);
    expect(run.slotOf["bronya"]).toBe(2);
  });
  it("produces damage for the DPS", () => {
    const seele = s.allies.find((a) => a.id === "seele")!;
    expect(seele.totalDamage).toBeGreaterThan(0);
    expect(seele.actions).toBeGreaterThan(3);
  });
  it("an empty team returns an empty result instead of throwing", () => {
    expect(runFight([emptySlot()], DEFAULT_SETTINGS).result.events).toEqual([]);
  });
});
