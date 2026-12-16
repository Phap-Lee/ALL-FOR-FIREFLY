/**
 * Fight settings: how long to simulate and which enemies to fight.
 * Enemy level, SPD, toughness, weaknesses and RES come from the enemy definition
 * in src/kits/enemies, so edit that file to test a different target.
 */
import type { FightSettings } from "../adapter";
import { avForCycles } from "../metrics";
import { enemyOptions } from "../realData";

export function FightSettingsPanel({
  settings,
  onChange,
}: {
  settings: FightSettings;
  onChange: (next: FightSettings) => void;
}) {
  const num = (key: "cycles" | "enemyCount", min: number, max: number) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const n = Math.round(Number(e.target.value));
    onChange({ ...settings, [key]: Math.max(min, Math.min(max, Number.isFinite(n) ? n : min)) });
  };

  return (
    <section className="panel settings">
      <h2>Fight</h2>
      <div className="row">
        <label>
          Cycles
          <input type="number" min={1} max={30} value={settings.cycles} onChange={num("cycles", 1, 30)} />
        </label>
        <label className="grow">
          Enemy
          <select value={settings.enemyId} onChange={(e) => onChange({ ...settings, enemyId: e.target.value })}>
            {enemyOptions().map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Count
          <input type="number" min={1} max={5} value={settings.enemyCount} onChange={num("enemyCount", 1, 5)} />
        </label>
        <label>
          Crits
          <select
            value={settings.critMode}
            onChange={(e) => onChange({ ...settings, critMode: e.target.value as FightSettings["critMode"] })}
          >
            <option value="expected">Average</option>
            <option value="rolled">Rolled</option>
          </select>
        </label>
      </div>
      <p className="note">
        {settings.cycles} cycle{settings.cycles > 1 ? "s" : ""} = {avForCycles(settings.cycles)} AV (cycle 0 is 150 AV,
        each later cycle 100 AV, as in Memory of Chaos). Average crits give the same result every run; rolled crits show
        one possible fight.
      </p>
    </section>
  );
}
