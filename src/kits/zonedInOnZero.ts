/**
 * "Zoned In on Zero" (4.8): the joint effect of Ellen and Astra Yao. Each of the two has the same Talent text, so the chains live here and
 * both kits only say when to start one:
 *  - after Ellen's Ultimate:     Ice Sea Diving -> Minuet Pianissimo -> 1 extra turn for Astra Yao, in which her Ultimate may go first
 *  - after Astra Yao's Ultimate: Cadenza Cascade -> Saw Teeth Trimming -> Ice Sea Diving
 *
 * The attacks are normal uses of their abilities outside a turn (`api.queueAbilities`, docs/ENGINE.md 5zg): they give Energy, move no Skill
 * Points and set off everything that reacts to a Basic ATK. To change the order, edit the lists in `linkAfterEllen` / `linkAfterAstra`.
 */
import type { BattleApi, KitContext, QueuedAbility, UnitState } from '../core/types';
import { cannotAct, isDeparted } from '../core/types';
import { dispelCrowdControl } from './helpers';

const NAME = 'Zoned In on Zero';
type Ctx = Pick<KitContext, 'api' | 'self'>;

export const ELLEN = 'ellen';
export const ASTRA_YAO = 'astrayao';
/** The debuff Ellen puts on enemies: they take more Basic ATK DMG. */
export const BITE_MARK = 'ellen.biteMark';
/** self.data key on Ellen: the Ice Sea Diving going on right now belongs to Zoned In on Zero. */
export const LINKED_DIVE = 'ellenLinkedDive';
/** self.data key on Ellen: runs when a Zoned In on Zero is over (her E6). */
export const LINK_ENDED = 'ellenLinkEnded';
/** self.data key on Ellen: "Shark's Gotta Bite" + 1 for the Saw Teeth Trimming of a chain. */
export const LINK_BITE = 'ellenLinkBite';

/** The other one of the pair, when both are on the field and able to act once Crowd Control is gone. */
export function linkPartner({ api, self }: Ctx, defId: string): UnitState | undefined {
  const ready = (u: UnitState) => u.alive && !isDeparted(u) && !cannotAct(u);
  const partner = api.allies(self).find((u) => u.defId === defId && u.kind === 'character');
  return partner && ready(partner) && ready(self) ? partner : undefined;
}

/** Is the other one in the team at all, wherever they are? */
export const hasPartner = ({ api, self }: Ctx, defId: string): boolean => api.allies(self, { includeDeparted: true }).some((u) => u.defId === defId);

export const hasBiteMark = (u: UnitState): boolean => u.buffs.some((b) => b.def.id === BITE_MARK);

/**
 * "Enemy targets in the Bite Mark state are prioritized": the marked enemy auto-battle would pick anyway, else the first marked one. For a Blast
 * the marked one with the most neighbours. No mark on the field = undefined, so the normal auto-battle choice.
 */
export function markedTarget(api: BattleApi, of: UnitState, blast = false): UnitState | undefined {
  const marked = api.enemies(of).filter(hasBiteMark);
  if (marked.length <= 1) return marked[0];
  if (blast) return marked.reduce((best, u) => (api.adjacent(u).length > api.adjacent(best).length ? u : best));
  const auto = api.autoTarget(of);
  return auto && marked.includes(auto) ? auto : marked[0];
}

/** Ellen's Ice Sea Diving as a part of a chain: it consumes no "Shark's Gotta Bite" and has 3 extra hits. */
function linkedDive(api: BattleApi, ellen: UnitState, after?: () => void): QueuedAbility {
  return {
    unit: ellen,
    slot: 'enhancedBasic',
    cause: NAME,
    target: () => markedTarget(api, ellen, true),
    before: () => { ellen.data[LINKED_DIVE] = true; },
    after: () => {
      ellen.data[LINKED_DIVE] = false;
      after?.();
    },
  };
}

const linkEnds = (ellen: UnitState) => (ellen.data[LINK_ENDED] as (() => void) | undefined)?.();

export function linkAfterEllen(api: BattleApi, ellen: UnitState, astra: UnitState): void {
  dispelCrowdControl(api, astra);
  api.note(ellen, NAME);
  api.queueAbilities(
    [
      linkedDive(api, ellen),
      {
        unit: astra,
        slot: 'linkBasic',
        cause: NAME,
        target: () => markedTarget(api, astra, true),
        after: () => {
          // Both go to the front, so the one queued last plays first: Astra Yao's extra turn, then the one of Ellen's E6.
          linkEnds(ellen);
          api.queueExtraTurn(astra, { label: NAME, front: true, ultFirst: true });
        },
      },
    ],
    { front: true },
  );
}

export function linkAfterAstra(api: BattleApi, astra: UnitState, ellen: UnitState): void {
  dispelCrowdControl(api, ellen);
  api.note(astra, NAME);
  api.queueAbilities(
    [
      { unit: astra, slot: 'enhancedBasic', cause: NAME },
      {
        unit: ellen,
        slot: 'basic',
        cause: NAME,
        target: () => markedTarget(api, ellen),
        before: () => (ellen.data[LINK_BITE] as (() => void) | undefined)?.(),
      },
      linkedDive(api, ellen, () => linkEnds(ellen)),
    ],
    { front: true },
  );
}
