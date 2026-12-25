/**
 * "Who dealt how much": every hit must count for the character who dealt it, also when it lands
 * during a teammate's attack (DamageRequest.ownRecord). Compares the results (events, by actor)
 * with every hit the engine records (by source).
 */
import { describe, expect, it, vi } from 'vitest';
import { LIGHT_CONES } from '..';
import type { DamageResult } from '../../core/types';
import { Battle } from '../../engine';
import { getCatalog, toEnemyInputs } from '../../ui/adapter';
import { emptySlot } from '../../ui/gear';
import { kitOf, toBuild } from '../../ui/realData';

function fight(ids: string[], lightCones: Record<string, string> = {}) {
  const b = new Battle({ maxAv: 350, critMode: 'expected', seed: 1 });
  const team = ids.map((id) => {
    const slot = { ...emptySlot(), characterId: id, eidolon: 6, lightConeId: lightCones[id] ?? null };
    const kit = kitOf(slot)!;
    const build = toBuild(slot, kit);
    return { kit, build, lightCone: build.lightCone && LIGHT_CONES[build.lightCone.id], relicSets: [] };
  });
  // Every hit goes through here: attacks, Break DMG and DoT.
  const recordHit = vi.spyOn(b as unknown as { recordHit(r: DamageResult): void }, 'recordHit');
  for (const m of team) b.addCharacter(m);
  for (const e of toEnemyInputs([{ enemyId: 'training-dummy', respawn: false }])) b.addEnemy(e);
  b.start(team);
  b.run();
  const events: Record<string, number> = {};
  for (const e of b.events) if (ids.includes(e.actorId)) events[e.actorId] = (events[e.actorId] ?? 0) + e.damage;
  const dealt: Record<string, number> = {};
  const labels = new Set<string>();
  for (const [{ request, damage }] of recordHit.mock.calls) {
    dealt[request.source.id] = (dealt[request.source.id] ?? 0) + damage;
    labels.add(request.label);
  }
  return { b, events, dealt, labels };
}

describe('damage counts for whoever dealt it', () => {
  // The label is a hit that lands during a teammate's action: it must really happen in the fight.
  it.each([
    { hit: 'Ruan Mei Somatotypical Helix', team: ['firefly', 'fugue', 'ruanmei', 'gallagher'] },
    { hit: 'Jade Acquisition Surety', team: ['jade', 'feixiao', 'kafka', 'gallagher'] },
    { hit: 'Tingyun Violet Sparknado', team: ['tingyun', 'feixiao', 'kafka', 'gallagher'] },
    { hit: 'Seele E6 True DMG', team: ['seele', 'feixiao', 'kafka', 'gallagher'] },
    { hit: 'Time Waits for No One', team: ['bailu', 'feixiao', 'kafka', 'gallagher'], cones: { bailu: 'time-waits-for-no-one' } },
  ])('$hit', ({ hit, team, cones }) => {
    const { events, dealt, labels } = fight(team, cones);
    expect(labels).toContain(hit);
    for (const id of team) expect(events[id] ?? 0).toBeCloseTo(dealt[id] ?? 0, 3);
  });

  it("files Ruan Mei's Break DMG as Break", () => {
    const { b } = fight(['firefly', 'fugue', 'ruanmei', 'gallagher']);
    const helix = b.events.filter((e) => e.label === 'Ruan Mei Somatotypical Helix');
    expect(helix.length).toBeGreaterThan(0);
    expect(helix.every((e) => e.actorId === 'ruanmei' && e.action === 'break')).toBe(true);
  });
});
