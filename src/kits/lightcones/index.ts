/**
 * Light cone registry. One file per Path; each exports its cones and a list.
 * To add a light cone: write it in its Path's file and put it in that file's list.
 * Nothing else needs to change (the UI and engine read LIGHT_CONES).
 */
import type { LightConeDef } from '../../core/types';
import { ABUNDANCE_LIGHT_CONES } from './abundance';
import { DESTRUCTION_LIGHT_CONES } from './destruction';
import { ELATION_LIGHT_CONES } from './elation';
import { ERUDITION_LIGHT_CONES } from './erudition';
import { FINALITY_LIGHT_CONES } from './finality';
import { HARMONY_LIGHT_CONES } from './harmony';
import { HUNT_LIGHT_CONES } from './hunt';
import { NIHILITY_LIGHT_CONES } from './nihility';
import { PRESERVATION_LIGHT_CONES } from './preservation';
import { REMEMBRANCE_LIGHT_CONES } from './remembrance';

export * from './abundance';
export * from './destruction';
export * from './elation';
export * from './erudition';
export * from './finality';
export * from './harmony';
export * from './hunt';
export * from './nihility';
export * from './preservation';
export * from './remembrance';

export const ALL_LIGHT_CONES: LightConeDef[] = [
  ...DESTRUCTION_LIGHT_CONES,
  ...HUNT_LIGHT_CONES,
  ...ERUDITION_LIGHT_CONES,
  ...HARMONY_LIGHT_CONES,
  ...NIHILITY_LIGHT_CONES,
  ...PRESERVATION_LIGHT_CONES,
  ...ABUNDANCE_LIGHT_CONES,
  ...REMEMBRANCE_LIGHT_CONES,
  ...ELATION_LIGHT_CONES,
  ...FINALITY_LIGHT_CONES,
];

export const LIGHT_CONES: Record<string, LightConeDef> = Object.fromEntries(ALL_LIGHT_CONES.map((lc) => [lc.id, lc]));
