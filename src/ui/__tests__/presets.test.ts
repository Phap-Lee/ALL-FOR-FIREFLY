import { describe, expect, it } from "vitest";
import { emptySlot, type SlotConfig } from "../gear";
import {
  addPreset,
  applyPreset,
  defaultPresetFor,
  deletePreset,
  emptyStore,
  mergeStores,
  parseStore,
  presetsFor,
  renamePreset,
  setDefaultPreset,
  slotMatchesPreset,
  suggestName,
  switchCharacter,
  updatePreset,
} from "../presets";

const seeleGear: SlotConfig = {
  ...emptySlot(),
  characterId: "seele",
  eidolon: 2,
  lightConeId: "in-the-night",
  superimposition: 3,
  relicSet: "genius-of-brilliant-stars",
  planarSet: "rutilant-arena",
  mainStats: { body: "crit_dmg", feet: "spd", sphere: "dmg_bonus", rope: "atk_pct" },
  substatRolls: { crit_rate: 10, crit_dmg: 10, spd: 4 },
};

describe("build presets", () => {
  it("saves a slot's gear, and the first preset becomes the default", () => {
    const { store, preset } = addPreset(emptyStore(), seeleGear, "  Crit Seele ");
    expect(preset.name).toBe("Crit Seele");
    expect(preset.characterId).toBe("seele");
    expect(preset.build.lightConeId).toBe("in-the-night");
    expect(preset.build.substatRolls).toEqual({ crit_rate: 10, crit_dmg: 10, spd: 4 });
    expect(defaultPresetFor(store, "seele")?.id).toBe(preset.id);

    const second = addPreset(store, seeleGear, "Second");
    expect(defaultPresetFor(second.store, "seele")?.id).toBe(preset.id); // still the first one
  });

  it("is a copy: editing the slot afterwards does not change the preset", () => {
    const slot = { ...seeleGear, mainStats: { ...seeleGear.mainStats }, substatRolls: { ...seeleGear.substatRolls } };
    const { preset } = addPreset(emptyStore(), slot, "A");
    slot.substatRolls.crit_rate = 20;
    slot.mainStats.body = "atk_pct";
    expect(preset.build.substatRolls.crit_rate).toBe(10);
    expect(preset.build.mainStats.body).toBe("crit_dmg");
  });

  it("picking a character with a default preset loads its light cone, sets and stats", () => {
    const { store, preset } = addPreset(emptyStore(), seeleGear, "Crit Seele");
    // Slot 2 currently holds Bronya with her own gear; switch it to Seele.
    const bronya: SlotConfig = { ...emptySlot(), characterId: "bronya", lightConeId: "but-the-battle-isnt-over", eidolon: 6 };
    const next = switchCharacter(bronya, "seele", store);
    expect(next.characterId).toBe("seele");
    expect(next.presetId).toBe(preset.id);
    expect(next.lightConeId).toBe("in-the-night");
    expect(next.superimposition).toBe(3);
    expect(next.eidolon).toBe(2);
    expect(next.relicSet).toBe("genius-of-brilliant-stars");
    expect(next.planarSet).toBe("rutilant-arena");
    expect(next.mainStats.body).toBe("crit_dmg");
    expect(next.substatRolls).toEqual({ crit_rate: 10, crit_dmg: 10, spd: 4 });
  });

  it("picking a character with no preset keeps the slot's gear and clears the preset marker", () => {
    const { store } = addPreset(emptyStore(), seeleGear, "Crit Seele");
    const loaded = switchCharacter(emptySlot(), "seele", store);
    const next = switchCharacter(loaded, "bronya", store);
    expect(next.characterId).toBe("bronya");
    expect(next.presetId).toBeUndefined();
    expect(next.lightConeId).toBe("in-the-night");
  });

  it("tells when the slot was changed after loading, and update saves the change", () => {
    let { store, preset } = addPreset(emptyStore(), seeleGear, "Crit Seele");
    const loaded = applyPreset(emptySlot(), preset);
    expect(slotMatchesPreset(loaded, preset)).toBe(true);

    const edited = { ...loaded, substatRolls: { ...loaded.substatRolls, spd: 6 } };
    expect(slotMatchesPreset(edited, preset)).toBe(false);

    store = updatePreset(store, preset.id, edited);
    const updated = presetsFor(store, "seele")[0]!;
    expect(updated.build.substatRolls.spd).toBe(6);
    expect(updated.name).toBe("Crit Seele");
    expect(slotMatchesPreset(edited, updated)).toBe(true);
  });

  it("treats a missing substat as 0 rolls when comparing", () => {
    const { preset } = addPreset(emptyStore(), seeleGear, "A");
    const slot = applyPreset(emptySlot(), preset);
    expect(slotMatchesPreset({ ...slot, substatRolls: { ...slot.substatRolls, hp: 0 } }, preset)).toBe(true);
  });

  it("lists the default first, then A to Z", () => {
    let store = emptyStore();
    store = addPreset(store, seeleGear, "Zeta").store;
    store = addPreset(store, seeleGear, "Beta").store;
    const alpha = addPreset(store, seeleGear, "Alpha");
    store = alpha.store;
    expect(presetsFor(store, "seele").map((p) => p.name)).toEqual(["Zeta", "Alpha", "Beta"]);
    store = setDefaultPreset(store, alpha.preset.id);
    expect(presetsFor(store, "seele").map((p) => p.name)).toEqual(["Alpha", "Beta", "Zeta"]);
    expect(presetsFor(store, "bronya")).toEqual([]);
  });

  it("deleting the default hands it to the next preset, or clears it", () => {
    let store = emptyStore();
    const a = addPreset(store, seeleGear, "A");
    const b = addPreset(a.store, seeleGear, "B");
    store = deletePreset(b.store, a.preset.id);
    expect(defaultPresetFor(store, "seele")?.id).toBe(b.preset.id);
    store = deletePreset(store, b.preset.id);
    expect(defaultPresetFor(store, "seele")).toBeUndefined();
    expect(store.defaults).toEqual({});
  });

  it("renames, ignoring blank names", () => {
    const { store, preset } = addPreset(emptyStore(), seeleGear, "A");
    expect(renamePreset(store, preset.id, "  New name ").presets[0]!.name).toBe("New name");
    expect(renamePreset(store, preset.id, "   ").presets[0]!.name).toBe("A");
  });

  it("suggests a free name", () => {
    let store = emptyStore();
    expect(suggestName(store, "seele", "Seele")).toBe("Seele build");
    store = addPreset(store, seeleGear, "Seele build").store;
    expect(suggestName(store, "seele", "Seele")).toBe("Seele build 2");
  });

  it("refuses to save an empty slot", () => {
    expect(() => addPreset(emptyStore(), emptySlot(), "x")).toThrow();
  });

  it("round-trips through JSON and drops broken entries", () => {
    const { store, preset } = addPreset(emptyStore(), seeleGear, "A");
    expect(parseStore(JSON.stringify(store))).toEqual(store);
    expect(parseStore(null)).toEqual(emptyStore());
    expect(parseStore("not json")).toEqual(emptyStore());
    const broken = JSON.stringify({ presets: [preset, { id: "x" }, null], defaults: { seele: preset.id, bronya: "gone" } });
    const parsed = parseStore(broken);
    expect(parsed.presets).toHaveLength(1);
    expect(parsed.defaults).toEqual({ seele: preset.id });
  });

  it("turns an old preset file's substat totals into roll counts", () => {
    const { preset } = addPreset(emptyStore(), seeleGear, "A");
    const { substatRolls: _, ...oldBuild } = preset.build;
    const oldFile = JSON.stringify({ presets: [{ ...preset, build: { ...oldBuild, substats: { crit_rate: 0.15, spd: 6 } } }], defaults: {} });
    expect(parseStore(oldFile).presets[0]!.build.substatRolls).toEqual({ crit_rate: 5, spd: 3 });
  });

  it("import merges: same id is replaced, existing defaults win", () => {
    const mine = addPreset(emptyStore(), seeleGear, "Mine");
    const theirs = addPreset(emptyStore(), { ...seeleGear, characterId: "bronya" }, "Theirs");
    const extraSeele = addPreset(theirs.store, seeleGear, "Their Seele");
    const incoming = setDefaultPreset(extraSeele.store, extraSeele.preset.id);
    const { store, added } = mergeStores(mine.store, incoming);
    expect(added).toBe(2);
    expect(store.presets).toHaveLength(3);
    expect(store.defaults.seele).toBe(mine.preset.id);
    expect(store.defaults.bronya).toBe(theirs.preset.id);

    const renamed = renamePreset(mine.store, mine.preset.id, "Renamed");
    expect(mergeStores(mine.store, renamed).store.presets.map((p) => p.name)).toEqual(["Renamed"]);
  });
});
