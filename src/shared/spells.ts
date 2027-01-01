/** `ball` bursts, `jet`, `cone` and `scythe` start at the caster, `dome` is around them, the rest appear at the aim point. */
export type Shape = "ball" | "jet" | "cone" | "ring" | "dome" | "scythe" | "mirage" | "bolt" | "slide" | "well" | "blast";

/** What copies of an element add up to. */
export interface Effects {
  damage: number; heal: number;
  /** Meters. */
  push: number;
  /** Seconds. */
  slow: number;
  /** Damage it soaks up before health goes down. */
  shield: number;
  /** The most the caster gets back from each body it hurts. */
  drain: number;
  /** Seconds of walking backwards. Monsters wander instead. */
  dizzy: number;
  /** Seconds a copy of the caster stays, which monsters go after. */
  decoy: number;
  /** How many more bodies its lightning jumps to. */
  zaps: number;
  /** Boulders it raises, side by side across the aim. */
  rocks: number;
  /** Meters toward the middle. On yourself, how far you blink. */
  pull: number;
}

export interface Leftovers { flames: number; garden: number; hole: number; }

interface ElementRule {
  name: string;
  /** On a keyboard, around WASD. The number keys work too, in the order of the table. */
  key: string;
  color: number;
  /** For the menu: what it does. */
  verb: string;
  /** In a spell's name, when it isn't the most common element. */
  adjective: string;
  /** What the spell is and how it's called, when it is. */
  shape: Shape; noun: string;
  each: Partial<Effects>;
  /** Seconds each copy leaves behind, when it's the main element at least twice. */
  leaves?: Partial<Leftovers>;
  /** Waves a player has to survive, over all their runs, before they can mix it. */
  waves?: number;
}

/**
 * Every spell comes from this table: nothing is written per spell. A new element is one more row here, under a letter
 * of its own, and a sign in `hud.ts`. Its shape, effects, name, description and colors follow.
 */
const RULES = {
  f: { name: "Fire", key: "Q", color: 0xff6b2c, verb: "burns", adjective: "Burning", shape: "ball", noun: "Fireball", each: { damage: 15 }, leaves: { flames: 1 } },
  w: { name: "Water", key: "E", color: 0x2e9bff, verb: "pushes", adjective: "Soggy", shape: "jet", noun: "Water Jet", each: { push: 3 } },
  i: { name: "Frost", key: "R", color: 0xb8f3ff, verb: "slows", adjective: "Frosty", shape: "cone", noun: "Frost Breath", each: { slow: 1 } },
  l: { name: "Life", key: "F", color: 0x5dff8f, verb: "heals", adjective: "Kindly", shape: "ring", noun: "Healing Ring", each: { heal: 15 }, leaves: { garden: 1 } },
  s: { name: "Shield", key: "X", color: 0xffd23f, verb: "protects", adjective: "Armored", shape: "dome", noun: "Shield Dome", each: { shield: 15 } },
  d: { name: "Death", key: "C", color: 0x9b4dff, verb: "steals health", adjective: "Deadly", shape: "scythe", noun: "Reaper's Swipe", each: { damage: 10, drain: 10 } },
  v: { name: "Illusion", key: "V", color: 0xff8ae2, verb: "confuses", adjective: "Confusing", shape: "mirage", noun: "Mirage", each: { dizzy: 1, decoy: 2 } },
  t: { name: "Storm", key: "T", color: 0xffe94a, verb: "jumps around", adjective: "Shocking", shape: "bolt", noun: "Thunderbolt", each: { damage: 12, zaps: 1 }, waves: 2 },
  e: { name: "Earth", key: "G", color: 0xb9743c, verb: "raises rocks", adjective: "Rocky", shape: "slide", noun: "Rockslide", each: { damage: 8, rocks: 1 }, waves: 6 },
  o: { name: "Void", key: "Z", color: 0x4b3fd6, verb: "pulls", adjective: "Hollow", shape: "well", noun: "Gravity Well", each: { damage: 5, pull: 2.5 }, leaves: { hole: 2 }, waves: 12 },
} satisfies Record<string, ElementRule>;

/** One letter each: `i` is Frost (ice), `v` Illusion (vision), `t` Storm (thunder) and `o` Void (nothing). A mix is one to three of them, in any order. */
export type Element = keyof typeof RULES;
export const ELEMENTS = Object.keys(RULES) as Element[];
export const ELEMENT_RULES: Record<Element, ElementRule> = RULES;

