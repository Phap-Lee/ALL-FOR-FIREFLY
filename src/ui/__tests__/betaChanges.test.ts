import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, runFight } from "../adapter";
import { emptySlot, type SlotConfig } from "../gear";
import { addPreset, applyPreset, emptyStore, slotMatchesPreset, switchCharacter } from "../presets";
import { dataNotes, kitOf, realCatalog } from "../realData";
import { BETA_KITS, CHARACTERS } from "../../kits";

const slot = (characterId: string, more: Partial<SlotConfig> = {}): SlotConfig => ({ ...emptySlot(), characterId, ...more });

describe("Beta changes checkbox", () => {
  it("is there for the characters with a beta rework, who are in the picker once", () => {
    const { characters } = realCatalog();
    expect(characters.filter((c) => c.betaVersion).map((c) => c.id).sort()).toEqual(["boothill", "lingsha", "luocha", "rappa"]);
    expect(characters.filter((c) => c.name.startsWith("Luocha"))).toHaveLength(1);
    expect(characters.find((c) => c.id === "luocha")!.unreleased).toBe(false);
  });

  it("switches between the live kit and the rework, and does nothing for other characters", () => {
    expect(kitOf(slot("rappa"))).toBe(CHARACTERS.rappa);
    expect(kitOf(slot("rappa", { beta: true }))).toBe(BETA_KITS.rappa);
    expect(kitOf(slot("seele", { beta: true }))).toBe(CHARACTERS.seele);
    expect(kitOf(emptySlot())).toBeUndefined();
  });

  it("reaches the fight and the data notes", () => {
    const total = (beta: boolean) => runFight([slot("trailblazer-finality"), slot("rappa", { beta })], DEFAULT_SETTINGS).result.events.reduce((n, e) => n + (e.actorId === "rappa" ? e.damage : 0), 0);
    expect(total(true)).toBeGreaterThan(total(false));
    expect(dataNotes([slot("rappa")], [])[0]!.status).toBe("live");
    expect(dataNotes([slot("rappa", { beta: true })], [])[0]!.status).toBe("beta");
  });

  it("is saved with a build preset, and off for a newly picked character", () => {
    const on = slot("luocha", { beta: true });
    const { preset } = addPreset(emptyStore(), on, "beta");
    expect(applyPreset(slot("luocha"), preset).beta).toBe(true);
    expect(slotMatchesPreset(on, preset)).toBe(true);
    expect(slotMatchesPreset(slot("luocha"), preset)).toBe(false);
    expect(switchCharacter(on, "lingsha", emptyStore()).beta).toBe(false);
  });
});
