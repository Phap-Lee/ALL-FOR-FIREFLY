/**
 * Fight settings: how long to simulate and the enemy line.
 *
 * The enemy line is a list of slots, left to right (max 5, like the game). Each slot picks an
 * enemy definition from src/kits/enemies (Elite dummy, Fodder mob, ...), can override its HP,
 * and can be set to respawn: when it dies, a fresh copy takes the same position, so on-kill
 * effects (Seele's Resurgence, kill Energy, ...) can trigger again and again.
 *
 * Level, SPD, Toughness, weaknesses and RES still come from the enemy definition, so edit
 * src/kits/enemies/index.ts (or add a new enemy there) to test a different kind of target.
 */
import { MAX_ENEMIES, newEnemySlot, type EnemySlotConfig, type FightSettings } from "../adapter";
import { avForCycles } from "../metrics";
import { enemyOptions } from "../realData";

const RANK_LABEL: Record<string, string> = { normal: "Fodder", elite: "Elite", boss: "Boss" };
/** "Fodder Mob (Lv95 normal)" -> "Fodder Mob", so the dropdown fits. The full name is in the tooltip. */
const shortName = (name: string) => name.replace(/\s*\(.*\)$/, "");

export function FightSettingsPanel({
  settings,
  onChange,
}: {
  settings: FightSettings;
  onChange: (next: FightSettings) => void;
}) {
  const options = enemyOptions();
  const clampInt = (v: string, min: number, max: number) => {
    const n = Math.round(Number(v));
    return Math.max(min, Math.min(max, Number.isFinite(n) ? n : min));
  };

  const setEnemies = (enemies: EnemySlotConfig[]) => onChange({ ...settings, enemies });
  const setCount = (n: number) => {
    const list = settings.enemies.slice(0, n);
    while (list.length < n) list.push(newEnemySlot());
    setEnemies(list);
  };
  const updateEnemy = (i: number, patch: Partial<EnemySlotConfig>) =>
    setEnemies(settings.enemies.map((e, j) => (j === i ? { ...e, ...patch } : e)));

  return (
    <section className="panel settings">
      <h2>Fight</h2>
      <div className="row">
        <label>
          Cycles
          <input
            type="number"
            min={1}
            max={30}
            value={settings.cycles}
            onChange={(e) => onChange({ ...settings, cycles: clampInt(e.target.value, 1, 30) })}
          />
        </label>
        <label>
          Enemies
          <input
            type="number"
            min={1}
            max={MAX_ENEMIES}
            value={settings.enemies.length}
            onChange={(e) => setCount(clampInt(e.target.value, 1, MAX_ENEMIES))}
          />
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
        <label className="grow">
          Single-target focus
          <select
            value={settings.targeting}
            onChange={(e) => onChange({ ...settings, targeting: e.target.value as FightSettings["targeting"] })}
          >
            <option value="lowestHpPct">Lowest HP %</option>
            <option value="lowestHp">Least HP left (kill fodder first)</option>
            <option value="highestRank">Biggest enemy (Boss / Elite first)</option>
          </select>
        </label>
      </div>

      <fieldset className="enemy-line">
        <legend>Enemy line (left to right)</legend>
        {settings.enemies.map((slot, i) => {
          const def = options.find((o) => o.id === slot.enemyId);
          return (
            <div className="enemy-slot" key={i}>
              <span className="slot-num">#{i + 1}</span>
              <label className="grow">
                <span className="sr-only">Enemy {i + 1}</span>
                <select
                  value={slot.enemyId}
                  title={def ? `${RANK_LABEL[def.rank] ?? def.rank}: ${def.name}` : undefined}
                  onChange={(e) => {
                    // Switching type resets HP, and turns respawn on for fodder and off for Elites/Bosses.
                    const next = options.find((o) => o.id === e.target.value);
                    updateEnemy(i, { enemyId: e.target.value, hp: undefined, respawn: next?.rank === "normal" });
                  }}
                >
                  {options.map((o) => (
                    <option key={o.id} value={o.id}>
                      {shortName(o.name)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="sr-only">Max HP of enemy {i + 1}</span>
                <input
                  type="number"
                  className="hp"
                  min={1}
                  step={1000}
                  placeholder={def ? String(def.hp) : "HP"}
                  title="Max HP (empty = the enemy's own HP)"
                  value={slot.hp ?? ""}
                  onChange={(e) => {
                    const n = Math.round(Number(e.target.value));
                    updateEnemy(i, { hp: e.target.value === "" || !(n > 0) ? undefined : n });
                  }}
                />
              </label>
              <label className="check" title="Comes back with full HP in the same spot every time it dies">
                <input type="checkbox" checked={slot.respawn} onChange={(e) => updateEnemy(i, { respawn: e.target.checked })} />
                Respawn
              </label>
            </div>
          );
        })}
      </fieldset>

      <p className="note">
        {settings.cycles} cycle{settings.cycles > 1 ? "s" : ""} = {avForCycles(settings.cycles)} AV (cycle 0 is 150 AV,
        each later cycle 100 AV, as in Memory of Chaos). Average crits give the same result every run; rolled crits show
        one possible fight.
      </p>
      <p className="note">
        HP left empty uses the enemy's own HP (shown greyed out). A respawning enemy comes back fresh in the same spot
        right after the action that killed it, so kill effects like Seele's Resurgence can trigger every time. If every
        enemy is dead and none respawn, the fight ends early.
      </p>
      <p className="note">
        Single-target focus decides who Basic, Skill and single-target Ultimates hit. "Lowest HP %" sticks to a big
        Elite once it is scratched, so pick "Least HP left" to make your DPS farm fodder kills. Blast attacks still centre
        on the Elite.
      </p>
    </section>
  );
}
