import type { BurstKind } from "./constants.js";

/** Something round that's in the way. A hole only stops those who walk: whoever is flung over it falls in. */
export interface Solid { x: number; y: number; r: number; hole?: boolean; }

export type PropKind = "treeA" | "treeB" | "rockA" | "rockB" | "stump" | "mushroom" | "barrel" | "pillar" | "wall" | "hut" | "boulder" | "hole" | "landmark" | "chest";
interface PropRule {
  r: number; hp: number;
  /** What it does to whoever is around when it breaks. */
  breaks?: BurstKind;
  /** It topples over, away from what hit it, and lands this far off. */
  falls?: number;
}
/** Everything on the island that can be broken. A new kind is one more row, and a model in `src/client/scenery.ts`. */
export const PROPS: Record<PropKind, PropRule> = {
  treeA: { r: 0.6, hp: 40, breaks: "timber", falls: 2.8 },
  treeB: { r: 0.6, hp: 40, breaks: "timber", falls: 3 },
  rockA: { r: 1, hp: 60, breaks: "rubble" },
  rockB: { r: 1, hp: 60, breaks: "rubble" },
  stump: { r: 0.7, hp: 35 },
  mushroom: { r: 0.75, hp: 25, breaks: "spores" },
  barrel: { r: 0.6, hp: 15, breaks: "popper" },
  pillar: { r: 0.6, hp: 45, breaks: "timber", falls: 2 },
  wall: { r: 0.95, hp: 50, breaks: "rubble" },
  hut: { r: 1.6, hp: 90, breaks: "rubble" },
  /** Raised by Earth, until it crumbles. */
  boulder: { r: 0.7, hp: 30, breaks: "rubble" },
  /** Torn by Void, until it closes. */
  hole: { r: 1.3, hp: 255 },
  /** Only in the campaign: what each land is known for, and what opens at a touch or a hit. */
  landmark: { r: 0.8, hp: 50, breaks: "rubble" },
  chest: { r: 0.6, hp: 1 },
};
export const BOULDER_SECONDS = 10;
/** More of them make the oldest crumble. */
export const MAX_BOULDERS = 16;
/** Seconds from a tree being hit to its top landing. */
export const FALL_SECONDS = 0.55;

/** What every run starts with, off the straight paths from the docks: [kind, x, y, turn]. */
export const SCENERY: [kind: PropKind, x: number, y: number, turn: number][] = [
  // woods
  ["treeA", 8.8, -8.6, 0.4], ["rockA", 6.2, -4.6, 1], ["treeB", 12, -5, 2.2], ["treeA", 14.6, -9, 1.3], ["treeB", 10.4, -13, 5],
  ["treeA", 6, -15.2, 3.1], ["treeA", 16.8, -5.4, 0.9], ["stump", 12.4, -11, 0.5], ["barrel", 7.4, -11.4, 0], ["treeB", 4.4, -11, 4.4],
  ["barrel", 15.2, -6.9, 1], ["stump", 17.2, -8.2, 2],
  // ruins
  ["treeB", -9.6, -7.6, 2], ["stump", -6.4, -4.4, 0], ["pillar", -12, -4.8, 0.3], ["pillar", -14.6, -7.5, 1.2], ["pillar", -12.6, -11, 2.4],
  ["pillar", -9, -13.6, 0.8], ["wall", -10.6, -15.8, 0.6], ["wall", -15.6, -11, 2.3], ["wall", -6.4, -10.6, 0.2], ["wall", -5, -15, 1.4],
  ["barrel", -13.2, -9.2, 0.4], ["barrel", -7.6, -12, 2], ["wall", -17.4, -5, 1.6],
  // mushroom village
  ["treeA", -10.4, 6.4, 4], ["rockB", -5.2, 7, 2.6], ["hut", -12.8, 10.8, 0.7], ["mushroom", -8.6, 10.6, 1], ["mushroom", -15.6, 7.4, 3],
  ["mushroom", -9.8, 14.6, 5], ["mushroom", -5.4, 12.4, 2], ["barrel", -14.9, 12.4, 0], ["treeB", -7.4, 17, 1.8], ["mushroom", -17.4, 4.6, 0.3],
  ["hut", -4.6, 16.6, -0.4],
  // farmyard
  ["mushroom", 7.4, 6.2, 0.7], ["stump", 3.6, 10.6, 1.9], ["hut", 13, 9.4, -0.7], ["barrel", 10.6, 11, 0.6], ["barrel", 11.7, 12.2, 1.4],
  ["barrel", 5.4, 14, 0.2], ["barrel", 9.4, 4.2, 2.2], ["wall", 9.4, 15.6, 2.6], ["wall", 6.4, 17.2, 0.2], ["rockA", 16.6, 5, 0.4],
  ["rockB", 17, 8.6, 3], ["treeA", 13.2, 14.6, 2.9], ["pillar", 4, 7, 1],
];
