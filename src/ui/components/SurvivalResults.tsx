/**
 * Damage taken, HP over time, and healing / shielding. Everything comes from the
 * SurvivalSummary built in survival.ts (which reads SimResult.hpEvents).
 */
import { compact, cycleStarts } from "../metrics";
import type { SurvivalSummary } from "../survival";
import { BarChart } from "../charts/BarChart";
import { LineChart } from "../charts/LineChart";
import { StackedColumns } from "../charts/StackedColumns";

const pct = (v: number) => `${Math.round(v * 100)}%`;

export function SurvivalResults({
  survival,
  maxAv,
  colorOf,
  baseline,
}: {
  survival: SurvivalSummary;
  maxAv: number;
  colorOf: (unitId: string) => string;
  baseline: { name: string; survival: SurvivalSummary } | null;
}) {
  const allies = survival.allies;
  const cycles = allies[0]?.takenByCycle.length ?? 0;
  const lowest = allies.reduce((m, a) => Math.min(m, a.lowestHpPct), 1);
  const supporters = allies.filter((a) => a.healingDone > 0 || a.shieldsGiven > 0);
  const anyConsumed = allies.some((a) => a.hpConsumed > 0);
  const anyDistributed = allies.some((a) => a.distributedIn > 0);
  const markers = cycleStarts(maxAv).slice(1).map((av, i) => ({ x: av, label: `C${i + 1}` }));

  return (
    <>
      <h2 className="section-head">Survival</h2>
      <div className="tiles even">
        <div className="tile">
          <div className="tile-label">DMG taken per AV (Shields included)</div>
          <div className="tile-value">{compact(survival.takenPerAv)}</div>
          <div className="tile-sub">{compact(survival.teamTaken)} total, {compact(survival.teamAbsorbed)} soaked by shields, {compact(survival.teamHpLost)} net HP lost</div>
          {baseline && <Delta now={survival.takenPerAv} before={baseline.survival.takenPerAv} name={baseline.name} lowerIsBetter />}
        </div>
        <div className="tile">
          <div className="tile-label">Healing + shield soak per AV</div>
          <div className="tile-value">{compact(survival.supportPerAv)}</div>
          <div className="tile-sub">{compact(survival.teamHealing)} healed, {compact(survival.teamShieldsGiven)} shields given</div>
          {baseline && <Delta now={survival.supportPerAv} before={baseline.survival.supportPerAv} name={baseline.name} />}
        </div>
        <div className="tile">
          <div className="tile-label">Lowest HP reached</div>
          <div className="tile-value">{pct(lowest)}</div>
          <div className="tile-sub">{allies.find((a) => a.lowestHpPct === lowest)?.name ?? ""}</div>
        </div>
      </div>

      <section className="panel">
        <h2>DMG taken by character (Shields included)</h2>
        <BarChart
          format={compact}
          rows={allies.map((a) => ({
            key: a.id,
            label: a.name,
            value: a.damageTaken,
            color: colorOf(a.id),
            detail: [
              `${a.hitsTaken} hits, ${compact(a.hpLost)} net HP lost`,
              `${compact(a.absorbed)} soaked by shields`,
              ...(a.distributedIn > 0 ? [`${compact(a.distributedIn)} of it taken for teammates`] : []),
            ],
          }))}
        />
        <p className="note">
          Damage after DEF, RES and DMG reduction. It includes the part shields soaked; net HP lost is what got past them. HP never drops below 1, so nobody is downed.
        </p>
      </section>

      <section className="panel">
        <h2>HP by Action Value</h2>
        <LineChart
          maxX={maxAv}
          maxY={1}
          format={pct}
          label="HP percentage over Action Value"
          markers={markers}
          series={allies.map((a) => ({ key: a.id, label: a.name, color: colorOf(a.id), points: a.hpPct }))}
        />
      </section>

      <section className="panel">
        <h2>DMG taken per cycle (Shields included)</h2>
        <StackedColumns
          columns={Array.from({ length: cycles }, (_, i) => `C${i}`)}
          series={allies.map((a) => ({ key: a.id, label: a.name, color: colorOf(a.id), values: a.takenByCycle }))}
        />
      </section>

      {survival.anySupport ? (
        <>
          <section className="panel">
            <h2>Healing and shielding by character</h2>
            <BarChart
              format={compact}
              rows={supporters.map((a) => ({
                key: a.id,
                label: a.name,
                value: a.support,
                color: colorOf(a.id),
                detail: [
                  `${compact(a.effectiveHealing)} healing (${compact(a.overheal)} overheal not counted)`,
                  `${compact(a.shieldAbsorbed)} soaked by shields (${compact(a.shieldsGiven)} given)`,
                ],
              }))}
            />
            <p className="note">Effective healing plus the damage this character's shields actually soaked.</p>
          </section>

          <section className="panel">
            <h2>Healing and shielding per cycle</h2>
            <StackedColumns
              columns={Array.from({ length: cycles }, (_, i) => `C${i}`)}
              series={supporters.map((a) => ({ key: a.id, label: a.name, color: colorOf(a.id), values: a.supportByCycle }))}
            />
          </section>
        </>
      ) : (
        <section className="panel">
          <h2>Healing and shielding</h2>
          <p className="note">Nobody in this team healed or gave a shield.</p>
        </section>
      )}

      <section className="panel">
        <h2>Survival breakdown</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Character</th>
                <th className="num">Hits</th>
                <th className="num">DMG taken (Shields included)</th>
                {baseline && <th className="num">vs {baseline.name}</th>}
                <th className="num">Shield soak</th>
                <th className="num">Net HP lost</th>
                {anyDistributed && <th className="num">Taken for team</th>}
                {anyConsumed && <th className="num">HP consumed</th>}
                <th className="num">Healed</th>
                <th className="num">Lowest HP</th>
              </tr>
            </thead>
            <tbody>
              {allies.map((a) => {
                const base = baseline?.survival.allies.find((b) => b.name === a.name);
                return (
                  <tr key={a.id}>
                    <td>
                      <span className="viz-swatch" style={{ background: colorOf(a.id) }} /> {a.name}
                    </td>
                    <td className="num">{a.hitsTaken}</td>
                    <td className="num">{compact(a.damageTaken)}</td>
                    {baseline && <td className="num">{base ? signed(a.damageTaken - base.damageTaken) : "new"}</td>}
                    <td className="num">{compact(a.absorbed)}</td>
                    <td className="num">{compact(a.hpLost)}</td>
                    {anyDistributed && <td className="num">{compact(a.distributedIn)}</td>}
                    {anyConsumed && <td className="num">{compact(a.hpConsumed)}</td>}
                    <td className="num">{compact(a.healed)}</td>
                    <td className="num">{pct(a.lowestHpPct)}</td>
                  </tr>
                );
              })}
              <tr className="total">
                <td>Team</td>
                <td className="num">{allies.reduce((s, a) => s + a.hitsTaken, 0)}</td>
                <td className="num">{compact(survival.teamTaken)}</td>
                {baseline && <td className="num">{signed(survival.teamTaken - baseline.survival.teamTaken)}</td>}
                <td className="num">{compact(survival.teamAbsorbed)}</td>
                <td className="num">{compact(survival.teamHpLost)}</td>
                {anyDistributed && <td className="num">{compact(allies.reduce((s, a) => s + a.distributedIn, 0))}</td>}
                {anyConsumed && <td className="num">{compact(allies.reduce((s, a) => s + a.hpConsumed, 0))}</td>}
                <td className="num">{compact(allies.reduce((s, a) => s + a.healed, 0))}</td>
                <td className="num">{pct(lowest)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="note">
          "Hits" counts each enemy attack that reached the character (an AoE hits everyone once).
          {anyConsumed && " HP consumed is HP a character paid for its own abilities; it is not damage taken."}
        </p>
      </section>

      {survival.anySupport && (
        <section className="panel">
          <h2>Healing and shielding breakdown</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Character</th>
                  <th className="num">Per AV</th>
                  {baseline && <th className="num">vs {baseline.name}</th>}
                  <th className="num">Healing</th>
                  <th className="num">Overheal</th>
                  <th className="num">Shields given</th>
                  <th className="num">Shield soak</th>
                </tr>
              </thead>
              <tbody>
                {supporters.map((a) => {
                  const base = baseline?.survival.allies.find((b) => b.name === a.name);
                  return (
                    <tr key={a.id}>
                      <td>
                        <span className="viz-swatch" style={{ background: colorOf(a.id) }} /> {a.name}
                      </td>
                      <td className="num">{compact(maxAv > 0 ? a.support / maxAv : 0)}</td>
                      {baseline && (
                        <td className="num">{base ? signed((a.support - base.support) / (maxAv || 1)) : "new"}</td>
                      )}
                      <td className="num">{compact(a.effectiveHealing)}</td>
                      <td className="num">{compact(a.overheal)}</td>
                      <td className="num">{compact(a.shieldsGiven)}</td>
                      <td className="num">{compact(a.shieldAbsorbed)}</td>
                    </tr>
                  );
                })}
                <tr className="total">
                  <td>Team</td>
                  <td className="num">{compact(survival.supportPerAv)}</td>
                  {baseline && <td className="num">{signed(survival.supportPerAv - baseline.survival.supportPerAv)}</td>}
                  <td className="num">{compact(survival.teamHealing)}</td>
                  <td className="num">{compact(supporters.reduce((s, a) => s + a.overheal, 0))}</td>
                  <td className="num">{compact(survival.teamShieldsGiven)}</td>
                  <td className="num">{compact(survival.teamAbsorbed)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="note">
            Healing counts only HP actually restored; overheal is listed apart. Shields given is the full value of every
            shield handed out, shield soak is the part enemies actually hit.
          </p>
        </section>
      )}
    </>
  );
}

function Delta({ now, before, name, lowerIsBetter = false }: { now: number; before: number; name: string; lowerIsBetter?: boolean }) {
  const d = now - before;
  const good = lowerIsBetter ? d <= 0 : d >= 0;
  return (
    <div className={`tile-delta ${good ? "up" : "down"}`}>
      {d >= 0 ? "▲" : "▼"} {compact(Math.abs(d))} vs {name}
    </div>
  );
}

const signed = (v: number) => `${v >= 0 ? "+" : "−"}${compact(Math.abs(v))}`;