/** Whether someone who survived that many waves can mix it. */
export const isUnlocked = (mix: string, waves: number) => [...mix].every((element) => (ELEMENT_RULES[element as Element].waves ?? 0) <= waves);

/** The elements someone has for good in the ordinary game: by the waves they survived, and the wizards they beat in the campaign. */
export const unlocked = (waves: number, mastered: string) => ELEMENTS.filter((element) => isUnlocked(element, waves) || mastered.includes(element)).join("");

/** What's left of a pouch of loose elements after a mix, or null when it takes more than there is. Known elements cost nothing. */
export function spend(mix: string, known: string, pouch: string): string | null {
  for (const element of mix) {
    if (known.includes(element)) { continue; }
    if (!pouch.includes(element)) { return null; }
    pouch = pouch.replace(element, "");
  }
  return pouch;
}
export const canMix = (mix: string, known: string, pouch = "") => spend(mix, known, pouch) !== null;
/** How many loose elements fit in a pouch. */
export const POUCH = 9;

/** In the campaign, every copy of the element someone started with hits monsters for at least this much. */
const BITE = 10;
/** The damage that adds to a mix. */
export const biteOf = (mix: string, start: string) =>
  start === "" ? 0 : (mix.split(start).length - 1) * Math.max(0, BITE - (ELEMENT_RULES[start as Element].each.damage ?? 0));

export const MAX_MIX = 3;
export const AIM_RANGE = 10;
export const COOLDOWN = 0.6;
/** With a wild star. */
export const WILD_COOLDOWN = 0.3;
export const SELF_RADIUS = 1.5;
export const OOPS_DISTANCE = 6;
export const STEAM_SECONDS = 3;
export const STEAM_RADIUS = 3;
export const ICE_SECONDS = 5;
export const ICE_RADIUS = 2;
export const SHIELD_SECONDS = 6;

export const JET_LENGTH = 8;
export const JET_HALF = 0.75;
/** The shapes that fan out from the caster. */
export const FANS = {
  cone: { length: 5, half: Math.PI / 6 },
  scythe: { length: 4, half: (Math.PI * 5) / 12 },
};
/** How far the shapes with a center reach from it. */
export const RADIUS = { ball: 2, ring: 3, dome: 3, mirage: 2.5, bolt: 1.8, slide: 2.4, well: 3.2, blast: 3 };
/** How far lightning jumps, and what it does to everyone after the first. */
export const ZAP_JUMP = 5;
export const ZAP_DAMAGE = 10;
/** Seconds of flames from Fire and Earth together. */
export const LAVA_SECONDS = 3;

/** These leave out their caster, and push along the aim. */
export const fromCaster = (shape: Shape): shape is "jet" | "cone" | "scythe" => shape === "jet" || shape === "cone" || shape === "scythe";

/** How much bigger the shape gets with one, two or three copies of the main element. */
const SIZES = [1, 1.2, 1.4, 1.55, 1.7]; // more than three only with what legendary items add

export interface Spell extends Effects, Leftovers {
  shape: Shape;
  size: number;
  /** Seconds. */
  freeze: number;
  steam: boolean; shatter: boolean; ice: boolean; oops: boolean; storm: boolean; lava: boolean;
}

const MIX = new RegExp(`^[${ELEMENTS.join("")}]{1,${MAX_MIX}}$`);
export const isMix = (value: unknown): value is string => typeof value === "string" && MIX.test(value);

/** The elements in a mix, and those it has the most of. */
function parts(mix: string) {
  const count = (element: Element) => mix.split(element).length - 1;
  const present = ELEMENTS.filter((element) => count(element) > 0);
  const most = Math.max(...present.map(count));
  return { present, most, leaders: present.filter((element) => count(element) === most) };
}

/** Every rule about mixing, in one place. */
export function solve(mix: string): Spell {
  const { leaders, most } = parts(mix);
  const sum: Effects = { damage: 0, heal: 0, push: 0, slow: 0, shield: 0, drain: 0, dizzy: 0, decoy: 0, zaps: 0, rocks: 0, pull: 0 };
  for (const element of mix) {
    for (const [effect, amount] of Object.entries(ELEMENT_RULES[element as Element].each)) { sum[effect as keyof Effects] += amount; }
  }
  const has = (elements: string) => [...elements].every((element) => mix.includes(element));
  const oops = has("fwl");
  const frozen = /^i{3,}$/.test(mix);
  const leaves = (what: keyof Leftovers) => (most > 1 ? (ELEMENT_RULES[leaders[0]].leaves?.[what] ?? 0) * most : 0);
  return {
    ...sum,
    shape: leaders.length > 1 ? "blast" : ELEMENT_RULES[leaders[0]].shape,
    size: SIZES[most - 1],
    flames: has("fe") ? LAVA_SECONDS : leaves("flames"),
    garden: leaves("garden"),
    hole: leaves("hole"),
    zaps: sum.zaps * (has("tw") ? 2 : 1), // water carries it
    slow: frozen ? 0 : sum.slow,
    freeze: frozen ? 2 : 0,
    oops,
    steam: has("fw") && !oops, // the oops replaces the steam
    shatter: has("fi"),
    ice: has("wi"),
    storm: has("tw"),
    lava: has("fe"),
  };
}

