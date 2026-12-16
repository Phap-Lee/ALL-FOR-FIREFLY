/**
 * Fight settings: how long to simulate and what the enemies look like.
 */
import type { FightSettings } from "../adapter";
import { avForCycles } from "../metrics";

export function FightSettingsPanel({
  settings,
  onChange,
}: {
  settings: FightSettings;
  onChange: (next: FightSettings) => void;
}) {
  const num = (key: keyof FightSettings, min: number, max: number) => (e: React.ChangeEvent<HTMLInputElement>) => {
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
        <label>
          Enemies
          <input type="number" min={1} max={5} value={settings.enemyCount} onChange={num("enemyCount", 1, 5)} />
        </label>
        <label>
          Enemy level
          <input type="number" min={1} max={120} value={settings.enemyLevel} onChange={num("enemyLevel", 1, 120)} />
        </label>
        <label>
          Enemy SPD
          <input type="number" min={1} max={300} value={settings.enemySpd} onChange={num("enemySpd", 1, 300)} />
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={settings.weakToTeam}
            onChange={(e) => onChange({ ...settings, weakToTeam: e.target.checked })}
          />
          Weak to team (0% RES, else 20%)
        </label>
      </div>
      <p className="note">
        {settings.cycles} cycle{settings.cycles > 1 ? "s" : ""} = {avForCycles(settings.cycles)} AV (cycle 0 is 150 AV,
        each later cycle 100 AV, as in Memory of Chaos).
      </p>
    </section>
  );
}
