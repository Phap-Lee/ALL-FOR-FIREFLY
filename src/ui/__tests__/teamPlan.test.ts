import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, normalizeSettings, runFight, type FightSettings } from "../adapter";
import { timelineLabel, turnLabel } from "../actionType";
import { emptySlot, type SlotConfig } from "../gear";
import { addPreset, applyPreset, emptyStore, slotMatchesPreset, switchCharacter } from "../presets";
import { realCatalog, toBuild } from "../realData";
import { Battle } from "../../engine";
import { CHARACTERS, ENEMIES } from "../../kits";
import { activeBuffTarget, activeTargets, activeUltOrder, allowsSecondTarget, automaticUltOrder, buffTargetSlots, cleanUltOrder, finalityLeaderSlot, moveUlt, ultOrderFor, type Lineup } from "../teamPlan";

const catalog = realCatalog();
const lineup = (...ids: (string | null)[]): Lineup => ids.map((id) => catalog.characters.find((c) => c.id === id));
const slot = (characterId: string | null, more: Partial<SlotConfig> = {}): SlotConfig => ({ ...emptySlot(), characterId, ...more });
const HUGE = [{ enemyId: "training-dummy", respawn: false, hp: 1e12 }];
const settings = (more: Partial<FightSettings> = {}): FightSettings => ({ ...DEFAULT_SETTINGS, enemies: HUGE, ...more });

describe("Finality Leader", () => {
  it("is the first Finality character in the lineup, wherever it stands", () => {
    expect(finalityLeaderSlot(lineup("trailblazer-finality", "seele"))).toBe(0);
    expect(finalityLeaderSlot(lineup("seele", null, "trailblazer-finality"))).toBe(2);
    expect(finalityLeaderSlot(lineup("seele", null))).toBeUndefined();
  });

  it("the timeline shows the Finality Skill and where Finality Chorus starts and ends", () => {
    const { result } = runFight([slot("trailblazer-finality"), slot("seele")], settings());
    const skill = result.events.find((e) => e.slot === "finalitySkill")!;
    expect(timelineLabel(skill)).toBe("Trailblazer (Finality) Contratemporal Traversal (Finality Skill)");
    expect(new Set((result.turnMarks ?? []).filter((m) => m.kind === "chorus").map(turnLabel))).toEqual(new Set(["Finality Chorus starts", "Finality Chorus ends"]));
  });
});

describe("buff target", () => {
  const team = lineup("bronya", null, "blade", "luocha");

  it("offers every other slot with a character in it", () => {
    expect(buffTargetSlots(team, 0)).toEqual([2, 3]);
    expect(buffTargetSlots(team, 3)).toEqual([0, 2]);
  });

  it("falls back to automatic when the picked slot is empty", () => {
    expect(activeBuffTarget(team, 0, 2)).toBe(2);
    expect(activeBuffTarget(team, 0, 1)).toBeUndefined();
    expect(activeBuffTarget(team, 0, undefined)).toBeUndefined();
  });

  it("reaches the engine as the right teammate, also with an empty slot in between", () => {
    const skillTargets = (buffTarget?: number) =>
      new Set(
        runFight([slot("bronya", { buffTarget }), slot(null), slot("blade"), slot("luocha")], settings())
          .result.events.filter((e) => e.actorId === "bronya" && e.slot === "skill").map((e) => e.targetIds[0]),
      );
    expect(skillTargets()).toEqual(new Set(["luocha"])); // highest ATK
    expect(skillTargets(2)).toEqual(new Set(["blade"]));
    expect(skillTargets(1)).toEqual(new Set(["luocha"])); // empty slot = automatic
  });

  it("belongs to the team, not to a build preset", () => {
    const bronya = slot("bronya", { buffTarget: 2 });
    const { preset } = addPreset(emptyStore(), bronya, "speed");
    expect(preset.build).not.toHaveProperty("buffTarget");
    expect(applyPreset(slot("bronya", { buffTarget: 3 }), preset).buffTarget).toBe(3);
    expect(slotMatchesPreset({ ...bronya, buffTarget: 1 }, preset)).toBe(true);
  });

  it("stays when you switch the support, so you can compare two of them", () => {
    expect(switchCharacter(slot("bronya", { buffTarget: 2 }), "sunday", emptyStore()).buffTarget).toBe(2);
  });
});

