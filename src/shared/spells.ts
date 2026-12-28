/** Fire, Water, Frost (`i` for ice) and Life. A mix is one to three of these letters, in any order. */
export const ELEMENTS = ["f", "w", "i", "l"] as const;
export type Element = (typeof ELEMENTS)[number];

export const MAX_MIX = 3;
export const AIM_RANGE = 10;
export const COOLDOWN = 0.6;
export const SELF_RADIUS = 1.5;
export const OOPS_DISTANCE = 6;
export const STEAM_SECONDS = 3;
export const STEAM_RADIUS = 3;
export const ICE_SECONDS = 5;
export const ICE_RADIUS = 2;

/** `ball` bursts, `jet` and `cone` start at the caster, `ring` and `blast` appear at the aim point. */
export type Shape = "ball" | "jet" | "cone" | "ring" | "blast";
export const JET_LENGTH = 8;
export const JET_HALF = 0.75;
export const CONE_LENGTH = 5;
export const CONE_HALF_ANGLE = Math.PI / 6;
/** How far the shapes with a center reach from it. */
export const RADIUS = { ball: 2, ring: 3, blast: 3 };

export interface Spell {
  shape: Shape;
  damage: number; heal: number;
  /** Meters. */
  push: number;
  /** Seconds. */
  slow: number; freeze: number;
  steam: boolean; shatter: boolean; ice: boolean; oops: boolean;
}

export const isMix = (value: unknown): value is string => typeof value === "string" && /^[fwil]{1,3}$/.test(value);

/** Every rule about mixing, in one place. */
export function solve(mix: string): Spell {
  const count = { f: 0, w: 0, i: 0, l: 0 };
  for (const element of mix) { count[element as Element]++; }
  const most = Math.max(...Object.values(count));
  const leaders = ELEMENTS.filter((element) => count[element] === most);
  const oops = count.f > 0 && count.w > 0 && count.l > 0;
  return {
    shape: leaders.length > 1 ? "blast" : ({ f: "ball", w: "jet", i: "cone", l: "ring" } as const)[leaders[0]],
    damage: count.f * 15,
    heal: count.l * 15,
    push: count.w * 3,
    slow: count.i === 3 ? 0 : count.i,
    freeze: count.i === 3 ? 2 : 0,
    oops,
    steam: count.f > 0 && count.w > 0 && !oops, // the oops replaces the steam
    shatter: count.f > 0 && count.i > 0,
    ice: count.w > 0 && count.i > 0,
  };
}

const SHAPE_NAMES: Record<Shape, string> = {
  ball: "Fireball", jet: "Water Jet", cone: "Frost Breath", ring: "Healing Ring", blast: "Blast",
};

export function nameOf(mix: string): string {
  const spell = solve(mix);
  if (spell.oops) { return "OOPS!"; }
  const extras = [spell.steam && "Steam", spell.shatter && "Shatter", spell.ice && "Ice Rink"].filter(Boolean);
  return [...extras, SHAPE_NAMES[spell.shape]].join(" + ");
}

export function describe(mix: string): string {
  const spell = solve(mix);
  return [
    spell.damage && `${spell.damage} damage`,
    spell.oops ? "everyone flies" : spell.push && `${spell.push} m push`,
    spell.slow && `${spell.slow} s slow`,
    spell.freeze && `${spell.freeze} s freeze`,
    spell.heal && `${spell.heal} healing`,
  ].filter(Boolean).join(", ");
}

/** Where a spell is, once cast: `x, y` is the caster and `cx, cy` the center of what it covers. */
export interface Placed { shape: Shape; self: boolean; x: number; y: number; angle: number; cx: number; cy: number; }

export function place(shape: Shape, self: boolean, x: number, y: number, aimX: number, aimY: number, fallback: number): Placed {
  const dx = aimX - x;
  const dy = aimY - y;
  const distance = Math.hypot(dx, dy);
  const angle = distance > 0.01 ? Math.atan2(dy, dx) : fallback;
  const reach = self ? 0 : shape === "jet" ? JET_LENGTH / 2 : shape === "cone" ? CONE_LENGTH / 2 : Math.min(distance, AIM_RANGE);
  return { shape, self, x, y, angle, cx: x + Math.cos(angle) * reach, cy: y + Math.sin(angle) * reach };
}

/** Whether a spell touches a round body. Jets and cones leave out their caster, which the room takes care of. */
export function touches(spell: Placed, x: number, y: number, radius: number): boolean {
  const center = Math.hypot(x - spell.cx, y - spell.cy);
  if (spell.self) { return center <= SELF_RADIUS + radius; }
  if (spell.shape !== "jet" && spell.shape !== "cone") { return center <= RADIUS[spell.shape] + radius; }
  const dx = x - spell.x;
  const dy = y - spell.y;
  const along = dx * Math.cos(spell.angle) + dy * Math.sin(spell.angle);
  const across = Math.abs(dy * Math.cos(spell.angle) - dx * Math.sin(spell.angle));
  if (spell.shape === "jet") { return along >= -radius && along <= JET_LENGTH + radius && across <= JET_HALF + radius; }
  if (Math.hypot(dx, dy) > CONE_LENGTH + radius || along < -radius) { return false; }
  // distance to the cone's side, so a body counts as soon as its edge is in
  return across * Math.cos(CONE_HALF_ANGLE) - along * Math.sin(CONE_HALF_ANGLE) <= radius;
}