/** "Big Soggy Fireball": how much of the main element, then the others, then what it is. */
export function nameOf(mix: string): string {
  if (solve(mix).oops) { return "OOPS!"; }
  const { present, most, leaders } = parts(mix);
  const main = leaders.length === 1 ? leaders[0] : null;
  const others = present.filter((element) => element !== main).map((element) => ELEMENT_RULES[element].adjective);
  return [["Big", "Huge", "Silly", "Silly"][most - 2], ...others, main ? ELEMENT_RULES[main].noun : "Blast"].filter(Boolean).join(" ");
}

export function describe(mix: string): string {
  const spell = solve(mix);
  return [
    spell.damage && `${spell.damage} damage`,
    spell.drain && `steals up to ${spell.drain}`,
    spell.oops ? "everyone flies" : spell.push && `${spell.push} m push`,
    spell.slow && `${spell.slow} s slow`,
    spell.freeze && `${spell.freeze} s freeze`,
    spell.heal && `${spell.heal} healing`,
    spell.shield && `${spell.shield} shield`,
    spell.dizzy && `${spell.dizzy} s confusion`,
    spell.decoy && `${spell.decoy} s decoy`,
    spell.zaps && `jumps ${spell.zaps} time${spell.zaps > 1 ? "s" : ""}`,
    spell.rocks && `${spell.rocks} boulder${spell.rocks > 1 ? "s" : ""}`,
    spell.pull && `${spell.pull} m pull`,
    spell.hole && `${spell.hole} s hole`,
    spell.lava ? `${spell.flames} s lava` : spell.flames && `${spell.flames} s flames`,
    spell.garden && `${spell.garden} s garden`,
    spell.steam && "Steam",
    spell.shatter && "Shatter",
    spell.ice && "Ice Rink",
    spell.storm && "Conductive",
  ].filter(Boolean).join(", ");
}

/** Where a spell is, once cast: `x, y` is the caster and `cx, cy` the center of what it covers. */
export interface Placed { shape: Shape; size: number; self: boolean; x: number; y: number; angle: number; cx: number; cy: number; }

export function place(shape: Shape, self: boolean, x: number, y: number, aimX: number, aimY: number, fallback: number, size = 1): Placed {
  const dx = aimX - x;
  const dy = aimY - y;
  const distance = Math.hypot(dx, dy);
  const angle = distance > 0.01 ? Math.atan2(dy, dx) : fallback;
  const reach = self || shape === "dome" ? 0
    : shape === "jet" ? (JET_LENGTH * size) / 2
    : fromCaster(shape) ? (FANS[shape].length * size) / 2
    : Math.min(distance, AIM_RANGE);
  return { shape, size, self, x, y, angle, cx: x + Math.cos(angle) * reach, cy: y + Math.sin(angle) * reach };
}

/** Whether a spell touches a round body. Those from the caster leave them out, which the room takes care of. */
export function touches(spell: Placed, x: number, y: number, radius: number): boolean {
  const center = Math.hypot(x - spell.cx, y - spell.cy);
  if (spell.self) { return center <= SELF_RADIUS + radius; }
  if (!fromCaster(spell.shape)) { return center <= RADIUS[spell.shape] * spell.size + radius; }
  const dx = x - spell.x;
  const dy = y - spell.y;
  const along = dx * Math.cos(spell.angle) + dy * Math.sin(spell.angle);
  const across = Math.abs(dy * Math.cos(spell.angle) - dx * Math.sin(spell.angle));
  if (spell.shape === "jet") { return along >= -radius && along <= JET_LENGTH * spell.size + radius && across <= JET_HALF * spell.size + radius; }
  const { length, half } = FANS[spell.shape];
  if (Math.hypot(dx, dy) > length * spell.size + radius || along < -radius) { return false; }
  // distance to the fan's side, so a body counts as soon as its edge is in
  return across * Math.cos(half) - along * Math.sin(half) <= radius;
}
