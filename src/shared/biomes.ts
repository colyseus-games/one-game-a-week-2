import { CAULDRON_R, DOCK_END, DOCK_HALF, ISLAND_R, type MonsterKind } from "./constants.js";
import { PROPS, type PropKind } from "./scenery.js";
import { ELEMENTS, type Element } from "./spells.js";

/** What the land does by itself every few seconds, near somebody. What each does is in `src/rooms/campaign.ts`. */
export type Weather = "meteors" | "geysers" | "ice" | "gardens" | "catapults" | "souls" | "fog" | "thunder" | "boulders" | "holes";
/** Everything the client paints: the ground, what's under its edge, the paths, the swamp around it, leaves and rocks, and the light. */
export interface Paint { grass: number; spots: number; cliff: number; path: number; swamp: number; murk: number; shine: number; leaf: number; plant: number; rock: number; sun: number; sky: number; }
export interface BossSpell { mix: string; self?: boolean; }
interface Biome {
  name: string; hint: string;
  paint: Paint;
  /** What stands around, besides its landmarks: the more often it's listed, the more of it. */
  props: PropKind[];
  /** Who guards the chests, in this order. */
  guards: MonsterKind[];
  weather: Weather;
  /** Its wizard casts these one after the other. */
  boss: { name: string; spells: BossSpell[] };
}

/** The campaign has a land for every element, in the order of `RULES`. Its wizard's defeat unlocks the element for good. */
export const BIOMES: Record<Element, Biome> = {
  f: {
    name: "Cinder Slopes", hint: "Leave the red circles: the sky is on fire",
    paint: { grass: 0x75505c, spots: 0x64424f, cliff: 0x4a2a33, path: 0xd98a5a, swamp: 0xff6b2c, murk: 0xe04a24, shine: 0xffc933, leaf: 0xf0702e, plant: 0xc94a3a, rock: 0x5a4458, sun: 0xffc890, sky: 0xffa8a0 },
    props: ["treeA", "rockA", "rockB", "stump", "barrel"], guards: ["bogling", "popper", "bogling"], weather: "meteors",
    boss: { name: "Burnt Beard", spells: [{ mix: "ff" }, { mix: "f" }, { mix: "fs" }, { mix: "ffd" }] },
  },
  w: {
    name: "Puddle Bay", hint: "Geysers throw you far. Mind the edge!",
    paint: { grass: 0xf0d58c, spots: 0xe2c273, cliff: 0xc99a5b, path: 0xfff0c8, swamp: 0x2e9bff, murk: 0x2384e0, shine: 0x9adcff, leaf: 0x35c2a0, plant: 0x4fc97a, rock: 0x7fa6c9, sun: 0xffe9c0, sky: 0xb0d8ff },
    props: ["treeB", "rockB", "hut", "barrel", "stump"], guards: ["bogling", "spitter", "bogling"], weather: "geysers",
    boss: { name: "Soggy Merle", spells: [{ mix: "wwd" }, { mix: "fw" }, { mix: "wd" }, { mix: "wwi" }] },
  },
  i: {
    name: "Chillybottom", hint: "Everything slides on the ice, you too",
    paint: { grass: 0xc6def2, spots: 0xb2d0ea, cliff: 0x86a8d6, path: 0x9abde0, swamp: 0x3f7fb8, murk: 0x3672a8, shine: 0xb8f3ff, leaf: 0x9fd6ee, plant: 0x7fc4e6, rock: 0x8fa8d8, sun: 0xfff0dc, sky: 0xb8ccff },
    props: ["treeB", "treeA", "rockA", "wall", "stump"], guards: ["bogling", "bogling", "shellback"], weather: "ice",
    boss: { name: "Old Frostbottom", spells: [{ mix: "iid" }, { mix: "fi" }, { mix: "iiw" }, { mix: "iii" }] },
  },
  l: {
    name: "Overgrown Garden", hint: "Gardens heal whoever stands in them, monsters too",
    paint: { grass: 0x49b659, spots: 0x3ca34e, cliff: 0x7c5a3a, path: 0xffc6de, swamp: 0x2f9c74, murk: 0x278865, shine: 0x7ff0a8, leaf: 0xff9ecb, plant: 0x2fae5a, rock: 0x7fa98a, sun: 0xffeab0, sky: 0xc8ffd0 },
    props: ["mushroom", "treeA", "mushroom", "treeB", "stump"], guards: ["bogling", "popper", "spitter"], weather: "gardens",
    boss: { name: "Granny Overgrow", spells: [{ mix: "ddl" }, { mix: "ld" }, { mix: "ll", self: true }, { mix: "lfd" }] },
  },
  s: {
    name: "Fort Nope", hint: "Its catapults don't like visitors",
    paint: { grass: 0xdcbf5a, spots: 0xcbad48, cliff: 0x8a86a8, path: 0xc4c0da, swamp: 0x3f6aa5, murk: 0x355c93, shine: 0x86b4e6, leaf: 0xf0a52e, plant: 0xd98a2a, rock: 0x9a94bc, sun: 0xffe2a0, sky: 0xd8c8ff },
    props: ["wall", "pillar", "wall", "barrel", "hut"], guards: ["shellback", "bogling", "spitter"], weather: "catapults",
    boss: { name: "Sir Nope-a-Lot", spells: [{ mix: "ss", self: true }, { mix: "sfd" }, { mix: "sse" }, { mix: "sd" }] },
  },
  d: {
    name: "Gloomy Graves", hint: "The souls here are still angry",
    paint: { grass: 0x6f7396, spots: 0x5f6384, cliff: 0x3e3557, path: 0x9a92b8, swamp: 0x4b2f73, murk: 0x3f2664, shine: 0x9b4dff, leaf: 0x7d5ab0, plant: 0x58639a, rock: 0x4f4a6c, sun: 0xe0d0ff, sky: 0xa898ff },
    props: ["pillar", "treeB", "stump", "wall", "rockA"], guards: ["bogling", "bogling", "spitter"], weather: "souls",
    boss: { name: "Mort the Tired", spells: [{ mix: "dd" }, { mix: "ddf" }, { mix: "di" }, { mix: "ddd" }] },
  },
  v: {
    name: "Maybe Meadow", hint: "In the fog, nobody finds anybody",
    paint: { grass: 0xdd86bf, spots: 0xcc74ae, cliff: 0x8e5ad6, path: 0xffe39a, swamp: 0x4fc3d6, murk: 0x43b0c4, shine: 0xc6fff4, leaf: 0x6fdfe0, plant: 0xb06cf0, rock: 0xa88ae0, sun: 0xffe0f0, sky: 0xe8c0ff },
    props: ["mushroom", "treeA", "treeB", "hut", "rockB"], guards: ["bogling", "spitter", "popper"], weather: "fog",
    boss: { name: "Maybe Maeve", spells: [{ mix: "vd" }, { mix: "vvf" }, { mix: "vw" }, { mix: "vdd" }] },
  },
  t: {
    name: "Rumble Ridge", hint: "Lightning strikes twice. Keep walking",
    paint: { grass: 0x64839c, spots: 0x54728b, cliff: 0x3b4a66, path: 0xcfc8a8, swamp: 0x2b3f63, murk: 0x243656, shine: 0xffe94a, leaf: 0x3f8a92, plant: 0x4a9a8a, rock: 0x4a5578, sun: 0xf0ecff, sky: 0x98a8ff },
    props: ["rockA", "rockB", "treeB", "pillar", "barrel"], guards: ["popper", "bogling", "shellback"], weather: "thunder",
    boss: { name: "Static Steph", spells: [{ mix: "tt" }, { mix: "tw" }, { mix: "t" }, { mix: "ttd" }] },
  },
  e: {
    name: "Boulder Barrens", hint: "The ground comes up when it feels like it",
    paint: { grass: 0xdc9752, spots: 0xca8342, cliff: 0x8a4f2c, path: 0xf2c88c, swamp: 0x86683c, murk: 0x765a32, shine: 0xb89a5c, leaf: 0x93b03f, plant: 0xb0a03c, rock: 0xa8623c, sun: 0xffdca0, sky: 0xffc8a8 },
    props: ["rockA", "rockB", "rockA", "stump", "pillar"], guards: ["shellback", "bogling", "shellback"], weather: "boulders",
    boss: { name: "Gravel Greta", spells: [{ mix: "ee" }, { mix: "ef" }, { mix: "eew" }, { mix: "eed" }] },
  },
  o: {
    name: "Edge of Nothing", hint: "Holes swallow whoever is flung over them",
    paint: { grass: 0x5a4fa8, spots: 0x4b4192, cliff: 0x2a2060, path: 0x8a7ee0, swamp: 0x140e33, murk: 0x211850, shine: 0x6a5cff, leaf: 0x9a86ff, plant: 0x7a5cf0, rock: 0x3d3478, sun: 0xd8d0ff, sky: 0xa090ff },
    props: ["pillar", "rockB", "wall", "treeA", "stump"], guards: ["spitter", "popper", "shellback"], weather: "holes",
    boss: { name: "Professor Nothing", spells: [{ mix: "ood" }, { mix: "of" }, { mix: "oo" }, { mix: "ooo" }] },
  },
};

