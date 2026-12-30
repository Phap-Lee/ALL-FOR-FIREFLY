/**
 * damageType.ts: files every hit under exactly ONE damage type, for the "Damage type" view of the results.
 *
 * A hit often has several tags (Hearthlorn's Ultimate in Finality is 'ult' and 'contraTime'). Every point of damage must be
 * counted once, so the types are checked in a fixed order and the first match wins:
 *
 *   1. Damage with its own formula or its own rules: Contra-Break, True, Super Break, Break, Elation, DoT, Additional, Contra-Time.
 *   2. Everything else is a normal hit and goes by the ability it comes from: Technique, Follow-up, Basic ATK, Skill, Ultimate, Memosprite.
 *      Follow-up attacks of a summon (Lightning-Lord, Numby) are 'summon' and Counters (Clara) are 'counter', apart from the rest (lee 2026-12-29).
 *      A Counter that is also Ultimate DMG (Yunli's Intuit) is Ultimate.
 *
 * To file something differently, change the order here. Nothing in the fight reads this: it only sorts damage that was already dealt.
 */
import type { AbilitySlot, DamageTag } from './types';

export type DamageType =
  | 'basic'
  | 'skill'
  | 'ult'
  | 'followUp'
  | 'counter'
  | 'summon'
  | 'memosprite'
  | 'elation'
  | 'technique'
  | 'dot'
  | 'break'
  | 'superBreak'
  | 'contraTime'
  | 'contraBreak'
  | 'additional'
  | 'trueDmg'
  | 'other';

/** Step 1. Contra-Break DMG also carries 'break' and 'contraTime', and a converted Super Break 'superBreak' too, so it comes first. */
const BY_FORMULA = ['contraBreak', 'trueDmg', 'superBreak', 'break', 'elation', 'dot', 'additional', 'contraTime', 'technique'] as const;

const ABILITY_TAGS = ['basic', 'skill', 'ult'] as const;

/** For hits that count as two abilities at once: the ability that was really used (Acheron's Skill also counts as Ultimate DMG). */
const BY_SLOT: Partial<Record<AbilitySlot, DamageType>> = {
  basic: 'basic',
  enhancedBasic: 'basic',
  linkBasic: 'basic',
  skill: 'skill',
  enhancedSkill: 'skill',
  assistSkill: 'skill',
  ult: 'ult',
};

/**
 * `inFollowUp`: the hit is part of an action that is a follow-up attack (SimEvent.action is 'followup').
 * `hit.bySummon`: a summon dealt it. Its part of its owner's Skill (Numby) still counts as Skill.
 */
export function damageTypeOf(hit: { tags: readonly DamageTag[]; slot?: AbilitySlot; bySummon?: boolean }, inFollowUp: boolean): DamageType {
  const { tags, slot, bySummon } = hit;
  const special = BY_FORMULA.find((t) => tags.includes(t));
  if (special) return special;
  const ability = ABILITY_TAGS.find((t) => tags.includes(t));
  // An Ultimate that "counts as a Follow-Up ATK" (Feixiao) stays an Ultimate, and so does a Counter that counts as
  // Ultimate DMG (Yunli's Intuit, lee 2026-12-30). Her normal Counter is a Counter.
  if (tags.includes('counter') && tags.includes('ult')) return 'ult';
  if (tags.includes('followUp') && (inFollowUp || !ability)) return bySummon ? 'summon' : tags.includes('counter') ? 'counter' : 'followUp';
  if (ability) return (slot && BY_SLOT[slot]) ?? ability;
  if (tags.includes('memosprite')) return 'memosprite';
  return 'other';
}
