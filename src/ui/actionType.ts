/**
 * actionType.ts — turns a timeline event into a readable name with its action type,
 * e.g. "Seele Sheathed Blade (Skill)" or "Feixiao Thunderhunt (Follow-up)".
 *
 * How the type is picked, most specific first:
 *   1. Tags that change what an attack counts as: a queued follow-up is "Follow-up"
 *      even though it runs the Talent, a Technique opener is "Technique".
 *   2. The ability slot the kit used: basic, enhancedBasic, skill, ult, talent...
 *   3. The engine's coarse action kind: dot, break, superbreak...
 *
 * To rename a type (say "Basic ATK" -> "Basic"), edit the tables below. Nothing else
 * reads these strings, so the change only affects what the timeline shows.
 */
import type { SimEvent, TurnMark } from "./contract";

/** Tags checked in this order. The first one an event has decides its type. */
const TAG_NAMES: [tag: string, name: string][] = [
  ["followUp", "Follow-up"],
  ["counter", "Counter"],
  ["technique", "Technique"],
  ["superBreak", "Super Break"],
  ["additional", "Additional DMG"],
  // Queued actions that count as a normal ability (Seele's Auto-Skill is tagged "skill").
  ["skill", "Skill"],
  ["basic", "Basic ATK"],
  ["ult", "Ultimate"],
];

/** In-game names for each ability slot. */
export const SLOT_NAMES: Record<string, string> = {
  basic: "Basic ATK",
  enhancedBasic: "Enhanced Basic ATK",
  skill: "Skill",
  enhancedSkill: "Enhanced Skill",
  ult: "Ultimate",
  talent: "Talent",
  technique: "Technique",
  memoSkill: "Memosprite Skill",
  memoTalent: "Memosprite Talent",
  elationSkill: "Elation Skill",
  assistSkill: "Assist Skill",
  finalitySkill: "Finality Skill",
  linkBasic: "Basic ATK",
  eidolon: "Eidolon",
};

/** Fallback when an event has no slot or deciding tag. */
const ACTION_NAMES: Record<string, string> = {
  basic: "Basic ATK",
  skill: "Skill",
  ult: "Ultimate",
  followup: "Follow-up",
  dot: "DoT",
  break: "Break",
  superbreak: "Super Break",
  additional: "Additional DMG",
  memosprite: "Memosprite",
  elation: "Elation Skill",
};

/** The action type on its own, e.g. "Skill", or "Skill, Extra Turn". Undefined if unknown. */
export function actionTypeName(e: SimEvent): string | undefined {
  const tags = e.tags ?? [];
  // Queued actions (slot undefined) and out-of-turn damage are named by their tags.
  // A normal turn keeps its slot name even if a kit gave the ability extra tags.
  const fromTag = e.slot ? undefined : TAG_NAMES.find(([t]) => tags.includes(t))?.[1];
  const base = fromTag ?? (e.slot ? SLOT_NAMES[e.slot] : undefined) ?? ACTION_NAMES[e.action];
  if (!base) return undefined;
  return e.extraTurn ? `${base}, Extra Turn` : base;
}

/**
 * The full timeline text: label plus type in brackets.
 *  - "Seele Sheathed Blade" + Skill               -> "Seele Sheathed Blade (Skill)"
 *  - "Feixiao Thunderhunt (from Skill)" + Follow-up -> "Feixiao Thunderhunt (Follow-up, from Skill)"
 *  - "Bronya Combat Redeployment" + Skill aimed at Seele -> "Bronya Combat Redeployment (Skill, on Seele)"
 *  - "Quantum Weakness Break" + Break             -> unchanged (the name already says it)
 */
export function timelineLabel(e: SimEvent): string {
  const label = e.label ?? e.action;
  const name = actionTypeName(e);
  if (!name) return label;
  const type = e.allyTarget ? `${name}, on ${e.allyTarget}` : name;
  // Skip the bracket when the name already ends with the type ("Seele Technique").
  if (label.toLowerCase().endsWith(type.toLowerCase())) return label;
  // Merge with a bracket the kit already wrote, so we never print "(...) (...)".
  const m = /^(.*)\s\(([^()]*)\)$/.exec(label);
  if (m) return `${m[1]} (${type}, ${m[2]})`;
  return `${label} (${type})`;
}

/** The text of a turn row, e.g. "Welt's extra turn ends", "Aha Instant starts" or "Lightning-Lord takes its turn". */
export function turnLabel(m: TurnMark): string {
  if (m.kind === "summon") return `${m.name} takes its turn`;
  if (m.kind === "countdown") return `${m.name} countdown takes its turn`;
  if (m.kind === "soloElation") return `${m.name} uses an Elation Skill without Aha`;
  const verb = m.phase === "start" ? "starts" : "ends";
  if (m.kind === "ahaInstant") return `Aha Instant ${verb}`;
  if (m.kind === "chorus") return `Finality Chorus ${verb}`;
  const whose = `${m.name}${m.name.endsWith("s") ? "'" : "'s"}`; // "Summer Songbirds' turn"
  return `${whose} ${m.kind === "extraTurn" ? "extra turn" : "turn"} ${verb}`;
}