/** Where the guards camp, each around a chest, off the paths. */
export const CAMPS = [0, 1, 2, 3].map((i) => {
  const angle = Math.PI / 4 + (i * Math.PI) / 2;
  return { x: Math.cos(angle) * 13.5, y: Math.sin(angle) * 13.5 };
});
/** One in every camp, and two at the ends of docks that nobody guards. */
export const CHESTS = [...CAMPS, { x: DOCK_END - 2, y: 0 }, { x: 2 - DOCK_END, y: 0 }];
const LANDMARKS = 9;
const THINGS = 34;

/** What stands in a land: always the same, and different in every one. [kind, x, y, turn] */
export function layoutOf(element: Element): [kind: PropKind, x: number, y: number, turn: number][] {
  let seed = 4021 + ELEMENTS.indexOf(element) * 977;
  const roll = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const { props } = BIOMES[element];
  const placed: [PropKind, number, number, number][] = CHESTS.map(({ x, y }) => ["chest", x, y, 0]);
  for (let tries = 0; tries < 900 && placed.length < CHESTS.length + THINGS; tries++) {
    const angle = roll() * Math.PI * 2;
    const far = CAULDRON_R + 3.4 + Math.sqrt(roll()) * (ISLAND_R - CAULDRON_R - 5.4);
    const [x, y, turn] = [Math.cos(angle) * far, Math.sin(angle) * far, roll() * 6];
    const kind = placed.length < CHESTS.length + LANDMARKS ? "landmark" : props[Math.floor(roll() * props.length)];
    const { r } = PROPS[kind];
    // the paths and the camps stay free
    if (Math.min(Math.abs(x), Math.abs(y)) < DOCK_HALF + r + 0.4 || CAMPS.some((camp) => Math.hypot(camp.x - x, camp.y - y) < 3 + r)) { continue; }
    if (placed.some(([other, px, py]) => Math.hypot(px - x, py - y) < PROPS[other].r + r + 1.2)) { continue; }
    placed.push([kind, x, y, turn]);
  }
  return placed;
}
