import { schema, t, type SchemaType } from "@colyseus/schema";
import type { AllyKind } from "../../shared/allies.js";
import type { MonsterKind } from "../../shared/constants.js";
import type { GrandKind } from "../../shared/grands.js";
import type { ItemKind } from "../../shared/items.js";
import type { PropKind } from "../../shared/scenery.js";
import type { Element } from "../../shared/spells.js";
import type { ThemeName } from "../../shared/waves.js";

/**
 * One input frame, consumed by `Room.defineInput()`. Flat primitives only, and one input advances exactly one step.
 * The room's `sanitize` clamp is what enforces the values against a modified client.
 */
export const MoveInput = schema({
  moveX: t.int8<-1 | 0 | 1>(),
  moveY: t.int8<-1 | 0 | 1>(),
  /** Where the wizard faces, in radians. */
  aim: t.float32(),
});
export type MoveInput = SchemaType<typeof MoveInput>;

export const Player = schema({
  name: t.string(),
  /** 0 to 3: the color of the robe. */
  robe: t.uint8(),
  /** What they wear, for everyone to see: `readLook()` in src/shared/items.ts. */
  look: t.string(),
  level: t.uint8(),
  /** Percent of the way to the next level. */
  xp: t.uint8(),
  hp: t.uint16(),
  maxHp: t.uint16(),
  /** Soaks up damage until it runs out. */
  shield: t.uint16(),
  /** Seconds until they're back, while `alive` is false. */
  respawn: t.uint8(),
  /** Seconds of wild magic left. */
  wild: t.uint8(),
  /** Seconds until their next grand spell. */
  grand: t.uint8(),
  /** Waves they have survived, in this run and all before: what unlocks elements. */
  waves: t.uint32(),
  /** The elements they can mix as often as they like. */
  known: t.string(),
  /** Campaign only: loose elements, each good for one spell, and the element they started with. */
  pouch: t.string(),
  start: t.string(),
  aim: t.float32(),
  /** The elements they're holding, for everyone to see. */
  mix: t.string(),
  // what `stepWizard` reads and writes
  x: t.number(), y: t.number(),
  vx: t.number(), vy: t.number(),
  kx: t.number(), ky: t.number(),
  slow: t.number(), frozen: t.number(), dizzy: t.number(),
  ice: t.boolean(),
  alive: t.boolean(),
  speed: t.number(),
}, "Player");
export type Player = SchemaType<typeof Player>;

export const Monster = schema({
  kind: t.string<MonsterKind>(),
  hp: t.int16(),
  /** Its health when nothing has hit it yet. */
  full: t.int16(),
  shield: t.uint8(),
  x: t.float32(), y: t.float32(),
  slowed: t.boolean(),
  frozen: t.boolean(),
  /** About to hit. */
  windup: t.boolean(),
  /** Lost its target, in steam or by confusion. */
  lost: t.boolean(),
}, "Monster");
export type Monster = SchemaType<typeof Monster>;

/** A steam cloud, an ice rink, an illusion of a wizard, burning ground, a healing garden, a wild star or a grand spell. */
export const Zone = schema({
  kind: t.string<"steam" | "ice" | "decoy" | "flames" | "garden" | "star" | GrandKind>(),
  x: t.float32(), y: t.float32(),
  /** Its radius. */
  r: t.float32(),
  /** Whose illusion it is. */
  robe: t.uint8(),
  look: t.string(),
  /** Session id of the caster, for grand spells. */
  by: t.string(),
}, "Zone");
export type Zone = SchemaType<typeof Zone>;

/** A tree, a barrel, a boulder, a hole: what stands around. */
export const Prop = schema({
  kind: t.string<PropKind>(),
  x: t.float32(), y: t.float32(),
  r: t.float32(),
  turn: t.float32(),
  hp: t.uint8(),
}, "Prop");
export type Prop = SchemaType<typeof Prop>;

/** A friend somebody summoned. */
export const Ally = schema({
  kind: t.string<AllyKind>(),
  x: t.float32(), y: t.float32(),
  hp: t.uint8(),
  /** Whose it is, for its color. */
  robe: t.uint8(),
  look: t.string(),
}, "Ally");
export type Ally = SchemaType<typeof Ally>;

/** Campaign only: a loose element on the ground. */
export const Orb = schema({
  element: t.string<Element>(),
  x: t.float32(), y: t.float32(),
}, "Orb");
export type Orb = SchemaType<typeof Orb>;

/** An item on the ground. Whoever picks it up, everyone gets one of their own like it. */
export const Loot = schema({
  kind: t.string<ItemKind>(),
  rarity: t.uint8(),
  x: t.float32(), y: t.float32(),
}, "Loot");
export type Loot = SchemaType<typeof Loot>;

export const Award = schema({
  title: t.string(),
  detail: t.string(),
  name: t.string(),
  look: t.string(),
}, "Award");
export type Award = SchemaType<typeof Award>;

export const MyRoomState = schema({
  players: t.map(Player),
  monsters: t.map(Monster),
  zones: t.map(Zone),
  props: t.map(Prop),
  allies: t.map(Ally),
  orbs: t.map(Orb),
  loot: t.map(Loot),
  /** Campaign only: the land they're in and the one that's next, by element. Empty in the ordinary game. */
  biome: t.string<Element | "">().default(""),
  next: t.string<Element | "">().default(""),
  /** `break` counts down to the next wave. */
  phase: t.string<"break" | "wave" | "won" | "lost">().default("break"),
  /** In the campaign, which land this is of all ten. */
  wave: t.uint8().default(1),
  /** What kind of wave it is. */
  theme: t.string<ThemeName>().default("rush"),
  /** Where the next pack is about to land: a bit for each dock, starting at +X and going around toward +Y. */
  docks: t.uint8(),
  countdown: t.uint8(),
  /** Monsters still to beat in this wave, with those that haven't arrived. */
  left: t.uint8(),
  cauldron: t.uint16(),
  awards: t.array(Award),
}, "MyRoomState");
export type MyRoomState = SchemaType<typeof MyRoomState>;
