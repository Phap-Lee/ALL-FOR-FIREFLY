import { describe, expect, it } from 'vitest';
import { damageTypeOf } from './damageType';
import type { AbilitySlot, DamageTag } from './types';

const type = (tags: DamageTag[], slot?: AbilitySlot, inFollowUp = false, bySummon = false) => damageTypeOf({ tags, slot, bySummon }, inFollowUp);

describe('damageTypeOf: one type per hit', () => {
  it.each<[string, DamageTag[], AbilitySlot | undefined, boolean, string]>([
    ['a plain Skill', ['skill'], 'skill', false, 'skill'],
    ['an Assist Skill', ['skill'], 'assistSkill', false, 'skill'],
    ["Acheron's Skill, also Ultimate DMG", ['skill', 'ult'], 'skill', false, 'skill'],
    ["Feixiao's Ultimate, also a Follow-Up ATK", ['ult', 'followUp'], 'ult', false, 'ult'],
    ["Yunli's Cull, a Counter that is also Ultimate DMG", ['ult', 'followUp', 'counter'], 'ult', true, 'ult'],
    ["Yunli's normal Counter", ['talent', 'followUp', 'counter'], 'talent', true, 'counter'],
    ["Clara's Counter", ['followUp', 'counter', 'talent'], 'talent', true, 'counter'],
    ["Hearthlorn's follow-up that is also Skill DMG", ['skill', 'followUp'], 'enhancedSkill', true, 'followUp'],
    ["Seele's queued Skill, no follow-up tag", ['skill'], 'skill', true, 'skill'],
    ["Qingque's E4 repeat during her Basic ATK", ['followUp'], 'basic', false, 'followUp'],
    ['Super Break during a Skill', ['superBreak'], undefined, false, 'superBreak'],
    ['a Contra-Time Ultimate', ['ult', 'contraTime'], 'ult', false, 'contraTime'],
    ['a Contra-Break Ultimate', ['break', 'contraTime', 'contraBreak'], 'ult', false, 'contraBreak'],
    ['Super Break converted to Contra-Break', ['superBreak', 'break', 'contraTime', 'contraBreak'], undefined, false, 'contraBreak'],
    ['True DMG that is also Additional DMG', ['trueDmg', 'additional'], undefined, false, 'trueDmg'],
    ['an Elation Skill that is a Follow-Up ATK', ['elation', 'followUp'], 'elationSkill', false, 'elation'],
    ['a Break DMG Technique', ['break', 'technique'], undefined, false, 'break'],
    ["a memosprite's own attack", ['memosprite'], 'memoSkill', false, 'memosprite'],
    ["a memosprite's part of an Ultimate", ['ult'], 'ult', false, 'ult'],
    ['no tag at all', [], undefined, false, 'other'],
  ])('%s', (_name, tags, slot, inFollowUp, expected) => {
    expect(type(tags, slot, inFollowUp)).toBe(expected);
  });

  it('files the follow-ups of a summon under Summon, but not its other damage', () => {
    expect(type(['followUp', 'talent'], 'talent', true, true)).toBe('summon');
    expect(type(['skill', 'followUp'], 'skill', false, true)).toBe('skill'); // Numby's hit of Topaz's Skill
    expect(type(['break', 'contraTime', 'contraBreak'], 'talent', true, true)).toBe('contraBreak'); // Fuyuan in Finality
  });
});
