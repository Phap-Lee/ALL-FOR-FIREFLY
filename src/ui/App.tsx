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
 * Build presets (presets.ts) are saved separately, so clearing the team keeps them.
 */
import { useEffect, useMemo, useState } from "react";
import { getCatalog, normalizeSettings, runFight, type FightSettings } from "./adapter";
import { dataNotes } from "./realData";
import { emptySlot, upgradeSlot, type SlotConfig } from "./gear";
import { parseStore, PRESET_STORAGE_KEY, type PresetStore } from "./presets";
import { summarize } from "./metrics";
import { summarizeSurvival } from "./survival";
import { SLOT_COLORS } from "./charts/common";
import { activeBuffTarget, type Lineup } from "./teamPlan";
import { TeamSlot } from "./components/TeamSlot";
import { UltOrderPanel } from "./components/UltOrderPanel";
import { FightSettingsPanel } from "./components/FightSettingsPanel";
import { PresetFilePanel } from "./components/PresetFilePanel";
import { Results, type Baseline } from "./components/Results";

const STORAGE_KEY = "hsr-sim.team-view.v2";

interface Saved {
  slots: SlotConfig[];
  settings: FightSettings;
}

function load(): Saved | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Saved;
    // Teams saved before substat roll counts hold totals; convert them.
    return { ...saved, slots: saved.slots.map((s) => upgradeSlot(s)) };
  } catch {
    return null;
  }
}

/** First-run team. Ids must exist in src/kits; unknown ids just show as an empty slot. */
function starterTeam(): SlotConfig[] {
  return [
    { ...emptySlot(), characterId: "seele", lightConeId: "in-the-night", relicSet: "genius-of-brilliant-stars", planarSet: "rutilant-arena" },
    {
      ...emptySlot(),
      characterId: "bronya",
      lightConeId: "but-the-battle-isnt-over",
      relicSet: "messenger-traversing-hackerspace",
      planarSet: "fleet-of-the-ageless",
      mainStats: { body: "crit_dmg", feet: "spd", sphere: "hp_pct", rope: "energy_regen" },
    },
    { ...emptySlot(), characterId: "feixiao", lightConeId: "i-venture-forth-to-hunt", relicSet: "the-wind-soaring-valorous", planarSet: "duran-dynasty-of-running-wolves" },
    emptySlot(),
  ];
}

export function App() {
  const catalog = useMemo(getCatalog, []);
  const saved = useMemo(load, []);
  const [slots, setSlots] = useState<SlotConfig[]>(saved?.slots ?? starterTeam());
  const [settings, setSettings] = useState<FightSettings>(() => normalizeSettings(saved?.settings));
  const [baseline, setBaseline] = useState<Baseline | null>(null);
  const [presets, setPresets] = useState<PresetStore>(() => parseStore(localStorage.getItem(PRESET_STORAGE_KEY)));

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ slots, settings }));
  }, [slots, settings]);
  useEffect(() => {
    localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify(presets));
  }, [presets]);

  // Re-run the fight whenever the team or settings change. If the engine throws
  // (e.g. a kit bug), show the error instead of a blank page.
  const run = useMemo(() => {
    try {
      return { ok: true as const, ...runFight(slots, settings) };
    } catch (err) {
      return { ok: false as const, error: err instanceof Error ? err.message : String(err) };
    }
  }, [slots, settings]);
  const summary = useMemo(() => (run.ok ? summarize(run.result) : null), [run]);
  const survival = useMemo(() => (run.ok ? summarizeSurvival(run.result) : null), [run]);
  const notes = useMemo(() => dataNotes(slots, settings.enemies.map((e) => e.enemyId)), [slots, settings.enemies]);

  // Colour follows the team slot, not the character.
  const colorOf = (unitId: string): string =>
    SLOT_COLORS[(run.ok ? run.slotOf[unitId] : 0) ?? 0] ?? "var(--series-1)";

  // Who stands in each slot, for the choices about teammates (buff target, Ultimate order).
  const lineup: Lineup = slots.map((s) => catalog.characters.find((c) => c.id === s.characterId));
  const characterOf = (unitId: string) => lineup[(run.ok ? run.slotOf[unitId] : undefined) ?? -1];
  const buffTargets = slots.map((s, i) => (lineup[i]?.buffTarget ? activeBuffTarget(lineup, i, s.buffTarget) : undefined));

  const updateSlot = (i: number) => (next: SlotConfig) => setSlots(slots.map((s, j) => (j === i ? next : s)));

  return (
    <div className="viz-root app">
      <header className="app-head">
        <h1>Damage per Action Value</h1>
        {notes.some((n) => n.status !== "live" && n.status !== "custom") && (
          <p className="banner" role="status">
            This fight uses beta or leaked data. See Data notes below the results.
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
              team={lineup}
              onChange={updateSlot(i)}
              presets={presets}
              onPresetsChange={setPresets}
            />
          ))}
          <UltOrderPanel team={lineup} buffTargets={buffTargets} colors={SLOT_COLORS} order={settings.ultOrder} onChange={(ultOrder) => setSettings({ ...settings, ultOrder })} />
          <PresetFilePanel store={presets} onChange={setPresets} />
          <FightSettingsPanel settings={settings} onChange={setSettings} />
          <div className="actions">
            <button disabled={!summary || !survival} onClick={() => summary && survival && setBaseline({ name: "baseline", summary, survival })}>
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

        {summary && survival ? (
          <Results summary={summary} survival={survival} colorOf={colorOf} characterOf={characterOf} baseline={baseline} notes={notes} />
        ) : (
          <p className="banner error" role="alert">
            The simulation failed: {run.ok ? "unknown error" : run.error}
          </p>
        )}
      </main>
    </div>
  );
}
