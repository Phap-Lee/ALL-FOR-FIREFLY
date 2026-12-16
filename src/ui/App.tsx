/**
 * App.tsx — owns all state and wires the pieces together.
 *
 * Data flow (one direction only):
 *   slots + settings (state)  →  runFight() (adapter)  →  SimResult
 *   SimResult  →  summarize() (metrics)  →  FightSummary  →  <Results/>
 *
 * The fight re-runs automatically whenever an input changes (useMemo), since a
 * simulation of a few cycles takes well under a millisecond.
 * State is saved to localStorage so a page reload keeps your team.
 */
import { useEffect, useMemo, useState } from "react";
import { DEFAULT_SETTINGS, getCatalog, runFight, USING_PLACEHOLDER, type FightSettings } from "./adapter";
import { emptySlot, type SlotConfig } from "./gear";
import { summarize } from "./metrics";
import { SLOT_COLORS } from "./charts/common";
import { TeamSlot } from "./components/TeamSlot";
import { FightSettingsPanel } from "./components/FightSettingsPanel";
import { Results, type Baseline } from "./components/Results";

const STORAGE_KEY = "hsr-sim.team-view.v1";

interface Saved {
  slots: SlotConfig[];
  settings: FightSettings;
}

function load(): Saved | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Saved) : null;
  } catch {
    return null;
  }
}

function starterTeam(): SlotConfig[] {
  const ids = ["ph_hunt", "ph_harmony", "ph_nihility", "ph_abundance"];
  const cones = ["ph_lc_dps", "ph_lc_support", "ph_lc_nihility", "ph_lc_sustain"];
  return ids.map((id, i) => ({ ...emptySlot(), characterId: id, lightConeId: cones[i] ?? null }));
}

export function App() {
  const catalog = useMemo(getCatalog, []);
  const saved = useMemo(load, []);
  const [slots, setSlots] = useState<SlotConfig[]>(saved?.slots ?? starterTeam());
  const [settings, setSettings] = useState<FightSettings>({ ...DEFAULT_SETTINGS, ...saved?.settings });
  const [baseline, setBaseline] = useState<Baseline | null>(null);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ slots, settings }));
  }, [slots, settings]);

  const result = useMemo(() => runFight(catalog, slots, settings), [catalog, slots, settings]);
  const summary = useMemo(() => summarize(result), [result]);

  // Unit ids look like "slot2_<characterId>"; the slot number picks the colour.
  const colorOf = (unitId: string): string =>
    SLOT_COLORS[(Number(unitId.match(/^slot(\d)/)?.[1]) || 1) - 1] ?? "var(--series-1)";

  const updateSlot = (i: number) => (next: SlotConfig) => setSlots(slots.map((s, j) => (j === i ? next : s)));

  return (
    <div className="viz-root app">
      <header className="app-head">
        <h1>Damage per Action Value</h1>
        {USING_PLACEHOLDER && (
          <p className="banner" role="status">
            Placeholder mode: generic test characters and a simplified engine. Numbers are not game-accurate yet.
          </p>
        )}
      </header>

      <main className="layout">
        <aside className="inputs">
          <h2>Team</h2>
          {slots.map((slot, i) => (
            <TeamSlot
              key={i}
              index={i}
              color={SLOT_COLORS[i] ?? "var(--series-1)"}
              slot={slot}
              catalog={catalog}
              onChange={updateSlot(i)}
            />
          ))}
          <FightSettingsPanel settings={settings} onChange={setSettings} />
          <div className="actions">
            <button
              onClick={() => setBaseline({ name: "baseline", summary })}
            >
              Save as baseline
            </button>
            {baseline && (
              <button className="secondary" onClick={() => setBaseline(null)}>
                Clear baseline ({baseline.name})
              </button>
            )}
          </div>
          <p className="note">
            Save a baseline, then change a character, gear or SPD: every number shows the difference.
          </p>
        </aside>

        <Results summary={summary} colorOf={colorOf} baseline={baseline} />
      </main>
    </div>
  );
}
