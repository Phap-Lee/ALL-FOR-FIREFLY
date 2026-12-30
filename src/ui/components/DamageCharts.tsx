/**
 * The damage summary (one bar per character, cut into what kind of damage it was, like Asagi's simulator shows it), and the
 * damage charts under it, in two views:
 *   Character    who dealt how much (one colour per team slot)
 *   Damage type  what kind of damage it was: Skill, Ultimate, Break, Contra-Break, DoT... (one colour per type), for the team or one character
 * Both views use the same charts. Only the parts they are given differ. (The type view has no DPAV bars: the summary says the same.)
 */
import { useState } from "react";
import type { CatalogCharacter } from "../contract";
import { byDamageType, damagePieces, percent, sourceName, typeColor, TYPE_LABEL, TYPE_ORDER } from "../damageTypes";
import { compact, cycleStarts, full, type FightSummary } from "../metrics";
import { BarChart, PICTURE } from "../charts/BarChart";
import { LineChart } from "../charts/LineChart";
import { PieChart } from "../charts/PieChart";
import { StackedColumns } from "../charts/StackedColumns";
import { Thumb } from "./Badges";

export function DamageCharts({
  summary,
  colorOf,
  characterOf,
}: {
  summary: FightSummary;
  colorOf: (unitId: string) => string;
  /** The catalog entry of a unit, for its picture. */
  characterOf: (unitId: string) => CatalogCharacter | undefined;
}) {
  const [view, setView] = useState<"character" | "type">("character");
  const [pickedId, setPickedId] = useState<string | null>(null); // null = the whole team
  const { allies, maxAv } = summary;
  const picked = allies.find((a) => a.id === pickedId); // undefined again if that character left the team

  const byType = view === "type";
  const types = byDamageType(picked ? summary.timeline.filter((e) => e.actorId === picked.id) : summary.timeline, maxAv);
  const total = picked ? picked.totalDamage : summary.teamDamage;
  const who = picked?.name ?? "Team";
  const nameOf = (id: string) => allies.find((a) => a.id === id)?.name ?? id;
  const typesInFight = TYPE_ORDER.filter((t) => allies.some((a) => (a.damageByType[t] ?? 0) > 0));

  const chip = (key: string, label: string, on: boolean, onClick: () => void) => (
    <button key={key} type="button" className={`chip${on ? " on" : ""}`} aria-pressed={on} onClick={onClick}>
      {label}
    </button>
  );

  return (
    <div className="damage-charts">
      <section className="panel">
        <h2>Damage summary</h2>
        <p className="summary-totals">
          Team total <strong>{full(summary.teamDamage)}</strong> · per AV <strong>{full(summary.teamDpav)}</strong>
        </p>
        <BarChart
          tall
          label="Total damage by character, split by damage type"
          format={full}
          axisFormat={compact}
          legend={typesInFight.map((t) => ({ label: TYPE_LABEL[t], color: typeColor(t) }))}
          rows={allies.map((a) => ({
            key: a.id,
            label: a.name,
            value: a.totalDamage,
            color: colorOf(a.id),
            detail: [`${percent(a.share)} of team damage`],
            picture: <Thumb src={characterOf(a.id)?.image} alt={a.name} shape="portrait" rarity={characterOf(a.id)?.rarity} size={PICTURE} />,
            segments: damagePieces(summary.timeline.filter((e) => e.actorId === a.id)).map((p) => ({ key: p.key, label: p.label, value: p.damage, color: p.color })),
          }))}
        />
        <p className="note">Hover over a bar for every number. Lighter and darker pieces of one colour are the same damage type from different abilities.</p>
      </section>

      <div className="view-bar panel">
        <div className="chips" role="group" aria-label="Split damage by">
          <span className="note-inline">Split damage by</span>
          {chip("character", "Character", !byType, () => setView("character"))}
          {chip("type", "Damage type", byType, () => setView("type"))}
        </div>
        {byType && (
          <div className="chips" role="group" aria-label="Whose damage">
            <span className="note-inline">Whose damage</span>
            {chip("team", "Whole team", !picked, () => setPickedId(null))}
            {allies.map((a) => chip(a.id, a.name, picked === a, () => setPickedId(a.id)))}
          </div>
        )}
      </div>

      {!byType && (
        <section className="panel">
          <h2>Damage per AV by character</h2>
          <BarChart
            format={compact}
            rows={allies.map((a) => ({
              key: a.id,
              label: a.name,
              value: a.dpav,
              color: colorOf(a.id),
              detail: [`${percent(a.share)} of team damage`, `${compact(a.totalDamage)} total, ${a.actions} actions`],
            }))}
          />
        </section>
      )}

      <section className="panel">
        <h2>{byType ? `Damage types: ${who}` : "Share of team damage"}</h2>
        <PieChart
          label={byType ? `Damage types of ${who}` : "Share of team damage"}
          totalLabel={byType ? who : "Team"}
          format={compact}
          parts={
            byType
              ? types.map((t) => ({
                  key: t.type,
                  label: TYPE_LABEL[t.type],
                  value: t.damage,
                  color: typeColor(t.type),
                  detail: [`${compact(t.damage)} of ${compact(total)} damage`, `${compact(maxAv > 0 ? t.damage / maxAv : 0)} per AV`],
                }))
              : allies.map((a) => ({
                  key: a.id,
                  label: a.name,
                  value: a.totalDamage,
                  color: colorOf(a.id),
                  detail: [`${compact(a.totalDamage)} of ${compact(summary.teamDamage)} damage`, `${compact(a.dpav)} per AV`],
                }))
          }
        />
      </section>

      {byType && types.length > 0 && (
        <section className="panel">
          <h2>Where each type comes from: {who}</h2>
          <div className="table-wrap type-sources">
            <table>
              <thead>
                <tr>
                  <th>Damage type and ability</th>
                  {!picked && <th>Character</th>}
                  <th className="num">Damage</th>
                  <th className="num">Share</th>
                </tr>
              </thead>
              {types.map((t) => (
                <tbody key={t.type}>
                  <tr className="type-row">
                    <td>
                      <span className="viz-swatch" style={{ background: typeColor(t.type) }} /> {TYPE_LABEL[t.type]}
                    </td>
                    {!picked && <td />}
                    <td className="num">{compact(t.damage)}</td>
                    <td className="num">{percent(t.share)}</td>
                  </tr>
                  {t.sources.map((s) => (
                    <tr key={`${s.actorId} ${s.label} ${s.slot}`} className="source-row">
                      <td>{sourceName(s, t.type, nameOf(s.actorId))}</td>
                      {!picked && <td>{nameOf(s.actorId)}</td>}
                      <td className="num">{compact(s.damage)}</td>
                      <td className="num">{percent(total > 0 ? s.damage / total : 0)}</td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
          <p className="note">Every hit counts under one type only. Shares are of all the damage of {picked ? picked.name : "the team"}.</p>
        </section>
      )}

      <section className="panel">
        <h2>{byType ? `Cumulative damage by Action Value: ${who}` : "Cumulative damage by Action Value"}</h2>
        <LineChart
          maxX={maxAv}
          markers={cycleStarts(maxAv).slice(1).map((av, i) => ({ x: av, label: `C${i + 1}` }))}
          series={
            byType
              ? types.map((t) => ({ key: t.type, label: TYPE_LABEL[t.type], color: typeColor(t.type), points: t.cumulative }))
              : allies.filter((a) => a.totalDamage > 0).map((a) => ({ key: a.id, label: a.name, color: colorOf(a.id), points: a.cumulative }))
          }
        />
      </section>

      <section className="panel">
        <h2>{byType ? `Damage per cycle: ${who}` : "Damage per cycle"}</h2>
        <StackedColumns
          columns={summary.teamByCycle.map((_, i) => `C${i}`)}
          series={
            byType
              ? types.map((t) => ({ key: t.type, label: TYPE_LABEL[t.type], color: typeColor(t.type), values: t.byCycle }))
              : allies.map((a) => ({ key: a.id, label: a.name, color: colorOf(a.id), values: a.damageByCycle }))
          }
        />
      </section>
    </div>
  );
}
