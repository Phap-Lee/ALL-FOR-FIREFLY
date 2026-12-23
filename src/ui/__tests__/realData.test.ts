import { describe, expect, it } from "vitest";
import { emptySlot } from "../gear";
import { dataNotes, realCatalog, realStats, toBuild } from "../realData";
import { CHARACTERS } from "../../kits";

describe("real kit data in the UI", () => {
  it("lists every registered character", () => {
    expect(realCatalog().characters.length).toBe(Object.keys(CHARACTERS).length);
  });

  it("maps gear to a CharacterBuild with the character's element DMG", () => {
    const kit = Object.values(CHARACTERS)[0]!;
    const b = toBuild({ ...emptySlot(), characterId: kit.id }, kit);
    expect(b.relicStats[`${kit.element}DmgBoost`]).toBeCloseTo(0.3888);
    expect(b.relicStats.critRate).toBeCloseTo(0.324 + 0.15);
    expect(b.relicStats.atkFlat).toBeCloseTo(352.8);
  });

  it("out-of-combat stats include base crit and minor traces", () => {
    const kit = Object.values(CHARACTERS)[0]!;
    const s = realStats({ ...emptySlot(), characterId: kit.id })!;
    const traceCr = kit.traces.minor.critRate ?? 0;
    expect(s.critRate).toBeCloseTo(0.05 + 0.324 + 0.15 + traceCr);
    expect(s.spd).toBeGreaterThan(kit.baseStats.spd);
  });

  it("shows Elation from traces and light cones", () => {
    expect(realStats({ ...emptySlot(), characterId: "sparxie" })!.elation).toBeCloseTo(0.28);
    expect(realStats({ ...emptySlot(), characterId: "sparxie", lightConeId: "mushy-shroomys-adventures" })!.elation).toBeCloseTo(0.4);
    expect(realStats({ ...emptySlot(), characterId: "seele" })!.elation).toBe(0);
  });

  it("collects data notes once per item", () => {
    const kit = Object.values(CHARACTERS)[0]!;
    const slot = { ...emptySlot(), characterId: kit.id };
    expect(dataNotes([slot, slot], ["training-dummy", "training-dummy"]).map((n) => n.name)).toEqual([kit.name, "Training Dummy (Lv95 elite)"]);
  });
});
