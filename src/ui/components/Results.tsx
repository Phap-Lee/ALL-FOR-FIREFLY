/**
 * Results: headline numbers, the damage charts (DamageCharts.tsx), and the tables behind them.
 * Everything here is computed from the FightSummary built in metrics.ts.
 */
import { useState } from "react";
import { timelineLabel, turnLabel } from "../actionType";
import type { CatalogCharacter, SimEvent } from "../contract";
import { percent, typeColor, TYPE_LABEL, TYPE_ORDER } from "../damageTypes";
import { compact, cycleOf, partsOf, type FightSummary } from "../metrics";
import type { DataNote } from "../realData";
import type { SurvivalSummary } from "../survival";
import { DamageCharts } from "./DamageCharts";
import { SurvivalResults } from "./SurvivalResults";

export interface Baseline {
  name: string;
  summary: FightSummary;
  survival: SurvivalSummary;
}

export function Results({
  summary,
  survival,
  colorOf,
  characterOf,
  baseline,
  notes,
}: {
  summary: FightSummary;
  survival: SurvivalSummary;
  colorOf: (unitId: string) => string;
  characterOf: (unitId: string) => CatalogCharacter | undefined;
  baseline: Baseline | null;
  notes: DataNote[];
}) {
  const [showTimeline, setShowTimeline] = useState(false);
  const allies = summary.allies;
  if (allies.length === 0) return <p className="empty">Pick at least one character to run the fight.</p>;

  // Only show damage types that actually dealt damage in this fight.
  const types = TYPE_ORDER.filter((t) => allies.some((a) => (a.damageByType[t] ?? 0) > 0));
  const showKills = summary.kills > 0;
  const nameOf = (id: string) => allies.find((a) => a.id === id)?.name ?? id;
  const delta = baseline ? summary.teamDpav - baseline.summary.teamDpav : null;

  return (
    <div className="results">
      <div className="tiles">
        <div className="tile hero">
          <div className="tile-label">Team damage per AV</div>
          <div className="tile-value">{compact(summary.teamDpav)}</div>
          {baseline && delta !== null && (
            <div className={`tile-delta ${delta >= 0 ? "up" : "down"}`}>
              {delta >= 0 ? "▲" : "▼"} {compact(Math.abs(delta))} (
              {((delta / (baseline.summary.teamDpav || 1)) * 100).toFixed(1)}%) vs {baseline.name}
            </div>
          )}
        </div>
        <div className="tile">
          <div className="tile-label">Total damage</div>
          <div className="tile-value">{compact(summary.teamDamage)}</div>
        </div>
        <div className="tile">
          <div className="tile-label">Fight length</div>
          <div className="tile-value">{summary.maxAv} AV</div>
          <div className="tile-sub">{summary.cycles} cycles</div>
        </div>
      </div>

      <DamageCharts summary={summary} colorOf={colorOf} characterOf={characterOf} />

      <section className="panel">
        <h2>Breakdown</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Character</th>
                <th className="num">DPAV</th>
                {baseline && <th className="num">vs {baseline.name}</th>}
                <th className="num">Damage</th>
                <th className="num">Share</th>
                <th className="num">Actions</th>
                {showKills && <th className="num">Kills</th>}
              </tr>
            </thead>
            <tbody>
              {allies.map((a) => {
                const base = baseline?.summary.allies.find((b) => b.name === a.name);
                return (
                  <tr key={a.id}>
                    <td>
                      <span className="viz-swatch" style={{ background: colorOf(a.id) }} /> {a.name}
                    </td>
                    <td className="num">{compact(a.dpav)}</td>
                    {baseline && (
                      <td className="num">{base ? signed(a.dpav - base.dpav) : "new"}</td>
                    )}
                    <td className="num">{compact(a.totalDamage)}</td>
                    <td className="num">{(a.share * 100).toFixed(1)}%</td>
                    <td className="num">{a.actions}</td>
                    {showKills && <td className="num">{a.kills}</td>}
                  </tr>
                );
              })}
              <tr className="total">
                <td>Team</td>
                <td className="num">{compact(summary.teamDpav)}</td>
                {baseline && <td className="num">{signed(summary.teamDpav - baseline.summary.teamDpav)}</td>}
                <td className="num">{compact(summary.teamDamage)}</td>
                <td className="num">100%</td>
                <td className="num">{allies.reduce((s, a) => s + a.actions, 0)}</td>
                {showKills && <td className="num">{summary.kills}</td>}
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {types.length > 0 && (
        <section className="panel">
          <h2>Damage types by character</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Character</th>
                  {types.map((t) => (
                    <th key={t} className="num">
                      <span className="viz-swatch" style={{ background: typeColor(t) }} /> {TYPE_LABEL[t]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {allies.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <span className="viz-swatch" style={{ background: colorOf(a.id) }} /> {a.name}
                    </td>
                    {types.map((t) => <TypeCell key={t} damage={a.damageByType[t] ?? 0} of={a.totalDamage} />)}
                  </tr>
                ))}
                <tr className="total">
                  <td>Team</td>
                  {types.map((t) => (
                    <TypeCell key={t} damage={allies.reduce((s, a) => s + (a.damageByType[t] ?? 0), 0)} of={summary.teamDamage} />
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          <p className="note">The percentage is the share of that row's own damage. Pick "Damage type" above the charts to see the abilities behind each type.</p>
        </section>
      )}

      <SurvivalResults survival={survival} maxAv={summary.maxAv} colorOf={colorOf} baseline={baseline} />

      <section className="panel">
        <h2>Enemies</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th className="num">#</th>
                <th>Enemy</th>
                <th className="num">Appeared</th>
                <th className="num">Defeated</th>
                <th className="num">DMG to team</th>
                <th>Killed by</th>
              </tr>
            </thead>
            <tbody>
              {summary.enemies.map((e) => (
                <tr key={e.line}>
                  <td className="num">{e.line + 1}</td>
                  <td>{e.name}</td>
                  <td className="num">{e.appeared}</td>
                  <td className="num">{e.defeated}</td>
                  <td className="num">{compact(survival.takenFromLine[e.line] ?? 0)}</td>
                  <td>
                    {Object.entries(e.killsBy)
                      .map(([id, n]) => `${nameOf(id)} ${n}`)
                      .join(", ") || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="note">
          "Appeared" counts respawns: a fodder mob killed 8 times that keeps respawning appeared 9 times.
        </p>
      </section>

      <section className="panel">
        <button className="link" onClick={() => setShowTimeline(!showTimeline)} aria-expanded={showTimeline}>
          {showTimeline ? "Hide" : "Show"} action timeline ({summary.timeline.length} events)
        </button>
        {showTimeline && (
          <div className="table-wrap timeline">
            <table>
              <thead>
                <tr>
                  <th className="num">AV</th>
                  <th className="num">Cycle</th>
                  <th>Unit</th>
                  <th>Action</th>
                  <th className="num">Targets</th>
                  <th className="num">Damage</th>
                </tr>
              </thead>
              <tbody>
                {summary.timelineRows.map((row, i) => {
                  const e = row.type === "action" ? row.event : undefined;
                  const at = row.type === "action" ? row.event : row.mark;
                  // Aha stands in no team slot: its own name and colour.
                  const aha = row.type === "turn" && row.mark.kind === "ahaInstant";
                  return (
                    <tr key={i} className={row.type === "turn" ? `turn-${row.mark.phase}` : undefined}>
                      <td className="num">{at.av.toFixed(1)}</td>
                      <td className="num">{cycleOf(at.av)}</td>
                      <td>
                        <span className="viz-swatch" style={{ background: aha ? "var(--aha)" : colorOf(at.actorId) }} />{" "}
                        {aha ? "Aha" : nameOf(at.actorId)}
                      </td>
                      <td>{row.type === "action" ? timelineLabel(row.event) : turnLabel(row.mark)}</td>
                      <td className="num">{e?.targetIds.length || ""}</td>
                      <td className="num" title={e && partsTitle(e)}>{e && e.damage > 0 ? compact(e.damage) : ""}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel">
        <h2>Data notes</h2>
        <p className="note">Where each kit's numbers come from, and what in them is still a guess.</p>
        <ul className="data-notes">
          {notes.map((n) => (
            <li key={n.name}>
              <strong>{n.name}</strong>{" "}
              <span className={`status status-${n.status}`}>{n.status}</span>{" "}
              <span className="note">v{n.gameVersion}</span>
              {n.guesses.length > 0 && (
                <ul>
                  {n.guesses.map((g) => <li key={g}>Guess: {g}</li>)}
                </ul>
              )}
              {n.notes.length > 0 && (
                <ul>
                  {n.notes.map((g) => <li key={g} className="note">{g}</li>)}
                </ul>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

const signed = (v: number) => `${v >= 0 ? "+" : "−"}${compact(Math.abs(v))}`;

/** Damage of one type, with its share of the row's total underneath. */
function TypeCell({ damage, of }: { damage: number; of: number }) {
  return (
    <td className="num">
      {damage > 0 ? compact(damage) : "–"}
      {damage > 0 && <div className="cell-share">{percent(damage / of)}</div>}
    </td>
  );
}

/** Hover text of a damage number in the timeline: what the action's damage was made of. */
function partsTitle(e: SimEvent): string {
  return partsOf(e)
    .map((p) => `${TYPE_LABEL[p.type]}: ${compact(p.damage)} (${p.label})`)
    .join("\n");
}