describe("Himeko • Nova: who uses the Assist Skill", () => {
  const team = lineup("himekonova", "danheng", "gilgamesh", "bronya");
  const nova = (more: Partial<SlotConfig>) => slot("himekonova", more);

  it("allows a second pick from E2 on, and only for her", () => {
    expect([0, 1, 2, 6].map((e) => allowsSecondTarget(team, 0, e))).toEqual([false, false, true, true]);
    expect(allowsSecondTarget(team, 3, 6)).toBe(false);
  });

  it("does not offer Gilgamesh, whose turns nobody controls; Bronya may still buff him", () => {
    expect(buffTargetSlots(team, 0)).toEqual([1, 3]);
    expect(buffTargetSlots(team, 3)).toEqual([0, 1, 2]);
  });

  it("counts one pick at E0 and E1, two from E2 on; an empty slot or a double pick drops out", () => {
    expect(activeTargets(team, 0, nova({ eidolon: 1, buffTarget: 1, secondTarget: 3 }))).toEqual([1]);
    expect(activeTargets(team, 0, nova({ eidolon: 2, buffTarget: 1, secondTarget: 3 }))).toEqual([1, 3]);
    expect(activeTargets(team, 0, nova({ eidolon: 2, buffTarget: 2, secondTarget: 3 }))).toEqual([3]);
    expect(activeTargets(team, 0, nova({ eidolon: 2, buffTarget: 1, secondTarget: 1 }))).toEqual([1]);
    expect(activeTargets(team, 0, nova({ eidolon: 2 }))).toEqual([]);
  });

  it("the fight follows the picks the dropdowns show, also with an empty slot in between", () => {
    const users = (eidolon: number, buffTarget?: number, secondTarget?: number) => {
      const { result } = runFight([slot("bronya"), nova({ eidolon, buffTarget, secondTarget }), slot(null), slot("seele"), slot("danheng")], settings({ cycles: 5 }));
      const labels = result.events.map((e) => timelineLabel(e)).join("\n");
      // Teammates who are not picked only take a use that is left right before her turn, so the picks lead.
      const count = (n: string) => labels.split(`used by ${n})`).length - 1;
      return ["Bronya", "Seele", "Dan Heng"].filter((n) => count(n) > 0).sort((a, b) => count(b) - count(a));
    };
    expect(users(0)).toEqual(["Dan Heng"]);
    expect(users(1, 0, 3)).toEqual(["Bronya"]);
    expect(users(2, 0, 3)).toEqual(["Bronya", "Seele"]);
    expect(users(2, 2, 3)[0]).toBe("Seele");
  });

  it("the second pick is about the team too, so presets leave it alone", () => {
    const { preset } = addPreset(emptyStore(), nova({ eidolon: 2, buffTarget: 1, secondTarget: 3 }), "e2");
    expect(preset.build).not.toHaveProperty("secondTarget");
    expect(applyPreset(nova({ secondTarget: 2 }), preset).secondTarget).toBe(2);
  });
});

