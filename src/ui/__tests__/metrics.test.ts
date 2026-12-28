import { describe, expect, it } from "vitest";
import { avForCycles, cycleOf, cycleStarts, summarize } from "../metrics";
import { turnLabel } from "../actionType";
import type { SimResult, TurnMark } from "../contract";

describe("Memory of Chaos cycles", () => {
  it("cycle 0 is 150 AV, later cycles 100 AV", () => {
    expect(avForCycles(1)).toBe(150);
    expect(avForCycles(5)).toBe(550);
    expect(cycleStarts(550)).toEqual([0, 150, 250, 350, 450]);
  });
  it("an event on a boundary belongs to the earlier cycle", () => {
    expect(cycleOf(0)).toBe(0);
    expect(cycleOf(150)).toBe(0);
    expect(cycleOf(150.01)).toBe(1);
    expect(cycleOf(250)).toBe(1);
    expect(cycleOf(251)).toBe(2);
  });
});

describe("summarize", () => {
  const result: SimResult = {
    maxAv: 250,
    units: [
      { id: "a", name: "A", kind: "ally" },
      { id: "b", name: "B", kind: "ally" },
      { id: "e", name: "E", kind: "enemy" },
    ],
    events: [
      { av: 50, actorId: "a", action: "skill", targetIds: ["e"], damage: 1000 },
      { av: 60, actorId: "e", action: "enemy", targetIds: ["a"], damage: 9999 },
      { av: 100, actorId: "b", action: "skill", targetIds: ["a"], damage: 0 },
      { av: 200, actorId: "a", action: "ult", targetIds: ["e"], damage: 3000, parts: [{ type: "ult", label: "A Boom", damage: 2000 }, { type: "superBreak", label: "B Super Break", damage: 1000 }] },
      { av: 200, actorId: "a", action: "followup", targetIds: ["e"], damage: 1000 },
      { av: 300, actorId: "a", action: "basic", targetIds: ["e"], damage: 5000 }, // after the fight, ignored
    ],
  };
  const s = summarize(result);

  it("divides by the fight length, not by the last hit", () => {
    expect(s.teamDamage).toBe(5000);
    expect(s.teamDpav).toBe(20);
    expect(s.allies[0]!.dpav).toBe(20);
  });
  it("ignores enemy damage and counts turns", () => {
    expect(s.allies[0]!.actions).toBe(3);
    expect(s.allies[1]!.actions).toBe(1);
    expect(s.allies[1]!.totalDamage).toBe(0);
  });
  it("splits damage by cycle and by damage type", () => {
    expect(s.allies[0]!.damageByCycle).toEqual([1000, 4000]);
    expect(s.allies[0]!.damageByType).toEqual({ ult: 2000, superBreak: 1000, other: 2000 }); // no `parts` = other
    expect(s.allies[0]!.share).toBe(1);
  });

  it("puts turn starts and ends between the actions, and counts them nowhere", () => {
    const mark = (phase: "start" | "end", at: number, av: number, kind: TurnMark["kind"] = "turn"): TurnMark => ({ av, kind, phase, actorId: "a", name: "A", at });
    // Event 1 is an enemy attack: not shown, but it still counts for the places.
    const marked = summarize({ ...result, turnMarks: [mark("start", 0, 50), mark("end", 1, 50), mark("start", 4, 200, "extraTurn"), mark("end", 5, 200, "extraTurn")] });
    expect(marked.timelineRows.map((r) => (r.type === "turn" ? turnLabel(r.mark) : r.event.action))).toEqual([
      "A's turn starts", "skill", "A's turn ends", "skill", "ult", "A's extra turn starts", "followup", "A's extra turn ends",
    ]);
    expect(turnLabel({ ...mark("start", 0, 0), name: "Summer Songbirds" })).toBe("Summer Songbirds' turn starts");
    expect({ ...marked, timelineRows: [] }).toEqual({ ...s, timelineRows: [] });
  });
});
