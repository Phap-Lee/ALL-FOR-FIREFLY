/**
 * UltOrderPanel — who uses their Ultimate first when several are ready at the same moment.
 *
 * It starts on "Automatic": first ready, first used; slot order when they fill up together; Energy givers like
 * Tingyun after the others. The first arrow you press turns the list you see into a custom order, which is
 * strict: whenever two are ready, the higher one goes first. "Back to automatic" throws it away, and so does
 * putting everyone in plain slot order (lee 2026-12-22).
 * The rules are in teamPlan.ts (the list) and Battle.queueReadyUlts (the fight).
 */
import { activeUltOrder, filledSlots, moveUlt, ultOrderFor, type Lineup } from "../teamPlan";

interface Props {
  team: Lineup;
  colors: readonly string[];
  /** The custom order (slot numbers), or undefined for automatic. */
  order: number[] | undefined;
  onChange: (next: number[] | undefined) => void;
}

export function UltOrderPanel({ team, colors, order, onChange }: Props) {
  const slots = filledSlots(team);
  if (slots.length < 2) return null; // nothing to order
  const shown = ultOrderFor(team, order);
  const custom = activeUltOrder(slots, order) !== undefined; // plain slot order counts as automatic
  return (
    <section className="slot ult-order" aria-label="Ultimate order">
      <div className="preset-file-row">
        <span>
          <strong>Ultimate order</strong> <span className="note-inline">{custom ? "Custom" : "Automatic"}</span>
        </span>
        {custom && <button className="link" onClick={() => onChange(undefined)}>Back to automatic</button>}
      </div>
      <ol>
        {shown.map((slot, place) => {
          const c = team[slot]!;
          return (
            <li key={slot}>
              <span className="ult-place">{place + 1}</span>
              <span className="slot-key" style={{ background: colors[slot] }} aria-hidden />
              <span className="ult-name">
                {c.name} {c.ultGivesEnergy && <span className="note-inline">gives Energy</span>}
              </span>
              <button className="small secondary" aria-label={`Move ${c.name} up`} disabled={place === 0}
                onClick={() => onChange(moveUlt(shown, place, -1))}>↑</button>
              <button className="small secondary" aria-label={`Move ${c.name} down`} disabled={place === shown.length - 1}
                onClick={() => onChange(moveUlt(shown, place, 1))}>↓</button>
            </li>
          );
        })}
      </ol>
      <p className="note">
        {custom
          ? "When several Ultimates are ready, the one higher in this list goes first."
          : "Whoever fills up first goes first, and slot order decides ties. Ultimates that give Energy wait for the others, so none is lost on full bars. Press an arrow to set your own order; plain slot order counts as automatic."}
      </p>
    </section>
  );
}