describe("Ultimate order", () => {
  const team = lineup("tingyun", "seele", null, "huohuo");

  const none: undefined[] = [];

  it("automatic, no buff target picked: Tingyun and Huohuo behind the damage dealers", () => {
    expect(automaticUltOrder(team, none)).toEqual([1, 0, 3]);
    expect(ultOrderFor(team, none, undefined)).toEqual([1, 0, 3]);
    expect(automaticUltOrder(lineup("huohuo", "tingyun", "seele", "blade"), none)).toEqual([2, 3, 0, 1]);
  });

  it("automatic, buff target picked: right behind that ally (lee 2026-12-22)", () => {
    const [seele, blade] = [1, 2];
    const four = lineup("tingyun", "seele", "blade", "huohuo");
    expect(automaticUltOrder(four, [seele])).toEqual([1, 0, 2, 3]);
    expect(automaticUltOrder(four, [blade])).toEqual([1, 2, 0, 3]);
    expect(automaticUltOrder(four, [3])).toEqual([1, 2, 3, 0]); // she buffs Huohuo
    // Two supports: the same ally, a chain, and each other.
    const two = lineup("tingyun", "sunday", "seele", "huohuo");
    expect(automaticUltOrder(two, [2, 2])).toEqual([2, 0, 1, 3]);
    expect(automaticUltOrder(two, [1, 2])).toEqual([2, 1, 0, 3]);
    expect(automaticUltOrder(two, [1, 0])).toEqual([0, 1, 2, 3]);
  });

  it("the automatic list is what the fight does when everyone fills up together, for every seating and pick", () => {
    const seatings = (ids: string[]): string[][] => (ids.length < 2 ? [ids] : ids.flatMap((id) => seatings(ids.filter((x) => x !== id)).map((rest) => [id, ...rest])));
    const others = (self: number) => [0, 1, 2, 3].filter((i) => i !== self);
    for (const ids of seatings(["tingyun", "sunday", "danheng", "huohuo"])) {
      const [t, s] = [ids.indexOf("tingyun"), ids.indexOf("sunday")];
      for (const ofTingyun of others(t)) {
        for (const ofSunday of others(s)) {
          const targets = ids.map((_, i) => (i === t ? ofTingyun : i === s ? ofSunday : undefined));
          const b = new Battle({ maxAv: 100 });
          const units = ids.map((id, i) => b.addCharacter({ kit: CHARACTERS[id]!, build: toBuild(slot(id, { technique: false }), CHARACTERS[id]!), buffTarget: targets[i] }));
          b.addEnemy({ def: ENEMIES["training-dummy"]! });
          for (const u of units) u.energy = b.maxEnergy(u);
          b.start(); // full bars are used right away
          const used = [...new Set(b.events.filter((e) => e.slot === "ult").map((e) => ids.indexOf(e.actorId)))];
          expect(used, `${ids.join(" ")}, targets ${targets.join(" ")}`).toEqual(automaticUltOrder(lineup(...ids), targets));
        }
      }
    }
  });

  it("custom: empty slots are skipped, new characters go to the end", () => {
    expect(ultOrderFor(team, none, [3, 2, 1, 0])).toEqual([3, 1, 0]);
    expect(ultOrderFor(team, none, [3, 0])).toEqual([3, 0, 1]);
  });

  it("plain slot order counts as no order, so the Energy rule applies (lee 2026-12-22)", () => {
    expect(activeUltOrder([0, 1, 3], [0, 1, 3])).toBeUndefined();
    expect(activeUltOrder([0, 1, 3], [0, 1, 2, 3])).toBeUndefined(); // slot 3 is empty
    expect(activeUltOrder([0, 1, 3], [1, 0, 3])).toEqual([1, 0, 3]);
    expect(ultOrderFor(team, none, [0, 1, 3])).toEqual([1, 0, 3]);
    const ults = (ultOrder?: number[]) =>
      runFight([slot("huohuo"), slot("tribbie"), slot("the-herta"), slot("anaxa")], settings({ cycles: 20, ultOrder }))
        .result.events.filter((e) => e.slot === "ult").map((e) => e.actorId).join(" ");
    expect(ults([0, 1, 2, 3])).toBe(ults());
    expect(ults([0, 2, 1, 3])).not.toBe(ults());
  });

  it("moves one place at a time and stops at the ends", () => {
    expect(moveUlt([1, 0, 3], 2, -1)).toEqual([1, 3, 0]);
    expect(moveUlt([1, 0, 3], 0, 1)).toEqual([0, 1, 3]);
    expect(moveUlt([1, 0, 3], 0, -1)).toEqual([1, 0, 3]);
    expect(moveUlt([1, 0, 3], 2, 1)).toEqual([1, 0, 3]);
  });

  it("is saved with the settings; bad data means automatic", () => {
    expect(normalizeSettings({ ...DEFAULT_SETTINGS, ultOrder: [2, 0, 1] }).ultOrder).toEqual([2, 0, 1]);
    expect(normalizeSettings(DEFAULT_SETTINGS).ultOrder).toBeUndefined(); // saves from before this field
    for (const bad of [[], [1, 1], [-1, 0], ["a"], "0,1", null]) expect(cleanUltOrder(bad)).toBeUndefined();
  });

  it("reaches the engine as the right characters, also with an empty slot in between", () => {
    const ults = (slots: SlotConfig[], ultOrder?: number[]) =>
      runFight(slots, settings({ cycles: 20, ultOrder })).result.events.filter((e) => e.slot === "ult").map((e) => e.actorId).join(" ");
    const [huohuo, tribbie, herta] = [slot("huohuo"), slot("tribbie"), slot("the-herta")];
    const herta1st = ults([huohuo, tribbie, herta, slot(null)], [2, 0, 1]);
    expect(ults([huohuo, slot(null), tribbie, herta], [3, 0, 2])).toBe(herta1st);
    expect(herta1st).not.toBe(ults([huohuo, tribbie, herta, slot(null)])); // the order changes the fight
  });
});
