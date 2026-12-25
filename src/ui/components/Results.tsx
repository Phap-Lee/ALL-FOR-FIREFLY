/**
 * Results: headline numbers, four charts, and the tables behind them.
 * Everything here is computed from the FightSummary built in metrics.ts.
 */
import { useState } from "react";
import type { ActionKind } from "../contract";
import { timelineLabel, turnLabel } from "../actionType";
import { compact, cycleOf, cycleStarts, type FightSummary } from "../metrics";
import { BarChart } from "../charts/BarChart";
import { LineChart } from "../charts/LineChart";
import { PieChart } from "../charts/PieChart";
import { StackedColumns } from "../charts/StackedColumns";
import type { DataNote } from "../realData";
import type { SurvivalSummary } from "../survival";
import { SurvivalResults } from "./SurvivalResults";

const KIND_LABEL: Partial<Record<ActionKind, string>> = {
  basic: "Basic",
  skill: "Skill",
  ult: "Ultimate",
  followup: "Follow-up",
  dot: "DoT",
  break: "Break",
  superbreak: "Super Break",
  additional: "Additional",
  memosprite: "Memosprite",
  elation: "Elation Skill",
  other: "Other",
};
const KIND_ORDER = Object.keys(KIND_LABEL) as ActionKind[];

export interface Baseline {
  name: string;
  summary: FightSummary;
  survival: SurvivalSummary;
}

export function Results({
  summary,
  survival,
  colorOf,
  baseline,
  notes,
}: {
  summary: FightSummary;
  survival: SurvivalSummary;
  colorOf: (unitId: string) => string;
  baseline: Baseline | null;
  notes: DataNote[];
}) {
  const [showTimeline, setShowTimeline] = useState(false);
  const allies = summary.allies;
  if (allies.length === 0) return <p className="empty">Pick at least one character to run the fight.</p>;

  // Only show action-type columns that actually dealt damage in this fight.
  const kinds = KIND_ORDER.filter((k) => allies.some((a) => (a.damageByKind[k] ?? 0) > 0));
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

      <section className="panel">
        <h2>Damage per AV by character</h2>
        <BarChart
          format={compact}
          rows={allies.map((a) => ({
            key: a.id,
            label: a.name,
            value: a.dpav,
            color: colorOf(a.id),
            detail: [
              `${(a.share * 100).toFixed(1)}% of team damage`,
              `${compact(a.totalDamage)} total, ${a.actions} actions`,
            ],
          }))}
        />
      </section>

      <section className="panel">
        <h2>Share of team damage</h2>
        <PieChart
          label="Share of team damage"
          totalLabel="Team"
          format={compact}
          parts={allies.map((a) => ({
            key: a.id,
            label: a.name,
            value: a.totalDamage,
            color: colorOf(a.id),
            detail: [`${compact(a.totalDamage)} of ${compact(summary.teamDamage)} damage`, `${compact(a.dpav)} per AV`],
          }))}
        />
      </section>

      <section className="panel">
        <h2>Cumulative damage by Action Value</h2>
        <LineChart
          maxX={summary.maxAv}
          markers={cycleStarts(summary.maxAv).slice(1).map((av, i) => ({ x: av, label: `C${i + 1}` }))}
          series={allies
            .filter((a) => a.totalDamage > 0)
            .map((a) => ({ key: a.id, label: a.name, color: colorOf(a.id), points: a.cumulative }))}
        />
      </section>

      <section className="panel">
        <h2>Damage per cycle</h2>
        <StackedColumns
          columns={summary.teamByCycle.map((_, i) => `C${i}`)}
          series={allies.map((a) => ({ key: a.id, label: a.name, color: colorOf(a.id), values: a.damageByCycle }))}
        />
      </section>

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
                {kinds.map((k) => <th key={k} className="num">{KIND_LABEL[k]}</th>)}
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
                    {kinds.map((k) => <td key={k} className="num">{compact(a.damageByKind[k] ?? 0)}</td>)}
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
                {kinds.map((k) => (
                  <td key={k} className="num">{compact(allies.reduce((s, a) => s + (a.damageByKind[k] ?? 0), 0))}</td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </section>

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
                      <td className="num">{e && e.damage > 0 ? compact(e.damage) : ""}</td>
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
