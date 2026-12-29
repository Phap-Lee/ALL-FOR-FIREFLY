import { describe, expect, it } from "vitest";
import type { SimEvent } from "../contract";
import { DEFAULT_SETTINGS, getCatalog, runFight } from "../adapter";
import { byDamageType, sourceName } from "../damageTypes";
import { emptySlot } from "../gear";
import { summarize } from "../metrics";

describe("byDamageType", () => {
  const event = (av: number, actorId: string, parts: SimEvent["parts"]): SimEvent => ({
    av, actorId, action: "skill", targetIds: ["e"], damage: parts!.reduce((s, p) => s + p.damage, 0), parts,
  });
  const types = byDamageType(
    [
      event(50, "a", [{ type: "skill", label: "A Slash", damage: 100 }, { type: "superBreak", label: "B Super Break", damage: 300 }]),
      event(200, "a", [{ type: "skill", label: "A Slash", damage: 200 }]),
      event(200, "c", [{ type: "skill", label: "C Kick", damage: 400 }]),
    ],
    250,
  );

  it("adds up each type, in a fixed order, with its share, cycles and line", () => {
    expect(types.map((t) => [t.type, t.damage, t.share])).toEqual([["skill", 700, 0.7], ["superBreak", 300, 0.3]]);
    expect(types[0]!.byCycle).toEqual([100, 600]);
    expect(types[1]!.cumulative).toEqual([[0, 0], [50, 300], [250, 300]]);
  });
  it("lists the abilities behind a type, most damage first", () => {
    expect(types[0]!.sources).toMatchObject([
      { actorId: "c", label: "C Kick", damage: 400 },
      { actorId: "a", label: "A Slash", damage: 300 },
    ]);
  });
  it("names an ability without the character's own name, and says which slot it is when the type does not", () => {
    expect(sourceName({ label: "Aglaea Seam Stitch", slot: "talent" }, "additional", "Aglaea")).toBe("Seam Stitch (Talent)");
    expect(sourceName({ label: "Fugue Talent Super Break" }, "superBreak", "Firefly")).toBe("Fugue Talent Super Break");
    expect(sourceName({ label: "Seele Sheathed Blade", slot: "skill" }, "skill", "Seele")).toBe("Sheathed Blade");
  });
});

describe("every character's damage has a type", () => {
  const { characters } = getCatalog();
  const cases = characters.flatMap((c) => [[c.id, false], ...(c.betaVersion ? [[c.id, true]] : [])] as [string, boolean][]);
  it.each(cases)("%s (beta changes: %s)", (id, beta) => {
    const team = ["trailblazer-finality", id, "fugue", "kafka"].filter((x, i, all) => all.indexOf(x) === i);
    const slots = team.map((characterId) => ({ ...emptySlot(), characterId, eidolon: 6, beta: characterId === id && beta }));
    const { result } = runFight(slots, { ...DEFAULT_SETTINGS, cycles: 2 });
    for (const a of summarize(result).allies) {
      const { other, ...typed } = a.damageByType;
      expect(other ?? 0).toBe(0);
      const sum = Object.values(typed).reduce((s, d) => s + d, 0);
      expect(Math.abs(sum - a.totalDamage)).toBeLessThanOrEqual(1e-9 * Math.max(1, a.totalDamage));
    }
  });
});

describe("summons and Counters have their own type", () => {
  const typesOf = (id: string, mates: string[] = []) => {
    const slots = [id, ...mates].map((characterId) => ({ ...emptySlot(), characterId, eidolon: 0 }));
    const { result } = runFight(slots, DEFAULT_SETTINGS);
    return summarize(result).allies.find((a) => a.id === id)!.damageByType;
  };
  // Dan Heng's Souldragon belongs to the Bondmate, but its attack is his.
  it.each([["jingyuan", []], ["topaz", []], ["lingsha", []], ["ellen", []], ["permansorterrae", ["seele"]]] as [string, string[]][])("%s: Summon", (id, mates) => {
    const types = typesOf(id, mates);
    expect(types.summon).toBeGreaterThan(0);
    expect(types.followUp ?? 0).toBe(0);
  });
  it.each(["clara", "march7th", "yunli"])("%s: Counter", (id) => {
    const types = typesOf(id);
    expect(types.counter).toBeGreaterThan(0);
    expect(types.followUp ?? 0).toBe(0);
  });
});
