import { describe, expect, it } from "vitest";
import { actionTypeName, timelineLabel } from "../actionType";
import type { SimEvent } from "../contract";
import { DEFAULT_SETTINGS, runFight } from "../adapter";
import { emptySlot } from "../gear";
import { CHARACTERS } from "../../kits";

const ev = (over: Partial<SimEvent>): SimEvent => ({ av: 0, actorId: "x", action: "other", targetIds: [], damage: 0, ...over });

describe("timeline action type labels", () => {
  it("names abilities by slot", () => {
    expect(timelineLabel(ev({ action: "skill", slot: "skill", label: "Seele Sheathed Blade" }))).toBe("Seele Sheathed Blade (Skill)");
    expect(timelineLabel(ev({ action: "basic", slot: "enhancedBasic", label: "X Y" }))).toBe("X Y (Enhanced Basic ATK)");
    expect(timelineLabel(ev({ action: "ult", slot: "ult", label: "Bronya The Belobog March" }))).toBe("Bronya The Belobog March (Ultimate)");
  });

  it("names queued follow-ups and technique openers by tag", () => {
    expect(timelineLabel(ev({ action: "followup", tags: ["followUp"], label: "Feixiao Thunderhunt" }))).toBe("Feixiao Thunderhunt (Follow-up)");
    expect(timelineLabel(ev({ action: "other", tags: ["technique"], label: "Feixiao Stormborn" }))).toBe("Feixiao Stormborn (Technique)");
    expect(timelineLabel(ev({ action: "followup", tags: ["skill"], label: "Seele Auto-Skill" }))).toBe("Seele Auto-Skill");
  });

  it("merges with an existing bracket and skips repeats", () => {
    expect(timelineLabel(ev({ action: "followup", tags: ["followUp"], label: "Feixiao Thunderhunt (from Skill)" }))).toBe("Feixiao Thunderhunt (Follow-up, from Skill)");
    expect(timelineLabel(ev({ action: "other", tags: ["technique"], label: "Seele Technique" }))).toBe("Seele Technique");
    expect(timelineLabel(ev({ action: "break", label: "Quantum Weakness Break" }))).toBe("Quantum Weakness Break");
    expect(timelineLabel(ev({ action: "dot", label: "Wind Shear" }))).toBe("Wind Shear (DoT)");
  });

  it("says which ally an ability was aimed at", () => {
    expect(timelineLabel(ev({ action: "skill", slot: "skill", label: "Bronya Combat Redeployment", allyTarget: "Seele" }))).toBe("Bronya Combat Redeployment (Skill, on Seele)");
    expect(timelineLabel(ev({ action: "skill", slot: "skill", label: "Welt X", allyTarget: "Seele", extraTurn: true }))).toBe("Welt X (Skill, Extra Turn, on Seele)");
    expect(timelineLabel(ev({ action: "ult", slot: "ult", label: "A Ult (free)", allyTarget: "B" }))).toBe("A Ult (Ultimate, on B, free)");
    const labels = (...ids: string[]) => {
      const { result } = runFight(ids.map((id) => ({ ...emptySlot(), characterId: id })), DEFAULT_SETTINGS);
      return result.events.map(timelineLabel);
    };
    const team = labels("seele", "bronya", "tingyun");
    expect(team).toContain("Bronya Combat Redeployment (Skill, on Seele)");
    expect(team.some((l) => /^Tingyun Amidst the Rejoicing Clouds \(Ultimate, on (Seele|Bronya)\)$/.test(l))).toBe(true);
    // Abilities for the whole team or for enemies name nobody.
    expect(team).toContain("Bronya The Belobog March (Ultimate)");
    expect(team).toContain("Seele Sheathed Blade (Skill)");
  });

  it("marks extra turns", () => {
    expect(actionTypeName(ev({ action: "skill", slot: "skill", extraTurn: true }))).toBe("Skill, Extra Turn");
    expect(actionTypeName(ev({ action: "followup", tags: ["skill"] }))).toBe("Skill");
    expect(actionTypeName(ev({ action: "elation", slot: "elationSkill" }))).toBe("Elation Skill");
    expect(actionTypeName(ev({ action: "elation", slot: "elationSkill", extraTurn: true }))).toBe("Elation Skill, Extra Turn");
  });

  it("every ally action from the real engine gets a type", () => {
    // Every character in one fight: every ally action must get a type. Slower with every new character, hence the
    // longer time limit (the default is 5 seconds).
    const slots = Object.keys(CHARACTERS).map((id) => ({ ...emptySlot(), characterId: id }));
    const { result } = runFight(slots, DEFAULT_SETTINGS);
    const allyIds = new Set(result.units.filter((u) => u.kind === "ally").map((u) => u.id));
    for (const e of result.events.filter((x) => allyIds.has(x.actorId))) expect(actionTypeName(e)).toBeDefined();
    // Exact labels from a small team (the whole-roster fight ends too fast to show every Feixiao action).
    const small = runFight(["seele", "feixiao", "bronya"].map((id) => ({ ...emptySlot(), characterId: id })), DEFAULT_SETTINGS).result;
    const smallAllies = new Set(small.units.filter((u) => u.kind === "ally").map((u) => u.id));
    const labels = small.events.filter((e) => smallAllies.has(e.actorId)).map(timelineLabel);
    expect(labels).toContain("Seele Sheathed Blade (Skill)");
    expect(labels).toContain("Feixiao Thunderhunt (Follow-up)");
    expect(labels).toContain("Feixiao Thunderhunt (Follow-up, from Skill)");
    expect(labels).toContain("Feixiao Stormborn (Technique)");
    expect(labels).toContain("Seele Phantom Illusion (Technique)");
  }, 30_000);
});
