import { WAVES, type MonsterKind } from "./constants.js";

interface Beat {
  /** What comes for every player. */
  each: MonsterKind[];
  /** How many docks they use at once. */
  docks: 1 | 2 | 4;
}
interface Theme {
  title: string; hint: string;
  /** One after the other, and around again. */
  beats: Beat[];
  /** Ice rinks keep turning up. */
  icy?: boolean;
}

/** A new kind of wave is one more row here, and one more name in VARIETY. */
const TABLE = {
  rush: {
    title: "Bogling Rush", hint: "Guard the cauldron! Monsters land at the red docks",
    beats: [{ each: ["bogling", "bogling"], docks: 1 }, { each: ["bogling", "bogling", "bogling"], docks: 2 }],
  },
  kaboom: {
    title: "Kaboom!", hint: "Poppers blow up near anyone. Pop them next to their friends!",
    beats: [
      { each: ["popper", "bogling", "bogling"], docks: 1 },
      { each: ["bogling", "popper"], docks: 2 },
      { each: ["popper", "shellback"], docks: 1 },
    ],
  },
  goo: {
    title: "Goo Rain", hint: "Spitters shoot from afar. Leave the red circles!",
    beats: [
      { each: ["spitter", "bogling"], docks: 2 },
      { each: ["bogling", "bogling", "bogling"], docks: 1 },
      { each: ["spitter", "shellback"], docks: 1 },
    ],
  },
  parade: {
    title: "Shell Parade", hint: "Slow and tough. Fling things at them, or into the swamp",
    beats: [
      { each: ["shellback", "bogling"], docks: 1 },
      { each: ["shellback", "popper"], docks: 2 },
      { each: ["shellback", "spitter"], docks: 1 },
    ],
  },
  stampede: {
    title: "Stampede", hint: "They come from everywhere. Split up!",
    beats: [
      { each: ["bogling", "bogling", "bogling"], docks: 4 },
      { each: ["bogling", "bogling", "popper"], docks: 4 },
    ],
  },
  icy: {
    title: "Cold Snap", hint: "Ice everywhere. One good push goes a long way", icy: true,
    beats: [
      { each: ["bogling", "bogling", "bogling"], docks: 2 },
      { each: ["shellback", "bogling"], docks: 1 },
      { each: ["popper", "bogling"], docks: 2 },
    ],
  },
  boss: {
    title: "Grumblestump is up!", hint: "Run when he jumps. Poppers hurt him too!",
    beats: [{ each: ["bogling", "bogling"], docks: 2 }, { each: ["popper"], docks: 2 }],
  },
} satisfies Record<string, Theme>;

export type ThemeName = keyof typeof TABLE;
export const THEMES: Record<ThemeName, Theme> = TABLE;
/** Between the first wave and the boss, every run draws from these. */
export const VARIETY: ThemeName[] = ["kaboom", "goo", "parade", "stampede", "icy"];

export interface Pack { kinds: MonsterKind[]; docks: 1 | 2 | 4; }
/** Seconds between packs. */
export const PACK_GAP = 11;

/** A little less for every player after the first: friends get in each other's way. */
const pack = ({ each, docks }: Beat, players: number): Pack =>
  ({ kinds: Array.from({ length: Math.round(each.length * (0.2 + 0.8 * players)) }, (_, i) => each[i % each.length]), docks });

/** The packs of one wave, in order. The last is a big one from every side. */
export function packsOf(theme: ThemeName, wave: number, players: number): Pack[] {
  const { beats } = THEMES[theme];
  const beat = (i: number) => beats[i % beats.length];
  if (wave === WAVES) { return [{ kinds: ["boss"], docks: 1 }, ...[0, 1, 2].map((i) => pack(beat(i), players))]; }
  const count = 3 + wave;
  return [
    ...Array.from({ length: count }, (_, i) => pack(beat(i), players)),
    pack({ each: [...beat(count).each, ...beat(count + 1).each], docks: 4 }, players),
  ];
}

/** Who the boss calls for help when he's hurt. */
export const helpers = (players: number): Pack => pack({ each: ["popper", "bogling", "popper"], docks: 4 }, players);
