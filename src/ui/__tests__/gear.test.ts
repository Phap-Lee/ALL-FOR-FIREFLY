import { describe, expect, it } from "vitest";
import {
  emptySlot,
  MAIN_STAT_VALUES,
  maxRollsFor,
  MAX_TOTAL_ROLLS,
  relicBonuses,
  rollsFromTotals,
  substatTotals,
  substatValue,
  totalRolls,
  upgradeSlot,
} from "../gear";

describe("substat rolls", () => {
  it("uses the Avg (Mid) 5★ roll sizes", () => {
    expect(substatValue("crit_rate", 1)).toBeCloseTo(0.02916, 9);
    expect(substatValue("crit_dmg", 1)).toBeCloseTo(0.05832, 9);
    expect(substatValue("spd", 1)).toBeCloseTo(2.3, 9);
    expect(substatValue("atk_pct", 1)).toBeCloseTo(0.03888, 9);
    expect(substatValue("hp_pct", 1)).toBeCloseTo(0.03888, 9);
    expect(substatValue("effect_hit", 1)).toBeCloseTo(0.03888, 9);
    expect(substatValue("effect_res", 1)).toBeCloseTo(0.03888, 9);
    expect(substatValue("def_pct", 1)).toBeCloseTo(0.0486, 9);
    expect(substatValue("break_effect", 1)).toBeCloseTo(0.05832, 9);
    expect(substatValue("atk", 1)).toBeCloseTo(19.05, 2);
    expect(substatValue("def", 1)).toBeCloseTo(19.05, 2);
    expect(substatValue("hp", 1)).toBeCloseTo(38.1, 1);
    // Low and High are 80% and 100%.
    expect(substatValue("crit_rate", 1, "low")).toBeCloseTo(0.02592, 9);
    expect(substatValue("crit_rate", 1, "high")).toBeCloseTo(0.0324, 9);
  });

  it("multiplies by the number of rolls", () => {
    expect(substatValue("crit_rate", 10)).toBeCloseTo(0.2916, 9);
    expect(substatTotals({ crit_dmg: 4, spd: 0 })).toEqual({ crit_dmg: substatValue("crit_dmg", 4) });
    expect(totalRolls({ crit_rate: 5, crit_dmg: 5, spd: 3 })).toBe(13);
    expect(MAX_TOTAL_ROLLS).toBe(54);
  });

  it("feeds the roll totals into the relic bonuses", () => {
    const slot = { ...emptySlot(), substatRolls: { crit_rate: 10, spd: 4 } };
    const b = relicBonuses(slot);
    // body main stat is CRIT Rate (32.4%) in emptySlot(), feet main stat is SPD (25.032)
    expect(b.crit_rate).toBeCloseTo(0.324 + 0.2916, 9);
    expect(b.spd).toBeCloseTo(25.032 + 9.2, 9);
  });

  it("caps a substat at 6 rolls per relic it can appear on", () => {
    const mains = { body: "crit_dmg", feet: "spd", sphere: "dmg_bonus", rope: "atk_pct" } as const;
    expect(maxRollsFor("crit_rate", mains)).toBe(36);
    expect(maxRollsFor("crit_dmg", mains)).toBe(30); // not on the CRIT DMG body
    expect(maxRollsFor("spd", mains)).toBe(30); // not on the SPD boots
    expect(maxRollsFor("hp", mains)).toBe(30); // never on the head (flat HP main)
    expect(maxRollsFor("atk", mains)).toBe(30); // never on the hands (flat ATK main)
    expect(maxRollsFor("atk_pct", mains)).toBe(30); // not on the ATK% rope
  });

  it("turns old substat totals into the nearest number of Avg rolls", () => {
    expect(rollsFromTotals({ crit_rate: 0.15, crit_dmg: 0.3, atk_pct: 0.1, spd: 6, hp: 0 })).toEqual({
      crit_rate: 5, crit_dmg: 5, atk_pct: 3, spd: 3,
    });
    const { substatRolls, ...rest } = emptySlot();
    const upgraded = upgradeSlot({ ...rest, substats: { crit_rate: 0.3 } });
    expect(upgraded.substatRolls).toEqual({ crit_rate: 10 });
    expect("substats" in upgraded).toBe(false);
    // Already new: left alone.
    expect(upgradeSlot({ ...rest, substatRolls }).substatRolls).toEqual(substatRolls);
  });
});

describe("relic main stats", () => {
  it("match the +15 5★ Max column (fandom wiki Relic/Stats, same as lee's table)", () => {
    expect(MAIN_STAT_VALUES).toMatchObject({
      spd: 25.032,
      hp: 705.6,
      atk: 352.8,
      hp_pct: 0.432,
      atk_pct: 0.432,
      def_pct: 0.54,
      break_effect: 0.648,
      effect_hit: 0.432,
      energy_regen: 0.194394,
      outgoing_heal: 0.345606,
      dmg_bonus: 0.388803,
      crit_rate: 0.324,
      crit_dmg: 0.648,
    });
  });
});
